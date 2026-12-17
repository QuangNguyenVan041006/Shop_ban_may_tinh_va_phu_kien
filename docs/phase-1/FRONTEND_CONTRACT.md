# Hợp đồng dữ liệu frontend bàn giao backend

Bổ sung cho [API Phase 0](../phase-0/API_CONTRACT.md). Đây là giao diện dữ liệu để triển khai backend và test tích hợp; chưa phải endpoint đã chạy thật.

## Danh mục và sản phẩm

- Danh mục/brand: `{id,name,slug}`. Bộ lọc gửi slug, không gửi tên làm khóa database.
- ProductSummary: `{id,slug,name,category,brand,thumbnail,priceFrom,compareAtPrice,availability}`. `id` ở đây là product ID, không dùng nó làm SKU khi thêm giỏ.
- ProductDetail bổ sung `description`, `images[]`, `skus[]`.
- SKU: `{id,code,name,price,compareAtPrice,warrantyMonths,availability,maxPurchasableQuantity,specifications[]}`.
- specification: `{code,label,value,unit}`. Image: `{url,alt}`.
- Card dẫn tới `/product/:slug`; trang chi tiết gửi đúng `sku.id` được chọn lên giỏ. Danh sách chưa chứa SKU thì không tự thêm product ID.
- Tiền nguyên VND, quantity nguyên dương; date ISO UTC. availability chỉ `in_stock`, `out_of_stock`, `unavailable`; preview là nhãn phát triển, không thuộc dữ liệu production.
- List trả `{data:ProductSummary[],meta:{page,pageSize,total,totalPages}}`. Page bắt đầu 1; sort `newest`, `price_asc`, `price_desc`.

Adapter nằm trong `services/catalog.js`. Không lấy tồn kho, giá hoặc quyền từ localStorage.

## Giỏ

```json
{
  "data": {
    "id": "cart-id",
    "version": 2,
    "items": [{
      "id": "cart-item-id",
      "skuId": "sku-id",
      "skuCode": "PC-001",
      "name": "PC cấu hình",
      "image": {"url": "/media/pc.webp", "alt": "PC cấu hình"},
      "quantity": 1,
      "unitPrice": 2000000,
      "lineTotal": 2000000,
      "availability": "in_stock",
      "maxPurchasableQuantity": 2
    }],
    "subtotal": 2000000,
    "currency": "VND"
  }
}
```

GET `/cart`, POST `/cart/items`, PATCH/DELETE `/cart/items/:id`. POST nhận `{skuId,quantity,expectedVersion}`; PATCH nhận `{quantity,expectedVersion}`; DELETE nhận `{quantity:0,expectedVersion}` để tương thích client hiện tại. Mutation trả toàn bộ cart mới, không chỉ dòng đã đổi.

Server kiểm tra version và quyền. 409 `CART_VERSION_CONFLICT` làm client tải lại giỏ, không tự replay mutation có thể cộng lặp. Tồn thay đổi phải báo rõ; không tự thay SKU hoặc số lượng.

## Báo giá và tạo đơn

POST `/checkout/quote` nhận cartVersion, recipient, address, shippingMethod và couponCode nếu có. Địa chỉ frontend gửi line1, wardName, provinceName, countryCode VN; mã địa giới có thể bổ sung khi backend tích hợp nguồn dữ liệu hành chính. ShippingMethod `standard` là mã cấu hình cần backend hỗ trợ hoặc trả lỗi rõ.

Quote: `{id,expiresAt,policyVersion,totals}`. Totals gồm subtotal, itemDiscount, orderDiscount, assemblyFee, shippingFee, shippingDiscount, taxTotal, grandTotal, currency. GrandTotal do server quyết định; client không tính lại nó để ghi đơn. Trước phát hành, contract phải xác định policyVersion đại diện cho chính sách giá/điều kiện mua khách đã chấp nhận và cung cấp nội dung chính sách tương ứng.

POST `/orders`: `{quoteId,paymentMethod:"cod",contact:{name,phone,email?},note,policyVersion}` và header Idempotency-Key. Trả 201 hoặc replay 200 với `{data:{id,number,status,...}}`. Client giữ cùng key khi retry cùng quote, chỉ mở trạng thái thành công sau khi có id/number hợp lệ. Lỗi `QUOTE_CHANGED`, `QUOTE_EXPIRED`, `OUT_OF_STOCK` yêu cầu báo giá mới. Hàng và giỏ không bị client xóa trước xác nhận server.

## Tài khoản và đơn hàng

- GET/PATCH `/auth/me`: `{data:{id,name,email,phone,roles?,permissions?}}`; PATCH chỉ name/phone. GET chưa có phiên trả 401.
- POST `/auth/logout`: 204; server thu hồi session và cookie. Client bỏ CSRF token cũ.
- GET `/orders?page=1&pageSize=20`: danh sách có meta; chỉ đơn đúng chủ.
- GET `/orders/:id`: `{data:{id,number,status,totals,items}}`; item chứa id, name hoặc nameSnapshot, quantity, lineTotal. Các phần địa chỉ/thanh toán/lịch sử sẽ bổ sung theo Phase 5; không trả audit nội bộ.
- Guest POST `/guest-order-access/request`: 202 cùng cấu trúc `{data:{challengeId,expiresAt?}}` bất kể thông tin có khớp hay không.
- Guest POST `/guest-order-access/verify`: `{challengeId,code}`; đúng trả `{data:{verified:true,orderId}}` và cookie grant giới hạn đúng đơn. `orderId` chỉ trả sau xác minh; client chuyển trang chi tiết để server kiểm tra lại quyền.

## Lỗi và phiên

Response lỗi `{error:{code,message,fields?,requestId?}}`. Backend cần giữ code ổn định. Cookie có credentials, mutation kiểm tra CSRF; GET `/auth/csrf` trả `{data:{csrfToken}}`. Response 403 làm client bỏ token CSRF cache để lấy lại khi người dùng thử lại; client không tự replay mutation đơn hàng.

Mô phỏng các payload này trong `tests/frontend/api.spec.js` chứng minh UI/service hoạt động; backend phải có test riêng cho quyền sở hữu, transaction kho và idempotency.
