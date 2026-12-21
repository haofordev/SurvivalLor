# Cây lớp nhân vật

File này do `npm run class-doc -w server` viết ra từ `shared/class/*.ts`. Đừng sửa tay. Luật chung ở `GAME_RULES.md` mục 24.

★ là tuyệt kỹ. Chữ cái sau tên kỹ năng là bậc.

## ⚔️ Chiến binh

Cận chiến, chém bầy. Cận chiến +8%. Mỗi quái trong 3 ô sau con đầu tiên thêm +4% sát thương, tối đa +12%.

Kỹ năng: 💥 Trọng kích F, 🌀 Lốc xoáy E, 🐂 Xông tới E, 📣 Hét chiến D.

### Cơ chế của nhánh cấp 15

| Lớp | Vai trò | Cơ chế |
|---|---|---|
| 🗡️ Kiếm sĩ | Sát thương đơn, chí mạng | 🗡️ **Kiếm ý**: Đòn trúng +1, chí mạng thêm +1, tối đa 10. Mỗi điểm đang giữ +1,5% chí mạng. Kiếm khí và Kết liễu tiêu hết để nhân sát thương. |
| 😡 Cuồng chiến binh | Cận chiến liều lĩnh | 😡 **Cuồng nộ**: Mỗi 10% máu mất +2, hạ quái +2, đòn trúng +0,5, tối đa 10. Mỗi điểm +2% sát thương cận chiến nhưng nhận thêm 1%. |
| 🛡️ Hộ vệ | Đỡ đòn, giữ quái | 🛡️ **Thế thủ**: Đỡ đòn +2, mỗi 10% máu mất +1, tối đa 8. Mỗi điểm giảm 1,5% sát thương nhận. Húc khiên và Tường sắt tiêu Thế thủ. |
| 🔱 Thương binh | Xuyên hàng, cơ động | 🏃 **Đà**: Di chuyển +2 mỗi giây, tối đa 10; dừng lâu hơn 2 giây thì tụt. Mỗi điểm +1,2% cận chiến, +0,5% tốc chạy. Đâm xuyên và Phá giáp tiêu Đà. |
| ⚡ Song kiếm | Đánh nhanh, né đòn | ⚡ **Liên kích**: Đòn trúng +1, tối đa 10. Mỗi điểm +2% tốc độ đánh. Bị đánh trúng thì mất hết. Chữ thập máu tiêu hết để nhân sát thương. |
| ✝️ Thánh kỵ | Cận chiến, hồi máu, diệt xác sống | 🌟 **Thánh khí**: Đòn trúng +1, hạ quái +1, tối đa 10. Mỗi điểm +0,8% cận chiến, +1% hồi máu. Đặt tay và Khiên thánh tiêu Thánh khí. |

### Lớp cấp 15

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🗡️ Kiếm sĩ | Chiến binh | Cận chiến +4%, chí mạng +5%. | ⚔️ Rút kiếm E, 🌪️ Tam liên trảm D, 🌙 Kiếm khí D, ☠️ Kết liễu C, 🌠 Vạn kiếm quy tông B ★ |
| 😡 Cuồng chiến binh | Chiến binh | Cận chiến +8%, nhận thêm 5% sát thương. Càng mất máu đánh càng đau, tối đa +15%. | 🌪️ Chém liều E, 💢 Cuồng huyết D, 🔨 Nện đất D, 🦁 Tiếng gầm C, 😈 Cuồng sát B ★ |
| 🛡️ Hộ vệ | Chiến binh | Thủ +8 và thêm 10%. 12% cơ hội đỡ đòn khi có khiên hoặc vũ khí hai tay cận chiến. | 🛡️ Húc khiên E, 😤 Khiêu khích D, ✨ Hào quang hộ thể D, 🧱 Tường sắt C, 🏰 Thành lũy B ★ |
| 🔱 Thương binh | Chiến binh | Cận chiến +4%, chạy nhanh +3%. Quái cách từ 2 ô trở lên nhận thêm 6%. | 🔱 Đâm xuyên E, 🌀 Quét thương D, 🎯 Phóng thương D, 🔨 Phá giáp C, ⛈️ Thương vũ bão B ★ |
| ⚡ Song kiếm | Chiến binh | Tốc độ đánh +6%, chí mạng +3%. | ⚔️ Song trảm E, 💨 Xuyên thân D, ❌ Chữ thập máu D, 👀 Đọc đòn C, 🌪️ Loạn vũ B ★ |
| ✝️ Thánh kỵ | Chiến binh | Thủ +5, hồi máu +10%. Gây thêm 12% sát thương lên xác sống. | 🔨 Thánh kích E, 🤲 Đặt tay D, 🕯️ Đất thánh D, 🛡️ Khiên thánh C, 🌟 Thánh quang giáng thế B ★ |

### Lớp cấp 30

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🌸 Kiếm tôn | Kiếm sĩ | Tốc độ đánh +5%, xuyên 10 giáp. | 🌸 Liên hoa trảm B, 🍃 Kiếm lá A |
| ⛩️ Kiếm thánh | Kiếm sĩ | Sát thương chí mạng +15%, 8% cơ hội đỡ đòn khi có khiên hoặc vũ khí hai tay cận chiến. | 🧘 Nhất niệm B, ⚔️ Phán quyết đại ngàn A |
| 🧛 Huyết cuồng | Cuồng chiến binh | Hồi 3% sát thương gây ra, máu tối đa −5%. Càng mất máu đánh càng đau, tối đa thêm +15%. | 💉 Nhát chém máu B, 🌧️ Huyết vũ A |
| 🌋 Kẻ hủy diệt | Cuồng chiến binh, Thợ khai thác | Cận chiến +8%, máu tối đa +8%, hiệu ứng gây lên quái lâu hơn 15%, tốc độ đánh −5%. | 🕳️ Nứt đất B, 🌋 Địa chấn A |
| 🦔 Thiết vệ | Hộ vệ, Thợ khai thác | Dội lại 15% sát thương của mỗi đòn nhận. Thủ +6. | 🔁 Phản đòn B, 🦔 Bung gai A |
| 🏰 Hiệp sĩ pháo đài | Hộ vệ | Máu tối đa +8%, thủ +8, chạy chậm hơn 3%. Đứng yên 1,5 giây thì gây thêm 10% sát thương. | 🚩 Cắm cờ trấn thủ B, 🚪 Sập cổng thành A |
| 🐲 Long kỵ | Thương binh | Chạy nhanh +5%, sát thương kỹ năng +5%. Quái còn đầy máu nhận thêm 15%. | 🦅 Long giáng B, ☄️ Thương rơi từ trời A |
| 🐉 Long thương | Thương binh | Đòn thường có 30% làm bỏng 3 giây (15% đòn mỗi giây). Quái cách từ 2 ô trở lên nhận thêm 8%. | 🔥 Long tức B, ⭕ Vòng lửa rồng A |
| 💃 Vũ kiếm | Song kiếm, Sát thủ | Chạy nhanh +5%, tốc độ đánh +6%. | 💃 Vũ hội kiếm B, 🌊 Lướt như nước A |
| 👥 Ảnh kiếm | Song kiếm, Sát thủ | Đánh từ sau lưng +15%. Chí mạng gây chảy máu 4 giây (12% đòn mỗi giây). | 👤 Tan biến B, 🔪 Xé vết thương A |
| 🌅 Kỵ sĩ thánh | Thánh kỵ | Hồi máu +15%, nhận ít hơn 4% sát thương, 6% cơ hội đỡ đòn khi có khiên hoặc vũ khí hai tay cận chiến. | 🌅 Hào quang bình minh B, 🔆 Thương ánh sáng A |
| ☀️ Thập tự quân | Thánh kỵ | Cận chiến +3%. Đòn thường có 30% làm bỏng 3 giây (12% đòn mỗi giây). Gây thêm 12% sát thương lên xác sống. | 🔥 Giàn thánh hỏa B, ⚖️ Phán xử A |

