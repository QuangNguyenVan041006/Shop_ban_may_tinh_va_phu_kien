import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
export function Modal({
  title,
  onClose,
  children,
  className = "",
  overlayClassName = "",
  hideTitle = false,
  decoration = null,
}) {
  const ref = useRef(null),
    id = useId();
  useEffect(() => {
    const previous = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const root = ref.current;
    const elements = () =>
      [
        ...root.querySelectorAll(
          'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]',
        ),
      ].filter((el) => el.getClientRects().length);
    (root.querySelector("input") || elements()[0] || root).focus();
    function keydown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
      if (e.key === "Tab") {
        const list = elements(),
          first = list[0],
          last = list.at(-1);
        if (!first) {
          e.preventDefault();
          root.focus();
        } else if (
          e.shiftKey &&
          (document.activeElement === first ||
            !root.contains(document.activeElement))
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            !root.contains(document.activeElement))
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, [onClose]);
  return (
    <div
      className={"overlay " + overlayClassName}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {decoration}
      <section
        className={"panel formpanel " + className}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        ref={ref}
      >
        <button className="modal-close" aria-label="Đóng" onClick={onClose}>
          <X />
        </button>
        <h2
          className={hideTitle ? "tet-offer-accessible-title" : "heading"}
          id={id}
        >
          {title}
        </h2>
        {children}
      </section>
    </div>
  );
}
