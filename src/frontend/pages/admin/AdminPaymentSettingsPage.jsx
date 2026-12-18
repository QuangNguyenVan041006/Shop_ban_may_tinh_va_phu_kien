import React, { useState } from "react";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { FormField } from "../../components/common/FormField.jsx";
import { Button } from "../../components/common/Button.jsx";
import {
  AdminState,
  AdminFeedback,
} from "../../components/admin/AdminCommon.jsx";
export function AdminPaymentSettingsPage() {
  const r = useAsyncResource(
      (signal) => request("/admin/payment-settings", { signal }),
      "payment-settings",
    ),
    [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false);
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      body = {
        expectedVersion: r.data.data.version,
        reason: f.get("reason"),
        enabled: f.get("enabled") === "on",
        environment: f.get("environment"),
        bankCode: f.get("bankCode"),
        bankGateway: f.get("bankGateway"),
        accountNumber: f.get("accountNumber"),
        accountHolder: f.get("accountHolder"),
        memoPrefix: f.get("memoPrefix"),
        onlineHoldSeconds: Number(f.get("onlineHoldSeconds")),
        webhookAuth: f.get("webhookAuth"),
        ...(f.get("apiToken") ? { apiToken: f.get("apiToken") } : {}),
        ...(f.get("webhookSecret")
          ? { webhookSecret: f.get("webhookSecret") }
          : {}),
      };
    if (
      body.enabled &&
      !window.confirm(
        "Bật nhận thanh toán QR theo tài khoản đã nhập và tự xác nhận giao dịch ngân hàng?",
      )
    )
      return;
    B(true);
    E("");
    S("");
    try {
      await request("/admin/payment-settings", { method: "PUT", body });
      S("Đã lưu cài đặt thanh toán. Secret đã được mã hóa.");
      r.retry();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  async function test() {
    B(true);
    E("");
    S("");
    try {
      S(
        (
          await request("/admin/payment-settings/test", {
            method: "POST",
            body: {},
          })
        ).data.message,
      );
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>Cài đặt thanh toán SePay</h2>
      <p>
        QR chuyển khoản theo từng đơn. Hệ thống chỉ xác nhận thanh toán sau khi
        nhận giao dịch ngân hàng hợp lệ.
      </p>
      <AdminFeedback error={error} success={success} />
      <AdminState result={r}>
        {r.data && (
          <SettingsForm
            key={r.data.data.version}
            value={r.data.data}
            busy={busy}
            onSubmit={save}
            onTest={test}
          />
        )}
      </AdminState>
    </section>
  );
}
function SettingsForm({ value, busy, onSubmit, onTest }) {
  const c = value.configuration || {};
  return (
    <form className="admin-form" autoComplete="off" onSubmit={onSubmit}>
      {value.secretsUnreadable && (
        <p role="alert">
          Khóa môi trường đã thay đổi hoặc không đọc được secret cũ. Nhập lại cả
          API token và secret webhook để khôi phục.
        </p>
      )}
      <label className="admin-check">
        <input type="checkbox" name="enabled" defaultChecked={!!c.enabled} />{" "}
        Bật QR và tự động nhận thanh toán
      </label>
      <label>
        Môi trường SePay
        <select
          name="environment"
          aria-label="Môi trường SePay"
          defaultValue={c.environment || "sandbox"}
        >
          <option value="sandbox">Test mode / sandbox</option>
          <option value="production">Live / tiền thật</option>
        </select>
      </label>
      <FormField
        name="bankCode"
        label="Mã ngân hàng để tạo QR"
        placeholder="Ví dụ mã viết tắt hoặc BIN từ SePay"
        defaultValue={c.bankCode || ""}
        required
        maxLength={30}
      />
      <FormField
        name="bankGateway"
        label="Tên ngân hàng trong webhook SePay"
        placeholder="Phải khớp ngân hàng trên SePay"
        defaultValue={c.bankGateway || ""}
        required
        maxLength={50}
      />
      <FormField
        name="accountNumber"
        label="Số tài khoản nhận tiền"
        defaultValue={c.accountNumber || ""}
        required
        maxLength={50}
      />
      <FormField
        name="accountHolder"
        label="Tên chủ tài khoản"
        defaultValue={c.accountHolder || ""}
        required
        maxLength={150}
      />
      <FormField
        name="memoPrefix"
        label="Tiền tố nội dung chuyển khoản"
        defaultValue={c.memoPrefix || "PC"}
        required
        pattern="[A-Za-z]{2,6}"
        maxLength={6}
      />
      <FormField
        name="onlineHoldSeconds"
        label="Thời hạn giữ hàng thanh toán QR (giây)"
        type="number"
        min="300"
        max="3600"
        defaultValue={c.onlineHoldSeconds || 900}
        required
      />
      <label>
        Xác thực webhook
        <select
          name="webhookAuth"
          aria-label="Xác thực webhook"
          defaultValue={c.webhookAuth || "hmac"}
        >
          <option value="hmac">HMAC-SHA256</option>
          <option value="apikey">API Key</option>
        </select>
      </label>
      <div>
        <FormField
          name="apiToken"
          label="API token SePay"
          type="password"
          minLength={16}
          maxLength={500}
          autoComplete="new-password"
        />
        <p>
          {value.hasApiToken
            ? "Đã lưu token mã hóa. Để trống để giữ token hiện tại."
            : "Chưa có token. Lấy token trong API Access đúng môi trường SePay."}
        </p>
      </div>
      <div>
        <FormField
          name="webhookSecret"
          label="Secret webhook SePay"
          type="password"
          minLength={32}
          maxLength={500}
          autoComplete="new-password"
        />
        <p>
          {value.hasWebhookSecret
            ? "Đã lưu secret mã hóa. Để trống để giữ secret hiện tại."
            : "Tạo secret ngẫu nhiên từ 32 ký tự và nhập cùng giá trị trên cổng SePay."}
        </p>
      </div>
      <div className="payment-settings-guide">
        <h3>Cấu hình trên SePay</h3>
        <p>
          URL webhook:{" "}
          <code>{window.location.origin}/api/v1/payment-webhooks/sepay</code>
        </p>
        <p>
          Dùng URL HTTPS của website khi triển khai; localhost chỉ dùng kiểm thử
          qua tunnel. Chọn JSON, nhận tiền vào và tiền ra, cùng cách xác thực và
          secret ở trên. Đồng bộ tiền tố mã thanh toán với SePay.
        </p>
        <p>
          Test mode dùng tài khoản và token thử riêng. Chỉ bật Live sau khi kết
          nối tài khoản ngân hàng và nghiệm thu. Tắt QR ngăn đơn mới; webhook
          của các đơn cũ vẫn được đối soát.
        </p>
      </div>
      <FormField
        name="reason"
        label="Lý do cập nhật cài đặt thanh toán"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy}>
        Lưu cài đặt thanh toán
      </Button>
      <Button
        variant="outline"
        disabled={!value.hasApiToken || busy}
        onClick={onTest}
      >
        Kiểm tra kết nối đã lưu
      </Button>
    </form>
  );
}
