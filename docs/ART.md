# Yêu cầu ảnh thế giới: nhà, cây, mặt đất, nội thất

Hiện mọi hình ngoài trời và trong nhà đều vẽ bằng code. Có ảnh nào thì ảnh đó thay hình code, thiếu ảnh nào thì game vẫn dùng hình code. Vì vậy gửi dần từng ảnh được.

Đặt file vào `client/src/art-images/<thư mục>/`, rồi build lại client. Lúc build, ảnh tự nén thành WebP, cạnh dài nhất 1024 px; ảnh gốc giữ nguyên.

## Yêu cầu chung

| Mục | Yêu cầu |
|---|---|
| Định dạng | PNG hoặc WebP. Nền **trong suốt** (trừ ảnh mặt đất, sàn, tường) |
| Góc nhìn | isometric 2:1: nhìn chéo từ trên xuống, cạnh nền nhà dốc 26,6° (đi ngang 2 thì lên 1). Không phối cảnh, không điểm tụ |
| Hướng sáng | từ trên bên trái. Mặt **trước-trái sáng**, mặt **trước-phải tối hơn** |
| Bóng đổ | không vẽ bóng trên đất, game tự vẽ |
| Cắt ảnh | sát hình, không chừa lề ngoài mức ghi ở dưới. Lề thừa làm hình bị lệch hoặc nhỏ đi |
| Phong cách | cùng một kiểu cho mọi ảnh: vẽ tay, màu ấm, nét viền mềm, chi tiết vừa phải |
| Không có | chữ, logo, watermark, người, mặt đất hay cỏ quanh chân nhà |
| Tên file | chữ thường, không dấu, đúng như bảng |

"Ô" là một ô đất trong game. Nhìn isometric, một ô là hình thoi rộng gấp đôi cao.

## Nên làm trước

| Thứ tự | Ảnh | Vì sao |
|---|---|---|
| 1 | `buildings/home_1` … `home_8` (8 ảnh) | nhà của người chơi, thấy suốt cả game |
| 2 | `nodes/tree`, `tree_2`, `tree_3`, `rock`, `bush` | có ở khắp bản đồ |
| 3 | `terrain/grass`, `forest`, `dirt`, `road` | nền của vùng khởi đầu |
| 4 | `buildings/house`, `shop`, `workshop`, `clinic`, `community` | làng và thị trấn |
| 5 | `rooms/floor_wood`, `wall_timber`, rồi `furniture/bed`, `table`, `workbench`, `chest` | bên trong nhà |
| 6 | cây, đá, đất của từng vùng, cửa ổ quái, nhà trong thành phố | |

Làm một căn nhà trước, xem trong game, ưng rồi mới làm tiếp.

## Nhà (`buildings/`)

- Rộng khoảng 1024 px, cao tùy mái.
- Chân nhà là một hình thoi. **Chiều ngang ảnh = chiều ngang hình thoi + 4% lề mỗi bên** (mái được nhô ra trong lề này).
- **Góc trước của chân nhà** (điểm thấp nhất) cách mép dưới ảnh **2%** chiều cao.
- **Cửa ở mặt trước-trái**, giữa tường. Nhà có cửa bên phải thì game tự lật ảnh. Muốn có hình riêng cho nhà cửa bên phải thì thêm file đuôi `_e`, ví dụ `shop_e.png`.

| File | Là gì |
|---|---|
| `home_1` … `home_8` | nhà của người chơi, cấp 1 đến 8. Chân nhà **5 × 4 ô**: mặt trước-trái (có cửa) dài 5, mặt trước-phải dài 4 |
| `house`, `cabin`, `farmhouse`, `barn`, `tent` | nhà dân, nhà gỗ, nhà trang trại, chuồng kho, lều |
| `shop`, `workshop`, `clinic`, `community` | cửa hàng, xưởng, trạm xá, nhà chung |
| `apartment`, `hospital`, `supermarket`, `mall`, `school`, `police`, `factory`, `warehouse`, `power_station`, `water_plant`, `lab` | nhà trong thành phố và khu công nghiệp |

