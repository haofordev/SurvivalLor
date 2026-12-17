/**
 * Tile collision shared by client (prediction) and server (validation, monsters).
 * Both sides must use these functions so their results agree.
 */
import { BUILDINGS, NODES } from './data';
import { Terrain, type BuildingType, type NodeKind } from './types';

export interface CollisionWorld {
  readonly w: number;
  readonly h: number;
  /** Called only with in-bounds tiles. */
  terrainAt(tx: number, ty: number): Terrain;
  nodeAt(tx: number, ty: number): NodeKind | null;
  buildingAt(tx: number, ty: number): BuildingType | null;
}

export function tileBlocked(world: CollisionWorld, tx: number, ty: number, forMonster: boolean): boolean {
  if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return true;
  const ter = world.terrainAt(tx, ty);
  if (ter === Terrain.Water || ter === Terrain.DungeonWall) return true;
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

export function circleBlocked(world: CollisionWorld, x: number, y: number, r: number, forMonster: boolean): boolean {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r);
  const y1 = Math.floor(y + r);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (tileBlocked(world, tx, ty, forMonster) && circleHitsTile(x, y, r, tx, ty)) return true;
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
): { x: number; y: number } {
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / (r * 0.5)));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0 && !circleBlocked(world, x + sx, y, r, forMonster)) x += sx;
    if (sy !== 0 && !circleBlocked(world, x, y + sy, r, forMonster)) y += sy;
  }
  return { x, y };
}

/**
 * Terrain / node / building check for placing a building on a tile.
 * The server must also check that no player or monster circle overlaps the tile (circleHitsTile).
 */
export function canPlaceOnTile(world: CollisionWorld, tx: number, ty: number): boolean {
  if (tx < 1 || ty < 1 || tx >= world.w - 1 || ty >= world.h - 1) return false;
  if (world.terrainAt(tx, ty) === Terrain.Water) return false;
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
      if (world.terrainAt(tx, ty) !== Terrain.Water) continue;
      const dx = Math.max(tx - x, 0, x - (tx + 1));
      const dy = Math.max(ty - y, 0, y - (ty + 1));
      if (dx * dx + dy * dy <= range * range) return true;
    }
  }
  return false;
}
