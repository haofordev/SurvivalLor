# Luật chơi Wood Survival Online

Toàn bộ luật chơi, để người và Claude hiểu game mà không cần đọc code. Số liệu lấy từ code ngày 2026-12-17.

- Nguồn sự thật luôn là code:
  - `shared/constants.ts`, `shared/data.ts`, `shared/progression.ts`, `shared/house.ts`, `shared/time.ts`;
  - các hằng số trong `server/src/*.ts`.
- Đổi luật hay số liệu trong code thì sửa file này cùng lúc.
- Ký hiệu **(v3)**: luật của bản "chế độ nhà" (protocol v3), chưa lên server thật ngày 2026-12-17. Khi v3 lên, các luật v2 bị thay thế được ghi chú ở từng mục.

## 1. Vòng chơi (v3)

1. Lần đầu vào game, mỗi người được cấp sẵn **một ngôi nhà có hàng rào**:
   - ở một chỗ ngẫu nhiên, cách nhà người khác ít nhất 40 ô (bản đồ tính sẵn khoảng 19–20 chỗ như vậy; hết chỗ thì người đến sau được đặt ở chỗ nới lỏng, cách nhà khác khoảng 27 ô);
   - nằm giữa một **vùng tài nguyên** riêng;
   - kèm một **thiên phú bẩm sinh** ngẫu nhiên +5.
2. Ban ngày: thu gỗ, đá, sợi; chế tạo công cụ; **nâng cấp, gia cố, sửa nhà**; mua bán với người khác; tìm **rương báu ẩn**.
3. Ban đêm (ngắn, 3 phút): **1–2 con quái** kéo đến phá nhà. Hàng rào chặn quái nhưng mất giáp sau mỗi đòn; mỗi con đánh tối đa **10 đòn** rồi bỏ đi. **Không đánh xuyên hàng rào được**: phải ra khỏi rào để đánh, hoặc bắn **cung** từ trong rào. Sửa nhà bằng gỗ.
4. Mỗi ngày quái mạnh hơn. Mỗi ngày thứ 3 là **Đêm trăng máu**.
5. Một **chuỗi nhiệm vụ** (kịch bản) dẫn đường từ ngày 1 tới khi hạ boss.

Không còn xây tường hay công trình (v3). Không PvP. Chết không mất đồ.

## 2. Tài khoản và thế giới

- Chỉ đăng nhập, không tự đăng ký. Admin tạo tài khoản: tên đăng nhập 3–16 ký tự `a-z A-Z 0-9 _`, mật khẩu tối thiểu 4 ký tự.
- Biệt danh: tối đa 20 ký tự, có dấu được, hiện thay tên đăng nhập. Người chơi tự đổi bằng `/nick <tên>` (5 giây mới đổi được một lần); `/nick` không kèm gì để xóa. Admin cũng đổi được.
- Có **một** tài khoản admin.
- Thế giới **đóng** cho tới khi admin đăng nhập và bấm "Mở thế giới". Lúc đóng, mọi người ngồi phòng chờ và vẫn chat được.
- Tùy chọn "Tự đóng khi admin thoát": mặc định tắt. Nếu bật, thế giới đóng sau 15 giây kể từ lúc admin thoát.
- Đăng nhập cùng tài khoản ở nơi khác thì phiên cũ bị thay (mã 4003). Admin có thể kick (mã 4002).
- Thời gian trong game, cây mọc lại, boss hồi sinh… chỉ trôi khi thế giới đang **mở**.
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
  - lúc 18:30: "🌙 Đêm thứ N", kèm số quái sẽ đến phá nhà và số giáp mất mỗi đòn;
  - bình minh: "☀️ NGÀY N", kèm XP cho người còn sống;
  - HUD đếm ngược "Trời tối sau m:ss" / "Trời sáng sau m:ss".

## 4. Nhân vật

| Chỉ số | Giá trị |
|---|---|
| Máu | 100 (+ thiên phú). Hồi 0,5/giây khi đói > 50 và đã 5 giây không bị đánh |
| Đói | 100, tụt hết trong 12 phút (thiên phú làm chậm). Đói = 0 thì mất 1 máu/giây |
| Thể lực | 100. Mỗi đòn đánh hoặc thu thập tốn 5, hồi 15/giây sau 1 giây ngừng đánh |
| Tốc độ | 4,5 ô/giây |
| Túi đồ | 24 ô, trong đó 6 ô đầu là thanh công cụ (phím 1–6) |

