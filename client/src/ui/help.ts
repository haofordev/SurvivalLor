/** Controls help card (H), with sections on gear (trang bị, shared/gear.ts) and dungeons (hầm ngục, shared/dungeon.ts). */
import {
  DUNGEON_FLOORS,
  DUNGEON_GATE_SEC,
  DUNGEON_LOOT_MIN_SHARE,
  EARLY_DAYS,
  GEAR_LEVEL_BONUS,
  DUR_WARN,
  EQ_BASES,
  bagSlots,
  EQ_BASE_IDS,
  EQ_PARTS,
  EQ_PART_INFO,
  EQ_TIERS,
  EQ_TIER_IDS,
  MAX_LEVEL,
  PARTY_MAX,
  PARTY_QUEST_PER_DAY,
  PARTY_RANGE,
  partyXpShare,
  STAGE_LEVEL,
  STAGE_NAMES,
  MILESTONES,
  NPC_SMITH_MAX_TIER,
  PLAN_MIN_TIER,
  PLAN_SOURCES,
  QUALITIES,
  SMITH_MAX,
  CRAFT_STATIONS,
  STATIONS,
  STATION_RANGE,
  eqId,
  eqSetBonus,
  HUNTERS_PER_TRIP_BASE,
  ITEMS,
  ITEM_MAX_LEVEL,
  MONSTERS,
  STAMINA_FULL_REGEN_SEC,
  dungeonBossReward,
  gearDefMult,
  BRIDGE_REPAIR_COST,
  BUILD_LIMIT,
  HOME_CLAIM_RADIUS,
  LAIR_REWARD_MIN_SHARE,
  QUEST_MAX_ACTIVE,
  RAID_BUILDING_HITS,
  SAFE_RADIUS,
} from '../../../shared/index';
import { ATTR_IDS, ATTR_INFO, ATTR_POINTS_PER_HIGH_LEVEL, ATTR_POINTS_PER_LEVEL, ATTR_SOFT_LEVEL, AWAKEN_LEVEL, BASIC_CLASSES, CLASSES, COMBAT, RARITIES, RARITY_IDS, SKILL_BAR_SIZE, ESSENCE_PER_LEVEL, TALENT_ESSENCE_CAP, TIER_IDS, weaponStats } from '../../../shared/index';
import type { EqBase, HazardKind, Quality } from '../../../shared/index';
import { CONFESS_ITEM, DATE_EVERY_DAYS, GIFT_POINTS, PROMISE_DATES, PROMISE_ITEM, REL_GAIN, REL_LEVELS } from '../../../shared/index'; // rework phase 7
import { HAZARDS, WARD_SEC, WAYSTONE_RANGE, ZONES, ZONE_ORDER, waystoneCost } from '../../../shared/index';

import { LAYERS, LAYER_ORDER, PLAYABLE_RACES, REP_RANKS } from '../../../shared/index';
import { COMBAT_PERKS, DODGE, PARRY, WEAPON_ARTS, WEAK_POINT } from '../../../shared/index';
import { SKILL_ACTIONS, keyOf, onBindings, type Action } from '../game/bindings';

const DUAL_TRAIT = EQ_BASES.dual.weapon?.trait;
const DUAL_SECOND = DUAL_TRAIT?.kind === 'twin' ? DUAL_TRAIT.second : 0.6;
import { el } from '../util/dom';
import { capTable } from './skills';
import './gear.css';
import { inlineIcon } from './itemCard';
import { Panel } from './panel';

const WEAPON_BASES = EQ_BASE_IDS.filter((b) => EQ_BASES[b].weapon);

/** The rows of the key table; read again when the player changes a key (bindings.ts). */
const controls = (): [string, string][] => {
  const k = (...a: Action[]) => a.map(keyOf).join(' · ');
  return [
    [`${k('up', 'left', 'down', 'right')} / Mũi tên`, 'Di chuyển theo màn hình'],
    ['Chuột', 'Hướng nhìn, hướng đánh, ngắm kỹ năng'],
    [k('attack'), 'Tấn công về phía con trỏ. Bấm liên tiếp để ra chuỗi đòn, giữ để tụ lực đánh mạnh (Cung, Đại kiếm: giữ rồi thả). Không đụng tới cây, đá'],
    [k('guard'), 'Giữ để đỡ đòn; giơ đúng lúc bị đánh là phản đòn. Cung, nỏ: ngắm bắn. Trượng, đũa, ma thư: lá chắn phép'],
    [k('dodge'), 'Lộn né theo hướng đang đi (đứng yên thì theo hướng nhìn), tốn thể lực'],
    [k('sprint'), 'Giữ để chạy nhanh'],
    [k('art'), 'Kỹ năng của vũ khí đang cầm'],
    [k(...SKILL_ACTIONS), 'Năm ô kỹ năng (ngắm theo con trỏ chuột / quái dưới chuột)'],
    [k('swap'), 'Đổi qua lại hai vũ khí trên thanh công cụ'],
    [k('interact'), 'Bấm: nói chuyện, ra vào nhà, mở công trình, rương, cổng, uống nước, câu cá. Giữ: chặt cây, đập đá, hái lượm (tự lấy dụng cụ trong túi)'],
    [`${keyOf('hot1')} – ${keyOf('hot6')}`, 'Ô trên thanh công cụ: cầm vũ khí, dụng cụ; đồ ăn, nước, thuốc, cuộn thì dùng luôn'],
    [k('repair'), 'Sửa công trình gần nhất (tường, cửa…) bằng nguyên liệu; đang đặt nội thất thì xoay'],
    ['Con lăn chuột', 'Phóng to / thu nhỏ góc nhìn'],
    [`${k('inventory')} / Tab`, 'Túi đồ, trang bị (chuột phải một món để mặc / tháo / dùng)'],
    [k('character'), 'Nhân vật: lớp, bậc lớp, thông thạo, chỉ số (cộng điểm), sức mạnh, ngoại hình; nút 🌳 Cây lớp để xem mọi lớp và tiến hóa'],
    [k('build'), 'Xây dựng: tường, cửa, công trình chế tạo, công trình sinh tồn, bản thiết kế; thẻ Làm ở đâu? để tìm món đồ làm ở công trình nào'],
    [k('map'), 'Bản đồ lớn: kéo để di chuyển, con lăn / ＋ － để phóng to, bấm một địa điểm để xem thông tin; có ranh giới và cấp của 10 vùng'],
    [k('quests'), 'Sổ nhiệm vụ: cốt truyện, nhiệm vụ phụ của NPC, 📍 xem trên bản đồ'],
    [k('journal'), 'Nhật ký: lời người đi trước, chương truyện'],
    [k('bestiary'), 'Sổ quái: quái từng gặp theo vùng, họ, nguyên tố, điểm yếu, kháng, đồ rơi'],
    [k('talents'), 'Thiên phú: bậc F → SSS, học và nâng bằng ✨ tinh hoa, thiên phú từ vòng quay thức tỉnh'],
    [k('skills'), 'Kỹ năng của mọi lớp bạn đã qua: xem số liệu, nâng bằng 🧩 Mảnh kỹ năng, gắn vào ô kỹ năng'],
    [k('town'), 'Thành (lập thành, mời bạn bè)'],
    [k('players'), 'Danh sách người chơi, tổ đội, mời giao dịch'],
    [k('social'), 'Quan hệ: những người đã gặp, mức thân, sở thích đã biết, xem họ ở đâu'],
    [k('peoples'), 'Các tộc: danh tiếng của bạn với 12 thế lực, giá mua bán, ai thù ai'],
    [k('faith'), 'Đức tin: tám vị thần, việc họ thích và kỵ, phước lành'],
    [k('bless'), 'Dùng phước lành của vị thần đang theo'],
    [k('market'), 'Chợ (đổi đồ với người chơi khác)'],
    [k('shop'), 'Mua bán với 💰 thương nhân đứng gần (làng, trại, thị trấn): giá theo hàng còn trong kho'],
    ['Enter', 'Trò chuyện (Tab: đổi kênh Tất cả / Chợ / Thành / Tổ đội)'],
    ['/nick <biệt danh>', 'Gõ trong chat để đổi biệt danh (/nick để xóa)'],
    [k('help'), 'Ẩn / hiện bảng này'],
    ['☰ (góc trên phải)', 'Menu: mọi bảng theo nhóm kèm phím tắt; ⌨️ Phím điều khiển để đổi phím; 📌 ghim tối đa 6 bảng thành nút cạnh ☰; 🖥️ Giao diện HUD'],
    ['Esc', 'Đóng menu, rồi đóng bảng'],
  ];
};

