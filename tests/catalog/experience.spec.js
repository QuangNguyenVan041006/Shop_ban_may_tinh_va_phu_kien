import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { createDatabase } from "../../src/backend/database/client.js";
import { bootstrapRoles } from "../../src/backend/database/bootstrap.js";
import { hashPassword } from "../../src/backend/services/password-service.js";
const db = createDatabase(process.env.DATABASE_URL),
  prefix = "phase9-ui-" + randomBytes(4).toString("hex"),
  password = "Phase nine browser password!";
let owner, buyer, product, sku;
test.beforeAll(async () => {
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
  await db.$transaction(bootstrapRoles);
  for (const role of ["owner", "buyer"]) {
    const user = await db.user.create({
      data: {
        emailNormalized: role + "-" + prefix + "@example.test",
        name: role,
        passwordHash: await hashPassword(password),
      },
    });
    if (role === "owner") {
      const r = await db.role.findUnique({ where: { code: "owner" } });
      await db.userRole.create({ data: { userId: user.id, roleId: r.id } });
      owner = user;
    } else buyer = user;
  }
  const c = await db.category.create({ data: { name: prefix, slug: prefix } }),
    b = await db.brand.create({ data: { name: prefix, slug: prefix } }),
    w = await db.warehouse.create({
      data: {
        code: prefix,
        name: prefix,
        address: { line1: "Test" },
        active: true,
      },
    });
  product = await db.product.create({
    data: {
      name: "CPU " + prefix,
      slug: prefix,
      categoryId: c.id,
      brandId: b.id,
      status: "active",
    },
  });
  sku = await db.sku.create({
    data: {
      productId: product.id,
      code: prefix,
      name: "Test CPU",
      active: true,
      price: 1230000n,
      compatibility: { type: "cpu", socket: "AM5" },
    },
  });
  await db.inventoryBalance.create({
    data: { skuId: sku.id, warehouseId: w.id, onHand: 10 },
  });
});
test.beforeEach(() => db.rateLimitBucket.deleteMany());
test.afterAll(async () => {
  await db.product.update({
    where: { id: product.id },
    data: { status: "archived" },
  });
  await db.$disconnect();
});
async function login(page, user) {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Email", { exact: true }).fill(user.emailNormalized);
  await d.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await d.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(d).not.toBeVisible();
  await expect(page).toHaveURL(/#\/(?:admin|account)$/);
}
test("real Build PC validates missing data, saves private/shared builds and atomically adds current SKU to cart", async ({
  page,
  browser,
}, info) => {
  await login(page, buyer);
  await page.goto("/#/build");
  await page.getByRole("button", { name: "Chọn CPU", exact: true }).click();
  await page.getByLabel("Tìm CPU", { exact: true }).fill(product.name);
  await expect(
    page.locator(".build-option").filter({ hasText: /CPU phase9-ui/ }),
  ).toHaveCount(1);
  await page
    .locator(".build-option")
    .filter({ hasText: /CPU phase9-ui/ })
    .getByRole("button", { name: "Chọn", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Chưa đủ dữ liệu", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".build-total strong")).toHaveText("1.230.000 VNĐ");
  const add = page.getByRole("button", {
    name: "Thêm cấu hình vào giỏ",
    exact: true,
  });
  await expect(add).toBeDisabled();
  await page
    .getByLabel("Tôi đã đọc cảnh báo thiếu thông số", { exact: false })
    .check();
  await add.click();
  await expect(
    page.getByText(
      "Đã thêm toàn bộ cấu hình vào giỏ theo giá và tồn hiện tại.",
    ),
  ).toBeVisible();
  await page
    .getByText("Lưu, chia sẻ và quản lý cấu hình", { exact: true })
    .click();
  await page
    .getByLabel("Tên cấu hình", { exact: true })
    .fill("Build " + prefix);
  await page.getByLabel("Tạo liên kết công khai", { exact: false }).check();
  await page
    .getByRole("button", { name: "Lưu cấu hình vào tài khoản" })
    .click();
  const shared = page
    .locator(".experience-panel a")
    .filter({ hasText: /share=/ });
  await expect(shared).toBeVisible();
  const href = await shared.getAttribute("href");
  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(href);
  await expect(
    publicPage.getByRole("heading", { name: "Chưa đủ dữ liệu", exact: true }),
  ).toBeVisible();
  await expect(publicPage.locator("main")).not.toContainText(
    buyer.emailNormalized,
  );
  await publicContext.close();
  await page
    .getByRole("button", { name: "Ngừng chia sẻ", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Ngừng chia sẻ", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator(".experience-panel li").filter({ hasText: "Build " + prefix }),
  ).toBeVisible();
  expect(
    (
      await page.request.get(
        "/api/v1/builds/shared/" + new URL(href).hash.split("share=")[1],
      )
    ).status(),
  ).toBe(404);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: info.outputPath("build-pc.png"),
    fullPage: true,
  });
});
test("owner edits Build PC profile, publishes safe text content and customer uses favorites/compare/search suggestions", async ({
  page,
}, info) => {
  await login(page, owner);
  await page.goto("/#/admin/products/" + product.id);
  await page
    .getByText("Thông số Build PC: " + sku.code, { exact: true })
    .click();
  await page.getByLabel("Socket", { exact: true }).fill("AM5");
  await page
    .getByLabel("Nguồn thông số / lý do cập nhật")
    .fill("Manufacturer test data");
  await page.getByRole("button", { name: "Lưu thông số Build PC" }).click();
  await expect(
    page.getByText("Thông số Build PC: " + sku.code, { exact: true }),
  ).toBeVisible();
  await page.goto("/#/admin/content");
  await page.getByRole("button", { name: "Thêm mới", exact: true }).click();
  await page.getByLabel("Tiêu đề", { exact: true }).fill("Bài viết " + prefix);
  await page.getByLabel("Đường dẫn", { exact: true }).fill(prefix);
  await page
    .getByLabel("Mô tả ngắn", { exact: true })
    .fill("Nội dung tư vấn kiểm thử");
  await page
    .getByLabel("Nội dung văn bản", { exact: true })
    .fill("<script>window.phase9ScriptRan=true</script>\nNội dung an toàn.");
  await page
    .getByLabel("Thời điểm công bố (giờ máy bạn)")
    .fill("2026-01-01T09:00");
  await page.getByLabel("Bật công bố").check();
  await page
    .getByLabel("Lý do thay đổi", { exact: true })
    .fill("Publish browser test article");
  await page.getByRole("button", { name: "Lưu nội dung", exact: true }).click();
  await expect(page.getByText("Đã lưu.", { exact: true })).toBeVisible();
  await page.goto("/#/articles/" + prefix);
  await expect(
    page.getByRole("heading", { name: "Bài viết " + prefix, exact: true }),
  ).toBeVisible();
  await expect(page.locator(".content-prose")).toContainText("<script>");
  expect(await page.evaluate(() => window.phase9ScriptRan)).toBeUndefined();
  await page.goto("/#/product/" + product.slug);
  await page
    .getByRole("button", { name: "Yêu thích sản phẩm", exact: true })
    .click();
  await expect(
    page.getByText("Đã lưu vào yêu thích.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Thêm vào so sánh", exact: true })
    .click();
  await page.getByRole("link", { name: "Xem so sánh", exact: true }).click();
  await expect(page.locator(".comparison-table")).toContainText(product.name);
  await page.goto("/#/favorites");
  await expect(
    page.locator("main").getByRole("link", { name: product.name, exact: true }),
  ).toBeVisible();
  await page.getByLabel("Từ khóa tìm kiếm", { exact: true }).fill(prefix);
  await expect(
    page
      .getByRole("list", { name: "Sản phẩm gợi ý" })
      .getByRole("link", { name: product.name, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("list", { name: "Sản phẩm gợi ý" })
    .getByRole("link", { name: product.name, exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp("/product/" + prefix));
  await page.screenshot({
    path: info.outputPath("product-experience.png"),
    fullPage: true,
  });
});
test("email settings allow owner to store encrypted credentials without enabling real sending", async ({
  page,
}, info) => {
  await db.emailSettings.deleteMany();
  await login(page, owner);
  await page.goto("/#/admin/email-settings");
  await page
    .getByLabel("Email gửi (tên miền đã xác thực)")
    .fill("shop@example.test");
  await page
    .getByLabel("Resend API key")
    .fill("browser-fake-key-no-real-account");
  await page
    .getByLabel("Lý do thay đổi", { exact: true })
    .fill("Save disabled browser email configuration");
  await page
    .getByRole("button", { name: "Lưu cấu hình email", exact: true })
    .click();
  await expect(
    page.getByText("Đã lưu cấu hình email.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Resend API key")).toHaveValue("");
  await expect(page.getByLabel("Bật gửi email giao dịch")).not.toBeChecked();
  const row = await db.emailSettings.findUnique({ where: { code: "current" } });
  expect(JSON.stringify(row)).not.toContain("browser-fake-key-no-real-account");
  expect(row.configuration.enabled).toBe(false);
  await page.screenshot({
    path: info.outputPath("email-settings.png"),
    fullPage: true,
  });
});
test("guest shopping tools prompt login and never mutate a cart", async ({
  page,
}) => {
  const privateReads = [];
  const writes = [];
  page.on("request", (r) => {
    if (r.url().includes("/reviews/eligible")) privateReads.push(r.url());
    if (r.url().includes("/cart") && r.method() !== "GET") writes.push(r.url());
  });
  await page.goto("/#/product/" + product.slug);
  await page.locator(".experience-panel .action-row button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator(".detail .action-row button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(writes).toHaveLength(0);
  expect(privateReads).toHaveLength(0);
  for (const route of ["/cart"]) {
    await page.goto("/#" + route);
    await expect(page.locator(".login-required-panel")).toBeVisible();
    await expect(page.locator(".cartrow")).toHaveCount(0);
  }
});
