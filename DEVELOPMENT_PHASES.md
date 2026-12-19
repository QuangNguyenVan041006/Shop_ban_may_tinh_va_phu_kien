# Lộ trình hoàn thiện website bán PC và phụ kiện

> Tài liệu lập kế hoạch cho dự án hiện tại. Các checkbox dưới đây là công việc cần triển khai hoặc xác nhận lại; không phải tính năng đã hoàn thành.

## 1. Hiện trạng và mục tiêu

### Hiện trạng ban đầu khi lập kế hoạch

- Frontend dùng React, Vite, Tailwind CSS, React Router và Lucide.
- Mã giao diện đã chia vào `src/frontend/`, gồm component, page, context, utils và styles.
- Có giao diện trang chủ, danh mục, tìm kiếm/lọc, chi tiết sản phẩm, giỏ hàng, checkout mô phỏng, build PC và hộp thoại tài khoản.
- Sản phẩm hiện lấy từ `data.js` và `reference.json`; ảnh lưu trong `public/assets/`.
- Giỏ hàng lưu ở localStorage; trạng thái còn hàng và bảo hành chưa được xác minh qua hệ thống quản lý kho.
- `src/backend/` hiện chỉ có README, chưa có server, database, xác thực hoặc xử lý đơn hàng thật.

### Mục tiêu

Hoàn thiện website theo một luồng thực tế: quản trị viên nhập sản phẩm → khách tìm/chọn hàng → server xác nhận giá và tồn kho → tạo đơn → quản trị xử lý đơn → khách theo dõi trạng thái.

### Phạm vi website kinh doanh thực tế

Các phase chia nhỏ công việc để triển khai và kiểm tra; không phải các gói cắt giảm chức năng để phát hành sớm. Website chỉ ra mắt khi các luồng bán hàng, thanh toán, giao nhận, quản trị và hỗ trợ khách hàng trong phạm vi đã chốt được nghiệm thu.

- Danh mục, sản phẩm, SKU/biến thể, thông số, giá, ảnh, tồn kho và cấu hình PC từ database.
- Tài khoản, mua không cần tài khoản, địa chỉ, lịch sử đơn và tra cứu đơn có xác minh.
- Giỏ hàng, mã giảm giá, phí giao hàng, COD và thanh toán trực tuyến; đối soát và hoàn tiền.
- Giao nhận, theo dõi vận đơn, hủy, giao thất bại, đổi trả và bảo hành.
- Quản trị sản phẩm, nội dung, giá/khuyến mãi, kho, đơn hàng, khách hàng, nhân viên và báo cáo.
- Build PC có kiểm tra tương thích, so sánh, yêu thích, đánh giá và thông báo giao dịch.
- Bảo mật, hiệu năng, khả năng truy cập, SEO, sao lưu, giám sát và quy trình xử lý sự cố.

Mô tả ban đầu ở trên được giữ làm mốc so sánh. Trạng thái triển khai mới nhất nằm trong từng phase và README; chức năng chưa triển khai hoặc chưa nghiệm thu dịch vụ thật không được xem là đã sẵn sàng.

## 2. Bảng các phase

| Phase | Nội dung                                   | Phụ thuộc         | Mốc đầu ra                                                |
| ----- | ------------------------------------------ | ----------------- | --------------------------------------------------------- |
| 0     | Chốt nghiệp vụ và kiến trúc                | Không             | Phạm vi, mô hình dữ liệu và hợp đồng API                  |
| 1     | Hoàn thiện nền tảng frontend               | 0                 | Giao diện và trạng thái chuẩn cho các trang               |
| 2     | Dựng backend và database                   | 0                 | Server, migration, seed và xử lý lỗi                      |
| 3     | API danh mục/sản phẩm, kết nối frontend    | 1, 2              | Khách xem và tìm sản phẩm từ database                     |
| 4     | Tài khoản và phân quyền                    | 2                 | Đăng nhập thật và kiểm soát truy cập                      |
| 5     | Giỏ hàng, checkout, đơn hàng COD           | 3, 4              | Đặt và theo dõi đơn hàng thật                             |
| 6     | Trang quản trị và quản lý kho              | 3, 4, 5           | Quản trị vận hành được luồng bán hàng                     |
| 7     | Vận chuyển, đổi trả và bảo hành            | 3–6               | Luồng giao nhận và hậu mãi có quản trị                    |
| 8     | Thanh toán trực tuyến và khuyến mãi        | 3–6; phối hợp 7   | Đối soát, hoàn tiền và ưu đãi                             |
| 9     | Build PC, nội dung và trải nghiệm mua hàng | 3–6; phối hợp 7–8 | Các tính năng kinh doanh đã chốt hoạt động đầy đủ         |
| 10    | Nghiệm thu, triển khai và vận hành         | 1–9               | Website production được nghiệm thu, có giám sát và hỗ trợ |

