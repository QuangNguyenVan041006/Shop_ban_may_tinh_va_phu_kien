import { test, expect } from "@playwright/test";
test.use({ actionTimeout: 15000 });
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { createDatabase } from "../../src/backend/database/client.js";
import { bootstrapRoles } from "../../src/backend/database/bootstrap.js";
import { hashPassword } from "../../src/backend/services/password-service.js";
const db = createDatabase(process.env.DATABASE_URL),
  prefix = "admin-ui-" + randomBytes(5).toString("hex"),
  password = "Admin browser password 2026!";
let ownerEmail, warehouseEmail;
test.beforeAll(async () => {
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
  await db.$transaction(bootstrapRoles);
  for (const role of ["owner", "warehouse"]) {
    const email = role + "-" + prefix + "@example.test",
      user = await db.user.create({
        data: {
          emailNormalized: email,
          name: "Admin browser " + role,
          passwordHash: await hashPassword(password),
        },
      }),
      r = await db.role.findUniqueOrThrow({ where: { code: role } });
    await db.userRole.create({ data: { userId: user.id, roleId: r.id } });
    if (role === "owner") ownerEmail = email;
    else warehouseEmail = email;
  }
});
test.beforeEach(async () => {
  await db.rateLimitBucket.deleteMany();
  const policy = {
    version: "admin-browser",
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
test.afterAll(() => db.$disconnect());
test("inline brand creation selects the brand and preserves the product draft", async ({
  page,
}) => {
  const token = randomBytes(4).toString("hex"),
    name = "A Inline keyboard " + token,
    brand = "AULA inline " + token;
  const category = await db.category.create({
    data: { name: "Inline category " + token, slug: "inline-cat-" + token },
  });
  await login(page, ownerEmail);
  await page.goto("/#/admin/products/new");
  const form = page.getByRole("form", { name: "Thông tin sản phẩm" });
  await choose(form, "Danh mục sản phẩm", token, category.name);
  await form.getByLabel("Tên sản phẩm", { exact: true }).fill(name);
  await form
    .getByLabel("Đường dẫn sản phẩm", { exact: true })
    .fill("inline-keyboard-" + token);
  await form
    .getByLabel("Mô tả sản phẩm", { exact: true })
    .fill("Nội dung bàn phím đang nhập cần được giữ nguyên.");
  await form
    .getByLabel("Lý do thay đổi sản phẩm", { exact: true })
    .fill("Create keyboard draft");
  await form
    .getByLabel("Tìm thương hiệu sản phẩm", { exact: true })
    .fill(brand);
  await expect(
    form.getByText("Không tìm thấy kết quả cho “" + brand + "”.", {
      exact: true,
    }),
  ).toBeVisible();
  await form
    .getByRole("button", { name: "Thêm thương hiệu", exact: true })
    .click();
  await expect(
    form.getByLabel("Tên thương hiệu mới", { exact: true }),
  ).toHaveValue(brand);
  await expect(
    form.getByLabel("Đường dẫn thương hiệu mới", { exact: true }),
  ).toHaveValue("aula-inline-" + token);
  await form
    .getByLabel("Lý do thêm thương hiệu", { exact: true })
    .fill("Add keyboard brand");
  await form
    .getByRole("button", { name: "Tạo và chọn thương hiệu", exact: true })
    .click();
  await expect(
    form.getByText("Đã tạo và chọn thương hiệu " + brand + ".", {
      exact: true,
    }),
  ).toBeVisible();
  const row = await db.brand.findUniqueOrThrow({
    where: { slug: "aula-inline-" + token },
  });
  await expect(
    form.getByLabel("Thương hiệu sản phẩm", { exact: true }),
  ).toHaveValue(row.id);
  await expect(form.getByLabel("Tên sản phẩm", { exact: true })).toHaveValue(
    name,
  );
  await expect(form.getByLabel("Mô tả sản phẩm", { exact: true })).toHaveValue(
    "Nội dung bàn phím đang nhập cần được giữ nguyên.",
  );
  await form.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chi tiết sản phẩm", exact: true }),
  ).toBeVisible();
  const product = await db.product.findUniqueOrThrow({
    where: { slug: "inline-keyboard-" + token },
  });
  expect(product.brandId).toBe(row.id);
  expect(product.status).toBe("draft");
});
test("inline brand conflict keeps the product draft and cancellation does not create a brand", async ({
  page,
}) => {
  const token = randomBytes(4).toString("hex"),
    existing = await db.brand.create({
      data: {
        name: "Existing inline " + token,
        slug: "existing-inline-" + token,
        active: true,
      },
    });
  await login(page, ownerEmail);
  await page.goto("/#/admin/products/new");
  const form = page.getByRole("form", { name: "Thông tin sản phẩm" });
  await form
    .getByLabel("Tên sản phẩm", { exact: true })
    .fill("Unchanged keyboard " + token);
  await form
    .getByRole("button", { name: "Thêm thương hiệu", exact: true })
    .click();
  await form
    .getByLabel("Tên thương hiệu mới", { exact: true })
    .fill("Unsaved inline " + token);
  await form
    .getByLabel("Đường dẫn thương hiệu mới", { exact: true })
    .fill(existing.slug);
  await form
    .getByLabel("Lý do thêm thương hiệu", { exact: true })
    .fill("Duplicate slug test");
  await form
    .getByRole("button", { name: "Tạo và chọn thương hiệu", exact: true })
    .click();
  await expect(form.getByRole("alert")).toContainText(
    "Đường dẫn thương hiệu đã tồn tại",
  );
  await expect(form.getByLabel("Tên sản phẩm", { exact: true })).toHaveValue(
    "Unchanged keyboard " + token,
  );
  await expect(
    form.getByLabel("Thương hiệu sản phẩm", { exact: true }),
  ).toHaveValue("");
  await form
    .getByRole("button", { name: "Hủy thêm thương hiệu", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  expect(
    await db.brand.count({ where: { name: "Unsaved inline " + token } }),
  ).toBe(0);
  await expect(
    form.getByRole("button", { name: "Tạo và chọn thương hiệu", exact: true }),
  ).toHaveCount(0);
});
test("product slug conflict shows the existing product and corrected draft is discoverable in admin", async ({
  page,
}) => {
  const token = randomBytes(4).toString("hex"),
    name = "Bàn phím AULA F75 " + token;
  const category = await db.category.create({
      data: {
        name: "Draft keyboard " + token,
        slug: "draft-keyboard-cat-" + token,
      },
    }),
    brand = await db.brand.create({
      data: { name: "Draft AULA " + token, slug: "draft-aula-" + token },
    });
  const existing = await db.product.create({
    data: {
      name: "Existing laptop " + token,
      slug: "existing-laptop-" + token,
      description: "Do not overwrite",
      categoryId: category.id,
      brandId: brand.id,
      status: "draft",
    },
  });
  await login(page, ownerEmail);
  await page.goto("/#/admin/products/new");
  const form = page.getByRole("form", { name: "Thông tin sản phẩm" });
  await choose(form, "Danh mục sản phẩm", token, category.name);
  await choose(form, "Thương hiệu sản phẩm", token, brand.name);
  await form.getByLabel("Tên sản phẩm", { exact: true }).fill(name);
  await expect(
    form.getByLabel("Đường dẫn sản phẩm", { exact: true }),
  ).toHaveValue("ban-phim-aula-f75-" + token);
  await form
    .getByLabel("Đường dẫn sản phẩm", { exact: true })
    .fill(existing.slug);
  await form
    .getByLabel("Mô tả sản phẩm", { exact: true })
    .fill("Keep keyboard description after conflict");
  await form
    .getByLabel("Lý do thay đổi sản phẩm", { exact: true })
    .fill("Create draft keyboard");
  await form.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(existing.name);
  await expect(
    page.getByRole("link", {
      name: "Mở sản phẩm đang dùng đường dẫn này",
      exact: true,
    }),
  ).toHaveAttribute("href", "#/admin/products/" + existing.id);
  await expect(form.getByLabel("Tên sản phẩm", { exact: true })).toHaveValue(
    name,
  );
  expect(await db.product.count({ where: { name } })).toBe(0);
  await form
    .getByLabel("Đường dẫn sản phẩm", { exact: true })
    .fill("keyboard-fixed-" + token);
  await form.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chi tiết sản phẩm", exact: true }),
  ).toBeVisible();
  const saved = await db.product.findUniqueOrThrow({
    where: { slug: "keyboard-fixed-" + token },
  });
  expect(saved.status).toBe("draft");
  expect(
    (await page.request.get("/api/v1/products/" + saved.slug)).status(),
  ).toBe(404);
  await page.goto("/#/admin/products?status=draft&q=" + saved.slug);
  await expect(
    page.locator("tbody tr").filter({ hasText: name }),
  ).toBeVisible();
  await expect(page.getByLabel("Trạng thái", { exact: true })).toHaveValue(
    "draft",
  );
  await page.reload();
  await expect(
    page.locator("tbody tr").filter({ hasText: name }),
  ).toBeVisible();
  await page.getByLabel("Trạng thái", { exact: true }).selectOption("active");
  await expect(
    page.getByText(
      "Không có sản phẩm phù hợp. Thử xóa từ khóa hoặc chọn trạng thái “Tất cả”.",
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByRole("link", { name: "Xóa bộ lọc", exact: true }).click();
  await expect(page.getByLabel("Tìm sản phẩm", { exact: true })).toHaveValue(
    "",
  );
  await expect(
    page.locator("tbody tr").filter({ hasText: name }),
  ).toBeVisible();
  expect(
    (await db.product.findUniqueOrThrow({ where: { id: existing.id } }))
      .description,
  ).toBe("Do not overwrite");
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
  await expect(page).toHaveURL(/#\/account$/);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
}
async function choose(scope, label, search, option) {
  await scope
    .getByLabel("Tìm " + label.toLowerCase(), { exact: true })
    .fill(search);
  await expect(
    scope
      .getByLabel(label, { exact: true })
      .getByRole("option", { name: option, exact: true }),
  ).toHaveCount(1);
  await scope
    .getByLabel(label, { exact: true })
    .selectOption({ label: option });
}
async function confirmClick(page, button) {
  page.once("dialog", (d) => d.accept());
  await button.click();
}
test("owner creates saleable product, uploads image, stocks warehouse and completes a real COD order through admin UI", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120000);
  const token = randomBytes(4).toString("hex"),
    name = "A Admin PC " + token,
    category = "A Admin category " + token,
    brand = "A Admin brand " + token,
    slug = "admin-ui-product-" + token,
    skuCode = "ADMINUI-" + token,
    warehouseCode = "ADMINWH-" + token;
  await login(page, ownerEmail);
  await page.goto("/#/admin/categories");
  await page
    .getByRole("button", { name: "Thêm danh mục", exact: true })
    .click();
  await page.getByLabel("Tên", { exact: true }).fill(category);
  await page
    .getByLabel("Đường dẫn", { exact: true })
    .fill("admin-ui-cat-" + token);
  await page
    .getByLabel("Lý do thay đổi", { exact: true })
    .fill("Tạo danh mục kiểm thử");
  await page.getByRole("button", { name: "Lưu danh mục", exact: true }).click();
  await expect(
    page.getByText("Đã lưu danh mục.", { exact: true }),
  ).toBeVisible();
  await page.goto("/#/admin/brands");
  await page
    .getByRole("button", { name: "Thêm thương hiệu", exact: true })
    .click();
  await page.getByLabel("Tên", { exact: true }).fill(brand);
  await page
    .getByLabel("Đường dẫn", { exact: true })
    .fill("admin-ui-brand-" + token);
  await page
    .getByLabel("Lý do thay đổi", { exact: true })
    .fill("Tạo thương hiệu kiểm thử");
  await page
    .getByRole("button", { name: "Lưu thương hiệu", exact: true })
    .click();
  await expect(
    page.getByText("Đã lưu thương hiệu.", { exact: true }),
  ).toBeVisible();
  await page.goto("/#/admin/products/new");
  let form = page.getByRole("form", { name: "Thông tin sản phẩm" });
  await choose(form, "Danh mục sản phẩm", token, category);
  await choose(form, "Thương hiệu sản phẩm", token, brand);
  await form.getByLabel("Tên sản phẩm", { exact: true }).fill(name);
  await form.getByLabel("Đường dẫn sản phẩm", { exact: true }).fill(slug);
  await form
    .getByLabel("Mô tả sản phẩm", { exact: true })
    .fill("Sản phẩm dùng cho kiểm thử quản trị.");
  await form
    .getByLabel("Lý do thay đổi sản phẩm", { exact: true })
    .fill("Tạo sản phẩm");
  await form.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[a-f0-9-]{36}$/);
  await page.getByRole("button", { name: "Thêm SKU", exact: true }).click();
  form = page.getByRole("form", { name: "Thông tin SKU" });
  await form.getByLabel("Mã SKU", { exact: true }).fill(skuCode);
  await form.getByLabel("Tên phiên bản", { exact: true }).fill("Standard");
  await form.getByLabel("Giá bán (VND)", { exact: true }).fill("1500000");
  await form
    .getByLabel("Lý do thay đổi SKU", { exact: true })
    .fill("Thiết lập giá bán");
  await form.getByRole("button", { name: "Lưu SKU", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: skuCode, exact: true }),
  ).toBeVisible();
  const png = await sharp({
    create: { width: 16, height: 12, channels: 3, background: "#008888" },
  })
    .png()
    .toBuffer();
  form = page.getByRole("form", { name: "Tải ảnh sản phẩm" });
  await form
    .getByLabel("Chọn ảnh sản phẩm", { exact: true })
    .setInputFiles({ name: "pc.png", mimeType: "image/png", buffer: png });
  await form
    .getByLabel("Lý do thay đổi ảnh", { exact: true })
    .fill("Ảnh sản phẩm kiểm thử");
  await form
    .getByRole("button", { name: "Tải và gắn ảnh", exact: true })
    .click();
  const photo = page.locator(".admin-gallery img").first();
  await expect(photo).toHaveAttribute("src", /^\/media\/[a-f0-9]{64}\.webp$/);
  await expect
    .poll(() => photo.evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  form = page.getByRole("form", { name: "Thông tin sản phẩm" });
  await form
    .getByLabel("Trạng thái sản phẩm", { exact: true })
    .selectOption("active");
  await form
    .getByLabel("Lý do thay đổi sản phẩm", { exact: true })
    .fill("Mở bán để kiểm thử");
  await form.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
  await expect(
    page.getByText("Đã lưu sản phẩm.", { exact: true }),
  ).toBeVisible();
  await page.goto("/#/admin/inventory");
  await page.getByRole("button", { name: "Thêm kho", exact: true }).click();
  form = page.getByRole("form", { name: "Thông tin kho" });
  for (const [label, value] of [
    ["Mã kho", warehouseCode],
    ["Tên kho", "A Admin warehouse " + token],
    ["Địa chỉ kho", "123 Đường thử"],
    ["Phường xã của kho", "Cầu Giấy"],
    ["Tỉnh thành của kho", "Hà Nội"],
    ["Lý do thay đổi kho", "Tạo kho kiểm thử"],
  ])
    await form.getByLabel(label, { exact: true }).fill(value);
  await form.getByLabel("Kho hoạt động", { exact: true }).check();
  await form.getByRole("button", { name: "Lưu kho", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sửa kho " + warehouseCode, exact: true }),
  ).toBeVisible();
  form = page.getByRole("form", { name: "Điều chỉnh tồn" });
  await choose(form, "SKU điều chỉnh", skuCode, skuCode + " · Standard");
  await form
    .getByLabel("Kho điều chỉnh", { exact: true })
    .selectOption({ label: warehouseCode + " · A Admin warehouse " + token });
  await form.getByLabel("Số lượng thay đổi", { exact: true }).fill("5");
  await form
    .getByLabel("Lý do điều chỉnh tồn", { exact: true })
    .fill("Nhập năm sản phẩm");
  await confirmClick(
    page,
    form.getByRole("button", { name: "Ghi nhận tồn kho", exact: true }),
  );
  await expect(
    page.getByRole("cell", { name: new RegExp(skuCode) }),
  ).toBeVisible();
  const product = await db.product.findUniqueOrThrow({
      where: { slug },
      include: { skus: true },
    }),
    sku = product.skus[0];
  const buyerContext = await browser.newContext({
      viewport: page.viewportSize(),
    }),
    buyer = await buyerContext.newPage();
  try {
    await buyer.goto("http://127.0.0.1:5177/#/product/" + slug);
    await buyer.getByRole("button", { name: "MUA NGAY", exact: true }).click();
    await buyer
      .getByRole("link", { name: "TIẾN HÀNH ĐẶT HÀNG", exact: true })
      .click();
    for (const [label, value] of [
      ["Họ và tên", "Khách UI"],
      ["Số điện thoại", "0912345678"],
      ["Email nhận thông tin", "buyer-ui@example.test"],
      ["Địa chỉ nhận hàng tại Hà Nội", "123 Đường thử"],
      ["Phường/xã", "Cầu Giấy"],
    ])
      await buyer.getByLabel(label, { exact: true }).fill(value);
    await buyer
      .getByRole("button", { name: "Kiểm tra thông tin đặt hàng", exact: true })
      .click();
    await expect(
      buyer.getByText("Tổng thanh toán: 1.530.000 VNĐ", { exact: true }),
    ).toBeVisible();
    await buyer
      .getByRole("button", { name: "Xác nhận đặt hàng COD", exact: true })
      .click();
    await expect(
      buyer.getByRole("heading", { name: /Đã tạo đơn HN-/ }),
    ).toBeVisible();
  } finally {
    await buyerContext.close();
  }
  const order = await db.order.findFirstOrThrow({
    where: { items: { some: { skuId: sku.id } } },
    orderBy: { createdAt: "desc" },
  });
  await page.goto("/#/admin/orders/" + order.id);
  for (const target of ["confirmed", "packing", "shipping", "completed"]) {
    form = page.getByRole("form", { name: "Chuyển trạng thái đơn" });
    await form
      .getByLabel("Trạng thái tiếp theo", { exact: true })
      .selectOption(target);
    await form
      .getByLabel("Lý do chuyển trạng thái", { exact: true })
      .fill("Xử lý " + target);
    if (target === "shipping")
      await form
        .getByLabel("Mã bàn giao / vận đơn", { exact: true })
        .fill("SHIP-" + token);
    if (target === "completed")
      await form
        .getByLabel("Tham chiếu xác nhận giao hàng", { exact: true })
        .fill("DELIVERED-" + token);
    await confirmClick(
      page,
      form.getByRole("button", { name: "Lưu trạng thái đơn", exact: true }),
    );
    await expect
      .poll(
        async () =>
          (await db.order.findUniqueOrThrow({ where: { id: order.id } }))
            .status,
      )
      .toBe(target);
  }
  form = page.getByRole("form", { name: "Ghi nhận chứng từ tiền" });
  await form
    .getByLabel("Mã chứng từ / đối soát", { exact: true })
    .fill("COD-" + token);
  await form
    .getByLabel("Lý do chứng từ", { exact: true })
    .fill("Đối chiếu COD thực tế");
  await form
    .getByLabel("Tôi đã kiểm tra chứng từ thu hoặc hoàn thực tế", {
      exact: true,
    })
    .check();
  await confirmClick(
    page,
    form.getByRole("button", { name: "Ghi chứng từ tiền", exact: true }),
  );
  await expect
    .poll(
      async () =>
        (await db.order.findUniqueOrThrow({ where: { id: order.id } }))
          .paymentStatus,
    )
    .toBe("paid");
  const balance = await db.inventoryBalance.findFirstOrThrow({
    where: { skuId: sku.id },
  });
  expect(balance.onHand).toBe(4);
  expect(balance.reserved).toBe(0);
  expect(await db.cashEvent.count({ where: { orderId: order.id } })).toBe(1);
  await page.screenshot({
    path: info.outputPath("admin-order.png"),
    fullPage: true,
  });
  await page.goto("/#/admin/reports");
  await expect(
    page.getByRole("heading", { name: "Báo cáo cửa hàng", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".admin-metrics article")).toHaveCount(17);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize().width);
  await page.screenshot({
    path: info.outputPath("admin-report.png"),
    fullPage: true,
  });
  await db.brand.update({
    where: { id: product.brandId },
    data: { active: false },
  });
});
test("warehouse navigation hides catalog, users and reports while direct access remains forbidden", async ({
  page,
}) => {
  await login(page, warehouseEmail);
  await page.goto("/#/admin/inventory");
  const nav = page.getByRole("navigation", { name: "Điều hướng quản trị" });
  await expect(
    nav.getByRole("link", { name: "Kho hàng", exact: true }),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Sản phẩm", exact: true }),
  ).toHaveCount(0);
  await expect(
    nav.getByRole("link", { name: "Báo cáo", exact: true }),
  ).toHaveCount(0);
  await page.goto("/#/admin/products");
  await expect(
    page.getByRole("heading", {
      name: "Bạn không có quyền truy cập mục này",
      exact: true,
    }),
  ).toBeVisible();
  expect((await page.request.get("/api/v1/admin/products")).status()).toBe(403);
});
