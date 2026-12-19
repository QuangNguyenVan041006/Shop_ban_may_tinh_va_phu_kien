import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { request, adminMutation } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button, ButtonLink } from "../../components/common/Button.jsx";
import { FormField } from "../../components/common/FormField.jsx";
import {
  AdminState,
  AdminFeedback,
  Pager,
  useAdmin,
  can,
} from "../../components/admin/AdminCommon.jsx";
import { AdminLookup } from "../../components/admin/AdminLookup.jsx";
import { SkuEditor } from "../../components/admin/SkuEditor.jsx";
import { ProductImages } from "../../components/admin/ProductImages.jsx";
import { money } from "../../utils/money.js";
import { CompatibilityEditor } from "../../components/admin/CompatibilityEditor.jsx";
import { BrandPicker } from "../../components/admin/BrandPicker.jsx";
export function AdminProductsPage() {
  const user = useAdmin(),
    [q, Q] = useState(""),
    [status, S] = useState(""),
    [page, P] = useState(1),
    r = useAsyncResource(
      (signal) =>
        request(
          "/admin/products?page=" +
            page +
            "&pageSize=20&q=" +
            encodeURIComponent(q) +
            (status ? "&status=" + status : ""),
          { signal },
        ),
      q + ":" + status + ":" + page,
    );
  return (
    <section className="panel admin-panel">
      <h2>Sản phẩm</h2>
      <div className="admin-toolbar">
        <FormField
          label="Tìm sản phẩm"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(1);
          }}
        />
        <label>
          Trạng thái
          <select
            aria-label="Trạng thái"
            value={status}
            onChange={(e) => {
              S(e.target.value);
              P(1);
            }}
          >
            <option value="">Tất cả</option>
            <option value="draft">Nháp</option>
            <option value="active">Đang bán</option>
            <option value="archived">Ngừng bán</option>
          </select>
        </label>
        {can(user, "catalog.write") && (
          <ButtonLink to="/admin/products/new">Thêm sản phẩm</ButtonLink>
        )}
      </div>
      <AdminState result={r}>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Danh mục / thương hiệu</th>
                <th>Giá từ</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {r.data?.data.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.name}
                    <small>{p.slug}</small>
                  </td>
                  <td>
                    {p.category.name} / {p.brand.name}
                  </td>
                  <td>
                    {p.skus.length ? money(p.skus[0].price) : "Chưa có SKU"}
                  </td>
                  <td>{p.status}</td>
                  <td>
                    <ButtonLink
                      variant="outline"
                      to={"/admin/products/" + p.id}
                    >
                      Mở sản phẩm
                    </ButtonLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager meta={r.data?.meta} page={page} onChange={P} />
      </AdminState>
    </section>
  );
}
function ProductForm({ product, onSave, busy }) {
  const [category, C] = useState(product?.categoryId || ""),
    [brand, B] = useState(product?.brandId || ""),
    [creatingBrand, CB] = useState(false);
  return (
    <form
      className="admin-form"
      aria-label="Thông tin sản phẩm"
      onSubmit={(e) => {
        e.preventDefault();
        if (creatingBrand) return;
        const f = new FormData(e.currentTarget);
        onSave({
          categoryId: category,
          brandId: brand,
          name: f.get("name"),
          slug: f.get("slug"),
          description: f.get("description"),
          status: f.get("status"),
          reason: f.get("reason"),
        });
      }}
    >
      <AdminLookup
        path="/admin/categories"
        label="Danh mục sản phẩm"
        value={category}
        onChange={C}
      />
      <BrandPicker
        value={brand}
        onChange={B}
        selectedOption={product?.brand}
        onBusyChange={CB}
      />
      <FormField
        label="Tên sản phẩm"
        name="name"
        defaultValue={product?.name}
        required
        maxLength={300}
      />
      <FormField
        label="Đường dẫn sản phẩm"
        name="slug"
        defaultValue={product?.slug}
        required
        pattern="[a-z0-9]+(-[a-z0-9]+)*"
        maxLength={350}
      />
      <FormField
        label="Mô tả sản phẩm"
        name="description"
        as="textarea"
        defaultValue={product?.description || ""}
        maxLength={20000}
      />
      <label>
        Trạng thái sản phẩm
        <select
          aria-label="Trạng thái sản phẩm"
          name="status"
          defaultValue={product?.status || "draft"}
        >
          <option value="draft">Nháp</option>
          {product && <option value="active">Đang bán</option>}
          {product && <option value="archived">Ngừng bán</option>}
        </select>
      </label>
      <FormField
        label="Lý do thay đổi sản phẩm"
        name="reason"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy} disabled={creatingBrand}>
        Lưu sản phẩm
      </Button>
    </form>
  );
}
export function AdminProductEditor() {
  const { id } = useParams(),
    navigate = useNavigate(),
    user = useAdmin(),
    fresh = id === "new",
    r = useAsyncResource(
      (signal) =>
        fresh
          ? Promise.resolve(null)
          : request("/admin/products/" + id, { signal }).then((r) => r.data),
      id,
    ),
    [error, E] = useState(""),
    [success, M] = useState(""),
    [busy, B] = useState(false),
    [sku, S] = useState(null);
  async function save(body) {
    B(true);
    E("");
    M("");
    try {
      const result = await adminMutation(
        "/admin/products" + (fresh ? "" : "/" + id),
        { ...body, ...(!fresh ? { expectedVersion: r.data.version } : {}) },
        fresh ? "POST" : "PATCH",
      );
      M("Đã lưu sản phẩm.");
      if (fresh) navigate("/admin/products/" + result.data.id);
      else r.retry();
    } catch (e) {
      E(e.fields?.map((x) => x.message).join("; ") || e.message);
    } finally {
      B(false);
    }
  }
  async function archive() {
    const why = window.prompt("Lý do ngừng bán sản phẩm:");
    if (!why) return;
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/products/" + id,
        { expectedVersion: r.data.version, reason: why },
        "DELETE",
      );
      r.retry();
      M("Đã ngừng bán; lịch sử đơn vẫn được giữ.");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>{fresh ? "Thêm sản phẩm" : "Chi tiết sản phẩm"}</h2>
      <ButtonLink variant="outline" to="/admin/products">
        Danh sách sản phẩm
      </ButtonLink>
      <AdminFeedback error={error} success={success} />
      <AdminState result={r}>
        {can(user, "catalog.write") ? (
          <ProductForm
            key={id + ":" + (r.data?.version || 0)}
            product={r.data}
            onSave={save}
            busy={busy}
          />
        ) : (
          <p>{r.data?.name}</p>
        )}
        {!fresh && r.data && (
          <>
            <h3>Phiên bản / SKU</h3>
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã SKU</th>
                    <th>Tên</th>
                    <th>Giá</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.skus.map((s) => (
                    <tr key={s.id}>
                      <td>{s.code}</td>
                      <td>
                        {s.name} · {s.kind}
                      </td>
                      <td>{money(s.price)}</td>
                      <td>{s.active ? "Hoạt động" : "Đã ẩn"}</td>
                      <td>
                        {can(user, "catalog.write") && (
                          <Button variant="outline" onClick={() => S(s)}>
                            Sửa SKU {s.code}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {can(user, "catalog.write") && (
              <>
                {r.data.skus
                  .filter((s) => s.kind === "stocked")
                  .map((s) => (
                    <CompatibilityEditor
                      key={s.id + ":" + s.version}
                      sku={s}
                      onSaved={r.retry}
                    />
                  ))}
                <Button onClick={() => S({})}>Thêm SKU</Button>
                {sku && (
                  <SkuEditor
                    key={(sku.id || "new") + ":" + r.data.version}
                    product={r.data}
                    sku={sku}
                    onSaved={() => {
                      S(null);
                      r.retry();
                      M("Đã lưu SKU.");
                    }}
                    onClose={() => S(null)}
                  />
                )}
              </>
            )}
            {can(user, "media.write") && can(user, "catalog.write") && (
              <ProductImages product={r.data} onSaved={r.retry} />
            )}
            <ButtonLink variant="outline" to={"/product/" + r.data.slug}>
              Xem trang bán hàng
            </ButtonLink>
            {can(user, "catalog.write") && (
              <Button
                variant="outline"
                disabled={busy || r.data.status === "archived"}
                onClick={archive}
              >
                Ngừng bán sản phẩm
              </Button>
            )}
          </>
        )}
      </AdminState>
    </section>
  );
}
