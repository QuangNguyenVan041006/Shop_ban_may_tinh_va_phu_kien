# Phase 7 — Vận chuyển Viettel Post, đổi trả và bảo hành

Phần ứng dụng đã triển khai: vận đơn, tiếp nhận/giao thất bại/giao lại/chuyển hoàn, hồ sơ đổi trả/bảo hành, kiểm tra hàng, kho cách ly, sửa/đổi, duyệt hoàn và chứng từ đối soát COD. Có giao diện khách và nhân viên, kiểm soát quyền, version, transaction, idempotency, audit và lịch sử.

**Kết nối Viettel Post thật chưa được nghiệm thu:** chủ dự án đã chọn Viettel Post nhưng chưa cung cấp credential của cửa hàng, địa chỉ lấy hàng/mã địa danh, dịch vụ theo hợp đồng và chính sách hậu mãi thực tế. Adapter đã kiểm thử với response giả lập; không gọi tạo/hủy vận đơn thật và không tự bật `VTP_ENABLED`. Cần thử sandbox của tài khoản cửa hàng rồi nghiệm thu staging trước production. Các điều kiện chưa được cung cấp không được tự thay bằng chính sách mẫu.

## 1. Cấu hình và vận hành

Chạy migration và sinh client, giữ nguyên dữ liệu cũ:

```sh
npm run db:generate
npm run db:migrate
npm run db:validate
```

Các migration bổ sung gồm `202612180004_fulfillment`, `202612180005_cod_remittance` và `202612180006_aftersales_policy_snapshot`. Không reset database. Đơn cũ không được tự suy đoán ngày giao, thời hạn bảo hành hoặc chính sách tại thời điểm mua.

Owner/admin vào **Quản trị → Giao hàng & chính sách** để lưu địa chỉ lấy hàng, ID tỉnh/xã Viettel Post, mã dịch vụ, thời gian xử lý, thời hạn tiếp nhận đổi trả và điều kiện đã công bố. Form riêng quản lý vùng giao/phí COD, hạn mức, thời hạn báo giá và giữ hàng. Mỗi sửa đổi biểu phí phải dùng mã phiên bản mới; policy cũ/stale bị từ chối. Phí xã/phường ưu tiên phí chung tỉnh. Địa chỉ không có biểu phí không được checkout.

Biểu phí giao khách là giá bán dịch vụ do cửa hàng chốt, không phải báo giá trực tiếp từ Viettel Post. Phí hiển thị trước khi đặt; cước hãng lưu/đối chiếu riêng, không thay tổng đơn đã xác nhận. Chính sách hậu mãi được chụp vào đơn mới; SKU chụp số tháng bảo hành. Thay chính sách hoặc thông tin sản phẩm sau đó không rút ngắn cam kết của đơn mới đã tạo. Hồ sơ từ đơn cũ thiếu snapshot dùng cấu hình hiện tại khi tiếp nhận và lưu lại policySnapshot; cần nhân viên kiểm tra chứng từ cam kết cũ.

Chính sách công khai tại `/#/info/policy` không lộ địa chỉ lấy hàng hoặc credential. Khách gửi hồ sơ từ chi tiết đơn sau đăng nhập hoặc xác minh OTP đơn khách. Bằng chứng nhận mô tả/đường dẫn, hiển thị dưới dạng văn bản; chưa mở upload tệp hậu mãi công khai.

## 2. Kết nối Viettel Post

Đặt secret trong **`src/backend/.env` được Git bỏ qua** hoặc secret manager, không đưa vào `VITE_*`, commit hay nội dung chat:

```dotenv
VTP_ENABLED=false
VTP_ENV=sandbox
# VTP_TOKEN=<merchant token>
# VTP_WEBHOOK_SECRET=<random secret of at least 32 characters>
```

Khi bật `VTP_ENABLED=true`, backend yêu cầu cả token và webhook secret. Host outbound cố định theo môi trường, không nhận URL từ request; không theo redirect. Token hết hạn cần thay tại backend. Chưa tự động lưu mật khẩu hãng hoặc đăng nhập lại. Mặc định không gửi bất kỳ request nào tới hãng.