Phase 1 và 2 có thể triển khai song song sau khi chốt hợp đồng API. Kiểm thử thực hiện trong từng phase; phase 10 là vòng nghiệm thu tổng thể trước khi ra mắt. Có thể dựng staging từ phase 2 để kiểm tra tích hợp liên tục.

## 3. Phase 0 — Chốt nghiệp vụ và kiến trúc

### Công việc

- [x] Xác định nhóm khách hàng, người quản trị và các luồng mua hàng chính.
- [x] Thiết kế cả mua không cần tài khoản và mua bằng tài khoản; tra cứu đơn khách bằng phương thức xác minh phù hợp, không chỉ dựa vào mã đơn công khai.
- [ ] Chốt đơn vị tiền tệ VND, quy tắc làm tròn, phí giao hàng, khu vực giao và chính sách hủy/đổi trả.
- [x] Mô hình hóa sản phẩm bán lẻ, biến thể/SKU và bộ PC; chốt bộ PC quản lý tồn riêng hay xuất tồn từng linh kiện để tránh tính trùng.
- [x] Chốt backend framework, database, cách xác thực và nơi lưu ảnh.
- [x] Viết hợp đồng API: URL, request/response, phân trang, lỗi, quyền truy cập và kiểu dữ liệu.
- [x] Vẽ sơ đồ quan hệ dữ liệu và quy trình trạng thái đơn hàng.
- [x] Kiểm kê dữ liệu clone: phân biệt ảnh/nội dung tham khảo với nội dung sẽ dùng cho cửa hàng chính thức.

### Kết quả thiết kế và công nghệ đã chọn

Giữ React/Vite. Chủ dự án đã chọn Node.js + Express, PostgreSQL và Prisma; cửa hàng ở Hà Nội. Thiết kế dùng session cookie, ảnh qua storage adapter và bộ PC xuất tồn linh kiện. Phiên bản dependency được kiểm tra/khóa khi triển khai phase 2.

Xem [bộ tài liệu Phase 0](docs/phase-0/README.md) gồm nghiệp vụ, kiến trúc, ERD, API cốt lõi, kiểm kê tài nguyên và các thông tin vận hành còn cần chốt.

### Tiêu chí hoàn thành

Có phạm vi kinh doanh thực tế được thống nhất, sơ đồ dữ liệu, luồng đơn hàng và đặc tả API đủ để frontend/backend triển khai thống nhất.

**Trạng thái:** đã lập thiết kế nền tảng; phí giao, chính sách kinh doanh và thông tin thương hiệu chưa được chủ dự án cung cấp đầy đủ. Checkbox hợp đồng API đánh dấu phần cốt lõi đã đặc tả; payload tích hợp nhà cung cấp được hoàn thiện tại phase tương ứng. Chưa triển khai backend/database.

## 4. Phase 1 — Hoàn thiện nền tảng frontend

### Công việc frontend

- [x] Kiểm tra header, menu, banner, deal, danh mục nhanh, footer và các liên kết trên desktop/mobile.
- [x] Chuẩn hóa khoảng cách, màu sắc, font và breakpoint; hợp nhất các quy tắc CSS trùng khi đã có ảnh đối chiếu.
- [x] Chuẩn hóa component: button, input, select, modal, thông báo, phân trang và trạng thái tải.
- [x] Bổ sung trạng thái loading, rỗng, lỗi, retry và không tìm thấy trang/sản phẩm.
- [x] Đảm bảo modal đóng bằng Escape, có quản lý focus và các form có nhãn/trợ giúp lỗi.
- [x] Hoàn thiện catalog, chi tiết, giỏ hàng, checkout, tài khoản và trang thông tin theo luồng đã chốt.
- [x] Tạo `services/` hoặc `api/` để gom HTTP client; tránh gọi API rải rác trong component.
- [x] Thiết kế chuyển dữ liệu mock sang API theo cấu hình phát triển, không để dữ liệu giả tự động che lỗi API production.
- [x] Xác định cách xử lý giỏ hàng cũ chứa ID mock khi chuyển sang sản phẩm database.

### Phối hợp backend

- [x] Thống nhất dữ liệu hiển thị: SKU, slug, giá, ảnh, trạng thái kho, thông số, bảo hành và tổng số kết quả.

### Tiêu chí hoàn thành

Các màn hình chính dùng được ở màn hình điện thoại và desktop, không tràn ngang; có đầy đủ trạng thái khi chờ API hoặc API lỗi. Dữ liệu mock còn dùng trong phát triển được đánh dấu rõ.

**Trạng thái: hoàn thành Phase 1 (frontend).** Đã chuẩn hóa UI/CSS/component, rà soát toàn bộ trang, bổ sung SKU, giỏ/checkout/tài khoản/đơn/tra cứu và hợp đồng dữ liệu cho backend. Build và **20 kiểm thử** đã qua; gồm 320/390/768/1440/1920px. Các API dùng response mô phỏng trong test; server/database và nghiệp vụ thật triển khai ở Phase 2 trở đi. Xem [nghiệm thu Phase 1](docs/phase-1/README.md) và [hợp đồng frontend](docs/phase-1/FRONTEND_CONTRACT.md).

