import { z } from "zod";
import { warrantyEnd } from "../services/aftersales-service.js";
import { randomBytes, randomInt } from "node:crypto";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
import {
  validate,
  uuidSchema,
  paginationSchema,
  pageMeta,
} from "../validators/common.js";
import { cookieOptions } from "../services/session-service.js";
import { badToken, missing } from "./account-context.js";
export function customerOrderRoutes(router, db, sessions, context) {
  const { config, digest, auth, csrf, guestCookie, limit, notify } = context;
  const orderView = (o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    canLink: !o.userId,
    version: o.version,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    expiresAt: o.expiresAt,
    canCancel:
      ["pending", "confirmed"].includes(o.status) &&
      o.paymentStatus === "pending",
    createdAt: o.createdAt,
    contact: o.contactSnapshot,
    address: o.addressSnapshot,
    history: o.history?.map((h) => ({
      id: h.id,
      status: h.toStatus,
      reason: h.reason,
      createdAt: h.createdAt,
    })),
    items: o.items?.map((i) => ({
      id: i.id,
      name: i.nameSnapshot,
      quantity: i.quantity,
      lineTotal: i.lineTotal,
      warrantyMonths: i.warrantyMonthsSnapshot,
      warrantyExpiresAt:
        o.completedAt && i.warrantyMonthsSnapshot
          ? warrantyEnd(o.completedAt, i.warrantyMonthsSnapshot)
          : null,
    })),
    totals: {
      subtotal: o.subtotal,
      discountTotal: o.discountTotal,
      shippingFee: o.shippingFee,
      assemblyFee: o.assemblyFee,
      taxTotal: o.taxTotal,
      grandTotal: o.grandTotal,
    },
  });
  router.get("/orders", auth, async (req, res) => {
    const { page, pageSize } = validate(paginationSchema, req.query),
      where = { userId: req.user.id };
    const [orders, total] = await db.$transaction([
      db.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.order.count({ where }),
    ]);
    sendData(res, orders.map(orderView), 200, pageMeta(page, pageSize, total));
  });
  async function grant(req, id) {
    const raw = req.cookies?.[guestCookie];
    if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(raw))
      return null;
    return db.accountToken.findFirst({
      where: {
        tokenHash: digest(raw),
        purpose: "order-access",
        subjectId: id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }
  router.get("/orders/:id", async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      session = await sessions.find(req),
      proof = await grant(req, id);
    const order = await db.order.findFirst({
      where: {
        id,
        ...(!proof
          ? {
              userId: session?.userId || "00000000-0000-0000-0000-000000000000",
            }
          : {}),
      },
      include: {
        items: true,
        history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      },
    });
    if (!order) throw missing();
    sendData(res, orderView(order));
  });
  router.post("/guest-order-access/request", csrf, async (req, res) => {
    const data = validate(
      z
        .object({
          orderNumber: z.string().trim().min(1).max(80),
          contact: z.string().trim().toLowerCase().min(1).max(254),
        })
        .strict(),
      req.body,
    );
    await limit("lookup:" + req.ip, 5);
    await limit("lookup-contact:" + data.contact, 5);
    const order = await db.order.findUnique({
        where: { number: data.orderNumber },
      }),
      c = order?.contactSnapshot;
    const matches =
      !!c &&
      (String(c.email || "").toLowerCase() === data.contact ||
        String(c.phone || "") === data.contact);
    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    const challenge = await db.$transaction(async (tx) => {
      const ch = await tx.orderChallenge.create({
        data: {
          orderId: matches ? order.id : null,
          contact: data.contact,
          codeHash: digest(code),
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      if (matches)
        await notify(tx, "order.access-code", ch.id, {
          channel: data.contact.includes("@") ? "email" : "sms",
          to: data.contact,
          code,
        });
      return ch;
    });
    sendData(
      res,
      { challengeId: challenge.id, expiresAt: challenge.expiresAt },
      202,
    );
  });
  router.post("/guest-order-access/verify", csrf, async (req, res) => {
    const data = validate(
      z
        .object({ challengeId: uuidSchema, code: z.string().regex(/^\d{6}$/) })
        .strict(),
      req.body,
    );
    const raw = randomBytes(32).toString("base64url");
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "OrderChallenge" WHERE id=$1::uuid FOR UPDATE',
        data.challengeId,
      );
      const ch = await tx.orderChallenge.findUnique({
        where: { id: data.challengeId },
      });
      if (!ch || ch.usedAt || ch.attempts >= 5 || ch.expiresAt <= new Date())
        return null;
      await tx.orderChallenge.update({
        where: { id: ch.id },
        data: { attempts: { increment: 1 } },
      });
      if (!ch.orderId || ch.codeHash !== digest(data.code)) return null;
      await tx.orderChallenge.update({
        where: { id: ch.id },
        data: { usedAt: new Date() },
      });
      await tx.accountToken.create({
        data: {
          purpose: "order-access",
          subjectId: ch.orderId,
          contact: ch.contact,
          tokenHash: digest(raw),
          expiresAt: new Date(Date.now() + 900000),
        },
      });
      return ch;
    });
    if (!result) throw badToken();
    res.cookie(guestCookie, raw, { ...cookieOptions(config), maxAge: 900000 });
    sendData(res, { orderId: result.orderId });
  });
  router.post("/orders/:id/claim", auth, csrf, async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      proof = await grant(req, id);
    if (!proof || proof.contact !== req.user.emailNormalized)
      throw new AppError(
        403,
        "VERIFICATION_REQUIRED",
        "Hãy xác minh bằng email trùng với tài khoản trước khi liên kết.",
      );
    const updated = await db.order.updateMany({
      where: { id, userId: null },
      data: { userId: req.user.id },
    });
    if (!updated.count) throw missing();
    sendData(res, { linked: true });
  });
}
