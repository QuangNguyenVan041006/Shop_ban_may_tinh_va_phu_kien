import { z } from "zod";
const money = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative().max(1_000_000_000));
export const pcAdvisorQuery = z
  .object({
    purpose: z.enum(["office", "programming", "gaming", "design", "video"]),
    minPrice: money,
    maxPrice: money.pipe(z.number().positive()),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict()
  .refine((v) => v.minPrice <= v.maxPrice, {
    path: ["maxPrice"],
    message: "Ngân sách tối đa phải lớn hơn hoặc bằng tối thiểu.",
  });
