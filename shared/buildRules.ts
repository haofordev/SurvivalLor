/**
 * Where players may NOT build (2026-12-18, "13 problems" item 8; agent W). Shared by the server's placementError
 * (buildings.ts, authoritative) and the client's placement ghost (the reason is shown under the ghost). Numbers chosen
 * by Claude, not yet approved by the user.
 *
 * On top of build.ts (range, claims, BUILD_LIMIT, free tile):
 * - Never on Road, Pavement, Bridge, BrokenBridge, Shallow (fords, river and lake edges), Water, Mountain, or inside a
 *   ruined building (Wall / Floor).
 * - Never within BRIDGE_END_MARGIN tiles of a bridge tile (the bridge ends stay open), nor within FORD_MARGIN of a
 *   ford (isFordTile: wading water across a river, away from deep water).
 * - Never inside a mountain pass (its location circle) or a settlement / location no-build circle (atlas noBuild).
 * - Never within NPC_NO_BUILD tiles of an NPC, ENTRANCE_NO_BUILD of a lair entrance or a dungeon gate,
 *   SPOT_NO_BUILD (square ring) of a lore note, a chest or the step before a building's door.
 * - Navigation (blocking buildings only: walls, closed stations…): a new building may not close off a pocket that
 *   holds a road, bridge, ford or building-floor tile. The check looks SEAL_RADIUS tiles around the tile: every
 *   walkable 4-neighbour must still reach the edge of that window or another neighbour; a closed pocket without any
 *   such tile (your own walled room) is fine. Roads themselves cannot be built on, so the road network always stays
 *   open; this keeps fords, bridge heads and door gaps reachable.
 */
import { LAYERS, layerAt } from './layers';
import { tileBlocked, type CollisionWorld } from './collision';
import { Terrain } from './types';

export const BRIDGE_END_MARGIN = 2;
export const FORD_MARGIN = 2;
export const NPC_NO_BUILD = 4;
export const ENTRANCE_NO_BUILD = 6;
export const SPOT_NO_BUILD = 1;
export const SEAL_RADIUS = 10;
/** A Shallow tile is a ford when no deep Water lies within this many tiles (square). */
const FORD_DEEP_GAP = 2;

export interface BuildPoint {
  /** Float tile coordinates (a tile's center is x + 0.5). */
  x: number;
  y: number;
}
export interface BuildCircle extends BuildPoint {
  r: number;
}
/** What the rules need besides the terrain (each list optional: the client only knows what it was sent). */
export interface BuildSpots {
  npcs?: Iterable<BuildPoint>;
  /** Lair entrances and dungeon gates (tile centers). */
  entrances?: Iterable<BuildPoint>;
  /** Lore notes and chest spots: TILE coordinates (integers). */
  spots?: Iterable<BuildPoint>;
  /** Mountain pass circles. */
  passes?: Iterable<BuildCircle>;
  /** Settlement / location no-build circles. */
  zones?: Iterable<BuildCircle>;
  /** Door steps of the enterable buildings (SiteBuilding.apron): TILE coordinates (integers). */
  doors?: Iterable<BuildPoint>;
  /** Settlement fixtures (npcAi.ts): TILE coordinates (integers). */
  fixtures?: Iterable<BuildPoint>;
}

function inside(world: CollisionWorld, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.w && y < world.h;
}

/** Shallow wading water with no deep Water within FORD_DEEP_GAP tiles: a ford across a river. */
export function isFordTile(world: CollisionWorld, tx: number, ty: number): boolean {
  if (!inside(world, tx, ty) || world.terrainAt(tx, ty) !== Terrain.Shallow) return false;
  for (let y = ty - FORD_DEEP_GAP; y <= ty + FORD_DEEP_GAP; y++) {
    for (let x = tx - FORD_DEEP_GAP; x <= tx + FORD_DEEP_GAP; x++) {
      if (inside(world, x, y) && world.terrainAt(x, y) === Terrain.Water) return false;
    }
  }
  return true;
}

/** Why the terrain at / around (tx, ty) forbids building, or null. */
export function terrainBuildReason(world: CollisionWorld, tx: number, ty: number): string | null {
  if (tx < 1 || ty < 1 || tx >= world.w - 1 || ty >= world.h - 1) return 'Không xây ở mép bản đồ';
  const layer = world.solidAt ? null : layerAt(tx, ty);
  if (layer && !LAYERS[layer].build) return `Không xây được ở ${LAYERS[layer].name}`;
  switch (world.terrainAt(tx, ty)) {
    case Terrain.Road:
    case Terrain.Pavement:
      return 'Không xây trên đường';
    case Terrain.Bridge:
    case Terrain.BrokenBridge:
      return 'Không xây trên cầu';
    case Terrain.Shallow:
      return 'Không xây ở chỗ nước nông';
    case Terrain.Water:
      return 'Không xây trên nước';
    case Terrain.Mountain:
      return 'Không xây trên núi';
    case Terrain.Wall:
    case Terrain.Floor:
      return 'Không xây trong nhà đổ nát';
    case Terrain.Building:
      return 'Không xây lên nhà';
    case Terrain.DungeonWall:
    case Terrain.DungeonFloor:
      return 'Không xây được ở đây';
    default:
      break;
  }
  const m = Math.max(BRIDGE_END_MARGIN, FORD_MARGIN);
  for (let y = ty - m; y <= ty + m; y++) {
    for (let x = tx - m; x <= tx + m; x++) {
      if (!inside(world, x, y)) continue;
      const d = Math.hypot(x - tx, y - ty);
      const t = world.terrainAt(x, y);
      if ((t === Terrain.Bridge || t === Terrain.BrokenBridge) && d <= BRIDGE_END_MARGIN) return 'Không xây sát đầu cầu';
      if (t === Terrain.Shallow && d <= FORD_MARGIN && isFordTile(world, x, y)) return 'Không xây sát chỗ lội qua sông';
    }
  }
  return null;
}

