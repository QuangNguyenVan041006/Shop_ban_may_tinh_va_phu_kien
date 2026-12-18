import { z } from "zod";
import { checkoutPolicySchema, versionSchema } from "./commerce.js";
export const text = z.string().trim().min(1).max(300);
export const why = z.string().trim().min(1).max(1000);
const positive = z.number().int().positive().max(2147483647);
const money = z.number().int().min(0).max(1000000000);
const address = z
  .object({
    name: text,
    phone: z.string().regex(/^(0\d{9}|\+84\d{9})$/),
    line1: text,
    provinceId: positive,
    wardId: positive,
  })
  .strict();
export const fulfillmentPolicyInput = z
  .object({
    expectedVersion: z.number().int().min(0),
    reason: why,
    testOnly: z.boolean(),
    configuration: z
      .object({
        pickup: address,
        handlingDays: z.number().int().min(0).max(30),
        returnDays: z.number().int().min(0).max(365),
        terms: why,
        serviceCode: z
          .string()
          .trim()
          .regex(/^[A-Z0-9_]{1,20}$/),
      })
      .strict(),
  })
  .strict();
export const checkoutPolicyInput = z
  .object({
    configuration: checkoutPolicySchema,
    testOnly: z.boolean(),
    reason: why,
  })
  .strict();
export const shipmentInput = z
  .object({
    expectedVersion: versionSchema,
    mode: z.enum(["manual", "api"]),
    receiverProvinceId: positive,
    receiverWardId: positive,
    weight: positive.max(1000000),
    length: positive.max(500),
    width: positive.max(500),
    height: positive.max(500),
    reason: why,
  })
  .strict();
export const shipmentActionInput = z
  .object({
    expectedVersion: versionSchema,
    action: z.enum(["submit", "cancel", "attach", "event"]),
    trackingNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,100}$/)
      .optional(),
    status: z
      .enum([
        "accepted",
        "in_transit",
        "delivery_failed",
        "returning",
        "returned",
        "delivered",
        "cancelled",
        "destroyed",
      ])
      .optional(),
    reference: text.max(150).optional(),
    reason: why,
  })
  .strict();
export const caseInput = z
  .object({
    kind: z.enum(["return", "warranty"]),
    reason: why,
    evidence: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
    items: z
      .array(
        z
          .object({
            orderItemId: z.string().uuid(),
            quantity: positive.max(99),
            serial: z.string().trim().min(1).max(150).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(99),
  })
  .strict();
export const caseActionInput = z
  .object({
    expectedVersion: versionSchema,
    action: z.enum([
      "approve",
      "reject",
      "receive",
      "inspect",
      "repair",
      "resolve",
      "approve_refund",
      "close",
    ]),
    reason: why,
    reference: text.max(150).optional(),
    receipts: z
      .array(
        z
          .object({
            balanceId: z.string().uuid(),
            quantity: positive,
            disposition: z.enum(["saleable", "damaged", "customer"]).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200)
      .optional(),
    resolution: z
      .enum([
        "repaired",
        "replaced",
        "refund",
        "rejected",
        "returned_to_customer",
        "restocked",
      ])
      .optional(),
    amount: money.optional(),
  })
  .strict();
export const serialInput = z
  .object({
    expectedVersion: versionSchema,
    skuId: z.string().uuid(),
    serial: z.string().trim().min(1).max(150),
    warrantyMonths: z.number().int().min(0).max(120),
    reason: why,
  })
  .strict();
export const webhookInput = z
  .object({
    TOKEN: z.string().max(500),
    DATA: z
      .object({
        ORDER_NUMBER: z.string().min(1).max(100),
        ORDER_REFERENCE: z.string().max(100).optional(),
        ORDER_STATUS: z.number().int(),
        ORDER_STATUSDATE: z.string().min(1).max(50),
        MONEY_COLLECTION: money.optional(),
      })
      .passthrough(),
  })
  .strict();
