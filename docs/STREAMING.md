# Tải thế giới theo mảnh và hiệu năng

Giai đoạn 11 (2026-12-25), theo yêu cầu ở `OPTIMIZATION_SPEC.md`. Số liệu chỉnh được nằm ở một chỗ: `shared/streaming.ts`. File thế giới không đổi (vẫn bản 8), hình vẽ và luật chơi không đổi.

## Cái gì được gửi

| Thứ | Mảnh | Khi nào | Bỏ đi khi nào |
|---|---|---|---|
| Mặt đất | 32 × 32 ô | 3 mảnh quanh người chơi; phần đã khám phá khi mở bản đồ lớn | giữ hết phiên kết nối (1 lần gửi mỗi mảnh) |
| Cây, đá, công trình của người khác | 16 × 16 ô | 3 mảnh quanh người chơi | xa hơn 5 mảnh |
| Nhà, công trình của mình | | luôn có | không |
| Người, quái, NPC, vật triệu hồi | | trong tầm nhìn, 10 lần/giây, chỉ phần thay đổi; xa hơn 26 ô thì 5 lần/giây | ra khỏi tầm |

- Client game nối với `?lean=1`. Không có tham số đó (test, công cụ) thì server gửi đủ như cũ. Mã: `server/src/nodestream.ts`, `snapshots.ts`; client: `net/socket.ts`, `game/groundStore.ts`.
- Tin lớn hơn 6.000 byte được nén.
- Người chơi bị nghẽn mạng (trên 400 KB chưa gửi) thì bỏ qua snapshot tới khi kịp.
- Dịch chuyển: server gửi mảnh ở nơi đến trước, rồi mới báo vị trí mới.

## Cái gì được tính

- Quái cách mọi người chơi hơn 45 ô thì "ngủ": nghĩ 1 trên 4 bước, cộng dồn thời gian; dậy ở 40 ô. Boss không ngủ.
- Khu dân cư không có ai gần chỉ theo lịch, mỗi giây một lần. Tầng hầm và phòng không có người thì dừng.
- Tìm quái quanh một điểm dùng lưới 8 ô (`server/src/spatial.ts`, `game.monsters.within(x, y, r)`).
- Mọi thứ vẫn nằm trong bộ nhớ server và được lưu như cũ; "ngủ" hay "bỏ đi" chỉ là không tính hoặc không gửi.

## Cái gì được vẽ

- Chỉ ô trong khung nhìn. Mặt đất, vách núi, hình nhà, cây được vẽ sẵn thành ảnh rồi dùng lại; bộ nhớ ảnh có giới hạn.
- `game/paintClock.ts`: mỗi khung hình chỉ được vẽ ảnh mới trong 6 ms (60 ms sau màn mờ khi vừa tới nơi). `bake()` bắt trình duyệt vẽ xong ngay, nếu không việc dồn lại ở card đồ họa và gây khựng.
- Màn mờ khi đổi bản đồ hay dịch chuyển xa chờ tới khi vẽ xong cảnh, tối đa 2,5 giây.
- Dưới nước: lưới ánh sáng là 32 ảnh lặp lại, không vẽ từng nét mỗi khung hình.

## Bảng đo (F9)

Admin bấm **F9** (hoặc đặt `localStorage.wso_debug = 1`): khung hình, lệnh vẽ, số thứ đang vẽ và đã nạp, bộ nhớ, băng thông, bước tính của server, quái đang ngủ, tìm đường. Sáu ô đánh dấu vẽ ranh giới mảnh, lưới, tầm nhìn, tầm quái, va chạm. Tắt thì không đo gì.

## Số đo trước và sau

Máy phát triển, card tích hợp Intel UHD 730, cửa sổ 1600 × 900. "Trước" là commit `3d840e5`.

| Client | Trước | Sau |
|---|---|---|
| Dưới nước, đứng yên / chạy | 34 / 32 fps | 99 / 98 fps |
| Các nơi khác, đứng yên | 98–100 fps | 98–100 fps |
| Lần khựng lâu nhất khi tới rừng | 673 ms | 156 ms, sau màn mờ |
| Lần khựng lâu nhất khi tới thành phố | 143 ms | 123 ms, sau màn mờ |
| Lần khựng lâu nhất khi chạy trong rừng | 96 ms | 20 ms |
| Dữ liệu chưa nén ở nhà / thành phố / 30 quái | 14,7 / 25,6 / 42 KB/giây | 2,3 / 1,7 / 17 KB/giây |
| Ra khỏi nhà | gửi lại 868 KB | chỉ gửi mảnh chưa có |
| 25 lần ra vào nhà rồi 24 lần dịch chuyển | chưa đo | bộ nhớ JS 40 → 43 → 48 MB; mỗi lần qua cửa khoảng 0,13 giây |

| Server, 25 người, 60 giây | Trước | Sau |
|---|---|---|
| Bước tính trung bình / p95 / p99 / lâu nhất | 5,4 / 15,2 / 28,0 / 85 ms | 5,3 / 13,2 / 18,8 / 86 ms |
| CPU (một nhân) | 17% | 19% |
| Bộ nhớ | 418 MB | 450 MB |
| Snapshot mỗi người | 97,6 KB/giây | 23,1 KB/giây |
| Tổng mỗi người | khoảng 114 KB/giây | khoảng 47 KB/giây |

Lợi ích chính của server là băng thông. CPU và bộ nhớ không giảm: thời gian đỡ được ở quái dùng vào việc so khác biệt và cắt mảnh.

## Còn chậm ở đâu

- Bước lâu nhất của server (khoảng 85 ms) là lúc chuyển sang đêm.
- Tới thành phố lần đầu mất khoảng 1,3 giây sau màn mờ, vì phải vẽ hình nhiều ngôi nhà.
- Vừa chạy vừa vào thành phố có lúc khựng 30 ms.
- Client giữ mặt đất đã nhận tới khi ngắt kết nối (mảng cố định cho cả bản đồ, chỉ điền phần đã nhận).
- Chưa đo trên điện thoại thật và với nhiều người chơi thật.

## Cách đo và kiểm tra

- `npm run test-streaming -w server`: mã hóa khác biệt, lưới tìm kiếm, đi khắp bản đồ, dịch chuyển qua mọi tầng, quái ngủ, lưu.
- `npm run load-test -w server -- <người> <giây>` (cổng 3945).
