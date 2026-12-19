import { test, expect } from "@playwright/test";

const permissions = [
  "catalog.read",
  "catalog.write",
  "orders.read",
  "inventory.read",
  "payments.reconcile",
  "reports.read",
  "content.write",
  "shipping.configure",
  "payments.configure",
  "email.configure",
  "users.manage",
  "support.read",
];
async function mockAdmin(
  page,
  { role = "owner", empty = false, error = false } = {},
) {
  const state = { queries: [], error };
  const user = {
    id: "demo-user",
    name: "Admin",
    email: "admin@example.test",
    roles: [role],
    permissions: role === "owner" ? permissions : ["catalog.read"],
  };
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    if (path.endsWith("/admin/access") || path.endsWith("/auth/me"))
      return route.fulfill({ json: { data: user } });
    if (path.endsWith("/admin/bank-transfers")) {
      state.queries.push(new URLSearchParams(url.search));
      if (state.error)
        return route.fulfill({
          status: 503,
          json: { error: { message: "Không kết nối được ngân hàng" } },
        });
      const pageSize = Number(url.searchParams.get("pageSize")),
        current = Number(url.searchParams.get("page")),
        total = empty ? 0 : 12;
      const rows = Array.from(
        {
          length: Math.min(
            pageSize,
            Math.max(0, total - (current - 1) * pageSize),
          ),
        },
        (_, i) => {
          const index = (current - 1) * pageSize + i;
          return {
            id: "transfer-" + index,
            providerId: "SPY-" + (100 + index),
            referenceCode: "BANK-" + (100 + index),
            transactionDate: "2026-12-19T04:07:00Z",
            content: "Thanh toán đơn hàng mẫu " + index,
            amount: 100000 + index,
            direction: "in",
            status: index % 3 === 0 ? "unmatched" : "accepted",
            bankCode: "DEMO",
            accountNumber: "TEST ONLY",
            payment: {
              order: { id: "order-" + index, number: "OD" + (45831 - index) },
            },
          };
        },
      );
      return route.fulfill({
        json: {
          data: rows,
          meta: {
            page: current,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
            summary: {
              total,
              totalAmount: empty ? 0 : 1200000,
              reconciled: empty ? 0 : 8,
              needsReview: empty ? 0 : 4,
            },
          },
        },
      });
    }
    if (path.endsWith("/admin/products"))
      return route.fulfill({
        json: {
          data: [],
          meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        },
      });
    return route.fulfill({ json: { data: [] } });
  });
  return state;
}

test("admin workspace matches the sidebar design and bank filters, sorting, paging and details work", async ({
  page,
}, info) => {
  const state = await mockAdmin(page);
  await page.goto("/#/admin/bank-transfers");
  await expect(
    page.getByRole("heading", { name: "Giao dịch ngân hàng", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".bank-metric strong")).toHaveText([
    "12",
    "1.200.000 ₫",
    "8",
    "4",
  ]);
  await expect(page.locator(".admin-nav a.active")).toHaveText(
    "Giao dịch ngân hàng",
  );
  const mobile = info.project.name.includes("mobile");
  if (mobile) {
    await expect(page.locator(".admin-sidebar")).toBeHidden();
    await page
      .getByRole("button", { name: "Mở menu quản trị", exact: true })
      .click();
    await expect(page.locator(".admin-sidebar")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".admin-sidebar")).toBeHidden();
  }
  await page.getByRole("button", { name: "Trang 2", exact: true }).click();
  await expect.poll(() => state.queries.at(-1)?.get("page")).toBe("2");
  await page.getByRole("button", { name: "Số tiền", exact: true }).click();
  await expect.poll(() => state.queries.at(-1)?.get("sort")).toBe("amount_asc");
  await expect.poll(() => state.queries.at(-1)?.get("page")).toBe("1");
  await page.getByRole("button", { name: "Số tiền", exact: true }).click();
  await expect
    .poll(() => state.queries.at(-1)?.get("sort"))
    .toBe("amount_desc");
  await page.getByLabel("Tìm giao dịch", { exact: true }).fill("OD45831");
  await page
    .getByLabel("Lọc giao dịch ngân hàng", { exact: true })
    .selectOption("reconciled");
  await page.getByLabel("Từ ngày", { exact: true }).fill("2026-12-01");
  await page.getByLabel("Đến ngày", { exact: true }).fill("2026-12-19");
  await expect
    .poll(() => state.queries.at(-1)?.toString())
    .toContain("to=2026-12-19");
  const last = state.queries.at(-1);
  expect(last.get("q")).toBe("OD45831");
  expect(last.get("status")).toBe("reconciled");
  expect(last.get("from")).toBe("2026-12-01");
  await page
    .getByLabel("Số giao dịch mỗi trang", { exact: true })
    .selectOption("20");
  await expect.poll(() => state.queries.at(-1)?.get("pageSize")).toBe("20");
  await page
    .getByRole("button", {
      name: "Xem chi tiết giao dịch SPY-101",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("region", { name: "Chi tiết giao dịch", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Đóng chi tiết giao dịch", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Lấy giao dịch", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  if (mobile)
    await page
      .getByRole("button", { name: "Mở menu quản trị", exact: true })
      .click();
  await page
    .getByRole("navigation", { name: "Điều hướng quản trị", exact: true })
    .getByRole("link", { name: "Sản phẩm", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Sản phẩm", exact: true }),
  ).toBeVisible();
  if (mobile) {
    await expect(page.locator(".admin-sidebar")).toBeHidden();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
test("bank dashboard shows real empty state, retries errors and hides forbidden navigation", async ({
  page,
}, info) => {
  const state = await mockAdmin(page, { empty: true, error: true });
  await page.goto("/#/admin/bank-transfers");
  await expect(
    page.getByText("Không kết nối được ngân hàng", { exact: true }),
  ).toBeVisible();
  state.error = false;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(
    page.getByText("Chưa có giao dịch ngân hàng", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".bank-metric strong")).toHaveText([
    "0",
    "0 ₫",
    "0",
    "0",
  ]);
  await page.unroute("**/api/v1/**");
  const limited = await mockAdmin(page, { role: "sales" });
  await page.reload();
  await expect(
    page.getByRole("heading", {
      name: "Bạn không có quyền truy cập mục này",
      exact: true,
    }),
  ).toBeVisible();
  if (info.project.name.includes("mobile"))
    await page
      .getByRole("button", { name: "Mở menu quản trị", exact: true })
      .click();
  await expect(
    page
      .getByRole("navigation", { name: "Điều hướng quản trị", exact: true })
      .getByRole("link", { name: "Giao dịch ngân hàng", exact: true }),
  ).toHaveCount(0);
  expect(limited.queries.length).toBe(0);
});