## 5. Phase 2 — Dựng backend và database

### Công việc backend

- [x] Khởi tạo server trong `src/backend/`, cấu hình môi trường và lệnh chạy riêng.
- [x] Chia routes, controllers, services, middlewares, validators và lớp truy cập database theo nhu cầu.
- [x] Tạo migration, seed dữ liệu phát triển, tài khoản admin khởi tạo qua quy trình riêng.
- [x] Kiểm tra biến môi trường khi server khởi động; tạo `.env.example` không chứa secret thật.
- [x] Chuẩn hóa kiểm tra đầu vào, lỗi tập trung, phân trang và giới hạn kích thước request.
- [x] Tạo health check, log request có request ID; không ghi mật khẩu hoặc token vào log.
- [x] Cấu hình CORS cho frontend, kết nối database và tắt server an toàn.
- [x] Tạo script phát triển frontend/backend; giữ `npm run dev` hiện tại hoạt động hoặc ghi rõ thay đổi.

### Các thực thể tối thiểu

| Thực thể                           | Nội dung chính                                                |
| ---------------------------------- | ------------------------------------------------------------- |
| User, Session                      | Tài khoản, mật khẩu băm, quyền, phiên đăng nhập và trạng thái |
| Address                            | Địa chỉ giao hàng thuộc một người dùng                        |
| Category, Brand                    | Danh mục, thương hiệu, slug                                   |
| Product/SKU                        | Tên, slug, SKU, giá, trạng thái bán, tồn kho                  |
| ProductImage, ProductSpecification | Ảnh và thông số theo nhóm sản phẩm                            |
| Cart, CartItem                     | Giỏ của tài khoản và số lượng từng SKU                        |
| Order, OrderItem                   | Đơn, sản phẩm và giá được chụp lại tại thời điểm đặt          |
| OrderStatusHistory                 | Người thực hiện và thời điểm thay đổi trạng thái              |
| StockMovement                      | Lịch sử nhập, giữ, xuất, hoàn tồn kho                         |

Tiền VND lưu theo số nguyên, không dùng số thực để tính tiền. Tạo unique constraint cho email, SKU, slug theo phạm vi đã chốt; thêm foreign key và index cho các truy vấn chính.

### Tiêu chí hoàn thành

Có thể tạo database mới bằng migration và seed, chạy server bằng hướng dẫn trong README, gọi health check và nhận lỗi API theo một định dạng thống nhất.

**Trạng thái: hoàn thành Phase 2.** Server Express và PostgreSQL thật đã chạy, migration/seed lặp lại an toàn; có config, log/lỗi, health/readiness, nền session/CSRF/quyền, rate limit, OpenAPI và proxy Vite. 8 unit backend + 12 integration PostgreSQL + 20 frontend test đã qua. Xem [nghiệm thu Phase 2](docs/phase-2/README.md), gồm giới hạn và các cảnh báo dependency còn cần xử lý trước production.

## 6. Phase 3 — Danh mục, sản phẩm và kết nối API

### Backend

- [x] API đọc danh mục/thương hiệu và chi tiết sản phẩm.
- [x] API danh sách có tìm kiếm, lọc danh mục/thương hiệu/khoảng giá, sắp xếp và phân trang.
- [x] Kiểm tra sort field theo danh sách cho phép; giới hạn page size.
- [x] Trả thông số, ảnh, trạng thái kho và tổng số kết quả chính xác.
- [x] Nhập dữ liệu seed đã kiểm tra; không xem dữ liệu tham khảo là tồn kho thực tế.
- [x] Thiết kế dữ liệu banner, deal và lịch hiển thị để quản trị viên cập nhật qua trang quản trị.

### Frontend

- [x] Thay truy cập trực tiếp `data.js`/`reference.json` bằng services/API ở các trang mua hàng.
- [x] Đồng bộ từ khóa, bộ lọc, sort, page với URL; reset page khi điều kiện lọc thay đổi.
- [x] Bỏ nhãn “Còn hàng” cố định; hiển thị trạng thái từ API và xử lý hết hàng.
- [x] Hủy/bỏ qua response cũ khi tìm kiếm nhanh để tránh kết quả sai thứ tự.
- [x] Hiển thị chi tiết đầy đủ, sản phẩm liên quan và ảnh dự phòng khi ảnh lỗi.

### Tiêu chí hoàn thành

Sửa sản phẩm trong database làm thay đổi dữ liệu hiển thị qua API. Tải lại URL tìm kiếm vẫn giữ bộ lọc. API lỗi phải có thông báo và retry, không âm thầm hiện dữ liệu mock.

