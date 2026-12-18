export async function publicUser(db, user) {
  const roles = await db.userRole.findMany({
    where: { userId: user.id },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
    },
  });
  return {
    id: user.id,
    name: user.name,
    email: user.emailNormalized,
    phone: user.phone,
    roles: roles.map((r) => r.role.code),
    permissions: [
      ...new Set(
        roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)),
      ),
    ],
  };
}
