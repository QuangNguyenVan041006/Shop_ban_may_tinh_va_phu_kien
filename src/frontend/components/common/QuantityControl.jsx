import React from "react";
export function QuantityControl({
  value,
  onChange,
  max = 99,
  disabled = false,
  label = "sản phẩm",
}) {
  return (
    <div className="quantity" role="group" aria-label={"Số lượng " + label}>
      <button
        type="button"
        disabled={disabled || value <= 1}
        aria-label={"Giảm số lượng " + label}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        disabled={disabled || value >= max}
        aria-label={"Tăng số lượng " + label}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}
