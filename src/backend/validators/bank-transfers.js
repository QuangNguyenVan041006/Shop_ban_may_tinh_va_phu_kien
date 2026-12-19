import { z } from "zod";
import { paginationSchema } from "./common.js";

export const reconciledBankStates = [
  "accepted",
  "duplicate",
  "refund_recorded",
  "exception_refunded",
  "exception_refund",
];
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
  }, "Ngày không hợp lệ.");
export const bankTransfersQuery = paginationSchema
  .extend({
    status: z
      .enum([
        "pending",
        "accepted",
        "late",
        "unmatched",
        "amount_mismatch",
        "wrong_account",
        "invalid_date",
        "duplicate",
        "duplicate_credit",
        "debit",
        "refund_recorded",
        "exception_refunded",
        "exception_refund",
        "reconciled",
        "needs_review",
      ])
      .optional(),
    direction: z.enum(["in", "out"]).optional(),
    q: z.string().trim().max(200).optional(),
    from: calendarDate.optional(),
    to: calendarDate.optional(),
    sort: z
      .enum([
        "date_desc",
        "date_asc",
        "amount_desc",
        "amount_asc",
        "reference_asc",
        "reference_desc",
        "order_asc",
        "order_desc",
      ])
      .default("date_desc"),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "Ngày kết thúc phải từ ngày bắt đầu trở đi.",
  });

export function bankTransferFilters(input) {
  const where = { ...(input.direction ? { direction: input.direction } : {}) };
  if (input.status)
    where.status =
      input.status === "reconciled"
        ? { in: reconciledBankStates }
        : input.status === "needs_review"
          ? { notIn: reconciledBankStates }
          : input.status;
  if (input.from || input.to) {
    where.transactionDate = {};
    if (input.from)
      where.transactionDate.gte = new Date(input.from + "T00:00:00+07:00");
    if (input.to)
      where.transactionDate.lt = new Date(
        +new Date(input.to + "T00:00:00+07:00") + 86400000,
      );
  }
  if (input.q) {
    const contains = { contains: input.q, mode: "insensitive" };
    where.OR = [
      { providerId: contains },
      { referenceCode: contains },
      { content: contains },
      { payment: { reference: contains } },
      { payment: { order: { number: contains } } },
    ];
  }
  return where;
}
export function bankTransferOrderBy(sort) {
  const direction = sort.endsWith("_asc") ? "asc" : "desc";
  const primary = sort.startsWith("amount_")
    ? { amount: direction }
    : sort.startsWith("reference_")
      ? { providerId: direction }
      : sort.startsWith("order_")
        ? { payment: { order: { number: direction } } }
        : { transactionDate: direction };
  return [primary, { id: "asc" }];
}
