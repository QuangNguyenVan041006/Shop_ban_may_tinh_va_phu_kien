# Banner bộ sưu tập trang chủ

Banner mặc định có năm chủ đề: PC Gaming, Laptop, Phụ kiện, Linh kiện PC và Màn hình. Tự chuyển sau 5 giây; hỗ trợ mũi tên, thẻ chọn bộ sưu tập và vuốt ngang trên điện thoại. Không hiển thị thanh tiến trình, bộ đếm slide hoặc nút tạm dừng.

Tự dừng khi rê chuột, điều hướng bàn phím trong banner, chuyển tab trình duyệt hoặc banner ra khỏi vùng nhìn. Người dùng bật giảm chuyển động trong hệ điều hành sẽ chọn slide thủ công; hiệu ứng nổi cũng tắt.

- Nội dung, ảnh, đường dẫn và thời gian: `src/frontend/config/home-carousel.js`.
- Giao diện: `src/frontend/styles/home-carousel.css`.
- Hành vi: `src/frontend/components/home/Banner.jsx`.
- Các banner ảnh riêng đã cấu hình từ máy chủ được giữ nguyên ảnh và đường dẫn. Bộ sưu tập chỉ thay banner mặc định `development-hero.svg`; ba thẻ quảng bá thay ảnh mặc định `development-catalog.svg`.

## Ảnh minh họa

`public/assets/hero-gaming-scene.webp` là ảnh minh họa bộ máy, không đại diện cấu hình/SKU cụ thể. Tạo bằng công cụ imagegen tích hợp, chuyển sang WebP giữ nền trong suốt (khoảng 151 KB).

Prompt: “Production ecommerce hero artwork, transparent RGBA; isolated premium black tempered-glass gaming PC in three-quarter view with cyan RGB fans and small orange accents, compact black mechanical RGB keyboard in the lower front left and black gaming mouse in the lower front right; realistic studio lighting, complete objects and transparent margins. No text, logos, prices, UI, room, background, floor or plinth. Not a specific branded SKU.”

Ảnh laptop và phụ kiện dùng lại tài nguyên sản phẩm hiện có, cấu hình tập trung cùng nội dung banner. Không hiển thị giá hay ưu đãi chưa cấu hình.
