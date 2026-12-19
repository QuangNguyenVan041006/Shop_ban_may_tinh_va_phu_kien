import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  hkdfSync,
} from "node:crypto";
import { AppError } from "../utils/app-error.js";
import { commerceTransaction } from "./checkout-service.js";
import { assertPermission, auditAdmin } from "./admin-service.js";
const key = (config) =>
  Buffer.from(
    hkdfSync(
      "sha256",
      config.SESSION_SECRET,
      "pcshop-payment-settings",
      "sepay-credentials-v1",
      32,
    ),
  );
export function sealPaymentSecrets(config, data) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(config), iv);
  cipher.setAAD(Buffer.from("pcshop:payment-settings:current:v1"));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    body.toString("base64url"),
  ].join(".");
}
export function openPaymentSecrets(config, value) {
  try {
    const [version, iv, tag, body] = value.split(".");
    if (version !== "v1") throw Error();
    const cipher = createDecipheriv(
      "aes-256-gcm",
      key(config),
      Buffer.from(iv, "base64url"),
    );
    cipher.setAAD(Buffer.from("pcshop:payment-settings:current:v1"));
    cipher.setAuthTag(Buffer.from(tag, "base64url"));
    return JSON.parse(
      Buffer.concat([
        cipher.update(Buffer.from(body, "base64url")),
        cipher.final(),
      ]).toString("utf8"),
    );
  } catch {
    throw new AppError(
      503,
      "PAYMENT_SETTINGS_UNREADABLE",
      "Không giải mã được cấu hình thanh toán. Kiểm tra khóa môi trường hoặc nhập lại cấu hình bằng quy trình khôi phục.",
    );
  }
}
export async function paymentRuntime(db, base) {
  const row = await db.paymentSettings.findUnique({
    where: { code: "current" },
  });
  if (!row) return { ...base, SEPAY_ENABLED: false };
  const cfg = row.configuration;
  if (cfg.mode === "manual")
    return {
      ...base,
      PAYMENT_MODE: "manual",
      SEPAY_ENABLED: false,
      MANUAL_QR_ENABLED: cfg.enabled,
      MANUAL_QR_IMAGE_KEY: cfg.qrImageKey,
      SEPAY_MEMO_PREFIX: cfg.memoPrefix,
      ONLINE_HOLD_SECONDS: cfg.onlineHoldSeconds,
    };
  const secret = openPaymentSecrets(base, row.encryptedSecrets);
  return {
    ...base,
    PAYMENT_MODE: "sepay",
    SEPAY_ENABLED: cfg.enabled,
    SEPAY_ENV: cfg.environment,
    SEPAY_BANK_CODE: cfg.bankCode,
    SEPAY_BANK_GATEWAY: cfg.bankGateway,
    SEPAY_ACCOUNT_NUMBER: cfg.accountNumber,
    SEPAY_ACCOUNT_HOLDER: cfg.accountHolder,
    SEPAY_MEMO_PREFIX: cfg.memoPrefix,
    SEPAY_WEBHOOK_AUTH: cfg.webhookAuth,
    SEPAY_API_TOKEN: secret.apiToken,
    SEPAY_WEBHOOK_SECRET: secret.webhookSecret,
    ONLINE_HOLD_SECONDS: cfg.onlineHoldSeconds,
  };
}
export function publicSettings(row, config) {
  if (!row)
    return {
      version: 0,
      configuration: null,
      hasApiToken: false,
      hasWebhookSecret: false,
    };
  let secrets;
  try {
    secrets = openPaymentSecrets(config, row.encryptedSecrets);
  } catch {
    return {
      version: row.version,
      configuration: row.configuration,
      hasApiToken: false,
      hasWebhookSecret: false,
      secretsUnreadable: true,
      updatedAt: row.updatedAt,
    };
  }
  return {
    version: row.version,
    configuration: row.configuration,
    hasApiToken: !!secrets.apiToken,
    hasWebhookSecret: !!secrets.webhookSecret,
    updatedAt: row.updatedAt,
  };
}
export async function savePaymentSettings(db, config, actor, input) {
  return commerceTransaction(db, async (tx) => {
    await assertPermission(tx, actor, "payments.configure");
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74128002)");
    const old = await tx.paymentSettings.findUnique({
      where: { code: "current" },
    });
    if ((old?.version || 0) !== input.expectedVersion)
      throw new AppError(
        409,
        "VERSION_CONFLICT",
        "Cài đặt đã thay đổi. Tải lại trước khi lưu.",
      );
    const manual = input.mode === "manual";
    if (
      manual &&
      input.qrImageKey &&
      !(await tx.mediaAsset.findUnique({
        where: { storageKey: input.qrImageKey },
      }))
    )
      throw new AppError(
        422,
        "INVALID_QR_IMAGE",
        "Ảnh QR phải được tải lên hệ thống trước khi lưu.",
      );
    let secrets =
      !manual && old && !(input.apiToken && input.webhookSecret)
        ? openPaymentSecrets(config, old.encryptedSecrets)
        : {};
    if (input.apiToken) secrets.apiToken = input.apiToken;
    if (input.webhookSecret) secrets.webhookSecret = input.webhookSecret;
    if (
      !manual &&
      input.enabled &&
      (!secrets.apiToken || !secrets.webhookSecret)
    )
      throw new AppError(
        422,
        "PAYMENT_CREDENTIALS_REQUIRED",
        "Cần API token và secret webhook trước khi bật tự động xác nhận.",
      );
    if (old) {
      const previous = old.configuration;
      if (
        (previous.mode || "sepay") !== (input.mode || "sepay") ||
        previous.environment !== input.environment ||
        previous.accountNumber !== input.accountNumber ||
        previous.bankGateway !== input.bankGateway
      ) {
        if (
          await tx.payment.count({
            where: {
              status: { in: ["pending", "succeeded"] },
              OR: [{ status: "pending" }, { exception: { not: null } }],
            },
          })
        )
          throw new AppError(
            409,
            "PAYMENT_MERCHANT_IN_USE",
            "Còn giao dịch chờ/ngoại lệ. Đối soát trước khi đổi ngân hàng hoặc môi trường.",
          );
      }
    }
    const {
      expectedVersion,
      reason,
      apiToken,
      webhookSecret,
      ...configuration
    } = input;
    const row = await tx.paymentSettings.upsert({
      where: { code: "current" },
      create: {
        code: "current",
        configuration,
        encryptedSecrets: sealPaymentSecrets(config, secrets),
        updatedBy: actor.id,
      },
      update: {
        configuration,
        encryptedSecrets:
          manual && old
            ? old.encryptedSecrets
            : sealPaymentSecrets(config, secrets),
        updatedBy: actor.id,
        version: { increment: 1 },
      },
    });
    await auditAdmin(
      tx,
      actor,
      "payment.settings-save",
      "payment-settings",
      "current",
      old?.configuration || null,
      {
        ...configuration,
        apiTokenChanged: !!apiToken,
        webhookSecretChanged: !!webhookSecret,
      },
      reason,
    );
    return publicSettings(row, config);
  });
}
