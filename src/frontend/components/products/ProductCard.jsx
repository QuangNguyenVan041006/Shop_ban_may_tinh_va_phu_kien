import { ProductImage } from "./ProductImage.jsx";
import { useMockData } from "../../config/runtime.js";
import React from "react";
import { Link } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import { useStore } from "../../context/StoreContext.jsx";
import { money } from "../../utils/money.js";

function ProductCard({ p }) {
  const { add } = useStore();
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
          className="buybutton"
          title={
            !useMockData ? "Mở chi tiết sản phẩm để chọn phiên bản" : undefined
          }
          disabled={!useMockData}
          onClick={() => add(p.id)}
        >
          <ShoppingCart size={16} />
          <span>THÊM VÀO GIỎ</span>
        </button>
        <span className="stock">
          {useMockData
            ? "Tham khảo"
            : p.availability === "in_stock"
              ? "Còn hàng"
              : "Tạm hết hàng"}
        </span>
      </div>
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
