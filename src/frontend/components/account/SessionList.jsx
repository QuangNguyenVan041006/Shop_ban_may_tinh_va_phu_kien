import React, { useState } from "react";
import { request, resetCsrf } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Button } from "../common/Button.jsx";
import { Alert } from "../common/Alert.jsx";
const load = async (signal) =>
  (await request("/auth/sessions", { signal })).data;
export function SessionList() {
  const r = useAsyncResource(load, "sessions"),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  async function revoke(id, current) {
    B(true);
    try {
      await request("/auth/sessions/" + id, { method: "DELETE" });
      if (current) {
        resetCsrf();
        window.dispatchEvent(new Event("pcshop:auth-changed"));
      } else r.retry();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel formpanel account-form">
      <h2 className="heading">Phiên đăng nhập</h2>
      <Alert>{error || r.error?.message}</Alert>
      {r.loading ? (
        <p role="status">Đang tải phiên…</p>
      ) : r.error ? (
        <Button onClick={r.retry}>Thử lại</Button>
      ) : (
        r.data?.map((s) => (
          <article className="address-card" key={s.id}>
            <p>
              {s.current ? "Phiên hiện tại" : "Phiên khác"} · Hết hạn{" "}
              {new Date(s.expiresAt).toLocaleString("vi-VN")}
            </p>
            <Button
              variant="outline"
              busy={busy}
              onClick={() => revoke(s.id, s.current)}
            >
              Thu hồi phiên
            </Button>
          </article>
        ))
      )}
    </section>
  );
}
