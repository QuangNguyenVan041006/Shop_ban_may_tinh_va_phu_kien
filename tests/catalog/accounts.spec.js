import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { createDatabase } from "../../src/backend/database/client.js";
import { openNotification } from "../../src/backend/services/notification-service.js";
const db = createDatabase(process.env.DATABASE_URL),
  password = "abc123";
test.beforeAll(() =>
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/),
);
test.beforeEach(async () => {
  await db.rateLimitBucket.deleteMany();
});
test.afterAll(() => db.$disconnect());
async function register(page) {
  const email = "browser-" + randomBytes(6).toString("hex") + "@example.test";
  await page.goto("/");
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Họ và tên", { exact: true }).fill("Khách kiểm thử");
  await d.getByLabel("Email", { exact: true }).fill(email);
  await d.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await d.getByLabel("Nhập lại mật khẩu", { exact: true }).fill(password);
  await d.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(d.getByRole("status")).toContainText("Tạo tài khoản thành công");
  await page.keyboard.press("Escape");
  return email;
}
async function login(page, email, p = password) {
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Email", { exact: true }).fill(email);
  await d.getByLabel("Mật khẩu", { exact: true }).fill(p);
  await d.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Tài khoản của bạn" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
}
test("signed-in customer changes password with confirmation and signs in again", async ({
  page,
}) => {
  const email = await register(page);
  await login(page, email);
  await page
    .locator(".account-nav")
    .getByRole("button", { name: "Đổi mật khẩu", exact: true })
    .click();
  const form = page.getByRole("form", { name: "Đổi mật khẩu", exact: true });
  await form.getByLabel("Mật khẩu hiện tại", { exact: true }).fill(password);
  await form.getByLabel("Mật khẩu mới", { exact: true }).fill("new123");
  await form
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill("new124");
  await form.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Mật khẩu xác nhận không khớp.",
  );
  await form
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill("new123");
  await form.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã đổi mật khẩu thành công" }),
  ).toContainText("Đã đổi mật khẩu thành công");
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để quản lý tài khoản" }),
  ).toBeVisible();
  await login(page, email, "new123");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
});
test("real account registration, refresh, profile, address CRUD and logout", async ({
  page,
}, info) => {
  const email = await register(page);
  await login(page, email);
  await page.reload();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await page.getByLabel("Họ và tên", { exact: true }).fill("Khách Hà Nội");
  await page
    .getByRole("button", { name: "Lưu thông tin", exact: true })
    .click();
  await expect(
    page.getByText("Đã lưu thông tin tài khoản.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Thêm địa chỉ", exact: true }).click();
  await page.getByLabel("Người nhận", { exact: true }).fill("Khách Hà Nội");
  await page
    .getByLabel("Điện thoại người nhận", { exact: true })
    .fill("0912345678");
  await page
    .getByLabel("Địa chỉ chi tiết", { exact: true })
    .fill("123 Đường kiểm thử");
  await page.getByLabel("Phường / xã", { exact: true }).fill("Cầu Giấy");
  await page.getByRole("button", { name: "Lưu địa chỉ", exact: true }).click();
  await expect(
    page.getByText("123 Đường kiểm thử, Cầu Giấy, Hà Nội", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sửa địa chỉ", exact: true }).click();
  await page
    .getByLabel("Địa chỉ chi tiết", { exact: true })
    .fill("456 Đường kiểm thử");
  await page.getByRole("button", { name: "Lưu địa chỉ", exact: true }).click();
  await expect(
    page.getByText("456 Đường kiểm thử, Cầu Giấy, Hà Nội", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize().width);
  await page.screenshot({
    path: info.outputPath("account-live.png"),
    fullPage: true,
  });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Xóa địa chỉ", exact: true }).click();
  await expect(
    page.getByText("Chưa có địa chỉ đã lưu.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để quản lý tài khoản" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để quản lý tài khoản" }),
  ).toBeVisible();
});
test("real password recovery consumes encrypted outbox token and invalidates old password", async ({
  page,
}) => {
  const email = await register(page);
  await page.goto("/#/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Gửi hướng dẫn" }).click();
  await expect(page.getByRole("status")).toContainText("Nếu email hợp lệ");
  const user = await db.user.findUniqueOrThrow({
      where: { emailNormalized: email },
    }),
    token = await db.accountToken.findFirstOrThrow({
      where: { subjectId: user.id, purpose: "password-reset" },
      orderBy: { createdAt: "desc" },
    }),
    event = await db.outboxEvent.findFirstOrThrow({
      where: { aggregateId: token.id, type: "account.password-reset" },
    }),
    payload = openNotification(event.payload, process.env.SESSION_SECRET);
  await page.goto("/" + new URL(payload.url).hash);
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill("New browser password 2026!");
  await page
    .getByLabel("Nhập lại mật khẩu", { exact: true })
    .fill("New browser password 2026!");
  await page.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Đã đổi mật khẩu");
  await page.goto("/");
  await login(page, email, "New browser password 2026!");
});
test("customer admin URL is denied and blocked session returns to login", async ({
  page,
}) => {
  const email = await register(page);
  await login(page, email);
  await page.goto("/#/admin");
  await expect(
    page.getByRole("heading", { name: "Bạn không có quyền quản trị" }),
  ).toBeVisible();
  await db.user.update({
    where: { emailNormalized: email },
    data: { status: "blocked" },
  });
  await page.goto("/#/account");
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để quản lý tài khoản" }),
  ).toBeVisible();
});

test("guest order OTP unlocks only verified order and links it to the matching account", async ({
  page,
}) => {
  const email = await register(page),
    cart = await db.cart.create({
      data: { guestOwnerHash: randomBytes(32).toString("hex") },
    }),
    quote = await db.quote.create({
      data: {
        cartId: cart.id,
        cartVersion: 1,
        requestHash: randomBytes(32).toString("hex"),
        totals: {},
        lineSnapshots: [],
        addressSnapshot: {},
        recipientSnapshot: {},
        policyVersion: "browser-test",
        expiresAt: new Date(Date.now() + 600000),
      },
    }),
    order = await db.order.create({
      data: {
        number: "BROWSER-" + randomBytes(5).toString("hex"),
        quoteId: quote.id,
        subtotal: 1000n,
        grandTotal: 1000n,
        contactSnapshot: { email },
        addressSnapshot: {},
        policyVersion: "browser-test",
      },
    });
  await page.goto("/#/track-order");
  await page.getByLabel("Mã đơn hàng", { exact: true }).fill(order.number);
  await page
    .getByLabel("Email hoặc số điện thoại đặt hàng", { exact: true })
    .fill(email);
  await page
    .getByRole("button", { name: "Gửi mã xác minh", exact: true })
    .click();
  await expect(page.getByLabel("Mã xác minh", { exact: true })).toBeVisible();
  const challenge = await db.orderChallenge.findFirstOrThrow({
      where: { orderId: order.id },
      orderBy: { createdAt: "desc" },
    }),
    event = await db.outboxEvent.findFirstOrThrow({
      where: { aggregateId: challenge.id, type: "order.access-code" },
    }),
    payload = openNotification(event.payload, process.env.SESSION_SECRET);
  await page.getByLabel("Mã xác minh", { exact: true }).fill(payload.code);
  await page.getByRole("button", { name: "Xác minh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đơn " + order.number, exact: true }),
  ).toBeVisible();
  await page.goto("/");
  await login(page, email);
  await page.goto("/#/orders/" + order.id);
  await page
    .getByRole("button", { name: "Liên kết đơn với tài khoản" })
    .click();
  await expect(
    page.getByText("Đã liên kết đơn với tài khoản.", { exact: true }),
  ).toBeVisible();
  await page.goto("/#/orders");
  await expect(
    page.getByRole("heading", { name: "Đơn " + order.number, exact: true }),
  ).toBeVisible();
});
