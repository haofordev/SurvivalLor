/**
 * Mountains as one continuous rock mass instead of a cube per tile. The height of the rock is a function of the distance to the
 * edge of the range: a cliff at the foot, then ledges that climb inward, shaken by noise. Each Terrain.Mountain tile gets its own
 * sprite (that patch of the surface, seen from the camera), so the usual depth order with people and trees keeps working and the
 * patches join without seams. Sprites are painted on demand (about 0.5 ms each) within a time budget and kept in an LRU cache.
 */
import { bake } from './paintClock';
import { Terrain, ZONE_ORDER, ZONES } from '../../../shared/index';
import { rockScale } from './groundStore';
import { ISO_LIFT } from './iso';
import { NOISE_CELL, noise } from './noise';
import { zoneGrid, type RGB } from './zonePalette';
import type { ClientWorld } from './world';

/** Sprite px per view unit. */
const Q = 84;
const MAX_H = 3.7;
const SPR_W = Q + 2;
const SPR_H = Math.ceil(Q * 0.5 + MAX_H * ISO_LIFT * Q) + 4;
const CACHE = 1500;
/** Height samples per tile and side of the sample grid of one tile. */
const HR = 16;
const HG = HR + 4;
const BUDGET_MS = 6;
const ARRIVE_MS = 24;
/** Distance to the edge is counted up to this many tiles. */
const CAP = 7;

interface Look {
  /** Rock lit and in shade, strata line tint. */
  rock: RGB;
  dark: RGB;
  /** What lies on ledges and tops, and how much of it (0..1). */
  top: RGB;
  cover: number;
  /** Glowing cracks (volcano, shadow). */
  glow?: RGB;
  /** Roots and bark: fibres run up instead of strata. */
  bark?: boolean;
}
const LOOKS: Record<string, Look> = {
  start: { rock: [146, 136, 120], dark: [62, 57, 62], top: [104, 134, 66], cover: 0.62 },
  greenwood: { rock: [122, 124, 104], dark: [48, 54, 52], top: [66, 114, 48], cover: 0.85 },
  stone: { rock: [156, 148, 140], dark: [66, 62, 70], top: [140, 140, 120], cover: 0.4 },
  swamp: { rock: [112, 112, 86], dark: [46, 48, 42], top: [84, 98, 50], cover: 0.8 },
  snow: { rock: [142, 156, 178], dark: [64, 78, 108], top: [240, 246, 252], cover: 1 },
  sand: { rock: [204, 148, 98], dark: [112, 68, 56], top: [226, 188, 122], cover: 0.6 },
  coast: { rock: [150, 148, 142], dark: [64, 68, 80], top: [150, 170, 108], cover: 0.6 },
  ash: { rock: [92, 80, 78], dark: [34, 28, 32], top: [70, 60, 60], cover: 0.4, glow: [255, 116, 36] },
  shadow: { rock: [82, 70, 108], dark: [28, 22, 44], top: [66, 54, 92], cover: 0.5, glow: [160, 96, 255] },
  sky: { rock: [202, 208, 222], dark: [104, 112, 148], top: [186, 218, 178], cover: 0.7 },
  canopy: { rock: [136, 104, 72], dark: [52, 38, 32], top: [92, 140, 58], cover: 0.7, bark: true },
  ironroot: { rock: [124, 94, 70], dark: [38, 28, 28], top: [84, 100, 50], cover: 0.45 },
  stonehalls: { rock: [128, 120, 118], dark: [42, 38, 44], top: [106, 100, 98], cover: 0.4 },
  grotto: { rock: [88, 108, 132], dark: [22, 32, 56], top: [60, 134, 124], cover: 0.45, glow: [96, 226, 240] },
  serpent: { rock: [186, 140, 98], dark: [78, 48, 40], top: [112, 132, 62], cover: 0.45 },
  reef: { rock: [152, 136, 142], dark: [48, 48, 74], top: [96, 158, 120], cover: 0.6 },
  atlantis: { rock: [128, 148, 162], dark: [34, 52, 84], top: [92, 150, 146], cover: 0.5 },
  dragonsky: { rock: [192, 146, 110], dark: [92, 56, 56], top: [160, 164, 86], cover: 0.65 },
  crypts: { rock: [110, 112, 130], dark: [34, 34, 52], top: [98, 104, 92], cover: 0.4 },
  abyss: { rock: [88, 58, 62], dark: [26, 14, 22], top: [84, 48, 48], cover: 0.35, glow: [255, 84, 34] },
  divine: { rock: [234, 226, 212], dark: [138, 124, 150], top: [182, 208, 118], cover: 0.65 },
  fallen: { rock: [126, 112, 140], dark: [40, 30, 58], top: [92, 80, 106], cover: 0.45, glow: [186, 92, 255] },
};
/** Walls of living roots (Terrain.RootWall). */
const ROOTS: Look = { rock: [138, 100, 66], dark: [40, 27, 24], top: [96, 116, 56], cover: 0.35, bark: true };
/** The same terrain under the sea: ridges of old coral. */
const CORAL: Look = { rock: [214, 124, 116], dark: [84, 38, 74], top: [236, 176, 128], cover: 0.45, bark: true };
const isRock = (t: number): boolean => t === Terrain.Mountain || t === Terrain.RootWall;

