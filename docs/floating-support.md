# Nút hỗ trợ nổi

Hiển thị trên các trang khách hàng; không hiển thị trong `/admin/*`, `/staff/login` hoặc khi đang mở hộp thoại tài khoản. Messenger ở trên, Zalo ở dưới.

Liên hệ mặc định do chủ website cung cấp được đặt tại `src/frontend/config/support-links.js`: Messenger `https://m.me/nguyen.quang04th10` và Zalo `https://zalo.me/0386418013`.

Có thể ghi đè hai đường dẫn công khai trong `.env.local` ở thư mục gốc:

```dotenv
VITE_SUPPORT_MESSENGER_URL=
VITE_SUPPORT_ZALO_URL=
```

Điền đường dẫn HTTPS của tài khoản cửa hàng rồi khởi động lại Vite. Khi build để triển khai, cần build lại sau khi đổi biến môi trường. Cấu hình và kiểm tra đường dẫn tập trung tại `src/frontend/config/support-links.js`.

- Messenger: chấp nhận link có đường dẫn thuộc `m.me`, `messenger.com`, `www.messenger.com`.
- Zalo: chấp nhận link có đường dẫn thuộc `zalo.me`, `www.zalo.me`, `oa.zalo.me`, `chat.zalo.me`.
- Biến môi trường bỏ trống rõ ràng, URL không hợp lệ hoặc tên miền không đúng sẽ hiển thị “Chưa cấu hình”. Khi không có biến môi trường, dùng liên hệ mặc định ở trên.
- Link hợp lệ mở tab mới với `noopener noreferrer`.
- Desktop hiển thị hai nút và tên khi hover/focus. Điện thoại thu gọn thành nút “Hỗ trợ”; bấm mở hai kênh, bấm đóng, bấm ra ngoài hoặc Escape để thu gọn. Tạm ẩn khi nhập liệu; chừa khoảng trống ở cuối trang và hỗ trợ safe area.
