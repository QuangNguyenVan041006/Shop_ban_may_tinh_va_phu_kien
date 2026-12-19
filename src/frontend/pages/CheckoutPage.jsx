import React, { useEffect, useRef, useState } from "react";
import { useStore } from "../context/StoreContext.jsx";
import { quoteCart, placeOrder } from "../services/cart.js";
import { useMockData } from "../config/runtime.js";
import { FormField } from "../components/common/FormField.jsx";
import { Button, ButtonLink } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { money } from "../utils/money.js";
import { useNavigate } from "react-router-dom";
import { request } from "../services/http.js";
export function CheckoutPage() {
  const navigate = useNavigate();
  const [methods, M] = useState({ cod: true, bank_qr: false }),
    [methodError, ME] = useState("");
  const [payment, setPayment] = useState("cod");
  useEffect(() => {
    if (useMockData) return;
    const c = new AbortController();
    request("/payment-methods", { signal: c.signal })
      .then((r) => {
        M(r.data);
        if (r.data.cod === false && r.data.bank_qr) setPayment("bank_qr");
      })
      .catch((e) => {
        if (!c.signal.aborted)
          ME(
            "Không tải được phương thức QR. Có thể thử lại trang hoặc chọn COD.",
          );
      });
    return () => c.abort();
  }, []);
  const { items, subtotal, version, loading, error, loadCart } = useStore();
  const [errors, E] = useState({}),
    [notice, N] = useState(""),
    [busy, B] = useState(false),
    [quote, Q] = useState(null),
    [order, O] = useState(null);
  const key = useRef(null),
    lock = useRef(false),
    values = useRef(null);
  useEffect(() => {
    const c = new AbortController();
    loadCart(c.signal);
    return () => c.abort();
  }, [loadCart]);
  async function submit(e) {
    e.preventDefault();
    if (lock.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      next = {};
    if (!f.name.trim()) next.name = "Nhập họ và tên người nhận.";
    if (!/^(?:0|\+84)[0-9]{9}$/.test(f.phone.replace(/[ .-]/g, "")))
      next.phone = "Nhập số điện thoại Việt Nam hợp lệ.";
    if (!f.address.trim()) next.address = "Nhập địa chỉ nhận hàng.";
    E(next);
    N("");
    if (methods.checkoutConfigured === false) {
      N("Cửa hàng chưa hoàn tất cấu hình đặt hàng. Vui lòng thử lại sau.");
      return;
    }
    if (Object.keys(next).length) {
      requestAnimationFrame(() =>
        document.querySelector('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    if (useMockData) {
      N(
        "Chưa có kết nối xử lý đơn hàng. Đơn chưa được tạo và giỏ hàng vẫn được giữ nguyên.",
      );
      return;
    }
    lock.current = true;
    B(true);
    try {
      values.current = f;
      const data = await quoteCart({
        cartVersion: version,
        recipient: {
          name: f.name.trim(),
          phone: f.phone,
          email: f.email || undefined,
        },
        address: {
          line1: f.address.trim(),
          wardName: f.ward.trim(),
          provinceName: f.province.trim(),
          countryCode: "VN",
        },
        shippingMethod: "standard",
        paymentMethod: f.payment || "cod",
        ...(f.coupon?.trim() ? { couponCode: f.coupon.trim() } : {}),
      });
      Q(data);
      key.current = crypto.randomUUID();
    } catch (err) {
      N(err.message);
    } finally {
      B(false);
      lock.current = false;
    }
  }
  async function confirm() {
    if (lock.current || !quote) return;
    lock.current = true;
    B(true);
    N("");
    try {
      if (new Date(quote.expiresAt) <= new Date()) {
        Q(null);
        throw Error("Báo giá đã hết hạn. Vui lòng kiểm tra lại thông tin.");
      }
      const f = values.current;
      const data = await placeOrder(
        {
          quoteId: quote.id,
          paymentMethod: quote.paymentMethod || "cod",
          contact: {
            name: f.name.trim(),
            phone: f.phone,
            email: f.email || undefined,
          },
          note: f.note,
          policyVersion: quote.policyVersion,
        },
        key.current,
      );
      if (!data?.id || !data?.number)
        throw Error(
          "Chưa nhận được xác nhận đơn hợp lệ. Giữ nguyên giỏ và kiểm tra lại.",
        );
      O(data);
      await loadCart();
      if (data.paymentMethod === "bank_qr")
        navigate("/orders/" + data.id + "/payment");
    } catch (err) {
      N(err.message);
      if (err.code === "QUOTE_CHANGED" && err.details?.quote) {
        Q(err.details.quote);
        key.current = crypto.randomUUID();
      } else if (
        [
          "QUOTE_CHANGED",
          "QUOTE_EXPIRED",
          "OUT_OF_STOCK",
          "CART_VERSION_CONFLICT",
        ].includes(err.code)
      ) {
        Q(null);
        if (err.code === "CART_VERSION_CONFLICT") await loadCart();
      }
    } finally {
      B(false);
      lock.current = false;
    }
  }
  if (order)
    return (
      <PageState title={"Đã tạo đơn " + order.number}>
        <p>Đơn được máy chủ xác nhận. Bạn có thể theo dõi tiến độ xử lý.</p>
        <ButtonLink to={"/orders/" + order.id}>Xem đơn hàng</ButtonLink>
        <ButtonLink variant="outline" to="/track-order">
          Tra cứu đơn khách
        </ButtonLink>
      </PageState>
    );
  return (
    <>
      <Breadcrumb text="Đặt hàng" />
      <div className="panel formpanel">
        <h1 className="heading">Thông tin đặt hàng</h1>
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
          <PageState title="Giỏ hàng chưa có sản phẩm">
            <ButtonLink to="/catalog">Chọn sản phẩm</ButtonLink>
          </PageState>
        ) : (
          <form
            onSubmit={submit}
            onChange={() => {
              if (quote) {
                Q(null);
                key.current = null;
              }
            }}
          >
            <FormField
              name="name"
              label="Họ và tên"
              required
              autoComplete="name"
              maxLength={100}
              error={errors.name}
            />
            <FormField
              name="phone"
              label="Số điện thoại"
              required
              type="tel"
              autoComplete="tel"
              error={errors.phone}
            />
            <FormField
              name="email"
              label="Email nhận thông tin"
              required={!useMockData}
              type="email"
              autoComplete="email"
              maxLength={254}
            />
            <FormField
              name="address"
              label="Địa chỉ nhận hàng tại Hà Nội"
              required
              autoComplete="street-address"
              maxLength={300}
              error={errors.address}
            />
            {!useMockData && (
              <>
                <FormField
                  name="ward"
                  label="Phường/xã"
                  required
                  autoComplete="address-level2"
                  maxLength={100}
                />
                <FormField
                  name="province"
                  label="Tỉnh/thành phố"
                  defaultValue="Hà Nội"
                  required
                  autoComplete="address-level1"
                  maxLength={100}
                />
                <FormField name="coupon" label="Mã giảm giá" maxLength={80} />
              </>
            )}
            <FormField
              name="note"
              label="Ghi chú"
              as="textarea"
              maxLength={1000}
            />
            <fieldset>
              <legend>Phương thức thanh toán</legend>
              <label>
                <input
                  type="radio"
                  name="payment"
                  value="cod"
                  checked={payment === "cod"}
                  disabled={methods.cod === false}
                  onChange={() => setPayment("cod")}
                />{" "}
                Thanh toán khi nhận hàng (COD)
              </label>
              <label>
                <input
                  type="radio"
                  name="payment"
                  value="bank_qr"
                  checked={payment === "bank_qr"}
                  disabled={!methods.bank_qr}
                  onChange={() => setPayment("bank_qr")}
                />{" "}
                Thanh toán trước bằng chuyển khoản QR
                {methods.bank_qr && methods.environment === "sandbox"
                  ? " (Thử nghiệm)"
                  : ""}
              </label>
              <p>
                {methods.bank_qr
                  ? methods.qrMode === "manual"
                    ? "Ảnh QR do cửa hàng cung cấp. Website không tự động xác nhận đã nhận tiền."
                    : "Sau khi tạo đơn, bạn nhận mã QR để chuyển khoản trước khi giao hàng. Thanh toán được xác nhận tự động khi ngân hàng ghi nhận đúng số tiền và nội dung."
                  : "Thanh toán trước bằng QR đang được cửa hàng thiết lập, hiện chưa nhận chuyển khoản qua website."}
              </p>
              {payment === "bank_qr" &&
                methods.qrMode === "manual" &&
                methods.qrImageUrl && (
                  <div className="checkout-summary">
                    <h2>QR thanh toán của cửa hàng</h2>
                    <img
                      className="payment-qr"
                      src={methods.qrImageUrl}
                      alt="QR thanh toán của công ty"
                    />
                    <p>
                      Vui lòng tạo đơn trước khi chuyển khoản để lấy tổng tiền
                      và nội dung chuyển khoản chính xác.
                    </p>
                  </div>
                )}
              {methods.checkoutConfigured === false && (
                <Alert>
                  Cửa hàng chưa hoàn tất cấu hình đặt hàng. Vui lòng thử lại
                  sau.
                </Alert>
              )}
              {methods.localDemo && (
                <Alert kind="info">
                  Đang sử dụng biểu phí mẫu local để thử đặt hàng, không phải
                  chính sách kinh doanh thật.
                </Alert>
              )}
              <Alert kind="info">{methodError}</Alert>
            </fieldset>
            <div className="checkout-summary">
              {quote ? (
                <>
                  <h2>Báo giá từ cửa hàng</h2>
                  {[
                    ["Tiền hàng", quote.totals.subtotal],
                    [
                      "Giảm giá",
                      quote.totals.discountTotal ??
                        (quote.totals.itemDiscount || 0) +
                          (quote.totals.orderDiscount || 0),
                    ],
                    ["Phí giao hàng", quote.totals.shippingFee],
                    ["Phí lắp ráp", quote.totals.assemblyFee],
                    ["Thuế cộng thêm", quote.totals.taxTotal],
                  ].map(([label, value]) => (
                    <p key={label}>
                      {label}: {money(value || 0)}
                    </p>
                  ))}
                  <b>Tổng thanh toán: {money(quote.totals.grandTotal)}</b>
                  {quote.coupon && (
                    <p>
                      Đã áp dụng mã {quote.coupon.code} · {quote.coupon.name}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <b>Tạm tính: {money(subtotal)}</b>
                  <p>
                    Phí giao hàng và tổng thanh toán sẽ được xác nhận từ máy
                    chủ.
                  </p>
                </>
              )}
            </div>
            <p>
              Báo giá chưa giữ hàng. Đơn chỉ được tạo khi máy chủ xác nhận đủ
              tồn kho.
            </p>
            <Alert>{notice}</Alert>
            {quote ? (
              <Button busy={busy} onClick={confirm}>
                {quote.paymentMethod === "bank_qr"
                  ? "Tạo đơn và lấy QR thanh toán"
                  : "Xác nhận đặt hàng COD"}
              </Button>
            ) : (
              <Button
                type="submit"
                busy={busy}
                disabled={methods.checkoutConfigured === false}
              >
                Kiểm tra thông tin đặt hàng
              </Button>
            )}
          </form>
        )}
      </div>
    </>
  );
}
