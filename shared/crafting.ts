/**
 * What each crafting building makes (rework phase 2, 2026-12-21): one list over the four kinds of recipe, for the building
 * panel and for the server's checks. stations.ts = the buildings and their levels.
 *
 *   instant  RECIPES (data.ts)            C2S craft { recipe, qty }         at once, qty 1..CRAFT_MAX_QTY
 *   smith    SMITH_RECIPES (smithing.ts)  C2S smithCraft { recipe }         a job, rarity and quality rolled
 *   refine   REFINE_RECIPES               C2S smithCraft { recipe, qty }    a job
 *   scroll   skill scrolls (scrolls.ts)   C2S scrollCraft { id }            fragments, only at the summoning altar
 *
 * entryBlocks() gives EVERY missing requirement, in words; server and client share it.
 */
import { ITEMS, RECIPES, type RecipeDef } from './data';
import { eqOf } from './equipment';
import { SCROLL_CRAFT_FRAGMENTS, skillScrollItem } from './scrolls';
import { SKILLS, type SkillId } from './class';
import { REFINE_MAX_QTY, REFINE_RECIPES, SMITH_RECIPES, refineBlock, refineRecipe, smithBlock, smithCost, smithRecipe, type SmithBlock, type SmithView } from './smithing';
import { CRAFT_STATIONS, stationNeedText, stationServes, type CraftStation, type MadeAt } from './stations';
import { BLUEPRINTS } from './survival';
import type { Tier } from './tiers';
import type { ItemId } from './types';

export const CRAFT_MAX_QTY = 50;

export type CraftCategory = 'tool' | 'weapon' | 'armor' | 'jewel' | 'clothing' | 'ammo' | 'material' | 'food' | 'medicine' | 'scroll' | 'other';
export const CRAFT_CATEGORIES: Record<CraftCategory, { name: string; icon: string }> = {
  tool: { name: 'Dụng cụ', icon: '⛏️' },
  weapon: { name: 'Vũ khí', icon: '⚔️' },
  armor: { name: 'Giáp', icon: '🛡️' },
  jewel: { name: 'Trang sức', icon: '💍' },
  clothing: { name: 'Áo khoác', icon: '🧥' },
  ammo: { name: 'Đạn', icon: '➶' },
  material: { name: 'Nguyên liệu', icon: '🔗' },
  food: { name: 'Đồ ăn, uống', icon: '🍲' },
  medicine: { name: 'Thuốc', icon: '🧪' },
  scroll: { name: 'Cuộn', icon: '📃' },
  other: { name: 'Khác', icon: '📦' },
};

export interface CraftEntry extends MadeAt {
  kind: 'instant' | 'smith' | 'refine' | 'scroll';
  /** Recipe id (instant, smith, refine) or skill id (scroll). */
  id: string;
  out: ItemId;
  /** Made per unit. */
  qty: number;
  cat: CraftCategory;
  /** Highest quantity of one order (1 for tools, equipment and scrolls). */
  max: number;
}

/** Level of the summoning altar that writes a skill scroll of this tier (missing = cannot be crafted). */
export const SCROLL_ALTAR_LEVEL: Partial<Record<Tier, number>> = { F: 1, E: 1, D: 2, C: 3, B: 4, A: 5 };
export function scrollMadeAt(id: SkillId): MadeAt | null {
  const lv = SCROLL_ALTAR_LEVEL[SKILLS[id].tier];
  return lv === undefined || SCROLL_CRAFT_FRAGMENTS[SKILLS[id].tier] === undefined ? null : { station: 'summon_altar', lv };
}

function categoryOf(item: ItemId): CraftCategory {
  const d = ITEMS[item];
  const e = eqOf(item);
  if (e) return d.kind === 'weapon' ? 'weapon' : e.base === 'ring' || e.base === 'amulet' ? 'jewel' : e.base === 'bag' ? 'clothing' : 'armor';
  if (item === 'arrow') return 'ammo';
  if (d.evoScroll) return 'scroll';
  if (d.gear) return 'clothing';
  if (d.kind === 'tool') return 'tool';
  if (d.kind === 'food') return 'food';
  if (d.kind === 'medical') return 'medicine';
  return d.kind === 'resource' ? 'material' : 'other';
}
function at(m: MadeAt): MadeAt {
  return { station: m.station, lv: m.lv, ...(m.bench ? { bench: true } : {}) };
}

