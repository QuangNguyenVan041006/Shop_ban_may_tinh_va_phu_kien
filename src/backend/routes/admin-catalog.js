import { publicUser } from "../services/account-service.js";
import { z } from "zod";
import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
import { validate, uuidSchema, pageMeta } from "../validators/common.js";
import {
  categoryInput,
  brandInput,
  specInput,
  productInput,
  skuInput,
  listQuery,
  version,
  reason,
  imageInput,
} from "../validators/admin.js";
import {
  requireUser,
  requirePermission,
  csrfGuard,
} from "../middlewares/security.js";
import {
  assertPermission,
  requireVersion,
  auditAdmin,
  catalogWriteLock,
} from "../services/admin-service.js";
import { commerceTransaction } from "../services/checkout-service.js";
import {
  saveProduct,
  saveSku,
  productAdminInclude,
} from "../services/admin-catalog-service.js";
export function adminCatalogRoutes(router, db, sessions) {
  const auth = requireUser(sessions),
    read = requirePermission(db, "catalog.read"),
    write = requirePermission(db, "catalog.write"),
    csrf = csrfGuard(sessions);
  for (const [path, model, schema] of [
    ["categories", "category", categoryInput],
    ["brands", "brand", brandInput],
    ["specifications", "specificationDefinition", specInput],
  ]) {
    router.get("/admin/" + path, auth, read, async (req, res) => {
      const { q, page, pageSize } = validate(listQuery, req.query),
        where = q
          ? {
              [model === "specificationDefinition" ? "label" : "name"]: {
                contains: q,
                mode: "insensitive",
              },
            }
          : {};
      const [rows, total] = await db.$transaction([
        db[model].findMany({
          where,
          orderBy: [
            { [model === "specificationDefinition" ? "label" : "name"]: "asc" },
            { id: "asc" },
          ],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db[model].count({ where }),
      ]);
      sendData(res, rows, 200, pageMeta(page, pageSize, total));
    });
    const save = async (req, res, archive = false) => {
      const id = req.params.id ? validate(uuidSchema, req.params.id) : null;
      const input = validate(
        archive
          ? z.object({ expectedVersion: version, reason }).strict()
          : id
            ? schema.extend({ expectedVersion: version, reason }).strict()
            : schema.extend({ reason }).strict(),
        req.body,
      );
      const { expectedVersion, reason: why, ...fields } = input;
      const result = await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, req.user, "catalog.write");
        await catalogWriteLock(tx);
        await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(74126001)");
        const old = id ? await tx[model].findUnique({ where: { id } }) : null;
        if (id) requireVersion(old, expectedVersion);
        const data = archive ? { active: false } : fields;
        if (model === "category" && data.parentId) {
          let parent = data.parentId,
            seen = new Set();
          while (parent) {
            if (parent === id || seen.has(parent))
              throw new AppError(
                422,
                "CATEGORY_CYCLE",
                "Danh mục không được tạo chu trình.",
              );
            seen.add(parent);
            const row = await tx.category.findUnique({ where: { id: parent } });
            if (!row)
              throw new AppError(
                422,
                "REFERENCE_INVALID",
                "Danh mục cha không tồn tại.",
              );
            parent = row.parentId;
          }
        }
        if (model === "specificationDefinition") {
          if (
            data.categoryId &&
            !(await tx.category.findUnique({ where: { id: data.categoryId } }))
          )
            throw new AppError(
              422,
              "REFERENCE_INVALID",
              "Danh mục không tồn tại.",
            );
          if (
            old &&
            !archive &&
            (old.categoryId !== data.categoryId ||
              old.dataType !== data.dataType) &&
            (await tx.specificationValue.count({ where: { definitionId: id } }))
          )
            throw new AppError(
              409,
              "SPEC_IN_USE",
              "Thông số đã có giá trị; tạo định nghĩa mới khi đổi danh mục hoặc kiểu.",
            );
        }
        const row = id
          ? await tx[model].update({
              where: { id },
              data: { ...data, version: { increment: 1 } },
            })
          : await tx[model].create({ data });
        await auditAdmin(
          tx,
          req.user,
          archive
            ? "catalog.archive"
            : id
              ? "catalog.update"
              : "catalog.create",
          model,
          row.id,
          old,
          data,
          why,
        );
        return row;
      });
      sendData(res, result, id ? 200 : 201);
    };
    router.post("/admin/" + path, auth, write, csrf, (req, res) =>
      save(req, res),
    );
    router.patch("/admin/" + path + "/:id", auth, write, csrf, (req, res) =>
      save(req, res),
    );
    router.delete("/admin/" + path + "/:id", auth, write, csrf, (req, res) =>
      save(req, res, true),
    );
  }
  router.get("/admin/products", auth, read, async (req, res) => {
    const { q, status, page, pageSize } = validate(listQuery, req.query);
    if (status && !["draft", "active", "archived"].includes(status))
      throw new AppError(422, "VALIDATION_ERROR", "Trạng thái không hợp lệ.");
    const where = {
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { slug: { contains: q, mode: "insensitive" } },
              {
                skus: { some: { code: { contains: q, mode: "insensitive" } } },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await db.$transaction([
      db.product.findMany({
        where,
        include: {
          category: true,
          brand: true,
          skus: { orderBy: { price: "asc" } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.product.count({ where }),
    ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
  router.get("/admin/products/:id", auth, read, async (req, res) => {
    const row = await db.product.findUnique({
      where: { id: validate(uuidSchema, req.params.id) },
      include: productAdminInclude,
    });
    if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy sản phẩm.");
    const inventoryVisible = (
      await publicUser(db, req.user)
    ).permissions.includes("inventory.read");
    sendData(res, {
      ...row,
      inventoryVisible,
      skus: row.skus.map((s) => ({
        ...s,
        balances: inventoryVisible ? s.balances : [],
      })),
    });
  });
  router.post("/admin/products", auth, write, csrf, async (req, res) => {
    const { reason: why, ...data } = validate(
      productInput.extend({ reason }).strict(),
      req.body,
    );
    sendData(res, await saveProduct(db, req.user, null, data, null, why), 201);
  });
  router.patch("/admin/products/:id", auth, write, csrf, async (req, res) => {
    const {
      reason: why,
      expectedVersion,
      ...data
    } = validate(
      productInput.extend({ reason, expectedVersion: version }).strict(),
      req.body,
    );
    sendData(
      res,
      await saveProduct(
        db,
        req.user,
        validate(uuidSchema, req.params.id),
        data,
        expectedVersion,
        why,
      ),
    );
  });
  router.delete("/admin/products/:id", auth, write, csrf, async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      body = validate(
        z.object({ reason, expectedVersion: version }).strict(),
        req.body,
      );
    const result = await commerceTransaction(db, async (tx) => {
      await assertPermission(tx, req.user, "catalog.write");
      await catalogWriteLock(tx);
      const old = await tx.product.findUnique({ where: { id } });
      requireVersion(old, body.expectedVersion);
      const row = await tx.product.update({
        where: { id },
        data: { status: "archived", version: { increment: 1 } },
      });
      await auditAdmin(
        tx,
        req.user,
        "catalog.product-archive",
        "product",
        id,
        old,
        row,
        body.reason,
      );
      return row;
    });
    sendData(res, result);
  });
  router.get("/admin/skus", auth, read, async (req, res) => {
    const { q, page, pageSize } = validate(listQuery, req.query),
      where = q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
              { product: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {};
    const [rows, total] = await db.$transaction([
      db.sku.findMany({
        where,
        include: { product: { select: { name: true, status: true } } },
        orderBy: [{ code: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.sku.count({ where }),
    ]);
    sendData(res, rows, 200, pageMeta(page, pageSize, total));
  });
  router.post(
    "/admin/products/:id/skus",
    auth,
    write,
    csrf,
    async (req, res) => {
      const { reason: why, ...data } = validate(
        z
          .object({
            code: z.string(),
            name: z.string(),
            kind: z.enum(["stocked", "bundle"]),
            price: z.number(),
            compareAtPrice: z.number().nullable().optional(),
            warrantyMonths: z.number(),
            active: z.boolean(),
            components: z.array(z.any()).optional(),
            specifications: z.array(z.any()).optional(),
            reason,
          })
          .strict(),
        req.body,
      );
      sendData(
        res,
        await saveSku(
          db,
          req.user,
          validate(uuidSchema, req.params.id),
          null,
          validate(skuInput, data),
          null,
          why,
        ),
        201,
      );
    },
  );
  router.patch(
    "/admin/products/:id/skus/:skuId",
    auth,
    write,
    csrf,
    async (req, res) => {
      const { reason: why, expectedVersion, ...data } = req.body || {};
      validate(z.object({ reason, expectedVersion: version }).strict(), {
        reason: why,
        expectedVersion,
      });
      sendData(
        res,
        await saveSku(
          db,
          req.user,
          validate(uuidSchema, req.params.id),
          validate(uuidSchema, req.params.skuId),
          validate(skuInput, data),
          expectedVersion,
          why,
        ),
      );
    },
  );
  router.delete(
    "/admin/products/:id/skus/:skuId",
    auth,
    write,
    csrf,
    async (req, res) => {
      const body = validate(
          z.object({ reason, expectedVersion: version }).strict(),
          req.body,
        ),
        id = validate(uuidSchema, req.params.skuId),
        productId = validate(uuidSchema, req.params.id);
      const result = await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, req.user, "catalog.write");
        await catalogWriteLock(tx);
        const old = await tx.sku.findFirst({ where: { id, productId } });
        requireVersion(old, body.expectedVersion);
        await tx.sku.update({
          where: { id },
          data: { active: false, version: { increment: 1 } },
        });
        await tx.product.update({
          where: { id: productId },
          data: { version: { increment: 1 } },
        });
        await auditAdmin(
          tx,
          req.user,
          "catalog.sku-disable",
          "sku",
          id,
          old,
          { active: false },
          body.reason,
        );
        return tx.product.findUnique({
          where: { id: productId },
          include: productAdminInclude,
        });
      });
      sendData(res, result);
    },
  );
  router.post(
    "/admin/products/:id/images",
    auth,
    write,
    csrf,
    async (req, res) => {
      const productId = validate(uuidSchema, req.params.id),
        body = validate(imageInput, req.body);
      const result = await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, req.user, "catalog.write");
        await assertPermission(tx, req.user, "media.write");
        await catalogWriteLock(tx);
        const product = await tx.product.findUnique({
          where: { id: productId },
        });
        requireVersion(product, body.expectedVersion);
        if (
          !(await tx.mediaAsset.findUnique({
            where: { storageKey: body.storageKey },
          }))
        )
          throw new AppError(
            422,
            "MEDIA_INVALID",
            "Chỉ gắn ảnh đã tải lên và được xử lý.",
          );
        if (
          body.skuId &&
          !(await tx.sku.findFirst({ where: { id: body.skuId, productId } }))
        )
          throw new AppError(
            422,
            "REFERENCE_INVALID",
            "SKU không thuộc sản phẩm.",
          );
        if ((await tx.productImage.count({ where: { productId } })) >= 20)
          throw new AppError(422, "IMAGE_LIMIT", "Tối đa 20 ảnh mỗi sản phẩm.");
        const image = await tx.productImage.create({
          data: {
            productId,
            skuId: body.skuId,
            storageKey: body.storageKey,
            alt: body.alt,
            sortOrder: body.sortOrder,
          },
        });
        await tx.product.update({
          where: { id: productId },
          data: { version: { increment: 1 } },
        });
        await auditAdmin(
          tx,
          req.user,
          "catalog.image-attach",
          "product",
          productId,
          null,
          image,
          body.reason,
        );
        return image;
      });
      sendData(res, result, 201);
    },
  );
  router.patch(
    "/admin/products/:id/images/:imageId",
    auth,
    write,
    csrf,
    async (req, res) => {
      const productId = validate(uuidSchema, req.params.id),
        imageId = validate(uuidSchema, req.params.imageId),
        body = validate(imageInput, req.body);
      const result = await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, req.user, "catalog.write");
        await assertPermission(tx, req.user, "media.write");
        await catalogWriteLock(tx);
        const product = await tx.product.findUnique({
          where: { id: productId },
        });
        requireVersion(product, body.expectedVersion);
        const old = await tx.productImage.findFirst({
          where: { id: imageId, productId },
        });
        if (!old) throw new AppError(404, "NOT_FOUND", "Không tìm thấy ảnh.");
        if (body.storageKey !== old.storageKey)
          throw new AppError(
            422,
            "MEDIA_IMMUTABLE",
            "Gỡ và tải ảnh mới để thay nội dung ảnh.",
          );
        if (
          body.skuId &&
          !(await tx.sku.findFirst({ where: { id: body.skuId, productId } }))
        )
          throw new AppError(
            422,
            "REFERENCE_INVALID",
            "SKU không thuộc sản phẩm.",
          );
        const row = await tx.productImage.update({
          where: { id: imageId },
          data: { alt: body.alt, sortOrder: body.sortOrder, skuId: body.skuId },
        });
        await tx.product.update({
          where: { id: productId },
          data: { version: { increment: 1 } },
        });
        await auditAdmin(
          tx,
          req.user,
          "catalog.image-update",
          "product",
          productId,
          old,
          row,
          body.reason,
        );
        return row;
      });
      sendData(res, result);
    },
  );
  router.delete(
    "/admin/products/:id/images/:imageId",
    auth,
    write,
    csrf,
    async (req, res) => {
      const productId = validate(uuidSchema, req.params.id),
        imageId = validate(uuidSchema, req.params.imageId),
        body = validate(
          z.object({ expectedVersion: version, reason }).strict(),
          req.body,
        );
      await commerceTransaction(db, async (tx) => {
        await assertPermission(tx, req.user, "catalog.write");
        await assertPermission(tx, req.user, "media.write");
        await catalogWriteLock(tx);
        const p = await tx.product.findUnique({ where: { id: productId } });
        requireVersion(p, body.expectedVersion);
        const row = await tx.productImage.findFirst({
          where: { id: imageId, productId },
        });
        if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy ảnh.");
        await tx.productImage.delete({ where: { id: imageId } });
        await tx.product.update({
          where: { id: productId },
          data: { version: { increment: 1 } },
        });
        await auditAdmin(
          tx,
          req.user,
          "catalog.image-detach",
          "product",
          productId,
          row,
          null,
          body.reason,
        );
      });
      sendData(res, { removed: true });
    },
  );
}
