import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MemoryStick, HardDrive, Search, RotateCw, Info } from "lucide-react";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { Button } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { BuildPartSlot } from "../components/products/BuildPartSlot.jsx";
import { ProductCard } from "../components/products/ProductCard.jsx";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { getUpgradeAdvice } from "../services/upgrade-advice.js";
import { upgradeInput } from "../config/upgrade-advice.js";
import {
  storageInterfaces,
  upgradeLabels,
} from "../../shared/upgrade-advice.js";
const blank = (kind) => ({
  kind,
  boardSkuId: "",
  currentMemoryType: "",
  currentRamGB: "",
  usedSlots: "",
  storageInterface: "",
  freePort: "",
  min: "",
  max: "",
});
export function UpgradeAdvicePage() {
  const [params] = useSearchParams(),
    initial = params.get("kind") === "ssd" ? "ssd" : "ram";
  const [draft, D] = useState(() => blank(initial)),
    [board, SB] = useState(null),
    [input, S] = useState({ kind: initial, page: 1 }),
    [error, E] = useState("");
  const result = useAsyncResource(
    (signal) => getUpgradeAdvice(input, signal),
    JSON.stringify(input),
  );
  const field = (name, value) =>
    D((current) => ({ ...current, [name]: value }));
  function submit(event) {
    event.preventDefault();
    const next = upgradeInput(draft);
    if (next.error) {
      E(next.error);
      return;
    }
    E("");
    if (JSON.stringify(next) === JSON.stringify(input)) result.retry();
    else S(next);
  }
  function reset() {
    D(blank("ram"));
    SB(null);
    E("");
    S({ kind: "ram", page: 1 });
  }
  return (
    <>
      <Breadcrumb text="Tư vấn nâng cấp máy tính" />
      <div className="advisor-intro">
        <div>
          <h1 className="heading">Tư vấn nâng cấp máy tính</h1>
          <p>
            Lắp thêm RAM hoặc SSD cho PC để bàn, dựa trên mainboard và thông tin
            bạn cung cấp.
          </p>
        </div>
        <span>Không cần đăng nhập</span>
      </div>
      <div className="upgrade-layout">
        <aside className="upgrade-controls">
          <h2>Bạn muốn nâng cấp gì?</h2>
          <div className="upgrade-kind">
            {["ram", "ssd"].map((kind) => (
              <button
                type="button"
                key={kind}
                aria-pressed={draft.kind === kind}
                onClick={() => field("kind", kind)}
              >
                {kind === "ram" ? (
                  <MemoryStick size={21} />
                ) : (
                  <HardDrive size={21} />
                )}
                Nâng cấp {kind.toUpperCase()}
              </button>
            ))}
          </div>
          <h3>Mainboard máy hiện tại</h3>
          <p className="upgrade-help">
            Có thể bỏ qua nếu không biết. Đây là mainboard đang dùng, không phải
            linh kiện cần mua.
          </p>
          <div className="upgrade-board">
            <BuildPartSlot
              slot="mainboard"
              value={draft.boardSkuId}
              parts={{ mainboard: board }}
              allowUnavailable
              onChange={(id, item) => {
                field("boardSkuId", id);
                SB(item || null);
              }}
            />
          </div>
          <details className="upgrade-board-guide">
            <summary>Cách tìm tên mainboard</summary>
            <p>
              Trên Windows, bấm Windows + R, nhập <strong>msinfo32</strong>. Tìm
              BaseBoard Manufacturer và BaseBoard Product (nhà sản xuất/sản phẩm
              bo mạch chủ).
            </p>
            <p>
              Nếu thông tin trống, để “Không biết” và{" "}
              <Link to="/info/support">liên hệ cửa hàng</Link>; có thể gửi ảnh
              thông tin máy hoặc tem mainboard. Không cần tự tháo máy nếu chưa
              quen.
            </p>
          </details>
          <form onSubmit={submit} noValidate>
            {draft.kind === "ram" ? (
              <fieldset>
                <legend>RAM hiện tại</legend>
                <label>
                  Chuẩn DDR đang dùng
                  <select
                    aria-label="Chuẩn DDR đang dùng"
                    value={draft.currentMemoryType}
                    onChange={(e) => field("currentMemoryType", e.target.value)}
                  >
                    <option value="">Không biết</option>
                    {["DDR3", "DDR4", "DDR5"].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <label>
                  RAM hiện tại (GB)
                  <input
                    inputMode="numeric"
                    placeholder="Không biết — để trống"
                    value={draft.currentRamGB}
                    maxLength={5}
                    onChange={(e) => field("currentRamGB", e.target.value)}
                  />
                </label>
                <label>
                  Số khe RAM đang dùng
                  <input
                    inputMode="numeric"
                    placeholder="Không biết — để trống"
                    value={draft.usedSlots}
                    maxLength={3}
                    onChange={(e) => field("usedSlots", e.target.value)}
                  />
                </label>
                <p className="upgrade-help">
                  Tư vấn lắp thêm một bộ RAM, giữ nguyên RAM cũ. Dung lượng bộ
                  RAM và số thanh lấy từ hồ sơ SKU đã khai báo.
                </p>
              </fieldset>
            ) : (
              <fieldset>
                <legend>Khe/cổng định lắp SSD</legend>
                <label>
                  Loại giao tiếp
                  <select
                    aria-label="Loại giao tiếp"
                    value={draft.storageInterface}
                    onChange={(e) => field("storageInterface", e.target.value)}
                  >
                    <option value="">Không biết</option>
                    {Object.entries(storageInterfaces).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Khe/cổng loại này còn trống?
                  <select
                    aria-label="Khe/cổng loại này còn trống?"
                    value={draft.freePort}
                    onChange={(e) => field("freePort", e.target.value)}
                  >
                    <option value="">Không biết</option>
                    <option value="yes">Có khe/cổng trống</option>
                    <option value="no">Không còn trống</option>
                  </select>
                </label>
                <p className="upgrade-help">
                  M.2 SATA khác M.2 NVMe. Chọn Không biết nếu chưa kiểm tra được
                  đúng khe/cổng.
                </p>
              </fieldset>
            )}
            <fieldset>
              <legend>Khoảng giá (không bắt buộc)</legend>
              <label>
                Từ (VNĐ)
                <input
                  inputMode="numeric"
                  placeholder="Không giới hạn"
                  value={draft.min}
                  maxLength={25}
                  onChange={(e) => field("min", e.target.value)}
                />
              </label>
              <label>
                Đến (VNĐ)
                <input
                  inputMode="numeric"
                  placeholder="Không giới hạn"
                  value={draft.max}
                  maxLength={25}
                  onChange={(e) => field("max", e.target.value)}
                />
              </label>
            </fieldset>
            {error && <Alert kind="error">{error}</Alert>}
            <Button type="submit">
              <Search size={17} />
              Xem gợi ý nâng cấp
            </Button>
            <Button variant="outline" onClick={reset}>
              <RotateCw size={16} />
              Đặt lại
            </Button>
          </form>
        </aside>
        <section
          className="upgrade-results"
          aria-label="Kết quả nâng cấp"
          aria-busy={result.loading}
        >
          <div className="upgrade-results-heading">
            <h2>
              {input.kind === "ram" ? "RAM" : "SSD"} tham khảo cho máy của bạn
            </h2>
            <p>
              {result.data?.board
                ? "Theo mainboard: " + result.data.board.name
                : "Chưa xác định mainboard — chưa thể xác nhận tương thích."}
            </p>
          </div>
          {result.loading ? (
            <p role="status">Đang tải linh kiện và kiểm tra thông tin…</p>
          ) : result.error ? (
            <div role="alert">
              <p>{result.error.message}</p>
              <Button variant="outline" onClick={result.retry}>
                Thử lại
              </Button>
            </div>
          ) : (
            result.data && (
              <>
                <div className="upgrade-counts">
                  {["compatible", "unknown", "incompatible"].map((status) => (
                    <span
                      className={"upgrade-status upgrade-" + status}
                      key={status}
                    >
                      {result.data.meta[status]} · {upgradeLabels[status]}
                    </span>
                  ))}
                </div>
                {!result.data.meta.compatible &&
                  result.data.meta.unknown > 0 && (
                    <Alert kind="info">
                      Chưa có sản phẩm đủ dữ liệu để xác nhận phù hợp. Xem thông
                      tin còn thiếu trên từng thẻ hoặc{" "}
                      <Link to="/info/support">liên hệ tư vấn</Link>.
                    </Alert>
                  )}
                {!result.data.items.length ? (
                  <div className="advisor-state">
                    <Search size={35} />
                    <h3>Chưa có linh kiện trong bộ lọc này</h3>
                    <p>
                      Hãy nới khoảng giá hoặc liên hệ cửa hàng để được tư vấn.
                    </p>
                    <Link to="/info/support">Liên hệ hỗ trợ</Link>
                  </div>
                ) : (
                  <>
                    {!result.data.meta.compatible &&
                      !result.data.meta.unknown && (
                        <Alert kind="error">
                          Chưa có sản phẩm phù hợp theo thông tin đã cung cấp.
                          Các lựa chọn dưới đây đang xung đột; hãy kiểm tra
                          thông tin máy, điều chỉnh bộ lọc hoặc liên hệ cửa
                          hàng.
                        </Alert>
                      )}
                    <div className="upgrade-grid">
                      {result.data.items.map((item) => (
                        <ProductCard
                          key={item.skuId}
                          p={{ ...item, id: item.skuId }}
                          upgrade={item}
                        />
                      ))}
                    </div>
                  </>
                )}
                {result.data.meta.totalPages > 1 && (
                  <div className="advisor-pagination">
                    <Button
                      variant="outline"
                      disabled={input.page === 1}
                      onClick={() => S({ ...input, page: input.page - 1 })}
                    >
                      Trang trước
                    </Button>
                    <span>
                      {input.page}/{result.data.meta.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      disabled={input.page >= result.data.meta.totalPages}
                      onClick={() => S({ ...input, page: input.page + 1 })}
                    >
                      Trang sau
                    </Button>
                  </div>
                )}
                <p className="advisor-disclaimer">
                  <Info size={17} />
                  {result.data.disclaimer}
                </p>
              </>
            )
          )}
        </section>
      </div>
    </>
  );
}
