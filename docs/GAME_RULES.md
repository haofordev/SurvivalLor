# Luật chơi Wood Survival Online

Toàn bộ luật chơi hiện hành, để người và Claude hiểu game mà không cần đọc code. Mọi con số do Claude chọn, người dùng chưa duyệt từng số.

- Nguồn sự thật luôn là code:
  - `shared/*.ts` (đặc biệt `constants.ts`, `data.ts`, `progression.ts`, `build.ts`, `buildRules.ts`, `claims.ts`, `survival.ts`, `freshness.ts`, `electric.ts`, `traders.ts`, `shop.ts`, `atlas.ts`, `events.ts`, `movement.ts`, `lifecycle.ts`, `combat.ts`, `power.ts`, `classes.ts`, `skills.ts`, `status.ts`, `rarity.ts`, `gear.ts`, `dungeon.ts`, `tiers.ts`, `scrolls.ts`, `trade.ts`, `equipment.ts`, `smithing.ts`, `stations.ts`, `crafting.ts`, `awakening.ts`, `milestones.ts`, `worldLevel.ts`, `npcAi.ts`, `wheel.ts`, `protection.ts`, `interiors.ts`);
  - các hằng số trong `server/src/*.ts`.
- Đổi luật hay số liệu trong code thì sửa file này cùng lúc. File này chỉ ghi luật đang chạy; lịch sử thay đổi ở `CHANGELOG.md` và `CLAUDE.md`.

## 1. Vòng chơi

1. Tạo tài khoản, chọn ngoại hình. Nhân vật mới là **Người sống sót**, chưa có lớp.
2. Nhân vật xuất hiện trước **ngôi nhà** của mình (do server đặt), với Rìu đá, Cuốc đá, 2 bình rỗng, 2 nước sạch, 4 quả mọng.
3. Ban ngày: thu thập, chế tạo, **tự xây** tường, cửa, công trình; đi khám phá bản đồ lớn, dọn ổ quái, buôn bán với thương nhân và người chơi.
4. Ban đêm (3 phút): **N xác sống đến phá nhà** vào đêm thứ N. Ra ngoài đất riêng ban đêm thì bị **xác sống săn**.
5. Cấp 5 thì **thức tỉnh**: chọn lớp cơ bản và quay vòng quay để nhận bậc lớp. Về sau tiến hóa lớp, rèn đồ 10 bậc, lên tới cấp 100.
6. Quái quanh nhà mạnh dần theo ngày, quái nơi xa mạnh theo nơi (mục 7). Ngày chia hết cho 3 là **Đêm trăng máu**.
7. **Chết là hết** (permadeath, mặc định bật): mất nhân vật, làm lại từ đầu, giữ tài khoản.
8. Chuỗi nhiệm vụ cốt truyện dẫn đường từ ngày 1 tới khi hạ boss Hộ vệ cổ đại.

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
| Máu | 40 + 10 × cấp tới cấp 30 (340), sau đó +5 mỗi cấp (cấp 100: 690), rồi + thiên phú, trang bị và nhân theo VIT |
| Thể lực | 40 + 5 × cấp tới cấp 30 (190), sau đó +2 mỗi cấp (cấp 100: 330), rồi + thiên phú và nhân theo END |
| Đói | luôn 100. Cạn trong 12 phút |
| Khát | luôn 100. Cạn trong 16 phút (mục 13) |
| Mệt mỏi | 100 = khỏe. Thức thì cạn trong 40 phút (mục 15) |
| Tốc độ | 3,5 ô/giây |
| Túi đồ | 24 ô (+4 đến +16 ô khi đeo Túi đeo, tối đa 40), 6 ô đầu là thanh công cụ (phím 5–0); 9 ô trang bị |

- Đồ ăn, đồ uống, thuốc hồi theo **phần trăm** mức tối đa, nên cấp nào cũng đáng như nhau.
- Hồi máu 0,5% máu tối đa mỗi giây khi đói trên một nửa và 5 giây không bị đánh.
- Đói hoặc khát = 0: mất 1% máu tối đa mỗi giây.
- Thể lực: mỗi đòn đánh hoặc thu thập tốn 1; đòn tụ lực tốn ×2 đến ×2,5; lộn né và đỡ đòn tốn theo % (mục 6). Tự hồi từ cạn tới đầy trong 60 giây, bắt đầu 1 giây sau lần dùng cuối. Ăn, uống hồi ngay.
- Đang vung vũ khí và 0,45 giây sau khi đòn trúng thì đi chậm (×0,35 đến ×0,85 tùy vũ khí); đang thu thập ×0,4, đỡ đòn ×0,5.
- **Chạy nhanh** (giữ Shift; cảm ứng: nút 🏃): nhanh ×1,35, tốn 7% thể lực tối đa mỗi giây (khoảng 14 giây). Cần ít nhất 5% thể lực để bắt đầu. Không hồi thể lực khi đang chạy.
- **Cấp tối đa 100.** XP để lên cấp kế: 40 + 25 × cấp, từ cấp 30 cộng thêm 1,5 × (cấp − 29)². Lên cấp: +3 tinh hoa; +2 điểm chỉ số (từ cấp 31: +1).

| Mốc cấp | Danh hiệu | Thưởng một lần | Mở khóa |
|---|---|---|---|
| 1 | Người sống sót | | |
| 5 | Người thức tỉnh | 20 xu | thức tỉnh lớp, vòng quay |
| 20 | Kẻ dày dạn | 5 tinh hoa, 150 xu, 1 di vật | |
| 40 | Cao thủ | 10 tinh hoa, 500 xu, 3 di vật | +2 điểm chỉ số |
| 60 | Tinh anh | 20 tinh hoa, 1.500 xu, 6 di vật | 2 tuyệt kỹ trên thanh, +3 điểm |
| 80 | Huyền thoại | 30 tinh hoa, 4.000 xu, 10 di vật | cấp kỹ năng tối đa +1 (không quá 8), +5 điểm |
| 100 | Bất diệt | 50 tinh hoa, 10.000 xu, 20 di vật | hào quang, đồ Thần khí, +10 điểm |

- Túi đầy thì thưởng mốc chờ tới khi có chỗ. Danh hiệu hiện trên đầu nhân vật từ cấp 20.

| Nguồn XP | XP |
|---|---|
| Mỗi đơn vị tài nguyên thu được | 1 |
| Chế tạo | 4 |
| Đặt một công trình | 2 |
| Sống tới bình minh | 20 + 10 × số ngày của đêm vừa qua |
| nhà bị trăng máu tấn công mà vẫn sống | 120 (+ 20 xu) |
| Nâng cấp đồ lên cấp L | 10 × L |
| Quái, boss, rương, ghi chép, ổ quái, sự kiện, nhiệm vụ | theo từng mục |

### Thời gian được bảo vệ

- Lúc màn hình đang bị che để chọn, nhân vật **không nhận sát thương**, quái không nhắm tới, đói, khát, mệt đứng yên. Chip "🛡️ Đang được bảo vệ" và vòng xanh dưới chân cho biết còn bao lâu.

| Lúc | Bao lâu |
|---|---|
| Tạo nhân vật (chọn ngoại hình), kể cả khi "Bắt đầu lại" | tới khi bấm Bắt đầu, rồi thêm 10 giây |
| Mở bảng thức tỉnh | tối đa 60 giây; hết giờ thì bảng đóng |
| Vòng quay (bậc lớp, thiên phú) | tới khi bấm Nhận hoặc Để sau, tối đa 60 giây, rồi thêm 5 giây |

- Mất ngay khi đánh, dùng kỹ năng, xây, mở rương, vào ổ hay hầm. Đang chọn mà đi lại thì cũng mất; trong 5–10 giây cuối thì đi lại được.
- Bảng thức tỉnh chỉ được bảo vệ khi đã 3 giây không đánh nhau, và 2 phút mới được một lần.

### Chết

- **Permadeath bật** (`config.json` `permadeath`, mặc định bật; biến môi trường `PERMADEATH=0/1` ghi đè):
  - Mất hết của nhân vật: cấp, đồ, trang bị, lớp, kỹ năng, thiên phú, tinh hoa, bản thiết kế, nhiệm vụ, ghi chép, bản đồ đã khám phá, phần thưởng ổ, cốt truyện.
  - Mọi công trình và nhà của người đó bị xóa, rời thị trấn, đơn ở Chợ mất.
  - Giữ: tài khoản, mật khẩu, biệt danh, quyền admin.
  - Màn hình chết: bị gì giết, sống được bao nhiêu ngày, cấp, số quái đã hạ, số đời và đời tốt nhất của tài khoản. Chat báo "💀 X đã chết ở ngày N (cấp L)".
  - "Bắt đầu lại": nhân vật mới hoàn toàn, chỗ nhà mới, chọn ngoại hình và quay vòng quay lại.
- **Permadeath tắt:** không mất đồ, hồi sinh trước cửa nhà mình, máu và thể lực đầy.

## 4. Thu thập và tài nguyên

| Nguồn | Cần | Cho |
|---|---|---|
| Cây | rìu | gỗ |
| Đá | cuốc | đá, 40% thêm sỏi |
| Mạch sắt, mạch đồng (đá núi) | cuốc | quặng sắt, quặng đồng |
| Bụi cây | gì cũng được | quả mọng, sợi, đôi khi hạt giống |
| Thảo dược, nấm, đống cát, mỏ sét | gì cũng được | thảo dược, nấm, cát, đất sét |

- **Thu thập tách hẳn khỏi đánh nhau:** đứng cạnh nguồn, giữ F. Nhân vật tự lấy dụng cụ tốt nhất còn dùng được trong túi, không cần cầm. Đánh không bao giờ trúng cây, đá; thu thập không bao giờ trúng quái. Đánh, lộn né hay đỡ đòn thì ngắt thu thập ngay.
- Mỗi đòn trừ "sức thu thập" máu của nguồn và cho bấy nhiêu tài nguyên. Túi không có rìu (cây) hay cuốc (đá) còn dùng được thì không chặt, đập được (không tốn thể lực).
- Sức thu thập: Rìu đá 3, Cuốc đá 3 (mạch quặng 1), Rìu sắt 5, Cuốc sắt 5 (mạch quặng 2); hái bằng gì cũng 1. Nâng cấp dụng cụ +1 mỗi cấp. Thiên phú cộng thêm.
- Rìu đá và Cuốc đá được phát miễn phí một lần (món đã có thì không phát).
- **Tài nguyên mọc lại:** server giữ số nguồn quanh mức ban đầu, thiếu thì mọc thêm ở chỗ ngẫu nhiên hợp địa hình, cách người chơi ít nhất 12 ô, ngoài đất riêng. Mỗi cái thiếu: bụi 15 phút, thảo dược, nấm, cát 20 phút, cây, sét 30 phút, đá 60 phút.
- Nguồn khác: vải (3 sợi), than (đốt gỗ ở lửa trại), da thú và xương (sói, nai), dây đồng (Lò rèn: 1 quặng đồng + 1 than → 2 dây), sắt vụn ⚙️, linh kiện điện tử 📟, can xăng ⛽ (rương thành phố, công nghiệp, cảnh sát; ổ nhà máy).

## 5. Vật phẩm và chế tạo

- Mọi vật phẩm cộng dồn tối đa **9999 mỗi ô**. Dụng cụ, vũ khí, trang bị không cộng dồn.
- **Bỏ đồ:** trong túi (I) chọn ô, nhập số lượng, bấm 🗑 Bỏ hai lần. Đồ mất hẳn.
- **Mọi món đều làm ở công trình** (bảng dưới): đứng trong 3 ô, bấm F. Không chế được gì từ túi hay bảng nhân vật. Đồ thường xong ngay (tới 50 lần một lượt), +4 XP; vũ khí, đồ mặc và thỏi kim loại mất vài giây (mục 29).
- **Dụng cụ chỉ chế được khi chưa có** (trong túi hoặc kho nhà). Vũ khí và trang bị (mục 29) rèn bao nhiêu cũng được, để trao đổi. Đồ tiêu hao chế bao nhiêu cũng được.

### Công trình chế tạo

| Công trình | Giá dựng | Cấp tối đa | Làm gì |
|---|---|---|---|
| 🛠️ Bàn chế tạo | 15 gỗ, 5 đá | 3 | dụng cụ đá, vải, băng gạc, bình rỗng, mọi đồ bậc 1; cấp 2: lều và dựng công trình điện; cấp 3: linh kiện điện tử |
| 🪑 Xưởng mộc | 30 gỗ, 10 đá, 5 sợi | 10 | cung, nỏ, mũi tên, cần câu; thuyền (cấp 3); dựng Tháp canh, thùng nước |
| ⚒️ Lò rèn | 40 đá, 10 đất sét, 20 gỗ, 10 than | 10 | nấu quặng, vũ khí cận chiến, áo giáp, khiên; rìu và cuốc sắt (cấp 3) |
| ✂️ Xưởng may | 20 gỗ, 5 đá, 5 vải | 10 | da thuộc, áo khoác, găng tay, giày |
| ⚗️ Phòng giả kim | 15 gỗ, 15 đá, 10 đất sét, 5 thảo dược | 5 | thuốc (mục 15), bình thuốc |
| 🍳 Bếp nấu | 20 đá, 8 đất sét, 15 gỗ | 5 | món ăn, đồ uống có hiệu ứng |
| 🔮 Bàn phù phép | 30 đá, 10 gỗ, 3 bột xương, 50 xu | 10 | vũ khí phép, đá rèn, đổi dòng phụ mọi món |
| 💎 Bàn kim hoàn | 20 gỗ, 20 đá, 3 thỏi đồng, 50 xu | 10 | nhẫn, dây chuyền |
| 🕯️ Tế đàn triệu hồi | 40 đá, 8 xương, 10 than, 50 xu | 5 | cuộn kỹ năng từ mảnh: cấp 1 bậc F, E; cấp 2 D; 3 C; 4 B; 5 A |

- Công trình 10 cấp làm được đồ có bậc bằng cấp của nó.
- **Nâng công trình** ngay trong bảng của nó: tốn đá, kim loại của bậc đó, xu và nguyên liệu riêng của nghề; bảng ghi đủ. Cần cấp nhân vật 4, 9, 18, 28, 38, 52, 66, 80, 95 cho cấp 2–10 (loại 5 cấp: 8, 18, 32, 50; Bàn chế tạo: 6, 15). Mỗi cấp +25% máu công trình.
- Phá thì trả lại một nửa, kể cả phần đã nâng.
- Dùng được công trình của mình và của thành viên cùng thị trấn.
- Bảng công trình có ô tìm, lọc theo loại, theo bậc, "Chỉ món làm được", và ghi rõ mọi lý do bị khóa. Muốn biết món nào làm ở đâu: phím C, thẻ "🔍 Làm ở đâu?".

### Dụng cụ

Vũ khí nằm ở mục 29.

| Món | Sát thương / hồi đòn | Khác | Công thức |
|---|---|---|---|
| Tay không | 5 / 0,5 giây | chí mạng 5% | |
| 🪓 Rìu đá | 8 / 0,6 | chặt cây 3 | 6 gỗ, 4 đá; Bàn chế tạo |
| ⛏️ Cuốc đá | 7 / 0,6 | đập đá 3 | 6 gỗ, 6 đá; Bàn chế tạo |
| 🪓 Rìu sắt | 11 / 0,55 | chặt cây 5 | 10 gỗ, 6 thỏi sắt, 2 thỏi đồng; Lò rèn cấp 3, nhân vật cấp 8 |
| ⛏️ Cuốc sắt | 10 / 0,55 | đập đá 5, quặng 2 | 10 gỗ, 7 thỏi sắt, 2 thỏi đồng; Lò rèn cấp 3, nhân vật cấp 8 |
| 🎣 Cần câu | 3 / 0,8 | câu cá | 6 gỗ, 8 sợi; Xưởng mộc hoặc Bàn chế tạo, bản thiết kế |
| ⛺ Lều | | ngủ ngoài trời | 10 gỗ, 8 vải, 2 da thú; Bàn chế tạo cấp 2, bản thiết kế |
| 🛶 Thuyền gỗ | | đi trên nước sâu | 60 gỗ, 20 sợi, 5 thỏi sắt, 6 sắt vụn; Xưởng mộc cấp 3, nhân vật cấp 8, bản thiết kế |

Đồ khác: Mũi tên ×10 (3 gỗ, 2 đá, 2 sợi; Xưởng mộc hoặc Bàn chế tạo), Mũi tên ×40 (6 gỗ, 1 thỏi đồng, 4 sợi; Xưởng mộc cấp 2), Băng gạc (6 sợi), Vải (3 sợi), Bình rỗng (2 đất sét), Linh kiện điện tử (4 dây đồng, 3 sắt vụn, 4 cát; Bàn chế tạo cấp 3, nhân vật cấp 15), 💠 Đá rèn (1 lõi người đá, 1 tinh chất bóng tối, 2 bột xương, 20 xu; Bàn phù phép).

### Bình thuốc

Làm ở Phòng giả kim, mỗi bình cần 1 nước sạch và trả lại bình rỗng khi uống. Mọi bình thuốc dùng chung **20 giây hồi**.

| Bình | Nguyên liệu | Phòng giả kim / nhân vật cấp | Tác dụng |
|---|---|---|---|
| 🍷 Bình máu | 5 thảo dược, 4 quả mọng | 2 / 8 | +45% máu |
| 🍹 Bình thể lực | 2 thảo dược, 4 nấm | 2 / 8 | +70% thể lực |
| 🍾 Bình cuồng nộ | 3 thảo dược, 1 túi độc, 2 bột xương | 3 / 18 | +12% sát thương, 2 phút |
| 🍼 Bình hộ thể | 3 thảo dược, 1 lõi người đá, 3 đất sét | 3 / 18 | nhận ít hơn 12%, 2 phút |
| 🍸 Bình tập trung | 4 thảo dược, 1 tinh chất bóng tối, 1 pha lê ma lực | 4 / 32 | +12% chí mạng, 2 phút |
| ⚱️ Tiên dược sinh mệnh | 10 thảo dược, 2 pha lê ma lực, 1 lõi người đá, 1 di vật (nước tinh khiết) | 5 / 50 | +60% máu, hết mọi bệnh, hồi 2% máu/giây trong 20 giây |

### Nâng cấp đồ

- Dụng cụ, vũ khí, trang bị nâng từ **+1 tới +5** **ở công trình làm ra món đó** (dụng cụ: Bàn chế tạo; áo khoác: Xưởng may; vũ khí, đồ mặc: công trình của loại đó, đủ cấp bậc), thẻ "⬆️ Nâng cấp & sửa đồ", hoặc nhờ thợ rèn NPC đang làm việc.
- Mỗi cấp: +20% sát thương gốc (trang bị: +20% công và thủ gốc); dụng cụ +1 sức thu thập.
- Giá lên cấp L: dụng cụ, áo khoác và đồ bậc 1 tốn 10·L gỗ, 10·L đá, 10·L xu, từ +4 thêm L − 3 di vật. Đồ bậc t từ 2: 10·L đá, 10·L·t xu, ⌈L/2⌉ nguyên liệu chính của bậc, từ +4 thêm (L − 3)·⌈t/3⌉ di vật. Thiên phú Thợ rèn giảm giá.
- Cấp nâng đi theo món đồ (đổi ô, cất kho, giao dịch đều giữ). Chợ không nhận đồ đã nâng cấp.

