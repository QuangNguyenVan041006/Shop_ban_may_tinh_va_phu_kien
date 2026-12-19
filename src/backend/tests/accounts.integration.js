import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import { createApp } from "../app.js";
import { createLogger } from "../config/logger.js";
import { bootstrapRoles } from "../database/bootstrap.js";
import { hashToken, sessionCookieName } from "../services/session-service.js";
import { openNotification } from "../services/notification-service.js";
const config = { ...getConfig(), NODE_ENV: "test", LOG_LEVEL: "silent" },
  db = createDatabase(config.DATABASE_URL),
  app = createApp({ db, config, logger: createLogger(config) });
const prefix = "auth-" + randomBytes(6).toString("hex"),
  password = "Test password 2026!";
let counter = 0;
before(async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  await db.$connect();
  await db.$transaction(bootstrapRoles);
});
beforeEach(async () => {
  await db.rateLimitBucket.deleteMany();
});
after(async () => {
  await db.$disconnect();
});
async function client() {
  const a = request.agent(app);
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  return a;
}
async function post(a, path, body, method = "post") {
  return a[method]("/api/v1" + path)
    .set("X-CSRF-Token", a.csrf)
    .send(body);
}
async function register(a) {
  const email = prefix + "-" + ++counter + "@example.test";
  const r = await post(a, "/auth/register", {
    name: "Khách kiểm thử",
    email,
    password,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { id: r.body.data.id, email };
}
async function login(a, u, p = password) {
  const r = await post(a, "/auth/login", { email: u.email, password: p });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  return r;
}
test("authenticated password change checks current password and confirmation, revokes every session and reset token", async () => {
  const a = await client(),
    u = await register(a),
    b = await client();
  await login(a, u);
  await login(b, u);
  const before = await db.user.findUniqueOrThrow({ where: { id: u.id } });
  const body = {
    currentPassword: password,
    newPassword: "new123",
    confirmPassword: "new123",
  };
  assert.equal(
    (await post(await client(), "/auth/change-password", body)).status,
    401,
  );
  assert.equal(
    (await a.post("/api/v1/auth/change-password").send(body)).status,
    403,
  );
  assert.equal(
    (
      await post(a, "/auth/change-password", {
        ...body,
        confirmPassword: "other123",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await post(a, "/auth/change-password", {
        ...body,
        currentPassword: "incorrect",
      })
    ).body.error.code,
    "CURRENT_PASSWORD_INVALID",
  );
  assert.equal(
    (
      await post(a, "/auth/change-password", {
        ...body,
        newPassword: password,
        confirmPassword: password,
      })
    ).body.error.code,
    "PASSWORD_UNCHANGED",
  );
  assert.equal(
    (
      await post(a, "/auth/change-password", {
        ...body,
        newPassword: "short",
        confirmPassword: "short",
      })
    ).status,
    422,
  );
  assert.equal(
    (await db.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash,
    before.passwordHash,
  );
  assert.equal((await b.get("/api/v1/auth/me")).status, 200);
  await post(a, "/auth/forgot-password", { email: u.email });
  const changed = await post(a, "/auth/change-password", body);
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal((await a.get("/api/v1/auth/me")).status, 401);
  assert.equal((await b.get("/api/v1/auth/me")).status, 401);
  assert.equal(
    await db.session.count({ where: { userId: u.id, revokedAt: null } }),
    0,
  );
  assert.equal(
    await db.accountToken.count({
      where: { subjectId: u.id, purpose: "password-reset", usedAt: null },
    }),
    0,
  );
  const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
  assert.equal(after.authVersion, before.authVersion + 1);
  assert.notEqual(after.passwordHash, before.passwordHash);
  assert.equal(
    await db.auditLog.count({
      where: { actorId: u.id, action: "account.password-change" },
    }),
    1,
  );
  assert.ok(await notification("account.password-changed", u.id));
  const c = await client();
  assert.equal(
    (await post(c, "/auth/login", { email: u.email, password })).status,
    401,
  );
  await login(c, u, body.newPassword);
});
test("password change rate limiting and registration confirmation preserve credentials on rejection", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  assert.equal(
    (
      await post(await client(), "/auth/register", {
        name: "Mismatch",
        email: prefix + "-confirm@example.test",
        password: "abc123",
        confirmPassword: "abc124",
      })
    ).status,
    422,
  );
  const bad = {
    currentPassword: "incorrect",
    newPassword: "new123",
    confirmPassword: "new123",
  };
  for (let i = 0; i < 5; i++)
    assert.equal((await post(a, "/auth/change-password", bad)).status, 400);
  assert.equal((await post(a, "/auth/change-password", bad)).status, 429);
  assert.equal((await a.get("/api/v1/auth/me")).status, 200);
});
async function notification(type, id) {
  const e = await db.outboxEvent.findFirstOrThrow({
    where: { type, ...(id ? { aggregateId: id } : {}) },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(JSON.stringify(e.payload).includes("url"), false);
  return openNotification(e.payload, config.SESSION_SECRET);
}
const addr = {
  recipient: "Nguyễn Văn A",
  phone: "0912345678",
  line1: "123 Đường thử",
  wardName: "Cầu Giấy",
  provinceName: "Hà Nội",
};
test("registration validates fields, forbids role injection, normalizes duplicate emails and hashes passwords", async () => {
  const a = await client(),
    u = await register(a);
  assert.equal(
    (
      await post(a, "/auth/register", {
        name: "X",
        email: u.email,
        password,
        roles: ["owner"],
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await post(a, "/auth/register", {
        name: "X",
        email: " " + u.email.toUpperCase() + " ",
        password,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post(a, "/auth/register", {
        name: "X",
        email: "bad",
        password: "short",
      })
    ).status,
    422,
  );
  const record = await db.user.findUniqueOrThrow({ where: { id: u.id } });
  assert.match(record.passwordHash, /^scrypt\$/);
  assert.notEqual(record.passwordHash, password);
  assert.equal(await db.userRole.count({ where: { userId: u.id } }), 0);
  const shortEmail = "six-" + randomBytes(6).toString("hex") + "@example.test";
  assert.equal(
    (
      await post(a, "/auth/register", {
        name: "Six",
        email: shortEmail,
        password: "abc12",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await post(a, "/auth/register", {
        name: "Six",
        email: shortEmail,
        password: "abc123",
      })
    ).status,
    201,
  );
  assert.equal(
    (await post(a, "/auth/login", { email: shortEmail, password: "abc123" }))
      .status,
    200,
  );
});
test("login rotates guest session, refresh preserves identity, profile saves, logout invalidates copied cookies", async () => {
  const a = await client(),
    u = await register(a),
    r = await login(a, u),
    cookie = r.headers["set-cookie"]
      .find((c) => c.startsWith(sessionCookieName(config) + "="))
      .split(";")[0];
  assert.match(r.headers["set-cookie"][0], /HttpOnly/);
  assert.match(r.headers["set-cookie"][0], /SameSite=Lax/);
  assert.equal((await a.get("/api/v1/auth/me")).body.data.id, u.id);
  assert.equal(
    (
      await post(
        a,
        "/auth/me",
        { name: "Tên mới", phone: "0912345678" },
        "patch",
      )
    ).status,
    200,
  );
  assert.equal((await a.get("/api/v1/auth/me")).body.data.name, "Tên mới");
  const old = await db.session.findMany({ where: { userId: u.id } });
  assert.equal(old.length, 1);
  assert.equal((await post(a, "/auth/logout", {})).status, 200);
  assert.equal(
    (await request(app).get("/api/v1/auth/me").set("Cookie", cookie)).status,
    401,
  );
});
test("missing CSRF, expired/revoked sessions and blocked users cannot mutate private data", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  assert.equal(
    (await a.patch("/api/v1/auth/me").send({ name: "intruder" })).status,
    403,
  );
  await db.session.updateMany({
    where: { userId: u.id },
    data: { expiresAt: new Date(Date.now() + 10) },
  });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal((await a.get("/api/v1/auth/me")).status, 401);
  a.csrf = (await a.get("/api/v1/auth/csrf")).body.data.csrfToken;
  await login(a, u);
  await db.user.update({ where: { id: u.id }, data: { status: "blocked" } });
  assert.equal((await a.get("/api/v1/auth/me")).status, 401);
});
test("address CRUD only affects owner; other customers receive 404 without address disclosure", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  const b = await client(),
    v = await register(b);
  await login(b, v);
  const made = await post(a, "/addresses", addr);
  assert.equal(made.status, 201);
  const id = made.body.data.id;
  assert.deepEqual((await b.get("/api/v1/addresses")).body.data, []);
  assert.equal(
    (
      await post(
        b,
        "/addresses/" + id,
        { ...addr, recipient: "Stolen" },
        "patch",
      )
    ).status,
    404,
  );
  assert.equal((await post(b, "/addresses/" + id, {}, "delete")).status, 404);
  assert.equal(
    (
      await post(
        a,
        "/addresses/" + id,
        { ...addr, line1: "Địa chỉ mới" },
        "patch",
      )
    ).status,
    200,
  );
  assert.equal((await post(a, "/addresses/" + id, {}, "delete")).status, 200);
});
test("customer cannot access admin URLs while owner only receives public user fields", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  assert.equal((await a.get("/api/v1/admin/access")).status, 403);
  assert.equal((await a.get("/api/v1/admin/users")).status, 403);
  const role = await db.role.findUniqueOrThrow({ where: { code: "owner" } });
  await db.userRole.create({ data: { userId: u.id, roleId: role.id } });
  const r = await a.get("/api/v1/admin/users");
  assert.equal(r.status, 200);
  assert.ok(r.body.meta.total > 0);
  assert.equal(JSON.stringify(r.body).includes("passwordHash"), false);
});
test("login failure is generic and per-email throttle also protects unknown accounts", async () => {
  const a = await client(),
    email = prefix + "-unknown@example.test";
  for (let i = 0; i < 15; i++)
    assert.equal(
      (await post(a, "/auth/login", { email, password })).status,
      401,
    );
  assert.equal((await post(a, "/auth/login", { email, password })).status, 429);
});
test("forgot-password responses do not enumerate accounts; reset token is encrypted, single-use and revokes every session", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  const b = await client();
  await login(b, u);
  const known = await post(a, "/auth/forgot-password", { email: u.email }),
    unknown = await post(a, "/auth/forgot-password", {
      email: prefix + "-absent@example.test",
    });
  assert.equal(known.status, 202);
  assert.deepEqual(known.body, unknown.body);
  const tokenRow = await db.accountToken.findFirstOrThrow({
    where: { subjectId: u.id, purpose: "password-reset" },
    orderBy: { createdAt: "desc" },
  });
  const msg = await notification("account.password-reset", tokenRow.id),
    raw = new URL(msg.url.split("#")[1], "http://test").searchParams.get(
      "token",
    );
  assert.equal(tokenRow.tokenHash, hashToken(raw, config.SESSION_SECRET));
  const c = await client(),
    next = "Different secure password!";
  const results = await Promise.all([
    post(c, "/auth/reset-password", { token: raw, password: next }),
    post(c, "/auth/reset-password", { token: raw, password: next }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await a.get("/api/v1/auth/me")).status, 401);
  assert.equal((await b.get("/api/v1/auth/me")).status, 401);
  assert.equal(
    (await post(c, "/auth/login", { email: u.email, password })).status,
    401,
  );
  await login(c, u, next);
});
test("session listing and revocation enforce ownership", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  const b = await client(),
    v = await register(b);
  await login(b, v);
  const sessions = (await a.get("/api/v1/auth/sessions")).body.data;
  assert.equal(sessions[0].current, true);
  assert.equal(
    (await post(b, "/auth/sessions/" + sessions[0].id, {}, "delete")).status,
    404,
  );
  assert.equal(
    (await post(a, "/auth/sessions/" + sessions[0].id, {}, "delete")).status,
    200,
  );
  assert.equal((await a.get("/api/v1/auth/me")).status, 401);
});
async function makeOrder(userId, email) {
  const cart = await db.cart.create({
    data: userId
      ? { userId }
      : { guestOwnerHash: randomBytes(32).toString("hex") },
  });
  const quote = await db.quote.create({
    data: {
      cartId: cart.id,
      cartVersion: 1,
      requestHash: randomBytes(32).toString("hex"),
      totals: {},
      lineSnapshots: [],
      addressSnapshot: {},
      recipientSnapshot: {},
      policyVersion: "test",
      expiresAt: new Date(Date.now() + 600000),
    },
  });
  return db.order.create({
    data: {
      number: "TEST-" + randomBytes(7).toString("hex"),
      userId,
      quoteId: quote.id,
      subtotal: 1000n,
      grandTotal: 1000n,
      contactSnapshot: { email, phone: "0912345678" },
      addressSnapshot: {},
      policyVersion: "test",
    },
  });
}
test("orders are scoped to account; guest verification grants expiring access and permits verified-email claim only", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  const b = await client(),
    v = await register(b);
  await login(b, v);
  const owned = await makeOrder(u.id, u.email),
    guest = await makeOrder(null, u.email);
  assert.equal((await b.get("/api/v1/orders/" + owned.id)).status, 404);
  assert.equal((await a.get("/api/v1/orders/" + owned.id)).status, 200);
  assert.equal(
    (await a.get("/api/v1/orders")).body.data.every((o) => o.id === owned.id),
    true,
  );
  assert.equal((await a.get("/api/v1/orders/" + guest.id)).status, 404);
  const r = await post(a, "/guest-order-access/request", {
    orderNumber: guest.number,
    contact: u.email,
  });
  assert.equal(r.status, 202);
  const ch = r.body.data.challengeId,
    msg = await notification("order.access-code", ch);
  assert.equal(
    (
      await post(a, "/guest-order-access/verify", {
        challengeId: ch,
        code: "999999" === msg.code ? "000000" : "999999",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(a, "/guest-order-access/verify", {
        challengeId: ch,
        code: msg.code,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post(a, "/guest-order-access/verify", {
        challengeId: ch,
        code: msg.code,
      })
    ).status,
    400,
  );
  assert.equal((await a.get("/api/v1/orders/" + guest.id)).status, 200);
  assert.equal(
    (await post(b, "/orders/" + guest.id + "/claim", {})).status,
    403,
  );
  assert.equal(
    (await post(a, "/orders/" + guest.id + "/claim", {})).status,
    200,
  );
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: guest.id } })).userId,
    u.id,
  );
});
test("unknown lookup challenges reveal no order and lock after five failed codes", async () => {
  const a = await client(),
    r = await post(a, "/guest-order-access/request", {
      orderNumber: "absent-" + prefix,
      contact: "absent@example.test",
    }),
    id = r.body.data.challengeId;
  assert.equal(r.status, 202);
  assert.equal(Object.hasOwn(r.body.data, "orderId"), false);
  for (let i = 0; i < 6; i++)
    assert.equal(
      (
        await post(a, "/guest-order-access/verify", {
          challengeId: id,
          code: "123456",
        })
      ).status,
      400,
    );
  assert.equal(
    (await db.orderChallenge.findUniqueOrThrow({ where: { id } })).attempts,
    5,
  );
});

test("owner changes roles or blocks customers atomically and revokes their existing sessions", async () => {
  const a = await client(),
    u = await register(a);
  await login(a, u);
  const ownerRole = await db.role.findUniqueOrThrow({
    where: { code: "owner" },
  });
  await db.userRole.create({ data: { userId: u.id, roleId: ownerRole.id } });
  const b = await client(),
    v = await register(b);
  await login(b, v);
  assert.equal(
    (
      await post(
        b,
        "/admin/users/" + u.id,
        { status: "blocked", roles: [] },
        "patch",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await post(
        a,
        "/admin/users/" + u.id,
        { status: "blocked", roles: [] },
        "patch",
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await post(
        a,
        "/admin/users/" + v.id,
        { status: "active", roles: ["unknown-role"] },
        "patch",
      )
    ).status,
    422,
  );
  let changed = await post(
    a,
    "/admin/users/" + v.id,
    { status: "active", roles: ["sales"] },
    "patch",
  );
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal((await b.get("/api/v1/auth/me")).status, 401);
  b.csrf = (await b.get("/api/v1/auth/csrf")).body.data.csrfToken;
  await login(b, v);
  assert.equal((await b.get("/api/v1/admin/access")).status, 200);
  assert.equal((await b.get("/api/v1/admin/users")).status, 403);
  changed = await post(
    a,
    "/admin/users/" + v.id,
    { status: "blocked", roles: [] },
    "patch",
  );
  assert.equal(changed.status, 200);
  assert.equal((await b.get("/api/v1/auth/me")).status, 401);
  const log = await db.auditLog.findFirst({
    where: { action: "account.permissions-update", resourceId: v.id },
  });
  assert.ok(log);
});

test("cart ownership policy rejects another account and mismatched guest-session proofs", async () => {
  const { requireOwnedCart } =
    await import("../services/cart-ownership-service.js");
  const a = await client(),
    u = await register(a),
    other = await register(a);
  const cart = await db.cart.create({ data: { userId: u.id } }),
    session = {
      kind: "user",
      userId: u.id,
      expiresAt: new Date(Date.now() + 60000),
    };
  assert.equal((await requireOwnedCart(db, session, cart.id)).id, cart.id);
  await assert.rejects(
    () => requireOwnedCart(db, { ...session, userId: other.id }, cart.id),
    (e) => e.status === 404,
  );
  const tokenHash = randomBytes(32).toString("hex"),
    guest = await db.cart.create({ data: { guestOwnerHash: tokenHash } });
  assert.equal(
    (
      await requireOwnedCart(
        db,
        { ...session, kind: "guest", userId: null, tokenHash },
        guest.id,
      )
    ).id,
    guest.id,
  );
  await assert.rejects(
    () =>
      requireOwnedCart(
        db,
        {
          ...session,
          kind: "guest",
          userId: null,
          tokenHash: randomBytes(32).toString("hex"),
        },
        guest.id,
      ),
    (e) => e.status === 404,
  );
});

test("expired password reset token and expired guest grant cannot authorize access", async () => {
  const a = await client(),
    u = await register(a);
  const raw = randomBytes(32).toString("base64url");
  await db.accountToken.create({
    data: {
      purpose: "password-reset",
      subjectId: u.id,
      contact: u.email,
      tokenHash: hashToken(raw, config.SESSION_SECRET),
      createdAt: new Date(Date.now() - 120000),
      expiresAt: new Date(Date.now() - 60000),
    },
  });
  assert.equal(
    (await post(a, "/auth/reset-password", { token: raw, password })).status,
    400,
  );
  const order = await makeOrder(null, u.email),
    proof = randomBytes(32).toString("base64url");
  await db.accountToken.create({
    data: {
      purpose: "order-access",
      subjectId: order.id,
      contact: u.email,
      tokenHash: hashToken(proof, config.SESSION_SECRET),
      createdAt: new Date(Date.now() - 120000),
      expiresAt: new Date(Date.now() - 60000),
    },
  });
  assert.equal(
    (
      await request(app)
        .get("/api/v1/orders/" + order.id)
        .set("Cookie", "pcshop_order_access=" + proof)
    ).status,
    404,
  );
});
