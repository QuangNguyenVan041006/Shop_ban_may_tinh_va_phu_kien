# Phase 6 — Quản trị sản phẩm, kho và đơn hàng

Đã triển khai phần ứng dụng quản trị: danh mục/thương hiệu/thông số, sản phẩm/SKU/bundle, ảnh, kho, tiếp nhận/xử lý đơn, ghi chứng từ COD/hoàn tiền và báo cáo theo kỳ. Từng API kiểm tra permission ở server; các service ghi dữ liệu kiểm tra lại tài khoản còn hoạt động và quyền hiện tại trong transaction.

Đây chưa phải điều kiện mở bán: chính sách phí/hạn mức/thời hạn ở [Phase 5](../phase-5/README.md) vẫn cần chủ cửa hàng chốt, email/SMS chưa có nhà cung cấp, vận chuyển/thu hộ tự động và quy trình trả hàng thuộc Phase 7. Các chức năng chứng từ Phase 6 chỉ ghi nhận tiền đã thực hiện và được người có quyền đối chiếu; không tự chuyển tiền.

## 1. Quyền và điều hướng

| Quyền              | Vai trò mặc định                        | Tác vụ                                                                |
| ------------------ | --------------------------------------- | --------------------------------------------------------------------- |
| catalog.read       | owner, admin, sales                     | Đọc catalog quản trị, tìm SKU                                         |
| catalog.write      | owner, admin                            | Tạo/sửa/ẩn taxonomy, sản phẩm, SKU/bundle, thông số, ảnh gắn sản phẩm |
| media.write        | owner, admin                            | Tải ảnh xử lý, quản lý liên kết ảnh                                   |
| inventory.read     | owner, admin, warehouse                 | Kho, số dư, lịch sử biến động, chọn SKU nhập kho                      |
| inventory.adjust   | owner, admin, warehouse                 | Tạo/sửa kho, điều chỉnh tồn, đóng gói/xuất hàng                       |
| orders.read        | owner, admin, sales, warehouse, support | Đọc đơn và các thông tin cần cho xử lý                                |
| orders.transition  | owner, admin, sales                     | Xác nhận, hoàn tất hoặc hủy trong trạng thái cho phép                 |
| payments.reconcile | owner, admin                            | Ghi chứng từ thu COD và hoàn tiền thực tế                             |
| reports.read       | owner, admin                            | Báo cáo tài chính vận hành và xem chứng từ                            |
| users.manage       | owner                                   | Quản lý vai trò/khóa tài khoản theo Phase 4                           |

`/admin` có layout, điều hướng và màn hình riêng; quyền không có sẽ ẩn mục tương ứng. Truy cập URL trực tiếp vẫn qua guard; server là nơi quyết định. Permission mới được bootstrap và cấp cho owner/admin hiện có bằng migration, không tạo tài khoản/mật khẩu mặc định.

GET chi tiết đơn không trả chứng từ tiền cho người chỉ có orders.read. Số dư tồn hiện tại trong allocation chỉ trả khi có inventory.read; các vai trò khác chỉ thấy SKU, kho và lượng phân bổ của chính đơn đang xem. Chi tiết catalog cũng ẩn balances khi người đọc không có inventory.read. Không cho khách hàng gọi API quản trị.

## 2. Catalog và thông số

- Danh sách có tìm kiếm, phân trang; sản phẩm lọc draft/active/archived. Bộ chọn danh mục, thương hiệu, SKU có tìm kiếm/phân trang, không giới hạn ngầm ở 100 bản ghi đầu.
- Tạo sản phẩm nháp → thêm SKU → ảnh/thông số → mở bán. Không mở bán khi chưa có SKU hoạt động.
- SKU có giá nguyên VND, giá so sánh không nhỏ hơn giá bán, bảo hành, trạng thái và version. Loại stocked/bundle không đổi sau tạo.
- Bundle chỉ tham chiếu SKU stocked, không cho trùng linh kiện, tham chiếu chính nó hoặc bundle lồng nhau; tồn vẫn lấy từ linh kiện.
- Thông số có danh mục, mã, nhãn, đơn vị, kiểu text/string/number/boolean/list và trạng thái. Giá trị phải đúng danh mục/kiểu. Khi đã có giá trị, không đổi kiểu hoặc danh mục định nghĩa cũ; tạo định nghĩa mới. Muốn chuyển sản phẩm sang danh mục khác phải gỡ giá trị thông số cũ trước.
- Các thao tác DELETE taxonomy/SKU/product là ẩn hoặc ngừng bán; không xóa hàng đã có lịch sử. Ảnh chỉ gỡ liên kết, không xóa file đã công khai.
- Chỉnh sửa yêu cầu expectedVersion và lý do; lỗi version trả 409, giao diện yêu cầu tải lại. Catalog edit dùng transaction ngắn với khóa writer chung trước khi đọc version; checkout vẫn giữ quy tắc khóa catalog của Phase 5 để không đổi giá/cấu hình giữa lúc xác nhận.
- Snapshot tên, SKU, giá, linh kiện và địa chỉ của đơn cũ giữ nguyên khi catalog đổi. Đơn đã giữ tồn vẫn được xuất theo allocation cũ khi sản phẩm ngừng bán.

