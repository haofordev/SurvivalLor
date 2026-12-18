# Luật chơi Wood Survival Online

Toàn bộ luật chơi, để người và Claude hiểu game mà không cần đọc code. Số liệu lấy từ code ngày 2026-12-17.

- Nguồn sự thật luôn là code:
  - `shared/constants.ts`, `shared/data.ts`, `shared/progression.ts`, `shared/house.ts`, `shared/time.ts`, `shared/shop.ts`, `shared/trade.ts`, `shared/gear.ts`, `shared/dungeon.ts`, `shared/combat.ts`, `shared/skills.ts`, `shared/classes.ts`, `shared/power.ts`, `shared/status.ts`, `shared/rarity.ts`;
  - các hằng số trong `server/src/*.ts`.
- Đổi luật hay số liệu trong code thì sửa file này cùng lúc.
- Ký hiệu **(v3)**: luật của bản "chế độ nhà" (protocol v3), lên server thật ngày 2026-12-17. Luật v2 bị thay thế được ghi chú ở từng mục.

> **Từ 2026-12-18 (bản đồ lớn + tự xây, mục 39–41):** không còn hàng rào, cấp nhà, giáp nhà, màn sương, ổ quái kiểu cũ (mọc lại hôm sau), vùng tài nguyên 192 × 192. Các mục 1, 7 (phần hàng rào, màn sương), 9, 10, 11, 12, 13 (phần cấp nhà) và các nhiệm vụ nâng nhà ở mục 17 là luật cũ, giữ lại để tham khảo. Luật mới ở mục 39–41 thắng khi mâu thuẫn.

## 1. Vòng chơi (v3)

1. Lần đầu vào game, mỗi người được cấp sẵn **một ngôi nhà có hàng rào**:
   - ở một chỗ ngẫu nhiên, cách nhà người khác ít nhất 40 ô (bản đồ tính sẵn khoảng 19–20 chỗ như vậy; hết chỗ thì người đến sau được đặt ở chỗ nới lỏng, cách nhà khác khoảng 27 ô);
   - nằm giữa một **vùng tài nguyên** riêng;
   - kèm một **thiên phú bẩm sinh** ngẫu nhiên +5;
   - kèm **Rìu đá và Cuốc đá miễn phí** (từ 2026-12-17, mục 5).
2. Ban ngày: thu gỗ, đá, sợi; chế tạo công cụ; **nâng cấp, gia cố, sửa nhà**; mua bán với người khác; tìm **rương báu ẩn**.
3. Ban đêm (ngắn, 3 phút): **số quái đến phá nhà bằng số ngày** (đêm 1: 1 con, đêm 2: 2, đêm 3: 3…). Ra khỏi rào ban đêm thì bị **xác sống săn** và chúng đuổi tới tận nhà (mục 8). Hàng rào chặn quái nhưng mất giáp sau mỗi đòn; mỗi con đánh tối đa **10 đòn** rồi bỏ đi. **Không đánh xuyên hàng rào được**. Ngoài hàng rào có **màn sương** (mục 7) làm người chơi rất yếu, nên ban đêm ở trong rào: bắn **cung** qua rào và sửa nhà bằng gỗ.
4. Mỗi ngày quái mạnh hơn. Mỗi ngày thứ 3 là **Đêm trăng máu**.
5. Một **chuỗi nhiệm vụ** (kịch bản) dẫn đường từ ngày 1 tới khi hạ boss.

Không còn xây tường hay công trình (v3). Không PvP. Chết không mất đồ.

## 2. Tài khoản và thế giới

- **Tự đăng ký** (từ 2026-12-18): ở màn đăng nhập bấm "Tạo tài khoản", nhập tên đăng nhập 3–16 ký tự `a-z A-Z 0-9 _`, mật khẩu tối thiểu 4 ký tự (gõ hai lần), biệt danh (không bắt buộc), rồi vào game luôn. Mỗi máy tạo tối đa 5 tài khoản mỗi giờ. Admin vẫn tạo được tài khoản trong ⚙ Admin. (Trước đó: chỉ admin tạo tài khoản.)
- Biệt danh: tối đa 20 ký tự, có dấu được, hiện thay tên đăng nhập. Người chơi tự đổi bằng `/nick <tên>` (5 giây mới đổi được một lần); `/nick` không kèm gì để xóa. Admin cũng đổi được.
- Có **một** tài khoản admin.
- **Thế giới luôn mở** (từ 2026-12-18): server khởi động là thế giới mở, không cần admin. Admin vẫn có thể tạm đóng để bảo trì (mọi người ngồi phòng chờ, vẫn chat được); khởi động lại server thì tự mở lại. Bỏ tùy chọn "Tự đóng khi admin thoát". (Trước đó: thế giới đóng tới khi admin bấm "Mở thế giới".)
- Đăng nhập cùng tài khoản ở nơi khác thì phiên cũ bị thay (mã 4003). Admin có thể kick (mã 4002).
- Thời gian trong game, rương báu xuất hiện lại, boss hồi sinh… chỉ trôi khi thế giới đang **mở**.
- Lưu tự động mỗi 60 giây. Sao lưu mỗi 10 phút, giữ 10 bản gần nhất.

## 3. Thời gian, ngày và đêm

- Một vòng 16 phút thật:
  - **ngày 13 phút** (06:00 → 20:00 trong game);
  - **đêm 3 phút** (20:00 → 06:00). Trước đây đêm 7 phút; đêm ngắn để nhanh qua tối.
  - Chỉnh trong `data/config.json` (`daySeconds`, `nightSeconds`). Mặc định trong code chỉ dùng khi file chưa có giá trị: server cũ đã ghi sẵn `nightSeconds: 420` thì phải sửa tay thành 180.
- Trời tối dần 18:30 → 20:00, sáng dần 05:00 → 06:00.
- Ngày đếm từ 1. Ngày mới bắt đầu lúc bình minh.
- **Đêm trăng máu**: đêm của mọi ngày chia hết cho 3 (ngày 3, 6, 9…), chỉnh bằng `bloodMoonEvery`.
- (v3) Thông báo lớn:
  - lúc 18:30: "🌙 Đêm thứ N", kèm số quái sẽ đến phá nhà, số giáp mất mỗi đòn, cảnh báo màn sương và xác sống săn ngoài rào;
  - bình minh: "☀️ NGÀY N", kèm XP cho người còn sống;
  - HUD đếm ngược "Trời tối sau m:ss" / "Trời sáng sau m:ss".

## 4. Nhân vật

| Chỉ số | Giá trị |
|---|---|
| Máu | **10 × cấp** (+ thiên phú). Hồi 0,5% máu tối đa mỗi giây (đầy sau 200 giây) khi đói trên một nửa và đã 5 giây không bị đánh |
| Đói | **10 × cấp**, tụt hết trong 12 phút ở mọi cấp (thiên phú làm chậm). Đói = 0 thì mất 1% máu tối đa mỗi giây (100 giây là chết) |
| Thể lực | **10 × cấp** (+ thiên phú). Mỗi đòn đánh hoặc thu thập tốn **1** (trước 2026-12-17: 5). Tự hồi từ cạn tới đầy trong **60 giây** (bắt đầu 1 giây sau lần đánh cuối; trước 2026-12-17 hồi 15/giây). Ăn hoặc uống nước để hồi nhanh |
| Tốc độ | **3,5 ô/giây** (trước 2026-12-17: 4,5). Ngay sau mỗi đòn đánh, thu thập hoặc phát bắn thì chỉ còn **50%** trong **0,45 giây** (`ATTACK_SLOW_*` trong `shared/constants.ts`), để đánh rồi chạy (hit and run) không còn dễ |
| Túi đồ | 24 ô, trong đó 6 ô đầu là thanh công cụ (phím 1–6); thêm 4 ô trang bị (mục 24) |

- **Chỉ số theo cấp** (từ 2026-12-17, `VITAL_PER_LEVEL` trong `shared/constants.ts`, hàm `vitalMax`): máu, đói, thể lực tối đa là 10 ở cấp 1, mỗi cấp +10 (cấp 10: 100, cấp 30: 300). Trước đó ai cũng 100.
  - Lên cấp: cả ba mức tối đa tăng 10, và giá trị hiện tại cũng tăng 10.
  - Hồi máu, tụt đói, chết đói tính theo phần trăm mức tối đa, nên nhanh chậm như nhau ở mọi cấp.
  - Sát thương của quái và lượng hồi của đồ ăn, băng gạc là số cố định: cấp thấp rất mỏng máu (cấp 1 chịu được khoảng 1 đòn sói), một quả mọng gần như no hẳn.
  - Thể lực: cấp 1 đánh được 10 đòn liền, cấp 2 được 20 (bằng trước đây), cấp càng cao càng đánh lâu.
- **Chết:** không mất đồ. Hồi sinh **tại nhà mình** (v3; trước đây là giường hoặc nhà chính) với máu và thể lực đầy, đói ít nhất một nửa.

## 5. Thu thập tài nguyên

| Nguồn | Máu | Cho |
|---|---|---|
| Cây | 20 | Gỗ |
| Đá | 20 | Đá |
| Bụi cây | 4 | Quả mọng + Sợi |

- Mỗi đòn trừ "sức thu thập" máu của nguồn và cho bấy nhiêu tài nguyên.
- **Cây và đá cần dụng cụ** (từ 2026-12-17, `NodeDef.tool` trong `shared/data.ts`): chặt cây phải cầm rìu, đập đá phải cầm cuốc. Tay không, cầm vũ khí (giáo, kiếm, cung) hay cầm sai dụng cụ thì không thu được gì, không tốn thể lực, và hiện nhắc "Tay không không chặt cây được: cầm 🪓 Rìu đá (phím 1)". Bụi cây hái bằng gì cũng được.
- **Dụng cụ miễn phí** (từ 2026-12-17, `STARTER_TOOLS`, `server/src/starter.ts`): mỗi nhân vật được phát một lần Rìu đá và Cuốc đá khi vào thế giới (nhân vật mới: ô 1 và 2 của thanh công cụ). Nhân vật cũ nhận ở lần vào kế tiếp. Món đã có (trong túi hoặc kho nhà) thì không phát thêm. Túi đầy thì chờ lần vào sau. Lưu bằng cờ `kit` trong save người chơi.
- Sức thu thập = công cụ + thiên phú: Rìu đá 3 với cây, Cuốc đá 3 với đá, bụi cây 1 với mọi món. Thiên phú Tiều phu, Thợ mỏ chỉ cộng khi đang cầm đúng dụng cụ.
- **Từ 2026-12-18 tài nguyên mọc lại** (mục 36); đoạn dưới là luật cũ.
- **Tài nguyên không mọc lại** (2026-12-17, cờ `NODES_REGROW` trong `shared/constants.ts`): cây, đá, bụi khai thác hết là mất hẳn. Quanh nhà cạn dần nên người chơi phải đi ngày càng xa.
  - Cả bản đồ lúc tạo có khoảng 2.000 cây (≈ 40.000 gỗ), 1.100 tảng đá (≈ 22.000 đá), 1.200 bụi (≈ 4.800 sợi và 4.800 quả mọng), dùng chung cho mọi người.
  - Nguồn vẫn còn mãi: rương báu (xuất hiện lại sau 15 phút), quái rơi đồ (sói cho thịt, xác sống cho sợi và xu), chợ.
  - Trước đây cây mọc lại sau 5 phút, đá 7 phút, bụi 3 phút, đúng chỗ cũ.

## 6. Vật phẩm và chế tạo

| Vật phẩm | Loại | Sát thương / hồi đòn | Khác |
|---|---|---|---|
| Tay không | | 5 / 0,5 giây | không chặt cây, đập đá được (từ 2026-12-17) |
| Rìu đá | công cụ | 8 / 0,6 giây | chặt cây 3 |
| Cuốc đá | công cụ | 7 / 0,6 giây | đập đá 3 |
| Giáo | vũ khí | 14 / 0,85 giây | với xa 2,4 ô, đẩy lùi quái 0,7 ô (không đẩy boss). Trước 2026-12-17 tối: 12 / 0,7 |
| Kiếm đá | vũ khí | 16 / 0,55 giây | cân bằng, chí mạng 8% |
| Kiếm hộ vệ | vũ khí | 30 / 0,6 giây | với xa 1,8 ô, chí mạng 12%, mỗi đòn tốn 2 thể lực |
| Cung gỗ | vũ khí tầm xa | 6 / 0,8 giây | bắn xa 8 ô, bắn qua hàng rào, mỗi phát tốn 1 mũi tên, mũi tên bay 14 ô/giây (sát thương khi tới nơi), chí mạng 10%. Trước: 10, rồi 5 |
| Quả mọng | ăn | | +8 đói, +15 thể lực |
| Thịt sống | ăn | | +5 đói, +10 thể lực |
| Thịt nướng | ăn | | +30 đói, +10 máu, +50 thể lực |
| Băng gạc | y tế | | +30 máu |
| Bình nước | uống | | +60 thể lực. Mua ở cửa hàng |

- **Uống nước** (từ 2026-12-17): đứng sát sông, hồ (cách ô nước không quá 1,5 ô) và bấm F khi không cầm đồ ăn: thể lực hồi đầy ngay, mỗi giây uống được một lần. Ở xa nước thì uống Bình nước.

Tài nguyên khác: Gỗ, Đá, Sợi, Mũi tên, Xu, Mảnh cổ vật, 🔷 Tinh thạch (từ 2026-12-17, chỉ có trong hầm ngục, mục 23), 📜 Cuộn lớp (từ 2026-12-18, mục 26). Trang bị (áo giáp, găng, giày, vũ khí trang bị) ở mục 24. Mọi vật phẩm cộng dồn được tối đa **9999 mỗi ô** (`STACK_MAX`; trước 2026-12-17: tài nguyên 99, xu 999, mảnh cổ vật 50, đồ ăn 20–30, băng gạc 10). Công cụ và vũ khí không cộng dồn.

- **Bỏ đồ** (từ 2026-12-18): trong túi đồ (I) bấm một ô, nhập số lượng (mặc định cả chồng) rồi bấm **🗑 Bỏ** hai lần. Đồ bị vứt hẳn, không lấy lại được (C2S `discard`).

| Công thức | Nguyên liệu | Cần |
|---|---|---|
| Rìu đá | 6 gỗ, 4 đá | |
| Cuốc đá | 6 gỗ, 6 đá | |
| Giáo | 8 gỗ, 4 sợi, 2 đá | |
| Băng gạc | 6 sợi | |
| Kiếm đá | 5 gỗ, 12 đá, 4 sợi | Bàn chế tạo |
| Thịt nướng | 1 thịt sống | Lửa trại |
| Kiếm hộ vệ | 2 mảnh cổ vật, 20 đá, 10 gỗ | Bàn chế tạo |
| Cung gỗ | 10 gỗ, 8 sợi | |
| Mũi tên ×10 | 3 gỗ, 2 đá, 2 sợi | |

- Chế tạo xong ngay lập tức, mỗi lần +4 XP.
- **Công cụ và vũ khí chỉ chế tạo được khi chưa có** (từ 2026-12-17, hàm `craftOnce` trong `shared/trade.ts`): rìu, cuốc, giáo, kiếm đá, kiếm hộ vệ, cung.
  - Đang có món đó trong túi đồ hoặc trong kho nhà mình thì công thức bị khóa. Muốn mạnh hơn thì **nâng cấp** món đang có (mục dưới).
  - Bảng Chế tạo hiện "✔ Đã có: chỉ nâng cấp được" kèm nút chuyển sang thẻ "⚒ Nâng cấp". Món nằm trong kho nhà thì phải lấy ra túi mới nâng cấp được.
  - Đồ có được bằng cách khác (rương báu, giao dịch, admin tặng) không bị giới hạn. Đồ tiêu hao (mũi tên, băng gạc, thịt nướng) chế tạo bao nhiêu cũng được.
  - Nhiệm vụ chế tạo (Cung tên) tự hoàn thành khi đang có món đó trong túi hoặc kho nhà.
  - Rìu đá, Cuốc đá được phát miễn phí (mục 5), nên công thức của chúng thường đã khóa.
- (v3) Đứng **trong hàng rào nhà mình hoặc nhà một thành viên cùng thị trấn** thì coi như có đủ mọi trạm chế tạo. Trước đây phải đứng cách bàn chế tạo hoặc lửa trại không quá 3 ô.

### Nâng cấp vật phẩm (từ 2026-12-17)

Số liệu ở `shared/shop.ts`.

- Công cụ và vũ khí đã chế tạo (rìu, cuốc, giáo, kiếm, cung) nâng cấp được từ **+1 tới +5**, trong bảng Chế tạo (C), mục "⚒ Nâng cấp".
- Cần bàn chế tạo, như chế tạo: đứng trong hàng rào nhà mình hoặc nhà thành viên cùng thị trấn.
- Mỗi cấp nâng:
  - **+20% sát thương gốc** (ví dụ Kiếm đá 16 → +1: 19, +5: 32; Cung gỗ 5 → +5: 10);
  - công cụ thêm **+1 sức thu thập** với loại nó dùng (Rìu đá +5 chặt cây 8, Cuốc đá +5 đập đá 8).
  - Thiên phú vẫn cộng thêm như thường.
- Giá nâng lên cấp L: 10·L gỗ, 10·L đá, 10·L xu; từ +4 thêm L − 3 mảnh cổ vật. Cả 5 cấp: 150 gỗ, 150 đá, 150 xu, 3 mảnh cổ vật. Mỗi lần được 10·L XP.
- Cấp nâng đi theo món đồ: đổi ô, cất kho nhà, lưu game đều giữ nguyên. Tên hiện kèm cấp, ví dụ "Kiếm đá +2".
- Chợ không nhận đồ đã nâng cấp: đăng bán thì chợ lấy bản thường trước, chỉ còn bản đã nâng cấp thì không đăng được. Muốn bán đồ đã nâng cấp thì **giao dịch trực tiếp** (mục 18): đồ giữ nguyên cấp.

## 7. Chiến đấu

- Tầm đánh cận chiến của người chơi là 1,6 ô, tính từ tâm người chơi tới mép mục tiêu.
- Quái cận chiến chỉ với tới khoảng 1,05 ô từ tâm tới tâm. Boss với xa hơn (Chúa ổ +0,4 ô, Hộ vệ cổ đại +0,6 ô, mục 14).
- **Ưu tiên đánh quái** (từ 2026-12-17, client `monsterInReach` trong `client/src/game/Game.ts`): bấm hoặc giữ chuột trái, hay Space, mà có quái đánh được trong tầm thì luôn đánh quái trước, kể cả khi chuột đang chỉ vào cây, đá, bụi hay chỗ trống, và với mọi món đang cầm. Cận chiến chọn con gần mình nhất; cung chọn con gần con trỏ chuột nhất. Không có quái nào đánh được thì mới thu thập thứ dưới chuột.
- (v3) **Không đánh cận chiến xuyên hàng rào còn giáp**, cả hai chiều (hàm `fenceSeparates`):
  - Người trong rào không đánh được quái ngoài rào (server từ chối, báo "Không đánh xuyên hàng rào được"), và ngược lại.
  - Quái ngoài rào không đánh được người trong rào: nó đánh vào hàng rào.
  - Muốn đánh thì **ra khỏi rào** (ban ngày), hoặc dùng **Cung gỗ**: bắn quái trong vòng 8 ô (cộng bán kính quái), bắn qua hàng rào được, mỗi phát tốn 1 mũi tên. Hết tên thì không bắn được. Cung không chặt cây, đập đá được (như tay không).
  - Hàng rào đã vỡ (giáp 0) thì không còn chặn gì.
