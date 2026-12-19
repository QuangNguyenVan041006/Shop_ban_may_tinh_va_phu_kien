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
import { paymentStatusLabels, refundStatusLabels } from "../PaymentPage.jsx";
import { money } from "../../utils/money.js";
const states = {
  pending: "Chờ nhận chuyển khoản",
  succeeded: "Đã thu",
  cancelled: "Đã hủy",
  expired: "Hết hạn",
  failed: "Thất bại",
};
export function AdminPaymentsPage() {
  const { id } = useParams(),
    [params] = useSearchParams(),
    [page, P] = useState(1),
    [q, Q] = useState(""),
    [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false),
    retry = useRef(null),
    user = useAdmin(),
    r = useAsyncResource(
      (signal) =>
        request(
          id
            ? "/admin/payments/" + id
            : "/admin/payments?page=" +
                page +
                "&pageSize=20&q=" +
                encodeURIComponent(q),
          { signal },
        ),
      id || q + ":" + page,
    );
  async function mutate(path, body) {
    const sig = path + JSON.stringify(body);
    if (retry.current?.sig !== sig)
      retry.current = { sig, key: crypto.randomUUID() };
    B(true);
    E("");
    S("");
    try {
      await adminMutation(path, body, "POST", retry.current.key);
      retry.current = null;
      S("Đã cập nhật giao dịch.");
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const p = id ? r.data?.data : null;
  return (
    <section className="panel admin-panel">
      <h2>Thanh toán và hoàn chuyển khoản</h2>
      <AdminFeedback error={error} success={success} />
      <ButtonLink to="/admin/bank-transfers" variant="outline">
        Giao dịch ngân hàng / ngoại lệ
      </ButtonLink>
      {!id && (
        <FormField
          label="Tìm đơn hoặc mã thanh toán"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(1);
          }}
        />
      )}
      <AdminState result={r}>
        {p ? (
          <>
            <h3>
              {p.order.number} · {states[p.status]}
            </h3>
            <p>
              {p.reference} · {money(p.amount)} ·{" "}
              {paymentStatusLabels[p.order.paymentStatus]}
            </p>
            <p>
              {p.provider === "manual_qr" ? (
                "QR công ty — chỉ hiển thị ảnh, không tự xác nhận thanh toán"
              ) : (
                <>
                  {p.bankCode} · {p.accountNumber} ·{" "}
                  {p.environment === "sandbox" ? "Test mode" : "Live"}
                </>
              )}
            </p>
            {p.exception && <p role="alert">{p.exception}</p>}
            {p.provider !== "manual_qr" && (
              <Button
                busy={busy}
                onClick={() =>
                  mutate("/admin/payments/" + id + "/reconcile", {})
                }
              >
                Đối soát lại từ SePay
              </Button>
            )}
            <ButtonLink variant="outline" to={"/admin/orders/" + p.orderId}>
              Đơn liên quan
            </ButtonLink>
            {p.status === "succeeded" && (
              <form
                className="admin-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  mutate("/admin/payments/" + id + "/refunds", {
                    expectedVersion: p.version,
                    amount: Number(f.get("amount")),
                    reason: f.get("reason"),
                    ...(f.get("serviceCaseId")
                      ? { serviceCaseId: f.get("serviceCaseId") }
                      : {}),
                  });
                }}
              >
                <h3>Đề nghị hoàn tiền</h3>
                <p>
                  Đơn đã giao cần mã hồ sơ hậu mãi được duyệt. SePay xác nhận
                  giao dịch; cửa hàng chuyển tiền hoàn trong ứng dụng ngân hàng
                  rồi đối chiếu giao dịch tiền ra.
                </p>
                <FormField
                  name="serviceCaseId"
                  label="Mã hồ sơ hậu mãi (nếu có)"
                  defaultValue={params.get("caseId") || ""}
                />
                <FormField
                  name="amount"
                  label="Số tiền đề nghị hoàn (VND)"
                  type="number"
                  min="1"
                  max={p.amount}
                  required
                />
                <FormField
                  name="reason"
                  label="Lý do đề nghị hoàn"
                  required
                  minLength={3}
                  maxLength={300}
                />
                <Button type="submit" busy={busy}>
                  Lập phiếu hoàn chuyển khoản
                </Button>
              </form>
            )}
            {p.refunds.map((refund) => (
              <RefundCard
                key={refund.id + ":" + refund.version}
                row={refund}
                canApprove={can(user, "returns.approve")}
                busy={busy}
                onAction={(body) =>
                  mutate(
                    "/admin/payment-refunds/" + refund.id + "/actions",
                    body,
                  )
                }
              />
            ))}
            <h3>Lịch sử xác nhận</h3>
            {p.events.map((e) => (
              <p key={e.id}>
                {new Date(e.createdAt).toLocaleString("vi-VN")} · {e.source} ·{" "}
                {e.transactionStatus}
              </p>
            ))}
            <ButtonLink variant="outline" to="/admin/payments">
              Danh sách thanh toán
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
                      <th>Mã chuyển khoản</th>
                      <th>Số tiền</th>
                      <th>Trạng thái</th>
                      <th>Ngoại lệ</th>
                      <th>Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.data.data.map((p) => (
                      <tr key={p.id}>
                        <td>{p.order.number}</td>
                        <td>{p.reference}</td>
                        <td>{money(p.amount)}</td>
                        <td>
                          {states[p.status]} ·{" "}
                          {paymentStatusLabels[p.order.paymentStatus]}
                        </td>
                        <td>{p.exception || "—"}</td>
                        <td>
                          <ButtonLink
                            variant="outline"
                            to={"/admin/payments/" + p.id}
                          >
                            Xem thanh toán
                          </ButtonLink>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!r.data.data.length && <p>Chưa có giao dịch.</p>}
              <Pager meta={r.data.meta} page={page} onChange={P} />
            </>
          )
        )}
      </AdminState>
    </section>
  );
}
function RefundCard({ row, canApprove, busy, onAction }) {
  const actions = [
      ...(canApprove && row.status === "requested"
        ? ["approve", "reject"]
        : []),
      ...(canApprove && row.status === "approved" ? ["reject"] : []),
      ...(row.status === "approved" ? ["mark_pending", "confirm_success"] : []),
      ...(row.status === "unknown"
        ? ["confirm_success", "confirm_failed"]
        : []),
    ],
    debits = useAsyncResource(
      (signal) =>
        actions.length
          ? request("/admin/bank-transfers?direction=out&pageSize=100", {
              signal,
            })
          : Promise.resolve({ data: [] }),
      "refund-debits:" + row.id + ":" + row.version,
    );
  return (
    <article className="panel formpanel">
      <h3>
        {refundStatusLabels[row.status]} · {money(row.amount)}
      </h3>
      <p>
        Phiếu {row.reference} · {row.reason}
      </p>
      {row.evidence && <p>Chứng từ: {row.evidence}</p>}
      {actions.length > 0 && (
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              !window.confirm(
                "Xác nhận thao tác hoàn tiền và chứng từ đã đối chiếu?",
              )
            )
              return;
            const f = new FormData(e.currentTarget);
            onAction({
              expectedVersion: row.version,
              action: f.get("action"),
              reason: f.get("reason"),
              evidence: f.get("evidence"),
              ...(f.get("bankTransferId")
                ? { bankTransferId: f.get("bankTransferId") }
                : {}),
            });
          }}
        >
          <label>
            Thao tác hoàn tiền
            <select name="action" aria-label={"Thao tác hoàn tiền " + row.id}>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {
                    {
                      approve: "Duyệt hoàn",
                      reject: "Từ chối / thu hồi duyệt",
                      mark_pending: "Đã gửi tiền, chờ ngân hàng xác nhận",
                      confirm_success:
                        "Ghi nhận hoàn thành theo giao dịch tiền ra",
                      confirm_failed: "Đối chiếu chưa chuyển tiền thành công",
                    }[a]
                  }
                </option>
              ))}
            </select>
          </label>
          <label>
            Giao dịch ngân hàng tiền ra
            <select
              name="bankTransferId"
              aria-label={"Giao dịch tiền ra " + row.id}
            >
              <option value="">Chọn khi xác nhận đã hoàn</option>
              {debits.data?.data
                .filter(
                  (d) =>
                    Number(d.amount) === Number(row.amount) &&
                    d.status === "debit",
                )
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.referenceCode || d.providerId} · {money(d.amount)} ·{" "}
                    {new Date(d.transactionDate).toLocaleString("vi-VN")}
                  </option>
                ))}
            </select>
          </label>
          <p>
            Nếu chưa có giao dịch, nhập ID SePay tại mục Giao dịch ngân hàng để
            lấy dữ liệu trực tiếp từ API.
          </p>
          <FormField
            name="evidence"
            label="Tham chiếu duyệt / đối soát hoàn"
            required
            minLength={3}
            maxLength={150}
          />
          <FormField
            name="reason"
            label="Căn cứ xử lý hoàn chuyển khoản"
            required
            minLength={3}
            maxLength={300}
          />
          <Button type="submit" busy={busy}>
            Cập nhật phiếu hoàn chuyển khoản
          </Button>
        </form>
      )}
    </article>
  );
}
