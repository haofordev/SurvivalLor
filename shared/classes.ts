/**
 * Classes (lớp nhân vật) and attributes (chỉ số), RPG overhaul 2026-12-18; reworked by the awakening round
 * (2026-12-18, "Survivor Awakening + F–SSS Class Ranking"; progression rules in awakening.ts).
 *
 * Classes
 * - Every character starts as a Survivor ("Người sống sót", cls null): balanced attributes (classAttrs(null)), only
 *   the common skills, no passive. At AWAKEN_LEVEL (5) it awakens into one BASIC class (BASIC_CLASSES: warrior,
 *   ranger, mage, healer, summoner) and the one Talent Wheel spin gives its CLASS RANK (F..SSS, awakening.ts).
 * - One class LINE per character (Player.line: basic first … current last). Evolutions (awakening.ts EVOLUTIONS,
 *   C2S evolve) replace the current class; learned skills stay and skills of every class in the line stay usable.
 *   No more unlocking several classes or switching between them.
 * - ClassDef.tier is the class's STAGE rarity (stage 1 F, stage 2 D, stage 3 A, legendary SSS): it is shown as
 *   "Giai đoạn" and is never the player's rank.
 * - Each class has its own skills (skills.ts SkillDef.tree), a passive (power.ts CLASS_PASSIVES, × rankPassiveMult),
 *   starting attributes and growth, and starter items (given on awakening / evolving, each unless owned).
 *
 * Attributes
 * - str Sức mạnh (physical / melee damage), agi Nhanh nhẹn (attack speed, crit, ranged damage, a little move speed),
 *   vit Thể chất (max hp), int Trí tuệ (magic damage, healing, magic skill cooldowns), end Bền bỉ (max stamina,
 *   stamina regen, defense).
 * - Total = class base + class growth × (level − 1) + allocated points + rank bonus (awakening.ts rankAttrBonus) +
 *   item affixes. Points: ATTR_POINTS_PER_LEVEL per level after the first + mastery points (awakening.ts
 *   masteryBonus) (C2S attrAdd), free reset anywhere out of combat (C2S attrReset).
 * - What a point does is in ATTR_SCALING (power.ts applies it, with diminishing returns where a stat is a chance or a
 *   speed, so no single attribute dominates).
 */
import type { AttrId, Attrs, ClassId, ItemId, Look } from './types';
import { milestoneAttrPoints } from './milestones';
import type { SkillId } from './skills';
import type { Tier } from './tiers';

export const CLASS_IDS: ClassId[] = [
  // stage 1 (basic, chosen at the awakening)
  'warrior', 'ranger', 'mage', 'healer', 'summoner',
  // stage 2
  'guardian', 'berserker', 'gatherer', 'hunter', 'assassin', 'elementalist', 'engineer', 'druid', 'necromancer',
  // stage 3
  'forest_saint', 'night_warden',
  // legendary
  'wanderer',
];
export const ATTR_IDS: AttrId[] = ['str', 'agi', 'vit', 'int', 'end'];

export const ATTR_INFO: Record<AttrId, { name: string; short: string; icon: string; desc: string }> = {
  str: { name: 'Sức mạnh', short: 'STR', icon: '💪', desc: 'Sát thương vật lý, cận chiến' },
  agi: { name: 'Nhanh nhẹn', short: 'AGI', icon: '💨', desc: 'Tốc độ đánh, chí mạng, sát thương tầm xa, chạy nhanh hơn một chút' },
  vit: { name: 'Thể chất', short: 'VIT', icon: '❤️', desc: 'Máu tối đa' },
  int: { name: 'Trí tuệ', short: 'INT', icon: '🔮', desc: 'Sát thương phép, sức hồi máu, hồi chiêu phép' },
  end: { name: 'Bền bỉ', short: 'END', icon: '⚡', desc: 'Thể lực tối đa, hồi thể lực, phòng thủ' },
};

/** Free attribute points per level after the first up to ATTR_SOFT_LEVEL (level 30: 58), plus mastery points (awakening.ts). */
export const ATTR_POINTS_PER_LEVEL = 2;
/** Above this level: ATTR_POINTS_PER_HIGH_LEVEL points per level and × HIGH_LEVEL_GROWTH class growth (level cap 100, 2026-12-21). */
export const ATTR_SOFT_LEVEL = 30;
export const ATTR_POINTS_PER_HIGH_LEVEL = 1;
export const HIGH_LEVEL_GROWTH = 0.5;
/** Max points one C2S attrAdd may spend. */
export const ATTR_ADD_MAX = 50;

