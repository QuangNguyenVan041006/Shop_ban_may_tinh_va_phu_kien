const env = import.meta.env;
export const useMockData = env.DEV && env.VITE_DATA_SOURCE === "mock";
export const apiBaseUrl = (env.VITE_API_BASE_URL || "/api/v1").replace(
  /\/$/,
  "",
);
export const storeConfig = Object.freeze({
  name: env.VITE_STORE_NAME || "PC & Phụ kiện",
  city: "Hà Nội",
  address: env.VITE_STORE_ADDRESS || "",
  phone: env.VITE_STORE_PHONE || "0386418013",
  email: env.VITE_STORE_EMAIL || "nguyenvanquang2006x@gmail.com",
});
