import React, { useState, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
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
import { OrderSummary } from "../../components/orders/OrderSummary.jsx";
import { orderStatus } from "../OrdersPage.jsx";
import { money } from "../../utils/money.js";
const cashStatus = {
  pending: "Chưa thu",
  paid: "Đã thu",
  cancelled: "Đã hủy",
  partially_refunded: "Đã hoàn một phần",
  refunded: "Đã hoàn đủ",
};
export function AdminOrdersPage() {
  const user = useAdmin();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "",
    status = Object.hasOwn(orderStatus, params.get("status"))
      ? params.get("status")
      : "";
  const rawPage = Number(params.get("page")),
    page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  function filter(name, value) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, String(value));
        else next.delete(name);
        if (name !== "page") next.delete("page");
        return next;
      },
      { replace: true },
    );
  }
  const r = useAsyncResource(
    (signal) =>
      request(
        "/admin/orders?page=" +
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
      <h2>Đơn hàng</h2>
      <div className="admin-toolbar">
        <FormField
          label="Tìm mã đơn"
          value={q}
          onChange={(e) => {
            filter("q", e.target.value);
          }}
        />
        <label>
          Lọc trạng thái đơn
          <select
            aria-label="Lọc trạng thái đơn"
            value={status}
            onChange={(e) => {
              filter("status", e.target.value);
            }}
          >
            <option value="">Tất cả</option>
            {Object.entries(orderStatus).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <AdminState result={r}>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Đơn hàng</th>
                <th>Trạng thái</th>
                <th>COD</th>
                <th>Giá trị</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {r.data?.data.map((o) => (
                <tr key={o.id}>
                  <td>
                    {o.number}
                    <small>
                      {new Date(o.createdAt).toLocaleString("vi-VN")}
                    </small>
                  </td>
                  <td>{orderStatus[o.status]}</td>
                  <td>{cashStatus[o.paymentStatus] || o.paymentStatus}</td>
                  <td>{money(o.grandTotal)}</td>
                  <td>
                    <ButtonLink variant="outline" to={"/admin/orders/" + o.id}>
                      {can(user, "orders.transition")
                        ? "Xử lý đơn"
                        : "Xem chi tiết"}
                    </ButtonLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager
          meta={r.data?.meta}
          page={page}
          onChange={(value) => filter("page", value)}
        />
      </AdminState>
    </section>
  );
}
function TransitionForm({ order, onSaved }) {
  const user = useAdmin(),
    choices = [
      ...(order.status === "pending" && can(user, "orders.transition")
        ? ["confirmed"]
        : []),
      ...(order.status === "confirmed" && can(user, "inventory.adjust")
        ? ["packing"]
        : []),
      ...(order.status === "packing" && can(user, "inventory.adjust")
        ? ["shipping"]
        : []),
      ...(order.status === "shipping" && can(user, "orders.transition")
        ? ["completed"]
        : []),
      ...(["pending", "confirmed", "packing"].includes(order.status) &&
      can(user, "orders.transition") &&
      (order.status !== "packing" || can(user, "inventory.adjust"))
        ? ["cancelled"]
        : []),
    ],
    [target, T] = useState(choices[0] || ""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    key = useRef(null);
  if (!choices.length) return null;
  async function submit(e) {
    e.preventDefault();
    if (
      !window.confirm("Xác nhận chuyển đơn sang " + orderStatus[target] + "?")
    )
      return;
    const f = new FormData(e.currentTarget),
      body = {
        expectedVersion: order.version,
        status: target,
        reason: f.get("reason"),
        ...(f.get("reference") ? { reference: f.get("reference") } : {}),
      },
      signature = JSON.stringify(body);
    if (key.current?.body !== signature)
      key.current = { body: signature, id: crypto.randomUUID() };
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/orders/" + order.id + "/transitions",
        body,
        "POST",
        key.current.id,
      );
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <form
      className="admin-form"
      aria-label="Chuyển trạng thái đơn"
      onSubmit={submit}
    >
      <h3>Xử lý đơn</h3>
      <AdminFeedback error={error} />
      <label>
        Trạng thái tiếp theo
        <select
          aria-label="Trạng thái tiếp theo"
          value={target}
          onChange={(e) => T(e.target.value)}
        >
          {choices.map((value) => (
            <option key={value} value={value}>
              {orderStatus[value]}
            </option>
          ))}
        </select>
      </label>
      <FormField
        label="Lý do chuyển trạng thái"
        name="reason"
        required
        minLength={3}
        maxLength={300}
      />
      {["shipping", "completed"].includes(target) && (
        <FormField
          label={
            target === "shipping"
              ? "Mã bàn giao / vận đơn"
              : "Tham chiếu xác nhận giao hàng"
          }
          name="reference"
          required
          minLength={3}
          maxLength={150}
        />
      )}
      <Button type="submit" busy={busy}>
        Lưu trạng thái đơn
      </Button>
    </form>
  );
}
function CashForm({ order, onSaved }) {
  const [kind, K] = useState(
      order.paymentStatus === "pending" ? "cod_collection" : "refund",
    ),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    key = useRef(null);
  const now = new Date(),
    localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 19);
  async function submit(e) {
    e.preventDefault();
    if (
      !window.confirm("Xác nhận chứng từ tiền đã được thực hiện và đối chiếu?")
    )
      return;
    const f = new FormData(e.currentTarget),
      body = {
        expectedVersion: order.version,
        kind,
        amount: Number(f.get("amount")),
        reference: f.get("reference"),
        reason: f.get("reason"),
        occurredAt: new Date(f.get("occurredAt")).toISOString(),
        ...(kind === "cod_collection" && f.get("shipmentId")
          ? {
              remittance: {
                shipmentId: f.get("shipmentId"),
                carrierFee: Number(f.get("carrierFee")),
                netRemitted: Number(f.get("netRemitted")),
              },
            }
          : {}),
      },
      signature = JSON.stringify(body);
    if (key.current?.body !== signature)
      key.current = { body: signature, id: crypto.randomUUID() };
    B(true);
    E("");
    try {
      await adminMutation(
        "/admin/orders/" + order.id + "/cash-events",
        body,
        "POST",
        key.current.id,
      );
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <form
      className="admin-form"
      aria-label="Ghi nhận chứng từ tiền"
      onSubmit={submit}
    >
      <h3>Ghi nhận thu / hoàn COD</h3>
      <p>
        Chỉ ghi chứng từ đã thực hiện và đối chiếu. Thao tác này không chuyển
        tiền hoặc gọi nhà cung cấp.
      </p>
      <AdminFeedback error={error} />
      <label>
        Loại chứng từ
        <select
          aria-label="Loại chứng từ"
          value={kind}
          onChange={(e) => K(e.target.value)}
        >
          {order.paymentStatus === "pending" && (
            <option value="cod_collection">Đã thu COD</option>
          )}
          <option value="refund">Đã hoàn tiền</option>
        </select>
      </label>
      <FormField
        label="Số tiền chứng từ (VND)"
        name="amount"
        type="number"
        min={1}
        max={1000000000}
        step={1}
        defaultValue={
          order.paymentStatus === "pending" ? order.grandTotal : undefined
        }
        required
      />
      <FormField
        label="Mã chứng từ / đối soát"
        name="reference"
        required
        minLength={3}
        maxLength={150}
      />
      {kind === "cod_collection" &&
        order.shipments?.some((s) => s.status === "delivered") && (
          <fieldset>
            <legend>Đối chiếu COD Viettel Post (nếu đã có bảng kê)</legend>
            <label>
              Vận đơn đối soát
              <select name="shipmentId" aria-label="Vận đơn đối soát">
                <option value="">Chưa ghi nhận bảng kê hãng</option>
                {order.shipments
                  .filter((s) => s.status === "delivered")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.trackingNumber}
                    </option>
                  ))}
              </select>
            </label>
            <FormField
              name="carrierFee"
              label="Phí hãng khấu trừ (VND)"
              type="number"
              min="0"
              max="1000000000"
            />
            <FormField
              name="netRemitted"
              label="Tiền hãng thực chuyển (VND)"
              type="number"
              min="0"
              max="1000000000"
            />
            <p>
              Tiền thực chuyển + phí khấu trừ phải bằng số COD đã thu. Chứng từ
              thu COD lưu số gộp; số thực chuyển được lưu riêng.
            </p>
          </fieldset>
        )}
      <FormField
        label="Lý do chứng từ"
        name="reason"
        required
        minLength={3}
        maxLength={300}
      />
      <FormField
        label="Thời điểm chứng từ"
        name="occurredAt"
        type="datetime-local"
        step={1}
        defaultValue={localTime}
        required
      />
      <label className="admin-check">
        <input type="checkbox" required /> Tôi đã kiểm tra chứng từ thu hoặc
        hoàn thực tế
      </label>
      <Button type="submit" busy={busy}>
        Ghi chứng từ tiền
      </Button>
    </form>
  );
}
export function AdminOrderDetail() {
  const { id } = useParams(),
    user = useAdmin(),
    r = useAsyncResource(
      (signal) =>
        request("/admin/orders/" + id, { signal }).then((r) => r.data),
      id,
    );
  return (
    <section className="panel admin-panel">
      <h2>Chi tiết và xử lý đơn</h2>
      <ButtonLink variant="outline" to={"/admin/orders/" + id + "/fulfillment"}>
        Vận chuyển và serial
      </ButtonLink>
      <ButtonLink variant="outline" to="/admin/orders">
        Danh sách đơn
      </ButtonLink>
      <AdminState result={r}>
        {r.data && (
          <>
            <h3>{r.data.number}</h3>
            <p>
              {orderStatus[r.data.status]} ·{" "}
              {r.data.paymentMethod === "bank_qr" ? "QR:" : "COD:"}{" "}
              {cashStatus[r.data.paymentStatus] || r.data.paymentStatus}
            </p>
            <OrderSummary
              order={{
                contact: r.data.contactSnapshot,
                address: r.data.addressSnapshot,
                totals: r.data,
              }}
            />
            {r.data.items.map((item) => (
              <div className="order-item" key={item.id}>
                <span>
                  {item.nameSnapshot} · {item.skuCodeSnapshot} × {item.quantity}
                </span>
                <strong>{money(item.lineTotal)}</strong>
              </div>
            ))}
            <p className="bigprice">{money(r.data.grandTotal)}</p>
            <TransitionForm
              key={"transition:" + r.data.version}
              order={r.data}
              onSaved={r.retry}
            />
            {can(user, "payments.reconcile") &&
              r.data.paymentMethod === "cod" &&
              r.data.status === "completed" &&
              r.data.paymentStatus !== "refunded" && (
                <CashForm
                  key={"cash:" + r.data.version}
                  order={r.data}
                  onSaved={r.retry}
                />
              )}
            {r.data.payment?.id && can(user, "payments.reconcile") && (
              <ButtonLink
                variant="outline"
                to={"/admin/payments/" + r.data.payment.id}
              >
                Đối soát / hoàn chuyển khoản
              </ButtonLink>
            )}
            <h3>Lịch sử xử lý</h3>
            {r.data.history.map((h) => (
              <p key={h.id}>
                {new Date(h.createdAt).toLocaleString("vi-VN")} ·{" "}
                {orderStatus[h.toStatus]} · {h.reason}
              </p>
            ))}
            {r.data.cashEventsVisible && (
              <>
                <h3>Chứng từ thu / hoàn tiền</h3>
                {!r.data.cashEvents.length && (
                  <p>Chưa ghi nhận chứng từ tiền.</p>
                )}
                {r.data.cashEvents.map((c) => (
                  <p key={c.id}>
                    {new Date(c.occurredAt).toLocaleString("vi-VN")} ·{" "}
                    {c.kind === "refund"
                      ? "Hoàn tiền"
                      : c.kind === "online_collection"
                        ? "Thu chuyển khoản"
                        : "Thu COD"}{" "}
                    · {money(c.amount)} · {c.reference}
                    {c.remittance && (
                      <>
                        {" "}
                        · Thực chuyển: {money(c.remittance.netRemitted)} · Phí
                        hãng: {money(c.remittance.carrierFee)}
                      </>
                    )}
                  </p>
                ))}
              </>
            )}
            <h3>Phân bổ tồn</h3>
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SKU / kho</th>
                    <th>Số lượng</th>
                    <th>Trạng thái giữ</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.reservations.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {a.balance.sku.code} / {a.balance.warehouse.name}
                      </td>
                      <td>{a.quantity}</td>
                      <td>{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </AdminState>
    </section>
  );
}
