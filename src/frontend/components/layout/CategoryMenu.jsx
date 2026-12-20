import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { categoryIcon } from "./category-icons.js";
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
        .map((category) => {
          const Icon = categoryIcon(category.slug);
          return (
            <div className="catrow" key={category.id || category.slug}>
              <Link to={url(category.slug)}>
                <Icon size={15} aria-hidden="true" />
                <span>{category.name}</span>
                {categories.some((c) => c.parentId === category.id) && (
                  <ChevronRight
                    size={13}
                    className="ml-auto"
                    aria-hidden="true"
                  />
                )}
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
          );
        })}
    </aside>
  );
}
