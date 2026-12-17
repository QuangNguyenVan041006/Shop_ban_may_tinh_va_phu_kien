# Nghiệp vụ website bán PC và phụ kiện

## 1. Phạm vi và vai trò

Cửa hàng tại Hà Nội, bán PC lắp ráp, linh kiện và phụ kiện. Danh mục thực tế, địa chỉ showroom và phạm vi giao phải lấy từ cấu hình cửa hàng; không dùng địa chỉ TTGShop trong dữ liệu clone làm địa chỉ kinh doanh của dự án.

| Vai trò | Quyền chính | Giới hạn |
| --- | --- | --- |
| Khách | Xem hàng, giỏ phiên khách, báo giá, đặt hàng, tra cứu đã xác minh | Không tra đơn chỉ bằng mã đơn |
| Khách hàng | Quyền khách, địa chỉ, lịch sử đơn, yêu thích, yêu cầu hậu mãi | Chỉ tài nguyên thuộc mình |
| Bán hàng | Đọc và xác nhận đơn, liên hệ khách, xử lý đơn trong quyền | Không tự cấp quyền hoặc điều chỉnh kho |
| Kho | Nhập/kiểm kho, đóng gói, xuất kho, bàn giao vận chuyển | Không sửa giá hay xác nhận hoàn tiền |
| Hỗ trợ | Tra hồ sơ cần thiết, tiếp nhận đổi trả/bảo hành | Không tự hoàn tiền hoặc xem dữ liệu ngoài công việc |
| Quản trị | Quản lý hàng, giá, ưu đãi, đơn, cấu hình và phê duyệt | Thao tác nhạy cảm phải ghi audit |
| Chủ hệ thống | Cấp/thu hồi vai trò nhân viên và quyền quản trị | Không có tài khoản mặc định công khai |

Quyền được gán theo permission, kiểm tra trên server ở từng thao tác. Một nhân viên có thể có nhiều vai trò. Nhật ký ghi người thực hiện, tài nguyên, thời điểm, lý do và thay đổi; không chứa mật khẩu/token.

## 2. Sản phẩm, SKU và bộ PC

- Product là trang nội dung; SKU là mặt hàng có giá và tồn kho, kể cả sản phẩm chỉ có một biến thể.
- Slug ổn định cho URL; SKU và ID database duy nhất. ID `ttg-*`/ID giả của frontend không phải ID vận hành.
- Trạng thái sản phẩm: `draft`, `active`, `archived`. Chỉ SKU hợp lệ thuộc sản phẩm active được mua.
- Giá và tồn chỉ lấy từ backend. Thông số, bảo hành, ảnh, trọng lượng/kích thước vận chuyển cần được kiểm duyệt.
- PC lắp theo yêu cầu là SKU kiểu `bundle`, có danh sách SKU linh kiện và số lượng. Xuất/giữ tồn linh kiện, không trừ thêm tồn bộ PC.
- Linh kiện bundle chỉ được tham chiếu SKU kiểu `stocked`; không cho bundle lồng nhau hoặc chu trình.
- Khả dụng bộ PC bằng số bộ ráp được từ linh kiện khả dụng; số lượng tối đa theo linh kiện giới hạn, không cộng số linh kiện.
- Giá bộ PC do bảng giá bộ PC trên server quyết định, có thể khác tổng giá linh kiện; khi đặt phải chụp lại giá bộ và cấu hình linh kiện.
- Build PC khách tự chọn gồm các SKU linh kiện riêng; thêm vào giỏ không tạo SKU bán hàng mới. Nếu có phí lắp ráp, lưu như khoản phí minh bạch từ cấu hình server.
- Ngừng bán thay vì xóa SKU đã có lịch sử đơn. Ảnh đã gắn đơn không được làm mất bằng xóa tài nguyên tùy tiện.

## 3. Giá, ưu đãi và báo giá

