import { z } from "zod";
export const refundInput = z
  .object({
    expectedVersion: z.number().int().positive(),
    amount: z.number().int().positive().max(1000000000),
    reason: z.string().trim().min(3).max(300),
    serviceCaseId: z.string().uuid().optional(),
  })
  .strict();
export const refundActionInput = z
  .object({
    expectedVersion: z.number().int().positive(),
    action: z.enum([
      "approve",
      "reject",
      "mark_pending",
      "confirm_success",
      "confirm_failed",
    ]),
    reason: z.string().trim().min(3).max(300),
    evidence: z.string().trim().min(3).max(150),
    bankTransferId: z.string().uuid().optional(),
  })
  .strict();
