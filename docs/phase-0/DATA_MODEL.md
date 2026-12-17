# Mô hình dữ liệu

Đây là mô hình logic để viết schema Prisma ở phase 2; chưa tạo database. ID nội bộ dùng UUID, thời gian lưu UTC (timestamptz), hiển thị Asia/Ho_Chi_Minh. Mọi bảng thay đổi cần createdAt/updatedAt; bảng lịch sử append-only có createdAt. Email chuẩn hóa theo quy tắc đăng ký trước khi kiểm tra unique.

## 1. Sơ đồ quan hệ cốt lõi

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ UserRole : receives
  Role ||--o{ UserRole : grants
  Role ||--o{ RolePermission : contains
  Permission ||--o{ RolePermission : defines
  User ||--o{ Address : owns
  Category ||--o{ Product : classifies
  Brand ||--o{ Product : brands
  Product ||--|{ SKU : offers
  Product ||--o{ ProductImage : displays
  SKU ||--o{ SpecificationValue : describes
  SKU ||--o{ BundleComponent : parent
  SKU ||--o{ BundleComponent : component
  User o|--o{ Cart : owns
  Cart ||--o{ CartItem : contains
  SKU ||--o{ CartItem : selected
  Cart ||--o{ Quote : priced
  User o|--o{ Order : places
  Order ||--|{ OrderItem : snapshots
  OrderItem ||--o{ OrderItemComponent : snapshots
  Order ||--o{ OrderStatusHistory : records
  Warehouse ||--o{ InventoryBalance : holds
  SKU ||--o{ InventoryBalance : stocked
  Order ||--o{ Reservation : reserves
  InventoryBalance ||--o{ Reservation : allocated
  InventoryBalance ||--o{ StockMovement : records
  Order ||--o{ Payment : collects
  Payment ||--o{ Refund : returns
  Order ||--o{ Shipment : ships
  Shipment ||--o{ ShipmentItem : contains
  OrderItem ||--o{ ShipmentItem : fulfills
  Order ||--o{ ReturnRequest : receives
  ReturnRequest ||--|{ ReturnItem : includes
  OrderItem ||--o{ ReturnItem : references
  OrderItem ||--o{ WarrantyClaim : supports
```

Các quan hệ `userId` nullable chỉ dùng cho giỏ/đơn khách; không dùng null để bỏ qua kiểm tra quyền. Quyền truy cập khách dựa vào session/grant riêng.

## 2. Thực thể và ràng buộc

| Nhóm | Bảng và trường quan trọng | Ràng buộc |
| --- | --- | --- |
| Danh tính | User(emailNormalized, passwordHash, status), Session(tokenHash, userId?, guestCartId?, expiresAt, revokedAt) | email/tokenHash unique; phiên khách/tài khoản có loại rõ |
| Quyền | Role(code), Permission(code), UserRole, RolePermission | code unique; cặp FK unique |
| Địa chỉ | Address(userId, recipient, phone, addressLines, localityCodes) | Chỉ chủ tài khoản thay đổi |
| Danh mục | Category(parentId?, name, slug), Brand(name, slug) | slug unique; cấm category tự tham chiếu/chu trình |
| Sản phẩm | Product(categoryId, brandId, name, slug, status), SKU(productId, code, kind, price, compareAtPrice?, warrantyMonths, version) | slug/code unique; price >= 0; kind stocked/bundle |
| Media | ProductImage(productId, skuId?, storageKey, alt, sortOrder) | SKU ảnh nếu có phải thuộc cùng product |
| Thông số | SpecificationDefinition(categoryId, code, dataType, unit?), SpecificationValue(skuId, definitionId, value) | code trong category unique; SKU/definition unique; validate kiểu |
| Bộ PC | BundleComponent(bundleSkuId, componentSkuId, quantity) | cặp SKU unique; quantity > 0; component stocked; không lồng bundle |
| Giỏ | Cart(userId?, guestOwnerHash?, version, status), CartItem(cartId, skuId, quantity) | Một giỏ active/tài khoản hoặc khách; cart/SKU unique; quantity nguyên dương |
| Báo giá | Quote(cartId, cartVersion, requestHash, totals, lineSnapshots, addressSnapshot, policyVersion, expiresAt, consumedOrderId?) | Chủ quote khớp chủ giỏ; quote chỉ tạo một đơn; snapshot bất biến |
| Đơn | Order(userId?, guestContactSnapshot?, number, quoteId, status, currency, totals, addressSnapshot, version) | number/quoteId unique; số tiền không âm; snapshot không bị sửa theo hồ sơ |
| Dòng đơn | OrderItem(orderId, skuId, skuCodeSnapshot, nameSnapshot, quantity, unitPrice, discounts, lineTotal), OrderItemComponent(orderItemId, skuId, codeSnapshot, quantity) | quantity > 0; tổng dòng khớp tổng đơn và quy tắc phân bổ |
| Kho | Warehouse(code, address), InventoryBalance(warehouseId, skuId, onHand, reserved, version) | cặp kho/SKU unique; onHand >= reserved >= 0 |
| Giữ kho | Reservation(orderId, balanceId, quantity, expiresAt, status) | trạng thái active/consumed/released; chỉ chuyển một lần ra khỏi active |
| Lịch sử kho | StockMovement(balanceId, orderId?, quantityDelta, reservedDelta, reason, actorId?, operationKey) | operationKey unique; thay số dư và ghi lịch sử cùng transaction |
| Serial | InventorySerial(skuId, warehouseId?, serial, status, orderItemId?) | sku/serial unique; xuất/nhận đối chiếu đúng SKU |
| Thanh toán | Payment(orderId, provider, externalReference?, status, amount, currency, requestKey) | requestKey unique; provider/externalReference unique khi có |
| Sự kiện | ProviderEvent(provider, eventId, payloadHash, status, receivedAt, processedAt?) | provider/eventId unique; ghi tối thiểu dữ liệu cần đối soát |
| Hoàn tiền | Refund(paymentId, amount, reason, status, approvedBy?, requestKey) | key unique; khóa payment khi kiểm tra tổng hoàn |
| Giao hàng | Shipment(orderId, carrier, externalReference?, status, requestKey), ShipmentItem(shipmentId, orderItemId, quantity), ShipmentEvent | key và carrier/reference unique; tổng xuất không quá số phải giao |
| Hậu mãi | ReturnRequest(orderId, status, reason), ReturnItem(returnRequestId, orderItemId, quantity, inspectionResult), WarrantyClaim(orderItemId, serialId?, status, resolution) | Không hoàn vượt số đã mua/trả; có lịch sử và chứng từ |
| Ưu đãi | Promotion, Coupon(code, validFrom, validTo, usageLimit, rule), Redemption(couponId, orderId, userId?, amount, status) | code unique; coupon/order unique; quota cập nhật atomic |
| Trải nghiệm | Review(userId, orderItemId, rating, status), WishlistItem(userId, skuId), SavedBuild(userId?, items, validationVersion) | rating 1–5; một review/mặt hàng mua theo quy tắc; wishlist unique |
| Nội dung | Banner, Article, PolicyDocument, StoreSettings | Có trạng thái nháp/xuất bản; policy/settings có phiên bản |
| Vận hành | IdempotencyRecord(ownerKey, route, key, requestHash, response, expiresAt), OutboxEvent, AuditLog, VerificationChallenge, GuestOrderGrant | idempotency owner/route/key unique; OTP/grant lưu hash, hạn và scope |

PostgreSQL partial unique index, check constraint hoặc khóa transaction cần được ghi bằng migration SQL khi Prisma schema không biểu diễn đủ. Không dựa duy nhất vào validation ứng dụng để chống số dư âm hoặc trùng đơn.

## 3. Index và truy vấn

- Product(status, categoryId, createdAt, id), SKU(productId), SKU(price), unique slug/code.
- Order(userId, createdAt, id), Order(status, createdAt, id), unique number và quoteId.
- Reservation(status, expiresAt), OutboxEvent(status, nextAttemptAt), Session(expiresAt), VerificationChallenge(expiresAt).
- Search ban đầu dùng truy vấn có tham số; đánh giá chuẩn hóa tiếng Việt/index tìm kiếm khi có dữ liệu thật và đo nhu cầu. Không nối chuỗi SQL từ query người dùng.
- Phân trang thứ tự ổn định kèm id tie-breaker; query count và dữ liệu áp dụng cùng bộ lọc.

## 4. Transaction cần có

1. Tạo đơn: idempotency + quote + quota + reservation + snapshot + outbox trong một commit.
2. Hủy/expire: đổi trạng thái có điều kiện + release reservation + movement + audit/outbox, đúng một lần.
3. Xuất hàng: kiểm tra đơn, consume reservation, giảm onHand/reserved, ghi serial và shipment items cùng transaction.
4. Webhook: deduplicate event + cập nhật payment theo chuyển trạng thái hợp lệ + outbox. Không tự xuất hàng trong webhook.
5. Hoàn tiền: khóa payment, tính tổng tiền hoàn đã thành công/đang giữ, tạo yêu cầu refund và outbox.
6. Hợp nhất giỏ: khóa hai giỏ theo thứ tự, đánh dấu nguồn merged, cập nhật version giỏ đích.

## 5. Chuyển dữ liệu clone

Chỉ nhập dữ liệu tham khảo vào development/staging với cờ nguồn. Tạo bảng ánh xạ sourceId → SKU mới nếu cần migrate giỏ. Production không tự seed 111 sản phẩm thành hàng còn bán: cần nhập SKU thật, giá, tồn kho đầu kỳ, thương hiệu, serial và quyền dùng ảnh.

Migration schema và seed dữ liệu là hai bước riêng; deploy không chạy lại seed kho làm thay đổi số dư thực tế. Không lưu dữ liệu khách thật trong seed phát triển.
