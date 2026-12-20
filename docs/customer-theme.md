# Giao diện sáng và tối

Nút trăng/mặt trời ở bên phải header chuyển màu các trang khách hàng. Nút mô tả thao tác tiếp theo bằng nhãn, tooltip và biểu tượng. Có thể kích hoạt bằng bàn phím.

- Mặc định sáng; lựa chọn được lưu tại `localStorage["pcshop:store-theme:v1"]` và đồng bộ giữa các tab cùng website.
- Khi không ghi được localStorage, vẫn đổi được màu trong phiên hiện tại.
- Áp dụng trước khi React dựng giao diện để tránh chớp nền sáng khi tải lại trang tối.
- Trang quản trị và đăng nhập nhân viên giữ bảng màu riêng; trở lại cửa hàng sẽ khôi phục lựa chọn trước đó.
- Ảnh sản phẩm, QR thanh toán, banner và popup Tết giữ màu thiết kế, không đảo màu ảnh.

Nguồn cấu hình: `src/frontend/services/theme.js`, `src/frontend/hooks/useTheme.js`, `src/frontend/components/layout/ThemeToggle.jsx`, `src/frontend/styles/store-theme.css`.

Chế độ tối dùng nền xám than, bề mặt xám xanh tách lớp, chữ gần trắng và điểm nhấn cam. Kiểm tra trình duyệt bao gồm chuyển màu, tải lại, đồng bộ tab, tách giao diện nhân viên, chặn ghi localStorage, tương phản chữ danh mục tìm kiếm tối thiểu 4.5:1 và bố cục điện thoại.