export const CRAFT_ENTRIES: CraftEntry[] = [
  ...RECIPES.map((r): CraftEntry => ({ kind: 'instant', id: r.id, out: r.out, qty: r.qty, cat: categoryOf(r.out), max: ITEMS[r.out].maxStack === 1 ? 1 : CRAFT_MAX_QTY, ...at(r) })),
  ...REFINE_RECIPES.map((r): CraftEntry => ({ kind: 'refine', id: r.id, out: r.out, qty: r.qty, cat: 'material', max: REFINE_MAX_QTY, ...at(r) })),
  ...SMITH_RECIPES.map((r): CraftEntry => ({ kind: 'smith', id: r.id, out: r.out, qty: 1, cat: categoryOf(r.out), max: 1, ...at(r) })),
  ...(Object.keys(SKILLS) as SkillId[]).flatMap((id): CraftEntry[] => {
    const m = SKILLS[id].enabled === false ? null : scrollMadeAt(id);
    return m ? [{ kind: 'scroll', id, out: skillScrollItem(id), qty: 1, cat: 'scroll', max: 1, ...m }] : [];
  }),
];
/** Recipes shown at a building: its own, and at the workbench everything marked `bench`; by level, then list order. */
export const STATION_ENTRIES: Record<CraftStation, CraftEntry[]> = Object.fromEntries(
  CRAFT_STATIONS.map((s) => [s, CRAFT_ENTRIES.filter((e) => e.station === s || (s === 'workbench' && e.bench)).sort((a, b) => (a.station === s ? a.lv : 1) - (b.station === s ? b.lv : 1))]),
) as Record<CraftStation, CraftEntry[]>;

/** Everything the requirement checks read about the crafter. */
export interface CraftView extends SmithView {
  /** Character level. */
  char: number;
  blueprints: ReadonlySet<string>;
}

/** Every missing requirement of an instant recipe for `qty` crafts (empty = can craft; "one of each tool" is separate: craftOnce). */
export function instantBlock(r: RecipeDef, qty: number, v: CraftView, nameOf: (item: string) => string): SmithBlock[] {
  const out: SmithBlock[] = [];
  if (r.level && v.char < r.level) out.push({ kind: 'level', text: `Cần nhân vật cấp ${r.level}`, have: v.char, need: r.level });
  if (r.blueprint && !v.blueprints.has(r.blueprint)) out.push({ kind: 'plan', text: `Cần bản thiết kế ${BLUEPRINTS[r.blueprint].name} 📘` });
  if (!stationServes(r, v.level)) out.push({ kind: 'station', text: stationNeedText(r) });
  for (const [item, n] of Object.entries(r.cost)) {
    const have = v.count(item);
    const need = n! * qty;
    if (have < need) out.push({ kind: 'material', text: `Thiếu ${need - have} ${nameOf(item)}`, item, have, need });
  }
  return out;
}

/** Cost of `qty` units of an entry; with `count` (the crafter's bag) equipment takes the zone material they really have (smithCost). */
export function entryCost(e: CraftEntry, qty = 1, count?: (item: string) => number): Record<string, number> {
  const base: Record<string, number> =
    e.kind === 'instant' ? (RECIPES.find((r) => r.id === e.id)!.cost as Record<string, number>)
    : e.kind === 'smith' ? (count ? smithCost(smithRecipe(e.id)!, count) : smithRecipe(e.id)!.cost)
    : e.kind === 'refine' ? refineRecipe(e.id)!.cost
    : { skill_fragment: SCROLL_CRAFT_FRAGMENTS[SKILLS[e.id as SkillId].tier]! };
  return Object.fromEntries(Object.entries(base).map(([k, n]) => [k, n * qty]));
}

/** Every missing requirement of an entry (a scroll of another class line is refused by scrollCraftable, scrolls.ts). */
export function entryBlocks(e: CraftEntry, qty: number, v: CraftView, nameOf: (item: string) => string): SmithBlock[] {
  if (e.kind === 'instant') return instantBlock(RECIPES.find((r) => r.id === e.id)!, qty, v, nameOf);
  if (e.kind === 'smith') return smithBlock(smithRecipe(e.id)!, v, nameOf);
  if (e.kind === 'refine') return refineBlock(refineRecipe(e.id)!, qty, v, nameOf);
  const out: SmithBlock[] = [];
  if (!stationServes(e, v.level)) out.push({ kind: 'station', text: stationNeedText(e) });
  const need = entryCost(e).skill_fragment;
  const have = v.count('skill_fragment');
  if (have < need) out.push({ kind: 'material', text: `Thiếu ${need - have} ${nameOf('skill_fragment')}`, item: 'skill_fragment', have, need });
  return out;
}

/** Where an item is upgraded (+1..+5), repaired and reforged: where it is made. Tools at the workbench, clothing at the tailor. */
export function itemStation(item: ItemId): MadeAt {
  const e = eqOf(item);
  if (e) return at(smithRecipe(`sm_${e.base}_t${e.tier}`)!);
  return ITEMS[item].gear ? { station: 'tailor_shop', lv: 1, bench: true } : { station: 'workbench', lv: 1 };
}