- **Chết:** không mất đồ. Hồi sinh **tại nhà mình** (v3; trước đây là giường hoặc nhà chính) với máu và thể lực đầy, đói ít nhất 50.

## 5. Thu thập tài nguyên

| Nguồn | Máu | Cho | Mọc lại sau |
|---|---|---|---|
| Cây | 20 | Gỗ | 5 phút |
| Đá | 20 | Đá | 7 phút |
| Bụi cây | 4 | Quả mọng + Sợi | 3 phút |

- Mỗi đòn trừ "sức thu thập" máu của nguồn và cho bấy nhiêu tài nguyên.
- Sức thu thập = công cụ + thiên phú: Rìu đá 3 với cây, Cuốc đá 3 với đá, còn lại 1.
- Nguồn tài nguyên mọc lại đúng chỗ cũ.

## 6. Vật phẩm và chế tạo

| Vật phẩm | Loại | Sát thương / hồi đòn | Khác |
|---|---|---|---|
| Tay không | | 5 / 0,5 giây | |
| Rìu đá | công cụ | 8 / 0,6 giây | chặt cây 3 |
| Cuốc đá | công cụ | 7 / 0,6 giây | đập đá 3 |
| Giáo | vũ khí | 12 / 0,7 giây | |
| Kiếm đá | vũ khí | 16 / 0,5 giây | |
| Kiếm hộ vệ | vũ khí | 28 / 0,5 giây | |
| Cung gỗ | vũ khí tầm xa | 10 / 0,8 giây | bắn xa 8 ô, bắn qua hàng rào, mỗi phát tốn 1 mũi tên |
| Quả mọng | ăn | | +8 đói |
| Thịt sống | ăn | | +5 đói |
| Thịt nướng | ăn | | +30 đói, +10 máu |
| Băng gạc | y tế | | +30 máu |

Tài nguyên khác: Gỗ, Đá, Sợi, Mũi tên (tối đa 99 mỗi ô); Xu (999 mỗi ô); Mảnh cổ vật (50 mỗi ô).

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
- (v3) Đứng **trong hàng rào nhà mình hoặc nhà một thành viên cùng thị trấn** thì coi như có đủ mọi trạm chế tạo. Trước đây phải đứng cách bàn chế tạo hoặc lửa trại không quá 3 ô.

## 7. Chiến đấu

- Tầm đánh cận chiến của người chơi là 1,6 ô, tính từ tâm người chơi tới mép mục tiêu.
- Quái cận chiến chỉ với tới khoảng 1,05 ô từ tâm tới tâm.
- (v3) **Không đánh cận chiến xuyên hàng rào còn giáp**, cả hai chiều (hàm `fenceSeparates`):
  - Người trong rào không đánh được quái ngoài rào (server từ chối, báo "Không đánh xuyên hàng rào được"), và ngược lại.
  - Quái ngoài rào không đánh được người trong rào: nó đánh vào hàng rào.
  - Muốn đánh thì **ra khỏi rào**, hoặc dùng **Cung gỗ**: bắn quái trong vòng 8 ô (cộng bán kính quái), bắn qua hàng rào được, mỗi phát tốn 1 mũi tên. Hết tên thì không bắn được. Cung vẫn chặt cây, đập đá như tay không.
  - Hàng rào đã vỡ (giáp 0) thì không còn chặn gì.
- Sát thương = vũ khí × thiên phú Sức mạnh. Sát thương nhận từ quái × thiên phú Da dày.
- Boss: xem mục 14.

## 8. Quái vật

| Quái | Máu | Tốc độ | Sát thương / hồi đòn | Khi nào | XP | Rơi đồ |
|---|---|---|---|---|---|---|
| Xác sống | 45 | 2,0 | 10 / 1,0 giây | đêm, cháy dưới nắng | 15 | 50% 2 sợi, 1 xu |
| Sói hoang | 32 | 3,8 | 8 / 0,8 giây | ngày và đêm, sinh trong rừng | 10 | 2 thịt sống, 50% 1 xu |
| Xác sống khổng lồ | 180 | 1,6 | 22 / 1,5 giây | đêm (trăng máu, ổ quái) | 60 | 5 xu, 3 sợi |
| Hộ vệ cổ đại (boss) | 1500 | 1,7 | 22 / 1,3 giây | hang boss | 400 | xem mục 14 |

