# PC & Phụ kiện

Website bán máy tính và phụ kiện tại Hà Nội. Frontend React/Vite, backend Express, PostgreSQL và Prisma. Dự án hiện được cấu hình **chạy local**.

## Chức năng

| Khu vực   | Nội dung                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Cửa hàng  | Catalog, tìm kiếm/lọc, chi tiết và thông số sản phẩm, giỏ hàng, đặt hàng COD/QR                        |
| Tư vấn PC | Gợi ý PC lắp sẵn theo nhu cầu/ngân sách; Build PC có kiểm tra tương thích; xuất báo giá PDF tiếng Việt |
| Nâng cấp  | Tư vấn lắp thêm RAM/SSD theo mainboard, thông tin đang dùng và khoảng giá                              |
| Tài khoản | Đăng ký/xác nhận mật khẩu, đổi mật khẩu, địa chỉ, đơn hàng riêng của từng tài khoản                    |
| Quản trị  | Bàn làm việc theo vai trò, sản phẩm/thương hiệu/danh mục, kho, đơn hàng, hậu mãi, nội dung và báo cáo  |
| Giao diện | Desktop/mobile, sáng/tối, carousel 5 slide, popup Tết, nút hỗ trợ Messenger/Zalo                       |

Khách chưa đăng nhập được xem sản phẩm, gợi ý PC, tư vấn nâng cấp, xây dựng cấu hình và xuất PDF. Thêm giỏ, đặt hàng, lưu cấu hình và các chức năng tài khoản yêu cầu đăng nhập. Những thông số chưa xác minh được hiển thị là **cần kiểm tra thêm**, không tự suy đoán từ tên sản phẩm.

## Tự bật website trên Windows

**Mỗi lần sử dụng:** mở Docker Desktop, đợi engine sẵn sàng rồi nhấp đúp **[BAT-WEBSITE.bat](BAT-WEBSITE.bat)** trong thư mục dự án. File này bật database và chạy cả frontend/backend trong cùng một cửa sổ.

Khi frontend hiện `Ready`, mở **http://localhost:5173**. File khởi động nhận biết frontend/backend đã chạy và chỉ bật phần còn thiếu. Giữ các cửa sổ chạy trong lúc sử dụng; nhấn **Ctrl+C** để dừng phần được bật trong cửa sổ đó (nếu Windows hỏi kết thúc batch, nhập `Y`). Khi cả hai đã chạy, file sẽ thông báo và thoát.

Bạn cũng có thể mở terminal tại thư mục dự án và chạy:

```powershell
npm.cmd run start:local
```

Nếu Docker chưa chạy, thiếu thư viện hoặc thiếu cấu hình, cửa sổ sẽ hiện hướng dẫn khắc phục. Lệnh khởi động hằng ngày không chạy seed, không xóa dữ liệu và không thay đổi cấu hình hiện có. Database vẫn chạy sau khi tắt frontend/backend; muốn dừng database, chạy `npm.cmd run db:down`.

Máy hiện tại đã cài dự án thì không cần cài lại. Với máy mới, thực hiện các bước bên dưới một lần; từ lần sau chỉ cần dùng `BAT-WEBSITE.bat`.

## Chạy trên máy local

Cần Node.js **24.11+ thuộc nhánh 24 hoặc nhánh 26**, npm và Docker Desktop đang chạy. Các lệnh thực hiện tại thư mục gốc repository.

```sh
npm ci
npm run setup:backend
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:all
```

| Dịch vụ               | Địa chỉ                                   |
| --------------------- | ----------------------------------------- |
| Frontend              | http://localhost:5173                     |
| Backend               | http://127.0.0.1:3001                     |
| Kiểm tra database/API | http://127.0.0.1:3001/api/v1/health/ready |
| PostgreSQL local      | `127.0.0.1:15432`                         |

`setup:backend` sinh cấu hình bí mật trong `src/backend/.env` đã được Git bỏ qua; không ghi đè file có sẵn. Migration/seed không tự tạo tài khoản admin hay bật chính sách thanh toán mẫu. Database và dữ liệu vận hành không nằm trong repository.

Có thể chạy riêng ở hai terminal:

