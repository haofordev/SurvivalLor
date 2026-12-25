# Yêu cầu ảnh chân dung NPC

20 nghề, mỗi nghề 1 nam và 1 nữ: **40 ảnh**. Thiếu ảnh nào thì game tạm dùng chân dung vẽ bằng code, nên gửi dần từng phần được.

Phần đầu là 40 ảnh loài người. Ảnh cho 11 chủng tộc mới, người đứng đầu và các vị thần: xem [Các chủng tộc mới](#các-chủng-tộc-mới), có bảng 30 ảnh nên làm trước.

## Yêu cầu chung

| Mục | Yêu cầu |
|---|---|
| Kích thước | vuông, 1024 × 1024 (tối thiểu 512 × 512) |
| Định dạng | PNG hoặc WebP. Nền trong suốt là tốt nhất, hoặc nền một màu trơn |
| Khung hình | nửa thân trên, từ ngực lên; đủ cả mũ, không cắt đầu; mặt ở giữa, mắt ở khoảng 40–45% chiều cao tính từ trên |
| Góc nhìn | chính diện hoặc nghiêng nhẹ, mắt nhìn người xem; được nghiêng đầu, tay cầm đồ nghề hoặc tạo dáng nhẹ |
| Phong cách | cùng một kiểu anime cho cả 40 ảnh: cùng nét viền, cách tô bóng, hướng sáng (từ trên bên trái) |
| Nhân vật | người lớn rõ ràng (từ 22 tuổi), trang phục phá cách |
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

# Các chủng tộc mới

11 chủng tộc, mỗi tộc 10 ảnh (4 ảnh chung, 1 người đứng đầu, 5 nghề gặp nhiều nhất ở kinh thành), thêm Nữ vương Elinor của loài người và 8 vị thần: **119 ảnh**, đều không bắt buộc. Kích thước, khung hình, định dạng và thư mục giống phần trên. Thiếu ảnh nào thì game dùng ảnh gần nhất của cùng tộc, không có nữa thì vẽ bằng code; không bao giờ lấy ảnh người cho tộc khác.

## Nên làm trước: 30 ảnh

22 ảnh chung đầu tiên đủ để mọi NPC của 11 tộc có ảnh. 8 người đứng đầu sau đó là những người gặp sớm nhất hoặc quan trọng nhất trong cốt truyện.

| Thứ tự | File | Vì sao |
|---|---|---|
| 1–2 | `elf_any_f.png`, `elf_any_m.png` | mọi NPC nữ và nam tộc Elf |
| 3–4 | `goblin_any_f.png`, `goblin_any_m.png` | mọi NPC nữ và nam tộc Yêu tinh |
| 5–6 | `dwarf_any_f.png`, `dwarf_any_m.png` | mọi NPC nữ và nam tộc Người lùn |
| 7–8 | `slime_any_f.png`, `slime_any_m.png` | mọi NPC nữ và nam tộc Slime |
| 9–10 | `vampire_any_f.png`, `vampire_any_m.png` | mọi NPC nữ và nam tộc Ma cà rồng |
| 11–12 | `lamia_any_f.png`, `lamia_any_m.png` | mọi NPC nữ và nam tộc Lamia |
| 13–14 | `atlantean_any_f.png`, `atlantean_any_m.png` | mọi NPC nữ và nam tộc Người Atlantis |
| 15–16 | `dragonkin_any_f.png`, `dragonkin_any_m.png` | mọi NPC nữ và nam tộc Long nhân |
| 17–18 | `undead_any_f.png`, `undead_any_m.png` | mọi NPC nữ và nam tộc Vong nhân |
| 19–20 | `demon_any_f.png`, `demon_any_m.png` | mọi NPC nữ và nam tộc Quỷ |
| 21–22 | `celestial_any_f.png`, `celestial_any_m.png` | mọi NPC nữ và nam tộc Thiên sứ |
| 23 | `npc_np_kingdom_ruler.png` | Nữ vương Elinor |
| 24 | `npc_np_canopy_ruler.png` | Trưởng lão Sylvane |
| 25 | `npc_np_ironroot_ruler.png` | Bà trùm Zikka |
| 26 | `npc_np_stoneforge_ruler.png` | Vua Borin Tay Thép |
| 27 | `npc_np_marsh_ruler.png` | Mẫu Thể Aquelle |
| 28 | `npc_np_crimson_ruler.png` | Nữ bá tước Carmine |
| 29 | `npc_np_serpent_ruler.png` | Nữ tư tế Sethira |
| 30 | `npc_np_atlantis_ruler.png` | Nữ hoàng Thalassa |

Sau đó: 3 người đứng đầu còn lại, ảnh chung thứ hai (`_f2`, `_m2`), ảnh theo nghề, rồi biểu cảm, cuối cùng là các vị thần.

## Tên file

| Loại | Mẫu tên | Ví dụ |
|---|---|---|
| Theo nghề | `<tộc>_<nghề>_<m hoặc f>[số][_<biểu cảm>].png` | `elf_guard_f.png`, `elf_guard_f_happy.png` |
| Dùng chung cả tộc | `<tộc>_any_<m hoặc f>[số][_<biểu cảm>].png` | `elf_any_f2.png`, `elf_any_f2_sad.png` |
| Người đứng đầu | `npc_<id>[_<biểu cảm>].png` | `npc_np_canopy_ruler.png`, `npc_np_canopy_ruler_angry.png` |
| Vị thần | `god_<id>.png`, không có biểu cảm | `god_solara.png` |

Game tìm theo thứ tự: người đứng đầu, đúng nghề, ảnh chung của tộc, hình vẽ. Mỗi bản dùng biểu cảm của chính nó: `elf_any_f2_happy.png` chỉ đi với `elf_any_f2.png`. Sứ giả ở ngoài thành là nghề `quest`; muốn có ảnh riêng thì đặt `npc_np_canopy_envoy.png`.

## Quy tắc cho mọi nhân vật mới

- Ai cũng là người lớn: mặt và vóc dáng trưởng thành, kể cả yêu tinh, người lùn và Slime. Thấp hơn không có nghĩa là trẻ hơn. Ảnh ra trông như trẻ em thì bỏ, làm lại.
- Ai cũng mặc kín đáo, lịch sự, kể cả Succubus, ma cà rồng, Lamia và người cá. Sức hút đến từ trang phục, dáng, ánh mắt và màu sắc.
- Tên trong ảnh chung chỉ để dễ gọi khi vẽ: một ảnh được nhiều NPC khác tên dùng.
- "Tuổi" là tuổi thật của tộc đó / trông như người bao nhiêu tuổi.
- Sừng, tai, cánh được chạm mép ảnh, nhưng mặt vẫn ở giữa và to. Đuôi rắn, đuôi cá, cánh chỉ thấy một phần sau vai.

Câu loại trừ, dán cùng mọi câu lệnh dưới đây:

> child, teenager, childlike face, chibi, nudity, revealing outfit, lingerie, suggestive pose, gore, text, logo, watermark, frame, extra people, cropped horns, cropped hat, extra fingers, blurry, photo, 3d render

## Làm 6 biểu cảm mà vẫn đúng một người

1. Làm ảnh gốc trước: đó là `neutral`, không thêm đuôi tên.
2. Đưa ảnh gốc vào làm ảnh tham chiếu (image edit / character reference), không tạo lại từ chữ. Công cụ có seed thì giữ seed.
3. Dán câu này, thay phần trong ngoặc vuông:

> Edit this exact character. Keep the same face shape, age, hair, eye colour, horns, ears, markings, costume, prop, pose, framing, lighting and background. Change only the facial expression: [biểu cảm].

4. Đặt ảnh mới cạnh ảnh gốc: kiểu tóc, màu mắt, phụ kiện, cổ áo phải trùng. Lệch thì làm lại từ ảnh gốc, không sửa tiếp trên ảnh đã sửa.

| Đuôi tên | Nghĩa | Dán vào ngoặc |
|---|---|---|
| *(không có)* | bình thường | calm resting expression in character, mouth closed or a slight smile |
| `_happy` | vui | genuine happy smile, cheeks raised, eyes slightly narrowed and bright |
| `_sad` | buồn | inner eyebrows raised, eyes lowered and glistening, mouth corners down |
| `_angry` | giận | eyebrows drawn down, hard stare, jaw tight or teeth slightly shown |
| `_blush` | ngượng | clear blush on the cheeks, eyes glancing aside, small embarrassed smile |
| `_surprised` | ngạc nhiên | eyebrows high, eyes wide, mouth slightly open |

Dòng "Khi đổi mặt" của từng người là nét riêng nên thêm vào câu trên. Nên làm `_happy` và `_blush` trước. Người đứng đầu, vong nhân và thiên sứ không hẹn hò nên không cần `_blush`; các vị thần chỉ cần ảnh gốc. Với Slime, má ngượng đổi màu gel đậm hơn; với bộ xương, dùng mày xương và lửa mắt.

## Elf (`elf`)

### `elf_any_f.png`: Aelwen

- **Ảnh chung**, tuổi 128 / trông 27. Nhạc công mơ màng: dịu dàng, hay ngân nga, quên giờ hẹn.
- **Giữ nguyên:** Mặt: trái xoan, gò má cao, tàn nhang vàng nhạt; Tóc: vàng rơm dài quá vai, một bím mảnh gắn lá bạc; Mắt: xanh lá non; Nét tộc: tai dài nhọn đeo khuyên lá; Trang phục: áo choàng xanh rêu cổ đứng, áo trong trắng ngà thêu dây leo; Màu: #6f9a56 #f0ead0 #c9a24a; Đạo cụ: đàn lia gỗ sống nảy lá.
- **Khi đổi mặt:** vui: tai vểnh, mắt khép cong; buồn: tai cụp sát tóc.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf woman (long pointed ears), clearly adult, looks about 27 years old, long straw-blonde hair with one thin braid pinned with silver leaves, luminous spring-green eyes, faint golden freckles, moss-green high-collared mantle over an ivory tunic embroidered with vines, leaf-shaped ear cuffs, cradling a small living-wood lyre with fresh sprouts, soft dreamy smile, head slightly tilted, drifting petals, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_any_f2.png`: Ithrienne

- **Ảnh chung**, tuổi 164 / trông 30. Học giả sắc sảo (kuudere): nói ít, sửa lỗi người khác, quý sách hơn vàng.
- **Giữ nguyên:** Mặt: dài thanh, cằm nhọn, da nâu đồng; Tóc: xanh lục đậm cắt bob lệch, mái chéo; Mắt: vàng hổ phách, kính một mắt; Nét tộc: tai dài, vân lá trắng ở thái dương; Trang phục: áo học giả xanh ngọc nhiều lớp, đai đựng cuộn giấy; Màu: #3f6a5a #cfae8a #d8a040; Đạo cụ: sách bìa vỏ cây, bút lông cú.
- **Khi đổi mặt:** ngượng: giơ sách che cằm; giận: chỉ nhíu một bên mày.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf woman (long pointed ears), clearly adult, looks about 30 years old, warm tan skin, asymmetrical dark forest-green bob with a sweeping fringe, amber eyes behind a leaf-rimmed monocle, white leaf-vein markings on the temples, layered jade scholar robe with scroll straps, bark-bound book held against the chest and an owl quill, cool appraising look with one raised eyebrow, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_any_m.png`: Faelar

- **Ảnh chung**, tuổi 112 / trông 26. Kỵ sĩ gió phóng khoáng: thích cá cược, không ngồi yên.
- **Giữ nguyên:** Mặt: thon, sẹo mảnh ở môi; Tóc: nâu đồng ngang vai, buộc nửa đầu, bay trong gió; Mắt: xanh da trời; Nét tộc: tai dài, một bên đeo lông chim; Trang phục: áo da ngắn xanh lá đậm, khăn cam, giáp vai gỗ chạm; Màu: #b8643a #3f6a5a #e8dca0; Đạo cụ: còi gọi chim cắt.
- **Khi đổi mặt:** vui: nháy một mắt; ngạc nhiên: tai dựng thẳng, còi rơi.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf man (long pointed ears), clearly adult, looks about 26 years old, windswept coppery shoulder-length hair half tied back, sky-blue eyes, thin scar on the lip, feather earring on one long ear, dark green leather riding jacket with a burnt-orange scarf and a carved wooden pauldron, spinning a falcon whistle on a cord, cocky bright grin, three-quarter pose, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_any_m2.png`: Oromis

- **Ảnh chung**, tuổi 152 / trông 32. Người làm vườn trầm lặng: hiền, chỉ hoạt ngôn khi nói về cây.
- **Giữ nguyên:** Mặt: vuông nhẹ, mày rậm, da ngả xanh lá; Tóc: bạch kim rất dài, tết lỏng cài hoa trắng; Mắt: xanh rêu trầm; Nét tộc: tai dài hơi rủ, rêu nhỏ trên vai áo; Trang phục: áo thợ vườn nâu, khăn choàng lá, găng da; Màu: #dfe4e6 #a7c08e #8a5a2b; Đạo cụ: chậu cây con phát sáng.
- **Khi đổi mặt:** ngượng: hoa trên tóc nở thêm; buồn: nhìn xuống mầm cây.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf man (long pointed ears), clearly adult, looks about 32 years old, pale green-tinted skin, very long platinum hair in a loose braid with small white blossoms, deep moss-green eyes, strong brows, earthy brown gardener coat with a shawl of living leaves and leather gloves, holding a tiny glowing sapling in both hands, shy gentle half smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_canopy_ruler.png`: Trưởng lão Sylvane

- **Người đứng đầu**, tuổi 760 / trông 52. Nữ trưởng lão uy nghi: kiên nhẫn như rừng, lạnh khi rừng bị xúc phạm.
- **Giữ nguyên:** Mặt: dài quý phái, nếp nhăn mảnh ở khóe mắt; Tóc: bạc ánh trăng rất dài dưới vương miện cành sống; Mắt: ngọc lục phát sáng nhẹ; Nét tộc: tai rất dài, vân gỗ vàng ở cổ tay; Trang phục: áo thụng lục và trắng, cổ cao bằng lá bạc, áo choàng rêu; Màu: #dfe4e6 #2f6e3a #e8d48a; Đạo cụ: quyền trượng cành Cây Mẹ, bướm đêm sáng.
- **Khi đổi mặt:** giận: vương miện mọc gai, miệng vẫn bình thản; buồn: đốm sáng trên vương miện tắt.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf woman (long pointed ears), clearly adult, looks about 52 years old, majestic elven elder queen, very long moonlit silver hair, softly glowing emerald eyes with fine lines at the corners, crown of living branches with tiny lights, layered deep-green and white ceremonial robe with a tall silver-leaf collar and moss mantle, staff grown from the Mother Tree, luminous moths circling, serene commanding gaze, chin slightly raised, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_guard_f.png`: Vaessa

- **Lính gác**, tuổi 140 / trông 29. Đội trưởng nghiêm nghị: kỷ luật, mềm lòng với chim non.
- **Giữ nguyên:** Mặt: góc cạnh, mày thẳng; Tóc: đen ánh lục, đuôi ngựa cao; Mắt: bạc; Nét tộc: tai dài đeo vòng thép; Trang phục: giáp gỗ sồi chạm lá viền bạc, nửa áo choàng xanh; Màu: #3f6a5a #c0c8c8 #8a5a2b; Đạo cụ: kiếm cong, khiên hình lá.
- **Khi đổi mặt:** vui: chỉ nhếch khóe môi; ngượng: chỉnh lại giáp vai.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf woman (long pointed ears), clearly adult, looks about 29 years old, high ponytail of green-black hair, silver eyes, straight stern brows, sculpted oak-wood armor with silver leaf inlay, green half cape, leaf-shaped shield and curved elven sword resting on the shoulder, unwavering look, slight three-quarter stance, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_trader_f.png`: Liriel

- **Thương nhân**, tuổi 146 / trông 31. Bà chủ lụa trăng: ngọt ngào, chưa từng lỗ một xu.
- **Giữ nguyên:** Mặt: tim, nốt ruồi dưới mắt; Tóc: hồng đào uốn lượn, vấn cao cài quạt lá; Mắt: tím hoa cà; Nét tộc: tai dài đeo khuyên đá trăng; Trang phục: áo lụa ánh trăng tay rộng cổ kín, đai thêu; Màu: #f0b8a0 #e8e4f4 #7a5aa0; Đạo cụ: dải lụa bay, bàn tính ngọc.
- **Khi đổi mặt:** vui: bàn tính lách cách, mắt cong; buồn: mắt nhìn nghiêng xuống.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf woman (long pointed ears), clearly adult, looks about 31 years old, wavy peach-pink hair pinned up with a leaf-shaped fan ornament, lilac eyes, beauty mark under one eye, moonstone drop earrings, high-necked shimmering moon-silk robe with wide sleeves and embroidered sash, ribbons of silk floating around, jade abacus in hand, charming merchant smile with half-closed eyes, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_smith_m.png`: Caerion

- **Thợ rèn**, tuổi 158 / trông 34. Thợ rèn hát ru kim loại: kiên nhẫn, không chịu làm vội.
- **Giữ nguyên:** Mặt: thanh nhưng rắn, vệt bạc trên má; Tóc: đỏ đồng dài, buộc cao bằng dây da; Mắt: xanh lục ánh kim; Nét tộc: tai dài bịt đầu bạc; Trang phục: tạp dề vỏ cây trên áo cổ cao xanh lục, găng một bên; Màu: #b8643a #3f6a5a #dfe4e6; Đạo cụ: búa bạc mảnh, lưỡi kiếm lá phát sáng.
- **Khi đổi mặt:** vui: ánh lưỡi kiếm hắt lên mắt; giận: đặt búa xuống, môi mím.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf man (long pointed ears), clearly adult, looks about 34 years old, lean strong elven bladesmith, long copper-red hair tied high with leather cord, metallic green eyes, silver-tipped ear caps, smear of silver dust on the cheek, bark-leather apron over a high-necked forest-green work tunic, slim silver hammer, inspecting a glowing leaf-shaped blade held near the face, blue-green forge light, quietly absorbed smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_innkeeper_m.png`: Elandor

- **Chủ quán trọ**, tuổi 162 / trông 36. Chủ quán trà trên cây: giọng ru ngủ, nhớ chuyện của mọi khách.
- **Giữ nguyên:** Mặt: mềm, mắt hiền, quầng mắt nhẹ; Tóc: nâu hạt dẻ dài buộc thấp; Mắt: xanh lam nhạt; Nét tộc: tai dài đeo chuỗi hạt gỗ; Trang phục: gi lê lá thu, sơ mi trắng tay phồng, tạp dề lanh; Màu: #8a5a2b #d8a040 #f4f0e4; Đạo cụ: ấm trà gỗ, chén hoa bốc hơi.
- **Khi đổi mặt:** buồn: hơi trà che một phần mặt; vui: nâng chén mời.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf man (long pointed ears), clearly adult, looks about 36 years old, low-tied long chestnut hair, pale blue kind eyes with faint tired shadows, wooden beads on the long ears, autumn-leaf patterned waistcoat over a white full-sleeved shirt, linen apron, pouring steaming flower tea from a carved wooden teapot into a blossom cup, lantern glow, warm soothing smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `elf_quest_f.png`: Nimue

- **Người nhờ việc**, tuổi 155 / trông 28. Sứ giả sao tinh nghịch: bí ẩn nhưng mê bánh ngọt.
- **Giữ nguyên:** Mặt: tròn thanh, má hồng nhẹ; Tóc: chuyển từ tím than sang xanh ngọc, xoăn, bay bồng; Mắt: một tím một lục; Nét tộc: tai dài gắn chuỗi sao; Trang phục: áo choàng đêm đính sao, cổ ren bạc, mũ hoa trăng; Màu: #3a3460 #5fb0a0 #e8d48a; Đạo cụ: thư niêm hạt sáng bay quanh ngón tay.
- **Khi đổi mặt:** vui: các ngôi sao sáng lên; ngạc nhiên: thư chệch quỹ đạo.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult elf woman (long pointed ears), clearly adult, looks about 28 years old, floating curly hair fading from indigo to teal, heterochromia violet and green eyes, star chains hanging from long ears, midnight-blue messenger cloak with constellations and a high silver-lace collar, hat shaped like an upside-down moonflower, letters sealed with glowing seeds orbiting her raised finger, mischievous secretive smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Người lùn (`dwarf`)

### `dwarf_any_f.png`: Brynja

- **Ảnh chung**, tuổi 52 / trông 28. Nữ thợ mỏ vui tính: cười to, uống khỏe, che chở bạn bè.
- **Giữ nguyên:** Mặt: tròn khỏe, cằm rộng, tàn nhang; Tóc: đỏ gạch, hai bím dày quấn vòng đồng; Mắt: xanh mòng két; Nét tộc: vai rộng, rune xăm trên cổ; Trang phục: áo da dày, khăn len, giáp vai thép; Màu: #b23a2a #7a5a3a #c98a3a; Đạo cụ: cuốc chim, đèn mỏ.
- **Khi đổi mặt:** vui: cười lộ răng, mắt híp; ngượng: kéo khăn len lên cằm.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf woman (stocky adult proportions, broad shoulders), clearly adult, looks about 28 years old, brick-red hair in two thick braids wrapped with copper rings, teal eyes, freckles, strong jaw, rune tattoo on the neck, heavy leather coat with wool scarf and a riveted steel pauldron, miner lamp glowing, pickaxe over the shoulder, hearty open laugh, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_any_f2.png`: Sigrun

- **Ảnh chung**, tuổi 66 / trông 33. Nghệ nhân khắc rune điềm đạm: tỉ mỉ, tự hào thầm lặng.
- **Giữ nguyên:** Mặt: vuông thanh, da nâu; Tóc: đen tuyền búi thấp, một lọn bạc; Mắt: nâu mật ong; Nét tộc: vai rộng, vòng cổ dòng họ bằng đá; Trang phục: áo choàng xanh đậm viền lông, tạp dề công cụ; Màu: #22304a #a8734d #d8b060; Đạo cụ: đục bạc, phiến rune sáng.
- **Khi đổi mặt:** giận: rune đổi sang đỏ; buồn: tay chạm vòng cổ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf woman (stocky adult proportions, broad shoulders), clearly adult, looks about 33 years old, brown skin, glossy black hair in a low bun with one silver streak, honey-brown eyes, clan necklace of carved stone, deep navy fur-trimmed coat with an engraver's tool apron, silver chisel in hand beside a floating glowing rune tablet, composed proud smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_any_m.png`: Dorin

- **Ảnh chung**, tuổi 58 / trông 30. Chiến binh hào sảng: thề là làm, hay khoe râu.
- **Giữ nguyên:** Mặt: vuông, mũi to, mắt cười; Tóc: nâu vàng vuốt ngược; Mắt: xanh dương; Nét tộc: râu dài ba bím gắn vòng vàng; Trang phục: giáp vảy, áo choàng lông gấu, khóa đai hình búa; Màu: #c89a4a #4a5a6a #8a2a2a; Đạo cụ: cốc khắc rune.
- **Khi đổi mặt:** vui: râu rung, mắt híp; giận: mày sát mắt, tay nắm bím râu.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf man (stocky adult proportions, broad shoulders), clearly adult, looks about 30 years old, golden-brown swept-back hair, magnificent long beard in three braids with gold rings, bright blue eyes, big nose, scale armor under a bear-fur mantle, hammer-shaped belt buckle, raising a rune-carved tankard, jovial proud grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_any_m2.png`: Thrain

- **Ảnh chung**, tuổi 56 / trông 29. Nhà phát minh rụt rè: thiên tài, hay xin lỗi máy móc.
- **Giữ nguyên:** Mặt: gọn, má hóp nhẹ; Tóc: đen xanh cạo hai bên, chỏm rối; Mắt: xám khói sau kính tròn; Nét tộc: râu hộp ngắn tỉa kỹ, vai rộng; Trang phục: sơ mi xắn tay, gi lê da nhiều túi; Màu: #3a4458 #d39d72 #c98a3a; Đạo cụ: chim máy đồng nhỏ.
- **Khi đổi mặt:** ngượng: kính mờ hơi nước; ngạc nhiên: chim máy bật cánh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf man (stocky adult proportions, broad shoulders), clearly adult, looks about 29 years old, blue-black undercut with a tousled top, neat short boxed beard, smoky grey eyes behind round brass glasses, rolled-sleeve linen shirt with a many-pocketed leather waistcoat, small clockwork copper bird perched on the hand, earnest nervous smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_stoneforge_ruler.png`: Vua Borin Tay Thép

- **Người đứng đầu**, tuổi 245 / trông 60. Vua chiến binh: ồn ào, công bằng, không quên một lời thề.
- **Giữ nguyên:** Mặt: bè, sẹo ngang má, mày rậm bạc; Tóc: xám thép dài dưới vương miện hình đe; Mắt: cam lửa lò; Nét tộc: râu khổng lồ tết xích vàng, tay phải bằng thép khắc rune; Trang phục: giáp nghi lễ đen vàng, áo choàng đỏ viền lông; Màu: #6a7078 #c9a24a #8a2a2a; Đạo cụ: búa vua phát sáng.
- **Khi đổi mặt:** giận: rune ở tay thép rực đỏ; buồn: nhìn xuống bàn tay thép.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf man (stocky adult proportions, broad shoulders), clearly adult, looks about 60 years old, imposing old dwarven king, steel-grey mane and an enormous beard braided with gold chains, ember-orange eyes, scar across the cheek, crown shaped like an anvil with rubies, right arm a masterwork rune-engraved steel prosthetic, black and gold ceremonial plate with a crimson fur-lined cloak, glowing royal hammer resting on the shoulder, booming confident smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_guard_f.png`: Hildra

- **Lính gác**, tuổi 64 / trông 32. Lính khiên bất khuất: nghiêm, thích kể chuyện ma lúc trực đêm.
- **Giữ nguyên:** Mặt: vuông, sẹo mày; Tóc: vàng nhạt tết vương miện quanh đầu; Mắt: xanh thép; Nét tộc: vai rất rộng, rune trên giáp; Trang phục: giáp tấm dày viền đồng, khăn đỏ; Màu: #e0c888 #6a7480 #9a3028; Đạo cụ: khiên tháp, búa chiến.
- **Khi đổi mặt:** giận: nâng khiên ngang cằm; ngượng: gõ nhẹ vào giáp, nhìn sang bên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf woman (stocky adult proportions, broad shoulders), clearly adult, looks about 32 years old, crown-braided pale blonde hair, steel-blue eyes, scar through one eyebrow, massive copper-trimmed plate armor with runes, red scarf, tower shield with a mountain crest and a war hammer, solid front-facing stance, determined half smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_trader_m.png`: Balgrim

- **Thương nhân**, tuổi 110 / trông 45. Chủ ngân khố khôn ngoan: tính nhanh, ghét nợ, hào phóng với người nghèo.
- **Giữ nguyên:** Mặt: tròn, má đỏ; Tóc: nâu đỏ rẽ ngôi giữa; Mắt: xanh lục sắc; Nét tộc: râu chẻ đôi xức dầu gắn ngọc, nhẫn ấn; Trang phục: áo khoác nhung lục, gi lê gấm vàng; Màu: #7a3a22 #2f5a3a #d8a83a; Đạo cụ: cân tiểu ly, kính lúp đá quý.
- **Khi đổi mặt:** vui: vuốt chòm râu; giận: đóng sập cân.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf man (stocky adult proportions, broad shoulders), clearly adult, looks about 45 years old, well-groomed auburn hair with a centre parting, forked oiled beard set with gems, sharp green eyes, rosy cheeks, emerald velvet coat over a gold brocade waistcoat, signet rings, jeweller's loupe raised to one eye and a small balance scale with gemstones, shrewd genial smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_smith_m.png`: Kazrik

- **Thợ rèn**, tuổi 102 / trông 42. Bậc thầy lò rèn cộc cằn: chê mọi thứ trừ món đẹp thật.
- **Giữ nguyên:** Mặt: to, mũi gãy, muội than; Tóc: đỏ than chải ngược, băng đầu; Mắt: vàng nóng chảy; Nét tộc: râu cháy xém tết ngắn, cẳng tay khổng lồ; Trang phục: tạp dề da dày trên áo chần, giáp tay; Màu: #a8542a #3a3430 #e0902a; Đạo cụ: búa rèn, thỏi mithril sáng.
- **Khi đổi mặt:** vui: cố nén cười, khóe râu nhếch; ngạc nhiên: búa hạ xuống.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf man (stocky adult proportions, broad shoulders), clearly adult, looks about 42 years old, barrel-chested, soot-streaked face with a broken nose, coal-red slicked hair, headband, singed short braided beard, molten-gold eyes, thick leather apron over a padded work tunic, massive burn-scarred forearms, forging hammer and a glowing mithril ingot in tongs, warm forge light from below, gruff critical squint, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_innkeeper_f.png`: Marda

- **Chủ quán trọ**, tuổi 95 / trông 40. Bà chủ quán bia: ấm áp, đấm được cả lính say.
- **Giữ nguyên:** Mặt: tròn đầy, lúm đồng tiền; Tóc: cam mật ong búi rối, khăn chấm bi; Mắt: nâu ấm; Nét tộc: vai khỏe, xăm bó lúa mạch ở tay; Trang phục: váy len nâu, sơ mi kem kín cổ, gi lê đỏ, tạp dề; Màu: #d07a30 #7a3a2a #f0e0c0; Đạo cụ: ba cốc bia sủi bọt một tay.
- **Khi đổi mặt:** giận: một mày nhướn, tay chống hông; buồn: vo góc tạp dề.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf woman (stocky adult proportions, broad shoulders), clearly adult, looks about 40 years old, honey-orange messy bun with a polka-dot headscarf, warm brown eyes, dimples, strong arms, brown wool dress with a laced red waistcoat over a buttoned cream blouse and apron, carrying three foaming rune mugs in one hand, glowing tavern light, welcoming motherly grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dwarf_quest_m.png`: Orik

- **Người nhờ việc**, tuổi 68 / trông 35. Quản lý đường ray lập dị: nói nhanh, việc gì cũng "gấp hôm qua".
- **Giữ nguyên:** Mặt: dài, lông mày cháy một bên; Tóc: bạc sớm dựng ngược; Mắt: một xanh một cam; Nét tộc: râu dê tết bằng ốc vít, kính nhiều tròng; Trang phục: áo khoác đưa tin chống lửa, dây đai cờ lê, túi thư; Màu: #c0c4c8 #8a5a2a #3f8a94; Đạo cụ: lịch tàu cuộn, còi hơi.
- **Khi đổi mặt:** ngạc nhiên: tròng kính tự bật xuống; buồn: tóc xẹp.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dwarf man (stocky adult proportions, broad shoulders), clearly adult, looks about 35 years old, prematurely silver spiky hair blown back, one singed eyebrow, goatee braided with brass bolts, heterochromia blue and orange eyes, multi-lens goggles on the forehead, fireproof leather courier coat with tool harness and message satchel, steam whistle in one hand and an endless rail timetable scroll in the other, wild inspired grin, puffs of steam, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Yêu tinh (`goblin`)

### `goblin_any_f.png`: Nixxa

- **Ảnh chung**, tuổi 29 / trông 29. Thợ săn đồ cũ lanh lợi: mồm mép, bụng tốt.
- **Giữ nguyên:** Mặt: gò má rõ, cằm nhọn, răng nanh nhỏ; Tóc: đỏ mận cột lệch quấn dây đồng; Mắt: vàng kim; Nét tộc: da xanh ô liu, tai to đeo ốc vít; Trang phục: áo khoác vá nhiều màu, khăn cổ, túi chéo; Màu: #8fae55 #a03a5a #d8a040; Đạo cụ: đồng hồ quả quýt cũ.
- **Khi đổi mặt:** vui: tai giương ngang; buồn: tai cụp xuống vai.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin woman (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 29 years old, sharp-cheeked face, olive-green skin, bolt earrings, plum-red side-tied hair wrapped with copper wire, bright gold eyes, tiny fangs, stylish patchwork long coat with scarf and crossbody pouches, dangling an antique pocket watch, sly friendly grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_any_f2.png`: Grizelda

- **Ảnh chung**, tuổi 33 / trông 33. Quý cô chợ đêm tự tin: thời trang, giọng trầm, thích cá cược.
- **Giữ nguyên:** Mặt: dài, môi tím sẫm; Tóc: đen xoăn dày hất một bên; Mắt: vàng cam; Nét tộc: da xanh rừng, tai nhiều khoen vàng; Trang phục: áo khoác nhung tím vai phồng kín cổ, găng dài, mũ nấm; Màu: #6f9446 #5a2a5a #d8c048; Đạo cụ: quạt bài.
- **Khi đổi mặt:** ngượng: quạt bài che má; giận: gấp quạt, lộ một nanh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin woman (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 33 years old, elegant mature woman, forest-green skin, voluminous side-swept black curls, amber-gold eyes with sharp liner, plum lips, large ears full of gold rings, tailored high-buttoned purple velvet coat with puffed shoulders and long gloves, small hat shaped like a glowcap mushroom, fan of playing cards, confident knowing smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_any_m.png`: Rikket

- **Ảnh chung**, tuổi 28 / trông 28. Tay đua xe goòng: liều, lạc quan, luôn bầm tím.
- **Giữ nguyên:** Mặt: gọn khỏe, cằm rõ, băng dán mũi; Tóc: cam cháy, mohawk rối; Mắt: vàng chanh; Nét tộc: da vàng ô liu, một tai khuyết góc; Trang phục: áo khoác da đua kín cổ, khăn sọc, kính bảo hộ; Màu: #a9a457 #c8642a #3a3a3a; Đạo cụ: vô lăng goòng.
- **Khi đổi mặt:** ngạc nhiên: kính rơi xuống mũi; buồn: mohawk xẹp.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin man (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 28 years old, lean athletic man, yellow-olive skin, one notched large ear, messy burnt-orange mohawk, lemon eyes, bandage across the nose, defined jaw, racing leather jacket with stripes and striped scarf, goggles on the forehead, minecart steering wheel slung on the shoulder, daredevil toothy grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_any_m2.png`: Mogwort

- **Ảnh chung**, tuổi 42 / trông 44. Triết gia bán nấm: chậm rãi, câu nào cũng như tục ngữ.
- **Giữ nguyên:** Mặt: dài, nếp cười; Tóc: xám rêu dài buộc sau, cài nấm; Mắt: hổ phách ấm; Nét tộc: da xanh lam xám, tai dài rủ, râu cằm thưa; Trang phục: áo choàng nâu nhiều lớp, vòng cổ nấm khô; Màu: #5f8a6a #8a6a3a #7ad0c0; Đạo cụ: giỏ nấm phát sáng.
- **Khi đổi mặt:** vui: nấm trên tóc sáng; giận: nhắm mắt thở dài.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin man (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 44 years old, weathered handsome middle-aged man, teal-grey green skin, long drooping ears, mossy grey hair tied back with tiny glowing mushrooms, sparse chin beard, warm amber eyes, layered earth-brown robe with a dried-mushroom necklace, basket of bioluminescent mushrooms, wisps of glowing spore light, calm amused smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_ironroot_ruler.png`: Bà trùm Zikka

- **Người đứng đầu**, tuổi 44 / trông 46. Bà trùm quyền lực: hài hước lạnh, trung thành với người trung thành.
- **Giữ nguyên:** Mặt: sắc, sẹo ở môi, một răng vàng; Tóc: bạc tím vuốt ngược, cạo một bên; Mắt: vàng rực, kính một mắt nạm ngọc; Nét tộc: da xanh rừng, tai to đính ngọc; Trang phục: áo lông thú lớn, com lê sọc, gi lê vàng, xích rễ sắt; Màu: #6f9446 #c8c8c0 #d8a83a; Đạo cụ: gậy đầu bánh răng, đồng xu.
- **Khi đổi mặt:** giận: cười rộng hơn nhưng mắt lạnh; buồn: gỡ kính, nhìn đồng xu.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin woman (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 46 years old, powerful goblin crime boss, middle-aged woman, forest-green skin, silver-violet slicked-back hair with one shaved side, blazing gold eyes with a jeweled monocle, one golden tooth, scar on the lip, huge ears with gemstones, tailored pinstripe suit and gold waistcoat under an opulent fur coat, iron-root chain of office, cane topped with a golden gear, coin rolling over the knuckles, dangerous amused smirk, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_guard_m.png`: Brugg

- **Lính gác**, tuổi 34 / trông 36. Lính gác to con hiền lành: chậm nói, thích mèo hang.
- **Giữ nguyên:** Mặt: vuông, hàm dưới nhô; Tóc: nâu ngắn dưới mũ sắt móp; Mắt: vàng nâu; Nét tộc: da ô liu đậm, hai nanh dưới; Trang phục: giáp chắp vá từ biển sắt và xích; Màu: #6f8a46 #8a8078 #a0522a; Đạo cụ: khiên nắp cống, dao bản to, mèo con.
- **Khi đổi mặt:** giận: nanh lộ, mèo con cũng xù lông; ngượng: che mặt bằng khiên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin man (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 36 years old, big burly man, dark olive skin, strong underbite with two lower tusks, kind yellow-brown eyes, short brown hair under a dented helmet, patchwork armor of riveted scrap plates and chains, round manhole-cover shield, broad dagger, tiny cave kitten peeking from the collar, bashful protective smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_trader_f.png`: Pikka

- **Thương nhân**, tuổi 30 / trông 30. Hoạt náo viên chợ trời: bán được cả hòn đá cho núi.
- **Giữ nguyên:** Mặt: thon, tàn nhang, cằm sắc; Tóc: vàng nghệ vấn cao, dây đèn quấn quanh; Mắt: cam sáng; Nét tộc: da ô liu, tai to treo thẻ giá; Trang phục: gi lê sọc, sơ mi kín cổ, ba lô hàng cao quá đầu; Màu: #8fae55 #d8c048 #b23a2a; Đạo cụ: loa đồng, túi tiền.
- **Khi đổi mặt:** vui: đèn trên tóc sáng rực; ngạc nhiên: thẻ giá bay.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin woman (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 30 years old, adult market showwoman, olive-green skin with freckles, turmeric-yellow high swept updo wrapped in string lights, bright orange eyes, price tags hanging from big ears, striped waistcoat over a buttoned shirt, towering backpack of odd wares behind the shoulders, brass megaphone, big persuasive smile, energetic pose, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_smith_m.png`: Sprokk

- **Thợ rèn**, tuổi 33 / trông 34. Thợ rèn mê thuốc nổ: hào hứng quá mức, còn đủ mười ngón nhờ may.
- **Giữ nguyên:** Mặt: góc cạnh, má cháy sém; Tóc: đen dựng, ngọn bốc khói; Mắt: vàng, đồng tử nhỏ; Nét tộc: da xanh, mép tai xém; Trang phục: áo da chống lửa trên sơ mi, đai ống đồng, găng máy; Màu: #6f9446 #3a3430 #e07a2a; Đạo cụ: mỏ hàn, tia lửa.
- **Khi đổi mặt:** buồn: khói tóc tắt; giận: tia lửa bắn mạnh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin man (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 34 years old, wiry man, green skin with soot smudges, smoking upswept black hair, gold eyes with tiny pupils, singed ear tips, blast-proof leather apron-vest over a work shirt, bandolier of brass canisters, clockwork gauntlet, welding torch with bright sparks, half-finished gear blade in the other hand, manic delighted grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_innkeeper_f.png`: Muffa

- **Chủ quán trọ**, tuổi 38 / trông 39. Bà chủ quán nấm cay: ồn, nếm mọi thứ, không nhận lời chê.
- **Giữ nguyên:** Mặt: đầy, vệt bột trên má; Tóc: hồng tía tết quanh đầu dưới mũ nấm; Mắt: vàng chanh; Nét tộc: da xanh, tai xỏ thìa nhỏ; Trang phục: áo kem hai hàng khuy, tạp dề vá, khăn đỏ; Màu: #8fae55 #a03a5a #f0e0c0; Đạo cụ: muôi khổng lồ, nồi khói lục.
- **Khi đổi mặt:** giận: hơi nước phun khỏi nồi; vui: nếm và nhắm mắt.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin woman (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 39 years old, robust middle-aged tavern matron, green skin with a smear of flour, magenta braids pinned around the head under a hat shaped like a mushroom cap, lemon-yellow eyes, tiny spoon earrings, cream double-breasted jacket with patched apron, red neckerchief, giant ladle dripping glowing green stew, curling aromatic steam, proud challenging grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `goblin_quest_m.png`: Skitt

- **Người nhờ việc**, tuổi 31 / trông 31. Người đưa việc trong hầm tối: thì thầm, nhớ mọi ngã rẽ.
- **Giữ nguyên:** Mặt: hẹp, sắc, sẹo mí; Tóc: xanh rêu dài che một mắt; Mắt: vàng phát sáng; Nét tộc: da xanh lam xám, tai rất dài; Trang phục: mũ trùm tối, khăn mặt kéo xuống, đai móc leo; Màu: #5f8a6a #2a3038 #7ad0c0; Đạo cụ: đèn đom đóm, bản đồ khắc xương.
- **Khi đổi mặt:** ngạc nhiên: lộ con mắt sau tóc; vui: đom đóm bay ra.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult goblin man (green-toned skin, large pointed ears, mature adult face and adult proportions), clearly adult, looks about 31 years old, slim rogue, teal-grey green skin, very long ears, mossy hair covering one glowing yellow eye, scar on the eyelid, dark hooded cloak with the face scarf pulled down, climbing hooks harness, firefly lantern lighting the face from below left, bone-carved map offered forward, quiet conspiratorial smirk, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Slime (`slime`)

### `slime_any_f.png`: Lumi

- **Ảnh chung**, tuổi 45 / trông 27. Cô gái hồ sáng tò mò: hỏi mọi thứ, bắt chước con người.
- **Giữ nguyên:** Mặt: trái xoan thanh; Tóc: gel xanh cyan dài, ngọn nhỏ giọt; Mắt: xanh thẫm có ánh sao; Nét tộc: thân gel trong, bọt khí, lõi sáng như trâm cài áo; Trang phục: áo pha lê cổ cao, khăn sương; Màu: #6fd0e0 #e8f8ff #3a5ac0; Đạo cụ: hoa pha lê.
- **Khi đổi mặt:** vui: bọt khí nổi nhanh, lõi sáng; buồn: ngọn tóc chảy xuống.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person woman (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 27 years old, translucent cyan gel skin with tiny bubbles, long flowing gel hair whose tips drip like water, deep starry indigo eyes, softly glowing core worn like a brooch on a high-collared opaque crystal-beaded gown with a misty shawl, holding a crystal flower, curious radiant smile, refracted light, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_any_f2.png`: Vioré

- **Ảnh chung**, tuổi 62 / trông 33. Ca sĩ opera pha lê: kịch tính, tự ái, giọng làm rung kính.
- **Giữ nguyên:** Mặt: dài quý phái; Tóc: tím oải hương vấn cao như sóng thủy tinh; Mắt: hồng tím; Nét tộc: gel tím ánh ngọc trai, pha lê nổi trong tóc; Trang phục: áo dạ hội tím than kín cổ, tay chuông; Màu: #c79af0 #3a2a5a #f0d8ff; Đạo cụ: quạt pha lê, sóng âm.
- **Khi đổi mặt:** giận: tóc hóa gai pha lê; ngượng: cả mặt chuyển hồng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person woman (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 33 years old, pearlescent lavender gel skin, tall sculpted updo like frozen glass waves, magenta-violet eyes, regal face, crystals suspended inside the translucent hair, deep violet high-necked opera gown with bell sleeves, crystal fan, visible ripples of sound light, theatrical graceful smile, hand raised, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_any_m.png`: Azuro

- **Ảnh chung**, tuổi 50 / trông 28. Kỵ sĩ gel lịch thiệp: học nghi thức từ sách cũ nên hơi sai.
- **Giữ nguyên:** Mặt: thon, cằm gọn; Tóc: xanh dương, sóng ngược sau; Mắt: vàng nhạt; Nét tộc: gel lam trong, ánh sáng bên trong; Trang phục: áo khoác trắng cổ đứng, nơ lụa, giáp vai pha lê; Màu: #5aa0e0 #ffffff #d8c070; Đạo cụ: bông hồng cầm ngược.
- **Khi đổi mặt:** ngượng: bông hồng chìm vào tay gel; ngạc nhiên: tóc nảy thành giọt.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person man (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 28 years old, translucent sapphire-blue gel skin, handsome face, swept-back wave-like gel hair, pale gold eyes, white high-collar tailcoat with silk cravat and a crystal pauldron, offering a rose held upside down by mistake, perfectly courteous earnest smile, inner glow, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_any_m2.png`: Jadeon

- **Ảnh chung**, tuổi 68 / trông 38. Thiền sư hồ yên: bình thản, hài hước bất ngờ.
- **Giữ nguyên:** Mặt: rộng, hiền; Tóc: lục ngọc dài thẳng như thác; Mắt: trắng sữa ánh lục; Nét tộc: gel lục, lá sen nổi trong tóc; Trang phục: áo thiền xám nhiều lớp, tràng hạt pha lê; Màu: #8fe0a0 #8a9098 #f0f0d8; Đạo cụ: chén trà bốc hơi.
- **Khi đổi mặt:** vui: gợn sóng tròn lan trên má; giận: bề mặt phẳng lặng tuyệt đối.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person man (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 38 years old, translucent jade-green gel skin, serene mature face, long straight hair like a waterfall with a small lotus leaf floating inside it, milky green eyes, layered grey monk-like robe with large crystal prayer beads, steaming tea bowl, tranquil half-lidded smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_marsh_ruler.png`: Mẫu Thể Aquelle

- **Người đứng đầu**, tuổi 210 / trông 42. Mẹ chung của bầy: ấm, nghĩ bằng nhiều giọng, nghiêm khi con bị hại.
- **Giữ nguyên:** Mặt: thanh tú, chín chắn; Tóc: trong suốt ánh cầu vồng, dài hòa vào nước; Mắt: bạc xanh nhiều vòng; Nét tộc: gel cầu vồng, vương miện pha lê mọc từ đầu; Trang phục: áo nữ hoàng bằng pha lê, cổ quạt cao; Màu: #a0e8f0 #e8c8f8 #ffffff; Đạo cụ: các giọt sáng bay quanh.
- **Khi đổi mặt:** giận: pha lê chuyển đỏ tía; buồn: giọt sáng rơi như mưa.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person woman (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 42 years old, regal mature slime queen, iridescent opalescent gel skin shifting cyan to pink, endless translucent hair flowing into ribbons of water, silver-blue eyes with concentric rings, crown of natural crystals growing from the head, high fan-collared opaque royal gown of faceted crystal plates and white silk, large glowing core like a brooch, small droplets of light orbiting, benevolent all-knowing smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_guard_f.png`: Prisma

- **Lính gác**, tuổi 64 / trông 31. Vệ binh gương: thẳng thừng, không hiểu nói đùa.
- **Giữ nguyên:** Mặt: góc cạnh, nghiêm; Tóc: trắng băng ngang vai như kính; Mắt: xanh cyan sáng; Nét tộc: gel xanh nhạt có mặt cắt pha lê; Trang phục: giáp pha lê lập thể, áo choàng lam; Màu: #c8f0f8 #5fc0d0 #4a5a80; Đạo cụ: thương pha lê, khiên lăng kính.
- **Khi đổi mặt:** giận: mặt cắt sắc hơn; ngượng: cầu vồng chạy khắp giáp.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person woman (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 31 years old, pale ice-blue gel skin partly faceted like cut crystal, sharp composed face, blunt shoulder-length glassy white hair, bright cyan eyes, geometric crystal plate armor with a blue cape, prism shield splitting light into a rainbow, crystal spear, literal-minded stoic stare, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_trader_m.png`: Gummo

- **Thương nhân**, tuổi 82 / trông 44. Thương nhân béo tốt: giữ hàng trong vai, cười rung.
- **Giữ nguyên:** Mặt: tròn; Tóc: cam mật chải bóng; Mắt: nâu đỏ; Nét tộc: gel hổ phách, xu và chìa khóa nổi bên trong, ria gel xoăn; Trang phục: gi lê gấm, áo khoác đỏ, mũ chóp nhỏ; Màu: #f0b050 #8a2a3a #f0e0b0; Đạo cụ: đồng xu, chìa khóa.
- **Khi đổi mặt:** vui: xu bên trong lách cách; ngạc nhiên: ria duỗi thẳng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person man (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 44 years old, jolly round middle-aged gentleman, translucent amber gel skin with coins and keys suspended inside the neck and hands, glossy honey hair and curled gel moustache, russet eyes, burgundy coat with a brocade waistcoat and small top hat, pulling a coin from his own sleeve, twinkling salesman smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_smith_f.png`: Forgelle

- **Thợ rèn**, tuổi 66 / trông 34. Thợ đúc pha lê: nung bằng chính thân nhiệt, thẳng tính, tự hào.
- **Giữ nguyên:** Mặt: khỏe, cằm rõ; Tóc: cam hồng như thủy tinh nóng, búi cao; Mắt: trắng vàng; Nét tộc: gel san hô chuyển vàng ở tay; Trang phục: tạp dề da trên áo thợ cổ cao, găng kính; Màu: #f0907a #ffd070 #3a4458; Đạo cụ: ống thổi, thanh pha lê nóng chảy.
- **Khi đổi mặt:** giận: màu nóng lên tới má; buồn: nguội thành xanh xám.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person woman (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 34 years old, strong mature glass-smith, translucent coral gel skin turning molten gold at the hands, hair like hot blown glass in a high knot, white-gold eyes, heavy leather apron over a dark high-necked work shirt, blowpipe with a glowing crystal bulb, unfinished crystal dagger, confident satisfied smile, warm light inside the body, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_innkeeper_f.png`: Dewla

- **Chủ quán trọ**, tuổi 58 / trông 32. Chủ quán vườn sương: chăm chút, nói chuyện với cây và khách như nhau.
- **Giữ nguyên:** Mặt: tươi, má đầy; Tóc: xanh lá non dưới mũ rơm, giọt sương; Mắt: xanh ngọc; Nét tộc: gel lục nhạt, mầm cây mọc trong tóc; Trang phục: sơ mi lanh kín cổ, váy yếm vải, khăn cổ; Màu: #b0f0a0 #f0e8d0 #5a8a60; Đạo cụ: khay nước quả pha lê.
- **Khi đổi mặt:** vui: mầm trong tóc nở; buồn: vành mũ nhỏ nước.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person woman (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 32 years old, translucent spring-green gel skin, fresh mature face, leaf-green gel hair under a wide straw hat with dewdrops and tiny sprouts, turquoise eyes, buttoned linen shirt with a canvas pinafore and neckerchief, tray of glowing crystal-fruit drinks, warm sunny hostess smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `slime_quest_m.png`: Pellu

- **Người nhờ việc**, tuổi 60 / trông 30. Người chạy việc của hồ: hay lo, xin giúp rất lễ phép.
- **Giữ nguyên:** Mặt: mềm, mắt cụp hiền; Tóc: bạc hà gợn, cột thấp; Mắt: xanh lam sâu; Nét tộc: gel bạc hà, thư nổi trong ống trong suốt; Trang phục: áo khoác đưa thư trắng lam, khăn chéo, mũ cài pha lê; Màu: #a0e8d0 #ffffff #4a80b0; Đạo cụ: chai thư phát sáng.
- **Khi đổi mặt:** buồn: má nhỏ giọt; vui: bề mặt lấp lánh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult slime person man (humanoid adult body of translucent gel, fully clothed), clearly adult, looks about 30 years old, translucent mint gel skin, gentle face with droopy kind eyes in deep blue, softly rippling low-tied hair, white and pale-blue courier coat with a crossed sash and crystal-badged cap, holding out a glowing message bottle with both hands, hopeful polite smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Long nhân (`dragonkin`)

### `dragonkin_any_f.png`: Kaida

- **Ảnh chung**, tuổi 78 / trông 28. Võ sĩ kiêu hãnh: thách đấu để kết bạn.
- **Giữ nguyên:** Mặt: sắc, gò má phủ vảy; Tóc: đỏ lửa dài buộc cao; Mắt: vàng cam, đồng tử dọc; Nét tộc: sừng ngà cong ra sau, vảy đỏ ở má và cổ; Trang phục: giáp vảy đỏ đen cổ cao, khăn eo; Màu: #c0583a #2a1d1d #d8a040; Đạo cụ: găng vuốt, lửa nhỏ.
- **Khi đổi mặt:** vui: lửa bật ở khóe môi; ngượng: vảy ửng, nhìn lệch.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin woman (horns and scales), clearly adult, looks about 28 years old, crimson high ponytail like a flame, orange-gold slit-pupil eyes, swept-back ivory horns, red scales along the cheekbones and neck, athletic, black and red scale-mail with a high gorget and sash, clawed gauntlet clenched with a flicker of fire, fierce delighted grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_any_f2.png`: Ryuuha

- **Ảnh chung**, tuổi 96 / trông 34. Nữ quản khố thanh lịch: lạnh lùng, nhớ từng đồng của gia tộc.
- **Giữ nguyên:** Mặt: dài, điềm tĩnh; Tóc: xanh đen thẳng dài, mái bằng; Mắt: xanh băng, đồng tử dọc; Nét tộc: sừng nhánh như ngọc, vảy lam ở thái dương; Trang phục: áo gấm lam nhiều lớp cổ cao, choàng lông; Màu: #4a7a9a #2f4a7a #e8dcb0; Đạo cụ: sổ kho báu, chìa ngọc.
- **Khi đổi mặt:** giận: hơi băng thoát khỏi môi; buồn: mi hạ, tay siết chìa.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin woman (horns and scales), clearly adult, looks about 34 years old, long straight blue-black hair with blunt bangs, ice-blue slit eyes, branching jade-like horns, azure scales at the temples, tall and elegant, layered blue brocade robe with high collar and fur stole, treasury ledger and ornate jade key, aloof refined gaze with a faint smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_any_m.png`: Zarek

- **Ảnh chung**, tuổi 72 / trông 27. Kỵ sĩ trời tự phụ: khoe khoang, liều vì bạn.
- **Giữ nguyên:** Mặt: đẹp, cằm sắc; Tóc: vàng cát rối gió; Mắt: đỏ cam, đồng tử dọc; Nét tộc: sừng thẳng, vảy trên mũi, cánh da nhỏ; Trang phục: áo bay da nâu, khăn trắng, giáp vai đầu rồng; Màu: #d8c9a8 #8a4a2a #c8302a; Đạo cụ: kính bay.
- **Khi đổi mặt:** ngạc nhiên: cánh bật mở; ngượng: kéo kính bay xuống.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin man (horns and scales), clearly adult, looks about 27 years old, tousled sandy-gold hair, red-orange slit eyes, straight horns, light scales over the nose bridge, small leathery wings behind the shoulders, brown aviator coat with white scarf and a dragon-head pauldron, flight goggles hooked on a finger, dazzling self-assured smirk, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_any_m2.png`: Torvann

- **Ảnh chung**, tuổi 105 / trông 38. Võ tăng núi: ít lời, nấu ăn giỏi.
- **Giữ nguyên:** Mặt: vuông, râu ngắn; Tóc: đen tết dài sau gáy, cạo hai bên; Mắt: xanh lục, đồng tử dọc; Nét tộc: sừng cừu lớn, vảy lục ở cổ; Trang phục: áo võ tăng xám xanh, giáp một vai; Màu: #5a8a4a #4a4a4a #d8a040; Đạo cụ: chuỗi hạt đá quấn tay.
- **Khi đổi mặt:** vui: chỉ khóe mắt cong; giận: khói mỏng từ mũi.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin man (horns and scales), clearly adult, looks about 38 years old, tall broad man, long black warrior braid with shaved sides, short beard, green slit eyes, large curled ram-like horns, emerald scales on the neck, layered slate monk robe with one bronze pauldron, stone prayer beads wrapped around the fist, still mountain-like calm, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_dragonspine_ruler.png`: Long chủ Vharok

- **Người đứng đầu**, tuổi 480 / trông 55. Chúa tể gia tộc: lời nói nặng như núi, trọng người dám cãi.
- **Giữ nguyên:** Mặt: dữ dội, sẹo mắt, vảy phủ hàm; Tóc: xám tro bờm dài, râu quai; Mắt: nham thạch, đồng tử dọc; Nét tộc: bốn sừng đen viền vàng, cánh lớn gấp; Trang phục: giáp long lân đen, áo choàng nặng, xích vàng; Màu: #2a1d1d #c8643a #d8a040; Đạo cụ: đại kiếm răng rồng.
- **Khi đổi mặt:** giận: khe giáp sáng rực; vui: cười trầm, lộ một nanh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin man (horns and scales), clearly adult, looks about 55 years old, towering elder dragonlord, ash-grey mane and full beard, magma-orange slit eyes glowing, scar over one eye, four black horns banded with gold, dark scales along the jaw, great folded wings behind, obsidian dragon-scale plate with ember-lit cracks and a heavy mantle clasped with gold chains, dragon-fang greatsword hilt, overwhelming solemn stare, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_guard_m.png`: Drogath

- **Lính gác**, tuổi 88 / trông 35. Lính cổng danh dự: thử sức mọi khách, luôn cúi chào sau đó.
- **Giữ nguyên:** Mặt: vuông, sẹo cằm; Tóc: đỏ sẫm cắt sát; Mắt: vàng, đồng tử dọc; Nét tộc: một sừng gãy bịt đồng, vảy đỏ ở mày và hàm; Trang phục: giáp đồng nặng, vai gai, khăn gia tộc; Màu: #a83a2a #b08040 #3a3030; Đạo cụ: đại kiếm hai tay.
- **Khi đổi mặt:** vui: gật đầu, nanh lộ; giận: mắt sáng dưới bóng mày.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin man (horns and scales), clearly adult, looks about 35 years old, hulking warrior, close-cropped dark-red hair, gold slit eyes, one broken horn capped with bronze, red scales over jaw and brow, heavy bronze plate with spiked pauldrons and clan banner sash, both hands on the pommel of an enormous greatsword, respectful challenging half grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_trader_f.png`: Sapphira

- **Thương nhân**, tuổi 86 / trông 31. Nhà sưu tập báu vật: mê đồ lấp lánh, mặc cả như đấu kiếm.
- **Giữ nguyên:** Mặt: tim, mắt mèo; Tóc: vàng kim uốn sóng; Mắt: tím, đồng tử dọc; Nét tộc: sừng xoắn treo trang sức, vảy vàng, đuôi vàng; Trang phục: áo gấm đỏ tía cổ cao, vòng tay chồng; Màu: #d8a040 #7a2a5a #f0dcb0; Đạo cụ: viên đá quý lớn.
- **Khi đổi mặt:** vui: mắt lấp lánh như ngọc; giận: ôm chặt viên đá.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin woman (horns and scales), clearly adult, looks about 31 years old, glamorous woman, wavy golden hair, violet slit eyes, spiral horns draped with fine jewelry chains, golden scales on the cheekbones, high-collared magenta brocade coat with stacked bracelets, golden scaled tail curling behind, admiring a huge faceted gem held to the light, covetous playful smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_smith_f.png`: Ignara

- **Thợ rèn**, tuổi 92 / trông 33. Thợ rèn thổi lửa: nóng nảy, cười sảng khoái, nung sắt bằng hơi thở.
- **Giữ nguyên:** Mặt: khỏe, muội trên trán; Tóc: cam than hồng buộc khăn; Mắt: đỏ hồng ngọc; Nét tộc: sừng ngắn cong, vảy cam ở cẳng tay; Trang phục: tạp dề da rồng, áo thợ cổ cao, găng một bên; Màu: #d8602a #3a3030 #e8b050; Đạo cụ: búa, hơi lửa.
- **Khi đổi mặt:** vui: ngọn tóc bùng sáng; buồn: tóc xám như tro nguội.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin woman (horns and scales), clearly adult, looks about 33 years old, strong woman, ember-orange hair that glows at the tips under a bandana, ruby slit eyes, short curved horns, orange scales on the forearms, soot on the brow, dragonhide apron over a high-necked work tunic, breathing a thin stream of fire onto a glowing blade while grinning sideways, hammer ready, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_innkeeper_m.png`: Bromdar

- **Chủ quán trọ**, tuổi 150 / trông 46. Chủ quán bên miệng núi lửa: kể chuyện phóng đại, đãi khách như họ hàng.
- **Giữ nguyên:** Mặt: rám, vết chân chim, cười to; Tóc: đồng đỏ dreadlock buộc vòng xương; Mắt: vàng lục, đồng tử dọc; Nét tộc: nhiều sừng nhỏ, vảy lục, râu rậm; Trang phục: gi lê da drake, sơ mi đỏ, tạp dề dày; Màu: #a8542a #5a8a4a #e0d8c0; Đạo cụ: xiên thịt cháy lửa, vò rượu.
- **Khi đổi mặt:** ngạc nhiên: ngọn lửa trên xiên tắt; buồn: vuốt vòng xương.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin man (horns and scales), clearly adult, looks about 46 years old, big hearty middle-aged host, bronze dreadlocks tied with bone rings, thick beard, yellow-green slit eyes with laugh lines, several small horns, moss-green scales on the neck, drake-hide waistcoat over a buttoned red shirt, heavy apron, flaming meat skewer in one hand and a clay wine jug under the arm, boastful welcoming laugh, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `dragonkin_quest_m.png`: Raiden

- **Người nhờ việc**, tuổi 84 / trông 32. Sứ giả bão của Long Tích: trang nghiêm, vội như sấm.
- **Giữ nguyên:** Mặt: gầy khỏe, sẹo dọc má; Tóc: bạc xanh vấn cao, hai lọn dài; Mắt: tím sấm, đồng tử dọc; Nét tộc: sừng hươu dài, vảy lam bạc; Trang phục: haori lam đậm hoa văn mây cổ kín, giáp ngực; Màu: #4a7a9a #c8ccd0 #6a5ab0; Đạo cụ: chiếu thư buộc tia điện.
- **Khi đổi mặt:** vui: gật rất nhẹ, một khóe môi; giận: tia điện quanh sừng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult dragonkin man (horns and scales), clearly adult, looks about 32 years old, lean dignified envoy, silver-blue topknot with two long loose locks, vertical scar on the cheek, violet slit eyes, long antler-like horns, silver-blue scales on the neck, dark indigo haori with storm-cloud pattern over a chest guard, sealed decree scroll crackling with small arcs of lightning, grave urgent look, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Vong nhân (`undead`)

### `undead_any_f.png`: Isolde

- **Ảnh chung**, tuổi 168 / trông 27. Tiểu thư thư viện mộ: lễ phép, đãng trí, thơm mùi oải hương.
- **Giữ nguyên:** Mặt: thanh, vết khâu mảnh ở má; Tóc: trắng ngà dài lượn, cài hoa linh hồn; Mắt: ngọc lam phát sáng; Nét tộc: da ngà xám, chỉ khâu bạc, bướm hồn; Trang phục: áo tang xanh khói cổ ren kín, khăn voan; Màu: #e6e0cc #5a6488 #7af0e0; Đạo cụ: sách cũ.
- **Khi đổi mặt:** vui: hoa hồn sáng; buồn: bướm hồn đậu lên vai.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead woman (elegant, not gory), clearly adult, looks about 27 years old, pale ivory-grey skin, delicate silver stitches on one cheek, long wavy bone-white hair with glowing soul blossoms, luminous turquoise eyes, smoky-blue Victorian mourning gown with a high lace collar and veil, old book hugged to the chest, ghostly butterflies, wistful gentle smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_any_f2.png`: Marrow

- **Ảnh chung**, tuổi 190 / trông 33. Bà mai táng dí dỏm: hài đen, rất tử tế với người mới chết.
- **Giữ nguyên:** Mặt: góc cạnh, nửa mặt vẽ sọ hoa; Tóc: tím than bob ngắn, mái dài; Mắt: lục lam lạnh; Nét tộc: một bàn tay xương khảm vàng; Trang phục: com lê đen, nơ tím, mũ nhỏ có voan; Màu: #2a2430 #7a5a9a #c9a24a; Đạo cụ: danh thiếp.
- **Khi đổi mặt:** vui: hình sọ như cùng cười; giận: mắt chuyển trắng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead woman (elegant, not gory), clearly adult, looks about 33 years old, ashen skin, half the face painted as an ornate floral skull, sleek short violet-black bob with a long fringe, cold teal glowing eyes, one elegant skeletal hand inlaid with gold, sharp black undertaker suit with purple cravat and small veiled hat, offering a business card, deadpan witty smirk, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_any_m.png`: Lucan

- **Ảnh chung**, tuổi 150 / trông 29. Hiệp sĩ không nhớ tên: trung thành, tìm quá khứ.
- **Giữ nguyên:** Mặt: đẹp hốc hác; Tóc: xám tro ngang cằm; Mắt: lam hồn; Nét tộc: vết nứt như sứ ở trán, lửa hồn trong giáp; Trang phục: giáp bạc cũ, áo choàng rách thêu; Màu: #9a9ab0 #3a4458 #7af0e0; Đạo cụ: gia huy vỡ.
- **Khi đổi mặt:** vui: lửa hồn ấm hơn; ngạc nhiên: vết nứt sáng bừng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead man (elegant, not gory), clearly adult, looks about 29 years old, handsome gaunt man, cool pale skin with a porcelain-like crack over the forehead glowing faint blue, chin-length ash-grey hair, spectral blue eyes, tarnished ornate silver armor with soul-fire in the gaps, tattered embroidered cloak, broken crest medallion held in the palm, melancholic noble gaze, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_any_m2.png`: Barnaby Xương

- **Ảnh chung**, tuổi 205 / trông 45. Quý ông bộ xương hoạt bát: đùa về xương, áo luôn phẳng.
- **Giữ nguyên:** Mặt: đầu lâu ngà sạch khắc hoa văn vàng; Tóc: không tóc, mũ chóp cao cài lông; Mắt: lửa lục trong hốc mắt; Nét tộc: bộ xương người lớn, mày xương cử động; Trang phục: áo đuôi tôm đỏ rượu, nơ trắng, găng; Màu: #f0e8d0 #6a2030 #60e0a0; Đạo cụ: gậy, khay trà.
- **Khi đổi mặt:** mày xương và cỡ lửa mắt diễn tả cảm xúc; ngạc nhiên: hàm rơi, mũ bật lên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead man (elegant, not gory), clearly adult, looks about 45 years old, charming animated skeleton gentleman, clean ivory skull with gold filigree engravings and very expressive brow ridges, emerald flames in the eye sockets, tall top hat with a feather, wine-red tailcoat with white cravat and gloves, balancing a silver tea tray, cheerful theatrical bow, elegant, not gory, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_forsaken_ruler.png`: Vua Ossian

- **Người đứng đầu**, tuổi 920 / trông 50. Vị vua nhớ hết mọi người chết: mệt mỏi, nhân từ, nghiêm với kẻ quên.
- **Giữ nguyên:** Mặt: gò má sắc, nửa mặt nạ sứ trắng; Tóc: trắng dài dưới vương miện ghép từ chìa khóa mộ; Mắt: lam hồn sâu; Nét tộc: một bàn tay xương; Trang phục: giáp vua đen bạc, áo choàng lông quạ, xích thẻ tên; Màu: #e8e8e8 #22263a #7a80a0; Đạo cụ: sách tên người chết.
- **Khi đổi mặt:** giận: mặt nạ nứt sáng; buồn: mắt gần tắt, tay vuốt trang sách.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead man (elegant, not gory), clearly adult, looks about 50 years old, ancient undead king, gaunt noble face partly covered by a white porcelain mask, long white hair beneath a jagged crown made of tomb keys, deep spectral blue eyes, black and silver royal armor with a raven-feather mantle, chains of tiny engraved name plates, one skeletal hand on a great open book of names, soul wisps, sorrowful dignified expression, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_guard_m.png`: Sir Garrick

- **Lính gác**, tuổi 176 / trông 38. Lính canh cổng mộ: vẫn đợi lệnh đổi gác từ trăm năm trước.
- **Giữ nguyên:** Mặt: hốc hác; Tóc: đen bạc dưới mũ trụ mở; Mắt: trắng lam; Nét tộc: da xám, râu ngắn bạc, lửa hồn trong giáp; Trang phục: giáp tấm tối, áo choàng rách, xích; Màu: #4a5060 #8f8aa0 #7af0e0; Đạo cụ: rìu dài, đèn lồng hồn.
- **Khi đổi mặt:** vui: đứng nghiêm chào; buồn: đèn lồng mờ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead man (elegant, not gory), clearly adult, looks about 38 years old, weathered grey-skinned knight, short silver beard, black-silver hair, pale blue glowing eyes under an open great helm, dark pitted plate armor leaking blue soul-fire, ragged cloak, long axe and a soul lantern, dutiful tired look, straight posture, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_trader_m.png`: Silas Quan Tài

- **Thương nhân**, tuổi 214 / trông 41. Kẻ buôn kỷ vật: ngọt giọng, món nào cũng có chuyện ma.
- **Giữ nguyên:** Mặt: dài, cười rộng; Tóc: xanh khói rẽ lệch; Mắt: vàng lục phát sáng; Nét tộc: chỉ vàng trang trí ở khóe môi; Trang phục: áo khoác dài đầy món treo bên trong, khăn lụa; Màu: #5a6488 #b0a888 #c9a24a; Đạo cụ: đồng hồ quả quýt, rương hình quan tài.
- **Khi đổi mặt:** giận: nụ cười giữ nguyên, mắt tắt; ngạc nhiên: đồng hồ chạy ngược.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead man (elegant, not gory), clearly adult, looks about 41 years old, tall slender middle-aged man, greenish pale skin, decorative gold stitching at the corners of the mouth, smoky-blue side-parted hair, chartreuse glowing eyes, long coat opened to show rows of trinkets hanging on the lining over a buttoned waistcoat, silk scarf, dangling pocket watch and small coffin-shaped case, velvet salesman smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_smith_f.png`: Hester Than

- **Thợ rèn**, tuổi 182 / trông 37. Thợ rèn lửa hồn: nói cộc, rèn bia mộ đẹp nhất xứ.
- **Giữ nguyên:** Mặt: vuông, sẹo bỏng cũ; Tóc: xám sắt tết dày quấn cổ; Mắt: cam lam xen kẽ; Nét tộc: vết khâu xanh ở cằm, một tay giả bằng xương và sắt; Trang phục: tạp dề da đen, áo thợ cổ cao, khăn đầu; Màu: #6a6458 #2a2a32 #60b0f0; Đạo cụ: búa hình bia mộ, lửa xanh.
- **Khi đổi mặt:** vui: lửa xanh pha vàng; giận: tay sắt siết, lửa bùng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead woman (elegant, not gory), clearly adult, looks about 37 years old, sturdy undead blacksmith woman, ash-grey skin with blue stitches along the jaw, thick iron-grey braid wrapped like a scarf, eyes burning orange with blue rims, prosthetic arm of carved bone and black iron, heavy black leather apron over a high-collared work shirt, tombstone-shaped hammer, blue soul-fire reflected on a sword blade, blunt satisfied half smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_innkeeper_f.png`: Bà Morwenna

- **Chủ quán trọ**, tuổi 760 / trông 66. Chủ quán trọ cuối đường: hiền như bà ngoại, nhớ tên cả con mèo thứ bảy.
- **Giữ nguyên:** Mặt: nhăn đẹp; Tóc: trắng bạc búi lớn cài xương chạm; Mắt: lam nhạt; Nét tộc: da ngà có vân hoa bạc; Trang phục: váy đen thêu hoa cổ kín, khăn ren, tạp dề; Màu: #dcd8c8 #2a2838 #9a9ab0; Đạo cụ: nến lửa xanh, chùm chìa phòng.
- **Khi đổi mặt:** vui: ngọn nến cao lên; giận: nến cháy đỏ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead woman (elegant, not gory), clearly adult, looks about 66 years old, dignified elderly woman, ivory skin with fine wrinkles and faint silver floral markings, large white bun with carved bone pins, soft pale-blue glowing eyes, embroidered black high-collar dress with lace shawl and apron, ring of old room keys and a candle with a blue flame, kind grandmotherly smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `undead_quest_m.png`: Percival Thư

- **Người nhờ việc**, tuổi 134 / trông 30. Sứ giả hối hả: chết khi đang giao thư, vẫn quyết giao cho xong.
- **Giữ nguyên:** Mặt: tươi, tàn nhang xám; Tóc: nâu hạt dẻ bạc màu, mũ lông; Mắt: xanh lam sáng; Nét tộc: chỉ khâu xanh ở cổ; Trang phục: áo đưa thư xanh sờn dính tem cổ, khăn, túi; Màu: #6a7a9a #8a6a4a #e6e0cc; Đạo cụ: phong thư phát sáng.
- **Khi đổi mặt:** ngạc nhiên: thư bay tung; buồn: nhìn phong thư không người nhận.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult awakened undead man (elegant, not gory), clearly adult, looks about 30 years old, lively man, pale skin with greyish freckles and neat blue stitches on the neck, faded chestnut hair under a feathered courier cap, bright blue glowing eyes, worn blue postal coat with old stamps stuck to it, satchel overflowing with glowing letters, urgent optimistic grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Ma cà rồng (`vampire`)

### `vampire_any_f.png`: Rosalind

- **Ảnh chung**, tuổi 140 / trông 27. Tiểu thư vũ hội: nồng nhiệt, thích khiêu vũ tới sáng.
- **Giữ nguyên:** Mặt: trái xoan, da tuyết; Tóc: vàng nhạt uốn lọn, nơ đen; Mắt: đỏ hồng ngọc; Nét tộc: tai hơi nhọn, nanh nhỏ, dơi nhỏ; Trang phục: đầm nhung đỏ thẫm cổ ren cao, áo choàng vai; Màu: #a01c30 #f0ece4 #1c1620; Đạo cụ: quạt lông, hoa hồng sẫm.
- **Khi đổi mặt:** vui: nanh lộ khi cười; ngượng: quạt che tới má.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat woman (pale skin, pointed ears), clearly adult, looks about 27 years old, porcelain skin, pale blonde ringlets with a black velvet bow, ruby eyes, tiny fangs, slightly pointed ears, deep crimson velvet ball gown with a high lace collar and short cape, black feather fan and a dark rose, tiny bat perched near the shoulder, vivacious inviting smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_any_f2.png`: Noctelle

- **Ảnh chung**, tuổi 180 / trông 33. Nữ thợ săn đêm lạnh lùng: ít lời, danh dự trên hết.
- **Giữ nguyên:** Mặt: sắc, môi sẫm; Tóc: bạc dài thẳng buộc thấp; Mắt: đỏ rượu sáng; Nét tộc: tai nhọn, da tuyết; Trang phục: áo khoác dài da đen cổ dựng, giáp ngực bạc; Màu: #d8d8e0 #2a2030 #7a1a2a; Đạo cụ: kiếm mảnh.
- **Khi đổi mặt:** vui: chỉ mắt mềm đi; giận: đồng tử thành khe.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat woman (pale skin, pointed ears), clearly adult, looks about 33 years old, striking tall woman, long straight silver hair tied low, glowing wine-red eyes, dark lips, pointed ears, black leather long coat with an upturned collar, silver breastplate engraved with roses, slender rapier raised in salute, falling snow, cool lethal elegance, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_any_m.png`: Adrien

- **Ảnh chung**, tuổi 130 / trông 28. Nhạc sĩ lãng tử: u sầu nửa thật nửa diễn.
- **Giữ nguyên:** Mặt: thanh tú, quầng mắt; Tóc: đen gợn ngang vai; Mắt: đỏ san hô; Nét tộc: tai nhọn, da nhợt; Trang phục: sơ mi trắng cổ bèo cài kín, áo khoác nhung tím than; Màu: #1c1620 #3a3460 #efe2e0; Đạo cụ: vĩ cầm.
- **Khi đổi mặt:** buồn: tóc che một mắt; ngạc nhiên: vĩ trượt khỏi dây.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat man (pale skin, pointed ears), clearly adult, looks about 28 years old, delicately handsome man, pale skin, wavy black shoulder-length hair, melancholy coral-red eyes, pointed ears, midnight-violet velvet coat with a buttoned white ruffled shirt and cameo brooch, violin under the arm, bow in hand, moonlit snow glow, romantic wistful smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_any_m2.png`: Casimir

- **Ảnh chung**, tuổi 195 / trông 42. Quý tộc đấu kiếm: hào hoa, phép tắc cổ lỗ.
- **Giữ nguyên:** Mặt: góc cạnh, ria mảnh; Tóc: nâu đỏ sẫm vuốt ngược, bạc thái dương; Mắt: đỏ thẫm; Nét tộc: tai nhọn, nhẫn gia tộc; Trang phục: áo nhà binh đỏ rượu khuy vàng, áo choàng lót đỏ; Màu: #4a2030 #a01c30 #c9a24a; Đạo cụ: ly rượu huyết hoa phát sáng.
- **Khi đổi mặt:** giận: đặt ly xuống, cười tắt; vui: nâng ly.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat man (pale skin, pointed ears), clearly adult, looks about 42 years old, distinguished mature man, slicked-back dark auburn hair with silver temples, thin moustache, deep crimson eyes, pointed ears, burgundy military tailcoat with gold frogging, black cape with scarlet lining, crystal glass of glowing red flower wine, impeccable amused smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_crimson_ruler.png`: Nữ bá tước Carmine

- **Người đứng đầu**, tuổi 900 / trông 40. Nữ chủ nhân lâu đài: quyến rũ bằng trí tuệ, giữ luật danh dự tuyệt đối.
- **Giữ nguyên:** Mặt: cao sang, gò má cao; Tóc: đỏ huyết rất dài, vấn dưới vương miện; Mắt: đỏ rực viền vàng; Nét tộc: tai nhọn, vương miện gai hồng bạc, đàn dơi; Trang phục: đại lễ phục đen đỏ kín, cổ quạt ren cao, áo lông trắng; Màu: #a01c30 #1c1620 #f0ece4; Đạo cụ: quyền trượng hoa hồng trong băng.
- **Khi đổi mặt:** giận: tuyết quanh nàng đứng yên; vui: cười không lộ nanh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat woman (pale skin, pointed ears), clearly adult, looks about 40 years old, majestic vampire countess, mature face, porcelain skin, immensely long blood-red hair arranged under a silver crown of rose thorns, crimson eyes with golden rims, regal black and scarlet gown fully covered with a towering Medici lace collar, white fur mantle, sceptre topped with a rose frozen in ice, swirl of bats and snow, intelligent commanding smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_guard_f.png`: Valeska

- **Lính gác**, tuổi 160 / trông 31. Hiệp sĩ hồng: chính trực, ghét bị gọi là quái vật.
- **Giữ nguyên:** Mặt: vuông thanh, sẹo cằm; Tóc: đen ngắn cạo một bên; Mắt: đỏ tươi; Nét tộc: tai nhọn, nanh; Trang phục: giáp đen khảm hồng bạc, áo choàng lông; Màu: #2a2430 #c0c0c8 #a01c30; Đạo cụ: trường kiếm dựng trước ngực.
- **Khi đổi mặt:** ngượng: quay mặt, cổ lông che má; giận: nanh lộ, tuyết xoáy.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat woman (pale skin, pointed ears), clearly adult, looks about 31 years old, handsome strong woman, short black hair with one shaved side, vivid red eyes, pointed ears, small scar on the chin, gothic black plate armor inlaid with silver roses, fur-trimmed cape dusted with snow, longsword held upright before the chest, honourable steady gaze, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_trader_f.png`: Mirabelle

- **Thương nhân**, tuổi 150 / trông 30. Người bán đồ cổ tinh ranh: biết chuyện xấu của mọi món nữ trang.
- **Giữ nguyên:** Mặt: tim, nốt ruồi môi; Tóc: hồng tro vấn kiểu cổ, mũ lệch; Mắt: đỏ hồng; Nét tộc: tai nhọn đeo ngọc hồng lựu; Trang phục: áo khoác sọc đen đỏ cổ cao, găng ren; Màu: #c8a0a8 #2a2030 #c9a24a; Đạo cụ: kính cầm tay, hộp nhạc.
- **Khi đổi mặt:** ngạc nhiên: kính rời khỏi mắt; giận: đóng hộp nhạc.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat woman (pale skin, pointed ears), clearly adult, looks about 30 years old, witty antique dealer, ash-pink vintage updo under a tilted mini hat with veil, rosy-red eyes, beauty mark by the lips, pointed ears with garnet earrings, black and red striped high-collar jacket, lace gloves, lorgnette glasses lifted to the eyes, tiny golden music box, gossiping sly smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_smith_f.png`: Seraphine Dạ

- **Thợ rèn**, tuổi 188 / trông 36. Thợ rèn băng huyết: rèn lúc nửa đêm, cầu kỳ như thợ kim hoàn.
- **Giữ nguyên:** Mặt: dài, mí nặng; Tóc: đen tím dài gợn, lưới ngọc; Mắt: tím đỏ; Nét tộc: tai nhọn, rune đỏ quanh tay; Trang phục: áo thợ nhung đêm cổ lông quạ, tạp dề da, găng dài; Màu: #3a2040 #a01c30 #d8d8e0; Đạo cụ: búa bạc, lưỡi kiếm đông băng.
- **Khi đổi mặt:** vui: hoa văn kiếm nở sáng; buồn: sương phủ lên mi.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat woman (pale skin, pointed ears), clearly adult, looks about 36 years old, mysterious mature artisan swordsmith, wavy purple-black hair held in a net of pearls, heavy-lidded violet-red eyes, pointed ears, midnight velvet high-necked work coat with raven-feather collar and a fine leather apron, long gloves, small silver hammer, a frost-steaming blade with glowing red rose engravings, enigmatic connoisseur smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_innkeeper_m.png`: Bastien

- **Chủ quán trọ**, tuổi 210 / trông 46. Chủ quán đêm lịch duyệt: nhớ thức uống của mọi khách.
- **Giữ nguyên:** Mặt: mềm, râu dê tỉa; Tóc: xám khói chải gọn; Mắt: hổ phách đỏ; Nét tộc: tai nhọn, nơ hình dơi; Trang phục: gi lê đen, đai tay áo, tạp dề dài; Màu: #6a4a3a #1c1620 #c4b0ba; Đạo cụ: bình pha lê rượu huyết hoa.
- **Khi đổi mặt:** buồn: lau mãi một chiếc ly; vui: nghiêng bình chào.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat man (pale skin, pointed ears), clearly adult, looks about 46 years old, suave middle-aged host, neatly combed smoky-grey hair, trimmed goatee, reddish-amber eyes, pointed ears, black waistcoat with sleeve garters and bat-shaped bow tie, long apron, pouring luminous red flower wine from a crystal decanter, candle glow, discreet welcoming smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `vampire_quest_m.png`: Lucien

- **Người nhờ việc**, tuổi 125 / trông 27. Sứ giả tòa bá tước: quá trang trọng, sợ ánh nắng.
- **Giữ nguyên:** Mặt: thanh, cằm rõ; Tóc: bạch kim cắt gọn, nơ sau gáy; Mắt: đỏ tươi; Nét tộc: tai nhọn, da tuyết; Trang phục: đồng phục đỏ đen cúc vàng, áo choàng ngắn; Màu: #f0ece4 #a01c30 #c9a24a; Đạo cụ: thư niêm sáp, ô đen.
- **Khi đổi mặt:** ngạc nhiên: ô bật mở; ngượng: thư che cằm.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult vampire aristocrat man (pale skin, pointed ears), clearly adult, looks about 27 years old, elegant herald, platinum hair tied with a ribbon, bright red eyes, pointed ears, crimson and black court uniform with gold buttons and short cape, black parasol over one shoulder, wax-sealed letter presented with a white glove, formal polite smile hiding nerves, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Quỷ (`demon`)

### `demon_any_f.png`: Velia (Succubus)

- **Ảnh chung**, tuổi 155 / trông 29. Nhà dệt giấc mơ: duyên dáng, biết lắng nghe.
- **Giữ nguyên:** Mặt: tim, má lúm, da hồng nhạt; Tóc: hồng phấn dài xoăn; Mắt: vàng nắng; Nét tộc: sừng cong nhỏ đeo xích, cánh dơi nhỏ, đuôi nhọn; Trang phục: áo choàng opera tím cổ cao, váy dài thêu sao; Màu: #f4d8e0 #5a3a9a #d8a040; Đạo cụ: chỉ mơ phát sáng.
- **Khi đổi mặt:** vui: đuôi vẽ vòng; ngượng: cánh khép quanh vai.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon woman (horns), clearly adult, looks about 29 years old, elegant succubus lady, rose-tinted skin, long pale-pink curls, golden eyes with a soft inner glow, small curved horns with fine chains, small bat wings, slender spade-tipped tail, long violet opera coat over a high-necked star-embroidered dress, weaving glowing threads of dreams between the fingers, charming warm smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_any_f2.png`: Lady Ashmere

- **Ảnh chung**, tuổi 210 / trông 37. Luật sư khế ước: sắc như dao, chưa thua vụ nào.
- **Giữ nguyên:** Mặt: dài, mày cao, da tím mận; Tóc: đen rượu búi chặt; Mắt: vàng kim sau kính mảnh; Nét tộc: sừng cao thẳng bịt bạc; Trang phục: com lê đỏ đen may đo, cổ cồn, cà vạt; Màu: #9a5a8a #241824 #c02848; Đạo cụ: bút lông lửa, khế ước.
- **Khi đổi mặt:** giận: chữ trên khế ước bốc cháy; ngạc nhiên: tháo kính.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon woman (horns), clearly adult, looks about 37 years old, formidable mature woman, plum-toned skin, tight wine-black chignon, sharp golden eyes behind thin glasses, tall straight horns tipped with silver, immaculate black and crimson tailored suit with cravat, burning quill and a long floating contract scroll, victorious thin smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_any_m.png`: Ravel (Incubus)

- **Ảnh chung**, tuổi 148 / trông 29. Diễn viên nhà hát: vai nào cũng diễn, ngoài đời hay ngượng.
- **Giữ nguyên:** Mặt: kịch tính, mắt kẻ; Tóc: tím dài một bên vai; Mắt: vàng hồng; Nét tộc: sừng xoắn, cánh nhỏ, đuôi; Trang phục: áo sân khấu đen vàng cài kín cổ, áo choàng lụa; Màu: #7a4a6a #1c1420 #e0b050; Đạo cụ: mặt nạ kịch hai mặt.
- **Khi đổi mặt:** ngượng: đưa mặt nạ lên che; buồn: quay mặt nạ khóc ra ngoài.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon man (horns), clearly adult, looks about 29 years old, dashing incubus actor, dusky rose skin, long purple hair over one shoulder, rose-gold eyes with stage liner, spiral horns, small bat wings, fully buttoned black and gold theatre costume with a standing collar and silk cape, comedy-tragedy mask half lifted from the face, magnetic showman smile, spotlight, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_any_m2.png`: Gorath

- **Ảnh chung**, tuổi 230 / trông 40. Phu khuân vác cầu lửa: to lớn, làm thơ ủy mị.
- **Giữ nguyên:** Mặt: vuông, da đỏ gạch; Tóc: đỏ than như bờm; Mắt: vàng cam; Nét tộc: sừng bò lớn đeo chuông, nanh dưới, râu; Trang phục: áo khoác vải thô, đai rộng, khăn thêu hoa; Màu: #c86a6a #5a2a20 #f0c060; Đạo cụ: sổ thơ bé xíu.
- **Khi đổi mặt:** buồn: mắt rưng, chuông im; vui: chuông reo.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon man (horns), clearly adult, looks about 40 years old, gigantic gentle man, brick-red skin, coal-red mane and beard, amber eyes, huge bull horns with a tiny bell, small lower tusks, sturdy canvas coat with a wide belt and a flower-embroidered scarf, tiny poetry notebook held delicately in a massive hand, sincere sheepish smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_abyssal_ruler.png`: Nữ hoàng Lilivane

- **Người đứng đầu**, tuổi 910 / trông 39. Nữ hoàng khế ước: quyến rũ, công minh, giữ lời tới từng chữ.
- **Giữ nguyên:** Mặt: cao sang, nốt ruồi dưới mắt; Tóc: trắng hồng rất dài, ngọn đỏ thẫm; Mắt: vàng kim có vòng ấn chú; Nét tộc: bốn sừng như vương miện, cánh lớn; Trang phục: đại lễ phục đen hồng sẫm cổ nạm ngọc cao, giáp ngực vàng, áo choàng lửa; Màu: #f4d8e0 #a0407a #d8a040; Đạo cụ: ấn khế ước xoay trên tay.
- **Khi đổi mặt:** giận: vòng ấn trong mắt quay nhanh; buồn: cánh hạ, nụ cười còn một nửa.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon woman (horns), clearly adult, looks about 39 years old, magnificent demon queen, mature face, very long white-pink hair fading to deep crimson, golden eyes with sigil rings, beauty mark, four elegant horns forming a crown, broad dark wings behind, regal fully covered black and magenta gown with a high jeweled collar, ornate golden breastplate and ember-edged cape, rotating contract seal of light above the palm, irresistible confident smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_guard_f.png`: Bellona

- **Lính gác**, tuổi 190 / trông 32. Vệ binh hố lửa: thẳng tính, tôn trọng đối thủ mạnh.
- **Giữ nguyên:** Mặt: khỏe, sẹo má, da đỏ; Tóc: cam san hô tết sát; Mắt: vàng rực; Nét tộc: sừng cong tới trước, nanh; Trang phục: giáp đen đường nứt đỏ, vai gai, áo choàng ngắn; Màu: #c86a6a #2a1c20 #ff8040; Đạo cụ: rìu lớn.
- **Khi đổi mặt:** giận: khe giáp trắng nóng; ngượng: gãi sừng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon woman (horns), clearly adult, looks about 32 years old, powerful warrior woman, red skin, tight coral-orange braids, blazing yellow eyes, forward-curving horns, scar on the cheek, full black infernal plate armor with ember-lit seams and spiked pauldrons, great axe resting on the shoulder, battle-ready confident grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_trader_m.png`: Mister Quill

- **Thương nhân**, tuổi 220 / trông 43. Kẻ mua bán khế ước nhỏ: đọc kỹ dòng cuối giùm khách.
- **Giữ nguyên:** Mặt: nhọn, da tím nhạt; Tóc: đen bóng rẽ giữa; Mắt: lục vàng; Nét tộc: sừng dê xuyên mũ, đuôi cầm đồ, ria cong; Trang phục: gi lê hoa văn, áo khoác may đo, mũ quả dưa; Màu: #6a5a8a #c02848 #d8a040; Đạo cụ: hóa đơn rất dài, đồng xu.
- **Khi đổi mặt:** ngạc nhiên: ria bung; buồn: hóa đơn cuộn lại.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon man (horns), clearly adult, looks about 43 years old, dapper middle-aged salesman, muted violet skin, glossy centre-parted black hair, curled moustache, yellow-green eyes, goat horns poking through a bowler hat, paisley waistcoat and tailored coat, tail tip holding a coin, unfolding a very long receipt, delightful suspicious smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_smith_f.png`: Sigrael

- **Thợ rèn**, tuổi 170 / trông 31. Thợ rèn ấn chú: mê việc, quên ăn.
- **Giữ nguyên:** Mặt: gọn, vệt mực trên má, da tím hoa cà; Tóc: xanh tím lởm chởm, kẹp bút; Mắt: cam lửa; Nét tộc: sừng khắc rune sáng, hình ấn trên tay; Trang phục: áo thợ cổ cao, tạp dề da, tay áo xắn; Màu: #5a3a9a #e08a5a #241824; Đạo cụ: kim khắc, búa nhỏ, vòng ấn.
- **Khi đổi mặt:** vui: vòng ấn nở hoa; ngạc nhiên: ấn chú lệch nét.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon woman (horns), clearly adult, looks about 31 years old, focused rune-smith, lilac skin with an ink smudge, choppy blue-violet hair held up with pens, fiery orange eyes, horns carved with glowing runes, high-necked dark work coat with leather apron, glowing sigils on the hands, small forging hammer, engraving stylus drawing a magic circle onto a red-hot axe head, absorbed half smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_innkeeper_m.png`: Cayen

- **Chủ quán trọ**, tuổi 205 / trông 40. Chủ quán lửa vực thẳm: cầu toàn, cay là tình yêu.
- **Giữ nguyên:** Mặt: mạnh, da đỏ thẫm; Tóc: đen ngọn đỏ buộc cao; Mắt: đỏ cam; Nét tộc: sừng xém, ria mảnh; Trang phục: áo đen hai hàng khuy, khăn đỏ, tạp dề; Màu: #9a3a3a #1c1420 #ffb040; Đạo cụ: chảo lửa tím, ớt bay.
- **Khi đổi mặt:** giận: lửa tím bùng quá đầu; vui: hôn đầu ngón tay.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon man (horns), clearly adult, looks about 40 years old, intense mature tavern master, deep red skin, high-tied black hair with flame-red ends, orange-red eyes, scorched horns, thin charcoal moustache, black double-breasted jacket with a scarlet neckerchief and long apron, pan bursting with purple fire, floating chili peppers, perfectionist daring smirk, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `demon_quest_m.png`: Fennimor

- **Người nhờ việc**, tuổi 138 / trông 28. Người giữ lời hứa: nhận việc hộ quỷ khác, sợ thất hứa.
- **Giữ nguyên:** Mặt: tươi, tàn nhang đỏ, da hồng; Tóc: đỏ san hô xoăn; Mắt: vàng ấm; Nét tộc: sừng nhỏ, đuôi buộc nơ; Trang phục: áo đưa tin đỏ đen treo đầy ruy băng khế ước; Màu: #e0b0a8 #c02848 #f4d8e0; Đạo cụ: dải ruy băng lời hứa.
- **Khi đổi mặt:** buồn: một ruy băng đứt; vui: ruy băng bay.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult demon man (horns), clearly adult, looks about 28 years old, friendly man, pinkish skin with red freckles, curly coral hair, warm yellow eyes, modest horns, bow tied on the tail, black and red courier coat covered with promise ribbons, holding out one ribbon and a little finger for a pinky promise, earnest bright smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Lamia (`lamia`)

### `lamia_any_f.png`: Nahira

- **Ảnh chung**, tuổi 48 / trông 28. Vũ công nghi lễ: uyển chuyển, hay trêu, sùng kính thật lòng.
- **Giữ nguyên:** Mặt: trái xoan, da vàng nâu; Tóc: đen dài óng, dây vàng; Mắt: vàng chanh, đồng tử dọc; Nét tộc: vảy đồng ở má và thái dương, đuôi rắn cuộn sau vai; Trang phục: áo lụa lễ dài tay, cổ vàng bản rộng kín ngực, khăn voan; Màu: #d8b07a #2f8a94 #d8a83a; Đạo cụ: chuông tay, dải lụa.
- **Khi đổi mặt:** vui: đầu đuôi lắc chuông; ngượng: kéo khăn che má.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia woman (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 28 years old, golden-tan skin, long glossy black hair with gold chains, lemon-yellow slit eyes with kohl, bronze scales on cheekbones and temples, long-sleeved opaque turquoise ceremonial silk robe with a broad golden collar covering the chest and a head veil, thick patterned serpent coils curving behind the shoulders, ribbon and finger bells, graceful playful smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_any_f2.png`: Ophira

- **Ảnh chung**, tuổi 58 / trông 35. Nhà ngoại giao điềm tĩnh: nói vòng vo, chưa từng nói dối.
- **Giữ nguyên:** Mặt: dài, môi sẫm, da ô liu; Tóc: xanh lục đậm tết nhiều bím, hạt đá lục; Mắt: hổ phách, đồng tử dọc; Nét tộc: vảy lục ở cổ, đuôi vân kim cương; Trang phục: áo choàng trắng cát cổ cao, mũ nghi lễ; Màu: #7a9a5a #f0e4c8 #2a6a4a; Đạo cụ: cuộn hiệp ước, rắn nhỏ quanh tay.
- **Khi đổi mặt:** giận: rắn nhỏ ngóc đầu; buồn: mi hạ, rắn cuộn lại.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia woman (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 35 years old, poised mature woman, olive-green tinted skin, dozens of fine dark-green braids with malachite beads, amber slit eyes, emerald scales on the neck, sand-white draped high-necked robe with a structured headdress, small tame snake around the wrist like a bracelet, sealed treaty scroll, diamond-patterned coils behind, measured diplomatic smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_any_m.png`: Kasim

- **Ảnh chung**, tuổi 46 / trông 29. Người giữ mạch nước: phóng khoáng, kể chuyện sao.
- **Giữ nguyên:** Mặt: rám nắng, râu lún phún; Tóc: nâu sẫm gợn, khăn quấn chàm; Mắt: vàng, đồng tử dọc; Nét tộc: vảy đồng dọc hàm, đuôi màu cát; Trang phục: áo khoác sa mạc nhiều lớp, giáp da ngực; Màu: #a8794a #2a5a7a #e8dcb0; Đạo cụ: bình nước phát sáng.
- **Khi đổi mặt:** vui: nước vẽ thành sao; ngạc nhiên: nước đứng giữa không.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia man (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 29 years old, handsome desert man, bronze skin, wavy dark-brown hair under a loose indigo headwrap, golden slit eyes, light stubble, copper scales along the jaw, layered sand-coloured coat with leather chest guard, sandy serpent coils behind, pouring glowing water from a clay flask into the air, easy storyteller grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_any_m2.png`: Azhir

- **Ảnh chung**, tuổi 62 / trông 39. Kiếm sư đền cổ: khắc kỷ, khó tha thứ cho mình.
- **Giữ nguyên:** Mặt: góc cạnh, sẹo mũi; Tóc: đen ánh lam đuôi dài, cạo hai bên; Mắt: lục nhạt, đồng tử dọc; Nét tộc: vảy ngọc lam khắc rune, cổ áo hình hổ mang; Trang phục: áo tư tế chiến lam vàng, giáp vai rắn; Màu: #5a8a8a #1c2420 #d8a83a; Đạo cụ: song đao cong.
- **Khi đổi mặt:** giận: vành cổ hổ mang mở; vui: hạ song đao, thở nhẹ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia man (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 39 years old, austere warrior priest, teal-tinted skin, long blue-black tail of hair with shaved sides, pale-green slit eyes, scar over the nose, turquoise scales with inked runes, cobra-hood shaped collar, blue and gold temple robe with serpent pauldrons, twin curved blades crossed before him, controlled piercing stare, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_serpent_ruler.png`: Nữ tư tế Sethira

- **Người đứng đầu**, tuổi 240 / trông 46. Đại tư tế: huyền bí, thương dân như con, không bao giờ vội.
- **Giữ nguyên:** Mặt: cao quý, đường kẻ vàng dưới mắt; Tóc: bạc ánh lục rất dài trong ống vàng; Mắt: vàng rực, đồng tử dọc; Nét tộc: vảy vàng trên trán, mũ hổ mang, đuôi lục khổng lồ; Trang phục: lễ phục trắng vàng ngọc lục cổ bản, áo choàng; Màu: #d4dcd4 #d8a83a #2f6a4a; Đạo cụ: quyền trượng hai rắn, chén ngọc.
- **Khi đổi mặt:** giận: mọi hoa văn rắn sáng mắt; buồn: một giọt nước mắt vàng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia woman (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 46 years old, exalted lamia high priestess, mature noble face with gold lines under the eyes, very long silver-green hair in golden tubes, radiant yellow slit eyes, golden scales on the forehead, towering cobra-hood headdress of gold and emerald, white and gold ceremonial robes with a broad jeweled collar and mantle, immense emerald coils rising behind like a throne, twin-serpent staff and a jade chalice, timeless serene authority, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_guard_m.png`: Rakhesh

- **Lính gác**, tuổi 54 / trông 35. Vệ binh đền: im như tượng, thật ra rất sợ chuột.
- **Giữ nguyên:** Mặt: rộng, hàm cứng; Tóc: đen ngắn dưới mũ rắn; Mắt: cam, đồng tử dọc; Nét tộc: vảy đồng dày ở cổ, đuôi to; Trang phục: giáp đồng vảy cá, khăn lục, mũ hổ mang; Màu: #a8702a #2a6a4a #d8a83a; Đạo cụ: giáo dài, khiên mặt rắn.
- **Khi đổi mặt:** ngạc nhiên: đứng yên, chỉ mắt mở to; vui: má giật nhẹ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia man (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 35 years old, statuesque temple guard, bronze skin, short black hair under a cobra-crested bronze helmet, orange slit eyes, thick copper scales on the neck, scale-mail with emerald sash, long spear and serpent-faced shield, massive coils behind, immovable solemn look, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_trader_m.png`: Jafrin

- **Thương nhân**, tuổi 64 / trông 44. Chủ đoàn lữ hành: hoa mỹ, trà trước rồi mới nói giá.
- **Giữ nguyên:** Mặt: đầy, da rám; Tóc: đen bạc trong khăn xếp cài lông; Mắt: vàng cam, đồng tử dọc; Nét tộc: vảy vàng cát, râu nhọn chải dầu, đầu đuôi cầm chén; Trang phục: áo gấm nghệ và lam nhiều lớp; Màu: #d8a83a #2a5a7a #a83a3a; Đạo cụ: ấm trà, túi gia vị.
- **Khi đổi mặt:** giận: úp chén xuống; vui: râu cong lên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia man (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 44 years old, opulent caravan master, tan skin with sandy-gold scales, oiled pointed beard, silver-streaked black hair under a feathered jeweled turban, amber slit eyes, layered saffron and teal brocade robes, serpent tail tip holding a tiny tea cup, ornate teapot and spice pouches, expansive hospitable smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_smith_f.png`: Zahra

- **Thợ rèn**, tuổi 60 / trông 36. Thợ rèn kiếm múa: mỗi lưỡi kiếm phải múa thử mới bán.
- **Giữ nguyên:** Mặt: sắc, mắt kẻ; Tóc: đỏ sẫm đuôi cao, vòng vàng; Mắt: vàng lục, đồng tử dọc; Nét tộc: vảy đỏ ở thái dương, đuôi đỏ đen; Trang phục: áo thợ lụa đỏ cổ kín, tạp dề da, giáp tay đồng; Màu: #a83a3a #1c2420 #d8a83a; Đạo cụ: kiếm cong vừa rèn, búa.
- **Khi đổi mặt:** vui: gật, hạ kiếm; giận: gõ sống kiếm vào lòng tay.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia woman (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 36 years old, commanding bladesmith, tan skin, dark-red high ponytail with gold rings, olive-gold slit eyes with kohl, crimson scales at the temples, high-collared red work robe under a tooled leather apron, bronze bracers, testing the balance of a freshly forged glowing scimitar, hammer at the belt, black-red coils behind, exacting sharp look, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_innkeeper_f.png`: Sanaa

- **Chủ quán trọ**, tuổi 52 / trông 33. Chủ quán ốc đảo: ấm áp, mắng yêu khách bỏ bữa.
- **Giữ nguyên:** Mặt: mềm, lúm đồng tiền, da nâu; Tóc: nâu mật tết một bên cài lan; Mắt: nâu vàng, đồng tử dọc; Nét tộc: vảy san hô ở má, đuôi khoang san hô; Trang phục: áo dài trắng viền lam kín cổ, khăn đầu, tạp dề thêu; Màu: #a8794a #f4ecd8 #e0705a; Đạo cụ: khay chà là, bình nước hoa cam.
- **Khi đổi mặt:** giận: chỉ ngón tay, phồng má nhẹ; buồn: ôm chiếc bình.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia woman (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 33 years old, warm oasis hostess, brown skin with coral-coloured scales on the cheeks, honey-brown side braid with white orchids, golden-brown slit eyes, dimples, modest cream robe with teal trim, headscarf and embroidered apron, tray of dates and a tall brass pitcher, coral-banded coils behind, affectionate scolding smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `lamia_quest_f.png`: Vessa

- **Người nhờ việc**, tuổi 50 / trông 31. Người nhờ việc của vườn độc: tò mò lạnh lùng, cần "tình nguyện viên".
- **Giữ nguyên:** Mặt: sắc, kính bảo hộ trên trán; Tóc: tím lục búi rối cài ống nghiệm; Mắt: lục axit, đồng tử dọc; Nét tộc: vảy tím ở cổ, đuôi sọc; Trang phục: áo dược sư cổ cao, găng dài, túi thư; Màu: #7a9a5a #6a3a7a #c0e040; Đạo cụ: danh sách nguyên liệu, lan độc.
- **Khi đổi mặt:** vui: ngửi hoa lan; ngạc nhiên: ống nghiệm trên tóc sủi bọt.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult lamia woman (serpent tail coiled behind the shoulders, fully dressed upper body), clearly adult, looks about 31 years old, cool-headed quest giver of the venom gardens, olive skin, messy violet-green bun pinned with glass tubes, acid-green slit eyes, violet scales on the neck, high-collared apothecary robe with long gloves, brass goggles on the forehead, striped coils behind, holding a long ingredient list and a violet orchid in a sealed vial, intrigued clinical smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Người Atlantis (`atlantean`)

### `atlantean_any_f.png`: Nerina (người cá)

- **Ảnh chung**, tuổi 55 / trông 27. Ca sĩ rạn san hô: tinh nghịch, tò mò chuyện trên bờ.
- **Giữ nguyên:** Mặt: thon, đốm sáng trên má; Tóc: san hô dài bồng bềnh, cài sao biển; Mắt: ngọc lam; Nét tộc: tai vây, đuôi cá ánh ngọc phía sau; Trang phục: áo lụa biển dài tay cổ ngọc trai kín, khăn vây; Màu: #f0a07a #2fa0a0 #f4e8d0; Đạo cụ: ốc xà cừ.
- **Khi đổi mặt:** vui: vây tai xòe, bong bóng; buồn: đốm sáng tắt.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean woman (fin-shaped ears, fully dressed), clearly adult, looks about 27 years old, mermaid singer, pale aqua skin with softly glowing cheek freckles, long floating coral-orange hair with a starfish pin, turquoise eyes, translucent fin ears, long-sleeved opaque sea-silk gown with a high pearl collar and fin-like shawl, iridescent fishtail curving behind the shoulder, singing conch, bubbles and caustic light, playful sparkling smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_any_f2.png`: Coralie

- **Ảnh chung**, tuổi 95 / trông 34. Kiến trúc sư san hô: chính xác, mơ thành phố lớn hơn.
- **Giữ nguyên:** Mặt: dài, mày thanh, da lam nhạt; Tóc: xanh dương đậm tết vòng, trâm san hô; Mắt: bạc biển; Nét tộc: vây nhỏ ở thái dương, vân sáng ở cổ; Trang phục: áo xếp nếp trắng lam cổ cao, giáp vai orichalcum; Màu: #3a5ac0 #f4e8d0 #d8506a; Đạo cụ: mô hình tháp vỏ ốc, compa.
- **Khi đổi mặt:** ngạc nhiên: mô hình tan thành bọt; giận: gập compa.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean woman (fin-shaped ears, fully dressed), clearly adult, looks about 34 years old, refined Atlantean architect, light blue skin, deep-blue braided crown with red coral hairpins, sea-silver eyes, small temple fins, faint glowing lines on the neck, pleated white and azure high-necked gown with orichalcum pauldron, golden compass and a miniature shell tower floating in water, thoughtful visionary smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_any_m.png`: Marinus

- **Ảnh chung**, tuổi 60 / trông 29. Kỵ sĩ cá ngựa: lạc quan, bơi trước nghĩ sau.
- **Giữ nguyên:** Mặt: đẹp khỏe, cười rộng; Tóc: ngọc lục bồng ngược; Mắt: vàng nắng; Nét tộc: tai vây, mang mảnh ở cổ; Trang phục: giáp vỏ trai trên áo cổ cao, khăn lam; Màu: #3fb0a0 #5a8ab0 #d8c070; Đạo cụ: đinh ba ngắn, cá ngựa.
- **Khi đổi mặt:** ngạc nhiên: bong bóng lớn từ miệng; buồn: tóc rủ xuống.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean man (fin-shaped ears, fully dressed), clearly adult, looks about 29 years old, athletic handsome man, sea-blue skin, floating teal swept hair, sunny golden eyes, fin ears, subtle gill lines on the neck, pearl-shell cuirass over a high-necked tunic and blue scarf, short trident over the shoulder, curious seahorse beside him, streaming bubbles, bright adventurous grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_any_m2.png`: Doryon (người cá)

- **Ảnh chung**, tuổi 105 / trông 41. Người giữ hải đăng chìm: u hoài, kiên nhẫn, làm thơ về tàu đắm.
- **Giữ nguyên:** Mặt: phong trần, da lam thép; Tóc: bạc biển dài gợn; Mắt: lam đậm; Nét tộc: một tai vây rách, râu, đuôi lam khỏe; Trang phục: áo len cổ cao, áo choàng lưới đeo phao thủy tinh; Màu: #dce8ec #2a78b0 #e8b060; Đạo cụ: đèn sứa.
- **Khi đổi mặt:** vui: sứa sáng vàng; giận: sứa chuyển đỏ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean man (fin-shaped ears, fully dressed), clearly adult, looks about 41 years old, weathered merman, steel-blue skin, long wavy sea-silver hair and beard, deep-blue eyes, one torn fin ear, high-neck knitted tunic under a woven net cloak with glass floats, strong blue tail behind, lantern holding a glowing jellyfish, gentle nostalgic half smile, dark water with warm light, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_atlantis_ruler.png`: Nữ hoàng Thalassa

- **Người đứng đầu**, tuổi 300 / trông 44. Nữ hoàng thủy triều: khoáng đạt, giận như bão, nhớ ngày thành chìm.
- **Giữ nguyên:** Mặt: uy nghi, da lam sáng; Tóc: xanh biển đến trắng bọt, bồng như sóng; Mắt: xanh lam vòng vàng; Nét tộc: vương miện san hô trắng và ngọc trai đen; Trang phục: giáp hoàng gia orichalcum, áo lụa biển cổ cao, áo choàng nước; Màu: #3f80c0 #f4e8d0 #d8a83a; Đạo cụ: đinh ba hoàng gia.
- **Khi đổi mặt:** giận: tóc dựng như sóng bão; buồn: ngọc trai trôi khỏi vương miện.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean woman (fin-shaped ears, fully dressed), clearly adult, looks about 44 years old, sovereign queen of Atlantis, mature face, luminous light-blue skin, enormous flowing hair from ocean blue to foam white moving like waves, blue eyes with golden rings, crown of white coral and black pearls, orichalcum royal armor over a high-collared layered sea-silk gown, cape of living water, grand golden trident, sunbeams through deep water, proud magnanimous gaze, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_guard_f.png`: Triteia

- **Lính gác**, tuổi 72 / trông 31. Vệ binh vực sâu: im lặng, dũng cảm, sưu tầm vỏ ốc.
- **Giữ nguyên:** Mặt: góc cạnh, da lam đậm; Tóc: trắng bọt cắt ngắn; Mắt: cyan phát sáng; Nét tộc: vân sáng trên mắt, vây đỉnh đầu; Trang phục: giáp san hô đen và orichalcum; Màu: #5a8ab0 #1f2a4a #7af0ff; Đạo cụ: đinh ba dài, khiên mai rùa.
- **Khi đổi mặt:** ngượng: vân sáng chuyển hồng; vui: khoe một vỏ ốc nhỏ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean woman (fin-shaped ears, fully dressed), clearly adult, looks about 31 years old, abyssal sentinel, deep-blue skin with bioluminescent stripes over the eyes, short foam-white hair, glowing cyan eyes, fin crest, sleek dark coral and orichalcum full armor, tall trident and turtle-shell shield, dim deep-sea light, vigilant fearless stare, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_trader_f.png`: Perlina

- **Thương nhân**, tuổi 78 / trông 36. Bà chủ ngọc trai chợ rạn: sang, thử ngọc bằng tai.
- **Giữ nguyên:** Mặt: đầy, môi san hô, da hồng ngọc; Tóc: hồng ngọc trai vấn hình vỏ sò; Mắt: tím biển; Nét tộc: tai vây đính ngọc, vảy bạc; Trang phục: áo choàng lụa biển, cổ ngọc trai nhiều tầng; Màu: #f0c0c8 #7a6ab0 #f4e8d0; Đạo cụ: sò mở có ngọc đen.
- **Khi đổi mặt:** giận: đóng sập vỏ sò; vui: đưa ngọc lên tai.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean woman (fin-shaped ears, fully dressed), clearly adult, looks about 36 years old, luxurious mature pearl merchant, rosy-pearl skin with silver scales, pearl-pink hair styled into a scallop-shaped updo, sea-violet eyes, jeweled fin ears, high multi-strand pearl collar over a lavish closed sea-silk coat, open clam with one black pearl on the palm, assured gracious smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_smith_m.png`: Orrin Sôi

- **Thợ rèn**, tuổi 110 / trông 43. Thợ rèn miệng phun nhiệt: trầm, chỉ nói bằng con số.
- **Giữ nguyên:** Mặt: rộng, da lục lam, sẹo hơi nước; Tóc: xanh đen buộc chặt; Mắt: cam như dung nham dưới nước; Nét tộc: tai vây xỏ khoen đồng, râu xoắn; Trang phục: tạp dề mai cua, áo thợ cổ cao, bao tay san hô; Màu: #1f4a5a #c9803a #7fb8c8; Đạo cụ: kìm, thỏi orichalcum sủi bọt.
- **Khi đổi mặt:** vui: bong bóng nhỏ từ mũi; giận: nước quanh thỏi sôi mạnh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean man (fin-shaped ears, fully dressed), clearly adult, looks about 43 years old, broad mature Atlantean smith, teal skin with pale steam scars, tightly tied blue-black hair, braided beard, lava-orange eyes, copper-ringed fin ears, apron made of polished crab shell plates over a high-necked work tunic, coral gauntlets, glowing orichalcum ingot in tongs wrapped in boiling bubbles, red vent light from below, laconic assured look, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_innkeeper_m.png`: Pelagor

- **Chủ quán trọ**, tuổi 118 / trông 45. Chủ quán, cựu đô đốc: hào sảng, gọi khách là thủy thủ.
- **Giữ nguyên:** Mặt: vuông, nếp cười; Tóc: đen lam buộc đuôi, mũ ốc anh vũ; Mắt: vàng hổ phách; Nét tộc: tai vây xỏ khoen, râu tết vỏ ốc; Trang phục: áo đô đốc cũ khoác vai, gi lê, tạp dề; Màu: #1f4a5a #c9a24a #dce8ec; Đạo cụ: khay cốc bong bóng.
- **Khi đổi mặt:** vui: bong bóng nổ lách tách; buồn: nhìn vào chiếc mũ cũ.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean man (fin-shaped ears, fully dressed), clearly adult, looks about 45 years old, charismatic retired admiral turned innkeeper, teal skin, blue-black tied hair, beard braided with shells, amber eyes with laugh lines, ringed fin ears, dark-teal naval coat with wave epaulettes draped over a buttoned waistcoat and apron, tricorn made from a nautilus shell, serving glowing drinks sealed in floating bubbles, booming seafaring grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `atlantean_quest_m.png`: Rill (người cá)

- **Người nhờ việc**, tuổi 48 / trông 28. Người đưa tin rong biển: láu lỉnh, giả tiếng cá heo.
- **Giữ nguyên:** Mặt: thon, sẹo môi; Tóc: xanh rêu ngắn sọc vàng; Mắt: cam; Nét tộc: vây khuỷu tay, răng hơi nhọn, đuôi sọc; Trang phục: áo da cá mập cổ cao, đai túi thư, khăn tảo; Màu: #2f8a8a #d8b040 #3a4a40; Đạo cụ: chai thư, bản đồ dòng chảy.
- **Khi đổi mặt:** ngạc nhiên: vây dựng; buồn: khăn tảo kéo che miệng.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult Atlantean man (fin-shaped ears, fully dressed), clearly adult, looks about 28 years old, agile merman courier, teal skin, short kelp-green hair with yellow streaks, orange eyes, slightly sharp teeth, elbow fins, sharkskin high-necked jacket with message pouches and seaweed scarf, striped tail behind, tossing a message bottle, glowing current map on glass, impish confident grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Thiên sứ (`celestial`)

### `celestial_any_f.png`: Ariel

- **Ảnh chung**, tuổi 620 / trông 28. Thư ký thiên giới: nghiêm túc, đang học cách cười.
- **Giữ nguyên:** Mặt: cân đối, da sáng; Tóc: vàng kim thẳng dài; Mắt: vàng nhạt phát sáng; Nét tộc: cánh lông trắng, hào quang mảnh; Trang phục: áo dài trắng vàng cổ đứng, đai lam; Màu: #f8ecd8 #e0c070 #8aa4d8; Đạo cụ: bút ánh sáng, bảng ghi.
- **Khi đổi mặt:** vui: hào quang sáng ấm; ngạc nhiên: một lông vũ rơi.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel woman (feathered wings and halo), clearly adult, looks about 28 years old, celestial scribe, fair luminous skin, long straight golden hair, softly glowing pale-gold eyes, slim halo, white feathered wings, white and gold high-collared long robe with a blue sash, pen of light writing on a floating tablet, composed face attempting a tiny awkward smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_any_f2.png`: Cassiel

- **Ảnh chung**, tuổi 780 / trông 36. Thánh ca trầm: đồng cảm, mang nỗi buồn của người khác.
- **Giữ nguyên:** Mặt: dịu, da nâu sâu; Tóc: trắng bạc xoăn ngắn; Mắt: vàng ấm; Nét tộc: bốn cánh xám bạc, hào quang vỡ một góc; Trang phục: áo lễ xanh đêm cổ cao, choàng bạc; Màu: #8a6a52 #eef2f8 #4a5a90; Đạo cụ: sách thánh ca.
- **Khi đổi mặt:** buồn: hào quang mờ; vui: nốt sáng bay lên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel woman (feathered wings and halo), clearly adult, looks about 36 years old, deep brown skin, short silver-white curls, warm glowing golden eyes, four silver-grey wings, halo with one broken segment, midnight-blue choir robe with silver mantle and high collar, open hymnal releasing notes of light, compassionate sorrowful smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_any_m.png`: Jophiel

- **Ảnh chung**, tuổi 560 / trông 28. Người thắp đèn sao: hồn nhiên với phàm trần, thích đồ ăn vặt.
- **Giữ nguyên:** Mặt: sáng, cằm rõ; Tóc: mật ong xoăn; Mắt: xanh trời phát sáng; Nét tộc: cánh trắng kem, hào quang hình sao; Trang phục: áo trắng lam nhiều lớp, khăn vàng, giáp nhẹ; Màu: #f4d890 #bcd3f2 #ffffff; Đạo cụ: đèn sao, bánh bao.
- **Khi đổi mặt:** ngạc nhiên: hào quang xoay; buồn: ôm đèn sao.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel man (feathered wings and halo), clearly adult, looks about 28 years old, cheerful man, sunny honey curls, glowing sky-blue eyes, cream wings, star-shaped halo, layered white and light-blue tunic with golden scarf and light armor, star lantern in one hand and a steamed bun in the other, delighted fascinated smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_any_m2.png`: Uriath

- **Ảnh chung**, tuổi 870 / trông 42. Thẩm phán đọc cân: công bằng tới cứng nhắc.
- **Giữ nguyên:** Mặt: nghiêm, má hóp, da đồng; Tóc: đen dài thẳng có sợi bạc; Mắt: trắng vàng; Nét tộc: cánh nâu vàng, trâm mắt thứ ba bằng vàng; Trang phục: áo thẩm phán trắng đen, giáp vai vàng; Màu: #b08a68 #22222a #e8d48a; Đạo cụ: cân ánh sáng.
- **Khi đổi mặt:** vui: đĩa cân nhích lên; giận: cân ngả hẳn một bên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel man (feathered wings and halo), clearly adult, looks about 42 years old, severe celestial judge, bronze skin, long straight black hair with silver strands, white-gold glowing eyes, ornamental golden third-eye diadem, golden-brown wings, black and white formal robes with gold pauldrons, balanced scales of light, impartial penetrating gaze, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `npc_np_divine_ruler.png`: Người Giữ Cân Aurel

- **Người đứng đầu**, tuổi 4200 / trông 48. Người cai quản Elysar: ôn hòa, mệt vì luôn đúng.
- **Giữ nguyên:** Mặt: cổ điển, bình thản; Tóc: bạch kim rất dài, vòng nguyệt quế; Mắt: vàng thuần phát sáng; Nét tộc: sáu cánh trắng vàng, hào quang nhiều vòng; Trang phục: giáp lễ trắng vàng, áo choàng sao; Màu: #fbf4dc #e8d48a #8aa4d8; Đạo cụ: đại cân, kiếm ánh sáng.
- **Khi đổi mặt:** giận: các vòng hào quang khóa lại; vui: mắt dịu, một vòng quay chậm.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel man (feathered wings and halo), clearly adult, looks about 48 years old, supreme celestial keeper, timeless mature male face, very long platinum hair with a golden laurel, pure gold radiant eyes, six white-gold wings, concentric rotating halos like an astrolabe, white and gold ceremonial armor under a star-lined mantle, great scales in one hand and a sword of light in the other, serene weary wisdom, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_guard_f.png`: Sariel

- **Lính gác**, tuổi 700 / trông 32. Nữ chiến binh ánh sáng: bất khuất, không biết nói đùa.
- **Giữ nguyên:** Mặt: sắc, mày thẳng; Tóc: vàng đồng tết quanh đầu; Mắt: trắng lam sáng; Nét tộc: cánh viền giáp vàng, hào quang như lưỡi kiếm; Trang phục: giáp tấm trắng vàng, áo choàng lam; Màu: #a8703a #ffffff #e0c070; Đạo cụ: kiếm ánh sáng, khiên mặt trời.
- **Khi đổi mặt:** giận: lưỡi hào quang dài ra; ngạc nhiên: cánh xòe.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel woman (feathered wings and halo), clearly adult, looks about 32 years old, valkyrie-like sentinel, bronze-gold crown braid, white-blue glowing eyes, blade-shaped halo, great wings with golden armored edges, complete white and gold plate armor with azure cape, sword of light and sun-disc shield, resolute heroic stare, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_trader_f.png`: Mizriel

- **Thương nhân**, tuổi 660 / trông 33. Người trao đổi ân huệ: cân từng món, không bao giờ mặc cả.
- **Giữ nguyên:** Mặt: tim, da nâu vàng; Tóc: đồng ánh hồng vấn vòng; Mắt: hổ phách sáng; Nét tộc: cánh kem viền hồng, hào quang xâu đồng xu; Trang phục: áo dài kem hồng đào cổ cao, khăn vai, đai hộp nhỏ; Màu: #d88a5a #f8e8d8 #e0c070; Đạo cụ: cân tay, lọ tiên quả.
- **Khi đổi mặt:** vui: xu trên hào quang ngân; ngạc nhiên: cân lệch vì chiếc lông.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel woman (feathered wings and halo), clearly adult, looks about 33 years old, poised celestial merchant, golden-brown skin, rose-copper hair coiled in elegant loops, luminous amber eyes, cream wings with peach edges, halo strung with small golden coins, high-collared cream and peach robe with a shoulder shawl, hand scale balancing one feather against a glowing vial of ambrosia, courteous exact smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_smith_m.png`: Hadriel

- **Thợ rèn**, tuổi 830 / trông 44. Thợ rèn hào quang: điềm đạm, sửa vũ khí cho cả hai phe thần.
- **Giữ nguyên:** Mặt: vuông, râu quai gọn, da nâu; Tóc: trắng ngắn, lọn cháy vàng; Mắt: trắng nóng; Nét tộc: cánh bạc xém đầu lông, hào quang như vòng nung; Trang phục: tạp dề kim loại trắng, áo thợ cổ cao, bao tay; Màu: #8a6a52 #eef2f8 #ffb040; Đạo cụ: búa sao, vòng hào quang đang rèn.
- **Khi đổi mặt:** vui: tia lửa thành sao; buồn: vòng sáng nguội dần.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel man (feathered wings and halo), clearly adult, looks about 44 years old, mighty mature celestial smith, brown skin, short white hair with gold-scorched ends, trimmed full beard, white-hot eyes, silver wings with singed feather tips, halo glowing like heated metal, apron of white metal plates over a high-necked work robe, star-headed hammer, forging a second ring of light held in tongs, golden sparks, patient sturdy smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_innkeeper_f.png`: Raphiela

- **Chủ quán trọ**, tuổi 720 / trông 38. Chủ nhà nghỉ hành hương: dịu, rót canh trước khi hỏi tên.
- **Giữ nguyên:** Mặt: mềm, mắt hiền, da sáng ấm; Tóc: nâu cam dài tết lỏng; Mắt: lục vàng phát sáng; Nét tộc: cánh trắng ngọn lục, hào quang lá vàng; Trang phục: áo trắng lục nhiều lớp kín cổ, tạp dề thêu; Màu: #e6cfae #7ab08a #ffffff; Đạo cụ: bát canh sáng, đèn dầu.
- **Khi đổi mặt:** buồn: lá trên hào quang rơi; vui: lá xanh lại.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel woman (feathered wings and halo), clearly adult, looks about 38 years old, benevolent mature celestial hostess, warm light skin, long loose auburn braid, green-gold glowing eyes, white wings tinted green at the tips, halo of golden leaves, white and sage layered modest robes with an embroidered apron, offering a steaming bowl of softly glowing broth, small oil lamp, tender comforting smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `celestial_quest_m.png`: Gabrien

- **Người nhờ việc**, tuổi 590 / trông 30. Sứ giả thần linh: trang trọng, hay lạc đường dưới trần.
- **Giữ nguyên:** Mặt: thanh, da nâu; Tóc: lam nhạt buộc thấp, cài lông vũ; Mắt: xanh lam sáng; Nét tộc: cánh lam nhạt, hào quang hình kèn; Trang phục: áo sứ giả trắng lam cổ cao, ống cuộn thư; Màu: #8aa4d8 #f8ecd8 #e0c070; Đạo cụ: kèn vàng, thư ánh sáng.
- **Khi đổi mặt:** ngạc nhiên: lật ngược bản đồ; vui: thư tự mở.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult celestial angel man (feathered wings and halo), clearly adult, looks about 30 years old, graceful divine messenger, brown skin, pale-blue low-tied hair with a feather, bright azure glowing eyes, light-blue tinted wings, horn-shaped halo, white and blue herald tabard with high collar and scroll case, golden trumpet under the arm and a letter of light, ceremonious smile, slightly lost, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Người (`human`)

Các nghề khác của loài người dùng 40 ảnh ở phần đầu.

### `npc_np_kingdom_ruler.png`: Nữ vương Elinor

- **Người đứng đầu**, tuổi 36 / trông 36. Nữ vương tái thiết: thực tế, dũng cảm, tay còn chai vì xây thành.
- **Giữ nguyên:** Mặt: cân đối, sẹo mảnh ở mày; Tóc: nâu vàng tết vương miện, vài sợi rơi; Mắt: xanh lam xám; Nét tộc: không có; vương miện rèn từ thép cũ; Trang phục: giáp ngực thép, áo khoác lam hoàng gia viền lông, khăn vàng; Màu: #c9a24a #2f4a7a #c8ccd0; Đạo cụ: kiếm vua, bản vẽ thành.
- **Khi đổi mặt:** giận: hàm siết, mắt thẳng; buồn: nhìn bản vẽ thành.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult human woman, clearly adult, looks about 36 years old, human warrior queen rebuilding her realm, golden-brown braided crown with loose strands, steady grey-blue eyes, thin scar through one eyebrow, simple crown forged from salvaged steel and gold, polished steel breastplate under a royal-blue fur-trimmed coat with gold sash, one hand on a sword pommel and rolled city plans under the arm, warm resolute smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Các vị thần

Ảnh dạng tượng thần hoặc ảo ảnh, dùng cho miếu thờ. Làm sau cùng.

### `god_solara.png`: Solara, Nữ thần Bình Minh

- **Vị thần**, tuổi trông 32. Ánh sáng, che chở: ấm áp, không bỏ rơi ai.
- **Giữ nguyên:** Mặt: rạng rỡ; Tóc: vàng rực như tia nắng; Mắt: hình mặt trời; Nét tộc: quầng nhật hoa sau đầu; Trang phục: áo giáp dài trắng vàng cổ cao, áo choàng bình minh; Màu: #f0c040 #ffffff #f08a50; Đạo cụ: ngọn đèn đầu tiên.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity woman (divine vision, semi-luminous figure), clearly adult, looks about 32 years old, goddess of dawn, mature face, hair of flowing sunlight, golden sun-shaped irises, great solar corona behind the head, white and gold armored gown with a high collar and sunrise-coloured mantle, sheltering the first lantern in both hands, compassionate radiant smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_thalor.png`: Thalor, Thần Thủy Triều

- **Vị thần**, tuổi trông 45. Biển, dòng chảy: rộng lượng, u buồn.
- **Giữ nguyên:** Mặt: sâu, chín chắn; Tóc: xanh thẳm hóa thành sóng; Mắt: xoáy nước; Nét tộc: râu bằng nước, vương miện vỏ ốc; Trang phục: giáp san hô vàng, áo choàng đại dương; Màu: #3f90d0 #dff4ff #1f3a6a; Đạo cụ: quả cầu nước chứa thành phố chìm.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity man (divine vision, semi-luminous figure), clearly adult, looks about 45 years old, god of tides, mature noble man, hair and beard turning into rolling waves, whirlpool irises, crown of ancient shells, coral and gold armor beneath a mantle of flowing ocean, a sunken miniature city glowing in a sphere of water above his palm, solemn protective gaze, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_sylvara.png`: Sylvara, Mẹ Rừng

- **Vị thần**, tuổi trông 40. Sự sống, mùa màng: hiền hòa, hoang dã.
- **Giữ nguyên:** Mặt: đầy đặn, vân gỗ; Tóc: xanh lá, hoa bốn mùa; Mắt: có vòng năm của cây; Nét tộc: sừng cành cây nở hoa; Trang phục: áo lá và vỏ cây kín vai, khăn rêu; Màu: #5fb050 #8a5a2b #f0c0d0; Đạo cụ: hạt mầm sáng, hươu linh.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity woman (divine vision, semi-luminous figure), clearly adult, looks about 40 years old, mother goddess of the forest, mature kind face with bark-like patterns on warm skin, vast green hair with blossoms of four seasons, eyes with tree-ring irises, antler branches in bloom, full high-necked gown of layered leaves and bark with a moss mantle, glowing seed in cupped hands, spirit deer at the shoulder, nurturing smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_durgrim.png`: Durgrim, Thần Lò Rèn

- **Vị thần**, tuổi trông 58. Đá, rèn đúc: kiên định, ít lời.
- **Giữ nguyên:** Mặt: như tạc từ bazan; Tóc: vương miện hình đe; Mắt: than hồng; Nét tộc: da đá nứt lửa, râu kim loại lỏng; Trang phục: tạp dề thép khắc rune khổng lồ; Màu: #c07a3a #3a3430 #ffb040; Đạo cụ: búa giữ núi.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity man (divine vision, semi-luminous figure), clearly adult, looks about 58 years old, god of the forge, massive bearded man of dark basalt skin with molten seams, beard of flowing liquid metal, ember eyes, anvil-shaped crown, colossal rune-engraved apron of steel plates, mountain-sized hammer with a starry head on the shoulder, sparks like stars, steadfast heavy gaze, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_nyxara.png`: Nyxara, Nữ thần Đêm

- **Vị thần**, tuổi trông 35. Đêm, bí mật: dịu, luôn biết hơn điều mình nói.
- **Giữ nguyên:** Mặt: thanh tú, nửa trong bóng, da tím sẫm; Tóc: bầu trời sao dài vô tận; Mắt: trăng khuyết; Nét tộc: trăng khuyết sau đầu, voan sao; Trang phục: áo đêm cổ cao, áo choàng thiên hà; Màu: #7a6ad0 #14122a #e8e8ff; Đạo cụ: chìa khóa bạc.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity woman (divine vision, semi-luminous figure), clearly adult, looks about 35 years old, goddess of night, mature refined face, dusky violet skin, endless hair made of a starry night sky, crescent-moon irises, crescent halo, veil of tiny stars, high-necked midnight gown and galaxy cloak, silver key hanging from the fingers, one finger before the lips, knowing tender smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_vaelor.png`: Vaelor, Thần Bão Tố

- **Vị thần**, tuổi trông 37. Bão, chiến trận: kiêu ngạo, thèm đối thủ xứng tầm.
- **Giữ nguyên:** Mặt: sắc; Tóc: trắng xanh tung theo gió; Mắt: trắng điện; Nét tộc: sẹo hình tia sét phát sáng; Trang phục: giáp bạc lam, áo choàng mây giông; Màu: #60b0e0 #c8d8e8 #2a3a5a; Đạo cụ: ngọn thương sét.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity man (divine vision, semi-luminous figure), clearly adult, looks about 37 years old, god of storms, fierce handsome man, wild white-blue hair whipped by wind, white electric eyes, glowing lightning-shaped scars, silver-blue battle armor with a thundercloud cape, spear of pure lightning, dramatic backlight, exhilarated challenging grin, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_morrigan.png`: Morrigan, Người Đưa Lối

- **Vị thần**, tuổi trông 44. Cái chết, lối qua: bình thản, nhân từ.
- **Giữ nguyên:** Mặt: dài, da trắng như trăng; Tóc: đen lông quạ dưới mũ trùm; Mắt: xám bạc; Nét tộc: quạ trắng trên vai; Trang phục: áo than nhiều lớp, choàng lông, voan tang; Màu: #9a9ab0 #1c1c26 #f0d8a0; Đạo cụ: ngọn nến, cánh cửa sáng phía xa.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity woman (divine vision, semi-luminous figure), clearly adult, looks about 44 years old, goddess who guides the dead, mature serene woman, moon-pale skin, long raven-feather black hair under a hood, silver-grey eyes, mourning veil pushed back, layered charcoal robe with feather mantle, a single candle that lights a distant doorway, white raven on the shoulder, infinitely patient gentle look, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

### `god_ssethis.png`: Ssethis, Mẹ Rắn

- **Vị thần**, tuổi trông 42. Độc, trí tuệ: kiên nhẫn, thử người bằng câu hỏi.
- **Giữ nguyên:** Mặt: cao quý, vảy lục vàng; Tóc: rắn lục vàng hiền thay tóc; Mắt: vàng, đồng tử dọc; Nét tộc: vòng ouroboros, vành hổ mang; Trang phục: lễ phục lục vàng kín cổ; Màu: #90a040 #d8c060 #2a3a2a; Đạo cụ: hai chén ngọc: thuốc và độc.

> premium anime gacha game character art, detailed 2D fantasy hero portrait, bust portrait from the chest up, adult deity woman (divine vision, semi-luminous figure), clearly adult, looks about 42 years old, serpent mother goddess, regal mature face with green-gold scales, hair of calm slender golden-green serpents, slit golden eyes, ouroboros halo, cobra-hood collar, fully draped high-necked emerald and gold ceremonial robes, two identical jade cups balanced in her hands, one glowing green and one gold, wise testing smile, striking distinctive silhouette, intricate layered costume design, fully clothed, detailed luminous eyes, detailed hair, polished painterly cel shading, dramatic rim light, light from upper left, simple light grey background, centered, square

## Danh sách kiểm tra

Cột đầu là tên file ảnh gốc. Các cột sau là biểu cảm: thêm đuôi vào trước `.png`, ví dụ `elf_any_f_happy.png`. ☐ là chưa có, – là không cần.

**Elf**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `elf_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_canopy_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `elf_guard_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_trader_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_smith_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_innkeeper_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `elf_quest_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Người lùn**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `dwarf_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_stoneforge_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `dwarf_guard_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_trader_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_smith_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_innkeeper_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dwarf_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Yêu tinh**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `goblin_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_ironroot_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `goblin_guard_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_trader_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_smith_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_innkeeper_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `goblin_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Slime**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `slime_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_marsh_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `slime_guard_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_trader_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_smith_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_innkeeper_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `slime_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Long nhân**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `dragonkin_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_dragonspine_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `dragonkin_guard_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_trader_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_smith_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_innkeeper_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `dragonkin_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Vong nhân**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `undead_any_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_any_f2.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_any_m.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_any_m2.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `npc_np_forsaken_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_guard_m.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_trader_m.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_smith_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_innkeeper_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `undead_quest_m.png` | ☐ | – | ☐ | ☐ | ☐ |

**Ma cà rồng**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `vampire_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_crimson_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `vampire_guard_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_trader_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_smith_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_innkeeper_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `vampire_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Quỷ**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `demon_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_abyssal_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `demon_guard_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_trader_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_smith_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_innkeeper_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `demon_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Lamia**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `lamia_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_serpent_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `lamia_guard_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_trader_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_smith_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_innkeeper_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `lamia_quest_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Người Atlantis**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `atlantean_any_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_any_f2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_any_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_any_m2.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `npc_np_atlantis_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `atlantean_guard_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_trader_f.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_smith_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_innkeeper_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |
| ☐ `atlantean_quest_m.png` | ☐ | ☐ | ☐ | ☐ | ☐ |

**Thiên sứ**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `celestial_any_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_any_f2.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_any_m.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_any_m2.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `npc_np_divine_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_guard_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_trader_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_smith_m.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_innkeeper_f.png` | ☐ | – | ☐ | ☐ | ☐ |
| ☐ `celestial_quest_m.png` | ☐ | – | ☐ | ☐ | ☐ |

**Người**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `npc_np_kingdom_ruler.png` | ☐ | – | ☐ | ☐ | ☐ |

**Các vị thần**

| File gốc | `_happy` | `_blush` | `_sad` | `_angry` | `_surprised` |
|---|---|---|---|---|---|
| ☐ `god_solara.png` | – | – | – | – | – |
| ☐ `god_thalor.png` | – | – | – | – | – |
| ☐ `god_sylvara.png` | – | – | – | – | – |
| ☐ `god_durgrim.png` | – | – | – | – | – |
| ☐ `god_nyxara.png` | – | – | – | – | – |
| ☐ `god_vaelor.png` | – | – | – | – | – |
| ☐ `god_morrigan.png` | – | – | – | – | – |
| ☐ `god_ssethis.png` | – | – | – | – | – |