### Danh hiệu

| Cấp | Danh hiệu | Tác dụng |
|---|---|---|
| 50 | Vô Song | Sát thương cận chiến +5%, đánh nhanh hơn 4%. |
| 50 | Thiết Huyết | Máu tối đa +8%, nhận ít hơn 4% sát thương. |
| 50 | Liên Trảm | Mỗi lần hạ quái rút 1 giây hồi chiêu và hồi 2% máu tối đa. |
| 75 | Phá Thiên | Sát thương cận chiến +5%, xuyên 12 giáp, đánh boss đau hơn 6%. |
| 75 | Bất Khuất | +18 thủ. Khi máu dưới 35%: nhận ít hơn 40% sát thương trong 6 giây (60 giây một lần). |
| 75 | Huyết Nguyệt | Chí mạng +4%. Mỗi đòn chí mạng gây chảy máu 4 giây, và đòn của mình lên quái đang chảy máu mạnh hơn 5%. |
| 100 | Chiến Thần | Sát thương cận chiến +12%, sát thương chí mạng +15%. Tuyệt kỹ đầu tiên trên thanh mạnh hơn 35%. |
| 100 | Bất Tử | Máu tối đa +12%, nhận ít hơn 5%, phản lại 10% đòn nhận. Khi máu dưới 30%: hồi 8% máu tối đa mỗi giây trong 5 giây (75 giây một lần). Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 15%. |
| 100 | Cuồng Phong | Mỗi lần hạ quái rút 3 giây mọi hồi chiêu. Đánh nhanh hơn 8%, chạy nhanh hơn 4%. Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 35%. |

## 🏹 Xạ thủ

Sát thương tầm xa. Sát thương tầm xa +8%, chí mạng +5%, bắn xa thêm 1 ô.

Kỹ năng: ➶ Tên xuyên F, 💨 Lộn tránh E, 🌧️ Mưa tên E, 💪 Bắn nạp lực D.

### Cơ chế của nhánh cấp 15

| Lớp | Vai trò | Cơ chế |
|---|---|---|
| 🍃 Du hiệp | Vừa chạy vừa bắn | 🍃 **Nhịp rừng**: Di chuyển +1 mỗi giây, bắn trúng +1, né được đòn +2, tối đa 10; đứng lâu thì tụt. Mỗi điểm +0,8% tốc chạy, +1% tầm xa. Hòa vào rừng tiêu Nhịp rừng. |
| 🎯 Thiện xạ | Đứng yên, một phát nặng | 🎯 **Ngắm**: Đứng yên +1,5 mỗi giây, tối đa 5; đi hơn 1 giây thì tụt nhanh. Mỗi điểm +3% tầm xa và bắn xa thêm 0,3 ô. Phát bắn chuẩn tiêu hết. |
| 🌈 Cung nguyên tố | Tên lửa, băng, sét | 🌈 **Nguyên tố**: Mỗi kỹ năng +1, mỗi điểm +2% sát thương kỹ năng. Đủ 5 thì nổ quanh mình 2,8 ô: ×1,5 và làm chậm 40% trong 2 giây. |
| 🐾 Thợ săn thú | Cung và bạn thú | 🐾 **Bản năng**: Bạn thú đánh trúng +1, tối đa 10. Mỗi điểm bạn thú +2% sát thương, mình +0,7% tầm xa. Cùng vồ mồi tiêu hết. |
| 🔩 Nỏ thủ | Băng đạn, xả rồi nạp | 🔋 **Băng đạn**: Bắt đầu đầy 6, tự nạp 0,4 mỗi giây, hạ quái +1. Mỗi viên còn trong băng +2% tốc độ đánh. Các chiêu nỏ tiêu đạn. |
| 🌑 Ám tiễn | Ẩn thân, phục kích | 🌑 **Bóng tối**: Chí mạng +1, hạ quái +2, né được đòn +1, ẩn thân cho sẵn nhiều điểm; tối đa 10. Mỗi điểm +0,5% chí mạng, +2% sát thương chí mạng. Tên đoạt hồn tiêu hết. |

### Lớp cấp 15

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🍃 Du hiệp | Xạ thủ | Chạy nhanh +4%, sát thương tầm xa +5%. | 🍃 Bắn lướt E, 👟 Chân gió D, ✴️ Tên tám hướng D, 🌳 Hòa vào rừng C, 🌪️ Bão rừng B ★ |
| 🎯 Thiện xạ | Xạ thủ | Chí mạng +4%. Đứng yên 1 giây thì gây thêm 8% sát thương. | 🎯 Phát bắn chuẩn E, 📍 Dấu thợ săn D, 📌 Ghim chân D, 🤫 Nín thở C, ☄️ Phát bắn định mệnh B ★ |
| 🌈 Cung nguyên tố | Xạ thủ | Sát thương kỹ năng +8%, hiệu ứng gây lên quái lâu hơn 15%. | 🔥 Hỏa tiễn E, ❄️ Băng tiễn D, ⚡ Lôi tiễn D, 🌀 Bước nguyên tố C, 🌈 Tam nguyên tiễn B ★ |
| 🐾 Thợ săn thú | Xạ thủ | Sát thương tầm xa +4%, bạn thú +10% máu. Gây thêm 15% sát thương lên thú. | 🐕 Gọi chó săn E, 🐍 Tên tẩm độc D, 🐾 Cùng vồ mồi D, 🕸️ Bẫy thú C, 🦁 Kẻ săn mồi đỉnh cao B ★ |
| 🔩 Nỏ thủ | Xạ thủ | Sát thương tầm xa +5%, xuyên 6 giáp. | 🔩 Phát nỏ nặng E, 🎇 Bắn chùm D, 🔋 Nạp nhanh D, 📌 Chông sắt C, 💥 Xả cả băng B ★ |
| 🌑 Ám tiễn | Xạ thủ | Sát thương chí mạng +12%, bắn từ sau lưng +10%. Ban đêm thêm +8%. | 👤 Phủ bóng E, 🌑 Ám tiễn D, 🌫️ Màn khói D, 💜 Tên đoạt hồn C, 🌚 Nhật thực B ★ |

