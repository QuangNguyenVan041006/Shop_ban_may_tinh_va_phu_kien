import React, { useCallback, useLayoutEffect, lazy, Suspense } from "react";
import { useTheme } from "./hooks/useTheme.js";
import { applyStoreTheme } from "./services/theme.js";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { useMockData } from "./config/runtime.js";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { RouteBoundary } from "./components/common/RouteBoundary.jsx";
import { RouteMetadata } from "./components/common/RouteMetadata.jsx";
import { ScrollToTop } from "./components/common/ScrollToTop.jsx";
import { Header } from "./components/layout/Header.jsx";
import { TetWelcomeOffer } from "./components/home/TetWelcomeOffer.jsx";
import { FloatingSupport } from "./components/layout/FloatingSupport.jsx";
import { RequireCustomerLogin } from "./components/account/RequireCustomerLogin.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { CatalogPage } from "./pages/CatalogPage.jsx";
import { ProductDetailPage } from "./pages/ProductDetailPage.jsx";
import { CartPage } from "./pages/CartPage.jsx";
import { InfoPage } from "./pages/InfoPage.jsx";
import { AccountModal } from "./components/common/AccountModal.jsx";
import { Footer } from "./components/layout/Footer.jsx";
import { useStore } from "./context/StoreContext.jsx";

const AdminPage = lazy(() =>
  import("./pages/AdminPage.jsx").then((module) => ({
    default: module.AdminPage,
  })),
);
const StaffLoginPage = lazy(() =>
  import("./pages/StaffLoginPage.jsx").then((module) => ({
    default: module.StaffLoginPage,
  })),
);
const PasswordPage = lazy(() =>
  import("./pages/PasswordPage.jsx").then((m) => ({ default: m.PasswordPage })),
);
const AccountPage = lazy(() =>
  import("./pages/AccountPage.jsx").then((m) => ({ default: m.AccountPage })),
);
const OrdersPage = lazy(() =>
  import("./pages/OrdersPage.jsx").then((m) => ({ default: m.OrdersPage })),
);
const PaymentPage = lazy(() =>
  import("./pages/PaymentPage.jsx").then((m) => ({ default: m.PaymentPage })),
);
const ContentPage = lazy(() =>
  import("./pages/ContentPage.jsx").then((m) => ({ default: m.ContentPage })),
);
const ShoppingToolsPage = lazy(() =>
  import("./pages/ShoppingToolsPage.jsx").then((m) => ({
    default: m.ShoppingToolsPage,
  })),
);
const CheckoutPage = lazy(() =>
  import("./pages/CheckoutPage.jsx").then((m) => ({ default: m.CheckoutPage })),
);
const BuildPCPage = lazy(() =>
  import("./pages/BuildPCPage.jsx").then((m) => ({ default: m.BuildPCPage })),
);
const PcAdvisorPage = lazy(() =>
  import("./pages/PcAdvisorPage.jsx").then((m) => ({
    default: m.PcAdvisorPage,
  })),
);

const UpgradeAdvicePage = lazy(() =>
  import("./pages/UpgradeAdvicePage.jsx").then((m) => ({
    default: m.UpgradeAdvicePage,
  })),
);
function App() {
  const location = useLocation();
  const adminRoute =
    location.pathname === "/admin" ||
    location.pathname.startsWith("/admin/") ||
    location.pathname === "/staff/login";
  const { notice, modal, setModal, setAuthReturnTo } = useStore();
  const { theme } = useTheme();
  useLayoutEffect(() => {
    applyStoreTheme(theme, adminRoute);
  }, [theme, adminRoute]);
  const closeModal = useCallback(() => {
    setModal("");
    setAuthReturnTo("");
  }, [setModal, setAuthReturnTo]);

  return (
    <>
      {!adminRoute && <Header />}
      <ScrollToTop />
      <RouteMetadata />
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content").focus();
        }}
      >
        Đến nội dung chính
      </a>
      {import.meta.env.DEV && !adminRoute && (
        <div className="development-notice">
          {useMockData
            ? "Chế độ mock • Dữ liệu tham khảo, không phải hàng kinh doanh"
            : "Môi trường phát triển • Dữ liệu API cần được kiểm duyệt trước khi mở bán"}
        </div>
      )}
      <main
        className={adminRoute ? "admin-root" : "wrap"}
        id="main-content"
        tabIndex={-1}
      >
        <RouteBoundary key={location.pathname}>
          <Suspense fallback={<div role="status">Đang tải trang…</div>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/catalog" element={<CatalogPage />} />
              <Route path="/pc-advisor" element={<PcAdvisorPage />} />
              <Route path="/upgrade-advice" element={<UpgradeAdvicePage />} />
              <Route path="/product/:id" element={<ProductDetailPage />} />
              <Route
                path="/forgot-password"
                element={<PasswordPage key="forgot" />}
              />
              <Route
                path="/reset-password"
                element={<PasswordPage key="reset" reset />}
              />
              <Route
                path="/admin/*"
                element={
                  <Suspense
                    fallback={<div role="status">Đang tải trang quản trị…</div>}
                  >
                    <AdminPage />
                  </Suspense>
                }
              />
              <Route
                path="/account"
                element={
                  <RequireCustomerLogin>
                    <AccountPage />
                  </RequireCustomerLogin>
                }
              />
              <Route path="/staff/login" element={<StaffLoginPage />} />
              <Route
                path="/orders"
                element={
                  <RequireCustomerLogin>
                    <OrdersPage />
                  </RequireCustomerLogin>
                }
              />
              <Route
                path="/orders/:id"
                element={
                  <RequireCustomerLogin>
                    <OrdersPage />
                  </RequireCustomerLogin>
                }
              />
              <Route
                path="/orders/:id/payment"
                element={
                  <RequireCustomerLogin>
                    <PaymentPage />
                  </RequireCustomerLogin>
                }
              />
              <Route
                path="/track-order"
                element={<Navigate to="/orders" replace />}
              />
              <Route
                path="/cart"
                element={
                  <RequireCustomerLogin>
                    <CartPage />
                  </RequireCustomerLogin>
                }
              />
              <Route
                path="/checkout"
                element={
                  <RequireCustomerLogin>
                    <CheckoutPage />
                  </RequireCustomerLogin>
                }
              />
              <Route path="/build" element={<BuildPCPage />} />
              <Route path="/articles" element={<ContentPage />} />
              <Route path="/articles/:slug" element={<ContentPage />} />
              <Route
                path="/favorites"
                element={
                  <RequireCustomerLogin>
                    <ShoppingToolsPage kind="favorites" />
                  </RequireCustomerLogin>
                }
              />
              <Route
                path="/compare"
                element={
                  <RequireCustomerLogin>
                    <ShoppingToolsPage kind="compare" />
                  </RequireCustomerLogin>
                }
              />
              <Route path="/info/:type" element={<InfoPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </RouteBoundary>
      </main>
      {!adminRoute && <Footer />}
      {!adminRoute && !modal && <FloatingSupport key={location.pathname} />}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {modal && <AccountModal key={modal} type={modal} close={closeModal} />}
      <TetWelcomeOffer blocked={adminRoute || Boolean(modal)} />
    </>
  );
}

export { App };
