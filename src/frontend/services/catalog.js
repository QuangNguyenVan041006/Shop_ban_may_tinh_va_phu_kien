import { useMockData } from "../config/runtime.js";
import { request, ApiError } from "./http.js";
export { slugify } from "../utils/slugify.js";
const formatSpec = (value) =>
  Array.isArray(value)
    ? value.join(", ")
    : typeof value === "boolean"
      ? value
        ? "Có"
        : "Không"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
export function normalizeProduct(p) {
  const skus = (p.skus || []).map((s) => ({
    ...s,
    old: s.compareAtPrice ?? s.price,
    warranty: s.warrantyMonths,
    specs:
      s.specifications?.map(
        (v) =>
          v.label + ": " + formatSpec(v.value) + (v.unit ? " " + v.unit : ""),
      ) || [],
    availability: s.availability || "unavailable",
  }));
  const first = skus[0];
  return {
    ...p,
    productId: p.id,
    id: first?.id || p.id,
    slug: p.slug || p.id,
    name: p.name,
    image: p.thumbnail?.url || p.images?.[0]?.url || p.image,
    price: first?.price ?? p.priceFrom ?? p.price,
    old: first?.old ?? p.compareAtPrice ?? p.priceFrom ?? p.price,
    categorySlug: typeof p.category === "object" ? p.category?.slug : undefined,
    category: typeof p.category === "object" ? p.category?.name : p.category,
    brand: typeof p.brand === "object" ? p.brand?.name : p.brand,
    warranty: first?.warranty ?? p.warranty,
    specs: first?.specs || p.specs || [],
    availability:
      first?.availability ||
      p.availability ||
      (useMockData ? "preview" : "unavailable"),
    skus,
  };
}
function requireList(result) {
  if (
    !Array.isArray(result?.data) ||
    !result.meta ||
    !Number.isSafeInteger(result.meta.total) ||
    !Number.isSafeInteger(result.meta.totalPages)
  )
    throw new ApiError("Dữ liệu danh sách không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return { ...result, data: result.data.map(normalizeProduct) };
}
export async function listProducts(params = {}, signal) {
  if (useMockData) {
    const mock = await import("./mock-catalog.js");
    return requireList(await mock.listMockProducts(params, signal));
  }
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== "" && v != null) query.set(k, String(v));
  return requireList(await request("/products?" + query, { signal }));
}
export async function getProduct(id, signal) {
  if (useMockData) {
    const mock = await import("./mock-catalog.js");
    return { data: normalizeProduct(await mock.mockProduct(id, signal)) };
  }
  const result = await request("/products/" + encodeURIComponent(id), {
    signal,
  });
  if (!result.data?.id || !Array.isArray(result.data.skus))
    throw new ApiError("Thông tin sản phẩm không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return { data: normalizeProduct(result.data) };
}
export async function getCatalogFilters(signal) {
  if (useMockData)
    return (await import("./mock-catalog.js")).mockFilters(signal);
  const [c, b] = await Promise.all([
    request("/categories", { signal }),
    request("/brands", { signal }),
  ]);
  if (!Array.isArray(c.data) || !Array.isArray(b.data))
    throw new ApiError("Dữ liệu bộ lọc không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return { categories: c.data, brands: b.data };
}
export async function getCategories(signal) {
  if (useMockData)
    return (await (await import("./mock-catalog.js")).mockFilters(signal))
      .categories;
  const result = await request("/categories", { signal });
  if (!Array.isArray(result.data))
    throw new ApiError("Dữ liệu danh mục không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return result.data;
}
export async function getRelatedProducts(id, signal) {
  if (useMockData) {
    const mock = await import("./mock-catalog.js"),
      p = await mock.mockProduct(id, signal);
    const list = await mock.listMockProducts(
      { category: p.category, page: 1, pageSize: 6 },
      signal,
    );
    return list.data
      .filter((item) => item.id !== id)
      .slice(0, 5)
      .map(normalizeProduct);
  }
  const result = await request(
    "/products/" + encodeURIComponent(id) + "/related",
    { signal },
  );
  if (!Array.isArray(result.data))
    throw new ApiError("Dữ liệu sản phẩm liên quan không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return result.data.map(normalizeProduct);
}
export async function getStorefront(signal) {
  const result = useMockData
    ? { data: await (await import("./mock-catalog.js")).mockStorefront(signal) }
    : await request("/storefront", { signal });
  const value = result.data;
  if (
    !value ||
    !Array.isArray(value.banners) ||
    !Array.isArray(value.deals) ||
    !Array.isArray(value.sections) ||
    !Array.isArray(value.featuredCategories)
  )
    throw new ApiError("Dữ liệu trang chủ không hợp lệ.", {
      code: "INVALID_RESPONSE",
    });
  return {
    ...value,
    deals: value.deals.map((d) => ({
      ...d,
      products: d.products.map(normalizeProduct),
    })),
    sections: value.sections.map((s) => ({
      ...s,
      products: s.products.map(normalizeProduct),
    })),
  };
}
