/**
 * Dungeons (hầm ngục), added 2026-12-17 (same protocol version) at the user's request: "khi diệt ổ quái tạo 1 map
 * mới hầm ngục, hầm ngục có 10 tầng có quái có boss, diệt quái diệt boss sẽ có thêm phần thưởng".
 *
 * Gate: killing a nest boss (Chúa ổ) opens a dungeon gate (Cổng hầm ngục, Landmark kind 'dungeon', id "dg<n>") on
 * the nest's tile, for DUNGEON_GATE_SEC seconds of open-world time. A nest has at most one gate: destroying it again
 * replaces the old gate (players already inside the old dungeon carry on). The dungeon's strength is fixed when the
 * gate opens: rank = the tier of the nest that was beaten (×nestPower(rank)) and the day.
 *
 * Inside: DUNGEON_FLOORS floors, each its own small map (walls and floor tiles, Terrain.DungeonFloor / DungeonWall)
 * of rooms and corridors, generated when someone first reaches it. Every floor has an exit portal where players
 * arrive (E within INTERACT_RANGE, or the HUD button: leave), floorMonsterCount(floor) monsters and one boss,
 * Chúa hầm ngục (dungeon_lord), in the room farthest from the exit, next to the stairs down. Killing the boss opens
 * the stairs of that floor for everyone (C2S dungeonDown within INTERACT_RANGE); the boss of the last floor is the
 * final boss (×DUNGEON_FINAL_BOSS) and clears the dungeon. Dead monsters never come back in that dungeon.
 *
 * Entering (C2S dungeonEnter within INTERACT_RANGE of an open gate) puts you at the exit portal of floor 1, or of
 * any floor up to the deepest one reached in that dungeon (`floor`, default the deepest). Several players share one
 * dungeon (co-op); everyone on the same floor sees each other. The client switches maps by a new `welcome` carrying
 * `dungeon` (and back to the open world by a plain `welcome`).
 *
 * Rules inside: no night fog, no house actions, no gathering, no drinking, crafting only without a station; market,
 * shop, trade, chat work. A player inside does not guard their house (it is treated like an absent owner: no raid
 * against it, no armor loss). Moving between maps cancels an open trade and closes an open chest. Dying inside sends
 * you home at respawn (nothing is lost). Leaving (C2S dungeonLeave), disconnecting or the world closing puts you
 * back at the gate's tile in the open world. Dungeons are not saved: a server restart ends them.
 *
 * Rewards: every dungeon kill pays the monster's drops and def.xp × dungeonKillBonus(floor).xpMult, plus coins and a
 * chance of a crystal (Tinh thạch 🔷, for tier 2 / 3 gear). A floor boss rewards everyone who dealt at least
 * DUNGEON_LOOT_MIN_SHARE of its max HP with dungeonBossReward(floor, rank): coins, crystals, XP, ancient shards from
 * floor 5, and a chance of a random gear piece (gear.ts) whose tier grows with the floor; the final boss always drops
 * a tier 3 piece and is announced to everyone.
 */
import { nestPower } from './constants';
import type { GearTier } from './types';

export const DUNGEON_FLOORS = 10;
/** A gate stays open this many seconds of open-world time after its nest boss died. */
export const DUNGEON_GATE_SEC = 1200;
/** Side of a generated floor map, in tiles (walls included). */
export const DUNGEON_MAP_SIZE = 48;
/** A floor boss rewards players who dealt at least this fraction of its max HP. */
export const DUNGEON_LOOT_MIN_SHARE = 0.05;
/** The last floor's boss: extra HP and damage on top of dungeonScale. */
export const DUNGEON_FINAL_BOSS = { hp: 2.5, damage: 1.3 } as const;
/**
 * Floor boss slam (like the world boss): every `every` s while fighting, a telegraph of `radius` tiles for `delay` s,
 * then `mult` × its hit damage to players inside.
 */
export const DUNGEON_BOSS_SLAM = { every: 5, radius: 2.6, delay: 1.0, mult: 1.6 } as const;
/**
 * Buff 2026-12-17 (user: "buff x3 sức mạnh quái hầm ngục, quái chạy chậm quá, boss thì yếu"): every dungeon monster
 * has × DUNGEON_POWER HP and damage on top of dungeonScale, moves × DUNGEON_SPEED_MULT (at most DUNGEON_SPEED_MAX
 * tiles/s; players walk 3.5).
 */
