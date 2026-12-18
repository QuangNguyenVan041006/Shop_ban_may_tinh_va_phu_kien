import { z } from "zod";
import {
  requireUser,
  requirePermission,
  csrfGuard,
} from "../middlewares/security.js";
import { validate, pageMeta, paginationSchema } from "../validators/common.js";
import { reason } from "../validators/admin.js";
import { emailConfigSchema } from "../services/email-service.js";
import {
  openNotification,
  sealNotification,
} from "../services/notification-service.js";
import { assertPermission, auditAdmin } from "../services/admin-service.js";
import { commerceTransaction } from "../services/checkout-service.js";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
export function emailSettingsRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    owner = requirePermission(db, "email.configure"),
    csrf = csrfGuard(sessions),
    config = sessions.config;
  const view = (row) => ({
    configuration: row?.configuration || {
      enabled: false,
      from: "",
      replyTo: null,
      appUrl: config.APP_ORIGIN,
    },
    version: row?.version || 0,
    hasApiKey: !!row?.encryptedSecrets,
    updatedAt: row?.updatedAt || null,
  });
  router.get("/admin/email-settings", auth, owner, async (req, res) =>
    sendData(
      res,
      view(await db.emailSettings.findUnique({ where: { code: "current" } })),
    ),
  );
  router.put("/admin/email-settings", auth, owner, csrf, async (req, res) => {
    const input = validate(
      z
        .object({
          configuration: emailConfigSchema.omit({ enabledSince: true }),
          apiKey: z.string().trim().min(16).max(500).optional(),
          expectedVersion: z.number().int().min(0),
          reason,
        })
        .strict(),
      req.body,
    );
    sendData(
      res,
      view(
        await commerceTransaction(db, async (tx) => {
          await assertPermission(tx, req.user, "email.configure");
          await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74126010)");
          const old = await tx.emailSettings.findUnique({
            where: { code: "current" },
          });
          if ((old?.version || 0) !== input.expectedVersion)
            throw new AppError(
              409,
              "VERSION_CONFLICT",
              "Cấu hình đã thay đổi. Vui lòng tải lại.",
            );
          if (!input.apiKey && !old)
            throw new AppError(422, "EMAIL_KEY_REQUIRED", "Cần nhập API key.");
          if (
            old?.configuration.enabled &&
            input.configuration.enabled &&
            ["from", "replyTo", "appUrl"].some(
              (k) => old.configuration[k] !== input.configuration[k],
            )
          )
            throw new AppError(
              409,
              "EMAIL_DISABLE_FIRST",
              "Tắt gửi email trước khi đổi địa chỉ gửi.",
            );
          if (
            await tx.emailDelivery.count({
              where: { status: "processing", leaseUntil: { gt: new Date() } },
            })
          )
            throw new AppError(
              409,
              "EMAIL_BUSY",
              "Worker đang gửi email. Thử lại sau.",
            );
          const cfg = {
            ...input.configuration,
            enabledSince:
              input.configuration.enabled && !old?.configuration.enabled
                ? new Date().toISOString()
                : old?.configuration.enabledSince,
          };
          if (cfg.enabledSince === undefined) delete cfg.enabledSince;
          const encryptedSecrets = input.apiKey
            ? sealNotification({ apiKey: input.apiKey }, config.SESSION_SECRET)
            : old.encryptedSecrets;
          if (cfg.enabled)
            openNotification(encryptedSecrets, config.SESSION_SECRET);
          const row = await tx.emailSettings.upsert({
            where: { code: "current" },
            create: { code: "current", configuration: cfg, encryptedSecrets },
            update: {
              configuration: cfg,
              encryptedSecrets,
              version: { increment: 1 },
            },
          });
          await auditAdmin(
            tx,
            req.user,
            "email.configure",
            "emailSettings",
            "current",
            old?.configuration || null,
            { ...cfg, apiKeyChanged: !!input.apiKey },
            input.reason,
          );
          return row;
        }),
      ),
    );
  });
  router.get("/admin/email-deliveries", auth, owner, async (req, res) => {
    const { page, pageSize } = validate(paginationSchema, req.query),
      [rows, total] = await db.$transaction([
        db.emailDelivery.findMany({
          select: {
            eventId: true,
            status: true,
            attempts: true,
            nextAttemptAt: true,
            lastError: true,
            sentAt: true,
            providerId: true,
            event: { select: { type: true, createdAt: true } },
          },
          orderBy: [{ nextAttemptAt: "desc" }, { eventId: "asc" }],
          take: pageSize,
          skip: (page - 1) * pageSize,
        }),
        db.emailDelivery.count(),
      ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
}