const pct = (x: number) => Math.round(x * 100);

/** Survival basics (survival 2026-12-18, shared/survival.ts). */
function survivalTips(): HTMLElement {
  return el('div', { class: 'tips tips-survival' }, [
    el('div', { class: 'tips-head', text: '🏕️ Sinh tồn' }),
    el('div', { text: '💧 Khát: nước hồ chưa lọc dễ gây đau bụng; nước biển (mép bản đồ) không uống được. Cầm 🍶 bình rỗng đứng sát hồ bấm [[interact]] để múc, rồi cho vào Bộ lọc nước ([[interact]]). Nồi đun, giếng, máy lọc cho nước sạch hơn.' }),
    el('div', { text: '🍖 Thịt, cá, nấm sống dễ gây bệnh và đồ ăn để lâu bị ôi: nấu trên Lửa trại ([[interact]] vào lửa, cho đồ và chất đốt vào), phơi khô trên Giàn phơi. Món ăn bổ dưỡng cho trạng thái No đủ chất.' }),
    el('div', { text: '🕒 Mỗi chồng đồ ăn có hạn dùng (thanh nhỏ dưới ô). Hết hạn thì cả chồng thành đồ ôi. Gộp chồng: lấy hạn dùng ngắn hơn. Cất trong 🏺 Hũ sành (×0,6), 🧳 Thùng đá (×0,3) hoặc ❄️ Tủ lạnh có điện (×0,05) để lâu hỏng hơn. Đồ ăn, nước, thuốc hồi theo % thanh tối đa; đói và khát luôn tối đa 100.' }),
    el('div', { text: '🥱 Mệt: ngủ ở nhà ([[interact]] vào nhà → 💤 Ngủ), trên giường, hoặc dựng lều ngoài hoang dã (ban ngày). Mọi người cùng ngủ thì đêm trôi nhanh (trừ trăng máu). Bấm phím bất kỳ để dậy.' }),
    el('div', { text: '🌡️ Thân nhiệt: mưa làm ướt và lạnh, rét đậm, bão rất lạnh, nắng nóng làm khát nhanh. Mặc áo khoác (ô Áo khoác trong Túi đồ), đứng gần lửa trại hoặc vào nhà.' }),
    el('div', { text: '🤢 Đau bụng: uống thuốc thảo dược. 🦠 Nhiễm trùng (vết thương chảy máu): thuốc sát trùng. Chế thuốc ở ⚗️ Phòng giả kim.' }),
    el('div', { text: '🏕️ Công trình sinh tồn ([[build]], thẻ Sinh tồn): đặt ở đâu cũng được (trừ đất người khác), nhiều loại cần 📘 bản thiết kế (rương báu, ổ quái, hầm ngục, nhiệm vụ, NPC, thương nhân ở thị trấn). Thu lại được, trả đủ nguyên liệu.' }),
    el('div', { text: '🎣 Câu cá: đứng sát hồ với cần câu trên thanh công cụ, bấm [[interact]], đứng yên. 🦌 Nai cho thịt, da, xương. 🌱 Trồng rau trên Luống đất: gieo hạt, tưới nước, bón phân.' }),
  ]);
}

