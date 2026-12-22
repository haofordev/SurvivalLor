# Yêu cầu ảnh chân dung NPC

20 nghề, mỗi nghề 1 nam và 1 nữ: **40 ảnh**. Thiếu ảnh nào thì game tạm dùng chân dung vẽ bằng code, nên gửi dần từng phần được.

## Yêu cầu chung

| Mục | Yêu cầu |
|---|---|
| Kích thước | vuông, 1024 × 1024 (tối thiểu 512 × 512) |
| Định dạng | PNG hoặc WebP. Nền trong suốt là tốt nhất, hoặc nền một màu trơn |
| Khung hình | nửa thân trên, từ ngực lên; đủ cả mũ, không cắt đầu; mặt ở giữa, mắt ở khoảng 40–45% chiều cao tính từ trên |
| Góc nhìn | chính diện hoặc nghiêng nhẹ, mắt nhìn người xem; được nghiêng đầu, tay cầm đồ nghề hoặc tạo dáng nhẹ |
| Phong cách | cùng một kiểu anime cho cả 40 ảnh: cùng nét viền, cách tô bóng, hướng sáng (từ trên bên trái) |
| Nhân vật | người lớn rõ ràng (từ 22 tuổi), trang phục phá cách nhưng không hở hang |
| Không có | chữ, logo, watermark, khung viền, người thứ hai, nhân vật có bản quyền, mặt người thật |
| Biểu cảm | theo mô tả từng người, thể hiện rõ tính cách |

Ảnh hiện ở cỡ 40–160 px, nên mặt phải to, rõ, và nhìn mũ hoặc trang phục là đoán được nghề.

## Tên file

`<mã nghề>_m.png` (nam), `<mã nghề>_f.png` (nữ). Ví dụ `smith_m.png`, `smith_f.png`. Đặt vào `client/src/portraits/`, rồi build lại client.

Muốn hai người cùng nghề khác mặt thì thêm bản thứ hai, thứ ba: `guard_m2.png`, `guard_m3.png` (có biểu cảm thì `guard_m2_happy.png`).

## Từng nhân vật

Cả 40 người là người lớn. Mỗi người một kiểu nhân vật anime riêng, trang phục nhiều lớp và chi tiết như game gacha, nhưng vẫn giữ mũ, đồ nghề và màu của nghề để nhìn là đoán được. Dán cột "Mô tả" vào câu lệnh mẫu bên dưới.

### Thương nhân (`trader`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `trader_f.png` | Quý cô mưu mô | 32 | mature elegant woman, long wavy plum hair over one shoulder, golden eyes, beauty mark, purple turban with a ruby, teal and gold embroidered merchant coat, layered jewelry, holding up a gold coin, sly knowing smile |
| `trader_m.png` | Công tử láu cá | 27 | handsome roguish man, messy ash-blond hair, one golden eye and one green eye, purple turban worn loosely, open teal long coat with gold chains over a dark vest, fox-like grin, spinning a coin |

### Người nhờ việc (`quest`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `quest_f.png` | Năng lượng (genki) | 24 | energetic young adult woman, bright orange side ponytail, sparkling green eyes, plumed royal blue hat, blue and gold courier coat with a star brooch, stack of letters, big open smile |
| `quest_m.png` | Hoàng tử | 28 | princely man, silky platinum hair, sapphire eyes, plumed royal blue hat, ornate blue coat with gold trim and white cravat, sealed scroll in a gloved hand, charming gentle smile |

### Y sĩ (`medic`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `medic_f.png` | Yandere | 26 | beautiful woman, long straight pale pink hair with blunt bangs, magenta eyes with dim highlights, white medical coat over a black high-collar dress, cap with a red cross, stethoscope, red ribbon, sweet but unsettling smile |
| `medic_m.png` | Bác sĩ lạnh lùng (kuudere) | 31 | tall man, tied-back black hair with a silver streak, ice blue eyes, thin glasses, long white coat with red cross armband, black gloves, calm unreadable expression |

### Thợ rèn (`smith`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `smith_f.png` | Tomboy mạnh mẽ | 27 | athletic tomboy woman, short spiky crimson hair, amber eyes, red head wrap, leather apron over a work shirt with rolled sleeves, toned arms, soot on the cheek, hammer on the shoulder, confident toothy grin |
| `smith_m.png` | Gã khổng lồ hiền | 36 | huge muscular man, dark red undercut and short braided beard, warm brown eyes, red head wrap, heavy leather apron, burn-scarred forearms, glowing forge light, shy gentle smile |

### Trinh sát (`scout`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `scout_f.png` | Ninja ít lời (dandere) | 23 | slender adult woman, short dark teal bob covering one eye, violet eyes, mustard hooded cloak with a scarf over the chin, light leather armor, throwing knives, shy sideways glance |
| `scout_m.png` | Femboy tinh nghịch | 22 | androgynous pretty adult man, soft honey-blond hair with small braids, long lashes, emerald eyes, mustard hooded short cloak, fitted green tunic, ribbon choker, quiver, playful wink |

