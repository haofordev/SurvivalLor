/**
 * Tile collision shared by client (prediction) and server (validation, monsters).
 * Both sides must use these functions so their results agree.
 */
import { TERRAIN_SPEED } from './atlas';
import { BOG_SPEED, gateLevelAt } from './zones';
import { BUILDINGS, NODES } from './data';
import { Terrain, type BuildingType, type NodeKind } from './types';
import { layerAt } from './layers';
import { CURRENT_PUSH, DIVE_GEAR, SWIM_SPEED, currentDir } from './underwater';

export interface CollisionWorld {
  readonly w: number;
  readonly h: number;
  /** Called only with in-bounds tiles. */
  terrainAt(tx: number, ty: number): Terrain;
  nodeAt(tx: number, ty: number): NodeKind | null;
  buildingAt(tx: number, ty: number): BuildingType | null;
  /** Rooms (interiors.ts): furniture and props decide here instead of BUILDINGS[buildingAt].blocks* (nobody passes a solid tile). */
  solidAt?(tx: number, ty: number): boolean;
}

/**
 * Who is moving (atlas 2026-12-18): a player with a boat in the bag crosses Water and BrokenBridge. Monsters pass nothing (undefined).
 */
export interface Mover {
  boat?: boolean;
  /** Player level: ZoneGate tiles need level >= gateLevelAt (zones.ts). No level = blocked. */
  level?: number;
}

/** Terrain that blocks everyone always. */
const SOLID: ReadonlySet<Terrain> = new Set<Terrain>([
  Terrain.DungeonWall, Terrain.Mountain, Terrain.Wall, Terrain.Building, Terrain.RoomWall, Terrain.RoomVoid,
  Terrain.Chasm, Terrain.Crystal, Terrain.RootWall, Terrain.CarvedWall,
]);
function solid(ter: Terrain): boolean {
  return SOLID.has(ter);
}

/** Stops arrows and bolts of players: rock and the walls of the map. They fly over water, trees and everything players build. */
export function shotBlocked(world: CollisionWorld, tx: number, ty: number): boolean {
  return tx < 0 || ty < 0 || tx >= world.w || ty >= world.h || solid(world.terrainAt(tx, ty));
}

export function tileBlocked(world: CollisionWorld, tx: number, ty: number, forMonster: boolean, mover?: Mover): boolean {
  if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return true;
  const ter = world.terrainAt(tx, ty);
  if (solid(ter)) return true;
  if (world.solidAt) return world.solidAt(tx, ty);
  if (ter === Terrain.Water || ter === Terrain.BrokenBridge) {
    if (forMonster || !mover?.boat) return true;
  }
  if (ter === Terrain.ZoneGate) {
    if (forMonster || (mover?.level ?? 0) < gateLevelAt(tx, ty, world.w, world.h)) return true;
  }
  const node = world.nodeAt(tx, ty);
  if (node && NODES[node].blocks) return true;
  const b = world.buildingAt(tx, ty);
  if (b) {
    const def = BUILDINGS[b];
    return forMonster ? def.blocksMonster : def.blocksPlayer;
  }
  return false;
}

/** Circle (center cx,cy radius r) overlaps tile (tx,ty)? */
export function circleHitsTile(cx: number, cy: number, r: number, tx: number, ty: number): boolean {
  const nx = Math.max(tx, Math.min(cx, tx + 1));
  const ny = Math.max(ty, Math.min(cy, ty + 1));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

export function circleBlocked(world: CollisionWorld, x: number, y: number, r: number, forMonster: boolean, mover?: Mover): boolean {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r);
  const y1 = Math.floor(y + r);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (tileBlocked(world, tx, ty, forMonster, mover) && circleHitsTile(x, y, r, tx, ty)) return true;
    }
  }
  return false;
}

/** Moves a circle by (dx, dy) with axis-separated sliding. Large steps are subdivided so they cannot tunnel. */
export function moveCircle(
  world: CollisionWorld,
  x: number,
  y: number,
  dx: number,
  dy: number,
  r: number,
  forMonster: boolean,
  mover?: Mover,
): { x: number; y: number } {
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / (r * 0.5)));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0 && !circleBlocked(world, x + sx, y, r, forMonster, mover)) x += sx;
    if (sy !== 0 && !circleBlocked(world, x, y + sy, r, forMonster, mover)) y += sy;
  }
  return { x, y };
}