## 6. Chiến đấu

Luật ở đầu `shared/action.ts`; server `action.ts`, `gather.ts`; client `game/combat.ts`, `bindings.ts`. Mọi kết quả do server tính.

### Đòn đánh

- **Đánh theo hướng con trỏ, không tự chọn mục tiêu.** Một lần bấm một đòn; giữ để tụ lực. Chỉ đũa phép tự lặp khi giữ. Đang cầm dụng cụ hay đồ ăn mà bấm đánh thì tự rút vũ khí đầu tiên trên thanh công cụ.
- Mỗi đòn có ba đoạn: **vung** → **trúng** → **thu về**. Chỉ đoạn trúng gây sát thương, mỗi nhát trúng một con tối đa một lần. Đòn trượt vẫn tốn thể lực.
- Nhát kế tiếp trong 0,7 giây nối thành chuỗi đòn. Bấm sớm tối đa 0,25 giây thì đòn chờ rồi tự ra.
- Con đầu tiên trong nhát chém nhận đủ sát thương, các con khác ×0,6 (đâm xuyên, đòn kết và đòn tụ lực: đủ).
- Tên, đạn phép bay thẳng, trúng con đầu tiên trên đường; bị núi và tường của bản đồ chặn, bay qua cây và công trình người chơi xây. Cận chiến không bị tường chặn.
- **Phép nhắm vào một chỗ** không gây sát thương ngay: hoặc bay tới nơi (cầu lửa, 14 ô mỗi giây), hoặc rơi xuống sau 0,35–0,75 giây (thiên thạch, mưa băng), hoặc nổ lên sau 0,15–0,25 giây. Lúc trúng mới xét ai còn đứng trong vùng. Số liệu từng phép ở `shared/vfx.ts` và trường `vfx` của kỹ năng.

| Vũ khí | Chuỗi đòn | Vung (giây) | Tụ lực | Lộn né khi đang đánh |
|---|---|---|---|---|
| Kiếm | chém, chém ngược, xoay rộng | 0,12–0,16 | 0,55 giây: đâm ×1,9 | lúc nào cũng được |
| Đại kiếm | bổ, chém rộng | 0,28 | 1 giây (mục 29) | sau khi trúng |
| Rìu chiến | chém, bổ | 0,22–0,26 | 0,75 giây: bổ ×2 | sau khi trúng |
| Giáo | đâm, đâm, quét rộng | 0,16–0,2 | 0,65 giây: đâm ×1,8, đẩy 1,4 ô | lúc nào cũng được |
| Búa chiến | nện vòng tròn, quét | 0,34 | 0,9 giây: nện ×2 | sau khi trúng |
| Dao găm | đâm, đâm, chém chéo | 0,07–0,09 | 0,45 giây: ×2,1 | lúc nào cũng được |
| Song đao | chém, chém, chém chéo | 0,1–0,12 | 0,55 giây: xoay một vòng ×1,8 | lúc nào cũng được |
| Cung | bắn | 0,06 | 0,8 giây (mục 29) | lúc nào cũng được |
| Nỏ | bắn, nạp lâu | 0,12 | | lúc nào cũng được |
| Trượng phép, Thánh trượng, Ma thư | bắn phép | 0,16–0,18 | 0,8 giây: ×2 / ×1,8 / ×1,8 | lúc nào cũng được |
| Đũa phép | bắn liên tục | 0,07 | | lúc nào cũng được |

### Lộn né (phím Cách)

- Lộn 2,8 ô trong 0,3 giây theo hướng đang đi (đứng yên: theo hướng nhìn). 0,26 giây đầu không trúng đòn nào; sau đó 0,14 giây chưa làm gì được. Độc, bỏng đang có vẫn mất máu.
- Tốn 8% thể lực tối đa; lộn tiếp trong 1,6 giây thì tốn ×1,5 mỗi lần, cộng dồn 3 lần. Né trúng đòn đang đánh vào mình là **né hoàn hảo**: trả lại nửa thể lực.

### Đỡ đòn, phản đòn, lá chắn, ngắm (giữ chuột phải)

| Đang cầm | Đỡ được | Góc | Khung phản đòn (giây) |
|---|---|---|---|
| Khiên (với vũ khí một tay) | 80% | 150° | 0,2 |
| Kiếm | 55% | 110° | 0,24 |
| Đại kiếm | 65% | 130° | 0,16 |
| Rìu chiến | 50% | 100° | 0,14 |
| Giáo | 50% | 110° | 0,2 |
| Búa chiến | 60% | 110° | 0,12 |
| Dao găm | 25% | 90° | 0,28 |
| Song đao | 40% | 120° | 0,26 |
| Trượng, đũa, ma thư (lá chắn phép) | 35–55% | mọi phía | không |

- Mỗi đòn đỡ được tốn thể lực theo độ nặng của đòn. Hết thể lực là **vỡ thế đỡ**: loạng choạng 0,9 giây. Đòn nặng (vạch đỏ) lọt thêm 35%.
- **Phản đòn:** giơ lên đúng lúc bị đánh thì không mất máu, quái choáng 1,4 giây (boss mất 90 sức trụ), đòn kế tiếp trong 2,5 giây ×1,6. Giơ rồi hạ mà không chặn được gì thì hở 0,18 giây; mỗi lần phản đòn cách nhau ít nhất 0,7 giây.
- **Cung, nỏ:** giữ chuột phải để ngắm: tầm ×1,2, chí mạng +10%, đi chậm hơn. Trúng giữa thân quái là **điểm yếu** ×1,25.
- Tay không và dụng cụ không đỡ được. Lúc đó chuột phải là tương tác.

### Choáng quái và vạch báo đòn

- Mỗi đòn trừ **sức trụ** của quái (thường 36, tinh anh 80, vô địch 120, boss 420; con to nhiều hơn). Hết thì quái loạng choạng 0,7 giây và hỏng đòn đang gồng; boss gục 2,2 giây và nhận thêm 25% sát thương. Sức trụ đầy lại sau 4 giây không bị đánh.
- **Quái báo trước mọi đòn** bằng vùng trên mặt đất: vàng cam là đòn thường, đỏ viền dày là đòn nặng, lóe trắng là sắp trúng. Quái nhanh gồng 0,42 giây, thường 0,55, quái đánh liền hai nhát 0,5, quái to 0,85, boss 0,7. Hướng đánh khóa lại giữa chừng, nên bước sang bên là né được; ai đứng trong vùng đều trúng.
- Mọi đòn kỹ năng lớn của quái và boss báo trước bằng **vòng đỏ**. Kỹ năng boss đã báo thì chỉ ngắt được khi đánh gục boss.
- Người chơi không bị quái làm choáng, trừ khi vỡ thế đỡ. Quái đẩy nhau, không chồng lên nhau.

### Công thức

- **Công thức sát thương** (`shared/combat.ts`, mỗi hệ số nhân đúng một lần): vũ khí × độ hiếm × cấp nâng × thiên phú Sức mạnh × lớp và chỉ số theo loại (cận chiến / tầm xa / phép) × Công trang bị × kỹ năng × hiệu ứng × giáp quái × chí mạng, làm tròn, tối thiểu 1.
- **Chí mạng:** theo vũ khí (5–12%) + AGI + kỹ năng + thiên phú, tối đa 60%; chí mạng ×1,75.
- **Giáp quái:** sát thương × 100 / (100 + giáp − xuyên giáp).
- **Sát thương nhận vào:** đòn quái × Da dày × nội tại lớp × 100 / (100 + thủ) × hiệu ứng bảo vệ. Một đòn quái lấy tối đa **60%** máu tối đa (boss 85%). Mọi hiệu ứng giảm sát thương cộng lại vẫn để lọt ít nhất 30%.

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

### Cấp quái theo nơi

- **Quanh nhà:** trong 30 ô của nhà hoặc khu dân cư, và mọi quái tìm tới người hay nhà (phá nhà, trăng máu, săn đêm, săn ngày 1–2, tấn công làng), mạnh theo ngày (bảng dưới), tương đương cấp 7 là cùng.
- **Ngoài 30 ô:** cấp = 2 + 0,4 × số ô + vùng (ven sông 1, hoang dã 4, núi 10, thành phố 18), tối đa 60. Không bao giờ yếu hơn quái quanh nhà cùng ngày.
- **Ổ quái** nguy hiểm 1–5: cấp 4, 11, 25, 42, 62. **Hầm ngục** nguy hiểm 1–5, tầng 1 → 10: cấp 8–20, 18–34, 32–50, 48–70, 68–100.
- Boss du hành: cấp trung bình của người chơi + 2 (4–75). Hộ vệ cổ đại: cấp 50.
- Máu và sát thương có đường cong riêng theo cấp (`LEVEL_HP`, `LEVEL_DAMAGE` trong `shared/worldLevel.ts`). Mốc cân bằng khi quái bằng cấp mình: quái thường 3–6 giây, tinh anh 12–25 giây, Chúa ổ đánh một mình 60–150 giây, chịu được 6–12 đòn.
- **XP hạ quái:** +1,5% mỗi cấp quái trên 10 (tính tối đa cấp mình + 8); quái thấp hơn mình quá 10 cấp thì −5% mỗi cấp, còn ít nhất 10%.
- **Đồ rơi** theo cấp nơi đó, tối đa cấp mình + 10.

### Mạnh dần theo ngày (quanh nhà)

`d = ngày − 1`. Đường cong có trần (`MONSTER_SCALING`): đầu + nhanh × min(d, mốc) + chậm × (d − mốc), không quá trần.

| Sinh lúc | Máu | Sát thương |
|---|---|---|
| Đêm | 1 + 0,25·d tới mốc 6, rồi +0,12/ngày, trần ×5 | 1,15 + 0,2·d tới mốc 6, rồi +0,08, trần ×3,5 |
| Ngày | 1 + 0,08·d tới mốc 8, rồi +0,05, trần ×3 | 1 + 0,08·d tới mốc 8, rồi +0,04, trần ×2,2 |


### Tinh anh và vô địch

| Bậc | Máu | Sát thương | Tốc độ | Thuộc tính đặc biệt | XP | Rơi trang bị |
|---|---|---|---|---|---|---|
| Tinh anh (viền xanh) | ×2,2 | ×1,35 | ×1,08 | 1 | ×3 | 20% |
| Vô địch (viền cam) | ×4 | ×1,7 | ×1,12 | 2 | ×6 | 60% |

- Tỉ lệ tinh anh 2% ngày 1, +1,2% mỗi ngày (+1,5% mỗi tầng hầm), tối đa 22%; vô địch từ ngày 4 (hoặc tầng 3), tối đa 6%. Không bao giờ: boss, quân gọi, quái phá nhà, quái săn ngày 1–2.
- Thuộc tính: 💨 Nhanh +30% tốc độ, 🛡️ Bọc giáp +40 giáp, 🧛 Hút máu 30%, ☠️ Có độc 40%, ⚡ Điên cuồng đánh nhanh hơn 40%, 💚 Tự hồi 2%/giây.
- **Lao tới của tinh anh / vô địch cận chiến:** mỗi 7 giây, khi mục tiêu cách 3–7 ô, đánh dấu chỗ mục tiêu (vòng r 1,2), gồng 0,6 giây rồi lao 8 ô/giây (tối đa 5 ô); ai trong vòng trúng một đòn.
- Mỗi con có **cấp** trên bảng tên (thêm +2 tinh anh, +4 vô địch).

### Tốc độ và bỏ đuổi

- Ngoài trời mọi quái thường chạy tối đa 4,4 ô/giây, chậm hơn người đang chạy nhanh (4,725), nên luôn chạy thoát được.
- Trong hầm ngục và ổ quái: quái thường tối đa 3,2 ô/giây. Đuổi một người 10 giây mà không với tới thì bỏ cuộc, lờ người đó 6 giây và về chỗ cũ. Boss không bị giới hạn.

### Quái theo vùng, hệ, hành vi (bestiary)

- 54 loại quái mới (`shared/bestiaryMonsters.ts`): mỗi vùng vòng ngoài sinh quái của riêng nó (`ZONE_FAUNA`, có loại chỉ ngày hoặc chỉ đêm); vùng khởi đầu thêm lợn rừng, sói rừng, nhện độc, yêu tinh, nấm (`START_FAUNA`, theo `minDay`). Ổ quái trong vùng: 75% lính là quái vùng; hầm dưới ổ trong vùng cũng vậy.
- **Hệ:** mỗi đòn của người chơi có một hệ (vật lý, lửa, băng, sét, thánh, bóng tối, độc, tự nhiên): kỹ năng theo hiệu ứng của nó, vũ khí thường vật lý (trượng phép luân phiên lửa / băng / sét, thánh trượng thánh, ma thư bóng tối, đũa sét), quân triệu hồi theo dáng của nó, bỏng = lửa, độc = độc, nguyền = bóng tối. Mỗi quái có kháng / yếu (×0 miễn nhiễm … ×1,7), nhân một lần trong công thức sát thương; số bay lên ghi "yếu" / "kháng" / "miễn nhiễm".
- **Hành vi mới:** trung lập (không đánh tới khi bị đánh, hoặc có người đứng sát 2 ô trong 3 giây; giận 20 giây), bầy (sinh theo đàn, đánh một con cả đàn trong 8 ô lao vào, mỗi con cùng đàn +10% sát thương, tối đa +30%; vùng khởi đầu đàn tối đa 1 + ⌊ngày/2⌋ con), hồi máu cho đồng đội (vòng xanh báo trước 0,8 giây), tách đôi khi chết, đào đất (ẩn dưới đất không đánh được, trồi lên dưới chân mục tiêu với vòng đỏ báo trước), húc (vạch đỏ 0,8 giây rồi lao, đẩy lùi 1,4 ô, đâm tường thì choáng 1 giây), tự hồi máu (một đòn lửa làm ngưng 4 giây), khiên trước mặt (đánh từ sau mạnh hơn), cướp xu (đánh trúng có thể lấy xu, máu thấp thì chạy trốn 15 giây; hạ nó trả lại xu), mạnh hơn ×1,25 ban đêm, nổ khi chết (vòng đỏ báo trước).
- **Yêu tinh kho báu** (hiếm, báo chat cho người trong 40 ô): chạy trốn, không đánh, biến mất sau 40 giây; hạ được thì 60 + 4 × cấp xu và một món trang bị (độ hiếm như đồ quái vô địch).
- **Chúa vùng** mỗi vùng một loại riêng với kỹ năng riêng (rễ trói, lở đá, ba đầu cắn + phun độc, hơi thở băng + bay lên, khiên cát + bão cát, xúc tu, mưa dung nham, hộp hồn + bóng tối bùng nổ, sao rơi). Chúa vùng đầm lầy (hydra) tự hồi trừ khi bị lửa. Chúa vùng bóng tối (lich): từ giai đoạn 2 dựng Hộp hồn, còn nó thì chịu 10% sát thương.
- **Rồng Pha Lê** (boss thế giới): cấp 100, đi lại giữa các đảo trời, báo chat khi xuất hiện và khi bị hạ, sống lại sau 60 phút; thưởng như Chúa vùng trời + 400 xu, 3 di vật, 5 tinh hoa, một món đồ bậc cao nhất.
- **Bóng ma thử thách:** mỗi đêm (sau 15% đêm) một con tìm tới mỗi người còn thử thách tiến hóa "hạ boss" hoặc "hạ tinh anh" chưa xong, cùng cấp người đó, chỉ đánh người đó, tan lúc bình minh. Hạ nó: +1 boss, +1 tinh anh cho thử thách, +100 thông thạo.

### Sinh quái

- Quái tự nhiên chọn loại theo vùng của ô và theo ngày / đêm. Ban ngày tối đa ⌈1,5 × số người chơi⌉ con.
- Ban đêm quái sinh quanh mỗi người, cách 14–20 ô, tối đa min(10, 2 + ngày) con quanh mỗi người (gấp đôi khi trăng máu).
- **Quanh nhà ban đêm yên tĩnh:** trong bán kính 9 + 25 ô của bất kỳ nhà nào không có quái vãng lai ban đêm; quái đêm ở nhà chỉ là quái phá nhà.
- Xác sống bị nắng đốt 10 máu/giây (trừ quái ổ, quân gọi, quái sự kiện). Quái cách mọi người hơn 50 ô thì biến mất (trừ quái sự kiện, quái trăng máu).

## 8. Đêm, quái phá nhà, quái săn

- **Quái phá nhà:** đêm N có N xác sống (tối đa 10) đi tới nhà, rải đều từ 5% tới 55% của đêm, sinh cách 16–22 ô. Chỉ nhắm nhà có chủ hoặc thành viên thị trấn **đang ở ngoài trời hoặc trong một ngôi nhà lúc đợt quái ra**.
  - Gặp tường, cửa chắn đường thì đánh nó: sát thương công trình = đòn quái × 1,5 (khổng lồ ×2 nữa). Mỗi con tối đa **15 đòn** vào công trình rồi bỏ đi (biến mất sau 20 giây hoặc khi xa 20 ô).
  - Chủ nhà ở gần thì nó đánh người trước. Công trình về 0 máu thì mất. Nhà không bao giờ bị phá hẳn, nhưng từ 40% máu trở xuống thì quái vào được trong nhà nếu có người (mục 9).
  - Mũi tên đỏ "⚔ N m" ở mép màn hình chỉ hướng quái đang nhắm nhà mình; dấu ⚔▼ trên đầu khi thấy nó.
- **Chủ đã thoát game:** quái đã ra vẫn đánh tiếp, nhưng không làm công trình tụt dưới **25%** máu tối đa và không phá được gì. Tháp, bẫy vẫn hoạt động.
- **Báo cáo đêm:** bình minh, chủ nhà nhận "🛡️ Báo cáo đêm N" (loại quái, số đòn, công trình hư, bị phá, quái bị hạ và ai hạ). Đang offline thì nhận khi vào lại; giữ tối đa 3 báo cáo.
- **Đêm trăng máu** (ngày 3, 6, 9…): 3 đợt (đầu đêm, 30%, 60%), mỗi đợt max(2, ⌈ngày/3⌉) xác sống, thêm 1 khổng lồ từ ngày 6. Sáng hôm sau chủ nhà và thành viên đang online được 120 XP + 20 xu.
- **Xác sống săn đêm:** ban đêm đứng ngoài mọi đất riêng thì:
  - mọi quái vãng lai trong 20 ô lao theo;
  - cứ 4 giây một xác sống xuất hiện cách 10–14 ô và đuổi, tối đa 2 + ⌊ngày/3⌋ con mỗi lần ra (tối đa 5); về đất riêng 20 giây thì tính lại;
  - chạy về nhà không thoát: chúng thành quái phá nhà của nhà đó (15 đòn rồi đi);
  - bình minh thì thôi đuổi và cháy nắng.
- **Ngày 1–2:** vùng an toàn bán kính **10 ô** quanh nhà mình (vòng đỏ trên bản đồ).
  - Ra ngoài thì mọi quái trong 20 ô lao theo, và cứ 4 giây một quái săn xuất hiện cách 10–14 ô, tối đa 2 + ngày con mỗi lần ra.
  - Ban ngày, chạy vào vòng đỏ là thoát; trong vòng không quái nào đánh mình (trừ quái phá nhà). Ban đêm quái săn theo về nhà và đánh công trình.
  - Sang ngày 3 hết vùng an toàn và hết bị săn ban ngày.
