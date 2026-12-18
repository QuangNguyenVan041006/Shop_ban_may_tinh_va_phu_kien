import { createHash } from "node:crypto";
import { AppError } from "../utils/app-error.js";
import { validate } from "../validators/common.js";
import { checkoutPolicySchema } from "../validators/commerce.js";
export const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : typeof v === "bigint"
        ? v.toString()
        : v,
  );
export const fingerprint = (value) =>
  createHash("sha256").update(canonical(value)).digest("hex");
export const normalizeRegion = (v) =>
  v
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/^(tinh|thanh pho|tp\.?)[ ]+/, "")
    .trim();
export async function checkoutPolicy(tx, config) {
  await tx.$queryRawUnsafe(
    'SELECT code FROM "CheckoutPolicy" WHERE code=$1 FOR SHARE',
    "current",
  );
  const record = await tx.checkoutPolicy.findUnique({
    where: { code: "current" },
  });
  if (!record || (record.testOnly && config.NODE_ENV !== "test"))
    throw new AppError(
      503,
      "CHECKOUT_NOT_CONFIGURED",
      "Cửa hàng chưa cấu hình chính sách đặt COD. Vui lòng liên hệ cửa hàng.",
    );
  const data = validate(checkoutPolicySchema, record.configuration);
  return {
    ...data,
    policyVersion: data.version + ":" + fingerprint(data).slice(0, 16),
  };
}
export function shippingFee(policy, address) {
  const rates = policy.shippingRates.filter(
    (r) =>
      normalizeRegion(r.provinceName) === normalizeRegion(address.provinceName),
  );
  const rate =
    rates.find((r) =>
      r.wardNames?.some(
        (w) => normalizeRegion(w) === normalizeRegion(address.wardName),
      ),
    ) || rates.find((r) => !r.wardNames);
  if (!rate)
    throw new AppError(
      422,
      "SHIPPING_UNAVAILABLE",
      "Địa chỉ này chưa có biểu phí giao hàng.",
    );
  return rate.fee;
}
export function checkedMoney(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new AppError(
      422,
      "AMOUNT_LIMIT",
      "Giá trị đơn vượt giới hạn hỗ trợ.",
    );
  return value;
}
