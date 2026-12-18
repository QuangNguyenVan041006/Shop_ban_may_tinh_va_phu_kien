import { test, expect } from "@playwright/test";
test("catalog URL retains filters and returns empty results safely", async ({
  page,
}) => {
  await page.goto("/#/catalog?category=PC%20Gaming&sort=price_desc&page=2");
  await expect(page.locator(".listing .product").first()).toBeVisible();
  await expect(page.getByLabel("Sắp xếp sản phẩm")).toHaveValue("price_desc");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "2", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Khoảng giá", { exact: true }).selectOption("1000000");
  await expect(page).not.toHaveURL(/page=2/);
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy sản phẩm" }),
  ).toBeVisible();
  await expect(page.getByLabel("Khoảng giá", { exact: true })).toHaveValue(
    "1000000",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("account dialog has labels, focus trap, Escape and focus restore", async ({
  page,
}) => {
  await page.goto("/");
  const login = page.getByRole("button", { name: "Đăng nhập", exact: true });
  await login.click();
  const dialog = page.getByRole("dialog", { name: "Đăng nhập" });
  await expect(dialog.getByLabel("Email", { exact: true })).toBeFocused();
  await dialog
    .getByLabel("Email", { exact: true })
    .fill("customer@example.com");
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("example-password");
  await dialog.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("chưa được gửi");
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() =>
      document.querySelector("[role=dialog]").contains(document.activeElement),
    ),
  ).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(login).toBeFocused();
});
test("checkout preserves cart when server is unavailable; invalid data is cleaned", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "pcshop:preview-cart:v1",
      JSON.stringify({ "bad-id": -9, "ttg-1072100401": 2 }),
    ),
  );
  await page.goto("/#/cart");
  await expect(page.locator(".cartrow")).toHaveCount(1);
  await page.getByRole("link", { name: "TIẾN HÀNH ĐẶT HÀNG" }).click();
  await page.getByLabel("Họ và tên", { exact: true }).fill("Khách Hà Nội");
  await page.getByLabel("Số điện thoại", { exact: true }).fill("0901234567");
  await page
    .getByLabel("Địa chỉ nhận hàng tại Hà Nội")
    .fill("Địa chỉ thử nghiệm Hà Nội");
  await page
    .getByRole("button", { name: "Kiểm tra thông tin đặt hàng" })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "giỏ hàng vẫn được giữ nguyên",
  );
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("pcshop:preview-cart:v1")),
    ),
  ).toEqual({ "ttg-1072100401": 2 });
});
test("unknown route and missing product show useful states without runtime errors", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#/unknown");
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy trang" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Về trang chủ", exact: true }).click();
  await expect(page.locator(".hero")).toBeVisible();
  await page.goto("/#/product/not-real");
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy sản phẩm" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("all storefront screens fit the viewport and keep working links", async ({
  page,
}, testInfo) => {
  test.setTimeout(90000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      "pcshop:preview-cart:v1",
      JSON.stringify({ "ttg-1072100401": 2 }),
    ),
  );
  const routes = [
    "/",
    "/catalog",
    "/product/ttg-1072100401",
    "/cart",
    "/checkout",
    "/build",
    "/account",
    "/orders",
    "/track-order",
    "/info/showroom",
    "/info/support",
    "/info/news",
    "/info/policy",
  ];
  for (const path of routes) {
    await page.goto("/#" + path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("main .loading-spinner")).toHaveCount(0);
    const dimensions = await page.evaluate(() => ({
      viewport: innerWidth,
      width: document.documentElement.scrollWidth,
    }));
    expect(dimensions.width, path + " must not overflow").toBeLessThanOrEqual(
      dimensions.viewport,
    );
    await expect(page.locator("main h1,main h2").first()).toBeVisible();
    if (["/", "/checkout", "/product/ttg-1072100401"].includes(path))
      await page.screenshot({
        path: testInfo.outputPath(
          path === "/"
            ? "home.png"
            : path === "/checkout"
              ? "checkout.png"
              : "product.png",
        ),
        fullPage: true,
      });
  }
  expect(errors).toEqual([]);
});
test("build controls have labels and add chosen components; quantity and removal are usable", async ({
  page,
}) => {
  await page.goto("/#/build");
  const cpu = page.getByLabel("CPU", { exact: true });
  await cpu.selectOption({ index: 1 });
  await page
    .getByRole("button", { name: "Thêm cấu hình vào giỏ", exact: true })
    .click();
  await page.goto("/#/cart");
  await expect(page.locator(".cartrow")).toHaveCount(1);
  await page.getByRole("button", { name: /Tăng số lượng/ }).click();
  await expect(page.locator(".quantity output")).toHaveText("2");
  await page.locator(".cartrows").getByRole("button", { name: /Xóa / }).click();
  await expect(
    page.getByRole("heading", { name: "Giỏ hàng đang trống" }),
  ).toBeVisible();
});
test("small phone and tablet layouts do not overflow and menu is keyboard accessible", async ({
  page,
}) => {
  test.setTimeout(60000);
  for (const width of [320, 768, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      "/",
      "/catalog",
      "/product/ttg-1072100401",
      "/build",
    ]) {
      await page.goto("/#" + route);
      await expect(page.locator("main .loading-spinner")).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route + " at " + width,
      ).toBeLessThanOrEqual(width);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".menubtn").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".dropdown")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator(".dropdown .catrow a").first()).toBeFocused();
});
