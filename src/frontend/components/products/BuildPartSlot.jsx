import React, { useCallback, useState } from "react";
import { Plus, RefreshCw, Trash2, Search } from "lucide-react";
import { Modal } from "../common/Modal.jsx";
import { ProductImage } from "./ProductImage.jsx";
import { categoryIcon } from "../layout/category-icons.js";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { money } from "../../utils/money.js";
const slugs = {
  gpu: "vga",
  case: "vo-case",
  psu: "nguon",
  storage: "o-cung",
  cooler: "tan-nhiet",
};
export const partNames = {
  cpu: "CPU",
  mainboard: "Mainboard",
  ram: "RAM",
  gpu: "VGA",
  case: "Vỏ case",
  psu: "Nguồn",
  storage: "Ổ cứng",
  cooler: "Tản nhiệt",
};
function Picker({ slot, parts, value, onSelect, onClose, allowUnavailable }) {
  const [q, Q] = useState(""),
    [page, P] = useState(1),
    [filter, F] = useState(true);
  const result = useAsyncResource(
    (signal) =>
      request(
        `/builds/options?slot=${slot}&page=${page}&q=${encodeURIComponent(q)}`,
        { signal },
      ),
    slot + ":" + page + ":" + q,
  );
  const eq = (a, b) =>
    String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
  const items = (result.data?.data || []).filter((item) => {
    if (!filter) return true;
    const c = item.compatibility || {},
      board = parts.mainboard?.compatibility,
      cpu = parts.cpu?.compatibility,
      ram = parts.ram?.compatibility;
    if (
      slot === "cpu" &&
      c.socket &&
      board?.socket &&
      !eq(c.socket, board.socket)
    )
      return false;
    if (
      slot === "mainboard" &&
      ((c.socket && cpu?.socket && !eq(c.socket, cpu.socket)) ||
        (c.memoryType && ram?.memoryType && !eq(c.memoryType, ram.memoryType)))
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
  });
  return (
    <Modal
      title={"Chọn " + partNames[slot]}
      onClose={onClose}
      className="build-picker"
    >
      <label className="build-search">
        <Search size={19} aria-hidden="true" />
        <input
          aria-label={"Tìm " + partNames[slot]}
          placeholder="Tìm theo tên linh kiện…"
          value={q}
          maxLength={150}
          onChange={(e) => {
            Q(e.target.value);
            P(1);
          }}
        />
      </label>
      {["cpu", "mainboard", "ram"].includes(slot) && (
        <label className="build-filter">
          <input
            type="checkbox"
            checked={filter}
            onChange={(e) => F(e.target.checked)}
          />
          Ẩn linh kiện có socket hoặc chuẩn RAM xung đột đã biết
        </label>
      )}
      <p className="build-picker-note">
        Giá cho 1 sản phẩm. Linh kiện thiếu thông số vẫn cần kiểm tra tương
        thích.
      </p>
      <div className="build-options" aria-busy={result.loading}>
        {result.loading ? (
          <p role="status">Đang tải linh kiện…</p>
        ) : result.error ? (
          <p role="alert">
            {result.error.message}{" "}
            <button onClick={result.retry}>Thử lại</button>
          </p>
        ) : !items.length ? (
          <p>Không tìm thấy linh kiện. Thử đổi từ khóa hoặc bỏ bộ lọc.</p>
        ) : (
          items.map((item) => (
            <article className="build-option" key={item.id}>
              <ProductImage
                src={item.image}
                alt={item.name}
                width="80"
                height="80"
              />
              <div>
                <h3>{item.name}</h3>
                <span>
                  {item.maxPurchasableQuantity > 0
                    ? "Còn hàng"
                    : "Tạm hết hàng"}
                </span>
                <strong>{money(item.price)}</strong>
              </div>
              <button
                className="build-select"
                disabled={!allowUnavailable && item.maxPurchasableQuantity < 1}
                onClick={() => onSelect(item.id, item)}
              >
                {value === item.id ? "Đã chọn" : "Chọn"}
              </button>
            </article>
          ))
        )}
      </div>
      {result.data?.meta.totalPages > 1 && (
        <div className="build-pager">
          <button disabled={page === 1} onClick={() => P(page - 1)}>
            Trang trước
          </button>
          <span>
            {page}/{result.data.meta.totalPages}
          </span>
          <button
            disabled={page >= result.data.meta.totalPages}
            onClick={() => P(page + 1)}
          >
            Trang sau
          </button>
        </div>
      )}
    </Modal>
  );
}
export function BuildPartSlot({
  slot,
  value,
  parts,
  onChange,
  allowUnavailable = false,
}) {
  const [open, O] = useState(false);
  const close = useCallback(() => O(false), []);
  const Icon = categoryIcon(slugs[slot] || slot),
    part = parts[slot];
  return (
    <div className={`build-part-row${value ? " is-selected" : ""}`}>
      <div className="build-part-label">
        <span>
          <Icon size={22} aria-hidden="true" />
        </span>
        <b>{partNames[slot]}</b>
      </div>
      <div className="build-part-detail">
        {value ? (
          <>
            <ProductImage
              src={part?.image}
              alt={part?.name || partNames[slot]}
              width="64"
              height="64"
            />
            <div>
              <h3>{part?.name || "Đang kiểm tra linh kiện đã chọn…"}</h3>
              {part && <strong>{money(part.price)}</strong>}
            </div>
          </>
        ) : (
          <p>Chọn {partNames[slot].toLowerCase()} cho cấu hình của bạn</p>
        )}
      </div>
      <div className="build-part-actions">
        <button
          className="build-part-choose"
          aria-label={(value ? "Thay " : "Chọn ") + partNames[slot]}
          onClick={() => O(true)}
        >
          {value ? <RefreshCw size={16} /> : <Plus size={17} />}
          <span>{value ? "Thay" : "Chọn"}</span>
        </button>
        {value && (
          <button
            aria-label={"Bỏ " + partNames[slot]}
            onClick={() => onChange("")}
          >
            <Trash2 size={17} />
          </button>
        )}
      </div>
      {open && (
        <Picker
          slot={slot}
          value={value}
          parts={parts}
          onClose={close}
          allowUnavailable={allowUnavailable}
          onSelect={(id, item) => {
            onChange(id, item);
            O(false);
          }}
        />
      )}
    </div>
  );
}
