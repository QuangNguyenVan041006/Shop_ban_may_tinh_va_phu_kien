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

Truy cập `http://localhost:5173`, chọn **Đăng nhập**. Với tài khoản nhân viên, vào **Tài khoản → Quản trị cửa hàng** hoặc `http://localhost:5173/#/admin`. Menu hiện theo quyền. Khách hàng không có bản ghi vai trò nhân viên; đây là trạng thái tài khoản thông thường của hệ thống.

Script chỉ tạo email chưa tồn tại và ghi nhật ký, không đổi mật khẩu, trạng thái hoặc quyền của tài khoản có sẵn. Chạy lại không tạo trùng. Nếu tài khoản demo đã được đổi mật khẩu/khóa/đổi quyền, script giữ nguyên và báo `ready: false`, không tự khôi phục mật khẩu public. Tài khoản quản trị đang dùng và dữ liệu hàng/đơn không thay đổi.

## Thử đặt hàng và thanh toán

Nếu local báo chưa cấu hình biểu phí đặt hàng, chạy `npm run checkout:local-demo -- --apply` sau khi tạo tài khoản demo. Lệnh chỉ tạo cấu hình khi chưa có, giữ nguyên biểu phí có sẵn. Biểu phí mẫu: giao Hà Nội 0đ, lắp ráp 0đ, hạn mức COD 100 triệu đồng, báo giá 10 phút, chờ xác nhận COD 24 giờ. Bản ghi được đánh dấu `testOnly`; chỉ dùng trong test hoặc development với database localhost có đuôi `_dev`/`_test`, bị từ chối trong production.

Thanh toán trước bằng chuyển khoản QR dùng SePay. Chủ cửa hàng đăng nhập → Quản trị → Cài đặt thanh toán, nhập tài khoản ngân hàng đã kết nối SePay, API token, secret webhook và thông tin theo form rồi bật nhận QR. Khi chưa cấu hình, lựa chọn QR vẫn hiển thị nhưng chưa chọn được; không tạo QR ngân hàng giả. Khi đã bật, khách chọn thanh toán trước → xem báo giá → tạo đơn và lấy QR; đơn chỉ chuyển sang đã thanh toán khi backend xác nhận giao dịch hợp lệ. Cần cấu hình địa chỉ webhook hoặc cơ chế đối soát phù hợp để nhận giao dịch; dịch vụ SePay không thể tự gọi trực tiếp địa chỉ localhost.

Không cần nhập API key vào mã nguồn hoặc tài liệu public. Thông tin nhập từ trang quản trị được backend lưu mã hóa. Có thể kiểm thử luồng QR bằng bộ `payments.integration.js`/`payments.spec.js` trong database `_test` mà không gửi tiền thật.

Đây là mật khẩu demo công khai, không dùng cho tài khoản hay môi trường kinh doanh thật. Khi public repository, chỉ public mã nguồn và tài liệu này; `.env`, database dump, thông tin kết nối và API key vẫn giữ riêng. Không tự động bật các tài khoản này khi triển khai môi trường khác.
