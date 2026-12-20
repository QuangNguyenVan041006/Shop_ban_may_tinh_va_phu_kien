import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { openNotification, sealNotification } from "./notification-service.js";
export const emailConfigSchema = z
  .object({
    enabled: z.boolean(),
    from: z.email().max(254),
    replyTo: z.email().max(254).nullable(),
    appUrl: z
      .url()
      .max(500)
      .refine(
        (v) =>
          /^https?:\/\//.test(v) &&
          !new URL(v).username &&
          !new URL(v).password,
      ),
    enabledSince: z.string().optional(),
  })
  .strict();
export async function emailRuntime(db, config) {
  const row = await db.emailSettings.findUnique({ where: { code: "current" } });
  if (!row?.configuration.enabled) return null;
  const cfg = emailConfigSchema.parse(row.configuration),
    secret = openNotification(row.encryptedSecrets, config.SESSION_SECRET);
  if (!secret.apiKey)
    throw new AppError(503, "EMAIL_SECRET_MISSING", "Chưa cấu hình API email.");
  return { ...cfg, apiKey: secret.apiKey };
}
const subjects = {
  "order.created": "Đã tiếp nhận đơn hàng",
  "order.status-changed": "Cập nhật đơn hàng",
  "order.cancelled": "Đơn hàng đã hủy",
  "order.expired": "Đơn hàng đã hết hạn",
  "payment.status-changed": "Cập nhật thanh toán",
  "payment.refunded": "Đã ghi nhận hoàn tiền",
  "service-case.created": "Đã tiếp nhận yêu cầu hậu mãi",
  "service-case.status-changed": "Cập nhật yêu cầu hậu mãi",
  "shipment.status-changed": "Cập nhật vận chuyển",
  "account.password-reset": "Khôi phục mật khẩu",
  "account.password-changed": "Mật khẩu đã được thay đổi",
  "order.access-code": "Mã xác minh tra cứu đơn hàng",
};
export async function renderEmail(db, config, runtime, event) {
  if (!subjects[event.type]) return null;
  const encrypted = event.payload?.version === 1,
    payload = encrypted
      ? openNotification(event.payload, config.SESSION_SECRET)
      : event.payload;
  if (payload.channel && payload.channel !== "email") return null;
  let to = encrypted ? payload.to : null,
    lines;
  if (event.type === "order.access-code") {
    const ch = await db.orderChallenge.findUnique({
      where: { id: event.aggregateId },
    });
    if (!ch || ch.usedAt || ch.expiresAt <= new Date()) return null;
    lines = [
      "Mã xác minh: " + payload.code,
      "Mã chỉ có hiệu lực trong thời hạn yêu cầu. Không chia sẻ mã này.",
    ];
  } else if (event.type === "account.password-reset") {
    const token = await db.accountToken.findUnique({
      where: { id: event.aggregateId },
    });
    if (!token || token.usedAt || token.expiresAt <= new Date()) return null;
    lines = [
      "Mở liên kết để đặt lại mật khẩu:",
      payload.url,
      "Bỏ qua email nếu bạn không yêu cầu thao tác này.",
    ];
  } else if (event.type === "account.password-changed")
    lines = [payload.message];
  else {
    const id = payload.orderId || event.aggregateId,
      order = await db.order.findUnique({ where: { id } });
    if (!order) return null;
    to ||= order.contactSnapshot?.email;
    const states = {
      pending: "Chờ xử lý",
      confirmed: "Đã xác nhận",
      packing: "Đang đóng gói",
      shipping: "Đang giao",
      completed: "Đã giao",
      cancelled: "Đã hủy",
      expired: "Hết hạn",
      returned: "Đã hoàn hàng",
      delivery_failed: "Giao không thành công",
      paid: "Đã nhận thanh toán",
      review_required: "Cần đối soát thanh toán",
      refund_requested: "Đã yêu cầu hoàn tiền",
      refund_approved: "Đã duyệt hoàn tiền",
      refunded: "Đã hoàn tiền",
      requested: "Đã tiếp nhận yêu cầu",
      approved: "Đã duyệt",
      rejected: "Từ chối yêu cầu",
      received: "Đã tiếp nhận hàng",
      inspecting: "Đang kiểm tra",
      repairing: "Đang sửa chữa",
      repaired: "Đã sửa chữa",
      replaced: "Đã đổi sản phẩm",
      closed: "Đã đóng hồ sơ",
      prepared: "Đã chuẩn bị vận đơn",
      created: "Đã tạo vận đơn",
      in_transit: "Đang vận chuyển",
      delivered: "Đã giao hàng",
    };
    lines = [
      "Đơn hàng: " + order.number,
      "Trạng thái: " +
        (states[payload.status || order.status] ||
          payload.status ||
          order.status),
      "Tổng tiền: " + Number(order.grandTotal).toLocaleString("vi-VN") + " VND",
      "Xem đơn và yêu cầu hỗ trợ: " +
        runtime.appUrl.replace(/\/$/, "") +
        "/#/" +
        (order.userId ? "orders/" + order.id : "orders"),
      "Bạn cần đăng nhập tài khoản đã đặt hàng để xem thông tin đơn.",
    ];
  }
  if (!z.email().safeParse(to).success) return null;
  return {
    from: runtime.from,
    to: [to],
    subject: subjects[event.type],
    text: lines.join("\n\n"),
    ...(runtime.replyTo ? { reply_to: runtime.replyTo } : {}),
  };
}
export async function sendResend(runtime, eventId, message, fetcher = fetch) {
  let response;
  try {
    response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + runtime.apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "pcshop-email/" + eventId,
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new AppError(
      503,
      "EMAIL_NETWORK_ERROR",
      "Không kết nối được dịch vụ email.",
    );
  }
  if (!response.ok)
    throw new AppError(
      503,
      "EMAIL_PROVIDER_" + response.status,
      "Dịch vụ email chưa chấp nhận yêu cầu.",
    );
  const data = await response.json().catch(() => null);
  if (typeof data?.id !== "string" || data.id.length > 150)
    throw new AppError(
      503,
      "EMAIL_INVALID_RESPONSE",
      "Dịch vụ email phản hồi không hợp lệ.",
    );
  return data.id;
}
export async function dispatchEmails(
  db,
  config,
  { fetcher = fetch, limit = 10 } = {},
) {
  const runtime = await emailRuntime(db, config);
  if (!runtime) return { processed: 0 };
  // Start only at explicit activation time; never blast the historical outbox on first enable.
  const cutoff = new Date(runtime.enabledSince);
  if (!Number.isFinite(+cutoff))
    throw new AppError(
      503,
      "EMAIL_CUTOFF_REQUIRED",
      "Thiếu thời điểm kích hoạt email.",
    );
  const events = await db.outboxEvent.findMany({
    where: {
      createdAt: { gte: cutoff },
      type: { in: Object.keys(subjects) },
      deliveries: { none: {} },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 100,
  });
  if (events.length)
    await db.emailDelivery.createMany({
      data: events.map((e) => ({ eventId: e.id })),
      skipDuplicates: true,
    });
  let processed = 0;
  for (let i = 0; i < limit; i++) {
    const delivery = await db.$transaction(async (tx) => {
      const rows =
        await tx.$queryRaw`SELECT "eventId" FROM "EmailDelivery" WHERE (status='pending' AND "nextAttemptAt"<=now()) OR (status='processing' AND "leaseUntil"<now()) ORDER BY "nextAttemptAt","eventId" FOR UPDATE SKIP LOCKED LIMIT 1`;
      if (!rows.length) return null;
      const row = await tx.emailDelivery.findUnique({
        where: { eventId: rows[0].eventId },
        include: { event: true },
      });
      if (
        row.firstAttemptAt &&
        Date.now() - row.firstAttemptAt.getTime() > 23 * 3600000
      ) {
        await tx.emailDelivery.update({
          where: { eventId: row.eventId },
          data: {
            status: "unknown",
            lastError: "IDEMPOTENCY_WINDOW_EXPIRED",
            leaseUntil: null,
          },
        });
        return { skip: true };
      }
      let message;
      try {
        message = row.envelope
          ? openNotification(row.envelope, config.SESSION_SECRET)
          : await renderEmail(tx, config, runtime, row.event);
      } catch {
        await tx.emailDelivery.update({
          where: { eventId: row.eventId },
          data: {
            status: "failed",
            lastError: "EMAIL_PAYLOAD_UNREADABLE",
            leaseUntil: null,
          },
        });
        return { skip: true };
      }
      if (!message) {
        await tx.emailDelivery.update({
          where: { eventId: row.eventId },
          data: { status: "skipped", lastError: "NO_RECIPIENT_OR_EXPIRED" },
        });
        return { skip: true };
      }
      const updated = await tx.emailDelivery.update({
        where: { eventId: row.eventId },
        data: {
          status: "processing",
          attempts: { increment: 1 },
          leaseUntil: new Date(Date.now() + 60000),
          firstAttemptAt: row.firstAttemptAt || new Date(),
          envelope:
            row.envelope || sealNotification(message, config.SESSION_SECRET),
        },
      });
      return { ...updated, message };
    });
    if (!delivery) break;
    if (delivery.skip) continue;
    try {
      const providerId = await sendResend(
        runtime,
        delivery.eventId,
        delivery.message,
        fetcher,
      );
      await db.emailDelivery.update({
        where: { eventId: delivery.eventId },
        data: {
          status: "sent",
          providerId,
          sentAt: new Date(),
          leaseUntil: null,
          lastError: null,
        },
      });
    } catch (error) {
      const permanent = /EMAIL_PROVIDER_4(00|01|03|04|09|22)/.test(
        error.code || "",
      );
      await db.emailDelivery.update({
        where: { eventId: delivery.eventId },
        data: {
          status: permanent
            ? "failed"
            : delivery.attempts >= 8
              ? "unknown"
              : "pending",
          lastError: error.code || "EMAIL_FAILED",
          leaseUntil: null,
          nextAttemptAt: new Date(
            Date.now() + Math.min(3600000, 30000 * 2 ** delivery.attempts),
          ),
        },
      });
    }
    processed++;
  }
  return { processed };
}
export function startEmailWorker({ db, config, logger }) {
  if (config.NODE_ENV === "test") return async () => {};
  let stopped = false,
    running = null;
  const tick = () => {
    if (stopped || running) return;
    running = dispatchEmails(db, config, { limit: 1 })
      .catch((e) =>
        logger.error(
          { errorCode: e.code || "EMAIL_WORKER_ERROR" },
          "email worker failed",
        ),
      )
      .finally(() => {
        running = null;
      });
  };
  const timer = setInterval(tick, 15000);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await running;
  };
}
