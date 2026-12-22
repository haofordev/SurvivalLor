/**
 * Personal requests (rework phase 7, shared/npcSocial.ts): what an NPC only asks of someone they know (QuestDef.minRel).
 * Pure and deterministic. Ids "pq_<npc>_<k>" do not use the q<n> counter, so adding them never shifts older quests and a world
 * saved without them gets the missing ones at load (quests.ts).
 * - First (relationship 1–2): bring something of the trade; in the ring zones the zone's own material.
 * - Second, for 3 of 4 NPCs (relationship 2–3): visit a hidden place nearby, or hunt a monster of the zone.
 *   The celestial islands only hunt: their other places are across the water.
 */
import {
  MONSTERS, START_FAUNA, ZONES, ZONE_FAUNA, npcHash, npcPersona, questLevel, xpLevelMult, zoneAt, zonedMap,
  type ItemId, type NpcRole, type QuestDef, type QuestKind, type ZoneId,
} from '../../shared/index';
import type { Atlas } from './atlasTypes';
import { directionText } from './explore';
import { fill } from './lines/voice';
import { KIND_MULT, NO_VISIT, TEMPLATE_RANGE } from './quests';
import { itemLabel } from './util';

/** Material asked for in a ring zone. */
export const PERSONAL_MATERIAL = 8;
/** One NPC in this many has no second request. */
const SECOND_SKIP = 4;

