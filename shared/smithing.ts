/**
 * Blacksmithing profession, recipes, plans, stations and repair (2026-12-21, equipment rework §3, 4, 5, 6, 8).
 *
 * - Blacksmith level (SelfState.smith {level, xp, next}, 1..SMITH_MAX) is separate from the character level: neither
 *   ever raises the other. XP only from finished equipment crafts and from repairs (smithRepairXp).
 * - Recipes are data: SMITH_RECIPES is generated from EQ_BASES × EQ_TIERS × FAMILY_MATERIALS. A recipe needs smith level, a
 *   station (or a better one, STATION_RANK), materials, and from PLAN_MIN_TIER a learned plan (one per family and tier).
 *   smithBlock() gives EVERY missing requirement, so the UI can explain each one; server and client share it.
 * - Crafting takes time (seconds, SERVER job): C2S smithCraft { recipe } checks and TAKES the materials, S2C smithJob
 *   { recipe, sec } shows progress; the result is rolled and given at the end. Moving more than SMITH_MOVE tiles, dying, or the
 *   station breaking cancels and gives the materials back; disconnecting too (the job is saved with the player and refunded on
 *   load). One job per player, so a result can never be paid twice.
 * - Quality (Slot.q) is rolled from the smith's level above the recipe (qualityOdds); rarity stays CRAFT_RARITY_WEIGHTS.
 * - Nobody must be a smith: equipment can be traded, drops from lairs, dungeons and bosses at any tier, smith NPCs make tiers
 *   1..NPC_SMITH_MAX_TIER for coins + materials (C2S npcForge), and other players' stations in a town are shared.
 * - Old rule "one of each tool / weapon" (craftOnce) does not apply to equipment: smiths make things for others.
 */
import {
  EQ_BASES,
  EQ_BASE_IDS,
  EQ_TIERS,
  EQ_TIER_IDS,
  eqId,
  eqOf,
  type EqBase,
  type EqFamily,
  type EqItemId,
  type EqTier,
  type Quality,
} from './equipment';
import type { ItemId } from './types';

// ---------------------------------------------------------------- materials

/** New crafting materials (kind 'resource'). Sources in the comment; the server's drop tables follow MATERIAL_SOURCES. */
export type SmithMaterialId =
  | 'copper_ingot'
  | 'iron_ingot'
  | 'steel_ingot'
  | 'hard_plate'
  | 'leather'
  | 'mana_crystal'
  | 'arcane_ingot'
  | 'ancient_ingot'
  | 'soul_core'
  | 'star_metal'
  | 'myth_essence';

export const SMITH_MATERIALS: Record<SmithMaterialId, { name: string; icon: string; from: string }> = {
  copper_ingot: { name: 'Thỏi đồng', icon: '🟧', from: 'Nấu quặng đồng ở lò rèn' },
  iron_ingot: { name: 'Thỏi sắt', icon: '⬜', from: 'Nấu quặng sắt ở lò rèn' },
  steel_ingot: { name: 'Thỏi thép', icon: '🔗', from: 'Thỏi sắt và than ở lò rèn' },
  hard_plate: { name: 'Tấm thép dày', icon: '🔩', from: 'Rèn từ thép và lõi người đá ở lò cao cấp' },
  leather: { name: 'Da thuộc', icon: '👝', from: 'Thuộc da thú ở bàn chế tạo' },
  mana_crystal: { name: 'Pha lê ma lực', icon: '🔷', from: 'Quái tinh anh, pháp sư, hầm ngục từ tầng 3' },
  arcane_ingot: { name: 'Thỏi phù phép', icon: '🟦', from: 'Thép và pha lê ma lực ở lò phù phép' },
  ancient_ingot: { name: 'Thỏi cổ đại', icon: '🟨', from: 'Di vật và thỏi phù phép ở lò cổ đại' },
  soul_core: { name: 'Lõi linh hồn', icon: '🟣', from: 'Boss hầm ngục nguy hiểm 3 trở lên, ổ quái nguy hiểm 4–5' },
  star_metal: { name: 'Kim loại sao', icon: '🌠', from: 'Boss hầm ngục nguy hiểm 4 trở lên, boss du hành' },
  myth_essence: { name: 'Tinh hoa thần thoại', icon: '🌈', from: 'Boss tầng 10 nguy hiểm 5, Hộ vệ cổ đại' },
};