| `market`, `guild`, `palace`, `townhall`, `barracks`, `training`, `storage`, `inn`, `temple`, `library`, `arena`, `theatre`, `alchemist`, `forge_hall` | nhà trong thành phố các tộc |

**Nhà riêng của từng tộc:** thêm mã kiểu nhà ở **trước**, ví dụ `gothic_palace.png`, `treehouse_inn.png`, `coral_shop_1.png`. Ảnh không có mã kiểu chỉ dùng cho loài người. Cung điện dài khoảng 13 × 8 ô nên vẽ chân nhà theo tỉ lệ đó.

| Mã kiểu | Của tộc nào | Mã kiểu | Của tộc nào |
|---|---|---|---|
| `treehouse` | tiên tộc (Hội Đồng Tán Cây) | `serpent` | Lamia (Triều Đình Rắn) |
| `burrow` | yêu tinh (Liên Minh Rễ Sắt) | `dragonstone` | long tộc (Long Tích Hội) |
| `dwarfhall` | người lùn (Vương Quốc Lò Đá) | `crypt` | người chết (Vương Quốc Lãng Quên) |
| `crystal` | Cộng Đồng Pha Lê | `infernal` | quỷ tộc (Triều Đình Vực Thẳm) |
| `gothic` | huyết tộc (Lãnh Địa Huyết Sắc) | `coral` | Đế Chế Atlantis |
| `divine` | Điện Chư Thần | | |

- Nhà trên bản đồ to nhỏ khác nhau, một ảnh dùng cho mọi cỡ. Nên vẽ chân nhà gần vuông (5 × 4).
- Muốn riêng theo nghề: thêm mã nghề, ví dụ `workshop_smith.png` (mã nghề như trong `docs/PORTRAITS.md`).
- Muốn nhiều kiểu: thêm số, ví dụ `house.png`, `house_1.png`, `house_2.png`.
- Nhà dùng ảnh thì chưa có cửa sổ sáng ban đêm, khói bếp và hình nhà hư hại; hình vẽ bằng code có đủ.

## Cây, đá, tài nguyên (`nodes/`)

- Cao 512–1024 px. Gốc cây hoặc chân đá ở **giữa cạnh dưới**, cách mép dưới 3%.
- Game chỉnh theo chiều cao, nên cây cao thấp khác nhau thì vẫn cắt sát hình.

| File | Là gì |
|---|---|
| `tree`, `rock`, `bush` | cây, đá, bụi quả mọng |
| `iron_vein`, `copper_vein` | mạch sắt, mạch đồng |
| `elder_tree`, `silver_vein`, `bog_lotus`, `frost_crystal`, `sun_cactus`, `coral`, `obsidian_vein`, `shadow_bloom`, `star_crystal` | tài nguyên riêng của từng vùng |

| `moonleaf_vine`, `glowcap_cluster`, `mithril_vein`, `prism_cluster`, `venom_orchid`, `kelp_forest`, `orichalcum_vein`, `sky_ore_vein`, `soul_bloom`, `brimstone_vein`, `ambrosia_tree`, `ruin_crystal` | tài nguyên của các tầng: tán cây, lòng đất, đáy biển, trời cao, cõi thần |

- Nhiều kiểu: `tree.png`, `tree_1.png`, `tree_2.png`… (tối đa 10).
- Riêng một vùng: thêm mã vùng (bảng dưới), ví dụ `tree_snow.png`, `rock_ash.png`.
- Thảo dược, nấm, đất sét và cát chưa thay bằng ảnh được.

## Mặt đất (`terrain/`)

- **512 × 512 px = 8 × 8 ô**, nhìn **thẳng từ trên xuống** (không isometric, game tự nghiêng), ghép bốn phía liền mạch.
- Màu đều, không có vật to hay đốm nổi bật, vì ảnh lặp lại rất nhiều lần.

