import React from "react";
import { Link } from "react-router-dom";
import { Monitor, ChevronRight } from "lucide-react";
import { url } from "../../utils/catalog.js";
import { Button } from "../common/Button.jsx";
export function CategoryMenu({ categories = [], loading, error, onRetry }) {
  if (loading)
    return (
      <aside className="categories">
        <p className="menu-message" role="status">
          Đang tải danh mục…
        </p>
      </aside>
    );
  if (error)
    return (
      <aside className="categories">
        <p className="menu-message" role="alert">
          Không tải được danh mục.
        </p>
        <Button variant="outline" onClick={onRetry}>
          Thử lại
        </Button>
      </aside>
    );
  if (!categories.length)
    return (
      <aside className="categories">
        <p className="menu-message">Chưa có danh mục.</p>
      </aside>
    );
  return (
    <aside className="categories">
      {categories
        .filter((c) => !c.parentId)
        .map((category) => (
          <div className="catrow" key={category.id || category.slug}>
            <Link to={url(category.slug)}>
              <Monitor size={15} />
              {category.name}
              <ChevronRight size={14} className="ml-auto" />
            </Link>
            {categories.some((c) => c.parentId === category.id) && (
              <div className="submenu">
                <h3>{category.name}</h3>
                {categories
                  .filter((c) => c.parentId === category.id)
                  .map((child) => (
                    <Link key={child.id || child.slug} to={url(child.slug)}>
                      {child.name}
                      <ChevronRight size={13} />
                    </Link>
                  ))}
              </div>
            )}
          </div>
        ))}
    </aside>
  );
}
