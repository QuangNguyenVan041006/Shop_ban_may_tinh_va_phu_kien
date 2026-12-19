import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { getConfig } from "../config/env.js";
import { createDatabase } from "../database/client.js";
import {
  demoAccounts,
  demoPassword,
  seedDemoAccounts,
} from "../database/demo-accounts.js";
import { hashPassword, verifyPassword } from "../services/password-service.js";

const config = getConfig(),
  db = createDatabase(config.DATABASE_URL);
after(() => db.$disconnect());
test("demo seeding creates exact roles, is idempotent and preserves modified credentials, status and roles", async () => {
  assert.match(new URL(config.DATABASE_URL).pathname, /_test$/);
  const tag = randomBytes(6).toString("hex");
  const accounts = demoAccounts.map((a) => ({
    ...a,
    email: tag + "-" + a.email,
  }));
  const initial = await seedDemoAccounts(db, config, accounts);
  assert.equal(initial.filter((a) => a.created && a.ready).length, 6);
  const where = { emailNormalized: { in: accounts.map((a) => a.email) } };
  const include = {
    roles: { include: { role: true }, orderBy: { roleId: "asc" } },
  };
  const first = await db.user.findMany({
    where,
    include,
    orderBy: { emailNormalized: "asc" },
  });
  for (const user of first) {
    const expected = accounts.find(
      (a) => a.email === user.emailNormalized,
    ).role;
    assert.deepEqual(
      user.roles.map((r) => r.role.code),
      expected === "customer" ? [] : [expected],
    );
    assert.notEqual(user.passwordHash, demoPassword);
    assert.equal(await verifyPassword(demoPassword, user.passwordHash), true);
  }
  const rerun = await seedDemoAccounts(db, config, accounts);
  assert.equal(rerun.filter((a) => a.created).length, 0);
  assert.ok(rerun.every((a) => a.ready));
  assert.deepEqual(
    await db.user.findMany({
      where,
      include,
      orderBy: { emailNormalized: "asc" },
    }),
    first,
  );
  const changed = first.find((u) =>
    u.roles.some((r) => r.role.code === "sales"),
  );
  await db.user.update({
    where: { id: changed.id },
    data: {
      passwordHash: await hashPassword("Modified test-only password"),
      status: "blocked",
      authVersion: { increment: 1 },
      roles: { deleteMany: {} },
    },
  });
  const before = await db.user.findMany({
    where,
    include,
    orderBy: { emailNormalized: "asc" },
  });
  const preserved = await seedDemoAccounts(db, config, accounts);
  assert.equal(
    preserved.find((a) => a.email === changed.emailNormalized).ready,
    false,
  );
  assert.ok(preserved.every((a) => !a.created));
  assert.deepEqual(
    await db.user.findMany({
      where,
      include,
      orderBy: { emailNormalized: "asc" },
    }),
    before,
  );
  assert.equal(
    await db.auditLog.count({
      where: {
        resourceId: { in: first.map((a) => a.id) },
        action: "account.demo-seed",
      },
    }),
    6,
  );
});