export type Mats = Record<string, number>;

/** Refining recipes (instant-ish: `sec` each, several at once allowed: sec × qty, at most 60 s). Small smith XP. */
export const REFINE_RECIPES: { id: string; out: SmithMaterialId; qty: number; cost: Mats; station: SmithStation; smith: number; sec: number; xp: number }[] = [
  { id: 'rf_leather', out: 'leather', qty: 1, cost: { hide: 2 }, station: 'workbench', smith: 1, sec: 2, xp: 2 },
  { id: 'rf_copper', out: 'copper_ingot', qty: 1, cost: { copper_ore: 2, charcoal: 1 }, station: 'forge', smith: 5, sec: 2, xp: 3 },
  { id: 'rf_iron', out: 'iron_ingot', qty: 1, cost: { iron_ore: 2, charcoal: 1 }, station: 'forge', smith: 12, sec: 2, xp: 5 },
  { id: 'rf_steel', out: 'steel_ingot', qty: 1, cost: { iron_ingot: 2, charcoal: 2 }, station: 'forge', smith: 25, sec: 3, xp: 9 },
  { id: 'rf_plate', out: 'hard_plate', qty: 1, cost: { steel_ingot: 2, golem_core: 1 }, station: 'advanced_forge', smith: 35, sec: 3, xp: 16 },
  { id: 'rf_arcane', out: 'arcane_ingot', qty: 1, cost: { steel_ingot: 2, mana_crystal: 1 }, station: 'enchanted_forge', smith: 45, sec: 4, xp: 26 },
  { id: 'rf_ancient', out: 'ancient_ingot', qty: 1, cost: { arcane_ingot: 2, relic: 1 }, station: 'ancient_forge', smith: 60, sec: 4, xp: 45 },
];

// ---------------------------------------------------------------- stations

/** Building types. workbench exists already; the five forges are new BUILDINGS (place: not a wall; repairable with R). */
export type SmithStation = 'workbench' | 'forge' | 'advanced_forge' | 'enchanted_forge' | 'ancient_forge' | 'legendary_forge';
/** A better station does everything a lower one does. */
export const STATION_RANK: Record<SmithStation, number> = { workbench: 0, forge: 1, advanced_forge: 2, enchanted_forge: 3, ancient_forge: 4, legendary_forge: 5 };

export const SMITH_STATIONS: Record<SmithStation, { name: string; icon: string; tiers: EqTier[]; smith: number; hp: number; cost: Mats; desc: string }> = {
  workbench: { name: 'Bàn chế tạo', icon: '🛠️', tiers: [1], smith: 1, hp: 120, cost: { wood: 15, stone: 5 }, desc: 'Đồ thô sơ và dụng cụ cơ bản.' },
  forge: { name: 'Lò rèn', icon: '⚒️', tiers: [2, 3], smith: 5, hp: 300, cost: { stone: 40, clay: 10, wood: 20, charcoal: 10 }, desc: 'Nấu quặng; đồ đồng và đồ sắt.' },
  advanced_forge: { name: 'Lò rèn cao cấp', icon: '🏭', tiers: [4, 5], smith: 30, hp: 500, cost: { stone: 80, iron_ingot: 20, clay: 20, copper_ingot: 10, coin: 200 }, desc: 'Đồ thép và đồ gia cường.' },
  enchanted_forge: { name: 'Lò phù phép', icon: '🔮', tiers: [6], smith: 45, hp: 650, cost: { stone: 100, steel_ingot: 25, mana_crystal: 10, coin: 600 }, desc: 'Đồ phù phép.' },
  ancient_forge: { name: 'Lò cổ đại', icon: '🏛️', tiers: [7, 8], smith: 60, hp: 800, cost: { stone: 150, arcane_ingot: 20, relic: 10, coin: 1500 }, desc: 'Đồ cổ đại và đồ anh hùng.' },
  legendary_forge: { name: 'Lò huyền thoại', icon: '👑', tiers: [9, 10], smith: 85, hp: 1000, cost: { stone: 200, ancient_ingot: 20, soul_core: 6, relic: 20, coin: 5000 }, desc: 'Đồ truyền kỳ và đồ thần khí.' },
};
export const SMITH_STATION_IDS = Object.keys(SMITH_STATIONS) as SmithStation[];

