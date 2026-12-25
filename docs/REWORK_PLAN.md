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
| 3 | Lớp nhân vật | xong 2026-12-21 |
| 4 | Trang bị (mũ, túi, song kiếm, phù phép) | xong 2026-12-22 (phù phép: rèn lại dòng phụ ở Bàn phù phép, đã có từ giai đoạn 2) |
| 5 | Thế giới 10 vùng, đảo | xong 2026-12-22 |
| 6 | Quái theo vùng | xong 2026-12-22 |
| 7 | NPC, quan hệ, hẹn hò | xong 2026-12-22 |
| 7b | Môi trường, nhà có vỏ và bên trong, nhà người chơi nâng cấp, NPC sống trong nhà (yêu cầu 2026-12-23) | xong 2026-12-23 |
| 8 | Chơi nhóm (tổ đội, nhiệm vụ nhóm, chia sẻ từng công trình, góp nguyên liệu), cân bằng | xong 2026-12-23 |
| 8b | Chiến đấu hành động, tách khỏi thu thập (yêu cầu 2026-12-23, nguyên văn `docs/COMBAT_SPEC.md`) | xong 2026-12-23 |
| 9 | Kiểm tra cuối | xong 2026-12-25 (`docs/REWORK_REPORT.md`) |
| 10a | Chủng tộc và tầng: 7 tầng, 12 vùng tầng, 12 phe, thành phố, dưới nước, chuyển save bản 7 (yêu cầu 2026-12-23) | xong 2026-12-25 |
| 10b | Thần giới, thần bảo hộ, bảng danh tiếng, bản đồ phân cấp, hình quái tầng, vẽ lại mặt đất từng vương quốc | xong 2026-12-25 |
| 10c | Cốt truyện giữa các tộc, xung đột phe, boss vùng, nhánh truyện quan hệ | xong 2026-12-25 |
| 11 | Tối ưu: chỉ vẽ phần nhìn thấy, tải thế giới theo mảnh, chỉ mục không gian, bật tắt quái và NPC theo khoảng cách, chỉ gửi phần liên quan, bảng đo hiệu năng (yêu cầu 2026-12-23, làm sau các mục trên; nguyên văn `docs/OPTIMIZATION_SPEC.md`) | xong 2026-12-25 (`docs/STREAMING.md`) |

## Đã bỏ

| Thứ cũ | Thay bằng |
|---|---|
| Chế tạo trong bảng C, chế không cần trạm | 9 công trình chế tạo, bấm E |
| 5 loại lò (Lò rèn, cao cấp, phù phép, cổ đại, huyền thoại) | một Lò rèn có cấp 1–10 |
| Trạm y tế | Phòng giả kim |
| Công thức ở lửa trại (lửa trại vẫn nấu theo thời gian) | Bếp nấu, Phòng giả kim, Lò rèn, Bàn chế tạo |
| Chế cuộn kỹ năng ở bảng J | Tế đàn triệu hồi |
| 17 lớp, tiến hóa ở cấp 20 / 40 / 80, cuộn tiến hóa riêng từng lớp | 132 lớp dữ liệu ở `shared/class/`, tiến hóa ở 15 / 30 / 50 / 75 / 100, cuộn II / III / IV |
| Kỹ năng viết riêng theo id trên server | một bộ xử lý đọc dữ liệu (`server/src/cast.ts`) |
| Hiệu ứng 'Thú rơi thêm thịt, da' của Thợ săn | bỏ, chưa có chỗ trong dữ liệu lớp |
| Code đọc save cũ (vũ khí cũ, điểm thiên phú, nhiệm vụ theo số) | không cần: file thế giới bản 5 luôn bắt đầu mới |
