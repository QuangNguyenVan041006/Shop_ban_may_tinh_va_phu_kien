import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutPolicySchema } from "../validators/commerce.js";
import {
  shippingFee,
  checkedMoney,
  allowsTestCheckoutPolicy,
  checkoutPolicyReady,
} from "../services/checkout-policy-service.js";
test("sample checkout policy is limited to tests or explicitly local development databases", () => {
  assert.equal(allowsTestCheckoutPolicy({ NODE_ENV: "test" }), true);
  assert.equal(
    allowsTestCheckoutPolicy({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:password@localhost:15432/pcshop_dev",
    }),
    true,
  );
  for (const config of [
    { NODE_ENV: "development" },
    {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:password@localhost/pcshop_dev",
    },
    {
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:password@remote.example/pcshop_dev",
    },
    {
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:password@localhost/pcshop_prod",
    },
  ])
    assert.equal(allowsTestCheckoutPolicy(config), false);
  assert.equal(checkoutPolicyReady(null, { NODE_ENV: "test" }), false);
  assert.equal(
    checkoutPolicyReady(
      { testOnly: false, configuration: {} },
      { NODE_ENV: "test" },
    ),
    false,
  );
});
test("checkout policy requires explicit rates, money integers, hold time and COD maximum", () => {
  const p = {
    version: "test",
    currency: "VND",
    taxMode: "included",
    quoteTtlSeconds: 300,
    codHoldSeconds: 900,
    codMaxAmount: 10000000,
    assemblyFee: 0,
    shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
  };
  assert.equal(checkoutPolicySchema.safeParse(p).success, true);
  for (const invalid of [
    { ...p, codHoldSeconds: 0 },
    { ...p, codMaxAmount: undefined },
    { ...p, shippingRates: [] },
    { ...p, shippingRates: [{ provinceName: "Hà Nội", fee: null }] },
    { ...p, assemblyFee: 0.5 },
    { ...p, taxMode: "guess" },
  ])
    assert.equal(checkoutPolicySchema.safeParse(invalid).success, false);
  assert.throws(() => checkedMoney(Number.MAX_SAFE_INTEGER + 1));
  assert.throws(() => checkedMoney(-1));
});
test("shipping uses configured ward override and refuses unconfigured destinations", () => {
  const p = {
    shippingRates: [
      { provinceName: "Hà Nội", fee: 30000 },
      { provinceName: "Hà Nội", wardNames: ["Cầu Giấy"], fee: 20000 },
    ],
  };
  assert.equal(
    shippingFee(p, { provinceName: "Thành phố Hà Nội", wardName: "Cầu Giấy" }),
    20000,
  );
  assert.equal(
    shippingFee(p, { provinceName: "ha noi", wardName: "Khác" }),
    30000,
  );
  assert.throws(
    () => shippingFee(p, { provinceName: "Unknown", wardName: "Unknown" }),
    (e) => e.code === "SHIPPING_UNAVAILABLE",
  );
});

test("commerce transactions retry database concurrency conflicts but do not retry permanent failures", async () => {
  const { commerceTransaction } =
    await import("../services/checkout-service.js");
  let attempts = 0;
  const db = {
    $transaction: async () => {
      attempts++;
      if (attempts < 3)
        throw Object.assign(new Error("conflict"), {
          code: "P2010",
          meta: { code: "40P01" },
        });
      return "committed";
    },
  };
  assert.equal(await commerceTransaction(db, () => {}), "committed");
  assert.equal(attempts, 3);
  attempts = 0;
  await assert.rejects(() =>
    commerceTransaction(
      {
        $transaction: async () => {
          attempts++;
          throw Object.assign(new Error("invalid"), { code: "P2003" });
        },
      },
      () => {},
    ),
  );
  assert.equal(attempts, 1);
});
