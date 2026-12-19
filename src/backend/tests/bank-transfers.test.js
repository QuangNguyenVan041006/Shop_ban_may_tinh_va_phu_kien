import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bankTransfersQuery,
  bankTransferFilters,
} from "../validators/bank-transfers.js";

test("bank dashboard validates calendar dates, date order and bounded query inputs", () => {
  assert.equal(
    bankTransfersQuery.safeParse({
      from: "2024-02-29",
      to: "2024-03-01",
      q: "order",
      sort: "amount_desc",
    }).success,
    true,
  );
  for (const query of [
    { from: "2026-02-30" },
    { from: "2026-12-19", to: "2026-12-01" },
    { q: "a".repeat(201) },
    { sort: "invalid" },
    { pageSize: 101 },
  ])
    assert.equal(bankTransfersQuery.safeParse(query).success, false);
});
test("bank day filters include the complete Vietnam calendar day with an exclusive next-day bound", () => {
  const where = bankTransferFilters({
    from: "2026-12-19",
    to: "2026-12-19",
    status: "needs_review",
  });
  assert.equal(
    where.transactionDate.gte.toISOString(),
    "2026-12-18T17:00:00.000Z",
  );
  assert.equal(
    where.transactionDate.lt.toISOString(),
    "2026-12-19T17:00:00.000Z",
  );
  assert.ok(where.status.notIn.includes("accepted"));
});
