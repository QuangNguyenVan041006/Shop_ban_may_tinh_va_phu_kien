import React, { useState, useRef } from "react";
import { request, adminMutation } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { FormField } from "../../components/common/FormField.jsx";
import { Button, ButtonLink } from "../../components/common/Button.jsx";
import {
  AdminState,
  AdminFeedback,
  Pager,
  useAdmin,
  can,
} from "../../components/admin/AdminCommon.jsx";
import { money } from "../../utils/money.js";
export const bankStates = {
  pending: "Chờ xử lý",
  accepted: "Đã ghi thu cho đơn",
  late: "Tiền về muộn",
  unmatched: "Chưa tìm được đơn",
  amount_mismatch: "Sai số tiền",
  wrong_account: "Sai tài khoản / ngân hàng",
  invalid_date: "Sai thời điểm",
  duplicate: "Đã nhận qua nguồn khác",
  duplicate_credit: "Chuyển thêm cho đơn đã thu đủ",
  debit: "Tiền ra chưa đối chiếu",
  refund_recorded: "Đã ghi chứng từ hoàn đơn",
  exception_refunded: "Đã hoàn khoản chuyển ngoại lệ",
  exception_refund: "Tiền ra hoàn khoản ngoại lệ",
};
export function AdminBankTransfersPage() {
  const [page, P] = useState(1),
    [status, T] = useState(""),
    [selected, C] = useState(null),
    [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false),
    retry = useRef(null),
    user = useAdmin(),
    r = useAsyncResource(
      (signal) =>
        request(
          "/admin/bank-transfers?page=" +
            page +
            "&pageSize=20" +
            (status ? "&status=" + status : ""),
          { signal },
        ),
      page + ":" + status,
    );
  async function run(path, body, keyed = true) {
    const sig = path + JSON.stringify(body);
    if (retry.current?.sig !== sig)
      retry.current = { sig, key: crypto.randomUUID() };
    B(true);
    E("");
    S("");
    try {
      await adminMutation(
        path,
        body,
        "POST",
        keyed ? retry.current.key : undefined,
      );
      retry.current = null;
      S("Đã đối soát giao dịch ngân hàng.");
      C(null);
      r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>Giao dịch ngân hàng SePay</h2>
      <p>
        Chỉ lưu dữ liệu từ webhook đã xác thực hoặc API SePay. Giao dịch
        thiếu/thừa hoặc trùng không tự ghi nhận thanh toán cho đơn.
      </p>
      <AdminFeedback error={error} success={success} />
      <ButtonLink variant="outline" to="/admin/payments">
        Thanh toán theo đơn
      </ButtonLink>
      <form
        className="admin-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            "/admin/bank-transfers/import",
            { providerId: new FormData(e.currentTarget).get("providerId") },
            false,
          );
        }}
      >
        <FormField
          name="providerId"
          label="ID giao dịch trên SePay (UUID)"
          required
        />
        <Button type="submit" busy={busy}>
          Lấy giao dịch từ API SePay
        </Button>
      </form>
      <label>
        Lọc giao dịch ngân hàng
        <select
          aria-label="Lọc giao dịch ngân hàng"
          value={status}
          onChange={(e) => {
            T(e.target.value);
            P(1);
          }}
        >
          <option value="">Tất cả</option>
          {Object.entries(bankStates).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <BankAction
          key={selected.id}
          row={selected}
          canRefund={can(user, "returns.approve")}
          busy={busy}
          onClose={() => C(null)}
          onSubmit={(body) =>
            run("/admin/bank-transfers/" + selected.id + "/actions", body)
          }
        />
      )}
      <AdminState result={r}>
        {r.data && (
          <>
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Mã ngân hàng</th>
                    <th>Nội dung</th>
                    <th>Số tiền</th>
                    <th>Trạng thái</th>
                    <th>Xử lý</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.data.map((t) => (
                    <tr key={t.id}>
                      <td>
                        {new Date(t.transactionDate).toLocaleString("vi-VN")}
                      </td>
                      <td>
                        {t.referenceCode || t.providerId}
                        <br />
                        {t.bankCode} · {t.accountNumber}
                      </td>
                      <td>{t.content}</td>
                      <td>
                        {t.direction === "in" ? "+" : "−"}
                        {money(t.amount)}
                      </td>
                      <td>
                        {bankStates[t.status]}
                        {t.error && <p>{t.error}</p>}
                      </td>
                      <td>
                        {t.paymentId && (
                          <ButtonLink
                            variant="outline"
                            to={"/admin/payments/" + t.paymentId}
                          >
                            Đơn liên quan
                          </ButtonLink>
                        )}
                        {[
                          "unmatched",
                          "amount_mismatch",
                          "duplicate_credit",
                        ].includes(t.status) && (
                          <Button variant="outline" onClick={() => C(t)}>
                            Đối soát khoản chuyển
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!r.data.data.length && <p>Chưa có giao dịch ngân hàng.</p>}
            <Pager meta={r.data.meta} page={page} onChange={P} />
          </>
        )}
      </AdminState>
    </section>
  );
}
function BankAction({ row, canRefund, busy, onSubmit, onClose }) {
  const [action, A] = useState(
      row.status === "unmatched" ? "match" : "refund_exception",
    ),
    [q, Q] = useState(""),
    payments = useAsyncResource(
      (signal) =>
        request("/admin/payments?pageSize=100&q=" + encodeURIComponent(q), {
          signal,
        }),
      q,
    ),
    debits = useAsyncResource(
      (signal) =>
        request("/admin/bank-transfers?direction=out&pageSize=100", { signal }),
      "bank-debit-options",
    );
  return (
    <form
      className="admin-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          !window.confirm(
            "Xác nhận đã kiểm tra chứng từ và xử lý khoản tiền này?",
          )
        )
          return;
        const f = new FormData(e.currentTarget);
        onSubmit({
          expectedVersion: row.version,
          action,
          evidence: f.get("evidence"),
          reason: f.get("reason"),
          ...(action === "match"
            ? { paymentId: f.get("paymentId") }
            : { debitId: f.get("debitId") }),
        });
      }}
    >
      <h3>Đối soát {row.referenceCode || row.providerId}</h3>
      <p>
        {money(row.amount)} · {row.content}
      </p>
      <label>
        Cách xử lý khoản chuyển
        <select
          aria-label="Cách xử lý khoản chuyển"
          value={action}
          onChange={(e) => A(e.target.value)}
        >
          {row.status === "unmatched" && (
            <option value="match">Gắn đúng đơn sau xác minh</option>
          )}
          {canRefund && (
            <option value="refund_exception">
              Xác nhận đã hoàn khoản chuyển sai/thừa
            </option>
          )}
        </select>
      </label>
      {action === "match" ? (
        <>
          <FormField
            label="Tìm đơn cần gắn giao dịch"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <label>
            Đơn cần đối soát
            <select name="paymentId" aria-label="Đơn cần đối soát" required>
              <option value="">Chọn đúng đơn</option>
              {payments.data?.data
                .filter((p) => Number(p.amount) === Number(row.amount))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.order.number} · {p.reference} · {money(p.amount)}
                  </option>
                ))}
            </select>
          </label>
        </>
      ) : (
        <label>
          Giao dịch tiền ra đã hoàn khoản ngoại lệ
          <select
            name="debitId"
            aria-label="Giao dịch tiền ra đã hoàn khoản ngoại lệ"
            required
          >
            <option value="">Chọn chứng từ ngân hàng</option>
            {debits.data?.data
              .filter(
                (t) =>
                  t.status === "debit" &&
                  t.accountNumber === row.accountNumber &&
                  Number(t.amount) === Number(row.amount),
              )
              .map((t) => (
                <option value={t.id} key={t.id}>
                  {t.referenceCode || t.providerId} · {money(t.amount)}
                </option>
              ))}
          </select>
        </label>
      )}
      <FormField
        name="evidence"
        label="Chứng từ xác minh khoản chuyển"
        required
        minLength={3}
        maxLength={150}
      />
      <FormField
        name="reason"
        label="Lý do xử lý khoản chuyển"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy}>
        Xác nhận đối soát khoản chuyển
      </Button>
      <Button variant="outline" onClick={onClose}>
        Đóng đối soát
      </Button>
    </form>
  );
}
