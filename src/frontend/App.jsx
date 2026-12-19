import React, { useCallback, lazy, Suspense } from "react";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { useMockData } from "./config/runtime.js";
import { Routes, Route, useLocation } from "react-router-dom";
import { RouteBoundary } from "./components/common/RouteBoundary.jsx";
import { RouteMetadata } from "./components/common/RouteMetadata.jsx";
import { ScrollToTop } from "./components/common/ScrollToTop.jsx";
import { Header } from "./components/layout/Header.jsx";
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
const TrackOrderPage = lazy(() =>
  import("./pages/TrackOrderPage.jsx").then((m) => ({
    default: m.TrackOrderPage,
  })),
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

function App() {
  const location = useLocation();
  const adminRoute =
    location.pathname === "/admin" ||
    location.pathname.startsWith("/admin/") ||
    location.pathname === "/staff/login";
  const { notice, modal, setModal } = useStore();
  const closeModal = useCallback(() => setModal(""), [setModal]);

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
              <Route path="/account" element={<AccountPage />} />
              <Route path="/staff/login" element={<StaffLoginPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/:id" element={<OrdersPage />} />
              <Route path="/orders/:id/payment" element={<PaymentPage />} />
              <Route path="/track-order" element={<TrackOrderPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/build" element={<BuildPCPage />} />
              <Route path="/articles" element={<ContentPage />} />
              <Route path="/articles/:slug" element={<ContentPage />} />
              <Route
                path="/favorites"
                element={<ShoppingToolsPage kind="favorites" />}
              />
              <Route
                path="/compare"
                element={<ShoppingToolsPage kind="compare" />}
              />
              <Route path="/info/:type" element={<InfoPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </RouteBoundary>
      </main>
      {!adminRoute && <Footer />}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {modal && <AccountModal type={modal} close={closeModal} />}
    </>
  );
}

export { App };