- **Ngủ qua đêm:** đêm trôi nhanh ×4 khi mọi người đang online trong thế giới đều ngủ, trừ đêm trăng máu.

## 9. Nhà, đất riêng, xây dựng

Luật ở đầu `shared/interiors.ts`; server `rooms.ts`, `playerHouse.ts`.

### Nhà

- Mỗi người một **ngôi nhà** 🏠 có bên trong, do server đặt ở chỗ ngẫu nhiên (cách nhà khác ít nhất 56 ô, cách mép 12 ô, mỗi nhà có ít nhất 2 ổ quái trong 45 ô). Vỏ nhà 5 × 4 ô, cửa ở giữa mặt nam. Không bao giờ bị phá hẳn.
- **Ra vào:** đứng trước cửa bấm F. Trong nhà là bản đồ riêng: không mưa gió, ấm, không bị xác sống săn đêm; không thu thập, câu cá hay uống nước hồ được. Ở trong nhà vẫn tính là đang ở nhà.
- Thoát game, server khởi động lại hay hồi sinh (khi tắt permadeath) đều đứng trước cửa nhà.
- Có sẵn **🧰 Kho nhà** 24 ô (dời chỗ được, không bỏ được) và một giường.
- **Nâng cấp nhà** ở cửa hoặc trong nhà. Bên trong rộng thêm, đồ đang đặt giữ nguyên chỗ:

| Cấp | Tên | Máu | Cấp nhân vật | Giá | Thêm |
|---|---|---|---|---|---|
| 1 | Lều gỗ | 600 | 1 | | một phòng 7 × 5 |
| 2 | Nhà gỗ nhỏ | 850 | 4 | 60 gỗ, 30 đá, 20 sợi | phòng chính 9 × 7 |
| 3 | Nhà gỗ | 1200 | 9 | 140 gỗ, 90 đá, 6 thỏi đồng, 80 xu | phòng phía tây |
| 4 | Nhà gạch | 1700 | 16 | 200 gỗ, 200 đá, 60 đất sét, 12 thỏi sắt, 250 xu | phòng phía đông |
| 5 | Nhà hai tầng | 2400 | 26 | 320 gỗ, 260 đá, 20 thỏi sắt, 8 thỏi thép, 700 xu | tầng hai |
| 6 | Nhà lớn | 3300 | 38 | 420 gỗ, 380 đá, 20 thỏi thép, 8 tấm thép dày, 1.500 xu | phòng phía bắc, tầng hai rộng thêm |
| 7 | Dinh thự | 4500 | 52 | 550 gỗ, 520 đá, 12 thỏi phù phép, 3.500 xu, 4 di vật | tầng hai đủ ba phòng |
| 8 | Lâu đài nhỏ | 6000 | 68 | 700 gỗ, 800 đá, 12 thỏi cổ đại, 8.000 xu, 10 di vật | tầng hầm |

- **Quái phá nhà:** chúng đập nhà như công trình khác. Máu nhà từ 40% trở xuống là **vỡ cửa**: nếu có người trong nhà, tối đa 4 con vào tầng trệt trong 45 giây (chỉ đánh người, không phá đồ; lên tầng hai là an toàn); không có ai thì chúng bỏ đi. Chủ vắng mặt thì nhà không tụt tới mức vỡ cửa.
- **Sửa nhà:** R ở cửa hoặc trong nhà, 6 gỗ + 4 đá mỗi 100 máu. Không tự hồi.
- **Khách** (bảng Nhà → khách): cho từng người một quyền: xem nhà (`visit`), dùng đồ (`use`: công trình, rương, giường, sửa nhà), xếp đồ (`build`: đặt, dời đồ, xây trên đất riêng). Đồ khách đặt thuộc chủ nhà. Bỏ quyền xem nhà thì người đó được đưa ra ngoài. Thành viên thị trấn có sẵn quyền dùng đồ, chủ tắt được. Chủ offline vẫn vào thăm được.
- **Đất riêng** bán kính 9 ô quanh nhà: người khác (không cùng thị trấn, không có quyền xếp đồ) không xây được ở đó.

### Trong nhà và ngoài trời

- **Chỉ trong nhà:** nội thất, rương, giường, 9 công trình chế tạo, bộ lọc nước, nồi đun, máy lọc, hũ sành, thùng đá, tủ lạnh, ắc quy.
- **Chỉ ngoài trời:** sàn, tường, cửa, tháp canh, bẫy, lửa trại, chuồng gà, giếng, thùng hứng mưa, luống đất, giàn phơi, thùng ủ phân, máy phát, pin mặt trời.
- **Cả hai:** đuốc, thùng chứa nước.
- Cấp nhà cần có: Xưởng mộc, Xưởng may, Phòng giả kim, Lò rèn, Máy lọc tiên tiến, Tủ lạnh cấp 2; Bàn kim hoàn, Bàn phù phép cấp 3; Tế đàn triệu hồi cấp 4.
- Đặt trong nhà: R xoay, bấm X hai lần để thu lại (công trình sinh tồn trả đủ, còn lại trả một nửa). Không được chắn cửa, cầu thang hay lối tới món đồ khác. Dời đồ thì giữ cấp và đồ bên trong. Đồ trong nhà không bị phá. Đồ còn chứa thứ gì thì không thu lại được.
- Điện nối từ ngoài vào nhà (nhà tính như một điểm của mạng điện).

| Nội thất | Giá | Ghi chú |
|---|---|---|
| 🍽️ Bàn gỗ / 💺 Ghế gỗ | 10 gỗ / 5 gỗ | |
| 🟥 Thảm | 4 vải, 6 sợi | |
| 🏮 Đèn dầu | 1 thỏi đồng, 1 vải, 2 gỗ | sáng |
| 🗄️ Kệ gỗ | 12 gỗ | kho 8 ô |
| 👕 Tủ quần áo | 24 gỗ | kho 16 ô |
| ⚔️ Giá vũ khí | 14 gỗ, 1 thỏi sắt | kho 6 ô |
| 🛡️ Giá áo giáp | 10 gỗ, 2 da thuộc | kho 6 ô |
| 📚 Tủ sách | 18 gỗ, 6 sợi | |
| 🌿 Chậu cây | 3 đất sét, 1 thảo dược | |
| 🖼️ Tranh treo tường | 3 gỗ, 2 vải, 4 quả mọng | |
| 🔥 Lò sưởi | 30 đá, 10 đất sét | sáng, sưởi ấm |
| 🦌 Đầu thú treo tường | 4 da thú, 6 xương, 4 gỗ | |

- **🐔 Chuồng gà** (30 gỗ, 12 sợi, ngoài trời): 1 quả mọng (40 giây), cà rốt hoặc khoai (30 giây) → 1 🥚 Trứng.

### Xây dựng

- Bảng Xây dựng (C). Đặt trong 5 ô quanh mình, một ô một công trình. Tối đa **400 công trình** mỗi người. Thiên phú Thợ mộc giảm nguyên liệu.
- **Không xây được:**
  - trên đường, vỉa hè, cầu, cầu gãy, nước nông, nước, núi, trong tòa nhà đổ nát, trên nhà hay chắn trước cửa nhà;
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
| Công trình chế tạo | mục 5 | 120–300 | nâng cấp được |
| 📦 Rương | 20 gỗ | 200 | 12 ô |
| 🛏️ Giường | 12 gỗ, 10 sợi | 100 | trong nhà; để ngủ |
| 📌 Bẫy gai | 10 gỗ, 4 đá | 120 | 15 sát thương quái giẫm lên |
| 🗼 Tháp canh | 40 gỗ, 30 đá, 6 quặng sắt | 400 | cần đứng gần Xưởng mộc khi dựng; bắn quái trong 7 ô, 10 sát thương mỗi giây (Kỹ sư +25%) |

- Công trình sinh tồn, kho, điện ở mục 14, 16, 17.

## 10. Thị trấn

- Lập thị trấn cần **nhân vật cấp 3**. Tên 3–20 ký tự. Tối đa 12 thành viên.
- Thị trưởng mời người đang online (lời mời hết hạn sau 2 phút) và đuổi được thành viên. Thị trưởng rời thì người vào sớm nhất lên thay. Hết người thì giải tán.
- Quyền lợi: kênh chat Thành; mở kho nhà và dùng công trình của nhau; xây trên đất riêng của nhau; chung mạng điện; chung sương mù bản đồ; được tính là người canh nhà của nhau (quái phá nhà, trăng máu).

## 10a. Tổ đội

Luật ở đầu `shared/party.ts`; server `party.ts`, `partyQuests.ts`, `kills.ts`, `share.ts`.

- **Lập tổ đội:** phím P, thẻ Tổ đội; mời từ danh sách người chơi, ở đâu cũng được. Tối đa **5 người**, lời mời hết hạn sau 60 giây. Trưởng nhóm đuổi người, giao quyền, chọn cách chia đồ. Mất mạng thì giữ chỗ 5 phút (quyền trưởng nhóm chuyển ngay). Còn một người thì tan. Không lưu: khởi động lại server là mất tổ đội và nhiệm vụ nhóm đang làm.
- **Ở cùng nhau** = cùng bản đồ, cách nhau dưới 40 ô, còn sống.
  - XP và thông thạo mỗi lần hạ quái, tính theo cấp từng người: 2 người mỗi người 70%, 3 người 58%, 4 người 51%, 5 người 46%.
  - Quái hạ được tính nhiệm vụ cho mọi người ở cùng nhau. Cuộn, thử thách tiến hóa, thiên phú khi hạ quái vẫn của người hạ.
  - Chia đồ: "Ai hạ người đó nhặt" hoặc "Chia lần lượt" (túi đầy thì tới người kế).
  - Boss, ổ, hầm, sự kiện: cả nhóm cộng sát thương để đạt mức 5%; ai có đánh, chữa, che chắn hoặc bị đánh trong 30 giây cuối đều được thưởng.
  - Nơi một người tìm thấy thì cả nhóm biết. Vùng bản đồ đi cùng nhau được mở cho mọi người.
- Chat kênh Tổ đội. Đồng đội hiện ở khung bên trái, trên bản đồ, và mũi tên ở mép màn hình.
- **Nhiệm vụ nhóm:** 3 lời mời mỗi ngày (săn quái, săn tinh anh, dọn ổ, hạ chúa vùng, gom tài nguyên), cần ít nhất 2 người đang online để bắt đầu, mỗi lúc một nhiệm vụ, hạn 3 ngày. Ai góp ít nhất 30% của một phần chia đều thì được thưởng theo cấp mình, tối đa 3 lần mỗi ngày. Nhận rồi bỏ thì hôm đó không nhận lại được. Chết thì giữ chỗ trong nhóm nhưng mất phần đã góp.
- **Chia sẻ từng công trình** (công trình chế tạo, kho, giường, bếp, nước, chuồng, ruộng): theo quyền nhà (mặc định), chỉ mình tôi, thêm tổ đội, hoặc mọi người; cộng tối đa 20 khách riêng. Người được dùng không phá, dời hay chia sẻ lại được, nhưng nâng cấp công trình chế tạo thì được. "Chỉ mình tôi" mạnh hơn quyền nhà.
- **Góp nguyên liệu:** nhà và công trình chế tạo có quỹ cho cấp kế tiếp; ai được dùng thì góp được. Nâng cấp lấy từ quỹ trước rồi mới tới túi. Góp cho người khác được ⌈số món / 4⌉ XP (xu không tính). Không lấy lại được; phá công trình thì trả nửa quỹ cho chủ.

## 11. Chợ, thương nhân, giao dịch

### Thương nhân (NPC)

- Cửa hàng (phím **B**) chỉ mở được khi đứng gần thương nhân (khoảng 2,5 ô) ở làng, trại, thị trấn.
- Mỗi thương nhân có **kho riêng**: hàng chung + hàng theo vùng của nơi đó (thị trấn có thêm hàng thành phố, gồm bản thiết kế và Cuộn tiến hóa II giá 800 xu).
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

- Phím **P** mở danh sách người chơi (online trước, có cấp, thị trấn, có nhà chưa, khoảng cách). Bấm "🤝 Giao dịch" để mời; ở đâu cũng được.
- Lời mời hết hạn sau 30 giây. Mỗi bên đưa tối đa 8 loại, cả xu và đồ nâng cấp (giữ cấp, độ hiếm, dòng phụ).
- Đồ ở lại trong túi tới lúc đổi. Đổi đồ thì cả hai mất "Sẵn sàng". Server chỉ nhận "Sẵn sàng" cho đúng phần đồ đã thấy (chống tráo giây cuối).
- Hủy khi đóng bảng, Esc, rời game, thế giới đóng, đổi bản đồ, hoặc 5 phút không thay đổi.

## 12. Tiền tệ và đồ hiếm

| Món | Dùng để |
|---|---|
| 🟡 Xu | mua của thương nhân, nâng cấp, chế trang bị, nâng kỹ năng, thầy thuốc, trinh sát |
| 💎 Di vật | nâng cấp +4/+5, thỏi cổ đại và đồ từ bậc 7, nâng công trình chế tạo cấp cao, Tiên dược sinh mệnh, tiến hóa lớp, Máy lọc tiên tiến |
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
| Xiên nướng | 32 | máu 12, thể lực 30 | 180 |
| Trứng / Trứng chiên | 6 / 28 | trứng đau bụng 10%; trứng chiên: máu 10, thể lực 25 | 180 |
| Nước quả | 4 | khát 35, thể lực 30 | 180 |
| Trà thảo dược | | khát 35, thể lực 20, máu 8, hết đau bụng | không hỏng |
| Món hầm thợ săn | 48 | máu 22, thể lực 45, khát 10, No đủ chất 10 phút | 180 |
| Bánh cuốn cay | 35 | máu 10, thể lực 40, khát −5, +6% sát thương 5 phút | 180 |
| Đại tiệc | 100 | máu 50, thể lực 100, khát 30, No đủ chất 20 phút | 270 |
| Thịt khô | 20 | máu 5, khát −5 | không hỏng |
| Cá hun khói | 18 | máu 5 | không hỏng |
| 🤮 Đồ ôi | 3 | đau bụng 80% | không hỏng |

- **😋 No đủ chất:** hồi máu ×1,5, hồi thể lực ×1,25.
- **Bếp nấu** (xong ngay):

| Món | Nguyên liệu | Bếp / nhân vật cấp |
|---|---|---|
| Xiên nướng | 1 thịt nướng, 1 nấm, 2 quả mọng | 1 |
| Nước quả | 6 quả mọng, 1 nước lọc | 1 |
| Trứng chiên | 2 trứng, 1 nấm | 1 |
| Súp rau | 2 cà rốt, 1 nấm, 1 nước sạch; bản thiết kế | 2 |
| Canh cá | 1 cá nướng, 1 cà rốt, 1 khoai, 1 nước sạch; bản thiết kế | 2 |
| Trà thảo dược | 2 thảo dược, 1 nước sạch | 2 |
| Món hầm thợ săn | 2 thịt nướng, 1 khoai, 1 cà rốt, 1 nấm, 1 nước sạch | 3 / 15 |
| Bánh cuốn cay | 2 thịt nướng, 2 cà rốt, 1 túi độc | 4 / 28 |
| Đại tiệc | 3 thịt nướng, 2 cá nướng, 2 khoai, 2 cà rốt, 2 nấm, 2 nước sạch | 5 / 45 |

- Món nướng, phơi mất thời gian trong công trình: lửa trại (thịt, cá 8 giây, khoai 10 giây), giàn phơi (thịt khô, cá hun khói 60 giây).

### Độ tươi

- Mỗi **chồng** đồ ăn có một đồng hồ tươi, bắt đầu đầy (= hạn dùng ở bảng trên). Hết thì **cả chồng** thành Đồ ôi.
- Tốc độ hỏng theo chỗ để: túi, kho nhà, rương ×1; 🏺 Hũ sành ×0,6; 🧳 Thùng đá cách nhiệt ×0,3; ❄️ Tủ lạnh ×0,05 khi có điện, ×0,3 khi mất điện. Đồ đang nấu ×1.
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

Đặt như mọi công trình (mục 9). Bấm F để dùng. Thành viên thị trấn dùng được, chỉ chủ thu lại được (trả đủ nguyên liệu và đồ bên trong). Công trình vẫn chạy khi chủ vắng mặt (khi thế giới chạy). Thùng hứng mưa, Thùng chứa nước phải dựng gần Xưởng mộc; Tủ lạnh, máy phát, pin, ắc quy gần Bàn chế tạo cấp 2.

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
- **🌧️ Ướt** (0–100): tăng khi mưa ngoài trời (trừ khi ở trong nhà, hoặc ngủ trong lều). Khô 0,5/giây, 1,5 trong nhà, 4 gần lửa trại.
- **Áo khoác** (ô trang bị thứ 5): 🧥 Áo ấm +8 °C (3 da thú, 4 vải), 🥼 Áo mưa +3 °C và chỉ ướt 15% (6 vải, 2 da thú, 2 than), 🧣 Áo lông mùa đông +16 °C (8 da thú, 6 vải, 2 da sói hóa ác; Xưởng may cấp 3). Áo ấm, Áo mưa làm ở Xưởng may (Áo ấm cả ở Bàn chế tạo); cần bản thiết kế.

### Mệt mỏi và ngủ

- Dưới 30 **Mệt**: hồi thể lực ×0,6. Dưới 10 **Kiệt sức**: sát thương ×0,85, đi chậm ×0,9.
- **Ngủ** ở giường (trong nhà mình hoặc nhà cho dùng đồ): đầy trong 20 giây. Ngủ lều ngoài trời (không phải ban đêm, không quái trong 8 ô): đầy trong 40 giây, không bị ướt. Ngủ thì hồi máu ×3.
- Đi lại, đánh, dùng kỹ năng, bị đánh, quái tới gần 8 ô hoặc đã khỏe hẳn thì thức dậy.

### Bệnh và thuốc

| Bệnh | Do | Tác dụng | Chữa |
|---|---|---|---|
| 🤢 Đau bụng (2,5 phút) | nước chưa lọc, đồ sống, đồ ôi | hồi thể lực ×0,5, đói và khát ×1,5, mất máu tới 50% | thuốc thảo dược, thuốc, bộ sơ cứu |
| 🦠 Nhiễm trùng (10 phút) | 15% mỗi lần quái gây chảy máu (trừ khi đã sát trùng) | không hồi máu, mất máu tới 40% | thuốc sát trùng, thuốc, bộ sơ cứu |

| Thuốc | Nguyên liệu | Cần | Tác dụng (máu theo % tối đa) |
|---|---|---|---|
| 🩹 Băng gạc | 6 sợi | | +25%, cầm máu |
| 🍵 Thuốc thảo dược | 3 thảo dược, 1 nước lọc | bản thiết kế | +15%, hết đau bụng và độc |
| 🧪 Thuốc sát trùng | 2 thảo dược, 1 than, 1 nước sạch | bản thiết kế | +5%, hết nhiễm trùng và chảy máu, 5 phút không nhiễm trùng |
| 💊 Thuốc | 4 thảo dược, 1 thuốc sát trùng, 1 nước tinh khiết | Phòng giả kim cấp 2, bản thiết kế | +30%, hết mọi bệnh |
| 🧰 Bộ sơ cứu | 2 băng gạc, 1 thuốc, 1 thuốc sát trùng, 2 vải | Phòng giả kim cấp 3, bản thiết kế | +60%, hết mọi bệnh, sát trùng |
| 🧴 Thuốc giải | 1 túi độc, 3 quả mọng | | +10%, hết độc, chảy máu, bỏng |

