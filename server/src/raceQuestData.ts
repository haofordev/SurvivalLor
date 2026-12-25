/**
 * Texts and objectives of the civilization quests (raceQuests.ts turns them into QuestDefs bound to real places). Data only.
 *
 * Objectives (Goal.k): outlaw = kill the outlaw group `mob` (default: the one that broke from this people); fauna = kill one kind of the
 * zone; material = bring the zone's material; bring = bring `item`; goods = bring the first specialty of faction `of`; hidden = go to a
 * hidden place; lair = clear a lair; note = read a note; repair = carry `item` to a place and mend it there; boss = the zone boss;
 * deliver = take a sealed thing to an NPC of faction `of` (missing = another settlement of the same people).
 * `z` = index in FactionDef.zones (0 = the capital's zone) or a zone id. `or` = used when the first goal has no place in this world.
 *
 * Placeholders: {place} {dir} target place and how to get there, {n} count, {what} "8 🍃 Lá trăng", {mob} monster or gang, {boss} zone boss,
 * {to} {toloc} the receiver and their settlement.
 */
import type { FactionId, ItemId, NpcRole, OutlawId, ZoneId } from '../../shared/index';

export type GoalKind = 'outlaw' | 'fauna' | 'material' | 'bring' | 'goods' | 'hidden' | 'lair' | 'note' | 'repair' | 'boss' | 'deliver';
export interface Goal {
  k: GoalKind;
  t: string;
  x: string;
  z?: number | ZoneId;
  mob?: OutlawId;
  item?: ItemId;
  n?: number;
  of?: FactionId;
  or?: Goal;
}
export interface FolkQuest extends Goal {
  key: string;
  tier: 1 | 2 | 3;
  /** Who asks, best first; anybody of the settlement when none of them lives there. */
  by: NpcRole[];
}
export interface EnvoyQuest { t: string; x: string; item: ItemId; n: number }
export interface AllyQuest { a: FactionId; b: FactionId; goal: Goal }
export interface ConflictQuest { a: FactionId; b: FactionId; goal: Goal; /** What each side says. */ ax: string; bx: string }

const q = (key: string, tier: 1 | 2 | 3, by: NpcRole[], k: GoalKind, t: string, x: string, more: Partial<Goal> = {}): FolkQuest => ({ key, tier, by, k, t, x, ...more });
const g = (k: GoalKind, t: string, x: string, more: Partial<Goal> = {}): Goal => ({ k, t, x, ...more });

// ---------------------------------------------------------------- Regional quests

