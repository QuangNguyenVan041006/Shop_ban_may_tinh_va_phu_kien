# Danh mục và nội dung sản phẩm local

Đợt bổ sung này thêm 85 sản phẩm, chuẩn hóa 27 model cũ và lưu trữ 19 mẫu chung chung chưa được tham chiếu. Database sau cập nhật có 120 sản phẩm đang hiển thị trong 16 danh mục (ít nhất 5 sản phẩm/danh mục). Hai mẫu cũ đang được giỏ hàng hoặc đơn hàng sử dụng vẫn được giữ nguyên. Không xóa sản phẩm, thay giá/tồn kho cũ hay sửa đơn hàng.

## Nguồn dữ liệu

- Dữ liệu tham khảo sẵn có trong `src/frontend/reference.json`, từ [TTG Shop](https://ttgshop.vn/).
- Bổ sung 48 model và 95 ảnh từ các trang sản phẩm công khai của [GearVN](https://gearvn.com/). Manifest `src/backend/database/samples/researched-products.json` lưu URL sản phẩm, URL ảnh gốc, ngày lấy dữ liệu và thông số thực tế đã đọc được.
- Ảnh lưu local trong `public/assets/catalog/`, chuyển WebP và giới hạn 800 px. Không phụ thuộc ảnh hotlink để hiển thị.
- Chỉ lấy tên model, thương hiệu, giá tham khảo và tối đa 7 trường thông số. Phần tổng quan và gợi ý lựa chọn do dự án biên soạn; không sao chép bài đánh giá, khuyến mãi hay chính sách của cửa hàng khác.

Đây là dữ liệu tham khảo cho website local. Giá lúc thu thập không phải báo giá được cửa hàng xác nhận. Kho riêng `LOCAL-DISPLAY-ONLY` cấp tồn mẫu cho SKU mới. Không suy diễn bảo hành từ nguồn tham khảo.

## Lệnh quản lý

```powershell
# Xem kế hoạch, sau đó mới nhập sản phẩm còn thiếu
npm.cmd run catalog:populate-local
npm.cmd run catalog:populate-local -- --apply

# Xem kế hoạch chuẩn hóa mẫu cũ, sau đó áp dụng
node scripts/enrich-local-catalog.js
node scripts/enrich-local-catalog.js --apply

# Chỉ khi muốn cập nhật bộ tham khảo từ nguồn công khai (cần mạng)
node scripts/research-catalog.js
```

Các lệnh nhập chỉ chấp nhận database development/test trên máy local. Không sửa sản phẩm do người dùng tạo (`source = null`). Bản chụp trước cập nhật và báo cáo nằm trong `.backend-data/catalog-imports/` và không đưa lên Git. Enrichment chỉ nhận diện nội dung mẫu do script tạo, kiểm tra version và ghi audit; các lần chạy lại không ghi đè nội dung đã được chỉnh riêng. Việc thu thập lại manifest không tự thay đổi database.

## Mô tả và thông số

Mô tả hỗ trợ tiêu đề `##`, đoạn văn ngăn bởi dòng trống và gạch đầu dòng `- `. Giao diện hiển thị chữ an toàn, không thực thi HTML. Các mục gồm tổng quan, điểm nổi bật, gợi ý lựa chọn, nguồn tham khảo và lưu ý ngắn. Mục không có dữ liệu sẽ không được sinh ra.

Thông số lưu từng trường trong `SpecificationDefinition` và `SpecificationValue`, hiển thị theo SKU đang chọn. Tab thông số chứa cả mã SKU, danh mục, thương hiệu, bảo hành và các thông số riêng của model; không dồn mọi thông tin vào một ô ghi chú mẫu.
