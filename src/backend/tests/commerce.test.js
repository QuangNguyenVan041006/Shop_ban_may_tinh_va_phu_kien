import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutPolicySchema } from "../validators/commerce.js";
import {
  shippingFee,
  checkedMoney,
} from "../services/checkout-policy-service.js";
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
