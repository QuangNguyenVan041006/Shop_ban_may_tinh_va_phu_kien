import React, { useEffect, useRef, useState } from "react";
import { Alert } from "../common/Alert.jsx";
import { currentUser } from "../../services/account.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { useStore } from "../../context/StoreContext.jsx";
import { PageState } from "../common/PageState.jsx";
import { Button, ButtonLink } from "../common/Button.jsx";
import { CustomerIdentityContext } from "../../context/CustomerIdentityContext.js";

export function RequireCustomerLogin({ children }) {
  const [reason, setReason] = useState("");
  const hadAccount = useRef(false);
  const identity = useAsyncResource(currentUser, "customer-access");
  const { requestLogin, setModal } = useStore();
  useEffect(() => {
    function changed(event) {
      hadAccount.current = false;
      setReason(event.detail?.reason || "");
      identity.retry();
    }
    function expired() {
      hadAccount.current = false;
      setReason("expired");
      identity.retry();
    }
    window.addEventListener("pcshop:auth-changed", changed);
    window.addEventListener("pcshop:auth-expired", expired);
    window.addEventListener("focus", identity.retry);
    return () => {
      window.removeEventListener("pcshop:auth-changed", changed);
      window.removeEventListener("pcshop:auth-expired", expired);
      window.removeEventListener("focus", identity.retry);
    };
  }, [identity.retry]);
  useEffect(() => {
    if (identity.data) hadAccount.current = true;
    else if (identity.error?.status === 401 && hadAccount.current) {
      hadAccount.current = false;
      window.dispatchEvent(new Event("pcshop:auth-expired"));
    }
  }, [identity.data, identity.error]);
  if (identity.loading) return <PageState kind="loading" />;
  if (identity.data)
    return (
      <CustomerIdentityContext.Provider value={identity.data}>
        <React.Fragment key={identity.data.id}>{children}</React.Fragment>
      </CustomerIdentityContext.Provider>
    );
  if (identity.error?.status !== 401)
    return (
      <PageState
        kind="error"
        title="Không kiểm tra được tài khoản"
        onRetry={identity.retry}
      >
        {identity.error?.message}
      </PageState>
    );
  return (
    <section className="panel login-required-panel">
      <h1 className="heading">Đăng nhập để tiếp tục</h1>
      {reason === "password-changed" && (
        <Alert kind="success">
          Đã đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.
        </Alert>
      )}
      {reason === "expired" && (
        <Alert>
          Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.
        </Alert>
      )}
      <p>
        Bạn có thể tìm kiếm và xem thông tin sản phẩm khi chưa đăng nhập. Vui
        lòng đăng nhập hoặc đăng ký để sử dụng giỏ hàng và các tiện ích mua sắm.
      </p>
      <div className="action-row">
        <Button onClick={() => requestLogin()}>Đăng nhập</Button>
        <Button
          variant="outline"
          onClick={() => {
            requestLogin();
            setModal("Đăng ký");
          }}
        >
          Đăng ký
        </Button>
        <ButtonLink to="/catalog" variant="outline">
          Tiếp tục xem sản phẩm
        </ButtonLink>
      </div>
    </section>
  );
}
