/**
 * Item rarity (độ hiếm) and random secondary stats (affixes), RPG overhaul 2026-12-18.
 *
 * - Weapons (kind 'weapon', tools excluded) and gear pieces (kind 'gear') have a rarity Slot.rar (missing = 0 Thường)
 *   and up to RARITIES[r].affixes affixes Slot.aff. Rarity multiplies the base damage (weapon) or atk / def (gear)
 *   by RARITIES[r].mult, before the upgrade level (shop.ts / gear.ts). Items from before the overhaul are common.
 * - The server rolls them when an item is created for a player: crafting (CRAFT_RARITY_WEIGHTS), monster drops
 *   (elite / champion, boss), treasure chests, dungeon boss gear (DROP_RARITY_WEIGHTS by source). Affixes lean toward
 *   the receiving player's class (CLASS_AFFIX_BIAS: warrior str / critDmg, ranger agi / crit, guardian vit / def,
 *   druid int / heal) but any affix can appear, so items stay useful for other builds.
 * - Upgrades (+1..+5, shop.ts) are unchanged: rarity does not raise the cap, so there is no unlimited inflation.
 * - A Đá rèn (reforge_stone, crafted from monster materials) re-rolls the affixes of one item, keeping item, rarity and
 *   upgrade level (C2S reforge, at a workbench like upgrades).
 * - Stacking: items with rarity or affixes have maxStack 1 anyway (weapons, gear). Market: only plain items (rar 0,
 *   no aff, lvl 0) can be listed, like upgraded items before; direct trade keeps everything.
 */
import { ITEMS } from './data';
import { eqStatePlain } from './eqslot';
import { CLASSES } from './class';
import type { Affix, AffixId, AttrId, Attrs, ClassId, ItemId, Rarity, Slot } from './types';
import type { Tier } from './tiers';

export interface RarityDef {
  name: string;
  color: string;
  /** Base damage / atk / def multiplier. */
  mult: number;
  /** Number of random affixes. */
  affixes: number;
  /** Affix value multiplier (higher rarity rolls bigger affixes). */
  affixMult: number;
  /**
   * Grade letter on the F–SSS scale (tiers.ts) shown next to the name, so an item reads as both: "Kiếm Đồng · Huyền thoại S" is
   * a tier-2 sword of high rarity, "Kiếm Thần khí · Thường F" a tier-10 sword of the lowest. Tier = what it is, grade = how lucky.
   */
  grade: Tier;
}

export const RARITIES: Record<Rarity, RarityDef> = {
  0: { name: 'Thường', color: '#c8c8c8', mult: 1, affixes: 0, affixMult: 1, grade: 'F' },
  1: { name: 'Tốt', color: '#5fd35f', mult: 1.12, affixes: 1, affixMult: 1, grade: 'D' },
  2: { name: 'Hiếm', color: '#4fa3ff', mult: 1.25, affixes: 2, affixMult: 1.2, grade: 'B' },
  3: { name: 'Sử thi', color: '#b45cff', mult: 1.4, affixes: 2, affixMult: 1.5, grade: 'A' },
  4: { name: 'Huyền thoại', color: '#ff9a2e', mult: 1.6, affixes: 3, affixMult: 1.8, grade: 'S' },
  5: { name: 'Thần thoại', color: '#ff4d6d', mult: 1.85, affixes: 4, affixMult: 2.2, grade: 'SSS' },
};

export const RARITY_IDS: Rarity[] = [0, 1, 2, 3, 4, 5];

export interface AffixDef {
  name: string;
  /** Unit for display: '' points, '%' percent. */
  unit: '' | '%';
  /** Value range at affixMult 1 (rolled uniformly, then × affixMult, rounded). */
  min: number;
  max: number;
}

export const AFFIXES: Record<AffixId, AffixDef> = {
  str: { name: 'Sức mạnh', unit: '', min: 2, max: 5 },
  agi: { name: 'Nhanh nhẹn', unit: '', min: 2, max: 5 },
  vit: { name: 'Thể chất', unit: '', min: 2, max: 5 },
  int: { name: 'Trí tuệ', unit: '', min: 2, max: 5 },
  end: { name: 'Bền bỉ', unit: '', min: 2, max: 5 },
  crit: { name: 'Chí mạng', unit: '%', min: 2, max: 4 },
  critDmg: { name: 'Sát thương chí mạng', unit: '%', min: 6, max: 12 },
  pen: { name: 'Xuyên giáp', unit: '', min: 4, max: 10 },
  heal: { name: 'Sức hồi máu', unit: '%', min: 5, max: 10 },
  atk: { name: 'Công', unit: '', min: 3, max: 7 },
  def: { name: 'Thủ', unit: '', min: 3, max: 7 },
};

export const AFFIX_IDS = Object.keys(AFFIXES) as AffixId[];

/** Extra weight (on top of 1) for affixes that suit a class: its growth, and heal / crit / defense by what its passive gives. */
export function affixBias(cls: ClassId | null): Partial<Record<AffixId, number>> {
  const c = cls ? CLASSES[cls] : undefined;
  if (!c) return {};
  const out: Partial<Record<AffixId, number>> = {};
  for (const id of ['str', 'agi', 'vit', 'int', 'end'] as AttrId[]) if (c.growth[id] >= 0.3) out[id] = Math.min(4, 3 * c.growth[id]);
  const m = c.passive.mods ?? {};
  if ((m.heal ?? 0) > 0) out.heal = 2;
  if ((m.crit ?? 0) > 0) out.crit = 2;
  if ((m.critDmg ?? 0) > 0 || (m.melee ?? 0) > 0) out.critDmg = 1;
  if ((m.pen ?? 0) > 0) out.pen = 2;
  if ((m.def ?? 0) > 0 || (m.guard ?? 0) > 0 || (m.block ?? 0) > 0) out.def = 2;
  return out;
}

