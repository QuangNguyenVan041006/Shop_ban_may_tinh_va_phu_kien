import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { seedDevelopment } from "../database/seed.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { hashToken, sessionService } from "../services/session-service.js";
import {
  csrfGuard,
  requireUser,
  requirePermission,
} from "../middlewares/security.js";
import { errorHandler } from "../middlewares/error-handler.js";
import { verifyPassword } from "../services/password-service.js";
const config = { ...getConfig(), NODE_ENV: "test", LOG_LEVEL: "silent" },
  db = createDatabase(config.DATABASE_URL);
const logger = createLogger(config),
  app = createApp({ db, config, logger });
const unique = randomBytes(6).toString("hex");
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.$connect();
  await seedDevelopment(db, "test");
  await db.rateLimitBucket.deleteMany();
});
after(async () => {
  await db.$disconnect();
});
test("live/readiness and request IDs reveal no database internals", async () => {
  const live = await request(app)
    .get("/api/v1/health")
    .set("X-Request-Id", "client-controlled");
  assert.equal(live.status, 200);
  assert.equal(live.body.data.status, "ok");
  assert.match(live.headers["x-request-id"], /^[0-9a-f-]{36}$/);
  assert.notEqual(live.headers["x-request-id"], "client-controlled");
  assert.equal(live.headers["x-powered-by"], undefined);
  assert.equal((await request(app).get("/api/v1/health/ready")).status, 200);
});
test("readiness accurately returns 503 when database cannot answer", async () => {
  const failed = createApp({
    db: {
      $queryRaw: async () => {
        throw Error("private-database-host");
      },
    },
    config,
    logger,
  });
  const r = await request(failed).get("/api/v1/health/ready");
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, "DATABASE_UNAVAILABLE");
  assert.equal(JSON.stringify(r.body).includes("private-database-host"), false);
});
test("errors normalize invalid JSON, oversized body and unknown routes", async () => {
  let r = await request(app)
    .post("/api/v1/missing")
    .set("Content-Type", "application/json")
    .send('{"password":');
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, "INVALID_JSON");
  r = await request(app)
    .post("/api/v1/missing")
    .send({ value: "x".repeat(70000) });
  assert.equal(r.status, 413);
  assert.equal(r.body.error.code, "PAYLOAD_TOO_LARGE");
  r = await request(app).get("/api/v1/missing");
  assert.equal(r.status, 404);
  assert.equal(r.body.error.code, "NOT_FOUND");
  assert.ok(r.body.error.requestId);
});
test("CORS only grants the configured frontend origin", async () => {
  const r = await request(app)
    .get("/api/v1/health")
    .set("Origin", config.APP_ORIGIN);
  assert.equal(r.status, 200);
  assert.equal(r.headers["access-control-allow-origin"], config.APP_ORIGIN);
  assert.equal(r.headers["access-control-allow-credentials"], "true");
  const denied = await request(app)
    .get("/api/v1/health")
    .set("Origin", "https://untrusted.invalid");
  assert.equal(denied.status, 403);
  assert.equal(denied.headers["access-control-allow-origin"], undefined);
});
test("guest CSRF creates one hashed session and supports repeated tabs", async () => {
  const agent = request.agent(app),
    before = await db.session.count();
  const first = await agent.get("/api/v1/auth/csrf"),
    second = await agent.get("/api/v1/auth/csrf");
  assert.equal(first.status, 200);
  assert.equal(first.body.data.csrfToken, second.body.data.csrfToken);
  assert.match(first.headers["set-cookie"][0], /HttpOnly/);
  assert.match(first.headers["set-cookie"][0], /SameSite=Lax/);
  assert.equal(await db.session.count(), before + 1);
  assert.equal((await agent.get("/api/v1/auth/me")).status, 401);
  const raw = first.headers["set-cookie"][0].split(";")[0].split("=")[1];
  const saved = await db.session.findUnique({
    where: { tokenHash: hashToken(raw, config.SESSION_SECRET) },
  });
  assert.ok(saved);
  assert.notEqual(saved.tokenHash, raw);
  assert.notEqual(saved.csrfHash, first.body.data.csrfToken);
  const sessions = sessionService(db, config);
  const probe = express();
  probe.use(express.json(), cookieParser());
  probe.post(
    "/probe",
    (req, res, next) => {
      req.log = logger;
      req.requestId = randomUUID();
      next();
    },
    csrfGuard(sessions),
    (req, res) => res.json({ data: { ok: true } }),
  );
  probe.use(errorHandler);
  const cookie = first.headers["set-cookie"][0].split(";")[0];
  assert.equal(
    (
      await request(probe)
        .post("/probe")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", first.body.data.csrfToken)
        .send({})
    ).status,
    200,
  );
  assert.equal(
    (
      await request(probe)
        .post("/probe")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", "bad")
        .send({})
    ).status,
    403,
  );
});
test("user session exports only public fields and revocation/blocked status works", async () => {
  const user = await db.user.create({
    data: {
      emailNormalized: unique + "@example.test",
      name: "Integration user",
      passwordHash: "not-a-real-password",
    },
  });
  const token = randomBytes(32).toString("base64url");
  const session = await db.session.create({
    data: {
      kind: "user",
      userId: user.id,
      tokenHash: hashToken(token, config.SESSION_SECRET),
      csrfHash: hashToken("csrf", config.SESSION_SECRET),
      expiresAt: new Date(Date.now() + 600000),
    },
  });
  const cookie = "pcshop_session=" + token;
  let r = await request(app).get("/api/v1/auth/me").set("Cookie", cookie);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.id, user.id);
  assert.equal(r.body.data.passwordHash, undefined);
  const probe = express();
  probe.use(cookieParser());
  probe.use((req, res, next) => {
    req.log = logger;
    req.requestId = randomUUID();
    next();
  });
  probe.get(
    "/admin",
    requireUser(sessionService(db, config)),
    requirePermission(db, "catalog.write"),
    (req, res) => res.json({ ok: true }),
  );
  probe.use(errorHandler);
  assert.equal(
    (await request(probe).get("/admin").set("Cookie", cookie)).status,
    403,
  );
  const role = await db.role.findUnique({ where: { code: "owner" } });
  await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
  assert.equal(
    (await request(probe).get("/admin").set("Cookie", cookie)).status,
    200,
  );
  await db.user.update({ where: { id: user.id }, data: { status: "blocked" } });
  assert.equal(
    (await request(app).get("/api/v1/auth/me").set("Cookie", cookie)).status,
    401,
  );
  await db.user.update({ where: { id: user.id }, data: { status: "active" } });
  await db.session.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });
  assert.equal(
    (await request(app).get("/api/v1/auth/me").set("Cookie", cookie)).status,
    401,
  );
});
test("seed can be repeated without resetting product prices or stock", async () => {
  const before = {
    products: await db.product.count(),
    categories: await db.category.count(),
    roles: await db.role.count(),
    users: await db.user.count(),
  };
  await db.sku.update({
    where: { code: "DEV-CPU-001" },
    data: { price: 123456n },
  });
  const sku = await db.sku.findUnique({ where: { code: "DEV-CPU-001" } });
  const balance = await db.inventoryBalance.findFirst({
    where: { skuId: sku.id },
  });
  await db.inventoryBalance.update({
    where: { id: balance.id },
    data: { onHand: 8 },
  });
  await seedDevelopment(db, "test");
  await seedDevelopment(db, "test");
  assert.deepEqual(
    {
      products: await db.product.count(),
      categories: await db.category.count(),
      roles: await db.role.count(),
      users: await db.user.count(),
    },
    before,
  );
  assert.equal(
    (await db.sku.findUnique({ where: { id: sku.id } })).price,
    123456n,
  );
  assert.equal(
    (await db.inventoryBalance.findUnique({ where: { id: balance.id } }))
      .onHand,
    8,
  );
});
test("database rejects negative/oversubscribed inventory and unsafe money", async () => {
  const sku = await db.sku.findUnique({ where: { code: "DEV-CPU-001" } }),
    balance = await db.inventoryBalance.findFirst({ where: { skuId: sku.id } });
  await assert.rejects(
    db.inventoryBalance.update({
      where: { id: balance.id },
      data: { onHand: -1 },
    }),
  );
  await assert.rejects(
    db.inventoryBalance.update({
      where: { id: balance.id },
      data: { reserved: balance.onHand + 1 },
    }),
  );
  await assert.rejects(
    db.sku.update({ where: { id: sku.id }, data: { price: -1n } }),
  );
  await assert.rejects(
    db.sku.update({
      where: { id: sku.id },
      data: { price: 9007199254740992n },
    }),
  );
});
test("database enforces cart ownership, active uniqueness and positive quantities", async () => {
  const owner = randomBytes(32).toString("hex");
  const cart = await db.cart.create({ data: { guestOwnerHash: owner } });
  await assert.rejects(db.cart.create({ data: { guestOwnerHash: owner } }));
  await assert.rejects(db.cart.create({ data: {} }));
  const sku = await db.sku.findUnique({ where: { code: "DEV-CPU-001" } });
  await assert.rejects(
    db.cartItem.create({
      data: { cartId: cart.id, skuId: sku.id, quantity: 0 },
    }),
  );
  await db.cart.update({
    where: { id: cart.id },
    data: { status: "converted" },
  });
  await db.cart.create({ data: { guestOwnerHash: owner } });
});
test("database rejects category cycles and bundle inventory double counting", async () => {
  const parent = await db.category.create({
      data: { name: "Parent", slug: "parent-" + unique },
    }),
    child = await db.category.create({
      data: { name: "Child", slug: "child-" + unique, parentId: parent.id },
    });
  await assert.rejects(
    db.category.update({
      where: { id: parent.id },
      data: { parentId: child.id },
    }),
  );
  const sku = await db.sku.findUnique({ where: { code: "DEV-CPU-001" } });
  await assert.rejects(
    db.bundleComponent.create({
      data: { bundleSkuId: sku.id, componentSkuId: sku.id, quantity: 1 },
    }),
  );
  const bundle = await db.sku.create({
    data: {
      productId: sku.productId,
      code: "BUNDLE-" + unique,
      name: "Bundle test",
      kind: "bundle",
      price: 1000n,
    },
  });
  await db.bundleComponent.create({
    data: { bundleSkuId: bundle.id, componentSkuId: sku.id, quantity: 1 },
  });
  const warehouse = await db.warehouse.findUnique({
    where: { code: "HN-DEV" },
  });
  await assert.rejects(
    db.inventoryBalance.create({
      data: { warehouseId: warehouse.id, skuId: bundle.id },
    }),
  );
  await assert.rejects(
    db.sku.update({ where: { id: sku.id }, data: { kind: "bundle" } }),
  );
});
test("owner bootstrap is explicit, hashed and refuses existing accounts", async () => {
  const password = randomBytes(24).toString("base64url");
  const env = {
    ...process.env,
    ADMIN_EMAIL: "owner-" + unique + "@example.test",
    ADMIN_NAME: "Test owner",
    ADMIN_PASSWORD: password,
  };
  const run = () =>
    spawnSync(process.execPath, ["scripts/create-admin.js"], {
      env,
      encoding: "utf8",
    });
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout.includes(password), false);
  const user = await db.user.findUnique({
    where: { emailNormalized: env.ADMIN_EMAIL },
    include: { roles: { include: { role: true } } },
  });
  assert.ok(user.roles.some((r) => r.role.code === "owner"));
  assert.equal(await verifyPassword(password, user.passwordHash), true);
  const again = run();
  assert.notEqual(again.status, 0);
  assert.equal(
    (await db.user.findUnique({ where: { id: user.id } })).passwordHash,
    user.passwordHash,
  );
});
test("shared rate limiter returns 429 across app instances", async () => {
  await db.rateLimitBucket.deleteMany();
  const second = createApp({ db, config, logger });
  for (let i = 0; i < 30; i++)
    assert.equal(
      (await request(i % 2 ? app : second).get("/api/v1/auth/me")).status,
      401,
    );
  const limited = await request(second).get("/api/v1/auth/me");
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, "RATE_LIMITED");
  assert.ok(Number(limited.headers["retry-after"]) > 0);
  await db.rateLimitBucket.deleteMany();
});
