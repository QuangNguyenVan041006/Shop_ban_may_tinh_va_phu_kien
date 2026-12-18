import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { createDatabase } from "../../src/backend/database/client.js";
const db = createDatabase(process.env.DATABASE_URL);
test.beforeAll(() => {
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
});
test.afterAll(async () => {
  await db.$disconnect();
});
test("homepage, navigation, search and filters read the real API", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toBeVisible();
  await expect(page.locator(".hero img").first()).toHaveAttribute(
    "src",
    "/assets/development-hero.svg",
  );
  await expect(
    page.getByRole("button", {
      name: "Danh mục mẫu để kiểm tra giao diện",
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize().width);
  const storefront = (
    await (await page.request.get("/api/v1/storefront")).json()
  ).data;
  expect(storefront.sections.length).toBeGreaterThan(0);
  await expect(
    page.getByRole("heading", {
      name: storefront.sections[0].category.name.toUpperCase(),
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("home-api.png"),
    fullPage: true,
  });
  await page.locator(".search input").fill("CPU mẫu");
  await page.locator(".search button").click();
  await expect(page.locator(".listing .product")).toHaveCount(1);
  await expect(page.locator(".listing h3")).toHaveText(
    "CPU mẫu — dữ liệu phát triển",
  );
  await page.getByLabel("Sắp xếp sản phẩm").selectOption("price_desc");
  await page.reload();
  await expect(page.locator(".search input")).toHaveValue("CPU mẫu");
  await expect(page.getByLabel("Sắp xếp sản phẩm")).toHaveValue("price_desc");
  await expect(page.locator(".listing .stock")).toHaveText("Tạm hết hàng");
  await page.locator(".listing .product a").first().click();
  await expect(page.locator(".detail h1")).toHaveText(
    "CPU mẫu — dữ liệu phát triển",
  );
  await expect(
    page.getByRole("button", { name: "MUA NGAY", exact: true }),
  ).toBeDisabled();
});
test("changing database price and stock updates the product screen after reload", async ({
  page,
}) => {
  const sku = await db.sku.findUniqueOrThrow({ where: { code: "DEV-CPU" } });
  const warehouse = await db.warehouse.create({
    data: {
      code: "E2E-" + randomBytes(6).toString("hex"),
      name: "E2E test",
      address: { testOnly: true },
      active: true,
    },
  });
  let balance;
  try {
    await db.sku.update({
      where: { id: sku.id },
      data: { price: 2468000n, compareAtPrice: null },
    });
    balance = await db.inventoryBalance.create({
      data: {
        skuId: sku.id,
        warehouseId: warehouse.id,
        onHand: 4,
        reserved: 1,
      },
    });
    await page.goto("/#/product/dev-cpu");
    await expect(page.locator(".detail .bigprice")).toHaveText("2.468.000 VNĐ");
    await expect(page.locator(".detail .stock")).toContainText("Còn hàng");
    await expect(
      page.getByRole("button", { name: "MUA NGAY", exact: true }),
    ).toBeEnabled();
    await db.sku.update({ where: { id: sku.id }, data: { price: 1222000n } });
    await db.inventoryBalance.update({
      where: { id: balance.id },
      data: { onHand: 0, reserved: 0 },
    });
    await page.reload();
    await expect(page.locator(".detail .bigprice")).toHaveText("1.222.000 VNĐ");
    await expect(page.locator(".detail .stock")).toContainText("Tạm hết hàng");
    await expect(
      page.getByRole("button", { name: "MUA NGAY", exact: true }),
    ).toBeDisabled();
  } finally {
    await db.sku.update({
      where: { id: sku.id },
      data: { price: sku.price, compareAtPrice: sku.compareAtPrice },
    });
    if (balance)
      await db.inventoryBalance.delete({ where: { id: balance.id } });
    await db.warehouse.delete({ where: { id: warehouse.id } });
  }
});
test("a real API failure shows retry and never replaces results with clone fixtures", async ({
  page,
}) => {
  let failed = true;
  await page.route("**/api/v1/products?*", (route) =>
    failed
      ? route.fulfill({
          status: 503,
          json: {
            error: { code: "TEMPORARY", message: "Lỗi kiểm tra kết nối" },
          },
        })
      : route.continue(),
  );
  await page.goto("/#/catalog");
  await expect(
    page.getByRole("heading", { name: "Không tải được sản phẩm" }),
  ).toBeVisible();
  await expect(page.locator(".listing .product")).toHaveCount(0);
  await expect(page.locator('img[src*="250_"]')).toHaveCount(0);
  failed = false;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.locator(".listing .product").first()).toBeVisible();
});
test("a slow obsolete search response cannot overwrite the latest search", async ({
  page,
}) => {
  await page.route("**/api/v1/products?*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("q") === "CPU mẫu") {
      try {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 900));
        await route.fulfill({ response });
      } catch {}
    } else await route.continue();
  });
  await page.goto("/#/catalog");
  await expect(page.locator(".listing .product").first()).toBeVisible();
  const slow = page.waitForRequest(
    (r) =>
      r.url().includes("/api/v1/products?") &&
      new URL(r.url()).searchParams.get("q") === "CPU mẫu",
  );
  await page.locator(".search input").fill("CPU mẫu");
  await page.locator(".search button").click();
  await slow;
  await page.locator(".search input").fill("RAM mẫu");
  await page.locator(".search button").click();
  await expect(page.locator(".listing h3")).toHaveText(
    "RAM mẫu — dữ liệu phát triển",
  );
  await page.waitForTimeout(1100);
  await expect(page.locator(".listing h3")).toHaveText(
    "RAM mẫu — dữ liệu phát triển",
  );
  await expect(
    page.getByRole("heading", { name: "Kết quả tìm kiếm: RAM mẫu" }),
  ).toBeVisible();
});