- (v3) **Quái mạnh dần**: chỉ số được nhân lên lúc quái xuất hiện, `d = ngày − 1` (công thức `monsterScale`).
  - Quái sinh ban **đêm**: máu × (1 + 0,15·d), sát thương × (1,4 + 0,2·d). Ví dụ đêm 1 xác sống đánh 14, đêm 5 đánh 22.
  - Quái sinh ban **ngày**: máu × (1 + 0,08·d), sát thương × (1 + 0,1·d).
  - Boss không bị nhân.
- **Sinh quái:**
  - Ban đêm, quanh mỗi người chơi, cách 14–20 ô, ở chỗ tối, không sát người chơi khác dưới 12 ô.
  - Tối đa (v3) min(10, 2 + ngày) con quanh mỗi người (v2 cũ: min(10, 4 + ⌊ngày/2⌋)). Gấp đôi khi trăng máu.
  - (v3) **Quanh nhà ban đêm yên tĩnh:** người đứng trong bán kính hàng rào + 25 ô của bất kỳ nhà nào thì không có quái vãng lai sinh quanh mình, và quái vãng lai (xác sống, sói) không sinh ở chỗ đó. Ở nhà, quái ban đêm chỉ có các con được gửi tới phá nhà (mục 9). Ra vùng hoang dã ban đêm vẫn nguy hiểm như trước.
  - Sói sinh trong rừng, tổng số sói không quá số người chơi.
  - (v3) Không có quái nào sinh trong hàng rào + 3 ô của bất kỳ nhà nào.
- Xác sống bị nắng đốt 10 máu/giây, trừ quái của ổ quái và quái do boss triệu hồi.
- Quái cách mọi người chơi hơn 50 ô thì biến mất (trừ quái đánh trăng máu).
- (v3) Quái nào đánh hàng rào đủ **10 đòn** thì bỏ cuộc: quay lưng đi khỏi nhà, không đánh ai nữa, và biến mất sau 20 giây hoặc khi đã cách hàng rào 20 ô. Vẫn đánh được nó lúc nó bỏ đi.

## 9. Ngôi nhà (v3)

Mỗi người có đúng một nhà, do server đặt. Không tự xây được, không phá được, không bao giờ bị hủy.

| Cấp | Tên | Bán kính hàng rào | Giáp | Kho | Tháp tự bắn (sát thương / hồi) | Giá nâng lên cấp này |
|---|---|---|---|---|---|---|
| 1 | Lều gỗ | 4 | 5 | 8 | không | miễn phí (nhà ban đầu) |
| 2 | Chòi gỗ | 5 | 10 | 12 | không | 25 gỗ, 10 đá |
| 3 | Nhà gỗ | 6 | 16 | 16 | không | 50 gỗ, 25 đá, 10 sợi |
| 4 | Nhà gỗ gia cố | 7 | 24 | 20 | 8 / 1,5 giây | 80 gỗ, 50 đá, 20 sợi, 10 xu |
| 5 | Nhà đá | 8 | 34 | 24 | 10 / 1,3 giây | 120 gỗ, 90 đá, 30 sợi, 25 xu |
| 6 | Nhà đá kiên cố | 9 | 46 | 28 | 12 / 1,2 giây | 160 gỗ, 140 đá, 45 xu |
| 7 | Đồn lũy | 10 | 60 | 32 | 14 / 1,1 giây | 220 gỗ, 200 đá, 70 xu |
| 8 | Thành trì | 11 | 76 | 36 | 17 / 1,0 giây | 300 gỗ, 270 đá, 100 xu, 1 mảnh cổ vật |
| 9 | Pháo đài | 12 | 94 | 40 | 20 / 0,9 giây | 400 gỗ, 350 đá, 140 xu, 2 mảnh cổ vật |
| 10 | Pháo đài huyền thoại | 14 | 115 | 48 | 24 / 0,8 giây | 500 gỗ, 450 đá, 200 xu, 4 mảnh cổ vật |

