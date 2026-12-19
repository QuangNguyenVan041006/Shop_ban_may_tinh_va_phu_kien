import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { expirePendingOrders } from "../services/checkout-service.js";
const config = { ...getConfig(), NODE_ENV: "test", LOG_LEVEL: "silent" },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) });
const key = randomBytes(6).toString("hex");
let category,
  brand,
  warehouse,
  n = 0;
const policy = {
  version: "integration-" + key,
  currency: "VND",
  taxMode: "included",
  quoteTtlSeconds: 300,
  codHoldSeconds: 900,
  codMaxAmount: 50000000,
  assemblyFee: 0,
  shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
};
const contact = {
    name: "Khách thử",
    phone: "0912345678",
    email: "buyer@example.test",
  },
  address = {
    line1: "123 đường thử",
    wardName: "Cầu Giấy",
    provinceName: "Hà Nội",
    countryCode: "VN",
  };
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.$connect();
  category = await db.category.create({
    data: { name: "Commerce " + key, slug: "commerce-" + key },
  });
  brand = await db.brand.create({
    data: { name: "Commerce " + key, slug: "commerce-" + key },
  });
  warehouse = await db.warehouse.create({
    data: {
      code: "COM-" + key,
      name: "Commerce test",
      address: {},
      active: true,
    },
  });
});
beforeEach(async () => {
  await db.rateLimitBucket.deleteMany();
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", configuration: policy, testOnly: true },
    update: { configuration: policy, testOnly: true },
  });
});
after(async () => {
  await db.brand.update({ where: { id: brand.id }, data: { active: false } });
  await db.$disconnect();
});
async function client() {
  const a = request.agent(app),
    r = await a.get("/api/v1/auth/csrf");
  a.csrf = r.body.data.csrfToken;
  return a;
}
async function call(a, path, body, method = "post", idempotency) {
  const r = a[method]("/api/v1" + path).set("X-CSRF-Token", a.csrf);
  if (idempotency) r.set("Idempotency-Key", idempotency);
  return r.send(body);
}
async function product(stock = 10, price = 100000) {
  const suffix = key + "-" + ++n,
    p = await db.product.create({
      data: {
        name: "Test " + suffix,
        slug: "sale-" + suffix,
        categoryId: category.id,
        brandId: brand.id,
        status: "active",
        skus: {
          create: {
            code: "SALE-" + suffix,
            name: "Default",
            price: BigInt(price),
            active: true,
          },
        },
      },
      include: { skus: true },
    });
  const sku = p.skus[0];
  await db.inventoryBalance.create({
    data: { skuId: sku.id, warehouseId: warehouse.id, onHand: stock },
  });
  return sku;
}
async function cart(a) {
  const r = await a.get("/api/v1/cart");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
async function add(a, sku, quantity = 1) {
  const c = await cart(a),
    r = await call(a, "/cart/items", {
      skuId: sku.id,
      quantity,
      expectedVersion: c.version,
    });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
async function quote(a, extra = {}) {
  const c = await cart(a),
    r = await call(a, "/checkout/quote", {
      cartVersion: c.version,
      recipient: contact,
      address,
      shippingMethod: "standard",
      ...extra,
    });
  return r;
}
const orderBody = (q) => ({
  quoteId: q.id,
  paymentMethod: "cod",
  contact,
  note: "",
  policyVersion: q.policyVersion,
});
async function place(a, q, key = randomUUID()) {
  return call(a, "/orders", orderBody(q), "post", key);
}
async function balance(sku) {
  return db.inventoryBalance.findUniqueOrThrow({
    where: { warehouseId_skuId: { warehouseId: warehouse.id, skuId: sku.id } },
  });
}
async function user(a) {
  const email = "commerce-" + randomUUID() + "@example.test",
    password = "Commerce password 2026!";
  const r = await call(a, "/auth/register", {
    name: "Customer",
    email,
    password,
  });
  assert.equal(r.status, 201);
  return { email, password, id: r.body.data.id };
}
async function login(a, u) {
  const r = await call(a, "/auth/login", {
    email: u.email,
    password: u.password,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  return r;
}
test("guest cart persists, validates versions/quantity/ownership and supports clear", async () => {
  const a = await client(),
    b = await client(),
    sku = await product(),
    c = await add(a, sku, 2);
  assert.equal((await cart(a)).items[0].quantity, 2);
  assert.equal((await cart(b)).items.length, 0);
  assert.equal(
    (
      await call(a, "/cart/items", {
        skuId: sku.id,
        quantity: 1,
        expectedVersion: c.version - 1,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call(a, "/cart/items", {
        skuId: sku.id,
        quantity: 0,
        expectedVersion: c.version,
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await call(
        b,
        "/cart/items/" + c.items[0].id,
        { quantity: 0, expectedVersion: 1 },
        "delete",
      )
    ).status,
    404,
  );
  const changed = await call(
    a,
    "/cart/items/" + c.items[0].id,
    { quantity: 1, expectedVersion: c.version },
    "patch",
  );
  assert.equal(changed.status, 200);
  assert.equal(
    (
      await call(
        a,
        "/cart",
        { expectedVersion: changed.body.data.version },
        "delete",
      )
    ).body.data.items.length,
    0,
  );
});
test("first GET cart creates a cookie-bound guest cart without user supplied owner IDs", async () => {
  const a = request.agent(app),
    r = await a.get("/api/v1/cart");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.headers["set-cookie"]);
  assert.equal((await a.get("/api/v1/cart")).body.data.id, r.body.data.id);
});
test("concurrent cart edits enforce one expected-version winner", async () => {
  const a = await client(),
    sku = await product(),
    c = await cart(a),
    payload = { skuId: sku.id, quantity: 1, expectedVersion: c.version };
  const results = await Promise.all([
    call(a, "/cart/items", payload),
    call(a, "/cart/items", payload),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await cart(a)).items[0].quantity, 1);
});
test("cart retains discontinued and repriced products with actionable issues", async () => {
  const a = await client(),
    sku = await product(),
    c = await add(a, sku, 2);
  await db.sku.update({
    where: { id: sku.id },
    data: { price: 200000n, active: false },
  });
  const view = await cart(a);
  assert.equal(view.items[0].priceChanged, true);
  assert.equal(view.items[0].availability, "unavailable");
  assert.equal(view.canCheckout, false);
  assert.equal(
    (
      await call(
        a,
        "/cart/items/" + c.items[0].id,
        { quantity: 0, expectedVersion: c.version },
        "delete",
      )
    ).status,
    200,
  );
});
test("quote refuses missing configuration, unconfigured zones, guest contact and client-injected prices", async () => {
  const a = await client(),
    sku = await product();
  await add(a, sku);
  await db.checkoutPolicy.deleteMany();
  assert.equal((await quote(a)).status, 503);
  const unavailable = (await a.get("/api/v1/payment-methods")).body.data;
  assert.equal(unavailable.cod, false);
  assert.equal(unavailable.bank_qr, false);
  assert.equal(unavailable.checkoutConfigured, false);
  await db.checkoutPolicy.create({
    data: { code: "current", configuration: policy, testOnly: true },
  });
  assert.equal((await a.get("/api/v1/payment-methods")).body.data.cod, true);
  assert.equal(
    (await quote(a, { address: { ...address, provinceName: "Unknown" } }))
      .status,
    422,
  );
  assert.equal(
    (
      await quote(a, {
        recipient: { name: contact.name, phone: contact.phone },
      })
    ).status,
    422,
  );
  assert.equal((await quote(a, { grandTotal: 1 })).status, 422);
  assert.equal((await quote(a, { couponCode: "FAKE" })).status, 422);
  const q = await quote(a);
  assert.equal(q.status, 201);
  assert.equal(q.body.data.totals.grandTotal, 130000);
  assert.equal((await balance(sku)).reserved, 0);
});
test("COD order snapshots, reservations and history commit together; guest sees its order", async () => {
  const a = await client(),
    sku = await product();
  await db.product.update({
    where: { id: sku.productId },
    data: { name: "P".repeat(300) },
  });
  await db.sku.update({
    where: { id: sku.id },
    data: { name: "S".repeat(200) },
  });
  await add(a, sku, 2);
  const q = await quote(a),
    r = await place(a, q.body.data);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const order = await db.order.findUniqueOrThrow({
    where: { id: r.body.data.id },
    include: { items: true, history: true, reservations: true },
  });
  assert.equal(order.grandTotal, 230000n);
  assert.equal(order.items[0].skuCodeSnapshot, sku.code);
  assert.equal(order.items[0].nameSnapshot.length, 503);
  assert.equal(order.history.length, 1);
  assert.equal(order.paymentStatus, "pending");
  assert.equal((await balance(sku)).reserved, 2);
  assert.equal((await balance(sku)).onHand, 10);
  await db.sku.update({
    where: { id: sku.id },
    data: { price: 300000n, name: "Changed" },
  });
  assert.equal(
    (await a.get("/api/v1/orders/" + order.id)).body.data.items[0].name,
    order.items[0].nameSnapshot,
  );
  assert.equal((await cart(a)).items.length, 0);
  assert.equal(
    (await request(app).get("/api/v1/orders/" + order.id)).status,
    404,
  );
});
test("same idempotency key/body returns same order; different body conflicts and another key cannot reuse quote", async () => {
  const a = await client(),
    sku = await product();
  await add(a, sku);
  const q = (await quote(a)).body.data,
    k = randomUUID(),
    results = await Promise.all([place(a, q, k), place(a, q, k)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  assert.equal(results[0].body.data.id, results[1].body.data.id);
  assert.equal((await balance(sku)).reserved, 1);
  assert.equal(
    (
      await call(
        a,
        "/orders",
        { ...orderBody(q), note: "different" },
        "post",
        k,
      )
    ).status,
    409,
  );
  assert.equal((await place(a, q)).status, 409);
});
test("two customers competing for stock one cannot both receive allocations", async () => {
  const a = await client(),
    b = await client(),
    sku = await product(1);
  await add(a, sku);
  await add(b, sku);
  const qa = (await quote(a)).body.data,
    qb = (await quote(b)).body.data;
  const results = await Promise.all([place(a, qa), place(b, qb)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await balance(sku)).reserved, 1);
  assert.equal(await db.orderItem.count({ where: { skuId: sku.id } }), 1);
});
test("overlapping bundle and direct component demand is summed and transaction rolls back when insufficient", async () => {
  const a = await client(),
    part = await product(2),
    suffix = key + "-" + ++n,
    bundle = await db.sku.create({
      data: {
        productId: part.productId,
        code: "BUNDLE-" + suffix,
        name: "Bundle",
        kind: "bundle",
        price: 150000n,
        active: true,
        components: { create: { componentSkuId: part.id, quantity: 2 } },
      },
    });
  await add(a, bundle);
  await add(a, part);
  const q = await quote(a),
    r = await place(a, q.body.data);
  assert.equal(r.status, 409);
  assert.equal((await balance(part)).reserved, 0);
  assert.equal((await cart(a)).items.length, 2);
  assert.equal(await db.order.count({ where: { quoteId: q.body.data.id } }), 0);
});
test("price or policy change returns replacement quote and never charges old confirmation", async () => {
  const a = await client(),
    sku = await product();
  await add(a, sku);
  const q = (await quote(a)).body.data;
  await db.sku.update({ where: { id: sku.id }, data: { price: 200000n } });
  const r = await place(a, q);
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, "QUOTE_CHANGED");
  assert.equal(r.body.error.details.quote.totals.grandTotal, 230000);
  assert.equal((await balance(sku)).reserved, 0);
  const confirmed = await place(a, r.body.error.details.quote);
  assert.equal(confirmed.status, 201);
});
test("expired quote, changed cart, foreign quote and tampered totals cannot create an order", async () => {
  const a = await client(),
    b = await client(),
    sku = await product();
  await add(a, sku);
  const q = (await quote(a)).body.data;
  assert.equal((await place(b, q)).status, 404);
  assert.equal(
    (
      await call(
        a,
        "/orders",
        { ...orderBody(q), grandTotal: 1 },
        "post",
        randomUUID(),
      )
    ).status,
    422,
  );
  await db.quote.update({
    where: { id: q.id },
    data: {
      createdAt: new Date(Date.now() - 120000),
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  assert.equal((await place(a, q)).body.error.code, "QUOTE_EXPIRED");
  const q2 = (await quote(a)).body.data;
  await add(a, sku);
  assert.equal((await place(a, q2)).body.error.code, "CART_VERSION_CONFLICT");
  assert.equal((await balance(sku)).reserved, 0);
});
test("guest cancellation releases reserved stock exactly once and rejects foreign ownership/state", async () => {
  const a = await client(),
    b = await client(),
    sku = await product();
  await add(a, sku, 2);
  const q = (await quote(a)).body.data,
    o = (await place(a, q)).body.data;
  assert.equal(
    (
      await call(b, "/orders/" + o.id + "/cancel", {
        expectedVersion: o.version,
        reason: "Không phải chủ đơn",
      })
    ).status,
    404,
  );
  const body = { expectedVersion: o.version, reason: "Đổi nhu cầu" },
    results = await Promise.all([
      call(a, "/orders/" + o.id + "/cancel", body),
      call(a, "/orders/" + o.id + "/cancel", body),
    ]);
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200],
  );
  assert.equal((await balance(sku)).reserved, 0);
  assert.equal((await balance(sku)).onHand, 10);
  assert.equal(
    await db.stockMovement.count({
      where: { orderId: o.id, reservedDelta: { lt: 0 } },
    }),
    1,
  );
});
test("pending expiry is restart-safe and never releases another order reservation twice", async () => {
  const a = await client(),
    sku = await product();
  await add(a, sku);
  const q = (await quote(a)).body.data,
    o = (await place(a, q)).body.data;
  await db.order.update({
    where: { id: o.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await Promise.all([expirePendingOrders(db), expirePendingOrders(db)]);
  assert.equal((await balance(sku)).reserved, 0);
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: o.id } })).status,
    "expired",
  );
  assert.equal(
    await db.stockMovement.count({
      where: { orderId: o.id, reservedDelta: { lt: 0 } },
    }),
    1,
  );
});
test("login merges guest with account cart once and removes no unavailable lines silently", async () => {
  const a = await client(),
    u = await user(a),
    sku = await product();
  await login(a, u);
  await add(a, sku, 2);
  const b = await client();
  await add(b, sku, 3);
  const r = await login(b, u);
  assert.equal(r.body.data.cartMerge.merged, true);
  assert.equal((await cart(b)).items[0].quantity, 5);
  await login(b, u);
  assert.equal((await cart(b)).items[0].quantity, 5);
});

test("bundle allocates only aggregated component stock across warehouses and cancellation restores each once", async () => {
  const a = await client(),
    part = await product(1),
    second = await db.warehouse.create({
      data: {
        code: "SECOND-" + key + "-" + ++n,
        name: "Second warehouse",
        address: {},
        active: true,
      },
    });
  await db.inventoryBalance.create({
    data: { warehouseId: second.id, skuId: part.id, onHand: 3 },
  });
  const bundle = await db.sku.create({
    data: {
      productId: part.productId,
      code: "MULTI-" + key + "-" + ++n,
      name: "Kit",
      kind: "bundle",
      price: 150000n,
      active: true,
      components: { create: { componentSkuId: part.id, quantity: 2 } },
    },
  });
  await add(a, bundle);
  await add(a, part);
  const q = (await quote(a)).body.data,
    r = await place(a, q);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.data.id;
  const reserved = await db.reservation.findMany({ where: { orderId: id } });
  assert.equal(
    reserved.reduce((s, r) => s + r.quantity, 0),
    3,
  );
  assert.equal(
    await db.inventoryBalance.count({ where: { skuId: bundle.id } }),
    0,
  );
  assert.equal(
    await db.orderItemComponent.count({
      where: { orderItem: { orderId: id } },
    }),
    1,
  );
  assert.equal(
    (
      await call(a, "/orders/" + id + "/cancel", {
        expectedVersion: 1,
        reason: "Cancel bundle",
      })
    ).status,
    200,
  );
  const stocks = await db.inventoryBalance.findMany({
    where: { skuId: part.id },
  });
  assert.equal(
    stocks.reduce((s, b) => s + b.reserved, 0),
    0,
  );
  assert.equal(
    stocks.reduce((s, b) => s + b.onHand, 0),
    4,
  );
});
test("customer cannot cancel a shipped order or change its payment state", async () => {
  const a = await client(),
    sku = await product();
  await add(a, sku);
  const o = (await place(a, (await quote(a)).body.data)).body.data;
  await db.order.update({
    where: { id: o.id },
    data: { status: "shipping", version: { increment: 1 } },
  });
  assert.equal(
    (
      await call(a, "/orders/" + o.id + "/cancel", {
        expectedVersion: 2,
        reason: "Not allowed",
      })
    ).status,
    409,
  );
  assert.equal((await balance(sku)).reserved, 1);
  assert.equal(
    (
      await call(a, "/orders/" + o.id + "/cancel", {
        expectedVersion: 2,
        reason: "Tampered",
        paymentStatus: "paid",
      })
    ).status,
    422,
  );
});

test("policy changes invalidate existing quote even when item prices stay unchanged", async () => {
  const a = await client(),
    sku = await product();
  await add(a, sku);
  const q = (await quote(a)).body.data;
  await db.checkoutPolicy.update({
    where: { code: "current" },
    data: {
      configuration: {
        ...policy,
        version: policy.version + "-new",
        shippingRates: [{ provinceName: "Hà Nội", fee: 40000 }],
      },
    },
  });
  const result = await place(a, q);
  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, "QUOTE_CHANGED");
  assert.equal(result.body.error.details.quote.totals.grandTotal, 140000);
  assert.equal((await balance(sku)).reserved, 0);
});
test("test policy requires a verified local database in development, and creator grant does not count as email verification for account claim", async () => {
  const { checkoutPolicy: readPolicy } =
    await import("../services/checkout-policy-service.js");
  await assert.rejects(
    () => db.$transaction((tx) => readPolicy(tx, { NODE_ENV: "development" })),
    (e) => e.code === "CHECKOUT_NOT_CONFIGURED",
  );
  const local = await db.$transaction((tx) =>
    readPolicy(tx, { ...config, NODE_ENV: "development" }),
  );
  assert.equal(local.version, policy.version);
  await assert.rejects(
    () =>
      db.$transaction((tx) =>
        readPolicy(tx, { ...config, NODE_ENV: "production" }),
      ),
    (e) => e.code === "CHECKOUT_NOT_CONFIGURED",
  );
  const a = await client(),
    sku = await product(),
    u = await user(a);
  await add(a, sku);
  const c = { ...contact, email: u.email },
    q = (await quote(a, { recipient: c })).body.data;
  const created = await call(
    a,
    "/orders",
    { ...orderBody(q), contact: c },
    "post",
    randomUUID(),
  );
  assert.equal(created.status, 201);
  await login(a, u);
  assert.equal(
    (await call(a, "/orders/" + created.body.data.id + "/claim", {})).status,
    403,
  );
});
