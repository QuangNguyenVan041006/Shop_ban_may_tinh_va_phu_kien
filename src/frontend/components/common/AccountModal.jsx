import { Button } from "./Button.jsx";
import { Link, useNavigate } from "react-router-dom";
import React, { useState } from "react";
import { Modal } from "./Modal.jsx";
import { FormField } from "./FormField.jsx";
import { request } from "../../services/http.js";
import { loginAccount } from "../../services/account.js";
import { loginDestination } from "../../config/workspaces.js";
import { useMockData } from "../../config/runtime.js";
import { useStore } from "../../context/StoreContext.jsx";
import { isStaff } from "../../config/workspaces.js";
export function AccountModal({ type, close }) {
  const { authReturnTo, setAuthReturnTo, setModal } = useStore();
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
    const form = new FormData(event.currentTarget);
    if (register && form.get("password") !== form.get("confirmPassword")) {
      E("Mật khẩu xác nhận không khớp.");
      return;
    }
    if (useMockData) {
      E(
        "Chức năng tài khoản đang chờ kết nối máy chủ. Thông tin chưa được gửi hoặc lưu.",
      );
      return;
    }
    B(true);
    try {
      const response = register
        ? await request("/auth/register", {
            method: "POST",
            body: {
              name: form.get("name"),
              confirmPassword: form.get("confirmPassword"),
              email: form.get("email"),
              password: form.get("password"),
            },
          })
        : {
            data: await loginAccount({
              email: form.get("email"),
              password: form.get("password"),
            }),
          };
      S(
        register
          ? "Tạo tài khoản thành công. Bạn có thể đăng nhập."
          : "Đăng nhập thành công.",
      );
      if (!register) {
        const destination =
          !isStaff(response.data) && authReturnTo
            ? authReturnTo
            : loginDestination(response.data);
        close();
        setAuthReturnTo("");
        navigate(destination);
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
          minLength={register ? 6 : 1}
          autoComplete={register ? "new-password" : "current-password"}
          maxLength={128}
        />
        {register && (
          <FormField
            label="Nhập lại mật khẩu"
            name="confirmPassword"
            type="password"
            required
            minLength={6}
            maxLength={128}
            autoComplete="new-password"
          />
        )}
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        {success && <p role="status">{success}</p>}
        <Button type="submit" busy={busy}>
          {type}
        </Button>
        <button
          type="button"
          disabled={busy}
          className="account-switch"
          onClick={() => setModal(register ? "Đăng nhập" : "Đăng ký")}
        >
          {register
            ? "Đã có tài khoản? Đăng nhập"
            : "Chưa có tài khoản? Đăng ký"}
        </button>
        {!register && (
          <Link to="/forgot-password" onClick={close}>
            Quên mật khẩu?
          </Link>
        )}
      </form>
    </Modal>
  );
}
