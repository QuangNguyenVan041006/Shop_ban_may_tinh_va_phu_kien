import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { parseEnvironment } from "../config/env.js";
import { validate, paginationSchema, pageMeta } from "../validators/common.js";
import { jsonSafe } from "../utils/response.js";
import { createLogger } from "../config/logger.js";
import { hashPassword, verifyPassword } from "../services/password-service.js";
import { sessionService, hashToken } from "../services/session-service.js";
import { startServer } from "../server.js";
import { seedDevelopment } from "../database/seed.js";
const base = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@127.0.0.1:15432/pcshop_test",
  SESSION_SECRET: "a".repeat(64),
  APP_ORIGIN: "http://localhost:5173",
};
test("configuration rejects missing secrets, invalid ports and unsafe origins", () => {
  assert.throws(
    () => parseEnvironment({ ...base, SESSION_SECRET: "" }),
    /SESSION_SECRET/,
  );
  assert.throws(() => parseEnvironment({ ...base, PORT: "0" }), /PORT/);
  assert.throws(
    () =>
      parseEnvironment({ ...base, APP_ORIGIN: "http://localhost:5173/path" }),
    /APP_ORIGIN/,
  );
  assert.throws(
    () => parseEnvironment({ ...base, CORS_ORIGINS: "*" }),
    /CORS_ORIGINS/,
  );
  assert.throws(
    () => parseEnvironment({ ...base, NODE_ENV: "production" }),
    /HTTPS/,
  );
  assert.equal(parseEnvironment(base).PORT, 3001);
});
test("strict pagination validates range, unknown keys and stable metadata", () => {
  assert.deepEqual(validate(paginationSchema, {}), { page: 1, pageSize: 20 });
  assert.throws(
    () => validate(paginationSchema, { page: "-1" }),
    (e) => e.status === 422 && e.fields[0].path === "page",
  );
  assert.throws(() => validate(paginationSchema, { pageSize: "101" }));
  assert.throws(() => validate(paginationSchema, { sort: "DROP TABLE" }));
  assert.deepEqual(pageMeta(2, 20, 21), {
    page: 2,
    pageSize: 20,
    total: 21,
    totalPages: 2,
  });
});
test("money serializer refuses precision loss and formats dates", () => {
  assert.equal(jsonSafe(9007199254740991n), 9007199254740991);
  assert.throws(() => jsonSafe(9007199254740992n), /safe/);
  assert.deepEqual(jsonSafe({ money: 12n, date: new Date("2026-01-01Z") }), {
    money: 12,
    date: "2026-01-01T00:00:00.000Z",
  });
});
test("structured logger redacts credentials and request body", () => {
  let output = "";
  const sink = new Writable({
    write(chunk, encoding, done) {
      output += chunk;
      done();
    },
  });
  const logger = createLogger(
    { ...parseEnvironment(base), LOG_LEVEL: "info" },
    sink,
  );
  logger.info(
    {
      password: "never-log-password",
      token: "never-log-token",
      req: {
        headers: {
          cookie: "never-log-cookie",
          authorization: "never-log-authorization",
        },
        body: { private: "never-log-body" },
      },
    },
    "safe event",
  );
  for (const marker of [
    "never-log-password",
    "never-log-token",
    "never-log-cookie",
    "never-log-authorization",
    "never-log-body",
  ])
    assert.equal(output.includes(marker), false);
  assert.match(output, /REDACTED/);
});
test("password hashing uses random salt and rejects wrong/malformed passwords", async () => {
  const password = "Unit-only test passphrase";
  const first = await hashPassword(password),
    second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("wrong", first), false);
  assert.equal(await verifyPassword(password, "bad$format"), false);
});
test("CSRF verification uses a server-side hash and rejects invalid tokens", () => {
  const config = parseEnvironment(base),
    sessions = sessionService({}, config),
    token = "unit-csrf";
  const session = { csrfHash: hashToken(token, config.SESSION_SECRET) };
  assert.doesNotThrow(() => sessions.verify(session, token));
  assert.throws(
    () => sessions.verify(session, "wrong"),
    (e) => e.status === 403,
  );
  assert.throws(
    () => sessions.verify(session, undefined),
    (e) => e.code === "CSRF_INVALID",
  );
});
test("development seed is refused before any production database access", async () => {
  await assert.rejects(seedDevelopment({}, "production"), /disabled/);
});
test("server health works and shutdown disconnects database exactly once", async () => {
  let connects = 0,
    disconnects = 0;
  const db = {
    $connect: async () => {
      connects++;
    },
    $disconnect: async () => {
      disconnects++;
    },
    $queryRaw: async () => [{ ok: 1 }],
  };
  const config = { ...parseEnvironment(base), PORT: 0, LOG_LEVEL: "silent" };
  const running = await startServer({
    config,
    db,
    installSignalHandlers: false,
  });
  try {
    const result = await fetch(
      "http://127.0.0.1:" + running.server.address().port + "/api/v1/health",
    );
    assert.equal(result.status, 200);
    assert.equal((await result.json()).data.status, "ok");
    await Promise.all([running.shutdown(), running.shutdown()]);
    assert.equal(connects, 1);
    assert.equal(disconnects, 1);
    assert.equal(running.server.listening, false);
  } finally {
    await running.shutdown();
  }
});
