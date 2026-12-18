import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { processCarrierWebhooks } from "../src/backend/services/fulfillment-service.js";
const db = createDatabase(getConfig().DATABASE_URL);
try {
  console.log(JSON.stringify({ processed: await processCarrierWebhooks(db) }));
} finally {
  await db.$disconnect();
}
