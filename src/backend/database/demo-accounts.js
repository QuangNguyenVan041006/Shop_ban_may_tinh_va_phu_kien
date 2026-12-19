import { bootstrapRoles } from "./bootstrap.js";
import { hashPassword, verifyPassword } from "../services/password-service.js";

// Public demo credentials, exclusively for explicitly seeded local databases.
export const demoPassword = "LocalDemo@2026!Test";
export const demoAccounts = [
  { role: "owner", name: "Demo Chủ cửa hàng", email: "owner@demo.pcshop.test" },
  { role: "admin", name: "Demo Quản trị", email: "admin@demo.pcshop.test" },
  {
    role: "sales",
    name: "Demo Nhân viên bán hàng",
    email: "sales@demo.pcshop.test",
  },
  {
    role: "warehouse",
    name: "Demo Nhân viên kho",
    email: "warehouse@demo.pcshop.test",
  },
  {
    role: "support",
    name: "Demo Chăm sóc khách hàng",
    email: "support@demo.pcshop.test",
  },
  {
    role: "customer",
    name: "Demo Khách hàng",
    email: "customer@demo.pcshop.test",
  },
];

export function assertLocalDemoEnvironment(config) {
  const url = new URL(config.DATABASE_URL);
  if (
    !["development", "test"].includes(config.NODE_ENV) ||
    !["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname) ||
    !/^\/[^/]+_(dev|test)$/.test(url.pathname)
  )
    throw Error(
      "Public demo accounts may only be created in local development/test databases ending in _dev or _test.",
    );
}

export async function seedDemoAccounts(db, config, accounts = demoAccounts) {
  assertLocalDemoEnvironment(config);
  const inputs = [];
  for (const account of accounts)
    inputs.push({ ...account, passwordHash: await hashPassword(demoPassword) });
  return db.$transaction(
    async (tx) => {
      await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(74126001)::text");
      await bootstrapRoles(tx);
      const results = [];
      for (const account of inputs) {
        const existing = await tx.user.findUnique({
          where: { emailNormalized: account.email },
          include: { roles: { include: { role: true } } },
        });
        if (existing) {
          const roles = existing.roles.map((r) => r.role.code);
          results.push({
            email: account.email,
            role: account.role,
            created: false,
            ready:
              existing.status === "active" &&
              (await verifyPassword(demoPassword, existing.passwordHash)) &&
              (account.role === "customer"
                ? roles.length === 0
                : roles.length === 1 && roles[0] === account.role),
          });
          continue;
        }
        const role =
          account.role === "customer"
            ? null
            : await tx.role.findUniqueOrThrow({
                where: { code: account.role },
              });
        const user = await tx.user.create({
          data: {
            emailNormalized: account.email,
            name: account.name,
            passwordHash: account.passwordHash,
            ...(role ? { roles: { create: { roleId: role.id } } } : {}),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: "account.demo-seed",
            resource: "user",
            resourceId: user.id,
            metadata: { localOnly: true, publicDemo: true, role: account.role },
          },
        });
        results.push({
          email: account.email,
          role: account.role,
          created: true,
          ready: true,
        });
      }
      return results;
    },
    { timeout: 30000 },
  );
}
