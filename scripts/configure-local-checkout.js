import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { assertLocalDemoEnvironment } from "../src/backend/database/demo-accounts.js";
import { checkoutPolicySchema } from "../src/backend/validators/commerce.js";
import {
  assertPermission,
  auditAdmin,
} from "../src/backend/services/admin-service.js";

const config = getConfig();
assertLocalDemoEnvironment(config);
const policy = checkoutPolicySchema.parse({
  version: "LOCAL-DEMO-V1",
  currency: "VND",
  taxMode: "included",
  quoteTtlSeconds: 600,
  codHoldSeconds: 86400,
  codMaxAmount: 100000000,
  assemblyFee: 0,
  shippingRates: [{ provinceName: "Hà Nội", fee: 0 }],
});
if (!process.argv.includes("--apply"))
  console.log(
    JSON.stringify(
      { mode: "preview", testOnly: true, configuration: policy },
      null,
      2,
    ),
  );
else {
  const db = createDatabase(config.DATABASE_URL);
  try {
    const result = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74125001)");
      await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74127002)");
      const existing = await tx.checkoutPolicy.findUnique({
        where: { code: "current" },
      });
      if (existing)
        return { created: false, existingConfigurationPreserved: true };
      const actor = await tx.user.findUniqueOrThrow({
        where: {
          emailNormalized: (
            process.env.CHECKOUT_ACTOR_EMAIL || "owner@demo.pcshop.test"
          )
            .trim()
            .toLowerCase(),
        },
      });
      await assertPermission(tx, actor, "shipping.configure");
      const row = await tx.checkoutPolicy.create({
        data: { code: "current", configuration: policy, testOnly: true },
      });
      await auditAdmin(
        tx,
        actor,
        "checkout.local-demo",
        "checkout-policy",
        "current",
        null,
        row,
        "Biểu phí mẫu local: Hà Nội 0đ, không phải chính sách kinh doanh thật.",
      );
      return { created: true, testOnly: true, configuration: policy };
    });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await db.$disconnect();
  }
}