export interface ClassDef {
  id: ClassId;
  name: string;
  icon: string;
  /** UI color (class badge, name plate). */
  color: string;
  role: string;
  desc: string;
  /**
   * STAGE rarity F..SSS (stage 1 F, stage 2 D, stage 3 A, legendary SSS; awakening.ts CLASS_STAGE is the stage
   * itself). Label it "Giai đoạn", never as the player's rank (Player.rank).
   */
  tier: Tier;
  /** false = switched off (cannot be awakened / evolved into, scroll never dropped). Missing = true. */
  enabled?: boolean;
  /** Attributes at level 1 (sum 25 for stages 1–2; stage 3 28–29, legendary 32). */
  base: Attrs;
  /** Added every level after the first (sum 2 for stages 1–2, more for stage 3+). Fractions accumulate, totals are floored. */
  growth: Attrs;
  /** Passive, shown in the UI; the numbers live in CLASS_PASSIVES (power.ts), scaled by the rank (rankPassiveMult). */
  passive: string;
  /** The class's own skills, in tree order (skills.ts); skills[0] is learned free when the class is reached, the last is the ultimate. */
  skills: SkillId[];
  /** Given once when the class is reached (awakening / evolution), each unless already owned (like STARTER_TOOLS). */
  starter: ItemId[];
  /** Arrows given when the class is reached. */
  starterArrows?: number;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  // ---------------------------------------------------------------- stage 1: basic classes
  warrior: {
    id: 'warrior', name: 'Chiến binh', icon: '⚔️', color: '#e0533d', role: 'Sát thương cận chiến', tier: 'F',
    desc: 'Đánh gần rất đau, chém nhiều quái cùng lúc, chịu đòn khá.',
    base: { str: 9, agi: 4, vit: 6, int: 1, end: 5 },
    growth: { str: 1, agi: 0.25, vit: 0.5, int: 0, end: 0.25 },
    passive: 'Cận chiến +15% sát thương; mỗi quái quanh mình (trong 3 ô) sau con đầu tiên thêm +5%, tối đa +20%.',
    skills: ['heavy_strike', 'whirlwind', 'berserker_rage', 'shield_breaker', 'execution', 'earthshatter'],
    starter: ['eq_sword_t1'],
  },
  ranger: {
    id: 'ranger', name: 'Xạ thủ', icon: '🏹', color: '#5fb85a', role: 'Sát thương tầm xa', tier: 'F',
    desc: 'Bắn cung từ xa, nhiều chí mạng, lộn tránh nhanh, đánh dấu mục tiêu cho cả đội.',
    base: { str: 4, agi: 9, vit: 5, int: 2, end: 5 },
    growth: { str: 0.25, agi: 1, vit: 0.5, int: 0, end: 0.25 },
    passive: 'Cung +15% sát thương, +10% chí mạng, bắn xa thêm 1,5 ô; +15% sát thương lên mục tiêu bị đánh dấu.',
    skills: ['piercing_arrow', 'evasive_roll', 'multi_shot', 'hunters_mark', 'explosive_arrow', 'arrow_storm'],
    starter: ['eq_bow_t1'],
    starterArrows: 40,
  },
  mage: {
    id: 'mage', name: 'Pháp sư', icon: '🔮', color: '#6a7ae0', role: 'Phép thuật, sát thương từ xa', tier: 'F',
    desc: 'Bắn phép bằng gậy, nổ năng lượng quanh mình, tự che chắn bằng lá chắn ma pháp.',
    base: { str: 1, agi: 4, vit: 5, int: 10, end: 5 },
    growth: { str: 0, agi: 0.25, vit: 0.5, int: 1, end: 0.25 },
    passive: 'Sát thương phép +12%; kỹ năng tốn ít hơn 10% thể lực.',
    skills: ['arcane_bolt', 'mana_burst', 'arcane_orb', 'mana_shield', 'arcane_storm'],
    starter: ['eq_staff_t1', 'antidote'],
  },
  healer: {
    id: 'healer', name: 'Thầy thuốc', icon: '⚕️', color: '#6fd6b0', role: 'Hồi máu, giải độc, chữa bệnh', tier: 'F',
    desc: 'Hồi máu cho cả đội, giải độc và bệnh, đầu độc quái bằng khí độc.',
    base: { str: 2, agi: 3, vit: 7, int: 9, end: 4 },
    growth: { str: 0, agi: 0, vit: 0.75, int: 1, end: 0.25 },
    passive: 'Sức hồi máu ×1,4; đồ ăn, băng gạc, thuốc hồi thêm 50% máu; bệnh tự hết nhanh gấp đôi.',
    skills: ['mend', 'purify', 'toxic_cloud', 'life_link', 'sanctuary'],
    starter: ['eq_holy_staff_t1', 'bandage'],
  },
  summoner: {
    id: 'summoner', name: 'Triệu hồi sư', icon: '👻', color: '#8ad0ff', role: 'Linh hồn, triệu hồi', tier: 'F',
    desc: 'Gọi linh hồn chiến đấu cùng mình, che chở đồng đội, gặt hồn quái.',
    base: { str: 2, agi: 4, vit: 5, int: 10, end: 4 },
    growth: { str: 0, agi: 0.25, vit: 0.5, int: 1, end: 0.25 },
    passive: 'Sát thương phép +10%; linh thú, chó săn, máy bắn, sói linh hồn mạnh ×1,5 và ở lâu ×1,5.',
    skills: ['soul_bolt', 'spirit_wolf', 'spirit_shield', 'soul_harvest', 'legion'],
    starter: ['eq_staff_t1'],
  },
  // ---------------------------------------------------------------- stage 2
  guardian: {
    id: 'guardian', name: 'Hiệp sĩ', icon: '🛡️', color: '#5b8fd6', role: 'Chống chịu, bảo vệ đồng đội', tier: 'D',
    desc: 'Thủ rất cao, khiêu khích quái, giảm sát thương cho người đứng gần.',
    base: { str: 6, agi: 3, vit: 9, int: 1, end: 6 },
    growth: { str: 0.5, agi: 0, vit: 1, int: 0, end: 0.5 },
    passive: 'Thủ từ trang bị và chỉ số ×1,25, thêm 10 thủ; nhận ít hơn 10% sát thương.',
    skills: ['shield_bash', 'taunt', 'protective_aura', 'iron_wall', 'counterattack', 'bastion'],
    starter: ['eq_spear_t1'],
  },
  berserker: {
    id: 'berserker', name: 'Cuồng chiến binh', icon: '🪓', color: '#c0302a', role: 'Cận chiến liều lĩnh', tier: 'D',
    desc: 'Lao vào giữa bầy quái, chém liên hồi, càng đánh càng hăng.',
    base: { str: 10, agi: 5, vit: 5, int: 1, end: 4 },
    growth: { str: 1, agi: 0.5, vit: 0.25, int: 0, end: 0.25 },
    passive: 'Cận chiến +18% sát thương; sát thương chí mạng +25%.',
    skills: ['reckless_swing', 'blood_frenzy', 'leap_slam', 'war_cry', 'rampage'],
    starter: [],
  },
  gatherer: {
    id: 'gatherer', name: 'Thợ khai thác', icon: '⛏️', color: '#b8946a', role: 'Khai thác, cận chiến bằng rìu cuốc', tier: 'D',
    desc: 'Tiều phu kiêm thợ mỏ: chặt, đập, hái nhanh hơn ai hết và đánh bằng chính rìu cuốc.',
    base: { str: 8, agi: 3, vit: 6, int: 1, end: 7 },
    growth: { str: 0.75, agi: 0, vit: 0.5, int: 0, end: 0.75 },
    passive: 'Sức thu thập +2 với mọi nguồn; XP từ thu thập +25%; cầm rìu hoặc cuốc đánh quái +15% sát thương.',
    skills: ['cleave_chop', 'deep_dig', 'rock_toss', 'quake_stomp', 'landslide'],
    starter: [],
  },
  hunter: {
    id: 'hunter', name: 'Thợ săn', icon: '🐾', color: '#b07a3a', role: 'Săn thú, bẫy, bắn cung', tier: 'D',
    desc: 'Giỏi săn thú hoang: bắn cung, đặt bẫy, gọi chó săn, thu nhiều thịt và da.',
    base: { str: 4, agi: 8, vit: 5, int: 2, end: 6 },
    growth: { str: 0.25, agi: 1, vit: 0.5, int: 0, end: 0.25 },
    passive: 'Cung +10% sát thương; +25% sát thương lên thú (sói, sói hóa ác, bọ độc, nai); thú bị hạ rơi thêm 1 thịt sống và 1 da thú.',
    skills: ['snare_trap', 'poison_arrow', 'beast_call', 'volley', 'apex_predator'],
    starter: ['eq_bow_t1'],
    starterArrows: 30,
  },
  assassin: {
    id: 'assassin', name: 'Sát thủ', icon: '🗡️', color: '#7a5aa0', role: 'Chí mạng, đánh lén, né tránh', tier: 'D',
    desc: 'Đánh nhanh, chí mạng cao, lướt qua bóng tối, tẩm độc lưỡi dao.',
    base: { str: 6, agi: 10, vit: 4, int: 1, end: 4 },
    growth: { str: 0.5, agi: 1, vit: 0.25, int: 0, end: 0.25 },
    passive: 'Cận chiến +10%; +15% chí mạng, sát thương chí mạng +50%; đòn đầu vào quái còn đầy máu ×1,5.',
    skills: ['backstab', 'shadow_step', 'throwing_knives', 'envenom', 'death_dance'],
    starter: ['eq_dagger_t1'],
  },
  elementalist: {
    id: 'elementalist', name: 'Pháp sư nguyên tố', icon: '🔥', color: '#ff7a3a', role: 'Phép lửa, băng, sét', tier: 'D',
    desc: 'Gọi lửa, băng, sét: sát thương phép vùng rất lớn, làm bỏng, chậm, choáng.',
    base: { str: 1, agi: 4, vit: 4, int: 11, end: 5 },
    growth: { str: 0, agi: 0, vit: 0.5, int: 1.25, end: 0.25 },
    passive: 'Sát thương phép +25%; hồi chiêu kỹ năng phép −10%.',
    skills: ['fireball', 'frost_nova', 'lightning_bolt', 'elemental_ward', 'meteor'],
    starter: [],
  },
  engineer: {
    id: 'engineer', name: 'Kỹ sư', icon: '🔧', color: '#d0a040', role: 'Bom, bẫy, máy móc, giữ nhà', tier: 'D',
    desc: 'Chế bom, bẫy điện, máy bắn tự động; tháp nhà bắn mạnh hơn, sửa nhà tốt hơn.',
    base: { str: 5, agi: 5, vit: 6, int: 5, end: 4 },
    growth: { str: 0.5, agi: 0.5, vit: 0.5, int: 0.5, end: 0 },
    passive: 'Kỹ năng tầm xa +10%; tháp canh của mình +40% sát thương; sửa công trình chỉ tốn một nửa nguyên liệu.',
    skills: ['firebomb', 'auto_turret', 'shock_trap', 'reinforced_plating', 'artillery'],
    starter: ['eq_sword_t1'],
  },
  druid: {
    id: 'druid', name: 'Druid', icon: '🌿', color: '#b07ad6', role: 'Phép tự nhiên, hồi máu, khống chế', tier: 'D',
    desc: 'Bắn phép bằng gậy, trói và đầu độc quái, hồi máu cả đội.',
    base: { str: 2, agi: 4, vit: 5, int: 9, end: 5 },
    growth: { str: 0, agi: 0.25, vit: 0.5, int: 1, end: 0.25 },
    passive: 'Hồi máu ×1,25; sát thương phép +15%; kỹ năng tốn ít hơn 20% thể lực.',
    skills: ['nature_burst', 'poison_thorn', 'entangling_roots', 'healing_circle', 'spirit_companion', 'wrath_of_nature'],
    starter: ['eq_staff_t1'],
  },
  necromancer: {
    id: 'necromancer', name: 'Tử linh sư', icon: '💀', color: '#6a4a8a', role: 'Phép bóng tối, xác sống phục vụ', tier: 'D',
    desc: 'Gọi xác chết đứng dậy đánh thay mình, hút máu quái, nổ tung xác chết.',
    base: { str: 2, agi: 3, vit: 6, int: 10, end: 4 },
    growth: { str: 0, agi: 0.25, vit: 0.5, int: 1.25, end: 0 },
    passive: 'Sát thương phép +15%; sức hồi máu ×1,1.',
    skills: ['bone_spear', 'raise_dead', 'life_drain', 'corpse_blast', 'army_of_dead'],
    starter: [],
  },
  // ---------------------------------------------------------------- stage 3
  forest_saint: {
    id: 'forest_saint', name: 'Kiếm sư', icon: '🌳', color: '#3fb860', role: 'Bậc thầy kiếm, kiếm và phép của rừng', tier: 'A',
    desc: 'Kiếm sĩ được rừng già chọn: chém xuyên, gai độc, rễ cổ thụ, tự hồi máu.',
    base: { str: 9, agi: 5, vit: 6, int: 5, end: 3 },
    growth: { str: 0.75, agi: 0.25, vit: 0.5, int: 0.5, end: 0.4 },
    passive: 'Cận chiến và phép +20%; sức hồi máu ×1,2; +10 thủ.',
    skills: ['leaf_blade', 'forest_embrace', 'thorn_whirl', 'ancient_root', 'verdant_judgment'],
    starter: ['eq_sword_t1'],
  },
  night_warden: {
    id: 'night_warden', name: 'Kẻ gác đêm', icon: '🌙', color: '#4a5aa8', role: 'Chiến đấu ban đêm', tier: 'A',
    desc: 'Người canh giữ màn đêm: ban đêm mạnh hơn hẳn.',
    base: { str: 9, agi: 7, vit: 7, int: 2, end: 4 },
    growth: { str: 0.8, agi: 0.6, vit: 0.6, int: 0, end: 0.5 },
    passive: 'Ban đêm: +30% sát thương, nhận ít hơn 20% sát thương.',
    skills: ['moon_slash', 'night_vigil', 'shadow_hunt', 'warding_lantern', 'eternal_night'],
    starter: ['eq_spear_t1'],
  },
  // ---------------------------------------------------------------- legendary
  wanderer: {
    id: 'wanderer', name: 'Người lữ hành vĩnh cửu', icon: '🌍', color: '#f0e6a0', role: 'Toàn năng', tier: 'SSS',
    desc: 'Người đã đi khắp thế gian: mọi chỉ số cao, mọi loại sát thương đều mạnh.',
    base: { str: 7, agi: 7, vit: 7, int: 4, end: 7 },
    growth: { str: 0.6, agi: 0.6, vit: 0.6, int: 0.6, end: 0.6 },
    passive: 'Mọi sát thương +15%; chạy nhanh +10%; XP +10%.',
    skills: ['traveler_strike', 'wind_walk', 'star_shower', 'timeless', 'worlds_end'],
    starter: [],
  },
};

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && (CLASS_IDS as string[]).includes(v);
}

