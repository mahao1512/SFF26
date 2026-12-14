#### File 3: `UI_DESIGN_GUIDE.md` (Giao diện, Màu sắc & 3 Mini-games)
```markdown
# HƯỚNG DẪN THIẾT KẾ GIAO DIỆN & TRẢI NGHIỆM (UI/UX)

## 1. Hệ thống màu sắc & Đồ họa
- **Tông màu chủ đạo:**
  - Nền chính: `#FFF9DB` (Vàng kem ấm dịu mắt).
  - Màu nhấn chính: `#FFD43B` (Vàng nắng tươi vui) và `#FCC419` (Vàng đậm viền thẻ).
  - Nút hành động chính (Host): `#FF922B` (Cam năng động, chữ trắng đậm).
  - Nút Tim (Vote Right): `#FF6B6B` (Hồng đỏ ấm) hoặc `#51CF66` (Xanh lá tươi), icon trái tim trắng.
  - Nút X (Vote Left): `#FA5252` (Đỏ tươi), icon chữ X trắng.
  - Màu chữ: `#2B2118` (Nâu đen đậm, độ tương phản cao trên nền vàng).
- **Typography:** Google Font `Quicksand` hoặc `Nunito` (bo tròn, thân thiện với học sinh, hỗ trợ dấu tiếng Việt chuẩn).
- **Hình ảnh trang trí:** Tạo các file SVG inline dễ thương (chú ong vàng cầm bút chì, cúp vàng, huy chương Vàng/Bạc/Đồng có khuôn mặt cười, đám mây và ngôi sao).

## 2. Tối ưu giao diện Điện thoại (Mobile Student View)
- **Chống cuộn trang (Lock Viewport):** Áp dụng `height: 100dvh; overflow: hidden; touch-action: none; user-select: none;` để học sinh vuốt thẻ Tinder hoặc vẽ sát mép màn hình không bị kích hoạt thao tác Back/Refresh của trình duyệt điện thoại.
- **Hiển thị câu hỏi trên trang vẽ:** Khung câu hỏi nền vàng nhạt viền nét đứt nằm ngay trên tờ giấy trắng, chữ rõ nét, có nút thu nhỏ thành biểu tượng `[? Xem đề bài]` để nhường toàn bộ diện tích cho việc vẽ khi cần.

## 3. Bộ 3 Mini-games giải trí lúc chờ (Chạy 100% ở Client)
Tạo component `<WaitingMiniGames />` có 3 tab chuyển đổi nhanh, thiết kế đồng bộ tông vàng dễ thương:
1. **Đập Chuột Chũi (Whack-a-Mole):** Lưới 3x3 hố đất, chú chuột chũi đội mũ vàng trồi lên ngẫu nhiên trong 30 giây, chạm vào để đập và tính điểm kỷ lục cá nhân.
2. **Ghép Tranh Trượt (Sliding Puzzle 3x3):** Xáo trộn 8 mảnh ghép của một bức tranh hoạt hình (tự vẽ bằng Canvas/SVG chú ong hoặc chú mèo) + 1 ô trống để học sinh trượt ghép lại hoàn chỉnh.
3. **Tìm Điểm Khác Nhau (Spot the Difference):** Hiển thị 2 bức tranh hoạt hình vẽ bằng Canvas đặt trên-dưới (phù hợp màn hình dọc điện thoại) có 5 điểm khác biệt (khác màu, thiếu chi tiết), chạm vào điểm khác để khoanh tròn xanh.