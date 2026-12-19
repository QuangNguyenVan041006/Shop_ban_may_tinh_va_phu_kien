import fs from "node:fs";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { slugify } from "../src/frontend/utils/slugify.js";
import { commerceTransaction } from "../src/backend/services/checkout-service.js";
import {
  assertPermission,
  auditAdmin,
  catalogWriteLock,
} from "../src/backend/services/admin-service.js";

const config = getConfig(),
  url = new URL(config.DATABASE_URL);
if (
  !["development", "test"].includes(config.NODE_ENV) ||
  !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
  !/^\/[^/]+_(dev|test)$/.test(url.pathname)
)
  throw Error("Only local development/test databases are supported.");
const assets = {
  "ban-phim": "keyboard",
  chuot: "mouse",
  "tai-nghe": "headset",
  "ghe-gaming": "chair",
  "tan-nhiet": "cooler",
  "vo-case": "case",
  "nguon-psu": "psu",
};
const reference = JSON.parse(
  fs.readFileSync(
    new URL("../src/frontend/reference.json", import.meta.url),
    "utf8",
  ),
).products;
const db = createDatabase(config.DATABASE_URL);
try {
  const products = await db.product.findMany({
    where: {
      source: {
        in: [
          "local-display-catalog-v1",
          "development-catalog-v1",
          "development-seed",
        ],
      },
    },
    include: { category: true, images: true },
  });
  const plan = [];
  for (const product of products) {
    const placeholder = (key) =>
      key === "/assets/development-catalog.svg" ||
      /^\/assets\/local-display-device-\d+\.svg$/.test(key);
    // Only replace original demo placeholders; keep uploaded and edited photos.
    const images = product.images.filter(
      (i) => i.skuId === null && placeholder(i.storageKey),
    );
    if (product.images.length && !images.length) continue;
    const asset = assets[product.category.slug];
    const storageKey = asset
      ? `/assets/local-catalog-${asset}.webp`
      : reference.find((p) => slugify(p.category) === product.category.slug)
          ?.image;
    if (
      !storageKey ||
      !/^\/assets\/[a-zA-Z0-9_.-]+$/.test(storageKey) ||
      !fs.existsSync(new URL("../public" + storageKey, import.meta.url))
    )
      throw Error("Missing image for " + product.category.slug);
    plan.push({ product, images, storageKey });
  }
  if (!process.argv.includes("--apply"))
    console.log(JSON.stringify({ mode: "preview", products: plan.length }));
  else {
    const actor = await db.user.findUniqueOrThrow({
      where: {
        emailNormalized: (
          process.env.CATALOG_ACTOR_EMAIL || "admin@pcshop.local"
        )
          .trim()
          .toLowerCase(),
      },
    });
    for (const { product, images, storageKey } of plan)
      await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, actor, "catalog.write");
        await assertPermission(tx, actor, "media.write");
        await catalogWriteLock(tx);
        const current = await tx.product.findUniqueOrThrow({
          where: { id: product.id },
          include: { images: true },
        });
        if (
          current.version !== product.version ||
          JSON.stringify(current.images) !== JSON.stringify(product.images)
        )
          throw Error(
            "Product changed during refresh; retry without overwriting edits.",
          );
        const alt = "Ảnh minh họa dữ liệu mẫu: " + product.name;
        if (!images.length)
          await tx.productImage.create({
            data: { productId: product.id, storageKey, alt, sortOrder: 0 },
          });
        else
          for (const image of images)
            await tx.productImage.update({
              where: { id: image.id },
              data: { storageKey, alt },
            });
        await tx.product.update({
          where: { id: product.id },
          data: { version: { increment: 1 } },
        });
        await auditAdmin(
          tx,
          actor,
          "product.images.refresh",
          "product",
          product.id,
          { images: product.images },
          { storageKey, sampleOnly: true },
          "Bổ sung ảnh minh họa cho dữ liệu mẫu local; giữ nguyên giá và tồn kho.",
        );
      });
    console.log(
      JSON.stringify({ updated: plan.length, userImagesPreserved: true }),
    );
  }
} finally {
  await db.$disconnect();
}