**Trạng thái: hoàn thành Phase 3.** Catalog, taxonomy, related và storefront dùng PostgreSQL; frontend dùng API mặc định, mock chỉ bật rõ ràng trong dev. Có migration CMS/search, fixture local tồn 0, kiểm tra giá theo SKU và tồn bundle. Build, 12 unit + 22 integration PostgreSQL + 20 frontend regression + 8 E2E API thật đã qua (**62 test**). Xem [nghiệm thu Phase 3](docs/phase-3/README.md) và [OpenAPI](docs/phase-3/openapi.json).

## 7. Phase 4 — Tài khoản và phân quyền

Phần ứng dụng đã triển khai và kiểm thử; xem [nghiệm thu và giới hạn Phase 4](docs/phase-4/README.md). Email/SMS đang ở outbox mã hóa, cần cấu hình nhà cung cấp trước production. Kiểm tra sở hữu giỏ là helper dùng chung; transaction giỏ/checkout/COD và gộp giỏ thuộc Phase 5.

### Backend

- [x] Đăng ký, đăng nhập, đăng xuất, lấy hồ sơ và cập nhật thông tin.
- [x] Băm mật khẩu, kiểm tra email trùng và giới hạn thử đăng nhập.
- [x] Quản lý phiên: hết hạn, thu hồi khi đăng xuất và xử lý tài khoản bị khóa.
- [x] Chốt session hoặc token; nếu dùng cookie cần cấu hình HttpOnly/Secure/SameSite và bảo vệ CSRF phù hợp.
- [x] Phân quyền khách hàng/admin trên từng API; kiểm tra quyền sở hữu địa chỉ, giỏ và đơn hàng.
- [x] Thiết kế quên/đặt lại mật khẩu bằng token hết hạn, dùng một lần; thông báo không tiết lộ email có tồn tại.

### Frontend

- [x] Thay hộp thoại tài khoản mô phỏng bằng form gọi API thật.
- [x] Có trạng thái đang gửi, lỗi trường, lỗi đăng nhập, phiên hết hạn và đăng xuất.
- [x] Trang hồ sơ, địa chỉ; phục hồi trạng thái đăng nhập khi tải lại.
- [x] Checkout cho khách chưa đăng nhập; tra cứu đơn dùng xác minh phù hợp và tùy chọn liên kết đơn với tài khoản sau khi xác minh.
- [x] Chặn giao diện quản trị cho người không có quyền; server vẫn là nơi kiểm soát quyền quyết định.

### Tiêu chí hoàn thành

Khách đăng nhập được, tải lại không mất phiên hợp lệ và đăng xuất thu hồi được phiên. Khách không thể đọc/sửa đơn người khác hoặc gọi API admin bằng URL trực tiếp.

## 8. Phase 5 — Giỏ hàng, checkout và đơn hàng COD

Đã triển khai phần ứng dụng và kiểm thử; xem [tài liệu Phase 5](docs/phase-5/README.md). Phí giao/hạn mức/thời hạn COD là cấu hình bắt buộc do cửa hàng chốt; chưa nạp chính sách mẫu vào dev/production.

### Backend

- [x] API lấy giỏ, thêm, cập nhật số lượng, xóa mặt hàng và xóa giỏ.
- [x] Quy định cách hợp nhất giỏ local với giỏ tài khoản sau đăng nhập.
- [x] API báo giá/checkout tính lại giá, phí giao hàng và kiểm tra SKU còn bán.
- [x] Tạo đơn trong transaction; trừ hoặc giữ tồn kho bằng thao tác có điều kiện để tránh bán vượt kho khi nhiều khách cùng mua.
- [x] Lưu snapshot tên/SKU/giá vào OrderItem và địa chỉ vào Order để thay đổi sau này không làm sai đơn cũ.
- [x] Chống tạo đơn trùng khi khách bấm lại hoặc retry bằng idempotency key và ràng buộc database.
- [x] API lịch sử, chi tiết và hủy đơn theo quyền sở hữu/trạng thái cho phép; luồng khách chưa đăng nhập cần bằng chứng truy cập hợp lệ.
- [x] Khi hủy đơn, hoàn phần tồn đã giữ/trừ đúng một lần và ghi lịch sử.

### Frontend

- [x] Giỏ đồng bộ backend cho tài khoản; hiển thị khi sản phẩm bị xóa, hết hàng hoặc đổi giá.
- [x] Checkout kiểm tra người nhận, số điện thoại, địa chỉ, phí giao hàng và phương thức COD.
- [x] Khóa nút lúc gửi đơn; hiển thị lỗi có thể khôi phục và mã đơn sau thành công.
- [x] Chỉ xóa giỏ sau khi server xác nhận đơn đã tạo.
- [x] Trang lịch sử/chi tiết đơn và thao tác hủy hợp lệ.

### Trạng thái đơn dự kiến

`pending → confirmed → packing → shipping → completed`

Chỉ cho hủy từ các trạng thái được chính sách cho phép, ví dụ `pending` và `confirmed`; hàng đã gửi xử lý qua quy trình hoàn/đổi riêng. Trạng thái thanh toán được lưu riêng với trạng thái giao nhận.

### Tiêu chí hoàn thành