const step = (a: number, b: number, x: number): number => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

export class Crags {
  private readonly dist: Uint8Array;
  private readonly cache = new Map<number, HTMLCanvasElement>();
  private spent = 0;
  private missing = false;
  /** After a jump, until all rock on screen is painted. */
  arriving = true;

  get size(): number {
    return this.cache.size;
  }
  private camX = 1e9;
  private camY = 1e9;
  private readonly img = new ImageData(SPR_W, SPR_H);
  private readonly hgrid = new Float32Array(HG * HG);

  /** `world` is replaced when a new Game takes over the streamed ground. */
  constructor(public world: ClientWorld) {
    // distance to the nearest tile that is not rock, in 1/16 tiles; what is not known counts as rock
    const { w, h, win, ground } = world;
    this.dist = new Uint8Array(w * h).fill(CAP * 16);
    if (ground) {
      for (const c of ground.known) this.measure(...ground.rect(c));
      ground.on((x0, y0, x1, y1) => this.changed(x0, y0, x1, y1));
    } else this.measure(0, Math.max(0, win.y0 - 1), w - 1, Math.min(h, win.y1 + 1) - 1);
  }

  /** The terrain of these tiles (inclusive) changed: measures again and drops the sprites around. */
  changed(x0: number, y0: number, x1: number, y1: number): void {
    this.measure(x0, y0, x1, y1);
    const M = CAP + 2;
    for (const k of [...this.cache.keys()]) {
      const x = k % this.world.w;
      const y = Math.floor(k / this.world.w);
      if (x >= x0 - M && x <= x1 + M && y >= y0 - M && y <= y1 + M) this.cache.delete(k);
    }
  }

