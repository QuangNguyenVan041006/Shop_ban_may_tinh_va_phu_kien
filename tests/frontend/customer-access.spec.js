import { test, expect } from "./fixtures.js";

async function setup(page, authenticated = false) {
  const state = { authenticated, writes: 0, registrations: 0, privateCalls: 0 };
  const user = {
    id: "customer",
    name: "Customer",
    email: "customer@example.test",
    permissions: [],
  };
  const product = {
    id: "product",
    slug: "keyboard",
    name: "Keyboard",
    category: { name: "Bàn phím", slug: "ban-phim" },
    brand: { name: "AULA" },
    thumbnail: { url: "/assets/local-catalog-keyboard.webp" },
    description: "Mô tả bàn phím",
    skus: [
      {
        id: "sku",
        code: "KEY-1",
        name: "Default",
        price: 790000,
        active: true,
        availability: "in_stock",
        maxPurchasableQuantity: 5,
        specifications: [],
      },
    ],
  };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me")
      return route.fulfill(
        state.authenticated
          ? { json: { data: user } }
          : {
              status: 401,
              json: {
                error: {
                  code: "UNAUTHENTICATED",
                  message: "Vui lòng đăng nhập.",
                },
              },
            },
      );
    if (path === "/auth/csrf")
      return route.fulfill({ json: { data: { csrfToken: "csrf-test" } } });
    if (path === "/orders")
      return route.fulfill({
        json: {
          data: [],
          meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        },
      });
    if (path === "/auth/register") {
      state.registrations++;
      expect(route.request().postDataJSON().confirmPassword).toBe("abcdef");
      return route.fulfill({ json: { data: { created: true } } });
    }
    if (path === "/auth/login") {
      state.authenticated = true;
      return route.fulfill({ json: { data: user } });
    }
    if (path === "/auth/logout") {
      state.authenticated = false;
      return route.fulfill({ json: { data: { loggedOut: true } } });
    }
    if (
      /^\/(cart|checkout|compare|builds|guest-order-access|favorites)/.test(
        path,
      )
    ) {
      state.privateCalls++;
      if (route.request().method() !== "GET") state.writes++;
      if (!state.authenticated)
        return route.fulfill({
          status: 401,
          json: { error: { message: "Vui lòng đăng nhập." } },
        });
      if (path === "/cart")
        return route.fulfill({
          json: {
            data: {
              id: "cart",
              version: 1,
              subtotal: 790000,
              canCheckout: true,
              items: [
                {
                  id: "item",
                  skuId: "sku",
                  name: "Keyboard",
                  quantity: 1,
                  unitPrice: 790000,
                  lineTotal: 790000,
                  availability: "in_stock",
                  maxPurchasableQuantity: 5,
                },
              ],
            },
          },
        });
      return route.fulfill({ json: { data: [] } });
    }
    if (path === "/products/keyboard")
      return route.fulfill({ json: { data: product } });
    if (path === "/products/keyboard/reviews")
      return route.fulfill({ json: { data: [], meta: { total: 0 } } });
    if (path === "/reviews/eligible")
      return route.fulfill({ json: { data: [] } });
    return route.fulfill({ json: { data: [] } });
  });
  return state;
}

test("guest can browse product but shopping actions prompt login without writing", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/product/keyboard");
  await expect(page.locator(".detail h1")).toHaveText("Keyboard");
  await page.locator(".detail .action-row button").last().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Thêm vào so sánh", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(state.privateCalls).toBe(0);
  expect(
    await page.evaluate(() => localStorage.getItem("pcshop:compare:v1")),
  ).toBeNull();
});

test("direct shopping routes require login before loading private APIs", async ({
  page,
}) => {
  const state = await setup(page);
  for (const route of [
    "/cart",
    "/checkout",
    "/orders",
    "/track-order",
    "/favorites",
    "/compare",
  ]) {
    await page.goto("/#" + route);
    await expect(
      page.getByRole("heading", { name: "Đăng nhập để tiếp tục" }),
    ).toBeVisible();
  }
  expect(state.privateCalls).toBe(0);
});

test("register then login from a prompt returns to the requested cart without an automatic purchase", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/cart");
  await page
    .locator(".login-required-panel")
    .getByRole("button", { name: "Đăng ký", exact: true })
    .click();
  const form = page.getByRole("dialog");
  await form.locator('[name="name"]').fill("Customer");
  await form.locator('[name="email"]').fill("customer@example.test");
  await form.locator('[name="password"]').fill("abcdef");
  await form.locator('[name="confirmPassword"]').fill("abcdef");
  await form.locator('[type="submit"]').click();
  await expect(form.getByRole("status")).toContainText(
    "Tạo tài khoản thành công",
  );
  await form.locator(".account-switch").click();
  await form.locator('[name="email"]').fill("customer@example.test");
  await form.locator('[name="password"]').fill("abcdef");
  await form.locator('[type="submit"]').click();
  await expect(form).not.toBeVisible();
  await expect(page).toHaveURL(/#\/cart$/);
  await expect(page.locator(".cartrow")).toHaveCount(1);
  expect(state.registrations).toBe(1);
  expect(state.writes).toBe(0);
});

test("expired session clears cached cart when returning to the window", async ({
  page,
}) => {
  const state = await setup(page, true);
  await page.goto("/#/cart");
  await expect(page.locator(".cartrow")).toHaveCount(1);
  await expect(page.locator(".cartcount")).toHaveText("1");
  state.authenticated = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".login-required-panel")).toBeVisible();
  await expect(
    page.locator(".login-required-panel [role=alert]"),
  ).toContainText("hết hạn");
  await expect(page.locator(".cartrow")).toHaveCount(0);
  await expect(page.locator(".cartcount")).toHaveText("0");
});

test("legacy tracking link redirects signed-in customers to their own orders", async ({
  page,
}) => {
  await setup(page, true);
  const legacyCalls = [];
  page.on("request", (request) => {
    if (request.url().includes("/guest-order-access"))
      legacyCalls.push(request.url());
  });
  await page.goto("/#/track-order");
  await expect(page).toHaveURL(/#\/orders$/);
  await expect(
    page.getByRole("heading", { name: "Đơn hàng của tôi", exact: true }),
  ).toBeVisible();
  await expect(page.locator("main form")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Tra cứu đơn khách", exact: true }),
  ).toHaveCount(0);
  expect(legacyCalls).toHaveLength(0);
});
