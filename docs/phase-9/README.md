# Phase 9 — Build PC, nội dung và trải nghiệm mua hàng

Phase này nối frontend → Express → PostgreSQL cho các chức năng bên dưới. Dữ liệu dev hiện có được giữ nguyên; migration `202612180009_experience` bổ sung bảng và cột, không reset dữ liệu. [OpenAPI tổng hợp](openapi.json) tạo lại bằng `node scripts/generate-phase9-openapi.js`.

## Build PC

- Khách mở `/#/build`. Chọn SKU CPU, mainboard, một bộ RAM, VGA tùy chọn, case, PSU, một ổ cứng và tản nhiệt. Giá/tồn lấy từ server. Tìm theo tên, phân trang; lọc sơ bộ socket/chuẩn RAM trên giao diện, kết quả cuối do server kiểm tra.
- Quản trị → Sản phẩm → mở sản phẩm → **Thông số Build PC** ở từng SKU stocked. Chọn loại, khai báo thông số có cấu trúc và nguồn xác minh. Không tự phân loại SKU theo tên sản phẩm/danh mục và không tự điền thông số mẫu vào hàng thật.
- Để trống khi chưa biết. CPU và mainboard cần mã hỗ trợ CPU/BIOS giao nhau do nhân viên kiểm chứng từ danh sách nhà sản xuất. Socket khớp chưa đủ để khẳng định tương thích. Dùng cùng quy ước cho RAM (`DDR4`, `DDR5`), kích thước (`ATX`, `MATX`, `ITX`…), nguồn, giao tiếp ổ (`SATA`, `M.2_NVME`…). So sánh không phân biệt hoa thường.
- RAM: `capacityGB` là tổng dung lượng **cả bộ**, `modules` là số thanh trong bộ. Công cụ hiện dành cho desktop dùng DIMM; không kết luận cho mainboard SODIMM.
- Đầu điện nhập đủ ba số: PCIe 8-pin, 16-pin, EPS 8-pin; nhập **0** khi không có, để trống cả nhóm khi chưa biết. Không tự giả định dây chuyển đổi. Nguồn dựa trên tổng công suất khai báo CPU/RAM/VGA/ổ/tản + 75 W dự phòng mainboard/quạt, cộng 25% dư tải và không thấp hơn nguồn VGA khuyến nghị.
- Tản: kiểm socket, công suất khai báo, chiều cao. Case: chuẩn mainboard/PSU, giới hạn dài/dày VGA, cao tản và chỗ ổ SATA. Mainboard phải khai báo giao tiếp ổ hỗ trợ.
- Kết quả `compatible`, `incompatible`, `unknown` kèm từng lý do. Thiếu linh kiện bắt buộc, BIOS hoặc thông số không được coi là pass. Không dùng tên sản phẩm làm bằng chứng. Đây là kiểm tra theo thông số cửa hàng xác minh, vẫn cần kiểm QVL RAM/BIOS, khoảng trống khi gắn quạt/radiator và bố trí thực tế.
- Thêm cấu hình vào giỏ là một transaction có version giỏ; đọc lại SKU, thông số, giá và tồn khả dụng. Một linh kiện lỗi thì không thêm bất kỳ dòng nào; xung đột bị từ chối, thiếu dữ liệu cần xác nhận cảnh báo. Thêm một đơn vị mỗi SKU (RAM kit tính một đơn vị), cộng với số lượng hiện có. Chưa giữ tồn; checkout tiếp tục kiểm và giữ tồn theo Phase 5.
- Tài khoản lưu tối đa 100 cấu hình. Chia sẻ là lựa chọn rõ ràng; link token ngẫu nhiên 192-bit chỉ trả tên cấu hình và SKU, không trả tên/email/ID chủ tài khoản. Người có link xem được cấu hình. Chủ sở hữu có thể ngừng chia sẻ hoặc xóa; bật lại cấp token mới. Giá và tồn được kiểm tra lại khi mở, không cố định theo lúc lưu.
- Phạm vi hiện tại: một SKU mỗi vị trí, không tự giải bài toán số lane PCIe, nhiều GPU/ổ cứng, RAM OC/XMP/EXPO, AIO/radiator hoặc thiết bị ngoại vi. Thiếu phạm vi cần nhân viên xác minh; xuất PDF để sau như kế hoạch.

## Mua hàng và nội dung

