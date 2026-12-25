/** What every people shares: the setting of one building, market stalls, arenas and the things that tell its trade from outside. */
import type { SiteBuilding } from '../../../../../shared/index';
import type { ZonePaletteName } from '../../zonePalette';
import {
  GOLD, Scene, anvil, basin, brazier, chest, cloth, column, css, darker, dummy, fbox, flame, fp, frontOf, halo, hang, iconFor, keg, lathe, lighter, lit, onFront, plaque, rack, ring, shade, vary,
  type Front, type Icon, type Kit, type PlaqueShape, type RGB,
} from './parts';

/** Colours of a people, used by the shared pieces. */
export interface Tone {
  wall: RGB;
  trim: RGB;
  wood: RGB;
  metal: RGB;
  cloth: RGB;
  cloth2: RGB;
  roof: RGB;
  light: RGB;
  fire: RGB;
  sign: PlaqueShape;
}

export interface Ctx {
  k: Kit;
  b: SiteBuilding;
  pal: ZonePaletteName;
  f: Front;
  W: number;
  D: number;
  /** Look 0..3. */
  v: number;
  /** Shade of things painted on the front plane (east side is darker). */
  dim: number;
  icon: Icon | null;
  t: Tone;
  S: Scene;
  /** Palace, temple …: bigger and richer. */
  grand: boolean;
}

export function ctxOf(k: Kit, b: SiteBuilding, pal: ZonePaletteName, t: Tone, back = 0.45): Ctx {
  const f = frontOf(b, back);
  k.glowRgb = t.light;
  k.snow = pal === 'snow';
  return { k, b, pal, f, W: b.w, D: b.h, v: b.look, dim: f.side === 'E' ? 0.26 : 0, icon: iconFor(b), t, S: new Scene(), grand: b.purpose === 'palace' || b.purpose === 'temple' };
}

/** Length of the front, and the free ground left and right of the door (u, door gap already taken off). */
export function room(c: Ctx, gap = 0.75, edge = 0.25): { l: [number, number]; r: [number, number] } {
  const len = c.f.side === 'S' ? c.W : c.D;
  const a = c.f.side === 'S' ? c.f.c : len - c.f.c;
  return { l: [-a + edge, -gap], r: [gap, len - a - edge] };
}

/** Heap of goods on a table. */
export function goods(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number, cols: RGB[], n = 26): void {
  k.screen();
  const { g } = k;
  const list: [number, number, RGB][] = [];
  for (let i = 0; i < n; i++) list.push([x0 + k.r() * (x1 - x0), y0 + k.r() * (y1 - y0), cols[Math.floor(((i % 7) / 7) * cols.length)]]);
  list.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  for (const [x, y, c] of list) {
    const X = k.px(x, y);
    const Y = k.py(x, y, z + 0.05 + k.r() * 0.05);
    g.fillStyle = css(darker(c, 0.45));
    g.beginPath();
    g.arc(X + 0.8, Y + 1.2, 4.3, 0, 7);
    g.fill();
    g.fillStyle = css(c);
    g.beginPath();
    g.arc(X, Y, 4, 0, 7);
    g.fill();
    g.fillStyle = css(lighter(c, 0.65), 0.8);
    g.beginPath();
    g.arc(X - 1.3, Y - 1.4, 1.3, 0, 7);
    g.fill();
  }
}

export const GOODS: RGB[][] = [
  [[206, 72, 52], [226, 160, 62], [236, 214, 110]], [[120, 168, 72], [92, 132, 64], [214, 206, 140]], [[128, 96, 190], [196, 110, 170], [240, 214, 160]], [[88, 150, 190], [160, 210, 224], [232, 236, 240]], [[190, 130, 74], [140, 88, 54], [222, 186, 120]],
];