- **Hàng rào** là vòng tròn bán kính như bảng, tính từ tâm nhà.
  - Người chơi luôn đi qua được.
  - Khi nhà còn giáp, quái **không qua được** theo cả hai chiều và sẽ đánh hàng rào.
- **Quái phá nhà mỗi đêm** (v3): mỗi **nhà có người canh** bị gửi tới:
  - đêm 1: 1 xác sống (lúc 5% của đêm);
  - từ đêm 2: 2 xác sống, mỗi con một đợt (lúc 5% và 30% của đêm);
  - Đêm trăng máu: xem mục 13.
  - Quái sinh cách hàng rào 16–22 ô rồi đi thẳng tới nhà. Người chơi cách nó dưới 6 ô thì nó đuổi đánh người.
- **Mất giáp:**
  - Mỗi đòn trừ **số ngày hiện tại** × hệ số của quái: xác sống và sói ×1, khổng lồ ×2. Ngày 1 mất 1, ngày 2 mất 2…
  - Mỗi con quái đánh hàng rào tối đa 1 đòn mỗi 3 giây, và **tối đa 10 đòn** rồi bỏ đi (mục 8). Ví dụ đêm 2 không ai ra đánh: 2 con × 10 đòn × 2 giáp = mất tối đa 40 giáp.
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

- **Vùng an toàn** trong ngày 1 và 2 = bán kính hàng rào + 14 ô quanh nhà mình (cấp 1: 18 ô). Bản đồ vẽ vòng đỏ đánh dấu.
- Ra ngoài vùng an toàn trong ngày 1–2:
  - Hiện thông báo "⚠ VÙNG Ổ QUÁI" (tối đa 20 giây một lần).
  - Cứ 4 giây có một con quái săn xuất hiện cách 10–14 ô: sói ban ngày, xác sống không sợ nắng ban đêm.
  - Tối đa 3 + ngày con quanh bán kính 16 ô.
- Sang ngày 3 có thông báo "🌲 Rừng đã mở": hết bị săn khi đi xa.
- **Ổ quái** (vùng đất bán kính 5, hiện trên bản đồ):
  - Lúc tạo thế giới có đúng 6 ổ. Khi một nhà được đặt, server thêm ổ để nhà đó có ít nhất 2 ổ trong vòng 38 ô (ưu tiên cách 28–36 ô, không được thì 24–38 ô). Đủ 20 nhà thì có khoảng 18–22 ổ.
  - Luật đặt ổ: cách mọi nhà ≥ 24 ô, cách ổ khác ≥ 20 ô, cách hang boss ≥ 20 ô, cách mép bản đồ ≥ 8 ô. Nhà ở góc bản đồ có thể chỉ có 1 ổ nếu không còn chỗ hợp lệ.
  - Khi có người trong vòng 40 ô, ổ giữ tối đa min(6, 2 + ⌈ngày/2⌉) quái canh, mỗi 6 giây sinh thêm một con.
  - Quái canh: sói ban ngày, xác sống không sợ nắng ban đêm, từ ngày 4 có 20% là khổng lồ.
  - Quái canh tấn công người trong vòng 9 ô, không đi xa ổ quá 14 ô. Ổ không phá được.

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
  - (v3) 2 xác sống, thêm 1 khổng lồ từ ngày 6, sinh cách hàng rào 16–22 ô. Mỗi con cũng chỉ đánh rào tối đa 10 đòn rồi bỏ đi;
  - bản v3 đầu tiên: 2 + cấp nhà xác sống và ⌊cấp/3⌋ khổng lồ;
  - v2 cũ: 3 + 2·cấp xác sống và ⌊cấp/2⌋ + 1 khổng lồ.
- Giới hạn quái quanh mỗi người gấp đôi.
- Bình minh sau trăng máu: người canh nhà được 10 xu × cấp nhà và 120 XP. (v3) Nhận đủ nếu nhà còn giáp, một nửa nếu hàng rào đã vỡ.

## 14. Boss: Hộ vệ cổ đại

