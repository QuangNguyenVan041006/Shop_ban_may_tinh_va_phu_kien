import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentSettingsInput } from "../validators/payment-settings.js";
import {
  qrCheckoutConfigured,
  checkoutQrDetails,
} from "../services/qr-checkout-service.js";

const image = "/media/" + "a".repeat(64) + ".webp";
const input = {
  expectedVersion: 0,
  reason: "Test QR image",
  enabled: true,
  mode: "manual",
  qrImageKey: image,
  memoPrefix: "PC",
  onlineHoldSeconds: 900,
};
test("manual QR settings require an uploaded-image path, not bank credentials or secrets", () => {
  assert.equal(paymentSettingsInput.safeParse(input).success, true);
  for (const invalid of [
    { ...input, qrImageKey: undefined },
    { ...input, qrImageKey: "https://other.test/qr.png" },
    { ...input, qrImageKey: "/media/../secret" },
    { ...input, apiToken: "not-used-sepay-token" },
  ])
    assert.equal(paymentSettingsInput.safeParse(invalid).success, false);
  assert.equal(
    paymentSettingsInput.safeParse({
      ...input,
      enabled: false,
      qrImageKey: undefined,
    }).success,
    true,
  );
  assert.equal(
    paymentSettingsInput.safeParse({ ...input, mode: "sepay" }).success,
    false,
  );
});
test("manual QR displays the immutable order image and never claims payment success", () => {
  const config = {
    PAYMENT_MODE: "manual",
    MANUAL_QR_ENABLED: true,
    MANUAL_QR_IMAGE_KEY: image,
  };
  assert.equal(qrCheckoutConfigured(config), true);
  assert.equal(
    qrCheckoutConfigured({ ...config, MANUAL_QR_ENABLED: false }),
    false,
  );
  const p = {
    provider: "manual_qr",
    qrImageKey: image,
    reference: "PC123",
    amount: 100000n,
    expiresAt: new Date(),
    status: "pending",
  };
  const result = checkoutQrDetails(
    { MANUAL_QR_IMAGE_KEY: "/different.webp" },
    p,
  );
  assert.equal(result.qrImageUrl, image);
  assert.equal(result.content, p.reference);
  assert.equal(result.confirmationMode, "manual");
  assert.equal(p.status, "pending");
});
