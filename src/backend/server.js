import { startOrderExpiryWorker } from "./services/order-expiry-worker.js";
import { startPaymentWorker } from "./services/payment-worker.js";
import { startEmailWorker } from './services/email-service.js';
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createApp } from "./app.js";
import { getConfig } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { createDatabase } from "./database/client.js";
export async function startServer({
  config = getConfig(),
  logger = createLogger(config),
  db = createDatabase(config.DATABASE_URL),
  installSignalHandlers = true,
} = {}) {
  const state = { stopping: false };
  try {
    await db.$connect();
    await db.$queryRaw`SELECT 1`;
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
  const app = createApp({ config, db, logger, state }),
    server = createServer(app);
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.PORT, config.HOST, () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
  logger.info(
    { host: config.HOST, port: server.address().port },
    "api listening",
  );
  const stopOrderExpiry = startOrderExpiryWorker({ db, logger });
  const stopPayments = startPaymentWorker({ db, config, logger });
  const stopEmails = startEmailWorker({ db, config, logger });
  let shutdownPromise;
  const signal = () =>
    shutdown()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  const shutdown = () =>
    (shutdownPromise ||= (async () => {
      state.stopping = true;
      logger.info("shutdown started");
      const timer = setTimeout(() => {
        logger.error("shutdown deadline reached");
        server.closeAllConnections();
      }, config.SHUTDOWN_TIMEOUT_MS);
      timer.unref();
      try {
        await new Promise((resolve) => server.close(resolve));
        await stopOrderExpiry();
        await stopPayments();
        await stopEmails();
        await db.$disconnect();
        logger.info("shutdown complete");
      } finally {
        clearTimeout(timer);
        if (installSignalHandlers) {
          process.removeListener("SIGINT", signal);
          process.removeListener("SIGTERM", signal);
        }
      }
    })());
  if (installSignalHandlers) {
    process.once("SIGINT", signal);
    process.once("SIGTERM", signal);
  }
  return { server, db, shutdown };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  startServer().catch((error) => {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Backend startup failed",
        code: error.code || error.name,
        configuration: error.message?.startsWith(
          "Invalid backend configuration",
        )
          ? error.message
          : undefined,
      }),
    );
    process.exitCode = 1;
  });
