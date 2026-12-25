# Wood Survival Online: bộ nhớ dự án cho Claude

Đây là bộ nhớ DUY NHẤT của dự án. Người dùng yêu cầu ngày 2026-12-16: không dùng memory local trong `~/.claude/`, chỉ dùng file này để pull code về máy khác vẫn code tiếp được.

- Khi người dùng chốt quyết định mới, đổi hướng, hoặc xong một phase: sửa file này và commit cùng code.
- Không ghi mật khẩu, token, email hay IP vào đây. Repo nằm trên GitHub.

## Luật chơi

Toàn bộ luật chơi (chỉ số, nhà, quái, rương báu, nhiệm vụ, chợ, thị trấn, phím) nằm ở `docs/GAME_RULES.md` và được nạp tự động qua dòng dưới. Đổi luật trong code thì sửa file đó cùng lúc.

@docs/GAME_RULES.md

## Mục tiêu và người dùng

- Game sinh tồn nhiều người chơi trên trình duyệt, cho đồng nghiệp trong công ty chơi cùng. Host trên máy này hoặc một VPS. Đồ họa không quan trọng, chơi được và dễ vào là chính.
- Người dùng nói tiếng Việt, nên trả lời bằng tiếng Việt.
- Người dùng muốn nhanh: thích chia nhiều agent làm song song, hay hỏi "xong chưa". Hãy báo tiến độ ngắn gọn và ước lượng thời gian trung thực.
- Repo: `git@github.com:haofordev/SurvivalLor.git`. Từ 2026-12-18 người dùng yêu cầu: commit và push lên nhánh `ether`, KHÔNG push `main` nữa. SSH đã cài trên máy người dùng; dùng git identity global của họ.

## Quyết định đã chốt với người dùng

- Mọi người chơi bằng web. Có một server, một tài khoản admin. Từ 2026-12-18 người dùng yêu cầu "server always on, no need for admin, account can be created by user": thế giới tự mở khi server khởi động (`ALWAYS_ON` trong `server/src/game.ts`), bỏ tự đóng khi admin thoát; admin vẫn tạm đóng được (mở lại khi khởi động lại). Trước đó thế giới ĐÓNG cho tới khi admin bấm "Mở thế giới".
- Phong cách game sinh tồn trên Steam, gồm:
  - thiên phú;
  - kênh mua bán, trao đổi;
  - nhà, thị trấn;
  - thủ thành chống quái;
  - ngày/đêm kịch tính "như trong phim".
- Từ 2026-12-18 người chơi **tự đăng ký** ở màn đăng nhập (POST `/api/register`, tên, mật khẩu, biệt danh tùy chọn; tối đa 5 tài khoản mỗi IP mỗi giờ, con số do tôi (Claude) chọn). Quyết định cũ bên dưới (chỉ admin tạo) không còn đúng ở phần tạo tài khoản:
  - Admin tạo tài khoản trong ⚙ Admin (tên đăng nhập, mật khẩu, biệt danh).
  - Biệt danh hiện trên đầu nhân vật và trong chat. Người chơi tự đổi bằng `/nick <tên>`.
- Không PvP. Chết không mất đồ.
- Phase 3 (v3, "chế độ nhà / kịch bản phim sinh tồn"), người dùng yêu cầu ngày 2026-12-16:
  - Không còn xây tường hay xây nhà. Mỗi người vào game lần đầu được cấp sẵn 1 ngôi nhà có hàng rào, ở tọa độ ngẫu nhiên, các nhà cách xa nhau ("mỗi người 1 góc").
  - Nhà có cấp (10 cấp). Nâng cấp thì hàng rào và phạm vi nhà mở rộng.
  - Nhà có giáp, cấp 1 có 5 giáp. Gia cố bằng đá để tăng giáp tối đa, sửa nhà bằng gỗ.
  - Ban đêm quái mạnh hơn hẳn và mạnh dần theo ngày. Mỗi đòn quái đánh vào hàng rào trừ giáp bằng số ngày: ngày 1 trừ 1, ngày 2 trừ 2. Hết giáp thì hàng rào vỡ, quái vào trong được; nhà không bao giờ bị phá hủy.
  - Ngày 1–2 không được đi xa nhà: đi xa là vào vùng ổ quái, quái săn người chơi. Trên bản đồ có các ổ quái.
  - Chơi theo kịch bản: chuỗi nhiệm vụ (STORY), thông báo lớn lúc chiều tối và bình minh, đồng hồ đếm ngược tới lúc trời tối.
  - Bản đồ có rương báu ẩn, chỉ thấy khi đến gần, mở mất vài giây.
  - Có minimap và bản đồ toàn màn hình (phím M). Chợ chuyển sang phím K.
  - Mỗi nhân vật mới được ngẫu nhiên 1 thiên phú bẩm sinh +5.
  - Mỗi nhà nằm trong một vùng tài nguyên khác nhau (Rừng rậm / Núi đá / Đồng cỏ) để người chơi phải trao đổi với nhau.
  - Khi đưa v3 lên: XÓA thế giới cũ và chơi lại từ ngày 1, GIỮ tài khoản. Thế giới cũ chuyển vào `data/backups/`, không xóa hẳn.
- Chỉnh v3, người dùng yêu cầu ngày 2026-12-17:
  - Ban đêm chỉ 1–2 con quái đến phá mỗi nhà (đêm 1: 1 con, từ đêm 2: 2 con; trăng máu: 3 đợt × 2 con, thêm khổng lồ từ ngày 6). Mỗi con đánh hàng rào tối đa 10 đòn rồi bỏ đi. Quanh nhà không có quái vãng lai ban đêm.
  - Đêm ngắn để nhanh qua tối: mặc định 3 phút (`DEFAULT_NIGHT_SECONDS` 180). Server thật đã có `nightSeconds: 420` trong `data/config.json`, phải sửa tay thành 180 khi đưa lên.
  - Không đánh cận chiến xuyên hàng rào còn giáp, cả hai chiều. Người chơi phải ra khỏi rào để đánh, trừ khi dùng Cung gỗ + Mũi tên (bắn 8 ô, qua rào, mỗi phát 1 mũi tên). Thêm nhiệm vụ "Cung tên" trước "Đêm đầu tiên".
  - Tài nguyên (cây, đá, bụi) không mọc lại: khai thác hết là mất hẳn, để người chơi phải đi xa. Cờ `NODES_REGROW = false` trong `shared/constants.ts`; lúc nạp thế giới cũ, danh sách chờ mọc lại bị bỏ.
- Chỉnh v3 lần 2, người dùng yêu cầu ngày 2026-12-17 (chi tiết ở `docs/GAME_RULES.md` mục 7, 8, 11):
  - Màn sương ban đêm: đứng ngoài mọi hàng rào thì sát thương và sức thu thập còn 10%, nhận ×3 sát thương từ quái. Ban đêm phải thủ trong rào (bắn cung, sửa nhà). Hằng số `FOG_*`, hàm `inFog`.
  - Cung gỗ giảm từ 10 xuống 5 sát thương.
  - Ngày 1–2, vùng an toàn (vòng đỏ): ra ngoài thì mọi quái trong 20 ô đuổi theo, quái săn tối đa 2 + ngày con mỗi lần ra (không còn vô tận). Chạy vào vòng đỏ là thoát: quái bỏ đi, trong vòng đỏ không quái nào đánh mình (trừ quái phá nhà ban đêm).
  - Ngày 2026-12-17 (sau khi có camera gần 9 × 9 ô) người dùng yêu cầu "thu nhỏ phạm vi an toàn ban đầu lại": `SAFE_MARGIN` 14 → 6 (nhà cấp 1: 17 → 9 ô). Con số 6 do tôi (Claude) chọn, người dùng chưa duyệt.
  - Ngay sau đó người dùng yêu cầu "phạm vi an toàn = phạm vi hàng rào + 20 hoặc 30, dựa vào cấp nhà". Tôi (Claude) hiểu là phần trăm (vì vừa yêu cầu thu nhỏ) và chọn 30%: `SAFE_SCALE` 1,3 thay `SAFE_MARGIN`, `safeRadius = fenceRadius × 1,3` (cấp 1: 3,9 ô; cấp 10: 10,4 ô). Người dùng chưa xác nhận cách hiểu này. Ba test vùng an toàn trong `test-rules.ts` chạy với nhà cấp 10 (`withBigHouse`) vì ở cấp 1 dải giữa hàng rào và vòng đỏ dày chưa tới 1 ô.
  - Ổ quái có quân canh cố định mỗi ngày (min(10, 4 + ngày)), giết hết thì boss Chúa ổ ra, hạ Chúa ổ là diệt ổ, ai góp ≥5% được xu + 1 mảnh cổ vật + XP. Quái ổ chết thì sáng hôm sau có lại; ổ bị diệt thì sáng hôm sau mọc lại mạnh hơn 50% mỗi lần (`nestPower`), thưởng tăng theo. (Ban đầu người dùng chọn "ổ hồi lại sau 30 phút", rồi đổi thành "hôm sau có lại, +50%".)
- Chỉnh v3 lần 3, người dùng yêu cầu ngày 2026-12-17 (kèm ảnh chụp game ở zoom gần nhất; chi tiết ở `docs/GAME_RULES.md` §9, §22):
  - Zoom cố định ở mức gần nhất (`ZOOM` 1,6 trong `client/src/game/Game.ts`), "cho giống game hơn". Ban đầu vẫn cho lăn chuột thu nhỏ; sau đó người dùng yêu cầu bỏ hẳn zoom (2026-12-17), con lăn không làm gì nữa.
  - Rồi người dùng yêu cầu gần hơn nữa ngày 2026-12-17 (kèm ảnh nhà cấp 3 và hàng rào): "full màn hình thì focus nhiêu đây thui, người chơi không nhìn rộng quá". Thay `ZOOM` bằng `VIEW_TILES` 11: cạnh ngắn của màn hình thấy 11 ô, zoom tính theo cỡ cửa sổ (`viewZoom`, kẹp 1–5; màn 1080p khoảng 2,7). Con số 11 do tôi (Claude) chọn theo ảnh (khung ảnh khoảng 10 × 10,7 ô); đổi thì sửa hằng số. Sprite (`SS` 3) và nền đất (`TSS` 2, tối đa 24 mảnh trong bộ nhớ) được vẽ sẵn nét hơn để phóng to không mờ.
  - Rồi người dùng yêu cầu thêm ngày 2026-12-17 (kèm ảnh màn rộng 1692×877): "góc nhìn vẫn to quá, cho màn hình thành vuông, giới hạn ratio 1:1 với height, bên ngoài margin và nền đen". Canvas thành hình vuông cạnh = cạnh ngắn cửa sổ, đặt giữa (`Renderer.resize`), `.game` nền đen, nên thấy 11 × 11 ô. Do tôi (Claude) tự chọn, người dùng chưa duyệt: HUD (thanh trạng thái, menu, minimap, chat) vẫn bám mép cửa sổ, tức nằm trên phần nền đen ở màn rộng, không thu vào trong khung vuông. Mũi tên quái ở mép khung né HUD theo tọa độ cửa sổ đổi sang tọa độ canvas.
  - Lần thứ tư cùng ngày (kèm ảnh, lúc đó trình duyệt người dùng còn chạy bản cũ chưa vuông): "gom HUD vào trong khung vuông luôn, zoom to lên nữa, tầm nhìn xa quá". Cấu trúc mới: `.game-stage` (nền đen, cả cửa sổ) chứa `.game` (khung vuông, `container: view / size`, `Game.layoutView` đặt vị trí theo `viewSquare()` trong `render.ts`) gồm canvas + HUD + chat; `.panels` vẫn ở stage, nổi giữa cửa sổ. HUD co theo khung bằng `@container view` (≤ 1000 px: menu chỉ biểu tượng, minimap 144; ≤ 760 px: menu 2 cột, ô thanh công cụ 46, minimap 120). `VIEW_TILES` 11 → 9, con số do tôi (Claude) chọn.
  - Quái đánh nhà có mũi tên đỏ "⚔ N m" ở mép màn hình chỉ hướng, và dấu ⚔▼ trên đầu khi thấy nó. Server gửi `MonsterState.raid` = id nhà quái đang nhắm (quái phá nhà, hoặc quái vừa húc rào trong `RAID_MARK_SEC` 6 giây).
  - Hàng rào nhỏ lại: bán kính cấp 1–10 là 3, 4, 4, 5, 5, 6, 6, 7, 7, 8 (trước: 4, 5, 6, 7, 8, 9, 10, 11, 12, 14). Vùng an toàn, tầm tháp, ánh sáng nhà tính theo bán kính nên cũng nhỏ theo. Nhà đang có trên server thật tự nhận bán kính mới khi khởi động lại.
- Cửa hàng, nâng cấp đồ, cộng dồn, thể lực, người dùng yêu cầu ngày 2026-12-17 (số liệu ở `shared/shop.ts`, chi tiết ở `docs/GAME_RULES.md` §4, §6, §18):
  - Cửa hàng NPC (phím B, ở đâu cũng dùng được, hàng không hết): bán tài nguyên và Bình nước lấy xu, mua lại bằng một nửa giá bán (ví dụ gỗ bán 2, mua lại 1). Không mua bán xu, mảnh cổ vật, công cụ, vũ khí.
  - Nâng cấp công cụ và vũ khí +1 đến +5 trong bảng Chế tạo (C), tab "⚒ Nâng cấp", khi đứng trong rào nhà: mỗi cấp +20% sát thương gốc, công cụ +1 sức thu thập. Giá lên cấp L: 10·L gỗ, đá, xu; từ +4 thêm L − 3 mảnh cổ vật. Cấp lưu trong `Slot.lvl`, đi theo món đồ. Chợ không nhận đồ đã nâng cấp.
  - Mọi vật phẩm cộng dồn tối đa 9999 mỗi ô (`STACK_MAX`; trước là 99).
  - Thể lực hồi chậm: tự hồi từ cạn tới đầy trong 60 giây (`STAMINA_FULL_REGEN_SEC`; trước khoảng 7 giây). Ăn hồi thể lực (`ItemDef.stamina`); đứng sát sông hồ bấm F uống nước hồi đầy (C2S `drink`); Bình nước 💧 mua ở cửa hàng.
  - Cách quyết số liệu: tôi (Claude) tự đặt giá và chi phí nâng cấp, người dùng chưa duyệt từng con số; đổi thì sửa `shared/shop.ts`.
- Máu, đói, thể lực theo cấp, người dùng yêu cầu ngày 2026-12-17 ("cấp 1 mỗi cái 10, lên 1 cấp +10"; chi tiết ở `docs/GAME_RULES.md` §4):
  - Tối đa = 10 × cấp (+ thiên phú như cũ): `VITAL_PER_LEVEL` trong `shared/constants.ts`, `vitalMax(level)` trong `shared/progression.ts`; `talentEffects(t, innate, level)` giờ cần cấp. `SelfState.maxHunger` mới.
  - Lên cấp thì giá trị hiện tại cũng +10 (`refreshEffects` trong `server/src/players.ts`).
  - Do tôi (Claude) tự chọn để cấp 1 còn chơi được, người dùng chưa duyệt: mỗi đòn tốn 1 thể lực (trước 5); tụt đói, hồi máu (0,5%/giây), chết đói (1%/giây), ngưỡng hồi máu và đói lúc hồi sinh (một nửa) tính theo phần trăm mức tối đa. Sát thương quái, đồ ăn, băng gạc giữ số cố định.
- Chế tạo một lần, danh sách người chơi, giao dịch 2 người, người dùng yêu cầu ngày 2026-12-17 (hằng số ở `shared/trade.ts`, chi tiết ở `docs/GAME_RULES.md` §6, §18):
  - Công cụ và vũ khí đã có (trong túi hoặc kho nhà mình) thì không chế tạo thêm được, chỉ nâng cấp. `craftOnce`, `ownsItem`; `SelfState.stored` = công cụ, vũ khí trong kho nhà. Đồ tiêu hao chế tạo như cũ; đồ từ rương báu, giao dịch, admin không bị giới hạn.
  - Phím P (nút 👥, hoặc bấm số người online trên HUD): danh sách mọi nhân vật, người online lên trước, có vùng tài nguyên và khoảng cách.
  - Giao dịch trực tiếp: mời từ danh sách, ở đâu cũng được; mỗi bên đưa tối đa 8 loại (cả xu, đồ đã nâng cấp giữ cấp); đổi đồ thì bỏ "Sẵn sàng" của cả hai; `tradeReady` phải đúng `rev` đang có (chống tráo đồ giây cuối); đồ nằm trong túi tới lúc đổi (không giữ hộ). Hủy khi đóng bảng, Esc, rời game, thế giới đóng, 5 phút không đổi gì. Tính nhiệm vụ "Trao đổi" cho cả hai.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: không giới hạn khoảng cách; đang giao dịch thì các phím mở bảng khác (I, C, M, E…) bị chặn kèm nhắc, không tự hủy; chết không hủy giao dịch; không cho "Sẵn sàng" khi cả hai bên đều trống.
- Nút "Reset thế giới" cho admin, người dùng yêu cầu ngày 2026-12-17 ("thêm 1 nút reset game hoặc tạo 1 thế giới mới xóa data thế giới cũ"; chi tiết ở `docs/GAME_RULES.md` §21):
  - AdminCommand `resetWorld { newMap, confirm: 'RESET' }`; làm ngay trong tiến trình đang chạy (`resetWorld` trong `server/src/index.ts` thay Game mới; `net.ts` lấy Game hiện hành qua `getGame`), không cần tắt server.
  - Thế giới cũ biến khỏi game nhưng file được CHUYỂN vào `data/backups/reset-world-<giờ>.json` (giữ theo quyết định cũ "không xóa hẳn"). Tài khoản, mật khẩu, biệt danh, config giữ nguyên; "Bản đồ mới" (mặc định bật) đổi `seed`.
  - Người dùng yêu cầu thêm ngày 2026-12-17 (kèm ảnh phòng chờ): đặt nút "🔄 Reset thế giới" ngay cạnh "🌍 Mở thế giới" ở phòng chờ (khi thế giới đóng); bấm thì mở khung gõ RESET. Phần điều khiển reset dùng chung một module `client/src/ui/resetWorld.ts` cho cả phòng chờ và bảng ⚙ Admin.
