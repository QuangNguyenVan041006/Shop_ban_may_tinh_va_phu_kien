import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";
import { categoryIcon } from "./category-icons.js";

export function SearchCategorySelect({
  categories = [],
  value,
  onChange,
  onOpen,
}) {
  const [open, setOpen] = useState(false);
  const root = useRef(null),
    trigger = useRef(null),
    id = useId();
  const options = [{ slug: "", name: "Tất cả danh mục" }, ...categories];
  const selected = options.find((c) => c.slug === value) || options[0];
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    const option = root.current?.querySelector('[aria-selected="true"]');
    option?.focus({ preventScroll: true });
    option?.scrollIntoView({ block: "nearest" });
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="search-category-select"
      ref={root}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
          e.preventDefault();
          if (!open) {
            onOpen?.();
            setOpen(true);
            return;
          }
          const buttons = [...root.current.querySelectorAll('[role="option"]')];
          const current = buttons.indexOf(document.activeElement);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? buttons.length - 1
                : (current +
                    (e.key === "ArrowDown" ? 1 : -1) +
                    buttons.length) %
                  buttons.length;
          buttons[next]?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        className="search-category-trigger"
        type="button"
        aria-label={"Danh mục tìm kiếm: " + selected.name}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        title={selected.name}
      >
        <LayoutGrid size={15} aria-hidden="true" />
        <span>{selected.name}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="search-category-popup">
          <p>Danh mục tìm kiếm</p>
          <div role="listbox" id={id} aria-label="Chọn danh mục tìm kiếm">
            {options.map((c) => {
              const Icon = c.slug ? categoryIcon(c.slug) : LayoutGrid;
              return (
                <button
                  key={c.slug}
                  type="button"
                  role="option"
                  aria-selected={value === c.slug}
                  tabIndex={value === c.slug ? 0 : -1}
                  onClick={() => {
                    onChange(c.slug);
                    close();
                  }}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{c.name}</span>
                  {value === c.slug && (
                    <Check
                      size={14}
                      className="search-category-check"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
