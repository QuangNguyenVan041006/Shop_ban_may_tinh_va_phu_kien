# Tư vấn nâng cấp RAM và SSD

## Sử dụng

Mở `http://localhost:5173/#/upgrade-advice` hoặc bấm **Nâng cấp RAM / SSD** dưới ô tìm kiếm, liên kết đầu trang Build PC hay footer. Có thể dùng khi chưa đăng nhập. Chọn RAM/SSD, mainboard đang dùng từ catalog, khai báo các thông tin biết được và bấm **Xem gợi ý nâng cấp**. Mọi thông tin máy đều có thể bỏ trống/Không biết. Giá có thể bỏ trống cả hai đầu hoặc nhập số VNĐ có phân tách hàng nghìn.

Hướng dẫn trong trang giải thích cách tìm tên mainboard bằng `msinfo32`. Mainboard dùng làm tham chiếu máy hiện tại nên vẫn chọn được khi cửa hàng đang hết hàng, miễn còn được công bố và phân loại đúng. Tái sử dụng bộ chọn mainboard có tìm kiếm/phân trang của Build PC.

## Quy tắc

Tái sử dụng catalog (`visibleCategories`, `saleSkuInclude`, `isSaleable`, `skuAvailability`) và `validateCompatibility`. Chỉ lấy SKU stocked đang bật thuộc danh mục RAM hoặc ổ lưu trữ đang hiển thị, sản phẩm đang công bố, thương hiệu hoạt động và giá trong bộ lọc. SKU hết hàng được đánh dấu và khóa thêm giỏ, không bị gắn nhãn còn hàng. Không lấy sản phẩm ẩn/ngừng bán; HDD đã được xác minh bị loại khỏi kết quả SSD.

Thông số kỹ thuật chỉ lấy từ `Sku.compatibility` do cửa hàng khai báo/xác minh. Không suy đoán DDR, số thanh, dung lượng, loại ổ hoặc giao tiếp từ tên sản phẩm, ảnh hay mô tả quảng cáo. Mỗi kết quả là một SKU cụ thể với giá và ảnh SKU hoặc ảnh chung sản phẩm. Ưu tiên còn hàng, rồi phù hợp/cần kiểm tra/không tương thích, sau đó giá tăng dần; phân trang 9 SKU.

### RAM: lắp thêm, giữ RAM cũ

- Chuẩn DDR RAM mới phải khớp mainboard (tái dùng `ram_standard`). RAM mới phải là DIMM cho phạm vi desktop hiện có (`ram_form`).
- Khi có RAM cũ, chuẩn DDR do khách khai báo phải khớp RAM mới và hồ sơ mainboard. Mâu thuẫn được báo để khách kiểm tra lại thông tin.
- `Số khe đang dùng + số thanh của bộ RAM mới <= số khe RAM tối đa của mainboard`.
- `RAM hiện tại (GB) + tổng dung lượng cả bộ RAM mới <= RAM tối đa của mainboard`.
- Không giả định một SKU luôn có một thanh: số thanh lấy từ `modules`, tổng GB của cả kit lấy từ `capacityGB`.
- Nếu khách khai báo 0 GB và 0 khe, coi là chưa có RAM cũ; không yêu cầu DDR của RAM cũ. Khai báo có RAM nhưng 0 khe hoặc ngược lại bị từ chối, có thể để trống nếu chưa biết.

### SSD: lắp thêm, không tự tháo ổ cũ

- Hồ sơ loại ổ phải xác nhận `deviceType: "SSD"`. Loại chưa khai báo luôn còn thiếu dữ liệu.
- Mainboard phải có `storageInterfaces` hỗ trợ `interface` của SSD, tái dùng `storage_board`.
- Giao tiếp SSD phải khớp khe/cổng khách chọn. Phân biệt `SATA`, `M.2_NVME`, `M.2_SATA`; không xem M.2 SATA và NVMe là một.
- Khách phải xác nhận còn khe/cổng trống thuộc đúng loại đã chọn. Không còn trống là xung đột cho phương án lắp thêm; không biết là cần kiểm tra.

### Ba trạng thái

- **Phù hợp theo thông tin đã cung cấp**: đủ mọi trường cần cho các kiểm tra trên và đều đạt.
- **Không tương thích**: có ít nhất một xung đột đã biết, kể cả khi còn thiếu trường khác. Không cho thêm giỏ trực tiếp từ màn hình tư vấn.
- **Cần kiểm tra thêm**: chưa phát hiện xung đột nhưng thiếu ít nhất một dữ liệu cần thiết. Thẻ nêu thông tin thiếu, có phần mở rộng toàn bộ kiểm tra và liên kết hỗ trợ cửa hàng.

