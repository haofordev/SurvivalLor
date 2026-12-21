# Đại tu hệ thống game (bắt đầu 2026-12-21)

Bản yêu cầu "Major Game System Rework" (19 mục) của người dùng, chia 9 giai đoạn. File này ghi việc đã kiểm kê, thứ đã dọn, và tiến độ. Luật đang chạy vẫn nằm ở `GAME_RULES.md`.

## Người dùng đã chốt

1. Dữ liệu cũ: **reset sạch, giữ tài khoản**. Thế giới cũ được chuyển vào `data/backups/`, không xóa hẳn.
2. Lớp: **đủ khoảng 125 lớp, kỹ năng cộng dồn**. Mỗi nhánh cấp 15 có cơ chế và bộ kỹ năng riêng; lớp từ cấp 30 giữ bộ đó, thêm 1–2 kỹ năng đặc trưng, một nội tại mới, kỹ năng cũ mạnh hơn.
3. NPC: **làm mới cả quan hệ và hẹn hò** (nội dung nhẹ nhàng, chỉ NPC trưởng thành).
4. **Push từng giai đoạn** lên nhánh `ether`; không đưa lên server thật khi chưa hỏi.

## Kiểm kê trước khi làm (commit `e4112b7`)

| Thứ | Số lượng |
|---|---|
| Lớp / tiến hóa / kỹ năng | 17 / 12 / 92 |
| Vật phẩm | 432 |
| Công thức: làm ngay / rèn / nấu nguyên liệu | 23 / 180 / 7 |
| Loại công trình | 34 (5 loại lò rèn riêng) |
| Loại đồ trang bị × bậc | 18 × 10 (chưa có mũ, túi) |
| Quái / vùng | 17 / 6, bản đồ 384 × 384 |
| Vai trò NPC | 12, chưa có quan hệ |

## Giai đoạn

| # | Việc | Trạng thái |
|---|---|---|
| 1 | Kiểm kê, dọn đồ cũ | xong 2026-12-21, cùng giai đoạn 2 |
| 2 | Chế tạo ở công trình | xong 2026-12-21 |
| 3 | Lớp nhân vật | dữ liệu xong (`shared/class/`), chưa nối vào game |
| 4 | Trang bị (mũ, túi, song kiếm, phù phép) | chưa |
| 5 | Thế giới 10 vùng, đảo | chưa |
| 6 | Quái theo vùng | chưa |
| 7 | NPC, quan hệ, hẹn hò | chưa |
| 8 | Chơi nhóm, cân bằng | chưa |
| 9 | Kiểm tra cuối | chưa |

## Đã bỏ

| Thứ cũ | Thay bằng |
|---|---|
| Chế tạo trong bảng C, chế không cần trạm | 9 công trình chế tạo, bấm E |
| 5 loại lò (Lò rèn, cao cấp, phù phép, cổ đại, huyền thoại) | một Lò rèn có cấp 1–10 |
| Trạm y tế | Phòng giả kim |
| Công thức ở lửa trại (lửa trại vẫn nấu theo thời gian) | Bếp nấu, Phòng giả kim, Lò rèn, Bàn chế tạo |
| Chế cuộn kỹ năng ở bảng J | Tế đàn triệu hồi |
| Code đọc save cũ (vũ khí cũ, điểm thiên phú, nhiệm vụ theo số) | không cần: file thế giới bản 5 luôn bắt đầu mới |
