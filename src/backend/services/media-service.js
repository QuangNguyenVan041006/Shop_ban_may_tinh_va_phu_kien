export function mediaUrl(key) {
  if (typeof key !== "string") return null;
  let decoded;
  try {
    decoded = decodeURIComponent(key);
  } catch {
    return null;
  }
  if (
    !/^\/(assets|media)\/[a-zA-Z0-9_./ -]+$/.test(decoded) ||
    decoded.includes("..") ||
    decoded.includes("\\")
  )
    return null;
  return encodeURI(decoded);
}
export function internalTarget(value) {
  if (typeof value !== "string") return null;
  try {
    const decoded = decodeURIComponent(value);
    if (
      !decoded.startsWith("/") ||
      decoded.startsWith("//") ||
      (decoded.includes('\\') || [...decoded].some(c=>c.charCodeAt(0)<32))
    )
      return null;
    const url = new URL(value, "https://store.invalid");
    if (url.origin !== "https://store.invalid") return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
