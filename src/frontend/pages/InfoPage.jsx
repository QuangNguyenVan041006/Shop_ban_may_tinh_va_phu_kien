import React from "react";
import { FulfillmentPolicy } from "../components/orders/FulfillmentPolicy.jsx";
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
            <Link to="/articles">Đọc tin và tư vấn sản phẩm</Link>
            <Link to="/build">Xây dựng cấu hình PC</Link>
          </>
        ) : (
          <>
            <FulfillmentPolicy />
            <Link to="/articles?kind=policy">Các chính sách đã công bố</Link>
          </>
        )}
      </section>
    </>
  );
}