### Người giữ trạm (`radio`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `radio_f.png` | Hacker thiếu ngủ | 25 | sleepy woman, long messy lavender hair, neon cyan eyes with faint dark circles, large orange-lit headset, oversized grey-blue jacket over a turtleneck, floating radio waveform light, lazy half smile |
| `radio_m.png` | Giọng đọc đêm khuya | 34 | cool man, swept-back dark hair with grey at the temples, tired amber eyes, light stubble, headset around the neck, grey-blue work shirt and loosened tie, vintage microphone, melancholic smile |

### Trưởng làng (`elder`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `elder_f.png` | Nữ gia chủ uy nghi | 66 | dignified elderly woman, silver hair in an elaborate bun with a jade hairpin, sharp kind eyes, fine wrinkles, plum shawl with embroidery over a grey robe, carved cane, regal warm smile |
| `elder_m.png` | Lão kiếm khách | 72 | elderly retired swordsman, long white hair in a topknot, long white beard, scar over one eyebrow, grey robe and plum haori, old sword at the waist, wise amused look |

### Lính gác (`guard`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `guard_f.png` | Nữ hiệp sĩ tsundere | 25 | proud knight woman, long golden twin braids, scarlet eyes, polished steel armor with a burgundy tabard, winged steel helmet, arms crossed, blushing and looking away with a pout |
| `guard_m.png` | Lính gác mệt mỏi | 30 | rugged man, messy dark brown hair, grey eyes, scar across the nose, battered steel armor, torn burgundy scarf, helmet under the arm, spear on the shoulder, tired cool half smile |

### Thợ săn (`hunter`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `hunter_f.png` | Hoang dã | 28 | wild huntress, long untamed silver-green hair with beads and feathers, golden slit-like eyes, small fang, green cap with a red feather, wolf fur mantle, tribal face paint, fierce smirk |
| `hunter_m.png` | Sói cô độc | 32 | lean brooding man, shoulder-length dark grey hair, pale yellow eyes, green hood with a red feather, wolf fur collar, bow across the back, claw scar on the cheek, piercing stare |

### Nông dân (`farmer`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `farmer_f.png` | Cô gái đồng quê | 23 | cheerful woman, two loose chestnut braids, freckles, bright hazel eyes, straw hat with sunflowers, cream blouse, green dungarees, red neckerchief, basket of vegetables, sunny laugh |
| `farmer_m.png` | Chàng trai nắng ấm | 26 | sun-tanned friendly man, fluffy light brown hair, green eyes, straw hat hanging on the back, rolled-up cream shirt, green dungarees, red neckerchief, wheat stalk in the mouth, boyish grin |

### Thợ máy (`engineer`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `engineer_f.png` | Thiên tài lập dị | 24 | quirky inventor woman, short messy electric blue hair, heterochromia orange and blue eyes, blue hard hat with goggles, orange high-visibility jacket over a work shirt and overalls, mechanical glove, excited manic grin |
| `engineer_m.png` | Tay máy cyborg | 33 | stoic man, buzz-cut black hair with a shaved pattern, one glowing orange mechanical eye, prosthetic metal arm, open orange high-visibility vest, blue hard hat, wrench, deadpan look |

### Chủ quán trọ (`innkeeper`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `innkeeper_f.png` | Đàn chị ấm áp (onee-san) | 34 | warm graceful woman, long honey-brown hair in a loose side braid, soft brown eyes, burgundy waistcoat dress with green ribbon tie, white apron, steaming teapot, motherly teasing smile |
| `innkeeper_m.png` | Quản gia hoàn hảo | 38 | refined butler-like man, slicked-back dark hair, monocle, wine-red eyes, burgundy waistcoat, green bow tie, white gloves, folded towel on the arm, impeccable polite smile |

### Thợ mộc (`carpenter`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `carpenter_f.png` | Nghệ nhân lặng lẽ (kuudere) | 27 | composed woman, straight dark green hair in a high ponytail with a wooden hairpin, calm olive eyes, tweed flat cap, green plaid shirt, leather tool harness, pencil behind the ear, faint smile |
| `carpenter_m.png` | Anh cả vui tính | 35 | broad-shouldered cheerful man, curly auburn hair, full short beard, bright eyes, tweed flat cap, rolled-up green plaid shirt, tan apron, axe on the shoulder, hearty laugh |

### Nhà giả kim (`alchemist`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `alchemist_f.png` | Nhà khoa học điên | 29 | eccentric woman, wild two-tone green and black hair, swirling lime eyes, brass goggles, long dark green coat stained with colors, glowing bubbling flask, wide unhinged smile |
| `alchemist_m.png` | Femboy ngại ngùng | 23 | delicate androgynous adult man, mint-green hair in a low side tail, big round glasses, lilac eyes, oversized green alchemist coat with long sleeves, potion bottles on a strap, flustered blush |

