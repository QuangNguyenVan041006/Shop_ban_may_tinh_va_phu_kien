import React from "react";
import { Link } from "react-router-dom";
import { Monitor } from "lucide-react";
import { url } from "../../utils/catalog.js";
export function QuickCategories({ categories = [] }) {
  if (!categories.length) return null;
  return (
    <nav className="quick" aria-label="Danh mục nổi bật">
      {categories.map((c) => (
        <Link key={c.slug} to={url(c.slug)}>
          {c.image ? (
            <img src={c.image} alt="" loading="lazy" />
          ) : (
            <Monitor className="category-placeholder" aria-hidden="true" />
          )}
          {c.name}
        </Link>
      ))}
    </nav>
  );
}
