# Sản phẩm mẫu cho môi trường local

Xem trước kế hoạch nhập dữ liệu:

```sh
npm run catalog:populate-local
```

Thêm 3 sản phẩm mẫu cho mỗi danh mục lá đang hiển thị:

```sh
npm run catalog:populate-local -- --apply
```

Script chỉ chạy với database localhost có đuôi `_dev` hoặc `_test` trong môi trường development/test. Tài khoản thực hiện mặc định là `admin@pcshop.local`; có thể đổi bằng biến `CATALOG_ACTOR_EMAIL`. Tài khoản phải có quyền quản lý sản phẩm, ảnh và điều chỉnh kho.

Tên sản phẩm có tiền tố `[Mẫu]`. Tên, ảnh và thông số tham khảo lấy từ dữ liệu có sẵn trong dự án; các danh mục chưa có dữ liệu dùng sản phẩm minh họa. Giá không phải báo giá thị trường hiện tại. Mỗi SKU mới có 10 đơn vị tồn mẫu trong kho `LOCAL-DISPLAY-ONLY`, kèm lịch sử nhập kho và nhật ký quản trị. Không sử dụng tồn này cho kinh doanh thật.

Sản phẩm mẫu được bật hiển thị để xem trên trang cửa hàng và có thể sửa trong Quản trị → Sản phẩm. Chạy lại sẽ bỏ qua các sản phẩm đã nhập, kể cả khi đã sửa hoặc ẩn; không đặt lại giá hay tồn kho. Sản phẩm có sẵn của người dùng không bị ghi đè.

Ảnh chụp dữ liệu trước khi nhập và báo cáo kết quả được lưu trong `.backend-data/catalog-imports/`, không đưa lên Git. Lần nhập ban đầu đã thêm 48 sản phẩm vào 16 danh mục; đã kiểm tra API từng danh mục, trạng thái còn hàng, ảnh truy cập được và chạy lại không tạo trùng.
