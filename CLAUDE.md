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
  - Ổ quái có quân canh cố định mỗi ngày (min(10, 4 + ngày)), giết hết thì boss Chúa ổ ra, hạ Chúa ổ là diệt ổ, ai góp ≥5% được xu + 1 mảnh cổ vật + XP. Quái ổ chết thì sáng hôm sau có lại; ổ bị diệt thì sáng hôm sau mọc lại mạnh hơn 50% mỗi lần (`nestPower`), thưởng tăng theo. (Ban đầu người dùng chọn "ổ hồi lại sau 30 phút", rồi đổi thành "hôm sau có lại, +50%".)
  - Cửa hàng NPC (phím B, ở đâu cũng dùng được): bán tài nguyên lấy xu, mua lại bằng một nửa giá bán.
  - Nâng cấp công cụ và vũ khí +1 đến +5 (mỗi cấp +20% sát thương, công cụ +1 sức thu thập); cấp lưu trong `Slot.lvl`.
  - Mọi vật phẩm cộng dồn tối đa 9999 mỗi ô (`STACK_MAX`).
  - Thể lực hồi chậm: tự hồi từ cạn tới đầy trong 60 giây (`STAMINA_FULL_REGEN_SEC`). Ăn hồi thể lực; uống nước ở sông hồ (F) hồi đầy; Bình nước 💧 mua ở cửa hàng.
  - Số liệu của ba mục trên ở `shared/shop.ts` và `docs/GAME_RULES.md` §6, §18.
- Chỉnh v3 lần 3, người dùng yêu cầu ngày 2026-12-17 (kèm ảnh chụp game ở zoom gần nhất; chi tiết ở `docs/GAME_RULES.md` §9, §22):
  - Vào game là zoom gần nhất (`ZOOM_DEFAULT = ZOOM_MAX` 1,6 trong `client/src/game/Game.ts`), "cho giống game hơn". Lăn chuột vẫn thu nhỏ được; mức zoom lưu ở localStorage `wso_zoom2` (đổi tên khóa để ai cũng bắt đầu ở mức gần một lần).
  - Quái đánh nhà có mũi tên đỏ "⚔ N m" ở mép màn hình chỉ hướng, và dấu ⚔▼ trên đầu khi thấy nó. Server gửi `MonsterState.raid` = id nhà quái đang nhắm (quái phá nhà, hoặc quái vừa húc rào trong `RAID_MARK_SEC` 6 giây).
  - Hàng rào nhỏ lại: bán kính cấp 1–10 là 3, 4, 4, 5, 5, 6, 6, 7, 7, 8 (trước: 4, 5, 6, 7, 8, 9, 10, 11, 12, 14). Vùng an toàn, tầm tháp, ánh sáng nhà tính theo bán kính nên cũng nhỏ theo. Nhà đang có trên server thật tự nhận bán kính mới khi khởi động lại.

## Trạng thái

- Phase 1 xong và đã chạy thật: thu thập, chế tạo, xây dựng, ngày/đêm, đói/thể lực, chat, admin.
- Phase 2 xong và đã chạy thật: XP/cấp/thiên phú, chợ có escrow, rương, nhà chính + lãnh địa, thị trấn, Đêm trăng máu, boss Hộ vệ cổ đại, tháp canh.
- Thêm biệt danh, bỏ đăng ký, admin tạo tài khoản: xong và đã chạy thật.
- Phase 3 / protocol v3: xong, đã test và ĐÃ LÊN SERVER THẬT lúc 08:49 ngày 2026-12-17 (thế giới mới, ngày 1, giữ tài khoản). Chi tiết ở mục ngay dưới.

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
- Thế giới đang ĐÓNG: admin phải đăng nhập và bấm "Mở thế giới".

**Chỉnh v3 lần 2 (màn sương, ổ quái có boss, vùng an toàn, cung 5): xong và đã kiểm tra ngày 2026-12-17, CHƯA lên server thật.**
- `npm run typecheck`, `npm run smoke -w server`, `npm run test-world -w server` sạch.
- `npm run test-rules -w server` (mới, `server/scripts/test-rules.ts`, không cần server, dưới 1 giây): 36/36 trên 3 seed.
- E2E Chrome headless với server thật cổng 3957 (data và client build tạm): ổ có Chúa ổ, ổ đã diệt, bản đồ M, huy hiệu màn sương khi ra ngoài rào ban đêm và tắt khi về; không lỗi console.
- Lưu ý khi đưa lên: các ổ trong thế giới đang chạy được cấp đủ quân theo ngày lúc server nạp; không cần xóa thế giới.

**Chỉnh v3 lần 3 (zoom gần, mũi tên quái đánh nhà, hàng rào nhỏ): xong và đã kiểm tra ngày 2026-12-17, CHƯA lên server thật.**
- `npm run typecheck`, `npm run smoke -w server`, `npm run test-world -w server` (178/178) sạch; `npm run test-rules -w server` 39/39 (thêm test `raid`).
- E2E Chrome headless cổng 3957: zoom mặc định 1,6, rào cấp 1 bán kính 3, đêm 1 mũi tên "⚔ 13 m" chỉ quái đang tới, dấu ⚔▼ khi nó đánh rào; không lỗi console.

**Việc tiếp theo:** hỏi người dùng có đưa bản chỉnh lần 2 và lần 3 lên server thật không (khởi động lại làm mọi người bị ngắt kết nối). Sau đó chờ góp ý cân bằng.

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
