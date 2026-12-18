import React, { useState, useRef } from "react";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../common/Button.jsx";
import { FormField } from "../common/FormField.jsx";
import { Alert } from "../common/Alert.jsx";
import { money } from "../../utils/money.js";
export const shipmentLabels = {
  prepared: "Chờ đăng vận đơn",
  submitting: "Đang đăng hãng",
  unknown: "Cần đối chiếu với hãng",
  accepted: "Đã đăng vận đơn",
  cancelling: "Đang yêu cầu hủy",
  cancelled: "Đã hủy vận đơn",
  in_transit: "Đang vận chuyển",
  delivery_failed: "Giao chưa thành công",
  returning: "Đang chuyển hoàn",
  returned: "Đã hoàn về",
  delivered: "Đã giao",
  destroyed: "Hãng xác nhận tiêu hủy",
};
export const caseLabels = {
  requested: "Chờ tiếp nhận",
  approved: "Đã duyệt tiếp nhận",
  rejected: "Từ chối",
  received: "Đã nhận hàng, chờ kiểm tra",
  inspected: "Đã kiểm tra",
  repairing: "Đang sửa chữa",
  resolved: "Đã có kết quả",
  refund_approved: "Đã duyệt tiền hoàn",
  refunded: "Đã hoàn tiền",
  closed: "Đã bàn giao, đóng hồ sơ",
};
export const caseKinds = {
  return: "Đổi trả",
  warranty: "Bảo hành",
  delivery_return: "Hàng giao hoàn",
};
export function AfterSales({ order }) {
  const r = useAsyncResource(
      (signal) => request("/orders/" + order.id + "/after-sales", { signal }),
      order.id,
    ),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [message, M] = useState(""),
    retry = useRef(null);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      body = {
        kind: f.get("kind"),
        reason: f.get("reason"),
        evidence: String(f.get("evidence") || "")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        items: [
          {
            orderItemId: f.get("orderItemId"),
            quantity: Number(f.get("quantity")),
            ...(f.get("serial") ? { serial: f.get("serial") } : {}),
          },
        ],
      };
    const signature = JSON.stringify(body);
    if (retry.current?.signature !== signature)
      retry.current = { signature, key: crypto.randomUUID() };
    B(true);
    E("");
    M("");
    try {
      await request("/orders/" + order.id + "/service-cases", {
        method: "POST",
        body,
        headers: { "Idempotency-Key": retry.current.key },
      });
      retry.current = null;
      M("Đã gửi yêu cầu. Cửa hàng sẽ kiểm tra và phản hồi tại đây.");
      form.reset();
      r.retry();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="after-sales">
      <h3>Vận chuyển và hậu mãi</h3>
      {r.loading ? (
        <p role="status">Đang tải hành trình…</p>
      ) : r.error ? (
        <>
          <Alert>{r.error.message}</Alert>
          <Button variant="outline" onClick={r.retry}>
            Tải lại hậu mãi
          </Button>
        </>
      ) : (
        <>
          {r.data.data.shipments.map((s) => (
            <article className="panel formpanel" key={s.id}>
              <h4>Viettel Post · {s.trackingNumber || "Chưa có mã vận đơn"}</h4>
              <p>{shipmentLabels[s.status] || s.status}</p>
              {s.events.map((e) => (
                <p key={e.id}>
                  {new Date(e.occurredAt).toLocaleString("vi-VN")} ·{" "}
                  {shipmentLabels[e.status] || e.status}
                </p>
              ))}
            </article>
          ))}
          {r.data.data.policy && (
            <p>
              Chính sách của đơn: nhận yêu cầu đổi trả trong{" "}
              {r.data.data.policy.returnDays} ngày từ khi giao.{" "}
              {r.data.data.policy.terms}
            </p>
          )}
          {order.items
            ?.filter((i) => i.warrantyExpiresAt)
            .map((i) => (
              <p key={i.id}>
                Bảo hành {i.name || i.nameSnapshot}: {i.warrantyMonths} tháng ·
                Hết hạn{" "}
                {new Date(i.warrantyExpiresAt).toLocaleDateString("vi-VN")}
              </p>
            ))}
          {r.data.data.serials.length > 0 && (
            <>
              <h4>Serial và quyền lợi bảo hành</h4>
              {r.data.data.serials.map((s) => (
                <p key={s.id}>
                  {s.serial} · {s.warrantyMonths} tháng từ ngày giao được xác
                  nhận
                  {s.warrantyExpiresAt && (
                    <>
                      {" "}
                      · Hết hạn:{" "}
                      {new Date(s.warrantyExpiresAt).toLocaleDateString(
                        "vi-VN",
                      )}
                    </>
                  )}
                </p>
              ))}
            </>
          )}
          {r.data.data.cases.map((c) => (
            <article className="panel formpanel" key={c.id}>
              <h4>
                {caseKinds[c.kind]} · {c.id.slice(0, 8)}
              </h4>
              <p>
                {caseLabels[c.status]} · {c.reason}
              </p>
              {Number(c.refundAmount) > 0 && (
                <p>Số tiền duyệt hoàn: {money(c.refundAmount)}</p>
              )}
              {c.history.map((h) => (
                <p key={h.id}>
                  {new Date(h.createdAt).toLocaleString("vi-VN")} ·{" "}
                  {caseLabels[h.status] || h.status} · {h.note}
                </p>
              ))}
            </article>
          ))}
          {order.status === "completed" && (
            <form className="formpanel" onSubmit={submit}>
              <h4>Gửi yêu cầu đổi trả / bảo hành</h4>
              <label>
                Loại yêu cầu
                <select name="kind" aria-label="Loại yêu cầu">
                  <option value="return">Đổi trả</option>
                  <option value="warranty">Bảo hành</option>
                </select>
              </label>
              <label>
                Sản phẩm cần hỗ trợ
                <select name="orderItemId" aria-label="Sản phẩm cần hỗ trợ">
                  {order.items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name || i.nameSnapshot}
                    </option>
                  ))}
                </select>
              </label>
              <FormField
                name="quantity"
                label="Số lượng cần hỗ trợ"
                type="number"
                min="1"
                max="99"
                defaultValue="1"
                required
              />
              <FormField
                name="serial"
                label="Serial (nếu có)"
                maxLength={150}
              />
              <FormField
                name="reason"
                label="Mô tả tình trạng / lý do"
                required
                maxLength={1000}
              />
              <label>
                Bằng chứng (mỗi dòng một mô tả hoặc đường dẫn)
                <textarea
                  name="evidence"
                  aria-label="Bằng chứng"
                  rows="3"
                  maxLength="5000"
                />
              </label>
              <p>
                Nhân viên kiểm tra điều kiện theo chính sách và ngày giao; gửi
                yêu cầu chưa phải quyết định chấp nhận hoàn tiền.
              </p>
              <Alert>{error}</Alert>
              <Alert kind="success">{message}</Alert>
              <Button type="submit" busy={busy}>
                Gửi yêu cầu hỗ trợ
              </Button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
