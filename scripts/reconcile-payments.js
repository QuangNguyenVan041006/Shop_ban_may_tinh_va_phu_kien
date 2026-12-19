import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import {
  processPendingTransfers,
  reconcilePayment,
} from "../src/backend/services/payment-service.js";
const config = getConfig(),
  db = createDatabase(config.DATABASE_URL);
try {
  const processed = await processPendingTransfers(db, config),
    rows = await db.payment.findMany({
      where: {
        provider: "sepay",
        status: { in: ["pending", "expired", "cancelled"] },
      },
      // Manual image QR orders must never be submitted to SePay.
      orderBy: [
        { lastQueriedAt: { sort: "asc", nulls: "first" } },
        { createdAt: "asc" },
      ],
      select: { id: true },
      take: 20,
    });
  let reconciled = 0;
  for (const row of rows) {
    try {
      await reconcilePayment(db, config, row.id);
      reconciled++;
    } catch (e) {
      console.error(
        JSON.stringify({ paymentId: row.id, errorCode: e.code || e.name }),
      );
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  console.log(JSON.stringify({ processed, reconciled }));
} finally {
  await db.$disconnect();
}
