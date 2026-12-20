import { request, ApiError } from "./http.js";
export async function getUpgradeAdvice(input, signal) {
  const { data } = await request(
    "/upgrade-advice?" + new URLSearchParams(input),
    { signal },
  );
  if (!Array.isArray(data?.items) || !data.meta)
    throw new ApiError("Dữ liệu tư vấn nâng cấp không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return data;
}
