# Website bán PC và phụ kiện — Hà Nội

React/Vite/Tailwind ở frontend; Express + Prisma + PostgreSQL ở backend. Đã triển khai qua Phase 10 theo phạm vi **chạy local**: catalog, tài khoản, COD/QR SePay, quản trị, vận chuyển/hậu mãi, Build PC, nội dung và bộ nghiệm thu/backup/khôi phục. Owner có cài đặt API thanh toán và email mã hóa. Không phát hành web công khai; SePay/Viettel Post/Resend thật chưa bật. Nội dung hàng hóa và thông số linh kiện thật vẫn cần cửa hàng kiểm duyệt.

## Chạy dự án

Node LTS 24/26 phù hợp cấu hình package, Docker Desktop đang chạy.

```sh
npm install
npm run setup:backend
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:all
```

- Frontend: http://localhost:5173
- API: http://127.0.0.1:3001/api/v1/health
- Kiểm tra catalog: http://localhost:5173/api/v1/products

Setup tạo credential local ngẫu nhiên trong `src/backend/.env` được Git bỏ qua; không tạo admin mặc định. Database dev ở cổng local 15432. Dừng các instance trùng cổng trước khi dùng dev:all.

`npm run dev` vẫn chỉ chạy frontend; cần backend chạy ở terminal khác bằng `npm run dev:backend`. Frontend mặc định dùng API, Vite proxy `/api` tới cổng 3001.

Frontend dev cố định cổng **5173** (`strictPort`). Nếu cổng đang dùng, mở instance hiện có hoặc dừng terminal cũ; Vite sẽ không tự đổi sang 5174 vì cổng đó không nằm trong origin backend được phép và làm các thao tác đăng nhập/đăng xuất bị từ chối.

Checkout chưa cấu hình sẽ trả `CHECKOUT_NOT_CONFIGURED`; xem cách nạp chính sách đã duyệt và chạy tác vụ hết hạn tại [Phase 5](docs/phase-5/README.md). Seed không tự bật phí mẫu hoặc mở bán COD.

Thêm sản phẩm: ô tìm thương hiệu chỉ lọc dữ liệu đã có. Nếu chưa có, dùng **Thêm thương hiệu → Tạo và chọn thương hiệu** ngay tại form; hệ thống chọn thương hiệu mới và giữ các thông tin sản phẩm đang nhập. Mỗi phiên bản/màu/switch có thể dùng SKU riêng.

Đường dẫn sản phẩm phải duy nhất (ví dụ `aula-f75`); form tự gợi ý theo tên sản phẩm mới. Nếu trùng, lỗi chỉ rõ sản phẩm đang dùng đường dẫn và có liên kết mở bản đó. Bản nháp xem tại **Quản trị → Sản phẩm → Trạng thái: Nháp**; bộ lọc/từ khóa được giữ trong URL khi tải lại. Bản nháp chưa xuất hiện ngoài cửa hàng.

## Dữ liệu và chế độ phát triển

Để hiển thị ảnh QR công ty mà không dùng SePay: đăng nhập owner → Quản trị → Cài đặt thanh toán → **Chỉ hiển thị ảnh QR công ty**, tải ảnh, bật hiển thị và lưu. Khách thấy ảnh ngay khi chọn QR ở bước đặt hàng; website không tự đánh dấu đã nhận tiền. Xem [hướng dẫn QR và tài khoản demo](docs/demo-accounts.md).

### Tài khoản demo công khai

Chạy `npm run accounts:demo -- --apply` để tạo 6 tài khoản local cho các vai trò owner, admin, sales, warehouse, support và customer. Email, mật khẩu demo và phạm vi quyền nằm trong [Tài khoản demo](docs/demo-accounts.md). Script không ghi đè tài khoản có sẵn và không chạy ngoài database local development/test.

`npm run db:seed` tạo 6 sản phẩm mẫu có nhãn phát triển, 4 banner và 1 collection trong database local; tồn mẫu bằng 0, không dùng làm hàng thật. Seed lặp không reset giá/tồn đã sửa và bị từ chối ngoài development/test/local database được phép.

Copy `.env.example` sang `.env.local` nếu cần đổi cấu hình frontend. `VITE_DATA_SOURCE=api` là mặc định. Chỉ đặt `mock` trong dev khi muốn xem bộ giao diện clone/fixture cũ; production luôn dùng API và không fallback dữ liệu giả khi API lỗi.

111 sản phẩm tham khảo cũ và ảnh vẫn được giữ phục vụ chế độ mock, không còn được các trang mua hàng đọc trực tiếp. Nội dung thực tế, ảnh, giá, thông số, phí và chính sách cần được cửa hàng kiểm duyệt trước kinh doanh.

## Tiến độ và tài liệu

Giao diện quản trị dùng thanh đầu trang và menu bên trái riêng, hỗ trợ điện thoại và phân quyền theo tài khoản. Trang Giao dịch ngân hàng có thống kê, tìm kiếm, lọc ngày/trạng thái và phân trang từ dữ liệu thật. Xem [giao diện quản trị](docs/admin-interface.md).

