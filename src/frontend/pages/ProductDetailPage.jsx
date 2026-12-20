import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getProduct, getRelatedProducts } from "../services/catalog.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { PageState } from "../components/common/PageState.jsx";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { Button } from "../components/common/Button.jsx";
import { SelectField } from "../components/common/SelectField.jsx";
import { QuantityControl } from "../components/common/QuantityControl.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { ProductImage } from "../components/products/ProductImage.jsx";
import { ProductDescription } from "../components/products/ProductDescription.jsx";
import { ProductSection } from "../components/products/ProductSection.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { money } from "../utils/money.js";
import { useMockData } from "../config/runtime.js";
import { ProductEngagement } from "../components/products/ProductEngagement.jsx";
import { usePageMetadata } from "../components/common/RouteMetadata.jsx";
export function ProductDetailPage() {
  const { id } = useParams(),
    navigate = useNavigate();
  const result = useAsyncResource((signal) => getProduct(id, signal), id);
  usePageMetadata(result.data?.data?.name);
  const related = useAsyncResource(
    (signal) => getRelatedProducts(id, signal),
    id,
  );
  const [galleryImage, G] = useState("");
  const [skuId, S] = useState(""),
    [quantity, Q] = useState(1),
    [tab, T] = useState("description"),
    [error, E] = useState("");
  const { add, busy, requireAccount } = useStore();
  useEffect(() => {
    S("");
    G("");
    Q(1);
    T("description");
    E("");
  }, [id]);
  if (result.loading) return <PageState kind="loading" />;
  if (result.error)
    return (
      <PageState
        kind={result.error.status === 404 ? "empty" : "error"}
        title={
          result.error.status === 404
            ? "Không tìm thấy sản phẩm"
            : "Không tải được sản phẩm"
        }
        onRetry={result.error.status === 404 ? undefined : result.retry}
        home
      >
        {result.error.message}
      </PageState>
    );
  const product = result.data.data;
  const sku = product.skus.find((s) => s.id === skuId) || product.skus[0];
  const p = sku
    ? {
        ...product,
        ...sku,
        name: product.name,
        image: sku.image?.url || product.image,
      }
    : product;
  const max = Math.max(1, p.maxPurchasableQuantity ?? 99);
  const available = useMockData || p.availability === "in_stock";
  const canBuy = available && (useMockData || Boolean(sku));
  async function buy(checkout) {
    if (!(await requireAccount())) return;
    E("");
    const ok = await add(p.id, quantity);
    if (ok && checkout) navigate("/cart");
    if (!ok)
      E("Không thêm được sản phẩm. Vui lòng kiểm tra lại giỏ hoặc thử lại.");
  }
  return (
    <>
      <Breadcrumb text={product.name} />
      <section className="panel detail">
        <div className="product-gallery">
          <ProductImage
            className="product-main-image"
            src={galleryImage || p.image}
            alt={product.name}
          />
          {product.images?.length > 1 && (
            <div className="gallery-thumbnails">
              {product.images.map((image, i) => (
                <button
                  type="button"
                  key={image.url}
                  onClick={() => G(image.url)}
                  aria-label={"Xem ảnh sản phẩm " + (i + 1)}
                  aria-pressed={(galleryImage || p.image) === image.url}
                >
                  <ProductImage src={image.url} alt={"Ảnh " + (i + 1)} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div>
          <h1 className="heading">{product.name}</h1>
          {product.skus.length > 0 && (
            <SelectField
              label="Phiên bản sản phẩm"
              value={sku?.id || ""}
              onChange={(e) => {
                S(e.target.value);
                G("");
                Q(1);
                E("");
              }}
            >
              {product.skus.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name || s.code}
                </option>
              ))}
            </SelectField>
          )}
          <p className="stock">
            {useMockData
              ? "Chưa xác minh tồn kho"
              : available
                ? "Còn hàng"
                : "Tạm hết hàng"}{" "}
            • Bảo hành {p.warranty ?? "chưa cập nhật"}
            {p.warranty != null ? " tháng" : ""}
          </p>
          {p.old > p.price && <del>{money(p.old)}</del>}
          <p className="bigprice">{money(p.price)}</p>
          <QuantityControl
            value={quantity}
            onChange={Q}
            max={max}
            disabled={!canBuy || busy}
          />
          <Alert>{error}</Alert>
          <div className="action-row">
            <Button busy={busy} disabled={!canBuy} onClick={() => buy(true)}>
              MUA NGAY
            </Button>
            <Button
              variant="outline"
              busy={busy}
              disabled={!canBuy}
              onClick={() => buy(false)}
            >
              THÊM VÀO GIỎ
            </Button>
          </div>
        </div>
        <aside className="guarantee">
          <h2>Thông tin mua hàng</h2>
          <p>Phục vụ tại Hà Nội</p>
          <p>Phí giao hàng được xác nhận khi đặt hàng.</p>
          <p>
            Chính sách bảo hành áp dụng theo SKU và nội dung cửa hàng công bố.
          </p>
        </aside>
      </section>
      {!useMockData && (
        <ProductEngagement key={product.productId} product={product} />
      )}
      <section className="panel mt-4">
        <div
          className="action-row"
          role="tablist"
          aria-label="Thông tin sản phẩm"
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
              e.preventDefault();
              const target =
                e.key === "Home"
                  ? "description"
                  : e.key === "End"
                    ? "specs"
                    : tab === "description"
                      ? "specs"
                      : "description";
              T(target);
              requestAnimationFrame(() =>
                document.getElementById(target + "-tab").focus(),
              );
            }
          }}
        >
          <Button
            role="tab"
            tabIndex={tab === "description" ? 0 : -1}
            id="description-tab"
            aria-selected={tab === "description"}
            aria-controls="product-panel"
            variant={tab === "description" ? "primary" : "outline"}
            onClick={() => T("description")}
          >
            Mô tả
          </Button>
          <Button
            role="tab"
            tabIndex={tab === "specs" ? 0 : -1}
            id="specs-tab"
            aria-selected={tab === "specs"}
            aria-controls="product-panel"
            variant={tab === "specs" ? "primary" : "outline"}
            onClick={() => T("specs")}
          >
            Thông số kỹ thuật
          </Button>
        </div>
        <div
          id="product-panel"
          className="specdescription"
          role="tabpanel"
          aria-labelledby={
            tab === "description" ? "description-tab" : "specs-tab"
          }
        >
          {tab === "description" ? (
            <ProductDescription
              name={product.name}
              description={product.description}
            />
          ) : (
            <table>
              <tbody>
                {Object.entries({
                  "Mã SKU": sku?.code || p.id,
                  "Danh mục": p.category || "Đang cập nhật",
                  "Thương hiệu": p.brand || "Đang cập nhật",
                  "Bảo hành":
                    p.warranty != null
                      ? p.warranty + " tháng"
                      : "Đang cập nhật",
                }).map(([label, value]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{value}</td>
                  </tr>
                ))}
                {(
                  p.specifications ||
                  p.specs.map((text, i) => {
                    const split = text.indexOf(":");
                    return {
                      code: i,
                      label:
                        split > 0
                          ? text.slice(0, split)
                          : "Đặc điểm " + (i + 1),
                      value: split > 0 ? text.slice(split + 1) : text,
                    };
                  })
                ).map((spec, i) => (
                  <tr key={spec.code || i}>
                    <th scope="row">{spec.label}</th>
                    <td>
                      {Array.isArray(spec.value)
                        ? spec.value.join(", ")
                        : typeof spec.value === "boolean"
                          ? spec.value
                            ? "Có"
                            : "Không"
                          : typeof spec.value === "object"
                            ? JSON.stringify(spec.value)
                            : String(spec.value)}
                      {spec.unit ? " " + spec.unit : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
      {related.loading ? (
        <PageState kind="loading" title="Đang tải sản phẩm liên quan…" />
      ) : related.error ? (
        <PageState
          kind="error"
          title="Không tải được sản phẩm liên quan"
          onRetry={related.retry}
        >
          {related.error.message}
        </PageState>
      ) : (
        related.data.length > 0 && (
          <ProductSection
            title="SẢN PHẨM LIÊN QUAN"
            category={product.categorySlug || product.category}
            items={related.data}
          />
        )
      )}
    </>
  );
}
