import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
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
import {
  fulfillmentPolicyInput,
  checkoutPolicyInput,
  shipmentInput,
  shipmentActionInput,
  caseInput,
  caseActionInput,
  serialInput,
  why,
} from "../validators/fulfillment.js";
import { commerceTransaction } from "../services/checkout-service.js";
import {
  assertPermission,
  requireVersion,
  auditAdmin,
  keyedAdminMutation,
} from "../services/admin-service.js";
import {
  fulfillmentPolicy,
  prepareShipment,
  shipmentAction,
  shipmentInclude,
  lockOrder,
} from "../services/fulfillment-service.js";
import {
  caseInclude,
  createServiceCase,
  createDeliveryReturn,
  caseAction,
  warrantyEnd,
} from "../services/aftersales-service.js";
import { findOrderGrant } from "../services/order-access-service.js";
export function fulfillmentRoutes(router, db, sessions) {
  const config = sessions.config,
    auth = requireUser(sessions),
    csrf = csrfGuard(sessions),
    perm = (p) => requirePermission(db, p),
    id = (req) => validate(uuidSchema, req.params.id),
    key = (req) => validate(uuidSchema, req.get("Idempotency-Key"));
  async function customer(req, tx, order) {
    const session = await sessions.find(req),
      grant = await findOrderGrant(tx, config, req, order.id);
    if (!grant && (!session?.userId || order.userId !== session.userId))
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn.");
    return session?.userId || "guest:" + order.id;
  }
  router.get("/fulfillment-policy", async (req, res) => {
    const policy = await fulfillmentPolicy(db, config);
    sendData(res, {
      handlingDays: policy.handlingDays,
      returnDays: policy.returnDays,
      terms: policy.terms,
      carrier: "Viettel Post",
    });
  });
  router.get(
    "/admin/fulfillment-policy",
    auth,
    perm("shipping.configure"),
    async (req, res) =>
      sendData(
        res,
        await db.fulfillmentPolicy.findUnique({ where: { code: "current" } }),
      ),
  );
  router.put(
    "/admin/fulfillment-policy",
    auth,
    perm("shipping.configure"),
    csrf,
    async (req, res) => {
      const input = validate(fulfillmentPolicyInput, req.body);
      sendData(
        res,
        await commerceTransaction(db, async (tx) => {
          await assertPermission(tx, req.user, "shipping.configure");
          await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74127001)");
          const old = await tx.fulfillmentPolicy.findUnique({
            where: { code: "current" },
          });
          if ((old?.version || 0) !== input.expectedVersion)
            throw new AppError(
              409,
              "VERSION_CONFLICT",
              "Cấu hình đã thay đổi.",
            );
          if (input.testOnly && config.NODE_ENV !== "test")
            throw new AppError(
              422,
              "TEST_POLICY_FORBIDDEN",
              "Chỉ dùng chính sách thử trong môi trường test.",
            );
          const row = await tx.fulfillmentPolicy.upsert({
            where: { code: "current" },
            create: {
              code: "current",
              configuration: input.configuration,
              testOnly: input.testOnly,
            },
            update: {
              configuration: input.configuration,
              testOnly: input.testOnly,
              version: { increment: 1 },
            },
          });
          await auditAdmin(
            tx,
            req.user,
            "shipping.policy",
            "fulfillment-policy",
            "current",
            old,
            row,
            input.reason,
          );
          return row;
        }),
      );
    },
  );
  router.get(
    "/admin/checkout-policy",
    auth,
    perm("shipping.configure"),
    async (req, res) =>
      sendData(
        res,
        await db.checkoutPolicy.findUnique({ where: { code: "current" } }),
      ),
  );
  router.put(
    "/admin/checkout-policy",
    auth,
    perm("shipping.configure"),
    csrf,
    async (req, res) => {
      const input = validate(checkoutPolicyInput, req.body);
      sendData(
        res,
        await commerceTransaction(db, async (tx) => {
          await assertPermission(tx, req.user, "shipping.configure");
          await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74127002)");
          const old = await tx.checkoutPolicy.findUnique({
            where: { code: "current" },
          });
          if (req.get("If-Match") !== (old?.configuration.version || "new"))
            throw new AppError(
              409,
              "VERSION_CONFLICT",
              "Cấu hình đã thay đổi.",
            );
          if (input.testOnly && config.NODE_ENV !== "test")
            throw new AppError(
              422,
              "TEST_POLICY_FORBIDDEN",
              "Không áp chính sách thử ở môi trường thật.",
            );
          if (old?.configuration.version === input.configuration.version)
            throw new AppError(
              422,
              "VERSION_REQUIRED",
              "Mỗi lần sửa cần mã phiên bản chính sách mới.",
            );
          const row = await tx.checkoutPolicy.upsert({
            where: { code: "current" },
            create: {
              code: "current",
              configuration: input.configuration,
              testOnly: input.testOnly,
            },
            update: {
              configuration: input.configuration,
              testOnly: input.testOnly,
            },
          });
          await auditAdmin(
            tx,
            req.user,
            "shipping.rates",
            "checkout-policy",
            "current",
            old,
            row,
            input.reason,
          );
          return row;
        }),
      );
    },
  );
  router.post(
    "/admin/orders/:id/shipments",
    auth,
    perm("shipping.write"),
    csrf,
    async (req, res) =>
      sendData(
        res,
        await prepareShipment(
          db,
          config,
          req.user,
          id(req),
          validate(shipmentInput, req.body),
          key(req),
        ),
        201,
      ),
  );
  router.get(
    "/admin/shipments",
    auth,
    perm("orders.read"),
    async (req, res) => {
      const { page, pageSize, status } = validate(
          paginationSchema
            .extend({
              status: z
                .enum([
                  "prepared",
                  "accepted",
                  "submitting",
                  "cancelling",
                  "unknown",
                  "in_transit",
                  "delivery_failed",
                  "returning",
                  "returned",
                  "delivered",
                  "cancelled",
                  "destroyed",
                ])
                .optional(),
            })
            .strict(),
          req.query,
        ),
        where = status ? { status } : {};
      const [rows, total] = await db.$transaction([
        db.shipment.findMany({
          where,
          select: {
            id: true,
            orderId: true,
            reference: true,
            trackingNumber: true,
            status: true,
            exception: true,
            updatedAt: true,
            order: { select: { number: true } },
          },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.shipment.count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    },
  );
  router.get(
    "/admin/orders/:id/fulfillment",
    auth,
    perm("orders.read"),
    async (req, res) => {
      const order = await db.order.findUnique({
        where: { id: id(req) },
        select: {
          id: true,
          version: true,
          status: true,
          reservations: {
            include: {
              balance: { select: { skuId: true, warehouseId: true } },
            },
          },
          serials: true,
          shipments: {
            include: shipmentInclude,
            orderBy: { createdAt: "desc" },
          },
        },
      });
      if (!order) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn.");
      sendData(res, order);
    },
  );
  router.post(
    "/admin/shipments/:id/actions",
    auth,
    perm("shipping.write"),
    csrf,
    async (req, res) =>
      sendData(
        res,
        await shipmentAction(
          db,
          config,
          req.user,
          id(req),
          validate(shipmentActionInput, req.body),
          key(req),
        ),
      ),
  );
  router.post(
    "/admin/orders/:id/serials",
    auth,
    perm("inventory.adjust"),
    csrf,
    async (req, res) => {
      const orderId = id(req),
        input = validate(serialInput, req.body);
      sendData(
        res,
        await keyedAdminMutation(
          db,
          req.user,
          "inventory.adjust",
          "POST /admin/orders/" + orderId + "/serials",
          key(req),
          input,
          async (tx) => {
            const order = await lockOrder(tx, orderId);
            requireVersion(order, input.expectedVersion);
            if (!["packing", "shipping", "completed"].includes(order.status))
              throw new AppError(
                409,
                "ORDER_STATE_CONFLICT",
                "Chỉ gắn serial khi đóng gói hoặc đã giao.",
              );
            const allocations = await tx.reservation.findMany({
              where: { orderId, balance: { skuId: input.skuId } },
            });
            const max = allocations.reduce((n, r) => n + r.quantity, 0);
            if (
              !max ||
              (await tx.orderSerial.count({
                where: { orderId, skuId: input.skuId },
              })) >= max
            )
              throw new AppError(
                409,
                "SERIAL_LIMIT",
                "Serial vượt số lượng SKU trong đơn.",
              );
            const row = await tx.orderSerial.create({
              data: {
                orderId,
                skuId: input.skuId,
                serial: input.serial,
                warrantyMonths: input.warrantyMonths,
              },
            });
            await tx.order.update({
              where: { id: orderId },
              data: { version: { increment: 1 } },
            });
            await auditAdmin(
              tx,
              req.user,
              "warranty.serial",
              "serial",
              row.id,
              null,
              row,
              input.reason,
            );
            return row;
          },
        ),
        201,
      );
    },
  );
  router.get("/orders/:id/after-sales", async (req, res) => {
    const order = await db.order.findUnique({ where: { id: id(req) } });
    if (!order) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn.");
    await customer(req, db, order);
    const [shipments, cases, serials] = await Promise.all([
      db.shipment.findMany({
        where: { orderId: order.id },
        include: shipmentInclude,
        orderBy: { createdAt: "desc" },
      }),
      db.serviceCase.findMany({
        where: { orderId: order.id },
        include: caseInclude,
        orderBy: { createdAt: "desc" },
      }),
      db.orderSerial.findMany({ where: { orderId: order.id } }),
    ]);
    sendData(res, {
      shipments: shipments.map((s) => ({
        id: s.id,
        trackingNumber: s.trackingNumber,
        status: s.status,
        events: s.events
          .filter((e) => e.applied)
          .map((e) => ({
            id: e.id,
            status: e.status,
            occurredAt: e.occurredAt,
          })),
      })),
      cases: cases.map((c) => ({
        id: c.id,
        kind: c.kind,
        status: c.status,
        reason: c.reason,
        evidence: c.evidence,
        items: c.items,
        resolution: c.resolution,
        refundAmount: c.refundAmount,
        createdAt: c.createdAt,
        history: c.history.map((h) => ({
          id: h.id,
          status: h.status,
          note: h.note,
          createdAt: h.createdAt,
        })),
      })),
      serials: serials.map((s) => ({
        id: s.id,
        skuId: s.skuId,
        serial: s.serial,
        warrantyMonths: s.warrantyMonths,
        warrantyExpiresAt:
          order.completedAt && s.warrantyMonths
            ? warrantyEnd(order.completedAt, s.warrantyMonths)
            : null,
      })),
      completedAt: order.completedAt,
      policy: order.afterSalesPolicy,
    });
  });
  router.post("/orders/:id/service-cases", csrf, async (req, res) =>
    sendData(
      res,
      await createServiceCase(
        db,
        config,
        id(req),
        validate(caseInput, req.body),
        key(req),
        (tx, order) => customer(req, tx, order),
      ),
      201,
    ),
  );
  router.post(
    "/admin/orders/:id/delivery-return",
    auth,
    perm("support.write"),
    csrf,
    async (req, res) =>
      sendData(
        res,
        await createDeliveryReturn(
          db,
          req.user,
          id(req),
          validate(
            z
              .object({
                expectedVersion: z.number().int().positive(),
                reason: why,
              })
              .strict(),
            req.body,
          ),
          key(req),
        ),
        201,
      ),
  );
  router.get(
    "/admin/service-cases",
    auth,
    perm("support.read"),
    async (req, res) => {
      const { page, pageSize, status, orderId } = validate(
          paginationSchema
            .extend({
              status: z
                .enum([
                  "requested",
                  "approved",
                  "rejected",
                  "received",
                  "inspected",
                  "repairing",
                  "resolved",
                  "refund_approved",
                  "refunded",
                  "closed",
                ])
                .optional(),
              orderId: uuidSchema.optional(),
            })
            .strict(),
          req.query,
        ),
        where = {
          ...(status ? { status } : {}),
          ...(orderId ? { orderId } : {}),
        };
      const [rows, total] = await db.$transaction([
        db.serviceCase.findMany({
          where,
          select: {
            id: true,
            orderId: true,
            kind: true,
            status: true,
            createdAt: true,
            order: { select: { number: true } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.serviceCase.count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    },
  );
  router.get(
    "/admin/service-cases/:id",
    auth,
    perm("support.read"),
    async (req, res) => {
      const row = await db.serviceCase.findUnique({
        where: { id: id(req) },
        include: {
          ...caseInclude,
          order: {
            select: {
              id: true,
              number: true,
              status: true,
              paymentMethod: true,
              payment: { select: { id: true } },
              items: { include: { components: true } },
              reservations: {
                include: {
                  balance: { select: { skuId: true, warehouseId: true } },
                },
              },
            },
          },
        },
      });
      if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy hồ sơ.");
      sendData(res, row);
    },
  );
  router.post(
    "/admin/service-cases/:id/actions",
    auth,
    csrf,
    async (req, res) =>
      sendData(
        res,
        await caseAction(
          db,
          req.user,
          id(req),
          validate(caseActionInput, req.body),
          key(req),
        ),
      ),
  );
}