| File | Là gì |
|---|---|
| `grass`, `forest`, `dirt`, `sand`, `rocky`, `rock` | cỏ, đất rừng, đất trống, cát, đất đá, núi |
| `road`, `pavement`, `floor`, `farmland` | đường mòn, đường nhựa và vỉa hè, sàn đổ nát, ruộng |
| `water`, `bog`, `lava` | nước, bùn, dung nham |
| `gate`, `dungeon` | cổng vùng, sàn hầm ngục |
| `chasm`, `platform`, `moss`, `cave`, `seabed`, `current`, `marble`, `corrupt` | vực, sàn gỗ trên cây, rêu, nền hang, đáy biển, dòng chảy, đá cẩm thạch, đất ô uế |

Riêng một vùng: thêm mã vùng, ví dụ `grass_snow.png`.

| Mã vùng | Vùng | Mã vùng | Vùng |
|---|---|---|---|
| `start` | Rừng khởi đầu | `sand` | Sa Mạc Thiêu Đốt |
| `greenwood` | Rừng Xanh Thẳm | `coast` | Bờ Biển Vực Thẳm |
| `stone` | Núi Đá Lở | `ash` | Núi Lửa Tro Tàn |
| `swamp` | Đầm Lầy Thì Thầm | `shadow` | Vùng Đất Bóng Tối |
| `snow` | Cao Nguyên Băng Giá | `sky` | Quần Đảo Thiên Không |
| `canopy` | tán cây của tiên tộc | `reef` | rạn san hô |
| `ironroot` | hang yêu tinh | `atlantis` | thành Atlantis |
| `stonehalls` | sảnh đá người lùn | `dragonsky` | trời của long tộc |
| `grotto` | hang pha lê | `crypts` | hầm mộ người chết |
| `serpent` | hang rắn | `abyss` | vực quỷ |
| `divine` | cõi thần | `fallen` | đất thần sa ngã |

## Cửa ổ quái và vật mốc (`landmarks/`)

Chiều ngang ảnh = đúng chiều ngang hình thoi, không lề. Góc trước cách mép dưới 2%.

| File | Cỡ | Là gì |
|---|---|---|
| `lair_cave`, `lair_mine`, `lair_factory`, `lair_hospital`, `lair_sewer`, `lair_ruin`, `lair_nest`, `lair_subway` | 3 × 3 ô | cửa ổ quái còn quái |
| như trên, thêm `_cleared` | 3 × 3 ô | cửa ổ đã dọn xong |
| `waystone`, `waystone_on` | 2 × 2 ô | cột dịch chuyển chưa và đã kết nối |
| `reward_chest`, `reward_chest_done` | 1 × 1 ô | rương thưởng của ổ, chưa và đã nhận |
| `altar`, `shrine_<thần>`, `trial_<thần>` | xem trong game | bàn tế, đền, cửa thử thách; `shrine_any`, `trial_any` khi không thuộc thần nào |
| `seal_<thần sa ngã>`, thêm `_broken` | xem trong game | phong ấn còn nguyên và đã vỡ |
| `link_<loại>`, thêm `_up`, `_locked` | xem trong game | lối xuống tầng dưới, lối đi lên, lối bị khóa |
| `tower`, `torch`, `spikes` | 1 × 1 ô | tháp canh, đuốc, bẫy gai |

## Trong nhà (`rooms/`, `furniture/`)

