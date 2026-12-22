/**
 * World level (2026-12-21, level cap 100): how strong a monster is and what it is worth, from WHERE it is and the day.
 *
 * Monster level (MonsterState.lv, already with the elite / champion bonus):
 * - Home zone (within HOME_ZONE tiles of a home site or a friendly settlement, and everything that comes for a player or a
 *   home: raiders, blood moon, stalkers, day 1–2 hunters, settlement raids): hp / damage stay on the day curves (progression.ts
 *   monsterScale), so days alone never push homes beyond what they were before this round; homeLevel(day, night) is the level
 *   those curves are worth (night 1: 1, night 10: 5, at most 7).
 * - The wilds beyond: placeLevel(distance, region), 2 right outside the home zone up to WILD_LEVEL_MAX; the far wilds, the
 *   mountains and the city are the high-level places. Never weaker than the day curve.
 * - Lairs: LAIR_LEVELS by danger. Dungeons: dungeonLevel(danger, floor), 8 … 100. The world boss: GUARDIAN_LEVEL. World events: the
 *   level of the place where they happen.
 *
 * Curves: hp and damage have SEPARATE curves by level (LEVEL_HP, LEVEL_DAMAGE: nodes with geometric interpolation), tuned
 * with server/scripts/balance-sim.ts against a reference player (equipment tier of the level, rarity 1, +2, no talents or skills):
 * normal monster 3–6 s to kill, elite 12–25 s, lair boss alone 60–150 s, 6–12 normal hits to die. test-balance asserts it.
 *
 * Zones (rework phase 5): on a full-size map, zonePlaceLevel / lairLevelAt / dungeonLevelAt use the zone's level range
 *   (zones.ts zoneLevelAt) instead of distance and danger; the start zone is clamped to START_LEVEL_CAP.
 *
 * Rewards: XP grows with the monster's level (xpLevelMult) but counts at most XP_ABOVE levels above the player, and shrinks
 * when the monster is more than XP_GRACE levels below (xpGapMult). Loot (equipment tier, plans, rare materials) uses
 * lootLevel = min(place level, player level + LOOT_ABOVE), so a strong friend can't carry a level-10 player to tier-9 loot.
 */
import type { RegionId } from './atlas';
import { EQ_TIERS, EQ_TIER_IDS, type EqTier } from './equipment';
import { monsterScale } from './progression';
import { EQ_FAMILIES, PLAN_MIN_TIER, planItem, type PlanItemId, type SmithMaterialId } from './smithing';
import type { MonsterKind, MonsterTier } from './types';
import { MAP_H, MAP_W } from './constants';
import { START_LEVEL_CAP, ZONES, zoneAt, zoneLevelAt } from './zones';

export const MONSTER_LEVEL_MAX = 100;

// ---------------------------------------------------------------- where

/** Tiles around every home site and friendly settlement that stay on the day curve. */
export const HOME_ZONE = 30;
export const WILD_LEVEL_MAX = 60;
/** Levels per tile beyond HOME_ZONE. */
export const WILD_LEVEL_PER_TILE = 0.4;
/** Extra levels of a region (reached REGION_RAMP tiles beyond the home zone). */
export const REGION_LEVEL: Record<RegionId, number> = { forest: 0, grassland: 0, riverlands: 1, wild: 4, mountain: 10, city: 18 };
export const REGION_RAMP = 12;

/** The level the day curve (monsterScale) is worth: the lowest level whose hp × damage reach it. */
export function homeLevel(day: number, night: boolean): number {
  const h = monsterScale(day, night);
  let lv = 1;
  while (lv < MONSTER_LEVEL_MAX && levelScale(lv + 0.5).hp * levelScale(lv + 0.5).damage < h.hp * h.damage) lv++;
  return lv;
}

