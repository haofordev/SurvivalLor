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
- Phase 3 / protocol v3: ĐANG LÀM, bắt đầu 2026-12-16.
  - Hợp đồng đã viết trong `shared/`: protocol.ts (v3), house.ts, data.ts (CORE_LEVELS 10 cấp, BIOMES, TREASURES, STORY), progression.ts (monsterScale, houseHitDamage, thiên phú bẩm sinh), constants.ts (khối v3).
  - Server và client đang được làm theo hợp đồng đó.
  - Khi xong: typecheck, smoke test, chạy thử bằng Chrome headless, hỏi người dùng rồi mới khởi động lại server thật và xóa thế giới cũ.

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
