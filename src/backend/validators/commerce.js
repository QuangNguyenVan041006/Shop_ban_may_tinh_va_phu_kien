import { z } from "zod";
export const checkoutPolicySchema = z
  .object({
    version: z.string().trim().min(1).max(60),
    currency: z.literal("VND"),
    taxMode: z.literal("included"),
    quoteTtlSeconds: z.number().int().min(60).max(3600),
    codHoldSeconds: z.number().int().min(300).max(604800),
    codMaxAmount: z.number().int().positive().max(1000000000),
    assemblyFee: z.number().int().min(0).max(10000000),
    shippingRates: z
      .array(
        z
          .object({
            provinceName: z.string().trim().min(1).max(100),
            wardNames: z
              .array(z.string().trim().min(1).max(100))
              .min(1)
              .optional(),
            fee: z.number().int().min(0).max(10000000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
export const versionSchema = z.number().int().min(1).max(2147483646);
export const cartAddSchema = z
  .object({
    skuId: z.string().uuid(),
    quantity: z.number().int().min(1).max(99),
    expectedVersion: versionSchema,
  })
  .strict();
export const cartChangeSchema = z
  .object({
    quantity: z.number().int().min(0).max(99),
    expectedVersion: versionSchema,
  })
  .strict();
export const contactSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    phone: z
      .string()
      .trim()
      .transform((v) => v.replace(/[ .-]/g, ""))
      .pipe(z.string().regex(/^(?:0\d{9}|\+84\d{9})$/)),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
  })
  .strict();
export const quoteSchema = z
  .object({
    cartVersion: versionSchema,
    recipient: contactSchema,
    address: z
      .object({
        line1: z.string().trim().min(1).max(300),
        wardName: z.string().trim().min(1).max(100),
        provinceName: z.string().trim().min(1).max(100),
        countryCode: z.literal("VN"),
      })
      .strict(),
    shippingMethod: z.literal("standard"),
    paymentMethod: z.enum(["cod", "bank_qr"]).default("cod"),
    couponCode: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export const orderCreateSchema = z
  .object({
    quoteId: z.string().uuid(),
    paymentMethod: z.enum(["cod", "bank_qr"]),
    contact: contactSchema,
    note: z.string().trim().max(1000).default(""),
    policyVersion: z.string().min(1).max(80),
  })
  .strict();
export const cancelSchema = z
  .object({
    expectedVersion: versionSchema,
    reason: z.string().trim().min(1).max(300),
  })
  .strict();