- Hầm ngục và trang bị, người dùng yêu cầu ngày 2026-12-17. Chi tiết ở `docs/GAME_RULES.md` §23, §24; luật đầy đủ ở đầu `shared/dungeon.ts`. Nguyên văn yêu cầu:
  > "khi diệt ổ quái tạo 1 map mới hầm ngục hầm ngục có 10 tầng có quái có boss diệt quái diệt boss sẽ có thêm phần thương / tạo bộ trang bị vũ kí áo giáp tay chân 4 món tẳng công thủ cho người chơi"
  - Hầm ngục:
    - Diệt ổ thì mở một cổng hầm ngục trên ổ trong 20 phút. Hầm có 10 tầng, mỗi tầng là bản đồ riêng 48 × 48 ô với quái và một Chúa hầm ngục canh cầu thang. Thưởng gồm xu, XP, 🔷 Tinh thạch, mảnh cổ vật và trang bị.
    - Hầm ngục KHÔNG lưu vào `world.json`: khởi động lại server là mất hầm và cổng; người đang ở trong được lưu ở ô cổng.
  - Trang bị: 4 ô (Vũ khí, Áo giáp, Găng tay, Giày), 3 bộ (Thợ săn, Tinh thạch, Cổ vương), có thưởng đủ bộ.
    - Công +atk % sát thương vào quái; Thủ: sát thương nhận × 100 / (100 + thủ).
    - Nâng cấp +1 tới +5 như công cụ; chế tạo một lần như công cụ.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số (máu, sát thương quái mới, công thủ từng món, công thức, thưởng, 20 phút, 48 ô, đập đất của Chúa hầm ngục), Tinh thạch là tài nguyên mới chỉ có trong hầm, người trong hầm không được tính là canh nhà, quái nhận ra người qua tường trong tối đa 10 ô, Chúa hầm ngục chỉ đuổi trong 20 bước đi quanh chỗ của nó, túi đầy thì mất phần thưởng không vừa.
- Công cụ miễn phí, chặt cần dụng cụ, ưu tiên đánh quái, boss mạnh có kỹ năng, người chơi chậm lại, người dùng yêu cầu ngày 2026-12-17 (chi tiết ở `docs/GAME_RULES.md` §4, §5, §7, §8, §14, §17). Nguyên văn:
  > "khi vào game phát miễn phí 1 cuốc 1 rìu để chặt / tay không không thể chặt đập đá cần có dụng cụ / khi dùng vũ khí ưu tiên đánh quái. khi quái gần ưu tiên đánh quái / tăng dam quái boss hiện tại máu quái boss quá ít. boss cần có skill / tốc độ di chuyển người chơi nhanh quá đi đánh boss hit and run và boss không làm được gì cân bằng"
  - Phát một lần Rìu đá + Cuốc đá (`STARTER_TOOLS`, `server/src/starter.ts`, cờ `kit` trong save người chơi); nhân vật cũ nhận ở lần vào sau. Cây và đá cần đúng dụng cụ (`NodeDef.tool`, `gatherPower` trả 0); bụi hái bằng gì cũng được.
  - Client: có quái đánh được trong tầm thì chuột trái và Space luôn đánh quái trước (`monsterInReach` trong `client/src/game/Game.ts`).
  - Boss: số liệu và kỹ năng ở `shared/bossSkills.ts`, chạy ở `server/src/bossSkills.ts` (gọi từ `boss.ts` và `nests.ts`). Chúa ổ 250 → 1000 máu, Hộ vệ cổ đại 1500 → 5000 máu, đánh đau và nhanh hơn; kỹ năng: đập đất, lao tới, ném đá (chỉ Hộ vệ), gọi quân, cuồng nộ; với xa hơn; bị kéo quá xa thì vừa về vừa hồi 10% máu/giây.
  - `PLAYER_SPEED` 4,5 → 3,5; sau mỗi đòn chậm còn 50% trong 0,45 giây (chỉ client dự đoán, server giữ kiểm tra tốc độ cũ); sói 3,8 → 3,2 để vẫn chạy thoát được.
  - Nhiệm vụ 2 "Rìu đá" (chế tạo) đổi thành "Đập đá" (có 10 đá), vì rìu được phát sẵn.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số ở trên, chọn kỹ năng nào cho boss nào, cách chọn mục tiêu (cận chiến: con gần mình nhất; cung: con gần con trỏ nhất), làm chậm sau đòn, hồi máu khi boss bị kéo xa, phần thưởng boss giữ nguyên. Chúa hầm ngục (phần hầm ngục) không đổi.

- Xác sống săn đêm, quái phá nhà theo số ngày, quái đêm mạnh hơn, người dùng yêu cầu ngày 2026-12-17 (chi tiết ở `docs/GAME_RULES.md` §8, §9, §11, §13). Nguyên văn:
  > "ban dem nếu ở ngoài nhà thì sẽ bị xác sống di đến như ra khỏi vòng an toàn bị quái di xác sông xuát hiện và dí tới nhà đên nhà sẽ đánh 10l nahf như bth mỗi đêm quái xác sông cần mạnh lên" / "tăng xác sống chạy đến nhà số ngày 1 1 quái 2 thì 2 quái 3 thì 3 quái đến vào ban đêm"
  - Ban đêm ngoài mọi hàng rào: xác sống săn (`NIGHT_STALK_*`, `nightStalkers`, `Monster.stalker`, `recruitStalkers`); người chạy về rào thì chúng thành quái phá nhà của nhà đó (đánh 10 đòn rồi đi). Ban đêm quái săn ngày 1–2 cũng vậy (thay cho "vào vòng đỏ là thoát", ban ngày vẫn thoát).
  - Quái phá nhà đêm N = N xác sống (tối đa 10), rải đều 5%–55% của đêm (`nightWaveTime`). Trăng máu mỗi đợt max(2, ⌈ngày/3⌉) xác sống.
  - Quái đêm: máu × (1 + 0,25·d), sát thương × (1,4 + 0,25·d) (trước 0,15 / 0,2).
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số (ngân sách săn 2 + ⌊ngày/3⌋ tối đa 5, mỗi 4 giây, 10–14 ô, hồi lượt 20 giây, tối đa 10 quái phá nhà, hệ số mạnh lên, số quái trăng máu), quái săn đánh nhà mà người chơi chạy vào (có thể là nhà bạn), quái vãng lai trong 20 ô cũng tham gia săn.
- Buff hầm ngục, người dùng yêu cầu ngày 2026-12-17 (chi tiết ở `docs/GAME_RULES.md` §23). Nguyên văn:
  > "buff x3 suc mạnh quái hầm ngục quái chạy chậm quá và đáh ngươi chơi không mất máu bos thì yếu càn tói uu thêm"
  - Mọi quái trong hầm ×3 máu và sát thương (`DUNGEON_POWER` trong `dungeonScale`), chạy ×1,4 tối đa 4,5 ô/giây (`dungeonSpeed`).
  - "Đánh không mất máu" không phải lỗi code: `damagePlayer` vẫn trừ máu; chỉ là đòn quá nhẹ so với máu theo cấp và giáp trang bị. ×3 giải quyết.
  - Chúa hầm ngục (`DUNGEON_BOSS`, chạy trong `bossAi` của `server/src/dungeons.ts`): thêm ×1,5 máu, đi 3,2, với xa +0,5; đập đất mỗi 5 giây (bán kính 2,6, ×1,6); lao tới; gọi 3 Bộ xương ở 60% và 30% máu; cuồng nộ dưới 30%.
  - Lệnh admin thử nghiệm mới `setLevel` (chưa có nút UI), smoke-dungeon dùng nó để admin lên cấp 15 trước khi vào hầm (cấp 1 chỉ 10 máu, giờ chết sau một đòn dơi).
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: tốc độ ×1,4 và trần 4,5; mọi số liệu kỹ năng boss; ×1,5 máu riêng cho boss.
- Góc nhìn isometric, cân bằng chiến đấu, kỹ năng chủ động, người dùng yêu cầu tối ngày 2026-12-17 (dán một bản yêu cầu dài "Major Game Update: Isometric Camera & Combat Balance"; chi tiết ở `docs/GAME_RULES.md` §7, §8, §22, §25):
  - Client vẽ isometric (Canvas 2D, `client/src/game/iso.ts`, `render.ts`, `characters.ts`, `blocks.ts`); server và protocol vẫn tọa độ ô. Con lăn zoom 8–18 ô (mặc định 12), thay quyết định cũ "9 × 9 ô, không zoom".
  - Một công thức sát thương duy nhất `shared/combat.ts` (chí mạng, trần 60% máu mỗi đòn quái, quái gồng 0,3 giây, quái đẩy nhau), vũ khí khác nhau (giáo với xa + đẩy lùi, kiếm hộ vệ mạnh tốn 2 thể lực, cung 6 có mũi tên bay), đường cong sức mạnh quái có trần thay công thức tuyến tính.
  - 9 kỹ năng chủ động (`shared/skills.ts`), phím Q / Z / X, bảng J. Người dùng gợi ý Q / E / R nhưng dặn không đụng phím tương tác và sửa nhà, nên tôi (Claude) chọn Q / Z / X.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số kỹ năng, vũ khí, chí mạng, trần, gồng đòn, đường cong; điểm kỹ năng 1 + ⌊cấp/2⌋; các lựa chọn nhỏ ghi ở GAME_RULES §25.
  - Người dùng yêu cầu push thẳng lên git khi xong.
- Đại tu RPG đợt 1, người dùng yêu cầu ngày 2026-12-18 (dán bản "Major RPG Overhaul" dài kèm 2 ảnh mẫu pixel art; chi tiết ở `docs/GAME_RULES.md` §25–§30):
  - Bản yêu cầu gồm rất nhiều phần (lớp nhân vật, chỉ số, độ hiếm, quái, boss, thuyền và đảo, NPC có tình cảm, xây dựng, món ăn có buff, đồ họa môi trường). Người dùng chọn làm **đợt 1: nhân vật + chiến đấu**. Thuyền, đảo, NPC, món ăn, môi trường để đợt sau.
  - **Giữ v3, không xây dựng** (người dùng chọn): không có lại tường, cổng, bẫy; lỗi "mất tài nguyên khi xây" không còn vì không còn xây.
  - **Đổi lớp:** trong rào nhà mình, không đánh nhau 10 giây, tốn 50 × cấp xu (người dùng chọn). Lần chọn đầu miễn phí. (Thay bằng Cuộn lớp ngày 2026-12-18, xem dưới.)
  - Đã làm:
    - 4 lớp (Chiến binh, Xạ thủ, Hộ vệ, Druid) với ngoại hình (nam/nữ, da, tóc), 5 chỉ số (STR/AGI/VIT/INT/END, 2 điểm mỗi cấp);
    - một chỗ tính sức mạnh `shared/power.ts`; 23 kỹ năng theo lớp, thanh 4 ô Q/Z/X/V; hiệu ứng trạng thái có giảm dần khống chế;
    - độ hiếm 6 bậc + dòng phụ + Đá rèn; quái theo kiểu (xương bắn cung, pháp sư, phục kích, đập đất), 5 quái mới, tinh anh / vô địch, quái theo vùng, boss 3 giai đoạn, máu boss theo số người;
    - nhân vật và quái vẽ lại kiểu pixel art (`client/src/game/art/`); màn chọn lớp, bảng Nhân vật (O).
  - Nhân vật cũ giữ cấp, đồ, nhà; chọn lớp ở lần vào sau.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số (chỉ số lớp, hệ số chỉ số, nội tại, kỹ năng, hiệu ứng, độ hiếm, tinh anh, quái mới, giai đoạn boss), phím O và V, người chơi không bị choáng/trói (thành chậm), Gậy gỗ cho druid.

- Cuộn lớp thay màn chọn lớp, người dùng yêu cầu ngày 2026-12-18 ("lúc đầu không có lớp, lớp lấy được như một cuộn giấy để đổi lớp"; chi tiết ở `docs/GAME_RULES.md` §26):
  - Người dùng chọn: lần đầu vào chỉ chọn ngoại hình; chưa có lớp ("Người sống sót") vẫn đánh và thu thập bình thường (chỉ số 5 đều, chỉ kỹ năng chung, không nội tại); cuộn lấy từ nhiệm vụ "Chọn con đường" ngay sau "Đêm đầu tiên", chọn 1 trong 4 lớp.
  - 4 vật phẩm `scroll_*` (`ItemDef.classScroll`, `CLASS_SCROLLS`); dùng cuộn (C2S `use`) = đổi lớp, cuộn mất. C2S `pathScroll` nhận cuộn của nhiệm vụ; `SelfState.lookSet`, `pathReady`. Bỏ C2S `classPick`, `classChange` và phí đổi lớp bằng xu.
  - Save cũ: không có `storyV: 2` mà đã qua "Đêm đầu tiên" thì chỉ số nhiệm vụ +1 (bỏ qua nhiệm vụ mới), nhận cuộn bất cứ lúc nào ở bảng O.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: dùng cuộn ở đâu cũng được nhưng cần 10 giây không đánh nhau; cuộn bán được ở Chợ, giao dịch được, cửa hàng không bán; nhiệm vụ thưởng 20 XP; "Để sau" đóng bảng chọn.
- Sinh tồn đủ bộ (đợt 1 của "Major Survival Expansion"), người dùng yêu cầu ngày 2026-12-18 (dán bản 12 phần; luật ở đầu `shared/survival.ts`, `docs/GAME_RULES.md` §31–§36):
  - Người dùng chọn: đợt 1 làm "Sinh tồn đủ bộ" (nước, khát, lọc nước, đồ ăn, nấu, trồng trọt, thời tiết, nhiệt độ, mệt mỏi và ngủ, bệnh và thuốc, bản thiết kế, tài nguyên mới); công trình sinh tồn chỉ đặt **trong rào nhà mình** (không có lại tường, bẫy); bản đồ lớn, thành phố, trại, NPC, thuyền để đợt sau (lúc đó dùng Reset thế giới, giữ tài khoản).
  - Ai cũng biết sẵn bản thiết kế Bộ lọc nước cơ bản (`STARTER_BLUEPRINTS`). Bản thiết kế khác: nhiệm vụ, rương báu, ổ quái, hầm ngục, cửa hàng.
  - Cây, đá, bụi mọc lại (giữ mật độ theo `NodeDef.regrowSec`), thay quyết định cũ "không mọc lại", vì bản yêu cầu muốn nguồn tài nguyên tái tạo.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số trong `shared/survival.ts` và `data.ts` (tốc độ khát, mệt, nhiệt độ, thời tiết, thời gian chế biến, giá bản thiết kế), nước biển không uống được, đồ ôi kiểu ngẫu nhiên theo phút, khe áo khoác (cloak) thứ 5 cho quần áo.
- Bỏ đồ, đồ ăn lâu hỏng hơn, tủ lạnh, người dùng yêu cầu ngày 2026-12-18 ("add can remove item to inventory and rework rotten food time, rotten too fast. add refridge"): C2S `discard`, nút 🗑 Bỏ trong túi đồ (bấm hai lần); `SPOIL_TIME_MULT` 3 trong `shared/survival.ts`; công trình `fridge` (`BuildingDef.keepsFresh`). Do tôi (Claude) tự chọn, người dùng chưa duyệt: ×3, tủ 16 ô chỉ chứa đồ ăn / nước, không cần bản thiết kế, giá 12 sắt vụn 6 quặng sắt 4 quặng đồng 6 đá, rương tự xây giờ cũng hỏng đồ như túi (trước không hỏng, trái với luật ghi).
- Changelog, người dùng yêu cầu ngày 2026-12-18 ("please add change logs each update"; chọn "File + bảng trong game"): **mỗi lần cập nhật thêm một mục ở đầu `CHANGELOG.md`** (định dạng ghi trong file). Bảng "📰 Có gì mới" trong game đọc file đó và tự mở một lần sau mỗi bản mới.
- Icon hiện thành ô vuông, người dùng báo ngày 2026-12-18 ("some item do not show icon, it show as a box"): Windows 10 chỉ vẽ được emoji tới Emoji 12.0. Đã thay mọi emoji 13+ (🪵 🪨 🪙 🫐 🫙 🪶 🪄 🪪 🪣 🪤 🫘 🫀 🛖 🪜, 😮‍💨) bằng emoji cũ hơn; `npm run check-emoji -w server` báo nếu có ai thêm lại. Emoji thay thế do tôi (Claude) chọn.
- Chơi trên điện thoại / iPad bằng web, người dùng yêu cầu ngày 2026-12-18 ("test cho có thể thao tác trên điện thoại ipad ở web"; chi tiết ở `docs/GAME_RULES.md` §22):
  - `client/src/game/touch.ts`: joystick, nút ⚔ E F R Q Z X ☰ 🗺 🎒 💬, chạm màn hình = chuột trái, hai ngón = zoom, giữ lâu = chuột phải trong bảng. Chỉ bật khi `pointer: coarse` (hoặc `localStorage.wso_touch`).
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: thiết bị cảm ứng bỏ khung vuông, dùng cả màn hình; ẩn minimap và menu phải; vị trí và cỡ nút.
  - Kiểm tra: Chrome headless giả lập cảm ứng (390×844, 844×390, iPad 1024×768 và 768×1024) 20/20, máy tính bàn 5/5; chưa thử trên máy thật.
