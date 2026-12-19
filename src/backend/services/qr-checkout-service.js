import { AppError } from "../utils/app-error.js";
import { mediaUrl } from "./media-service.js";
import { paymentConfigured, qrDetails } from "./sepay-service.js";

export function qrCheckoutConfigured(config) {
  return config.PAYMENT_MODE === "manual"
    ? Boolean(config.MANUAL_QR_ENABLED && mediaUrl(config.MANUAL_QR_IMAGE_KEY))
    : paymentConfigured(config);
}
export function requireQrCheckoutConfig(config) {
  if (!qrCheckoutConfigured(config))
    throw new AppError(
      503,
      "PAYMENT_NOT_CONFIGURED",
      "Cửa hàng chưa bật hoặc chưa tải ảnh QR thanh toán.",
    );
}
export function checkoutQrDetails(config, payment) {
  if (payment.provider !== "manual_qr") return qrDetails(config, payment);
  const url = mediaUrl(payment.qrImageKey);
  if (!url)
    throw new AppError(
      503,
      "PAYMENT_QR_MISSING",
      "Đơn hàng chưa có ảnh QR thanh toán hợp lệ.",
    );
  return {
    qrImageUrl: url,
    amount: payment.amount,
    content: payment.reference,
    expiresAt: payment.expiresAt,
    environment: "manual",
    confirmationMode: "manual",
  };
}
