import { AppError } from "../utils/app-error.js";
import {
  requireVersion,
  auditAdmin,
  keyedAdminMutation,
} from "./admin-service.js";
export async function adjustInventory(db, actor, input, key) {
  return keyedAdminMutation(
    db,
    actor,
    "inventory.adjust",
    "POST /admin/inventory/adjustments",
    key,
    input,
    async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "Sku" WHERE id=$1::uuid FOR SHARE',
        input.skuId,
      );
      const sku = await tx.sku.findUnique({ where: { id: input.skuId } });
      if (!sku || sku.kind !== "stocked")
        throw new AppError(
          422,
          "STOCKED_SKU_REQUIRED",
          "Chỉ điều chỉnh tồn cho SKU có tồn riêng.",
        );
      await tx.$queryRawUnsafe(
        'SELECT id FROM "Warehouse" WHERE id=$1::uuid FOR SHARE',
        input.warehouseId,
      );
      const warehouse = await tx.warehouse.findUnique({
        where: { id: input.warehouseId },
      });
      if (!warehouse || !warehouse.active)
        throw new AppError(422, "WAREHOUSE_UNAVAILABLE", "Kho chưa hoạt động.");
      await tx.$executeRawUnsafe(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        "balance:" + input.skuId + ":" + input.warehouseId,
      );
      let balance = await tx.inventoryBalance.findUnique({
        where: {
          warehouseId_skuId: {
            warehouseId: input.warehouseId,
            skuId: input.skuId,
          },
        },
      });
      if (!balance) {
        if (input.expectedVersion !== 0)
          throw new AppError(409, "VERSION_CONFLICT", "Tồn kho đã thay đổi.");
        balance = await tx.inventoryBalance.create({
          data: { skuId: input.skuId, warehouseId: input.warehouseId },
        });
      } else {
        await tx.$queryRawUnsafe(
          'SELECT id FROM "InventoryBalance" WHERE id=$1::uuid FOR UPDATE',
          balance.id,
        );
        balance = await tx.inventoryBalance.findUnique({
          where: { id: balance.id },
        });
        requireVersion(balance, input.expectedVersion);
      }
      if (
        balance.onHand + input.delta < balance.reserved ||
        balance.onHand + input.delta > 2147483647
      )
        throw new AppError(
          409,
          "INSUFFICIENT_UNRESERVED_STOCK",
          "Không được điều chỉnh làm tồn nhỏ hơn số đã giữ hoặc vượt giới hạn.",
        );
      const row = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { onHand: { increment: input.delta }, version: { increment: 1 } },
      });
      const movement = await tx.stockMovement.create({
        data: {
          balanceId: balance.id,
          quantityDelta: input.delta,
          reservedDelta: 0,
          reason: input.reason,
          actorId: actor.id,
          operationKey: "adjust:" + actor.id + ":" + key,
        },
      });
      await auditAdmin(
        tx,
        actor,
        "inventory.adjust",
        "balance",
        balance.id,
        balance,
        row,
        input.reason,
      );
      return { balance: row, movementId: movement.id };
    },
  );
}
export async function dispatchStock(tx, order, actor, reason) {
  const allocations = await tx.reservation.findMany({
    where: { orderId: order.id },
    include: { balance: true },
  });
  if (!allocations.length || allocations.some((r) => r.status !== "active"))
    throw new AppError(
      409,
      "RESERVATION_INVALID",
      "Phần tồn giữ cho đơn không còn nguyên vẹn.",
    );
  allocations.sort(
    (a, b) =>
      a.balance.skuId.localeCompare(b.balance.skuId) ||
      a.balance.warehouseId.localeCompare(b.balance.warehouseId) ||
      a.balanceId.localeCompare(b.balanceId),
  );
  for (const r of allocations) {
    await tx.$queryRawUnsafe(
      'SELECT id FROM "InventoryBalance" WHERE id=$1::uuid FOR UPDATE',
      r.balanceId,
    );
    const count = await tx.inventoryBalance.updateMany({
      where: {
        id: r.balanceId,
        onHand: { gte: r.quantity },
        reserved: { gte: r.quantity },
      },
      data: {
        onHand: { decrement: r.quantity },
        reserved: { decrement: r.quantity },
        version: { increment: 1 },
      },
    });
    if (count.count !== 1)
      throw new AppError(
        409,
        "STOCK_CONFLICT",
        "Tồn thực tế không đủ xuất hàng.",
      );
    await tx.reservation.update({
      where: { id: r.id },
      data: { status: "consumed" },
    });
    await tx.stockMovement.create({
      data: {
        balanceId: r.balanceId,
        orderId: order.id,
        quantityDelta: -r.quantity,
        reservedDelta: -r.quantity,
        actorId: actor.id,
        reason,
        operationKey: "dispatch:" + order.id + ":" + r.balanceId,
      },
    });
  }
}
