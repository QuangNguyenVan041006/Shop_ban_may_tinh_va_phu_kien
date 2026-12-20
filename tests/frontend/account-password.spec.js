import { test, expect } from "./fixtures.js";

test("registration requires matching password confirmation before sending", async ({
  page,
}) => {
  let writes = 0;
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/register")) {
      writes++;
      expect(route.request().postDataJSON()).toEqual({
        name: "Test",
        email: "test@example.test",
        password: "abc123",
        confirmPassword: "abc123",
      });
      return route.fulfill({
        status: 201,
        json: { data: { id: "registered" } },
      });
    }
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "test-csrf" } } });
    return route.fulfill({
      status: 401,
      json: { error: { message: "Guest" } },
    });
  });
  await page.goto("/#/account");
  await page
    .locator(".top-account")
    .getByRole("button", { name: "Đăng ký", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Họ và tên", { exact: true }).fill("Test");
  await dialog.getByLabel("Email", { exact: true }).fill("test@example.test");
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("abc123");
  await dialog.getByLabel("Nhập lại mật khẩu", { exact: true }).fill("abc124");
  await dialog.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Mật khẩu xác nhận không khớp.",
  );
  expect(writes).toBe(0);
  await dialog.getByLabel("Nhập lại mật khẩu", { exact: true }).fill("abc123");
  await dialog.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText(
    "Tạo tài khoản thành công",
  );
  expect(writes).toBe(1);
});

test("account password form validates confirmation, reports incorrect current password and signs out on success", async ({
  page,
}) => {
  let loggedIn = true,
    writes = 0;
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "test-csrf" } } });
    if (path.endsWith("/auth/me"))
      return loggedIn
        ? route.fulfill({
            json: {
              data: {
                id: "user",
                name: "Test",
                email: "test@example.test",
                permissions: [],
              },
            },
          })
        : route.fulfill({ status: 401, json: { error: { message: "Guest" } } });
    if (path.endsWith("/auth/change-password")) {
      writes++;
      const body = route.request().postDataJSON();
      expect(body.newPassword).toBe("new123");
      expect(body.confirmPassword).toBe("new123");
      if (body.currentPassword !== "abc123")
        return route.fulfill({
          status: 400,
          json: {
            error: {
              code: "CURRENT_PASSWORD_INVALID",
              message: "Mật khẩu hiện tại không đúng.",
            },
          },
        });
      loggedIn = false;
      return route.fulfill({ json: { data: { message: "Đã đổi mật khẩu." } } });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto("/#/account");
  await page
    .locator(".account-nav")
    .getByRole("button", { name: "Đổi mật khẩu", exact: true })
    .click();
  const form = page.getByRole("form", { name: "Đổi mật khẩu", exact: true });
  await expect(
    form.getByLabel("Mật khẩu hiện tại", { exact: true }),
  ).toBeFocused();
  await form.getByLabel("Mật khẩu hiện tại", { exact: true }).fill("wrong123");
  await form.getByLabel("Mật khẩu mới", { exact: true }).fill("new123");
  await form
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill("new124");
  await form.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Mật khẩu xác nhận không khớp.",
  );
  expect(writes).toBe(0);
  await form
    .getByLabel("Nhập lại mật khẩu mới", { exact: true })
    .fill("new123");
  await form.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Mật khẩu hiện tại không đúng.",
  );
  await form.getByLabel("Mật khẩu hiện tại", { exact: true }).fill("abc123");
  await form.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã đổi mật khẩu thành công" }),
  ).toContainText("Đã đổi mật khẩu thành công");
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để tiếp tục" }),
  ).toBeVisible();
  expect(writes).toBe(2);
});