## 3. Upload và lưu trữ ảnh

`POST /api/v1/admin/media` nhận **raw body** có Content-Type image/jpeg, image/png hoặc image/webp; không nhận tên đường dẫn do client chọn. Cần session, CSRF, Origin hợp lệ và media.write trước khi đọc body upload.

Giới hạn 5 MB, 16 triệu pixel; kiểm tra chữ ký file, Content-Type và kết quả giải mã. Không nhận SVG, HTML, PDF, ảnh nhiều khung hoặc nội dung giả ảnh. Sharp được pin phiên bản; ảnh xoay theo orientation, thu tối đa 1920×1920 và tái mã hóa WebP, bỏ metadata.

Tên công khai là SHA-256 của dữ liệu WebP đã xử lý, `/media/<hash>.webp`. File được ghi tạm rồi đổi tên nguyên tử; đăng ký metadata trong database khóa theo hash để upload giống nhau đồng thời không tạo bản ghi trùng. Route đọc chỉ phục vụ tên hash hợp lệ có MediaAsset; không mở directory listing hoặc đường dẫn tùy ý.

Ảnh hợp lệ có cache immutable; ảnh thiếu file/không đăng ký trả 404 JSON và no-store. Không cache lỗi 404 như ảnh, tránh tình trạng tải lên lại nhưng trình duyệt vẫn giữ ảnh lỗi.

`MEDIA_ROOT` mặc định `.backend-data/media`, được Git bỏ qua. Integration/E2E dùng `.backend-data/test-media` và database `_test` riêng. Vite dev/preview proxy cả `/api` và `/media` tới backend. Khi triển khai cần volume bền vững, backup đồng bộ file + database và reverse proxy hai đường dẫn; nhiều instance phải dùng chung storage. Chưa tích hợp object storage/CDN hoặc job dọn file mồ côi. Không tự xóa file chưa gắn sản phẩm vì có thể đang được tải lên/gắn ở request khác.

## 4. Kho và sổ biến động

Kho có mã, tên, địa chỉ, trạng thái, version. Không ẩn kho đang giữ tồn cho đơn. Nhân viên chọn SKU stocked và kho, nhập delta dương/âm với lý do; expectedVersion=0 chỉ khi balance chưa có. Không điều chỉnh tồn bundle và không để onHand nhỏ hơn reserved.

Điều chỉnh có Idempotency-Key UUID, khóa theo SKU/kho, kiểm tra version và cập nhật balance + StockMovement + audit + kết quả idempotency cùng transaction. Gửi lại cùng key/body không nhập hàng hai lần; khác body trả 409. Giữ/xuất/hoàn từ đơn dùng cùng quy tắc khóa balance theo SKU/kho/ID, không sửa tồn bằng cách gán số từ trình duyệt.

Giao diện xem tồn thực tế/đã giữ/khả dụng; lịch sử có lý do, delta thực tế/delta giữ và thời điểm, tìm kiếm, phân trang, lọc ngày theo giờ Hà Nội. StockMovement không bị sửa/xóa qua API.

## 5. Xử lý đơn và COD

```text
pending → confirmed → packing → shipping → completed
pending / confirmed / packing → cancelled (theo quyền và điều kiện)
```

- Xác nhận: orders.transition, pending còn hạn; bỏ hạn pending trên Order. Tồn đã giữ tiếp tục giữ đến xuất/hủy; worker Phase 5 chỉ expire pending.
- Đóng gói/xuất: inventory.adjust + orders.read. Xuất cần mã bàn giao/vận đơn; reservation phải còn active. Chuyển active → consumed, giảm onHand và reserved đúng lượng đã giữ, ghi movement dispatch duy nhất mỗi order/balance.
- Hoàn tất: orders.transition, đang shipping, có tham chiếu xác nhận giao. Lưu completedAt để báo cáo theo kỳ. Không tự đổi paymentStatus sang paid.
- Hủy pending/confirmed/packing khi chưa có tiền và chưa xuất; packing cần thêm inventory.adjust. Giải phóng reserved đúng một lần, không tăng onHand. Sau shipping phải dùng quy trình giao thất bại/trả hàng Phase 7.
- Mỗi thao tác yêu cầu expectedVersion, reason và Idempotency-Key UUID; khóa Order và kiểm tra lại trạng thái. Hai nhân viên dùng cùng version chỉ một thay đổi khác key được chấp nhận; phát lại cùng key trả kết quả đã lưu.

Chứng từ thu/hoàn chỉ cho COD đã completed và payments.reconcile. Thu phải đúng grandTotal, chỉ một lần; thời điểm từ lúc tạo đơn đến hiện tại, có mã chứng từ/lý do. Refund không vượt collected−refunded, có thể một phần hoặc toàn bộ; paymentStatus lần lượt paid/partially_refunded/refunded. Mỗi chứng từ có key và ràng buộc unique; khóa Order để các request cạnh tranh không vượt số được hoàn.

