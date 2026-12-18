import React from "react";
import { request } from "../../services/http.js";
import { normalizeProduct } from "../../services/catalog.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { ProductSection } from "../products/ProductSection.jsx";
export function Recommendations() {
  const r = useAsyncResource(
    async (signal) => (await request("/recommendations", { signal })).data,
    "recommendations",
  );
  if (!r.data?.products?.length) return null;
  return (
    <section>
      <ProductSection
        title="KHÁCH HÀNG ĐÃ CHỌN MUA"
        items={r.data.products.map(normalizeProduct)}
      />
      <p>
        Gợi ý từ số lượng sản phẩm trong đơn đã giao thành công trong 90 ngày.
      </p>
    </section>
  );
}
