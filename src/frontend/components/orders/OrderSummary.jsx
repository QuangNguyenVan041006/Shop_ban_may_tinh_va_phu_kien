import React from "react";
import { money } from "../../utils/money.js";
export function OrderSummary({ order }) {
  const contact = order.contact,
    address = order.address,
    totals = order.totals;
  return (
    <div className="order-snapshots">
      {contact && (
        <section>
          <h3>Người nhận</h3>
          <p>{contact.name}</p>
          <p>{contact.phone}</p>
          {contact.email && <p>{contact.email}</p>}
          {address && (
            <p>
              {[address.line1, address.wardName, address.provinceName]
                .filter(Boolean)
                .join(", ")}
            </p>
          )}
        </section>
      )}
      {totals && (
        <section>
          <h3>Chi tiết thanh toán</h3>
          {[
            ["Tiền hàng", totals.subtotal],
            ["Giảm giá", totals.discountTotal],
            ["Phí giao hàng", totals.shippingFee],
            ["Phí lắp ráp", totals.assemblyFee],
            ["Thuế cộng thêm", totals.taxTotal],
          ]
            .filter(([, value]) => typeof value === "number")
            .map(([label, value]) => (
              <p key={label}>
                {label}: <strong>{money(value)}</strong>
              </p>
            ))}
        </section>
      )}
    </div>
  );
}
