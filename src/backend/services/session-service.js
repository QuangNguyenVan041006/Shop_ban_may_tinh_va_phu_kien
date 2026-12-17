import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/app-error.js";
export const hashToken = (value, secret) =>
  createHmac("sha256", secret).update(value).digest("hex");
export const sessionCookieName = (config) =>
  config.NODE_ENV === "production" ? "__Host-pcshop_session" : "pcshop_session";
const cookieOptions = (config) => ({
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: config.SESSION_TTL_SECONDS * 1000,
});
export function sessionService(db, config) {
  const digest = (value) => hashToken(value, config.SESSION_SECRET);
  return {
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
        session.user?.status === "blocked"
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
