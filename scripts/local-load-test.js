import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { stageRoot, readEnv } from "./local-stage.js";
const env = readEnv(),
  origin = new URL(env.APP_ORIGIN);
if (
  origin.hostname !== "localhost" ||
  origin.port !== "8443" ||
  origin.protocol !== "https:"
)
  throw Error("Load test is restricted to isolated https://localhost:8443.");
const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 50,
  rejectUnauthorized: false,
});
const results = [],
  start = performance.now();
function get(route) {
  return new Promise((resolve) => {
    const at = performance.now(),
      req = https.get(new URL(route, origin), { agent }, (res) => {
        res.resume();
        res.on("end", () =>
          resolve({
            route,
            status: res.statusCode,
            ms: performance.now() - at,
          }),
        );
      });
    req.setTimeout(15000, () => req.destroy(Error("timeout")));
    req.on("error", () =>
      resolve({ route, status: 0, ms: performance.now() - at }),
    );
  });
}
await Promise.all(
  Array.from({ length: 50 }, async () => {
    for (const route of [
      "/api/v1/storefront",
      "/api/v1/products?pageSize=12",
      "/api/v1/products/linh-kien-local-01",
    ])
      results.push(await get(route));
  }),
);
agent.destroy();
const times = results.map((r) => r.ms).sort((a, b) => a - b),
  errors = results.filter((r) => r.status !== 200),
  percentile = (n) => Math.round(times[Math.ceil(times.length * n) - 1]);
const report = {
  checkedAt: new Date().toISOString(),
  scope:
    "Local burst of 50 concurrent virtual visitors; 3 catalog reads per visitor. Not a sustained production SLA.",
  users: 50,
  requests: results.length,
  durationMs: Math.round(performance.now() - start),
  p50Ms: percentile(0.5),
  p95Ms: percentile(0.95),
  p99Ms: percentile(0.99),
  errors: errors.length,
  statuses: Object.fromEntries(
    [...new Set(results.map((r) => r.status))].map((s) => [
      s,
      results.filter((r) => r.status === s).length,
    ]),
  ),
  host: {
    platform: os.platform(),
    cpu: os.cpus()[0]?.model,
    logicalCpus: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 1024 ** 3),
  },
  criterion: {
    allSuccessful: errors.length === 0,
    p95Under2000ms: percentile(0.95) < 2000,
  },
};
fs.writeFileSync(
  path.join(stageRoot, "load-report.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
if (errors.length || report.p95Ms >= 2000) process.exitCode = 1;
