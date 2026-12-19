import { timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/app-error.js";
export function opsGuard(config) {
  return (req, res, next) => {
    const actual = Buffer.from(req.get("Authorization") || ""),
      expected = Buffer.from("Bearer " + (config.OPS_TOKEN || ""));
    if (
      !config.OPS_TOKEN ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy tài nguyên.");
    next();
  };
}
export function createOperationalMetrics() {
  const counters = new Map(),
    durations = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
    buckets = new Array(durations.length).fill(0);
  let sum = 0,
    total = 0;
  return {
    middleware(req, res, next) {
      const start = performance.now();
      res.once("finish", () => {
        const seconds = (performance.now() - start) / 1000;
        sum += seconds;
        total++;
        durations.forEach((v, i) => {
          if (seconds <= v) buckets[i]++;
        });
        const key = Math.floor(res.statusCode / 100) + "xx";
        counters.set(key, (counters.get(key) || 0) + 1);
      });
      next();
    },
    render() {
      return (
        [
          "# TYPE pcshop_http_requests_total counter",
          ...counters
            .entries()
            .map(
              ([status, value]) =>
                `pcshop_http_requests_total{status="${status}"} ${value}`,
            ),
          "# TYPE pcshop_http_request_duration_seconds histogram",
          ...durations.map(
            (v, i) =>
              `pcshop_http_request_duration_seconds_bucket{le="${v}"} ${buckets[i]}`,
          ),
          `pcshop_http_request_duration_seconds_bucket{le="+Inf"} ${total}`,
          `pcshop_http_request_duration_seconds_sum ${sum}`,
          `pcshop_http_request_duration_seconds_count ${total}`,
          `pcshop_process_uptime_seconds ${Math.floor(process.uptime())}`,
          `pcshop_process_resident_memory_bytes ${process.memoryUsage().rss}`,
        ].join("\n") + "\n"
      );
    },
  };
}
export async function operationalSummary(db) {
  const now = new Date(),
    stale = new Date(Date.now() - 15 * 60000),
    [
      emailPending,
      emailFailed,
      bankExceptions,
      expiredPending,
      carrierPending,
      outboxOldest,
    ] = await Promise.all([
      db.emailDelivery.count({
        where: { status: { in: ["pending", "processing"] } },
      }),
      db.emailDelivery.count({
        where: { status: { in: ["failed", "unknown"] } },
      }),
      db.bankTransfer.count({
        where: {
          status: {
            notIn: [
              "accepted",
              "debit",
              "duplicate",
              "ignored",
              "exception_refunded",
              "exception_refund",
              "refund_recorded",
            ],
          },
        },
      }),
      db.order.count({ where: { status: "pending", expiresAt: { lt: now } } }),
      db.carrierWebhook.count({
        where: { state: "pending", createdAt: { lt: stale } },
      }),
      db.emailDelivery.findFirst({
        where: { status: "pending" },
        orderBy: { nextAttemptAt: "asc" },
        select: { nextAttemptAt: true },
      }),
    ]);
  return {
    checkedAt: now,
    queues: {
      emailPending,
      emailFailed,
      bankExceptions,
      expiredPending,
      carrierPending,
      emailOldestDelaySeconds: outboxOldest
        ? Math.max(
            0,
            Math.round(
              (Date.now() - outboxOldest.nextAttemptAt.getTime()) / 1000,
            ),
          )
        : 0,
    },
  };
}
