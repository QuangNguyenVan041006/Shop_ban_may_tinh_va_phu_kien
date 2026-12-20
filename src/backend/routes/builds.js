import { z } from "zod";
import { createBuildQuote } from "../services/build-quote-service.js";
import { renderBuildQuotePdf } from "../services/build-quote-pdf.js";
import { randomBytes } from "node:crypto";
import {
  validate,
  uuidSchema,
  paginationSchema,
} from "../validators/common.js";
import { slots, buildInput, saveBuildInput } from "../validators/experience.js";
import { sendData } from "../utils/response.js";
import { AppError } from "../utils/app-error.js";
import { requireUser, csrfGuard } from "../middlewares/security.js";
import {
  evaluateBuild,
  buildOptions,
  addBuildToCart,
} from "../services/build-service.js";
export function buildRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    csrf = csrfGuard(sessions);
  for (const pdf of [false, true])
    router.post(
      pdf ? "/builds/quote/pdf" : "/builds/quote",
      async (req, res) => {
        const input = validate(buildInput, req.body);
        const quote = await createBuildQuote(
          db,
          input.selection,
          sessions.config?.STORE_NAME,
        );
        res.set("Cache-Control", "no-store");
        if (!pdf) return sendData(res, quote);
        const bytes = await renderBuildQuotePdf(quote);
        sendData(res, {
          quote,
          filename: "bao-gia-cau-hinh-pc.pdf",
          pdfBase64: bytes.toString("base64"),
        });
      },
    );
  router.get("/builds/options", async (req, res) => {
    const input = validate(
      z
        .object({
          slot: z.enum(slots),
          q: z.string().trim().max(150).default(""),
          page: z.coerce.number().int().min(1).max(100000).default(1),
        })
        .strict(),
      req.query,
    );
    const result = await buildOptions(db, input);
    sendData(res, result.data, 200, result.meta);
  });
  router.post("/builds/validate", async (req, res) =>
    sendData(
      res,
      await db.$transaction(
        (tx) => evaluateBuild(tx, validate(buildInput, req.body).selection),
        { isolationLevel: "RepeatableRead" },
      ),
    ),
  );
  router.post("/builds/cart", csrf, async (req, res) => {
    req.session ||= await sessions.find(req);
    const input = validate(
      buildInput
        .extend({
          expectedVersion: z.number().int().min(1),
          acceptUnknown: z.boolean().default(false),
        })
        .strict(),
      req.body,
    );
    sendData(res, await addBuildToCart(db, req.session, input));
  });
  router.get("/builds", auth, async (req, res) => {
    const { page, pageSize } = validate(paginationSchema, req.query);
    const [rows, total] = await db.$transaction([
      db.savedBuild.findMany({
        where: { userId: req.user.id },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        take: pageSize,
        skip: (page - 1) * pageSize,
      }),
      db.savedBuild.count({ where: { userId: req.user.id } }),
    ]);
    sendData(res, rows, 200, {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    });
  });
  router.post("/builds", auth, csrf, async (req, res) => {
    const input = validate(saveBuildInput, req.body);
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
        req.user.id,
      );
      if (
        (await tx.savedBuild.count({ where: { userId: req.user.id } })) >= 100
      )
        throw new AppError(422, "BUILD_LIMIT", "Tối đa 100 cấu hình đã lưu.");
      await evaluateBuild(tx, input.selection);
      return tx.savedBuild.create({
        data: {
          userId: req.user.id,
          name: input.name,
          selection: input.selection,
          shareToken: input.shared ? randomBytes(24).toString("hex") : null,
        },
      });
    });
    sendData(res, row, 201);
  });
  router.patch("/builds/:id/sharing", auth, csrf, async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      input = validate(
        z
          .object({
            shared: z.boolean(),
            expectedVersion: z.number().int().min(1),
          })
          .strict(),
        req.body,
      );
    const result = await db.savedBuild.updateMany({
      where: { id, userId: req.user.id, version: input.expectedVersion },
      data: {
        shareToken: input.shared ? randomBytes(24).toString("hex") : null,
        version: { increment: 1 },
      },
    });
    if (!result.count)
      throw new AppError(
        409,
        "BUILD_CONFLICT",
        "Cấu hình đã thay đổi hoặc không thuộc tài khoản.",
      );
    sendData(res, await db.savedBuild.findUnique({ where: { id } }));
  });
  router.delete("/builds/:id", auth, csrf, async (req, res) => {
    await db.savedBuild.deleteMany({
      where: { id: validate(uuidSchema, req.params.id), userId: req.user.id },
    });
    sendData(res, { deleted: true });
  });
  router.get("/builds/shared/:token", async (req, res) => {
    const token = validate(
        z.string().regex(/^[a-f0-9]{48}$/),
        req.params.token,
      ),
      row = await db.savedBuild.findUnique({ where: { shareToken: token } });
    if (!row)
      throw new AppError(
        404,
        "NOT_FOUND",
        "Liên kết không tồn tại hoặc đã ngừng chia sẻ.",
      );
    sendData(res, { name: row.name, selection: row.selection });
  });
}
