import { AppError } from "../utils/app-error.js";
export function originGuard(config) {
  return (req, res, next) => {
    const origin = req.get("Origin");
    if (origin && !config.allowedOrigins.includes(origin))
      return next(
        new AppError(
          403,
          "ORIGIN_NOT_ALLOWED",
          "Nguồn yêu cầu không được cho phép.",
        ),
      );
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (req.get("Sec-Fetch-Site") === "cross-site" && !origin)
        return next(
          new AppError(
            403,
            "ORIGIN_NOT_ALLOWED",
            "Nguồn yêu cầu không được cho phép.",
          ),
        );
      if (config.NODE_ENV === "production" && !origin)
        return next(
          new AppError(403, "ORIGIN_REQUIRED", "Thiếu nguồn yêu cầu."),
        );
    }
    next();
  };
}
export function requireUser(sessions) {
  return async (req, res, next) => {
    const session = await sessions.find(req);
    if (!session?.userId)
      throw new AppError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập.");
    req.session = session;
    req.user = session.user;
    next();
  };
}
export function requirePermission(db, permission) {
  return async (req, res, next) => {
    const role = await db.userRole.findFirst({
      where: {
        userId: req.user.id,
        role: { permissions: { some: { permission: { code: permission } } } },
      },
    });
    if (!role)
      throw new AppError(
        403,
        "FORBIDDEN",
        "Bạn không có quyền thực hiện thao tác này.",
      );
    next();
  };
}
export function csrfGuard(sessions) {
  return async (req, res, next) => {
    const session = req.session || (await sessions.find(req));
    if (!session)
      throw new AppError(403, "CSRF_INVALID", "Phiên yêu cầu không hợp lệ.");
    sessions.verify(session, req.get("X-CSRF-Token"));
    req.session = session;
    next();
  };
}