- Bậc F → SSS (đợt A của "Class, Talent & Skill Progression — F to SSS"), người dùng yêu cầu ngày 2026-12-18 (dán bản yêu cầu dài; chi tiết ở `docs/GAME_RULES.md` §37):
  - Người dùng đồng ý ("yeah") 3 thay đổi: kỹ năng học bằng Cuộn kỹ năng thay điểm kỹ năng; thiên phú là bộ sưu tập theo bậc thay điểm mỗi cấp; mở khóa nhiều lớp và đổi qua lại.
  - Chia 2 đợt: **đợt A** (bậc, vòng quay thiên phú một lần, cuộn kỹ năng + mảnh + nâng cấp tới cấp 5 + chế cuộn, nhiều lớp, tuyệt kỹ bậc A cho 4 lớp cũ, bảng O/J/T, lệnh admin), **đợt B** sau (10 lớp mới có lớp ẩn và manh mối, khoảng 40 thiên phú trong 8 nhóm).
  - Hợp đồng: `shared/tiers.ts`, `shared/scrolls.ts`; đổi `skills.ts`, `progression.ts`, `classes.ts`, `protocol.ts`, `data.ts`.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số (tỉ lệ vòng quay theo đề xuất F 40% … SSS 0,1%, tinh hoa 3 mỗi cấp, giá học / nâng thiên phú, trần tinh hoa bậc A, mảnh khi trùng, giá nâng kỹ năng, giá chế cuộn, bảng rơi cuộn, tinh hoa từ boss, số liệu tuyệt kỹ, +12% / −8% mỗi cấp 4–5); tinh hoa là con số theo nhân vật (không phải vật phẩm), mảnh là vật phẩm; cuộn lớp đã mở bị từ chối (giữ cuộn); điểm chỉ số và thanh kỹ năng nhớ riêng từng lớp; đổi lớp ở đâu cũng được; một tuyệt kỹ trên thanh; lần đầu mở lớp học miễn phí kỹ năng đầu; nhân vật mới biết sẵn Lấy hơi; cách đổi save cũ (bậc theo tổng cấp thiên phú kể cả +5 bẩm sinh, điểm chưa dùng × 3 tinh hoa).
- Đợt B của "Class, Talent & Skill Progression — F to SSS", người dùng chọn "Bắt đầu Đợt B" ngày 2026-12-18 (chi tiết ở `docs/GAME_RULES.md` §38):
  - 10 lớp mới theo danh sách đã đề xuất ở đợt A: Thợ săn, Thợ khai thác (E), Kỹ sư, Thầy lang (D), Sát thủ, Pháp sư nguyên tố (C), lớp ẩn Triệu hồi sư (B), Kiếm thánh rừng (A), Kẻ gác đêm (S), Người lữ hành vĩnh cửu (SSS). Mỗi lớp 4 kỹ năng + 1 tuyệt kỹ (50 kỹ năng mới).
  - 29 thiên phú mới, 9 nhóm (thêm Chiến lợi phẩm, Chế tạo, Thám hiểm, Trồng trọt, Buôn bán); tổng 42.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số (chỉ số, nội tại, kỹ năng, thiên phú, tỉ lệ rơi cuộn lớp, giá cuộn lớp ở cửa hàng 800 xu); điều kiện và câu gợi ý của 4 lớp ẩn; lớp ẩn tự mở khóa (không có cuộn rơi, cuộn chỉ admin tặng, gắn nhân vật) kèm 4 kỹ năng thường; kỹ năng lớp ẩn chỉ rơi / chế cho người đã mở lớp đó; thêm bậc S, SSS vào bảng rơi cuộn của Chúa hầm ngục, Hộ vệ cổ đại; chỉ số gốc lớp ẩn cao hơn.
- Bản đồ lớn + ổ quái vĩnh viễn ("World Map Expansion & Monster Lair Rework") và quay lại tự xây, người dùng yêu cầu ngày 2026-12-18 (luật ở đầu `shared/atlas.ts` và `shared/build.ts`):
  - Người dùng chọn: làm hết một lần (bản đồ, ổ quái, rương, bản đồ M, NPC, nhiệm vụ phụ, câu chuyện, cầu, thuyền, chìa khóa); reset sạch như nút Reset (chỉ giữ tài khoản, biệt danh); sương mù bản đồ riêng từng người cộng chung thị trấn.
  - Ổ quái thành địa điểm vĩnh viễn có bên trong, dọn xong không bao giờ mọc lại (thay quyết định cũ "ổ hồi lại hôm sau +50%"), mỗi người góp sức nhận rương thưởng riêng, cổng hầm ngục mở vĩnh viễn. Rương ngẫu nhiên tối đa bậc D.
  - Giữa lúc làm, người dùng yêu cầu thêm: "remove the house upgrade and fences, we should back to build freely, remove [outside the fences] decrease dmg and take more dmg, remove all the text warning or make the warning UX/UI". Người dùng chọn: giữ Lõi nhà (hồi sinh, kho, ngủ) không rào, không cấp; tự xây ở đâu cũng được; quái đêm phá tường, cửa tự xây; có đất riêng quanh Lõi nhà; cảnh báo chữ đổi thành biểu tượng HUD.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số trong `atlas.ts`, `build.ts` (384 × 384, 28 ổ, nguy hiểm 1–5, thưởng ổ, đất riêng 9 ô, vùng an toàn ngày 1–2 10 ô, 15 đòn phá công trình, giá sửa…), quặng sắt / đồng, thuyền, thẻ từ phòng thí nghiệm, nhiệm vụ cốt truyện mới (Thám hiểm, Dọn ổ quái, Dựng tường, Cửa gỗ, Bàn chế tạo, Tường đá, Tháp canh thay các nhiệm vụ nâng nhà).

- Sửa 13 điểm lạ, người dùng yêu cầu ngày 2026-12-18 (dán bản đánh giá 13 mục của tôi; luật ở `docs/GAME_RULES.md`, viết lại thành một bản luật duy nhất). Người dùng chọn: làm hết 13 mục; **chết là mất hết, làm lại từ cấp 1** (giữ tài khoản); gộp Mảnh cổ vật + Tinh thạch thành **💎 Di vật**. Nội dung:
  - Đồng hồ thế giới chỉ chạy khi có người trong thế giới (`clockPaused`). Quái phá nhà vẫn đánh khi chủ thoát, nhưng khi không ai canh thì công trình không tụt dưới 25% máu, không bị phá; báo cáo đêm khi vào lại (`shared/lifecycle.ts`, `server/src/lifecycle.ts`).
  - Chết vĩnh viễn (config `permadeath`, mặc định bật; env `PERMADEATH=0` tắt, smoke tắt sẵn): mất nhân vật, công trình, Lõi nhà, thị trấn, đơn chợ, quyền nhận thưởng ổ; màn hình chết, "Bắt đầu lại".
  - Đăng ký: chế độ mở / mã mời / chờ duyệt / đóng trong ⚙ Admin.
  - Đói, khát luôn 100; máu 40 + 10 × cấp, thể lực 40 + 5 × cấp; đồ ăn, nước, thuốc hồi theo %. Hạn dùng theo chồng (`Slot.fresh`, gộp lấy hạn ngắn hơn); Hũ sành, Thùng đá, Tủ lạnh cần điện (tủ lạnh giờ cần bản thiết kế bậc 3, thay quyết định cũ "không cần"); điện: máy phát, pin mặt trời, ắc quy (`shared/electric.ts`).
  - Không còn cửa hàng chung: phím B chỉ dùng cạnh thương nhân NPC, kho theo vùng có hạn, tự bổ sung, giá theo lượng hàng (`shared/traders.ts`).
  - Sự kiện thế giới lặp lại (ổ dịch, tinh anh lang thang, boss du hành, làng bị nhiễm; `server/src/events.ts`, không lưu khi khởi động lại). Luật cấm xây trên đường, cầu, chỗ lội, đèo, cạnh NPC / cửa ổ / ghi chép / rương, không chặn kín đường (`shared/buildRules.ts`). Chạy nhanh Shift, quái thường trong hầm chậm hơn người đi bộ, bỏ đuổi sau 10 giây, tinh anh có cú lao báo trước.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số của đợt này.

- Thức tỉnh lớp + bậc lớp F → SSS, người dùng yêu cầu ngày 2026-12-18 (bản "Survivor Awakening + F–SSS Class Ranking"; luật ở đầu `shared/awakening.ts`, `docs/GAME_RULES.md` §24):
  - Người dùng chọn: thêm bậc **SS** (9 bậc); dời vòng quay sang lúc thức tỉnh ở cấp 5; **một dòng lớp duy nhất** mỗi nhân vật (thay quyết định cũ "mở nhiều lớp, đổi qua lại"; bỏ cuộn lớp tự chọn và lớp ẩn).
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: tỉ lệ vòng quay mới, tác dụng từng bậc, nét riêng S / SS / SSS, điều kiện tiến hóa, thông thạo, 15 kỹ năng của 3 lớp mới.
- Trang bị, nghề rèn, cấp 100, NPC, người dùng yêu cầu ngày 2026-12-21 (bản "Equipment, Blacksmithing, Level 100 and NPC AI Rework", 20 mục; luật ở đầu `shared/equipment.ts`, `smithing.ts`, `worldLevel.ts`, `milestones.ts`, `npcAi.ts`; `docs/GAME_RULES.md` §3, §7, §29, §32):
  - Người dùng quy định: cấp 100 với mốc 5 / 20 / 40 / 60 / 80 / 100; 10 bậc đồ với cấp dùng và cấp thợ rèn cho sẵn; cấp thợ rèn tách khỏi cấp nhân vật, không ai phải làm thợ; 12 loại vũ khí; bậc, độ hiếm, chất lượng, nâng cấp tách riêng; không cân bằng bằng một hệ số chung; được phép reset tiến trình nếu xung đột.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số còn lại; tên bậc 8–10 (Anh hùng, Truyền kỳ, Thần khí, để không trùng tên độ hiếm); đồ hỏng không mất; NPC chỉ gục ngã, không chết hẳn; quái quanh nhà vẫn theo ngày, quái nơi xa theo khoảng cách; mốc tiến hóa dời thành 20 / 40 / 80; đồ rơi tối đa cấp mình + 10; NPC rèn tới bậc 4.
- Thời gian được bảo vệ khi tạo nhân vật và quay thiên phú, người dùng yêu cầu ngày 2026-12-21 ("there's should be protected time when create characters and rolling talents"; `shared/protection.ts`, `server/src/protection.ts`, GAME_RULES §3). Do tôi (Claude) tự chọn, người dùng chưa duyệt: bảng chọn lớp thức tỉnh cũng được bảo vệ, các mốc 60 / 60 / 10 / 5 giây, 2 phút một lần, mất khi hành động. Test tạo nhân vật bằng `connect` phải đặt `lookSet = true`, `guard = null` thì mới bị đánh được.
- Vòng quay làm lại, người dùng yêu cầu ngày 2026-12-21 ("the visual chart should be distributed the same as its percent figure and user should be the one to rolls themselves by interact with the spin … visual based instead of random rng"; `shared/wheel.ts`, `server/src/spin.ts`, `client/src/ui/wheel.ts`, GAME_RULES §26): ô rộng đúng bằng tỉ lệ, người chơi nhấn giữ rồi thả, kết quả là ô dưới kim khi dừng, không dùng `Math.random`. Do tôi (Claude) tự chọn, người dùng chưa duyệt: tách thành hai vòng (bậc, rồi thiên phú 42 ô bằng nhau), vẫn một lượt mỗi nhân vật, số liệu vật lý, server đo thời gian bằng đồng hồ của nó để không gian lận được, "Để sau" giữ lượt quay, bậc F trong lúc chưa quay.
- Đại tu hệ thống, người dùng yêu cầu ngày 2026-12-21 (bản "Major Game System Rework", 19 mục, 9 giai đoạn; kế hoạch, thứ đã bỏ và tiến độ ở `docs/REWORK_PLAN.md`):
  - Người dùng chọn: reset sạch nhưng giữ tài khoản; đủ khoảng 125 lớp với kỹ năng cộng dồn; NPC có quan hệ và hẹn hò; commit + push từng giai đoạn lên `ether` (không cần hỏi lại), không đưa lên server thật khi chưa hỏi.
  - Giai đoạn 2, chế tạo ở công trình (`shared/stations.ts`, `shared/crafting.ts`). Do tôi (Claude) tự chọn, người dùng chưa duyệt: một Lò rèn có cấp thay 5 lò; cấp công trình = bậc đồ làm được; mọi giá nâng cấp; phím C chỉ còn xây dựng; nâng cấp, sửa, rèn lại đồ ở công trình làm ra nó; đồ bậc 1 làm được ở Bàn chế tạo; giữ cấp thợ rèn; 12 món thuốc và món ăn mới; hồi 20 giây chung cho các bình thuốc.
  - Giai đoạn 3, lớp nhân vật (`shared/class/`): mỗi nhánh cấp 15 có cơ chế riêng, từ cấp 30 giữ và thêm 1–2 kỹ năng; chi tiết các lựa chọn chưa duyệt ở mục Trạng thái.
  - Giai đoạn 4, trang bị (`shared/equipment.ts`, `smithing.ts`, `rarity.ts`): Mũ, Túi đeo, Song đao, chữ cái độ hiếm. Do tôi (Claude) tự chọn, người dùng chưa duyệt: phù phép hiểu là rèn lại dòng phụ ở Bàn phù phép đã có; túi đeo thêm 4 + ⌊(bậc − 1) × 4/3⌋ ô (tối đa 40 ô), không chỉ số, không độ hiếm, không cấp dùng, không nâng cấp, giá ở `BAG_COST`, rơi ×0,35 so với đồ mặc khác; mũ thủ 5 máu 3; đủ bộ thành 4 món (mũ, áo, găng, giày); Song đao 8 sát thương, 0,5 giây, nhát thứ hai ×0,6 sau 0,12 giây không gây hiệu ứng, không tốn thể lực, không mòn; chữ độ hiếm Thường F, Tốt D, Hiếm B, Sử thi A, Huyền thoại S, Thần thoại SSS; mũ bậc 2 bán ở thương nhân thị trấn; mũ đội thì che tóc.
  - Giai đoạn 5, thế giới 10 vùng (`shared/zones.ts`, `server/src/mapgenZones.ts`, `waystones.ts`, `hazards.ts`, `zoneBosses.ts`). Do tôi (Claude) tự chọn, người dùng chưa duyệt: một bản đồ liền 768 × 768 thay vì nhiều bản đồ riêng (code cũ giả định một thế giới ngoài trời ở khoảng 300 chỗ, và file lưu sẽ phình khoảng 10 MB), bản đồ cũ thành vùng khởi đầu ở giữa; vị trí 8 vùng quanh và đảo ở 4 góc; cổng theo cấp thấp nhất của vùng; mọi con số nguy hiểm, thuốc chống, giá dịch chuyển, chúa vùng, nhiệm vụ tiền đồn, nguyên liệu vùng trong đồ bậc 3–10; tên vùng, chúa vùng và vật phẩm tiếng Việt; vùng khởi đầu tối đa cấp 12; nhiệm vụ cốt truyện "Vượt cổng".
  - Giai đoạn 6, quái theo vùng (`shared/bestiary.ts`, `bestiaryMonsters.ts`, `server/src/monsterAiTraits.ts`, `trialWraith.ts`, `client/src/game/art/beasts.ts`, `ui/bestiary.ts`). Do tôi (Claude) tự chọn, người dùng chưa duyệt: 8 nguyên tố và cách gán cho mọi đòn; 5 hành vi mới (trung lập, chữa, tách đôi, đào đất, húc) và các nét riêng (bầy, tự hồi bị lửa chặn, khiên trước, trộm xu, hút máu, nổ khi chết, mạnh ban đêm); mọi con số 54 loại quái; quái vùng Bờ Biển tự đặt (cua rạn, thủy thủ chết đuối, nàng tiên cá, rắn biển, thủy quái); chúa vùng thành loại quái riêng và đổi tên 3 chúa vùng cho khớp hình (Rồng Băng Cổ, Thần Giữ Sa Mạc, Khổng Lồ Dung Nham); Rồng Pha Lê là boss thế giới; Yêu tinh kho báu; bóng ma thử thách cho tiến hóa; 5 nguyên liệu quái mới; Sổ quái phím Y lưu trong trình duyệt; lệnh admin `spawn`.
- Làm lại HUD, người dùng yêu cầu ngày 2026-12-22 (dán bản "Complete HUD and UI/UX Optimization", 17 mục; code ở `client/src/ui/hud/`, luật ở `docs/GAME_RULES.md` §30): năm vùng HUD, thanh sinh tồn gọn, ☰ Menu có ghim thay lưới nút bên phải, ô nhiệm vụ thu gọn, thanh kỹ năng + công cụ một hàng, bản đồ nhỏ góc dưới phải, dòng [E], bộ quản lý thông báo, chế độ HUD tự đổi, cài đặt HUD lưu theo tài khoản trong trình duyệt. Không bỏ chức năng, không đổi luật chơi. Do tôi (Claude) tự chọn, người dùng chưa duyệt: phím Y cho Sổ quái; ẩn bản đồ nhỏ trên cảm ứng; thanh dưới xếp hai tầng khi ≤ 900 px; ngưỡng 30% / 12%; cảnh báo sinh tồn ở lại tới khi hết; báo sắp tối 60 giây; HUD đánh nhau 5 giây; ghim mặc định Túi đồ, Nhân vật, Kỹ năng (tối đa 6); độ trong 0,78; cỡ 0,8–1,3; số dòng chat trên điện thoại; dòng [E] tối đa 2 dòng; bỏ nút 🧙 trên cảm ứng.
  - Giai đoạn 7, NPC (`shared/npcSocial.ts`, `server/src/social.ts`, `server/src/lines/`, `npcNames.ts`, `personalQuests.ts`, `client/src/ui/npc.ts`, `social.ts`, `portrait.ts`). Chân dung vẽ bằng code bị người dùng chê xấu ngày 2026-12-22: **người dùng sẽ tự cung cấp ảnh**, yêu cầu ở `docs/PORTRAITS.md`, ảnh đặt ở `client/src/portraits/`; chưa có ảnh thì tạm dùng hình vẽ. Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số quan hệ, quà, buổi hẹn, giá mượn xưởng, luyện tập, thuyền; 8 tính cách; mỗi người chơi một người yêu, nhiều người chơi thân cùng một NPC được; quan hệ mất khi chết; NPC già chỉ là trưởng làng; phím U.

