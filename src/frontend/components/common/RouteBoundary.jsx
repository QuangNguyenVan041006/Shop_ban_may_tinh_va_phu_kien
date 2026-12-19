import React from "react";
import { PageState } from "./PageState.jsx";
import { Button } from "./Button.jsx";
export class RouteBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <PageState kind="error" title="Không tải được trang">
        <p>Kiểm tra kết nối rồi tải lại trang để tiếp tục.</p>
        <Button onClick={() => window.location.reload()}>Tải lại trang</Button>
      </PageState>
    ) : (
      this.props.children
    );
  }
}
