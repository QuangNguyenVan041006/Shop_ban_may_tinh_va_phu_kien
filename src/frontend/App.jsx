import { PasswordPage } from "./pages/PasswordPage.jsx";
import { AccountPage } from "./pages/AccountPage.jsx";
import { OrdersPage } from "./pages/OrdersPage.jsx";
import { TrackOrderPage } from "./pages/TrackOrderPage.jsx";
import { PaymentPage } from "./pages/PaymentPage.jsx";
import { ContentPage } from "./pages/ContentPage.jsx";
import { ShoppingToolsPage } from "./pages/ShoppingToolsPage.jsx";
import React, { useCallback, lazy, Suspense } from "react";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { useMockData } from "./config/runtime.js";
import { Routes, Route } from "react-router-dom";
import { ScrollToTop } from "./components/common/ScrollToTop.jsx";
import { Header } from "./components/layout/Header.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { CatalogPage } from "./pages/CatalogPage.jsx";
import { ProductDetailPage } from "./pages/ProductDetailPage.jsx";
import { CartPage } from "./pages/CartPage.jsx";
import { CheckoutPage } from "./pages/CheckoutPage.jsx";
import { BuildPCPage } from "./pages/BuildPCPage.jsx";
import { InfoPage } from "./pages/InfoPage.jsx";
import { AccountModal } from "./components/common/AccountModal.jsx";
import { Footer } from "./components/layout/Footer.jsx";
import { useStore } from "./context/StoreContext.jsx";

const AdminPage = lazy(() =>
  import("./pages/AdminPage.jsx").then((module) => ({
    default: module.AdminPage,
  })),
);

function App() {
  const { notice, modal, setModal } = useStore();
  const closeModal = useCallback(() => setModal(""), [setModal]);

  return (
    <>
      <Header />
      <ScrollToTop />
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
      {import.meta.env.DEV && (
        <div className="development-notice">
          {useMockData
            ? "Chế độ mock • Dữ liệu tham khảo, không phải hàng kinh doanh"
            : "Môi trường phát triển • Dữ liệu API cần được kiểm duyệt trước khi mở bán"}
        </div>
      )}
      <main className="wrap" id="main-content" tabIndex={-1}>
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
      </main>
      <Footer />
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