- **Màn sương ban đêm** (từ 2026-12-17, hằng số `FOG_*` trong `shared/constants.ts`, hàm `inFog`): ban đêm, người chơi đứng **ngoài mọi hàng rào** (của bất kỳ nhà nào) thì:
  - gây sát thương chỉ còn **10%** (cả cận chiến lẫn cung);
  - chặt cây, đập đá, hái bụi chỉ còn **10%** sức (tính trung bình: mỗi đòn làm tròn ngẫu nhiên, nhiều đòn trượt "🌫️ trượt");
  - nhận **×3** sát thương từ quái và boss.
  - Đứng trong hàng rào (kể cả rào đã vỡ) thì không có sương. HUD hiện "🌫️ Màn sương" khi đang trong sương.
- **Công thức sát thương** (từ 2026-12-17, một chỗ duy nhất `shared/combat.ts`, mỗi hệ số nhân đúng một lần): vũ khí × (1 + 0,2 × cấp nâng) × thiên phú Sức mạnh × Công trang bị × hệ số kỹ năng × màn sương × chí mạng, làm tròn, tối thiểu 1.
  - **Chí mạng**: tỉ lệ theo vũ khí (tay không 5%, giáo 5%, kiếm đá 8%, cung 10%, kiếm hộ vệ 12%), cộng kỹ năng Tập trung, tối đa 60%; chí mạng ×1,75 (số vàng to "N!").
  - Sát thương nhận từ quái = đòn quái × thiên phú Da dày × 100 / (100 + Thủ trang bị) × màn sương, nhưng **một đòn quái lấy tối đa 60% máu tối đa** (boss và kỹ năng boss 85%): không còn chết ngay một đòn khi đầy máu. Đói không bị giới hạn.
  - Số liệu chỉnh trong `COMBAT` (`shared/combat.ts`).
- **Quái gồng đòn** (từ 2026-12-17): quái đứng trong tầm thì gồng 0,3 giây (hiện tia đỏ) rồi mới đánh; lúc đó người chơi đã ra khỏi tầm quá 0,35 ô hoặc vào sau rào thì đòn trượt. Quái đẩy nhau ra, không chồng lên nhau.
- Boss: xem mục 14.

## 8. Quái vật

| Quái | Máu | Tốc độ | Sát thương / hồi đòn | Khi nào | XP | Rơi đồ |
|---|---|---|---|---|---|---|
| Xác sống | 45 | 2,0 | 10 / 1,0 giây | đêm, cháy dưới nắng | 15 | 50% 2 sợi, 1 xu |
| Sói hoang | 32 | 3,2 (trước 2026-12-17: 3,8) | 8 / 0,8 giây | ngày và đêm, sinh trong rừng | 10 | 2 thịt sống, 50% 1 xu |
| Xác sống khổng lồ | 180 | 1,6 | 22 / 1,5 giây | đêm (trăng máu, ổ quái) | 60 | 5 xu, 3 sợi |
| Chúa ổ (boss của ổ quái) | 1000 (trước 2026-12-17: 250) | 2,6 (trước 2,0) | 18 / 1,1 giây (trước 12 / 1,2) | ra khi quân canh của ổ chết hết | 150 × sức mạnh ổ, cho mỗi người góp sức | có kỹ năng, xem mục 14 |
| Hộ vệ cổ đại (boss) | 5000 (trước 2026-12-17: 1500) | 2,2 (trước 1,7) | 35 / 1,2 giây (trước 22 / 1,3) | hang boss | 400 | có kỹ năng, xem mục 14 |

- (v3) **Quái mạnh dần**: chỉ số được nhân lên lúc quái xuất hiện, `d = ngày − 1` (công thức `monsterScale`).
  - Từ 2026-12-17 tối là **đường cong có trần** (`MONSTER_SCALING` trong `shared/combat.ts`): đầu + nhanh × min(d, mốc) + chậm × max(0, d − mốc), không quá trần.
  - Quái sinh ban **đêm**: máu 1 + 0,25·d tới ngày 7 rồi +0,12 mỗi ngày, trần ×5; sát thương 1,15 + 0,2·d tới ngày 7 rồi +0,08, trần ×3,5. Ngày 1: ×1 / ×1,15; ngày 5: ×2 / ×1,95; ngày 10: ×2,86 / ×2,59; ngày 20: ×4,06 / ×3,39.
  - Quái sinh ban **ngày**: máu 1 + 0,08·d tới ngày 9 rồi +0,05, trần ×3; sát thương 1 + 0,08·d rồi +0,04, trần ×2,2.
  - Trước đó (trong ngày 2026-12-17): đêm máu × (1 + 0,25·d), sát thương × (1,4 + 0,25·d); ngày máu × (1 + 0,08·d), sát thương × (1 + 0,1·d), không trần.
  - Hộ vệ cổ đại không bị nhân. Chúa ổ bị nhân như quái thường.
- **Sinh quái:**
  - Ban đêm, quanh mỗi người chơi, cách 14–20 ô, ở chỗ tối, không sát người chơi khác dưới 12 ô.
  - Tối đa (v3) min(10, 2 + ngày) con quanh mỗi người (v2 cũ: min(10, 4 + ⌊ngày/2⌋)). Gấp đôi khi trăng máu.
  - (v3) **Quanh nhà ban đêm yên tĩnh:** người đứng trong bán kính hàng rào + 25 ô của bất kỳ nhà nào thì không có quái vãng lai sinh quanh mình, và quái vãng lai (xác sống, sói) không sinh ở chỗ đó. Ở nhà, quái ban đêm chỉ có các con được gửi tới phá nhà (mục 9). Ra vùng hoang dã ban đêm vẫn nguy hiểm như trước.
  - Sói sinh trong rừng, tổng số sói không quá số người chơi.
  - (v3) Không có quái nào sinh trong hàng rào + 3 ô của bất kỳ nhà nào.
- **Xác sống săn đêm** (từ 2026-12-17, hằng số `NIGHT_STALK_*`, hàm `nightStalkers` trong `shared/constants.ts`; server `updateNightStalkers` trong `server/src/beats.ts`): ban đêm, người chơi đứng **ngoài mọi hàng rào** thì:
  - hiện thông báo "🧟 Xác sống đánh hơi thấy bạn" (tối đa 30 giây một lần);
  - mọi quái vãng lai trong vòng 20 ô (trừ quái ổ, boss, quái phá nhà) lao theo;
  - cứ 4 giây một xác sống xuất hiện cách 10–14 ô và đuổi theo, tối đa **2 + ⌊ngày/3⌋ con mỗi lần ra** (tối đa 5), và không sinh khi quanh 16 ô đã có 3 + ngày con. Về trong rào đủ 20 giây thì lượt sau tính lại từ đầu;
  - **chạy vào rào không thoát**: quái đang săn đi theo tới nhà mình vừa vào (hoặc nhà mình) và **đánh hàng rào như quái phá nhà**, tối đa 10 đòn rồi bỏ đi;
  - bình minh thì chúng thôi đuổi và cháy nắng.
  - Ngày 1–2, ngoài vòng đỏ đã có quái săn ngày 1–2 (mục 11) nên không sinh thêm xác sống săn đêm; nhưng ban đêm quái săn ngày 1–2 cũng đuổi về tới nhà và đánh rào thay vì bỏ đi.
- Xác sống bị nắng đốt 10 máu/giây, trừ quái của ổ quái và quái do boss triệu hồi.
- Quái cách mọi người chơi hơn 50 ô thì biến mất (trừ quái đánh trăng máu).
- (v3) Quái nào đánh hàng rào đủ **10 đòn** thì bỏ cuộc: quay lưng đi khỏi nhà, không đánh ai nữa, và biến mất sau 20 giây hoặc khi đã cách hàng rào 20 ô. Vẫn đánh được nó lúc nó bỏ đi.

## 9. Ngôi nhà (v3)

Mỗi người có đúng một nhà, do server đặt. Không tự xây được, không phá được, không bao giờ bị hủy.

| Cấp | Tên | Bán kính hàng rào | Giáp | Kho | Tháp tự bắn (sát thương / hồi) | Giá nâng lên cấp này |
|---|---|---|---|---|---|---|
| 1 | Lều gỗ | 3 | 5 | 8 | không | miễn phí (nhà ban đầu) |
| 2 | Chòi gỗ | 4 | 10 | 12 | không | 25 gỗ, 10 đá |
| 3 | Nhà gỗ | 4 | 16 | 16 | không | 50 gỗ, 25 đá, 10 sợi |
| 4 | Nhà gỗ gia cố | 5 | 24 | 20 | 8 / 1,5 giây | 80 gỗ, 50 đá, 20 sợi, 10 xu |
| 5 | Nhà đá | 5 | 34 | 24 | 10 / 1,3 giây | 120 gỗ, 90 đá, 30 sợi, 25 xu |
| 6 | Nhà đá kiên cố | 6 | 46 | 28 | 12 / 1,2 giây | 160 gỗ, 140 đá, 45 xu |
| 7 | Đồn lũy | 6 | 60 | 32 | 14 / 1,1 giây | 220 gỗ, 200 đá, 70 xu |
| 8 | Thành trì | 7 | 76 | 36 | 17 / 1,0 giây | 300 gỗ, 270 đá, 100 xu, 1 mảnh cổ vật |
| 9 | Pháo đài | 7 | 94 | 40 | 20 / 0,9 giây | 400 gỗ, 350 đá, 140 xu, 2 mảnh cổ vật |
| 10 | Pháo đài huyền thoại | 8 | 115 | 48 | 24 / 0,8 giây | 500 gỗ, 450 đá, 200 xu, 4 mảnh cổ vật |

- **Hàng rào** là vòng tròn bán kính như bảng, tính từ tâm nhà. Từ 2026-12-17 hàng rào nhỏ lại (bán kính 3 → 8; trước đây 4, 5, 6, 7, 8, 9, 10, 11, 12, 14).
  - Người chơi luôn đi qua được.
  - Khi nhà còn giáp, quái **không qua được** theo cả hai chiều và sẽ đánh hàng rào.
- **Quái phá nhà mỗi đêm** (v3): mỗi **nhà có người canh** bị gửi tới:
  - đêm N: **N xác sống** (tối đa 10, `nightRaiders`, `MAX_NIGHT_RAIDERS`), mỗi con một đợt, rải đều từ 5% tới 55% của đêm (`nightWaveTime`; đêm 2: lúc 5% và 30%). Trước 2026-12-17: đêm 1 một con, từ đêm 2 hai con;
  - Đêm trăng máu: xem mục 13.
  - Quái sinh cách hàng rào 16–22 ô rồi đi thẳng tới nhà. Người chơi cách nó dưới 6 ô thì nó đuổi đánh người.
  - (từ 2026-12-17) **Chỉ hướng quái:** mỗi con quái đang nhắm vào nhà mình có mũi tên đỏ "⚔ N m" ở mép màn hình chỉ về phía nó khi nó ngoài màn hình, và dấu ⚔▼ đỏ nhấp nháy trên đầu khi thấy nó. Quái vãng lai húc vào rào nhà mình cũng được đánh dấu trong 6 giây sau mỗi đòn (`RAID_MARK_SEC`). Quái bỏ đi thì hết dấu. Server gửi trường `raid` trong `MonsterState`.
- **Mất giáp:**
  - Mỗi đòn trừ **số ngày hiện tại** × hệ số của quái: xác sống và sói ×1, khổng lồ ×2. Ngày 1 mất 1, ngày 2 mất 2…
  - Mỗi con quái đánh hàng rào tối đa 1 đòn mỗi 3 giây, và **tối đa 10 đòn** rồi bỏ đi (mục 8). Ví dụ đêm 2 không ai ra đánh: 2 con × 10 đòn × 2 giáp = mất tối đa 40 giáp; đêm 5: 5 con × 10 × 5 = 250 giáp. Quái săn đêm đuổi người về nhà (mục 8) cũng đánh rào như vậy.
  - Người đứng trong rào không đánh được quái bên ngoài (mục 7): phải ra ngoài, bắn cung, hoặc nhờ tháp tự bắn.
- **Chỉ nhà có người canh mới mất giáp:** có chủ nhà hoặc thành viên cùng thị trấn đang ở trong game. Người vắng mặt thì hàng rào vẫn chặn quái nhưng không mất giáp.
- **Giáp về 0:** hàng rào vỡ, quái vào trong được, chủ nhà nhận thông báo "🚨 Hàng rào đã bị phá!". Sửa lại là hàng rào chặn quái tiếp.
- **Các thao tác với nhà** (đứng trong hàng rào hoặc cách nhà không quá 3 ô; bấm E để mở bảng Nhà):
  - **Nâng cấp:** trả giá theo bảng (thiên phú Thợ mộc giảm giá). Lên cấp thì hàng rào rộng ra, giáp đầy lại, kho rộng ra. +50 XP.
  - **Gia cố:** +3 giáp tối đa (và +3 giáp hiện tại). Mỗi cấp nhà cho gia cố 2 lần (cấp N tổng cộng 2N lần). Lần thứ k (đếm từ 0) tốn 6 + 3k đá và 4 gỗ, có giảm theo Thợ mộc.
  - **Sửa nhà** (phím R khi đứng trong hàng rào): 1 gỗ hồi 1 giáp (thiên phú Thợ sửa +0,5 mỗi cấp). Thiếu gỗ thì sửa được đến đâu hay đến đó. Sửa được cả khi đang bị đánh.
  - **Kho đồ:** chủ nhà, thành viên thị trấn và admin mở được. Số ô theo bảng.
- **Tháp tự bắn** (từ cấp 4): bắn con quái gần nhất trong bán kính hàng rào + 2 ô. Thiên phú Kỹ sư tăng sát thương.
- Nhà là nơi hồi sinh, và trong hàng rào có đủ mọi trạm chế tạo.
- Nhà chiếu sáng ban đêm, bán kính khoảng bằng hàng rào.
- Đã bỏ từ v3: tường, cửa, sàn, rương xây tay, lửa trại, đuốc, bàn chế tạo, giường, bẫy gai, tháp canh, và luật cấm xây trong lãnh địa người khác.

## 10. Vùng tài nguyên quanh nhà (v3)

Mỗi chỗ đặt nhà nằm giữa một vùng bán kính khoảng 22 ô (méo ngẫu nhiên 70–130%, bị nước và vùng nhà bên cạnh cắt bớt) thuộc một trong ba loại. Cát ven nước và nền quanh hang boss giữ nguyên. Nhà cạnh nhau được chia khác loại, nên **ai cũng thiếu thứ gì đó và phải trao đổi**.

| Vùng | Nền đất | Mật độ (số nguồn trên 100 ô) | Nhiều | Thiếu |
|---|---|---|---|---|
| 🌲 Rừng rậm | rừng | cây 12, đá 0,5, bụi 2 | gỗ | đá |
| ⛰️ Núi đá | sỏi đá | cây 1,5, đá 9, bụi 1 | đá | gỗ, sợi |
| 🌾 Đồng cỏ | cỏ | cây 3, đá 1,5, bụi 10 | sợi, quả mọng | gỗ, đá |

- Bản đồ thế giới mới rộng 192×192 ô, viền là nước.
- Ngoài các vùng nhà là vùng hoang dã hỗn hợp, có ổ quái và hang boss.

## 11. Ngày 1–2 và ổ quái (v3)

- **Vùng an toàn** trong ngày 1 và 2 = bán kính hàng rào **× 1,3** quanh nhà mình (`SAFE_SCALE` trong `shared/constants.ts`), nên lớn dần theo cấp nhà. Bản đồ vẽ vòng đỏ đánh dấu.

  | Cấp nhà | 1 | 2–3 | 4–5 | 6–7 | 8–9 | 10 |
  |---|---|---|---|---|---|---|
  | Hàng rào (ô) | 3 | 4 | 5 | 6 | 7 | 8 |
  | Vùng an toàn (ô) | 3,9 | 5,2 | 6,5 | 7,8 | 9,1 | 10,4 |

  Trước đây (đều trong ngày 2026-12-17): hàng rào + 14 ô (cấp 1: 17 ô), rồi hàng rào + 6 ô (cấp 1: 9 ô).
  - (từ 2026-12-17) Trong vùng an toàn **không quái nào đánh mình**, trừ quái được gửi tới phá nhà ban đêm.
- Ra ngoài vùng an toàn trong ngày 1–2 (từ 2026-12-17, hằng số `HUNT*` trong `shared/constants.ts`):
  - Hiện thông báo "⚠ VÙNG Ổ QUÁI" (tối đa 20 giây một lần).
  - **Mọi quái trong vòng 20 ô** (quái vãng lai, quái săn, quái canh ổ; trừ Chúa ổ, Hộ vệ cổ đại và quái phá nhà) lao theo mình.
  - Quái săn: cứ 4 giây một con xuất hiện cách 10–14 ô (sói ban ngày, xác sống không sợ nắng ban đêm), nhưng **mỗi lần ra ngoài tối đa 2 + ngày con** (ngày 1: 3, ngày 2: 4), và không sinh khi đã có 3 + ngày con quanh bán kính 16 ô. Về vùng an toàn đủ 20 giây thì lượt sau lại được tính từ đầu. Trước đây quái săn sinh vô tận.
  - **Chạy vào vòng đỏ là thoát** (ban ngày): quái đang đuổi dừng ở mép rồi bỏ đi (quái săn và quái vãng lai đi xa rồi biến mất, quái canh về ổ). **Ban đêm** (từ 2026-12-17) quái săn không bỏ đi mà chuyển sang đánh hàng rào nhà, như xác sống săn đêm (mục 8).
- Sang ngày 3 có thông báo "🌲 Rừng đã mở": hết bị săn khi đi xa, và vùng an toàn không còn. Quái săn còn sót từ đêm 2 thôi đuổi và bị nắng đốt như quái thường (sửa ngày 2026-12-17; trước đó chúng đuổi tiếp suốt ngày 3 và không cháy nắng).
- **Ổ quái** (vùng đất bán kính 5, hiện trên bản đồ):
  - Lúc tạo thế giới có đúng 6 ổ. Khi một nhà được đặt, server thêm ổ để nhà đó có ít nhất 2 ổ trong vòng 38 ô (ưu tiên cách 28–36 ô, không được thì 24–38 ô). Đủ 20 nhà thì có khoảng 18–22 ổ.
  - Luật đặt ổ: cách mọi nhà ≥ 24 ô, cách ổ khác ≥ 20 ô, cách hang boss ≥ 20 ô, cách mép bản đồ ≥ 8 ô. Nhà ở góc bản đồ có thể chỉ có 1 ổ nếu không còn chỗ hợp lệ.
  - (từ 2026-12-17) **Quân canh có hạn mỗi ngày**: mỗi ổ có min(10, 4 + ngày) quái canh trong ngày. Con nào bị giết thì **sáng hôm sau** mới có lại (mỗi bình minh ổ được bổ sung đủ quân theo ngày mới). Con nào chỉ biến mất vì không ai ở gần thì sau đó ra lại. Trên đầu ổ hiện "còn N/tổng".
  - Khi có người trong vòng 40 ô, ổ cho ra tối đa min(6, 2 + ⌈ngày/2⌉) quái canh cùng lúc, mỗi 4 giây thêm một con, cho tới khi hết quân.
  - Quái canh: sói ban ngày, xác sống không sợ nắng ban đêm, từ ngày 4 có 20% là khổng lồ.
  - Quái canh tấn công người trong vòng 9 ô, không đi xa ổ quá 14 ô (trừ khi đang đuổi người ngày 1–2, xem trên).
  - **Chúa ổ**: quân canh chết hết thì Chúa ổ xuất hiện giữa ổ, người trong vòng 40 ô nhận thông báo "👑 Chúa ổ đã xuất hiện!". Chúa ổ đánh người trong vòng 9 ô, không rời ổ quá 14 ô (bị kéo xa hơn thì vừa về ổ vừa hồi 10% máu mỗi giây), không còn ai trong vòng 20 ô thì hồi đầy máu. Từ 2026-12-17 Chúa ổ có 1000 máu và có kỹ năng (mục 14).
  - **Diệt ổ**: hạ Chúa ổ là ổ bị diệt, cả server nhận thông báo "🔥 Ổ quái đã bị tiêu diệt!". Ai gây ít nhất 5% máu Chúa ổ được: (25–40 xu) × sức mạnh ổ, 1 mảnh cổ vật 💎, 150 XP × sức mạnh ổ.
  - (từ 2026-12-17) Diệt ổ còn mở một **cổng hầm ngục** ⛓ ngay trên ổ trong 20 phút, mạnh theo ổ vừa diệt (mục 23).
  - Ổ đã diệt hiện xám trên bản đồ. **Sáng hôm sau** (bình minh kế tiếp) ổ mọc lại đúng chỗ cũ, đủ quân theo ngày mới, và **mạnh hơn 50%**: mỗi lần bị diệt, bậc của ổ tăng 1, quái canh và Chúa ổ của ổ có máu và sát thương × (1 + 0,5 × bậc), cộng thêm vào mức tăng theo ngày (hằng số `NEST_TIER_BONUS`, hàm `nestPower`). Ví dụ diệt 2 lần thì ×2. Trên đầu ổ hiện "+50%", "+100%"…
  - Chúa ổ đang ra lúc bình minh thì ổ đó giữ nguyên tới khi Chúa ổ bị hạ hoặc biến mất.