/** Rarity weights of a crafted weapon / gear piece. */
export const CRAFT_RARITY_WEIGHTS: number[] = [70, 24, 6, 0, 0, 0];

/** Rarity weights of an item dropped by `source`. */
export const DROP_RARITY_WEIGHTS: Record<'elite' | 'champion' | 'treasure' | 'boss' | 'dungeon_boss' | 'final_boss', number[]> = {
  elite: [0, 60, 32, 8, 0, 0],
  champion: [0, 0, 55, 35, 9, 1],
  treasure: [30, 45, 20, 5, 0, 0],
  boss: [0, 0, 30, 50, 17, 3],
  dungeon_boss: [0, 25, 45, 24, 5, 1],
  final_boss: [0, 0, 0, 50, 40, 10],
};

/** Weapons (not tools) and gear pieces have rarity and affixes. */
export function hasRarity(item: ItemId): boolean {
  const k = ITEMS[item].kind;
  // A bag (equipment.ts) has no stats at all: no rarity, no affixes (rework phase 4).
  if (ITEMS[item].gear?.part === 'bag') return false;
  return k === 'weapon' || k === 'gear';
}

export function slotRarity(s: Slot | null | undefined): Rarity {
  const r = s?.rar;
  return typeof r === 'number' && r >= 1 && r <= 5 ? (Math.floor(r) as Rarity) : 0;
}

export function rarityMult(s: Slot | null | undefined): number {
  return RARITIES[slotRarity(s)].mult;
}

/** A plain item: no upgrade, rarity or affix, normal quality, not worn down (what the market accepts). */
export function isPlainSlot(s: Slot): boolean {
  return !s.lvl && !slotRarity(s) && !(s.aff && s.aff.length) && eqStatePlain(s);
}

function pickWeighted<T>(items: T[], weights: number[], rand: () => number): T {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  let x = rand() * total;
  for (let i = 0; i < items.length; i++) {
    x -= Math.max(0, weights[i] ?? 0);
    if (x < 0) return items[i];
  }
  return items[items.length - 1];
}

export function rollRarity(weights: number[], rand: () => number = Math.random): Rarity {
  return pickWeighted(RARITY_IDS, weights, rand);
}

/** `n` distinct affixes for `rarity`, biased toward `cls`. */
export function rollAffixes(rarity: Rarity, cls: ClassId | null, rand: () => number = Math.random): Affix[] {
  const n = RARITIES[rarity].affixes;
  const mult = RARITIES[rarity].affixMult;
  const bias = affixBias(cls);
  const pool = [...AFFIX_IDS];
  const out: Affix[] = [];
  while (out.length < n && pool.length) {
    const id = pickWeighted(pool, pool.map((a) => 1 + (bias[a] ?? 0)), rand);
    pool.splice(pool.indexOf(id), 1);
    const d = AFFIXES[id];
    out.push({ id, v: Math.max(1, Math.round((d.min + rand() * (d.max - d.min)) * mult)) });
  }
  return out;
}

/** Sets rar / aff on a freshly made weapon or gear slot (no-op for other items). Returns the slot. */
export function applyRoll(slot: Slot, weights: number[], cls: ClassId | null, rand: () => number = Math.random): Slot {
  if (!hasRarity(slot.item)) return slot;
  const r = rollRarity(weights, rand);
  if (r > 0) slot.rar = r;
  else delete slot.rar;
  const aff = rollAffixes(r, cls, rand);
  if (aff.length) slot.aff = aff;
  else delete slot.aff;
  return slot;
}

/** Cleans saved / received rar and aff of a slot in place (unknown ids dropped, counts and values clamped). */
export function sanitizeRarity(s: Slot): Slot {
  if (!hasRarity(s.item)) {
    delete s.rar;
    delete s.aff;
    return s;
  }
  const r = slotRarity(s);
  if (r) s.rar = r;
  else delete s.rar;
  if (Array.isArray(s.aff)) {
    const max = RARITIES[r].affixes;
    const seen = new Set<AffixId>();
    const out: Affix[] = [];
    for (const a of s.aff) {
      if (!a || typeof a !== 'object' || !(a.id in AFFIXES) || seen.has(a.id)) continue;
      const v = Math.floor(Number(a.v));
      if (!Number.isFinite(v) || v <= 0) continue;
      seen.add(a.id);
      out.push({ id: a.id, v: Math.min(v, 200) });
      if (out.length >= max) break;
    }
    if (out.length) s.aff = out;
    else delete s.aff;
  } else delete s.aff;
  return s;
}

/** Sum of affixes over several slots (worn gear + held weapon). */
export function sumAffixes(slots: (Slot | null | undefined)[]): Partial<Record<AffixId, number>> {
  const out: Partial<Record<AffixId, number>> = {};
  for (const s of slots) for (const a of s?.aff ?? []) out[a.id] = (out[a.id] ?? 0) + a.v;
  return out;
}

/** The attribute part of summed affixes. */
export function affixAttrs(sum: Partial<Record<AffixId, number>>): Partial<Attrs> {
  const out: Partial<Attrs> = {};
  for (const id of ['str', 'agi', 'vit', 'int', 'end'] as AttrId[]) if (sum[id]) out[id] = sum[id];
  return out;
}

/** "+4 Sức mạnh", "+3% Chí mạng". */
export function affixLabel(a: Affix): string {
  const d = AFFIXES[a.id];
  return `+${a.v}${d.unit} ${d.name}`;
}
