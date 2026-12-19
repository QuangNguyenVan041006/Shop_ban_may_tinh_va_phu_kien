import { test, expect } from "@playwright/test";
import { randomUUID, randomBytes } from "node:crypto";
import { createDatabase } from "../../src/backend/database/client.js";
import { bootstrapRoles } from "../../src/backend/database/bootstrap.js";
import { hashPassword } from "../../src/backend/services/password-service.js";
const db = createDatabase(process.env.DATABASE_URL),
  prefix = "fulfill-ui-" + randomBytes(5).toString("hex"),
  password = "Fulfillment browser password!";
let ownerEmail, buyerEmail, sku, warehouse;
test.beforeAll(async () => {
  expect(new URL(process.env.DATABASE_URL).pathname).toMatch(/_test$/);
  await db.$transaction(bootstrapRoles);
  for (const role of ["owner", "customer"]) {
    const email = role + prefix + "@example.test",
      u = await db.user.create({
        data: {
          emailNormalized: email,
          name: role,
          passwordHash: await hashPassword(password),
        },
      });
    if (role === "owner") {
      const r = await db.role.findUniqueOrThrow({ where: { code: role } });
      await db.userRole.create({ data: { userId: u.id, roleId: r.id } });
      ownerEmail = email;
    } else buyerEmail = email;
  }
  const category = await db.category.create({
      data: { name: prefix, slug: prefix },
    }),
    brand = await db.brand.create({ data: { name: prefix, slug: prefix } }),
    product = await db.product.create({
      data: {
        name: prefix,
        slug: prefix,
        categoryId: category.id,
        brandId: brand.id,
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
  sku = product.skus[0];
  warehouse = await db.warehouse.create({
    data: {
      code: prefix,
      name: prefix,
      address: { line1: "Test" },
      active: true,
    },
  });
  await db.inventoryBalance.create({
    data: { warehouseId: warehouse.id, skuId: sku.id, onHand: 20 },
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
  const fulfillment = {
    pickup: {
      name: "Test sender",
      phone: "0912345678",
      line1: "Test pickup",
      provinceId: 1,
      wardId: 1,
    },
    handlingDays: 2,
    returnDays: 30,
    terms: "Chính sách kiểm thử giao nhận và hậu mãi",
    serviceCode: "VCN",
  };
  await db.fulfillmentPolicy.upsert({
    where: { code: "current" },
    create: { code: "current", testOnly: true, configuration: fulfillment },
    update: { configuration: fulfillment, testOnly: true },
  });
});
test.afterAll(async () => {
  await db.product.updateMany({
    where: { slug: prefix },
    data: { status: "archived" },
  });
  await db.category.updateMany({
    where: { slug: prefix },
    data: { active: false },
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
async function api(page, path, body, key) {
  const csrf = (await (await page.request.get("/api/v1/auth/csrf")).json()).data
    .csrfToken;
  const res = await page.request.post("/api/v1" + path, {
    headers: {
      "X-CSRF-Token": csrf,
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    data: body,
  });
  expect(res.ok(), JSON.stringify(await res.json())).toBeTruthy();
  return (await res.json()).data;
}
async function order(page) {
  let c = (await (await page.request.get("/api/v1/cart")).json()).data;
  c = await api(page, "/cart/items", {
    expectedVersion: c.version,
    skuId: sku.id,
    quantity: 1,
  });
  const contact = {
      name: "Test buyer",
      phone: "0912345678",
      email: buyerEmail,
    },
    q = await api(page, "/checkout/quote", {
      cartVersion: c.version,
      recipient: contact,
      address: {
        line1: "Test address",
        wardName: "Cầu Giấy",
        provinceName: "Hà Nội",
        countryCode: "VN",
      },
      shippingMethod: "standard",
    });
  return api(
    page,
    "/orders",
    {
      quoteId: q.id,
      policyVersion: q.policyVersion,
      contact,
      paymentMethod: "cod",
      note: "",
    },
    randomUUID(),
  );
}
async function confirm(page, button) {
  page.once("dialog", (d) => d.accept());
  await button.click();
}
test("customer and admin complete Viettel Post manual delivery, return inspection, approved refund and handover on desktop/mobile", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(150000);
  await db.rateLimitBucket.deleteMany();
  await login(page, buyerEmail);
  const o = await order(page);
  const context = await browser.newContext({ viewport: page.viewportSize() }),
    admin = await context.newPage();
  try {
    await login(admin, ownerEmail);
    let version = 1;
    for (const status of ["confirmed", "packing"]) {
      const r = await api(
        admin,
        "/admin/orders/" + o.id + "/transitions",
        { expectedVersion: version++, status, reason: "Chuẩn bị giao hàng" },
        randomUUID(),
      );
      expect(r.status).toBe(status);
    }
    await admin.goto("/#/admin/orders/" + o.id + "/fulfillment");
    await expect(
      admin.getByRole("heading", {
        name: "Vận chuyển Viettel Post",
        exact: true,
      }),
    ).toBeVisible();
    for (const [label, value] of [
      ["ID tỉnh nhận", "1"],
      ["ID xã/phường nhận", "1"],
      ["Khối lượng (gram)", "1000"],
      ["Chiều dài (cm)", "30"],
      ["Chiều rộng (cm)", "20"],
      ["Chiều cao (cm)", "10"],
      ["Lý do tạo vận đơn", "Chuẩn bị bàn giao"],
    ])
      await admin.getByLabel(label, { exact: true }).fill(value);
    await admin
      .getByRole("button", { name: "Lưu hồ sơ vận đơn", exact: true })
      .click();
    await expect(
      admin.getByLabel("Mã vận đơn hãng", { exact: true }),
    ).toBeVisible();
    await admin
      .getByLabel("Mã vận đơn hãng", { exact: true })
      .fill("VTPUI" + randomBytes(5).toString("hex"));
    await admin
      .getByLabel("Chứng từ đối chiếu / bàn giao", { exact: true })
      .fill("VTP-PORTAL-PROOF");
    await admin
      .getByLabel("Nội dung xử lý vận đơn", { exact: true })
      .fill("Đã đối chiếu trên cổng hãng");
    await confirm(
      admin,
      admin.getByRole("button", { name: "Thực hiện vận chuyển", exact: true }),
    );
    await expect(
      admin.getByText("Đã đăng vận đơn · Thủ công", { exact: true }),
    ).toBeVisible();
    let current = await db.order.findUnique({ where: { id: o.id } });
    await api(
      admin,
      "/admin/orders/" + o.id + "/transitions",
      {
        expectedVersion: current.version,
        status: "shipping",
        reason: "Đã xuất kho",
        reference: "HANDOVER-PROOF",
      },
      randomUUID(),
    );
    for (const status of ["delivery_failed", "in_transit", "delivered"]) {
      await admin.reload();
      await admin
        .getByLabel("Thao tác vận đơn", { exact: true })
        .selectOption("event");
      await admin
        .getByLabel("Trạng thái xác nhận", { exact: true })
        .selectOption(status);
      await admin
        .getByLabel("Chứng từ đối chiếu / bàn giao", { exact: true })
        .fill("PROOF-" + status);
      await admin
        .getByLabel("Nội dung xử lý vận đơn", { exact: true })
        .fill("Đối chiếu " + status);
      await confirm(
        admin,
        admin.getByRole("button", {
          name: "Thực hiện vận chuyển",
          exact: true,
        }),
      );
      await expect(
        admin.getByText("Đã ghi nhận thao tác.", { exact: true }),
      ).toBeVisible();
    }
    await page.goto("/#/orders/" + o.id);
    await expect(page.getByText("Đã giao", { exact: true })).toBeVisible();
    await page
      .getByLabel("Mô tả tình trạng / lý do", { exact: true })
      .fill("Hàng bị lỗi cần đổi trả");
    await page
      .getByRole("button", { name: "Gửi yêu cầu hỗ trợ", exact: true })
      .click();
    await expect(
      page.getByText(
        "Đã gửi yêu cầu. Cửa hàng sẽ kiểm tra và phản hồi tại đây.",
        { exact: true },
      ),
    ).toBeVisible();
    const c = await db.serviceCase.findFirstOrThrow({
      where: { orderId: o.id },
    });
    await admin.goto("/#/admin/after-sales/" + c.id);
    await expect(
      admin.getByLabel("Thao tác hậu mãi", { exact: true }),
    ).toBeVisible();
    async function caseStep(action, extra) {
      // The test compresses many staff/customer visits and full-page reloads into one minute.
      await db.rateLimitBucket.deleteMany();
      await admin
        .getByLabel("Thao tác hậu mãi", { exact: true })
        .selectOption(action);
      await admin
        .getByLabel("Nội dung và căn cứ xử lý", { exact: true })
        .fill("Kiểm tra chứng từ " + action);
      await admin
        .getByLabel("Mã phiếu / chứng từ / bàn giao", { exact: true })
        .fill("CASE-PROOF-" + action);
      if (extra) await extra();
      await confirm(
        admin,
        admin.getByRole("button", {
          name: "Cập nhật hồ sơ hậu mãi",
          exact: true,
        }),
      );
      await expect(
        admin.getByText("Đã cập nhật hồ sơ.", { exact: true }),
      ).toBeVisible();
      await admin.reload();
      await expect(
        admin.getByRole("heading", { name: "Lịch sử xử lý", exact: true }),
      ).toBeVisible();
    }
    await caseStep("approve");
    await caseStep("receive", () => admin.getByLabel(/^Số lượng ·/).fill("1"));
    await caseStep("inspect", () =>
      admin.getByLabel(/^Kết quả kiểm tra /).selectOption("saleable"),
    );
    await caseStep("resolve", () =>
      admin.getByLabel("Kết quả xử lý", { exact: true }).selectOption("refund"),
    );
    current = await db.order.findUnique({ where: { id: o.id } });
    await api(
      admin,
      "/admin/orders/" + o.id + "/cash-events",
      {
        expectedVersion: current.version,
        kind: "cod_collection",
        amount: 130000,
        reference: "COD-UI-" + randomUUID(),
        reason: "Đã đối chiếu COD",
        occurredAt: new Date().toISOString(),
      },
      randomUUID(),
    );
    await caseStep("approve_refund", () =>
      admin
        .getByLabel("Số tiền duyệt hoàn (VND)", { exact: true })
        .fill("100000"),
    );
    await admin
      .getByLabel("Mã chứng từ hoàn tiền thực tế", { exact: true })
      .fill("REFUND-UI-" + randomUUID());
    await admin
      .getByLabel("Căn cứ đối chiếu tiền hoàn", { exact: true })
      .fill("Đã chuyển tiền theo phiếu duyệt");
    await admin
      .getByRole("button", { name: "Xác nhận đã hoàn tiền", exact: true })
      .click();
    await expect(
      admin.getByText("Đã ghi chứng từ hoàn tiền.", { exact: true }),
    ).toBeVisible();
    await admin.reload();
    await caseStep("close");
    await page.reload();
    await expect(
      page.getByText(/Đã bàn giao, đóng hồ sơ · Hàng bị lỗi/),
    ).toBeVisible();
    for (const p of [admin, page])
      expect(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
    await admin.screenshot({
      path: info.outputPath("phase7-after-sales.png"),
      fullPage: true,
    });
    expect(await db.cashEvent.count({ where: { serviceCaseId: c.id } })).toBe(
      1,
    );
  } finally {
    await context.close();
  }
});