### Lớp cấp 30

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🌲 Kiểm lâm | Du hiệp | Hiệu ứng gây lên quái lâu hơn 15%. Quái bị trói nhận thêm 15% sát thương, quái bị chậm thêm 8%. | 🌱 Bẫy rễ B, 🌲 Rễ cổ thụ A |
| 🐍 Thợ săn hoang | Du hiệp | Đòn thường có 35% gây độc 4 giây (12% đòn mỗi giây). Tốc độ đánh +4%. | 🏹 Loạt tên B, 🐆 Săn đuổi A |
| 🔭 Xạ thủ tinh nhuệ | Thiện xạ | Bắn xa thêm 1,5 ô, xuyên 6 giáp. Quái cách từ 7 ô trở lên nhận thêm 12%. | 🍢 Xiên hàng B, ✋ Giữ khoảng cách A |
| 💀 Mắt tử thần | Thiện xạ | Sát thương chí mạng +15%. Quái dưới 35% máu nhận thêm 15%. | 👁️ Điểm yếu B, 💀 Tên kết liễu A |
| 🔥 Hỏa cung | Cung nguyên tố | Sát thương theo thời gian +15%. Đòn thường có 30% làm bỏng 3 giây (12% đòn mỗi giây). | 🌋 Cánh đồng lửa B, 💥 Kích hỏa A |
| ❄️ Băng cung | Cung nguyên tố | Đòn thường có 35% làm chậm 25% trong 2 giây. Quái đang chậm nhận thêm 8% sát thương. | 🧊 Ngục băng B, 💎 Vỡ băng A |
| 🦅 Ưng sĩ | Thợ săn thú | Sát thương tầm xa +3%, bắn xa thêm 1 ô. Quái bị đánh dấu nhận thêm 8%. | 🦅 Thả ưng B, 🌠 Ưng bổ nhào A |
| 🐺 Kẻ rình thú | Thợ săn thú | Bạn thú +10% máu, mỗi con còn sống cho mình +2% sát thương. Gây thêm 15% lên thú. | 🐺 Tiếng hú B, 🦷 Bẫy hàm sắt A |
| 🧨 Thợ công thành | Nỏ thủ, Kỹ sư | Gây thêm 15% sát thương lên boss. Sát thương kỹ năng +8%, chạy chậm hơn 3%. | 🧨 Tên nổ B, 🏰 Nỏ phá thành A |
| 💨 Liên xạ | Nỏ thủ, Kỹ sư | Tốc độ đánh +10%. | 🎆 Nã liên hồi B, 🕸️ Lưới tên A |
| 👻 Thợ săn ma | Ám tiễn | Sát thương theo thời gian +15%. Quái bị nguyền rủa nhận thêm 10% sát thương. | 🔮 Tên nguyền B, 👻 Hóa hồn ma A |
| 🦇 Dạ hành | Ám tiễn, Sát thủ | Chí mạng +4%, chạy nhanh +4%. Ban đêm gây thêm 20% sát thương. | 🦇 Dạ bộ B, 🌌 Đêm sao rơi A |

### Danh hiệu

| Cấp | Danh hiệu | Tác dụng |
|---|---|---|
| 50 | Thần Tiễn | Sát thương tầm xa +6%, chí mạng +3%. |
| 50 | Khinh Vân | Chạy nhanh hơn 4%, máu tối đa +5%, nhận ít hơn 3% sát thương. |
| 50 | Độc Nha | Đòn thường có 30% gây độc 4 giây. Sát thương theo thời gian +12%. |
| 75 | Xuyên Vân | Bắn xa thêm 1 ô, xuyên 12 giáp. Đánh mục tiêu cách từ 5 ô đau hơn 8%. |
| 75 | Lưu Phong | Máu tối đa +10%. Khi máu dưới 40%: quái đánh trượt mình trong 2,5 giây (45 giây một lần). |
| 75 | Truy Hồn | Chí mạng đánh dấu quái 5 giây: nó nhận thêm 10% sát thương từ mọi người. Mỗi lần hạ quái rút 1 giây hồi chiêu. |
| 100 | Thiên Cung | Sát thương tầm xa +8%, sát thương chí mạng +15%. Đứng yên 1 giây thì đòn mạnh thêm 8%. Tuyệt kỹ đầu tiên trên thanh mạnh hơn 35%. |
| 100 | Vô Ảnh | Máu tối đa +5%, nhận ít hơn 8% sát thương, chạy nhanh hơn 5%. Khi máu dưới 35%: ẩn thân 4 giây, đòn ra khỏi bóng tối mạnh hơn 80% (60 giây một lần). Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 15%. |
| 100 | Vạn Tiễn | Đánh nhanh hơn 18%, hồi chiêu nhanh hơn 12%, kỹ năng tốn ít hơn 20% thể lực, nhưng sát thương tầm xa giảm 5%. Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 35%. |

## 🔮 Pháp sư

Phép thuật, sát thương từ xa. Sát thương phép +10%, kỹ năng tốn ít hơn 10% thể lực.

Kỹ năng: ✴️ Tia ma pháp F, 💫 Bùng nổ ma lực E, 🌠 Dịch chuyển E, 🔰 Lá chắn ma pháp D.

### Cơ chế của nhánh cấp 15

| Lớp | Vai trò | Cơ chế |
|---|---|---|
| 🔥 Hỏa pháp sư | Bỏng, sát thương vùng | 🌡️ **Nhiệt**: Mỗi lần vết bỏng đốt quái +2, mỗi kỹ năng +8. Mỗi 10 Nhiệt: +1,5% sát thương phép. Đầy thì Bùng cháy 6 giây: +20% sát thương nhưng nhận thêm 10%, Nhiệt về 0. Nguội dần sau 5 giây không tăng. |
| ❄️ Băng pháp sư | Làm chậm, đóng băng | 🧊 **Hàn khí**: Các chiêu làm chậm +1, đòn chí mạng +0,5. Mỗi điểm: +2% sát thương phép, nhận ít hơn 1% sát thương. Tan dần sau 10 giây không tăng. Tiêu để đóng băng. |
| ⚡ Lôi pháp sư | Sét lan, dồn sát thương | 🔋 **Tích điện**: Mỗi kỹ năng +2, mỗi chí mạng +1. Mỗi điểm: +1% chí mạng. Đầy thì phóng hết: sét đánh mọi quái trong 4 ô, sát thương ×1,4 và choáng 0,5 giây. Rò dần sau 6 giây không tăng. |
| ⛰️ Thổ pháp sư | Phòng thủ, khống chế | 🧱 **Thạch giáp**: Tự mọc 1 mảnh mỗi 5 giây; mỗi 10% máu bị mất +0,5 mảnh. Mỗi mảnh: thủ +3. Ném thạch giáp thì tiêu hết. |
| 🌌 Bí pháp sư | Quản lý ma lực, sát thương thuần | 🔵 **Ma lực**: Bắt đầu đầy, tự hồi 4 mỗi giây, đòn thường trúng +3. Mỗi 10 ma lực đang có: +1,5% sát thương phép. Chiêu bí pháp tiêu ma lực. |
| 🌑 Ám pháp sư | Nguyền rủa, suy yếu, hút máu | 🌘 **Hắc ám**: Mỗi lần lời nguyền gặm quái +0,4, hạ quái +1. Mỗi điểm: sát thương theo thời gian +1,5%. Tan dần sau 8 giây không tăng. Tiêu để hút máu. |
| 🍀 Mộc pháp sư | Trói, độc, tự hồi máu | 🍃 **Sinh khí**: Hồi máu +1, mỗi kỹ năng +0,5, trói quái thêm +2. Mỗi điểm: sức hồi máu +1,5%, sát thương phép +0,6%. Héo dần sau 10 giây không tăng. Bùng nổ tự nhiên tiêu hết. |

