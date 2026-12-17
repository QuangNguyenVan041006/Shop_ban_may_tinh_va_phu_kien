import React from "react";
import { Link } from "react-router-dom";
import { storeConfig } from "../../config/runtime.js";
export function Footer() {
  return (
    <footer>
      <div className="wrap footgrid">
        <div>
          <h2 className="heading">{storeConfig.name}</h2>
          <h3>CỬA HÀNG TẠI HÀ NỘI</h3>
          <p>{storeConfig.address || "Địa chỉ showroom đang được cập nhật."}</p>
          {storeConfig.phone && (
            <a href={"tel:" + storeConfig.phone}>{storeConfig.phone}</a>
          )}
          {storeConfig.email && (
            <a href={"mailto:" + storeConfig.email}>{storeConfig.email}</a>
          )}
        </div>
        {[
          [
            "VỀ CỬA HÀNG",
            ["Thông tin showroom", "showroom"],
            ["Liên hệ hỗ trợ", "support"],
            ["Tin công nghệ", "news"],
          ],
          [
            "CHÍNH SÁCH",
            ["Bảo hành và đổi trả", "policy"],
            ["Vận chuyển và thanh toán", "policy"],
          ],
          [
            "HỖ TRỢ MUA HÀNG",
            ["Tư vấn cấu hình", "build"],
            ["Giỏ hàng", "cart"],
            ["Tài khoản", "account"],
            ["Tra cứu đơn hàng", "track-order"],
          ],
        ].map(([title, ...links]) => (
          <div key={title}>
            <h3>{title}</h3>
            {links.map(([label, p]) => (
              <Link
                key={label}
                to={
                  ["build", "cart", "account", "track-order"].includes(p)
                    ? "/" + p
                    : "/info/" + p
                }
              >
                {label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div className="wrap footerbottom">
        <p>{storeConfig.name} • Hà Nội</p>
        <p>Thông tin chính sách đang được hoàn thiện trước khi mở bán.</p>
      </div>
    </footer>
  );
}
