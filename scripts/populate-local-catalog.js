import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { publicCategories } from "../src/backend/services/catalog-service.js";
import { visibleCategories } from "../src/backend/services/cart-service.js";
import { mediaUrl } from "../src/backend/services/media-service.js";
import { commerceTransaction } from "../src/backend/services/checkout-service.js";
import {
  assertPermission,
  auditAdmin,
  catalogWriteLock,
} from "../src/backend/services/admin-service.js";
import { jsonSafe } from "../src/backend/utils/response.js";
import { slugify } from "../src/frontend/utils/slugify.js";

import {
  researchedProducts,
  productFacts,
  productDescription,
  referenceBrand,
  contentCode,
} from "./catalog-content.js";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url))),
  config = getConfig(),
  url = new URL(config.DATABASE_URL);
if (
  !["development", "test"].includes(config.NODE_ENV) ||
  !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
  !/^\/[^/]+_(dev|test)$/.test(url.pathname)
)
  throw Error(
    "Local catalog samples are restricted to local development/test databases.",
  );
const source = "local-display-catalog-v1",
  reason =
    "Nhập sản phẩm mẫu hiển thị local; giá/tồn/thông số chưa kiểm duyệt cho kinh doanh.",
  quantity = 10;
const fallback = {
  "tan-nhiet": {
    slot: 7,
    base: 650000,
    names: [
      "Tản nhiệt khí RGB",
      "Tản nhiệt nước 240 mm",
      "Tản nhiệt nước 360 mm",
    ],
  },
  "vo-case": {
    slot: 8,
    base: 1200000,
    names: ["Vỏ case kính RGB", "Vỏ case ATX trắng", "Vỏ case Mini Tower"],
  },
  "nguon-psu": {
    slot: 9,
    base: 1400000,
    names: [
      "Nguồn máy tính 650W",
      "Nguồn máy tính 750W",
      "Nguồn máy tính 850W",
    ],
  },
  "ban-phim": {
    slot: 11,
    base: 850000,
    names: ["Bàn phím cơ RGB", "Bàn phím TKL", "Bàn phím không dây"],
  },
  chuot: {
    slot: 12,
    base: 450000,
    names: ["Chuột gaming có dây", "Chuột gaming không dây", "Chuột văn phòng"],
  },
  "tai-nghe": {
    slot: 13,
    base: 650000,
    names: ["Tai nghe gaming", "Tai nghe không dây", "Tai nghe chụp tai"],
  },
  "ghe-gaming": {
    slot: 15,
    base: 3500000,
    names: ["Ghế gaming đen", "Ghế gaming trắng", "Ghế công thái học"],
  },
};
const reference = JSON.parse(
  fs.readFileSync(path.join(root, "src/frontend/reference.json"), "utf8"),
).products;
function imageFor(candidate, categorySlug) {
  if (candidate?.startsWith("/assets/") && mediaUrl(candidate)) {
    const file = path.resolve(
        root,
        "public",
        "." + decodeURIComponent(candidate),
      ),
      assets = path.join(root, "public/assets") + path.sep;
    if (
      file.startsWith(assets) &&
      fs.existsSync(file) &&
      fs.statSync(file).isFile()
    )
      return candidate;
  }
  const slot = fallback[categorySlug]?.slot;
  const asset = {
    7: "cooler",
    8: "case",
    9: "psu",
    11: "keyboard",
    12: "mouse",
    13: "headset",
    15: "chair",
  }[slot];
  return asset === undefined
    ? "/assets/development-catalog.svg"
    : `/assets/local-catalog-${asset}.webp`;
}
function choices(category) {
  const seen = new Set();
  const rows = [
    ...reference,
    ...researchedProducts().map((p) => ({
      ...p,
      category: category.name,
      _categorySlug: p.categorySlug,
    })),
  ]
    .filter(
      (p) =>
        (p._categorySlug
          ? p._categorySlug === category.slug
          : slugify(p.category) === category.slug) &&
        Number.isSafeInteger(p.price) &&
        p.price > 0 &&
        p.price <= 1000000000 &&
        typeof p.name === "string" &&
        typeof p.id === "string",
    )
    .filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    })
    .slice(0, category.slug === "pc-gaming" ? 24 : 8);
  return rows.map((p) => {
    const identity = createHash("sha256")
      .update(category.id + ":" + p.id)
      .digest("hex")
      .slice(0, 24);
    return {
      sourceId: identity,
      categoryId: category.id,
      categoryName: category.name,
      categorySlug: category.slug,
      name: p.name.slice(0, 300),
      slug: (
        "local-" +
        category.slug +
        "-" +
        slugify(p.name).slice(0, 180) +
        "-" +
        identity.slice(0, 6)
      ).slice(0, 350),
      price: p.price,
      facts: p.facts || productFacts(p.specs),
      sourceUrl: p.sourceUrl || "https://ttgshop.vn/",
      images: p.images?.map((i) => i.local) || [
        imageFor(p.image, category.slug),
      ],
      brand:
        typeof p.brand === "string" && p.brand.trim()
          ? referenceBrand(p).trim()
          : "Dữ liệu mẫu local",
      image: imageFor(p.image, category.slug),
      specs: Array.isArray(p.specs)
        ? p.specs.filter((s) => typeof s === "string").slice(0, 20)
        : [],
    };
  });
}
const db = createDatabase(config.DATABASE_URL);
const select = {
  id: true,
  name: true,
  slug: true,
  description: true,
  status: true,
  categoryId: true,
  brandId: true,
  version: true,
  skus: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      price: true,
      compareAtPrice: true,
      active: true,
      warrantyMonths: true,
      balances: {
        orderBy: { id: "asc" },
        select: { id: true, onHand: true, reserved: true, version: true },
      },
    },
  },
};
try {
  const categories = await publicCategories(db),
    leaves = categories.filter(
      (c) => !categories.some((child) => child.parentId === c.id),
    ),
    plan = leaves.flatMap(choices);
  if (!plan.length) throw Error("There are no visible categories to populate.");
  for (const row of plan)
    if (!fs.existsSync(path.join(root, "public", "." + row.image)))
      throw Error("Missing local sample image: " + row.image);
  const overview = leaves.map((c) => ({
    category: c.name,
    slug: c.slug,
    planned: plan.filter((p) => p.categoryId === c.id).length,
  }));
  if (!process.argv.includes("--apply"))
    console.log(
      JSON.stringify(
        {
          mode: "preview",
          plannedProducts: plan.length,
          categories: overview,
          instruction:
            "Use npm run catalog:populate-local -- --apply to add samples. Existing products, prices and inventory are preserved.",
        },
        null,
        2,
      ),
    );
  else {
    const actor = await db.user.findUniqueOrThrow({
      where: {
        emailNormalized:
          process.env.CATALOG_ACTOR_EMAIL || "admin@pcshop.local",
      },
    });
    const before = await db.product.findMany({
      where: { source: { not: source } },
      select,
      orderBy: { id: "asc" },
    });
    // Nullable source rows are user-created products and must also be included.
    const manual = await db.product.findMany({
      where: { source: null },
      select,
      orderBy: { id: "asc" },
    });
    const protectedProducts = [...before, ...manual].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    const destination = path.join(root, ".backend-data/catalog-imports");
    fs.mkdirSync(destination, { recursive: true });
    const stamp = Date.now();
    fs.writeFileSync(
      path.join(destination, stamp + "-before.json"),
      JSON.stringify(jsonSafe(protectedProducts), null, 2) + "\n",
      { mode: 0o600 },
    );
    const warehouse = await commerceTransaction(db, async (tx) => {
      for (const permission of [
        "catalog.write",
        "media.write",
        "inventory.adjust",
      ])
        await assertPermission(tx, actor, permission);
      await catalogWriteLock(tx);
      const sampleBrand = await tx.brand.upsert({
        where: { slug: "local-display-samples" },
        create: {
          slug: "local-display-samples",
          name: "Dữ liệu mẫu local",
          active: true,
        },
        update: {},
      });
      if (!sampleBrand.active)
        throw Error(
          "The sample brand is hidden; existing settings were preserved.",
        );
      const old = await tx.warehouse.findUnique({
        where: { code: "LOCAL-DISPLAY-ONLY" },
      });
      if (old) {
        if (!old.active)
          throw Error(
            "The sample warehouse is disabled; existing settings were preserved.",
          );
        return old;
      }
      const row = await tx.warehouse.create({
        data: {
          code: "LOCAL-DISPLAY-ONLY",
          name: "Kho mẫu hiển thị local",
          active: true,
          address: {
            line1: "Kho dữ liệu mẫu, không phải tồn kho kinh doanh",
            provinceName: "Hà Nội",
            sampleOnly: true,
          },
        },
      });
      await auditAdmin(
        tx,
        actor,
        "warehouse.create",
        "warehouse",
        row.id,
        null,
        { code: row.code, sampleOnly: true },
        reason,
      );
      return row;
    });
    let created = 0,
      skipped = 0;
    for (const item of plan) {
      const result = await commerceTransaction(db, async (tx) => {
        for (const permission of [
          "catalog.write",
          "media.write",
          "inventory.adjust",
        ])
          await assertPermission(tx, actor, permission);
        await catalogWriteLock(tx);
        if (
          await tx.product.findUnique({
            where: { source_sourceId: { source, sourceId: item.sourceId } },
          })
        )
          return false;
        if (!(await visibleCategories(tx)).has(item.categoryId))
          throw Error(
            "A target category became hidden; it was not reactivated.",
          );
        if (await tx.product.findUnique({ where: { slug: item.slug } }))
          throw Error(
            "A product already uses a sample slug; no existing product was overwritten.",
          );
        await tx.$queryRawUnsafe(
          'SELECT id FROM "Warehouse" WHERE id=$1::uuid FOR SHARE',
          warehouse.id,
        );
        if (
          !(await tx.warehouse.findUnique({ where: { id: warehouse.id } }))
            .active
        )
          throw Error("The sample warehouse was disabled.");
        const brandSlug =
          item.brand === "Dữ liệu mẫu local"
            ? "local-display-samples"
            : slugify(item.brand).slice(0, 180);
        let brand = await tx.brand.upsert({
          where: { slug: brandSlug },
          create: {
            slug: brandSlug,
            name: item.brand.slice(0, 150),
            active: true,
          },
          update: {},
        });
        if (!brand.active)
          brand = await tx.brand.findUniqueOrThrow({
            where: { slug: "local-display-samples" },
          });
        if (!brand.active) throw Error("The sample brand became hidden.");
        const product = await tx.product.create({
          data: {
            name: item.name,
            slug: item.slug,
            categoryId: item.categoryId,
            brandId: brand.id,
            status: "draft",
            source,
            sourceId: item.sourceId,
            description: productDescription(item),
          },
        });
        const sku = await tx.sku.create({
          data: {
            productId: product.id,
            code: "LOCAL-CATALOG-" + item.sourceId.toUpperCase(),
            name: "Phiên bản mẫu local",
            kind: "stocked",
            price: BigInt(item.price),
            compareAtPrice: null,
            warrantyMonths: 12,
            active: true,
          },
        });
        for (const [sortOrder, storageKey] of item.images.entries())
          await tx.productImage.create({
            data: {
              productId: product.id,
              storageKey,
              alt: item.name.slice(0, 300),
              sortOrder,
            },
          });
        for (const fact of item.facts) {
          const definition = await tx.specificationDefinition.upsert({
            where: {
              categoryId_code: {
                categoryId: item.categoryId,
                code: contentCode(fact.label),
              },
            },
            create: {
              categoryId: item.categoryId,
              code: contentCode(fact.label),
              label: fact.label,
              dataType: "string",
              active: true,
            },
            update: {},
          });
          if (definition.active && definition.dataType === "string")
            await tx.specificationValue.upsert({
              where: {
                skuId_definitionId: {
                  skuId: sku.id,
                  definitionId: definition.id,
                },
              },
              create: {
                skuId: sku.id,
                definitionId: definition.id,
                value: fact.value,
              },
              update: { value: fact.value },
            });
        }
        const balance = await tx.inventoryBalance.create({
          data: {
            warehouseId: warehouse.id,
            skuId: sku.id,
            onHand: quantity,
            reserved: 0,
          },
        });
        await tx.stockMovement.create({
          data: {
            balanceId: balance.id,
            quantityDelta: quantity,
            reservedDelta: 0,
            actorId: actor.id,
            reason,
            operationKey: source + ":" + item.sourceId,
          },
        });
        await auditAdmin(
          tx,
          actor,
          "inventory.adjust",
          "balance",
          balance.id,
          null,
          { onHand: quantity, sampleOnly: true },
          reason,
        );
        await tx.product.update({
          where: { id: product.id },
          data: { status: "active", version: { increment: 1 } },
        });
        await auditAdmin(
          tx,
          actor,
          "catalog.product-create",
          "product",
          product.id,
          null,
          {
            name: item.name,
            slug: item.slug,
            source,
            sourceId: item.sourceId,
            sampleOnly: true,
          },
          reason,
        );
        return true;
      });
      if (result) created++;
      else skipped++;
    }
    const after = await db.product.findMany({
      where: { id: { in: protectedProducts.map((p) => p.id) } },
      select,
      orderBy: { id: "asc" },
    });
    after.sort((a, b) => a.id.localeCompare(b.id));
    const report = {
      created,
      skipped,
      source,
      stockPerNewSku: quantity,
      existingProductDataPreserved: isDeepStrictEqual(protectedProducts, after),
      categories: await publicCategories(db),
    };
    fs.writeFileSync(
      path.join(destination, stamp + "-result.json"),
      JSON.stringify(jsonSafe(report), null, 2) + "\n",
      { mode: 0o600 },
    );
    console.log(JSON.stringify(jsonSafe(report), null, 2));
    if (!report.existingProductDataPreserved)
      throw Error(
        "Existing catalog data changed during the run; review the local snapshots. No automatic reset was performed.",
      );
  }
} finally {
  await db.$disconnect();
}