export function emptyAttrs(): Attrs {
  return { str: 0, agi: 0, vit: 0, int: 0, end: 0 };
}

/**
 * Attribute points a character of `level` can allocate in total: 2 per level up to 30 (58), 1 per level above (level
 * 100: 128) plus the points of the milestones reached (milestones.ts, all above 30; level 100: + 20).
 */
export function attrPointsForLevel(level: number): number {
  const l = Math.max(1, Math.floor(level));
  const n = ATTR_POINTS_PER_LEVEL * (Math.min(l, ATTR_SOFT_LEVEL) - 1) + ATTR_POINTS_PER_HIGH_LEVEL * Math.max(0, l - ATTR_SOFT_LEVEL);
  return n + milestoneAttrPoints(l);
}

export function attrPointsSpent(a: Partial<Attrs>): number {
  let n = 0;
  for (const id of ATTR_IDS) n += Math.max(0, Math.floor(a[id] ?? 0));
  return n;
}

/** Cleans saved / received allocated points: known attributes, non-negative integers, total within the level's points + `extra` (mastery points). */
export function sanitizeAttrAlloc(v: unknown, level: number, extra = 0): Attrs {
  const out = emptyAttrs();
  if (!v || typeof v !== 'object') return out;
  let left = attrPointsForLevel(level) + Math.max(0, Math.floor(extra));
  for (const id of ATTR_IDS) {
    const n = Math.max(0, Math.min(left, Math.floor(Number((v as Record<string, unknown>)[id]) || 0)));
    out[id] = n;
    left -= n;
  }
  return out;
}

