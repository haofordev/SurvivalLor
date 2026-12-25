/**
 * NPC personas, relationships, dating and new services (rework phase 7, 2026-12-22). Contract for server and client.
 *
 * Persona: npcPersona(site) is pure (from id, name, role, look): same on server and client, never saved. Every NPC is an adult
 * (age 22+). Humans: the honorific of the name decides gender and age group: Bà / Cô / Chị = f, Ông / Chú / Anh / Bác = m. Other races
 * carry them (NpcSite / NpcState g and ages); their years come from RACES[race].ages, and romance also needs RACES[race].romance.
 *
 * Relationship (per player and NPC, saved in PlayerSave.social, lost with the character on permadeath): points 0..REL_MAX.
 * - relLevel(points): Người lạ, Người quen, Bạn bè, Bạn thân, Tri kỷ. Points never decay.
 * - First talk each game day REL_GAIN.talk; each topic the first time that day REL_GAIN.topic (at most TOPIC_POINTS_PER_DAY
 *   topics count); one gift a day (giftTaste → GIFT_POINTS); quest turn-in REL_GAIN.quest; helping them when hurt
 *   REL_GAIN.help (once a day). "Day" is the world day (TimeState.day).
 * - Every NPC, datable or not, can reach the top level as a friend.
 * Romance is a separate track: status 'dating' then 'promised'. Only with NPCs whose persona is `datable`. One partner at a
 * time per player; several players may be close to the same NPC (it is each player's own story).
 * - confess: Bạn thân, datable, no partner, a CONFESS_ITEM in the bag (used up). Always accepted when these hold.
 * - promise: dating, Tri kỷ, PROMISE_DATES dates done, a PROMISE_ITEM (used up).
 * - breakup: back to friends, points fall to REL_LEVELS[2].at.
 * - date (C2S npcDate): dating or promised, once every DATE_EVERY_DAYS days, costs DATE_PLANS[plan].cost. It is DATE_SCENES
 *   short scenes; in each the player picks one of 3 replies (npcDateAnswer). Each persona trait prefers one tone. Points per
 *   reply DATE_POINTS. Walking away, combat or an alert ends the date (points so far stay). Content stays gentle and sweet.
 * Perks: relDiscount at that NPC's services; from Bạn bè a rumor can reveal a hidden place; from Bạn thân a small keepsake every
 * KEEPSAKE_DAYS days (NPC role items); the partner's "Quan tâm" once a day: status 'well_fed' for CARE_SEC and hp full.
 */
import type { NpcRole } from './atlas';
import { LAYERS, layerOfZone } from './layers';
import { RACES, type RaceId } from './races';
import type { CraftStation } from './stations';
import type { ItemId } from './types';
import type { ZoneId } from './zones';

// ---------------------------------------------------------------- persona

export type NpcTrait = 'cheerful' | 'gruff' | 'shy' | 'calm' | 'playful' | 'stern' | 'dreamy' | 'practical';
export const NPC_TRAITS: Record<NpcTrait, { name: string; icon: string; desc: string; /** Reply tone they like best / worst on a date. */ likes: DateTone; dislikes: DateTone }> = {
  cheerful: { name: 'Vui vẻ', icon: '😄', desc: 'Hay cười, nói nhiều, dễ gần.', likes: 'joke', dislikes: 'quiet' },
  gruff: { name: 'Cộc cằn', icon: '😠', desc: 'Nói ít, giọng gắt, nhưng tốt bụng.', likes: 'honest', dislikes: 'sweet' },
  shy: { name: 'Nhút nhát', icon: '😳', desc: 'Ngại người lạ, để ý những điều nhỏ.', likes: 'quiet', dislikes: 'joke' },
  calm: { name: 'Điềm đạm', icon: '😌', desc: 'Từ tốn, biết lắng nghe.', likes: 'quiet', dislikes: 'joke' },
  playful: { name: 'Tinh nghịch', icon: '😜', desc: 'Thích trêu chọc và những trò vui.', likes: 'joke', dislikes: 'honest' },
  stern: { name: 'Nghiêm khắc', icon: '😐', desc: 'Trọng lời hứa và kỷ luật.', likes: 'honest', dislikes: 'joke' },
  dreamy: { name: 'Mơ mộng', icon: '🌙', desc: 'Thích sao trời, thơ và chuyện xa xôi.', likes: 'sweet', dislikes: 'honest' },
  practical: { name: 'Thực tế', icon: '🧮', desc: 'Tính toán kỹ, quý thứ dùng được.', likes: 'honest', dislikes: 'quiet' },
};
const TRAIT_IDS = Object.keys(NPC_TRAITS) as NpcTrait[];

