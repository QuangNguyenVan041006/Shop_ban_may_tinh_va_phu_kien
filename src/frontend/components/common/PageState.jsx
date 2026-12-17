import { Button, ButtonLink } from "./Button.jsx";
import React from "react";
import { Link } from "react-router-dom";
export function PageState({
  kind = "empty",
  title,
  children,
  onRetry,
  home = false,
}) {
  return (
    <div
      className={"panel page-state " + kind}
      role={kind === "error" ? "alert" : "status"}
      aria-live="polite"
      aria-busy={kind === "loading"}
    >
      {kind === "loading" && (
        <span className="loading-spinner" aria-hidden="true" />
      )}
      <h2>
        {title ||
          (kind === "loading" ? "Đang tải dữ liệu…" : "Chưa có dữ liệu")}
      </h2>
      {children && <div>{children}</div>}
      <div className="state-actions">
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Thử lại
          </Button>
        )}
        {home && <ButtonLink to="/">Về trang chủ</ButtonLink>}
      </div>
    </div>
  );
}
