# Nhân vật từ mô hình 3D

Đường đi: VRoid Studio → (Blender, nếu cần) → `tools/figures` tự tạo dáng và chụp 8 hướng → game ghép lớp, đổi màu, vẽ vũ khí.

Nhân vật chưa có mô hình vẫn do code vẽ. Bật xem thử: ☰ → 🖥️ Giao diện HUD → "Nhân vật dựng từ mô hình 3D (bản thử)".

## 1. Làm mô hình trong VRoid Studio

1. Tải VRoid Studio (miễn phí) ở vroid.com/en/studio. Tạo nhân vật nữ hoặc nam.
2. Chỉnh mặt, tóc, dáng, quần áo theo ý. Nên làm:
   - dáng người lớn, từ 22 tuổi;
   - trang phục phiêu lưu kín đáo: áo dài tay hoặc áo khoác ngắn, quần, giày cao cổ, đai lưng;
   - mảng màu lớn, viền rõ. Trong game nhân vật cao khoảng 120 điểm ảnh, họa tiết nhỏ sẽ mất;
   - tránh ống quần rất rộng và váy dài chạm đất, vì chạy trông xấu.
3. Bấm Export → Export as VRM. Bản VRM 0.0 hay 1.0 đều được.
4. Chép file vào `tools/figures/models/`, ví dụ `human_f.vrm`. File `.vrm` không đưa lên git.

Lưu cả file `.vroid` gốc để sửa về sau.

**Thêm tóc và quần áo:** mở lại đúng file `.vroid` của thân người, chỉ đổi tóc hoặc đồ (không đổi chiều cao, dáng), xuất thêm một file `.vrm`. Khai báo ở `parts`:

```json
"parts": [
  { "model": "human_f_hair3.vrm", "layers": { "hair.3": ["Hair"] } },
  { "model": "human_f_guard.vrm", "layers": { "outfit.guard": ["CLOTH"] } }
]
```

- `hair.<số>`: kiểu tóc theo số thứ tự ở màn tạo nhân vật (từ 0).
- `outfit.<tên>`: nghề của NPC (`guard`, `farmer`, `smith`…), lớp nhân vật, hoặc kiểu cắt (`tunic`, `coat`, `gown`, `noble`, `wrap`, `leaf`, `shell`, `shroud`). NPC chỉ dùng mô hình 3D khi có đồ cho nghề hoặc kiểu cắt của họ.
- Nhóm màu 4 (vải chính) và 5 (viền) trong `mask` nhận màu quần áo của từng người, nên một bộ dùng được cho nhiều NPC.

**Giấy phép:** mô hình tự làm thì dùng tự do. Mẫu có sẵn của VRoid (AvatarSample_A, B, C, VRoidPreset) không được dùng làm dữ liệu cho màn tạo nhân vật, nên không đưa vào game.

## 2. Blender (không bắt buộc)

Dùng khi cần sừng, đuôi, cánh, giáp. Cài add-on "VRM Add-on for Blender", mở file `.vrm`, gắn vật thể mới vào xương có sẵn, đặt tên vật liệu riêng (ví dụ `Horns`), rồi xuất lại `.vrm`.

Lamia, Slime và các thân không phải người cần mô hình và bộ dáng riêng. Công cụ hiện chỉ chạy với khung xương người.

## 3. Mô tả nhân vật

Tạo `tools/figures/models/human_f.json`:

```json
{
  "name": "human_f",
  "race": "human",
  "body": "f",
  "model": "human_f.vrm",
  "ppu": 110,
  "rig": { "height": 1.25, "head": 1.2, "hands": 1.2 },
  "layers": { "body": ["Body", "Face", "Eye"], "hair": ["Hair"], "outfit": ["CLOTH"] },
  "mask": { "HAIR": 2, "SKIN": 1, "EyeIris": 3 }
}
```

