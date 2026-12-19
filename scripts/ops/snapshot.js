import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { getConfig } from "../../src/backend/config/env.js";
import { createDatabase } from "../../src/backend/database/client.js";
import { openPaymentSecrets } from "../../src/backend/services/payment-settings-service.js";
const config = getConfig(),
  db = createDatabase(config.DATABASE_URL);
try {
  const counts = {};
  for (const model of [
    "user",
    "category",
    "brand",
    "product",
    "sku",
    "cart",
    "quote",
    "order",
    "orderItem",
    "inventoryBalance",
    "reservation",
    "stockMovement",
    "cashEvent",
    "payment",
    "paymentSettings",
    "outboxEvent",
    "auditLog",
    "savedBuild",
    "productReview",
    "mediaAsset",
  ])
    counts[model] = await db[model].count();
  const invalid = await db.inventoryBalance.count({
    where: { OR: [{ onHand: { lt: 0 } }, { reserved: { lt: 0 } }] },
  });
  const payments = await db.paymentSettings.findMany();
  for (const row of payments) openPaymentSecrets(config, row.encryptedSecrets);
  const media = {};
  function walk(dir, prefix = "") {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + entry.name,
        file = path.join(dir, entry.name);
      if (entry.isSymbolicLink())
        throw Error("Media symlinks are not supported");
      if (entry.isDirectory()) walk(file, name + "/");
      else
        media[name] = createHash("sha256")
          .update(fs.readFileSync(file))
          .digest("hex");
    }
  }
  walk(config.MEDIA_ROOT);
  console.log(
    JSON.stringify({
      counts,
      media,
      inventoryNonNegative: invalid === 0,
      paymentSecretsReadable: true,
    }),
  );
} finally {
  await db.$disconnect();
}
