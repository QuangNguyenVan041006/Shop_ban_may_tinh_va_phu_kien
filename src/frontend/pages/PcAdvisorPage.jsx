import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Laptop,
  Code2,
  Gamepad2,
  PenTool,
  Clapperboard,
  Search,
  RotateCw,
  Info,
  LockOpen,
  SearchX,
} from "lucide-react";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { ProductCard } from "../components/products/ProductCard.jsx";
import { Button } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { advisorPurposes, advisorInput } from "../config/pc-advisor.js";
import { getPcAdvice } from "../services/pc-advisor.js";
const icons = {
  office: Laptop,
  code: Code2,
  game: Gamepad2,
  design: PenTool,
  video: Clapperboard,
};
const format = (n) =>
  Number.isFinite(Number(n)) ? Number(n).toLocaleString("vi-VN") : String(n);
export function PcAdvisorPage() {
  const [params, setParams] = useSearchParams();
  const purpose = params.get("purpose") || "programming",
    min = params.get("minPrice") ?? "15000000",
    max = params.get("maxPrice") ?? "25000000";
  const [draft, D] = useState({ purpose, min: format(min), max: format(max) }),
    [error, E] = useState("");
  const query = advisorInput(purpose, min, max);
  const page = Number(params.get("page") || "1"),
    validPage = Number.isSafeInteger(page) && page > 0 && page <= 100000;
  const input = query.error || !validPage ? null : { ...query, page };
  const key = JSON.stringify(input);
  useEffect(() => {
    D({ purpose, min: format(min), max: format(max) });
    E("");
  }, [purpose, min, max]);
  const result = useAsyncResource(
    (signal) => (input ? getPcAdvice(input, signal) : null),
    key,
  );
  function submit(event) {
    event.preventDefault();
    const next = advisorInput(draft.purpose, draft.min, draft.max);
    if (next.error) {
      E(next.error);
      return;
    }
    E("");
    setParams({ ...next, page: 1 });
  }
  const currentLabel = advisorPurposes.find((p) => p.id === purpose)?.label;
  const count = result.data?.meta.total || 0;
  return (
    <>
      <Breadcrumb text="Gợi ý PC" />
      <div className="advisor-intro">
        <div>
          <h1 className="heading">Gợi ý PC theo nhu cầu và ngân sách</h1>
          <p>Chọn nhu cầu, đặt ngân sách – tìm PC lắp sẵn phù hợp với bạn.</p>
        </div>
        <span>
          <LockOpen size={16} />
          Không cần đăng nhập để xem gợi ý
        </span>
      </div>
      <div className="advisor-layout">
        <form className="advisor-filters" onSubmit={submit} noValidate>
          <fieldset>
            <legend>Bạn dùng PC để làm gì?</legend>
            {advisorPurposes.map((item) => {
              const Icon = icons[item.icon];
              return (
                <label
                  className={draft.purpose === item.id ? "is-selected" : ""}
                  key={item.id}
                >
                  <Icon size={21} aria-hidden="true" />
                  <span>{item.label}</span>
                  <input
                    type="radio"
                    name="pc-purpose"
                    value={item.id}
                    checked={draft.purpose === item.id}
                    onChange={() => D({ ...draft, purpose: item.id })}
                  />
                </label>
              );
            })}
          </fieldset>
          <fieldset className="advisor-budget">
            <legend>Ngân sách của bạn</legend>
            <label>
              <span>Từ</span>
              <input
                aria-label="Ngân sách tối thiểu"
                inputMode="numeric"
                value={draft.min}
                maxLength={25}
                onChange={(e) => D({ ...draft, min: e.target.value })}
                aria-invalid={error ? true : undefined}
              />
              <small>đ</small>
            </label>
            <label>
              <span>Đến</span>
              <input
                aria-label="Ngân sách tối đa"
                inputMode="numeric"
                value={draft.max}
                maxLength={25}
                onChange={(e) => D({ ...draft, max: e.target.value })}
                aria-invalid={error ? true : undefined}
              />
              <small>đ</small>
            </label>
            <p>Đơn vị: VNĐ. Hoặc chọn nhanh:</p>
            <div className="advisor-presets">
              {[
                [10, 15],
                [15, 20],
                [20, 25],
              ].map(([a, b]) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    D({ ...draft, min: format(a * 1e6), max: format(b * 1e6) });
                    E("");
                  }}
                >
                  {a} – {b} triệu
                </button>
              ))}
            </div>
          </fieldset>
          {error && <Alert kind="error">{error}</Alert>}
          <Button type="submit">
            <Search size={18} />
            Tìm PC phù hợp
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              D({
                purpose: "programming",
                min: "15.000.000",
                max: "25.000.000",
              });
              E("");
              setParams({});
            }}
          >
            <RotateCw size={16} />
            Đặt lại
          </Button>
        </form>
        <section
          className="advisor-results"
          aria-label="Kết quả gợi ý PC"
          aria-busy={result.loading}
        >
          <div className="advisor-results-heading">
            <h2>PC phù hợp với bạn</h2>
            {input && (
              <span>
                {currentLabel} · {format(query.minPrice)} –{" "}
                {format(query.maxPrice)} đ
              </span>
            )}
            {result.data && <small>{count} sản phẩm</small>}
          </div>
          {query.error || !validPage ? (
            <Alert kind="error">
              {query.error || "Trang kết quả không hợp lệ."}
            </Alert>
          ) : result.loading ? (
            <p role="status" className="advisor-state">
              Đang tìm PC theo tiêu chí của bạn…
            </p>
          ) : result.error ? (
            <div className="advisor-state" role="alert">
              <p>{result.error.message}</p>
              <Button variant="outline" onClick={result.retry}>
                Thử lại
              </Button>
            </div>
          ) : (
            result.data && (
              <>
                {count && result.data.items.length ? (
                  <div className="advisor-grid">
                    {result.data.items.map((item) => (
                      <ProductCard
                        key={item.skuId}
                        p={{ ...item, id: item.skuId }}
                        recommendation={item}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="advisor-state">
                    <SearchX size={40} />
                    <h3>
                      {count
                        ? "Trang này không có kết quả"
                        : "Chưa tìm thấy PC phù hợp"}
                    </h3>
                    {count > 0 && (
                      <Button
                        variant="outline"
                        onClick={() => setParams({ ...query, page: 1 })}
                      >
                        Về trang đầu
                      </Button>
                    )}
                    <p>
                      Hãy điều chỉnh nhu cầu hoặc nới khoảng ngân sách rồi tìm
                      lại.
                    </p>
                    {result.data.meta.insufficientDataCount > 0 && (
                      <p>
                        {result.data.meta.insufficientDataCount} sản phẩm trong
                        ngân sách chưa đủ thông số để đánh giá nhu cầu này.
                      </p>
                    )}
                  </div>
                )}
                {result.data.meta.insufficientDataCount > 0 && count > 0 && (
                  <p className="advisor-missing">
                    <Info size={17} />
                    {result.data.meta.insufficientDataCount} sản phẩm khác chưa
                    đủ thông số để đánh giá, không đưa vào gợi ý.
                  </p>
                )}
                {result.data.meta.totalPages > 1 && (
                  <div className="advisor-pagination">
                    <Button
                      variant="outline"
                      disabled={page === 1}
                      onClick={() => setParams({ ...query, page: page - 1 })}
                    >
                      Trang trước
                    </Button>
                    <span>
                      {page}/{result.data.meta.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      disabled={page >= result.data.meta.totalPages}
                      onClick={() => setParams({ ...query, page: page + 1 })}
                    >
                      Trang sau
                    </Button>
                  </div>
                )}
                <details className="advisor-rules">
                  <summary>
                    Quy tắc gợi ý cho {currentLabel?.toLowerCase()}
                  </summary>
                  <p>
                    CPU tối thiểu {result.data.criteria.thresholds.cores} nhân ·
                    RAM {result.data.criteria.thresholds.ramGB} GB · SSD{" "}
                    {result.data.criteria.thresholds.ssdGB} GB
                    {result.data.criteria.thresholds.gpuGB
                      ? ` · VRAM GPU ${result.data.criteria.thresholds.gpuGB} GB`
                      : ""}
                    .
                  </p>
                  <p>
                    Chỉ lấy PC lắp sẵn đang công bố, được mở bán và còn hàng;
                    giá trong ngân sách. Xếp theo giá tăng dần, mỗi sản phẩm chỉ
                    hiển thị phiên bản đạt tiêu chí rẻ nhất. Không suy đoán
                    thông số từ tên sản phẩm.
                  </p>
                </details>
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
