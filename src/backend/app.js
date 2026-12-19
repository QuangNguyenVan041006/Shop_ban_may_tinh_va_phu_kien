import { serveMedia } from "./services/upload-service.js";
import { carrierWebhookRoutes } from "./routes/carrier-webhook.js";
import { paymentCallbacks } from "./routes/payment-callbacks.js";
import { rateLimit } from "./middlewares/rate-limit.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { requestContext } from "./middlewares/request-context.js";
import { originGuard } from "./middlewares/security.js";
import { errorHandler, notFound } from "./middlewares/error-handler.js";
import { sessionService } from "./services/session-service.js";
import { createRoutes } from "./routes/index.js";
import {
  createOperationalMetrics,
  opsGuard,
  operationalSummary,
} from "./services/operations-service.js";
export function createApp({ db, config, logger, state = { stopping: false } }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.use(requestContext(logger));
  app.use(helmet());
  const metrics = createOperationalMetrics();
  app.use(metrics.middleware);
  app.get("/api/v1/ops/metrics", opsGuard(config), (req, res) =>
    res
      .set("Cache-Control", "no-store")
      .type("text/plain")
      .send(metrics.render()),
  );
  app.get("/api/v1/ops/summary", opsGuard(config), async (req, res) =>
    res
      .set("Cache-Control", "no-store")
      .json({ data: await operationalSummary(db) }),
  );
  app.use("/api/v1/payment-webhooks", paymentCallbacks(db, config));
  // Carrier authentication is independent from browser Origin/CSRF/session cookies.
  app.use("/api/v1/webhooks", carrierWebhookRoutes(db, config));
  app.use(originGuard(config));
  app.use(
    cors({
      origin: (origin, cb) =>
        cb(null, origin ? config.allowedOrigins.includes(origin) : false),
      credentials: true,
      exposedHeaders: ["X-Request-Id"],
      allowedHeaders: [
        "Content-Type",
        "X-CSRF-Token",
        "Idempotency-Key",
        "If-Match",
      ],
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    }),
  );
  app.use(express.json({ limit: config.BODY_LIMIT, strict: true }));
  app.use(cookieParser());
  app.use(rateLimit(db, config));
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/media/:filename", serveMedia(db, config));
  const sessions = sessionService(db, config);
  app.use("/api/v1", createRoutes({ db, sessions, state }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
