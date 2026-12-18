import { AppError } from "../utils/app-error.js";
import { hashToken } from "../services/session-service.js";
import { sealNotification } from "../services/notification-service.js";
import { requireUser, csrfGuard } from "../middlewares/security.js";
export const badToken = () =>
  new AppError(
    400,
    "TOKEN_INVALID",
    "Mã không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới.",
  );
export const missing = () =>
  new AppError(404, "NOT_FOUND", "Không tìm thấy dữ liệu.");

export function accountContext(db, sessions) {
  const config = sessions.config,
    digest = (v) => hashToken(v, config.SESSION_SECRET),
    auth = requireUser(sessions),
    csrf = csrfGuard(sessions);
  const guestCookie =
    config.NODE_ENV === "production"
      ? "__Host-pcshop_order_access"
      : "pcshop_order_access";
  async function limit(key, max, seconds = 900) {
    const window = Math.floor(Date.now() / (seconds * 1000)),
      keyHash = digest(key + ":" + window);
    const bucket = await db.rateLimitBucket.upsert({
      where: { keyHash },
      create: {
        keyHash,
        count: 1,
        expiresAt: new Date((window + 1) * seconds * 1000),
      },
      update: { count: { increment: 1 } },
    });
    if (bucket.count > max)
      throw new AppError(
        429,
        "RATE_LIMITED",
        "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.",
      );
  }
  const notify = (tx, type, id, payload) =>
    tx.outboxEvent.create({
      data: {
        type,
        aggregateId: id,
        payload: sealNotification(payload, config.SESSION_SECRET),
      },
    });
  const audit = (tx, req, action, id) =>
    tx.auditLog.create({
      data: {
        actorId: req.user?.id,
        action,
        resource: "user",
        resourceId: id,
        requestId: req.requestId,
        metadata: {},
      },
    });
  return { config, digest, auth, csrf, guestCookie, limit, notify, audit };
}
