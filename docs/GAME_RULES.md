# Luật chơi Wood Survival Online

Toàn bộ luật chơi hiện hành, để người và Claude hiểu game mà không cần đọc code. Mọi con số do Claude chọn, người dùng chưa duyệt từng số.

- Nguồn sự thật luôn là code:
  - `shared/*.ts` (đặc biệt `constants.ts`, `data.ts`, `progression.ts`, `build.ts`, `buildRules.ts`, `claims.ts`, `survival.ts`, `freshness.ts`, `electric.ts`, `traders.ts`, `shop.ts`, `atlas.ts`, `events.ts`, `movement.ts`, `lifecycle.ts`, `combat.ts`, `power.ts`, `classes.ts`, `skills.ts`, `status.ts`, `rarity.ts`, `gear.ts`, `dungeon.ts`, `tiers.ts`, `scrolls.ts`, `trade.ts`);
  - các hằng số trong `server/src/*.ts`.
- Đổi luật hay số liệu trong code thì sửa file này cùng lúc. File này chỉ ghi luật đang chạy; lịch sử thay đổi ở `CHANGELOG.md` và `CLAUDE.md`.

## 1. Vòng chơi

1. Tạo tài khoản, chọn ngoại hình, quay **vòng quay thiên phú** một lần.
2. Nhân vật xuất hiện cạnh **Lõi nhà** của mình (do server đặt), với Rìu đá, Cuốc đá, 2 bình rỗng, 2 nước sạch, 4 quả mọng.
3. Ban ngày: thu thập, chế tạo, **tự xây** tường, cửa, công trình; đi khám phá bản đồ lớn, dọn ổ quái, buôn bán với thương nhân và người chơi.
4. Ban đêm (3 phút): **N xác sống đến phá nhà** vào đêm thứ N. Ra ngoài đất riêng ban đêm thì bị **xác sống săn**.
5. Mỗi ngày quái mạnh hơn. Ngày chia hết cho 3 là **Đêm trăng máu**.
6. **Chết là hết** (permadeath, mặc định bật): mất nhân vật, làm lại từ đầu, giữ tài khoản.
7. Chuỗi nhiệm vụ cốt truyện dẫn đường từ ngày 1 tới khi hạ boss Hộ vệ cổ đại.

Không PvP.

## 2. Tài khoản, thế giới, thời gian

### Đăng ký

- Chế độ đăng ký (`config.json` `registration`, admin đổi trong ⚙ Admin):

| Chế độ | Nghĩa |
|---|---|
| open | Ai cũng tự tạo được (mặc định) |
| invite | Cần mã mời của admin |
| approval | Tạo xong phải chờ admin duyệt |
| closed | Chỉ admin tạo |

- Tên đăng nhập 3–16 ký tự `a-z A-Z 0-9 _`, mật khẩu ít nhất 4 ký tự, biệt danh không bắt buộc. Mỗi IP tạo tối đa 5 tài khoản mỗi giờ.
- Mã mời: 8 ký tự (không có chữ dễ nhầm), không phân biệt hoa thường, tối đa 100 lượt, hạn tối đa 365 ngày, giữ tối đa 200 mã.
- Biệt danh tối đa 20 ký tự, hiện trên đầu và trong chat. Tự đổi bằng `/nick <tên>` (5 giây một lần); `/nick` trống để xóa.
- Đăng nhập nơi khác thì phiên cũ bị thay (mã 4003). Admin kick được (mã 4002).

### Thế giới

- Server khởi động là thế giới **mở**. Admin tạm đóng được (mọi người ngồi phòng chờ, vẫn chat); khởi động lại server thì mở lại.
- **Đồng hồ thế giới chỉ chạy khi có người trong thế giới** (ngoài trời, hầm ngục hay ổ quái). Không ai chơi thì mọi thứ dừng: ngày đêm, đói khát, đồ hỏng, công trình, hồi chiêu, mọc lại. Không bù lại sau.
- Lưu tự động mỗi 60 giây, sao lưu mỗi 10 phút (giữ 10 bản).

### Ngày và đêm

| | Thời gian thật | Trong game |
|---|---|---|
| Ngày | 13 phút | 06:00 → 20:00 |
| Đêm | 3 phút | 20:00 → 06:00 |

- Chỉnh trong `data/config.json` (`daySeconds`, `nightSeconds`, `bloodMoonEvery` 3).
- Trời tối dần 18:30 → 20:00, sáng dần 05:00 → 06:00. HUD đếm ngược tới lúc tối / sáng.
- Thông báo lớn lúc 18:30 ("🌙 Đêm thứ N", hoặc "🩸 ĐÊM TRĂNG MÁU") và lúc bình minh ("☀️ NGÀY N").

## 3. Nhân vật

| Chỉ số | Giá trị |
|---|---|
| Máu | 40 + 10 × cấp (cấp 1: 50, cấp 30: 340), rồi + thiên phú và nhân theo VIT |
| Thể lực | 40 + 5 × cấp (cấp 1: 45, cấp 30: 190), rồi + thiên phú và nhân theo END |
| Đói | luôn 100. Cạn trong 12 phút |
| Khát | luôn 100. Cạn trong 16 phút (mục 13) |
| Mệt mỏi | 100 = khỏe. Thức thì cạn trong 40 phút (mục 15) |
| Tốc độ | 3,5 ô/giây |
| Túi đồ | 24 ô, 6 ô đầu là thanh công cụ (phím 1–6); 5 ô trang bị |

- Đồ ăn, đồ uống, thuốc hồi theo **phần trăm** mức tối đa, nên cấp nào cũng đáng như nhau.
- Hồi máu 0,5% máu tối đa mỗi giây khi đói trên một nửa và 5 giây không bị đánh.
- Đói hoặc khát = 0: mất 1% máu tối đa mỗi giây.
- Thể lực: mỗi đòn đánh hoặc thu thập tốn 1. Tự hồi từ cạn tới đầy trong 60 giây, bắt đầu 1 giây sau lần dùng cuối. Ăn, uống hồi ngay.
- Sau mỗi đòn, phát bắn hoặc lần thu thập: chậm còn 50% trong 0,45 giây.
- **Chạy nhanh** (giữ Shift; cảm ứng: nút 🏃): nhanh ×1,35, tốn 7% thể lực tối đa mỗi giây (khoảng 14 giây). Cần ít nhất 5% thể lực để bắt đầu. Không hồi thể lực khi đang chạy.
- Cấp tối đa 30. XP cần để lên cấp kế: 40 + 25 × cấp hiện tại. Lên cấp: +3 tinh hoa thiên phú, +2 điểm chỉ số.

| Nguồn XP | XP |
|---|---|
| Mỗi đơn vị tài nguyên thu được | 1 |
| Chế tạo | 4 |
| Đặt một công trình | 2 |
| Sống tới bình minh | 20 + 10 × số ngày của đêm vừa qua |
| Lõi nhà bị trăng máu tấn công mà vẫn sống | 120 (+ 20 xu) |
| Nâng cấp đồ lên cấp L | 10 × L |
| Quái, boss, rương, ghi chép, ổ quái, sự kiện, nhiệm vụ | theo từng mục |

### Chết

- **Permadeath bật** (`config.json` `permadeath`, mặc định bật; biến môi trường `PERMADEATH=0/1` ghi đè):
  - Mất hết của nhân vật: cấp, đồ, trang bị, lớp, kỹ năng, thiên phú, tinh hoa, bản thiết kế, nhiệm vụ, ghi chép, bản đồ đã khám phá, phần thưởng ổ, cốt truyện.
  - Mọi công trình và Lõi nhà của người đó bị xóa, rời thị trấn, đơn ở Chợ mất.
  - Giữ: tài khoản, mật khẩu, biệt danh, quyền admin.
  - Màn hình chết: bị gì giết, sống được bao nhiêu ngày, cấp, số quái đã hạ, số đời và đời tốt nhất của tài khoản. Chat báo "💀 X đã chết ở ngày N (cấp L)".
  - "Bắt đầu lại": nhân vật mới hoàn toàn, chỗ nhà mới, chọn ngoại hình và quay vòng quay lại.
- **Permadeath tắt:** không mất đồ, hồi sinh ở giường gần nhất hoặc Lõi nhà, máu và thể lực đầy.

## 4. Thu thập và tài nguyên

| Nguồn | Cần | Cho |
|---|---|---|
| Cây | rìu | gỗ |
| Đá | cuốc | đá, 40% thêm sỏi |
| Mạch sắt, mạch đồng (đá núi) | cuốc | quặng sắt, quặng đồng |
| Bụi cây | gì cũng được | quả mọng, sợi, đôi khi hạt giống |
| Thảo dược, nấm, đống cát, mỏ sét | gì cũng được | thảo dược, nấm, cát, đất sét |

- Mỗi đòn trừ "sức thu thập" máu của nguồn và cho bấy nhiêu tài nguyên. Tay không, vũ khí hay sai dụng cụ thì không chặt cây, đập đá được (không tốn thể lực).
- Sức thu thập: Rìu đá 3, Cuốc đá 3 (mạch quặng 1), Rìu sắt 5, Cuốc sắt 5 (mạch quặng 2); hái bằng gì cũng 1. Nâng cấp dụng cụ +1 mỗi cấp. Thiên phú cộng thêm.
- Rìu đá và Cuốc đá được phát miễn phí một lần (món đã có thì không phát).
- **Tài nguyên mọc lại:** server giữ số nguồn quanh mức ban đầu, thiếu thì mọc thêm ở chỗ ngẫu nhiên hợp địa hình, cách người chơi ít nhất 12 ô, ngoài đất riêng. Mỗi cái thiếu: bụi 15 phút, thảo dược, nấm, cát 20 phút, cây, sét 30 phút, đá 60 phút.
- Nguồn khác: vải (3 sợi), than (đốt gỗ ở lửa trại), da thú và xương (sói, nai), dây đồng (lửa trại: 1 quặng đồng + 1 than → 2 dây), sắt vụn ⚙️, linh kiện điện tử 📟, can xăng ⛽ (rương thành phố, công nghiệp, cảnh sát; ổ nhà máy).

## 5. Vật phẩm và chế tạo

- Mọi vật phẩm cộng dồn tối đa **9999 mỗi ô**. Dụng cụ, vũ khí, trang bị không cộng dồn.
- **Bỏ đồ:** trong túi (I) chọn ô, nhập số lượng, bấm 🗑 Bỏ hai lần. Đồ mất hẳn.
- Chế tạo xong ngay, +4 XP. Công thức có ghi trạm thì phải đứng trong 3 ô của trạm thật (bàn chế tạo, lửa trại, trạm y tế).
- **Dụng cụ, vũ khí, trang bị chỉ chế được khi chưa có** (trong túi, kho Lõi nhà hoặc đang mặc). Muốn mạnh hơn thì nâng cấp. Đồ có từ rương, giao dịch, admin không bị giới hạn. Đồ tiêu hao chế bao nhiêu cũng được.

### Vũ khí và dụng cụ

