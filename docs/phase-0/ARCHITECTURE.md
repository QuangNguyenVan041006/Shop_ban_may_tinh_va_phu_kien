# Kiến trúc kỹ thuật

## 1. Quyết định

| Thành phần | Quyết định | Lý do |
| --- | --- | --- |
| Frontend | Giữ React + Vite + Tailwind | Tái sử dụng giao diện đã tách component |
| Backend | Node.js + Express, ES modules | Cùng hệ JavaScript với dự án; chủ dự án đã chọn |
| Database | PostgreSQL | Quan hệ, constraint và transaction cho đơn/kho |
| Truy cập dữ liệu | Prisma | Schema/migration có phiên bản, truy cập dữ liệu thống nhất |
| Xác thực | Session server, cookie HttpOnly | Thu hồi phiên tập trung, hạn chế lộ token qua JavaScript |
| API | JSON REST `/api/v1` | Hợp đồng ổn định giữa hai phía |
| Lưu ảnh | Storage adapter: local khi dev, object storage khi production | Không mất upload khi redeploy frontend |
| Tác vụ nền | Worker + outbox trong PostgreSQL | Retry email, expire giữ hàng, đồng bộ provider có ghi nhận bền vững |

Thiết kế backend theo module trong một ứng dụng; chưa cần tách microservice. Không thêm Redis hoặc message broker khi chưa có nhu cầu đã đo. Chọn runtime production trong dòng LTS được phiên bản Prisma sử dụng hỗ trợ; kiểm tra và khóa phiên bản cụ thể ở phase 2. Node đang cài trên máy không tự động trở thành runtime production.

Nguồn kiểm tra trước khi chọn phiên bản: [Node release](https://nodejs.org/en/about/previous-releases), [Express installation](https://expressjs.com/en/starter/installing/), [Prisma system requirements](https://www.prisma.io/docs/orm/reference/system-requirements). Express 5 yêu cầu Node 18 trở lên, nhưng phải lấy giao của yêu cầu Express, Prisma và vòng đời Node, không chỉ dựa vào minimum của Express.

## 2. Luồng hệ thống

```mermaid
flowchart LR
  Customer[Khách/nhân viên] --> Frontend[React storefront và admin]
  Frontend --> Proxy[HTTPS reverse proxy]
  Proxy --> API[Express API]
  API --> DB[(PostgreSQL)]
  API --> Storage[Lưu ảnh]
  DB --> Worker[Worker outbox / lịch tác vụ]
  Worker --> Providers[Thanh toán / vận chuyển / email]
  Providers --> Webhook[Webhook xác minh]
  Webhook --> API
```

Production phục vụ frontend và API cùng origin khi có thể: `/` cho giao diện, `/api/v1` cho API. Dev Vite proxy API tới server riêng. CORS chỉ mở origin cấu hình khi thực sự cần khác origin; không dùng wildcard cùng credential.

## 3. Ranh giới module

- `catalog`: danh mục, thương hiệu, Product, SKU, specification, bundle.
- `identity`: user, role/permission, session, địa chỉ, xác minh khách.
- `cart`: giỏ khách/tài khoản, hợp nhất và version.
- `pricing`: tính tiền/ưu đãi, phí giao và quote.
- `orders`: snapshot, state machine, idempotency.
- `inventory`: số dư kho, reservation, movement, serial.
- `payments`, `shipping`: adapter nhà cung cấp, event và đối soát.
- `after-sales`: trả hàng, bảo hành, quyết định hoàn tiền.
- `content`: banner, bài viết, nội dung chính sách.
- `engagement`: đánh giá, yêu thích, cấu hình PC.
- `operations`: outbox, audit, health và cấu hình cửa hàng.

Controller nhận/validate request, gọi service và trả response. Quyền và bất biến nghiệp vụ phải kiểm tra trên server; service nghiệp vụ không phụ thuộc trực tiếp request/response Express. Repository/Prisma chỉ truy cập qua transaction context khi nghiệp vụ yêu cầu atomicity.

## 4. Phiên, quyền và dữ liệu

Cookie session production có Secure, HttpOnly, SameSite phù hợp luồng cùng origin, Path giới hạn phù hợp. Lưu hash session token trong database, có expiresAt/revokedAt và rotate khi đăng nhập/đổi quyền. Không lưu access token trong localStorage.

Mọi mutation dùng cookie xác thực phải kiểm tra CSRF token và origin, kể cả luồng phiên khách; webhook dùng xác minh provider riêng. Tài khoản sai quyền trả 403; tài nguyên riêng của người khác trả 404 để không xác nhận sự tồn tại. Rate limit theo luồng nhạy cảm và dùng kho trạng thái chia sẻ khi chạy nhiều instance.

Mật khẩu dùng thuật toán băm mật khẩu phù hợp được chọn ở phase 4. OTP/token reset lưu hash, có hạn, giới hạn thử, tiêu thụ atomically. Nhân viên không dùng chung tài khoản. Khóa/quyền thay đổi phải làm mất hiệu lực phiên phù hợp.

## 5. Tính nhất quán và tích hợp

- Không gọi dịch vụ bên ngoài khi đang giữ khóa transaction database.
- Outbox được ghi cùng transaction thay đổi nghiệp vụ; worker retry có backoff, giới hạn thử và hàng lỗi để người vận hành xử lý.
- Worker claim job an toàn khi nhiều tiến trình; chỉ đánh dấu hoàn tất sau khi biết kết quả. Provider cần idempotency hoặc bước tra cứu bù.
- Transaction khóa tồn theo thứ tự ổn định; retry deadlock/serialization có giới hạn với idempotency.
- Không dùng một biến Boolean chung cho trạng thái thanh toán và giao hàng.
- Metrics tối thiểu: lỗi/timing request, checkout thất bại, reservation quá hạn, job lỗi và webhook cần đối soát.

## 6. Môi trường và phát hành

Development có database và dữ liệu seed riêng. Staging dùng sandbox của provider; production dùng dữ liệu/credential riêng. Các khóa API, DATABASE_URL, session secrets nằm ở backend; `VITE_*` là cấu hình công khai, không chứa secret.

Biến môi trường dự kiến: `NODE_ENV`, `PORT`, `DATABASE_URL`, `APP_ORIGIN`, `SESSION_SECRET`, `STORAGE_DRIVER`, thông tin object storage/email/provider. Chỉ thêm khi module cần dùng và có validate tương ứng; không tạo file secret giả như credential đã hoạt động.

Migration chạy có kiểm soát trước khi chuyển traffic; thay đổi schema cần kế hoạch tương thích và phục hồi. Upload nằm ngoài `dist`. Backup database và object storage được thử phục hồi. Trạng thái đơn/kho phải đối soát sau sự cố.

## 7. Frontend và SEO

Phase 1 giữ router để tập trung trạng thái trang/form/API adapter. Trước phase 10 chọn giải pháp render cho catalog/product phục vụ SEO, canonical, metadata và sitemap. Đổi HashRouter sang BrowserRouter riêng lẻ không đủ để giải quyết SEO; nếu đổi phải cấu hình fallback và kiểm tra URL trực tiếp.

Không tự thay React/Vite hoặc nâng toàn bộ thư viện trong phase thiết kế. Phase 2 khóa dependency backend và cập nhật README theo phiên bản đã kiểm tra trên máy/CI.
