# Phase 3 — Catalog API và frontend dùng database

Trạng thái: **hoàn thành Phase 3**. API danh mục/thương hiệu/sản phẩm/trang chủ đã kết nối PostgreSQL. Frontend mặc định dùng API, không còn lấy fixture trực tiếp trong các trang mua hàng. Dữ liệu phát triển vẫn là mẫu, không phải giá hoặc tồn kho kinh doanh đã xác nhận.

## 1. Checklist hoàn thành

- [x] API đọc danh mục, thương hiệu, danh sách/chi tiết và sản phẩm liên quan.
- [x] Tìm từ khóa, danh mục gồm danh mục con, thương hiệu, min/max, sort và phân trang.
- [x] Sort theo allowlist; giới hạn page/pageSize; từ chối query không hợp lệ, lặp giá trị hoặc không được hỗ trợ.
- [x] DTO công khai có SKU, slug, gallery, thông số, bảo hành và trạng thái khả dụng; không lộ onHand/reserved hoặc metadata nội bộ.
- [x] Giá lọc và giá đại diện được tính theo cùng SKU hợp lệ, không ghép min của SKU này với max của SKU khác.
- [x] Tồn khả dụng theo kho hoạt động, trừ reserved; bundle theo linh kiện giới hạn, không có tồn bundle riêng.
- [x] Seed local/dev được đánh dấu, chạy lại không reset dữ liệu; SKU mẫu có tồn 0 và nhãn phát triển.
- [x] Schema Banner/Deal/DealProduct có cờ active, lịch bắt đầu/kết thúc, thứ tự và dữ liệu gắn sản phẩm cho quản trị sau này.
- [x] Trang chủ/menu/catalog/chi tiết/liên quan dùng services/API; preview fixtures chỉ nạp khi bật mock trong dev.
- [x] Bộ lọc trên URL, tên danh mục từ server, ảnh dự phòng và gallery, trạng thái loading/empty/error/retry.
- [x] Hủy request cũ và không hiển thị kết quả của key cũ khi đổi query; kiểm thử phản hồi tìm kiếm chậm.
- [x] Kiểm thử xuyên suốt bằng trình duyệt với Express + PostgreSQL thật trên desktop/mobile.

## 2. Endpoint đã bổ sung

Tiền tố `/api/v1`. [OpenAPI tổng hợp](openapi.json) bao gồm cả endpoint nền Phase 2.

| Method/path                   | Nội dung                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `GET /categories`             | Danh mục đang hoạt động, parentId, image và productCount công khai gồm các danh mục con |
| `GET /brands`                 | Thương hiệu đang hoạt động và có sản phẩm công khai                                     |
| `GET /products`               | Danh sách, tìm kiếm, lọc, sắp xếp, phân trang và tổng số kết quả                        |
| `GET /products/:slug`         | Chi tiết, SKU active, ảnh/thông số/bảo hành và số lượng tối đa có thể chọn              |
| `GET /products/:slug/related` | Tối đa 5 sản phẩm công khai cùng danh mục, không gồm sản phẩm hiện tại                  |
| `GET /storefront`             | Banner đúng lịch, collection/deal, danh mục nổi bật và khối sản phẩm                    |

Ví dụ:

```text
/api/v1/products?q=man%20hinh&minPrice=1000000&maxPrice=10000000&sort=price_asc&page=1&pageSize=12
/api/v1/products?category=cpu&brand=dev-catalog
/api/v1/products/dev-cpu
```

Query hỗ trợ q tối đa 200 ký tự; category/brand dùng slug. page mặc định 1, tối đa 1.000.000; pageSize mặc định 20, tối đa 100. Tiền là số nguyên VND trong giới hạn an toàn API. Sort: newest, price_asc, price_desc, name_asc. Các thứ tự có id làm tie-breaker để phân trang ổn định.

## 3. Quy tắc dữ liệu công khai

- Product active, có SKU active, brand active và thuộc nhánh category active mới được trả ra ngoài.
- Product draft/archived, không có SKU active hoặc thuộc nhánh ẩn trả 404 khi gọi detail. Danh sách không chứa chúng.
- Product vẫn hiển thị khi hết hàng; availability out_of_stock và maxPurchasableQuantity 0, nút mua không hoạt động.
- Giá danh sách là giá thấp nhất trong các SKU cùng đáp ứng điều kiện lọc/tìm kiếm; detail vẫn cho chọn toàn bộ SKU active của sản phẩm.
- Thumbnail lấy từ SKU đại diện hoặc ảnh chung; gallery chỉ trả đường dẫn local media hợp lệ và SKU được công khai. React hiển thị description dạng văn bản, không thực thi HTML tùy ý.
- productCount chỉ đếm sản phẩm công khai, một product chỉ tính một lần dù có nhiều SKU. Featured category/section không chọn danh mục rỗng.
- Tồn chỉ là thông tin tại thời điểm đọc, không phải giữ hàng. Checkout Phase 5 phải kiểm tra và giữ tồn bằng transaction riêng.
- Bundle tính min(floor(tồn linh kiện / số lượng linh kiện mỗi bộ)), giới hạn UI 99; nếu thiếu component/linh kiện không hoạt động thì không được báo có hàng.

## 4. Tìm kiếm, tính nhất quán và migration

Migration mới: `202612170002_catalog`. Không sửa migration đầu của Phase 2.

Bổ sung active/image/order cho taxonomy và ba model Banner, Deal, DealProduct; tổng schema hiện có 33 model. Banner/deal có constraint startsAt < endsAt khi cả hai được cấp. Dữ liệu xuất bản thỏa active và startsAt <= thời điểm đọc < endsAt; null tương ứng không giới hạn đầu/cuối.