export type NpcAgeGroup = 'young' | 'middle' | 'old';
export interface NpcPersona {
  gender: 'm' | 'f';
  /** Years, always 22 or more. */
  age: number;
  ageGroup: NpcAgeGroup;
  trait: NpcTrait;
  /** Items they love (2) and dislike (2); role and trait give the rest (giftTaste). */
  loves: ItemId[];
  dislikes: ItemId[];
  /** Open to romance: young adults and some middle-aged ones, never elders. */
  datable: boolean;
}

/** Stable 32-bit hash (FNV-1a). */
export function npcHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

const LOVE_POOL: ItemId[] = ['bouquet', 'herb_tea', 'berry_juice', 'fish_stew', 'meat_skewer', 'spicy_wrap', 'vegetable_soup', 'smoked_fish', 'pearl', 'heartwood', 'sunstone', 'mana_crystal', 'hunter_stew'];
const DISLIKE_POOL: ItemId[] = ['bone', 'raw_meat', 'fish_raw', 'mushroom', 'clay', 'gravel', 'charcoal', 'slime_gel', 'venom_sac'];
/** Things useful to the profession: always liked. */
export const ROLE_LIKES: Record<NpcRole, ItemId[]> = {
  trader: ['relic', 'cloth', 'silver_ore', 'pearl'],
  quest: ['cooked_meat', 'bandage', 'water_pure'],
  medic: ['herb', 'antiseptic', 'medicine', 'water_pure'],
  smith: ['iron_ore', 'charcoal', 'copper_ore', 'obsidian'],
  scout: ['arrow', 'dried_meat', 'hide'],
  radio: ['electronic_parts', 'copper_wire', 'herb_tea'],
  elder: ['herb_tea', 'baked_potato', 'vegetable_soup'],
  guard: ['cooked_meat', 'bandage', 'iron_ore', 'potion_health'],
  hunter: ['hide', 'arrow', 'wolf_pelt', 'smoked_fish'],
  farmer: ['fertilizer', 'carrot_seed', 'potato_seed', 'herb_seed'],
  engineer: ['scrap_metal', 'copper_wire', 'electronic_parts'],
  innkeeper: ['cooked_meat', 'carrot', 'potato', 'fish_cooked'],
  carpenter: ['wood', 'heartwood', 'fiber'],
  alchemist: ['herb', 'mushroom', 'venom_sac', 'mana_crystal'],
  cook: ['carrot', 'potato', 'mushroom', 'fish_raw', 'raw_meat'],
  instructor: ['skill_fragment', 'herb_tea', 'bandage'],
  explorer: ['dried_meat', 'cloth', 'water_pure', 'sunstone'],
  captain: ['smoked_fish', 'fish_stew', 'pearl', 'cloth'],
  enchanter: ['mana_crystal', 'shadow_essence', 'bone_dust', 'ectoplasm'],
  summoner: ['ectoplasm', 'bone_dust', 'shadow_essence', 'wolf_pelt'],
};

const OLD_NAME = /^(Ông|Bà)\s/;
const MIDDLE_NAME = /^(Bác|Chú|Cô)\s/;