- Môi trường và nhà có bên trong, người dùng yêu cầu ngày 2026-12-23 (bản "World Environment and Interior Building System Rework", 9 mục; luật ở đầu `shared/interiors.ts`):
  - Người dùng chọn: hình vẽ bằng code trước, chừa chỗ để thay bằng ảnh (`docs/ART.md`); quái phá nhà làm tụt máu nhà, tụt tới một mức thì vào được trong nếu có người ở trong, không có ai thì bỏ đi, công trình khác ở ngoài phá được; reset sạch thêm một lần, giữ tài khoản; từ file thế giới bản 7 trở đi phải chuyển dữ liệu, không reset nữa.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số trong `shared/interiors.ts` (8 cấp nhà, máu, giá, mức vào nhà 40%, 45 giây), đồ trong nhà không bị phá, vỏ nhà giữ nguyên cỡ khi nâng cấp, cửa chỉ ở mặt nam hoặc đông, thoát game thì ra trước cửa, quyền khách 3 mức, chuồng gà, 14 món nội thất.
- Thế giới nhiều chủng tộc, nhiều tầng, người dùng yêu cầu ngày 2026-12-23 (hai bản "Fantasy World Expansion and Multiracial Civilization Rework" và "Atlantis, Lamia and Divine Civilization Expansion"; luật ở đầu `shared/layers.ts`, `races.ts`, `factions.ts`, `underwater.ts`, `gods.ts`):
  - Người dùng chọn: biến 10 vùng hiện có thành vương quốc, thêm các tầng, giữ lộ trình cấp 1–100 và boss đã làm; người chơi chọn chủng tộc lúc tạo nhân vật, khác nhau nhẹ; bản đồ mới nhưng giữ nhân vật (cấp, lớp, kỹ năng, túi đồ, nhà và nội thất) cho thế giới từ bản 7; người dùng tự cung cấp ảnh chân dung, Claude viết mô tả và prompt kèm biểu cảm, chưa có ảnh thì dùng hình vẽ tạm; chạy nhiều agent hơn.
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: một lưới 768 × 2048 với các tầng nằm dưới mặt đất trong cùng lưới; 12 vùng tầng mới và cấp của chúng; Lãnh Địa Huyết Sắc (ma cà rồng) đặt ở Cao Nguyên Băng Giá, Lamia ở Sa Mạc; 12 phe và quan hệ đồng minh / đối địch; Succubus và Incubus thuộc quỷ tộc, người cá thuộc Atlantis; Thiên tộc và người chết không hẹn hò; danh tiếng mất khi chết; 8 vị thần, 3 thần sa ngã, mọi con số.

- Chơi nhóm (giai đoạn 8 của "Major Game System Rework"; `shared/party.ts`, GAME_RULES §10a). Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số (5 người, 40 ô, chia XP 70 / 58 / 51 / 46%, 3 nhiệm vụ nhóm mỗi ngày, 30% phần góp, 20 khách, XP góp); trưởng nhóm mất mạng là chuyển quyền ngay; cuộn và thiên phú khi hạ quái thuộc người hạ; "Chỉ mình tôi" mạnh hơn quyền nhà; người được dùng thì nâng cấp công trình được; tổ đội không lưu. Cân bằng quái vùng 10–100, chúa vùng và 5 lớp lệch: mốc quái thường 4–14 giây, tinh anh 12–40 giây khi không dùng kỹ năng.

- Chiến đấu hành động, tách khỏi thu thập, người dùng yêu cầu ngày 2026-12-23 (bản "Combat System Rework — Separate Action Combat from Gathering", nguyên văn `docs/COMBAT_SPEC.md`; luật ở đầu `shared/action.ts`, GAME_RULES §6): đánh theo hướng, Cách = lộn né, chuột phải = đỡ / ngắm, Q kỹ năng vũ khí, E và 1–4 kỹ năng, F tương tác và thu thập, mọi phím đổi được. Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số; kiểu phím "Kiểu cũ"; thanh công cụ 5–0; thu thập tự lấy dụng cụ trong túi; X đổi vũ khí; cận chiến không bị tường chặn; đạn bay qua công trình người chơi; con thứ hai trong nhát chém ×0,6; 13 kỹ năng vũ khí; nét riêng 5 lớp; ô kỹ năng thứ 5.

- Hành động của NPC, người dùng yêu cầu ngày 2026-12-23 ("why the NPC sleep on the ground, we should rework NPC action"; luật ở đầu `shared/npcAi.ts`, GAME_RULES §32): NPC nằm trên giường, ngồi trên ghế, làm việc theo món đồ trước mặt. Do tôi (Claude) tự chọn, người dùng chưa duyệt: thiếu giường thì mượn giường trống trong khu hoặc trải đệm; ngồi mép giường 19:30–21:00; ai buổi tối ở quảng trường thì trưa ăn ở quán và ngược lại; người chơi ngủ cũng được vẽ trên giường (chỉ là hình vẽ).

- Tin hệ thống trong chat chiếm chỗ, người dùng yêu cầu ngày 2026-12-23 ("only appear somewhere or hidden and can turn on because it took too much space"): `hudPrefs.news` (`compact` / `off` / `full`), nút 📢 trong `client/src/ui/chat.ts`. Do tôi (Claude) tự chọn, người dùng chưa duyệt: mặc định Thu gọn, 5 giây, tin thị trấn và tổ đội vẫn ở khung chat.

- Chỉ đường mất xu mà không thấy gì, người dùng báo ngày 2026-12-23: người chỉ đường đứng trong nhà, mà server chỉ báo cho người ở ngoài trời. Đã sửa; thêm mũi tên 📍 và nút "Dẫn đường tới đây" trên bản đồ M (`client/src/game/guide.ts`, lưu trong trình duyệt). Do tôi (Claude) tự chọn, người dùng chưa duyệt: mỗi lúc một nơi, tự tắt khi tới.

- Ngoại hình nhân vật, thời trang, NPC đa dạng, hiệu ứng phép, người dùng yêu cầu ngày 2026-12-25 (bản "Character Visual Rework, Modular Fashion System, NPC Diversity and Mage Skill VFX", nguyên văn `docs/CHARACTER_SPEC.md`, 7 giai đoạn, làm trên nhánh `ether`). Người dùng quy định: tìm nguyên nhân trong code trước khi sửa; không xóa save; đồ mặc, ngoại hình, đồ thời trang tách riêng; không gọi hình vẽ bằng code là tranh hoàn chỉnh.
  - Giai đoạn 1, hiệu ứng phép (`shared/vfx.ts`, `client/src/game/vfx.ts`). Hai nguyên nhân phép không hiện: client đọc nhầm số quái xuyên qua thành số giây đã bay (từ đợt chiến đấu hành động), và phép nhắm vào một chỗ gây sát thương ngay mà không có đạn. Do tôi (Claude) tự chọn, người dùng chưa duyệt: tốc độ bay, thời gian rơi, quái chạy khỏi vùng trước khi phép tới thì không trúng, ba mức hiệu ứng.

- Diện mạo nhân vật, tủ đồ, hiệu ứng phép, người dùng yêu cầu ngày 2026-12-25 (nguyên văn `docs/CHARACTER_SPEC.md`), rồi chốt cách làm hình: **VRoid Studio → Blender → chụp 8 hướng → sprite trong cảnh isometric hiện có**; hình do code vẽ chỉ là tạm; làm một người thật đẹp trước, rồi Elf, Long nhân, Ma cà rồng; Lamia, Slime cần mô hình riêng. Hướng dẫn: `docs/FIGURES.md`.
  - Người dùng muốn mô hình hở hơn và có trẻ em: Claude từ chối. Mọi nhân vật là người lớn (22+), mặc kín đáo bình thường, không khêu gợi.
  - Xác sống dùng mô hình 3D người dùng đưa ngày 2026-12-25 (`BloodthirstyZombie.glb`, khối tĩnh không xương, chưa rõ giấy phép; file gốc chỉ ở máy người dùng): `tools/figures/monster.ts` tự gắn xương rồi chụp 8 hướng, bật mặc định. Do tôi (Claude) tự chọn, người dùng chưa duyệt: cao 1,22 ô, các tư thế, nhịp bước.
  - Mẫu AvatarSample_A, B, C của VRoid không đưa vào game (điều kiện của pixiv cấm dùng cho màn tạo nhân vật).
  - Do tôi (Claude) tự chọn, người dùng chưa duyệt: tộc Tiên, khoảng 60 món trang trí và cấp mở, nét riêng từng tộc, tỉ lệ đầu ×1,2, 110 điểm ảnh mỗi ô, công tắc bản thử mặc định tắt.

## Trạng thái

- Phase 1 xong và đã chạy thật: thu thập, chế tạo, xây dựng, ngày/đêm, đói/thể lực, chat, admin.
- Phase 2 xong và đã chạy thật: XP/cấp/thiên phú, chợ có escrow, rương, nhà chính + lãnh địa, thị trấn, Đêm trăng máu, boss Hộ vệ cổ đại, tháp canh.
- Thêm biệt danh, bỏ đăng ký, admin tạo tài khoản: xong và đã chạy thật.
- Phase 3 / protocol v3: xong, đã test và ĐÃ LÊN SERVER THẬT lúc 08:49 ngày 2026-12-17 (thế giới mới, ngày 1, giữ tài khoản). Chi tiết ở mục ngay dưới.
- Chỉnh v3 lần 2, lần 3, cửa hàng / nâng cấp / thể lực, tài nguyên không mọc lại: ĐÃ LÊN SERVER THẬT lúc 10:05 ngày 2026-12-17 (commit `1d3f7f8`).
- RESET THẾ GIỚI lúc 10:12 ngày 2026-12-17, người dùng yêu cầu: bản đồ mới (đổi `seed` trong `data/config.json`), chơi lại từ ngày 1, GIỮ tài khoản. Thế giới cũ (ngày 6) nằm ở `data/backups/manual-reset-world-20261217-101204.json`.

### v3: trạng thái ngày 2026-12-17

**Đã xong và đã kiểm tra:**
- Toàn bộ v3 (nhà, hàng rào, giáp, vùng tài nguyên, ổ quái, rương báu, nhiệm vụ, minimap, chợ phím K) cộng phần chỉnh ngày 2026-12-17 (đêm 3 phút, 1–2 quái phá nhà, đánh 10 đòn rồi bỏ đi, không đánh xuyên rào, Cung gỗ + Mũi tên).
- Quái phá nhà đi tới nhà theo bản đồ khoảng cách BFS (`walkToHouse` trong `server/src/monsters.ts`), vì nhà trong vùng núi đá hay kẹt quái sau đá.
- `npm run typecheck`: sạch.
- `npm run smoke -w server`: PASS hết (gồm `smoke-v3.ts`: đêm 1 chỉ 1 quái, không đánh xuyên rào, cung bắn qua rào, quái bỏ đi sau 10 đòn).
- `npm run test-world -w server` (`server/scripts/test-world.ts`, không cần server): bản đồ, vùng, ổ quái, rương báu (hiện trong 6 ô, mở, mất, xuất hiện lại sau 900 giây). 173/173 trên 5 seed; đã chạy thêm 59 seed, không lỗi.
- E2E Chrome headless với server v3 thật (cổng 3955, data và client build tạm): vào game có nhà, banner, thiên phú bẩm sinh, nhiệm vụ, đồng hồ; M, K, E, C; cung bắn qua rào; quái không đánh được người trong rào; R sửa nhà; ra ngoài đánh được quái; bình minh; không lỗi console. Script nằm ở scratchpad của phiên (máy khác không có): điều khiển Chrome qua CDP, đọc frame WebSocket để biết vị trí. Lưu ý: headless Chrome chỉ nhận phím sau `Page.bringToFront` + một cú click; lần đầu vào game bảng Hướng dẫn (H) tự mở, phải đóng.

**Đã đưa lên server thật (2026-12-17 08:49):**
- Thế giới v2 cũ được server tự sao lưu thành `data/backups/pre-v3-20261217-084944-219.json`. Có thêm bản sao tay `data/backups/manual-pre-v3-world-20261217-084927.json` và `manual-pre-v3-config-...json`.
- `data/config.json`: `nightSeconds` đã đổi 420 → 180.
- `npm run build` rồi `npm start`. Server chạy trong một cửa sổ PowerShell thu nhỏ tên "SERVER THAT cong 3000 - DONG CUA SO NAY = TAT SERVER"; đóng cửa sổ đó là server nhận SIGHUP, lưu rồi tắt (đã xảy ra một lần lúc 08:53, bật lại lúc 08:57). Log ghi thêm vào `data/server-console.log` (ghi đè mỗi lần khởi động).
- Mật khẩu admin server thật đã được người dùng đổi ngày 2026-12-17 (bằng biến `ADMIN_PASSWORD` lúc khởi động); xem `data/admin-password.txt`, không ghi vào repo.
- Lần deploy thứ hai lúc 10:05 (chỉnh lần 2, lần 3, cửa hàng, nâng cấp, thể lực, không mọc lại):
  - sao lưu tay `data/backups/manual-pre-shop-world-20261217-100500.json` và `manual-pre-shop-config-20261217-100500.json`;
  - server nạp thế giới cũ không lỗi (ngày 6, 3 nhà, 10 ổ); thế giới đã được mở lại ngay sau khi khởi động.
- Reset lúc 10:12 (cùng code `1d3f7f8`):
  - lưu, tắt server, chuyển `data/world.json` vào `data/backups/manual-reset-world-20261217-101204.json`, sao lưu config thành `manual-reset-config-…`;
  - đổi `seed` trong `data/config.json` sang số ngẫu nhiên mới; các giá trị khác giữ nguyên (`nightSeconds` 180);
  - `npm run build`, `npm start`: server không thấy `world.json` nên tạo thế giới mới (ngày 1, 19 chỗ đặt nhà, 6 ổ, 32 rương báu); thế giới đã mở.

**Chỉnh v3 lần 2 (màn sương, ổ quái có boss, vùng an toàn, cung 5): xong, đã kiểm tra, đã lên server thật 10:05 ngày 2026-12-17.**
- `npm run typecheck`, `npm run smoke -w server`, `npm run test-world -w server` sạch.
- `npm run test-rules -w server` (mới, `server/scripts/test-rules.ts`, không cần server, dưới 1 giây): 36/36 trên 3 seed.
- E2E Chrome headless với server thật cổng 3957 (data và client build tạm): ổ có Chúa ổ, ổ đã diệt, bản đồ M, huy hiệu màn sương khi ra ngoài rào ban đêm và tắt khi về; không lỗi console.
- Lưu ý khi đưa lên: các ổ trong thế giới đang chạy được cấp đủ quân theo ngày lúc server nạp; không cần xóa thế giới.

**Chỉnh v3 lần 3 (zoom gần, mũi tên quái đánh nhà, hàng rào nhỏ): xong, đã kiểm tra, đã lên server thật 10:05 ngày 2026-12-17.**
- `npm run typecheck`, `npm run smoke -w server`, `npm run test-world -w server` (178/178) sạch; `npm run test-rules -w server` 39/39 (thêm test `raid`).
- E2E Chrome headless cổng 3957: zoom mặc định 1,6, rào cấp 1 bán kính 3, đêm 1 mũi tên "⚔ 13 m" chỉ quái đang tới, dấu ⚔▼ khi nó đánh rào; không lỗi console.

**Cửa hàng, nâng cấp đồ, cộng dồn 9999, thể lực, không mọc lại: xong, đã kiểm tra, đã lên server thật 10:05 ngày 2026-12-17.**
- Kiểm tra trên code đã ghép với lần 2, lần 3: `npm run typecheck` sạch; `npm run smoke -w server` PASS 56 bước (gồm `server/scripts/smoke-shop.ts` 15 bước: mua, bán nửa giá, 9999, nâng cấp, giữ cấp qua kho và lưu, chợ từ chối đồ nâng cấp, thể lực hồi chậm, ăn, Bình nước, uống nước); `npm run test-world -w server` 178/178 (gồm "chặt hết cây không mọc lại"); `npm run test-rules -w server` 39/39.
- E2E Chrome headless (cổng 3956): túi đồ hiện 1500 gỗ một ô, phím B mở cửa hàng, mua 10 gỗ trừ 20 xu, bán lại được 10 xu, mua Bình nước, tab "⚒ Nâng cấp" nâng Rìu đá +1 trong rào, huy hiệu +1 trên ô, bảng H có phím B và luật thể lực; không lỗi console.
- Bước smoke "hidden treasure" từng hỏng ngẫu nhiên vì nhân vật test bị quái giết trên đường; đã sửa cho hồi sinh và đi lại (tối đa 3 lần).

**Máu, đói, thể lực 10 × cấp: xong, đã kiểm tra, đã lên server thật 10:58 ngày 2026-12-17 (commit `9fccaa2`).**
- Server typecheck sạch; `npm run test-rules -w server` 42/42 (thêm test "vitals"); `npm run test-world -w server` 178/178; `npm run smoke -w server` (cổng 3998) PASS 56 bước. Lần chạy smoke đầu có bước "night 2" hỏng một lần rồi qua ở các lần sau: nhân vật test cấp 1 chỉ 10 máu nên hay chết, bước đó có thể chập chờn.
- Khi đưa lên: người chơi cũ giữ cấp, máu đói thể lực bị kẹp xuống mức tối đa mới lúc server nạp; không cần xóa thế giới.

