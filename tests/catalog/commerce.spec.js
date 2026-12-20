import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { createDatabase } from "../../src/backend/database/client.js";
import { hashPassword } from "../../src/backend/services/password-service.js";
const db = createDatabase(process.env.DATABASE_URL),
  key = randomBytes(5).toString("hex");
let category,
  brand,
  warehouse,
  n = 0;
const policy = {
  version: "browser-" + key,
  currency: "VND",
  taxMode: "included",
  quoteTtlSeconds: 300,
  codHoldSeconds: 900,
  codMaxAmount: 50000000,
  assemblyFee: 0,
  shippingRates: [{ provinceName: "Hà Nội", fee: 30000 }],
};
test.beforeAll(async () => {
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
  category = await db.category.create({
    data: { name: "Checkout test", slug: "checkout-" + key },
  });
  brand = await db.brand.create({
    data: { name: "Checkout test", slug: "checkout-" + key },
  });
  warehouse = await db.warehouse.create({
    data: {
      code: "CHECK-" + key,
      name: "Checkout test",
      address: {},
      active: true,
    },
  });
});
test.beforeEach(async ({ page }) => {
  await db.rateLimitBucket.deleteMany();
  await db.checkoutPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", configuration: policy, testOnly: true },
    update: { configuration: policy, testOnly: true },
  });
  const password = "CheckoutPolicyTest@2026";
  const user = await db.user.create({
    data: {
      emailNormalized:
        "checkout-" + randomBytes(8).toString("hex") + "@example.test",
      name: "Checkout test",
      passwordHash: await hashPassword(password),
    },
  });
  const csrf = (await (await page.request.get("/api/v1/auth/csrf")).json()).data
    .csrfToken;
  const signedIn = await page.request.post("/api/v1/auth/login", {
    headers: { "X-CSRF-Token": csrf },
    data: { email: user.emailNormalized, password },
  });
  expect(signedIn.status()).toBe(200);
});
test.afterAll(async () => {
  await db.brand.update({ where: { id: brand.id }, data: { active: false } });
  await db.$disconnect();
});
async function product() {
  const suffix = key + "-" + ++n,
    p = await db.product.create({
      data: {
        name: "PC checkout " + suffix,
        slug: "checkout-" + suffix,
        status: "active",
        categoryId: category.id,
        brandId: brand.id,
        skus: {
          create: {
            code: "CHECK-" + suffix,
            name: "Standard",
            price: 1000000n,
            active: true,
          },
        },
      },
      include: { skus: true },
    }),
    sku = p.skus[0];
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: sku.id, onHand: 5 },
  });
  return { ...sku, slug: p.slug };
}
async function add(page, sku) {
  await page.goto("/#/product/" + sku.slug);
  await page.getByRole("button", { name: "MUA NGAY", exact: true }).click();
  await expect(page.locator(".cartrow")).toHaveCount(1);
  await page.getByRole("link", { name: "TIẾN HÀNH ĐẶT HÀNG" }).click();
}
async function quote(page) {
  await page.getByLabel("Họ và tên", { exact: true }).fill("Khách COD Hà Nội");
  await page.getByLabel("Số điện thoại", { exact: true }).fill("0912345678");
  await page
    .getByLabel("Email nhận thông tin", { exact: true })
    .fill("cod@example.test");
  await page
    .getByLabel("Địa chỉ nhận hàng tại Hà Nội")
    .fill("123 Đường kiểm thử");
  await page.getByLabel("Phường/xã", { exact: true }).fill("Cầu Giấy");
  await page
    .getByRole("button", { name: "Kiểm tra thông tin đặt hàng", exact: true })
    .click();
  await expect(
    page.getByText("Tổng thanh toán: 1.030.000 VNĐ", { exact: true }),
  ).toBeVisible();
}
test("signed-in COD checkout creates real snapshots, clears cart only after confirmation and permits cancellation", async ({
  page,
}, info) => {
  const sku = await product();
  await add(page, sku);
  await quote(page);
  await page
    .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Đã tạo đơn HN-/ }),
  ).toBeVisible();
  const order = await db.order.findFirstOrThrow({
    where: { items: { some: { skuId: sku.id } } },
    orderBy: { createdAt: "desc" },
  });
  expect(order.grandTotal).toBe(1030000n);
  expect(order.paymentStatus).toBe("pending");
  await page.getByRole("link", { name: "Xem đơn hàng", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Đơn " + order.number, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Khách COD Hà Nội", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Phí giao hàng:", { exact: false }),
  ).toContainText("30.000");
  await page.screenshot({
    path: info.outputPath("cod-order.png"),
    fullPage: true,
  });
  page.once("dialog", (d) => d.accept("Đổi nhu cầu mua hàng"));
  await page.getByRole("button", { name: "Hủy đơn hàng", exact: true }).click();
  await expect(page.getByText("Đã hủy", { exact: true })).toBeVisible();
  expect(
    (
      await db.inventoryBalance.findUniqueOrThrow({
        where: {
          warehouseId_skuId: { warehouseId: warehouse.id, skuId: sku.id },
        },
      })
    ).reserved,
  ).toBe(0);
  await page.goto("/#/cart");
  await expect(
    page.getByRole("heading", { name: "Giỏ hàng đang trống", exact: true }),
  ).toBeVisible();
});
test("lost successful order response retries with same key and creates one allocation", async ({
  page,
}) => {
  const sku = await product();
  await add(page, sku);
  await quote(page);
  let first = true;
  const keys = [];
  await page.route("**/api/v1/orders", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push(route.request().headers()["idempotency-key"]);
    if (first) {
      first = false;
      await route.fetch();
      return route.abort("failed");
    }
    return route.continue();
  });
  await page
    .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Không kết nối được máy chủ",
  );
  await page
    .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Đã tạo đơn HN-/ }),
  ).toBeVisible();
  expect(keys.length).toBe(2);
  expect(keys[0]).toBe(keys[1]);
  expect(await db.orderItem.count({ where: { skuId: sku.id } })).toBe(1);
});
test("price change requires explicit replacement quote confirmation", async ({
  page,
}) => {
  const sku = await product();
  await add(page, sku);
  await quote(page);
  await db.sku.update({ where: { id: sku.id }, data: { price: 1200000n } });
  await page
    .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
    .click();
  await expect(
    page.getByText("Tổng thanh toán: 1.230.000 VNĐ", { exact: true }),
  ).toBeVisible();
  expect(await db.orderItem.count({ where: { skuId: sku.id } })).toBe(0);
  await page
    .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Đã tạo đơn HN-/ }),
  ).toBeVisible();
  expect(await db.orderItem.count({ where: { skuId: sku.id } })).toBe(1);
});
