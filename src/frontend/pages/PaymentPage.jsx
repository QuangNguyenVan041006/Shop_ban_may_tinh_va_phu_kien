import React, { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { request } from "../services/http.js";
import { Button, ButtonLink } from "../components/common/Button.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { money } from "../utils/money.js";
export const paymentStatusLabels = {
  pending: "Chờ nhận tiền",
  paid: "Đã nhận thanh toán",
  review_required: "Đã nhận tiền, chờ cửa hàng đối soát",
  cancelled: "Đã hủy thanh toán",
  partially_refunded: "Đã hoàn một phần",
  refunded: "Đã hoàn đủ",
};
export const refundStatusLabels = {
  requested: "Chờ duyệt hoàn",
  approved: "Đã duyệt, chờ chuyển tiền",
  unknown: "Chờ đối soát chuyển tiền hoàn",
  succeeded: "Đã hoàn tiền",
  rejected: "Từ chối phiếu hoàn",
  failed: "Đã xác nhận chưa hoàn",
};
export function PaymentPage() {
  const { id } = useParams(),
    [data, D] = useState(null),
    [error, E] = useState(""),
    [qr, Q] = useState(null),
    [qrError, F] = useState(""),
    [busy, B] = useState(false),
    [reload, R] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    let timer,
      stopped = false;
    async function poll() {
      try {
        const r = (
          await request("/orders/" + id + "/payment", { signal: c.signal })
        ).data;
        if (stopped) return;
        D(r);
        E("");
        if (
          r.payment?.status === "pending" &&
          r.orderStatus === "pending" &&
          r.payment?.provider !== "manual_qr"
        )
          timer = setTimeout(() => {
            if (document.hidden) timer = setTimeout(poll, 5000);
            else poll();
          }, 3000);
      } catch (err) {
        if (!stopped) E(err.message);
      }
    }
    D(null);
    Q(null);
    poll();
    return () => {
      stopped = true;
      c.abort();
      clearTimeout(timer);
    };
  }, [id, reload]);
  useEffect(() => {
    if (
      !data?.payment ||
      data.payment.status !== "pending" ||
      data.orderStatus !== "pending" ||
      qr
    )
      return;
    const c = new AbortController();
    request("/orders/" + id + "/payment-link", {
      method: "POST",
      body: {},
      signal: c.signal,
    })
      .then((r) => Q(r.data))
      .catch((err) => {
        if (!c.signal.aborted) F(err.message);
      });
    return () => c.abort();
  }, [id, data?.payment?.id, data?.payment?.status, data?.orderStatus, qr]);
  async function cancel() {
    if (
      !window.confirm(
        "Hủy đơn và ngừng sử dụng mã QR này? Nếu đã chuyển khoản, hãy chờ đối soát.",
      )
    )
      return;
    B(true);
    E("");
    try {
      const o = (await request("/orders/" + id)).data;
      await request("/orders/" + id + "/cancel", {
        method: "POST",
        body: {
          expectedVersion: o.version,
          reason: "Khách hủy đơn chờ chuyển khoản QR",
        },
      });
      R((v) => v + 1);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const p = data?.payment,
    manual = p?.provider === "manual_qr",
    expired = p && new Date(p.expiresAt) <= new Date(),
    payable =
      p?.status === "pending" && data.orderStatus === "pending" && !expired;
  return (
    <section className="panel formpanel payment-page">
      <h1 className="heading">Thanh toán chuyển khoản QR</h1>
      {!data && !error ? (
        <PageState kind="loading" />
      ) : !data ? (
        <PageState
          kind="error"
          title="Không tải được thanh toán"
          onRetry={() => R((v) => v + 1)}
        >
          {error}
          <ButtonLink variant="outline" to="/track-order">
            Xác minh đơn khách
          </ButtonLink>
        </PageState>
      ) : !p ? (
        <p>Đơn này không sử dụng thanh toán QR.</p>
      ) : (
        <>
          <h2>Đơn {data.orderNumber}</h2>
          <p role="status">
            {manual && data.paymentStatus === "pending"
              ? "Chờ cửa hàng kiểm tra thanh toán"
              : paymentStatusLabels[data.paymentStatus] || data.paymentStatus}
          </p>
          <p>
            Tổng tiền: <strong>{money(p.amount)}</strong>
          </p>
          {payable && (
            <>
              <p>
                {manual
                  ? "Đây là ảnh QR do cửa hàng cung cấp. Chuyển đúng tổng tiền và nhập nội dung của đơn bên dưới; website không tự xác nhận đã nhận tiền."
                  : "Quét QR bằng ứng dụng ngân hàng. Giữ đúng số tiền và nội dung để hệ thống tự xác nhận."}
              </p>
              {qr ? (
                <>
                  <img
                    className="payment-qr"
                    src={qr.qrImageUrl}
                    alt={"QR chuyển khoản cho đơn " + data.orderNumber}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      F(
                        manual
                          ? "Không tải được ảnh QR. Vui lòng tải lại trang hoặc liên hệ cửa hàng."
                          : "Không tải được ảnh QR. Bạn có thể dùng thông tin chuyển khoản bên dưới.",
                      )
                    }
                  />
                  <dl className="payment-bank-info">
                    {qr.accountNumber && (
                      <>
                        <dt>Ngân hàng</dt>
                        <dd>{qr.bankCode}</dd>
                        <dt>Chủ tài khoản</dt>
                        <dd>{qr.accountHolder}</dd>
                        <dt>Số tài khoản</dt>
                        <dd>{qr.accountNumber}</dd>
                      </>
                    )}
                    <dt>Nội dung chuyển khoản</dt>
                    <dd>
                      <strong>{qr.content}</strong>
                    </dd>
                  </dl>
                  {qr.environment === "sandbox" && (
                    <Alert kind="info">
                      Đang ở Test mode SePay. Không chuyển tiền thật vào tài
                      khoản thử.
                    </Alert>
                  )}
                </>
              ) : (
                <p role="status">Đang lấy ảnh QR…</p>
              )}
              <p>
                Hạn giữ hàng: {new Date(p.expiresAt).toLocaleString("vi-VN")}.
                QR ảnh có thể còn quét được sau hạn; hãy ngừng chuyển nếu đã hết
                hạn.
              </p>
              <p>
                {manual
                  ? "Ảnh QR chỉ phục vụ thanh toán. Việc mở hoặc quét QR không đồng nghĩa đơn đã được thanh toán."
                  : "Trang tự kiểm tra trạng thái từ máy chủ. Có thể cần một khoảng ngắn để ngân hàng gửi giao dịch."}
              </p>
              <Alert>{qrError}</Alert>
              <Button variant="outline" busy={busy} onClick={cancel}>
                Hủy đơn chờ thanh toán
              </Button>
            </>
          )}
          {expired && data.paymentStatus === "pending" && (
            <Alert kind="info">
              Đã hết hạn chuyển khoản. Không tiếp tục dùng QR cũ. Nếu đã chuyển
              tiền, cửa hàng sẽ đối soát và hỗ trợ hoàn tiền.
            </Alert>
          )}
          {data.paymentStatus === "review_required" && (
            <Alert kind="info">
              Tiền đã được ghi nhận nhưng đơn không tự chuyển sang giao hàng.
              Cửa hàng sẽ đối soát và xử lý hoàn tiền nếu cần.
            </Alert>
          )}
          {p.exception && <p>{p.exception}</p>}
          {p.refunds?.map((r) => (
            <p key={r.id}>
              {refundStatusLabels[r.status] || r.status} · {money(r.amount)}
            </p>
          ))}
          <Alert>{error}</Alert>
          <Button
            variant="outline"
            onClick={() => {
              F("");
              R((v) => v + 1);
            }}
          >
            Kiểm tra lại trạng thái
          </Button>
          <ButtonLink to={"/orders/" + id} variant="outline">
            Chi tiết đơn hàng
          </ButtonLink>
        </>
      )}
    </section>
  );
}
