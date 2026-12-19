import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import request from "supertest";
import sharp from "sharp";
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
test("customer and least-privileged staff cannot call sensitive admin endpoints directly", async () => {
  for (const path of [
    "/admin/products",
    "/admin/categories",
    "/admin/inventory",
    "/admin/orders",
    "/admin/reports/summary?from=2020-01-01T00:00:00Z&to=2020-01-02T00:00:00Z",
  ])
    assert.equal((await customer.get("/api/v1" + path)).status, 403);
  assert.equal(
    (
      await call(sales, "/admin/categories", {
        name: "Blocked",
        slug: "blocked-" + suffix,
        active: true,
        reason,
      })
    ).status,
    403,
  );
  assert.equal((await warehouseUser.get("/api/v1/admin/products")).status, 403);
  assert.equal(
    (await warehouseUser.get("/api/v1/admin/inventory/skus")).status,
    200,
  );
  assert.equal((await sales.get("/api/v1/admin/warehouses")).status, 403);
  const item = await product();
  await stock(item.sku);
  const catalogView = await sales.get("/api/v1/admin/products/" + item.p.id);
  assert.equal(catalogView.status, 200);
  assert.equal(catalogView.body.data.inventoryVisible, false);
  assert.deepEqual(catalogView.body.data.skus[0].balances, []);
});
test("taxonomy CRUD is validated, rejects cycles/stale versions and archives without deleting references", async () => {
  const r = await call(owner, "/admin/categories", {
    name: "New " + suffix,
    slug: "new-" + suffix,
    active: true,
    parentId: category.id,
    storefrontOrder: 0,
    reason,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const row = r.body.data;
  assert.equal(
    (
      await call(
        owner,
        "/admin/categories/" + row.id,
        {
          name: row.name,
          slug: row.slug,
          active: true,
          parentId: row.id,
          storefrontOrder: 0,
          expectedVersion: 1,
          reason,
        },
        "patch",
      )
    ).status,
    422,
  );
  const update = await call(
    owner,
    "/admin/categories/" + row.id,
    {
      name: "Changed",
      slug: row.slug,
      active: true,
      parentId: null,
      storefrontOrder: 0,
      expectedVersion: 1,
      reason,
    },
    "patch",
  );
  assert.equal(update.status, 200);
  assert.equal(
    (
      await call(
        owner,
        "/admin/categories/" + row.id,
        { expectedVersion: 1, reason },
        "delete",
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await call(
        owner,
        "/admin/categories/" + row.id,
        { expectedVersion: 2, reason },
        "delete",
      )
    ).status,
    200,
  );
  assert.ok(await db.category.findUnique({ where: { id: row.id } }));
});
test("duplicate product slug identifies the existing product and leaves the new draft unsaved", async () => {
  const { p } = await product(),
    name = "Keyboard draft " + suffix;
  const body = {
    name,
    slug: p.slug,
    description: "Keyboard draft description",
    categoryId: category.id,
    brandId: brand.id,
    status: "draft",
    reason,
  };
  const conflict = await call(owner, "/admin/products", body);
  assert.equal(conflict.status, 409, JSON.stringify(conflict.body));
  assert.equal(conflict.body.error.code, "PRODUCT_SLUG_CONFLICT");
  assert.equal(conflict.body.error.fields[0].path, "slug");
  assert.equal(conflict.body.error.fields[0].existingProductId, p.id);
  assert.match(conflict.body.error.message, new RegExp(p.slug));
  assert.equal(await db.product.count({ where: { name } }), 0);
  assert.equal(
    (await db.product.findUnique({ where: { id: p.id } })).name,
    p.name,
  );
  const saved = await call(owner, "/admin/products", {
    ...body,
    slug: "keyboard-draft-" + suffix,
  });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  const row = saved.body.data;
  const list = await owner
    .get("/api/v1/admin/products")
    .query({ q: row.slug, status: "draft" });
  assert.equal(list.status, 200);
  assert.equal(list.body.data[0].id, row.id);
  assert.equal(
    (await request(app).get("/api/v1/products/" + row.slug)).status,
    404,
  );
  const updateConflict = await call(
    owner,
    "/admin/products/" + row.id,
    { ...body, expectedVersion: row.version },
    "patch",
  );
  assert.equal(updateConflict.status, 409);
  assert.equal(updateConflict.body.error.fields[0].existingProductId, p.id);
  assert.equal(
    (await db.product.findUnique({ where: { id: row.id } })).slug,
    row.slug,
  );
  const ownUpdate = await call(
    owner,
    "/admin/products/" + row.id,
    { ...body, slug: row.slug, expectedVersion: row.version },
    "patch",
  );
  assert.equal(ownUpdate.status, 200, JSON.stringify(ownUpdate.body));
});
test("product is created draft, SKU price updates are versioned/audited and archived products retain order snapshots", async () => {
  const body = {
      name: "Created " + suffix,
      slug: "created-" + suffix,
      description: "Plain text",
      categoryId: category.id,
      brandId: brand.id,
      status: "draft",
      reason,
    },
    p = await call(owner, "/admin/products", body);
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const created = await call(
    owner,
    "/admin/products/" + p.body.data.id + "/skus",
    {
      code: "CREATED-" + suffix,
      name: "Variant",
      kind: "stocked",
      price: 100000,
      compareAtPrice: null,
      warrantyMonths: 24,
      active: true,
      components: [],
      specifications: [],
      reason,
    },
  );
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const sku = created.body.data.skus[0];
  const changes = {
    code: sku.code,
    name: sku.name,
    kind: "stocked",
    price: 120000,
    compareAtPrice: 150000,
    warrantyMonths: 24,
    active: true,
    components: [],
    specifications: [],
    expectedVersion: 1,
    reason,
  };
  const both = await Promise.all([
    call(
      owner,
      "/admin/products/" + p.body.data.id + "/skus/" + sku.id,
      changes,
      "patch",
    ),
    call(
      owner,
      "/admin/products/" + p.body.data.id + "/skus/" + sku.id,
      changes,
      "patch",
    ),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.ok(
    await db.auditLog.findFirst({
      where: { action: "catalog.sku-update", resourceId: sku.id },
    }),
  );
  const detail = (await owner.get("/api/v1/admin/products/" + p.body.data.id))
    .body.data;
  const removed = await call(
    owner,
    "/admin/products/" + detail.id,
    { expectedVersion: detail.version, reason },
    "delete",
  );
  assert.equal(removed.status, 200);
  assert.equal(
    (await request(app).get("/api/v1/products/" + detail.slug)).status,
    404,
  );
});
test("structured specs enforce category and value type; nested bundles and arbitrary fields are rejected", async () => {
  const { p, sku } = await product(),
    definition = await call(owner, "/admin/specifications", {
      categoryId: category.id,
      code: "size_" + suffix,
      label: "Capacity",
      dataType: "number",
      unit: "GB",
      active: true,
      reason,
    });
  assert.equal(definition.status, 201);
  const body = {
    code: "SPEC-" + suffix,
    name: "Spec variant",
    kind: "stocked",
    price: 100000,
    compareAtPrice: null,
    warrantyMonths: 12,
    active: true,
    components: [],
    specifications: [
      { definitionId: definition.body.data.id, value: "not a number" },
    ],
    reason,
  };
  assert.equal(
    (await call(owner, "/admin/products/" + p.id + "/skus", body)).status,
    422,
  );
  body.specifications[0].value = 32;
  assert.equal(
    (await call(owner, "/admin/products/" + p.id + "/skus", body)).status,
    201,
  );
  assert.equal(
    (
      await call(owner, "/admin/products/" + p.id + "/skus", {
        ...body,
        code: "NEST-" + suffix,
        kind: "bundle",
        components: [
          { skuId: sku.id, quantity: 1 },
          { skuId: sku.id, quantity: 1 },
        ],
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await call(owner, "/admin/products/" + p.id + "/skus", {
        ...body,
        code: "ROLE-" + suffix,
        permissions: ["owner"],
      })
    ).status,
    422,
  );
});
test("inventory adjustment is keyed, versioned, rejects reserved underflow and never creates bundle stock", async () => {
  const { sku } = await product(),
    body = {
      warehouseId: warehouse.id,
      skuId: sku.id,
      delta: 10,
      expectedVersion: 0,
      reason,
    },
    key = randomUUID(),
    results = await Promise.all([
      call(warehouseUser, "/admin/inventory/adjustments", body, "post", key),
      call(warehouseUser, "/admin/inventory/adjustments", body, "post", key),
    ]);
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200],
  );
  let b = await db.inventoryBalance.findUniqueOrThrow({
    where: { warehouseId_skuId: { warehouseId: warehouse.id, skuId: sku.id } },
  });
  assert.equal(b.onHand, 10);
  assert.equal(
    (
      await call(
        warehouseUser,
        "/admin/inventory/adjustments",
        { ...body, delta: 11 },
        "post",
        key,
      )
    ).status,
    409,
  );
  await db.inventoryBalance.update({
    where: { id: b.id },
    data: { reserved: 8 },
  });
  assert.equal(
    (
      await call(
        owner,
        "/admin/inventory/adjustments",
        { ...body, delta: -3, expectedVersion: b.version },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  const bundle = await db.sku.create({
    data: {
      productId: sku.productId,
      code: "B-" + suffix,
      name: "Bundle",
      kind: "bundle",
      price: 100000n,
      active: true,
      components: { create: { componentSkuId: sku.id, quantity: 1 } },
    },
  });
  assert.equal(
    (
      await call(
        owner,
        "/admin/inventory/adjustments",
        { ...body, skuId: bundle.id },
        "post",
        randomUUID(),
      )
    ).status,
    422,
  );
});
test("role-aware order pipeline consumes onHand/reserved once; delivery completion does not collect COD", async () => {
  const { order, sku } = await makeOrder();
  assert.equal((await transition(customer, order.id, "confirmed")).status, 403);
  assert.equal((await transition(sales, order.id, "packing")).status, 403);
  assert.equal((await transition(sales, order.id, "confirmed")).status, 200);
  assert.equal(
    (await transition(warehouseUser, order.id, "packing", 2)).status,
    200,
  );
  const body = {
      expectedVersion: 3,
      status: "shipping",
      reason,
      reference: "SHIP-" + suffix,
    },
    key = randomUUID(),
    both = await Promise.all([
      call(
        warehouseUser,
        "/admin/orders/" + order.id + "/transitions",
        body,
        "post",
        key,
      ),
      call(
        warehouseUser,
        "/admin/orders/" + order.id + "/transitions",
        body,
        "post",
        key,
      ),
    ]);
  assert.deepEqual(
    both.map((r) => r.status),
    [200, 200],
  );
  const balance = await db.inventoryBalance.findUniqueOrThrow({
    where: { warehouseId_skuId: { warehouseId: warehouse.id, skuId: sku.id } },
  });
  assert.equal(balance.onHand, 8);
  assert.equal(balance.reserved, 0);
  assert.equal(
    await db.stockMovement.count({
      where: { orderId: order.id, operationKey: { startsWith: "dispatch:" } },
    }),
    1,
  );
  const completed = await transition(sales, order.id, "completed", 4);
  assert.equal(completed.status, 200);
  assert.equal(completed.body.data.paymentStatus, "pending");
  assert.ok(completed.body.data.completedAt);
  assert.equal((await transition(owner, order.id, "cancelled", 5)).status, 409);
});
test("stale competing state changes and expired orders cannot advance", async () => {
  const { order } = await makeOrder(),
    r = await Promise.all([
      transition(sales, order.id, "confirmed"),
      transition(sales, order.id, "confirmed"),
    ]);
  assert.deepEqual(r.map((r) => r.status).sort(), [200, 409]);
  const other = await makeOrder();
  await db.order.update({
    where: { id: other.order.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal(
    (await transition(sales, other.order.id, "confirmed")).status,
    409,
  );
});
test("cash requires completed COD, exact collection, permission, evidence and bounded refunds", async () => {
  const { order } = await completedOrder(),
    input = {
      expectedVersion: 5,
      kind: "cod_collection",
      amount: 230000,
      reference: "CASH-" + suffix,
      reason,
      occurredAt: new Date().toISOString(),
    },
    key = randomUUID();
  assert.equal(
    (
      await call(
        sales,
        "/admin/orders/" + order.id + "/cash-events",
        input,
        "post",
        key,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + order.id + "/cash-events",
        { ...input, amount: 1 },
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  const r = await call(
    owner,
    "/admin/orders/" + order.id + "/cash-events",
    input,
    "post",
    key,
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.paymentStatus, "paid");
  const salesView = await sales.get("/api/v1/admin/orders/" + order.id);
  assert.deepEqual(salesView.body.data.cashEvents, []);
  assert.equal(salesView.body.data.cashEventsVisible, false);
  assert.equal(
    Object.hasOwn(salesView.body.data.reservations[0].balance, "onHand"),
    false,
  );
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + order.id + "/cash-events",
        input,
        "post",
        key,
      )
    ).status,
    200,
  );
  let refund = {
    ...input,
    expectedVersion: 6,
    kind: "refund",
    amount: 100000,
    reference: "REFUND1-" + suffix,
  };
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + order.id + "/cash-events",
        refund,
        "post",
        randomUUID(),
      )
    ).body.data.paymentStatus,
    "partially_refunded",
  );
  refund = {
    ...refund,
    expectedVersion: 7,
    amount: 130001,
    reference: "OVER-" + suffix,
  };
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + order.id + "/cash-events",
        refund,
        "post",
        randomUUID(),
      )
    ).status,
    409,
  );
  refund = { ...refund, amount: 130000, reference: "REFUND2-" + suffix };
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + order.id + "/cash-events",
        refund,
        "post",
        randomUUID(),
      )
    ).body.data.paymentStatus,
    "refunded",
  );
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status,
    "completed",
  );
});
test("reports separate completed value, collected cash and refunds by bounded date range", async () => {
  const from = new Date().toISOString(),
    { order } = await completedOrder();
  const input = {
    expectedVersion: 5,
    kind: "cod_collection",
    amount: 230000,
    reference: "REPORT-" + suffix,
    reason,
    occurredAt: new Date().toISOString(),
  };
  assert.equal(
    (
      await call(
        owner,
        "/admin/orders/" + order.id + "/cash-events",
        input,
        "post",
        randomUUID(),
      )
    ).status,
    200,
  );
  const query =
      "?from=" +
      encodeURIComponent(from) +
      "&to=" +
      encodeURIComponent(new Date(Date.now() + 60000).toISOString()),
    r = await owner.get("/api/v1/admin/reports/summary" + query);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.completed.count, 1);
  assert.equal(r.body.data.completed.orderValue, 230000);
  assert.equal(r.body.data.cash.collected, 230000);
  assert.equal(r.body.data.completed.shippingFee, 30000);
  assert.equal(
    (await sales.get("/api/v1/admin/reports/summary" + query)).status,
    403,
  );
  assert.equal(
    (
      await owner.get(
        "/api/v1/admin/reports/summary?from=2020-01-01T00:00:00Z&to=2025-01-01T00:00:00Z",
      )
    ).status,
    422,
  );
});
test("upload verifies true image content, rejects unsafe input and serves only rewritten registered WebP", async () => {
  const png = await sharp({
    create: {
      width: 7,
      height: 5,
      channels: 3,
      background: "#" + randomBytes(3).toString("hex"),
    },
  })
    .png()
    .toBuffer();
  const send = () =>
    owner
      .post("/api/v1/admin/media")
      .set("X-CSRF-Token", owner.csrf)
      .set("Content-Type", "image/png")
      .send(png);
  const [upload, duplicate] = await Promise.all([send(), send()]);
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  assert.equal(duplicate.status, 201, JSON.stringify(duplicate.body));
  assert.equal(upload.body.data.id, duplicate.body.data.id);
  const asset = upload.body.data;
  assert.match(asset.storageKey, /^\/media\/[a-f0-9]{64}\.webp$/);
  const fetched = await request(app).get(asset.storageKey);
  assert.equal(fetched.status, 200);
  assert.match(fetched.headers["content-type"], /image\/webp/);
  assert.equal(
    (
      await sales
        .post("/api/v1/admin/media")
        .set("X-CSRF-Token", sales.csrf)
        .set("Content-Type", "image/png")
        .send(png)
    ).status,
    403,
  );
  assert.equal(
    (
      await owner
        .post("/api/v1/admin/media")
        .set("X-CSRF-Token", owner.csrf)
        .set("Content-Type", "image/jpeg")
        .send(png)
    ).status,
    415,
  );
  assert.equal(
    (
      await owner
        .post("/api/v1/admin/media")
        .set("X-CSRF-Token", owner.csrf)
        .set("Content-Type", "image/png")
        .send(Buffer.from("bad image"))
    ).status,
    422,
  );
  const { p } = await product(),
    attach = await call(owner, "/admin/products/" + p.id + "/images", {
      storageKey: asset.storageKey,
      alt: "Test image",
      sortOrder: 0,
      skuId: null,
      expectedVersion: 1,
      reason,
    });
  assert.equal(attach.status, 201, JSON.stringify(attach.body));
  assert.equal(
    (
      await call(
        owner,
        "/admin/products/" + p.id + "/images/" + attach.body.data.id,
        {
          storageKey: asset.storageKey,
          alt: "Edited image",
          sortOrder: 2,
          skuId: null,
          expectedVersion: 2,
          reason,
        },
        "patch",
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await call(
        owner,
        "/admin/products/" + p.id + "/images/" + attach.body.data.id,
        { expectedVersion: 3, reason },
        "delete",
      )
    ).status,
    200,
  );
  assert.equal((await request(app).get(asset.storageKey)).status, 200);
});

test("catalog edits and archival never rewrite an existing order snapshot or reserved allocation", async () => {
  const { order, sku, p, buyer } = await makeOrder();
  const before = await db.orderItem.findFirstOrThrow({
    where: { orderId: order.id },
  });
  const body = {
    code: sku.code,
    name: "Renamed variant",
    kind: "stocked",
    price: 900000,
    compareAtPrice: null,
    warrantyMonths: 24,
    active: true,
    components: [],
    specifications: [],
    expectedVersion: sku.version,
    reason,
  };
  assert.equal(
    (
      await call(
        owner,
        "/admin/products/" + p.id + "/skus/" + sku.id,
        body,
        "patch",
      )
    ).status,
    200,
  );
  const changed = await owner.get("/api/v1/admin/products/" + p.id);
  assert.equal(
    (
      await call(
        owner,
        "/admin/products/" + p.id,
        { expectedVersion: changed.body.data.version, reason },
        "delete",
      )
    ).status,
    200,
  );
  const after = await db.orderItem.findFirstOrThrow({
    where: { orderId: order.id },
  });
  assert.equal(after.unitPrice, before.unitPrice);
  assert.equal(after.nameSnapshot, before.nameSnapshot);
  assert.equal(
    (await buyer.get("/api/v1/orders/" + order.id)).body.data.totals.grandTotal,
    230000,
  );
  assert.equal((await transition(sales, order.id, "confirmed")).status, 200);
  assert.equal(
    (await transition(warehouseUser, order.id, "packing", 2)).status,
    200,
  );
  assert.equal(
    (await transition(warehouseUser, order.id, "shipping", 3)).status,
    200,
  );
});
test("a registered image missing on disk returns uncached JSON and becomes readable after upload", async () => {
  const { createHash } = await import("node:crypto"),
    { sanitizeImage } = await import("../services/upload-service.js");
  const png = await sharp({
      create: {
        width: 9,
        height: 7,
        channels: 3,
        background: "#" + randomBytes(3).toString("hex"),
      },
    })
      .png()
      .toBuffer(),
    out = await sanitizeImage(png, "image/png"),
    sha = createHash("sha256").update(out.buffer).digest("hex"),
    storageKey = "/media/" + sha + ".webp";
  const user = await db.user.findUniqueOrThrow({
    where: { emailNormalized: "owner-" + suffix + "@example.test" },
  });
  await db.mediaAsset.create({
    data: {
      sha256: sha,
      storageKey,
      bytes: out.buffer.length,
      width: out.width,
      height: out.height,
      mime: "image/webp",
      createdBy: user.id,
    },
  });
  const missing = await request(app).get(storageKey);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers["cache-control"], "no-store");
  assert.match(missing.headers["content-type"], /application\/json/);
  const uploaded = await owner
    .post("/api/v1/admin/media")
    .set("X-CSRF-Token", owner.csrf)
    .set("Content-Type", "image/png")
    .send(png);
  assert.equal(uploaded.status, 201);
  assert.equal((await request(app).get(storageKey)).status, 200);
});
