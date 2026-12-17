import { catalogController } from "../controllers/catalog-controller.js";
import { Router } from "express";
import { healthController } from "../controllers/health-controller.js";
import { sendData } from "../utils/response.js";
import { requireUser } from "../middlewares/security.js";
export function createRoutes({ db, sessions, state }) {
  const router = Router();
  const health = healthController(db, state);
  router.get("/health", health.live);
  router.get("/health/ready", health.ready);
  router.get("/auth/csrf", async (req, res) =>
    sendData(res, { csrfToken: await sessions.csrf(req, res) }),
  );
  router.get("/auth/me", requireUser(sessions), async (req, res) => {
    const roles = await db.userRole.findMany({
      where: { userId: req.user.id },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });
    sendData(res, {
      id: req.user.id,
      name: req.user.name,
      email: req.user.emailNormalized,
      phone: req.user.phone,
      roles: roles.map((r) => r.role.code),
      permissions: [
        ...new Set(
          roles.flatMap((r) =>
            r.role.permissions.map((p) => p.permission.code),
          ),
        ),
      ],
    });
  });
  const catalog = catalogController(db);
  router.get("/categories", catalog.categories);
  router.get("/brands", catalog.brands);
  router.get("/products", catalog.list);
  router.get("/products/:slug", catalog.detail);
  router.get("/products/:slug/related", catalog.related);
  router.get("/storefront", catalog.storefront);
  return router;
}