- Băng gạc làm ở Bàn chế tạo, còn lại ở Phòng giả kim. Công thức có nước trả lại bình rỗng.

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
- Ai cũng biết sẵn Bộ lọc nước. Bản khác là vật phẩm "📘 Bản thiết kế": dùng (bấm ô của nó trên thanh công cụ, hoặc chuột phải trong túi) để học; đã biết thì không mất.
- Có từ: nhiệm vụ, rương, thưởng ổ quái, Chúa hầm ngục, thương nhân thị trấn (bậc 1–2).

| Bậc | Bản thiết kế (giá gốc) |
|---|---|
| 1 | Bộ lọc nước (có sẵn), Cần câu 120, Luống đất 150, Lều 150, Thuốc thảo dược 120, Áo ấm 150 |
| 2 | Bộ lọc than 450, Thùng hứng mưa 400, Thùng chứa nước 300, Nồi đun nước 400, Giàn phơi 400, Thùng ủ phân 300, Thuốc sát trùng 400, Áo mưa 350, Món ăn bổ dưỡng 400, Thuyền gỗ 600, Máy phát điện |
| 3 | Máy lọc tiên tiến, Giếng, Y học nâng cao (Thuốc, Bộ sơ cứu), Áo lông mùa đông, Tấm pin mặt trời, Tủ lạnh (không bán) |

## 18. Bản đồ và khám phá

- Bản đồ **768 × 768** ô, chia 10 vùng (mục 18a). Vùng khởi đầu ở giữa (384 × 384) sinh từ seed: Rừng, Núi, Ven sông, Đồng cỏ, Thành phố (82 × 82, có bệnh viện, siêu thị, cảnh sát, nhà máy, kho, trường, ga tàu), Hoang dã; thị trấn, làng, trại, hang, mỏ, nhà máy nước, phòng thí nghiệm, trang trại, nhà gỗ, đài phát thanh, đảo giữa hồ.
- **Địa hình:** núi (không đi qua, có đèo), nước nông (lội, chậm ×0,6), nước sâu (cần 🛶 Thuyền, chậm ×0,8), đường và vỉa hè (nhanh ×1,1), cầu, cầu gãy, tường đổ nát, ruộng.
- **Tòa nhà vào được:** khoảng 235 ngôi nhà ở thành phố, thị trấn, làng, trại, tiền đồn có mái, cửa, biển tên và bên trong riêng theo công dụng. Đứng trước cửa bấm F. Rương y tế, đồ ăn, dụng cụ… nằm bên trong. Phòng thí nghiệm cần 💳 Thẻ từ.
- Đứng sau nhà thì nhà mờ đi để thấy mình.
- **Cầu gãy:** đứng gần bấm F: 60 gỗ, 30 đá, 8 quặng sắt, +80 XP, cả server đi qua được.
- **Sương mù bản đồ:** bản đồ M (kéo, lăn chuột hoặc chụm hai ngón để zoom, bấm địa điểm xem thẻ) chỉ hiện chỗ mình đã đi qua (bán kính 14 ô) cộng chỗ thành viên thị trấn đã đi. Thành phố, thị trấn, làng, đài phát thanh biết sẵn; chỗ khác phải tự tới gần, hỏi trinh sát (40 xu) hoặc dùng 🗺️ Bản đồ cũ. Nơi vừa được chỉ có mũi tên 📍 dẫn đường ở mép màn hình tới khi đến nơi; bấm một địa điểm trên bản đồ M cũng đặt hoặc bỏ dẫn đường được.
- **NPC** ở làng, trại, thị trấn (bấm F): thương nhân, người giao nhiệm vụ, thầy thuốc (hồi đầy máu, chữa bệnh, 5 xu × cấp), thợ rèn (sửa đồ, rèn thuê, nâng cấp), trinh sát, đài phát thanh, già làng, lính gác, thợ săn, kỹ sư, nông dân, chủ quán. Cách họ sống và chiến đấu ở mục 32.
- **Nhiệm vụ phụ** (sổ nhiệm vụ phím **L**): mỗi người giao 3–5 nhiệm vụ gắn với nơi thật (dọn ổ gần, săn quái, mang đồ, tới nơi ẩn, sửa cầu, đọc ghi chép), tối đa 5 cùng lúc.
- **Chuỗi đài phát thanh** (5 bước): tìm nguồn tín hiệu → bệnh viện → dọn ổ dưới bệnh viện (nhận Thẻ từ) → vào phòng thí nghiệm → đọc ghi chép cuối. Thưởng 1.500 XP, 300 xu, 2 di vật, bản thiết kế bậc 3, 3 tinh hoa.
- **Ghi chép** 📜 (21 bài, câu chuyện "Dự án Bình Minh"): bấm F để đọc, lần đầu +15 XP, đọc lại ở Nhật ký (N).

## 18a. Mười vùng đất

Luật ở đầu `shared/zones.ts`; vùng tính theo vị trí (`zoneAt`), không lưu.

| Vùng | Cấp | Cổng | Nguy hiểm | Tài nguyên → nguyên liệu | Chúa vùng |
|---|---|---|---|---|---|
| 🌲 Rừng khởi đầu (giữa bản đồ) | 1–10 | | | | |
| 🌳 Rừng Xanh Thẳm (tây) | 10–20 | 10 | | cây cổ thụ → lõi gỗ | Vua Rừng Già |
| 🏔️ Núi Đá Lở (tây bắc) | 20–30 | 20 | đá lở | mạch bạc → quặng bạc | Người Khổng Lồ Đá |
| 🐊 Đầm Lầy Thì Thầm (tây nam) | 25–40 | 25 | bùn độc | sen đầm → nhựa đầm | Mẹ Đầm Lầy |
| ❄️ Cao Nguyên Băng Giá (bắc) | 35–50 | 35 | rét −18 °C | pha lê băng → mảnh băng | Rồng Băng Cổ |
| 🏜️ Sa Mạc Thiêu Đốt (đông bắc) | 40–55 | 40 | nóng +16 °C ngày, −6 °C đêm | xương rồng nắng → đá mặt trời | Thần Giữ Sa Mạc |
| 🌊 Bờ Biển Vực Thẳm (nam) | 50–65 | 50 | bão thường hơn ×3 | san hô → ngọc trai | Thủy Quái Vực Sâu |
| 🌋 Núi Lửa Tro Tàn (đông) | 60–75 | 60 | dung nham, +10 °C | mạch đá vỏ chai → đá vỏ chai | Khổng Lồ Dung Nham |
| 🌑 Vùng Đất Bóng Tối (đông nam) | 70–85 | 70 | luôn tối, chỉ thấy 4 ô | hoa bóng tối → mảnh hư không | Chúa Tể Bóng Đêm |
| ☁️ Quần Đảo Thiên Không (4 góc biển) | 85–100 | 85 | không khí loãng: hồi thể lực ×0,6 | pha lê sao → mảnh sao | Thần Hộ Đảo |

- **Ranh giới:** núi (hoặc nước sâu) giữa các vùng, mỗi đoạn có 2–3 **⛩️ cổng vùng**. Qua cổng cần cấp nhân vật bằng số "Cổng" của vùng bên kia; quái không bao giờ qua cổng. Đảo chỉ tới được bằng 🛶 thuyền từ bến ở Bờ Biển, bãi quanh đảo là cổng cấp 85. Nước quanh đảo là nước biển.
- **Cấp quái, ổ quái, hầm ngục, rương** trong vùng ngoài: từ cấp thấp nhất ở mép trong tới cao nhất ở mép ngoài. Vùng khởi đầu giữ cách tính cũ (mục 7), không quá cấp 12; ổ quái ở đây cấp 3 / 5 / 7 / 9 / 12. Ổ vùng ngoài: cấp nơi đó + 2 × (nguy hiểm − 3); hầm ngục tầng 1 bằng cấp ổ, tầng 10 bằng cấp cao nhất của vùng + 8.
- Mỗi vùng ngoài có: **tiền đồn** (lính gác, thương nhân, thầy thuốc, thợ rèn, người giao nhiệm vụ; quanh 16 ô không có quái sinh ra), **🗿 cột dịch chuyển**, **👑 hang chúa vùng**, 2–3 ổ quái, nơi ẩn, rương, tài nguyên riêng. Vùng khởi đầu cũng có một cột dịch chuyển.
- **🗿 Cột dịch chuyển:** đứng trong 3 ô bấm F để kết nối (cần cấp cổng của vùng). Đứng cạnh cột đã kết nối thì đi tới cột đã kết nối khác, tốn 20 + 2 × cấp thấp nhất của vùng đến xu (Rừng khởi đầu 22, Băng Giá 90, Thiên Không 190), cần 10 giây không đánh nhau. Mất khi chết (permadeath).
- **Nguy hiểm môi trường:** dung nham mất 8% máu/giây (thuốc ×0,2); bùn đầm chậm ×0,7 và cứ 3 giây trúng độc (1,5% máu/giây, 4 giây); đá lở ở Núi Đá Lở mỗi 9 giây rơi quanh một người (vòng đỏ 1,2 giây, bán kính 1,6, 18% máu), không rơi gần tiền đồn và cột. Thuốc chống (Phòng giả kim, 2 bình mỗi lần, hoặc thương nhân tiền đồn), tác dụng 10 phút:

| Thuốc | Chống | Cấp nhân vật / Phòng giả kim |
|---|---|---|
| Thuốc chống độc đầm | bùn độc | 25 / 2 |
| Thuốc giữ ấm | rét | 35 / 3 |
| Thuốc giải nhiệt | nóng | 40 / 3 |
| Thuốc kháng lửa | dung nham | 60 / 4 |
| Thuốc soi sáng | bóng tối | 70 / 4 |
| Thuốc thở sâu | không khí loãng | 85 / 5 |

- **Nguyên liệu vùng trong đồ:** đồ bậc t cần thêm ⌈t/2⌉ nguyên liệu vùng: bậc 3 lõi gỗ, 4 quặng bạc, 5 nhựa đầm, 6 mảnh băng và đá mặt trời, 7 ngọc trai, 8 đá vỏ chai, 9 mảnh hư không, 10 mảnh sao. Thương nhân tiền đồn mua nguyên liệu vùng mình (6 + 1,2 × cấp thấp nhất của vùng xu).
- **Chúa vùng:** ở hang chúa vùng, cấp bằng cấp cao nhất của vùng, mạnh ×1,5, có 3 giai đoạn như boss khác, hồi sinh sau 30 phút. Ai góp ≥ 5% sát thương (trong 24 ô): (60 + 2 × cấp ± 20) xu, 300 + 10 × cấp XP, 2 + ⌊cấp/25⌋ tinh hoa, 5–10 nguyên liệu vùng, đồ bậc của vùng; di vật từ Bờ Biển (2, 3, 4, 5).
- **Nhiệm vụ tiền đồn:** 3 nhiệm vụ mỗi vùng (hạ 15 quái trong vùng, mang 15 nguyên liệu vùng, hạ chúa vùng).

## 19. Ổ quái

- **28 ổ** cố định, nguy hiểm 1–5 (xa nhà, trong thành phố, trên núi thì nguy hiểm hơn). Có ổ ẩn trên bản đồ tới khi tìm thấy.
- 8 kiểu: hang, mỏ, nhà máy, hầm bệnh viện, cống ngầm, phế tích, tổ, ga tàu. Bấm F ở cửa để vào bên trong (bản đồ riêng 40 × 40, tối).
- **Mục tiêu:** hạ Chúa ổ, phá Lõi ổ, đập 4 trứng, hoặc phá 3 cột tà thuật (mỗi cột còn đứng làm quái khác chịu ít hơn 20% sát thương). Nguy hiểm từ 2 có Chúa ổ canh mục tiêu. HUD hiện mục tiêu còn lại.
- **Dọn xong là xong mãi:** ổ không mọc lại, cả server được báo, người trong ổ được đưa ra sau 20 giây. Ổ trống người 10 phút khi chưa dọn xong thì làm lại từ đầu.
- **Thưởng riêng từng người:** ai gây ít nhất 5% sát thương vào mục tiêu + Chúa ổ nhận một lần ở cửa ổ (F), lúc nào cũng được. Túi không đủ chỗ thì chưa nhận, không mất.

| Nguy hiểm d | Xu | XP | Tinh hoa | Di vật | Cuộn kỹ năng | Cuộn tiến hóa | Bản thiết kế | Trang bị |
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

- Vào bằng cổng trên ổ đã dọn (vĩnh viễn, nhớ tầng sâu nhất đã tới) hoặc cổng thử của admin (20 phút). Đứng trong 3 ô bấm F; đã có người xuống sâu thì chọn tầng.
- **10 tầng**, mỗi tầng 48 × 48 ô gồm phòng và hành lang, luôn tối. 6 + số tầng quái thường; **Chúa hầm ngục** ở phòng xa nhất cạnh cầu thang.
- Cấp quái theo nguy hiểm của ổ và tầng (mục 7), không phụ thuộc ngày. Quái thường tối đa 3,2 ô/giây.
- Quái nhận ra người trong 10 ô (cả qua tường) rồi đi vòng theo hành lang. Chúa hầm ngục chỉ đuổi trong 20 bước quanh chỗ của nó.
- Hạ Chúa hầm ngục thì cầu thang mở cho mọi người trong hầm. Hạ Chúa tầng 10 là chinh phục, cả server được báo.
- **Ra:** nút "🚪 Rời hầm ngục" (bấm 2 lần) hoặc F 2 lần ở lối ra; về ô cổng. Thoát game cũng về ô cổng.
- Trong hầm: không thu thập, không uống nước hồ, không xây; không chế tạo. Chợ, giao dịch, chat vẫn dùng được. Người trong hầm không tính là ở ngoài trời (không kéo quái phá nhà).
- Hầm ngục không lưu: khởi động lại server là làm lại tầng.

| Thưởng | |
|---|---|
| Mỗi quái thường | đồ rơi, XP × (1 + 0,2·(tầng − 1)), ⌈tầng/2⌉ xu, 3% + 1,5%·tầng di vật (tối đa 20%) |
| Chúa hầm ngục (mỗi người góp ≥ 5%) | (20 + 10·tầng) × sức mạnh xu (tầng 10 ×2), 1 + ⌊tầng/2⌋ di vật (tầng 10 +2), (60 + 30·tầng) × sức mạnh XP, tinh hoa 1 + ⌊tầng/3⌋, trang bị 15% + 5%·tầng theo cấp của tầng (mục 29; tầng 10 chắc chắn một món bậc cao nhất cho phép), nguyên liệu rèn hiếm và bản vẽ |

- Xu và XP nhân thêm theo cấp nội dung (cấp 30 ×1,3, 60 ×1,75, 100 ×2,35), tính tối đa cấp mình + 10. Ổ quái, sự kiện, nhiệm vụ phụ, rương, Hộ vệ cũng vậy.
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
- Chỉ thấy khi đến gần. Đứng trong 3 ô bấm F, mở mất vài giây, bị hủy nếu đi xa, chết hoặc bị đánh.
- Đồ tối đa bậc D (cuộn kỹ năng, cuộn tiến hóa), bản thiết kế bậc 1–3 tùy loại rương, trang bị tối đa Hiếm; không có di vật, Thẻ từ.
- Mở xong, 15 phút sau rương mới xuất hiện ở chỗ khác cùng loại, không trong 3 ô cửa ổ quái.

## 23. Nhiệm vụ cốt truyện

Làm lần lượt. Tiến độ lưu theo tên nhiệm vụ.

| # | Nhiệm vụ | Thưởng |
|---|---|---|
| 1 | Nhặt củi | 10 XP |
| 2 | Đập đá | 15 XP |
| 3 | Vào nhà (bước qua cửa nhà mình) | 10 XP |
| 4 | Bàn chế tạo | 20 XP |
| 5 | Lửa trại | 15 XP |
| 6 | Than củi | 15 XP |
| 7 | Bộ lọc nước | 30 XP |
| 8 | Nước sạch | 30 XP, bản thiết kế Luống đất, 3 hạt cà rốt |
| 9 | Dựng tường (8 tường gỗ) | 30 XP, 10 xu |
| 10 | Cửa gỗ | 20 XP |
| 11 | Cung tên (có một vũ khí bắn xa hoặc phép) | 20 XP |
| 12 | Đêm đầu tiên | 40 XP, 10 xu, bản thiết kế Cần câu |
| 13 | Thức tỉnh (cấp 5, chọn lớp) | 20 XP |
| 14 | Nhà rộng hơn (nhà cấp 2) | 40 XP, 10 xu |
| 15 | Câu cá | 25 XP, bản thiết kế Giàn phơi |
| 16 | Giấc ngủ | 20 XP, bản thiết kế Áo ấm |
| 17 | Vụ mùa đầu | 40 XP, 15 xu, bản thiết kế Thuốc thảo dược |
| 18 | Sửa tường | 15 XP |
| 19 | Thợ săn (hạ 5 quái) | 30 XP, 10 xu |
| 20 | Trao đổi (Chợ hoặc giao dịch) | 30 XP, 10 xu |
| 21 | Tường đá (6 cái) | 50 XP, 15 xu |
| 22 | Đêm thứ hai | 60 XP, 15 xu |
| 23 | Kho báu (mở một rương) | 40 XP, 15 xu |
| 24 | Lò rèn đầu tiên | 60 XP, 20 xu, 6 quặng đồng, 4 than |
| 25 | Thám hiểm (tự tìm 3 địa điểm) | 60 XP, 20 xu, Bản đồ cũ |
| 26 | Dọn ổ quái | 150 XP, 40 xu |
| 27 | Đêm trăng máu | 150 XP, 40 xu |
| 28 | Tháp canh | 120 XP, 50 xu |
| 29 | Đồ sắt (có một món bậc 3 trở lên) | 150 XP, 50 xu |
| 30 | Giữ lưỡi bén (sửa một món đồ) | 60 XP, 20 xu |
| 31 | Người bảo vệ (giúp giữ một khu dân cư) | 200 XP, 60 xu |
| 32 | Kẻ dày dạn (cấp 20) | 300 XP, 100 xu |
| 33 | Vượt cổng (bước vào Rừng Xanh Thẳm) | 400 XP, 120 xu |
| 34 | Hộ vệ cổ đại | 1.500 XP, 300 xu |

- **📔 Nhật ký** (phím N): lời người đi trước, mở dần theo nhiệm vụ, và các ghi chép đã đọc.

## 24. Lớp nhân vật

Mọi lớp, kỹ năng, vật triệu hồi, danh hiệu là dữ liệu ở `shared/class/*.ts` (132 lớp, 385 kỹ năng, 60 loại quân, 45 danh hiệu). Bảng đầy đủ: `docs/CLASSES.md`.

### Hành trình

