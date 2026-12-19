import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isStaff,
  loginDestination,
  workspaceProfile,
  workspaceMenuRoutes,
} from "../../frontend/config/workspaces.js";

test("staff login destinations follow server permissions and normal customers keep their account page", () => {
  assert.equal(loginDestination({ roles: [], permissions: [] }), "/account");
  assert.equal(
    loginDestination({ roles: ["owner"], permissions: [] }),
    "/account",
  );
  for (const role of ["owner", "admin", "sales", "warehouse", "support"]) {
    const user = { roles: [role], permissions: ["orders.read"] };
    assert.equal(isStaff(user), true);
    assert.equal(loginDestination(user), "/admin");
    assert.equal(workspaceProfile(user).key, role);
  }
});
test("department navigation is combined for multiple roles without inventing staff permissions", () => {
  const sales = workspaceMenuRoutes({ roles: ["sales"] });
  assert.equal(sales.has("/admin/products"), true);
  assert.equal(sales.has("/admin/inventory"), false);
  assert.equal(sales.has("/admin/payment-settings"), false);
  const both = workspaceMenuRoutes({ roles: ["sales", "warehouse"] });
  assert.equal(both.has("/admin/inventory"), true);
  assert.equal(both.has("/admin/products"), true);
  assert.equal(both.has("/admin/users"), false);
  assert.equal(workspaceProfile({ roles: ["sales", "owner"] }).key, "owner");
  assert.equal(workspaceMenuRoutes({ roles: ["owner"] }), null);
});
