/** "Kể về vùng này": real facts of the zone (zones.ts, bestiary.ts, monster data), told by turns, framed by the settlement and the personality. */
import {
  ELEMENTS, ELEMENT_INFO, HAZARDS, ITEMS, MONSTERS, NODES, START_FAUNA, ZONES, ZONE_BOSS_KIND, ZONE_FAUNA,
  type Element, type FaunaEntry, type HazardKind, type MonsterKind, type ZoneId,
} from '../../../shared/index';
import type { Line, LineCtx } from '../npcLines';
import { atHome, folkTalk, forFolk, rulerTalk } from './race';
import { face, line, pick, type ByTrait } from './voice';

const INTRO: Record<string, string[]> = {
  town: ['{loc} là thị trấn lớn nhất còn sáng đèn ở {zone}.', 'Ở {loc} nghề gì cũng có người làm, cần gì cứ đi một vòng mà hỏi.'],
  village: ['{loc} nhỏ thôi, nhưng nhà nào cũng mở cửa cho khách.', 'Làng này sống được nhờ ruộng, giếng và mấy bức rào.'],
  camp: ['{loc} chỉ có mấy chiếc lều, nhưng đêm nào cũng có người canh.', 'Trại này dựng tạm thôi, thế mà tạm đã lâu lắm rồi.'],
  outpost: ['{loc} là chỗ đèn sáng cuối cùng trước khi vào sâu trong vùng.', 'Người ta dựng {loc} để ai đi {zone} cũng có đường lui.'],
  dock: ['{loc} là chỗ thuyền ghé, nước lặng nhất quanh đây.', 'Đứng ở {loc} thì gió đổi chiều là biết ngay.'],
  capital: ['{loc} là kinh thành, ai đi xa mấy rồi cũng muốn ghé một lần.', 'Ở {loc} có chợ, có xưởng, có cung điện. Đi hết một vòng là mỏi chân đấy.'],
  shrine: ['{loc} dựng từ thời các vị thần còn hay ghé xuống.', 'Người ta tới {loc} để hỏi, rồi thường tự trả lời được trên đường về.'],
  radio_tower: ['Từ tháp này nhìn được gần hết vùng, sóng cũng đi xa nhất.', 'Người ta gọi đây là {loc}. {I} gọi là nhà.'],
};

/** What the weakest spot of a monster is (its highest damage multiplier above 1), or null. */
export function weakElement(kind: MonsterKind): Element | null {
  const r = MONSTERS[kind].resist ?? {};
  let best: Element | null = null;
  for (const e of ELEMENTS) if ((r[e] ?? 1) > (best ? r[best]! : 1.05)) best = e;
  return best;
}
const elementName = (e: Element) => ELEMENT_INFO[e].name.toLowerCase();

const HAZARD_TIP: Record<HazardKind, string> = {
  none: 'Vùng này không có gì lạ trong đất trong trời, chỉ cần canh chừng quái và đừng để đói khát.',
  rockfall: 'Đá trên cao hay lở xuống. Thấy vòng đỏ dưới chân là chạy ra khỏi vòng ngay, đừng đứng nhìn.',
  poison: 'Đừng giẫm lên bùn đầm: vừa chậm chân vừa trúng độc.',
  cold: 'Ở đây lạnh thấu xương. Áo lông mùa đông, lửa trại, rồi mới tính chuyện đi xa.',
  heat: 'Ban ngày nắng như thiêu, ban đêm lại rét. Mang nhiều nước vào.',
  storm: 'Bão biển kéo tới thường lắm. Mang áo mưa, thấy trời sầm lại thì tìm mái che.',
  lava: 'Dung nham đốt cháy da trong nháy mắt. Nhìn kỹ chỗ đặt chân.',
  dark: 'Mặt trời không lên ở vùng này. Đứng đâu cũng chỉ thấy vài bước quanh mình.',
  thin_air: 'Trên này không khí loãng, chạy một lúc là hụt hơi, thể lực hồi rất chậm.',
  water: 'Dưới này phải canh hơi thở. Cột bọt khí và trong nhà thì thở được; đồ lặn hay Thuốc thở dưới nước giúp đi xa hơn.',
  corrupt: 'Đất tím ngoài kia ngấm vào người từng chút một. Đừng đứng lâu; đàn thanh tẩy và Nước thánh mới gột được nó.',
};

