import fs from "node:fs";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
const config = getConfig(),
  target = new URL(config.DATABASE_URL);
if (
  config.NODE_ENV !== "development" ||
  !["localhost", "127.0.0.1", "::1"].includes(target.hostname)
)
  throw Error("Local development database only");
const db = createDatabase(config.DATABASE_URL);
const updateText = (value) =>
  value.replace(/(bảo hành\s*[:–-]?\s*)\d+\s*tháng/giu, "$112 tháng");
try {
  const result = await db.$transaction(
    async (tx) => {
      const products = await tx.product.findMany({
        select: { id: true, name: true, description: true, version: true },
      });
      const skus = await tx.sku.findMany({
        select: { id: true, name: true, warrantyMonths: true, version: true },
      });
      fs.mkdirSync(".backend-data", { recursive: true });
      fs.writeFileSync(
        `.backend-data/warranty-before-${Date.now()}.json`,
        JSON.stringify({ products, skus }, null, 2),
      );
      let changedSkus = 0,
        changedProducts = 0;
      for (const sku of skus) {
        const name = updateText(sku.name);
        if (sku.warrantyMonths !== 12 || name !== sku.name) {
          await tx.sku.update({
            where: { id: sku.id },
            data: { name, warrantyMonths: 12, version: { increment: 1 } },
          });
          changedSkus++;
        }
      }
      for (const product of products) {
        const name = updateText(product.name),
          description = updateText(product.description);
        if (name !== product.name || description !== product.description) {
          await tx.product.update({
            where: { id: product.id },
            data: { name, description, version: { increment: 1 } },
          });
          changedProducts++;
        }
      }
      return {
        totalProducts: products.length,
        totalSkus: skus.length,
        changedSkus,
        changedProducts,
        remainingNon12: await tx.sku.count({
          where: { warrantyMonths: { not: 12 } },
        }),
      };
    },
    { timeout: 30000 },
  );
  console.log(JSON.stringify(result));
} finally {
  await db.$disconnect();
}
