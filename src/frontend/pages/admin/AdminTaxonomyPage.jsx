import React, { useState } from "react";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { request, adminMutation } from "../../services/admin.js";
import { Button } from "../../components/common/Button.jsx";
import { FormField } from "../../components/common/FormField.jsx";
import {
  AdminState,
  AdminFeedback,
  Pager,
  useAdmin,
  can,
} from "../../components/admin/AdminCommon.jsx";
import { AdminLookup } from "../../components/admin/AdminLookup.jsx";
const labels = {
  categories: "Danh mục",
  brands: "Thương hiệu",
  specifications: "Thông số",
};
export function AdminTaxonomyPage({ kind }) {
  const user = useAdmin(),
    [q, Q] = useState(""),
    [page, P] = useState(1),
    [editing, S] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [success, M] = useState(""),
    [category, C] = useState("");
  const r = useAsyncResource(
    (signal) =>
      request(
        "/admin/" +
          kind +
          "?page=" +
          page +
          "&pageSize=20&q=" +
          encodeURIComponent(q),
        { signal },
      ),
    kind + ":" + q + ":" + page,
  );
  async function save(e) {
    e.preventDefault();
    B(true);
    E("");
    M("");
    const f = new FormData(e.currentTarget),
      body = {
        reason: f.get("reason"),
        active: f.get("active") === "on",
        ...(kind === "specifications"
          ? {
              categoryId: category,
              code: f.get("code"),
              label: f.get("label"),
              dataType: f.get("dataType"),
              unit: f.get("unit") || null,
            }
          : { name: f.get("name"), slug: f.get("slug") }),
        ...(kind === "categories"
          ? {
              parentId: category || null,
              storefrontOrder: Number(f.get("storefrontOrder")),
            }
          : {}),
      };
    try {
      await adminMutation(
        "/admin/" + kind + (editing.id ? "/" + editing.id : ""),
        {
          ...body,
          ...(editing.id ? { expectedVersion: editing.version } : {}),
        },
        editing.id ? "PATCH" : "POST",
      );
      S(null);
      r.retry();
      M("Đã lưu " + labels[kind].toLowerCase() + ".");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function archive(row) {
    const reason = window.prompt("Lý do ngừng sử dụng:");
    if (!reason) return;
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/" + kind + "/" + row.id,
        { expectedVersion: row.version, reason },
        "DELETE",
      );
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>{labels[kind]}</h2>
      <FormField
        label="Tìm kiếm"
        value={q}
        onChange={(e) => {
          Q(e.target.value);
          P(1);
        }}
      />
      <AdminFeedback error={error} success={success} />
      {can(user, "catalog.write") && (
        <Button
          onClick={() => {
            S({});
            C("");
          }}
        >
          Thêm {labels[kind].toLowerCase()}
        </Button>
      )}
      <AdminState result={r}>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tên / mã</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {r.data?.data.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.name || row.label}
                    <small>{row.slug || row.code}</small>
                  </td>
                  <td>{row.active ? "Hoạt động" : "Đã ẩn"}</td>
                  <td>
                    {can(user, "catalog.write") && (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => {
                            S(row);
                            C(
                              kind === "categories"
                                ? row.parentId || ""
                                : row.categoryId || "",
                            );
                          }}
                        >
                          Sửa {row.name || row.label}
                        </Button>{" "}
                        <Button
                          variant="outline"
                          disabled={busy || !row.active}
                          onClick={() => archive(row)}
                        >
                          Ẩn {row.name || row.label}
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager meta={r.data?.meta} page={page} onChange={P} />
      </AdminState>
      {editing && (
        <form className="admin-form" key={editing.id || "new"} onSubmit={save}>
          <h3>
            {editing.id ? "Sửa" : "Thêm"} {labels[kind].toLowerCase()}
          </h3>
          {kind === "specifications" ? (
            <>
              <AdminLookup
                path="/admin/categories"
                label="Danh mục thông số"
                value={category}
                onChange={C}
              />
              <FormField
                label="Mã thông số"
                name="code"
                defaultValue={editing.code}
                required
                pattern="[a-z0-9_]+"
                maxLength={80}
              />
              <FormField
                label="Tên thông số"
                name="label"
                defaultValue={editing.label}
                required
                maxLength={150}
              />
              <label>
                Kiểu dữ liệu
                <select
                  aria-label="Kiểu dữ liệu"
                  name="dataType"
                  defaultValue={editing.dataType || "text"}
                >
                  <option value="text">Văn bản</option>
                  <option value="string">Văn bản (cũ)</option>
                  <option value="number">Số</option>
                  <option value="boolean">Có / không</option>
                  <option value="list">Danh sách</option>
                </select>
              </label>
              <FormField
                label="Đơn vị"
                name="unit"
                defaultValue={editing.unit || ""}
                maxLength={30}
              />
            </>
          ) : (
            <>
              <FormField
                label="Tên"
                name="name"
                defaultValue={editing.name}
                required
                maxLength={150}
              />
              <FormField
                label="Đường dẫn"
                name="slug"
                defaultValue={editing.slug}
                required
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                maxLength={180}
              />
            </>
          )}
          {kind === "categories" && (
            <>
              <AdminLookup
                path="/admin/categories"
                label="Danh mục cha"
                value={category}
                onChange={C}
                optional
                filter={(row) => row.id !== editing.id}
              />
              <FormField
                label="Thứ tự hiển thị"
                type="number"
                name="storefrontOrder"
                min={0}
                max={10000}
                defaultValue={editing.storefrontOrder || 0}
              />
            </>
          )}
          <label className="admin-check">
            <input
              type="checkbox"
              name="active"
              defaultChecked={editing.active ?? true}
            />{" "}
            Hoạt động
          </label>
          <FormField
            label="Lý do thay đổi"
            name="reason"
            required
            minLength={3}
            maxLength={300}
          />
          <Button type="submit" busy={busy}>
            Lưu {labels[kind].toLowerCase()}
          </Button>{" "}
          <Button variant="outline" disabled={busy} onClick={() => S(null)}>
            Đóng
          </Button>
        </form>
      )}
    </section>
  );
}