## 12. Rương báu ẩn (v3)

- Chỉ người đứng cách rương **không quá 6 ô** mới thấy rương. Server không gửi vị trí rương ở xa nên không dò trước được.
- **Cách mở:**
  - Đứng cách rương không quá 3 ô, bấm E.
  - Túi đồ cần ít nhất 3 ô trống.
  - Mở mất 2,5 giây. **Bị hủy** nếu đi xa quá 3,5 ô, chết hoặc bị quái đánh.
  - Mỗi rương chỉ một người mở cùng lúc.
- Mở xong rương biến mất, **15 phút** (thời gian thế giới mở) sau xuất hiện lại ở chỗ mới cùng loại.

| Loại | Số lượng | Ở đâu | Lượt rút | Có thể ra | XP | Báo lên chat |
|---|---|---|---|---|---|---|
| 🧰 Rương gỗ cũ | 16 | cách nhà 8–25 ô | 2 | 10–20 gỗ, 8–15 đá, 6–12 sợi, 4–8 quả, 1–2 băng gạc, 5–12 xu, 5–10 mũi tên | 10 | không |
| 🗃️ Rương sắt | 10 | hoang dã, cách nhà ≥ 25 ô | 3 | 15–30 xu, 20–35 gỗ, 20–35 đá, 2–4 thịt nướng, 2–3 băng gạc, 10–20 mũi tên, cung gỗ (35%), kiếm đá (35%), mảnh cổ vật (30%) | 25 | có |
| 👑 Rương cổ vật | min(8, số ổ) (một ổ một rương) | cách ổ quái 3–8 ô | 3 | 40–80 xu, 1–2 mảnh cổ vật, 3–5 băng gạc, giáo, Kiếm hộ vệ (10%) | 60 | có |

- Mỗi lượt rút chọn ngẫu nhiên một dòng trong danh sách. Rút trùng thì cộng dồn.
- Phần trăm trong bảng là cơ hội khi lượt rút trúng dòng đó, không phải cơ hội mỗi rương. Tính theo rương: rương sắt ra cung ≈ 11%, kiếm đá ≈ 11%, mảnh cổ vật ≈ 10%; rương cổ vật ra Kiếm hộ vệ ≈ 6%.
- Chỗ giấu rương: cách nhau ≥ 6 ô, cách hang boss ≥ 6 ô, cách mép bản đồ ≥ 3 ô, ngoài mọi hàng rào ít nhất 1 ô. Hàng rào nở ra trùm lên rương (nâng cấp nhà, nhà mới) thì rương dời chỗ trong vòng 10 giây.

## 13. Đêm trăng máu

- Ngày trăng máu: lúc 18:30 có thông báo "🩸 ĐÊM TRĂNG MÁU".
- Đêm đó quái đánh theo **3 đợt**, vào lúc đầu đêm, 30% và 60% của đêm (thay cho quái phá nhà của đêm thường). Mỗi đợt nhắm vào mỗi **nhà có người canh**:
  - (từ 2026-12-17) max(2, ⌈ngày / 3⌉) xác sống (ngày 9: 3, ngày 12: 4), thêm 1 khổng lồ từ ngày 6, sinh cách hàng rào 16–22 ô. Mỗi con cũng chỉ đánh rào tối đa 10 đòn rồi bỏ đi;
  - bản v3 đầu tiên: 2 + cấp nhà xác sống và ⌊cấp/3⌋ khổng lồ;
  - v2 cũ: 3 + 2·cấp xác sống và ⌊cấp/2⌋ + 1 khổng lồ.
- Giới hạn quái quanh mỗi người gấp đôi.
- Bình minh sau trăng máu: người canh nhà được 10 xu × cấp nhà và 120 XP. (v3) Nhận đủ nếu nhà còn giáp, một nửa nếu hàng rào đã vỡ.

## 14. Boss: Hộ vệ cổ đại, và kỹ năng boss

### Kỹ năng boss (từ 2026-12-17)

Người dùng thấy boss quá ít máu, đánh không đau, và bị thả diều (đánh rồi chạy) mà không làm gì được. Từ 2026-12-17 Chúa ổ và Hộ vệ cổ đại nhiều máu hơn, đánh đau hơn, nhanh hơn, với xa hơn, và có kỹ năng. Số liệu ở `shared/bossSkills.ts` (`BOSS_SKILLS`), server chạy ở `server/src/bossSkills.ts`. Sát thương kỹ năng = hệ số × một đòn thường của boss (đã nhân theo ngày và sức mạnh ổ). Mọi kỹ năng đều báo trước bằng **vòng tròn đỏ** và chữ trên đầu boss: chạy ra khỏi vòng là né được.

| Kỹ năng | Chúa ổ | Hộ vệ cổ đại |
|---|---|---|
| ⚠ Đập đất: khi mục tiêu ở gần, boss đứng yên, vòng đỏ quanh nó, hết giờ thì ai trong vòng trúng đòn | mỗi 7 giây, bán kính 2,4, báo trước 1 giây, ×1,5 | mỗi 6 giây, bán kính 2,8, báo trước 1,2 giây, ×1,5 |
| ⚡ Lao tới: mục tiêu đứng xa thì boss đánh dấu chỗ mục tiêu đứng, gồng một chút rồi lao tới đó; ai trong vòng chỗ nó dừng trúng đòn. Sau cú lao boss đứng 0,5 giây | mỗi 6 giây, khi mục tiêu cách 3–9 ô, gồng 0,7 giây, lao 11 ô/giây, bán kính 1,4, ×1,2 | mỗi 7 giây, khi cách 3,5–10 ô, gồng 0,8 giây, lao 10 ô/giây, bán kính 1,6, ×1,2 |
| Ném đá: vòng đỏ ở chỗ mục tiêu đứng, hết giờ thì ai trong vòng trúng đòn; boss vẫn đi tiếp | không có | mỗi 4,5 giây, khi cách 4–12 ô, bán kính 1,5, báo trước 1,1 giây, ×0,8 |
| 📯 Gọi quân (xác sống không sợ nắng) | còn 50% máu: 2 con | còn 60% và 30% máu: mỗi lần 4 con |
| 😡 Cuồng nộ | dưới 30% máu: nhanh ×1,3, đánh và dùng kỹ năng nhanh ×1,3 | như Chúa ổ |
| Tầm với thêm | +0,4 ô | +0,6 ô |

- Ưu tiên khi đang đánh: đập đất nếu mục tiêu ở gần, không thì lao tới, không thì ném đá; gọi quân và cuồng nộ xảy ra ngay khi máu tụt tới ngưỡng.
- Boss bị kéo quá xa (Hộ vệ: 15 ô khỏi hang, Chúa ổ: 14 ô khỏi ổ) thì quay về và **hồi 10% máu mỗi giây** trên đường về (`BOSS_RETURN_HEAL_PER_SEC`). Trước đây đánh lúc nó quay về là đánh không mất gì.
- Boss hồi đầy máu (không còn ai gần) thì gọi quân và cuồng nộ có lại từ đầu.
- Cùng lúc người chơi chậm hơn (3,5 ô/giây, chậm một nhịp sau mỗi đòn, mục 4).
- Chúa hầm ngục (mục 23) không dùng bảng này: nó có bộ kỹ năng riêng (đập đất, lao tới, gọi quân, cuồng nộ; số liệu `DUNGEON_BOSS` trong `shared/dungeon.ts`).

### Hộ vệ cổ đại

- Hang boss "Hang Hộ vệ cổ đại" hiện trên bản đồ, cách điểm xuất phát ít nhất 45 ô.
- Boss có 5000 máu (trước 2026-12-17: 1500), đánh 35 mỗi 1,2 giây, đi 2,2 ô/giây. Kỹ năng ở bảng trên. Trước 2026-12-17 nó chỉ có đập đất (mỗi 6 giây, bán kính 2,5, 30 sát thương) và gọi 4 xác sống khi còn nửa máu.
  - Không rời hang quá 15 ô. Không còn ai gần thì về hang hồi đầy máu.
- Bị hạ: thông báo cho tất cả. Ai gây ít nhất 5% máu boss được:
  - 40–60 xu;
  - 1 mảnh cổ vật (người gây nhiều sát thương nhất được 2);
  - 400 XP.
- Boss hồi sinh sau 20 phút thời gian thế giới mở. Admin có thể gọi boss ngay.

## 15. Kinh nghiệm và cấp

- Cấp tối đa 30. XP cần để lên cấp kế = 40 + 25 × cấp hiện tại.
- **Nguồn XP:**
  - mỗi đơn vị tài nguyên thu được: 1;
  - chế tạo: 4;
  - nâng cấp nhà: 50;
  - nâng cấp vật phẩm lên cấp L: 10 × L;
  - giết quái: theo bảng quái;
  - rương báu: theo loại;
  - sống tới bình minh (v3): 20 + 10 × số ngày của đêm vừa qua;
  - qua trăng máu: 120;
  - diệt ổ quái (góp ít nhất 5% máu Chúa ổ): 150 × sức mạnh ổ (×1,5 sau lần diệt đầu, ×2 sau lần thứ hai…);
  - phần thưởng nhiệm vụ;
  - quái và Chúa hầm ngục (từ 2026-12-17, mục 23).
- Mỗi lần lên cấp (từ cấp 2) được 1 điểm thiên phú, và máu, đói, thể lực tối đa +10 (mục 4).

## 16. Thiên phú

**Từ 2026-12-18 thiên phú theo bậc F → SSS, xem mục 37.** Bảng dưới là hiệu ứng mỗi "cấp": bậc F tính như 1 cấp, E 2, D 3, C 4, B 5, A 6, S 7, SSS 8. Cột "Cấp tối đa" và điểm thiên phú không còn dùng; "Học từ cấp" là cấp nhân vật cần để học bằng tinh hoa.

| Nhánh | Thiên phú | Mỗi cấp | Cấp tối đa | Học từ cấp |
|---|---|---|---|---|
| Thu thập | 🪓 Tiều phu | +1 sức chặt cây | 3 | 1 |
| | ⛏️ Thợ mỏ | +1 sức đập đá | 3 | 1 |
| | 🍇 Hái lượm | +1 sức hái bụi cây | 2 | 3 |
| Chiến đấu | 💪 Sức mạnh | +15% sát thương | 3 | 1 |
| | 💨 Nhanh nhẹn | −8% thời gian hồi đòn | 3 | 3 |
| | 🛡️ Da dày | −10% sát thương nhận vào | 3 | 5 |
| Sinh tồn | ❤️ Sinh lực | +15 máu tối đa | 3 | 1 |
| | 🍗 Bụng khỏe | −20% tốc độ đói | 2 | 1 |
| | ⚡ Bền bỉ | +25 thể lực tối đa, hồi thể lực +20% | 2 | 3 |
| | ✨ Hồi phục | +50% tốc độ hồi máu | 2 | 5 |
| Nhà cửa (v3) | 🔨 Thợ mộc | −10% nguyên liệu nâng cấp và gia cố nhà | 3 | 1 |
| | 🧰 Thợ sửa | sửa nhà: mỗi gỗ hồi thêm 0,5 giáp | 2 | 3 |
| | 🗼 Kỹ sư | tháp của nhà +25% sát thương | 2 | 5 |

- Đặt lại thiên phú miễn phí, lấy lại toàn bộ điểm.
- Trước v3 nhánh "Xây dựng" có: Thợ mộc giảm nguyên liệu xây, Kiến trúc sư +25% máu công trình, Kỹ sư +25% sát thương tháp canh.
- **(v3) Thiên phú bẩm sinh:**
  - Nhân vật mới được ngẫu nhiên 1 thiên phú (đều nhau trong 13 loại), **+5 cấp** cộng thêm ngoài cấp tối đa.
  - Không mất khi đặt lại thiên phú.
  - Có giới hạn để không quá đà: hồi đòn còn ít nhất 55%, sát thương nhận còn ít nhất 40%, tốc độ đói còn ít nhất 30%, giá nhà còn ít nhất 40%.

## 17. Kịch bản nhiệm vụ (v3)

Làm lần lượt từng nhiệm vụ một. Xong nhiệm vụ nào thì nhận thưởng và mở nhiệm vụ kế.

| # | Nhiệm vụ | Điều kiện | Thưởng |
|---|---|---|---|
| 1 | Nhặt củi | có 15 gỗ trong túi | 10 XP |
| 2 | Đập đá | có 10 đá trong túi (cầm Cuốc đá). Trước 2026-12-17: "Rìu đá", chế tạo Rìu đá; đổi vì rìu được phát miễn phí | 15 XP |
| 3 | Lửa trại | đặt Lửa trại trong rào nhà (từ 2026-12-18) | 15 XP |
| 4 | Than củi | có 2 than (từ 2026-12-18) | 15 XP |
| 5 | Bộ lọc nước | đặt Bộ lọc nước (từ 2026-12-18) | 30 XP |
| 6 | Nước sạch | có 2 nước lọc (từ 2026-12-18) | 30 XP, bản thiết kế Luống đất, 3 hạt cà rốt |
| 7 | Nâng cấp nhà | nhà cấp 2 | 30 XP, 10 xu |
| 8 | Cung tên | chế tạo Cung gỗ | 20 XP |
| 9 | Đêm đầu tiên | sống tới bình minh | 40 XP, 10 xu, bản thiết kế Cần câu |
| 10 | Chọn con đường | nhận Cuộn lớp tự chọn (mục 26; từ 2026-12-18) | 20 XP |
| 11 | Câu cá | có 1 cá sống (từ 2026-12-18) | 25 XP, bản thiết kế Giàn phơi |
| 12 | Giấc ngủ | ngủ một lần (từ 2026-12-18) | 20 XP, bản thiết kế Áo ấm |
| 13 | Vụ mùa đầu | thu hoạch một luống (từ 2026-12-18) | 40 XP, 15 xu, bản thiết kế Thuốc thảo dược |
| 14 | Sửa hàng rào | sửa nhà 1 lần | 15 XP |
| 15 | Gia cố | gia cố nhà 1 lần | 20 XP |
| 16 | Thợ săn | hạ 5 quái | 30 XP, 10 xu |
| 17 | Trao đổi | mua một đơn ở Chợ, có người mua đơn của mình, hoặc xong một giao dịch trực tiếp (từ 2026-12-17) | 30 XP, 10 xu |
| 18 | Nhà gỗ | nhà cấp 3 | 50 XP, 15 xu |
| 19 | Đêm thứ hai | sống tới bình minh | 60 XP, 15 xu |
| 20 | Kho báu | mở một rương báu | 40 XP, 15 xu |
| 21 | Đêm trăng máu | sống tới bình minh sau trăng máu | 150 XP, 40 xu |
| 22 | Nhà đá | nhà cấp 5 | 120 XP, 50 xu |
| 23 | Hộ vệ cổ đại | được chia phần thưởng boss | 300 XP, 100 xu |

## 18. Chợ, cửa hàng và giao dịch

### Chợ (mua bán giữa người chơi)

- Đăng đơn "bán X lấy Y", dùng được ở bất cứ đâu.
  - Hai món phải khác nhau, số lượng 1–9999 (trước 2026-12-17: 1–999).
  - Mỗi người tối đa 10 đơn đang mở.
- Hàng bán được server **giữ hộ** (escrow). Người mua trả Y và nhận X ngay, kể cả khi người bán đang offline. Người bán vào Chợ bấm nhận Y.
- Người bán hủy đơn thì hàng trả về túi. Không mua được đơn của chính mình. Túi đầy thì không mua, không nhận được.
- Đơn mới được báo lên kênh chat "Chợ" dạng "📢 X bán … → lấy …".

### Cửa hàng (NPC, từ 2026-12-17)

- Phím **B**, dùng được ở bất cứ đâu, hàng không bao giờ hết.
- Cửa hàng bán tài nguyên lấy xu, và **mua lại bằng một nửa giá bán** (`SHOP_BUYBACK` 0,5 trong `shared/shop.ts`).
- Mỗi lần mua hoặc bán 1–9999 đơn vị. Thiếu xu, thiếu hàng hoặc túi không đủ chỗ thì không giao dịch.

| Vật phẩm | Cửa hàng bán (xu mỗi cái) | Cửa hàng mua lại |
|---|---|---|
| Gỗ | 2 | 1 |
| Đá | 4 | 2 |
| Sợi | 4 | 2 |
| Quả mọng | 2 | 1 |
| Thịt sống | 4 | 2 |
| Thịt nướng | 10 | 5 |
| Mũi tên | 2 | 1 |
| Băng gạc | 16 | 8 |
| Bình nước | 2 | 1 |

- Không mua bán xu, mảnh cổ vật, công cụ hay vũ khí ở cửa hàng.

### Danh sách người chơi và giao dịch trực tiếp (từ 2026-12-17)

Hằng số ở `shared/trade.ts`.

- Phím **P** (hoặc nút 👥 Người chơi) mở danh sách mọi nhân vật trong thế giới, người đang online lên trước (gần nhất trước), người offline xếp sau và mờ đi.
  - Mỗi dòng: biệt danh, cấp, thị trấn, vùng tài nguyên quanh nhà (🌲 / ⛰️ / 🌾, để biết ai thừa gì), cấp nhà, khoảng cách, đang chết, đang giao dịch.
  - Bảng tự cập nhật mỗi 2 giây khi đang mở.
- **Mời giao dịch:** bấm "🤝 Giao dịch" ở dòng một người đang online.
  - Giao dịch được ở bất cứ đâu trên bản đồ, không cần đứng gần nhau.
  - Không mời được khi một trong hai người đang giao dịch. Mỗi người mời cách nhau ít nhất 2 giây; lời mời mới thay lời mời cũ.
  - Người được mời thấy thẻ "🤝 Lời mời giao dịch", có 30 giây để Đồng ý hoặc Từ chối.
- **Bảng giao dịch:** mỗi bên chọn đồ trong túi mình để đưa ra (tối đa 8 loại, mỗi loại tối đa 9999), kể cả xu và đồ đã nâng cấp (giữ nguyên cấp).
  - Đồ vẫn nằm trong túi tới lúc trao đổi xong (không giữ hộ), nên hủy giữa chừng không mất gì.
  - Bấm **Sẵn sàng** khi đồng ý với cả hai phần. Bất kỳ bên nào đổi đồ thì dấu sẵn sàng của **cả hai** bị bỏ, phải bấm lại. Server chỉ nhận "Sẵn sàng" cho đúng phần đồ người đó đã thấy, nên không ai đánh tráo được vào giây cuối.
  - Cả hai cùng sẵn sàng thì đồ đổi chủ ngay lập tức. Nếu một bên không còn đủ đồ đã đưa ra, hoặc túi một bên không đủ chỗ, thì không có gì đổi chủ và cả hai phải bấm lại.
  - Đóng bảng, bấm "Hủy giao dịch", rời game hoặc thế giới đóng đều hủy giao dịch. Để 5 phút không thay đổi gì cũng bị hủy.
