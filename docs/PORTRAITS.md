# Yêu cầu ảnh chân dung NPC

20 nghề, mỗi nghề 1 nam và 1 nữ: **40 ảnh**. Thiếu ảnh nào thì game tạm dùng chân dung vẽ bằng code, nên gửi dần từng phần được.

## Yêu cầu chung

| Mục | Yêu cầu |
|---|---|
| Kích thước | vuông, 1024 × 1024 (tối thiểu 512 × 512) |
| Định dạng | PNG hoặc WebP. Nền trong suốt là tốt nhất, hoặc nền một màu trơn |
| Khung hình | nửa thân trên, từ ngực lên; đủ cả mũ, không cắt đầu; mặt ở giữa, mắt ở khoảng 40–45% chiều cao tính từ trên |
| Góc nhìn | chính diện hoặc nghiêng nhẹ, mắt nhìn người xem |
| Phong cách | cùng một kiểu anime cho cả 40 ảnh: cùng nét viền, cách tô bóng, hướng sáng (từ trên bên trái) |
| Nhân vật | người lớn rõ ràng (từ 22 tuổi), trang phục kín đáo, hợp bối cảnh sinh tồn |
| Không có | chữ, logo, watermark, khung viền, người thứ hai, nhân vật có bản quyền, mặt người thật |
| Biểu cảm | bình thường, hơi thân thiện |

Ảnh hiện ở cỡ 40–160 px, nên mặt phải to, rõ, và nhìn mũ hoặc trang phục là đoán được nghề.

## Tên file

`<mã nghề>_m.png` (nam), `<mã nghề>_f.png` (nữ). Ví dụ `smith_m.png`, `smith_f.png`. Đặt vào `client/src/portraits/`, rồi build lại client.

Muốn hai người cùng nghề khác mặt thì thêm bản thứ hai, thứ ba: `guard_m2.png`, `guard_m3.png` (có biểu cảm thì `guard_m2_happy.png`).

## Từng nhân vật

Màu theo hình nhân vật trên bản đồ. "Mô tả" dùng để dán vào công cụ tạo ảnh.

