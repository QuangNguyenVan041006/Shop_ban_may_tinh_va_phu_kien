# Backend

Express + Prisma/PostgreSQL. Xem [hướng dẫn Phase 2](../../docs/phase-2/README.md) để setup, migrate, seed, chạy server và test.

```sh
npm run setup:backend
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:backend
```

Các lệnh chạy từ thư mục gốc dự án. Backend đọc `src/backend/.env` (được Git bỏ qua); không lưu secret ở cấu hình VITE.

- `app.js`: ghép middleware/router, không tự mở cổng.
- `server.js`: kết nối database, listen và shutdown.
- `config/`: dotenv, validate môi trường, logger.
- `database/`: client, schema, migration, seed và bootstrap quyền.
- `middlewares/`: request ID/log, lỗi, Origin/CORS/security và rate limit.
- `routes/`, `controllers/`, `services/`, `validators/`, `utils/`: các lớp ứng dụng.
- `tests/`: unit và integration database test riêng.

Phase 2 triển khai health/readiness và nền session/CSRF/quyền. Phase 3 đã bổ sung API sản phẩm/taxonomy/storefront; login/register và xử lý đơn hàng triển khai ở các phase sau.

Xem [Phase 3](../../docs/phase-3/README.md) và [OpenAPI hiện tại](../../docs/phase-3/openapi.json) cho catalog.