- Xong một giao dịch trực tiếp thì cả hai được tính nhiệm vụ "Trao đổi" (mục 17).

## 19. Thị trấn

- Lập thị trấn cần **nhà cấp 2 trở lên**. Tên dài 3–20 ký tự (chữ có dấu, số, khoảng trắng). Tối đa 12 thành viên.
- Thị trưởng mời người đang online. Lời mời hết hạn sau 2 phút.
- Thị trưởng rời thì thành viên vào sớm nhất lên thay. Thị trấn hết người thì giải tán. Thị trưởng mời được và cũng đuổi được người khác.
- Quyền lợi:
  - kênh chat Thành;
  - mở kho nhà của nhau;
  - (v3) đứng trong hàng rào nhà thành viên thì có đủ trạm chế tạo;
  - thành viên online được tính là "người canh" cho nhà của nhau (mất giáp, trăng máu, phần thưởng).

## 20. Chat và lệnh

- Kênh: Tất cả, Chợ, Thành (chỉ thành viên thị trấn). Dài tối đa 200 ký tự, mỗi tin cách nhau ít nhất 0,5 giây.
- `/nick <biệt danh>` đổi biệt danh của mình. Lệnh không hiện lên chat.

## 21. Lệnh admin (bảng ⚙ Admin)

- Mở hoặc đóng thế giới, bật tự đóng, lưu ngay, kick người chơi.
- Chuyển ngay sang ngày hoặc đêm, gọi Đêm trăng máu, gọi boss.
- Tặng vật phẩm (tối đa 9999).
- (từ 2026-12-17) "⛓ Mở cổng hầm ngục tại chỗ" để thử hầm ngục (mục 23).
- (v3) Đặt số ngày (để thử nghiệm).
- (từ 2026-12-17) Lệnh `setLevel` đặt cấp một người đang online (1–30, XP về 0, máu đói thể lực đầy). Chỉ để test tự động (smoke), chưa có nút trong bảng ⚙ Admin.
- Tạo tài khoản, đổi biệt danh, đặt lại mật khẩu.
- **Reset thế giới** (từ 2026-12-17): chơi lại từ ngày 1 mà không cần tắt server.
  - Có ở hai chỗ: cuối bảng ⚙ Admin trong game, và ở phòng chờ (lúc thế giới đóng) nút "🔄 Reset thế giới" ngay cạnh "🌍 Mở thế giới", bấm vào thì hiện khung xác nhận.
  - Phải gõ đúng `RESET` vào ô xác nhận thì nút mới bấm được. Ô "Bản đồ mới" (mặc định bật) chọn bản đồ ngẫu nhiên mới; bỏ chọn thì tạo lại đúng bản đồ cũ.
  - Mất hết: cấp, XP, thiên phú, đồ, nhà, thị trấn, chợ, giao dịch, ngày. Mỗi người vào lại được nhà mới và thiên phú bẩm sinh mới.
  - Giữ nguyên: tài khoản, mật khẩu, biệt danh, cài đặt (độ dài ngày/đêm, tự đóng).
  - Mọi người bị ngắt khoảng 1 giây rồi tự vào thế giới mới. Thế giới đang mở thì mở lại ngay; đang đóng thì vẫn đóng.
  - Thế giới cũ không còn trong game, nhưng file của nó được cất ở `data/backups/reset-world-<giờ>.json` phòng khi cần lấy lại.

## 22. Phím điều khiển

| Phím | Việc |
|---|---|
| W A S D / mũi tên | Di chuyển |
| Chuột trái / Space | Đánh, thu thập / đánh mục tiêu gần nhất |
| 1–6 | Chọn ô công cụ |
| F | Dùng vật phẩm đang cầm (ăn, băng bó, uống Bình nước, Thuốc giải, Cuộn lớp); không cầm đồ dùng được mà đứng sát nước thì uống nước |
| I / Tab | Túi đồ |
| C | Chế tạo |
| E / chuột phải | Tương tác: bảng Nhà (v3), mở rương báu (v3), kho, vào cổng hầm ngục; trong hầm: xuống cầu thang, ra ở lối ra (bấm 2 lần) (từ 2026-12-17) |
| R | (v3) Sửa nhà nhanh khi đứng trong hàng rào |
| T | Thiên phú |
| J | Kỹ năng chủ động (từ 2026-12-17, mục 25) |
| Q / Z / X / V | Dùng kỹ năng ở ô 1 / 2 / 3 / 4 của thanh kỹ năng, ngắm vào chỗ con trỏ chuột (ô V từ 2026-12-18) |
| O | Bảng Nhân vật: lớp, Cuộn lớp, chỉ số, sức mạnh, đổi ngoại hình (từ 2026-12-18, mục 26) |
| Con lăn chuột | Phóng to, thu nhỏ (8–18 ô ngang) |
| G | Thị trấn |
| K | (v3) Chợ (trước đây là M) |
| B | Cửa hàng (từ 2026-12-17) |
| P | Danh sách người chơi, mời giao dịch (từ 2026-12-17) |
| M | (v3) Bản đồ toàn màn hình (góc màn hình luôn có minimap) |
| Enter | Chat (Tab đổi kênh) |
| N | Nhật ký (từ 2026-12-18, mục 36) |
| H | Bảng hướng dẫn. Bảng 📰 Có gì mới đọc `CHANGELOG.md` và tự mở một lần sau mỗi bản mới |
| Esc | Đóng bảng |

**Điện thoại và iPad** (từ 2026-12-18, `client/src/game/touch.ts`): máy có con trỏ chính là ngón tay (`pointer: coarse`) tự chuyển sang điều khiển cảm ứng. Laptop màn cảm ứng vẫn dùng chuột. Ép bật / tắt: `localStorage.wso_touch` = `1` / `0`.

- Khung chơi phủ cả màn hình (không còn khung vuông), số ô thấy được tính theo cạnh ngắn như máy tính.
- Bên trái: cần điều khiển (joystick) để đi; nhân vật quay theo hướng đi.
- Bên phải: ⚔ (giữ = Space, đánh / thu thập mục tiêu gần nhất), E, F, R, kỹ năng Q / Z / X; hàng trên: ☰ (hiện menu bảng), 🗺 (bản đồ, M), 🎒 (túi đồ), 💬 (chat).
- Chạm hoặc giữ một chỗ trên màn hình = chuột trái ở đó (đánh, chặt). Hai ngón kéo ra / chụm lại = phóng to / thu nhỏ.
- Giữ lâu (khoảng 0,5 giây) trên một ô trong các bảng = chuột phải (mặc trang bị, dùng đồ, tháo đồ).
- Màn dọc: HUD dưới đáy (thanh công cụ, kỹ năng, chat) được đẩy lên trên các nút. Minimap và menu bên phải ẩn đi (☰ và 🗺 mở lại).

Phím X (phá) bị bỏ từ v3. Phím B (xây) bị bỏ từ v3, từ 2026-12-17 dùng cho Cửa hàng.

**Góc nhìn isometric** (từ tối 2026-12-17, `client/src/game/iso.ts`, `render.ts`, `characters.ts`): thế giới vẽ chéo 45°, ô đất hình thoi, cây, nhà, người, quái đứng có chiều cao và che nhau theo chiều sâu; tường hầm ngục là khối nổi. Server, protocol và va chạm vẫn dùng tọa độ ô như cũ, chỉ client chiếu hình.
- W đi lên màn hình (tức hướng tây bắc của bản đồ), D sang phải. Minimap và bản đồ M xoay 45° cho khớp màn hình.
- Camera bám mượt theo người chơi. Con lăn chuột zoom từ 8 tới 18 ô ngang (mặc định 12, lưu trong trình duyệt). Điều này thay quyết định trước "khung vuông 9 × 9 ô, không zoom".
- Chuột chỉ vào thân cây, thân quái là chọn đúng nó (chọn theo hình vẽ, không theo ô đất).

Trước góc nhìn isometric, camera gần, khung chơi vuông (từ 2026-12-17, `VIEW_TILES` đã bỏ, `Renderer.resize` trong `client/src/game/render.ts`):

- Khung chơi là **hình vuông** tỉ lệ 1:1, cạnh bằng cạnh ngắn của cửa sổ (thường là chiều cao), đặt giữa màn hình. Phần còn lại của cửa sổ là nền đen.
- **HUD nằm trong khung vuông**: thanh trạng thái, nhiệm vụ, đồng hồ, menu, minimap, chat, thanh công cụ. Các bảng (túi đồ, chế tạo, chợ…) vẫn nổi giữa màn hình.
  - Khung nhỏ hơn 1000 px: menu chỉ còn biểu tượng và phím, minimap nhỏ lại.
  - Khung từ 760 px trở xuống (laptop 1366×768, màn 1080p scale 125%): menu xếp 2 cột, ô thanh công cụ và minimap nhỏ hơn nữa.
- Khung vuông luôn thấy khoảng **9 × 9 ô**: sân nhà và một chút xung quanh, để người chơi không nhìn được xa. Mức zoom tự tính theo cỡ cửa sổ. Con lăn chuột không phóng to thu nhỏ.

- Trước đó trong ngày 2026-12-17: khung vuông 11 × 11 ô với HUD bám mép cửa sổ; trước nữa khung phủ cả cửa sổ, cạnh ngắn thấy 11 ô (màn rộng khoảng 11 × 20 ô); trước nữa zoom cố định 1,6 (màn 1080p khoảng 21 ô cao); trước nữa lăn chuột từ 0,6 tới 1,6.
- Thấy gần nên quái ở xa (cung bắn 8 ô, quái phá nhà sinh cách rào 16–22 ô) thường nằm ngoài màn hình: dùng mũi tên đỏ "⚔ N m" ở mép màn hình và minimap.

## 23. Hầm ngục (từ 2026-12-17)

Luật đầy đủ ở đầu file `shared/dungeon.ts`. Server: `server/src/dungeons.ts`; bản đồ tầng: `server/src/dungeonmap.ts`.

### Cổng hầm ngục

- Hạ Chúa ổ (diệt ổ quái, mục 11) thì một cổng ⛓ mở ngay trên ô của ổ, trong **20 phút** thời gian thế giới mở (`DUNGEON_GATE_SEC`). Cả server được báo trong chat.
- Cổng hiện trên bản đồ và minimap, kèm thời gian còn lại, tầng sâu nhất đã có người tới và số người đang ở trong.
- Mỗi ổ có nhiều nhất một cổng. Diệt lại ổ đó thì cổng cũ đóng và cổng mới mở; người đang ở trong hầm cũ vẫn đi tiếp được.
- Cổng đóng thì không ai vào thêm được, kể cả người vừa ra. Người đang ở trong vẫn chơi tiếp tới khi ra. Người cuối cùng ra khỏi một hầm đã đóng cổng thì hầm đó biến mất.
- Sức mạnh hầm ngục cố định lúc cổng mở, theo ngày hôm đó và bậc của ổ vừa bị diệt (×1, ×1,5, ×2… như quái ổ, `nestPower`).

### Vào và ra

- Đứng cách cổng không quá 3 ô và bấm E.
  - Hầm chưa ai xuống quá tầng 1: vào tầng 1 ngay.
  - Đã có người xuống sâu hơn: hiện bảng chọn tầng, từ tầng 1 tới tầng sâu nhất đã có người tới.
- Nhiều người vào chung một hầm. Cùng tầng thì thấy nhau và đánh chung.
- Ra ở bất kỳ tầng nào, về đúng ô cổng ngoài thế giới:
  - nút "🚪 Rời hầm ngục" trên HUD, bấm 2 lần trong 4 giây; hoặc
  - đứng ở lối ra, bấm E 2 lần trong 3 giây.
- Chết trong hầm thì hồi sinh ở nhà, không mất đồ. Thoát game hoặc thế giới đóng cũng đưa về ô cổng.
- **Hầm ngục không được lưu.** Khởi động lại server là mất hết hầm và cổng; người đang ở trong được lưu ở ô cổng.

### Tầng và quái

- Có **10 tầng**. Mỗi tầng là một bản đồ riêng 48 × 48 ô gồm phòng và hành lang, luôn tối (chỉ sáng quanh người chơi, lối ra và cầu thang).
  - Lối ra (nơi xuất hiện) nằm ở phòng đầu.
  - Có 6 + số tầng con quái thường.
  - **Chúa hầm ngục** đứng ở phòng xa lối ra nhất, cạnh cầu thang xuống.
- Quái đã chết không sống lại trong hầm đó.

Buff ngày 2026-12-17 (người dùng: "buff x3 sức mạnh quái hầm ngục, quái chạy chậm quá, đánh người chơi không mất máu, boss yếu"; hằng số `DUNGEON_POWER`, `DUNGEON_SPEED_*`, `DUNGEON_BOSS` trong `shared/dungeon.ts`): mọi quái trong hầm **×3 máu và ×3 sát thương**, chạy **nhanh ×1,4** (tối đa 4,5 ô/giây; người chơi 3,5). Bảng dưới là số ở tầng 1, ngày 1, ổ bậc 0, đã tính buff.

| Quái | Máu | Tốc độ | Sát thương / hồi đòn | Có ở | XP |
|---|---|---|---|---|---|
| 💀 Bộ xương | 120 | 3,36 | 24 / 1,0 giây | mọi tầng | 14 |
| 🦇 Dơi hang | 54 | 4,5 | 12 / 0,7 giây | mọi tầng | 8 |
| Xác sống (không sợ nắng) | 135 | 2,8 | 30 / 1,0 giây | từ tầng 3 | 15 |
| Xác sống khổng lồ | 540 | 2,24 | 66 / 1,5 giây | từ tầng 6 | 60 |
| 👑 Chúa hầm ngục | 1440 | 3,2 | 42 / 1,3 giây | mỗi tầng một con | xem phần thưởng |

Trước buff: Bộ xương 40 máu, 2,4 ô/giây, đánh 8; Dơi 18, 3,8, 4; Xác sống 45, 2,0, 10; Khổng lồ 180, 1,6, 22; Chúa hầm ngục 320, 1,9, 14.

- Quái mạnh dần theo tầng (`dungeonScale`):
  - máu × (1 + 0,25·(tầng − 1)) × (1 + 0,08·(ngày − 1));
  - sát thương × (1 + 0,12·(tầng − 1)) × (1 + 0,1·(ngày − 1));
  - cả hai nhân thêm sức mạnh ổ, rồi ×3 (`DUNGEON_POWER`).
- Quái thường nhận ra người chơi trong vòng min(tầm nhìn của loại quái, 10) ô đường thẳng, kể cả qua tường, rồi **đi vòng theo hành lang** để tới.
  - Nó bỏ cuộc khi người chơi chạy xa: quãng đường phải đi dài hơn max(quãng đường lúc bắt đầu đuổi, 2 × tầm nhìn) + 4 bước.
  - Không có ai gần thì nó đi lòng vòng quanh chỗ của nó.
- **Chúa hầm ngục** (từ buff 2026-12-17: thêm ×1,5 máu trên ×3 chung, đi 3,2 ô/giây, với xa thêm 0,5 ô, có kỹ năng như boss ngoài thế giới; mọi kỹ năng báo trước bằng vòng đỏ và chữ trên đầu):
  - ⚠ Đập đất: khi người chơi ở sát, cứ 5 giây một lần (trước: 7), vòng cảnh báo bán kính 2,6 ô (trước: 2,2), 1 giây sau gây ×1,6 sát thương (trước: ×1,5) cho ai trong vòng.
  - ⚡ Lao tới: người chơi đứng cách 3 ô trở lên (đi bộ tối đa 10 bước) thì cứ 6 giây nó đánh dấu chỗ người đó đứng, gồng 0,7 giây rồi lao tới đó 10 ô/giây theo hành lang; ai trong vòng 1,5 ô chỗ nó dừng trúng ×1,3 sát thương. Chống đánh rồi chạy.
  - 📯 Gọi quân: lần đầu tụt dưới 60% và dưới 30% máu, mỗi lần gọi 3 Bộ xương quanh nó (mạnh như quái của tầng). Hồi đầy máu thì gọi quân có lại từ đầu.
  - 😡 Cuồng nộ: dưới 30% máu đi nhanh ×1,3, đánh và dùng kỹ năng nhanh ×1,4.
  - Chỉ đuổi người đứng cách chỗ của nó không quá **20 bước đi** (`BOSS_LEASH_STEPS`), tức ra tới hành lang gần phòng chứ không đi khắp tầng. Bị kéo xa hơn thì nó về chỗ.
  - Không còn ai trong vòng 20 ô thì nó hồi đầy máu và quên ai đã đánh nó.
  - Tầng 10 là trùm cuối: ×2,5 máu, ×1,3 sát thương.
- Hạ Chúa hầm ngục thì **cầu thang mở** cho mọi người trong hầm: thông báo "⬇ Cầu thang đã mở", đứng gần cầu thang bấm E để xuống.
- Hạ Chúa tầng 10 là **chinh phục hầm ngục**: cả server được báo "🏆 Chinh phục hầm ngục!".

### Phần thưởng

- Mỗi con quái thường:
  - đồ rơi như ngoài thế giới;
  - XP × (1 + 0,2·(tầng − 1));
  - thêm ⌈tầng / 2⌉ xu;
  - cơ hội rơi 1 🔷 Tinh thạch: 15% + 4% mỗi tầng, tối đa 60%.
- Chúa hầm ngục, cho **mỗi người gây ít nhất 5% máu** của nó:
  - (20 + 10·tầng) xu × sức mạnh ổ, tầng 10 nhân đôi;
  - 2 + tầng Tinh thạch;
  - (60 + 30·tầng) XP × sức mạnh ổ;
  - mảnh cổ vật: 1 từ tầng 5, 2 ở tầng 10;
  - cơ hội rơi một món trang bị ngẫu nhiên (mục 24), tỉ lệ 15% + 5% mỗi tầng. Tầng 1–3 rơi bộ Thợ săn, tầng 4–7 bộ Tinh thạch, tầng 8–10 bộ Cổ vương. Tầng 10 chắc chắn rơi một món Cổ vương.
  - Túi đầy thì phần không vừa bị mất, có thông báo đỏ.

### Luật trong hầm

- Không có màn sương. Không chặt cây, đập đá, uống nước.
- Không thao tác nhà, không nâng cấp đồ. Chỉ chế tạo được món không cần trạm.
- Chợ, cửa hàng, giao dịch, chat vẫn dùng được.
- Người ở trong hầm **không được tính là canh nhà**: nhà coi như chủ vắng mặt (hàng rào vẫn chặn quái nhưng không mất giáp). Vẫn nhận thông báo chiều tối, bình minh và XP bình minh.
- Chuyển bản đồ (vào, xuống tầng, ra) thì giao dịch đang mở bị hủy và kho đang mở bị đóng.
- Danh sách người chơi (P) hiện "⛓ Hầm ngục tầng N" thay cho khoảng cách.
- Admin có nút "⛓ Mở cổng hầm ngục tại chỗ" trong ⚙ Admin để thử: cổng sức mạnh ×1, không gắn với ổ nào, chỉ mở được khi đứng ngoài thế giới.

## 24. Trang bị (từ 2026-12-17)

Số liệu ở `shared/gear.ts` và `shared/data.ts`; server ở `server/src/gear.ts`.

### Mặc và tháo

- Túi đồ (I) có bốn ô trang bị: **Vũ khí, Áo giáp, Găng tay, Giày**.
- Chuột phải một món trang bị trong túi để mặc; mặc đè thì món cũ về túi. Bấm ô đang mặc để tháo (cần một ô túi trống).
- Cầm món trang bị trên tay thì nó chỉ như tay không.

### Công và thủ

