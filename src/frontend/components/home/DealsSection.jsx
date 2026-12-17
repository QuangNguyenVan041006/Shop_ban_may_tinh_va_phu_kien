import React, { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { ProductCard } from "../products/ProductCard.jsx";
export function DealsSection({ collections = [], headingImage }) {
  const [selected, S] = useState(""),
    [offset, O] = useState(0);
  useEffect(() => {
    O(0);
  }, [selected]);
  if (!collections.length) return null;
  const current = collections.find((d) => d.id === selected) || collections[0];
  const items = current.products;
  return (
    <section className="section hot">
      <div className="dealhead">
        {headingImage ? (
          <img src={headingImage} alt="Deal HOT mỗi ngày" />
        ) : (
          <h2 className="deal-title">Sản phẩm nổi bật</h2>
        )}
        <div className="dealtabs">
          {collections.map((d) => (
            <button
              type="button"
              key={d.id}
              className={current.id === d.id ? "active" : ""}
              aria-pressed={current.id === d.id}
              onClick={() => S(d.id)}
            >
              {d.title}
            </button>
          ))}
        </div>
      </div>
      <div className="dealproducts">
        <button
          type="button"
          className="sliderarrow left"
          aria-label="Sản phẩm trước"
          disabled={!offset}
          onClick={() => O(Math.max(0, offset - 5))}
        >
          <ChevronLeft />
        </button>
        <div className="productgrid">
          {items.slice(offset, offset + 5).map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
        <button
          type="button"
          className="sliderarrow right"
          aria-label="Sản phẩm tiếp theo"
          disabled={offset + 5 >= items.length}
          onClick={() => O(offset + 5)}
        >
          <ChevronRight />
        </button>
      </div>
      {!items.length && (
        <p className="panel">Chưa có sản phẩm trong nhóm này.</p>
      )}
      <Link className="viewdeals" to="/catalog">
        Xem tất cả sản phẩm
      </Link>
    </section>
  );
}
