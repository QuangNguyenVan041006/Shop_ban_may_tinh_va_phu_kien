import React, { useState, useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import {
  AdminLayout,
  AdminOverview,
} from "../components/admin/AdminLayout.jsx";
import { UserManagement } from "../components/account/UserManagement.jsx";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { request } from "../services/http.js";
import { PageState } from "../components/common/PageState.jsx";
import { ButtonLink } from "../components/common/Button.jsx";
import { AdminContext, AdminGate } from "../components/admin/AdminCommon.jsx";
import {
  AdminProductsPage,
  AdminProductEditor,
} from "./admin/AdminProductsPage.jsx";
import { AdminTaxonomyPage } from "./admin/AdminTaxonomyPage.jsx";
import { AdminInventoryPage } from "./admin/AdminInventoryPage.jsx";
import { AdminOrdersPage, AdminOrderDetail } from "./admin/AdminOrdersPage.jsx";
import { AdminReportsPage } from "./admin/AdminReportsPage.jsx";
import {
  AdminFulfillmentPage,
  AdminShipmentsPage,
} from "./admin/AdminFulfillmentPage.jsx";
import { AdminAfterSalesPage } from "./admin/AdminAfterSalesPage.jsx";
import { AdminShippingPolicyPage } from "./admin/AdminShippingPolicyPage.jsx";
import { AdminPaymentSettingsPage } from "./admin/AdminPaymentSettingsPage.jsx";
import { AdminPaymentsPage } from "./admin/AdminPaymentsPage.jsx";
import { AdminBankTransfersPage } from "./admin/AdminBankTransfersPage.jsx";
import { AdminPromotionsPage } from "./admin/AdminPromotionsPage.jsx";
import {
  AdminContentPage,
  AdminReviewPage,
} from "./admin/AdminContentPage.jsx";
import { AdminEmailSettingsPage } from "./admin/AdminEmailSettingsPage.jsx";
import { StaffProfilePage } from "./admin/StaffProfilePage.jsx";
const access = async (signal) =>
  (await request("/admin/access", { signal })).data;
export function AdminPage() {
  const r = useAsyncResource(access, "admin-access"),
    [expired, E] = useState(false),
    [profile, setProfile] = useState(null);
  useEffect(() => {
    const stop = () => E(true),
      refresh = () => {
        E(false);
        setProfile(null);
        r.retry();
      };
    const updateProfile = (event) => {
      if (event.detail?.id) setProfile(event.detail);
    };
    window.addEventListener("pcshop:auth-expired", stop);
    window.addEventListener("pcshop:auth-changed", refresh);
    window.addEventListener("pcshop:profile-changed", updateProfile);
    return () => {
      window.removeEventListener("pcshop:auth-expired", stop);
      window.removeEventListener("pcshop:auth-changed", refresh);
      window.removeEventListener("pcshop:profile-changed", updateProfile);
    };
  }, [r.retry]);
  if (r.loading && !expired) return <PageState kind="loading" />;
  if (expired || r.error?.status === 401)
    return (
      <Navigate
        to="/staff/login"
        replace
        state={{
          message: "Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.",
        }}
      />
    );
  if (r.error || expired)
    return (
      <>
        <h1 className="heading">Quản trị cửa hàng</h1>
        <PageState
          kind="error"
          title={
            expired || r.error?.status === 401
              ? "Vui lòng đăng nhập"
              : r.error?.status === 403
                ? "Bạn không có quyền quản trị"
                : "Không tải được quyền truy cập"
          }
          onRetry={() => {
            E(false);
            r.retry();
          }}
        >
          <p>{r.error?.message}</p>
          <ButtonLink to="/account">Tài khoản</ButtonLink>
        </PageState>
      </>
    );
  const user =
    profile?.id === r.data?.id
      ? {
          ...r.data,
          name: profile.name,
          phone: profile.phone,
          email: profile.email,
        }
      : r.data;
  return (
    <AdminContext.Provider value={user}>
      <AdminLayout user={user}>
        <div className="admin-content">
          <Routes>
            <Route path="profile" element={<StaffProfilePage />} />
            {["content", "banners", "deals"].map((kind) => (
              <Route
                key={kind}
                path={kind}
                element={
                  <AdminGate permission="content.write">
                    <AdminContentPage key={kind} kind={kind} />
                  </AdminGate>
                }
              />
            ))}
            <Route
              path="reviews"
              element={
                <AdminGate permission="content.write">
                  <AdminReviewPage />
                </AdminGate>
              }
            />
            <Route
              path="email-settings"
              element={
                <AdminGate permission="email.configure">
                  <AdminEmailSettingsPage />
                </AdminGate>
              }
            />
            <Route
              path="payments"
              element={
                <AdminGate permission="payments.reconcile">
                  <AdminPaymentsPage />
                </AdminGate>
              }
            />
            <Route
              path="payments/:id"
              element={
                <AdminGate permission="payments.reconcile">
                  <AdminPaymentsPage />
                </AdminGate>
              }
            />
            <Route
              path="bank-transfers"
              element={
                <AdminGate permission="payments.reconcile">
                  <AdminBankTransfersPage />
                </AdminGate>
              }
            />
            <Route
              path="promotions"
              element={
                <AdminGate permission="promotions.write">
                  <AdminPromotionsPage />
                </AdminGate>
              }
            />
            <Route
              path="payment-settings"
              element={
                <AdminGate permission="payments.configure">
                  <AdminPaymentSettingsPage />
                </AdminGate>
              }
            />
            <Route
              path="shipments"
              element={
                <AdminGate permission="orders.read">
                  <AdminShipmentsPage />
                </AdminGate>
              }
            />
            <Route
              path="orders/:id/fulfillment"
              element={
                <AdminGate permission="orders.read">
                  <AdminFulfillmentPage />
                </AdminGate>
              }
            />
            <Route
              path="after-sales"
              element={
                <AdminGate permission="support.read">
                  <AdminAfterSalesPage />
                </AdminGate>
              }
            />
            <Route
              path="after-sales/:id"
              element={
                <AdminGate permission="support.read">
                  <AdminAfterSalesPage />
                </AdminGate>
              }
            />
            <Route
              path="shipping-policy"
              element={
                <AdminGate permission="shipping.configure">
                  <AdminShippingPolicyPage />
                </AdminGate>
              }
            />
            <Route index element={<AdminOverview user={user} />} />
            <Route
              path="products"
              element={
                <AdminGate permission="catalog.read">
                  <AdminProductsPage />
                </AdminGate>
              }
            />
            <Route
              path="products/:id"
              element={
                <AdminGate permission="catalog.read">
                  <AdminProductEditor />
                </AdminGate>
              }
            />
            {["categories", "brands", "specifications"].map((kind) => (
              <Route
                key={kind}
                path={kind}
                element={
                  <AdminGate permission="catalog.read">
                    <AdminTaxonomyPage key={kind} kind={kind} />
                  </AdminGate>
                }
              />
            ))}
            <Route
              path="inventory"
              element={
                <AdminGate permission="inventory.read">
                  <AdminInventoryPage />
                </AdminGate>
              }
            />
            <Route
              path="orders"
              element={
                <AdminGate permission="orders.read">
                  <AdminOrdersPage />
                </AdminGate>
              }
            />
            <Route
              path="orders/:id"
              element={
                <AdminGate permission="orders.read">
                  <AdminOrderDetail />
                </AdminGate>
              }
            />
            <Route
              path="reports"
              element={
                <AdminGate permission="reports.read">
                  <AdminReportsPage />
                </AdminGate>
              }
            />
            <Route
              path="users"
              element={
                <AdminGate permission="users.manage">
                  <UserManagement />
                </AdminGate>
              }
            />
            <Route
              path="*"
              element={<PageState title="Không tìm thấy trang quản trị" />}
            />
          </Routes>
        </div>
      </AdminLayout>
    </AdminContext.Provider>
  );
}
