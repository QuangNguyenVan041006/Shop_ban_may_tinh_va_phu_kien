import { currentUser } from "../../services/account.js";
import { isStaff, workspaceProfile } from "../../config/workspaces.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { getCategories } from "../../services/catalog.js";
import { storeConfig } from "../../config/runtime.js";
import React from "react";
import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Search,
  ShoppingCart,
  Menu,
  MapPin,
  Monitor,
  Headphones,
  Wrench,
  Sparkles,
  X,
} from "lucide-react";
import { categoryIcon } from "./category-icons.js";
import { SearchCategorySelect } from "./SearchCategorySelect.jsx";
import { ThemeToggle } from "./ThemeToggle.jsx";
import { CategoryMenu } from "./CategoryMenu.jsx";
import { SearchSuggestions } from "./SearchSuggestions.jsx";
import { useMockData } from "../../config/runtime.js";
import { url } from "../../utils/catalog.js";
import { useStore } from "../../context/StoreContext.jsx";

function Header() {
  const menuRef = useRef(null);
  const menuOpenedByHover = useRef(false);
  const searchRef = useRef(null);
  const identity = useAsyncResource(currentUser, "header-user");
  useEffect(() => {
    window.addEventListener("pcshop:auth-changed", identity.retry);
    window.addEventListener("pcshop:auth-expired", identity.retry);
    window.addEventListener("pcshop:profile-changed", identity.retry);
    window.addEventListener("focus", identity.retry);
    return () => {
      window.removeEventListener("pcshop:auth-changed", identity.retry);
      window.removeEventListener("pcshop:auth-expired", identity.retry);
      window.removeEventListener("pcshop:profile-changed", identity.retry);
      window.removeEventListener("focus", identity.retry);
    };
  }, [identity.retry]);
  const navigation = useAsyncResource(getCategories, "navigation");
  const { cart, setModal } = useStore(),
    nav = useNavigate(),
    location = useLocation();
  const [q, Q] = useState(""),
    [suggestions, A] = useState(false),
    [category, S] = useState(""),
    [menu, M] = useState(false);
  useEffect(() => {
    M(false);
    const params = new URLSearchParams(location.search);
    Q(params.get("q") || "");
    S(params.get("category") || "");
  }, [location]);
  useEffect(() => {
    if (!suggestions) return;
    const dismiss = (event) => {
      if (!searchRef.current?.contains(event.target)) A(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [suggestions]);
  useEffect(() => {
    if (!menu) return;
    function dismiss(e) {
      if (e.type === "keydown" && e.key === "Escape") {
        M(false);
        menuRef.current?.querySelector("button")?.focus();
      } else if (
        e.type === "pointerdown" &&
        !menuRef.current?.contains(e.target)
      )
        M(false);
    }
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [menu]);
  return (
    <>
      <div className="top storefront-top">
        <div className="wrap topinner">
          <div className="toplinks top-services">
            <Link className="top-pill" to="/info/showroom">
              <MapPin size={16} /> Showroom Hà Nội
            </Link>
            <Link className="top-pill" to="/info/support">
              <Headphones size={16} /> Tư vấn mua hàng
            </Link>
          </div>
          <div className="toplinks top-account">
            {!identity.data && (
              <button onClick={() => setModal("Đăng ký")}>Đăng ký</button>
            )}
            {isStaff(identity.data) && (
              <Link to="/admin">{workspaceProfile(identity.data).title}</Link>
            )}
            {identity.data && (
              <Link to={isStaff(identity.data) ? "/admin/profile" : "/account"}>
                {identity.data.name}
              </Link>
            )}
            {!identity.data && (
              <button onClick={() => setModal("Đăng nhập")}>Đăng nhập</button>
            )}
          </div>
        </div>
      </div>
      <header className="storefront-header">
        <div className="wrap head">
          <Link
            className="logo"
            to="/"
            aria-label={storeConfig.name + " - Trang chủ"}
          >
            <span className="store-logo-icon">
              <Monitor size={34} strokeWidth={2} />
            </span>
            <span className="store-brand">
              <span className="store-wordmark">{storeConfig.name}</span>
              <span className="store-brand-caption">
                MÁY TÍNH & PHỤ KIỆN · HÀ NỘI
              </span>
            </span>
          </Link>
          <div
            className="header-search-area"
            ref={searchRef}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) A(false);
            }}
          >
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault();
                A(false);
                nav(
                  "/catalog?q=" +
                    encodeURIComponent(q) +
                    (category
                      ? "&category=" + encodeURIComponent(category)
                      : ""),
                );
              }}
            >
              <SearchCategorySelect
                onOpen={() => A(false)}
                categories={navigation.data || []}
                value={category}
                onChange={(value) => {
                  S(value);
                  A(false);
                }}
              />
              <div className="search-input-area">
                <input
                  value={q}
                  onFocus={() => {
                    if (q.trim().length >= 2) A(true);
                  }}
                  onChange={(e) => {
                    Q(e.target.value);
                    A(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") A(false);
                  }}
                  aria-label="Từ khóa tìm kiếm"
                  placeholder="Bạn đang tìm gì hôm nay?"
                />
                {q && (
                  <button
                    type="button"
                    className="search-clear"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => {
                      Q("");
                      A(false);
                      searchRef.current?.querySelector("input")?.focus();
                    }}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
              <button className="search-submit" aria-label="Tìm kiếm">
                <Search size={20} />
              </button>
              {!useMockData && suggestions && (
                <SearchSuggestions query={q} onChoose={() => A(false)} />
              )}
            </form>
            <div className="header-search-hints">
              <Link className="advisor-entry" to="/pc-advisor">
                <Sparkles size={13} aria-hidden="true" />
                Gợi ý PC
              </Link>
              <Link className="upgrade-header-entry" to="/upgrade-advice">Nâng cấp RAM / SSD</Link>
              <span>Gợi ý:</span>
              {(navigation.data || [])
                .filter((c) => !c.parentId)
                .slice(0, 3)
                .map((c) => (
                  <Link key={c.slug} to={url(c.slug)}>
                    {c.name}
                  </Link>
                ))}
            </div>
          </div>
          <div className="headerfeatures">
            <Link
              className="headitem"
              to="/build"
              aria-label="Xây dựng cấu hình PC"
            >
              <Wrench />
              <span>Build PC</span>
            </Link>
            <Link
              className="headitem cartlink"
              to="/cart"
              aria-label="Giỏ hàng"
            >
              <ShoppingCart />
              <span>Giỏ hàng</span>
              <b className="cartcount">
                {Object.values(cart).reduce((a, b) => a + b, 0)}
              </b>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <nav className="nav storefront-nav">
        <div className="wrap navinner">
          <div
            className="navmenu"
            ref={menuRef}
            onMouseLeave={() => {
              menuOpenedByHover.current = false;
              M(false);
            }}
          >
            <button
              className="menubtn"
              aria-expanded={menu}
              onMouseEnter={() => {
                if (window.matchMedia("(hover: hover)").matches && !menu) {
                  menuOpenedByHover.current = true;
                  M(true);
                }
              }}
              onClick={() => {
                if (menuOpenedByHover.current) {
                  menuOpenedByHover.current = false;
                  M(true);
                } else M(!menu);
              }}
            >
              <Menu size={19} /> DANH MỤC SẢN PHẨM
            </button>
            {menu && (
              <div className="dropdown">
                <CategoryMenu
                  categories={navigation.data || []}
                  loading={navigation.loading}
                  error={navigation.error}
                  onRetry={navigation.retry}
                />
              </div>
            )}
          </div>
          {(navigation.data || [])
            .filter((c) => !c.parentId)
            .slice(0, 6)
            .map((c) => {
              const Icon = categoryIcon(c.slug);
              return (
                <Link key={c.slug} to={url(c.slug)}>
                  <span className="navicon">
                    <Icon size={18} />
                  </span>
                  {c.name.toUpperCase()}
                </Link>
              );
            })}{" "}
        </div>
      </nav>
    </>
  );
}

export { Header };