| Giai đoạn | Cấp | Chọn gì |
|---|---|---|
| Người sống sót | 1–4 | chưa có lớp: chỉ số 5 đều, chỉ kỹ năng chung |
| 1 Cơ bản | 5 | **thức tỉnh**: Chiến binh, Xạ thủ, Pháp sư, Thầy thuốc hoặc Triệu hồi sư |
| 2 Chuyên môn | 15 | lớp mới có **cơ chế riêng** và 5 kỹ năng (31 nhánh, thêm 3 nhánh hiếm) |
| 3 Cao cấp | 30 | lớp mới: 1–2 kỹ năng đặc trưng, một nội tại, kỹ năng cũ mạnh hơn |
| 4 Bậc thầy | 50 | triệu hồi sư: lớp mới; dòng khác: chọn 1 trong 3 **danh hiệu** |
| 5 Tinh anh | 75 | chọn 1 trong 3 danh hiệu |
| 6 Tối thượng | 100 | chọn 1 trong 3 danh hiệu, tuyệt kỹ đầu tiên trên thanh mạnh hơn hoặc hồi nhanh hơn |

- Mỗi nhân vật đi **một đường**, không quay lại, không đổi sang nhánh khác. Chỉ chọn được bước nối tiếp lớp đang có; cả cây xem trước được ở bảng O.
- **Cộng dồn:** nội tại và kỹ năng của mọi lớp đã đi qua đều còn. Danh hiệu hiện trước tên lớp.
- **Thức tỉnh:** từ cấp 5, bấm nút trên HUD hoặc ở bảng O, không làm được khi vừa đánh nhau. Chọn lớp rồi tự tay quay **hai vòng**: bậc lớp (F → SSS), rồi một thiên phú ở bậc đó (mục 26). Được vũ khí khởi đầu và học miễn phí kỹ năng đầu của lớp.
- Mỗi lần lên lớp mới học miễn phí kỹ năng đầu của lớp đó.

### Nét chiến đấu của 5 lớp cơ bản

Có từ lúc thức tỉnh, giữ suốt dòng lớp (`COMBAT_PERKS`).

| Lớp | Nét riêng |
|---|---|
| ⚔️ Chiến binh | khung phản đòn rộng hơn 40%, đỡ chắc hơn 20%, trừ sức trụ nhiều hơn 25% |
| 🏹 Xạ thủ | điểm yếu ×1,5; lộn xa hơn 15%; phát bắn trong 2 giây sau khi lộn +25% |
| 🔮 Pháp sư | tụ phép nhanh hơn 30%; phép khác hệ gây **phản ứng**: Tan chảy, Sốc nhiệt, Dẫn điện, Nổ độc |
| ⚕️ Thầy thuốc | lá chắn phép che cả đồng đội trong 2,5 ô; chặn hoặc né được đòn thì hồi 3% máu (2 giây một lần) |
| 🐺 Triệu hồi sư | quái mình vừa đánh bị cả bầy dồn vào, bầy đánh nó +15%; giữ chuột phải thì bầy về quanh mình |

### Cơ chế của lớp

- Từ cấp 15, HUD có một thanh tài nguyên riêng (Kiếm ý, Cuồng nộ, Nhiệt, Hàn khí, Băng đạn, Hài cốt…). Nó đầy lên nhờ việc lớp đó làm tốt, cho lợi ích theo từng điểm, và có kỹ năng tiêu nó để mạnh hơn. Lớp sau giữ cơ chế này và làm nó mạnh hơn.
- Vũ khí nào cũng cầm được; kỹ năng có thể đòi đúng loại (cận chiến, cung nỏ, phép). Lên lớp mà kỹ năng cần loại vũ khí chưa có thì được phát một món bậc 1.
- **Cân bằng:** mỗi lớp có một hệ số cộng vào sát thương kỹ năng và vật triệu hồi (`shared/class/tune.ts`, −40% đến +80%), hiện ở cây lớp và bảng O. Đo bằng `npm run class-balance -w server`; `FIT=1` để tính lại.
- **Đỡ đòn:** một số lớp có tỉ lệ đỡ khi có khiên hoặc vũ khí hai tay cận chiến, tối đa 50%.

### Vật triệu hồi

- Triệu hồi sư có linh thú ngay từ cấp 5. Quân tự theo chủ và tự đánh quái. Chiêu **Ra lệnh** đổi giữa tấn công (tự tìm quái) và phòng thủ (ở sát chủ); **Thu hồi** gọi về và hồi máu cho quân.
- Mỗi loại quân chiếm chỗ (0,5 đến nhiều chỗ), số chỗ có hạn. Máu và sát thương theo sức mạnh của chủ. Quái đánh được quân.
- Quân mất khi chủ chết, thoát game hoặc hết giờ; đi theo chủ qua cổng.

### Tiến hóa

- Ở bảng O, cần 10 giây không đánh nhau. Giữ bậc, thông thạo, thiên phú, kỹ năng, điểm chỉ số. Đồ chỉ mất khi tiến hóa.

| Tới giai đoạn | Cấp | Thông thạo | Đồ | Thử thách |
|---|---|---|---|---|
| 2 | 15 | 3 | Cuộn tiến hóa II, 150 xu, vài nguyên liệu của lớp | tùy lớp |
| 3 | 30 | 7 | Cuộn tiến hóa III, 800 xu, 1 di vật, nguyên liệu của lớp | tùy lớp |
| 4 | 50 | 12 | Cuộn tiến hóa IV, 2.500 xu, 3 di vật | hạ 30 tinh anh (lớp có thể khác) |
| 5 | 75 | 16 | 6.000 xu, 8 di vật | góp sức hạ 10 boss |
| 6 | 100 | 20 | 15.000 xu, 15 di vật | góp sức hạ 20 boss |

- Thử thách đếm từ lần tiến hóa trước.
- **Đường tắt theo bậc:** B trở lên: giai đoạn 2–3 chỉ cần xu và cuộn. S trở lên: thử thách còn một nửa. SSS: mọi giai đoạn chỉ cần xu và cuộn.
- **Cuộn tiến hóa** dùng cho mọi lớp cùng giai đoạn. Nguồn: rương 3% (II), boss du hành 6% (II, III), Chúa hầm ngục 6% + 1% mỗi tầng (II–IV), Hộ vệ cổ đại 20% (III, IV), thưởng ổ quái; cuộn II bán ở thương nhân thị trấn (800 xu).
- Tự làm ở Tế đàn triệu hồi:

| Cuộn | Tế đàn / nhân vật cấp | Nguyên liệu |
|---|---|---|
| II | 1 / 12 | 12 mảnh kỹ năng, 200 xu, 3 bột xương |
| III | 3 / 26 | 40 mảnh, 800 xu, 3 tinh chất bóng tối, 1 di vật |
| IV | 5 / 46 | 90 mảnh, 2.500 xu, 4 lõi người đá, 3 di vật |

### Nhánh hiếm

| Lớp | Từ | Điều kiện riêng |
|---|---|---|
| 🗡️ Sát thủ (15) | Chiến binh, Xạ thủ | hạ 60 quái ban đêm |
| ⛏️ Thợ khai thác (15) | Chiến binh, Xạ thủ | đốn 200 cây, đập 200 đá |
| 🔧 Kỹ sư (15) | Pháp sư, Xạ thủ | sửa 100 công trình |
| 🌙 Kẻ gác đêm (30, ẩn) | mọi lớp giai đoạn 2 | đứng ngoài đất riêng ít nhất 90 giây trong đêm trăng máu và sống tới bình minh |
| 🌍 Người lữ hành vĩnh cửu (50, ẩn) | mọi lớp giai đoạn 3 | hạ 30 tinh anh, đi bộ 50.000 ô |

- Lớp ẩn hiện là "???" kèm gợi ý tới khi làm được một nửa thành tích.

### Bậc lớp

Bậc là tiềm năng, không phải hệ số sát thương thẳng. Bậc nào cũng tới được mọi lớp.

| | F | E | D | C | B | A | S | SS | SSS |
|---|---|---|---|---|---|---|---|---|---|
| Điểm chỉ số chính | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| Nội tại × | 1 | 1,04 | 1,08 | 1,12 | 1,16 | 1,2 | 1,24 | 1,28 | 1,32 |
| Cấp kỹ năng tối đa | 5 | 5 | 5 | 5 | 6 | 6 | 7 | 7 | 8 |
| XP thông thạo × | 1 | 1,05 | 1,1 | 1,15 | 1,2 | 1,25 | 1,3 | 1,35 | 1,4 |

- Bậc S có một nét riêng nhỏ của dòng lớp, SS thêm nét thứ hai.

### Thông thạo lớp

- Cấp 1–20, giữ nguyên khi tiến hóa. Từ cấp L cần 50 + 30 × L XP. Mỗi 2 cấp +1 điểm chỉ số.
- XP: bằng XP gốc của quái hạ được, 100 mỗi lần góp sức hạ boss hoặc dọn ổ, 2 mỗi lần dùng kỹ năng khi đang đánh nhau.

## 25. Chỉ số

- 5 chỉ số: 💪 STR, 💨 AGI, ❤️ VIT, 🔮 INT, ⚡ END. Tổng = chỉ số lớp theo cấp + bậc lớp + điểm tự cộng + đồ. Điểm tự cộng: 2 mỗi cấp tới cấp 30, sau đó 1 mỗi cấp, thêm điểm ở mốc cấp (cấp 100: 148 điểm) và từ thông thạo. Từ cấp 31 chỉ số lớp tăng chậm một nửa. Đặt lại điểm miễn phí khi 10 giây không đánh nhau.

| Chỉ số | Mỗi điểm |
|---|---|
| STR | +1,5% sát thương cận chiến |
| AGI | +1,2% sát thương cung; chí mạng thêm tới 20%, đánh nhanh thêm tới 30%, chạy nhanh thêm tới 10% (giảm dần) |
| VIT | +2,5% máu tối đa |
| INT | +2% sát thương phép, +1,5% sức hồi máu; hồi chiêu kỹ năng phép nhanh thêm tới 25% |
| END | +2,5% thể lực tối đa, +2% tốc độ hồi thể lực, +0,5 thủ |

- Tốc độ đánh không nhanh hơn 45% thời gian gốc. Bảng O hiện **Lực chiến** để so sánh.

## 26. Bậc, thiên phú, vòng quay

- 9 bậc: **F, E, D, C, B, A, S, SS, SSS**. Bậc lớp, kỹ năng, thiên phú đều dùng thang này.
- **Vòng quay** (`shared/wheel.ts`): sau khi thức tỉnh ở cấp 5, mỗi nhân vật quay **bậc lớp** một lần rồi quay **thiên phú** một lần.
  - Người chơi tự quay: nhấn giữ vòng quay (hoặc nút, phím Cách) để lấy lực, thả ra thì vòng quay chậm dần rồi dừng. Ô nằm dưới kim lúc dừng là kết quả; không có số ngẫu nhiên nào khác.
  - Ô của vòng bậc rộng đúng bằng tỉ lệ dưới đây. Vòng thiên phú có 42 ô bằng nhau. Dải phóng to dưới vòng cho thấy rõ các ô hẹp.
  - Server tính góc và lực theo đồng hồ của nó lúc nhấn và lúc thả, rồi lưu trước khi báo. Lệch 1 phần nghìn giây là lệch khoảng 2–4°, nên không ngắm được.
  - Bấm "Để sau" thì lượt quay vẫn còn: mở lại ở nút "Vòng quay" trên HUD hoặc bảng T. Nhân vật cũ có lớp mà chưa từng quay cũng quay được.

| F | E | D | C | B | A | S | SS | SSS |
|---|---|---|---|---|---|---|---|---|
| 40% | 25% | 15% | 10% | 6% | 2,9% | 0,8% | 0,25% | 0,05% |

- Thiên phú quay được ở đúng bậc lớp, là **bậc gốc** (đặt lại không mất). Bậc A trở lên được báo lên chat.
- Hiệu ứng: bậc F = 1 cấp trong bảng dưới, E 2, D 3, C 4, B 5, A 6, S 7, SS 8, SSS 9. Có giới hạn để không quá đà (hồi đòn còn ít nhất 55%, sát thương nhận ít nhất 40%, chạy nhanh tối đa +16%, giảm giá mua tối đa 30%…).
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

- Thanh kỹ năng: **Q** là kỹ năng của vũ khí đang cầm, rồi 5 ô kỹ năng lớp **E, 1, 2, 3, 4** (ngắm theo con trỏ). Bảng kỹ năng phím **J**. Dùng được kỹ năng chung và kỹ năng của mọi lớp trong dòng của mình. Thanh chứa một tuyệt kỹ, từ cấp 60 là hai.
- Server kiểm tra: đã học, đủ cấp, trên thanh, hồi chiêu riêng và hồi chung 1 giây, thể lực, mũi tên, vũ khí đúng loại, tầm. Mỗi lần dùng tính như một đòn (hồi đòn, chậm người). Sát thương kỹ năng đi qua công thức chung.
- **📃 Cuộn kỹ năng:** dùng để học ở cấp 1 (cần lớp trong dòng của mình hoặc kỹ năng chung, đủ cấp mở; không đủ thì giữ cuộn). Cuộn của kỹ năng đã học đổi thành **🧩 Mảnh**: F 2, E 3, D 5, C 8, B 12, A 20, S 35, SS 45, SSS 60.
- **Nâng kỹ năng** tới cấp tối đa theo bậc lớp (5–8, từ cấp nhân vật 80 thêm 1, không quá 8), ở bảng J: từ cấp L tốn mảnh (F 3, E 4, D 6, C 8, B 10, A 14, S 20, SS 25, SSS 30) × L và 20 × L × số thứ tự bậc (F = 1 … SSS = 9) xu. Từ cấp 4: sát thương, hồi máu +12% mỗi cấp, hồi chiêu −8% mỗi cấp.
- **Chế cuộn** ở Tế đàn triệu hồi: đổi mảnh lấy cuộn tự chọn (kỹ năng chung hoặc dòng lớp của mình): F 10, E 15, D 25, C 40, B 60, A 100. Bậc S, SS, SSS không chế được.
- Nhân vật mới biết sẵn **Lấy hơi**.

| Nguồn | Cuộn | Bậc cuộn | Mảnh |
|---|---|---|---|
| Quái thường | 0,8% | F 70%, E 30% | 4%: 1 |
| Quái tinh anh | 5% | D 50%, C 35%, B 15% | 40%: 1–2 |
| Quái vô địch | 15% | D 30%, C 40%, B 30% | 70%: 2–4 |
| Rương | 5% | F 30%, E 45%, D 25% | 25%: 1–2 |
| Chúa ổ | 30% | C 50%, B 35%, A 15% | 4–8 |
| Chúa hầm ngục | 25% + 2%/tầng | C 40%, B 38%, A 20%, S 2% | 3–6 |
| Hộ vệ cổ đại | 40% | A 80%, S 15%, SS 5% | 10 |

- 60% cuộn rơi là kỹ năng chung hoặc của dòng lớp mình. Cuộn bậc B trở lên được báo lên chat. Cuộn S, SS, SSS gắn với nhân vật (không giao dịch, không bán).

- Kỹ năng của từng lớp: `docs/CLASSES.md`; bảng J trong game hiện đủ số liệu. Kỹ năng chung: 🌬️ Lấy hơi F, 👁️ Tập trung E, 💚 Cấp cứu D.
- Có kỹ năng tiêu tài nguyên của lớp để mạnh hơn, đặt vùng (đất cháy, bẫy, totem), nảy qua nhiều quái, kéo quái lại, cường hóa đòn đánh kế tiếp (trong 6 giây) hoặc ra lệnh cho vật triệu hồi.

### Kỹ năng vũ khí (Q)

Cầm vũ khí nào là có kỹ năng của loại đó, không cần cuộn, không cần lớp. Mạnh thêm ở cấp nhân vật 25 và 55 (`shared/weaponArts.ts`).

| Vũ khí | Kỹ năng | Hồi (giây) |
|---|---|---|
| Kiếm | 🗡️ Lướt kiếm: lướt 2,6 ô, chém ×1,3 mọi quái trên đường | 9 |
| Đại kiếm | ⚔️ Trảm phong: luồng gió ×1,6 bay 5 ô, xuyên mọi quái | 12 |
| Rìu chiến | 🪓 Bổ rìu: ×1,8, chảy máu 5 giây | 10 |
| Giáo | 🔱 Hất giáo: quét một vòng ×1, hất ra 1,6 ô | 10 |
| Búa chiến | 🔨 Chấn địa: ×1,3, choáng 1 giây trong 2,2 ô | 14 |
| Dao găm | 🔪 Vồ bóng: lao 3,2 ô ×0,9, nhát kế tiếp ×1,6 | 7 |
| Song đao | 🤺 Vũ điệu song đao: 4 nhát ×0,45 quanh mình | 11 |
| Cung | 🏹 Tên chùm: 3 mũi tên ×0,75 | 9 |
| Nỏ | 🎯 Tên nổ: ×1,1 trong 1,8 ô | 13 |
| Trượng phép | 🔮 Sóng nguyên tố: ×1 quanh mình, đẩy lùi, chậm 30% | 11 |
| Đũa phép | ✨ Loạt phép: 4 tia ×0,55 | 9 |
| Thánh trượng | ☀️ Vòng sáng: ×0,7 quanh mình, hồi 6% máu cho mình và đồng đội | 13 |
| Ma thư | 📖 Trang nguyền: ×0,7 trong 1,9 ô, nguyền rủa 6 giây | 11 |

## 28. Hiệu ứng trạng thái

| Hiệu ứng | Tác dụng |
|---|---|
| ☠️ Trúng độc, 🩸 Chảy máu, 🔥 Bỏng, 🕸️ Nguyền rủa | mất máu mỗi giây, mỗi loại tối đa 3 nguồn; trên người chơi không làm tụt dưới 1 máu |
| 💫 Choáng | quái không đi, không đánh (boss: chậm 40%) |
| 🌱 Bị trói | quái không đi, vẫn đánh trong tầm |
| 🐌 Chậm | đi chậm, không dưới 35% tốc độ |
| ❄️ Đóng băng | quái không đi, không đánh, nhận thêm 30%; đòn từ 10% máu tối đa làm vỡ băng |
| 💔 Suy yếu | đánh yếu đi |
| 👤 Ẩn thân | quái mất dấu (trừ boss); hết khi ra đòn, đòn đó mạnh hơn |
| ⚡ Gia tốc | đi nhanh, đánh nhanh hơn |
| 🎯 Bị đánh dấu, 😤 Bị khiêu khích | quái nhận thêm sát thương / chỉ đánh người khiêu khích |
| 💚 Hồi máu, 🛡️ Che chở, 🧱 Tường sắt, 😡 Cuồng nộ, 🔁 Phản đòn, 🦉 Linh thú, 💨 Né tránh, 👁️ Tập trung | có lợi, theo kỹ năng |

- **Giảm dần khống chế:** cùng nhóm (choáng + trói + đóng băng một nhóm, chậm riêng) lần 2 trong 12 giây còn 50%, lần 3 còn 25%, rồi miễn nhiễm tới hết 12 giây.
- Người chơi không bao giờ bị choáng hay trói bởi quái (thành chậm 50%).

## 29. Trang bị, rèn đồ, độ bền

### Bốn thứ riêng của một món đồ

