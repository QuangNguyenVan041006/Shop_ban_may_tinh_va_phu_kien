import { seedCatalog } from "./catalog-seed.js";
import { pathToFileURL } from "node:url";
import { getConfig } from "../config/env.js";
import { createDatabase } from "./client.js";
import { bootstrapRoles } from "./bootstrap.js";
export async function seedDevelopment(db, mode) {
  if (!["development", "test"].includes(mode))
    throw Error("Development seed is disabled outside development/test");
  await db.$transaction(
    async (tx) => {
      await bootstrapRoles(tx);
      const category = await tx.category.upsert({
        where: { slug: "cpu" },
        create: { slug: "cpu", name: "CPU" },
        update: {},
      });
      for (const [slug, name] of [
        ["pc-gaming", "PC Gaming"],
        ["ram", "RAM"],
        ["mainboard", "Mainboard"],
        ["vga-card-man-hinh", "VGA - Card màn hình"],
        ["man-hinh", "Màn hình"],
      ])
        await tx.category.upsert({
          where: { slug },
          create: { slug, name },
          update: {},
        });
      const brand = await tx.brand.upsert({
        where: { slug: "development-fixture" },
        create: { slug: "development-fixture", name: "Development fixture" },
        update: {},
      });
      const product = await tx.product.upsert({
        where: { slug: "development-cpu-example" },
        create: {
          categoryId: category.id,
          brandId: brand.id,
          name: "CPU thử nghiệm — không bán",
          slug: "development-cpu-example",
          description:
            "Dữ liệu phát triển, không dùng làm giá hoặc tồn kho thực tế.",
          status: "draft",
          source: "development-seed",
          sourceId: "cpu-example",
        },
        update: {},
      });
      const sku = await tx.sku.upsert({
        where: { code: "DEV-CPU-001" },
        create: {
          productId: product.id,
          code: "DEV-CPU-001",
          name: "Development CPU",
          price: 1000000n,
          warrantyMonths: 12,
          active: false,
        },
        update: {},
      });
      const warehouse = await tx.warehouse.upsert({
        where: { code: "HN-DEV" },
        create: {
          code: "HN-DEV",
          name: "Kho thử nghiệm Hà Nội",
          address: { provinceName: "Hà Nội", developmentOnly: true },
          active: false,
        },
        update: {},
      });
      await tx.inventoryBalance.upsert({
        where: {
          warehouseId_skuId: { warehouseId: warehouse.id, skuId: sku.id },
        },
        create: {
          warehouseId: warehouse.id,
          skuId: sku.id,
          onHand: 0,
          reserved: 0,
        },
        update: {},
      });
    },
    { timeout: 20000 },
  );
  await seedCatalog(db, mode);
}
async function main() {
  const config = getConfig();
  if (!["development", "test"].includes(config.NODE_ENV))
    throw Error("Development seed is disabled outside development/test");
  const db = createDatabase(config.DATABASE_URL);
  try {
    await seedDevelopment(db, config.NODE_ENV);
    console.log(
      "Development seed complete; existing products, prices and stock were not overwritten. No admin account was created.",
    );
  } finally {
    await db.$disconnect();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error("Seed failed: " + (error.code || error.name));
    process.exitCode = 1;
  });
