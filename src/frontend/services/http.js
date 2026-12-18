import { apiBaseUrl } from "../config/runtime.js";
export class ApiError extends Error {
  constructor(
    message,
    {
      code = "REQUEST_FAILED",
      status = 0,
      fields = [],
      requestId,
      details,
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    Object.assign(this, { code, status, fields, requestId, details });
  }
}
let csrfToken,
  csrfPromise,
  csrfVersion = 0;
export function resetCsrf() {
  csrfToken = undefined;
  csrfPromise = undefined;
  csrfVersion++;
}
export async function ensureCsrf(signal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (csrfToken) return csrfToken;
  if (!csrfPromise) {
    const version = csrfVersion;
    csrfPromise = request("/auth/csrf")
      .then((result) => {
        if (typeof result.data.csrfToken !== "string")
          throw new ApiError("Không tạo được phiên yêu cầu.", {
            code: "INVALID_RESPONSE",
          });
        if (version !== csrfVersion) return null;
        csrfToken = result.data.csrfToken;
        return csrfToken;
      })
      .finally(() => {
        if (version === csrfVersion) csrfPromise = undefined;
      });
  }
  const token = await csrfPromise;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return token || ensureCsrf(signal);
}
export async function request(
  path,
  { method = "GET", body, signal, headers = {}, timeout = 15000 } = {},
) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  try {
    const mutation = !["GET", "HEAD"].includes(method);
    const h = new Headers(headers);
    h.set("Accept", "application/json");
    if (body !== undefined) h.set("Content-Type", "application/json");
    if (mutation) h.set("X-CSRF-Token", await ensureCsrf(controller.signal));
    const response = await fetch(apiBaseUrl + path, {
      method,
      headers: h,
      credentials: "include",
      signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      if (
        response.status === 403 ||
        (response.status === 401 && path !== "/auth/login")
      )
        resetCsrf();
      if (response.status === 401 && !path.startsWith("/auth/"))
        window.dispatchEvent(new Event("pcshop:auth-expired"));
      throw new ApiError(
        json?.error?.message || "Không thể xử lý yêu cầu. Vui lòng thử lại.",
        {
          status: response.status,
          code: json?.error?.code,
          fields: json?.error?.fields,
          details: json?.error?.details,
          requestId:
            json?.error?.requestId || response.headers.get("X-Request-Id"),
        },
      );
    }
    if (!json || !Object.hasOwn(json, "data"))
      throw new ApiError("Phản hồi máy chủ không hợp lệ.", {
        code: "INVALID_RESPONSE",
      });
    return json;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      timedOut
        ? "Yêu cầu quá thời gian chờ. Vui lòng thử lại."
        : "Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.",
      { code: timedOut ? "TIMEOUT" : "NETWORK_ERROR" },
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