| File | Cỡ | Yêu cầu |
|---|---|---|
| `rooms/floor_<kiểu>` | 512 × 512 px = 8 × 8 ô | nhìn thẳng từ trên, liền mạch. Kiểu: `wood`, `stone`, `tile`, `dirt`, `carpet`, `metal` |
| `rooms/wall_<kiểu>` | rộng 512 px = 4 ô, cao = chiều cao tường (khoảng 400 px) | nhìn thẳng vào tường, hai bên liền mạch. Kiểu: `timber`, `stone`, `plaster`, `brick`, `metal`, `canvas` |
| `furniture/<tên>` | rộng 256–512 px | ngang = chiều ngang hình thoi của món đồ; góc trước ở **giữa cạnh dưới**, không lề; mặt chính quay về trước-trái. Xoay món đồ thì game lật ảnh |

Tên nội thất:

- Nhà ở: `bed`, `table`, `chair`, `shelf`, `bookshelf`, `wardrobe`, `rug`, `lamp`, `plant`, `painting`, `fireplace`, `stove`, `fridge`, `bench`, `candles`, `banner`.
- Kho và cửa hàng: `home_chest` (rương lớn 2 ô có sẵn trong nhà người chơi), `chest`, `crate`, `barrel`, `sack`, `keg`, `counter`, `shop_shelf`.
- Xưởng: `workbench`, `anvil`, `furnace`, `saw_table`, `loom`, `alchemy_table`, `cauldron`, `enchant_circle`, `altar`.
- Công trình chế tạo tự đặt: `carpenter_shop`, `forge`, `tailor_shop`, `alchemy_lab`, `cook_station`, `enchant_table`, `jewel_bench`, `summon_altar`.
- Khác: `weapon_rack`, `armor_stand`, `training_dummy`, `map_table`, `desk`, `blackboard`, `school_desk`, `medical_bed`, `medicine_cabinet`, `locker`, `cell`, `machine`, `console`, `hay`, `trough`, `ship_wheel`, `net`, `rubble`.

## Câu lệnh mẫu

Giữ nguyên câu, chỉ thay phần trong ngoặc vuông.

Nhà, cây, vật mốc, nội thất:

> isometric game asset, [mô tả], 2:1 dimetric projection, orthographic camera, no perspective, hand-painted anime-inspired fantasy survival RPG style, warm earthy colors, soft dark outline, crisp readable shapes, light from the upper left, left front face bright, right front face in shade, single object, full object visible, no ground, no cast shadow, transparent background

Mặt đất, sàn:

> seamless tileable texture, [mô tả], straight top-down view, hand-painted anime-inspired fantasy RPG style, even flat lighting, low contrast, no large objects, no shadows

Câu loại trừ (negative prompt):

> text, logo, watermark, people, perspective, vanishing point, ground plate, grass base, cast shadow, blurry, photo, 3d render

Mô tả gợi ý cho nhà của người chơi. Dùng ảnh cấp trước làm ảnh tham chiếu, để nhìn ra là một căn nhà lớn dần:

| File | Mô tả |
|---|---|
| `home_1` | tiny rough survivor shack, patched planks, crooked thatched roof, wooden door on the left front wall |
| `home_2` | small tidy log cabin, thatched roof, one window, wooden door on the left front wall |
| `home_3` | solid log house, wooden shingle roof, stone chimney, door on the left front wall |
| `home_4` | cozy brick cottage, red tiled roof with two dormers, white shutters, door on the left front wall |
| `home_5` | two-storey half-timbered house, tiled roof, flower boxes, door on the left front wall |
| `home_6` | large stone and timber manor, slate roof, bay window, door on the left front wall |
| `home_7` | grand stone mansion, blue slate roof, balcony, double door on the left front wall |
| `home_8` | small fortified castle keep, towers, banners, heavy gate on the left front wall |

## Kiểm tra trước khi gửi

1. Nền trong suốt thật, không phải ô caro vẽ sẵn.
2. Cạnh chân nhà đi ngang 2 thì lên 1.
3. Mặt trái sáng hơn mặt phải, cửa ở mặt trái.
4. Cắt sát hình, chừa lề đúng như trên.
5. Ảnh mặt đất, sàn: đặt 2 × 2 bản cạnh nhau, không thấy đường nối.
