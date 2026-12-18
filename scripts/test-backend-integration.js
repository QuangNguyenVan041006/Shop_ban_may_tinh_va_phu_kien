import fs from "node:fs";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { loadEnvironment } from "../src/backend/config/load-environment.js";
const selectedTests = process.argv.slice(2);
const availableTests = fs
  .readdirSync("src/backend/tests")
  .filter((name) => name.endsWith(".integration.js"));
if (selectedTests.some((name) => !availableTests.includes(name)))
  throw Error("Unknown integration test filename");
loadEnvironment();
const value = process.env.TEST_DATABASE_URL;
if (!value) throw Error("TEST_DATABASE_URL is required");
const target = new URL(value),
  dev = new URL(process.env.DATABASE_URL);
const name = target.pathname.slice(1);
if (
  !["127.0.0.1", "localhost", "::1"].includes(target.hostname) ||
  !/^[a-z0-9_]+_test$/.test(name) ||
  target.href === dev.href ||
  target.pathname === dev.pathname
)
  throw Error(
    "Integration test requires an isolated local *_test database distinct from DATABASE_URL",
  );
const adminUrl = new URL(value);
adminUrl.pathname = "/postgres";
const connection = new pg.Client({ connectionString: adminUrl.href });
try {
  await connection.connect();
  const result = await connection.query(
    "SELECT 1 FROM pg_database WHERE datname=$1",
    [name],
  );
  if (!result.rowCount)
    await connection.query('CREATE DATABASE "' + name + '"');
} finally {
  await connection.end();
}
const env = { ...process.env, NODE_ENV: "test", DATABASE_URL: value };
const cli = "node_modules/prisma/build/index.js";
let result = spawnSync(process.execPath, [cli, "migrate", "deploy"], {
  env,
  stdio: "inherit",
});
if (result.status !== 0) process.exit(result.status || 1);
result = spawnSync(
  process.execPath,
  [
    "--test",
    "--test-concurrency=1",
    ...fs
      .readdirSync("src/backend/tests")
      .filter(
        (name) =>
          name.endsWith(".integration.js") &&
          (!selectedTests.length || selectedTests.includes(name)),
      )
      .sort()
      .map((name) => "src/backend/tests/" + name),
  ],
  { env, stdio: "inherit" },
);
process.exitCode = result.status || 0;
