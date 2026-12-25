/**
 * What every piece of furniture is made with (split from furniture.ts, 2026-12-23): the Pen that turns a model, the materials,
 * planks, courses and small parts. Models: furniture.ts (everyday), furniturePeoples.ts (thrones, idols, beds of the peoples).
 */
import type { ArchStyle, BuildingType, PropKind } from '../../../../shared/index';
import { mat, type Mat, type Raster } from './raster';

/** What a model is drawn from: footprint (tiles, before turning), upgrade stage 0..4, burning / working, a stable seed. */
export interface FurnLook {
  w: number;
  h: number;
  rot: number;
  stage: number;
  lit: boolean;
  /** 0..1. */
  seed: number;
  /** People of the building (missing = human). */
  arch?: ArchStyle;
}

export type FurnKind = PropKind | BuildingType | FurnPart;
/** Pieces drawn over a body on the furniture (renderRoom.ts), and the bedroll. */
export type FurnPart = 'bed_cover' | 'bedroll' | 'bedroll_cover' | 'chair_back';
export type V3 = [number, number, number];

/** Local shader sample: position and normal in the piece's own axes. */
export interface LS {
  x: number;
  y: number;
  u: number;
  nx: number;
  ny: number;
  nu: number;
  t: number;
}
export type LFx = (s: LS) => Mat | null | undefined;

/** Draws turned primitives. (x, y) local → raster (f, r) = world (x, y) offsets. */
export class Pen {
  rot = 0;
  /** Materials of the people whose room it is (archStyles.ts): every model takes their wood, stone, cloth and metal. */
  swap: ReadonlyMap<Mat, Mat> | null = null;
  private readonly ls: LS = { x: 0, y: 0, u: 0, nx: 0, ny: 0, nu: 0, t: 0 };
  constructor(readonly R: Raster) {}

