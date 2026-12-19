import { AppError } from "../utils/app-error.js";
import {
  assertPermission,
  requireVersion,
  auditAdmin,
  catalogWriteLock,
} from "./admin-service.js";
import { commerceTransaction } from "./checkout-service.js";
export const productAdminInclude = {
  category: true,
  brand: true,
  images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
  skus: {
    include: {
      components: true,
      specifications: { include: { definition: true } },
      balances: { include: { warehouse: true } },
    },
    orderBy: { code: "asc" },
  },
};
async function checkReferences(tx, data) {
  if (
    !(await tx.category.findUnique({ where: { id: data.categoryId } })) ||
    !(await tx.brand.findUnique({ where: { id: data.brandId } }))
  )
    throw new AppError(
      422,
      "REFERENCE_INVALID",
      "Danh mục hoặc thương hiệu không hợp lệ.",
    );
}
export async function saveProduct(
  db,
  actor,
  id,
  data,
  expectedVersion,
  reason,
) {
  return commerceTransaction(db, async (tx) => {
    await assertPermission(tx, actor, "catalog.write");
    await catalogWriteLock(tx);
    await checkReferences(tx, data);
    const old = id ? await tx.product.findUnique({ where: { id } }) : null;
    if (id) requireVersion(old, expectedVersion);
    const duplicate = await tx.product.findUnique({
      where: { slug: data.slug },
      select: { id: true, name: true, status: true },
    });
    if (duplicate && duplicate.id !== id)
      throw new AppError(
        409,
        "PRODUCT_SLUG_CONFLICT",
        `Đường dẫn “${data.slug}” đã được dùng cho sản phẩm “${duplicate.name}”. Hãy chọn đường dẫn khác cho sản phẩm mới.`,
        [
          {
            path: "slug",
            message: `Đường dẫn “${data.slug}” đã được dùng cho sản phẩm “${duplicate.name}”. Hãy chọn đường dẫn khác cho sản phẩm mới.`,
            existingProductId: duplicate.id,
            existingProductStatus: duplicate.status,
          },
        ],
      );
    if (
      old &&
      old.categoryId !== data.categoryId &&
      (await tx.specificationValue.count({ where: { sku: { productId: id } } }))
    )
      throw new AppError(
        409,
        "SPEC_CATEGORY_CONFLICT",
        "Xóa các giá trị thông số cũ trước khi đổi danh mục sản phẩm.",
      );
    if (
      data.status === "active" &&
      id &&
      (await tx.sku.count({ where: { productId: id, active: true } })) === 0
    )
      throw new AppError(
        422,
        "SKU_REQUIRED",
        "Cần ít nhất một SKU hoạt động trước khi mở bán.",
      );
    if (!id && data.status === "active")
      throw new AppError(
        422,
        "SKU_REQUIRED",
        "Tạo sản phẩm nháp, thêm SKU rồi mới mở bán.",
      );
    const row = id
      ? await tx.product.update({
          where: { id },
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.product.create({ data });
    await auditAdmin(
      tx,
      actor,
      id ? "catalog.product-update" : "catalog.product-create",
      "product",
      row.id,
      old,
      data,
      reason,
    );
    return tx.product.findUnique({
      where: { id: row.id },
      include: productAdminInclude,
    });
  });
}
export async function saveSku(
  db,
  actor,
  productId,
  id,
  input,
  expectedVersion,
  reason,
) {
  return commerceTransaction(db, async (tx) => {
    await assertPermission(tx, actor, "catalog.write");
    await catalogWriteLock(tx);
    const product = await tx.product.findUnique({ where: { id: productId } });
    if (!product)
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy sản phẩm.");
    const old = id
      ? await tx.sku.findFirst({
          where: { id, productId },
          include: { components: true, specifications: true },
        })
      : null;
    if (id) requireVersion(old, expectedVersion);
    if (old && old.kind !== input.kind)
      throw new AppError(
        409,
        "SKU_KIND_IMMUTABLE",
        "Không đổi loại SKU đã tạo; hãy tạo SKU mới.",
      );
    if (
      new Set(input.components.map((c) => c.skuId)).size !==
        input.components.length ||
      new Set(input.specifications.map((s) => s.definitionId)).size !==
        input.specifications.length
    )
      throw new AppError(
        422,
        "DUPLICATE_VALUE",
        "Linh kiện hoặc thông số bị trùng.",
      );
    if (
      (input.kind === "stocked" && input.components.length) ||
      (input.kind === "bundle" && !input.components.length)
    )
      throw new AppError(
        422,
        "BUNDLE_INVALID",
        "Cấu hình linh kiện không hợp lệ với loại SKU.",
      );
    for (const c of input.components) {
      const part = await tx.sku.findUnique({ where: { id: c.skuId } });
      if (!part || part.id === id || part.kind !== "stocked")
        throw new AppError(
          422,
          "BUNDLE_INVALID",
          "Linh kiện phải là SKU có tồn riêng; không cho bundle lồng nhau.",
        );
    }
    for (const item of input.specifications) {
      const d = await tx.specificationDefinition.findUnique({
        where: { id: item.definitionId },
      });
      if (!d || d.categoryId !== product.categoryId || !d.active)
        throw new AppError(
          422,
          "SPEC_INVALID",
          "Thông số không thuộc danh mục hoặc đã ngừng dùng.",
        );
      const v = item.value,
        type = d.dataType;
      if (
        (["text", "string"].includes(type) && typeof v !== "string") ||
        (type === "number" && typeof v !== "number") ||
        (type === "boolean" && typeof v !== "boolean") ||
        (type === "list" && !Array.isArray(v))
      )
        throw new AppError(
          422,
          "SPEC_TYPE_INVALID",
          "Giá trị thông số sai kiểu dữ liệu.",
        );
    }
    const { components, specifications, ...fields } = input,
      data = {
        ...fields,
        price: BigInt(fields.price),
        compareAtPrice:
          fields.compareAtPrice === null ? null : BigInt(fields.compareAtPrice),
      };
    const row = id
      ? await tx.sku.update({
          where: { id },
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.sku.create({ data: { ...data, productId } });
    await tx.bundleComponent.deleteMany({ where: { bundleSkuId: row.id } });
    await tx.specificationValue.deleteMany({ where: { skuId: row.id } });
    for (const c of components)
      await tx.bundleComponent.create({
        data: {
          bundleSkuId: row.id,
          componentSkuId: c.skuId,
          quantity: c.quantity,
        },
      });
    for (const value of specifications)
      await tx.specificationValue.create({ data: { skuId: row.id, ...value } });
    await tx.product.update({
      where: { id: productId },
      data: { version: { increment: 1 } },
    });
    await auditAdmin(
      tx,
      actor,
      id ? "catalog.sku-update" : "catalog.sku-create",
      "sku",
      row.id,
      old,
      input,
      reason,
    );
    return tx.product.findUnique({
      where: { id: productId },
      include: productAdminInclude,
    });
  });
}