Owner, admin, sales, kho và chăm sóc khách hàng đăng nhập sẽ vào bàn làm việc theo vai trò; đăng nhập nhân viên tại `http://localhost:5173/#/staff/login`, hồ sơ tại `/#/admin/profile`. Khách hàng tiếp tục dùng giao diện mua hàng. Xem [không gian làm việc theo vai trò](docs/role-workspaces.md).

- [Lộ trình](DEVELOPMENT_PHASES.md): checklist theo phase.
- [Phase 0](docs/phase-0/README.md): nghiệp vụ và thiết kế.
- [Phase 1](docs/phase-1/README.md): nền frontend/UI.
- [Phase 2](docs/phase-2/README.md): nền Express/PostgreSQL, tạo owner và cấu hình vận hành local.
- [Phase 3](docs/phase-3/README.md): catalog, stock/price, CMS đọc và tích hợp API thật.
- [Phase 4](docs/phase-4/README.md): tài khoản, phiên, địa chỉ, phân quyền và tra cứu đơn có xác minh.
- [Phase 5](docs/phase-5/README.md): giỏ/checkout/COD, giữ tồn, retry/idempotency, hủy và hết hạn.
- [Phase 6](docs/phase-6/README.md): quản trị catalog/ảnh/kho, xử lý đơn và chứng từ/báo cáo theo quyền.
- [Phase 7](docs/phase-7/README.md): vận chuyển Viettel Post, kho hoàn, đổi trả/bảo hành, serial và chứng từ hoàn/COD.
- [Phase 8](docs/phase-8/README.md): cài đặt API SePay, QR, webhook/đối soát, hoàn tiền và ưu đãi.
- [Phase 9](docs/phase-9/README.md): Build PC có kiểm tra tương thích, so sánh/yêu thích/đánh giá, quản trị nội dung và cài đặt email Resend.
- [Phase 10](docs/phase-10/README.md): kiểm thử local, staging HTTPS loopback, tải 50 người, monitor và backup/restore mã hóa.
- [OpenAPI hiện tại](docs/phase-10/openapi.json): API tổng hợp qua Phase 10.

## Kiểm thử

```sh
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
npm run verify:local
```

Kết quả qua Phase 10 local: **39 unit + 111 integration PostgreSQL + 20 regression frontend + 40 E2E desktop/mobile + 6 nghiệm thu Docker HTTPS = 216 test qua**; lint/build đạt, audit không còn lỗ hổng tại lúc kiểm tra. Đo burst 50 khách đọc catalog: 150/150 request thành công, p95 515 ms; backup/restore riêng đã đối chiếu dữ liệu/ảnh/secret và đăng nhập. Xem giới hạn phép đo và lệnh tái hiện trong Phase 10. Resend/SePay dùng adapter/webhook giả lập; vận đơn E2E dùng luồng thủ công, không gửi email/tiền/hãng thật. Database test `_test` tách khỏi dev; chạy integration và E2E catalog tuần tự.

Windows dùng Edge trong Playwright. Môi trường khác cần `npx playwright install chromium`. E2E thật dùng cổng 3103/5177; regression UI dùng 5175/4175 để không ảnh hưởng cổng phát triển 3001/5173.

`npm run build` tạo dist; `npm run preview` xem bản production. Backend phải chạy để production preview lấy dữ liệu. Cảnh báo dependency và giới hạn trước production được ghi trong tài liệu Phase 2/3.

## Cấu trúc

```text
src/
├── frontend/
│   ├── components/       # common, layout, home, products
│   ├── config/           # Cấu hình runtime/cửa hàng
│   ├── context/          # Giỏ preview/API
│   ├── hooks/            # Request theo key, AbortSignal
│   ├── pages/
│   ├── services/         # HTTP/catalog/cart/account, mock cô lập
│   ├── styles/           # base → storefront → responsive
│   ├── utils/            # money/slug helpers không chứa fixture
│   ├── App.jsx
│   └── main.jsx
└── backend/
    ├── config/
    ├── controllers/
    ├── database/         # Prisma schema, migration, seed
    ├── middlewares/
    ├── routes/
    ├── services/
    ├── tests/
    ├── validators/
    ├── app.js
    └── server.js
public/                   # Tài nguyên tĩnh
scripts/                  # Setup, owner bootstrap, runner test
 tests/                   # Frontend regression và E2E catalog thật
 docs/                    # Thiết kế/nghiệm thu và OpenAPI
```

Giữ thứ tự CSS: Tailwind → base → storefront → responsive. `node_modules`, dist, log, .env và kết quả kiểm thử đã có trong .gitignore.

Đăng nhập/OTP, giỏ server, báo giá/đơn, giữ/xuất kho, hậu mãi và ưu đãi đã dùng PostgreSQL. QR SePay cần owner nhập cấu hình tại `/#/admin/payment-settings` và nghiệm thu trước khi bật. Email/SMS hiện mới có outbox. CMS có schema/API đọc theo lịch; quản trị banner/bài viết thuộc Phase 9.