  f(x: number, y: number): number {
    return this.rot === 0 ? x : this.rot === 1 ? -y : this.rot === 2 ? -x : y;
  }
  r(x: number, y: number): number {
    return this.rot === 0 ? y : this.rot === 1 ? x : this.rot === 2 ? -y : -x;
  }
  private m(m: Mat): Mat {
    return this.swap?.get(m) ?? m;
  }
  private fx(fx?: LFx) {
    if (!fx) return undefined;
    const L = this.ls;
    const rot = this.rot;
    const lx = (f: number, r: number) => (rot === 0 ? f : rot === 1 ? r : rot === 2 ? -f : -r);
    const ly = (f: number, r: number) => (rot === 0 ? r : rot === 1 ? -f : rot === 2 ? -r : f);
    return (s: { f: number; r: number; u: number; nf: number; nr: number; nu: number; t: number }) => {
      L.x = lx(s.f, s.r);
      L.y = ly(s.f, s.r);
      L.u = s.u;
      L.nx = lx(s.nf, s.nr);
      L.ny = ly(s.nf, s.nr);
      L.nu = s.nu;
      L.t = s.t;
      const m = fx(L);
      return m ? (this.swap?.get(m) ?? m) : m;
    };
  }
  quad(a: V3, b: V3, c: V3, d: V3, m: Mat, fx?: LFx, bias = 0): void {
    const p = (v: V3): V3 => [this.f(v[0], v[1]), this.r(v[0], v[1]), v[2]];
    this.R.quad(p(a), p(b), p(c), p(d), this.m(m), this.fx(fx), bias);
  }
  box(x0: number, x1: number, y0: number, y1: number, u0: number, u1: number, m: Mat, fx?: LFx): void {
    this.quad([x0, y0, u1], [x1, y0, u1], [x1, y1, u1], [x0, y1, u1], m, fx);
    this.quad([x1, y1, u0], [x0, y1, u0], [x0, y1, u1], [x1, y1, u1], m, fx); // front: normal +y
    this.quad([x1, y0, u0], [x1, y1, u0], [x1, y1, u1], [x1, y0, u1], m, fx);
    this.quad([x0, y0, u0], [x1, y0, u0], [x1, y0, u1], [x0, y0, u1], m, fx);
    this.quad([x0, y0, u0], [x0, y1, u0], [x0, y1, u1], [x0, y0, u1], m, fx);
  }
  cap(x1: number, y1: number, u1: number, x2: number, y2: number, u2: number, ra: number, m: Mat, rb = ra, fx?: LFx): void {
    this.R.capsule(this.f(x1, y1), this.r(x1, y1), u1, this.f(x2, y2), this.r(x2, y2), u2, ra, rb, this.m(m), this.fx(fx));
  }
  ball(x: number, y: number, u: number, rad: number, m: Mat, fx?: LFx): void {
    this.cap(x, y, u, x, y, u, rad, m, rad, fx);
  }
  /** Shader t = angle 0..1. */
  cyl(x: number, y: number, u0: number, u1: number, rad: number, m: Mat, top: Mat | null, rTop = rad, fx?: LFx, n = 16): void {
    const R = this.R;
    m = this.m(m);
    const g = this.fx(fx);
    const cf = this.f(x, y);
    const cr = this.r(x, y);
    R.newPart();
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const v0 = i / n;
      const v1 = (i + 1) / n;
      R.tri(cf + c0 * rad, cr + s0 * rad, u0, cf + c1 * rad, cr + s1 * rad, u0, cf + c1 * rTop, cr + s1 * rTop, u1, m, [v0, 0, v1, 0, v1, 1], g);
      R.tri(cf + c0 * rad, cr + s0 * rad, u0, cf + c1 * rTop, cr + s1 * rTop, u1, cf + c0 * rTop, cr + s0 * rTop, u1, m, [v0, 0, v1, 1, v0, 1], g);
    }
    if (top) R.disc([cf, cr, u1], [1, 0, 0], [0, 1, 0], rTop, this.m(top), undefined, n);
  }
  /** Flat disc at height u. */
  disc(x: number, y: number, u: number, rad: number, m: Mat, fx?: LFx, bias = 0.5): void {
    this.R.disc([this.f(x, y), this.r(x, y), u], [1, 0, 0], [0, 1, 0], rad, this.m(m), this.fx(fx), 18, bias);
  }
  /** Upright disc facing the front (+y). */
  plate(x: number, y: number, u: number, rad: number, m: Mat, fx?: LFx, bias = 0.6): void {
    this.R.disc([this.f(x, y), this.r(x, y), u], [this.f(1, 0), this.r(1, 0), 0], [0, 0, 1], rad, this.m(m), this.fx(fx), 16, bias);
  }
  dot(x: number, y: number, u: number, m: Mat, w = 1, h = 1, glow = 0, tol = 2.5): void {
    this.R.dot(this.f(x, y), this.r(x, y), u, this.m(m), w, h, tol, undefined, undefined, undefined, glow);
  }
  glow(x: number, y: number, u: number, rad: number, m: Mat): void {
    this.R.glowAt(this.f(x, y), this.r(x, y), u, rad, this.m(m));
  }
}

// ---------------------------------------------------------------- materials

