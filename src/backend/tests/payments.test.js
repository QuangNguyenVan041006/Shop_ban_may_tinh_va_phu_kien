import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  verifySepayWebhook,
  normalizeWebhook,
  normalizeApiTransfer,
  bankDate,
  qrDetails,
  sepayGet,
} from "../services/sepay-service.js";
import {
  sealPaymentSecrets,
  openPaymentSecrets,
} from "../services/payment-settings-service.js";
import { discountedLines } from "../services/promotion-service.js";
test("SePay HMAC verifies original bytes, rejects tampering/expired timestamps and enforces selected auth mode", () => {
  const c = {
      SEPAY_WEBHOOK_SECRET:
        "payment-webhook-secret-with-more-than-32-characters",
      SEPAY_WEBHOOK_AUTH: "hmac",
    },
    ts = String(Math.floor(Date.now() / 1000)),
    raw = Buffer.from('{ "id": 10, "content": "PC123" }'),
    signature =
      "sha256=" +
      createHmac("sha256", c.SEPAY_WEBHOOK_SECRET)
        .update(ts + ".")
        .update(raw)
        .digest("hex"),
    headers = { "x-sepay-signature": signature, "x-sepay-timestamp": ts };
  assert.equal(verifySepayWebhook(c, headers, raw), true);
  assert.equal(
    verifySepayWebhook(c, headers, Buffer.from('{"id":10,"content":"PC123"}')),
    false,
  );
  assert.equal(verifySepayWebhook(c, headers, raw, Date.now() + 301000), false);
  assert.equal(
    verifySepayWebhook(
      c,
      { authorization: "Apikey " + c.SEPAY_WEBHOOK_SECRET },
      raw,
    ),
    false,
  );
  assert.equal(
    verifySepayWebhook(
      { ...c, SEPAY_WEBHOOK_AUTH: "apikey" },
      { authorization: "Apikey " + c.SEPAY_WEBHOOK_SECRET },
      raw,
    ),
    true,
  );
});
test("bank transaction normalization refuses fractional amounts/bad dates and excludes accumulated balances", () => {
  const t = normalizeWebhook({
    id: 123,
    gateway: "ACB",
    transactionDate: "2025-01-01 07:00:00",
    accountNumber: "00012345",
    content: "PCABCD",
    transferType: "in",
    transferAmount: 1000,
    accumulated: 999999,
  });
  assert.equal(t.providerId, "123");
  assert.equal(t.amount, 1000n);
  assert.equal(t.accumulated, undefined);
  assert.equal(t.transactionDate.toISOString(), "2025-01-01T00:00:00.000Z");
  assert.throws(() => bankDate("2025-02-31 07:00:00"));
  assert.throws(() =>
    normalizeWebhook({
      id: 1,
      gateway: "ACB",
      transactionDate: "2025-01-01 07:00:00",
      accountNumber: "00012345",
      content: "PC",
      transferType: "in",
      transferAmount: 1.5,
    }),
  );
  assert.equal(
    normalizeApiTransfer({
      id: "abc",
      bank_brand_name: "ACB",
      transaction_date: "2025-01-01 07:00:00",
      account_number: "00012345",
      transaction_content: "PC",
      amount_in: "1000.00",
      amount_out: "0.00",
    }).amount,
    1000n,
  );
});
test("payment settings are nonce-randomized authenticated ciphertext scoped to the environment key", () => {
  const c = { SESSION_SECRET: "x".repeat(64) },
    secrets = { apiToken: "test-token", webhookSecret: "test-secret" },
    one = sealPaymentSecrets(c, secrets),
    two = sealPaymentSecrets(c, secrets);
  assert.notEqual(one, two);
  assert.equal(one.includes(secrets.apiToken), false);
  assert.deepEqual(openPaymentSecrets(c, one), secrets);
  assert.throws(() =>
    openPaymentSecrets({ SESSION_SECRET: "y".repeat(64) }, one),
  );
  assert.throws(() => openPaymentSecrets(c, one.slice(0, -3) + "abc"));
});
test("QR details take immutable bank/amount/memo from the payment and refuse disabled collection", () => {
  const c = {
      SEPAY_ENABLED: true,
      SEPAY_ENV: "sandbox",
      SEPAY_ACCOUNT_NUMBER: "00012345",
      SEPAY_BANK_CODE: "ACB",
      SEPAY_API_TOKEN: "test",
      SEPAY_WEBHOOK_SECRET: "test",
    },
    p = {
      environment: "sandbox",
      accountNumber: "00012345",
      bankCode: "ACB",
      accountHolder: "TEST SHOP",
      amount: 123456n,
      reference: "PC1234567890ABCDEF",
      expiresAt: new Date(),
    };
  const q = qrDetails(c, p),
    url = new URL(q.qrImageUrl);
  assert.equal(url.origin, "https://vietqr.app");
  assert.equal(url.searchParams.get("amount"), "123456");
  assert.equal(url.searchParams.get("des"), p.reference);
  assert.throws(() => qrDetails({ ...c, SEPAY_ENABLED: false }, p));
});
test("promotion allocation preserves integer VND and exact totals across fractional proportional shares", () => {
  const lines = [
      { skuId: "a", lineTotal: 101 },
      { skuId: "b", lineTotal: 202 },
      { skuId: "c", lineTotal: 5 },
    ],
    result = discountedLines(lines, { eligibleSkuIds: ["a", "b"] }, 100);
  assert.equal(
    result.reduce((n, l) => n + l.discountTotal, 0),
    100,
  );
  assert.equal(
    result.reduce((n, l) => n + l.lineTotal, 0),
    208,
  );
  assert.equal(result[2].discountTotal, 0);
  assert.ok(
    result.every((l) => Number.isInteger(l.lineTotal) && l.lineTotal >= 0),
  );
});
test("SePay API uses a fixed environment origin, does not follow redirects and masks remote failures", async () => {
  const cfg = { SEPAY_ENV: "sandbox", SEPAY_API_TOKEN: "not-real" };
  const r = await sepayGet(
    cfg,
    "/transactions",
    { q: "PC123" },
    async (url, opts) => {
      assert.equal(new URL(url).origin, "https://userapi-sandbox.sepay.vn");
      assert.equal(opts.redirect, "error");
      assert.equal(opts.headers.Authorization, "Bearer not-real");
      return new Response(JSON.stringify({ status: "success", data: [] }));
    },
  );
  assert.deepEqual(r.data, []);
  await assert.rejects(
    () =>
      sepayGet(cfg, "/transactions", {}, async () => {
        throw Error("secret must not escape");
      }),
    (e) => !e.message.includes("secret"),
  );
});
