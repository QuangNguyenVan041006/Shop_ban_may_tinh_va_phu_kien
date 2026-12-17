import React, { useState } from "react";
export function ProductImage({ src, alt, ...props }) {
  const [failed, F] = useState("");
  if (!src || failed === src)
    return (
      <div
        className="product-image-fallback"
        role="img"
        aria-label={alt || "Ảnh sản phẩm chưa có"}
      >
        Ảnh đang cập nhật
      </div>
    );
  return <img {...props} src={src} alt={alt} onError={() => F(src)} />;
}
