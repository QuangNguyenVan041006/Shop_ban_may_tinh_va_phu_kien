import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import request from "supertest";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { bootstrapRoles } from "../database/bootstrap.js";
import { hashPassword } from "../services/password-service.js";
import {
  sealPaymentSecrets,
  paymentRuntime,
} from "../services/payment-settings-service.js";
import {
  processPendingTransfers,
  ingestBankTransfer,
  processBankTransfer,
  reconcilePayment,
} from "../services/payment-service.js";
import { normalizeWebhook } from "../services/sepay-service.js";
import { expirePendingOrders } from "../services/checkout-service.js";
import sharp from "sharp";
const config = { ...getConfig(), NODE_ENV: "test", LOG_LEVEL: "silent" },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) }),
  suffix = randomBytes(5).toString("hex"),
  reason = "Payment integration evidence";
const apiToken = "test-sepay-token-never-real-credentials",
  webhookSecret = "test-sepay-webhook-secret-at-least-32-characters",
  settings = {
    enabled: true,
    environment: "sandbox",
    bankCode: "ACB",
    bankGateway: "ACB",
    accountNumber: "00012345678",
    accountHolder: "TEST SHOP ONLY",
    memoPrefix: "PC",
    onlineHoldSeconds: 900,
    webhookAuth: "hmac",
  };
let owner,
  admin,
  sales,
  buyer,
  other,
  warehouse,
  category,
  brand,
  serial = 0;