- So sánh tối đa bốn sản phẩm công khai tại `/#/compare?items=slug1,slug2`; hiển thị từng phiên bản SKU và thông số, không trộn giá phiên bản này với thông số phiên bản khác. Danh sách chọn lưu trên trình duyệt, dữ liệu sản phẩm đọc lại API.
- Yêu thích tại `/#/favorites`: dữ liệu theo tài khoản, tối đa 500 sản phẩm, thêm lặp không trùng. Trang sản phẩm có nút yêu thích/so sánh và phần đánh giá.
- Chỉ tài khoản sở hữu đơn **đã giao thành công** mới đánh giá được dòng hàng đó, một lần mỗi dòng. Đơn khách cần liên kết vào tài khoản bằng quy trình xác minh có sẵn trước. Điểm 1–5, nội dung 10–3000 ký tự; mặc định chờ duyệt. Quản trị → Duyệt đánh giá để duyệt/ẩn, kiểm version và ghi lý do. API công khai chỉ trả đánh giá đã duyệt, điểm trung bình, nhãn đã mua; không trả thông tin người mua hoặc số đơn.
- Quản trị → Bài viết và chính sách, Banner, Bộ sưu tập ưu đãi. Quyền `content.write` mặc định owner/admin; có CSRF, audit, version. Nội dung cần bật và đến `publishedAt`; banner/deal tôn trọng lịch bắt đầu/kết thúc. Ẩn bằng tắt công bố, không xóa lịch sử.
- Bài viết tại `/#/articles`, chính sách tại `/#/articles?kind=policy`. Nội dung dạng văn bản xuống dòng, **không render HTML**; script nhập trong bài chỉ được hiển thị như chữ. Chính sách vận chuyển/đổi trả đang dùng trong đơn vẫn do cấu hình Phase 7 quyết định; bài viết không tự thay đổi điều kiện hợp đồng đã chụp trong đơn.
- Banner dùng ảnh đã upload qua thư viện backend và liên kết nội bộ; chặn URL ngoài/`javascript:`/`//host`. Upload vẫn cần `media.write`. Bộ sưu tập chọn sản phẩm thật; không tự giảm giá SKU, không giả mức giảm. Ưu đãi tiền áp dụng qua cấu hình Phase 8.
- Gợi ý khi gõ từ hai ký tự: debounce 250 ms, tối đa sáu sản phẩm công khai, tận dụng tìm kiếm tiếng Việt/mã SKU của catalog. Có thể nhấn Escape đóng gợi ý.
- Trang chủ có “Khách hàng đã chọn mua” dựa trên số lượng sản phẩm trong đơn giao thành công trong 90 ngày, lọc hàng đang mở bán; không có bằng chứng bán hàng thì không dựng danh sách giả. Đây là gợi ý tổng hợp theo doanh số, chưa cá nhân hóa theo lịch sử duyệt web.

## Email giao dịch — Resend

Chủ dự án chọn Resend và chưa có tài khoản. Tích hợp ứng dụng đã có; **không có API key thật, không tự bật gửi, chưa có nghiệm thu gửi/nhận thực tế**.

1. Tạo tài khoản Resend, xác thực tên miền gửi và tạo API key gửi email theo hướng dẫn nhà cung cấp.
2. Owner vào `/#/admin/email-settings`: email gửi, email nhận trả lời tùy chọn, URL website và API key. Lưu khi tắt để chuẩn bị cấu hình; bật sau khi đã kiểm tra staging. Dùng email nhận thử do bạn kiểm soát, không dùng khách thật để nghiệm thu.
3. API key nhập một lần, để trống để giữ nguyên; mã hóa AES-256-GCM theo `SESSION_SECRET`, không trả key trong GET, không ghi audit/log. Giữ an toàn khóa môi trường khi backup/restore; đổi khóa cần nhập lại key email.
4. Khi bật, server ghi thời điểm bắt đầu; không tự đưa lịch sử outbox trước thời điểm đó vào hàng đợi. Các delivery đã tạo trước khi tắt vẫn được giữ và tiếp tục xử lý nếu bật lại; đối chiếu hàng đợi trước khi bật lại. Có thể tắt để dừng vòng gửi mới. Việc đã được provider nhận không thể thu hồi qua nút tắt.
5. Worker mỗi 15 giây, claim bằng `FOR UPDATE SKIP LOCKED`, lease 60 giây; các app instance không gửi đồng thời cùng delivery. Recipient/nội dung/from được đóng băng và mã hóa ở lần thử đầu. Gọi cố định `https://api.resend.com/emails`, timeout 12 giây, không theo redirect; không cấu hình URL tùy ý để tránh lộ key.
6. `Idempotency-Key = pcshop-email/<outbox-event-id>` cố định. Lỗi mạng/429/5xx retry theo backoff tối đa 8 lần; lỗi cấu hình/đầu vào thông thường chuyển failed. Quá 23 giờ từ lần gửi đầu chuyển unknown để nhân viên đối chiếu; **không tự gửi lại khi cửa sổ chống trùng của provider có thể đã hết**. Không có nút gửi lại mù cho unknown. Payload hỏng/không giải mã được đánh failed để không chặn hàng đợi khác.
7. Trang cài đặt có danh sách trạng thái và số lần thử, không hiển thị người nhận/nội dung/token. `sent` nghĩa là API đã nhận yêu cầu, **chưa chứng minh đến inbox**. Cần đối chiếu dashboard/bounce thực tế; chưa tích hợp webhook delivery/bounce hoặc chiến dịch marketing.