Hoàn thành được luồng đặt COD từ UI đến database. Sửa giá trong request không thay đổi tổng server tính. Hai khách đặt mặt hàng tồn 1 không thể tạo hai đơn cùng được cấp hàng; gửi lại cùng yêu cầu không tạo đơn thứ hai.

## 9. Phase 6 — Quản trị sản phẩm, kho và đơn hàng

Đã triển khai phần ứng dụng và kiểm thử; xem [Phase 6](docs/phase-6/README.md). Chứng từ thu/hoàn là ghi nhận thủ công sau đối chiếu, chưa gọi ngân hàng/đơn vị vận chuyển.

### Backend

- [x] API admin CRUD danh mục, thương hiệu, sản phẩm, thông số và ảnh.
- [x] Ẩn/ngừng bán sản phẩm đã có trong đơn thay vì xóa làm hỏng lịch sử.
- [x] Quản lý nhập/điều chỉnh kho kèm lý do và người thực hiện.
- [x] API danh sách/chi tiết đơn, lọc và chuyển trạng thái theo quy tắc.
- [x] Ghi audit log cho đổi giá, điều chỉnh kho, khóa tài khoản và thay đổi đơn.
- [x] Kiểm tra quyền admin ở middleware và service nhạy cảm.
- [x] Upload ảnh kiểm tra dung lượng, định dạng/nội dung, tên lưu an toàn và quyền truy cập.

### Frontend

- [x] Tạo layout `/admin` và điều hướng riêng.
- [x] Bảng sản phẩm với tìm kiếm, lọc, phân trang; form thêm/sửa, xem trước ảnh.
- [x] Quản lý danh mục, thương hiệu, thông số và tồn kho.
- [x] Bảng đơn, chi tiết đơn, lịch sử trạng thái và thao tác xử lý đơn.
- [x] Có xác nhận cho thao tác xóa/khóa và hiển thị lỗi quyền hoặc dữ liệu đã thay đổi.
- [x] Báo cáo doanh thu, giảm giá, phí giao hàng, hoàn tiền và biến động kho theo khoảng thời gian; định nghĩa rõ doanh thu ghi nhận và cách xử lý đơn hoàn/hủy.

### Tiêu chí hoàn thành

Admin có thể đưa một sản phẩm mới lên trang, nhập tồn, nhận đơn và xử lý đến hoàn tất bằng UI. Khách thường bị từ chối khi gọi API quản trị. Lịch sử đơn vẫn đúng sau khi sản phẩm đổi tên hoặc giá.

## 10. Phase 7 — Vận chuyển, đổi trả và bảo hành

Đã triển khai phần ứng dụng; xem [Phase 7](docs/phase-7/README.md). Chủ dự án chọn **Viettel Post**. Adapter được kiểm thử bằng response giả lập; còn nghiệm thu sandbox/staging với credential của cửa hàng. Không bật tích hợp thật hoặc chính sách mẫu cho khách. Hành trình và hồ sơ hiển thị trong UI; email/SMS vẫn cần dispatcher.

### Backend

- [x] Quản lý vùng giao, phí giao, địa chỉ lấy hàng và thời gian xử lý dự kiến.
- [x] Triển khai adapter Viettel Post tạo/hủy, theo dõi trạng thái từ webhook đã xác minh, inbox và xử lý trùng.
- [ ] Nghiệm thu API Viettel Post trên sandbox/staging bằng tài khoản cửa hàng trước khi bật thật.
- [x] Có phương án quản trị thủ công khi nhà vận chuyển lỗi; không tạo trùng vận đơn khi retry.
- [x] Theo dõi giao thất bại, giao lại, hoàn hàng và đối soát tiền COD theo chứng từ.
- [x] Quản lý yêu cầu đổi trả: lý do, bằng chứng, duyệt, nhận hàng, kiểm tra và kết quả xử lý.
- [x] Chỉ hoàn tồn sau khi xác nhận hàng đủ điều kiện nhập lại; tách tồn bán được, đang kiểm tra và hỏng.
- [x] Quản lý serial khi áp dụng, thời hạn bảo hành, phiếu tiếp nhận, lịch sử sửa/đổi và bàn giao.
- [x] Liên kết yêu cầu hoàn tiền với đơn, chứng từ thu/hoàn và kết quả duyệt; phân quyền người duyệt.

### Frontend và quản trị

- [x] Hiển thị phí giao trước khi xác nhận đơn và trạng thái vận chuyển từ dữ liệu hệ thống.
- [x] Khách gửi và theo dõi yêu cầu đổi trả/bảo hành; tra cứu có xác minh quyền truy cập.
- [x] Nhân viên tạo vận đơn, xử lý ngoại lệ giao nhận và theo dõi hồ sơ hậu mãi.
- [x] Hiển thị lịch sử tiếp nhận, duyệt, kết quả xử lý và ghi outbox thông báo.
- [ ] Nghiệm thu gửi email/SMS qua nhà cung cấp thực tế sau khi có dispatcher/cấu hình gửi.