- Hang boss "Hang Hộ vệ cổ đại" hiện trên bản đồ, cách điểm xuất phát ít nhất 45 ô.
- Boss có 1500 máu.
  - Cứ 6 giây dậm đất: vòng cảnh báo bán kính 2,5 ô, sau 1,2 giây gây 30 sát thương cho ai trong vòng.
  - Còn nửa máu thì gọi 4 xác sống không sợ nắng.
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
  - giết quái: theo bảng quái;
  - rương báu: theo loại;
  - sống tới bình minh (v3): 20 + 10 × số ngày của đêm vừa qua;
  - qua trăng máu: 120;
  - phần thưởng nhiệm vụ.
- Mỗi lần lên cấp (từ cấp 2) được 1 điểm thiên phú.

## 16. Thiên phú

| Nhánh | Thiên phú | Mỗi cấp | Cấp tối đa | Học từ cấp |
|---|---|---|---|---|
| Thu thập | 🪓 Tiều phu | +1 sức chặt cây | 3 | 1 |
| | ⛏️ Thợ mỏ | +1 sức đập đá | 3 | 1 |
| | 🫐 Hái lượm | +1 sức hái bụi cây | 2 | 3 |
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
| 2 | Rìu đá | chế tạo Rìu đá | 15 XP |
| 3 | Nâng cấp nhà | nhà cấp 2 | 30 XP, 10 xu |
| 4 | Cung tên | chế tạo Cung gỗ | 20 XP |
| 5 | Đêm đầu tiên | sống tới bình minh | 40 XP, 10 xu |
| 6 | Sửa hàng rào | sửa nhà 1 lần | 15 XP |
| 7 | Gia cố | gia cố nhà 1 lần | 20 XP |
| 8 | Thợ săn | hạ 5 quái | 30 XP, 10 xu |
| 9 | Trao đổi | mua một đơn ở Chợ, hoặc có người mua đơn của mình | 30 XP, 10 xu |
| 10 | Nhà gỗ | nhà cấp 3 | 50 XP, 15 xu |
| 11 | Đêm thứ hai | sống tới bình minh | 60 XP, 15 xu |
| 12 | Kho báu | mở một rương báu | 40 XP, 15 xu |
| 13 | Đêm trăng máu | sống tới bình minh sau trăng máu | 150 XP, 40 xu |
| 14 | Nhà đá | nhà cấp 5 | 120 XP, 50 xu |
| 15 | Hộ vệ cổ đại | được chia phần thưởng boss | 300 XP, 100 xu |

## 18. Chợ (mua bán, trao đổi)

- Đăng đơn "bán X lấy Y", dùng được ở bất cứ đâu.
  - Hai món phải khác nhau, số lượng 1–999.
  - Mỗi người tối đa 10 đơn đang mở.
- Hàng bán được server **giữ hộ** (escrow). Người mua trả Y và nhận X ngay, kể cả khi người bán đang offline. Người bán vào Chợ bấm nhận Y.
- Người bán hủy đơn thì hàng trả về túi. Không mua được đơn của chính mình. Túi đầy thì không mua, không nhận được.
- Đơn mới được báo lên kênh chat "Chợ" dạng "📢 X bán … → lấy …".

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
- Tặng vật phẩm (tối đa 999).
- (v3) Đặt số ngày (để thử nghiệm).
- Tạo tài khoản, đổi biệt danh, đặt lại mật khẩu.

## 22. Phím điều khiển

| Phím | Việc |
|---|---|
| W A S D / mũi tên | Di chuyển |
| Chuột trái / Space | Đánh, thu thập / đánh mục tiêu gần nhất |
| 1–6 | Chọn ô công cụ |
| F | Dùng vật phẩm đang cầm (ăn, băng bó) |
| I / Tab | Túi đồ |
| C | Chế tạo |
| E / chuột phải | Tương tác: bảng Nhà (v3), mở rương báu (v3), kho |
| R | (v3) Sửa nhà nhanh khi đứng trong hàng rào |
| T | Thiên phú |
| G | Thị trấn |
| K | (v3) Chợ (trước đây là M) |
| M | (v3) Bản đồ toàn màn hình (góc màn hình luôn có minimap) |
| Enter | Chat (Tab đổi kênh) |
| Con lăn | Phóng to, thu nhỏ |
| H | Bảng hướng dẫn |
| Esc | Đóng bảng |

Phím B (xây) và X (phá) bị bỏ từ v3.
