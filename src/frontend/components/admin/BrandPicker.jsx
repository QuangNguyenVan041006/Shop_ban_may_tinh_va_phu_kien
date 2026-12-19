import React, { useState } from "react";
import { AdminLookup } from "./AdminLookup.jsx";
import { FormField } from "../common/FormField.jsx";
import { Button } from "../common/Button.jsx";
import { adminMutation } from "../../services/admin.js";
import { slugify } from "../../utils/slugify.js";
export function BrandPicker({ value, onChange, selectedOption, onBusyChange }) {
  const [draft, D] = useState(null),
    [slugEdited, SE] = useState(false),
    [revision, R] = useState(0),
    [created, C] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [message, M] = useState("");
  function open(query) {
    if (busy) return;
    D({ name: query, slug: slugify(query), reason: "" });
    SE(false);
    E("");
    M("");
  }
  async function create() {
    if (busy || !draft) return;
    const name = draft.name.trim(),
      slug = draft.slug.trim(),
      reason = draft.reason.trim();
    E("");
    M("");
    if (
      !name ||
      name.length > 150 ||
      !slug ||
      slug.length > 180 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      reason.length < 3 ||
      reason.length > 300
    ) {
      E(
        "Nhập tên thương hiệu, đường dẫn không dấu và lý do tối thiểu 3 ký tự.",
      );
      return;
    }
    B(true);
    onBusyChange?.(true);
    try {
      const result = await adminMutation("/admin/brands", {
        name,
        slug,
        active: true,
        reason,
      });
      C(result.data);
      onChange(result.data.id);
      R((n) => n + 1);
      D(null);
      M("Đã tạo và chọn thương hiệu " + result.data.name + ".");
    } catch (e) {
      E(
        e.code === "CONFLICT"
          ? "Đường dẫn thương hiệu đã tồn tại. Hãy chọn thương hiệu có sẵn hoặc dùng đường dẫn khác."
          : e.message,
      );
    } finally {
      B(false);
      onBusyChange?.(false);
    }
  }
  return (
    <div>
      <AdminLookup
        key={revision}
        path="/admin/brands"
        label="Thương hiệu sản phẩm"
        value={value}
        onChange={onChange}
        selectedOption={created?.id === value ? created : selectedOption}
        onCreate={open}
        createLabel="Thêm thương hiệu"
      />
      {message && <p role="status">{message}</p>}
      {draft && (
        <fieldset
          className="brand-creation"
          disabled={busy}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target.tagName === "INPUT") {
              e.preventDefault();
              create();
            }
          }}
        >
          <legend>Thêm thương hiệu ngay tại sản phẩm</legend>
          <FormField
            label="Tên thương hiệu mới"
            value={draft.name}
            maxLength={150}
            onChange={(e) => {
              const name = e.target.value;
              D((c) => ({
                ...c,
                name,
                ...(!slugEdited ? { slug: slugify(name) } : {}),
              }));
            }}
          />
          <FormField
            label="Đường dẫn thương hiệu mới"
            value={draft.slug}
            maxLength={180}
            onChange={(e) => {
              SE(true);
              D((c) => ({ ...c, slug: e.target.value }));
            }}
          />
          <FormField
            label="Lý do thêm thương hiệu"
            value={draft.reason}
            maxLength={300}
            onChange={(e) => D((c) => ({ ...c, reason: e.target.value }))}
          />
          {error && <p role="alert">{error}</p>}
          <div className="action-row">
            <Button type="button" busy={busy} onClick={create}>
              Tạo và chọn thương hiệu
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                D(null);
                E("");
              }}
            >
              Hủy thêm thương hiệu
            </Button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
