# Tài khoản demo theo vai trò

Bộ tài khoản này có thể public cùng mã nguồn để người xem thử dự án **trên máy local**. Chạy frontend/backend và PostgreSQL trước, sau đó tạo tài khoản:

```sh
npm run accounts:demo -- --apply
```

Bỏ `--apply` để chỉ xem danh sách, không ghi dữ liệu. Script chỉ cho phép môi trường development/test, PostgreSQL ở localhost và database có đuôi `_dev` hoặc `_test`. Không tự chạy cùng server, migration hay seed mặc định.

**Mật khẩu dùng chung cho cả 6 tài khoản: `LocalDemo@2026!Test`**

| Vai trò | Email | Chức năng chính |
| --- | --- | --- |
| Chủ cửa hàng (`owner`) | `owner@demo.pcshop.test` | Toàn bộ quyền quản trị, tài khoản/phân quyền và cấu hình API thanh toán, email |
| Quản trị (`admin`) | `admin@demo.pcshop.test` | Sản phẩm, ảnh, danh mục, kho, đơn hàng, nội dung, ưu đãi, hậu mãi và báo cáo |
| Bán hàng (`sales`) | `sales@demo.pcshop.test` | Xem catalog, xem và chuyển trạng thái đơn hàng |
| Kho (`warehouse`) | `warehouse@demo.pcshop.test` | Xem/điều chỉnh kho, xem đơn, vận chuyển và xem yêu cầu hỗ trợ |
| Chăm sóc khách hàng (`support`) | `support@demo.pcshop.test` | Xem đơn và xử lý yêu cầu hỗ trợ/hậu mãi |
| Khách hàng (`customer`) | `customer@demo.pcshop.test` | Mua hàng, quản lý tài khoản, địa chỉ và đơn của mình; không vào quản trị |

Truy cập `http://localhost:5173`, chọn **Đăng nhập**, hoặc dùng `http://localhost:5173/#/staff/login` cho nhân viên. Owner/admin/sales/kho/chăm sóc khách hàng tự chuyển tới bàn làm việc riêng tại `/#/admin`, menu theo vai trò và quyền; hồ sơ nhân viên nằm ở `/#/admin/profile`. Khách hàng tới `/#/account` với giao diện mua hàng thông thường. Xem [không gian làm việc theo vai trò](role-workspaces.md).

Script chỉ tạo email chưa tồn tại và ghi nhật ký, không đổi mật khẩu, trạng thái hoặc quyền của tài khoản có sẵn. Chạy lại không tạo trùng. Nếu tài khoản demo đã được đổi mật khẩu/khóa/đổi quyền, script giữ nguyên và báo `ready: false`, không tự khôi phục mật khẩu public. Tài khoản quản trị đang dùng và dữ liệu hàng/đơn không thay đổi.

## Thử đặt hàng và thanh toán

Nếu local báo chưa cấu hình biểu phí đặt hàng, chạy `npm run checkout:local-demo -- --apply` sau khi tạo tài khoản demo. Lệnh chỉ tạo cấu hình khi chưa có, giữ nguyên biểu phí có sẵn. Biểu phí mẫu: giao Hà Nội 0đ, lắp ráp 0đ, hạn mức COD 100 triệu đồng, báo giá 10 phút, chờ xác nhận COD 24 giờ. Bản ghi được đánh dấu `testOnly`; chỉ dùng trong test hoặc development với database localhost có đuôi `_dev`/`_test`, bị từ chối trong production.

Để chỉ hiển thị QR công ty: đăng nhập owner → Quản trị → Cài đặt thanh toán → **Chỉ hiển thị ảnh QR công ty**. Tải ảnh PNG/JPEG/WebP, bật **Hiển thị QR thanh toán**, nhập lý do và lưu. Chế độ này không cần API token, webhook hoặc kết nối SePay. Sau khi chọn QR ở trang đặt hàng, khách thấy ảnh ngay; sau khi tạo đơn, trang thanh toán tiếp tục hiển thị ảnh cùng tổng tiền và nội dung riêng của đơn. Ảnh dùng chung không tự đổi số tiền được mã hóa sẵn trong QR; khách cần nhập đúng tổng tiền/nội dung nếu ứng dụng ngân hàng yêu cầu. Website không tự đánh dấu đã thanh toán chỉ vì xem hoặc quét ảnh.

Ảnh QR được kiểm tra bằng luồng upload ảnh hiện có và lưu đường dẫn trong cài đặt. Mỗi giao dịch lưu ảnh tại thời điểm tạo đơn (`Payment.qrImageKey`, provider `manual_qr`), nên thay QR mới hoặc tắt nhận đơn QR không đổi ảnh của đơn đang chờ. Tác vụ đối soát SePay bỏ qua các giao dịch chỉ hiển thị QR. Migration bổ sung cột ảnh nullable, giữ nguyên các giao dịch cũ. Chưa tải ảnh/bật chế độ thì QR chưa chọn được; hệ thống không tự tạo ảnh ngân hàng giả.

Chế độ SePay tự động vẫn có thể chọn riêng trong form: nhập tài khoản ngân hàng đã liên kết, API token và secret webhook rồi bật nhận QR. Khi dùng SePay, trạng thái thanh toán chỉ thay đổi sau giao dịch hợp lệ. Localhost cần đường dẫn webhook truy cập được từ bên ngoài nếu nhận thông báo SePay.

Không cần nhập API key vào mã nguồn hoặc tài liệu public. Thông tin nhập từ trang quản trị được backend lưu mã hóa. Có thể kiểm thử luồng QR bằng bộ `payments.integration.js`/`payments.spec.js` trong database `_test` mà không gửi tiền thật.

Đây là mật khẩu demo công khai, không dùng cho tài khoản hay môi trường kinh doanh thật. Khi public repository, chỉ public mã nguồn và tài liệu này; `.env`, database dump, thông tin kết nối và API key vẫn giữ riêng. Không tự động bật các tài khoản này khi triển khai môi trường khác.
