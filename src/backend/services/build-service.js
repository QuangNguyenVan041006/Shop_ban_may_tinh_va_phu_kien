import { Prisma } from "@prisma/client";
import { AppError } from "../utils/app-error.js";
import {
  saleSkuInclude,
  visibleCategories,
  isSaleable,
  ensureCart,
  checkVersion,
  cartView,
  MAX_LINES,
} from "./cart-service.js";
import { skuAvailability } from "./catalog-service.js";
import { validateCompatibility } from "./build-compatibility.js";
import { jsonSafe } from "../utils/response.js";
import { commerceTransaction } from "./checkout-service.js";
import { mediaUrl } from "./media-service.js";
const partImage = (sku) =>
  mediaUrl(sku.images[0]?.storageKey || sku.product.images[0]?.storageKey);
export async function evaluateBuild(tx, selection) {
  const ids = Object.values(selection);
  if (new Set(ids).size !== ids.length)
    throw new AppError(
      422,
      "DUPLICATE_PART",
      "Một SKU không được chọn ở nhiều vị trí.",
    );
  const [rows, visible] = await Promise.all([
    tx.sku.findMany({ where: { id: { in: ids } }, include: saleSkuInclude }),
    visibleCategories(tx),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r])),
    parts = {},
    items = [];
  for (const [slot, id] of Object.entries(selection)) {
    const sku = byId.get(id);
    if (
      !isSaleable(sku, visible) ||
      sku.kind !== "stocked" ||
      sku.compatibility?.type !== slot
    )
      throw new AppError(
        409,
        "BUILD_PART_UNAVAILABLE",
        "Linh kiện đã ngừng bán hoặc chưa được phân loại đúng: " + slot + ".",
      );
    parts[slot] = sku;
    items.push({
      slot,
      skuId: id,
      name: sku.product.name + " — " + sku.name,
      slug: sku.product.slug,
      image: partImage(sku),
      price: Number(sku.price),
      ...skuAvailability(sku),
      compatibility: sku.compatibility,
    });
  }
  return jsonSafe({
    ...validateCompatibility(parts),
    items,
    total: items.reduce((s, i) => s + i.price, 0),
    canAdd: items.every((i) => i.maxPurchasableQuantity > 0),
  });
}
export async function buildOptions(db, { slot, q = "", page = 1 }) {
  const visible = await visibleCategories(db);
  const where = {
    kind: "stocked",
    active: true,
    compatibility: { path: ["type"], equals: slot },
    product: {
      status: "active",
      brand: { active: true },
      categoryId: { in: [...visible] },
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    },
  };
  const [rows, total] = await db.$transaction([
    db.sku.findMany({
      where,
      include: saleSkuInclude,
      orderBy: [{ price: "asc" }, { id: "asc" }],
      take: 30,
      skip: (page - 1) * 30,
    }),
    db.sku.count({ where }),
  ]);
  return {
    data: rows.map((s) => ({
      id: s.id,
      name: s.product.name + " — " + s.name,
      price: Number(s.price),
      image: partImage(s),
      compatibility: s.compatibility,
      ...skuAvailability(s),
    })),
    meta: { page, pageSize: 30, total, totalPages: Math.ceil(total / 30) },
  };
}
export async function addBuildToCart(db, session, input) {
  return commerceTransaction(db, async (tx) => {
    const cart = await ensureCart(tx, session);
    checkVersion(cart, input.expectedVersion);
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "Sku" WHERE id IN (${Prisma.join(Object.values(input.selection).map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR SHARE`,
    );
    const result = await evaluateBuild(tx, input.selection);
    if (result.status === "incompatible")
      throw new AppError(
        409,
        "BUILD_INCOMPATIBLE",
        "Cấu hình có xung đột. Vui lòng sửa trước khi thêm vào giỏ.",
      );
    if (result.status === "unknown" && !input.acceptUnknown)
      throw new AppError(
        409,
        "BUILD_UNKNOWN",
        "Cấu hình còn thiếu thông số; cần xác nhận đã đọc cảnh báo.",
      );
    const current = await tx.cartItem.findMany({ where: { cartId: cart.id } });
    if (
      new Set([
        ...current.map((i) => i.skuId),
        ...result.items.map((i) => i.skuId),
      ]).size > MAX_LINES
    )
      throw new AppError(422, "CART_LIMIT", "Giỏ vượt giới hạn dòng.");
    for (const item of result.items) {
      const old = current.find((i) => i.skuId === item.skuId),
        quantity = (old?.quantity || 0) + 1;
      if (quantity > 99 || quantity > item.maxPurchasableQuantity)
        throw new AppError(409, "OUT_OF_STOCK", "Không đủ tồn: " + item.name);
      await tx.cartItem.upsert({
        where: { cartId_skuId: { cartId: cart.id, skuId: item.skuId } },
        create: {
          cartId: cart.id,
          skuId: item.skuId,
          quantity,
          unitPriceSeen: BigInt(item.price),
        },
        update: { quantity, unitPriceSeen: BigInt(item.price) },
      });
    }
    const updated = await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } },
    });
    return { build: result, cart: await cartView(tx, updated) };
  });
}
