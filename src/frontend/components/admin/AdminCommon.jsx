import React, { createContext, useContext } from "react";
import { Button } from "../common/Button.jsx";
import { PageState } from "../common/PageState.jsx";
import { Alert } from "../common/Alert.jsx";
export const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);
export const can = (user, permission) =>
  user?.permissions?.includes(permission);
export function AdminGate({ permission, children }) {
  const user = useAdmin();
  return can(user, permission) ? (
    children
  ) : (
    <PageState title="Bạn không có quyền truy cập mục này" />
  );
}
export function AdminState({ result, children }) {
  return result.loading ? (
    <PageState kind="loading" />
  ) : result.error ? (
    <PageState kind="error" onRetry={result.retry}>
      {result.error.message}
    </PageState>
  ) : (
    children
  );
}
export function AdminFeedback({ error, success }) {
  return (
    <>
      <Alert>{error}</Alert>
      <Alert kind="success">{success}</Alert>
    </>
  );
}
export function Pager({ meta, page, onChange }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav className="admin-pager" aria-label="Phân trang quản trị">
      <Button
        variant="outline"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Trang trước
      </Button>
      <span>
        Trang {page} / {meta.totalPages} · {meta.total} bản ghi
      </span>
      <Button
        variant="outline"
        disabled={page >= meta.totalPages}
        onClick={() => onChange(page + 1)}
      >
        Trang tiếp
      </Button>
    </nav>
  );
}