### Tiêu chí hoàn thành

Kiểm tra được đơn giao thành công, giao thất bại, hoàn hàng và đổi trả/bảo hành. Trạng thái vận đơn, kho, tiền COD và hoàn tiền được đối soát; thao tác gửi lại không tạo tác vụ trùng.

## 11. Phase 8 — Thanh toán trực tuyến và khuyến mãi

Đã triển khai phần ứng dụng theo phương án chủ dự án chọn: **QR chuyển khoản + SePay tự nhận giao dịch**, có [Cài đặt thanh toán và tài liệu Phase 8](docs/phase-8/README.md). Chưa có tài khoản SePay của cửa hàng nên kết nối thật tắt mặc định, cần nghiệm thu Test mode/Live. Hoàn tiền thực hiện qua ngân hàng rồi đối chiếu giao dịch tiền ra, không tự chuyển tiền bằng token SePay.

### Backend

- [x] Chọn SePay, triển khai adapter hỗ trợ Test mode và Live, mặc định chưa bật.
- [x] Tạo giao dịch QR, xác minh HMAC/API Key webhook và đối chiếu mã đơn, ngân hàng, tài khoản, tiền VND.
- [x] Chống callback trùng/khác thứ tự; trạng thái tiền do backend và giao dịch ngân hàng quyết định.
- [x] Cấu hình thời hạn giữ hàng; xử lý tiền về sau khi đơn hết hạn/hủy mà không tự giữ lại tồn.
- [x] Worker/API đối soát, hàng chờ ngoại lệ, duyệt hoàn và chứng từ tiền ra theo quyền.
- [x] Mã giảm giá có điều kiện, hạn dùng, tổng lượt và giới hạn theo tài khoản; cập nhật lượt trong transaction.
- [x] Trang cài đặt nhập token/secret mã hóa, quyền owner, kiểm tra kết nối, bật/tắt QR.
- [ ] Nghiệm thu Test mode/Live bằng tài khoản SePay và ngân hàng thực tế của cửa hàng.

### Frontend

- [x] Chọn COD/QR, áp dụng mã giảm giá và hiển thị ưu đãi/lỗi từ server.
- [x] Trang QR tự theo dõi trạng thái chờ/đã nhận/hủy/hết hạn/cần đối soát, có retry khi API/ảnh lỗi.
- [x] Hiển thị trạng thái hoàn tiền và hướng dẫn khi chưa có giao dịch được xác nhận.

### Tiêu chí hoàn thành

Giao dịch sandbox thành công/thất bại/timeout/callback trùng đều được kiểm tra. Tổng đơn, tiền đã trả và trạng thái kho nhất quán khi đối soát; có quy trình xử lý ngoại lệ trước khi bật thanh toán thật.

## 12. Phase 9 — Build PC, nội dung và trải nghiệm mua hàng

Đã triển khai phần ứng dụng; xem [tài liệu và giới hạn Phase 9](docs/phase-9/README.md). Chưa có tài khoản Resend nên gửi email thật vẫn tắt; thông số linh kiện cần cửa hàng xác minh trước nghiệm thu lắp máy.

### Build PC

- [x] Chuẩn hóa thông số có cấu trúc: socket CPU/mainboard, chuẩn RAM, form factor, kích thước VGA/case, nguồn và đầu cấp điện.
- [x] Backend kiểm tra tương thích theo dữ liệu cấu trúc; không chỉ dựa vào tên sản phẩm.
- [x] Trả kết quả tương thích/không tương thích/chưa đủ dữ liệu, kèm lý do.
- [x] Frontend lọc lựa chọn, cảnh báo xung đột, hiển thị tổng và lưu/chia sẻ cấu hình có thu hồi link.
- [x] Thêm cấu hình vào giỏ kiểm tra lại giá/tồn và chạy nguyên tử; PDF để sau theo phạm vi đã cho phép.

### Các chức năng kinh doanh và trải nghiệm mua hàng

- [x] So sánh sản phẩm, yêu thích và đánh giá gắn với đơn mua hợp lệ, có duyệt trước công bố.
- [x] Quản trị bài viết, banner, deal và trang chính sách có lịch, version, phân quyền và audit.
- [x] Adapter/outbox email Resend, API key mã hóa và trang cấu hình; tích hợp thông báo đơn/hậu mãi, giữ luồng tra cứu bảo hành và hỗ trợ/đổi trả có xác minh từ Phase 7.
- [x] Gợi ý tìm kiếm tiếng Việt/mã SKU và gợi ý sản phẩm theo đơn đã giao thành công trong 90 ngày.
- [ ] Nghiệm thu gửi/nhận email thực tế sau khi có tài khoản Resend, tên miền đã xác thực và API key của cửa hàng.
- [ ] Nghiệm thu cấu hình linh kiện thật theo thông số manufacturer, BIOS/QVL và lắp thử đại diện trước khi mở bán.