### Lớp cấp 15

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🔥 Hỏa pháp sư | Pháp sư | Đòn thường có 25% làm bỏng (0,15 đòn mỗi giây, 4 giây). +6% sát thương lên quái đang bỏng. | 🔥 Cầu lửa E, 🐲 Phun lửa D, ♨️ Đất cháy D, 💥 Bùng hất C, ☄️ Mưa thiên thạch B ★ |
| ❄️ Băng pháp sư | Pháp sư | Đòn thường có 30% làm chậm 25% trong 2 giây. +8% sát thương lên quái đang chậm. | 🔷 Thương băng E, ❄️ Băng giá D, 🧊 Ngục băng D, 🐚 Vỏ băng C, 🌨️ Độ không tuyệt đối B ★ |
| ⚡ Lôi pháp sư | Pháp sư | Chí mạng +5%, đánh nhanh hơn 4%. | ⚡ Sét đánh E, 🔗 Sét lan D, 👟 Bước chớp D, 💡 Cầu sét C, 🌩️ Lôi phạt B ★ |
| ⛰️ Thổ pháp sư | Pháp sư | Thủ +8, sát thương kỹ năng +4%. | 🥌 Ném thạch giáp E, 🦔 Gai đá D, 👣 Đất lún D, 🐢 Vỏ đá C, 🌍 Đại địa chấn B ★ |
| 🌌 Bí pháp sư | Pháp sư | Sát thương kỹ năng +8%. | 🔵 Cầu ma pháp E, 🎇 Phi đạn bí thuật D, 🧘 Tĩnh tâm D, ⏳ Ngưng đọng C, 🌌 Bão ma pháp B ★ |
| 🌑 Ám pháp sư | Pháp sư | Đòn thường có 25% nguyền rủa (0,15 đòn mỗi giây, 4 giây). Hút 2% sát thương gây ra thành máu. | 🧿 Lời nguyền E, 🖤 Hút bóng D, 💔 Suy nhược D, 👤 Màn bóng tối C, 🌒 Nhật thực B ★ |
| 🍀 Mộc pháp sư | Pháp sư | Sức hồi máu +10%, sát thương phép +3%; +8% sát thương lên quái bị trói. | 🌵 Gai độc E, 🌸 Bùng nổ tự nhiên D, 🌱 Rễ trói D, 🌰 Áo vỏ cây C, 🌪️ Thịnh nộ thiên nhiên B ★ |

### Lớp cấp 30

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🧨 Hỏa thuật sư | Hỏa pháp sư | Sát thương theo thời gian +15%; đòn chí mạng làm bỏng (0,25 đòn mỗi giây, 4 giây). Nhận thêm 3% sát thương. | 🧨 Kích nổ B, 🎆 Lửa lan A |
| 🌋 Hiền giả địa ngục | Hỏa pháp sư | Mỗi quái trong 6 ô sau con đầu: +3% sát thương, tối đa +12%. Đi chậm hơn 4%. | 🌅 Biển lửa B, 🌋 Núi lửa phun A |
| 💎 Phù thủy băng | Băng pháp sư | +30% sát thương lên quái đóng băng; chí mạng +3%. | 🔨 Đập vỡ B, 📌 Mưa băng nhọn A |
| 🏔️ Băng vương | Băng pháp sư | Thủ +8, hiệu ứng lên quái lâu hơn 15%, sát thương kỹ năng +5%. Đi chậm hơn 5%. | ☃️ Bão tuyết B, 🛡️ Giáp băng vĩnh cửu A |
| 🌩️ Phong lôi sư | Lôi pháp sư | Mỗi quái trong 5 ô sau con đầu: +3% sát thương, tối đa +12%. Chạy nhanh hơn 4%. | 🌪️ Tâm bão B, 🕸️ Lưới sét A |
| 🔱 Lôi thần | Lôi pháp sư | Sát thương chí mạng +15%; +10% sát thương khi chỉ có một quái trong 5 ô. | 🔱 Thiên lôi B, 👊 Lôi thể A |
| 🧭 Địa sư | Thổ pháp sư | +10% sát thương lên quái bị trói, +5% lên quái bị chậm; hiệu ứng lên quái lâu hơn 15%. | 🕳️ Hố lún B, 🌵 Tường gai ngầm A |
| 🏛️ Thổ hiền | Thổ pháp sư | Nhận ít hơn 5% sát thương, máu tối đa +6%, dội lại 10% sát thương. Đi chậm hơn 4%. | 🛡️ Khiên đá che chở B, 🥁 Địa chấn gọi mời A |
| 🧙 Đại pháp sư | Bí pháp sư | Sát thương phép +8%. Máu tối đa −4%. | 🌟 Tia hủy diệt B, 🔆 Quá tải ma lực A |
| 📜 Bậc thầy phép | Bí pháp sư | Hồi chiêu ngắn hơn 8%; mỗi quái hạ được rút 0,5 giây mọi hồi chiêu. | 🎴 Liên chú B, 🌈 Lá chắn nguyên tố A |
| 🕸️ Hắc thuật sư | Ám pháp sư | Sát thương theo thời gian +12%; +5% sát thương lên quái bị suy yếu. | 🦇 Lan nguyền B, 😱 Tuyệt vọng A |
| 🕳️ Hư không sư | Ám pháp sư | Xuyên 15 giáp, sát thương phép +4%. Máu tối đa −4%. | ⚫ Hố đen B, ➰ Tia hư không A |
| 🌿 Druid | Mộc pháp sư | Sát thương theo thời gian +12%, sức hồi máu +8%. | 💞 Vòng hồi phục B, 🌾 Rừng gai A |
| 🌳 Hiền giả hoang dã | Mộc pháp sư | Cây gọi ra: máu +20%, sát thương +10%. Mỗi cây còn sống: +3% sát thương của mình. | 🌳 Đánh thức thần cây B, 🌲 Rừng mọc A |

### Danh hiệu

| Cấp | Danh hiệu | Tác dụng |
|---|---|---|
| 50 | Cuồng Pháp | Sát thương phép +8%. |
| 50 | Hộ Pháp | Máu tối đa +7%, +8 thủ. |
| 50 | Tốc Niệm | Hồi chiêu nhanh hơn 8%, kỹ năng tốn ít hơn 12% thể lực. |
| 75 | Thiên Kiếp | Sát thương kỹ năng +7%, chí mạng +4%, sát thương chí mạng +10%. |
| 75 | Huyền Giáp | +14 thủ. Khi máu dưới 40%: nhận ít hơn 50% sát thương trong 5 giây (60 giây một lần). |
| 75 | Chú Ấn | Chí mạng +3%. Mỗi đòn chí mạng nguyền rủa quái 4 giây. Sát thương theo thời gian +12%, hiệu ứng mình gây dài hơn 12%. |
| 100 | Chí Tôn | Sát thương phép +12%, chí mạng +5%. Tuyệt kỹ đầu tiên trên thanh mạnh hơn 35%. |
| 100 | Trường Sinh | Máu tối đa +10%, nhận ít hơn 5%. Hồi 2% sát thương gây ra. Khi máu dưới 30%: hồi 8% máu tối đa mỗi giây trong 4 giây (75 giây một lần). Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 15%. |
| 100 | Vạn Pháp | Hồi chiêu nhanh hơn 16%, mỗi lần hạ quái rút thêm 2 giây. Bù lại sát thương kỹ năng giảm 5%. Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 35%. |

## ⚕️ Thầy thuốc

Hồi máu, giải độc, tự vệ bằng thánh quang. Sức hồi máu +15%, sát thương phép +5%; đồ ăn, băng gạc, thuốc hồi thêm 30%; bệnh hết nhanh hơn 30%.

Kỹ năng: 💗 Chữa thương F, ✨ Thanh tẩy E, 🌟 Tia thánh E, 🙏 Khiên cầu nguyện D.

### Cơ chế của nhánh cấp 15

