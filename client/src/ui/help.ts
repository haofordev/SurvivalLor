/** Controls help card (H), with sections on gear (trang bị, shared/gear.ts) and dungeons (hầm ngục, shared/dungeon.ts). */
import {
  ATTACK_SLOW_MULT,
  ATTACK_SLOW_SEC,
  DUNGEON_FLOORS,
  DUNGEON_GATE_SEC,
  DUNGEON_LOOT_MIN_SHARE,
  EARLY_DAYS,
  GEAR_LEVEL_BONUS,
  GEAR_PARTS,
  GEAR_PART_INFO,
  GEAR_SET_BONUS,
  GEAR_TIERS,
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
import { ATTR_IDS, ATTR_INFO, ATTR_POINTS_PER_LEVEL, CLASSES, CLASS_IDS, COMBAT, RARITIES, RARITY_IDS, SKILL_BAR_SIZE, SKILL_KEY_LABELS, SKILL_MAX_LEVEL, ESSENCE_PER_LEVEL, TALENT_ESSENCE_CAP, TIER_IDS, weaponStats } from '../../../shared/index';
import type { GearTier, ItemDef } from '../../../shared/index';
import { el } from '../util/dom';
import './gear.css';
import { Panel } from './panel';

const CONTROLS: [string, string][] = [
  ['W A S D / Mũi tên', 'Di chuyển theo màn hình (W đi lên trên màn hình)'],
  ['Chuột', 'Hướng nhìn, ngắm kỹ năng'],
  ['Con lăn chuột', 'Phóng to / thu nhỏ góc nhìn (không ảnh hưởng lối chơi)'],
  ['Chuột trái', 'Đánh / thu thập (giữ để đánh liên tục) · quái trong tầm luôn được đánh trước cây, đá'],
  ['Space', 'Đánh mục tiêu gần nhất (quái trước)'],
  ['Q · Z · X · V', 'Dùng kỹ năng trên thanh kỹ năng (ngắm theo con trỏ chuột / quái dưới chuột)'],
  ['1 – 6', 'Chọn ô trên thanh công cụ'],
  ['F', 'Dùng vật phẩm đang cầm (ăn, uống, băng bó, học bản thiết kế, dựng lều) · đứng sát hồ: uống nước; cầm 🍶 bình rỗng thì múc nước; cầm 🎣 cần câu thì câu cá'],
  ['I / Tab', 'Túi đồ, trang bị (chuột phải một món để mặc / tháo)'],
  ['O', 'Nhân vật: lớp đã mở (đổi lớp), chỉ số (cộng điểm), sức mạnh, ngoại hình, Cuộn lớp'],
  ['C', 'Chế tạo, nâng cấp công cụ / vũ khí, thẻ 🏗 Xây dựng (tường, cửa, đuốc, bàn chế tạo…)'],
  ['E / Chuột phải', 'Lõi nhà: kho đồ, 💤 ngủ · công trình: lửa trại, bộ lọc, luống đất, giường… · nói chuyện với NPC · mở rương · cổng ổ quái, hầm ngục · sửa cầu'],
  ['R', 'Sửa công trình gần nhất (tường, cửa…) bằng nguyên liệu'],
  ['M', 'Bản đồ lớn: kéo để di chuyển, con lăn / ＋ － để phóng to, bấm một địa điểm để xem thông tin'],
  ['L', 'Sổ nhiệm vụ: cốt truyện, nhiệm vụ phụ của NPC, 📍 xem trên bản đồ'],
  ['N', 'Nhật ký: lời người đi trước, chương truyện'],
  ['T', 'Thiên phú: bậc F → SSS, học và nâng bằng ✨ tinh hoa, Vòng quay khởi đầu'],
  ['J', 'Kỹ năng: nâng cấp bằng 🧩 Mảnh kỹ năng, chế Cuộn kỹ năng, gắn vào ô Q / Z / X / V'],
  ['G', 'Thành (lập thành, mời bạn bè)'],
  ['P', 'Danh sách người chơi, mời giao dịch'],
  ['K', 'Chợ (đổi đồ với người chơi khác)'],
  ['B', 'Mua bán với 💰 thương nhân đứng gần (làng, trại, thị trấn): giá theo hàng còn trong kho'],
  ['Enter', 'Trò chuyện (Tab: đổi kênh Tất cả / Chợ / Thành)'],
  ['/nick <biệt danh>', 'Gõ trong chat để đổi biệt danh (/nick để xóa)'],
  ['H', 'Ẩn / hiện bảng này'],
  ['Esc', 'Đóng bảng'],
];

const pct = (x: number) => Math.round(x * 100);

/** Survival basics (survival 2026-12-18, shared/survival.ts). */
function survivalTips(): HTMLElement {
  return el('div', { class: 'tips tips-survival' }, [
    el('div', { class: 'tips-head', text: '🏕️ Sinh tồn' }),
    el('div', { text: '💧 Khát: nước hồ chưa lọc dễ gây đau bụng; nước biển (mép bản đồ) không uống được. Cầm 🍶 bình rỗng đứng sát hồ bấm F để múc, rồi cho vào Bộ lọc nước (E). Nồi đun, giếng, máy lọc cho nước sạch hơn.' }),
    el('div', { text: '🍖 Thịt, cá, nấm sống dễ gây bệnh và đồ ăn để lâu bị ôi: nấu trên Lửa trại (E vào lửa, cho đồ và chất đốt vào), phơi khô trên Giàn phơi. Món ăn bổ dưỡng cho trạng thái No đủ chất.' }),
    el('div', { text: '🕒 Mỗi chồng đồ ăn có hạn dùng (thanh nhỏ dưới ô). Hết hạn thì cả chồng thành đồ ôi. Gộp chồng: lấy hạn dùng ngắn hơn. Cất trong 🏺 Hũ sành (×0,6), 🧳 Thùng đá (×0,3) hoặc ❄️ Tủ lạnh có điện (×0,05) để lâu hỏng hơn. Đồ ăn, nước, thuốc hồi theo % thanh tối đa; đói và khát luôn tối đa 100.' }),
    el('div', { text: '🥱 Mệt: ngủ ở nhà (E vào nhà → 💤 Ngủ), trên giường, hoặc dựng lều ngoài hoang dã (ban ngày). Mọi người cùng ngủ thì đêm trôi nhanh (trừ trăng máu). Bấm phím bất kỳ để dậy.' }),
    el('div', { text: '🌡️ Thân nhiệt: mưa làm ướt và lạnh, rét đậm, bão rất lạnh, nắng nóng làm khát nhanh. Mặc áo khoác (ô thứ 5 trong Túi đồ), đứng gần lửa trại hoặc Lõi nhà.' }),
    el('div', { text: '🤢 Đau bụng: uống thuốc thảo dược. 🦠 Nhiễm trùng (vết thương chảy máu): thuốc sát trùng. Trạm y tế làm thuốc tốt hơn.' }),
    el('div', { text: '🏗 Công trình (C → 🏗 Công trình): đặt ở đâu cũng được (trừ đất người khác), nhiều loại cần 📘 bản thiết kế (rương báu, ổ quái, hầm ngục, nhiệm vụ, NPC, thương nhân ở thị trấn). Thu lại được, trả đủ nguyên liệu.' }),
    el('div', { text: '🎣 Câu cá: cầm cần câu sát hồ bấm F, đứng yên. 🦌 Nai cho thịt, da, xương. 🌱 Trồng rau trên Luống đất: gieo hạt, tưới nước, bón phân.' }),
  ]);
}

/** Gear pieces of a set in slot order, e.g. "🔪 Dao săn (công +10%) · 🦺 Áo da (thủ +10) · …". */
function setPieces(tier: GearTier): string {
  const defs = (Object.values(ITEMS) as ItemDef[])
    .filter((d) => d.gear?.tier === tier && d.gear.part !== 'cloak')
    .sort((a, b) => GEAR_PARTS.indexOf(a.gear!.part) - GEAR_PARTS.indexOf(b.gear!.part));
  return defs
    .map((d) => {
      const g = d.gear!;
      const st = [g.atk ? `công +${g.atk}%` : '', g.def ? `thủ +${g.def}` : ''].filter(Boolean).join(', ');
      return `${d.icon} ${d.name} (${st})`;
    })
    .join(' · ');
}

/** Weapons, crits and active skills (combat.ts, skills.ts; 2026-12-17). */
function combatTips(): HTMLElement {
  const w = (id: 'stone_sword' | 'spear' | 'guardian_sword' | 'bow') => {
    const s = weaponStats(id);
    return `${ITEMS[id].icon} ${ITEMS[id].name}: ${s.damage} sát thương / ${s.cooldown} giây, tầm ${s.range} ô, chí mạng ${pct(s.crit)}%${s.knockback ? ', đẩy lùi quái' : ''}${s.stamina > 1 ? `, ${s.stamina} ⚡ mỗi đòn` : ''}`;
  };
  return el('div', { class: 'tips tips-combat' }, [
    el('div', { class: 'tips-head', text: '⚔️ Chiến đấu và kỹ năng' }),
    el('div', { text: `${w('stone_sword')} · ${w('spear')} · ${w('guardian_sword')} · ${w('bow')}.` }),
    el('div', { text: `💥 Chí mạng: số vàng to, ×${COMBAT.critMult} sát thương. Mũi tên bay tới mục tiêu mới gây sát thương. Quái gồng một nhịp trước khi đánh: lùi ra kịp là né được.` }),
    el('div', {
      text: `✨ Kỹ năng (J): mỗi lớp có kỹ năng riêng và một tuyệt kỹ, thêm kỹ năng chung. Học bằng Cuộn kỹ năng 📃 (rơi từ quái, rương, boss; F hoặc chuột phải để học). Cuộn trùng đổi thành Mảnh kỹ năng 🧩; mảnh + xu nâng kỹ năng tới cấp ${SKILL_MAX_LEVEL}, hoặc chế cuộn mới. Gắn vào ${SKILL_BAR_SIZE} ô ${SKILL_KEY_LABELS.join(', ')} (tối đa 1 tuyệt kỹ) rồi bấm phím để dùng; kỹ năng ngắm theo con trỏ chuột hoặc quái dưới chuột.`,
    }),
    el('div', { text: '🌀 Hiệu ứng: độc, chảy máu, bỏng mất máu theo thời gian (Thuốc giải 🧴 chữa); choáng, trói, chậm khống chế quái. Hiệu ứng trên bạn hiện ở hàng biểu tượng trên thanh kỹ năng, trên quái hiện ở khung mục tiêu.' }),
    el('div', { text: '⭐ Quái Tinh anh (xanh) và Vô địch (cam) mạnh hơn, có thêm đặc tính (nhanh, bọc giáp, hút máu…), cho nhiều XP và đồ hiếm hơn.' }),
  ]);
}

/** Classes, attributes and item rarity (RPG overhaul 2026-12-18). */
function classTips(): HTMLElement {
  return el('div', { class: 'tips tips-classes' }, [
    el('div', { class: 'tips-head', text: '🧙 Lớp nhân vật, chỉ số, độ hiếm' }),
    el('div', {
      text: `${CLASS_IDS.filter((c) => !CLASSES[c].hidden).length} lớp: ${CLASS_IDS.filter((c) => !CLASSES[c].hidden).map((c) => `${CLASSES[c].icon} ${CLASSES[c].name} (${CLASSES[c].tier})`).join(', ')}, và ${CLASS_IDS.filter((c) => CLASSES[c].hidden).length} lớp bí ẩn ❔. Bạn bắt đầu là Người sống sót (chưa có lớp, vẫn đánh và thu thập bình thường). Nhiệm vụ "Chọn con đường" sau đêm đầu cho một Cuộn lớp 📜 bậc F tự chọn; dùng cuộn (F hoặc chuột phải) để mở khóa lớp. Cuộn lớp khác rơi từ rương báu, Chúa ổ, Chúa hầm ngục, Hộ vệ cổ đại; cuộn Thợ săn, Thợ khai thác có bán ở 💰 thương nhân thị trấn (B khi đứng gần); mua bán, giao dịch được. Lớp bí ẩn không có cuộn: xem lời gợi ý ở bảng Nhân vật (O), làm được thì lớp tự mở. Mở nhiều lớp thì đổi qua lại miễn phí ở bảng O.`,
    }),
    el('div', { text: `🎡 Thiên phú có bậc F → SSS (${TIER_IDS.join(' ')}), chia 9 nhánh (chiến đấu, thu thập, chiến lợi phẩm, sinh tồn, chế tạo, thám hiểm, trồng trọt, buôn bán, nhà cửa; mỗi nhánh một thẻ trong bảng T). Mỗi nhân vật quay Vòng quay thiên phú một lần. Mỗi cấp lên được ${ESSENCE_PER_LEVEL} ✨ tinh hoa để học thiên phú mới hoặc nâng bậc (tới ${TALENT_ESSENCE_CAP}); tẩy miễn phí, hoàn lại tinh hoa.` }),
    el('div', { text: `📊 5 chỉ số: ${ATTR_IDS.map((a) => `${ATTR_INFO[a].icon} ${ATTR_INFO[a].name} (${ATTR_INFO[a].desc.toLowerCase()})`).join('; ')}. Mỗi cấp +${ATTR_POINTS_PER_LEVEL} điểm để cộng ở bảng Nhân vật (O); đặt lại miễn phí.` }),
    el('div', { text: `💎 Vũ khí và trang bị có độ hiếm: ${RARITY_IDS.map((r) => RARITIES[r].name).join(' → ')}. Càng hiếm càng mạnh và càng nhiều chỉ số phụ. Đá rèn 💠 đổi lại chỉ số phụ (gần bàn chế tạo).` }),
  ]);
}

/** The gear section of the help card. */
function gearTips(): HTMLElement {
  const sets = ([1, 2, 3] as GearTier[]).map((t) => `${GEAR_TIERS[t].name} +${GEAR_SET_BONUS[t].atk}/+${GEAR_SET_BONUS[t].def}`).join(', ');
  const slots = GEAR_PARTS.map((p) => GEAR_PART_INFO[p].name).join(', ');
  const nSlots = GEAR_PARTS.length;
  const relic = `${ITEMS.relic.icon} ${ITEMS.relic.name.toLowerCase()}`;
  return el('div', { class: 'tips tips-gear' }, [
    el('div', { class: 'tips-head', text: '🛡️ Trang bị' }),
    el('div', { text: `${nSlots} ô trang bị trong Túi đồ (I): ${slots} (áo khoác giữ ấm, chống mưa, không thuộc bộ nào). Chuột phải một món trong túi để mặc; bấm hoặc chuột phải ô đang mặc để tháo.` }),
    el('div', {
      text:
        `⚔ Công +X%: mọi đòn đánh quái (cả cung) mạnh thêm X%, cộng thêm vào vũ khí đang cầm. ` +
        `🛡 Thủ: giảm sát thương nhận từ quái (thủ 50 giảm ${pct(1 - gearDefMult(50))}%, thủ 100 giảm ${pct(1 - gearDefMult(100))}%). Không ảnh hưởng chặt cây, đập đá.`,
    }),
    el('div', { text: `🟫 ${GEAR_TIERS[1].name}: ${setPieces(1)}. Chế tạo ở đâu cũng được bằng gỗ, đá, sợi, xu.` }),
    el('div', { text: `🔷 ${GEAR_TIERS[2].name}: ${setPieces(2)}. Cần ${relic} (từ boss, ổ quái, hầm ngục), chế tạo gần bàn chế tạo.` }),
    el('div', {
      text: `👑 ${GEAR_TIERS[3].name}: ${setPieces(3)}. Cần nhiều ${relic} hơn, chế tạo gần bàn chế tạo; hoặc rơi từ Chúa hầm ngục các tầng sâu.`,
    }),
    el('div', { text: `✨ Mặc đủ 4 món cùng một bộ được thưởng thêm công / thủ: ${sets}.` }),
    el('div', {
      text:
        `⚒ Nâng cấp trang bị +1 đến +${ITEM_MAX_LEVEL} ở bảng Chế tạo (C), thẻ ⚒ Nâng cấp, gần bàn chế tạo hoặc thợ rèn: mỗi cấp +${pct(GEAR_LEVEL_BONUS)}% công / thủ gốc ` +
        `(${GEAR_TIERS[2].name}, ${GEAR_TIERS[3].name} tốn thêm ${ITEMS.relic.icon}). Nâng được cả món đang mặc.`,
    }),
    el('div', { text: '💀 Chết không mất trang bị. Mỗi món chỉ chế tạo một lần (kể cả món đang mặc). Giao dịch (P) được; Chợ chỉ nhận món chưa nâng cấp.' }),
  ]);
}

/** The dungeon section of the help card. */
function dungeonTips(): HTMLElement {
  const lord = MONSTERS.dungeon_lord;
  const first = dungeonBossReward(1, 0);
  const last = dungeonBossReward(DUNGEON_FLOORS, 0);
  // Floor ranges per gear tier, read from dungeonBossReward.
  const ranges: string[] = [];
  for (let f = 1; f <= DUNGEON_FLOORS; f++) {
    const r = dungeonBossReward(f, 0);
    let to = f;
    while (to < DUNGEON_FLOORS && dungeonBossReward(to + 1, 0).gearTier === r.gearTier) to++;
    ranges.push(`tầng ${f === to ? f : `${f}–${to}`}: ${GEAR_TIERS[r.gearTier].name}`);
    f = to;
  }
  const chanceFrom = pct(dungeonBossReward(1, 0).gearChance);
  const chanceTo = pct(dungeonBossReward(DUNGEON_FLOORS - 1, 0).gearChance);
  return el('div', { class: 'tips tips-dungeon' }, [
    el('div', { class: 'tips-head', text: '⛓ Hầm ngục' }),
    el('div', {
      text: `🌀 Dọn xong một ổ quái là mở Cổng hầm ngục ở cửa ổ, mãi mãi (cổng admin mở thử chỉ ${Math.round(DUNGEON_GATE_SEC / 60)} phút). Hầm của ổ càng nguy hiểm càng mạnh. Đứng gần cổng bấm E để vào; vào tầng 1 hoặc tầng sâu nhất đã có người tới.`,
    }),
    el('div', {
      text: `⬇️ Hầm ngục có ${DUNGEON_FLOORS} tầng, mỗi tầng có quái và một ${lord.name} canh cầu thang. Hạ nó thì cầu thang mở cho mọi người: đến cầu thang bấm E để xuống. Tầng ${DUNGEON_FLOORS} là boss cuối.`,
    }),
    el('div', { text: '👥 Nhiều người vào chung một hầm ngục, cùng tầng thì thấy nhau. Quái đã chết không sống lại. Càng xuống sâu quái càng mạnh.' }),
    el('div', {
      text: `🎁 Mỗi con quái trong hầm: thêm XP theo tầng, thêm xu và đôi khi rơi ${ITEMS.relic.icon} ${ITEMS.relic.name.toLowerCase()} (để làm trang bị).`,
    }),
    el('div', {
      text:
        `👑 ${lord.name}: ai góp từ ${pct(DUNGEON_LOOT_MIN_SHARE)}% sát thương được xu, ${ITEMS.relic.icon}, XP ` +
        `(tầng 1: ${first.coins} xu, ${first.relics} ${ITEMS.relic.icon}, ${first.xp} XP … tầng ${DUNGEON_FLOORS}: ${last.coins} xu, ${last.relics} ${ITEMS.relic.icon}, ${last.xp} XP), ` +
        `và ${chanceFrom}–${chanceTo}% cơ hội rơi một món trang bị (${ranges.join(', ')}). ` +
        `Boss tầng ${DUNGEON_FLOORS} chắc chắn rơi một món ${GEAR_TIERS[last.gearTier].name}. Ổ quái càng nguy hiểm, thưởng càng nhiều.`,
    }),
    el('div', { text: '🚪 Rời hầm ngục bất cứ lúc nào (E ở cổng ra hoặc nút trên màn hình): về lại chỗ cổng. Chết trong hầm thì hồi sinh ở nhà, không mất đồ.' }),
    el('div', {
      text: '🏚️ Trong hầm ngục: không thu thập, không uống nước, không xây, chỉ chế tạo đồ không cần trạm. Khi ở trong hầm bạn không canh nhà: quái đêm không đến phá căn cứ của bạn.',
    }),
    el('div', { text: '⌛ Cổng đóng sau thời gian trên: ai đang ở trong vẫn chơi tiếp được, nhưng không ai vào thêm. Rời game thì về lại chỗ cổng.' }),
  ]);
}

export class HelpPanel extends Panel {
  /** Tip whose numbers depend on the day (hunters per trip). */
  private readonly earlyTip = el('div');
  private day = -1;

  constructor(
    onClose: () => void,
    logout: () => void,
    private readonly getDay: () => number,
    openChangelog?: () => void,
  ) {
    super('❓ Hướng dẫn', 'panel-help', onClose);
    const table = el('div', { class: 'help-table' });
    for (const [key, desc] of CONTROLS) table.append(el('kbd', { text: key }), el('span', { text: desc }));
    const bow = ITEMS.bow;
    this.body.append(
      table,
      el('div', { class: 'tips' }, [
        el('div', {
          text: `🪓 Ai cũng được phát miễn phí ${ITEMS.stone_axe.icon} ${ITEMS.stone_axe.name} và ${ITEMS.stone_pickaxe.icon} ${ITEMS.stone_pickaxe.name}. Tay không (hay cầm vũ khí) không chặt cây, đập đá được: cầm rìu để chặt cây, cuốc để đập đá. Bụi cây hái bằng gì cũng được.`,
        }),
        el('div', {
          text: `🏃 Vừa đánh xong thì chạy chậm lại một nhịp (${ATTACK_SLOW_SEC} giây còn ${pct(ATTACK_SLOW_MULT)}% tốc độ): đánh rồi chạy không còn dễ.`,
        }),
        el('div', {
          text: `⚡ Thể lực hồi đầy sau khoảng ${Math.round(STAMINA_FULL_REGEN_SEC / 60)} phút; ăn hoặc uống nước để hồi nhanh: F khi cầm đồ ăn hoặc bình nước ${ITEMS.water.icon}, hoặc F khi đứng sát hồ.`,
        }),
        el('div', {
          text: `🏠 Lõi nhà: nơi hồi sinh, kho đồ, ngủ. Quanh lõi ${HOME_CLAIM_RADIUS} ô là đất riêng của bạn (và thành của bạn): người khác không xây được ở đó. Ngoài ra bạn tự xây ở đâu cũng được (trừ trong làng, trại, cửa ổ quái và đất riêng của người khác), tối đa ${BUILD_LIMIT} công trình.`,
        }),
        el('div', { text: '🧱 Xây dựng (C → 🏗 Xây dựng): chọn công trình rồi bấm chuột để đặt. Tường và cửa chặn quái, cửa cho người đi qua. Đuốc chiếu sáng; bàn chế tạo, lửa trại là trạm chế tạo (phải đứng gần mới chế được đồ cần trạm). Đứng gần công trình của mình bấm R để sửa.' }),
        el('div', {
          text: `🌙 Ban đêm quái kéo tới căn cứ, càng về sau càng đông. Chúng đập tường, cửa của bạn: mỗi con đập khoảng ${RAID_BUILDING_HITS} đòn rồi bỏ đi. Sửa công trình bằng R. Mũi tên đỏ ⚔ ở mép màn hình chỉ hướng quái đang tới.`,
        }),
        el('div', {
          text: `🏹 Cung ${bow.icon}: ${bow.damage ?? 0} sát thương mỗi phát, xa ${bow.ranged?.range ?? 0} ô, mỗi phát tốn 1 mũi tên ${ITEMS.arrow.icon} (chế tạo ở C). Đứng sau tường bắn ra để thủ nhà.`,
        }),
        el('div', { text: '⚠ Biểu tượng cảnh báo hiện ở góc trên màn hình (quái đánh nhà, vùng nguy hiểm, đói, khát…): rê chuột hoặc chạm vào để xem chi tiết. Viền đỏ mờ quanh màn hình nghĩa là đang nguy hiểm.' }),
        el('div', { text: '🗺️ Bản đồ (M) chỉ hiện những chỗ bạn hoặc người cùng thành đã đi qua. Đi tới gần một địa điểm (làng, mỏ, tàn tích…) là khám phá nó. Quái khác nhau theo vùng: rừng, núi, sông, đồng cỏ, thành phố hoang, vùng hoang dã.' }),
        el('div', {
          text: `👨‍🌾 NPC ở các khu định cư: bấm E để nói chuyện, nhận nhiệm vụ phụ (tối đa ${QUEST_MAX_ACTIVE} cùng lúc), trả nhiệm vụ, chữa thương, mua bản đồ vùng, rèn đồ. ❗ trên đầu là có nhiệm vụ mới, ❓ là có nhiệm vụ để trả.`,
        }),
        el('div', {
          text: `🌉 Cầu gãy (dấu X đỏ trên bản đồ): đứng sát bấm E để sửa (${Object.entries(BRIDGE_REPAIR_COST).map(([k, n]) => `${n} ${ITEMS[k as keyof typeof ITEMS]?.name.toLowerCase() ?? k}`).join(', ')}). ⛵ Thuyền (chế tạo khi có bản thiết kế) để qua sông, ra đảo. 🗝️ Thẻ từ mở cửa phòng thí nghiệm.`,
        }),
        el('div', { text: '📜 Ghi chép: tờ giấy rải rác trên bản đồ kể chuyện thế giới cũ. Đọc rồi thì xem lại ở Nhật ký (N).' }),
        this.earlyTip,
        el('div', {
          text: `👹 Ổ quái: mỗi ổ có độ nguy hiểm (💀 1–5) và mục tiêu riêng (phá lõi ổ, đập trứng, phá cột tà thuật, hạ Chúa ổ). Bấm E ở cửa ổ để vào. Dọn xong thì ổ không bao giờ mọc lại; ai góp từ ${pct(LAIR_REWARD_MIN_SHARE)}% sức được rương thưởng riêng ở cửa ổ (E để nhận), và cổng hầm ngục ở đó mở mãi mãi.`,
        }),
        el('div', { text: '🧭 Mỗi vùng có tài nguyên riêng (rừng nhiều gỗ, núi nhiều đá và quặng, đồng cỏ nhiều sợi): thiếu gì thì giao dịch với người khác (P), đổi ở Chợ (K), hoặc mua của 💰 thương nhân (B khi đứng gần): mỗi thương nhân bán đồ của vùng mình, hàng về dần theo thời gian.' }),
        el('div', {
          text: '🤝 Giao dịch (P): mời người đang online, ở đâu trên bản đồ cũng được. Mỗi bên chọn đồ đưa ra; giao dịch chỉ xong khi cả hai cùng bấm Sẵn sàng (đổi gì cũng phải bấm lại). Đồ đã nâng cấp giữ nguyên cấp.',
        }),
        el('div', { text: '⚒ Nâng cấp công cụ, vũ khí trong bảng Chế tạo (C) khi đứng gần bàn chế tạo hoặc thợ rèn: tối đa +5, mỗi cấp mạnh thêm.' }),
        el('div', { text: '🛠️ Công cụ, vũ khí mỗi loại chỉ chế tạo một lần: đã có (trong túi hoặc kho nhà) thì chỉ nâng cấp được.' }),
        el('div', { text: '🧰 Rương báu giấu khắp bản đồ, chỉ hiện khi đến thật gần. Bấm E để mở.' }),
        el('div', { text: '🩸 Đêm trăng máu: quái kéo đến căn cứ 3 đợt, hãy cùng thành phòng thủ.' }),
        el('div', {
          text:
            `👹 Boss rất trâu và có kỹ năng: ${MONSTERS.nest_lord.name} (${MONSTERS.nest_lord.maxHp} máu) và ${MONSTERS.guardian.name} (${MONSTERS.guardian.maxHp} máu) ` +
            'đập đất quanh mình, lao tới chỗ bạn đứng, Hộ vệ còn ném đá. Vùng tròn đỏ hiện trước khi đòn rơi: chạy ra khỏi vòng đỏ. ' +
            'Dưới nửa máu boss gọi quân, gần chết thì cuồng nộ (nhanh hơn). Kéo boss đi quá xa thì nó về hang và hồi máu nhanh. Nên đi đánh cùng nhau.',
        }),
      ]),
      survivalTips(),
      classTips(),
      combatTips(),
      gearTips(),
      dungeonTips(),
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
      `☠ Ngày 1–${EARLY_DAYS}: đi xa Lõi nhà quá ${SAFE_RADIUS} ô (vòng đỏ) thì có tối đa ${hunters} con quái săn kéo đến, và quái gần đó đuổi theo bạn. ` +
      'Chạy về trong vòng đỏ là chúng bỏ đi (ban đêm thì chúng đập căn cứ). Từ ngày 3 đi đâu cũng được.';
  }
}
