import { publicUser } from "../services/account-service.js";
import { adminOrderView } from "../services/admin-order-service.js";
import { z } from "zod";
import { sendData } from "../utils/response.js";
import { AppError } from "../utils/app-error.js";
import { validate, uuidSchema, pageMeta } from "../validators/common.js";
import {
  listQuery,
  warehouseInput,
  version,
  reason,
  adjustmentInput,
  transitionInput,
  cashInput,
} from "../validators/admin.js";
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
import { adjustInventory } from "../services/admin-inventory-service.js";
import {
  transitionOrder,
  recordCash,
  adminOrderInclude,
} from "../services/admin-order-service.js";
export function adminOperationsRoutes(router, db, sessions) {
  const visibleOrder = async (actor, row) =>
    adminOrderView(row, (await publicUser(db, actor)).permissions);
  const auth = requireUser(sessions),
    csrf = csrfGuard(sessions),
    permission = (p) => requirePermission(db, p),
    key = (req) => validate(uuidSchema, req.get("Idempotency-Key"));
  router.get(
    "/admin/warehouses",
    auth,
    permission("inventory.read"),
    async (req, res) =>
      sendData(res, await db.warehouse.findMany({ orderBy: { code: "asc" } })),
  );
  const saveWarehouse = async (req, res) => {
    const id = req.params.id ? validate(uuidSchema, req.params.id) : null,
      body = validate(
        id
          ? warehouseInput.extend({ expectedVersion: version, reason }).strict()
          : warehouseInput.extend({ reason }).strict(),
        req.body,
      ),
      { expectedVersion, reason: why, ...data } = body;
    const result = await commerceTransaction(db, async (tx) => {
      await assertPermission(tx, req.user, "inventory.adjust");
      if (id)
        await tx.$queryRawUnsafe(
          'SELECT id FROM "Warehouse" WHERE id=$1::uuid FOR UPDATE',
          id,
        );
      const old = id ? await tx.warehouse.findUnique({ where: { id } }) : null;
      if (id) requireVersion(old, expectedVersion);
      if (
        old?.active &&
        !data.active &&
        (await tx.inventoryBalance.count({
          where: { warehouseId: id, reserved: { gt: 0 } },
        }))
      )
        throw new AppError(
          409,
          "WAREHOUSE_RESERVED",
          "Không ẩn kho đang giữ hàng cho đơn.",
        );
      const row = id
        ? await tx.warehouse.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.warehouse.create({ data });
      await auditAdmin(
        tx,
        req.user,
        "inventory.warehouse-save",
        "warehouse",
        row.id,
        old,
        data,
        why,
      );
      return row;
    });
    sendData(res, result, id ? 200 : 201);
  };
  router.post(
    "/admin/warehouses",
    auth,
    permission("inventory.adjust"),
    csrf,
    saveWarehouse,
  );
  router.patch(
    "/admin/warehouses/:id",
    auth,
    permission("inventory.adjust"),
    csrf,
    saveWarehouse,
  );
  router.get(
    "/admin/inventory/skus",
    auth,
    permission("inventory.read"),
    async (req, res) => {
      const { page, pageSize, q } = validate(listQuery, req.query),
        where = {
          kind: "stocked",
          ...(q
            ? {
                OR: [
                  { code: { contains: q, mode: "insensitive" } },
                  { name: { contains: q, mode: "insensitive" } },
                  { product: { name: { contains: q, mode: "insensitive" } } },
                ],
              }
            : {}),
        };
      const [rows, total] = await db.$transaction([
        db.sku.findMany({
          where,
          select: { id: true, code: true, name: true, kind: true },
          orderBy: [{ code: "asc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.sku.count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    },
  );
  router.get(
    "/admin/inventory",
    auth,
    permission("inventory.read"),
    async (req, res) => {
      const { page, pageSize, q, skuId, warehouseId } = validate(
          listQuery
            .extend({
              skuId: uuidSchema.optional(),
              warehouseId: uuidSchema.optional(),
            })
            .strict(),
          req.query,
        ),
        where = q
          ? {
              OR: [
                { sku: { code: { contains: q, mode: "insensitive" } } },
                {
                  sku: {
                    product: { name: { contains: q, mode: "insensitive" } },
                  },
                },
                { warehouse: { name: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {};
      const [rows, total] = await db.$transaction([
        db.inventoryBalance.findMany({
          where: {
            ...where,
            ...(skuId ? { skuId } : {}),
            ...(warehouseId ? { warehouseId } : {}),
          },
          include: {
            sku: { include: { product: { select: { name: true } } } },
            warehouse: true,
          },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.inventoryBalance.count({
          where: {
            ...where,
            ...(skuId ? { skuId } : {}),
            ...(warehouseId ? { warehouseId } : {}),
          },
        }),
      ]);
      sendData(
        res,
        rows.map((b) => ({ ...b, available: b.onHand - b.reserved })),
        200,
        pageMeta(page, pageSize, total),
      );
    },
  );
  router.post(
    "/admin/inventory/adjustments",
    auth,
    permission("inventory.adjust"),
    csrf,
    async (req, res) =>
      sendData(
        res,
        await adjustInventory(
          db,
          req.user,
          validate(adjustmentInput, req.body),
          key(req),
        ),
      ),
  );
  router.get(
    "/admin/inventory/movements",
    auth,
    permission("inventory.read"),
    async (req, res) => {
      const schema = listQuery
          .extend({
            from: z.iso.datetime({ offset: true }).optional(),
            to: z.iso.datetime({ offset: true }).optional(),
            skuId: uuidSchema.optional(),
            warehouseId: uuidSchema.optional(),
          })
          .strict(),
        { page, pageSize, from, to, skuId, warehouseId, q } = validate(
          schema,
          req.query,
        );
      if (from && to && new Date(from) >= new Date(to))
        throw new AppError(
          422,
          "DATE_INVALID",
          "Khoảng thời gian không hợp lệ.",
        );
      const where = {
        ...(from || to
          ? {
              createdAt: {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lt: new Date(to) } : {}),
              },
            }
          : {}),
        ...(skuId || warehouseId
          ? {
              balance: {
                ...(skuId ? { skuId } : {}),
                ...(warehouseId ? { warehouseId } : {}),
              },
            }
          : {}),
        ...(q ? { reason: { contains: q, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await db.$transaction([
        db.stockMovement.findMany({
          where,
          include: { balance: { include: { sku: true, warehouse: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.stockMovement.count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    },
  );
  router.get(
    "/admin/orders",
    auth,
    permission("orders.read"),
    async (req, res) => {
      const { page, pageSize, q, status } = validate(listQuery, req.query);
      if (
        status &&
        ![
          "pending",
          "confirmed",
          "packing",
          "shipping",
          "completed",
          "cancelled",
          "expired",
          "delivery_failed",
          "returned",
        ].includes(status)
      )
        throw new AppError(422, "VALIDATION_ERROR", "Trạng thái không hợp lệ.");
      const where = {
        ...(status ? { status } : {}),
        ...(q ? { number: { contains: q, mode: "insensitive" } } : {}),
      };
      const [rows, total] = await db.$transaction([
        db.order.findMany({
          where,
          select: {
            id: true,
            number: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            grandTotal: true,
            createdAt: true,
            version: true,
            expiresAt: true,
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.order.count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    },
  );
  router.get(
    "/admin/orders/:id",
    auth,
    permission("orders.read"),
    async (req, res) => {
      const row = await db.order.findUnique({
        where: { id: validate(uuidSchema, req.params.id) },
        include: adminOrderInclude,
      });
      if (!row)
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
      sendData(res, await visibleOrder(req.user, row));
    },
  );
  router.post(
    "/admin/orders/:id/transitions",
    auth,
    permission("orders.read"),
    csrf,
    async (req, res) => {
      const row = await transitionOrder(
        db,
        req.user,
        validate(uuidSchema, req.params.id),
        validate(transitionInput, req.body),
        key(req),
      );
      sendData(res, await visibleOrder(req.user, row));
    },
  );
  router.post(
    "/admin/orders/:id/cash-events",
    auth,
    permission("payments.reconcile"),
    csrf,
    async (req, res) => {
      const row = await recordCash(
        db,
        req.user,
        validate(uuidSchema, req.params.id),
        validate(cashInput, req.body),
        key(req),
      );
      sendData(res, await visibleOrder(req.user, row));
    },
  );
}