- **Công** (atk): +atk % sát thương mọi đòn vào quái, cả cận chiến lẫn cung.
  - Nhân thêm vào vũ khí đang cầm, cấp nâng của nó và thiên phú Sức mạnh.
  - Không tăng sức thu thập.
- **Thủ** (def): sát thương nhận từ quái × 100 / (100 + thủ).
  - Ví dụ: 50 thủ giảm 33%, 100 thủ giảm 50%. Không bao giờ về 0.
  - Nhân thêm vào thiên phú Da dày và màn sương.
- Bảng Túi đồ hiện tổng Công, Thủ và phần thưởng đủ bộ.

| Bộ | Vũ khí | Áo giáp | Găng tay | Giày | Đủ bộ 4 món |
|---|---|---|---|---|---|
| Thợ săn | 🔪 Dao săn: công 10 | 🦺 Áo da: thủ 10 | 🧤 Găng da: công 4, thủ 4 | 🥾 Ủng da: thủ 6 | +5 công, +5 thủ |
| Tinh thạch | 🔨 Búa tinh thạch: công 25 | 🥋 Giáp tinh thạch: thủ 25 | 🥊 Găng tinh thạch: công 10, thủ 10 | 👟 Giày tinh thạch: thủ 15 | +10 công, +10 thủ |
| Cổ vương | 🔮 Trượng cổ vương: công 45 | 🛡️ Giáp cổ vương: thủ 45 | 🦾 Găng cổ vương: công 18, thủ 18 | 👢 Giày cổ vương: thủ 27 | +15 công, +15 thủ |

- "Đủ bộ" là đang mặc đủ 4 món cùng một bộ.

### Chế tạo

| Món | Nguyên liệu | Cần |
|---|---|---|
| Dao săn | 8 gỗ, 8 đá, 6 sợi, 10 xu | |
| Áo da | 20 sợi, 6 gỗ, 15 xu | |
| Găng da | 10 sợi, 8 xu | |
| Ủng da | 10 sợi, 4 gỗ, 8 xu | |
| Búa tinh thạch | 12 Tinh thạch, 30 đá, 10 gỗ, 40 xu | trong rào nhà |
| Giáp tinh thạch | 15 Tinh thạch, 40 đá, 50 xu | trong rào nhà |
| Găng, Giày tinh thạch | mỗi món 8 Tinh thạch, 20 đá, 30 xu | trong rào nhà |
| Trượng cổ vương | 40 Tinh thạch, 3 mảnh cổ vật, 150 xu | trong rào nhà |
| Giáp cổ vương | 50 Tinh thạch, 3 mảnh cổ vật, 150 xu | trong rào nhà |
| Găng, Giày cổ vương | mỗi món 25 Tinh thạch, 2 mảnh cổ vật, 100 xu | trong rào nhà |

- Chế tạo một lần như công cụ (mục 6): đang có món đó trong túi, kho nhà hoặc đang mặc thì không chế tạo thêm được.
- Ngoài chế tạo, trang bị còn rơi từ Chúa hầm ngục (mục 23).

### Nâng cấp

- Từ +1 tới +5, như công cụ (mục 6): trong bảng Chế tạo (C), thẻ "⚒ Nâng cấp", khi đứng trong rào nhà. Nâng được cả món trong túi lẫn món đang mặc.
- Mỗi cấp +20% công và thủ gốc của món.
- Giá như công cụ. Bộ Tinh thạch thêm 2·L Tinh thạch, bộ Cổ vương thêm 4·L Tinh thạch mỗi lần nâng lên cấp L.

### Khác

- Chết không mất trang bị. Giao dịch trực tiếp được; chợ chỉ nhận món chưa nâng cấp.
- 🔷 **Tinh thạch**: tài nguyên mới, chỉ có trong hầm ngục (mục 23). Cửa hàng không bán; mua bán qua chợ hoặc giao dịch.
- Người khác nhìn thấy áo giáp đang mặc qua màu áo trên nhân vật (theo bộ).

## 25. Kỹ năng chủ động (từ tối 2026-12-17; theo lớp từ 2026-12-18)

**Từ 2026-12-18 (bậc F → SSS, mục 37):** kỹ năng không còn học bằng điểm. Học bằng Cuộn kỹ năng, cấp 1 → 5 nâng bằng Mảnh kỹ năng; "bậc 1/2/3" trong các bảng dưới là cấp 1/2/3, cấp 4–5 dùng số của cấp 3 nhân thêm (sát thương, hồi máu +12% mỗi cấp, hồi chiêu −8% mỗi cấp). Đổi lớp không mất kỹ năng. Mỗi lớp có thêm một tuyệt kỹ.

**Từ 2026-12-18 (đại tu RPG):** kỹ năng chia theo lớp nhân vật (mục 26): mỗi lớp 5 kỹ năng riêng, cộng 3 kỹ năng chung (Lấy hơi, Tập trung, Cấp cứu) ai cũng học được. Chỉ học và dùng được kỹ năng của lớp mình và kỹ năng chung. Thanh kỹ năng có **4 ô: Q, Z, X, V**. Đổi lớp thì mất các kỹ năng lớp cũ (điểm trả lại), kỹ năng chung giữ nguyên. Kỹ năng có thể gây hiệu ứng (mục 28). Số liệu đầy đủ ở `shared/skills.ts`; bảng bên dưới phần "Bản đầu" là bản 2026-12-17.

| Lớp | Kỹ năng (cấp mở) | Tóm tắt |
|---|---|---|
| Chiến binh | 💥 Trọng kích (1), 🌀 Lốc xoáy (4), 😡 Cuồng chiến (6), 🔨 Phá giáp (8), 🪓 Kết liễu (12) | Trọng kích gây chảy máu; Lốc xoáy đẩy lùi; Cuồng chiến +20–30% sát thương và tốc độ đánh, nhận thêm 10% sát thương; Phá giáp bỏ qua giáp, làm choáng, ×1,5 lên boss; Kết liễu ×2 khi quái dưới 30% máu |
| Xạ thủ | ➶ Tên xuyên (1), 💨 Lộn tránh (2), 🎯 Mưa tên (5), 🎯 Dấu thợ săn (7), 🧨 Tên nổ (12) | Lộn tránh 3–4 ô, đòn quái trượt trong lúc lộn; Dấu thợ săn: cả đội đánh quái đó +15–25%; Tên nổ làm bỏng |
| Hộ vệ | 🛡️ Húc khiên (1), 😤 Khiêu khích (3), ✨ Hào quang hộ thể (5), 🧱 Tường sắt (8), 🔁 Phản đòn (10) | Húc khiên làm choáng; Khiêu khích: quái quanh 5–7 ô chỉ đánh mình; Hào quang: mình và đồng đội gần nhận ít hơn 20–30%; Tường sắt giảm 50–60% nhưng đi chậm; Phản đòn trả lại đòn quái |
| Druid | 🌸 Bùng nổ tự nhiên (1), 🌵 Gai độc (3), 🌱 Rễ trói (5), 💞 Vòng hồi phục (8), 🦉 Linh thú (12) | Phép (theo Trí tuệ), dùng với món gì cũng được; Gai độc gây độc; Rễ trói giữ chân quái; Vòng hồi phục hồi máu mọi người trong vòng; Linh thú cứ mỗi giây đánh quái gần nhất trong 5 ô |

- Druid tốn ít hơn 20% thể lực khi dùng kỹ năng; Trí tuệ giảm hồi chiêu kỹ năng druid. Mỗi kỹ năng tốn ít nhất 1 thể lực.

### Bản đầu (2026-12-17)

Số liệu ở `shared/skills.ts`; server `server/src/skills.ts`; giao diện `client/src/ui/skills.ts`. Tách riêng khỏi 13 thiên phú (thiên phú giữ nguyên).

- Bảng kỹ năng: phím **J** (hoặc nút ⚔️, hoặc nút trong bảng Thiên phú T). Thanh kỹ năng 3 ô trên HUD, phím **Q, Z, X** (E và R giữ cho tương tác và sửa nhà).
- Điểm kỹ năng = 1 + ⌊cấp / 2⌋ (cấp 30: 16 điểm; tổng 27 bậc, phải chọn). Mỗi kỹ năng 3 bậc, mở theo cấp nhân vật. Đặt lại miễn phí, lấy lại hết điểm, xóa thanh kỹ năng. Học kỹ năng mới tự vào ô trống đầu tiên.
- Server kiểm tra mọi thứ: đã học, đủ cấp, đang trên thanh, hồi chiêu riêng và **hồi chung 1 giây** giữa hai chiêu, thể lực, mũi tên, vũ khí đúng loại, tầm, không đánh cận chiến xuyên rào. Mỗi lần dùng kỹ năng cũng tính như một đòn đánh thường (hồi đòn vũ khí, chậm người). Hồi chiêu chạy theo thời gian thế giới mở.
- Sát thương kỹ năng đi qua công thức chung (mục 7), có chí mạng và màn sương.

| Nhánh | Kỹ năng | Mở ở cấp | Cần | Hiệu ứng theo bậc 1 / 2 / 3 | Hồi chiêu (giây) | Thể lực |
|---|---|---|---|---|---|---|
| Chiến binh | 💥 Trọng kích | 1 | cận chiến | 1 quái trong tầm, ×2 / ×2,4 / ×2,8 | 8 / 7 / 6 | 3 |
| | 🌀 Lốc xoáy | 4 | cận chiến | mọi quái quanh mình bán kính 2 / 2,2 / 2,4, ×1,2 / ×1,4 / ×1,6 | 12 / 11 / 10 | 5 |
| | 🔨 Phá giáp | 8 | cận chiến | 1 quái, ×2,5 / ×3 / ×3,5, thêm ×1,5 lên boss | 20 / 18 / 16 | 4 |
| Xạ thủ | ➶ Tên xuyên | 3 | cung | bay thẳng 10 ô, xuyên 3 / 4 / 5 quái, ×1,6 / ×1,9 / ×2,2, mỗi con sau ×0,75 | 9 / 8 / 7 | 2, 1 tên |
| | 🎯 Mưa tên | 5 | cung | 3 / 4 / 5 mũi tên tỏa 40°, mỗi mũi ×1 / ×1,1 / ×1,2 | 12 / 11 / 10 | 3, mỗi mũi 1 tên |
| | 🧨 Tên nổ | 12 | cung | nổ ở chỗ ngắm (tối đa 8 ô), bán kính 1,6 / 1,9 / 2,2, ×1,8 / ×2,1 / ×2,4 | 16 / 14 / 12 | 4, 3 tên |
| Sinh tồn | 🌬️ Lấy hơi | 2 | | hồi 40% / 50% / 60% thể lực | 40 / 35 / 30 | 0 |
| | 👁️ Tập trung | 6 | | +20% / +25% / +30% chí mạng trong 8 / 10 / 12 giây (mất khi chết) | 45 / 40 / 35 | 3 |
| | 💚 Cấp cứu | 10 | | hồi 25% / 30% / 35% máu | 90 / 80 / 70 | 2 |

- Lấy hơi và Cấp cứu không dùng được (không tốn gì) khi thể lực, máu đang đầy. Trọng kích, Phá giáp không có quái trong tầm thì không dùng được.
- Mũi tên kỹ năng bay như cung thường (sát thương khi tới nơi) và vẫn bay xuyên tường hầm ngục như cung thường.

## 26. Lớp nhân vật (từ 2026-12-18)

**Từ 2026-12-18 (bậc F → SSS, mục 37):** một nhân vật mở khóa được nhiều lớp. Dùng Cuộn lớp của lớp chưa có thì mở khóa và chuyển sang lớp đó; cuộn của lớp đã mở bị từ chối (giữ cuộn). Đổi giữa các lớp đã mở ở bảng O, miễn phí. Các ý "điểm chỉ số và kỹ năng lớp cũ được trả lại" bên dưới không còn đúng.

Số liệu ở `shared/classes.ts`, `shared/power.ts`; server `server/src/classes.ts`; giao diện `client/src/ui/classPicker.ts`, `client/src/ui/character.ts`.

- **Cuộn lớp** (từ 2026-12-18, người dùng yêu cầu "lúc đầu không có lớp, lớp lấy bằng cuộn"; `CLASS_SCROLLS` trong `shared/classes.ts`, server `server/src/classes.ts`):
  - Lần đầu vào game chỉ chọn **ngoại hình** (nam/nữ, 6 màu da, 8 kiểu tóc, 8 màu tóc). Nhân vật bắt đầu là **🧍 Người sống sót**, chưa có lớp: chỉ số đều 5/5/5/5/5 (mỗi cấp +0,4 mỗi chỉ số), chỉ có 3 kỹ năng chung, không có nội tại. Vẫn đánh, thu thập, cộng điểm chỉ số bình thường.
  - Lớp đến từ **Cuộn lớp** 📜: Cuộn Chiến binh, Cuộn Xạ thủ, Cuộn Hộ vệ, Cuộn Druid. Dùng cuộn (cầm và bấm F, hoặc chuột phải trong túi đồ) thì thành lớp đó, cuộn mất đi. Ở đâu cũng dùng được, cần 10 giây không đánh và không bị đánh. Dùng cuộn của lớp đang có thì bị từ chối.
  - Nhiệm vụ **"Chọn con đường"** (ngay sau "Đêm đầu tiên", mục 17) cho **một cuộn tự chọn**: bảng chọn 4 lớp tự mở; "Để sau" hoặc Esc thì đóng, mở lại bằng nút "📜 Nhận Cuộn lớp" ở bảng Nhân vật (O). Mỗi nhân vật nhận một lần. Cuộn khác chỉ có qua giao dịch, Chợ, hoặc admin tặng (cửa hàng không bán).
  - Dùng cuộn: điểm chỉ số và kỹ năng của lớp cũ được trả lại (kỹ năng chung giữ nguyên); được vũ khí khởi đầu của lớp (nếu chưa có): Chiến binh Kiếm đá, Xạ thủ Cung gỗ (+ 40 mũi tên nếu là lớp đầu tiên), Hộ vệ Giáo, Druid Gậy gỗ.
  - Trước đó trong ngày 2026-12-18: nhân vật mới bắt buộc chọn lớp trước khi chơi (miễn phí), đổi lớp trong rào nhà tốn 50 × cấp xu.
- Nhân vật cũ: đã có lớp thì giữ lớp; chưa có lớp thì là Người sống sót. Nhân vật đã qua "Đêm đầu tiên" nhận cuộn bất cứ lúc nào ở bảng O. Đổi ngoại hình miễn phí ở bảng O.
- Thu thập, chế tạo, nhà, mua bán, giao dịch như nhau cho mọi lớp.

| Lớp | Vai trò | Chỉ số cấp 1 (STR/AGI/VIT/INT/END) | Mỗi cấp thêm | Nội tại |
|---|---|---|---|---|
| ⚔️ Chiến binh | Sát thương cận chiến | 9 / 4 / 6 / 1 / 5 | STR +1, VIT +0,5, AGI +0,25, END +0,25 | Cận chiến +15%; mỗi quái quanh 3 ô sau con đầu +5%, tối đa +20% |
| 🏹 Xạ thủ | Sát thương tầm xa | 4 / 9 / 5 / 2 / 5 | AGI +1, VIT +0,5, STR +0,25, END +0,25 | Cung +15% sát thương, +10% chí mạng, bắn xa thêm 1,5 ô; +15% lên mục tiêu bị đánh dấu |
| 🛡️ Hộ vệ | Chống chịu, bảo vệ | 6 / 3 / 9 / 1 / 6 | VIT +1, STR +0,5, END +0,5 | Thủ ×1,25 và +10 thủ; nhận ít hơn 10% sát thương |
| 🌿 Druid | Phép, hồi máu, khống chế | 2 / 4 / 5 / 9 / 5 | INT +1, VIT +0,5, AGI +0,25, END +0,25 | Hồi máu ×1,25; phép +15%; kỹ năng tốn ít hơn 20% thể lực |

- **Gậy gỗ** (🔮, vũ khí druid, chế tạo 12 gỗ, 6 sợi, 4 quả mọng): bắn cầu phép 7 ô, 7 sát thương phép mỗi 0,9 giây, không cần đạn, bắn qua hàng rào như cung. Nhiệm vụ "Cung tên" cũng hoàn thành khi có Gậy gỗ.
- Một đội gợi ý: Chiến binh gây sát thương, Xạ thủ bắn xa và đánh dấu, Hộ vệ giữ quái, Druid hồi máu và trói. Chơi một mình vẫn qua được mọi thứ.

## 27. Chỉ số và sức mạnh (từ 2026-12-18)

- Năm chỉ số: 💪 **Sức mạnh** (STR), 💨 **Nhanh nhẹn** (AGI), ❤️ **Thể chất** (VIT), 🔮 **Trí tuệ** (INT), ⚡ **Bền bỉ** (END).
- Tổng = chỉ số của lớp theo cấp + điểm tự cộng + chỉ số trên đồ (dòng phụ, mục 29). Mỗi cấp sau cấp 1 được **2 điểm** tự cộng (bảng O, Shift + bấm cộng 5). Đặt lại điểm miễn phí khi 10 giây không đánh nhau.
- Mỗi điểm (bảng `ATTR_SCALING` trong `shared/power.ts`):

| Chỉ số | Tác dụng mỗi điểm |
|---|---|
| STR | +1,5% sát thương cận chiến |
| AGI | +1,2% sát thương cung; chí mạng thêm tới 20%, tốc độ đánh nhanh thêm tới 30%, chạy nhanh thêm tới 10% (giảm dần theo điểm, không bao giờ chạm mức tối đa) |
| VIT | +2,5% máu tối đa |
| INT | +2% sát thương phép, +1,5% sức hồi máu; hồi chiêu kỹ năng druid nhanh thêm tới 25% (giảm dần) |
| END | +2,5% thể lực tối đa, +2% tốc độ hồi thể lực, +0,5 thủ |

- Máu, đói, thể lực gốc vẫn là 10 × cấp (mục 4), rồi nhân theo VIT, END. Thiên phú (mục 16) vẫn cộng như cũ.
- **Công thức sát thương** (một chỗ duy nhất, `shared/combat.ts`, mỗi hệ số nhân đúng một lần): vũ khí × độ hiếm × cấp nâng × thiên phú Sức mạnh × lớp và chỉ số theo loại sát thương (cận chiến / tầm xa / phép, cộng thưởng đám đông của chiến binh) × Công × kỹ năng × hiệu ứng (cuồng chiến, dấu thợ săn) × giáp quái × màn sương × chí mạng.
- **Giáp quái** (từ 2026-12-18): sát thương × 100 / (100 + giáp − xuyên giáp). Người đá 40 giáp, bộ xương 5, Chúa hầm ngục 15, quái "Bọc giáp" +40.
- **Sát thương nhận vào** × Da dày × nội tại Hộ vệ × 100 / (100 + thủ) × che chở / tường sắt / cuồng chiến × màn sương, tối đa 60% máu mỗi đòn (boss 85%). Thủ = (Thủ trang bị + dòng Thủ + 0,5 × END), Hộ vệ ×1,25 + 10.
- Tốc độ đánh: thiên phú Nhanh nhẹn × AGI × cuồng chiến, không nhanh hơn 45% thời gian gốc.
- Bảng Nhân vật hiện **Lực chiến** (một con số tổng để so sánh, không dùng trong luật).

## 28. Hiệu ứng trạng thái (từ 2026-12-18)

Số liệu ở `shared/status.ts`; server `server/src/status.ts`. Hiện bằng biểu tượng trên đầu nhân vật / quái, trên khung mục tiêu, và hàng hiệu ứng của mình trên HUD kèm thời gian.

