# Wood Survival Online

Game sinh tồn nhiều người chơi trên trình duyệt: chặt cây, đập đá, chế tạo, xây nhà, chống quái vật ban đêm.
Có 1 server và 1 tài khoản admin. Thế giới đóng cho tới khi admin đăng nhập và bấm **Mở thế giới**.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `shared/` | Giao thức mạng, dữ liệu game (vật phẩm, công thức, công trình, quái), va chạm, ngày/đêm. Server và client dùng chung |
| `server/` | Node.js + TypeScript + WebSocket. Server quyết định mọi kết quả và lưu thế giới |
| `client/` | Giao diện web: TypeScript + Canvas + Vite |
| `data/` | Dữ liệu lúc chạy: tài khoản, thế giới, backup. Tự tạo khi chạy lần đầu |

Muốn chỉnh độ cân bằng (máu quái, giá xây, công thức…) thì sửa `shared/data.ts`.

## Chạy khi đang phát triển

```bash
npm install
npm run dev
```

- Mở http://localhost:5173
- Lần chạy đầu, cửa sổ console in ra **mật khẩu admin**. Mật khẩu này cũng được ghi vào `data/admin-password.txt`.
- Đăng nhập bằng `admin`, rồi bấm **Mở thế giới**.
- Không có tự đăng ký. Admin tạo tài khoản trong bảng ⚙ Admin, mục **Tạo tài khoản** (tên đăng nhập, mật khẩu, biệt danh), rồi gửi tên và mật khẩu cho người chơi.
- Cũng trong bảng Admin: **Đổi biệt danh** và **Đặt lại mật khẩu** khi ai đó quên.
- Người chơi tự đổi biệt danh bằng lệnh `/nick <biệt danh>` trong ô chat. Gõ `/nick` không kèm gì để xóa biệt danh.

## Chạy cho mọi người chơi

```bash
npm run build
npm start
```

- Cả game chạy trên một cổng: http://<IP-máy-chủ>:3000
- Đồng nghiệp cùng mạng LAN mở link đó là chơi được. Có thể phải mở cổng 3000 trên Windows Firewall.
- Biến môi trường:
  - `PORT`: cổng, mặc định 3000.
  - `DATA_DIR`: nơi lưu dữ liệu, mặc định `data/`.
  - `ADMIN_PASSWORD`: chỉ dùng khi tạo admin lần đầu.

## Kiểm tra

```bash
npm run typecheck
npm run smoke -w server
```

`smoke` tự bật một server tạm và chạy thử: đăng nhập, mở thế giới, đi lại, chặt cây, lưu, khởi động lại.

## Lưu ý

Project đang nằm trong OneDrive. OneDrive sẽ đồng bộ cả `node_modules` và file save. Nếu thấy chậm hoặc lỗi ghi file, có hai cách:
- Đặt `DATA_DIR` ra ngoài OneDrive.
- Chuyển cả project ra ngoài OneDrive, ví dụ `C:\dev\wood-survival`.

## Phím điều khiển

| Phím | Việc |
|---|---|
| WASD | Di chuyển |
| Chuột trái / giữ Space | Chặt, đập, đánh |
| 1–6, F | Chọn ô hotbar, ăn/dùng |
| E / chuột phải | Mở rương, nhà chính |
| I · C · B | Túi đồ · Chế tạo · Xây dựng (X: phá dỡ) |
| T · G · M | Thiên phú · Thành · Chợ |
| Enter | Chat. Tab trong ô chat đổi kênh: Tất cả / Chợ / Thành |
| H | Hướng dẫn |

Admin mở **⚙ Admin** để làm các việc:
- Mở hoặc đóng thế giới, lưu thế giới.
- Kick người chơi, chuyển ngày/đêm.
- Gọi Đêm trăng máu, gọi boss, tặng đồ.

## Lộ trình

- **Đợt 1 (xong):** đăng nhập, admin mở/đóng thế giới, đi lại, chat, ngày/đêm, thu thập, túi đồ, chế tạo, xây dựng, quái ban đêm, tự lưu.
- **Đợt 2 (xong):** cấp độ + 13 thiên phú, nhà chính 5 cấp có lãnh địa, rương, tháp canh, thành (nhóm cùng xây), chợ + kênh Chợ + tiền Xu, Đêm trăng máu (3 đêm 1 lần, quái tấn công nhà chính), boss Hộ vệ cổ đại.
- **Đợt 3:** mất đồ khi chết, PvP tùy chọn, nghề nghiệp, thêm vùng đất, dungeon, đưa lên VPS (Docker + HTTPS).