**Chế tạo một lần, danh sách người chơi (P), giao dịch 2 người: xong, đã kiểm tra, đã lên server thật 10:58 ngày 2026-12-17 (commit `9fccaa2`).**
- Kiểm tra trên code đã ghép với phần "10 × cấp": `npm run typecheck` sạch; `npm run test-rules -w server` 51/51 (thêm test `mergeOffer`, `applyTrade`, `addSlot`, `craftOnce`, hết hạn lời mời, hủy khi để lâu); `npm run test-world -w server` 178/178; `npm run smoke -w server` PASS 71 bước (gồm `server/scripts/smoke-trade.ts` 15 bước).
- E2E Chrome headless (cổng 3962) 12/12: bảng C khóa Rìu đá đã có, nút "⚒ Nâng cấp" chuyển thẻ; server từ chối chế tạo cung thứ hai; phím P có 4 dòng (mình, online, admin, offline); mời từ danh sách, từ chối; nhận thẻ lời mời, Đồng ý; bấm ô gỗ rồi gõ 30; bên kia đưa đá + Cung gỗ +1; phím I bị chặn khi đang giao dịch; "Sẵn sàng" cũ (rev cũ) bị bỏ qua; đổi xong cung vẫn +1; Esc hủy; không lỗi console.
- Bước smoke "hidden treasure" trong `smoke-v3.ts` hỏng mỗi lần vì nhân vật cấp 1 chỉ còn 10 máu, chết ở ổ quái: đã sửa để bỏ qua rương cách ổ quái hoặc hang boss dưới 16 ô và đi vòng tránh.
- Khi đưa lên: giao dịch không lưu vào `world.json`, không đổi dữ liệu cũ; không cần xóa thế giới.
- Lần deploy 10:58 (cả phần 10 × cấp): báo trong chat và "Lưu ngay" bằng script admin (`data/admin-password.txt`), đóng cửa sổ server (SIGHUP, lưu lúc 10:58:07), sao lưu tay `data/backups/manual-pre-trade-world-20261217-105813.json` và `manual-pre-trade-config-…`, `npm run build`, mở lại cửa sổ cùng tiêu đề. Server nạp thế giới cũ không lỗi (ngày 3, 3 người chơi, 10 ổ), thế giới mở lại lúc 10:58:29. Lưu ý: npm đổi tiêu đề cửa sổ thành "cmd.exe", nên tìm cửa sổ qua tiến trình cha của node đang giữ cổng 3000 (powershell có dòng lệnh chứa "SERVER THAT").

**Nút "Reset thế giới" cho admin: xong, đã kiểm tra, đã lên server thật 11:10 ngày 2026-12-17 (commit `b58b0f0`).**
- Deploy 11:10: thế giới đang đóng và chỉ admin online nên không báo chat; đóng cửa sổ server (lưu lúc 11:10:01), sao lưu tay `data/backups/manual-pre-reset-btn-world-20261217-111006.json` và `…-config-…`, build, mở lại cửa sổ. Server nạp thế giới không lỗi (ngày 4, 3 người chơi); thế giới để ĐÓNG như trước khi deploy.
- `npm run typecheck` sạch; test-rules 51/51; test-world 178/178; smoke có thêm `server/scripts/smoke-reset.ts` (chạy cuối: sai chữ xác nhận bị từ chối; reset bản đồ mới đổi seed, socket đóng 1001, token cũ vào lại ngày 1, cấp 1, nhà mới, bản sao `reset-world-*.json` đúng là thế giới cũ; reset giữ bản đồ giữ seed).
- E2E Chrome headless (cổng 3963) 4/4: nút khóa tới khi gõ đúng RESET; bấm xong bot bị ngắt và vào lại ngày 1, mất xu cũ, seed mới, có bản sao; trình duyệt admin tự vào lại, HUD "Ngày 1", chat có dòng reset; không lỗi console.

**Nút reset ở phòng chờ + sửa khung admin phòng chờ bị tràn: xong, đã kiểm tra, đã lên server thật 11:23 ngày 2026-12-17 (commit `9bb0eab`).**
- Lỗi tràn: `.admin-box` dùng `align-items: flex-start` nên các hàng tài khoản (Tạo / Lưu / Đặt) rộng theo ô nhập và lòi ra ngoài khung; đổi sang `stretch`, các hàng `.acct-row` được xuống dòng khi hẹp.
- Chỉ sửa client (`client/src/screens/waiting.ts`, `client/src/ui/resetWorld.ts`, `client/src/ui/admin.ts`, `client/src/style.css`); server không đổi.
- `npm run typecheck` sạch. E2E Chrome headless (cổng 3964) 7/7: không phần tử nào tràn khung ở màn 1400 px và 600 px; nút Reset nằm cạnh Mở thế giới, mở khung RESET, "reset" chữ thường vẫn khóa; "✖ Thôi" đóng và xóa chữ; reset từ phòng chờ: thế giới vẫn đóng, seed mới, có bản sao, bot vào lại ngày 1 sau khi mở; bảng ⚙ Admin trong game vẫn có mục reset; không lỗi console.
- Trước khi deploy: test-rules 51/51, test-world 178/178, smoke 75/75.
- Deploy 11:23: thế giới đang đóng, chỉ admin online nên không báo chat; đóng cửa sổ server (lưu lúc 11:23:03), sao lưu tay `data/backups/manual-pre-waiting-reset-world-20261217-112311.json` và `…-config-…`, build, mở lại cửa sổ. Server nạp thế giới không lỗi (ngày 4, 3 người chơi); thế giới để ĐÓNG như trước khi deploy.

**Camera gần hơn (11 ô theo cạnh ngắn màn hình): xong, đã kiểm tra, đã lên server thật 11:40 ngày 2026-12-17 (commit `a7bf94a`).**
- Chỉ sửa client (`client/src/game/Game.ts`, `sprites.ts`, `terrain.ts`, `treasures.ts`); server không đổi.
- Deploy 11:40: thế giới đang mở (người dùng vừa tự reset 2 lần bằng nút lúc 11:24, bản đồ mới, ngày 1), chỉ admin online nên không báo chat; đóng cửa sổ server (lưu lúc 11:39:50), sao lưu tay `data/backups/manual-pre-camera-world-20261217-113954.json` và `…-config-…`, build, mở lại cửa sổ, mở lại thế giới bằng script admin lúc 11:40:14. Server nạp thế giới không lỗi (ngày 1, 1 người chơi). Trước deploy: typecheck, test-rules 51/51, test-world 178/178; không chạy lại smoke vì server không đổi kể từ lần smoke 75/75 lúc 11:22.
- `npm run typecheck` sạch. Chrome headless (cổng 3965): chụp 1920×950 ban đêm, ban ngày và 1366×768: chỉ thấy nhà, hàng rào và quanh đó; cây, đá, nhân vật nét; ánh sáng đêm đúng; mũi tên "⚔ N m" vẫn hiện; không lỗi console.

**Vùng an toàn = hàng rào × 1,3 (theo cấp nhà): xong, đã kiểm tra, đã lên server thật 14:57 ngày 2026-12-17 (cùng đợt với hầm ngục).**
- Đổi `shared/constants.ts` (`SAFE_SCALE`), `shared/house.ts` (`safeRadius`), `server/scripts/test-rules.ts`.
- Lúc làm, một phiên Claude khác đang sửa dở tính năng hầm ngục + trang bị (ghi ngày 2026-12-18) trong `shared/types.ts`, `shared/collision.ts`: typecheck báo lỗi ở phần của họ (`shared/data.ts`, `client/src/game/render.ts` thiếu quái và vật phẩm mới). Không commit file của họ; khi deploy phải tránh chạy code dở dang của họ.
- Kiểm tra trong worktree sạch (`git worktree add --detach` ở scratchpad, HEAD `638b4d3` + 3 file trên, `node_modules` là junction tới repo chính): typecheck sạch, test-rules 51/51, test-world 178/178, smoke 75/75 (cổng 3971). Smoke chạy trong working tree chính (có code dở của phiên hầm ngục) từng fail bước "night 1 … server corrected 2 walking steps"; đã báo phiên đó.

**Vùng an toàn ngày 1–2 nhỏ lại (hàng rào + 6 ô): xong, đã kiểm tra, đã lên server thật 12:56 ngày 2026-12-17 (commit `d88ef7f`).**
- Deploy 12:56: thế giới đang mở (người dùng reset bằng nút lúc 12:50, ngày 1), chỉ admin online nên không báo chat; đóng cửa sổ server (lưu lúc 12:55:52), sao lưu tay `data/backups/manual-pre-safezone-world-20261217-125553.json` và `…-config-…`, build, mở lại cửa sổ. Server nạp thế giới không lỗi (ngày 1, 1 người chơi). Người dùng tự vào lại và mở thế giới lúc 12:56:15, trước script admin (script chỉ thấy "already open" nhưng vẫn thay phiên của họ 1 giây). Lần sau: xem log trước khi chạy script mở thế giới.
- Chỉ đổi `SAFE_MARGIN` trong `shared/constants.ts`; server (săn người ngày 1–2, quái không đánh trong vùng), vòng đỏ trên màn hình và bản đồ đều đọc `safeRadius`.
- `npm run typecheck` sạch; test-rules 51/51; test-world 178/178; smoke 75/75 (gồm các bước vùng an toàn trong `smoke-v3.ts`).

**HUD trong khung vuông + zoom 9 × 9 ô: xong, đã kiểm tra, đã lên server thật 12:12 ngày 2026-12-17 (commit `02a2558`).**
- Deploy 12:12: thế giới đang mở (người dùng reset bằng nút lúc 12:03, ngày 1), chỉ admin online nên không báo chat; đóng cửa sổ server (lưu lúc 12:11:48), sao lưu tay `data/backups/manual-pre-hud-square-world-20261217-121149.json` và `…-config-…`, build, mở lại cửa sổ, mở lại thế giới bằng script admin lúc 12:12:06. Server nạp thế giới không lỗi (ngày 1, 1 người chơi). Trước deploy: typecheck, test-rules 51/51, test-world 178/178; không chạy smoke vì server không đổi kể từ lần 75/75 lúc 11:22.
- Lưu ý: sau mỗi lần deploy client, người chơi phải F5; tự nối lại sau khi server khởi động lại không tải code mới (người dùng từng gửi ảnh bản cũ vì chưa F5).
- Chỉ sửa client (`client/src/game/Game.ts`, `client/src/game/render.ts`, `client/src/style.css`); server không đổi.
- `npm run typecheck` sạch. Chrome headless (cổng 3969): 1906×921 ngày, đêm, mở túi đồ; 1366×657, 1536×730, 600×900: khung, canvas, HUD trùng nhau; không khối HUD nào chồng nhau hay lòi ra ngoài khung (đo bằng getBoundingClientRect); không lỗi console.

**Khung chơi vuông 1:1, nền đen hai bên: xong, đã kiểm tra, đã lên server thật 11:50 ngày 2026-12-17 (commit `7e0df94`).**
- Deploy 11:50: thế giới đang đóng, chỉ admin online nên không báo chat; đóng cửa sổ server (lưu lúc 11:50:36), sao lưu tay `data/backups/manual-pre-square-world-20261217-115037.json` và `…-config-…`, build, mở lại cửa sổ. Server nạp thế giới không lỗi (ngày 2, 1 người chơi); thế giới để ĐÓNG như trước khi deploy. Trước deploy: typecheck, test-rules 51/51, test-world 178/178; không chạy smoke vì server không đổi kể từ lần 75/75 lúc 11:22.
- Chỉ sửa client (`client/src/game/render.ts`, `client/src/game/Game.ts`, `client/src/style.css`); server không đổi.
- `npm run typecheck` sạch. Chrome headless (cổng 3967): chụp 1692×877 ngày và đêm, 600×900 dọc: khung vuông giữa, nền đen, HUD trên phần đen, mũi tên "⚔ N m" nằm ở mép khung và né thanh công cụ; không lỗi console.

**Hầm ngục + trang bị: xong, đã kiểm tra, đã lên server thật 14:57 ngày 2026-12-17 (người dùng: "ok restart server đưa lên hết đi").**
- Deploy 14:57, gộp cả phần "Công cụ miễn phí… boss có kỹ năng" và vùng an toàn × 1,3:
  - thế giới đang đóng, 1 người ở phòng chờ; báo trong chat và "Lưu ngay" bằng script admin;
  - đóng cửa sổ server (SIGHUP, lưu lúc 14:56:56);
  - sao lưu tay `data/backups/manual-pre-dungeon-world-20261217-145705.json` và `…-config-…`;
  - `npm run build`, mở lại cửa sổ cùng tiêu đề.
  - Server nạp thế giới không lỗi (ngày 4, 2 người chơi, 8 ổ). Thế giới để ĐÓNG như trước khi deploy.
- Sửa sau deploy: bấm E cạnh cổng hầm ngục nằm trong sân nhà lại mở bảng Nhà. Giờ cổng trong tầm 3 ô luôn được ưu tiên (`interact` trong `client/src/game/Game.ts`). Chỉ build lại client lên server thật, không khởi động lại server; người dùng đã thử và vào được.
- Code mới:
  - `shared/gear.ts`, `shared/dungeon.ts`;
  - `server/src/dungeons.ts`, `dungeonmap.ts`, `gear.ts`;
  - `client/src/ui/dungeon.ts`, `gear.ts` và CSS đi kèm;
  - test `server/scripts/test-dungeon.ts` và `smoke-dungeon.ts` (smoke gọi nó sau phần giao dịch).
- Kiểm tra trên working tree lúc chỉ có phần này và SAFE_SCALE (trước khi phiên "Cân bằng boss và công cụ" bắt đầu sửa chung file):
  - `npm run typecheck` sạch; test-world 178/178; test-rules 51/51; smoke 80/80 (cổng 3981);
  - `npm run balance -w server       # in bảng cân bằng theo cấp (thời gian hạ quái, boss, XP)
npm run test-balance -w server  # kiểm tra bảng đó nằm trong mốc
npm run test-equipment -w server; npm run test-npcs -w server; npm run test-awaken -w server
# smoke từng phần: SMOKE_ONLY=house,trade,shop,classes,skills,smith,dungeon,lairs,atlas,lifecycle,reset; cổng: SMOKE_PORT
npm run test-dungeon -w server` 36/36, chạy thêm 8 lượt × 40 seed không lỗi. Mỗi lần chạy bản đồ tầng khác nhau (seed crypto), nên test tự chọn tầng có tường để thử đuổi vòng.
  - E2E Chrome headless (cổng 3971) 26/26: mặc đồ bằng chuột phải, tổng công thủ, tháo đồ, công thức trang bị, nút admin mở cổng, E vào tầng 1, HUD hầm ngục, bot dọn tầng 1, cầu thang mở, nút Rời hầm ngục, bảng chọn tầng, HUD ở 1366 × 657, E 2 lần ở lối ra; không lỗi console.
- Sửa sau E2E: thanh máu boss chuyển từ giữa trên xuống dưới ô nhiệm vụ (trước đè thanh Đói, cả với Hộ vệ cổ đại ngoài thế giới); thông báo lớn co theo khung vuông, chữ thông báo hầm ngục ngắn lại.
- AI quái trong hầm tính đường đi bộ (BFS), không tính đường chim bay: trước đó quái hay bỏ cuộc giữa đường khi phải đi vòng tường.
- AI quái trong hầm có thêm 2 sửa: bước chọn ô kế tiếp không được lách chéo qua góc hai bức tường; va tường thì bán kính quái tính tối đa 0,45 (`WALL_RADIUS_MAX`), vì vài chỗ chỉ có khe rộng 1 ô.
- Bài test AI trong `test-dungeon` dùng bản đồ tầng lặp lại được, tính từ seed của test. Chạy 1000 seed không lỗi.
- Kiểm tra lại trên code gộp với phiên "Cân bằng boss và công cụ" (rìu và cuốc khởi đầu, tốc độ 3,5, kỹ năng boss):
  - typecheck sạch;
  - test-world 178/178, test-rules 66/66;
  - test-dungeon qua hết;
  - smoke 81/81 (cổng 3986, có 5 bước hầm ngục + trang bị);
  - E2E 26/26 (cổng 3978).

**Công cụ miễn phí, chặt cần dụng cụ, ưu tiên đánh quái, boss có kỹ năng, người chơi chậm lại: xong, đã kiểm tra, đã lên server thật 14:57 ngày 2026-12-17 (cùng đợt với hầm ngục).**
- Code mới: `shared/bossSkills.ts`, `server/src/bossSkills.ts`, `server/src/starter.ts`.
- Sửa thêm một lỗi có từ trước: quái săn sinh lúc đêm 2 không cháy nắng và vẫn đuổi người suốt ngày 3. Giờ từ ngày 3 nó thôi đuổi và cháy nắng (`server/src/monsters.ts`, đoạn `huntKey`).
- Log server ghi thứ gây chết, ví dụ "mayor died (zombie, in the fog)" (`damagePlayer` có thêm `opts.by`).
- Kiểm tra trên working tree chung với phần hầm ngục và SAFE_SCALE:
  - typecheck sạch; test-rules 66/66 (291/291 trên 15 seed trước khi thêm test quái săn ngày 3); test-world 178/178; smoke 81/81 hai lượt liền (cổng 3984).
  - Chưa chạy E2E Chrome cho phần này. Phiên hầm ngục chạy E2E của họ 26/26 trên code gộp.
