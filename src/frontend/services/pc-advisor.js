import { request, ApiError } from "./http.js";
export async function getPcAdvice(input, signal) {
  const response = await request("/pc-advisor?" + new URLSearchParams(input), {
    signal,
  });
  if (
    !Array.isArray(response.data?.items) ||
    !response.data.meta ||
    !response.data.criteria
  )
    throw new ApiError("Dữ liệu gợi ý PC không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return response.data;
}
