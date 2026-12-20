import { test, expect } from "./fixtures.js";
import { assessUpgrade } from "../../src/backend/services/upgrade-compatibility.js";
const boardId = "00000000-0000-4000-8000-000000000001";
const boardProfile = {
  type: "mainboard",
  memoryType: "DDR4",
  maxRamModules: 4,
  maxRamGB: 128,
  storageInterfaces: ["SATA", "M.2_NVME"],
};
async function setup(page, authenticated = false) {
  const state = { writes: [], queries: [] };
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
      return route.fulfill({ json: { data: { csrfToken: "upgrade-test" } } });
    if (path === "/builds/options")
      return route.fulfill({
        json: {
          data: [
            {
              id: boardId,
              name: "Mainboard DDR4",
              price: 2000000,
              compatibility: boardProfile,
              maxPurchasableQuantity: 0,
            },
          ],
          meta: { page: 1, totalPages: 1, total: 1 },
        },
      });
    if (path === "/upgrade-advice") {
      const input = Object.fromEntries(url.searchParams);
      state.queries.push(input);
      for (const key of ["usedSlots", "currentRamGB"])
        if (input[key] !== undefined) input[key] = Number(input[key]);
      const ram = {
          type: "ram",
          memoryType: "DDR4",
          formFactor: "DIMM",
          modules: 1,
          capacityGB: 16,
        },
        disk = {
          type: "storage",
          deviceType: "SSD",
          interface: "M.2_NVME",
          capacityGB: 512,
        };
      const rows =
        input.kind === "ram"
          ? [
              { id: "good", name: "RAM DDR4 16GB", profile: ram },
              {
                id: "bad",
                name: "RAM DDR5",
                profile: { ...ram, memoryType: "DDR5" },
              },
              {
                id: "unknown",
                name: "RAM chưa xác minh",
                profile: { type: "ram" },
              },
              { id: "sold", name: "RAM đã hết hàng", profile: ram, out: true },
            ]
          : [
              { id: "disk", name: "SSD NVMe", profile: disk },
              {
                id: "sata",
                name: "SSD SATA",
                profile: { ...disk, interface: "SATA" },
              },
              {
                id: "unknown",
                name: "Ổ chưa xác minh",
                profile: { type: "storage" },
              },
            ];
      const items = rows
        .filter(
          () =>
            Number(input.maxPrice ?? 1e9) >= 1000000 &&
            Number(input.minPrice ?? 0) <= 1000000,
        )
        .map((r) => ({
          id: r.id,
          skuId: r.id,
          slug: r.id,
          name: r.name,
          price: 1000000,
          availability: r.out ? "out_of_stock" : "in_stock",
          image: "/assets/hero-gaming-scene.webp",
          specifications: [
            {
              label: "Chuẩn",
              value: r.profile.memoryType || r.profile.interface,
            },
          ],
          ...assessUpgrade(
            input.boardSkuId ? boardProfile : null,
            r.profile,
            input,
          ),
        }));
      const meta = {
        total: items.length,
        page: 1,
        totalPages: 1,
        compatible: 0,
        unknown: 0,
        incompatible: 0,
      };
      items.forEach((i) => meta[i.status]++);
      return route.fulfill({
        json: {
          data: {
            items,
            meta,
            board: input.boardSkuId ? { name: "Mainboard DDR4" } : null,
            disclaimer: "Kiểm tra theo thông tin đã cung cấp.",
          },
        },
      });
    }
    if (path === "/products/good")
      return route.fulfill({
        json: {
          data: {
            id: "good-product",
            slug: "good",
            name: "RAM DDR4 16GB",
            skus: [
              {
                id: "another",
                name: "Other",
                price: 900000,
                availability: "in_stock",
                specifications: [],
              },
              {
                id: "good",
                name: "Recommended",
                price: 1000000,
                availability: "in_stock",
                specifications: [],
              },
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
        json: { data: { version: 2, items: [], subtotal: 1000000 } },
      });
    }
    return route.fulfill({ json: { data: [] } });
  });
  return state;
}
async function chooseBoard(page) {
  await page
    .getByRole("button", { name: "Chọn Mainboard", exact: true })
    .click();
  await expect(page.locator(".build-select")).toBeEnabled();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chọn", exact: true })
    .click();
  await expect(page.locator(".upgrade-board")).toContainText("Mainboard DDR4");
}
async function ramInput(page) {
  await chooseBoard(page);
  await page
    .getByLabel("Chuẩn DDR đang dùng", { exact: true })
    .selectOption("DDR4");
  await page.getByLabel("RAM hiện tại (GB)", { exact: true }).fill("16");
  await page.getByLabel("Số khe RAM đang dùng", { exact: true }).fill("2");
  await page
    .getByRole("button", { name: "Xem gợi ý nâng cấp", exact: true })
    .click();
}
test("guest may leave data unknown, sees missing-information guidance and login on cart", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/upgrade-advice");
  await expect(page.locator(".upgrade-card")).toHaveCount(4);
  const good = page
    .locator(".upgrade-card")
    .filter({
      has: page.getByRole("heading", { name: "RAM DDR4 16GB", exact: true }),
    });
  await expect(good.locator(".upgrade-status")).toHaveText("Cần kiểm tra thêm");
  await expect(good).toContainText("Chưa chọn mainboard");
  await page.getByText("Cách tìm tên mainboard", { exact: true }).click();
  await expect(page.getByText("msinfo32", { exact: true })).toBeVisible();
  await good
    .getByRole("button", { name: "Thêm vào giỏ: RAM DDR4 16GB", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(state.writes).toHaveLength(0);
});
test("complete RAM inputs distinguish matching, conflicts, unknown and sold-out candidates", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/#/upgrade-advice");
  await ramInput(page);
  const card = (name) =>
    page
      .locator(".upgrade-card")
      .filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(card("RAM DDR4 16GB").locator(".upgrade-status")).toHaveText(
    "Phù hợp theo thông tin đã cung cấp",
  );
  await expect(card("RAM DDR5").locator(".upgrade-status")).toHaveText(
    "Không tương thích",
  );
  await expect(card("RAM DDR5").getByRole("button")).toBeDisabled();
  await expect(card("RAM chưa xác minh").locator(".upgrade-status")).toHaveText(
    "Cần kiểm tra thêm",
  );
  await expect(card("RAM đã hết hàng").getByRole("button")).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("SSD connector/free-port checks, optional price range and invalid inputs", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/upgrade-advice?kind=ssd");
  await chooseBoard(page);
  await page
    .getByLabel("Loại giao tiếp", { exact: true })
    .selectOption("M2_NVME");
  await page
    .getByLabel("Khe/cổng loại này còn trống?", { exact: true })
    .selectOption("yes");
  await page
    .getByRole("button", { name: "Xem gợi ý nâng cấp", exact: true })
    .click();
  const nvme = page
    .locator(".upgrade-card")
    .filter({
      has: page.getByRole("heading", { name: "SSD NVMe", exact: true }),
    });
  await expect(nvme.locator(".upgrade-status")).toHaveText(
    "Phù hợp theo thông tin đã cung cấp",
  );
  const count = state.queries.length;
  await page.getByLabel("Từ (VNĐ)", { exact: true }).fill("2");
  await page.getByLabel("Đến (VNĐ)", { exact: true }).fill("1");
  await page
    .getByRole("button", { name: "Xem gợi ý nâng cấp", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("không hợp lệ");
  expect(state.queries.length).toBe(count);
  await page.getByLabel("Từ (VNĐ)", { exact: true }).fill("0");
  await page
    .getByRole("button", { name: "Xem gợi ý nâng cấp", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Chưa có linh kiện trong bộ lọc này",
      exact: true,
    }),
  ).toBeVisible();
});
test("signed-in customer adds the recommended SKU using the existing cart", async ({
  page,
}) => {
  const state = await setup(page, true);
  await page.goto("/#/upgrade-advice");
  await ramInput(page);
  await page
    .getByRole("button", { name: "Thêm vào giỏ: RAM DDR4 16GB", exact: true })
    .click();
  await expect(page.locator(".upgrade-card").getByRole("status")).toHaveText(
    "Đã thêm vào giỏ hàng.",
  );
  expect(state.writes).toEqual([
    { skuId: "good", quantity: 1, expectedVersion: 1 },
  ]);
});
