import { getConfig } from "../config/env.js";
export async function seedCatalog(db, mode) {
  if (!["development", "test"].includes(mode))
    throw Error("Catalog fixtures are only for local development/test");
  const url = new URL(getConfig().DATABASE_URL);
  if (
    !["127.0.0.1", "localhost", "::1"].includes(url.hostname) ||
    !/_(dev|test)$/.test(url.pathname)
  )
    throw Error(
      "Catalog fixtures require an isolated local *_dev or *_test database",
    );
  await db.$transaction(
    async (tx) => {
      const categories = {};
      for (const [slug, name] of [
        ["pc-gaming", "PC Gaming"],
        ["pc-workstation", "PC Workstation"],
        ["cpu", "CPU"],
        ["mainboard", "Mainboard"],
        ["ram", "RAM"],
        ["vga-card-man-hinh", "VGA - Card màn hình"],
        ["man-hinh", "Màn hình"],
        ["laptop", "Laptop"],
        ["o-cung-ssd-hdd", "Ổ cứng SSD, HDD"],
        ["tan-nhiet", "Tản nhiệt"],
        ["vo-case", "Vỏ Case"],
        ["nguon-psu", "Nguồn PSU"],
        ["ban-phim", "Bàn phím"],
        ["chuot", "Chuột"],
        ["tai-nghe", "Tai nghe"],
        ["ghe-gaming", "Ghế Gaming"],
      ])
        categories[slug] = await tx.category.upsert({
          where: { slug },
          create: { slug, name, imageKey: "/assets/development-catalog.svg" },
          update: {},
        });
      const brand = await tx.brand.upsert({
        where: { slug: "dev-catalog" },
        create: { name: "Danh mục phát triển", slug: "dev-catalog" },
        update: {},
      });
      const samples = [
        [
          "dev-pc-gaming",
          "PC Gaming mẫu — dữ liệu phát triển",
          "pc-gaming",
          15000000,
        ],
        [
          "dev-workstation",
          "PC Workstation mẫu — dữ liệu phát triển",
          "pc-workstation",
          25000000,
        ],
        ["dev-cpu", "CPU mẫu — dữ liệu phát triển", "cpu", 3500000],
        ["dev-ram", "RAM mẫu — dữ liệu phát triển", "ram", 1200000],
        [
          "dev-monitor",
          "Màn hình mẫu — dữ liệu phát triển",
          "man-hinh",
          4200000,
        ],
        ["dev-laptop", "Laptop mẫu — dữ liệu phát triển", "laptop", 18000000],
      ];
      const products = [];
      for (const [slug, name, categorySlug, price] of samples) {
        const p = await tx.product.upsert({
          where: { slug },
          create: {
            slug,
            name,
            categoryId: categories[categorySlug].id,
            brandId: brand.id,
            status: "active",
            description:
              "Sản phẩm minh họa để kiểm tra API và giao diện. Chưa phải dữ liệu kinh doanh, không xác nhận giá hoặc tồn kho thực tế.",
            source: "development-catalog-v1",
            sourceId: slug,
          },
          update: {},
        });
        products.push(p);
        const sku = await tx.sku.upsert({
          where: { code: slug.toUpperCase() },
          create: {
            productId: p.id,
            code: slug.toUpperCase(),
            name: "Phiên bản minh họa",
            price: BigInt(price),
            warrantyMonths: 12,
            active: true,
          },
          update: {},
        });
        if (
          !(await tx.productImage.findFirst({
            where: {
              productId: p.id,
              storageKey: "/assets/development-catalog.svg",
            },
          }))
        )
          await tx.productImage.create({
            data: {
              productId: p.id,
              storageKey: "/assets/development-catalog.svg",
              alt: "Ảnh minh họa sản phẩm phát triển",
              sortOrder: 0,
            },
          });
        const definition = await tx.specificationDefinition.upsert({
          where: {
            categoryId_code: {
              categoryId: categories[categorySlug].id,
              code: "data-source",
            },
          },
          create: {
            categoryId: categories[categorySlug].id,
            code: "data-source",
            label: "Nguồn dữ liệu",
            dataType: "string",
          },
          update: {},
        });
        await tx.specificationValue.upsert({
          where: {
            skuId_definitionId: { skuId: sku.id, definitionId: definition.id },
          },
          create: {
            skuId: sku.id,
            definitionId: definition.id,
            value: "Minh họa phát triển — chưa kiểm duyệt để kinh doanh",
          },
          update: {},
        });
      }
      for (const [code, title, slot, target, sortOrder] of [
        [
          "dev-main",
          "Danh mục PC và phụ kiện tại Hà Nội",
          "hero",
          "/catalog",
          0,
        ],
        [
          "dev-gaming",
          "Khám phá cấu hình PC mẫu",
          "promo",
          "/catalog?category=pc-gaming",
          0,
        ],
        [
          "dev-components",
          "Linh kiện máy tính",
          "promo",
          "/catalog?category=cpu",
          1,
        ],
        [
          "dev-monitor-banner",
          "Màn hình và góc làm việc",
          "promo",
          "/catalog?category=man-hinh",
          2,
        ],
      ])
        await tx.banner.upsert({
          where: { code },
          create: {
            code,
            title,
            slot,
            target,
            sortOrder,
            active: true,
            imageKey:
              slot === "hero"
                ? "/assets/development-hero.svg"
                : "/assets/development-catalog.svg",
          },
          update: {},
        });
      const deal = await tx.deal.upsert({
        where: { slug: "development-showcase" },
        create: {
          slug: "development-showcase",
          title: "Danh mục mẫu để kiểm tra giao diện",
          active: true,
        },
        update: {},
      });
      for (const [index, p] of products.entries())
        await tx.dealProduct.upsert({
          where: { dealId_productId: { dealId: deal.id, productId: p.id } },
          create: { dealId: deal.id, productId: p.id, sortOrder: index },
          update: {},
        });
    },
    { timeout: 20000 },
  );
}
