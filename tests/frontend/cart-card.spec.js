import { test, expect } from "./fixtures.js";

for (const scenario of ["single", "multiple", "sold-out", "failure"]) {
  test(`catalog add to cart: ${scenario}`, async ({ page }) => {
    const product = {
      id: "product-card",
      slug: "card-product",
      name: "Keyboard demo",
      priceFrom: 850000,
      availability: scenario === "sold-out" ? "out_of_stock" : "in_stock",
      thumbnail: {
        url: "/assets/local-catalog-keyboard.webp",
        alt: "Keyboard demo",
      },
    };
    const sku = {
      id: "sku-card",
      name: "Default",
      price: 850000,
      availability: "in_stock",
      maxPurchasableQuantity: 10,
      specifications: [],
    };
    let writes = 0;
    await page.route("**/api/v1/**", async (route) => {
      const p = new URL(route.request().url()).pathname;
      let data;
      if (p.endsWith("/auth/csrf")) data = { csrfToken: "card-test-token" };
      else if (p.endsWith("/cart/items")) {
        writes++;
        expect(route.request().postDataJSON()).toEqual({
          skuId: "sku-card",
          quantity: 1,
          expectedVersion: 1,
        });
        if (scenario === "failure")
          return route.fulfill({
            status: 409,
            json: { error: { code: "OUT_OF_STOCK", message: "Hết hàng" } },
          });
        data = { version: 2, items: [], subtotal: 850000 };
      } else if (p.endsWith("/cart"))
        data = { version: 1, items: [], subtotal: 0 };
      else if (p.endsWith("/products/card-product"))
        data = {
          ...product,
          images: [],
          skus:
            scenario === "multiple"
              ? [sku, { ...sku, id: "sku-second" }]
              : [sku],
        };
      else if (p.endsWith("/products"))
        return route.fulfill({
          json: {
            data: [product],
            meta: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
          },
        });
      else if (p.endsWith("/auth/me"))
        return route.fulfill({
          json: {
            data: {
              id: "customer",
              name: "Customer",
              email: "customer@example.test",
              permissions: [],
            },
          },
        });
      else data = [];
      return route.fulfill({ json: { data } });
    });
    await page.goto("/#/catalog");
    const button = page.getByRole("button", {
      name: "Thêm vào giỏ: Keyboard demo",
      exact: true,
    });
    if (scenario === "sold-out") {
      await expect(button).toBeDisabled();
      expect(writes).toBe(0);
    } else {
      await expect(button).toBeEnabled();
      await button.click();
      if (scenario === "multiple") {
        await expect(page).toHaveURL(/#\/product\/card-product$/);
        expect(writes).toBe(0);
      } else if (scenario === "failure") {
        await expect(page.locator(".product").getByRole("alert")).toHaveText(
          "Không thêm được sản phẩm. Vui lòng thử lại.",
        );
        await expect(button).toBeEnabled();
        expect(writes).toBe(1);
      } else {
        await expect(page.locator(".product").getByRole("status")).toHaveText(
          "Đã thêm vào giỏ hàng.",
        );
        expect(writes).toBe(1);
      }
    }
  });
}