- Smoke từng chập chờn vì nhân vật test cấp thấp bị giết. Đã sửa:
  - smoke-shop tự cầm đúng dụng cụ, đặt ngày 3 và hồi sinh nếu chết;
  - smoke-v3: thị trưởng ở bước đêm 1 chỉ đi qua ô nằm hẳn trong rào (ô sát rào có thể nằm ngoài rào, dính màn sương ×3); bước rương báu in quái quanh chỗ chết;
  - smoke-trade đếm rìu từ số đang có.

**Xác sống săn đêm, quái phá nhà = số ngày, quái đêm mạnh hơn: xong, đã kiểm tra, đã lên server thật 16:13 ngày 2026-12-17 (chưa commit lúc deploy).**
- `npm run typecheck` sạch; test-rules 69/69 (thêm test "night 4: … stalk …", 216/216 trên 10 seed khác); test-world 178/178; test-dungeon 36/36; smoke 81/81. Một lần smoke trước đó hỏng 1 bước, khả năng cao là nhân vật test cửa hàng bị sói giết (chập chờn cũ); lần chạy lại qua hết.
- Deploy 16:13: thế giới đang mở (ngày 3, trăng máu, 3 người online); báo trong chat bằng script admin; lệnh "Lưu ngay" không đi vì trình duyệt admin của người dùng nối lại thay phiên script (4003); đóng cửa sổ server bằng `CloseMainWindow` trên tiến trình powershell (SIGHUP, lưu lúc 16:13:25); sao lưu tay `data/backups/manual-pre-stalkers-world-20261217-161336.json` và `…-config-…`; build; mở lại cửa sổ. Server nạp thế giới không lỗi (ngày 3, 3 người chơi).
- Ngay sau đó (16:14:01) người dùng tự bấm Reset thế giới (bản đồ mới) rồi mở thế giới: chơi lại từ ngày 1. Thế giới ngày 3 nằm ở `data/backups/reset-world-20261217-161401-033.json`.

**Buff hầm ngục (×3, nhanh hơn, Chúa hầm ngục có kỹ năng): xong, đã kiểm tra, đã lên server thật 16:27 ngày 2026-12-17 (người dùng: "ok restart server đưa lên hết đi"), cùng đợt với mọi thay đổi chưa commit trong working tree (gồm "Xác sống săn đêm" của phiên khác).**
- Server thật đã được khởi động lại lúc 16:13 (không phải do phiên này), lúc đó đã chạy phần lớn bản buff (log "boss 1440 HP"); lần 16:27 đưa lên phần còn lại (`setLevel`, quân gọi ra không sinh sau tường).
- Deploy 16:27: thế giới đang mở, 3 người online (admin, josh, ether). Không chạy script admin để báo chat / lưu, vì người dùng đang chơi bằng admin (script sẽ thay phiên của họ) và đã bật tự đóng khi admin thoát. Đóng cửa sổ server (SIGHUP, lưu lúc 16:26:52), sao lưu tay `data/backups/manual-pre-dungeon-buff-world-20261217-162700.json` và `…-config-…`, `npm run build`, mở lại cửa sổ cùng tiêu đề. Server nạp thế giới không lỗi (ngày 1, 3 người chơi, 9 ổ); admin tự vào lại và mở thế giới lúc 16:27:14, cả 3 người đã vào lại.
- `npm run typecheck` sạch; test-dungeon 38/38 (thêm test "boss skills": gọi quân, lao tới), 380/380 trên 21 seed; test-rules 69/69; test-world 178/178; smoke 81/81 (cổng 3999).
- Kiểm tra trên working tree chung với phần "Xác sống săn đêm" của phiên khác (chưa commit lúc đó).
- Chưa chạy E2E Chrome. Client không đổi (chỉ shared + server), nhưng deploy cần khởi động lại server.

**Isometric + cân bằng chiến đấu + kỹ năng: xong, đã kiểm tra, đã push lên `main` ngày 2026-12-17 tối; CHƯA lên server thật.**
- Làm trên máy khác (clone mới, không có `data/`): `npm install` đổi `package-lock.json`.
- `npm run typecheck` sạch; test-rules 102/102 (33 test mới: công thức, chí mạng, trần, đường cong, vũ khí, đẩy lùi, mũi tên bay, gồng đòn, đẩy nhau, kỹ năng); test-world 178/178; test-dungeon 38/38; smoke qua 2 lần liền (có `smoke-skills.ts` 3 bước), 1 lần trước đó hỏng 1 bước không rõ (chập chờn cũ do nhân vật test cấp thấp).
- E2E Chrome headless (các agent): renderer chụp ngày, đêm, hầm ngục, đủ loại quái; gameplay 36/37 + 7/7 (bước hỏng do test). Ảnh ở scratchpad của phiên (máy khác không có).
- Hạn chế: nhà, cây, đá là hình đứng nhìn thẳng chứ không phải mô hình iso thật; cầu thang, cột hang boss vẽ phẳng; mũi tên bay xuyên tường hầm ngục; Mưa tên sát mặt có thể trúng một con nhiều lần.
- Khi đưa lên server thật: chỉ đổi code (save cũ tự nhận không có kỹ năng), cần khởi động lại server và mọi người F5.

**Đại tu RPG đợt 1: xong, đã kiểm tra, đã push lên `main` ngày 2026-12-18; CHƯA lên server thật.**
- Làm bằng 4 agent song song: server A (lớp, chỉ số, kỹ năng, hiệu ứng, độ hiếm), server B (AI quái, tinh anh, vùng, boss), đồ họa (pixel art), giao diện. Hợp đồng `shared/classes.ts`, `power.ts`, `status.ts`, `rarity.ts`.
- `npm run typecheck` sạch; test-rules 126/126; test-world 178/178; test-dungeon 38/38; test-monsters (mới, `npm run test-monsters -w server`) 30/30.
- Smoke: có `smoke-classes.ts` (6 bước). Chạy toàn bộ nhiều lần: mỗi lần hỏng 1 bước khác nhau ở các phần cũ (nâng nhà khi mayor có thiên phú Thợ mộc: đã sửa test; uống nước / bước đi của shopper; chỗ trống trong rào ở đêm 1), chạy lại riêng thì qua. `SMOKE_ONLY=house,shop,…` chạy riêng từng phần. Bot smoke tự chọn lớp Chiến binh.
- E2E Chrome headless giao diện 21/21 (chọn lớp, bảng O, cộng điểm, kỹ năng 4 ô, tooltip độ hiếm, rèn lại, không lỗi console). Đồ họa kiểm bằng trang thử riêng (chưa đo fps với 40 quái).
- Hạn chế: chưa có khung đánh riêng cho quái (chỉ gồng); tỉ lệ phóng to không nguyên nên pixel lệch nhẹ; 🪙 🪶 không hiện trên Windows 10 (có từ trước).
- Khi đưa lên server thật: chỉ đổi code, save cũ tự nhận (cls null → chọn lớp khi vào), cần khởi động lại server và mọi người F5.

**Sinh tồn đủ bộ: xong, đã kiểm tra, đã push lên `main` ngày 2026-12-18; CHƯA lên server thật.**
- Làm bằng 4 agent song song: server A (khát, mệt, nhiệt độ, ướt, bệnh, ngủ, câu cá, đồ hỏng, thời tiết, bản thiết kế, nhiệm vụ lưu theo id), server B (công trình, mọc lại, nai, đồ rơi bản thiết kế, cửa hàng), giao diện (HUD, thẻ Công trình, bảng công trình, Nhật ký N, bảng 📰 Có gì mới), đồ họa (13 công trình, nút mới, nai, áo khoác, ngủ, câu cá, thời tiết).
- C2S `struct` có thêm `as?: 'in' | 'fuel'` (gỗ trong lửa trại vừa là nguyên liệu vừa là chất đốt).
- `npm run typecheck` sạch; test-rules 126/126; test-world 178/178; test-monsters 30/30; test-dungeon 38/38; test-survival (mới) 30/30; test-structures (mới) 26/26.
- Smoke: thêm bước chương 1 (đặt lửa trại, than, bộ lọc, nước lọc) trong `smoke-v3.ts`; bước nâng nhà tìm nhiệm vụ theo id; `smoke-shop.ts` sửa theo bộ quà khởi đầu (2 nước sạch), bình rỗng trả lại, chỉ tìm hồ nước ngọt (bản đồ không có hồ đi tới được thì bỏ qua phần uống ở hồ), chặt bụi trước để lên cấp không bù thể lực; thông báo bệnh (🤢 🦠) không tính là lỗi; `smoke-trade.ts` lấp đầy túi theo trạng thái mới nhất, dùng đất sét thay quả mọng.
- Smoke đầy đủ: lượt cuối 55 bước qua, hỏng 1 bước "server corrected 16 walking steps" của bot cửa hàng lúc máy đang bận (jest của dự án khác ngốn bộ nhớ); chạy riêng `SMOKE_ONLY=shop` 2 lần liền đều qua; các phần house, trade, shop đã qua riêng.
- E2E Chrome headless của agent giao diện 34/34 (HUD, Nhật ký, Có gì mới, thẻ Công trình, đặt lửa trại, nấu, ngủ). Chưa thử bằng trình duyệt: trồng trọt, câu cá, múc nước, thùng nước. Đồ họa chỉ kiểm bằng trang thử; hiệu ứng rét đậm / nắng nóng rất nhạt.
- Khi đưa lên server thật: chỉ đổi code; thế giới cũ được thêm thảo dược, nấm, sét, cát một lần; tiến độ nhiệm vụ chuyển sang lưu theo id (người cũ bỏ qua nhiệm vụ chương 1 chen trước); cần khởi động lại server và mọi người F5.

**Bậc F → SSS, đợt A (vòng quay thiên phú, cuộn kỹ năng, nhiều lớp): xong, đã kiểm tra ngày 2026-12-18; đã commit và push lên `ether`; CHƯA lên server thật.**
- Làm bằng 3 agent song song: S1 (server: `players.ts` save và chuyển save cũ `talentV: 2`, `classes.ts` mở lớp / đổi lớp, `xp.ts` tinh hoa, `progression.ts` mới cho vòng quay và lệnh admin, `game.ts`), S2 (server: `skills.ts` dùng cuộn, nâng cấp, chế cuộn, cấp 4–5, tuyệt kỹ; `scrollDrops.ts` mới, rơi cuộn gắn ở `combat.ts damageMonster`, `treasures.ts`, `nests.ts`, `dungeons.ts`, `boss.ts`; chặn đồ gắn nhân vật ở `trade.ts`, `market.ts`, `shop.ts`), giao diện (`ui/wheel.ts`, `ui/tier.ts`, `ui/progress.css` mới; viết lại `ui/talents.ts`, `ui/skills.ts`; `ui/character.ts`, `ui/items.ts`, `ui/admin.ts`, `Game.ts`).
- Vòng quay: server lưu thế giới (`game.save`) rồi mới gửi S2C `wheel`.
- `npm run typecheck` sạch; test-rules 126/126; test-world 178/178 (thêm cuộn, mảnh vào đồ rương hợp lệ); test-progression (mới) 8/8; test-scrolls (mới) 35/35; test-dungeon 38/38; test-monsters 30/30; test-survival 30/30; test-structures 26/26; smoke đầy đủ qua một lượt (cổng 3941).
- E2E Chrome headless của agent giao diện 21/21, ba lượt liền: vòng quay, bảng T, J, O, admin, tải lại trang giữa lúc quay. Chưa thử: vòng quay trên điện thoại, cuộn rơi từ quái trong trình duyệt.
- Khi đưa lên server thật: chỉ đổi code; save cũ tự chuyển (thiên phú thành bậc, bẩm sinh thành lượt quay, điểm chưa dùng thành tinh hoa, lớp đang có thành lớp đã mở); cần khởi động lại server và mọi người F5.

**Bậc F → SSS, đợt B (10 lớp mới có 4 lớp ẩn, 50 kỹ năng, 29 thiên phú): xong, đã kiểm tra ngày 2026-12-18; đã push; CHƯA lên server thật.**
- Hợp đồng `shared/` do tôi viết (`classes.ts` `HIDDEN_UNLOCKS`, `CLASS_SCROLL_DROPS`; `power.ts` `CLASS_PASSIVES`, `BEAST_KINDS`; `progression.ts` 29 thiên phú và các trường `TalentEffects` mới; `skills.ts` 50 kỹ năng; `scrolls.ts` `droppableSkills`; `shop.ts` giá theo thiên phú), rồi 3 agent song song: S1 (server lớp: `server/src/feats.ts` mới kiểm tra lớp ẩn mỗi giây, nội tại lớp trong `classes.ts`, `combat.ts`, `skills.ts`, `status.ts`, cuộn lớp rơi trong `scrollDrops.ts`), S2 (server thiên phú: `server/src/talentHooks.ts` mới, gắn vào survival, structures, treasures, shop, market, dungeons, nests, boss, xp, players), giao diện (trang phục 10 lớp, bảng T 9 nhóm, bảng O có lớp ẩn "❔ ???" và gợi ý, J, cửa hàng, chợ, tooltip cuộn lớp).
- Lựa chọn nhỏ của agent: "ban đêm" của Kẻ gác đêm theo đồng hồ thế giới (cả trong hầm); Ném đá, Phi dao bay qua rào, Kiếm lá thì không; cuộn lớp rơi được báo chat; thịt, da thêm của Thợ săn chỉ ngoài thế giới; +2 sức của Thợ khai thác chỉ khi dụng cụ đang cầm đã thu được nguồn đó; thành tích "màn sương đêm trăng máu" mất khi chết, không lưu; Nhặt xu cộng cả xu boss; Chịu rét không đẩy cảm nhận quá 22 °C; tưới cây lấy thời hạn dài hơn.
- `npm run typecheck` sạch; test-world 178/178; test-rules 126/126; test-progression 8/8; test-scrolls 35/35; test-classes (mới) 21/21; test-talents (mới) 36/36; test-dungeon 38/38; test-monsters 30/30; test-survival 30/30; test-structures 26/26. E2E Chrome headless của agent giao diện 21/21.
- Smoke đầy đủ: lượt đầu hỏng bước "rương báu ẩn" (bot outsider chờ snapshot quá giờ, cùng lúc bị sói giết); bước này giờ in khoảng cách, rương thấy được và thiên phú Thính báu khi hỏng. Lượt chạy lại (cổng 3943) qua hết 92 bước.
- Đã commit `15159b1`, đẩy lên `main` và nhánh `ether` (người dùng yêu cầu).
- Khi đưa lên server thật: chỉ đổi code; save cũ không cần chuyển (lớp mới, thiên phú mới, thành tích bắt đầu từ 0); cần khởi động lại server và mọi người F5.

**Bản đồ lớn + ổ quái vĩnh viễn + tự xây lại: xong, đã kiểm tra ngày 2026-12-18; đã commit và push lên nhánh `ether` (không phải `main`); CHƯA lên server thật.**
- Làm bằng 6 agent song song sau khi tôi viết hợp đồng `shared/atlas.ts`, `shared/build.ts`, `shared/lore.ts`, `server/src/atlasTypes.ts`: W (sinh bản đồ `mapgen.ts` viết lại, `world.ts`, `persist.ts` bản 4, `sites.ts`, `nodes.ts`, `ecology.ts` mới), L (`lairs.ts` mới thay `nests.ts` đã xóa, `dungeons.ts`, `dungeonmap.ts` 8 kiểu ổ, `treasures.ts` 9 loại rương), N (`explore.ts`, `nodestream.ts`, `npcs.ts`, `quests.ts`, `notes.ts`, `bridges.ts`, `atlasAdmin.ts` mới; 21 ghi chép trong `lore.ts`), H (bỏ hàng rào / cấp nhà / màn sương; `alerts.ts` mới, `buildings.ts`, `houses.ts`, quái phá tường), C1 (client vẽ địa hình mới, công trình, NPC, cửa ổ; `atlasArt.ts`), C2 (bản đồ M, NPC, sổ nhiệm vụ L, ghi chép, cảnh báo biểu tượng, thẻ Xây dựng, bảng Lõi nhà; `atlasUi.ts`, `npc.ts`, `quests.ts`, `lore.ts`, `atlas.css`).
- Lựa chọn nhỏ của agent (người dùng chưa duyệt): nhận thưởng ổ khi túi đầy thì từ chối (không mất), ổ kiểu boss luôn có boss, rương ngẫu nhiên không trong 3 ô cửa ổ và mọc lại chỗ khác; `found` chỉ tính chỗ tự tìm; nhiệm vụ thứ 3 trở đi chờ nhiệm vụ trước; ghi chép +15 XP; thành phố 82 × 82, 4 sông, 3 đèo, tối thiểu 4 cầu (1–2 gãy), tối đa 22 chỗ nhà; cảnh báo tường vỡ 10 giây, thiếu trạm 3 giây; thị trấn cần cấp 3; trăng máu 120 XP + 20 xu; công trình sinh tồn tính vào giới hạn 400; sói sinh theo vùng trên mọi đất.
- `npm run typecheck` sạch; test-world 459/459; test-rules 123/123; test-dungeon 38/38; test-monsters 28/28; test-survival 30/30; test-structures 26/26; test-progression 8/8; test-scrolls 35/35; test-classes 21/21; test-talents 36/36; test-lairs (mới) 31/31; test-atlas (mới) 20/20; smoke đầy đủ (cổng 3944) qua 105 bước, gồm `smoke-lairs.ts`, `smoke-atlas.ts`.
- E2E Chrome headless của C2 20/20 với server thật (cổng tạm); C1 kiểm tra đồ họa bằng trang thử 11 cảnh. Ảnh ở scratchpad của phiên.
- `smoke-lib.ts` `LiveWorld` giờ giải mã địa hình bằng `charTerrain` (trước dùng `Number(char)`, sai với ký tự base-36).
- Khi đưa lên server thật: file thế giới bản 4 nên thế giới cũ được tự sao lưu (`backups/pre-v4-*`) và tạo thế giới mới (chơi lại từ ngày 1, giữ tài khoản, như người dùng đã chọn); cần khởi động lại server và mọi người F5.

