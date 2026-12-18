# Phase 5 — Giỏ hàng, checkout và đơn COD

Phần ứng dụng đã triển khai: giỏ khách/tài khoản trên PostgreSQL, hợp nhất giỏ khi đăng nhập, báo giá có phiên bản, đặt COD, giữ/hoàn tồn và hủy/hết hạn đơn. Không cấu hình phí giao hoặc hạn mức COD mẫu vào database dev/production. Theo lựa chọn hiện tại của cửa hàng, **checkout bị chặn cho đến khi chủ cửa hàng chốt và nạp chính sách thật**. Email/SMS vẫn dùng outbox của Phase 4, chưa tự gửi ra ngoài.

## 1. Cấu hình trước khi nhận đơn

1. Tạo owner thật theo [Phase 2](../phase-2/README.md); kiểm duyệt sản phẩm, giá và tồn kho thực tế.
2. Sao chép [mẫu chính sách](checkout-policy.example.json), thay mọi giá trị `null` và version. Không đưa file chưa chốt vào vận hành.
3. `taxMode: included` nghĩa là giá bán đã bao gồm thuế theo chính sách cửa hàng; không cộng thêm thuế ở checkout. Nếu bảng giá chưa đáp ứng quy tắc này, chưa bật COD. Phí lắp ráp là khoản cố định mỗi đơn, hiển thị riêng; đặt 0 khi không áp dụng.
4. Nạp cấu hình bằng CLI:

```sh
npm run checkout:configure -- --file PATH_TO_REVIEWED_POLICY.json --actor OWNER_EMAIL
```

CLI yêu cầu owner đang hoạt động, validate toàn bộ cấu hình, cập nhật nguyên tử và ghi audit. Phải đổi version khi thay chính sách. Chỉ vùng có rate mới đặt được; rate có `wardNames` ưu tiên hơn rate toàn tỉnh/thành phố. Không có rate không đồng nghĩa giao miễn phí. Fee bằng 0 chỉ hợp lệ khi được ghi rõ trong cấu hình đã duyệt.

Giới hạn kỹ thuật: quote 60–3.600 giây; giữ COD 300–604.800 giây; hạn mức COD phải dương và không quá 1 tỷ VND. Đây là giới hạn validation, không phải thời hạn/phí cửa hàng đã chốt. Giá trị test nằm trong fixture, có cờ `testOnly`; server development/production từ chối chính sách đó.

Các lỗi `CHECKOUT_NOT_CONFIGURED`, `SHIPPING_UNAVAILABLE`, `COD_LIMIT` chặn tạo đơn. Khuyến mãi chưa bật: có couponCode trả lỗi rõ ràng, không tự áp mã hoặc giả giảm giá.

## 2. API

Tiền tố `/api/v1`; [OpenAPI tổng hợp](openapi.json).

| API                     | Hành vi                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| GET /cart               | Giỏ active của cookie/user; tạo giỏ rỗng khi cần; không nhận owner ID                     |
| POST /cart/items        | skuId, quantity, expectedVersion; cộng vào SKU đã có                                      |
| PATCH /cart/items/:id   | quantity, expectedVersion; chỉ dòng thuộc giỏ hiện tại                                    |
| DELETE /cart/items/:id  | quantity=0, expectedVersion; xóa một dòng                                                 |
| DELETE /cart            | expectedVersion; xóa các dòng, tăng version                                               |
| POST /checkout/quote    | cartVersion, recipient, address, shippingMethod=standard; tính tiền trên server           |
| POST /orders            | quoteId, contact, paymentMethod=cod, policyVersion, note; bắt buộc Idempotency-Key        |
| GET /orders             | Đơn của user, phân trang; giao diện chuyển trang được                                     |
| GET /orders/:id         | Chủ tài khoản hoặc grant hợp lệ cho đúng đơn                                              |
| POST /orders/:id/cancel | expectedVersion, reason; chủ đơn hoặc grant hợp lệ; chỉ pending/confirmed chưa thanh toán |

Mutation đều dùng CSRF + Origin như Phase 4. Frontend khởi tạo CSRF dùng chung một promise để tránh tạo hai phiên guest khi nhiều thao tác chạy đồng thời. Sau khi chờ khóa giỏ, server kiểm tra lại session còn hiệu lực.

## 3. Giỏ và hợp nhất