/** Level of the wilds `dist` tiles from the nearest home site / friendly settlement; 0 inside the home zone. */
export function placeLevel(dist: number, region: RegionId): number {
  const d = dist - HOME_ZONE;
  if (!(d > 0)) return 0;
  const lv = 2 + WILD_LEVEL_PER_TILE * d + REGION_LEVEL[region] * Math.min(1, d / REGION_RAMP);
  return Math.max(1, Math.min(WILD_LEVEL_MAX, Math.round(lv)));
}

/** Level of a lair's monsters by danger 1..5. */
export const LAIR_LEVELS = [4, 11, 25, 42, 62] as const;
export function lairLevel(danger: number): number {
  return LAIR_LEVELS[clampDanger(danger) - 1];
}

/** Dungeon levels by the lair's danger: [floor 1, floor 10]. */
export const DUNGEON_LEVELS: readonly (readonly [number, number])[] = [[8, 20], [18, 34], [32, 50], [48, 70], [68, 100]];
export function dungeonLevel(danger: number, floor: number): number {
  const [a, b] = DUNGEON_LEVELS[clampDanger(danger) - 1];
  const f = Math.max(1, Math.min(10, Math.floor(floor)));
  return Math.round(a + ((b - a) * (f - 1)) / 9);
}

// ---------------------------------------------------------------- zones (rework phase 5, zones.ts)

/**
 * Zones only exist on a full-size world (MAP_W × MAP_H, zones.ts): smaller maps (old saves, tests) keep the old rules.
 * In a ring / island zone the level of a place is zoneLevelAt (zone.min at its inner edge → zone.max at the outer edge); the start
 * zone keeps the home-distance curve (placeLevel) clamped to START_LEVEL_CAP.
 */
export function zonedMap(w: number, h: number): boolean {
  return w >= MAP_W && h >= MAP_H;
}
/** Place level with zones: `oldPlace` is placeLevel(...) of the spot (0 = home zone). */
export function zonePlaceLevel(x: number, y: number, w: number, h: number, oldPlace: number): number {
  if (!zonedMap(w, h)) return oldPlace;
  const z = zoneLevelAt(x, y, w, h);
  return z ?? Math.min(START_LEVEL_CAP, oldPlace);
}
/** Lair levels of the start zone by danger (the old LAIR_LEVELS go far past the start zone's 1–10). */
export const START_LAIR_LEVELS = [3, 5, 7, 9, 12] as const;
/** Ring lairs: zone level of the spot + this × (danger − 3), kept inside the zone's range. */
export const ZONE_LAIR_DANGER_STEP = 2;
/** Level of a lair at (x, y): zones on a full-size world, else the old lairLevel(danger). */
export function lairLevelAt(danger: number, x: number, y: number, w: number, h: number): number {
  if (!zonedMap(w, h)) return lairLevel(danger);
  const zl = zoneLevelAt(x, y, w, h);
  if (zl === null) return START_LAIR_LEVELS[clampDanger(danger) - 1];
  const z = ZONES[zoneAt(x, y, w, h)];
  return Math.max(z.min, Math.min(z.max, Math.round(zl + ZONE_LAIR_DANGER_STEP * (clampDanger(danger) - 3))));
}
/** Levels a dungeon climbs from floor 1 (its lair's level) to floor 10, past the zone's max. */
export const ZONE_DUNGEON_RISE = 8;
/** Dungeon level of floor `floor` of the dungeon under the lair at (x, y) of `danger`; old rules on small maps. */
export function dungeonLevelAt(danger: number, floor: number, x: number, y: number, w: number, h: number): number {
  if (!zonedMap(w, h)) return dungeonLevel(danger, floor);
  const a = lairLevelAt(danger, x, y, w, h);
  const top = zoneAt(x, y, w, h) === 'start' ? START_LEVEL_CAP + 4 : ZONES[zoneAt(x, y, w, h)].max + ZONE_DUNGEON_RISE;
  const b = Math.min(MONSTER_LEVEL_MAX, Math.max(a, top));
  const f = Math.max(1, Math.min(10, Math.floor(floor)));
  return Math.round(a + ((b - a) * (f - 1)) / 9);
}