export function stationForTier(tier: EqTier): SmithStation {
  return SMITH_STATION_IDS.find((s) => SMITH_STATIONS[s].tiers.includes(tier))!;
}

// ---------------------------------------------------------------- levels

export const SMITH_MAX = 100;
/** XP from level L to L + 1. */
export function smithNext(level: number): number {
  return level >= SMITH_MAX ? 0 : Math.round(30 + 9 * level + 0.35 * level * level);
}
/** XP of a finished craft of `tier`; worth little once far above it (keeps low-tier spam from levelling a master). */
export function smithCraftXp(tier: EqTier, smithLevel: number): number {
  const base = 25 * tier * (1 + 0.7 * (tier - 1));
  const over = Math.max(0, smithLevel - EQ_TIERS[tier].smith - 15);
  return Math.max(1, Math.round(base * Math.max(0.1, 1 - over / 30)));
}
/** XP of a repair that restored `restored` durability points on a tier item (only points really restored). */
export function smithRepairXp(tier: EqTier, restored: number): number {
  return Math.floor((restored / 40) * (1 + 0.5 * (tier - 1)));
}

// ---------------------------------------------------------------- plans (equipment blueprints)

/** From this tier on a recipe needs its plan. Tiers 1–2 are known by everyone. */
export const PLAN_MIN_TIER = 3;
export type PlanId = `${EqFamily}_t${EqTier}`;
export type PlanItemId = `plan_${EqFamily}_t${EqTier}`;
export const PLAN_FAMILIES: Record<EqFamily, { name: string; icon: string }> = {
  blade: { name: 'Kiếm và dao', icon: '🗡️' },
  heavy: { name: 'Rìu, giáo, búa', icon: '🔨' },
  ranged: { name: 'Cung và nỏ', icon: '🏹' },
  magic: { name: 'Vũ khí phép', icon: '🔮' },
  armor: { name: 'Giáp và khiên', icon: '🛡️' },
  jewel: { name: 'Trang sức', icon: '💍' },
};
export const EQ_FAMILIES = Object.keys(PLAN_FAMILIES) as EqFamily[];
export const PLAN_TIERS = EQ_TIER_IDS.filter((t) => t >= PLAN_MIN_TIER);

export function planId(family: EqFamily, tier: EqTier): PlanId {
  return `${family}_t${tier}`;
}
export function planItem(family: EqFamily, tier: EqTier): PlanItemId {
  return `plan_${family}_t${tier}`;
}
/** Where plans of a tier come from (UI hint; the server's tables follow it). Plans are normal items: tradable. */
export const PLAN_SOURCES: Partial<Record<EqTier, string>> = {
  3: 'Thương nhân, nhiệm vụ phụ, rương, quái tinh anh',
  4: 'Thương nhân thị trấn, nhiệm vụ phụ, ổ quái nguy hiểm 1–2',
  5: 'Ổ quái nguy hiểm 2–3, boss hầm ngục nguy hiểm 1–2',
  6: 'Ổ quái nguy hiểm 3–4, boss hầm ngục nguy hiểm 2–3, địa điểm ẩn',
  7: 'Ổ quái nguy hiểm 4–5, boss hầm ngục nguy hiểm 3',
  8: 'Boss hầm ngục nguy hiểm 4, boss du hành',
  9: 'Boss hầm ngục nguy hiểm 5, Hộ vệ cổ đại',
  10: 'Boss tầng 10 nguy hiểm 5, Hộ vệ cổ đại',
};

// ---------------------------------------------------------------- equipment recipes

