# Wood Survival Online: tóm tắt game hiện tại

Bản tóm tắt để tìm chỗ cải thiện, theo ba phần: đồ họa, cơ chế chơi, góc nhìn. Mỗi phần có hiện trạng, điểm yếu và gợi ý.

- Mô tả game ở commit `6112380` (2026-12-18). Chưa gồm bản 2026-12-21: thức tỉnh lớp, cấp 100, nghề rèn, 12 loại vũ khí, NPC sống. Phần đó xem [GAME_RULES.md](GAME_RULES.md) mục 3, 7, 24, 29, 32.
- Hiện trạng lấy từ code và ảnh chụp game. Điểm yếu và gợi ý là nhận định của Claude, chưa có số liệu từ người chơi.
- Luật và số liệu đầy đủ: [GAME_RULES.md](GAME_RULES.md).

**Game là gì:** sinh tồn nhiều người chơi trên trình duyệt (máy tính, điện thoại, iPad). Ban ngày thu thập, xây nhà, khám phá; ban đêm giữ nhà trước xác sống. Không PvP. Chết là mất nhân vật.

## Nên cải thiện gì trước

| # | Việc | Vì sao |
|---|---|---|
| 1 | Thêm âm thanh | Game chưa có tiếng nào. Đánh trúng, quái đến, trời tối đều im lặng |
| 2 | Thống nhất phong cách vẽ | Nhân vật pixel art đứng cạnh cây, đá vẽ mượt |
| 3 | Dùng hết màn hình rộng | Khung vuông bỏ đen hai bên, khoảng 38–44% màn hình máy tính |
| 4 | Gọn HUD và menu | 13 nút menu cùng 5 thanh chỉ số che khung chơi |
| 5 | Đòn đánh có lực hơn | Quái chưa có hình ra đòn, màn hình không rung |
| 6 | Chơi thử để cân bằng | Phần lớn con số do Claude đặt, chưa được kiểm chứng qua chơi thật |

## 1. Đồ họa

### Hiện có

Toàn bộ hình do code vẽ bằng Canvas 2D, không có file ảnh, font hay âm thanh.

| Phần | Cách vẽ |
|---|---|
| Nhân vật | Pixel art, 8 hướng. Có đứng, đi, chạy, đánh, dùng phép, trúng đòn, chết, với tay, ngủ. Trang phục riêng cho 14 lớp; chọn giới tính, da, kiểu và màu tóc; vũ khí hiện trên tay |
| Quái, boss | Pixel art. Có đứng, đi, gồng, trúng đòn, chết. Tinh anh và boss có hào quang; boss nứt phát sáng ở giai đoạn 2 và 3 |
| Công trình sinh tồn, thảo dược, nấm, sét, cát | Pixel art |
| Cây, đá, bụi, lều, một số công trình | Hình mượt, nhìn thẳng từ trước; code ghi là hình tạm |
| NPC, thuyền, cửa ổ quái (8 kiểu) | Hình mượt |
| Tường, núi, nhà đổ nát, hầm ngục | Khối isometric có mặt trên và hai mặt bên |
| Mặt đất | Màu phẳng theo địa hình, thêm cỏ, sỏi; mặt nước lấp lánh |
| Ánh sáng | Đêm xanh đậm, quầng sáng đuốc và lửa trại, viền đỏ đêm trăng máu, hầm ngục tối, mắt quái phát sáng |
| Thời tiết | 7 loại: nắng ráo, mưa, mưa to, sương mù, bão có sét, rét đậm, nắng nóng |
| Hiệu ứng | Số sát thương, chí mạng, vòng đỏ báo đòn, mũi tên, phép, nổ, độc, hồi máu |
| Giao diện | Bảng nâu sẫm viền vàng; phần lớn icon là emoji của hệ điều hành |

### Điểm mạnh

- Nhân vật đọc được hướng, lớp và vũ khí.
- Ánh sáng đêm và hầm ngục tạo không khí tốt.
- Vòng đỏ báo đòn rõ ràng.
- Không phải tải ảnh nên vào game nhẹ.

### Điểm yếu

- **Lẫn phong cách:** pixel art, hình mượt và emoji cùng xuất hiện trên một màn hình.
- **Cảnh lặp lại:** cây gần như một dáng tán tròn, đá cũng vậy. Vùng khác nhau chủ yếu nhờ màu đất.
- **Mặt đất phẳng:** ranh giới giữa hai loại đất là cạnh ô vuông thẳng, chưa có viền chuyển.
- **Nhà trong thành phố giống nhau:** tường thấp, không mái, ít đồ bên trong. Khó nhận ra bệnh viện hay siêu thị nếu không đọc tên.
- **Lều nhà không thay đổi:** nhà cấp 1 hay cấp 30 vẫn là một cái lều.
- **Quái thiếu hình ra đòn:** gồng xong là mất máu, đòn đánh nhẹ tay.
- **Emoji khác nhau theo máy:** Windows 10 không vẽ được emoji mới (đã tránh), và mỗi hệ điều hành vẽ một kiểu.
- **Rét và nóng quá nhạt:** khó thấy trên màn hình.