/** Weapons, crits and active skills (combat.ts, skills.ts; 2026-12-17). */
function combatTips(): HTMLElement {
  const w = (id: EqBase) => {
    const s = weaponStats(eqId(id, 1));
    return el('div', { class: 'help-weapon' }, [
      inlineIcon(eqId(id, 1)),
      el('div', {}, [
        el('b', { text: `${EQ_BASES[id].name}${EQ_BASES[id].weapon?.twoHanded ? ' (hai tay)' : ''}` }),
        ` ${EQ_BASES[id].weapon?.desc ?? ''}`,
        el('small', { text: `Đồ thô sơ: ${s.damage} sát thương / ${s.cooldown} giây, tầm ${s.range} ô, chí mạng ${pct(s.crit)}%${s.stamina > 1 ? `, ${s.stamina} ⚡ mỗi đòn` : ''}` }),
      ]),
    ]);
  };
  return el('div', { class: 'tips tips-combat' }, [
    el('div', { class: 'tips-head', text: '⚔️ Chiến đấu và kỹ năng' }),
    el('div', { text: '12 loại vũ khí, mỗi loại một lối đánh riêng:' }),
    el('div', { class: 'help-weapons' }, WEAPON_BASES.map(w)),
    el('div', { text: '⏳ Mỗi đòn có ba nhịp: vung tới, chém, thu về; chỉ nhịp chém mới gây sát thương. Kiếm, giáo, dao găm, song đao, cung và phép có thể lộn né giữa chừng; rìu, búa, đại kiếm phải chém xong mới né được. Giữ [[attack]] để tụ lực, thanh vàng dưới chân đầy là mạnh nhất.' }),
    el('div', { text: `💨 Lộn né ([[dodge]]): khoảng ${DODGE.iframe.toFixed(2).replace('.', ',')} giây đầu không trúng đòn nào. Tốn ${pct(DODGE.stamina)}% thể lực, lộn liên tiếp thì mỗi lần đắt hơn. Né sát lúc bị đánh là Né hoàn hảo: được trả lại nửa thể lực.` }),
    el('div', { text: `🛡️ Đỡ đòn (giữ [[guard]]): chặn đòn từ phía trước, tốn thể lực; hết thể lực thì vỡ thế và choáng. Khiên chắc nhất, dao găm yếu nhất nhưng dễ phản đòn. Giơ lên đúng lúc bị đánh là Phản đòn: không mất máu, quái choáng, nhát kế tiếp mạnh ×${String(PARRY.riposteMult).replace('.', ',')}. Phản hụt thì hở sườn một nhịp.` }),
    el('div', { text: '⚠️ Quái báo trước bằng vệt trên mặt đất, đầy lên là đánh. Vệt cam: đỡ được. Vệt đỏ viền dày: đòn nặng, đỡ vẫn mất máu, nên né hoặc phản đòn. Bước ra khỏi vệt là không trúng.' }),
    el('div', { text: '💫 Thanh vàng mảnh dưới máu quái là thế đứng: đánh cạn thì quái choáng, đòn đang gồng bị ngắt. Búa, rìu, đòn tụ lực phá thế nhanh nhất. Boss vỡ thế chịu thêm 25% sát thương.' }),
    el('div', { text: `🎯 Cung, nỏ: mũi tên bay thẳng theo hướng ngắm, trúng con đầu tiên trên đường. Giữ [[guard]] để ngắm: bắn xa hơn, dễ chí mạng hơn, trúng giữa thân là Điểm yếu ×${String(WEAK_POINT.mult).replace('.', ',')}. Chí mạng: số vàng to, ×${COMBAT.critMult}.` }),
    el('div', { text: `🗡️ Kỹ năng vũ khí ([[art]]): mỗi loại vũ khí một chiêu, không cần học: ${WEAPON_BASES.map((b) => `${EQ_BASES[b].name.toLowerCase()} ${WEAPON_ARTS[b as keyof typeof WEAPON_ARTS]?.name ?? ''}`).join(', ')}.` }),
    el('div', { text: `🧭 Lối đánh từng lớp: ${BASIC_CLASSES.map((c) => { const p = COMBAT_PERKS[c as keyof typeof COMBAT_PERKS]; return p ? `${CLASSES[c].icon} ${CLASSES[c].name}: ${p.name}. ${p.desc}` : ''; }).join(' ')}` }),
    el('div', {
      text: `✨ Kỹ năng ([[skills]]): mỗi lớp bạn đi qua cho thêm kỹ năng và giữ kỹ năng cũ; lớp sau còn nâng mạnh kỹ năng của lớp trước. Học bằng Cuộn kỹ năng 📃 (rơi từ quái, rương, boss; chuột phải trong túi để học). Cuộn trùng đổi thành Mảnh kỹ năng 🧩; mảnh + xu nâng kỹ năng (cấp tối đa theo bậc lớp: ${capTable()}), hoặc đổi lấy cuộn mới ở 🕯️ Tế đàn triệu hồi. Gắn vào ${SKILL_BAR_SIZE} ô ${SKILL_ACTIONS.map(keyOf).join(', ')} (tối đa 1 tuyệt kỹ, từ cấp 60 được 2) rồi bấm phím để dùng; kỹ năng ngắm theo con trỏ chuột hoặc quái dưới chuột.`,
    }),
    el('div', { text: '🔥 Cơ chế riêng: nhiều lớp có một thanh điểm cạnh thanh kỹ năng (nộ, combo, linh hồn…). Đánh, đỡ đòn hay dùng kỹ năng thì đầy lên; điểm đang giữ làm bạn mạnh hơn, một số kỹ năng tiêu điểm để mạnh gấp bội. Ô kỹ năng mờ đi khi chưa đủ điểm.' }),
    el('div', { text: '🐾 Vật triệu hồi: chiếm chỗ (hiện ở thanh dưới cùng, đang dùng / tối đa), tự đánh quái gần bạn; vài kỹ năng gọi về, ra lệnh tấn công hoặc phòng thủ, hay hiến tế chúng.' }),
    el('div', { text: '🌀 Hiệu ứng: độc, chảy máu, bỏng, nguyền mất máu theo thời gian (Thuốc giải 🧴 chữa); choáng, trói, chậm, đóng băng khống chế quái; suy yếu làm quái đánh nhẹ hơn; tàng hình thì quái không thấy bạn. Hiệu ứng trên bạn hiện ở hàng biểu tượng trên thanh kỹ năng, trên quái hiện ở khung mục tiêu.' }),
    el('div', { text: '⭐ Quái Tinh anh (xanh) và Vô địch (cam) mạnh hơn, có thêm đặc tính (nhanh, bọc giáp, hút máu…), cho nhiều XP và đồ hiếm hơn.' }),
  ]);
}

