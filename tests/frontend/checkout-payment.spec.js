import { test, expect } from "./fixtures.js";

for (const scenario of ["missing-policy", "cod", "prepaid-qr", "manual-qr"]) {
  test(`checkout payment options: ${scenario}`, async ({ page }) => {
    let created = 0,
      polls = 0;
    let cart = {
      id: "cart",
      version: 1,
      subtotal: 100000,
      canCheckout: true,
      items: [
        {
          id: "item",
          skuId: "sku",
          name: "Sample keyboard",
          quantity: 1,
          unitPrice: 100000,
          lineTotal: 100000,
          availability: "in_stock",
          maxPurchasableQuantity: 10,
          image: "/assets/local-catalog-keyboard.webp",
        },
      ],
    };
    const manual = scenario === "manual-qr";
    const method = scenario === "prepaid-qr" || manual ? "bank_qr" : "cod";
    await page.route("**/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/auth/me"))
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
      if (path.endsWith("/auth/csrf"))
        return route.fulfill({ json: { data: { csrfToken: "test-csrf" } } });
      if (path.endsWith("/cart"))
        return route.fulfill({ json: { data: cart } });
      if (path.endsWith("/payment-methods"))
        return route.fulfill({
          json: {
            data: {
              cod: scenario !== "missing-policy",
              bank_qr: scenario === "prepaid-qr" || manual,
              qrMode: manual ? "manual" : "sepay",
              qrImageUrl: manual ? "/assets/local-catalog-keyboard.webp" : null,
              checkoutConfigured: scenario !== "missing-policy",
              localDemo: scenario === "cod",
              environment: "sandbox",
            },
          },
        });
      if (path.endsWith("/checkout/quote")) {
        expect(route.request().postDataJSON().paymentMethod).toBe(method);
        return route.fulfill({
          json: {
            data: {
              id: "quote",
              policyVersion: "demo-v1",
              paymentMethod: method,
              expiresAt: new Date(Date.now() + 600000).toISOString(),
              totals: {
                subtotal: 100000,
                shippingFee: 0,
                assemblyFee: 0,
                grandTotal: 100000,
              },
            },
          },
        });
      }
      if (path.endsWith("/orders")) {
        expect(route.request().postDataJSON().paymentMethod).toBe(method);
        created++;
        cart = { ...cart, version: 2, items: [], subtotal: 0 };
        return route.fulfill({
          status: 201,
          json: {
            data: { id: "order", number: "DEMO-ORDER", paymentMethod: method },
          },
        });
      }
      if (path.endsWith("/orders/order/payment")) {
        polls++;
        return route.fulfill({
          json: {
            data: {
              orderNumber: "DEMO-ORDER",
              orderStatus: polls > 1 ? "confirmed" : "pending",
              paymentStatus: polls > 1 ? "paid" : "pending",
              payment: {
                provider: manual ? "manual_qr" : "sepay",
                id: "payment",
                amount: 100000,
                status: polls > 1 ? "paid" : "pending",
                expiresAt: new Date(Date.now() + 600000).toISOString(),
              },
            },
          },
        });
      }
      if (path.endsWith("/orders/order/payment-link"))
        return route.fulfill({
          json: {
            data: {
              qrImageUrl: "/assets/local-catalog-keyboard.webp",
              bankCode: "DEMO",
              accountHolder: "TEST ONLY",
              accountNumber: "0000000000",
              content: "DEMOORDER",
              environment: "sandbox",
            },
          },
        });
      return route.fulfill({ json: { data: [] } });
    });
    await page.goto("/#/checkout");
    const qr = page.getByRole("radio", {
      name: /Thanh toán trước bằng chuyển khoản QR/,
    });
    await expect(qr).toBeVisible();
    if (scenario === "missing-policy") {
      await expect(qr).toBeDisabled();
      await expect(
        page.getByRole("button", { name: "Kiểm tra thông tin đặt hàng" }),
      ).toBeDisabled();
      await expect(
        page.getByText(
          "Cửa hàng chưa hoàn tất cấu hình đặt hàng. Vui lòng thử lại sau.",
          { exact: true },
        ),
      ).toBeVisible();
      expect(created).toBe(0);
      return;
    }
    if (scenario === "cod") {
      await expect(qr).toBeDisabled();
      await expect(
        page.getByText(/Đang sử dụng biểu phí mẫu local/),
      ).toBeVisible();
    } else {
      await qr.check();
      if (manual)
        await expect(
          page.getByAltText("QR thanh toán của công ty"),
        ).toBeVisible();
    }
    await page.getByLabel("Họ và tên", { exact: true }).fill("Người thử");
    await page.getByLabel("Số điện thoại", { exact: true }).fill("0912345678");
    await page
      .getByLabel("Email nhận thông tin", { exact: true })
      .fill("buyer@example.test");
    await page
      .getByLabel("Địa chỉ nhận hàng tại Hà Nội", { exact: true })
      .fill("123 Đường thử");
    await page.getByLabel("Phường/xã", { exact: true }).fill("Cầu Giấy");
    await page
      .getByRole("button", { name: "Kiểm tra thông tin đặt hàng" })
      .click();
    await expect(
      page.getByText("Tổng thanh toán: 100.000 VNĐ", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name:
          scenario === "cod"
            ? "Xác nhận đặt hàng COD"
            : "Tạo đơn và lấy QR thanh toán",
        exact: true,
      })
      .click();
    if (scenario === "cod")
      await expect(
        page.getByRole("heading", { name: "Đã tạo đơn DEMO-ORDER" }),
      ).toBeVisible();
    else {
      await expect(page).toHaveURL(/#\/orders\/order\/payment$/);
      await expect(
        page.getByAltText("QR chuyển khoản cho đơn DEMO-ORDER"),
      ).toBeVisible();
      if (manual) {
        await expect(
          page.getByText("Chờ cửa hàng kiểm tra thanh toán", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByText("Đã nhận thanh toán", { exact: true }),
        ).toHaveCount(0);
      } else
        await expect(
          page.getByText("Đã nhận thanh toán", { exact: true }),
        ).toBeVisible({ timeout: 10000 });
    }
    expect(created).toBe(1);
  });
}
