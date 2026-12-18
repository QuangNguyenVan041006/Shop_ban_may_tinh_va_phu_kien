import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import request from "supertest";
import {
  prepareShipment,
  shipmentAction,
  processCarrierWebhooks,
} from "../services/fulfillment-service.js";
import { createServiceCase } from "../services/aftersales-service.js";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { bootstrapRoles } from "../database/bootstrap.js";
import { hashPassword } from "../services/password-service.js";
const config = {
    ...getConfig(),
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    MEDIA_ROOT: ".backend-data/test-media",
    VTP_WEBHOOK_SECRET: "phase7-webhook-test-secret-at-least-32-chars",
  },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) }),
  suffix = randomBytes(5).toString("hex");
let owner,
  sales,
  warehouseUser,
  customer,
  category,
  brand,
  warehouse,
  serial = 0;
const reason = "Kiểm thử quản trị";
async function actor(role) {
  const password = "Admin integration password!",
    user = await db.user.create({
      data: {
        emailNormalized: role + "-" + suffix + "@example.test",
        name: role,
        passwordHash: await hashPassword(password),
      },
    });
  if (role !== "customer") {
    const r = await db.role.findUniqueOrThrow({ where: { code: role } });
    await db.userRole.create({ data: { userId: user.id, roleId: r.id } });
  }
  const a = request.agent(app);
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  const login = await a
    .post("/api/v1/auth/login")
    .set("X-CSRF-Token", a.csrf)
    .send({ email: user.emailNormalized, password });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  return a;
}
async function call(a, path, body, method = "post", key) {
  let r = a[method]("/api/v1" + path).set("X-CSRF-Token", a.csrf);
  if (key) r = r.set("Idempotency-Key", key);
  return r.send(body);
}
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.$connect();
  await db.$transaction(bootstrapRoles);
  await db.rateLimitBucket.deleteMany();
  owner = await actor("owner");
  sales = await actor("sales");
  warehouseUser = await actor("warehouse");
  customer = await actor("customer");
  category = await db.category.create({
    data: { name: "Admin category " + suffix, slug: "admin-" + suffix },
  });
  brand = await db.brand.create({
    data: { name: "Admin brand " + suffix, slug: "admin-" + suffix },
  });
  warehouse = await db.warehouse.create({
    data: {
      code: "ADMIN-" + suffix,
      name: "Admin test warehouse",
      address: { line1: "Test" },
      active: true,
    },
  });
});
beforeEach(() => db.rateLimitBucket.deleteMany());
after(async () => {
  await db.brand.update({ where: { id: brand.id }, data: { active: false } });
  await db.$disconnect();
});
async function product() {
  const key = suffix + "-" + ++serial,
    p = await db.product.create({
      data: {
        name: "Admin product " + key,
        slug: "admin-product-" + key,
        categoryId: category.id,
        brandId: brand.id,
        status: "active",
        skus: {
          create: {
            code: "ADMIN-" + key,
            name: "Default",
            kind: "stocked",
            price: 100000n,
            active: true,
          },
        },
      },
      include: { skus: true },
    });
  return { p, sku: p.skus[0] };
}
async function stock(sku, quantity = 10) {
  const r = await call(
    owner,
    "/admin/inventory/adjustments",
    {
      warehouseId: warehouse.id,
      skuId: sku.id,
      delta: quantity,
      expectedVersion: 0,
      reason,
    },
    "post",
    randomUUID(),
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
async function makeOrder() {
  const { p, sku } = await product();
  await stock(sku);
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: {
      code: "current",
      testOnly: true,
      configuration: {
        version: "admin-test",
        currency: "VND",
        taxMode: "included",
        quoteTtlSeconds: 300,
        codHoldSeconds: 900,
        codMaxAmount: 50000000,
        assemblyFee: 0,
        shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
      },
    },
    update: {
      testOnly: true,
      configuration: {
        version: "admin-test",
        currency: "VND",
        taxMode: "included",
        quoteTtlSeconds: 300,
        codHoldSeconds: 900,
        codMaxAmount: 50000000,
        assemblyFee: 0,
        shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
      },
    },
  });
  const a = request.agent(app);
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  let cart = (await a.get("/api/v1/cart")).body.data;
  const add = await call(a, "/cart/items", {
    skuId: sku.id,
    quantity: 2,
    expectedVersion: cart.version,
  });
  assert.equal(add.status, 200);
  cart = add.body.data;
  const contact = {
      name: "Buyer",
      phone: "0912345678",
      email: "admin-buyer@example.test",
    },
    q = await call(a, "/checkout/quote", {
      cartVersion: cart.version,
      recipient: contact,
      address: {
        line1: "Address",
        wardName: "Cầu Giấy",
        provinceName: "Hà Nội",
        countryCode: "VN",
      },
      shippingMethod: "standard",
    });
  assert.equal(q.status, 201, JSON.stringify(q.body));
  const r = await call(
    a,
    "/orders",
    {
      quoteId: q.body.data.id,
      contact,
      paymentMethod: "cod",
      policyVersion: q.body.data.policyVersion,
      note: "",
    },
    "post",
    randomUUID(),
  );
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { p, sku, order: r.body.data, buyer: a };
}
async function transition(a, id, status, version = 1, key = randomUUID()) {
  return call(
    a,
    "/admin/orders/" + id + "/transitions",
    {
      expectedVersion: version,
      status,
      reason,
      ...(["shipping", "completed"].includes(status)
        ? { reference: "TEST-" + randomUUID() }
        : {}),
    },
    "post",
    key,
  );
}
async function completedOrder() {
  const result = await makeOrder();
  for (const [a, status, v] of [
    [sales, "confirmed", 1],
    [warehouseUser, "packing", 2],
    [warehouseUser, "shipping", 3],
    [sales, "completed", 4],
  ]) {
    const r = await transition(a, result.order.id, status, v);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  return result;
}

const policy = {
  pickup: {
    name: "Test sender",
    phone: "0912345678",
    line1: "Test pickup",
    provinceId: 1,
    wardId: 1,
  },
  handlingDays: 2,
  returnDays: 30,
  terms: "Test only policy",
  serviceCode: "VCN",
};
let support;
before(async () => {
  support = await actor("support");
  await db.fulfillmentPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", testOnly: true, configuration: policy },
    update: { configuration: policy, testOnly: true },
  });
});
const ok = (r, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body.data;
};
async function packingOrder() {
  const f = await makeOrder();
  ok(await transition(owner, f.order.id, "confirmed", 1));
  ok(await transition(owner, f.order.id, "packing", 2));
  return f;
}
const shipmentBody = {
  expectedVersion: 3,
  mode: "manual",
  receiverProvinceId: 1,
  receiverWardId: 1,
  weight: 1000,
  length: 30,
  width: 20,
  height: 10,
  reason,
};
async function prepare(f, mode = "manual") {
  return ok(
    await call(
      owner,
      "/admin/orders/" + f.order.id + "/shipments",
      { ...shipmentBody, mode },
      "post",
      randomUUID(),
    ),
    201,
  );
}
async function shipAct(s, action, extra = {}) {
  return call(
    owner,
    "/admin/shipments/" + s.id + "/actions",
    {
      expectedVersion: s.version,
      action,
      reason,
      reference: "proof-" + randomUUID(),
      ...extra,
    },
    "post",
    randomUUID(),
  );
}
async function attached(f) {
  const s = await prepare(f);
  return ok(
    await shipAct(s, "attach", {
      trackingNumber: "VTP" + randomUUID().replaceAll("-", ""),
    }),
  );
}
async function caseAct(c, action, extra = {}, a = owner, key = randomUUID()) {
  return call(
    a,
    "/admin/service-cases/" + c.id + "/actions",
    { expectedVersion: c.version, action, reason, ...extra },
    "post",
    key,
  );
}
async function requestCase(f, kind = "return") {
  const o = await db.order.findUnique({
    where: { id: f.order.id },
    include: { items: true },
  });
  const r = await call(
    f.buyer,
    "/orders/" + o.id + "/service-cases",
    {
      kind,
      reason,
      evidence: ["Photo reference"],
      items: [{ orderItemId: o.items[0].id, quantity: 1 }],
    },
    "post",
    randomUUID(),
  );
  return ok(r, 201);
}
async function receiveCase(f, c) {
  c = ok(await caseAct(c, "approve", {}, support));
  const reservation = await db.reservation.findFirstOrThrow({
    where: { orderId: f.order.id },
  });
  c = ok(
    await caseAct(
      c,
      "receive",
      {
        reference: "RETURN-RECEIPT",
        receipts: [{ balanceId: reservation.balanceId, quantity: 1 }],
      },
      warehouseUser,
    ),
  );
  return { c, reservation };
}

