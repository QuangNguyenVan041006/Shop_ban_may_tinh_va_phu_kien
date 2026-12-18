import React, { useState } from "react";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../common/Button.jsx";
import { Alert } from "../common/Alert.jsx";
const load = (page, signal) =>
  request("/admin/users?page=" + page + "&pageSize=20", { signal });
const loadRoles = async (signal) =>
  (await request("/admin/roles", { signal })).data;
export function UserManagement() {
  const [page, P] = useState(1);
  const r = useAsyncResource(
      (signal) => load(page, signal),
      "admin-users:" + page,
    ),
    roles = useAsyncResource(loadRoles, "admin-roles"),
    [editing, S] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState("");
  async function save(e) {
    e.preventDefault();
    if (
      !window.confirm(
        "Lưu quyền và thu hồi các phiên đăng nhập của tài khoản này?",
      )
    )
      return;
    const f = new FormData(e.currentTarget);
    B(true);
    E("");
    try {
      await request("/admin/users/" + editing.id, {
        method: "PATCH",
        body: { status: f.get("status"), roles: f.getAll("roles") },
      });
      S(null);
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel formpanel">
      <h2>Quản lý tài khoản</h2>
      <Alert>{error || r.error?.message || roles.error?.message}</Alert>
      {r.loading ? (
        <p role="status">Đang tải tài khoản…</p>
      ) : r.error ? (
        <Button onClick={r.retry}>Thử lại</Button>
      ) : (
        <>
          {r.data.data.map((u) => (
            <article className="address-card" key={u.id}>
              <strong>{u.name}</strong>
              <p>
                {u.email} ·{" "}
                {u.status === "active" ? "Đang hoạt động" : "Đã khóa"} ·{" "}
                {u.roles.join(", ") || "Khách hàng"}
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  S(u);
                  E("");
                }}
              >
                Quyền và trạng thái: {u.email}
              </Button>
            </article>
          ))}
          <p>
            Trang {page} · Tổng {r.data.meta.total} tài khoản.
          </p>
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => P((p) => p - 1)}
          >
            Trang trước
          </Button>{" "}
          <Button
            variant="outline"
            disabled={page >= r.data.meta.totalPages}
            onClick={() => P((p) => p + 1)}
          >
            Trang tiếp
          </Button>
        </>
      )}
      {editing && (
        <form key={editing.id} onSubmit={save}>
          <h3>{editing.email}</h3>
          <label>
            Trạng thái{" "}
            <select name="status" defaultValue={editing.status}>
              <option value="active">Đang hoạt động</option>
              <option value="blocked">Khóa tài khoản</option>
            </select>
          </label>
          <fieldset>
            <legend>Vai trò nhân viên (để trống với khách hàng)</legend>
            {roles.data?.map((role) => (
              <label className="role-option" key={role.code}>
                <input
                  type="checkbox"
                  name="roles"
                  value={role.code}
                  defaultChecked={editing.roles.includes(role.code)}
                />
                {role.name}
              </label>
            ))}
          </fieldset>
          <Button
            type="submit"
            busy={busy}
            disabled={roles.loading || !!roles.error}
          >
            Lưu quyền và trạng thái
          </Button>{" "}
          <Button variant="outline" onClick={() => S(null)} disabled={busy}>
            Hủy
          </Button>
        </form>
      )}
    </section>
  );
}
