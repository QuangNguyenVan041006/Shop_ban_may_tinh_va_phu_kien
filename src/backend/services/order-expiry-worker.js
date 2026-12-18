import { expirePendingOrders } from "./checkout-service.js";
export function startOrderExpiryWorker({ db, logger, intervalMs = 60000 }) {
  let running = null,
    stopped = false;
  const tick = () => {
    if (stopped || running) return;
    running = expirePendingOrders(db)
      .then((count) => {
        if (count)
          logger.info({ expiredOrders: count }, "expired pending COD orders");
      })
      .catch((error) =>
        logger.error(
          { errorCode: error.code || error.name },
          "order expiry failed",
        ),
      )
      .finally(() => {
        running = null;
      });
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    if (running) await running;
  };
}