Adapter tạo qua `/v2/order/createOrder`, hủy qua `/v2/order/UpdateOrder` (`TYPE=4`, trước bàn giao); thu hộ dùng loại vận đơn 3 để người gửi trả cước hãng. `MONEY_COLLECTION` là tổng đơn cửa hàng đã xác nhận, gồm phí giao khách nếu có. Nhân viên phải kiểm tra mã tỉnh/xã **cùng bộ địa danh mới** cho hai đầu, dịch vụ, cân nặng gram và kích thước cm; hệ thống không đoán ID từ tên địa phương. Chuỗi thông tin gửi được kiểm tra giới hạn byte. Hiện nhập ID từ cổng hãng, chưa có bộ đồng bộ địa danh hay tự chọn gói cước.

Tài liệu đối chiếu ngày 18/12/2026: [môi trường và định dạng](https://partner2.viettelpost.vn/document/environment-parameter), [tạo đơn theo ID](https://partner2.viettelpost.vn/document/create-order-id-address), [webhook và mã trạng thái](https://partner2.viettelpost.vn/document/webhook). Tham khảo bổ sung về loại thu hộ/hủy: [hướng dẫn tích hợp](https://levantoan.com/tich-hop-api-viettel-post/). Không đưa token ví dụ của tài liệu bên ngoài vào code.

### Chống tạo trùng và xử lý lỗi

1. Tạo hồ sơ vận đơn ở đơn đang `packing`, chụp request và sinh reference riêng; một đơn chỉ có một vận đơn chưa hủy, được ràng buộc cả database.
2. Với API, ghi intent `submitting` trước khi gửi network. Timeout, lỗi hãng hoặc phản hồi chưa xác định → `unknown`; bấm lại không gửi request tạo thứ hai. Nếu process dừng khi đang `submitting`/`cancelling`, trạng thái được giữ để đối chiếu.
3. Nhân viên kiểm tra cổng Viettel Post theo reference, gắn mã vận đơn thật hoặc xác nhận đã hủy bằng chứng từ. Với intent đang gửi/hủy, chờ ít nhất một phút trước khi khôi phục thủ công. Không tự cho phép tạo vận đơn mới khi kết quả cũ chưa rõ. Hủy API chỉ gửi cho vận đơn `accepted` và đơn còn `packing`.
4. Có luồng thủ công đầy đủ: tạo trên cổng hãng, gắn mã sau đối chiếu, ghi trạng thái và chứng từ trong UI. Việc xác nhận thủ công không tự gửi yêu cầu giao lại/chuyển hoàn cho hãng; nhân viên thực hiện trên cổng hãng rồi cập nhật.
5. Chỉ xuất kho khi vận đơn đã xác nhận. Kho bàn giao trong trang đơn, trừ onHand và reserved đúng một lần. Nếu đơn đã có vận đơn, hoàn tất giao hàng phải qua mục vận chuyển để đồng bộ.

### Webhook và worker

Đăng ký URL HTTPS `/api/v1/webhooks/viettelpost` và secret tương ứng trên cổng hãng. Endpoint so sánh hằng thời gian `TOKEN` trong body với secret đã cấu hình; đây là cơ chế shared token của hãng, không phải chữ ký HMAC tự suy diễn. Route độc lập CSRF/Origin trình duyệt, giới hạn body 32KB và xác minh trước khi ghi inbox.

Inbox chỉ lưu trường cần xử lý, bỏ TOKEN, ảnh POD, địa chỉ và thông tin bưu tá. Digest unique chống bản tin trùng. ACK 200 sau lưu bền vững; xử lý trạng thái ở worker, không chờ gọi dịch vụ khác trong webhook:

```sh
npm run shipping:process-webhooks
```

Lên lịch lệnh này mỗi phút ở hạ tầng vận hành; lệnh xử lý tối đa 100 bản tin một lượt, an toàn khi chạy nhiều worker bằng `FOR UPDATE SKIP LOCKED`. Bản tin chưa có mã vận đơn khớp được retry giãn theo phút, tối đa 20 lượt; sau đó cần đối chiếu inbox và vận đơn bằng DB/runbook, không âm thầm tạo vận đơn khác. Chưa có trang quản trị toàn bộ inbox hoặc tự replay bản tin đã bỏ qua.

Thời gian hãng được hiểu theo Hà Nội, kiểm tra ngày lịch. Worker lưu sự kiện lặp, cũ hoặc không phù hợp trạng thái để đối chiếu, không cho đơn đã kết thúc quay ngược. Giao hàng không được bỏ qua xác nhận xuất kho: bản tin đến trước bàn giao được lưu nhưng chưa áp dụng, có cảnh báo; nhân viên đối chiếu rồi xác nhận thủ công. Thu hộ do webhook báo không tự ghi thành tiền hãng đã chuyển hoặc thu tiền thành công.

## 3. Đổi trả, bảo hành và kho

Luồng hồ sơ:

```text
requested → approved → received → inspected → repairing (nếu bảo hành)
                                         ↘ resolved → closed
                                                    ↘ refund_approved → refunded → closed
requested → rejected
```

- Khách chỉ tạo cho đơn đã giao có completedAt. Kiểm tra sản phẩm thuộc đơn, số lượng, cửa sổ đổi trả và quyền lợi bảo hành. Một sản phẩm chỉ có một hồ sơ đang mở; tổng hàng trả không vượt số mua. Retry cùng key/body trả lại hồ sơ cũ.
- Đổi trả chụp điều kiện tiếp nhận, bằng chứng và mặt hàng. Thời hạn bảo hành tính từ mốc giao; ngày cuối tháng được chặn về cuối tháng đích, không tự tràn thêm ngày. SKU có bảo hành 0 không được tự cấp quyền lợi.
- Kho nhận theo phân bổ **đã xuất** của đơn. Bundle nhận theo SKU linh kiện đã chụp, không tăng tồn riêng của bộ PC. Chỉ nhận đầy đủ lượng ghi trên phiếu; giao nhận thiếu một phần phải đối chiếu trước khi xác nhận, không tự chia phiếu thiếu trong phiên bản này.
- `ReturnReceipt` tách `inspection`, `damaged`, `customer` khỏi tồn bán. Nhận hàng chưa tăng InventoryBalance; kiểm tra đủ điều kiện `saleable` mới tạo movement nhập đúng một lần, cùng transaction. Hàng hỏng vẫn giữ receipt, không cộng tồn bán. Hàng bảo hành thuộc khách phải phân loại `customer`.
- Hàng giao hoàn: trạng thái hãng `returned` không tự nhập kho. Nhân viên hỗ trợ lập phiếu `delivery_return`, kho nhận và kiểm tra như trên. COD vẫn không được tự coi đã thu.
- Sửa chữa lưu lịch sử nhiều lần; chốt kết quả và bàn giao cần tham chiếu chứng từ. Đổi cùng SKU xuất riêng lượng thay thế từ tồn chưa giữ của kho gốc, cần thêm quyền inventory.adjust; không được xuất hai lần khi retry. Chưa hỗ trợ đổi chéo SKU/bù giá hoặc đặt linh kiện sửa chữa tự động.
- Serial được nhân viên kho gắn theo SKU đã phân bổ, không vượt số lượng; lưu số tháng cam kết và audit. Serial unique toàn hệ thống nhằm tránh gán trùng; chưa có luồng chuyển quyền serial sang đơn bán lại. Thiết bị có serial đã đăng ký cần quy trình bàn giao riêng trước khi bán lại, không tạo serial giả để vượt ràng buộc. Hàng không áp dụng serial có thể dùng warrantyMonthsSnapshot của mặt hàng.

## 4. Duyệt hoàn và đối soát tiền

Hồ sơ `return` có kết quả đề nghị hoàn mới được duyệt số tiền. Quyền `returns.approve` tách khỏi `support.write`. Tiền duyệt không vượt giá mặt hàng trả hoặc số thu còn lại sau các phiếu đã duyệt khác. Chưa tự hoàn phí giao/lắp ráp trên hồ sơ; các quyết định ngoài giá hàng cần đối chiếu riêng.

Quyền `payments.reconcile` ghi chứng từ **đã chuyển tiền thật**, liên kết serviceCaseId và số tiền đúng phiếu duyệt. Không gọi ngân hàng. Khóa đơn, tiền đã thu/đã hoàn và unique CashEvent.serviceCaseId ngăn hoàn quá số dư hoặc hoàn hai lần. Không đóng hồ sơ hoàn tiền trước khi có chứng từ hoàn.

Thu COD lưu gross khách trả. Có thể kèm remittance gồm vận đơn đã giao, phí khấu trừ và net hãng chuyển; bắt buộc `gross = fee + net`. Báo cáo tách gross thu/hoàn với chỉ tiêu hãng thực chuyển và phí khấu trừ; các bảng kê chưa nhập không được suy đoán bằng cước dự tính. Không coi netCash cũ là số dư ngân hàng hoặc lợi nhuận. Đây là đối soát thủ công theo chứng từ, chưa tự nhập bảng kê Viettel Post và chưa tích hợp kế toán.

## 5. Phân quyền và thông báo

| Vai trò | Nghiệp vụ Phase 7 |
|---|---|
| Owner/admin | Cấu hình vận chuyển; xử lý vận đơn, kho, hậu mãi; duyệt và ghi chứng từ tiền |
| Kho | Vận đơn, bàn giao, serial, đọc hồ sơ; nhận/kiểm tra hàng bằng inventory.adjust |
| Hỗ trợ | Đọc đơn, tiếp nhận/duyệt nhận hồ sơ, ghi sửa chữa/kết quả/bàn giao; không tự duyệt số tiền hoặc nhập kho |
| Bán hàng | Đọc đơn/vận đơn; quyền chuyển trạng thái của Phase 6, không có quyền cấu hình/duyệt hoàn |
| Khách | Đơn và hồ sơ của mình sau xác minh; không đọc phân bổ kho, chứng từ tiền nội bộ |

Mọi mutation nhạy cảm kiểm tra quyền trong transaction, expectedVersion và UUID Idempotency-Key; riêng gửi/hủy hãng chống lặp bằng intent/state bền vững trước network. Thay đổi hồ sơ có lịch sử và outbox để gửi thông báo. Khách thấy trạng thái ngay trên trang đơn; email/SMS outbound vẫn cần dispatcher và nhà cung cấp của các phase sau, chưa coi outbox là đã gửi email.

## 6. API và kiểm thử

Xem [OpenAPI qua Phase 7](openapi.json). Các nhóm mới: `/fulfillment-policy`, `/admin/fulfillment-policy`, `/admin/checkout-policy`, `/admin/shipments`, `/admin/orders/:id/shipments`, `/admin/orders/:id/fulfillment`, `/admin/orders/:id/serials`, `/orders/:id/after-sales`, `/orders/:id/service-cases`, `/admin/service-cases`, `/admin/orders/:id/delivery-return`, `/webhooks/viettelpost`. Ngoại lệ, cash remittance và policy snapshot đều lưu trong PostgreSQL.

```sh
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
# Chạy tập trung:
npm run test:backend:integration -- fulfillment.integration.js
npm run test:catalog:e2e -- fulfillment.spec.js
```

Kết quả: **21 unit + 80 integration PostgreSQL + 20 regression frontend + 28 E2E desktop/mobile = 149 kiểm thử qua**; build và kiểm tra schema thành công. Đã xem ảnh giao diện hậu mãi desktop/mobile, không tràn ngang. Ca kiểm tra gồm không có quyền, stale version, tạo/gửi lại vận đơn, timeout không tạo trùng, webhook giả/trùng/cũ, xuất hàng, giao thất bại/giao lại, giao hoàn, cách ly/nhập hoàn, sửa/đổi, quyền lợi hết hạn, bảo hành sau hoàn tiền, sở hữu đơn khách, snapshot chính sách, duyệt/ghi hoàn đúng một lần và đối soát gross/fee/net. E2E dùng API/PostgreSQL thật với vận đơn **thủ công**, không thay thế nghiệm thu với dịch vụ Viettel Post thật.
