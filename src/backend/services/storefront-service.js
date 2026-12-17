import {
  catalogService,
  publicCategories,
  listProductsInTransaction,
} from "./catalog-service.js";
import { mediaUrl, internalTarget } from "./media-service.js";
export function storefrontService(db) {
  return {
    async read(now = new Date()) {
      return db.$transaction(
        async (tx) => {
          const window = {
            active: true,
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            ],
          };
          const banners = await tx.banner.findMany({
            where: window,
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            take: 30,
          });
          const visible = banners
            .map((b) => ({
              id: b.id,
              title: b.title,
              image: mediaUrl(b.imageKey),
              target: internalTarget(b.target),
              slot: b.slot,
            }))
            .filter((b) => b.image && b.target);
          const categories = await publicCategories(tx);
          const collections = await tx.deal.findMany({
            where: window,
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            take: 8,
            include: {
              products: {
                orderBy: [{ sortOrder: "asc" }, { productId: "asc" }],
                take: 100,
              },
            },
          });
          const deals = [];
          for (const collection of collections) {
            const ids = collection.products.map((p) => p.productId);
            if (!ids.length) continue;
            const result = await listProductsInTransaction(
              tx,
              { page: 1, pageSize: 100, sort: "newest" },
              ids,
            );
            const rank = new Map(ids.map((id, index) => [id, index]));
            const items = result.data
              .sort((a, b) => rank.get(a.id) - rank.get(b.id))
              .slice(0, 10);
            if (items.length)
              deals.push({
                id: collection.id,
                slug: collection.slug,
                title: collection.title,
                products: items,
              });
          }
          const sections = [];
          for (const category of categories
            .filter((c) => !c.parentId && c.productCount > 0)
            .slice(0, 6)) {
            const result = await listProductsInTransaction(tx, {
              category: category.slug,
              page: 1,
              pageSize: 5,
              sort: "newest",
            });
            if (result.data.length)
              sections.push({ category, products: result.data });
          }
          return {
            banners: visible,
            featuredCategories: categories
              .filter((c) => !c.parentId && c.productCount > 0)
              .slice(0, 12),
            deals,
            sections,
          };
        },
        { isolationLevel: "RepeatableRead", timeout: 15000 },
      );
    },
  };
}