test("fulfillment configuration and policy changes enforce permissions, versions and public data minimization", async () => {
  assert.equal(
    (await sales.get("/api/v1/admin/fulfillment-policy")).status,
    403,
  );
  const publicPolicy = ok(await customer.get("/api/v1/fulfillment-policy"));
  assert.equal(publicPolicy.pickup, undefined);
  const current = ok(await owner.get("/api/v1/admin/fulfillment-policy"));
  assert.equal(
    (
      await call(
        owner,
        "/admin/fulfillment-policy",
        {
          expectedVersion: current.version + 1,
          testOnly: true,
          configuration: policy,
          reason,
        },
        "put",
      )
    ).status,
    409,
  );
  ok(
    await call(
      owner,
      "/admin/fulfillment-policy",
      {
        expectedVersion: current.version,
        testOnly: true,
        configuration: policy,
        reason,
      },
      "put",
    ),
  );
  assert.equal(
    (
      await call(
        owner,
        "/admin/checkout-policy",
        { configuration: {}, testOnly: true, reason },
        "put",
      )
    ).status,
    422,
  );
});
test("shipment creation is keyed, unique per order; cancellation and dispatch cannot bypass the shipment", async () => {
  const f = await packingOrder(),
    key = randomUUID(),
    path = "/admin/orders/" + f.order.id + "/shipments";
  const s = ok(await call(owner, path, shipmentBody, "post", key), 201);
  assert.equal(
    ok(await call(owner, path, shipmentBody, "post", key), 201).id,
    s.id,
  );
  assert.equal(
    (await call(sales, path, shipmentBody, "post", randomUUID())).status,
    403,
  );
  assert.equal(
    (await transition(owner, f.order.id, "shipping", 4)).status,
    409,
  );
  assert.equal(
    (await transition(owner, f.order.id, "cancelled", 4)).status,
    409,
  );
  assert.equal(
    (
      await call(
        owner,
        path,
        { ...shipmentBody, expectedVersion: 4 },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  const cancelled = ok(await shipAct(s, "event", { status: "cancelled" }));
  assert.equal(cancelled.status, "cancelled");
  ok(await transition(owner, f.order.id, "cancelled", 4));
});
test("manual delivery failed, redelivery and completed synchronize order without double stock issue or auto COD", async () => {
  const f = await packingOrder();
  let s = await attached(f);
  assert.equal(
    (await shipAct(s, "event", { status: "delivered" })).status,
    409,
  );
  ok(await transition(owner, f.order.id, "shipping", 4));
  s = ok(await shipAct(s, "event", { status: "delivery_failed" }));
  assert.equal(
    (await db.order.findUnique({ where: { id: f.order.id } })).status,
    "delivery_failed",
  );
  s = ok(await shipAct(s, "event", { status: "in_transit" }));
  s = ok(await shipAct(s, "event", { status: "delivered" }));
  const o = await db.order.findUnique({ where: { id: f.order.id } });
  assert.equal(o.status, "completed");
  assert.equal(o.paymentStatus, "pending");
  assert.equal(
    await db.stockMovement.count({
      where: { orderId: o.id, operationKey: { startsWith: "dispatch:" } },
    }),
    1,
  );
  assert.equal(
    (await shipAct(s, "event", { status: "in_transit" })).status,
    409,
  );
  const after = ok(
    await f.buyer.get("/api/v1/orders/" + o.id + "/after-sales"),
  );
  assert.equal(after.shipments[0].requestSnapshot, undefined);
  assert.equal(after.shipments[0].status, "delivered");
});
test("Viettel Post timeout persists ambiguous intent and repeated submit never sends a second carrier request", async () => {
  const f = await packingOrder(),
    s = await prepare(f, "api"),
    actor = await db.user.findFirstOrThrow({
      where: { emailNormalized: "owner-" + suffix + "@example.test" },
    });
  let calls = 0;
  const input = { expectedVersion: s.version, action: "submit", reason };
  const cfg = {
    ...config,
    VTP_ENABLED: true,
    VTP_ENV: "sandbox",
    VTP_TOKEN: "test-token-never-real",
  };
  const result = await shipmentAction(
    db,
    cfg,
    actor,
    s.id,
    input,
    randomUUID(),
    async () => {
      calls++;
      throw Error("timeout");
    },
  );
  assert.equal(result.status, "unknown");
  await shipmentAction(db, cfg, actor, s.id, input, randomUUID(), async () => {
    calls++;
    throw Error("should not send");
  });
  assert.equal(calls, 1);
  assert.equal(
    (await transition(owner, f.order.id, "cancelled", 4)).status,
    409,
  );
  assert.equal(
    ok(
      await shipAct(result, "attach", {
        trackingNumber: "RECOVER" + randomUUID(),
      }),
    ).status,
    "accepted",
  );
});
test("Viettel Post successful request uses fixed origin, exact COD and reference; cancellation preserves order reservations", async () => {
  const f = await packingOrder(),
    s = await prepare(f, "api"),
    actor = await db.user.findFirstOrThrow({
      where: { emailNormalized: "owner-" + suffix + "@example.test" },
    }),
    cfg = {
      ...config,
      VTP_ENABLED: true,
      VTP_ENV: "sandbox",
      VTP_TOKEN: "test-token-never-real",
    };
  const response = await shipmentAction(
    db,
    cfg,
    actor,
    s.id,
    { expectedVersion: s.version, action: "submit", reason },
    randomUUID(),
    async (url, init) => {
      assert.equal(
        url,
        "https://partnerdev.viettelpost.vn/v2/order/createOrder",
      );
      const b = JSON.parse(init.body);
      assert.equal(b.MONEY_COLLECTION, 230000);
      assert.equal(b.CHECK_UNIQUE, true);
      assert.equal(b.ORDER_NUMBER, s.reference);
      return new Response(
        JSON.stringify({
          status: 200,
          error: false,
          data: { ORDER_NUMBER: "API" + randomUUID(), MONEY_TOTAL: 35000 },
        }),
        { status: 200 },
      );
    },
  );
  assert.equal(response.status, "accepted");
  assert.equal(response.carrierFee, 35000n);
  const cancelled = await shipmentAction(
    db,
    cfg,
    actor,
    s.id,
    { expectedVersion: response.version, action: "cancel", reason },
    randomUUID(),
    async (url, init) => {
      assert.match(url, /UpdateOrder$/);
      assert.equal(JSON.parse(init.body).TYPE, 4);
      return new Response(
        JSON.stringify({ status: 200, error: false, data: {} }),
      );
    },
  );
  assert.equal(cancelled.status, "cancelled");
  assert.equal(
    (await db.reservation.findFirst({ where: { orderId: f.order.id } })).status,
    "active",
  );
});
function vtpTime(date) {
  const d = new Date(+date + 7 * 3600000),
    p = (n) => String(n).padStart(2, "0");
  return (
    p(d.getUTCDate()) +
    "/" +
    p(d.getUTCMonth() + 1) +
    "/" +
    d.getUTCFullYear() +
    " " +
    p(d.getUTCHours()) +
    ":" +
    p(d.getUTCMinutes()) +
    ":" +
    p(d.getUTCSeconds())
  );
}
test("authenticated webhook inbox deduplicates, ignores old/terminal updates and never treats reported COD as received cash", async () => {
  const f = await packingOrder(),
    s = await attached(f);
  ok(await transition(owner, f.order.id, "shipping", 4));
  const data = {
    ORDER_NUMBER: s.trackingNumber,
    ORDER_STATUS: 501,
    ORDER_STATUSDATE: vtpTime(new Date(Date.now() + 2000)),
    MONEY_COLLECTION: 230000,
  };
  assert.equal(
    (
      await request(app)
        .post("/api/v1/webhooks/viettelpost")
        .send({ TOKEN: "wrong", DATA: data })
    ).status,
    401,
  );
  const body = { TOKEN: config.VTP_WEBHOOK_SECRET, DATA: data };
  assert.equal(
    (await request(app).post("/api/v1/webhooks/viettelpost").send(body)).status,
    200,
  );
  assert.equal(
    (await request(app).post("/api/v1/webhooks/viettelpost").send(body)).status,
    200,
  );
  assert.equal(
    await db.carrierWebhook.count({
      where: { payload: { path: ["ORDER_NUMBER"], equals: s.trackingNumber } },
    }),
    1,
  );
  await processCarrierWebhooks(db);
  assert.equal(
    (await db.order.findUnique({ where: { id: f.order.id } })).status,
    "completed",
  );
  assert.equal(await db.cashEvent.count({ where: { orderId: f.order.id } }), 0);
  await request(app)
    .post("/api/v1/webhooks/viettelpost")
    .send({
      TOKEN: config.VTP_WEBHOOK_SECRET,
      DATA: {
        ...data,
        ORDER_STATUS: 506,
        ORDER_STATUSDATE: vtpTime(new Date(Date.now() + 3000)),
      },
    });
  await processCarrierWebhooks(db);
  assert.equal(
    (await db.order.findUnique({ where: { id: f.order.id } })).status,
    "completed",
  );
  const stored = await db.carrierWebhook.findFirst({
    where: { payload: { path: ["ORDER_NUMBER"], equals: s.trackingNumber } },
  });
  assert.equal(stored.payload.TOKEN, undefined);
});
test("guest after-sales access requires ownership proof; request retries are keyed and duplicate cases rejected", async () => {
  const f = await completedOrder();
  const path = "/orders/" + f.order.id + "/after-sales";
  assert.equal((await customer.get("/api/v1" + path)).status, 404);
  const o = await db.order.findUnique({
      where: { id: f.order.id },
      include: { items: true },
    }),
    body = {
      kind: "return",
      reason,
      evidence: [],
      items: [{ orderItemId: o.items[0].id, quantity: 1 }],
    },
    key = randomUUID(),
    route = "/orders/" + o.id + "/service-cases";
  const c = ok(await call(f.buyer, route, body, "post", key), 201);
  assert.equal(ok(await call(f.buyer, route, body, "post", key), 201).id, c.id);
  assert.equal(
    (await call(f.buyer, route, body, "post", randomUUID())).status,
    409,
  );
  assert.equal(
    (await call(customer, route, body, "post", randomUUID())).status,
    404,
  );
});
test("return receipt stays quarantined; inspection alone restocks once with immutable movement and no financial side effect", async () => {
  const f = await completedOrder();
  let c = await requestCase(f);
  let { c: received, reservation } = await receiveCase(f, c);
  c = received;
  const before = await db.inventoryBalance.findUnique({
    where: { id: reservation.balanceId },
  });
  assert.equal(before.onHand, 8);
  assert.equal(
    (
      await caseAct(
        c,
        "approve_refund",
        { amount: 100000, reference: "approval" },
        support,
      )
    ).status,
    403,
  );
  const key = randomUUID(),
    input = {
      reference: "inspection",
      receipts: [
        {
          balanceId: reservation.balanceId,
          quantity: 1,
          disposition: "saleable",
        },
      ],
    };
  const inspected = ok(await caseAct(c, "inspect", input, warehouseUser, key));
  ok(await caseAct(c, "inspect", input, warehouseUser, key));
  assert.equal(
    (
      await db.inventoryBalance.findUnique({
        where: { id: reservation.balanceId },
      })
    ).onHand,
    9,
  );
  assert.equal(
    await db.stockMovement.count({
      where: {
        operationKey: { startsWith: "case-restock:" },
        orderId: f.order.id,
      },
    }),
    1,
  );
  assert.equal(
    (await caseAct(inspected, "inspect", input, warehouseUser)).status,
    409,
  );
});
test("approved return refund is linked to collection, bounded by goods value and cannot close before evidence of payout", async () => {
  const f = await completedOrder();
  const order = await db.order.findUnique({ where: { id: f.order.id } });
  ok(
    await call(
      owner,
      "/admin/orders/" + order.id + "/cash-events",
      {
        expectedVersion: order.version,
        kind: "cod_collection",
        amount: 230000,
        reference: "COD-" + randomUUID(),
        reason,
        occurredAt: new Date().toISOString(),
      },
      "post",
      randomUUID(),
    ),
  );
  let c = await requestCase(f);
  const received = await receiveCase(f, c);
  c = ok(
    await caseAct(
      received.c,
      "inspect",
      {
        receipts: [
          {
            balanceId: received.reservation.balanceId,
            quantity: 1,
            disposition: "damaged",
          },
        ],
      },
      warehouseUser,
    ),
  );
  c = ok(
    await caseAct(
      c,
      "resolve",
      { resolution: "refund", reference: "inspection-proof" },
      support,
    ),
  );
  assert.equal(
    (
      await caseAct(c, "approve_refund", {
        amount: 100001,
        reference: "approval",
      })
    ).status,
    409,
  );
  c = ok(
    await caseAct(c, "approve_refund", {
      amount: 100000,
      reference: "approval",
    }),
  );
  assert.equal(
    (await caseAct(c, "close", { reference: "handover" }, support)).status,
    409,
  );
  const latest = await db.order.findUnique({ where: { id: order.id } }),
    body = {
      expectedVersion: latest.version,
      kind: "refund",
      serviceCaseId: c.id,
      amount: 100000,
      reference: "REFUND-" + randomUUID(),
      reason,
      occurredAt: new Date().toISOString(),
    },
    key = randomUUID();
  ok(
    await call(
      owner,
      "/admin/orders/" + order.id + "/cash-events",
      body,
      "post",
      key,
    ),
  );
  ok(
    await call(
      owner,
      "/admin/orders/" + order.id + "/cash-events",
      body,
      "post",
      key,
    ),
  );
  c = await db.serviceCase.findUnique({ where: { id: c.id } });
  assert.equal(c.status, "refunded");
  assert.equal(await db.cashEvent.count({ where: { serviceCaseId: c.id } }), 1);
  c = ok(await caseAct(c, "close", { reference: "final-handover" }, support));
  assert.equal(c.status, "closed");
  const item = await db.orderItem.findFirstOrThrow({
    where: { orderId: order.id },
  });
  const warranty = await call(
    f.buyer,
    "/orders/" + order.id + "/service-cases",
    {
      kind: "warranty",
      reason,
      evidence: [],
      items: [{ orderItemId: item.id, quantity: 2 }],
    },
    "post",
    randomUUID(),
  );
  assert.equal(warranty.status, 409);
  assert.equal(warranty.body.error.code, "WARRANTY_NOT_OWNED");
});
test("warranty snapshots and serial ownership enforce eligibility; repairs never replenish saleable stock", async () => {
  const f = await packingOrder();
  await db.orderItem.updateMany({
    where: { orderId: f.order.id },
    data: { warrantyMonthsSnapshot: 12 },
  });
  ok(
    await call(
      owner,
      "/admin/orders/" + f.order.id + "/serials",
      {
        expectedVersion: 3,
        skuId: f.sku.id,
        serial: "SERIAL-" + randomUUID(),
        warrantyMonths: 24,
        reason,
      },
      "post",
      randomUUID(),
    ),
    201,
  );
  ok(await transition(owner, f.order.id, "shipping", 4));
  ok(await transition(owner, f.order.id, "completed", 5));
  let c = await requestCase(f, "warranty"),
    rec = await receiveCase(f, c);
  c = ok(
    await caseAct(
      rec.c,
      "inspect",
      {
        receipts: [
          {
            balanceId: rec.reservation.balanceId,
            quantity: 1,
            disposition: "customer",
          },
        ],
      },
      warehouseUser,
    ),
  );
  c = ok(await caseAct(c, "repair", {}, support));
  c = ok(await caseAct(c, "repair", { reference: "repair-2" }, support));
  c = ok(
    await caseAct(
      c,
      "resolve",
      { resolution: "repaired", reference: "repair-proof" },
      support,
    ),
  );
  c = ok(
    await caseAct(c, "close", { reference: "customer-handover" }, support),
  );
  assert.equal(c.status, "closed");
  assert.equal(
    (
      await db.inventoryBalance.findUnique({
        where: { id: rec.reservation.balanceId },
      })
    ).onHand,
    8,
  );
  assert.equal(c.kind, "warranty");
});
test("carrier return requires a receiving case and inspection; marking returned does not restock", async () => {
  const f = await packingOrder();
  let s = await attached(f);
  ok(await transition(owner, f.order.id, "shipping", 4));
  s = ok(await shipAct(s, "event", { status: "returning" }));
  s = ok(await shipAct(s, "event", { status: "returned" }));
  const reservation = await db.reservation.findFirstOrThrow({
      where: { orderId: f.order.id },
    }),
    b = await db.inventoryBalance.findUnique({
      where: { id: reservation.balanceId },
    });
  assert.equal(b.onHand, 8);
  const o = await db.order.findUnique({ where: { id: f.order.id } });
  let c = ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/delivery-return",
      { expectedVersion: o.version, reason },
      "post",
      randomUUID(),
    ),
    201,
  );
  c = ok(
    await caseAct(
      c,
      "receive",
      {
        reference: "carrier-return-proof",
        receipts: [{ balanceId: reservation.balanceId, quantity: 2 }],
      },
      warehouseUser,
    ),
  );
  assert.equal(
    (
      await db.inventoryBalance.findUnique({
        where: { id: reservation.balanceId },
      })
    ).onHand,
    8,
  );
  c = ok(
    await caseAct(
      c,
      "inspect",
      {
        receipts: [
          {
            balanceId: reservation.balanceId,
            quantity: 2,
            disposition: "saleable",
          },
        ],
      },
      warehouseUser,
    ),
  );
  assert.equal(
    (
      await db.inventoryBalance.findUnique({
        where: { id: reservation.balanceId },
      })
    ).onHand,
    10,
  );
  assert.equal(await db.cashEvent.count({ where: { orderId: o.id } }), 0);
});
test("replacement issues the same SKU once and requires warehouse permission in addition to support permission", async () => {
  const f = await completedOrder();
  let c = await requestCase(f),
    rec = await receiveCase(f, c);
  c = ok(
    await caseAct(
      rec.c,
      "inspect",
      {
        receipts: [
          {
            balanceId: rec.reservation.balanceId,
            quantity: 1,
            disposition: "damaged",
          },
        ],
      },
      warehouseUser,
    ),
  );
  const input = { resolution: "replaced", reference: "replacement-proof" };
  assert.equal((await caseAct(c, "resolve", input, support)).status, 403);
  const key = randomUUID();
  const next = ok(await caseAct(c, "resolve", input, owner, key));
  ok(await caseAct(c, "resolve", input, owner, key));
  assert.equal(next.resolution, "replaced");
  assert.equal(
    (
      await db.inventoryBalance.findUnique({
        where: { id: rec.reservation.balanceId },
      })
    ).onHand,
    7,
  );
  assert.equal(
    await db.stockMovement.count({
      where: {
        orderId: f.order.id,
        operationKey: { startsWith: "case-replace:" },
      },
    }),
    1,
  );
});
test("expired return window and absent warranty entitlement reject requests without opening cases", async () => {
  const f = await completedOrder();
  await db.order.update({
    where: { id: f.order.id },
    data: { completedAt: new Date(Date.now() - 40 * 86400000) },
  });
  const o = await db.order.findUnique({
      where: { id: f.order.id },
      include: { items: true },
    }),
    path = "/orders/" + o.id + "/service-cases",
    body = {
      reason,
      evidence: [],
      items: [{ orderItemId: o.items[0].id, quantity: 1 }],
    };
  assert.equal(
    (
      await call(
        f.buyer,
        path,
        { ...body, kind: "return" },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await call(
        f.buyer,
        path,
        { ...body, kind: "warranty" },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  assert.equal(await db.serviceCase.count({ where: { orderId: o.id } }), 0);
});
test("COD reconciliation records gross, carrier deduction and net remittance separately and refuses mismatches", async () => {
  const f = await packingOrder();
  let s = await attached(f);
  ok(await transition(owner, f.order.id, "shipping", 4));
  s = ok(await shipAct(s, "event", { status: "delivered" }));
  const o = await db.order.findUnique({ where: { id: f.order.id } }),
    body = {
      expectedVersion: o.version,
      kind: "cod_collection",
      amount: 230000,
      reference: "SETTLE-" + randomUUID(),
      reason,
      occurredAt: new Date().toISOString(),
      remittance: { shipmentId: s.id, carrierFee: 30000, netRemitted: 190000 },
    };
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + o.id + "/cash-events",
        body,
        "post",
        randomUUID(),
      )
    ).status,
    422,
  );
  body.remittance.netRemitted = 200000;
  const key = randomUUID();
  ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/cash-events",
      body,
      "post",
      key,
    ),
  );
  ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/cash-events",
      body,
      "post",
      key,
    ),
  );
  const event = await db.cashEvent.findFirstOrThrow({
    where: { orderId: o.id },
  });
  assert.equal(event.amount, 230000n);
  assert.equal(event.remittance.netRemitted, 200000);
  assert.equal(event.remittance.carrierFee, 30000);
  const report = ok(
    await owner.get(
      "/api/v1/admin/reports/summary?from=" +
        encodeURIComponent(new Date(Date.now() - 3600000).toISOString()) +
        "&to=" +
        encodeURIComponent(new Date(Date.now() + 3600000).toISOString()),
    ),
  );
  assert.ok(report.carrierRemittances.netRemitted >= 200000);
  assert.ok(report.carrierRemittances.carrierFees >= 30000);
});
test("a purchase retains its after-sales policy when the store changes the return window", async () => {
  const f = await completedOrder();
  const order = await db.order.findUnique({ where: { id: f.order.id } });
  assert.equal(order.afterSalesPolicy.returnDays, 30);
  await db.fulfillmentPolicy.update({
    where: { code: "current" },
    data: { configuration: { ...policy, returnDays: 0 } },
  });
  try {
    assert.equal((await requestCase(f)).kind, "return");
  } finally {
    await db.fulfillmentPolicy.update({
      where: { code: "current" },
      data: { configuration: policy },
    });
  }
});
