import { useMockData } from "../config/runtime.js";
let cached;
export async function getPreviewCatalog(signal) {
  if (!useMockData)
    return { products: [], categories: [], groups: [], reference: null };
  cached ||= import("../data.js");
  const value = await cached;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return value;
}
