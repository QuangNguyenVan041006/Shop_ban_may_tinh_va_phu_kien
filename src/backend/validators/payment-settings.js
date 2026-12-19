import { z } from "zod";
export const paymentSettingsInput = z
  .object({
    expectedVersion: z.number().int().min(0),
    reason: z.string().trim().min(3).max(300),
    enabled: z.boolean(),
    mode: z.enum(["sepay", "manual"]).default("sepay"),
    qrImageKey: z
      .string()
      .regex(/^\/media\/[a-f0-9]{64}\.webp$/)
      .optional(),
    environment: z.enum(["sandbox", "production"]).default("production"),
    bankCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{2,30}$/)
      .optional(),
    bankGateway: z.string().trim().min(2).max(50).optional(),
    accountNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{3,50}$/)
      .optional(),
    accountHolder: z.string().trim().min(2).max(150).optional(),
    memoPrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,6}$/),
    onlineHoldSeconds: z.number().int().min(300).max(3600),
    webhookAuth: z.enum(["hmac", "apikey"]).default("apikey"),
    apiToken: z.string().trim().min(16).max(500).optional(),
    webhookSecret: z.string().min(32).max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.mode === "manual") {
      if (value.apiToken || value.webhookSecret)
        ctx.addIssue({
          code: "custom",
          path: ["mode"],
          message: "Chế độ hiển thị ảnh QR không sử dụng khóa SePay.",
        });
      if (value.enabled && !value.qrImageKey)
        ctx.addIssue({
          code: "custom",
          path: ["qrImageKey"],
          message: "Tải ảnh QR công ty trước khi bật thanh toán QR.",
        });
    } else
      for (const field of [
        "bankCode",
        "bankGateway",
        "accountNumber",
        "accountHolder",
      ])
        if (!value[field])
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: "Thông tin ngân hàng bắt buộc khi dùng SePay.",
          });
  });
