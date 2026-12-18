import { z } from "zod";
import { validate, uuidSchema, pageMeta } from "../validators/common.js";
import { listQuery } from "../validators/admin.js";
import {
  contentInput,
  bannerInput,
  dealInput,
  mutationSchema,
} from "../validators/experience.js";
import { sendData } from "../utils/response.js";
import { AppError } from "../utils/app-error.js";
import {
  requireUser,
  requirePermission,
  csrfGuard,
} from "../middlewares/security.js";
import { commerceTransaction } from "../services/checkout-service.js";
import {
  assertPermission,
  requireVersion,
  auditAdmin,
} from "../services/admin-service.js";
import { mediaUrl } from "../services/media-service.js";
export function contentRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    write = requirePermission(db, "content.write"),
    csrf = csrfGuard(sessions);
  const publicWhere = () => ({
    active: true,
    publishedAt: { lte: new Date() },
  });
  router.get("/content", async (req, res) => {
    const { kind, page, pageSize } = validate(
        z
          .object({
            kind: z.enum(["article", "policy"]).default("article"),
            page: z.coerce.number().int().min(1).max(100000).default(1),
            pageSize: z.coerce.number().int().min(1).max(100).default(12),
          })
          .strict(),
        req.query,
      ),
      where = { ...publicWhere(), kind };
    const [rows, total] = await db.$transaction([
      db.contentPage.findMany({
        where,
        select: {
          slug: true,
          title: true,
          kind: true,
          excerpt: true,
          publishedAt: true,
        },
        orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.contentPage.count({ where }),
    ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
  router.get("/content/:slug", async (req, res) => {
    const row = await db.contentPage.findFirst({
      where: {
        ...publicWhere(),
        slug: validate(z.string().max(180), req.params.slug),
      },
      select: {
        slug: true,
        title: true,
        kind: true,
        body: true,
        excerpt: true,
        publishedAt: true,
        updatedAt: true,
      },
    });
    if (!row)
      throw new AppError(404, "NOT_FOUND", "Bài viết chưa được công bố.");
    sendData(res, row);
  });
  for (const [path, model, schema] of [
    ["content", "contentPage", contentInput],
    ["banners", "banner", bannerInput],
    ["deals", "deal", dealInput],
  ]) {
    router.get("/admin/" + path, auth, write, async (req, res) => {
      const { q, page, pageSize } = validate(listQuery, req.query),
        where = q ? { title: { contains: q, mode: "insensitive" } } : {};
      const [rows, total] = await db.$transaction([
        db[model].findMany({
          where,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          ...(model === "deal"
            ? { include: { products: { orderBy: { sortOrder: "asc" } } } }
            : {}),
        }),
        db[model].count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    });
    const save = async (req, res) => {
      const id = req.params.id ? validate(uuidSchema, req.params.id) : null,
        input = validate(mutationSchema(schema), req.body),
        { reason, expectedVersion, ...data } = input;
      if (id && !expectedVersion)
        throw new AppError(422, "VERSION_REQUIRED", "Thiếu phiên bản.");
      if (
        data.startsAt &&
        data.endsAt &&
        new Date(data.endsAt) <= new Date(data.startsAt)
      )
        throw new AppError(
          422,
          "INVALID_WINDOW",
          "Ngày kết thúc phải sau ngày bắt đầu.",
        );
      sendData(
        res,
        await commerceTransaction(db, async (tx) => {
          await assertPermission(tx, req.user, "content.write");
          await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74126009)");
          const old = id ? await tx[model].findUnique({ where: { id } }) : null;
          if (id) requireVersion(old, expectedVersion);
          if (model === "banner") {
            if (
              !mediaUrl(data.imageKey) ||
              !(await tx.mediaAsset.findUnique({
                where: { storageKey: data.imageKey },
              }))
            )
              throw new AppError(
                422,
                "MEDIA_REQUIRED",
                "Chọn ảnh đã tải lên thư viện của cửa hàng.",
              );
          }
          if (model === "contentPage" && data.active && !data.publishedAt)
            throw new AppError(
              422,
              "PUBLICATION_REQUIRED",
              "Cần thời điểm công bố.",
            );
          const { productIds, ...fields } = data;
          if (
            productIds &&
            (await tx.product.count({ where: { id: { in: productIds } } })) !==
              productIds.length
          )
            throw new AppError(
              422,
              "REFERENCE_INVALID",
              "Sản phẩm không tồn tại.",
            );
          const row = id
            ? await tx[model].update({
                where: { id },
                data: { ...fields, version: { increment: 1 } },
              })
            : await tx[model].create({ data: fields });
          if (productIds) {
            await tx.dealProduct.deleteMany({ where: { dealId: row.id } });
            await tx.dealProduct.createMany({
              data: productIds.map((productId, sortOrder) => ({
                dealId: row.id,
                productId,
                sortOrder,
              })),
            });
          }
          await auditAdmin(
            tx,
            req.user,
            "content.save",
            model,
            row.id,
            old,
            data,
            reason,
          );
          return row;
        }),
        id ? 200 : 201,
      );
    };
    router.post("/admin/" + path, auth, write, csrf, save);
    router.patch("/admin/" + path + "/:id", auth, write, csrf, save);
  }
}
