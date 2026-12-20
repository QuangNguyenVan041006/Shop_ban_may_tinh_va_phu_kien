import { test, expect } from "./fixtures.js";
test("choose, search, reject conflicts, remove and reset build parts", async ({
  page,
}) => {
  const parts = {
    cpu: [
      {
        id: "cpu",
        name: "CPU Alpha",
        price: 2000000,
        compatibility: { type: "cpu", socket: "AM5" },
      },
    ],
    mainboard: [
      {
        id: "board",
        name: "Board AM5",
        price: 3000000,
        compatibility: { type: "mainboard", socket: "AM5" },
      },
      {
        id: "bad",
        name: "Board LGA1700",
        price: 1000000,
        compatibility: { type: "mainboard", socket: "LGA1700" },
      },
    ],
  };
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace("/api/v1", "");
    if (path === "/auth/csrf")
      return route.fulfill({ json: { data: { csrfToken: "test-csrf" } } });
    if (path === "/auth/me")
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
    if (path === "/builds/options") {
      const data = (parts[url.searchParams.get("slot")] || [])
        .filter((p) => p.name.includes(url.searchParams.get("q") || ""))
        .map((p) => ({
          ...p,
          image: "/assets/hero-gaming-scene.webp",
          maxPurchasableQuantity: 5,
        }));
      return route.fulfill({
        json: {
          data,
          meta: { page: 1, pageSize: 30, total: data.length, totalPages: 1 },
        },
      });
    }
    if (path === "/builds/validate") {
      const selection = route.request().postDataJSON().selection;
      const items = Object.entries(selection).map(([slot, id]) => ({
        ...parts[slot].find((p) => p.id === id),
        slot,
        skuId: id,
        image: "/assets/hero-gaming-scene.webp",
      }));
      return route.fulfill({
        json: {
          data: {
            items,
            total: items.reduce((sum, p) => sum + p.price, 0),
            status: "unknown",
            canAdd: true,
            checks: [
              { code: "bios", status: "unknown", reason: "Chưa khai báo BIOS" },
            ],
            disclaimer: "Kiểm tra thông số trước khi lắp.",
          },
        },
      });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto("/#/build");
  await page.getByRole("button", { name: "Chọn CPU", exact: true }).click();
  await page.getByLabel("Tìm CPU", { exact: true }).fill("absent");
  await expect(
    page.getByText("Không tìm thấy linh kiện.", { exact: false }),
  ).toBeVisible();
  await page.getByLabel("Tìm CPU", { exact: true }).fill("Alpha");
  await page.getByRole("button", { name: "Chọn", exact: true }).click();
  await expect(page.locator(".build-total strong")).toHaveText("2.000.000 VNĐ");
  await expect(
    page.getByRole("button", { name: "Thêm cấu hình vào giỏ", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Chọn Mainboard", exact: true })
    .click();
  await expect(page.locator(".build-option")).toHaveCount(1);
  await page.getByLabel("Ẩn linh kiện", { exact: false }).uncheck();
  await expect(page.locator(".build-option")).toHaveCount(2);
  await page.getByLabel("Ẩn linh kiện", { exact: false }).check();
  await page.locator(".build-select").click();
  await expect(page.locator(".build-total strong")).toHaveText("5.000.000 VNĐ");
  await page.getByRole("button", { name: "Bỏ CPU", exact: true }).click();
  await expect(page.locator(".build-total strong")).toHaveText("3.000.000 VNĐ");
  await page
    .getByRole("button", { name: "Làm mới cấu hình", exact: true })
    .click();
  await expect(page.locator(".build-total strong")).toHaveText("0 VNĐ");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
