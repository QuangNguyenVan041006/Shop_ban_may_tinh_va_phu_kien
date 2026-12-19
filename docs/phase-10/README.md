# Phase 10 — Nghiệm thu và vận hành local

Phạm vi được chủ dự án chốt: **chỉ chạy local**, đo ở mức **50 người truy cập đồng thời**. Không cấu hình VPS/domain, không phát hành công khai, không bật SePay/Resend/Viettel Post thật. Frontend dev vẫn tại `http://localhost:5173`, backend dev `http://127.0.0.1:3001`. Dữ liệu dev và tài khoản hiện có giữ nguyên.

Kết quả nghiệm thu: **216 test qua** (39 unit, 111 integration PostgreSQL, 20 regression frontend, 40 catalog E2E, 6 Docker HTTPS desktop/mobile). Lint/schema/build/ngân sách bundle đạt; dependency audit toàn bộ và runtime đều 0 lỗ hổng ở thời điểm kiểm tra. Pipeline local đầy đủ đã chạy qua; ca ma trận quyền bổ sung được kiểm lại bằng bộ operations integration. Main JS khoảng 78,6 kB gzip. Báo cáo và backup thực tế nằm trong `.backend-data`, không commit credential/dump lên Git.

## Một lệnh kiểm tra dự án

```sh
npm ci
npm run db:generate
npm run verify:local
```

`verify:local` chạy tuần tự: ESLint → audit → schema → unit → integration PostgreSQL → build → ngân sách bundle/kiểm secret → regression frontend → E2E API thật desktop/mobile. Kết quả lưu `.backend-data/verification-result.json`. Cần Docker database dev hoạt động, backend `.env` và `TEST_DATABASE_URL` local `_test` như setup ban đầu; Edge trên Windows, Chromium/Playwright trên Linux. Hai bộ integration và E2E dùng chung database test nên không chạy đồng thời. Dùng một worker frontend để tránh tranh focus bàn phím trên Windows. Không có workflow deploy hoặc publish lên dịch vụ bên ngoài.

Đã bổ sung bảo vệ log: ghi route template, không ghi token chia sẻ trong URL. Ops chỉ trả aggregate, dùng bearer token riêng, không trả thông tin khách/tiền/ngân hàng/secret. Secret backend không đưa vào `VITE_*`. Audit vá React Router lên 7.18.8 (React 18 được hỗ trợ) và override Effect 3.22.6 trong cùng major mà Prisma dùng; giữ Prisma 7.10.1, không ép downgrade/major chưa kiểm chứng.

## Bản build HTTPS riêng để nghiệm thu

```sh
npm run local:stage -- setup
npm run local:stage -- build
npm run local:stage -- up
npm run local:stage -- fixtures
npm run test:local
npm run local:isolation
npm run local:load
npm run local:stage -- monitor
```

- Đây là stack Docker **khác** với database dev/test: project `pcshop-phase10-local`, database/ảnh/Caddy volumes riêng. Chỉ web mở `127.0.0.1:8443`; API và database không publish cổng host. Không dùng `0.0.0.0` để mở LAN/Internet.
- Mở `https://localhost:8443`. Caddy dùng chứng chỉ nội bộ; trình duyệt có thể cảnh báo chứng chỉ local. Không tự cài CA vào máy. Bộ test chỉ bỏ kiểm CA cho đúng origin localhost này; không tắt kiểm TLS toàn bộ ứng dụng/máy.
- Dùng bản frontend build và backend `NODE_ENV=production` để kiểm secure cookie `__Host-*`, CSRF, origin, proxy, CSP, cache, tải chunk và ảnh. Giữ HashRouter; static server trả 404 cho file không tồn tại, không che lỗi file bằng HTML fallback.
- Mỗi image có digest base cố định, API chạy user node không phải root, filesystem root read-only, media volume riêng, drop capabilities. PostgreSQL owner chỉ dùng migration; API dùng `pcshop_app` không có quyền tạo schema hoặc sửa bảng lịch sử migration.
- Credential ngẫu nhiên nằm trong `.backend-data/local-stage/secrets`, mount bằng Docker secrets và đọc `*_FILE`. Không commit các file này. Setup lặp giữ nguyên key/password. `.dockerignore` loại `.env`, `.git`, dữ liệu, backup và secrets khỏi build context.
- `fixtures` là thao tác rõ ràng cho **database kiểm thử riêng**, chỉ chạy trong container với origin/hostname local đã chặn: tạo 20 sản phẩm và kho tổng hợp, owner `owner@local.invalid`, chính sách COD kiểm thử; không đọc/copy hàng, giá, tài khoản hay secret dev. Mật khẩu owner nằm trong file `secrets/acceptance-password`, không in ra log. Fixture không ghi đè số lượng/giá đã có khi gọi lại.
- Staging mặc định tạm dừng nhận đơn mới; `fixtures` bật COD trong stack kiểm thử này. Thanh toán, email và hãng thật vẫn tắt. Dừng nhận đơn bằng `SHOP_CHECKOUT_ENABLED=false` trong compose.env rồi `local:stage -- up`. Quote mới và order mới trả `CHECKOUT_PAUSED`; replay đơn đã commit với cùng key/body vẫn trả đúng đơn cũ. Webhook tiền về/hoàn tiền/tra cứu đơn cũ không bị chặn theo flag này.
- Caddy chặn `/api/v1/ops/*` ở cổng web. Chỉ lệnh monitor trong container có token đọc số liệu. Health/readiness công khai chỉ trả ok/ready, không lộ nội bộ.

