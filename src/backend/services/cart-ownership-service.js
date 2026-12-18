import { AppError } from "../utils/app-error.js";
// Central ownership policy for Phase 5 cart operations. An ID alone never grants access.
export async function requireOwnedCart(db, session, id) {
  if (!session || session.revokedAt || session.expiresAt <= new Date())
    throw new AppError(401, "UNAUTHENTICATED", "Phiên đã hết hạn.");
  const owner =
    session.kind === "user" && session.userId
      ? { userId: session.userId }
      : session.kind === "guest" && !session.userId
        ? { guestOwnerHash: session.tokenHash }
        : null;
  if (!owner)
    throw new AppError(403, "FORBIDDEN", "Không có quyền truy cập giỏ hàng.");
  const cart = await db.cart.findFirst({
    where: { id, status: "active", ...owner },
  });
  if (!cart) throw new AppError(404, "NOT_FOUND", "Không tìm thấy giỏ hàng.");
  return cart;
}