| Lớp | Vai trò | Cơ chế |
|---|---|---|
| ✝️ Giáo sĩ | Cân bằng giữa trừng phạt và cứu chữa | 🙏 **Đức tin**: Đòn trúng +0,7, hồi máu +1, hạ quái +1. Mỗi điểm: sát thương phép và sức hồi máu +0,8%. Vơi dần sau 10 giây không tăng. Phép lớn tiêu Đức tin. |
| 📿 Tư tế | Khiên, giữ khoảng cách | 🕊️ **Ân điển**: Tự tăng 1 điểm mỗi 2,5 giây, trúng đòn thì mất hết. Mỗi điểm: sức hồi máu +2,5%, sát thương phép +1,5%, nhận ít hơn 1% sát thương. |
| 🌼 Thầy thuốc rừng | Hồi máu dần, phấn hoa, dây leo | 🌱 **Mầm sống**: Hồi máu +1, đòn trúng +0,4, vết độc hay chảy máu gặm quái +0,2. Mỗi mầm: sức hồi máu +1,2%. Đủ mầm thì nở hoa: hồi 2% máu mỗi giây trong 5 giây, quái trong 3,5 ô chịu ×1 sát thương và yếu đi 15% trong 4 giây. |
| 🔨 Chiến giáo sĩ | Cận chiến, vừa đánh vừa hồi | ⚔️ **Chiến ý**: Đòn trúng +1, đỡ đòn +1, mỗi 10% máu bị mất +0,5. Mỗi điểm: cận chiến +1%, thủ +0,8. Nguội dần sau 5 giây không tăng. |
| 👻 Linh y | Gom linh hồn, linh thú trợ chiến | 💠 **Linh hồn**: Hạ quái +2, hồi máu +1, chí mạng +0,5. Mỗi linh hồn: sát thương phép và sức hồi máu +1%. Tan dần sau 20 giây không tăng. |
| ⚗️ Giả kim sư | Ném bình độc, lửa, thuốc | 🧫 **Hóa chất**: Mỗi kỹ năng dùng xong +1. Không tự mất. Mỗi điểm: sát thương kỹ năng +2,5%. Bình pha lớn tiêu hóa chất. |

### Lớp cấp 15

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| ✝️ Giáo sĩ | Thầy thuốc | Sát thương phép và sức hồi máu +5%; +8% sát thương lên xác sống. | ⚡ Trừng phạt E, 💛 Đất thánh D, 🛐 Ban phước D, 💖 Đại hồi phục C, 🌅 Thánh địa B ★ |
| 📿 Tư tế | Thầy thuốc | Sức hồi máu +6%, nhận ít hơn 4% sát thương. | 📿 Chuỗi ánh sáng E, 💞 Vòng sinh mệnh D, ✋ Quở trách D, 🕊️ Ban ân C, 🌈 Phép màu B ★ |
| 🌼 Thầy thuốc rừng | Thầy thuốc | Sức hồi máu +6%, sát thương phép +3%, hồi thể lực nhanh hơn 10%. | 🌿 Roi dây leo E, 💚 Tái sinh D, 🌼 Phấn hoa độc D, 🌷 Áo cánh hoa C, 🏵️ Vườn nở rộ B ★ |
| 🔨 Chiến giáo sĩ | Thầy thuốc | Sát thương cận chiến +12%, 5% đỡ đòn, hút 2% sát thương gây ra thành máu. | 🔨 Búa phán xét E, 👣 Giậm thánh D, 🐂 Xông trận D, 🙏 Chiến nguyện C, 🔥 Thánh nộ B ★ |
| 👻 Linh y | Thầy thuốc | Hạ một quái hồi 3% máu tối đa; sát thương phép +4%, sức hồi máu +4%. | 💠 Roi hồn E, 🦉 Linh thú D, 💞 Dẫn hồn D, 👻 Hóa hồn C, 🎵 Khúc cầu siêu B ★ |
| ⚗️ Giả kim sư | Thầy thuốc | Sát thương theo thời gian +10%, hồi chiêu ngắn hơn 3%; đồ ăn, thuốc hồi thêm 20%. | ☁️ Khí độc E, 🧨 Bình cháy nổ D, 🧃 Bình hồi máu D, 💨 Bình khói C, ⚗️ Hỗn hợp đại nổ B ★ |

### Lớp cấp 30

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| ⚜️ Đại giáo sĩ | Giáo sĩ | Sức hồi máu +12%, kỹ năng tốn ít hơn 5% thể lực. Sát thương phép −4%. | 🌞 Hào quang chữa lành B, 🎶 Thánh ca A |
| ⚖️ Thần quan | Giáo sĩ | Sát thương phép +6%, thêm 10% lên xác sống. Sức hồi máu −5%. | ⚖️ Phán quyết thánh B, ☀️ Thương mặt trời A |
| ⛪ Giám mục | Tư tế | Nhận ít hơn 4% sát thương, máu tối đa +6%, sát thương kỹ năng +3%. Đi chậm hơn 4%. | ⛪ Khiên giáo đường B, 🏮 Rước sáng A |
| 😇 Thánh nhân | Tư tế | Sát thương phép +5%. Khi máu xuống dưới 30%: hồi 4% mỗi giây trong 5 giây (60 giây một lần). Thủ −4. | 👼 Cứu rỗi B, 💫 Thánh quang A |
| 🌺 Druid chữa lành | Thầy thuốc rừng | Sức hồi máu +10%, hồi chiêu ngắn hơn 3%. | 💐 Vòng hoa B, 🌸 Bão cánh hoa A |
| 🌲 Người giữ rừng | Thầy thuốc rừng | Máu tối đa +5%, cây gọi ra +25% máu; +10% sát thương lên quái bị trói. | 🌳 Trồng cây sự sống B, 🕸️ Lồng rễ A |
| 🥁 Tư tế chiến tranh | Chiến giáo sĩ | Cận chiến +6%, đánh nhanh hơn 5%. Nhận thêm 3% sát thương. | 🥁 Trống trận B, 🌠 Búa trời giáng A |
| 🛡️ Hộ thần | Chiến giáo sĩ | 8% đỡ đòn, dội lại 15% sát thương phải nhận, thủ +5. | 🔆 Phản sáng B, 🌄 Khiên bình minh A |
| 🧵 Người vá hồn | Linh y | Hút 3% sát thương gây ra thành máu, sát thương phép +4%. | 🌀 Rút hồn B, 🧵 Vá hồn A |
| 🕯️ Tư tế linh hồn | Linh y | Hộ linh ở lâu hơn 20%, máu +20%. Mỗi hộ linh còn sống: +4% sát thương của mình. | 🕯️ Mời hộ linh B, 💥 Giải thoát A |
| ☣️ Bậc thầy bình thuốc | Giả kim sư | Sát thương theo thời gian +12%, hiệu ứng lên quái lâu hơn 10%. Sức hồi máu −5%. | 🧪 Axit ăn mòn B, 💣 Bom độc chùm A |
| 🍷 Giả kim sinh mệnh | Giả kim sư | Sức hồi máu +10%, thể lực tối đa +8%; đồ ăn, thuốc hồi thêm 20%. | 🍷 Tiên dược B, 💪 Thuốc tăng lực A |

### Danh hiệu

| Cấp | Danh hiệu | Tác dụng |
|---|---|---|
| 50 | Từ Bi | Hồi máu +10%, hồi chiêu nhanh hơn 4%. |
| 50 | Kiên Tâm | Máu tối đa +8%, nhận ít hơn 4% sát thương. |
| 50 | Thánh Phạt | Mọi sát thương +9%, đánh xác sống đau hơn 8%, nhưng hồi máu giảm 5%. |
| 75 | Thánh Quang | Hồi máu +12%, hồi chiêu nhanh hơn 5%, kỹ năng tốn ít hơn 10% thể lực. |
| 75 | Hộ Mệnh | +12 thủ. Khi máu dưới 35%: hồi 6% máu tối đa mỗi giây trong 5 giây (60 giây một lần). |
| 75 | Phán Quan | Mọi sát thương +5%. Đòn thường có 30% làm quái đánh yếu đi 15% trong 4 giây, và quái đang yếu nhận thêm 8% từ đòn của mình. |
| 100 | Cứu Thế | Hồi máu +18%, hồi chiêu nhanh hơn 7%, thuốc và đồ ăn hồi thêm 20% máu. Tuyệt kỹ đầu tiên trên thanh mạnh hơn 35%. |
| 100 | Vĩnh Sinh | Máu tối đa +12%, nhận ít hơn 6%. Khi máu dưới 30%: nhận ít hơn 60% trong 5 giây (60 giây một lần). Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 20%. |
| 100 | Thiên Sứ | Mọi sát thương +10% và hồi 3% sát thương gây ra. Mỗi lần hạ quái rút 1,5 giây hồi chiêu. Tuyệt kỹ đầu tiên trên thanh mạnh hơn 15%, hồi nhanh hơn 20%. |