Nếu không có SKU trong giá đã chọn, mời nới khoảng giá/liên hệ hỗ trợ. Nếu tất cả ứng viên xung đột, báo chưa có sản phẩm phù hợp và hiển thị lý do. Nếu tất cả chưa đủ dữ liệu, báo rõ không có kết quả nào đã được xác nhận, không giả vờ có kết quả phù hợp.

## Giới hạn

Phiên bản này dành cho **lắp thêm RAM/SSD cho PC desktop**, không tự đề nghị tháo linh kiện cũ, không tư vấn laptop/SODIMM, clone dữ liệu hay cấu hình đầy đủ. Kết luận phù hợp chỉ trong các điều kiện đã xét, không phải chứng nhận lắp đặt/hiệu năng tuyệt đối. Chưa kiểm tra CPU/BIOS/QVL, xung/điện áp/độ ổn định khi trộn RAM; chiều dài/key M.2, chia sẻ làn/cổng, cáp/nguồn SATA và chỗ lắp phải kiểm tra thực tế. Các giới hạn có trong từng thẻ.

Catalog local hiện có 6 SKU RAM (1 hết hàng) và 5 SKU ổ lưu trữ đang công bố. Phần lớn mới có `compatibility.type`, nên kết quả thật đang hiển thị **Cần kiểm tra thêm**. Không thay đổi dữ liệu để làm giả trường hợp phù hợp. Cửa hàng cần xác minh và bổ sung hồ sơ bằng API quản trị hiện có `PUT /api/v1/admin/skus/:id/compatibility` (có quyền, version và lý do cập nhật).

Hồ sơ mainboard dùng `memoryType`, `maxRamModules`, `maxRamGB`, `storageInterfaces`; RAM dùng `memoryType`, `formFactor`, `modules`, `capacityGB`; storage bổ sung trường tùy chọn `deviceType` (SSD/HDD), `capacityGB`, giữ `interface` hiện có. Đây là trường JSON đã có, không cần migration hay reset database.

Giỏ hàng vẫn dùng `ProductCard`, `getProduct`, `requireAccount`, `StoreContext.add`. Chọn đúng SKU đã đánh giá, đọc lại tồn trước khi thêm; khách chưa đăng nhập được yêu cầu đăng nhập. Không nới quyền ghi giỏ hoặc truy cập tài khoản.

## API

`GET /api/v1/upgrade-advice?kind=ram&boardSkuId=UUID&currentMemoryType=DDR4&currentRamGB=16&usedSlots=2&minPrice=0&maxPrice=3000000&page=1`

SSD: `kind=ssd`, `storageInterface=SATA|M2_NVME|M2_SATA`, `freePort=yes|no`. Các thông tin chưa biết bỏ khỏi query. Giá mặc định 0–1 tỷ, số tiền nguyên không âm và tối thiểu <= tối đa. Mọi input được kiểm tra độc lập ở backend. Kết quả có mainboard tham chiếu, items, kiểm tra/lý do/thông tin thiếu, giới hạn và số lượng từng trạng thái.

## File thay đổi và kiểm thử

- Backend mới: `services/upgrade-compatibility.js`, `services/upgrade-advice-service.js`, `validators/upgrade-advice.js`, `routes/upgrade-advice.js`, `tests/upgrade-advice.test.js`. Sửa `routes/index.js`, `validators/experience.js`.
- Chung: `src/shared/upgrade-advice.js`.
- Frontend mới: `pages/UpgradeAdvicePage.jsx`, `config/upgrade-advice.js`, `services/upgrade-advice.js`, `styles/upgrade-advice.css`. Sửa `App.jsx`, `main.jsx`, `ProductCard.jsx`, `BuildPartSlot.jsx`, `BuildConfigurator.jsx`, Header, Footer và RouteMetadata.
- Test giao diện: `tests/frontend/upgrade-advice.spec.js`, đăng ký trong `playwright.config.js`. Tài liệu: file này và README.

Backend kiểm tra đủ/thiếu dữ liệu, sai DDR/SODIMM, giới hạn RAM và khe, thông tin mâu thuẫn, SATA/NVMe, hết cổng, HDD, lọc giá, công bố/thương hiệu/SKU, hết hàng, tham chiếu mainboard hết hàng và API public.

Frontend desktop/mobile kiểm tra để trống, hướng dẫn tìm board, khách phải đăng nhập khi thêm giỏ, chọn board hết hàng làm tham chiếu, ba trạng thái, khóa thêm khi xung đột/hết hàng, bộ lọc rỗng/không hợp lệ, kết quả SSD và thêm đúng SKU qua giỏ hiện có. Kiểm tra thực tế ở 320/390/768/1440 px, sáng/tối. Regression bao gồm giỏ cũ, gợi ý PC và bộ chọn Build PC.

```sh
node --test src/backend/tests/upgrade-advice.test.js
npm run test:frontend -- upgrade-advice.spec.js
```
