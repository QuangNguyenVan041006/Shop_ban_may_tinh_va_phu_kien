import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { request } from "../services/http.js";
import { useMockData } from "../config/runtime.js";
import { Button } from "../components/common/Button.jsx";
import { FormField } from "../components/common/FormField.jsx";
import { Alert } from "../components/common/Alert.jsx";
export function PasswordPage({ reset = false }) {
  const [params] = useSearchParams(),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [success, S] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    E("");
    S("");
    if (useMockData) {
      E("Chức năng này cần kết nối máy chủ.");
      return;
    }
    const f = new FormData(e.currentTarget);
    if (reset && f.get("password") !== f.get("confirm")) {
      E("Hai mật khẩu chưa trùng nhau.");
      return;
    }
    B(true);
    try {
      const result = await request(
        reset ? "/auth/reset-password" : "/auth/forgot-password",
        {
          method: "POST",
          body: reset
            ? { token: params.get("token") || "", password: f.get("password") }
            : { email: f.get("email") },
        },
      );
      S(result.data.message);
      e.target?.reset?.();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel formpanel">
      <h1 className="heading">
        {reset ? "Đặt lại mật khẩu" : "Quên mật khẩu"}
      </h1>
      <p>Mật khẩu cần từ 12 đến 128 ký tự.</p>
      <form onSubmit={submit} aria-busy={busy}>
        {reset ? (
          <>
            <FormField
              label="Mật khẩu mới"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
            />
            <FormField
              label="Nhập lại mật khẩu"
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
            />
          </>
        ) : (
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        )}
        <Alert>{error}</Alert>
        <Alert kind="success">{success}</Alert>
        <Button type="submit" busy={busy} disabled={reset && !!success}>
          {reset ? "Đổi mật khẩu" : "Gửi hướng dẫn"}
        </Button>{" "}
        <Link to="/account">Về tài khoản</Link>
      </form>
    </section>
  );
}
