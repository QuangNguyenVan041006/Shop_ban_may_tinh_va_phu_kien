import React, { useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../common/Button.jsx";
import { FormField } from "../common/FormField.jsx";
import { stored } from "../../utils/storage.js";
import { accountRequest } from "../../services/experience.js";
import { useStore } from "../../context/StoreContext.jsx";
export function ProductEngagement({ product }) {
  const { requireAccount } = useStore();
  const [error, E] = useState(""),
    [message, M] = useState(""),
    [busy, B] = useState(false),
    [page, P] = useState(1),
    [compare, C] = useState(() => stored("pcshop:compare:v1", []));
  const reviews = useAsyncResource(
      (signal) =>
        request(
          "/products/" +
            encodeURIComponent(product.slug) +
            "/reviews?page=" +
            page,
          { signal },
        ),
      product.id + ":" + page,
    ),
    eligible = useAsyncResource(
      (signal) =>
        accountRequest("/reviews/eligible?productId=" + product.productId, {
          signal,
        }),
      product.productId,
    );
  async function favorite() {
    if (!(await requireAccount())) return;
    E("");
    try {
      await accountRequest("/favorites/" + product.productId, {
        method: "PUT",
        body: {},
      });
      M("Đã lưu vào yêu thích.");
    } catch (e) {
      E(e.message);
    }
  }
  async function addCompare() {
    if (!(await requireAccount())) return;
    const list = Array.isArray(compare)
      ? compare.filter((v) => typeof v === "string").slice(0, 4)
      : [];
    if (list.includes(product.slug)) return;
    if (list.length >= 4) {
      E("Chỉ so sánh tối đa 4 sản phẩm.");
      return;
    }
    const next = [...list, product.slug];
    try {
      localStorage.setItem("pcshop:compare:v1", JSON.stringify(next));
      C(next);
      M("Đã thêm vào so sánh.");
    } catch {
      E("Trình duyệt không cho lưu danh sách.");
    }
  }
  async function review(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!(await requireAccount())) return;
    B(true);
    E("");
    try {
      await accountRequest("/reviews", {
        method: "POST",
        body: {
          orderItemId: f.get("orderItemId"),
          rating: Number(f.get("rating")),
          body: f.get("body"),
        },
      });
      eligible.retry();
      M("Đã gửi đánh giá; nội dung đang chờ duyệt.");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel experience-panel">
      <div className="action-row">
        <Button onClick={favorite}>Yêu thích sản phẩm</Button>
        <Link to="/favorites">Danh sách yêu thích</Link>
        <Button onClick={addCompare}>Thêm vào so sánh</Button>
        <Link
          to={
            "/compare?items=" +
            encodeURIComponent(
              (Array.isArray(compare) ? compare : []).join(","),
            )
          }
        >
          Xem so sánh
        </Link>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <h2>Đánh giá từ khách đã mua hàng</h2>
      {reviews.loading ? (
        <p>Đang tải đánh giá…</p>
      ) : reviews.error ? (
        <p role="alert">
          {reviews.error.message}{" "}
          <Button onClick={reviews.retry}>Thử lại</Button>
        </p>
      ) : (
        <>
          <p>
            {reviews.data.meta.total} đánh giá
            {reviews.data.meta.averageRating
              ? " · Trung bình " +
                reviews.data.meta.averageRating.toFixed(1) +
                "/5"
              : ""}
          </p>
          {reviews.data.data.map((row) => (
            <article key={row.id}>
              <b>{row.rating}/5 · Đã mua hàng</b>
              <p className="content-prose">{row.body}</p>
            </article>
          ))}
          {reviews.data.meta.totalPages > 1 && (
            <div className="action-row">
              <Button disabled={page <= 1} onClick={() => P(page - 1)}>
                Trang trước
              </Button>
              <Button
                disabled={page >= reviews.data.meta.totalPages}
                onClick={() => P(page + 1)}
              >
                Trang sau
              </Button>
            </div>
          )}
        </>
      )}
      {eligible.data?.data.length > 0 ? (
        <form className="admin-form" onSubmit={review}>
          <label>
            Sản phẩm đã mua
            <select name="orderItemId">
              {eligible.data.data.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.order.number} — {i.nameSnapshot}
                </option>
              ))}
            </select>
          </label>
          <label>
            Điểm đánh giá
            <select name="rating" defaultValue="5">
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}/5
                </option>
              ))}
            </select>
          </label>
          <FormField
            label="Nội dung đánh giá"
            name="body"
            as="textarea"
            minLength={10}
            maxLength={3000}
            required
          />
          <Button type="submit" busy={busy}>
            Gửi đánh giá
          </Button>
        </form>
      ) : (
        <p>
          Đăng nhập bằng tài khoản có đơn đã giao thành công để gửi đánh giá.
          Mỗi dòng sản phẩm trong đơn được đánh giá một lần.
        </p>
      )}
    </section>
  );
}
