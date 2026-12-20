import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { requireOrderOwner } from "../services/customer-order-access.js";
import { customerOrderRoutes } from "../routes/customer-orders.js";
import { requireUser } from "../middlewares/security.js";

test("only the signed-in owner can access order actions", () => {
  const order = { userId: "owner" };
  assert.equal(requireOrderOwner({ userId: "owner" }, order), "owner");
  for (const session of [null, { userId: null }, { userId: "other" }])
    assert.throws(
      () => requireOrderOwner(session, order),
      (error) => error.status === 404,
    );
  assert.throws(
    () => requireOrderOwner({ userId: "owner" }, { userId: null }),
    (error) => error.status === 404,
  );
});

test("order detail filters by account and ignores legacy guest access cookies", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  let where;
  let owner = "customer";
  const sessions = {
    find: async () => ({ userId: "customer", user: { id: "customer" } }),
  };
  const db = {
    order: {
      findFirst: async (input) => {
        where = input.where;
        return where.userId === owner
          ? { id, userId: owner, items: [], history: [] }
          : null;
      },
    },
  };
  const app = express(),
    router = express.Router();
  customerOrderRoutes(router, db, sessions, { auth: requireUser(sessions) });
  app.use(router);
  app.use((error, req, res, next) =>
    res.status(error.status || 500).json({ code: error.code }),
  );
  assert.equal((await request(app).get("/orders/" + id)).status, 200);
  assert.deepEqual(where, { id, userId: "customer" });
  owner = "other-customer";
  assert.equal(
    (
      await request(app)
        .get("/orders/" + id)
        .set("Cookie", "pcshop_order_access=old-token")
    ).status,
    404,
  );
  owner = null;
  assert.equal((await request(app).get("/orders/" + id)).status, 404);
  for (const path of [
    "/guest-order-access/request",
    "/guest-order-access/verify",
    "/orders/" + id + "/claim",
  ])
    assert.equal((await request(app).post(path)).status, 404);
});

test("order list and pagination total are scoped to each authenticated account", async () => {
  const rows = [
    { id: "a-1", userId: "a" },
    { id: "b-1", userId: "b" },
    { id: "a-2", userId: "a" },
  ];
  const filters = [];
  const db = {
    order: {
      findMany: async ({ where }) => {
        filters.push(where);
        return rows.filter((o) => o.userId === where.userId);
      },
      count: async ({ where }) => {
        filters.push(where);
        return rows.filter((o) => o.userId === where.userId).length;
      },
    },
    $transaction: async (queries) => Promise.all(queries),
  };
  const sessions = {
    find: async (req) => ({
      userId: req.get("X-Test-User"),
      user: { id: req.get("X-Test-User") },
    }),
  };
  const app = express(),
    router = express.Router();
  customerOrderRoutes(router, db, sessions, { auth: requireUser(sessions) });
  app.use(router);
  app.use((error, req, res, next) =>
    res.status(error.status || 500).json({ code: error.code }),
  );
  for (const [user, total] of [
    ["a", 2],
    ["b", 1],
  ]) {
    const r = await request(app).get("/orders").set("X-Test-User", user);
    assert.equal(r.status, 200);
    assert.equal(r.body.meta.total, total);
    assert.deepEqual(
      r.body.data.map((o) => o.id),
      rows.filter((o) => o.userId === user).map((o) => o.id),
    );
    assert.deepEqual(filters.splice(0), [{ userId: user }, { userId: user }]);
  }
  assert.equal(
    (await request(app).get("/orders?userId=b").set("X-Test-User", "a")).status,
    422,
  );
});