/** Classes, attributes and item rarity (RPG overhaul 2026-12-18). */
function classTips(): HTMLElement {
  return el('div', { class: 'tips tips-classes' }, [
    el('div', { class: 'tips-head', text: '🧙 Lớp nhân vật, chỉ số, độ hiếm' }),
    el('div', {
      text: `✨ Thức tỉnh: bạn bắt đầu là Người sống sót (chưa có lớp, vẫn đánh và thu thập bình thường). Lên cấp ${AWAKEN_LEVEL}, bấm nút Thức tỉnh (hoặc bảng [[character]]) để chọn một lớp cơ bản: ${BASIC_CLASSES.map((c) => `${CLASSES[c].icon} ${CLASSES[c].name}`).join(', ')}. Mỗi nhân vật chỉ thức tỉnh một lần.`,
    }),
    el('div', {
      text: `🏅 Bậc lớp (${TIER_IDS.join(' ')}): vòng quay lúc thức tỉnh cho bậc, giữ mãi. Bậc là tiềm năng: thêm chỉ số, nội tại mạnh hơn, kỹ năng nâng cao hơn, thông thạo nhanh hơn, đặc tính riêng từ bậc S. Bậc khác với cấp nhân vật (XP) và giai đoạn lớp (tiến hóa).`,
    }),
    el('div', {
      text: `🧬 Tiến hóa (🌳 Cây lớp, mở từ bảng [[character]]): ${([2, 3, 4] as const).map((s) => `cấp ${STAGE_LEVEL[s]} ${STAGE_NAMES[s].toLowerCase()}`).join(', ')}; mỗi lần chọn một nhánh và không quay lại được. Cần đủ cấp, 📖 thông thạo, một thử thách của lớp, Cuộn tiến hóa 📜 và nguyên liệu. Lớp mới giữ mọi kỹ năng, nội tại và bậc của lớp cũ. Cây lớp cho xem trước mọi nhánh; vài lớp ẩn chỉ có câu gợi ý. Cuộn tiến hóa rơi từ rương, ổ quái, boss, hoặc đổi từ 🧩 Mảnh kỹ năng ở 🕯️ Tế đàn triệu hồi.`,
    }),
    el('div', {
      text: `🌟 Danh hiệu: ở cấp ${STAGE_LEVEL[5]} và ${STAGE_LEVEL[6]} (hoặc cấp ${STAGE_LEVEL[4]} nếu nhánh không có lớp mới) bạn giữ nguyên lớp và chọn một danh hiệu kèm một sức mạnh riêng.`,
    }),
    el('div', { text: `🎡 Thiên phú có bậc F → SSS (${TIER_IDS.join(' ')}), chia 9 nhánh (chiến đấu, thu thập, chiến lợi phẩm, sinh tồn, chế tạo, thám hiểm, trồng trọt, buôn bán, nhà cửa; mỗi nhánh một thẻ trong bảng [[talents]]). Vòng quay lúc thức tỉnh cho một thiên phú ở đúng bậc lớp của bạn. Mỗi cấp lên được ${ESSENCE_PER_LEVEL} ✨ tinh hoa để học thiên phú mới hoặc nâng bậc (tới ${TALENT_ESSENCE_CAP}); tẩy miễn phí, hoàn lại tinh hoa.` }),
    el('div', { text: `📊 5 chỉ số: ${ATTR_IDS.map((a) => `${ATTR_INFO[a].icon} ${ATTR_INFO[a].name} (${ATTR_INFO[a].desc.toLowerCase()})`).join('; ')}. Mỗi cấp +${ATTR_POINTS_PER_LEVEL} điểm (từ cấp ${ATTR_SOFT_LEVEL + 1}: +${ATTR_POINTS_PER_HIGH_LEVEL}) để cộng ở bảng Nhân vật ([[character]]); đặt lại miễn phí.` }),
    el('div', { text: `🎖️ Cấp tối đa ${MAX_LEVEL}. Các mốc có danh hiệu, quà và quyền lợi: ${MILESTONES.filter((m) => m.level >= 20).map((m) => `${m.icon} cấp ${m.level} ${m.title} (${m.perk.toLowerCase()})`).join('; ')}.` }),
    el('div', { text: '👾 Quái có cấp (Lv trên bảng tên) theo ngày, vùng và ổ quái: vùng xa nhà và ổ nguy hiểm có quái cấp cao hơn, cho nhiều XP và nguyên liệu tốt hơn. Xem cấp của ổ ở thẻ địa điểm trên bản đồ ([[map]]).' }),
    el('div', { text: `💎 Vũ khí và trang bị có độ hiếm: ${RARITY_IDS.map((r) => RARITIES[r].name).join(' → ')}. Càng hiếm càng mạnh và càng nhiều chỉ số phụ. Đá rèn 💠 đổi lại chỉ số phụ (ở 🔮 Bàn phù phép).` }),
    el('div', { text: `🔤 Chữ hạng ở góc ô đồ là độ hiếm: ${RARITY_IDS.map((r) => `${RARITIES[r].name} ${RARITIES[r].grade}`).join(', ')}. Số T1–T10 ở góc kia là bậc đồ (chất liệu). Kiếm bậc thấp hạng SSS và kiếm bậc cao hạng F là hai thứ khác nhau.` }),
  ]);
}

/** The equipment and smithing section of the help card (shared/equipment.ts, smithing.ts, 2026-12-21). */
function gearTips(): HTMLElement {
  const slots = EQ_PARTS.map((p) => EQ_PART_INFO[p].name).join(', ');
  const tiers = EQ_TIER_IDS.map((t) => el('span', { class: 'tier-chip', style: `--c:${EQ_TIERS[t].color}`, title: `Mặc / cầm từ cấp ${EQ_TIERS[t].level}, rèn từ cấp thợ rèn ${EQ_TIERS[t].smith}` }, [`${t} ${EQ_TIERS[t].name} · cấp ${EQ_TIERS[t].level}`]));
  const quality = (Object.keys(QUALITIES) as unknown as Quality[]).map((q) => QUALITIES[q].name).join(' → ');
  const lo = eqSetBonus(1);
  const hi = eqSetBonus(10);
  return el('div', { class: 'tips tips-gear' }, [
    el('div', { class: 'tips-head', text: '🛡️ Trang bị và rèn đồ' }),
    el('div', { text: `Vũ khí cầm trên thanh công cụ. ${EQ_PARTS.length} ô mặc trong Túi đồ ([[inventory]]): ${slots}. Chuột phải để mặc; bấm ô đang mặc để tháo. Áo khoác giữ ấm, chống mưa.` }),
    el('div', { text: '⛑️ Mũ: thêm thủ và máu, tính vào bộ cùng áo giáp, găng, giày. Rèn ở ⚒️ Lò rèn.' }),
    el('div', { text: `🎒 Túi đeo: không có chỉ số, thêm ${bagSlots(1)} ô túi đồ (bậc 1) tới ${bagSlots(10)} ô (bậc 10), ô thêm có dấu 🎒. Muốn tháo túi thì dọn hết các ô đó. May ở ✂️ Xưởng may.` }),
    el('div', { text: `🤺 Song đao: vũ khí cận chiến hai tay, mỗi đòn trúng chém thêm một nhát ×${String(DUAL_SECOND).replace('.', ',')}. Rèn ở ⚒️ Lò rèn.` }),
    el('div', { text: 'Mỗi món có 4 thứ riêng: bậc (chất liệu, cần đủ cấp nhân vật), độ hiếm (màu viền, chỉ số phụ), chất lượng (tay nghề lúc rèn) và cấp nâng (+1 đến +5).' }),
    el('div', { class: 'tier-chips' }, tiers),
    el('div', { text: `🛡 Thủ: giảm sát thương nhận từ quái (thủ 50 giảm ${pct(1 - gearDefMult(50))}%, thủ 100 giảm ${pct(1 - gearDefMult(100))}%). Mặc mũ, áo giáp, găng và giày cùng bậc được thưởng bộ: từ +${lo.atk}% công, +${lo.def} thủ (bậc 1) tới +${hi.atk}% công, +${hi.def} thủ (bậc 10).` }),
    el('div', { text: '⚒ Rèn: bấm [[interact]] ở công trình làm ra món đó (xem phần Chế tạo). Công trình cấp nào làm được đồ tới bậc đó. Đi khỏi công trình, thoát game hoặc bấm Hủy giữa chừng thì được trả lại đủ nguyên liệu.' }),
    el('div', { text: `🔨 Cấp thợ rèn (tối đa ${SMITH_MAX}) tăng khi rèn, nấu và sửa đồ. Cấp càng cao hơn yêu cầu của món thì chất lượng càng tốt: ${quality}.` }),
    el('div', { text: `📐 Đồ từ bậc ${PLAN_MIN_TIER} cần bản vẽ (mỗi nhóm đồ và mỗi bậc một bản): ${EQ_TIER_IDS.filter((t) => PLAN_SOURCES[t]).map((t) => `bậc ${t}: ${PLAN_SOURCES[t]!.toLowerCase()}`).join('; ')}.` }),
    el('div', { text: `💔 Độ bền: vũ khí mòn khi đánh trúng, giáp và khiên mòn khi bị đánh. Còn dưới ${pct(DUR_WARN)}% thì có cảnh báo trên màn hình. Về 0 là hỏng: không còn tác dụng nhưng không mất. Sửa ở công trình làm ra món đó (thẻ Nâng cấp & sửa đồ, tốn nguyên liệu) hoặc nhờ thợ rèn trong thị trấn (xu).` }),
    el('div', { text: `👨‍🔧 Thợ rèn NPC ([[interact]]): sửa đồ bằng xu, rèn thuê tới bậc ${NPC_SMITH_MAX_TIER} khi bạn mang nguyên liệu, và nâng cấp đồ.` }),
    el('div', { text: `⬆️ Nâng cấp +1 đến +${ITEM_MAX_LEVEL}: mỗi cấp +${pct(GEAR_LEVEL_BONUS)}% chỉ số gốc. Giữ nguyên độ hiếm, chất lượng và chỉ số phụ.` }),
    el('div', { text: '🤝 Giao dịch ([[players]]) giữ nguyên mọi thứ của món đồ; Chợ chỉ nhận đồ thường chưa nâng cấp. 💀 Chết là mất hết (chế độ chết vĩnh viễn, mặc định bật): cả đồ mang theo, kho, công trình và nhà; chỉ giữ tài khoản.' }),
  ]);
}

