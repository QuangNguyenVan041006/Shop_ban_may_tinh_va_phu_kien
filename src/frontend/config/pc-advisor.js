export const advisorPurposes = [
  { id: "office", label: "Học tập – văn phòng", icon: "office" },
  { id: "programming", label: "Lập trình", icon: "code" },
  { id: "gaming", label: "Chơi game", icon: "game" },
  { id: "design", label: "Thiết kế đồ họa", icon: "design" },
  { id: "video", label: "Dựng video", icon: "video" },
];
export function parseAdvisorBudget(value) {
  const text = String(value).trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(text))
    return null;
  const number = Number(text.replace(/[.,]/g, ""));
  return Number.isSafeInteger(number) && number >= 0 && number <= 1_000_000_000
    ? number
    : null;
}
export function advisorInput(purpose, min, max) {
  const minPrice = parseAdvisorBudget(min),
    maxPrice = parseAdvisorBudget(max);
  if (!advisorPurposes.some((p) => p.id === purpose))
    return { error: "Vui lòng chọn một nhu cầu hợp lệ." };
  if (minPrice === null || maxPrice === null || maxPrice === 0)
    return {
      error:
        "Nhập ngân sách bằng số nguyên VNĐ từ 0 đến 1 tỷ; mức tối đa phải lớn hơn 0.",
    };
  if (minPrice > maxPrice)
    return { error: "Ngân sách tối đa phải lớn hơn hoặc bằng tối thiểu." };
  return { purpose, minPrice, maxPrice };
}
