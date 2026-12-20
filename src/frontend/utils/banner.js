export function isPlaceholderBanner(image = "") {
  return /^\/assets\/development-(hero|catalog)\.svg(?:\?.*)?$/.test(image);
}
