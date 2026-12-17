# Hợp đồng API v1 — các luồng cốt lõi

Trạng thái: thiết kế để frontend/backend cùng triển khai; chưa có endpoint chạy thật. Đường dẫn gốc `/api/v1`. Các ví dụ ID là giá trị minh họa; khi triển khai dùng UUID. Không nhận giá, tổng tiền hoặc quyền người dùng từ client làm nguồn tin cậy.

## 1. Quy ước chung

- JSON UTF-8; ID string, tiền số nguyên VND, quantity số nguyên dương, thời gian ISO 8601 UTC.
- Mutation nhận JSON giới hạn kích thước, từ chối field không cho phép. Upload dùng multipart với validation riêng.
- Thành công: `{ "data": ... }`; danh sách có thêm `meta`. Xóa thành công 204 không body.
- Lỗi: `{ "error": { "code": "VALIDATION_ERROR", "message": "Dữ liệu không hợp lệ", "fields": [{ "path": "items.0.quantity", "message": "Phải là số nguyên dương" }], "requestId": "..." } }`.
- Status: 400 sai request; 401 chưa xác thực; 403 thiếu quyền/CSRF; 404 không thấy hoặc không được đọc tài nguyên riêng; 409 xung đột; 422 dữ liệu nghiệp vụ không hợp lệ; 429 giới hạn; 500 lỗi nội bộ không trả stack/SQL.
- Lỗi ổn định: `SKU_UNAVAILABLE`, `OUT_OF_STOCK`, `QUOTE_EXPIRED`, `QUOTE_CHANGED`, `CART_VERSION_CONFLICT`, `INVALID_STATE_TRANSITION`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMITED`.
- Validation trả 422; 400 dùng cho JSON/query cú pháp không đọc được. Giá trị query không hợp lệ trả 422, không âm thầm bỏ qua.
- Request ID do server phát/chuẩn hóa, trả qua `X-Request-Id`. Không log password, OTP, cookie, payment secrets.
- Phiên dùng cookie; mutation có `X-CSRF-Token`. `GET /auth/csrf` tạo/đọc phiên và trả `{data:{csrfToken}}`, không cấp quyền đăng nhập.
- Tạo đơn/payment/refund dùng `Idempotency-Key`; record khóa theo actor/guest-session và route. Cùng key khác body trả 409.
- Tất cả quyền sở hữu xác định từ session hoặc guest-order grant đã xác minh; không tin userId trong request.

## 2. Danh mục và sản phẩm

| Method | Path | Query/body | Kết quả |
| --- | --- | --- | --- |
| GET | `/health` | Không | `{status:"ok"}` tối thiểu, không lộ credential |
| GET | `/categories` | Không | Danh sách `{id,name,slug,parentId}` |
| GET | `/brands` | Không | Danh sách `{id,name,slug}` |
| GET | `/products` | q, category, brand, minPrice, maxPrice, sort, page, pageSize | Danh sách ProductSummary và meta |
| GET | `/products/:slug` | Không | ProductDetail hoặc 404 |

Bộ lọc category/brand dùng slug; q tối đa 200 ký tự. page bắt đầu 1, pageSize mặc định 20 và tối đa 100. sort cho phép `newest`, `price_asc`, `price_desc`, `name_asc`; mặc định newest. minPrice/maxPrice >= 0, min <= max. Không có kết quả trả data [] và total 0.

```json
{
  "data": [{
    "id": "product-id", "name": "PC Gaming", "slug": "pc-gaming",
    "category": {"id":"category-id","name":"PC Gaming","slug":"pc-gaming"},
    "brand": {"id":"brand-id","name":"Cửa hàng","slug":"cua-hang"},
    "thumbnail": {"url":"/media/products/example.webp","alt":"PC Gaming"},
    "priceFrom": 25000000, "compareAtPrice": null, "currency":"VND",
    "availability":"in_stock"
  }],
  "meta": {"page":1,"pageSize":20,"total":1,"totalPages":1}
}
```

ProductDetail gồm summary + `description`, `images[]`, `skus[]`; SKU gồm `id`, `code`, `name`, `kind`, `price`, `compareAtPrice`, `warrantyMonths`, `availability`, `maxPurchasableQuantity`, `specifications[]` với `{code,label,value,unit}`. Chỉ gửi thông tin mua được, không lộ giá vốn/vị trí kho nội bộ. availability: `in_stock`, `out_of_stock`, `unavailable`; không gán sẵn còn hàng ở client.

## 3. Danh tính và phiên

| Method | Path | Input | Output/quyền |
| --- | --- | --- | --- |
| GET | `/auth/csrf` | Không | csrfToken; session khách nếu chưa có |
| POST | `/auth/register` | name, email, password | 201 UserPublic; không nhận role; chưa tự đăng nhập |
| POST | `/auth/login` | email, password | 200 UserPublic + cookie phiên mới |
| POST | `/auth/logout` | Không | 204; thu hồi phiên và xóa cookie |
| GET | `/auth/me` | Không | UserPublic hoặc 401 |
| PATCH | `/auth/me` | name, phone? | UserPublic; không sửa role/password qua endpoint này |
| POST | `/auth/forgot-password` | email | 202 cùng thông báo cho email có/không tồn tại |
| POST | `/auth/reset-password` | token, newPassword | 204; tiêu thụ token, thu hồi phiên cũ |
| GET/POST | `/addresses` | POST: recipient, phone, address | Danh sách/201 địa chỉ của mình |
| PATCH/DELETE | `/addresses/:id` | PATCH: các field địa chỉ hợp lệ | 200 địa chỉ/204; kiểm tra chủ sở hữu |

UserPublic: `{id,name,email,phone,roles,permissions}`; không trả passwordHash hoặc session token. Validation password và hạn phiên được cố định trong config phase 4, có test cùng contract; dùng cấu hình bảo mật rõ thay vì regex phân tán frontend/backend.

Address: `{line1,line2?,wardCode?,provinceCode?,wardName,provinceName,countryCode:"VN",postalCode?}`. Mã địa giới lấy từ nguồn cấu hình được cập nhật, không hardcode danh sách hành chính cũ. Địa chỉ phải đủ để báo phí và nhà vận chuyển tiếp nhận; backend trả lỗi trường khi không hỗ trợ.

## 4. Giỏ hàng và báo giá

| Method | Path | Body | Kết quả |
| --- | --- | --- | --- |
| GET | `/cart` | Không | Cart; phiên khách hoặc tài khoản |
| POST | `/cart/items` | skuId, quantity, expectedVersion | Cart sau khi cộng lượng |
| PATCH | `/cart/items/:id` | quantity, expectedVersion | Cart với lượng tuyệt đối mới |
| DELETE | `/cart/items/:id` | expectedVersion | Cart; lượng 0 dùng DELETE |
| POST | `/cart/merge` | sourceGuestCartProof | Cart và các dòng cần điều chỉnh; nguồn phải gắn phiên đã rotate |
| POST | `/checkout/quote` | cartVersion, recipient, address, shippingMethod, couponCode? | Quote hoặc lỗi nghiệp vụ |

Login trả thêm merge challenge ngắn hạn nếu phiên khách có giỏ, dùng làm `sourceGuestCartProof`; không nhận cartId tùy ý để chiếm giỏ. POST/PATCH số lượng vượt giới hạn trả 409/422 kèm khả dụng, không âm thầm giảm lượng.

Cart: `{id,version,items:[{id,skuId,skuCode,name,image,quantity,unitPrice,lineTotal,availability,maxPurchasableQuantity}],subtotal,currency:"VND"}`. Các tổng ở giỏ chưa phải tổng checkout. Khi version sai trả 409 `CART_VERSION_CONFLICT` và frontend tải lại, không tự ghi đè thay đổi mới.

Quote: `{id,cartVersion,expiresAt,items,recipient,address,shippingMethod,totals,policyVersion}`. `totals` gồm `subtotal`, `itemDiscount`, `orderDiscount`, `assemblyFee`, `shippingFee`, `shippingDiscount`, `taxTotal`, `grandTotal`, `currency`. `taxTotal` là khoản thuế cộng thêm theo chính sách đã chốt, tránh cộng lại thuế đã nằm trong giá.

Quote chỉ tạo khi tất cả dòng hợp lệ và địa chỉ có phí giao xác định. Thời hạn do server trả; UI không tự đặt thời hạn. Báo giá đổi sau khi tạo đơn phải yêu cầu xác nhận lại.

## 5. Đơn hàng và truy cập khách

```http
POST /api/v1/orders
Idempotency-Key: <UUID do client tạo cho một lần đặt>
X-CSRF-Token: <token>
Content-Type: application/json
```

```json
{"quoteId":"quote-id","paymentMethod":"cod","contact":{"name":"Khách hàng","phone":"<số hợp lệ>","email":"<email nhận đơn nếu có>"},"note":"Gọi trước khi giao","policyVersion":"policy-version"}
```

Không nhận totalPrice, status, userId hoặc danh sách giá từ client. paymentMethod cho phép `cod` và mã provider online được server cấu hình. Note giới hạn độ dài, không dùng làm HTML.

201: `{data:{id,number,status:"pending",paymentStatus:"pending",totals,createdAt,expiresAt}}`. Retry cùng key/body trả 200 cùng đơn, header `Idempotency-Replayed:true`; payload vẫn là dữ liệu đã lưu, không tạo lại. Quote expired/changed hoặc stock thiếu trả 409 với code tương ứng, không tiêu thụ quote khi transaction thất bại.

| Method | Path | Input | Quyền/kết quả |
| --- | --- | --- | --- |
| GET | `/orders` | page, pageSize, status? | Tài khoản: chỉ đơn mình; khách không được liệt kê |
| GET | `/orders/:id` | Không | OrderDetail, chủ tài khoản hoặc grant đúng đơn |
| POST | `/orders/:id/cancel` | reason, expectedVersion | OrderDetail; state transition và quyền hợp lệ |
| POST | `/guest-order-access/request` | orderNumber, contact | 202 phản hồi đồng nhất; gửi OTP nếu hợp lệ |
| POST | `/guest-order-access/verify` | challengeId, code | 200 `{verified:true,orderId}` + cookie grant giới hạn đúng đơn |

OrderDetail gồm snapshot recipient/address/items, totals, order/payment status, shipment công khai, lịch sử phù hợp khách và version. Không trả audit nội bộ hoặc dữ liệu khách khác. Endpoint OTP có giới hạn và code hết hạn/dùng một lần; challengeId không chứng minh đơn tồn tại.

## 6. Admin cốt lõi

Mọi endpoint dưới `/admin` yêu cầu phiên nhân viên và permission cụ thể.

| Method/path | Request | Permission |
| --- | --- | --- |
| GET `/admin/products` | Bộ lọc gồm draft/archived, phân trang | catalog.read |
| POST `/admin/products` | name, slug, categoryId, brandId, description, status, skus[] | catalog.write |
| PATCH `/admin/products/:id` | expectedVersion và field được sửa | catalog.write |
| POST `/admin/products/:id/archive` | expectedVersion, reason | catalog.write |
| POST `/admin/categories`, `/admin/brands` | name, slug, parentId? cho category | catalog.write |
| GET `/admin/orders` | status, paymentStatus, q, page, pageSize | orders.read |
| POST `/admin/orders/:id/transitions` | expectedVersion, targetStatus, reason | orders.transition và quyền chuyển trạng thái cụ thể |
| GET `/admin/inventory` | skuId?, warehouseId?, phân trang | inventory.read |
| POST `/admin/inventory/adjustments` | skuId, warehouseId, quantityDelta, reason, expectedVersion | inventory.adjust |
| POST `/admin/uploads` | multipart ảnh | media.write |

Mutation trả entity mới và version. Mọi version sai trả 409; không tự ghi đè. API điều chỉnh kho không sửa trực tiếp reserved và không được làm onHand thấp hơn reserved. Field `skus` có code, kind, price, warrantyMonths, specifications; quantity tồn nhập qua nghiệp vụ kho riêng.

## 7. Nhóm API cho các phase tích hợp

Các endpoint dưới đây là ranh giới đã xác định; payload theo provider và workflow cần đặc tả bổ sung tại phase tương ứng trước khi code frontend/backend tích hợp. Không xem chúng là contract chi tiết đã hoàn tất.

- Phase 7: `/admin/shipments`, `/shipments/:id`, `/returns`, `/admin/returns/:id/transitions`, `/warranties`, `/admin/warranties/:id/transitions`.
- Phase 8: `/payments`, `/payments/:id`, `/admin/refunds`, `/admin/promotions`, `/admin/coupons`, webhook `/webhooks/:provider` theo route allowlist. Webhook không dùng cookie/CSRF; xác minh raw body/signature theo provider trước xử lý.
- Phase 9: `/builds/validate`, `/builds`, `/wishlist/items`, `/reviews`, `/articles`, `/admin/banners`, `/admin/policies`.
- Webhook ACK chỉ khi event đã được ghi bền vững hoặc đã xử lý; không trả thành công rồi đánh mất sự kiện khi process dừng.

## 8. Checklist thống nhất hai phía

Frontend dùng một HTTP client có credentials/CSRF, normalize error và requestId. Không fallback dữ liệu giả khi API lỗi. Backend kiểm tra contract và test tích hợp cho từng endpoint được triển khai. Bổ sung OpenAPI có schema máy đọc ở phase 2; tài liệu này là nguồn quy ước và field trước khi sinh/viết đặc tả đó.

## Bổ sung sau Phase 1

Payload frontend đã sử dụng, tên field SKU/giỏ/quote và quyền tra cứu đơn khách được ghi tại [FRONTEND_CONTRACT.md](../phase-1/FRONTEND_CONTRACT.md). Backend triển khai theo hợp đồng này và bổ sung validation/OpenAPI ở Phase 2; không coi test frontend là kiểm thử backend.
