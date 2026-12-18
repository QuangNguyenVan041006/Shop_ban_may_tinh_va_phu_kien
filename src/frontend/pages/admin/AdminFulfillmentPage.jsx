import React, { useState, useRef } from "react";
import { useParams } from "react-router-dom";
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
import { shipmentLabels } from "../../components/orders/AfterSales.jsx";
export function AdminShipmentsPage() {
  const [status, S] = useState(""),
    [page, P] = useState(1),
    r = useAsyncResource(
      (signal) =>
        request(
          "/admin/shipments?page=" +
            page +
            "&pageSize=20" +
            (status ? "&status=" + status : ""),
          { signal },
        ),
      page + ":" + status,
    );
  return (
    <section className="panel admin-panel">
      <h2>Vận đơn và ngoại lệ giao nhận</h2>
      <label>
        Lọc vận đơn
        <select
          aria-label="Lọc vận đơn"
          value={status}
          onChange={(e) => {
            S(e.target.value);
            P(1);
          }}
        >
          <option value="">Tất cả</option>
          {Object.entries(shipmentLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <AdminState result={r}>
        {r.data && (
          <>
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Đơn</th>
                    <th>Mã hãng</th>
                    <th>Trạng thái</th>
                    <th>Cần xử lý</th>
                    <th>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.data.map((s) => (
                    <tr key={s.id}>
                      <td>{s.order.number}</td>
                      <td>{s.trackingNumber || s.reference}</td>
                      <td>{shipmentLabels[s.status]}</td>
                      <td>{s.exception || "—"}</td>
                      <td>
                        <ButtonLink
                          to={"/admin/orders/" + s.orderId + "/fulfillment"}
                          variant="outline"
                        >
                          Xử lý vận chuyển
                        </ButtonLink>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!r.data.data.length && <p>Không có vận đơn.</p>}
            <Pager meta={r.data.meta} page={page} onChange={P} />
          </>
        )}
      </AdminState>
    </section>
  );
}
export function AdminFulfillmentPage() {
  const { id } = useParams(),
    user = useAdmin(),
    r = useAsyncResource(
      (signal) => request("/admin/orders/" + id + "/fulfillment", { signal }),
      id,
    ),
    [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false),
    retry = useRef(null);
  async function run(path, body, form) {
    const sig = path + JSON.stringify(body);
    if (retry.current?.sig !== sig)
      retry.current = { sig, key: crypto.randomUUID() };
    B(true);
    E("");
    S("");
    try {
      await adminMutation(path, body, "POST", retry.current.key);
      retry.current = null;
      S("Đã ghi nhận thao tác.");
      form?.reset();
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  function prepare(e) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    run(
      "/admin/orders/" + id + "/shipments",
      {
        expectedVersion: r.data.data.version,
        mode: f.get("mode"),
        receiverProvinceId: Number(f.get("receiverProvinceId")),
        receiverWardId: Number(f.get("receiverWardId")),
        weight: Number(f.get("weight")),
        length: Number(f.get("length")),
        width: Number(f.get("width")),
        height: Number(f.get("height")),
        reason: f.get("reason"),
      },
      form,
    );
  }
  function action(e, s) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      body = {
        expectedVersion: s.version,
        action: f.get("action"),
        reason: f.get("reason"),
      };
    for (const k of ["trackingNumber", "status", "reference"])
      if (f.get(k)) body[k] = f.get(k);
    if (!window.confirm("Ghi nhận thao tác vận chuyển này?")) return;
    run("/admin/shipments/" + s.id + "/actions", body);
  }
  return (
    <section className="panel admin-panel">
      <h2>Vận chuyển Viettel Post</h2>
      <ButtonLink to={"/admin/orders/" + id} variant="outline">
        Trở lại đơn hàng
      </ButtonLink>
      <AdminFeedback error={error} success={success} />
      <AdminState result={r}>
        {r.data && (
          <>
            <p>
              Trạng thái đơn: {r.data.data.status}. Bàn giao kho thực hiện trong
              trang đơn hàng sau khi vận đơn được xác nhận.
            </p>
            {can(user, "shipping.write") &&
              r.data.data.status === "packing" && (
                <form className="admin-form" onSubmit={prepare}>
                  <h3>Tạo hồ sơ vận đơn</h3>
                  <label>
                    Đăng vận đơn
                    <select name="mode" aria-label="Đăng vận đơn">
                      <option value="manual">
                        Đã / sẽ tạo trên cổng Viettel Post
                      </option>
                      <option value="api">Gửi bằng API Viettel Post</option>
                    </select>
                  </label>
                  <p>
                    Nhập mã tỉnh và xã/phường của Viettel Post đã kiểm tra đúng
                    địa chỉ nhận.
                  </p>
                  {[
                    ["receiverProvinceId", "ID tỉnh nhận"],
                    ["receiverWardId", "ID xã/phường nhận"],
                    ["weight", "Khối lượng (gram)"],
                    ["length", "Chiều dài (cm)"],
                    ["width", "Chiều rộng (cm)"],
                    ["height", "Chiều cao (cm)"],
                  ].map(([name, label]) => (
                    <FormField
                      key={name}
                      name={name}
                      label={label}
                      type="number"
                      min="1"
                      required
                    />
                  ))}
                  <FormField
                    name="reason"
                    label="Lý do tạo vận đơn"
                    required
                    maxLength={1000}
                  />
                  <Button type="submit" busy={busy}>
                    Lưu hồ sơ vận đơn
                  </Button>
                </form>
              )}
            {r.data.data.shipments.map((s) => (
              <article className="panel formpanel" key={s.id}>
                <h3>{s.trackingNumber || s.reference}</h3>
                <p>
                  {shipmentLabels[s.status]} ·{" "}
                  {s.mode === "api" ? "Kết nối API" : "Thủ công"}
                </p>
                {s.exception && <p role="alert">{s.exception}</p>}
                {can(user, "shipping.write") && (
                  <form className="admin-form" onSubmit={(e) => action(e, s)}>
                    <label>
                      Thao tác vận đơn
                      <select name="action" aria-label="Thao tác vận đơn">
                        <option value="attach">
                          Gắn mã hãng sau đối chiếu
                        </option>
                        <option value="event">
                          Xác nhận trạng thái thủ công
                        </option>
                        {s.mode === "api" && (
                          <>
                            <option value="submit">Đăng vận đơn qua API</option>
                            <option value="cancel">
                              Gửi yêu cầu hủy qua API
                            </option>
                          </>
                        )}
                      </select>
                    </label>
                    <FormField
                      name="trackingNumber"
                      label="Mã vận đơn hãng"
                      maxLength={100}
                    />
                    <label>
                      Trạng thái xác nhận
                      <select name="status" aria-label="Trạng thái xác nhận">
                        <option value="">Chọn khi cập nhật thủ công</option>
                        {[
                          "accepted",
                          "in_transit",
                          "delivery_failed",
                          "returning",
                          "returned",
                          "delivered",
                          "cancelled",
                          "destroyed",
                        ].map((k) => (
                          <option key={k} value={k}>
                            {shipmentLabels[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <FormField
                      name="reference"
                      label="Chứng từ đối chiếu / bàn giao"
                      maxLength={150}
                    />
                    <FormField
                      name="reason"
                      label="Nội dung xử lý vận đơn"
                      required
                      maxLength={1000}
                    />
                    <Button type="submit" busy={busy}>
                      Thực hiện vận chuyển
                    </Button>
                  </form>
                )}
                {s.events.map((e) => (
                  <p key={e.id}>
                    {new Date(e.occurredAt).toLocaleString("vi-VN")} ·{" "}
                    {shipmentLabels[e.status]} ·{" "}
                    {e.applied ? "Đã áp dụng" : "Chỉ lưu để đối chiếu"} ·{" "}
                    {e.note}
                  </p>
                ))}
              </article>
            ))}
            {can(user, "inventory.adjust") && (
              <form
                className="admin-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  run(
                    "/admin/orders/" + id + "/serials",
                    {
                      expectedVersion: r.data.data.version,
                      skuId: f.get("skuId"),
                      serial: f.get("serial"),
                      warrantyMonths: Number(f.get("warrantyMonths")),
                      reason: f.get("reason"),
                    },
                    form,
                  );
                }}
              >
                <h3>Gắn serial hàng bàn giao</h3>
                <label>
                  SKU đã phân bổ
                  <select name="skuId" aria-label="SKU đã phân bổ">
                    {[
                      ...new Set(
                        r.data.data.reservations.map((x) => x.balance.skuId),
                      ),
                    ].map((s) => (
                      <option value={s} key={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <FormField
                  name="serial"
                  label="Serial thiết bị"
                  maxLength={150}
                  required
                />
                <FormField
                  name="warrantyMonths"
                  label="Bảo hành cam kết (tháng)"
                  type="number"
                  min="0"
                  max="120"
                  required
                />
                <FormField
                  name="reason"
                  label="Căn cứ ghi serial và bảo hành"
                  required
                  maxLength={1000}
                />
                <Button type="submit" busy={busy}>
                  Lưu serial
                </Button>
              </form>
            )}
            {r.data.data.serials.map((s) => (
              <p key={s.id}>
                {s.serial} · {s.warrantyMonths} tháng
              </p>
            ))}
            {r.data.data.status === "returned" &&
              can(user, "support.write") && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    run("/admin/orders/" + id + "/delivery-return", {
                      expectedVersion: r.data.data.version,
                      reason: f.get("reason"),
                    });
                  }}
                >
                  <h3>Lập phiếu nhận hàng giao hoàn</h3>
                  <FormField
                    name="reason"
                    label="Lý do nhận hàng giao hoàn"
                    required
                  />
                  <Button type="submit" busy={busy}>
                    Mở phiếu hàng hoàn
                  </Button>
                </form>
              )}
          </>
        )}
      </AdminState>
    </section>
  );
}
