import React from "react";
import { Link } from "react-router-dom";
import { Monitor, Truck, ShieldCheck, Headphones } from "lucide-react";

function ServiceBar() {
  return (
    <div className="servicebar">
      {[
        [Truck, "PHỤC VỤ TẠI HÀ NỘI", "Phí giao được xác nhận khi đặt hàng"],
        [ShieldCheck, "THÔNG TIN BẢO HÀNH", "Theo điều kiện từng sản phẩm"],
        [Headphones, "TƯ VẤN TẬN TÂM", "Hỗ trợ lựa chọn cấu hình"],
        [Monitor, "BUILD PC THEO YÊU CẦU", "Phù hợp nhu cầu của bạn"],
      ].map(([Icon, title, text]) => (
        <Link key={title} to="/info/support">
          <Icon />
          <div>
            <b>{title}</b>
            <p>{text}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}

export { ServiceBar };
