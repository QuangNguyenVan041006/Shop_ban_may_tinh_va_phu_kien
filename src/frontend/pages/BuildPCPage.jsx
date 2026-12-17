import React, { useState } from "react";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { SelectField } from "../components/common/SelectField.jsx";
import { Button } from "../components/common/Button.jsx";
import { Alert } from "../components/common/Alert.jsx";
import { PageState } from "../components/common/PageState.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { money } from "../utils/money.js";
import { getPreviewCatalog } from "../services/preview-data.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { useMockData } from "../config/runtime.js";
export function BuildPCPage() {
  const { add, setNotice } = useStore(),
    [selected, S] = useState({});
  const preview = useAsyncResource(getPreviewCatalog, "build-preview");
  const { groups = [], products = [] } = preview.data || {};
  const slots = groups.slice(2, 10);
  const chosen = Object.values(selected).filter(Boolean);
  async function addBuild() {
    if (!chosen.length) {
      setNotice("Hãy chọn ít nhất một linh kiện.");
      return;
    }
    for (const id of chosen) await add(id);
    setNotice("Đã thêm " + chosen.length + " linh kiện vào giỏ tham khảo.");
  }
  return (
    <>
      <Breadcrumb text="Xây dựng cấu hình PC" />
      <h1 className="heading">Xây dựng cấu hình PC</h1>
      {preview.loading ? (
        <PageState kind="loading" />
      ) : !useMockData ? (
        <PageState title="Công cụ cấu hình đang được kết nối">
          <p>
            Dữ liệu SKU và kiểm tra tương thích sẽ được cung cấp từ máy chủ. Bạn
            có thể xem linh kiện trong danh mục.
          </p>
        </PageState>
      ) : (
        <section className="panel">
          {slots.map((category) => (
            <div className="buildrow" key={category}>
              <SelectField
                label={category}
                value={selected[category] || ""}
                onChange={(e) =>
                  S((current) => ({ ...current, [category]: e.target.value }))
                }
              >
                <option value="">+ Chọn linh kiện</option>
                {products
                  .filter((p) => p.category === category)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {money(p.price)}
                    </option>
                  ))}
              </SelectField>
            </div>
          ))}
          <p className="bigprice">
            Tổng dự kiến:{" "}
            {money(
              chosen.reduce(
                (sum, id) =>
                  sum + (products.find((p) => p.id === id)?.price || 0),
                0,
              ),
            )}
          </p>
          <Alert kind="info">
            Dữ liệu tham khảo, chưa xác minh tương thích. Không dùng lựa chọn
            này làm kết luận linh kiện lắp được với nhau.
          </Alert>
          <div className="action-row">
            <Button onClick={addBuild}>Thêm cấu hình vào giỏ</Button>
            <Button variant="outline" onClick={() => S({})}>
              Làm mới
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
