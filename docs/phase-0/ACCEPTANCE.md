# Nghiệm thu Phase 0 và bàn giao

## 1. Quyết định đã có căn cứ

| Mục | Kết quả | Căn cứ/trạng thái |
| --- | --- | --- |
| Mục tiêu | Website thương mại hoạt động thực tế | Chủ dự án yêu cầu |
| Địa điểm | Hà Nội | Chủ dự án xác nhận |
| Backend | Node.js + Express, PostgreSQL, Prisma | Chủ dự án chọn phương án đề xuất |
| Frontend | Giữ React/Vite, chia component/page | Mã nguồn hiện tại |
| Mua hàng | Khách và tài khoản | Phạm vi trong lộ trình |
| Bộ PC | Giữ/xuất tồn SKU linh kiện | Quyết định thiết kế; kiểm tra với quy trình kho khi triển khai |
| Xác thực | Session cookie + quyền server | Quyết định kỹ thuật |
| Giá và tồn | Backend tính và kiểm tra transaction | Bất biến hệ thống |
| Ảnh | Adapter local dev/object storage production | Thiết kế; nhà cung cấp chưa chọn |

## 2. Các thông tin cần chốt trước khi kinh doanh

Không tự biến mục chưa trả lời thành chính sách thật. Các điểm này không cản việc triển khai nền tảng nhưng cần hoàn tất trước nghiệm thu production.

| Nội dung | Hiện trạng | Ảnh hưởng |
| --- | --- | --- |
| Tên cửa hàng, logo, địa chỉ, hotline, email | Chưa có | Nội dung frontend và thông báo giao dịch |
| Chỉ giao Hà Nội hay thêm tỉnh khác | Chưa xác nhận | Shipping zone, khả năng checkout |
| Biểu phí, miễn phí, giao/lắp tận nơi | Chưa có | Báo giá và thanh toán |
| Giá đã bao gồm thuế, chứng từ bán hàng | Chưa chốt quy tắc | Giá hiển thị, quote, snapshot đơn |
| Giữ hàng, xác nhận COD, hạn mức COD | Chưa có | Worker expire và vận hành đơn |
| Hủy/đổi trả/bảo hành, bên trả phí hoàn | Chưa có | Hậu mãi và nội dung chính sách |
| Nhà cung cấp thanh toán/vận chuyển/email | Chưa chọn | Adapter, webhook, chi phí dịch vụ |
| Hạ tầng, domain, object storage | Chưa chọn | Triển khai, backup và giám sát |
| Số kho và hàng có serial | Chưa xác nhận | Mô hình hỗ trợ nhiều kho, bật theo thực tế |
| Mức truy cập/đơn đồng thời cần phục vụ | Chưa có số liệu | Mục tiêu hiệu năng và kiểm thử tải |

Các giá trị trên cần được nhập/cấu hình, validate và có lịch sử thay đổi; nếu thiếu cấu hình bắt buộc, backend phải trả lỗi rõ ràng thay vì giả định phí 0 hoặc tồn vô hạn.

## 3. Ca nghiệm thu xuyên suốt để các phase sau triển khai

| Mã | Tình huống | Kết quả yêu cầu |
| --- | --- | --- |
| CAT-01 | Lọc giá, danh mục, sort, đổi page | Kết quả/meta nhất quán, URL phục hồi bộ lọc |
| AUTH-01 | Khách gọi API admin hoặc đọc đơn người khác | Bị từ chối, không lộ dữ liệu |
| CART-01 | Hai tab cùng sửa một version giỏ | Một mutation thắng, mutation cũ nhận conflict |
| CART-02 | Merge giỏ rồi retry | Không cộng lặp số lượng |
| PRICE-01 | Client gửi giá giảm/sửa tổng | Không dùng tổng client, server tính theo quote hợp lệ |
| PRICE-02 | SKU đổi giá/phí sau quote | Trả QUOTE_CHANGED, khách xác nhận lại |
| INV-01 | Hai khách mua mặt hàng tồn 1 | Chỉ một đơn giữ được hàng |
| INV-02 | SKU xuất hiện trong bộ PC và mua lẻ | Cộng đủ nhu cầu trước khóa/kiểm tra kho |
| ORDER-01 | Gửi lại cùng key và body tạo đơn | Trả đúng đơn cũ, không trừ/giữ kho thêm |
| ORDER-02 | Dùng cùng key với body khác | Trả IDEMPOTENCY_CONFLICT |
| ORDER-03 | Hủy/expire nhận hai lần | Release đúng một lần |
| ORDER-04 | Sửa tên/giá/địa chỉ sau khi đặt | Snapshot đơn cũ không đổi |
| PAY-01 | Khách mở URL thanh toán thành công giả | Đơn chưa paid nếu provider chưa xác nhận |
| PAY-02 | Webhook trùng/khác thứ tự | Không thu/hoàn/cập nhật lặp sai |
| PAY-03 | Thanh toán đến sau khi giữ hàng hết hạn | Ghi nhận ngoại lệ, không tự mở đơn thiếu hàng |
| SHIP-01 | Tạo vận đơn timeout rồi retry | Tra cứu/khóa yêu cầu để không tạo trùng |
| RETURN-01 | Hoàn hàng chưa kiểm nhận | Không tự tăng tồn bán được |
| GUEST-01 | Người lạ có mã đơn nhưng chưa OTP | Không đọc được đơn |
| OPS-01 | Process dừng sau commit trước gửi email | Outbox còn tác vụ để retry |
| BUILD-01 | Linh kiện thiếu thông số | Báo chưa đủ dữ liệu thay vì khẳng định tương thích |
| DEPLOY-01 | Khôi phục backup | Đối soát được đơn, kho, thanh toán và ảnh |

Bảng trên là yêu cầu nghiệm thu, chưa phải các test đã chạy hoặc test đã qua.

## 4. Bàn giao phase tiếp theo

### Phase 1 — frontend

- Dùng field/response trong API_CONTRACT để xây HTTP client và adapter phát triển.
- Chuẩn hóa loading/empty/error/form/accessibility, tách nội dung thương hiệu ra cấu hình.
- Giữ dữ liệu tham khảo chỉ trong chế độ phát triển, không làm fallback che lỗi API.
- Thêm đường dẫn tài khoản/đơn hàng/admin theo kế hoạch; chưa giả vờ gửi giao dịch thật khi backend chưa có.

### Phase 2 — backend

- Khởi tạo Express và cấu hình PostgreSQL/Prisma với phiên bản tương thích đã kiểm tra.
- Chuyển DATA_MODEL thành schema/migration có constraint và các enum trạng thái.
- Tạo OpenAPI máy đọc cho endpoint bắt đầu triển khai, validation đầu vào và response thống nhất.
- Health, lỗi, log, config, session/CSRF foundation và migration/seed development riêng.
- Không cài provider trả tiền hoặc mở production chỉ để hoàn thành phase nền.

## 5. Tiêu chí kết thúc thiết kế

Đã có tài liệu cho phạm vi, mô hình, quy tắc và API cốt lõi. Các yêu cầu vận hành còn mở được liệt kê kèm ảnh hưởng. Sau khi đọc và có điều chỉnh từ chủ dự án, cập nhật tài liệu trước khi viết module bị ảnh hưởng; không xem bản thiết kế này là sự phê duyệt ngầm cho phí, chính sách, chi tiền dịch vụ hoặc phát hành website.
