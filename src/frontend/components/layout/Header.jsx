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
  Phone,
  MapPin,
  Monitor,
  Headphones,
} from "lucide-react";
import { CategoryMenu } from "./CategoryMenu.jsx";
import { SearchSuggestions } from "./SearchSuggestions.jsx";
import { useMockData } from "../../config/runtime.js";
import { url } from "../../utils/catalog.js";
import { useStore } from "../../context/StoreContext.jsx";

function Header() {
  const menuRef = useRef(null);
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
      <div className="top">
        <div className="wrap topinner">
          <div className="toplinks">
            <Link to="/info/showroom">
              <MapPin size={14} /> Hệ thống showroom
            </Link>
            <Link to="/info/support">
              <Headphones size={14} /> Bán hàng trực tuyến
            </Link>
          </div>
          <div className="toplinks">
            <Link to="/info/news">Trang tin công nghệ</Link>
            <Link to="/build">TƯ VẤN BUILD PC</Link>
            <Link to="/info/news">Phần mềm hay</Link>
            {!identity.data && (
              <button onClick={() => setModal("Đăng ký")}>Đăng ký</button>
            )}
            {isStaff(identity.data) && (
              <Link to="/admin">{workspaceProfile(identity.data).title}</Link>
            )}
            <Link to={isStaff(identity.data) ? "/admin/profile" : "/account"}>
              {identity.data?.name || "Tài khoản"}
            </Link>
            {identity.data?.permissions?.length > 0 && (
              <Link to="/admin">Quản trị</Link>
            )}
            {!identity.data && (
              <button onClick={() => setModal("Đăng nhập")}>Đăng nhập</button>
            )}
          </div>
        </div>
      </div>
      <header>
        <div className="wrap head">
          <Link
            className="logo"
            to="/"
            aria-label={storeConfig.name + " - Trang chủ"}
          >
            <span className="store-wordmark">{storeConfig.name}</span>
          </Link>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              A(false);
              nav(
                "/catalog?q=" +
                  encodeURIComponent(q) +
                  (category ? "&category=" + encodeURIComponent(category) : ""),
              );
            }}
          >
            <select
              aria-label="Danh mục tìm kiếm"
              value={category}
              onChange={(e) => S(e.target.value)}
            >
              <option value="">Tất cả danh mục</option>
              {navigation.data?.map((c) => (
                <option key={c.id || c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              value={q}
              onChange={(e) => {
                Q(e.target.value);
                A(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") A(false);
              }}
              aria-label="Từ khóa tìm kiếm"
              placeholder="Tìm kiếm sản phẩm..."
            />
            <button aria-label="Tìm kiếm">
              <Search size={20} />
            </button>
            {!useMockData && suggestions && (
              <SearchSuggestions query={q} onChoose={() => A(false)} />
            )}
          </form>
          <div className="headerfeatures">
            <Link className="headitem" to="/info/support">
              <Phone />
              <span>
                Liên hệ cửa hàng<b>{storeConfig.phone || "Hà Nội"}</b>
              </span>
            </Link>
            <Link className="headitem" to="/build">
              <Monitor />
              <span>
                Xây dựng<b>Cấu hình PC</b>
              </span>
            </Link>
            <Link className="headitem cartlink" to="/cart">
              <ShoppingCart />
              <span>Giỏ hàng</span>
              <b className="cartcount">
                {Object.values(cart).reduce((a, b) => a + b, 0)}
              </b>
            </Link>
          </div>
        </div>
      </header>
      <nav className="nav">
        <div className="wrap navinner">
          <div className="navmenu" ref={menuRef} onMouseLeave={() => M(false)}>
            <button
              className="menubtn"
              aria-expanded={menu}
              onMouseEnter={() => M(true)}
              onClick={() => M(!menu)}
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
            .map((c) => (
              <Link key={c.slug} to={url(c.slug)}>
                <span className="navicon">
                  <Monitor size={16} />
                </span>
                {c.name.toUpperCase()}
              </Link>
            ))}{" "}
        </div>
      </nav>
    </>
  );
}

export { Header };
