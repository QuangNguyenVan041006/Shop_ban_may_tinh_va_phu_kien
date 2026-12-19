import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertLocalDemoEnvironment,
  demoAccounts,
} from "../database/demo-accounts.js";
import { rolePermissions } from "../database/bootstrap.js";

test("public demo accounts are restricted to local development/test databases", () => {
  for (const NODE_ENV of ["development", "test"])
    for (const host of ["localhost", "127.0.0.1", "[::1]"])
      assert.doesNotThrow(() =>
        assertLocalDemoEnvironment({
          NODE_ENV,
          DATABASE_URL: `postgresql://user:password@${host}:15432/pcshop_dev`,
        }),
      );
  for (const [NODE_ENV, DATABASE_URL] of [
    ["production", "postgresql://user:password@localhost/pcshop_dev"],
    ["development", "postgresql://user:password@remote.example/pcshop_dev"],
    ["development", "postgresql://user:password@localhost/pcshop"],
    ["development", "postgresql://user:password@localhost/pcshop_prod"],
  ])
    assert.throws(
      () => assertLocalDemoEnvironment({ NODE_ENV, DATABASE_URL }),
      /local development\/test/,
    );
});
test("demo fixtures cover each staff role and an ordinary customer with unique emails", () => {
  assert.deepEqual(
    demoAccounts.map((a) => a.role).sort(),
    [...Object.keys(rolePermissions), "customer"].sort(),
  );
  assert.equal(new Set(demoAccounts.map((a) => a.email)).size, 6);
  for (const account of demoAccounts)
    assert.match(account.email, /@demo\.pcshop\.test$/);
});
