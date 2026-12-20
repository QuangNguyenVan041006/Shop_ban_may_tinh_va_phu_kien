import { test, expect } from "./fixtures.js";
async function setup(context) {
  await context.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me"))
      return route.fulfill({
        status: 401,
        json: { error: { message: "Login required" } },
      });
    if (path.endsWith("/storefront"))
      return route.fulfill({
        json: {
          data: {
            banners: [],
            deals: [],
            sections: [],
            featuredCategories: [],
          },
        },
      });
    if (path.endsWith("/categories"))
      return route.fulfill({
        json: {
          data: [{ id: "cpu", slug: "cpu", name: "CPU", parentId: null }],
        },
      });
    return route.fulfill({ json: { data: [] } });
  });
}
test("theme persists, syncs across tabs and stays separate from staff routes", async ({
  context,
  page,
}) => {
  await setup(context);
  await page.goto("/");
  await page
    .getByRole("button", { name: "Chuyển sang giao diện tối", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "dark",
  );
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "Chuyển sang giao diện sáng",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  const second = await context.newPage();
  await second.goto("/");
  await second
    .getByRole("button", { name: "Chuyển sang giao diện sáng", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "light",
  );
  await second
    .getByRole("button", { name: "Chuyển sang giao diện tối", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "dark",
  );
  await page.goto("/#/staff/login");
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "light",
  );
  await page.goto("/#/info/support");
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "dark",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("dark search and dropdown text have readable contrast, keyboard toggle works", async ({
  context,
  page,
}) => {
  await setup(context);
  await page.goto("/");
  const toggle = page.getByRole("button", {
    name: "Chuyển sang giao diện tối",
    exact: true,
  });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "dark",
  );
  const contrast = () =>
    page.locator(".search-category-trigger").evaluate((element) => {
      function luminance(color) {
        const values = color
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((v) => {
            const x = Number(v) / 255;
            return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
        return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
      }
      const foreground = luminance(getComputedStyle(element).color),
        background = luminance(
          getComputedStyle(element.closest(".search")).backgroundColor,
        );
      return (
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05)
      );
    });
  await expect.poll(contrast).toBeGreaterThanOrEqual(4.5);
  await page.getByRole("button", { name: /^Danh mục tìm kiếm:/ }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
});
test("theme toggle works in memory when local storage writes are blocked", async ({
  context,
  page,
}) => {
  await setup(context);
  await page.goto("/");
  await page.evaluate(() => {
    Storage.prototype.setItem = function () {
      throw new Error("Blocked");
    };
  });
  await page
    .getByRole("button", { name: "Chuyển sang giao diện tối", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "dark",
  );
  await page
    .getByRole("button", { name: "Chuyển sang giao diện sáng", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-store-theme",
    "light",
  );
});
