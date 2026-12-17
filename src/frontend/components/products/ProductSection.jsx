import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { ProductCard } from "./ProductCard.jsx";
import { url } from "../../utils/catalog.js";
export function ProductSection({ title, items, category }) {
  return (
    <section className="section">
      <div className="sectionhead">
        <h2>
          <span />
          {title}
        </h2>
        <div className="sectionlinks">
          <Link to={url(category)}>
            Xem tất cả <ChevronRight size={14} />
          </Link>
        </div>
      </div>
      <div className="productgrid">
        {items.map((p) => (
          <ProductCard key={p.id} p={p} />
        ))}
      </div>
    </section>
  );
}
