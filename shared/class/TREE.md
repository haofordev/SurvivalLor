# Cây lớp: bảng thiết kế

Nguồn cho `shared/class/<line>.ts`. Mỗi dòng: id · tên · tên gốc · ý chính. Mức cân bằng ở cuối.

## Quy ước

- Cấp 1 (cơ bản) có 4 kỹ năng, học miễn phí hết khi thức tỉnh. Cấp 2 (chuyên môn) có 5 kỹ năng (cái cuối là tuyệt kỹ) và **một cơ chế riêng** (`resource`). Cấp 3 có 1–2 kỹ năng đặc trưng, 1 nội tại, 2–3 `upgrades` cho kỹ năng cũ. Cấp 4 (chỉ dòng triệu hồi) như cấp 3 nhưng mạnh hơn, 1 trong đó là tuyệt kỹ.
- Hai lớp anh em phải chơi khác nhau, không chỉ khác tên.

## Chiến binh (`warrior.ts`)

Cơ bản `warrior` Chiến binh ⚔️: Trọng kích, Lốc xoáy, Xông tới (dash có sát thương), Hét chiến (rage ngắn + khiêu khích nhẹ).

| Chuyên môn (15) | Cơ chế | Cao cấp (30) |
|---|---|---|
| `swordsman` Kiếm sĩ (Swordsman) | **Kiếm ý**: đòn trúng và chí mạng tích, chiêu kết tiêu hết để nhân sát thương | `blade_master` Kiếm tôn (Blade Master): nhiều nhát nhanh, xuyên giáp · `sword_saint` Kiếm thánh (Sword Saint): đỡ rồi phản, một nhát quyết định |
| `berserker` Cuồng chiến binh (Berserker) | **Cuồng nộ**: mất máu và giết quái thì tăng, mỗi điểm thêm sát thương, thêm sát thương nhận | `blood_berserker` Huyết cuồng (Blood Berserker): trả máu, hút máu · `war_destroyer` Kẻ hủy diệt (War Destroyer): vùng rộng, chấn động, choáng |
| `guardian` Hộ vệ (Guardian) | **Thế thủ**: đỡ và chịu đòn tích, tiêu để tạo khiên hoặc húc | `iron_sentinel` Thiết vệ (Iron Sentinel): phản đòn, gai · `fortress_knight` Hiệp sĩ pháo đài (Fortress Knight): che chắn đồng đội, đứng yên |
| `spearman` Thương binh (Spearman) | **Đà**: di chuyển thì tích, đòn kế tiêu đà xuyên thẳng | `dragoon` Long kỵ (Dragoon): nhảy và giáng xuống · `dragon_lancer` Long thương (Dragon Lancer): giữ khoảng cách, thương lửa |
| `dual_blader` Song kiếm (Dual Blader) | **Liên kích**: mỗi đòn +tốc đánh, trúng đòn thì mất | `blade_dancer` Vũ kiếm (Blade Dancer): lướt, né, xoay · `phantom_blade` Ảnh kiếm (Phantom Blade): ẩn thân, chảy máu, đánh lưng |
| `paladin` Thánh kỵ (Paladin) | **Thánh khí**: đánh trúng tích, tiêu để hồi máu, thánh quang; mạnh với xác sống | `holy_knight` Kỵ sĩ thánh (Holy Knight): hào quang, hồi cho đội · `divine_crusader` Thập tự quân (Divine Crusader): thánh hỏa tấn công |

## Xạ thủ (`archer.ts`)

Cơ bản `archer` Xạ thủ 🏹: Tên xuyên, Lộn tránh, Mưa tên, Bắn nạp lực (empower / mult cao, hồi ngắn).