export const C = {
  oak: mat('#a06c3e'), oakL: mat('#bb8550'), oakD: mat('#774b2a'),
  wal: mat('#74482c'), walD: mat('#523020'), walL: mat('#8f5d3a'),
  pine: mat('#c99a5e'), pineL: mat('#dfb679'), pineD: mat('#a37644'),
  iron: mat('#666d79', { shiny: true }), ironD: mat('#444a55', { shiny: true }), ironL: mat('#98a1ad', { shiny: true }),
  steel: mat('#b4bdc9', { shiny: true }), gold: mat('#d9a63c', { shiny: true }), copper: mat('#bb7040', { shiny: true }), brass: mat('#c39a4a', { shiny: true }),
  stone: mat('#8b8984'), stoneL: mat('#a5a29b'), stoneD: mat('#686763'), slate: mat('#565b66'), slateD: mat('#3e424d'),
  brick: mat('#a3543f'), brickD: mat('#7f3d30'), brickL: mat('#bb6c51'), mortar: mat('#c3ac93'),
  linen: mat('#ece3cf'), linenD: mat('#cbbd9f'), cream: mat('#f5eeda'), white: mat('#f2f3f1'), whiteD: mat('#cfd6da'),
  red: mat('#b23b37'), redD: mat('#84282b'), blue: mat('#41689f'), blueD: mat('#2c4774'), green: mat('#4d8a54'), greenD: mat('#33613e'),
  teal: mat('#3b8b8b'), purple: mat('#74509f'), purpleD: mat('#4d3370'), mustard: mat('#d1a13f'),
  leather: mat('#8b5a35'), leatherD: mat('#643c23'), rope: mat('#cfae73'), straw: mat('#dcb954'), strawD: mat('#b18f38'),
  leaf: mat('#4f9147'), leafL: mat('#7bb65a'), leafD: mat('#33683a'), clay: mat('#bd6e47'), clayD: mat('#924e33'), soil: mat('#4c3423'),
  soot: mat('#2a2628'), dark: mat('#1e1c22'),
  ember: mat('#ff8a33', { emissive: true }), fire: mat('#ffc24a', { emissive: true }), lampM: mat('#ffdf95', { emissive: true }),
  cyan: mat('#62e4ff', { emissive: true }), arc: mat('#9a8cff', { emissive: true }), violet: mat('#d07aff', { emissive: true }),
  venom: mat('#8dee5e', { emissive: true }), screen: mat('#5ff0a8', { emissive: true }), alarm: mat('#ff5a4a', { emissive: true }),
  glass: mat('#a7dcee', { shiny: true }), glassD: mat('#5f9bb8', { shiny: true }), water: mat('#4a93cc', { shiny: true }),
  // painted light: emissive tones would bleach to white on faces turned up
  coal: mat('#f07a2c', { flat: true }), coalHot: mat('#ffc95a', { flat: true }), waterF: mat('#3f86c0', { flat: true }), venomF: mat('#6fcf4a', { flat: true }), venomL: mat('#a4ee74', { flat: true }),
  runeC: mat('#58c8ee', { flat: true }), runeA: mat('#8f82f5', { flat: true }), runeV: mat('#b968ee', { flat: true }), btnR: mat('#e0503f', { flat: true }), btnG: mat('#58d890', { flat: true }), btnY: mat('#f0be48', { flat: true }), btnW: mat('#cfd6da', { flat: true }),
  hood: mat('#59606d'), hoodC: mat('#a8683f'),
  paper: mat('#efe2bd'), paperD: mat('#cdb988'), ink: mat('#3b3650'), board: mat('#2f5145'), chalk: mat('#dfe9dd', { flat: true }),
  bone: mat('#e6dcc3'), meat: mat('#b8493c'), bread: mat('#cf8f45'), apple: mat('#d0402f'),
  steelBlue: mat('#5c7690'), steelBlueD: mat('#435a72'), machine: mat('#7f8a70'), machineD: mat('#5b6551'),
};
export const BOOKS = [C.red, C.blue, C.green, C.mustard, C.purple, C.teal, C.leather, C.linenD, C.redD, C.blueD];
export const JARS = [C.red, C.teal, C.mustard, C.purple, C.green, C.blue];
/** Trim by upgrade stage: bare wood, copper, iron, gold, arcane. */
export const TRIM = [C.oakD, C.copper, C.ironL, C.gold, C.runeA];