/** What npcPersona reads: an NpcSite, an NpcState, or the same fields of S2C npcDialog / SocialEntry. */
export interface PersonaSource { id: string; name: string; role: NpcRole; race?: RaceId; g?: 'm' | 'f'; ages?: NpcAgeGroup }

export function npcPersona(n: PersonaSource): NpcPersona {
  const h = npcHash(`${n.id}|${n.name}`);
  const at = (salt: number, len: number) => npcHash(`${n.name}|${n.id}|${salt}`) % len;
  const race = RACES[n.race ?? 'human'];
  const gender = n.g ?? (/^(Bà|Cô|Chị)\s/.test(n.name) ? 'f' : 'm');
  const ageGroup: NpcAgeGroup = n.ages ?? (OLD_NAME.test(n.name) ? 'old' : MIDDLE_NAME.test(n.name) ? 'middle' : 'young');
  const [from, span] = race.ages[ageGroup]; // humans: 22 + 13, 35 + 15, 62 + 17
  const age = from + at(1, span);
  const useful = ROLE_LIKES[n.role];
  const pick = (pool: ItemId[], salt: number, not: ItemId[]): ItemId[] => {
    const rest = pool.filter((i) => !not.includes(i));
    const a = rest[at(salt, rest.length)]!;
    const rest2 = rest.filter((i) => i !== a);
    return [a, rest2[at(salt + 1, rest2.length)]!];
  };
  const loves = pick(LOVE_POOL, 3, useful);
  return {
    gender, age, ageGroup, trait: TRAIT_IDS[h % TRAIT_IDS.length]!, loves, dislikes: pick(DISLIKE_POOL, 5, [...useful, ...loves]),
    datable: race.romance && n.role !== 'elder' && (ageGroup === 'young' || (ageGroup === 'middle' && at(7, 3) === 0)),
  };
}

// ---------------------------------------------------------------- relationship

export const REL_MAX = 1000;
export interface RelLevelDef { at: number; name: string; icon: string; /** Price cut at this NPC. */ discount: number }
export const REL_LEVELS: RelLevelDef[] = [
  { at: 0, name: 'Người lạ', icon: '🤍', discount: 0 },
  { at: 30, name: 'Người quen', icon: '💛', discount: 0.03 },
  { at: 100, name: 'Bạn bè', icon: '🧡', discount: 0.06 },
  { at: 240, name: 'Bạn thân', icon: '💚', discount: 0.1 },
  { at: 450, name: 'Tri kỷ', icon: '💙', discount: 0.15 },
];
export type Romance = 'dating' | 'promised';
export const ROMANCE: Record<Romance, { name: string; icon: string }> = {
  dating: { name: 'Đang hẹn hò', icon: '💗' },
  promised: { name: 'Người thương', icon: '💞' },
};
/** 0..4 (index into REL_LEVELS). */
export function relLevel(points: number): number {
  let l = 0;
  for (let i = 0; i < REL_LEVELS.length; i++) if (points >= REL_LEVELS[i].at) l = i;
  return l;
}
export function relDiscount(points: number): number {
  return REL_LEVELS[relLevel(points)].discount;
}
/** A price at an NPC after the friendship discount (at least 1). */
export function relPrice(cost: number, points: number): number {
  return cost <= 0 ? 0 : Math.max(1, Math.round(cost * (1 - relDiscount(points))));
}

export const REL_GAIN = { talk: 3, topic: 2, quest: 15, help: 8 } as const;
export const TOPIC_POINTS_PER_DAY = 2;

// ---------------------------------------------------------------- gifts

