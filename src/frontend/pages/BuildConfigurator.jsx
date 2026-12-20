import React, { useCallback, useState } from "react";
import { FileDown } from "lucide-react";
import { BuildQuoteDialog } from "../components/products/BuildQuoteDialog.jsx";
import { BuildPartSlot as Slot } from "../components/products/BuildPartSlot.jsx";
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
export function BuildConfigurator() {
  const [quoteRequest, setQuoteRequest] = useState(null),
    [quoteError, setQuoteError] = useState("");
  const closeQuote = useCallback(() => setQuoteRequest(null), []);
  const [sp] = useSearchParams(),
    token = sp.get("share") || "",
    { loadCart, setNotice, requireAccount } = useStore();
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
    if (!(await requireAccount())) return;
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
    if (!(await requireAccount())) return;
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
    <section className="pc-builder">
      <Link className="upgrade-entry" to="/upgrade-advice">Đã có máy tính? Tư vấn nâng cấp RAM & SSD →</Link>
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
      {error && <p role="alert">{error}</p>}
      <div className="build-layout">
        <div className="build-parts-panel">
          <div className="build-parts-heading">
            <h2>Linh kiện cấu hình</h2>
            <span>{Object.keys(effective).length}/8 đã chọn</span>
          </div>
          <div className="build-parts-list">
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
        </div>
        <aside className="build-summary">
          <h2>Tổng quan cấu hình</h2>
          <div className="build-total">
            <span>Tạm tính</span>
            <strong>{money(result.data?.total || 0)}</strong>
          </div>
          <p className="build-summary-note">
            Giá và tồn kho được kiểm tra lại khi thêm vào giỏ.
          </p>
          <Button
            className="build-export-button"
            variant="outline"
            onClick={() => {
              if (!Object.keys(effective).length) {
                setQuoteError(
                  "Hãy chọn ít nhất một linh kiện trước khi xuất báo giá.",
                );
                return;
              }
              setQuoteError("");
              setQuoteRequest({
                selection: { ...effective },
                baseline: result.data,
              });
            }}
          >
            <FileDown size={17} />
            Xuất báo giá PDF
          </Button>
          {quoteError && <p role="alert">{quoteError}</p>}
          {!Object.keys(effective).length && (
            <p>Chọn linh kiện ở danh sách để bắt đầu.</p>
          )}
          <Button
            variant="outline"
            disabled={!Object.keys(effective).length || busy}
            onClick={() => {
              S({});
              U(false);
              L("");
            }}
          >
            Làm mới cấu hình
          </Button>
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
              <details className="build-checks">
                <summary>Xem chi tiết kiểm tra tương thích</summary>
                <ul>
                  {result.data.checks.map((c) => (
                    <li key={c.code} className={"compatibility-" + c.status}>
                      {labels[c.status]}: {c.reason}
                    </li>
                  ))}
                </ul>
                <p>{result.data.disclaimer}</p>
              </details>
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
                  Tôi đã đọc cảnh báo thiếu thông số và sẽ kiểm tra thêm trước
                  khi lắp.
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
        </aside>
      </div>
      <details className="build-save-panel">
        <summary>Lưu, chia sẻ và quản lý cấu hình</summary>
        <div className="build-save-content">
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
            Tạo liên kết công khai (người có liên kết xem được linh kiện, không
            có thông tin tài khoản)
          </label>
          <Button
            disabled={!result.data || busy || !name.trim()}
            onClick={save}
          >
            Lưu cấu hình vào tài khoản
          </Button>
          {link && (
            <p>
              <a href={link}>{link}</a>
            </p>
          )}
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
                            await accountRequest(
                              "/builds/" + row.id + "/sharing",
                              {
                                method: "PATCH",
                                body: {
                                  shared: false,
                                  expectedVersion: row.version,
                                },
                              },
                            );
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
        </div>
      </details>
      {quoteRequest && (
        <BuildQuoteDialog
          selection={quoteRequest.selection}
          baseline={quoteRequest.baseline}
          onClose={closeQuote}
          onRefresh={result.retry}
        />
      )}
    </section>
  );
}
