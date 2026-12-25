/**
 * Walking routes across the whole world grid for people nobody steers (caravans, diplomacy.ts): roads first, through zone gates,
 * around trees and buildings when that is cheap, and through the links between layers (atlas.links).
 *
 * A search over the full grid takes some 100 ms, so it runs in slices (RouteFinder.tick, NODES_PER_TICK) and its answer arrives by
 * callback; answers are kept per pair of tiles. A route is a list of legs, one per layer: tile indices with the distance walked at each.
 * Whoever follows it only needs `at(route, s)`: no collision and no path search on the way.
 */
import { BUILDINGS, NODES, Terrain, tileBlocked, type CollisionWorld } from '../../shared/index';
import type { Tile } from './atlasTypes';
import type { World } from './world';

export interface Leg {
  /** Tile indices y * w + x, one step apart. */
  tiles: Int32Array;
  /** Distance from the start of the route at each of them (tiles walked). */
  at: Float32Array;
}
export interface Route {
  w: number;
  legs: Leg[];
  length: number;
}

/** Tiles settled per server tick (a few ms). */
const NODES_PER_TICK = 25_000;
const MAX_CACHE = 40;
/** Costs are integers < BUCKETS: straight steps; diagonal × 1.4. */
const BUCKETS = 320;
const LINK_COST = 100;
const ROADS: ReadonlySet<Terrain> = new Set<Terrain>([Terrain.Road, Terrain.Pavement, Terrain.Bridge, Terrain.Platform, Terrain.Rail, Terrain.Floor]);
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The ground alone, for someone every zone gate lets through. */
export function groundOf(world: World): (x: number, y: number) => boolean {
  const bare: CollisionWorld = { w: world.w, h: world.h, terrainAt: (x, y) => world.terrainAt(x, y), nodeAt: () => null, buildingAt: () => null };
  const mover = { level: 999 };
  return (x, y) => !tileBlocked(bare, x, y, false, mover);
}

function costOf(world: World, x: number, y: number): number {
  const t = world.terrainAt(x, y);
  let c = ROADS.has(t) ? 5 : t === Terrain.Shallow ? 24 : t === Terrain.Lava ? 90 : t === Terrain.Bog || t === Terrain.Corrupt ? 26 : 12;
  const node = world.nodeAt(x, y);
  if (node && NODES[node].blocks) c += 30;
  const b = world.buildingAt(x, y);
  if (b && BUILDINGS[b].blocksMonster) c += 70;
  return c;
}

/** The search: yields every NODES_PER_TICK tiles; returns the route or null. */
function* search(world: World, from: Tile, to: Tile, budget: number): Generator<void, Route | null> {
  const { w, h } = world;
  const open = groundOf(world);
  const start = from.y * w + from.x;
  const goal = to.y * w + to.x;
  if (!open(from.x, from.y) || !open(to.x, to.y)) return null;
  const jump = new Map<number, number>();
  for (const l of world.atlas?.links ?? []) {
    const o = world.atlas.links.find((q) => q.id === l.other);
    if (o) jump.set(l.ay * w + l.ax, o.ay * w + o.ax);
  }
  const dist = new Int32Array(w * h).fill(-1);
  const prev = new Int32Array(w * h).fill(-1);
  const buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  dist[start] = 0;
  buckets[0]!.push(start);
  let pending = 1;
  let n = 0;
  const relax = (i: number, j: number, d: number): void => {
    if (dist[j]! >= 0 && dist[j]! <= d) return;
    dist[j] = d;
    prev[j] = i;
    buckets[d % BUCKETS]!.push(j);
    pending++;
  };
  let found = false;
  for (let d = 0; pending > 0 && !found; d++) {
    const list = buckets[d % BUCKETS]!;
    while (list.length) {
      const i = list.pop()!;
      pending--;
      if (dist[i] !== d) continue; // reached cheaper meanwhile
      if (i === goal) {
        found = true;
        break;
      }
      const x = i % w;
      const y = (i - x) / w;
      for (let k = 0; k < 8; k++) {
        const [dx, dy] = DIRS[k]!;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !open(nx, ny)) continue;
        if (k >= 4 && (!open(nx, y) || !open(x, ny))) continue; // no cutting corners
        const c = costOf(world, nx, ny);
        relax(i, ny * w + nx, d + (k >= 4 ? Math.round(c * 1.4) : c));
      }
      const to2 = jump.get(i);
      if (to2 !== undefined) relax(i, to2, d + LINK_COST);
      if (++n % budget === 0) yield;
    }
  }
  if (!found) return null;
  const path: number[] = [];
  for (let i = goal; i >= 0; i = prev[i]!) path.push(i);
  path.reverse();
  return build(w, path);
}

