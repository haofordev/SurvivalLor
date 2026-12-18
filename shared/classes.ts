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
import type { Tier } from './tiers';

export const CLASS_IDS: ClassId[] = ['warrior', 'ranger', 'guardian', 'druid'];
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
  /** Attributes at level 1 (sum 25 for every class). */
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
export const CLASS_SCROLLS: Record<ClassId, ItemId> = {
  warrior: 'scroll_warrior',
  ranger: 'scroll_ranger',
  guardian: 'scroll_guardian',
  druid: 'scroll_druid',
};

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