export const FOLK_QUESTS: Record<FactionId, FolkQuest[]> = {
  kingdom: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Xe hàng không về', 'Ba xe lúa mì mất trên đường, để lại toàn mũ vải đỏ. Hạ {n} tên {mob} trước khi chúng quen tay.', { mob: 'redcap', n: 8 }),
    q('beasts', 1, ['farmer', 'hunter'], 'fauna', 'Ruộng nát', 'Đêm nào {mob} cũng vào ruộng. Nông dân cầm cuốc chứ đâu cầm kiếm. Hạ {n} con giúp chúng tôi.', { n: 10 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Chỗ trống trên bản đồ', 'Bản đồ hoàng gia bỏ trắng một chỗ: {place}, {dir}. Tới đó xem, rồi về tả lại để tôi vẽ nốt.'),
    q('repair', 1, ['engineer', 'carpenter'], 'repair', 'Mái nhà trước mùa mưa', 'Cơn bão hôm nọ lột mất mấy mái nhà ở {place}, {dir}. Mang {what} tới đó dựng lại, đừng để người ta ngủ dưới mưa.', { item: 'wood', n: 40 }),
    q('letter', 1, ['quest', 'elder'], 'deliver', 'Thư nhà', 'Con trai bà hàng xóm đi lính, ba tháng chưa có tin. Đưa lá thư này tới {to} ở {toloc}, họ sẽ chuyển tận tay cậu ấy.'),
    q('note', 2, ['elder', 'innkeeper'], 'note', 'Người viết sử', 'Tôi chép lại những gì xảy ra trước Bình Minh. Có một ghi chép ở {place}, {dir}. Đọc rồi kể lại cho tôi từng chữ.'),
    q('goods', 2, ['innkeeper', 'cook'], 'goods', 'Tiệc mừng thợ xây', 'Tường thành sắp xong, thợ xây chỉ xin một thứ: {what}. Mua của người lùn cũng được, tự làm càng quý.', { of: 'stoneforge', n: 2 }),
    q('lair', 2, ['guard', 'quest'], 'lair', 'Tiếng động dưới đất', '{place} ({dir}) ngày càng ồn. Đội tuần của tôi vào hai lần, về thiếu người cả hai. Dọn sạch nó giúp vương quốc.'),
    q('forge', 3, ['smith', 'engineer'], 'bring', 'Cổng thành mới', 'Nữ vương muốn cổng thành bọc thép thay cho ván gỗ. Tôi nhận lời rồi mới đếm lại kho. Cần {what}.', { item: 'steel_ingot', n: 12 }),
  ],
  canopy: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Gai Máu', 'Từng là anh em của chúng tôi, giờ họ đốt cầu treo để đòi "rừng không có người ngoài". Hạ {n} kẻ thuộc {mob}. Tôi không vui khi nhờ việc này.', { n: 8 }),
    q('leaf', 1, ['alchemist', 'medic', 'cook'], 'material', 'Lá hái dưới trăng', 'Lá trăng chỉ thơm khi người hái biết cảm ơn dây leo. Mang cho tôi {what}, và nhớ cảm ơn nhé.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Cành cây im tiếng', 'Chim thôi hót quanh {place}, {dir}. Rừng im là rừng đang sợ. Tới đó nghe thử giúp tôi.'),
    q('repair', 1, ['carpenter', 'engineer'], 'repair', 'Vá cầu treo', 'Dây cầu ở {place}, {dir}, đã sờn tới lõi. Mang {what} tới thay, trước khi có đứa trẻ nào chạy qua đó.', { item: 'fiber', n: 40 }),
    q('moths', 1, ['hunter', 'farmer'], 'fauna', 'Kẻ ăn mầm non', '{mob} đang phá những mầm cây trăm năm mới mọc một lần. Hạ {n} con, phần còn lại sẽ tự hiểu.', { n: 12 }),
    q('seed', 2, ['elder', 'quest'], 'deliver', 'Hạt giống của Cây Mẹ', 'Cây Mẹ vừa rụng một hạt, và hạt muốn đi xa. Đưa nó tới {to} ở {toloc}. Đừng để nó dính nước.'),
    q('goods', 2, ['cook', 'innkeeper'], 'goods', 'Vị ngọt không từ mật', 'Lũ trẻ nghe kể về món của tộc Slime và đòi suốt. Mang cho tôi {what}, tôi đổi bằng công thức của mẹ tôi… và xu.', { of: 'marsh', n: 2 }),
    q('note', 2, ['enchanter', 'elder'], 'note', 'Chữ người để lại', 'Có mảnh giấy ở {place}, {dir}. Chữ của người chết vội. Đọc nó, để ít nhất có một người nhớ.'),
    q('lair', 3, ['guard', 'hunter'], 'lair', 'Ung nhọt dưới gốc', '{place} ({dir}) đang mục từ trong ra, và rễ cây chung quanh đau theo. Vào trong và cắt bỏ thứ gây ra nó.', { z: 1 }),
  ],
  ironroot: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Mũ đỏ, tay bẩn', 'Băng Mũ Đỏ cướp cả người nhà! Cướp người ngoài thì còn bàn được. Đập {n} đứa, mang tiếng tôi mà đập.', { n: 10 }),
    q('glow', 1, ['farmer', 'cook', 'alchemist'], 'material', 'Đèn đường ăn được', 'Đèn đường làm bằng nấm sáng, mà tụi nhỏ ăn hết đèn đường rồi. Kiếm {what} thay vào, lẹ lên, phố tối om!', { n: 12 }),
    q('scrap', 1, ['engineer', 'smith'], 'bring', 'Không có gì là rác', 'Máy bơm chạy bằng nửa cái xe đạp và niềm tin. Hết niềm tin rồi. Mang {what} đây, tôi trả giá người quen.', { item: 'iron_ingot', n: 6 }),
    q('hidden', 1, ['scout', 'explorer', 'trader'], 'hidden', 'Hang ai đào?', 'Có {place}, {dir}, không ai nhận đào. Hang không chủ là hang CỦA TÔI, sau khi bạn xem trong đó có gì cắn không.'),
    q('crawl', 1, ['hunter', 'farmer'], 'fauna', 'Khách thuê không trả tiền', '{mob} dọn vào khu nhà mới, ăn vách, không đóng thuê. Đuổi khéo {n} con. Khéo nghĩa là bằng rìu.', { n: 12 }),
    q('parcel', 2, ['trader', 'quest'], 'deliver', 'Hàng này đừng lắc', 'Chuyển thùng này cho {to} ở {toloc}. Đừng lắc. Đừng mở. Nếu nó kêu tích tắc thì đi nhanh hơn một chút.'),
    q('goods', 2, ['innkeeper', 'trader'], 'goods', 'Hàng nhái', 'Tôi bán rượu quỷ "chính gốc" cả năm nay, giờ có khách đòi nếm thật. Kiếm gấp {what} để tôi học cách nhái cho đúng.', { of: 'abyssal', n: 1 }),
    q('repair', 2, ['engineer', 'carpenter'], 'repair', 'Đường ray bốn khúc', 'Xe goòng ở {place}, {dir}, bay khỏi đường ray hai lần trong tuần. Khách thích lắm nhưng hàng thì vỡ. Mang {what} tới nối lại.', { item: 'copper_ingot', n: 10 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Hàng xóm ồn ào', '{place} ({dir}) làm rớt giá đất cả khu. Dọn sạch, tôi mở chợ trong đó, đặt tên quầy đầu tiên theo tên bạn.'),
  ],
  stoneforge: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Những cái tên bị đục', 'Kẻ Phá Thề bán thép cho kẻ thù của chính cha ông họ. Tên họ đã bị đục khỏi vách đá. Hạ {n} tên, phần nợ còn lại đá sẽ tính.', { n: 8 }),
    q('ore', 1, ['smith', 'engineer'], 'material', 'Nghe tiếng mạch', 'Mithril tốt gõ vào nghe như chuông. Mang cho ta {what}. Cục nào kêu cạch cạch thì giữ lấy mà chặn cửa.', { n: 12 }),
    q('coal', 1, ['smith', 'cook'], 'bring', 'Lửa không được tắt', 'Lò Tổ cháy đã chín trăm năm. Đêm qua thợ trẻ ngủ quên, chỉ còn đỏ một góc. Mang {what} đây, mau!', { item: 'charcoal', n: 40 }),
    q('hidden', 1, ['explorer', 'scout'], 'hidden', 'Hầm số bảy', 'Sổ mỏ ghi sáu hầm, gõ vách lại nghe có bảy. {place}, {dir}. Đi xem ông bà ta giấu gì mà không ghi sổ.'),
    q('mole', 1, ['hunter', 'farmer'], 'fauna', 'Thứ gặm chân cột', '{mob} gặm chân cột chống. Cột này đỡ cả một khu phố đấy. Hạ {n} con.', { n: 12 }),
    q('repair', 2, ['engineer', 'carpenter'], 'repair', 'Thang máy kẹt', 'Thang mỏ ở {place}, {dir}, kẹt giữa chừng, có hai ông thợ còn cãi nhau trong đó. Mang {what} tới thay trục.', { item: 'iron_ingot', n: 10 }),
    q('oath', 2, ['quest', 'elder'], 'deliver', 'Viên đá thề', 'Lời hứa bằng miệng thì gió nghe, khắc lên đá thì núi nghe. Đưa viên đá thề này tới {to} ở {toloc}.'),
    q('goods', 2, ['innkeeper', 'cook'], 'goods', 'Bánh cho thợ ca đêm', 'Thợ ca đêm ngán khoai rồi. Người đồng bằng có thứ bánh cắn vào nghe rộp một tiếng. Mang {what}, bia ta lo.', { of: 'kingdom', n: 4 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Đòi lại hầm cũ', 'Ông nội ta đào {place} ({dir}), rồi bỏ lại cho quái. Cả nhà ta xấu hổ ba đời. Lấy lại nó, ta sẽ khắc tên bạn cạnh tên ông.'),
  ],
  marsh: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Những giọt quên tiếng nói', 'Bầy Nhớt Hoang từng nói chuyện được như tụi mình. Giờ chỉ biết nuốt. Làm chúng tan ra giúp mình, {n} đứa thôi, để hồ còn gom lại được.', { n: 10 }),
    q('prism', 1, ['alchemist', 'enchanter', 'smith'], 'material', 'Tiếng ngân bị lạc nốt', 'Vườn pha lê đang ngân sai một nốt. Mình cần {what} để chỉnh lại. Bạn cứ gõ nhẹ, cục nào ngân lâu là đúng cục đó.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Vũng nước lạ', 'Có vũng nước gọi tên mình từ {place}, {dir}. Mình sợ nước lạ hòa vào người. Bạn không tan được, bạn đi xem giúp nhé?'),
    q('water', 1, ['cook', 'medic'], 'bring', 'Bữa sáng của bé Giọt', 'Trẻ con slime uống gì thành màu đó. Tuần rồi uống nước đầm, cả lớp xanh lè. Mang cho mình {what} sạch thật sạch nha.', { item: 'water_pure', n: 5 }),
    q('bats', 1, ['hunter', 'farmer'], 'fauna', 'Kẻ gặm pha lê', '{mob} tới gặm vườn mỗi tối. Mình đã xin chúng dừng lại, xin rất lịch sự. Bạn xin giúp {n} con theo cách của bạn đi.', { n: 12 }),
    q('drop', 2, ['quest', 'elder'], 'deliver', 'Một giọt của Mẫu Thể', 'Trong lọ này là một giọt nhỏ của Mẫu Thể. Bà muốn nhìn thấy nơi khác. Đưa bà tới {to} ở {toloc} nhé, bà thích ngồi chỗ có nắng.'),
    q('goods', 2, ['cook', 'innkeeper'], 'goods', 'Ăn thử lá cây', 'Người Elf cắn một miếng bánh là chạy nhanh hơn hẳn. Slime ăn vào có chạy không? Khoa học cần {what}!', { of: 'canopy', n: 2 }),
    q('repair', 2, ['carpenter', 'engineer'], 'repair', 'Bờ hồ bị rò', 'Bờ hồ chung ở {place}, {dir}, nứt rồi, và rò cả… cư dân. Mang {what} tới trám lại, gấp lắm.', { item: 'clay', n: 25 }),
    q('lair', 3, ['guard', 'hunter'], 'lair', 'Chỗ nước đứng', 'Nước không chảy qua {place} ({dir}) nữa. Nước đứng thì chết, tụi mình cũng vậy. Mở đường cho nó giúp mình.', { z: 1 }),
  ],
  crimson: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Kẻ uống không xin phép', 'Luật Huyết tộc chỉ có một dòng: không bao giờ lấy thứ người ta không cho. Kẻ Khát Máu đã quên dòng ấy. Tiễn {n} kẻ, một cách trang nhã nếu có thể.', { n: 8 }),
    q('frost', 1, ['enchanter', 'smith', 'alchemist'], 'material', 'Đèn chùm vũ hội', 'Đèn chùm của lâu đài làm bằng băng không tan. Mùa trước có vị khách nhảy hơi hăng. Xin mang tới {what}.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Tấm thiệp gửi trả', 'Thiệp mời gửi tới {place}, {dir}, bị trả về, trên phong bì có vết cào. Mời bạn ghé xem ai đang ở đó.'),
    q('wine', 1, ['innkeeper', 'cook'], 'bring', 'Hầm rượu mùa này', 'Rượu huyết hoa ủ từ quả mọng, không phải từ thứ mà người ngoài vẫn đồn. Mang {what}, tôi mời bạn nếm mẻ đầu.', { item: 'berries', n: 60 }),
    q('wolves', 1, ['hunter', 'guard'], 'fauna', 'Khách không mời', '{mob} đêm qua vào tận phòng treo áo khoác. Hạ {n} con. Áo khoác lông thì xin đừng để vấy máu.', { n: 12 }),
    q('invite', 2, ['quest', 'elder'], 'deliver', 'Thiệp dạ vũ', 'Thiệp này viết tay, mực còn ướt, và tới trễ là một sự sỉ nhục. Trao nó cho {to} ở {toloc} trước tuần trăng sau.'),
    q('goods', 2, ['cook', 'innkeeper'], 'goods', 'Trà cho khách đã khuất', 'Dạ vũ năm nay có khách từ hầm mộ, và khách ấy chỉ uống một loại trà. Xin tìm giúp {what}.', { of: 'forsaken', n: 2 }),
    q('repair', 2, ['carpenter', 'engineer'], 'repair', 'Cửa sổ kính màu', 'Gió bấc đập vỡ kính màu ở {place}, {dir}. Ánh nắng lọt vào nhà người ta, bạn hiểu chuyện đó nghiêm trọng với chúng tôi thế nào. Mang {what} tới che lại.', { item: 'cloth', n: 15 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Dinh thự bỏ hoang', '{place} ({dir}) từng là của một người bà con xa. Giờ thứ khác đang ngồi trên ghế của ông ấy. Mời chúng ra.'),
  ],
  serpent: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Răng Độc', 'Chúng bỏ độc xuống giếng rồi gọi đó là thử lòng tin. Độc của tộc ta là để chữa bệnh. Hạ {n} tên thuộc {mob}.', { n: 8 }),
    q('scale', 1, ['alchemist', 'medic', 'enchanter'], 'material', 'Vảy rụng mùa thay da', 'Lan độc mọc trên vảy của những người đi trước. Hái cho ta {what}, đi chậm thôi, đừng giẫm lên hoa.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Ngôi đền không tên', 'Trong kinh có một ngôi đền bị xóa tên. Ta tin nó là {place}, {dir}. Bước nhẹ vào đó và nhớ lấy những gì khắc trên cửa.'),
    q('venom', 1, ['alchemist', 'medic'], 'bring', 'Liều nhỏ thì cứu người', 'Một giọt giết voi, một phần trăm giọt làm tim đập lại. Ta cần {what} cho phòng bệnh. Đừng nếm thử.', { item: 'venom_sac', n: 6 }),
    q('cobra', 1, ['hunter', 'guard'], 'fauna', 'Những kẻ gác đã điên', '{mob} từng được nuôi để gác đền. Lâu quá không ai gọi tên, chúng quên cả chủ. Giải thoát cho {n} con.', { n: 12 }),
    q('scroll', 2, ['quest', 'elder'], 'deliver', 'Cuộn da rắn', 'Trên cuộn da này là cách giải mười hai loại độc. Trao cho {to} ở {toloc}. Kiến thức cũng như nước, giữ lại là thối.'),
    q('goods', 2, ['cook', 'innkeeper'], 'goods', 'Món của biển', 'Trước khi có cát, nơi này là biển. Các bà già vẫn nhớ vị của nó. Mang về cho họ {what}.', { of: 'atlantis', n: 2 }),
    q('repair', 2, ['engineer', 'carpenter'], 'repair', 'Mạch nước bị vùi', 'Cát vùi miệng giếng ở {place}, {dir}. Cả lữ đoàn sống nhờ cái giếng ấy. Mang {what} tới xây lại thành giếng.', { z: 1, item: 'stone', n: 50 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Tổ của kẻ nuốt cát', '{place} ({dir}) nằm ngay trên mạch nước. Thứ trong đó mà chết thối dưới nước thì cả vùng nhiễm độc. Dọn nó cho sạch.', { z: 1 }),
  ],
  dragonspine: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Cánh Tro', 'Chúng cưỡi rồng con chưa mở mắt đi cướp. Không có vinh quang nào trong đó. Hạ {n} kẻ thuộc {mob}, mặt đối mặt.', { n: 6 }),
    q('ore', 1, ['smith', 'engineer'], 'material', 'Quặng nhuốm máu tổ tiên', 'Quặng long huyết nóng như còn sống. Mang {what} tới lò. Bỏng tay thì đừng kêu, tổ tiên đang nhìn.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Tổ cũ', 'Có một cái tổ trống ở {place}, {dir}. Rồng không bỏ tổ khi chưa bị đuổi. Tìm xem cái gì đuổi được rồng.'),
    q('feast', 1, ['cook', 'innkeeper'], 'bring', 'Đói sau trận đấu', 'Đấu trường tối nay có tám trận. Thắng hay thua thì cũng đói như nhau. Mang {what}, càng to càng tốt.', { item: 'raw_meat', n: 40 }),
    q('harpy', 1, ['hunter', 'guard'], 'fauna', 'Bầu trời chật', '{mob} cướp cá, cướp mũ, hôm qua cướp cả một cậu lính tập. Hạ {n} con. Cậu lính thì đã tự về.', { n: 12 }),
    q('banner', 2, ['quest', 'elder', 'instructor'], 'deliver', 'Cờ thách đấu', 'Gia tộc ta gửi lời thách đấu, kèm rượu và lời chúc sức khỏe. Trao cờ này cho {to} ở {toloc}. Đứng thẳng lưng khi trao.'),
    q('goods', 2, ['innkeeper', 'cook'], 'goods', 'Rượu của bạn cũ', 'Người lùn và ta từng uống cạn một hầm rượu rồi cùng nhau xây lại cái hầm. Mang {what}. Ta nhớ thời đó.', { of: 'stoneforge', n: 4 }),
    q('repair', 2, ['engineer', 'smith', 'carpenter'], 'repair', 'Cầu xích qua khe lửa', 'Cầu xích ở {place}, {dir}, đứt hai mắt. Ai bay được thì cười, ai không bay được thì chờ bạn. Mang {what} tới.', { z: 1, item: 'steel_ingot', n: 8 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Hang cướp mất tên', '{place} ({dir}) từng mang tên một anh hùng của gia tộc ta. Quái ở đó thì cái tên cũng ô uế. Trả lại sự trong sạch cho nó.', { z: 1 }),
  ],
  forsaken: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Những bộ giáp rỗng', 'Kẻ Rỗng cũng từng có tên, có người chờ. Giờ chỉ còn giáp biết đi. Cho {n} kẻ được nằm xuống. Khẽ thôi.', { n: 8 }),
    q('ash', 1, ['enchanter', 'alchemist', 'summoner'], 'material', 'Hoa trên mộ không người thăm', 'Hoa linh hồn nở từ một lời chưa kịp nói. Hái cho tôi {what}. Nếu nghe thì thầm thì cứ nghe hết câu nhé.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Tên trên bia', 'Tôi quên mất nhà mình ở đâu, chỉ nhớ {place}, {dir}. Đi giúp tôi. Nếu còn cái cổng gỗ màu xanh thì đúng rồi.'),
    q('bones', 1, ['medic', 'engineer'], 'bring', 'Thay xương bả vai', 'Ở đây bác sĩ kiêm luôn thợ mộc. Bệnh nhân sáng nay thiếu một bên vai. Cần {what}, loại còn thẳng.', { item: 'bone', n: 25 }),
    q('hounds', 1, ['hunter', 'guard'], 'fauna', 'Đại lộ mất ngủ', 'Chết rồi mà vẫn mất ngủ, bạn tin được không? Tại lũ {mob} cả. Hạ {n} con cho cả phố yên giấc.', { n: 12 }),
    q('will', 2, ['quest', 'elder'], 'deliver', 'Di chúc trễ ba trăm năm', 'Người viết di chúc này vừa nhớ ra mình viết nó. Đưa cho {to} ở {toloc}. Người thừa kế chắc cũng đã xuống đây cả rồi, nhưng phép là phép.'),
    q('goods', 2, ['innkeeper', 'cook'], 'goods', 'Nâng ly không cần dạ dày', 'Rượu của Huyết tộc chảy qua xương sườn nghe rất ấm. Mang {what} cho lễ gọi hồn. Khăn lau thì chúng tôi có sẵn.', { of: 'crimson', n: 2 }),
    q('repair', 2, ['engineer', 'carpenter'], 'repair', 'Mộ dột', 'Hầm mộ ở {place}, {dir}, dột từ mùa trước. Người nằm trong đó lịch sự nên không than, tôi than hộ. Mang {what} tới lợp lại.', { item: 'stone', n: 60 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Kẻ không chịu ngủ', 'Thứ ở {place} ({dir}) đánh thức cả những người không muốn dậy. Vào đó, và trả lại sự im lặng cho họ.', { z: 1 }),
  ],
  abyssal: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Kẻ xé khế ước', 'Ở đây giết người còn có luật sư, xé khế ước thì không. Hạ {n} kẻ thuộc {mob}. Điều khoản thưởng ở mặt sau, chữ rất to, tôi hứa.', { n: 8 }),
    q('stone', 1, ['enchanter', 'smith', 'alchemist'], 'material', 'Mực đỏ hỏa ngục', 'Mực khế ước pha từ đá hỏa ngục. Hết mực thì cả triều đình chỉ còn cách tin nhau, thật kinh khủng. Mang gấp {what}!', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Địa chỉ không tồn tại', 'Một khách nợ ghi địa chỉ là {place}, {dir}. Sổ địa chính bảo không có nơi đó. Tới xem ai nói dối, sổ hay khách.'),
    q('masks', 1, ['quest', 'innkeeper', 'cook'], 'bring', 'Phục trang đêm diễn', 'Nhà hát diễn vở mới tối mai, còn vai hoàng tử thì vẫn mặc rèm cửa. Mang tới {what}, tôi giữ cho bạn ghế hàng đầu.', { item: 'cloth', n: 15 }),
    q('imps', 1, ['hunter', 'guard'], 'fauna', 'Nhân viên nghỉ việc', '{mob} bỏ việc, bỏ luôn phép lịch sự. Tiễn {n} đứa ra khỏi thành phố. Trợ cấp thôi việc do bạn quyết định.', { n: 12 }),
    q('clause', 2, ['quest', 'elder', 'trader'], 'deliver', 'Phụ lục số mười ba', 'Trao tờ phụ lục này cho {to} ở {toloc}. Dặn họ đọc trước khi ký. Không ai đọc cả, nhưng luật bắt tôi phải dặn.'),
    q('goods', 2, ['innkeeper', 'cook'], 'goods', 'Món cay nhất chợ', 'Bếp yêu tinh nấu thứ lẩu làm cả quỷ cũng toát mồ hôi. Tôi cá với bạn diễn là mình ăn được hai tô. Mang {what}.', { of: 'ironroot', n: 2 }),
    q('repair', 2, ['engineer', 'smith', 'carpenter'], 'repair', 'Lan can bên vực', 'Lan can ở {place}, {dir}, gãy, và khách đi xem hát thì hay nhìn lên trời. Mang {what} tới hàn lại. Bên dưới là lửa, nhớ nhé.', { item: 'iron_ingot', n: 14 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Chi nhánh trái phép', '{place} ({dir}) đang ký khế ước giả bằng con dấu của Nữ hoàng. Đóng cửa chi nhánh ấy. Vĩnh viễn.'),
  ],
  atlantis: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Đoàn Chìm', 'Đoàn Chìm kéo tàu xuống rồi tính tiền vé cho người chết đuối. Hạ {n} tên. Đánh ở gần lỗ khí, bạn không có mang như chúng tôi.', { n: 8 }),
    q('ore', 1, ['smith', 'engineer'], 'material', 'Vòm kinh thành', 'Vòm kinh thành chống cả biển bằng orichalcum, mỗi năm phải thay một mảng. Năm nay cần {what}.', { n: 12 }),
    q('silk', 1, ['trader', 'farmer', 'medic'], 'material', 'Tơ cho cánh buồm chìm', 'Tảo bẹ đang mùa nhả tơ. Cắt giúp chúng tôi {what}, chừa lại gốc để cá con có chỗ trốn.', { z: 1, n: 12 }),
    q('hidden', 1, ['scout', 'explorer', 'captain'], 'hidden', 'Dòng chảy đổi hướng', 'Bản đồ dòng chảy của tôi sai từ hôm qua: mọi thứ đang trôi về {place}, {dir}. Bơi theo xem cái gì đang hút nước.'),
    q('sharks', 1, ['hunter', 'guard'], 'fauna', 'Trường học ngoài rạn', 'Bọn trẻ tập bơi ngoài rạn, mà {mob} cũng thích trẻ con, theo nghĩa xấu. Đuổi {n} con ra xa.', { z: 1, n: 12 }),
    q('shell', 2, ['quest', 'elder'], 'deliver', 'Vỏ ốc biết nói', 'Lời nhắn nằm trong vỏ ốc này. Đưa cho {to} ở {toloc}. Đừng áp tai nghe trộm, nó sẽ kể với người nhận đấy.'),
    q('goods', 2, ['cook', 'innkeeper'], 'goods', 'Món ăn không tan trong nước', 'Mở tiệc dưới biển khó nhất là món tráng miệng. Tộc Slime làm được thứ không tan. Mang {what} cho bếp hoàng gia.', { of: 'marsh', n: 2 }),
    q('repair', 2, ['engineer', 'carpenter'], 'repair', 'Van khí kêu rít', 'Van khí ở {place}, {dir}, rò cả đêm. Khách từ mặt đất cần nó để thở. Mang {what} tới thay ron đồng.', { item: 'copper_ingot', n: 12 }),
    q('lair', 3, ['guard', 'captain', 'quest'], 'lair', 'Hải đăng tắt', '{place} ({dir}) nằm ngay lối tàu vào. Từ khi quái chiếm, đêm nào cũng có tàu lạc. Lấy lại nó giúp thủy thủ hai bên mặt nước.', { z: 2 }),
  ],
  divine: [
    q('hunt', 1, ['guard', 'hunter'], 'outlaw', 'Dàn Ca Sa Ngã', 'Họ từng hát bè trầm trong thánh ca. Giờ giọng hát ấy làm đá nứt ra. Cho {n} kẻ được im lặng. Đó là lòng thương xót.', { n: 6 }),
    q('fruit', 1, ['medic', 'cook', 'alchemist'], 'material', 'Phần của người phàm', 'Quả ambrosia rụng mà không ai nhặt, vì Thiên tộc không biết đói. Hãy nhặt {what}, chúng tôi sẽ gửi cho các trạm xá dưới kia.', { n: 12 }),
    q('hidden', 1, ['scout', 'explorer'], 'hidden', 'Bậc thang thiếu', 'Cầu thang có một nghìn bậc, tôi đếm được chín trăm chín mươi chín. Bậc cuối dẫn tới {place}, {dir}. Bước lên đó giúp tôi.'),
    q('star', 1, ['enchanter', 'smith'], 'material', 'Đèn của những vì sao', 'Có bảy ngọn đèn sao đã tắt. Dưới đất người ta nhìn lên và lạc đường. Mang {what} từ các đảo trời về.', { z: 1, n: 12 }),
    q('lions', 1, ['hunter', 'guard'], 'fauna', 'Thử thách không ai dừng', '{mob} vẫn tiếp tục bài thử thách dù người thi đã về từ lâu. Kết thúc bài thi giúp {n} kẻ gác ấy.', { n: 10 }),
    q('verdict', 2, ['quest', 'elder'], 'deliver', 'Phán quyết đã cân', 'Cán cân đã dừng. Trao phán quyết này cho {to} ở {toloc}. Đừng hỏi bên nào nặng hơn, câu trả lời làm người ta mất ngủ.'),
    q('goods', 2, ['cook', 'innkeeper'], 'goods', 'Bữa ăn của người trần', 'Suốt nghìn năm tôi chưa từng thấy đói, nhưng lần nào nghe mùi bánh mì tôi cũng dừng lại. Mang cho tôi {what}. Để nghiên cứu thôi.', { of: 'kingdom', n: 4 }),
    q('repair', 2, ['engineer', 'carpenter', 'smith'], 'repair', 'Cột đỡ mây', 'Một cây cột ở {place}, {dir}, đã nứt. Chúng tôi biết hát cho đá lành lại, nhưng lần này đá cần thép. Mang {what} tới đó.', { item: 'steel_ingot', n: 12 }),
    q('lair', 3, ['guard', 'quest'], 'lair', 'Nơi ánh sáng không vào', '{place} ({dir}) nằm trong vùng sáng mà vẫn tối. Hãy tự mình mang ánh sáng vào.', { z: 1 }),
  ],
};

// ---------------------------------------------------------------- Capital storylines (5 steps, the ruler)

/** `end`: chat line "✨ <player> <end>!". */
export const SAGAS: Record<FactionId, { name: string; end: string; steps: Goal[] }> = {
  kingdom: {
    name: 'Vương miện và tro tàn', end: 'đã giúp Nữ vương Elinor thắp lại ngọn đuốc Vọng Thành',
    steps: [
      g('outlaw', 'Con đường của vua', 'Vương miện này được rèn lại từ mảnh vỡ, như cả vương quốc. Ta không cần người quỳ, ta cần người giữ đường. Hạ {n} tên {mob} đang chặn đường vào thành.', { mob: 'redcap', n: 12 }),
      g('hidden', 'Kho của cha', 'Cha ta giấu ấn tín trước khi mất, chỉ để lại một cái tên: {place}, {dir}. Tới đó. Nếu ấn không còn thì nhìn xem ai đã tới trước.', { or: g('bring', 'Đúc lại ấn tín', 'Ấn tín của cha ta đã mất. Vậy ta đúc cái mới. Mang cho ta {what}.', { item: 'copper_ingot', n: 10 }) }),
      g('repair', 'Lời hứa ở biên làng', 'Ta đã hứa với dân ở {place}, {dir}, một bức tường. Kho hết đá mà lời hứa thì chưa hết hạn. Mang {what} tới đó thay ta.', { item: 'stone', n: 60, or: g('bring', 'Lời hứa ở biên làng', 'Ta đã hứa với dân ngoại thành một bức tường. Kho hết đá mà lời hứa thì chưa hết hạn. Mang {what} tới đây.', { item: 'stone', n: 60 }) }),
      g('deliver', 'Bàn tay của người lùn', 'Ấn cũ cho thấy tổ tiên ta từng thề với Vua Borin. Mang thư này tới {to} ở {toloc}. Nói với ông ấy là người giữ thề đã trở lại.', { of: 'stoneforge' }),
      g('lair', 'Thắp đuốc', '{place} ({dir}) là nơi cha ta ngã xuống. Dọn sạch nó, ta sẽ đích thân tới thắp đuốc. Từ hôm ấy, đường này gọi theo tên ngươi.', { or: g('fauna', 'Thắp đuốc', 'Đêm nay ta thắp đuốc trên tường thành, và mọi thứ có răng sẽ kéo tới. Hạ {n} {mob} trước khi lửa cháy lên.', { n: 25 }) }),
    ],
  },
  canopy: {
    name: 'Giấc mơ của Cây Mẹ', end: 'đã đánh thức Cây Mẹ khỏi cơn ác mộng',
    steps: [
      g('material', 'Lá an thần', 'Cây Mẹ nói mơ. Suốt bốn trăm năm Người chưa từng nói mơ. Mang cho ta {what}, để ta ru Người ngủ yên một đêm.', { n: 15 }),
      g('hidden', 'Nơi giấc mơ trỏ tới', 'Trong mơ, Người gọi tên {place}, {dir}. Rễ của Người chạm tới đó. Đặt tay lên đất và lắng nghe thay ta.', { z: 1, or: g('fauna', 'Thứ lọt ra ngoài', 'Ác mộng của Người đang lọt ra ngoài và khoác lấy hình {mob}. Hạ {n} con.', { n: 15 }) }),
      g('outlaw', 'Đứa con ghim gai', 'Vậy ra Gai Máu đóng cọc sắt vào rễ, và kẻ dẫn đầu là học trò cũ của ta. Ngăn {n} kẻ thuộc {mob} lại. Nỗi buồn của ta, ta tự lo.', { n: 12 }),
      g('deliver', 'Tiếng ngân chữa lành', 'Rễ đã rút cọc nhưng nhựa không chảy. Tộc Slime biết một tiếng ngân làm nước đi lên. Đưa chiếc lá này cho {to} ở {toloc}.', { of: 'marsh' }),
      g('boss', 'Bướm trong tim cây', 'Thứ hút giấc mơ của Người đang làm tổ ngay trên đầu chúng ta: {boss}. Hạ nó, rồi đứng yên một lúc. Ngươi sẽ nghe thấy Người thức dậy.'),
    ],
  },
  ironroot: {
    name: 'Vụ làm ăn thế kỷ', end: 'đã thành cổ đông lớn nhất của Bà trùm Zikka',
    steps: [
      g('bring', 'Vốn ban đầu', 'Nghe nè. Tôi sắp xây đường sắt xuyên lòng đất. Tôi có ý tưởng, bạn có tay chân, vậy là chia đôi. Góp vốn trước: {what}.', { item: 'iron_ingot', n: 10 }),
      g('hidden', 'Khảo sát', 'Đường tàu phải chạy qua {place}, {dir}. Kỹ sư của tôi không chịu đi, nói là "còn yêu đời". Bạn trông liều hơn, đi xem giúp.', { or: g('fauna', 'Giải phóng mặt bằng', 'Mặt bằng còn vướng ít cư dân: {mob}. Thương lượng với {n} con đi.', { n: 15 }) }),
      g('outlaw', 'Đối thủ cạnh tranh', 'Băng Mũ Đỏ đòi "phí bảo kê" mười phần trăm. Mười! Tôi chỉ đòi người ta có tám thôi! Đập {n} đứa.', { n: 15 }),
      g('deliver', 'Giấy tờ', 'Muốn đào thì phải có giấy phép, và Slime giữ mọi mạch nước ngầm. Đưa hồ sơ này cho {to} ở {toloc}. Họ mà hỏi tiền công thì nói là tôi đi vắng.', { of: 'marsh' }),
      g('boss', 'Khai trương', 'Còn đúng một trở ngại nhỏ: {boss} đang ngủ trên nhà ga trung tâm. Dời nó đi. Vé số một của chuyến tàu đầu tiên là của bạn, không lấy tiền. Tôi mà không lấy tiền đó, hiểu chưa?'),
    ],
  },
  stoneforge: {
    name: 'Chiếc búa của Khazgrim', end: 'đã trao lại chiếc búa cổ cho Khazgrim',
    steps: [
      g('note', 'Trang sử bị xé', 'Búa của tổ phụ mất đã ba đời, còn sử quan thì bảo "thất lạc". Hừ. Có ghi chép ở {place}, {dir}. Đọc rồi nói thẳng với ta, ta chịu được.', { or: g('bring', 'Khuôn đúc', 'Búa của tổ phụ mất đã ba đời. Muốn rèn lại cán thì phải có khuôn. Mang {what}.', { item: 'clay', n: 30 }) }),
      g('outlaw', 'Kẻ bán búa', 'Vậy là Kẻ Phá Thề đã bán nó. Bán! Cái búa đóng viên đá đầu tiên của thành này! Hạ {n} tên thuộc {mob}, cho tới khi có đứa chịu khai.', { n: 12 }),
      g('material', 'Cán mới', 'Đầu búa tìm thấy rồi, cán thì mục. Ta sẽ tự tay rèn lại, cần {what}. Đừng cười, vua cũng phải cầm búa.', { n: 20 }),
      g('deliver', 'Người chứng cho chiếc búa', 'Búa thề chỉ linh khi có người ngoài làm chứng. Mang tin này tới {to} ở {toloc}. Loài người hay quên, nhưng họ viết giấy giỏi.', { of: 'kingdom' }),
      g('boss', 'Gõ vào núi', 'Búa đã xong. Giờ thì con {boss} phải trả lại đại sảnh cổ. Cứ đi trước, ta gõ ba tiếng vào vách, cả núi sẽ đánh cùng ngươi.'),
    ],
  },
  marsh: {
    name: 'Giọt nước nhớ nguồn', end: 'đã tìm lại ký ức đầu tiên của tộc Slime',
    steps: [
      g('bring', 'Nước không có gì', 'Ta là hồ này, và là mọi đứa trẻ trong hồ. Có một ký ức ta không soi thấy nữa. Đổ vào ta {what}, để ta trong hơn một chút.', { item: 'water_pure', n: 8 }),
      g('hidden', 'Bóng dưới đáy', 'Ta thấy rồi: {place}, {dir}. Có ai đó nhỏ xíu đang khóc ở đó, đã lâu lắm. Hãy tới, và mang tiếng khóc ấy về cho ta.', { or: g('material', 'Pha lê giữ tiếng', 'Pha lê già giữ được âm thanh. Mang {what} tới đây, ta sẽ nghe từng mảnh cho tới khi tìm ra tiếng khóc trong ký ức ấy.', { n: 15 }) }),
      g('outlaw', 'Phần bị bỏ lại', 'Người khóc là mảnh đầu tiên tách khỏi ta. Ta đã bỏ quên nó, và nó thành Bầy Nhớt Hoang. Cho {n} giọt trở về nước. Rồi ta sẽ xin lỗi.', { n: 15 }),
      g('deliver', 'Dưới bóng cây', 'Cây của người Elf uống nước từ hồ ta trước cả khi ta có tên. Mang giọt ký ức này tới {to} ở {toloc}. Cây nhớ giỏi hơn nước.', { of: 'canopy' }),
      g('boss', 'Đứa trẻ to xác', '{boss} chính là mảnh ấy, đã lớn lên trong cô đơn. Đánh cho nó tan ra. Đừng sợ, ta sẽ ôm lấy từng giọt.'),
    ],
  },
  crimson: {
    name: 'Dạ vũ cuối mùa', end: 'đã khiêu vũ điệu cuối ở lâu đài Valmora',
    steps: [
      g('bring', 'Hoa trong tuyết', 'Trăm năm rồi Valmora chưa mở dạ vũ. Năm nay ta mở, vì sẽ có kẻ định giết ta ở đó. Trang trí trước đã nhé: {what}.', { item: 'herb', n: 30 }),
      g('fauna', 'Dọn lối cho khách', 'Khách tới bằng xe tuyết, còn {mob} thì mê cả ngựa lẫn khách. Hạ {n} con dọc đường.', { n: 15 }),
      g('outlaw', 'Danh sách khách mời', 'Trong danh sách có vài cái tên uống không xin phép. Ta muốn họ… không tới được. {n} kẻ thuộc {mob}. Gạch tên bằng mực đỏ.', { n: 12 }),
      g('deliver', 'Người bạn đã khuất', 'Chỉ Vua Ossian còn nhớ mặt kẻ đã giết chồng ta. Mang thiệp tới {to} ở {toloc}. Nói là ta vẫn giữ chiếc găng tay ấy.', { of: 'forsaken' }),
      g('boss', 'Điệu cuối', 'Hung thủ không tới bằng cửa chính, hắn thả {boss} xuống mái lâu đài. Mời nó một điệu giúp ta. Khi ngươi về, nhạc vẫn còn chơi.'),
    ],
  },
  serpent: {
    name: 'Mắt của Medusa', end: 'đã giúp Nữ tư tế Sethira khép lại đôi mắt của Medusa',
    steps: [
      g('hidden', 'Khu vườn tượng', 'Ở {place}, {dir}, có những pho tượng giống thật quá mức. Đến xem, và đừng nhìn vào mắt họ lâu. Họ vẫn đang nhìn lại.', { or: g('fauna', 'Tượng biết đi', 'Tượng trong vườn đêm nào cũng đổi chỗ, và {mob} canh chúng. Hạ {n} con để ta vào xem.', { n: 12 }) }),
      g('bring', 'Thuốc nhỏ mắt', 'Tượng còn nhịp tim, vậy là còn cứu được. Ta pha thuốc, ngươi mang cho ta {what}.', { item: 'venom_sac', n: 8 }),
      g('outlaw', 'Kẻ dâng người', 'Giáo phái Răng Độc dâng người sống cho bà ta và gọi đó là lễ. Hạ {n} kẻ thuộc {mob}. Ở đền của ta, lễ vật là hoa.', { n: 14 }),
      g('deliver', 'Tấm gương biển', 'Chỉ gương nước của Atlantis soi được bà ta mà không hóa đá. Đưa thư cho {to} ở {toloc}, họ sẽ hiểu ta cần gì.', { of: 'atlantis' }),
      g('boss', 'Khép mắt lại', '{boss} từng là chị ta. Chị nhìn quá lâu vào thứ không nên nhìn. Hãy khép mắt chị lại giúp ta, ta không đủ can đảm làm việc ấy.'),
    ],
  },
  dragonspine: {
    name: 'Quả trứng thứ bảy', end: 'đã trả quả trứng thứ bảy về tổ',
    steps: [
      g('fauna', 'Chứng minh đi', 'Ta không nói chuyện với kẻ chưa đánh. Hạ {n} {mob}, rồi quay lại. Lúc ấy ta mới hỏi tên ngươi.', { n: 12 }),
      g('outlaw', 'Kẻ trộm tổ', 'Tổ Mẹ có bảy quả trứng, giờ còn sáu. Cánh Tro lấy nó. Hạ {n} kẻ thuộc {mob}, và nếu nghe tiếng gõ trong túi chúng thì đi thật nhẹ.', { n: 10 }),
      g('material', 'Giữ ấm', 'Trứng nguội rồi. Phải ủ bằng quặng còn nóng máu rồng. Mang {what}, chạy đi, đừng đi bộ!', { n: 20 }),
      g('deliver', 'Chiếc nôi thép', 'Chỉ người lùn rèn được cái nôi chịu nổi lửa rồng con. Mang bản vẽ tới {to} ở {toloc}. Ta trả bằng danh dự, và nhiều vàng.', { of: 'stoneforge' }),
      g('boss', 'Cơn giận của Mẹ', '{boss} nghĩ chính ta lấy trứng của Người. Người không nghe lời, Người chỉ nghe sức mạnh. Đánh cho tới khi Người chịu nhìn xuống cái nôi.'),
    ],
  },
  forsaken: {
    name: 'Tên của nhà vua', end: 'đã trả lại tên thật cho Vua Ossian',
    steps: [
      g('hidden', 'Bia trống', 'Ta trị vì bảy trăm năm, và sáng nay ta quên tên mình. Ở {place}, {dir}, có một tấm bia trống. Ta nghĩ nó là của ta.', { or: g('material', 'Hoa biết kể', 'Ta trị vì bảy trăm năm, và sáng nay ta quên tên mình. Hoa linh hồn nhớ dai hơn ta. Mang {what}.', { n: 15 }) }),
      g('bring', 'Mực và ký ức', 'Thư ký của ta chép lại mọi thứ ta còn nhớ, nhanh trước khi rơi mất. Cần {what} làm mực.', { item: 'charcoal', n: 30 }),
      g('outlaw', 'Cận vệ cũ', 'Kẻ Rỗng là cận vệ của ta. Ta quên tên họ trước, nên họ rỗng. Cho {n} người nằm xuống. Từng người một, nói với họ: "nhà vua cho phép".', { n: 14 }),
      g('deliver', 'Người còn nhớ', 'Nữ bá tước Carmine từng gọi ta bằng tên thật, một lần, giữa điệu nhạc. Đưa chiếc nhẫn này cho {to} ở {toloc} và hỏi giúp.', { of: 'crimson' }),
      g('boss', 'Kẻ mang tên ta', '{boss} đang dùng tên ta. Đó là ngôi vua mà ta không chịu buông. Hãy đánh bại ta giúp ta.'),
    ],
  },
  abyssal: {
    name: 'Điều khoản cuối cùng', end: 'đã xé bản khế ước cũ nhất của vực thẳm',
    steps: [
      g('bring', 'Trang phục phù hợp', 'Ngươi định ra mắt triều đình với bộ dạng này sao? Mang {what} cho thợ may của ta. Rồi ta sẽ kể một bí mật.', { item: 'cloth', n: 20 }),
      g('hidden', 'Kho lưu trữ', 'Bản khế ước đầu tiên của quỷ tộc cất ở {place}, {dir}. Đọc trang cuối. Ta không được phép đọc, vì ta là người đã ký.', { or: g('material', 'Mực đỏ', 'Bản khế ước đầu tiên viết bằng thứ mực chỉ hiện khi đốt nóng. Mang {what}, ta sẽ đốt.', { n: 18 }) }),
      g('outlaw', 'Nhân chứng', 'Vậy là Asmodai chưa từng ký. Những Kẻ Không Khế Ước biết, và hắn trả tiền cho sự im lặng. Hỏi {n} kẻ trong số đó, hỏi mạnh tay vào.', { n: 14 }),
      g('deliver', 'Công chứng', 'Muốn kiện quỷ vương thì cần dấu của người ngoài, và Zikka đóng dấu mọi thứ miễn là có tiền. Đưa hồ sơ cho {to} ở {toloc}.', { of: 'ironroot' }),
      g('boss', 'Thi hành án', 'Tòa tuyên rồi: {boss} chiếm ngai trái phép suốt hai nghìn năm. Ngươi là người thi hành án. Còn điều khoản cuối cùng là một lời cảm ơn, từ ta, không ràng buộc gì.'),
    ],
  },
  atlantis: {
    name: 'Tiếng gọi của Leviathan', end: 'đã làm dịu tiếng gọi dưới đáy biển',
    steps: [
      g('material', 'Chuông nứt', 'Chuông thủy triều nứt đúng đêm nó bắt đầu gọi. Chuông mà câm thì cả kinh thành nghe thấy nó. Mang {what} để đúc lại.', { n: 18 }),
      g('fauna', 'Bầy cá mộng du', '{mob} bơi thành vòng quanh vòm thành, mắt nhắm nghiền. Nó đang gọi chúng. Hạ {n} con trước khi vòm nứt.', { n: 15 }),
      g('hidden', 'Phòng nghe', 'Tổ tiên ta từng có một phòng để nghe biển: {place}, {dir}. Vào đó, nín thở, và nghe nó thật sự muốn nói gì.', { or: g('outlaw', 'Kẻ đánh trống', 'Đoàn Chìm đánh trống dưới đáy để chọc cho nó nổi giận. Hạ {n} tên.', { n: 14 }) }),
      g('deliver', 'Lời ru cổ', 'Nó không gầm, nó khóc. Lamia còn giữ lời ru từ thời sa mạc là biển. Đưa vỏ ốc này cho {to} ở {toloc}.', { of: 'serpent' }),
      g('boss', 'Ru biển ngủ', 'Lời ru đã có, nhưng {boss} phải mệt thì mới nghe. Hãy làm nó mệt. Ta và cả kinh thành sẽ hát.'),
    ],
  },
  divine: {
    name: 'Quả cân thiếu', end: 'đã đặt quả cân cuối cùng lên cán cân của Elysar',
    steps: [
      g('hidden', 'Dấu bụi', 'Cán cân của thần giới nghiêng từ chín trăm năm nay. Thiếu một quả cân. Dấu bụi dẫn tới {place}, {dir}.', { or: g('material', 'Trọng lượng của một quả', 'Cán cân của thần giới nghiêng từ chín trăm năm nay. Thiếu một quả cân. Đặt thử lên đó {what}, ta muốn biết nó thiếu bao nhiêu.', { n: 15 }) }),
      g('fauna', 'Người gác nghi ngờ', '{mob} không cho kẻ hỏi về quả cân đi tiếp. Thắng {n} kẻ gác. Sự thật cũng phải thi mới được biết.', { n: 12 }),
      g('outlaw', 'Bè trầm', 'Morvath lấy quả cân, và Dàn Ca Sa Ngã hát để che tiếng bước chân hắn. Dẹp {n} kẻ thuộc {mob}. Ta từng đứng cạnh họ trong dàn ca ấy.', { n: 12 }),
      g('deliver', 'Lời của người phàm', 'Quả cân đúc từ lời hứa của người phàm, thần linh không tự làm được. Đưa khuôn này cho {to} ở {toloc}, xin họ một lời hứa thật.', { of: 'kingdom' }),
      g('boss', 'Lần thử cuối', '{boss} sẽ thử trọng lượng của quả cân mới trên chính ngươi. Hãy đứng vững. Dù thế nào, ta cũng sẽ ghi tên ngươi ở bên sáng.'),
    ],
  },
};

// ---------------------------------------------------------------- Envoys: the way back

/** Asked by the envoy outside the walls, whatever the reputation is. Goods anybody can gather near home. */
export const ENVOY_QUESTS: Record<FactionId, EnvoyQuest> = {
  kingdom: { t: 'Lời xin lỗi bằng gỗ', x: 'Nữ vương không giữ thù, nhưng dân thì nhớ lâu. Mang {what} dựng lại mấy căn nhà ngoại thành, tôi sẽ nói giúp bạn một lời.', item: 'wood', n: 60 },
  canopy: { t: 'Trả lại cho rừng', x: 'Rừng không cần lời xin lỗi, rừng cần hạt và lá. Mang {what} cho vườn ươm. Cây lớn lên thì chuyện cũ cũng khuất sau lá.', item: 'herb', n: 20 },
  ironroot: { t: 'Phí hòa giải', x: 'Giận hả? Giận cũng có giá thôi! Mang {what}, đóng dấu cái cộp, coi như chưa có gì. Muốn hóa đơn thì thêm hai xu.', item: 'copper_ore', n: 25 },
  stoneforge: { t: 'Gánh đá sám hối', x: 'Kẻ có lỗi thì vác đá, thế thôi, không cần nói nhiều. Mang {what} tới đây. Đá đặt xuống là lỗi đặt xuống.', item: 'stone', n: 60 },
  marsh: { t: 'Rửa cho trong', x: 'Tụi mình không giận đâu, chỉ là đục đi thôi. Mang {what} cho hồ trong lại nha, rồi mình lại chơi với bạn.', item: 'water', n: 10 },
  crimson: { t: 'Lễ vật đúng mực', x: 'Vô lễ là chuyện có thể sửa, bằng một lễ vật đúng mực. Quả mọng cho hầm rượu, chẳng hạn: {what}. Xin gói cho đẹp.', item: 'berries', n: 50 },
  serpent: { t: 'Giải độc lòng nhau', x: 'Oán giận là một thứ độc. Mang {what}, ta sắc thuốc, ngươi và ta cùng uống. Xong thì thôi nhé.', item: 'herb', n: 20 },
  dragonspine: { t: 'Bữa ăn của kẻ thua', x: 'Thua, nhận sai, rồi mời đối thủ ăn. Đó là danh dự. Mang {what} cho chuồng rồng, ta coi như ngươi đã làm đủ cả ba.', item: 'raw_meat', n: 25 },
  forsaken: { t: 'Xương trả về đất', x: 'Người chết không giận lâu, họ có nhiều thời gian để quên. Mang {what} về cho họ nằm đủ bộ. Thế là hòa.', item: 'bone', n: 20 },
  abyssal: { t: 'Điều khoản tha thứ', x: 'Mục bảy, đoạn ba: mọi xúc phạm đều quy ra được than đốt lò. Mang {what} và ký vào đây. Lần này chữ to, đọc được đấy.', item: 'charcoal', n: 30 },
  atlantis: { t: 'Trả lại cho biển', x: 'Biển đã nhận nhiều lời xin lỗi, nó thích cát sạch hơn. Mang {what} cho vườn san hô con, dòng chảy sẽ xoay về phía bạn.', item: 'sand', n: 40 },
  divine: { t: 'Đặt lên cán cân', x: 'Lỗi lầm có trọng lượng, việc tốt cũng vậy. Băng gạc cho trạm xá dưới trần: {what}. Đặt lên đi, ta sẽ nhìn cán cân cùng ngươi.', item: 'bandage', n: 12 },
};

// ---------------------------------------------------------------- Allies: one quest per pair, given by `a`, turned in to `b`

export const ALLY_QUESTS: AllyQuest[] = [
  { a: 'kingdom', b: 'stoneforge', goal: g('bring', 'Gỗ đổi thép', 'Hiệp ước ghi rõ: chúng tôi gửi gỗ chống hầm, họ gửi thép. Mang {what} tới {to} ở {toloc}. Người lùn đếm từng khúc đấy.', { item: 'wood', n: 80 }) },
  { a: 'kingdom', b: 'canopy', goal: g('bring', 'Vườn thuốc chung', 'Elf dạy thầy thuốc của chúng tôi, chúng tôi góp thảo dược đồng bằng. Mang {what} tới {to} ở {toloc}.', { item: 'herb', n: 25 }) },
  { a: 'canopy', b: 'marsh', goal: g('bring', 'Lá trăng trong hồ', 'Lá trăng thả xuống hồ thì nước phát sáng cả tuần, trẻ con slime thích lắm. Mang {what} tới {to} ở {toloc}.', { item: 'moonleaf', n: 12 }) },
  { a: 'ironroot', b: 'abyssal', goal: g('bring', 'Đơn hàng nhà hát', 'Nhà hát của quỷ đặt đèn nấm sáng, trả trước một nửa! Trả trước đó! Giao {what} cho {to} ở {toloc} trước khi họ nghĩ lại.', { item: 'glowcap', n: 18 }) },
  { a: 'marsh', b: 'ironroot', goal: g('bring', 'Keo dán của tộc Slime', 'Yêu tinh dán máy bằng gel của tụi mình. Mình không hỏi gel đó của ai đâu, bạn cũng đừng hỏi nha. Mang {what} tới {to} ở {toloc}.', { item: 'slime_gel', n: 10 }) },
  { a: 'dragonspine', b: 'stoneforge', goal: g('bring', 'Quặng cho Lò Tổ', 'Mỗi năm một lần, Long tộc gửi quặng long huyết cho Lò Tổ của người lùn. Trao {what} tận tay {to} ở {toloc}.', { item: 'dragon_ore', n: 12 }) },
  { a: 'marsh', b: 'atlantis', goal: g('bring', 'Pha lê cho hải đăng', 'Hải đăng dưới biển dùng lăng kính của tụi mình để ánh sáng đi xa. Mang {what} tới {to} ở {toloc} nha, đường ướt lắm đó.', { item: 'prism_shard', n: 14 }) },
  { a: 'crimson', b: 'forsaken', goal: g('goods', 'Rượu cho người đã khuất', 'Mỗi mùa đông, lâu đài gửi rượu xuống hầm mộ, cho những người từng khiêu vũ ở đây. Mang {what} tới {to} ở {toloc}.', { of: 'crimson', n: 3 }) },
  { a: 'abyssal', b: 'crimson', goal: g('deliver', 'Kịch bản bị kiểm duyệt', 'Vở mới của chúng tôi kể về một nữ bá tước. Hoàn toàn hư cấu, tất nhiên. Đưa kịch bản cho {to} ở {toloc} duyệt trước, tôi chưa muốn chết sớm.') },
  { a: 'serpent', b: 'atlantis', goal: g('bring', 'Vảy vá áo thủy triều', 'Người Atlantis vá áo choàng bằng vảy của tộc ta, đổi lại họ giữ mạch nước không mặn. Mang {what} tới {to} ở {toloc}.', { item: 'serpent_scale', n: 14 }) },
];

// ---------------------------------------------------------------- Rivals: one quest per pair, two possible receivers

export const CONFLICT_QUESTS: ConflictQuest[] = [
  {
    a: 'kingdom', b: 'crimson', goal: g('hidden', 'Gia phả nhà Valmora', 'Một cuốn gia phả nằm ở {place}, {dir}. Nó chứng minh Nữ bá tước Carmine và hoàng gia loài người chung một dòng máu. Lấy nó, rồi quyết định trao cho ai.', { z: 'start', or: g('fauna', 'Gia phả nhà Valmora', 'Lũ {mob} đang nằm trên hòm gia phả nối hoàng gia loài người với nhà Valmora. Hạ {n} con lấy lại nó, rồi quyết định trao cho ai.', { z: 'start', n: 12 }) }),
    ax: 'Nếu dân biết, họ sẽ gọi Nữ vương là quỷ hút máu. Đưa cho tôi, tôi cất vào kho và không ai phải sợ ai.', bx: 'Chúng tôi chưa từng đòi ngai vàng, chỉ muốn được gọi là người nhà. Đưa nó cho chúng tôi, và để sự thật được đọc lên.',
  },
  {
    a: 'kingdom', b: 'abyssal', goal: g('outlaw', 'Khế ước của làng đói', 'Mùa đông năm ấy một ngôi làng ký khế ước với quỷ để khỏi chết đói. Bản gốc bị cướp mất. Hạ {n} kẻ thuộc {mob} để lấy lại, rồi quyết định trao cho ai.', { mob: 'pactless', z: 'abyss', n: 8 }),
    ax: 'Họ ký khi con họ đang đói lả. Đó không phải là đồng ý. Đưa đây, tôi đốt nó trước mặt cả làng.', bx: 'Chúng tôi đã nuôi họ qua ba mùa đông, đúng như đã hứa. Hủy một lời hứa thì lần sau ai còn dám cứu? Trả nó về tòa.',
  },
  {
    a: 'canopy', b: 'ironroot', goal: g('fauna', 'Rễ hay đường hầm', 'Đường hầm mới của yêu tinh chạm vào rễ một cây nghìn tuổi, và {mob} tràn ra từ chỗ đó. Hạ {n} con, rồi nói với một trong hai bên phải làm gì tiếp.', { z: 'ironroot', n: 12 }),
    ax: 'Cây ấy đã đứng đây trước khi có chữ viết. Bảo họ lấp hầm lại, tôi cầu xin bạn.', bx: 'Trong hầm đó có bốn mươi gia đình đang ở! Cây thì còn cả rừng! Nói giúp cho hầm được giữ lại đi.',
  },
  {
    a: 'canopy', b: 'dragonspine', goal: g('hidden', 'Quả trứng trong tán lá', 'Một quả trứng rồng rơi xuống rừng Elf, ở {place}, {dir}. Nó sắp nở và rất nóng. Tìm nó, rồi chọn nơi nó lớn lên.', { z: 'greenwood', or: g('fauna', 'Quả trứng trong tán lá', 'Một quả trứng rồng rơi xuống rừng Elf, {mob} đang vây quanh. Hạ {n} con, rồi chọn nơi nó lớn lên.', { z: 'greenwood', n: 12 }) }),
    ax: 'Nó nở ở đây thì rừng cháy. Nhưng nếu lớn lên giữa rừng, có lẽ nó sẽ học cách không đốt. Để chúng tôi nuôi.', bx: 'Rồng lớn lên không có rồng sẽ thành quái vật. Trả đứa bé về với gia tộc. Ta nói lời này không phải để ra lệnh.',
  },
  {
    a: 'stoneforge', b: 'ironroot', goal: g('outlaw', 'Mỏ hai chủ', 'Người lùn đào từ trên xuống, yêu tinh đào từ dưới lên, gặp nhau đúng giữa mạch mithril. {mob} nhân lúc cãi nhau mà cướp cả hai. Hạ {n} tên, rồi xử xem mỏ thuộc về ai.', { mob: 'oathbreaker', z: 'stonehalls', n: 10 }),
    ax: 'Biên giới khắc trên đá từ đời ông nội ta. Đá không nói dối. Cứ phán theo đá.', bx: 'Họ khắc biên giới lên đá rồi có báo cho ai đâu! Bọn này đổ mồ hôi đào trước. Ai đào thì của người đó!',
  },
  {
    a: 'stoneforge', b: 'abyssal', goal: g('material', 'Lưỡi kiếm hoàn hảo', 'Một thợ rèn người lùn ký khế ước với quỷ để rèn ra lưỡi kiếm hoàn hảo. Muốn hủy hay hoàn tất khế ước đều cần {what}. Mang tới bên nào thì bên ấy quyết.', { z: 'abyss', n: 10 }),
    ax: 'Cậu ta là đứa cứng đầu nhất lò, và là cháu ta. Đưa đá cho ta, ta nung chảy cái khế ước đó.', bx: 'Kiếm đã rèn xong, đẹp tới mức cả tòa phải khóc. Cậu ấy không hối hận, chỉ có ông chú hối hận thôi. Để lời hứa trọn vẹn đi.',
  },
  {
    a: 'marsh', b: 'forsaken', goal: g('hidden', 'Đầm chôn người', 'Trước khi thành đầm, chỗ này là nghĩa địa. Có bia mộ ở {place}, {dir}. Tộc Slime sống trong nước ấy, còn người chết thì muốn về nhà. Tới xem tận mắt rồi chọn.', { z: 'swamp', or: g('fauna', 'Đầm chôn người', 'Trước khi thành đầm, chỗ này là nghĩa địa. {mob} đang bới mộ. Hạ {n} con, rồi quyết định đầm này của ai.', { z: 'swamp', n: 12 }) }),
    ax: 'Nếu họ tháo nước để dời mộ thì các bé con của mình khô mất. Xin cho mình giữ hồ, mình sẽ trồng hoa cho họ mỗi ngày.', bx: 'Ba trăm người của chúng tôi nằm dưới bùn, không ai đọc tên. Cho chúng tôi đưa họ về, chỉ vậy thôi.',
  },
  {
    a: 'divine', b: 'crimson', goal: g('hidden', 'Thánh tích bị cất giữ', 'Mảnh áo của một vị thánh đang nằm ở {place}, {dir}. Vị thánh ấy trở thành ma cà rồng, và vẫn cứu người cho tới ngày mất. Tìm nó, rồi trao cho nơi xứng đáng.', { z: 'frozen', or: g('fauna', 'Thánh tích bị cất giữ', 'Mảnh áo của một vị thánh ma cà rồng bị {mob} tha đi. Hạ {n} con để lấy lại, rồi trao cho nơi xứng đáng.', { z: 'frozen', n: 12 }) }),
    ax: 'Thánh tích thuộc về đền thờ. Nhưng… chúng tôi sẽ phải viết lại vài trang kinh. Có lẽ đã tới lúc.', bx: 'Các vị ấy đã đuổi bà đi khi bà còn sống. Giờ bà mất rồi thì lại đòi. Hãy để bà ở lại với những người đã gọi bà bằng tên.',
  },
  {
    a: 'serpent', b: 'dragonspine', goal: g('fauna', 'Con suối trên núi lửa', 'Long tộc chặn suối để tôi thép, còn mạch nước dưới sa mạc cạn dần. {mob} kéo tới lòng suối khô. Hạ {n} con, rồi quyết định cửa đập mở hay đóng.', { z: 'desert', n: 14 }),
    ax: 'Trong vườn thuốc có những cây chỉ còn đúng một gốc trên đời. Mở đập đi, ta xin lấy một nửa dòng nước, không hơn.', bx: 'Không có nước tôi thép thì không có vũ khí, và Cánh Tro đang ở ngay trước cửa. Giữ đập, thêm một mùa nữa thôi.',
  },
  {
    a: 'serpent', b: 'divine', goal: g('hidden', 'Ngôi đền thờ hai vị', 'Trong sa mạc có ngôi đền thờ chung Mẹ Rắn và Bình Minh, thời hai bên còn là bạn: {place}, {dir}. Giờ cả hai cùng đòi. Tới xem bàn thờ rồi chọn.', { z: 'desert', or: g('material', 'Ngôi đền thờ hai vị', 'Trong sa mạc có ngôi đền thờ chung Mẹ Rắn và Bình Minh. Giờ cả hai cùng đòi. Bên nào nhận được {what} để khảm bàn thờ thì bên ấy giữ đền.', { z: 'desert', n: 12 }) }),
    ax: 'Chúng ta quét cát khỏi bậc thềm ấy suốt sáu trăm năm. Họ chỉ nhìn từ trên cao xuống. Ai mới là người giữ đền?', bx: 'Ngọn lửa trên bàn thờ là lửa của Solara, và nó sắp tắt. Cho chúng tôi thắp lại, tượng Mẹ Rắn sẽ không bị đụng tới.',
  },
  {
    a: 'divine', b: 'forsaken', goal: g('outlaw', 'Linh hồn đi lạc', 'Một đoàn linh hồn kẹt giữa đường, và {mob} đang săn họ. Hạ {n} tên, rồi chỉ cho đoàn người ấy một hướng: lên hay xuống.', { mob: 'hollow', z: 'crypts', n: 10 }),
    ax: 'Họ đáng được nghỉ ngơi, không già, không đau, không nhớ. Đưa họ lên với chúng tôi.', bx: '"Không nhớ", bạn nghe thấy chưa? Ở với chúng tôi họ vẫn còn tên, còn bạn bè, còn cãi nhau. Đưa họ xuống đây.',
  },
  {
    a: 'atlantis', b: 'abyssal', goal: g('fauna', 'Khe lửa dưới đáy biển', 'Quỷ tộc mở một khe lửa dưới biển để sưởi thành phố của họ, san hô chết dần, và {mob} hóa dữ. Hạ {n} con, rồi quyết định khe này đóng hay mở.', { z: 'atlantis', n: 14 }),
    ax: 'Rạn san hô ấy già hơn cả hai đế chế. Đóng khe lại, chúng tôi sẽ gửi họ dầu cá để sưởi. Tôi nói nghiêm túc đấy.', bx: 'Dầu cá! Khu nghèo của Pandemora có trẻ con ngủ trên đá lạnh đấy. Cho chúng tôi giữ khe, nhỏ lại một nửa cũng được.',
  },
];