| Món | Sát thương / hồi đòn | Khác | Công thức |
|---|---|---|---|
| Tay không | 5 / 0,5 giây | chí mạng 5% | |
| 🪓 Rìu đá | 8 / 0,6 | chặt cây 3 | 6 gỗ, 4 đá |
| ⛏️ Cuốc đá | 7 / 0,6 | đập đá 3 | 6 gỗ, 6 đá |
| 🪓 Rìu sắt | 11 / 0,55 | chặt cây 5 | 10 gỗ, 12 quặng sắt, 4 quặng đồng, bàn chế tạo |
| ⛏️ Cuốc sắt | 10 / 0,55 | đập đá 5, quặng 2 | 10 gỗ, 14 quặng sắt, 4 quặng đồng, bàn chế tạo |
| 🔱 Giáo | 14 / 0,85 | với 2,4 ô, đẩy lùi 0,7 ô (không đẩy boss) | 8 gỗ, 4 sợi, 2 đá |
| 🗡️ Kiếm đá | 16 / 0,55 | chí mạng 8% | 5 gỗ, 12 đá, 4 sợi, bàn chế tạo |
| ⚔️ Kiếm hộ vệ | 30 / 0,6 | với 1,8 ô, chí mạng 12%, mỗi đòn 2 thể lực | 2 di vật, 20 đá, 10 gỗ, bàn chế tạo |
| 🏹 Cung gỗ | 6 / 0,8 | bắn 8 ô, mỗi phát 1 mũi tên bay 14 ô/giây, chí mạng 10% | 10 gỗ, 8 sợi |
| 🔮 Gậy gỗ | 7 phép / 0,9 | bắn cầu phép 7 ô, không cần đạn | 12 gỗ, 6 sợi, 4 quả mọng |
| 🎣 Cần câu | 3 / 0,8 | câu cá | 6 gỗ, 8 sợi, bản thiết kế |
| ⛺ Lều | | ngủ ngoài trời | 10 gỗ, 8 vải, 2 da thú, bản thiết kế |
| 🛶 Thuyền gỗ | | đi trên nước sâu | 60 gỗ, 20 sợi, 10 quặng sắt, 6 sắt vụn, bản thiết kế |

Đồ tiêu hao: Mũi tên ×10 (3 gỗ, 2 đá, 2 sợi), Băng gạc (6 sợi), Vải (3 sợi), Bình rỗng (2 đất sét, lửa trại), 🧴 Thuốc giải (1 túi độc, 3 quả mọng), 💠 Đá rèn (1 lõi người đá, 1 tinh chất bóng tối, 2 bột xương, 20 xu, bàn chế tạo).

### Nâng cấp đồ

- Dụng cụ, vũ khí, trang bị nâng từ **+1 tới +5** ở bảng Chế tạo (C), thẻ "⚒ Nâng cấp". Cần đứng gần bàn chế tạo, hoặc gần thợ rèn NPC.
- Mỗi cấp: +20% sát thương gốc (trang bị: +20% công và thủ gốc); dụng cụ +1 sức thu thập.
- Giá lên cấp L: 10·L gỗ, 10·L đá, 10·L xu; từ +4 thêm L − 3 di vật; trang bị bộ Tinh thạch thêm 1 × ⌈L/2⌉ di vật, bộ Cổ vương 2 × ⌈L/2⌉. Thiên phú Thợ rèn giảm giá.
- Cấp nâng đi theo món đồ (đổi ô, cất kho, giao dịch đều giữ). Chợ không nhận đồ đã nâng cấp.

## 6. Chiến đấu

- Tầm đánh cận chiến 1,6 ô (từ tâm người tới mép mục tiêu). Quái với khoảng 1,05 ô; boss với xa hơn.
- **Ưu tiên đánh quái:** chuột trái hoặc Space mà có quái trong tầm thì luôn đánh quái trước. Cận chiến chọn con gần mình nhất, cung chọn con gần con trỏ nhất.
- **Công thức sát thương** (`shared/combat.ts`, mỗi hệ số nhân đúng một lần): vũ khí × độ hiếm × cấp nâng × thiên phú Sức mạnh × lớp và chỉ số theo loại (cận chiến / tầm xa / phép) × Công trang bị × kỹ năng × hiệu ứng × giáp quái × chí mạng, làm tròn, tối thiểu 1.
- **Chí mạng:** theo vũ khí (5–12%) + AGI + kỹ năng + thiên phú, tối đa 60%; chí mạng ×1,75.
- **Giáp quái:** sát thương × 100 / (100 + giáp − xuyên giáp).
- **Sát thương nhận vào:** đòn quái × Da dày × nội tại lớp × 100 / (100 + thủ) × hiệu ứng bảo vệ. Một đòn quái lấy tối đa **60%** máu tối đa (boss 85%). Mọi hiệu ứng giảm sát thương cộng lại vẫn để lọt ít nhất 30%.
- **Quái gồng đòn** 0,3 giây (tia đỏ) trước khi đánh; người đã ra xa hơn tầm + 0,35 ô thì trượt. Quái đẩy nhau, không chồng lên nhau.
- Mọi đòn kỹ năng lớn của quái và boss báo trước bằng **vòng đỏ**: ra khỏi vòng là né được.

## 7. Quái vật

### Danh sách (chỉ số gốc ngày 1)

| Quái | Máu | Tốc độ | Sát thương | Kiểu | Ở đâu |
|---|---|---|---|---|---|
| Xác sống | 45 | 2,0 | 10 | cận chiến, cháy nắng | đêm, phá nhà, săn đêm |
| Sói hoang | 32 | 3,2 | 8 | cận chiến | theo vùng, ngày và đêm |
| Xác sống khổng lồ | 180 | 1,6 | 22 | cận chiến, phá công trình ×2 | trăng máu, núi đá |
| 💀 Bộ xương | 40 | 2,4 | 8, giáp 5 | bắn cung giữ khoảng 4 ô | hầm ngục, quân gọi |
| 🦇 Dơi hang | 18 | 3,8 | 4 | bay lượn né tránh | hầm ngục |
| Sói hóa ác | 70 | 3,4 | 11 | 35% gây chảy máu, gọi bầy 6 ô | rừng, hoang dã, từ ngày 3 |
| Kẻ rình bóng tối | 80 | 3,0 | 16 | vô hình tới khi người tới gần 4,5 ô, rồi lao 4 ô | đồng cỏ, hoang dã, đêm, từ ngày 2 |
| Bọ độc | 60 | 2,2 | 7 | 50% gây độc, phun độc mỗi 6 giây | rừng, đồng cỏ, từ ngày 2 |
| Pháp sư xác sống | 110 | 2,0 | 12 | bắn phép 7 ô, gọi 2 bộ xương mỗi 12 giây (tối đa 4) | hoang dã từ ngày 5, hầm ngục |
| Người đá | 220 | 1,4 | 20, giáp 40 | đập đất mỗi 5 giây (r 2,2, ×1,5) | núi đá từ ngày 2, hầm ngục |
| 🦌 Nai | 30 | 3,4 | không đánh | chạy trốn khi tới gần 6 ô | mọi vùng (2 con mỗi người online) |
| Chúa ổ | 1000 | 2,6 | 18 | boss | ổ quái, sự kiện |
| Hộ vệ cổ đại | 5000 | 2,2 | 35 | boss | hang Hộ vệ |
| Chúa hầm ngục | 320 | 1,9 | 14, giáp 15 | boss | hầm ngục |

- Nhân viên ổ quái (không di chuyển): Lõi ổ 500 máu (gọi 2 xác sống mỗi 12 giây, tối đa 6), Trứng 140 (nở sói mỗi 25 giây, tối đa 2), Cột tà thuật 260.
- Quái bắn xa và pháp sư dưới 20% máu chạy lùi 2,5 giây.

### Mạnh dần theo ngày

`d = ngày − 1`. Đường cong có trần (`MONSTER_SCALING`): đầu + nhanh × min(d, mốc) + chậm × (d − mốc), không quá trần.

| Sinh lúc | Máu | Sát thương |
|---|---|---|
| Đêm | 1 + 0,25·d tới mốc 6, rồi +0,12/ngày, trần ×5 | 1,15 + 0,2·d tới mốc 6, rồi +0,08, trần ×3,5 |
| Ngày | 1 + 0,08·d tới mốc 8, rồi +0,05, trần ×3 | 1 + 0,08·d tới mốc 8, rồi +0,04, trần ×2,2 |

- Hộ vệ cổ đại không bị nhân.

### Tinh anh và vô địch

| Bậc | Máu | Sát thương | Tốc độ | Thuộc tính đặc biệt | XP | Rơi trang bị |
|---|---|---|---|---|---|---|
| Tinh anh (viền xanh) | ×2,2 | ×1,35 | ×1,08 | 1 | ×3 | 20% |
| Vô địch (viền cam) | ×4 | ×1,7 | ×1,12 | 2 | ×6 | 60% |

- Tỉ lệ tinh anh 2% ngày 1, +1,2% mỗi ngày (+1,5% mỗi tầng hầm), tối đa 22%; vô địch từ ngày 4 (hoặc tầng 3), tối đa 6%. Không bao giờ: boss, quân gọi, quái phá nhà, quái săn ngày 1–2.
- Thuộc tính: 💨 Nhanh +30% tốc độ, 🛡️ Bọc giáp +40 giáp, 🧛 Hút máu 30%, ☠️ Có độc 40%, ⚡ Điên cuồng đánh nhanh hơn 40%, 💚 Tự hồi 2%/giây.
- **Lao tới của tinh anh / vô địch cận chiến:** mỗi 7 giây, khi mục tiêu cách 3–7 ô, đánh dấu chỗ mục tiêu (vòng r 1,2), gồng 0,6 giây rồi lao 8 ô/giây (tối đa 5 ô); ai trong vòng trúng một đòn.
- Mỗi con có **cấp** trên bảng tên: ngày + 2 × tầng hầm (+2 tinh anh, +4 vô địch).

### Tốc độ và bỏ đuổi

- Ngoài trời mọi quái thường chạy tối đa 4,4 ô/giây, chậm hơn người đang chạy nhanh (4,725), nên luôn chạy thoát được.
- Trong hầm ngục và ổ quái: quái thường tối đa 3,2 ô/giây. Đuổi một người 10 giây mà không với tới thì bỏ cuộc, lờ người đó 6 giây và về chỗ cũ. Boss không bị giới hạn.

### Sinh quái

- Quái tự nhiên chọn loại theo vùng của ô và theo ngày / đêm. Ban ngày tối đa ⌈1,5 × số người chơi⌉ con.
- Ban đêm quái sinh quanh mỗi người, cách 14–20 ô, tối đa min(10, 2 + ngày) con quanh mỗi người (gấp đôi khi trăng máu).
- **Quanh nhà ban đêm yên tĩnh:** trong bán kính 9 + 25 ô của bất kỳ Lõi nhà nào không có quái vãng lai ban đêm; quái đêm ở nhà chỉ là quái phá nhà.
- Xác sống bị nắng đốt 10 máu/giây (trừ quái ổ, quân gọi, quái sự kiện). Quái cách mọi người hơn 50 ô thì biến mất (trừ quái sự kiện, quái trăng máu).

