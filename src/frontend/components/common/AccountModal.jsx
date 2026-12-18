import { Button } from "./Button.jsx";
import { Alert } from "./Alert.jsx";
import { Link, useNavigate } from "react-router-dom";
import React, { useState } from "react";
import { Modal } from "./Modal.jsx";
import { FormField } from "./FormField.jsx";
import { request, resetCsrf } from "../../services/http.js";
import { useMockData } from "../../config/runtime.js";
export function AccountModal({ type, close }) {
  const register = type === "Đăng ký";
  const navigate = useNavigate();
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [success, S] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    E("");
    S("");
    if (useMockData) {
      E(
        "Chức năng tài khoản đang chờ kết nối máy chủ. Thông tin chưa được gửi hoặc lưu.",
      );
      return;
    }
    B(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await request(
        register ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: {
            ...(register ? { name: form.get("name") } : {}),
            email: form.get("email"),
            password: form.get("password"),
          },
        },
      );
      S(
        register
          ? "Tạo tài khoản thành công. Bạn có thể đăng nhập."
          : "Đăng nhập thành công.",
      );
      if (!register) {
        resetCsrf();
        window.dispatchEvent(
          new CustomEvent("pcshop:auth-changed", {
            detail: response.data.cartMerge,
          }),
        );
        close();
        navigate("/account");
      }
    } catch (err) {
      E(
        err.fields?.length
          ? err.fields.map((f) => `${f.path}: ${f.message}`).join("; ")
          : err.message,
      );
    } finally {
      B(false);
    }
  }
  return (
    <Modal title={type} onClose={close}>
      <form onSubmit={submit} aria-busy={busy}>
        {register && (
          <FormField
            label="Họ và tên"
            name="name"
            required
            autoComplete="name"
            maxLength={100}
          />
        )}
        <FormField
          label="Email"
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={254}
        />
        <FormField
          label="Mật khẩu"
          name="password"
          type="password"
          required
          minLength={register ? 12 : 1}
          autoComplete={register ? "new-password" : "current-password"}
          maxLength={128}
        />
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        {success && <p role="status">{success}</p>}
        <Button type="submit" busy={busy}>
          {type}
        </Button>
        {!register && (
          <Link to="/forgot-password" onClick={close}>
            Quên mật khẩu?
          </Link>
        )}
      </form>
    </Modal>
  );
}
