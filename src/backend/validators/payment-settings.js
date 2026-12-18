import { z } from "zod";
export const paymentSettingsInput = z
  .object({
    expectedVersion: z.number().int().min(0),
    reason: z.string().trim().min(3).max(300),
    enabled: z.boolean(),
    environment: z.enum(["sandbox", "production"]),
    bankCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{2,30}$/),
    bankGateway: z.string().trim().min(2).max(50),
    accountNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{3,50}$/),
    accountHolder: z.string().trim().min(2).max(150),
    memoPrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,6}$/),
    onlineHoldSeconds: z.number().int().min(300).max(3600),
    webhookAuth: z.enum(["hmac", "apikey"]),
    apiToken: z.string().trim().min(16).max(500).optional(),
    webhookSecret: z.string().min(32).max(500).optional(),
  })
  .strict();