export type GiftTaste = 'love' | 'like' | 'neutral' | 'dislike';
export const GIFT_POINTS: Record<GiftTaste, number> = { love: 25, like: 12, neutral: 4, dislike: -6 };
export const GIFT_TASTES: Record<GiftTaste, { name: string; icon: string }> = {
  love: { name: 'Rất thích', icon: '😍' },
  like: { name: 'Thích', icon: '🙂' },
  neutral: { name: 'Bình thường', icon: '😶' },
  dislike: { name: 'Không thích', icon: '😖' },
};
/** Bouquet and promise ring: craftable (data.ts RECIPES), used to confess / promise. A bouquet is also a gift anyone datable loves. */
export const CONFESS_ITEM: ItemId = 'bouquet';
export const PROMISE_ITEM: ItemId = 'promise_ring';
/** How NPC persona `p` (role `role`) takes one `item`. */
export function giftTaste(p: NpcPersona, role: NpcRole, item: ItemId): GiftTaste {
  if (p.loves.includes(item) || (item === CONFESS_ITEM && p.datable)) return 'love';
  if (item === 'spoiled_food' || p.dislikes.includes(item)) return 'dislike';
  if (ROLE_LIKES[role].includes(item) || item === 'relic') return 'like';
  return 'neutral';
}

// ---------------------------------------------------------------- topics

/**
 * place: about this settlement and zone (level range, hazards, zone monsters and their weak element, zone boss).
 * rumor: a hint to an undiscovered hidden place (direction and distance); from Bạn bè, once a day, it is marked on the map free.
 * self: their own story, a new part per relationship level. work: a tip about their profession. mood: small talk by trait,
 * weather, time of day and what happened last night.
 */
export type NpcTopic = 'mood' | 'place' | 'work' | 'self' | 'rumor';
export const NPC_TOPICS: Record<NpcTopic, { label: string; icon: string }> = {
  mood: { label: 'Hôm nay thế nào?', icon: '💬' },
  place: { label: 'Kể về vùng này', icon: '🗺️' },
  work: { label: 'Hỏi về nghề', icon: '🛠️' },
  self: { label: 'Kể về bạn đi', icon: '📖' },
  rumor: { label: 'Có tin gì lạ không?', icon: '👂' },
};
export const RUMOR_REVEAL_LEVEL = 2;
export const KEEPSAKE_LEVEL = 3;
export const KEEPSAKE_DAYS = 3;
export const CARE_SEC = 600;

/** Face drawn on the portrait. */
export type NpcMood = 'neutral' | 'happy' | 'sad' | 'angry' | 'blush' | 'surprised';

// ---------------------------------------------------------------- dating

export type DateTone = 'joke' | 'sweet' | 'honest' | 'quiet';
export type DatePlanId = 'walk' | 'dinner' | 'stars' | 'fishing';
export interface DatePlan { name: string; icon: string; desc: string; cost: Partial<Record<ItemId, number>>; /** Only at night. */ night?: true }
export const DATE_PLANS: Record<DatePlanId, DatePlan> = {
  walk: { name: 'Đi dạo', icon: '🚶', desc: 'Dạo một vòng quanh nơi này.', cost: {} },
  dinner: { name: 'Ăn tối', icon: '🍲', desc: 'Một bữa ăn ấm ở quán.', cost: { coin: 40 } },
  stars: { name: 'Ngắm sao', icon: '🌠', desc: 'Ngồi nhìn trời đêm (chỉ ban đêm).', cost: { herb_tea: 1 }, night: true },
  fishing: { name: 'Câu cá', icon: '🎣', desc: 'Ngồi bên nhau, chờ cá cắn câu.', cost: { berry_juice: 1 } },
};
/** Why this date cannot happen in that zone: no stars without a sky, no lake to fish outside the surface. */
export function datePlace(plan: DatePlanId, zone: ZoneId): string | undefined {
  const layer = layerOfZone(zone);
  if (plan === 'stars' && !LAYERS[layer].sky) return 'Nơi này không thấy trời sao';
  if (plan === 'fishing' && layer !== 'surface') return 'Nơi này không có hồ để câu';
  return undefined;
}
export const DATE_SCENES = 3;
export const DATE_EVERY_DAYS = 2;
export const PROMISE_DATES = 3;
/** Points per reply: the tone their trait likes / any other / the one it dislikes. A date with all three liked gives DATE_PERFECT more. */
export const DATE_POINTS = { liked: 12, other: 6, disliked: 1 } as const;
export const DATE_PERFECT = 10;
export const BREAKUP_LEVEL = 2;

