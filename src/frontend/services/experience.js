import { currentUser } from "./account.js";
import { request, ApiError } from "./http.js";
// A guest visiting public product/build pages is not an expired signed-in user.
// Probe /auth/me (which does not broadcast expiry) before optional account tools.
export async function accountRequest(path, options = {}) {
  try {
    await currentUser(options.signal);
  } catch (error) {
    if (error.status === 401)
      throw new ApiError("Vui lòng đăng nhập để sử dụng tính năng này.", {
        status: 401,
        code: "LOGIN_REQUIRED",
      });
    throw error;
  }
  return request(path, options);
}