function build(w: number, path: number[]): Route {
  const legs: Leg[] = [];
  let s = 0;
  let tiles: number[] = [];
  let at: number[] = [];
  const close = (): void => {
    legs.push({ tiles: Int32Array.from(tiles), at: Float32Array.from(at) });
    tiles = [];
    at = [];
  };
  path.forEach((i, k) => {
    if (k) {
      const p = path[k - 1]!;
      const d = Math.hypot((i % w) - (p % w), Math.floor(i / w) - Math.floor(p / w));
      if (d < 1.5) s += d;
      else close(); // through a link
    }
    tiles.push(i);
    at.push(s);
  });
  close();
  return { w, legs, length: s };
}

/** Place at distance s (clamped): the point, the walking direction and the leg. Only within its own leg (never between two layers). */
export function routeAt(r: Route, s: number, leg?: number): { x: number; y: number; a: number; leg: number } {
  const q = Math.min(r.length, Math.max(0, s));
  let li = leg ?? 0;
  if (leg === undefined) while (li < r.legs.length - 1 && q >= r.legs[li + 1]!.at[0]!) li++;
  const { tiles, at } = r.legs[li]!;
  let lo = 0;
  let hi = tiles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (at[mid]! <= q) lo = mid;
    else hi = mid - 1;
  }
  const px = (i: number) => (tiles[i]! % r.w) + 0.5;
  const py = (i: number) => Math.floor(tiles[i]! / r.w) + 0.5;
  const a = lo < tiles.length - 1 ? lo : Math.max(0, lo - 1);
  const b = Math.min(tiles.length - 1, a + 1);
  const ang = a === b ? 0 : Math.atan2(py(b) - py(a), px(b) - px(a));
  if (lo >= tiles.length - 1) return { x: px(lo), y: py(lo), a: ang, leg: li };
  const f = Math.min(1, Math.max(0, (q - at[lo]!) / (at[lo + 1]! - at[lo]! || 1)));
  return { x: px(lo) + (px(lo + 1) - px(lo)) * f, y: py(lo) + (py(lo + 1) - py(lo)) * f, a: ang, leg: li };
}

/** The other way round. */
export function reversed(r: Route): Route {
  const legs = [...r.legs].reverse().map((l) => ({ tiles: Int32Array.from(l.tiles).reverse(), at: Float32Array.from(l.at, (v) => r.length - v).reverse() }));
  return { w: r.w, legs, length: r.length };
}

type Done = (r: Route | null) => void;

export class RouteFinder {
  private readonly cache = new Map<string, Route | null>();
  private readonly queue: { key: string; from: Tile; to: Tile; done: Done[] }[] = [];
  private job: Generator<void, Route | null> | null = null;

  constructor(private readonly world: World) {}

  get busy(): boolean {
    return this.queue.length > 0;
  }

  /** Asks for the route from → to; `done` is called now (known) or in a later tick. */
  find(from: Tile, to: Tile, done: Done): void {
    const a = `${from.x},${from.y}`;
    const b = `${to.x},${to.y}`;
    const flip = a > b;
    const key = flip ? `${b}|${a}` : `${a}|${b}`;
    const cb: Done = flip ? (r) => done(r && reversed(r)) : done;
    if (this.cache.has(key)) return cb(this.cache.get(key)!);
    const q = this.queue.find((e) => e.key === key);
    if (q) q.done.push(cb);
    else this.queue.push({ key, from: flip ? to : from, to: flip ? from : to, done: [cb] });
  }

  /** One slice of the running search. */
  tick(budget = NODES_PER_TICK): void {
    const q = this.queue[0];
    if (!q) return;
    this.job ??= search(this.world, q.from, q.to, budget);
    const r = this.job.next();
    if (!r.done) return;
    this.job = null;
    this.queue.shift();
    if (this.cache.size >= MAX_CACHE) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(q.key, r.value);
    for (const cb of q.done) cb(r.value);
  }
}