### Tiêu chí hoàn thành

Từng tính năng có phạm vi nghiệm thu riêng. Build PC không báo chắc chắn tương thích nếu thiếu thông số; giá và kho vẫn do backend quyết định khi đặt hàng.

## 13. Phase 10 — Nghiệm thu, triển khai và vận hành

**Phạm vi đã chốt: chỉ chạy local, mức thử 50 người đồng thời.** Phần nghiệm thu/vận hành local đã có [tài liệu Phase 10](docs/phase-10/README.md), lệnh `npm run verify:local`, staging HTTPS loopback, backup/restore mã hóa và monitor. Không triển khai VPS/domain hoặc CI cloud. Các tiêu chí phát hành kinh doanh bên dưới là checklist tương lai, không phải điều kiện hoàn thành bản local.

### Kiểm thử frontend

- [x] Luồng tìm kiếm → sản phẩm → giỏ → checkout → đơn hàng.
- [x] Đăng nhập, phiên hết hạn, form lỗi, API chậm/mất kết nối và gửi lại yêu cầu.
- [x] Desktop/mobile, bàn phím, focus modal, trang rỗng và ảnh lỗi.
- [x] Kiểm tra ngân sách bundle, ảnh, route lazy loading, title/description, fallback lỗi và tải chunk chậm.

### Kiểm thử backend

- [x] Integration test tài khoản, quyền sở hữu, quyền admin và validation.
- [x] Test transaction đơn hàng, tồn kho cạnh tranh, retry/idempotency và hoàn kho.
- [x] Kiểm tra đủ 13 migration trên database trống và chạy lặp trên database đã có dữ liệu.
- [x] Kiểm tra giới hạn request, truy vấn đầu vào, upload và log dùng route template để không lộ token URL.

### Cấu hình chạy local

- [x] Development/test và staging local riêng; staging chạy bản build với `NODE_ENV=production`, không dùng chung database/ảnh/secret dev.
- [x] Pipeline local tự động chạy lint, audit, schema, unit, integration, build, kiểm bundle/secret và các bộ browser tuần tự; CI cloud không áp dụng theo yêu cầu chỉ local.
- [x] HTTPS nội bộ, reverse proxy, CORS, CSP, health/readiness và cookie Secure; chỉ publish web trên `127.0.0.1`.
- [x] Giữ HashRouter; có route error boundary, không fallback HTML cho file asset bị thiếu.
- [x] Secret backend dùng file riêng/Docker secrets; kiểm bundle không chứa credential backend hoặc dữ liệu mock đang hoạt động.
- [x] Backup database + ảnh + secret có mã hóa/xác thực; thực hành phục hồi vào project/volume riêng và đối chiếu checksum, số lượng, đăng nhập.
- [x] Log có giới hạn, monitor local/readiness/queue, hướng dẫn dừng nhận đơn và rollback; role DB runtime không được tạo schema/sửa migration history.
- [x] Đo burst 50 khách đồng thời đọc catalog: 150/150 request thành công, p95 515 ms trên máy kiểm thử; không coi là soak/50 checkout đồng thời.
- [x] Title/description theo trang; local để noindex/robots disallow. Domain công khai, sitemap index và SSR SEO không áp dụng bản local.

### Tiêu chí tương lai nếu phát hành website kinh doanh thực tế

- [ ] Luồng mua khách/tài khoản, COD, thanh toán online, khuyến mãi, giao nhận, đổi trả/bảo hành, build PC và quản trị đều được nghiệm thu trên staging.
- [ ] Kiểm tra tài khoản nhân viên theo vai trò: quản trị, bán hàng, kho, hỗ trợ; quyền nhạy cảm được kiểm soát trên server.
- [ ] Email/thông báo giao dịch có retry, ghi nhận trạng thái gửi và không gửi trùng khi nhận sự kiện lặp.
- [ ] Kiểm thử tải theo mức truy cập/đơn dự kiến đã thống nhất; xác nhận mức đáp ứng và giới hạn vận hành.
- [ ] Dữ liệu hàng hóa, giá, kho, ảnh và nội dung chính sách đã được người phụ trách kiểm duyệt.
- [ ] Không còn dữ liệu mock hoặc thông báo mô phỏng trong luồng bán hàng production.
- [ ] Kiểm soát truy cập và test tồn kho/đơn trùng đã qua.
- [ ] Backup được phục hồi thử thành công và rollback có hướng dẫn.
- [ ] Chủ dự án đã nghiệm thu bản staging và quyết định thời điểm phát hành.

### Vận hành sau khi ra mắt

- [ ] Theo dõi lỗi API, thời gian phản hồi, lỗi checkout, giao dịch bất thường và chênh lệch kho.
- [ ] Theo dõi dung lượng database/ảnh, chất lượng backup và lịch phục hồi thử.
- [ ] Thiết lập lịch cập nhật dependency và kiểm tra hồi quy các luồng quan trọng.
- [ ] Xử lý sự cố theo mức độ: ngừng checkout khi cần, khôi phục dịch vụ, đối soát đơn và thông báo người liên quan.
- [ ] Thu thập phản hồi, chia backlog thành lỗi cần sửa và tính năng mới.
- [ ] Rà soát quyền admin, thời hạn lưu dữ liệu và quy trình xử lý yêu cầu tài khoản.

