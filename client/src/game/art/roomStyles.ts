/**
 * Floors and walls of the civilizations (2026-12-25): what roomShell.ts paints for the styles no human house has. Everything is a
 * function of the place on the floor (tiles) or on the wall (a along it, u up it, h its height), so rooms join without seams.
 * A style may look different by people (`arch`): carved stone is grey with gold runes for dwarves, basalt with embers for
 * dragons and demons, sandstone with a green inlay for lamias.
 */
import type { ArchStyle, FloorStyle, WallStyle } from '../../../../shared/index';
import { mat, type Mat } from './raster';

export type FloorFn = (x: number, y: number) => Mat;
export type WallFn = (a: number, u: number, h: number) => Mat;
export interface WallLook { face: WallFn; cap: Mat; /** Door posts and window frames. */ frame: Mat }

function hn(a: number, b: number, c = 0): number {
  let h = Math.imul(Math.floor(a), 374761393) ^ Math.imul(Math.floor(b), 668265263) ^ Math.imul(Math.floor(c) + 7, 1442695040);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fr = (v: number): number => v - Math.floor(v);
const flat = (c: string): Mat => mat(c, { flat: true });
const three = (a: string, b: string, c: string): [Mat, Mat, Mat] => [mat(a), mat(b), mat(c)];
const tone = (m: readonly Mat[], q: number): Mat => m[q < 0.42 ? 0 : q < 0.74 ? 1 : 2]!;
/** Smooth wander, -1..1. */
const wave = (x: number, k: number): number => Math.sin(x * 1.7 + k) * 0.6 + Math.sin(x * 4.1 + k * 2.3) * 0.4;

// ---------------------------------------------------------------- living wood (elves)

const LW = { w: three('#a98653', '#b8945f', '#987748'), seam: mat('#6d5533'), grain: mat('#8a6b40'), moss: mat('#6f9350'), mossL: mat('#93b565'), leaf: mat('#5c8f47'), bark: three('#8d7049', '#9c7e55', '#7e6340'), barkD: mat('#58452c'), barkL: mat('#b7986a'), rune: flat('#cdeb98'), cap: mat('#7a6040') };
const woodFloor: FloorFn = (x, y) => {
  const v = y * 2.3 + 0.16 * wave(x * 0.7, 0) + 50;
  const row = Math.floor(v);
  const k = v - row;
  if (k < 0.075) return LW.seam;
  if (k < 0.14 && hn(x * 7, row, 3) > 0.62) return hn(x * 14, row, 4) > 0.5 ? LW.moss : LW.mossL;
  const eye = fr(x / 3.1 + hn(row, 5)) * 3.1 - 1.5;
  const d = Math.hypot(eye, (k - 0.52) * 1.7);
  if (d < 0.42) return fr(d * 9) < 0.3 ? LW.grain : LW.w[2];
  if (fr(k * 4 + 0.35 * wave(x, row)) < 0.11) return LW.grain;
  return tone(LW.w, hn(row, 2));
};
const woodWall: WallFn = (a, u, h) => {
  const v = a * 1.55 + 0.11 * Math.sin(u * 2.4 + Math.floor(a * 1.55) * 1.7);
  const n = Math.floor(v);
  const k = v - n;
  // moss below, hanging ivy above
  if (u < 0.12 + 0.1 * hn(a * 9, 2)) return hn(a * 14, u * 14, 6) > 0.5 ? LW.moss : LW.mossL;
  if (h > 1.5) {
    const drop = 0.24 + 0.55 * hn(a * 3.5, 8) ** 2;
    if (h - u < drop && hn(a * 15, u * 13, 2) > 0.42) return hn(a * 21, u * 17, 3) > 0.55 ? LW.mossL : LW.leaf;
  }
  if (k < 0.07) return LW.barkD;
  if (k < 0.17) return LW.barkL;
  if (hn(n, 4) > 0.6 && Math.abs(k - 0.55 - 0.1 * Math.sin(u * 6 + n)) < 0.03 && u > 0.3 && u < 1.7) return LW.rune;
  if (fr(k * 5 + 0.3 * Math.sin(u * 5 + n * 3)) < 0.16) return LW.barkD;
  return tone(LW.bark, k * 0.6 + hn(n, 9) * 0.4);
};

// ---------------------------------------------------------------- carved stone (dwarves, dragons, demons, lamias)

interface Carved { s: [Mat, Mat, Mat]; gap: Mat; inlay: Mat; rune: Mat; cap: Mat; edge: Mat }
const CARVED = {
  dwarf: { s: three('#6d7079', '#787b85', '#62656e'), gap: mat('#46484f'), inlay: mat('#c79a3e', { shiny: true }), rune: flat('#ffc65c'), cap: mat('#8b8e98'), edge: mat('#8e919b') },
  dragon: { s: three('#57494a', '#635354', '#4c4041'), gap: mat('#2c2425'), inlay: mat('#b5743a', { shiny: true }), rune: flat('#ff8a3a'), cap: mat('#7a4a34'), edge: mat('#776364') },
  demon: { s: three('#4a3d52', '#55465e', '#403547'), gap: mat('#241c2a'), inlay: mat('#b9812f', { shiny: true }), rune: flat('#ff5b9c'), cap: mat('#5d3a55'), edge: mat('#6b5975') },
  snake: { s: three('#c3a873', '#cfb582', '#b59a66'), gap: mat('#8a7148'), inlay: mat('#2f8f77'), rune: flat('#5fd6a0'), cap: mat('#2f7f6b'), edge: mat('#ddc698') },
} satisfies Record<string, Carved>;
const carvedOf = (a?: ArchStyle): Carved => (a === 'dragonstone' ? CARVED.dragon : a === 'infernal' ? CARVED.demon : a === 'serpent' ? CARVED.snake : CARVED.dwarf);
/** Crooked veins of light, in cells of one tile. */
const crack = (x: number, y: number): boolean => Math.abs(wave(x * 0.8, 3) * 0.5 + wave(y * 0.9 + x * 0.3, 1) * 0.5) < 0.022;
const carvedFloor = (c: Carved): FloorFn => (x, y) => {
  const X = x / 2;
  const Y = y / 2;
  const p = Math.abs(fr(X) - 0.5) * 2; // 0 middle .. 1 edge of a 2 × 2 slab
  const q = Math.abs(fr(Y) - 0.5) * 2;
  const e = Math.max(p, q);
  if (e > 0.965) return c.gap;
  if (e > 0.83 && e < 0.875) return c.inlay;
  const d = p + q;
  const s = hn(X, Y, 3);
  if (c === CARVED.snake) {
    // scales in the slab, a green ring in the middle
    if (Math.abs(Math.hypot(p, q) - 0.4) < 0.05) return c.inlay;
    if (e < 0.83) {
      const r = Math.floor(y * 5);
      const k = fr(x * 5 + (r & 1) * 0.5) - 0.5;
      if (Math.abs(fr(y * 5) - 0.75 + k * k * 2.6) < 0.1) return c.s[2];
    }
  } else if (c === CARVED.dwarf) {
    if (d > 0.62 && d < 0.7) return c.inlay;
    if (d < 0.16) return c.inlay;
    if (d < 0.62 && Math.min(p, q) < 0.035) return c.gap;
  } else if (e < 0.8 && crack(x, y)) return hn(x * 6, y * 6, 1) > 0.25 ? c.rune : c.gap;
  if (hn(x * 12, y * 12, 4) > 0.97) return c.gap;
  return tone(c.s, s * 0.7 + 0.3 * hn(x * 3, y * 3, 5));
};
const carvedWall = (c: Carved): WallFn => (a, u, h) => {
  if (u < 0.12) return c.gap;
  if (u < 0.17) return c.edge;
  if (h > 1.5) {
    // frieze under the ceiling
    if (u > h - 0.1) return c.edge;
    if (u > h - 0.36) {
      const z = (u - (h - 0.36)) / 0.26;
      if (z < 0.1 || z > 0.9) return c.inlay;
      const k = fr(a * 2.5);
      if (c === CARVED.snake) return Math.abs(z - 0.5 - 0.3 * Math.sin(a * 11)) < 0.11 ? c.inlay : c.s[1];
      const g = hn(a * 2.5, 6);
      if (Math.abs(k - 0.3) < 0.07 || (g > 0.4 && Math.abs(k - 0.3 - Math.abs(z - (g > 0.7 ? 0.7 : 0.4)) * 0.9) < 0.07 && k < 0.72)) return c.rune;
      return c.gap;
    }
    // half pillars
    const p = fr(a / 3 + 0.5) * 3 - 1.5;
    if (Math.abs(p) < 0.2) return Math.abs(p) > 0.15 ? c.gap : Math.abs(p) < 0.035 ? c.inlay : c.edge;
  }
  const v = (u - 0.17) / 0.38;
  const row = Math.floor(v);
  const x = a * 1.1 + (row & 1) * 0.5;
  const k = fr(x);
  if (v - row < 0.09 || k < 0.045) return c.gap;
  if (v - row > 0.88 || k > 0.94) return c.edge;
  if ((c === CARVED.dragon || c === CARVED.demon) && crack(a * 1.3, u * 1.6 + 2)) return c.rune;
  return tone(c.s, hn(row, x, 7));
};

// ---------------------------------------------------------------- earth (goblins)

const EA = { d: three('#7b5f41', '#866949', '#6e5438'), dark: mat('#4d3a27'), root: mat('#a98a5c'), stone: mat('#8b8071'), stoneD: mat('#6a6156'), board: three('#8f6c44', '#9b774d', '#80603b'), nail: mat('#3f3a36'), tin: mat('#8a8f8a'), rust: mat('#a2603a'), moss: mat('#748a44') };
const earthFloor: FloorFn = (x, y) => {
  const px = Math.floor(x / 3);
  const py = Math.floor(y / 3);
  // patches of old boards trodden into the clay
  if (hn(px, py, 21) > 0.58) {
    const ax = fr(x / 3) * 3 - 0.35;
    const ay = fr(y / 3) * 3 - 0.45;
    if (ax > 0 && ax < 2.2 && ay > 0 && ay < 1.6) {
      const r = Math.floor(ay / 0.4);
      const end = 0.12 * hn(px, r, 5);
      if (ax > end && ax < 2.2 - end) {
        if (fr(ay / 0.4) < 0.1) return EA.dark;
        if (Math.abs(ax - end - 0.12) < 0.03 && Math.abs(fr(ay / 0.4) - 0.5) < 0.09) return EA.nail;
        return tone(EA.board, hn(px * 7 + r, py, 6));
      }
    }
  }
  const h = hn(x * 9, y * 9, 6);
  if (h > 0.972) return EA.stone;
  if (h > 0.955) return EA.moss;
  return tone(EA.d, hn(x * 2.1, y * 2.1, 8) * 0.55 + h * 0.45);
};
const earthWall: WallFn = (a, u, h) => {
  const full = h > 1.5;
  if (full) {
    const p = fr(a / 2.5) * 2.5;
    if (p < 0.18) return p < 0.035 || p > 0.15 ? EA.dark : tone(EA.board, hn(a / 2.5, u * 3));
    if (u > h - 0.17) return u < h - 0.145 ? EA.dark : EA.board[0]!;
    // a sheet of tin nailed over a hole
    const c = Math.floor(a / 2.5);
    if (hn(c, 31) > 0.55 && p > 0.7 && p < 1.5 && u > 0.3 && u < 0.84) {
      if (Math.min(p - 0.7, 1.5 - p, u - 0.3, 0.84 - u) < 0.03) return EA.dark;
      return hn(a * 8, u * 8, 3) > 0.7 ? EA.rust : EA.tin;
    }
    const r = wave(a * 1.1, 2) * 0.22 + 1.95 - 0.0;
    if (Math.abs(u - r) < 0.03) return EA.root;
    if (u < r && hn(a * 5, 12) > 0.72 && u > r - 0.7 * hn(a * 5, 13)) return Math.abs(fr(a * 5) - 0.5) < 0.17 ? EA.root : EA.d[2]!;
  }
  const gx = a * 2.2 + hn(u * 2.6, 4) * 0.7;
  const s = hn(gx, u * 2.6, 9);
  if (s > 0.74) {
    const d = Math.hypot(fr(gx) - 0.5, (fr(u * 2.6) - 0.5) * 0.85);
    if (d < 0.36) return d > 0.29 ? EA.dark : fr(u * 2.6) < 0.4 ? EA.stoneD : EA.stone;
  }
  return tone(EA.d, hn(a * 3, u * 4, 8) * 0.6 + hn(a * 10, u * 12, 2) * 0.4);
};

// ---------------------------------------------------------------- marble (gods; the halls of vampires)

interface Marble { a: [Mat, Mat, Mat]; b: [Mat, Mat, Mat]; vein: Mat; gold: Mat; cap: Mat }
const MARBLE = {
  white: { a: three('#e8e5db', '#f0ede4', '#dedacf'), b: three('#cfd8e6', '#d9e1ec', '#c4cedd'), vein: mat('#bdb8ad'), gold: mat('#dcb04c', { shiny: true }), cap: mat('#e3c06a') },
  dark: { a: three('#3d3942', '#474350', '#35313a'), b: three('#8c2834', '#97303c', '#7c222d'), vein: mat('#6a6470'), gold: mat('#c3a45e', { shiny: true }), cap: mat('#4d4450') },
} satisfies Record<string, Marble>;
const marbleOf = (a?: ArchStyle): Marble => (a === 'gothic' || a === 'infernal' ? MARBLE.dark : MARBLE.white);
const vein = (x: number, y: number, k: number): boolean => Math.abs(fr(x * 0.7 + 0.28 * wave(y * 1.3, k) + k * 0.31) - 0.5) < 0.012 + 0.012 * hn(x * 6, y * 6, 3);
const marbleFloor = (m: Marble): FloorFn => (x, y) => {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const ax = fr(x);
  const ay = fr(y);
  const e = Math.min(ax, ay, 1 - ax, 1 - ay);
  if (e < 0.022) return m.gold;
  const s = (tx + ty) & 1 ? m.b : m.a;
  if ((tx & 1) === 0 && (ty & 1) === 0) {
    const d = Math.abs(ax - 0.5) + Math.abs(ay - 0.5);
    if (d < 0.13 || (d > 0.27 && d < 0.31)) return m.gold;
  }
  if (vein(x + tx * 0.37, y, tx * 3 + ty)) return m.vein;
  return tone(s, hn(tx, ty, 5));
};
const marbleWall = (m: Marble): WallFn => (a, u, h) => {
  if (u < 0.14) return m.b[2];
  if (u < 0.18) return m.gold;
  if (h > 1.5) {
    if (u > h - 0.07) return m.gold;
    if (u > h - 0.24) return fr(a * 6) < 0.3 ? m.b[2] : m.a[1]; // teeth under the ceiling
    if (u > h - 0.28) return m.gold;
    const p = fr(a / 3 + 0.5) * 3 - 1.5;
    if (Math.abs(p) < 0.24) {
      if (u > h - 0.42 || u < 0.3) return Math.abs(p) > 0.21 ? m.vein : m.a[1];
      if (Math.abs(p) > 0.19) return m.vein;
      return fr((p + 0.19) * 13) < 0.28 ? m.vein : m.a[1]; // fluting
    }
  }
  if (u > 0.76 && u < 0.79) return m.gold;
  if (u < 0.76) {
    const k = fr(a) - 0.5;
    if (Math.abs(Math.abs(k) - 0.42) < 0.012 && u > 0.26 && u < 0.68) return m.vein;
    if (Math.abs(k) < 0.42 && (Math.abs(u - 0.26) < 0.012 || Math.abs(u - 0.68) < 0.012)) return m.vein;
    return m.b[0];
  }
  return vein(a, u * 1.4, 2) ? m.vein : m.a[0];
};

// ---------------------------------------------------------------- crystal (slimes)

const CR = { f: [mat('#8fb4dd'), mat('#9fc2e6'), mat('#82a6d2'), mat('#a8b0e6'), mat('#93c9dc')], seam: mat('#6a8cbd'), glint: flat('#dff6ff'), w: [mat('#7898cf'), mat('#8cadde'), mat('#9b92d8'), mat('#7fbdd4'), mat('#6d86c2')], wd: mat('#4d669f'), glow: flat('#a8f0ff'), cap: mat('#a9c6ee') };
const crystalFloor: FloorFn = (x, y) => {
  // triangles with their own tone, like cut glass
  const X = x * 1.15;
  const Y = y * 1.15;
  const up = fr(X) + fr(Y) > 1 ? 1 : 0;
  const d = Math.min(fr(X), fr(Y), Math.abs(fr(X) + fr(Y) - 1) * 0.71);
  if (d < 0.028) return CR.seam;
  const s = hn(X, Y, 3 + up);
  if (d > 0.03 && d < 0.055 && s > 0.55) return CR.glint;
  return CR.f[Math.floor(s * 5)]!;
};
const crystalWall: WallFn = (a, u, h) => {
  if (u < 0.1) return CR.wd;
  // shards standing side by side; each splits into a lit and a dark facet
  const n = Math.floor(a * 1.7);
  const k = fr(a * 1.7);
  const top = h > 1.5 ? 1.15 + 0.95 * hn(n, 2) : h + 1;
  const tip = (u - top + 0.3) / 0.3;
  const w = tip > 0 ? Math.max(0, 1 - tip) * 0.5 : 0.5;
  const mid = 0.5 + 0.16 * (hn(n, 7) - 0.5);
  if (Math.abs(k - 0.5) > w) {
    // the shards behind
    const b = Math.floor(a * 2.6 + 0.4);
    const q = fr(a * 2.6 + 0.4);
    return q < 0.05 ? CR.wd : q < 0.5 ? CR.w[4]! : CR.wd;
  }
  const edge = w - Math.abs(k - 0.5);
  if (edge < 0.035) return hn(n, 3) > 0.55 ? CR.glow : CR.cap;
  const t = CR.w[Math.floor(hn(n, 5) * 4)]!;
  if (Math.abs(k - mid) < 0.018) return CR.cap;
  return k < mid ? t : CR.w[4]!;
};

// ---------------------------------------------------------------- bone (undead)

const BO = { s: three('#565a56', '#606460', '#4b4f4b'), gap: mat('#33362f'), bone: mat('#cfc6ab'), boneD: mat('#9d957c'), boneL: mat('#e2dac2'), hole: mat('#23231f'), glow: flat('#7ff0b8'), cap: mat('#8f8a76') };
const boneFloor: FloorFn = (x, y) => {
  const row = Math.floor(y * 1.5);
  const v = fr(y * 1.5);
  const xx = x * 1.05 + (row & 1) * 0.5 + hn(row, 1) * 0.3;
  const k = fr(xx);
  if (v < 0.06 || k < 0.045) return BO.gap;
  const s = hn(row, xx, 2);
  if (s > 0.86) {
    // long bones set crosswise into the slab
    const p = (k - 0.5) * 0.95;
    const q = (v - 0.53) * 0.67;
    for (const g of [1, -1]) {
      const l = p * 0.83 + q * 0.56 * g;
      const d = Math.abs(-p * 0.56 * g + q * 0.83);
      if (Math.abs(l) < 0.27 && d < (Math.abs(l) > 0.2 ? 0.06 : 0.032)) return d < 0.02 ? BO.boneL : BO.bone;
    }
  }
  return tone(BO.s, s * 1.15);
};
const boneWall: WallFn = (a, u, h) => {
  if (u < 0.1) return BO.gap;
  const full = h > 1.5;
  // a course of skulls
  const lo = 0.62;
  if (u > lo && u < lo + 0.3) {
    const n = Math.floor(a * 3.2);
    const p = (fr(a * 3.2) - 0.5) / 3.2;
    const q = u - lo - 0.17;
    const d = Math.hypot(p, q);
    if (d < 0.125 || (Math.abs(p) < 0.07 && q < 0 && q > -0.15)) {
      if (Math.hypot(Math.abs(p) - 0.045, q + 0.005) < 0.03) return hn(n, 41) > 0.86 ? BO.glow : BO.hole;
      if (Math.abs(p) < 0.012 && q < -0.035 && q > -0.07) return BO.hole;
      if (q < -0.095 && fr(p * 40) < 0.35) return BO.boneD;
      return d < 0.07 && q > 0 ? BO.boneL : BO.bone;
    }
    return BO.gap;
  }
  if (u < lo) {
    // ends of stacked long bones
    const v = u * 7;
    const r = Math.floor(v);
    const k = a * 6.2 + (r & 1) * 0.5;
    const d = Math.hypot(fr(k) - 0.5, fr(v) - 0.5);
    if (d > 0.45) return BO.gap;
    const s = hn(k, r, 3);
    return d < 0.17 ? BO.boneD : s > 0.7 ? BO.boneD : s > 0.3 ? BO.bone : BO.boneL;
  }
  if (full) {
    const p = fr(a / 3 + 0.5) * 3 - 1.5;
    if (Math.abs(p) < 0.17) return Math.abs(p) > 0.13 ? BO.gap : fr(u * 5) < 0.2 ? BO.boneD : BO.bone; // a spine up the wall
    if (u > h - 0.12) return BO.cap;
  }
  const v = (u - lo) / 0.32;
  const row = Math.floor(v);
  const x = a * 1.35 + (row & 1) * 0.5;
  if (v - row < 0.1 || fr(x) < 0.05) return BO.gap;
  return tone(BO.s, hn(row, x, 11));
};

// ---------------------------------------------------------------- coral (Atlantis, merfolk)

const CO = { sand: three('#d9cba6', '#e2d6b4', '#cebf98'), ripple: mat('#bfae86'), teal: mat('#58a7ab'), tealD: mat('#3f8389'), pearl: mat('#f3ede2', { shiny: true }), pink: mat('#e59a8e'), scale: [mat('#8fcfcf'), mat('#a4dbd6'), mat('#7dc0c4'), mat('#e3b3a8')], line: mat('#4f979c'), base: mat('#e8d9bd'), gold: mat('#d9b15a', { shiny: true }), cap: mat('#e7a597') };
const coralFloor: FloorFn = (x, y) => {
  const e = Math.max(Math.abs(fr(x / 3) - 0.5), Math.abs(fr(y / 3) - 0.5)) * 6; // 0..3 from the middle of a 3 × 3 field
  const mx = Math.floor(x * 8);
  const my = Math.floor(y * 8);
  if (e > 2.62 && e < 2.9) return fr(x * 8) < 0.16 || fr(y * 8) < 0.16 ? CO.ripple : (mx + my) & 1 ? CO.teal : hn(mx, my) > 0.8 ? CO.pink : CO.tealD;
  if (hn(x / 3, y / 3, 7) > 0.45) {
    // a scallop laid in the middle
    const p = (fr(x / 3) - 0.5) * 3;
    const q = (fr(y / 3) - 0.5) * 3 - 0.5;
    const d = Math.hypot(p, q);
    const g = Math.atan2(p, -q);
    if (d < 0.95 && Math.abs(g) < 1.15) return d > 0.89 || fr((g + 1.15) * 3.9) < 0.12 ? CO.tealD : d < 0.16 ? CO.pearl : fr((g + 1.15) * 3.9) < 0.55 ? CO.scale[1]! : CO.scale[0]!;
  }
  if (fr(y * 2.4 + 0.3 * wave(x * 0.8, 1)) < 0.12) return CO.ripple;
  if (hn(x * 10, y * 10, 4) > 0.985) return CO.pearl;
  return tone(CO.sand, hn(x * 2.5, y * 2.5, 5) * 0.6 + hn(x * 11, y * 11, 6) * 0.4);
};
const coralWall: WallFn = (a, u, h) => {
  if (u < 0.1) return CO.tealD;
  if (u > 0.68 && u < 0.8) {
    // a string of pearls between golden lines
    if (u < 0.695 || u > 0.785) return CO.gold;
    return Math.hypot(fr(a * 7) - 0.5, (u - 0.74) * 7) < 0.33 ? CO.pearl : CO.teal;
  }
  if (h > 1.5 && u > h - 0.12) return fr(a * 3) < 0.08 ? CO.gold : CO.cap;
  if (u < 0.68) return Math.abs(fr(a * 2.2) - 0.5) < 0.05 ? CO.ripple : fr(a * 2.2) < 0.5 ? CO.base : CO.sand[2];
  // fish scales
  const v = (u - 0.8) * 4.6;
  const row = Math.floor(v);
  const k = a * 2.9 + (row & 1) * 0.5;
  const p = fr(k) - 0.5;
  const q = 1 - (v - row);
  const r = Math.sqrt(p * p * 3 + (1 - q) * (1 - q) * 0.0 + q * q * 0.72);
  const over = r > 0.86; // belongs to the row above
  if (Math.abs(r - 0.86) < 0.05) return CO.line;
  const s = over ? hn(Math.floor(k + (p > 0 ? 0.5 : -0.5) + 0.5), row + 1, 5) : hn(k, row, 5);
  return CO.scale[s > 0.88 ? 3 : Math.floor(s * 3)]!;
};

// ---------------------------------------------------------------- gothic wallpaper (vampires, demons)

interface Gothic { p: Mat; pat: Mat; wood: Mat; woodD: Mat; woodL: Mat; gold: Mat }
const GOTHIC = {
  red: { p: mat('#7d2430'), pat: mat('#6a1c29'), wood: mat('#4b2b2c'), woodD: mat('#2e1a1d'), woodL: mat('#683d3c'), gold: mat('#c9a860', { shiny: true }) },
  violet: { p: mat('#5b3064'), pat: mat('#4b2654'), wood: mat('#3f2536'), woodD: mat('#251522'), woodL: mat('#5b384e'), gold: mat('#cf8a42', { shiny: true }) },
} satisfies Record<string, Gothic>;
const gothicWall = (g: Gothic): WallFn => (a, u, h) => {
  if (u < 0.1) return g.woodD;
  if (u < 0.7) {
    // pointed panels
    const k = Math.abs(fr(a * 1.5) - 0.5) / 1.5;
    if (k > 0.31) return k > 0.322 ? g.woodD : g.woodL;
    const top = 0.62 - k * k * 2.6;
    if (u > 0.16 && u < top) return k > 0.25 || u < 0.19 || u > top - 0.03 ? g.woodD : g.wood;
    return g.woodL;
  }
  if (u < 0.75) return g.gold;
  if (h > 1.5) {
    if (u > h - 0.05) return g.woodD;
    if (u > h - 0.16) return g.wood;
    if (u > h - 0.19) return g.gold;
    const p = Math.abs(fr(a / 3 + 0.5) * 3 - 1.5);
    if (p < 0.15) return p > 0.12 ? g.woodD : p < 0.03 ? g.woodL : g.wood;
    // ribs springing from the posts
    const arch = h - 0.19 - (0.55 - p) * (0.55 - p) * 1.4;
    if (p < 0.55 && u > arch) return u < arch + 0.04 ? g.gold : g.wood;
  }
  // damask
  const row = Math.floor(u * 2.6);
  const x = (fr(a * 1.8 + (row & 1) * 0.5) - 0.5) / 1.8;
  const y = (fr(u * 2.6) - 0.5) / 2.6;
  const d = Math.abs(x) * 1.25 + Math.abs(y);
  if (d < 0.05 || (d > 0.09 && d < 0.13 && fr(Math.atan2(y, x) * 1.27) < 0.72) || (Math.abs(x) < 0.012 && Math.abs(y) < 0.17)) return g.pat;
  return g.p;
};

// ---------------------------------------------------------------- lookup

/** Purple carpet for demons: the crimson one is roomShell's own. */
const CV = { a: mat('#542a5c'), b: mat('#4a2452'), l: mat('#c97b3c'), d: mat('#331839') };
const demonCarpet: FloorFn = (x, y) => {
  const d = Math.abs(fr(x + y) - 0.5) + Math.abs(fr(x - y) - 0.5);
  if (d < 0.13) return CV.l;
  if (Math.abs(d - 0.62) < 0.045) return CV.d;
  return (Math.floor(x * 2) + Math.floor(y * 2)) & 1 ? CV.b : CV.a;
};

/** null: one of roomShell's own floors. */
export function peopleFloor(style: FloorStyle, arch?: ArchStyle): FloorFn | null {
  switch (style) {
    case 'livingwood': return woodFloor;
    case 'carved': return carvedFloor(carvedOf(arch));
    case 'earth': return earthFloor;
    case 'marble': return marbleFloor(marbleOf(arch));
    case 'crystal': return crystalFloor;
    case 'bone': return boneFloor;
    case 'coral': return coralFloor;
    case 'carpet': return arch === 'infernal' ? demonCarpet : null;
    default: return null;
  }
}
/** null: one of roomShell's own walls. */
export function peopleWall(style: WallStyle, arch?: ArchStyle): WallLook | null {
  switch (style) {
    case 'livingwood': return { face: woodWall, cap: LW.cap, frame: LW.barkL };
    case 'carved': { const c = carvedOf(arch); return { face: carvedWall(c), cap: c.cap, frame: c.inlay }; }
    case 'earth': return { face: earthWall, cap: EA.board[2], frame: EA.board[0] };
    case 'marble': { const m = marbleOf(arch); return { face: marbleWall(m), cap: m.cap, frame: m.gold }; }
    case 'crystal': return { face: crystalWall, cap: CR.cap, frame: CR.wd };
    case 'bone': return { face: boneWall, cap: BO.cap, frame: BO.boneD };
    case 'coral': return { face: coralWall, cap: CO.cap, frame: CO.gold };
    case 'gothic': { const g = arch === 'infernal' ? GOTHIC.violet : GOTHIC.red; return { face: gothicWall(g), cap: g.woodL, frame: g.woodD }; }
    default: return null;
  }
}
/** Where a room has round portholes instead of square windows: under water, and in crystal. */
export const roundWindow = (arch?: ArchStyle): boolean => arch === 'coral' || arch === 'crystal' || arch === 'burrow';
/** Pointed windows. */
export const pointedWindow = (arch?: ArchStyle): boolean => arch === 'gothic' || arch === 'infernal' || arch === 'crypt' || arch === 'treehouse' || arch === 'divine';
