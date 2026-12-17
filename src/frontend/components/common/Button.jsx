import React from "react";
import { Link } from "react-router-dom";
export function Button({
  variant = "primary",
  busy = false,
  disabled,
  children,
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={variant + " " + className}
    >
      {busy ? "Đang xử lý…" : children}
    </button>
  );
}
export function ButtonLink({
  variant = "primary",
  className = "",
  children,
  ...props
}) {
  return (
    <Link {...props} className={variant + " button-link " + className}>
      {children}
    </Link>
  );
}
