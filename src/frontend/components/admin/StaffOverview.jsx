import React from "react";
import { Link } from "react-router-dom";
import {
  Store,
  ShoppingCart,
  Warehouse,
  Headphones,
  ArrowUpRight,
  ArrowRight,
  RefreshCw,
  ClipboardList,
  CheckCircle2,
} from "lucide-react";
import {
  workspaceProfile,
  workspaceRoleLabels,
} from "../../config/workspaces.js";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { can } from "./AdminCommon.jsx";
import { orderStatus } from "../../pages/OrdersPage.jsx";
import { caseLabels, caseKinds } from "../orders/AfterSales.jsx";
import { money } from "../../utils/money.js";

export function StaffOverview({ user, items }) {
  const profile = workspaceProfile(user),
    metrics = profile.metrics.filter((m) => can(user, m.permission));
  const queue =
    profile.queue && can(user, profile.queue.permission) ? profile.queue : null;
  const data = useAsyncResource(
    async (signal) => {
      const tasks = [
        ...metrics.map((m) => ({ kind: "metric", endpoint: m.endpoint })),
        ...(queue ? [{ kind: "queue", endpoint: queue.endpoint }] : []),
      ];
      const responses = await Promise.allSettled(
        tasks.map((t) => request(t.endpoint, { signal })),
      );
      const counts = metrics.map((_, index) => {
        const result = responses[index];
        if (
          result.status !== "fulfilled" ||
          !Number.isSafeInteger(result.value.meta?.total)
        )
          return null;
        return result.value.meta.total;
      });
      const result = queue ? responses.at(-1) : null;
      return {
        counts,
        rows:
          result?.status === "fulfilled" && Array.isArray(result.value.data)
            ? result.value.data
            : [],
        queueError: result?.status === "rejected" ? result.reason.message : "",
        partial: responses.some((r) => r.status === "rejected"),
      };
    },
    user.id + ":" + profile.key + ":" + user.permissions.join(","),
  );
  const ordered = profile.shortcuts
    .map((to) => items.find((item) => item[1] === to))
    .filter(Boolean);
  const shortcuts = [
    ...ordered,
    ...items.filter((item) => !profile.shortcuts.includes(item[1])),
  ].slice(0, profile.key === "owner" || profile.key === "admin" ? 6 : 8);
  const primary = items.find(
    (item) => item[1] === profile.primary?.split("?")[0],
  );
  const Icon =
    {
      owner: Store,
      admin: Store,
      sales: ShoppingCart,
      warehouse: Warehouse,
      support: Headphones,
    }[profile.key] || Store;
  return (
    <div className={"staff-dashboard staff-dashboard-" + profile.key}>
      <section className="staff-workspace-hero">
        <div>
          <span className="staff-role-pill">
            <Icon size={16} />
            {profile.eyebrow}
          </span>
          <h2>{profile.heading}</h2>
          <p>
            Chào {user.name}. {profile.description}
          </p>
          <span className="staff-role-description">
            {workspaceRoleLabels(user)}
          </span>
        </div>
        {primary && (
          <Link className="primary button-link" to={profile.primary}>
            {profile.primaryLabel}
            <ArrowUpRight size={18} />
          </Link>
        )}
      </section>
      {metrics.length > 0 && (
        <div className="staff-metrics" aria-label="Thống kê công việc">
          {metrics.map((metric, index) => (
            <Link key={metric.label} to={metric.to} className="staff-metric">
              <span>{metric.label}</span>
              <strong>{data.data?.counts[index] ?? "—"}</strong>
              <span className="staff-metric-link">
                Xem danh sách
                <ArrowRight size={14} />
              </span>
            </Link>
          ))}
        </div>
      )}
      {data.data?.partial && (
        <div className="staff-data-note" role="status">
          Một số số liệu chưa tải được.
          <button onClick={data.retry}>
            <RefreshCw size={14} />
            Tải lại
          </button>
        </div>
      )}
      <div className="staff-dashboard-columns">
        <section className="panel admin-panel staff-queue">
          <div className="staff-section-heading">
            <div>
              <span className="admin-eyebrow">CÔNG VIỆC ƯU TIÊN</span>
              <h3>{queue?.title || "Công cụ làm việc"}</h3>
            </div>
            <button
              className="bank-icon-button"
              aria-label="Làm mới công việc"
              onClick={data.retry}
            >
              <RefreshCw size={18} />
            </button>
          </div>
          {data.loading ? (
            <p role="status">Đang tải công việc…</p>
          ) : data.data?.queueError ? (
            <div className="staff-queue-error">
              <p role="alert">{data.data.queueError}</p>
              <button className="outline" onClick={data.retry}>
                Thử lại
              </button>
            </div>
          ) : queue && data.data?.rows.length ? (
            <div className="staff-work-list">
              {data.data.rows.map((row) => (
                <Link
                  key={row.id}
                  to={
                    queue.kind === "orders"
                      ? "/admin/orders/" + row.id
                      : "/admin/after-sales/" + row.id
                  }
                >
                  <span className="staff-work-icon">
                    <ClipboardList size={20} />
                  </span>
                  <div>
                    <strong>
                      {queue.kind === "orders"
                        ? row.number
                        : row.order?.number || "Hồ sơ hậu mãi"}
                    </strong>
                    <span>
                      {queue.kind === "orders"
                        ? orderStatus[row.status]
                        : caseKinds[row.kind] + " · " + caseLabels[row.status]}
                    </span>
                  </div>
                  {queue.kind === "orders" && <b>{money(row.grandTotal)}</b>}
                  <ArrowUpRight size={17} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="staff-queue-empty">
              <CheckCircle2 size={30} />
              <strong>
                {queue?.empty || "Chọn một công cụ bên dưới để bắt đầu."}
              </strong>
              <span>Các công việc mới sẽ được hiển thị tại đây.</span>
            </div>
          )}
          {queue && (
            <Link className="staff-view-all" to={queue.to}>
              Xem toàn bộ danh sách
              <ArrowRight size={15} />
            </Link>
          )}
        </section>
        <section className="panel admin-panel staff-workflow">
          <span className="admin-eyebrow">QUY TRÌNH LÀM VIỆC</span>
          <h3>Trọng tâm của bạn</h3>
          <ol>
            {profile.steps.map((step, index) => (
              <li key={step}>
                <span>{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <p>Các thao tác được hiển thị theo quyền tài khoản.</p>
        </section>
      </div>
      <section className="panel admin-panel staff-shortcuts">
        <div className="staff-section-heading">
          <div>
            <span className="admin-eyebrow">TRUY CẬP NHANH</span>
            <h3>Công cụ dành cho bạn</h3>
          </div>
        </div>
        <div className="admin-overview-grid">
          {shortcuts.map(([label, to, , ItemIcon]) => (
            <Link key={to} to={to}>
              <span className="admin-shortcut-icon">
                <ItemIcon size={25} />
              </span>
              <strong>{label}</strong>
              <ArrowUpRight size={18} />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
