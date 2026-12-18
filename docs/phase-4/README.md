# Phase 4 — Tài khoản và phân quyền

Đã triển khai và kiểm thử phần ứng dụng của Phase 4: tài khoản thật trên PostgreSQL, phiên cookie, hồ sơ/địa chỉ, phân quyền nhân viên và tra cứu đơn có xác minh. **Chưa cấu hình nhà cung cấp email/SMS**: thông báo được xếp vào outbox mã hóa, chưa được gửi tới khách. Cần nối và nghiệm thu kênh gửi trước khi đưa các luồng khôi phục/OTP ra kinh doanh.

## Chức năng

- Đăng ký, chuẩn hóa email, chống email trùng, mật khẩu scrypt có salt riêng; không nhận vai trò từ form đăng ký.
- Đăng nhập quay vòng session; phiên được lưu bằng HMAC, không lưu token thô. Refresh vẫn giữ phiên hợp lệ.
- Cookie HttpOnly, SameSite=Lax, Secure và tiền tố __Host- trong production; mọi mutation cần CSRF và kiểm tra Origin.
- Đăng xuất thu hồi session trong database, xóa cookie và quyền tra cứu đơn đang dùng. Có danh sách phiên và thu hồi từng phiên của chính mình.
- Phiên hết hạn, bị thu hồi, tài khoản bị khóa hoặc authVersion thay đổi không được chấp nhận.
- Hồ sơ chỉ sửa tên/điện thoại. Sổ địa chỉ thêm/sửa/xóa theo userId, trả 404 cho tài nguyên người khác. Tối đa 20 địa chỉ; tạo đồng thời được tuần tự hóa bằng khóa user.
- Khôi phục mật khẩu dùng token ngẫu nhiên 256 bit, hết hạn 30 phút, dùng một lần. Hai request đặt lại cùng token chỉ một request thành công. Đổi mật khẩu thu hồi mọi phiên và token khôi phục khác.
- Quên mật khẩu trả cùng nội dung/status cho email có/không tồn tại; có khoảng chờ tối thiểu 350–390 ms để giảm chênh lệch thời gian trong điều kiện bình thường.
- Quyền owner/admin/sales/warehouse/support được đọc từ database. Khách hàng không có quyền nhân viên mặc định. API và giao diện quản trị đều chặn người không có quyền.
- Owner xem danh sách tài khoản có phân trang, đổi vai trò/khóa tài khoản, thu hồi phiên và ghi audit trong cùng transaction. Không tự đổi quyền/khóa mình; bảo vệ owner hoạt động cuối cùng bằng khóa transaction.
- Danh sách/chi tiết đơn chỉ trả về đơn của tài khoản; người khác nhận 404. Mã đơn + thông tin liên hệ không đủ để đọc đơn.
- Tra cứu khách tạo challenge có phản hồi chung, OTP 6 số, hết hạn 10 phút, tối đa 5 lần thử; xác minh thành công tạo cookie đọc đúng một đơn trong 15 phút. Không trả OTP trong API.
- Liên kết đơn chỉ được khi đã đăng nhập, có grant còn hạn, đơn chưa thuộc tài khoản nào và OTP đã chứng minh email trùng email tài khoản. OTP qua điện thoại chỉ cho đọc, không tự gắn đơn dựa trên số điện thoại chưa xác minh của hồ sơ.
- Frontend có trạng thái chờ/lỗi/thử lại, link quên mật khẩu, form đặt lại mật khẩu, địa chỉ, phiên và quản lý quyền. Không lưu mật khẩu/session token vào localStorage.

## Ranh giới với Phase 5

Checkout hiện có giao diện cho khách không đăng nhập. Phase 4 không thêm transaction tạo giỏ, báo giá hoặc đặt COD: các nghiệp vụ này thuộc Phase 5. Đơn dùng trong kiểm thử được tạo bằng fixture trên database test, không phải đơn kinh doanh.

`cart-ownership-service.js` cung cấp chính sách kiểm tra chủ giỏ cho Phase 5: userId với tài khoản, tokenHash của phiên guest với guestOwnerHash; không cho truy cập chỉ bằng cartId. Đã kiểm thử hai tài khoản và hai bằng chứng guest khác nhau. Các mutation giỏ ở Phase 5 phải gọi helper này sau `sessions.find`, đồng thời kiểm tra version/giá/tồn. Giỏ khách cũ không được tự chuyển sang tài khoản khi login; chính sách gộp giỏ phải được triển khai và nghiệm thu trong Phase 5.

## API

Tiền tố `/api/v1`. [OpenAPI tổng hợp hiện tại](openapi.json).

