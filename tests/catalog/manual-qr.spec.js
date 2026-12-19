import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { createDatabase } from "../../src/backend/database/client.js";
import { bootstrapRoles } from "../../src/backend/database/bootstrap.js";
import { hashPassword } from "../../src/backend/services/password-service.js";
import { sealPaymentSecrets } from "../../src/backend/services/payment-settings-service.js";
import { getConfig } from "../../src/backend/config/env.js";

const config = getConfig(),
  db = createDatabase(config.DATABASE_URL),
  tag = "manual-qr-" + randomBytes(5).toString("hex");
let owner, buyer, sku, previous;
const manual = {
  mode: "manual",
  enabled: false,
  environment: "production",
  memoPrefix: "PC",
  onlineHoldSeconds: 900,
};
test.beforeAll(async () => {
  expect(new URL(config.DATABASE_URL).pathname).toMatch(/_test$/);
  await db.$transaction(bootstrapRoles);
  for (const kind of ["owner", "buyer"]) {
    const user = await db.user.create({
      data: {
        emailNormalized: kind + tag + "@example.test",
        name: kind,
        passwordHash: await hashPassword("abc123"),
      },
    });
    if (kind === "owner") {
      owner = user;
      const role = await db.role.findUniqueOrThrow({
        where: { code: "owner" },
      });
      await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    } else buyer = user;
  }
  const category = await db.category.create({ data: { name: tag, slug: tag } }),
    brand = await db.brand.create({ data: { name: tag, slug: tag } });
  const product = await db.product.create({
    data: {
      name: tag,
      slug: tag,
      categoryId: category.id,
      brandId: brand.id,
      status: "active",
      skus: {
        create: { code: tag, name: "Default", price: 100000n, active: true },
      },
    },
    include: { skus: true },
  });
  sku = product.skus[0];
  const warehouse = await db.warehouse.create({
    data: { code: tag, name: tag, address: {}, active: true },
  });
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: sku.id, onHand: 10 },
  });
  const policy = {
    version: tag,
    currency: "VND",
    taxMode: "included",
    quoteTtlSeconds: 300,
    codHoldSeconds: 900,
    codMaxAmount: 100000000,
    assemblyFee: 0,
    shippingRates: [{ provinceName: "Hà Nội", fee: 0 }],
  };
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", configuration: policy, testOnly: true },
    update: { configuration: policy, testOnly: true },
  });
  previous = await db.paymentSettings.findUnique({
    where: { code: "current" },
  });
  await db.paymentSettings.upsert({
    where: { code: "current" },
    create: {
      code: "current",
      configuration: manual,
      encryptedSecrets: sealPaymentSecrets(config, {}),
      updatedBy: owner.id,
    },
    update: {
      configuration: manual,
      encryptedSecrets: sealPaymentSecrets(config, {}),
      updatedBy: owner.id,
      version: { increment: 1 },
    },
  });
});
test.afterAll(async () => {
  if (previous)
    await db.paymentSettings.update({
      where: { code: "current" },
      data: {
        configuration: previous.configuration,
        encryptedSecrets: previous.encryptedSecrets,
        updatedBy: previous.updatedBy,
        version: { increment: 1 },
      },
    });
  else
    await db.paymentSettings.deleteMany({
      where: { code: "current", updatedBy: owner.id },
    });
  await db.product.updateMany({
    where: { slug: tag },
    data: { status: "archived" },
  });
  await db.category.updateMany({
    where: { slug: tag },
    data: { active: false },
  });
  await db.$disconnect();
});
async function post(page, path, data) {
  const csrf = (await (await page.request.get("/api/v1/auth/csrf")).json()).data
    .csrfToken;
  const r = await page.request.post("/api/v1" + path, {
    headers: { "X-CSRF-Token": csrf },
    data,
  });
  expect(r.ok(), JSON.stringify(await r.json())).toBeTruthy();
  return (await r.json()).data;
}
test("owner uploads a company QR without API keys; buyer sees it immediately and order remains unpaid", async ({
  page,
  browser,
}) => {
  await db.rateLimitBucket.deleteMany();
  await post(page, "/auth/login", {
    email: owner.emailNormalized,
    password: "abc123",
  });
  await page.goto("/#/admin/payment-settings");
  await page.getByLabel("Chế độ QR", { exact: true }).selectOption("manual");
  await expect(page.getByLabel("API token SePay", { exact: true })).toHaveCount(
    0,
  );
  const png = await sharp({
    create: { width: 300, height: 300, channels: 3, background: "#f8fafc" },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel("Tải ảnh QR công ty", { exact: true })
    .setInputFiles({
      name: "company-qr-test.png",
      mimeType: "image/png",
      buffer: png,
    });
  await expect(page.getByAltText("Ảnh QR công ty đã tải lên")).toBeVisible();
  await page
    .getByRole("checkbox", { name: "Bật hiển thị QR thanh toán", exact: true })
    .check();
  await page
    .getByLabel("Lý do cập nhật cài đặt thanh toán", { exact: true })
    .fill("Test company QR image upload");
  await page
    .getByRole("button", { name: "Lưu cài đặt thanh toán", exact: true })
    .click();
  await expect(
    page.getByText(
      "Đã lưu ảnh QR. Khách có thể chọn QR để xem ảnh thanh toán.",
      { exact: true },
    ),
  ).toBeVisible();
  const saved = (
    await (await page.request.get("/api/v1/admin/payment-settings")).json()
  ).data;
  expect(saved.hasApiToken).toBe(false);
  expect(saved.hasWebhookSecret).toBe(false);
  const key = saved.configuration.qrImageKey;
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: page.viewportSize(),
  });
  const customer = await context.newPage();
  let orderId;
  try {
    await post(customer, "/auth/login", {
      email: buyer.emailNormalized,
      password: "abc123",
    });
    const cart = (await (await customer.request.get("/api/v1/cart")).json())
      .data;
    await post(customer, "/cart/items", {
      skuId: sku.id,
      quantity: 1,
      expectedVersion: cart.version,
    });
    await customer.goto("/#/checkout");
    await customer
      .getByRole("radio", { name: /Thanh toán trước bằng chuyển khoản QR/ })
      .check();
    await expect(
      customer.getByAltText("QR thanh toán của công ty"),
    ).toHaveAttribute("src", key);
    for (const [label, value] of [
      ["Họ và tên", "Khách thử QR"],
      ["Số điện thoại", "0912345678"],
      ["Email nhận thông tin", buyer.emailNormalized],
      ["Địa chỉ nhận hàng tại Hà Nội", "Địa chỉ kiểm thử"],
      ["Phường/xã", "Cầu Giấy"],
    ])
      await customer.getByLabel(label, { exact: true }).fill(value);
    await customer
      .getByRole("button", { name: "Kiểm tra thông tin đặt hàng", exact: true })
      .click();
    const response = customer.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/orders") && r.request().method() === "POST",
    );
    await customer
      .getByRole("button", {
        name: "Tạo đơn và lấy QR thanh toán",
        exact: true,
      })
      .click();
    const orderResponse = await response;
    expect(orderResponse.status()).toBe(201);
    orderId = (await orderResponse.json()).data.id;
    await expect(
      customer.getByAltText(/QR chuyển khoản cho đơn/),
    ).toHaveAttribute("src", key);
    await expect(
      customer.getByText("Chờ cửa hàng kiểm tra thanh toán", { exact: true }),
    ).toBeVisible();
    await expect(
      customer.getByText("Đã nhận thanh toán", { exact: true }),
    ).toHaveCount(0);
    const payment = await db.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment.provider).toBe("manual_qr");
    expect(payment.status).toBe("pending");
    expect(await db.cashEvent.count({ where: { paymentId: payment.id } })).toBe(
      0,
    );
  } finally {
    if (orderId) {
      const order = (
        await (await customer.request.get("/api/v1/orders/" + orderId)).json()
      ).data;
      await post(customer, "/orders/" + orderId + "/cancel", {
        expectedVersion: order.version,
        reason: "Test complete - no real payment",
      });
    }
    await context.close();
  }
});
