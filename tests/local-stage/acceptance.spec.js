import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { stageRoot, readEnv } from "../../scripts/local-stage.js";
test.beforeAll(() => {
  expect(readEnv().APP_ORIGIN).toBe("https://localhost:8443");
});
test("built local HTTPS app has secure cookies, security headers, no exposed secrets and rejects foreign origins", async ({
  page,
  context,
}) => {
  const response = await page.goto("/#/cart");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(response.headers()["x-robots-tag"]).toContain("noindex");
  await expect(
    page.getByRole("heading", { name: "Giỏ hàng đang trống", exact: true }),
  ).toBeVisible();
  const cookie = (await context.cookies()).find(
    (c) => c.name === "__Host-pcshop_session",
  );
  expect(cookie).toBeTruthy();
  expect(cookie.secure).toBe(true);
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe("Lax");
  expect((await page.request.get("/api/v1/health/ready")).status()).toBe(200);
  expect((await page.request.get("/api/v1/ops/summary")).status()).toBe(404);
  expect((await page.request.get("/.env")).status()).toBe(404);
  const denied = await page.request.post("/api/v1/auth/login", {
    headers: { Origin: "https://foreign.invalid" },
    data: { email: "test@example.test", password: "abc123" },
  });
  expect(denied.status()).toBe(403);
  expect(denied.headers()["access-control-allow-origin"]).toBeUndefined();
  await expect(page.locator(".development-notice")).toHaveCount(0);
});
test("guest completes a built HTTPS COD order and cancellation without duplicate allocation", async ({
  page,
}, info) => {
  await page.goto("/#/product/linh-kien-local-01");
  await page.getByRole("button", { name: "MUA NGAY", exact: true }).click();
  await expect(page.locator(".cartrow")).toHaveCount(1);
  await page.getByRole("link", { name: "TIẾN HÀNH ĐẶT HÀNG" }).click();
  await page
    .getByLabel("Họ và tên", { exact: true })
    .fill("Khách kiểm thử local");
  await page.getByLabel("Số điện thoại", { exact: true }).fill("0912345678");
  await page
    .getByLabel("Email nhận thông tin", { exact: true })
    .fill("customer@local.invalid");
  await page
    .getByLabel("Địa chỉ nhận hàng tại Hà Nội")
    .fill("Địa chỉ kiểm thử riêng");
  await page.getByLabel("Phường/xã", { exact: true }).fill("Cầu Giấy");
  await page
    .getByRole("button", { name: "Kiểm tra thông tin đặt hàng", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Đã tạo đơn HN-/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Xem đơn hàng", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Đơn HN-/ })).toBeVisible();
  page.once("dialog", (d) => d.accept("Kết thúc nghiệm thu local"));
  await page.getByRole("button", { name: "Hủy đơn hàng", exact: true }).click();
  await expect(page.getByText("Đã hủy", { exact: true })).toBeVisible();
  await page.screenshot({
    path: info.outputPath("local-cod.png"),
    fullPage: true,
  });
});
test("owner access, persistent media and delayed lazy routes work in the production build", async ({
  page,
}, info) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email", { exact: true }).fill("owner@local.invalid");
  await dialog
    .getByLabel("Mật khẩu", { exact: true })
    .fill(
      fs
        .readFileSync(
          path.join(stageRoot, "secrets/acceptance-password"),
          "utf8",
        )
        .trim(),
    );
  await dialog.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.goto("/#/admin/payment-settings");
  await expect(
    page.getByRole("heading", {
      name: "Cài đặt thanh toán SePay",
      exact: true,
    }),
  ).toBeVisible();
  const csrf = (await (await page.request.get("/api/v1/auth/csrf")).json()).data
      .csrfToken,
    png = await sharp({
      create: { width: 48, height: 24, channels: 3, background: "#256778" },
    })
      .png()
      .toBuffer();
  const upload = await page.request.post("/api/v1/admin/media", {
    headers: {
      "X-CSRF-Token": csrf,
      "Content-Type": "image/png",
      Origin: "https://localhost:8443",
    },
    data: png,
  });
  expect(upload.status()).toBe(201);
  const asset = (await upload.json()).data;
  expect((await page.request.get(asset.storageKey)).status()).toBe(200);
  await page.route("**/BuildPCPage-*.js", async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  await page.goto("/#/build");
  await expect(
    page.getByRole("heading", { name: "Xây dựng cấu hình PC", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("CPU", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toHaveLength(0);
  await page.screenshot({
    path: info.outputPath("local-build.png"),
    fullPage: true,
  });
});
