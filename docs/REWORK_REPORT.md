# Báo cáo tổng kết đại tu (2026-12-21 → 2026-12-25)

Từ commit `e4112b7`. Kế hoạch và thứ đã bỏ: `REWORK_PLAN.md`. Luật đang chạy: `GAME_RULES.md`.

## Thay đổi chính

| Phần | Trước | Giờ |
|---|---|---|
| Lớp / kỹ năng | 17 / 92 | 132 / 385, thêm 45 danh hiệu, 60 loại quân triệu hồi |
| Quái (kể cả boss) | 17 | 123 |
| Thế giới | 384 × 384, 6 kiểu đất | 7 tầng, 22 vùng, cấp 1–100, 12 thủ phủ |
| Vật phẩm | 432 | 849 |
| Chế tạo | bảng C, 5 loại lò | 9 công trình nâng cấp được |
| Loại công trình | 34 | 51 (gồm nội thất) |
| NPC | 12 nghề, không có quan hệ | khoảng 600 người, 12 tộc, quan hệ và hẹn hò |
| Nhà | một ô Lõi nhà | nhà có bên trong, 8 cấp |
| Chiến đấu | tự nhắm con gần nhất | đánh theo hướng, lộn né, đỡ, phản đòn; tách khỏi thu thập |
| Chơi nhóm | thị trấn | thêm tổ đội, nhiệm vụ nhóm, chia sẻ từng công trình |
| Mạng, 25 người | khoảng 114 KB/giây mỗi người | khoảng 47 KB/giây |

- **Cây lớp:** 5 lớp cấp 5 → 31 nhánh cấp 15 (thêm 3 nhánh hiếm) → cấp 30 → 50 → 75 → 100. Danh sách đầy đủ: `CLASSES.md`.
- **Vùng và quái:** GAME_RULES mục 7, 18a và các mục về tầng.
- **Công trình và công thức:** GAME_RULES mục 5, 13, 15, 29. Có 9 công trình: Bàn chế tạo, Xưởng mộc, Lò rèn, Xưởng may, Phòng giả kim, Bếp nấu, Bàn phù phép, Bàn kim hoàn, Tế đàn triệu hồi.

## Dữ liệu và chuyển đổi

| File thế giới cũ | Khi mở bằng bản mới |
|---|---|
| bản 6 trở xuống | cất vào `data/backups/`, tạo thế giới mới, giữ tài khoản |
| bản 7 | chuyển sang bản 8, chép file cũ thành `data/backups/pre-v8-*.json` trước lần lưu đầu |
| hỏng | giữ bản sao, dùng bản sao lưu mới nhất |
| mới hơn server, hoặc chuyển đổi bị lỗi | server không khởi động, file giữ nguyên |

- Bản 7 → 8 giữ: cấp, lớp, kỹ năng, thiên phú, đồ, bản thiết kế, cốt truyện, nhà và nội thất, thị trấn, chợ. Công trình ngoài trời trả lại đủ nguyên liệu.
- Bản 7 → 8 mất: bản đồ đã khám phá, cột dịch chuyển, nhiệm vụ phụ đang làm, thưởng ổ chưa nhận, quan hệ với NPC.
- Tài khoản, mật khẩu, biệt danh, cài đặt không bị đụng tới.
- Code đọc save trước bản 5 và hệ chế tạo cũ đã xóa. Không còn file mã nguồn nào không dùng tới.

## Kiểm tra (2026-12-25)

- Typecheck server và client: sạch. 42 bộ `test-*`: qua hết. check-emoji: qua.
- Smoke 15 phần (chơi thật qua mạng, có khởi động lại server): mọi phần đều qua, nhưng không phải trong một lượt duy nhất. Lượt đầu hỏng 2 bước vì bot tự nhốt mình giữa cây và tường, hoặc bị sói giết; bước đầu đã sửa trong bài thử.
- Thử tải 25 người, 60 giây: mọi người thấy cùng quái và công trình, 0 lần kéo lùi sai.
- Chrome headless: xem mục Trạng thái trong `CLAUDE.md` và `STREAMING.md`.

## File đã sửa

531 file, thêm khoảng 121.000 dòng, bỏ 15.000 dòng ở mốc giai đoạn 11 (`git diff --stat e4112b7..42ac415`). Nơi chính: `shared/` (luật và số liệu), `shared/class/`, `server/src/`, `server/scripts/`, `client/src/game/`, `client/src/ui/`.

## Còn hạn chế

- Chưa thử trên điện thoại thật, chưa có nhiều người thật chơi cùng. Độ khó và cân bằng đến từ mô phỏng và bot.
- Vài lớp còn lệch: ở cấp 60, Quỷ vương, Mắt tử thần, Thợ săn thú mạnh hơn mức chung 36–57%.
- Chưa đánh hết một trận boss lớn trong trình duyệt.
- Chưa có ảnh cho 119 nhân vật mới (`PORTRAITS.md`) và cho nhà cửa (`ART.md`); đang dùng hình vẽ bằng code.
- Đoàn buôn và giao tranh đang diễn ra mất khi khởi động lại server.
- Hầu hết con số do Claude chọn, người dùng chưa duyệt.
- `test-gods` thỉnh thoảng hỏng một bước (có từ trước giai đoạn 11), chưa tìm ra nguyên nhân.
