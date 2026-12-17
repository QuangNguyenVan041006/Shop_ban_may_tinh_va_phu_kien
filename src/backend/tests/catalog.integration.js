import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { seedDevelopment } from "../database/seed.js";
const config = { ...getConfig(), LOG_LEVEL: "silent" },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) });
const key = randomBytes(6).toString("hex");
let category, child, brand, warehouse, a, b, c, sa, sb, sc, bundle;
async function retireCatalogFixtures() {
  const brands = await db.brand.findMany({
    where: { slug: { startsWith: "brand-" } },
    select: { id: true, slug: true },
  });
  const ids = brands
    .filter((b) => /^brand-[a-f0-9]{12}$/.test(b.slug))
    .map((b) => b.id);
  if (ids.length)
    await db.brand.updateMany({
      where: { id: { in: ids } },
      data: { active: false },
    });
  const banners = await db.banner.findMany({
    select: { id: true, code: true },
  });
  const bannerIds = banners
    .filter((b) =>
      /^(visible|future|expired|disabled)-[a-f0-9]{12}$/.test(b.code),
    )
    .map((b) => b.id);
  if (bannerIds.length)
    await db.banner.updateMany({
      where: { id: { in: bannerIds } },
      data: { active: false },
    });
  const deals = await db.deal.findMany({ select: { id: true, slug: true } });
  const dealIds = deals
    .filter((d) => /^schedule-[a-f0-9]{12}$/.test(d.slug))
    .map((d) => d.id);
  if (dealIds.length)
    await db.deal.updateMany({
      where: { id: { in: dealIds } },
      data: { active: false },
    });
}
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.$connect();
  await seedDevelopment(db, "test");
  await retireCatalogFixtures();
  await db.rateLimitBucket.deleteMany();
  category = await db.category.create({
    data: { name: "Catalog test " + key, slug: "ct-" + key },
  });
  child = await db.category.create({
    data: { name: "Child " + key, slug: "child-" + key, parentId: category.id },
  });
  brand = await db.brand.create({
    data: { name: "Brand " + key, slug: "brand-" + key },
  });
  warehouse = await db.warehouse.create({
    data: {
      code: "CAT-" + key,
      name: "Test warehouse",
      address: { testOnly: true },
      active: true,
    },
  });
  async function product(slug, name, price, parent = child) {
    const p = await db.product.create({
      data: {
        name,
        slug: slug + "-" + key,
        categoryId: parent.id,
        brandId: brand.id,
        status: "active",
        description: "Catalog integration fixture",
        skus: {
          create: {
            name: "Default",
            code: slug.toUpperCase() + "-" + key,
            price: BigInt(price),
            active: true,
            warrantyMonths: 24,
          },
        },
      },
      include: { skus: true },
    });
    return [p, p.skus[0]];
  }
  [a, sa] = await product("alpha", "Màn hình Alpha " + key, 100);
  [b, sb] = await product("beta", "Màn hình Beta " + key, 1000);
  [c, sc] = await product("gamma", "Màn hình Gamma " + key, 5000, category);
  await db.sku.create({
    data: {
      productId: a.id,
      code: "ALPHA-EXPENSIVE-" + key,
      name: "Premium",
      price: 9000n,
      active: true,
    },
  });
  await db.sku.create({
    data: {
      productId: a.id,
      code: "ALPHA-INACTIVE-" + key,
      name: "Not public",
      price: 1n,
      active: false,
    },
  });
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: sa.id, onHand: 8, reserved: 3 },
  });
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: sb.id, onHand: 3, reserved: 1 },
  });
  await db.productImage.createMany({
    data: [
      {
        productId: a.id,
        storageKey: "/assets/development-catalog.svg",
        alt: "Test image",
        sortOrder: 0,
      },
      {
        productId: a.id,
        storageKey: "/assets/development-hero.svg",
        alt: "Second image",
        sortOrder: 1,
      },
      {
        productId: a.id,
        storageKey: "https://untrusted.invalid/image.jpg",
        alt: "Excluded image",
        sortOrder: 2,
      },
    ],
  });
  const spec = await db.specificationDefinition.create({
    data: {
      categoryId: child.id,
      code: "memory-" + key,
      label: "Dung lượng",
      dataType: "number",
      unit: "GB",
    },
  });
  await db.specificationValue.create({
    data: { skuId: sa.id, definitionId: spec.id, value: 16 },
  });
  const bp = await db.product.create({
    data: {
      name: "Bundle " + key,
      slug: "bundle-" + key,
      categoryId: category.id,
      brandId: brand.id,
      status: "active",
      skus: {
        create: {
          code: "BUNDLE-" + key,
          name: "Bundle",
          kind: "bundle",
          price: 20000n,
          active: true,
        },
      },
    },
    include: { skus: true },
  });
  bundle = bp;
  await db.bundleComponent.createMany({
    data: [
      { bundleSkuId: bp.skus[0].id, componentSkuId: sa.id, quantity: 2 },
      { bundleSkuId: bp.skus[0].id, componentSkuId: sb.id, quantity: 1 },
    ],
  });
});
after(async () => {
  try {
    await retireCatalogFixtures();
  } finally {
    await db.$disconnect();
  }
});
const list = (parameters) =>
  request(app)
    .get("/api/v1/products")
    .query({ brand: brand.slug, ...parameters });
