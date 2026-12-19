import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import sharp from "sharp";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { bootstrapRoles } from "../database/bootstrap.js";
import { hashPassword } from "../services/password-service.js";
import {
  sealNotification,
  openNotification,
} from "../services/notification-service.js";
import { dispatchEmails } from "../services/email-service.js";
const config = {
    ...getConfig(),
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    MEDIA_ROOT: ".backend-data/test-media",
  },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) }),
  prefix = "experience-" + randomBytes(5).toString("hex"),
  reason = "Phase 9 integration test";
let owner,
  buyer,
  other,
  sales,
  category,
  brand,
  warehouse,
  serial = 0;
const ok = (r, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body.data;
};
async function call(a, path, body, method = "post") {
  return a[method]("/api/v1" + path)
    .set("X-CSRF-Token", a.csrf)
    .send(body);
}
async function actor(role) {
  const user = await db.user.create({
    data: {
      emailNormalized: role + "-" + prefix + "@example.test",
      name: role,
      passwordHash: await hashPassword("abc123"),
    },
  });
  if (["owner", "sales"].includes(role)) {
    const r = await db.role.findUnique({ where: { code: role } });
    await db.userRole.create({ data: { userId: user.id, roleId: r.id } });
  }
  const a = request.agent(app);
  a.user = user;
  a.csrf = ok(await a.get("/api/v1/auth/csrf")).csrfToken;
  ok(
    await call(a, "/auth/login", {
      email: user.emailNormalized,
      password: "abc123",
    }),
  );
  a.csrf = ok(await a.get("/api/v1/auth/csrf")).csrfToken;
  return a;
}
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.banner.updateMany({where:{code:{startsWith:'experience-'}},data:{active:false}});
  await db.deal.updateMany({where:{slug:{startsWith:'experience-'}},data:{active:false}});
  await db.$transaction(bootstrapRoles);
  await db.rateLimitBucket.deleteMany();
  owner = await actor("owner");
  buyer = await actor("buyer");
  other = await actor("other");
  sales = await actor("sales");
  category = await db.category.create({ data: { name: prefix, slug: prefix } });
  brand = await db.brand.create({ data: { name: prefix, slug: prefix } });
  warehouse = await db.warehouse.create({
    data: {
      code: prefix,
      name: prefix,
      address: { line1: "Test" },
      active: true,
    },
  });
});
beforeEach(async () => {
  await db.rateLimitBucket.deleteMany();
  await db.emailSettings.deleteMany();
});
after(async () => {
  await db.banner.updateMany({where:{code:prefix},data:{active:false}});
  await db.deal.updateMany({where:{slug:prefix},data:{active:false}});
  await db.emailSettings.deleteMany();
  await db.brand.update({ where: { id: brand.id }, data: { active: false } });
  await db.$disconnect();
});
async function part(type = "cpu", extra = {}) {
  const code = prefix + "-" + ++serial,
    p = await db.product.create({
      data: {
        name: code,
        slug: code,
        categoryId: category.id,
        brandId: brand.id,
        status: "active",
      },
    }),
    s = await db.sku.create({
      data: {
        productId: p.id,
        code,
        name: type,
        price: 100000n,
        active: true,
        compatibility: { type, ...extra },
      },
    });
  await db.inventoryBalance.create({
    data: { skuId: s.id, warehouseId: warehouse.id, onHand: 10 },
  });
  return { ...s, product: p };
}
async function emptyCart(a = buyer) {
  let cart = ok(await a.get("/api/v1/cart"));
  if (cart.items.length)
    cart = ok(
      await call(a, "/cart", { expectedVersion: cart.version }, "delete"),
    );
  return cart;
}
async function bought(s, a = buyer) {
  let cart = await emptyCart(a);
  cart = ok(
    await call(a, "/cart/items", {
      skuId: s.id,
      quantity: 1,
      expectedVersion: cart.version,
    }),
  );
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: {
      code: "current",
      testOnly: true,
      configuration: {
        version: prefix,
        currency: "VND",
        taxMode: "included",
        quoteTtlSeconds: 300,
        codHoldSeconds: 900,
        codMaxAmount: 50000000,
        assemblyFee: 0,
        shippingRates: [{ provinceName: "Hà Nội", fee: 0 }],
      },
    },
    update: {
      testOnly: true,
      configuration: {
        version: prefix,
        currency: "VND",
        taxMode: "included",
        quoteTtlSeconds: 300,
        codHoldSeconds: 900,
        codMaxAmount: 50000000,
        assemblyFee: 0,
        shippingRates: [{ provinceName: "Hà Nội", fee: 0 }],
      },
    },
  });
  const contact = {
      name: "Buyer test",
      phone: "0912345678",
      email: a.user.emailNormalized,
    },
    q = ok(
      await call(a, "/checkout/quote", {
        cartVersion: cart.version,
        recipient: contact,
        address: {
          line1: "Test address",
          wardName: "Test ward",
          provinceName: "Hà Nội",
          countryCode: "VN",
        },
        shippingMethod: "standard",
        paymentMethod: "cod",
      }),
      201,
    ),
    order = ok(
      await a
        .post("/api/v1/orders")
        .set("X-CSRF-Token", a.csrf)
        .set("Idempotency-Key", randomUUID())
        .send({
          quoteId: q.id,
          policyVersion: q.policyVersion,
          paymentMethod: "cod",
          contact,
          note: "",
        }),
      201,
    );
  return db.order.findUnique({
    where: { id: order.id },
    include: { items: true },
  });
}
test("build options require structured profile, filter hidden catalog and validate slot", async () => {
  const cpu = await part("cpu", { socket: "AM5" }),
    rows = ok(
      await request(app).get(
        "/api/v1/builds/options?slot=cpu&q=" + cpu.product.name,
      ),
    );
  assert.equal(rows[0].id, cpu.id);
  ok(await request(app).get("/api/v1/builds/options?slot=invalid"), 422);
  await db.sku.update({ where: { id: cpu.id }, data: { active: false } });
  assert.equal(
    ok(
      await request(app).get(
        "/api/v1/builds/options?slot=cpu&q=" + cpu.product.name,
      ),
    ).length,
    0,
  );
  ok(
    await request(app)
      .post("/api/v1/builds/validate")
      .send({ selection: { cpu: cpu.id } }),
    409,
  );
});
test("build validation is authoritative, incompatible cart rolls back and unknown needs consent", async () => {
  const cpu = await part("cpu", { socket: "AM5" }),
    board = await part("mainboard", { socket: "LGA1700" }),
    selection = { cpu: cpu.id, mainboard: board.id };
  assert.equal(
    ok(await request(app).post("/api/v1/builds/validate").send({ selection }))
      .status,
    "incompatible",
  );
  let cart = await emptyCart();
  ok(
    await call(buyer, "/builds/cart", {
      selection,
      expectedVersion: cart.version,
      acceptUnknown: true,
    }),
    409,
  );
  assert.equal(ok(await buyer.get("/api/v1/cart")).items.length, 0);
  ok(
    await call(buyer, "/builds/cart", {
      selection: { cpu: cpu.id },
      expectedVersion: cart.version,
    }),
    409,
  );
  const r = ok(
    await call(buyer, "/builds/cart", {
      selection: { cpu: cpu.id },
      expectedVersion: cart.version,
      acceptUnknown: true,
    }),
  );
  assert.equal(r.cart.items.length, 1);
  ok(
    await call(buyer, "/builds/cart", {
      selection: { cpu: cpu.id },
      expectedVersion: cart.version,
      acceptUnknown: true,
    }),
    409,
  );
});
test("bulk build cart uses current price and rolls back when any selected part has insufficient stock", async () => {
  const cpu = await part(),
    ram = await part("ram");
  await db.sku.update({ where: { id: cpu.id }, data: { price: 222000n } });
  let cart = await emptyCart();
  await db.inventoryBalance.update({
    where: { warehouseId_skuId: { skuId: ram.id, warehouseId: warehouse.id } },
    data: { onHand: 0 },
  });
  ok(
    await call(buyer, "/builds/cart", {
      selection: { cpu: cpu.id, ram: ram.id },
      expectedVersion: cart.version,
      acceptUnknown: true,
    }),
    409,
  );
  assert.equal(ok(await buyer.get("/api/v1/cart")).items.length, 0);
  const r = ok(
    await call(buyer, "/builds/cart", {
      selection: { cpu: cpu.id },
      expectedVersion: cart.version,
      acceptUnknown: true,
    }),
  );
  assert.equal(r.cart.subtotal, 222000);
});
test("compatibility editing requires permission, CSRF, strict schema and version", async () => {
  const s = await part(),
    body = {
      compatibility: { type: "cpu", socket: "AM5" },
      expectedVersion: s.version,
      reason,
    };
  ok(
    await call(sales, "/admin/skus/" + s.id + "/compatibility", body, "put"),
    403,
  );
  ok(
    await owner.put("/api/v1/admin/skus/" + s.id + "/compatibility").send(body),
    403,
  );
  const row = ok(
    await call(owner, "/admin/skus/" + s.id + "/compatibility", body, "put"),
  );
  assert.equal(row.compatibility.socket, "AM5");
  ok(
    await call(owner, "/admin/skus/" + s.id + "/compatibility", body, "put"),
    409,
  );
  ok(
    await call(
      owner,
      "/admin/skus/" + s.id + "/compatibility",
      {
        ...body,
        expectedVersion: row.version,
        compatibility: { type: "cpu", guess: "name" },
      },
      "put",
    ),
    422,
  );
});
test("saved builds isolate owners, hide personal data and support share revocation", async () => {
  const s = await part(),
    body = {
      name: "Test configuration",
      selection: { cpu: s.id },
      shared: true,
    };
  ok(await request(app).post("/api/v1/builds").send(body), 401);
  const row = ok(await call(buyer, "/builds", body), 201),
    publicRow = ok(
      await request(app).get("/api/v1/builds/shared/" + row.shareToken),
    );
  assert.equal(publicRow.name, body.name);
  assert.equal(publicRow.userId, undefined);
  assert.equal(
    ok(await other.get("/api/v1/builds")).some((r) => r.id === row.id),
    false,
  );
  ok(
    await call(
      other,
      "/builds/" + row.id + "/sharing",
      { shared: false, expectedVersion: row.version },
      "patch",
    ),
    409,
  );
  ok(
    await call(
      buyer,
      "/builds/" + row.id + "/sharing",
      { shared: false, expectedVersion: row.version },
      "patch",
    ),
  );
  ok(await request(app).get("/api/v1/builds/shared/" + row.shareToken), 404);
});
test("favorites are account scoped, idempotent and compare rejects hidden/too many products", async () => {
  const s = await part();
  ok(await call(buyer, "/favorites/" + s.productId, {}, "put"));
  ok(await call(buyer, "/favorites/" + s.productId, {}, "put"));
  assert.equal(
    ok(await buyer.get("/api/v1/favorites")).filter(
      (r) => r.productId === s.productId,
    ).length,
    1,
  );
  assert.equal(
    ok(await other.get("/api/v1/favorites")).some(
      (r) => r.productId === s.productId,
    ),
    false,
  );
  assert.equal(
    ok(
      await request(app)
        .post("/api/v1/compare")
        .send({ slugs: [s.product.slug] }),
    )[0].id,
    s.productId,
  );
  ok(
    await request(app)
      .post("/api/v1/compare")
      .send({ slugs: Array(5).fill(s.product.slug) }),
    422,
  );
  await db.product.update({
    where: { id: s.productId },
    data: { status: "archived" },
  });
  ok(
    await request(app)
      .post("/api/v1/compare")
      .send({ slugs: [s.product.slug] }),
    404,
  );
});
test("reviews require completed owned order, enforce one per line and expose only approved safe fields", async () => {
  const s = await part(),
    o = await bought(s),
    body = {
      orderItemId: o.items[0].id,
      rating: 5,
      body: "Sản phẩm hoạt động ổn định.",
    };
  ok(await call(buyer, "/reviews", body), 403);
  await db.order.update({
    where: { id: o.id },
    data: { status: "completed", completedAt: new Date() },
  });
  ok(await call(other, "/reviews", body), 403);
  const review = ok(await call(buyer, "/reviews", body), 201);
  assert.equal(
    ok(
      await request(app).get("/api/v1/products/" + s.product.slug + "/reviews"),
    ).length,
    0,
  );
  ok(await call(buyer, "/reviews", body), 409);
  ok(
    await call(
      sales,
      "/admin/reviews/" + review.id,
      { status: "approved", expectedVersion: 1, reason },
      "patch",
    ),
    403,
  );
  ok(
    await call(
      owner,
      "/admin/reviews/" + review.id,
      { status: "approved", expectedVersion: 1, reason },
      "patch",
    ),
  );
  const rows = ok(
    await request(app).get("/api/v1/products/" + s.product.slug + "/reviews"),
  );
  assert.equal(rows[0].verifiedPurchase, true);
  assert.equal(rows[0].userId, undefined);
  assert.equal(rows[0].orderItemId, undefined);
});
test("content has draft/scheduled visibility, validation, optimistic version and restricted publishing", async () => {
  const input = {
    title: "Policy " + prefix,
    slug: "policy-" + prefix,
    kind: "policy",
    body: "<script>alert(1)</script>\nVăn bản chính sách",
    excerpt: "Test policy",
    active: false,
    publishedAt: null,
    reason,
  };
  ok(await call(sales, "/admin/content", input), 403);
  const row = ok(await call(owner, "/admin/content", input), 201);
  ok(await request(app).get("/api/v1/content/" + input.slug), 404);
  ok(
    await call(
      owner,
      "/admin/content/" + row.id,
      { ...input, active: true, expectedVersion: row.version },
      "patch",
    ),
    422,
  );
  const updated = ok(
    await call(
      owner,
      "/admin/content/" + row.id,
      {
        ...input,
        active: true,
        publishedAt: new Date().toISOString(),
        expectedVersion: row.version,
      },
      "patch",
    ),
  );
  assert.equal(
    ok(await request(app).get("/api/v1/content/" + input.slug)).body,
    input.body,
  );
  ok(
    await call(
      owner,
      "/admin/content/" + row.id,
      { ...input, expectedVersion: row.version },
      "patch",
    ),
    409,
  );
  ok(
    await call(
      owner,
      "/admin/content/" + row.id,
      {
        ...input,
        active: true,
        publishedAt: new Date(Date.now() + 3600000).toISOString(),
        expectedVersion: updated.version,
      },
      "patch",
    ),
  );
  ok(await request(app).get("/api/v1/content/" + input.slug), 404);
});
test("banners reject external targets and unregistered media, deals use real products", async () => {
  const body = {
    code: prefix,
    title: "Test",
    imageKey: "/assets/unknown.png",
    target: "https://evil.test",
    slot: "hero",
    active: true,
    startsAt: null,
    endsAt: null,
    sortOrder: 0,
    reason,
  };
  ok(await call(owner, "/admin/banners", body), 422);
  ok(await call(owner, "/admin/banners", { ...body, target: "/catalog" }), 422);
  ok(
    await call(owner, "/admin/deals", {
      slug: prefix,
      title: "Deal test",
      productIds: [randomUUID()],
      active: true,
      startsAt: null,
      endsAt: null,
      sortOrder: 0,
      reason,
    }),
    422,
  );
  const png = await sharp({
    create: { width: 40, height: 20, channels: 3, background: "#234567" },
  })
    .png()
    .toBuffer();
  const asset = ok(
    await owner
      .post("/api/v1/admin/media")
      .set("X-CSRF-Token", owner.csrf)
      .set("Content-Type", "image/png")
      .send(png),
    201,
  );
  const banner = ok(
    await call(owner, "/admin/banners", {
      ...body,
      imageKey: asset.storageKey,
      target: "/catalog",
    }),
    201,
  );
  const s = await part();
  const deal = ok(
    await call(owner, "/admin/deals", {
      slug: prefix,
      title: "Deal " + prefix,
      productIds: [s.productId],
      active: true,
      startsAt: null,
      endsAt: null,
      sortOrder: 0,
      reason,
    }),
    201,
  );
  const storefront = ok(await request(app).get("/api/v1/storefront"));
  assert.equal(
    storefront.banners.some((b) => b.id === banner.id),
    true,
  );
  assert.equal(
    storefront.deals.some(
      (d) => d.id === deal.id && d.products.some((p) => p.id === s.productId),
    ),
    true,
  );
});
const emailCfg = {
  enabled: true,
  from: "shop@example.test",
  replyTo: null,
  appUrl: "http://localhost:5173",
};
async function enableEmail() {
  return ok(
    await call(
      owner,
      "/admin/email-settings",
      {
        configuration: emailCfg,
        apiKey: "test-resend-secret-only",
        expectedVersion: 0,
        reason,
      },
      "put",
    ),
  );
}
async function emailEvent() {
  return db.outboxEvent.create({
    data: {
      type: "account.password-changed",
      aggregateId: buyer.user.id,
      payload: sealNotification(
        {
          channel: "email",
          to: buyer.user.emailNormalized,
          message: "Password changed test",
        },
        config.SESSION_SECRET,
      ),
    },
  });
}
test("email settings are owner only, encrypted and do not leak key into responses or audit", async () => {
  ok(await sales.get("/api/v1/admin/email-settings"), 403);
  const row = await enableEmail();
  assert.equal(row.hasApiKey, true);
  assert.equal(JSON.stringify(row).includes("test-resend-secret-only"), false);
  const stored = await db.emailSettings.findUnique({
    where: { code: "current" },
  });
  assert.equal(
    JSON.stringify(stored).includes("test-resend-secret-only"),
    false,
  );
  assert.equal(
    openNotification(stored.encryptedSecrets, config.SESSION_SECRET).apiKey,
    "test-resend-secret-only",
  );
  const audit = await db.auditLog.findFirst({
    where: { action: "email.configure" },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(
    JSON.stringify(audit).includes("test-resend-secret-only"),
    false,
  );
  ok(
    await call(
      owner,
      "/admin/email-settings",
      {
        configuration: { ...emailCfg, enabled: false },
        expectedVersion: row.version,
        reason,
      },
      "put",
    ),
  );
});
test("email worker ignores historical events and claims each event once across workers", async () => {
  const old = await emailEvent();
  await db.outboxEvent.update({
    where: { id: old.id },
    data: { createdAt: new Date(Date.now() - 60000) },
  });
  await enableEmail();
  const event = await emailEvent();
  let sent = 0;
  const fetcher = async () => {
    sent++;
    return { ok: true, json: async () => ({ id: "test-provider-" + sent }) };
  };
  await Promise.all([
    dispatchEmails(db, config, { fetcher, limit: 100 }),
    dispatchEmails(db, config, { fetcher, limit: 100 }),
  ]);
  assert.equal(sent, 1);
  assert.equal(
    (await db.emailDelivery.findUnique({ where: { eventId: event.id } }))
      .status,
    "sent",
  );
  assert.equal(
    await db.emailDelivery.findUnique({ where: { eventId: old.id } }),
    null,
  );
  await dispatchEmails(db, config, { fetcher });
  assert.equal(sent, 1);
});
test("email retry reuses sealed body and idempotency key, stops outside provider dedupe window", async () => {
  await enableEmail();
  const event = await emailEvent();
  const bodies = [];
  let fail = true;
  const fetcher = async (_, options) => {
    bodies.push({
      body: options.body,
      key: options.headers["Idempotency-Key"],
    });
    return fail
      ? { ok: false, status: 503 }
      : { ok: true, json: async () => ({ id: "test-delivered" }) };
  };
  await dispatchEmails(db, config, { fetcher });
  let d = await db.emailDelivery.findUnique({ where: { eventId: event.id } });
  assert.equal(d.status, "pending");
  await db.emailDelivery.update({
    where: { eventId: event.id },
    data: { nextAttemptAt: new Date(0) },
  });
  await db.outboxEvent.update({
    where: { id: event.id },
    data: {
      payload: sealNotification(
        { channel: "email", to: "different@example.test", message: "changed" },
        config.SESSION_SECRET,
      ),
    },
  });
  fail = false;
  await dispatchEmails(db, config, { fetcher });
  assert.deepEqual(bodies[0], bodies[1]);
  const old = await emailEvent();
  await db.emailDelivery.create({
    data: {
      eventId: old.id,
      firstAttemptAt: new Date(Date.now() - 24 * 3600000),
    },
  });
  await dispatchEmails(db, config, { fetcher });
  assert.equal(
    (await db.emailDelivery.findUnique({ where: { eventId: old.id } })).status,
    "unknown",
  );
  const poison = await emailEvent(),
    following = await emailEvent();
  await db.outboxEvent.update({
    where: { id: poison.id },
    data: {
      payload: { version: 1, iv: "broken", tag: "broken", data: "broken" },
    },
  });
  await dispatchEmails(db, config, { fetcher });
  assert.equal(
    (await db.emailDelivery.findUnique({ where: { eventId: poison.id } }))
      .lastError,
    "EMAIL_PAYLOAD_UNREADABLE",
  );
  assert.equal(
    (await db.emailDelivery.findUnique({ where: { eventId: following.id } }))
      .status,
    "sent",
  );
});
