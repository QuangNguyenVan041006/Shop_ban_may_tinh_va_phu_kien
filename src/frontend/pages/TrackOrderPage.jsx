import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { request } from "../services/http.js";
import { useMockData } from "../config/runtime.js";
import { FormField } from "../components/common/FormField.jsx";
import { Button } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
export function TrackOrderPage() {
  const [challenge, C] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const navigate = useNavigate();
  async function submit(e) {
    e.preventDefault();
    E("");
    if (useMockData) {
      E("Tra cứu đơn đang chờ kết nối máy chủ. Chưa gửi mã xác minh.");
      return;
    }
    B(true);
    const f = new FormData(e.currentTarget);
    try {
      if (!challenge) {
        const r = await request("/guest-order-access/request", {
          method: "POST",
          body: {
            orderNumber: f.get("orderNumber").trim(),
            contact: f.get("contact").trim(),
          },
        });
        C(r.data);
      } else {
        const r = await request("/guest-order-access/verify", {
          method: "POST",
          body: { challengeId: challenge.challengeId, code: f.get("code") },
        });
        if (r.data.orderId) navigate("/orders/" + r.data.orderId);
        else
          E(
            "Đã xác minh. Hãy mở lại đường dẫn đơn trong thông tin xác nhận của bạn.",
          );
      }
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <Breadcrumb text="Tra cứu đơn hàng" />
      <section className="panel formpanel">
        <h1 className="heading">Tra cứu đơn hàng</h1>
        <p className="form-intro">
          Xác minh qua thông tin liên hệ đã dùng khi đặt hàng để bảo vệ thông
          tin đơn.
        </p>
        <form onSubmit={submit}>
          {!challenge ? (
            <>
              <FormField
                label="Mã đơn hàng"
                name="orderNumber"
                required
                maxLength={80}
              />
              <FormField
                label="Email hoặc số điện thoại đặt hàng"
                name="contact"
                required
                maxLength={254}
              />
            </>
          ) : (
            <>
              <Alert kind="info">
                Nếu thông tin khớp, mã xác minh được gửi tới liên hệ đã đăng ký.
              </Alert>
              <FormField
                label="Mã xác minh"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                pattern="[0-9]{6}"
                maxLength={6}
              />
            </>
          )}
          <Alert>{error}</Alert>
          <Button type="submit" busy={busy}>
            {challenge ? "Xác minh" : "Gửi mã xác minh"}
          </Button>
          {challenge && (
            <Button
              variant="outline"
              onClick={() => {
                C(null);
                E("");
              }}
            >
              Nhập lại thông tin
            </Button>
          )}
        </form>
      </section>
    </>
  );
}
