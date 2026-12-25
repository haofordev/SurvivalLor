/**
 * Attributes, looks and feats. Classes themselves are DATA in shared/class/ (types.ts is the contract, index.ts the tables);
 * this file only adds the numbers around them.
 *
 * - Player.line is the class PATH (basic first … current last), [] for a Survivor; `cls` is its last entry.
 * - Total attributes = base of the path (attrs of every class in it added up; Survivor 5 everywhere) + growth of the CURRENT class
 *   × (level − 1) + allocated points + rank bonus (awakening.ts rankAttrBonus) + ascensions + item affixes.
 * - What a point does is in ATTR_SCALING (power.ts applies it, with diminishing returns where a stat is a chance or a speed).
 */
import { ASCENSION, CLASSES, currentClass, type ClassId, type ClassPath, type FeatId } from './class';
import type { AttrId, Attrs, Look } from './types';
import { milestoneAttrPoints } from './milestones';
import { lookSizes } from './appearance';
import { PLAYABLE_RACES, RACES, type RaceId } from './races';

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

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CLASSES, v);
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

/** Attributes of the path at `level` (floored): see the header. Above level 30 growth counts half. */
export function classAttrs(path: ClassPath, level: number, ascensions: readonly string[] = []): Attrs {
  const l = Math.max(1, Math.floor(level));
  const lv = Math.min(l, ATTR_SOFT_LEVEL) - 1 + HIGH_LEVEL_GROWTH * Math.max(0, l - ATTR_SOFT_LEVEL);
  const cur = currentClass(path);
  const out = emptyAttrs();
  for (const id of ATTR_IDS) {
    let base = cur ? 0 : 5;
    for (const c of path) base += CLASSES[c]?.attrs[id] ?? 0;
    for (const x of ascensions) base += ASCENSION[x]?.attrs[id] ?? 0;
    out[id] = Math.floor(base + (cur ? cur.growth[id] : 0.4) * lv);
  }
  return out;
}

/** Total attributes: class (classAttrs) + allocated + bonus (item affixes, see rarity.ts affixAttrs). */
export function totalAttrs(path: ClassPath, level: number, alloc: Partial<Attrs>, bonus?: Partial<Attrs>, ascensions: readonly string[] = []): Attrs {
  const c = classAttrs(path, level, ascensions);
  const out = emptyAttrs();
  for (const id of ATTR_IDS) out[id] = c[id] + Math.max(0, Math.floor(alloc[id] ?? 0)) + Math.max(0, Math.floor(bonus?.[id] ?? 0));
  return out;
}

// ---------------------------------------------------------------- class change

/** Seconds without dealing or taking damage before an evolution (also the attribute reset). */
export const CLASS_CHANGE_COMBAT_SEC = 10;

/**
 * Feats the server counts for life (Player.feats, saved, SelfState.feats) for rare classes (EvolveNeeds.feat): deepestFloor: deepest
 * dungeon floor; trees / ores: trees felled, stone or ore nodes broken (last hit); fogBloodMoon: Blood Moon nights survived to dawn
 * after ≥ FOG_BLOOD_MOON_SEC outside every claim; walked: tiles walked in the open world; biomes: home regions entered (≤ 3);
 * repairs: buildings and settlement fixtures repaired; elites: elites and champions killed.
 */
export type Feats = Partial<Record<FeatId, number>>;
export const FEAT_IDS: FeatId[] = ['deepestFloor', 'trees', 'fogBloodMoon', 'walked', 'biomes', 'ores', 'repairs', 'elites'];
export const FEAT_NAMES: Record<FeatId, string> = {
  deepestFloor: 'Tầng hầm ngục sâu nhất',
  trees: 'Cây đã đốn',
  fogBloodMoon: 'Đêm trăng máu đứng ngoài nhà',
  walked: 'Ô đã đi bộ',
  biomes: 'Vùng đã tới',
  ores: 'Đá và mạch quặng đã đập',
  repairs: 'Công trình đã sửa',
  elites: 'Tinh anh đã hạ',
};
export const FOG_BLOOD_MOON_SEC = 90;

/** Shown for a character without a class. */
export const NO_CLASS_NAME = 'Người sống sót';

// ---------------------------------------------------------------- look

/** Skin tones (index Look.skin). */
export const LOOK_SKINS = ['#f6d7b8', '#eac096', '#d29e6e', '#a8744a', '#7a4e2e', '#4e3020'];
/** Hair styles (index Look.hair): names for the picker; the client draws them (characters.ts). */
export const LOOK_HAIRS = [
  'Ngắn', 'Đầu đinh', 'Rối', 'Buộc đuôi', 'Dài', 'Búi', 'Tết', 'Trọc',
  'Hai bím', 'Mái ngang', 'Xoăn bồng', 'Vuốt ngược', 'Cạo hai bên', 'Hai búi', 'Rẽ lệch', 'Gợn sóng', 'Buộc thấp', 'Dựng đứng', 'Nửa buộc', 'Bob cụp',
];
/** Hair colors (index Look.hairColor). */
export const LOOK_HAIR_COLORS = ['#2a1d15', '#5a3820', '#8a5a2b', '#c8963e', '#e8d090', '#b23a2a', '#d8d8d8', '#3a4a8a', '#17151c', '#e08aa8', '#7a4ab0', '#3a9a8a', '#f4f0e4', '#e07030'];

export function sanitizeLook(v: unknown): Look {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const idx = (x: unknown, n: number) => {
    const i = Math.floor(Number(x));
    return Number.isFinite(i) && i >= 0 && i < n ? i : 0;
  };
  const race = PLAYABLE_RACES.find((r) => r === o.race && r !== 'human');
  const more: Partial<Look> = {};
  const sizes = lookSizes(race ?? 'human');
  for (const k of LOOK_EXTRA) {
    const i = idx(o[k], sizes[k]);
    if (i && (k !== 'beard' || o.body !== 'f')) more[k] = i; // 0 is what a missing field means
  }
  return {
    ...(race ? { race } : null),
    body: o.body === 'f' ? 'f' : 'm',
    skin: idx(o.skin, race ? RACES[race].skins.length : LOOK_SKINS.length),
    hair: idx(o.hair, LOOK_HAIRS.length),
    hairColor: idx(o.hairColor, LOOK_HAIR_COLORS.length),
    ...more,
  };
}
const LOOK_EXTRA = ['eyes', 'face', 'mark', 'beard', 'feat', 'pat'] as const;

/** A random look (new characters before they pick, NPC-like defaults). */
export function randomLook(rand: () => number = Math.random, race?: RaceId): Look {
  const skins = race && race !== 'human' ? RACES[race].skins.length : LOOK_SKINS.length;
  const body = rand() < 0.5 ? 'm' : 'f';
  const skin = Math.floor(rand() * skins);
  const hair = Math.floor(rand() * LOOK_HAIRS.length);
  // The unusual colours are one choice in five.
  const hairColor = rand() < 0.8 ? Math.floor(rand() * 8) : 8 + Math.floor(rand() * (LOOK_HAIR_COLORS.length - 8));
  const more: Partial<Look> = {};
  const sizes = lookSizes(race ?? 'human');
  for (const k of LOOK_EXTRA) {
    const i = Math.floor(rand() * sizes[k]);
    if (i && (k !== 'beard' || body === 'm') && (k !== 'mark' || rand() < 0.4)) more[k] = i;
  }
  return { ...(race && race !== 'human' ? { race } : null), body, skin, hair, hairColor, ...more };
}