async function agent(role) {
  const user = await db.user.create({
    data: {
      emailNormalized: role + suffix + "@example.test",
      name: role,
      passwordHash: await hashPassword("abc123"),
    },
  });
  if (!role.startsWith("buyer")) {
    const r = await db.role.findUniqueOrThrow({ where: { code: role } });
    await db.userRole.create({ data: { userId: user.id, roleId: r.id } });
  }
  const a = request.agent(app);
  a.user = user;
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  const r = await call(a, "/auth/login", {
    email: user.emailNormalized,
    password: "abc123",
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  return a;
}
async function call(a, path, body, method = "post", key) {
  let r = a[method]("/api/v1" + path).set("X-CSRF-Token", a.csrf);
  if (key) r = r.set("Idempotency-Key", key);
  return r.send(body);
}
const ok = (r, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body.data;
};
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.$connect();
  await db.$transaction(bootstrapRoles);
  await db.rateLimitBucket.deleteMany();
  owner = await agent("owner");
  admin = await agent("admin");
  sales = await agent("sales");
  buyer = await agent("buyer1");
  other = await agent("buyer2");
  category = await db.category.create({
    data: { name: "Payment " + suffix, slug: "payment-" + suffix },
  });
  brand = await db.brand.create({
    data: { name: "Payment " + suffix, slug: "payment-" + suffix },
  });
  warehouse = await db.warehouse.create({
    data: {
      code: "PAY-" + suffix,
      name: "Payment test warehouse",
      address: { line1: "Test" },
      active: true,
    },
  });
});
beforeEach(async () => {
  await db.rateLimitBucket.deleteMany();
  const policy = {
    version: "payment-test",
    currency: "VND",
    taxMode: "included",
    quoteTtlSeconds: 300,
    codHoldSeconds: 900,
    codMaxAmount: 50000000,
    assemblyFee: 0,
    shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
  };
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", testOnly: true, configuration: policy },
    update: { testOnly: true, configuration: policy },
  });
  await db.paymentSettings.upsert({
    where: { code: "current" },
    create: {
      code: "current",
      configuration: settings,
      encryptedSecrets: sealPaymentSecrets(config, { apiToken, webhookSecret }),
      updatedBy: owner.user.id,
    },
    update: {
      configuration: settings,
      encryptedSecrets: sealPaymentSecrets(config, { apiToken, webhookSecret }),
      version: { increment: 1 },
    },
  });
});
after(async () => {
  await db.product.updateMany({
    where: { brandId: brand.id },
    data: { status: "archived" },
  });
  await db.category.update({
    where: { id: category.id },
    data: { active: false },
  });
  await db.paymentSettings.update({
    where: { code: "current" },
    data: { configuration: { ...settings, enabled: false } },
  });
  await db.$disconnect();
});
async function sku() {
  const n = ++serial,
    p = await db.product.create({
      data: {
        name: "Payment product " + n,
        slug: "payment-" + suffix + "-" + n,
        status: "active",
        brandId: brand.id,
        categoryId: category.id,
        skus: {
          create: {
            code: "PAY-" + suffix + "-" + n,
            name: "Default",
            price: 100000n,
            warrantyMonths: 12,
            active: true,
          },
        },
      },
      include: { skus: true },
    });
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: p.skus[0].id, onHand: 10 },
  });
  return p.skus[0];
}
async function quote(
  a = buyer,
  { couponCode, method = "bank_qr", item = null } = {},
) {
  item ||= await sku();
  let cart = ok(await a.get("/api/v1/cart"));
  if (cart.items.length) {
    cart = ok(
      await call(a, "/cart", { expectedVersion: cart.version }, "delete"),
    );
  }
  cart = ok(
    await call(a, "/cart/items", {
      skuId: item.id,
      quantity: 1,
      expectedVersion: cart.version,
    }),
  );
  const contact = {
      name: "Test buyer",
      phone: "0912345678",
      email: a.user?.emailNormalized || "guest@example.test",
    },
    body = {
      cartVersion: cart.version,
      recipient: contact,
      address: {
        line1: "Test address",
        wardName: "Test ward",
        provinceName: "Hà Nội",
        countryCode: "VN",
      },
      shippingMethod: "standard",
      paymentMethod: method,
      ...(couponCode ? { couponCode } : {}),
    };
  const r = await call(a, "/checkout/quote", body);
  return { r, contact, item, method };
}
async function place(a, f, key = randomUUID()) {
  return call(
    a,
    "/orders",
    {
      quoteId: f.q.id,
      policyVersion: f.q.policyVersion,
      paymentMethod: f.method,
      contact: f.contact,
      note: "",
    },
    "post",
    key,
  );
}
async function order(a = buyer, opts = {}) {
  const f = await quote(a, opts);
  f.q = ok(f.r, 201);
  const o = ok(await place(a, f), 201),
    p = await db.payment.findUnique({ where: { orderId: o.id } });
  return { ...f, o, p, a };
}
const bankTime = (d) =>
  new Date(+new Date(d) + 7 * 3600000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
function transfer(f, extra = {}) {
  return {
    id: randomUUID(),
    gateway: "ACB",
    transactionDate: bankTime(new Date()),
    accountNumber: settings.accountNumber,
    content: "Chuyen tien " + f.p.reference,
    transferType: "in",
    transferAmount: Number(f.p.amount),
    referenceCode: "FT" + randomBytes(10).toString("hex"),
    ...extra,
  };
}
async function webhook(
  body,
  {
    secret = webhookSecret,
    timestamp = String(Math.floor(Date.now() / 1000)),
    signature = null,
  } = {},
) {
  const raw = JSON.stringify(body),
    sig =
      signature ||
      "sha256=" +
        createHmac("sha256", secret)
          .update(timestamp + ".")
          .update(raw)
          .digest("hex");
  return request(app)
    .post("/api/v1/payment-webhooks/sepay")
    .set("Content-Type", "application/json")
    .set("X-SePay-Timestamp", timestamp)
    .set("X-SePay-Signature", sig)
    .send(raw);
}
async function receive(f, extra = {}) {
  const body = transfer(f, extra),
    r = await webhook(body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await processPendingTransfers(db, config);
  return {
    body,
    row: await db.bankTransfer.findUnique({
      where: {
        environment_providerId: {
          environment: "sandbox",
          providerId: String(body.id),
        },
      },
    }),
  };
}
async function promotion(overrides = {}) {
  const input = {
    expectedVersion: 0,
    code: "PAY" + randomBytes(5).toString("hex").toUpperCase(),
    name: "Payment promotion",
    active: true,
    kind: "fixed",
    value: 10000,
    minimumSubtotal: 50000,
    maximumDiscount: 10000,
    maxUses: 10,
    perUserLimit: 1,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 86400000).toISOString(),
    skuIds: [],
    categoryIds: [],
    reason,
    ...overrides,
  };
  return ok(await call(owner, "/admin/promotions", input), 201);
}

test("owner payment settings are write-only encrypted secrets, versioned and unavailable to admin/sales/customers", async () => {
  for (const a of [admin, sales, buyer])
    assert.equal((await a.get("/api/v1/admin/payment-settings")).status, 403);
  const old = ok(await owner.get("/api/v1/admin/payment-settings"));
  assert.equal(old.hasApiToken, true);
  assert.equal(JSON.stringify(old).includes(apiToken), false);
  const body = { ...settings, expectedVersion: old.version, reason };
  const saved = ok(await call(owner, "/admin/payment-settings", body, "put"));
  assert.equal(saved.hasWebhookSecret, true);
  assert.equal(
    (await call(owner, "/admin/payment-settings", body, "put")).status,
    409,
  );
  const stored = await db.paymentSettings.findUnique({
    where: { code: "current" },
  });
  assert.equal(stored.encryptedSecrets.includes(apiToken), false);
  assert.equal((await paymentRuntime(db, config)).SEPAY_API_TOKEN, apiToken);
  const audit = await db.auditLog.findFirst({
    where: { action: "payment.settings-save", actorId: owner.user.id },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(JSON.stringify(audit.metadata).includes(webhookSecret), false);
  assert.equal(
    (
      await owner
        .put("/api/v1/admin/payment-settings")
        .send({ ...body, expectedVersion: saved.version })
    ).status,
    403,
  );
});
test("QR is derived from immutable order values and requires the customer's ownership proof", async () => {
  const f = await order();
  assert.equal(f.o.paymentMethod, "bank_qr");
  const q = ok(await call(buyer, "/orders/" + f.o.id + "/payment-link", {}));
  assert.equal(q.amount, 130000);
  assert.equal(new URL(q.qrImageUrl).searchParams.get("des"), f.p.reference);
  assert.equal(q.accountNumber, settings.accountNumber);
  assert.equal(
    (await call(other, "/orders/" + f.o.id + "/payment-link", {})).status,
    404,
  );
  assert.equal(
    (await other.get("/api/v1/orders/" + f.o.id + "/payment")).status,
    404,
  );
  assert.equal(
    (await call(buyer, "/orders/" + f.o.id + "/payment-link", { amount: 1 }))
      .status,
    422,
  );
  const view = ok(await buyer.get("/api/v1/orders/" + f.o.id + "/payment"));
  assert.equal(JSON.stringify(view).includes(apiToken), false);
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + f.o.id + "/transitions",
        { expectedVersion: f.o.version, status: "confirmed", reason },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
});
test("authenticated bank webhook deduplicates deliveries and confirms exact payment once without consuming stock twice", async () => {
  const f = await order(),
    body = transfer(f);
  assert.equal((await webhook(body, { secret: "wrong-secret" })).status, 401);
  assert.equal(
    (
      await webhook(body, {
        timestamp: String(Math.floor(Date.now() / 1000) - 301),
      })
    ).status,
    401,
  );
  assert.equal((await webhook(body)).status, 201);
  assert.equal((await webhook(body)).status, 201);
  await processPendingTransfers(db, config);
  assert.equal(
    await db.bankTransfer.count({
      where: { environment: "sandbox", providerId: body.id },
    }),
    1,
  );
  const o = await db.order.findUnique({ where: { id: f.o.id } });
  assert.equal(o.status, "confirmed");
  assert.equal(o.paymentStatus, "paid");
  assert.equal(o.expiresAt, null);
  assert.equal(
    await db.cashEvent.count({
      where: { paymentId: f.p.id, kind: "online_collection" },
    }),
    1,
  );
  const balance = await db.inventoryBalance.findUnique({
    where: {
      warehouseId_skuId: { warehouseId: warehouse.id, skuId: f.item.id },
    },
  });
  assert.equal(balance.onHand, 10);
  assert.equal(balance.reserved, 1);
  assert.equal(
    (await webhook({ ...body, transferAmount: body.transferAmount + 1 }))
      .status,
    409,
  );
});
test("wrong amount, wrong bank/account, outgoing and ambiguous memo never auto-confirm an order", async () => {
  const f = await order(),
    g = await order(other);
  for (const extra of [
    { transferAmount: 129999 },
    { transferAmount: 130001 },
    { accountNumber: "999999999" },
    { gateway: "OtherBank" },
    { transferType: "out" },
    { content: f.p.reference + "X" },
    { content: f.p.reference + " " + g.p.reference },
  ])
    await receive(f, extra);
  assert.equal(
    (await db.order.findUnique({ where: { id: f.o.id } })).paymentStatus,
    "pending",
  );
  assert.equal(await db.cashEvent.count({ where: { paymentId: f.p.id } }), 0);
  const states = await db.bankTransfer.findMany({
    where: { content: { contains: f.p.reference } },
  });
  assert.ok(states.some((t) => t.status === "amount_mismatch"));
  assert.ok(states.some((t) => t.status === "unmatched"));
});
test("payment arriving after expiry records captured money for review and never reclaims released inventory", async () => {
  const f = await order();
  await db.order.update({
    where: { id: f.o.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expirePendingOrders(db);
  await db.paymentSettings.update({
    where: { code: "current" },
    data: { configuration: { ...settings, accountNumber: "999000123456" } },
  });
  await receive(f);
  const o = await db.order.findUnique({ where: { id: f.o.id } });
  assert.equal(o.status, "expired");
  assert.equal(o.paymentStatus, "review_required");
  assert.equal(
    (await db.reservation.findFirst({ where: { orderId: o.id } })).status,
    "released",
  );
  assert.equal(
    (
      await db.inventoryBalance.findUnique({
        where: {
          warehouseId_skuId: { warehouseId: warehouse.id, skuId: f.item.id },
        },
      })
    ).reserved,
    0,
  );
  assert.equal(await db.cashEvent.count({ where: { paymentId: f.p.id } }), 1);
});
test("two simultaneous transfers produce one collection and expose the extra credit for reconciliation", async () => {
  const f = await order(),
    runtime = await paymentRuntime(db, config),
    a = await ingestBankTransfer(db, runtime, normalizeWebhook(transfer(f))),
    b = await ingestBankTransfer(db, runtime, normalizeWebhook(transfer(f)));
  await Promise.all([
    processBankTransfer(db, config, a.id),
    processBankTransfer(db, config, b.id),
  ]);
  assert.equal(await db.cashEvent.count({ where: { paymentId: f.p.id } }), 1);
  assert.equal(
    await db.bankTransfer.count({
      where: { paymentId: f.p.id, status: "duplicate_credit" },
    }),
    1,
  );
});
test("turning off new QR orders does not discard a valid receipt for an already-created order", async () => {
  const f = await order();
  const old = ok(await owner.get("/api/v1/admin/payment-settings"));
  ok(
    await call(
      owner,
      "/admin/payment-settings",
      { ...settings, enabled: false, expectedVersion: old.version, reason },
      "put",
    ),
  );
  assert.equal(ok(await buyer.get("/api/v1/payment-methods")).bank_qr, false);
  await receive(f);
  assert.equal(
    (await db.order.findUnique({ where: { id: f.o.id } })).paymentStatus,
    "paid",
  );
});
test("API reconciliation verifies transfers locally, uses sandbox token and deduplicates webhook/API copies by bank reference", async () => {
  const f = await order(),
    body = transfer(f),
    raw = {
      id: randomUUID(),
      bank_brand_name: body.gateway,
      transaction_date: body.transactionDate,
      account_number: body.accountNumber,
      transaction_content: body.content,
      transfer_type: "in",
      amount_in: body.transferAmount,
      amount_out: 0,
      reference_number: body.referenceCode,
    };
  await reconcilePayment(db, config, f.p.id, owner.user, async (url, init) => {
    assert.equal(new URL(url).origin, "https://userapi-sandbox.sepay.vn");
    assert.equal(init.headers.Authorization, "Bearer " + apiToken);
    return new Response(
      JSON.stringify({
        status: "success",
        data: [raw],
        meta: { pagination: { has_more: false } },
      }),
    );
  });
  await receive(f, body);
  assert.equal(await db.cashEvent.count({ where: { paymentId: f.p.id } }), 1);
  assert.equal(
    (await db.bankTransfer.findFirst({ where: { providerId: body.id } }))
      .status,
    "duplicate",
  );
});
test("promotions require login and the server snapshots discounts into order lines and totals", async () => {
  const p = await promotion(),
    guest = request.agent(app);
  guest.csrf = (await guest.get("/api/v1/auth/csrf")).body.data.csrfToken;
  const denied = await quote(guest, { couponCode: p.code, method: "cod" });
  assert.equal(denied.r.status, 422);
  assert.equal(denied.r.body.error.code, "COUPON_LOGIN_REQUIRED");
  const f = await order(buyer, {
    couponCode: p.code.toLowerCase(),
    method: "cod",
  });
  assert.equal(f.o.totals.discountTotal, 10000);
  assert.equal(f.o.totals.grandTotal, 120000);
  const saved = await db.order.findUnique({
    where: { id: f.o.id },
    include: { items: true, promotionUse: true },
  });
  assert.equal(saved.discountTotal, 10000n);
  assert.equal(saved.items[0].lineTotal, 90000n);
  assert.equal(saved.items[0].discountTotal, 10000n);
  assert.equal(saved.promotionUse.snapshot.code, p.code);
});
test("global promotion cap is atomic across customers; cancellation before capture releases its use once", async () => {
  const p = await promotion({ maxUses: 1 }),
    a = await quote(buyer, { couponCode: p.code, method: "cod" }),
    b = await quote(other, { couponCode: p.code, method: "cod" });
  a.q = ok(a.r, 201);
  b.q = ok(b.r, 201);
  const results = await Promise.all([place(buyer, a), place(other, b)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const index = results[0].status === 201 ? 0 : 1,
    winner = results[index].body.data,
    agentWinner = index ? other : buyer;
  ok(
    await call(agentWinner, "/orders/" + winner.id + "/cancel", {
      expectedVersion: winner.version,
      reason,
    }),
  );
  assert.equal(
    await db.promotionUse.count({
      where: { promotionId: p.id, releasedAt: null },
    }),
    0,
  );
  const loser = index ? buyer : other,
    f = index ? a : b;
  ok(await place(loser, f), 201);
  assert.equal(
    await db.promotionUse.count({
      where: { promotionId: p.id, releasedAt: null },
    }),
    1,
  );
});
test("promotion conditions enforce scope, expiry and net line values with strict administrative permissions", async () => {
  assert.equal((await sales.get("/api/v1/admin/promotions")).status, 403);
  const eligible = await sku(),
    p = await promotion({
      kind: "percent",
      value: 25,
      maximumDiscount: 50000,
      skuIds: [eligible.id],
    });
  const f = await order(buyer, {
    couponCode: p.code,
    method: "cod",
    item: eligible,
  });
  assert.equal(f.o.totals.discountTotal, 25000);
  assert.equal(
    (await quote(other, { couponCode: p.code, method: "cod" })).r.status,
    422,
  );
  await db.promotion.update({
    where: { id: p.id },
    data: {
      endsAt: new Date(Date.now() - 1000),
      startsAt: new Date(Date.now() - 60000),
    },
  });
  assert.equal(
    (await quote(other, { couponCode: p.code, method: "cod", item: eligible }))
      .r.status,
    422,
  );
});
test("paid QR cancellation preserves captured money and refund needs approval plus an unused matching debit", async () => {
  const f = await order();
  await receive(f);
  let o = await db.order.findUnique({ where: { id: f.o.id } });
  ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/transitions",
      { expectedVersion: o.version, status: "cancelled", reason },
      "post",
      randomUUID(),
    ),
  );
  o = await db.order.findUnique({ where: { id: o.id } });
  assert.equal(o.paymentStatus, "paid");
  const p = await db.payment.findUnique({ where: { id: f.p.id } }),
    refund = ok(
      await call(
        owner,
        "/admin/payments/" + p.id + "/refunds",
        { expectedVersion: p.version, amount: 130000, reason },
        "post",
        randomUUID(),
      ),
      201,
    );
  assert.equal(
    (
      await call(
        owner,
        "/admin/payment-refunds/" + refund.id + "/actions",
        {
          expectedVersion: refund.version,
          action: "confirm_success",
          reason,
          evidence: "proof",
        },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  const approved = ok(
    await call(
      owner,
      "/admin/payment-refunds/" + refund.id + "/actions",
      {
        expectedVersion: refund.version,
        action: "approve",
        reason,
        evidence: "approved-proof",
      },
      "post",
      randomUUID(),
    ),
  );
  const debit = await receive(f, {
      transferType: "out",
      referenceCode: "REFUND" + randomBytes(5).toString("hex"),
    }),
    body = {
      expectedVersion: approved.version,
      action: "confirm_success",
      reason,
      evidence: "bank-debit-proof",
      bankTransferId: debit.row.id,
    },
    key = randomUUID();
  ok(
    await call(
      owner,
      "/admin/payment-refunds/" + refund.id + "/actions",
      body,
      "post",
      key,
    ),
  );
  ok(
    await call(
      owner,
      "/admin/payment-refunds/" + refund.id + "/actions",
      body,
      "post",
      key,
    ),
  );
  assert.equal(
    (await db.order.findUnique({ where: { id: f.o.id } })).paymentStatus,
    "refunded",
  );
  assert.equal(
    await db.cashEvent.count({ where: { paymentId: p.id, kind: "refund" } }),
    1,
  );
});
test("unmatched transfer may be linked after evidence; extra money refunds are recorded separately from order revenue", async () => {
  const f = await order(),
    credit = await receive(f, { content: "Customer forgot order memo" });
  assert.equal(credit.row.status, "unmatched");
  ok(
    await call(
      owner,
      "/admin/bank-transfers/" + credit.row.id + "/actions",
      {
        expectedVersion: credit.row.version,
        action: "match",
        paymentId: f.p.id,
        reason,
        evidence: "verified-customer-proof",
      },
      "post",
      randomUUID(),
    ),
  );
  assert.equal(
    (await db.order.findUnique({ where: { id: f.o.id } })).paymentStatus,
    "paid",
  );
  const extra = await receive(f),
    debit = await receive(f, { transferType: "out" });
  assert.equal(extra.row.status, "duplicate_credit");
  const key = randomUUID(),
    body = {
      expectedVersion: extra.row.version,
      action: "refund_exception",
      debitId: debit.row.id,
      reason,
      evidence: "extra-money-refund-proof",
    };
  ok(
    await call(
      owner,
      "/admin/bank-transfers/" + extra.row.id + "/actions",
      body,
      "post",
      key,
    ),
  );
  ok(
    await call(
      owner,
      "/admin/bank-transfers/" + extra.row.id + "/actions",
      body,
      "post",
      key,
    ),
  );
  assert.equal(
    (await db.bankTransfer.findUnique({ where: { id: extra.row.id } })).status,
    "exception_refunded",
  );
  assert.equal(
    await db.cashEvent.count({ where: { paymentId: f.p.id, kind: "refund" } }),
    0,
  );
});
test("coupon changes require fresh confirmation and per-account limits cannot be bypassed by a second order", async () => {
  const promo = await promotion({
      kind: "percent",
      value: 10,
      maximumDiscount: 50000,
    }),
    f = await quote(buyer, { couponCode: promo.code, method: "cod" });
  f.q = ok(f.r, 201);
  await db.promotion.update({
    where: { id: promo.id },
    data: { value: 20, version: { increment: 1 } },
  });
  const changed = await place(buyer, f);
  assert.equal(changed.status, 409);
  assert.equal(changed.body.error.code, "QUOTE_CHANGED");
  assert.equal(changed.body.error.details.quote.totals.discountTotal, 20000);
  assert.equal(
    await db.promotionUse.count({ where: { promotionId: promo.id } }),
    0,
  );
  f.q = changed.body.error.details.quote;
  ok(await place(buyer, f), 201);
  const again = await quote(buyer, { couponCode: promo.code, method: "cod" });
  assert.equal(again.r.status, 409);
  assert.equal(again.r.body.error.code, "COUPON_LIMIT");
});
test("refund cannot use a debit from another bank with the same account number", async () => {
  const f = await order();
  await receive(f);
  const o = await db.order.findUnique({ where: { id: f.o.id } });
  ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/transitions",
      { expectedVersion: o.version, status: "cancelled", reason },
      "post",
      randomUUID(),
    ),
  );
  const p = await db.payment.findUnique({ where: { id: f.p.id } }),
    r = ok(
      await call(
        owner,
        "/admin/payments/" + p.id + "/refunds",
        { expectedVersion: p.version, amount: 130000, reason },
        "post",
        randomUUID(),
      ),
      201,
    ),
    approved = ok(
      await call(
        owner,
        "/admin/payment-refunds/" + r.id + "/actions",
        {
          expectedVersion: r.version,
          action: "approve",
          reason,
          evidence: "approval",
        },
        "post",
        randomUUID(),
      ),
    );
  const debit = await receive(f, {
    gateway: "OTHER BANK",
    transferType: "out",
  });
  const denied = await call(
    owner,
    "/admin/payment-refunds/" + r.id + "/actions",
    {
      expectedVersion: approved.version,
      action: "confirm_success",
      reason,
      evidence: "wrong-bank-proof",
      bankTransferId: debit.row.id,
    },
    "post",
    randomUUID(),
  );
  assert.equal(denied.status, 409);
  assert.equal(
    await db.cashEvent.count({ where: { paymentId: p.id, kind: "refund" } }),
    0,
  );
});
test("paid QR orders can be packed and generate non-COD carrier requests", async () => {
  const f = await order();
  await receive(f);
  let o = await db.order.findUnique({ where: { id: f.o.id } });
  ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/transitions",
      { expectedVersion: o.version, status: "packing", reason },
      "post",
      randomUUID(),
    ),
  );
  o = await db.order.findUnique({ where: { id: o.id } });
  const policy = {
    pickup: {
      name: "Test sender",
      phone: "0912345678",
      line1: "Test",
      provinceId: 1,
      wardId: 1,
    },
    handlingDays: 2,
    returnDays: 30,
    terms: "Test only",
    serviceCode: "VCN",
  };
  await db.fulfillmentPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", configuration: policy, testOnly: true },
    update: { configuration: policy, testOnly: true },
  });
  const shipment = ok(
    await call(
      owner,
      "/admin/orders/" + o.id + "/shipments",
      {
        expectedVersion: o.version,
        mode: "manual",
        receiverProvinceId: 1,
        receiverWardId: 1,
        weight: 1000,
        length: 30,
        width: 20,
        height: 10,
        reason,
      },
      "post",
      randomUUID(),
    ),
    201,
  );
  assert.equal(shipment.expectedCod, 0);
  assert.equal(shipment.requestSnapshot.MONEY_COLLECTION, 0);
  assert.equal(shipment.requestSnapshot.ORDER_PAYMENT, 1);
});

test("bank dashboard aggregates all filtered rows and supports order search, Vietnam dates, sorting and permissions", async () => {
  const tag = "dashboard-" + suffix,
    f = await order();
  const accepted = await receive(f, { content: tag + " " + f.p.reference });
  assert.equal(accepted.row.status, "accepted");
  for (const [direction, amount] of [
    ["in", 200000],
    ["out", 50000],
  ]) {
    const row = await ingestBankTransfer(
      db,
      { ...config, SEPAY_ENV: "sandbox" },
      normalizeWebhook(
        transfer(f, {
          id: randomUUID(),
          content: tag + " unlinked",
          transferType: direction,
          transferAmount: amount,
          transactionDate: bankTime(new Date(Date.now() - 86400000)),
        }),
      ),
      "api",
    );
    await processBankTransfer(db, config, row.id);
  }
  const list = ok(
    await owner
      .get("/api/v1/admin/bank-transfers")
      .query({ q: tag, pageSize: 1, sort: "amount_desc" }),
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].amount, 200000);
  const response = await owner
    .get("/api/v1/admin/bank-transfers")
    .query({ q: tag, pageSize: 1 });
  assert.deepEqual(response.body.meta.summary, {
    total: 3,
    totalAmount: 380000,
    reconciled: 1,
    needsReview: 2,
  });
  assert.equal(response.body.meta.totalPages, 3);
  const linked = ok(
    await owner.get("/api/v1/admin/bank-transfers").query({ q: f.o.number }),
  );
  assert.equal(linked.length, 1);
  assert.equal(linked[0].payment.order.number, f.o.number);
  assert.equal(
    ok(
      await owner
        .get("/api/v1/admin/bank-transfers")
        .query({ q: tag, status: "reconciled" }),
    ).length,
    1,
  );
  assert.equal(
    ok(
      await owner
        .get("/api/v1/admin/bank-transfers")
        .query({ q: tag, status: "needs_review" }),
    ).length,
    2,
  );
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  assert.equal(
    ok(
      await owner
        .get("/api/v1/admin/bank-transfers")
        .query({ q: tag, from: today, to: today }),
    ).length,
    1,
  );
  for (const sort of ["reference_asc", "order_asc", "amount_asc"])
    ok(await owner.get("/api/v1/admin/bank-transfers").query({ q: tag, sort }));
  assert.equal(
    (await buyer.get("/api/v1/admin/bank-transfers").query({ q: tag })).status,
    403,
  );
  assert.equal(
    (
      await owner
        .get("/api/v1/admin/bank-transfers")
        .query({ from: "2026-02-30" })
    ).status,
    422,
  );
});

test("uploaded company QR needs no SePay keys, appears before checkout and stays unpaid with immutable image per order", async () => {
  const manual = {
    mode: "manual",
    enabled: false,
    environment: "production",
    memoPrefix: "PC",
    onlineHoldSeconds: 900,
  };
  // Fixture setup is confined to the isolated test database.
  await db.paymentSettings.update({
    where: { code: "current" },
    data: {
      configuration: manual,
      encryptedSecrets: sealPaymentSecrets(config, {}),
      version: { increment: 1 },
    },
  });
  let saved = ok(await owner.get("/api/v1/admin/payment-settings"));
  const body = {
    ...manual,
    enabled: true,
    expectedVersion: saved.version,
    reason,
  };
  assert.equal(
    (await call(owner, "/admin/payment-settings", body, "put")).status,
    422,
  );
  assert.equal(
    (await call(admin, "/admin/payment-settings", body, "put")).status,
    403,
  );
  const upload = async (color) => {
    const png = await sharp({
      create: { width: 300, height: 300, channels: 3, background: color },
    })
      .png()
      .toBuffer();
    return ok(
      await owner
        .post("/api/v1/admin/media")
        .set("X-CSRF-Token", owner.csrf)
        .set("Content-Type", "image/png")
        .send(png),
      201,
    ).storageKey;
  };
  const first = await upload("#ffffff");
  assert.equal(
    (
      await call(
        owner,
        "/admin/payment-settings",
        { ...body, qrImageKey: "/media/" + "f".repeat(64) + ".webp" },
        "put",
      )
    ).status,
    422,
  );
  saved = ok(
    await call(
      owner,
      "/admin/payment-settings",
      { ...body, qrImageKey: first },
      "put",
    ),
  );
  assert.equal(saved.hasApiToken, false);
  assert.equal(saved.hasWebhookSecret, false);
  const methods = ok(await buyer.get("/api/v1/payment-methods"));
  assert.equal(methods.bank_qr, true);
  assert.equal(methods.qrMode, "manual");
  assert.equal(methods.qrImageUrl, first);
  const f = await order();
  assert.equal(f.p.provider, "manual_qr");
  assert.equal(f.p.qrImageKey, first);
  const link = ok(await call(buyer, "/orders/" + f.o.id + "/payment-link", {}));
  assert.equal(link.qrImageUrl, first);
  assert.equal(link.confirmationMode, "manual");
  assert.equal(link.amount, 130000);
  assert.equal(link.content, f.p.reference);
  assert.equal(
    (await call(other, "/orders/" + f.o.id + "/payment-link", {})).status,
    404,
  );
  const second = await upload("#eeeeee");
  saved = ok(
    await call(
      owner,
      "/admin/payment-settings",
      { ...body, expectedVersion: saved.version, qrImageKey: second },
      "put",
    ),
  );
  assert.equal(
    ok(await call(buyer, "/orders/" + f.o.id + "/payment-link", {})).qrImageUrl,
    first,
  );
  assert.equal(
    ok(await buyer.get("/api/v1/payment-methods")).qrImageUrl,
    second,
  );
  assert.equal(
    ok(await buyer.get("/api/v1/orders/" + f.o.id + "/payment")).paymentStatus,
    "pending",
  );
  let networkCalls = 0;
  await assert.rejects(
    () =>
      reconcilePayment(db, config, f.p.id, owner.user, async () => {
        networkCalls++;
        throw Error("Must not call SePay");
      }),
    (error) => error.code === "MANUAL_QR_PAYMENT",
  );
  assert.equal(networkCalls, 0);
  assert.equal(
    (await db.payment.findUnique({ where: { id: f.p.id } })).status,
    "pending",
  );
  assert.equal(await db.cashEvent.count({ where: { paymentId: f.p.id } }), 0);
  ok(
    await call(
      owner,
      "/admin/payment-settings",
      {
        ...body,
        enabled: false,
        expectedVersion: saved.version,
        qrImageKey: second,
      },
      "put",
    ),
  );
  assert.equal(ok(await buyer.get("/api/v1/payment-methods")).bank_qr, false);
  assert.equal(
    ok(await call(buyer, "/orders/" + f.o.id + "/payment-link", {})).qrImageUrl,
    first,
  );
  const current = ok(await buyer.get("/api/v1/orders/" + f.o.id));
  ok(
    await call(buyer, "/orders/" + f.o.id + "/cancel", {
      expectedVersion: current.version,
      reason,
    }),
  );
});