**Sửa 13 điểm lạ: xong ngày 2026-12-18; đã commit và push lên `ether`; CHƯA lên server thật.**
- Làm bằng 4 agent song song (T: thời gian, quái phá nhà khi vắng, chết vĩnh viễn, đăng ký; S: chỉ số %, hạn dùng, bảo quản, điện; E: Di vật, thương nhân; W: sự kiện, luật xây, chạy nhanh, quái hầm) rồi agent X dọn code cũ và viết lại `docs/GAME_RULES.md` từ code.
- `npm run typecheck` sạch; mọi test-* qua (thêm test-lifecycle 16, test-traders 15, test-events 28); check-emoji OK. Smoke đầy đủ qua 108 bước (cổng 3936); các lượt trước hỏng một bước chập chờn khác nhau (bot bị giết, chờ thông báo đêm 2); bước giao dịch hỏng vì test so cả `fresh` đã sửa.
- Khi đưa lên: thế giới vẫn bản 4 nên server thật (đang chạy bản cũ) sẽ tạo thế giới mới; bật chết vĩnh viễn mặc định.

**Thức tỉnh lớp, trang bị + nghề rèn, cấp 100, NPC sống: xong ngày 2026-12-21; đã commit và push lên `ether`; CHƯA lên server thật.**
- Làm bằng nhiều agent song song sau khi viết hợp đồng `shared/`: server thức tỉnh (`awaken.ts`, `mastery.ts`), giao diện thức tỉnh, server NPC (`npcAi.ts`, `settlements.ts`, `settlementRaids.ts`), giao diện NPC, server trang bị (`smithing.ts`, `durability.ts`, `weaponTraits.ts`, `shared/eqslot.ts`), cấp 100 (`worldLevel.ts`), giao diện trang bị.
- Kiểm tra trên bản ghép: `npm run typecheck` sạch; 19 bộ test-* qua (mới: test-awaken 20, test-equipment 33, test-npcs 53, test-balance 22); check-emoji OK; smoke đầy đủ qua 110 bước (các lượt trước từng hỏng một bước chập chờn: bot cửa hàng kẹt đường, chờ npcDialog, rương ẩn). E2E Chrome headless từng phần: thức tỉnh 33/33, NPC và trận tấn công làng, giao diện rèn, thông báo lớn ở 3 cỡ màn hình; chưa có một kịch bản E2E chạy trọn sau lần sửa cuối.
- Cân bằng lấy từ mô phỏng (`npm run balance -w server`), chưa có người chơi thật. Nhân vật tối đa mọi thứ (bậc A, thông thạo 20, đồ +5, kỹ năng) hạ Chúa ổ cùng cấp trong 18–34 giây, nhanh hơn mốc 60–150 giây nhiều.
- Hạn chế: chưa thử điện thoại thật; ở bề ngang 390 px HUD chật (đồng hồ che thanh chỉ số, ô nhiệm vụ che nhân vật); quái phá nhà ngày cao vẫn quá dễ với người cấp cao, và vẫn khó với người mới vào muộn.
- Khi đưa lên server thật: save cũ tự chuyển (đồ cũ thành đồ mới, lớp giữ nếu còn trong dòng hợp lệ, cuộn lớp cũ mất); cần khởi động lại server và mọi người F5.

**Đại tu hệ thống, giai đoạn 1–2 (chế tạo ở công trình, dọn code cũ): xong, đã kiểm tra ngày 2026-12-21; đã commit và push lên `ether`; CHƯA lên server thật.**
- Mới: `shared/stations.ts`, `shared/crafting.ts`, `server/src/stations.ts`, `client/src/ui/station.ts`, `build.ts`, `upgrade.ts`, `where.ts`. Mọi kiểm tra "đứng gần công trình được dùng không" đi qua `levelNear` / `canWorkOn`.
- Đã xóa code đọc save cũ. File thế giới bản 5: thế giới bản 4 được sao lưu vào `data/backups/` rồi tạo thế giới mới, giữ tài khoản.
- Sửa kèm: thuốc và món ăn có hiệu ứng dùng nguồn riêng (`ITEM_STATUS_SRC`), trước đây một bình yếu kéo dài luôn hiệu ứng mạnh của kỹ năng.
- Do tôi (Claude) tự chọn, người dùng chưa duyệt: phá công trình trả 50% số đã trả thật; nâng công trình không cho XP; sửa công trình tính theo giá dựng gốc; trong hầm và ổ không chế tạo được gì; XP chế hàng loạt tính tối đa 5 lần.
- Typecheck sạch; 21 bộ test-* qua (mới: test-crafting 18, test-class-data); smoke đủ 12 phần (mới: `craft`), chạy theo 3 nhóm; một lượt hỏng bước "night 2" do thời điểm, chạy lại 2 lần đều qua. E2E Chrome headless phần chế tạo qua hết.
- Chưa thử bằng trình duyệt: hủy lúc đang rèn, sửa đồ đã mòn, dùng công trình của thành viên thị trấn, nhờ NPC rèn thuê.

**Đại tu hệ thống, giai đoạn 1–3: xong, đã kiểm tra ngày 2026-12-21; đã push lên `ether` (`3fb281f`); ĐÃ CHẠY trên cổng 3000 lúc 08:25 ngày 2026-12-22 (người dùng đồng ý).**
- Deploy 08:25: server cổng 3000 lúc đó là `npm run dev` (tsx watch, tự nạp lại mỗi lần sửa code) chạy trong terminal VS Code của người dùng, phục vụ `client/dist` build lúc 13:31 hôm trước: vòng quay tự quay rồi kẹt. Sao lưu `data/backups/manual-pre-phase3-{world,config,accounts}-20261222-082534.json`, dừng cây tiến trình đó, `npm run build`, mở cửa sổ "SERVER THAT cong 3000 …" chạy `npm start`. Thế giới đã là bản 5 nên giữ nguyên (ngày 1). Có một file `data/world.corrupt-20261221-173831-555.json` do các lần tự nạp lại giữa lúc sửa code.
- **Phần giai đoạn 3:**
- Dữ liệu ở `shared/class/` (luật cho phần xử lý ở `shared/class/TREE.md`; danh sách đầy đủ ở `docs/CLASSES.md`, tạo bằng `npm run class-doc -w server`). Server: `cast.ts` (dùng kỹ năng, chỉ đọc dữ liệu), `resource.ts`, `minions.ts`, `trial.ts`, `awaken.ts`. Client: `ui/classPath.ts` (cây lớp), `classDetail.ts`, `classText.ts`, `game/art/classOutfit.ts`, `minions.ts`, `skins.ts`. Không viết code theo id lớp hay kỹ năng: thêm trường dữ liệu.
- Cân bằng: `npm run class-balance -w server` (thêm `-- 40` để đổi cấp, `ALL=1` xem hết, `FIT=1` ghi lại `shared/class/tune.ts`). Sau khi chỉnh còn 5 lớp lệch quá 35% ở cấp 90: Kiếm thánh, Chủ thú, Chúa tể muôn thú, Hộ thần nguyên thủy đánh cao; Chúa tể xác sống đánh đơn thấp.
- Do tôi (Claude) tự chọn, người dùng chưa duyệt: mọi con số lớp, kỹ năng, quân, danh hiệu, điều kiện tiến hóa, giá cuộn II–IV, hệ số cân bằng; giữ mốc danh hiệu cấp 20 / 40 / 60 / 80 / 100 tách khỏi mốc tiến hóa; chưa lớp nào cấm vũ khí; chưa có kỹ năng bậc SSS.
- Kiểm tra: typecheck sạch, 24 bộ test-* qua, smoke 12 phần qua (3 nhóm song song), Chrome headless: thức tỉnh, quay hai vòng, gọi linh thú, tiến hóa, cây lớp, HUD điện thoại giả lập. Chưa thử: điện thoại thật, nhiều người đánh cùng.
- Lưu ý: nếu server chạy từ thư mục này (nhất là `tsx watch`) mà `client/dist` cũ thì trang web và server lệch phiên bản; người dùng từng gặp vòng quay tự quay rồi kẹt vì vậy. Sửa bằng build lại client và F5.

**Đại tu hệ thống, giai đoạn 4 (mũ, túi đeo, song đao, chữ độ hiếm): xong, đã kiểm tra ngày 2026-12-22; đã push lên `ether`; CHƯA lên server thật (cổng 3000 vẫn chạy bản giai đoạn 3).**
- Túi đồ dài thay đổi: `p.inv.length` = 24 + ô túi đeo (`invSizeFor` trong `shared/gear.ts`); mọi kiểm tra trên server dùng `p.inv.length`, client dùng `inv.length` (không còn giả định `INV_SIZE`). `PlayerState` có thêm `head`, `bag` để vẽ nhân vật.
- Kiểm tra: typecheck sạch; 24 bộ test-* qua (test-equipment 39); check-emoji OK; smoke 3 nhóm qua (bước uống nước trong `smoke-shop.ts` từng hỏng vì bot tốn thể lực xong đứng sát biển: đã sửa cho bot về chỗ khô lại); Chrome headless 13/13 (túi đồ 30 ô với túi bậc 3, thẻ đồ T2 SSS / T10 F, điện thoại 390 px, mũ hiện trên nhân vật ngoài bản đồ).

**Đại tu hệ thống, giai đoạn 5 (thế giới 10 vùng): xong, đã kiểm tra ngày 2026-12-22; đã push lên `ether`; CHƯA lên server thật.**
- Bản đồ 768 × 768, `MAPGEN_VERSION` 2, file thế giới bản 6: đưa lên thì thế giới bản 5 được sao lưu vào `data/backups/` và tạo thế giới mới, giữ tài khoản. Sinh bản đồ khoảng 1–1,5 giây, `world.json` mới khoảng 2,1 MB, gói welcome khoảng 700 KB.
- Vùng là hàm `zoneAt(x, y, w, h)`, không lưu. Địa hình mới: Lava, ZoneGate (chỉ người đủ cấp đi qua, quái không), Bog. Server nay kiểm tra vị trí người chơi với thuyền, thẻ từ và cấp (trước đó `handlePos` không truyền Mover nên server chặn thuyền và cửa thẻ từ).
- Kiểm tra: typecheck sạch; 25 bộ test-* qua (mới: test-zones 18; test-world 899 kiểm tra trên 23 seed); check-emoji OK; smoke đủ 13 phần (mới: `zones`) qua; Chrome headless qua (dịch chuyển tới 10 cột, thông báo vùng, chip nguy hiểm, vùng tối, bảng cột dịch chuyển, cổng). Bước cửa hàng trong smoke chập chờn khi máy chạy nhiều tiến trình (thương nhân đi xa), qua 3 lượt khi chạy một hoặc hai tiến trình.
- Hạn chế: nhân vật cấp 100 không đồ chết sau 2 đòn ở Quần đảo (quái cấp 85–100 tính theo đồ bậc 9–10); chưa có đèn cầm tay (chỉ Thuốc soi sáng xua vùng tối); bản đồ M đông biểu tượng; quái riêng từng vùng để giai đoạn 6.

**Đại tu hệ thống, giai đoạn 6 (quái theo vùng) + làm lại HUD: xong, đã kiểm tra ngày 2026-12-22; đã push lên `ether`; CHƯA lên server thật.**
- Không đổi file thế giới (vẫn bản 6). Chỉ đổi code; cần khởi động lại server và mọi người F5.
- Sửa kèm: quái trung lập bị đánh lúc đã lang thang ra ngoài tầm phát hiện thì bỏ qua người đánh nó; giờ nó đuổi người chọc giận nó trong ×3 tầm (`provokeKey` trong `server/src/monsters.ts`).
- Kiểm tra: typecheck sạch; 26 bộ test-* qua (mới: test-bestiary 21, chạy 6 lượt liền); check-emoji OK; smoke đủ 13 phần (bước "night 2" bắn cung và bước thể lực cửa hàng mỗi bước hỏng một lần, chạy lại đều qua); Chrome headless: vùng 18/18, quái theo vùng 6/6, phím tắt HUD 52/52, trạng thái HUD, 10 cỡ màn hình, điện thoại giả lập đều qua.
- Hạn chế: chưa thử hai người chơi cùng lúc và điện thoại thật với HUD mới; thông báo lớn có thể đè thanh máu mục tiêu; chữ "E: nói chuyện" trên canvas trùng với dòng [E]; mô phỏng cân bằng chưa có quái mới; chúa vùng trâu hơn 20–50%, Rồng Pha Lê khoảng 445 nghìn máu.

**Đại tu hệ thống, giai đoạn 7 (NPC, quan hệ, hẹn hò, thầy dạy lớp): xong, đã kiểm tra ngày 2026-12-22; đã push lên `ether`; CHƯA lên server thật.**
- `MAPGEN_VERSION` 3, file thế giới vẫn bản 6 (chưa thử nạp thế giới bản 6 cũ; server thật còn ở bản 5 nên sẽ tạo thế giới mới).
- Kiểm tra: typecheck sạch; 28 bộ test-* qua (mới: test-social, test-lines); check-emoji OK; smoke đủ 14 phần (mới: `social`) qua; Chrome headless: trò chuyện, tặng quà, thổ lộ, buổi hẹn, ước hẹn, chia tay, quan tâm, mượn xưởng, luyện tập, sửa đồ giảm giá, đi thuyền, nạp ảnh từ file đều qua.
- Hạn chế: chưa thử điện thoại thật và hai người chơi cùng nói chuyện một NPC; có quái gần thì NPC đóng dịch vụ, bỏ đi giữa chừng; tiền đồn Bờ Biển không phải bến thuyền; đầm lầy, sa mạc, bóng tối không có thầy dạy lớp.

**Ảnh chân dung NPC (2026-12-22):** người dùng đã cung cấp đủ 40/40 ảnh PNG 1024 × 1024 ở `client/src/portraits/`. Lúc build, `client/portraitPlugin.ts` nén ảnh thành WebP 512 px (62 MB → khoảng 2 MB) bằng gói `sharp`: máy nào kéo code về phải `npm install`, thiếu gói thì build vẫn chạy nhưng dùng ảnh gốc nặng. Ảnh của alchemist, carpenter, cook, explorer, innkeeper, instructor đã xóa nền (bản có nền ở commit `c76d81d`); captain, enchanter, summoner còn nền xám nhạt. Mô tả 40 nhân vật ở `docs/PORTRAITS.md`: người lớn từ 22 tuổi, không loli (Claude đặt giới hạn này).

**Môi trường, nhà có bên trong (giai đoạn 7b): xong, đã kiểm tra ngày 2026-12-23; đã push lên `ether`; CHƯA lên server thật.**
- Hợp đồng `shared/interiors.ts`. Server: `rooms.ts` (phòng = bản đồ riêng, `Player.dungeon.id` là `hs_…` / `st_…`), `playerHouse.ts`, `roomgen.ts`. Client: `game/renderRoom.ts`, `art/furniture.ts`, `art/roomShell.ts`, `art/exteriors.ts`, `art/images.ts`. Ảnh thay hình vẽ: `client/src/art-images/`, yêu cầu ở `docs/ART.md`.
- File thế giới bản 7, `MAPGEN_VERSION` 4: đưa lên thì thế giới cũ vào `data/backups/`, tạo thế giới mới, giữ tài khoản. Từ bản 7 trở đi PHẢI viết bước chuyển dữ liệu trong `persist.ts`, không bỏ thế giới nữa. Đổi thuật toán sinh bản đồ cũng phải giữ được thế giới bản 7.
- Do tôi (Claude) tự chọn, người dùng chưa duyệt: hồi sinh luôn ở trước cửa, không ở giường; khách mời mặc định có quyền dùng đồ; C trong nhà chỉ hiện đồ trong nhà; không mở bản đồ M khi ở trong phòng; tầng trên an toàn khi quái vào nhà; nhà của người offline dừng ngay trên mức vỡ cửa; NPC trong nhà không bị đánh; NPC đổi chỗ đứng 20 giây một lần; đêm tối 0,8; khoảng cách hiện tên 9 / 5 / 3 ô; độ cao mặt đất chỉ là hình vẽ.
- Kiểm tra: typecheck sạch; 30 bộ test-* qua (mới: test-house, test-rooms); check-emoji OK; smoke đủ 14 phần; Chrome headless với server thật: ra vào, tầng, nâng cấp 1–8, đặt gần hết nội thất, khách từ trình duyệt thứ hai, khởi động lại khi đang ở trong, quái vào nhà, ổ quái, cỡ điện thoại.
- Hạn chế: chưa thử điện thoại thật; nút "✔ Đặt" trên cảm ứng chưa thử đặt thật; chưa thử nhiều người giữ một nhà khi bị phá; nhân vật, đồ nội thất và thảo dược vẫn kiểu pixel cạnh cảnh vẽ mềm; nhà dùng ảnh thay thế không có cửa sổ sáng, khói hay vết hư; lần vẽ đầu sau khi dịch chuyển mất 0,3–1,3 giây.
- Ngày 2026-12-23 khoảng 09:35 ổ C đầy (0 byte): kiểm tra file lưu của server thật ("Lưu ngay") và dọn ổ đĩa.