/** Hộ vệ cổ đại: a group fight for level ~50 characters. */
export const GUARDIAN_LEVEL = 50;

/** The traveling boss (events.ts) is 2 levels above the average player outside, within this range. */
export const TRAVEL_BOSS_LEVEL = [4, 75] as const;

/** Content level of a side quest by the danger 1..5 of its target (reward xp and coins × xpLevelMult of it). */
export const QUEST_LEVELS = [4, 11, 25, 42, 62] as const;
export function questLevel(danger: number): number {
  return QUEST_LEVELS[clampDanger(danger) - 1];
}

function clampDanger(d: number): number {
  return Math.max(1, Math.min(5, Math.floor(d) || 1));
}

// ---------------------------------------------------------------- how strong

type Curve = readonly (readonly [number, number])[];
/** Max hp multiplier over the kind's base (a zombie has 45) by monster level. */
export const LEVEL_HP: Curve = [[1, 1], [3, 1.8], [5, 4], [10, 10], [20, 18], [30, 29], [40, 42.5], [50, 49], [60, 68], [70, 92.5], [80, 106], [90, 140], [100, 194]];
/** Damage multiplier over the kind's base (8–10 for normal monsters) by monster level. */
export const LEVEL_DAMAGE: Curve = [[1, 1], [3, 1.4], [5, 2.4], [10, 5], [20, 11.5], [30, 21], [40, 30], [50, 37], [60, 50], [70, 66], [80, 77], [90, 99], [100, 131]];

function curveAt(c: Curve, level: number): number {
  const l = Math.max(1, Math.min(MONSTER_LEVEL_MAX, level));
  for (let i = 1; i < c.length; i++) {
    const [a, va] = c[i - 1];
    const [b, vb] = c[i];
    if (l <= b) return va * (vb / va) ** ((l - a) / (b - a));
  }
  return c[c.length - 1][1];
}

/** HP and damage multipliers of a level-`level` monster of the wilds, lairs and dungeons. */
export function levelScale(level: number): { hp: number; damage: number } {
  return { hp: curveAt(LEVEL_HP, level), damage: curveAt(LEVEL_DAMAGE, level) };
}

/** Level and multipliers of an open-world monster: place = placeLevel (0 = home zone / came for a player or a home). */
export function worldMonster(place: number, day: number, night: boolean): { level: number; hp: number; damage: number } {
  const home = monsterScale(day, night);
  const hl = homeLevel(day, night);
  if (place <= 0) return { level: hl, ...home };
  const s = levelScale(place);
  return { level: Math.max(place, hl), hp: Math.max(home.hp, s.hp), damage: Math.max(home.damage, s.damage) };
}

/** Chúa ổ (lair boss, event boss): HP × this on top of levelScale. */
export const LAIR_BOSS_HP = 0.85;
/** World boss: × these on top of levelScale(GUARDIAN_LEVEL) (its base stats are already a boss's). */
export const GUARDIAN_HP = 0.45;
export const GUARDIAN_DAMAGE = 0.75;
export function guardianScale(): { hp: number; damage: number } {
  const s = levelScale(GUARDIAN_LEVEL);
  return { hp: s.hp * GUARDIAN_HP, damage: s.damage * GUARDIAN_DAMAGE };
}

/** HP / damage multipliers of floor `floor` in the dungeon of rank `rank` (= lair danger − 1; the admin gate: 0), by its level. */
export function dungeonScale(floor: number, rank: number): { hp: number; damage: number } {
  return levelScale(dungeonLevel(rank + 1, floor));
}

/** The day tierChance uses for elites at a place level (far places have as many elites as late days). */
export function eliteDay(day: number, level: number): number {
  return Math.max(day, Math.min(16, 1 + Math.floor(level / 4)));
}

// ---------------------------------------------------------------- XP