| Chuyên môn | Cơ chế | Cao cấp |
|---|---|---|
| `ranger` Du hiệp (Ranger) | **Nhịp rừng**: vừa đi vừa bắn thì tích, thêm tốc chạy, né | `forest_warden` Kiểm lâm (Forest Warden): bẫy, rễ trói · `wild_hunter` Thợ săn hoang (Wild Hunter): loạt tên khi chạy, gây độc |
| `marksman` Thiện xạ (Marksman) | **Ngắm**: đứng yên tích, phát sau mạnh và xa hơn | `sharpshooter` Xạ thủ tinh nhuệ (Sharpshooter): xuyên, tầm rất xa · `deadeye` Mắt tử thần (Deadeye): điểm yếu, kết liễu máu thấp |
| `elemental_archer` Cung nguyên tố (Elemental Archer) | **Nguyên tố**: dùng kỹ năng tích, đầy thì nổ nguyên tố quanh mình | `flame_archer` Hỏa cung (Flame Archer): bỏng, vùng lửa · `frost_archer` Băng cung (Frost Archer): chậm, đóng băng, vỡ băng |
| `beast_hunter` Thợ săn thú (Beast Hunter) | **Bản năng**: bạn thú (minion) đánh trúng tích, tiêu để cùng tấn công | `archer_falconer` Ưng sĩ (Falconer): chim ưng đánh dấu, tấn công xa · `beast_stalker` Kẻ rình thú (Beast Stalker): sói, bẫy, thêm lên thú |
| `crossbowman` Nỏ thủ (Crossbowman) | **Băng đạn**: băng nạp đầy sẵn, chiêu tiêu đạn, tự nạp dần | `siege_hunter` Thợ công thành (Siege Hunter): tên nổ, choáng, boss · `rapid_shooter` Liên xạ (Rapid Shooter): nhiều phát, nạp nhanh |
| `shadow_archer` Ám tiễn (Shadow Archer) | **Bóng tối**: ẩn thân và đánh lưng tích, mạnh ban đêm | `phantom_hunter` Thợ săn ma (Phantom Hunter): ẩn thân dài, tên nguyền · `night_ranger` Dạ hành (Night Ranger): ban đêm, né, chí mạng |

## Pháp sư (`mage.ts`)

Cơ bản `mage` Pháp sư 🔮: Tia ma pháp, Bùng nổ ma lực (quanh mình), Dịch chuyển (dash), Lá chắn ma pháp (shield).

| Chuyên môn | Cơ chế | Cao cấp |
|---|---|---|
| `fire_mage` Hỏa pháp sư (Fire Mage) | **Nhiệt**: quái đang bỏng tích, thêm phép; đầy thì bùng cháy | `pyromancer` Hỏa thuật sư (Pyromancer): lan bỏng, kích nổ bỏng · `inferno_sage` Hiền giả địa ngục (Inferno Sage): biển lửa vùng lớn, thiên thạch |
| `ice_mage` Băng pháp sư (Ice Mage) | **Hàn khí**: làm chậm tích, tiêu để đóng băng | `frost_wizard` Phù thủy băng (Frost Wizard): đóng băng rồi đập vỡ (versus freeze) · `mage_glacial` Băng vương (Glacial Sovereign): bão tuyết vùng, giáp băng |
| `lightning_mage` Lôi pháp sư (Lightning Mage) | **Tích điện**: mỗi chiêu tích, đầy thì phóng sét | `storm_mage` Phong lôi sư (Storm Mage): sét lan nhiều quái, bão theo người · `thunder_lord` Lôi thần (Thunder Lord): một tia cực mạnh, choáng |
| `earth_mage` Thổ pháp sư (Earth Mage) | **Thạch giáp**: tích theo thời gian và khi trúng đòn, mỗi điểm thêm thủ, tiêu để ném đá | `geomancer` Địa sư (Geomancer): tường gai, hố lún, kéo quái · `earth_sage` Thổ hiền (Earth Sage): khiên đá, chịu đòn, địa chấn |
| `arcane_mage` Bí pháp sư (Arcane Mage) | **Ma lực**: thanh mana tự hồi, chiêu tiêu mana mạnh hơn, còn nhiều thì mạnh hơn | `archmage` Đại pháp sư (Archmage): dồn hết mana một phát · `spell_master` Bậc thầy phép (Spell Master): hồi chiêu nhanh, dùng dồn dập |
| `shadow_mage` Ám pháp sư (Shadow Mage) | **Hắc ám**: nguyền rủa tích, tiêu để hút máu | `dark_sorcerer` Hắc thuật sư (Dark Sorcerer): lan nguyền, suy yếu · `void_mage` Hư không sư (Void Mage): hố đen kéo quái, xuyên giáp |
| `nature_mage` Mộc pháp sư (Nature Mage) | **Sinh khí**: hồi máu và trói tích, thêm hồi máu | `druid` Druid (Druid): rễ, gai độc, vòng hồi · `wild_sage` Hiền giả hoang dã (Wild Sage): cây chiến đấu (minion thực vật), rừng mọc |