- **Bậc** (1–10): chỉ số gốc, cấp để dùng, nguyên liệu. **Độ hiếm:** hệ số và dòng phụ ngẫu nhiên. **Chất lượng:** tay nghề người rèn. **Nâng cấp** +1 → +5 (mục 5). Mỗi thứ nhân đúng một lần.

| Bậc | Tên | Cấp dùng | Cấp thợ rèn | Sát thương × | Giáp × | Độ bền gốc |
|---|---|---|---|---|---|---|
| 1 | Thô sơ | 1 | 1 | 1 | 1 | 160 |
| 2 | Đồng | 5 | 10 | 1,25 | 1,6 | 220 |
| 3 | Sắt | 10 | 20 | 1,55 | 2,3 | 290 |
| 4 | Thép | 20 | 30 | 1,95 | 3,2 | 370 |
| 5 | Gia cường | 30 | 40 | 2,4 | 4,2 | 460 |
| 6 | Phù phép | 40 | 50 | 2,95 | 5,3 | 560 |
| 7 | Cổ đại | 55 | 65 | 3,6 | 6,6 | 680 |
| 8 | Anh hùng | 70 | 75 | 4,3 | 8 | 820 |
| 9 | Truyền kỳ | 85 | 90 | 5,1 | 9,6 | 980 |
| 10 | Thần khí | 100 | 100 | 6 | 11,5 | 1200 |

- Chưa đủ cấp dùng thì không mặc được; vũ khí đánh như tay không.

### 13 loại vũ khí (số ở bậc 1)

| Vũ khí | Sát thương / hồi đòn | Tầm | Riêng |
|---|---|---|---|
| 🗡️ Kiếm | 12 / 0,55 | 1,7 | đòn thứ 3 liên tiếp ×1,4 và chém rộng |
| ⚔️ Đại kiếm (2 tay) | 24 / 1,1 | 2 | giữ để tích lực 1 giây: ×0,8 → ×2, đầy lực thì quét rộng |
| 🪓 Rìu chiến | 16 / 0,8 | 1,6 | mỗi đòn trừ 8 giáp mục tiêu, tối đa 40, 6 giây |
| 🔱 Giáo (2 tay) | 15 / 0,8 | 2,6 | đâm xuyên mọi quái trên một đường, đẩy lùi nhẹ |
| 🔨 Búa chiến (2 tay) | 22 / 1,1 | 1,7 | 25% choáng 1 giây, đẩy lùi |
| 🔪 Dao găm | 7 / 0,36 | 1,4 | chí mạng 15%; từ sau lưng hoặc khi quái bận đánh người khác ×1,5 |
| 🤺 Song đao (2 tay) | 8 / 0,5 | 1,5 | chí mạng 10%; mỗi đòn trúng thêm nhát thứ hai 0,12 giây sau, ×0,6 (chí mạng riêng, không gây hiệu ứng, không tốn thể lực, không mòn) |
| 🏹 Cung (2 tay) | 15 / 0,75 | 8 | giữ để kéo căng 0,8 giây: ×0,8 → ×1,7, đầy lực xuyên thêm 1 quái; tốn mũi tên |
| 🎯 Nỏ (2 tay) | 32 / 1,9 | 9 | xuyên 25 giáp, nạp lâu; tốn mũi tên |
| 🔮 Trượng phép (2 tay) | 14 / 0,9 | 7 | luân phiên lửa (bỏng), băng (chậm), sét (nhảy thêm 2 quái) |
| ✨ Đũa phép | 7,5 / 0,42 | 6 | mỗi phát trúng giảm 0,3 giây hồi chiêu (1 giây một lần) |
| ☀️ Thánh trượng (2 tay) | 11 / 0,9 | 6,5 | trúng thì hồi máu cho đồng đội yếu nhất trong 7 ô |
| 📖 Ma thư | 11 / 0,85 | 6,5 | cứ 4 đòn trúng gọi một linh hồn đánh mục tiêu |

### Đồ mặc (số ở bậc 1)

9 ô: 🛡️ Khiên thủ 6 (không dùng cùng vũ khí 2 tay), ⛑️ Mũ thủ 5 máu 3, 🦺 Áo giáp thủ 8 máu 5, 🧤 Găng tay công 2 thủ 3, 🥾 Giày thủ 4, 🧥 Áo khoác (mục 15), 💍 Nhẫn công 3, 📿 Dây chuyền công 1 thủ 1 máu 8, 🎒 Túi đeo. Mặc **đủ bộ 4 món** mũ, áo, găng, giày cùng bậc t: +(2 + t) công và thủ.

- **🎒 Túi đeo:** không có chỉ số, không độ hiếm, không mòn, không nâng cấp, ai đeo cũng được (không cần cấp). Thêm 4 + ⌊(bậc − 1) × 4 / 3⌋ ô túi đồ (bậc 1: 4 ô, bậc 10: 16 ô), nằm sau 24 ô thường. Không tháo hoặc đổi sang túi nhỏ hơn khi các ô sẽ mất còn đồ. Làm ở Xưởng may (vải, sợi, da thuộc, từ bậc 5 thêm pha lê ma lực, di vật, lõi linh hồn, tinh hoa thần thoại); rơi hiếm hơn đồ mặc khác.

- **Công:** +công % sát thương vào quái. **Thủ:** sát thương nhận × 100 / (100 + thủ).

### Thợ rèn

- Cấp thợ rèn 1–100, tách khỏi cấp nhân vật. Từ cấp L cần 30 + 9·L + 0,35·L² XP. XP chỉ có từ rèn, nấu nguyên liệu và sửa đồ; làm món quá thấp so với tay nghề thì được ít dần.
- Không ai bắt buộc phải làm thợ: đồ rơi từ quái, ổ, hầm; mua bán với người khác; thợ rèn NPC rèn thuê đồ bậc 1–4 (nguyên liệu + 15 × bậc² xu).
- **Rèn** ở công trình của loại đồ đó (mục 5), cấp công trình ít nhất bằng bậc đồ; đồ bậc 1 làm được cả ở Bàn chế tạo. Cần cấp thợ rèn, nguyên liệu, và từ bậc 3 cần **bản vẽ** của nhóm đồ và bậc đó. Bảng ghi đủ mọi thứ còn thiếu.
- Nguyên liệu bị lấy lúc bắt đầu, rèn mất 5–20 giây. Đi xa quá 1 ô, chết, rời game hay mất công trình thì dừng và trả lại đủ. Bị đánh không làm dừng. Túi đầy thì món đồ được giữ hộ (🎁 trên HUD).

| Công trình | Loại đồ |
|---|---|
| ⚒️ Lò rèn | kiếm, đại kiếm, rìu chiến, giáo, búa chiến, dao găm, song đao, khiên, mũ, áo giáp |
| 🪑 Xưởng mộc | cung, nỏ |
| ✂️ Xưởng may | găng tay, giày, túi đeo |
| 🔮 Bàn phù phép | trượng phép, đũa phép, thánh trượng, ma thư |
| 💎 Bàn kim hoàn | nhẫn, dây chuyền |

| Nguyên liệu | Cách có |
|---|---|
| 👝 Da thuộc | 2 da thú, Xưởng may hoặc Bàn chế tạo |
| 🟧 Thỏi đồng / ⬜ Thỏi sắt | 2 quặng + 1 than, Lò rèn cấp 1 / 2 |
| 🔗 Thỏi thép | 2 thỏi sắt + 2 than, Lò rèn cấp 3 |
| 🔩 Tấm thép dày | 2 thỏi thép + 1 lõi người đá, Lò rèn cấp 4 |
| 🟦 Thỏi phù phép | 2 thỏi thép + 1 pha lê ma lực, Lò rèn cấp 5 |
| 🟨 Thỏi cổ đại | 2 thỏi phù phép + 1 di vật, Lò rèn cấp 6 |
| 🔷 Pha lê ma lực | tinh anh, pháp sư, hầm từ tầng 3, ổ nguy hiểm từ 2 (cấp 8+) |
| 🟣 Lõi linh hồn | Chúa hầm ngục nguy hiểm từ 3, ổ nguy hiểm 4–5 (cấp 45+) |
| 🌠 Kim loại sao | Chúa hầm ngục nguy hiểm từ 4, boss du hành, Hộ vệ (cấp 60+) |
| 🌈 Tinh hoa thần thoại | boss tầng 10 nguy hiểm 5, Hộ vệ (cấp 75+) |

| Bản vẽ bậc | Có từ |
|---|---|
| 3 | thương nhân, nhiệm vụ phụ, rương, quái tinh anh |
| 4 | thương nhân thị trấn, nhiệm vụ phụ, ổ nguy hiểm 1–2 |
| 5 | ổ nguy hiểm 2–3, Chúa hầm ngục nguy hiểm 1–2 |
| 6 | ổ nguy hiểm 3–4, Chúa hầm ngục nguy hiểm 2–3, rương nơi cấp cao |
| 7 | ổ nguy hiểm 4–5, Chúa hầm ngục nguy hiểm 3 |
| 8 | Chúa hầm ngục nguy hiểm 4, boss du hành |
| 9–10 | Chúa hầm ngục nguy hiểm 5, Hộ vệ cổ đại |

| Chất lượng | Chỉ số × | Độ bền × |
|---|---|---|
| Kém | 0,92 | 0,75 |
| Bình thường | 1 | 1 |
| Khá | 1,05 | 1,15 |
| Xuất sắc | 1,1 | 1,3 |
| Kiệt tác | 1,16 | 1,5 |

- Tay nghề vừa đủ: Kém 20%, Kiệt tác 0,5%. Hơn 40 cấp: Kém 0%, Kiệt tác 8%.

### Độ bền và sửa

- Vũ khí, dụng cụ −1 mỗi đòn trúng; đồ mặc −1 mỗi lần bị đánh trúng (nhẫn, dây chuyền không mòn). Dưới 20% thì cảnh báo.
- Về 0 là **hỏng**, không mất: vũ khí đánh như tay không, đồ mặc không có tác dụng tới khi sửa.
- Tự sửa ở công trình làm ra món đó (cấp thợ rèn thấp hơn yêu cầu rèn 10 cấp là được): tới 30% nguyên liệu chính, theo phần đã mòn. Dụng cụ sửa bằng gỗ, đá ở Bàn chế tạo.
- Thợ rèn NPC sửa mọi món bằng xu: 6 × bậc² × phần đã mòn. Sửa giữ nguyên độ hiếm, chất lượng, nâng cấp, dòng phụ.

### Độ hiếm

| Độ hiếm | Chữ | Màu | Chỉ số gốc × | Dòng phụ |
|---|---|---|---|---|
| Thường | F | xám | 1 | 0 |
| Tốt | D | xanh lá | 1,12 | 1 |
| Hiếm | B | xanh dương | 1,25 | 2 |
| Sử thi | A | tím | 1,4 | 2 (lớn hơn) |
| Huyền thoại | S | cam | 1,6 | 3 |
| Thần thoại | SSS | đỏ | 1,85 | 4 |

- Trên ô đồ và thẻ đồ: **bậc** là huy hiệu "T1"–"T10" theo màu bậc, **độ hiếm** là chữ cái ở góc kèm màu viền. Ví dụ Kiếm Đồng T2 SSS khác Kiếm Thần khí T10 F.

- Chỉ vũ khí (không tính rìu, cuốc) và trang bị (trừ túi đeo) có độ hiếm. Rèn: 70% Thường, 24% Tốt, 6% Hiếm; boss, tinh anh, ổ quái ra đồ hiếm hơn.
- Dòng phụ: +STR/AGI/VIT/INT/END, +% chí mạng, +% sát thương chí mạng, xuyên giáp, +% hồi máu, +Công, +Thủ; dòng hợp lớp dễ ra hơn.
- 💠 Đá rèn: "💠 Rèn lại" đổi ngẫu nhiên các dòng phụ (giữ món, độ hiếm, cấp nâng). Làm ở công trình làm ra món đó, Bàn phù phép bất kỳ, hoặc thợ rèn NPC.

## 30. Phím điều khiển

Đổi được mọi phím ở ☰ → ⌨️ Phím điều khiển (lưu trong trình duyệt theo tài khoản). Có sẵn hai kiểu: **Hành động** (bảng dưới, mặc định) và **Kiểu cũ** (Q Z X V kỹ năng, E tương tác, 1–6 thanh công cụ, F kỹ năng vũ khí).

