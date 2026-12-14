# 🐝 Ong Vàng Vẽ & Bình Chọn (Classroom Draw & Vote)

Ứng dụng web tương tác vẽ và bình chọn ẩn danh trong lớp học, chạy cục bộ qua **Localhost / mạng Wi-Fi nội bộ (LAN)** cho 30–50 học sinh cùng lúc.

## 1. Cài đặt & Khởi chạy nhanh

Yêu cầu: Đã cài đặt [Node.js](https://nodejs.org/) (v18 trở lên).

```bash
npm install
npm start
```

*(Trên Windows PowerShell, nếu gặp lỗi chặn `npm.ps1`, hãy chạy trực tiếp **`node server.js`** hoặc **`npm.cmd start`**, hoặc nhấp đúp vào file **`start.bat`** để tự động mở trình duyệt).*

Sau khi chạy `npm start`, màn hình terminal sẽ hiển thị:
- **Máy giáo viên (Host):** Mở trình duyệt tại `http://localhost:3000`
- **Học sinh (Student):** Dùng điện thoại kết nối **cùng mạng Wi-Fi** với máy tính Host, quét **Mã QR** hiển thị trên màn hình giáo viên (hoặc truy cập `http://<IP_LAN>:3000/join`).

*(Có thể đổi cổng mặc định `3000` bằng biến môi trường: `PORT=8080 npm start`)*

---

## 2. Hướng dẫn mở cổng tường lửa (Firewall) để điện thoại kết nối qua Wi-Fi

Nếu điện thoại học sinh quét QR nhưng không tải được trang (bị timeout), nguyên nhân thường là tường lửa trên máy tính Host đang chặn cổng `3000` hoặc mạng Wi-Fi đang đặt ở chế độ **Public**.

### Cách 1: Chuyển mạng Wi-Fi sang Private (Khuyên dùng trên Windows 10/11)
1. Mở **Settings** → **Network & internet** → **Wi-Fi** → chọn tên mạng Wi-Fi đang kết nối.
2. Tại mục **Network profile type**, chọn **Private network**.

### Cách 2: Mở cổng `3000` trong Windows Defender Firewall
Mở **PowerShell với quyền Administrator** và chạy lệnh sau:

```powershell
New-NetFirewallRule -DisplayName "Classroom Draw Vote Port 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

Khi không sử dụng nữa, bạn có thể xóa rule bằng lệnh:
```powershell
Remove-NetFirewallRule -DisplayName "Classroom Draw Vote Port 3000"
```

### Cách 3: Kiểm tra đúng Card mạng LAN
- Nếu máy tính đang gắn nhiều card mạng (LAN, Wi-Fi, WSL, VPN...), ở góc dưới khung QR trên màn hình Host có menu **Card mạng LAN đang dùng** để bạn chọn đúng địa chỉ `192.168.x.x` của mạng Wi-Fi lớp học.

---

## 3. Deploy Online lên Internet (Render / Railway / Koyeb / VPS)

Ứng dụng tự động nhận diện tên miền public (`mode: online`) để tạo mã QR trỏ thẳng tới đường dẫn web online (`https://ten-app.onrender.com/join?pin=...`), nên học sinh ở bất kỳ đâu (4G/Wi-Fi khác mạng) cũng quét QR vào được ngay.

Ví dụ với **Render.com** (hỗ trợ Node.js + WebSocket miễn phí):
1. Đẩy thư mục dự án lên GitHub.
2. Vào [Render](https://render.com/) → **New +** → **Web Service** → chọn repo.
3. Cấu hình:
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Bấm **Create Web Service** là dùng được ngay!

---

## 4. Tính năng chính
- **Host (Giáo viên):** Nhập câu hỏi/đề bài & thời gian, tạo PIN + QR tự động theo IP LAN, theo dõi sĩ số & tiến độ nộp bài realtime, triển lãm lưới 30–50 bài vẽ, kích hoạt bình chọn, Bục vinh danh Top 5 kèm huy chương & pháo giấy.
- **Student (Học sinh):** Chọn 1 trong 8 avatar dễ thương, khóa cuộn màn hình (`100dvh`, `touch-action: none`), vẽ mượt bằng Fabric.js (bút nhiều cỡ, 10 màu, tẩy, hình khối, gõ chữ tiếng Việt, Undo, xóa hết), tự nén ảnh JPEG (`0.65`, max-width `600px`), quẹt thẻ Tinder bình chọn ẩn danh (tuyệt đối không hiện bài của chính mình và ẩn tên tác giả), tự mở 3 Mini-games giải trí khi chờ đợi (Đập chuột, Ghép tranh 3x3, Tìm điểm khác nhau), tự động `reconnect` khi tắt màn hình hoặc tải lại trang.
