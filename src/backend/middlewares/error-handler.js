import { AppError } from "../utils/app-error.js";
export function notFound(req, res, next) {
  next(new AppError(404, "NOT_FOUND", "Đường dẫn API không tồn tại."));
}
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let normalized = error;
  if (error.type === "entity.parse.failed")
    normalized = new AppError(400, "INVALID_JSON", "JSON không hợp lệ.");
  else if (error.type === "entity.too.large")
    normalized = new AppError(
      413,
      "PAYLOAD_TOO_LARGE",
      "Nội dung yêu cầu quá lớn.",
    );
  else if (error.code === "P2002")
    normalized = new AppError(409, "CONFLICT", "Dữ liệu đã tồn tại.");
  else if (error.code === "P2003")
    normalized = new AppError(
      409,
      "REFERENCE_CONFLICT",
      "Tài nguyên đang được tham chiếu.",
    );
  else if (error.code === "P2025")
    normalized = new AppError(404, "NOT_FOUND", "Không tìm thấy tài nguyên.");
  const known = normalized instanceof AppError;
  const status = known ? normalized.status : 500;
  if (!known)
    req.log?.error(
      { errorName: error.name, errorCode: error.code || "UNHANDLED" },
      "request failed",
    );
  res
    .status(status)
    .json({
      error: {
        code: known ? normalized.code : "INTERNAL_ERROR",
        message: known
          ? normalized.message
          : "Máy chủ gặp lỗi. Vui lòng thử lại.",
        ...(known && normalized.fields.length
          ? { fields: normalized.fields }
          : {}),
        requestId: req.requestId,
      },
    });
}
