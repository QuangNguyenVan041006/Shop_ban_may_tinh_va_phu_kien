import { randomUUID } from "node:crypto";
import { AppError } from "../utils/app-error.js";
import { commerceTransaction } from "./checkout-service.js";
import {
  assertPermission,
  requireVersion,
  keyedAdminMutation,
  auditAdmin,
} from "./admin-service.js";
import {
  carrierPayload,
  viettelPost,
  carrierStatus,
  carrierDate,
} from "./viettelpost-service.js";
export const shipmentInclude = {
  events: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] },
};
export async function lockOrder(tx, id) {
  await tx.$queryRawUnsafe(
    'SELECT id FROM "Order" WHERE id=$1::uuid FOR UPDATE',
    id,
  );
  const row = await tx.order.findUnique({
    where: { id },
    include: { items: { include: { components: true } } },
  });
  if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn.");
  return row;
}
export async function fulfillmentPolicy(tx, config) {
  const p = await tx.fulfillmentPolicy.findUnique({
    where: { code: "current" },
  });
  if (!p || (p.testOnly && config.NODE_ENV !== "test"))
    throw new AppError(
      503,
      "FULFILLMENT_NOT_CONFIGURED",
      "Cửa hàng chưa công bố cấu hình vận chuyển và chính sách hậu mãi.",
    );
  return p.configuration;
}
export async function notify(tx, orderId, type, data = {}) {
  await tx.outboxEvent.create({
    data: { type, aggregateId: orderId, payload: { orderId, ...data } },
  });
}
export async function prepareShipment(db, config, actor, id, input, key) {
  return keyedAdminMutation(
    db,
    actor,
    "shipping.write",
    "POST /admin/orders/" + id + "/shipments",
    key,
    input,
    async (tx) => {
      const order = await lockOrder(tx, id);
      requireVersion(order, input.expectedVersion);
      if (order.status !== "packing")
        throw new AppError(
          409,
          "ORDER_STATE_CONFLICT",
          "Chỉ tạo vận đơn khi đang đóng gói.",
        );
      if (
        await tx.shipment.count({
          where: { orderId: id, status: { not: "cancelled" } },
        })
      )
        throw new AppError(
          409,
          "SHIPMENT_EXISTS",
          "Đơn đã có vận đơn. Cần đối chiếu hoặc hủy vận đơn cũ.",
        );
      const policy = await fulfillmentPolicy(tx, config),
        reference = "PC" + randomUUID().replaceAll("-", "");
      const row = await tx.shipment.create({
        data: {
          orderId: id,
          reference,
          mode: input.mode,
        expectedCod: order.paymentMethod === "cod" ? order.grandTotal : 0n,
          requestSnapshot: carrierPayload(order, policy, input, reference),
        },
      });
      await tx.order.update({
        where: { id },
        data: { version: { increment: 1 } },
      });
      await auditAdmin(
        tx,
        actor,
        "shipment.prepare",
        "shipment",
        row.id,
        null,
        { reference, mode: input.mode },
        input.reason,
      );
      return row;
    },
  );
}
export async function applyShipmentEvent(
  tx,
  shipment,
  status,
  { key, source, note, occurredAt, actorId = null },
) {
  // Callers lock the order first: stock and cash operations use the same lock order.
  const duplicate = await tx.shipmentEvent.findUnique({
    where: { eventKey: key },
  });
  if (duplicate) return { duplicate: true };
  const order = await tx.order.findUnique({ where: { id: shipment.orderId } });
  const terminal = ["delivered", "returned", "cancelled", "destroyed"].includes(
    shipment.status,
  );
  const stale = shipment.lastCarrierAt && occurredAt < shipment.lastCarrierAt;
  const allowed = {
    accepted: ["prepared", "submitting", "unknown", "accepted"],
    in_transit: ["accepted", "in_transit", "delivery_failed"],
    delivery_failed: ["accepted", "in_transit", "delivery_failed"],
    returning: ["accepted", "in_transit", "delivery_failed", "returning"],
    returned: ["accepted", "in_transit", "delivery_failed", "returning"],
    delivered: ["accepted", "in_transit", "delivery_failed"],
    cancelled: ["prepared", "accepted", "submitting", "cancelling", "unknown"],
    destroyed: ["in_transit", "delivery_failed", "returning"],
  };
  let applied =
    !terminal && !stale && !!allowed[status]?.includes(shipment.status);
  // Delivery confirmation never bypasses physical warehouse handover.
  if (
    [
      "in_transit",
      "delivered",
      "delivery_failed",
      "returning",
      "returned",
      "destroyed",
    ].includes(status) &&
    !["shipping", "delivery_failed"].includes(order.status)
  )
    applied = false;
  if (
    status === "cancelled" &&
    !["packing", "confirmed", "pending", "cancelled"].includes(order.status)
  )
    applied = false;
  await tx.shipmentEvent.create({
    data: {
      shipmentId: shipment.id,
      eventKey: key,
      status,
      source,
      note,
      occurredAt,
      actorId,
      applied,
    },
  });
  if (!applied) {
    if (!terminal && !stale)
      await tx.shipment.update({
        where: { id: shipment.id },
        data: {
          exception:
            "Trạng thái hãng cần đối chiếu với bàn giao kho hoặc trạng thái đơn.",
          version: { increment: 1 },
        },
      });
    return { applied: false };
  }
  await tx.shipment.update({
    where: { id: shipment.id },
    data: {
      status,
      ...(source === "webhook" ? { lastCarrierAt: occurredAt } : {}),
      version: { increment: 1 },
    },
  });
  const next =
    status === "delivered"
      ? "completed"
      : status === "delivery_failed"
        ? "delivery_failed"
        : ["returned", "destroyed"].includes(status)
          ? "returned"
          : status === "in_transit" && order.status === "delivery_failed"
            ? "shipping"
            : null;
  if (next && next !== order.status) {
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: next,
        version: { increment: 1 },
        ...(next === "completed" ? { completedAt: occurredAt } : {}),
      },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: next,
        actorId,
        reason: note,
      },
    });
  }
  await notify(tx, order.id, "shipment.status-changed", {
    shipmentId: shipment.id,
    status,
  });
  return { applied: true };
}
export async function shipmentAction(
  db,
  config,
  actor,
  id,
  input,
  key,
  fetcher,
) {
  if (["submit", "cancel"].includes(input.action)) {
    // Persist intent before network I/O. Timeout/crash stays ambiguous; never auto-repeat creation.
    const claim = await commerceTransaction(db, async (tx) => {
      await assertPermission(tx, actor, "shipping.write");
      const s = await tx.shipment.findUnique({ where: { id } });
      if (!s) throw new AppError(404, "NOT_FOUND", "Không tìm thấy vận đơn.");
      const order = await lockOrder(tx, s.orderId),
        row = await tx.shipment.findUnique({ where: { id } });
      if (["submitting", "cancelling", "unknown"].includes(row.status))
        return { send: false, row };
      requireVersion(row, input.expectedVersion);
      const submit = input.action === "submit";
      if (
        row.mode !== "api" ||
        (submit ? row.status !== "prepared" : row.status !== "accepted") ||
        order.status !== "packing"
      )
        throw new AppError(
          409,
          "SHIPMENT_STATE_CONFLICT",
          "Không thể gửi thao tác cho trạng thái này.",
        );
      if (!config.VTP_ENABLED || !config.VTP_TOKEN)
        throw new AppError(
          503,
          "CARRIER_NOT_CONFIGURED",
          "Chưa bật kết nối Viettel Post hoặc thiếu token.",
        );
      const changed = await tx.shipment.update({
        where: { id },
        data: {
          status: submit ? "submitting" : "cancelling",
          version: { increment: 1 },
        },
      });
      await auditAdmin(
        tx,
        actor,
        "shipment." + input.action,
        "shipment",
        id,
        { status: row.status },
        { status: changed.status },
        input.reason,
      );
      return { send: true, row: changed };
    });
    if (!claim.send) return claim.row;
    let result;
    try {
      result = await viettelPost(config, fetcher).call(
        input.action === "submit"
          ? "/v2/order/createOrder"
          : "/v2/order/UpdateOrder",
        input.action === "submit"
          ? claim.row.requestSnapshot
          : {
              TYPE: 4,
              ORDER_NUMBER: claim.row.trackingNumber,
              NOTE: "Shop cancellation " + claim.row.reference,
            },
      );
      if (
        input.action === "submit" &&
        !/^[A-Za-z0-9_-]{1,100}$/.test(result?.ORDER_NUMBER || "")
      )
        throw Error("Missing tracking");
    } catch {
      await db.shipment.updateMany({
        where: { id, status: claim.row.status },
        data: {
          status: "unknown",
          exception:
            "Kết quả chưa xác định. Đối chiếu trên cổng Viettel Post rồi gắn mã vận đơn hoặc xác nhận hủy thủ công.",
          version: { increment: 1 },
        },
      });
      return db.shipment.findUnique({
        where: { id },
        include: shipmentInclude,
      });
    }
    return commerceTransaction(db, async (tx) => {
      await lockOrder(tx, claim.row.orderId);
      const s = await tx.shipment.findUnique({ where: { id } });
      if (s.status !== claim.row.status) return s;
      if (input.action === "submit")
        await tx.shipment.update({
          where: { id },
          data: {
            trackingNumber: result.ORDER_NUMBER,
            carrierFee:
              Number.isSafeInteger(result.MONEY_TOTAL) &&
              result.MONEY_TOTAL >= 0
                ? BigInt(result.MONEY_TOTAL)
                : null,
          },
        });
      await applyShipmentEvent(
        tx,
        s,
        input.action === "submit" ? "accepted" : "cancelled",
        {
          key: "api:" + id + ":" + input.action,
          source: "api",
          note: input.reason,
          occurredAt: new Date(),
          actorId: actor.id,
        },
      );
      return tx.shipment.findUnique({
        where: { id },
        include: shipmentInclude,
      });
    });
  }
  return keyedAdminMutation(
    db,
    actor,
    "shipping.write",
    "POST /admin/shipments/" + id + "/actions",
    key,
    input,
    async (tx) => {
      const s = await tx.shipment.findUnique({ where: { id } });
      if (!s) throw new AppError(404, "NOT_FOUND", "Không tìm thấy vận đơn.");
      await lockOrder(tx, s.orderId);
      let row = await tx.shipment.findUnique({ where: { id } });
      requireVersion(row, input.expectedVersion);
      if (
        ["submitting", "cancelling"].includes(row.status) &&
        Date.now() - row.updatedAt.getTime() < 60000
      )
        throw new AppError(
          409,
          "CARRIER_REQUEST_ACTIVE",
          "Yêu cầu hãng đang chạy. Chờ ít nhất một phút rồi đối chiếu trước khi xác nhận thủ công.",
        );
      if (!input.reference)
        throw new AppError(
          422,
          "EVIDENCE_REQUIRED",
          "Cần mã bằng chứng đối chiếu với Viettel Post.",
        );
      if (input.action === "attach") {
        if (
          !input.trackingNumber ||
          !["prepared", "submitting", "unknown"].includes(row.status)
        )
          throw new AppError(
            409,
            "SHIPMENT_STATE_CONFLICT",
            "Không thể gắn mã cho vận đơn này.",
          );
        row = await tx.shipment.update({
          where: { id },
          data: { trackingNumber: input.trackingNumber, exception: null },
        });
      } else if (!input.status)
        throw new AppError(422, "VALIDATION_ERROR", "Thiếu trạng thái.");
      const result = await applyShipmentEvent(
        tx,
        row,
        input.action === "attach" ? "accepted" : input.status,
        {
          key: "manual:" + actor.id + ":" + key,
          source: "manual",
          note: input.reason.slice(0, 800) + " · " + input.reference,
          occurredAt: new Date(),
          actorId: actor.id,
        },
      );
      if (!result.applied)
        throw new AppError(
          409,
          "SHIPMENT_STATE_CONFLICT",
          "Trạng thái không phù hợp với đơn hoặc bàn giao kho.",
        );
      await auditAdmin(
        tx,
        actor,
        "shipment.manual",
        "shipment",
        id,
        { status: s.status },
        input,
        input.reason,
      );
      return tx.shipment.findUnique({
        where: { id },
        include: shipmentInclude,
      });
    },
  );
}
export async function processCarrierWebhooks(db, limit = 100) {
  let processed = 0;
  for (let n = 0; n < limit; n++) {
    const worked = await commerceTransaction(db, async (tx) => {
      const jobs = await tx.$queryRawUnsafe(
        "SELECT id FROM \"CarrierWebhook\" WHERE state IN ('pending','unmatched') AND attempts < 20 AND (attempts=0 OR \"createdAt\" + attempts * interval '1 minute' < now()) ORDER BY \"createdAt\",id FOR UPDATE SKIP LOCKED LIMIT 1",
      );
      if (!jobs.length) return false;
      const job = await tx.carrierWebhook.findUnique({
          where: { id: jobs[0].id },
        }),
        d = job.payload;
      const s = await tx.shipment.findFirst({
        where: { trackingNumber: d.ORDER_NUMBER },
      });
      if (!s) {
        await tx.carrierWebhook.update({
          where: { id: job.id },
          data: {
            state: "unmatched",
            attempts: { increment: 1 },
            error: "TRACKING_NOT_FOUND",
          },
        });
        return true;
      }
      await lockOrder(tx, s.orderId);
      const row = await tx.shipment.findUnique({ where: { id: s.id } }),
        status = carrierStatus(d.ORDER_STATUS);
      if (
        d.MONEY_COLLECTION !== undefined &&
        BigInt(d.MONEY_COLLECTION) !== row.expectedCod
      )
        await tx.shipment.update({
          where: { id: s.id },
          data: {
            exception: "Tiền COD hãng báo khác tổng đơn; cần đối chiếu.",
            version: { increment: 1 },
          },
        });
      if (status)
        await applyShipmentEvent(tx, row, status, {
          key: "vtp:" + job.digest,
          source: "webhook",
          note: "Viettel Post: " + d.ORDER_STATUS,
          occurredAt: carrierDate(d.ORDER_STATUSDATE),
        });
      await tx.carrierWebhook.update({
        where: { id: job.id },
        data: {
          state: status ? "processed" : "ignored",
          processedAt: new Date(),
          attempts: { increment: 1 },
          error: null,
        },
      });
      return true;
    });
    if (!worked) break;
    processed++;
  }
  return processed;
}
