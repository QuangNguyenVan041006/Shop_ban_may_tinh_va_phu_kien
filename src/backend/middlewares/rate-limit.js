import { hashToken } from "../services/session-service.js";
import { AppError } from "../utils/app-error.js";
export function rateLimit(db, config) {
  return async (req, res, next) => {
    if (req.path.startsWith("/api/v1/health") || req.method === "OPTIONS")
      return next();
    const auth = req.path.startsWith("/api/v1/auth"),
      limit = auth ? 30 : 300;
    const window = Math.floor(Date.now() / 60000);
    const key = hashToken(
      (auth ? "auth:" : "api:") + req.ip + ":" + window,
      config.SESSION_SECRET,
    );
    const expiresAt = new Date((window + 2) * 60000);
    const [row] =
      await db.$queryRaw`INSERT INTO "RateLimitBucket" ("keyHash","count","expiresAt") VALUES (${key},1,${expiresAt}) ON CONFLICT ("keyHash") DO UPDATE SET "count"=LEAST("RateLimitBucket"."count"+1,1000000) RETURNING "count"`;
    if (row.count > limit) {
      res.set("Retry-After", String(60 - (Math.floor(Date.now() / 1000) % 60)));
      throw new AppError(
        429,
        "RATE_LIMITED",
        "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
      );
    }
    next();
  };
}
