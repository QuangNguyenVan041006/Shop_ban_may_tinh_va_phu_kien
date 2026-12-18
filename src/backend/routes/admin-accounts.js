import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
import {
  validate,
  uuidSchema,
  paginationSchema,
  pageMeta,
} from "../validators/common.js";
import { requirePermission } from "../middlewares/security.js";
import { publicUser } from "../services/account-service.js";
import { missing } from "./account-context.js";
export function adminAccountRoutes(router, db, sessions, context) {
  const { auth, csrf, audit } = context;
  router.get("/admin/access", auth, async (req, res) => {
    const user = await publicUser(db, req.user);
    if (!user.permissions.length)
      throw new AppError(403, "FORBIDDEN", "Bạn không có quyền quản trị.");
    sendData(res, user);
  });
  router.get(
    "/admin/roles",
    auth,
    requirePermission(db, "users.manage"),
    async (req, res) =>
      sendData(
        res,
        await db.role.findMany({
          select: { code: true, name: true },
          orderBy: { code: "asc" },
        }),
      ),
  );
  router.patch(
    "/admin/users/:id",
    auth,
    requirePermission(db, "users.manage"),
    csrf,
    async (req, res) => {
      const id = validate(uuidSchema, req.params.id),
        data = validate(
          z
            .object({
              status: z.enum(["active", "blocked"]),
              roles: z.array(z.string().min(1).max(50)).max(10),
            })
            .strict(),
          req.body,
        );
      if (id === req.user.id)
        throw new AppError(
          409,
          "SELF_CHANGE_FORBIDDEN",
          "Không thể thay đổi quyền hoặc khóa chính tài khoản đang sử dụng.",
        );
      await db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74124001)");
        await tx.$queryRawUnsafe(
          'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
          id,
        );
        const target = await tx.user.findUnique({
          where: { id },
          include: { roles: { include: { role: true } } },
        });
        if (!target) throw missing();
        const roles = await tx.role.findMany({
          where: { code: { in: [...new Set(data.roles)] } },
        });
        if (roles.length !== new Set(data.roles).size)
          throw new AppError(422, "INVALID_ROLE", "Vai trò không hợp lệ.");
        if (
          target.status === "active" &&
          target.roles.some((r) => r.role.code === "owner") &&
          (data.status !== "active" || !data.roles.includes("owner"))
        ) {
          const count = await tx.user.count({
            where: {
              status: "active",
              roles: { some: { role: { code: "owner" } } },
            },
          });
          if (count <= 1)
            throw new AppError(
              409,
              "LAST_OWNER",
              "Phải giữ ít nhất một chủ cửa hàng đang hoạt động.",
            );
        }
        await tx.userRole.deleteMany({ where: { userId: id } });
        for (const role of roles)
          await tx.userRole.create({ data: { userId: id, roleId: role.id } });
        await tx.user.update({
          where: { id },
          data: { status: data.status, authVersion: { increment: 1 } },
        });
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await audit(tx, req, "account.permissions-update", id);
      });
      sendData(res, { updated: true });
    },
  );
  router.get(
    "/admin/users",
    auth,
    requirePermission(db, "users.manage"),
    async (req, res) => {
      const { page, pageSize } = validate(paginationSchema, req.query);
      const [users, total] = await db.$transaction([
        db.user.findMany({
          select: {
            id: true,
            name: true,
            emailNormalized: true,
            status: true,
            createdAt: true,
            roles: { select: { role: { select: { code: true } } } },
          },
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        }),
        db.user.count(),
      ]);
      sendData(
        res,
        users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.emailNormalized,
          status: u.status,
          createdAt: u.createdAt,
          roles: u.roles.map((r) => r.role.code),
        })),
        200,
        pageMeta(page, pageSize, total),
      );
    },
  );
}
