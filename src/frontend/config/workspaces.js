const metric = (label, permission, endpoint, to) => ({
  label,
  permission,
  endpoint,
  to,
});
const orderMetric = (label, status) =>
  metric(
    label,
    "orders.read",
    "/admin/orders?pageSize=1&status=" + status,
    "/admin/orders?status=" + status,
  );
const caseMetric = (label, status) =>
  metric(
    label,
    "support.read",
    "/admin/service-cases?pageSize=1" + (status ? "&status=" + status : ""),
    "/admin/after-sales" + (status ? "?status=" + status : ""),
  );
export const workspaceProfiles = {
  owner: {
    key: "owner",
    title: "Chủ cửa hàng",
    eyebrow: "ĐIỀU HÀNH & TÀI CHÍNH",
    heading: "Tổng quan cửa hàng",
    description:
      "Theo dõi đơn hàng, thanh toán và hoạt động cửa hàng. Quản lý nhân sự và cấu hình hệ thống từ một nơi.",
    primary: "/admin/reports",
    primaryLabel: "Xem báo cáo kinh doanh",
    shortcuts: [
      "/admin/reports",
      "/admin/orders",
      "/admin/payments",
      "/admin/users",
      "/admin/payment-settings",
      "/admin/products",
    ],
    metrics: [
      orderMetric("Đơn chờ xác nhận", "pending"),
      metric(
        "Chờ thanh toán QR",
        "payments.reconcile",
        "/admin/payments?pageSize=1&status=pending",
        "/admin/payments",
      ),
      caseMetric("Yêu cầu hỗ trợ mới", "requested"),
      metric(
        "Sản phẩm đang bán",
        "catalog.read",
        "/admin/products?pageSize=1&status=active",
        "/admin/products?status=active",
      ),
    ],
    queue: {
      kind: "orders",
      permission: "orders.read",
      endpoint: "/admin/orders?pageSize=5&status=pending",
      title: "Đơn chờ xác nhận",
      to: "/admin/orders?status=pending",
      empty: "Chưa có đơn chờ xác nhận.",
    },
    steps: [
      "Theo dõi hoạt động kinh doanh",
      "Kiểm tra thanh toán và đối soát",
      "Quản lý nhân sự và cấu hình",
    ],
  },
  admin: {
    key: "admin",
    title: "Quản trị cửa hàng",
    eyebrow: "QUẢN LÝ VẬN HÀNH",
    heading: "Điều hành cửa hàng",
    description:
      "Quản lý hàng hóa, tồn kho, đơn hàng và nội dung. Ưu tiên các công việc đang chờ xử lý trong ngày.",
    primary: "/admin/orders?status=pending",
    primaryLabel: "Xử lý đơn hàng",
    shortcuts: [
      "/admin/products",
      "/admin/inventory",
      "/admin/orders",
      "/admin/content",
      "/admin/promotions",
      "/admin/reports",
    ],
    metrics: [
      orderMetric("Đơn chờ xác nhận", "pending"),
      metric(
        "Sản phẩm nháp",
        "catalog.read",
        "/admin/products?pageSize=1&status=draft",
        "/admin/products?status=draft",
      ),
      orderMetric("Đơn đang đóng gói", "packing"),
      caseMetric("Yêu cầu hỗ trợ mới", "requested"),
    ],
    queue: {
      kind: "orders",
      permission: "orders.read",
      endpoint: "/admin/orders?pageSize=5&status=pending",
      title: "Đơn chờ xử lý",
      to: "/admin/orders?status=pending",
      empty: "Chưa có đơn chờ xử lý.",
    },
    steps: [
      "Cập nhật sản phẩm và nội dung",
      "Kiểm soát tồn kho",
      "Điều hành đơn hàng và hậu mãi",
    ],
  },
  sales: {
    key: "sales",
    title: "Nhân viên bán hàng",
    eyebrow: "KHÔNG GIAN BÁN HÀNG",
    heading: "Bàn làm việc bán hàng",
    description:
      "Tra cứu sản phẩm, xác nhận đơn và theo dõi tiến độ giao hàng. Các công cụ bán hàng được tập trung tại đây.",
    primary: "/admin/orders?status=pending",
    primaryLabel: "Mở đơn chờ xác nhận",
    menu: ["/admin/orders", "/admin/products", "/admin/shipments"],
    shortcuts: ["/admin/orders", "/admin/products", "/admin/shipments"],
    metrics: [
      orderMetric("Đơn chờ xác nhận", "pending"),
      orderMetric("Đơn đã xác nhận", "confirmed"),
      orderMetric("Đơn đang giao", "shipping"),
      metric(
        "Sản phẩm đang bán",
        "catalog.read",
        "/admin/products?pageSize=1&status=active",
        "/admin/products?status=active",
      ),
    ],
    queue: {
      kind: "orders",
      permission: "orders.read",
      endpoint: "/admin/orders?pageSize=5&status=pending",
      title: "Đơn cần xác nhận",
      to: "/admin/orders?status=pending",
      empty: "Chưa có đơn cần xác nhận.",
    },
    steps: [
      "Tra cứu thông tin hàng hóa",
      "Kiểm tra và xác nhận đơn hợp lệ",
      "Theo dõi giao hàng cho khách",
    ],
  },
  warehouse: {
    key: "warehouse",
    title: "Nhân viên kho",
    eyebrow: "VẬN HÀNH KHO",
    heading: "Bàn làm việc kho hàng",
    description:
      "Kiểm tra tồn, chuẩn bị vận đơn và tiếp nhận hàng hoàn. Các thao tác kho sử dụng chứng từ và quyền được cấp.",
    primary: "/admin/inventory",
    primaryLabel: "Mở quản lý kho",
    menu: [
      "/admin/inventory",
      "/admin/orders",
      "/admin/shipments",
      "/admin/after-sales",
    ],
    shortcuts: [
      "/admin/inventory",
      "/admin/shipments",
      "/admin/orders",
      "/admin/after-sales",
    ],
    metrics: [
      orderMetric("Đơn đang đóng gói", "packing"),
      orderMetric("Đơn đang giao", "shipping"),
      caseMetric("Hàng chờ tiếp nhận", "approved"),
      caseMetric("Hàng chờ kiểm tra", "received"),
    ],
    queue: {
      kind: "orders",
      permission: "orders.read",
      endpoint: "/admin/orders?pageSize=5&status=packing",
      title: "Đơn đang chuẩn bị giao",
      to: "/admin/orders?status=packing",
      empty: "Chưa có đơn đang chuẩn bị giao.",
    },
    steps: [
      "Kiểm tra tồn và chứng từ kho",
      "Chuẩn bị vận đơn giao hàng",
      "Tiếp nhận và kiểm tra hàng hoàn",
    ],
  },
  support: {
    key: "support",
    title: "Chăm sóc khách hàng",
    eyebrow: "HỖ TRỢ & HẬU MÃI",
    heading: "Bàn làm việc chăm sóc khách hàng",
    description:
      "Tiếp nhận yêu cầu đổi trả, bảo hành và hỗ trợ khách. Tra cứu đơn hàng và cập nhật kết quả xử lý hồ sơ.",
    primary: "/admin/after-sales?status=requested",
    primaryLabel: "Tiếp nhận yêu cầu mới",
    menu: ["/admin/after-sales", "/admin/orders", "/admin/shipments"],
    shortcuts: ["/admin/after-sales", "/admin/orders", "/admin/shipments"],
    metrics: [
      caseMetric("Yêu cầu mới", "requested"),
      caseMetric("Chờ xử lý kết quả", "inspected"),
      caseMetric("Đang sửa chữa", "repairing"),
      caseMetric("Tổng hồ sơ"),
    ],
    queue: {
      kind: "cases",
      permission: "support.read",
      endpoint: "/admin/service-cases?pageSize=5&status=requested",
      title: "Yêu cầu cần tiếp nhận",
      to: "/admin/after-sales?status=requested",
      empty: "Chưa có yêu cầu mới cần tiếp nhận.",
    },
    steps: [
      "Tiếp nhận yêu cầu của khách",
      "Theo dõi bảo hành và đổi trả",
      "Cập nhật kết quả xử lý hồ sơ",
    ],
  },
};
const priority = ["owner", "admin", "sales", "warehouse", "support"];
export const isStaff = (user) =>
  Array.isArray(user?.permissions) && user.permissions.length > 0;
export function workspaceProfile(user) {
  const role = priority.find((role) => user?.roles?.includes(role));
  return role
    ? workspaceProfiles[role]
    : {
        ...workspaceProfiles.admin,
        key: "staff",
        title: "Nhân viên cửa hàng",
        heading: "Không gian làm việc",
        description:
          "Các công cụ làm việc được hiển thị theo quyền được cửa hàng cấp.",
        primary: null,
        metrics: [],
        queue: null,
      };
}
export function workspaceMenuRoutes(user) {
  const roles = user?.roles || [];
  if (roles.some((role) => ["owner", "admin"].includes(role))) return null;
  const known = roles.map((role) => workspaceProfiles[role]).filter(Boolean);
  return known.length
    ? new Set(known.flatMap((profile) => profile.menu || []))
    : null;
}
export const loginDestination = (user) =>
  isStaff(user) ? "/admin" : "/account";
export const workspaceRoleLabels = (user) =>
  (user?.roles || [])
    .map((role) => workspaceProfiles[role]?.title || role)
    .join(" · ");