## Thầy thuốc (`healer.ts`)

Cơ bản `healer` Thầy thuốc ⚕️: Chữa thương (allies), Thanh tẩy, Tia thánh (sát thương), Khiên cầu nguyện (shield). Đánh một mình phải ổn: mỗi chuyên môn có ít nhất 2 chiêu sát thương.

| Chuyên môn | Cơ chế | Cao cấp |
|---|---|---|
| `cleric` Giáo sĩ (Cleric) | **Đức tin**: hồi máu và trúng quái đều tích, tiêu cho phép lớn | `high_priest` Đại giáo sĩ (High Priest): hồi vùng mạnh · `divine_cleric` Thần quan (Divine Cleric): phán quyết sát thương, xác sống |
| `priest` Tư tế (Priest) | **Ân điển**: hồi đều khi không trúng đòn, mỗi điểm thêm khiên và hồi | `archbishop` Giám mục (Archbishop): khiên và hào quang đội · `saint` Thánh nhân (Saint): cứu nguy khi thấp máu, thánh quang |
| `nature_healer` Thầy thuốc rừng (Nature Healer) | **Mầm sống**: hồi theo thời gian tích, đầy thì nở hoa hồi quanh | `druid_healer` Druid chữa lành (Druid Healer): regen chồng, vòng hoa · `grove_keeper` Người giữ rừng (Grove Keeper): cây hồi máu (minion support), rễ |
| `battle_cleric` Chiến giáo sĩ (Battle Cleric) | **Chiến ý**: đánh gần tích, tiêu để vừa đánh vừa hồi | `war_priest` Tư tế chiến tranh (War Priest): búa, cuồng nộ đội · `holy_guardian` Hộ thần (Holy Guardian): đỡ đòn, phản sáng |
| `spirit_healer` Linh y (Spirit Healer) | **Linh hồn**: quái chết và hồi máu tích, linh hồn hỗ trợ | `soul_mender` Người vá hồn (Soul Mender): hút quái, chuyển thành máu cho đội · `spirit_priest` Tư tế linh hồn (Spirit Priest): linh hồn bay theo hồi máu (minion) |
| `alchemist` Giả kim sư (Alchemist) | **Hóa chất**: ném bình tích, đủ thì pha bình mạnh | `potion_master` Bậc thầy bình thuốc (Potion Master): bom độc, axit, nhiều vùng · `life_alchemist` Giả kim sinh mệnh (Life Alchemist): tiên dược hồi, tăng lực |

## Triệu hồi sư (`summoner.ts`)

Cơ bản `summoner` Triệu hồi sư 👻: Gọi linh thú (Summon Familiar, một con ở lại tới khi chết), Khế ước hồn (Soul Bond: passive hoặc empower, chia chỉ số), Thu hồi (Recall), Ra lệnh (Summon Command: tấn công / phòng thủ).

