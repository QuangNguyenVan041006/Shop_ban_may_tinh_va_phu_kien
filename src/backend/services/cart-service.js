import { checkedMoney } from "./checkout-policy-service.js";
import { AppError } from "../utils/app-error.js";
import { mediaUrl } from "./media-service.js";
import { skuAvailability, visibleCategoriesSql } from "./catalog-service.js";
import { Prisma } from "@prisma/client";
export const MAX_LINES = 100;
export const ownerKey = (session) =>
  session.userId ? "user:" + session.userId : "guest:" + session.tokenHash;
export async function ownerLock(tx, session) {
  await tx.$executeRawUnsafe(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
    ownerKey(session),
  );
}
export async function assertLiveIdentity(tx, session) {
  if (!session.id) return;
  const current = await tx.session.findUnique({
    where: { id: session.id },
    include: { user: true },
  });
  if (
    !current ||
    current.revokedAt ||
    current.expiresAt <= new Date() ||
    (current.user &&
      (current.user.status !== "active" ||
        current.authVersion !== current.user.authVersion))
  )
    throw new AppError(
      401,
      "UNAUTHENTICATED",
      "Phiên đã hết hạn. Vui lòng tải lại.",
    );
}
export async function ensureCart(tx, session) {
  await ownerLock(tx, session);
  await assertLiveIdentity(tx, session);
  const where = session.userId
    ? { userId: session.userId }
    : { guestOwnerHash: session.tokenHash };
  return (
    (await tx.cart.findFirst({ where: { ...where, status: "active" } })) ||
    (await tx.cart.create({ data: where }))
  );
}
export function checkVersion(cart, version) {
  if (cart.version !== version)
    throw new AppError(
      409,
      "CART_VERSION_CONFLICT",
      "Giỏ hàng đã thay đổi. Vui lòng xem lại giỏ.",
    );
}
const product = {
  include: {
    brand: true,
    category: true,
    images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  },
};
export const saleSkuInclude = {
  product,
  images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  balances: { where: { warehouse: { active: true } } },
  components: {
    include: {
      component: {
        include: {
          product,
          balances: { where: { warehouse: { active: true } } },
        },
      },
    },
  },
};
export async function visibleCategories(tx) {
  return new Set(
    (
      await tx.$queryRaw(
        Prisma.sql`${visibleCategoriesSql} SELECT id FROM visible_categories`,
      )
    ).map((r) => r.id),
  );
}
export function isSaleable(sku, visible) {
  return (
    !!sku &&
    sku.active &&
    sku.product.status === "active" &&
    sku.product.brand.active &&
    visible.has(sku.product.categoryId) &&
    (sku.kind !== "bundle" ||
      (sku.components.length > 0 &&
        sku.components.every(
          (c) =>
            c.component.kind === "stocked" && isSaleable(c.component, visible),
        )))
  );
}
export async function cartView(tx, cart) {
  const lines = await tx.cartItem.findMany({
      where: { cartId: cart.id },
      include: { sku: { include: saleSkuInclude } },
      orderBy: { id: "asc" },
    }),
    visible = await visibleCategories(tx);
  const items = lines.map((line) => {
    const sku = line.sku,
      saleable = isSaleable(sku, visible),
      stock = saleable
        ? skuAvailability(sku)
        : { availability: "unavailable", maxPurchasableQuantity: 0 };
    const unitPrice = checkedMoney(Number(sku.price)),
      name = sku.product.name + " — " + sku.name;
    return {
      id: line.id,
      skuId: sku.id,
      skuCode: sku.code,
      productSlug: sku.product.slug,
      name,
      quantity: line.quantity,
      unitPrice,
      lineTotal: checkedMoney(unitPrice * line.quantity),
      image: mediaUrl(
        sku.images[0]?.storageKey ||
          sku.product.images.find((i) => !i.skuId)?.storageKey,
      ),
      ...stock,
      priceChanged:
        line.unitPriceSeen !== null && line.unitPriceSeen !== sku.price,
      issues: [
        ...(!saleable ? ["SKU_UNAVAILABLE"] : []),
        ...(saleable && line.quantity > stock.maxPurchasableQuantity
          ? ["OUT_OF_STOCK"]
          : []),
      ],
    };
  });
  return {
    id: cart.id,
    version: cart.version,
    items,
    subtotal: checkedMoney(items.reduce((s, i) => s + i.lineTotal, 0)),
    canCheckout: items.length > 0 && items.every((i) => !i.issues.length),
  };
}
export async function readCart(db, session) {
  return db.$transaction(async (tx) =>
    cartView(tx, await ensureCart(tx, session)),
  );
}
export async function mutateCart(db, session, { kind, data, id }) {
  return db.$transaction(async (tx) => {
    const cart = await ensureCart(tx, session);
    checkVersion(cart, data.expectedVersion);
    if (kind === "clear")
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    else if (kind === "add") {
      const sku = await tx.sku.findUnique({
          where: { id: data.skuId },
          include: saleSkuInclude,
        }),
        visible = await visibleCategories(tx);
      if (!isSaleable(sku, visible))
        throw new AppError(409, "SKU_UNAVAILABLE", "Sản phẩm đã ngừng bán.");
      const old = await tx.cartItem.findUnique({
          where: { cartId_skuId: { cartId: cart.id, skuId: sku.id } },
        }),
        quantity = (old?.quantity || 0) + data.quantity;
      if (quantity > 99)
        throw new AppError(
          422,
          "QUANTITY_LIMIT",
          "Mỗi sản phẩm tối đa 99 đơn vị.",
        );
      if (quantity > skuAvailability(sku).maxPurchasableQuantity)
        throw new AppError(
          409,
          "OUT_OF_STOCK",
          "Số lượng yêu cầu vượt tồn khả dụng.",
        );
      if (
        !old &&
        (await tx.cartItem.count({ where: { cartId: cart.id } })) >= MAX_LINES
      )
        throw new AppError(
          422,
          "CART_LIMIT",
          "Giỏ chứa tối đa 100 dòng sản phẩm.",
        );
      await tx.cartItem.upsert({
        where: { cartId_skuId: { cartId: cart.id, skuId: sku.id } },
        create: {
          cartId: cart.id,
          skuId: sku.id,
          quantity,
          unitPriceSeen: sku.price,
        },
        update: { quantity },
      });
    } else {
      const item = await tx.cartItem.findFirst({
        where: { id, cartId: cart.id },
        include: { sku: { include: saleSkuInclude } },
      });
      if (!item)
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy dòng giỏ hàng.");
      if (data.quantity === 0)
        await tx.cartItem.delete({ where: { id: item.id } });
      else {
        if (
          data.quantity > item.quantity &&
          (!isSaleable(item.sku, await visibleCategories(tx)) ||
            data.quantity > skuAvailability(item.sku).maxPurchasableQuantity)
        )
          throw new AppError(
            409,
            "OUT_OF_STOCK",
            "Không thể tăng số lượng mặt hàng này.",
          );
        await tx.cartItem.update({
          where: { id: item.id },
          data: { quantity: data.quantity },
        });
      }
    }
    const next = await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } },
    });
    return cartView(tx, next);
  });
}
export async function mergeGuestCart(tx, user, oldSession) {
  if (oldSession?.kind !== "guest") return { merged: false, warnings: [] };
  const targetSession = { userId: user.id };
  await ownerLock(tx, targetSession);
  await ownerLock(tx, oldSession);
  const source = await tx.cart.findFirst({
    where: { guestOwnerHash: oldSession.tokenHash, status: "active" },
  });
  if (!source) return { merged: false, warnings: [] };
  const target = await ensureCart(tx, targetSession),
    items = await tx.cartItem.findMany({ where: { cartId: source.id } }),
    warnings = [];
  let count = await tx.cartItem.count({ where: { cartId: target.id } });
  for (const line of items) {
    const old = await tx.cartItem.findUnique({
      where: { cartId_skuId: { cartId: target.id, skuId: line.skuId } },
    });
    if (!old && count >= MAX_LINES)
      throw new AppError(
        409,
        "CART_MERGE_LIMIT",
        "Giỏ tài khoản quá đầy để hợp nhất. Vui lòng xóa bớt sản phẩm trước khi đăng nhập.",
      );
    const total = (old?.quantity || 0) + line.quantity,
      quantity = Math.min(99, total);
    if (total > 99)
      warnings.push(
        "Số lượng một mặt hàng được giới hạn về 99; vui lòng kiểm tra giỏ.",
      );
    await tx.cartItem.upsert({
      where: { cartId_skuId: { cartId: target.id, skuId: line.skuId } },
      create: {
        cartId: target.id,
        skuId: line.skuId,
        quantity,
        unitPriceSeen: line.unitPriceSeen,
      },
      update: { quantity },
    });
    if (!old) count++;
  }
  await tx.cart.update({
    where: { id: source.id },
    data: { status: "merged", version: { increment: 1 } },
  });
  const next = await tx.cart.update({
      where: { id: target.id },
      data: { version: { increment: 1 } },
    }),
    view = await cartView(tx, next);
  if (view.items.some((i) => i.issues.length))
    warnings.push("Một số sản phẩm cần điều chỉnh tồn hoặc đã ngừng bán.");
  return { merged: true, warnings };
}