| Hiệu ứng | Loại | Tác dụng |
|---|---|---|
| ☠️ Trúng độc, 🩸 Chảy máu, 🔥 Bỏng | gây sát thương theo thời gian | mất máu mỗi giây; mỗi loại cộng dồn tối đa 3 nguồn. Trên người chơi không bao giờ làm tụt dưới 1 máu. 🧴 Thuốc giải (1 túi độc + 3 quả mọng) xóa cả ba |
| 💫 Choáng | khống chế | quái không đi, không đánh. Boss: thành Chậm 40% |
| 🌱 Bị trói | khống chế | quái không đi, vẫn đánh được trong tầm |
| 🐌 Chậm | khống chế | đi chậm (không dưới 35% tốc độ) |
| 💚 Hồi máu | có lợi | hồi máu mỗi giây |
| 🎯 Bị đánh dấu | bất lợi (quái) | nhận thêm sát thương từ mọi người |
| 😤 Bị khiêu khích | bất lợi (quái) | chỉ đánh người khiêu khích |
| 🛡️ Được che chở, 🧱 Tường sắt | có lợi | giảm sát thương nhận vào |
| 😡 Cuồng nộ, 🔁 Phản đòn, 🦉 Linh thú, 💨 Né tránh, 👁️ Tập trung | có lợi | xem kỹ năng (mục 25) |

- **Giảm dần khống chế:** cùng một nhóm (choáng + trói chung một nhóm, chậm riêng) dính lần 2 trong 12 giây chỉ còn 50% thời gian, lần 3 còn 25%, sau đó miễn nhiễm tới hết 12 giây. Boss chỉ chịu 35% thời gian. Không có khóa choáng vô hạn.
- **Người chơi không bao giờ bị choáng hay trói** bởi quái (thành Chậm 50%). Quái có thể gây độc, chảy máu, chậm.
- Mọi hiệu ứng giảm sát thương cộng lại vẫn để lọt ít nhất 30% sát thương.

## 29. Độ hiếm và dòng phụ (từ 2026-12-18)

Số liệu ở `shared/rarity.ts`.

| Độ hiếm | Màu | Chỉ số gốc × | Số dòng phụ |
|---|---|---|---|
| Thường | xám | 1 | 0 |
| Tốt | xanh lá | 1,12 | 1 |
| Hiếm | xanh dương | 1,25 | 2 |
| Sử thi | tím | 1,4 | 2 (lớn hơn) |
| Huyền thoại | cam | 1,6 | 3 |
| Thần thoại | đỏ | 1,85 | 4 |

- Chỉ vũ khí (không tính rìu, cuốc) và trang bị có độ hiếm. Đồ có từ trước bản này là Thường.
- Dòng phụ ngẫu nhiên: +STR/AGI/VIT/INT/END, +% chí mạng, +% sát thương chí mạng, xuyên giáp, +% sức hồi máu, +Công, +Thủ. Dòng phụ hợp với lớp của người nhận dễ ra hơn (chiến binh STR, xạ thủ AGI, hộ vệ VIT/Thủ, druid INT/hồi máu) nhưng dòng nào cũng có thể ra.
- Độ hiếm khi có đồ: chế tạo 70% Thường, 24% Tốt, 6% Hiếm; rương báu, quái tinh anh, vô địch, boss, Chúa hầm ngục ra đồ hiếm hơn (bảng `DROP_RARITY_WEIGHTS`).
- Nâng cấp vẫn +1 tới +5 như cũ (độ hiếm không nâng trần), bảng nâng cấp hiện trước chỉ số sau khi nâng.
- 💠 **Đá rèn** (1 lõi người đá + 1 tinh chất bóng tối + 2 bột xương + 20 xu, trong rào nhà): đổi lại ngẫu nhiên các dòng phụ của một món (giữ món, độ hiếm, cấp nâng). Nút "💠 Rèn lại" trong túi đồ và thẻ Nâng cấp.
- Chợ chỉ nhận đồ thường (chưa nâng cấp, không độ hiếm, không dòng phụ). Giao dịch trực tiếp giữ nguyên tất cả; hai món khác độ hiếm hay dòng phụ là hai món khác nhau.
- Túi đồ: viền ô theo màu độ hiếm, tooltip có dòng phụ và so sánh (xanh / đỏ) với món đang mặc hoặc đang cầm.

## 30. Quái theo kiểu, tinh anh và vùng (từ 2026-12-18)

Số liệu ở `shared/data.ts` (`MONSTERS`, `MONSTER_TIERS`, `MONSTER_MODS`, `MONSTER_ECOLOGY`); server `server/src/monsterai.ts`.

| Quái | Máu / tốc độ / sát thương | Kiểu | Ở đâu |
|---|---|---|---|
| 💀 Bộ xương | 40 / 2,4 / 8 mỗi 1,4 giây, giáp 5 | **bắn cung**: giữ khoảng 4 ô, bắn 6 ô; mũi tên bay, chạy khỏi chỗ ngắm 0,7 ô là né | hầm ngục, quân gọi |
| Sói hóa ác | 70 / 3,4 / 11 | cận chiến, 35% gây chảy máu, gọi bầy | rừng, hoang dã, từ ngày 3 |
| Kẻ rình bóng tối | 80 / 3,0 / 16 | **phục kích**: gần như vô hình tới khi người chơi tới gần 4,5 ô, rồi lao 4 ô | đồng cỏ, hoang dã, ban đêm, từ ngày 2 |
| Bọ độc | 60 / 2,2 / 7 | 50% gây độc; mỗi 6 giây phun độc vào chỗ người chơi (vòng cảnh báo r 1,6) | rừng, đồng cỏ, từ ngày 2 |
| Pháp sư xác sống | 110 / 2,0 / 12 | **pháp sư**: giữ khoảng 5,5 ô, bắn phép 7 ô, mỗi 12 giây gọi 2 bộ xương (tối đa 4); chết thì quân gọi tan | hoang dã từ ngày 5; hầm ngục từ tầng 3 |
| Người đá | 220 / 1,4 / 20, giáp 40 | **đập đất** quanh mình mỗi 5 giây (vòng cảnh báo r 2,2, ×1,5) | núi đá từ ngày 2; hầm ngục từ tầng 5 |
| Dơi hang | như cũ | bay lượn né tránh | hầm ngục |

- **Theo vùng:** quái sinh tự nhiên chọn loại theo vùng của ô (vùng nhà gần nhất trong 22 ô, ngoài ra là hoang dã) và theo ngày/đêm. Rừng: sói, sói hóa ác, bọ độc; Núi đá: người đá, khổng lồ; Đồng cỏ: sói, bọ độc, kẻ rình; Hoang dã: thêm pháp sư. Ban ngày tối đa ⌈1,5 × số người chơi⌉ quái tự nhiên (trước: 1 sói mỗi người). Luật quái quanh nhà, quái phá nhà, quái săn, trăng máu giữ nguyên.
- Mỗi con quái có **cấp** hiện trên bảng tên: ngày + 2 × tầng hầm ngục (+2 tinh anh, +4 vô địch).
- **Tinh anh** (viền xanh) và **Vô địch** (viền cam, to hơn):

| Bậc | Máu × | Sát thương × | Tốc độ × | Thuộc tính đặc biệt | XP × | Rơi trang bị |
|---|---|---|---|---|---|---|
| Tinh anh | 2,2 | 1,35 | 1,08 | 1 | 3 | 20% |
| Vô địch | 4 | 1,7 | 1,12 | 2 | 6 | 60% |

  - Tỉ lệ: tinh anh 2% ngày 1, +1,2% mỗi ngày (+1,5% mỗi tầng hầm ngục), tối đa 22%; vô địch từ ngày 4 (hoặc tầng 3), tối đa 6%. Quân canh ổ nửa tỉ lệ. Không bao giờ: boss, quân gọi, quái phá nhà / quái săn ngày 1–2.
  - Thuộc tính đặc biệt: 💨 Nhanh (+30% tốc độ), 🛡️ Bọc giáp (+40 giáp), 🧛 Hút máu (hồi 30% sát thương gây ra), ☠️ Có độc (40% gây độc), ⚡ Điên cuồng (đánh nhanh hơn 40%), 💚 Tự hồi (2% máu/giây sau 3 giây không bị đánh).
- Quái bắn xa và pháp sư dưới 20% máu chạy lùi 2,5 giây. Sói báo động bầy trong 6 ô.
- **Nguyên liệu từ quái:** 🐺 da sói hóa ác, 🧪 túi độc, 🌑 tinh chất bóng tối, ⛰️ lõi người đá, 🦴 bột xương; dùng chế Thuốc giải và Đá rèn. Cửa hàng không bán.

### Boss nhiều giai đoạn (từ 2026-12-18)

- Giai đoạn 2 khi còn 66% máu, giai đoạn 3 khi còn 33% (hiện "Giai đoạn N/3" trên thanh máu boss, sóng xung kích khi đổi giai đoạn).
  - **Chúa ổ:** GĐ1 đánh thường và lao tới; GĐ2 thêm đập đất và gọi quân (66%, 40%); GĐ3 cuồng nộ, đập đất rộng hơn ×1,35 và để lại vũng độc.
  - **Hộ vệ cổ đại:** GĐ1 đập đất và lao tới; GĐ2 ném đá thành loạt 3 viên; GĐ3 gọi quân (33%, 15%) và cuồng nộ.
  - **Chúa hầm ngục:** GĐ1 đánh thường và lao tới; GĐ2 đập đất, gọi bộ xương (66%, 40%); GĐ3 cuồng nộ, đập đất rộng hơn, vũng độc.
- **Đánh theo nhóm:** máu tối đa của boss × (1 + 0,5 × (số người sống trong 20 ô − 1)), tối đa ×3, giữ nguyên phần trăm máu đang có.
- Boss chỉ chịu 35% thời gian khống chế, choáng thành chậm.


## 31. Sinh tồn: nước và khát (từ 2026-12-18)

Đợt 1 của bản yêu cầu "Major Survival Expansion". Luật và số liệu ở đầu `shared/survival.ts`; vật phẩm, công trình, công thức ở `shared/data.ts`; server `server/src/survival.ts`, `weather.ts`, `structures.ts`. Mọi tốc độ dưới đây tính theo thời gian thế giới mở.

- Thanh **💧 Khát**: tối đa bằng thanh đói (10 × cấp). Cạn trong **16 phút** (nắng nóng ×1,5, cơ thể nóng ×1,6, đau bụng ×1,5). Khát = 0 thì mất 1% máu tối đa mỗi giây.
- Đồ uống hồi theo **phần trăm** thanh khát, nên cấp nào một bình cũng đáng như nhau. Uống xong được trả lại **🍶 Bình rỗng**.

| Nước | Khát | Thể lực | Rủi ro đau bụng | Có từ |
|---|---|---|---|---|
| 🥤 Nước chưa lọc | 40% | +20 | 25% | múc ở hồ |
| 🚰 Nước lọc | 45% | +40 | 3% | bộ lọc, thùng hứng mưa |
| 💧 Nước sạch | 50% | +60 | không | nồi đun, giếng, cửa hàng |
| 🧊 Nước tinh khiết | 60% | +80, +5 máu | không | máy lọc tiên tiến |

- Đứng sát **hồ** bấm F (không cầm gì dùng được): khát và thể lực đầy, **20%** bị đau bụng. Cầm Bình rỗng mà bấm F sát hồ thì **múc đầy cả chồng bình** thành nước chưa lọc.
- **Nước biển** (ô nước cách mép bản đồ dưới 8 ô) mặn: không uống, không múc được.
- Bình rỗng: chế từ 2 đất sét (cần lửa trại), mua ở cửa hàng, câu cá đôi khi được.

## 32. Đồ ăn, hỏng, câu cá, săn, trồng trọt (từ 2026-12-18)

- Đồ ăn sống dễ gây **🤢 Đau bụng**: thịt sống 30%, cá sống 20%, nấm 15%, đồ ôi 80%.
- **Đồ hỏng dần**: đồ ăn tươi trong túi, kho nhà, rương tự xây, công trình hóa **🤮 Đồ ôi** sau trung bình (từ 2026-12-18 lâu gấp 3, `SPOIL_TIME_MULT` trong `shared/survival.ts`, người dùng thấy hỏng quá nhanh): cá sống 45 phút, thịt sống 60, nấm 90, quả mọng 120, cá nướng và các món canh 135, thịt nướng và khoai nướng 180, thảo dược và cà rốt 270, khoai tây 360. Mỗi món trong chồng hỏng riêng lẻ, nên chồng lớn vơi dần. **🧊 Tủ lạnh**: đồ cất trong đó không bao giờ hỏng (mục 36). **Thịt khô, cá hun khói không bao giờ hỏng.** Đồ đang rao ở Chợ hoặc đang trong giao dịch không hỏng.
- **Nấu ăn mất thời gian** trong công trình (không còn công thức "Thịt nướng" tức thì): lửa trại nướng thịt, cá, khoai; giàn phơi làm thịt khô, cá hun khói.
- **Món bổ dưỡng** (bản thiết kế "Món ăn bổ dưỡng"): Súp rau, Canh cá (và Khoai nướng) cho **😋 No đủ chất**: hồi máu ×1,5, hồi thể lực ×1,25 trong 3–6 phút.
- **Câu cá**: cầm 🎣 Cần câu, đứng cách hồ không quá 2 ô, bấm F rồi đứng yên 4–9 giây. Thường được 1 cá (đôi khi 2, bình rỗng, xương). Không bao giờ hết cá.
- **Săn nai** 🦌: nai không đánh người, chạy trốn khi tới gần 6 ô; cho 3 thịt sống, 2 da thú, xương. Mỗi người chơi online có tối đa 2 con nai quanh thế giới. Sói giờ rơi thêm da thú và xương.
- **Trồng trọt** trên Luống đất: gieo hạt, tưới bằng bất kỳ bình nước nào (mỗi lần tưới đủ 5 phút; trời mưa tự tưới), chỉ lớn khi có nước. Phân bón (thùng ủ phân) làm lớn nhanh ×1,6.

| Cây | Thời gian | Thu hoạch | Hạt giống trả lại |
|---|---|---|---|
| 🥕 Cà rốt | 7 phút | 2–4 | 60% |
| 🥔 Khoai tây | 9 phút | 3–5 | 60% |
| 🌱 Thảo dược | 6 phút | 2–3 | 50% |

- Hạt giống: bụi cây (8% hạt cà rốt, 4% củ khoai), bụi thảo dược (20%), cửa hàng.

## 33. Thời tiết, nhiệt độ, ướt (từ 2026-12-18)

- Thời tiết đổi mỗi 3–6 phút. **Ngày 1 luôn nắng ráo**; càng về sau bão, rét đậm, nắng nóng càng hay gặp.

| Thời tiết | Nhiệt độ | Ướt mỗi giây | Khác |
|---|---|---|---|
| ☀️ Nắng ráo | +0 | 0 | |
| 🌦️ Mưa | −3 | 1 | thùng hứng mưa đầy, tưới cây |
| 🌧️ Mưa to | −5 | 2,2 | khó nhìn hơn |
| 🌫️ Sương mù | −2 | 0 | nhìn rất gần |
| ⛈️ Bão | −8 | 3,5 | rất khó nhìn, sét |
| ❄️ Rét đậm | −12 | 0 | |
| 🔥 Nắng nóng | +14 | 0 | khát ×1,5 |

- **Nhiệt độ môi trường**: ban ngày 22 °C, ban đêm 10 °C, cộng thời tiết. **Cảm nhận** = môi trường + áo khoác + 5 trong rào nhà + 10 gần lửa trại (4 ô) − ướt (ướt đẫm −8).
- **Thân nhiệt** (37 °C) trôi dần về mức hợp với cảm nhận: dễ chịu từ 12 đến 28 °C.
  - Dưới 35,5 °C **🥶 Lạnh**: hồi thể lực ×0,5. Dưới 34 °C **🧊 Hạ thân nhiệt**: mất 0,5% máu mỗi giây, không xuống dưới 25% máu.
  - Trên 38,5 °C **🌡️ Nóng**: khát ×1,6. Trên 39,5 °C **☀️ Say nắng**: hồi thể lực ×0,5, mất máu tới 50%.
  - Thời tiết không tự giết ai.
- **🌧️ Ướt** (0–100): tăng khi mưa ở ngoài trời, trừ khi đứng sát nhà (1,6 ô, có mái) hoặc ngủ trong lều. Khô dần 0,5 mỗi giây, 1,5 trong rào, 4 gần lửa trại.
- **Áo khoác** (ô trang bị thứ 5, không tính vào bộ): 🧥 Áo ấm +8 °C, 🥼 Áo mưa +3 °C và chỉ ướt 15%, 🧣 Áo lông mùa đông +16 °C. Áo khoác có chút thủ.

## 34. Mệt mỏi và ngủ (từ 2026-12-18)

- Thanh **🥱 Mệt mỏi** (100 = khỏe): thức thì giảm hết trong 40 phút. Dưới 30 **Mệt**: hồi thể lực ×0,6. Dưới 10 **Kiệt sức**: thêm sát thương ×0,85, đi chậm ×0,9.
- **Ngủ**: trong rào nhà mình, gần nhà (bảng Nhà, "💤 Ngủ") hoặc giường: đầy trong 20 giây. Ngoài rào có ⛺ Lều trong túi (không phải ban đêm, không có quái trong 8 ô): đầy trong 40 giây, và không bị mưa ướt. Ngủ thì hồi máu ×3.
- Đi lại, đánh, dùng kỹ năng, bị đánh, quái tới gần 8 ô hoặc đã khỏe hẳn thì thức dậy.
- **Đêm trôi nhanh ×4** khi mọi người đang online trong thế giới (ít nhất một người) đều ngủ, trừ đêm trăng máu. Một người không tự bỏ qua được sự kiện chung.

## 35. Bệnh và thuốc (từ 2026-12-18)

| Bệnh | Do | Tác dụng | Chữa |
|---|---|---|---|
| 🤢 Đau bụng (2,5 phút) | nước chưa lọc, đồ sống, đồ ôi | hồi thể lực ×0,5, đói và khát ×1,5, mất máu tới 50% | thuốc thảo dược, thuốc, bộ sơ cứu |
| 🦠 Nhiễm trùng (10 phút) | 15% mỗi lần quái gây chảy máu (trừ khi đã sát trùng) | không hồi máu, mất máu tới 40% | thuốc sát trùng, thuốc, bộ sơ cứu |

| Thuốc | Nguyên liệu | Cần | Tác dụng |
|---|---|---|---|
| 🩹 Băng gạc | 6 sợi | | +30 máu, cầm máu |
| 🍵 Thuốc thảo dược | 3 thảo dược, 1 nước lọc | bản thiết kế, lửa trại | +15 máu, hết đau bụng và độc |
| 🧪 Thuốc sát trùng | 2 thảo dược, 1 than, 1 nước sạch | bản thiết kế, lửa trại | +5 máu, hết nhiễm trùng và chảy máu, 5 phút không nhiễm trùng |
| 💊 Thuốc | 4 thảo dược, 1 thuốc sát trùng, 1 nước tinh khiết | Trạm y tế | +30 máu, hết mọi bệnh |
| 🧰 Bộ sơ cứu | 2 băng gạc, 1 thuốc, 1 thuốc sát trùng, 2 vải | Trạm y tế | +80 máu, hết mọi bệnh, sát trùng |

- Công thức có nước trả lại bình rỗng. Trạm y tế phải đặt thật (đứng trong rào không thay được nó).

## 36. Bản thiết kế, công trình, tài nguyên mới (từ 2026-12-18)

### Bản thiết kế

- Công trình và công thức có ghi "📘 Cần bản thiết kế" chỉ dùng được khi đã học. Học rồi thì nhớ mãi (lưu theo nhân vật).
- Ai cũng biết sẵn **Bộ lọc nước cơ bản**. Bản khác là vật phẩm "📘 Bản thiết kế: …": dùng (F, chuột phải) để học; đã biết thì không mất (đem bán, giao dịch được).
- Có từ: phần thưởng nhiệm vụ, rương báu (gỗ 15% bậc 1; sắt 35% bậc 1–2; cổ vật 60% bậc 2–3), Chúa ổ (40% bậc 2–3 cho mỗi người góp sức), Chúa hầm ngục (30% bậc 2–3), cửa hàng (bậc 1–2).