## 8. Đêm, quái phá nhà, quái săn

- **Quái phá nhà:** đêm N có N xác sống (tối đa 10) đi tới Lõi nhà, rải đều từ 5% tới 55% của đêm, sinh cách 16–22 ô. Chỉ nhắm nhà có chủ hoặc thành viên thị trấn **đang ở ngoài trời lúc đợt quái ra**.
  - Gặp tường, cửa chắn đường thì đánh nó: sát thương công trình = đòn quái × 1,5 (khổng lồ ×2 nữa). Mỗi con tối đa **15 đòn** vào công trình rồi bỏ đi (biến mất sau 20 giây hoặc khi xa 20 ô).
  - Chủ nhà ở gần thì nó đánh người trước. Công trình về 0 máu thì mất. Lõi nhà không bao giờ bị phá.
  - Mũi tên đỏ "⚔ N m" ở mép màn hình chỉ hướng quái đang nhắm nhà mình; dấu ⚔▼ trên đầu khi thấy nó.
- **Chủ đã thoát game:** quái đã ra vẫn đánh tiếp, nhưng không làm công trình tụt dưới **25%** máu tối đa và không phá được gì. Tháp, bẫy vẫn hoạt động.
- **Báo cáo đêm:** bình minh, chủ nhà nhận "🛡️ Báo cáo đêm N" (loại quái, số đòn, công trình hư, bị phá, quái bị hạ và ai hạ). Đang offline thì nhận khi vào lại; giữ tối đa 3 báo cáo.
- **Đêm trăng máu** (ngày 3, 6, 9…): 3 đợt (đầu đêm, 30%, 60%), mỗi đợt max(2, ⌈ngày/3⌉) xác sống, thêm 1 khổng lồ từ ngày 6. Sáng hôm sau chủ nhà và thành viên đang online được 120 XP + 20 xu.
- **Xác sống săn đêm:** ban đêm đứng ngoài mọi đất riêng thì:
  - mọi quái vãng lai trong 20 ô lao theo;
  - cứ 4 giây một xác sống xuất hiện cách 10–14 ô và đuổi, tối đa 2 + ⌊ngày/3⌋ con mỗi lần ra (tối đa 5); về đất riêng 20 giây thì tính lại;
  - chạy về nhà không thoát: chúng thành quái phá nhà của nhà đó (15 đòn rồi đi);
  - bình minh thì thôi đuổi và cháy nắng.
- **Ngày 1–2:** vùng an toàn bán kính **10 ô** quanh Lõi nhà mình (vòng đỏ trên bản đồ).
  - Ra ngoài thì mọi quái trong 20 ô lao theo, và cứ 4 giây một quái săn xuất hiện cách 10–14 ô, tối đa 2 + ngày con mỗi lần ra.
  - Ban ngày, chạy vào vòng đỏ là thoát; trong vòng không quái nào đánh mình (trừ quái phá nhà). Ban đêm quái săn theo về nhà và đánh công trình.
  - Sang ngày 3 hết vùng an toàn và hết bị săn ban ngày.
- **Ngủ qua đêm:** đêm trôi nhanh ×4 khi mọi người đang online trong thế giới đều ngủ, trừ đêm trăng máu.

## 9. Lõi nhà, đất riêng, xây dựng

### Lõi nhà

- Mỗi người một **Lõi nhà** 🏠, do server đặt ở chỗ ngẫu nhiên (cách nhà khác ít nhất 56 ô, cách mép 12 ô, mỗi nhà có ít nhất 2 ổ quái trong 45 ô). Không bị phá, không có cấp.
- Dùng để: hồi sinh (khi tắt permadeath), **kho 24 ô** (chủ, thành viên thị trấn, admin), **ngủ** trong 3 ô.
- **Đất riêng** bán kính 9 ô quanh Lõi nhà: người khác (không cùng thị trấn) không xây được ở đó.

### Xây dựng

- Bảng Chế tạo (C), thẻ "🏗 Xây dựng". Đặt trong 5 ô quanh mình, một ô một công trình. Tối đa **400 công trình** mỗi người. Thiên phú Thợ mộc giảm nguyên liệu.
- **Không xây được:**
  - trên đường, vỉa hè, cầu, cầu gãy, nước nông, nước, núi, trong tòa nhà đổ nát;
  - trong 2 ô quanh đầu cầu và chỗ lội qua sông;
  - trong đèo núi, trong làng, trại, thị trấn và các địa điểm cấm xây;
  - trong 4 ô quanh NPC, 6 ô quanh cửa ổ quái và cổng hầm ngục, 1 ô quanh ghi chép và rương;
  - trên đất riêng của người khác;
  - công trình chắn đường không được bịt kín một khoảng có đường, cầu, chỗ lội hay sàn tòa nhà (xét trong 10 ô). Tự xây phòng kín cho mình thì được.
- **Sửa** (phím R, trong 3 ô): tốn một nửa giá theo phần máu đã mất (Thợ sửa giảm). **Phá** công trình của mình trả lại một phần nguyên liệu.
- Mỗi công trình đặt được +2 XP.

| Công trình | Giá | Máu | Ghi chú |
|---|---|---|---|
| 🟫 Sàn gỗ | 2 gỗ | 50 | |
| 🧱 Tường gỗ | 6 gỗ | 200 | chặn người và quái |
| 🚪 Cửa gỗ | 8 gỗ | 150 | người đi qua, quái không |
| 🏯 Tường đá | 8 đá, 2 gỗ | 500 | |
| 🕯️ Đuốc | 2 gỗ, 1 sợi | 40 | sáng 4 ô |
| 🛠️ Bàn chế tạo | 15 gỗ, 5 đá | 120 | trạm chế tạo, nâng cấp đồ |
| 📦 Rương | 20 gỗ | 200 | 12 ô |
| 🛏️ Giường | 12 gỗ, 10 sợi | 100 | hồi sinh, ngủ |
| 📌 Bẫy gai | 10 gỗ, 4 đá | 120 | 15 sát thương quái giẫm lên |
| 🗼 Tháp canh | 40 gỗ, 30 đá, 6 quặng sắt | 400 | bắn quái trong 7 ô, 10 sát thương mỗi giây (Kỹ sư +25%) |

- Công trình sinh tồn, kho, điện ở mục 14, 16, 17.

## 10. Thị trấn

- Lập thị trấn cần **nhân vật cấp 3**. Tên 3–20 ký tự. Tối đa 12 thành viên.
- Thị trưởng mời người đang online (lời mời hết hạn sau 2 phút) và đuổi được thành viên. Thị trưởng rời thì người vào sớm nhất lên thay. Hết người thì giải tán.
- Quyền lợi: kênh chat Thành; mở kho Lõi nhà và dùng công trình của nhau; xây trên đất riêng của nhau; chung mạng điện; chung sương mù bản đồ; được tính là người canh nhà của nhau (quái phá nhà, trăng máu).

## 11. Chợ, thương nhân, giao dịch

### Thương nhân (NPC)

- Cửa hàng (phím **B**) chỉ mở được khi đứng gần thương nhân (khoảng 2,5 ô) ở làng, trại, thị trấn.
- Mỗi thương nhân có **kho riêng**: hàng chung + hàng theo vùng của nơi đó (thị trấn có thêm hàng thành phố, gồm bản thiết kế và Cuộn Thợ săn, Cuộn Thợ khai thác giá 800 xu).
- Hàng chung: nước sạch, bình rỗng, quả mọng, thịt nướng, băng gạc, mũi tên.
- **Giá mua** mỗi cái = giá gốc × (1 + (1 − còn/tối đa)): đầy kho là giá gốc, hết kho gấp đôi. **Giá bán** mỗi cái = giá gốc × 0,5 × (1 − 0,5 × còn/tối đa): kho trống được nửa giá gốc, kho đầy một phần tư. Tính từng cái khi kho thay đổi.
- Thương nhân chỉ mua hàng mình buôn, tối đa gấp 2 mức kho. Kho hồi dần về mức tối đa theo phút thế giới (khoảng 15 phút từ trống tới đầy).
- Không bao giờ mua bán: xu, di vật, trang bị, cuộn kỹ năng, mảnh kỹ năng, đá rèn, thẻ từ, thuyền, đồ gắn nhân vật.

| Giá gốc | |
|---|---|
| 2 xu | gỗ, quả mọng, mũi tên, nước sạch, sỏi, cát |
| 3–6 xu | xương 3, đá, sợi, thịt sống, cá sống, nấm, đất sét, hạt cà rốt 4; bình rỗng 5; thảo dược, than, hạt khoai, hạt thảo dược 6 |
| 8–10 xu | vải, da thú, sắt vụn 8; thịt nướng, cá nướng, quặng sắt, quặng đồng 10 |
| 16–60 xu | băng gạc 16, thuốc sát trùng 30, thuốc 60 |

### Chợ (giữa người chơi)

- Phím **K**, dùng ở đâu cũng được. Đăng đơn "bán X lấy Y" (1–9999), tối đa 10 đơn mỗi người (+ thiên phú Sạp hàng).
- Server giữ hộ hàng; người mua nhận ngay kể cả khi người bán offline, người bán vào Chợ nhận tiền. Hủy đơn thì hàng về túi.
- Chợ chỉ nhận đồ thường (chưa nâng cấp, không độ hiếm, không dòng phụ). Đồ ăn giữ độ tươi lúc đăng và không hỏng khi đang rao.

### Giao dịch trực tiếp

- Phím **P** mở danh sách người chơi (online trước, có cấp, thị trấn, có Lõi nhà chưa, khoảng cách). Bấm "🤝 Giao dịch" để mời; ở đâu cũng được.
- Lời mời hết hạn sau 30 giây. Mỗi bên đưa tối đa 8 loại, cả xu và đồ nâng cấp (giữ cấp, độ hiếm, dòng phụ).
- Đồ ở lại trong túi tới lúc đổi. Đổi đồ thì cả hai mất "Sẵn sàng". Server chỉ nhận "Sẵn sàng" cho đúng phần đồ đã thấy (chống tráo giây cuối).
- Hủy khi đóng bảng, Esc, rời game, thế giới đóng, đổi bản đồ, hoặc 5 phút không thay đổi.

## 12. Tiền tệ và đồ hiếm

| Món | Dùng để |
|---|---|
| 🟡 Xu | mua của thương nhân, nâng cấp, chế trang bị, nâng kỹ năng, thầy thuốc, trinh sát |
| 💎 Di vật | nâng cấp +4/+5, trang bị bậc cao, Kiếm hộ vệ, Máy lọc tiên tiến |
| 🧩 Mảnh kỹ năng | nâng cấp kỹ năng, chế cuộn kỹ năng |
| 💠 Đá rèn | đổi dòng phụ của đồ |

