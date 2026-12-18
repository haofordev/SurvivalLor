/**
 * Home cores (build mode, 2026-12-18; see build.ts). Every player owns one `core` building, placed by the server the
 * first time the player enters a world: respawn point, storage, sleep, and a claim of HOME_CLAIM_RADIUS. No fence, no
 * armor, no levels any more (v3 house mode is gone: fenceRadius, insideFence, fenceSeparates, inFog, safeRadius,
 * houseMaxArmor, reinforce were removed).
 */
import { EARLY_DAYS } from './constants';
import { HOME_CLAIM_RADIUS, SAFE_RADIUS } from './build';

export interface HouseLike {
  x: number; // core tile
  y: number;
}

/** Distance from a float position to the core's tile center. */
export function houseDist(h: HouseLike, x: number, y: number): number {
  return Math.hypot(x - (h.x + 0.5), y - (h.y + 0.5));
}

/** Float position (x, y) is inside the core's claim. */
export function insideClaim(h: HouseLike, x: number, y: number): boolean {
  return houseDist(h, x, y) < HOME_CLAIM_RADIUS;
}

/** Inside the claim of some core (any owner). */
export function insideAnyClaim(cores: Iterable<HouseLike>, x: number, y: number): boolean {
  for (const c of cores) if (insideClaim(c, x, y)) return true;
  return false;
}

/** The position is in monster territory (vùng săn) for the owner of `home` on `day` (days 1..EARLY_DAYS). */
export function inDangerZone(day: number, home: HouseLike | null, x: number, y: number): boolean {
  if (!home || day > EARLY_DAYS) return false;
  return houseDist(home, x, y) > SAFE_RADIUS;
}
