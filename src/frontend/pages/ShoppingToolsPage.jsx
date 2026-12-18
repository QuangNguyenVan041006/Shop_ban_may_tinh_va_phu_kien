import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { request } from "../services/http.js";
import { accountRequest } from "../services/experience.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { PageState } from "../components/common/PageState.jsx";
import { Button } from "../components/common/Button.jsx";
import { money } from "../utils/money.js";
import { Pager } from "../components/admin/AdminCommon.jsx";
export function ShoppingToolsPage({ kind }) {
  const [page, P] = useState(1),
    [error, E] = useState(""),
    [sp] = useSearchParams();
  const slugs = (sp.get("items") || "").split(",").filter(Boolean).slice(0, 4);
  const r = useAsyncResource(
    (signal) =>
      kind === "favorites"
        ? accountRequest("/favorites?page=" + page, { signal })
        : slugs.length
          ? request("/compare", { method: "POST", body: { slugs }, signal })
          : Promise.resolve({ data: [] }),
    kind + ":" + page + ":" + slugs.join(","),
  );
  if (r.loading) return <PageState kind="loading" />;
  if (r.error)
    return (
      <PageState
        kind="error"
        title="Không tải được danh sách"
        onRetry={r.retry}
      >
        {r.error.message}
      </PageState>
    );
  const rows = r.data.data;
  return (
    <section className="panel experience-panel">
      <h1 className="heading">
        {kind === "favorites" ? "Sản phẩm yêu thích" : "So sánh sản phẩm"}
      </h1>
      {error && <p role="alert">{error}</p>}
      {!rows.length && <p>Chưa chọn sản phẩm. Mở trang sản phẩm để thêm.</p>}
      {kind === "favorites" ? (
        <>
          <ul>
            {rows.map((row) => (
              <li key={row.productId}>
                <Link to={"/product/" + row.slug}>{row.name}</Link>{" "}
                <Button
                  onClick={async () => {
                    try {
                      await accountRequest("/favorites/" + row.productId, {
                        method: "DELETE",
                        body: {},
                      });
                      r.retry();
                    } catch (e) {
                      E(e.message);
                    }
                  }}
                >
                  Bỏ yêu thích
                </Button>
              </li>
            ))}
          </ul>
          <Pager meta={r.data.meta} page={page} onChange={P} />
        </>
      ) : (
        <div className="admin-table-wrap">
          <table className="comparison-table">
            <thead>
              <tr>
                <th>Thông tin</th>
                {rows.map((p) => (
                  <th key={p.id}>
                    <Link to={"/product/" + p.slug}>{p.name}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Giá từ</th>
                {rows.map((p) => (
                  <td key={p.id}>{money(p.priceFrom)}</td>
                ))}
              </tr>
              <tr>
                <th>Phiên bản và thông số</th>
                {rows.map((p) => (
                  <td key={p.id}>
                    {p.skus.map((s) => (
                      <div key={s.id}>
                        <b>
                          {s.name} — {money(s.price)}
                        </b>
                        <p>Bảo hành: {s.warrantyMonths} tháng</p>
                        <ul>
                          {s.specifications.map((v) => (
                            <li key={v.code}>
                              {v.label}:{" "}
                              {typeof v.value === "object"
                                ? JSON.stringify(v.value)
                                : String(v.value)}{" "}
                              {v.unit}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <Button
            onClick={() => {
              try {
                localStorage.removeItem("pcshop:compare:v1");
              } catch {}
              location.hash = "/compare";
            }}
          >
            Xóa danh sách so sánh
          </Button>
        </div>
      )}
    </section>
  );
}
