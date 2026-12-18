import { sendData } from "../utils/response.js";
import { validate } from "../validators/common.js";
import { dateRange } from "../validators/admin.js";
import { requireUser, requirePermission } from "../middlewares/security.js";
export function adminReportRoutes(router, db, sessions) {
  router.get(
    "/admin/reports/summary",
    requireUser(sessions),
    requirePermission(db, "reports.read"),
    async (req, res) => {
      const { from, to } = validate(dateRange, req.query),
        range = { gte: new Date(from), lt: new Date(to) };
      const [orders, cancelled, cash, movements, legacy, remittances] =
        await db.$transaction([
          db.order.aggregate({
            where: { status: "completed", completedAt: range },
            _count: { id: true },
            _sum: {
              subtotal: true,
              discountTotal: true,
              shippingFee: true,
              assemblyFee: true,
              taxTotal: true,
              grandTotal: true,
            },
          }),
          db.order.aggregate({
            where: {
              status: { in: ["cancelled", "expired"] },
              updatedAt: range,
            },
            _count: { id: true },
            _sum: { grandTotal: true },
          }),
          db.cashEvent.groupBy({
            by: ["kind"],
            where: { occurredAt: range },
            _sum: { amount: true },
            _count: { id: true },
          }),
          db.stockMovement.aggregate({
            where: { createdAt: range },
            _count: { id: true },
            _sum: { quantityDelta: true, reservedDelta: true },
          }),
          db.order.count({ where: { status: "completed", completedAt: null } }),
          db.$queryRaw`SELECT COUNT(*)::int AS count, COALESCE(SUM((remittance->>'netRemitted')::bigint),0)::bigint AS "netRemitted", COALESCE(SUM((remittance->>'carrierFee')::bigint),0)::bigint AS "carrierFees" FROM "CashEvent" WHERE kind='cod_collection' AND remittance IS NOT NULL AND "occurredAt">=${new Date(from)} AND "occurredAt"<${new Date(to)}`,
        ]);
      const value = (key) => orders._sum[key] || 0n,
        collected = cash
          .filter((r) =>
            ["cod_collection", "online_collection"].includes(r.kind),
          )
          .reduce((n, r) => n + (r._sum.amount || 0n), 0n),
        refunded = cash.find((r) => r.kind === "refund")?._sum.amount || 0n;
      sendData(res, {
        from,
        to,
        currency: "VND",
        basis:
          "completedAt for completed order value; occurredAt for recorded cash; [from,to)",
        completed: {
          count: orders._count.id,
          subtotal: value("subtotal"),
          discountTotal: value("discountTotal"),
          merchandiseAfterDiscount: value("subtotal") - value("discountTotal"),
          shippingFee: value("shippingFee"),
          assemblyFee: value("assemblyFee"),
          taxTotal: value("taxTotal"),
          orderValue: value("grandTotal"),
        },
        cancelled: {
          count: cancelled._count.id,
          orderValue: cancelled._sum.grandTotal || 0n,
        },
        cash: { collected, refunded, netCash: collected - refunded },
        carrierRemittances: remittances[0],
        inventory: {
          movementCount: movements._count.id,
          onHandNetChange: movements._sum.quantityDelta || 0,
          reservedNetChange: movements._sum.reservedDelta || 0,
        },
        legacyCompletedWithoutDate: legacy,
      });
    },
  );
}