## 👻 Triệu hồi sư

Đánh cùng linh thú. Sát thương phép +6%. Vật triệu hồi +10% sát thương, +10% máu và gánh thay 5% sát thương mình nhận.

Kỹ năng: 🐺 Gọi linh thú F, 🔗 Khế ước hồn E, 🔔 Thu hồi E, 📯 Ra lệnh D.

### Cơ chế của nhánh cấp 15

| Lớp | Vai trò | Cơ chế |
|---|---|---|
| 🌀 Triệu hồi nguyên tố | Tinh linh có hạn giờ, nổ dây chuyền | 🌀 **Cộng hưởng**: Tinh linh đánh trúng +3, dùng kỹ năng +8. Đầy 100 thì nổ nguyên tố quanh mình: ×2 sát thương trong 3,5 ô và làm bỏng, rồi tích lại từ đầu. Mỗi điểm: vật triệu hồi +0,1% sát thương. |
| 🐻 Triệu hồi thú | Một thú lớn, càng đánh càng mạnh | 🐾 **Gắn bó**: Thú đánh trúng +1, hạ quái +3. Không tự giảm, nhưng một con thú chết là mất 100. Mỗi điểm: vật triệu hồi +0,12% sát thương, +0,2% máu. |
| 💀 Triệu hồi xương | Đội xương đông, chết thì dựng lại | 🦴 **Hài cốt**: Hạ quái +2, lính xương chết +1, đòn của mình trúng +0,3. Không tự giảm. Dùng để dựng thêm lính hoặc nổ xác. Mỗi hài cốt: vật triệu hồi +1% sát thương. |
| 🕯️ Triệu hồi linh hồn | Hỗ trợ, hào quang cho cả đội | 🕯️ **Linh lực**: Tự hồi 2 mỗi giây, linh hồn đánh trúng +1, mỗi lần hồi máu +2, hạ quái +5. Dùng cho khiên và xích hồn. Mỗi điểm: sát thương phép +0,1%, hồi máu +0,1%. |
| 🗿 Triệu hồi golem | Golem chắn trước, sửa liên tục | 🔋 **Lõi năng lượng**: Tự nạp 1 mỗi giây, golem đánh trúng +4, mình mất 10% máu +8. Dùng để sửa golem, choáng quái và quá tải. Mỗi điểm: +0,1 thủ, vật triệu hồi +0,1% máu. |
| 😈 Triệu hồi quỷ | Mạnh nhất, trả bằng máu của mình | 🍷 **Huyết khế**: Hạ quái +12, quỷ đánh trúng +1, mình mất 10% máu +6. Thu lại thành máu, hoặc giữ đầy để quỷ hăng. Mỗi điểm: vật triệu hồi +0,1% sát thương. |

### Lớp cấp 15

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🌀 Triệu hồi nguyên tố | Triệu hồi sư | Vật triệu hồi +6% sát thương, ở lại lâu hơn 15%. Sát thương kỹ năng +5%. | 🌀 Gọi tinh linh E, ⚡ Tia nguyên tố D, 🌈 Vùng nguyên tố D, 💥 Kích nổ C, 🎆 Đại hòa âm B ★ |
| 🐻 Triệu hồi thú | Triệu hồi sư | Vật triệu hồi +8% sát thương, +12% máu. Mình đánh thú hoang đau hơn 10%. | 🐻 Kết bạn gấu rừng E, 🐾 Vuốt hoang D, 🎯 Săn con này! D, 📢 Tiếng gầm C, 🌕 Hóa thú nguyên thủy B ★ |
| 💀 Triệu hồi xương | Triệu hồi sư | Vật triệu hồi +5% sát thương. Mỗi vật triệu hồi còn sống: mình đánh đau hơn 1%. | 💀 Dựng xương E, 🦴 Giáo xương D, ⚱️ Quật mộ D, ☠️ Nổ xác C, ⚰️ Đạo quân tử thi B ★ |
| 🕯️ Triệu hồi linh hồn | Triệu hồi sư | Sát thương phép +7%, hồi máu +10%. Vật triệu hồi +10% máu. | 🕯️ Gọi linh hồn E, 👻 Hồn tiễn D, 🛡️ Khiên linh hồn D, 💗 Linh hồn chữa lành C, 👥 Đạo quân linh hồn B ★ |
| 🗿 Triệu hồi golem | Triệu hồi sư | Vật triệu hồi +5% sát thương, +15% máu và gánh thêm 12% sát thương thay mình. | 🗿 Dựng golem E, 🌑 Ném đá D, 🔧 Sửa golem D, 👊 Nện đất C, 🔋 Quá tải lõi B ★ |
| 😈 Triệu hồi quỷ | Triệu hồi sư | Vật triệu hồi +10% sát thương. Hạ quái hồi 2,5% máu tối đa. Nhận thêm 5% sát thương. | 👺 Gọi tiểu quỷ E, 💅 Vuốt quỷ D, 💉 Thu huyết khế D, 😈 Gọi quỷ chiến C, 📜 Ký huyết khế B ★ |

