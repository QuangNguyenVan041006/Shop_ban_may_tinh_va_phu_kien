# Phase 8 — Thanh toán QR SePay và khuyến mãi

Đã triển khai phần ứng dụng theo yêu cầu: gọi API tạo ảnh QR theo đơn, tự nhận giao dịch SePay, xác nhận trên server, trang thanh toán tự cập nhật, quản trị đối soát/hoàn tiền và mã giảm giá. Có trang **Cài đặt thanh toán** để nhập API token, tài khoản nhận và secret webhook, không cần sửa frontend hoặc đưa secret vào Git.

**Chưa bật thanh toán thật.** Chủ dự án đã chọn SePay và chưa có tài khoản. Database dev không được nạp token hoặc tài khoản mẫu. Kiểm thử dùng giao dịch giả lập có xác thực và API response mock, không chuyển tiền thật, không thay thế nghiệm thu Test mode/Live bằng tài khoản của cửa hàng.

## 1. Cài đặt trên giao diện

Đăng nhập tài khoản owner, mở `/#/admin/payment-settings` hoặc **Quản trị → Cài đặt thanh toán**. Quyền server là `payments.configure`; mặc định chỉ owner có quyền này. Admin vận hành có quyền đối soát nhưng không đọc/sửa cấu hình credential.

Nhập:

| Trường | Cách dùng |
|---|---|
| Môi trường | Chọn Test mode trước; token thử và Live là hai bộ riêng |
| Mã ngân hàng tạo QR | Mã/BIN hợp lệ theo dịch vụ ảnh QR |
| Tên ngân hàng webhook | Khớp gateway/bank_brand_name của SePay, ví dụ ACB |
| Số tài khoản / tên chủ | Tài khoản cửa hàng đã liên kết SePay |
| Tiền tố chuyển khoản | 2–6 chữ cái, cấu hình tương ứng trên SePay; mã đơn có thêm phần ngẫu nhiên |
| Thời hạn giữ hàng | 300–3600 giây; mặc định biểu mẫu 900, chủ cửa hàng có thể chỉnh |
| API token SePay | Token API Access đúng môi trường, không phải secret webhook |
| Xác thực / secret webhook | Khuyến nghị HMAC-SHA256; API Key có thể chọn rõ ràng nếu tài khoản dùng kiểu này |

Lưu với lý do thay đổi. Secret đã có thì để trống để giữ nguyên; sau lưu các ô secret trở về trống. Nút **Kiểm tra kết nối đã lưu** gọi API danh sách tài khoản của SePay, chỉ trả tình trạng kết nối và có tìm thấy tài khoản hay không; không trả số dư hoặc token. Nếu tài khoản nằm ngoài trang đầu của danh sách, cần kiểm tra trực tiếp trên SePay.

Không tự coi nhập token là đã nghiệm thu. Kiểm tra cấu hình ngân hàng, khả năng nhận giao dịch, ảnh QR, webhook và giao dịch thử trước khi bật cho khách. Form có xác nhận khi bật. Tắt QR ngăn đơn QR mới, vẫn tiếp nhận webhook và đối soát cho đơn đã tạo. Không đổi ngân hàng/môi trường khi còn thanh toán đang chờ hoặc khoản thu có ngoại lệ chưa xử lý.

### Lưu secret

API token và secret webhook được mã hóa AES-256-GCM với nonce riêng, AAD cố định cho mục đích cài đặt thanh toán. Khóa dẫn xuất bằng HKDF từ `SESSION_SECRET`. API GET chỉ trả cấu hình công khai và cờ `hasApiToken`/`hasWebhookSecret`. Audit chỉ lưu cấu hình, người sửa, lý do và cờ secret đã đổi, không lưu secret nguyên văn.

Sao lưu `SESSION_SECRET` cùng quy trình khôi phục secret ở hạ tầng, không lưu trong Git. Đổi khóa môi trường làm ciphertext cũ không đọc được: trang cài đặt báo lỗi và cho owner nhập lại **cả hai** secret để khôi phục; không giả vờ credential vẫn hợp lệ. Có expectedVersion để không ghi đè cấu hình đang được người khác sửa.

## 2. Kết nối SePay

1. Tạo tài khoản SePay; bật Test mode, thêm tài khoản ngân hàng thử theo tài liệu của nhà cung cấp.
2. Tạo API token đúng môi trường và nhập vào trang cài đặt.
3. Tạo webhook JSON, nhận **tiền vào và tiền ra**, trỏ tới URL HTTPS `https://<domain>/api/v1/payment-webhooks/sepay`.
4. Chọn HMAC-SHA256, nhập cùng secret với ứng dụng. Nếu dùng API Key, chọn cùng kiểu ở hai phía. Không bật webhook không xác thực.
5. Đồng bộ tiền tố mã thanh toán; cấu hình retry khi HTTP ngoài 2xx và kiểm tra nhật ký webhook.
6. Chạy giao dịch thử cho các tình huống đúng tiền, sai tiền, trùng, hết hạn và chuyển tiền hoàn; sau đó nghiệm thu staging trước Live.

