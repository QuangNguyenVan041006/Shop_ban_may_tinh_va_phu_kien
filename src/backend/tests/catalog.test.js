import test from "node:test";
import assert from "node:assert/strict";
import { validate } from "../validators/common.js";
import { productQuerySchema } from "../validators/catalog.js";
import { skuAvailability } from "../services/catalog-service.js";
import { mediaUrl, internalTarget } from "../services/media-service.js";
test("catalog query strictly validates sort, ranges, page size, duplicate values and unknown fields", () => {
  assert.equal(validate(productQuerySchema, {}).pageSize, 20);
  for (const query of [
    { sort: "price; DROP TABLE" },
    { minPrice: "200", maxPrice: "100" },
    { pageSize: "101" },
    { page: "0" },
    { page: ["1"] },
    { maxPrice: "" },
    { minPrice: "1.5" },
    { category: "../hidden" },
    { unrecognized: "value" },
  ])
    assert.throws(
      () => validate(productQuerySchema, query),
      (e) => e.status === 422,
    );
  assert.equal(
    validate(productQuerySchema, {
      minPrice: "0",
      maxPrice: "9007199254740991",
    }).minPrice,
    0,
  );
});
test("stock availability subtracts reservations and caps purchasable quantity", () => {
  const value = {
    active: true,
    kind: "stocked",
    balances: [
      { onHand: 10, reserved: 3 },
      { onHand: 4, reserved: 2 },
    ],
  };
  assert.deepEqual(skuAvailability(value), {
    availability: "in_stock",
    maxPurchasableQuantity: 9,
  });
  assert.equal(
    skuAvailability({ ...value, active: false }).availability,
    "unavailable",
  );
  assert.equal(
    skuAvailability({ ...value, balances: [] }).availability,
    "out_of_stock",
  );
  assert.equal(
    skuAvailability({ ...value, balances: [{ onHand: 1000, reserved: 0 }] })
      .maxPurchasableQuantity,
    99,
  );
});
test("bundle availability uses limiting component and never claims compatibility or separate stock", () => {
  const component = (quantity) => ({
    active: true,
    product: { status: "active" },
    balances: [{ onHand: quantity, reserved: 0 }],
  });
  const bundle = {
    active: true,
    kind: "bundle",
    components: [
      { quantity: 2, component: component(7) },
      { quantity: 1, component: component(2) },
    ],
  };
  assert.equal(skuAvailability(bundle).maxPurchasableQuantity, 2);
  assert.equal(
    skuAvailability({ ...bundle, components: [] }).availability,
    "unavailable",
  );
  bundle.components[1].component.active = false;
  assert.equal(skuAvailability(bundle).availability, "out_of_stock");
});
test("media and banner links reject external URLs, traversal and unsafe targets", () => {
  assert.equal(mediaUrl("/assets/a.svg"), "/assets/a.svg");
  assert.equal(mediaUrl("/media/a%20b.webp"), "/media/a%20b.webp");
  for (const key of [
    "https://external.invalid/a.jpg",
    "/assets/../secret",
    "/assets/%2e%2e/secret",
    "javascript:alert(1)",
    "/assets/a\\b.jpg",
  ])
    assert.equal(mediaUrl(key), null);
  assert.equal(
    internalTarget("/catalog?category=cpu"),
    "/catalog?category=cpu",
  );
  for (const value of [
    "https://external.invalid",
    "//external.invalid",
    "/\\external.invalid",
    "javascript:alert(1)",
    "/%5cexternal.invalid",
    "/%2fexternal.invalid",
  ])
    assert.equal(internalTarget(value), null);
});
