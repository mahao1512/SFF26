# ĐẶC TẢ DỰ ÁN: ỨNG DỤNG VẼ & BÌNH CHỌN LỚP HỌC (CHẠY CỤC BỘ / MẠNG LAN)

## 1. Kiến trúc công nghệ (Tech Stack)
- **Backend:** Node.js + Express + `socket.io` (Quản lý trạng thái phòng theo thời gian thực trong bộ nhớ RAM - In-Memory Store, tự động giải phóng sau khi đóng phòng).
- **Tự động nhận diện IP LAN:** Sử dụng thư viện `os` (built-in Node.js) để tự động lấy địa chỉ IPv4 mạng Wi-Fi nội bộ của máy Host (ví dụ: `http://192.168.1.15:3000`) nhằm sinh mã QR chính xác để điện thoại học sinh truy cập được ngay.
- **Frontend:** HTML5, Tailwind CSS (qua CDN hoặc build), Vanilla JS / React.
- **Thư viện Canvas:** Fabric.js (hỗ trợ cảm ứng đa điểm, vẽ mượt, chèn hình khối, chèn chữ tiếng Việt).
- **Tạo QR:** `qrcode` (Node.js hoặc client-side).

## 2. Xử lý tải cho 30–50 học sinh (Performance Optimization)
- **Nén ảnh trước khi gửi (Client-side Compression):** Khi học sinh nộp bài, Canvas tự động xuất ra định dạng `image/jpeg` hoặc `image/webp` với chất lượng `0.65` và kích thước chuẩn hóa (chiều rộng tối đa `600px`) trên nền trắng. Dung lượng mỗi bài chỉ ~35KB–50KB, đảm bảo 50 học sinh nộp bài cùng lúc qua Wi-Fi không bị nghẽn băng thông.
- **Chống mất kết nối (Reconnection Handling):** Lưu `studentId` và `roomCode` vào `sessionStorage` của điện thoại. Nếu học sinh lỡ tắt màn hình hoặc F5 trang, hệ thống tự động kết nối lại đúng trạng thái hiện tại của phòng.

## 3. Luồng hoạt động chi tiết (State Machine)
1. **`LOBBY` (Tạo phòng & Chờ vào lớp):**
   - **Host:** Nhập **Câu hỏi / Đề bài** (bắt buộc) và chọn **Thời gian làm bài** (VD: 60s, 90s, 120s, 180s). Bấm "Tạo phòng" -> Hệ thống sinh mã phòng 4-6 số và Mã QR trỏ thẳng tới `http://<IP_LAN_CUA_HOST>:3000/join?pin=<PIN>`. Hiển thị danh sách học sinh tham gia (tối đa 50-60 người).
   - **Student:** Quét QR -> Nhập Tên + chọn Avatar nhân vật dễ thương -> Vào màn hình chờ và tự động mở **Khu vực Mini-games** giải trí.

2. **`DRAWING` (Làm bài trên giấy trắng):**
   - **Host