/** Where things are made (shared/stations.ts, 2026-12-21). */
function stationTips(): HTMLElement {
  return el('div', { class: 'tips tips-stations' }, [
    el('div', { class: 'tips-head', text: '🛠️ Chế tạo' }),
    el('div', { text: `Mọi món đồ đều làm ở công trình. Dựng công trình ở bảng Xây dựng ([[build]]), đứng trong ${STATION_RANGE} ô rồi bấm [[interact]] để mở. Dùng được công trình của bạn và của người cùng thị trấn.` }),
    ...CRAFT_STATIONS.map((s) => el('div', { text: `${STATIONS[s].icon} ${STATIONS[s].name} (tối đa cấp ${STATIONS[s].maxLevel}): ${STATIONS[s].desc}` })),
    el('div', { text: '⬆️ Nâng cấp công trình ngay trong bảng của nó để mở thêm công thức. Không biết món nào làm ở đâu: mở [[build]], thẻ Làm ở đâu?.' }),
  ]);
}

/** World zones, gates, waystones, hazards, wards (rework phase 5, shared/zones.ts). */
function zoneTips(): HTMLElement {
  const ring = ZONE_ORDER.filter((z) => z !== 'start').map((z) => `${ZONES[z].icon} ${ZONES[z].name} ${ZONES[z].min}–${ZONES[z].max}`);
  const hz = (Object.keys(HAZARDS) as HazardKind[]).filter((k) => k !== 'none').map((k) => {
    const h = HAZARDS[k];
    const w = h.ward ? ITEMS[h.ward] : null;
    return `${h.icon} ${h.name}${w ? ` (chặn: ${w.icon ?? ''} ${w.name ?? h.ward})` : ''}`;
  });
  return el('div', { class: 'tips tips-zones' }, [
    el('div', { class: 'tips-head', text: '🗺️ Vùng đất' }),
    el('div', { text: `🌲 Thế giới chia 10 vùng. Bạn bắt đầu ở ${ZONES.start.name} (cấp ${ZONES.start.min}–${ZONES.start.max}) giữa bản đồ. Xung quanh là 8 vùng, càng ra xa càng mạnh: ${ring.join(', ')}. Bản đồ ([[map]]) có ranh giới và cấp của từng vùng.` }),
    el('div', { text: '⛩️ Mỗi vùng được núi hoặc nước bao quanh, chỉ vào được qua Cổng vùng. Cổng sáng xanh là bạn đủ cấp để đi qua, đỏ là chưa đủ. Quái không bao giờ qua cổng, nên quái mạnh ở yên trong vùng của nó.' }),
    el('div', { text: `🗿 Cột dịch chuyển: mỗi vùng một cột, gần tiền đồn 🏕️ của vùng. Đứng cạnh (${WAYSTONE_RANGE} ô) bấm [[interact]] để kết nối (cần đủ cấp vào vùng). Ở một cột đã kết nối, bấm [[interact]] để dịch chuyển tới cột đã kết nối khác, tốn ${waystoneCost('greenwood')}–${waystoneCost('celestial')} xu tùy nơi đến. Không dịch chuyển được khi vừa đánh nhau.` }),
    el('div', { text: `⚠️ Mỗi vùng có một hiểm họa riêng: ${hz.join(', ')}. Biểu tượng hiểm họa hiện dưới thanh máu: đỏ là chưa có thuốc chặn, xanh kèm đồng hồ là đang được chặn (${Math.round(WARD_SEC / 60)} phút mỗi bình). Thuốc chặn làm ở ⚗️ Phòng giả kim từ nguyên liệu của vùng, hoặc mua ở tiền đồn.` }),
    el('div', { text: '🌑 Vùng Đất Bóng Tối luôn tối như đêm: chỉ thấy vài ô quanh mình nếu không có đuốc, lửa trại hay Thuốc soi sáng. 🔥 Dung nham đốt máu rất nhanh khi đứng lên. ☠️ Bùn đầm làm chậm và gây độc.' }),
    el('div', { text: '💎 Mỗi vùng có một loại tài nguyên riêng (gỗ lõi, quặng bạc, nhựa đầm, mảnh băng, đá mặt trời, ngọc trai, đá vỏ chai, mảnh hư không, mảnh sao) cần cho đồ bậc cao, và một chúa vùng 👑 canh hang riêng. ⚓ Bến thuyền ở Bờ Biển Vực Thẳm đưa ra Quần Đảo Thiên Không.' }),
  ]);
}

