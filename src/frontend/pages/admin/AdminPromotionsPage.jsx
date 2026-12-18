import React, { useState } from "react";
import { request, adminMutation } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../../components/common/Button.jsx";
import { FormField } from "../../components/common/FormField.jsx";
import {
  AdminState,
  AdminFeedback,
  Pager,
} from "../../components/admin/AdminCommon.jsx";
import { AdminLookup } from "../../components/admin/AdminLookup.jsx";
import { money } from "../../utils/money.js";
const local = (d) =>
  d ? new Date(+new Date(d) + 7 * 3600000).toISOString().slice(0, 16) : "";
export function AdminPromotionsPage() {
  const [q, Q] = useState(""),
    [page, P] = useState(1),
    [edit, T] = useState(null),
    r = useAsyncResource(
      (signal) =>
        request(
          "/admin/promotions?page=" +
            page +
            "&pageSize=20&q=" +
            encodeURIComponent(q),
          { signal },
        ),
      q + ":" + page,
    );
  return (
    <section className="panel admin-panel">
      <h2>Mã giảm giá</h2>
      <p>
        Mã áp dụng cho khách đăng nhập, giới hạn theo tài khoản. Lượt được giữ
        khi tạo đơn, trả lại khi hủy/hết hạn trước khi thu tiền.
      </p>
      <Button onClick={() => T({ version: 0 })}>Tạo mã giảm giá</Button>
      <FormField
        label="Tìm mã giảm giá"
        value={q}
        onChange={(e) => {
          Q(e.target.value);
          P(1);
        }}
      />
      {edit && (
        <PromotionForm
          key={(edit.id || "new") + ":" + edit.version}
          row={edit}
          onClose={() => T(null)}
          onSaved={() => {
            T(null);
            r.retry();
          }}
        />
      )}
      <AdminState result={r}>
        {r.data && (
          <>
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Ưu đãi</th>
                    <th>Thời gian (Hà Nội)</th>
                    <th>Đã giữ/dùng</th>
                    <th>Trạng thái</th>
                    <th>Sửa</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.data.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.code}
                        <br />
                        {p.name}
                      </td>
                      <td>
                        {p.kind === "percent" ? p.value + "%" : money(p.value)}{" "}
                        · Tối đa {money(p.maximumDiscount)}
                      </td>
                      <td>
                        {new Date(p.startsAt).toLocaleString("vi-VN")} –{" "}
                        {new Date(p.endsAt).toLocaleString("vi-VN")}
                      </td>
                      <td>
                        {p._count.uses}/{p.maxUses}
                      </td>
                      <td>{p.active ? "Đang bật" : "Đã ngừng"}</td>
                      <td>
                        <Button variant="outline" onClick={() => T(p)}>
                          Sửa mã
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!r.data.data.length && <p>Chưa có mã giảm giá.</p>}
            <Pager meta={r.data.meta} page={page} onChange={P} />
          </>
        )}
      </AdminState>
    </section>
  );
}
function Scope({ label, path, ids, onChange }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {ids.map((value, i) => (
        <div key={i}>
          <AdminLookup
            optional
            path={path}
            label={label + " " + (i + 1)}
            value={value}
            onChange={(id) => onChange(ids.map((v, n) => (n === i ? id : v)))}
          />
          <Button
            variant="outline"
            onClick={() => onChange(ids.filter((_, n) => n !== i))}
          >
            Bỏ điều kiện {i + 1}
          </Button>
        </div>
      ))}
      <Button variant="outline" onClick={() => onChange([...ids, ""])}>
        Thêm {label.toLowerCase()}
      </Button>
    </fieldset>
  );
}
function PromotionForm({ row, onSaved, onClose }) {
  const [kind, K] = useState(row.kind || "fixed"),
    [skus, S] = useState(row.skuIds || []),
    [categories, C] = useState(row.categoryIds || []),
    [busy, B] = useState(false),
    [error, E] = useState("");
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      body = {
        expectedVersion: row.version,
        code: f.get("code"),
        name: f.get("name"),
        active: f.get("active") === "on",
        kind,
        value: Number(f.get("value")),
        minimumSubtotal: Number(f.get("minimumSubtotal")),
        maximumDiscount: Number(f.get("maximumDiscount")),
        maxUses: Number(f.get("maxUses")),
        perUserLimit: Number(f.get("perUserLimit")),
        startsAt: new Date(f.get("startsAt") + ":00+07:00").toISOString(),
        endsAt: new Date(f.get("endsAt") + ":00+07:00").toISOString(),
        skuIds: skus.filter(Boolean),
        categoryIds: categories.filter(Boolean),
        reason: f.get("reason"),
      };
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/promotions" + (row.id ? "/" + row.id : ""),
        body,
        row.id ? "PATCH" : "POST",
      );
      onSaved();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <form className="admin-form" onSubmit={save}>
      <h3>{row.id ? "Sửa mã giảm giá" : "Tạo mã giảm giá"}</h3>
      <AdminFeedback error={error} />
      <FormField
        name="code"
        label="Mã ưu đãi"
        required
        maxLength={40}
        defaultValue={row.code || ""}
        readOnly={!!row.id}
      />
      <FormField
        name="name"
        label="Tên chương trình"
        required
        maxLength={150}
        defaultValue={row.name || ""}
      />
      <label>
        Loại giảm
        <select
          aria-label="Loại giảm"
          value={kind}
          onChange={(e) => K(e.target.value)}
        >
          <option value="fixed">Giảm số tiền cố định</option>
          <option value="percent">Giảm theo phần trăm</option>
        </select>
      </label>
      {[
        [
          "value",
          kind === "percent" ? "Phần trăm giảm" : "Số tiền giảm (VND)",
          1,
          kind === "percent" ? 100 : 1000000000,
        ],
        [
          "minimumSubtotal",
          "Tiền hàng đủ điều kiện tối thiểu (VND)",
          0,
          1000000000,
        ],
        ["maximumDiscount", "Số tiền giảm tối đa (VND)", 1, 1000000000],
        ["maxUses", "Tổng lượt áp dụng", 1, 1000000],
        ["perUserLimit", "Lượt tối đa mỗi tài khoản", 1, 1000],
      ].map(([name, label, min, max]) => (
        <FormField
          key={name}
          name={name}
          label={label}
          type="number"
          min={min}
          max={max}
          required
          defaultValue={row[name] ?? ""}
        />
      ))}
      <FormField
        name="startsAt"
        label="Bắt đầu (giờ Hà Nội)"
        type="datetime-local"
        required
        defaultValue={local(row.startsAt)}
      />
      <FormField
        name="endsAt"
        label="Kết thúc (giờ Hà Nội)"
        type="datetime-local"
        required
        defaultValue={local(row.endsAt)}
      />
      <label className="admin-check">
        <input name="active" type="checkbox" defaultChecked={!!row.active} />{" "}
        Bật chương trình
      </label>
      <p>
        Để trống hai phạm vi dưới đây để áp dụng toàn bộ hàng. Khi có phạm vi,
        SKU hoặc danh mục khớp sẽ đủ điều kiện; danh mục áp dụng chính xác,
        không tự gồm nhánh con.
      </p>
      <Scope label="SKU áp dụng" path="/admin/skus" ids={skus} onChange={S} />
      <Scope
        label="Danh mục áp dụng"
        path="/admin/categories"
        ids={categories}
        onChange={C}
      />
      <FormField
        name="reason"
        label="Lý do thay đổi ưu đãi"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy}>
        Lưu mã giảm giá
      </Button>
      <Button variant="outline" onClick={onClose}>
        Đóng biểu mẫu
      </Button>
    </form>
  );
}
