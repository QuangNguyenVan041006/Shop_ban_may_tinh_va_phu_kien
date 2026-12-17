import { z } from "zod";
import { getConfig } from "../src/backend/config/env.js";
import { createDatabase } from "../src/backend/database/client.js";
import { bootstrapRoles } from "../src/backend/database/bootstrap.js";
import { hashPassword } from "../src/backend/services/password-service.js";
async function main() {
  const config = getConfig();
  const parsed = z
    .object({
      ADMIN_EMAIL: z.email().max(254),
      ADMIN_NAME: z.string().trim().min(1).max(100),
      ADMIN_PASSWORD: z.string().min(16).max(128),
    })
    .safeParse(process.env);
  if (!parsed.success)
    throw Error(
      "Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (at least 16 characters) in backend environment; secrets are never printed.",
    );
  const input = parsed.data,
    email = input.ADMIN_EMAIL.trim().toLowerCase();
  const db = createDatabase(config.DATABASE_URL);
  try {
    const passwordHash = await hashPassword(input.ADMIN_PASSWORD);
    await db.$transaction(
      async (tx) => {
        if (await tx.user.findUnique({ where: { emailNormalized: email } }))
          throw Error("Account exists; no role or password was changed.");
        await bootstrapRoles(tx);
        const owner = await tx.role.findUniqueOrThrow({
          where: { code: "owner" },
        });
        const user = await tx.user.create({
          data: {
            emailNormalized: email,
            name: input.ADMIN_NAME,
            passwordHash,
            roles: { create: { roleId: owner.id } },
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: "owner.bootstrap",
            resource: "User",
            resourceId: user.id,
            metadata: { method: "explicit-cli" },
          },
        });
      },
      { timeout: 20000 },
    );
    console.log(
      "Owner account created. No credentials are printed. Remove ADMIN_PASSWORD from local environment after use.",
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => {
  console.error(
    error.code ? "Admin bootstrap failed: " + error.code : error.message,
  );
  process.exitCode = 1;
});
