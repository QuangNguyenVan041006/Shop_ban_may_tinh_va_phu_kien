import React, { useState } from "react";
import { request } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { FormField } from "../../components/common/FormField.jsx";
import { Button } from "../../components/common/Button.jsx";
import { money } from "../../utils/money.js";
import { BankTransferDashboard } from "../../components/admin/BankTransferDashboard.jsx";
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
  return <BankTransferDashboard ActionForm={BankAction} states={bankStates} />;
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
