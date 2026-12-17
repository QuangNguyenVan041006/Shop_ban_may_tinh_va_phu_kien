import React from "react";
import { Link } from "react-router-dom";

function Breadcrumb({ text }) {
  return (
    <div className="crumb">
      <Link to="/">Trang chủ</Link> / {text}
    </div>
  );
}

export { Breadcrumb };
