# Gợi ý PC theo nhu cầu và ngân sách

## Sử dụng

Mở `http://localhost:5173/#/pc-advisor`, không cần đăng nhập. Có lối vào dưới thanh tìm kiếm, khối giới thiệu trên trang chủ và footer. Chọn nhu cầu, nhập mức tối thiểu/tối đa bằng VNĐ (ví dụ `15000000` hoặc `15.000.000`), hoặc chọn nhanh khoảng tiền, sau đó bấm **Tìm PC phù hợp**. Bộ lọc được lưu trong URL để tải lại/chia sẻ; nút đặt lại trở về Lập trình, 15–25 triệu.

Trang có ảnh thực tế, tên, giá đúng phiên bản SKU, CPU/RAM/SSD/GPU đã khai báo, lý do gợi ý, cảnh báo dữ liệu thiếu và liên kết chi tiết. Màn hình nhỏ xếp bộ lọc trên kết quả; có giao diện tối.

Thêm giỏ tái sử dụng `ProductCard`, `getProduct`, `requireAccount` và `StoreContext.add`: khách chưa đăng nhập được yêu cầu đăng nhập. Khách đã đăng nhập thêm đúng SKU được gợi ý sau khi kiểm tra lại phiên bản/tồn kho; API giỏ kiểm tra lại giá, tồn và phiên bản giỏ. Không tự ghép linh kiện hay tạo sản phẩm mới.

## Quy tắc phiên bản đầu

| Nhu cầu             | CPU tối thiểu | RAM   | SSD      | VRAM GPU rời   |
| ------------------- | ------------- | ----- | -------- | -------------- |
| Học tập – văn phòng | 2 nhân        | 8 GB  | 128 GB   | Không bắt buộc |
| Lập trình           | 4 nhân        | 16 GB | 256 GB   | Không bắt buộc |
| Chơi game           | 6 nhân        | 16 GB | 512 GB   | 6 GB           |
| Thiết kế đồ họa     | 6 nhân        | 16 GB | 512 GB   | 4 GB           |
| Dựng video          | 8 nhân        | 32 GB | 1.000 GB | 8 GB           |

Đây là **ngưỡng lọc tham khảo của website**, không phải benchmark hay chứng nhận chạy được một game/phần mềm cụ thể. Không xếp hạng sức mạnh CPU/GPU theo tên model và không cam kết FPS, độ phân giải hay tốc độ render. Có thể sửa ngưỡng tại `src/backend/services/pc-advisor-rules.js`; giao diện lấy ngưỡng từ API.

- Chỉ xét SKU trong danh mục PC Gaming/Workstation/PC văn phòng và danh mục con đang hiển thị. Tận dụng `visibleCategories`, `saleSkuInclude`, `isSaleable`, `skuAvailability`; loại sản phẩm nháp/ẩn, thương hiệu tắt, SKU tắt, không đủ tồn, bundle không hợp lệ. Không tạo dữ liệu mẫu để làm đầy kết quả.
- Lọc giá từng SKU, không lấy giá thấp nhất của sản phẩm để gán cho phiên bản khác. Mỗi sản phẩm chỉ giữ phiên bản đạt tiêu chí rẻ nhất. Sắp xếp giá tăng dần, phá hòa bằng ID; phân trang 9 sản phẩm.
- Đọc thông số SKU đang được bật từ mã/nhãn CPU, RAM, ổ cứng, GPU. Giá trị phải có số nhân hoặc đơn vị GB/TB rõ ràng. Chấp nhận ổ SSD được khai báo rõ ở dòng đặc điểm; không đọc tên sản phẩm để lấp dữ liệu thiếu. Một TB quy đổi 1.000 GB; không cộng hoặc đoán dung lượng từ nhiều giá trị mơ hồ.
- GPU cho các nhu cầu đồ họa cần dòng GPU riêng, VRAM rõ ràng và tên họ GPU rời rõ ràng; loại mô tả tích hợp/shared. CPU, RAM hoặc SSD/GPU thiếu hoặc không rõ thì không khẳng định đạt tiêu chí. Dữ liệu có điều kiện đã biết dưới ngưỡng bị loại dù còn thiếu trường khác.
- Mức tối thiểu >= 0; mức tối đa > 0; cả hai là số nguyên <= 1 tỷ VNĐ và tối thiểu <= tối đa. Không chấp nhận âm, số thập phân tiền, NaN, Infinity, chuỗi rỗng hoặc nhu cầu ngoài danh sách. Backend tự kiểm tra độc lập với frontend.

## API công khai

`GET /api/v1/pc-advisor?purpose=programming&minPrice=15000000&maxPrice=25000000&page=1`

`purpose`: `office`, `programming`, `gaming`, `design`, `video`. Không cần cookie/đăng nhập. Không mở quyền truy cập giỏ hay công cụ build PC hiện có cho khách.

Kết quả `data` gồm `items`, `criteria`, `meta` và `disclaimer`. Mỗi item gồm `skuId`, `slug`, tên, ảnh, giá, `facts`, `reasons`, `warnings`. `meta.insufficientDataCount` đếm sản phẩm trong ngân sách còn hàng, chưa có phiên bản nào đạt và còn thiếu thông số có thể đánh giá; không tiết lộ sản phẩm chưa công bố. Không có kết quả sẽ mời đổi nhu cầu/ngân sách; thiếu dữ liệu có thông báo riêng. Trang vượt phạm vi có nút về trang đầu. Lỗi API có nút thử lại.

## Các file triển khai

- Backend: `routes/pc-advisor.js`, `validators/pc-advisor.js`, `services/pc-advisor-service.js`, `services/pc-advisor-rules.js`; đăng ký trong `routes/index.js`.
- Frontend: `pages/PcAdvisorPage.jsx`, `config/pc-advisor.js`, `services/pc-advisor.js`, `styles/pc-advisor.css`; thêm route và CSS ở `App.jsx`, `main.jsx`.
- Tái sử dụng/mở rộng `components/products/ProductCard.jsx`; thêm lối vào ở `components/layout/Header.jsx`, `Footer.jsx`, `pages/HomePage.jsx`; thêm tiêu đề trang ở `components/common/RouteMetadata.jsx`.
- Kiểm thử: `src/backend/tests/pc-advisor.test.js`, `tests/frontend/pc-advisor.spec.js`, `playwright.config.js`. Tài liệu: file này và `README.md`.

## Kiểm tra

`node --test src/backend/tests/pc-advisor.test.js` kiểm tra 5 bộ quy tắc, thiếu thông số, thông số mơ hồ/HDD, ngân sách sai, lọc sản phẩm/SKU/thương hiệu/danh mục/bundle/tồn kho, chọn giá từng SKU và quyền truy cập công khai.

`tests/frontend/pc-advisor.spec.js` kiểm tra kết quả + lý do, nút chi tiết, guest được xem và phải đăng nhập khi thêm giỏ, ngân sách sai không gửi request, không có kết quả, thiếu thông số, thêm đúng SKU trong sản phẩm nhiều phiên bản và SKU đã ngừng bán. Chạy trên desktop/mobile, cùng regression `cart-card.spec.js` để kiểm tra luồng thêm giỏ cũ.

Kiểm tra local với dữ liệu thực tế tại thời điểm triển khai: Lập trình 15–25 triệu có 7 kết quả và 3 sản phẩm thiếu dữ liệu; Chơi game cùng ngân sách có 0 kết quả và 10 sản phẩm thiếu dữ liệu GPU, không tự suy đoán từ tên. Có kiểm tra bố cục 320/390/768/1440 px và sáng/tối. Dữ liệu có thể thay đổi sau khi sửa catalog.
