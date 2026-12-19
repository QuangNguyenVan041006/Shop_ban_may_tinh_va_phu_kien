import fs from "node:fs";
const token = fs.readFileSync(process.env.OPS_TOKEN_FILE, "utf8").trim();
try {
  const health = await fetch("http://127.0.0.1:3001/api/v1/health/ready", {
    signal: AbortSignal.timeout(5000),
  });
  if (!health.ok) throw Error("readiness failed");
  const response = await fetch("http://127.0.0.1:3001/api/v1/ops/summary", {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("summary failed");
  const result = (await response.json()).data;
  const warnings = Object.entries(result.queues)
    .filter(([name, value]) =>
      name === "emailOldestDelaySeconds"
        ? value > 900
        : ["emailFailed", "bankExceptions", "carrierPending"].includes(name) &&
          value > 0,
    )
    .map(([name]) => name);
  console.log(
    JSON.stringify({
      ...result,
      status: warnings.length ? "attention" : "healthy",
      warnings,
    }),
  );
  if (warnings.length) process.exitCode = 2;
} catch {
  console.log(JSON.stringify({ checkedAt: new Date(), status: "unavailable" }));
  process.exitCode = 1;
}
