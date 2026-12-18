import React, { useState, useEffect } from "react";
import { uploadImage, adminMutation } from "../../services/admin.js";
import { Button } from "../common/Button.jsx";
import { FormField } from "../common/FormField.jsx";
import { AdminFeedback } from "./AdminCommon.jsx";
export function ProductImages({ product, onSaved }) {
  const [file, F] = useState(null),
    [preview, P] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [edit, S] = useState(null);
  useEffect(() => {
    if (!file) {
      P("");
      return;
    }
    const url = URL.createObjectURL(file);
    P(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function upload(e) {
    e.preventDefault();
    if (!file) return;
    const f = new FormData(e.currentTarget);
    B(true);
    E("");
    try {
      const asset = await uploadImage(file);
      await adminMutation("/admin/products/" + product.id + "/images", {
        storageKey: asset.storageKey,
        alt: f.get("alt"),
        sortOrder: Number(f.get("sortOrder")),
        skuId: f.get("skuId") || null,
        expectedVersion: product.version,
        reason: f.get("reason"),
      });
      F(null);
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function remove(image) {
    const reason = window.prompt("Lý do gỡ ảnh khỏi sản phẩm:");
    if (!reason) return;
    B(true);
    try {
      await adminMutation(
        "/admin/products/" + product.id + "/images/" + image.id,
        { expectedVersion: product.version, reason },
        "DELETE",
      );
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    B(true);
    try {
      await adminMutation(
        "/admin/products/" + product.id + "/images/" + edit.id,
        {
          storageKey: edit.storageKey,
          alt: f.get("alt"),
          sortOrder: Number(f.get("sortOrder")),
          skuId: f.get("skuId") || null,
          expectedVersion: product.version,
          reason: f.get("reason"),
        },
        "PATCH",
      );
      S(null);
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const fields = (image) => (
    <>
      <FormField
        label="Mô tả ảnh"
        name="alt"
        required
        maxLength={300}
        defaultValue={image?.alt || product.name}
      />
      <FormField
        label="Thứ tự ảnh"
        name="sortOrder"
        type="number"
        min={0}
        max={10000}
        defaultValue={image?.sortOrder || 0}
        required
      />
      <label>
        Ảnh của phiên bản
        <select
          aria-label="Ảnh của phiên bản"
          name="skuId"
          defaultValue={image?.skuId || ""}
        >
          <option value="">Ảnh chung sản phẩm</option>
          {product.skus.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code}
            </option>
          ))}
        </select>
      </label>
      <FormField
        label="Lý do thay đổi ảnh"
        name="reason"
        minLength={3}
        maxLength={300}
        required
      />
    </>
  );
  return (
    <section className="admin-images">
      <h3>Ảnh sản phẩm</h3>
      <AdminFeedback error={error} />
      <div className="admin-gallery">
        {product.images.map((image) => (
          <article key={image.id}>
            <img src={image.storageKey} alt={image.alt} />
            <p>{image.alt}</p>
            <Button variant="outline" disabled={busy} onClick={() => S(image)}>
              Sửa ảnh {image.sortOrder + 1}
            </Button>{" "}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => remove(image)}
            >
              Gỡ ảnh {image.sortOrder + 1}
            </Button>
          </article>
        ))}
      </div>
      {edit && (
        <form
          className="admin-form"
          aria-label="Sửa ảnh sản phẩm"
          key={edit.id}
          onSubmit={save}
        >
          {fields(edit)}
          <Button type="submit" busy={busy}>
            Lưu thông tin ảnh
          </Button>{" "}
          <Button variant="outline" onClick={() => S(null)}>
            Đóng
          </Button>
        </form>
      )}
      <form
        className="admin-form"
        aria-label="Tải ảnh sản phẩm"
        onSubmit={upload}
      >
        <p>
          JPEG, PNG hoặc WebP, tối đa 5 MB. Ảnh được xử lý lại trước khi công
          khai.
        </p>
        <FormField
          label="Chọn ảnh sản phẩm"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          onChange={(e) => F(e.target.files?.[0] || null)}
        />
        {preview && (
          <img className="admin-preview" src={preview} alt="Xem trước ảnh" />
        )}
        {fields(null)}
        <Button type="submit" busy={busy}>
          Tải và gắn ảnh
        </Button>
      </form>
    </section>
  );
}
