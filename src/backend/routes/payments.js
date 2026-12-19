import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { sendData, jsonSafe } from "../utils/response.js";
import {
  bankTransfersQuery,
  bankTransferFilters,
  bankTransferOrderBy,
  reconciledBankStates,
} from "../validators/bank-transfers.js";
import {
  validate,
  uuidSchema,
  paginationSchema,
  pageMeta,
} from "../validators/common.js";
import {
  requireUser,
  requirePermission,
  csrfGuard,
} from "../middlewares/security.js";
import { findOrderGrant } from "../services/order-access-service.js";
import {
  sepayGet,
  normalizeApiTransfer,
  normalizeBank,
} from "../services/sepay-service.js";
import {
  paymentRuntime,
  publicSettings,
  savePaymentSettings,
} from "../services/payment-settings-service.js";
import { paymentSettingsInput } from "../validators/payment-settings.js";
import {
  paymentView,
  customerPaymentLink,
  reconcilePayment,
  ingestBankTransfer,
  processBankTransfer,
} from "../services/payment-service.js";
import {
  requestPaymentRefund,
  paymentRefundAction,
} from "../services/payment-refund-service.js";
import { refundInput, refundActionInput } from "../validators/payments.js";
import { bankTransferAction } from "../services/bank-transfer-service.js";
import { checkoutPolicyReady } from "../services/checkout-policy-service.js";
import { qrCheckoutConfigured } from "../services/qr-checkout-service.js";
import { mediaUrl } from "../services/media-service.js";
export function paymentRoutes(router, db, sessions) {
  const config = sessions.config,
    auth = requireUser(sessions),
    perm = requirePermission(db, "payments.reconcile"),
    csrf = csrfGuard(sessions),
    id = (req) => validate(uuidSchema, req.params.id),
    key = (req) => validate(uuidSchema, req.get("Idempotency-Key"));
  const authorize = async (req, tx, order) => {
    const session = await sessions.find(req),
      grant = await findOrderGrant(tx, config, req, order.id);
    if (!grant && (!session?.userId || session.userId !== order.userId))
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn.");
  };
  router.get("/payment-methods", async (req, res) => {
    const runtime = await paymentRuntime(db, config);
    const policy = await db.checkoutPolicy.findUnique({
      where: { code: "current" },
    });
    const configured = checkoutPolicyReady(policy, config);
    const enabled = configured && config.SHOP_CHECKOUT_ENABLED !== false;
    sendData(res, {
      cod: enabled,
      bank_qr: enabled && qrCheckoutConfigured(runtime),
      checkoutConfigured: configured,
      qrConfigured: qrCheckoutConfigured(runtime),
      qrMode: runtime.PAYMENT_MODE || "sepay",
      qrImageUrl:
        runtime.PAYMENT_MODE === "manual" && runtime.MANUAL_QR_ENABLED
          ? mediaUrl(runtime.MANUAL_QR_IMAGE_KEY)
          : null,
      localDemo: Boolean(
        policy?.testOnly && config.NODE_ENV === "development" && configured,
      ),
      environment: runtime.SEPAY_ENV || null,
      onlineHoldSeconds: runtime.ONLINE_HOLD_SECONDS,
    });
  });
  const configure = requirePermission(db, "payments.configure");
  router.get("/admin/payment-settings", auth, configure, async (req, res) =>
    sendData(
      res,
      publicSettings(
        await db.paymentSettings.findUnique({ where: { code: "current" } }),
        config,
      ),
    ),
  );
  router.put(
    "/admin/payment-settings",
    auth,
    configure,
    csrf,
    async (req, res) =>
      sendData(
        res,
        await savePaymentSettings(
          db,
          config,
          req.user,
          validate(paymentSettingsInput, req.body),
        ),
      ),
  );
  router.post(
    "/admin/payment-settings/test",
    auth,
    configure,
    csrf,
    async (req, res) => {
      validate(z.object({}).strict(), req.body || {});
      const runtime = await paymentRuntime(db, config),
        response = await sepayGet(runtime, "/bank-accounts", {
          per_page: "100",
        });
      if (!Array.isArray(response.data))
        throw new AppError(
          502,
          "PAYMENT_API_INVALID",
          "API trả dữ liệu không hợp lệ.",
        );
      const matched = response.data.some(
        (a) =>
          String(a.account_number) === runtime.SEPAY_ACCOUNT_NUMBER &&
          (normalizeBank(
            a.bank_brand_name || a.bank_short_name || a.bank_code,
          ) === normalizeBank(runtime.SEPAY_BANK_GATEWAY) ||
            normalizeBank(a.bank_code) ===
              normalizeBank(runtime.SEPAY_BANK_CODE)),
      );
      sendData(res, {
        connected: true,
        accountMatched: matched,
        environment: runtime.SEPAY_ENV,
        message: matched
          ? "Token hợp lệ và tìm thấy tài khoản đã cấu hình."
          : "Token hợp lệ nhưng chưa thấy tài khoản khớp trong trang đầu. Kiểm tra trên SePay.",
      });
    },
  );
  router.get("/orders/:id/payment", async (req, res) => {
    const order = await db.order.findUnique({ where: { id: id(req) } });
    if (!order) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn.");
    await authorize(req, db, order);
    const p = await db.payment.findUnique({
      where: { orderId: order.id },
      include: { refunds: { orderBy: { createdAt: "desc" } } },
    });
    sendData(res, {
      payment: paymentView(p),
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      orderNumber: order.number,
    });
  });
  router.get("/payments/by-reference/:reference", async (req, res) => {
    const reference = validate(
        z.string().regex(/^[A-Z]{2,6}[A-F0-9]{16}$/),
        req.params.reference,
      ),
      p = await db.payment.findUnique({
        where: { reference },
        include: { order: true, refunds: { orderBy: { createdAt: "desc" } } },
      });
    if (!p) throw new AppError(404, "NOT_FOUND", "Không tìm thấy giao dịch.");
    await authorize(req, db, p.order);
    sendData(res, {
      payment: paymentView(p),
      paymentStatus: p.order.paymentStatus,
      orderStatus: p.order.status,
      orderNumber: p.order.number,
    });
  });
  router.post("/orders/:id/payment-link", csrf, async (req, res) => {
    validate(z.object({}).strict(), req.body || {});
    sendData(
      res,
      await customerPaymentLink(db, config, id(req), req.ip, (tx, o) =>
        authorize(req, tx, o),
      ),
    );
  });
  router.get("/admin/payments", auth, perm, async (req, res) => {
    const { page, pageSize, status, q } = validate(
        paginationSchema
          .extend({
            status: z
              .enum(["pending", "failed", "cancelled", "expired", "succeeded"])
              .optional(),
            q: z.string().trim().max(100).optional(),
          })
          .strict(),
        req.query,
      ),
      where = {
        ...(status ? { status } : {}),
        ...(q
          ? {
              OR: [
                { reference: { contains: q } },
                { order: { number: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {}),
      };
    const [rows, total] = await db.$transaction([
      db.payment.findMany({
        where,
        include: {
          order: {
            select: { number: true, status: true, paymentStatus: true },
          },
          refunds: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.payment.count({ where }),
    ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
  router.get("/admin/payments/:id", auth, perm, async (req, res) => {
    const p = await db.payment.findUnique({
      where: { id: id(req) },
      include: {
        order: {
          select: {
            number: true,
            status: true,
            paymentStatus: true,
            grandTotal: true,
          },
        },
        refunds: { orderBy: { createdAt: "desc" } },
        events: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!p) throw new AppError(404, "NOT_FOUND", "Không tìm thấy giao dịch.");
    sendData(res, p);
  });
  router.post(
    "/admin/payments/:id/reconcile",
    auth,
    perm,
    csrf,
    async (req, res) => {
      validate(z.object({}).strict(), req.body || {});
      sendData(res, await reconcilePayment(db, config, id(req), req.user));
    },
  );
  router.post(
    "/admin/payments/:id/refunds",
    auth,
    perm,
    csrf,
    async (req, res) =>
      sendData(
        res,
        await requestPaymentRefund(
          db,
          req.user,
          id(req),
          validate(refundInput, req.body),
          key(req),
        ),
        201,
      ),
  );
  router.post(
    "/admin/payment-refunds/:id/actions",
    auth,
    csrf,
    async (req, res) =>
      sendData(
        res,
        await paymentRefundAction(
          db,
          config,
          req.user,
          id(req),
          validate(refundActionInput, req.body),
          key(req),
        ),
      ),
  );
  router.get("/admin/bank-transfers", auth, perm, async (req, res) => {
    const input = validate(bankTransfersQuery, req.query),
      where = bankTransferFilters(input);
    const [rows, total, amount, groups] = await db.$transaction(
      [
        db.bankTransfer.findMany({
          where,
          orderBy: bankTransferOrderBy(input.sort),
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          include: {
            payment: {
              select: {
                id: true,
                reference: true,
                order: { select: { id: true, number: true } },
              },
            },
          },
        }),
        db.bankTransfer.count({ where }),
        db.bankTransfer.aggregate({ where, _sum: { amount: true } }),
        db.bankTransfer.groupBy({
          by: ["status"],
          where,
          _count: { _all: true },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    const reconciled = groups
      .filter((g) => reconciledBankStates.includes(g.status))
      .reduce((n, g) => n + g._count._all, 0);
    sendData(res, rows, 200, {
      ...pageMeta(input.page, input.pageSize, total),
      summary: {
        total,
        totalAmount: jsonSafe(amount._sum.amount || 0n),
        reconciled,
        needsReview: total - reconciled,
      },
    });
  });
  router.post(
    "/admin/bank-transfers/import",
    auth,
    perm,
    csrf,
    async (req, res) => {
      const { providerId } = validate(
          z.object({ providerId: uuidSchema }).strict(),
          req.body,
        ),
        runtime = await paymentRuntime(db, config),
        response = await sepayGet(runtime, "/transactions/" + providerId);
      const row = await ingestBankTransfer(
        db,
        runtime,
        normalizeApiTransfer(response.data),
        "api",
      );
      await processBankTransfer(db, config, row.id);
      sendData(
        res,
        await db.bankTransfer.findUnique({ where: { id: row.id } }),
      );
    },
  );
  router.post(
    "/admin/bank-transfers/:id/actions",
    auth,
    perm,
    csrf,
    async (req, res) =>
      sendData(
        res,
        await bankTransferAction(
          db,
          config,
          req.user,
          id(req),
          validate(
            z
              .object({
                expectedVersion: z.number().int().positive(),
                action: z.enum(["match", "refund_exception"]),
                paymentId: uuidSchema.optional(),
                debitId: uuidSchema.optional(),
                reason: z.string().trim().min(3).max(300),
                evidence: z.string().trim().min(3).max(150),
              })
              .strict(),
            req.body,
          ),
          key(req),
        ),
      ),
  );
}
