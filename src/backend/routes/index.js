import { commerceRoutes } from "./commerce.js";
import { accountRoutes } from "./accounts.js";
import { catalogController } from "../controllers/catalog-controller.js";
import { Router } from "express";
import { healthController } from "../controllers/health-controller.js";
import { sendData } from "../utils/response.js";
export function createRoutes({ db, sessions, state }) {
  const router = Router();
  const health = healthController(db, state);
  router.get("/health", health.live);
  router.get("/health/ready", health.ready);
  router.get("/auth/csrf", async (req, res) =>
    sendData(res, { csrfToken: await sessions.csrf(req, res) }),
  );
  accountRoutes(router, db, sessions);
  commerceRoutes(router, db, sessions);
  const catalog = catalogController(db);
  router.get("/categories", catalog.categories);
  router.get("/brands", catalog.brands);
  router.get("/products", catalog.list);
  router.get("/products/:slug", catalog.detail);
  router.get("/products/:slug/related", catalog.related);
  router.get("/storefront", catalog.storefront);
  return router;
}
