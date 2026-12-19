import React, { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Landmark,
  Download,
  ArrowLeftRight,
  Wallet,
  CheckCircle2,
  TriangleAlert,
  Search,
  RefreshCw,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ArrowUp,
  ArrowDown,
  X,
} from "lucide-react";
import { request, adminMutation } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button, ButtonLink } from "../common/Button.jsx";
import { FormField } from "../common/FormField.jsx";
import { Modal } from "../common/Modal.jsx";
import { AdminState, AdminFeedback, useAdmin, can } from "./AdminCommon.jsx";
import { money } from "../../utils/money.js";

const reviewed = new Set([
  "accepted",
  "duplicate",
  "refund_recorded",
  "exception_refunded",
  "exception_refund",
]);
const formatMoney = (value) => money(value).replace(/VNĐ$/, "₫");
const dateTime = (value) => {
  const date = new Date(value),
    timeZone = "Asia/Ho_Chi_Minh";
  return (
    new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date) +
    " " +
    new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date)
  );
};

function Metric({ icon: Icon, label, value, tone = "green", percent }) {
  return (
    <article className="bank-metric">
      <span className={"bank-metric-icon " + tone}>
        <Icon size={27} />
      </span>
      <div>
        <p>{label}</p>
        <strong>{value ?? "—"}</strong>
      </div>
      {percent !== undefined && (
        <span className={"bank-percent " + tone}>{percent}%</span>
      )}
    </article>
  );
}
function SortHeading({ field, sort, onSort, children }) {
  const active = sort.startsWith(field + "_"),
    ascending = sort.endsWith("_asc"),
    Icon = active ? (ascending ? ArrowUp : ArrowDown) : ChevronsUpDown;
  return (
    <th aria-sort={active ? (ascending ? "ascending" : "descending") : "none"}>
      <button onClick={() => onSort(field)}>
        {children}
        <Icon size={14} />
      </button>
    </th>
  );
}