- **Di vật** có từ: Hộ vệ cổ đại (2, người gây nhiều sát thương nhất 3), thưởng ổ quái (theo nguy hiểm), quái hầm ngục (3% + 1,5% mỗi tầng, tối đa 20%), Chúa hầm ngục (1 + ⌊tầng/2⌋, tầng 10 thêm 2), boss du hành, chuỗi đài phát thanh.

## 13. Nước, đồ ăn, độ tươi

### Nước và khát

| Nước | Khát | Thể lực | Đau bụng | Có từ |
|---|---|---|---|---|
| 🥤 Nước chưa lọc | 15% | 5% | 25% | múc ở hồ |
| 🚰 Nước lọc | 18% | 10% | 3% | bộ lọc, thùng hứng mưa |
| 💧 Nước sạch | 20% | 15% | không | nồi đun, giếng, thương nhân |
| 🧊 Nước tinh khiết | 40% | 25%, +5% máu | không | máy lọc tiên tiến |

- Khát cạn nhanh hơn khi nắng nóng ×1,5, cơ thể nóng ×1,6, đau bụng ×1,5. Uống xong được trả **🍶 Bình rỗng**.
- Đứng sát **hồ** bấm F (không cầm gì dùng được): khát và thể lực đầy, 20% bị đau bụng. Cầm bình rỗng bấm F sát hồ: múc đầy cả chồng thành nước chưa lọc.
- **Nước biển** (cách mép bản đồ dưới 8 ô) không uống, không múc được.

### Đồ ăn

Số là phần trăm mức tối đa.

| Món | Đói | Khác | Hạn dùng (phút thế giới) |
|---|---|---|---|
| Quả mọng | 8 | thể lực 10, khát 3 | 120 |
| Thịt sống | 8 | thể lực 5, đau bụng 30% | 60 |
| Thịt nướng | 25 | máu 10, thể lực 30 | 180 |
| Cá sống | 7 | đau bụng 20% | 45 |
| Cá nướng | 22 | máu 8 | 135 |
| Nấm | 5 | đau bụng 15% | 90 |
| Cà rốt / Khoai tây | 8 / 6 | | 270 / 360 |
| Khoai nướng | 22 | máu 8, No đủ chất 3 phút | 180 |
| Súp rau | 35 | máu 15, khát 15, No đủ chất 5 phút | 135 |
| Canh cá | 35 | máu 18, khát 12, No đủ chất 6 phút | 135 |
| Thịt khô | 20 | máu 5, khát −5 | không hỏng |
| Cá hun khói | 18 | máu 5 | không hỏng |
| 🤮 Đồ ôi | 3 | đau bụng 80% | không hỏng |

- **😋 No đủ chất:** hồi máu ×1,5, hồi thể lực ×1,25.
- Nấu ăn mất thời gian trong công trình: lửa trại (thịt, cá 8 giây, khoai 10 giây), giàn phơi (thịt khô, cá hun khói 60 giây).

### Độ tươi

- Mỗi **chồng** đồ ăn có một đồng hồ tươi, bắt đầu đầy (= hạn dùng ở bảng trên). Hết thì **cả chồng** thành Đồ ôi.
- Tốc độ hỏng theo chỗ để: túi, kho Lõi nhà, rương ×1; 🏺 Hũ sành ×0,6; 🧳 Thùng đá cách nhiệt ×0,3; ❄️ Tủ lạnh ×0,05 khi có điện, ×0,3 khi mất điện. Đồ đang nấu ×1.
- Gộp hai chồng thì giữ độ tươi **thấp hơn**. Đồ trong giao dịch, Chợ mang độ tươi của người đưa; Chợ giữ hộ thì không hỏng.
- Túi đồ chỉ hỏng khi người đó online; kho và công trình hỏng khi thế giới chạy.

### Câu cá, săn, trồng trọt

- **Câu cá:** cầm Cần câu, đứng cách hồ không quá 2 ô, bấm F, đứng yên 4–9 giây. Thường 1 cá, đôi khi 2, bình rỗng hoặc xương.
- **Nai:** 3 thịt sống, 2 da thú, xương. Sói rơi thịt, da thú, xương.
- **Trồng trọt** trên Luống đất: gieo hạt, tưới bằng bình nước (đủ 5 phút mỗi lần; mưa tự tưới), chỉ lớn khi có nước. Phân bón ×1,6.

| Cây | Thời gian | Thu hoạch | Trả hạt |
|---|---|---|---|
| 🥕 Cà rốt | 7 phút | 2–4 | 60% |
| 🥔 Khoai tây | 9 phút | 3–5 | 60% |
| 🌱 Thảo dược | 6 phút | 2–3 | 50% |

## 14. Công trình sinh tồn và kho

Đặt như mọi công trình (mục 9). Bấm E để dùng. Thành viên thị trấn dùng được, chỉ chủ thu lại được (trả đủ nguyên liệu và đồ bên trong). Công trình vẫn chạy khi chủ vắng mặt (khi thế giới chạy).

| Công trình | Nguyên liệu | Làm gì |
|---|---|---|
| 🔥 Lửa trại | 8 gỗ, 4 đá | nấu (mục 13), gỗ → than 12 giây; chất đốt gỗ (2 lượt) hoặc than (5); sưởi, hong khô |
| 🚰 Bộ lọc nước | 6 gỗ, 2 vải, 4 cát, 4 sỏi, 2 than | nước chưa lọc → nước lọc, 15 giây, chứa 5, 1 than lọc 6 bình |
| 🚰 Bộ lọc than | 12 gỗ, 4 vải, 10 cát, 10 sỏi, 6 than, 4 đất sét | 6 giây, chứa 20, 1 than lọc 20 bình |
| ☔ Thùng hứng mưa | 15 gỗ, 4 vải, 6 đất sét | khi mưa: 1 nước lọc mỗi 25 giây (mưa to, bão ×2), chứa 10 |
| 🛢️ Thùng chứa nước | 20 gỗ, 4 đất sét | kho 8 ô, chỉ bình nước |
| 🍲 Nồi đun nước | 8 đất sét, 10 đá, 6 gỗ | nước chưa lọc → nước sạch, 8 giây; chất đốt gỗ (3) hoặc than (8) |
| ⚗️ Máy lọc tiên tiến | 30 đá, 15 đất sét, 15 than, 20 cát, 20 sỏi, 1 di vật | → nước tinh khiết, 5 giây, 1 than 30 bình |
| ⛲ Giếng | 60 đá, 20 gỗ, 10 đất sét, 20 sỏi | 1 nước sạch mỗi 40 giây, chứa 12 |
| 🎋 Giàn phơi | 15 gỗ, 10 sợi | thịt khô, cá hun khói, 60 giây, không cần chất đốt |
| 🟫 Luống đất | 4 gỗ, 4 sợi | trồng cây |
| 🗑️ Thùng ủ phân | 12 gỗ | đồ ôi, xương (30 giây), bột xương (20) → phân bón |
| 🏥 Trạm y tế | 30 gỗ, 10 vải, 20 đá, 10 thảo dược | trạm chế thuốc |
| 🏺 Hũ sành | 6 đất sét, 2 gỗ | kho 8 ô, đồ hỏng ×0,6 |
| 🧳 Thùng đá cách nhiệt | 12 gỗ, 8 sợi, 4 vải, 4 đất sét | kho 12 ô, đồ hỏng ×0,3 |
| ❄️ Tủ lạnh | 12 sắt vụn, 6 dây đồng, 3 linh kiện điện tử, 6 đá | kho 16 ô, cần điện 2 ⚡/giây; đồ hỏng ×0,05 (mất điện ×0,3) |

## 15. Thời tiết, nhiệt độ, mệt mỏi, bệnh

### Thời tiết và nhiệt độ

- Thời tiết đổi mỗi 3–6 phút. Ngày 1 luôn nắng ráo; càng về sau càng hay có bão, rét đậm, nắng nóng.

| Thời tiết | Nhiệt độ | Ướt mỗi giây | Khác |
|---|---|---|---|
| ☀️ Nắng ráo | +0 | 0 | |
| 🌦️ Mưa | −3 | 1 | thùng hứng mưa, tự tưới |
| 🌧️ Mưa to | −5 | 2,2 | khó nhìn |
| 🌫️ Sương mù | −2 | 0 | nhìn rất gần |
| ⛈️ Bão | −8 | 3,5 | rất khó nhìn, sét |
| ❄️ Rét đậm | −12 | 0 | |
| 🔥 Nắng nóng | +14 | 0 | khát ×1,5 |

- Nhiệt độ môi trường: ngày 22 °C, đêm 10 °C, cộng thời tiết. **Cảm nhận** = môi trường + áo khoác + 5 khi ở trong nhà (đứng trên sàn gỗ hoặc sàn tòa nhà) + 10 gần lửa trại (4 ô) − ướt (ướt đẫm −8).
- Thân nhiệt 37 °C trôi về mức hợp với cảm nhận; dễ chịu từ 12 đến 28 °C.
  - Dưới 35,5 °C 🥶 Lạnh: hồi thể lực ×0,5. Dưới 34 °C 🧊 Hạ thân nhiệt: mất 0,5% máu/giây, không xuống dưới 25%.
  - Trên 38,5 °C 🌡️ Nóng: khát ×1,6. Trên 39,5 °C ☀️ Say nắng: hồi thể lực ×0,5, mất máu tới 50%.
  - Thời tiết không tự giết ai.
- **🌧️ Ướt** (0–100): tăng khi mưa ngoài trời (trừ khi ở trong nhà, sát Lõi nhà có mái, hoặc ngủ trong lều). Khô 0,5/giây, 1,5 trong nhà, 4 gần lửa trại.
- **Áo khoác** (ô trang bị thứ 5): 🧥 Áo ấm +8 °C (3 da thú, 4 vải), 🥼 Áo mưa +3 °C và chỉ ướt 15% (6 vải, 2 da thú, 2 than, bàn chế tạo), 🧣 Áo lông mùa đông +16 °C (8 da thú, 6 vải, 2 da sói hóa ác, bàn chế tạo).

### Mệt mỏi và ngủ

- Dưới 30 **Mệt**: hồi thể lực ×0,6. Dưới 10 **Kiệt sức**: sát thương ×0,85, đi chậm ×0,9.
- **Ngủ** ở giường hoặc trong 3 ô quanh Lõi nhà: đầy trong 20 giây. Ngủ lều ngoài trời (không phải ban đêm, không quái trong 8 ô): đầy trong 40 giây, không bị ướt. Ngủ thì hồi máu ×3.
- Đi lại, đánh, dùng kỹ năng, bị đánh, quái tới gần 8 ô hoặc đã khỏe hẳn thì thức dậy.

### Bệnh và thuốc

| Bệnh | Do | Tác dụng | Chữa |
|---|---|---|---|
| 🤢 Đau bụng (2,5 phút) | nước chưa lọc, đồ sống, đồ ôi | hồi thể lực ×0,5, đói và khát ×1,5, mất máu tới 50% | thuốc thảo dược, thuốc, bộ sơ cứu |
| 🦠 Nhiễm trùng (10 phút) | 15% mỗi lần quái gây chảy máu (trừ khi đã sát trùng) | không hồi máu, mất máu tới 40% | thuốc sát trùng, thuốc, bộ sơ cứu |

