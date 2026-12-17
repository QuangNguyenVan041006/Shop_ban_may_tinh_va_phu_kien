# Phase 1 — Nền tảng frontend đã hoàn thành

Trạng thái: hoàn thành phạm vi frontend của Phase 1. Build production và 20 kiểm thử Playwright đã qua. Các API được kiểm thử bằng response mô phỏng trong trình duyệt; chưa có backend/database hoạt động thực tế.

## 1. Checklist hoàn thành

- [x] Rà soát header, menu, banner, deal, danh mục nhanh, footer và liên kết trên desktop/mobile.
- [x] Chuẩn hóa font, màu, khoảng cách, breakpoint; thay CSS cũ chồng chéo bằng ba stylesheet có trách nhiệm rõ.
- [x] Component chung: Button/ButtonLink, FormField, SelectField, Modal, Alert, PageState, Pagination, QuantityControl, ProductImage.
- [x] Có loading, empty, error/retry, lỗi trường nhập liệu, trang 404 và sản phẩm không tồn tại.
- [x] Modal có tên truy cập, focus ban đầu, trap Tab, Escape, khóa cuộn và phục hồi focus.
- [x] Tab thông tin sản phẩm hỗ trợ phím mũi tên/Home/End; menu hỗ trợ bàn phím, Escape và đóng khi nhấp ngoài.
- [x] Catalog giữ từ khóa, danh mục, thương hiệu, khoảng giá, sort, page trong URL; đổi bộ lọc reset trang.
- [x] Chi tiết chọn SKU thay đổi đúng giá, bảo hành, thông số và số lượng tối đa; thêm SKU đã chọn vào giỏ.
- [x] Giỏ/checkout có giao diện API và đủ trạng thái; không giả tạo đơn thành công hoặc xóa giỏ khi lỗi.
- [x] Màn hình tài khoản, hồ sơ, danh sách/chi tiết đơn và tra cứu đơn khách sẵn sàng tích hợp API.
- [x] HTTP client tập trung, CSRF, credentials, timeout, AbortSignal, chuẩn hóa lỗi/requestId; không fallback mock khi API lỗi.
- [x] Cấu hình cửa hàng Hà Nội tách khỏi liên hệ tham khảo TTGShop; ảnh lỗi có dự phòng.
- [x] Giỏ preview có phiên bản, lọc dữ liệu sai; quy tắc chuyển ID tham khảo sang SKU thật được ghi rõ.
- [x] Hợp đồng dữ liệu frontend bàn giao tại [FRONTEND_CONTRACT.md](FRONTEND_CONTRACT.md).

## 2. Các màn hình và hành vi

| Route | Nội dung | Trạng thái khi API chưa sẵn sàng |
| --- | --- | --- |
| `/` | Giao diện clone trong dev; sản phẩm mới qua API ở production | Loading/lỗi/retry/empty |
| `/catalog` | Lọc, sort, phân trang theo URL | Loading/lỗi/retry/empty |
| `/product/:id` | Chi tiết theo slug, chọn SKU, thông số, thêm giỏ | Loading/lỗi/retry/404 |
| `/cart` | Danh sách, số lượng, xóa, tạm tính | Loading/lỗi/retry/empty |
| `/checkout` | Thông tin người nhận, báo giá, xác nhận COD | Giữ giỏ khi lỗi; chỉ xác nhận có mã đơn từ server |
| `/account` | Đăng nhập yêu cầu khi chưa có phiên; hồ sơ, đăng xuất | 401 riêng, lỗi/retry |
| `/orders` | Danh sách đơn của tài khoản | 401 riêng, loading/lỗi/retry/empty |
| `/orders/:id` | Chi tiết đơn đã được server kiểm tra quyền | Loading/lỗi/retry |
| `/track-order` | Yêu cầu và nhập mã xác minh đơn khách | Thông báo rõ; không tạo quyền truy cập giả |
| `/build` | Lựa chọn linh kiện trong dev, nhãn chưa xác minh tương thích | Production chờ module build PC ở Phase 9 |
| `/info/:type` | Showroom, hỗ trợ, tin, chính sách theo cấu hình | Thông tin chưa chốt được ghi rõ, không tự bịa chính sách |
| Route không tồn tại | Trang 404 | Có đường dẫn về trang chủ |

## 3. Chế độ dữ liệu và cấu hình

Copy `.env.example` thành `.env.local` khi cần thay cấu hình local.

| Môi trường | Hành vi |
| --- | --- |
| `npm run dev` mặc định | Dữ liệu tham khảo để phát triển UI, có banner thông báo; tài khoản/đặt hàng không giả báo thành công |
| Dev với `VITE_DATA_SOURCE=api` | Trang sản phẩm, giỏ, tài khoản và đơn dùng API; không fallback sang fixture |
| `npm run build` + `npm run preview` | Luôn dùng API, kể cả DATA_SOURCE ghi mock; backend chưa có thì hiện lỗi phù hợp |

