import { request, ApiError, resetCsrf } from "./http.js";
import { useMockData } from "../config/runtime.js";
export async function currentUser(signal) {
  if (useMockData)
    throw new ApiError("Đăng nhập để xem tài khoản khi máy chủ sẵn sàng.", {
      status: 401,
    });
  return (await request("/auth/me", { signal })).data;
}
export async function saveProfile(body) {
  return (await request("/auth/me", { method: "PATCH", body })).data;
}
export async function listOrders(signal) {
  if (useMockData)
    throw new ApiError("Đăng nhập để xem lịch sử đơn hàng.", { status: 401 });
  return request("/orders?page=1&pageSize=20", { signal });
}
export async function getOrder(id, signal) {
  if (useMockData)
    throw new ApiError(
      "Đơn hàng được lưu trên máy chủ, không có đơn hàng giả lập.",
      { status: 401 },
    );
  return (await request("/orders/" + encodeURIComponent(id), { signal })).data;
}
export async function logout() {
  await request("/auth/logout", { method: "POST" });
  resetCsrf();
}