/** Open stall: table with goods under a cloth roof, centre (x, y); long side along x. */
export function stall(c: Ctx, x: number, y: number, w: number, d: number, i: number, roof: 'cloth' | 'none' = 'cloth'): void {
  const { k, t } = c;
  const [x0, x1, y0, y1] = [x - w / 2, x + w / 2, y - d / 2, y + d / 2];
  const h = 1.42;
  for (const [a, b] of [[x0, y0], [x1, y0], [x0, y1 - 0.02]]) k.box(a - 0.03, b - 0.03, a + 0.03, b + 0.03, 0, h + (b === y0 ? 0.22 : 0), t.wood);
  k.box(x0 + 0.04, y0 + d * 0.25, x1 - 0.04, y1 - 0.06, 0, 0.5, t.wood, (ww, hh) => {
    k.g.fillStyle = css(i % 2 ? t.cloth : t.cloth2);
    k.g.fillRect(0, hh * 0.35, ww, hh * 0.65);
    k.g.fillStyle = css(t.trim);
    k.g.fillRect(0, hh * 0.35, ww, 0.03);
  });
  goods(k, x0 + 0.1, y0 + d * 0.35, x1 - 0.1, y1 - 0.12, 0.5, GOODS[i % GOODS.length]);
  k.box(x1 - 0.03, y1 - 0.05, x1 + 0.03, y1 + 0.01, 0, h, t.wood);
  if (roof === 'cloth') {
    const n = Math.max(4, Math.round(w / 0.24));
    k.face([[x0 - 0.1, y1 + 0.16, h - 0.05], [x1 + 0.1, y1 + 0.16, h - 0.05], [x1 + 0.1, y0 - 0.06, h + 0.36], [x0 - 0.1, y0 - 0.06, h + 0.36]], (ww, hh) => {
      for (let j = 0; j < n; j++) {
        k.g.fillStyle = css(j % 2 ? (i % 2 ? t.cloth2 : t.cloth) : t.trim);
        k.g.fillRect((ww * j) / n, -0.1, ww / n + 0.01, hh + 0.2);
      }
    });
    k.face([[x0 - 0.1, y1 + 0.16, h - 0.2], [x1 + 0.1, y1 + 0.16, h - 0.2], [x1 + 0.1, y1 + 0.16, h - 0.05], [x0 - 0.1, y1 + 0.16, h - 0.05]], (ww, hh) => {
      for (let j = 0; j < n; j++) {
        k.g.fillStyle = css(darker(j % 2 ? (i % 2 ? t.cloth2 : t.cloth) : t.trim, 0.12));
        k.g.fillRect((ww * j) / n, -0.1, ww / n + 0.01, hh + 0.2);
      }
    });
  }
  hang(k, x0 + 0.05, y1 + 0.1, h - 0.15, 0.08, t.light, t.metal, 0.8, 1.5);
}

/** Sign beside or above the door, on a bracket standing free of the wall. */
export function sign(c: Ctx, u: number, v: number, s = 0.3, d = 0.08): void {
  if (!c.icon) return;
  onFront(c.k, c.f, d);
  plaque(c.k, u, v, s, c.icon, c.t.sign, darker(c.t.wood, 0.25), lighter(c.t.trim, 0.1), c.dim * 0.7);
}

