import { parseAdvisorBudget } from "./pc-advisor.js";
export function upgradeInput(draft) {
  const minPrice = draft.min.trim() ? parseAdvisorBudget(draft.min) : 0,
    maxPrice = draft.max.trim() ? parseAdvisorBudget(draft.max) : 1_000_000_000;
  if (minPrice === null || maxPrice === null || minPrice > maxPrice)
    return {
      error:
        "Khoảng giá không hợp lệ. Nhập số nguyên VNĐ từ 0 đến 1 tỷ, giá tối thiểu không vượt tối đa.",
    };
  const input = { kind: draft.kind, minPrice, maxPrice, page: 1 };
  if (draft.boardSkuId) input.boardSkuId = draft.boardSkuId;
  if (draft.kind === "ram") {
    if (draft.currentMemoryType)
      input.currentMemoryType = draft.currentMemoryType;
    for (const [field, max] of [
      ["currentRamGB", 4096],
      ["usedSlots", 64],
    ])
      if (draft[field].trim()) {
        if (!/^\d+$/.test(draft[field]) || Number(draft[field]) > max)
          return {
            error:
              "Dung lượng RAM và số khe phải là số nguyên không âm; để trống nếu không biết.",
          };
        input[field] = Number(draft[field]);
      }
    if (
      (input.currentRamGB === 0 && input.usedSlots > 0) ||
      (input.currentRamGB > 0 && input.usedSlots === 0)
    )
      return {
        error:
          "Dung lượng RAM và số khe đang dùng mâu thuẫn. Kiểm tra lại hoặc để trống nếu không biết.",
      };
  } else {
    if (draft.storageInterface) input.storageInterface = draft.storageInterface;
    if (draft.freePort) input.freePort = draft.freePort;
  }
  return input;
}
