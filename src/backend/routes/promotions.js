import { z } from "zod";
import { promotionInput } from "../validators/promotions.js";
import {
  validate,
  uuidSchema,
  paginationSchema,
  pageMeta,
} from "../validators/common.js";
import {
  requireUser,
  requirePermission,
  csrfGuard,
} from "../middlewares/security.js";
import { sendData } from "../utils/response.js";
import { commerceTransaction } from "../services/checkout-service.js";
import {
  assertPermission,
  requireVersion,
  auditAdmin,
} from "../services/admin-service.js";
import { AppError } from "../utils/app-error.js";
export function promotionRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    perm = requirePermission(db, "promotions.write"),
    csrf = csrfGuard(sessions);
  router.get("/admin/promotions", auth, perm, async (req, res) => {
    const { page, pageSize, q } = validate(
        paginationSchema
          .extend({ q: z.string().trim().max(100).optional() })
          .strict(),
        req.query,
      ),
      where = q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
            ],
          }
        : {};
    const [rows, total] = await db.$transaction([
      db.promotion.findMany({
        where,
        include: {
          _count: { select: { uses: { where: { releasedAt: null } } } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.promotion.count({ where }),
    ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
  async function save(req, res) {
    const input = validate(promotionInput, req.body),
      id = req.params.id ? validate(uuidSchema, req.params.id) : null;
    const row = await commerceTransaction(db, async (tx) => {
      await assertPermission(tx, req.user, "promotions.write");
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74128001)");
      if (id)
        await tx.$queryRawUnsafe(
          'SELECT id FROM "Promotion" WHERE id=$1::uuid FOR UPDATE',
          id,
        );
      const old = id ? await tx.promotion.findUnique({ where: { id } }) : null;
      if (id) requireVersion(old, input.expectedVersion);
      else if (input.expectedVersion !== 0)
        throw new AppError(409, "VERSION_CONFLICT", "Mã mới cần phiên bản 0.");
      if (old && old.code !== input.code)
        throw new AppError(
          422,
          "COUPON_CODE_IMMUTABLE",
          "Không đổi mã đã tạo; hãy ngừng mã cũ và tạo mã mới.",
        );
      const [skus, categories] = await Promise.all([
        tx.sku.count({ where: { id: { in: input.skuIds } } }),
        tx.category.count({ where: { id: { in: input.categoryIds } } }),
      ]);
      if (
        skus !== input.skuIds.length ||
        categories !== input.categoryIds.length
      )
        throw new AppError(
          422,
          "COUPON_SCOPE_INVALID",
          "SKU/danh mục không tồn tại hoặc bị lặp.",
        );
      if (
        old &&
        input.maxUses <
          (await tx.promotionUse.count({
            where: { promotionId: id, releasedAt: null },
          }))
      )
        throw new AppError(
          409,
          "COUPON_LIMIT_INVALID",
          "Giới hạn không được nhỏ hơn số lượt đã giữ/dùng.",
        );
      const { reason, expectedVersion, startsAt, endsAt, ...rest } = input,
        data = {
          ...rest,
          minimumSubtotal: BigInt(input.minimumSubtotal),
          maximumDiscount: BigInt(input.maximumDiscount),
          startsAt: new Date(startsAt),
          endsAt: new Date(endsAt),
        };
      const saved = id
        ? await tx.promotion.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.promotion.create({ data });
      await auditAdmin(
        tx,
        req.user,
        "promotion.save",
        "promotion",
        saved.id,
        old,
        saved,
        reason,
      );
      return saved;
    });
    sendData(res, row, id ? 200 : 201);
  }
  router.post("/admin/promotions", auth, perm, csrf, save);
  router.patch("/admin/promotions/:id", auth, perm, csrf, save);
}
