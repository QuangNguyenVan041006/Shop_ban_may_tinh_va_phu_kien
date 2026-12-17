import React from "react";
import { Button } from "./Button.jsx";
export function Pagination({ page, totalPages, onChange, disabled = false }) {
  if (totalPages <= 1) return null;
  const nums = [
    1,
    ...Array.from({ length: 5 }, (_, i) => page + i - 2),
    totalPages,
  ].filter((n) => n >= 1 && n <= totalPages);
  const pages = [...new Set(nums)].sort((a, b) => a - b);
  return (
    <nav className="pagination" aria-label="Phân trang sản phẩm">
      <Button
        variant="outline"
        disabled={disabled || page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label="Trang trước"
      >
        ‹
      </Button>
      {pages.map((n, i) => (
        <React.Fragment key={n}>
          {i > 0 && n > pages[i - 1] + 1 && <span aria-hidden="true">…</span>}
          <Button
            variant={n === page ? "primary" : "outline"}
            disabled={disabled}
            aria-current={n === page ? "page" : undefined}
            onClick={() => onChange(n)}
          >
            {n}
          </Button>
        </React.Fragment>
      ))}
      <Button
        variant="outline"
        disabled={disabled || page >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label="Trang sau"
      >
        ›
      </Button>
    </nav>
  );
}
