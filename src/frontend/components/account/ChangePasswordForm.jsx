import React, { useState } from "react";
import { changePassword } from "../../services/account.js";
import { FormField } from "../common/FormField.jsx";
import { Button } from "../common/Button.jsx";
import { Alert } from "../common/Alert.jsx";

export function ChangePasswordForm({ onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (body.newPassword !== body.confirmPassword) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(body);
      form.reset();
      onChanged();
    } catch (err) {
      setError(err.fields?.map((f) => f.message).join("; ") || err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel formpanel account-form" id="change-password">
      <h2 className="heading">Đổi mật khẩu</h2>
      <p>
        Đổi mật khẩu sẽ đăng xuất các phiên hiện tại. Bạn đăng nhập lại bằng mật
        khẩu mới.
      </p>
      <form aria-label="Đổi mật khẩu" onSubmit={submit}>
        <FormField
          label="Mật khẩu hiện tại"
          name="currentPassword"
          type="password"
          required
          maxLength={128}
          autoComplete="current-password"
        />
        <FormField
          label="Mật khẩu mới"
          name="newPassword"
          type="password"
          required
          minLength={6}
          maxLength={128}
          autoComplete="new-password"
        />
        <p>Mật khẩu mới cần ít nhất 6 ký tự.</p>
        <FormField
          label="Nhập lại mật khẩu mới"
          name="confirmPassword"
          type="password"
          required
          minLength={6}
          maxLength={128}
          autoComplete="new-password"
        />
        <Alert>{error}</Alert>
        <Button type="submit" busy={busy}>
          Đổi mật khẩu
        </Button>
      </form>
    </section>
  );
}
