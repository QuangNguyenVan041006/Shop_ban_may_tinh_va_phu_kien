import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { pcAdvisorQuery } from "../validators/pc-advisor.js";
import { assessPc, pcFacts } from "../services/pc-advisor-rules.js";
import { recommendPcs } from "../services/pc-advisor-service.js";
import { pcAdvisorRoutes } from "../routes/pc-advisor.js";
import { customerAccess } from "../middlewares/customer-access.js";
const specs = (
  cpu = "CPU 8 nhân 16 luồng",
  ram = "32GB DDR4",
  ssd = "SSD 1TB NVMe",
  gpu = "NVIDIA RTX 4060 8GB",
) => [
  { code: "ref_cpu", value: cpu },
  { code: "ref_ram", value: ram },
  { code: "ref_o_cung", value: ssd },
  ...(gpu ? [{ code: "ref_vga", value: gpu }] : []),
];
test("five purpose rules use declared facts, not product names or model benchmarks", () => {
  for (const purpose of ["office", "programming", "gaming", "design", "video"])
    assert.equal(assessPc(specs(), purpose).status, "matched");
  assert.equal(
    assessPc(specs(undefined, "8GB", undefined, null), "programming").status,
    "below_requirements",
  );
  assert.equal(
    assessPc(specs(undefined, undefined, undefined, null), "gaming").status,
    "insufficient_data",
  );
  assert.equal(assessPc([], "office").status, "insufficient_data");
  assert.equal(
    pcFacts(specs("Core i7 14700K", undefined, undefined, null)).cores,
    null,
  );
  assert.equal(pcFacts(specs(undefined, "16GB + 16GB")).ramGB, null);
  assert.equal(pcFacts(specs(undefined, undefined, "HDD 1TB")).ssdGB, null);
  assert.equal(pcFacts(specs(undefined, "-16GB")).ramGB, null);
  assert.equal(pcFacts(specs("CPU -8 nhân")).cores, null);
  assert.equal(
    pcFacts(specs(undefined, undefined, undefined, "Radeon 780M 8GB shared"))
      .gpuGB,
    null,
  );
  assert.equal(
    assessPc(specs(undefined, undefined, undefined, null), "programming")
      .status,
    "matched",
  );
});
test("budget validation rejects reversed, negative, nonfinite, fraction and unknown-purpose inputs", () => {
  const input = {
    purpose: "programming",
    minPrice: "15000000",
    maxPrice: "25000000",
  };
  assert.equal(pcAdvisorQuery.parse(input).minPrice, 15000000);
  for (const change of [
    { minPrice: "26000000" },
    { minPrice: "-1" },
    { maxPrice: "" },
    { maxPrice: "1e10" },
    { maxPrice: Infinity },
    { maxPrice: 2.5 },
    { purpose: "anything" },
    { maxPrice: 1000000001 },
  ])
    assert.equal(
      pcAdvisorQuery.safeParse({ ...input, ...change }).success,
      false,
    );
  assert.equal(
    pcAdvisorQuery.safeParse({ ...input, minPrice: "25000000" }).success,
    true,
  );
});
function fixture() {
  const categories = [
    { id: "pc", slug: "pc-gaming", parentId: null },
    { id: "pc-child", slug: "pc-special", parentId: "pc" },
    { id: "hidden", slug: "pc-workstation", parentId: null },
    { id: "keyboard", slug: "ban-phim", parentId: null },
  ];
  const visible = ["pc", "pc-child", "keyboard"];
  const sku = (id, price, changes = {}) => ({
    id,
    active: true,
    kind: "stocked",
    price: BigInt(price),
    specifications: specs(),
    balances: [{ onHand: 3, reserved: 0 }],
    components: [],
    images: [],
    product: {
      id: "product-" + id,
      slug: "pc-" + id,
      name: "PC " + id,
      status: "active",
      brand: { active: true },
      categoryId: "pc",
      images: [],
    },
    ...changes,
  });
  const rows = [
    sku("good", 20000000),
    sku("cheaper", 18000000),
    sku("out", 19000000, { balances: [{ onHand: 2, reserved: 2 }] }),
    sku("missing", 20000000, { specifications: [] }),
    sku("draft", 20000000),
    sku("brand", 20000000),
    sku("hidden", 20000000),
    sku("inactive", 20000000, { active: false }),
    sku("keyboard", 20000000),
    sku("under", 14000000),
    sku("over", 26000000),
    sku("variant", 22000000),
    sku("bundle", 21000000, { kind: "bundle", components: [] }),
  ];
  rows.find((s) => s.id === "draft").product.status = "draft";
  rows.find((s) => s.id === "brand").product.brand.active = false;
  rows.find((s) => s.id === "hidden").product.categoryId = "hidden";
  rows.find((s) => s.id === "keyboard").product.categoryId = "keyboard";
  rows.find((s) => s.id === "variant").product = rows.find(
    (s) => s.id === "good",
  ).product;
  const tx = {
    $queryRaw: async () => visible.map((id) => ({ id })),
    category: { findMany: async () => categories },
    sku: {
      findMany: async ({ where }) =>
        rows.filter(
          (s) =>
            where.product.categoryId.in.includes(s.product.categoryId) &&
            s.price >= where.price.gte &&
            s.price <= where.price.lte,
        ),
    },
  };
  return { $transaction: async (callback) => callback(tx) };
}
test("recommendations reuse publication, brand, category, SKU, stock and bundle gates; prices are variant-specific", async () => {
  const result = await recommendPcs(fixture(), {
    purpose: "programming",
    minPrice: 15000000,
    maxPrice: 25000000,
    page: 1,
  });
  assert.deepEqual(
    result.items.map((s) => s.skuId),
    ["cheaper", "good"],
  );
  assert.equal(result.meta.insufficientDataCount, 1);
  assert.equal(result.items[1].price, 20000000);
  const empty = await recommendPcs(fixture(), {
    purpose: "office",
    minPrice: 1,
    maxPrice: 2,
    page: 1,
  });
  assert.equal(empty.items.length, 0);
});
test("public advisor is accessible without an account", async () => {
  const app = express();
  app.use(customerAccess({}));
  pcAdvisorRoutes(app, fixture());
  const response = await request(app).get(
    "/pc-advisor?purpose=programming&minPrice=15000000&maxPrice=25000000",
  );
  assert.equal(response.status, 200);
  assert.equal(response.body.data.items.length, 2);
});
