import React from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { request } from "../services/http.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { PageState } from "../components/common/PageState.jsx";
import { usePageMetadata } from '../components/common/RouteMetadata.jsx';
export function ContentPage() {
  const { slug } = useParams(),
    [sp, setSp] = useSearchParams(),
    kind = sp.get("kind") === "policy" ? "policy" : "article",
    page = Math.max(1, Number(sp.get("page")) || 1);
  const r = useAsyncResource(
    (signal) =>
      request(
        slug
          ? "/content/" + encodeURIComponent(slug)
          : "/content?kind=" + kind + "&page=" + page,
        { signal },
      ),
    slug || kind + ":" + page,
  );
  usePageMetadata(slug?r.data?.data?.title:null,slug?r.data?.data?.excerpt:null);
  if (r.loading) return <PageState kind="loading" />;
  if (r.error)
    return (
      <PageState kind="error" title="Không tải được nội dung" onRetry={r.retry}>
        {r.error.message}
      </PageState>
    );
  return (
    <section className="panel experience-panel">
      {slug ? (
        <>
          <h1 className="heading">{r.data.data.title}</h1>
          <p>{r.data.data.excerpt}</p>
          <div className="content-prose">{r.data.data.body}</div>
        </>
      ) : (
        <>
          <h1 className="heading">
            {kind === "policy"
              ? "Chính sách cửa hàng"
              : "Tin và tư vấn sản phẩm"}
          </h1>
          <nav className="action-row">
            <Link to="/articles">Bài viết</Link>
            <Link to="/articles?kind=policy">Chính sách</Link>
          </nav>
          {!r.data.data.length && <p>Chưa có nội dung được công bố.</p>}
          {r.data.data.map((row) => (
            <article key={row.slug}>
              <h2>
                <Link to={"/articles/" + row.slug}>{row.title}</Link>
              </h2>
              <p>{row.excerpt}</p>
            </article>
          ))}
          {r.data.meta.totalPages > 1 && (
            <div className="action-row">
              <button
                disabled={page <= 1}
                onClick={() => setSp({ kind, page: page - 1 })}
              >
                Trang trước
              </button>
              <span>
                {page}/{r.data.meta.totalPages}
              </span>
              <button
                disabled={page >= r.data.meta.totalPages}
                onClick={() => setSp({ kind, page: page + 1 })}
              >
                Trang sau
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
