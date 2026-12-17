import { FormField } from "../components/common/FormField.jsx";
import { Button } from "../components/common/Button.jsx";
import { SelectField } from "../components/common/SelectField.jsx";
import { Pagination } from "../components/common/Pagination.jsx";
import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { SlidersHorizontal } from "lucide-react";
import { ProductCard } from "../components/products/ProductCard.jsx";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { listProducts, getCatalogFilters } from "../services/catalog.js";
import { money } from "../utils/money.js";
export function CatalogPage() {
  const [sp, setSp] = useSearchParams();
  const category = sp.get("category") || "",
    q = sp.get("q") || "",
    sort = ["newest", "price_asc", "price_desc", "name_asc"].includes(
      sp.get("sort"),
    )
      ? sp.get("sort")
      : "newest",
    minPrice = sp.get("minPrice") || "",
    maxPrice = sp.get("maxPrice") || "",
    brand = sp.get("brand") || "";
  const rawPage = Number(sp.get("page"));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const params = {
    category,
    q,
    sort,
    minPrice,
    maxPrice,
    brand,
    page,
    pageSize: 12,
  };
  const result = useAsyncResource(
    (signal) => listProducts(params, signal),
    JSON.stringify(params),
  );
  const filters = useAsyncResource(getCatalogFilters, "filters");
  const categoryLabel =
    filters.data?.categories.find((c) => c.slug === category)?.name || category;
  function update(key, value) {
    setSp((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, String(value));
      else next.delete(key);
      if (key !== "page") next.delete("page");
      return next;
    });
  }
  const clear = () =>
    setSp((previous) => {
      const next = new URLSearchParams(previous);
      ["brand", "minPrice", "maxPrice", "sort", "page"].forEach((k) =>
        next.delete(k),
      );
      return next;
    });
  return (
    <>
      <Breadcrumb text={categoryLabel || "Tìm kiếm"} />
      <h1 className="heading">
        {q ? "Kết quả tìm kiếm: " + q : categoryLabel || "Tất cả sản phẩm"}
      </h1>
      <div className="catalog">
        <aside className="panel filters">
          <h2>
            <SlidersHorizontal size={18} /> Bộ lọc
          </h2>
          {filters.error ? (
            <PageState
              kind="error"
              title="Không tải được bộ lọc"
              onRetry={filters.retry}
            />
          ) : (
            <>
              <b>Danh mục</b>
              {filters.data?.categories.map((c) => (
                <Link
                  key={c.slug}
                  to={"/catalog?category=" + encodeURIComponent(c.slug)}
                >
                  {c.name}
                </Link>
              ))}

              <SelectField
                id="catalog-brand"
                label="Thương hiệu"
                value={brand}
                onChange={(e) => update("brand", e.target.value)}
                disabled={filters.loading}
              >
                <option value="">Tất cả</option>
                {filters.data?.brands.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name}
                  </option>
                ))}
              </SelectField>
            </>
          )}

          <FormField
            label="Giá tối thiểu"
            type="number"
            min="0"
            step="1"
            value={minPrice}
            onChange={(e) => update("minPrice", e.target.value)}
          />
          <SelectField
            id="catalog-price"
            label="Khoảng giá"
            value={maxPrice}
            onChange={(e) => update("maxPrice", e.target.value)}
          >
            <option value="">Tất cả</option>
            {[1000000, 5000000, 20000000, 50000000].map((n) => (
              <option key={n} value={n}>
                Đến {money(n)}
              </option>
            ))}
          </SelectField>
          <Button variant="outline" onClick={clear}>
            Đặt lại bộ lọc
          </Button>
        </aside>
        <div>
          <div className="panel toolbar">
            <span aria-live="polite">
              {result.loading
                ? "Đang tải…"
                : result.data
                  ? result.data.meta.total + " sản phẩm"
                  : "Không tải được dữ liệu"}
            </span>
            <div className="sort-label">
              <SelectField
                label="Sắp xếp sản phẩm"
                aria-label="Sắp xếp sản phẩm"
                value={sort}
                onChange={(e) => update("sort", e.target.value)}
              >
                <option value="newest">Mặc định</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
                <option value="name_asc">Tên A–Z</option>
              </SelectField>
            </div>
          </div>
          {result.loading ? (
            <PageState kind="loading" />
          ) : result.error ? (
            <PageState
              kind="error"
              title="Không tải được sản phẩm"
              onRetry={result.retry}
            >
              {result.error.message}
              {result.error.fields?.map((field, i) => (
                <p key={field.path + i}>{field.message}</p>
              ))}
              {result.error.requestId && (
                <p>Mã yêu cầu: {result.error.requestId}</p>
              )}
            </PageState>
          ) : !result.data.data.length ? (
            <PageState title="Không tìm thấy sản phẩm">
              <p>Thử từ khóa khác hoặc bỏ bớt bộ lọc.</p>
              <button className="outline" onClick={() => setSp({})}>
                Xem tất cả sản phẩm
              </button>
            </PageState>
          ) : (
            <>
              <div className="productgrid listing">
                {result.data.data.map((p) => (
                  <ProductCard key={p.id} p={p} />
                ))}
              </div>
              <Pagination
                page={page}
                totalPages={result.data.meta.totalPages}
                onChange={(n) => update("page", n)}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}