interface RoleAsk {
  /** Start zone: what they ask for, and why ({what} = "10 Gỗ"). */
  bring: [ItemId, number, string][];
  /** Ring zones: why they want the zone's material. */
  need: string;
  /** Why the monsters must go ({mob}, {n}); why they think of that place ({place}, {dir}). */
  hunt: string;
  visit: string;
  /** Thanks for the second request, besides coins and XP. */
  gift: [ItemId, number];
}
const ASKS: Record<NpcRole, RoleAsk> = {
  trader: {
    bring: [['cloth', 6, 'Có đứa nhỏ hỏi mua cái áo mà không đủ tiền. {I} muốn may cho nó, chỉ thiếu {what}.'], ['hide', 5, '{I} hứa với một bà cụ tấm lót lưng cho ghế. Mang giúp {i} {what} nhé.']],
    need: 'Có một khách quen đã đặt cọc món này từ lâu, {i} không muốn thất hứa. {I} cần {what}.', hunt: 'Lũ {mob} phá mất hai chuyến hàng của {i}. Hạ {n} con thì đường mới đi được.',
    visit: 'Chuyến xe cuối của bạn {i} mất dấu quanh {place}, {dir}. {U} ghé xem có còn gì không, rồi kể cho {i}.', gift: ['old_map', 1],
  },
  quest: {
    bring: [['bandage', 4, 'Người {i} nhờ việc hay về với vết xước. {I} muốn có sẵn {what} để đưa họ trước khi đi.'], ['cooked_meat', 6, 'Mấy người chạy việc về là đói lả. Nhờ {u} mang {what}, {i} đãi họ một bữa.']],
    need: 'Việc này {i} không ghi lên bảng, vì là việc của riêng {i}. {I} cần {what} để trả một món nợ ơn nghĩa.', hunt: 'Có người nhận việc của {i} rồi bị lũ {mob} làm bị thương. {I} áy náy mãi. Hạ {n} con giúp {i}.',
    visit: '{I} từng nhờ một người tới {place}, {dir}, và người đó chưa quay về. {U} tới đó nhìn giúp {i} một lần.', gift: ['medicine', 1],
  },
  medic: {
    bring: [['herb', 12, 'Tủ thuốc sắp cạn mà {i} không dám nói với ai. {U} kiếm giúp {i} {what} nhé.'], ['water', 6, 'Rửa vết thương tốn nước sạch lắm. Mang giúp {i} {what}.']],
    need: 'Có một bài thuốc cổ dùng tới thứ này, {i} muốn thử cho một người bệnh lâu năm. {I} cần {what}.', hunt: 'Tuần này {i} băng cho ba người, đều là vết do {mob}. Chữa mãi không bằng chặn trước: hạ {n} con giúp {i}.',
    visit: 'Nghe nói ở {place}, {dir}, từng có một trạm cứu thương. {U} tới xem còn ai cần giúp không.', gift: ['medicine', 2],
  },
  smith: {
    bring: [['charcoal', 12, '{I} đang rèn một món cho riêng mình, không ghi vào sổ. Thiếu {what} để giữ lửa.'], ['copper_ore', 8, '{I} muốn đúc một cái chuông nhỏ treo trước cửa. Kiếm cho {i} {what}.']],
    need: 'Thầy {i} từng rèn bằng thứ này đúng một lần, {i} muốn thử theo. Mang cho {i} {what}.', hunt: 'Lũ {mob} chặn mất lối {i} hay đi nhặt quặng. Hạ {n} con đi, {i} trả công tử tế.',
    visit: 'Ở {place}, {dir}, nghe đâu có cái đe cũ của một người thợ giỏi. Tới xem nó còn không, về bảo {i}.', gift: ['iron_ingot', 3],
  },
  scout: {
    bring: [['dried_meat', 5, '{I} sắp đi một chuyến dài mà không muốn ai lo. Kiếm giúp {i} {what} mang theo.'], ['arrow', 20, 'Ống tên của {i} trống rồi mà mai đã phải đi. Cho {i} xin {what} nhé.']],
    need: '{I} rải thứ này dọc đường để đánh dấu lối về cho người đi lạc. Mang cho {i} {what}.', hunt: '{I} theo dấu lũ {mob} mấy hôm rồi, chúng ngày càng tới gần. Hạ {n} con trước khi quá muộn.',
    visit: '{I} thấy {place} từ xa, {dir}, nhưng chưa vào được. {U} vào thay {i}, rồi tả thật kỹ nhé.', gift: ['old_map', 1],
  },
  radio: {
    bring: [['copper_wire', 4, 'Dây ăng ten đứt, {i} nối tạm bằng dây phơi. Có {what} thì {i} mới nghe rõ được.'], ['herb_tea', 2, 'Đêm nay {i} phải thức. Có {what} thì {i} đỡ gục xuống bàn máy.']],
    need: '{I} nghĩ thứ này giúp sóng đi xa hơn. Nghe điên nhỉ? Cứ mang cho {i} {what}.', hunt: 'Lũ {mob} cứ làm nhiễu tiếng trong máy, đêm nào cũng lảng vảng. Hạ {n} con cho {i} yên tai.',
    visit: 'Có một tiếng tách rất đều vọng về từ {place}, {dir}. Tới đó xem là cái gì giúp {i}.', gift: ['electronic_parts', 2],
  },
  elder: {
    bring: [['baked_potato', 4, 'Tự nhiên {i} thèm khoai nướng như hồi còn bé. Mang cho {i} {what} nhé.'], ['carrot', 8, '{I} muốn nấu nồi súp cho lũ trẻ như mẹ {i} từng nấu. Cần {what}.']],
    need: 'Hồi trẻ {i} hứa mang thứ này về cho một người. Muộn còn hơn không: {what} thôi.', hunt: 'Lũ {mob} quanh quẩn gần chỗ người già trẻ nhỏ hay ngồi. Hạ {n} con cho {i} yên lòng.',
    visit: 'Ngày xưa {i} có một kỷ niệm ở {place}, {dir}. Chân {i} yếu rồi, {u} tới đó nhìn thay {i} nhé.', gift: ['relic', 1],
  },
  guard: {
    bring: [['iron_ore', 8, 'Lính mới mà giáo đã cùn. {I} muốn đánh lại cho người ta, cần {what}.'], ['bandage', 5, 'Túi cứu thương của tổ gác trống trơn mà {i} chưa dám báo. Có {what} là đủ.']],
    need: '{I} muốn gắn thứ này lên cổng để người đi xa thấy đường về. Mang cho {i} {what}.', hunt: 'Bạn gác cũ của {i} ngã xuống vì lũ {mob}. {I} không rời cổng được, nên nhờ {u}: {n} con.',
    visit: 'Chốt gác đầu tiên của {i} ở gần {place}, {dir}. {U} tới xem nó còn đứng đó không.', gift: ['potion_health', 2],
  },
  hunter: {
    bring: [['hide', 6, '{I} đang khâu tấm chăn cho mùa rét, còn thiếu {what}.'], ['bone', 10, '{I} khắc còi gọi thú bằng xương, làm cho mấy đứa nhỏ. Kiếm cho {i} {what}.']],
    need: 'Người săn già dạy {i} treo thứ này lên cung để cầu may. {I} cần {what}, đủ cho cả nhóm.', hunt: 'Có con đầu đàn trong lũ {mob} né được mọi bẫy của {i}. Hạ {n} con, thế nào cũng trúng nó.',
    visit: 'Dấu chân lạ dẫn về phía {place}, {dir}, rồi biến mất. {U} tới xem là con gì giúp {i}.', gift: ['arrow', 40],
  },
  farmer: {
    bring: [['fertilizer', 4, 'Luống đất cuối vườn bạc màu rồi mà {i} không nỡ bỏ. Có {what} thì cứu được.'], ['herb_seed', 4, '{I} muốn trồng một luống thuốc cho mọi người mà giấu, để ai cũng bất ngờ. Cần {what}.']],
    need: 'Nghe nói chôn thứ này dưới gốc thì cây sống lâu. {I} muốn thử với một cây non: {what}.', hunt: 'Lũ {mob} giẫm nát mất nửa vườn của {i}. Hạ {n} con cho chúng biết đường mà tránh.',
    visit: 'Cha {i} kể ở {place}, {dir}, từng có mảnh đất tốt nhất vùng. Tới xem đất còn màu không nhé.', gift: ['carrot_seed', 6],
  },
  engineer: {
    bring: [['scrap_metal', 8, '{I} làm cái quạt gió cho phòng bệnh, chưa khoe ai đâu. Thiếu {what} thôi.'], ['copper_wire', 4, '{I} đang nối đèn cho lối đi tối nhất ở {loc}. Kiếm cho {i} {what}.']],
    need: 'Thứ này chịu lực kỳ lạ lắm, {i} muốn thử làm một cái khớp nối. Cho {i} {what}.', hunt: 'Lũ {mob} cứ cọ vào trụ chống {i} mới dựng. Hạ {n} con trước khi nó đổ.',
    visit: 'Bản vẽ cũ của {i} ghi có máy móc bỏ lại ở {place}, {dir}. {U} tới xem còn nguyên không.', gift: ['electronic_parts', 2],
  },
  innkeeper: {
    bring: [['potato', 8, 'Tối nay có đoàn khách mà kho chỉ còn hành. Cứu {i} với, cần {what}.'], ['berries', 20, '{I} muốn làm bánh mừng sinh nhật một vị khách già không còn ai thân. Cần {what}.']],
    need: 'Có vị khách trọ hay kể về thứ này mà mắt đỏ hoe. {I} muốn tặng người ấy {what}.', hunt: 'Khách bảo nghe tiếng {mob} suốt đêm, không ai ngủ nổi. Hạ {n} con giúp quán của {i}.',
    visit: 'Vị khách trước để quên chìa khóa, bảo nhà ở gần {place}, {dir}. {U} tới xem còn ai đợi không.', gift: ['hunter_stew', 1],
  },
  carpenter: {
    bring: [['wood', 30, '{I} đang đóng một cái nôi cho nhà sắp có em bé. Gỗ phải khô, phải thẳng: {what}.'], ['fiber', 15, 'Cái võng ở quảng trường đứt rồi mà ai cũng nhớ nó. {I} đan lại, cần {what}.']],
    need: '{I} muốn khảm thứ này lên một chiếc hộp nhạc, làm mãi chưa xong. Cho {i} {what}.', hunt: 'Lũ {mob} làm {i} không dám vào chỗ có gỗ tốt nữa. Hạ {n} con, {i} lại đi được.',
    visit: 'Thầy {i} từng dựng một mái nhà ở {place}, {dir}. {U} tới xem mái ấy còn đứng không.', gift: ['heartwood', 2],
  },
  alchemist: {
    bring: [['mushroom', 8, '{I} muốn nấu một bình ngủ ngon cho người gác đêm bị mất ngủ. Cần {what}.'], ['venom_sac', 2, 'Có một lọ thuốc giải {i} nợ người ta từ năm ngoái. Kiếm cho {i} {what}, nhẹ tay thôi nhé.']],
    need: 'Hòa thứ này vào nước, nó đổi màu theo ánh trăng. {I} cần {what} để hiểu vì sao.', hunt: 'Lũ {mob} giẫm nát hết chỗ {i} hái thuốc. Hạ {n} con giúp {i} giữ lại luống cuối cùng.',
    visit: 'Sách cũ ghi có một loài hoa chỉ mọc quanh {place}, {dir}. {U} tới xem có thật không nhé.', gift: ['potion_health', 2],
  },
  cook: {
    bring: [['fish_raw', 5, 'Món canh gia truyền nhà {i} cần cá tươi. {I} muốn nấu lại nó một lần cho đúng vị: {what}.'], ['carrot', 10, 'Bọn trẻ chê rau. {I} có cách làm chúng ăn hết, chỉ cần {what}.']],
    need: 'Đừng cười: {i} nghe nói thứ này làm nồi canh thơm hơn. Cho {i} {what} để thử.', hunt: 'Lũ {mob} đánh hơi thấy bếp của {i}, đêm nào cũng rình. Hạ {n} con cho {i} nấu yên.',
    visit: 'Có người kể ở {place}, {dir}, từng có một quán ăn ngon nhất vùng. Tới xem còn sót công thức nào không.', gift: ['hunter_stew', 1],
  },
  instructor: {
    bring: [['fiber', 15, 'Hình nộm tập bung hết ruột. {I} tự khâu lại, chỉ cần {what}.'], ['bandage', 4, 'Học trò của {i} giấu vết thương vì sợ bị mắng. {I} muốn để sẵn {what} ở góc sân.']],
    need: 'Ai xong khóa học của {i} cũng được một mặt dây làm từ thứ này. {I} hết rồi, cần {what}.', hunt: 'Đây là bài tập, mà cũng là việc {i} nhờ thật lòng: hạ {n} {mob}. Để ý hơi thở của mình.',
    visit: 'Thầy cũ của {i} hay ngồi một mình ở {place}, {dir}. {U} tới đó một lần, rồi kể {i} nghe {u} thấy gì.', gift: ['skill_fragment', 4],
  },
  explorer: {
    bring: [['cloth', 6, 'Cái lều của {i} thủng ba lỗ, một lỗ do {i} tự làm. Vá lại thì cần {what}.'], ['charcoal', 8, '{I} hết than để vẽ bản đồ. Có {what} là vẽ được cả mùa.']],
    need: 'Mỗi nơi đi qua {i} giữ lại một món. Vùng này {i} chưa có gì: cho {i} {what}, {i} làm cả bộ.', hunt: 'Trên bản đồ của {i} có một góc trống, vì lũ {mob} không cho {i} lại gần. Hạ {n} con nhé.',
    visit: 'Góc bản đồ này ghi {place}, {dir}, kèm dấu hỏi. {I} ghét dấu hỏi. {U} tới xóa nó giúp {i}.', gift: ['old_map', 1],
  },
  captain: {
    bring: [['cloth', 8, 'Buồm rách rồi mà {i} cứ bảo khách là gió to. Vá lại cần {what}.'], ['wood', 25, 'Đáy thuyền có chỗ mục, {i} chưa nói cho ai biết. Mang gấp cho {i} {what}.']],
    need: 'Dân đi thuyền treo thứ này ở mũi để nhớ đất liền. {I} muốn treo cho cả đội: {what}.', hunt: 'Lũ {mob} hay mò tới bến, khách không dám lên thuyền. Hạ {n} con giúp {i}.',
    visit: 'Đêm nọ {i} thấy ánh đèn chớp từ {place}, {dir}. {U} tới xem ai đang gọi thuyền.', gift: ['smoked_fish', 4],
  },
  enchanter: {
    bring: [['bone_dust', 4, '{I} khắc bùa bình an cho người gác đêm, không lấy tiền. Mực thì cần {what}.'], ['charcoal', 10, '{I} vẽ lại vòng phép bị mưa rửa trôi. Cho {i} {what}.']],
    need: 'Thứ này biết hát, chỉ là khẽ quá thôi. {I} cần {what} để nghe cho rõ.', hunt: 'Bùa canh của {i} rung suốt, mà lần nào cũng là lũ {mob}. Hạ {n} con cho nó yên.',
    visit: 'Kim phép của {i} cứ chỉ về {place}, {dir}. {U} tới đó xem có gì đang gọi nó.', gift: ['mana_crystal', 1],
  },
  summoner: {
    bring: [['bone', 12, '{I} xếp lại nơi an nghỉ cho những linh hồn không tên. Cần {what}.'], ['herb', 8, 'Khói thảo dược giúp các linh hồn ngủ yên. Mang cho {i} {what} nhé.']],
    need: 'Có một linh hồn nhờ {i} tìm thứ này, nó nhớ quê. {I} cần {what} để đưa nó về.', hunt: 'Lũ {mob} làm các linh hồn quanh đây hoảng sợ. Hạ {n} con giúp chúng, và giúp {i}.',
    visit: 'Đêm qua có tiếng thì thầm nhắc tới {place}, {dir}. {U} tới đó, chỉ cần đứng yên một lúc thôi.', gift: ['skill_fragment', 3],
  },
};

