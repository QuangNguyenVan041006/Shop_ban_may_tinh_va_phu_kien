import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { expirePendingOrders } from "../src/backend/services/checkout-service.js";
const config = getConfig(),
  db = createDatabase(config.DATABASE_URL);
try {
  console.log(
    JSON.stringify({ expiredOrders: await expirePendingOrders(db, 100) }),
  );
} catch (error) {
  console.error("Order expiry failed: " + (error.code || error.name));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