### Lớp cấp 30

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| 🔥 Triệu hồi lửa | Triệu hồi nguyên tố | Vật triệu hồi +8% sát thương, sát thương theo thời gian +15%. Quái đang bỏng nhận thêm 8% từ đòn của mình. | 🕯️ Gọi tinh linh lửa B, ♨️ Hỏa ấn A |
| ❄️ Triệu hồi băng | Triệu hồi nguyên tố | Vật triệu hồi +6% sát thương. Hiệu ứng mình gây dài hơn 15%. Quái đang chậm nhận thêm 10% từ đòn của mình. | ⛄ Gọi tinh linh băng B, ❄️ Vòng băng A |
| 🌩️ Triệu hồi bão | Triệu hồi nguyên tố | Vật triệu hồi +5% sát thương. Mình đánh nhanh hơn 6%, hồi chiêu nhanh hơn 5%. | 🎇 Gọi tinh linh sét B, 🌩️ Sét lan A |
| 🌋 Triệu hồi đất | Triệu hồi nguyên tố | Vật triệu hồi +6% sát thương, +15% máu. Mình +8 thủ. | 🗿 Gọi tinh linh đất B, ⛰️ Cột đá A |
| 🐗 Chủ thú | Triệu hồi thú | Vật triệu hồi +9% sát thương, +15% máu, gánh thêm 5% sát thương thay mình. | 🐗 Gấu chiến B, 🐾 Cùng vồ A |
| 🐺 Tiếng gọi hoang dã | Triệu hồi thú | Thêm 1 chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi 14%. Mỗi con còn sống: mình đánh đau hơn 1%. | 🐺 Gọi bầy sói B, 🌙 Tiếng hú A |
| 🦅 Nuôi ưng | Triệu hồi thú | Vật triệu hồi +5% sát thương. Chạy nhanh hơn 3%. Đánh mục tiêu cách từ 5 ô đau hơn 10%. | 🦅 Thả ưng B, 💨 Bổ nhào A |
| 🐉 Thuần long | Triệu hồi thú | Vật triệu hồi +6% sát thương. Sát thương theo thời gian +12%, sát thương phép +5%. | 🥚 Rồng con B, 🔥 Hơi thở rồng A |
| ⚰️ Triệu hồi tử thần | Triệu hồi xương | Sát thương kỹ năng +8%, hồi chiêu nhanh hơn 5%. Hạ quái hồi 1% máu tối đa. Mỗi lính chết cho thêm 0,5 hài cốt. | 💣 Xương tự bạo B, ⚰️ Hiến tế A |
| 🏹 Cốt tướng | Triệu hồi xương | Thêm 1 chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi 14%. Vật triệu hồi +15% máu. | 🏹 Cung xương B, 🛡️ Hàng khiên A |
| 🧟 Tử linh sư | Triệu hồi xương | Vật triệu hồi +5% sát thương, sát thương theo thời gian +15%, hồi máu +10%. Quái bị nguyền nhận thêm 10% từ đòn của mình. | 🧟 Gọi xác B, 🖤 Hút sinh lực A |
| 🧵 Người giữ xác | Triệu hồi xương | Vật triệu hồi +8% sát thương, +20% máu, gánh thêm 6% sát thương thay mình. | 🍖 Đồ tể xác B, 🧵 Khâu vá A |
| 🛡️ Linh hồn hộ mệnh | Triệu hồi linh hồn | Mình +8 thủ, nhận ít hơn 4%. Vật triệu hồi +5% sát thương, +15% máu. | 👼 Gọi hộ linh B, 🔵 Kết giới A |
| 🏮 Người giữ hồn | Triệu hồi linh hồn | Vật triệu hồi +8% sát thương. Hạ quái hồi 1,5% máu tối đa, rút 0,4 giây hồi chiêu và cho thêm 5 Linh lực. | 💀 Gặt hồn B, 🔗 Xích hồn A |
| 🌟 Gọi tinh tú | Triệu hồi linh hồn | Vật triệu hồi +5% sát thương. Chí mạng +5%, sát thương chí mạng +12%. | ⭐ Gọi tinh linh sao B, 🌠 Mưa sao A |
| ⛰️ Chủ golem đá | Triệu hồi golem | Vật triệu hồi +6% sát thương, +20% máu, gánh thêm 8% sát thương thay mình. Mình +10 thủ. | ⛰️ Golem tảng B, 🌵 Gai đá A |
| ⚙️ Cơ giáp sắt | Triệu hồi golem | Vật triệu hồi +9% sát thương. Mình xuyên 10 giáp, sát thương kỹ năng +4%. | 🤖 Cơ giáp pháo B, 🛸 Máy sửa bay A |
| 💠 Triệu hồi pha lê | Triệu hồi golem | Vật triệu hồi +5% sát thương. Sát thương phép +5%, hồi chiêu nhanh hơn 5%. | 🔷 Golem pha lê B, 💠 Tia khúc xạ A |
| 👺 Gọi quỷ lửa | Triệu hồi quỷ | Vật triệu hồi +6% sát thương. Mình càng mất máu đánh càng đau, tối đa +20%. Sát thương theo thời gian +12%. | 🐕 Chó địa ngục B, 🔥 Lửa máu A |
| 🐙 Triệu hồi vực thẳm | Triệu hồi quỷ | Vật triệu hồi +6% sát thương, ở lại lâu hơn 20%. Hiệu ứng mình gây dài hơn 15%, xuyên 8 giáp. | 🐙 Xúc tu vực thẳm B, 🕳️ Hố vực A |
| ⛓️ Trói quỷ | Triệu hồi quỷ | Vật triệu hồi +5% sát thương, +10% máu, gánh thêm 12% sát thương thay mình. Nhận ít hơn 5%. | ⛓️ Quỷ đeo xích B, 🔗 Xiềng xích A |

### Lớp cấp 50

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới |
|---|---|---|---|
| ☄️ Kẻ gọi hỏa ngục | Triệu hồi lửa, Triệu hồi băng, Triệu hồi bão, Triệu hồi đất | Vật triệu hồi +6% sát thương. Sát thương theo thời gian +20%, kỹ năng +6%. | 👹 Gọi Chúa lửa S, ☄️ Biển lửa SS ★ |
| 🧊 Băng đế | Triệu hồi lửa, Triệu hồi băng, Triệu hồi bão, Triệu hồi đất | Vật triệu hồi +5% sát thương. Hiệu ứng mình gây dài hơn 15%. Nhận ít hơn 4%. Quái đóng băng nhận thêm 20% từ đòn của mình. | 👸 Gọi Nữ hoàng băng S, 🧊 Kỷ băng hà SS ★ |
| 🌪️ Chúa bão | Triệu hồi lửa, Triệu hồi băng, Triệu hồi bão, Triệu hồi đất | Vật triệu hồi +5% sát thương. Chạy nhanh hơn 5%, đánh nhanh hơn 6%, chí mạng +3%. | 🌪️ Gọi Mắt bão S, 🌀 Tâm bão SS ★ |
| 🏔️ Thổ thần | nhiều lớp | Vật triệu hồi +8% sát thương, +15% máu, gánh thêm 8% sát thương thay mình. Mình +10 thủ. | 🏔️ Gọi Titan đất S, 🌋 Động đất SS ★ |
| 🐯 Chúa tể muôn thú | Chủ thú, Tiếng gọi hoang dã, Nuôi ưng, Thuần long | Vật triệu hồi +8% sát thương. Mình đánh boss đau hơn 8%, đánh quái dưới 35% máu đau hơn 12%. | 🐯 Hổ vương S, 🌘 Cuộc săn cuối SS ★ |
| 🌿 Hộ thần nguyên thủy | Chủ thú, Tiếng gọi hoang dã, Nuôi ưng, Thuần long | Vật triệu hồi +5% sát thương, +20% máu, gánh thêm 12% sát thương thay mình. Máu tối đa +6%. | 🐗 Heo rừng cổ đại S, 🌲 Vạn thú giẫm đạp SS ★ |
| 🌤️ Chúa trời xanh | Chủ thú, Tiếng gọi hoang dã, Nuôi ưng, Thuần long | Vật triệu hồi +4% sát thương. Chạy nhanh hơn 4%, chí mạng +3%. Đánh mục tiêu cách từ 6 ô đau hơn 8%. | 🌩️ Đại bàng sấm S, ⛈️ Trời sập SS ★ |
| 🐲 Long vương | Chủ thú, Tiếng gọi hoang dã, Nuôi ưng, Thuần long | Vật triệu hồi +5% sát thương. Sát thương phép +5%. Quái đang bỏng nhận thêm 10% từ đòn của mình. | 🐉 Rồng cổ S, 🐲 Long nộ SS ★ |
| 🌑 Tử đế | Triệu hồi tử thần, Cốt tướng, Tử linh sư, Người giữ xác | Vật triệu hồi +8% sát thương. Hạ quái rút 0,5 giây hồi chiêu. Quái dưới 30% máu nhận thêm 15% từ đòn của mình. | 🌑 Gọi Thần chết S, ⏳ Giờ đã điểm SS ★ |
| 👑 Cốt đế | Triệu hồi tử thần, Cốt tướng, Tử linh sư, Người giữ xác | Thêm 2 chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi 30%. Mỗi con còn sống: mình đánh đau hơn 1%. | ⚔️ Kỵ sĩ xương S, 👑 Ngai xương SS ★ |
| 🧿 Vu yêu | Triệu hồi tử thần, Cốt tướng, Tử linh sư, Người giữ xác | Vật triệu hồi +5% sát thương, sát thương theo thời gian +25%. Khi máu dưới 25%: hồi 5% máu tối đa mỗi giây trong 5 giây (90 giây một lần). | 👻 Hồn vu yêu S, 🧿 Vòng bất tử SS ★ |
| 🦠 Chúa tể xác sống | Triệu hồi tử thần, Cốt tướng, Tử linh sư, Người giữ xác | Vật triệu hồi +8% sát thương, +20% máu. Mình đánh xác sống đau hơn 12%, máu tối đa +5%. | 🧟 Cự thi S, 📣 Dậy đi! SS ★ |
| 🕊️ Linh vương | Linh hồn hộ mệnh, Người giữ hồn, Gọi tinh tú | Vật triệu hồi +5% sát thương, +15% máu. Hồi máu +12%, sát thương phép +5%, nhận ít hơn 3%. | 🎐 Linh hầu hoàng gia S, 🕊️ Vạn linh triều bái SS ★ |
| 🎭 Hồn sư | Linh hồn hộ mệnh, Người giữ hồn, Gọi tinh tú | Vật triệu hồi +8% sát thương. Sát thương phép +8%, hút 2% sát thương gây ra. Nhận thêm 5% sát thương. | 🎭 Tách hồn S, 🗡️ Xé hồn SS ★ |
| 🌠 Tinh đế | Linh hồn hộ mệnh, Người giữ hồn, Gọi tinh tú | Vật triệu hồi +5% sát thương. Sát thương kỹ năng +5%, chí mạng +3%. Chí mạng đánh dấu quái 4 giây: nó nhận thêm 6% sát thương. | 🦁 Tinh thú S, 🌌 Dải trời rơi SS ★ |
| 🤖 Khổng lồ sắt | Chủ golem đá, Cơ giáp sắt, Triệu hồi pha lê | Vật triệu hồi +9% sát thương, +12% máu. Mình xuyên 12 giáp, đánh boss đau hơn 8%. | 🦾 Khổng lồ sắt S, 🚀 Pháo lõi SS ★ |
| 💎 Pha lê đế | Chủ golem đá, Cơ giáp sắt, Triệu hồi pha lê | Vật triệu hồi +5% sát thương. Sát thương kỹ năng +8%, hồi chiêu nhanh hơn 6%. | 🔮 Lăng kính S, 💎 Vỡ vụn SS ★ |
| 🌶️ Chủ hỏa ngục | Gọi quỷ lửa, Triệu hồi vực thẳm, Trói quỷ | Vật triệu hồi +4% sát thương. Hạ quái hồi thêm 1,5% máu tối đa. Quái đang bỏng nhận thêm 12% từ đòn của mình. | 👹 Đại quỷ lửa S, 🌋 Cổng địa ngục SS ★ |
| 👁️ Chúa vực thẳm | Gọi quỷ lửa, Triệu hồi vực thẳm, Trói quỷ | Vật triệu hồi +4% sát thương. Mình xuyên 12 giáp. Quái đang yếu nhận thêm 12% từ đòn của mình. | 👾 Quái vật vực sâu S, 👁️ Miệng vực SS ★ |
| 👿 Quỷ vương | Gọi quỷ lửa, Triệu hồi vực thẳm, Trói quỷ | Mọi sát thương của mình +10%, vật triệu hồi +4%. Hút 3% sát thương gây ra. Nhận thêm 6% sát thương. | 🗡️ Quỷ tướng S, 👿 Hóa quỷ vương SS ★ |