Sự kiện hỗ trợ: tạo/hủy/hết hạn/đổi trạng thái đơn, thanh toán/hoàn tiền, vận chuyển, tiếp nhận/cập nhật hậu mãi, đổi/khôi phục mật khẩu, OTP tra cứu đơn qua email. Đơn không có email bỏ qua gửi. OTP/reset hết hạn trước lần render đầu được bỏ qua; nội dung retry cũ có thể chứa mã sau đó hết hạn và backend vẫn từ chối mã đó. SMS chưa có nhà cung cấp nên không được gửi bởi adapter email. Không thay đổi trạng thái tiền/kho từ kết quả gửi email.

Tra cứu bảo hành/serial, gửi và theo dõi yêu cầu đổi trả vẫn qua trang đơn đã xác minh của Phase 7. Email chứa liên kết vào trang đơn/tra cứu cần xác minh, không chứa token đăng nhập hay dữ liệu kho/secret.

Tài liệu nhà cung cấp: [Send Email](https://resend.com/docs/api-reference/emails/send-email), [Idempotency Keys — hiệu lực 24 giờ](https://resend.com/docs/dashboard/emails/idempotency-keys).

## Kiểm thử và nghiệm thu

Kết quả: **34 unit + 108 integration PostgreSQL + 20 regression frontend + 40 E2E desktop/mobile = 202 test qua**; build production thành công. Schema validate đạt, diff database dev → Prisma schema rỗng. Đã kiểm tra secret/Unicode và tham chiếu OpenAPI/tài liệu. Hồi quy frontend trên Windows chốt tuần tự bằng `npx playwright test --workers=1`; một lượt song song có ca focus không ổn định khi nhiều trình duyệt cùng chạy.

```sh
npm run db:generate
npm run db:migrate
npm run test:backend
npm run test:backend:integration
npm run test:frontend
npm run test:catalog:e2e
```

Backend integration và E2E thật cùng dùng database `_test`: **chạy tuần tự**, không chạy đồng thời hai suite này. E2E catalog lưu ảnh/trace tại `.backend-data/catalog-test-results`, tách regression frontend để không xóa artifact của nhau. Không reset/drop database dev.

- Unit: rule cấu trúc đầy đủ/thiếu dữ liệu, socket/RAM/BIOS/nguồn/tản/case, iGPU, giới hạn schema, API email/idempotency/ẩn lỗi.
- PostgreSQL: SKU ẩn/sai slot, quyền/CSRF/version, giỏ nguyên tử/giá mới/hết tồn, lưu/chia sẻ và thu hồi link, account isolation, đánh giá mua hợp lệ/duyệt, draft/lịch công bố, banner/link/ảnh, email key mã hóa, nhiều worker/chống trùng/backoff/không backfill lịch sử.
- Browser desktop/mobile: Build PC còn thiếu dữ liệu và xác nhận trước khi thêm, lưu/chia sẻ/ngừng chia sẻ, quản trị thông số, công bố bài văn bản không chạy script, yêu thích/so sánh/tìm kiếm, lưu API email tắt gửi thật. Ảnh dùng hàng/credential test riêng.
- Hồi quy giữ các luồng tài khoản, catalog, COD, kho, carrier, QR, coupon và hoàn tiền của Phase 0–8.

Trước kinh doanh: cửa hàng xác minh thông số manufacturer/BIOS/QVL, nhập nội dung/ảnh/chính sách thật và nghiệm thu lắp cấu hình đại diện. Nghiệm thu Resend thực tế cần tài khoản/domain/API key, kiểm gửi tới hộp thư thử, lỗi/bounce và quy trình đối chiếu unknown. Không coi bộ kiểm thử adapter giả lập là nghiệm thu dịch vụ thật.
