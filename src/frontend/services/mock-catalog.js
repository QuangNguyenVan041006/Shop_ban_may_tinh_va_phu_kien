import { getPreviewCatalog } from "./preview-data.js";
import { slugify } from "../utils/slugify.js";
import { ApiError } from "./http.js";
const categoryMatches = (p, c) =>
  !c ||
  p.category === c ||
  slugify(p.category) === c ||
  (["linh-kien-may-tinh", "Linh kiện máy tính"].includes(c) &&
    [
      "CPU",
      "Mainboard",
      "RAM",
      "VGA - Card màn hình",
      "Ổ cứng SSD, HDD",
      "Tản nhiệt",
      "Vỏ Case",
      "Nguồn PSU",
    ].includes(p.category));
export async function listMockProducts(params, signal) {
  const { products } = await getPreviewCatalog(signal);
  let list = products.filter(
    (p) =>
      categoryMatches(p, params.category) &&
      slugify(p.name).includes(slugify(params.q || "")) &&
      (!params.brand ||
        p.brand === params.brand ||
        slugify(p.brand) === params.brand) &&
      (params.minPrice === undefined ||
        params.minPrice === "" ||
        p.price >= Number(params.minPrice)) &&
      (params.maxPrice === undefined ||
        params.maxPrice === "" ||
        p.price <= Number(params.maxPrice)),
  );
  if (params.sort === "price_asc")
    list.sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  if (params.sort === "price_desc")
    list.sort((a, b) => b.price - a.price || a.id.localeCompare(b.id));
  if (params.sort === "name_asc")
    list.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const page = Number(params.page) || 1,
    pageSize = Number(params.pageSize) || 12;
  return {
    data: list.slice((page - 1) * pageSize, page * pageSize),
    meta: {
      page,
      pageSize,
      total: list.length,
      totalPages: Math.ceil(list.length / pageSize),
    },
  };
}
export async function mockProduct(id, signal) {
  const { products } = await getPreviewCatalog(signal);
  const p = products.find((p) => p.id === id);
  if (!p)
    throw new ApiError("Không tìm thấy sản phẩm.", {
      status: 404,
      code: "NOT_FOUND",
    });
  return p;
}
export async function mockFilters(signal) {
  const { categories, products } = await getPreviewCatalog(signal);
  return {
    categories: categories.map((name) => ({
      id: slugify(name),
      name,
      slug: slugify(name),
      parentId: null,
      image: products.find((p) => p.category === name)?.image,
    })),
    brands: [...new Set(products.map((p) => p.brand))].map((name) => ({
      name,
      slug: slugify(name),
    })),
  };
}
export async function mockStorefront(signal) {
  const { products, reference } = await getPreviewCatalog(signal);
  const filters = await mockFilters(signal);
  const collections = [
    ["all", "Tất cả", products.filter((p) => p.id.startsWith("ttg-"))],
    ["intel", "PC Intel Gaming", products.filter((p) => p.brand === "Intel")],
    ["amd", "PC AMD Gaming", products.filter((p) => p.brand === "AMD")],
    [
      "workstation",
      "PC đồ họa làm việc",
      products.filter((p) => p.category === "PC Workstation"),
    ],
  ];
  return {
    banners: reference.banners.map((b, i) => ({
      id: b.image,
      title: b.title,
      image: b.image,
      target:
        i >= reference.banners.length - 3 && i === reference.banners.length - 2
          ? "/build"
          : "/catalog?category=pc-gaming",
      slot: i < reference.banners.length - 3 ? "hero" : "promo",
    })),
    featuredCategories: filters.categories.filter((c) =>
      [
        "PC Gaming",
        "PC Workstation",
        "CPU",
        "VGA - Card màn hình",
        "Màn hình",
        "Laptop",
      ].includes(c.name),
    ),
    deals: collections.map(([id, title, items]) => ({
      id,
      slug: id,
      title,
      products: items,
    })),
    dealHeadingImage: reference.dealTitle,
    sections: [
      "PC Gaming",
      "PC Workstation",
      "VGA - Card màn hình",
      "Màn hình",
      "Linh kiện máy tính",
      "Laptop",
    ].map((name) => ({
      category: { name, slug: slugify(name) },
      products: products.filter((p) => categoryMatches(p, name)).slice(0, 5),
    })),
  };
}
