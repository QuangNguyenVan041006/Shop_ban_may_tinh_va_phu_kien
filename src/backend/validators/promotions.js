import { z } from "zod";
export const couponCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,40}$/);
export const promotionInput = z
  .object({
    code: couponCode,
    name: z.string().trim().min(1).max(150),
    active: z.boolean(),
    kind: z.enum(["fixed", "percent"]),
    value: z.number().int().positive().max(1000000000),
    minimumSubtotal: z.number().int().min(0).max(1000000000),
    maximumDiscount: z.number().int().positive().max(1000000000),
    maxUses: z.number().int().positive().max(1000000),
    perUserLimit: z.number().int().positive().max(1000),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    skuIds: z.array(z.string().uuid()).max(200).default([]),
    categoryIds: z.array(z.string().uuid()).max(100).default([]),
    reason: z.string().trim().min(3).max(300),
    expectedVersion: z.number().int().min(0),
  })
  .strict()
  .refine((v) => v.kind !== "percent" || v.value <= 100, {
    message: "Phần trăm không vượt 100.",
    path: ["value"],
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    message: "Ngày kết thúc phải sau ngày bắt đầu.",
    path: ["endsAt"],
  });