### Đầu bếp (`cook`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `cook_f.png` | Đầu bếp nóng tính (tsundere) | 26 | fiery woman, bright red hair in two buns, orange eyes, black cook cap with a red band, white double-breasted jacket, red neckerchief, frying pan with a burst of flame, scolding pout with a blush |
| `cook_m.png` | Đầu bếp quỷ đẹp trai | 30 | flamboyant man, long black hair with red tips tied back, crimson eyes, tattooed forearms, white chef jacket worn open over a black shirt, knife twirling, daring smirk |

### Thầy dạy lớp (`instructor`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `instructor_f.png` | Nữ thầy nghiêm khắc | 33 | commanding woman, long navy hair in a tight ponytail, sharp silver eyes, glasses, mortarboard with a gold tassel, military-style navy and gold robe, rapier hilt, strict look with a hidden smile |
| `instructor_m.png` | Kiếm sư một mắt | 39 | veteran swordsman, silver-streaked black hair, eyepatch, one golden eye, navy long coat with gold lapels and star badges draped on the shoulders, greatsword on the back, confident mentor smile |

### Nhà thám hiểm (`explorer`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `explorer_f.png` | Nữ thám hiểm liều lĩnh | 28 | adventurous tanned woman, long sandy hair in a loose braid, turquoise eyes, bandage on the cheek, pith helmet, khaki jacket with many straps, red scarf, rope and ancient relic, daring grin |
| `explorer_m.png` | Học giả vụng về | 25 | bookish man, fluffy light brown hair, round glasses, warm hazel eyes, oversized pith helmet, khaki coat stuffed with maps, red scarf, magnifying glass, embarrassed excited smile |

### Thuyền trưởng (`captain`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `captain_f.png` | Nữ thuyền trưởng cướp biển | 31 | bold woman, long flowing white hair with sea-blue tips, ocean blue eyes, white captain hat with an anchor, navy coat with gold epaulettes over the shoulders, cutlass, sea wind, fearless laugh |
| `captain_m.png` | Thuyền trưởng phong trần | 40 | charismatic man, wavy dark blue hair, trimmed goatee, gold earring, white captain hat tilted, navy and gold coat with a high collar, compass in hand, rakish smile |

### Thợ phù phép (`enchanter`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `enchanter_f.png` | Phù thủy bí ẩn | 30 | enchanting witch, very long violet hair with star ornaments, glowing amethyst eyes, wide purple star-pattern hat, layered velvet robe with gold constellations, floating crystals, enigmatic smile |
| `enchanter_m.png` | Pháp sư mỹ nam | 27 | ethereal beautiful man, long silver-lavender hair, galaxy-colored eyes, purple star-pattern hat, flowing robe with a high collar and gold chains, orbiting crystals, dreamy distant look |

### Thầy triệu hồi (`summoner`)

| File | Kiểu | Tuổi | Mô tả |
|---|---|---|---|
| `summoner_f.png` | Nữ vu gothic | 26 | gothic woman, long black hair with white inner color, glowing teal eyes, black horned hood, layered dark dress with lace collar and bone ornaments, ghostly blue wisps around the hands, serene eerie smile |
| `summoner_m.png` | Yandere dịu dàng | 25 | pale handsome man, soft white hair, glowing teal eyes with dim highlights, black horned hood, dark robe with fang necklace, small spirit fox on the shoulder, tender obsessive smile |

## Câu lệnh mẫu

Giữ nguyên câu này cho cả 40 ảnh, chỉ thay phần trong ngoặc vuông, để cùng một phong cách:

> premium anime gacha game character art, bust portrait, [mô tả], clearly adult, [tuổi] years old, striking distinctive silhouette, intricate layered costume design, detailed luminous eyes, glossy detailed hair, dynamic hair and fabric movement, polished painterly cel shading, dramatic rim light, light from upper left, post-apocalyptic fantasy, stylish tasteful outfit, simple light grey background, centered, square

Câu loại trừ (negative prompt):

> text, logo, watermark, frame, extra people, cropped hat, extra fingers, blurry, photo, 3d render

Mẹo: làm 2–3 ảnh ưng ý trước, rồi dùng chúng làm ảnh tham chiếu phong cách cho các ảnh còn lại.

## Biểu cảm thêm (không bắt buộc)

Làm sau khi có đủ 40 ảnh. Cùng nhân vật, cùng khung, chỉ đổi nét mặt; thêm đuôi vào tên file, ví dụ `smith_f_happy.png`.

1. Nên có trước: `_happy` (vui), `_blush` (ngượng, dùng khi hẹn hò; không cần cho elder).
2. Có thì tốt: `_sad` (buồn), `_angry` (giận), `_surprised` (ngạc nhiên).