/** Layers, peoples, reputation, water, gods (layers.ts, races.ts, factions.ts, underwater.ts, gods.ts). */
function peopleTips(): HTMLElement {
  const layers = LAYER_ORDER.filter((l) => l !== 'surface').map((l) => `${LAYERS[l].icon} ${LAYERS[l].name}`);
  const best = REP_RANKS.reduce((a, b) => (b.price < a.price ? b : a));
  return el('div', { class: 'tips tips-peoples' }, [
    el('div', { class: 'tips-head', text: '🌍 Các tầng, các tộc và các vị thần' }),
    el('div', { text: `🕳️ Ngoài mặt đất còn ${layers.length} tầng: ${layers.join(', ')}. Lên xuống bằng thang máy, thang dây, cửa hang, cổng… trên bản đồ: đứng gần bấm [[interact]]. Bản đồ ([[map]]) có nút đổi tầng; mũi tên dẫn đường tự chỉ tới lối đi gần nhất khi nơi cần tới ở tầng khác.` }),
    el('div', { text: `🧬 Có ${PLAYABLE_RACES.length} tộc để chọn lúc tạo nhân vật. Mỗi tộc có một năng khiếu nhỏ và danh tiếng ban đầu khác nhau; tộc nào cũng vào được mọi thành phố, học được mọi lớp.` }),
    el('div', { text: `🏰 Mỗi vương quốc nhớ việc bạn làm. Nhiệm vụ, hạ chúa vùng, giữ làng, buôn bán, quà tặng làm tăng danh tiếng; giúp một bên có thể mất lòng bên đối địch. Danh tiếng cao mua rẻ hơn (tới ${pct(1 - best.price)}%) và mua được hàng riêng; danh tiếng quá thấp thì lính gác mời ra khỏi thành. Sứ giả 🕊️ ngoài cổng nhận cống phẩm để làm hòa. Xem ở bảng Các tộc (phím [[peoples]]).` }),
    el('div', { text: '🌊 Dưới biển có thanh hơi thở. Vòm khí, túi khí và bình khí làm đầy lại; hết hơi thì mất máu dần. Người cá và vài tộc khác nhịn thở lâu hơn.' }),
    el('div', { text: '🛐 Thờ một vị thần ở đền thờ. Làm việc thần thích thì được ân sủng, đủ ân sủng thì nhận thử thách và phước lành (bảng Đức tin: phím [[faith]], dùng phước lành: phím [[bless]]).' }),
  ]);
}

/** The dungeon section of the help card. */
function dungeonTips(): HTMLElement {
  const lord = MONSTERS.dungeon_lord;
  const first = dungeonBossReward(1, 0);
  const last = dungeonBossReward(DUNGEON_FLOORS, 0);
  const chanceFrom = pct(dungeonBossReward(1, 0).gearChance);
  const chanceTo = pct(dungeonBossReward(DUNGEON_FLOORS - 1, 0).gearChance);
  return el('div', { class: 'tips tips-dungeon' }, [
    el('div', { class: 'tips-head', text: '⛓ Hầm ngục' }),
    el('div', {
      text: `🌀 Dọn xong một ổ quái là mở Cổng hầm ngục ở cửa ổ, mãi mãi (cổng admin mở thử chỉ ${Math.round(DUNGEON_GATE_SEC / 60)} phút). Hầm của ổ càng nguy hiểm càng mạnh. Đứng gần cổng bấm [[interact]] để vào; vào tầng 1 hoặc tầng sâu nhất đã có người tới.`,
    }),
    el('div', {
      text: `⬇️ Hầm ngục có ${DUNGEON_FLOORS} tầng, mỗi tầng có quái và một ${lord.name} canh cầu thang. Hạ nó thì cầu thang mở cho mọi người: đến cầu thang bấm [[interact]] để xuống. Tầng ${DUNGEON_FLOORS} là boss cuối.`,
    }),
    el('div', { text: '👥 Nhiều người vào chung một hầm ngục, cùng tầng thì thấy nhau. Quái đã chết không sống lại. Càng xuống sâu quái càng mạnh.' }),
    el('div', {
      text: `🎁 Mỗi con quái trong hầm: thêm XP theo tầng, thêm xu và đôi khi rơi ${ITEMS.relic.icon} ${ITEMS.relic.name.toLowerCase()} (để làm trang bị).`,
    }),
    el('div', {
      text:
        `👑 ${lord.name}: ai góp từ ${pct(DUNGEON_LOOT_MIN_SHARE)}% sát thương được xu, ${ITEMS.relic.icon}, XP ` +
        `(tầng 1: ${first.coins} xu, ${first.relics} ${ITEMS.relic.icon}, ${first.xp} XP … tầng ${DUNGEON_FLOORS}: ${last.coins} xu, ${last.relics} ${ITEMS.relic.icon}, ${last.xp} XP), ` +
        `và ${chanceFrom}–${chanceTo}% cơ hội rơi một món trang bị (bậc theo cấp của tầng và cấp của bạn). ` +
        `Boss tầng ${DUNGEON_FLOORS} chắc chắn rơi một món trang bị bậc tốt nhất của tầng. Ổ quái càng nguy hiểm, thưởng càng nhiều.`,
    }),
    el('div', { text: '🚪 Rời hầm ngục bất cứ lúc nào ([[interact]] ở cổng ra hoặc nút trên màn hình): về lại chỗ cổng. 💀 Chết trong hầm cũng mất hết như ở ngoài (chế độ chết vĩnh viễn).' }),
    el('div', {
      text: '🏚️ Trong hầm ngục: không thu thập, không uống nước, không xây, không chế tạo. Khi ở trong hầm bạn không canh nhà: quái đêm không đến phá căn cứ của bạn.',
    }),
    el('div', { text: '⌛ Cổng đóng sau thời gian trên: ai đang ở trong vẫn chơi tiếp được, nhưng không ai vào thêm. Rời game thì về lại chỗ cổng.' }),
  ]);
}

export class HelpPanel extends Panel {
  /** Tip whose numbers depend on the day (hunters per trip). */
  private readonly earlyTip = el('div');
  private day = -1;
  private readonly offBindings: () => void;

  destroy(): void {
    this.offBindings();
  }

