import fs from "node:fs";
import { spawnSync } from "node:child_process";
const steps = [
  ["lint", ["node_modules/eslint/bin/eslint.js", ".", "--max-warnings=0"]],
  [
    "dependency audit",
    [process.env.npm_execpath, "audit", "--audit-level=high"],
  ],
  ["schema", ["node_modules/prisma/build/index.js", "validate"]],
  [
    "unit",
    [
      "--test",
      ...fs
        .readdirSync("src/backend/tests")
        .filter((n) => n.endsWith(".test.js"))
        .map((n) => "src/backend/tests/" + n),
    ],
  ],
  ["integration", ["scripts/test-backend-integration.js"]],
  ["build", ["node_modules/vite/bin/vite.js", "build"]],
  ["build budget/secrets", ["scripts/check-build.js"]],
  ["frontend", ["node_modules/@playwright/test/cli.js", "test", "--workers=1"]],
  ["catalog E2E", ["scripts/test-catalog-e2e.js"]],
];
if (!process.env.npm_execpath) throw Error("Run using npm run verify:local.");
fs.mkdirSync(".backend-data", { recursive: true });
const report = {
  startedAt: new Date().toISOString(),
  scope: "Local verification; isolated test database, no public deployment",
  steps: [],
};
for (const [name, args] of steps) {
  console.log("\nVerification: " + name);
  const start = Date.now(),
    result = spawnSync(process.execPath, args, {
      stdio: "inherit",
      windowsHide: true,
    });
  report.steps.push({
    name,
    status: result.status === 0 ? "passed" : "failed",
    durationMs: Date.now() - start,
  });
  report.finishedAt = new Date().toISOString();
  report.status = result.status === 0 ? "running" : "failed";
  fs.writeFileSync(
    ".backend-data/verification-result.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  if (result.status !== 0) {
    process.exitCode = 1;
    break;
  }
}
if (!process.exitCode) {
  report.status = "passed";
  fs.writeFileSync(
    ".backend-data/verification-result.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    "Local verification passed. Separate Docker acceptance/load/restore commands are documented in Phase 10.",
  );
}
