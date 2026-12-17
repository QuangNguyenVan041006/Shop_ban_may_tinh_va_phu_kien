import React from "react";
import { Link, useParams } from "react-router-dom";
import { Breadcrumb } from "../components/common/Breadcrumb.jsx";
import { storeConfig } from "../config/runtime.js";
import { NotFoundPage } from "./NotFoundPage.jsx";
export function InfoPage() {
  const { type } = useParams();
  const titles = {
    showroom: "Thông tin cửa hàng",
    support: "Hỗ trợ khách hàng",
    news: "Tin công nghệ",
    policy: "Chính sách cửa hàng",
  };
  if (!titles[type]) return <NotFoundPage />;
  return (
    <>
      <Breadcrumb text={titles[type]} />
      <section className="panel">
        <h1 className="heading">{titles[type]}</h1>
        {type === "showroom" ? (
          <>
            <p>{storeConfig.name} • Hà Nội</p>
            <p>{storeConfig.address || "Địa chỉ cụ thể đang được cập nhật."}</p>
          </>
        ) : type === "support" ? (
          <>
            <p>
              {storeConfig.phone
                ? "Điện thoại: " + storeConfig.phone
                : "Thông tin liên hệ đang được cập nhật."}
            </p>
            {storeConfig.email && (
              <a href={"mailto:" + storeConfig.email}>{storeConfig.email}</a>
            )}
          </>
        ) : type === "news" ? (
          <>
            <p>Nội dung tư vấn sản phẩm sẽ được cập nhật.</p>
            <Link to="/build">Xây dựng cấu hình PC</Link>
          </>
        ) : (
          <p>
            Chính sách vận chuyển, thanh toán, đổi trả và bảo hành sẽ được công
            bố sau khi cửa hàng xác nhận. Chưa có điều kiện kinh doanh được áp
            dụng từ trang tham khảo.
          </p>
        )}
      </section>
    </>
  );
}