  constructor(
    onClose: () => void,
    logout: () => void,
    private readonly getDay: () => number,
    openChangelog?: () => void,
  ) {
    super('❓ Hướng dẫn', 'panel-help', onClose);
    const table = el('div', { class: 'help-table' });
    const fill = (): void => table.replaceChildren(...controls().flatMap(([key, desc]) => [el('kbd', { text: key }), el('span', { text: desc })]));
    fill();
    this.offBindings = onBindings(fill);
    this.body.append(
      table,
      el('div', { class: 'tips' }, [
        el('div', {
          text: `🪓 Ai cũng được phát miễn phí ${ITEMS.stone_axe.icon} ${ITEMS.stone_axe.name} và ${ITEMS.stone_pickaxe.icon} ${ITEMS.stone_pickaxe.name}. Giữ [[interact]] cạnh cây, đá, bụi để thu thập: dụng cụ chỉ cần nằm trong túi, không phải cầm trên tay. Đánh quái không bao giờ chặt nhầm cây.`,
        }),
        el('div', {
          text: `⚡ Thể lực hồi đầy sau khoảng ${Math.round(STAMINA_FULL_REGEN_SEC / 60)} phút; ăn hoặc uống nước để hồi nhanh: bấm số ô đồ ăn hay bình nước ${ITEMS.water.icon} trên thanh công cụ, hoặc [[interact]] khi đứng sát hồ.`,
        }),
        el('div', {
          text: `🏠 Nhà: tới cửa bấm [[interact]] để vào. Bên trong có kho và giường; bàn chế tạo, lò rèn, rương, nội thất đều đặt trong nhà ([[build]]). Nút 🏠 Quản lý: nâng cấp nhà để có thêm phòng và tầng, sửa nhà, mời khách. Quanh nhà ${HOME_CLAIM_RADIUS} ô là đất riêng của bạn (và thành của bạn): người khác không xây được ở đó. Tường, bẫy, giếng, luống đất… xây ngoài trời ở đâu cũng được (trừ trong làng, trại, cửa ổ quái và đất riêng của người khác), tối đa ${BUILD_LIMIT} công trình.`,
        }),
        el('div', { text: '🧱 Xây dựng ([[build]]): chọn món rồi bấm chuột để đặt; trong nhà bấm [[repair]] để xoay, ✋ Dời đồ đạc để sắp xếp lại, X để thu lại. Tường và cửa chặn quái, cửa cho người đi qua. Đuốc chiếu sáng. Đứng gần công trình của mình bấm [[repair]] để sửa.' }),
        el('div', {
          text: `🌙 Ban đêm quái kéo tới căn cứ, càng về sau càng đông. Chúng đập nhà, tường, cửa của bạn: mỗi con đập khoảng ${RAID_BUILDING_HITS} đòn rồi bỏ đi. Nhà còn dưới 40% máu mà có người bên trong thì quái vào nhà. Sửa bằng [[repair]]. Mũi tên đỏ ⚔ ở mép màn hình chỉ hướng quái đang tới.`,
        }),
        el('div', {
          text: `🏹 Cung và nỏ bắn xa, mỗi phát tốn 1 mũi tên ${ITEMS.arrow.icon} (chế ở ${STATIONS.workbench.icon} ${STATIONS.workbench.name}); trượng, đũa, ma thư bắn phép không cần đạn. Đứng sau tường bắn ra để thủ nhà.`,
        }),
        el('div', { text: '⚠ Biểu tượng cảnh báo hiện dưới đồng hồ ở giữa trên màn hình (quái đánh nhà, vùng nguy hiểm…): rê chuột hoặc chạm vào để xem chi tiết. Cảnh báo sinh tồn nguy hiểm (khát, đói, rét, kiệt sức, nhiễm trùng) ở lại tới khi hết. Viền đỏ mờ quanh màn hình nghĩa là đang nguy hiểm.' }),
        el('div', { text: '🖥️ Màn hình: góc trên trái là máu, thể lực và đói, khát, mệt (thanh nhỏ, đổi màu khi thấp; ▾ để hiện số); dưới đó là nhiệm vụ đang làm (▾ mở chi tiết, ✕ ẩn). Giữa trên là đồng hồ: bấm để xem trời tối sau bao lâu, thời tiết, người online. Thông báo hiện dưới ☰; lỗi ngắn hiện ngay trên thanh công cụ. Dòng [phím] … ở dưới cho biết bấm [[interact]] lúc này sẽ làm gì. Đang đánh nhau, xây, chế tạo hay nói chuyện thì HUD tự gọn lại.' }),
        el('div', { text: '🗺️ Bản đồ ([[map]]) chỉ hiện những chỗ bạn hoặc người cùng thành đã đi qua. Đi tới gần một địa điểm (làng, mỏ, tàn tích…) là khám phá nó. Quái khác nhau theo vùng: rừng, núi, sông, đồng cỏ, thành phố hoang, vùng hoang dã.' }),
        el('div', {
          text: `👨‍🌾 NPC ở các khu định cư: bấm [[interact]] để nói chuyện, nhận nhiệm vụ phụ (tối đa ${QUEST_MAX_ACTIVE} cùng lúc), trả nhiệm vụ, chữa thương, mua bản đồ vùng, rèn đồ. ❗ trên đầu là có nhiệm vụ mới, ❓ là có nhiệm vụ để trả.`,
        }),
        el('div', {
          text: `💞 Quan hệ ([[social]]): trò chuyện mỗi ngày (+${REL_GAIN.talk}), hỏi chuyện mới (+${REL_GAIN.topic}), tặng mỗi ngày một món (món rất thích +${GIFT_POINTS.love}, không thích −${-GIFT_POINTS.dislike}), làm nhiệm vụ cho họ (+${REL_GAIN.quest}), băng bó khi họ bị thương (+${REL_GAIN.help}). Các mức: ${REL_LEVELS.map((l) => `${l.icon} ${l.name}${l.at ? ` ${l.at}` : ''}`).join(' → ')}. Càng thân càng được giảm giá (tới ${Math.round(REL_LEVELS[REL_LEVELS.length - 1].discount * 100)}%), được mượn xưởng miễn phí, nghe tin về chỗ ẩn và nhận quà nhỏ.`,
        }),
        el('div', {
          text: `💗 Hẹn hò: từ ${REL_LEVELS[3].name}, trao ${ITEMS[CONFESS_ITEM].icon} ${ITEMS[CONFESS_ITEM].name} để thổ lộ (chỉ với một người; có người không tìm người yêu). Cứ ${DATE_EVERY_DAYS} ngày hẹn hò một lần: mỗi cảnh chọn một câu trả lời (phím 1–3), hợp tính cách của họ thì thân nhanh hơn. ${REL_LEVELS[4].name} và đã ${PROMISE_DATES} buổi hẹn thì trao ${ITEMS[PROMISE_ITEM].icon} ${ITEMS[PROMISE_ITEM].name}.`,
        }),
        el('div', {
          text: `🌉 Cầu gãy (dấu X đỏ trên bản đồ): đứng sát bấm [[interact]] để sửa (${Object.entries(BRIDGE_REPAIR_COST).map(([k, n]) => `${n} ${ITEMS[k as keyof typeof ITEMS]?.name.toLowerCase() ?? k}`).join(', ')}). ⛵ Thuyền (đóng ở 🪑 Xưởng mộc khi có bản thiết kế) để qua sông, ra đảo. 🗝️ Thẻ từ mở cửa phòng thí nghiệm.`,
        }),
        el('div', { text: '📜 Ghi chép: tờ giấy rải rác trên bản đồ kể chuyện thế giới cũ. Đọc rồi thì xem lại ở Nhật ký ([[journal]]).' }),
        // Rework phase 6 (agent C): elements, weak / resist, behaviors, bestiary.
        el('div', { text: '📖 Nguyên tố: đòn đánh mang nguyên tố (⚔️ vật lý, 🔥 lửa, ❄️ băng, ⚡ sét, ✨ thánh, 🌑 bóng tối, ☠️ độc, 🍃 tự nhiên). Rê chuột lên quái để xem điểm yếu (yếu ×1,5: nhận thêm) và kháng (×0,5: nhận ít đi, miễn: không mất máu). Số sát thương có ▲ là trúng điểm yếu, ▼ là bị kháng.' }),
        el('div', { text: '🐾 Mỗi loại quái có nét riêng: trung lập (chỉ đánh khi bị chọc), chữa cho đồng loại (hạ nó trước), tách đôi khi chết, đào đất (ụ đất, chưa đánh được), húc lao (vạch đỏ: tránh sang bên), đi theo bầy, tự hồi máu (đốt lửa để chặn), khiên phía trước (đánh sau lưng), ăn trộm xu. Quái ✨ hiếm được báo trong chat. Sổ quái ([[bestiary]]) ghi lại mọi loại bạn đã gặp.' }),
        this.earlyTip,
        el('div', {
          text: `👹 Ổ quái: mỗi ổ có độ nguy hiểm (💀 1–5) và mục tiêu riêng (phá lõi ổ, đập trứng, phá cột tà thuật, hạ Chúa ổ). Bấm [[interact]] ở cửa ổ để vào. Dọn xong thì ổ không bao giờ mọc lại; ai góp từ ${pct(LAIR_REWARD_MIN_SHARE)}% sức được rương thưởng riêng ở cửa ổ ([[interact]] để nhận), và cổng hầm ngục ở đó mở mãi mãi.`,
        }),
        el('div', { text: '🧭 Mỗi vùng có tài nguyên riêng (rừng nhiều gỗ, núi nhiều đá và quặng, đồng cỏ nhiều sợi): thiếu gì thì giao dịch với người khác ([[players]]), đổi ở Chợ ([[market]]), hoặc mua của 💰 thương nhân ([[shop]] khi đứng gần): mỗi thương nhân bán đồ của vùng mình, hàng về dần theo thời gian.' }),
        el('div', {
          text: '🤝 Giao dịch ([[players]]): mời người đang online, ở đâu trên bản đồ cũng được. Mỗi bên chọn đồ đưa ra; giao dịch chỉ xong khi cả hai cùng bấm Sẵn sàng (đổi gì cũng phải bấm lại). Đồ đã nâng cấp giữ nguyên cấp.',
        }),
        el('div', {
          text: `🚩 Tổ đội ([[players]], thẻ Tổ đội): rủ tối đa ${PARTY_MAX - 1} người. Cùng bản đồ và cách nhau dưới ${PARTY_RANGE} ô thì chia XP (2 người mỗi người ${pct(partyXpShare(2))}, đủ ${PARTY_MAX} người mỗi người ${pct(partyXpShare(PARTY_MAX))}) và quái hạ được tính nhiệm vụ cho mọi người. Đồng đội hiện ở khung bên trái, trên bản đồ và mũi tên ở mép màn hình; kênh chat Tổ đội (Tab khi đang nhập). Trưởng nhóm chọn cách chia đồ và nhận nhiệm vụ nhóm: cả nhóm cùng góp, ai góp đủ phần thì được thưởng (tối đa ${PARTY_QUEST_PER_DAY} lần mỗi ngày).`,
        }),
        el('div', { text: '👥 Chia sẻ: mở công trình của bạn ([[interact]]) để chọn ai được dùng nó: theo quyền nhà, chỉ mình bạn, thêm tổ đội, mọi người, hoặc khách riêng theo tên. Giường và mọi món trong nhà: 🏠 Quản lý, thẻ Khách. Công trình có 🔒 là chủ chưa chia sẻ với bạn; có 🤝 là bạn được dùng chung. Người dùng chung không dỡ hay dời được đồ của bạn.' }),
        el('div', { text: '🤝 Góp nguyên liệu: nhà và công trình chế tạo có quỹ cho cấp kế tiếp. Ai được dùng thì góp được (trong công trình, hoặc nút 🤝 Góp khi ở trong nhà người khác) và được ít XP; đồ đã góp không lấy lại được. Khi nâng cấp, quỹ được dùng trước.' }),
        el('div', { text: '⬆️ Nâng cấp công cụ, vũ khí, trang bị ở công trình làm ra món đó ([[interact]], thẻ Nâng cấp & sửa đồ) hoặc ở thợ rèn: tối đa +5, mỗi cấp mạnh thêm.' }),
        el('div', { text: '🛠️ Rìu, cuốc và áo khoác mỗi loại chỉ chế tạo một lần: đã có thì chỉ nâng cấp được. Vũ khí, giáp, trang sức rèn bao nhiêu cũng được.' }),
        el('div', { text: '🧰 Rương báu giấu khắp bản đồ, chỉ hiện khi đến thật gần. Bấm [[interact]] để mở.' }),
        el('div', { text: '🩸 Đêm trăng máu: quái kéo đến căn cứ 3 đợt, hãy cùng thành phòng thủ.' }),
        el('div', {
          text:
            `👹 Boss rất trâu và có kỹ năng: ${MONSTERS.nest_lord.name} (${MONSTERS.nest_lord.maxHp} máu) và ${MONSTERS.guardian.name} (${MONSTERS.guardian.maxHp} máu) ` +
            'đập đất quanh mình, lao tới chỗ bạn đứng, Hộ vệ còn ném đá. Vùng tròn đỏ hiện trước khi đòn rơi: chạy ra khỏi vòng đỏ. ' +
            'Dưới nửa máu boss gọi quân, gần chết thì cuồng nộ (nhanh hơn). Kéo boss đi quá xa thì nó về hang và hồi máu nhanh. Nên đi đánh cùng nhau.',
        }),
      ]),
      stationTips(),
      survivalTips(),
      classTips(),
      combatTips(),
      gearTips(),
      dungeonTips(),
      zoneTips(),
      peopleTips(),
      el('div', { class: 'help-footer' }, [
        openChangelog ? el('button', { class: 'btn btn-small', text: '📰 Có gì mới', onclick: openChangelog }) : null,
        el('button', { class: 'btn btn-small btn-ghost', text: 'Đăng xuất', onclick: logout }),
      ]),
    );
    this.refresh(true);
  }

  override refresh(force = false): void {
    const day = Math.max(1, Math.floor(this.getDay()));
    if (!force && day === this.day) return;
    this.day = day;
    const hunters = HUNTERS_PER_TRIP_BASE + Math.min(day, EARLY_DAYS);
    this.earlyTip.textContent =
      `☠ Ngày 1–${EARLY_DAYS}: đi xa nhà quá ${SAFE_RADIUS} ô (vòng đỏ) thì có tối đa ${hunters} con quái săn kéo đến, và quái gần đó đuổi theo bạn. ` +
      'Chạy về trong vòng đỏ là chúng bỏ đi (ban đêm thì chúng đập căn cứ). Từ ngày 3 đi đâu cũng được.';
  }
}