/** Main metal per tier and what each family adds. Amounts × MASS of the base. */
const MAIN: Record<EqTier, Mats> = {
  1: { wood: 5, stone: 5 },
  2: { copper_ingot: 3, wood: 3 },
  3: { iron_ingot: 4, wood: 3 },
  4: { steel_ingot: 4, leather: 2 },
  5: { hard_plate: 3, steel_ingot: 3 },
  6: { arcane_ingot: 4, mana_crystal: 2 },
  7: { ancient_ingot: 4, relic: 2 },
  8: { ancient_ingot: 6, soul_core: 2 },
  9: { star_metal: 5, soul_core: 3, ancient_ingot: 4 },
  10: { star_metal: 8, myth_essence: 3, soul_core: 5 },
};
/** Family extra: { low: tiers 1–3, mid: 4–6, high: 7–10 }, × tier band amount. */
const EXTRA: Record<EqFamily, [Mats, Mats, Mats]> = {
  blade: [{ fiber: 3 }, { bone_dust: 2 }, { shadow_essence: 2 }],
  heavy: [{ fiber: 3 }, { stone: 20 }, { golem_core: 2 }],
  ranged: [{ fiber: 5 }, { wood: 20 }, { wolf_pelt: 3 }],
  magic: [{ herb: 3 }, { mana_crystal: 1 }, { shadow_essence: 3 }],
  armor: [{ fiber: 6 }, { leather: 3 }, { wolf_pelt: 3 }],
  jewel: [{ coin: 20 }, { coin: 150 }, { relic: 2 }],
};
/** The main metal of a tier (upgrade costs, shop.ts). */
export function mainMaterial(tier: EqTier): ItemId {
  return Object.keys(MAIN[tier])[0] as ItemId;
}
const MASS: Record<EqBase, number> = {
  sword: 1, greatsword: 1.5, axe: 1.2, spear: 1, hammer: 1.6, dagger: 0.7, bow: 1, crossbow: 1.4, staff: 1, wand: 0.7, holy_staff: 1.1, grimoire: 0.9,
  shield: 1.2, armor: 1.6, hands: 0.8, feet: 0.8, ring: 0.5, amulet: 0.6,
};

export interface SmithRecipe {
  id: string;
  base: EqBase;
  tier: EqTier;
  out: EqItemId;
  smith: number;
  station: SmithStation;
  cost: Mats;
  sec: number;
  plan: PlanId | null;
  /** Coins a smith NPC asks on top of the materials (tiers ≤ NPC_SMITH_MAX_TIER). */
  npcFee: number;
}

function recipe(base: EqBase, tier: EqTier): SmithRecipe {
  const fam = EQ_BASES[base].family;
  const cost: Mats = {};
  const add = (m: Mats, k: number) => {
    for (const [id, n] of Object.entries(m)) cost[id] = (cost[id] ?? 0) + Math.max(1, Math.round(n * k));
  };
  add(MAIN[tier], MASS[base]);
  add(EXTRA[fam][tier <= 3 ? 0 : tier <= 6 ? 1 : 2], fam === 'jewel' ? 1 : MASS[base]);
  return {
    id: `sm_${base}_t${tier}`,
    base,
    tier,
    out: eqId(base, tier),
    smith: EQ_TIERS[tier].smith,
    station: stationForTier(tier),
    cost,
    sec: Math.round(3 + 1.7 * tier),
    plan: tier >= PLAN_MIN_TIER ? planId(fam, tier) : null,
    npcFee: 15 * tier * tier,
  };
}
export const SMITH_RECIPES: SmithRecipe[] = EQ_TIER_IDS.flatMap((t) => EQ_BASE_IDS.map((b) => recipe(b, t)));
const BY_ID = new Map(SMITH_RECIPES.map((r) => [r.id, r]));
export function smithRecipe(id: string): SmithRecipe | undefined {
  return BY_ID.get(id);
}

/** Refining: at most this many units per job, and at most REFINE_MAX_SEC seconds in total. */
export const REFINE_MAX_QTY = 30;
export const REFINE_MAX_SEC = 60;
export type RefineRecipe = (typeof REFINE_RECIPES)[number];
export function refineRecipe(id: string): RefineRecipe | undefined {
  return REFINE_RECIPES.find((r) => r.id === id);
}
export function refineSec(r: RefineRecipe, qty: number): number {
  return Math.min(REFINE_MAX_SEC, r.sec * qty);
}
/** XP of refining `qty` units; like smithCraftXp it fades (to a tenth) far above the recipe's level. */
export function refineXp(r: RefineRecipe, qty: number, smithLevel: number): number {
  const over = Math.max(0, smithLevel - r.smith - 15);
  return Math.max(1, Math.round(r.xp * qty * Math.max(0.1, 1 - over / 30)));
}

