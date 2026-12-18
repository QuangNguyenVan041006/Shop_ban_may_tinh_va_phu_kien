import sharp from "sharp";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AppError } from "../utils/app-error.js";
import { commerceTransaction } from "./checkout-service.js";
import { assertPermission, auditAdmin } from "./admin-service.js";
const types = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export async function sanitizeImage(buffer, contentType) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > 5 * 1024 * 1024
  )
    throw new AppError(
      413,
      "IMAGE_SIZE",
      "Ảnh phải có dữ liệu và không quá 5 MB.",
    );
  if (!Object.values(types).includes(contentType))
    throw new AppError(415, "IMAGE_TYPE", "Chỉ nhận ảnh JPEG, PNG hoặc WebP.");
  const detected = buffer
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "png"
    : buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
      ? "jpeg"
      : buffer.subarray(0, 4).toString() === "RIFF" &&
          buffer.subarray(8, 12).toString() === "WEBP"
        ? "webp"
        : null;
  if (!detected)
    throw new AppError(
      422,
      "IMAGE_INVALID",
      "Nội dung không phải ảnh JPEG, PNG hoặc WebP hợp lệ.",
    );
  if (types[detected] !== contentType)
    throw new AppError(
      415,
      "IMAGE_TYPE",
      "Nội dung ảnh không khớp định dạng khai báo.",
    );
  try {
    const input = sharp(buffer, {
        limitInputPixels: 16000000,
        failOn: "warning",
        animated: false,
      }),
      meta = await input.metadata();
    if (
      types[meta.format] !== contentType ||
      (meta.pages || 1) > 1 ||
      !meta.width ||
      !meta.height
    )
      throw new AppError(
        415,
        "IMAGE_TYPE",
        "Nội dung ảnh không khớp định dạng hoặc có nhiều khung hình.",
      );
    const out = await input
      .rotate()
      .resize({
        width: 1920,
        height: 1920,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    return {
      buffer: out.data,
      width: out.info.width,
      height: out.info.height,
      mime: "image/webp",
    };
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(
      422,
      "IMAGE_INVALID",
      "Không giải mã được ảnh hoặc ảnh vượt giới hạn 16 triệu pixel.",
    );
  }
}
export async function storeImage(db, config, actor, buffer, contentType) {
  const out = await sanitizeImage(buffer, contentType),
    digest = createHash("sha256").update(out.buffer).digest("hex"),
    storageKey = "/media/" + digest + ".webp",
    root = path.resolve(config.MEDIA_ROOT || ".backend-data/media");
  await fs.mkdir(root, { recursive: true });
  const temporary = path.join(root, ".upload-" + randomUUID() + ".tmp");
  try {
    await fs.writeFile(temporary, out.buffer, { flag: "wx" });
    try {
      await fs.rename(temporary, path.join(root, digest + ".webp"));
    } catch (error) {
      if (!["EEXIST", "EPERM"].includes(error.code)) throw error;
      const existing = await fs.readFile(path.join(root, digest + ".webp"));
      if (createHash("sha256").update(existing).digest("hex") !== digest)
        throw error;
    }
  } finally {
    await fs.unlink(temporary).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  return commerceTransaction(db, async (tx) => {
    await assertPermission(tx, actor, "media.write");
    await tx.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      "media:" + digest,
    );
    const row = await tx.mediaAsset.upsert({
      where: { sha256: digest },
      create: {
        storageKey,
        sha256: digest,
        bytes: out.buffer.length,
        width: out.width,
        height: out.height,
        mime: out.mime,
        createdBy: actor.id,
      },
      update: {},
    });
    await auditAdmin(
      tx,
      actor,
      "media.upload",
      "media",
      row.id,
      null,
      { storageKey, bytes: row.bytes },
      "Tải ảnh đã xử lý",
    );
    return row;
  });
}
export function serveMedia(db, config) {
  return async (req, res, next) => {
    const filename = req.params.filename;
    if (!/^[a-f0-9]{64}\.webp$/.test(filename))
      return next(new AppError(404, "NOT_FOUND", "Không tìm thấy ảnh."));
    if (
      !(await db.mediaAsset.findUnique({
        where: { storageKey: "/media/" + filename },
        select: { id: true },
      }))
    )
      return next(new AppError(404, "NOT_FOUND", "Không tìm thấy ảnh."));
    const file = path.join(
      path.resolve(config.MEDIA_ROOT || ".backend-data/media"),
      filename,
    );
    try {
      const stat = await fs.stat(file);
      if (!stat.isFile()) throw Error("not-file");
    } catch {
      return next(new AppError(404, "NOT_FOUND", "Không tìm thấy ảnh."));
    }
    res.set({
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    res.sendFile(
      path.join(
        path.resolve(config.MEDIA_ROOT || ".backend-data/media"),
        filename,
      ),
      { dotfiles: "allow" },
      (error) => {
        if (error && !res.headersSent) {
          res.removeHeader("Content-Type");
          res.set("Cache-Control", "no-store");
        }
        if (error)
          next(
            error.code === "ENOENT"
              ? new AppError(404, "NOT_FOUND", "Không tìm thấy ảnh.")
              : error,
          );
      },
    );
  };
}