/** Hash of integers, 0..1. */
export function hn(a: number, b: number, c = 0): number {
  let h = Math.imul(Math.floor(a), 374761393) ^ Math.imul(Math.floor(b), 668265263) ^ Math.imul(Math.floor(c) + 7, 1442695040);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Planks running along x (or y, or up) with dark seams and a little grain. */
export function planks(dark: Mat, light: Mat, along: 'x' | 'y' | 'u', width = 0.2): LFx {
  return (s) => {
    const top = Math.abs(s.nu) > 0.7;
    const side = Math.abs(s.nx) > 0.7;
    if (!top && ((along === 'x' && side) || (along === 'y' && !side))) return undefined;
    const long = along === 'u' ? s.u : along === 'x' ? s.x : s.y;
    const across = along === 'u' ? (side ? s.y : s.x) : top ? (along === 'x' ? s.y : s.x) : s.u;
    const k = (across + 10) / width;
    const row = Math.floor(k);
    if ((k - row) * width < 0.022) return dark;
    const n = hn(long * 7 + row * 13, across * 44);
    return n > 0.94 ? dark : n < 0.08 ? light : undefined;
  };
}
export const oakX = planks(C.oakD, C.oakL, 'x');
export const oakU = planks(C.oakD, C.oakL, 'u');
export const walU = planks(C.walD, C.walL, 'u', 0.25);
export const walX = planks(C.walD, C.walL, 'x', 0.25);
export const pineX = planks(C.pineD, C.pineL, 'x', 0.22);
/** Courses of bricks or stones; returns null-free materials. */
export function courses(rowH: number, len: number, gap: Mat, a: Mat, b: Mat): LFx {
  return (s) => {
    const across = Math.abs(s.nx) > 0.7 ? s.y : s.x;
    const up = Math.abs(s.nu) > 0.7 ? s.y : s.u;
    const v = (up + 10) / rowH;
    const row = Math.floor(v);
    const k = (across + 10) / len + (row % 2) * 0.5 + hn(row, 3) * 0.2;
    if (v - row < 0.16 || k - Math.floor(k) < 0.09) return gap;
    const n = hn(Math.floor(k), row, 5);
    return n > 0.74 ? a : n < 0.18 ? b : undefined;
  };
}
export const bricks = courses(0.13, 0.27, C.mortar, C.brickD, C.brickL);
export const stones = courses(0.19, 0.36, C.stoneD, C.stoneL, C.stoneL);
export const slates = courses(0.19, 0.36, C.slateD, C.slateD, C.stoneD);

// ---------------------------------------------------------------- small shared parts

export function legs(p: Pen, w: number, h: number, top: number, m: Mat, r = 0.04, inset = 0.07): void {
  for (const x of [-w / 2 + inset, w / 2 - inset]) for (const y of [-h / 2 + inset, h / 2 - inset]) p.box(x - r, x + r, y - r, y + r, 0, top, m);
}
export function bottle(p: Pen, x: number, y: number, u: number, m: Mat, k = 1): void {
  p.ball(x, y, u + 0.055 * k, 0.055 * k, m);
  p.cap(x, y, u + 0.1 * k, x, y, u + 0.15 * k, 0.02 * k, C.glass);
  p.dot(x, y, u + 0.18 * k, C.leatherD, 2, 1);
}
export function candle(p: Pen, x: number, y: number, u: number): void {
  p.cap(x, y, u, x, y, u + 0.11, 0.024, C.cream);
  p.dot(x, y, u + 0.18, C.fire, 2, 3, 7);
}
export function book(p: Pen, x: number, y: number, u: number, m: Mat): void {
  p.box(x - 0.1, x + 0.1, y - 0.07, y + 0.07, u, u + 0.045, m, (s) => (s.ny > 0.5 && s.u > u + 0.01 && s.u < u + 0.035 ? C.paper : undefined));
}
export function lantern(p: Pen, x: number, y: number, u: number): void {
  p.box(x - 0.045, x + 0.045, y - 0.045, y + 0.045, u, u + 0.12, C.lampM);
  p.box(x - 0.06, x + 0.06, y - 0.06, y + 0.06, u + 0.12, u + 0.15, C.ironD);
  p.glow(x, y, u + 0.06, 11, C.lampM);
}
/** Heavy work table: legs, shelf below, planked top with trim by stage. Returns the height of the top. */
export function workTop(p: Pen, w: number, h: number, stage: number, wood: Mat = C.oak, fx: LFx = oakX): number {
  const X = w / 2 - 0.06;
  const Y = h / 2 - 0.12;
  legs(p, X * 2, Y * 2, 0.52, C.oakD, 0.055, 0.06);
  p.box(-X + 0.05, X - 0.05, -Y + 0.05, Y - 0.05, 0.14, 0.18, C.oakD);
  p.box(-X, X, -Y, Y, 0.52, 0.62, wood, (s) => {
    if (stage && Math.abs(s.nu) < 0.5 && (X - Math.abs(s.x) < 0.07 || s.u < 0.55)) return TRIM[stage];
    return fx(s);
  });
  return 0.62;
}
/** Board with hanging tools behind a bench; more tools with every stage. */
export function toolBoard(p: Pen, w: number, h: number, stage: number, u0: number, u1: number): void {
  const X = w / 2 - 0.12;
  const y = -h / 2 + 0.06;
  p.box(-X, X, y, y + 0.05, u0, u1, C.pine, (s) => (X - Math.abs(s.x) < 0.05 || u1 - s.u < 0.05 || s.u - u0 < 0.05 ? C.oakD : pineX(s)));
  const n = 2 + stage;
  const z = y + 0.075;
  for (let i = 0; i < n; i++) {
    const x = -X + 0.16 + (i * (X * 2 - 0.32)) / Math.max(1, n - 1);
    const top = u1 - 0.12;
    const m = TRIM[Math.max(2, stage)] === C.runeA ? C.gold : C.steel;
    if (i % 4 === 0) {
      p.cap(x, z, top, x, z, top - 0.28, 0.018, C.oakD);
      p.box(x - 0.08, x + 0.08, z - 0.02, z + 0.03, top - 0.06, top + 0.02, C.ironL);
    } else if (i % 4 === 1) {
      p.quad([x - 0.05, z, top], [x + 0.05, z, top], [x + 0.02, z, top - 0.27], [x - 0.02, z, top - 0.27], m);
      p.box(x - 0.055, x + 0.055, z - 0.01, z + 0.02, top, top + 0.07, C.leatherD);
    } else if (i % 4 === 2) {
      p.cap(x - 0.03, z, top, x + 0.03, z, top - 0.26, 0.016, C.ironD);
      p.cap(x + 0.03, z, top, x - 0.03, z, top - 0.26, 0.016, C.ironL);
    } else {
      p.cap(x, z, top, x, z, top - 0.2, 0.014, C.steel);
      p.cap(x, z, top - 0.18, x, z, top - 0.28, 0.026, C.red);
    }
  }
}
export function anvilAt(p: Pen, x: number, y: number, stage: number): void {
  p.cyl(x, y, 0, 0.28, 0.17, C.oakD, C.oakL, 0.16, (s) => (Math.abs(s.u - 0.2) < 0.025 ? C.ironD : undefined));
  const m = stage >= 3 ? C.steel : C.iron;
  p.box(x - 0.1, x + 0.1, y - 0.06, y + 0.06, 0.28, 0.34, m);
  p.box(x - 0.06, x + 0.06, y - 0.045, y + 0.045, 0.34, 0.41, m);
  p.box(x - 0.17, x + 0.15, y - 0.08, y + 0.08, 0.41, 0.52, m, (s) => (s.nu > 0.5 && stage ? TRIM[stage] === C.runeA ? C.cyan : undefined : undefined));
  p.cap(x + 0.14, y, 0.475, x + 0.3, y, 0.49, 0.06, m, 0.012);
}

export type Draw = (p: Pen, L: FurnLook) => void;
export function crystal(p: Pen, x: number, y: number, u: number, k: number, m: Mat): void {
  const pts: [number, number][] = [[k, 0], [0, k], [-k, 0], [0, -k]];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % 4];
    for (const v of [u, u + k * 3.4]) p.quad([x + ax, y + ay, u + k * 1.4], [x + bx, y + by, u + k * 1.4], [x, y, v], [x, y, v], m);
  }
}
/** Glowing double ring with rune marks painted on the floor. */
export function runeRing(p: Pen, R: number, m: Mat): void {
  p.disc(0, 0, 0.004, R, m, (s) => {
    const r = Math.hypot(s.x, s.y) / R;
    const a = (Math.atan2(s.y, s.x) / (Math.PI * 2) + 1) % 1;
    if (r > 0.94 || (r > 0.72 && r < 0.76)) return m;
    if (r > 0.79 && r < 0.91) {
      const k = Math.floor(a * 24);
      return (a * 24) % 1 < 0.55 && hn(k, r * 26, 4) > 0.42 ? m : null;
    }
    if (r < 0.72) for (let i = 0; i < 3; i++) if (Math.abs(Math.cos(a * Math.PI * 2 - (i * Math.PI * 2) / 3) * r - 0.36) < 0.022) return m;
    return null;
  }, 0);
}

/** Headboard: low on the near side, or it would hide who lies there. */
export function bedHead(p: Pen, w: number, x0: number, x1: number, y0: number): void {
  const top = p.rot === 1 || p.rot === 2 ? 0.46 : 0.86; // low on the near side, or it would hide who lies there
  p.box(x0 - 0.05, x1 + 0.05, y0 - 0.05, y0 + 0.03, 0, top, C.oakD, (s) => (s.u > 0.78 ? C.oakL : Math.abs(s.x) < w * 0.3 && s.u > 0.5 && s.u < 0.7 ? C.oak : undefined));
  for (const x of [x0 - 0.02, x1 + 0.02]) p.ball(x, y0 - 0.01, top + 0.06, 0.055, C.oakL);
}
