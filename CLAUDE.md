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

## Trạng thái

- Phase 1 xong và đã chạy thật: thu thập, chế tạo, xây dựng, ngày/đêm, đói/thể lực, chat, admin.
- Phase 2 xong và đã chạy thật: XP/cấp/thiên phú, chợ có escrow, rương, nhà chính + lãnh địa, thị trấn, Đêm trăng máu, boss Hộ vệ cổ đại, tháp canh.
- Thêm biệt danh, bỏ đăng ký, admin tạo tài khoản: xong và đã chạy thật.
- Phase 3 / protocol v3: ĐANG LÀM DỞ. Dừng lúc 17:35 ngày 2026-12-16, người dùng về nhà và làm tiếp buổi tối. Chi tiết ở mục "Đang dở" ngay dưới.

### Đang dở: v3 (ghi lúc dừng, 2026-12-16 17:35)

Làm tiếp từ đây. Code v3 đã commit lên `main` dù chưa test xong (người dùng yêu cầu đẩy để làm tiếp ở máy khác).

**Tình trạng lúc dừng:**
- **Hợp đồng `shared/`:**
  - protocol.ts v3;
  - house.ts;
  - data.ts: CORE_LEVELS 10 cấp, BIOMES, TREASURES, STORY 14 nhiệm vụ;
  - progression.ts: monsterScale, houseHitDamage, thiên phú bẩm sinh, talent effects đổi tên;
  - constants.ts: khối v3, MAP 192;
  - types.ts: Terrain.Rocky, BiomeId, TreasureTier.
- **Typecheck:** `npm run typecheck` sạch cả server và client.
- **Server v3 KHỞI ĐỘNG ĐƯỢC:** tạo thế giới 192×192, 19 chỗ đặt nhà theo vùng, 6 ổ quái, 32 rương báu (16 gỗ cũ, 10 sắt, 6 cổ vật).
- **CHƯA chạy:**
  - smoke test đầy đủ;
  - kiểm thử client với server thật v3. Client mới chỉ thử với server giả lập.
- **Client (xong, typecheck sạch, đã chụp ảnh với server giả lập):**
  - bỏ chế độ xây;
  - bảng Nhà (`client/src/ui/house.ts`): sửa / gia cố / nâng cấp / kho / vùng; phím R sửa nhanh;
  - vẽ hàng rào, 5 kiểu nhà, thanh giáp, ổ quái;
  - vòng an toàn ngày 1–2 và viền đỏ cảnh báo;
  - đồng hồ đếm ngược trời tối;
  - thẻ nhiệm vụ;
  - thiên phú bẩm sinh;
  - setDay trong bảng Admin;
  - minimap và bản đồ toàn màn hình M (`client/src/ui/minimap.ts`); Chợ chuyển sang phím K;
  - rương báu và thanh mở rương (`client/src/game/treasures.ts`).
- **Server (gần xong, CHƯA kiểm chứng):**
  - `houses.ts`: cấp nhà, hàng rào, giáp, nâng cấp / gia cố / sửa, kho;
  - `nests.ts`: quái canh ổ;
  - `story.ts`: nhiệm vụ;
  - `beats.ts`: thông báo chiều tối / bình minh, quái săn ngày 1–2;
  - `sites.ts`, `mapgen.ts`: chỗ đặt nhà, vùng tài nguyên, ổ quái;
  - `treasures.ts`: rương báu;
  - các file cũ đã sửa theo v3.
- **Test:**
  - `server/scripts/smoke-phase2.ts` đã bị xóa.
  - `server/scripts/smoke.ts` và `smoke-v3.ts` đang được viết lại, chưa chạy hết.
  - Agent BE-world đang viết thêm test riêng cho bản đồ và rương thì bị dừng; file đó chưa có.

**Việc còn lại, theo thứ tự:**
1. `npm run typecheck`, rồi `npm run smoke -w server`. Sửa smoke cho hết lỗi; phần v3 ở `server/scripts/smoke-v3.ts`, cần nối vào script `smoke` nếu chưa nối.
2. Viết hoặc chạy test bản đồ và rương báu:
   - các chỗ đặt nhà cách nhau ≥ 40 ô;
   - mỗi vùng có đúng loại tài nguyên chính;
   - rương chỉ hiện trong 6 ô, mở được, có đồ, biến mất rồi xuất hiện lại.
3. Chạy thử end-to-end bằng Chrome headless với server v3 thật (cổng 39xx, DATA_DIR tạm, `CLIENT_DIST` tạm build bằng `npx vite build --outDir <tmp>`). Kiểm tra:
   - vào game được cấp nhà, thiên phú bẩm sinh và banner;
   - hàng rào mất `ngày` giáp mỗi đòn, vỡ ở 0, sửa bằng R;
   - nâng cấp, gia cố;
   - nhiệm vụ chạy;
   - vùng ổ quái ngày 1–2;
   - minimap;
   - mở rương;
   - chợ phím K.
   Trên máy cũ có sẵn script thử: thư mục scratchpad `live-v3.mjs`, `mock-v3.mjs`, `fe-map/`. Đó là thư mục tạm, máy khác không có.
4. Đối chiếu số liệu thực tế với `docs/GAME_RULES.md`, sửa các chỗ (v3) cho khớp code.
5. Hỏi người dùng rồi mới đưa lên server thật:
   - dừng server, chuyển `data/world.json` vào `data/backups/` (XÓA thế giới, GIỮ `data/accounts.json`);
   - `npm run build`, `npm start`;
   - báo mọi người vào lại.
6. Cập nhật mục Trạng thái này, commit và push.

**Lưu ý vận hành:**
- Server thật trên máy host lúc dừng vẫn chạy bản v2, đã nạp vào bộ nhớ, nên mọi người vẫn chơi được, và `client/dist` vẫn là bản build v2.
- Nhưng code trên đĩa giờ là v3. Nếu server thật bị khởi động lại (tắt máy, `npm start`), nó sẽ chạy server v3 với client v2 cũ và thế giới v2 cũ: KHÔNG khớp. Phải làm đủ bước 5, hoặc quay về commit `d63a37a` để chạy lại bản v2.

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
npm run dev               # dev: server :3000 + Vite :5173
npm run build             # build client vào client/dist
npm start                 # server phục vụ client/dist trên :3000
npm run typecheck         # server + client
npm run smoke -w server   # smoke test headless (cổng 3999, data tạm)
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