| Mã | Nghề | Tuổi | Phải có | Màu chính | Tính cách | Mô tả tiếng Anh |
|---|---|---|---|---|---|---|
| trader | Thương nhân | 30–45 | khăn quấn đầu có ngọc đỏ, ba lô hàng lớn | tím, xanh mòng két, vàng | lanh lợi | purple turban with a ruby, teal coat with gold trim, large merchant backpack, shrewd smile |
| quest | Người nhờ việc | 25–35 | mũ cắm lông chim, ống cuộn giấy | xanh hoàng gia, viền vàng | đáng tin | royal blue coat with gold trim, plumed hat, scroll case on a strap, earnest look |
| medic | Y sĩ | 25–40 | mũ trắng chữ thập đỏ, ống nghe | trắng, đỏ | dịu dàng | white medical coat, white cap with a red cross, stethoscope, gentle caring look |
| smith | Thợ rèn | 30–45 | khăn đỏ buộc đầu, tạp dề da, vết muội than | đỏ, nâu da | chắc chắn, ít nói | red head wrap, leather apron, soot smudges, strong build |
| scout | Trinh sát | 22–32 | mũ trùm, ống tên | vàng đất | nhanh nhẹn | mustard hooded short cloak, arrow quiver, alert eyes |
| radio | Người giữ trạm | 28–45 | tai nghe có mic, ăng-ten | xanh xám, cam | trầm, thức khuya | headset with microphone, grey-blue work shirt, radio pack with antenna, slightly tired eyes |
| elder | Trưởng làng | 62–78 | tóc bạc, khăn choàng; ông có râu dài | xám, tím mận | hiền từ, từng trải | elderly village elder, white hair, grey robe, plum shawl, kind wise face |
| guard | Lính gác | 25–40 | mũ sắt, giáp xích, áo choàng ngực | thép, đỏ rượu | nghiêm, can đảm | steel kettle helmet, chainmail, burgundy tabard, steel shoulder armor, determined look |
| hunter | Thợ săn | 25–40 | mũ xanh cắm lông đỏ, cổ lông thú, ống tên | xanh rừng, nâu | bình tĩnh, phong trần | green cap with a red feather, fur collar, quiver, weathered confident look |
| farmer | Nông dân | 28–50 | mũ rơm, khăn cổ đỏ, quần yếm | vàng rơm, xanh lá | chất phác | straw hat, red neckerchief, green dungarees over a cream shirt, sunny honest smile |
| engineer | Thợ máy | 25–40 | mũ bảo hộ xanh, áo phản quang | cam, xanh dương | thực tế | blue hard hat, orange high-visibility vest, tool belt, practical look |
| innkeeper | Chủ quán trọ | 35–50 | nơ, gi-lê, tạp dề trắng | đỏ rượu, trắng | niềm nở | tall white chef hat, burgundy waistcoat, green bow tie, long white apron, welcoming smile |
| carpenter | Thợ mộc | 28–45 | mũ nồi kẻ, bút chì gài tai, cưa | nâu gỗ, xanh ô vuông | cẩn thận | tweed flat cap, pencil behind the ear, green plaid shirt, tan apron, hand saw on the back |
| alchemist | Nhà giả kim | 25–45 | kính bảo hộ trên trán, dây đeo lọ thuốc màu | xanh lá, vàng nghệ | tò mò | brass goggles on the forehead, green coat, strap with colorful potion bottles, curious look |
| cook | Đầu bếp | 25–40 | mũ đen vành đỏ, khăn cổ đỏ, áo bếp | trắng, đỏ, đen | nóng tính, nhiệt tình | black cook cap with a red band, white double-breasted jacket, red neckerchief, frying pan |
| instructor | Thầy dạy lớp | 30–50 | mũ vuông có tua, áo choàng, huy hiệu sao | xanh đen, vàng | nghiêm mà tận tâm | mortarboard with a gold tassel, dark navy robe with gold lapels and star badges, sword hilt visible, mentor look |
| explorer | Nhà thám hiểm | 25–40 | mũ cối, khăn cổ đỏ, ba lô, dây thừng | kaki, xanh rêu | phiêu lưu | pith helmet, khaki shirt, red scarf, green backpack with rope, adventurous grin |
| captain | Thuyền trưởng | 30–50 | mũ trắng có mỏ neo, cầu vai vàng | xanh hải quân, trắng, vàng | phóng khoáng | white captain hat with an anchor badge, navy coat with gold epaulettes, sea-tanned, bold smile |
| enchanter | Thợ phù phép | 25–45 | mũ phù thủy, pha lê bay quanh | tím, vàng | bí ẩn, mơ màng | purple star-patterned robe and wizard hat, floating glowing crystals, mysterious look |
| summoner | Thầy triệu hồi | 25–45 | mũ trùm có sừng, đá xanh trên trán, vòng nanh | đen, xanh ngọc | lặng lẽ, tập trung | black hood with curved horns, teal glowing gem, fang necklace, soul lantern, calm intense look |

## Câu lệnh mẫu

Giữ nguyên câu này cho cả 40 ảnh, chỉ thay phần trong ngoặc vuông, để cùng một phong cách:

> anime character portrait, bust shot, front view, looking at viewer, adult [man / woman] in their [30s], [mô tả tiếng Anh], clean line art, soft cel shading, light from upper left, detailed expressive eyes, post-apocalyptic survival fantasy, modest clothing, plain light grey background, centered, square, no text, no watermark

## Biểu cảm thêm (không bắt buộc)

Làm sau khi có đủ 40 ảnh. Cùng nhân vật, cùng khung, chỉ đổi nét mặt; thêm đuôi vào tên file, ví dụ `smith_f_happy.png`.

1. Nên có trước: `_happy` (vui), `_blush` (ngượng, dùng khi hẹn hò; không cần cho elder).
2. Có thì tốt: `_sad` (buồn), `_angry` (giận), `_surprised` (ngạc nhiên).