- Một giỏ active cho mỗi userId hoặc tokenHash của phiên guest; ràng buộc unique partial trong database. Không tin cartId/userId client cung cấp.
- Các thao tác cùng chủ giỏ dùng advisory lock transaction. expectedVersion cũ trả `CART_VERSION_CONFLICT`; frontend tải lại để người mua kiểm tra, không phát lại mutation tự động.
- Tối đa 100 dòng, 99 đơn vị mỗi SKU; tăng số lượng phải đủ khả dụng. Sản phẩm ngừng bán vẫn hiện trong giỏ để xóa; có thể giảm số lượng ngay cả khi tồn đã giảm.
- Giá đọc mới từ database. `priceChanged` so với giá khi thêm giỏ; frontend hiển thị cảnh báo. Giỏ và quote không giữ tồn.
- Đăng nhập hợp nhất giỏ guest đã chứng minh bằng cookie với giỏ tài khoản trong transaction login. Cùng SKU cộng số lượng, giới hạn 99 có cảnh báo. Dòng ngừng bán/thiếu tồn được giữ và trả cảnh báo. Giỏ nguồn chuyển merged nên cùng nguồn không cộng hai lần. Giỏ vượt 100 dòng làm rollback login/merge để không mất hàng âm thầm.
- LocalStorage mock cũ không chứa SKU vận hành có ánh xạ đáng tin cậy, không nhập vào giỏ thật. Giao diện thông báo chọn lại hàng; không nhận ID giả hoặc giá local. Khi mở API, giỏ guest thật được lưu trên server và hợp nhất như trên.

## 4. Báo giá và transaction tạo đơn

Quote lưu snapshot dòng, người nhận, địa chỉ, phiên bản giỏ, chính sách và expiry. Phí giao, phí lắp và tổng đều từ cấu hình server. Tiền VND nguyên; từ chối số vượt giới hạn chính xác JavaScript.

Thứ tự tạo COD:

1. Khóa chủ giỏ; kiểm tra idempotency record theo owner + route + key.
2. Kiểm tra quyền sở hữu quote, chưa dùng, còn hạn, cartVersion và người nhận trùng báo giá.
3. Khóa đọc SKU/product/brand/category liên quan và bảng cấu hình bundle để snapshot không bị sửa trong lúc xác nhận; kiểm tra lại trạng thái còn bán, giá và chính sách.
4. Giá/phí/cấu hình thay đổi trả `QUOTE_CHANGED` kèm `error.details.quote` mới; không tự tạo đơn. Frontend hiển thị tổng mới và yêu cầu bấm xác nhận lại với key mới.
5. Tạo Order, snapshot OrderItem và linh kiện OrderItemComponent. Bung bundle, cộng nhu cầu linh kiện trùng với hàng mua lẻ trước khi cấp tồn.
6. Khóa InventoryBalance theo thứ tự SKU/kho/ID; phân bổ trên kho hoạt động; tăng reserved có điều kiện. Thiếu bất kỳ linh kiện nào rollback toàn bộ, gồm đơn, allocation và chuyển đổi giỏ.
7. Ghi Reservation, StockMovement, OrderStatusHistory, outbox order.created và kết quả IdempotencyRecord; giỏ nguồn chuyển converted. onHand chỉ trừ khi xuất hàng ở Phase 6, không trừ thêm tồn bộ PC.

Không gọi email, thanh toán hoặc vận chuyển bên ngoài trong transaction. Deadlock/serialization conflict có retry hữu hạn. Không dùng khóa toàn cục để tuần tự hóa mọi đơn: các chủ giỏ khác nhau cạnh tranh tại balance thực sự dùng chung.

Cùng key + body trả cùng đơn (201 lần đầu, 200 khi phát lại, header Idempotency-Replayed). Cùng key khác body trả 409. Quote có unique order nên đổi key cũng không tạo đơn thứ hai. Response được lưu cùng transaction; lỗi mạng sau commit được xử lý bằng gửi lại đúng key. Hiện record thành công được giữ, không có job xóa theo expiresAt; trước khi thêm chính sách lưu trữ phải giữ điều kiện chống tạo đơn lặp.

## 5. Hủy, hết hạn và truy cập khách

Khách không cần tài khoản; đơn guest cần email hợp lệ để có kênh tra cứu sau này. Khi tạo đơn thành công, cookie grant 15 phút cho phép cùng trình duyệt đọc/hủy đúng đơn. Đây là bằng chứng trình duyệt đã tạo đơn, **không phải xác minh sở hữu email**; không dùng grant này để claim tài khoản. Muốn liên kết cần OTP đúng email theo Phase 4. Khi grant hết hạn, khách dùng luồng OTP; việc nhận OTP thật cần cấu hình kênh gửi.