/** Things standing before the front that tell the trade. */
export function dress(c: Ctx, o: { gap?: number; d?: number; flags?: boolean; poles?: boolean } = {}): void {
  const { k, f, t, b } = c;
  const { l, r } = room(c, o.gap ?? 0.8);
  const big = l[1] - l[0] >= r[1] - r[0] ? l : r;
  const small = big === l ? r : l;
  const d = o.d ?? 0.24;
  const mid = (s: [number, number]): number => (s[0] + s[1]) / 2;
  const wide = (s: [number, number]): number => s[1] - s[0];
  const P = (u: number, dd = d): [number, number] => fp(f, u, dd);
  const put = (s: [number, number], n: number, fn: (x: number, y: number, i: number) => void): void => {
    const w = wide(s);
    const m = Math.max(0, Math.min(n, Math.floor(w / 0.48)));
    const us = Array.from({ length: m }, (_, i) => s[0] + (w * (i + 0.5)) / Math.max(1, m));
    if (f.side === 'E') us.reverse(); // far ones first
    us.forEach((u, i) => fn(...P(u), i));
  };
  const crate = (x: number, y: number, i: number): void => {
    chest(k, x - 0.22, y - 0.22, 0.44, 0, vary(k, t.wood, 0.1));
    if (i % 2 === 0) chest(k, x - 0.16, y - 0.16, 0.33, 0.4, vary(k, t.wood, 0.14));
  };
  const banner = (u: number, h = 1, i: Icon | null = c.icon): void => {
    if (o.poles) {
      // round walls: the cloth hangs from its own pole
      k.line([...P(u, 0.03), 0], [...P(u, 0.03), 2.24], css(darker(t.metal, 0.1)), 0.055);
      k.line([...P(u - 0.3, 0.04), 2.08], [...P(u + 0.3, 0.04), 2.08], css(t.trim), 0.05);
    }
    onFront(k, f, 0.05);
    cloth(k, u, 2.05, 0.5, h * 1.15, t.cloth, t.trim, i, 'point', c.dim);
  };
  switch (b.purpose) {
    case 'market':
    case 'shop':
      put(big, 2, (x, y, i) => {
        chest(k, x - 0.22, y - 0.2, 0.44, 0, t.wood);
        goods(k, x - 0.18, y - 0.16, x + 0.18, y + 0.2, 0.4, GOODS[(i + c.v) % GOODS.length], 12);
      });
      put(small, 1, (x, y) => keg(k, x, y, t.wood, t.metal, 1.25));
      break;
    case 'inn':
      put(big, 3, (x, y, i) => keg(k, x, y, t.wood, t.metal, i === 1 ? 1.5 : 1.2));
      if (wide(small) > 0.7) {
        fbox(k, f, small[0] + 0.05, small[1] - 0.05, d - 0.1, d + 0.1, 0.24, 0.31, t.wood);
        fbox(k, f, small[0] + 0.1, small[0] + 0.16, d - 0.08, d + 0.08, 0, 0.24, darker(t.wood, 0.2));
        fbox(k, f, small[1] - 0.16, small[1] - 0.1, d - 0.08, d + 0.08, 0, 0.24, darker(t.wood, 0.2));
      }
      break;
    case 'barracks':
      if (wide(big) > 1) rack(k, f, mid(big), t.wood, t.metal, t.cloth);
      if (wide(small) > 1) rack(k, f, mid(small), t.wood, t.metal, t.cloth);
      break;
    case 'training':
      put(big, 2, (x, y) => dummy(k, x, y));
      if (wide(small) > 1) rack(k, f, mid(small), t.wood, t.metal, t.cloth);
      break;
    case 'storage':
    case 'warehouse':
      put(big, 3, crate);
      put(small, 2, (x, y) => keg(k, x, y, t.wood, t.metal));
      break;
    case 'forge_hall':
    case 'workshop': {
      put(big, 2, (x, y, i) => (i ? keg(k, x, y, darker(t.metal, 0.1), t.metal) : anvil(k, x, y)));
      put(small, 1, crate);
      break;
    }
    case 'alchemist':
    case 'clinic':
      put(big, 2, (x, y, i) => {
        const col: RGB = i ? [196, 92, 190] : [104, 214, 128];
        lathe(k, x, y, [[0.12, 0], [0.22, 0.1], [0.25, 0.26], [0.19, 0.42], [0.22, 0.46]], darker(t.metal, 0.15), { top: col, shine: 0.3 });
        halo(k, x, y, 0.5, 0.4, col, 0.8);
      });
      put(small, 1, (x, y) => keg(k, x, y, t.wood, t.metal, 0.9));
      break;
    case 'theatre':
      for (const s of [l, r]) if (wide(s) > 0.5) banner(s === l ? s[1] - 0.25 : s[0] + 0.25, 1.05, 'mask');
      break;
    case 'library':
    case 'guild':
    case 'townhall':
      for (const s of [l, r]) if (wide(s) > 0.5) banner(s === l ? s[1] - 0.25 : s[0] + 0.25);
      break;
    case 'temple':
    case 'palace':
      for (const s of [l, r]) if (wide(s) > 0.4) brazier(k, ...P(s === l ? s[1] - 0.1 : s[0] + 0.1), 0, t.metal, t.fire, 1.1, 3);
      break;
    default:
      if (c.v % 2) put(small, 1, (x, y) => keg(k, x, y, t.wood, t.metal, 0.9));
  }
}