const TAIL: ByTrait<string[]> = {
  cheerful: ['Nhưng cảnh thì đẹp mê, tin {i} đi!', 'Nghe ghê vậy thôi, đi cẩn thận là vui hết.'],
  gruff: ['Biết thế rồi thì đừng có chết ngu ngốc.', '{I} nói một lần thôi đấy.'],
  shy: ['{U}... đi cẩn thận nhé.', '{I} chỉ nghe người ta kể lại thôi, nhưng chắc là đúng.'],
  calm: ['Hiểu nơi mình đứng thì đỡ sợ hơn nhiều.', 'Cứ đi chậm, nhìn kỹ, vùng này sẽ không làm khó {u}.'],
  playful: ['{I} biết vì {i} thử rồi. Đừng hỏi thử kiểu gì.', 'Có thưởng cho ai quay về đủ tay chân: một tràng vỗ tay của {i}.'],
  stern: ['Nhớ lấy. Người quên thường không quay về.', 'Chuẩn bị trước, đừng trông vào may mắn.'],
  dreamy: ['Vậy mà lúc hoàng hôn, nơi này dịu dàng đến lạ.', 'Đất nào cũng có tâm sự của nó, {u} ạ.'],
  practical: ['Tính kỹ rồi hẵng đi, mỗi chuyến đi hụt là mất một ngày.', 'Biết trước thì đỡ tốn thuốc.'],
};

function facts(c: LineCtx): string[] {
  const z = ZONES[c.zone];
  const list: FaunaEntry[] = c.zone === 'start' ? START_FAUNA : ZONE_FAUNA[c.zone as Exclude<ZoneId, 'start'>];
  const known = list.filter((f) => f.w >= 1);
  const beast = (k: number): string => {
    const f = known[(c.n + k) % known.length]!;
    const weak = weakElement(f.kind);
    const when = f.time === 'night' ? ', ban đêm mới mò ra' : f.time === 'day' ? ', chỉ thấy ban ngày' : '';
    return `${MONSTERS[f.kind].name}${when}${weak ? `, sợ nhất là đòn hệ ${elementName(weak)}` : ''}`;
  };
  const out = [
    `Quái ở {zone} vào khoảng cấp ${z.min} tới ${z.max}.${z.gate ? ` Phải từ cấp ${z.gate} mới bước qua được cổng vùng.` : ' Càng xa nhà, càng gần mép rừng thì chúng càng dữ.'}`,
    `Quanh đây hay gặp ${beast(0)}. Còn có ${beast(1)}.`,
  ];
  const h = HAZARDS[z.hazard];
  out.push(`${HAZARD_TIP[z.hazard]}${h.ward && z.hazard !== 'water' ? ` Uống ${ITEMS[h.ward].name} trước khi đi: phòng giả kim nấu được, thương nhân ở tiền đồn cũng có bán.` : ''}`);
  if (z.boss && c.zone !== 'start') {
    const weak = weakElement(ZONE_BOSS_KIND[c.zone as Exclude<ZoneId, 'start'>]);
    out.push(`Chúa của vùng này là ${z.boss}, ở sâu trong hang của nó${weak ? `. Muốn hạ thì mang đòn hệ ${elementName(weak)}` : ''}, và nên rủ thêm người.`);
  } else out.push('Trong hang phía xa có Hộ vệ cổ đại đang ngủ. Đừng đánh thức nó một mình, nó đập một cái là đất nứt ra.');
  if (z.node && z.material) out.push(`Thứ quý nhất ở đây là ${ITEMS[z.material].name}, lấy từ ${NODES[z.node].name.toLowerCase()}. Đồ bậc cao không có nó thì không rèn được.`);
  else out.push('Muốn lấy quặng thì lên núi, muốn thuốc men, phế liệu thì vào thành phố, mà vào đó phải đi đông người.');
  return out;
}

/** Said only to friends. */
const FRIEND_TIP: Record<string, string> = {
  start: 'Bạn bè thì {i} dặn thêm: ban đêm đứng ngoài đất nhà mình là xác sống bám theo đấy, về trước khi trời tối.',
  ring: 'Bạn bè thì {i} dặn thêm: ghé cột dịch chuyển gần tiền đồn mà chạm vào, lần sau khỏi đi bộ cả ngày.',
};

export function placeLine(c: LineCtx): Line {
  const king = rulerTalk(c);
  if (king && c.n % 2 === 0) return line(c, [king.place], king.face ?? 'neutral');
  const folk = atHome(c) ? folkTalk(c) : null;
  if (folk && c.n % 5 === 4) return line(c, [pick(c, 'folkPlace', folk.place, (c.n / 5 | 0) + 2)]);
  const all = facts(c);
  const fact = all[c.n % all.length]!;
  const tip = c.level >= 2 && c.n % 3 === 0 ? FRIEND_TIP[c.zone === 'start' ? 'start' : 'ring'] : null;
  const intro = c.n % 2 === 0 ? folk ? pick(c, 'folkPlace', folk.place, c.n >> 1) : pick(c, 'intro', INTRO[c.place] ?? INTRO.camp!, c.n >> 1) : null;
  return line(c, [intro, fact, tip ?? pick(c, 'tail', forFolk(c, TAIL[c.persona.trait], c.persona.trait === 'dreamy' ? [0] : []))], face(c));
}
