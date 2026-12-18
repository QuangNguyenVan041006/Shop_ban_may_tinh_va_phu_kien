import { test, expect } from "@playwright/test";
test("production API errors never fall back to fixture products and retry recovers", async ({
  page,
}) => {
  let fail = true;
  await page.route("**/api/v1/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith("/categories") || p.endsWith("/brands"))
      return route.fulfill({ json: { data: [] } });
    return fail
      ? route.fulfill({
          status: 503,
          json: {
            error: {
              code: "UNAVAILABLE",
              message: "Máy chủ đang bảo trì",
              requestId: "test-request",
            },
          },
        })
      : route.fulfill({
          json: {
            data: [],
            meta: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
          },
        });
  });
  await page.goto("/#/catalog");
  await expect(
    page.getByRole("heading", { name: "Không tải được sản phẩm" }),
  ).toBeVisible();
  await expect(page.locator(".listing .product")).toHaveCount(0);
  await expect(page.locator(".development-notice")).toHaveCount(0);
  await expect(page.getByText("Mã yêu cầu: test-request")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy sản phẩm" }),
  ).toBeVisible();
});
test("production sends filters to server and renders canonical product URL", async ({
  page,
}) => {
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    if (
      url.pathname.endsWith("/categories") ||
      url.pathname.endsWith("/brands")
    )
      return route.fulfill({ json: { data: [] } });
    if (url.pathname.endsWith("/auth/me"))
      return route.fulfill({
        status: 401,
        json: { error: { message: "Vui lòng đăng nhập." } },
      });
    expect(url.searchParams.get("sort")).toBe("price_asc");
    expect(url.searchParams.get("page")).toBe("2");
    return route.fulfill({
      json: {
        data: [
          {
            id: "product-1",
            slug: "real-product",
            name: "Sản phẩm từ API",
            priceFrom: 1000000,
            compareAtPrice: null,
            availability: "in_stock",
            thumbnail: {
              url: "/assets/logo_ttgshop-logo-27122025-1.png",
              alt: "Sản phẩm",
            },
          },
        ],
        meta: { page: 2, pageSize: 12, total: 13, totalPages: 2 },
      },
    });
  });
  await page.goto("/#/catalog?sort=price_asc&page=2");
  await expect(page.locator(".listing h3")).toHaveText("Sản phẩm từ API");
  await expect(page.locator(".listing .product a")).toHaveAttribute(
    "href",
    "#/product/real-product",
  );
  await expect(page.locator(".buybutton")).toBeDisabled();
});
test("production login obtains CSRF and reports backend validation errors", async ({
  page,
}) => {
  await page.route("**/api/v1/**", async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "csrf-test" } } });
    if (p.endsWith("/auth/login")) {
      expect(route.request().headers()["x-csrf-token"]).toBe("csrf-test");
      expect(route.request().postDataJSON()).toEqual({
        email: "customer@example.com",
        password: "wrong-password",
      });
      return route.fulfill({
        status: 401,
        json: {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email hoặc mật khẩu không đúng.",
          },
        },
      });
    }
    return route.fulfill({
      json: {
        data: [],
        meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Email", { exact: true }).fill("customer@example.com");
  await d.getByLabel("Mật khẩu", { exact: true }).fill("wrong-password");
  await d.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(d.getByRole("alert")).toHaveText(
    "Email hoặc mật khẩu không đúng.",
  );
  await expect(d).toBeVisible();
});
test("select SKU, cart, quote and retry order with the same idempotency key", async ({
  page,
}) => {
  let cart = {
    id: "cart-1",
    version: 1,
    items: [],
    subtotal: 0,
    currency: "VND",
  };
  let attempts = 0;
  const keys = [];
  await page.route("**/api/v1/**", async (route) => {
    const p = new URL(route.request().url()).pathname,
      method = route.request().method();
    if (p.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "csrf" } } });
    if (p.endsWith("/products/pc-config"))
      return route.fulfill({
        json: {
          data: {
            id: "product-1",
            slug: "pc-config",
            name: "PC cấu hình",
            category: { name: "PC Gaming" },
            brand: { name: "Store" },
            skus: [
              {
                id: "sku-a",
                code: "PC-A",
                name: "RAM 16GB",
                price: 1000000,
                availability: "in_stock",
                warrantyMonths: 36,
                maxPurchasableQuantity: 4,
              },
              {
                id: "sku-b",
                code: "PC-B",
                name: "RAM 32GB",
                price: 2000000,
                availability: "in_stock",
                warrantyMonths: 24,
                maxPurchasableQuantity: 2,
              },
            ],
          },
        },
      });
    if (p.endsWith("/cart")) return route.fulfill({ json: { data: cart } });
    if (p.endsWith("/cart/items") && method === "POST") {
      expect(route.request().postDataJSON()).toEqual({
        skuId: "sku-b",
        quantity: 1,
        expectedVersion: 1,
      });
      cart = {
        ...cart,
        version: 2,
        subtotal: 2000000,
        items: [
          {
            id: "item-b",
            skuId: "sku-b",
            skuCode: "PC-B",
            name: "PC RAM 32GB",
            quantity: 1,
            unitPrice: 2000000,
            lineTotal: 2000000,
            availability: "in_stock",
            maxPurchasableQuantity: 2,
          },
        ],
      };
      return route.fulfill({ json: { data: cart } });
    }
    if (p.endsWith("/checkout/quote")) {
      expect(route.request().postDataJSON().cartVersion).toBe(2);
      return route.fulfill({
        json: {
          data: {
            id: "quote-1",
            expiresAt: new Date(Date.now() + 600000).toISOString(),
            policyVersion: "v1",
            totals: {
              subtotal: 2000000,
              shippingFee: 30000,
              grandTotal: 2030000,
              currency: "VND",
            },
          },
        },
      });
    }
    if (p.endsWith("/orders")) {
      attempts++;
      keys.push(route.request().headers()["idempotency-key"]);
      expect(route.request().postDataJSON().quoteId).toBe("quote-1");
      if (attempts === 1)
        return route.fulfill({
          status: 503,
          json: { error: { code: "TEMPORARY", message: "Thử lại sau" } },
        });
      cart = { ...cart, version: 3, items: [], subtotal: 0 };
      return route.fulfill({
        status: 201,
        json: { data: { id: "order-1", number: "HN0001", status: "pending" } },
      });
    }
    return route.fulfill({
      status: 404,
      json: { error: { message: "Not found" } },
    });
  });
  await page.goto("/#/product/pc-config");
  await page.getByLabel("Phiên bản sản phẩm").selectOption("sku-b");
  await expect(page.locator(".detail .bigprice")).toHaveText("2.000.000 VNĐ");
  await expect(page.locator(".detail .stock")).toContainText("24 tháng");
  await page.getByRole("button", { name: "MUA NGAY", exact: true }).click();
  await expect(page.locator(".cartrow")).toHaveCount(1);
  await page.getByRole("link", { name: "TIẾN HÀNH ĐẶT HÀNG" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Khách Hà Nội");
  await page.getByLabel("Số điện thoại", { exact: true }).fill("0901234567");
  await page
    .getByLabel("Email nhận thông tin", { exact: true })
    .fill("customer@example.test");
  await page
    .getByLabel("Địa chỉ nhận hàng tại Hà Nội")
    .fill("Địa chỉ thử nghiệm");
  await page.getByLabel("Phường/xã", { exact: true }).fill("Phường thử nghiệm");
  await page
    .getByRole("button", { name: "Kiểm tra thông tin đặt hàng" })
    .click();
  await expect(page.getByText("Tổng thanh toán: 2.030.000 VNĐ")).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận đặt hàng COD" }).click();
  await expect(page.getByRole("alert")).toHaveText("Thử lại sau");
  await expect(
    page.getByRole("button", { name: "Xác nhận đặt hàng COD" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận đặt hàng COD" }).click();
  await expect(
    page.getByRole("heading", { name: "Đã tạo đơn HN0001" }),
  ).toBeVisible();
  expect(attempts).toBe(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
});
test("account profile and order screens handle actual API data and logout", async ({
  page,
}) => {
  let authenticated = true;
  let user = {
    id: "user-1",
    name: "Khách hàng",
    email: "customer@example.com",
    phone: "0901234567",
  };
  await page.route("**/api/v1/**", (route) => {
    const p = new URL(route.request().url()).pathname,
      method = route.request().method();
    if (p.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "csrf" } } });
    if (p.endsWith("/auth/logout")) {
      authenticated = false;
      return route.fulfill({ status: 204 });
    }
    if (p.endsWith("/auth/me")) {
      if (!authenticated)
        return route.fulfill({
          status: 401,
          json: { error: { message: "Đăng nhập lại" } },
        });
      if (method === "PATCH")
        user = { ...user, ...route.request().postDataJSON() };
      return route.fulfill({ json: { data: user } });
    }
    if (p.endsWith("/orders/order-1"))
      return route.fulfill({
        json: {
          data: {
            id: "order-1",
            number: "HN001",
            status: "confirmed",
            totals: { grandTotal: 1000000 },
            items: [
              {
                id: "item-1",
                name: "PC đã đặt",
                quantity: 1,
                lineTotal: 1000000,
              },
            ],
          },
        },
      });
    if (p.endsWith("/orders"))
      return route.fulfill({
        json: {
          data: [
            {
              id: "order-1",
              number: "HN001",
              status: "confirmed",
              totals: { grandTotal: 1000000 },
            },
          ],
          meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      });
    return route.fulfill({
      status: 404,
      json: { error: { message: "Not found" } },
    });
  });
  await page.goto("/#/account");
  await page.getByLabel("Họ và tên", { exact: true }).fill("Tên mới");
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(
    page.getByText("Đã lưu thông tin tài khoản.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Đơn hàng của tôi", exact: true })
    .click();
  await page.getByRole("link", { name: "Xem chi tiết" }).click();
  await expect(page.getByText("PC đã đặt × 1")).toBeVisible();
  await page.goto("/#/account");
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue(
    "Tên mới",
  );
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để quản lý tài khoản" }),
  ).toBeVisible();
});
test("failed cart loads show retry instead of pretending empty; guest order lookup verifies first", async ({
  page,
}) => {
  let fail = true;
  await page.route("**/api/v1/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "csrf" } } });
    if (p.endsWith("/cart"))
      return fail
        ? route.fulfill({
            status: 503,
            json: { error: { message: "Không tải được kho giỏ" } },
          })
        : route.fulfill({
            json: { data: { id: "cart", version: 1, items: [], subtotal: 0 } },
          });
    if (p.endsWith("/guest-order-access/request"))
      return route.fulfill({
        status: 202,
        json: { data: { challengeId: "challenge-1" } },
      });
    if (p.endsWith("/guest-order-access/verify")) {
      expect(route.request().postDataJSON()).toEqual({
        challengeId: "challenge-1",
        code: "123456",
      });
      return route.fulfill({
        json: { data: { verified: true, orderId: "order-guest" } },
      });
    }
    if (p.endsWith("/orders/order-guest"))
      return route.fulfill({
        json: {
          data: {
            id: "order-guest",
            number: "GUEST001",
            status: "pending",
            items: [],
            totals: { grandTotal: 20000 },
          },
        },
      });
    return route.fulfill({
      status: 404,
      json: { error: { message: "Not found" } },
    });
  });
  await page.goto("/#/cart");
  await expect(
    page.getByRole("heading", { name: "Không tải được giỏ hàng" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Giỏ hàng đang trống" }),
  ).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Giỏ hàng đang trống" }),
  ).toBeVisible();
  await page.goto("/#/track-order");
  await page.getByLabel("Mã đơn hàng", { exact: true }).fill("GUEST001");
  await page.getByLabel("Email hoặc số điện thoại đặt hàng").fill("0901234567");
  await page
    .getByRole("button", { name: "Gửi mã xác minh", exact: true })
    .click();
  await page.getByLabel("Mã xác minh", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Xác minh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đơn GUEST001", exact: true }),
  ).toBeVisible();
});