test("catalog responds with real taxonomy, consistent totals and stable pagination", async () => {
  const first = await list({ sort: "price_asc", page: 1, pageSize: 2 });
  assert.equal(first.status, 200);
  assert.deepEqual(
    first.body.data.map((p) => p.id),
    [a.id, b.id],
  );
  assert.equal(first.body.meta.total, 4);
  assert.equal(first.body.meta.totalPages, 2);
  const second = await list({ sort: "price_asc", page: 2, pageSize: 2 });
  assert.deepEqual(
    second.body.data.map((p) => p.id),
    [c.id, bundle.id],
  );
  const empty = await list({ page: 99, pageSize: 2 });
  assert.deepEqual(empty.body.data, []);
  assert.equal(empty.body.meta.total, 4);
  const categories = await request(app).get("/api/v1/categories");
  assert.ok(
    categories.body.data.some(
      (row) => row.id === child.id && row.parentId === category.id,
    ),
  );
  assert.equal(
    categories.body.data.find((row) => row.id === category.id).productCount,
    4,
  );
  const brands = await request(app).get("/api/v1/brands");
  assert.ok(brands.body.data.some((row) => row.id === brand.id));
});
test("min/max apply to the same active SKU; sorting uses actual minimum eligible price", async () => {
  const r = await list({ minPrice: 500, maxPrice: 2000 });
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.body.data.map((p) => p.id),
    [b.id],
  );
  const expensive = await list({ minPrice: 8000, maxPrice: 9500 });
  assert.deepEqual(
    expensive.body.data.map((p) => p.id),
    [a.id],
  );
  assert.equal(expensive.body.data[0].priceFrom, 9000);
  assert.equal(expensive.body.data[0].availability, "out_of_stock");
  const cheap = await list({ maxPrice: 50 });
  assert.equal(cheap.body.meta.total, 0);
});
test("search matches Vietnamese accents and SKU codes without interpreting SQL or wildcards", async () => {
  const r = await list({ q: "man hinh" });
  assert.equal(r.status, 200);
  assert.equal(r.body.meta.total, 3);
  const code = await list({ q: sa.code.toLowerCase() });
  assert.deepEqual(
    code.body.data.map((p) => p.id),
    [a.id],
  );
  for (const q of ["%", "%' OR TRUE --", "_nonexistent_"]) {
    const result = await list({ q });
    assert.equal(result.status, 200);
    assert.equal(result.body.meta.total, 0);
  }
});
test("category parent filtering includes descendants and hidden branches disappear", async () => {
  const r = await list({ category: category.slug });
  assert.equal(r.body.meta.total, 4);
  const narrowed = await list({ category: child.slug });
  assert.equal(narrowed.body.meta.total, 2);
  await db.category.update({
    where: { id: category.id },
    data: { active: false },
  });
  try {
    const hidden = await list({});
    assert.equal(hidden.body.meta.total, 0);
    assert.equal(
      (await request(app).get("/api/v1/products/" + a.slug)).status,
      404,
    );
    const categories = await request(app).get("/api/v1/categories");
    assert.ok(!categories.body.data.some((row) => row.id === child.id));
  } finally {
    await db.category.update({
      where: { id: category.id },
      data: { active: true },
    });
  }
});
test("draft, archived, inactive brands and products without active SKUs are private", async () => {
  for (const status of ["draft", "archived"]) {
    await db.product.update({ where: { id: c.id }, data: { status } });
    assert.equal(
      (await request(app).get("/api/v1/products/" + c.slug)).status,
      404,
    );
  }
  await db.product.update({ where: { id: c.id }, data: { status: "active" } });
  await db.sku.update({ where: { id: sc.id }, data: { active: false } });
  assert.equal(
    (await request(app).get("/api/v1/products/" + c.slug)).status,
    404,
  );
  await db.sku.update({ where: { id: sc.id }, data: { active: true } });
  await db.brand.update({ where: { id: brand.id }, data: { active: false } });
  try {
    assert.equal((await list({})).body.meta.total, 0);
  } finally {
    await db.brand.update({ where: { id: brand.id }, data: { active: true } });
  }
});
test("detail exposes public gallery, structured specs and availability without raw stock", async () => {
  const r = await request(app).get("/api/v1/products/" + a.slug);
  assert.equal(r.status, 200);
  const p = r.body.data;
  assert.equal(p.images.length, 2);
  assert.equal(p.skus.length, 2);
  assert.equal(p.skus[0].maxPurchasableQuantity, 5);
  assert.equal(p.skus[0].warrantyMonths, 24);
  assert.equal(p.skus[0].specifications[0].value, 16);
  for (const forbidden of [
    "balances",
    "onHand",
    "reserved",
    "sourceId",
    "passwordHash",
  ])
    assert.equal(JSON.stringify(p).includes('"' + forbidden + '"'), false);
  const related = await request(app).get(
    "/api/v1/products/" + a.slug + "/related",
  );
  assert.equal(related.status, 200);
  assert.ok(related.body.data.some((p) => p.id === b.id));
  assert.ok(related.body.data.every((p) => p.id !== a.id));
});
test("price and stock changes are read from database; inactive warehouses do not count", async () => {
  await db.sku.update({ where: { id: sc.id }, data: { price: 1234n } });
  let r = await request(app).get("/api/v1/products/" + c.slug);
  assert.equal(r.body.data.priceFrom, 1234);
  assert.equal(r.body.data.availability, "out_of_stock");
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: sc.id, onHand: 4, reserved: 1 },
  });
  r = await request(app).get("/api/v1/products/" + c.slug);
  assert.equal(r.body.data.skus[0].maxPurchasableQuantity, 3);
  await db.warehouse.update({
    where: { id: warehouse.id },
    data: { active: false },
  });
  try {
    assert.equal(
      (await request(app).get("/api/v1/products/" + c.slug)).body.data
        .availability,
      "out_of_stock",
    );
  } finally {
    await db.warehouse.update({
      where: { id: warehouse.id },
      data: { active: true },
    });
  }
});
test("bundle stock follows limiting component and never creates bundle inventory", async () => {
  let r = await request(app).get("/api/v1/products/" + bundle.slug);
  assert.equal(r.body.data.skus[0].maxPurchasableQuantity, 2);
  await db.sku.update({ where: { id: sb.id }, data: { active: false } });
  try {
    r = await request(app).get("/api/v1/products/" + bundle.slug);
    assert.equal(r.body.data.availability, "out_of_stock");
  } finally {
    await db.sku.update({ where: { id: sb.id }, data: { active: true } });
  }
});
test("invalid catalog requests return field errors and cannot inject sorting", async () => {
  for (const query of [
    { sort: "price; DROP TABLE" },
    { pageSize: 101 },
    { page: 0 },
    { minPrice: 100, maxPrice: 1 },
    { q: "x".repeat(201) },
    { page: ["1", "2"] },
    { unexpected: 1 },
  ]) {
    const r = await list(query);
    assert.equal(r.status, 422, JSON.stringify(query));
    assert.equal(r.body.error.code, "VALIDATION_ERROR");
    assert.ok(r.body.error.fields.length);
  }
});
test("storefront honors active/start/end dates and excludes hidden deal products", async () => {
  const now = Date.now();
  const data = {
    title: "Schedule " + key,
    imageKey: "/assets/development-hero.svg",
    target: "/catalog",
    slot: "hero",
    active: true,
  };
  await db.banner.createMany({
    data: [
      {
        ...data,
        code: "visible-" + key,
        startsAt: new Date(now - 60000),
        endsAt: new Date(now + 60000),
      },
      { ...data, code: "future-" + key, startsAt: new Date(now + 600000) },
      { ...data, code: "expired-" + key, endsAt: new Date(now - 1000) },
      { ...data, code: "disabled-" + key, active: false },
    ],
  });
  const deal = await db.deal.create({
    data: {
      slug: "schedule-" + key,
      title: "Schedule deal " + key,
      active: true,
      products: {
        create: [
          { productId: a.id, sortOrder: 0 },
          { productId: b.id, sortOrder: 1 },
        ],
      },
    },
  });
  await db.product.update({ where: { id: b.id }, data: { status: "draft" } });
  try {
    const r = await request(app).get("/api/v1/storefront");
    assert.equal(r.status, 200);
    assert.ok(r.body.data.featuredCategories.every((c) => c.productCount > 0));
    const banners = r.body.data.banners.filter(
      (row) => row.title === data.title,
    );
    assert.equal(banners.length, 1);
    const visible = r.body.data.deals.find((row) => row.id === deal.id);
    assert.deepEqual(
      visible.products.map((row) => row.id),
      [a.id],
    );
    assert.ok(
      r.body.data.sections.every((section) => Array.isArray(section.products)),
    );
  } finally {
    await db.product.update({
      where: { id: b.id },
      data: { status: "active" },
    });
  }
});