| Chuyên môn | Cơ chế | Cao cấp (30) → Bậc thầy (50) |
|---|---|---|
| `elemental_summoner` Triệu hồi nguyên tố | **Cộng hưởng**: tinh linh đánh trúng tích, đầy thì nổ nguyên tố; tinh linh mạnh nhưng có hạn giờ | `flame_summoner` Triệu hồi lửa → `inferno_caller` Kẻ gọi hỏa ngục · `frost_summoner` Triệu hồi băng → `glacial_sovereign` Băng đế · `storm_summoner` Triệu hồi bão → `tempest_master` Chúa bão · `earth_summoner` Triệu hồi đất → `earth_titan` Thổ thần |
| `beast_summoner` Triệu hồi thú | **Gắn bó**: một thú chính ở lâu, càng chiến đấu càng mạnh, mất khi nó chết | `beastmaster` Chủ thú → `apex_beastmaster` Chúa tể muôn thú · `wild_caller` Tiếng gọi hoang dã (bầy nhỏ) → `primal_guardian` Hộ thần nguyên thủy · `summoner_falconer` Nuôi ưng (bay) → `sky_sovereign` Chúa trời xanh · `dragon_tamer` Thuần long → `dragon_lord` Long vương |
| `skeleton_summoner` Triệu hồi xương | **Hài cốt**: quái chết để lại xương, tiêu để dựng đội xương đông | `death_summoner` Triệu hồi tử thần (hi sinh xương) → `death_sovereign` Tử đế · `bone_commander` Cốt tướng (đội hình, cung xương) → `bone_emperor` Cốt đế · `necromancer` Tử linh sư (hút máu, nguyền) → `lich` Vu yêu · `undead_keeper` Người giữ xác (ít mà trâu) → `undead_overlord` Chúa tể xác sống |
| `spirit_summoner` Triệu hồi linh hồn | **Linh lực**: linh hồn hỗ trợ, hào quang; tích theo thời gian linh hồn còn sống | `spirit_guardian` Linh hồn hộ mệnh → `spirit_sovereign` Linh vương · `soul_keeper` Người giữ hồn → `soul_master` Hồn sư · `astral_caller` Gọi tinh tú → `astral_monarch` Tinh đế |
| `golem_summoner` Triệu hồi golem | **Lõi năng lượng**: golem chịu đòn tích, tiêu để sửa hoặc cường hóa; một golem lớn chắn trước | `stone_golem_master` Chủ golem đá → `earth_titan` Thổ thần (chung với đất) · `iron_construct` Cơ giáp sắt → `iron_colossus` Khổng lồ sắt · `crystal_summoner` Triệu hồi pha lê → `crystal_sovereign` Pha lê đế |
| `demon_summoner` Triệu hồi quỷ | **Huyết khế**: quỷ rút máu chủ (upkeep), giết quái trả lại máu; mạnh nhất, rủi ro nhất | `infernal_caller` Gọi quỷ lửa → `infernal_master` Chủ hỏa ngục · `abyssal_summoner` Triệu hồi vực thẳm → `abyssal_lord` Chúa vực thẳm · `demon_binder` Trói quỷ → `demon_sovereign` Quỷ vương |

Từ mỗi lớp cao cấp được chọn bậc thầy của **bất kỳ** lớp cao cấp nào cùng chuyên môn (`from` ghi cả nhóm), để cấp 50 cũng có nhiều lựa chọn.

## Nhánh hiếm (`rare.ts`)

| id | Từ | Cấp | Điều kiện |
|---|---|---|---|
| `assassin` Sát thủ | warrior, archer | 2 | hạ 60 quái ban đêm (trial nightKill), 5 tinh chất bóng tối |
| `gatherer` Thợ khai thác | warrior, archer | 2 | đốn 200 cây, đập 200 mạch quặng (feat trees, ores) |
| `engineer` Kỹ sư | mage, archer | 2 | sửa 100 lần (feat repairs), linh kiện |
| `night_warden` Kẻ gác đêm (ẩn) | mọi lớp cấp 2 | 3 | feat fogBloodMoon 1, 3 tinh chất bóng tối |
| `wanderer` Người lữ hành vĩnh cửu (ẩn) | mọi lớp cấp 3 | 4 | feat walked 50.000, 10 di vật |

Kỹ năng của các lớp này lấy từ `shared/skills.ts` cũ (giữ id, tên, ý tưởng, chỉnh theo chuẩn mới).

## Chuẩn cân bằng

`mult` ở hàng 1, vũ khí đánh thường = 1 mỗi 0,55–1,1 giây.

| Loại | mult tổng | Hồi chiêu | Thể lực |
|---|---|---|---|
| Đánh một con, cơ bản / chuyên môn / cao cấp | 2 / 2,4 / 3 | 7–9 | 3 |
| Vùng (mỗi con), cơ bản / chuyên môn / cao cấp | 1,2 / 1,5 / 1,9 | 10–13 | 4–5 |
| Có khống chế cứng | giảm 30% | 14–18 | 4 |
| Tuyệt kỹ chuyên môn / bậc thầy | 3,2 / 4,5 vùng, 6 / 8 một con | 60 / 70 | 7–9 |
| Vùng kéo dài (mỗi nhịp 0,5–1 s) | tổng cả thời gian = 1,4 × mức vùng | | |
| Hồi máu tự thân / đồng đội | 12–18% máu tối đa | 14–20 | 4 |
| Khiên | 12–20% máu tối đa, 6–8 giây | 18–24 | 3 |
| dot: power | 0,15–0,5 đòn mỗi giây, 4–6 giây | | |
| Tiêu cơ chế | `perPoint` sao cho đầy thanh thì ×1,6–1,9 | | |

