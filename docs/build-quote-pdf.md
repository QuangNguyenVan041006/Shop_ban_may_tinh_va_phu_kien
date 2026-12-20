# Xuất báo giá cấu hình PC

## Cách dùng

Mở `http://localhost:5173/#/build`, chọn linh kiện rồi bấm **Xuất báo giá PDF** trong bảng tổng quan. Cửa sổ xem trước hiển thị tên cửa hàng, thời điểm tạo theo giờ Việt Nam, từng loại linh kiện/tên/SKU, số lượng, đơn giá, thành tiền, tổng tiền, tình trạng hết hàng, kết quả tương thích và lưu ý. Bấm **Tải PDF** để tải `bao-gia-cau-hinh-pc.pdf`. Chưa chọn linh kiện sẽ có thông báo và không gửi yêu cầu xuất.

Cấu hình hiện tại chọn một SKU tại mỗi vị trí với số lượng 1. Báo giá tái sử dụng đúng số lượng này, không lấy số lượng từ giỏ và không bổ sung cơ chế ghép cấu hình khác. Báo giá chưa đầy đủ vẫn xuất được; các linh kiện thiếu và kiểm tra thiếu dữ liệu hiện rõ. VGA có thể không cần nếu CPU đã khai báo đồ họa tích hợp, theo logic hiện có.

Khách không cần đăng nhập để xem/kiểm tra cấu hình và xuất PDF. Lưu cấu hình vào tài khoản, thay đổi chia sẻ riêng và thêm giỏ vẫn yêu cầu đăng nhập. Không tạo đơn, giữ kho hoặc ghi báo giá vào database.

## Dữ liệu mới và tính nhất quán

- Hai endpoint chỉ đọc, không yêu cầu tài khoản: `POST /api/v1/builds/quote` và `POST /api/v1/builds/quote/pdf`. Body giống build hiện có: `{ "selection": { "cpu": "UUID-SKU", "ram": "UUID-SKU" } }`.
- Máy chủ kiểm tra schema rồi chạy `evaluateBuild` trong transaction `RepeatableRead`. Tái sử dụng điều kiện công bố/mở bán, giá SKU, tồn kho và `validateCompatibility`; không nhận tên/giá/tổng tiền hay kết quả tương thích do trình duyệt gửi.
- Endpoint xem trước trả snapshot. Endpoint PDF đọc lại dữ liệu và trả cùng một snapshot `quote` với `pdfBase64` được dựng trực tiếp từ snapshot đó. Không có hai lần đọc riêng giữa tính tiền và dựng PDF, tránh lệch tiền xem trước/PDF.
- Trình duyệt so sánh tên, giá, số lượng có thể mua, tình trạng hàng, kiểm tra tương thích. Nếu thay đổi, cập nhật bản xem trước và dừng tải để khách xem lại rồi bấm tải lần nữa. Mỗi lần bấm tiếp tục đều đọc lại. Thời điểm tạo được cập nhật theo snapshot mới.
- Khi không lấy được dữ liệu mới, hiển thị lỗi và cho thử lại; không tải PDF cũ. SKU đã ngừng công bố/mở bán hoặc bị xóa trả lỗi theo logic build, không làm lộ sản phẩm riêng. SKU vẫn công bố nhưng hết hàng được liệt kê kèm cảnh báo.
- Đơn giá × số lượng = thành tiền; tổng là tổng các dòng. Từ chối số tiền không an toàn hoặc không khớp với tổng từ build. Dữ liệu snapshot chỉ có linh kiện/cửa hàng, không có thông tin khách hàng.

## PDF và font

PDFKit chạy tại backend, giấy A4 dọc, font Be Vietnam Pro regular/bold có đủ glyph tiếng Việt được nhúng vào PDF. File font và giấy phép OFL tại `src/backend/assets/fonts/`; nguồn [Google Fonts](https://github.com/google/fonts/tree/main/ofl/bevietnampro). Không phụ thuộc font cài trên máy khách hoặc dịch vụ font khi tải PDF. Nội dung dài tự xuống trang; đầu bảng lặp lại khi danh sách linh kiện xuống trang và có số trang.

PDF và bản xem trước dùng chung nhãn, định dạng tiền/thời gian, ghi chú bắt buộc tại `src/shared/build-quote.js`. Ghi chú: “Báo giá tham khảo. Giá và tình trạng hàng có thể thay đổi. Vui lòng kiểm tra lại khi đặt hàng.”

Tên cửa hàng backend lấy từ `STORE_NAME` (mặc định `PC & Phụ kiện`). Nếu đổi thương hiệu, đặt cùng giá trị với `VITE_STORE_NAME` và khởi động lại backend/build lại frontend. Không có thông tin API/secret trong file PDF.

## File thay đổi

- Mới: `src/shared/build-quote.js`; `src/backend/services/build-quote-service.js`, `build-quote-pdf.js`; hai TTF và giấy phép trong `src/backend/assets/fonts/`.
- Backend sửa: `routes/builds.js`, `middlewares/customer-access.js`, `config/env.js`, `.env.example`.
- Frontend mới: `components/products/BuildQuoteDialog.jsx`, `styles/build-quote.css`. Sửa `pages/BuildConfigurator.jsx`, `App.jsx`, `main.jsx`.
- Dependencies: `pdfkit` runtime backend, `pdfjs-dist` chỉ dùng kiểm thử; `package.json`, `package-lock.json`.
- Kiểm thử: mới `src/backend/tests/build-quote.test.js`, `tests/frontend/build-quote.spec.js`; cập nhật test quyền khách và `playwright.config.js` cho ngoại lệ chỉ đọc; test E2E cũ không còn yêu cầu đăng nhập khi mở Build PC.
- Tài liệu: `README.md`, `docs/customer-access.md`, `docs/pc-builder.md` và file này.

## Kiểm thử

```sh
node --test src/backend/tests/build-quote.test.js src/backend/tests/customer-access.test.js
npm run test:frontend -- build-quote.spec.js
```

Backend kiểm tra cấu hình đủ/thiếu, số lượng 1, tiền từng dòng/tổng, giá/tên/tồn thay đổi, SKU ngừng bán, lỗi nguồn dữ liệu. PDF được đọc lại bằng PDF.js để kiểm tra A4, tiếng Việt, số tiền, ghi chú và phân trang báo giá dài.

Frontend kiểm tra khách chưa đăng nhập, chưa chọn linh kiện, xem trước/tải cấu hình thiếu, cấu hình đủ 8 dòng, giá đổi trước khi tải (phải xem lại), lỗi xem trước/PDF và thử lại. Chạy desktop/mobile, cùng kiểm tra hồi quy công cụ build và quyền khách. Có kiểm tra tải PDF từ catalog thật và đối chiếu tổng tiền với bản xem trước.