/** Fighting pit: a ring of stands around sand, open to the sky. post() draws what the people put on top of the wall. */
export function arena(c: Ctx, o: { h: number; wallPaint: (w: number, h: number) => void; sand: RGB; post?: (x: number, y: number, z: number, i: number) => void; gate: (z: number) => void }): void {
  const { k, W, D, t } = c;
  const cx = W / 2;
  const cy = (D - 0.25) / 2;
  const rx = W / 2 - 0.25;
  const ry = (D - 0.45) / 2;
  const n = 28;
  const P = (i: number, q: number, z: number): [number, number, number] => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q, z];
  };
  // sand
  k.poly(Array.from({ length: n }, (_, i) => P(i, 0.6, 0.02)), css(o.sand));
  shade(k, cx, cy, 0.03, Math.min(rx, ry) * 0.55, 0.22);
  k.flat(0.03);
  k.g.strokeStyle = css(t.trim, 0.7);
  k.g.lineWidth = 0.05;
  k.g.beginPath();
  k.g.ellipse(cx, cy, rx * 0.28, ry * 0.28, 0, 0, 7);
  k.g.stroke();
  const rows = 4;
  const far = (i: number): boolean => Math.cos(((i + 0.5) / n) * Math.PI * 2) / rx + Math.sin(((i + 0.5) / n) * Math.PI * 2) / ry < 0;
  // far stands: seats seen from inside
  const seat = (i: number): void => {
    for (let s = rows - 1; s >= 0; s--) {
      const q0 = 0.62 + (s / rows) * 0.36;
      const q1 = 0.62 + ((s + 1) / rows) * 0.36;
      const z0 = o.h * (0.2 + (0.8 * (s + 1)) / rows);
      const z1 = s ? o.h * (0.2 + (0.8 * s) / rows) : 0;
      const col = vary(k, (i + s) % 5 === 0 ? t.cloth : lit(t.wall, 0.06), 0.06);
      k.poly([P(i, q0, z0), P(i + 1, q0, z0), P(i + 1, q1, z0), P(i, q1, z0)], css(lit(col, 0.12)));
      k.poly([P(i, q0, z1), P(i + 1, q0, z1), P(i + 1, q0, z0), P(i, q0, z0)], css(lit(col, -0.28)));
    }
    // back rim
    k.poly([P(i, 0.98, o.h * 0.9), P(i + 1, 0.98, o.h * 0.9), P(i + 1, 0.98, o.h + 0.16), P(i, 0.98, o.h + 0.16)], css(lit(t.wall, -0.1)));
    k.poly([P(i, 0.98, o.h + 0.16), P(i + 1, 0.98, o.h + 0.16), P(i + 1, 1.03, o.h + 0.16), P(i, 1.03, o.h + 0.16)], css(lit(t.trim, 0.1)));
  };
  for (let i = 0; i < n; i++) if (far(i)) seat(i);
  // end walls where the high stands stop
  for (let i = 0; i < n; i++) {
    const prev = far((i + n - 1) % n);
    if (prev === far(i)) continue;
    const pts: [number, number, number][] = [P(i, 0.62, 0)];
    for (let s = 0; s < rows; s++) {
      const z0 = o.h * (0.2 + (0.8 * (s + 1)) / rows);
      pts.push(P(i, 0.62 + (s / rows) * 0.36, z0), P(i, 0.62 + ((s + 1) / rows) * 0.36, z0));
    }
    pts.push(P(i, 0.98, o.h + 0.16), P(i, 1.03, o.h + 0.16), P(i, 1, o.h), P(i, 1, 0));
    k.poly(pts, css(lit(t.wall, prev ? -0.22 : -0.1)));
    k.line(P(i, 0.98, o.h + 0.17), P(i, 1.03, o.h + 0.17), css(lit(t.trim, 0.1)), 0.05);
  }
  for (let i = 0; i < n; i += 4) if (far(i)) o.post?.(...P(i, 1, o.h + 0.16), i);
  // near stands: only their top steps show over the outer wall
  const near = Array.from({ length: n }, (_, i) => i).filter((i) => !far(i));
  const key = (i: number): number => P(i + 0.5, 1, 0)[0] + P(i + 0.5, 1, 0)[1];
  near.sort((a, b) => key(a) - key(b));
  const low = o.h * 0.78;
  for (const i of near) {
    for (let s = 0; s < 3; s++) {
      const q0 = 0.7 + s * 0.1;
      k.poly([P(i, q0, low - (2 - s) * 0.16), P(i + 1, q0, low - (2 - s) * 0.16), P(i + 1, q0 + 0.1, low - (2 - s) * 0.16), P(i, q0 + 0.1, low - (2 - s) * 0.16)], css(lit(vary(k, t.wall, 0.06), 0.02 + s * 0.06)));
    }
    k.face([P(i + 1, 1, 0), P(i, 1, 0), P(i, 1, low), P(i + 1, 1, low)], o.wallPaint);
    k.poly([P(i, 0.96, low), P(i + 1, 0.96, low), P(i + 1, 1.02, low), P(i, 1.02, low)], css(lit(t.trim, 0.2)));
  }
  for (const i of near) if (i % 4 === 0) o.post?.(...P(i, 1, low), i);
  o.gate(low);
}

export { GOLD, basin, column, flame, ring };