Tiêu chí: có người chịu trách nhiệm vận hành, tài liệu khôi phục và số liệu để ưu tiên cải tiến, thay vì chỉ xem build thành công là website đã ổn định.

## 14. Cấu trúc thư mục đích

Các thư mục chưa có chỉ là đề xuất để tạo khi phase tương ứng bắt đầu.

```text
src/
├── frontend/
│   ├── components/
│   │   ├── common/
│   │   ├── home/
│   │   ├── layout/
│   │   └── products/
│   ├── pages/
│   │   └── admin/          # Bổ sung ở phase 6
│   ├── context/
│   ├── services/           # HTTP client và các hàm gọi API
│   ├── hooks/              # Tách khi có logic cần tái sử dụng
│   ├── styles/
│   ├── utils/
│   ├── App.jsx
│   └── main.jsx
└── backend/
    ├── config/
    ├── routes/
    ├── controllers/
    ├── services/
    ├── middlewares/
    ├── validators/
    ├── database/           # Schema, migration, seed theo công cụ được chọn
    ├── tests/
    ├── app.js
    └── server.js
```

Ảnh tĩnh của giao diện vẫn ở `public/`. Ảnh do admin upload cần nơi lưu bền vững được cấu hình cho backend; không phụ thuộc vào thư mục build frontend.

## 15. Nhóm API dự kiến

Đây là danh sách để thiết kế ở phase 0, chưa phải endpoint đã tồn tại.

| Nhóm                 | Endpoint minh họa                                                                     | Quyền                                                        |
| -------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Tình trạng server    | `GET /api/v1/health`                                                                  | Công khai, trả thông tin tối thiểu                           |
| Tài khoản            | `POST /api/v1/auth/register`, `/login`, `/logout`; `GET /api/v1/auth/me`              | Theo thao tác                                                |
| Khôi phục mật khẩu   | `POST /api/v1/auth/forgot-password`, `/reset-password`                                | Công khai, có giới hạn                                       |
| Danh mục/thương hiệu | `GET /api/v1/categories`, `/brands`                                                   | Công khai                                                    |
| Sản phẩm             | `GET /api/v1/products`, `/products/:slug`                                             | Công khai                                                    |
| Địa chỉ              | `GET/POST /api/v1/addresses`; `PATCH/DELETE /api/v1/addresses/:id`                    | Chủ tài khoản                                                |
| Giỏ hàng             | `GET /api/v1/cart`; `POST /api/v1/cart/items`; `PATCH/DELETE /api/v1/cart/items/:id`  | Chủ giỏ                                                      |
| Báo giá              | `POST /api/v1/checkout/quote`                                                         | Chủ giỏ/phiên khách hợp lệ                                   |
| Đơn hàng             | `POST/GET /api/v1/orders`; `GET /api/v1/orders/:id`; `POST /api/v1/orders/:id/cancel` | Chủ đơn hoặc khách đã xác minh theo thao tác                 |
| Vận chuyển/hậu mãi   | `/api/v1/shipments`, `/returns`, `/warranties`                                        | Khách sở hữu hoặc nhân viên có quyền; webhook xác minh riêng |
| Quản trị             | `/api/v1/admin/products`, `/categories`, `/brands`, `/orders`, `/inventory`           | Admin                                                        |
| Thanh toán           | `POST /api/v1/payments`; webhook theo nhà cung cấp                                    | Chủ đơn; webhook xác minh riêng                              |
| Build PC             | `POST /api/v1/builds/validate`                                                        | Theo chính sách được chốt                                    |

Backend kiểm tra mọi dữ liệu đầu vào và quyền truy cập; frontend validation chủ yếu giúp người dùng nhập đúng và hiểu lỗi.

## 16. Cách thực hiện từng phase

1. Chọn một phase và chia thành các task nhỏ theo luồng nghiệp vụ.
2. Chốt request/response và dữ liệu cần lưu trước khi viết hai phía.
3. Hoàn thành một luồng xuyên suốt UI → API → database → UI trước khi mở rộng.
4. Kiểm tra ca thành công, dữ liệu sai, không có quyền, lỗi mạng và yêu cầu gửi lại.
5. Cập nhật README, cấu hình mẫu và checklist của phase.
6. Chỉ đánh dấu xong khi tiêu chí hoàn thành đã được kiểm chứng.

Điểm bắt đầu phù hợp cho dự án hiện tại là phase 0, sau đó hoàn thiện nền tảng frontend và dựng backend. Ưu tiên đưa sản phẩm thật từ database lên giao diện, rồi mới đến tài khoản, đơn hàng và trang quản trị.
