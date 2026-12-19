import { AddressBook } from "../components/account/AddressBook.jsx";
import { SessionList } from "../components/account/SessionList.jsx";
import { ChangePasswordForm } from "../components/account/ChangePasswordForm.jsx";
import React, { useState, useEffect } from "react";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { currentUser, logout } from "../services/account.js";
import { useStore } from "../context/StoreContext.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { ProfileForm } from "../components/account/ProfileForm.jsx";
import { Button, ButtonLink } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { Navigate } from "react-router-dom";
import { isStaff } from "../config/workspaces.js";
export function AccountPage() {
  const result = useAsyncResource(currentUser, "account"),
    { setModal } = useStore();
  const [error, E] = useState(""),
    [passwordChanged, setPasswordChanged] = useState(false),
    [busy, B] = useState(false);
  useEffect(() => {
    window.addEventListener("pcshop:auth-changed", result.retry);
    window.addEventListener("pcshop:auth-expired", result.retry);
    return () => {
      window.removeEventListener("pcshop:auth-changed", result.retry);
      window.removeEventListener("pcshop:auth-expired", result.retry);
    };
  }, [result.retry]);
  async function signOut() {
    B(true);
    E("");
    try {
      await logout();
      result.retry();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  if (isStaff(result.data)) return <Navigate to="/admin/profile" replace />;
  return (
    <>
      <Breadcrumb text="Tài khoản" />
      <h1 className="heading">Tài khoản của bạn</h1>
      {passwordChanged && (
        <Alert kind="success">
          Đã đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.
        </Alert>
      )}
      {result.loading ? (
        <PageState kind="loading" />
      ) : result.error?.status === 401 ? (
        <PageState title="Đăng nhập để quản lý tài khoản">
          <p>Hồ sơ và lịch sử đơn được bảo vệ theo tài khoản của bạn.</p>
          <Button onClick={() => setModal("Đăng nhập")}>Đăng nhập</Button>
        </PageState>
      ) : result.error ? (
        <PageState
          kind="error"
          title="Không tải được tài khoản"
          onRetry={result.retry}
        >
          {result.error.message}
        </PageState>
      ) : (
        <div className="account-layout">
          <aside className="panel account-nav">
            <ButtonLink variant="outline" to="/orders">
              Đơn hàng của tôi
            </ButtonLink>
            <ButtonLink variant="outline" to="/track-order">
              Tra cứu đơn khách
            </ButtonLink>
            <Button
              variant="outline"
              onClick={() => {
                const section = document.getElementById("change-password");
                section?.scrollIntoView({ behavior: "smooth", block: "start" });
                section?.querySelector("input")?.focus({ preventScroll: true });
              }}
            >
              Đổi mật khẩu
            </Button>
            <Button variant="outline" busy={busy} onClick={signOut}>
              Đăng xuất
            </Button>
            <Alert>{error}</Alert>
          </aside>
          <section className="panel formpanel account-form">
            <h2 className="heading">Thông tin cá nhân</h2>
            <ProfileForm
              key={result.data.id}
              user={result.data}
              onSaved={(user) =>
                window.dispatchEvent(
                  new CustomEvent("pcshop:profile-changed", { detail: user }),
                )
              }
            />
          </section>
          <div className="account-extra">
            <ChangePasswordForm
              key={result.data.id}
              onChanged={() => setPasswordChanged(true)}
            />
            <AddressBook key={result.data.id} />
            <SessionList key={result.data.id} />
          </div>
        </div>
      )}
    </>
  );
}