### Danh hiệu

| Cấp | Danh hiệu | Tác dụng |
|---|---|---|
| 75 | Thống Soái | Vật triệu hồi +12% sát thương. Sát thương phép của mình +4%. |
| 75 | Cộng Sinh | Vật triệu hồi +20% máu và gánh thêm 12% sát thương thay mình. Máu tối đa +6%. |
| 75 | Thiên Quân | Thêm 1 chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi 26%. Mỗi con còn sống: mình đánh đau hơn 1%. |
| 100 | Chí Cao | Vật triệu hồi +18% sát thương, +10% máu. Sát thương phép của mình +5%. Tuyệt kỹ đầu tiên trên thanh mạnh hơn 35%. |
| 100 | Bất Diệt | Vật triệu hồi +25% máu, gánh thêm 12% sát thương thay mình. Nhận ít hơn 6%. Khi máu dưới 30%: hồi 8% máu tối đa mỗi giây trong 5 giây (75 giây một lần). Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 15%. |
| 100 | Vô Tận | Thêm 1 chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi 20%. Hồi chiêu nhanh hơn 10%, vật triệu hồi có hạn giờ ở lại lâu hơn 30%. Tuyệt kỹ đầu tiên trên thanh hồi nhanh hơn 35%. |

Ở cấp 50 triệu hồi sư lên lớp mới ở bảng trên. Người lên Kẻ gác đêm thì chọn danh hiệu cấp 50:

| Danh hiệu | Tác dụng |
|---|---|
| Vạn Linh | Vật triệu hồi gây thêm 10% sát thương. |
| Đồng Mệnh | Máu tối đa +5%, vật triệu hồi máu +12% và gánh 8% đòn đánh vào mình. |
| Tốc Hồn | Hồi chiêu nhanh hơn 8%, vật triệu hồi có hạn giờ ở lâu hơn 15%. |

## Nhánh hiếm

| Lớp | Tiến hóa từ | Nội tại | Kỹ năng mới | Điều kiện riêng |
|---|---|---|---|---|
| 🗡️ Sát thủ | Chiến binh, Xạ thủ | Chí mạng +5%. Quái còn đầy máu nhận thêm 25%. Hạ một con quái thì mọi hồi chiêu rút 1 giây. Máu tối đa −8%. | 🗡️ Đâm lén E, 👤 Bước bóng D, 🔪 Phi dao D, 🧪 Tẩm độc C, 💀 Vũ điệu tử thần B ★ | Cấp 15. Hạ 60 quái ban đêm |
| ⛏️ Thợ khai thác | Chiến binh, Xạ thủ | Sức thu thập +2, XP thu thập +25%. Cận chiến +4%, máu tối đa +5%. | 🎋 Bổ củi E, ⛏️ Đào sâu D, 🥌 Ném đá D, 🦶 Dậm đất C, 🏔️ Lở núi B ★ | Cấp 15. Cây đã đốn: 200; Đá và mạch quặng đã đập: 200 |
| 🔧 Kỹ sư | Pháp sư, Xạ thủ | Tháp canh của mình +40% sát thương, sửa công trình rẻ hơn 50%. Máy bắn +10%, sát thương tầm xa +5%. | 💣 Bom lửa E, 🗼 Máy bắn tự động D, ⚡ Bẫy điện D, 🔩 Giáp gia cố C, 💥 Pháo kích B ★ | Cấp 15. Công trình đã sửa: 100 |
| 🌙 Kẻ gác đêm | nhiều lớp | Ban đêm gây thêm 30% sát thương. Nhận ít hơn 5% sát thương. | 🌙 Trảm nguyệt B, 🕯️ Canh đêm B, 🌑 Săn trong bóng tối A, 🏮 Đèn trấn yểm A, 🌌 Đêm vĩnh hằng A ★ | Cấp 30. Đêm trăng máu đứng ngoài nhà: 1 |
| 🌍 Người lữ hành vĩnh cửu | nhiều lớp | Mọi sát thương +6%, chạy nhanh +6%, hồi chiêu nhanh hơn 5%, XP +10%. | 👣 Đòn lữ khách S, 🌬️ Bộ pháp gió S, 🌠 Mưa sao S, ⏳ Vô thời hạn SS, 🌍 Tận cùng thế giới SS ★ | Cấp 50. Hạ 30 tinh anh hoặc vô địch; Ô đã đi bộ: 50000 |