Hủy khóa Order, kiểm tra phiên bản/trạng thái và chuyển Reservation active → released. Chỉ giảm reserved, không tăng onHand; mỗi order/balance có khóa StockMovement duy nhất. Gửi hủy lại không hoàn tồn lần hai. Đơn shipping/đã thu tiền không cho khách tự hủy; quy trình hoàn/đổi thuộc phase sau. Order.paymentStatus lưu riêng với Order.status; đặt COD không đánh dấu đã thanh toán.

Backend chạy worker mỗi 60 giây, tối đa 100 pending quá hạn mỗi lượt, không chạy chồng trong một process. Nhiều instance cùng chạy vẫn khóa Order và chỉ giải phóng một lần. Dừng server chờ lượt đang chạy trước disconnect. Có lệnh vận hành độc lập:

```sh
npm run orders:expire
```

Thời hạn lấy từ policy snapshot khi đặt; không tự áp thời hạn mới cho đơn cũ. Worker chỉ expire pending; Phase 6 phải xử lý xác nhận, đóng gói/xuất và chuyển Reservation khi giao thực tế. Khi backend dừng, không có timer chạy; khởi động lại sẽ xử lý backlog ở lượt kế tiếp. Chưa có scheduler ngoài process hoặc cảnh báo vận hành production.

## 6. Frontend

Giỏ kết nối API, tải lại giữ đúng dữ liệu, sửa/xóa một dòng hoặc xóa cả giỏ, có ảnh dự phòng khi SKU chưa có ảnh. Checkout hiển thị tiền hàng/phí/tổng, kiểm tra liên hệ/địa chỉ, khóa nút trong khi gửi. Trình duyệt giữ giỏ hiển thị đến khi nhận xác nhận tạo đơn hợp lệ; lỗi gửi giữ quote/key để retry. Server chỉ chuyển đổi giỏ khi đơn commit thành công; không xóa giỏ ở lỗi validation/giá/tồn.

Trang đơn hiển thị snapshot, trạng thái COD riêng, hạn xác nhận, lịch sử và nút hủy đúng điều kiện. Lịch sử đơn có phân trang. Server luôn kiểm soát lại quyền/trạng thái dù người dùng sửa giao diện.

## 7. Migration, kiểm thử và giới hạn phát hành

Migration `202612180001_checkout` thêm CheckoutPolicy, giá tham chiếu CartItem và trạng thái thanh toán Order; có check constraint. Migration `202612180002_order_snapshots` mở rộng tên snapshot để giữ đủ tên sản phẩm và biến thể dài, không cắt dữ liệu. Không sửa migration đã áp dụng và không reset/drop database dev.

```sh
npm run db:generate
npm run db:migrate
npm run db:validate
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
```

Kết quả: **16 unit + 53 integration PostgreSQL + 20 regression frontend + 22 E2E API thật desktop/mobile = 111 kiểm thử**; build production thành công. Database `_test` tách riêng; fixture dùng phí/tồn mẫu, được đánh dấu và không đưa vào database dev.

Các ca mới chứng minh: tồn 1 có hai người tranh mua chỉ một đơn được cấp hàng; cùng SKU trong bundle và mua lẻ không bán vượt; cấp tồn nhiều kho; sai giá/tổng client bị từ chối; thay giá/phí cần xác nhận mới; quote hết hạn/khác chủ/đã dùng bị chặn; mất phản hồi và retry không tạo đơn thứ hai; hủy/expire đồng thời hoàn tồn một lần; giỏ merge một lần; grant tạo đơn không bị dùng nhầm làm xác minh email.

Chưa bật nhận đơn kinh doanh khi thiếu chính sách đã duyệt, dữ liệu hàng thật, kênh email/SMS và vận hành cần thiết. Quản trị/xuất kho/chuyển trạng thái là Phase 6; vận chuyển/thu COD/đối soát là Phase 7; online payment/khuyến mãi là Phase 8. Cảnh báo dependency đã ghi trong Phase 2/3 vẫn còn, không tự nâng major trong Phase 5.

Tham khảo cơ chế khóa: [PostgreSQL explicit locking](https://www.postgresql.org/docs/17/explicit-locking.html), [Prisma v7 transaction API](https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference#transactionoptions).