- Tiền VND là số nguyên không âm, không tính tiền bằng số thực. API truyền số nguyên trong giới hạn an toàn của JavaScript; database dùng bigint/check constraint tương ứng.
- Chưa chốt giá đã bao gồm thuế hay chưa: cấu hình rõ trước khi nhập hàng production. Khi thay quy tắc phải lưu phiên bản và áp dụng vào báo giá mới.
- Thứ tự tính: tổng dòng hàng → giảm giá dòng/đơn → phí lắp/giao → ưu đãi phí giao → khoản thuế cần cộng nếu chính sách quy định → tổng phải trả.
- Tổng tiền không âm, giảm giá không vượt giá trị hợp lệ. Phân bổ giảm giá theo số nguyên, phần dư theo thứ tự ổn định của ID dòng; tổng phân bổ phải khớp tổng giảm.
- Báo giá chứa các khoản tiền, chính sách giá, người nhận, phiên bản giỏ, thời hạn và lý do không mua được từng dòng. Quote không giữ hàng.
- Server tính lại khi tạo đơn. Giá/phí thay đổi thì trả `QUOTE_CHANGED` và báo giá mới để khách xác nhận; không tự nâng tổng tiền khách đã đồng ý.
- Phí giao theo vùng cấu hình, trọng lượng/kích thước hoặc báo giá nhà vận chuyển. Chưa cấu hình địa chỉ/vùng thì trả không thể báo giá, không mặc định miễn phí.
- Chính sách cộng dồn mã, giới hạn lượt dùng, ngân sách và hoàn lượt khi hủy phải cấu hình; quota được cập nhật cùng transaction tạo đơn.

## 4. Giỏ và danh tính khách

- Giỏ tài khoản lưu trên server; giỏ khách gắn token ngẫu nhiên qua cookie HttpOnly. Không nhận userId từ client để quyết định chủ giỏ.
- LocalStorage hiện tại chỉ là dữ liệu phát triển. Khi chuyển sang API, tạo giỏ phiên bản mới; chỉ migrate ID có ánh xạ SKU rõ ràng, loại bỏ ID không ánh xạ và báo người dùng.
- Đăng nhập hợp nhất giỏ trong transaction: cộng số lượng cùng SKU, không vượt giới hạn mua; trả các dòng cần khách sửa. Hợp nhất lại cùng cartId không cộng thêm lần nữa.
- Mua khách không bắt buộc lập tài khoản. Liên hệ nhận đơn phải được kiểm tra theo chính sách chống gian lận được cấu hình.
- Tra cứu khách bằng mã đơn và OTP qua kênh liên hệ đã lưu: phản hồi yêu cầu OTP không tiết lộ đơn có tồn tại; giới hạn gửi/thử, OTP có hạn và dùng một lần.
- Sau xác minh trả quyền truy cập ngắn hạn chỉ cho đúng đơn, không cấp phiên tài khoản. Chỉ liên kết đơn với tài khoản khi xác minh kênh liên hệ khớp.

## 5. Tồn kho và đơn hàng

