import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { commerceTransaction } from "../src/backend/services/checkout-service.js";
import {
  assertPermission,
  auditAdmin,
  catalogWriteLock,
} from "../src/backend/services/admin-service.js";
import { jsonSafe } from "../src/backend/utils/response.js";
import { slugify } from "../src/frontend/utils/slugify.js";
import {
  productDescription,
  productFacts,
  referenceBrand,
  contentCode,
  researchedProducts,
} from "./catalog-content.js";

const config = getConfig(),
  url = new URL(config.DATABASE_URL);
if (
  !["development", "test"].includes(config.NODE_ENV) ||
  !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
  !/^\/[^/]+_(dev|test)$/.test(url.pathname)
)
  throw Error("Only local sample databases are supported.");
const reference = [
  ...JSON.parse(
    fs.readFileSync(
      new URL("../src/frontend/reference.json", import.meta.url),
      "utf8",
    ),
  ).products,
  ...researchedProducts().map((p) => ({ ...p, category: p.categorySlug })),
];
const db = createDatabase(config.DATABASE_URL);
const include = {
  images: true,
  category: true,
  skus: { include: { specifications: { include: { definition: true } } } },
};
async function commerceSnapshot() {
  const [skus, balances, orders, carts, manual] = await Promise.all([
    db.sku.findMany({ orderBy: { id: "asc" } }),
    db.inventoryBalance.findMany({ orderBy: { id: "asc" } }),
    db.orderItem.findMany({ orderBy: { id: "asc" } }),
    db.cartItem.findMany({ orderBy: [{ cartId: "asc" }, { skuId: "asc" }] }),
    db.product.findMany({
      where: { source: null },
      include,
      orderBy: { id: "asc" },
    }),
  ]);
  return jsonSafe({ skus, balances, orders, carts, manual });
}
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
    include,
  });
  const plan = products
    .filter(
      (p) =>
        /^(DỮ LIỆU MẪU LOCAL|Dữ liệu mẫu|Sản phẩm mẫu|Sản phẩm minh họa)/u.test(
          p.description,
        ) ||
        (p.description.startsWith("## Tổng quan") &&
          p.description.includes("## Đặc điểm nổi bật\n\n## Gợi ý lựa chọn")) ||
        p.description.startsWith(
          "## Tổng quan\n\n" + p.name.replace(/^\[Mẫu\]\s*/u, "") + "\n\n",
        ),
    )
    .map((product) => {
      const match = reference.find(
        (r) =>
          slugify(r.category) === product.category.slug &&
          product.sourceId ===
            createHash("sha256")
              .update(product.categoryId + ":" + r.id)
              .digest("hex")
              .slice(0, 24),
      );
      const facts = match ? match.facts || productFacts(match.specs) : [];
      return { product, match, facts };
    });
  if (!process.argv.includes("--apply"))
    console.log(
      JSON.stringify({
        mode: "preview",
        products: plan.length,
        matchedModels: plan.filter((p) => p.match).length,
      }),
    );
  else {
    const actor = await db.user.findUniqueOrThrow({
      where: {
        emailNormalized:
          process.env.CATALOG_ACTOR_EMAIL || "admin@pcshop.local",
      },
    });
    const protectedBefore = await commerceSnapshot();
    const folder = path.resolve(".backend-data/catalog-imports");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, Date.now() + "-enrichment-before.json"),
      JSON.stringify(jsonSafe(products), null, 2),
    );
    let enriched = 0,
      archived = 0;
    for (const { product, match, facts } of plan)
      await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, actor, "catalog.write");
        await catalogWriteLock(tx);
        const current = await tx.product.findUniqueOrThrow({
          where: { id: product.id },
          include,
        });
        if (current.version !== product.version)
          throw Error("Product changed; retry without overwriting edits.");
        const used =
          (await tx.orderItem.count({
            where: { skuId: { in: product.skus.map((s) => s.id) } },
          })) +
          (await tx.cartItem.count({
            where: { skuId: { in: product.skus.map((s) => s.id) } },
          }));
        // Retire only unused generic samples; products referenced by carts/orders remain available.
        const retire =
          !match &&
          product.source === "local-display-catalog-v1" &&
          product.status === "active" &&
          !used;
        const name = match?.name || product.name;
        const data = {
          description: productDescription({
            name,
            categorySlug: product.category.slug,
            facts,
            sourceUrl: match
              ? match.sourceUrl || "https://ttgshop.vn/"
              : undefined,
          }),
          version: { increment: 1 },
        };
        if (retire) {
          data.status = "archived";
          archived++;
        }
        for (const sku of current.skus) {
          for (const spec of sku.specifications.filter(
            (s) => s.definition.code === "local_display_reference_v1",
          )) {
            await tx.specificationValue.delete({
              where: {
                skuId_definitionId: {
                  skuId: sku.id,
                  definitionId: spec.definitionId,
                },
              },
            });
          }
        }
        if (match) {
          data.name = match.name;
          const brand = await tx.brand.upsert({
            where: { slug: slugify(referenceBrand(match)) },
            create: {
              slug: slugify(referenceBrand(match)),
              name: referenceBrand(match),
              active: true,
            },
            update: {},
          });
          if (brand.active) data.brandId = brand.id;
          for (const sku of current.skus) {
            for (const fact of facts) {
              const def = await tx.specificationDefinition.upsert({
                where: {
                  categoryId_code: {
                    categoryId: product.categoryId,
                    code: contentCode(fact.label),
                  },
                },
                create: {
                  categoryId: product.categoryId,
                  code: contentCode(fact.label),
                  label: fact.label,
                  dataType: "string",
                  active: true,
                },
                update: {},
              });
              if (def.active && def.dataType === "string")
                await tx.specificationValue.upsert({
                  where: {
                    skuId_definitionId: { skuId: sku.id, definitionId: def.id },
                  },
                  create: {
                    skuId: sku.id,
                    definitionId: def.id,
                    value: fact.value,
                  },
                  update: { value: fact.value },
                });
            }
          }
        }
        await tx.product.update({ where: { id: product.id }, data });
        await auditAdmin(
          tx,
          actor,
          "catalog.sample-enrich",
          "product",
          product.id,
          { name: product.name, status: product.status },
          { name, status: data.status || product.status, sampleOnly: true },
          "Chuẩn hóa nội dung mẫu local, giữ nguyên SKU, giá, tồn kho và đơn hàng.",
        );
        enriched++;
      });
    const commercePreserved = isDeepStrictEqual(
      protectedBefore,
      await commerceSnapshot(),
    );
    console.log(JSON.stringify({ enriched, archived, commercePreserved }));
    if (!commercePreserved)
      throw Error("Commerce data changed during import; review snapshots.");
  }
} finally {
  await db.$disconnect();
}
