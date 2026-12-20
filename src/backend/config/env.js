import { z } from "zod";
import { loadEnvironment } from "./load-environment.js";
const origin = z
  .string()
  .url()
  .refine((value) => {
    try {
      const u = new URL(value);
      return ["http:", "https:"].includes(u.protocol) && u.origin === value;
    } catch {
      return false;
    }
  }, "Must be an HTTP(S) origin without path/trailing slash");
const schema = z.object({
  STORE_NAME: z.string().trim().min(1).max(150).default("PC & Phụ kiện"),
  OPS_TOKEN: z.string().min(32).max(500).optional(),
  SHOP_CHECKOUT_ENABLED: z.enum(['true','false']).default('true').transform(v=>v==='true'),
  ONLINE_HOLD_SECONDS: z.coerce.number().int().min(300).max(3600).default(900),
  VTP_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  VTP_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  VTP_TOKEN: z.string().min(20).optional(),
  VTP_WEBHOOK_SECRET: z.string().min(32).optional(),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  MEDIA_ROOT: z.string().min(1).default(".backend-data/media"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z
    .string()
    .url()
    .refine((s) => {
      try {
        return ["postgres:", "postgresql:"].includes(new URL(s).protocol);
      } catch {
        return false;
      }
    }, "PostgreSQL URL required"),
  SESSION_SECRET: z.string().min(48),
  APP_ORIGIN: origin,
  CORS_ORIGINS: z.string().optional(),
  LOG_LEVEL: z
    .enum(["silent", "fatal", "error", "warn", "info", "debug"])
    .default("info"),
  BODY_LIMIT: z
    .string()
    .regex(/^\d+(kb|mb)$/i)
    .default("64kb"),
  SESSION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(300)
    .max(2592000)
    .default(86400),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  SHUTDOWN_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60000)
    .default(10000),
});
export function parseEnvironment(input) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw Error(
      "Invalid backend configuration: " +
        result.error.issues
          .map((i) => i.path.join(".") + ": " + i.message)
          .join("; "),
    );
  const config = result.data;
  if (config.VTP_ENABLED && (!config.VTP_TOKEN || !config.VTP_WEBHOOK_SECRET))
    throw Error("VTP_ENABLED requires VTP_TOKEN and VTP_WEBHOOK_SECRET");
  config.allowedOrigins = [
    ...new Set([
      config.APP_ORIGIN,
      ...(config.CORS_ORIGINS || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    ]),
  ];
  for (const value of config.allowedOrigins)
    if (!origin.safeParse(value).success)
      throw Error("Invalid CORS_ORIGINS entry");
  if (
    config.NODE_ENV === "production" &&
    new URL(config.APP_ORIGIN).protocol !== "https:"
  )
    throw Error("Production APP_ORIGIN must use HTTPS");
  if (
    config.NODE_ENV === "production" &&
    /^(change|example|replace)/i.test(config.SESSION_SECRET)
  )
    throw Error("Production SESSION_SECRET must be randomly generated");
  return Object.freeze(config);
}
export function getConfig() {
  loadEnvironment();
  return parseEnvironment(process.env);
}
