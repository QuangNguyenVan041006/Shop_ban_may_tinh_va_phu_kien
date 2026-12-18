import { z } from "zod";
import { Prisma } from "@prisma/client";
import {
  validate,
  uuidSchema,
  paginationSchema,
  pageMeta,
} from "../validators/common.js";
import { compatibilitySchema } from "../validators/experience.js";
import { reason, version } from "../validators/admin.js";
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
  auditAdmin,
  requireVersion,
  catalogWriteLock,
} from "../services/admin-service.js";
import {
  visibleCategories,
} from "../services/cart-service.js";
import {
  catalogService,
  listProductsInTransaction,
} from "../services/catalog-service.js";
export function experienceRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    csrf = csrfGuard(sessions),
    catalog = catalogService(db);
  router.put(
    "/admin/skus/:id/compatibility",
    auth,
    requirePermission(db, "catalog.write"),
    csrf,
    async (req, res) => {
      const id = validate(uuidSchema, req.params.id),
        input = validate(
          z
            .object({
              compatibility: compatibilitySchema.nullable(),
              expectedVersion: version,
              reason,
            })
            .strict(),
          req.body,
        );
      sendData(
        res,
        await commerceTransaction(db, async (tx) => {
          await assertPermission(tx, req.user, "catalog.write");
          await catalogWriteLock(tx);
          const old = await tx.sku.findUnique({ where: { id } });
          requireVersion(old, input.expectedVersion);
          if (old.kind !== "stocked")
            throw new AppError(
              422,
              "BUILD_PROFILE_INVALID",
              "Chỉ khai báo Build PC cho SKU linh kiện có tồn riêng.",
            );
          const row = await tx.sku.update({
            where: { id },
            data: {
              compatibility:
                input.compatibility === null
                  ? Prisma.DbNull
                  : input.compatibility,
              version: { increment: 1 },
            },
          });
          await tx.product.update({
            where: { id: old.productId },
            data: { version: { increment: 1 } },
          });
          await auditAdmin(
            tx,
            req.user,
            "catalog.compatibility",
            "sku",
            id,
            old.compatibility,
            input.compatibility,
            input.reason,
          );
          return row;
        }),
      );
    },
  );
  router.get("/favorites", auth, async (req, res) => {
    const { page, pageSize } = validate(paginationSchema, req.query),
      where = { userId: req.user.id };
    const [rows, total] = await db.$transaction([
      db.favorite.findMany({
        where,
        include: {
          product: { select: { name: true, slug: true, status: true } },
        },
        orderBy: [{ createdAt: "desc" }, { productId: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.favorite.count({ where }),
    ]);
    sendData(
      res,
      rows.map((r) => ({
        productId: r.productId,
        name: r.product.name,
        slug: r.product.slug,
        createdAt: r.createdAt,
      })),
      200,
      pageMeta(page, pageSize, total),
    );
  });
  router.put("/favorites/:id", auth, csrf, async (req, res) => {
    const productId = validate(uuidSchema, req.params.id);
    validate(z.object({}).strict(), req.body);
    await db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
        req.user.id,
      );
      const visible = await visibleCategories(tx);
      if (
        !(await tx.product.findFirst({
          where: {
            id: productId,
            status: "active",
            brand: { active: true },
            categoryId: { in: [...visible] },
            skus: { some: { active: true } },
          },
        }))
      )
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy sản phẩm.");
      if (
        (await tx.favorite.count({ where: { userId: req.user.id } })) >= 500 &&
        !(await tx.favorite.findUnique({
          where: { userId_productId: { userId: req.user.id, productId } },
        }))
      )
        throw new AppError(
          422,
          "FAVORITE_LIMIT",
          "Tối đa 500 sản phẩm yêu thích.",
        );
      await tx.favorite.upsert({
        where: { userId_productId: { userId: req.user.id, productId } },
        create: { userId: req.user.id, productId },
        update: {},
      });
    });
    sendData(res, { saved: true });
  });
  router.delete("/favorites/:id", auth, csrf, async (req, res) => {
    await db.favorite.deleteMany({
      where: {
        userId: req.user.id,
        productId: validate(uuidSchema, req.params.id),
      },
    });
    sendData(res, { deleted: true });
  });
  router.get("/products/:slug/reviews", async (req, res) => {
    const product = await catalog.detail(req.params.slug),
      { page, pageSize } = validate(paginationSchema, req.query),
      where = { productId: product.id, status: "approved" };
    const [rows, total, stats] = await db.$transaction([
      db.productReview.findMany({
        where,
        select: { id: true, rating: true, body: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.productReview.count({ where }),
      db.productReview.aggregate({ where, _avg: { rating: true } }),
    ]);
    sendData(
      res,
      rows.map((r) => ({ ...r, verifiedPurchase: true })),
      200,
      { ...pageMeta(page, pageSize, total), averageRating: stats._avg.rating },
    );
  });
  router.get("/reviews/eligible", auth, async (req, res) => {
    const productId = validate(uuidSchema, req.query.productId);
    const rows = await db.orderItem.findMany({
      where: {
        order: { userId: req.user.id, status: "completed" },
        sku: { productId },
        review: null,
      },
      select: {
        id: true,
        nameSnapshot: true,
        order: { select: { number: true } },
      },
      take: 100,
      orderBy: { id: "asc" },
    });
    sendData(res, rows);
  });
  router.post("/reviews", auth, csrf, async (req, res) => {
    const input = validate(
      z
        .object({
          orderItemId: uuidSchema,
          rating: z.number().int().min(1).max(5),
          body: z.string().trim().min(10).max(3000),
        })
        .strict(),
      req.body,
    );
    const row = await db.$transaction(async (tx) => {
      const item = await tx.orderItem.findFirst({
        where: {
          id: input.orderItemId,
          order: { userId: req.user.id, status: "completed" },
        },
        include: { sku: true },
      });
      if (!item)
        throw new AppError(
          403,
          "REVIEW_INELIGIBLE",
          "Chỉ đánh giá sản phẩm trong đơn của bạn đã giao thành công.",
        );
      return tx.productReview.create({
        data: { ...input, userId: req.user.id, productId: item.sku.productId },
      });
    });
    sendData(res, row, 201);
  });
  router.get(
    "/admin/reviews",
    auth,
    requirePermission(db, "content.write"),
    async (req, res) => {
      const { page, pageSize } = validate(paginationSchema, req.query),
        [rows, total] = await db.$transaction([
          db.productReview.findMany({
            include: { product: { select: { name: true } } },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            take: pageSize,
            skip: (page - 1) * pageSize,
          }),
          db.productReview.count(),
        ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    },
  );
  router.patch(
    "/admin/reviews/:id",
    auth,
    requirePermission(db, "content.write"),
    csrf,
    async (req, res) => {
      const id = validate(uuidSchema, req.params.id),
        input = validate(
          z
            .object({
              status: z.enum(["approved", "hidden"]),
              expectedVersion: version,
              reason,
            })
            .strict(),
          req.body,
        );
      sendData(
        res,
        await commerceTransaction(db, async (tx) => {
          await assertPermission(tx, req.user, "content.write");
          const old = await tx.productReview.findUnique({ where: { id } });
          requireVersion(old, input.expectedVersion);
          const changed = await tx.productReview.updateMany({
            where: { id, version: input.expectedVersion },
            data: { status: input.status, version: { increment: 1 } },
          });
          if (!changed.count)
            throw new AppError(
              409,
              "VERSION_CONFLICT",
              "Đánh giá đã thay đổi.",
            );
          await auditAdmin(
            tx,
            req.user,
            "review.moderate",
            "review",
            id,
            { status: old.status },
            { status: input.status },
            input.reason,
          );
          return { id, status: input.status };
        }),
      );
    },
  );
  router.post("/compare", async (req, res) => {
    const { slugs } = validate(
      z
        .object({
          slugs: z
            .array(z.string().min(1).max(350))
            .min(1)
            .max(4)
            .refine((v) => new Set(v).size === v.length),
        })
        .strict(),
      req.body,
    );
    sendData(res, await Promise.all(slugs.map((slug) => catalog.detail(slug))));
  });
  router.get("/search/suggestions", async (req, res) => {
    const { q } = validate(
      z.object({ q: z.string().trim().min(2).max(150) }).strict(),
      req.query,
    );
    const result = await db.$transaction(
      (tx) =>
        listProductsInTransaction(tx, {
          q,
          page: 1,
          pageSize: 6,
          sort: "name_asc",
        }),
      { isolationLevel: "RepeatableRead" },
    );
    sendData(res, result.data);
  });
  router.get("/recommendations", async (req, res) => {
    const ids =
      await db.$queryRaw`SELECT s."productId" AS id, SUM(i.quantity)::int AS sold FROM "OrderItem" i JOIN "Order" o ON o.id=i."orderId" JOIN "Sku" s ON s.id=i."skuId" WHERE o.status='completed' AND o."completedAt">now()-interval '90 days' GROUP BY s."productId" ORDER BY sold DESC,s."productId" LIMIT 50`;
    if (!ids.length)
      return sendData(res, { basis: "no_sales_data", products: [] });
    const result = await db.$transaction(
        (tx) =>
          listProductsInTransaction(
            tx,
            { page: 1, pageSize: 50, sort: "newest" },
            ids.map((r) => r.id),
          ),
        { isolationLevel: "RepeatableRead" },
      ),
      byId = new Map(result.data.map((p) => [p.id, p]));
    sendData(res, {
      basis: "completed_orders_90_days",
      products: ids
        .map((r) => byId.get(r.id))
        .filter(Boolean)
        .slice(0, 8),
    });
  });
}
