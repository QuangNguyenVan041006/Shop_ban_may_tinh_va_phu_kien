import React from "react";
import { PageState } from "../components/common/PageState.jsx";
export function NotFoundPage() {
  return (
    <PageState kind="empty" title="Không tìm thấy trang" home>
      Đường dẫn không tồn tại hoặc đã được thay đổi.
    </PageState>
  );
}
