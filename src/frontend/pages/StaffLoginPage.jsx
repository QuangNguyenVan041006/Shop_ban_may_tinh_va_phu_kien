import React, { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  Monitor,
  Store,
  ShoppingCart,
  Warehouse,
  Headphones,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import { currentUser, loginAccount } from "../services/account.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { isStaff, loginDestination } from "../config/workspaces.js";
import { storeConfig } from "../config/runtime.js";
import { FormField } from "../components/common/FormField.jsx";
import { Button } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";

export function StaffLoginPage() {
  const current = useAsyncResource(currentUser, "staff-login"),
    navigate = useNavigate(),
    location = useLocation();
  const [busy, B] = useState(false),
    [error, E] = useState("");
  const message =
    typeof location.state?.message === "string" ? location.state.message : "";
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    B(true);
    E("");
    const fields = new FormData(event.currentTarget);
    try {
      const user = await loginAccount({
        email: fields.get("email"),
        password: fields.get("password"),
      });
      navigate(loginDestination(user), { replace: true });
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  if (isStaff(current.data)) return <Navigate to="/admin" replace />;
  return (
    <div className="staff-login-screen">
      <Link to="/" className="staff-login-brand">
        <Monitor size={34} />
        {storeConfig.name}
      </Link>
      <div className="staff-login-panel">
        <aside className="staff-login-intro">
          <span>KHÔNG GIAN LÀM VIỆC</span>
          <h1>
            Cùng vận hành
            <br />
            cửa hàng mỗi ngày.
          </h1>
          <p>
            Mỗi bộ phận có công cụ và danh sách công việc riêng để phối hợp hiệu
            quả.
          </p>
          <ul>
            <li>
              <Store size={20} />
              Điều hành & quản trị
            </li>
            <li>
              <ShoppingCart size={20} />
              Bán hàng
            </li>
            <li>
              <Warehouse size={20} />
              Vận hành kho
            </li>
            <li>
              <Headphones size={20} />
              Chăm sóc khách hàng
            </li>
          </ul>
        </aside>
        <section className="staff-login-form">
          <span className="staff-login-shield">
            <ShieldCheck size={28} />
          </span>
          <h2>Đăng nhập nhân viên</h2>
          <p>Sử dụng tài khoản được cửa hàng cấp.</p>
          <Alert kind="success">{message}</Alert>
          <form onSubmit={submit}>
            <FormField
              label="Email công việc"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="username"
            />
            <FormField
              label="Mật khẩu"
              name="password"
              type="password"
              required
              minLength={1}
              maxLength={128}
              autoComplete="current-password"
            />
            <Alert>{error}</Alert>
            <Button type="submit" busy={busy}>
              Đăng nhập
            </Button>
          </form>
          <Link className="staff-login-back" to="/">
            <ArrowLeft size={16} />
            Về cửa hàng
          </Link>
        </section>
      </div>
    </div>
  );
}
