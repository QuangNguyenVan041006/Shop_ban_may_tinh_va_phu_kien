import { adminCatalogRoutes } from "./admin-catalog.js";
import { pcAdvisorRoutes } from "./pc-advisor.js";
import { upgradeAdviceRoutes } from "./upgrade-advice.js";
import { buildRoutes } from "./builds.js";
import { emailSettingsRoutes } from "./email-settings.js";
import { experienceRoutes } from "./experience.js";
import { contentRoutes } from "./content.js";
import { fulfillmentRoutes } from "./fulfillment.js";
import { paymentRoutes } from "./payments.js";
import { promotionRoutes } from "./promotions.js";
import { adminOperationsRoutes } from "./admin-operations.js";
import { adminReportRoutes } from "./admin-reports.js";
import { adminMediaRoutes } from "./admin-media.js";
import { commerceRoutes } from "./commerce.js";
import { accountRoutes } from "./accounts.js";
import { catalogController } from "../controllers/catalog-controller.js";
import { Router } from "express";
import { customerAccess } from "../middlewares/customer-access.js";
import { healthController } from "../controllers/health-controller.js";
import { sendData } from "../utils/response.js";
export function createRoutes({ db, sessions, state }) {
  const router = Router();
  router.use(customerAccess(sessions));
  pcAdvisorRoutes(router, db);
  upgradeAdviceRoutes(router, db);
  const health = healthController(db, state);
  router.get("/shop/status", (req, res) =>
    sendData(res, {
      checkoutEnabled: sessions.config.SHOP_CHECKOUT_ENABLED !== false,
    }),
  );
  router.get("/health", health.live);
  router.get("/health/ready", health.ready);
  router.get("/auth/csrf", async (req, res) =>
    sendData(res, { csrfToken: await sessions.csrf(req, res) }),
  );
  accountRoutes(router, db, sessions);
  buildRoutes(router, db, sessions);
  experienceRoutes(router, db, sessions);
  contentRoutes(router, db, sessions);
  emailSettingsRoutes(router, db, sessions);
  fulfillmentRoutes(router, db, sessions);
  paymentRoutes(router, db, sessions);
  promotionRoutes(router, db, sessions);
  commerceRoutes(router, db, sessions);
  adminCatalogRoutes(router, db, sessions);
  adminOperationsRoutes(router, db, sessions);
  adminReportRoutes(router, db, sessions);
  adminMediaRoutes(router, db, sessions);
  const catalog = catalogController(db);
  router.get("/categories", catalog.categories);
  router.get("/brands", catalog.brands);
  router.get("/products", catalog.list);
  router.get("/products/:slug", catalog.detail);
  router.get("/products/:slug/related", catalog.related);
  router.get("/storefront", catalog.storefront);
  return router;
}
