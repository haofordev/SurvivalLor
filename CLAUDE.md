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
- Repo: `git@github.com:haofordev/SurvivalLor.git`, chỉ một nhánh `main`. SSH đã cài trên máy người dùng; dùng git identity global của họ.

## Quyết định đã chốt với người dùng

- Mọi người chơi bằng web. Có một server, một tài khoản admin. Thế giới ĐÓNG cho tới khi admin đăng nhập và bấm "Mở thế giới". Tùy chọn tự đóng khi admin thoát có sẵn, mặc định tắt.
- Phong cách game sinh tồn trên Steam, gồm:
  - thiên phú;
  - kênh mua bán, trao đổi;
  - nhà, thị trấn;
  - thủ thành chống quái;
  - ngày/đêm kịch tính "như trong phim".
- Không có tự đăng ký, chỉ đăng nhập:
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

**Việc tiếp theo:** chờ người dùng vừa chơi vừa thử và góp ý cân bằng (giá cửa hàng, chi phí nâng cấp, thể lực 60 giây, màn sương, hàng rào nhỏ, chúa ổ).

## Kiến trúc

- npm workspaces:
  - `server`: Node 24 + tsx + `ws`.
  - `client`: Vite + Canvas 2D + DOM, không framework.
  - `shared/`: hợp đồng chung, import bằng đường dẫn tương đối `../../shared/index`.
- `shared/protocol.ts` là hợp đồng client ↔ server. Quy trình bắt buộc: sửa `shared/` trước, sau đó server và client làm theo.
- Server là nguồn sự thật: tick 20 Hz, snapshot 10 Hz. Client dự đoán di chuyển bằng `shared/collision.ts`.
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
run-local.bat             # bấm đúp: chạy ở máy này để code/thử, server :3100 + Vite :5174, dữ liệu riêng data-local/, không đụng server thật
npm run dev               # dev: server :3000 + Vite :5173 (trùng cổng và data/ của server thật)
npm run build             # build client vào client/dist
npm start                 # server phục vụ client/dist trên :3000
npm run typecheck         # server + client
npm run smoke -w server   # smoke test headless (cổng 3999, data tạm)
npm run test-world -w server  # test bản đồ, vùng, ổ quái, rương báu (không cần server, ~3 giây)
npm run test-rules -w server  # test màn sương, ổ quái + Chúa ổ, vùng an toàn ngày 1–2, cung (không cần server, <1 giây)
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
- Git:
  - Chỉ commit khi người dùng yêu cầu. Đẩy lên `main`.
  - Không commit `data/`, `client/dist`, `node_modules`.
  - Trước khi commit, quét để chắc không có mật khẩu trong file.

## Vận hành

- Tạo tài khoản: ⚙ Admin → Tạo tài khoản. Có nút 🎲 tạo mật khẩu ngẫu nhiên và 📋 chép thông tin để gửi người chơi.
- Đổi biệt danh và đặt lại mật khẩu cũng ở ⚙ Admin.
- Người chơi vào bằng địa chỉ LAN của máy host, cổng 3000. Console của server in sẵn địa chỉ LAN.
- Đưa bản mới lên server thật (chỉ khi người dùng đồng ý, vì ai đang chơi cũng bị ngắt):
  1. Chạy đủ test (typecheck, smoke, test-world, test-rules).
  2. Báo trước trong chat game. Admin bấm "Lưu ngay", hoặc gửi `{ t: 'admin', cmd: 'save' }` qua WebSocket.
  3. Tắt server cũ: đóng cửa sổ "SERVER THAT cong 3000 …" (server nhận SIGHUP, tự lưu), hoặc dừng cả cây tiến trình của cửa sổ đó.
  4. Chép `data/world.json` và `data/config.json` vào `data/backups/manual-…`.
  5. `npm run build`, rồi mở lại cửa sổ PowerShell thu nhỏ cùng tiêu đề, chạy `npm start 2>&1 | Tee-Object -FilePath data\server-console.log`.
  6. Chờ log in "World is CLOSED", rồi admin đăng nhập và mở thế giới (nếu trước đó đang mở).
- Một script đăng nhập bằng tài khoản admin sẽ thay phiên admin đang chơi trên trình duyệt (mã 4003). Người dùng chơi bằng admin thì phải vào lại.
- Reset thế giới (chơi lại từ ngày 1, giữ tài khoản): từ khi có nút (server đã chạy bản có `resetWorld`), admin vào ⚙ Admin → "Reset thế giới", gõ RESET, bấm nút; không cần tắt server. Cách làm tay (server cũ, hoặc nút hỏng): như các bước đưa bản mới lên, nhưng ở bước 4 CHUYỂN `data/world.json` vào `data/backups/` thay vì chép. Muốn bản đồ mới thì đổi `seed` trong `data/config.json`. Tài khoản nằm ở `data/accounts.json` nên không mất; cấp, đồ, nhà, thị trấn, chợ nằm trong `world.json` nên mất hết.
