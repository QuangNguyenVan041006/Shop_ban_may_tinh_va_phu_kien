import { request } from "../services/http.js";
import { Alert } from "../components/common/Alert.jsx";
import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { listOrders, getOrder } from "../services/account.js";
import { PageState } from "../components/common/PageState.jsx";
import { Button, ButtonLink } from "../components/common/Button.jsx";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { money } from "../utils/money.js";
export const orderStatus = {
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  packing: "Đang đóng gói",
  shipping: "Đang giao",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
  expired: "Hết hạn",
  delivery_failed: "Giao chưa thành công",
  returned: "Đã hoàn hàng",
};
export function OrdersPage() {
  const [claimMessage, setClaimMessage] = useState(""),
    [claimBusy, setClaimBusy] = useState(false);
  async function claim() {
    setClaimBusy(true);
    setClaimMessage("");
    try {
      await request("/orders/" + id + "/claim", { method: "POST" });
      setClaimMessage("Đã liên kết đơn với tài khoản.");
    } catch (e) {
      setClaimMessage(e.message);
    } finally {
      setClaimBusy(false);
    }
  }
  const { id } = useParams(),
    { setModal } = useStore();
  const result = useAsyncResource(
    (signal) => (id ? getOrder(id, signal) : listOrders(signal)),
    id || "orders",
  );
  useEffect(() => {
    window.addEventListener("pcshop:auth-changed", result.retry);
    return () =>
      window.removeEventListener("pcshop:auth-changed", result.retry);
  }, [result.retry]);
  return (
    <>
      <Breadcrumb text={id ? "Chi tiết đơn hàng" : "Đơn hàng của tôi"} />
      <h1 className="heading">
        {id ? "Chi tiết đơn hàng" : "Đơn hàng của tôi"}
      </h1>
      {result.loading ? (
        <PageState kind="loading" />
      ) : result.error?.status === 401 ? (
        <PageState title="Đăng nhập để xem đơn hàng">
          <Button onClick={() => setModal("Đăng nhập")}>Đăng nhập</Button>
          <ButtonLink variant="outline" to="/track-order">
            Tra cứu đơn mua không đăng nhập
          </ButtonLink>
        </PageState>
      ) : result.error ? (
        <PageState
          kind="error"
          title="Không tải được đơn hàng"
          onRetry={result.retry}
        >
          {result.error.message}
        </PageState>
      ) : id ? (
        <section className="panel order-detail">
          <h2>Đơn {result.data.number}</h2>
          {result.data.canLink && (
            <Button variant="outline" busy={claimBusy} onClick={claim}>
              Liên kết đơn với tài khoản
            </Button>
          )}
          <Alert kind="info">{claimMessage}</Alert>
          <p>{orderStatus[result.data.status] || result.data.status}</p>
          {result.data.items?.map((item) => (
            <div className="order-item" key={item.id}>
              <span>
                {item.name || item.nameSnapshot} × {item.quantity}
              </span>
              <b>{money(item.lineTotal)}</b>
            </div>
          ))}
          <p className="bigprice">
            {money(result.data.totals?.grandTotal || 0)}
          </p>
          <ButtonLink variant="outline" to="/orders">
            Danh sách đơn hàng
          </ButtonLink>
        </section>
      ) : !result.data.data.length ? (
        <PageState title="Bạn chưa có đơn hàng">
          <ButtonLink to="/catalog">Xem sản phẩm</ButtonLink>
        </PageState>
      ) : (
        <div className="orders-list">
          {result.data.data.map((o) => (
            <article key={o.id} className="panel order-card">
              <div>
                <h2>Đơn {o.number}</h2>
                <p>{orderStatus[o.status] || o.status}</p>
              </div>
              <strong>{money(o.totals?.grandTotal || 0)}</strong>
              <ButtonLink variant="outline" to={"/orders/" + o.id}>
                Xem chi tiết
              </ButtonLink>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