| Bậc | Bản thiết kế (giá cửa hàng) |
|---|---|
| 1 | Bộ lọc nước cơ bản (có sẵn), Cần câu (120), Luống đất (150), Lều (150), Thuốc thảo dược (120), Áo ấm (150) |
| 2 | Bộ lọc than (450), Thùng hứng mưa (400), Thùng chứa nước (300), Nồi đun nước (400), Giàn phơi (400), Thùng ủ phân (300), Thuốc sát trùng (400), Áo mưa (350), Món ăn bổ dưỡng (400) |
| 3 | Máy lọc tiên tiến, Giếng, Trạm y tế, Áo lông mùa đông (không bán) |

### Công trình sinh tồn

- Chỉ đặt **trong hàng rào nhà mình** (bảng Chế tạo C, thẻ "🏗 Công trình"), mỗi ô một cái, không đè lên nhà, tối đa **4 + 2 × cấp nhà** công trình. Trả nguyên liệu và tạo công trình trong cùng một bước: lỗi thì không mất gì.
- Bấm E vào công trình để dùng. Thành viên cùng thị trấn dùng được, chỉ chủ nhà thu lại được. **Thu lại trả đủ nguyên liệu** và mọi thứ bên trong (túi phải đủ chỗ). Công trình vẫn chạy khi chủ vắng mặt.

| Công trình | Nguyên liệu | Làm gì |
|---|---|---|
| 🔥 Lửa trại | 8 gỗ, 4 đá | nướng thịt, cá (8 giây), khoai (10), đốt gỗ thành than (12); chất đốt gỗ (2 lượt) hoặc than (5); sưởi ấm, hong khô |
| 🛏️ Giường | 12 gỗ, 10 sợi | ngủ |
| 🚰 Bộ lọc nước | 6 gỗ, 2 vải, 4 cát, 4 sỏi, 2 than | nước chưa lọc → nước lọc, 15 giây, chứa 5, 1 than lọc 6 bình |
| 🚰 Bộ lọc than | 12 gỗ, 4 vải, 10 cát, 10 sỏi, 6 than, 4 đất sét | 6 giây, chứa 20, 1 than lọc 20 bình |
| ☔ Thùng hứng mưa | 15 gỗ, 4 vải, 6 đất sét | khi mưa: 1 nước lọc mỗi 25 giây (mưa to, bão ×2), chứa 10 |
| 🛢️ Thùng chứa nước | 20 gỗ, 4 đất sét | kho 8 ô, chỉ chứa bình nước |
| 🍲 Nồi đun nước | 8 đất sét, 10 đá, 6 gỗ | nước chưa lọc → nước sạch, 8 giây; chất đốt gỗ (3) hoặc than (8) |
| ⚗️ Máy lọc tiên tiến | 30 đá, 15 đất sét, 15 than, 20 cát, 20 sỏi, 1 mảnh cổ vật | → nước tinh khiết, 5 giây, 1 than 30 bình |
| ⛲ Giếng | 60 đá, 20 gỗ, 10 đất sét, 20 sỏi | 1 nước sạch mỗi 40 giây, chứa 12 |
| 🎋 Giàn phơi | 15 gỗ, 10 sợi | thịt sống → thịt khô, cá sống → cá hun khói, 60 giây, không cần chất đốt |
| 🟫 Luống đất | 4 gỗ, 4 sợi | trồng cây (mục 32) |
| 🗑️ Thùng ủ phân | 12 gỗ | đồ ôi, xương (30 giây), bột xương (20) → phân bón |
| 🏥 Trạm y tế | 30 gỗ, 10 vải, 20 đá, 10 thảo dược | trạm chế thuốc, bộ sơ cứu |
| 🧊 Tủ lạnh (từ 2026-12-18, không cần bản thiết kế) | 12 sắt vụn, 6 quặng sắt, 4 quặng đồng, 6 đá | kho 16 ô chỉ chứa đồ ăn, nước; **đồ trong tủ không bao giờ hỏng** |

### Tài nguyên mới và mọc lại

- Cát (🏖 đống cát trên bãi cát), sỏi (40% mỗi đòn đập đá), đất sét (mỏ sét ven hồ), than củi (lửa trại), vải (3 sợi), thảo dược và nấm (rừng, đồng cỏ), da thú và xương (sói, nai), phân bón. Đống cát, mỏ sét, thảo dược, nấm hái bằng tay hay dụng cụ gì cũng được.
- **Mọc lại** (từ 2026-12-18, thay luật "không mọc lại" của 2026-12-17): server giữ số cây, đá, bụi, thảo dược, nấm, cát, sét quanh mức ban đầu; thiếu thì mọc thêm một cái ở chỗ ngẫu nhiên hợp địa hình, không gần người chơi (12 ô), không trong rào. Tốc độ: bụi 15 phút, thảo dược, nấm, cát 20 phút, cây, sét 30 phút, đá 60 phút cho mỗi cái thiếu. Thế giới đang chơi được thêm các nguồn mới một lần khi server khởi động.

### Cốt truyện chương 1 "Những ngày đầu"

- Nhiệm vụ mới chen vào đầu chuỗi (mục 17): **Lửa trại**, **Than củi** (có 2 than), **Bộ lọc nước** (đặt bộ lọc), **Nước sạch** (có 2 nước lọc; thưởng bản thiết kế Luống đất và 3 hạt cà rốt), rồi như cũ tới **Đêm đầu tiên** (thưởng bản thiết kế Cần câu), **Chọn con đường**, **Câu cá** (thưởng Giàn phơi), **Giấc ngủ** (thưởng Áo ấm), **Vụ mùa đầu** (thưởng Thuốc thảo dược), rồi Sửa hàng rào… như cũ.
- Tiến độ nhiệm vụ lưu theo tên nhiệm vụ, nên chèn nhiệm vụ mới không làm ai bị lùi. Người đã qua thì bỏ qua các nhiệm vụ mới chèn phía trước.
- **📔 Nhật ký** (phím N): lời người đi trước, mở dần theo nhiệm vụ. Nhân vật mới (và nhân vật cũ ở lần vào kế tiếp) được tặng 2 bình rỗng, 2 nước sạch, 4 quả mọng.

## 37. Bậc F → SSS: lớp, kỹ năng, thiên phú (từ 2026-12-18)

Đợt A của bản yêu cầu "Class, Talent & Skill Progression — F to SSS". Số liệu ở `shared/tiers.ts`, `shared/scrolls.ts`, `shared/skills.ts`, `shared/progression.ts`, `shared/classes.ts`. Đợt B (sau) thêm 10 lớp mới (có lớp ẩn) và khoảng 40 thiên phú.

### Bậc

- 8 bậc từ thấp tới cao: **F, E, D, C, B, A, S, SSS**, mỗi bậc một màu. Lớp, kỹ năng, thiên phú đều có bậc. Bậc khác độ hiếm của đồ (mục 29).
- 4 lớp hiện có đều bậc F.

### Vòng quay thiên phú

- Mỗi nhân vật được **quay đúng một lần**, sau khi chọn ngoại hình. Server quay và lưu kết quả trước khi vòng quay chạy hình, nên thoát giữa chừng không quay lại được; vào lại thì thấy luôn kết quả.
- Kết quả: một thiên phú ngẫu nhiên (13 loại, đều nhau) ở một bậc theo tỉ lệ:

| F | E | D | C | B | A | S | SSS |
|---|---|---|---|---|---|---|---|
| 40% | 25% | 15% | 10% | 6% | 3% | 0,9% | 0,1% |

- Bậc từ A trở lên được báo lên chat. Thiên phú từ vòng quay là **bậc gốc**: đặt lại không mất.
- Thay cho thiên phú bẩm sinh +5 (mục 16). Nhân vật cũ: thiên phú bẩm sinh tính là lượt quay.

### Thiên phú theo bậc

- Hiệu ứng thiên phú bậc F bằng 1 cấp cũ, E 2, D 3, C 4, B 5, A 6, S 7, SSS 8 (bảng mục 16). Các giới hạn cũ vẫn giữ (hồi đòn ít nhất 55%, sát thương nhận ít nhất 40%…).
- **✨ Tinh hoa thiên phú**: mỗi lần lên cấp +3; Chúa ổ +2, Chúa hầm ngục 1 + ⌊tầng / 3⌋, Hộ vệ cổ đại +5 cho mỗi người góp sức.
- Học thiên phú mới (bậc F): 8 tinh hoa, cần đủ cấp "Học từ cấp". Nâng một bậc: F→E 5, E→D 10, D→C 20, C→B 35, B→A 60. Tinh hoa chỉ nâng tới **bậc A**; S, SSS chỉ có từ vòng quay (hoặc admin).
- **Đặt lại** (10 giây không đánh nhau): mọi thiên phú về bậc gốc (từ vòng quay, chuyển từ bản cũ, admin tặng), trả lại toàn bộ tinh hoa đã dùng.
- Nhân vật cũ: mỗi thiên phú đã học (cộng 5 nếu là bẩm sinh) đổi sang bậc tương ứng (1 cấp → F … 8 cấp → SSS) và thành bậc gốc; điểm thiên phú chưa dùng đổi thành 3 tinh hoa mỗi điểm.

### Cuộn kỹ năng và mảnh kỹ năng

- Mỗi kỹ năng có một **📃 Cuộn kỹ năng**. Dùng cuộn (F khi cầm, chuột phải trong túi) thì học kỹ năng ở cấp 1; nếu thanh kỹ năng còn ô trống thì tự đặt vào.
- Học được khi: kỹ năng chung, hoặc kỹ năng của một lớp **đã mở khóa**; cấp nhân vật đủ "cấp mở" của kỹ năng. Không đủ điều kiện thì cuộn **không mất**.
- Cuộn của kỹ năng đã học đổi thành **🧩 Mảnh kỹ năng**: F 2, E 3, D 5, C 8, B 12, A 20, S 35, SSS 60.
- **Nâng cấp kỹ năng** từ cấp 1 tới **cấp 5** ở bảng Kỹ năng (J), ở đâu cũng được. Nâng từ cấp L tốn mảnh (F 3, E 4, D 6, C 8, B 10, A 14, S 20, SSS 30) × L và 20 × L × (bậc, F = 1 … SSS = 8) xu. Cấp 4–5: sát thương và hồi máu +12% mỗi cấp, hồi chiêu −8% mỗi cấp.
- **Chế cuộn**: đổi mảnh lấy cuộn của một kỹ năng tự chọn (kỹ năng chung hoặc của lớp đã mở): F 10, E 15, D 25, C 40, B 60, A 100 mảnh. Bậc S, SSS không chế được.
- Cuộn và mảnh mua bán, giao dịch được. Cuộn bậc S, SSS (chưa có kỹ năng nào) sẽ **gắn với nhân vật**: không giao dịch, không bán.
- Nhân vật mới biết sẵn **Lấy hơi**. Lần đầu mở khóa một lớp thì học miễn phí kỹ năng đầu của lớp đó (Trọng kích, Tên xuyên, Húc khiên, Bùng nổ tự nhiên).
- Nhân vật cũ: kỹ năng đã học giữ nguyên, bậc 1/2/3 cũ thành cấp 1/2/3. Điểm kỹ năng không còn.

| Nguồn | Cuộn | Bậc cuộn | Mảnh |
|---|---|---|---|
| Quái thường (người hạ) | 0,8% | F 70%, E 30% | 4%: 1 |
| Quái tinh anh | 5% | D 50%, C 35%, B 15% | 40%: 1–2 |
| Quái vô địch | 15% | D 30%, C 40%, B 30% | 70%: 2–4 |
| Rương sắt, rương cổ vật | 12% | E 50%, D 40%, C 10% | 50%: 1–3 |
| Chúa ổ (mỗi người góp sức) | 30% | C 50%, B 35%, A 15% | 4–8 |
| Chúa hầm ngục (mỗi người góp sức) | 25% + 2% mỗi tầng | C 40%, B 40%, A 20% | 3–6 + ⌊tầng / 2⌋ |
| Hộ vệ cổ đại (mỗi người góp sức) | 40% | A | 10 |

- 60% cuộn rơi ra là kỹ năng chung hoặc của lớp mình đã mở; còn lại là kỹ năng bất kỳ (để trao đổi). Cuộn bậc B trở lên được báo lên chat. Túi đầy thì mất phần không vừa.

| Bậc | Kỹ năng |
|---|---|
| F | Lấy hơi, Trọng kích, Tên xuyên, Húc khiên, Bùng nổ tự nhiên |
| E | Tập trung, Lốc xoáy, Lộn tránh, Khiêu khích, Gai độc |
| D | Cấp cứu, Cuồng chiến, Mưa tên, Dấu thợ săn, Hào quang hộ thể, Rễ trói |
| C | Phá giáp, Kết liễu, Tên nổ, Tường sắt, Phản đòn, Vòng hồi phục, Linh thú |
| A | 4 tuyệt kỹ (bảng dưới) |

### Tuyệt kỹ

Mỗi lớp một tuyệt kỹ bậc A, cấp mở 15. Thanh kỹ năng chỉ chứa **một** tuyệt kỹ.

| Lớp | Tuyệt kỹ | Tác dụng (cấp 1 / 2 / 3) | Hồi chiêu (giây) | Thể lực |
|---|---|---|---|---|
| Chiến binh | 🌋 Địa chấn | mọi quái quanh mình bán kính 3 / 3,3 / 3,6, ×3 / ×3,4 / ×3,8, choáng 1,2 / 1,4 / 1,6 giây | 60 / 55 / 50 | 8 |
| Xạ thủ | 🌧️ Bão tên | vùng ở chỗ ngắm (tới 9 ô) bán kính 2,6 / 2,9 / 3,2, ×2,6 / ×3 / ×3,4, chậm 40–50%, tốn 6 mũi tên | 60 / 55 / 50 | 7 |
| Hộ vệ | 🏰 Thành lũy | mình và đồng đội trong 6 / 6,5 / 7 ô nhận ít hơn 40 / 45 / 50% sát thương trong 6 / 7 / 8 giây | 75 / 70 / 65 | 6 |
| Druid | 🌪️ Thịnh nộ thiên nhiên | vùng ở chỗ ngắm (tới 8 ô) bán kính 3 / 3,3 / 3,6, ×2,8 / ×3,2 / ×3,6 phép, trói 2 / 2,5 / 3 giây | 60 / 55 / 50 | 8 |

### Nhiều lớp

- Nhân vật giữ danh sách **lớp đã mở khóa** và một **lớp đang dùng**. Cuộn lớp của lớp chưa mở: mở khóa và chuyển sang lớp đó (cần 10 giây không đánh nhau). Cuộn của lớp đã mở: từ chối, giữ cuộn.
- **Đổi lớp** ở bảng Nhân vật (O): sang một lớp đã mở, còn sống, 10 giây không đánh nhau, ở đâu cũng được, miễn phí.
- Kỹ năng đã học của mọi lớp được giữ; chỉ dùng được kỹ năng chung và kỹ năng của lớp đang dùng. **Điểm chỉ số và thanh kỹ năng nhớ riêng cho từng lớp**, đổi lớp thì lấy lại đúng cách cộng điểm và thanh kỹ năng của lớp đó. Mỗi lớp có đủ điểm chỉ số theo cấp.
- Nhân vật cũ: lớp đang có là lớp đã mở khóa duy nhất.

### Lệnh admin (bảng ⚙ Admin, người đang online)

- Mở khóa / bỏ lớp, đặt cấp kỹ năng (0 = bỏ), đặt bậc thiên phú (cũng thành bậc gốc), cộng / trừ tinh hoa, cho quay lại vòng quay, xem tóm tắt tiến trình của một người.
- Tặng cuộn kỹ năng (`sk_<tên kỹ năng>`) và mảnh (`skill_fragment`) bằng lệnh tặng vật phẩm như cũ.

## 38. Đợt B: 10 lớp mới, 29 thiên phú mới (từ 2026-12-18)

Số liệu ở `shared/classes.ts` (`CLASSES`, `CLASS_SCROLL_DROPS`, `HIDDEN_UNLOCKS`), `shared/power.ts` (`CLASS_PASSIVES`), `shared/skills.ts`, `shared/progression.ts` (`TALENTS`, `talentEffects`).

### Lớp mới

| Lớp | Bậc | Vai trò | Nội tại |
|---|---|---|---|
| 🐾 Thợ săn | E | săn thú, bẫy, cung | Cung +10%; +25% sát thương lên thú (sói, sói hóa ác, bọ độc, nai); thú rơi thêm 1 thịt sống, 1 da thú |
| ⛏️ Thợ khai thác | E | khai thác, đánh bằng rìu cuốc | Sức thu thập +2 mọi nguồn; XP thu thập +25%; cầm rìu, cuốc đánh quái +15% |
| 🔧 Kỹ sư | D | bom, bẫy, máy bắn, giữ nhà | Kỹ năng tầm xa +10%; tháp nhà +40%; sửa nhà mỗi gỗ +1 giáp |
| ⚕️ Thầy lang | D | hồi máu, giải độc | Sức hồi máu ×1,4; đồ ăn, băng gạc, thuốc hồi thêm 50%; bệnh hết nhanh gấp đôi |
| 🗡️ Sát thủ | C | chí mạng, đánh lén | Cận chiến +10%; chí mạng +15%, sát thương chí mạng +50%; đòn đầu vào quái đầy máu ×1,5 |
| 🔥 Pháp sư nguyên tố | C | phép lửa, băng, sét | Phép +25%; hồi chiêu kỹ năng phép −10% |
| 👻 Triệu hồi sư (ẩn) | B | linh hồn | Phép +10%; linh thú, chó săn, máy bắn, sói linh hồn mạnh và ở lâu ×1,5 |
| 🌳 Kiếm thánh rừng (ẩn) | A | kiếm và phép | Cận chiến và phép +20%; hồi máu ×1,2; +10 thủ |
| 🌙 Kẻ gác đêm (ẩn) | S | đánh đêm | Ban đêm +30% sát thương, nhận ít hơn 20%, màn sương không làm yếu (vẫn bị xác sống săn) |
| 🌍 Người lữ hành vĩnh cửu (ẩn) | SSS | toàn năng | Mọi sát thương +15%; chạy nhanh +10%; XP +10% |

- Chỉ số gốc lớp thường tổng 25, mỗi cấp +2; lớp ẩn mạnh hơn (B 27, A 28, S 29, SSS 32; mỗi cấp +2,25 tới +3).
- Đồ khởi đầu: Thợ săn Cung gỗ + 30 mũi tên, Kỹ sư, Sát thủ, Kiếm thánh Kiếm đá, Thầy lang, Pháp sư, Triệu hồi sư Gậy gỗ, Kẻ gác đêm Giáo.

### Có lớp mới bằng cách nào

- Cuộn lớp (dùng như mục 37): rương sắt, rương cổ vật 3% (bậc E 70%, D 25%, C 5%); Chúa ổ 6% (E 40%, D 40%, C 20%); Chúa hầm ngục 6% + 1% mỗi tầng (D, C); Hộ vệ cổ đại 20% (C), cho mỗi người góp sức. Cửa hàng bán Cuộn Thợ săn và Cuộn Thợ khai thác giá 800 xu.
- **Lớp ẩn** không có cuộn rơi ra. Bảng Nhân vật chỉ hiện "❔ ???" và một câu gợi ý. Đủ điều kiện thì lớp tự mở khóa (không đổi lớp đang dùng), học luôn 4 kỹ năng thường của lớp, cả server được báo "🔓 Bí mật được hé lộ". Tuyệt kỹ lớp ẩn chỉ có từ cuộn rơi (bậc S, SSS: Chúa hầm ngục, Hộ vệ cổ đại).

