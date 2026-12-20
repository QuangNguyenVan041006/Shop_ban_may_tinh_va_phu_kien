import {
  saleSkuInclude,
  visibleCategories,
  isSaleable,
} from "./cart-service.js";
import { skuAvailability } from "./catalog-service.js";
import { mediaUrl } from "./media-service.js";
import { assessUpgrade } from "./upgrade-compatibility.js";
import { AppError } from "../utils/app-error.js";
export async function upgradeAdvice(db, input) {
  return db.$transaction(
    async (tx) => {
      const visible = await visibleCategories(tx);
      let board = null;
      if (input.boardSkuId) {
        board = await tx.sku.findUnique({
          where: { id: input.boardSkuId },
          include: saleSkuInclude,
        });
        if (
          !isSaleable(board, visible) ||
          board.compatibility?.type !== "mainboard"
        )
          throw new AppError(
            409,
            "UPGRADE_BOARD_UNAVAILABLE",
            "Mainboard không còn công khai hoặc chưa được phân loại; hãy chọn lại hoặc để Không biết.",
          );
      }
      const categories = await tx.category.findMany({
        select: { id: true, parentId: true, slug: true },
      });
      const roots =
        input.kind === "ram"
          ? ["ram"]
          : ["o-cung-ssd-hdd", "ssd", "o-cung-ssd"];
      const ids = new Set(
        categories
          .filter((c) => roots.includes(c.slug) && visible.has(c.id))
          .map((c) => c.id),
      );
      let changed = true;
      while (changed) {
        changed = false;
        for (const c of categories)
          if (ids.has(c.parentId) && visible.has(c.id) && !ids.has(c.id)) {
            ids.add(c.id);
            changed = true;
          }
      }
      const rows = await tx.sku.findMany({
        where: {
          active: true,
          kind: "stocked",
          price: { gte: BigInt(input.minPrice), lte: BigInt(input.maxPrice) },
          product: {
            status: "active",
            brand: { active: true },
            categoryId: { in: [...ids] },
          },
        },
        include: saleSkuInclude,
        orderBy: [{ price: "asc" }, { id: "asc" }],
      });
      const items = rows
        .filter(
          (s) =>
            isSaleable(s, visible) &&
            !(input.kind === "ssd" && s.compatibility?.deviceType === "HDD"),
        )
        .map((s) => {
          const assessment = assessUpgrade(
              board?.compatibility,
              s.compatibility,
              input,
            ),
            c = s.compatibility || {};
          const specifications =
            input.kind === "ram"
              ? [
                  { label: "Chuẩn RAM", value: c.memoryType },
                  { label: "Dạng thanh", value: c.formFactor },
                  {
                    label: "Dung lượng cả bộ",
                    value: c.capacityGB ? `${c.capacityGB} GB` : null,
                  },
                  { label: "Số thanh trong bộ", value: c.modules },
                ]
              : [
                  { label: "Loại ổ", value: c.deviceType },
                  { label: "Giao tiếp", value: c.interface },
                  {
                    label: "Dung lượng",
                    value: c.capacityGB ? `${c.capacityGB} GB` : null,
                  },
                ];
          return {
            id: s.product.id,
            skuId: s.id,
            slug: s.product.slug,
            name: s.product.name + " — " + s.name,
            price: Number(s.price),
            image: mediaUrl(
              s.images[0]?.storageKey ||
                s.product.images.find((i) => !i.skuId)?.storageKey,
            ),
            warranty: s.warrantyMonths,
            ...skuAvailability(s),
            ...assessment,
            specifications,
          };
        });
      const priority = { compatible: 0, unknown: 1, incompatible: 2 };
      items.sort(
        (a, b) =>
          (a.availability !== "in_stock") - (b.availability !== "in_stock") ||
          priority[a.status] - priority[b.status] ||
          a.price - b.price ||
          a.skuId.localeCompare(b.skuId),
      );
      const counts = {
        compatible: 0,
        unknown: 0,
        incompatible: 0,
        outOfStock: 0,
      };
      for (const item of items) {
        counts[item.status]++;
        if (item.availability !== "in_stock") counts.outOfStock++;
      }
      return {
        items: items.slice((input.page - 1) * 9, input.page * 9),
        board: board
          ? { skuId: board.id, name: board.product.name + " — " + board.name }
          : null,
        meta: {
          page: input.page,
          pageSize: 9,
          total: items.length,
          totalPages: Math.ceil(items.length / 9),
          ...counts,
        },
        disclaimer:
          "Kết quả có điều kiện theo hồ sơ tương thích đã khai báo và thông tin bạn cung cấp, không thay thế kiểm tra máy thực tế. Không suy đoán thông số từ tên sản phẩm; lắp thêm một bộ RAM/ổ SSD, không tự tháo phần cũ.",
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 10000 },
  );
}
