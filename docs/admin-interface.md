# Giao diện quản trị

Trang `/admin` sử dụng bố cục riêng: thanh đầu trang xanh đậm, menu bên trái chia nhóm nghiệp vụ, mục đang chọn màu cam và vùng làm việc sáng. Trang cửa hàng giữ bố cục riêng. Menu hiển thị theo quyền tài khoản; quyền API và `AdminGate` vẫn kiểm tra ở từng màn hình. Trên điện thoại, nút menu mở thanh điều hướng; Escape hoặc chọn một mục sẽ đóng menu. Menu tài khoản có liên kết hồ sơ, về cửa hàng và đăng xuất.

Owner, admin, bán hàng, kho và chăm sóc khách hàng dùng bố cục này với trang tổng quan, thống kê công việc và nhóm công cụ phù hợp từng bộ phận. Đăng nhập nhân viên tự mở bàn làm việc, không đưa về trang tài khoản khách hàng. Xem [chi tiết vai trò](role-workspaces.md).

Các phần dùng chung nằm ở `src/frontend/components/admin/AdminLayout.jsx` và `src/frontend/styles/admin-workspace.css`. Trang Giao dịch ngân hàng dùng `BankTransferDashboard.jsx`; form xác minh và xử lý giao dịch cũ vẫn nằm trong `AdminBankTransfersPage.jsx`.

## Giao dịch ngân hàng

Đường dẫn: `/#/admin/bank-transfers`. Các thẻ hiển thị tổng số giao dịch, tổng giá trị giao dịch, số đã đối chiếu và số cần kiểm tra của toàn bộ kết quả theo bộ lọc, không chỉ trang đang xem. Tổng giá trị là tổng số tiền giao dịch (bao gồm giá trị tiền vào và tiền ra), không phải số dư tài khoản. Tiền ra có dấu trừ trong bảng.

- Tìm theo mã giao dịch, mã/nội dung chuyển khoản và mã đơn liên quan.
- Lọc trạng thái, nhóm đã đối chiếu/cần kiểm tra và khoảng ngày.
- Ngày lọc được hiểu theo múi giờ Việt Nam, bao gồm hết ngày kết thúc.
- Sắp xếp theo thời gian, mã giao dịch, số tiền hoặc đơn hàng.
- Chọn 10/20/50/100 giao dịch mỗi trang; bộ lọc và trang được lưu trên URL.
- Nút mắt mở thông tin chi tiết, liên kết đơn và form xử lý theo quyền hiện có.
- Nút Lấy giao dịch mở form nhập ID để lấy giao dịch thật từ SePay. Làm mới chỉ tải lại danh sách, không tự tạo giao dịch.

API `GET /api/v1/admin/bank-transfers` bổ sung `q`, `from`, `to`, `sort`; giữ `page`, `pageSize`, `status`, `direction`. Phản hồi bổ sung `meta.summary` và thông tin đơn liên quan. Danh sách, tổng và thống kê đọc trong cùng snapshot database. Không có dữ liệu thì hiển thị số 0 và trạng thái trống.
