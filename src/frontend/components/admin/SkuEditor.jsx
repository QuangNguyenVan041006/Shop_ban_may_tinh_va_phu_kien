import React, { useState } from "react";
import { adminMutation, allOptions } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../common/Button.jsx";
import { FormField } from "../common/FormField.jsx";
import { AdminFeedback } from "./AdminCommon.jsx";
import { AdminLookup } from "./AdminLookup.jsx";
export function SkuEditor({ product, sku, onSaved, onClose }) {
  const [kind, K] = useState(sku.kind || "stocked"),
    [parts, P] = useState(
      (sku.components || []).map((c) => ({
        skuId: c.componentSkuId,
        quantity: c.quantity,
      })),
    ),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const defs = useAsyncResource(
      (signal) => allOptions("/admin/specifications", signal),
      product.categoryId,
    ),
    [values, V] = useState(
      Object.fromEntries(
        (sku.specifications || []).map((v) => [v.definitionId, v.value]),
      ),
    );
  async function save(e) {
    e.preventDefault();
    B(true);
    E("");
    const f = new FormData(e.currentTarget),
      activeDefs = (defs.data || []).filter(
        (d) => d.active && d.categoryId === product.categoryId,
      ),
      specifications = activeDefs
        .filter((d) => values[d.id] !== undefined && values[d.id] !== "")
        .map((d) => ({
          definitionId: d.id,
          value:
            d.dataType === "number"
              ? Number(values[d.id])
              : d.dataType === "boolean"
                ? values[d.id] === "true" || values[d.id] === true
                : d.dataType === "list"
                  ? Array.isArray(values[d.id])
                    ? values[d.id]
                    : values[d.id]
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean)
                  : String(values[d.id]),
        }));
    const body = {
      code: f.get("code"),
      name: f.get("name"),
      kind,
      price: Number(f.get("price")),
      compareAtPrice:
        f.get("compareAtPrice") === "" ? null : Number(f.get("compareAtPrice")),
      warrantyMonths: Number(f.get("warrantyMonths")),
      active: f.get("active") === "on",
      components: kind === "bundle" ? parts : [],
      specifications,
      reason: f.get("reason"),
      ...(sku.id ? { expectedVersion: sku.version } : {}),
    };
    try {
      await adminMutation(
        "/admin/products/" +
          product.id +
          "/skus" +
          (sku.id ? "/" + sku.id : ""),
        body,
        sku.id ? "PATCH" : "POST",
      );
      onSaved();
    } catch (e) {
      E(e.fields?.map((x) => x.message).join("; ") || e.message);
    } finally {
      B(false);
    }
  }
  async function disable() {
    const reason = window.prompt("Lý do ngừng dùng SKU:");
    if (!reason) return;
    B(true);
    try {
      await adminMutation(
        "/admin/products/" + product.id + "/skus/" + sku.id,
        { expectedVersion: sku.version, reason },
        "DELETE",
      );
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <form className="admin-form" aria-label="Thông tin SKU" onSubmit={save}>
      <h3>{sku.id ? "Sửa SKU" : "Thêm SKU"}</h3>
      <AdminFeedback error={error || defs.error?.message} />
      <FormField
        label="Mã SKU"
        name="code"
        defaultValue={sku.code}
        required
        maxLength={80}
      />
      <FormField
        label="Tên phiên bản"
        name="name"
        defaultValue={sku.name}
        required
        maxLength={200}
      />
      <label>
        Loại SKU
        <select
          aria-label="Loại SKU"
          value={kind}
          onChange={(e) => K(e.target.value)}
          disabled={!!sku.id}
        >
          <option value="stocked">Có tồn riêng</option>
          <option value="bundle">Bộ PC dùng tồn linh kiện</option>
        </select>
      </label>
      <FormField
        label="Giá bán (VND)"
        name="price"
        type="number"
        min={0}
        max={1000000000}
        step={1}
        defaultValue={sku.price ?? 0}
        required
      />
      <FormField
        label="Giá so sánh (VND)"
        name="compareAtPrice"
        type="number"
        min={0}
        max={1000000000}
        step={1}
        defaultValue={sku.compareAtPrice ?? ""}
      />
      <FormField
        label="Bảo hành (tháng)"
        name="warrantyMonths"
        type="number"
        min={0}
        max={120}
        defaultValue={sku.warrantyMonths ?? 12}
        required
      />
      <label className="admin-check">
        <input
          type="checkbox"
          name="active"
          defaultChecked={sku.active ?? true}
        />{" "}
        SKU hoạt động
      </label>
      {kind === "bundle" && (
        <fieldset>
          <legend>Linh kiện bộ PC</legend>
          {parts.map((part, i) => (
            <div className="admin-part" key={i}>
              <AdminLookup
                path="/admin/skus"
                label={"Linh kiện " + (i + 1)}
                value={part.skuId}
                filter={(s) => s.kind === "stocked" && s.id !== sku.id}
                onChange={(id) =>
                  P((rows) =>
                    rows.map((v, j) => (j === i ? { ...v, skuId: id } : v)),
                  )
                }
              />
              <FormField
                label={"Số lượng linh kiện " + (i + 1)}
                type="number"
                min={1}
                max={100}
                value={part.quantity}
                onChange={(e) =>
                  P((rows) =>
                    rows.map((v, j) =>
                      j === i ? { ...v, quantity: Number(e.target.value) } : v,
                    ),
                  )
                }
              />
              <Button
                variant="outline"
                onClick={() => P((rows) => rows.filter((_, j) => j !== i))}
              >
                Bỏ linh kiện {i + 1}
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() => P((rows) => [...rows, { skuId: "", quantity: 1 }])}
          >
            Thêm linh kiện
          </Button>
        </fieldset>
      )}
      <fieldset>
        <legend>Thông số của danh mục</legend>
        {defs.loading ? (
          <p>Đang tải thông số…</p>
        ) : (
          (defs.data || [])
            .filter((d) => d.active && d.categoryId === product.categoryId)
            .map((d) =>
              d.dataType === "boolean" ? (
                <label key={d.id}>
                  {d.label}
                  <select
                    aria-label={d.label}
                    value={
                      values[d.id] === undefined ? "" : String(values[d.id])
                    }
                    onChange={(e) =>
                      V((v) => ({ ...v, [d.id]: e.target.value }))
                    }
                  >
                    <option value="">Chưa khai báo</option>
                    <option value="true">Có</option>
                    <option value="false">Không</option>
                  </select>
                </label>
              ) : (
                <FormField
                  key={d.id}
                  label={
                    d.label +
                    (d.unit ? " (" + d.unit + ")" : "") +
                    (d.dataType === "list" ? " — ngăn cách bằng dấu phẩy" : "")
                  }
                  type={d.dataType === "number" ? "number" : "text"}
                  step={d.dataType === "number" ? "any" : undefined}
                  value={
                    Array.isArray(values[d.id])
                      ? values[d.id].join(", ")
                      : (values[d.id] ?? "")
                  }
                  onChange={(e) => V((v) => ({ ...v, [d.id]: e.target.value }))}
                />
              ),
            )
        )}
      </fieldset>
      <FormField
        label="Lý do thay đổi SKU"
        name="reason"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy} disabled={defs.loading || !!defs.error}>
        Lưu SKU
      </Button>{" "}
      <Button variant="outline" disabled={busy} onClick={onClose}>
        Đóng SKU
      </Button>{" "}
      {sku.id && (
        <Button
          variant="outline"
          disabled={busy || !sku.active}
          onClick={disable}
        >
          Ngừng dùng SKU
        </Button>
      )}
    </form>
  );
}
