import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Shapes, ArrowUpRight } from "lucide-react";
import { categoryArtwork } from "../../config/category-artwork.js";
import { url } from "../../utils/catalog.js";
export function QuickCategories({ categories = [] }) {
  if (!categories.length) return null;
  return (
    <section
      className="quick-categories-section"
      aria-labelledby="quick-categories-title"
    >
      <div className="quick-categories-heading">
        <div>
          <h2 id="quick-categories-title">Khám phá danh mục</h2>
          <p>Tìm sản phẩm phù hợp cho góc máy của bạn</p>
        </div>
        <span>{categories.length} danh mục</span>
      </div>
      <nav className="quick" aria-label="Danh mục nổi bật">
        {categories.map((c) => (
          <Link key={c.slug} to={url(c.slug)}>
            <span className="quick-category-picture">
              <CategoryPicture category={c} />
            </span>
            <span className="quick-category-name">{c.name}</span>
            {Number.isSafeInteger(c.productCount) && (
              <span className="quick-category-count">
                {c.productCount} sản phẩm
              </span>
            )}
            <ArrowUpRight
              className="quick-category-arrow"
              size={15}
              aria-hidden="true"
            />
          </Link>
        ))}
      </nav>
    </section>
  );
}

function CategoryPicture({ category }) {
  const [failed, setFailed] = useState("");
  const placeholder =
    !category.image ||
    /\/assets\/(development-[^/]+|local-display-device-\d+)\.svg(?:\?.*)?$/.test(
      category.image,
    );
  const image = placeholder ? categoryArtwork[category.slug] : category.image;
  if (!image || failed === image)
    return <Shapes size={44} aria-hidden="true" />;
  return (
    <img
      src={image}
      alt=""
      width="120"
      height="100"
      loading="lazy"
      onError={() => setFailed(image)}
    />
  );
}
