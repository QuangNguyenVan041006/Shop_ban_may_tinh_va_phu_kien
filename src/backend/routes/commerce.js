import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
import { validate, uuidSchema } from "../validators/common.js";
import {
  cartAddSchema,
  cartChangeSchema,
  versionSchema,
  quoteSchema,
  orderCreateSchema,
  cancelSchema,
} from "../validators/commerce.js";
import { readCart, mutateCart } from "../services/cart-service.js";
import {
  createQuote,
  createCodOrder,
  commerceTransaction,
  cancelOrExpireOrder,
} from "../services/checkout-service.js";
import {
  findOrderGrant,
  issueCreatorOrderGrant,
} from "../services/order-access-service.js";
import { csrfGuard } from "../middlewares/security.js";
export function commerceRoutes(router, db, sessions) {
  const config = sessions.config,
    csrf = csrfGuard(sessions);
  async function identity(req, res, next) {
    let session = req.session || (await sessions.find(req));
    if (!session) {
      await sessions.csrf(req, res);
      session = await sessions.find(req);
    }
    if (!session)
      throw new AppError(
        401,
        "UNAUTHENTICATED",
        "Không tạo được phiên giỏ hàng.",
      );
    req.session = session;
    next();
  }
  router.get("/cart", identity, async (req, res) =>
    sendData(res, await readCart(db, req.session)),
  );
  router.post("/cart/items", csrf, identity, async (req, res) =>
    sendData(
      res,
      await mutateCart(db, req.session, {
        kind: "add",
        data: validate(cartAddSchema, req.body),
      }),
    ),
  );
  router.patch("/cart/items/:id", csrf, identity, async (req, res) =>
    sendData(
      res,
      await mutateCart(db, req.session, {
        kind: "change",
        id: validate(uuidSchema, req.params.id),
        data: validate(cartChangeSchema, req.body),
      }),
    ),
  );
  router.delete("/cart/items/:id", csrf, identity, async (req, res) => {
    const data = validate(cartChangeSchema, req.body);
    if (data.quantity !== 0)
      throw new AppError(
        422,
        "VALIDATION_ERROR",
        "Xóa sản phẩm cần quantity bằng 0.",
      );
    sendData(
      res,
      await mutateCart(db, req.session, {
        kind: "change",
        id: validate(uuidSchema, req.params.id),
        data,
      }),
    );
  });
  router.delete("/cart", csrf, identity, async (req, res) =>
    sendData(
      res,
      await mutateCart(db, req.session, {
        kind: "clear",
        data: validate(
          z.object({ expectedVersion: versionSchema }).strict(),
          req.body,
        ),
      }),
    ),
  );
  router.post("/checkout/quote", csrf, identity, async (req, res) =>
    sendData(
      res,
      await createQuote(
        db,
        config,
        req.session,
        validate(quoteSchema, req.body),
      ),
      201,
    ),
  );
  router.post("/orders", csrf, identity, async (req, res) => {
    const key = validate(
      z
        .string()
        .min(16)
        .max(150)
        .regex(/^[A-Za-z0-9_-]+$/),
      req.get("Idempotency-Key"),
    );
    const result = await createCodOrder(
      db,
      config,
      req.session,
      validate(orderCreateSchema, req.body),
      key,
    );
    if (result.changed)
      return res
        .status(409)
        .json({
          error: {
            code: "QUOTE_CHANGED",
            message:
              "Giá, cấu hình hoặc phí đã thay đổi. Hãy xem báo giá mới trước khi xác nhận.",
            requestId: req.requestId,
            details: { quote: result.quote },
          },
        });
    if (!req.session.userId)
      await issueCreatorOrderGrant(db, config, res, result.data.id);
    res.set("Idempotency-Replayed", String(result.replayed));
    sendData(res, result.data, result.replayed ? 200 : 201);
  });
  router.post("/orders/:id/cancel", csrf, identity, async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      data = validate(cancelSchema, req.body),
      proof = await findOrderGrant(db, config, req, id);
    const result = await commerceTransaction(db, async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "Order" WHERE id=$1::uuid FOR UPDATE',
        id,
      );
      const order = await tx.order.findFirst({
        where: {
          id,
          ...(!proof
            ? {
                userId:
                  req.session.userId || "00000000-0000-0000-0000-000000000000",
              }
            : {}),
        },
      });
      if (!order)
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
      if (
        order.status !== "cancelled" &&
        order.version !== data.expectedVersion
      )
        throw new AppError(
          409,
          "ORDER_STATE_CONFLICT",
          "Đơn hàng đã thay đổi. Vui lòng tải lại.",
        );
      return cancelOrExpireOrder(tx, order, {
        reason: data.reason,
        actorId: req.session.userId || null,
      });
    });
    sendData(res, {
      id: result.id,
      number: result.number,
      status: result.status,
      version: result.version,
      paymentStatus: result.paymentStatus,
    });
  });
}