**Đại tu hệ thống, giai đoạn 8 (chơi nhóm, cân bằng, thử tải): xong, đã kiểm tra ngày 2026-12-23; đã push lên `ether`; CHƯA lên server thật.**
- Luật ở `shared/party.ts`, GAME_RULES §10a. Server: `party.ts`, `partyQuests.ts`, `kills.ts` (mọi phần thưởng hạ quái đi qua đây), `share.ts`. Client: `ui/party.ts`, `ui/share.ts`, `ui/fund.ts`, `ui/hud/party.ts`, `game/party.ts`. Không đổi bản file thế giới (vẫn bản 7, chỉ thêm trường tùy chọn).
- Sửa kèm: người chạy nhanh bị kéo lùi khi hai tin vị trí tới cùng lúc (`handlePos`, để dành tối đa 0,3 giây chưa dùng). Server khựng lâu hơn 0,3 giây thì vẫn có thể bị kéo lùi.
- Thử tải: `npm run load-test -w server -- <người> <giây>` (mỗi lúc một lượt, cổng 3945). 25 người: tick trung bình 7,2 ms, p95 15,5 ms, cao nhất 102 ms (lúc chuyển sang đêm); 92 KB/giây snapshot mỗi người; 21% một nhân CPU.
- Kiểm tra: typecheck, mọi bộ test-*, check-emoji, đủ 15 phần smoke (mới: `party`); hai Chrome headless trên server thử (mời, chat, giao quyền, nhiệm vụ nhóm, chia sẻ, góp, nâng nhà bằng quỹ).
- Hạn chế: chưa thử điện thoại thật và từ ba người thật; chưa bấm thử nút đuổi và hoàn tất một nhiệm vụ nhóm trong trình duyệt; ở cấp 60 các lớp Quỷ vương, Mắt tử thần, Thợ săn thú còn mạnh hơn mức chung 36–57%; `FIT=1 class-balance` sẽ ghi đè các số sửa tay trong `tune.ts`; mũi tên chỉ nhà và chỉ boss có thể chồng nhau.

**Chiến đấu hành động (giai đoạn 8b): xong, đã kiểm tra ngày 2026-12-23; đã push lên `ether`; CHƯA lên server thật.**
- Luật `shared/action.ts` (bảng chuyển trạng thái `canStart` dùng chung hai phía), `shared/weaponArts.ts`. Server: `action.ts`, `gather.ts`. Client: `game/combat.ts` (dự đoán), `bindings.ts` (nơi DUY NHẤT gán phím; chữ trong game ghi phím bằng `[[tên hành động]]`), `telegraph.ts`, `ui/hud/controls.ts`. C2S `hit` đã bỏ, thay bằng `attack`, `gather`, `dodge`, `guard`: server và client phải lên cùng lúc, mọi người F5. File thế giới không đổi.
- Kiểm tra: typecheck, mọi bộ test-* (mới: test-action), check-emoji, smoke đủ 15 phần; Chrome headless: lộn né 8 hướng, 13 vũ khí, đỡ, phản đòn, ngắm, 5 lớp, chết rồi hồi sinh, đổi phím, cảm ứng giả lập, hai người chơi cùng đánh một con.
- Hạn chế: chưa thử điện thoại thật và tay người chơi thật (độ khó phản đòn, né); chưa chơi hết trận boss trong trình duyệt; class-balance chỉ là mô phỏng.

**Hành động của NPC: xong, đã kiểm tra ngày 2026-12-23; đã push lên `ether`; CHƯA lên server thật.** Không đổi file thế giới. `NpcLive.on` = đang nằm / ngồi trên đồ (x, y là chỗ trên món đồ); `Npc.seat` trên server; `SiteRoomPlan.beds`, `seats`, `work[].prop` tính từ đồ trong phòng, không dùng thêm số ngẫu nhiên. Vẽ: `drawSleeper` trong `render.ts`, `drawBodies` trong `renderRoom.ts`. Chưa thử điện thoại thật.

**Chủng tộc, các tầng, thế lực, ngoại giao, các vị thần: xong, đã kiểm tra ngày 2026-12-25; đã push lên `ether`; CHƯA lên server thật.**
- Luật ở đầu `shared/layers.ts`, `races.ts`, `factions.ts`, `underwater.ts`, `gods.ts`, `cities.ts`; GAME_RULES §34–§39. Server: `layers.ts`, `mapgenLayers.ts`, `cities.ts`, `factions.ts`, `raceQuests.ts`, `diplomacy.ts`, `caravans.ts`, `skirmish.ts`, `travellers.ts`, `gods.ts`, `blessings.ts`, `godTrials.ts`, `godTrialList.ts`, `migrate7.ts`. Client: `art/arch/` (nhà từng tộc), `ui/map/`, `ui/peoples.ts`, `ui/faith.ts`, `game/trialOverlay.ts`.
- File thế giới bản 8, `MAPGEN_VERSION` 5: lưới 768 × 2048. Thế giới bản 7 được chuyển (giữ nhân vật, nhà, nội thất; mất bản đồ đã khám phá, cột dịch chuyển, nhiệm vụ phụ, thưởng ổ chưa nhận, quan hệ NPC; công trình ngoài trời hoàn 100%), bản sao ở `backups/pre-v8-*`. Bản cũ hơn 7 (server thật đang ở bản 5) vẫn tạo thế giới mới. Lần đổi định dạng sau phải thêm `MIGRATIONS[8]` và không sửa `migrate7.ts`.
- `welcome.terrain` ngoài trời chỉ có các hàng của tầng người nhận (`welcome.layer`); địa điểm, NPC, ổ cũng chỉ của tầng đó. Id cây, đá chỉ sống trong một lần chạy server.
- Do tôi (Claude) tự chọn, người dùng chưa duyệt: nhân vật cũ được chọn tộc lại một lần; phím `,` (Các tộc), `.` (Đức tin); mọi con số ngoại giao (căng thẳng 30–60 lúc đầu, giao tranh ở 100, đình chiến 3 ngày) và thần (ơn thần, 24 thử thách, phong ấn 120 / 40 / 20, Đèn Đầu Tiên cấp 60); đòn của quái thử thách trừ 10% máu tối đa bất kể đồ đang mặc.
- Hạn chế: đoàn buôn và giao tranh đang chạy không lưu qua khởi động lại; người trong đoàn buôn đi xuyên vật cản; thủ phủ quê thiếu dịch vụ của NPC đang đi xa; chưa thử điện thoại thật; 24 thử thách mới được bot chơi, chưa có người chơi thật.
- Ảnh: `docs/PORTRAITS.md` có thêm 119 nhân vật các tộc, `docs/ART.md` có tên file nhà và cảnh của từng tộc; chưa có ảnh thì dùng hình vẽ.

**Tối ưu hiệu năng (giai đoạn 11):** việc kế tiếp, nguyên văn ở `docs/OPTIMIZATION_SPEC.md` (người dùng: "when we finish all of those"). Từ 10:55 ngày 2026-12-23 người dùng yêu cầu làm lần lượt từng phần, không chạy nhiều agent.

**Tối ưu, tải thế giới theo mảnh (giai đoạn 11): xong, đã kiểm tra ngày 2026-12-25; đã push lên `ether`; CHƯA lên server thật.**
- Kiến trúc, cấu hình, số đo trước và sau: `docs/STREAMING.md`; hằng số ở `shared/streaming.ts`. File thế giới không đổi. Giao thức đổi (client game nối `?lean=1`), nên server và client phải lên cùng lúc, mọi người F5.
- Quy tắc khi sửa: thêm trường vào `PlayerState`, `MonsterState`, `NpcLive`, `SelfState` thì tự được gửi khi thay đổi; ảnh vẽ sẵn mới phải đi qua `paintClock` và `bake()`; công trình của người khác ở xa thì client không biết.
- Kiểm tra: typecheck, 42 bộ test-* (mới: test-streaming), check-emoji, smoke đủ 15 phần, thử tải 25 người, Chrome headless (ra vào nhà 25 lần, 24 lần dịch chuyển, bản đồ lớn, nối lại, khởi động lại server, cỡ điện thoại).
- Hạn chế: CPU và bộ nhớ server không giảm; chưa thử điện thoại thật. Smoke đôi khi hỏng vì bot bị quái giết; test-gods thỉnh thoảng hỏng một bước, có từ trước.

**Diện mạo nhân vật, tủ đồ, NPC đa dạng, hiệu ứng phép nhẹ, xác sống 3D: xong, đã kiểm tra ngày 2026-12-25; đã push lên `ether`; ĐÃ LÊN SERVER THẬT lúc 16:42 cùng ngày (bản sao `data/backups/manual-pre-looks-*`).**
- Contract: `shared/appearance.ts`, `npcLooks.ts`. Client: `game/art/{face,hair,fashion,figure,monsterFigure}.ts`, `game/vfxPics.ts`, `ui/looks.ts`. Công cụ dựng hình 3D: `tools/figures/` (có `npm install` riêng). File thế giới không đổi bản. NPC đang có đổi diện mạo sau khi cập nhật.
- Hình xác sống (`client/src/figures/monsters/zombie.webp`, `.json`): người dùng đồng ý đưa vào repo công khai dù chưa rõ giấy phép mô hình; thiếu file thì game vẽ bằng code.
- Kiểm tra: typecheck, 44 bộ test-*, check-emoji, smoke đủ 15 phần, Chrome headless (tạo nhân vật, tủ đồ, xác sống ngày đêm). Khoảng 30 quái cùng lúc: 98 hình/giây; thủ phủ 74–86 hình/giây trong lúc máy còn chạy việc khác (trước 96–100).
- Hạn chế: nhân vật và NPC vẫn vẽ bằng code (tạm); nhân vật 3D mới có mẫu thử nữ, tộc Người; chưa thử điện thoại thật.

**ĐÃ LÊN SERVER THẬT lúc 14:12 ngày 2026-12-25 (commit `ad8bf89`), người dùng đồng ý:** mọi giai đoạn 1–11. Thế giới bản 7 (ngày 17, 4 nhân vật, 3 nhà) chuyển sang bản 8 không lỗi. Bản sao: `data/backups/manual-pre-v8-{world,config,accounts}-*.json` và `pre-v8-20261225-141213-887.json`. Các dòng "CHƯA lên server thật" ở trên là trạng thái lúc viết.

**Việc tiếp theo:** chờ người dùng vừa chơi vừa thử và góp ý cân bằng (giá cửa hàng, chi phí nâng cấp, thể lực 60 giây, màn sương, hàng rào nhỏ, chúa ổ).

## Kiến trúc

- npm workspaces:
  - `server`: Node 24 + tsx + `ws`.
  - `client`: Vite + Canvas 2D + DOM, không framework.
  - `shared/`: hợp đồng chung, import bằng đường dẫn tương đối `../../shared/index`.
- `shared/protocol.ts` là hợp đồng client ↔ server. Quy trình bắt buộc: sửa `shared/` trước, sau đó server và client làm theo.
- Server là nguồn sự thật: tick 20 Hz, snapshot 10 Hz. Client dự đoán di chuyển bằng `shared/collision.ts`.
- Nhiều bản đồ (từ khi có hầm ngục):
  - Người chơi trong hầm có `Player.dungeon`. Quái của mỗi tầng nằm trong Map riêng của tầng (`Monster.zone`), không nằm trong `game.monsters`.
  - `worldPlayers()` chỉ trả người ngoài thế giới; `allPlayers()` trả mọi người. `sendNear` nhận thêm zone.
  - Đổi bản đồ thì server gửi `welcome` mới; client dựng lại `Game` mỗi lần nhận welcome.
- Kết nối:
  - REST `POST /api/login`;
  - WebSocket `/ws?token=`;
  - mã đóng kết nối: 4001 token sai, 4002 bị kick, 4003 đăng nhập nơi khác.
- Lưu JSON trong `data/` (ghi atomic, có backup):
  - `data/` nằm trong `.gitignore`, chứa mật khẩu admin, tài khoản, thế giới, config. Không bao giờ commit.
  - Mật khẩu admin nằm ở `data/admin-password.txt` và được in ra console ở lần chạy đầu.
- Biến môi trường:
  - server: `PORT` (mặc định 3000), `DATA_DIR`, `ADMIN_PASSWORD` (chỉ dùng khi tạo admin lần đầu), `CLIENT_DIST` (thư mục client đã build để phục vụ);
  - Vite dev: `GAME_PORT`, `VITE_PORT`.
- Ngày/đêm chỉnh trong `data/config.json`: `daySeconds` 780, `nightSeconds` 420, `bloodMoonEvery` 3. Sửa xong cần khởi động lại server.

## Lệnh

```bash
npm install
run-local.bat             # bấm đúp: build client vào data-local/client-dist, server :3100 phục vụ trang + /api + /ws cùng cổng (tunnel / forward cổng 3100 cho người ngoài chơi thử); dữ liệu riêng data-local/, không đụng server thật; mật khẩu admin local đọc từ data-local/local-admin-password.txt (không commit). Sửa client phải chạy lại
run-local.bat dev         # chạy để code: server :3100 + Vite :3000 tự nạp lại (trùng cổng 3000 với server thật nếu bật cùng máy)
npm run dev               # dev: server :3000 + Vite :5173 (trùng cổng và data/ của server thật)
npm run build             # build client vào client/dist
npm start                 # server phục vụ client/dist trên :3000
npm run typecheck         # server + client
npm run smoke -w server   # smoke test headless (cổng 3999, data tạm)
npm run test-world -w server  # test bản đồ, vùng, ổ quái, rương báu (không cần server, ~3 giây)
npm run test-rules -w server  # test màn sương, ổ quái + Chúa ổ, vùng an toàn ngày 1–2, cung (không cần server, <1 giây)
npm run test-house -w server; npm run test-rooms -w server   # nhà, phòng, nội thất, NPC trong nhà
npm run test-streaming -w server  # tải theo mảnh, snapshot phần thay đổi, quái ngủ
npm run test-dungeon -w server  # test hầm ngục + trang bị (không cần server, ~1 giây; thêm seed: npx tsx scripts/test-dungeon.ts 1 2 3)
npm run class-doc -w server     # ghi lại docs/CLASSES.md từ shared/class
npm run class-balance -w server # bảng sát thương từng lớp
npm run check-emoji -w server   # báo emoji Windows 10 không vẽ được (Emoji 13+, hiện thành ô vuông); chỉ dùng emoji ≤ 12.0
```

## Quy tắc làm việc

- Khi server thật đang chạy cho mọi người (cổng 3000, `data/`):
  - Không bind cổng 3000. Không đọc hay ghi `data/`.
  - Không `npm run build`, vì nó ghi đè `client/dist` mà server thật đang phục vụ.
  - Test bằng `PORT=39xx`, `DATA_DIR` tạm, và `CLIENT_DIST` tạm (`npx vite build --outDir <tmp>`).
  - Server chạy bằng `tsx` không watch, nên sửa code không ảnh hưởng tiến trình đang chạy.
  - Khởi động lại server thật làm mọi người bị ngắt kết nối: luôn hỏi người dùng trước.
- Chỉ dừng tiến trình do chính mình khởi động.
- Chrome headless khi test: luôn dùng `--remote-debugging-port=0` rồi đọc file `DevToolsActivePort`. Cổng cố định từng chiếm nhầm trình duyệt của một phiên Claude khác.
- Cách làm người dùng thích:
  1. Viết hợp đồng `shared/` trước.
  2. Chạy song song nhiều agent (BE, FE, có thể thêm), chia rõ file nào agent nào sở hữu.
  3. Tự ghép và kiểm tra: typecheck, smoke, Chrome headless.
  4. Báo người dùng, chờ đồng ý rồi mới đưa lên server thật.
- Mỗi lần cập nhật: thêm mục mới ở đầu `CHANGELOG.md` (người chơi đọc, viết ngắn, tiếng Việt).
- Git:
  - Chỉ commit khi người dùng yêu cầu. Đẩy lên nhánh `ether` (không đẩy `main`, người dùng yêu cầu ngày 2026-12-18).
  - Không commit `data/`, `client/dist`, `node_modules`.
  - Trước khi commit, quét để chắc không có mật khẩu trong file.

## Vận hành

- Tạo tài khoản: người chơi tự tạo ở màn đăng nhập (từ 2026-12-18), hoặc ⚙ Admin → Tạo tài khoản. Có nút 🎲 tạo mật khẩu ngẫu nhiên và 📋 chép thông tin để gửi người chơi.
- Đổi biệt danh và đặt lại mật khẩu cũng ở ⚙ Admin.
- Người chơi vào bằng địa chỉ LAN của máy host, cổng 3000. Console của server in sẵn địa chỉ LAN.
- Đưa bản mới lên server thật (chỉ khi người dùng đồng ý, vì ai đang chơi cũng bị ngắt):
  1. Chạy đủ test (typecheck, smoke, test-world, test-rules).
  2. Báo trước trong chat game. Admin bấm "Lưu ngay", hoặc gửi `{ t: 'admin', cmd: 'save' }` qua WebSocket.
  3. Tắt server cũ: đóng cửa sổ "SERVER THAT cong 3000 …" (server nhận SIGHUP, tự lưu), hoặc dừng cả cây tiến trình của cửa sổ đó.
  4. Chép `data/world.json` và `data/config.json` vào `data/backups/manual-…`.
  5. `npm run build`, rồi mở lại cửa sổ PowerShell thu nhỏ cùng tiêu đề, chạy `npm start 2>&1 | Tee-Object -FilePath data\server-console.log`.
  6. Chờ log in "World OPENED by server start" (từ 2026-12-18 thế giới tự mở; bản cũ in "World is CLOSED" và cần admin mở).
- Một script đăng nhập bằng tài khoản admin sẽ thay phiên admin đang chơi trên trình duyệt (mã 4003). Người dùng chơi bằng admin thì phải vào lại.
- Reset thế giới (chơi lại từ ngày 1, giữ tài khoản): từ khi có nút (server đã chạy bản có `resetWorld`), admin vào ⚙ Admin → "Reset thế giới", gõ RESET, bấm nút; không cần tắt server. Cách làm tay (server cũ, hoặc nút hỏng): như các bước đưa bản mới lên, nhưng ở bước 4 CHUYỂN `data/world.json` vào `data/backups/` thay vì chép. Muốn bản đồ mới thì đổi `seed` trong `data/config.json`. Tài khoản nằm ở `data/accounts.json` nên không mất; cấp, đồ, nhà, thị trấn, chợ nằm trong `world.json` nên mất hết.
