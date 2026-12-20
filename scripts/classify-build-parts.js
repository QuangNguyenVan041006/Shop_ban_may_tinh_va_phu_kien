import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { compatibilitySchema } from "../src/backend/validators/experience.js";
import { Prisma } from "@prisma/client";
const config = getConfig();
const target = new URL(config.DATABASE_URL);
if (
  config.NODE_ENV !== "development" ||
  !["localhost", "127.0.0.1", "::1"].includes(target.hostname)
)
  throw Error("Local development database only");
const db = createDatabase(config.DATABASE_URL);
const mapping = {
  cpu: "cpu",
  mainboard: "mainboard",
  ram: "ram",
  "vga-card-man-hinh": "gpu",
  "vo-case": "case",
  "nguon-psu": "psu",
  "o-cung-ssd-hdd": "storage",
  "tan-nhiet": "cooler",
};
try {
  const rows = await db.sku.findMany({
    include: { product: { include: { category: true } } },
  });
  const counts = {};
  await db.$transaction(async (tx) => {
    for (const row of rows) {
      const type = mapping[row.product.category.slug];
      if (
        !type ||
        row.compatibility !== null ||
        /laptop|sodimm|so-dimm/i.test(row.product.name)
      )
        continue;
      // Classify only. Never fabricate socket, wattage, BIOS or physical dimensions.
      const compatibility = compatibilitySchema.parse({ type });
      const updated = await tx.sku.updateMany({
        where: { id: row.id, compatibility: { equals: Prisma.DbNull } },
        data: { compatibility },
      });
      counts[type] = (counts[type] || 0) + updated.count;
    }
  });
  console.log(JSON.stringify({ classified: counts }));
} finally {
  await db.$disconnect();
}