/**
 * Terrain / node / building check for placing a building on a tile.
 * The server must also check that no player or monster circle overlaps the tile (circleHitsTile).
 */
export function canPlaceOnTile(world: CollisionWorld, tx: number, ty: number): boolean {
  if (tx < 1 || ty < 1 || tx >= world.w - 1 || ty >= world.h - 1) return false;
  if (!buildableTerrain(world.terrainAt(tx, ty))) return false;
  if (world.nodeAt(tx, ty)) return false;
  if (world.buildingAt(tx, ty)) return false;
  return true;
}

/**
 * Whether a water tile lies within `range` tiles of (x, y), measured to the tile's nearest point.
 * Used for drinking (C2S drink, DRINK_RANGE).
 */
export function nearWater(world: CollisionWorld, x: number, y: number, range: number): boolean {
  const x0 = Math.max(0, Math.floor(x - range));
  const x1 = Math.min(world.w - 1, Math.floor(x + range));
  const y0 = Math.max(0, Math.floor(y - range));
  const y1 = Math.min(world.h - 1, Math.floor(y + range));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const t = world.terrainAt(tx, ty);
      if (t !== Terrain.Water && t !== Terrain.Shallow) continue;
      const dx = Math.max(tx - x, 0, x - (tx + 1));
      const dy = Math.max(ty - y, 0, y - (ty + 1));
      if (dx * dx + dy * dy <= range * range) return true;
    }
  }
  return false;
}

/** Structures, houses, nodes and chests may stand on these (not water, walls, mountains, roads inside buildings…). */
export function buildableTerrain(t: Terrain): boolean {
  return (
    t === Terrain.Grass || t === Terrain.Sand || t === Terrain.Forest || t === Terrain.Rocky || t === Terrain.Farmland || t === Terrain.DungeonFloor ||
    t === Terrain.Moss || t === Terrain.CaveFloor || t === Terrain.Platform
  );
}

/**
 * Speed multiplier for a mover whose center is on a tile of terrain `t` (atlas.ts TERRAIN_SPEED). Client prediction,
 * the server's speed check (it may allow the max of the multipliers along the step) and monster movement use it.
 */
export function terrainSpeed(t: Terrain): number {
  if (t === Terrain.Shallow) return TERRAIN_SPEED.shallow;
  if (t === Terrain.Bog) return BOG_SPEED;
  if (t === Terrain.Road || t === Terrain.Pavement || t === Terrain.Bridge || t === Terrain.Rail) return TERRAIN_SPEED.road;
  if (t === Terrain.Water || t === Terrain.BrokenBridge) return TERRAIN_SPEED.boat;
  return 1;
}

/** Paved ground of the sea floor: walking there is as fast as on land. */
const SEA_ROADS: ReadonlySet<Terrain> = new Set<Terrain>([Terrain.Road, Terrain.Pavement, Terrain.Bridge, Terrain.Rail, Terrain.Marble, Terrain.Platform]);

/**
 * Everything the ground does to a walking player (client prediction and the server's speed check use the same function): terrainSpeed,
 * the swim speed of the underwater layer (`cloak` = worn cloak item: a tide mantle swims better) and the push of a Current tile
 * (tiles per second, also while standing still). Add `push × dt` to the step given to moveCircle.
 */
export function groundMove(world: CollisionWorld, x: number, y: number, cloak?: string | null): { mult: number; px: number; py: number } {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return { mult: 1, px: 0, py: 0 };
  const t = world.terrainAt(tx, ty);
  let mult = terrainSpeed(t);
  if (!world.solidAt && layerAt(tx, ty) === 'underwater' && !SEA_ROADS.has(t)) {
    mult *= SWIM_SPEED + (cloak && cloak in DIVE_GEAR ? DIVE_GEAR[cloak as keyof typeof DIVE_GEAR].swim : 0);
  }
  if (t !== Terrain.Current) return { mult, px: 0, py: 0 };
  const [dx, dy] = currentDir(tx, ty);
  return { mult, px: dx * CURRENT_PUSH, py: dy * CURRENT_PUSH };
}

/** Fresh water the player can drink / scoop / fish from (lake, river, shallow ford; the sea is checked separately). */
export function isFreshWaterTerrain(t: Terrain): boolean {
  return t === Terrain.Water || t === Terrain.Shallow;
}
