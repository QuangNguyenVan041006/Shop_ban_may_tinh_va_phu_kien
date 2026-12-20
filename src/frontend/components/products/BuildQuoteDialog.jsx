import React, { useEffect, useRef, useState } from "react";
import { Download, AlertTriangle } from "lucide-react";
import { Modal } from "../common/Modal.jsx";
import { Button } from "../common/Button.jsx";
import { Alert } from "../common/Alert.jsx";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import {
  buildSlotNames,
  compatibilityLabels,
  quoteMoney,
  quoteTime,
  quoteChanged,
} from "../../../shared/build-quote.js";
export function BuildQuoteDialog({ selection, baseline, onClose, onRefresh }) {
  const key = JSON.stringify(selection);
  const initial = useAsyncResource(
    (signal) =>
      request("/builds/quote", {
        method: "POST",
        body: { selection },
        signal,
      }).then((r) => r.data),
    key,
  );
  const [updated, Q] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [notice, N] = useState("");
  const pending = useRef(null),
    quote = updated || initial.data;
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (quote) onRefresh();
  }, [quote, onRefresh]);
  async function download() {
    if (busy || !quote) return;
    const controller = new AbortController();
    pending.current = controller;
    B(true);
    E("");
    try {
      const { data } = await request("/builds/quote/pdf", {
        method: "POST",
        body: { selection },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      Q(data.quote);
      if (quoteChanged(quote, data.quote)) {
        N(
          "Giá, tên, tình trạng hàng hoặc kết quả tương thích đã thay đổi. Báo giá đã cập nhật; vui lòng kiểm tra rồi bấm Tải PDF lần nữa.",
        );
        return;
      }
      const bytes = Uint8Array.from(atob(data.pdfBase64), (c) =>
        c.charCodeAt(0),
      );
      const blob = new Blob([bytes], { type: "application/pdf" }),
        url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bao-gia-cau-hinh-pc.pdf";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      N("Đã tải PDF theo dữ liệu mới nhất hiển thị trong bản xem trước.");
    } catch (e) {
      if (!controller.signal.aborted)
        E(e.message + " Không tải được báo giá mới nhất. Vui lòng thử lại.");
    } finally {
      if (!controller.signal.aborted) B(false);
    }
  }
  return (
    <Modal
      title="Xem trước báo giá cấu hình PC"
      onClose={onClose}
      className="build-quote-dialog"
    >
      <div className="quote-preview-scroll">
        {initial.loading ? (
          <p role="status">Đang lấy giá và kiểm tra cấu hình mới nhất…</p>
        ) : initial.error ? (
          <div role="alert">
            <p>
              {initial.error.message} Không lấy được dữ liệu mới. Vui lòng thử
              lại.
            </p>
            <Button variant="outline" onClick={initial.retry}>
              Thử lại
            </Button>
          </div>
        ) : (
          quote && (
            <>
              {quoteChanged(baseline, initial.data) && (
                <Alert kind="info">
                  Thông tin hoặc giá linh kiện đã thay đổi so với cấu hình đang
                  xem. Bản xem trước đã dùng dữ liệu mới nhất.
                </Alert>
              )}
              <article className="quote-paper">
                <header className="quote-heading">
                  <strong>{quote.storeName}</strong>
                  <h2>{quote.title}</h2>
                  <p>
                    Thời điểm tạo: {quoteTime(quote.generatedAt)} (giờ Việt Nam)
                  </p>
                </header>
                <div className="quote-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Loại linh kiện</th>
                        <th>Sản phẩm</th>
                        <th>SL</th>
                        <th>Đơn giá</th>
                        <th>Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quote.items.map((item) => (
                        <tr key={item.slot}>
                          <td>{buildSlotNames[item.slot]}</td>
                          <td>
                            {item.name}
                            {item.availability !== "in_stock" && (
                              <small className="quote-stock-warning">
                                Hiện hết hàng/không đủ tồn.
                              </small>
                            )}
                          </td>
                          <td>{item.quantity}</td>
                          <td>{quoteMoney(item.unitPrice)}</td>
                          <td>{quoteMoney(item.lineTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="quote-total">
                  Tổng tiền cấu hình <strong>{quoteMoney(quote.total)}</strong>
                </p>
                <section className="quote-compatibility">
                  <h3>Kiểm tra tương thích</h3>
                  <p>
                    <strong>{compatibilityLabels[quote.status]}</strong>
                  </p>
                  {quote.missingSlots.length > 0 && (
                    <p>
                      <AlertTriangle size={15} aria-hidden="true" /> Chưa chọn:{" "}
                      {quote.missingSlots
                        .map((s) =>
                          s === "gpu"
                            ? "VGA (tùy chọn nếu CPU có đồ họa tích hợp)"
                            : buildSlotNames[s],
                        )
                        .join(", ")}
                      .
                    </p>
                  )}
                  <ul>
                    {quote.checks.map((check) => (
                      <li key={check.code}>
                        <strong>{compatibilityLabels[check.status]}:</strong>{" "}
                        {check.reason}
                      </li>
                    ))}
                  </ul>
                  <p>{quote.disclaimer}</p>
                </section>
                <p className="quote-note">{quote.note}</p>
              </article>
            </>
          )
        )}
        {notice && (
          <p className="quote-update" role="status">
            {notice}
          </p>
        )}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
      <div className="quote-actions">
        <span>Giá và tình trạng hàng được kiểm tra lại trước mỗi lần tải.</span>
        <Button
          disabled={!quote || initial.loading || !!initial.error}
          busy={busy}
          onClick={download}
        >
          <Download size={18} />
          Tải PDF
        </Button>
      </div>
    </Modal>
  );
}