### Gợi ý

1. Vẽ lại cây, đá, bụi, lều và NPC bằng hệ thống pixel art đang dùng cho nhân vật.
2. Mỗi vùng có cây riêng (thông trên núi, cây khô ở hoang dã), mỗi loại 3–5 dáng.
3. Thêm viền chuyển giữa cỏ, đất, cát, nước.
4. Đặt dấu hiệu riêng cho từng tòa nhà: chữ thập, kệ hàng, xe cảnh sát, ống khói.
5. Thêm khung hình ra đòn cho quái, rung màn hình nhẹ và khựng ngắn khi chí mạng.
6. Thay emoji vật phẩm bằng bộ icon pixel riêng.
7. Thêm âm thanh: bước chân, chặt cây, trúng đòn, báo đêm, tiếng quái theo hướng, nhạc nền ngày và đêm.

## 2. Cơ chế chơi

### Vòng chơi

1. Vào game có rìu, cuốc, ít nước và đồ ăn; quay vòng quay để nhận một thiên phú.
2. **Ngày (13 phút):** thu thập, chế tạo, xây, khám phá, dọn ổ quái, buôn bán.
3. **Đêm (3 phút):** đêm N có N xác sống đến phá nhà (tối đa 10). Đứng ngoài đất nhà thì bị săn.
4. Mỗi 3 ngày có Đêm trăng máu. Quái mạnh dần theo ngày.
5. 26 nhiệm vụ cốt truyện dẫn từ nhặt củi tới boss Hộ vệ cổ đại.

Đồng hồ thế giới dừng khi không có ai chơi.

### Các hệ thống

| Hệ thống | Hiện có |
|---|---|
| Chỉ số sinh tồn | Máu, đói, khát, thể lực, tỉnh táo, thân nhiệt, độ ướt, 2 loại bệnh |
| Thu thập | Gỗ, đá, quặng, sợi, thảo dược, nấm, cát, sét; tự mọc lại |
| Xây dựng | Tự đặt từng ô: tường, cửa, sàn, tháp canh, bẫy, kho; tối đa 400 công trình. Quái phá được |
| Công trình sinh tồn | Lửa trại, 4 bậc lọc nước, giếng, giàn phơi, luống đất, trạm y tế, kho giữ tươi, điện |
| Đồ ăn | Hỏng theo thời gian; nấu, phơi, hun khói, trồng trọt, câu cá, săn nai |
| Chiến đấu | Cận chiến, cung, phép; chí mạng, né vòng đỏ, chạy nhanh, 4 ô kỹ năng |
| Quái | 10 loại quái đánh người, thêm nai và 3 boss; có tinh anh và vô địch |
| Nhân vật | Cấp 30, 5 chỉ số, 14 lớp (4 lớp ẩn), 42 thiên phú, bậc F → SSS, kỹ năng học bằng cuộn |
| Trang bị | 3 bộ, 6 độ hiếm, dòng phụ, nâng cấp +5 |
| Bản đồ | 384 × 384 ô: rừng, núi, sông, đồng cỏ, thành phố, hoang dã, làng, đảo; có cầu, thuyền, sương mù bản đồ |
| Ổ quái | 28 ổ cố định, dọn xong là xong mãi, sau đó mở hầm ngục |
| Hầm ngục | 10 tầng, mỗi tầng một boss |
| Sự kiện | Ổ dịch, tinh anh lang thang, boss du hành, làng bị nhiễm |
| Chơi cùng nhau | Thị trấn, chợ, giao dịch trực tiếp, thương nhân NPC có kho giới hạn |
| Chết | Mất nhân vật, đồ, công trình; giữ tài khoản |

### Điểm mạnh

- Nhịp ngày và đêm rõ: chuẩn bị rồi phòng thủ.
- Nhiều mục tiêu dài hạn: ổ quái, hầm ngục, lớp ẩn, cốt truyện.
- Boss báo đòn trước, nên thắng nhờ né chứ không chỉ nhờ chỉ số.
- Người chơi có lý do hợp tác: chung nhà, chung điện, dọn ổ, sửa cầu cho cả server.

### Điểm yếu

- **Quá nhiều hệ thống từ đầu:** người mới gặp cùng lúc 5 thanh chỉ số, 13 nút menu, vòng quay, bậc và cuộn. Không có phần tập chơi riêng.
- **Nhiều lớp sức mạnh chồng nhau:** cấp, chỉ số, lớp, thiên phú, kỹ năng, độ hiếm, dòng phụ, nâng cấp. Khó biết nên nâng gì, và rất khó cân bằng.
- **Mất hết khi chết quá nặng:** một lần lag hay đòn bất ngờ có thể xóa nhiều giờ chơi. Người mới dễ bỏ.
- **Vòng quay dễ gây tiếc:** 65% ra bậc F hoặc E, mỗi nhân vật chỉ quay một lần.
- **Phòng thủ đơn điệu:** quái phá nhà đêm thường luôn là xác sống, đi thẳng tới nhà. Số lượng dừng ở 10.
- **Nội dung cạn dần:** ổ quái không mọc lại, 28 ổ chia cho cả server, người vào sau còn ít việc.
- **Đêm ngắn, ngày dài:** phần gay cấn nhất chỉ chiếm 3 trong 16 phút.
- **Sinh tồn dễ thành việc vặt:** cùng lúc phải lo ăn, uống, ngủ, ấm, khô.