Localhost không nhận được webhook từ Internet; khi test bên ngoài cần tunnel HTTPS do người vận hành cấu hình. Khi triển khai, thay URL local bằng domain thật. Chưa tự tạo tài khoản, webhook hoặc cấu hình SePay thay chủ cửa hàng.

Tài khoản nhận phải có giao dịch `accountNumber` khớp tài khoản đã cấu hình. Phiên bản này dùng chuyển khoản vào tài khoản được kết nối ngân hàng, chưa triển khai tạo VA/terminal theo từng đơn. Không dùng cơ chế chỉ có QR NAPAS tĩnh không gửi webhook rồi coi đó là đã có callback tự động. Với ngân hàng yêu cầu tiền tố riêng, dùng tiền tố phù hợp trong cấu hình và kiểm thử trước.

Nguồn đối chiếu ngày 18/12/2026: [tạo ảnh QR](https://docs.sepay.vn/tao-qr-code-vietqr-dong.html), [webhook và phản hồi](https://docs.sepay.vn/tich-hop-webhooks.html), [xác thực HMAC/API Key](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc), [API giao dịch v2](https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach), [API Access Token](https://docs.sepay.vn/tao-api-token.html).

## 3. Luồng khách hàng và xác nhận tiền

```text
Giỏ → báo giá server (giá/ưu đãi/phí) → tạo đơn QR + giữ tồn/lượt mã
    → QR đúng tài khoản/số tiền/nội dung từ snapshot server
    → khách chuyển khoản → SePay webhook/API → bank inbox
    → worker kiểm tra → paid + confirmed → đóng gói/xuất/giao
```

- QR ảnh được gọi từ endpoint cố định `https://vietqr.app/img`, theo snapshot ngân hàng, số tiền và mã thanh toán của Payment. Không nhận URL QR, số tiền hoặc cờ đã trả từ trình duyệt. Ảnh tải được chưa chứng minh đã thu tiền.
- Khách mở `/#/orders/<id>/payment`; trang tự gọi trạng thái từ backend, không đọc kết quả thanh toán từ query trình duyệt. Khách không đăng nhập dùng grant của đơn hoặc tra cứu OTP. Tài khoản khác/mã đơn công khai không đủ quyền đọc thanh toán.
- Một đơn có một Payment và reference ngẫu nhiên riêng. Retry tạo đơn giữ idempotency của checkout; xin lại QR không tạo giao dịch hoặc giữ kho lần nữa.
- Server chỉ tự ghi thu khi có **tiền vào**, đúng môi trường, tài khoản, ngân hàng, mã đầy đủ trong nội dung và đúng tổng đơn. Không dựa vào trường code SePay đã trích riêng hoặc tìm mơ hồ theo đoạn con.
- Thanh toán hợp lệ trong hạn chuyển đơn pending → confirmed, paymentStatus → paid và tắt hạn chờ; chưa xuất hàng. Nhân viên chỉ đóng gói/xuất đơn QR đã thu đủ. Vận đơn cho đơn QR đã thanh toán có COD bằng 0 để tránh thu khách lần nữa.
- QR ảnh không thể ngăn ngân hàng nhận tiền sau hạn. Trang ẩn QR và nhắc ngừng chuyển khi hết hạn. Tiền đến sau hủy/hết hạn được ghi thu, đưa order vào `review_required`, giữ trạng thái hủy/hết hạn, không tự lấy lại tồn đã giải phóng. Ngân hàng trên đơn mới được chụp riêng với mã QR để đối soát lịch sử.
- Các lần chuyển thiếu/thừa không tự cộng gộp thành thanh toán; giao dịch chuyển thêm cho đơn đã thu đủ đi vào ngoại lệ. Không tự tăng số tiền đơn hoặc đổi giá đã chốt để làm khớp khoản chuyển.

Đơn QR được giữ theo thời hạn trong cài đặt, COD giữ theo CheckoutPolicy. Worker hết hạn hiện có nhả tồn/lượt mã đúng một lần khi chưa thu. Không chuyển đơn QR chờ tiền thành đơn đã xác nhận bằng thao tác quản trị thông thường.

## 4. Webhook, worker và đối soát bù

Webhook đọc raw JSON tối đa 32KB. HMAC tính trên timestamp và raw body, so sánh hằng thời gian, chặn timestamp ngoài 5 phút; hoặc xác minh header Apikey khi cấu hình kiểu đó. Route không dùng CSRF/Origin của trình duyệt. Sau khi lưu inbox bền vững, phản hồi **HTTP 201, `{"success":true}`**. Xử lý đơn/tồn/tiền nằm trong transaction riêng.

Unique `(environment, providerId)` chống gửi lại. Trùng ID khác nội dung bị từ chối để kiểm tra. Webhook và API v2 có thể dùng ID khác nhau; mã tham chiếu ngân hàng và ràng buộc Payment/CashEvent tiếp tục chặn ghi thu hai lần. Không lưu số dư accumulated hoặc description của tài khoản; nội dung chuyển khoản được lưu trong màn hình tài chính để đối soát, không công khai cho khách khác.

Backend chạy worker khi server hoạt động:

- Đọc tối đa 100 inbox pending mỗi lượt, khoảng 5 giây. Transaction lỗi vẫn giữ pending để chạy lại, không đánh dấu paid một phần.
- Khoảng mỗi phút, truy vấn API bù cho tối đa 5 Payment chưa xác nhận/hủy/hết hạn trong 24 giờ gần đây; mỗi Payment có khoảng cách tối thiểu 1 phút. Chỉ gọi endpoint SePay cố định, không theo redirect, có timeout và giãn nhịp gọi API.
- Truy vấn theo reference có phân trang tối đa 10 × 100 và kiểm tra lại mọi giao dịch ở local. SePay API lỗi không tự kết luận chưa trả/đã trả. Ngoại lệ/nhiều dữ liệu được giữ để đối soát tiếp.
- Trong NODE_ENV=test, không tự gọi API mạng ra ngoài; worker inbox vẫn chạy để E2E kiểm tra trang tự đổi trạng thái.

Lệnh vận hành bổ sung:

```sh
npm run payments:reconcile
```

Lệnh xử lý inbox rồi tối đa 20 Payment cũ chưa thu theo lượt; có thể lên lịch ở hạ tầng. Đơn quá 24 giờ hoặc vụ việc có nhiều giao dịch cần lệnh này/trang quản trị/cổng SePay. Tính năng không hứa hẹn nhận callback khi server đang tắt.

Nhân viên có `payments.reconcile` mở **Thanh toán → Giao dịch ngân hàng / ngoại lệ**. Có thể nhập UUID giao dịch để lấy trực tiếp từ API SePay; không có form tự tạo giao dịch ngân hàng giả. Khoản thiếu mã có thể gắn với đúng đơn sau chứng từ xác minh, vẫn kiểm tra tài khoản/ngân hàng/số tiền. Nội dung gốc giữ nguyên, mã gắn tay lưu riêng và audit.

## 5. Hoàn tiền và tiền ngoại lệ

SePay được dùng để nhận và đọc giao dịch; ứng dụng **không tự chuyển tiền khỏi tài khoản ngân hàng**.

Luồng hoàn tiền của đơn:

```text
requested → approved → (unknown khi đang chờ đối chiếu) → succeeded
         ↘ rejected                           ↘ failed nếu xác minh chưa chuyển
```

1. Chỉ tạo phiếu từ Payment đã thu. Đơn hủy/hết hạn có thể đề nghị hoàn; đơn đã giao cần hồ sơ hậu mãi `refund_approved` và đúng số tiền đã duyệt.
2. Requested/approved/unknown giữ số tiền có thể hoàn để phiếu khác không vượt tổng đã thu. Hỗ trợ khách hàng không tự duyệt hoặc ghi tiền.
3. Người có `returns.approve` duyệt. Người có `payments.reconcile` chuyển tiền bằng kênh ngân hàng của cửa hàng, rồi chọn giao dịch tiền ra SePay đã xác minh để đối chiếu.
4. Chứng từ tiền ra phải cùng ngân hàng, tài khoản, môi trường, đúng số tiền, đúng khoảng thời gian và chưa dùng. Chỉ khi đó tạo CashEvent refund và đổi trạng thái hồ sơ/đơn, đúng một lần khi retry.
5. Không lấy việc bấm “đã gửi tiền” hoặc HTTP request thành công làm bằng chứng đã hoàn. Trạng thái chờ đối chiếu tiếp tục giữ tiền; muốn giải phóng phải có căn cứ xác nhận thất bại.

Khoản chuyển sai/thừa chưa ghi thu cho đơn có thể hoàn riêng bằng giao dịch tiền ra bằng toàn bộ khoản ngoại lệ. Thao tác này cần cả `payments.reconcile` và `returns.approve`, giữ liên kết credit/debit và chứng từ; không cộng/trừ lần nữa vào thu/hoàn của đơn. Chưa hỗ trợ chia nhiều lần hoàn cho một khoản tiền ngoại lệ. Giao dịch chưa đủ bằng chứng tiếp tục nằm trong hàng chờ.

### Cơ sở báo cáo

CashEvent tách `cod_collection`, `online_collection` và `refund`. Báo cáo thu/hoàn dùng ngày chứng từ/giao dịch; giá trị hàng hoàn tất dùng completedAt và snapshot giảm giá, không coi đơn hủy là doanh thu giao hàng. Tiền chưa xác định đơn/chuyển thêm chưa được gộp vào doanh thu hoặc số đã thu cho đơn; xem riêng tại bank inbox. Các chỉ tiêu này không phải số dư ngân hàng hoặc lợi nhuận, và không tự nhập phí ngân hàng/kế toán.

## 6. Khuyến mãi

Owner/admin có `promotions.write` tạo/sửa/ngừng mã tại `/#/admin/promotions`. Mã không đổi sau tạo; ẩn bằng active=false, giữ snapshot trong đơn cũ.

- Giảm VND cố định hoặc phần trăm nguyên, có giới hạn giảm tối đa, mức tiền hàng đủ điều kiện tối thiểu, bắt đầu/kết thúc theo giờ Hà Nội.
- Phạm vi SKU hoặc danh mục chính xác; trống cả hai áp dụng toàn bộ hàng, có một trong hai thì hàng khớp một phạm vi được tính. Chưa tự gồm danh mục con hoặc từng linh kiện của bundle ngoài SKU bộ PC bán.
- Mã dùng cho **tài khoản đăng nhập**, tổng lượt và lượt theo tài khoản. Chưa quảng bá giới hạn theo người thật/thiết bị/số điện thoại đã xác minh. Khách vãng lai vẫn dùng COD/QR, cần đăng nhập khi áp mã.
- Báo giá chưa giữ lượt. Khi tạo đơn, khóa Promotion, kiểm tra lại điều kiện/giá, giữ lượt cùng transaction tồn và đơn. Hai khách tranh lượt cuối không thể cùng dùng thành công.
- Hủy/hết hạn trước khi thu trả lại lượt một lần. Đơn đã thu rồi hủy/hoàn không tự trả lại lượt để tránh tái dùng ưu đãi qua hoàn tiền. Coupon thay đổi sau quote cần báo giá mới và khách xác nhận lại.
- Phân bổ giảm giá bằng VND nguyên cho từng dòng đủ điều kiện, tổng phân bổ khớp tổng giảm. Hoàn hàng tính trần theo giá dòng sau giảm; không trả vượt số đã thu. Chỉ hỗ trợ tổng đơn sau giảm từ 1 VND; không triển khai đơn miễn phí 0 VND trong phase này.

## 7. Migration, API và kiểm thử

Migration bổ sung `202612180007_payments_promotions` và `202612180008_payment_bank_snapshot`; không sửa migration đã áp hoặc reset dữ liệu dev. Thêm PaymentSettings, Payment, PaymentEvent, PaymentRefund, BankTransfer, Promotion/PromotionUse và constraint tiền/quota/unique. Bootstrap quyền chuyển sang thao tác nhóm để không timeout vì truy vấn lặp khi số quyền tăng.

```sh
npm run db:generate
npm run db:migrate
npm run db:validate
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
```

Xem [OpenAPI qua Phase 8](openapi.json), sinh lại bằng `node scripts/generate-phase8-openapi.js`. Các nhóm mới gồm payment-methods, payment-settings, payments, bank-transfers, payment-refunds, promotions và payment-webhooks/sepay. Hợp đồng đăng ký hiện nhận mật khẩu tối thiểu 6 ký tự theo yêu cầu mới; yêu cầu đặt lại mật khẩu giữ chính sách riêng.

Kiểm thử bao gồm HMAC/raw body/replay, mã hóa/tamper, quyền cài đặt/CSRF, QR đúng snapshot, webhook trùng/khác nội dung, tiền thiếu/thừa/sai tài khoản, tiền về muộn, xác nhận cạnh tranh, API đối soát, hoàn bằng chứng từ tiền ra, ngân hàng khác trùng số tài khoản, quota coupon cạnh tranh, xác nhận lại báo giá và hồi quy COD/vận chuyển/hậu mãi. E2E kiểm tra owner lưu secret không hiện lại, tạo ưu đãi, khách lấy QR và tự đổi trạng thái nhờ worker trên desktop/mobile. Ảnh QR trong test được chặn bằng ảnh fixture để không gọi API ngoài; ngân hàng/SePay thật chưa nghiệm thu.

Kết quả: **27 unit + 96 integration PostgreSQL + 20 regression frontend + 32 E2E desktop/mobile = 175 kiểm thử qua**, build thành công. Đã xem ảnh giao diện cài đặt desktop và QR mobile; ảnh QR fixture trong E2E không phải QR dùng để chuyển tiền thật. Còn nghiệm thu SePay Test mode/Live bằng tài khoản cửa hàng như đã nêu ở đầu tài liệu.
