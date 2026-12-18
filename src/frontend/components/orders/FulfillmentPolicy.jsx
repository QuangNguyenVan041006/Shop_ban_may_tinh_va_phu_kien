import React from "react";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { request } from "../../services/http.js";
import { Button } from "../common/Button.jsx";
export function FulfillmentPolicy() {
  const r = useAsyncResource(
    (signal) => request("/fulfillment-policy", { signal }),
    "public-fulfillment-policy",
  );
  return (
    <section>
      <h2>Giao nhận, đổi trả và bảo hành</h2>
      {r.loading ? (
        <p role="status">Đang tải chính sách…</p>
      ) : r.error ? (
        <>
          <p>
            Chính sách chưa tải được hoặc cửa hàng chưa công bố. Vui lòng liên
            hệ để xác nhận điều kiện áp dụng.
          </p>
          <Button variant="outline" onClick={r.retry}>
            Tải lại chính sách
          </Button>
        </>
      ) : (
        <>
          <p>
            Vận chuyển: {r.data.data.carrier}. Thời gian xử lý dự kiến:{" "}
            {r.data.data.handlingDays} ngày. Phí giao hiển thị trong báo giá
            trước khi đặt đơn.
          </p>
          <p>
            {r.data.data.returnDays > 0
              ? "Thời hạn gửi yêu cầu đổi trả: " +
                r.data.data.returnDays +
                " ngày kể từ giao thành công."
              : "Cửa hàng chưa mở tiếp nhận đổi trả theo thời hạn."}
          </p>
          <p style={{ whiteSpace: "pre-wrap" }}>{r.data.data.terms}</p>
          <p>
            Thời hạn bảo hành theo sản phẩm và serial của đơn. Gửi yêu cầu trong
            chi tiết đơn sau khi đăng nhập hoặc xác minh đơn khách.
          </p>
        </>
      )}
    </section>
  );
}
