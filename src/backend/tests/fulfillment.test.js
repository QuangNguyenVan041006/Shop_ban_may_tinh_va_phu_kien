import { test } from "node:test";
import assert from "node:assert/strict";
import {
  verifyWebhook,
  carrierDate,
  carrierStatus,
  viettelPost,
} from "../services/viettelpost-service.js";
import { warrantyEnd } from "../services/aftersales-service.js";
test("carrier tokens use configured constant-time comparison and dates validate calendar/Hanoi timezone", () => {
  const config = { VTP_WEBHOOK_SECRET: "a".repeat(32) };
  assert.equal(verifyWebhook(config, "a".repeat(32)), true);
  assert.equal(verifyWebhook(config, "a".repeat(31)), false);
  assert.equal(verifyWebhook({}, "x"), false);
  assert.equal(
    carrierDate("01/01/2025 07:00:00").toISOString(),
    "2025-01-01T00:00:00.000Z",
  );
  assert.throws(() => carrierDate("31/02/2025 07:00:00"));
  assert.throws(() => carrierDate("2025-01-01"));
  assert.equal(carrierStatus(501), "delivered");
  assert.equal(carrierStatus(999), null);
});
test("warranty expiry clamps month ends instead of rolling into next month", () => {
  assert.equal(
    warrantyEnd("2024-02-29T00:00:00Z", 12).toISOString(),
    "2025-02-28T00:00:00.000Z",
  );
  assert.equal(
    warrantyEnd("2025-01-31T00:00:00Z", 1).toISOString(),
    "2025-02-28T00:00:00.000Z",
  );
});
test("disabled carrier configuration never calls the network", async () => {
  let called = false;
  await assert.rejects(
    () =>
      viettelPost({ VTP_ENABLED: false }, async () => {
        called = true;
      }).call("/v2/order/createOrder", {}),
    (e) => e.code === "CARRIER_NOT_CONFIGURED",
  );
  assert.equal(called, false);
});
