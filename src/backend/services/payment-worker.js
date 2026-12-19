import {
  processPendingTransfers,
  reconcilePayment,
} from "./payment-service.js";
import { paymentRuntime } from "./payment-settings-service.js";
export function startPaymentWorker({ db, config, logger, intervalMs = 5000 }) {
  let running = null,
    stopped = false,
    nextQuery = Date.now() + 60000;
  const tick = () => {
    if (stopped || running) return;
    running = (async () => {
      await processPendingTransfers(db, config);
      if (config.NODE_ENV === "test" || Date.now() < nextQuery) return;
      nextQuery = Date.now() + 60000;
      const runtime = await paymentRuntime(db, config);
      if (!runtime.SEPAY_API_TOKEN) return;
      const rows = await db.payment.findMany({
        where: {
          provider: "sepay",
          status: { in: ["pending", "expired", "cancelled"] },
          createdAt: { gte: new Date(Date.now() - 86400000) },
          OR: [
            { lastQueriedAt: null },
            { lastQueriedAt: { lt: new Date(Date.now() - 60000) } },
          ],
        },
        orderBy: [
          { lastQueriedAt: { sort: "asc", nulls: "first" } },
          { createdAt: "asc" },
        ],
        select: { id: true },
        take: 5,
      });
      for (const row of rows) {
        if (stopped) break;
        try {
          await reconcilePayment(db, config, row.id);
        } catch (error) {
          logger.warn(
            { paymentId: row.id, errorCode: error.code || error.name },
            "payment reconciliation pending",
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    })()
      .catch((error) =>
        logger.error(
          { errorCode: error.code || error.name },
          "payment worker failed",
        ),
      )
      .finally(() => (running = null));
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    if (running) await running;
  };
}