/** Class base + growth (floored) at `level`; no class = 5 everywhere (sum 25), growth 0.4 each. Above level 30 growth counts half. */
export function classAttrs(cls: ClassId | null, level: number): Attrs {
  const l = Math.max(1, Math.floor(level));
  const lv = Math.min(l, ATTR_SOFT_LEVEL) - 1 + HIGH_LEVEL_GROWTH * Math.max(0, l - ATTR_SOFT_LEVEL);
  const out = emptyAttrs();
  for (const id of ATTR_IDS) {
    const base = cls ? CLASSES[cls].base[id] : 5;
    const g = cls ? CLASSES[cls].growth[id] : 0.4;
    out[id] = Math.floor(base + g * lv);
  }
  return out;
}

/** Total attributes: class (classAttrs) + allocated + bonus (item affixes, see rarity.ts affixAttrs). */
export function totalAttrs(cls: ClassId | null, level: number, alloc: Partial<Attrs>, bonus?: Partial<Attrs>): Attrs {
  const c = classAttrs(cls, level);
  const out = emptyAttrs();
  for (const id of ATTR_IDS) out[id] = c[id] + Math.max(0, Math.floor(alloc[id] ?? 0)) + Math.max(0, Math.floor(bonus?.[id] ?? 0));
  return out;
}

