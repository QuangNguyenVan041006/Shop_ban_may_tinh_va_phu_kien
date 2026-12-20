import { z } from "zod";
import { slug, reason, version } from "./admin.js";
import { internalTarget } from "../services/media-service.js";
export const slots = [
  "cpu",
  "mainboard",
  "ram",
  "gpu",
  "case",
  "psu",
  "storage",
  "cooler",
];
const text = z.string().trim().min(1).max(80);
const positive = z.number().int().min(1).max(10000);
const list = z
  .array(text)
  .min(1)
  .max(30)
  .refine((v) => new Set(v).size === v.length);
const connectors = z
  .object({
    pcie8: z.number().int().min(0).max(12),
    hpwr16: z.number().int().min(0).max(4),
    eps8: z.number().int().min(0).max(4),
  })
  .strict();
export const compatibilitySchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("cpu"),
      socket: text.optional(),
      memoryTypes: list.optional(),
      powerW: positive.optional(),
      integratedGraphics: z.boolean().optional(),
      boardSupportCodes: list.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("mainboard"),
      socket: text.optional(),
      memoryType: text.optional(),
      formFactor: text.optional(),
      maxRamModules: positive.optional(),
      maxRamGB: positive.optional(),
      cpuSupportCodes: list.optional(),
      storageInterfaces: list.optional(),
      requiredConnectors: connectors.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("ram"),
      memoryType: text.optional(),
      formFactor: z.enum(["DIMM", "SODIMM"]).optional(),
      modules: positive.optional(),
      capacityGB: positive.optional(),
      powerW: positive.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gpu"),
      lengthMm: positive.optional(),
      thicknessSlots: positive.optional(),
      powerW: positive.optional(),
      recommendedPsuW: positive.optional(),
      requiredConnectors: connectors.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("case"),
      boardFormFactors: list.optional(),
      maxGpuLengthMm: positive.optional(),
      maxGpuSlots: positive.optional(),
      psuFormFactors: list.optional(),
      maxCoolerHeightMm: positive.optional(),
      driveInterfaces: list.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("psu"),
      wattage: positive.optional(),
      formFactor: text.optional(),
      connectors: connectors.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("storage"),
      deviceType: z.enum(["SSD","HDD"]).optional(),
      capacityGB: positive.optional(),
      interface: text.optional(),
      powerW: positive.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("cooler"),
      sockets: list.optional(),
      heightMm: positive.optional(),
      maxTdpW: positive.optional(),
      powerW: positive.optional(),
    })
    .strict(),
]);
export const selectionSchema = z
  .object(
    Object.fromEntries(slots.map((s) => [s, z.string().uuid().optional()])),
  )
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Chọn ít nhất một linh kiện.");
export const buildInput = z.object({ selection: selectionSchema }).strict();
export const saveBuildInput = buildInput.extend({
  name: z.string().trim().min(1).max(150),
  shared: z.boolean().default(false),
});
export const contentInput = z
  .object({
    title: z.string().trim().min(1).max(200),
    slug,
    kind: z.enum(["article", "policy"]),
    body: z.string().trim().min(1).max(100000),
    excerpt: z.string().max(500),
    active: z.boolean(),
    publishedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();
const schedule = {
  active: z.boolean(),
  startsAt: z.iso.datetime({ offset: true }).nullable(),
  endsAt: z.iso.datetime({ offset: true }).nullable(),
  sortOrder: z.number().int().min(0).max(10000),
};
export const bannerInput = z
  .object({
    code: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .max(80),
    title: z.string().min(1).max(200),
    imageKey: z.string().min(1).max(500),
    target: z
      .string()
      .max(500)
      .refine(
        (v) => internalTarget(v) !== null,
        "Chỉ chấp nhận đường dẫn trong website.",
      ),
    slot: z.enum(["hero", "promo"]),
    ...schedule,
  })
  .strict();
export const dealInput = z
  .object({
    slug,
    title: z.string().min(1).max(200),
    productIds: z
      .array(z.string().uuid())
      .min(1)
      .max(40)
      .refine((v) => new Set(v).size === v.length),
    ...schedule,
  })
  .strict();
export const mutationSchema = (schema) =>
  schema.extend({ reason, expectedVersion: version.optional() }).strict();
