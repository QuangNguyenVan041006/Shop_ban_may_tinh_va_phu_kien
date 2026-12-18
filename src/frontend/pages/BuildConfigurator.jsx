import React, { useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { request } from "../services/http.js";
import { accountRequest } from "../services/experience.js";
import { fetchCart } from "../services/cart.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { useStore } from "../context/StoreContext.jsx";
import { Button } from "../components/common/Button.jsx";
import { FormField } from "../components/common/FormField.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { money } from "../utils/money.js";
const names = {
  cpu: "CPU",
  mainboard: "Mainboard",
  ram: "RAM",
  gpu: "VGA",
  case: "Vỏ case",
  psu: "Nguồn",
  storage: "Ổ cứng",
  cooler: "Tản nhiệt",
};
const labels = {
  compatible: "Phù hợp theo thông số đã khai báo",
  incompatible: "Có xung đột",
  unknown: "Chưa đủ dữ liệu",
};
function Slot({ slot, value, onChange, parts }) {
  const [q, Q] = useState(""),
    [page, P] = useState(1),
    [filter, F] = useState(true);
  const r = useAsyncResource(
    (signal) =>
      request(
        "/builds/options?slot=" +
          slot +
          "&page=" +
          page +
          "&q=" +
          encodeURIComponent(q),
        { signal },
      ),
    slot + ":" + page + ":" + q,
  );
  const eq = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
  function compatible(candidate) {
    const c = candidate.compatibility,
      cpu = parts.cpu?.compatibility,
      board = parts.mainboard?.compatibility;
    if (
      slot === "cpu" &&
      c.socket &&
      board?.socket &&
      !eq(c.socket, board.socket)
    )
      return false;
    if (
      slot === "mainboard" &&
      c.socket &&
      cpu?.socket &&
      !eq(c.socket, cpu.socket)
    )
      return false;
    if (
      slot === "ram" &&
      c.memoryType &&
      board?.memoryType &&
      !eq(c.memoryType, board.memoryType)
    )
      return false;
    return true;
  }
  return (
    <div className="build-slot">
      <FormField
        label={"Tìm " + names[slot]}
        value={q}
        maxLength={150}
        onChange={(e) => {
          Q(e.target.value);
          P(1);
        }}
      />
      <label>
        {names[slot]}
        <select
          aria-label={names[slot]}
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Chưa chọn</option>
          {value && !r.data?.data.some((i) => i.id === value) && (
            <option value={value}>Đã chọn: {parts[slot]?.name || value}</option>
          )}
          {r.data?.data
            .filter((i) => i.id === value || !filter || compatible(i))
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} — {money(i.price)}
                {i.maxPurchasableQuantity < 1 ? " (Hết hàng)" : ""}
              </option>
            ))}
        </select>
      </label>
      {["cpu", "mainboard", "ram"].includes(slot) && (
        <label className="admin-check">
          <input
            type="checkbox"
            checked={filter}
            onChange={(e) => F(e.target.checked)}
          />{" "}
          Ẩn lựa chọn khác socket/chuẩn RAM đã chọn
        </label>
      )}
      {r.loading && <p role="status">Đang tải linh kiện…</p>}
      {r.error && (
        <p role="alert">
          {r.error.message} <Button onClick={r.retry}>Thử lại</Button>
        </p>
      )}
      {!r.loading && !r.error && !r.data?.data.length && (
        <p>Chưa có linh kiện phù hợp trong danh sách hiện tại.</p>
      )}
      {r.data?.meta.totalPages > 1 && (
        <div className="action-row">
          <Button disabled={page === 1} onClick={() => P(page - 1)}>
            Trang trước
          </Button>
          <span>
            {page}/{r.data.meta.totalPages}
          </span>
          <Button
            disabled={page >= r.data.meta.totalPages}
            onClick={() => P(page + 1)}
          >
            Trang sau
          </Button>
        </div>
      )}
    </div>
  );
}
export function BuildConfigurator() {
  const [sp] = useSearchParams(),
    token = sp.get("share") || "",
    { loadCart, setNotice } = useStore();
  const [selection, S] = useState(null),
    [name, N] = useState("Cấu hình của tôi"),
    [shared, H] = useState(false),
    [unknown, U] = useState(false),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [link, L] = useState("");
  const incoming = useAsyncResource(
    async (signal) =>
      token
        ? (
            await request("/builds/shared/" + encodeURIComponent(token), {
              signal,
            })
          ).data
        : null,
    token,
  );
  const effective = selection ?? incoming.data?.selection ?? {},
    key = JSON.stringify(effective);
  const result = useAsyncResource(
    async (signal) =>
      Object.keys(effective).length
        ? (
            await request("/builds/validate", {
              method: "POST",
              body: { selection: effective },
              signal,
            })
          ).data
        : null,
    key,
  );
  const saved = useAsyncResource(
    (signal) => accountRequest("/builds?pageSize=100", { signal }),
    "saved-builds",
  );
  const parts = Object.fromEntries(
    (result.data?.items || []).map((i) => [i.slot, i]),
  );
  function choose(slot, id) {
    S((current) => {
      const next = { ...(current ?? effective) };
      if (id) next[slot] = id;
      else delete next[slot];
      return next;
    });
    U(false);
    L("");
  }
  async function run(action) {
    if (busy) return;
    B(true);
    E("");
    try {
      await action();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function save() {
    await run(async () => {
      const r = await accountRequest("/builds", {
        method: "POST",
        body: { selection: effective, name, shared },
      });
      if (r.data.shareToken)
        L(
          location.origin +
            location.pathname +
            "#/build?share=" +
            r.data.shareToken,
        );
      saved.retry();
      setNotice("Đã lưu cấu hình.");
    });
  }
  async function add() {
    await run(async () => {
      const cart = await fetchCart();
      await request("/builds/cart", {
        method: "POST",
        body: {
          selection: effective,
          expectedVersion: cart.version,
          acceptUnknown: unknown,
        },
      });
      await loadCart();
      setNotice("Đã thêm toàn bộ cấu hình vào giỏ theo giá và tồn hiện tại.");
    });
  }
  return (
    <section className="panel experience-panel">
      <p>
        Chọn linh kiện để kiểm tra tương thích. Giá và tồn được kiểm tra lại khi
        thêm vào giỏ; thao tác này chưa giữ hàng.
      </p>
      {incoming.error && (
        <PageState
          kind="error"
          title="Không mở được cấu hình chia sẻ"
          onRetry={incoming.retry}
        >
          {incoming.error.message}
        </PageState>
      )}
      <div className="build-grid">
        {Object.keys(names).map((slot) => (
          <Slot
            key={slot}
            slot={slot}
            value={effective[slot]}
            parts={parts}
            onChange={(id) => choose(slot, id)}
          />
        ))}
      </div>
      {result.loading && <p role="status">Đang kiểm tra tương thích…</p>}
      {result.error && (
        <PageState
          kind="error"
          title="Không kiểm tra được cấu hình"
          onRetry={result.retry}
        >
          {result.error.message}
        </PageState>
      )}
      {result.data && (
        <div aria-live="polite">
          <h2>{labels[result.data.status]}</h2>
          <p className="bigprice">Tổng: {money(result.data.total)}</p>
          <ul>
            {result.data.checks.map((c) => (
              <li key={c.code} className={"compatibility-" + c.status}>
                {labels[c.status]}: {c.reason}
              </li>
            ))}
          </ul>
          <p>{result.data.disclaimer}</p>
          {!result.data.canAdd && (
            <p role="alert">Một số linh kiện đã hết hàng.</p>
          )}
          {result.data.status === "unknown" && (
            <label>
              <input
                type="checkbox"
                checked={unknown}
                onChange={(e) => U(e.target.checked)}
              />{" "}
              Tôi đã đọc cảnh báo thiếu thông số và sẽ kiểm tra thêm trước khi
              lắp.
            </label>
          )}
          <div className="action-row">
            <Button
              busy={busy}
              disabled={
                !result.data.canAdd ||
                result.data.status === "incompatible" ||
                (result.data.status === "unknown" && !unknown)
              }
              onClick={add}
            >
              Thêm cấu hình vào giỏ
            </Button>
            <Link to="/cart">Xem giỏ hàng</Link>
          </div>
        </div>
      )}
      <FormField
        label="Tên cấu hình"
        value={name}
        onChange={(e) => N(e.target.value)}
        maxLength={150}
      />
      <label>
        <input
          type="checkbox"
          checked={shared}
          onChange={(e) => H(e.target.checked)}
        />{" "}
        Tạo liên kết công khai (người có liên kết xem được linh kiện, không có
        thông tin tài khoản)
      </label>
      <Button disabled={!result.data || busy || !name.trim()} onClick={save}>
        Lưu cấu hình vào tài khoản
      </Button>
      {link && (
        <p>
          <a href={link}>{link}</a>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <h2>Cấu hình đã lưu</h2>
      {saved.error ? (
        <p>Đăng nhập để lưu và quản lý cấu hình.</p>
      ) : saved.loading ? (
        <p>Đang tải…</p>
      ) : (
        <ul>
          {saved.data?.data.map((row) => (
            <li key={row.id}>
              {row.name}{" "}
              <Button
                onClick={() => {
                  S(row.selection);
                  N(row.name);
                  U(false);
                }}
              >
                Mở cấu hình
              </Button>
              {row.shareToken && (
                <>
                  <Link to={"/build?share=" + row.shareToken}>
                    Liên kết chia sẻ
                  </Link>{" "}
                  <Button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await accountRequest("/builds/" + row.id + "/sharing", {
                          method: "PATCH",
                          body: { shared: false, expectedVersion: row.version },
                        });
                        saved.retry();
                        L("");
                      })
                    }
                  >
                    Ngừng chia sẻ
                  </Button>
                </>
              )}{" "}
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await accountRequest("/builds/" + row.id, {
                      method: "DELETE",
                      body: {},
                    });
                    saved.retry();
                  })
                }
              >
                Xóa cấu hình
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