| Thuốc | Nguyên liệu | Cần | Tác dụng (máu theo % tối đa) |
|---|---|---|---|
| 🩹 Băng gạc | 6 sợi | | +25%, cầm máu |
| 🍵 Thuốc thảo dược | 3 thảo dược, 1 nước lọc | bản thiết kế, lửa trại | +15%, hết đau bụng và độc |
| 🧪 Thuốc sát trùng | 2 thảo dược, 1 than, 1 nước sạch | bản thiết kế, lửa trại | +5%, hết nhiễm trùng và chảy máu, 5 phút không nhiễm trùng |
| 💊 Thuốc | 4 thảo dược, 1 thuốc sát trùng, 1 nước tinh khiết | trạm y tế | +30%, hết mọi bệnh |
| 🧰 Bộ sơ cứu | 2 băng gạc, 1 thuốc, 1 thuốc sát trùng, 2 vải | trạm y tế | +60%, hết mọi bệnh, sát trùng |
| 🧴 Thuốc giải | 1 túi độc, 3 quả mọng | | +10%, hết độc, chảy máu, bỏng |

- Công thức có nước trả lại bình rỗng.

## 16. Điện

- **Mạng điện:** các công trình điện của một đội (chủ, hoặc cả thị trấn) cách nhau không quá **8 ô** thì nối với nhau (nối tiếp được).
- Đủ điện (sản xuất + ắc quy ≥ tiêu thụ) thì mọi thứ dùng điện chạy, dư thì sạc ắc quy. Thiếu thì không thứ nào chạy (sản xuất vẫn sạc ắc quy).

| Công trình | Nguyên liệu | Điện |
|---|---|---|
| 🎛️ Máy phát điện | 15 sắt vụn, 10 quặng sắt, 6 dây đồng, 1 linh kiện; bản thiết kế bậc 2 | 4 ⚡/giây khi có nhiên liệu và có chỗ dùng: gỗ 30 giây, than 90 giây, can xăng 600 giây |
| ☀️ Tấm pin mặt trời | 8 sắt vụn, 4 dây đồng, 3 linh kiện, 10 cát; bậc 3 | 3 ⚡/giây × ánh sáng ngày × thời tiết (nắng 1, nắng nóng 1,1, rét 0,9, sương 0,5, mưa 0,4, mưa to 0,25, bão 0,15) |
| 🔋 Ắc quy | 6 sắt vụn, 4 dây đồng, 2 linh kiện | chứa 600 ⚡·giây |
| ❄️ Tủ lạnh | mục 14; bậc 3 | dùng 2 ⚡/giây |

## 17. Bản thiết kế

- Công trình và công thức ghi "📘 Cần bản thiết kế" chỉ dùng được khi đã học. Học rồi nhớ mãi (mất khi chết nếu bật permadeath).
- Ai cũng biết sẵn Bộ lọc nước. Bản khác là vật phẩm "📘 Bản thiết kế": dùng (F, chuột phải) để học; đã biết thì không mất.
- Có từ: nhiệm vụ, rương, thưởng ổ quái, Chúa hầm ngục, thương nhân thị trấn (bậc 1–2).

| Bậc | Bản thiết kế (giá gốc) |
|---|---|
| 1 | Bộ lọc nước (có sẵn), Cần câu 120, Luống đất 150, Lều 150, Thuốc thảo dược 120, Áo ấm 150 |
| 2 | Bộ lọc than 450, Thùng hứng mưa 400, Thùng chứa nước 300, Nồi đun nước 400, Giàn phơi 400, Thùng ủ phân 300, Thuốc sát trùng 400, Áo mưa 350, Món ăn bổ dưỡng 400, Thuyền gỗ 600, Máy phát điện |
| 3 | Máy lọc tiên tiến, Giếng, Trạm y tế, Áo lông mùa đông, Tấm pin mặt trời, Tủ lạnh (không bán) |

## 18. Bản đồ và khám phá

- Bản đồ **384 × 384** ô, sinh từ seed: Rừng, Núi, Ven sông, Đồng cỏ, Thành phố (82 × 82, có bệnh viện, siêu thị, cảnh sát, nhà máy, kho, trường, ga tàu), Hoang dã; thị trấn, làng, trại, hang, mỏ, nhà máy nước, phòng thí nghiệm, trang trại, nhà gỗ, đài phát thanh, đảo giữa hồ.
- **Địa hình:** núi (không đi qua, có đèo), nước nông (lội, chậm ×0,6), nước sâu (cần 🛶 Thuyền, chậm ×0,8), đường và vỉa hè (nhanh ×1,1), cầu, cầu gãy, tường đổ nát, cửa khóa phòng thí nghiệm (cần 💳 Thẻ từ), ruộng.
- **Cầu gãy:** đứng gần bấm E: 60 gỗ, 30 đá, 8 quặng sắt, +80 XP, cả server đi qua được.
- **Sương mù bản đồ:** bản đồ M (kéo, lăn chuột hoặc chụm hai ngón để zoom, bấm địa điểm xem thẻ) chỉ hiện chỗ mình đã đi qua (bán kính 14 ô) cộng chỗ thành viên thị trấn đã đi. Thành phố, thị trấn, làng, đài phát thanh biết sẵn; chỗ khác phải tự tới gần, hỏi trinh sát (40 xu) hoặc dùng 🗺️ Bản đồ cũ.
- **NPC** ở làng, trại, thị trấn (không bị đánh, bấm E): thương nhân, người giao nhiệm vụ, thầy thuốc (hồi đầy máu, chữa bệnh, 5 xu × cấp), thợ rèn (nâng cấp đồ), trinh sát, đài phát thanh, già làng.
- **Nhiệm vụ phụ** (sổ nhiệm vụ phím **L**): mỗi người giao 3–5 nhiệm vụ gắn với nơi thật (dọn ổ gần, săn quái, mang đồ, tới nơi ẩn, sửa cầu, đọc ghi chép), tối đa 5 cùng lúc.
- **Chuỗi đài phát thanh** (5 bước): tìm nguồn tín hiệu → bệnh viện → dọn ổ dưới bệnh viện (nhận Thẻ từ) → vào phòng thí nghiệm → đọc ghi chép cuối. Thưởng 1.500 XP, 300 xu, 2 di vật, bản thiết kế bậc 3, 3 tinh hoa.
- **Ghi chép** 📜 (21 bài, câu chuyện "Dự án Bình Minh"): bấm E để đọc, lần đầu +15 XP, đọc lại ở Nhật ký (N).

## 19. Ổ quái

- **28 ổ** cố định, nguy hiểm 1–5 (xa nhà, trong thành phố, trên núi thì nguy hiểm hơn). Có ổ ẩn trên bản đồ tới khi tìm thấy.
- 8 kiểu: hang, mỏ, nhà máy, hầm bệnh viện, cống ngầm, phế tích, tổ, ga tàu. Bấm E ở cửa để vào bên trong (bản đồ riêng 40 × 40, tối).
- **Mục tiêu:** hạ Chúa ổ, phá Lõi ổ, đập 4 trứng, hoặc phá 3 cột tà thuật (mỗi cột còn đứng làm quái khác chịu ít hơn 20% sát thương). Nguy hiểm từ 2 có Chúa ổ canh mục tiêu. HUD hiện mục tiêu còn lại.
- **Dọn xong là xong mãi:** ổ không mọc lại, cả server được báo, người trong ổ được đưa ra sau 20 giây. Ổ trống người 10 phút khi chưa dọn xong thì làm lại từ đầu.
- **Thưởng riêng từng người:** ai gây ít nhất 5% sát thương vào mục tiêu + Chúa ổ nhận một lần ở cửa ổ (E), lúc nào cũng được. Túi không đủ chỗ thì chưa nhận, không mất.

| Nguy hiểm d | Xu | XP | Tinh hoa | Di vật | Cuộn kỹ năng | Cuộn lớp | Bản thiết kế | Trang bị |
|---|---|---|---|---|---|---|---|---|
| công thức | 30 + 30d | 120 + 100d | 1 + d | d + max(0, d − 2) | 40% + 10%·d | 5% + 3%·d | 35% + 10%·d | 30% + 12%·d |

- Ổ dưới bệnh viện luôn cho 💳 Thẻ từ.
- Dọn xong, ổ mở **cổng hầm ngục vĩnh viễn** (mục 20).

### Boss và kỹ năng

- Mọi boss có 3 giai đoạn (đổi ở 66% và 33% máu) và báo trước kỹ năng bằng vòng đỏ.
  - **Chúa ổ:** GĐ1 đánh thường, lao tới; GĐ2 thêm đập đất, gọi quân (66%, 40%); GĐ3 cuồng nộ, đập đất rộng ×1,35, để lại vũng độc.
  - **Hộ vệ cổ đại:** GĐ1 đập đất, lao tới; GĐ2 ném đá loạt 3 viên; GĐ3 gọi quân (33%, 15%), cuồng nộ.
  - **Chúa hầm ngục:** GĐ1 đánh thường, lao tới; GĐ2 đập đất, gọi bộ xương (66%, 40%); GĐ3 cuồng nộ, đập đất rộng hơn, vũng độc.
- Cuồng nộ: nhanh ×1,3, đánh và dùng kỹ năng nhanh hơn. Số liệu ở `shared/bossSkills.ts`, `DUNGEON_BOSS` trong `shared/dungeon.ts`.
- **Đánh nhóm:** máu tối đa của boss × (1 + 0,5 × (số người sống trong 20 ô − 1)), tối đa ×3.
- Boss bị kéo quá xa thì quay về và hồi 10% máu mỗi giây; không còn ai gần thì hồi đầy.
- Boss chỉ chịu 35% thời gian khống chế, choáng thành chậm.
- **Hộ vệ cổ đại** (hang Hộ vệ, cách điểm xuất phát ít nhất 45 ô): hồi sinh sau 20 phút. Ai gây ít nhất 5% máu: 40–60 xu, 2 di vật (người nhiều nhất 3), 400 XP, 5 tinh hoa.

## 20. Hầm ngục

