import { ProductImage } from "./ProductImage.jsx";
import { useMockData } from "../../config/runtime.js";
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import { useStore } from "../../context/StoreContext.jsx";
import { money } from "../../utils/money.js";
import { getProduct } from "../../services/catalog.js";

function ProductCard({ p }) {
  const { add, busy } = useStore();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const unavailable = !useMockData && p.availability !== "in_stock";
  async function addToCart() {
    if (adding || busy || unavailable) return;
    setAdding(true);
    setFeedback(null);
    try {
      let skuId = p.id;
      if (!useMockData) {
        const { data } = await getProduct(p.slug || p.productId || p.id);
        if (data.skus.length !== 1) {
          navigate("/product/" + data.slug);
          return;
        }
        const sku = data.skus[0];
        if (sku.availability !== "in_stock") {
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
    <article className="product">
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
      <div className="productbottom">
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
