import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { validate } from "../validators/common.js";
export const SEPAY_API = {
  sandbox: "https://userapi-sandbox.sepay.vn/v2",
  production: "https://userapi.sepay.vn/v2",
};
export const normalizeBank = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
export const paymentConfigured = (c) =>
  !!(
    c.SEPAY_ENABLED &&
    c.SEPAY_ACCOUNT_NUMBER &&
    c.SEPAY_BANK_CODE &&
    c.SEPAY_API_TOKEN &&
    c.SEPAY_WEBHOOK_SECRET
  );
export function requirePaymentConfig(c) {
  if (!paymentConfigured(c))
    throw new AppError(
      503,
      "PAYMENT_NOT_CONFIGURED",
      "Cửa hàng chưa bật thanh toán QR SePay.",
    );
}
const equals = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export function verifySepayWebhook(c, headers, raw, now = Date.now()) {
  if (!c.SEPAY_WEBHOOK_SECRET || !Buffer.isBuffer(raw)) return false;
  if (c.SEPAY_WEBHOOK_AUTH === "apikey")
    return equals(headers.authorization, "Apikey " + c.SEPAY_WEBHOOK_SECRET);
  const ts = headers["x-sepay-timestamp"],
    signature = headers["x-sepay-signature"];
  if (
    typeof ts !== "string" ||
    !/^\d{10}$/.test(ts) ||
    Math.abs(now / 1000 - Number(ts)) > 300
  )
    return false;
  const expected =
    "sha256=" +
    createHmac("sha256", c.SEPAY_WEBHOOK_SECRET)
      .update(ts + ".")
      .update(raw)
      .digest("hex");
  return equals(signature, expected);
}
export function bankDate(value) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value))
    throw new AppError(
      422,
      "BANK_DATE_INVALID",
      "Thời gian ngân hàng không hợp lệ.",
    );
  const d = new Date(value.replace(" ", "T") + "+07:00"),
    back = new Date(+d + 7 * 3600000);
  if (
    !Number.isFinite(+d) ||
    back.toISOString().slice(0, 19).replace("T", " ") !== value ||
    +d > Date.now() + 300000
  )
    throw new AppError(
      422,
      "BANK_DATE_INVALID",
      "Thời gian ngân hàng không hợp lệ.",
    );
  return d;
}
const id = z
  .union([
    z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    z.number().int().positive().safe(),
  ])
  .transform(String);
const amount = z.number().int().positive().max(1000000000000);
const incoming = z
  .object({
    id,
    gateway: z.string().min(1).max(50),
    transactionDate: z.string(),
    accountNumber: z.string().regex(/^[A-Za-z0-9]{3,50}$/),
    subAccount: z.string().max(100).nullable().optional(),
    code: z.string().max(100).nullable().optional(),
    content: z.string().max(2000),
    transferType: z.enum(["in", "out"]),
    transferAmount: amount,
    referenceCode: z.string().max(150).nullable().optional(),
  })
  .passthrough();
export function normalizeWebhook(body) {
  const p = validate(incoming, body);
  return {
    providerId: p.id,
    accountNumber: p.accountNumber,
    bankCode: p.gateway,
    referenceCode: p.referenceCode || "",
    content: p.content,
    direction: p.transferType,
    amount: BigInt(p.transferAmount),
    transactionDate: bankDate(p.transactionDate),
  };
}
export function normalizeApiTransfer(p) {
  const direction = p.transfer_type || (Number(p.amount_in) > 0 ? "in" : "out"),
    value = direction === "in" ? p.amount_in : p.amount_out;
  const number =
    typeof value === "number"
      ? value
      : /^\d+(?:\.00)?$/.test(value || "")
        ? Number(value)
        : NaN;
  return normalizeWebhook({
    id: p.id,
    gateway: p.bank_brand_name,
    transactionDate: p.transaction_date,
    accountNumber: p.account_number,
    content: p.transaction_content || "",
    transferType: direction,
    transferAmount: number,
    referenceCode: p.reference_number,
  });
}
export function qrDetails(c, payment) {
  requirePaymentConfig(c);
  if (payment.environment !== c.SEPAY_ENV)
    throw new AppError(
      409,
      "PAYMENT_ENV_CHANGED",
      "Giao dịch thuộc môi trường khác. Vui lòng liên hệ cửa hàng.",
    );
  const params = new URLSearchParams({
    acc: payment.accountNumber,
    bank: payment.bankCode,
    amount: payment.amount.toString(),
    des: payment.reference,
    template: "compact",
    showinfo: "true",
    fullacc: "true",
    holder: payment.accountHolder,
  });
  return {
    qrImageUrl: "https://vietqr.app/img?" + params.toString(),
    accountNumber: payment.accountNumber,
    bankCode: payment.bankCode,
    accountHolder: payment.accountHolder,
    amount: payment.amount,
    content: payment.reference,
    expiresAt: payment.expiresAt,
    environment: payment.environment,
  };
}
export async function sepayGet(c, path, params = {}, fetcher = fetch) {
  if (!c.SEPAY_API_TOKEN || !SEPAY_API[c.SEPAY_ENV])
    throw new AppError(
      503,
      "PAYMENT_API_NOT_CONFIGURED",
      "Chưa có API token SePay.",
    );
  if (!/^\/(transactions|bank-accounts)(?:\/[A-Za-z0-9_-]{1,100})?$/.test(path))
    throw new AppError(
      422,
      "PAYMENT_API_PATH_INVALID",
      "Endpoint không hợp lệ.",
    );
  const url = SEPAY_API[c.SEPAY_ENV] + path + "?" + new URLSearchParams(params);
  try {
    const r = await fetcher(url, {
      method: "GET",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + c.SEPAY_API_TOKEN,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12000),
    });
    const d = await r.json();
    if (!r.ok || d.status !== "success") throw Error();
    return d;
  } catch {
    throw new AppError(
      502,
      "PAYMENT_API_UNAVAILABLE",
      "Không lấy được dữ liệu SePay. Kiểm tra token/môi trường hoặc đối soát lại sau.",
    );
  }
}
