# Không gian làm việc theo vai trò

Sau đăng nhập, backend trả về vai trò và quyền của tài khoản. Tài khoản nhân viên có quyền làm việc được chuyển tới `/#/admin`, hiển thị bố cục quản trị và nội dung riêng theo vai trò. Khách hàng vẫn tới `/#/account` với giao diện mua hàng. Có thể đăng nhập nhân viên trực tiếp tại `/#/staff/login`.

| Vai trò | Bàn làm việc | Công cụ chính |
| --- | --- | --- |
| Owner | Tổng quan cửa hàng | Báo cáo, đơn hàng, thanh toán, nhân sự và cài đặt hệ thống |
| Admin | Điều hành cửa hàng | Hàng hóa, kho, đơn hàng, nội dung, ưu đãi và báo cáo theo quyền |
| Sales | Bán hàng | Tra cứu sản phẩm, xác nhận đơn và theo dõi vận đơn |
| Warehouse | Kho hàng | Tồn kho, đơn chuẩn bị giao, vận đơn và tiếp nhận/kiểm tra hàng hoàn |
| Support | Chăm sóc khách hàng | Yêu cầu hậu mãi, đổi trả/bảo hành, tra cứu đơn và vận đơn |

Các thẻ thống kê và danh sách ưu tiên lấy từ API quản trị hiện có, chỉ gọi những API tài khoản có quyền đọc. Số liệu lỗi/chưa tải hiển thị dấu `—` và nút tải lại, không tự gán dữ liệu mẫu. Danh sách là công việc của bộ phận, không phải cơ chế phân công đơn cho từng nhân viên. Liên kết trên thẻ giữ bộ lọc trạng thái khi mở danh sách đơn/hồ sơ.

Menu vừa lọc theo công việc của bộ phận vừa kiểm tra quyền thực tế. Tài khoản nhiều vai trò có menu kết hợp, ưu tiên trang tổng quan theo owner → admin → sales → warehouse → support. Vai trò tùy chỉnh vẫn có công cụ theo quyền được cấp. Backend, quyền của vai trò và các cổng kiểm tra quyền hiện có không thay đổi.

## Hồ sơ và đăng xuất

Nhân viên mở **Hồ sơ của tôi** tại `/#/admin/profile` để đổi thông tin, đổi mật khẩu và quản lý phiên. Trang này dùng cùng bố cục làm việc, không hiển thị sổ địa chỉ hoặc đơn mua cá nhân của khách hàng. Truy cập `/#/account` bằng tài khoản nhân viên sẽ chuyển tới hồ sơ làm việc.

Đăng xuất hoặc phiên làm việc hết hạn đưa về trang đăng nhập nhân viên. Đổi mật khẩu thu hồi phiên như trước và yêu cầu đăng nhập lại tại đó. Khi chọn **Về cửa hàng**, nhân viên vẫn có thể xem trang bán hàng và quay về khu vực làm việc từ thanh đầu trang.

## Mã nguồn

- `src/frontend/config/workspaces.js`: cấu hình vai trò, menu, công việc ưu tiên và điểm đến sau đăng nhập.
- `src/frontend/components/admin/StaffOverview.jsx`: tổng quan và số liệu theo bộ phận.
- `src/frontend/pages/admin/StaffProfilePage.jsx`: hồ sơ nhân viên.
- `src/frontend/pages/StaffLoginPage.jsx`: đăng nhập nhân viên.
- `src/frontend/styles/staff-workspaces.css`: giao diện đồng bộ với bố cục quản trị.
