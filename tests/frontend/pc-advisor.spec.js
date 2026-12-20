import { test, expect } from "./fixtures.js";
async function setup(page, authenticated = false, stale = false) {
  const state = { queries: [], writes: [] };
  const recommendation = {
    id: "product",
    slug: "advisor-pc",
    name: "PC Ryzen 7 5700X",
    skuId: "sku-selected",
    price: 16860000,
    availability: "in_stock",
    image: "/assets/hero-gaming-scene.webp",
    facts: { cpu: "Ryzen 7 5700X · 8 nhân", ramGB: 16, ssdGB: 512, gpu: null },
    reasons: [
      "RAM 16 GB (ngưỡng lọc: 16 GB).",
      "Giá nằm trong khoảng ngân sách đã chọn.",
    ],
    warnings: ["GPU chưa được khai báo."],
  };
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace("/api/v1", "");
    if (path === "/auth/me")
      return route.fulfill(
        authenticated
          ? {
              json: {
                data: {
                  id: "customer",
                  name: "Customer",
                  email: "customer@example.test",
                  permissions: [],
                },
              },
            }
          : { status: 401, json: { error: { message: "Login required" } } },
      );
    if (path === "/auth/csrf")
      return route.fulfill({ json: { data: { csrfToken: "test-csrf" } } });
    if (path === "/pc-advisor") {
      state.queries.push(Object.fromEntries(url.searchParams));
      const purpose = url.searchParams.get("purpose"),
        min = Number(url.searchParams.get("minPrice")),
        max = Number(url.searchParams.get("maxPrice"));
      const missing = purpose === "gaming",
        items =
          missing || max < 16860000 || min > 16860000 ? [] : [recommendation];
      return route.fulfill({
        json: {
          data: {
            items,
            meta: {
              total: items.length,
              totalPages: items.length ? 1 : 0,
              page: 1,
              pageSize: 9,
              insufficientDataCount: missing ? 3 : 0,
            },
            criteria: {
              purpose,
              minPrice: min,
              maxPrice: max,
              thresholds: { cores: 4, ramGB: 16, ssdGB: 256 },
            },
            disclaimer: "Gợi ý tham khảo theo thông số đã khai báo.",
          },
        },
      });
    }
    if (path === "/products/advisor-pc")
      return route.fulfill({
        json: {
          data: {
            id: "product",
            slug: "advisor-pc",
            name: recommendation.name,
            images: [],
            skus: [
              {
                id: "sku-cheaper",
                name: "Other",
                price: 12000000,
                availability: "in_stock",
                specifications: [],
              },
              ...(!stale
                ? [
                    {
                      id: "sku-selected",
                      name: "Selected",
                      price: 16860000,
                      availability: "in_stock",
                      specifications: [],
                    },
                  ]
                : []),
            ],
          },
        },
      });
    if (path === "/cart")
      return route.fulfill({
        json: { data: { version: 1, items: [], subtotal: 0 } },
      });
    if (path === "/cart/items") {
      state.writes.push(route.request().postDataJSON());
      return route.fulfill({
        json: { data: { version: 2, items: [], subtotal: 16860000 } },
      });
    }
    return route.fulfill({ json: { data: [] } });
  });
  return state;
}
test("guest sees public recommendations and details; cart still requires login", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/pc-advisor");
  await expect(page.locator(".advisor-card")).toHaveCount(1);
  await expect(page.locator(".advisor-reasons")).toContainText("RAM 16 GB");
  await expect(
    page.getByRole("link", { name: "Xem chi tiết", exact: true }),
  ).toHaveAttribute("href", "#/product/advisor-pc");
  await page
    .getByRole("button", {
      name: "Thêm vào giỏ: PC Ryzen 7 5700X",
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(state.writes).toHaveLength(0);
});
test("invalid budgets do not query; empty and missing-data states explain next steps", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/pc-advisor");
  await expect(page.locator(".advisor-card")).toHaveCount(1);
  const before = state.queries.length;
  await page
    .getByLabel("Ngân sách tối thiểu", { exact: true })
    .fill("26.000.000");
  await page
    .getByRole("button", { name: "Tìm PC phù hợp", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("tối đa");
  expect(state.queries.length).toBe(before);
  await page.getByLabel("Ngân sách tối thiểu", { exact: true }).fill("-1");
  await page
    .getByRole("button", { name: "Tìm PC phù hợp", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("số nguyên");
  expect(state.queries.length).toBe(before);
  await page.getByLabel("Ngân sách tối thiểu", { exact: true }).fill("1");
  await page.getByLabel("Ngân sách tối đa", { exact: true }).fill("2");
  await page
    .getByRole("button", { name: "Tìm PC phù hợp", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Chưa tìm thấy PC phù hợp" }),
  ).toBeVisible();
  await page.getByLabel("Chơi game", { exact: true }).check();
  await page
    .getByLabel("Ngân sách tối thiểu", { exact: true })
    .fill("15.000.000");
  await page.getByLabel("Ngân sách tối đa", { exact: true }).fill("25.000.000");
  await page
    .getByRole("button", { name: "Tìm PC phù hợp", exact: true })
    .click();
  await expect(
    page.getByText("3 sản phẩm trong ngân sách chưa đủ thông số", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.locator(".advisor-card")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
for (const stale of [false, true])
  test(`authenticated add uses the recommended SKU and rechecks availability: stale=${stale}`, async ({
    page,
  }) => {
    const state = await setup(page, true, stale);
    await page.goto("/#/pc-advisor");
    await page
      .getByRole("button", {
        name: "Thêm vào giỏ: PC Ryzen 7 5700X",
        exact: true,
      })
      .click();
    if (stale) {
      await expect(
        page.locator(".advisor-card").getByRole("alert"),
      ).toContainText("hết hàng");
      expect(state.writes).toHaveLength(0);
    } else {
      await expect(
        page.locator(".advisor-card").getByRole("status"),
      ).toHaveText("Đã thêm vào giỏ hàng.");
      expect(state.writes[0]).toEqual({
        skuId: "sku-selected",
        quantity: 1,
        expectedVersion: 1,
      });
    }
  });
