import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { request } from "@playwright/test";
import { stageRoot, workspace } from "./local-stage.js";
const envFile = fs
  .readFileSync(
    path.join(workspace, ".backend-data/local-backups/latest-restore"),
    "utf8",
  )
  .trim();
if (
  !path
    .resolve(envFile)
    .startsWith(path.join(workspace, ".backend-data/local-restore-"))
)
  throw Error("Invalid local restore location");
const proof = JSON.parse(
  fs.readFileSync(path.join(path.dirname(envFile), "proof.json"), "utf8"),
);
const context = await request.newContext({
  baseURL: "https://localhost:18443",
  ignoreHTTPSErrors: true,
  extraHTTPHeaders: { Origin: "https://localhost:18443" },
});
try {
  assert.equal((await context.get("/api/v1/health/ready")).status(), 200);
  const csrf = (await (await context.get("/api/v1/auth/csrf")).json()).data
    .csrfToken;
  const login = await context.post("/api/v1/auth/login", {
    headers: { "X-CSRF-Token": csrf },
    data: {
      email: "owner@local.invalid",
      password: fs
        .readFileSync(
          path.join(stageRoot, "secrets/acceptance-password"),
          "utf8",
        )
        .trim(),
    },
  });
  assert.equal(login.status(), 200);
  assert.equal((await context.get("/api/v1/admin/access")).status(), 200);
  const settings = await context.get("/api/v1/admin/payment-settings");
  assert.equal(settings.status(), 200);
  const configured = (await settings.json()).data;
  assert.notEqual(configured.secretsUnreadable, true);
  assert.equal(configured.hasApiToken, true);
  assert.equal(configured.configuration.enabled, false);
  for (const [name, expected] of Object.entries(proof.snapshot.media)) {
    const response = await context.get("/media/" + name);
    assert.equal(response.status(), 200);
    assert.equal(
      createHash("sha256")
        .update(await response.body())
        .digest("hex"),
      expected,
    );
  }
  assert.equal(
    (await (await context.get("/api/v1/shop/status")).json()).data
      .checkoutEnabled,
    false,
  );
  console.log(
    "Restored local HTTPS readiness, owner login, encrypted settings, media checksum and paused checkout: passed.",
  );
} finally {
  await context.dispose();
}