/** Why the places around (tx, ty) forbid building, or null. */
export function spotBuildReason(tx: number, ty: number, spots: BuildSpots): string | null {
  const cx = tx + 0.5;
  const cy = ty + 0.5;
  for (const f of spots.fixtures ?? []) if (Math.floor(f.x) === tx && Math.floor(f.y) === ty) return 'Ô này có công trình của khu dân cư';
  for (const c of spots.passes ?? []) if (Math.hypot(cx - c.x, cy - c.y) <= c.r) return 'Không xây trong đèo';
  for (const c of spots.zones ?? []) if (Math.hypot(cx - c.x, cy - c.y) <= c.r) return 'Không xây trong làng, trại hay khu dân cư';
  for (const n of spots.npcs ?? []) if (Math.hypot(cx - n.x, cy - n.y) <= NPC_NO_BUILD) return `Không xây cách người dân dưới ${NPC_NO_BUILD} ô`;
  for (const e of spots.entrances ?? []) if (Math.hypot(cx - e.x, cy - e.y) <= ENTRANCE_NO_BUILD) return `Không xây cách cửa ổ quái, cổng hầm ngục dưới ${ENTRANCE_NO_BUILD} ô`;
  for (const d of spots.doors ?? []) if (Math.abs(d.x - tx) <= SPOT_NO_BUILD && Math.abs(d.y - ty) <= SPOT_NO_BUILD) return 'Không xây chắn cửa nhà';
  for (const s of spots.spots ?? []) {
    if (Math.abs(Math.floor(s.x) - tx) <= SPOT_NO_BUILD && Math.abs(Math.floor(s.y) - ty) <= SPOT_NO_BUILD) return 'Không xây sát ghi chép hay rương';
  }
  return null;
}

function important(t: number): boolean {
  return t === Terrain.Road || t === Terrain.Pavement || t === Terrain.Bridge || t === Terrain.Shallow || t === Terrain.Floor;
}

/**
 * Navigation rule: would a player-blocking building on (tx, ty) close off a pocket holding a road / bridge / ford /
 * building floor tile (within SEAL_RADIUS)? Returns the reason or null.
 */
export function sealBuildReason(world: CollisionWorld, tx: number, ty: number): string | null {
  const R = SEAL_RADIUS;
  const x0 = tx - R;
  const y0 = ty - R;
  const W = 2 * R + 1;
  const seen = new Uint8Array(W * W);
  const blocked = (x: number, y: number) => (x === tx && y === ty) || !inside(world, x, y) || tileBlocked(world, x, y, false);
  const starts: [number, number][] = [[tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]];
  const comps: { escapes: boolean; important: boolean }[] = [];
  for (const [sx, sy] of starts) {
    if (blocked(sx, sy) || seen[(sy - y0) * W + (sx - x0)]) continue;
    const comp = { escapes: false, important: false };
    const queue: number[] = [sx, sy];
    seen[(sy - y0) * W + (sx - x0)] = 1;
    for (let q = 0; q < queue.length; q += 2) {
      const x = queue[q];
      const y = queue[q + 1];
      if (important(world.terrainAt(x, y))) comp.important = true;
      if (x === x0 || y === y0 || x === x0 + W - 1 || y === y0 + W - 1) comp.escapes = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < x0 || ny < y0 || nx >= x0 + W || ny >= y0 + W) continue;
        const k = (ny - y0) * W + (nx - x0);
        if (seen[k] || blocked(nx, ny)) continue;
        seen[k] = 1;
        queue.push(nx, ny);
      }
    }
    comps.push(comp);
  }
  if (comps.length < 2) return null;
  if (comps.some((c) => !c.escapes && c.important)) return 'Không được bịt kín lối đi (đường, cầu, chỗ lội, cửa nhà)';
  return null;
}

/** Every rule of this file; `blocksPlayer` = the building blocks players (walls, stations…): the navigation rule applies. */
export function buildRestriction(world: CollisionWorld, tx: number, ty: number, spots: BuildSpots, blocksPlayer: boolean): string | null {
  return terrainBuildReason(world, tx, ty) ?? spotBuildReason(tx, ty, spots) ?? (blocksPlayer ? sealBuildReason(world, tx, ty) : null);
}
