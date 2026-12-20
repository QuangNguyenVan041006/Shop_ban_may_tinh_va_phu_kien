# Phase 0 — Nghiệp vụ và kiến trúc

Trạng thái: đã lập thiết kế kỹ thuật và nghiệp vụ nền tảng; còn các thông tin vận hành cần chủ cửa hàng chốt trước khi phát hành.

## Thông tin đã xác nhận

- Mục tiêu: website bán PC và phụ kiện hoạt động thực tế, đầy đủ frontend/backend.
- Cửa hàng ở Hà Nội; lấy Hà Nội làm khu vực phục vụ chính. Chưa xác nhận phạm vi giao ngoài Hà Nội.
- Backend: Node.js + Express, PostgreSQL và Prisma — đã được chủ dự án chọn.
- Giữ frontend React/Vite hiện có, cấu trúc `src/frontend` và `src/backend`.
- Phát triển theo các phase trong [lộ trình](../DEVELOPMENT_PHASES.md); không phát hành trước khi nghiệm thu các chức năng đã chốt.

## Tài liệu thực hiện

| Tài liệu                                     | Nội dung                                                   |
| -------------------------------------------- | ---------------------------------------------------------- |
| [BUSINESS_RULES.md](BUSINESS_RULES.md)       | Người dùng, quyền, giá, kho, đơn, thanh toán và hậu mãi    |
| [ARCHITECTURE.md](ARCHITECTURE.md)           | Kiến trúc, công nghệ, module, bảo mật và môi trường        |
| [DATA_MODEL.md](DATA_MODEL.md)               | ERD, thực thể, constraint, transaction và index            |
| [API_CONTRACT.md](API_CONTRACT.md)           | Quy ước API và request/response các luồng cốt lõi          |
| [ACCEPTANCE.md](ACCEPTANCE.md)               | Ca nghiệm thu, bàn giao các phase sau và quyết định còn mở |
| [asset-inventory.json](asset-inventory.json) | Kiểm kê dữ liệu và tài nguyên hiện có để chuyển đổi        |

## Kết quả Phase 0

- [x] Xác định các vai trò và luồng mua hàng tài khoản/khách.
- [x] Thiết kế tiền VND, báo giá, tồn kho, đơn hàng và cấu hình kinh doanh.
- [x] Chọn stack backend theo xác nhận của chủ dự án.
- [x] Thiết kế SKU và bộ PC xuất tồn từng linh kiện.
- [x] Lập mô hình dữ liệu, sơ đồ trạng thái và hợp đồng API cốt lõi.
- [x] Kiểm kê dữ liệu clone, ảnh đang dùng và khoảng trống dữ liệu sản xuất.
- [ ] Chốt tên thương hiệu, địa chỉ/liên hệ, biểu phí giao và chính sách thực tế theo danh sách trong ACCEPTANCE.
- [ ] Chọn nhà cung cấp thanh toán, giao hàng, email và hạ tầng khi tới phase tích hợp.

Những nội dung thiết kế như thời hạn phiên, thời gian giữ hàng và giới hạn mua là giá trị cấu hình cần kiểm chứng khi triển khai; không được hiểu là chính sách đã được cửa hàng công bố.

Đây là thiết kế, chưa phải backend hoạt động, schema đã migrate hay API đã triển khai. Frontend hiện vẫn dùng dữ liệu tham khảo. Có thể bắt đầu phase 1 và 2 dựa trên hợp đồng này; các điểm vận hành còn mở không cản việc xây cấu trúc và API nền.

## Cập nhật sau Phase 2

Nền server/database đã được triển khai; xem [nghiệm thu Phase 2](../phase-2/README.md). Các mô tả chưa có backend ở trên phản ánh trạng thái khi hoàn thành phase này; API bán hàng/xác thực nghiệp vụ vẫn theo các phase tiếp theo.
