import React from "react";
import { Link } from "react-router-dom";
import { storeConfig } from "../../config/runtime.js";
import { Monitor, Phone, Mail, MapPin, ArrowUpRight } from "lucide-react";
export function Footer() {
  return (
    <footer className="store-footer">
      <div className="wrap footer-intro">
        <div>
          <span className="footer-kicker">
            GÓC MÁY CỦA BẠN, CẢM HỨNG CỦA CHÚNG TÔI
          </span>
          <h2>Cùng bạn chọn một góc máy phù hợp.</h2>
        </div>
        <Link to="/info/support">
          Liên hệ tư vấn <ArrowUpRight size={19} aria-hidden="true" />
        </Link>
      </div>
      <div className="wrap footgrid">
        <div>
          <h2 className="heading footer-brand">
            <Monitor size={29} aria-hidden="true" />
            {storeConfig.name}
          </h2>
          <h3>CỬA HÀNG TẠI HÀ NỘI</h3>
          <p className="footer-contact">
            <MapPin size={17} aria-hidden="true" />
            {storeConfig.address || "Địa chỉ showroom đang được cập nhật."}
          </p>
          {storeConfig.phone && (
            <a className="footer-contact" href={"tel:" + storeConfig.phone}>
              <Phone size={17} aria-hidden="true" />
              {storeConfig.phone}
            </a>
          )}
          {storeConfig.email && (
            <a className="footer-contact" href={"mailto:" + storeConfig.email}>
              <Mail size={17} aria-hidden="true" />
              {storeConfig.email}
            </a>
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
            ["Gợi ý PC theo ngân sách", "pc-advisor"],
            ["Tư vấn nâng cấp RAM / SSD", "upgrade-advice"],
            ["Giỏ hàng", "cart"],
            ["Tài khoản", "account"],
            ["Đơn hàng của tôi", "orders"],
          ],
        ].map(([title, ...links]) => (
          <div key={title}>
            <h3>{title}</h3>
            {links.map(([label, p]) => (
              <Link
                key={label}
                to={
                  ["build", "cart", "account", "orders", "pc-advisor", "upgrade-advice"].includes(
                    p,
                  )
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
