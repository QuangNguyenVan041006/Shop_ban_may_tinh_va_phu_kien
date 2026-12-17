import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
export const healthController = (db, state) => ({
  live(req, res) {
    if (state.stopping)
      throw new AppError(503, "SHUTTING_DOWN", "Máy chủ đang dừng.");
    sendData(res, { status: "ok" });
  },
  async ready(req, res) {
    if (state.stopping)
      throw new AppError(503, "SHUTTING_DOWN", "Máy chủ đang dừng.");
    try {
      await db.$queryRaw`SELECT 1`;
    } catch {
      throw new AppError(503, "DATABASE_UNAVAILABLE", "Dịch vụ chưa sẵn sàng.");
    }
    sendData(res, { status: "ready" });
  },
});
