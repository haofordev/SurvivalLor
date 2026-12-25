/**
 * The shell of a room (interior rework, 2026-12-23): floor, walls, windows, the way out and stairs, painted once per room on the
 * same Raster as furniture and people. An isometric cutaway:
 *  - back walls (north and west of a floor) stand full height, unless they would hide another floor: those are partitions, cut at
 *    PART_H with a cap;
 *  - front walls (south and east) are cut down to a low lip; the front door is a gap in it with a mat before it;
 *  - `base` holds what nothing can stand behind (floor + full walls); lips, partitions and stairs are `pieces` that renderRoom.ts
 *    sorts with the furniture.
 * World coordinates everywhere: f = x, r = y in room tiles, u up in model units (PROP_K). Every sprite's foot is world (0, 0).
 * Window panes are left transparent: the sky is drawn behind the base.
 * Images rooms/floor_<style> (512 px = 8 × 8 tiles) and rooms/wall_<style> (512 px = 4 tiles × the wall height) replace the painting.
 */
import { Terrain } from '../../../../shared/index';
import type { FloorStyle, InteriorView, WallStyle } from '../../../../shared/index';
import { isoMatrix, isoX, isoY } from '../iso';
import { VIEW_PER_PX } from '../characters';
import { artImage } from './images';
import { PROP_K } from './props';
import { peopleFloor, peopleWall, pointedWindow, roundWindow } from './roomStyles';
import { PPU, RASTER, mat, type Mat, type PixelSprite, type Shader } from './raster';

/** Heights in model units. */
export const WALL_H = 2.2;
export const PART_H = 1.05;
const LIP_H = 0.2;
/** Thickness of full walls and lips, tiles. */
const T = 0.26;
export const WIN = { a0: 0.12, a1: 0.88, u0: 0.92, u1: 1.78 };

/** Something of the shell that is depth sorted: [x0, x1] × [y0, y1] is its footprint. */
export interface ShellPiece {
  sp: PixelSprite;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Partition: may turn see-through before the own player. */
  tall: boolean;
}
/** A window in the wall behind tile (x, y): 'N' = the wall north of it, 'W' = west of it. */
export interface ShellWindow {
  side: 'N' | 'W';
  x: number;
  y: number;
}
export interface RoomShell {
  base: PixelSprite;
  pieces: ShellPiece[];
  windows: ShellWindow[];
  /** Silhouette in view units: light and darkness stay inside it. */
  outline: Path2D;
}