Đây là ghi nhận vận hành thủ công sau đối chiếu, không gọi ngân hàng/đơn vị giao hàng và không phát lệnh hoàn tiền. Ghi refund không tự nhập lại kho hoặc đổi trạng thái completed. Phê duyệt yêu cầu đổi trả, bằng chứng hàng hoàn, thu hộ/đối soát nhà vận chuyển tự động sẽ triển khai ở Phase 7–8.

## 6. Báo cáo và định nghĩa số liệu

`GET /api/v1/admin/reports/summary?from=<ISO>&to=<ISO>` dùng khoảng **[from,to)**, tối đa 366 ngày. Giao diện chuyển ngày Hà Nội sang mốc ISO chính xác, ngày kết thúc bao gồm toàn ngày đã chọn.

- Nhóm completed: chỉ đơn có status=completed và completedAt trong kỳ. Tách tiền hàng, giảm giá, tiền hàng sau giảm, phí giao, phí lắp, thuế cộng thêm và tổng giá trị đơn. Giá bán theo chính sách included; không tự tách VAT hoặc coi đây là báo cáo kế toán theo chuẩn thuế.
- Nhóm cancelled/expired: theo updatedAt trong kỳ, thể hiện số đơn/giá trị riêng, không cộng vào completed.
- Thu/hoàn: cộng CashEvent theo occurredAt trong kỳ; tiền hoàn kỳ này có thể thuộc đơn giao kỳ trước. netCash = thu − hoàn, có thể âm. Không tự trừ các khoản hoàn khác kỳ vào chỉ tiêu tiền hàng completed để tránh trộn hai cơ sở thời gian.
- Tồn: số movement, biến động onHand và reserved ròng theo createdAt. Chi tiết có trong lịch sử kho.
- Đơn completed cũ không có completedAt được đếm cảnh báo riêng, không đoán ngày từ updatedAt rồi đưa vào doanh thu.

Không sửa lịch sử bằng chỉnh dữ liệu báo cáo trên trình duyệt. Các số là tổng dữ liệu đã ghi nhận; chưa tích hợp hóa đơn, đối soát tự động hoặc dữ liệu kế toán bên ngoài.

## 7. API và migration

[OpenAPI tổng hợp qua Phase 6](openapi.json) gồm tài khoản/catalog/COD và các nhóm mới:

| Nhóm     | Endpoint                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Taxonomy | GET/POST /admin/categories, /admin/brands, /admin/specifications; PATCH/DELETE theo :id                                                                |
| Sản phẩm | GET/POST /admin/products; GET/PATCH/DELETE /admin/products/:id                                                                                         |
| SKU      | GET /admin/skus; POST /admin/products/:id/skus; PATCH/DELETE theo :skuId                                                                               |
| Ảnh      | GET/POST /admin/media; POST /admin/products/:id/images; PATCH/DELETE theo :imageId; GET /media/:filename ngoài /api/v1                                 |
| Kho      | GET/POST /admin/warehouses; PATCH theo :id; GET /admin/inventory, /admin/inventory/skus, /admin/inventory/movements; POST /admin/inventory/adjustments |
| Đơn      | GET /admin/orders, /admin/orders/:id; POST /admin/orders/:id/transitions, /admin/orders/:id/cash-events                                                |
| Báo cáo  | GET /admin/reports/summary                                                                                                                             |

Migration `202612180003_admin_operations` thêm version taxonomy/kho, trạng thái định nghĩa thông số, MediaAsset, CashEvent, mốc xuất/hoàn tất đơn, paymentStatus partially_refunded và hai permission mới. Có ràng buộc tiền/chứng từ thu COD duy nhất; không sửa migration cũ, không reset/drop database dev.

```sh
npm install
npm run db:generate
npm run db:migrate
npm run db:validate
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
```

Có thể chạy riêng `npm run test:backend:integration -- admin.integration.js` hoặc `npm run test:catalog:e2e -- admin.spec.js`; runner integration chỉ nhận tên file hợp lệ trong thư mục test, vẫn kiểm tra database local `_test` tách khỏi dev.

Kết quả: **18 unit + 65 integration PostgreSQL + 20 regression frontend + 26 E2E desktop/mobile với API thật = 129 kiểm thử**; build thành công. E2E tạo danh mục/thương hiệu/sản phẩm/SKU/ảnh, mở bán, nhập kho, đặt COD ở trình duyệt khách, xác nhận → đóng gói → xuất → giao hoàn tất → ghi COD → báo cáo. Có kiểm thử chặn URL/quyền trực tiếp, stale version, update cạnh tranh, idempotency, ảnh giả/pixel bomb/thiếu file/upload trùng, giới hạn thu/hoàn và snapshot không đổi khi sửa catalog.

Module quản trị được tải riêng khi vào /admin, không thêm toàn bộ bundle này vào trang mua hàng. Các cảnh báo dependency đã ghi trong Phase 2/3 vẫn cần xử lý trước phát hành production; Phase 6 không tự nâng major ngoài phạm vi.

Tham khảo upload: [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [Sharp constructor](https://sharp.pixelplumbing.com/api-constructor/).
