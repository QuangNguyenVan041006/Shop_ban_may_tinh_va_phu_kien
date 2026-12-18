import { z } from "zod";
import { paginationSchema } from "./common.js";
export const reason = z.string().trim().min(3).max(300);
export const version = z.number().int().min(1).max(2147483646);
export const slug = z
  .string()
  .min(1)
  .max(180)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const money = z.number().int().min(0).max(1000000000);
export const listQuery = paginationSchema
  .extend({
    q: z.string().trim().max(150).optional(),
    status: z.string().max(30).optional(),
  })
  .strict();
export const categoryInput = z
  .object({
    name: z.string().trim().min(1).max(150),
    slug,
    parentId: z.string().uuid().nullable().default(null),
    active: z.boolean(),
    storefrontOrder: z.number().int().min(0).max(10000).default(0),
  })
  .strict();
export const brandInput = z
  .object({
    name: z.string().trim().min(1).max(150),
    slug,
    active: z.boolean(),
  })
  .strict();
export const specInput = z
  .object({
    categoryId: z.string().uuid(),
    code: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9_]+$/),
    label: z.string().trim().min(1).max(150),
    dataType: z.enum(["text", "string", "number", "boolean", "list"]),
    unit: z.string().trim().max(30).nullable().default(null),
    active: z.boolean().default(true),
  })
  .strict();
export const productInput = z
  .object({
    categoryId: z.string().uuid(),
    brandId: z.string().uuid(),
    name: z.string().trim().min(1).max(300),
    slug: slug.max(350),
    description: z.string().max(100000),
    status: z.enum(["draft", "active", "archived"]),
  })
  .strict();
export const skuInput = z
  .object({
    code: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(200),
    kind: z.enum(["stocked", "bundle"]),
    price: money,
    compareAtPrice: money.nullable().default(null),
    warrantyMonths: z.number().int().min(0).max(120),
    active: z.boolean(),
    components: z
      .array(
        z
          .object({
            skuId: z.string().uuid(),
            quantity: z.number().int().min(1).max(100),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    specifications: z
      .array(
        z
          .object({
            definitionId: z.string().uuid(),
            value: z.union([
              z.string().max(3000),
              z.number().finite(),
              z.boolean(),
              z.array(z.string().max(200)).max(100),
            ]),
          })
          .strict(),
      )
      .max(100)
      .default([]),
  })
  .strict()
  .refine((s) => s.compareAtPrice === null || s.compareAtPrice >= s.price, {
    message: "Giá so sánh không được nhỏ hơn giá bán.",
  });
export const warehouseInput = z
  .object({
    code: z.string().trim().min(1).max(50),
    name: z.string().trim().min(1).max(150),
    address: z
      .object({
        line1: z.string().trim().min(1).max(300),
        wardName: z.string().trim().min(1).max(100),
        provinceName: z.string().trim().min(1).max(100),
      })
      .strict(),
    active: z.boolean(),
  })
  .strict();
export const adjustmentInput = z
  .object({
    warehouseId: z.string().uuid(),
    skuId: z.string().uuid(),
    delta: z
      .number()
      .int()
      .min(-1000000)
      .max(1000000)
      .refine((n) => n !== 0),
    expectedVersion: z.number().int().min(0).max(2147483646),
    reason,
  })
  .strict();
export const transitionInput = z
  .object({
    expectedVersion: version,
    status: z.enum([
      "confirmed",
      "packing",
      "shipping",
      "completed",
      "cancelled",
    ]),
    reason,
    reference: z.string().trim().min(3).max(150).optional(),
  })
  .strict();
export const cashInput = z
  .object({
    expectedVersion: version,
    kind: z.enum(["cod_collection", "refund"]),
    serviceCaseId: z.string().uuid().optional(),
    remittance: z
      .object({
        carrierFee: money,
        netRemitted: money,
        shipmentId: z.string().uuid(),
      })
      .strict()
      .optional(),
    amount: money.refine((n) => n > 0),
    reference: z.string().trim().min(3).max(150),
    reason,
    occurredAt: z.iso.datetime({ offset: true }),
  })
  .strict();
export const dateRange = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
  })
  .strict()
  .refine(
    (x) =>
      new Date(x.to) > new Date(x.from) &&
      new Date(x.to) - new Date(x.from) <= 366 * 86400000,
    { message: "Khoảng thời gian phải lớn hơn 0 và không quá 366 ngày." },
  );
export const imageInput = z
  .object({
    storageKey: z.string().max(500),
    alt: z.string().trim().min(1).max(300),
    sortOrder: z.number().int().min(0).max(10000),
    skuId: z.string().uuid().nullable().default(null),
    expectedVersion: version,
    reason,
  })
  .strict();
