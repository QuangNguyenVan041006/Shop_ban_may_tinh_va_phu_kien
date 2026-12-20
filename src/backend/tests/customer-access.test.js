import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { customerAccess } from "../middlewares/customer-access.js";

const privateRequests = [
  ["get", "/cart"],
  ["post", "/cart/items"],
  ["patch", "/cart/items/id"],
  ["delete", "/cart"],
  ["post", "/checkout/quote"],
  ["post", "/orders"],
  ["get", "/orders/id/payment"],
  ["post", "/orders/id/cancel"],
  ["post", "/orders/id/service-cases"],
  ["post", "/guest-order-access/request"],
  ["post", "/guest-order-access/verify"],
  ["get", "/payments/by-reference/REF"],
  ["put", "/favorites/id"],
  ["post", "/reviews"],
  ["post", "/compare"],
  ["get", "/builds"],
  ["post", "/builds"],
  ["post", "/builds/cart"],
  ["post", "/CART/items"],
  ["get", "/Orders/id"],
];
function application(session) {
  const app = express();
  app.use(customerAccess({ find: async () => session }));
  app.use((req, res) => res.json({ userId: req.user?.id || null }));
  app.use((error, req, res, next) =>
    res.status(error.status || 500).json({ code: error.code }),
  );
  return app;
}
test("guest sessions and missing sessions cannot access any shopping tools", async () => {
  for (const session of [null, { kind: "guest", userId: null }]) {
    const app = application(session);
    for (const [method, path] of privateRequests) {
      const response = await request(app)[method](path);
      assert.equal(response.status, 401, method + " " + path);
      assert.equal(response.body.code, "UNAUTHENTICATED");
    }
  }
});
test("authenticated customer reaches tools while route-specific ownership checks remain downstream", async () => {
  const app = application({
    userId: "customer-id",
    user: { id: "customer-id" },
    kind: "user",
  });
  for (const [method, path] of privateRequests) {
    const response = await request(app)[method](path);
    assert.equal(response.status, 200, method + " " + path);
    assert.equal(response.body.userId, "customer-id");
  }
});
test("browsing, authentication and external payment/shipping callbacks remain outside customer gate", async () => {
  const app = application(null);
  for (const [method, path] of [
    ["get", "/products"],
    ["get", "/products/keyboard/reviews"],
    ["get", "/categories"],
    ["get", "/builds/options"],
    ["post", "/builds/validate"],
    ["post", "/builds/quote"],
    ["post", "/builds/quote/pdf"],
    ["get", "/builds/shared/public-token"],
    ["get", "/storefront"],
    ["get", "/search/suggestions"],
    ["get", "/articles"],
    ["post", "/auth/login"],
    ["post", "/auth/register"],
    ["get", "/auth/csrf"],
    ["post", "/payment-webhooks/sepay"],
    ["post", "/webhooks/viettelpost"],
    ["get", "/admin/products"],
  ])
    assert.equal((await request(app)[method](path)).status, 200, path);
});