export const DUNGEON_POWER = 3;
export const DUNGEON_SPEED_MULT = 1.4;
export const DUNGEON_SPEED_MAX = 4.5;
/**
 * Chúa hầm ngục on top of DUNGEON_POWER (2026-12-17): × hpMult HP, walks `speed` tiles/s, reaches `reach` tiles
 * farther, and has skills like the open-world bosses (all telegraphed by a red circle):
 * - charge (lao tới): a target between minDist and maxDist steps gets a warning circle at its spot for `delay` s, then
 *   the boss rushes there at `dashSpeed` (along the corridors, at most `dashMax` s); players within `radius` of where
 *   it stops take `mult` × its hit;
 * - summon (gọi quân): `count` skeletons appear around it. Since the RPG overhaul (2026-12-18) the server's BOSS_PHASES
 *   (server/src/bossSkills.ts) decide when (66% and 40% hp, from phase 2); `at` is no longer used.
 * - enrage (cuồng nộ): below `below` of its max HP it moves `speed` × faster and attacks and casts `rate` × as often.
 */
export const DUNGEON_BOSS = {
  hpMult: 1.5,
  speed: 3.2,
  reach: 0.5,
  charge: { every: 6, minDist: 3, maxDist: 10, delay: 0.7, dashSpeed: 10, dashMax: 1.5, radius: 1.5, mult: 1.3 },
  summon: { at: [0.6, 0.3], count: 3 },
  enrage: { below: 0.3, speed: 1.3, rate: 1.4 },
} as const;

/** Walking speed of a dungeon monster whose kind walks `base` tiles/s in the open world. */
export function dungeonSpeed(base: number): number {
  return Math.min(DUNGEON_SPEED_MAX, base * DUNGEON_SPEED_MULT);
}
/** Client: light radius (tiles) around each player and the portals in the dark dungeon. */
export const DUNGEON_LIGHT = 5;

/** Normal monsters on a floor (the boss comes on top): 6 + floor. */
export function floorMonsterCount(floor: number): number {
  return 6 + Math.max(1, Math.floor(floor));
}

/**
 * HP and damage multipliers of every monster on `floor` of a dungeon opened on `day` from a nest of tier `rank`,
 * fixed when the floor is generated: (1 + 0.25·(floor − 1)) HP and (1 + 0.12·(floor − 1)) damage, times the day
 * growth of daytime monsters (1 + 0.08·(day − 1) HP, 1 + 0.1·(day − 1) damage), times nestPower(rank), times
 * DUNGEON_POWER (3, since 2026-12-17).
 */
export function dungeonScale(floor: number, day: number, rank: number): { hp: number; damage: number } {
  const f = Math.max(0, Math.floor(floor) - 1);
  const d = Math.max(0, Math.floor(day) - 1);
  const p = nestPower(rank);
  const k = DUNGEON_POWER;
  return { hp: (1 + 0.25 * f) * (1 + 0.08 * d) * p * k, damage: (1 + 0.12 * f) * (1 + 0.1 * d) * p * k };
}

/** Extra pay for each dungeon kill (not the bosses): def.xp × xpMult, `coins` coins, a crystal with `crystalChance`. */
export function dungeonKillBonus(floor: number): { xpMult: number; coins: number; crystalChance: number } {
  const f = Math.max(1, Math.floor(floor));
  return { xpMult: 1 + 0.2 * (f - 1), coins: Math.ceil(f / 2), crystalChance: Math.min(0.6, 0.15 + 0.04 * f) };
}

export interface DungeonBossReward {
  coins: number;
  crystals: number;
  xp: number;
  shards: number;
  /** Tier of the gear piece that may drop (a random part of that tier). */
  gearTier: GearTier;
  /** Chance of the gear piece, per helper (1 on the last floor). */
  gearChance: number;
}

/**
 * Reward of a floor boss for each helper (≥ DUNGEON_LOOT_MIN_SHARE of its HP): (20 + 10·floor) × power coins
 * (doubled on the last floor), 2 + floor crystals, (60 + 30·floor) × power XP, ancient shards (1 from floor 5,
 * 2 on the last floor), and a gear piece: tier 1 on floors 1–3, tier 2 on 4–7, tier 3 on 8–10, with chance
 * 0.15 + 0.05·floor (always on the last floor). power = nestPower(rank).
 */
export function dungeonBossReward(floor: number, rank: number): DungeonBossReward {
  const f = Math.max(1, Math.min(DUNGEON_FLOORS, Math.floor(floor)));
  const p = nestPower(rank);
  const last = f >= DUNGEON_FLOORS;
  return {
    coins: Math.round((20 + 10 * f) * p * (last ? 2 : 1)),
    crystals: 2 + f,
    xp: Math.round((60 + 30 * f) * p),
    shards: last ? 2 : f >= 5 ? 1 : 0,
    gearTier: f <= 3 ? 1 : f <= 7 ? 2 : 3,
    gearChance: last ? 1 : Math.min(1, 0.15 + 0.05 * f),
  };
}
