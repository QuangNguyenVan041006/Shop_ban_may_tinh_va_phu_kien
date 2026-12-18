# Website bán PC và phụ kiện — Hà Nội

React/Vite/Tailwind ở frontend; Express + Prisma + PostgreSQL ở backend. Đã triển khai Phase 0–4: nền frontend/backend, catalog, tài khoản, địa chỉ, phiên và phân quyền dùng PostgreSQL. Chưa phải bản ra mắt: giao dịch giỏ/đơn COD thuộc Phase 5; email/SMS hiện lưu outbox mã hóa và cần cấu hình kênh gửi thực tế.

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

## Dữ liệu và chế độ phát triển

`npm run db:seed` tạo 6 sản phẩm mẫu có nhãn phát triển, 4 banner và 1 collection trong database local; tồn mẫu bằng 0, không dùng làm hàng thật. Seed lặp không reset giá/tồn đã sửa và bị từ chối ngoài development/test/local database được phép.

Copy `.env.example` sang `.env.local` nếu cần đổi cấu hình frontend. `VITE_DATA_SOURCE=api` là mặc định. Chỉ đặt `mock` trong dev khi muốn xem bộ giao diện clone/fixture cũ; production luôn dùng API và không fallback dữ liệu giả khi API lỗi.

111 sản phẩm tham khảo cũ và ảnh vẫn được giữ phục vụ chế độ mock, không còn được các trang mua hàng đọc trực tiếp. Nội dung thực tế, ảnh, giá, thông số, phí và chính sách cần được cửa hàng kiểm duyệt trước kinh doanh.

## Tiến độ và tài liệu

- [Lộ trình](DEVELOPMENT_PHASES.md): checklist theo phase.
- [Phase 0](docs/phase-0/README.md): nghiệp vụ và thiết kế.
- [Phase 1](docs/phase-1/README.md): nền frontend/UI.
- [Phase 2](docs/phase-2/README.md): nền Express/PostgreSQL, tạo owner và cấu hình vận hành local.
- [Phase 3](docs/phase-3/README.md): catalog, stock/price, CMS đọc và tích hợp API thật.
- [Phase 4](docs/phase-4/README.md): tài khoản, phiên, địa chỉ, phân quyền và tra cứu đơn có xác minh.
- [OpenAPI hiện tại](docs/phase-4/openapi.json): API tổng hợp qua Phase 4.

## Kiểm thử

```sh
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
```

Kết quả Phase 4: 13 unit + 35 integration PostgreSQL + 20 regression frontend + 16 E2E desktop/mobile với API thật = **84 test qua**. Test database local có tên kết thúc `_test`, tách khỏi database dev; không reset/drop database dev.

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

Đăng nhập/OTP, giỏ server, quote/đơn và giữ kho nghiệp vụ vẫn chưa triển khai. API catalog đã lấy giá/tồn từ database; các nghiệp vụ mua hàng phải được server kiểm tra lại ở phase tương ứng. CMS hiện có schema và API hiển thị theo lịch; CRUD quản trị nằm ở Phase 6.
