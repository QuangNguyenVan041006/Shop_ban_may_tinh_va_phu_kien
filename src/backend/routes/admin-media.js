import express from "express";
import { sendData } from "../utils/response.js";
import { validate, pageMeta, paginationSchema } from "../validators/common.js";
import {
  requireUser,
  requirePermission,
  csrfGuard,
} from "../middlewares/security.js";
import { storeImage } from "../services/upload-service.js";
export function adminMediaRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    permission = requirePermission(db, "media.write"),
    csrf = csrfGuard(sessions);
  router.post(
    "/admin/media",
    auth,
    permission,
    csrf,
    express.raw({ type: () => true, limit: "5mb" }),
    async (req, res) =>
      sendData(
        res,
        await storeImage(
          db,
          sessions.config,
          req.user,
          req.body,
          req.get("Content-Type")?.split(";")[0],
        ),
        201,
      ),
  );
  router.get("/admin/media", auth, permission, async (req, res) => {
    const { page, pageSize } = validate(paginationSchema, req.query),
      [rows, total] = await db.$transaction([
        db.mediaAsset.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.mediaAsset.count(),
      ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
}
