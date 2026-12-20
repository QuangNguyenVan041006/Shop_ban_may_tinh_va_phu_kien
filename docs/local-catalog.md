# Sản phẩm mẫu cho môi trường local

Xem trước kế hoạch nhập dữ liệu:

```sh
npm run catalog:populate-local
```

Thêm 3 sản phẩm mẫu cho mỗi danh mục lá đang hiển thị:

```sh
npm run catalog:populate-local -- --apply
```

Đồng bộ chính sách bảo hành 12 tháng và các tên/mô tả còn ghi thời hạn cũ sau khi nhập dữ liệu tham khảo:

```sh
node scripts/set-local-warranty-12.js
```

Lệnh này chỉ áp dụng database development localhost, giữ nguyên giá/tồn kho và không sửa bảo hành đã chụp trên đơn hàng cũ.

Script chỉ chạy với database localhost có đuôi `_dev` hoặc `_test` trong môi trường development/test. Tài khoản thực hiện mặc định là `admin@pcshop.local`; có thể đổi bằng biến `CATALOG_ACTOR_EMAIL`. Tài khoản phải có quyền quản lý sản phẩm, ảnh và điều chỉnh kho.

Tên sản phẩm có tiền tố `[Mẫu]`. Tên, ảnh và thông số tham khảo lấy từ dữ liệu có sẵn trong dự án; các danh mục chưa có dữ liệu dùng sản phẩm minh họa. Giá không phải báo giá thị trường hiện tại. Mỗi SKU mới có 10 đơn vị tồn mẫu trong kho `LOCAL-DISPLAY-ONLY`, kèm lịch sử nhập kho và nhật ký quản trị. Không sử dụng tồn này cho kinh doanh thật.

Sản phẩm mẫu được bật hiển thị để xem trên trang cửa hàng và có thể sửa trong Quản trị → Sản phẩm. Chạy lại sẽ bỏ qua các sản phẩm đã nhập, kể cả khi đã sửa hoặc ẩn; không đặt lại giá hay tồn kho. Sản phẩm có sẵn của người dùng không bị ghi đè.

Ảnh chụp dữ liệu trước khi nhập và báo cáo kết quả được lưu trong `.backend-data/catalog-imports/`, không đưa lên Git. Lần nhập ban đầu đã thêm 48 sản phẩm vào 16 danh mục; đã kiểm tra API từng danh mục, trạng thái còn hàng, ảnh truy cập được và chạy lại không tạo trùng.

## Cập nhật ảnh minh họa

```sh
npm run catalog:refresh-local-images
npm run catalog:refresh-local-images -- --apply
```

Lệnh này chỉ bổ sung ảnh cho dữ liệu mẫu của dự án đang thiếu ảnh hoặc còn dùng placeholder gốc. Ảnh đã tải lên và ảnh đã chỉnh sửa được giữ nguyên. Mỗi lần đổi ảnh có ghi nhật ký quản trị; giá, SKU, tồn kho và trạng thái sản phẩm không thay đổi. Chạy lại không đổi các ảnh đã cập nhật.

Bảy ảnh minh họa được tạo bằng công cụ imagegen tích hợp, lưu tại `public/assets/local-catalog-{keyboard,mouse,headset,chair,cooler,case,psu}.webp` (600 × 600 px). Mỗi nhóm dùng chung ảnh minh họa, không phải ảnh xác nhận mẫu mã của từng phiên bản. Các danh mục khác tiếp tục dùng ảnh tham khảo có sẵn. Lần cập nhật đầu đã bổ sung/thay ảnh cho 28 sản phẩm mẫu.

Prompt tạo ảnh cho từng nhóm: `Generate a square ecommerce product illustration photo: {subject}. Single unbranded generic demonstration item, no logos, no text, no numbers, no watermark. Three quarter studio view, centered on pure white background, soft grounded shadow, realistic materials, clean product photography. Entire object fits with 12 percent breathing room. Suitable for a local demo PC shop catalog, visually accurate recognizable silhouette. Save the generated image asset for use in the project.`

Các giá trị `{subject}`:

- keyboard: `a black and light gray tenkeyless mechanical gaming keyboard, clearly visible individual keycaps and subtle teal RGB underglow`
- mouse: `a black ergonomic wireless gaming mouse, side buttons and a small teal light`
- headset: `a black over-ear gaming headset, padded headband and boom microphone`
- chair: `a black and gray gaming chair, high backrest, lumbar cushion, armrests and five wheel base`
- cooler: `a black PC dual tower air CPU cooler, metal heatsink fins and large circular RGB fan`
- case: `a black desktop computer tower case, tempered glass side panel and three front RGB fans`
- psu: `a black modular PC power supply unit, visible fan grille and neatly arranged connector sockets`