// ---------------------------------------------------------------- class change

/** Seconds without dealing or taking damage before an evolution (also the attribute reset). */
export const CLASS_CHANGE_COMBAT_SEC = 10;

/**
 * Feats the server counts per character (Player.feats, saved, sent to the owner as SelfState.feats) for evolution
 * requirements (awakening.ts EvolutionDef.feat): deepestFloor: deepest dungeon floor reached; trees: trees felled
 * (last hit); fogBloodMoon: Blood Moon nights survived to dawn after ≥ FOG_BLOOD_MOON_SEC outside every claim that
 * night; walked: tiles walked in the open world; biomes: distinct home regions (forest / rocky / meadow) entered.
 */
export type FeatId = 'deepestFloor' | 'trees' | 'fogBloodMoon' | 'walked' | 'biomes';
export type Feats = Partial<Record<FeatId, number>>;
export const FEAT_IDS: FeatId[] = ['deepestFloor', 'trees', 'fogBloodMoon', 'walked', 'biomes'];
export const FOG_BLOOD_MOON_SEC = 90;

/** Shown for a character without a class. */
export const NO_CLASS_NAME = 'Người sống sót';

// ---------------------------------------------------------------- look

/** Skin tones (index Look.skin). */
export const LOOK_SKINS = ['#f6d7b8', '#eac096', '#d29e6e', '#a8744a', '#7a4e2e', '#4e3020'];
/** Hair styles (index Look.hair): names for the picker; the client draws them (characters.ts). */
export const LOOK_HAIRS = ['Ngắn', 'Đầu đinh', 'Rối', 'Buộc đuôi', 'Dài', 'Búi', 'Tết', 'Trọc'];
/** Hair colors (index Look.hairColor). */
export const LOOK_HAIR_COLORS = ['#2a1d15', '#5a3820', '#8a5a2b', '#c8963e', '#e8d090', '#b23a2a', '#d8d8d8', '#3a4a8a'];

export function sanitizeLook(v: unknown): Look {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const idx = (x: unknown, n: number) => {
    const i = Math.floor(Number(x));
    return Number.isFinite(i) && i >= 0 && i < n ? i : 0;
  };
  return {
    body: o.body === 'f' ? 'f' : 'm',
    skin: idx(o.skin, LOOK_SKINS.length),
    hair: idx(o.hair, LOOK_HAIRS.length),
    hairColor: idx(o.hairColor, LOOK_HAIR_COLORS.length),
  };
}

/** A random look (new characters before they pick, NPC-like defaults). */
export function randomLook(rand: () => number = Math.random): Look {
  return {
    body: rand() < 0.5 ? 'm' : 'f',
    skin: Math.floor(rand() * LOOK_SKINS.length),
    hair: Math.floor(rand() * LOOK_HAIRS.length),
    hairColor: Math.floor(rand() * LOOK_HAIR_COLORS.length),
  };
}
