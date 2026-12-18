import { UserManagement } from "../components/account/UserManagement.jsx";
import React from "react";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { request } from "../services/http.js";
import { PageState } from "../components/common/PageState.jsx";
import { ButtonLink } from "../components/common/Button.jsx";
const access = async (signal) =>
  (await request("/admin/access", { signal })).data;
export function AdminPage() {
  const r = useAsyncResource(access, "admin-access");
  return (
    <>
      <h1 className="heading">Quản trị cửa hàng</h1>
      {r.loading ? (
        <PageState kind="loading" />
      ) : r.error ? (
        <PageState
          kind="error"
          title={
            r.error.status === 401
              ? "Vui lòng đăng nhập"
              : r.error.status === 403
                ? "Bạn không có quyền quản trị"
                : "Không tải được quyền truy cập"
          }
          onRetry={r.retry}
        >
          <p>{r.error.message}</p>
          <ButtonLink to="/account">Tài khoản</ButtonLink>
        </PageState>
      ) : (
        <>
          <section className="panel formpanel">
            <h2>{r.data.name}</h2>
            <p>Vai trò: {r.data.roles.join(", ")}</p>
            <p>Quyền được cấp: {r.data.permissions.join(", ")}</p>
          </section>
          {r.data.permissions.includes("users.manage") && <UserManagement />}
        </>
      )}
    </>
  );
}
