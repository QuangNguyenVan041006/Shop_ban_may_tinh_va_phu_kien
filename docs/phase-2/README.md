# Phase 2 — Backend và database

Trạng thái: **hoàn thành nền backend của Phase 2**. Đã áp dụng migration trên PostgreSQL thật, kiểm tra database test tạo từ đầu và chạy lại trên database đã migrate. Kết quả: 8 unit test backend, 12 integration test PostgreSQL và 20 test regression frontend đã qua.

## 1. Thành phần đã triển khai

- Express 5, ES modules; tách app và server để test không tự mở cổng.
- Prisma Client/CLI/adapter PostgreSQL cùng phiên bản 7.10.1; pg làm driver.
- PostgreSQL 17 chạy bằng Docker Compose, image khóa digest trong compose.yaml.
- Schema 30 model cho tài khoản/quyền/session, địa chỉ, catalog/SKU/thông số/bundle, giỏ/quote/order, kho/reservation/movement, outbox/audit/idempotency và rate limit.
- Migration SQL có FK, unique index, partial index giỏ active, check tiền/số lượng/tồn và trigger chống category cycle/bundle lồng hoặc trừ kho bundle.
- Seed development có thể chạy lại: tạo quyền/role, catalog mẫu dạng draft, SKU chưa active và kho thử nghiệm tồn 0. Không nhập toàn bộ 111 sản phẩm clone làm hàng thật; không tạo admin mặc định.
- Lệnh tạo owner riêng, băm mật khẩu bằng scrypt + salt ngẫu nhiên; không in mật khẩu, không sửa/tăng quyền tài khoản đã tồn tại.
- Config fail-fast bằng Zod; `.env.example` backend tách khỏi cấu hình trình duyệt.
- JSON limit mặc định 64kb, validation/pagination chuẩn, JSON/error response thống nhất.
- Request ID do server cấp, log JSON không ghi body/query/cookie; redaction cho trường nhạy cảm.
- Helmet, CORS allowlist, kiểm tra Origin và giới hạn request lưu PostgreSQL dùng chung giữa các instance.
- Session token/CSRF lưu hash, cookie HttpOnly/SameSite, Secure + __Host prefix ở production; middleware kiểm tra phiên, CSRF và permission sẵn sàng cho Phase 4.
- Health/readiness và graceful shutdown; Vite proxy `/api` tới backend.
- [OpenAPI máy đọc](openapi.json) chỉ mô tả endpoint đã có.

## 2. Khởi tạo trên máy mới

Yêu cầu Node trong dòng 24 LTS phù hợp hoặc 26 LTS, Docker Desktop đang chạy. Phiên bản đã kiểm tra trên máy hiện tại: Node 26.12.0, Prisma 7.10.1, Express 5.3.0, pg 8.23.1.

```sh
npm install
npm run setup:backend
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:all
```

- Frontend mặc định: http://localhost:5173
- Backend: http://127.0.0.1:3001
- Liveness: http://127.0.0.1:3001/api/v1/health
- Readiness: http://127.0.0.1:3001/api/v1/health/ready
- Qua proxy frontend: http://localhost:5173/api/v1/health

`setup:backend` tạo `src/backend/.env` được Git bỏ qua, với password PostgreSQL và session secret ngẫu nhiên. Nếu file đã tồn tại thì giữ nguyên. Cấu hình backend không được đặt vào biến VITE.

PostgreSQL local chỉ bind `127.0.0.1:15432`, dữ liệu nằm ở named volume. Cổng 55432 trên máy hiện tại bị Windows chặn nên cấu hình mặc định dùng 15432. Không chạy lệnh xóa volume khi muốn giữ dữ liệu.

Nếu đã chạy frontend/backend ở terminal khác, dừng instance trùng cổng trước khi dùng dev:all. `npm run dev` cũ vẫn chỉ chạy frontend như trước.

## 3. Các lệnh