- Vào bằng cổng trên ổ đã dọn (vĩnh viễn, nhớ tầng sâu nhất đã tới) hoặc cổng thử của admin (20 phút). Đứng trong 3 ô bấm E; đã có người xuống sâu thì chọn tầng.
- **10 tầng**, mỗi tầng 48 × 48 ô gồm phòng và hành lang, luôn tối. 6 + số tầng quái thường; **Chúa hầm ngục** ở phòng xa nhất cạnh cầu thang.
- Quái trong hầm ×3 máu và sát thương; máu × (1 + 0,25·(tầng − 1)) × (1 + 0,08·(ngày − 1)), sát thương × (1 + 0,12·(tầng − 1)) × (1 + 0,1·(ngày − 1)), nhân thêm sức mạnh ổ. Quái thường tối đa 3,2 ô/giây (mục 7). Chúa hầm ngục thêm ×1,5 máu; tầng 10 ×2,5 máu, ×1,3 sát thương.
- Quái nhận ra người trong 10 ô (cả qua tường) rồi đi vòng theo hành lang. Chúa hầm ngục chỉ đuổi trong 20 bước quanh chỗ của nó.
- Hạ Chúa hầm ngục thì cầu thang mở cho mọi người trong hầm. Hạ Chúa tầng 10 là chinh phục, cả server được báo.
- **Ra:** nút "🚪 Rời hầm ngục" (bấm 2 lần) hoặc E 2 lần ở lối ra; về ô cổng. Thoát game cũng về ô cổng.
- Trong hầm: không thu thập, không uống nước hồ, không xây; chỉ chế món không cần trạm. Chợ, giao dịch, chat vẫn dùng được. Người trong hầm không tính là ở ngoài trời (không kéo quái phá nhà).
- Hầm ngục không lưu: khởi động lại server là làm lại tầng.

| Thưởng | |
|---|---|
| Mỗi quái thường | đồ rơi, XP × (1 + 0,2·(tầng − 1)), ⌈tầng/2⌉ xu, 3% + 1,5%·tầng di vật (tối đa 20%) |
| Chúa hầm ngục (mỗi người góp ≥ 5%) | (20 + 10·tầng) × sức mạnh xu (tầng 10 ×2), 1 + ⌊tầng/2⌋ di vật (tầng 10 +2), (60 + 30·tầng) × sức mạnh XP, tinh hoa 1 + ⌊tầng/3⌋, trang bị 15% + 5%·tầng (tầng 1–3 bộ Thợ săn, 4–7 Tinh thạch, 8–10 Cổ vương; tầng 10 chắc chắn một món Cổ vương) |

- Túi đầy thì phần không vừa bị mất.

## 21. Sự kiện thế giới

Sự kiện xảy ra lặp lại theo thời gian thế giới (khi có người ở ngoài trời), mỗi loại một cái một lúc. Hiện trên bản đồ, minimap và báo trong chat. Càng nhiều người online càng hay có (tới ×2,5). Quái sự kiện không biến mất khi xa, không cháy nắng, ở quanh chỗ của nó (14 ô). Ai gây ít nhất 5% tổng máu quái của sự kiện nhận thưởng thẳng vào túi (túi đầy thì mất phần thừa).

| Sự kiện | Bao lâu một lần | Kéo dài | Quái | Thưởng |
|---|---|---|---|---|
| 🧟 Ổ dịch bùng phát | 15–25 phút (lần đầu sau 4–8 phút) | 10 phút | min(10, 5 + người) quái vùng + 1 tinh anh | 20–35 xu, 120 XP |
| 💀 Tinh anh lang thang | 12–20 phút | 15 phút | min(3, 1 + ⌊người/2⌋) tinh anh đi giữa hai khu dân cư (vô địch 35% từ ngày 4) | 25–40 xu, 150 XP |
| 👑 Boss du hành | mỗi 3 ngày từ ngày 2 | 15 phút | một Chúa ổ ×1,5 đi theo đường dài | 40–70 xu, 1 di vật, 300 XP |
| 🏚️ Làng bị nhiễm | 25–40 phút | 30 phút | min(12, 6 + người) quái + 2 tinh anh chiếm làng, NPC trốn | 30–50 xu, 200 XP |

## 22. Rương ngẫu nhiên

- 9 loại theo nơi: thường (bãi trống, ven đường), tiếp tế (trại, nhà gỗ, trang trại, bờ sông), kho (nhà đổ nát), và theo tòa nhà: y tế, đồ ăn, dụng cụ, công nghiệp, cảnh sát, nước.
- Chỉ thấy khi đến gần. Đứng trong 3 ô bấm E, mở mất vài giây, bị hủy nếu đi xa, chết hoặc bị đánh.
- Đồ tối đa bậc D (cuộn kỹ năng, cuộn lớp), bản thiết kế bậc 1–3 tùy loại rương, trang bị tối đa Hiếm; không có di vật, Kiếm hộ vệ, Thẻ từ.
- Mở xong, 15 phút sau rương mới xuất hiện ở chỗ khác cùng loại, không trong 3 ô cửa ổ quái.

## 23. Nhiệm vụ cốt truyện

Làm lần lượt. Tiến độ lưu theo tên nhiệm vụ.

| # | Nhiệm vụ | Thưởng |
|---|---|---|
| 1 | Nhặt củi | 10 XP |
| 2 | Đập đá | 15 XP |
| 3 | Lửa trại | 15 XP |
| 4 | Than củi | 15 XP |
| 5 | Bộ lọc nước | 30 XP |
| 6 | Nước sạch | 30 XP, bản thiết kế Luống đất, 3 hạt cà rốt |
| 7 | Dựng tường (8 tường gỗ) | 30 XP, 10 xu |
| 8 | Cửa gỗ | 20 XP |
| 9 | Cung tên (có Cung gỗ hoặc Gậy gỗ) | 20 XP |
| 10 | Đêm đầu tiên | 40 XP, 10 xu, bản thiết kế Cần câu |
| 11 | Chọn con đường (nhận Cuộn lớp tự chọn) | 20 XP |
| 12 | Câu cá | 25 XP, bản thiết kế Giàn phơi |
| 13 | Giấc ngủ | 20 XP, bản thiết kế Áo ấm |
| 14 | Vụ mùa đầu | 40 XP, 15 xu, bản thiết kế Thuốc thảo dược |
| 15 | Sửa tường | 15 XP |
| 16 | Bàn chế tạo | 20 XP |
| 17 | Thợ săn (hạ 5 quái) | 30 XP, 10 xu |
| 18 | Trao đổi (Chợ hoặc giao dịch) | 30 XP, 10 xu |
| 19 | Tường đá (6 cái) | 50 XP, 15 xu |
| 20 | Đêm thứ hai | 60 XP, 15 xu |
| 21 | Kho báu (mở một rương) | 40 XP, 15 xu |
| 22 | Thám hiểm (tự tìm 3 địa điểm) | 60 XP, 20 xu, Bản đồ cũ |
| 23 | Dọn ổ quái | 150 XP, 40 xu |
| 24 | Đêm trăng máu | 150 XP, 40 xu |
| 25 | Tháp canh | 120 XP, 50 xu |
| 26 | Hộ vệ cổ đại | 300 XP, 100 xu |

- **📔 Nhật ký** (phím N): lời người đi trước, mở dần theo nhiệm vụ, và các ghi chép đã đọc.

## 24. Lớp nhân vật

- Nhân vật mới là **🧍 Người sống sót**: chỉ số 5 đều (mỗi cấp +0,4 mỗi chỉ số), chỉ kỹ năng chung, không nội tại.
- **Cuộn lớp** 📜: dùng (F hoặc chuột phải) để mở khóa lớp đó và chuyển sang nó; cần 10 giây không đánh nhau. Cuộn của lớp đã mở bị từ chối (giữ cuộn). Lần đầu mở một lớp được vũ khí khởi đầu và học miễn phí kỹ năng đầu của lớp.
- Nhiệm vụ "Chọn con đường" cho một cuộn tự chọn trong 4 lớp bậc F.
- **Đổi lớp** ở bảng Nhân vật (O): sang lớp đã mở, còn sống, 10 giây không đánh nhau, miễn phí. Điểm chỉ số và thanh kỹ năng nhớ riêng từng lớp.

| Lớp | Bậc | Nội tại |
|---|---|---|
| ⚔️ Chiến binh | F | cận chiến +15%; mỗi quái quanh 3 ô sau con đầu +5% (tối đa +20%) |
| 🏹 Xạ thủ | F | cung +15%, chí mạng +10%, bắn xa +1,5 ô; +15% lên mục tiêu bị đánh dấu |
| 🛡️ Hộ vệ | F | thủ ×1,25 và +10; nhận ít hơn 10% |
| 🌿 Druid | F | hồi máu ×1,25; phép +15%; kỹ năng tốn ít hơn 20% thể lực |
| 🐾 Thợ săn | E | cung +10%; +25% lên thú; thú rơi thêm thịt, da |
| ⛏️ Thợ khai thác | E | sức thu thập +2; XP thu thập +25%; đánh bằng rìu cuốc +15% |
| 🔧 Kỹ sư | D | kỹ năng tầm xa +10%; tháp +40%; sửa công trình rẻ hơn |
| ⚕️ Thầy lang | D | hồi máu ×1,4; đồ ăn, thuốc hồi thêm 50%; bệnh hết nhanh gấp đôi |
| 🗡️ Sát thủ | C | cận chiến +10%; chí mạng +15%, sát thương chí mạng +50%; đòn đầu vào quái đầy máu ×1,5 |
| 🔥 Pháp sư nguyên tố | C | phép +25%; hồi chiêu phép −10% |
| 👻 Triệu hồi sư (ẩn) | B | phép +10%; vật triệu hồi mạnh và ở lâu ×1,5 |
| 🌳 Kiếm thánh rừng (ẩn) | A | cận chiến và phép +20%; hồi máu ×1,2; +10 thủ |
| 🌙 Kẻ gác đêm (ẩn) | S | ban đêm +30% sát thương, nhận ít hơn 20% |
| 🌍 Người lữ hành vĩnh cửu (ẩn) | SSS | mọi sát thương +15%; chạy nhanh +10%; XP +10% |

- Vũ khí khởi đầu: Chiến binh, Kỹ sư, Sát thủ, Kiếm thánh Kiếm đá; Xạ thủ, Thợ săn Cung gỗ + mũi tên; Hộ vệ, Kẻ gác đêm Giáo; Druid, Thầy lang, Pháp sư, Triệu hồi sư Gậy gỗ.
- **Cuộn lớp rơi** (mỗi người góp sức): rương 2% (E 80%, D 20%), Chúa ổ 6% (E 30%, D 40%, C 30%), Chúa hầm ngục 6% + 1%/tầng (D, C), Hộ vệ cổ đại 20% (C); cộng tỉ lệ trong thưởng ổ quái. Cuộn Thợ săn, Thợ khai thác bán ở thương nhân thị trấn (800 xu).
- **Lớp ẩn** không có cuộn rơi. Bảng O hiện "❔ ???" và gợi ý; đủ điều kiện thì tự mở khóa, học 4 kỹ năng thường, cả server được báo.

| Lớp ẩn | Điều kiện |
|---|---|
| Triệu hồi sư | cấp 12, đã mở Druid, xuống tới tầng 5 hầm ngục |
| Kiếm thánh rừng | cấp 15, đã mở Chiến binh, tự đốn 1000 cây |
| Kẻ gác đêm | cấp 18, sống tới bình minh sau đêm trăng máu đã đứng ngoài mọi đất riêng ít nhất 90 giây |
| Người lữ hành vĩnh cửu | cấp 25, đã mở 4 lớp, đi bộ 50.000 ô, đã tới rừng, núi đá và đồng cỏ |

