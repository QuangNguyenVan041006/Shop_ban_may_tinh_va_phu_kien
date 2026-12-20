import { ProductImage } from "./ProductImage.jsx";
import { useMockData } from "../../config/runtime.js";
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import { useStore } from "../../context/StoreContext.jsx";
import { money } from "../../utils/money.js";
import { getProduct } from "../../services/catalog.js";
import { upgradeLabels } from "../../../shared/upgrade-advice.js";

function ProductCard({ p, recommendation, upgrade }) {
  const { add, busy, requireAccount } = useStore();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const unavailable =
    (!useMockData && p.availability !== "in_stock") ||
    upgrade?.status === "incompatible";
  const selectedSkuId = recommendation?.skuId || upgrade?.skuId;
  async function addToCart() {
    if (adding || busy || unavailable) return;
    setAdding(true);
    setFeedback(null);
    try {
      if (!(await requireAccount())) return;
      let skuId = p.id;
      if (!useMockData) {
        const { data } = await getProduct(p.slug || p.productId || p.id);
        if (!selectedSkuId && data.skus.length !== 1) {
          navigate("/product/" + data.slug);
          return;
        }
        const sku = selectedSkuId
          ? data.skus.find((s) => s.id === selectedSkuId)
          : data.skus[0];
        if (!sku || sku.availability !== "in_stock") {
          setFeedback({
            error: true,
            message: "Sản phẩm vừa hết hàng. Vui lòng chọn sản phẩm khác.",
          });
          return;
        }
        skuId = sku.id;
      }
      const ok = await add(skuId);
      setFeedback({
        error: !ok,
        message: ok
          ? "Đã thêm vào giỏ hàng."
          : "Không thêm được sản phẩm. Vui lòng thử lại.",
      });
    } catch (error) {
      setFeedback({
        error: true,
        message: error.message || "Không tải được sản phẩm. Vui lòng thử lại.",
      });
    } finally {
      setAdding(false);
    }
  }
  return (
    <article
      className={
        "product" +
        (recommendation ? " advisor-card" : "") +
        (upgrade ? " upgrade-card" : "")
      }
    >
      {upgrade && (
        <span className={"upgrade-status upgrade-" + upgrade.status}>
          {upgradeLabels[upgrade.status]}
        </span>
      )}
      {recommendation && <span className="advisor-stock">✓ Còn hàng</span>}
      <Link to={"/product/" + (p.slug || p.id)}>
        <div className="pic">
          <ProductImage
            src={p.image}
            alt={p.name}
            loading="lazy"
            width="250"
            height="250"
          />
        </div>
        <h3>{p.name}</h3>
      </Link>
      <div className="pricewrap">
        <div>
          <strong>{money(p.price)}</strong>
          {p.old > p.price && <del>{money(p.old)}</del>}
        </div>
        {p.old > p.price && (
          <span className="discount">
            -{p.old > p.price ? Math.round(100 * (1 - p.price / p.old)) : 0}%
          </span>
        )}
      </div>
      {recommendation && (
        <>
          <dl className="advisor-specs">
            <div>
              <dt>CPU</dt>
              <dd>{recommendation.facts.cpu || "Chưa khai báo"}</dd>
            </div>
            <div>
              <dt>RAM</dt>
              <dd>{recommendation.facts.ramGB} GB</dd>
            </div>
            <div>
              <dt>SSD</dt>
              <dd>{recommendation.facts.ssdGB} GB</dd>
            </div>
            {recommendation.facts.gpu && (
              <div>
                <dt>GPU</dt>
                <dd>{recommendation.facts.gpu}</dd>
              </div>
            )}
          </dl>
          {recommendation.warnings.map((warning) => (
            <p className="advisor-warning" key={warning}>
              {warning}
            </p>
          ))}
          <div className="advisor-reasons">
            <h4>Gợi ý theo thông số:</h4>
            <ul>
              {recommendation.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        </>
      )}
      <div className="productbottom">
        {upgrade && (
          <div className="upgrade-card-advice">
            <dl>
              {upgrade.specifications.map((spec) => (
                <div key={spec.label}>
                  <dt>{spec.label}</dt>
                  <dd>{spec.value ?? "Chưa xác minh"}</dd>
                </div>
              ))}
            </dl>
            <ul>
              {upgrade.checks
                .filter((c) => c.status !== "compatible")
                .slice(0, 2)
                .map((c) => (
                  <li key={c.code}>{c.reason}</li>
                ))}
              {upgrade.status === "compatible" &&
                upgrade.checks
                  .filter((c) => c.status === "compatible")
                  .slice(0, 2)
                  .map((c) => <li key={c.code}>{c.reason}</li>)}
            </ul>
            <details>
              <summary>Xem {upgrade.checks.length} điều kiện kiểm tra</summary>
              <ul>
                {upgrade.checks.map((c) => (
                  <li key={c.code}>
                    {upgradeLabels[c.status]}: {c.reason}
                  </li>
                ))}
              </ul>
              <p>{upgrade.limits}</p>
            </details>
            {upgrade.status !== "compatible" && (
              <Link to="/info/support">
                Liên hệ cửa hàng để kiểm tra thêm →
              </Link>
            )}
          </div>
        )}
        {(recommendation || upgrade) && (
          <Link className="advisor-detail" to={"/product/" + p.slug}>
            Xem chi tiết
          </Link>
        )}
        <button
          type="button"
          className="buybutton"
          aria-label={"Thêm vào giỏ: " + p.name}
          aria-busy={adding || undefined}
          disabled={unavailable || adding || busy}
          onClick={addToCart}
        >
          <ShoppingCart size={16} />
          <span>{adding ? "ĐANG THÊM…" : "THÊM VÀO GIỎ"}</span>
        </button>
        <span className="stock">
          {useMockData
            ? "Tham khảo"
            : p.availability === "in_stock"
              ? "Còn hàng"
              : "Tạm hết hàng"}
        </span>
      </div>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>
      )}
      {p.specs?.length > 0 && (
        <div className="producttooltip">
          <b>{p.name}</b>
          <p>
            Giá bán: <strong>{money(p.price)}</strong>
          </p>
          <p>Bảo hành: {p.warranty} tháng</p>
          <hr />
          {p.specs.map((s) => (
            <p key={s}>✓ {s}</p>
          ))}
        </div>
      )}
    </article>
  );
}

export { ProductCard };
