import { randomBytes } from "node:crypto";
import { hashToken, cookieOptions } from "./session-service.js";
export const orderCookieName = (config) =>
  config.NODE_ENV === "production"
    ? "__Host-pcshop_order_access"
    : "pcshop_order_access";
export async function findOrderGrant(db, config, req, id) {
  const raw = req.cookies?.[orderCookieName(config)];
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
  return db.accountToken.findFirst({
    where: {
      tokenHash: hashToken(raw, config.SESSION_SECRET),
      purpose: "order-access",
      subjectId: id,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}
export async function issueCreatorOrderGrant(db, config, res, id) {
  const raw = randomBytes(32).toString("base64url");
  await db.accountToken.create({
    data: {
      purpose: "order-access",
      subjectId: id,
      contact: "unverified-creator",
      tokenHash: hashToken(raw, config.SESSION_SECRET),
      expiresAt: new Date(Date.now() + 900000),
    },
  });
  res.cookie(orderCookieName(config), raw, {
    ...cookieOptions(config),
    maxAge: 900000,
  });
}