## 25. Chỉ số

- 5 chỉ số: 💪 STR, 💨 AGI, ❤️ VIT, 🔮 INT, ⚡ END. Tổng = chỉ số lớp theo cấp + điểm tự cộng (2 mỗi cấp, bảng O) + đồ. Đặt lại điểm miễn phí khi 10 giây không đánh nhau.

| Chỉ số | Mỗi điểm |
|---|---|
| STR | +1,5% sát thương cận chiến |
| AGI | +1,2% sát thương cung; chí mạng thêm tới 20%, đánh nhanh thêm tới 30%, chạy nhanh thêm tới 10% (giảm dần) |
| VIT | +2,5% máu tối đa |
| INT | +2% sát thương phép, +1,5% sức hồi máu; hồi chiêu kỹ năng phép nhanh thêm tới 25% |
| END | +2,5% thể lực tối đa, +2% tốc độ hồi thể lực, +0,5 thủ |

- Tốc độ đánh không nhanh hơn 45% thời gian gốc. Bảng O hiện **Lực chiến** để so sánh.

## 26. Bậc, thiên phú, vòng quay

- 8 bậc: **F, E, D, C, B, A, S, SSS**. Lớp, kỹ năng, thiên phú đều có bậc.
- **Vòng quay thiên phú:** mỗi nhân vật quay một lần sau khi chọn ngoại hình. Server lưu kết quả trước khi vòng quay chạy hình.

| F | E | D | C | B | A | S | SSS |
|---|---|---|---|---|---|---|---|
| 40% | 25% | 15% | 10% | 6% | 3% | 0,9% | 0,1% |

- Kết quả là một thiên phú ngẫu nhiên (42 loại) ở bậc đó, là **bậc gốc** (đặt lại không mất). Bậc A trở lên được báo lên chat.
- Hiệu ứng: bậc F = 1 cấp trong bảng dưới, E 2, D 3, C 4, B 5, A 6, S 7, SSS 8. Có giới hạn để không quá đà (hồi đòn còn ít nhất 55%, sát thương nhận ít nhất 40%, chạy nhanh tối đa +16%, giảm giá mua tối đa 30%…).
- **✨ Tinh hoa:** +3 mỗi cấp; Chúa ổ 2, Chúa hầm ngục 1 + ⌊tầng/3⌋, Hộ vệ cổ đại 5, ổ quái 1 + nguy hiểm.
- Học thiên phú mới (bậc F): 8 tinh hoa, cần đủ cấp. Nâng bậc: F→E 5, E→D 10, D→C 20, C→B 35, B→A 60. Tinh hoa chỉ nâng tới bậc A.
- Đặt lại (10 giây không đánh nhau): về bậc gốc, trả lại toàn bộ tinh hoa.

| Nhóm | Thiên phú (học từ cấp): mỗi cấp |
|---|---|
| ⚔️ Chiến đấu | 💪 Sức mạnh (1): +15% sát thương; 💨 Nhanh nhẹn (3): −8% hồi đòn; 🛡️ Da dày (5): −10% sát thương nhận; 🎯 Mắt tinh (3): +2% chí mạng; 🩸 Khát máu (6): hạ quái hồi 1% máu; 👑 Diệt boss (10): +5% lên boss |
| 🪓 Thu thập | 🪓 Tiều phu (1): +1 sức chặt; ⛏️ Thợ mỏ (1): +1 sức đập đá; 🍇 Hái lượm (3): +1 sức hái; 🎣 Ngư phủ (1): câu nhanh 8%; 🏖️ Thợ đào (1): +1 sức đào cát, sét; 🍀 Nhặt nhạnh (4): 3% thu gấp đôi |
| 💰 Chiến lợi phẩm | 🧰 Thính báu (2): thấy rương xa hơn 0,5 ô; 🦴 Lục lọi (3): rơi đồ +8%; 🟡 Nhặt xu (1): +10% xu; 📃 Duyên cuộn (8): cuộn kỹ năng ×1,1 |
| ❤️ Sinh tồn | ❤️ Sinh lực (1): +15 máu; 🍗 Bụng khỏe (1): −20% đói; ⚡ Bền bỉ (3): +25 thể lực, hồi +20%; ✨ Hồi phục (5): hồi máu +50%; 🐪 Lạc đà (1): −10% khát; 🦉 Cú đêm (3): −10% mệt; 🧊 Chịu rét (3): ấm hơn 1,5 °C khi lạnh; 🛡 Miễn dịch (5): −10% mắc bệnh |
| 🛠️ Chế tạo | ♻️ Tiết kiệm (3): 5% không mất nguyên liệu; ⚒️ Thợ rèn (5): −8% giá nâng cấp; 💎 Nghệ nhân (8): đồ chế dễ hiếm hơn; 🍳 Đầu bếp (1): công trình nấu, lọc, phơi nhanh 8% |
| 🧭 Thám hiểm | 👟 Lanh lẹ (4): +2% tốc độ; 🗝️ Mở khóa nhanh (2): mở rương nhanh 10%; ☂️ Chống ướt (2): −10% ướt; 📚 Ham học (6): +4% XP |
| 🌾 Trồng trọt | 🌱 Tay xanh (1): cây lớn nhanh 8%; 🧺 Bội thu (3): +10% sản lượng; 🌰 Giữ giống (2): +5% trả hạt; 💦 Tưới tiêu (4): tưới lâu hơn 15% |
| ⚖️ Buôn bán | 🏷️ Trả giá (2): mua rẻ hơn 3%; 💹 Thương nhân (4): bán đắt hơn 4%; 🏪 Sạp hàng (3): +1 đơn Chợ |
| 🏠 Nhà cửa | 🔨 Thợ mộc (1): −8% nguyên liệu xây; 🧰 Thợ sửa (3): −12% nguyên liệu sửa; 🗼 Kỹ sư (5): tháp canh +25% |

## 27. Kỹ năng

- Thanh kỹ năng 4 ô: **Q, Z, X, V** (ngắm theo con trỏ). Bảng kỹ năng phím **J**. Chỉ dùng được kỹ năng chung và kỹ năng của lớp đang dùng. Thanh chỉ chứa một tuyệt kỹ.
- Server kiểm tra: đã học, đủ cấp, trên thanh, hồi chiêu riêng và hồi chung 1 giây, thể lực, mũi tên, vũ khí đúng loại, tầm. Mỗi lần dùng tính như một đòn (hồi đòn, chậm người). Sát thương kỹ năng đi qua công thức chung.
- **📃 Cuộn kỹ năng:** dùng để học ở cấp 1 (cần lớp đã mở hoặc kỹ năng chung, đủ cấp mở; không đủ thì giữ cuộn). Cuộn của kỹ năng đã học đổi thành **🧩 Mảnh**: F 2, E 3, D 5, C 8, B 12, A 20, S 35, SSS 60.
- **Nâng kỹ năng** cấp 1 → 5 (bảng J, ở đâu cũng được): từ cấp L tốn mảnh (F 3, E 4, D 6, C 8, B 10, A 14, S 20, SSS 30) × L và 20 × L × bậc (F = 1 … SSS = 8) xu. Cấp 4–5: sát thương, hồi máu +12% mỗi cấp, hồi chiêu −8% mỗi cấp.
- **Chế cuộn:** đổi mảnh lấy cuộn tự chọn (kỹ năng chung hoặc lớp đã mở): F 10, E 15, D 25, C 40, B 60, A 100. Bậc S, SSS không chế được.
- Nhân vật mới biết sẵn **Lấy hơi**.

| Nguồn | Cuộn | Bậc cuộn | Mảnh |
|---|---|---|---|
| Quái thường | 0,8% | F 70%, E 30% | 4%: 1 |
| Quái tinh anh | 5% | D 50%, C 35%, B 15% | 40%: 1–2 |
| Quái vô địch | 15% | D 30%, C 40%, B 30% | 70%: 2–4 |
| Rương | 5% | F 30%, E 45%, D 25% | 25%: 1–2 |
| Chúa ổ | 30% | C 50%, B 35%, A 15% | 4–8 |
| Chúa hầm ngục | 25% + 2%/tầng | C 40%, B 38%, A 20%, S 2% | 3–6 |
| Hộ vệ cổ đại | 40% | A 80%, S 17%, SSS 3% | 10 |

- 60% cuộn rơi là kỹ năng chung hoặc của lớp mình đã mở. Cuộn bậc B trở lên được báo lên chat. Cuộn S, SSS gắn với nhân vật (không giao dịch, không bán).

| Lớp | Kỹ năng (bậc, cấp mở) |
|---|---|
| Chung | 🌬️ Lấy hơi (F, 2); 👁️ Tập trung (E, 6); 💚 Cấp cứu (D, 10) |
| Chiến binh | 💥 Trọng kích (F); 🌀 Lốc xoáy (E); 😡 Cuồng chiến (D); 🔨 Phá giáp (C); 🪓 Kết liễu (C); 🌋 Địa chấn (A, tuyệt kỹ) |
| Xạ thủ | ➶ Tên xuyên (F); 💨 Lộn tránh (E); 🎯 Mưa tên (D); 🎯 Dấu thợ săn (D); 🧨 Tên nổ (C); 🌧️ Bão tên (A, tuyệt kỹ) |
| Hộ vệ | 🛡️ Húc khiên (F); 😤 Khiêu khích (E); ✨ Hào quang hộ thể (D); 🧱 Tường sắt (C); 🔁 Phản đòn (C); 🏰 Thành lũy (A, tuyệt kỹ) |
| Druid | 🌸 Bùng nổ tự nhiên (F); 🌵 Gai độc (E); 🌱 Rễ trói (D); 💞 Vòng hồi phục (C); 🦉 Linh thú (C); 🌪️ Thịnh nộ thiên nhiên (A, tuyệt kỹ) |
| Thợ săn | 🕸️ Bẫy thú; 🏹 Tên tẩm độc; 🐕 Gọi chó săn; 🎯 Loạt tên; 🐺 Kẻ săn mồi đỉnh cao (tuyệt kỹ) |
| Thợ khai thác | 🪓 Bổ củi; ⛏️ Đào sâu; ⛰️ Ném đá; 🦶 Dậm đất; 🏔️ Lở núi (tuyệt kỹ) |
| Kỹ sư | 💣 Bom lửa; 🗼 Máy bắn tự động; ⚡ Bẫy điện; 🔩 Giáp gia cố; 💥 Pháo kích (tuyệt kỹ) |
| Thầy lang | 💗 Chữa thương; ✨ Thanh tẩy; ☁️ Khí độc; 💞 Vòng sinh mệnh; 🌟 Thánh địa (tuyệt kỹ) |
| Sát thủ | 🗡️ Đâm lén; 👤 Bước bóng; 🔪 Phi dao; 🧪 Tẩm độc; 💀 Vũ điệu tử thần (tuyệt kỹ) |
| Pháp sư nguyên tố | 🔥 Cầu lửa; ❄️ Băng giá; ⚡ Sét đánh; 🔰 Lá chắn nguyên tố; ☄️ Mưa thiên thạch (tuyệt kỹ) |
| Triệu hồi sư | 🐺 Sói linh hồn; 👻 Hồn tiễn; 🛡️ Khiên linh hồn; 💀 Gặt hồn; 👥 Đạo quân linh hồn (tuyệt kỹ) |
| Kiếm thánh rừng | 🍃 Kiếm lá; 🌳 Rừng ôm ấp; 🌿 Lốc gai; 🌲 Rễ cổ thụ; ⚔️ Phán quyết đại ngàn (tuyệt kỹ) |
| Kẻ gác đêm | 🌙 Trảm nguyệt; 🕯️ Canh đêm; 🌑 Săn trong bóng tối; 🏮 Đèn trấn yểm; 🌌 Đêm vĩnh hằng (tuyệt kỹ) |
| Người lữ hành vĩnh cửu | 👣 Đòn lữ khách; 🌬️ Bộ pháp gió; 🌠 Mưa sao; ⏳ Vô thời hạn; 🌍 Tận cùng thế giới (tuyệt kỹ) |

