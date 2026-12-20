# Công cụ xây dựng PC

Giao diện gồm 8 hàng linh kiện, cửa sổ chọn có ảnh/giá/tìm kiếm/phân trang, tổng tiền ở cạnh và phần lưu/chia sẻ thu gọn. Trên điện thoại bảng tổng tiền nằm dưới danh sách. Mỗi vị trí chọn một SKU với số lượng 1; không phải công cụ tính số thanh RAM riêng lẻ.

Danh sách rỗng trước đây do SKU thiếu `compatibility.type`, dù danh mục đã có sản phẩm. Chạy `node scripts/classify-build-parts.js` để phân loại các SKU chưa có hồ sơ theo danh mục trên database development localhost. Script không ghi đè hồ sơ đã khai báo, không đổi giá/tồn kho, không tạo sản phẩm hoặc đơn hàng và bỏ qua RAM laptop. Chạy lại không thay đổi thêm dữ liệu đã phân loại.

Đã phân loại 53 SKU hiện có. API chỉ trả những SKU đang bán thuộc danh mục và thương hiệu đang hoạt động, nên số lựa chọn hiển thị có thể thấp hơn.

Phân loại không xác nhận tương thích. Socket, BIOS, chuẩn RAM, công suất, kích thước và đầu nguồn cần được khai báo chính xác qua chức năng quản trị hồ sơ tương thích SKU (`PUT /admin/skus/:id/compatibility`). Trường thiếu tiếp tục cho kết quả chưa đủ dữ liệu; xung đột chặn thêm giỏ. Bộ lọc trong cửa sổ chỉ loại xung đột socket/chuẩn RAM đã biết trên trang hiện tại, kiểm tra máy chủ vẫn là kết quả cuối cùng.

Khách chưa đăng nhập được chọn linh kiện, kiểm tra tương thích, xem cấu hình chia sẻ công khai và xuất báo giá PDF. Lưu/chia sẻ/thêm giỏ vẫn yêu cầu đăng nhập; giá/tồn kho được máy chủ kiểm tra lại trước khi thêm cả cấu hình. Xem [báo giá PDF](build-quote-pdf.md).
