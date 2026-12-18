import { Router } from "express";
import express from "express";
import { AppError } from "../utils/app-error.js";
import { validate } from "../validators/common.js";
import { webhookInput } from "../validators/fulfillment.js";
import { verifyWebhook, carrierDate } from "../services/viettelpost-service.js";
import { fingerprint } from "../services/checkout-policy-service.js";
export function carrierWebhookRoutes(db, config) {
  const router = Router();
  router.post(
    "/viettelpost",
    express.json({ limit: "32kb" }),
    async (req, res) => {
      if (!config.VTP_WEBHOOK_SECRET || !verifyWebhook(config, req.body?.TOKEN))
        throw new AppError(
          401,
          "WEBHOOK_UNAUTHORIZED",
          "Webhook không hợp lệ.",
        );
      const input = validate(webhookInput, req.body),
        d = input.DATA;
      carrierDate(d.ORDER_STATUSDATE);
      // Store only the necessary fields: no shared secret, address, POD or carrier employee PII.
      const payload = {
        ORDER_NUMBER: d.ORDER_NUMBER,
        ORDER_STATUS: d.ORDER_STATUS,
        ORDER_STATUSDATE: d.ORDER_STATUSDATE,
        ...(d.MONEY_COLLECTION !== undefined
          ? { MONEY_COLLECTION: d.MONEY_COLLECTION }
          : {}),
      };
      await db.carrierWebhook.upsert({
        where: { digest: fingerprint(payload) },
        create: { digest: fingerprint(payload), payload },
        update: {},
      });
      res
        .set("Cache-Control", "no-store")
        .status(200)
        .json({ status: 200, error: false, message: "OK" });
    },
  );
  return router;
}
