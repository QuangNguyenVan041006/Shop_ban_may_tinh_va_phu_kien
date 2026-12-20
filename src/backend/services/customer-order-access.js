import { AppError } from "../utils/app-error.js";

export function requireOrderOwner(session, order) {
  if (!session?.userId || session.userId !== order.userId)
    throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng.");
  return session.userId;
}
