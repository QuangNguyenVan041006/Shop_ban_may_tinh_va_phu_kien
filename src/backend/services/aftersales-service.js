import { AppError } from "../utils/app-error.js";
import { commerceTransaction } from "./checkout-service.js";
import { fingerprint } from "./checkout-policy-service.js";
import { jsonSafe } from "../utils/response.js";
import {
  assertPermission,
  requireVersion,
  keyedAdminMutation,
  auditAdmin,
} from "./admin-service.js";
import { lockOrder, fulfillmentPolicy, notify } from "./fulfillment-service.js";
const evidenceNote = (reason, reference) =>
  reason.slice(0, 800) + (reference ? " · " + reference : "");
export const caseInclude = {
  history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  receipts: true,
};
export function warrantyEnd(start, months) {
  const d = new Date(start),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const endOfMonth = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, endOfMonth));
  return d;
}
export function physicalItems(order, requested) {
  const result = new Map();
  for (const r of requested) {
    const line = order.items.find((i) => i.id === r.orderItemId);
    if (!line || r.quantity > line.quantity)
      throw new AppError(
        422,
        "CASE_QUANTITY_INVALID",
        "Sản phẩm hoặc số lượng không thuộc đơn.",
      );
    for (const c of line.components.length
      ? line.components
      : [{ skuId: line.skuId, quantity: 1 }])
      result.set(c.skuId, (result.get(c.skuId) || 0) + r.quantity * c.quantity);
  }
  return result;
}
export async function createServiceCase(
  db,
  config,
  orderId,
  input,
  key,
  authorize,
) {
  return commerceTransaction(db, async (tx) => {
    const order = await lockOrder(tx, orderId),
      identity = await authorize(tx, order),
      ownerKey = "case:" + identity;
    const route = "POST /orders/" + orderId + "/service-cases",
      requestHash = fingerprint(input);
    await tx.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      ownerKey + route + key,
    );
    const old = await tx.idempotencyRecord.findUnique({
      where: { ownerKey_route_key: { ownerKey, route, key } },
    });
    if (old) {
      if (old.requestHash !== requestHash)
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Khóa yêu cầu đã dùng với nội dung khác.",
        );
      return old.response;
    }
    if (order.status !== "completed" || !order.completedAt)
      throw new AppError(
        409,
        "ORDER_STATE_CONFLICT",
        "Chỉ tiếp nhận hậu mãi cho đơn đã giao có thời điểm giao xác nhận.",
      );
    if (
      new Set(input.items.map((i) => i.orderItemId)).size !== input.items.length
    )
      throw new AppError(
        422,
        "DUPLICATE_ITEM",
        "Mỗi mặt hàng chỉ được chọn một lần.",
      );
    physicalItems(order, input.items);
    const policy =
      order.afterSalesPolicy || (await fulfillmentPolicy(tx, config));
    if (
      input.kind === "return" &&
      (policy.returnDays === 0 ||
        Date.now() > +order.completedAt + policy.returnDays * 86400000)
    )
      throw new AppError(
        409,
        "RETURN_WINDOW_EXPIRED",
        "Đã hết thời hạn tiếp nhận đổi trả theo chính sách.",
      );
    for (const item of input.items) {
      const line = order.items.find((l) => l.id === item.orderItemId);
      if (input.kind === "warranty") {
        const returns = await tx.serviceCase.findMany({
          where: {
            orderId,
            kind: "return",
            status: "closed",
            resolution: { in: ["refund", "restocked"] },
          },
        });
        const returned = returns.reduce(
          (sum, c) =>
            sum +
            c.items
              .filter((i) => i.orderItemId === line.id)
              .reduce((n, i) => n + i.quantity, 0),
          0,
        );
        if (item.quantity > line.quantity - returned)
          throw new AppError(
            409,
            "WARRANTY_NOT_OWNED",
            "Hàng đã hoàn trả/hoàn tiền không còn quyền gửi bảo hành theo đơn này.",
          );
        let months = line.warrantyMonthsSnapshot;
        if (item.serial) {
          const serial = await tx.orderSerial.findFirst({
            where: { orderId, serial: item.serial },
          });
          if (
            !serial ||
            ![line.skuId, ...line.components.map((c) => c.skuId)].includes(
              serial.skuId,
            ) ||
            item.quantity !== 1
          )
            throw new AppError(
              422,
              "SERIAL_INVALID",
              "Serial không thuộc sản phẩm/đơn hoặc số lượng khác 1.",
            );
          months = serial.warrantyMonths;
        }
        if (!months || new Date() > warrantyEnd(order.completedAt, months))
          throw new AppError(
            409,
            "WARRANTY_EXPIRED",
            "Chưa có quyền lợi bảo hành hợp lệ hoặc đã hết hạn.",
          );
      }
    }
    const previous = await tx.serviceCase.findMany({
      where: { orderId, status: { notIn: ["rejected", "closed"] } },
    });
    if (
      previous.some((c) =>
        c.items.some((i) =>
          input.items.some((r) => r.orderItemId === i.orderItemId),
        ),
      )
    )
      throw new AppError(
        409,
        "CASE_ALREADY_OPEN",
        "Sản phẩm đang có hồ sơ hậu mãi chưa đóng.",
      );
    if (input.kind === "return") {
      const closed = await tx.serviceCase.findMany({
        where: { orderId, kind: "return", status: { not: "rejected" } },
      });
      for (const item of input.items) {
        const used = closed.reduce(
          (sum, c) =>
            sum +
            c.items
              .filter((i) => i.orderItemId === item.orderItemId)
              .reduce((n, i) => n + i.quantity, 0),
          0,
        );
        if (
          used + item.quantity >
          order.items.find((i) => i.id === item.orderItemId).quantity
        )
          throw new AppError(
            409,
            "RETURN_QUANTITY_EXCEEDED",
            "Số lượng đổi trả vượt số đã mua còn lại.",
          );
      }
    }
    const row = await tx.serviceCase.create({
      data: {
        orderId,
        ...input,
        policySnapshot: policy,
        history: { create: { status: "requested", note: input.reason } },
      },
      include: caseInclude,
    });
    await notify(tx, orderId, "service-case.created", {
      caseId: row.id,
      kind: input.kind,
    });
    await tx.idempotencyRecord.create({
      data: {
        ownerKey,
        route,
        key,
        requestHash,
        response: jsonSafe(row),
        statusCode: 201,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    return row;
  });
}
export async function createDeliveryReturn(db, actor, id, input, key) {
  return keyedAdminMutation(
    db,
    actor,
    "support.write",
    "POST /admin/orders/" + id + "/delivery-return",
    key,
    input,
    async (tx) => {
      const order = await lockOrder(tx, id);
      requireVersion(order, input.expectedVersion);
      if (
        order.status !== "returned" ||
        (await tx.serviceCase.count({
          where: { orderId: id, kind: "delivery_return" },
        }))
      )
        throw new AppError(
          409,
          "ORDER_STATE_CONFLICT",
          "Đơn chưa hoàn về hoặc đã có phiếu tiếp nhận.",
        );
      const row = await tx.serviceCase.create({
        data: {
          orderId: id,
          kind: "delivery_return",
          status: "approved",
          reason: input.reason,
          evidence: [],
          policySnapshot: { source: "carrier-return" },
          items: order.items.map((i) => ({
            orderItemId: i.id,
            quantity: i.quantity,
          })),
          history: {
            create: {
              status: "approved",
              note: input.reason,
              actorId: actor.id,
            },
          },
        },
        include: caseInclude,
      });
      await auditAdmin(
        tx,
        actor,
        "case.delivery-return",
        "service-case",
        row.id,
        null,
        { orderId: id },
        input.reason,
      );
      return row;
    },
  );
}
export async function caseAction(db, actor, id, input, key) {
  const permission = ["receive", "inspect"].includes(input.action)
    ? "inventory.adjust"
    : input.action === "approve_refund"
      ? "returns.approve"
      : "support.write";
  return keyedAdminMutation(
    db,
    actor,
    permission,
    "POST /admin/service-cases/" + id + "/actions",
    key,
    input,
    async (tx) => {
      const found = await tx.serviceCase.findUnique({ where: { id } });
      if (!found) throw new AppError(404, "NOT_FOUND", "Không tìm thấy hồ sơ.");
      const order = await lockOrder(tx, found.orderId),
        row = await tx.serviceCase.findUnique({
          where: { id },
          include: caseInclude,
        });
      requireVersion(row, input.expectedVersion);
      let data = {};
      const allowed = {
        approve: ["requested"],
        reject: ["requested"],
        receive: ["approved"],
        inspect: ["received"],
        repair: ["inspected", "repairing"],
        resolve: ["inspected", "repairing"],
        approve_refund: ["resolved"],
        close: ["resolved", "refund_approved", "refunded"],
      };
      if (!allowed[input.action].includes(row.status))
        throw new AppError(
          409,
          "CASE_STATE_CONFLICT",
          "Thao tác không phù hợp trạng thái hồ sơ.",
        );
      if (input.action === "approve") data.status = "approved";
      if (input.action === "reject") data.status = "rejected";
      if (input.action === "receive") {
        if (!input.reference || !input.receipts)
          throw new AppError(
            422,
            "EVIDENCE_REQUIRED",
            "Cần mã phiếu nhận và phân bổ hàng thực nhận.",
          );
        const required = physicalItems(order, row.items),
          seen = new Set();
        for (const r of input.receipts) {
          if (seen.has(r.balanceId))
            throw new AppError(
              422,
              "DUPLICATE_ITEM",
              "Trùng phân bổ nhận hàng.",
            );
          seen.add(r.balanceId);
          const reservation = await tx.reservation.findUnique({
            where: {
              orderId_balanceId: { orderId: order.id, balanceId: r.balanceId },
            },
            include: { balance: true },
          });
          if (
            !reservation ||
            reservation.status !== "consumed" ||
            r.quantity > reservation.quantity
          )
            throw new AppError(
              422,
              "ALLOCATION_INVALID",
              "Hàng nhận phải thuộc phân bổ đã xuất cho đơn.",
            );
          const sku = reservation.balance.skuId;
          required.set(sku, (required.get(sku) || 0) - r.quantity);
          if (row.kind !== "warranty") {
            const received = await tx.returnReceipt.aggregate({
              where: {
                balanceId: r.balanceId,
                serviceCase: { orderId: order.id, kind: { not: "warranty" } },
              },
              _sum: { quantity: true },
            });
            if (
              (received._sum.quantity || 0) + r.quantity >
              reservation.quantity
            )
              throw new AppError(
                409,
                "RETURN_QUANTITY_EXCEEDED",
                "Tổng hàng nhận vượt lượng đã xuất.",
              );
          }
          await tx.returnReceipt.create({
            data: {
              caseId: id,
              balanceId: r.balanceId,
              quantity: r.quantity,
              actorId: actor.id,
            },
          });
        }
        if ([...required.values()].some((n) => n !== 0))
          throw new AppError(
            422,
            "ALLOCATION_INVALID",
            "Phải nhận đúng các SKU và số lượng trên phiếu; bộ PC nhận theo linh kiện.",
          );
        data = { status: "received", receiptReference: input.reference };
      }
      if (input.action === "inspect") {
        if (!input.receipts || input.receipts.length !== row.receipts.length)
          throw new AppError(
            422,
            "INSPECTION_REQUIRED",
            "Cần kết quả kiểm tra cho toàn bộ hàng đã nhận.",
          );
        const seen = new Set();
        for (const r of [...input.receipts].sort((a, b) =>
          a.balanceId.localeCompare(b.balanceId),
        )) {
          const receipt = row.receipts.find((x) => x.balanceId === r.balanceId);
          if (
            !receipt ||
            seen.has(r.balanceId) ||
            receipt.quantity !== r.quantity ||
            !r.disposition ||
            (row.kind === "warranty" && r.disposition !== "customer")
          )
            throw new AppError(
              422,
              "INSPECTION_INVALID",
              "Kết quả kiểm tra không khớp; hàng bảo hành thuộc khách.",
            );
          seen.add(r.balanceId);
          if (r.disposition === "saleable") {
            const balance = await tx.inventoryBalance.findUnique({
              where: { id: r.balanceId },
              include: { warehouse: true },
            });
            if (!balance.warehouse.active)
              throw new AppError(
                409,
                "WAREHOUSE_UNAVAILABLE",
                "Kho gốc chưa hoạt động.",
              );
            await tx.$queryRawUnsafe(
              'SELECT id FROM "InventoryBalance" WHERE id=$1::uuid FOR UPDATE',
              balance.id,
            );
            const changed = await tx.inventoryBalance.updateMany({
              where: {
                id: balance.id,
                onHand: { lte: 2147483647 - r.quantity },
              },
              data: {
                onHand: { increment: r.quantity },
                version: { increment: 1 },
              },
            });
            if (!changed.count)
              throw new AppError(409, "STOCK_CONFLICT", "Tồn vượt giới hạn.");
            await tx.stockMovement.create({
              data: {
                balanceId: balance.id,
                orderId: order.id,
                quantityDelta: r.quantity,
                actorId: actor.id,
                reason: input.reason.slice(0, 300),
                operationKey: "case-restock:" + receipt.id,
              },
            });
          }
          await tx.returnReceipt.update({
            where: { id: receipt.id },
            data: { disposition: r.disposition, inspectionNote: input.reason },
          });
        }
        data.status = "inspected";
      }
      if (input.action === "repair") {
        if (row.kind !== "warranty")
          throw new AppError(
            409,
            "CASE_STATE_CONFLICT",
            "Chỉ sửa chữa hồ sơ bảo hành.",
          );
        data = { status: "repairing", resolutionNote: input.reason };
      }
      if (input.action === "resolve") {
        if (!input.resolution || !input.reference)
          throw new AppError(
            422,
            "EVIDENCE_REQUIRED",
            "Cần kết quả và chứng từ xử lý.",
          );
        if (input.resolution === "refund" && row.kind !== "return")
          throw new AppError(
            422,
            "CASE_STATE_CONFLICT",
            "Chỉ hồ sơ đổi trả có thể đề nghị hoàn tiền.",
          );
        if (input.resolution === "replaced") {
          await assertPermission(tx, actor, "inventory.adjust");
          // Replacement of the same physical SKUs, with a separate stock issue.
          for (const receipt of [...row.receipts].sort((a, b) =>
            a.balanceId.localeCompare(b.balanceId),
          )) {
            await tx.$queryRawUnsafe(
              'SELECT id FROM "InventoryBalance" WHERE id=$1::uuid FOR UPDATE',
              receipt.balanceId,
            );
            const b = await tx.inventoryBalance.findUnique({
              where: { id: receipt.balanceId },
              include: { warehouse: true },
            });
            if (!b.warehouse.active || b.onHand - b.reserved < receipt.quantity)
              throw new AppError(
                409,
                "OUT_OF_STOCK",
                "Không đủ tồn bán được để đổi cùng SKU.",
              );
            await tx.inventoryBalance.update({
              where: { id: b.id },
              data: {
                onHand: { decrement: receipt.quantity },
                version: { increment: 1 },
              },
            });
            await tx.stockMovement.create({
              data: {
                balanceId: b.id,
                orderId: order.id,
                quantityDelta: -receipt.quantity,
                actorId: actor.id,
                reason: input.reason.slice(0, 300),
                operationKey: "case-replace:" + receipt.id,
              },
            });
          }
        }
        data = {
          status: "resolved",
          resolution: input.resolution,
          resolutionNote: evidenceNote(input.reason, input.reference),
        };
      }
      if (input.action === "approve_refund") {
        if (row.resolution !== "refund" || !input.amount || !input.reference)
          throw new AppError(
            422,
            "REFUND_INVALID",
            "Cần hồ sơ đề nghị hoàn, số tiền và chứng từ duyệt.",
          );
        const collection = await tx.cashEvent.aggregate({
            where: {
              orderId: order.id,
              kind: { in: ["cod_collection", "online_collection"] },
            },
            _sum: { amount: true },
          }),
          refunded = await tx.cashEvent.aggregate({
            where: { orderId: order.id, kind: "refund" },
            _sum: { amount: true },
          });
        const committed = await tx.serviceCase.aggregate({
          where: { orderId: order.id, status: "refund_approved" },
          _sum: { refundAmount: true },
        });
        const itemLimit = row.items.reduce(
          (sum, r) =>
            sum +
            Math.floor(
              (Number(
                order.items.find((i) => i.id === r.orderItemId).lineTotal,
              ) *
                r.quantity) /
                order.items.find((i) => i.id === r.orderItemId).quantity,
            ),
          0,
        );
        if (
          input.amount > itemLimit ||
          BigInt(input.amount) >
            (collection._sum.amount || 0n) -
              (refunded._sum.amount || 0n) -
              (committed._sum.refundAmount || 0n)
        )
          throw new AppError(
            409,
            "REFUND_LIMIT",
            "Tiền duyệt vượt giá hàng trả hoặc số đã thu còn lại.",
          );
        data = {
          status: "refund_approved",
          refundAmount: BigInt(input.amount),
          approvedBy: actor.id,
          approvedAt: new Date(),
        };
      }
      if (input.action === "close") {
        if (
          !input.reference ||
          (row.resolution === "refund" && row.status !== "refunded")
        )
          throw new AppError(
            409,
            "CASE_NOT_SETTLED",
            "Cần bàn giao có chứng từ và hoàn tiền xong trước khi đóng.",
          );
        data.status = "closed";
      }
      const next = await tx.serviceCase.update({
        where: { id },
        data: {
          ...data,
          version: { increment: 1 },
          history: {
            create: {
              status: data.status,
              actorId: actor.id,
              note: evidenceNote(input.reason, input.reference),
            },
          },
        },
        include: caseInclude,
      });
      await auditAdmin(
        tx,
        actor,
        "case." + input.action,
        "service-case",
        id,
        { status: row.status },
        { ...data, receipts: input.receipts || null },
        input.reason,
      );
      await notify(tx, order.id, "service-case.status-changed", {
        caseId: id,
        status: next.status,
      });
      return next;
    },
  );
}
