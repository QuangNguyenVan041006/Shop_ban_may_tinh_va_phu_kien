import { randomBytes } from "node:crypto";
import { AppError } from "../utils/app-error.js";
import { jsonSafe } from "../utils/response.js";
import {
  assertLiveIdentity,
  ownerKey,
  ownerLock,
  ensureCart,
  checkVersion,
} from "./cart-service.js";
import {
  checkoutPolicy,
  shippingFee,
  fingerprint,
  canonical,
  checkedMoney,
} from "./checkout-policy-service.js";
import {
  saleSnapshot,
  lockSaleCatalog,
  reserveStock,
  releaseStock,
} from "./order-stock-service.js";
import { sealNotification } from "./notification-service.js";
export async function commerceTransaction(db, operation) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(operation, {
        maxWait: 10000,
        timeout: 15000,
      });
    } catch (e) {
      if (
        ![
          e.code,
          e.meta?.code,
          e.meta?.driverAdapterError?.cause?.originalCode,
        ].some((code) => ["P2034", "40P01", "40001"].includes(code)) ||
        attempt === 2
      )
        throw e;
    }
  }
}
function totals(policy, snapshot, address) {
  const total = {
    subtotal: snapshot.subtotal,
    discountTotal: 0,
    shippingFee: shippingFee(policy, address),
    assemblyFee: policy.assemblyFee,
    taxTotal: 0,
    currency: "VND",
  };
  total.grandTotal = checkedMoney(
    total.subtotal + total.shippingFee + total.assemblyFee,
  );
  if (total.grandTotal > policy.codMaxAmount)
    throw new AppError(
      422,
      "COD_LIMIT",
      "Giá trị đơn vượt hạn mức COD của cửa hàng.",
    );
  return total;
}
function assertGuestContact(session, contact) {
  if (!session.userId && !contact.email)
    throw new AppError(
      422,
      "CONTACT_REQUIRED",
      "Đơn khách cần email để nhận thông tin và xác minh tra cứu.",
    );
}
async function buildQuote(tx, config, session, cart, input) {
  assertGuestContact(session, input.recipient);
  if (input.couponCode)
    throw new AppError(
      422,
      "COUPON_UNAVAILABLE",
      "Mã giảm giá chưa được hỗ trợ.",
    );
  const policy = await checkoutPolicy(tx, config),
    snapshot = await saleSnapshot(tx, cart),
    amounts = totals(policy, snapshot, input.address);
  const q = await tx.quote.create({
    data: {
      cartId: cart.id,
      cartVersion: cart.version,
      requestHash: fingerprint(input),
      totals: amounts,
      lineSnapshots: snapshot.lines,
      addressSnapshot: input.address,
      recipientSnapshot: input.recipient,
      policyVersion: policy.policyVersion,
      expiresAt: new Date(Date.now() + policy.quoteTtlSeconds * 1000),
    },
  });
  return {
    id: q.id,
    expiresAt: q.expiresAt,
    cartVersion: cart.version,
    policyVersion: q.policyVersion,
    totals: amounts,
    lines: snapshot.lines,
    address: input.address,
    recipient: input.recipient,
    paymentMethod: "cod",
  };
}
export async function createQuote(db, config, session, input) {
  return commerceTransaction(db, async (tx) => {
    const cart = await ensureCart(tx, session);
    checkVersion(cart, input.cartVersion);
    return buildQuote(tx, config, session, cart, input);
  });
}
export async function createCodOrder(db, config, session, input, key) {
  const requestHash = fingerprint(input),
    owner = ownerKey(session),
    route = "POST /orders";
  return commerceTransaction(db, async (tx) => {
    await ownerLock(tx, session);
    await assertLiveIdentity(tx, session);
    const existing = await tx.idempotencyRecord.findUnique({
      where: { ownerKey_route_key: { ownerKey: owner, route, key } },
    });
    if (existing) {
      if (existing.requestHash !== requestHash)
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Khóa gửi lại đã được dùng cho nội dung khác.",
        );
      return { data: existing.response, replayed: true };
    }
    const quote = await tx.quote.findUnique({
      where: { id: input.quoteId },
      include: { cart: true, order: { select: { id: true } } },
    });
    if (
      !quote ||
      quote.cart.userId !== (session.userId || null) ||
      (!session.userId && quote.cart.guestOwnerHash !== session.tokenHash)
    )
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá.");
    if (quote.order)
      throw new AppError(
        409,
        "QUOTE_CONSUMED",
        "Báo giá này đã được dùng để tạo đơn.",
      );
    if (quote.expiresAt <= new Date())
      throw new AppError(
        409,
        "QUOTE_EXPIRED",
        "Báo giá hết hạn. Vui lòng lấy báo giá mới.",
      );
    if (quote.cart.status !== "active")
      throw new AppError(409, "CART_VERSION_CONFLICT", "Giỏ hàng đã thay đổi.");
    checkVersion(quote.cart, quote.cartVersion);
    if (
      input.policyVersion !== quote.policyVersion ||
      canonical(input.contact) !== canonical(quote.recipientSnapshot)
    )
      throw new AppError(
        409,
        "QUOTE_CHANGED",
        "Thông tin nhận hàng khác với báo giá. Vui lòng kiểm tra lại.",
      );
    await lockSaleCatalog(tx, quote.cartId);
    const policy = await checkoutPolicy(tx, config),
      snapshot = await saleSnapshot(tx, quote.cart),
      amounts = totals(policy, snapshot, quote.addressSnapshot);
    if (
      policy.policyVersion !== quote.policyVersion ||
      canonical(amounts) !== canonical(quote.totals) ||
      canonical(snapshot.lines) !== canonical(quote.lineSnapshots)
    ) {
      const replacement = await buildQuote(tx, config, session, quote.cart, {
        cartVersion: quote.cartVersion,
        recipient: quote.recipientSnapshot,
        address: quote.addressSnapshot,
        shippingMethod: "standard",
      });
      return { changed: true, quote: replacement };
    }
    const expiresAt = new Date(Date.now() + policy.codHoldSeconds * 1000);
    const fulfillment = await tx.fulfillmentPolicy.findUnique({
      where: { code: "current" },
    });
    const afterSalesPolicy =
      fulfillment && (!fulfillment.testOnly || config.NODE_ENV === "test")
        ? {
            returnDays: fulfillment.configuration.returnDays,
            terms: fulfillment.configuration.terms,
            handlingDays: fulfillment.configuration.handlingDays,
            version: fulfillment.version,
          }
        : undefined;
    const order = await tx.order.create({
      data: {
        number:
          "HN-" +
          new Date().toISOString().slice(0, 10).replaceAll("-", "") +
          "-" +
          randomBytes(6).toString("hex").toUpperCase(),
        userId: session.userId || null,
        quoteId: quote.id,
        paymentMethod: "cod",
        paymentStatus: "pending",
        subtotal: BigInt(amounts.subtotal),
        shippingFee: BigInt(amounts.shippingFee),
        assemblyFee: BigInt(amounts.assemblyFee),
        grandTotal: BigInt(amounts.grandTotal),
        contactSnapshot: input.contact,
        ...(afterSalesPolicy ? { afterSalesPolicy } : {}),
        addressSnapshot: quote.addressSnapshot,
        policyVersion: quote.policyVersion,
        note: input.note,
        expiresAt,
      },
    });
    for (const line of snapshot.lines)
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          skuId: line.skuId,
          skuCodeSnapshot: line.skuCode,
          nameSnapshot: line.name,
          quantity: line.quantity,
          warrantyMonthsSnapshot: line.warrantyMonths,
          unitPrice: BigInt(line.unitPrice),
          lineTotal: BigInt(line.lineTotal),
          components: {
            create: line.components.map((c) => ({
              skuId: c.skuId,
              skuCodeSnapshot: c.skuCode,
              quantity: c.quantity,
            })),
          },
        },
      });
    await reserveStock(tx, order, snapshot.lines, expiresAt);
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        toStatus: "pending",
        actorId: session.userId || null,
        reason: "Khách đặt COD",
      },
    });
    await tx.cart.update({
      where: { id: quote.cartId },
      data: { status: "converted", version: { increment: 1 } },
    });
    await tx.outboxEvent.create({
      data: {
        type: "order.created",
        aggregateId: order.id,
        payload: sealNotification(
          {
            orderId: order.id,
            number: order.number,
            to: input.contact.email || null,
            channel: "email",
          },
          config.SESSION_SECRET,
        ),
      },
    });
    const data = jsonSafe({
      id: order.id,
      number: order.number,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      version: order.version,
      expiresAt,
      totals: amounts,
    });
    await tx.idempotencyRecord.create({
      data: {
        ownerKey: owner,
        route,
        key,
        requestHash,
        response: data,
        statusCode: 201,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    return { data, replayed: false };
  });
}
export async function cancelOrExpireOrder(
  tx,
  order,
  { reason, actorId = null, expire = false },
) {
  await tx.$queryRawUnsafe(
    'SELECT id FROM "Order" WHERE id=$1::uuid FOR UPDATE',
    order.id,
  );
  const current = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
  if (["cancelled", "expired"].includes(current.status)) return current;
  if (
    !["pending", ...(!expire ? ["confirmed"] : [])].includes(current.status) ||
    current.paymentStatus !== "pending"
  )
    throw new AppError(
      409,
      "ORDER_STATE_CONFLICT",
      "Đơn hiện không được phép hủy.",
    );
  await releaseStock(tx, current, reason);
  const next = await tx.order.update({
    where: { id: order.id },
    data: {
      status: expire ? "expired" : "cancelled",
      paymentStatus: "cancelled",
      version: { increment: 1 },
    },
  });
  await tx.orderStatusHistory.create({
    data: {
      orderId: order.id,
      fromStatus: current.status,
      toStatus: next.status,
      actorId,
      reason,
    },
  });
  await tx.auditLog.create({
    data: {
      actorId,
      action: expire ? "order.expire" : "order.cancel",
      resource: "order",
      resourceId: order.id,
      metadata: { reason },
    },
  });
  await tx.outboxEvent.create({
    data: {
      type: expire ? "order.expired" : "order.cancelled",
      aggregateId: order.id,
      payload: { orderId: order.id },
    },
  });
  return next;
}
export async function expirePendingOrders(db, limit = 100) {
  const rows = await db.order.findMany({
    where: { status: "pending", expiresAt: { lte: new Date() } },
    select: { id: true },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: limit,
  });
  let count = 0;
  for (const row of rows)
    await commerceTransaction(db, async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "Order" WHERE id=$1::uuid FOR UPDATE',
        row.id,
      );
      const order = await tx.order.findUniqueOrThrow({ where: { id: row.id } });
      if (
        order.status !== "pending" ||
        !order.expiresAt ||
        order.expiresAt > new Date()
      )
        return;
      await cancelOrExpireOrder(tx, order, {
        reason: "Hết thời hạn xác nhận COD",
        expire: true,
      });
      count++;
    });
  return count;
}