| API                                                          | Điều kiện                                             |
| ------------------------------------------------------------ | ----------------------------------------------------- |
| POST /auth/register, /auth/login                             | Cookie guest + CSRF; dữ liệu strict, giới hạn thử     |
| GET/PATCH /auth/me                                           | Phiên user; PATCH cần CSRF                            |
| POST /auth/logout                                            | Phiên user + CSRF                                     |
| GET /auth/sessions; DELETE /auth/sessions/:id                | Phiên user, chỉ phiên của mình; DELETE cần CSRF       |
| POST /auth/forgot-password, /auth/reset-password             | Cookie + CSRF; token chỉ dùng một lần                 |
| GET/POST /addresses; PATCH/DELETE /addresses/:id             | Phiên user, lọc userId; mutation cần CSRF             |
| GET /orders                                                  | Phiên user, page/pageSize, chỉ đơn của mình           |
| GET /orders/:id                                              | Phiên chủ đơn hoặc cookie grant đúng đơn              |
| POST /guest-order-access/request, /guest-order-access/verify | Cookie + CSRF; không tiết lộ thông tin trước xác minh |
| POST /orders/:id/claim                                       | User + CSRF + grant đã xác minh email phù hợp         |
| GET /admin/access                                            | Có ít nhất một quyền nhân viên                        |
| GET /admin/users, /admin/roles; PATCH /admin/users/:id       | users.manage; PATCH cần CSRF                          |

Mọi API trả `{data}` hoặc `{error:{code,message,fields?,requestId}}`; danh sách đơn/tài khoản có `meta`. Không trả passwordHash, tokenHash, csrfHash. CSRF lấy từ GET /auth/csrf, lấy lại sau login/logout. Session TTL theo SESSION_TTL_SECONDS (mặc định 24 giờ), không gia hạn vô hạn khi refresh.

Giới hạn bổ sung lưu chung trong PostgreSQL: đăng ký 10/IP/giờ, login 15/email/15 phút (gồm cả email không tồn tại), khôi phục 3/email/giờ, yêu cầu OTP 5/IP và 5/liên hệ/15 phút. Vẫn áp dụng giới hạn toàn cục Phase 2. Không lấy IP từ X-Forwarded-For nếu chưa cấu hình trusted proxy.

## Migration và tổ chức file

- `202612170003_accounts`: authVersion, AccountToken và OrderChallenge.
- `202612170004_account_constraints`: ràng buộc version, mục đích token, hạn dùng và số lần thử.
- `routes/authentication.js`: đăng nhập, hồ sơ, reset và phiên.
- `routes/addresses.js`: địa chỉ; `routes/customer-orders.js`: đọc/xác minh/liên kết đơn.
- `routes/admin-accounts.js`: kiểm soát quyền và tài khoản nhân viên.
- `routes/account-context.js`, `validators/account.js`, `services/account-service.js`: phần dùng chung.
- `components/account`: AddressBook, SessionList, UserManagement; các page điều phối giao diện.

Không sửa migration Phase 2/3 đã áp dụng. `npm run db:migrate` nâng database hiện có, không reset dữ liệu. `npm run db:cleanup` dọn session, bộ đếm, account token và challenge hết hạn.

## Outbox và vận hành

Các event `account.password-reset`, `account.password-changed`, `order.access-code` được lưu bằng AES-256-GCM, khóa dẫn xuất tách miền từ SESSION_SECRET. Token/OTP không xuất hiện trong API response hoặc log request. URL reset lấy từ APP_ORIGIN đã kiểm tra, không lấy Host do client gửi.

Chưa có worker gửi thông báo hay credential nhà cung cấp. E2E giải mã outbox trong tiến trình test để mô phỏng kênh nhận, không gửi email/SMS ra ngoài. CLI `npm run notifications:preview -- EVENT_UUID` chỉ cho phép development/test với database local; chỉ dùng trên máy phát triển để xem một event theo ID. Không chạy hoặc expose CLI này trên production.

Trước khi mở bán cần cấu hình kênh email và SMS, worker có retry/idempotency, kiểm tra token còn hạn trước gửi, kiểm thử gửi/nhận thực tế và cảnh báo outbox tồn đọng. Backup SESSION_SECRET an toàn; đổi secret làm mất hiệu lực token/phiên và không giải mã được payload cũ. Không đưa credential vào Git.

Tạo owner thật bằng CLI được mô tả tại [Phase 2](../phase-2/README.md), không seed tài khoản/mật khẩu mặc định. Danh sách user chỉ owner có users.manage đọc được; không cấp quyền bằng sửa frontend.

## Kiểm thử

```sh
npm run db:validate
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
```

Kết quả: **13 unit + 35 integration PostgreSQL + 20 regression frontend + 16 E2E API thật trên desktop/mobile = 84 kiểm thử**. Build production thành công. Bộ test chỉ dùng database local `_test` riêng; không drop/reset database dev. E2E xóa bộ đếm giới hạn trong database test giữa các bài để các ca độc lập không dùng chung quota IP; không nới rate limit của ứng dụng.

Các ca mới bao gồm email trùng/role injection, sai mật khẩu/throttle, CSRF, phiên hết hạn/khóa/thu hồi, sở hữu địa chỉ/giỏ/đơn, admin bị chặn, đổi role thu hồi phiên, token reset đồng thời và dùng lại, OTP sai/quá số lần/hết hạn grant, liên kết đơn đúng email, mã hóa payload bị sửa.

Nguồn tham khảo quyết định bảo mật: [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html), [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Các cảnh báo dependency Phase 2/3 vẫn cần xử lý trước production; hoàn thành Phase 4 chưa đồng nghĩa website sẵn sàng mở bán.
