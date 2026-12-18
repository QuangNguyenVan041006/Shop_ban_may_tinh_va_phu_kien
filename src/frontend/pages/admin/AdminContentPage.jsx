import React, { useState } from "react";
import { request, uploadImage } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../../components/common/Button.jsx";
import { FormField } from "../../components/common/FormField.jsx";
import { AdminState, Pager } from "../../components/admin/AdminCommon.jsx";
import { AdminLookup } from "../../components/admin/AdminLookup.jsx";
const titles = {
  content: "Bài viết và chính sách",
  banners: "Banner",
  deals: "Bộ sưu tập ưu đãi",
};
const iso = (v) => (v ? new Date(v).toISOString() : null);
const local = (v) =>
  v
    ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
export function AdminContentPage({ kind }) {
  const [q, Q] = useState(""),
    [page, P] = useState(1),
    [editing, S] = useState(null),
    [image, I] = useState(""),
    [ids, D] = useState([]),
    [pick, K] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [message, M] = useState("");
  const r = useAsyncResource(
    (signal) =>
      request(
        "/admin/" + kind + "?page=" + page + "&q=" + encodeURIComponent(q),
        { signal },
      ),
    kind + ":" + q + ":" + page,
  );
  function edit(row) {
    S(row);
    I(row.imageKey || "");
    D(row.products?.map((p) => p.productId) || []);
    K("");
    E("");
  }
  async function save(e) {
    e.preventDefault();
    B(true);
    E("");
    M("");
    const f = new FormData(e.currentTarget);
    try {
      let body = {
        title: f.get("title"),
        active: f.get("active") === "on",
        reason: f.get("reason"),
        ...(editing.id ? { expectedVersion: editing.version } : {}),
      };
      if (kind === "content")
        body = {
          ...body,
          slug: f.get("slug"),
          kind: f.get("kind"),
          body: f.get("body"),
          excerpt: f.get("excerpt"),
          publishedAt: iso(f.get("publishedAt")),
        };
      else {
        body = {
          ...body,
          startsAt: iso(f.get("startsAt")),
          endsAt: iso(f.get("endsAt")),
          sortOrder: Number(f.get("sortOrder")),
        };
        body =
          kind === "banners"
            ? {
                ...body,
                code: f.get("code"),
                imageKey: image,
                target: f.get("target"),
                slot: f.get("slot"),
              }
            : { ...body, slug: f.get("slug"), productIds: ids };
      }
      await request("/admin/" + kind + (editing.id ? "/" + editing.id : ""), {
        method: editing.id ? "PATCH" : "POST",
        body,
      });
      S(null);
      r.retry();
      M("Đã lưu.");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>{titles[kind]}</h2>
      <FormField
        label="Tìm theo tiêu đề"
        value={q}
        onChange={(e) => {
          Q(e.target.value);
          P(1);
        }}
      />
      <Button onClick={() => edit({})}>Thêm mới</Button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <AdminState result={r}>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tiêu đề</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {r.data?.data.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.title}
                    <small>{row.slug || row.code}</small>
                  </td>
                  <td>{row.active ? "Đang bật" : "Đang ẩn"}</td>
                  <td>
                    <Button onClick={() => edit(row)}>Sửa {row.title}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager meta={r.data?.meta} page={page} onChange={P} />
      </AdminState>
      {editing && (
        <form key={editing.id || "new"} className="admin-form" onSubmit={save}>
          <h3>
            {editing.id ? "Sửa" : "Thêm"} {titles[kind]}
          </h3>
          <FormField
            label="Tiêu đề"
            name="title"
            required
            maxLength={200}
            defaultValue={editing.title}
          />
          {kind === "content" ? (
            <>
              <FormField
                label="Đường dẫn"
                name="slug"
                required
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                defaultValue={editing.slug}
              />
              <label>
                Loại nội dung
                <select name="kind" defaultValue={editing.kind || "article"}>
                  <option value="article">Bài viết</option>
                  <option value="policy">Chính sách</option>
                </select>
              </label>
              <FormField
                label="Mô tả ngắn"
                as="textarea"
                name="excerpt"
                maxLength={500}
                defaultValue={editing.excerpt || ""}
              />
              <FormField
                label="Nội dung văn bản"
                as="textarea"
                name="body"
                required
                rows={12}
                maxLength={100000}
                defaultValue={editing.body}
              />
              <p>
                Nội dung hiển thị dạng văn bản, có xuống dòng; không chạy HTML
                hoặc script.
              </p>
              <FormField
                label="Thời điểm công bố (giờ máy bạn)"
                type="datetime-local"
                name="publishedAt"
                defaultValue={local(editing.publishedAt)}
              />
            </>
          ) : (
            <>
              <FormField
                label={kind === "banners" ? "Mã banner" : "Đường dẫn"}
                name={kind === "banners" ? "code" : "slug"}
                required
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                defaultValue={editing.code || editing.slug}
              />
              {kind === "banners" ? (
                <>
                  <label>
                    Vị trí
                    <select name="slot" defaultValue={editing.slot || "hero"}>
                      <option value="hero">Banner chính</option>
                      <option value="promo">Banner phụ</option>
                    </select>
                  </label>
                  <FormField
                    label="Liên kết trong website"
                    name="target"
                    required
                    defaultValue={editing.target || "/catalog"}
                  />
                  <FormField
                    label="Tải ảnh banner"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={async (e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      B(true);
                      E("");
                      try {
                        const asset = await uploadImage(file);
                        I(asset.storageKey);
                      } catch (e) {
                        E(e.message);
                      } finally {
                        B(false);
                      }
                    }}
                  />
                  {image && <p>Đã có ảnh: {image}</p>}
                </>
              ) : (
                <>
                  <AdminLookup
                    path="/admin/products"
                    label="Chọn sản phẩm cho bộ sưu tập"
                    optional
                    value={pick}
                    onChange={K}
                  />
                  <Button
                    disabled={!pick || ids.includes(pick)}
                    onClick={() => {
                      D([...ids, pick]);
                      K("");
                    }}
                  >
                    Thêm sản phẩm
                  </Button>
                  <ol>
                    {ids.map((id, i) => (
                      <li key={id}>
                        {i + 1}. {id}{" "}
                        <Button onClick={() => D(ids.filter((x) => x !== id))}>
                          Bỏ sản phẩm
                        </Button>
                      </li>
                    ))}
                  </ol>
                  <p>
                    Bộ sưu tập chỉ chọn sản phẩm; giá bán do SKU và mã giảm giá
                    quyết định.
                  </p>
                </>
              )}
              <FormField
                label="Bắt đầu (giờ máy bạn)"
                type="datetime-local"
                name="startsAt"
                defaultValue={local(editing.startsAt)}
              />
              <FormField
                label="Kết thúc (giờ máy bạn)"
                type="datetime-local"
                name="endsAt"
                defaultValue={local(editing.endsAt)}
              />
              <FormField
                label="Thứ tự hiển thị"
                type="number"
                name="sortOrder"
                min={0}
                max={10000}
                defaultValue={editing.sortOrder || 0}
              />
            </>
          )}
          <label>
            <input
              type="checkbox"
              name="active"
              defaultChecked={editing.active || false}
            />{" "}
            Bật công bố
          </label>
          <FormField
            label="Lý do thay đổi"
            name="reason"
            required
            minLength={3}
            maxLength={300}
          />
          <Button type="submit" busy={busy}>
            Lưu nội dung
          </Button>{" "}
          <Button disabled={busy} onClick={() => S(null)}>
            Đóng
          </Button>
        </form>
      )}
    </section>
  );
}
export function AdminReviewPage() {
  const [page, P] = useState(1),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const r = useAsyncResource(
    (signal) => request("/admin/reviews?page=" + page, { signal }),
    page,
  );
  async function moderate(row, status) {
    const reason = window.prompt("Lý do duyệt/ẩn đánh giá:");
    if (!reason) return;
    B(true);
    E("");
    try {
      await request("/admin/reviews/" + row.id, {
        method: "PATCH",
        body: { status, expectedVersion: row.version, reason },
      });
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>Duyệt đánh giá từ đơn mua</h2>
      {error && <p role="alert">{error}</p>}
      <AdminState result={r}>
        {r.data?.data.map((row) => (
          <article key={row.id}>
            <h3>
              {row.product.name} · {row.rating}/5
            </h3>
            <p>{row.body}</p>
            <p>{row.status}</p>
            <Button disabled={busy} onClick={() => moderate(row, "approved")}>
              Duyệt
            </Button>{" "}
            <Button disabled={busy} onClick={() => moderate(row, "hidden")}>
              Ẩn
            </Button>
          </article>
        ))}
        <Pager meta={r.data?.meta} page={page} onChange={P} />
      </AdminState>
    </section>
  );
}
