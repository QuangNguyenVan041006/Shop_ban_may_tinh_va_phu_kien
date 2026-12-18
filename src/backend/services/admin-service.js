import { AppError } from "../utils/app-error.js";
import { jsonSafe } from "../utils/response.js";
import { fingerprint } from "./checkout-policy-service.js";
import { commerceTransaction } from "./checkout-service.js";
export async function assertPermission(tx, actor, permission) {
  await tx.$queryRawUnsafe(
    'SELECT id FROM "User" WHERE id=$1::uuid FOR SHARE',
    actor.id,
  );
  const ok = await tx.user.findFirst({
    where: {
      id: actor.id,
      status: "active",
      authVersion: actor.authVersion,
      roles: {
        some: {
          role: { permissions: { some: { permission: { code: permission } } } },
        },
      },
    },
    select: { id: true },
  });
  if (!ok)
    throw new AppError(
      403,
      "FORBIDDEN",
      "Bạn không có quyền thực hiện thao tác này.",
    );
}
export function requireVersion(row, expected) {
  if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy dữ liệu.");
  if (row.version !== expected)
    throw new AppError(
      409,
      "VERSION_CONFLICT",
      "Dữ liệu đã thay đổi. Vui lòng tải lại trước khi sửa.",
    );
}
export const auditAdmin = (
  tx,
  actor,
  action,
  resource,
  id,
  before,
  after,
  reason,
) =>
  tx.auditLog.create({
    data: {
      actorId: actor.id,
      action,
      resource,
      resourceId: id,
      metadata: jsonSafe({ before, after, reason }),
    },
  });
export async function keyedAdminMutation(
  db,
  actor,
  permission,
  route,
  key,
  body,
  operation,
) {
  return commerceTransaction(db, async (tx) => {
    await assertPermission(tx, actor, permission);
    const ownerKey = "user:" + actor.id,
      requestHash = fingerprint(body);
    await tx.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      ownerKey + ":" + route + ":" + key,
    );
    const old = await tx.idempotencyRecord.findUnique({
      where: { ownerKey_route_key: { ownerKey, route, key } },
    });
    if (old) {
      if (old.requestHash !== requestHash)
        throw new AppError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Khóa thao tác đã được dùng với nội dung khác.",
        );
      return old.response;
    }
    const response = jsonSafe(await operation(tx));
    await tx.idempotencyRecord.create({
      data: {
        ownerKey,
        route,
        key,
        requestHash,
        response,
        statusCode: 200,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    return response;
  });
}
export async function catalogWriteLock(tx) {
  await tx.$executeRawUnsafe(
    'LOCK TABLE "BundleComponent" IN ROW EXCLUSIVE MODE',
  );
  // Serialize the short catalog edit transactions before reading optimistic versions.
  await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74126000)");
}