## Backup và thực hành khôi phục

Sau `test:local` (có tạo ảnh và đơn COD kiểm thử), chạy:

```sh
npm run local:backup
npm run local:restore
npm run local:restore:check
```

Backup thực hiện với **stack kiểm chứng riêng**, không tự dừng/backup/restore database dev của bạn:

1. Dừng API staging trong thời gian ngắn để chụp database và ảnh nhất quán; vẫn giữ database. `finally` bật lại API.
2. `pg_dump -Fc --no-owner --no-acl`, tar ảnh volume, gom các file secret cần khôi phục. Stream binary qua Node, không dùng PowerShell text redirection cho dump.
3. Từng artifact mã hóa AES-256-GCM, nonce ngẫu nhiên và AAD riêng theo tên artifact; manifest có HMAC và checksum. Backup lưu `.backend-data/local-backups/<id>`. Khóa giải mã **tách ngoài backup** tại `.backend-data/local-stage/backup-key`; mất khóa thì không giải mã được. Cần giữ cả backup và bản sao khóa ở vị trí an toàn; không đưa vào Git. Mode 0600 trên POSIX không thay thế ACL Windows.
4. Restore xác thực manifest, kiểm checksum/tag trước khi dùng dữ liệu; luôn tạo project/volume mới `pcshop-restore-*`, cổng `127.0.0.1:18443`, không restore đè nguồn. PostgreSQL role mới được tạo từ các secret đã khôi phục; API giữ `SESSION_SECRET` để đọc lại cấu hình SePay đã mã hóa.
5. So sánh số lượng bảng nghiệp vụ, checksum từng ảnh, tồn không âm và giải mã cấu hình thanh toán trước khi khởi động worker. Plaintext tạm được xóa trong `finally`; nếu máy mất điện giữa chừng, kiểm thư mục restore `.backend-data/local-restore-*` và bảo vệ/xóa file `.plain` còn sót sau khi chắc chắn không đang chạy tác vụ.
6. Proof ghi trong `.backend-data/local-restore-*/proof.json`, đường dẫn env restore mới ghi ở `local-backups/latest-restore`. Bản phục hồi `https://localhost:18443` tạm dừng checkout; không tự gửi thông báo hoặc mở thanh toán. Kiểm nghiệm chỉ trên bản restore mới, source volumes giữ nguyên.

Không chạy hai lần restore đồng thời vì cùng cổng 18443. Dừng project restore cũ trước khi diễn tập lại, giữ volume cho đến khi đã đối chiếu. **Không dùng `docker compose down -v` hoặc xóa volume khi đang cần dữ liệu.** Dừng staging bằng `npm run local:stage -- stop` sẽ giữ dữ liệu.

Cookie cùng hostname không tách theo cổng: nếu xem cả staging 8443 và restore 18443, dùng cửa sổ/profile trình duyệt riêng cho bản restore để tránh cookie phiên ghi đè lẫn nhau. Bộ kiểm tra restore dùng cookie context riêng. Để dừng bản restore sau khi đối chiếu (PowerShell):

```powershell
$restoreEnvFile = (Get-Content .backend-data/local-backups/latest-restore -Raw).Trim()
docker compose --env-file $restoreEnvFile -f deploy/compose.local.yaml stop
```

## Theo dõi và rollback local

`npm run local:stage -- monitor` trả readiness và các số hàng chờ; exit 0 healthy, 2 cần kiểm tra, 1 không kết nối được. Không gửi Slack/email hay cảnh báo ra ngoài. Ops theo dõi email pending/failed/unknown, giao dịch ngân hàng chưa xử lý, đơn hết hạn còn pending và webhook hãng bị treo. Prometheus text `/api/v1/ops/metrics` có counter status/histogram latency/RSS/uptime, không gắn label theo khách/URL; counter reset khi restart và không phải hệ giám sát lưu lịch sử.

