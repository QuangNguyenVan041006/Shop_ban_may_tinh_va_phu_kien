import { request, ensureCsrf, ApiError } from "./http.js";
import { apiBaseUrl } from "../config/runtime.js";
export { request };
export async function adminMutation(path, body, method = "POST", key) {
  return request(path, {
    method,
    body,
    ...(key ? { headers: { "Idempotency-Key": key } } : {}),
  });
}
export async function allOptions(path, signal) {
  let page = 1,
    items = [];
  for (;;) {
    const result = await request(
      path +
        (path.includes("?") ? "&" : "?") +
        "page=" +
        page +
        "&pageSize=100",
      { signal },
    );
    items.push(...result.data);
    if (!result.meta || page >= result.meta.totalPages) break;
    page++;
  }
  return items;
}
export async function uploadImage(file) {
  const csrf = await ensureCsrf();
  const response = await fetch(apiBaseUrl + "/admin/media", {
    method: "POST",
    credentials: "include",
    headers: {
      "X-CSRF-Token": csrf,
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
    signal: AbortSignal.timeout(30000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(result?.error?.message || "Không tải được ảnh.", {
      status: response.status,
      code: result?.error?.code,
    });
  return result.data;
}
export const formObject = (form) => Object.fromEntries(new FormData(form));
