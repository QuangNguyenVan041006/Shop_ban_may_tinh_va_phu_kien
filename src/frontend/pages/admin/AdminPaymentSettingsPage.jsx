import React, { useState } from "react";
import { request } from "../../services/http.js";
import { uploadImage } from "../../services/admin.js";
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
  );
  const [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false);
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      mode = f.get("mode");
    const body = {
      expectedVersion: r.data.data.version,
      reason: f.get("reason"),
      enabled: f.get("enabled") === "on",
      mode,
      memoPrefix: f.get("memoPrefix"),
      onlineHoldSeconds: Number(f.get("onlineHoldSeconds")),
      ...(mode === "manual"
        ? {
            environment: "production",
            ...(f.get("qrImageKey") ? { qrImageKey: f.get("qrImageKey") } : {}),
          }
        : {
            environment: f.get("environment"),
            bankCode: f.get("bankCode"),
            bankGateway: f.get("bankGateway"),
            accountNumber: f.get("accountNumber"),
            accountHolder: f.get("accountHolder"),
            webhookAuth: f.get("webhookAuth"),
            ...(f.get("apiToken") ? { apiToken: f.get("apiToken") } : {}),
            ...(f.get("webhookSecret")
              ? { webhookSecret: f.get("webhookSecret") }
              : {}),
          }),
    };
    if (
      body.enabled &&
      mode === "sepay" &&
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
      S(
        mode === "manual"
          ? "Đã lưu ảnh QR. Khách có thể chọn QR để xem ảnh thanh toán."
          : "Đã lưu cài đặt thanh toán. Secret đã được mã hóa.",
      );
      r.retry();
    } catch (err) {
      E(err.fields?.map((f) => f.message).join("; ") || err.message);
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
      <h2>Cài đặt thanh toán</h2>
      <p>
        Chọn hiển thị ảnh QR công ty hoặc kết nối SePay để xác nhận thanh toán
        tự động.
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
  const [mode, setMode] = useState(
    c.mode || (value.configuration ? "sepay" : "manual"),
  );
  const [qrKey, setQrKey] = useState(c.qrImageKey || "");
  const [uploadBusy, setUploadBusy] = useState(false),
    [uploadError, setUploadError] = useState("");
  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadBusy(true);
    setUploadError("");
    try {
      const asset = await uploadImage(file);
      setQrKey(asset.storageKey);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploadBusy(false);
      event.target.value = "";
    }
  }
  return (
    <form className="admin-form" autoComplete="off" onSubmit={onSubmit}>
      <label>
        Chế độ QR
        <select
          name="mode"
          aria-label="Chế độ QR"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="manual">Chỉ hiển thị ảnh QR công ty</option>
          <option value="sepay">SePay — tự động xác nhận thanh toán</option>
        </select>
      </label>
      <label className="admin-check">
        <input type="checkbox" name="enabled" defaultChecked={!!c.enabled} />
        {mode === "manual"
          ? "Bật hiển thị QR thanh toán"
          : "Bật QR và tự động nhận thanh toán"}
      </label>
      {mode === "manual" ? (
        <fieldset>
          <legend>Ảnh QR công ty</legend>
          <p>
            Tải ảnh QR bạn muốn khách nhìn thấy khi chọn thanh toán QR. Chế độ
            này không cần SePay, API token hoặc webhook.
          </p>
          <label>
            Tải ảnh QR công ty
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy || uploadBusy}
              onChange={upload}
            />
          </label>
          <input type="hidden" name="qrImageKey" value={qrKey} />
          {uploadBusy && <p role="status">Đang tải ảnh QR…</p>}
          {uploadError && <p role="alert">{uploadError}</p>}
          {qrKey && (
            <img
              className="payment-qr"
              src={qrKey}
              alt="Ảnh QR công ty đã tải lên"
            />
          )}
          <p>
            Ảnh được tải lên trước; bấm lưu để áp dụng cho khách hàng. QR cố
            định có thể yêu cầu khách tự nhập số tiền và nội dung chuyển khoản.
          </p>
        </fieldset>
      ) : (
        <>
          {value.secretsUnreadable && (
            <p role="alert">
              Không đọc được secret cũ. Nhập lại API token và secret webhook để
              khôi phục.
            </p>
          )}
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
            defaultValue={c.bankCode || ""}
            required
            maxLength={30}
          />
          <FormField
            name="bankGateway"
            label="Tên ngân hàng trong webhook SePay"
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
          <div className="payment-settings-guide">
            <h3>Cấu hình trên SePay</h3>
            <p>
              URL webhook:{" "}
              <code>
                {window.location.origin}/api/v1/payment-webhooks/sepay
              </code>
            </p>
            <p>
              Dùng cùng kiểu xác thực và secret trên SePay. Localhost cần tunnel
              HTTPS nếu nhận webhook từ bên ngoài.
            </p>
          </div>
        </>
      )}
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
        min={300}
        max={3600}
        defaultValue={c.onlineHoldSeconds || 900}
        required
      />
      <FormField
        name="reason"
        label="Lý do cập nhật cài đặt thanh toán"
        required
        minLength={3}
        maxLength={300}
      />
      <Button type="submit" busy={busy || uploadBusy}>
        Lưu cài đặt thanh toán
      </Button>
      {mode === "sepay" && (
        <Button
          variant="outline"
          disabled={!value.hasApiToken || busy}
          onClick={onTest}
        >
          Kiểm tra kết nối đã lưu
        </Button>
      )}
    </form>
  );
}
