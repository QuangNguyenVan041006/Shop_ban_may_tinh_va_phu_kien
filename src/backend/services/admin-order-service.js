import { AppError } from "../utils/app-error.js";
import {
  keyedAdminMutation,
  assertPermission,
  requireVersion,
  auditAdmin,
} from "./admin-service.js";
import { dispatchStock } from "./admin-inventory-service.js";
import { releaseStock } from "./order-stock-service.js";
export const adminOrderInclude = {
  items: { include: { components: true } },
  history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  reservations: {
    include: { balance: { include: { sku: true, warehouse: true } } },
  },
  cashEvents: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] },
};
export async function transitionOrder(db, actor, id, input, key) {
  const permission = ["packing", "shipping"].includes(input.status)
    ? "inventory.adjust"
    : "orders.transition";
  return keyedAdminMutation(
    db,
    actor,
    permission,
    "POST /admin/orders/" + id + "/transitions",
    key,
    input,
    async (tx) => {
      await assertPermission(tx, actor, "orders.read");
      await tx.$queryRawUnsafe(
        'SELECT id FROM "Order" WHERE id=$1::uuid FOR UPDATE',
        id,
      );
      const order = await tx.order.findUnique({ where: { id } });
      requireVersion(order, input.expectedVersion);
      const allowed = {
        confirmed: ["pending"],
        packing: ["confirmed"],
        shipping: ["packing"],
        completed: ["shipping"],
        cancelled: ["pending", "confirmed", "packing"],
      };
      if (!allowed[input.status].includes(order.status))
        throw new AppError(
          409,
          "ORDER_STATE_CONFLICT",
          "Không thể chuyển trạng thái đơn theo hướng này.",
        );
      if (
        order.status === "pending" &&
        order.expiresAt &&
        order.expiresAt <= new Date()
      )
        throw new AppError(
          409,
          "ORDER_EXPIRED",
          "Đơn đã hết thời hạn xác nhận.",
        );
      if (input.status === "cancelled") {
        if (order.status === "packing")
          await assertPermission(tx, actor, "inventory.adjust");
        if (order.paymentStatus !== "pending")
          throw new AppError(
            409,
            "PAYMENT_STATE_CONFLICT",
            "Đơn đã có tiền phải xử lý theo quy trình hoàn tiền.",
          );
        await releaseStock(tx, order, input.reason);
      }
      if (["shipping", "completed"].includes(input.status) && !input.reference)
        throw new AppError(
          422,
          "EVIDENCE_REQUIRED",
          "Cần mã bàn giao hoặc tham chiếu xác nhận giao hàng.",
        );
      if (input.status === "shipping")
        await dispatchStock(tx, order, actor, input.reason);
      const next = await tx.order.update({
        where: { id },
        data: {
          status: input.status,
          version: { increment: 1 },
          ...(input.status === "confirmed" ? { expiresAt: null } : {}),
          ...(input.status === "shipping"
            ? { shippedAt: new Date(), shippingReference: input.reference }
            : {}),
          ...(input.status === "completed" ? { completedAt: new Date() } : {}),
          ...(input.status === "cancelled"
            ? { paymentStatus: "cancelled" }
            : {}),
        },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: next.status,
          actorId: actor.id,
          reason: input.reason,
        },
      });
      await auditAdmin(
        tx,
        actor,
        "order.transition",
        "order",
        id,
        { status: order.status, version: order.version },
        {
          status: next.status,
          version: next.version,
          reference: input.reference || null,
        },
        input.reason,
      );
      await tx.outboxEvent.create({
        data: {
          type: "order.status-changed",
          aggregateId: id,
          payload: { orderId: id, status: next.status },
        },
      });
      return tx.order.findUnique({ where: { id }, include: adminOrderInclude });
    },
  );
}
export async function recordCash(db, actor, id, input, key) {
  return keyedAdminMutation(
    db,
    actor,
    "payments.reconcile",
    "POST /admin/orders/" + id + "/cash-events",
    key,
    input,
    async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "Order" WHERE id=$1::uuid FOR UPDATE',
        id,
      );
      const order = await tx.order.findUnique({ where: { id } });
      requireVersion(order, input.expectedVersion);
      if (order.status !== "completed" || order.paymentMethod !== "cod")
        throw new AppError(
          409,
          "ORDER_STATE_CONFLICT",
          "Chỉ ghi nhận thu/hoàn tiền cho đơn COD đã giao hoàn tất.",
        );
      const occurredAt = new Date(input.occurredAt);
      if (occurredAt > new Date() || occurredAt < order.createdAt)
        throw new AppError(
          422,
          "DATE_INVALID",
          "Thời điểm chứng từ phải nằm từ lúc tạo đơn đến hiện tại.",
        );
      const totals = await tx.cashEvent.groupBy({
          by: ["kind"],
          where: { orderId: id },
          _sum: { amount: true },
        }),
        collected =
          totals.find((r) => r.kind === "cod_collection")?._sum.amount || 0n,
        refunded = totals.find((r) => r.kind === "refund")?._sum.amount || 0n,
        amount = BigInt(input.amount);
      if (
        input.kind === "cod_collection" &&
        (collected !== 0n ||
          order.paymentStatus !== "pending" ||
          amount !== order.grandTotal)
      )
        throw new AppError(
          409,
          "CASH_COLLECTION_CONFLICT",
          "Thu COD phải đúng tổng đơn và chỉ ghi nhận một lần.",
        );
      if (
        input.kind === "refund" &&
        (collected === 0n || amount > collected - refunded)
      )
        throw new AppError(
          409,
          "REFUND_LIMIT",
          "Tiền hoàn vượt số đã thu còn lại.",
        );
      await tx.cashEvent.create({
        data: {
          orderId: id,
          kind: input.kind,
          amount,
          reference: input.reference,
          reason: input.reason,
          actorId: actor.id,
          operationKey: "cash:" + actor.id + ":" + key,
          occurredAt,
        },
      });
      const paymentStatus =
        input.kind === "cod_collection"
          ? "paid"
          : refunded + amount === collected
            ? "refunded"
            : "partially_refunded";
      await tx.order.update({
        where: { id },
        data: { paymentStatus, version: { increment: 1 } },
      });
      await auditAdmin(
        tx,
        actor,
        "order.cash-record",
        "order",
        id,
        { paymentStatus: order.paymentStatus },
        {
          paymentStatus,
          kind: input.kind,
          amount: input.amount,
          reference: input.reference,
          occurredAt: input.occurredAt,
        },
        input.reason,
      );
      return tx.order.findUnique({ where: { id }, include: adminOrderInclude });
    },
  );
}

export function adminOrderView(row, permissions) {
  const cashEventsVisible =
    permissions.includes("payments.reconcile") ||
    permissions.includes("reports.read");
  return {
    ...row,
    cashEventsVisible,
    cashEvents: cashEventsVisible ? row.cashEvents : [],
    reservations: row.reservations?.map((r) => ({
      ...r,
      balance: permissions.includes("inventory.read")
        ? r.balance
        : {
            id: r.balance.id,
            sku: r.balance.sku,
            warehouse: r.balance.warehouse,
          },
    })),
  };
}
