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
} from "lucide-react";
import { storeConfig } from "../../config/runtime.js";
import { logout } from "../../services/account.js";
import { can } from "./AdminCommon.jsx";
import {
  workspaceProfile,
  workspaceMenuRoutes,
  workspaceRoleLabels,
} from "../../config/workspaces.js";
import { StaffOverview } from "./StaffOverview.jsx";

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
  const profile = workspaceProfile(user),
    allowedRoutes = workspaceMenuRoutes(user);
  const RoleIcon =
    {
      owner: Store,
      admin: Store,
      sales: ShoppingCart,
      warehouse: Warehouse,
      support: Headphones,
    }[profile.key] || UserRound;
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
      navigate("/staff/login", {
        replace: true,
        state: { message: "Bạn đã đăng xuất. Đăng nhập để tiếp tục làm việc." },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const groups = adminMenuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        ([, to, permission]) =>
          can(user, permission) && (!allowedRoutes || allowedRoutes.has(to)),
      ),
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
            <RoleIcon size={21} />
            <span>{profile.title}</span>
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
              <small>{workspaceRoleLabels(user)}</small>
              <Link to="/admin/profile">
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
              <p>
                {group.title === "Quản lý bán hàng"
                  ? {
                      sales: "Bán hàng & đơn hàng",
                      warehouse: "Kho & giao nhận",
                      support: "Tra cứu đơn hàng",
                    }[profile.key] || group.title
                  : group.title === "Chăm sóc khách hàng" &&
                      profile.key === "warehouse"
                    ? "Hàng hoàn & kiểm tra"
                    : group.title}
              </p>
              {group.items.map(([label, to, , Icon]) => (
                <NavLink key={to} to={to} onClick={() => setOpen(false)}>
                  <Icon size={20} strokeWidth={1.8} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
          <div className="admin-nav-group">
            <p>Tài khoản làm việc</p>
            <NavLink to="/admin/profile" onClick={() => setOpen(false)}>
              <UserRound size={20} />
              <span>Hồ sơ của tôi</span>
            </NavLink>
          </div>
        </nav>
        <div className="admin-sidebar-foot">
          <span className="admin-online-dot" />
          {profile.title}
        </div>
      </aside>
      <div className="admin-workarea">
        <h1 className="admin-sr-only">{profile.title}</h1>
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
  const allowed = workspaceMenuRoutes(user);
  const shortcuts = adminMenuGroups
    .flatMap((g) => g.items)
    .filter(
      ([, to, permission]) =>
        can(user, permission) && (!allowed || allowed.has(to)),
    );
  return <StaffOverview user={user} items={shortcuts} />;
}
