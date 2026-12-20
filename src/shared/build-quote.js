export const quoteNote =
  "Báo giá tham khảo. Giá và tình trạng hàng có thể thay đổi. Vui lòng kiểm tra lại khi đặt hàng.";
export const buildSlotNames = {
  cpu: "CPU",
  mainboard: "Mainboard",
  ram: "RAM",
  gpu: "VGA",
  case: "Vỏ case",
  psu: "Nguồn",
  storage: "Ổ cứng",
  cooler: "Tản nhiệt",
};
export const compatibilityLabels = {
  compatible: "Phù hợp theo thông số đã khai báo",
  incompatible: "Có xung đột tương thích",
  unknown: "Chưa đủ dữ liệu để xác nhận tương thích",
};
export const quoteMoney = (value) =>
  new Intl.NumberFormat("vi-VN").format(value) + " VNĐ";
export const quoteTime = (value) =>
  new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
export function quoteChanged(before, after) {
  if (!before) return false;
  const comparable = (q) => ({
    items: q.items
      .map((i) => ({
        slot: i.slot,
        skuId: i.skuId,
        name: i.name,
        price: i.unitPrice ?? i.price,
        availability: i.availability,
        quantity: i.quantity ?? 1,
        available: i.availableQuantity ?? i.maxPurchasableQuantity,
      }))
      .sort((a, b) => a.slot.localeCompare(b.slot)),
    status: q.status,
    checks: q.checks,
  });
  return (
    JSON.stringify(comparable(before)) !== JSON.stringify(comparable(after)) ||
    (before.storeName && before.storeName !== after.storeName)
  );
}
