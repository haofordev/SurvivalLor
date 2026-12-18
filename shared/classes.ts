/**
 * Classes (lớp nhân vật) and attributes (chỉ số), RPG overhaul 2026-12-18 (user's "Major RPG Overhaul", round 1).
 *
 * Classes
 * - Four classes: warrior (Chiến binh, melee damage), ranger (Xạ thủ, bow), guardian (Hộ vệ, tank / protect),
 *   druid (Druid, nature magic / heal). Each has its own 5 skills (skills.ts SkillDef.cls), a passive (power.ts),
 *   starting attributes and growth, and starter items. Gathering, crafting, trading, houses are the same for all.
 * - Class scrolls (user's request 2026-12-18, replacing the first-login class picker and the coin class change):
 *   - A character starts without a class ("Người sống sót", SelfState.cls null): balanced attributes (classAttrs(null)),
 *     only the common skills, no passive. It fights and gathers normally. On first login it picks only a look
 *     (C2S look; SelfState.lookSet).
 *   - A class comes from a scroll item (Cuộn lớp, CLASS_SCROLLS, ItemDef.classScroll). Using it (C2S use) makes the
 *     player that class and uses up the scroll: alive, not in combat for CLASS_CHANGE_COMBAT_SEC. Attribute points and
 *     class skills are reset (common skills kept); starter items of the class given (each unless owned; arrows only
 *     on the first class).
 *   - The story goal "Chọn con đường" (after "Đêm đầu tiên") gives one scroll of the player's choice (C2S pathScroll,
 *     SelfState.pathReady). More scrolls only by trade / market / admin.
 *
 * Multiple classes (2026-12-18, round A of "Class, Talent & Skill Progression F → SSS"):
 * - A character keeps a list of UNLOCKED classes (Player.classes, SelfState.classes) and one ACTIVE class (cls).
 *   Using a class scroll of a class not unlocked yet unlocks it, makes it active, and the first time learns its first
 *   skill (skills[0]) for free; a scroll of an already unlocked class is refused (kept). Unlocking never removes
 *   anything.
 * - C2S classSwitch { cls }: to another unlocked class, alive, CLASS_CHANGE_COMBAT_SEC out of combat, anywhere, free.
 *   Learned skills of every unlocked class are kept (only the active class's skills and common ones can be cast);
 *   attribute points and the skill bar are kept PER CLASS (Player.classAlloc / classBars) and restored on switch.
 * - ClassDef.tier (F..SSS), hidden (secret classes of round B: not listed until unlocked, a clue instead) and enabled
 *   (data-driven switch). The four classes of round 1 are tier F.
 *
 * Attributes
 * - str Sức mạnh (physical / melee damage), agi Nhanh nhẹn (attack speed, crit, ranged damage, a little move speed),
 *   vit Thể chất (max hp), int Trí tuệ (magic damage, healing, magic skill cooldowns), end Bền bỉ (max stamina,
 *   stamina regen, defense).
 * - Total = class base + class growth × (level − 1) + allocated points + item affixes. Points: ATTR_POINTS_PER_LEVEL
 *   per level after the first (C2S attrAdd), free reset anywhere out of combat (C2S attrReset).
 * - What a point does is in ATTR_SCALING (power.ts applies it, with diminishing returns where a stat is a chance or a
 *   speed, so no single attribute dominates).
 */
import type { AttrId, Attrs, ClassId, ItemId, Look } from './types';
import type { SkillId } from './skills';
import { TIER_IDS, tierIndex, type Tier, type TierWeights } from './tiers';

export const CLASS_IDS: ClassId[] = [
  'warrior', 'ranger', 'guardian', 'druid',
  'hunter', 'gatherer', 'engineer', 'healer', 'assassin', 'elementalist',
  'summoner', 'forest_saint', 'night_warden', 'wanderer',
];
export const ATTR_IDS: AttrId[] = ['str', 'agi', 'vit', 'int', 'end'];