```sh
npm run dev:frontend
npm run dev:backend
```

Frontend cố định cổng 5173; nếu đang được sử dụng, mở instance hiện có hoặc dừng terminal cũ. Trên PowerShell, có thể dùng `npm.cmd` thay cho `npm`.

## Tài khoản và dữ liệu demo

```sh
# Tạo 6 tài khoản thử theo vai trò, chỉ trong database local
npm run accounts:demo -- --apply

# Xem trước kế hoạch nhập catalog mẫu
npm run catalog:populate-local
```

- [Email, mật khẩu demo và quyền từng vai trò](docs/demo-accounts.md).
- [Nhập catalog local](docs/local-catalog.md) và [nguồn ảnh/thông số](docs/catalog-content.md).
- Catalog có trong Git là dữ liệu tham khảo; không bao gồm database, tài khoản hay đơn hàng trên máy đang phát triển. Dữ liệu mẫu không đại diện giá/thông số/tồn kho đã nghiệm thu để kinh doanh.
- Bảo hành hiện tại được cấu hình 12 tháng; cách cập nhật catalog local được ghi trong tài liệu.

## Các trang tư vấn

| Đường dẫn           | Hướng dẫn                                                                       |
| ------------------- | ------------------------------------------------------------------------------- |
| `/#/pc-advisor`     | [Gợi ý PC theo nhu cầu và ngân sách](docs/pc-advisor.md)                        |
| `/#/build`          | [Build PC](docs/pc-builder.md) · [Xuất báo giá PDF A4](docs/build-quote-pdf.md) |
| `/#/upgrade-advice` | [Tư vấn nâng cấp RAM/SSD](docs/upgrade-advice.md)                               |
| `/#/staff/login`    | [Đăng nhập và bàn làm việc nhân viên](docs/role-workspaces.md)                  |

## Cấu trúc repository

```text
src/
  frontend/     React, trang khách hàng/quản trị, CSS và dịch vụ API
  backend/      Express, nghiệp vụ, Prisma schema/migration, kiểm thử backend
  shared/       Nhãn và định dạng dùng chung giữa frontend/backend
public/assets/  Ảnh sản phẩm, banner và font được sử dụng
scripts/        Setup, dữ liệu demo, kiểm thử và tác vụ vận hành
tests/          Kiểm thử giao diện và E2E
docs/           Hướng dẫn tính năng, API và lịch sử phát triển
deploy/         Công cụ staging HTTPS trên máy local
```

## Cấu hình

- Backend: `src/backend/.env.example` → `src/backend/.env`; không đưa secret vào biến `VITE_*`.
- Frontend: `.env.example` → `.env.local` nếu cần ghi đè cấu hình công khai. Mặc định dùng API; chế độ mock chỉ dành cho phát triển giao diện.
- QR công ty/SePay, Viettel Post và Resend có phần cài đặt; kết nối dịch vụ thật cần tài khoản và thông tin riêng. Chế độ chỉ hiển thị QR không tự xác nhận đã nhận tiền.
- Liên hệ Messenger/Zalo: `src/frontend/config/support-links.js`. Thương hiệu/liên hệ công khai: `src/frontend/config/runtime.js`.
- Ảnh và thông số tham khảo từ nguồn ngoài được lưu nguồn trong [tài liệu catalog](docs/catalog-content.md); font có giấy phép đi kèm.

## Kiểm tra

```sh
npm run lint
npm run build
npm run test:backend
npm run test:frontend
```

Các bộ tích hợp database dùng môi trường test riêng:

```sh
npm run test:backend:integration
npm run test:catalog:e2e
```

Không chạy hai bộ tích hợp dùng cùng database test đồng thời. Xem hướng dẫn từng bộ và các giới hạn vận hành tại [mục lục tài liệu](docs/README.md).

## Tài liệu

[Mục lục hướng dẫn](docs/README.md) · [Backend](src/backend/README.md) · [Lộ trình phát triển](docs/DEVELOPMENT_PHASES.md)

Các báo cáo Phase 0–10 lưu lịch sử thiết kế/nghiệm thu tại thời điểm thực hiện. Hướng dẫn chức năng hiện tại được ưu tiên khi có thay đổi sau các phase.
