/**
 * Seeded map generation: water border, lakes, sand shores, forest regions, resource nodes,
 * and a clear grass area around the spawn at the map center.
 */
import { MAP_H, MAP_W, Terrain, type NodeKind } from '../../shared/index';

/** Deterministic PRNG in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1). */
export function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

/** Fractal value noise, normalized to [0, 1). */
export function fbm(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export interface GeneratedMap {
  w: number;
  h: number;
  terrain: Uint8Array;
  nodes: { kind: NodeKind; x: number; y: number }[];
  /** Player spawn point (center of the map, a tile center). */
  spawn: { x: number; y: number };
}

const SPAWN_CLEAR_RADIUS = 6;
const MIN_NODES = 1500;
const MAX_NODES = 2500;

export function generateMap(seed: number, w = MAP_W, h = MAP_H): GeneratedMap {
  const rng = mulberry32(seed);
  const terrain = new Uint8Array(w * h).fill(Terrain.Grass);
  const idx = (x: number, y: number) => y * w + x;
  const sx = Math.floor(w / 2);
  const sy = Math.floor(h / 2);
  const spawnDist = (x: number, y: number) => Math.hypot(x + 0.5 - (sx + 0.5), y + 0.5 - (sy + 0.5));

  // 1. Water border, ~3 tiles with a little wobble.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      const width = 2.6 + valueNoise(x * 0.12, y * 0.12, seed + 7) * 1.8;
      if (edge < width) terrain[idx(x, y)] = Terrain.Water;
    }
  }

  // 2. A few lakes, kept away from the spawn and from each other.
  const lakes: { x: number; y: number; r: number }[] = [];
  const lakeCount = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < lakeCount; i++) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const r = 3 + rng() * 4.5;
      const cx = 14 + rng() * (w - 28);
      const cy = 14 + rng() * (h - 28);
      if (Math.hypot(cx - sx, cy - sy) < 26 + r) continue;
      if (lakes.some((l) => Math.hypot(l.x - cx, l.y - cy) < l.r + r + 8)) continue;
      lakes.push({ x: cx, y: cy, r });
      break;
    }
  }
  lakes.forEach((lake, i) => {
    const reach = Math.ceil(lake.r * 1.4) + 2;
    for (let y = Math.max(0, Math.floor(lake.y - reach)); y <= Math.min(h - 1, lake.y + reach); y++) {
      for (let x = Math.max(0, Math.floor(lake.x - reach)); x <= Math.min(w - 1, lake.x + reach); x++) {
        const d = Math.hypot(x + 0.5 - lake.x, y + 0.5 - lake.y);
        const wobble = 0.7 + 0.6 * valueNoise(x * 0.3, y * 0.3, seed + 101 + i);
        if (d < lake.r * wobble) terrain[idx(x, y)] = Terrain.Water;
      }
    }
  });

  // 3. Forest regions from low-frequency noise (not near the spawn).
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (terrain[idx(x, y)] !== Terrain.Grass) continue;
      if (spawnDist(x, y) < SPAWN_CLEAR_RADIUS + 5) continue;
      if (fbm(x / 20, y / 20, seed + 11, 3) > 0.56) terrain[idx(x, y)] = Terrain.Forest;
    }
  }

  // 4. Sand next to water (1 tile, sometimes 2).
  const isWater = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || terrain[idx(x, y)] === Terrain.Water;
  const sand: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isWater(x, y)) continue;
      const wide = valueNoise(x * 0.25, y * 0.25, seed + 23) > 0.55 ? 2 : 1;
      let near = false;
      for (let dy = -wide; dy <= wide && !near; dy++) {
        for (let dx = -wide; dx <= wide && !near; dx++) if (isWater(x + dx, y + dy)) near = true;
      }
      if (near) sand.push(idx(x, y));
    }
  }
  for (const i of sand) terrain[i] = Terrain.Sand;

  // 5. Clear grass around the spawn.
  for (let y = sy - SPAWN_CLEAR_RADIUS - 1; y <= sy + SPAWN_CLEAR_RADIUS + 1; y++) {
    for (let x = sx - SPAWN_CLEAR_RADIUS - 1; x <= sx + SPAWN_CLEAR_RADIUS + 1; x++) {
      if (spawnDist(x, y) <= SPAWN_CLEAR_RADIUS + 0.5) terrain[idx(x, y)] = Terrain.Grass;
    }
  }

  // 6. Resource nodes.
  const occupied = new Uint8Array(w * h);
  const nodes: { kind: NodeKind; x: number; y: number }[] = [];
  const canHold = (x: number, y: number) =>
    x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && !occupied[idx(x, y)] && terrain[idx(x, y)] !== Terrain.Water && spawnDist(x, y) > SPAWN_CLEAR_RADIUS + 0.5;
  const place = (kind: NodeKind, x: number, y: number): boolean => {
    if (!canHold(x, y)) return false;
    occupied[idx(x, y)] = 1;
    nodes.push({ kind, x, y });
    return true;
  };

  // Rock clusters first so trees fill around them.
  const clusters = 28 + Math.floor(rng() * 8);
  for (let c = 0; c < clusters; c++) {
    const cx = 6 + Math.floor(rng() * (w - 12));
    const cy = 6 + Math.floor(rng() * (h - 12));
    if (isWater(cx, cy) || spawnDist(cx, cy) < SPAWN_CLEAR_RADIUS + 3) continue;
    const r = 1.5 + rng() * 1.8;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r && rng() < 0.75 - (d / r) * 0.4) place('rock', x, y);
      }
    }
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const t = terrain[idx(x, y)];
      const roll = rng();
      if (t === Terrain.Forest) {
        if (roll < 0.25) place('tree', x, y);
        else if (roll < 0.275) place('bush', x, y);
      } else if (t === Terrain.Grass) {
        if (roll < 0.03) place('tree', x, y);
        else if (roll < 0.046) place('bush', x, y);
        else if (roll < 0.049) place('rock', x, y);
      } else if (t === Terrain.Sand) {
        if (roll < 0.01) place('rock', x, y);
      }
    }
  }

  // A few trees and bushes just outside the clear spawn area so new players find wood quickly.
  for (let i = 0; i < 10; i++) {
    const ang = rng() * Math.PI * 2;
    const d = SPAWN_CLEAR_RADIUS + 1.5 + rng() * 2;
    place(i < 7 ? 'tree' : 'bush', Math.floor(sx + 0.5 + Math.cos(ang) * d), Math.floor(sy + 0.5 + Math.sin(ang) * d));
  }

  // 7. Keep the total within bounds (deterministically).
  while (nodes.length > MAX_NODES) {
    const i = Math.floor(rng() * nodes.length);
    const n = nodes[i];
    if (n.kind !== 'tree' && rng() < 0.7) continue; // prefer thinning trees
    occupied[idx(n.x, n.y)] = 0;
    nodes[i] = nodes[nodes.length - 1];
    nodes.pop();
  }
  for (let guard = 0; nodes.length < MIN_NODES && guard < 200_000; guard++) {
    const x = 1 + Math.floor(rng() * (w - 2));
    const y = 1 + Math.floor(rng() * (h - 2));
    const t = terrain[idx(x, y)];
    if (t === Terrain.Forest || t === Terrain.Grass) place('tree', x, y);
  }

  return { w, h, terrain, nodes, spawn: { x: sx + 0.5, y: sy + 0.5 } };
}