function hn(a: number, b: number, c = 0): number {
  let h = Math.imul(Math.floor(a), 374761393) ^ Math.imul(Math.floor(b), 668265263) ^ Math.imul(Math.floor(c) + 7, 1442695040);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fr = (v: number): number => v - Math.floor(v);

// ---------------------------------------------------------------- materials

const M = {
  wood: [mat('#9a6a3f'), mat('#a57448'), mat('#8f6038')], woodSeam: mat('#6b4527'),
  stone: [mat('#85827d'), mat('#918e87'), mat('#7a7873')], stoneSeam: mat('#5c5a58'),
  tileA: mat('#d8d3c4'), tileB: mat('#9db3b0'), tileSeam: mat('#8b8f88'),
  dirt: [mat('#7d5c3e'), mat('#87654a'), mat('#735338')], pebble: mat('#a08a6c'),
  carpet: mat('#8a3b40'), carpetB: mat('#7a3239'), carpetL: mat('#c89a4e'), carpetD: mat('#5f262e'),
  metal: [mat('#6c747d'), mat('#757e87')], metalSeam: mat('#4b525b'), rivet: mat('#a2abb4'),
  logs: [mat('#8a5c36'), mat('#93643c'), mat('#81552f')], logL: mat('#ab7a4c'), logD: mat('#5a3a22'),
  wst: [mat('#8f8b84'), mat('#9b978f'), mat('#827e78')], wstD: mat('#605d59'),
  plaster: mat('#dccdaa'), plasterB: mat('#d0bf99'), beam: mat('#6a4327'), beamL: mat('#835736'), wains: mat('#93633c'), wainsD: mat('#6f4728'),
  brick: [mat('#9d5140'), mat('#a95c48'), mat('#8f4737')], mortar: mat('#b8a28c'),
  steel: [mat('#76818c'), mat('#808b96')], steelD: mat('#535c66'), stripe: mat('#c9a13d'),
  cloth: mat('#e0d5b8'), clothB: mat('#b9574a'), clothD: mat('#c3b58f'), pole: mat('#7d5636'),
  top: mat('#3b2f2d'), topStone: mat('#6d6a68'), topMetal: mat('#59616b'),
  matR: mat('#a5423a'), matL: mat('#d9ae5c'), matD: mat('#7c2d2c'), sill: mat('#a87d50'), frame: mat('#74492b'), frameM: mat('#8d98a2'),
  capP: mat('#5f4130'), dark: mat('#15111a', { flat: true }), step: mat('#a87547'), stepD: mat('#80552f'), lamp: mat('#ffdf95', { emissive: true }),
};

function floorMat(style: FloorStyle, x: number, y: number): Mat {
  switch (style) {
    case 'wood': {
      const row = Math.floor(y * 4);
      if (fr(y * 4) < 0.14) return M.woodSeam;
      const off = hn(row, 3) * 3;
      const len = 2.6;
      const b = Math.floor((x + off) / len);
      if (fr((x + off) / len) < 0.02) return M.woodSeam;
      const h = hn(row, b, 5);
      // a few grain strokes
      if (hn(Math.floor(x * 5), row, 9) > 0.93 && Math.abs(fr(y * 4) - 0.55) < 0.12) return M.wood[2];
      return M.wood[h < 0.4 ? 0 : h < 0.75 ? 1 : 2];
    }
    case 'stone': {
      const row = Math.floor(y * 1.6);
      const xx = x * 1.25 + (row & 1) * 0.5 + hn(row, 1) * 0.3;
      if (fr(y * 1.6) < 0.075 || fr(xx) < 0.055) return M.stoneSeam;
      const h = hn(row, Math.floor(xx), 2);
      if (hn(Math.floor(x * 13), Math.floor(y * 13), 4) > 0.965) return M.stoneSeam;
      return M.stone[h < 0.4 ? 0 : h < 0.72 ? 1 : 2];
    }
    case 'tile': {
      if (fr(x * 2) < 0.07 || fr(y * 2) < 0.07) return M.tileSeam;
      return (Math.floor(x * 2) + Math.floor(y * 2)) & 1 ? M.tileB : M.tileA;
    }
    case 'dirt': {
      const h = hn(Math.floor(x * 9), Math.floor(y * 9), 6);
      if (h > 0.975) return M.pebble;
      const big = hn(Math.floor(x * 2.3), Math.floor(y * 2.3), 8) * 0.6 + h * 0.4;
      return M.dirt[big < 0.34 ? 2 : big > 0.66 ? 1 : 0];
    }
    case 'carpet': {
      const a = fr(x + y);
      const b = fr(x - y);
      const d = Math.abs(a - 0.5) + Math.abs(b - 0.5);
      if (d < 0.13) return M.carpetL;
      if (Math.abs(d - 0.62) < 0.045) return M.carpetD;
      return (Math.floor(x * 2) + Math.floor(y * 2)) & 1 ? M.carpetB : M.carpet;
    }
    default: {
      const ax = fr(x);
      const ay = fr(y);
      if (ax < 0.045 || ay < 0.045) return M.metalSeam;
      if (Math.abs(Math.abs(ax - 0.52) - 0.38) < 0.04 && Math.abs(Math.abs(ay - 0.52) - 0.38) < 0.04) return M.rivet;
      return M.metal[(Math.floor(x) + Math.floor(y)) & 1];
    }
  }
}

/** Wall face at `a` along the wall (world tiles) and height u, of a wall `h` high. */
function wallMat(style: WallStyle, a: number, u: number, h: number): Mat {
  const full = h > 1.5;
  switch (style) {
    case 'timber': {
      const k = u / 0.275;
      const row = Math.floor(k);
      const v = fr(k);
      if (u < 0.1) return M.logD;
      if (full && fr(a / 4) * 4 < 0.17) return fr(a / 4) * 4 < 0.045 ? M.logD : M.beamL;
      if (v < 0.13) return M.logD;
      if (v > 0.62 && v < 0.86) return hn(Math.floor(a * 3), row, 3) > 0.25 ? M.logL : M.logs[1];
      return M.logs[hn(row, Math.floor(a / 2.7 + hn(row, 1)), 7) < 0.5 ? 0 : 2];
    }
    case 'stone': {
      const k = u / 0.31;
      const row = Math.floor(k);
      const x = a * 1.55 + (row & 1) * 0.5 + hn(row, 2) * 0.4;
      if (fr(k) < 0.12 || fr(x) < 0.07) return M.wstD;
      const q = hn(row, Math.floor(x), 11);
      return M.wst[q < 0.4 ? 0 : q < 0.72 ? 1 : 2];
    }
    case 'plaster': {
      if (u < 0.1) return M.wainsD;
      if (u < 0.62) return fr(a * 4) < 0.12 ? M.wainsD : M.wains;
      if (u < 0.7) return M.beamL;
      if (full) {
        const p = fr(a / 3) * 3;
        if (p < 0.16) return p < 0.04 ? M.wainsD : M.beam;
        if (u > h - 0.16) return M.beam;
      }
      return hn(Math.floor(a * 6), Math.floor(u * 9), 13) > 0.86 ? M.plasterB : M.plaster;
    }
    case 'brick': {
      if (u < 0.1) return M.wstD;
      const k = u / 0.16;
      const row = Math.floor(k);
      const x = a * 2.6 + (row & 1) * 0.5;
      if (fr(k) < 0.2 || fr(x) < 0.09) return M.mortar;
      const q = hn(row, Math.floor(x), 17);
      return M.brick[q < 0.45 ? 0 : q < 0.75 ? 1 : 2];
    }
    case 'metal': {
      if (u < 0.1) return M.steelD;
      if (u > 0.62 && u < 0.72) return M.stripe;
      const x = fr(a);
      if (x < 0.05 || Math.abs(u - 1.45) < 0.025) return M.steelD;
      if (Math.abs(Math.abs(x - 0.525) - 0.4) < 0.028 && fr(u * 3) < 0.12) return M.rivet;
      return M.steel[Math.floor(a) & 1];
    }
    default: {
      const p = fr(a / 2) * 2;
      if (full && p < 0.1) return M.pole;
      if (u < 0.06) return M.clothD;
      const s = Math.floor(a * 2) & 1;
      if (fr(a * 2 + 0.06 * Math.sin(u * 5)) < 0.13) return s ? M.clothB : M.clothD;
      return s ? M.clothB : M.cloth;
    }
  }
}
const capMat = (s: WallStyle): Mat => (s === 'stone' || s === 'brick' ? M.topStone : s === 'metal' ? M.topMetal : s === 'plaster' || s === 'timber' ? M.beamL : M.pole);

// ---------------------------------------------------------------- geometry

/** Sprite px per view unit, per half tile, per height unit. */
const PX = 1 / VIEW_PER_PX;
const HX = PX / 2;
const HU = PPU * PROP_K * Math.cos(Math.PI / 6);

export interface ShellInput {
  w: number;
  h: number;
  terrain: Uint8Array;
  view: InteriorView;
  /** Tile keys (y * w + x) behind which no window may be (tall furniture, pictures). */
  noWindow: ReadonlySet<number>;
}

/** Loaded override images change the picture: part of the cache key. */
export function shellArtKey(v: InteriorView): string {
  return `${artImage(`rooms/floor_${v.floorStyle}`) ? 1 : 0}${artImage(`rooms/wall_${v.wallStyle}`) ? 1 : 0}`;
}

/** > 0 inside the opening, the distance to its edge. */
function windowDepth(q: number, u: number, round: boolean, point: boolean): number {
  if (round) return 0.4 - Math.hypot(q - 0.5, u - (WIN.u0 + WIN.u1) / 2);
  const k = Math.abs(q - 0.5);
  const top = point ? WIN.u1 + 0.02 - k * k * 2.4 : WIN.u1;
  return Math.min(q - WIN.a0, WIN.a1 - q, u - WIN.u0, top - u);
}

const NONE = 0;
const TALL = 1;
const PART = 2;
const LIP = 3;

export function buildShell(inp: ShellInput): RoomShell {
  const { w, h, terrain, view } = inp;
  const ws = view.wallStyle;
  const own = peopleWall(ws, view.style);
  const wallAt = own ? own.face : (a: number, u: number, hh: number): Mat => wallMat(ws, a, u, hh);
  const ownFloor = peopleFloor(view.floorStyle, view.style);
  const capP = own ? own.cap : M.capP;
  const beam = own ? own.frame : M.beam;
  const at = (x: number, y: number): number => (x >= 0 && y >= 0 && x < w && y < h ? terrain[y * w + x] : Terrain.RoomVoid);
  const floor = (x: number, y: number): boolean => at(x, y) === Terrain.RoomFloor;
  const kind = new Uint8Array(w * h);
  let bx0 = w;
  let by0 = h;
  let bx1 = 0;
  let by1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const wall = at(x, y) === Terrain.RoomWall;
      if (!floor(x, y) && !wall) continue;
      bx0 = Math.min(bx0, x);
      by0 = Math.min(by0, y);
      bx1 = Math.max(bx1, x);
      by1 = Math.max(by1, y);
      if (!wall) continue;
      const back = floor(x, y + 1) || floor(x + 1, y) || floor(x + 1, y + 1);
      let hides = false;
      for (let k = 1; k <= 2 && !hides; k++) hides = floor(x - k, y - k) || floor(x - k, y - k + 1) || floor(x - k + 1, y - k);
      kind[y * w + x] = !back ? LIP : hides ? PART : TALL;
    }
  }
  // The corner post where a partition begins is part of it.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (kind[y * w + x] === TALL && !floor(x, y + 1) && !floor(x + 1, y) && ((x + 1 < w && kind[y * w + x + 1] === PART) || (y + 1 < h && kind[(y + 1) * w + x] === PART))) kind[y * w + x] = PART;
    }
  }
  const kd = (x: number, y: number): number => (x >= 0 && y >= 0 && x < w && y < h ? kind[y * w + x] : NONE);
  // A full wall going on past the end of a partition keeps its face.
  const faceN = (x: number, y: number): boolean => kd(x, y) === TALL && (floor(x, y + 1) || (kd(x - 1, y) === TALL && floor(x - 1, y + 1) && kd(x + 1, y) === TALL && floor(x + 1, y + 1)));
  const faceW = (x: number, y: number): boolean => kd(x, y) === TALL && (floor(x + 1, y) || (kd(x, y - 1) === TALL && floor(x + 1, y - 1) && kd(x, y + 1) === TALL && floor(x + 1, y + 1)));

  // Windows: every third tile of a full wall, away from tall furniture. Never underground.
  const windows: ShellWindow[] = [];
  const winKey = new Set<string>();
  if (view.floor !== 2 && ws !== 'canvas') {
    const tryWin = (side: 'N' | 'W', x: number, y: number): boolean => {
      if (inp.noWindow.has(y * w + x)) return false;
      windows.push({ side, x, y });
      winKey.add(`${side}${x},${y}`);
      return true;
    };
    for (let y = 0; y < h; y++) {
      let run = 0;
      for (let x = 0; x < w; x++) {
        const f = kd(x, y) === TALL && floor(x, y + 1) && floor(x - 1, y + 1) && floor(x + 1, y + 1);
        run = f ? run + 1 : 0;
        if (run && run % 3 === 1 && !tryWin('N', x, y + 1)) run--;
      }
    }
    for (let x = 0; x < w; x++) {
      let run = 0;
      for (let y = 0; y < h; y++) {
        const f = kd(x, y) === TALL && floor(x + 1, y) && floor(x + 1, y - 1) && floor(x + 1, y + 1);
        run = f ? run + 1 : 0;
        if (run && run % 3 === 1 && !tryWin('W', x + 1, y)) run--;
      }
    }
  }

  const R = RASTER;
  const begin = (x0: number, y0: number, x1: number, y1: number, top: number): void => {
    // integer anchors keep every piece on the pixel grid of the base
    const W = Math.ceil((x1 - x0 + y1 - y0) * HX) + 6;
    const H = Math.ceil(((x1 - x0 + y1 - y0) * HX) / 2 + top * HU) + 6;
    R.begin(W, H, Math.round(3 - (x0 - y1) * HX), Math.round(3 + top * HU - ((x0 + y0) * HX) / 2), Math.PI / 4, PROP_K, 0);
  };
  const ex = view.exit;
  const door = view.kind === 'site' || (view.floor ?? 0) === 0;
  const stairs = view.stairs ?? [];
  const height = [0, 1, -1];
  const goesUp = (to: number): boolean => height[to] > height[view.floor ?? 0];
  const hole = (x: number, y: number): boolean => stairs.some((s) => s.x === x && s.y === y && !goesUp(s.to));

  // ---- floor
  begin(bx0, by0, bx1 + 1, by1 + 1, WALL_H + 0.1);
  const fShade: Shader = (s) => {
    const tx = Math.floor(s.f);
    const ty = Math.floor(s.r);
    if (door && tx === ex.x && ty === ex.y) {
      // the mat at the front door
      const mx = s.f - tx;
      const my = s.r - ty;
      const e = Math.min(mx - 0.08, 0.92 - mx, my - 0.3, 0.94 - my);
      if (e > 0) return e < 0.035 ? M.matD : e > 0.09 && e < 0.135 ? M.matL : M.matR;
    }
    return ownFloor ? ownFloor(s.f, s.r) : floorMat(view.floorStyle, s.f, s.r);
  };
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      if (!floor(x, y)) continue;
      if (hole(x, y)) stairsDown(x, y);
      else R.quad([x, y, 0], [x + 1, y, 0], [x + 1, y + 1, 0], [x, y + 1, 0], M.wood[0], fShade);
    }
  }
  if (door) R.quad([ex.x, ex.y + 1, 0], [ex.x + 1, ex.y + 1, 0], [ex.x + 1, ex.y + 1.32, 0], [ex.x, ex.y + 1.32, 0], M.sill);

  // ---- full walls
  const cap = own ? own.cap : capMat(ws);
  const frame = own ? own.frame : ws === 'metal' ? M.frameM : M.frame;
  const round = roundWindow(view.style);
  const point = pointedWindow(view.style);
  const face = (side: 'N' | 'W', tx: number, ty: number): Shader => {
    const win = winKey.has(`${side}${tx},${ty}`);
    return (s) => {
      const a = side === 'N' ? s.f : s.r;
      if (win) {
        const q = a - (side === 'N' ? tx : ty);
        const e = windowDepth(q, s.u, round, point);
        if (e > 0) return e < 0.07 || Math.abs(q - 0.5) < 0.025 || Math.abs(s.u - 1.35) < 0.025 ? frame : null;
      }
      return wallAt(a, s.u, WALL_H);
    };
  };
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      if (kd(x, y) !== TALL) continue;
      const fN = faceN(x, y);
      const fW = faceW(x, y);
      const Y = y + 1;
      const X = x + 1;
      if (fN) {
        R.quad([X, Y, 0], [x, Y, 0], [x, Y, WALL_H], [X, Y, WALL_H], M.plaster, face('N', x, Y));
        R.quad([x, Y - T, WALL_H], [X, Y - T, WALL_H], [X, Y, WALL_H], [x, Y, WALL_H], cap);
        R.quad([X, Y - T, 0], [X, Y, 0], [X, Y, WALL_H], [X, Y - T, WALL_H], M.top);
        if (!round && winKey.has(`N${x},${Y}`)) R.quad([x + 0.06, Y, WIN.u0], [x + 0.94, Y, WIN.u0], [x + 0.94, Y + 0.09, WIN.u0], [x + 0.06, Y + 0.09, WIN.u0], M.sill);
      }
      if (fW) {
        R.quad([X, y, 0], [X, Y, 0], [X, Y, WALL_H], [X, y, WALL_H], M.plaster, face('W', X, y));
        R.quad([X - T, y, WALL_H], [X, y, WALL_H], [X, Y, WALL_H], [X - T, Y, WALL_H], cap);
        R.quad([X, Y, 0], [X - T, Y, 0], [X - T, Y, WALL_H], [X, Y, WALL_H], M.top);
        if (!round && winKey.has(`W${X},${y}`)) R.quad([X, y + 0.06, WIN.u0], [X + 0.09, y + 0.06, WIN.u0], [X + 0.09, y + 0.94, WIN.u0], [X, y + 0.94, WIN.u0], M.sill);
      }
      if (!fN && !fW) {
        R.quad([X - T, Y - T, WALL_H], [X, Y - T, WALL_H], [X, Y, WALL_H], [X - T, Y, WALL_H], cap);
        R.quad([X, Y, 0], [X - T, Y, 0], [X - T, Y, WALL_H], [X, Y, WALL_H], M.top);
        R.quad([X, Y - T, 0], [X, Y, 0], [X, Y, WALL_H], [X, Y - T, WALL_H], M.top);
      }
    }
  }
  const base = R.finish(0, 3);
  overlay(base, view, { bx0, by0, bx1, by1 }, floor, faceN, faceW, winKey, hole);

  // ---- pieces
  const pieces: ShellPiece[] = [];
  const done = new Uint8Array(w * h);
  const partShade: Shader = (s) => (s.u > PART_H - 0.09 ? capP : wallAt( Math.abs(s.nf) > 0.5 ? s.r : s.f, s.u, PART_H));
  // door posts where a doorway cuts the wall
  const post = (lo: boolean, hi: boolean, a0: number, a1: number, along: 'f' | 'r'): Shader => (s) => ((lo && s[along] < a0 + 0.13) || (hi && s[along] > a1 - 0.13) ? beam : partShade(s));
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const free = (tx: number, ty: number): boolean => kd(tx, ty) === PART && !done[ty * w + tx];
      if (!free(x, y)) continue;
      let nx = 1;
      while (free(x + nx, y)) nx++;
      let ny = 1;
      while (free(x, y + ny)) ny++;
      if (nx >= ny) ny = 1;
      else nx = 1;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) done[(y + j) * w + x + i] = 1;
      const X = x + nx;
      const Y = y + ny;
      begin(x, y, X, Y, PART_H + 0.1);
      R.quad([X, Y, 0], [x, Y, 0], [x, Y, PART_H], [X, Y, PART_H], M.plaster, post(floor(x - 1, y), floor(X, y), x, X, 'f'));
      R.quad([X, y, 0], [X, Y, 0], [X, Y, PART_H], [X, y, PART_H], M.plaster, post(floor(x, y - 1), floor(x, Y), y, Y, 'r'));
      R.quad([x, y, PART_H], [X, y, PART_H], [X, Y, PART_H], [x, Y, PART_H], capP, (s) => (own ? undefined : Math.min(s.f - x, X - s.f, s.r - y, Y - s.r) < 0.09 ? M.logD : fr((nx >= ny ? s.r : s.f) * 3) < 0.1 ? M.logD : undefined));
      pieces.push({ sp: R.finish(0, 3), x0: x, y0: y, x1: X, y1: Y, tall: true });
    }
  }
  const lip = (x0: number, y0: number, x1: number, y1: number, hgt: number, lamp = false): void => {
    begin(x0, y0, x1, y1, hgt + 0.25);
    R.quad([x1, y1, 0], [x0, y1, 0], [x0, y1, hgt], [x1, y1, hgt], M.top);
    R.quad([x1, y0, 0], [x1, y1, 0], [x1, y1, hgt], [x1, y0, hgt], M.top);
    R.quad([x0, y0, hgt], [x1, y0, hgt], [x1, y1, hgt], [x0, y1, hgt], lamp ? M.beamL : cap);
    if (lamp) {
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      R.sphere(cx, cy, hgt + 0.09, 0.1, M.lamp);
      R.glowAt(cx, cy, hgt + 0.09, 9, M.lamp);
    }
    pieces.push({ sp: R.finish(0, 3), x0, y0, x1, y1, tall: false });
  };
  // Lips: runs along x (floor to the north) and along y (floor to the west).
  const gap = (x: number, y: number): boolean => door && x === ex.x && y === ex.y + 1;
  const lipS = (x: number, y: number): boolean => kd(x, y) === LIP && (floor(x, y - 1) || (floor(x - 1, y - 1) && floor(x + 1, y - 1))) && !gap(x, y);
  const lipE = (x: number, y: number): boolean => kd(x, y) === LIP && (floor(x - 1, y) || (floor(x - 1, y - 1) && floor(x - 1, y + 1)));
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      if (!lipS(x, y) || lipS(x - 1, y)) continue;
      let X = x + 1;
      while (lipS(X, y)) X++;
      // the corner to the east belongs to this run
      lip(x, y, X + (kd(X, y) === LIP && !gap(X, y) ? T : 0), y + T, LIP_H);
    }
  }
  for (let x = bx0; x <= bx1; x++) {
    for (let y = by0; y <= by1; y++) {
      if (!lipE(x, y) || lipE(x, y - 1)) continue;
      let Y = y + 1;
      while (lipE(x, Y)) Y++;
      lip(x, y, x + T, Y, LIP_H);
    }
  }
  if (door) {
    lip(ex.x - 0.18, ex.y + 1, ex.x + 0.04, ex.y + 1 + T, 0.62, true);
    lip(ex.x + 0.96, ex.y + 1, ex.x + 1.18, ex.y + 1 + T, 0.62, true);
  }
  for (const s of stairs) {
    if (!goesUp(s.to)) continue;
    begin(s.x, s.y, s.x + 1, s.y + 1, 1.9);
    const n = 6;
    const x0 = s.x + 0.1;
    const x1 = s.x + 0.9;
    for (let i = 0; i < n; i++) {
      const y1 = s.y + 1 - (i * 0.96) / n;
      const y0 = s.y + 1 - ((i + 1) * 0.96) / n;
      const u = 0.24 * (i + 1);
      R.quad([x1, y1, u - 0.24], [x0, y1, u - 0.24], [x0, y1, u], [x1, y1, u], M.stepD);
      R.quad([x0, y0, u], [x1, y0, u], [x1, y1, u], [x0, y1, u], M.step);
      R.quad([x1, y0, 0], [x1, y1, 0], [x1, y1, u], [x1, y0, u], M.beam);
    }
    R.capsule(s.x + 0.94, s.y + 0.95, 0.75, s.x + 0.94, s.y + 0.08, 1.85, 0.035, 0.035, M.beamL);
    R.capsule(s.x + 0.94, s.y + 0.95, 0, s.x + 0.94, s.y + 0.95, 0.8, 0.045, 0.045, M.beam);
    pieces.push({ sp: R.finish(0, 2), x0: s.x, y0: s.y, x1: s.x + 1, y1: s.y + 1, tall: false });
  }
  const outline = new Path2D();
  const poly = (...pts: [number, number, number][]): void => {
    const q = pts.map(([x, y, u]) => [isoX(x, y), isoY(x, y, u * PROP_K)]);
    outline.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) outline.lineTo(q[i][0], q[i][1]);
    outline.closePath();
  };
  // all clockwise on screen, so they add up
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      if (floor(x, y)) poly([x, y, 0], [x + 1 + T, y, 0], [x + 1 + T, y + 1 + T, 0], [x, y + 1 + T, 0]);
      else if (kd(x, y) === TALL) {
        const top = WALL_H + 0.02;
        if (faceN(x, y)) poly([x, y + 1, top], [x, y + 1 - T, top], [x + 1, y + 1 - T, top], [x + 1, y + 1, top], [x + 1, y + 1, 0], [x, y + 1, 0]);
        if (faceW(x, y)) poly([x + 1, y + 1, top], [x + 1 - T, y + 1, top], [x + 1 - T, y, top], [x + 1, y, top], [x + 1, y, 0], [x + 1, y + 1, 0]);
      } else if (kd(x, y) === PART) poly([x, y, PART_H], [x + 1, y, PART_H], [x + 1, y, 0], [x + 1, y + 1, 0], [x, y + 1, 0], [x, y + 1, PART_H]);
    }
  }
  return { base, pieces, windows, outline };
}

