import React, { useState } from "react";
import { saveProfile } from "../../services/account.js";
import { FormField } from "../common/FormField.jsx";
import { Button } from "../common/Button.jsx";
import { Alert } from "../common/Alert.jsx";
export function ProfileForm({ user, onSaved }) {
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [success, S] = useState("");
  async function submit(e) {
    e.preventDefault();
    B(true);
    E("");
    S("");
    const f = new FormData(e.currentTarget);
    try {
      const updated = await saveProfile({
        name: f.get("name").trim(),
        phone: f.get("phone").trim(),
      });
      S("Đã lưu thông tin tài khoản.");
      onSaved(updated);
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <FormField
        label="Họ và tên"
        name="name"
        defaultValue={user.name}
        autoComplete="name"
        required
        maxLength={100}
      />
      <FormField
        label="Số điện thoại"
        name="phone"
        defaultValue={user.phone || ""}
        autoComplete="tel"
        type="tel"
        maxLength={20}
      />
      <FormField label="Email" type="email" value={user.email} readOnly />
      <Alert>{error}</Alert>
      <Alert kind="success">{success}</Alert>
      <Button type="submit" busy={busy}>
        Lưu thông tin
      </Button>
    </form>
  );
}