Tìm kiếm dùng PostgreSQL unaccent + lowercase, hỗ trợ từ khóa có/không dấu và SKU code. `%`, `_`, dấu backslash trong từ khóa được coi là ký tự literal; không diễn giải thành wildcard tùy ý. Giá trị truy vấn truyền qua Prisma.sql, chỉ expression sort cố định được lựa chọn qua allowlist.

Migration cần extension unaccent và pg_trgm; có GIN index cho tên sản phẩm, tên SKU và SKU code. Role chạy migration cần quyền CREATE extension phù hợp; app runtime không cần quyền quản trị database. Hàm normalize index cố định dictionary public.unaccent; nếu thay dictionary/quy tắc normalize phải có migration reindex phù hợp.

List count và dữ liệu cùng bộ lọc, cùng transaction Repeatable Read. Storefront dùng snapshot nhất quán, giới hạn số banner, collection và sản phẩm để tránh payload không giới hạn.

Tham chiếu: [Prisma raw queries](https://www.prisma.io/docs/orm/prisma-client/using-raw-sql/raw-queries), [PostgreSQL unaccent](https://www.postgresql.org/docs/17/unaccent.html).

## 5. Dữ liệu phát triển

```sh
npm run db:migrate
npm run db:generate
npm run db:seed
npm run dev:all
```

Seed bổ sung 6 sản phẩm mẫu ở nguồn development-catalog-v1, ảnh SVG minh họa riêng, 4 banner và 1 collection. Tất cả SKU mẫu có tồn 0; không tự tạo kho có hàng. Seed này chỉ chạy trong development/test, trên database local có tên kết thúc _dev hoặc _test. Không seed vào production.

Upsert dùng update rỗng với dữ liệu đã có để không reset giá, trạng thái, ảnh hoặc tồn đã được chỉnh. Fixture Phase 2 dạng draft vẫn được giữ và không xuất hiện công khai. Không nhập 111 sản phẩm clone thành kho thực tế.

Brand, tên, giá, thông số, ảnh, chính sách và tồn mở bán thực tế cần được cửa hàng cung cấp/kiểm duyệt. Dữ liệu mẫu giúp kiểm tra tích hợp, không thay thế việc nhập hàng thật.

## 6. Frontend và chế độ dữ liệu

- Mặc định `npm run dev`, bản build và preview đều dùng API. Vite proxy `/api` tới `127.0.0.1:3001`.
- Chỉ khi dev đặt `VITE_DATA_SOURCE=mock` mới nạp bộ fixture cũ qua service preview. Production không thể bật mock bằng biến này.
- Header/menu lấy taxonomy server; home nhận banner/deal/section từ storefront; detail và related đi qua catalog service.
- Money/slug helper không còn kéo theo dữ liệu fixture. Build production không đóng gói bộ 111 sản phẩm vào bundle chính.
- Lỗi server hiện lỗi/thử lại; không hiện dữ liệu clone để che sự cố. Hook khóa trạng thái theo key/attempt và AbortSignal để response cũ không đè truy vấn mới.
- Header tìm kiếm và bộ lọc phục hồi từ URL sau reload; thay bộ lọc reset page. Có minPrice, maxPrice, tên danh mục từ server và lỗi trường query.
- Giỏ mock vẫn chỉ phục vụ phát triển giao diện. Giỏ, đặt hàng và tài khoản API thực thi đầy đủ theo Phase 4–5.

## 7. Kiểm thử nghiệm thu

| Lệnh                               | Kết quả                                               |
| ---------------------------------- | ----------------------------------------------------- |
| `npm run test:backend`             | 12 unit test qua                                      |
| `npm run test:backend:integration` | 22 integration PostgreSQL qua                         |
| `npm run test:frontend`            | 20 regression frontend qua                            |
| `npm run test:catalog:e2e`         | 8 test desktop/mobile với server và database thật qua |

Tổng: **62 bài kiểm thử**.

Integration test kiểm tra min/max cùng SKU, sort/page/count, tiếng Việt không dấu, SQL/wildcard input, cây danh mục, ẩn draft/SKU/brand, gallery/specs, biến động giá/tồn, warehouse inactive, bundle, lịch banner/deal và các chức năng nền cũ.

E2E khởi động Express ở 3103 và frontend API ở 5177, dùng *_test database tách khỏi dev. Test trực tiếp đổi giá/tồn rồi reload để xác nhận UI cập nhật; kiểm tra retry và response tìm kiếm chậm. Giá/tồn fixture dùng trong test được phục hồi; taxonomy/campaign test được ngừng xuất bản để không làm sai trang chủ trong lần chạy sau.

Đã rà ảnh chụp giao diện trang chủ API trên desktop/mobile, gồm các khối banner, danh mục và sản phẩm.

## 8. Ranh giới phase sau

Phase 3 hoàn thành phần đọc và tích hợp catalog/storefront. CRUD quản trị sản phẩm/banner/deal ở Phase 6; đăng nhập/quyền/tài khoản ở Phase 4; giữ kho và tạo đơn thực tế ở Phase 5; áp dụng khuyến mãi vào tổng tiền ở Phase 8. Collection/deal hiện tại chỉ nhóm sản phẩm, không tự tạo mức giảm giá hoặc coupon.

Các cảnh báo dependency đã ghi ở [Phase 2](../phase-2/README.md) vẫn cần xử lý trước production. Driver pg 8 hiện có deprecation warning từ cách Prisma tải quan hệ trong transaction; test vẫn qua, dependency đã khóa, không tự nâng pg major khi chưa kiểm chứng.