  /** Distances of the tiles x0..x1, y0..y1 and CAP around them (nothing further away depends on them): two chamfer passes. */
  private measure(x0: number, y0: number, x1: number, y1: number): void {
    const { w, h, terrain } = this.world;
    const cap = CAP * 16;
    const ax = Math.max(0, x0 - 2 * CAP);
    const ay = Math.max(0, y0 - 2 * CAP);
    const W = Math.min(w - 1, x1 + 2 * CAP) - ax + 1;
    const H = Math.min(h - 1, y1 + 2 * CAP) - ay + 1;
    const d = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = isRock(terrain[(ay + y) * w + ax + x]) ? cap : 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!d[i]) continue;
        let v = d[i];
        if (x) v = Math.min(v, d[i - 1] + 16);
        if (y) {
          v = Math.min(v, d[i - W] + 16);
          if (x) v = Math.min(v, d[i - W - 1] + 22);
          if (x < W - 1) v = Math.min(v, d[i - W + 1] + 22);
        }
        d[i] = v;
      }
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (!d[i]) continue;
        let v = d[i];
        if (x < W - 1) v = Math.min(v, d[i + 1] + 16);
        if (y < H - 1) {
          v = Math.min(v, d[i + W] + 16);
          if (x < W - 1) v = Math.min(v, d[i + W + 1] + 22);
          if (x) v = Math.min(v, d[i + W - 1] + 22);
        }
        d[i] = v;
      }
    }
    const bx0 = Math.max(0, x0 - CAP);
    const bx1 = Math.min(w - 1, x1 + CAP);
    for (let y = Math.max(0, y0 - CAP); y <= Math.min(h - 1, y1 + CAP); y++) {
      const from = (y - ay) * W - ax;
      this.dist.set(d.subarray(from + bx0, from + bx1 + 1), y * w + bx0);
    }
  }

  /** Call once per frame with the screen center in view units: renews the painting budget (more after a jump, behind the fade). */
  frame(x: number, y: number): void {
    if (Math.hypot(x - this.camX, y - this.camY) > 4) this.arriving = true;
    else if (!this.missing) this.arriving = false;
    this.missing = false;
    this.spent = this.arriving ? -ARRIVE_MS : 0;
    this.camX = x;
    this.camY = y;
  }

  /** Smooth distance into the range at a world point, tiles. */
  private inside(x: number, y: number): number {
    const { w, h } = this.world;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const fx = x - tx - 0.5;
    const fy = y - ty - 0.5;
    const wx0 = 0.5 * (0.5 - fx) * (0.5 - fx);
    const wx1 = 0.75 - fx * fx;
    const wx2 = 1 - wx0 - wx1;
    const wy0 = 0.5 * (0.5 - fy) * (0.5 - fy);
    const wy1 = 0.75 - fy * fy;
    const wy2 = 1 - wy0 - wy1;
    let s = 0;
    for (let j = -1; j <= 1; j++) {
      const yy = Math.max(0, Math.min(h - 1, ty + j)) * w;
      const a = this.dist[yy + Math.max(0, Math.min(w - 1, tx - 1))] * wx0 + this.dist[yy + Math.max(0, Math.min(w - 1, tx))] * wx1 + this.dist[yy + Math.max(0, Math.min(w - 1, tx + 1))] * wx2;
      s += a * (j < 0 ? wy0 : j ? wy2 : wy1);
    }
    return s / 16;
  }

  /** Height of the rock, tiles. */
  private height(x: number, y: number): number {
    const big = noise(x * (NOISE_CELL / 6) + 33, y * (NOISE_CELL / 6) + 8) - 0.5;
    const n = noise(x * (NOISE_CELL / 2.2) + 5, y * (NOISE_CELL / 2.2) + 61) - 0.5;
    const n2 = noise(x * (NOISE_CELL / 0.75) + 91, y * (NOISE_CELL / 0.75) + 17) - 0.5;
    const d0 = this.inside(x, y);
    const deep = Math.min(1, Math.max(0, (d0 - 0.4) * 0.5));
    // the lines of the ledges wander more and more further in, so they never run parallel to the edge
    const d = d0 - 0.36 + n * 0.7 * Math.min(1, d0) + n2 * 0.22 + (big * 3.4 + n * 1.1) * deep;
    if (d <= 0) return Math.max(0.16, 0.3 + n2 * 0.5);
    let h = (1 + big * 0.7) * step(-0.12, 0.3, d);
    h += (0.95 + n * 1.1) * step(1.3, 1.85, d);
    h += (0.85 - big * 1.2) * step(2.9, 3.5, d);
    h += 0.6 * step(4.6, 5.4, d);
    // broken rock on the ledges
    const crest = 1 - Math.abs(n) * 5;
    h += Math.min(Math.max(d, 0), 6) * 0.07 + n2 * 0.26 + (crest > 0 ? crest * 0.24 * deep : 0);
    return Math.max(0.16, Math.min(MAX_H, h) * rockScale(this.world, y));
  }

  /** Draws the rock patch of tile (tx, ty); s = device px per view unit, (ox, oy) = the world origin on the canvas. */
  draw(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number, tx: number, ty: number): void {
    const key = ty * this.world.w + tx;
    let c = this.cache.get(key);
    if (c) {
      this.cache.delete(key);
      this.cache.set(key, c);
    } else if (this.spent < BUDGET_MS) {
      const t = performance.now();
      c = this.paint(tx, ty);
      this.spent += performance.now() - t;
      this.cache.set(key, c);
      if (this.cache.size > CACHE) this.cache.delete(this.cache.keys().next().value!);
    }
    if (!c) {
      this.missing = true;
      return;
    }
    const k = s / Q;
    ctx.drawImage(c, ((tx - ty) / 2 - 0.5) * s + ox - k, ((tx + ty + 2) / 4) * s + oy - (SPR_H - 2) * k, SPR_W * k, SPR_H * k);
  }

  private look(tx: number, ty: number): Look {
    const zg = zoneGrid(this.world);
    const pal = zg ? ZONES[ZONE_ORDER[zg[ty * this.world.w + tx]]].palette : 'start';
    if (this.world.terrain[ty * this.world.w + tx] === Terrain.RootWall) return pal === 'reef' || pal === 'atlantis' ? CORAL : ROOTS;
    return LOOKS[pal] ?? LOOKS.start;
  }

  private paint(tx: number, ty: number): HTMLCanvasElement {
    const L = this.look(tx, ty);
    const px = this.img.data;
    px.fill(0);
    const { w, h, terrain } = this.world;
    const rock = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || isRock(terrain[y * w + x]);
    const openL = !rock(tx, ty + 1);
    const openR = !rock(tx + 1, ty);
    const LIFT = ISO_LIFT * Q;
    const STEP = 0.045;
    const snow = L.cover === 1;
    // heights on a fine grid over the tile (and a little around it), read back bilinear
    for (let j = 0; j < HG; j++) for (let i = 0; i < HG; i++) this.hgrid[j * HG + i] = this.height(tx + (i - 1) / HR, ty + (j - 1) / HR);
    const hAt = (x: number, y: number): number => {
      const ux = Math.max(0, Math.min(HG - 1.001, (x - tx) * HR + 1));
      const uy = Math.max(0, Math.min(HG - 1.001, (y - ty) * HR + 1));
      const ix = ux | 0;
      const iy = uy | 0;
      const fx = ux - ix;
      const k = iy * HG + ix;
      const g = this.hgrid;
      const a = g[k] + (g[k + 1] - g[k]) * fx;
      const b = g[k + HG] + (g[k + HG + 1] - g[k + HG]) * fx;
      return a + (b - a) * (uy - iy);
    };
    for (let col = 0; col < SPR_W; col++) {
      // x − y is constant in a column; x + y runs from the front edge of the tile to the back edge
      const u = Math.max(-0.4999, Math.min(0.4999, (col - 0.5) / Q - 0.5)) * 2;
      const front = 2 - Math.abs(u);
      const back = Math.abs(u) - 0.05;
      const open = u < 0 ? openL : openR;
      let prevRow = -1;
      let prevH = 0;
      for (let sum = front; sum > back - STEP; sum -= STEP) {
        const x = tx + (sum + u) / 2;
        const y = ty + (sum - u) / 2;
        const hh = hAt(x, y);
        // row of this point, counted up from the front corner
        const up = (2 - sum) * 0.25 * Q + hh * LIFT;
        if (prevRow < 0) {
          prevRow = open ? (2 - front) * 0.25 * Q - 1 : up - 2;
          prevH = open ? 0 : hh;
        }
        if (up <= prevRow) {
          // hidden behind what is in front of it
          continue;
        }
        const e = 0.09;
        const gx = (hAt(x + e, y) - hh) / e;
        const gy = (hAt(x, y + e) - hh) / e;
        const len = Math.sqrt(gx * gx + gy * gy + 1);
        const nz = 1 / len;
        // light from the upper left: faces to the lower left are lit, those to the lower right lie in shade
        const lit = 0.32 + (0.62 + gx * (gx > 0 ? 0.4 : 0.1) - gy * (gy < 0 ? 0.42 : 0.1)) / len;
        const grain = noise(x * 34 + 7, y * 34 + 3) - 0.5;
        const patch = noise(x * (NOISE_CELL / 1.7) + 200, y * (NOISE_CELL / 1.7)) - 0.5;
        const r0 = Math.max(0, Math.floor(prevRow));
        const r1 = Math.min(SPR_H - 3, Math.floor(up));
        const flat = step(0.5, 0.82, nz + patch * 0.35);
        const cov = snow ? step(0.36, 0.62, nz + patch * 0.2) : flat * step(1 - L.cover - 0.2, 1 - L.cover + 0.2, patch + 0.5 + (nz - 0.7) * 0.5);
        const span = up - prevRow;
        const face = open && prevH === 0 ? (u < 0 ? 0.76 : 0.24) : lit;
        for (let r = r0; r <= r1; r++) {
          const t = span > 0 ? Math.min(1, Math.max(0, (r - prevRow) / span)) : 1;
          const z = prevH + (hh - prevH) * t;
          // strata across the cliff, cracks down it
          const wall = r < r1 - 2;
          const steep = wall ? 1 : 1 - nz;
          const st = (L.bark ? noise((x - y) * 26 + 40 + z * 2.5, z * 2.2) : noise(u * 5 + (x - y) * 3 + 40, z * 26)) - 0.5;
          const cr = noise((x - y) * 24 + 11, z * 7 + (x + y) * 3) - 0.5;
          let k = (wall ? face : lit) + st * (L.bark ? 0.85 : 0.34) * steep + grain * 0.2;
          if (cr < -0.24) k -= 0.2 * steep;
          k = Math.max(0.04, Math.min(1.12, k));
          // the foot of a cliff is darker, its rim catches the light
          if (open && z < 0.4) k *= 0.62 + z * 0.95;
          let R = L.dark[0] + (L.rock[0] - L.dark[0]) * k;
          let G = L.dark[1] + (L.rock[1] - L.dark[1]) * k;
          let B = L.dark[2] + (L.rock[2] - L.dark[2]) * k;
          const cv = wall ? 0 : cov;
          if (cv > 0) {
            const ck = 0.5 + 0.55 * k + grain * 0.3;
            R += (L.top[0] * ck - R) * cv;
            G += (L.top[1] * ck - G) * cv;
            B += (L.top[2] * (snow ? 0.62 + 0.42 * k : ck) - B) * cv;
          }
          if (L.glow && cr < -0.3 && patch > 0.02) {
            const g = Math.min(1, (-0.3 - cr) * 12);
            R += (L.glow[0] - R) * g;
            G += (L.glow[1] - G) * g;
            B += (L.glow[2] - B) * g;
          }
          const o = ((SPR_H - 3 - r) * SPR_W + col) * 4;
          px[o] = R;
          px[o + 1] = G;
          px[o + 2] = B;
          px[o + 3] = 255;
        }
        prevRow = up;
        prevH = hh;
      }
    }
    const c = document.createElement('canvas');
    c.width = SPR_W;
    c.height = SPR_H;
    c.getContext('2d')!.putImageData(this.img, 0, 0);
    return bake(c);
  }
}

