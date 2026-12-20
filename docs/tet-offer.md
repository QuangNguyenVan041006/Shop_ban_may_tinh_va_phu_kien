# Popup Tết sau đăng nhập

Nội dung và công tắc bật/tắt nằm ở `src/frontend/config/tet-offer.js`.

Popup hiện khi tải hoặc tải lại trang khách hàng, kể cả chưa đăng nhập; không tự hiện lại chỉ vì chuyển trang nội bộ. Đăng nhập thành công bằng tài khoản khách hàng cũng có thể hiện popup. Không hiện trong trang quản trị hay đăng nhập nhân viên. Chờ hộp thoại tài khoản đóng rồi mới hiển thị. Có nút đóng, Escape, bấm nền ngoài, nút để sau và liên kết xem sản phẩm; hỗ trợ bàn phím, khóa cuộn nền và màn hình điện thoại.

Nút “Không hiện lại trong 3 giờ” đóng popup và lưu thời điểm hết hạn trong `localStorage` với khóa `pcshop:tet-offer:snooze-until:v1`. Tùy chọn áp dụng cho các tab cùng website trong hồ sơ trình duyệt đó, giữ qua các lần tải trang và đăng nhập. Hết hạn thì popup hiện ở lần tải/đăng nhập tiếp theo, không bất ngờ bật lên giữa lúc đặt hàng. Nút X, Escape, bấm nền ngoài hoặc “Để sau” chỉ đóng lần hiện tại. Nếu trình duyệt chặn storage, popup vẫn đóng và thông báo rằng tùy chọn có thể không được giữ.

Chỉnh `headline`, `highlight`, `description`, `badge`, `products`, `ctaLabel`, `target` và `terms` để thay nội dung. Đặt `enabled: false` để tắt. `offerText` mặc định trống vì chưa có mức giảm/quà tặng được xác nhận; phần trống không được hiển thị.

Đây là popup giới thiệu chương trình, không tự áp dụng giảm giá hoặc tạo mã khuyến mãi. Nếu dùng mã giảm giá, cần cấu hình mã và điều kiện thực tế trong phần Khuyến mãi ở quản trị trước khi công bố trên popup. Liên kết CTA mặc định đến danh mục sản phẩm, không tạo đơn hoặc thay giỏ hàng.

Hiệu ứng gồm cành đào hồng, mai vàng, hoa rơi và pháo hoa Canvas ở lớp nền phía sau popup. Lớp trang trí không nhận thao tác chuột. Pháo hoa giới hạn 30 khung hình/giây, tối đa 150 hạt và giảm số lượng trên điện thoại. Chuyển sang tab nền sẽ tạm dừng pháo hoa; đóng popup sẽ hủy vòng vẽ và các listener. Cài đặt giảm chuyển động của hệ thống sẽ tắt pháo hoa, hoa rơi và chuyển động cành hoa; các cành hoa tĩnh vẫn hiển thị.