| Phím | Việc |
|---|---|
| W A S D / mũi tên | Di chuyển (W đi lên màn hình) |
| Shift (giữ) | Chạy nhanh |
| Chuột trái | Đánh về phía con trỏ; giữ để tụ lực |
| Chuột phải (giữ) | Đỡ đòn, lá chắn phép, ngắm bắn; tay không hoặc cầm dụng cụ thì tương tác |
| Cách | Lộn né |
| Q | Kỹ năng vũ khí |
| E, 1, 2, 3, 4 | Kỹ năng ô 1–5 |
| X | Đổi qua lại hai vũ khí trên thanh công cụ |
| F | Bấm: tương tác (nhà, cầu thang, công trình, rương, NPC, cầu gãy, ghi chép, cửa ổ, cổng hầm, uống nước, múc nước, câu cá). Giữ: thu thập |
| 5–0 | Ô thanh công cụ: vũ khí, dụng cụ thì cầm; đồ ăn, nước, thuốc, cuộn thì dùng ngay |
| R | Sửa công trình gần; đang đặt đồ thì xoay |
| I / Tab | Túi đồ |
| C | Xây dựng, bản thiết kế, tra chỗ làm đồ (chế tạo: F ở công trình) |
| J | Kỹ năng |
| T | Thiên phú |
| O | Nhân vật (lớp, chỉ số, ngoại hình) |
| L | Sổ nhiệm vụ phụ |
| N | Nhật ký |
| M | Bản đồ (góc màn hình luôn có minimap) |
| B | Cửa hàng thương nhân (đứng gần) |
| K | Chợ |
| P | Người chơi, giao dịch, tổ đội |
| G | Thị trấn |
| H | Hướng dẫn; 📰 Có gì mới đọc `CHANGELOG.md` |
| Enter | Chat (Tab đổi kênh: Tất cả, Chợ, Thành, Tổ đội) |
| Con lăn chuột | Zoom 8–18 ô ngang |
| Y | Sổ quái |
| U | Quan hệ với NPC |
| , | Các tộc: danh tiếng, giá, quan hệ giữa các thế lực |
| . | Đức tin: các vị thần, ân sủng, phước lành |
| ` | Dùng phước lành |
| ☰ (góc trên phải) | Menu mọi bảng theo nhóm; 📌 ghim tối đa 6 bảng; 🖥️ Giao diện HUD |
| Esc | Đóng menu, rồi đóng bảng |

- **Góc nhìn isometric:** thế giới vẽ chéo 45°; server và va chạm vẫn dùng tọa độ ô. Minimap và bản đồ xoay cho khớp. Chuột chỉ vào thân cây, thân quái là chọn đúng nó.
- **Bố cục HUD** (`client/src/ui/hud/`): góc trên trái thanh máu, thể lực và đói, khát, mệt (đổi màu dưới 30%, nhấp nháy dưới 12%; ▾ hiện số), dưới đó nhiệm vụ đang làm (▾ chi tiết, ✕ ẩn); giữa trên đồng hồ (bấm: giờ tới lúc tối / sáng, thời tiết, người online; báo trước 60 giây khi sắp tối); góc trên phải ☰ và các nút đã ghim (mặc định Túi đồ, Nhân vật, Kỹ năng); dưới giữa thanh công cụ và thanh kỹ năng chung một hàng (màn ≤ 900 px thì xếp hai tầng); góc dưới phải bản đồ nhỏ.
- **Dòng [F]:** dưới giữa ghi bấm F lúc này sẽ làm gì (tối đa 2 dòng). Tên người chơi hiện trong 9 ô, tên NPC 5 ô, tên cửa nhà 3 ô.
- **Hình vẽ:** cảnh vật, nhà, nội thất vẽ bằng code; đặt ảnh vào `client/src/art-images/` thì ảnh thay hình vẽ (yêu cầu ở `docs/ART.md`).
- **Chế độ HUD tự đổi:** khám phá, đánh nhau (5 giây sau đòn cuối), xây, chế tạo, nói chuyện; các chế độ sau gọn bớt phần không cần.
- **🖥️ Giao diện HUD:** cỡ HUD 0,8–1,3, độ trong (mặc định 0,78), bản đồ nhỏ, ẩn / hiện từng phần, chế độ gọn. Lưu trong trình duyệt theo tài khoản (`localStorage` `wso_hud_<tên>`).
- **✨ Hiệu ứng phép:** Thấp / Vừa / Cao (mặc định Cao). Mức thấp bớt hạt và ánh sáng; đường bay, vụ nổ và vòng báo trước luôn hiện.
- **Cảnh báo bằng biểu tượng** dưới đồng hồ (rê chuột hoặc chạm để xem): bị săn, xác sống săn đêm, nhà bị tấn công, tường bị phá, boss gần, thiếu trạm chế tạo; viền đỏ khi nguy hiểm. Cảnh báo sinh tồn nguy hiểm (khát, đói, rét, kiệt sức, nhiễm trùng) ở lại tới khi hết.
- **Thông báo** gom dưới ☰, trùng thì gộp (×N). Lỗi ngắn hiện trên thanh công cụ, 2 giây, tối đa 3 cái.
- **Điện thoại và iPad** (`pointer: coarse`, ép bằng `localStorage.wso_touch` = `1` / `0`): khung phủ cả màn hình; joystick bên trái; nút ⚔️ đánh, 🛡️ đỡ, 💨 lộn né, ✋ tương tác (giữ: thu thập), 🔧 sửa, kỹ năng vũ khí và các ô kỹ năng đã gắn bên phải; 🗺 🎒 💬 🏃 hàng trên; không có chuột nên đòn đánh nhắm quái gần nhất trong tầm; chạm = chuột trái, hai ngón = zoom, giữ lâu trong bảng = chuột phải. Minimap và menu phải ẩn.
- **📢 Tin thế giới:** tin hệ thống của kênh Tất cả và Chợ không nằm trong khung chat. Ba chế độ (bảng 📢 hoặc Giao diện HUD): Thu gọn (mặc định: một dòng trong 5 giây), Ẩn (chỉ chấm vàng trên nút 📢), Hiện hết (trong khung chat như cũ). Bấm 📢 xem 40 tin gần nhất. Tin của thị trấn và tổ đội vẫn ở khung chat.
- Chat dài tối đa 200 ký tự, 0,5 giây một tin.

## 31. Admin

- ⚙ Admin: đóng / mở thế giới, lưu ngay, kick, chuyển ngày / đêm, đặt ngày, gọi trăng máu, gọi boss, tặng vật phẩm (tối đa 9999, cả cuộn `sk_<kỹ năng>` và `skill_fragment`), mở cổng hầm ngục thử (20 phút, chỉ ngoài trời).
- Tài khoản: tạo, đổi biệt danh, đặt lại mật khẩu, chế độ đăng ký, mã mời, duyệt tài khoản chờ.
- Tiến trình người đang online: đặt lớp, đặt bậc lớp, cộng XP thông thạo, đặt cấp kỹ năng, đặt bậc thiên phú, cộng / trừ tinh hoa, cho quay lại vòng quay, đặt cấp thợ rèn, cho bản vẽ, xem tóm tắt.
- Bản đồ: dọn ổ ngay, tới cửa ổ, mở hết bản đồ, dịch chuyển tới tọa độ.
- Lệnh `setLevel` (chỉ cho test tự động).
- **F9:** bảng đo hiệu năng (`docs/STREAMING.md`).
- **Reset thế giới** (gõ `RESET`, ô "Bản đồ mới" mặc định bật): chơi lại từ ngày 1 không cần tắt server. Mất mọi thứ trong thế giới; giữ tài khoản, mật khẩu, biệt danh, cài đặt. File cũ cất ở `data/backups/reset-world-<giờ>.json`.

## 32. NPC sống và phòng thủ khu dân cư

### Ai ở đâu

- Khoảng 140 NPC, tên không trùng nhau. Nghề mới: 🪑 thợ mộc, ⚗️ nhà giả kim, 🍳 đầu bếp, 🎓 thầy dạy lớp, 🗺️ nhà thám hiểm, ⚓ thuyền trưởng, 🔮 thợ phù phép, 🕯️ thầy triệu hồi (dịch vụ ở mục 33). Thị trấn có đủ (trừ thuyền trưởng), làng có thợ mộc, đầu bếp, thầy dạy; mỗi bến thuyền một thuyền trưởng; tiền đồn 9–10 người, thêm 3–4 nghề theo vùng.
- Thị trấn: 4 lính gác, thợ săn, kỹ sư, nông dân, chủ quán, thương nhân, thầy thuốc, thợ rèn, già làng, trinh sát, người giao nhiệm vụ. Làng: 2 lính gác, nông dân, kỹ sư, chủ quán, thương nhân, thầy thuốc, già làng, người giao nhiệm vụ. Trại: 1 lính gác và vài nghề.
- NPC thân thiện với mọi người chơi; người chơi không đánh được họ, quái thì có. Bong bóng trên đầu cho biết họ đang làm gì.

### Lịch trong ngày

- Người dân: 07–12 và 13–18 làm việc trong xưởng, tiệm của mình (đổi chỗ đứng 20 giây một lần), trưa (12–13) một phần vào quán trọ ngồi ăn, còn lại ra quảng trường trò chuyện, từ 18:00 khoảng một nửa vào quán trọ, 19:30 về nhà, ngồi ở mép giường, từ 21:00 ngủ trên giường (thiếu giường thì trải đệm). Khi làm việc họ làm đúng việc của món đồ trước mặt: đọc sổ, gõ búa, nấu nướng, sắp đồ. Nói chuyện thì người đang ngủ ra khỏi giường, người đang ngồi vẫn ngồi. Muốn nói chuyện hay dùng dịch vụ thì vào cùng phòng với họ. NPC ở trong nhà không bị quái đánh. Lính gác đi tuần ban ngày, giữ cổng từ 18:00, chia ca nghỉ nên luôn có người thức.
- Thương nhân và thợ rèn đóng cửa 19:30–06:00. Thầy thuốc và trinh sát luôn phục vụ. NPC đang đánh nhau, chạy trốn hoặc gục ngã thì không nói chuyện được; dưới 30% máu thì không phục vụ.

### Khi có quái

- Quái tới gần 8 ô quanh khu dân cư là báo động: lính gác, thợ săn, trinh sát ra đánh (không đuổi quá 12 ô), người dân chạy vào chỗ trú, thầy thuốc chữa người bị thương (cả người chơi, trong 4 ô, 3 giây một lần). Hết quái 8 giây thì thôi báo động, kỹ sư và thợ rèn đi sửa.
- Lính gác yếu máu thì lùi về chỗ thầy thuốc. Boss và NPC không đánh nhau.
- NPC hết máu thì **gục ngã**, không chết hẳn: tự dậy sau 180 giây, hoặc ngay khi được cứu (đứng cạnh bấm F, tốn một băng gạc hay thuốc).
- Máu và sát thương NPC tăng 12% mỗi ngày, tối đa ×4.
- NPC đánh đòn cuối thì người chơi gây ít nhất 5% sát thương, còn sống và ở trong 30 ô vẫn được tính là hạ quái.

### Đêm bị tấn công

- Mỗi đêm tối đa 2 khu dân cư có lính gác và có người chơi trong 60 ô bị tấn công. Số quái: 3 + 0,5 × ngày + 1,5 × số người chơi gần, tối đa 14; trăng máu ×1,5. Từ ngày 6 hoặc trăng máu có thêm quái khổng lồ.
- Quái phá **công trình làng**: 🚧 Rào chắn (phải phá mới vào trong), ⚒️ Lò rèn, 🏥 Trạm xá, 🏪 Nhà kho. Công trình hỏng thì dịch vụ của nó ngừng. Người chơi sửa được: đứng cạnh, tốn ít gỗ, đá, sợi.
- **Thưởng** một lần mỗi đêm cho ai góp ít nhất 20 điểm (đánh quái, chữa và cứu NPC, sửa công trình): (120 XP + 25 xu) × sức mạnh NPC của ngày, ×1,5 nếu không ai gục và không công trình nào hỏng. Đã thoát game vẫn nhận.

## 33. Quan hệ với NPC

Luật ở đầu `shared/npcSocial.ts`; phần xử lý ở `server/src/social.ts`; lời thoại ở `server/src/lines/`.

- Mỗi NPC có tuổi (22 trở lên), một trong 8 **tính cách** (vui vẻ, cộc cằn, nhút nhát, điềm đạm, tinh nghịch, nghiêm khắc, mơ mộng, thực tế), 2 món rất thích, 2 món ghét. Lời thoại đổi theo tính cách, nơi ở, thời tiết, đêm qua có bị tấn công không, và mức thân.
- Quan hệ tính riêng từng người chơi, 0–1000 điểm, không tự giảm, mất khi chết (permadeath).

| Mức | Điểm | Bớt giá | Mở ra |
|---|---|---|---|
| 🤍 Người lạ | 0 | 0 | |
| 💛 Người quen | 30 | 3% | lời nhờ riêng |
| 🧡 Bạn bè | 100 | 6% | mượn xưởng miễn phí; hỏi tin lạ thì được đánh dấu một nơi ẩn (mỗi ngày một lần) |
| 💚 Bạn thân | 240 | 10% | quà nhỏ 3 ngày một lần; thổ lộ |
| 💙 Tri kỷ | 450 | 15% | ngỏ lời ước hẹn |

| Việc | Điểm |
|---|---|
| Nói chuyện lần đầu trong ngày | 3 |
| Hỏi một chủ đề (2 chủ đề mỗi ngày) | 2 |
| Tặng quà (1 món mỗi ngày) | rất thích 25, thích 12, bình thường 4, ghét −6 |
| Trả nhiệm vụ | 15 |
| Băng bó, cứu dậy (1 lần mỗi ngày) | 8 |

- Không tặng được xu, dụng cụ, trang bị, đồ gắn nhân vật, nhẫn ước hẹn.
- **Hẹn hò:** chỉ với NPC trẻ và một số người trung niên; mỗi người chơi một người yêu một lúc.
  - Thổ lộ: Bạn thân + 1 💐 Bó hoa (5 thảo dược, 3 sợi, 1 vải; Bàn chế tạo).
  - Buổi hẹn, 2 ngày một lần: đi dạo (miễn phí), ăn tối (40 xu), ngắm sao (1 trà thảo dược, chỉ ban đêm, nơi thấy trời sao), câu cá (1 nước quả, chỉ trên mặt đất). Có 3 cảnh, mỗi cảnh chọn 1 trong 3 câu: hợp tính 12 điểm, thường 6, trái tính 1; cả ba hợp tính thêm 10. Đi xa, đánh nhau, có báo động hoặc 3 phút không trả lời thì buổi hẹn dở dang.
  - Ngỏ lời ước hẹn: Tri kỷ + 3 buổi hẹn + 1 💞 Nhẫn ước hẹn (4 thỏi đồng, 1 di vật, 200 xu; Bàn kim hoàn).
  - Người yêu mỗi ngày quan tâm một lần: đầy máu, No đủ chất 10 phút.
  - Quay về làm bạn: điểm còn 100, số buổi hẹn về 0.
- **Lời nhờ riêng:** mỗi NPC 1–2 việc (mang đồ, săn quái, tới một nơi), mở theo mức thân.

| Dịch vụ | Ai | Chi tiết |
|---|---|---|
| Mượn xưởng | thợ mộc (Xưởng mộc cấp 3), nhà giả kim (Phòng giả kim 2), đầu bếp (Bếp nấu 3), thợ phù phép (Bàn phù phép 3), thầy triệu hồi (Tế đàn 2) | 10 phút, ở cả nơi làm việc của họ (ở nơi khác: trong 5 ô quanh họ); 15 + 2 × cấp xu, Bạn bè miễn phí; Bạn thân +1 cấp, Tri kỷ +2 |
| Luyện tập | thầy dạy lớp, thầy triệu hồi | mỗi ngày một lần: 30 + 8 × cấp xu lấy 40 + 12 × cấp thông thạo XP thông thạo |
| Xem nhánh lớp | thầy dạy lớp, thầy triệu hồi | so sánh các nhánh kế tiếp và điều kiện còn thiếu |
| Đi thuyền | thuyền trưởng | 25 + 0,25 × số ô xu; cần cấp cổng của vùng đến, 10 giây không đánh nhau |
| Chỉ đường | thêm nhà thám hiểm | như trinh sát, 40 xu |

- Bảng 💞 Quan hệ (phím U): mọi người đã gặp, mức thân, món họ thích đã biết.
- **Chân dung:** ảnh trong `client/src/portraits/` (yêu cầu ở `docs/PORTRAITS.md`); nghề chưa có ảnh thì vẽ bằng code.

## 34. Nhiệm vụ của các thế lực

Luật ở đầu `server/src/raceQuests.ts`; nội dung ở `raceQuestData.ts`; điểm danh tiếng ở `shared/factions.ts`.

- Khoảng 200 nhiệm vụ của 12 thế lực, gắn với nơi thật trên bản đồ. Cần cấp nhân vật bằng cổng của vùng.

| Loại | Ai giao | Danh tiếng | Ghi chú |
|---|---|---|---|
| Theo vùng (9 mỗi thế lực, 3 mức) | dân thành và làng | 25 / 30 / 40 | mức 1 cần Trung lập, mức 2 Thân thiện, mức 3 Được kính trọng |
| ✨ Câu chuyện thủ đô (5 bước) | người đứng đầu, trong cung | 40 mỗi bước, bước cuối 80 | không tính vào giới hạn 5 nhiệm vụ; bước 3 và bước cuối cho bản thiết kế của tộc, bước cuối thêm 2 di vật |
| 🕊️ Chuộc lỗi | sứ giả, ngoài cổng thành | 60 | ai cũng nhận được; danh tiếng dưới 0 thì nhận lại được, từ lần hai chỉ trả danh tiếng |
| Đồng minh | dân của một tộc, trả cho sứ giả tộc kia | 25 cho cả hai | |
| ⚖️ Tranh chấp (mỗi cặp đối địch một cái) | sứ giả của cả hai bên | bên được trao +40, bên kia −30 | làm xong mới chọn trao cho ai, một lần duy nhất |

- Nhiệm vụ đưa thư trả cho người nhận. Nhiệm vụ sửa chữa: mang đủ vật liệu tới nơi thì tự dùng.
- Nhiệm vụ phụ thường cho 10 danh tiếng với tộc của người giao, nhiệm vụ tiền đồn 25.
- Giúp một tộc thì tộc đối địch bớt thiện cảm, nhưng không bao giờ tụt dưới Trung lập vì chuyện đó: chỉ chọn phe trong tranh chấp mới có thể làm một thành đóng cửa với mình.
- Sứ giả luôn ở ngoài cổng thành, ngày cũng như đêm.

## 35. Ngoại giao, đoàn buôn, giao tranh

Luật ở `server/src/diplomacy.ts`, `caravans.ts`, `skirmish.ts`, `travellers.ts`.

### Căng thẳng

- Mỗi cặp tộc đối địch (12 cặp) có mức căng thẳng 0–100, xem ở bảng Các tộc, mục "Thế cục". Thế giới mới bắt đầu ở 30–60, mỗi ngày tự đổi từ −2 đến +10. Lưu cùng thế giới.

| Việc | Căng thẳng |
|---|---|
| Đoàn buôn bị cướp | +8 đến +10 |
| Người chơi giúp đoàn buôn thắng cướp | −6 |
| Đoàn buôn tới nơi yên ổn | −1 |
| Hạ một tên phản loạn | −0,5 với mọi cặp của tộc nó |
| Nhiệm vụ của các thế lực | theo nhiệm vụ |

- Từ 70 là "căng thẳng", báo trong tin thế giới.
- **Về 0: đình chiến** 3 ngày. Thương nhân của hai tộc bán rẻ hơn 8%, đoàn buôn và khách của hai bên qua lại được. Hết hạn thì về 25.
- **Lên 100: giao tranh biên giới.** Mỗi lúc chỉ một trận. Cần có người online đủ cấp cổng của vùng đó; quá một ngày không có ai thì hai bên rút quân, về 60.

### Đoàn buôn 🐪

- Tối đa 2 đoàn một lúc, cứ 4–7 phút một đoàn, đi bộ giữa thương nhân của hai tộc không đối địch (hoặc đang đình chiến). Gồm trưởng đoàn, phu khuân vác, 2 hộ vệ. Hiện trên bản đồ kèm thời gian tới nơi; đi qua gần ai thì báo cho người đó, trừ khi tộc ấy không tin họ. Bấm F để hỏi họ đi đâu, chở gì.
- Tới nơi: hàng lên kệ của thương nhân ở đó, tới gấp đôi mức kho.
- **Bị chặn đường** (75% số chuyến, ở khoảng 35–75% quãng đường, không gần nhà hay khu dân cư): 3–6 tên phản loạn của một tộc đối địch, cấp theo nơi đó. Không ai hạ hết thì chúng bỏ đi sau 3 phút. Không có người chơi trong 45 ô thì 30% mất hàng; bỏ đi giữa trận thì 50%.
- **Mất hàng:** kho của thương nhân nơi đến hụt 25%.
- **Thưởng** một lần mỗi chuyến, xu và XP theo cấp nơi đó:
  - góp ít nhất 10% máu bọn cướp: nhận ngay khi thắng, +15 danh tiếng với tộc của đoàn;
  - đi cùng trong 14 ô ít nhất 90 giây (đường ngắn: 35% thời gian đi): nhận khi tới nơi, 60% số thưởng, +8 danh tiếng. Băng bó cho người trong đoàn tính như đi cùng thêm 30 giây.
- Người trong đoàn hết máu thì gục, cứu được bằng băng gạc hay thuốc. Khởi động lại server thì đoàn đang đi mất.

### Giao tranh biên giới ⚔️

- Nơi đất của tộc này giáp tộc kia, bãi trống, cách nhà và khu dân cư. Mỗi bên 4 lính tuần, thêm 2–3 tên phản loạn của mỗi tộc đánh cả hai bên. Kéo dài tối đa 8 phút; không có ai ở gần thì trận đứng yên, chỉ đồng hồ chạy. Người chơi không đánh được lính.
- **Đứng về một phía:** bấm F vào lính của bên đó. Cần danh tiếng Trung lập trở lên, chọn rồi không đổi. Mỗi người ở trong 22 ô làm lính bên mình đánh mạnh và chịu đòn tốt hơn 50% (tối đa 2 người).

| Kết thúc | Khi nào | Căng thẳng | Ai được thưởng |
|---|---|---|---|
| Giảng hòa | hạ hết phản loạn, không ai chọn phe | 25 | góp ít nhất 10%: xu, XP, +15 danh tiếng cả hai tộc |
| Một bên thắng | bên kia gục hết | 50 | người đứng về bên thắng ít nhất 40 giây: xu, XP, +20 bên mình, −12 bên kia. Bên thua: 40% số thưởng, +5 và −12 |
| Hòa | hết giờ, hoặc hai bên cùng gục | 60 | như bên thua |

- Ai không chọn phe mà góp ít nhất 10% vào việc hạ phản loạn thì khi không giảng hòa được 60% số thưởng, +5 danh tiếng mỗi tộc.

### Khách ở thành phố khác

- Tối đa 8 NPC sang ở nhờ quán trọ của thủ phủ hoặc thị trấn tộc khác 2–4 ngày, mỗi nơi 2 người. Họ kể chuyện nơi đang ở; dịch vụ của họ nghỉ tới khi về. Họ chỉ đi và về khi không có người chơi ở gần hai nơi.
- Không bao giờ đi: lính gác, thương nhân, thầy thuốc, thợ rèn, người giao nhiệm vụ, chủ quán, già làng, thuyền trưởng, sứ giả, người đứng đầu, người yêu của người chơi, người đang cho mượn xưởng.

## 36. Các vị thần

Luật ở đầu `shared/gods.ts`, `shared/trials.ts`; server `gods.ts`, `blessings.ts`, `godTrials.ts`, `godTrialList.ts`.

- **Theo một vị thần:** từ cấp 12, ở miếu của vị thần đó hoặc bàn thờ trong đền (đứng trong 3 ô). Mỗi lúc một vị. Rời đi thì giữ một phần ba ơn thần, còn các thử thách đã qua thì giữ nguyên. Mất hết khi chết (permadeath).
- **Ơn thần** 0–1000, từ việc vị thần ấy quý, tối đa 80 mỗi ngày (vị thần không theo: 20). Làm điều cấm kỵ thì mất ơn.
- **Thử thách:** mỗi vị ba thử thách, ở 150 / 450 / 900 ơn thần và cấp 15 / 40 / 75, bắt đầu ở đền, cần 10 giây không đánh nhau. Chơi một mình trong phòng riêng, không chết được: thua thì ra ngoài, máu, trạng thái, độ bền, mũi tên trở lại như trước, 60 giây sau thử lại. Sát thương trong đó tính theo phần máu của mình nên trang bị không quyết định. Thắng: 600 / 2.500 / 8.000 XP, 4 / 10 / 20 tinh hoa và một phước lành.
- **Phước lành:** mỗi lúc dùng một cái, đổi ở đền thờ, dùng bằng phím phước lành.

| Thần | Triều | Quý (ơn mỗi lần) | Kỵ |
|---|---|---|---|
| ☀️ Solara, Nữ thần Bình Minh | Bình Minh | hạ xác sống 2, sống qua đêm 25, giữ khu dân cư 30, chữa người khác 3 | bỏ mặc NPC gục (−20) |
| 🌊 Thalor, Thần Thủy Triều | Bình Minh | câu cá 4, lặn 10, hạ quái biển 2, tìm nơi mới 8 | không |
| 🌿 Sylvara, Mẹ Rừng | Bình Minh | gieo hạt 2, thu hoạch 4, chữa bệnh 6, cứu NPC gục 15 | giết thú hiền (−5) |
| ⚒️ Durgrim, Thần Lò Rèn | Bình Minh | rèn đồ 5, đào hết mạch đá 1, sửa 3, hạ tinh anh 4 | bỏ nhiệm vụ (−25) |
| 🌙 Nyxara, Nữ thần Đêm | Hoàng Hôn | hạ quái ban đêm 2, mở rương 6, tìm nơi mới 8, sống qua đêm 10 | không |
| ⚡ Vaelor, Thần Bão Tố | Hoàng Hôn | hạ tinh anh 6, hạ boss 30, đi 100 ô 1 | chết trước boss (−40) |
| 🕯️ Morrigan, Người Đưa Lối | Hoàng Hôn | hạ xác sống 2, hạ quỷ 2, cứu NPC gục 15, giữ khu dân cư 15 | bỏ mặc NPC gục (−20) |
| 🐍 Ssethis, Mẹ Rắn | Hoàng Hôn | pha thuốc 5, chữa bệnh 4, hạ tinh anh 4, thu hoạch 1 | bỏ nhiệm vụ (−25) |

| Thần | Thử thách → phước lành (hồi) |
|---|---|
| Solara | 1. Giữ Lửa → 🏮 **Đèn Mặt Trời** (tự có): Mình tỏa sáng 6 ô, xua cả vùng tối; quái bóng tối không ẩn thân được trong vùng sáng.<br>2. Đoàn Hành Hương → 🔆 **Vòng Bình Minh** (3 phút): Dựng một vòng sáng 5 giây: quái thường không bước vào được.<br>3. Tia Sáng Đầu Tiên → 🌅 **Bình Minh Thứ Hai** (60 phút): Một đòn đáng lẽ giết mình thì còn 1 máu và quái quanh mình bị đẩy lùi. |
| Thalor | 1. Cuộc Đua Dòng Chảy → 💧 **Hơi Thở Thủy Triều** (tự có): Hạ quái dưới nước trả lại 15 giây không khí.<br>2. Nhịp Triều → 👣 **Đi Trên Nước** (tự có): Đi bộ trên nước sâu không cần thuyền (không qua được vùng khóa).<br>3. Trái Tim Vực Thẳm → 🌀 **Sóng Kéo** (60 giây): Gọi một dòng nước kéo mọi quái thường trong 6 ô về một điểm. |
| Sylvara | 1. Khu Vườn Khát → 🦌 **Hòa Ước Muông Thú** (tự có): Thú trung lập và thú rừng không tự tấn công mình.<br>2. Lùa Nai Về Rừng → 🌱 **Bước Chân Xanh** (10 phút): Cây trong luống đất quanh mình chín ngay.<br>3. Cơn Điên Của Muông Thú → 🌳 **Đường Rễ** (15 phút): Bước vào một cây lớn và ra ở cây lớn khác đã đánh dấu. |
| Durgrim | 1. Nhịp Búa → 🧰 **Đe Lưu Động** (10 phút): Sửa đồ của mình ở bất cứ đâu, tốn nguyên liệu như ở công trình.<br>2. Tiếng Vọng Trong Đá → ⛏️ **Nghe Quặng** (60 giây): Thấy mọi mạch quặng trong 30 ô trong 20 giây.<br>3. Chống Trời → 🧱 **Tường Đá Thánh** (90 giây): Dựng một bức tường 5 ô trong 10 giây. |
| Nyxara | 1. Lối Đi Không Tiếng → 👤 **Màn Đêm** (tự có): Ban đêm và trong bóng tối, quái chỉ nhận ra mình khi còn cách nửa tầm.<br>2. Ký Ức Của Nến → 👁️ **Mắt Bí Mật** (2 phút): Hiện rương, ghi chép và lối ẩn trong 25 ô.<br>3. Ba Pho Tượng → 🌑 **Bước Bóng** (20 giây): Dịch chuyển tới bóng của một mục tiêu trong 7 ô. |
| Vaelor | 1. Đấu Trong Bão → 💨 **Lướt Bão** (12 giây): Lao 4 ô, xuyên qua quái.<br>2. Mắt Bão → 🎯 **Thách Đấu** (45 giây): Thách một quái: trong 15 giây nó chỉ đánh mình và mọi quái khác lờ mình đi.<br>3. Dẫn Sét → 🌩️ **Cơn Giận Trời** (2 phút): Đánh dấu một vùng, 2 giây sau sét đánh xuống. |
| Morrigan | 1. Hồn Bước Theo Sau → 📜 **Lời Cuối** (tự có): Quái tinh anh hạ được để lại lời trăng trối: chỉ một nơi ẩn hoặc điểm yếu của boss gần nhất.<br>2. Ba Cánh Cổng → 🕊️ **Hồn Dẫn Đường** (5 phút): Gọi một hồn dẫn đường tới mục tiêu nhiệm vụ đang theo dõi.<br>3. Ngọn Nến Đời Mình → ⚰️ **Đổi Một Đoạn Đường** (30 phút): Về ngay cột dịch chuyển đã kết nối gần nhất, kể cả đang đánh nhau. |
| Ssethis | 1. Đúng Liều → 🐍 **Lột Da** (90 giây): Xóa mọi hiệu ứng xấu, để lại một lớp da làm mồi nhử 4 giây.<br>2. Dưới Mắt Mẹ Rắn → ⚗️ **Vạc Bỏ Túi** (5 phút): Pha thuốc ở bất cứ đâu như đứng cạnh Phòng giả kim cấp cao nhất mình có.<br>3. Nọc Và Thuốc → 👁️ **Ánh Nhìn Hóa Đá** (60 giây): Quái thường đang nhìn mình trong 5 ô hóa đá 3 giây. |

- **Ấn phong:** ba vị thần sa ngã (Morvath, Ishkara, Belthas) mỗi vị một ấn đã vỡ ở Thần Vực Sa Ngã. Cả server góp 120 vầng quang vỡ, 40 quả ambrosia, 20 di vật mỗi ấn (8 XP mỗi món). Dựng xong thì đất mục trong 24 ô quanh nó lành hẳn, mãi mãi.
- **🏮 Đèn Đầu Tiên:** từ cấp 60 và đã qua một thử thách của vị thần mình theo. Nhận lời ở đền → hỏi dấu vết ở miếu của 3 vị thần triều kia → góp sức hạ một vị thần sa ngã → mang 10 quả ambrosia về đền. Triều giữ đèn: phước lành của người theo triều đó hồi nhanh hơn 25%, tới khi triều kia lấy lại. Thưởng 2.500 XP, 12 tinh hoa, 60 ơn thần.
- Admin: đặt thần và ơn thần, cho chơi thử một thử thách, đặt phần trăm ấn phong.

## 37. Chủng tộc

Luật ở `shared/races.ts`. Chọn lúc tạo nhân vật (`Look.race`), không đổi được trong đời đó. Tộc nào cũng chọn được mọi lớp, mọi đồ; mỗi tộc chỉ có một năng khiếu nhỏ và danh tiếng lúc bắt đầu.

| Tộc | Năng khiếu | Tác dụng |
|---|---|---|
| 🧑 Người | Ham học | +5% XP |
| 🧝 Elf | Con của rừng | Hái lượm và đốn cây: 8% được thêm một đơn vị |
| ⚒️ Người lùn | Tay búa | Đập đá và quặng: 8% được thêm một đơn vị |
| 👺 Yêu tinh | Mặc cả | Mua của NPC rẻ hơn 5% |
| 💧 Slime | Thân mềm | Khát chậm hơn 15% |
| 🐲 Long nhân | Máu rồng | Ấm hơn 4 °C khi lạnh |
| 💀 Vong nhân | Xác lạnh | Đói chậm hơn 15% |
| 🧛 Ma cà rồng | Mắt đêm | Nhìn xa hơn 2 ô trong bóng tối |
| 😈 Quỷ | Hồn lửa | Dung nham và bỏng đau ít hơn 20% |
| 🧚 Tiên | Bụi tiên | Hồi thể lực nhanh hơn 8% |
| 🐍 Lamia | Máu độc | Độc đau ít hơn 30% |
| 🔱 Người Atlantis | Mang cá | Nín thở dưới nước lâu hơn 50% |

- Thiên sứ là tộc của NPC, người chơi không chọn được.
- **Ngoại hình:** dáng nam / nữ, da, tóc, màu tóc, mắt, khuôn mặt, dấu vết, râu và hai nét riêng của tộc (tai, sừng, cánh, vảy…). Đổi lại lúc nào cũng được ở ☰ → 👗 Ngoại hình (trừ tộc).
- **Tủ đồ:** 10 ô đồ trang trí (trang phục, mũ nón, trên mặt, găng, giày, áo choàng, sau lưng, trang sức, vỏ vũ khí, hào quang). Không có chỉ số, không mua bán, mở theo cấp; một số món chỉ hợp vài tộc. Ẩn được đồ đang mặc. Mọi người chơi khác đều thấy. Dữ liệu ở `shared/appearance.ts`.
- Nhân vật từ thế giới bản 7 (trước khi có chủng tộc) được chọn tộc và ngoại hình lại một lần khi vào; cấp, lớp, đồ, nhà còn nguyên.
- NPC mỗi tộc có tuổi, giờ giấc (huyết tộc và vong nhân thức ban đêm), lời nói, nhà cửa và nội thất riêng.

## 38. Các tầng thế giới

Luật ở đầu `shared/layers.ts`, `underwater.ts`; server `layers.ts`, `mapgenLayers.ts`. Một lưới 768 × 2048: mặt đất là 768 hàng đầu, các tầng khác nằm bên dưới. Client chỉ nhận địa hình của tầng đang đứng.

| Vùng | Tầng | Cấp | Nguy hiểm | Chúa vùng |
|---|---|---|---|---|
| 🍄 Hang Rễ Sắt | ⛏️ Lòng đất | 15–26 |  | Đại Vương Gặm Rễ |
| ⚒️ Đại Sảnh Lò Đá | ⛏️ Lòng đất | 24–36 |  | Rồng Đá Mù |
| 💎 Động Pha Lê | ⛏️ Lòng đất | 28–42 | khí độc | Slime Hoàng Đế |
| 🐍 Cung Điện Rắn | ⛏️ Lòng đất | 44–58 | khí độc | Nữ Hoàng Medusa |
| ⚰️ Vương Quốc Hầm Mộ | 🕳️ Vực sâu | 72–86 | luôn tối | Vua Xương Vĩnh Hằng |
| 😈 Vực Quỷ | 🕳️ Vực sâu | 78–92 | dung nham | Quỷ Vương Asmodai |
| 🐠 Rạn San Hô | 🌊 Đáy biển | 50–60 | cần nín thở | Cua Vương Rạn |
| 🔱 Atlantis | 🌊 Đáy biển | 58–74 | cần nín thở | Leviathan |
| 🍃 Tán Cây Cổ | 🌳 Tán cây | 12–22 |  | Nữ Hoàng Bướm Đêm |
| 🐉 Đỉnh Long Tích | ☁️ Tầng trời | 62–78 | không khí loãng | Long Mẫu Bão Tố |
| ✨ Thần Giới | ✨ Thần giới | 88–100 |  | Người Gác Cổng Trời |
| 💔 Thần Vực Sa Ngã | ✨ Thần giới | 92–100 | tha hóa | Thần Sa Ngã Morvath |

- **Lối đi giữa các tầng** (cửa hang, cầu thang, thang cây, đường hầm núi, chỗ lặn, cổng phép, Cổng trời): đứng cạnh bấm F, cần đủ cấp cổng của vùng cao hơn và 5 giây không đánh nhau. Có vài lối ẩn. Cột dịch chuyển cũng đi được giữa các tầng.
- Tầng không có trời thì không mưa, không nắng, nhiệt độ cố định, pin mặt trời không chạy, xác sống không cháy nắng. Sự kiện thế giới và xác sống săn đêm chỉ có trên mặt đất. Nhà luôn ở vùng khởi đầu.
- Không tự xây được ở đáy biển và Thần giới.
- **Dưới nước:** nín thở 100 giây (Đồ lặn +140, Áo choàng thủy triều +260 và bơi nhanh hơn; người Atlantis ×1,5). Đầy lại trong 4 giây ở lỗ khí, trong nhà hoặc cạnh lối đi. Hết hơi thì mất 5% máu mỗi giây. Bơi ×0,85, dòng nước đẩy đi, chạy nhanh tốn hơi ×1,6. Cung nỏ chỉ còn 60% tầm, bỏng còn một nửa, sét ×1,25.
- **Tha hóa** (Thần Vực Sa Ngã): đứng trên đất ô uế thì tăng 1,5 mỗi giây, gần bàn tế giảm 12 mỗi giây; đầy 100 thì một Tiếng vọng rỗng cùng cấp tới săn. Nước thánh chặn được.

## 39. Các tộc, thành phố và danh tiếng

Luật ở đầu `shared/factions.ts`; server `factions.ts`, `cities.ts`. Bảng Các tộc: phím `,`.

| Thế lực | Tộc | Thủ phủ | Đất | Đồng minh | Đối địch |
|---|---|---|---|---|---|
| 🏰 Vương Quốc Loài Người | Người | Vọng Thành | Rừng khởi đầu | Vương Quốc Lò Đá, Hội Đồng Tán Cây | Lãnh Địa Huyết Sắc, Triều Đình Vực Thẳm |
| 🌳 Hội Đồng Tán Cây | Elf | Lunaril | Tán Cây Cổ, Rừng Xanh Thẳm | Vương Quốc Loài Người, Cộng Đồng Pha Lê | Liên Minh Rễ Sắt, Long Tích Hội |
| 🍄 Liên Minh Rễ Sắt | Yêu tinh | Chợ Rễ Sắt | Hang Rễ Sắt | Triều Đình Vực Thẳm, Cộng Đồng Pha Lê | Hội Đồng Tán Cây, Vương Quốc Lò Đá |
| ⚒️ Vương Quốc Lò Đá | Người lùn | Khazgrim | Đại Sảnh Lò Đá, Núi Đá Lở | Vương Quốc Loài Người, Long Tích Hội | Liên Minh Rễ Sắt, Triều Đình Vực Thẳm |
| 💎 Cộng Đồng Pha Lê | Slime | Hồ Ngân | Động Pha Lê, Đầm Lầy Thì Thầm | Hội Đồng Tán Cây, Đế Chế Atlantis | Vương Quốc Lãng Quên |
| 🦇 Lãnh Địa Huyết Sắc | Ma cà rồng | Lâu đài Valmora | Cao Nguyên Băng Giá | Vương Quốc Lãng Quên, Triều Đình Vực Thẳm | Vương Quốc Loài Người, Điện Chư Thần |
| 🐍 Triều Đình Rắn | Lamia | Nagarath | Cung Điện Rắn, Sa Mạc Thiêu Đốt | Đế Chế Atlantis | Long Tích Hội, Điện Chư Thần |
| 🐉 Long Tích Hội | Long nhân | Drakmar | Đỉnh Long Tích, Núi Lửa Tro Tàn | Vương Quốc Lò Đá | Hội Đồng Tán Cây, Triều Đình Rắn |
| 💀 Vương Quốc Lãng Quên | Vong nhân | Mortwyn | Vương Quốc Hầm Mộ, Vùng Đất Bóng Tối | Lãnh Địa Huyết Sắc | Cộng Đồng Pha Lê, Điện Chư Thần |
| 😈 Triều Đình Vực Thẳm | Quỷ | Pandemora | Vực Quỷ | Liên Minh Rễ Sắt, Lãnh Địa Huyết Sắc | Vương Quốc Loài Người, Vương Quốc Lò Đá |
| 🔱 Đế Chế Atlantis | Người Atlantis | Atlantis | Atlantis, Rạn San Hô, Bờ Biển Vực Thẳm | Cộng Đồng Pha Lê, Triều Đình Rắn | Triều Đình Vực Thẳm |
| ✨ Điện Chư Thần | Thiên sứ | Elysar | Thần Giới, Quần Đảo Thiên Không |  | Vương Quốc Lãng Quên, Lãnh Địa Huyết Sắc |

- Mỗi thủ phủ có tường, cổng, cung điện, chợ, quán trọ, xưởng, trạm xá, thư viện, đền… đều vào được, và người đứng đầu có câu chuyện riêng (mục 34).
- **Danh tiếng** −1000 đến 1000, riêng từng người, mất khi chết. Lúc đầu: tộc mình +150, tộc đối địch với tộc mình −50, không bao giờ dưới Trung lập.

| Mức | Từ | Giá | Vào thành | Lính gác |
|---|---|---|---|---|
| ⚔️ Thù địch | −1000 | ×2 | không | tấn công |
| 👁️ Dè chừng | −400 | ×1,25 | không | nhắc 8 giây rồi đưa ra cổng |
| ⚪ Trung lập | −100 | ×1 | được | để yên |
| 🟢 Thân thiện | 200 | ×0,95 | được | đánh giúp |
| 🔵 Được kính trọng | 500 | ×0,9 | được | đánh giúp |
| 🟣 Người bạn của tộc | 850 | ×0,85 | được | đánh giúp |

| Việc | Điểm | Tối đa mỗi ngày |
|---|---|---|
| Nhiệm vụ / chuyện lớn của tộc | 25 / 80 | |
| Hạ một tên phản loạn của tộc đó | 1 | 30 |
| Hạ chúa vùng của họ | 40 | 80 |
| Dọn ổ quái trên đất họ | 30 | 60 |
| Giữ khu dân cư khi bị tấn công | 40 | 80 |
| Buôn bán / tặng quà / sửa công trình | 1 / 2 / 3 | 10 / 6 / 15 |
| Cống phẩm cho sứ giả | 15 | 45 |

- Đồng minh của họ được thêm 25% số điểm, đối địch bị trừ 20%.
- Mức cao mở hàng riêng và bản thiết kế của tộc ở thương nhân, nhiệm vụ khó hơn. Giá không bao giờ dưới 70% giá gốc.
- Mỗi tộc có một **bọn phản loạn** không theo triều đình nào, luôn đánh người.

## Đã bỏ

- Lõi nhà không cấp, bấm E để mở kho, ngủ cạnh Lõi nhà: thay bằng nhà có bên trong, 8 cấp, kho và giường là đồ đặt.
- Đặt công trình chế tạo, rương, giường ngoài trời: chỉ đặt trong nhà.
- Ô "cửa khóa" của phòng thí nghiệm: thay bằng cửa nhà cần Thẻ từ.
- Hàng rào, cấp nhà, giáp nhà, gia cố nhà: thay bằng nhà có bên trong, đất riêng và tự xây.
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
- Lớp mở bằng cuộn lớp, mở nhiều lớp và đổi qua lại, lớp ẩn: thay bằng thức tỉnh và một dòng lớp tiến hóa.
- Vòng quay lúc tạo nhân vật: dời sang lúc thức tỉnh.
- Ba bộ trang bị (Thợ săn, Tinh thạch, Cổ vương), Kiếm hộ vệ, ô trang bị "Vũ khí": thay bằng hệ 10 bậc.
- Cấp tối đa 30; hầm ngục mạnh theo ngày và ×3.
- Chế tạo từ bảng C, chế không cần trạm, năm loại lò rèn riêng, Trạm y tế, chế cuộn ở bảng J: thay bằng 9 công trình chế tạo có cấp.
- Tự chọn mục tiêu khi đánh, phím Cách để đánh con gần nhất, chuột trái vừa đánh vừa chặt cây, phải cầm rìu cuốc mới thu thập: thay bằng đánh theo hướng, lộn né và thu thập bằng F.
- Kỹ năng Q Z X V, tương tác E, thanh công cụ 1–6 (còn trong kiểu phím "Kiểu cũ").