- Mỗi SKU stocked có `onHand` và `reserved` theo kho; `available = onHand - reserved`. Không cho `onHand < reserved` hoặc `reserved < 0`.
- Thêm giỏ không giữ tồn. Tạo đơn mới giữ tồn; trừ onHand và giải phóng reserved khi xuất hàng thực tế. Theo dõi các lần xuất/hoàn qua StockMovement.
- Transaction tạo đơn: khóa/kiểm tra quote và giỏ → kiểm tra SKU/giá → bung bundle → khóa tồn theo thứ tự kho/SKU cố định → kiểm tra quota ưu đãi → giữ tồn → ghi snapshot đơn và payment intent/outbox → tiêu thụ quote → commit.
- Cùng SKU xuất hiện trực tiếp và trong bộ PC phải được cộng nhu cầu trước khi kiểm tra tồn. Không kiểm tra từng dòng độc lập rồi bán vượt kho.
- Gọi thanh toán/vận chuyển bên ngoài transaction database; sử dụng outbox và idempotency để retry.
- Dùng `Idempotency-Key` cho tạo đơn. Khóa theo chủ giỏ + thao tác + key, lưu hash request và kết quả. Cùng key/cùng body trả cùng đơn; khác body trả `IDEMPOTENCY_CONFLICT`.
- Đơn COD giữ hàng theo thời hạn xác nhận cấu hình; đơn online giữ theo thời hạn trả tiền cấu hình. Worker giải phóng đơn hết hạn. Không tự chọn thời hạn kinh doanh cứng trong code.
- Hủy/expire giải phóng phần đang giữ đúng một lần; hàng đã xuất phải qua luồng trả hàng xác nhận thực nhận, không tự cộng kho bằng đổi trạng thái đơn.

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> confirmed: xác nhận đủ điều kiện
  pending --> cancelled: khách/nhân viên hủy hợp lệ
  pending --> expired: hết hạn giữ hàng
  confirmed --> packing: kho tiếp nhận
  confirmed --> cancelled: chưa xuất, được phép hủy
  packing --> shipping: xuất kho và bàn giao
  packing --> cancelled: kho xác nhận chưa xuất, có quyền hủy
  shipping --> completed: giao thành công
  shipping --> delivery_failed: giao thất bại
  delivery_failed --> shipping: giao lại
  delivery_failed --> returned: xác nhận hàng hoàn
  completed --> [*]
  cancelled --> [*]
  expired --> [*]
  returned --> [*]
```

Hoàn/đổi sau hoàn tất theo ReturnRequest riêng, không ghi đè `completed`. Thanh toán, vận đơn và hậu mãi có trạng thái riêng. Chuyển trạng thái phải có precondition; hai nhân viên xử lý đồng thời chỉ một thay đổi được chấp nhận.

## 6. Thanh toán, giao hàng và hậu mãi

- Payment: `pending`, `processing`, `paid`, `failed`, `cancelled`, `partially_refunded`, `refunded`. COD chỉ paid khi có bằng chứng thu/đối soát hợp lệ.
- Redirect của trình duyệt không xác nhận đã trả tiền. Webhook kiểm tra chữ ký, merchant, số tiền, currency, externalId; event/provider reference duy nhất.
- Callback đến trễ sau expire/hủy không tự mở lại đơn: ghi nhận tiền, tạo hồ sơ xử lý ngoại lệ/hoàn tiền; không đánh dấu giao được khi thiếu tồn.
- Hoàn tiền có người duyệt, idempotency, giới hạn tổng hoàn không vượt số đã thu và lịch sử đối soát. Hủy đơn không đồng nghĩa nhà cung cấp đã hoàn tiền.
- Shipment lưu mã vận đơn, địa chỉ snapshot, carrier, sự kiện và lần thử. Timeout tạo vận đơn cần tra cứu khóa yêu cầu trước khi gửi tạo lại.
- ReturnRequest gồm hàng, số lượng, lý do, ảnh, kết quả kiểm tra và phương án xử lý. WarrantyClaim theo serial/SKU, ngày mua và điều kiện đã công bố.
- Thời hạn đổi trả, điều kiện bảo hành, ai trả phí hoàn, hạn mức COD và biểu phí chưa có thông tin cửa hàng: để cấu hình chưa công bố, chặn phát hành khi còn trống.

## 7. Điều kiện dữ liệu kinh doanh

Tên/ảnh/banner/liên hệ TTGShop là tài liệu tham khảo giao diện. Không dùng tên, số điện thoại, địa chỉ hoặc giá/tồn giả làm dữ liệu cửa hàng Hà Nội. Trước production cần thay nội dung, xác nhận nguồn ảnh, kiểm kê kho thực tế và cấu hình các chính sách đang mở trong ACCEPTANCE.