`VITE_API_BASE_URL` mặc định `/api/v1`. Khi khác origin, backend cần cấu hình origin/credentials hoặc proxy dev ở Phase 2. Biến VITE được đóng gói công khai, không chứa secret.

Ảnh/banner/menu clone chỉ phục vụ đối chiếu trong dev. Module banner/deal/nội dung từ database và dữ liệu kinh doanh thật triển khai ở các phase backend tương ứng.

## 4. Kiểm thử và rà soát giao diện

```sh
npm run test:frontend
```

Lệnh build production, khởi động hai server ở 5175/4175 rồi chạy Playwright. Windows dùng Edge đã cài; hệ điều hành khác cần `npx playwright install chromium` trước khi chạy. Kết quả gần nhất: **20 passed**.

Phạm vi kiểm tra:

- Desktop 1440px và mobile 390px: toàn bộ 13 route chính, không lỗi runtime/tràn ngang, chụp ảnh trang chủ, chi tiết, checkout để rà soát.
- Kiểm tra bổ sung 320px, 768px và 1920px cho home/catalog/chi tiết/build.
- URL filter/page khi tải lại, kết quả rỗng, modal/focus/Escape, menu bàn phím, build thêm linh kiện, sửa/xóa số lượng.
- 404, sản phẩm thiếu, dữ liệu giỏ hỏng, checkout giữ giỏ khi chưa có backend.
- Production không fallback; lỗi API và retry; CSRF/lỗi đăng nhập.
- Chọn đúng SKU → thêm giỏ → báo giá → thử lại tạo đơn với cùng Idempotency-Key.
- Cập nhật hồ sơ, đơn hàng, logout, giỏ API lỗi và tra cứu đơn bằng challenge xác minh.

Các lỗi đã sửa qua kiểm thử: giá sản phẩm tràn ở 320px, class outline trùng utility Tailwind, select build PC bị hẹp và phần cập nhật phiên sau đăng nhập.

## 5. Tổ chức CSS

- `styles/base.css`: token theme, reset/bố cục chung, form, button, modal, thông báo, trạng thái và bảng.
- `styles/storefront.css`: header/menu, home, sản phẩm, catalog, giỏ, checkout, tài khoản và đơn.
- `styles/responsive.css`: duy nhất các điều chỉnh theo breakpoint 1620/1150/800/640.

Giữ thứ tự import trong main: Tailwind → base → storefront → responsive. Không thêm một lớp CSS clone ghi đè toàn bộ base như trước.

## 6. Chuyển sang backend

Phase 1 đã hoàn thành giao diện và các luồng gọi API. Việc thực thi quyền, tính tiền, giữ tồn, lưu đơn, session, OTP, gửi email và dữ liệu sản xuất thuộc backend trong các phase sau; test frontend không chứng minh các nghiệp vụ này đã chạy thật.

- Phase 2: dựng server/database/migration/config và nền API.
- Phase 3: nhập dữ liệu/SKU/slug thật, kiểm chứng adapter với response thật, trang chủ và media thực tế.
- Phase 4: thực thi xác thực, session, quyền, địa chỉ và quy trình tài khoản đầy đủ trên server.
- Phase 5: thực thi giỏ, báo giá, phí, idempotency, đơn và tồn kho trong transaction.
- Phase 7–9: provider giao hàng/thanh toán, nội dung quản trị và tương thích build PC.

Không còn công việc frontend nền của Phase 1 bị để lại. Trước production vẫn cần thương hiệu, biểu phí và chính sách thật theo Phase 0.

## 7. Giỏ dữ liệu cũ

Key `pcshop:preview-cart:v1` chỉ dành cho preview; `ttg-cart` cũ không tự nhập hoặc bị xóa. Chỉ migrate khi có sourceId → SKU thật, và không tự coi giá/tồn từ fixture là dữ liệu bán hàng.

## Cập nhật sau Phase 2

Nền server/database đã được triển khai; xem [nghiệm thu Phase 2](../phase-2/README.md). Các mô tả chưa có backend ở trên phản ánh trạng thái khi hoàn thành phase này; API bán hàng/xác thực nghiệp vụ vẫn theo các phase tiếp theo.

## Cập nhật sau Phase 3

Catalog và storefront đã dùng database qua API; frontend mặc định dùng API, chỉ dùng fixture khi bật mock rõ ràng trong dev. Xem [Phase 3](../phase-3/README.md) cho endpoint hiện tại, seed mẫu, OpenAPI tổng hợp và kiểm thử API thật. Các con số/trạng thái ở trên là nghiệm thu của phase này tại thời điểm hoàn thành.