| Trường | Nghĩa |
|---|---|
| `name` | `<tộc>_<m hoặc f>`, cũng là tên thư mục hình |
| `height` | chiều cao tính bằng ô (hình vẽ bằng code: 1,06) |
| `head`, `hands` | phóng to đầu, bàn tay cho dễ thấy ở cỡ game; đầu quá 1,3 trông như trẻ con |
| `layers` | mỗi lớp gồm các vật liệu có tên chứa chữ này; vật liệu không khớp vào lớp đầu |
| `mask` | nhóm màu đổi được: 1 da, 2 tóc, 3 mắt, 4 vải chính, 5 viền |
| `placeholder` | `true` nếu chỉ là mẫu tạm |

Tên vật liệu được in ra khi chạy.

## 4. Xuất hình

```bash
cd tools/figures
npm install                            # lần đầu, thư mục riêng, cần Google Chrome
node render.mjs models/human_f.json    # khoảng 1,5 phút, ghi vào client/src/figures/human_f/
node render.mjs models/human_f.json none one   # chỉ vài bộ dáng, để xem nhanh
```

- Dáng lấy từ `poseOf` trong `client/src/game/art/human.ts`, nên đi, chạy, đánh, lộn né, dùng phép khớp thời gian với luật chơi. Sửa dáng ở đó thì phải xuất lại.
- Danh sách bộ dáng: `tools/figures/jobs.mjs`. Game chọn bộ dáng theo vũ khí bằng `stanceOf` trong `client/src/game/art/figure.ts`; hai nơi phải cùng tên.
- Mỗi lớp mỗi bộ dáng có hai file: `.c.webp` là màu, `.d.webp` là độ sâu (đỏ) và nhóm màu (xanh lá), nén không mất dữ liệu. Không sửa tay file `.d.webp`.
- Trình duyệt chỉ tải bộ dáng đang cần, trong lúc chờ thì vẽ bằng code.

## 5. Quái từ một khối 3D không có xương

`tools/figures/monster.mjs` nhận một file .glb chỉ có một khối tĩnh (kiểu tải trên mạng hoặc do AI tạo) và tự gắn xương:

1. Tạo `tools/figures/models/<loại quái>.json` (mẫu: `zombie.json`): chỗ bắt đầu, chỗ kết thúc và độ dày của 16 xương, vị trí mắt, chiều cao theo ô. Tọa độ: chân ở 0, y hướng lên, mặt nhìn về +z, bên phải của quái là −x.
2. Xem thử: `MODEL=<đường dẫn .glb> node monster.mjs models/zombie.json look xem.jpg '[["move",0,1],["wind",2,2]]'`.
3. Xuất: `MODEL=<đường dẫn .glb> node monster.mjs models/zombie.json` → `client/src/figures/monsters/<loại quái>.webp` + `.json` (xác sống: 0,8 MB, khoảng 7 giây).

- Tên file trùng tên loại quái trong `shared/types.ts` thì game tự dùng (`client/src/game/art/monsterFigure.ts`); chưa có file hoặc chưa tải xong thì vẽ bằng code.
- Tư thế (đứng, lết, vung tay, trúng đòn, ngã) viết cho quái hai chân. Quái bốn chân, có cánh cần tư thế riêng.
- Mô hình gốc không vào git. Kiểm tra giấy phép của mô hình trước khi đưa hình lên repo.

## 6. Đã có và còn thiếu

| | Trạng thái |
|---|---|
| Nữ, người | mẫu thử của pixiv (áo thun, giấy phép mở), KHÔNG phải nhân vật hoàn chỉnh |
| Nam, người | chưa có mô hình |
| Trang phục theo lớp, theo giáp, theo nghề NPC | chưa có; nhân vật 3D luôn mặc bộ của mô hình |
| Kiểu tóc, khuôn mặt chọn ở màn tạo nhân vật | chưa có; chỉ màu tóc, da, mắt đổi theo người chơi |
| Vũ khí, khiên, mũ, túi, phụ kiện | dùng hình vẽ bằng code, đặt đúng vào tay và đầu |
| Elf, Long nhân, Ma cà rồng và các tộc khác | sau khi có người hoàn chỉnh |
| Lamia, Slime | cần mô hình và khung xương riêng |
