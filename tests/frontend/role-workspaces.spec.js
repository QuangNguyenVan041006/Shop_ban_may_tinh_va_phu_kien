import { test, expect } from "@playwright/test";
import { rolePermissions } from "../../src/backend/database/bootstrap.js";

const headings = {
  owner: "Tổng quan cửa hàng",
  admin: "Điều hành cửa hàng",
  sales: "Bàn làm việc bán hàng",
  warehouse: "Bàn làm việc kho hàng",
  support: "Bàn làm việc chăm sóc khách hàng",
};
const counts = {
  owner: ["5", "1", "6", "21"],
  admin: ["5", "4", "3", "6"],
  sales: ["5", "2", "7", "21"],
  warehouse: ["3", "7", "2", "1"],
  support: ["6", "2", "3", "9"],
};
async function mockRole(page, role, loggedIn = false) {
  const state = {
    loggedIn,
    calls: [],
    user: {
      id: "user-" + role,
      name: "Demo " + role,
      email: role + "@example.test",
      phone: "",
      roles: role === "customer" ? [] : [role],
      permissions: rolePermissions[role] || [],
    },
  };
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname,
      method = route.request().method();
    state.calls.push({ path, method, query: new URLSearchParams(url.search) });
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "role-csrf" } } });
    if (path.endsWith("/auth/login")) {
      state.loggedIn = true;
      return route.fulfill({
        json: { data: { ...state.user, cartMerge: {} } },
      });
    }
    if (
      path.endsWith("/auth/logout") ||
      path.endsWith("/auth/change-password")
    ) {
      state.loggedIn = false;
      return route.fulfill({ json: { data: { message: "Done" } } });
    }
    if (path.endsWith("/auth/me")) {
      if (!state.loggedIn)
        return route.fulfill({
          status: 401,
          json: { error: { message: "Vui lòng đăng nhập" } },
        });
      if (method === "PATCH")
        state.user = { ...state.user, ...route.request().postDataJSON() };
      return route.fulfill({ json: { data: state.user } });
    }
    if (path.endsWith("/admin/access"))
      return state.loggedIn && state.user.permissions.length
        ? route.fulfill({ json: { data: state.user } })
        : route.fulfill({
            status: state.loggedIn ? 403 : 401,
            json: { error: { message: "Bạn không có quyền quản trị" } },
          });
    const requirements = {
      "/admin/orders": "orders.read",
      "/admin/products": "catalog.read",
      "/admin/payments": "payments.reconcile",
      "/admin/service-cases": "support.read",
      "/admin/warehouses": "inventory.read",
      "/admin/inventory": "inventory.read",
      "/admin/payment-settings": "payments.configure",
    };
    const endpoint = path.replace("/api/v1", "");
    if (
      requirements[endpoint] &&
      !state.user.permissions.includes(requirements[endpoint])
    )
      return route.fulfill({
        status: 403,
        json: { error: { message: "Không có quyền" } },
      });
    if (
      [
        "/admin/orders",
        "/admin/products",
        "/admin/payments",
        "/admin/service-cases",
      ].includes(endpoint)
    ) {
      const status = url.searchParams.get("status"),
        pageSize = Number(url.searchParams.get("pageSize")) || 20;
      const total =
        endpoint === "/admin/orders"
          ? { pending: 5, confirmed: 2, packing: 3, shipping: 7 }[status] || 5
          : endpoint === "/admin/products"
            ? status === "draft"
              ? 4
              : 21
            : endpoint === "/admin/payments"
              ? 1
              : {
                  requested: 6,
                  approved: 2,
                  received: 1,
                  repairing: 3,
                  inspected: 2,
                }[status] || 9;
      const data = Array.from({ length: Math.min(pageSize, total) }, (_, i) =>
        endpoint === "/admin/service-cases"
          ? {
              id: "case-" + i,
              kind: "warranty",
              status: status || "requested",
              order: { number: "ORDER-" + i },
              createdAt: "2026-12-19T00:00:00Z",
            }
          : endpoint === "/admin/products"
            ? {
                id: "product-" + i,
                name: "Sản phẩm mẫu",
                slug: "sample",
                status: status || "active",
                category: { name: "CPU" },
                brand: { name: "Demo" },
                skus: [{ price: 100000 }],
              }
            : {
                id: "order-" + i,
                number: "ORDER-" + i,
                status: status || "pending",
                paymentStatus: "pending",
                grandTotal: 100000,
                createdAt: "2026-12-19T00:00:00Z",
              },
      );
      return route.fulfill({
        json: {
          data,
          meta: {
            page: 1,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
          },
        },
      });
    }
    return route.fulfill({
      json: {
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      },
    });
  });
  return state;
}
for (const role of [
  "owner",
  "admin",
  "sales",
  "warehouse",
  "support",
  "customer",
]) {
  test(`login opens the correct workspace for ${role}`, async ({
    page,
  }, info) => {
    const state = await mockRole(page, role);
    await page.goto("/#/account");
    await page
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Email", { exact: true }).fill(state.user.email);
    await dialog.getByLabel("Mật khẩu", { exact: true }).fill("abc123");
    await dialog
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .click();
    if (role === "customer") {
      await expect(page).toHaveURL(/#\/account$/);
      await expect(page.locator(".account-layout")).toBeVisible();
      await expect(page.locator(".admin-workspace")).toHaveCount(0);
      return;
    }
    await expect(page).toHaveURL(/#\/admin$/);
    await expect(
      page.getByRole("heading", { name: headings[role], exact: true }),
    ).toBeVisible();
    await expect(page.locator(".staff-metric strong")).toHaveText(counts[role]);
    await expect(page.locator(".account-layout")).toHaveCount(0);
    const mobile = info.project.name.includes("mobile");
    if (mobile)
      await page
        .getByRole("button", { name: "Mở menu quản trị", exact: true })
        .click();
    const nav = page.getByRole("navigation", {
      name: "Điều hướng quản trị",
      exact: true,
    });
    if (role === "owner")
      await expect(
        nav.getByRole("link", { name: "Cài đặt thanh toán", exact: true }),
      ).toBeVisible();
    else
      await expect(
        nav.getByRole("link", { name: "Cài đặt thanh toán", exact: true }),
      ).toHaveCount(0);
    if (["sales", "support"].includes(role))
      await expect(
        nav.getByRole("link", { name: "Kho hàng", exact: true }),
      ).toHaveCount(0);
    if (role === "support")
      await expect(
        nav.getByRole("link", { name: "Sản phẩm", exact: true }),
      ).toHaveCount(0);
    await nav.getByRole("link", { name: "Hồ sơ của tôi", exact: true }).click();
    await expect(page).toHaveURL(/#\/admin\/profile$/);
    await expect(
      page.getByRole("heading", { name: "Hồ sơ nhân viên", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
      state.user.email,
    );
    await expect(
      page.getByRole("link", { name: "Đơn hàng của tôi", exact: true }),
    ).toHaveCount(0);
    expect(state.calls.some((c) => c.path.endsWith("/addresses"))).toBe(false);
    await page.goto("/#/account");
    await expect(page).toHaveURL(/#\/admin\/profile$/);
    if (["sales", "warehouse", "support"].includes(role))
      expect(state.calls.some((c) => c.path.endsWith("/admin/payments"))).toBe(
        false,
      );
    await page.locator(".admin-user-menu summary").click();
    await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(page).toHaveURL(/#\/staff\/login$/);
    await expect(
      page.getByRole("heading", { name: "Đăng nhập nhân viên", exact: true }),
    ).toBeVisible();
  });
}
test("workspace primary links open the matching order and service-case filters", async ({
  page,
}) => {
  await mockRole(page, "sales", true);
  await page.goto("/#/admin");
  await page
    .getByRole("link", { name: "Mở đơn chờ xác nhận", exact: true })
    .click();
  await expect(
    page.getByLabel("Lọc trạng thái đơn", { exact: true }),
  ).toHaveValue("pending");
  await page.unroute("**/api/v1/**");
  await mockRole(page, "support", true);
  await page.goto("/#/admin");
  await page
    .getByRole("link", { name: "Tiếp nhận yêu cầu mới", exact: true })
    .click();
  await expect(page.getByLabel("Lọc hồ sơ", { exact: true })).toHaveValue(
    "requested",
  );
});
test("staff profile saves update the workspace identity and password changes return to staff login", async ({
  page,
}) => {
  await mockRole(page, "sales", true);
  await page.goto("/#/admin/profile");
  await page
    .getByLabel("Họ và tên", { exact: true })
    .fill("Nhân viên đã cập nhật");
  await page
    .getByRole("button", { name: "Lưu thông tin", exact: true })
    .click();
  await expect(
    page.getByText("Đã lưu thông tin tài khoản.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".admin-user-name")).toHaveText(
    "Nhân viên đã cập nhật",
  );
  const form = page.getByRole("form", { name: "Đổi mật khẩu", exact: true });
  await form.getByLabel("Mật khẩu hiện tại", { exact: true }).fill("abc123");
  await form.getByLabel("Mật khẩu mới", { exact: true }).fill("new123");
  await form
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill("new123");
  await form.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(page).toHaveURL(/#\/staff\/login$/);
  await expect(page.getByText(/Đã đổi mật khẩu thành công/)).toBeVisible();
});
test("staff login screen routes a warehouse employee to inventory workspace", async ({
  page,
}) => {
  await mockRole(page, "warehouse");
  await page.goto("/#/staff/login");
  await page
    .getByLabel("Email công việc", { exact: true })
    .fill("warehouse@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("abc123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/#\/admin$/);
  await expect(
    page.getByRole("heading", { name: "Bàn làm việc kho hàng", exact: true }),
  ).toBeVisible();
});
