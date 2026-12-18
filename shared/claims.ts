/**
 * Land claims around cores (nhà chính). Inside another player's claim you cannot build,
 * unless that player is in your town. Outside every claim anyone may build.
 * Server enforces; client uses the same helpers for the build preview.
 */
import { HOME_CLAIM_RADIUS } from './build';

export interface ClaimCore {
  x: number; // core tile
  y: number;
  owner: string; // username
  town?: string | null; // owner's town id
}

/** Tile (tx, ty) lies inside the core's claim (tile center to tile center). */
export function inClaim(core: ClaimCore, tx: number, ty: number): boolean {
  const dx = tx - core.x;
  const dy = ty - core.y;
  const r = HOME_CLAIM_RADIUS;
  return dx * dx + dy * dy <= r * r;
}

/** Same owner, or both in the same town. */
export function sharesClaim(core: ClaimCore, username: string, town: string | null | undefined): boolean {
  return core.owner === username || (!!town && core.town === town);
}

/**
 * The core that controls the tile: among cores whose claim contains it, the nearest one
 * (ties: owner name order, so every client and the server agree).
 * Overlapping claims are therefore split down the middle instead of blocking both owners.
 */
export function controllingCore(cores: Iterable<ClaimCore>, tx: number, ty: number): ClaimCore | null {
  let best: ClaimCore | null = null;
  let bestD = Infinity;
  for (const c of cores) {
    if (!inClaim(c, tx, ty)) continue;
    const dx = tx - c.x;
    const dy = ty - c.y;
    const d = dx * dx + dy * dy;
    if (
      !best ||
      d < bestD ||
      (d === bestD && c.owner < best.owner)
    ) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** The core whose claim forbids `username` from building on the tile, or null if building is allowed. */
export function blockingClaim(cores: Iterable<ClaimCore>, tx: number, ty: number, username: string, town: string | null | undefined): ClaimCore | null {
  const c = controllingCore(cores, tx, ty);
  return c && !sharesClaim(c, username, town) ? c : null;
}
