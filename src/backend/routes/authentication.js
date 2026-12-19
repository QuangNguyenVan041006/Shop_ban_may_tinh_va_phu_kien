import { z } from "zod";
import { randomBytes, randomInt } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
import { validate, uuidSchema } from "../validators/common.js";
import {
  email,
  password,
  registrationPassword,
  name,
  phone,
} from "../validators/account.js";
import { hashPassword, verifyPassword } from "../services/password-service.js";
import {
  cookieOptions,
  sessionCookieName,
} from "../services/session-service.js";
import { publicUser } from "../services/account-service.js";
import { badToken, missing } from "./account-context.js";
let dummyHash;
export function authenticationRoutes(router, db, sessions, context) {
  const { config, digest, auth, csrf, guestCookie, limit, notify, audit } =
    context;
  router.post("/auth/register", csrf, async (req, res) => {
    const data = validate(
      z
        .object({
          name,
          email,
          password: registrationPassword,
          confirmPassword: registrationPassword.optional(),
        })
        .strict()
        .refine(
          (value) =>
            value.confirmPassword === undefined ||
            value.password === value.confirmPassword,
          {
            path: ["confirmPassword"],
            message: "Mật khẩu xác nhận không khớp.",
          },
        ),
      req.body,
    );
    await limit("register:" + req.ip, 10, 3600);
    const encoded = await hashPassword(data.password);
    const user = await db.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          name: data.name,
          emailNormalized: data.email,
          passwordHash: encoded,
        },
      });
      await audit(tx, req, "account.register", u.id);
      return u;
    });
    sendData(
      res,
      { id: user.id, name: user.name, email: user.emailNormalized },
      201,
    );
  });
  router.post("/auth/login", csrf, async (req, res) => {
    const data = validate(
      z.object({ email, password: z.string().min(1).max(128) }).strict(),
      req.body,
    );
    await limit("login:" + data.email, 15);
    const user = await db.user.findUnique({
      where: { emailNormalized: data.email },
    });
    dummyHash ||= hashPassword(randomBytes(32).toString("hex"));
    const valid = await verifyPassword(
      data.password,
      user?.passwordHash || (await dummyHash),
    );
    if (!valid || !user || user.status !== "active")
      throw new AppError(
        401,
        "INVALID_CREDENTIALS",
        "Email hoặc mật khẩu không đúng.",
      );
    const cartMerge = await sessions.login(req, res, user, req.session);
    sendData(res, { ...(await publicUser(db, user)), cartMerge });
  });
  router.post("/auth/logout", auth, csrf, async (req, res) => {
    const raw = req.cookies?.[guestCookie];
    if (typeof raw === "string")
      await db.accountToken.updateMany({
        where: { tokenHash: digest(raw), purpose: "order-access" },
        data: { usedAt: new Date() },
      });
    const { maxAge, ...options } = cookieOptions(config);
    res.clearCookie(guestCookie, options);
    await sessions.logout(req, res);
    sendData(res, { loggedOut: true });
  });
  router.get("/auth/me", auth, async (req, res) =>
    sendData(res, await publicUser(db, req.user)),
  );
  router.patch("/auth/me", auth, csrf, async (req, res) => {
    const data = validate(
      z
        .object({
          name,
          phone: z.union([phone, z.literal(""), z.null()]).optional(),
        })
        .strict(),
      req.body,
    );
    const user = await db.user.update({
      where: { id: req.user.id },
      data: {
        ...data,
        ...("phone" in data ? { phone: data.phone || null } : {}),
      },
    });
    sendData(res, await publicUser(db, user));
  });
  router.post("/auth/change-password", auth, csrf, async (req, res) => {
    const data = validate(
      z
        .object({
          currentPassword: z.string().min(1).max(128),
          newPassword: registrationPassword,
          confirmPassword: registrationPassword,
        })
        .strict()
        .refine((value) => value.newPassword === value.confirmPassword, {
          path: ["confirmPassword"],
          message: "Mật khẩu xác nhận không khớp.",
        }),
      req.body,
    );
    await limit("change-password:" + req.user.id, 5);
    if (!(await verifyPassword(data.currentPassword, req.user.passwordHash)))
      throw new AppError(
        400,
        "CURRENT_PASSWORD_INVALID",
        "Mật khẩu hiện tại không đúng.",
      );
    if (data.currentPassword === data.newPassword)
      throw new AppError(
        422,
        "PASSWORD_UNCHANGED",
        "Mật khẩu mới phải khác mật khẩu hiện tại.",
      );
    const encoded = await hashPassword(data.newPassword);
    await db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
        req.user.id,
      );
      const fresh = await tx.user.findUnique({ where: { id: req.user.id } });
      const session = await tx.session.findUnique({
        where: { id: req.session.id },
      });
      if (
        !fresh ||
        fresh.status !== "active" ||
        fresh.authVersion !== req.user.authVersion ||
        fresh.passwordHash !== req.user.passwordHash ||
        !session ||
        session.revokedAt ||
        session.expiresAt <= new Date()
      )
        throw new AppError(
          401,
          "SESSION_EXPIRED",
          "Phiên đăng nhập đã thay đổi. Vui lòng đăng nhập lại.",
        );
      await tx.user.update({
        where: { id: fresh.id },
        data: { passwordHash: encoded, authVersion: { increment: 1 } },
      });
      await tx.session.updateMany({
        where: { userId: fresh.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.accountToken.updateMany({
        where: { subjectId: fresh.id, purpose: "password-reset", usedAt: null },
        data: { usedAt: new Date() },
      });
      await audit(tx, req, "account.password-change", fresh.id);
      await notify(tx, "account.password-changed", fresh.id, {
        channel: "email",
        to: fresh.emailNormalized,
        message:
          "Mật khẩu của bạn vừa được thay đổi. Nếu không phải bạn, hãy liên hệ cửa hàng.",
      });
    });
    const { maxAge, ...options } = cookieOptions(config);
    // All sessions were revoked atomically; clear the current browser cookie too.
    res.clearCookie(sessionCookieName(config), options);
    sendData(res, { message: "Đã đổi mật khẩu. Vui lòng đăng nhập lại." });
  });
  router.post("/auth/forgot-password", csrf, async (req, res) => {
    const data = validate(z.object({ email }).strict(), req.body);
    await limit("forgot:" + data.email, 3, 3600);
    const responseAt = Date.now() + 350 + randomInt(0, 40);
    const user = await db.user.findUnique({
      where: { emailNormalized: data.email },
    });
    if (user?.status === "active") {
      const raw = randomBytes(32).toString("base64url");
      await db.$transaction(async (tx) => {
        const token = await tx.accountToken.create({
          data: {
            purpose: "password-reset",
            subjectId: user.id,
            contact: data.email,
            tokenHash: digest(raw),
            expiresAt: new Date(Date.now() + 1800000),
          },
        });
        await notify(tx, "account.password-reset", token.id, {
          channel: "email",
          to: data.email,
          url: config.APP_ORIGIN + "/#/reset-password?token=" + raw,
        });
      });
    }
    await delay(Math.max(0, responseAt - Date.now()));
    sendData(
      res,
      {
        message:
          "Nếu email hợp lệ, hướng dẫn khôi phục sẽ được gửi tới email đã đăng ký.",
      },
      202,
    );
  });
  router.post("/auth/reset-password", csrf, async (req, res) => {
    const data = validate(
      z
        .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password })
        .strict(),
      req.body,
    );
    const token = await db.accountToken.findUnique({
      where: { tokenHash: digest(data.token) },
    });
    if (
      !token ||
      token.purpose !== "password-reset" ||
      token.usedAt ||
      token.expiresAt <= new Date()
    )
      throw badToken();
    const encoded = await hashPassword(data.password);
    await db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
        token.subjectId,
      );
      const consumed = await tx.accountToken.updateMany({
        where: { id: token.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (!consumed.count) throw badToken();
      const user = await tx.user.findUnique({ where: { id: token.subjectId } });
      if (!user || user.status !== "active") throw badToken();
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: encoded, authVersion: { increment: 1 } },
      });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.accountToken.updateMany({
        where: { subjectId: user.id, purpose: "password-reset", usedAt: null },
        data: { usedAt: new Date() },
      });
      await audit(tx, req, "account.password-reset", user.id);
      await notify(tx, "account.password-changed", user.id, {
        channel: "email",
        to: user.emailNormalized,
        message:
          "Mật khẩu của bạn vừa được thay đổi. Nếu không phải bạn, hãy liên hệ cửa hàng.",
      });
    });
    sendData(res, { message: "Đã đổi mật khẩu. Vui lòng đăng nhập lại." });
  });
  router.get("/auth/sessions", auth, async (req, res) =>
    sendData(
      res,
      (
        await db.session.findMany({
          where: {
            userId: req.user.id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true, createdAt: true, expiresAt: true },
          orderBy: { createdAt: "desc" },
        })
      ).map((s) => ({ ...s, current: s.id === req.session.id })),
    ),
  );
  router.delete("/auth/sessions/:id", auth, csrf, async (req, res) => {
    const id = validate(uuidSchema, req.params.id);
    const result = await db.session.updateMany({
      where: { id, userId: req.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw missing();
    sendData(res, { revoked: true });
  });
}
