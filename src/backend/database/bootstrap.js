export const rolePermissions = {
  owner: [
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
  for (const code of all)
    await tx.permission.upsert({
      where: { code },
      create: { code },
      update: {},
    });
  for (const [code, permissions] of Object.entries(rolePermissions)) {
    const role = await tx.role.upsert({
      where: { code },
      create: { code, name: code },
      update: {},
    });
    for (const code of permissions) {
      const permission = await tx.permission.findUniqueOrThrow({
        where: { code },
      });
      await tx.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }
}
