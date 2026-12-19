import fs from "node:fs";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { bootstrapRoles } from "../src/backend/database/bootstrap.js";
import { hashPassword } from "../src/backend/services/password-service.js";
import { sealPaymentSecrets } from "../src/backend/services/payment-settings-service.js";
const config = getConfig();
if (
  config.APP_ORIGIN !== "https://localhost:8443" ||
  new URL(config.DATABASE_URL).hostname !== "database" ||
  !process.env.LOCAL_ACCEPTANCE_PASSWORD_FILE
)
  throw Error("Fixtures are restricted to the isolated local-stage container.");
const db = createDatabase(config.DATABASE_URL),
  password = fs
    .readFileSync(process.env.LOCAL_ACCEPTANCE_PASSWORD_FILE, "utf8")
    .trim();
try {
  await db.$transaction(bootstrapRoles);
  const role = await db.role.findUniqueOrThrow({ where: { code: "owner" } });
  const user = await db.user.upsert({
    where: { emailNormalized: "owner@local.invalid" },
    create: {
      emailNormalized: "owner@local.invalid",
      name: "Kiểm thử local",
      passwordHash: await hashPassword(password),
      roles: { create: { roleId: role.id } },
    },
    update: {},
  });
  const category = await db.category.upsert({
      where: { slug: "kiem-thu-local" },
      create: { slug: "kiem-thu-local", name: "Linh kiện kiểm thử local" },
      update: {},
    }),
    brand = await db.brand.upsert({
      where: { slug: "kiem-thu-local" },
      create: { slug: "kiem-thu-local", name: "Hàng kiểm thử local" },
      update: {},
    }),
    warehouse = await db.warehouse.upsert({
      where: { code: "LOCAL-TEST" },
      create: {
        code: "LOCAL-TEST",
        name: "Kho kiểm thử riêng",
        address: { line1: "Local only" },
        active: true,
      },
      update: {},
    });
  for (let i = 0; i < 20; i++) {
    const slug = "linh-kien-local-" + String(i + 1).padStart(2, "0");
    const product = await db.product.upsert({
      where: { slug },
      create: {
        slug,
        name: "Linh kiện kiểm thử local " + (i + 1),
        description:
          "Dữ liệu tổng hợp phục vụ nghiệm thu local, không phải sản phẩm kinh doanh.",
        categoryId: category.id,
        brandId: brand.id,
        status: "active",
      },
      update: {},
    });
    const sku = await db.sku.upsert({
      where: { code: "LOCAL-" + i },
      create: {
        code: "LOCAL-" + i,
        name: "Phiên bản kiểm thử",
        productId: product.id,
        price: BigInt(1000000 + i * 100000),
        active: true,
        compatibility: { type: "cpu", socket: "AM5" },
      },
      update: {},
    });
    await db.inventoryBalance.upsert({
      where: {
        warehouseId_skuId: { warehouseId: warehouse.id, skuId: sku.id },
      },
      create: { warehouseId: warehouse.id, skuId: sku.id, onHand: 100 },
      update: {},
    });
  }
  const configuration = {
    version: "local-acceptance-only",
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
    create: { code: "current", testOnly: false, configuration },
    update: {},
  });
  await db.paymentSettings.upsert({
    where: { code: "current" },
    create: {
      code: "current",
      updatedBy: user.id,
      configuration: {
        enabled: false,
        environment: "sandbox",
        bankCode: "ACB",
        bankGateway: "ACB",
        accountNumber: "00000000000",
        accountHolder: "LOCAL TEST ONLY",
        memoPrefix: "PC",
        onlineHoldSeconds: 900,
        webhookAuth: "hmac",
      },
      encryptedSecrets: sealPaymentSecrets(config, {
        apiToken: "local-fake-token-never-connect",
        webhookSecret: "local-fake-webhook-secret-never-enable",
      }),
    },
    update: {},
  });
  fs.mkdirSync("/tmp", { recursive: true });
  console.log(
    "Isolated local fixtures ready: 20 products, owner@local.invalid, synthetic stock/COD policy. All external payment/email/carrier services remain disabled.",
  );
} finally {
  await db.$disconnect();
}
