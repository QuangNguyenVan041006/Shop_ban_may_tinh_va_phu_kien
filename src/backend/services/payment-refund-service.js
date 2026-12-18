import { randomUUID } from "node:crypto";
import { AppError } from "../utils/app-error.js";
import {
  keyedAdminMutation,
  requireVersion,
  auditAdmin,
} from "./admin-service.js";
import { lockOrder, notify } from "./fulfillment-service.js";
import { normalizeBank } from "./sepay-service.js";
export async function refundAvailable(tx, payment) {
  const paid = await tx.cashEvent.aggregate({
      where: { paymentId: payment.id, kind: "refund" },
      _sum: { amount: true },
    }),
    held = await tx.paymentRefund.aggregate({
      where: {
        paymentId: payment.id,
        status: { in: ["requested", "approved", "unknown"] },
      },
      _sum: { amount: true },
    });
  return payment.amount - (paid._sum.amount || 0n) - (held._sum.amount || 0n);
}
export async function requestPaymentRefund(db, actor, paymentId, input, key) {
  return keyedAdminMutation(
    db,
    actor,
    "payments.reconcile",
    "POST /admin/payments/" + paymentId + "/refunds",
    key,
    input,
    async (tx) => {
      const found = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!found)
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy giao dịch.");
      const order = await lockOrder(tx, found.orderId),
        p = await tx.payment.findUnique({ where: { id: paymentId } });
      requireVersion(p, input.expectedVersion);
      if (p.status !== "succeeded")
        throw new AppError(
          409,
          "PAYMENT_NOT_CAPTURED",
          "Chưa có giao dịch đã thu để hoàn.",
        );
      const amount = BigInt(input.amount);
      let serviceCase = null;
      if (input.serviceCaseId) {
        serviceCase = await tx.serviceCase.findUnique({
          where: { id: input.serviceCaseId },
        });
        if (
          !serviceCase ||
          serviceCase.orderId !== order.id ||
          serviceCase.status !== "refund_approved" ||
          serviceCase.refundAmount !== amount
        )
          throw new AppError(
            409,
            "REFUND_APPROVAL_REQUIRED",
            "Phiếu hậu mãi và tiền đã duyệt không khớp.",
          );
      } else if (!["cancelled", "expired"].includes(order.status))
        throw new AppError(
          409,
          "REFUND_CASE_REQUIRED",
          "Chỉ đơn hủy/hết hạn được hoàn không qua hồ sơ hậu mãi.",
        );
      const others = await tx.serviceCase.findMany({
          where: {
            orderId: order.id,
            status: "refund_approved",
            ...(serviceCase ? { id: { not: serviceCase.id } } : {}),
          },
          select: { id: true, refundAmount: true },
        }),
        requests = await tx.paymentRefund.findMany({
          where: {
            paymentId,
            status: { in: ["requested", "approved", "unknown"] },
          },
          select: { serviceCaseId: true },
        });
      const unreserved = others
        .filter((c) => !requests.some((r) => r.serviceCaseId === c.id))
        .reduce((n, c) => n + c.refundAmount, 0n);
      if (amount > (await refundAvailable(tx, p)) - unreserved)
        throw new AppError(
          409,
          "REFUND_LIMIT",
          "Vượt số đã thu còn lại hoặc tiền đã dành cho phiếu khác.",
        );
      const row = await tx.paymentRefund.create({
        data: {
          paymentId,
          reference: randomUUID().replaceAll("-", ""),
          amount,
          reason: input.reason,
          requestedBy: actor.id,
          ...(serviceCase ? { serviceCaseId: serviceCase.id } : {}),
        },
      });
      await tx.payment.update({
        where: { id: paymentId },
        data: { version: { increment: 1 } },
      });
      await auditAdmin(
        tx,
        actor,
        "payment.refund-request",
        "payment-refund",
        row.id,
        null,
        {
          paymentId,
          amount: input.amount,
          serviceCaseId: input.serviceCaseId || null,
        },
        input.reason,
      );
      return row;
    },
  );
}
export async function paymentRefundAction(db, config, actor, id, input, key) {
  const permission = ["approve", "reject"].includes(input.action)
    ? "returns.approve"
    : "payments.reconcile";
  return keyedAdminMutation(
    db,
    actor,
    permission,
    "POST /admin/payment-refunds/" + id + "/actions",
    key,
    input,
    async (tx) => {
      const found = await tx.paymentRefund.findUnique({
        where: { id },
        include: { payment: true },
      });
      if (!found)
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy phiếu hoàn.");
      await lockOrder(tx, found.payment.orderId);
      const row = await tx.paymentRefund.findUnique({ where: { id } });
      requireVersion(row, input.expectedVersion);
      const allowed = {
        approve: ["requested"],
        reject: ["requested", "approved"],
        mark_pending: ["approved"],
        confirm_success: ["approved", "unknown"],
        confirm_failed: ["unknown"],
      };
      if (!allowed[input.action].includes(row.status))
        throw new AppError(
          409,
          "REFUND_STATE_CONFLICT",
          "Thao tác không phù hợp trạng thái phiếu hoàn.",
        );
      if (input.action === "confirm_success") {
        if (!row.approvedBy || !input.bankTransferId)
          throw new AppError(
            422,
            "REFUND_BANK_PROOF_REQUIRED",
            "Cần giao dịch ngân hàng tiền ra đã nhập từ SePay và phiếu được duyệt.",
          );
        await tx.$queryRawUnsafe(
          'SELECT id FROM "BankTransfer" WHERE id=$1::uuid FOR UPDATE',
          input.bankTransferId,
        );
        const t = await tx.bankTransfer.findUnique({
            where: { id: input.bankTransferId },
            include: { refund: true },
          }),
          p = found.payment;
        if (
          !t ||
          t.refund ||
          t.status !== "debit" ||
          t.direction !== "out" ||
          t.environment !== p.environment ||
          t.accountNumber !== p.accountNumber ||
          normalizeBank(t.bankCode) !==
            normalizeBank(p.bankGateway || p.bankCode) ||
          t.amount !== row.amount ||
          t.transactionDate < new Date(+row.createdAt - 1000)
        )
          throw new AppError(
            409,
            "REFUND_BANK_PROOF_INVALID",
            "Giao dịch tiền ra không khớp tài khoản, số tiền, thời gian hoặc đã dùng.",
          );
        const returned = await tx.cashEvent.aggregate({
          where: { paymentId: p.id, kind: "refund" },
          _sum: { amount: true },
        });
        if ((returned._sum.amount || 0n) + row.amount > p.amount)
          throw new AppError(409, "REFUND_LIMIT", "Hoàn vượt số đã thu.");
        await tx.cashEvent.create({
          data: {
            orderId: p.orderId,
            paymentId: p.id,
            kind: "refund",
            amount: row.amount,
            reference: (t.referenceCode || t.providerId).slice(0, 150),
            reason: input.reason,
            actorId: actor.id,
            operationKey: "online-refund:" + row.id,
            occurredAt: t.transactionDate,
            ...(row.serviceCaseId ? { serviceCaseId: row.serviceCaseId } : {}),
          },
        });
        const paymentStatus =
          (returned._sum.amount || 0n) + row.amount === p.amount
            ? "refunded"
            : "partially_refunded";
        await tx.order.update({
          where: { id: p.orderId },
          data: { paymentStatus, version: { increment: 1 } },
        });
        await tx.payment.update({
          where: { id: p.id },
          data: {
            version: { increment: 1 },
            ...(paymentStatus === "refunded" ? { exception: null } : {}),
          },
        });
        if (row.serviceCaseId)
          await tx.serviceCase.update({
            where: { id: row.serviceCaseId },
            data: {
              status: "refunded",
              version: { increment: 1 },
              history: {
                create: {
                  status: "refunded",
                  actorId: actor.id,
                  note: "Hoàn chuyển khoản · " + input.evidence,
                },
              },
            },
          });
        await tx.paymentRefund.update({
          where: { id },
          data: {
            status: "succeeded",
            bankTransferId: t.id,
            evidence: input.evidence,
            version: { increment: 1 },
          },
        });
        await tx.bankTransfer.update({
          where: { id: t.id },
          data: { status: "refund_recorded" },
        });
        await notify(tx, p.orderId, "payment.refunded", {
          paymentId: p.id,
          refundId: row.id,
        });
      } else
        await tx.paymentRefund.update({
          where: { id },
          data: {
            status: {
              approve: "approved",
              reject: "rejected",
              mark_pending: "unknown",
              confirm_failed: "failed",
            }[input.action],
            evidence: input.evidence,
            version: { increment: 1 },
            ...(input.action === "approve" ? { approvedBy: actor.id } : {}),
          },
        });
      await auditAdmin(
        tx,
        actor,
        "payment.refund-" + input.action,
        "payment-refund",
        id,
        { status: row.status },
        {
          evidence: input.evidence,
          bankTransferId: input.bankTransferId || null,
        },
        input.reason,
      );
      return tx.paymentRefund.findUnique({ where: { id } });
    },
  );
}