export function BankTransferDashboard({ ActionForm, states }) {
  const [params, setParams] = useSearchParams(),
    [selected, setSelected] = useState(null),
    [importOpen, setImportOpen] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const retry = useRef(null),
    lock = useRef(false),
    user = useAdmin();
  const rawPage = Number(params.get("page")),
    page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = [10, 20, 50, 100].includes(Number(params.get("pageSize")))
    ? Number(params.get("pageSize"))
    : 10;
  const status = params.get("status") || "",
    q = params.get("q") || "",
    from = params.get("from") || "",
    to = params.get("to") || "",
    sort = params.get("sort") || "date_desc";
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    sort,
  });
  for (const [key, value] of Object.entries({ status, q, from, to }))
    if (value) query.set(key, value);
  const key = query.toString(),
    r = useAsyncResource(
      (signal) => request("/admin/bank-transfers?" + key, { signal }),
      key,
    );
  function update(name, value) {
    setSelected(null);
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
  function sortBy(field) {
    update("sort", field + "_" + (sort === field + "_asc" ? "desc" : "asc"));
  }
  async function run(path, body, keyed = true) {
    if (lock.current) return;
    lock.current = true;
    const signature = path + JSON.stringify(body);
    if (retry.current?.signature !== signature)
      retry.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await adminMutation(
        path,
        body,
        "POST",
        keyed ? retry.current.key : undefined,
      );
      retry.current = null;
      setSuccess(
        keyed
          ? "Đã đối soát giao dịch ngân hàng."
          : "Đã lấy giao dịch từ SePay.",
      );
      setSelected(null);
      setImportOpen(false);
      r.retry();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const data = r.data?.data || [],
    summary = r.data?.meta?.summary,
    total = r.data?.meta?.total || 0,
    totalPages = r.data?.meta?.totalPages || 0;
  const percentage = (count) =>
    summary?.total
      ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(
          (count / summary.total) * 100,
        )
      : "0";
  const startPage = Math.max(1, Math.min(page - 1, totalPages - 2));
  const pages = [
    ...new Set([1, startPage, startPage + 1, startPage + 2, totalPages]),
  ]
    .filter((n) => n > 0 && n <= totalPages)
    .sort((a, b) => a - b);
  return (
    <section className="panel admin-panel bank-page">
      <div className="bank-page-header">
        <div className="bank-heading">
          <span className="bank-heading-icon">
            <Landmark size={32} />
          </span>
          <div>
            <h2>Giao dịch ngân hàng</h2>
            <p>Theo dõi và đối chiếu giao dịch SePay</p>
          </div>
        </div>
        <Button
          className="bank-import-button"
          onClick={() => {
            setError("");
            setImportOpen(true);
          }}
        >
          <Download size={21} />
          Lấy giao dịch
        </Button>
      </div>
      <div className="bank-metrics" aria-label="Thống kê giao dịch theo bộ lọc">
        <Metric
          icon={ArrowLeftRight}
          label="Tổng giao dịch"
          value={summary?.total}
        />
        <Metric
          icon={Wallet}
          label="Tổng số tiền"
          value={summary ? formatMoney(summary.totalAmount) : undefined}
          tone="orange"
        />
        <Metric
          icon={CheckCircle2}
          label="Đã đối chiếu"
          value={summary?.reconciled}
          percent={summary ? percentage(summary.reconciled) : undefined}
        />
        <Metric
          icon={TriangleAlert}
          label="Cần kiểm tra"
          value={summary?.needsReview}
          tone="amber"
          percent={summary ? percentage(summary.needsReview) : undefined}
        />
      </div>
      <AdminFeedback error={error} success={success} />
      <div
        className="bank-filters"
        role="search"
        aria-label="Bộ lọc giao dịch ngân hàng"
      >
        <label className="bank-search">
          <span className="admin-sr-only">Tìm giao dịch</span>
          <Search size={19} />
          <input
            type="search"
            aria-label="Tìm giao dịch"
            value={q}
            placeholder="Tìm mã giao dịch, mã đơn hàng"
            maxLength={200}
            onChange={(e) => update("q", e.target.value)}
          />
        </label>
        <label className="bank-status-filter">
          <span className="admin-sr-only">Lọc giao dịch ngân hàng</span>
          <select
            aria-label="Lọc giao dịch ngân hàng"
            value={status}
            onChange={(e) => update("status", e.target.value)}
          >
            <option value="">Trạng thái: Tất cả</option>
            <option value="reconciled">Đã đối chiếu</option>
            <option value="needs_review">Cần kiểm tra</option>
            {Object.entries(states).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="bank-date-filter">
          <span>Từ ngày:</span>
          <input
            type="date"
            aria-label="Từ ngày"
            value={from}
            max={to || undefined}
            onChange={(e) => update("from", e.target.value)}
          />
        </label>
        <span className="bank-date-separator">–</span>
        <label className="bank-date-filter">
          <span>Đến ngày:</span>
          <input
            type="date"
            aria-label="Đến ngày"
            value={to}
            min={from || undefined}
            onChange={(e) => update("to", e.target.value)}
          />
        </label>
        <button
          className="bank-icon-button"
          aria-label="Làm mới giao dịch"
          title="Làm mới giao dịch"
          onClick={r.retry}
        >
          <RefreshCw size={20} className={r.loading ? "is-refreshing" : ""} />
        </button>
      </div>
      {(q || status || from || to) && (
        <button
          className="bank-clear-filter"
          onClick={() => {
            setParams({}, { replace: true });
            setSelected(null);
          }}
        >
          <X size={14} />
          Xóa bộ lọc
        </button>
      )}
      {selected && (
        <section className="bank-details" aria-label="Chi tiết giao dịch">
          <div className="bank-details-heading">
            <h3>Chi tiết giao dịch {selected.providerId}</h3>
            <button
              className="bank-icon-button"
              aria-label="Đóng chi tiết giao dịch"
              onClick={() => setSelected(null)}
            >
              <X size={18} />
            </button>
          </div>
          <dl>
            <dt>Thời gian</dt>
            <dd>{dateTime(selected.transactionDate)}</dd>
            <dt>Mã tham chiếu ngân hàng</dt>
            <dd>{selected.referenceCode || "—"}</dd>
            <dt>Ngân hàng / tài khoản</dt>
            <dd>
              {selected.bankCode} · {selected.accountNumber}
            </dd>
            <dt>Nội dung</dt>
            <dd>{selected.content}</dd>
            <dt>Số tiền</dt>
            <dd>
              {selected.direction === "out" ? "−" : ""}
              {formatMoney(selected.amount)}
            </dd>
            <dt>Trạng thái</dt>
            <dd>{states[selected.status] || selected.status}</dd>
          </dl>
          {selected.error && <p role="alert">{selected.error}</p>}
          {selected.paymentId && (
            <ButtonLink
              variant="outline"
              to={"/admin/payments/" + selected.paymentId}
            >
              Đơn liên quan
            </ButtonLink>
          )}
          {["unmatched", "amount_mismatch", "duplicate_credit"].includes(
            selected.status,
          ) && (
            <ActionForm
              key={selected.id}
              row={selected}
              canRefund={can(user, "returns.approve")}
              busy={busy}
              onClose={() => setSelected(null)}
              onSubmit={(body) =>
                run("/admin/bank-transfers/" + selected.id + "/actions", body)
              }
            />
          )}
        </section>
      )}
      <AdminState result={r}>
        <div
          className={
            "admin-table-wrap bank-table-wrap" +
            (!data.length ? " is-empty" : "")
          }
        >
          <table className="bank-table">
            <caption className="admin-sr-only">
              Danh sách giao dịch ngân hàng
            </caption>
            <colgroup>
              <col style={{ width: "14%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "25%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "6%" }} />
            </colgroup>
            <thead>
              <tr>
                <SortHeading field="date" sort={sort} onSort={sortBy}>
                  Thời gian
                </SortHeading>
                <SortHeading field="reference" sort={sort} onSort={sortBy}>
                  Mã giao dịch
                </SortHeading>
                <th>Nội dung chuyển khoản</th>
                <SortHeading field="amount" sort={sort} onSort={sortBy}>
                  Số tiền
                </SortHeading>
                <SortHeading field="order" sort={sort} onSort={sortBy}>
                  Đơn hàng
                </SortHeading>
                <th>Trạng thái</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => {
                const done = reviewed.has(row.status),
                  Icon = done ? CheckCircle2 : TriangleAlert;
                return (
                  <tr key={row.id}>
                    <td>{dateTime(row.transactionDate)}</td>
                    <td className="bank-reference" title={row.providerId}>
                      {row.providerId}
                    </td>
                    <td className="bank-transfer-content" title={row.content}>
                      {row.content}
                    </td>
                    <td className="bank-amount">
                      {row.direction === "out" ? "−" : ""}
                      {formatMoney(row.amount)}
                    </td>
                    <td>
                      {row.payment?.order ? (
                        <ButtonLink
                          variant="outline"
                          className="bank-order-link"
                          to={"/admin/orders/" + row.payment.order.id}
                        >
                          #{row.payment.order.number}
                        </ButtonLink>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span
                        title={states[row.status] || row.status}
                        className={
                          "bank-status-badge " +
                          (done ? "reviewed" : "needs-review")
                        }
                      >
                        <Icon size={15} />
                        {done
                          ? "Đã đối chiếu"
                          : row.status === "pending"
                            ? "Chờ xử lý"
                            : "Cần kiểm tra"}
                      </span>
                    </td>
                    <td>
                      <button
                        className="bank-icon-button bank-detail-button"
                        aria-label={"Xem chi tiết giao dịch " + row.providerId}
                        title="Xem chi tiết"
                        onClick={() => setSelected(row)}
                      >
                        <Eye size={18} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!data.length && (
          <div className="bank-empty bank-empty-state">
            <Landmark size={36} />
            <strong>Chưa có giao dịch ngân hàng</strong>
            <p>
              {q || status || from || to
                ? "Thử đổi bộ lọc để tìm giao dịch khác."
                : "Giao dịch ngân hàng sẽ hiển thị tại đây sau khi được đồng bộ từ SePay."}
            </p>
          </div>
        )}
        <div className="bank-table-footer">
          <p>
            Hiển thị{" "}
            <strong>
              {data.length ? (page - 1) * pageSize + 1 : 0} –{" "}
              {data.length
                ? Math.min((page - 1) * pageSize + data.length, total)
                : 0}
            </strong>{" "}
            trên <strong>{total}</strong> giao dịch
          </p>
          <div className="bank-pagination-controls">
            <select
              aria-label="Số giao dịch mỗi trang"
              value={pageSize}
              onChange={(e) => update("pageSize", e.target.value)}
            >
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} / trang
                </option>
              ))}
            </select>
            <nav className="bank-pagination" aria-label="Phân trang giao dịch">
              <button
                aria-label="Trang trước"
                disabled={page <= 1}
                onClick={() => update("page", page - 1)}
              >
                <ChevronLeft size={19} />
              </button>
              {pages.map((n, i) => (
                <React.Fragment key={n}>
                  {i > 0 && n - pages[i - 1] > 1 && <span>…</span>}
                  <button
                    aria-label={"Trang " + n}
                    aria-current={n === page ? "page" : undefined}
                    onClick={() => update("page", n)}
                  >
                    {n}
                  </button>
                </React.Fragment>
              ))}
              <button
                aria-label="Trang sau"
                disabled={page >= totalPages}
                onClick={() => update("page", page + 1)}
              >
                <ChevronRight size={19} />
              </button>
            </nav>
          </div>
        </div>
      </AdminState>
      {importOpen && (
        <Modal
          title="Lấy giao dịch ngân hàng"
          onClose={() => setImportOpen(false)}
        >
          <p>
            Nhập ID giao dịch trên SePay để lấy và đối chiếu giao dịch thật.
          </p>
          <form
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
              label="ID giao dịch trên SePay (UUID)"
              name="providerId"
              required
            />
            <AdminFeedback error={error} />
            <Button type="submit" busy={busy}>
              <Download size={18} />
              Lấy giao dịch từ API SePay
            </Button>
          </form>
        </Modal>
      )}
    </section>
  );
}
