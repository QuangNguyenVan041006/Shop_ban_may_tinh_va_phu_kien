import React, { useState, useRef } from "react";
import { request, adminMutation } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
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
function WarehouseForm({ row, onSaved, onClose }) {
  const [busy, B] = useState(false),
    [error, E] = useState("");
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/warehouses" + (row.id ? "/" + row.id : ""),
        {
          code: f.get("code"),
          name: f.get("name"),
          active: f.get("active") === "on",
          address: {
            line1: f.get("line1"),
            wardName: f.get("wardName"),
            provinceName: f.get("provinceName"),
          },
          reason: f.get("reason"),
          ...(row.id ? { expectedVersion: row.version } : {}),
        },
        row.id ? "PATCH" : "POST",
      );
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <form className="admin-form" aria-label="Thông tin kho" onSubmit={submit}>
      <h3>{row.id ? "Sửa kho" : "Thêm kho"}</h3>
      <AdminFeedback error={error} />
      {[
        ["code", "Mã kho", 50],
        ["name", "Tên kho", 150],
        ["line1", "Địa chỉ kho", 300],
        ["wardName", "Phường xã của kho", 100],
        ["provinceName", "Tỉnh thành của kho", 100],
      ].map(([name, label, max]) => (
        <FormField
          key={name}
          name={name}
          label={label}
          defaultValue={row[name] || row.address?.[name] || ""}
          maxLength={max}
          required
        />
      ))}
      <label className="admin-check">
        <input
          type="checkbox"
          name="active"
          defaultChecked={row.active ?? false}
        />{" "}
        Kho hoạt động
      </label>
      <FormField
        label="Lý do thay đổi kho"
        name="reason"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy}>
        Lưu kho
      </Button>{" "}
      <Button variant="outline" onClick={onClose}>
        Đóng kho
      </Button>
    </form>
  );
}
function AdjustmentForm({ warehouses, onSaved }) {
  const [sku, S] = useState(""),
    [warehouse, W] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    key = useRef(null),
    r = useAsyncResource(
      (signal) =>
        sku && warehouse
          ? request(
              "/admin/inventory?page=1&pageSize=1&skuId=" +
                sku +
                "&warehouseId=" +
                warehouse,
              { signal },
            ).then((r) => r.data[0] || null)
          : Promise.resolve(null),
      sku + ":" + warehouse,
    );
  async function submit(e) {
    e.preventDefault();
    if (!window.confirm("Xác nhận biến động tồn thực tế?")) return;
    const f = new FormData(e.currentTarget),
      body = {
        skuId: sku,
        warehouseId: warehouse,
        delta: Number(f.get("delta")),
        expectedVersion: r.data?.version || 0,
        reason: f.get("reason"),
      };
    const text = JSON.stringify(body);
    if (key.current?.body !== text)
      key.current = { body: text, value: crypto.randomUUID() };
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/inventory/adjustments",
        body,
        "POST",
        key.current.value,
      );
      key.current = null;
      r.retry();
      onSaved();
    } catch (e) {
      E(e.message);
      if (e.code === "VERSION_CONFLICT") r.retry();
    } finally {
      B(false);
    }
  }
  return (
    <form className="admin-form" aria-label="Điều chỉnh tồn" onSubmit={submit}>
      <h3>Nhập / điều chỉnh tồn</h3>
      <AdminFeedback error={error || r.error?.message} />
      <AdminLookup
        path="/admin/inventory/skus"
        label="SKU điều chỉnh"
        value={sku}
        onChange={S}
        filter={(s) => s.kind === "stocked"}
      />
      <label>
        Kho điều chỉnh
        <select
          aria-label="Kho điều chỉnh"
          value={warehouse}
          onChange={(e) => W(e.target.value)}
          required
        >
          <option value="">Chọn kho</option>
          {warehouses
            .filter((w) => w.active)
            .map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} · {w.name}
              </option>
            ))}
        </select>
      </label>
      {sku && warehouse && (
        <p>
          Tồn thực tế: {r.data?.onHand || 0} · Đã giữ: {r.data?.reserved || 0} ·
          Khả dụng: {r.data?.available || 0}
        </p>
      )}
      <FormField
        label="Số lượng thay đổi"
        name="delta"
        type="number"
        required
        min={-1000000}
        max={1000000}
        step={1}
      />
      <p>
        Nhập số dương khi nhập hàng, số âm khi điều chỉnh giảm; không được giảm
        phần đã giữ.
      </p>
      <FormField
        label="Lý do điều chỉnh tồn"
        name="reason"
        required
        minLength={3}
        maxLength={300}
      />
      <Button
        type="submit"
        busy={busy}
        disabled={r.loading || !!r.error || !sku || !warehouse}
      >
        Ghi nhận tồn kho
      </Button>
    </form>
  );
}
export function AdminInventoryPage() {
  const user = useAdmin(),
    [q, Q] = useState(""),
    [page, P] = useState(1),
    [row, S] = useState(null),
    [tab, T] = useState("balances"),
    [from, F] = useState(""),
    [to, TO] = useState(""),
    r = useAsyncResource(
      (signal) =>
        request(
          "/admin/inventory" +
            (tab === "movements" ? "/movements" : "") +
            "?page=" +
            page +
            "&pageSize=20&q=" +
            encodeURIComponent(q) +
            (tab === "movements"
              ? (from
                  ? "&from=" +
                    encodeURIComponent(
                      new Date(from + "T00:00:00+07:00").toISOString(),
                    )
                  : "") +
                (to
                  ? "&to=" +
                    encodeURIComponent(
                      new Date(
                        new Date(to + "T00:00:00+07:00").getTime() + 86400000,
                      ).toISOString(),
                    )
                  : "")
              : ""),
          { signal },
        ),
      q + ":" + page + ":" + tab + ":" + from + ":" + to,
    ),
    w = useAsyncResource(
      (signal) => request("/admin/warehouses", { signal }).then((r) => r.data),
      "warehouses",
    );
  return (
    <section className="panel admin-panel">
      <h2>Kho hàng</h2>
      <AdminState result={w}>
        <div className="admin-warehouses">
          {w.data?.map((wh) => (
            <article key={wh.id}>
              <strong>
                {wh.code} · {wh.name}
              </strong>
              <p>{wh.active ? "Hoạt động" : "Chưa hoạt động"}</p>
              {can(user, "inventory.adjust") && (
                <Button variant="outline" onClick={() => S(wh)}>
                  Sửa kho {wh.code}
                </Button>
              )}
            </article>
          ))}
        </div>
        {can(user, "inventory.adjust") && (
          <>
            <Button onClick={() => S({})}>Thêm kho</Button>
            {row && (
              <WarehouseForm
                key={row.id || "new"}
                row={row}
                onSaved={() => {
                  S(null);
                  w.retry();
                }}
                onClose={() => S(null)}
              />
            )}
            <AdjustmentForm warehouses={w.data || []} onSaved={r.retry} />
          </>
        )}
      </AdminState>
      <div className="admin-toolbar">
        <FormField
          label="Tìm trong kho"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(1);
          }}
        />
        <label>
          Dữ liệu kho
          <select
            aria-label="Dữ liệu kho"
            value={tab}
            onChange={(e) => {
              T(e.target.value);
              P(1);
            }}
          >
            <option value="balances">Số dư tồn</option>
            <option value="movements">Lịch sử biến động</option>
          </select>
        </label>
      </div>
      {tab === "movements" && (
        <div className="admin-toolbar">
          <FormField
            label="Biến động từ ngày (Hà Nội)"
            type="date"
            value={from}
            onChange={(e) => {
              F(e.target.value);
              P(1);
            }}
          />
          <FormField
            label="Biến động đến hết ngày (Hà Nội)"
            type="date"
            value={to}
            onChange={(e) => {
              TO(e.target.value);
              P(1);
            }}
          />
        </div>
      )}
      <AdminState result={r}>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>SKU / kho</th>
                {tab === "balances" ? (
                  <>
                    <th>Thực tế</th>
                    <th>Đã giữ</th>
                    <th>Khả dụng</th>
                  </>
                ) : (
                  <>
                    <th>Thay đổi thực tế</th>
                    <th>Thay đổi giữ</th>
                    <th>Lý do / thời điểm</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {r.data?.data.map((b) => (
                <tr key={b.id}>
                  <td>
                    {tab === "balances" ? b.sku.code : b.balance.sku.code}
                    <small>
                      {tab === "balances"
                        ? b.warehouse.name
                        : b.balance.warehouse.name}
                    </small>
                  </td>
                  {tab === "balances" ? (
                    <>
                      <td>{b.onHand}</td>
                      <td>{b.reserved}</td>
                      <td>{b.available}</td>
                    </>
                  ) : (
                    <>
                      <td>{b.quantityDelta}</td>
                      <td>{b.reservedDelta}</td>
                      <td>
                        {b.reason}
                        <small>
                          {new Date(b.createdAt).toLocaleString("vi-VN")}
                        </small>
                      </td>
                    </>
                  )}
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
