import { timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/app-error.js";
export const VTP_ORIGINS = {
  sandbox: "https://partnerdev.viettelpost.vn",
  production: "https://partner.viettelpost.vn",
};
export function verifyWebhook(config, token) {
  const expected = config.VTP_WEBHOOK_SECRET;
  if (!expected || typeof token !== "string") return false;
  const a = Buffer.from(expected),
    b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function carrierDate(value) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!m)
    throw new AppError(
      422,
      "CARRIER_DATE_INVALID",
      "Thời gian Viettel Post không hợp lệ.",
    );
  const [, d, month, y, h, min, s] = m;
  const date = new Date(`${y}-${month}-${d}T${h}:${min}:${s}+07:00`);
  const local = new Date(date.getTime() + 7 * 3600000);
  if (
    !Number.isFinite(date.getTime()) ||
    local.getUTCDate() !== +d ||
    local.getUTCMonth() + 1 !== +month ||
    +h > 23 ||
    +min > 59 ||
    +s > 59 ||
    date > new Date(Date.now() + 300000)
  )
    throw new AppError(
      422,
      "CARRIER_DATE_INVALID",
      "Thời gian Viettel Post không hợp lệ.",
    );
  return date;
}
export function carrierStatus(code) {
  if ([101, 107, 201].includes(code)) return "cancelled";
  if (code === 501) return "delivered";
  if (code === 504) return "returned";
  if (code === 503) return "destroyed";
  if ([505, 515].includes(code)) return "returning";
  if ([506, 507].includes(code)) return "delivery_failed";
  if ([200, 300, 400, 500, 508, 509, 550].includes(code)) return "in_transit";
  if ([102, 103, 104, 202].includes(code)) return "accepted";
  return null;
}
export function viettelPost(config, fetcher = fetch) {
  return {
    async call(path, body) {
      if (!config.VTP_ENABLED || !config.VTP_TOKEN)
        throw new AppError(
          503,
          "CARRIER_NOT_CONFIGURED",
          "Chưa bật kết nối Viettel Post hoặc thiếu token.",
        );
      let response, data;
      try {
        response = await fetcher(VTP_ORIGINS[config.VTP_ENV] + path, {
          method: "POST",
          redirect: "error",
          headers: {
            Token: config.VTP_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(12000),
        });
        data = await response.json();
      } catch {
        throw new AppError(
          502,
          "CARRIER_RESULT_UNKNOWN",
          "Chưa xác định kết quả Viettel Post. Đối chiếu trên cổng hãng trước khi thao tác lại.",
        );
      }
      if (!response.ok || data?.error || data?.status !== 200)
        throw new AppError(
          502,
          "CARRIER_RESULT_UNKNOWN",
          "Viettel Post chưa xác nhận thành công. Cần đối chiếu trên cổng hãng.",
        );
      return data.data;
    },
  };
}
export function carrierPayload(order, policy, input, reference) {
  const p = policy.pickup,
    a = order.addressSnapshot,
    c = order.contactSnapshot;
  const short = (v) => {
    if (Buffer.byteLength(v, "utf8") > 150)
      throw new AppError(
        422,
        "CARRIER_FIELD_TOO_LONG",
        "Tên hoặc địa chỉ vượt giới hạn 150 byte của Viettel Post.",
      );
    return v;
  };
  return {
    ORDER_NUMBER: reference,
    CHECK_UNIQUE: true,
    ORDER_TYPE: 1,
    TYPE: 1,
    SENDER_FULLNAME: short(p.name),
    SENDER_PHONE: p.phone,
    SENDER_ADDRESS: short(p.line1),
    SENDER_PROVINCE: p.provinceId,
    SENDER_DISTRICT: null,
    SENDER_WARD: p.wardId,
    RECEIVER_FULLNAME: short(c.name),
    RECEIVER_PHONE: c.phone,
    RECEIVER_ADDRESS: short([a.line1, a.wardName, a.provinceName].join(", ")),
    RECEIVER_PROVINCE: input.receiverProvinceId,
    RECEIVER_DISTRICT: null,
    RECEIVER_WARD: input.receiverWardId,
    PRODUCT_NAME: "PC và phụ kiện",
    PRODUCT_TYPE: "HH",
    PRODUCT_PRICE: Number(order.subtotal),
    PRODUCT_QUANTITY: order.items.reduce((n, i) => n + i.quantity, 0),
    PRODUCT_WEIGHT: input.weight,
    PRODUCT_LENGTH: input.length,
    PRODUCT_WIDTH: input.width,
    PRODUCT_HEIGHT: input.height,
    ORDER_SERVICE: policy.serviceCode,
    ORDER_PAYMENT: order.paymentMethod === "cod" ? 3 : 1,
    MONEY_COLLECTION: order.paymentMethod === "cod" ? Number(order.grandTotal) : 0,
    EXTRA_MONEY: 0,
    ORDER_NOTE: "Nguoi gui tra cuoc; thu ho dung tong don da xac nhan.",
  };
}
