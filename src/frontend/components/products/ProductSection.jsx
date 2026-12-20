import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { ProductCard } from "./ProductCard.jsx";
import { url } from "../../utils/catalog.js";
import { categoryIcon } from "../layout/category-icons.js";
export function ProductSection({ title, items, category }) {
  const Icon = categoryIcon(category || "");
  return (
    <section className="section collection-section">
      <div className="sectionhead">
        <div className="collection-heading">
          <span className="collection-icon">
            <Icon size={25} aria-hidden="true" />
          </span>
          <div>
            <p className="collection-eyebrow">KHÁM PHÁ BỘ SƯU TẬP</p>
            <h2>{title}</h2>
          </div>
        </div>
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
