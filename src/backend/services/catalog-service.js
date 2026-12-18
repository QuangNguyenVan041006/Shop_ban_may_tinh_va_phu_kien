import { Prisma } from "@prisma/client";
import { AppError } from "../utils/app-error.js";
import { jsonSafe } from "../utils/response.js";
import { pageMeta } from "../validators/common.js";
import { mediaUrl } from "./media-service.js";
const activeSkuWhere = { active: true };
export const visibleCategoriesSql = Prisma.sql`WITH RECURSIVE visible_categories AS (SELECT id FROM "Category" WHERE "parentId" IS NULL AND active=true UNION ALL SELECT c.id FROM "Category" c JOIN visible_categories v ON c."parentId"=v.id WHERE c.active=true)`;
const skuInclude = {
  specifications: { include: { definition: true } },
  images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  balances: {
    where: { warehouse: { active: true } },
    select: { onHand: true, reserved: true },
  },
  components: {
    include: {
      component: {
        include: {
          product: { select: { status: true } },
          balances: {
            where: { warehouse: { active: true } },
            select: { onHand: true, reserved: true },
          },
        },
      },
    },
  },
};
const productInclude = {
  category: true,
  brand: true,
  images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  skus: {
    where: activeSkuWhere,
    orderBy: [{ price: "asc" }, { id: "asc" }],
    include: skuInclude,
  },
};
const stockedQuantity = (sku) =>
  sku.balances.reduce((sum, b) => sum + Math.max(0, b.onHand - b.reserved), 0);
