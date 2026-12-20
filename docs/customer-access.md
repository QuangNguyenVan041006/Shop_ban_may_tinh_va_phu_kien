# Quyền của khách chưa đăng nhập

Khách được xem danh mục, tìm kiếm, xem sản phẩm/đánh giá công khai, bài viết và thông tin cửa hàng. Đăng ký, đăng nhập và khôi phục mật khẩu vẫn công khai. Đường dẫn hỗ trợ chỉ là liên kết liên hệ.

Giỏ hàng, báo giá đặt hàng (checkout), đặt hàng, đơn hàng và thanh toán, tra cứu đơn, hậu mãi, yêu thích, so sánh, đánh giá, lưu/chia sẻ cấu hình vào tài khoản yêu cầu đăng nhập. Công cụ gợi ý PC và các thao tác chỉ đọc của Build PC (lựa chọn linh kiện, kiểm tra tương thích, xem cấu hình được chia sẻ công khai, xem/xuất báo giá PDF tham khảo) cho phép khách chưa đăng nhập. Middleware `src/backend/middlewares/customer-access.js` chỉ ngoại lệ đúng phương thức/đường dẫn cho các thao tác này; `/builds/cart`, danh sách cấu hình riêng và các lệnh lưu/sửa/xóa vẫn được bảo vệ. Các kiểm tra quyền, sở hữu dữ liệu, CSRF, tồn kho và giá tại router/service vẫn được giữ nguyên. Webhook thanh toán/vận chuyển dùng cơ chế xác thực riêng.

Giao diện mở hộp thoại đăng nhập khi bấm thao tác trên sản phẩm. Khi truy cập trực tiếp trang chức năng, hiển thị lựa chọn đăng nhập/đăng ký và quay lại xem sản phẩm. Đăng nhập khách hàng từ lời nhắc sẽ trở lại đúng trang trước đó; không tự động thêm hàng hoặc tạo đơn. Nhân viên vẫn chuyển vào bàn làm việc theo vai trò.

Không xóa giỏ/đơn khách cũ khi áp dụng chính sách. Cơ chế hợp nhất giỏ cũ chỉ chạy sau khi người dùng đăng nhập như trước; từ thời điểm áp dụng, khách không thể thêm hoặc sửa giỏ mới qua API. Đơn cũ chưa gắn tài khoản được giữ trong database để bộ phận quản trị hỗ trợ, không tự nhận về tài khoản theo email/số điện thoại.

Trang `/track-order` chuyển hướng sang `/orders`. Giao diện dùng “Đơn hàng của tôi”, bỏ form OTP và nút liên kết đơn khách. Các endpoint `guest-order-access/request`, `guest-order-access/verify` và `orders/:id/claim` đã được gỡ. Cookie xác minh đơn khách cũ không cấp quyền xem, thanh toán, hủy đơn hoặc yêu cầu hậu mãi. Các chức năng đó chỉ chấp nhận đúng tài khoản sở hữu đơn; giao diện nhân viên vẫn dùng API quản trị theo quyền.

Khi quay lại cửa sổ trang chức năng, giao diện kiểm tra lại phiên. Nếu phiên đã hết hạn, giỏ đang hiển thị được xóa khỏi bộ nhớ giao diện, số đếm về 0 và trang yêu cầu đăng nhập lại. Đổi mật khẩu vẫn hiển thị thông báo thành công trước khi yêu cầu đăng nhập bằng mật khẩu mới. Bản mock chỉ cho phép xem thông tin và không khôi phục giỏ xem trước cũ.

Kiểm thử hồi quy giao diện nằm trong `tests/frontend/customer-access.spec.js` (desktop và mobile). Các fixture thanh toán và giỏ hàng sử dụng khách đã đăng nhập; các kiểm thử đơn khách cũ xác nhận không thể xem/nhận đơn qua endpoint xác minh cũ.

Trang đơn hàng hiển thị email tài khoản đang sử dụng. Nội dung trang chức năng được tạo lại theo ID tài khoản đã xác minh, để trạng thái của tài khoản trước không được giữ lại. Đăng nhập, đăng xuất và đổi mật khẩu gửi thông báo thay đổi phiên đến các tab cùng nguồn qua một dấu hiệu trong storage; dấu hiệu này không chứa email, mã phiên hay token. Mỗi tab xóa trạng thái giỏ cũ và kiểm tra lại tài khoản. Nếu storage bị chặn, kiểm tra lại khi cửa sổ được focus vẫn hoạt động. Các tab trong cùng hồ sơ trình duyệt dùng chung cookie đăng nhập; để đăng nhập đồng thời hai tài khoản độc lập, dùng hai hồ sơ hoặc trình duyệt riêng.

`tests/frontend/order-isolation.spec.js` kiểm tra đổi tài khoản bằng đăng xuất/đăng nhập, đổi phiên ở tab khác và phản hồi đơn cũ đến trễ. Kiểm thử backend `customer-order-access.test.js` kiểm tra cả danh sách và tổng phân trang theo đúng chủ sở hữu.
