import React, { useEffect } from "react";
import { Trash2 } from "lucide-react";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { Button, ButtonLink } from "../components/common/Button.jsx";
import { QuantityControl } from "../components/common/QuantityControl.jsx";
import { ProductImage } from "../components/products/ProductImage.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { useMockData } from "../config/runtime.js";
import { money } from "../utils/money.js";
export function CartPage() {
  const { items, subtotal, loading, error, busy, loadCart, qty } = useStore();
  useEffect(() => {
    const c = new AbortController();
    loadCart(c.signal);
    return () => c.abort();
  }, [loadCart]);
  return (
    <>
      <Breadcrumb text="Giỏ hàng" />
      <h1 className="heading">Giỏ hàng của bạn</h1>
      {loading ? (
        <PageState kind="loading" />
      ) : error ? (
        <PageState
          kind="error"
          title="Không tải được giỏ hàng"
          onRetry={() => loadCart()}
        >
          {error.message}
        </PageState>
      ) : !items.length ? (
        <PageState title="Giỏ hàng đang trống">
          <ButtonLink to="/catalog">Tiếp tục mua sắm</ButtonLink>
        </PageState>
      ) : (
        <section className="panel">
          <div className="cartrows">
            {items.map((p) => (
              <article className="cartrow" key={p.id}>
                <ProductImage
                  src={typeof p.image === "object" ? p.image.url : p.image}
                  alt={p.name}
                />
                <div className="cart-product-name">{p.name}</div>
                <strong>{money(p.unitPrice)}</strong>
                <QuantityControl
                  value={p.quantity}
                  onChange={(n) => qty(p.id, n)}
                  max={p.maxPurchasableQuantity ?? 99}
                  disabled={busy}
                  label={p.name}
                />
                <b>{money(p.lineTotal)}</b>
                <Button
                  variant="icon-button"
                  aria-label={"Xóa " + p.name}
                  disabled={busy}
                  onClick={() => qty(p.id, 0)}
                >
                  <Trash2 size={18} />
                </Button>
              </article>
            ))}
          </div>
          <div className="cart-summary">
            <p>
              Tạm tính: <b className="bigprice">{money(subtotal)}</b>
            </p>
            <p>
              {useMockData
                ? "Giỏ tham khảo; tồn kho chưa được xác nhận."
                : "Phí giao và tổng thanh toán được xác nhận ở bước tiếp theo."}
            </p>
            <ButtonLink to="/checkout">TIẾN HÀNH ĐẶT HÀNG</ButtonLink>
          </div>
        </section>
      )}
    </>
  );
}