- Nội tại: cơ bản tương đương +12% sát thương (hoặc đổi sang thủ, hồi máu), chuyên môn +8%, cao cấp +8%, bậc thầy +8%. Có điểm mạnh thì có điểm yếu (ví dụ guard âm).
- `resource.per` khi đầy thanh: tương đương +12–18%.
- Minion: tổng một đội đầy đủ của lớp cơ bản ≈ 60% sát thương của chủ đánh thường, chuyên môn ≈ 90%, bậc thầy ≈ 120%; đội đông thì mỗi con yếu. Máu 0,25 (con yếu) tới 1,5 (golem) máu chủ.
- Cấp học: kỹ năng chuyên môn 15 / 17 / 20 / 24 / 28 (tuyệt kỹ), cao cấp 30 / 38, bậc thầy 50 / 58. Bậc (tier) chuyên môn E, D, D, C, B; cao cấp B, A; bậc thầy S, SS. Cơ bản F, E, E, D.

## Quy tắc cho phần xử lý (server)

1. `resourceMods.max / per / gain` CỘNG vào giá trị kế thừa.
2. Khống chế do cùng một lần dùng chiêu (các nhịp của `zone`, các phát của `hits`) lặp lại chỉ làm mới, không tính thêm vào giảm dần khống chế.
3. Đòn bị khiên hấp thụ hết không tính là "trúng đòn" (`lostWhenHit`, `gain.hurt`).
4. Chiêu `around` có `mult` và `heal` + `allies`: vừa đánh quái vừa hồi mình và người trong vùng; `perPoint` nhân cả hai.
5. `shield`, `selfStatus` ở `around` / `dash` cho người dùng; ở `aura` cho mọi người trong vùng; `empower`, `leech` chỉ cho người dùng.
6. `direction` có `hits`: lặp cả đường đánh; `chain` tính cho từng phát.
7. Chiêu có `spend` trừ điểm trước, rồi vẫn được điểm của sự kiện `skill`.
8. `minion: 'sacrifice'` có `mult` là nổ, có `heal` là hồi máu.
9. `upgrades.status` trùng loại với trạng thái sẵn có thì thay (lấy giá trị cao hơn), khác loại thì thêm.
10. `dmgType: 'weapon'` lấy loại sát thương của vũ khí đang cầm. `MinionSpec.scale: 'weapon'` tính theo đòn đánh thường của chủ.
11. Nhiều mũi tên của một lần bắn hình quạt trúng được cùng một quái ở gần.
12. Lớp hiếm cấp 2 đi tiếp: Sát thủ → Vũ kiếm, Ảnh kiếm, Dạ hành; Thợ khai thác → Kẻ hủy diệt, Thiết vệ; Kỹ sư → Thợ công thành, Liên xạ. Nâng cấp cho kỹ năng không có thì không tác dụng.
13. Dòng để chọn danh hiệu (ascension) là dòng của lớp cơ bản ban đầu, không phải `line` của lớp hiếm.
14. `minion` đi cùng hiệu ứng khác trong một chiêu: khiên cho chủ; `heal` cho quân khi `recall`, cho chủ khi `sacrifice`; `selfStatus` của `empower` cho quân.
15. Chỗ của quân có thể lẻ (0,5 / 1,5). Quân hết giờ tính là chết (nổ `death`, sự kiện `minionDeath`). `bomber` chạy tới quái rồi nổ.
16. Chiêu gọi quân: mỗi cấp kỹ năng sau cấp 1, quân gọi ra thêm 18% máu và sát thương (như mọi `mult`).
17. `ascension.ultimate` áp dụng cho tuyệt kỹ đầu tiên trên thanh.