| Lớp ẩn | Gợi ý | Điều kiện |
|---|---|---|
| Triệu hồi sư | Những linh hồn dưới lòng đất chỉ nghe lời người hiểu thiên nhiên đã xuống tới tầng sâu. | cấp 12, đã mở Druid, xuống tới tầng 5 hầm ngục |
| Kiếm thánh rừng | Thanh kiếm ngủ trong rừng sâu chỉ thức dậy với chiến binh đã đốn ngàn cây. | cấp 15, đã mở Chiến binh, tự đốn 1000 cây |
| Kẻ gác đêm | Kẻ đứng ngoài màn sương suốt đêm trăng máu và vẫn thấy bình minh. | cấp 18, sống tới bình minh sau một đêm trăng máu đã đứng trong màn sương ít nhất 90 giây |
| Người lữ hành vĩnh cửu | Người đã đi khắp thế gian, mang trong mình bốn con đường. | cấp 25, đã mở 4 lớp, đi bộ 50.000 ô, đã tới cả 3 vùng (rừng, núi đá, đồng cỏ) |

### Kỹ năng lớp mới

Mỗi lớp 4 kỹ năng thường và 1 tuyệt kỹ (cấp mở 15), học bằng cuộn như mục 37. Số liệu ở `shared/skills.ts`.

| Lớp | Kỹ năng |
|---|---|
| Thợ săn | 🕸️ Bẫy thú (E, cấp 1); 🏹 Tên tẩm độc (E, cấp 3); 🐕 Gọi chó săn (D, cấp 6); 🎯 Loạt tên (D, cấp 9); 🐺 Kẻ săn mồi đỉnh cao (B, cấp 15, tuyệt kỹ) |
| Thợ khai thác | 🪓 Bổ củi (E, cấp 1); ⛏️ Đào sâu (E, cấp 2); ⛰️ Ném đá (D, cấp 5); 🦶 Dậm đất (D, cấp 8); 🏔️ Lở núi (B, cấp 15, tuyệt kỹ) |
| Kỹ sư | 💣 Bom lửa (D, cấp 1); 🗼 Máy bắn tự động (D, cấp 3); ⚡ Bẫy điện (C, cấp 6); 🔩 Giáp gia cố (C, cấp 9); 💥 Pháo kích (A, cấp 15, tuyệt kỹ) |
| Thầy lang | 💗 Chữa thương (D, cấp 1); ✨ Thanh tẩy (D, cấp 3); ☁️ Khí độc (C, cấp 6); 💞 Vòng sinh mệnh (C, cấp 9); 🌟 Thánh địa (A, cấp 15, tuyệt kỹ) |
| Sát thủ | 🗡️ Đâm lén (C, cấp 1); 👤 Bước bóng (C, cấp 2); 🔪 Phi dao (B, cấp 5); 🧪 Tẩm độc (B, cấp 8); 💀 Vũ điệu tử thần (A, cấp 15, tuyệt kỹ) |
| Pháp sư nguyên tố | 🔥 Cầu lửa (C, cấp 1); ❄️ Băng giá (C, cấp 3); ⚡ Sét đánh (B, cấp 6); 🔰 Lá chắn nguyên tố (B, cấp 9); ☄️ Mưa thiên thạch (A, cấp 15, tuyệt kỹ) |
| Triệu hồi sư | 🐺 Sói linh hồn (B, cấp 1); 👻 Hồn tiễn (B, cấp 1); 🛡️ Khiên linh hồn (A, cấp 5); 💀 Gặt hồn (A, cấp 8); 👥 Đạo quân linh hồn (S, cấp 15, tuyệt kỹ) |
| Kiếm thánh rừng | 🍃 Kiếm lá (A, cấp 1); 🌳 Rừng ôm ấp (A, cấp 1); 🌿 Lốc gai (A, cấp 5); 🌲 Rễ cổ thụ (S, cấp 8); ⚔️ Phán quyết đại ngàn (S, cấp 15, tuyệt kỹ) |
| Kẻ gác đêm | 🌙 Trảm nguyệt (A, cấp 1); 🕯️ Canh đêm (A, cấp 1); 🌑 Săn trong bóng tối (S, cấp 5); 🏮 Đèn trấn yểm (S, cấp 8); 🌌 Đêm vĩnh hằng (SSS, cấp 15, tuyệt kỹ) |
| Người lữ hành vĩnh cửu | 👣 Đòn lữ khách (S, cấp 1); 🌬️ Bộ pháp gió (S, cấp 1); 🌠 Mưa sao (S, cấp 5); ⏳ Vô thời hạn (SSS, cấp 8); 🌍 Tận cùng thế giới (SSS, cấp 15, tuyệt kỹ) |

- Hiệu ứng mới: ⛏️ Đào sâu (sức thu thập ×1,5 / ×1,75 / ×2), 🗡️ Tẩm độc (mỗi đòn cận chiến làm quái trúng độc). Thanh tẩy và Thánh địa xóa độc, chảy máu, bỏng, đau bụng, nhiễm trùng.

### Thiên phú mới

Mỗi cấp bên dưới là hiệu ứng của 1 cấp: bậc F = 1 … SSS = 8 (mục 37). Có giới hạn để không quá đà (ví dụ chạy nhanh tối đa +16%, giá mua cửa hàng giảm tối đa 30%).

| Nhóm | Thiên phú (học từ cấp): mỗi cấp |
|---|---|
| ⚔️ Chiến đấu | 🎯 Mắt tinh (3): +2% chí mạng; 🩸 Khát máu (6): hạ quái hồi 1% máu; 👑 Diệt boss (10): +5% sát thương lên boss |
| 🪓 Thu thập | 🎣 Ngư phủ (1): câu cá nhanh hơn 8%; 🏖️ Thợ đào (1): +1 sức đào cát, đất sét; 🍀 Nhặt nhạnh (4): 3% thu gấp đôi |
| 💰 Chiến lợi phẩm | 🧰 Thính báu (2): thấy rương báu xa hơn 0,5 ô; 🦴 Lục lọi (3): quái rơi đồ nhiều hơn 8%; 🟡 Nhặt xu (1): +10% xu; 📃 Duyên cuộn (8): cơ hội rơi cuộn kỹ năng ×1,1 |
| ❤️ Sinh tồn | 🐪 Lạc đà (1): −10% khát; 🦉 Cú đêm (3): −10% mệt; 🧊 Chịu rét (3): lúc lạnh ấm hơn 1,5 °C; 🛡 Miễn dịch (5): −10% cơ hội mắc bệnh |
| 🛠️ Chế tạo | ♻️ Tiết kiệm (3): 5% chế tạo không mất nguyên liệu; ⚒️ Thợ rèn (5): −8% giá nâng cấp đồ; 💎 Nghệ nhân (8): đồ chế tạo dễ ra độ hiếm cao; 🍳 Đầu bếp (1): công trình nấu, lọc, phơi nhanh hơn 8% |
| 🧭 Thám hiểm | 👟 Lanh lẹ (4): +2% tốc độ chạy; 🗝️ Mở khóa nhanh (2): mở rương báu nhanh hơn 10%; ☂️ Chống ướt (2): −10% độ ướt; 📚 Ham học (6): +4% XP |
| 🌾 Trồng trọt | 🌱 Tay xanh (1): cây lớn nhanh hơn 8%; 🧺 Bội thu (3): +10% sản lượng; 🌰 Giữ giống (2): +5% trả lại hạt; 💦 Tưới tiêu (4): mỗi lần tưới lâu hơn 15% |
| ⚖️ Buôn bán | 🏷️ Trả giá (2): mua cửa hàng rẻ hơn 3%; 💹 Thương nhân (4): bán cho cửa hàng đắt hơn 4%; 🏪 Sạp hàng (3): +1 đơn ở Chợ |

- Vòng quay thiên phú giờ chọn trong 42 thiên phú. 13 thiên phú cũ giữ nguyên (mục 16).

## 39. Bản đồ lớn và khám phá (từ 2026-12-18)

Luật ở đầu `shared/atlas.ts`; sinh bản đồ `server/src/mapgen.ts`; khám phá, NPC, nhiệm vụ, ghi chép, cầu ở `server/src/explore.ts`, `npcs.ts`, `quests.ts`, `notes.ts`, `bridges.ts`.

- Bản đồ **384 × 384** ô, sinh từ seed: các vùng Rừng, Núi, Ven sông, Đồng cỏ, Thành phố (82 × 82, 7 khu: bệnh viện, siêu thị, cảnh sát, nhà máy, kho, trường, ga tàu…), Hoang dã; thị trấn, làng, trại, hang, mỏ, nhà máy nước, phòng thí nghiệm, trang trại, nhà gỗ, đài phát thanh, đảo giữa hồ.
- **Địa hình mới:** núi (không đi qua, có đèo), nước nông (lội được, chậm ×0,6), nước sâu (cần 🛶 Thuyền), đường, vỉa hè (nhanh ×1,1), cầu, cầu gãy, tường nhà đổ nát, cửa khóa (phòng thí nghiệm, cần 💳 Thẻ từ), ruộng.
- **Cầu gãy:** 1–2 cầu gãy lúc đầu. Đứng gần, bấm E: tốn 60 gỗ, 30 đá, 8 quặng sắt, +80 XP, cả server đi qua được.
- **Thuyền** (bản thiết kế từ nhiệm vụ ven sông; 60 gỗ, 20 sợi, 10 quặng sắt, 6 sắt vụn): có trong túi thì đi được trên nước sâu (chậm ×0,8). Đảo giữa hồ chỉ tới được bằng thuyền.
- Tài nguyên theo vùng; **quặng sắt, quặng đồng** trên đá núi (cần cuốc); Rìu sắt, Cuốc sắt ở bàn chế tạo. Quái hoang dã chọn theo vùng (`server/src/ecology.ts`).
- **Sương mù bản đồ:** bản đồ M (kéo, lăn chuột / chụm hai ngón để zoom, bấm địa điểm để xem thẻ thông tin) chỉ hiện chỗ mình đã đi qua (bán kính 14 ô), cộng chỗ thành viên cùng thị trấn đã đi. Thành phố, thị trấn, làng, đài phát thanh biết sẵn; hang, trại, phòng thí nghiệm, đảo… phải tự tìm (tới gần), hỏi trinh sát (40 xu) hoặc dùng 🗺️ Bản đồ cũ.
- **NPC** ở làng, trại, thị trấn (không bị đánh): thương nhân (mở cửa hàng), giao nhiệm vụ, thầy thuốc (hồi đầy máu, chữa bệnh, 5 xu × cấp), thợ rèn (nâng cấp đồ khi đứng gần), trinh sát, đài phát thanh, già làng. Bấm E để nói chuyện.
- **Nhiệm vụ phụ** (sổ nhiệm vụ phím **L**): mỗi người giao nhiệm vụ có 3–5 nhiệm vụ gắn với nơi thật (dọn ổ quái gần, săn quái, mang đồ, đi tới nơi ẩn, sửa cầu, đọc ghi chép), tối đa 5 nhiệm vụ cùng lúc. **Chuỗi đài phát thanh** (5 bước): tìm nguồn tín hiệu → bệnh viện → dọn ổ dưới bệnh viện (nhận Thẻ từ) → vào phòng thí nghiệm → đọc ghi chép cuối; thưởng 1.500 XP, 300 xu, 2 mảnh cổ vật, bản thiết kế bậc 3, 3 tinh hoa.
- **Ghi chép** 📜 rải trên bản đồ (21 bài, câu chuyện "Dự án Bình Minh"): bấm E để đọc, lần đầu +15 XP, đọc lại ở Nhật ký (N).
- Tài nguyên chỉ được gửi theo vùng quanh người chơi (gói vào game ~250 KB thay vì ~1,1 MB).
- Nhiệm vụ cốt truyện mới: **Thám hiểm** (tự tìm 3 địa điểm, thưởng Bản đồ cũ), **Dọn ổ quái**.

## 40. Ổ quái vĩnh viễn (từ 2026-12-18)

Thay ổ quái và cổng hầm ngục 20 phút của mục 11, 23. Luật ở `shared/atlas.ts` (LAIRS); server `server/src/lairs.ts`, `dungeons.ts`, `dungeonmap.ts`.

- **28 ổ quái** cố định, nguy hiểm 1–5 (xa nhà, trong thành phố, trên núi thì nguy hiểm hơn). Mỗi nhà có ít nhất 2 ổ trong vòng 45 ô. Có ổ ẩn trên bản đồ tới khi tìm thấy.
- 8 kiểu theo nơi: hang, mỏ, nhà máy, hầm bệnh viện, cống ngầm, phế tích, tổ, ga tàu. Bấm E ở cửa để **vào bên trong** (bản đồ riêng 40 × 40, tối).
- **Mục tiêu** mỗi ổ: hạ Chúa ổ, phá Lõi ổ (gọi xác sống), đập 4 trứng (nở sói), hoặc phá 3 cột tà thuật (mỗi cột còn đứng làm quái khác chịu ít hơn 20% sát thương). Ổ nguy hiểm từ 2 có Chúa ổ canh mục tiêu. HUD hiện mục tiêu và số còn lại.
- **Dọn xong là xong mãi:** ổ không bao giờ mọc lại, cả server được báo, người trong ổ được đưa ra sau 20 giây. Ổ trống người 10 phút khi chưa dọn xong thì bên trong làm lại từ đầu.
- **Phần thưởng riêng từng người:** ai gây ít nhất 5% sát thương vào mục tiêu + Chúa ổ (hoặc đang ở trong và đã đánh) được nhận **một lần** ở cửa ổ (E), lúc nào cũng được, kể cả sau khi khởi động lại. Túi phải đủ chỗ, không thì chưa nhận (không mất gì). Thưởng tăng theo nguy hiểm: xu, XP, tinh hoa, mảnh cổ vật, tinh thạch, cơ hội cuộn kỹ năng, cuộn lớp, bản thiết kế, trang bị. Ổ dưới bệnh viện luôn cho 💳 Thẻ từ.
- Dọn xong, ổ mở **cổng hầm ngục vĩnh viễn** (10 tầng như mục 23, không hết giờ, nhớ tầng sâu nhất đã tới).
- Admin: "Dọn ổ ngay", "Tới cửa ổ", "Mở hết bản đồ", dịch chuyển tới tọa độ.

### Rương ngẫu nhiên

Thay bảng rương báu mục 12. Chỉ là nguồn đồ cấp thấp.

- 9 loại theo nơi: thường (bãi trống, ven đường), tiếp tế (trại, nhà gỗ, trang trại, bờ sông), kho (nhà đổ nát) và theo tòa nhà: y tế, đồ ăn, dụng cụ, công nghiệp, cảnh sát, nước.
- Đồ tối đa **bậc D** (cuộn kỹ năng, cuộn lớp), bản thiết kế chỉ bậc 1, trang bị tối đa Hiếm; không có mảnh cổ vật, kiếm hộ vệ, tinh thạch, đồ chìa khóa.
- Mở xong, 15 phút sau rương mới xuất hiện ở **chỗ khác** cùng loại; không bao giờ trong vòng 3 ô cửa ổ quái.

## 41. Tự xây, Lõi nhà, cảnh báo biểu tượng (từ 2026-12-18)

Người dùng yêu cầu: "bỏ nâng cấp nhà và hàng rào, quay lại tự xây; bỏ luật ngoài rào giảm sát thương và nhận thêm sát thương; bỏ cảnh báo chữ hoặc làm thành UI". Luật ở đầu `shared/build.ts`; server `server/src/houses.ts`, `buildings.ts`, `alerts.ts`.

- **Lõi nhà** (thay ngôi nhà có rào): mỗi người một cái, do server đặt. Không bị phá, không có cấp, không giáp. Dùng để hồi sinh (giường gần chỗ chết được ưu tiên), **kho 24 ô** (chủ, thị trấn, admin), **ngủ** trong 3 ô.
- **Đất riêng** bán kính 9 ô quanh Lõi nhà: người khác (không cùng thị trấn) không xây được ở đó.
- **Tự xây ở đâu cũng được** (bảng Chế tạo C, thẻ "🏗 Xây dựng"), trừ: đất riêng người khác, trong làng / trại / thị trấn và tòa nhà, gần cửa ổ quái (3 ô), trên nước, núi, đường đá. Tối đa 400 công trình mỗi người (tính cả công trình sinh tồn). Thiên phú Thợ mộc giảm giá.

| Công trình | Giá | Máu | Ghi chú |
|---|---|---|---|
| 🧱 Tường gỗ | 6 gỗ | 200 | chặn người và quái |
| 🚪 Cửa gỗ | 8 gỗ | 150 | người đi qua, quái không |
| ⛰️ Tường đá | 8 đá, 2 gỗ | 500 | |
| 🟫 Sàn gỗ | 2 gỗ | 50 | |
| 🕯️ Đuốc | 2 gỗ, 1 sợi | 40 | sáng 4 ô |
| 🛠️ Bàn chế tạo | 15 gỗ, 5 đá | 120 | trạm chế tạo, nâng cấp đồ |
| 📦 Rương | 20 gỗ | 200 | 12 ô |
| 🛏️ Giường | 12 gỗ, 10 sợi | 100 | hồi sinh, ngủ |
| 📌 Bẫy gai | 10 gỗ, 4 đá | 120 | 15 sát thương quái giẫm lên |
| 🗼 Tháp canh | gỗ, đá, 6 quặng sắt | | tự bắn quái |

- **Sửa** (phím R, trong 3 ô): tốn một nửa giá theo phần máu đã mất. **Phá** công trình của mình trả lại một phần nguyên liệu.
- **Trạm chế tạo phải có thật:** bàn chế tạo, lửa trại, trạm y tế trong tầm; không còn "đứng trong rào là có đủ trạm". Nâng cấp đồ cần bàn chế tạo hoặc đứng gần thợ rèn NPC.
- **Quái phá nhà ban đêm:** đêm N có N con (tối đa 10) đi tới Lõi nhà của người đang online (hoặc thành viên thị trấn). Gặp tường, cửa chắn đường thì đánh nó (sát thương × 1,5, khổng lồ ×2), mỗi con tối đa **15 đòn** rồi bỏ đi. Chủ nhà ở gần thì nó đánh người trước. Công trình về 0 máu thì mất. Trăng máu: 3 đợt như cũ; sáng sau trăng máu người còn sống được 120 XP + 20 xu.
- **Bỏ màn sương**: ở ngoài ban đêm không còn bị giảm sát thương hay nhận thêm sát thương; không còn luật "không đánh xuyên hàng rào". Ra ngoài ban đêm vẫn bị **xác sống săn** (ngoài mọi đất riêng), chạy về nhà thì chúng thành quái phá nhà.
- **Ngày 1–2:** vùng an toàn bán kính 10 ô quanh Lõi nhà; ra ngoài bị quái săn như mục 11.
- **Cảnh báo bằng biểu tượng** trên HUD (rê chuột / chạm để xem): bị săn, xác sống săn đêm, nhà bị tấn công, tường bị phá, boss gần, thiếu trạm chế tạo; kèm viền đỏ nhẹ quanh màn hình khi nguy hiểm. Bỏ các chữ cảnh báo to cũ. Thông báo lỗi nhỏ, 2 giây, trùng nhau thì gộp (×N), tối đa 3 cái.
- Lập thị trấn cần **nhân vật cấp 3** (thay nhà cấp 2).
- Nhiệm vụ cốt truyện thay các nhiệm vụ nâng nhà: Dựng tường (8 tường gỗ), Cửa gỗ, Sửa tường, Bàn chế tạo, Tường đá (6), Tháp canh.
- Sói sinh theo vùng trên mọi loại đất (trước chỉ trong rừng).
- File thế giới bản 4: địa hình không lưu (sinh lại từ seed), chỉ lưu ô đã đổi (cầu đã sửa). Thế giới cũ không nạp được: phải chơi lại từ đầu (giữ tài khoản).

