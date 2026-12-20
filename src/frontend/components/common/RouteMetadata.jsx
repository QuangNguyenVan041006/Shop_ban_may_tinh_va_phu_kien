import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { storeConfig } from "../../config/runtime.js";
export function usePageMetadata(title, description) {
  useEffect(() => {
    if (!title) return;
    document.title = title + " | " + storeConfig.name;
    let tag = document.querySelector('meta[name="description"]');
    if (!tag) {
      tag = document.createElement("meta");
      tag.name = "description";
      document.head.append(tag);
    }
    tag.content = description || title + " — PC và phụ kiện tại Hà Nội.";
  }, [title, description]);
}
export function RouteMetadata() {
  const { pathname } = useLocation();
  const names = {
    "/": "Cửa hàng PC và phụ kiện Hà Nội",
    "/catalog": "Danh sách sản phẩm",
    "/build": "Xây dựng cấu hình PC",
    "/pc-advisor": "Gợi ý PC theo nhu cầu và ngân sách",
    "/upgrade-advice": "Tư vấn nâng cấp RAM và SSD",
    "/cart": "Giỏ hàng",
    "/checkout": "Đặt hàng",
    "/orders": "Đơn hàng",
    "/account": "Tài khoản",
    "/articles": "Tin và tư vấn sản phẩm",
    "/favorites": "Sản phẩm yêu thích",
    "/compare": "So sánh sản phẩm",
  };
  usePageMetadata(
    names[pathname] ||
      (pathname.startsWith("/admin")
        ? "Quản trị cửa hàng"
        : "PC và phụ kiện Hà Nội"),
  );
  return null;
}