export interface SmithView {
  smith: number;
  plans: ReadonlySet<string>;
  /** Best station rank in STATION_RANGE that the player may use (own or town), or −1. */
  station: number;
  count(item: string): number;
}
export interface SmithBlock {
  kind: 'smith' | 'plan' | 'station' | 'material';
  text: string;
  item?: string;
  have?: number;
  need?: number;
}
/** Every missing requirement (empty = can craft). `nameOf` names material items. */
export function smithBlock(r: SmithRecipe, v: SmithView, nameOf: (item: string) => string): SmithBlock[] {
  const out: SmithBlock[] = [];
  if (v.smith < r.smith) out.push({ kind: 'smith', text: `Cần cấp thợ rèn ${r.smith}`, have: v.smith, need: r.smith });
  if (r.plan && !v.plans.has(r.plan)) out.push({ kind: 'plan', text: `Chưa biết bản vẽ ${PLAN_FAMILIES[EQ_BASES[r.base].family].name} (${EQ_TIERS[r.tier].name})` });
  if (v.station < STATION_RANK[r.station]) out.push({ kind: 'station', text: `Đứng gần ${SMITH_STATIONS[r.station].name}` });
  for (const [item, need] of Object.entries(r.cost)) {
    const have = v.count(item);
    if (have < need) out.push({ kind: 'material', text: `Thiếu ${need - have} ${nameOf(item)}`, item, have, need });
  }
  return out;
}
/** Every missing requirement of refining `qty` units (empty = can refine). */
export function refineBlock(r: RefineRecipe, qty: number, v: SmithView, nameOf: (item: string) => string): SmithBlock[] {
  const out: SmithBlock[] = [];
  if (v.smith < r.smith) out.push({ kind: 'smith', text: `Cần cấp thợ rèn ${r.smith}`, have: v.smith, need: r.smith });
  if (v.station < STATION_RANK[r.station]) out.push({ kind: 'station', text: `Đứng gần ${SMITH_STATIONS[r.station].name}` });
  for (const [item, n] of Object.entries(r.cost)) {
    const have = v.count(item);
    const need = n * qty;
    if (have < need) out.push({ kind: 'material', text: `Thiếu ${need - have} ${nameOf(item)}`, item, have, need });
  }
  return out;
}
export const SMITH_MOVE = 1;
export const NPC_SMITH_MAX_TIER = 4;

// ---------------------------------------------------------------- quality

/** Odds (sum 1) of quality 0..4 for a smith `smithLevel` making a recipe of level `need`; `bonus` from talents (0..0.2). */
export function qualityOdds(smithLevel: number, need: number, bonus = 0): [number, number, number, number, number] {
  const s = Math.max(0, Math.min(1, (smithLevel - need) / 40 + bonus));
  const poor = 0.2 * (1 - s);
  const good = 0.15 + 0.2 * s;
  const exc = 0.04 + 0.16 * s;
  const master = 0.005 + 0.075 * s;
  return [poor, 1 - poor - good - exc - master, good, exc, master];
}
export function rollQuality(smithLevel: number, need: number, bonus = 0, rand: () => number = Math.random): Quality {
  let x = rand();
  const odds = qualityOdds(smithLevel, need, bonus);
  for (let i = 0; i < odds.length; i++) {
    x -= odds[i];
    if (x < 0) return i as Quality;
  }
  return 1;
}

// ---------------------------------------------------------------- repair

/** Fraction of the main materials a repair from 0 to full costs. */
export const REPAIR_FRACTION = 0.3;
/** Coins per tier² for a full repair by a smith NPC (no materials). */
export const NPC_REPAIR_COIN = 6;

/** Materials to repair `missing` (0..1) of an item yourself at stationForTier(tier) or better; at least 1 of the main one. */
export function repairMats(item: string, missing: number): Mats {
  const e = eqOf(item);
  const out: Mats = {};
  if (missing <= 0) return out;
  if (!e) return { wood: Math.max(1, Math.ceil(4 * missing)), stone: Math.max(1, Math.ceil(4 * missing)) }; // tools
  const [main, n] = Object.entries(MAIN[e.tier])[0];
  out[main] = Math.max(1, Math.ceil(n * MASS[e.base] * REPAIR_FRACTION * missing));
  return out;
}
/** Coins a smith NPC takes to repair `missing` (0..1) of an item, any tier. */
export function npcRepairCoins(item: string, missing: number): number {
  const t = eqOf(item)?.tier ?? 2;
  return missing <= 0 ? 0 : Math.max(1, Math.ceil(NPC_REPAIR_COIN * t * t * missing));
}
/** Smith level to repair tier items yourself: a bit below the level to craft them. */
export function repairSmithLevel(tier: EqTier): number {
  return Math.max(1, EQ_TIERS[tier].smith - 10);
}