/** A stairwell: steps going down to the north, darker and darker, with a rail beside it. */
function stairsDown(x: number, y: number): void {
  const R = RASTER;
  R.quad([x, y, 0], [x + 1, y, 0], [x + 1, y + 1, 0], [x, y + 1, 0], M.dark, (s) => {
    const a = s.f - x;
    const b = (y + 1 - s.r) * 5.2;
    if (a < 0.08 || a > 0.92 || b > 4.9) return M.beam;
    const i = Math.floor(b);
    if (i >= 4 || fr(b) < 0.3) return M.dark;
    return i === 0 ? M.step : i === 1 ? M.stepD : i === 2 ? M.logD : M.top;
  });
  for (const b of [0.05, 0.95]) R.capsule(x + 0.95, y + b, 0, x + 0.95, y + b, 0.7, 0.045, 0.045, M.beam);
  R.capsule(x + 0.95, y + 0.05, 0.68, x + 0.95, y + 0.95, 0.68, 0.035, 0.035, M.beamL);
}

type At = (x: number, y: number) => boolean;
/** Override images and soft contact shade, painted over the finished base. */
function overlay(base: PixelSprite, v: InteriorView, b: { bx0: number; by0: number; bx1: number; by1: number }, floor: At, faceN: At, faceW: At, winKey: ReadonlySet<string>, hole: At): void {
  const g = base.c.getContext('2d')!;
  g.globalCompositeOperation = 'source-atop';
  const ground = isoMatrix(PX, base.ox, base.oy);
  const fi = artImage(`rooms/floor_${v.floorStyle}`);
  if (fi) {
    const p = g.createPattern(fi, 'repeat')!;
    p.setTransform(new DOMMatrix([8 / fi.naturalWidth, 0, 0, 8 / fi.naturalHeight, 0, 0]));
    g.setTransform(...ground);
    g.fillStyle = p;
    for (let y = b.by0; y <= b.by1; y++) for (let x = b.bx0; x <= b.bx1; x++) if (floor(x, y) && !hole(x, y) && !(x === v.exit.x && y === v.exit.y)) g.fillRect(x, y, 1.01, 1.01);
  }
  // contact shade on the floor along walls
  g.setTransform(...ground);
  const D = 0.55;
  const shade = (x0: number, y0: number, x1: number, y1: number, a: number, x: number, y: number, w: number, h: number): void => {
    const q = g.createLinearGradient(x0, y0, x1, y1);
    q.addColorStop(0, `rgba(14,8,20,${a})`);
    q.addColorStop(1, 'rgba(14,8,20,0)');
    g.fillStyle = q;
    g.fillRect(x, y, w, h);
  };
  for (let y = b.by0; y <= b.by1; y++) {
    for (let x = b.bx0; x <= b.bx1; x++) {
      if (!floor(x, y)) continue;
      if (!floor(x, y - 1)) shade(0, y, 0, y + D, 0.42, x, y, 1, D);
      if (!floor(x - 1, y)) shade(x, 0, x + D, 0, 0.34, x, y, D, 1);
    }
  }
  const wi = artImage(`rooms/wall_${v.wallStyle}`);
  for (let y = b.by0; y <= b.by1; y++) {
    for (let x = b.bx0; x <= b.bx1; x++) {
      for (const side of ['N', 'W'] as const) {
        if (!(side === 'N' ? faceN(x, y) : faceW(x, y))) continue;
        // the face as a unit square: along the wall, and down from its top
        const px = side === 'N' ? x : x + 1;
        const py = side === 'N' ? y + 1 : y;
        g.setTransform(side === 'N' ? HX : -HX, HX / 2, 0, WALL_H * HU, base.ox + (px - py) * HX, base.oy + ((px + py) * HX) / 2 - WALL_H * HU);
        if (wi) {
          g.save();
          g.beginPath();
          g.rect(0, 0, 1, 1);
          if (winKey.has(side === 'N' ? `N${x},${y + 1}` : `W${x + 1},${y}`)) g.rect(WIN.a0, 1 - WIN.u1 / WALL_H, WIN.a1 - WIN.a0, (WIN.u1 - WIN.u0) / WALL_H);
          g.clip('evenodd');
          const iw = wi.naturalWidth / 4;
          g.drawImage(wi, ((side === 'N' ? x : y) & 3) * iw, 0, iw, wi.naturalHeight, 0, 0, 1, 1);
          g.restore();
        }
        // darker toward the ceiling and the floor, so the room feels closed
        const sh = g.createLinearGradient(0, 0, 0, 1);
        sh.addColorStop(0, 'rgba(12,8,22,0.34)');
        sh.addColorStop(0.45, 'rgba(12,8,22,0.06)');
        sh.addColorStop(0.9, 'rgba(12,8,22,0)');
        sh.addColorStop(1, 'rgba(12,8,22,0.25)');
        g.fillStyle = sh;
        g.fillRect(0, 0, 1, 1);
      }
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
}
