import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  createOperationalMetrics,
  opsGuard,
} from "../services/operations-service.js";
import { requestContext } from "../middlewares/request-context.js";
import { createQuote, createCodOrder } from "../services/checkout-service.js";
import { fingerprint } from "../services/checkout-policy-service.js";
test("metrics have bounded status labels and never expose URL tokens or query values", () => {
  const metrics = createOperationalMetrics(),
    res = new EventEmitter();
  res.statusCode = 200;
  metrics.middleware(
    { path: "/builds/shared/private-token?secret=private" },
    res,
    () => {},
  );
  res.emit("finish");
  const text = metrics.render();
  assert.match(text, /status="2xx"} 1/);
  assert.doesNotMatch(text, /private|secret|shared/);
  assert.match(text, /le="\+Inf"} 1/);
});
test("request logs use route templates instead of bearer share tokens", () => {
  const logs = [],
    logger = { child: () => ({ info: (entry) => logs.push(entry) }) },
    req = {
      method: "GET",
      path: "/builds/shared/private-token",
      route: { path: "/builds/shared/:token" },
      baseUrl: "/api/v1",
    },
    res = new EventEmitter();
  res.set = () => {};
  res.statusCode = 200;
  requestContext(logger)(req, res, () => {});
  res.emit("finish");
  assert.equal(logs[0].path, "/api/v1/builds/shared/:token");
  assert.doesNotMatch(JSON.stringify(logs), /private-token/);
});
test("operations token fails closed and accepts only exact configured bearer token", () => {
  const middleware = opsGuard({ OPS_TOKEN: "x".repeat(40) });
  assert.throws(
    () => middleware({ get: () => undefined }, {}, () => {}),
    (e) => e.status === 404,
  );
  assert.throws(
    () => middleware({ get: () => "Bearer " + "y".repeat(40) }, {}, () => {}),
    (e) => e.status === 404,
  );
  let next = false;
  middleware(
    { get: () => "Bearer " + "x".repeat(40) },
    {},
    () => (next = true),
  );
  assert.equal(next, true);
});
test("paused checkout refuses a new quote before touching cart or inventory", async () => {
  await assert.rejects(
    () => createQuote({}, { SHOP_CHECKOUT_ENABLED: false }, {}, {}),
    (e) => e.code === "CHECKOUT_PAUSED",
  );
});
test("paused checkout still returns an already committed idempotent order response", async () => {
  const input = { quoteId: "test-quote" },
    response = { id: "already-created" },
    tx = {
      $executeRawUnsafe: async () => 0,
      idempotencyRecord: {
        findUnique: async () => ({ requestHash: fingerprint(input), response }),
      },
    },
    db = { $transaction: async (fn) => fn(tx) };
  assert.deepEqual(
    await createCodOrder(
      db,
      { SHOP_CHECKOUT_ENABLED: false },
      { userId: "test-user" },
      input,
      "key",
    ),
    { data: response, replayed: true },
  );
  tx.idempotencyRecord.findUnique = async () => null;
  await assert.rejects(
    () =>
      createCodOrder(
        db,
        { SHOP_CHECKOUT_ENABLED: false },
        { userId: "test-user" },
        input,
        "other-key",
      ),
    (e) => e.code === "CHECKOUT_PAUSED",
  );
});
