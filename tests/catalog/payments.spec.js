import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import sharp from "sharp";
import { createDatabase } from "../../src/backend/database/client.js";
import { bootstrapRoles } from "../../src/backend/database/bootstrap.js";
import { hashPassword } from "../../src/backend/services/password-service.js";
const db = createDatabase(process.env.DATABASE_URL),
  prefix = "payment-ui-" + randomBytes(5).toString("hex"),
  password = "abc123",
  apiToken = "test-ui-sepay-api-token-never-live",
  webhookSecret = "test-ui-sepay-webhook-secret-at-least-32-characters";
let ownerEmail, buyerEmail, adminEmail, item, warehouse;
test.beforeAll(async () => {
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
  await db.$transaction(bootstrapRoles);
  for (const role of ["owner", "customer", "admin"]) {
    const email = role + prefix + "@example.test",
      u = await db.user.create({
        data: {
          emailNormalized: email,
          name: role,
          passwordHash: await hashPassword(password),
        },
      });
    if (role !== "customer") {
      const r = await db.role.findUniqueOrThrow({ where: { code: role } });
      await db.userRole.create({ data: { userId: u.id, roleId: r.id } });
    }
    if (role === "owner") ownerEmail = email;
    else if (role === "admin") adminEmail = email;
    else buyerEmail = email;
  }
  const c = await db.category.create({ data: { name: prefix, slug: prefix } }),
    b = await db.brand.create({ data: { name: prefix, slug: prefix } }),
    p = await db.product.create({
      data: {
        name: "SePay browser PC " + prefix,
        slug: prefix,
        brandId: b.id,
        categoryId: c.id,
        status: "active",
        skus: {
          create: {
            code: prefix,
            name: "Default",
            price: 100000n,
            active: true,
            warrantyMonths: 12,
          },
        },
      },
      include: { skus: true },
    });
  item = p.skus[0];
  warehouse = await db.warehouse.create({
    data: {
      code: prefix,
      name: prefix,
      address: { line1: "Test" },
      active: true,
    },
  });
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: item.id, onHand: 20 },
  });
  const policy = {
    version: prefix,
    currency: "VND",
    taxMode: "included",
    quoteTtlSeconds: 300,
    codHoldSeconds: 900,
    codMaxAmount: 50000000,
    assemblyFee: 0,
    shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
  };
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", testOnly: true, configuration: policy },
    update: { configuration: policy, testOnly: true },
  });
});
test.beforeEach(() => db.rateLimitBucket.deleteMany());
test.afterAll(async () => {
  await db.product.updateMany({
    where: { slug: prefix },
    data: { status: "archived" },
  });
  await db.category.updateMany({
    where: { slug: prefix },
    data: { active: false },
  });
  const setting = await db.paymentSettings.findUnique({
    where: { code: "current" },
  });
  if (setting)
    await db.paymentSettings.update({
      where: { code: "current" },
      data: { configuration: { ...setting.configuration, enabled: false } },
    });
  await db.$disconnect();
});
async function login(page, email) {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Email", { exact: true }).fill(email);
  await d.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await d.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(d).not.toBeVisible();
  await expect(page).toHaveURL(
    email === buyerEmail ? /#\/account$/ : /#\/admin$/,
  );
}
async function post(page, path, body) {
  const csrf = (await (await page.request.get("/api/v1/auth/csrf")).json()).data
      .csrfToken,
    res = await page.request.post("/api/v1" + path, {
      headers: { "X-CSRF-Token": csrf },
      data: body,
    });
  expect(res.ok(), JSON.stringify(await res.json())).toBeTruthy();
  return (await res.json()).data;
}
const local = (d) => new Date(+d + 7 * 3600000).toISOString().slice(0, 16);
test("owner enters encrypted SePay settings and promotion; customer scans per-order QR and bank webhook updates status automatically", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120000);
  await login(page, ownerEmail);
  await page.goto("/#/admin/payment-settings");
  await expect(
    page.getByRole("heading", {
      name: "Cài đặt thanh toán",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Chế độ QR", { exact: true }).selectOption("sepay");
  for (const [label, value] of [
    ["Mã ngân hàng để tạo QR", "ACB"],
    ["Tên ngân hàng trong webhook SePay", "ACB"],
    ["Số tài khoản nhận tiền", "00012345678"],
    ["Tên chủ tài khoản", "TEST SHOP ONLY"],
    ["Tiền tố nội dung chuyển khoản", "PC"],
    ["Thời hạn giữ hàng thanh toán QR (giây)", "900"],
    ["API token SePay", apiToken],
    ["Secret webhook SePay", webhookSecret],
    ["Lý do cập nhật cài đặt thanh toán", "Cấu hình kiểm thử SePay"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page
    .getByLabel("Môi trường SePay", { exact: true })
    .selectOption("sandbox");
  await page
    .getByLabel("Xác thực webhook", { exact: true })
    .selectOption("hmac");
  await page
    .getByLabel("Bật QR và tự động nhận thanh toán", { exact: true })
    .check();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Lưu cài đặt thanh toán", exact: true })
    .click();
  await expect(
    page.getByText("Đã lưu cài đặt thanh toán. Secret đã được mã hóa.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByLabel("API token SePay", { exact: true })).toHaveValue(
    "",
  );
  await expect(
    page.getByLabel("Secret webhook SePay", { exact: true }),
  ).toHaveValue("");
  const settings = (
    await (await page.request.get("/api/v1/admin/payment-settings")).json()
  ).data;
  expect(settings.hasApiToken).toBe(true);
  expect(JSON.stringify(settings)).not.toContain(apiToken);
  await page.screenshot({
    path: info.outputPath("payment-settings.png"),
    fullPage: true,
  });
  const coupon = "QRUI" + randomBytes(4).toString("hex").toUpperCase();
  await page.goto("/#/admin/promotions");
  await page
    .getByRole("button", { name: "Tạo mã giảm giá", exact: true })
    .click();
  await page.getByLabel("Mã ưu đãi", { exact: true }).fill(coupon);
  await page
    .getByLabel("Tên chương trình", { exact: true })
    .fill("Giảm giá SePay test");
  await page.getByLabel("Loại giảm", { exact: true }).selectOption("percent");
  for (const [label, value] of [
    ["Phần trăm giảm", "10"],
    ["Tiền hàng đủ điều kiện tối thiểu (VND)", "50000"],
    ["Số tiền giảm tối đa (VND)", "20000"],
    ["Tổng lượt áp dụng", "10"],
    ["Lượt tối đa mỗi tài khoản", "1"],
    ["Bắt đầu (giờ Hà Nội)", local(new Date(Date.now() - 3600000))],
    ["Kết thúc (giờ Hà Nội)", local(new Date(Date.now() + 86400000))],
    ["Lý do thay đổi ưu đãi", "Kiểm thử ưu đãi thật trên API"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel("Bật chương trình", { exact: true }).check();
  await page
    .getByRole("button", { name: "Lưu mã giảm giá", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: new RegExp(coupon) }),
  ).toBeVisible();
  const context = await browser.newContext({ viewport: page.viewportSize() }),
    customer = await context.newPage();
  try {
    const qrImage = await sharp({
      create: { width: 300, height: 300, channels: 3, background: "#f1f5f9" },
    })
      .png()
      .toBuffer();
    await customer.route("https://vietqr.app/**", (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: qrImage }),
    );
    await login(customer, buyerEmail);
    let cart = (await (await customer.request.get("/api/v1/cart")).json()).data;
    await post(customer, "/cart/items", {
      expectedVersion: cart.version,
      skuId: item.id,
      quantity: 1,
    });
    await customer.goto("/#/checkout");
    for (const [label, value] of [
      ["Họ và tên", "Khách thanh toán QR"],
      ["Số điện thoại", "0912345678"],
      ["Email nhận thông tin", buyerEmail],
      ["Địa chỉ nhận hàng tại Hà Nội", "Địa chỉ kiểm thử"],
      ["Phường/xã", "Cầu Giấy"],
      ["Tỉnh/thành phố", "Hà Nội"],
      ["Mã giảm giá", coupon],
    ])
      await customer.getByLabel(label, { exact: true }).fill(value);
    await customer
      .getByRole("radio", { name: /Thanh toán trước bằng chuyển khoản QR/ })
      .check();
    await customer
      .getByRole("button", { name: "Kiểm tra thông tin đặt hàng", exact: true })
      .click();
    await expect(
      customer.getByText("Giảm giá: 10.000 VNĐ", { exact: true }),
    ).toBeVisible();
    await customer
      .getByRole("button", {
        name: "Tạo đơn và lấy QR thanh toán",
        exact: true,
      })
      .click();
    await expect(customer).toHaveURL(/#\/orders\/[0-9a-f-]+\/payment$/);
    await expect(
      customer.getByRole("img", { name: /QR chuyển khoản cho đơn/ }),
    ).toBeVisible();
    const orderId = customer.url().split("/orders/")[1].split("/")[0],
      payment = await db.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment.amount).toBe(120000n);
    const qrUrl = await customer
      .getByRole("img", { name: /QR chuyển khoản cho đơn/ })
      .getAttribute("src");
    expect(new URL(qrUrl).searchParams.get("des")).toBe(payment.reference);
    expect(new URL(qrUrl).searchParams.get("amount")).toBe("120000");
    await customer.screenshot({
      path: info.outputPath("payment-qr-test.png"),
      fullPage: true,
    });
    const timestamp = String(Math.floor(Date.now() / 1000)),
      payload = {
        id: randomUUID(),
        gateway: "ACB",
        transactionDate: new Date(Date.now() + 7 * 3600000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
        accountNumber: "00012345678",
        content: "Chuyen tien " + payment.reference,
        transferType: "in",
        transferAmount: 120000,
        referenceCode: "FTUI" + randomBytes(5).toString("hex"),
      },
      raw = JSON.stringify(payload),
      signature =
        "sha256=" +
        createHmac("sha256", webhookSecret)
          .update(timestamp + ".")
          .update(raw)
          .digest("hex"),
      res = await customer.request.post("/api/v1/payment-webhooks/sepay", {
        headers: {
          "Content-Type": "application/json",
          "X-SePay-Timestamp": timestamp,
          "X-SePay-Signature": signature,
        },
        data: raw,
      });
    expect(res.status()).toBe(201);
    await expect(
      customer.getByText("Đã nhận thanh toán", { exact: true }),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      customer.getByRole("img", { name: /QR chuyển khoản cho đơn/ }),
    ).toHaveCount(0);
    expect(
      await db.cashEvent.count({
        where: { paymentId: payment.id, kind: "online_collection" },
      }),
    ).toBe(1);
    await db.rateLimitBucket.deleteMany();
    await page.goto("/#/admin/payments/" + payment.id);
    await expect(page.getByRole("heading", { name: /Đã thu/ })).toBeVisible();
    for (const p of [page, customer])
      expect(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
  } finally {
    await context.close();
  }
});
test("admin without owner permission cannot read or edit payment credentials", async ({
  page,
}) => {
  await login(page, adminEmail);
  await page.goto("/#/admin");
  await expect(
    page.getByRole("link", { name: "Cài đặt thanh toán", exact: true }),
  ).toHaveCount(0);
  await page.goto("/#/admin/payment-settings");
  await expect(
    page.getByRole("heading", {
      name: "Bạn không có quyền truy cập mục này",
      exact: true,
    }),
  ).toBeVisible();
  expect(
    (await page.request.get("/api/v1/admin/payment-settings")).status(),
  ).toBe(403);
});
