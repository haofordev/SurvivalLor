/**
 * Houses (v3). Every player owns one house: the `core` building, placed by the server the first time
 * the player enters a world. Its fence is a circle of radius fenceRadius(level) around the house tile
 * center. While the house has armor (BuildingState.hp > 0) monsters cannot cross the fence and hit it
 * instead; at 0 armor the fence is broken and monsters walk in. Players always pass freely.
 * The house is never destroyed. Server enforces; the client uses the same helpers for drawing and UI.
 */
import { EARLY_DAYS, REINFORCE_ARMOR, REINFORCE_PER_LEVEL, SAFE_SCALE } from './constants';
import { coreLevelDef } from './data';
import type { Cost } from './types';

export interface HouseLike {
  x: number; // house tile
  y: number;
  level: number;
}

export function fenceRadius(level: number): number {
  return coreLevelDef(level).claimRadius;
}

/** Max armor of a house: the level's armor plus REINFORCE_ARMOR per reinforcement. */
export function houseMaxArmor(level: number, reinforce = 0): number {
  return coreLevelDef(level).armor + Math.max(0, reinforce) * REINFORCE_ARMOR;
}

/** How many reinforcements a house of this level may have in total. */
export function maxReinforce(level: number): number {
  return level * REINFORCE_PER_LEVEL;
}

/** Cost of the next reinforcement when `done` have been made (before the carpenter talent). */
export function reinforceCost(done: number): Cost {
  return { stone: 6 + 3 * Math.max(0, done), wood: 4 };
}

/** Distance from a float position to the house's center. */
export function houseDist(h: HouseLike, x: number, y: number): number {
  return Math.hypot(x - (h.x + 0.5), y - (h.y + 0.5));
}

/** Float position (x, y) is inside the house's fence. */
export function insideFence(h: HouseLike, x: number, y: number): boolean {
  return houseDist(h, x, y) < fenceRadius(h.level);
}

/** A house as the fence rules need it: armor (hp) > 0 = intact fence. BuildingState and the server's Building fit. */
export interface FencedHouse {
  x: number;
  y: number;
  level?: number;
  hp: number;
}

/**
 * Some intact fence (house with armor > 0) has one point inside and the other outside.
 * Melee never crosses it, either way: players cannot hit monsters on the other side (a bow can, see
 * ItemDef.ranged), and monsters hit the fence instead of the player.
 */
export function fenceSeparates(houses: Iterable<FencedHouse>, ax: number, ay: number, bx: number, by: number): boolean {
  for (const b of houses) {
    if (b.hp <= 0) continue;
    const h = { x: b.x, y: b.y, level: b.level ?? 1 };
    if (insideFence(h, ax, ay) !== insideFence(h, bx, by)) return true;
  }
  return false;
}

/** Inside the fence of some house (any owner, intact or broken). */
export function insideAnyFence(houses: Iterable<{ x: number; y: number; level?: number }>, x: number, y: number): boolean {
  for (const b of houses) if (insideFence({ x: b.x, y: b.y, level: b.level ?? 1 }, x, y)) return true;
  return false;
}

/**
 * Night fog (màn sương): at night, outside every house fence. See FOG_* in constants.ts for what it does.
 * `night` is isNight(t, dayFraction).
 */
export function inFog(night: boolean, houses: Iterable<{ x: number; y: number; level?: number }>, x: number, y: number): boolean {
  return night && !insideAnyFence(houses, x, y);
}

/** Days 1..EARLY_DAYS: beyond this distance from your own house is monster territory (fence radius × SAFE_SCALE). */
export function safeRadius(level: number): number {
  return fenceRadius(level) * SAFE_SCALE;
}

/** The position is in monster territory (vùng ổ quái) for the owner of `home` on `day`. */
export function inDangerZone(day: number, home: HouseLike | null, x: number, y: number): boolean {
  if (!home || day > EARLY_DAYS) return false;
  return houseDist(home, x, y) > safeRadius(home.level);
}
