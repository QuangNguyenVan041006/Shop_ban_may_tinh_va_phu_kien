import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { openNotification } from "../src/backend/services/notification-service.js";
const id = process.argv[2];
if (id === "--help") {
  console.log("Development only: npm run notifications:preview -- EVENT_UUID");
  process.exit(0);
}
const config = getConfig();
if (
  !["development", "test"].includes(config.NODE_ENV) ||
  !["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(config.DATABASE_URL).hostname,
  )
)
  throw Error(
    "Notification preview is limited to local development/test databases",
  );
if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id || ""))
  throw Error("An explicit notification event UUID is required");
const db = createDatabase(config.DATABASE_URL);
try {
  const event = await db.outboxEvent.findUnique({ where: { id } });
  if (
    !event ||
    ![
      "account.password-reset",
      "account.password-changed",
      "order.access-code",
    ].includes(event.type)
  )
    throw Error("Notification not found");
  // Intentional operator output, never called automatically or through an HTTP endpoint.
  console.log(
    JSON.stringify(
      openNotification(event.payload, config.SESSION_SECRET),
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Notification preview failed: " + (error.code || error.name));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
