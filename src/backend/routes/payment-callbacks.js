import express, { Router } from "express";
import { paymentRuntime } from "../services/payment-settings-service.js";
import {
  verifySepayWebhook,
  normalizeWebhook,
} from "../services/sepay-service.js";
import { ingestBankTransfer } from "../services/payment-service.js";
export function paymentCallbacks(db, base) {
  const router = Router();
  router.post(
    "/sepay",
    express.raw({ type: "application/json", limit: "32kb" }),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      const config = await paymentRuntime(db, base);
      if (!verifySepayWebhook(config, req.headers, req.body))
        return res
          .status(401)
          .json({ success: false, message: "Unauthorized" });
      let data;
      try {
        data = JSON.parse(req.body.toString("utf8"));
      } catch {
        return res
          .status(400)
          .json({ success: false, message: "Invalid JSON" });
      }
      await ingestBankTransfer(db, config, normalizeWebhook(data), "webhook");
      return res.status(201).json({ success: true });
    },
  );
  return router;
}
