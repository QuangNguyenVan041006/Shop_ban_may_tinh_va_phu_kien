import React from "react";
import { Phone, Mail, ArrowUpRight } from "lucide-react";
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
              Liên hệ cửa hàng để được tư vấn sản phẩm, hỗ trợ đơn hàng và bảo
              hành.
            </p>
            <div className="support-contacts">
              <a className="support-contact" href={"tel:" + storeConfig.phone}>
                <Phone aria-hidden="true" />
                <span>
                  <small>Điện thoại hỗ trợ</small>
                  <strong>{storeConfig.phone}</strong>
                </span>
                <ArrowUpRight aria-hidden="true" />
              </a>
              <a
                className="support-contact"
                href={"mailto:" + storeConfig.email}
              >
                <Mail aria-hidden="true" />
                <span>
                  <small>Email hỗ trợ</small>
                  <strong>{storeConfig.email}</strong>
                </span>
                <ArrowUpRight aria-hidden="true" />
              </a>
            </div>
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