export function personalQuests(atlas: Atlas, seed: number, w = 0, h = 0): QuestDef[] {
  const zoned = zonedMap(w, h);
  const out: QuestDef[] = [];
  for (const n of atlas.npcs) {
    const loc = atlas.locationById.get(n.loc);
    if (!loc) continue;
    const ask = ASKS[n.role];
    const zone: ZoneId = zoned ? zoneAt(n.x, n.y, w, h) : 'start';
    const z = ZONES[zone];
    const roll = npcHash(`${seed}|${n.id}|personal`);
    const lv = zone === 'start' ? undefined : Math.round((z.min + z.max) / 2);
    const say = (minRel: number, text: string, more: Record<string, string>) =>
      fill(
        { player: 'bạn', npc: n, persona: npcPersona(n), level: minRel, locName: loc.name, zone, place: loc.kind, night: false, hour: 12, day: 1, weather: 'clear', since: 0, n: 0 },
        text, more,
      );
    /** `base`: danger 1..5 in the start zone; elsewhere it follows the zone's level. */
    const add = (k: number, kind: QuestKind, base: number, q: Pick<QuestDef, 'title' | 'text' | 'count' | 'minRel'> & Partial<QuestDef>, items?: QuestDef['reward']['items']) => {
      const d = Math.max(1, Math.min(5, lv ? Math.round(lv / 20) : base));
      const m = KIND_MULT[kind] * xpLevelMult(lv ?? questLevel(d));
      out.push({ id: `pq_${n.id}_${k}`, giver: n.id, kind, ...q, reward: { xp: Math.round((50 + 45 * d) * m), coins: Math.round((10 + 12 * d) * m), ...(items ? { items } : {}) } });
    };

    const first = 1 + (roll % 2);
    const [item, count, why] = z.material ? ([z.material, PERSONAL_MATERIAL, ask.need] as const) : ask.bring[(roll >>> 3) % ask.bring.length]!;
    add(1, 'bring', 1, { title: `Lời nhờ của ${n.name}`, text: say(first, why, { what: itemLabel(item, count) }), item, count, minRel: first });

    if ((roll >>> 5) % SECOND_SKIP === 0) continue;
    const second = first + 1;
    const gift = { [ask.gift[0]]: ask.gift[1] };
    const far = (l: { x: number; y: number }) => Math.hypot(l.x - loc.x, l.y - loc.y);
    const places = zone === 'celestial' ? [] : atlas.locations
      .filter((l) => l.hidden && l.id !== loc.id && l.kind !== 'zone_boss' && !NO_VISIT.has(l.kind) && far(l) <= TEMPLATE_RANGE && (!zoned || zoneAt(l.x + 0.5, l.y + 0.5, w, h) === zone))
      .sort((a, b) => far(a) - far(b))
      .slice(0, 4);
    if (places.length && (roll >>> 8) % 2 === 0) {
      const p = places[(roll >>> 9) % places.length]!;
      add(2, 'visit', p.danger, { title: `${n.name}: nơi còn bỏ ngỏ`, text: say(second, ask.visit, { place: p.name, dir: directionText(loc.x, loc.y, p.x, p.y) }), target: p.id, count: 1, minRel: second }, gift);
    } else {
      const fauna = (zone === 'start' ? START_FAUNA : ZONE_FAUNA[zone]).filter((f) => f.w >= 1 && !f.time);
      const mob = fauna[(roll >>> 11) % fauna.length]!.kind;
      const kills = 5 + ((roll >>> 14) % 4);
      const name = MONSTERS[mob].name;
      add(2, 'kill', 2, { title: `${n.name}: chuyện lũ ${name.toLowerCase()}`, text: say(second, ask.hunt, { mob: name.toLowerCase(), n: String(kills) }), monster: mob, count: kills, minRel: second, ...(zoned ? { zone } : {}) }, gift);
    }
  }
  return out;
}
