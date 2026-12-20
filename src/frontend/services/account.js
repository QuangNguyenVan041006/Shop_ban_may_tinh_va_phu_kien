import { request, ApiError, resetCsrf } from "./http.js";
import { useMockData } from "../config/runtime.js";
import { announceAuthChange } from "./auth-events.js";
import { isStaff } from "../config/workspaces.js";
export async function currentUser(signal) {
  if (useMockData)
    throw new ApiError("Đăng nhập để xem tài khoản khi máy chủ sẵn sàng.", {
      status: 401,
    });
  const data = (await request("/auth/me", { signal })).data;
  if (!data || typeof data.id !== "string" || typeof data.email !== "string")
    throw new ApiError("Phản hồi tài khoản không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return data;
}
export async function saveProfile(body) {
  return (await request("/auth/me", { method: "PATCH", body })).data;
}
export async function loginAccount(body) {
  const result = (await request("/auth/login", { method: "POST", body })).data;
  resetCsrf();
  announceAuthChange(result.cartMerge);
  window.dispatchEvent(
    new CustomEvent("pcshop:login-completed", {
      detail: { customer: !isStaff(result) },
    }),
  );
  return result;
}
export async function listOrders(signal, page = 1) {
  if (useMockData)
    throw new ApiError("Đăng nhập để xem lịch sử đơn hàng.", { status: 401 });
  return request("/orders?page=" + page + "&pageSize=20", { signal });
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
  announceAuthChange();
}
export async function changePassword(body) {
  const result = (
    await request("/auth/change-password", { method: "POST", body })
  ).data;
  resetCsrf();
  announceAuthChange({ reason: "password-changed" });
  return result;
}
