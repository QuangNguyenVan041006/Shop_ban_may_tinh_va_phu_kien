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
import { caseLabels, caseKinds } from "../../components/orders/AfterSales.jsx";
import { money } from "../../utils/money.js";
export function AdminAfterSalesPage() {
  const [params, setParams] = useSearchParams();
  const rawPage = Number(params.get("page"));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1,
    status = Object.hasOwn(caseLabels, params.get("status"))
      ? params.get("status")
      : "";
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
  const P = (value) => filter("page", value),
    T = (value) => filter("status", value);
  const { id } = useParams(),
    user = useAdmin(),
    [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false),
    retry = useRef(null),
    r = useAsyncResource(
      (signal) =>
        request(
          id
            ? "/admin/service-cases/" + id
            : "/admin/service-cases?page=" +
                page +
                "&pageSize=20" +
                (status ? "&status=" + status : ""),
          { signal },
        ),
      id || page + ":" + status,
    );
  async function act(e) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      c = r.data.data,
      action = f.get("action"),
      body = { expectedVersion: c.version, action, reason: f.get("reason") };
    for (const k of ["reference", "resolution"])
      if (f.get(k)) body[k] = f.get(k);
    if (f.get("amount")) body.amount = Number(f.get("amount"));
    if (["receive", "inspect"].includes(action)) {
      body.receipts = c.order.reservations
        .map((a) => ({
          balanceId: a.balanceId,
          quantity: Number(f.get("qty:" + a.balanceId) || 0),
          ...(action === "inspect"
            ? { disposition: f.get("disposition:" + a.balanceId) }
            : {}),
        }))
        .filter((a) => a.quantity > 0);
    }
    if (!window.confirm("Xác nhận thao tác hậu mãi và chứng từ đã nhập?"))
      return;
    const sig = JSON.stringify(body);
    if (retry.current?.sig !== sig)
      retry.current = { sig, key: crypto.randomUUID() };
    B(true);
    E("");
    S("");
    try {
      await adminMutation(
        "/admin/service-cases/" + id + "/actions",
        body,
        "POST",
        retry.current.key,
      );
      retry.current = null;
      S("Đã cập nhật hồ sơ.");
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function refund(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      c = r.data.data;
    B(true);
    E("");
    S("");
    try {
      const o = (await request("/admin/orders/" + c.orderId)).data,
        body = {
          expectedVersion: o.version,
          kind: "refund",
          serviceCaseId: id,
          amount: Number(c.refundAmount),
          reference: f.get("reference"),
          reason: f.get("reason"),
          occurredAt: new Date().toISOString(),
        };
      if (!retry.current) retry.current = { key: crypto.randomUUID(), body };
      await adminMutation(
        "/admin/orders/" + c.orderId + "/cash-events",
        retry.current.body,
        "POST",
        retry.current.key,
      );
      retry.current = null;
      S("Đã ghi chứng từ hoàn tiền.");
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const c = id ? r.data?.data : null;
  const actions = c
    ? [
        ...(can(user, "support.write")
          ? {
              requested: ["approve", "reject"],
              inspected: ["repair", "resolve"],
              repairing: ["repair", "resolve"],
              resolved: ["close"],
              refunded: ["close"],
            }[c.status] || []
          : []),
        ...(can(user, "inventory.adjust")
          ? { approved: ["receive"], received: ["inspect"] }[c.status] || []
          : []),
        ...(can(user, "returns.approve") &&
        c.status === "resolved" &&
        c.resolution === "refund"
          ? ["approve_refund"]
          : []),
      ]
    : [];
  const actionNames = {
    approve: "Duyệt tiếp nhận",
    reject: "Từ chối tiếp nhận",
    receive: "Nhận hàng vào khu chờ kiểm tra",
    inspect: "Xác nhận kiểm tra và phân loại",
    repair: "Ghi lịch sử sửa chữa",
    resolve: "Chốt kết quả xử lý",
    approve_refund: "Duyệt số tiền hoàn",
    close: "Bàn giao và đóng hồ sơ",
  };
  return (
    <section className="panel admin-panel">
      <h2>Đổi trả và bảo hành</h2>
      <AdminFeedback error={error} success={success} />
      {!id && (
        <label>
          Lọc hồ sơ
          <select
            aria-label="Lọc hồ sơ"
            value={status}
            onChange={(e) => {
              T(e.target.value);
            }}
          >
            <option value="">Tất cả</option>
            {Object.entries(caseLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
      <AdminState result={r}>
        {c ? (
          <>
            <h3>
              {caseKinds[c.kind]} · {c.order.number}
            </h3>
            <p>
              {caseLabels[c.status]} · {c.reason}
            </p>
            <p>Mã hồ sơ: {c.id}</p>
            {c.evidence.map((x, i) => (
              <p key={i}>Bằng chứng: {x}</p>
            ))}
            {c.items.map((i) => (
              <p key={i.orderItemId}>
                {
                  c.order.items.find((l) => l.id === i.orderItemId)
                    ?.nameSnapshot
                }{" "}
                × {i.quantity}
                {i.serial ? " · " + i.serial : ""}
              </p>
            ))}
            {c.receipts.map((a) => (
              <p key={a.id}>
                Phân bổ {a.balanceId} · {a.quantity} ·{" "}
                {
                  {
                    inspection: "Chờ kiểm tra",
                    saleable: "Đã nhập kho bán được",
                    damaged: "Hàng hỏng, không bán",
                    customer: "Hàng của khách",
                  }[a.disposition]
                }
              </p>
            ))}
            {actions.length > 0 && (
              <form
                className="admin-form"
                key={c.id + ":" + c.version}
                onSubmit={act}
              >
                <label>
                  Thao tác hậu mãi
                  <select name="action" aria-label="Thao tác hậu mãi">
                    {actions.map((a) => (
                      <option value={a} key={a}>
                        {actionNames[a]}
                      </option>
                    ))}
                  </select>
                </label>
                {["approved", "received"].includes(c.status) && (
                  <fieldset>
                    <legend>
                      Hàng thực nhận / kiểm tra theo phân bổ xuất kho
                    </legend>
                    <p>
                      Chỉ nhập đúng các linh kiện trên phiếu; hàng bảo hành chọn
                      “Hàng của khách”.
                    </p>
                    {c.order.reservations.map((a) => (
                      <div key={a.balanceId}>
                        <FormField
                          name={"qty:" + a.balanceId}
                          label={
                            "Số lượng · " +
                            a.balance.skuId +
                            " · " +
                            a.balanceId
                          }
                          type="number"
                          min="0"
                          max={a.quantity}
                          defaultValue={
                            c.receipts.find((x) => x.balanceId === a.balanceId)
                              ?.quantity || 0
                          }
                        />
                        {c.status === "received" && (
                          <label>
                            Kết quả kiểm tra
                            <select
                              name={"disposition:" + a.balanceId}
                              aria-label={"Kết quả kiểm tra " + a.balanceId}
                            >
                              <option value="customer">Hàng của khách</option>
                              <option value="saleable">
                                Đủ điều kiện nhập bán
                              </option>
                              <option value="damaged">
                                Hỏng, cách ly khỏi tồn bán
                              </option>
                            </select>
                          </label>
                        )}
                      </div>
                    ))}
                  </fieldset>
                )}
                {["inspected", "repairing"].includes(c.status) && (
                  <label>
                    Kết quả xử lý
                    <select name="resolution" aria-label="Kết quả xử lý">
                      <option value="">Chọn khi chốt kết quả</option>
                      <option value="repaired">Đã sửa chữa</option>
                      <option value="replaced">
                        Đổi cùng SKU (xuất tồn thay thế)
                      </option>
                      <option value="refund">Đề nghị hoàn tiền</option>
                      <option value="restocked">Đã nhập lại kho</option>
                      <option value="returned_to_customer">
                        Trả lại khách
                      </option>
                      <option value="rejected">Không đủ điều kiện</option>
                    </select>
                  </label>
                )}
                {can(user, "returns.approve") &&
                  c.status === "resolved" &&
                  c.resolution === "refund" && (
                    <FormField
                      name="amount"
                      label="Số tiền duyệt hoàn (VND)"
                      type="number"
                      min="1"
                      required
                    />
                  )}
                <FormField
                  name="reference"
                  label="Mã phiếu / chứng từ / bàn giao"
                  maxLength={150}
                />
                <FormField
                  name="reason"
                  label="Nội dung và căn cứ xử lý"
                  required
                  maxLength={1000}
                />
                <Button type="submit" busy={busy}>
                  Cập nhật hồ sơ hậu mãi
                </Button>
              </form>
            )}
            {c.status === "refund_approved" &&
              c.order.paymentMethod !== "bank_qr" &&
              can(user, "payments.reconcile") && (
                <form className="admin-form" onSubmit={refund}>
                  <h3>Ghi chứng từ hoàn {money(c.refundAmount)}</h3>
                  <p>
                    Chỉ ghi sau khi đã chuyển tiền và kiểm tra chứng từ thực tế.
                  </p>
                  <FormField
                    name="reference"
                    label="Mã chứng từ hoàn tiền thực tế"
                    required
                    minLength={3}
                    maxLength={150}
                  />
                  <FormField
                    name="reason"
                    label="Căn cứ đối chiếu tiền hoàn"
                    required
                    maxLength={300}
                  />
                  <Button type="submit" busy={busy}>
                    Xác nhận đã hoàn tiền
                  </Button>
                </form>
              )}
            {c.status === "refund_approved" &&
              c.order.payment?.id &&
              can(user, "payments.reconcile") && (
                <ButtonLink
                  variant="outline"
                  to={
                    "/admin/payments/" + c.order.payment.id + "?caseId=" + c.id
                  }
                >
                  Lập phiếu hoàn chuyển khoản theo hồ sơ
                </ButtonLink>
              )}
            <h3>Lịch sử xử lý</h3>
            {c.history.map((h) => (
              <p key={h.id}>
                {new Date(h.createdAt).toLocaleString("vi-VN")} ·{" "}
                {caseLabels[h.status]} · {h.note}
              </p>
            ))}
            <ButtonLink to={"/admin/orders/" + c.orderId} variant="outline">
              Đơn hàng liên quan
            </ButtonLink>
            <ButtonLink to="/admin/after-sales" variant="outline">
              Danh sách hậu mãi
            </ButtonLink>
          </>
        ) : (
          r.data && (
            <>
              <div className="admin-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Đơn</th>
                      <th>Loại</th>
                      <th>Trạng thái</th>
                      <th>Tiếp nhận</th>
                      <th>Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.data.data.map((c) => (
                      <tr key={c.id}>
                        <td>{c.order.number}</td>
                        <td>{caseKinds[c.kind]}</td>
                        <td>{caseLabels[c.status]}</td>
                        <td>{new Date(c.createdAt).toLocaleString("vi-VN")}</td>
                        <td>
                          <ButtonLink
                            to={"/admin/after-sales/" + c.id}
                            variant="outline"
                          >
                            Xử lý hồ sơ
                          </ButtonLink>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!r.data.data.length && <p>Không có hồ sơ.</p>}
              <Pager meta={r.data.meta} page={page} onChange={P} />
            </>
          )
        )}
      </AdminState>
    </section>
  );
}
