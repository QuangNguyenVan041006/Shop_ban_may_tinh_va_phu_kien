import { AppError } from "../utils/app-error.js";
import { checkedMoney } from "./checkout-policy-service.js";
import {
  cartView,
  saleSkuInclude,
  isSaleable,
  visibleCategories,
} from "./cart-service.js";
export async function saleSnapshot(tx, cart) {
  const view = await cartView(tx, cart);
  if (!view.items.length)
    throw new AppError(409, "CART_EMPTY", "Giỏ hàng đang trống.");
  if (!view.canCheckout)
    throw new AppError(
      409,
      "OUT_OF_STOCK",
      "Một số sản phẩm ngừng bán hoặc không đủ hàng. Vui lòng sửa giỏ.",
    );
  const lines = await tx.cartItem.findMany({
      where: { cartId: cart.id },
      include: { sku: { include: saleSkuInclude } },
      orderBy: { id: "asc" },
    }),
    visible = await visibleCategories(tx);
  const snapshots = lines.map((line) => {
    const s = line.sku;
    if (!isSaleable(s, visible))
      throw new AppError(409, "SKU_UNAVAILABLE", "Sản phẩm đã ngừng bán.");
    return {
      skuId: s.id,
      skuCode: s.code,
      name: s.product.name + " — " + s.name,
      quantity: line.quantity,
      warrantyMonths: s.warrantyMonths,
      unitPrice: checkedMoney(Number(s.price)),
      lineTotal: checkedMoney(Number(s.price) * line.quantity),
      components:
        s.kind === "bundle"
          ? s.components
              .map((c) => ({
                skuId: c.component.id,
                skuCode: c.component.code,
                quantity: c.quantity,
              }))
              .sort((a, b) => a.skuId.localeCompare(b.skuId))
          : [],
    };
  });
  return {
    lines: snapshots,
    subtotal: checkedMoney(snapshots.reduce((s, l) => s + l.lineTotal, 0)),
  };
}
export async function lockSaleCatalog(tx, cartId) {
  // Catalog edits cannot alter bundle composition while we freeze the sale snapshot.
  await tx.$executeRawUnsafe('LOCK TABLE "BundleComponent" IN SHARE MODE');
  const lines = await tx.cartItem.findMany({
    where: { cartId },
    include: { sku: { include: { components: true } } },
  });
  const skuIds = [
    ...new Set(
      lines.flatMap((l) => [
        l.skuId,
        ...l.sku.components.map((c) => c.componentSkuId),
      ]),
    ),
  ].sort();
  for (const id of skuIds)
    await tx.$queryRawUnsafe(
      'SELECT id FROM "Sku" WHERE id=$1::uuid FOR SHARE',
      id,
    );
  const skus = await tx.sku.findMany({
    where: { id: { in: skuIds } },
    select: { productId: true },
  });
  const products = await tx.product.findMany({
    where: { id: { in: [...new Set(skus.map((s) => s.productId))] } },
    select: { id: true, brandId: true },
  });
  for (const id of [...new Set(products.map((p) => p.id))].sort())
    await tx.$queryRawUnsafe(
      'SELECT id FROM "Product" WHERE id=$1::uuid FOR SHARE',
      id,
    );
  for (const id of [...new Set(products.map((p) => p.brandId))].sort())
    await tx.$queryRawUnsafe(
      'SELECT id FROM "Brand" WHERE id=$1::uuid FOR SHARE',
      id,
    );
  await tx.$queryRawUnsafe('SELECT id FROM "Category" ORDER BY id FOR SHARE');
}
export function stockDemand(lines) {
  const demand = new Map();
  for (const line of lines)
    for (const c of line.components.length
      ? line.components
      : [{ skuId: line.skuId, quantity: 1 }])
      demand.set(
        c.skuId,
        (demand.get(c.skuId) || 0) + line.quantity * c.quantity,
      );
  return demand;
}
export async function reserveStock(tx, order, lines, expiresAt) {
  const demand = stockDemand(lines),
    ids = [...demand.keys()].sort();
  // Deterministic order for all inventory locks; allocations may span active warehouses.
  const balances = await tx.$queryRawUnsafe(
    'SELECT b.* FROM "InventoryBalance" b JOIN "Warehouse" w ON w.id=b."warehouseId" WHERE b."skuId"=ANY($1::uuid[]) AND w.active=true ORDER BY b."skuId",b."warehouseId",b.id FOR UPDATE OF b',
    ids,
  );
  const warehouseIds = [...new Set(balances.map((b) => b.warehouseId))].sort();
  for (const id of warehouseIds) {
    const rows = await tx.$queryRawUnsafe(
      'SELECT active FROM "Warehouse" WHERE id=$1::uuid FOR SHARE',
      id,
    );
    if (!rows[0]?.active)
      throw new AppError(
        409,
        "OUT_OF_STOCK",
        "Kho hàng đã thay đổi. Vui lòng kiểm tra lại.",
      );
  }
  for (const skuId of ids) {
    let need = demand.get(skuId);
    for (const b of balances.filter((b) => b.skuId === skuId)) {
      const n = Math.min(need, b.onHand - b.reserved);
      if (n <= 0) continue;
      const changed = await tx.inventoryBalance.updateMany({
        where: {
          id: b.id,
          version: b.version,
          onHand: { gte: b.reserved + n },
        },
        data: { reserved: { increment: n }, version: { increment: 1 } },
      });
      if (changed.count !== 1)
        throw new AppError(409, "OUT_OF_STOCK", "Tồn kho đã thay đổi.");
      await tx.reservation.create({
        data: { orderId: order.id, balanceId: b.id, quantity: n, expiresAt },
      });
      await tx.stockMovement.create({
        data: {
          balanceId: b.id,
          orderId: order.id,
          quantityDelta: 0,
          reservedDelta: n,
          reason: "Giữ tồn đơn COD",
          operationKey: "reserve:" + order.id + ":" + b.id,
        },
      });
      need -= n;
      if (!need) break;
    }
    if (need > 0)
      throw new AppError(
        409,
        "OUT_OF_STOCK",
        "Hàng vừa được khách khác đặt. Chưa tạo đơn và chưa thay đổi giỏ.",
      );
  }
}
export async function releaseStock(tx, order, reason) {
  const reservations = await tx.reservation.findMany({
    where: { orderId: order.id, status: "active" },
    include: { balance: true },
  });
  reservations.sort(
    (a, b) =>
      a.balance.skuId.localeCompare(b.balance.skuId) ||
      a.balance.warehouseId.localeCompare(b.balance.warehouseId) ||
      a.balanceId.localeCompare(b.balanceId),
  );
  for (const r of reservations) {
    await tx.$queryRawUnsafe(
      'SELECT id FROM "InventoryBalance" WHERE id=$1::uuid FOR UPDATE',
      r.balanceId,
    );
    const once = await tx.reservation.updateMany({
      where: { id: r.id, status: "active" },
      data: { status: "released" },
    });
    if (!once.count) continue;
    const updated = await tx.inventoryBalance.updateMany({
      where: { id: r.balanceId, reserved: { gte: r.quantity } },
      data: { reserved: { decrement: r.quantity }, version: { increment: 1 } },
    });
    if (!updated.count) throw Error("Reservation invariant violated");
    await tx.stockMovement.create({
      data: {
        balanceId: r.balanceId,
        orderId: order.id,
        quantityDelta: 0,
        reservedDelta: -r.quantity,
        reason,
        operationKey: "release:" + order.id + ":" + r.balanceId,
      },
    });
  }
}
