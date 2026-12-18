import fs from "node:fs";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { checkoutPolicySchema } from "../src/backend/validators/commerce.js";
import { fingerprint } from "../src/backend/services/checkout-policy-service.js";
if (process.argv.includes("--help")) {
  console.log(
    "node scripts/configure-checkout.js --file POLICY_JSON --actor OWNER_EMAIL",
  );
  process.exit(0);
}
const args = process.argv.slice(2),
  file = args[args.indexOf("--file") + 1],
  actor = args[args.indexOf("--actor") + 1];
if (!args.includes("--file") || !args.includes("--actor") || !file || !actor)
  throw Error("Explicit --file and --actor are required");
const parsed = checkoutPolicySchema.safeParse(
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
);
if (!parsed.success)
  throw Error(
    "Invalid checkout policy: " +
      parsed.error.issues
        .map((i) => i.path.join(".") + ": " + i.message)
        .join("; "),
  );
const config = getConfig(),
  db = createDatabase(config.DATABASE_URL);
try {
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74125001)");
    const user = await tx.user.findFirst({
      where: {
        emailNormalized: actor.trim().toLowerCase(),
        status: "active",
        roles: { some: { role: { code: "owner" } } },
      },
    });
    if (!user) throw Error("An active owner account is required");
    const old = await tx.checkoutPolicy.findUnique({
      where: { code: "current" },
    });
    if (
      old &&
      old.configuration.version === parsed.data.version &&
      fingerprint(old.configuration) !== fingerprint(parsed.data)
    )
      throw Error("Increment the policy version when changing configuration");
    await tx.checkoutPolicy.upsert({
      where: { code: "current" },
      create: { code: "current", configuration: parsed.data, testOnly: false },
      update: { configuration: parsed.data, testOnly: false },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "checkout.policy-update",
        resource: "checkout-policy",
        resourceId: "current",
        metadata: {
          version: parsed.data.version,
          fingerprint: fingerprint(parsed.data),
        },
      },
    });
  });
  console.log("Checkout policy configured. No customer charges were created.");
} catch (error) {
  console.error(
    "Checkout policy setup failed: " + (error.code || error.message),
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
