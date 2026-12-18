import { mergeGuestCart, ownerLock } from "./cart-service.js";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/app-error.js";
export const hashToken = (value, secret) =>
  createHmac("sha256", secret).update(value).digest("hex");
export const sessionCookieName = (config) =>
  config.NODE_ENV === "production" ? "__Host-pcshop_session" : "pcshop_session";
export const cookieOptions = (config) => ({
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: config.SESSION_TTL_SECONDS * 1000,
});
export function sessionService(db, config) {
  const digest = (value) => hashToken(value, config.SESSION_SECRET);
  return {
    config,
    async login(req, res, user, oldSession) {
      const token = randomBytes(32).toString("base64url");
      const csrf = hashToken(token + ":csrf", config.SESSION_SECRET);
      const merged = await db.$transaction(
        async (tx) => {
          await ownerLock(tx, { userId: user.id });
          await tx.$queryRawUnsafe(
            'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
            user.id,
          );
          const fresh = await tx.user.findUnique({ where: { id: user.id } });
          if (
            !fresh ||
            fresh.status !== "active" ||
            fresh.authVersion !== user.authVersion ||
            fresh.passwordHash !== user.passwordHash
          )
            throw new AppError(
              401,
              "INVALID_CREDENTIALS",
              "Email hoặc mật khẩu không đúng.",
            );
          const result = await mergeGuestCart(tx, user, oldSession);
          if (oldSession)
            await tx.session.updateMany({
              where: { id: oldSession.id },
              data: { revokedAt: new Date() },
            });
          await tx.session.create({
            data: {
              kind: "user",
              userId: user.id,
              authVersion: user.authVersion,
              tokenHash: digest(token),
              csrfHash: digest(csrf),
              expiresAt: new Date(
                Date.now() + config.SESSION_TTL_SECONDS * 1000,
              ),
            },
          });
          return result;
        },
        { maxWait: 10000, timeout: 15000 },
      );
      res.cookie(sessionCookieName(config), token, cookieOptions(config));
      return merged;
    },
    async logout(req, res) {
      const session = await this.find(req);
      if (session)
        await db.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
      const { maxAge, ...options } = cookieOptions(config);
      res.clearCookie(sessionCookieName(config), options);
    },
    async find(req) {
      const raw = req.cookies?.[sessionCookieName(config)];
      if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(raw))
        return null;
      const session = await db.session.findUnique({
        where: { tokenHash: digest(raw) },
        include: { user: true },
      });
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt <= new Date() ||
        session.user?.status === "blocked" ||
        (session.user && session.authVersion !== session.user.authVersion)
      )
        return null;
      return session;
    },
    async csrf(req, res) {
      let session = await this.find(req);
      let csrfToken;
      if (session) {
        csrfToken = hashToken(
          req.cookies[sessionCookieName(config)] + ":csrf",
          config.SESSION_SECRET,
        );
      } else {
        csrfToken = null;
      }
      if (session) {
        await db.session.update({
          where: { id: session.id },
          data: { csrfHash: digest(csrfToken) },
        });
      } else {
        const token = randomBytes(32).toString("base64url");
        csrfToken = hashToken(token + ":csrf", config.SESSION_SECRET);
        session = await db.session.create({
          data: {
            kind: "guest",
            tokenHash: digest(token),
            csrfHash: digest(csrfToken),
            expiresAt: new Date(Date.now() + config.SESSION_TTL_SECONDS * 1000),
          },
        });
        req.cookies ||= {};
        req.cookies[sessionCookieName(config)] = token;
        res.cookie(sessionCookieName(config), token, cookieOptions(config));
      }
      return csrfToken;
    },
    verify(session, token) {
      if (typeof token !== "string" || token.length > 200)
        throw new AppError(
          403,
          "CSRF_INVALID",
          "Yêu cầu không hợp lệ. Vui lòng thử lại.",
        );
      const expected = Buffer.from(session.csrfHash, "hex"),
        actual = Buffer.from(digest(token), "hex");
      if (
        expected.length !== actual.length ||
        !timingSafeEqual(expected, actual)
      )
        throw new AppError(
          403,
          "CSRF_INVALID",
          "Yêu cầu không hợp lệ. Vui lòng thử lại.",
        );
    },
  };
}
