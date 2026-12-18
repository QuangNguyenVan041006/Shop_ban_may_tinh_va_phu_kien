import { spawnSync } from "node:child_process";
import pg from "pg";
import { loadEnvironment } from "../src/backend/config/load-environment.js";
loadEnvironment();
async function main() {
  if (!process.env.TEST_DATABASE_URL)
    throw Error("TEST_DATABASE_URL is required");
  let target, dev;
  try {
    target = new URL(process.env.TEST_DATABASE_URL);
    dev = new URL(process.env.DATABASE_URL);
  } catch {
    throw Error("Invalid database URL configuration");
  }
  const name = target.pathname.slice(1);
  if (
    !["127.0.0.1", "localhost", "::1"].includes(target.hostname) ||
    !/^[a-z0-9_]+_test$/.test(name) ||
    target.href === dev.href ||
    target.pathname === dev.pathname
  )
    throw Error("Catalog E2E requires an isolated local *_test database");
  const admin = new URL(target);
  admin.pathname = "/postgres";
  const connection = new pg.Client({ connectionString: admin.href });
  try {
    await connection.connect();
    if (
      !(
        await connection.query("SELECT 1 FROM pg_database WHERE datname=$1", [
          name,
        ])
      ).rowCount
    )
      await connection.query('CREATE DATABASE "' + name + '"');
  } finally {
    await connection.end();
  }
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: target.href,
    PORT: "3103",
    APP_ORIGIN: "http://127.0.0.1:5177",
    CORS_ORIGINS: "http://127.0.0.1:5177",
    LOG_LEVEL: "error",
    BACKEND_PROXY_TARGET: "http://127.0.0.1:3103",
    VITE_DATA_SOURCE: "api",
    MEDIA_ROOT: ".backend-data/test-media",
  };
  for (const args of [
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    ["src/backend/database/seed.js"],
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "--config",
      "playwright.catalog.config.js",
      ...process.argv.slice(2),
    ],
  ]) {
    const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
    if (result.status !== 0) {
      process.exitCode = result.status || 1;
      return;
    }
  }
}
main().catch((error) => {
  console.error("Catalog E2E setup failed: " + (error.code || error.message));
  process.exitCode = 1;
});
