import { z } from "zod";
const numeric = z.union([
  z.number(),
  z.string().regex(/^\d+$/).transform(Number),
]);
const integer = (defaultValue, max) =>
  z.preprocess(
    (v) => (v === undefined ? defaultValue : v),
    numeric.pipe(z.number().int().min(1).max(max)),
  );
const money = numeric
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
  .optional();
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(350);
export const productQuerySchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    category: slug.optional(),
    brand: slug.optional(),
    minPrice: money,
    maxPrice: money,
    sort: z
      .enum(["newest", "price_asc", "price_desc", "name_asc"])
      .default("newest"),
    page: integer(1, 1000000),
    pageSize: integer(20, 100),
  })
  .strict()
  .refine(
    (v) =>
      v.minPrice === undefined ||
      v.maxPrice === undefined ||
      v.minPrice <= v.maxPrice,
    {
      path: ["maxPrice"],
      message: "Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.",
    },
  );
export const productSlugSchema = slug;