export const ATTR_INFO: Record<AttrId, { name: string; short: string; icon: string; desc: string }> = {
  str: { name: 'Sức mạnh', short: 'STR', icon: '💪', desc: 'Sát thương vật lý, cận chiến' },
  agi: { name: 'Nhanh nhẹn', short: 'AGI', icon: '💨', desc: 'Tốc độ đánh, chí mạng, sát thương tầm xa, chạy nhanh hơn một chút' },
  vit: { name: 'Thể chất', short: 'VIT', icon: '❤️', desc: 'Máu tối đa' },
  int: { name: 'Trí tuệ', short: 'INT', icon: '🔮', desc: 'Sát thương phép, sức hồi máu, hồi chiêu phép' },
  end: { name: 'Bền bỉ', short: 'END', icon: '⚡', desc: 'Thể lực tối đa, hồi thể lực, phòng thủ' },
};

/** Free attribute points per level after the first (level 30: 58). */
export const ATTR_POINTS_PER_LEVEL = 2;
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
  /** Tier F..SSS (tiers.ts). */
  tier: Tier;
  /** Secret class: not listed until unlocked; `clue` shown instead (round B). */
  hidden?: boolean;
  clue?: string;
  /** false = switched off (no scroll works, never dropped). Missing = true. */
  enabled?: boolean;
  /** Attributes at level 1 (sum 25 for tiers F..C; hidden classes more: B 27, A 28, S 29, SSS 32). */
  base: Attrs;
  /** Added every level after the first (sum 2 for every class). Fractions accumulate, totals are floored. */
  growth: Attrs;
  /** Passive, shown in the UI; the numbers live in CLASS_PASSIVES (power.ts). */
  passive: string;
  /** The class's own skills, in tree order (skills.ts); skills[0] is learned free on the first unlock, the last is the ultimate. */
  skills: SkillId[];
  /** Given once when the class is first picked (each unless already owned, like STARTER_TOOLS). */
  starter: ItemId[];
  /** Arrows given with the first pick (ranger only). */
  starterArrows?: number;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  warrior: {
    id: 'warrior', name: 'Chiến binh', icon: '⚔️', color: '#e0533d', role: 'Sát thương cận chiến', tier: 'F',
    desc: 'Đánh gần rất đau, chém nhiều quái cùng lúc, chịu đòn khá.',
    base: { str: 9, agi: 4, vit: 6, int: 1, end: 5 },
    growth: { str: 1, agi: 0.25, vit: 0.5, int: 0, end: 0.25 },
    passive: 'Cận chiến +15% sát thương; mỗi quái quanh mình (trong 3 ô) sau con đầu tiên thêm +5%, tối đa +20%.',
    skills: ['heavy_strike', 'whirlwind', 'berserker_rage', 'shield_breaker', 'execution', 'earthshatter'],
    starter: ['stone_sword'],
  },
  ranger: {
    id: 'ranger', name: 'Xạ thủ', icon: '🏹', color: '#5fb85a', role: 'Sát thương tầm xa', tier: 'F',
    desc: 'Bắn cung từ xa, nhiều chí mạng, lộn tránh nhanh, đánh dấu mục tiêu cho cả đội.',
    base: { str: 4, agi: 9, vit: 5, int: 2, end: 5 },
    growth: { str: 0.25, agi: 1, vit: 0.5, int: 0, end: 0.25 },
    passive: 'Cung +15% sát thương, +10% chí mạng, bắn xa thêm 1,5 ô; +15% sát thương lên mục tiêu bị đánh dấu.',
    skills: ['piercing_arrow', 'evasive_roll', 'multi_shot', 'hunters_mark', 'explosive_arrow', 'arrow_storm'],
    starter: ['bow'],
    starterArrows: 40,
  },
  guardian: {
    id: 'guardian', name: 'Hộ vệ', icon: '🛡️', color: '#5b8fd6', role: 'Chống chịu, bảo vệ đồng đội', tier: 'F',
    desc: 'Thủ rất cao, khiêu khích quái, giảm sát thương cho người đứng gần.',
    base: { str: 6, agi: 3, vit: 9, int: 1, end: 6 },
    growth: { str: 0.5, agi: 0, vit: 1, int: 0, end: 0.5 },
    passive: 'Thủ từ trang bị và chỉ số ×1,25, thêm 10 thủ; nhận ít hơn 10% sát thương.',
    skills: ['shield_bash', 'taunt', 'protective_aura', 'iron_wall', 'counterattack', 'bastion'],
    starter: ['spear'],
  },
  druid: {
    id: 'druid', name: 'Druid', icon: '🌿', color: '#b07ad6', role: 'Phép tự nhiên, hồi máu, khống chế', tier: 'F',
    desc: 'Bắn phép bằng gậy, trói và đầu độc quái, hồi máu cả đội.',
    base: { str: 2, agi: 4, vit: 5, int: 9, end: 5 },
    growth: { str: 0, agi: 0.25, vit: 0.5, int: 1, end: 0.25 },
    passive: 'Hồi máu ×1,25; sát thương phép +15%; kỹ năng tốn ít hơn 20% thể lực.',
    skills: ['nature_burst', 'poison_thorn', 'entangling_roots', 'healing_circle', 'spirit_companion', 'wrath_of_nature'],
    starter: ['wood_staff'],
  },
  // ---------------------------------------------------------------- round B (2026-12-18)
  hunter: {
    id: 'hunter', name: 'Thợ săn', icon: '🐾', color: '#b07a3a', role: 'Săn thú, bẫy, bắn cung', tier: 'E',
    desc: 'Giỏi săn thú hoang: bắn cung, đặt bẫy, gọi chó săn, thu nhiều thịt và da.',
    base: { str: 4, agi: 8, vit: 5, int: 2, end: 6 },
    growth: { str: 0.25, agi: 1, vit: 0.5, int: 0, end: 0.25 },
    passive: 'Cung +10% sát thương; +25% sát thương lên thú (sói, sói hóa ác, bọ độc, nai); thú bị hạ rơi thêm 1 thịt sống và 1 da thú.',
    skills: ['snare_trap', 'poison_arrow', 'beast_call', 'volley', 'apex_predator'],
    starter: ['bow'],
    starterArrows: 30,
  },
  gatherer: {
    id: 'gatherer', name: 'Thợ khai thác', icon: '⛏️', color: '#b8946a', role: 'Khai thác, cận chiến bằng rìu cuốc', tier: 'E',
    desc: 'Tiều phu kiêm thợ mỏ: chặt, đập, hái nhanh hơn ai hết và đánh bằng chính rìu cuốc.',
    base: { str: 8, agi: 3, vit: 6, int: 1, end: 7 },
    growth: { str: 0.75, agi: 0, vit: 0.5, int: 0, end: 0.75 },
    passive: 'Sức thu thập +2 với mọi nguồn; XP từ thu thập +25%; cầm rìu hoặc cuốc đánh quái +15% sát thương.',
    skills: ['cleave_chop', 'deep_dig', 'rock_toss', 'quake_stomp', 'landslide'],
    starter: [],
  },
  engineer: {
    id: 'engineer', name: 'Kỹ sư', icon: '🔧', color: '#d0a040', role: 'Bom, bẫy, máy móc, giữ nhà', tier: 'D',
    desc: 'Chế bom, bẫy điện, máy bắn tự động; tháp nhà bắn mạnh hơn, sửa nhà tốt hơn.',
    base: { str: 5, agi: 5, vit: 6, int: 5, end: 4 },
    growth: { str: 0.5, agi: 0.5, vit: 0.5, int: 0.5, end: 0 },
    passive: 'Kỹ năng tầm xa +10%; tháp nhà mình +40% sát thương; sửa nhà mỗi gỗ hồi thêm 1 giáp.',
    skills: ['firebomb', 'auto_turret', 'shock_trap', 'reinforced_plating', 'artillery'],
    starter: ['stone_sword'],
  },
  healer: {
    id: 'healer', name: 'Thầy lang', icon: '⚕️', color: '#6fd6b0', role: 'Hồi máu, giải độc, chữa bệnh', tier: 'D',
    desc: 'Hồi máu cho cả đội, giải độc và bệnh, đầu độc quái bằng khí độc.',
    base: { str: 2, agi: 3, vit: 7, int: 9, end: 4 },
    growth: { str: 0, agi: 0, vit: 0.75, int: 1, end: 0.25 },
    passive: 'Sức hồi máu ×1,4; đồ ăn, băng gạc, thuốc hồi thêm 50% máu; bệnh tự hết nhanh gấp đôi.',
    skills: ['mend', 'purify', 'toxic_cloud', 'life_link', 'sanctuary'],
    starter: ['wood_staff'],
  },
  assassin: {
    id: 'assassin', name: 'Sát thủ', icon: '🗡️', color: '#7a5aa0', role: 'Chí mạng, đánh lén, né tránh', tier: 'C',
    desc: 'Đánh nhanh, chí mạng cao, lướt qua bóng tối, tẩm độc lưỡi dao.',
    base: { str: 6, agi: 10, vit: 4, int: 1, end: 4 },
    growth: { str: 0.5, agi: 1, vit: 0.25, int: 0, end: 0.25 },
    passive: 'Cận chiến +10%; +15% chí mạng, sát thương chí mạng +50%; đòn đầu vào quái còn đầy máu ×1,5.',
    skills: ['backstab', 'shadow_step', 'throwing_knives', 'envenom', 'death_dance'],
    starter: ['stone_sword'],
  },
  elementalist: {
    id: 'elementalist', name: 'Pháp sư nguyên tố', icon: '🔥', color: '#ff7a3a', role: 'Phép lửa, băng, sét', tier: 'C',
    desc: 'Gọi lửa, băng, sét: sát thương phép vùng rất lớn, làm bỏng, chậm, choáng.',
    base: { str: 1, agi: 4, vit: 4, int: 11, end: 5 },
    growth: { str: 0, agi: 0, vit: 0.5, int: 1.25, end: 0.25 },
    passive: 'Sát thương phép +25%; hồi chiêu kỹ năng phép −10%.',
    skills: ['fireball', 'frost_nova', 'lightning_bolt', 'elemental_ward', 'meteor'],
    starter: ['wood_staff'],
  },
  summoner: {
    id: 'summoner', name: 'Triệu hồi sư', icon: '👻', color: '#8ad0ff', role: 'Linh hồn, triệu hồi', tier: 'B',
    hidden: true, clue: 'Những linh hồn dưới lòng đất chỉ nghe lời người hiểu thiên nhiên đã xuống tới tầng sâu.',
    desc: 'Gọi linh hồn chiến đấu cùng mình, che chở đồng đội, gặt hồn quái.',
    base: { str: 2, agi: 4, vit: 6, int: 11, end: 4 },
    growth: { str: 0, agi: 0.25, vit: 0.5, int: 1.25, end: 0.25 },
    passive: 'Sát thương phép +10%; linh thú, chó săn, máy bắn, sói linh hồn mạnh ×1,5 và ở lâu ×1,5.',
    skills: ['spirit_wolf', 'soul_bolt', 'spirit_shield', 'soul_harvest', 'legion'],
    starter: ['wood_staff'],
  },
  forest_saint: {
    id: 'forest_saint', name: 'Kiếm thánh rừng', icon: '🌳', color: '#3fb860', role: 'Kiếm và phép của rừng', tier: 'A',
    hidden: true, clue: 'Thanh kiếm ngủ trong rừng sâu chỉ thức dậy với chiến binh đã đốn ngàn cây.',
    desc: 'Kiếm sĩ được rừng già chọn: chém xuyên, gai độc, rễ cổ thụ, tự hồi máu.',
    base: { str: 9, agi: 5, vit: 6, int: 5, end: 3 },
    growth: { str: 0.75, agi: 0.25, vit: 0.5, int: 0.5, end: 0.4 },
    passive: 'Cận chiến và phép +20%; sức hồi máu ×1,2; +10 thủ.',
    skills: ['leaf_blade', 'forest_embrace', 'thorn_whirl', 'ancient_root', 'verdant_judgment'],
    starter: ['stone_sword'],
  },
  night_warden: {
    id: 'night_warden', name: 'Kẻ gác đêm', icon: '🌙', color: '#4a5aa8', role: 'Chiến đấu ban đêm', tier: 'S',
    hidden: true, clue: 'Kẻ đứng ngoài tường thành suốt đêm trăng máu và vẫn thấy bình minh.',
    desc: 'Người canh giữ màn đêm: ban đêm mạnh hơn hẳn.',
    base: { str: 9, agi: 7, vit: 7, int: 2, end: 4 },
    growth: { str: 0.8, agi: 0.6, vit: 0.6, int: 0, end: 0.5 },
    passive: 'Ban đêm: +30% sát thương, nhận ít hơn 20% sát thương.',
    skills: ['moon_slash', 'night_vigil', 'shadow_hunt', 'warding_lantern', 'eternal_night'],
    starter: ['spear'],
  },
  wanderer: {
    id: 'wanderer', name: 'Người lữ hành vĩnh cửu', icon: '🌍', color: '#f0e6a0', role: 'Toàn năng', tier: 'SSS',
    hidden: true, clue: 'Người đã đi khắp thế gian, mang trong mình bốn con đường.',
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

/** Attribute points a character of `level` can allocate in total. */
export function attrPointsForLevel(level: number): number {
  return ATTR_POINTS_PER_LEVEL * Math.max(0, Math.floor(level) - 1);
}

export function attrPointsSpent(a: Partial<Attrs>): number {
  let n = 0;
  for (const id of ATTR_IDS) n += Math.max(0, Math.floor(a[id] ?? 0));
  return n;
}

/** Cleans saved / received allocated points: known attributes, non-negative integers, total within the level's points. */
export function sanitizeAttrAlloc(v: unknown, level: number): Attrs {
  const out = emptyAttrs();
  if (!v || typeof v !== 'object') return out;
  let left = attrPointsForLevel(level);
  for (const id of ATTR_IDS) {
    const n = Math.max(0, Math.min(left, Math.floor(Number((v as Record<string, unknown>)[id]) || 0)));
    out[id] = n;
    left -= n;
  }
  return out;
}

/** Class base + growth (floored) at `level`; no class = 5 everywhere (sum 25), growth 0.4 each. */
export function classAttrs(cls: ClassId | null, level: number): Attrs {
  const lv = Math.max(1, Math.floor(level)) - 1;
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

/** Seconds without dealing or taking damage before a class scroll can be used (also the attribute reset). */
export const CLASS_CHANGE_COMBAT_SEC = 10;

/** The scroll item of each class. */
export const CLASS_SCROLLS = Object.fromEntries(CLASS_IDS.map((c) => [c, `scroll_${c}`])) as Record<ClassId, ItemId>;

// ---------------------------------------------------------------- round B (2026-12-18): new class sources, hidden classes

/**
 * Class scroll drops (non-hidden, enabled classes; the tier picks among classes of that tier, uniformly). Iron and
 * relic treasure chests, nest boss and dungeon boss contributors (+classScrollFloorBonus × floor), ancient guardian
 * contributors. Rolled by the server next to SCROLL_DROPS (scrolls.ts).
 */
export const CLASS_SCROLL_DROPS: Record<'treasure' | 'nest_boss' | 'dungeon_boss' | 'world_boss', { chance: number; tiers: TierWeights }> = {
  // Atlas 2026-12-18: random chests at most D; nest_boss = a lair reward claim (chance from lairReward).
  treasure: { chance: 0.02, tiers: { E: 80, D: 20 } },
  nest_boss: { chance: 0.06, tiers: { E: 30, D: 40, C: 30 } },
  dungeon_boss: { chance: 0.06, tiers: { D: 50, C: 50 } },
  world_boss: { chance: 0.2, tiers: { C: 100 } },
};
export const CLASS_SCROLL_FLOOR_BONUS = 0.01;

/** Class scrolls sold by the shop (coins each); only tier E. Buy-back follows SHOP_BUYBACK. */
export const CLASS_SCROLL_SHOP: Partial<Record<ClassId, number>> = { hunter: 800, gatherer: 800 };

/** A non-hidden enabled class of `tier` (the next lower tier that has one), or null. */
export function pickDropClass(tier: Tier, rand: () => number = Math.random): ClassId | null {
  for (let i = tierIndex(tier); i >= 0; i--) {
    const pool = CLASS_IDS.filter((c) => CLASSES[c].tier === TIER_IDS[i] && !CLASSES[c].hidden && CLASSES[c].enabled !== false);
    if (pool.length) return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  }
  return null;
}

/**
 * Feats the server counts per character (Player.feats, saved, never sent to other players) for hidden classes:
 * deepestFloor: deepest dungeon floor reached; trees: trees felled (last hit); fogBloodMoon: Blood Moon nights survived
 * to dawn after ≥ FOG_BLOOD_MOON_SEC outside every claim that night (build mode 2026-12-18: no fog any more); walked: tiles walked in the open world;
 * biomes: distinct home regions (forest / rocky / meadow) entered.
 */
export type FeatId = 'deepestFloor' | 'trees' | 'fogBloodMoon' | 'walked' | 'biomes';
export type Feats = Partial<Record<FeatId, number>>;
export const FOG_BLOOD_MOON_SEC = 90;

export interface HiddenUnlock {
  level: number;
  /** All of these classes unlocked. */
  classes?: ClassId[];
  /** At least this many classes unlocked. */
  classCount?: number;
  feats: Feats;
}

/**
 * Hidden classes: when every condition holds (checked by the server on level-up, feat changes and class unlocks),
 * the class is unlocked directly (no scroll), with ALL its non-ultimate skills at level 1; banner + chat announce
 * ("Bí mật được hé lộ"). The UI shows only CLASSES[cls].clue until then. Their scrolls (scroll_<cls>) are bound and
 * never dropped (admin only).
 */
export const HIDDEN_UNLOCKS: Partial<Record<ClassId, HiddenUnlock>> = {
  summoner: { level: 12, classes: ['druid'], feats: { deepestFloor: 5 } },
  forest_saint: { level: 15, classes: ['warrior'], feats: { trees: 1000 } },
  night_warden: { level: 18, feats: { fogBloodMoon: 1 } },
  wanderer: { level: 25, classCount: 4, feats: { walked: 50000, biomes: 3 } },
};

/** Whether the hidden class `cls` is earned now (false for non-hidden classes). */
export function hiddenUnlockMet(cls: ClassId, level: number, classes: readonly ClassId[], feats: Feats): boolean {
  const u = HIDDEN_UNLOCKS[cls];
  if (!u) return false;
  if (level < u.level) return false;
  if (u.classes && !u.classes.every((c) => classes.includes(c))) return false;
  if (u.classCount && classes.length < u.classCount) return false;
  for (const [k, v] of Object.entries(u.feats) as [FeatId, number][]) if ((feats[k] ?? 0) < v) return false;
  return true;
}

/** Cleans a saved unlocked-classes list: known enabled class ids, no duplicates, in CLASS_IDS order. */
export function sanitizeClassList(v: unknown): ClassId[] {
  if (!Array.isArray(v)) return [];
  return CLASS_IDS.filter((id) => v.includes(id) && CLASSES[id].enabled !== false);
}

/** Why the active class cannot switch to `to` now, or null: not unlocked, already active (combat / death checked by the server). */
export function classSwitchBlock(to: ClassId, active: ClassId | null, unlocked: readonly ClassId[]): 'locked' | 'active' | null {
  if (!unlocked.includes(to)) return 'locked';
  if (active === to) return 'active';
  return null;
}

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