/** From this monster level on kill XP grows. */
export const XP_LEVEL_FROM = 10;
export const XP_LEVEL_RATE = 0.015;
/** Kill XP counts at most this many levels above the player. */
export const XP_ABOVE = 8;
/** A monster this many levels below the player still pays in full; then −5 % per level down to XP_MIN. */
export const XP_GRACE = 10;
export const XP_GAP_RATE = 0.05;
export const XP_MIN = 0.1;

/** XP (and lair, event, quest reward) multiplier of content level `level`: 1 up to level 10, 30: 1.3, 60: 1.75, 100: 2.35. */
export function xpLevelMult(level: number): number {
  return 1 + XP_LEVEL_RATE * Math.max(0, Math.min(MONSTER_LEVEL_MAX, level) - XP_LEVEL_FROM);
}
/** Multiplier for content far below the player. */
export function xpGapMult(playerLevel: number, level: number): number {
  return Math.max(XP_MIN, Math.min(1, 1 - XP_GAP_RATE * Math.max(0, playerLevel - level - XP_GRACE)));
}
/** XP multiplier of a kill (over MonsterDef.xp × tier mult) for a player of `playerLevel`. */
export function killXpMult(playerLevel: number, monsterLv: number): number {
  return xpLevelMult(Math.min(monsterLv, playerLevel + XP_ABOVE)) * xpGapMult(playerLevel, monsterLv);
}
/**
 * Multiplier of one-off rewards (lair claims, events, side quests, raids) of content level `level`: no penalty for easy
 * content (it can be done once), and at most the player's own level + LOOT_ABOVE.
 */
export function rewardMult(playerLevel: number, level: number): number {
  return xpLevelMult(Math.min(level, playerLevel + LOOT_ABOVE));
}

// ---------------------------------------------------------------- loot

/** Loot counts at most this many levels above the player who gets it. */
export const LOOT_ABOVE = 10;
export function lootLevel(placeLv: number, playerLevel: number): number {
  return Math.max(1, Math.min(MONSTER_LEVEL_MAX, placeLv, playerLevel + LOOT_ABOVE));
}
/** The best equipment tier whose level requirement is ≤ `level`. */
export function eqTierAt(level: number): EqTier {
  let out: EqTier = 1;
  for (const t of EQ_TIER_IDS) if (EQ_TIERS[t].level <= level) out = t;
  return out;
}
/** Chance that a drop is one tier lower than the best of its loot level. */
export const DROP_LOWER_CHANCE = 0.35;
/** Equipment tier of a drop at `loot` (lootLevel). `best`: always the top one (final bosses). */
export function dropEqTier(loot: number, best = false, rand: () => number = Math.random): EqTier {
  const t = eqTierAt(loot);
  return !best && t > 1 && rand() < DROP_LOWER_CHANCE ? ((t - 1) as EqTier) : t;
}

export type PlanSource = 'elite' | 'champion' | 'chest' | 'lair' | 'dungeon_boss' | 'dungeon_final' | 'travel_boss' | 'guardian' | 'quest';
/** Chance of one plan (blueprint, smithing.ts) per reward; equal families. Follows smithing.ts PLAN_SOURCES. */
export const PLAN_CHANCE: Record<PlanSource, number> = {
  elite: 0.03, champion: 0.1, chest: 0.04, lair: 0.5, dungeon_boss: 0.2, dungeon_final: 1, travel_boss: 0.6, guardian: 1, quest: 0.25,
};
/** Tiers a source can give; `danger` for lairs and dungeons, `level` = content level (chests, elites, quests). */
export function planTiers(source: PlanSource, danger: number, level: number): EqTier[] {
  const d = clampDanger(danger);
  switch (source) {
    case 'elite':
    case 'champion':
      return level >= 4 ? [3] : [];
    case 'chest':
      return level >= 40 ? [6] : level >= 4 ? [3] : [];
    case 'quest':
      return level >= 10 ? [3, 4] : level >= 4 ? [3] : [];
    case 'lair':
      return ([[4], [4, 5], [5, 6], [6, 7], [7]] as EqTier[][])[d - 1];
    case 'dungeon_boss':
      return ([[5], [5, 6], [6, 7], [8], [9]] as EqTier[][])[d - 1];
    case 'dungeon_final':
      return ([[5], [6], [7], [8], [10]] as EqTier[][])[d - 1];
    case 'travel_boss':
      return [8];
    case 'guardian':
      return [9, 10];
  }
}
/**
 * Rolls a plan for one player: a tier whose level is above player level + LOOT_ABOVE goes down to the best allowed one
 * (at least PLAN_MIN_TIER); null when the chance fails or nothing is allowed.
 */
