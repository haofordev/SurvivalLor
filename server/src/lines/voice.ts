/**
 * The voice of an NPC line (rework phase 7): address terms by age and relationship, placeholders, stable picking.
 *
 * Placeholders in every text table: {i} {I} = how the NPC calls itself (lower / capital), {u} {U} = how it calls the
 * player, {p} = the player's name, {npc} = the NPC's name, {given} = without the honorific, {loc} = the settlement, {zone} = the zone, {spot} {view} =
 * a corner of this kind of settlement and what one sees there (dates), {item} = an item name.
 * The player's gender is unknown, so nothing may call them anh / chị; elders say cháu, then con.
 */
import { ZONES, npcHash, type NpcMood, type NpcTrait, type ZoneId } from '../../../shared/index';
import type { Line, LineCtx } from '../npcLines';
import { folkNames, folkOf, folkTerms, rulerOf } from './raceVoice';
import { RULERS } from './raceRulers';

export type ByTrait<T> = Record<NpcTrait, T>;

/** Self and player terms. A couple are equals: mình / bạn. */
export function address(c: LineCtx): { i: string; u: string } {
  const { ageGroup, gender } = c.persona;
  if (c.romance) return { i: 'mình', u: 'bạn' };
  const ruled = rulerOf(c);
  if (ruled) return RULERS[ruled].terms;
  const folk = folkOf(c);
  if (folk) return folkTerms(c, folk, ageGroup);
  if (ageGroup === 'old') return { i: gender === 'f' ? 'bà' : 'ông', u: c.level >= 3 ? 'con' : 'cháu' };
  if (ageGroup === 'middle') return c.level >= 2 ? { i: gender === 'f' ? 'chị' : 'anh', u: 'em' } : { i: 'tôi', u: 'bạn' };
  return { i: c.level >= 2 ? 'mình' : 'tôi', u: 'bạn' };
}

const SPOTS: Record<string, string> = {
  town: 'con phố chính của thị trấn', village: 'con đường đất quanh làng', camp: 'mấy chiếc lều trong trại', outpost: 'dãy lều của tiền đồn',
  dock: 'mép bến', radio_tower: 'chân tháp phát sóng',
  capital: 'con phố lớn của kinh thành', shrine: 'bậc thềm của miếu thờ',
};
const VIEWS: Record<ZoneId, string> = {
  start: 'cánh đồng loang nắng', greenwood: 'những tán cây cổ thụ', stonefall: 'vách núi dựng đứng', swamp: 'đầm sen mờ hơi nước', frozen: 'triền tuyết trắng',
  desert: 'những cồn cát uốn lượn', coast: 'biển vỗ vào ghềnh đá', volcano: 'miệng núi lửa đỏ hồng phía xa', shadow: 'những bông hoa bóng tối phát sáng', celestial: 'biển mây dưới chân đảo',
  canopy: 'những cây cầu treo đung đưa trong nắng lá', ironroot: 'rừng nấm phát sáng dưới vòm rễ', stonehalls: 'ánh lò hắt lên những hàng cột đá', grotto: 'vách pha lê đổi màu theo bước chân',
  serpent: 'vườn lan độc quanh đền cổ', reef: 'đàn cá lượn qua rạn san hô', atlantis: 'những mái vòm ngọc trai dưới làn nước xanh', dragonsky: 'cánh rồng chao trên biển mây',
  crypts: 'đại lộ hài cốt sáng lửa xanh', abyss: 'vực lửa đỏ dưới chân cầu', divine: 'những bậc thềm cẩm thạch giữa các vì sao', fallen: 'các tượng thần nứt vỡ trôi giữa khoảng không',
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function fill(c: LineCtx, text: string, more: Record<string, string> = {}): string {
  const a = address(c);
  const v: Record<string, string> = {
    i: a.i, I: cap(a.i), u: a.u, U: cap(a.u), p: c.player, npc: c.npc.name, given: folkOf(c) ? c.npc.name : c.npc.name.replace(/^\S+\s+/, ''), loc: c.locName, zone: ZONES[c.zone].name,
    spot: SPOTS[c.place] ?? 'quanh đây', view: VIEWS[c.zone], visiting: c.visiting ?? c.locName, ...folkNames(c.race ?? 'human'), ...more,
  };
  return text.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
}

/** One of `list`: starts at a place of its own per NPC and `key`, moves on with every talk (c.n). */
export function pick<T>(c: LineCtx, key: string, list: readonly T[], step = c.n): T {
  return list[(npcHash(`${c.npc.id}|${key}`) + Math.max(0, Math.floor(step))) % list.length]!;
}
/** Always the same one for this NPC (their story). */
export function own<T>(c: LineCtx, key: string, list: readonly T[]): T {
  return pick(c, key, list, 0);
}

/** The usual face of a trait when nothing special happens. */
const FACE: ByTrait<NpcMood> = {
  cheerful: 'happy', gruff: 'neutral', shy: 'neutral', calm: 'neutral', playful: 'happy', stern: 'neutral', dreamy: 'neutral', practical: 'neutral',
};
export function face(c: LineCtx): NpcMood {
  if (c.romance) return c.persona.trait === 'shy' ? 'blush' : 'happy';
  return c.level >= 3 ? 'happy' : FACE[c.persona.trait];
}
export function line(c: LineCtx, parts: (string | null | undefined | false)[], mood: NpcMood = face(c), more?: Record<string, string>): Line {
  return { text: fill(c, parts.filter(Boolean).join(' '), more), mood };
}