- Tuyệt kỹ mở ở cấp 15. Số liệu từng kỹ năng ở `shared/skills.ts`; bảng J hiện đủ.

## 28. Hiệu ứng trạng thái

| Hiệu ứng | Tác dụng |
|---|---|
| ☠️ Trúng độc, 🩸 Chảy máu, 🔥 Bỏng | mất máu mỗi giây, mỗi loại tối đa 3 nguồn; trên người chơi không làm tụt dưới 1 máu |
| 💫 Choáng | quái không đi, không đánh (boss: chậm 40%) |
| 🌱 Bị trói | quái không đi, vẫn đánh trong tầm |
| 🐌 Chậm | đi chậm, không dưới 35% tốc độ |
| 🎯 Bị đánh dấu, 😤 Bị khiêu khích | quái nhận thêm sát thương / chỉ đánh người khiêu khích |
| 💚 Hồi máu, 🛡️ Che chở, 🧱 Tường sắt, 😡 Cuồng nộ, 🔁 Phản đòn, 🦉 Linh thú, 💨 Né tránh, 👁️ Tập trung | có lợi, theo kỹ năng |

- **Giảm dần khống chế:** cùng nhóm (choáng + trói một nhóm, chậm riêng) lần 2 trong 12 giây còn 50%, lần 3 còn 25%, rồi miễn nhiễm tới hết 12 giây.
- Người chơi không bao giờ bị choáng hay trói bởi quái (thành chậm 50%).

## 29. Trang bị và độ hiếm

- 5 ô: **Vũ khí, Áo giáp, Găng tay, Giày, Áo khoác**. Chuột phải để mặc; bấm ô đang mặc để tháo.
- **Công:** +công % sát thương vào quái. **Thủ:** sát thương nhận × 100 / (100 + thủ).

| Bộ | Vũ khí | Áo giáp | Găng | Giày | Đủ 4 món |
|---|---|---|---|---|---|
| Thợ săn | 🔪 Dao săn công 10 | 🦺 Áo da thủ 10 | 🧤 công 4, thủ 4 | 🥾 thủ 6 | +5 công, +5 thủ |
| Tinh thạch | 🔨 Búa công 25 | 🥋 Giáp thủ 25 | 🥊 công 10, thủ 10 | 👟 thủ 15 | +10, +10 |
| Cổ vương | ⚜️ Trượng công 45 | 🛡️ Giáp thủ 45 | 🦾 công 18, thủ 18 | 👢 thủ 27 | +15, +15 |

| Món | Công thức |
|---|---|
| Dao săn / Áo da / Găng da / Ủng da | 8 gỗ 8 đá 6 sợi 10 xu / 20 sợi 6 gỗ 15 xu / 10 sợi 8 xu / 10 sợi 4 gỗ 8 xu |
| Búa / Giáp / Găng, Giày tinh thạch | 3 di vật 30 đá 10 gỗ 40 xu / 4 di vật 40 đá 50 xu / mỗi món 2 di vật 20 đá 30 xu; bàn chế tạo |
| Trượng / Giáp / Găng, Giày cổ vương | 10 di vật 150 xu / 12 di vật 150 xu / mỗi món 7 di vật 100 xu; bàn chế tạo |

- Trang bị chế một lần như dụng cụ, nâng cấp +1 → +5 (mục 5). Rơi từ Chúa hầm ngục, tinh anh, vô địch, ổ quái, rương.

| Độ hiếm | Màu | Chỉ số gốc × | Dòng phụ |
|---|---|---|---|
| Thường | xám | 1 | 0 |
| Tốt | xanh lá | 1,12 | 1 |
| Hiếm | xanh dương | 1,25 | 2 |
| Sử thi | tím | 1,4 | 2 (lớn hơn) |
| Huyền thoại | cam | 1,6 | 3 |
| Thần thoại | đỏ | 1,85 | 4 |

- Chỉ vũ khí (không tính rìu, cuốc) và trang bị có độ hiếm. Chế tạo: 70% Thường, 24% Tốt, 6% Hiếm; boss, tinh anh, ổ quái ra đồ hiếm hơn.
- Dòng phụ: +STR/AGI/VIT/INT/END, +% chí mạng, +% sát thương chí mạng, xuyên giáp, +% hồi máu, +Công, +Thủ; dòng hợp lớp dễ ra hơn.
- 💠 Đá rèn: "💠 Rèn lại" đổi ngẫu nhiên các dòng phụ (giữ món, độ hiếm, cấp nâng).

## 30. Phím điều khiển

| Phím | Việc |
|---|---|
| W A S D / mũi tên | Di chuyển (W đi lên màn hình) |
| Shift (giữ) | Chạy nhanh |
| Chuột trái / Space | Đánh, thu thập / đánh mục tiêu gần nhất |
| 1–6 | Chọn ô công cụ |
| F | Dùng đồ đang cầm (ăn, uống, thuốc, cuộn, câu cá, múc nước); không cầm gì dùng được mà sát hồ thì uống |
| E / chuột phải | Tương tác: Lõi nhà, công trình, rương, NPC, cầu gãy, ghi chép, cửa ổ, cổng hầm, cầu thang |
| R | Sửa công trình gần |
| I / Tab | Túi đồ |
| C | Chế tạo, Xây dựng, Nâng cấp |
| Q / Z / X / V | Kỹ năng ô 1–4 |
| J | Kỹ năng |
| T | Thiên phú |
| O | Nhân vật (lớp, chỉ số, ngoại hình) |
| L | Sổ nhiệm vụ phụ |
| N | Nhật ký |
| M | Bản đồ (góc màn hình luôn có minimap) |
| B | Cửa hàng thương nhân (đứng gần) |
| K | Chợ |
| P | Người chơi, giao dịch |
| G | Thị trấn |
| H | Hướng dẫn; 📰 Có gì mới đọc `CHANGELOG.md` |
| Enter | Chat (Tab đổi kênh: Tất cả, Chợ, Thành) |
| Con lăn chuột | Zoom 8–18 ô ngang |
| Esc | Đóng bảng |

- **Góc nhìn isometric:** thế giới vẽ chéo 45°; server và va chạm vẫn dùng tọa độ ô. Minimap và bản đồ xoay cho khớp. Chuột chỉ vào thân cây, thân quái là chọn đúng nó.
- **Cảnh báo bằng biểu tượng** trên HUD (rê chuột hoặc chạm để xem): bị săn, xác sống săn đêm, nhà bị tấn công, tường bị phá, boss gần, thiếu trạm chế tạo; viền đỏ khi nguy hiểm. Thông báo lỗi nhỏ, 2 giây, trùng thì gộp (×N), tối đa 3 cái.
- **Điện thoại và iPad** (`pointer: coarse`, ép bằng `localStorage.wso_touch` = `1` / `0`): khung phủ cả màn hình; joystick bên trái; nút ⚔ E F R 🏃 Q Z X bên phải; ☰ 🗺 🎒 💬 hàng trên; chạm = chuột trái, hai ngón = zoom, giữ lâu trong bảng = chuột phải. Minimap và menu phải ẩn.
- Chat dài tối đa 200 ký tự, 0,5 giây một tin.

## 31. Admin

- ⚙ Admin: đóng / mở thế giới, lưu ngay, kick, chuyển ngày / đêm, đặt ngày, gọi trăng máu, gọi boss, tặng vật phẩm (tối đa 9999, cả cuộn `sk_<kỹ năng>` và `skill_fragment`), mở cổng hầm ngục thử (20 phút, chỉ ngoài trời).
- Tài khoản: tạo, đổi biệt danh, đặt lại mật khẩu, chế độ đăng ký, mã mời, duyệt tài khoản chờ.
- Tiến trình người đang online: mở / bỏ lớp, đặt cấp kỹ năng, đặt bậc thiên phú, cộng / trừ tinh hoa, cho quay lại vòng quay, xem tóm tắt.
- Bản đồ: dọn ổ ngay, tới cửa ổ, mở hết bản đồ, dịch chuyển tới tọa độ.
- Lệnh `setLevel` (chỉ cho test tự động).
- **Reset thế giới** (gõ `RESET`, ô "Bản đồ mới" mặc định bật): chơi lại từ ngày 1 không cần tắt server. Mất mọi thứ trong thế giới; giữ tài khoản, mật khẩu, biệt danh, cài đặt. File cũ cất ở `data/backups/reset-world-<giờ>.json`.

## Đã bỏ

- Hàng rào, cấp nhà, giáp nhà, gia cố nhà: thay bằng Lõi nhà, đất riêng và tự xây.
- Màn sương ban đêm (yếu đi, nhận thêm sát thương ngoài rào).
- Luật không đánh xuyên hàng rào.
- "Đứng trong rào là có đủ trạm chế tạo": phải có trạm thật.
- Ổ quái mọc lại hôm sau mạnh hơn, cổng hầm ngục 20 phút sau khi diệt ổ.
- Rương báu ẩn 3 loại cũ: thay bằng 9 loại rương ngẫu nhiên.
- Vùng tài nguyên 3 loại quanh nhà trên bản đồ 192 × 192.
- Cửa hàng chung dùng ở đâu cũng được, giá cố định: thay bằng thương nhân có kho.
- Mảnh cổ vật và Tinh thạch: gộp thành Di vật.
- Đồ ăn hỏng ngẫu nhiên từng cái: thay bằng độ tươi theo chồng.
- Máu, đói, thể lực 10 × cấp: thay bằng máu, thể lực theo cấp và đói, khát cố định 100.
- Chết không mất đồ (vẫn đúng khi tắt permadeath).
- Admin tạo mọi tài khoản, thế giới đóng chờ admin mở, tự đóng khi admin thoát.
- Điểm thiên phú, điểm kỹ năng, thiên phú bẩm sinh +5, đổi lớp tốn xu.
- Khung chơi vuông cố định 9 × 9 ô, không zoom.
