export const rolePermissions = {
  owner: [
    "content.write",
    "email.configure",
    "payments.configure",
    "promotions.write",
    "shipping.configure",
    "shipping.write",
    "returns.approve",
    "reports.read",
    "payments.reconcile",
    "catalog.read",
    "catalog.write",
    "media.write",
    "orders.read",
    "orders.transition",
    "inventory.read",
    "inventory.adjust",
    "support.read",
    "support.write",
    "users.manage",
  ],
  admin: [
    "content.write",
    "promotions.write",
    "shipping.configure",
    "shipping.write",
    "returns.approve",
    "reports.read",
    "payments.reconcile",
    "catalog.read",
    "catalog.write",
    "media.write",
    "orders.read",
    "orders.transition",
    "inventory.read",
    "inventory.adjust",
    "support.read",
    "support.write",
  ],
  sales: ["catalog.read", "orders.read", "orders.transition"],
  warehouse: [
    "inventory.read",
    "inventory.adjust",
    "orders.read",
    "shipping.write",
    "support.read",
  ],
  support: ["support.read", "support.write", "orders.read"],
};
export async function bootstrapRoles(tx) {
  const all = [...new Set(Object.values(rolePermissions).flat())];
  await tx.permission.createMany({
    data: all.map((code) => ({ code })),
    skipDuplicates: true,
  });
  await tx.role.createMany({
    data: Object.keys(rolePermissions).map((code) => ({ code, name: code })),
    skipDuplicates: true,
  });
  const roles = await tx.role.findMany({
    where: { code: { in: Object.keys(rolePermissions) } },
    select: { id: true, code: true },
  });
  const permissions = await tx.permission.findMany({
      where: { code: { in: all } },
      select: { id: true, code: true },
    }),
    byCode = new Map(permissions.map((p) => [p.code, p.id]));
  await tx.rolePermission.createMany({
    data: roles.flatMap((role) =>
      rolePermissions[role.code].map((code) => ({
        roleId: role.id,
        permissionId: byCode.get(code),
      })),
    ),
    skipDuplicates: true,
  });
}