| Lệnh                                            | Chức năng                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev` / `dev:frontend`                  | Vite frontend                                                      |
| `npm run dev:backend`                           | Backend có watch                                                   |
| `npm run dev:all`                               | Chạy hai phía, dừng tiến trình còn lại khi một phía kết thúc       |
| `npm run start:backend`                         | Backend không watch                                                |
| `npm run db:validate` / `db:generate`           | Validate schema/generate Prisma Client                             |
| `npm run db:up` / `db:down`                     | Chạy/dừng database local; down giữ named volume                    |
| `npm run db:migrate`                            | Áp dụng migration đã commit bằng migrate deploy                    |
| `npm run db:migrate:dev -- --name ten_thay_doi` | Tạo migration mới trong development; không dùng cho production     |
| `npm run db:seed`                               | Seed dev/test; bị từ chối nếu NODE_ENV không phải development/test |
| `npm run create:admin`                          | Tạo owner bằng thông tin được cấp rõ ràng                          |
| `npm run db:cleanup`                            | Xóa session/rate-limit bucket đã hết hạn                           |
| `npm run test:backend`                          | Unit test không cần PostgreSQL                                     |
| `npm run test:backend:integration`              | Tạo/migrate database test riêng, chạy integration                  |
| `npm run test:frontend`                         | Build và regression frontend                                       |

## 4. Tạo tài khoản quản trị

Không có tài khoản hoặc mật khẩu mặc định. Cấp các biến sau ở môi trường backend local (file ignored hoặc biến môi trường terminal), rồi chạy `npm run create:admin`:

```dotenv
ADMIN_EMAIL=<email quản trị thực tế>
ADMIN_NAME=<tên người quản trị>
ADMIN_PASSWORD=<mật khẩu riêng tối thiểu 16 ký tự>
```

Sau khi tạo, gỡ ADMIN_PASSWORD khỏi file/môi trường. Không đưa mật khẩu vào argv, Git hoặc chat. Lệnh từ chối nếu email đã tồn tại và không tự reset mật khẩu hoặc nâng quyền của tài khoản cũ. Chỉ cấp quyền owner cho người có trách nhiệm quản trị.

Lệnh này tạo dữ liệu tài khoản/quyền. API đăng nhập/register/đổi mật khẩu chưa triển khai, thuộc Phase 4; không có đường đăng nhập giả để bỏ qua xác thực.

## 5. Endpoint thực tế

| Method/path                | Hành vi                                                          |
| -------------------------- | ---------------------------------------------------------------- |
| `GET /api/v1/health`       | 200 `{data:{status:"ok"}}`; không query DB                       |
| `GET /api/v1/health/ready` | 200 khi DB trả lời; 503 khi chưa sẵn sàng                        |
| `GET /api/v1/auth/csrf`    | Tạo/tái sử dụng guest session và trả CSRF token                  |
| `GET /api/v1/auth/me`      | Trả public profile/quyền khi có user session hợp lệ; còn lại 401 |

API chưa triển khai trả 404 theo envelope chuẩn, không trả thành công giả. Phase 3 sẽ thêm API catalog; Phase 4 thêm vòng đời tài khoản; Phase 5 thực thi giỏ/quote/order và giữ kho.

Response lỗi gồm code, message, requestId; field validation khi có. Không trả stack, SQL, DSN hoặc passwordHash cho client. Readiness lỗi không lộ địa chỉ database.

Rate limit hiện tại: nhóm auth 30 request/phút/IP, API khác 300; health không giới hạn để giám sát. Bucket dùng PostgreSQL nên chia sẻ giữa instance; cần lịch chạy cleanup trong vận hành. Thông số cần điều chỉnh theo tải và hạ tầng trước production. TRUST_PROXY_HOPS mặc định 0, chỉ đặt đúng số hop proxy đã kiểm soát; không tin toàn bộ X-Forwarded-For.

## 6. Migration và bất biến dữ liệu

Migration `202612170001_initial` đã chạy ở pcshop_dev và pcshop_test. Chạy deploy lần nữa báo không còn migration chờ áp dụng. Không sửa migration đã deploy; thay đổi tiếp theo tạo migration mới.

Các check/index/trigger quan trọng:

- Giá/tiền trong giới hạn số nguyên an toàn API, không âm; compareAtPrice không thấp hơn giá bán.
- onHand >= reserved >= 0; version dương; số lượng giỏ/reservation/component dương.
- Một cart active cho mỗi user hoặc guest hash; chủ cart là đúng một trong hai loại.
- ProductImage gắn SKU phải thuộc đúng product qua FK kép.
- Category không tự tham chiếu/chu trình; bundle chỉ gồm SKU stocked, không có inventory balance riêng; kind SKU không bị đổi sau tạo.
- Tổng đơn/dòng đơn thỏa công thức tiền tại mức row; bất biến giữa nhiều dòng/giữ kho/hoàn tiền còn phải thực thi qua transaction nghiệp vụ ở Phase 5/8.

Seed không có reset kho hoặc update giá sản phẩm đã tồn tại. Database test có thể có dữ liệu thử, tách hoàn toàn database dev.

## 7. Kiểm thử đã qua

- **8 unit test:** config fail-fast, URL/CORS, pagination, serialize bigint, che log, scrypt, CSRF, chặn seed production, graceful shutdown chỉ disconnect một lần.
- **12 integration test PostgreSQL:** migration mới và chạy lại; health/readiness, JSON/body limit/404, CORS, session/CSRF đa tab, block/revoke user, quyền owner so với khách, seed lặp, constraint kho/giá/cart, category/bundle, create-admin và rate limit giữa hai app instance.
- **20 frontend test:** giữ được các luồng và responsive sau khi cài backend/proxy.
- **Smoke thật:** gọi trực tiếp health/readiness và gọi health qua Vite proxy đều thành công.

Integration runner yêu cầu TEST_DATABASE_URL local, tên kết thúc `_test`, khác DATABASE_URL. Runner tạo database test nếu chưa có, áp dụng migrate deploy và không drop/reset database dev. Test dùng ID ngẫu nhiên, có thể chạy lại trên database test đã tồn tại.

## 8. Dependency và giới hạn đã biết

Snapshot npm audit tại thời điểm nghiệm thu: 5 cảnh báo (1 moderate, 4 high). Có chuỗi dependency Prisma CLI → @prisma/config → effect 3.20.0 và React Router 6 của frontend. Chưa có bản vá effect cùng major tương thích được registry cung cấp; npm đề xuất downgrade Prisma major hoặc nâng router major. Không dùng audit fix --force để tự hạ Prisma hay nâng frontend ngoài phạm vi kiểm tra.

Các cảnh báo này chưa được tuyên bố đã khắc phục. Cần xử lý trong nhánh cập nhật dependency, chạy lại test và kiểm tra audit trước production; CLI/migration không được mở thành endpoint nhận dữ liệu tùy ý. Đây không phải chứng nhận hệ thống đã đủ điều kiện ra mắt.

Docker Compose hiện chỉ dành cho development; production cần tài khoản DB ít quyền cho app, role migration riêng, credential/backup/network/TLS và quy trình deploy phù hợp. Login, OTP, provider, checkout nghiệp vụ, worker outbox đầy đủ chưa thuộc Phase 2.

## 9. Tài liệu tham chiếu

- [Express error handling](https://expressjs.com/en/guide/error-handling/)
- [Prisma system requirements](https://www.prisma.io/docs/orm/reference/system-requirements)
- [Prisma connection pool/adapter](https://www.prisma.io/docs/orm/prisma-client/setup-and-configuration/databases-connections/connection-pool)
- [Node.js crypto](https://nodejs.org/api/crypto.html)
- [Thiết kế dữ liệu Phase 0](../phase-0/DATA_MODEL.md)
- [Hợp đồng frontend](../phase-1/FRONTEND_CONTRACT.md)

## Cập nhật sau Phase 3

Catalog và storefront đã dùng database qua API; frontend mặc định dùng API, chỉ dùng fixture khi bật mock rõ ràng trong dev. Xem [Phase 3](../phase-3/README.md) cho endpoint hiện tại, seed mẫu, OpenAPI tổng hợp và kiểm thử API thật. Các con số/trạng thái ở trên là nghiệm thu của phase này tại thời điểm hoàn thành.
