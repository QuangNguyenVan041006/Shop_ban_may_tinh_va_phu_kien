# Backend

Express + Prisma + PostgreSQL. Chạy lệnh từ thư mục gốc repository:

```sh
npm run setup:backend
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:backend
```

Cấu hình nằm trong `src/backend/.env` (không đưa lên Git); mẫu ở [.env.example](.env.example). API mặc định `http://127.0.0.1:3001/api/v1`, PostgreSQL local cổng 15432. Không đặt secret vào biến frontend `VITE_*`.

## Các lớp mã nguồn

| Thư mục/file               | Vai trò                                                         |
| -------------------------- | --------------------------------------------------------------- |
| `app.js`, `server.js`      | Khởi tạo Express, kết nối và đóng dịch vụ                       |
| `config/`, `middlewares/`  | Cấu hình, log, xác thực, Origin/CSRF, quyền và giới hạn request |
| `routes/`, `controllers/`  | Endpoint và điều phối request                                   |
| `services/`, `validators/` | Nghiệp vụ, giao dịch và kiểm tra đầu vào                        |
| `database/`                | Prisma schema, migration, seed và dữ liệu tham khảo             |
| `assets/fonts/`            | Font tiếng Việt cùng giấy phép để xuất PDF                      |
| `tests/`                   | Unit và integration                                             |

## API và nghiệp vụ

- [Catalog và dữ liệu sản phẩm](../../docs/catalog-content.md)
- [Tài khoản, giỏ và quyền khách](../../docs/customer-access.md)
- [Build PC](../../docs/pc-builder.md) · [Báo giá PDF](../../docs/build-quote-pdf.md)
- [Gợi ý PC](../../docs/pc-advisor.md) · [Tư vấn nâng cấp](../../docs/upgrade-advice.md)
- [Quản trị và vai trò](../../docs/role-workspaces.md)
- [Thanh toán](../../docs/phase-8/README.md), [vận chuyển/hậu mãi](../../docs/phase-7/README.md), [email/nội dung](../../docs/phase-9/README.md)

API sản phẩm và các công cụ tư vấn công khai chỉ trả dữ liệu được công bố. Đơn hàng, cấu hình đã lưu và giỏ được kiểm tra tài khoản/quyền sở hữu. Tích hợp ngân hàng, vận chuyển và email thật cần cấu hình riêng.

## Kiểm thử

```sh
npm run test:backend
npm run test:backend:integration
```

Integration dùng database `_test` riêng; không chạy đồng thời với E2E catalog trên cùng database test. [Mục lục tài liệu](../../docs/README.md) có hướng dẫn setup, dữ liệu demo và vận hành local.