Log Docker giới hạn 10 MB × 5 file mỗi container; dùng `docker compose --env-file .backend-data/local-stage/compose.env -f deploy/compose.local.yaml logs --tail 100 api` để xem mã lỗi/request ID. Không ghi body/password/API token/OTP/share token; không bật debug dump request. Monitor chạy theo nhu cầu trên máy local; có thể cấu hình Task Scheduler riêng nếu sau này cần chạy liên tục.

Rollback ứng dụng: giữ image ID/tag của lần đang chạy trước khi build bản mới, kiểm migration tương thích, đổi image references rồi khởi động API/web lại. Migration chỉ dùng `migrate deploy`, không `migrate reset` hay tự chạy down SQL. Nếu cần quay về schema/data cũ, dùng restore sang project mới rồi nghiệm thu ở đó; không ghi đè database đang hoạt động. Không xoay `SESSION_SECRET` tùy tiện vì còn mã hóa credential/outbox. Trước mỗi đổi dependency, chạy lại `verify:local`; không dùng `npm audit fix --force` mù.

## Tải, giao diện và phạm vi còn lại

Kết quả đo local ngày 19/12/2026 (giờ Việt Nam): 50 virtual visitor, 150 request đọc catalog trong 1.104 ms, 150 HTTP 200, 0 lỗi; p50 280 ms, p95 515 ms, p99 542 ms. Máy Windows, i7-12650H, 16 logical CPU, RAM 16 GB. Bản khôi phục đã đối chiếu 20 sản phẩm/SKU/tồn, 2 đơn và các dòng/reservation/movement tương ứng, 1 ảnh upload đúng checksum và cấu hình mã hóa; đăng nhập owner qua HTTPS ở cổng 18443 thành công. `local:isolation` xác nhận non-root/read-only, role DB hạn chế, không có `.env` trong image và không publish API/database.

`local:load` chỉ cho `https://localhost:8443`: 50 virtual visitor đồng thời, mỗi visitor đọc storefront → danh sách → chi tiết, tổng 150 request. Báo p50/p95/p99, status/lỗi, phần cứng máy, thời gian; tiêu chí thử là không lỗi và p95 < 2 giây. Đây là **burst đọc catalog trên 20 sản phẩm tổng hợp**, không phải soak test hoặc 50 checkout/thanh toán đồng thời; cạnh tranh tồn và order trùng đã kiểm riêng bằng transaction tests. Chạy độc lập với các bộ browser/build để số đo có ý nghĩa; kết quả nằm `local-stage/load-report.json`. Rate limit cùng IP vẫn áp dụng, không tắt để làm đẹp kết quả; đợi cửa sổ phút mới nếu tự chạy tải nhiều lần.

Bundle chính có ngân sách 100 KiB gzip, từng JS chunk ≤ 200 KiB gzip; Build PC, account, checkout, đơn và admin tải theo route. Route boundary có nút tải lại khi chunk/runtime lỗi; title/description cập nhật theo màn hình/sản phẩm/bài viết. Build kiểm không chứa secret môi trường backend. Chạy local nên robots/Caddy để noindex, không làm sitemap/index SEO sản phẩm; nếu sau này mở web public mới cần đánh giá SSR/prerender cho HashRouter thay vì giả rằng đổi title là đủ SEO.

Chưa thuộc nghiệm thu local: VPS/domain/TLS công khai, CI cloud, monitoring 24/7, SEO index public, đánh giá dữ liệu hàng/chính sách/ảnh thật, lắp thử cấu hình thật, tài khoản merchant SePay/Viettel Post/Resend và gửi tiền/email thật. Không đánh dấu các phần này đã hoàn tất chỉ vì test local pass.

Nguồn cấu hình: [Docker Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/), [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy), [ESLint config](https://eslint.org/docs/latest/use/configure/configuration-files). [OpenAPI](openapi.json) tạo lại bằng `node scripts/generate-phase10-openapi.js`.

## Bổ sung quản lý mật khẩu

Trang Tài khoản có mục **Đổi mật khẩu**: nhập mật khẩu hiện tại, mật khẩu mới (tối thiểu 6 ký tự) và nhập lại mật khẩu mới. `POST /auth/change-password` yêu cầu phiên đăng nhập và CSRF, kiểm tra mật khẩu hiện tại, xác nhận khớp và mật khẩu mới khác mật khẩu cũ; giới hạn 5 lần thử/tài khoản trong cửa sổ 15 phút. Đổi thành công thu hồi mọi phiên và token khôi phục chưa dùng, xóa cookie hiện tại, ghi audit và xếp thông báo vào outbox; khách đăng nhập lại bằng mật khẩu mới. Không ghi mật khẩu vào nhật ký.

Đăng ký yêu cầu ô **Nhập lại mật khẩu** trên giao diện; xác nhận sai bị chặn trước khi gửi. API cũng kiểm tra `confirmPassword` khi trường này được gửi và vẫn hỗ trợ client cũ chưa gửi trường đó.
