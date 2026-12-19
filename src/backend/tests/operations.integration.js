import { test, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { bootstrapRoles } from "../database/bootstrap.js";
import { hashPassword } from "../services/password-service.js";
import { randomUUID } from "node:crypto";
const config = {
    ...getConfig(),
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    OPS_TOKEN: "test-operations-token-at-least-32-chars",
    SHOP_CHECKOUT_ENABLED: false,
  },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) });
assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
after(() => db.$disconnect());
test("operations endpoints hide aggregates without bearer token and export metadata only with token", async () => {
  assert.equal((await request(app).get("/api/v1/ops/summary")).status, 404);
  const summary = await request(app)
    .get("/api/v1/ops/summary")
    .set("Authorization", "Bearer " + config.OPS_TOKEN);
  assert.equal(summary.status, 200, JSON.stringify(summary.body));
  assert.equal(summary.headers["cache-control"], "no-store");
  assert.equal(typeof summary.body.data.queues.emailPending, "number");
  assert.doesNotMatch(
    JSON.stringify(summary.body),
    /emailNormalized|password|accountNumber|apiKey/,
  );
  const metrics = await request(app)
    .get("/api/v1/ops/metrics")
    .set("Authorization", "Bearer " + config.OPS_TOKEN);
  assert.equal(metrics.status, 200);
  assert.match(metrics.text, /pcshop_http_requests_total/);
});
test("public status exposes only checkout availability while normal catalog stays readable during pause", async () => {
  const status = await request(app).get("/api/v1/shop/status");
  assert.equal(status.status, 200);
  assert.deepEqual(status.body.data, { checkoutEnabled: false });
  assert.equal((await request(app).get("/api/v1/categories")).status, 200);
});
test("owner, admin, sales, warehouse and support obey the real route permission matrix", async () => {
  await db.$transaction(bootstrapRoles);
  await db.rateLimitBucket.deleteMany();
  const password = "Local role acceptance password!",
    passwordHash = await hashPassword(password),
    suffix = randomUUID();
  for (const code of ["owner", "admin", "sales", "warehouse", "support"]) {
    const role = await db.role.findUniqueOrThrow({ where: { code } }),
      email = code + "-ops-" + suffix + "@example.test";
    await db.user.create({
      data: {
        emailNormalized: email,
        name: "Role test " + code,
        passwordHash,
        roles: { create: { roleId: role.id } },
      },
    });
    const agent = request.agent(app),
      csrf = (await agent.get("/api/v1/auth/csrf")).body.data.csrfToken;
    assert.equal(
      (
        await agent
          .post("/api/v1/auth/login")
          .set("X-CSRF-Token", csrf)
          .send({ email, password })
      ).status,
      200,
    );
    assert.equal(
      (await agent.get("/api/v1/admin/orders")).status,
      200,
      code + " orders",
    );
    assert.equal(
      (await agent.get("/api/v1/admin/products")).status,
      ["owner", "admin", "sales"].includes(code) ? 200 : 403,
      code + " catalog",
    );
    assert.equal(
      (await agent.get("/api/v1/admin/payment-settings")).status,
      code === "owner" ? 200 : 403,
      code + " payment settings",
    );
    assert.equal(
      (await agent.get("/api/v1/admin/email-settings")).status,
      code === "owner" ? 200 : 403,
      code + " email settings",
    );
  }
});
