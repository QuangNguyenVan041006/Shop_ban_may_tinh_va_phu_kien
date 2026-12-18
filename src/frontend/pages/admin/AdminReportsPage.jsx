import React, { useState } from "react";
import { request } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../../components/common/Button.jsx";
import { FormField } from "../../components/common/FormField.jsx";
import {
  AdminState,
  AdminFeedback,
} from "../../components/admin/AdminCommon.jsx";
import { money } from "../../utils/money.js";
const today = () =>
  new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
export function AdminReportsPage() {
  const [from, F] = useState(
      new Date(Date.now() - 29 * 86400000 + 7 * 3600000)
        .toISOString()
        .slice(0, 10),
    ),
    [to, T] = useState(today()),
    [period, P] = useState(() => ({
      from: new Date(from + "T00:00:00+07:00").toISOString(),
      to: new Date(
        new Date(to + "T00:00:00+07:00").getTime() + 86400000,
      ).toISOString(),
    })),
    [error, E] = useState("");
  const r = useAsyncResource(
    (signal) =>
      request(
        "/admin/reports/summary?from=" +
          encodeURIComponent(period.from) +
          "&to=" +
          encodeURIComponent(period.to),
        { signal },
      ).then((r) => r.data),
    period.from + ":" + period.to,
  );
  function submit(e) {
    e.preventDefault();
    E("");
    const a = new Date(from + "T00:00:00+07:00"),
      b = new Date(new Date(to + "T00:00:00+07:00").getTime() + 86400000);
    if (b <= a || b - a > 366 * 86400000) {
      E(
        "Chọn khoảng không quá 366 ngày và ngày kết thúc không trước ngày bắt đầu.",
      );
      return;
    }
    P({ from: a.toISOString(), to: b.toISOString() });
  }
  return (
    <section className="panel admin-panel">
      <h2>Báo cáo cửa hàng</h2>
      <form className="admin-toolbar" onSubmit={submit}>
        <FormField
          label="Từ ngày (giờ Hà Nội)"
          type="date"
          value={from}
          onChange={(e) => F(e.target.value)}
          required
        />
        <FormField
          label="Đến hết ngày (giờ Hà Nội)"
          type="date"
          value={to}
          onChange={(e) => T(e.target.value)}
          required
        />
        <Button type="submit">Xem báo cáo</Button>
      </form>
      <AdminFeedback error={error} />
      <p>
        Giá trị đơn chỉ ghi nhận ở mốc giao hoàn tất; đơn hủy/hết hạn không tính
        vào nhóm này. Các khoản thu/hoàn ghi theo ngày chứng từ thực tế, có thể
        thuộc đơn hoàn tất ở kỳ khác. Giá hàng đã gồm thuế theo chính sách, số
        dưới đây chưa tách VAT.
      </p>
      <AdminState result={r}>
        {r.data && (
          <>
            <div className="admin-metrics">
              {[
                ["Đơn hoàn tất", r.data.completed.count],
                ["Tiền hàng trước giảm giá", money(r.data.completed.subtotal)],
                [
                  "Giảm giá đơn hoàn tất",
                  money(r.data.completed.discountTotal),
                ],
                [
                  "Tiền hàng sau giảm giá",
                  money(r.data.completed.merchandiseAfterDiscount),
                ],
                ["Phí giao đơn hoàn tất", money(r.data.completed.shippingFee)],
                [
                  "Phí lắp ráp đơn hoàn tất",
                  money(r.data.completed.assemblyFee),
                ],
                ["Thuế cộng thêm", money(r.data.completed.taxTotal)],
                [
                  "Tổng giá trị đơn hoàn tất",
                  money(r.data.completed.orderValue),
                ],
                ["Đã thu theo chứng từ", money(r.data.cash.collected)],
                ["Đã hoàn theo chứng từ", money(r.data.cash.refunded)],
                ["Thu trừ hoàn trong kỳ", money(r.data.cash.netCash)],
                [
                  "Hãng thực chuyển (bảng kê đã đối chiếu)",
                  money(r.data.carrierRemittances?.netRemitted || 0),
                ],
                [
                  "Phí hãng khấu trừ trên bảng kê",
                  money(r.data.carrierRemittances?.carrierFees || 0),
                ],
                ["Đơn hủy / hết hạn", r.data.cancelled.count],
                [
                  "Giá trị đơn hủy / hết hạn",
                  money(r.data.cancelled.orderValue),
                ],
                [
                  "Biến động tồn thực tế ròng",
                  r.data.inventory.onHandNetChange,
                ],
                ["Biến động tồn giữ ròng", r.data.inventory.reservedNetChange],
              ].map(([label, value]) => (
                <article key={label}>
                  <h3>{label}</h3>
                  <strong>{value}</strong>
                </article>
              ))}
            </div>
            <p>
              Thu COD là số khách trả trước phí hãng. Hai chỉ tiêu bảng kê chỉ
              gồm chứng từ có dữ liệu đối soát; không đại diện tổng số dư ngân
              hàng hoặc lợi nhuận.
            </p>
            {r.data.legacyCompletedWithoutDate > 0 && (
              <p role="status">
                Có {r.data.legacyCompletedWithoutDate} đơn hoàn tất cũ chưa có
                mốc thời gian ghi nhận, chưa gộp vào báo cáo theo kỳ.
              </p>
            )}
          </>
        )}
      </AdminState>
    </section>
  );
}