/** The scene now open in S2C npcDialog. */
export interface DateSceneView {
  plan: DatePlanId;
  /** 1..DATE_SCENES. */
  step: number;
  /** Narration, then what they say is npcDialog.text. */
  scene: string;
  /** Exactly 3 replies (tone is not sent: reading the person is the game). */
  replies: string[];
}

// ---------------------------------------------------------------- views

/** The receiver's relationship with one NPC (npcDialog.social, S2C social). */
export interface SocialEntry {
  npc: string;
  name: string;
  role: NpcRole;
  look: number;
  /** Persona of a non-human (npcPersona) and their people. */
  race?: RaceId;
  g?: 'm' | 'f';
  ages?: NpcAgeGroup;
  /** Location id and name, and its zone. */
  loc: string;
  locName: string;
  zone: ZoneId;
  points: number;
  romance?: Romance;
  dates: number;
  /** Things learnt: tastes seen by giving them (item → taste). */
  tastes: Partial<Record<ItemId, GiftTaste>>;
  /** Already done today. */
  gifted?: true;
  talked?: true;
  /** World days until the next date (0 = now); only with romance. */
  dateIn?: number;
  /** World day of the last contact. */
  last: number;
}
/** Things the dialog offers now; missing = not offered, `why` = shown disabled. */
export interface SocialActions {
  topics: { id: NpcTopic; /** Still gives points today. */ fresh?: true }[];
  gift: { ok: boolean; why?: string };
  confess?: { ok: boolean; why?: string };
  promise?: { ok: boolean; why?: string };
  date?: { ok: boolean; why?: string };
  keepsake?: { ok: boolean; why?: string };
  care?: { ok: boolean; why?: string };
}

// ---------------------------------------------------------------- new services

/**
 * NPC workshops: C2S npcService 'workshop' rents the NPC's own building: for WORKSHOP_SEC the player crafts within
 * WORKSHOP_RANGE of that NPC as if a level `workshopLevel` building of theirs stood there (SelfState.workshop). Free from Bạn bè.
 * No upgrades of the building; works for timed jobs too.
 */
export const NPC_WORKSHOPS: Partial<Record<NpcRole, { station: CraftStation; level: number }>> = {
  carpenter: { station: 'carpenter_shop', level: 3 },
  alchemist: { station: 'alchemy_lab', level: 2 },
  cook: { station: 'cook_station', level: 3 },
  enchanter: { station: 'enchant_table', level: 3 },
  summoner: { station: 'summon_altar', level: 2 },
};
export const WORKSHOP_SEC = 600;
export const WORKSHOP_RANGE = 5;
export function workshopLevel(role: NpcRole, points: number): number {
  const w = NPC_WORKSHOPS[role];
  return w ? w.level + Math.max(0, relLevel(points) - 2) : 0;
}
export function workshopCost(charLevel: number, points: number): number {
  return relLevel(points) >= 2 ? 0 : 15 + 2 * charLevel;
}
export interface WorkshopPass { npc: string; station: CraftStation; level: number; /** Seconds left. */ sec: number }

/** Instructor (and summoner, for the summoner line): once a day, coins → mastery XP. Needs an awakened class. */
export function trainCost(charLevel: number): number {
  return 30 + 8 * charLevel;
}
export function trainXp(masteryLevel: number): number {
  return 40 + 12 * masteryLevel;
}

/** Boat captain: a paid trip to another landing (docks, coast outpost, sky islands: zone gate levels apply). */
export interface FerryStop { loc: string; name: string; zone: ZoneId; cost: number; /** Why it cannot be taken. */ why?: string }
export function ferryCost(distance: number): number {
  return Math.round(25 + distance * 0.25);
}
