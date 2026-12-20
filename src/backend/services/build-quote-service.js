import { evaluateBuild } from "./build-service.js";
import { slots } from "../validators/experience.js";
import { AppError } from "../utils/app-error.js";
import { quoteNote } from "../../shared/build-quote.js";
export async function createBuildQuote(
  db,
  selection,
  storeName = "PC & Phụ kiện",
) {
  const result = await db.$transaction((tx) => evaluateBuild(tx, selection), {
    isolationLevel: "RepeatableRead",
    timeout: 10000,
  });
  const items = [...result.items]
    .sort((a, b) => slots.indexOf(a.slot) - slots.indexOf(b.slot))
    .map((item) => ({
      slot: item.slot,
      skuId: item.skuId,
      name: item.name,
      quantity: 1,
      unitPrice: item.price,
      lineTotal: item.price,
      availability: item.availability,
      availableQuantity: item.maxPurchasableQuantity,
    }));
  const total = items.reduce((sum, item) => sum + item.lineTotal, 0);
  if (
    items.some((i) => !Number.isSafeInteger(i.unitPrice) || i.unitPrice < 0) ||
    !Number.isSafeInteger(total) ||
    total !== result.total
  )
    throw new AppError(
      422,
      "QUOTE_TOTAL_INVALID",
      "Không thể xác nhận số tiền báo giá. Vui lòng thử lại.",
    );
  return {
    storeName,
    title: "Báo giá cấu hình PC",
    generatedAt: new Date().toISOString(),
    items,
    total,
    status: result.status,
    checks: result.checks,
    missingSlots: slots.filter((s) => !selection[s]),
    disclaimer: result.disclaimer,
    note: quoteNote,
  };
}
