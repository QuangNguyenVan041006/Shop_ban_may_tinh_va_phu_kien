import React, { useState } from "react";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { FormField } from "../../components/common/FormField.jsx";
import { Button } from "../../components/common/Button.jsx";
import { AdminState, Pager } from "../../components/admin/AdminCommon.jsx";
export function AdminEmailSettingsPage() {
  const [page, P] = useState(1),
    [error, E] = useState(""),
    [message, M] = useState(""),
    [busy, B] = useState(false);
  const r = useAsyncResource(
      async (signal) =>
        (await request("/admin/email-settings", { signal })).data,
      "email-settings",
    ),
    deliveries = useAsyncResource(
      (signal) => request("/admin/email-deliveries?page=" + page, { signal }),
      page,
    );
  async function save(e) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      enabled = f.get("enabled") === "on";
    if (
      enabled &&
      !r.data.configuration.enabled &&
      !window.confirm(
        "Bật gửi email giao dịch cho các sự kiện mới kể từ lúc lưu? Cần API key và tên miền đã xác thực tại Resend.",
      )
    )
      return;
    B(true);
    E("");
    M("");
    try {
      await request("/admin/email-settings", {
        method: "PUT",
        body: {
          configuration: {
            enabled,
            from: f.get("from"),
            replyTo: f.get("replyTo") || null,
            appUrl: f.get("appUrl"),
          },
          ...(f.get("apiKey") ? { apiKey: f.get("apiKey") } : {}),
          expectedVersion: r.data.version,
          reason: f.get("reason"),
        },
      });
      form.reset();
      r.retry();
      M("Đã lưu cấu hình email.");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>Cài đặt email giao dịch</h2>
      <p>
        Nhà cung cấp: Resend. Nhập API key riêng ở backend qua biểu mẫu này; cần
        xác thực tên miền gửi. Worker chỉ lấy sự kiện mới từ thời điểm bật,
        không gửi hàng loạt lịch sử cũ.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <AdminState result={r}>
        {r.data && (
          <form key={r.data.version} className="admin-form" onSubmit={save}>
            <FormField
              label="Email gửi (tên miền đã xác thực)"
              type="email"
              name="from"
              defaultValue={r.data.configuration.from}
              required
            />
            <FormField
              label="Email nhận trả lời"
              type="email"
              name="replyTo"
              defaultValue={r.data.configuration.replyTo || ""}
            />
            <FormField
              label="URL website"
              type="url"
              name="appUrl"
              defaultValue={r.data.configuration.appUrl}
              required
            />
            <FormField
              label="Resend API key"
              type="password"
              name="apiKey"
              autoComplete="new-password"
              minLength={16}
              maxLength={500}
              required={!r.data.hasApiKey}
            />
            <p>
              {r.data.hasApiKey
                ? "Đã lưu API key mã hóa; để trống để giữ nguyên."
                : "Chưa có API key."}
            </p>
            <label>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={r.data.configuration.enabled}
              />{" "}
              Bật gửi email giao dịch
            </label>
            <FormField
              label="Lý do thay đổi"
              name="reason"
              minLength={3}
              maxLength={300}
              required
            />
            <Button type="submit" busy={busy}>
              Lưu cấu hình email
            </Button>
          </form>
        )}
      </AdminState>
      <h3>Trạng thái gửi</h3>
      <p>
        sent: API đã chấp nhận gửi; chưa xác nhận thư đã vào hộp thư. unknown:
        cần đối chiếu với nhà cung cấp, hệ thống không tự gửi lại khi hết cửa sổ
        chống trùng.
      </p>
      <Button onClick={deliveries.retry}>Tải lại trạng thái gửi</Button>
      <AdminState result={deliveries}>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sự kiện</th>
                <th>Trạng thái</th>
                <th>Lần thử</th>
                <th>Mã lỗi</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.data?.data.map((row) => (
                <tr key={row.eventId}>
                  <td>
                    {row.event.type}
                    <small>{row.eventId}</small>
                  </td>
                  <td>{row.status}</td>
                  <td>{row.attempts}</td>
                  <td>{row.lastError || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager meta={deliveries.data?.meta} page={page} onChange={P} />
      </AdminState>
    </section>
  );
}
