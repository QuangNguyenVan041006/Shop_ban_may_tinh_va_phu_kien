import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  Monitor,
  Store,
  Info,
  UserRound,
  ChevronDown,
  Menu,
  X,
  LayoutDashboard,
  Package,
  Layers,
  Tags,
  SlidersHorizontal,
  Warehouse,
  ShoppingCart,
  CreditCard,
  Landmark,
  Truck,
  TicketPercent,
  FileText,
  Image,
  GalleryHorizontalEnd,
  Star,
  Headphones,
  ChartNoAxesCombined,
  Settings,
  Mail,
  Users,
  LogOut,
  ArrowUpRight,
} from "lucide-react";
import { storeConfig } from "../../config/runtime.js";
import { logout } from "../../services/account.js";
import { can } from "./AdminCommon.jsx";

export const adminMenuGroups = [
  {
    title: "Quản lý bán hàng",
    items: [
      ["Sản phẩm", "/admin/products", "catalog.read", Package],
      ["Danh mục", "/admin/categories", "catalog.read", Layers],
      ["Thương hiệu", "/admin/brands", "catalog.read", Tags],
      ["Thông số", "/admin/specifications", "catalog.read", SlidersHorizontal],
      ["Kho hàng", "/admin/inventory", "inventory.read", Warehouse],
      ["Đơn hàng", "/admin/orders", "orders.read", ShoppingCart],
      ["Thanh toán", "/admin/payments", "payments.reconcile", CreditCard],
      [
        "Giao dịch ngân hàng",
        "/admin/bank-transfers",
        "payments.reconcile",
        Landmark,
      ],
      ["Vận đơn", "/admin/shipments", "orders.read", Truck],
    ],
  },
  {
    title: "Marketing & nội dung",
    items: [
      ["Ưu đãi", "/admin/promotions", "promotions.write", TicketPercent],
      ["Bài viết và chính sách", "/admin/content", "content.write", FileText],
      ["Banner", "/admin/banners", "content.write", Image],
      [
        "Bộ sưu tập ưu đãi",
        "/admin/deals",
        "content.write",
        GalleryHorizontalEnd,
      ],
      ["Duyệt đánh giá", "/admin/reviews", "content.write", Star],
    ],
  },
  {
    title: "Chăm sóc khách hàng",
    items: [["Hậu mãi", "/admin/after-sales", "support.read", Headphones]],
  },
  {
    title: "Báo cáo & hệ thống",
    items: [
      ["Báo cáo", "/admin/reports", "reports.read", ChartNoAxesCombined],
      [
        "Giao hàng & chính sách",
        "/admin/shipping-policy",
        "shipping.configure",
        Truck,
      ],
      [
        "Cài đặt thanh toán",
        "/admin/payment-settings",
        "payments.configure",
        Settings,
      ],
      ["Cài đặt email", "/admin/email-settings", "email.configure", Mail],
      ["Tài khoản", "/admin/users", "users.manage", Users],
    ],
  },
];

export function AdminLayout({ user, children }) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const drawer = useRef(null),
    toggle = useRef(null),
    navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawer.current?.querySelector("button,a")?.focus();
    const close = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    window.addEventListener("keydown", close);
    const resize = () => {
      if (window.innerWidth > 980) setOpen(false);
    };
    window.addEventListener("resize", resize);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", close);
      window.removeEventListener("resize", resize);
    };
  }, [open]);
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      navigate("/account");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const groups = adminMenuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(([, , permission]) => can(user, permission)),
    }))
    .filter((group) => group.items.length);
  return (
    <div className="admin-workspace">
      <div className="admin-topbar" role="banner">
        <button
          className="admin-menu-toggle"
          ref={toggle}
          aria-label="Mở menu quản trị"
          aria-expanded={open}
          aria-controls="admin-sidebar"
          onClick={() => setOpen(!open)}
        >
          <Menu size={23} />
        </button>
        <Link className="admin-brand" to="/admin">
          <Monitor size={35} strokeWidth={2} />
          <span>
            {storeConfig.name.split("&").map((part, index) => (
              <React.Fragment key={index}>
                {index > 0 && <em>&</em>}
                {part}
              </React.Fragment>
            ))}
          </span>
        </Link>
        <div className="admin-top-actions">
          <Link className="admin-top-link current" to="/admin">
            <Store size={21} />
            <span>Quản trị cửa hàng</span>
          </Link>
          <Link className="admin-top-link" to="/">
            <Info size={21} />
            <span>Về cửa hàng</span>
          </Link>
          <details className="admin-user-menu">
            <summary aria-label={"Menu tài khoản " + user.name}>
              <span className="admin-avatar">
                <UserRound size={21} />
              </span>
              <span className="admin-user-name">{user.name}</span>
              <ChevronDown size={17} />
            </summary>
            <div className="admin-user-dropdown">
              <strong>{user.name}</strong>
              <small>{user.roles.join(", ")}</small>
              <Link to="/account">
                <UserRound size={17} />
                Tài khoản của tôi
              </Link>
              <Link to="/">
                <Store size={17} />
                Về cửa hàng
              </Link>
              <button disabled={busy} onClick={signOut}>
                <LogOut size={17} />
                {busy ? "Đang đăng xuất…" : "Đăng xuất"}
              </button>
            </div>
          </details>
        </div>
      </div>
      {open && (
        <button
          className="admin-sidebar-overlay"
          aria-label="Đóng menu quản trị"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        ref={drawer}
        id="admin-sidebar"
        className={"admin-sidebar" + (open ? " is-open" : "")}
        onKeyDown={(e) => {
          if (!open || e.key !== "Tab") return;
          const focusable = [...drawer.current.querySelectorAll("a,button")];
          const first = focusable[0],
            last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }}
      >
        <button
          className="admin-drawer-close"
          aria-label="Đóng thanh điều hướng"
          onClick={() => {
            setOpen(false);
            toggle.current?.focus();
          }}
        >
          <X size={20} />
        </button>
        <nav className="admin-nav" aria-label="Điều hướng quản trị">
          <NavLink end to="/admin" onClick={() => setOpen(false)}>
            <LayoutDashboard size={21} />
            <span>Tổng quan</span>
          </NavLink>
          {groups.map((group) => (
            <div className="admin-nav-group" key={group.title}>
              <p>{group.title}</p>
              {group.items.map(([label, to, , Icon]) => (
                <NavLink key={to} to={to} onClick={() => setOpen(false)}>
                  <Icon size={20} strokeWidth={1.8} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <span className="admin-online-dot" />
          Không gian quản trị cửa hàng
        </div>
      </aside>
      <div className="admin-workarea">
        <h1 className="admin-sr-only">Quản trị cửa hàng</h1>
        {error && (
          <p role="alert" className="alert alert-error">
            {error}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

export function AdminOverview({ user }) {
  const shortcuts = adminMenuGroups
    .flatMap((g) => g.items)
    .filter(([, , permission]) => can(user, permission));
  return (
    <section className="panel admin-panel admin-overview">
      <span className="admin-eyebrow">KHÔNG GIAN LÀM VIỆC</span>
      <h2>Chào {user.name} 👋</h2>
      <p>
        Quản lý cửa hàng, theo dõi đơn hàng và cập nhật sản phẩm từ một nơi.
      </p>
      <div className="admin-overview-grid">
        {shortcuts.map(([label, to, , Icon]) => (
          <Link key={to} to={to}>
            <span className="admin-shortcut-icon">
              <Icon size={25} />
            </span>
            <strong>Quản lý {label.toLowerCase()}</strong>
            <ArrowUpRight size={19} />
          </Link>
        ))}
      </div>
    </section>
  );
}
