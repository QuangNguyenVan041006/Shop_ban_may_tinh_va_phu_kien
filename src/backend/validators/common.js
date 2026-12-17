import { z } from "zod";
import { AppError } from "../utils/app-error.js";
const integer = (fallback, max) =>
  z.preprocess(
    (v) => (v === undefined ? fallback : v),
    z.coerce.number().int().min(1).max(max),
  );
export const paginationSchema = z
  .object({ page: integer(1, 1000000), pageSize: integer(20, 100) })
  .strict();
export const uuidSchema = z.string().uuid();
export function validate(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Dữ liệu không hợp lệ.",
      parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    );
  return parsed.data;
}
export const pageMeta = (page, pageSize, total) => ({
  page,
  pageSize,
  total,
  totalPages: Math.ceil(total / pageSize),
});
