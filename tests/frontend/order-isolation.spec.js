import { test, expect } from "./fixtures.js";

async function isolatedOrders(context) {
  const state = { user: "a", holdA: false, release: null, requested: null };
  const users = {
    a: { id: "a", name: "Account A", email: "a@example.test", permissions: [] },
    b: { id: "b", name: "Account B", email: "b@example.test", permissions: [] },
  };
  await context.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me"))
      return route.fulfill(
        state.user
          ? { json: { data: users[state.user] } }
          : {
              status: 401,
              json: { error: { message: "Vui lòng đăng nhập." } },
            },
      );
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "test-token" } } });
    if (path.endsWith("/auth/logout")) {
      state.user = null;
      return route.fulfill({ json: { data: { loggedOut: true } } });
    }
    if (path.endsWith("/auth/login")) {
      state.user = route.request().postDataJSON().email.startsWith("b@")
        ? "b"
        : "a";
      return route.fulfill({ json: { data: users[state.user] } });
    }
    if (path.endsWith("/orders")) {
      const owner = state.user;
      if (owner === "a" && state.holdA) {
        state.requested?.();
        await new Promise((resolve) => {
          state.release = resolve;
        });
      }
      const json = {
        data: [
          {
            id: "order-" + owner,
            number: "ORDER-" + owner.toUpperCase(),
            status: "completed",
            totals: { grandTotal: 1000 },
          },
        ],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      };
      try {
        await route.fulfill({ json });
      } catch {
        /* An obsolete request is expected to be aborted. */
      }
      return;
    }
    return route.fulfill({ json: { data: [] } });
  });
  return state;
}

test("switching account in another tab refreshes both identity and orders", async ({
  context,
  page,
}) => {
  const state = await isolatedOrders(context);
  await page.goto("/#/orders");
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-A", exact: true }),
  ).toBeVisible();
  const other = await context.newPage();
  await other.goto("/#/info/support");
  state.user = "b";
  await other.evaluate(() =>
    localStorage.setItem(
      "pcshop:auth-revision:v1",
      JSON.stringify({ revision: "switch-to-b", reason: "session-changed" }),
    ),
  );
  await expect(page.locator(".orders-account-note")).toContainText(
    "b@example.test",
  );
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-B", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-A", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".top-account")).toContainText("Account B");
});

test("logout then login as another customer replaces the previous order list", async ({
  context,
  page,
}) => {
  await isolatedOrders(context);
  await page.goto("/#/orders");
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-A", exact: true }),
  ).toBeVisible();
  await page.goto("/#/account");
  await page
    .locator(".account-nav")
    .getByRole("button", { name: "Đăng xuất", exact: true })
    .click();
  await expect(page.locator(".login-required-panel")).toBeVisible();
  await page
    .locator(".login-required-panel")
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=email]").fill("b@example.test");
  await dialog.locator("[name=password]").fill("abcdef");
  await dialog.locator("[type=submit]").click();
  await expect(dialog).not.toBeVisible();
  await page.goto("/#/orders");
  await expect(page.locator(".orders-account-note")).toContainText(
    "b@example.test",
  );
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-B", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-A", exact: true }),
  ).toHaveCount(0);
});

test("late order response from the previous account cannot replace current orders", async ({
  context,
  page,
}) => {
  const state = await isolatedOrders(context);
  state.holdA = true;
  const received = new Promise((resolve) => {
    state.requested = resolve;
  });
  const other = await context.newPage();
  await other.goto("/#/info/support");
  await page.goto("/#/orders");
  await received;
  state.user = "b";
  await other.evaluate(() =>
    localStorage.setItem(
      "pcshop:auth-revision:v1",
      JSON.stringify({
        revision: "switch-during-load",
        reason: "session-changed",
      }),
    ),
  );
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-B", exact: true }),
  ).toBeVisible();
  state.release();
  await expect(page.locator(".orders-account-note")).toContainText(
    "b@example.test",
  );
  await expect(
    page.getByRole("heading", { name: "Đơn ORDER-A", exact: true }),
  ).toHaveCount(0);
});