export function skuAvailability(sku) {
  let available;
  if (!sku.active)
    return { availability: "unavailable", maxPurchasableQuantity: 0 };
  if (sku.kind === "bundle") {
    if (!sku.components.length)
      return { availability: "unavailable", maxPurchasableQuantity: 0 };
    available = Math.min(
      ...sku.components.map((line) =>
        line.component.active && line.component.product.status === "active"
          ? Math.floor(stockedQuantity(line.component) / line.quantity)
          : 0,
      ),
    );
  } else available = stockedQuantity(sku);
  return {
    availability: available > 0 ? "in_stock" : "out_of_stock",
    maxPurchasableQuantity: Math.min(99, available),
  };
}
const image = (row) => {
  const url = mediaUrl(row?.storageKey);
  return url ? { url, alt: row.alt } : null;
};
function productSummary(product, eligibleIds) {
  const skus = eligibleIds
    ? product.skus.filter((s) => eligibleIds.includes(s.id))
    : product.skus;
  const cheapest = skus[0];
  if (!cheapest) return null;
  const picture =
    cheapest.images.map(image).find(Boolean) ||
    product.images
      .filter((i) => !i.skuId)
      .map(image)
      .find(Boolean) ||
    null;
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: {
      id: product.category.id,
      name: product.category.name,
      slug: product.category.slug,
    },
    brand: {
      id: product.brand.id,
      name: product.brand.name,
      slug: product.brand.slug,
    },
    thumbnail: picture,
    priceFrom: cheapest.price,
    compareAtPrice: cheapest.compareAtPrice,
    currency: "VND",
    availability: skus.some(
      (s) => skuAvailability(s).availability === "in_stock",
    )
      ? "in_stock"
      : "out_of_stock",
  };
}
export async function publicCategories(tx) {
  const categories = await tx.$queryRaw(
    Prisma.sql`${visibleCategoriesSql}, descendants AS (SELECT id AS root,id FROM visible_categories UNION ALL SELECT d.root,c.id FROM descendants d JOIN "Category" c ON c."parentId"=d.id WHERE c.active=true) SELECT c.id,c.name,c.slug,c."parentId",c."imageKey",c."storefrontOrder",COUNT(DISTINCT CASE WHEN b.active=true AND s.active=true THEN p.id END)::int AS "productCount" FROM "Category" c JOIN visible_categories v ON v.id=c.id LEFT JOIN descendants d ON d.root=c.id LEFT JOIN "Product" p ON p."categoryId"=d.id AND p.status='active' LEFT JOIN "Brand" b ON b.id=p."brandId" LEFT JOIN "Sku" s ON s."productId"=p.id GROUP BY c.id ORDER BY c."storefrontOrder",c.name,c.id`,
  );
  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    parentId: c.parentId,
    image: mediaUrl(c.imageKey),
    productCount: c.productCount,
  }));
}
export async function publicBrands(tx) {
  return tx.$queryRaw(
    Prisma.sql`${visibleCategoriesSql} SELECT DISTINCT b.id,b.name,b.slug FROM "Brand" b JOIN "Product" p ON p."brandId"=b.id JOIN "Sku" s ON s."productId"=p.id WHERE b.active=true AND p.status='active' AND s.active=true AND p."categoryId" IN (SELECT id FROM visible_categories) ORDER BY b.name,b.id`,
  );
}
const escapeLike = (value) => value.replace(/[\\%_]/g, "\\$&");
function eligibleSql(query, onlyIds) {
  const q = query.q ? "%" + escapeLike(query.q) + "%" : null;
  return Prisma.sql`${visibleCategoriesSql}, category_filter AS (SELECT id FROM "Category" WHERE slug=${query.category || ""} UNION ALL SELECT c.id FROM "Category" c JOIN category_filter f ON c."parentId"=f.id), eligible AS (SELECT p.id,MIN(s.price) AS "priceFrom",array_agg(s.id) AS "skuIds" FROM "Product" p JOIN "Sku" s ON s."productId"=p.id JOIN "Brand" b ON b.id=p."brandId" WHERE p.status='active' AND s.active=true AND b.active=true AND p."categoryId" IN (SELECT id FROM visible_categories) ${query.category ? Prisma.sql`AND p."categoryId" IN (SELECT id FROM category_filter)` : Prisma.empty} ${query.brand ? Prisma.sql`AND b.slug=${query.brand}` : Prisma.empty} ${query.minPrice !== undefined ? Prisma.sql`AND s.price>=${BigInt(query.minPrice)}` : Prisma.empty} ${query.maxPrice !== undefined ? Prisma.sql`AND s.price<=${BigInt(query.maxPrice)}` : Prisma.empty} ${q ? Prisma.sql`AND (public.pcshop_search_normalize(p.name) LIKE public.pcshop_search_normalize(${q}) OR public.pcshop_search_normalize(s.code) LIKE public.pcshop_search_normalize(${q}) OR public.pcshop_search_normalize(s.name) LIKE public.pcshop_search_normalize(${q}))` : Prisma.empty} ${onlyIds ? Prisma.sql`AND p.id IN (${Prisma.join(onlyIds.map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.empty} GROUP BY p.id)`;
}
export async function listProductsInTransaction(tx, query, onlyIds) {
  const cte = eligibleSql(query, onlyIds);
  const orders = {
    newest: Prisma.sql`p."createdAt" DESC,p.id ASC`,
    price_asc: Prisma.sql`e."priceFrom" ASC,p.id ASC`,
    price_desc: Prisma.sql`e."priceFrom" DESC,p.id ASC`,
    name_asc: Prisma.sql`public.pcshop_search_normalize(p.name) ASC,p.id ASC`,
  };
  const [count] = await tx.$queryRaw(
    Prisma.sql`${cte} SELECT COUNT(*)::int AS total FROM eligible`,
  );
  const rows = await tx.$queryRaw(
    Prisma.sql`${cte} SELECT e.id,e."skuIds" FROM eligible e JOIN "Product" p ON p.id=e.id ORDER BY ${orders[query.sort || "newest"]} LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`,
  );
  const products = rows.length
    ? await tx.product.findMany({
        where: { id: { in: rows.map((r) => r.id) } },
        include: productInclude,
      })
    : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  return {
    data: rows.map((row) => productSummary(byId.get(row.id), row.skuIds)),
    meta: pageMeta(query.page, query.pageSize, count.total),
  };
}
export function catalogService(db) {
  return {
    categories: () =>
      db.$transaction(publicCategories, { isolationLevel: "RepeatableRead" }),
    brands: () =>
      db.$transaction(publicBrands, { isolationLevel: "RepeatableRead" }),
    list: (query) =>
      db.$transaction((tx) => listProductsInTransaction(tx, query), {
        isolationLevel: "RepeatableRead",
        timeout: 10000,
      }),
    async related(slug) {
      const target = await this.detail(slug);
      const result = await this.list({
        category: target.category.slug,
        page: 1,
        pageSize: 6,
        sort: "newest",
      });
      return result.data.filter((p) => p.id !== target.id).slice(0, 5);
    },
    async detail(slug) {
      return db.$transaction(
        async (tx) => {
          const categories = await publicCategories(tx);
          const product = await tx.product.findFirst({
            where: {
              slug,
              status: "active",
              brand: { active: true },
              categoryId: { in: categories.map((c) => c.id) },
              skus: { some: activeSkuWhere },
            },
            include: productInclude,
          });
          if (!product)
            throw new AppError(404, "NOT_FOUND", "Không tìm thấy sản phẩm.");
          const summary = productSummary(product);
          return {
            ...summary,
            description: product.description,
            images: product.images
              .filter(
                (i) => !i.skuId || product.skus.some((s) => s.id === i.skuId),
              )
              .map(image)
              .filter(Boolean),
            skus: product.skus.map((s) => ({
              id: s.id,
              code: s.code,
              name: s.name,
              kind: s.kind,
              price: s.price,
              compareAtPrice: s.compareAtPrice,
              warrantyMonths: s.warrantyMonths,
              image: s.images.map(image).find(Boolean) || null,
              ...skuAvailability(s),
              specifications: s.specifications
                .filter((v) => v.definition.active)
                .map((v) => ({
                  code: v.definition.code,
                  label: v.definition.label,
                  value: v.value,
                  unit: v.definition.unit,
                })),
            })),
          };
        },
        { isolationLevel: "RepeatableRead" },
      );
    },
  };
}
