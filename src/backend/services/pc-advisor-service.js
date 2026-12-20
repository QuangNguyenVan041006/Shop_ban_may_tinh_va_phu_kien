import {
  visibleCategories,
  saleSkuInclude,
  isSaleable,
} from "./cart-service.js";
import { skuAvailability } from "./catalog-service.js";
import { mediaUrl } from "./media-service.js";
import { assessPc, pcNeeds } from "./pc-advisor-rules.js";
export const pcCategoryRoots = ["pc-gaming", "pc-workstation", "pc-van-phong"];
export async function recommendPcs(db, query) {
  return db.$transaction(
    async (tx) => {
      const visible = await visibleCategories(tx);
      const categories = await tx.category.findMany({
        select: { id: true, parentId: true, slug: true },
      });
      const pcIds = new Set(
        categories
          .filter((c) => pcCategoryRoots.includes(c.slug) && visible.has(c.id))
          .map((c) => c.id),
      );
      let changed = true;
      while (changed) {
        changed = false;
        for (const c of categories)
          if (
            c.parentId &&
            pcIds.has(c.parentId) &&
            visible.has(c.id) &&
            !pcIds.has(c.id)
          ) {
            pcIds.add(c.id);
            changed = true;
          }
      }
      const rows = await tx.sku.findMany({
        where: {
          active: true,
          price: { gte: BigInt(query.minPrice), lte: BigInt(query.maxPrice) },
          product: {
            status: "active",
            brand: { active: true },
            categoryId: { in: [...pcIds] },
          },
        },
        include: {
          ...saleSkuInclude,
          specifications: {
            where: { definition: { active: true } },
            include: { definition: true },
          },
        },
        orderBy: [{ price: "asc" }, { id: "asc" }],
      });
      const matched = new Map(),
        missing = new Set(),
        considered = new Set();
      for (const sku of rows) {
        if (
          !isSaleable(sku, visible) ||
          skuAvailability(sku).maxPurchasableQuantity < 1
        )
          continue;
        const product = sku.product;
        considered.add(product.id);
        const assessment = assessPc(sku.specifications, query.purpose);
        if (assessment.status === "insufficient_data") missing.add(product.id);
        if (assessment.status !== "matched" || matched.has(product.id))
          continue;
        matched.set(product.id, {
          id: product.id,
          slug: product.slug,
          name: product.name,
          skuId: sku.id,
          skuName: sku.name,
          price: Number(sku.price),
          availability: "in_stock",
          image: mediaUrl(
            sku.images[0]?.storageKey ||
              product.images.find((i) => !i.skuId)?.storageKey,
          ),
          facts: assessment.facts,
          reasons: [
            ...assessment.reasons,
            "Giá nằm trong khoảng ngân sách đã chọn.",
          ],
          warnings: !assessment.facts.gpu
            ? [
                "GPU chưa được khai báo; không đánh giá khả năng chơi game/đồ họa từ tên sản phẩm.",
              ]
            : [],
        });
      }
      const items = [...matched.values()].sort(
        (a, b) => a.price - b.price || a.id.localeCompare(b.id),
      );
      return {
        items: items.slice((query.page - 1) * 9, query.page * 9),
        meta: {
          page: query.page,
          pageSize: 9,
          total: items.length,
          totalPages: Math.ceil(items.length / 9),
          insufficientDataCount: [...missing].filter((id) => !matched.has(id))
            .length,
          consideredCount: considered.size,
        },
        criteria: {
          purpose: query.purpose,
          label: pcNeeds[query.purpose].label,
          minPrice: query.minPrice,
          maxPrice: query.maxPrice,
          thresholds: pcNeeds[query.purpose],
        },
        disclaimer:
          "Gợi ý tham khảo theo ngưỡng lọc và thông số đã khai báo, không cam kết hiệu năng phần mềm/trò chơi. Giá và tồn kho được kiểm tra lại khi thêm giỏ.",
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 10000 },
  );
}