### Gợi ý

1. Mở dần hệ thống theo nhiệm vụ: ẩn nút và thanh chỉ số tới khi cần.
2. Giảm hình phạt khi chết: giữ một phần XP, để lại túi đồ tại chỗ chết, hoặc cho người mới một mạng dự phòng.
3. Giảm số lớp sức mạnh, ví dụ gộp dòng phụ với nâng cấp.
4. Đổi kiểu tấn công theo đêm: quái leo tường, ném đá, đào hầm; đêm có mục tiêu riêng.
5. Thêm nội dung lặp lại: ổ quái cấp cao xuất hiện theo mùa, hầm ngục đổi luật mỗi tuần.
6. Để thưởng nhiều hơn phạt trong sinh tồn: ăn ngon, ngủ đủ thì mạnh lên.
7. Ghi lại số liệu thật: sống được mấy ngày, chết vì gì, bỏ ở nhiệm vụ nào.

## 3. Góc nhìn

### Hiện có

| Phần | Giá trị |
|---|---|
| Kiểu | Isometric 2:1, góc cố định, không xoay |
| Zoom | Mặc định 12 ô ngang, chỉnh 8–18 bằng con lăn hoặc hai ngón; game nhớ mức đã chọn |
| Đi theo nhân vật | Mượt, nhân vật luôn ở giữa, dừng gần mép bản đồ |
| Khung hình máy tính | Khung vuông giữa cửa sổ, hai bên đen, HUD nằm trong khung |
| Khung hình cảm ứng | Cả màn hình; joystick trái, nút bên phải |
| Vật che khuất | Cây, tháp và vật cao mờ đi khi che nhân vật |
| Ngoài tầm nhìn | Mũi tên đỏ ở mép khung chỉ quái phá nhà, minimap, bản đồ M |
| Điều khiển | W đi lên màn hình, ngắm bằng chuột |

### Điểm mạnh

- Thấy được chiều cao tường, núi, tòa nhà.
- Nhân vật luôn dễ thấy; vật che tự mờ.
- Tầm nhìn hẹp tạo căng thẳng, nhất là ban đêm.

### Điểm yếu

- **Phí màn hình:** trên màn 16:9, khung vuông chỉ dùng khoảng 56% diện tích.
- **HUD che nhiều chỗ chơi:** chỉ số và nhiệm vụ góc trái, menu dọc bên phải, minimap, thanh kỹ năng, thanh công cụ đều nằm trong khung. Ảnh chụp có lúc thông báo lớn đè lên ô nhiệm vụ.
- **Nguy hiểm đến từ ngoài khung:** quái phá nhà sinh cách 16–22 ô, có thể vẫn ở ngoài màn hình.
- **Camera không nhìn về phía ngắm:** người dùng cung thấy phía sau nhiều bằng phía trước.
- **Tường trước che bên trong:** nhà tự xây và hầm ngục có tường gần camera che chân tường và vật sát tường.
- **Hướng đi lệch lưới:** phím đi theo màn hình, còn ô xây chạy chéo. Xây hàng tường dài phải đi chéo.
- **Cầu thang và cột trong hang boss vẽ phẳng,** không khớp với khối xung quanh.

### Gợi ý

1. Mở khung chơi ra toàn màn hình. Để công bằng, giới hạn tầm nhìn ngang tối đa thay vì cắt vuông.
2. Nếu giữ khung vuông thì đưa HUD, menu và minimap ra phần đen hai bên.
3. Cho camera lệch 1–2 ô về phía con trỏ khi ngắm.
4. Cắt thấp hoặc làm mờ tường phía trước khi nhân vật đứng sau hoặc trong phòng.
5. Tự zoom ra một chút khi gặp boss hoặc nhà bị tấn công.
6. Thêm chế độ xây: zoom xa hơn, hiện lưới ô, kéo chuột để đặt cả hàng tường.
7. Gom 13 nút menu thành 4–5 nhóm.

## Giới hạn kỹ thuật cần nhớ

- Canvas 2D thuần, không dùng game engine. Chưa đo tốc độ khung hình khi có 40 quái.
- Hình nhân vật được dựng sẵn rồi lưu trong bộ nhớ; thêm nhiều kiểu hình sẽ tốn bộ nhớ hơn.
- Server và va chạm dùng tọa độ ô, tách khỏi cách vẽ. Đổi góc nhìn hay phong cách không cần sửa luật chơi.
- Mũi tên hiện còn bay xuyên tường hầm ngục.
- Bản cảm ứng mới thử bằng giả lập, chưa thử trên máy thật.