export function rollPlan(source: PlanSource, o: { danger?: number; level?: number; playerLevel: number }, rand: () => number = Math.random): PlanItemId | null {
  const tiers = planTiers(source, o.danger ?? 1, o.level ?? 1);
  if (!tiers.length || rand() >= PLAN_CHANCE[source]) return null;
  const want = tiers[Math.min(tiers.length - 1, Math.floor(rand() * tiers.length))];
  const t = Math.min(want, eqTierAt(o.playerLevel + LOOT_ABOVE)) as EqTier;
  if (t < PLAN_MIN_TIER) return null;
  return planItem(EQ_FAMILIES[Math.min(EQ_FAMILIES.length - 1, Math.floor(rand() * EQ_FAMILIES.length))], t);
}

/** Character level a receiver needs for the rare smithing materials (they are for equipment about 10 levels above). */
export const MATERIAL_MIN_LEVEL: Partial<Record<SmithMaterialId, number>> = { mana_crystal: 8, soul_core: 45, star_metal: 60, myth_essence: 75 };

export type MaterialSource =
  | { from: 'kill'; kind: MonsterKind; tier?: MonsterTier; level: number; floor?: number }
  | { from: 'dungeon_boss'; danger: number; floor: number }
  | { from: 'lair'; danger: number }
  | { from: 'travel_boss' }
  | { from: 'guardian' };

/** Rare smithing materials one player gets from a source (smithing.ts SMITH_MATERIALS `from`). */
export function rollMaterials(s: MaterialSource, playerLevel: number, rand: () => number = Math.random): Partial<Record<SmithMaterialId, number>> {
  const out: Partial<Record<SmithMaterialId, number>> = {};
  const add = (id: SmithMaterialId, n: number) => {
    // Fractions are chances of one more.
    const q = Math.floor(n) + (rand() < n % 1 ? 1 : 0);
    if (q > 0 && playerLevel >= (MATERIAL_MIN_LEVEL[id] ?? 1)) out[id] = (out[id] ?? 0) + q;
  };
  switch (s.from) {
    case 'kill': {
      let n = s.tier === 'champion' ? 1.5 : s.tier === 'elite' ? 0.4 : 0;
      if (s.kind === 'necromancer') n += 0.25;
      if ((s.floor ?? 0) >= 3) n += 0.06;
      if (n > 0 && s.level >= 8) add('mana_crystal', n);
      break;
    }
    case 'dungeon_boss': {
      const d = clampDanger(s.danger);
      const last = s.floor >= 10;
      if (s.floor >= 3) add('mana_crystal', 1 + 0.3 * d);
      if (d >= 3) add('soul_core', (d === 3 ? 0.35 : d === 4 ? 0.7 : 1.2) * (last ? 2 : 1));
      if (d >= 4) add('star_metal', (d === 4 ? 0.35 : 1) * (last ? 2 : 1));
      if (d >= 5 && last) add('myth_essence', 2);
      break;
    }
    case 'lair': {
      const d = clampDanger(s.danger);
      if (d >= 2) add('mana_crystal', d);
      if (d >= 4) add('soul_core', d - 2);
      break;
    }
    case 'travel_boss':
      add('mana_crystal', 3);
      add('star_metal', 2);
      break;
    case 'guardian':
      add('star_metal', 1);
      add('myth_essence', 1);
      break;
  }
  return out;
}
