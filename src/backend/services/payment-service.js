import { AppError } from "../utils/app-error.js";
import {
  commerceTransaction,
  cancelOrExpireOrder,
} from "./checkout-service.js";
import { lockOrder, notify } from "./fulfillment-service.js";
import { fingerprint } from "./checkout-policy-service.js";
import { assertPermission } from "./admin-service.js";
import {
  normalizeBank,
  sepayGet,
  normalizeApiTransfer,
} from "./sepay-service.js";
import { paymentRuntime } from "./payment-settings-service.js";
import { checkoutQrDetails } from "./qr-checkout-service.js";
export const paymentView = (p) =>
  p
    ? {
        id: p.id,
        orderId: p.orderId,
        reference: p.reference,
        provider: p.provider,
        status: p.status,
        amount: p.amount,
        currency: p.currency,
        expiresAt: p.expiresAt,
        paidAt: p.paidAt,
        exception: p.exception,
        version: p.version,
        refunds: p.refunds?.map((r) => ({
          id: r.id,
          amount: r.amount,
          status: r.status,
          createdAt: r.createdAt,
        })),
      }
    : null;
export async function ingestBankTransfer(
  db,
  config,
  transfer,
  source = "webhook",
) {
  const digest = fingerprint(transfer);
  return commerceTransaction(db, async (tx) => {
    const existing = await tx.bankTransfer.findUnique({
      where: {
        environment_providerId: {
          environment: config.SEPAY_ENV,
          providerId: transfer.providerId,
        },
      },
    });
    if (existing) {
      if (existing.digest !== digest)
        throw new AppError(
          409,
          "BANK_TRANSACTION_CONFLICT",
          "Giao dịch trùng ID nhưng khác nội dung. Cần đối soát.",
        );
      return existing;
    }
    // Serialise duplicate webhook deliveries before checking the unique provider ID.
    await tx.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      "sepay:" + config.SEPAY_ENV + ":" + transfer.providerId,
    );
    const replay = await tx.bankTransfer.findUnique({
      where: {
        environment_providerId: {
          environment: config.SEPAY_ENV,
          providerId: transfer.providerId,
        },
      },
    });
    if (replay) {
      if (replay.digest !== digest)
        throw new AppError(
          409,
          "BANK_TRANSACTION_CONFLICT",
          "Giao dịch trùng ID nhưng khác dữ liệu.",
        );
      return replay;
    }
    return tx.bankTransfer.create({
      data: { ...transfer, environment: config.SEPAY_ENV, digest, source },
    });
  });
}
export async function processBankTransfer(db, baseConfig, id) {
  return commerceTransaction(db, async (tx) => {
    const transfer = await tx.bankTransfer.findUnique({ where: { id } });
    if (!transfer || transfer.status !== "pending") return transfer;
    const config = await paymentRuntime(tx, baseConfig);
    if (transfer.direction !== "in")
      return tx.bankTransfer.update({
        where: { id },
        data: { status: "debit" },
      });
    if (transfer.environment !== config.SEPAY_ENV)
      return tx.bankTransfer.update({
        where: { id },
        data: {
          status: "wrong_account",
          error:
            "Tài khoản/ngân hàng/môi trường không khớp cấu hình nhận tiền.",
        },
      });
    const candidates = transfer.matchedReference
        ? [transfer.matchedReference]
        : transfer.content.toUpperCase().match(/[A-Z0-9]+/g) || [],
      payments = await tx.payment.findMany({
        where: {
          reference: { in: candidates },
          provider: "sepay",
          environment: transfer.environment,
        },
        take: 2,
      });
    if (payments.length !== 1)
      return tx.bankTransfer.update({
        where: { id },
        data: {
          status:
            transfer.accountNumber !== config.SEPAY_ACCOUNT_NUMBER ||
            normalizeBank(transfer.bankCode) !==
              normalizeBank(config.SEPAY_BANK_GATEWAY)
              ? "wrong_account"
              : "unmatched",
          error: payments.length
            ? "Có nhiều mã thanh toán trong nội dung."
            : "Không tìm thấy mã thanh toán chính xác.",
        },
      });
    const found = payments[0];
    let order = await lockOrder(tx, found.orderId);
    await tx.$queryRawUnsafe(
      'SELECT id FROM "BankTransfer" WHERE id=$1::uuid FOR UPDATE',
      id,
    );
    const current = await tx.bankTransfer.findUnique({ where: { id } });
    if (current.status !== "pending") return current;
    const payment = await tx.payment.findUnique({ where: { id: found.id } });
    const update = (status, error = null) =>
      tx.bankTransfer.update({
        where: { id },
        data: { paymentId: payment.id, status, error },
      });
    if (
      payment.accountNumber !== transfer.accountNumber ||
      normalizeBank(transfer.bankCode) !==
        normalizeBank(payment.bankGateway || payment.bankCode)
    )
      return update(
        "wrong_account",
        "Giao dịch khác tài khoản đã chụp trên đơn.",
      );
    if (transfer.transactionDate < new Date(+payment.createdAt - 1000))
      return update("invalid_date", "Giao dịch có trước khi tạo đơn.");
    if (transfer.amount !== payment.amount) {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          exception:
            "Có giao dịch sai số tiền. Nhân viên cần đối soát; không tự cộng gộp khoản chuyển thiếu/thừa.",
          version: { increment: 1 },
        },
      });
      return update("amount_mismatch", "Số tiền chuyển không đúng tổng đơn.");
    }
    if (payment.status === "succeeded") {
      if (
        payment.transactionNo === transfer.referenceCode &&
        transfer.referenceCode
      )
        return update(
          "duplicate",
          "Cùng mã ngân hàng đã ghi nhận qua nguồn khác.",
        );
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          exception:
            "Nhận thêm giao dịch cho đơn đã thanh toán. Cần đối soát khoản chuyển dư.",
          version: { increment: 1 },
        },
      });
      return update(
        "duplicate_credit",
        "Đơn đã thu đủ; không tự ghi thu lần hai.",
      );
    }
    if (transfer.referenceCode) {
      const reused = await tx.bankTransfer.findFirst({
        where: {
          id: { not: id },
          environment: transfer.environment,
          accountNumber: transfer.accountNumber,
          referenceCode: transfer.referenceCode,
          status: { in: ["accepted", "late"] },
        },
      });
      if (reused) return update("duplicate", "Mã ngân hàng đã được sử dụng.");
    }
    const late =
      order.status !== "pending" ||
      order.paymentStatus !== "pending" ||
      !order.expiresAt ||
      order.expiresAt <= new Date() ||
      transfer.transactionDate > payment.expiresAt;
    if (late && order.status === "pending" && order.paymentStatus === "pending")
      order = await cancelOrExpireOrder(tx, order, {
        reason: "Nhận tiền sau thời hạn giữ hàng QR",
        expire: true,
      });
    const fulfillable =
      !late &&
      (await tx.reservation.count({
        where: { orderId: order.id, status: "active" },
      })) > 0;
    const transactionNo =
      transfer.referenceCode || "SEPAY:" + transfer.providerId;
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "succeeded",
        transactionNo,
        paidAt: transfer.transactionDate,
        exception: fulfillable
          ? null
          : "Tiền về sau khi đơn hết hạn/hủy hoặc tồn đã giải phóng. Chờ đối soát/hoàn tiền, không tự giao hàng.",
        version: { increment: 1 },
      },
    });
    await tx.cashEvent.create({
      data: {
        orderId: order.id,
        paymentId: payment.id,
        kind: "online_collection",
        amount: payment.amount,
        reference: transactionNo.slice(0, 150),
        reason: "SePay xác nhận tiền vào đúng mã, tài khoản và số tiền",
        actorId: null,
        operationKey: "online-collection:" + payment.id,
        occurredAt: transfer.transactionDate,
      },
    });
    await tx.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: fulfillable ? "paid" : "review_required",
        version: { increment: 1 },
        ...(fulfillable ? { status: "confirmed", expiresAt: null } : {}),
      },
    });
    if (fulfillable)
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: "confirmed",
          reason: "SePay xác nhận đã nhận chuyển khoản",
        },
      });
    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        digest: current.digest,
        source: current.source,
        responseCode: "received",
        transactionStatus: fulfillable ? "paid" : "late",
        applied: true,
      },
    });
    await tx.auditLog.create({
      data: {
        action: fulfillable ? "payment.confirmed" : "payment.late-success",
        resource: "payment",
        resourceId: payment.id,
        metadata: {
          orderId: order.id,
          bankTransferId: id,
          amount: payment.amount.toString(),
          fulfillable,
        },
      },
    });
    await notify(tx, order.id, "payment.status-changed", {
      paymentId: payment.id,
      status: fulfillable ? "paid" : "review_required",
    });
    return update(fulfillable ? "accepted" : "late");
  });
}
export async function processPendingTransfers(db, config, limit = 100) {
  const rows = await db.bankTransfer.findMany({
    where: { status: "pending" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: limit,
  });
  for (const r of rows) await processBankTransfer(db, config, r.id);
  return rows.length;
}
export async function customerPaymentLink(db, base, orderId, ip, authorize) {
  return commerceTransaction(db, async (tx) => {
    const order = await lockOrder(tx, orderId);
    await authorize(tx, order);
    const p = await tx.payment.findUnique({ where: { orderId } });
    if (!p) throw new AppError(404, "NOT_FOUND", "Đơn không có thanh toán QR.");
    if (
      order.status !== "pending" ||
      order.paymentStatus !== "pending" ||
      p.status !== "pending" ||
      p.expiresAt <= new Date()
    )
      throw new AppError(
        409,
        "PAYMENT_NOT_PAYABLE",
        "Giao dịch đã kết thúc hoặc hết hạn. Kiểm tra đơn trước khi chuyển tiền.",
      );
    return checkoutQrDetails(
      p.provider === "manual_qr" ? base : await paymentRuntime(tx, base),
      p,
    );
  });
}
export async function reconcilePayment(db, base, id, actor = null, fetcher) {
  const config = await paymentRuntime(db, base);
  const p = await commerceTransaction(db, async (tx) => {
    if (actor) await assertPermission(tx, actor, "payments.reconcile");
    const found = await tx.payment.findUnique({ where: { id } });
    if (!found)
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy giao dịch.");
    if (found.provider !== "sepay")
      throw new AppError(
        409,
        "MANUAL_QR_PAYMENT",
        "QR này chỉ hiển thị ảnh; không đối soát tự động qua SePay.",
      );
    await lockOrder(tx, found.orderId);
    const row = await tx.payment.findUnique({ where: { id } });
    if (row.lastQueriedAt && Date.now() - +row.lastQueriedAt < 60000)
      throw new AppError(
        409,
        "PAYMENT_QUERY_THROTTLED",
        "Chờ một phút giữa các lượt đối soát.",
      );
    await tx.payment.update({
      where: { id },
      data: { lastQueriedAt: new Date() },
    });
    return row;
  });
  if (p.environment !== config.SEPAY_ENV)
    throw new AppError(
      409,
      "PAYMENT_ENV_CHANGED",
      "Giao dịch thuộc môi trường khác.",
    );
  // Bounded per-order query, paging every result; q is only a prefilter, matching is repeated locally.
  for (let page = 1; page <= 10; page++) {
    const data = await sepayGet(
      config,
      "/transactions",
      {
        q: p.reference,
        per_page: "100",
        page: String(page),
        transaction_date_sort: "asc",
      },
      fetcher,
    );
    if (!Array.isArray(data.data))
      throw new AppError(
        502,
        "PAYMENT_API_INVALID",
        "Dữ liệu SePay không hợp lệ.",
      );
    for (const raw of data.data) {
      const t = await ingestBankTransfer(
        db,
        config,
        normalizeApiTransfer(raw),
        "api",
      );
      await processBankTransfer(db, base, t.id);
    }
    if (!data.meta?.pagination?.has_more) break;
    if (page === 10)
      throw new AppError(
        409,
        "PAYMENT_QUERY_LIMIT",
        "Nhiều giao dịch cần đối soát tiếp trên cổng SePay.",
      );
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return db.payment.findUnique({
    where: { id },
    include: { refunds: true, events: true, transfers: true },
  });
}
