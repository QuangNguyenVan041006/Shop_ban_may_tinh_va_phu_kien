import { AppError } from "../utils/app-error.js";
import {
  keyedAdminMutation,
  assertPermission,
  requireVersion,
  auditAdmin,
} from "./admin-service.js";
import { processBankTransfer } from "./payment-service.js";
import { normalizeBank } from "./sepay-service.js";
export async function bankTransferAction(db, config, actor, id, input, key) {
  const result = await keyedAdminMutation(
    db,
    actor,
    "payments.reconcile",
    "POST /admin/bank-transfers/" + id + "/actions",
    key,
    input,
    async (tx) => {
      if (input.action === "refund_exception")
        await assertPermission(tx, actor, "returns.approve");
      for (const locked of [
        ...new Set([id, ...(input.debitId ? [input.debitId] : [])]),
      ].sort())
        await tx.$queryRawUnsafe(
          'SELECT id FROM "BankTransfer" WHERE id=$1::uuid FOR UPDATE',
          locked,
        );
      const row = await tx.bankTransfer.findUnique({ where: { id } });
      requireVersion(row, input.expectedVersion);
      if (
        row.direction !== "in" ||
        !["unmatched", "amount_mismatch", "duplicate_credit"].includes(
          row.status,
        )
      )
        throw new AppError(
          409,
          "BANK_STATE_CONFLICT",
          "Chỉ đối soát khoản tiền vào chưa được ghi thu cho đơn.",
        );
      if (input.action === "match") {
        if (!input.paymentId || row.status !== "unmatched")
          throw new AppError(
            422,
            "BANK_MATCH_INVALID",
            "Chỉ gắn mã cho khoản chưa tìm được đơn.",
          );
        const payment = await tx.payment.findUnique({
          where: { id: input.paymentId },
        });
        if (
          !payment ||
          payment.environment !== row.environment ||
          payment.accountNumber !== row.accountNumber ||
          normalizeBank(row.bankCode) !==
            normalizeBank(payment.bankGateway || payment.bankCode) ||
          payment.amount !== row.amount
        )
          throw new AppError(
            409,
            "BANK_MATCH_INVALID",
            "Tài khoản, số tiền hoặc môi trường không khớp.",
          );
        await tx.bankTransfer.update({
          where: { id },
          data: {
            matchedReference: payment.reference,
            status: "pending",
            error: null,
            settlementEvidence: input.evidence,
            settlementActorId: actor.id,
            version: { increment: 1 },
          },
        });
      } else {
        if (!input.debitId)
          throw new AppError(
            422,
            "BANK_DEBIT_REQUIRED",
            "Cần giao dịch tiền ra xác nhận khoản hoàn ngoại lệ.",
          );
        const debit = await tx.bankTransfer.findUnique({
          where: { id: input.debitId },
          include: { refund: true, refundedCredit: true },
        });
        if (
          !debit ||
          debit.direction !== "out" ||
          debit.status !== "debit" ||
          debit.refund ||
          debit.refundedCredit ||
          debit.environment !== row.environment ||
          debit.accountNumber !== row.accountNumber ||
          normalizeBank(debit.bankCode) !== normalizeBank(row.bankCode) ||
          debit.amount !== row.amount ||
          debit.transactionDate < row.transactionDate
        )
          throw new AppError(
            409,
            "BANK_DEBIT_INVALID",
            "Giao dịch hoàn không khớp hoặc đã dùng làm chứng từ khác.",
          );
        await tx.bankTransfer.update({
          where: { id },
          data: {
            status: "exception_refunded",
            refundedByDebitId: debit.id,
            settlementEvidence: input.evidence,
            settlementActorId: actor.id,
            settledAt: new Date(),
            version: { increment: 1 },
          },
        });
        await tx.bankTransfer.update({
          where: { id: debit.id },
          data: { status: "exception_refund", version: { increment: 1 } },
        });
      }
      await auditAdmin(
        tx,
        actor,
        "bank-transfer." + input.action,
        "bank-transfer",
        id,
        { status: row.status },
        {
          paymentId: input.paymentId || null,
          debitId: input.debitId || null,
          evidence: input.evidence,
        },
        input.reason,
      );
      return { id, action: input.action };
    },
  );
  if (result.action === "match") await processBankTransfer(db, config, id);
  return db.bankTransfer.findUnique({ where: { id } });
}
