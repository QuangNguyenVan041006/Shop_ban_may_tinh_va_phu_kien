import { z } from "zod";
export const email = z.string().trim().toLowerCase().email().max(254);
export const registrationPassword = z
  .string()
  .min(6, "Mật khẩu cần ít nhất 6 ký tự.")
  .max(128);
export const password = z
  .string()
  .min(12, "Mật khẩu cần ít nhất 12 ký tự.")
  .max(128);
export const name = z.string().trim().min(1).max(100);
export const phone = z
  .string()
  .trim()
  .regex(/^(?:0\d{9}|\+84\d{9})$/, "Số điện thoại không hợp lệ.");
export const address = z
  .object({
    recipient: name,
    phone,
    line1: z.string().trim().min(1).max(300),
    line2: z.string().trim().max(300).optional(),
    wardName: name,
    provinceName: name,
    wardCode: z.string().max(30).optional(),
    provinceCode: z.string().max(30).optional(),
    countryCode: z.literal("VN").default("VN"),
  })
  .strict();
