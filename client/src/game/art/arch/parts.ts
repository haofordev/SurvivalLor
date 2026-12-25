/**
 * Shapes shared by the architecture of the civilizations (arch/<style>.ts), on top of exteriorKit.ts: solids of revolution
 * (domes, columns, trunks), prisms and spires, height fields (mounds, shells), foliage, shaped doors and windows, flames, signs.
 * Coordinates as in the kit: x east, y south, z up, in tiles from the north-west corner of the footprint.
 */
import type { NpcRole, SiteBuilding } from '../../../../../shared/index';
import type { RGB } from '../../zonePalette';
import { css, darker, lighter, mixRgb } from '../../groundArt';
import { ISO_LIFT } from '../../iso';
import { EXT_RES as RES, beam, type G, type Kit, type V3 } from '../exteriorKit';
import { ROLE_SIGN, icon, type Icon } from '../exteriors';

export type { RGB, G, V3, Kit, Icon };
export { css, darker, lighter, mixRgb, beam };

const NIGHT: RGB = [22, 24, 56];
const SUN: RGB = [255, 246, 220];
export const GOLD: RGB = [222, 176, 78];
export const IRON: RGB = [58, 58, 68];
const Q = Math.SQRT1_2;

/** Light l from −1 (deep shade) to 1 (bright). */
export const lit = (c: RGB, l: number): RGB => (l > 0 ? mixRgb(c, SUN, Math.min(0.75, l)) : mixRgb(c, NIGHT, Math.min(0.85, -l)));
export const vary = (k: Kit, c: RGB, a: number): RGB => lit(c, (k.r() - 0.5) * 2 * a);
export const pick = <T>(k: Kit, l: readonly T[]): T => l[Math.floor(k.r() * l.length)];

/** Erases the night glow under a screen path. */
function wipe(k: Kit, path: (g: G) => void): void {
  k.glow.setTransform(1, 0, 0, 1, 0, 0);
  k.glow.globalCompositeOperation = 'destination-out';
  path(k.glow);
  k.glow.fillStyle = '#000';
  k.glow.fill();
  k.glow.globalCompositeOperation = 'source-over';
}

/** Tile drawing order inside one building: far things first. Register parts with their ground position, then run(). */
export class Scene {
  private readonly list: [number, number, () => void][] = [];
  add(x: number, y: number, paint: () => void, z = 0): void {
    this.list.push([x + y + z * 0.02, this.list.length, paint]);
  }
  run(): void {
    this.list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const e of this.list) e[2]();
    this.list.length = 0;
  }
}

// ---------------------------------------------------------------- solids of revolution

export interface LatheOpt {
  /** 0..1; translucent bodies let the back and what stands inside show through. */
  alpha?: number;
  /** Glossy highlight (0..1). */
  shine?: number;
  /** Colour by height share 0..1. */
  tint?: (t: number) => RGB;
  /** Inner light at night. */
  glow?: RGB;
  glowA?: number;
  /** Cap colour on top (when the last radius > 0). */
  top?: RGB;
  /** Ambient: shifts the whole shading. */
  lift?: number;
}

/** Radius at height z of a profile. */
export function radiusAt(prof: readonly (readonly [number, number])[], z: number): number {
  for (let i = 1; i < prof.length; i++) {
    const [r0, z0] = prof[i - 1];
    const [r1, z1] = prof[i];
    if (z <= z1) return z1 - z0 < 1e-6 ? r1 : r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
  }
  return prof[prof.length - 1][0];
}

/** A body turned around the vertical axis at (x, y). prof = [radius, z] from the bottom up. */
export function lathe(k: Kit, x: number, y: number, prof: readonly (readonly [number, number])[], col: RGB, o: LatheOpt = {}): void {
  k.screen();
  const { g } = k;
  const cx = k.px(x, y);
  const zb = prof[0][1];
  const zt = prof[prof.length - 1][1];
  const outline = (q: G): void => {
    q.beginPath();
    const [r0, z0] = prof[0];
    q.ellipse(cx, k.py(x, y, z0), r0 * Q * RES, r0 * Q * RES * 0.5, 0, 0, Math.PI);
    for (const [r, z] of prof) q.lineTo(cx - r * Q * RES, k.py(x, y, z));
    const [r1, z1] = prof[prof.length - 1];
    q.ellipse(cx, k.py(x, y, z1), r1 * Q * RES, r1 * Q * RES * 0.5, 0, Math.PI, Math.PI * 2);
    for (let i = prof.length - 1; i >= 0; i--) q.lineTo(cx + prof[i][0] * Q * RES, k.py(x, y, prof[i][1]));
    q.closePath();
  };
  const a = o.alpha ?? 1;
  if (a > 0.85) wipe(k, outline);
  g.save();
  g.globalAlpha = a;
  for (let i = 1; i < prof.length; i++) {
    const [r0, z0] = prof[i - 1];
    const [r1, z1] = prof[i];
    const y0 = k.py(x, y, z0);
    const y1 = k.py(x, y, z1);
    const R0 = r0 * Q * RES;
    const R1 = r1 * Q * RES;
    const R = Math.max(R0, R1, 1);
    // slope of the surface: 0 upright, 1 flat and facing up, −1 facing down
    const up = (r0 - r1) / (Math.hypot(r0 - r1, z1 - z0) || 1);
    const c = o.tint ? o.tint(((z0 + z1) / 2 - zb) / Math.max(0.001, zt - zb)) : col;
    const gr = g.createLinearGradient(cx - R, 0, cx + R, 0);
    for (let j = 0; j <= 6; j++) {
      const t = -1 + j / 3;
      const f = Math.sqrt(Math.max(0, 1 - t * t));
      const n = Math.sqrt(1 - Math.min(0.98, up * up));
      const l = (o.lift ?? 0) - 0.22 + n * (-0.42 * t + 0.3 * f) + 0.42 * Math.max(0, up) + 0.3 * Math.min(0, up);
      gr.addColorStop(j / 6, css(lit(c, l)));
    }
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(cx, y0, R0, R0 / 2, 0, 0, Math.PI);
    g.lineTo(cx - R1, y1);
    g.lineTo(cx + R1, y1);
    g.closePath();
    g.fill();
    if (a === 1) {
      g.strokeStyle = gr;
      g.lineWidth = 0.8;
      g.stroke();
    }
  }
  const [rt] = prof[prof.length - 1];
  if (rt > 0.01) {
    g.fillStyle = css(o.top ?? lit(col, 0.18));
    g.beginPath();
    g.ellipse(cx, k.py(x, y, zt), rt * Q * RES, rt * Q * RES * 0.5, 0, 0, 7);
    g.fill();
  }
  if (o.shine) {
    outline(g);
    g.clip();
    const zz = zb + (zt - zb) * 0.62;
    const rr = radiusAt(prof, zz) * Q * RES;
    const X = cx - rr * 0.42;
    const Y = k.py(x, y, zz) - rr * 0.1;
    const q = g.createRadialGradient(X, Y, 0, X, Y, Math.max(3, rr * 0.55));
    q.addColorStop(0, `rgba(255,255,255,${0.85 * o.shine})`);
    q.addColorStop(0.35, `rgba(255,255,255,${0.35 * o.shine})`);
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    g.fillRect(X - rr, Y - rr, rr * 2, rr * 2);
  }
  g.restore();
  if (o.glow) {
    const q = k.glow;
    q.save();
    outline(q);
    q.clip();
    const Y = k.py(x, y, zb + (zt - zb) * 0.3);
    const rr = Math.max(...prof.map((p) => p[0])) * Q * RES * 1.3;
    const gr = q.createRadialGradient(cx, Y, 0, cx, Y, Math.max(rr, (zt - zb) * 0.8 * RES * ISO_LIFT));
    const ga = o.glowA ?? 0.8;
    gr.addColorStop(0, css(lighter(o.glow, 0.35), ga));
    gr.addColorStop(0.55, css(o.glow, ga * 0.7));
    gr.addColorStop(1, css(o.glow, ga * 0.25));
    q.fillStyle = gr;
    q.fillRect(0, 0, q.canvas.width, q.canvas.height);
    q.restore();
    k.hasGlow = true;
  }
  for (let i = 1; i < prof.length; i++) {
    const q0 = prof[i - 1][0] / 2;
    const q1 = prof[i][0] / 2;
    k.record([[x - q1, y + q1, prof[i][1]], [x + q1, y - q1, prof[i][1]], [x + q0, y - q0, prof[i - 1][1]]]);
  }
}

/** Dome profile: r at the foot, height h; bulge > 0 gives an onion, tip draws it up to a point. */
export function domeProfile(r: number, z: number, h: number, bulge = 0, tip = 0, n = 16): [number, number][] {
  const p: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let rr = r * Math.cos((t * Math.PI) / 2) ** (tip ? 0.8 : 1);
    let zz = Math.sin((t * Math.PI) / 2);
    if (bulge) rr *= 1 + bulge * Math.sin(Math.min(1, t * 1.7) * Math.PI);
    if (tip) {
      zz = t;
      rr = r * (1 - t) ** 0.62 * (1 + bulge * Math.sin(Math.min(1, t * 2) * Math.PI)) * (1 - tip * Math.sin(t * Math.PI) * 0.5);
    }
    p.push([Math.max(0, rr), z + zz * h]);
  }
  p[n][0] = 0;
  return p;
}

/** Lines running up a dome (ribs). */
export function ribs(k: Kit, x: number, y: number, prof: readonly (readonly [number, number])[], n: number, col: string, w: number, rot = 0): void {
  k.screen();
  const { g } = k;
  g.strokeStyle = col;
  g.lineWidth = w * RES;
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    // visible half: the side toward the viewer (south-east)
    if (Math.cos(a - Math.PI / 4) < -0.15) continue;
    g.beginPath();
    for (const [r, z] of prof) g.lineTo(k.px(x + r * Math.cos(a), y + r * Math.sin(a)), k.py(x + r * Math.cos(a), y + r * Math.sin(a), z));
    g.stroke();
  }
}

/** Front half of a ring around an axis (bands, mouldings); full = the whole ellipse. */
export function ring(k: Kit, x: number, y: number, r: number, z: number, col: string, w: number, full = false): void {
  k.screen();
  const { g } = k;
  g.strokeStyle = col;
  g.lineWidth = w * RES;
  g.beginPath();
  g.ellipse(k.px(x, y), k.py(x, y, z), r * Q * RES, r * Q * RES * 0.5, 0, 0, full ? Math.PI * 2 : Math.PI);
  g.stroke();
}

/** Small strokes over a round body: bark, plaster, scales. a = angle on the ground, visible side only. */
export function dabs(k: Kit, x: number, y: number, prof: readonly (readonly [number, number])[], n: number, draw: (g: G, X: number, Y: number, light: number, squeeze: number, z: number) => void): void {
  k.screen();
  const z0 = prof[0][1];
  const z1 = prof[prof.length - 1][1];
  for (let i = 0; i < n; i++) {
    const t = -1 + 2 * k.r();
    const s = Math.sin((t * Math.PI) / 2);
    const z = z0 + k.r() * (z1 - z0);
    const r = radiusAt(prof, z) * Q * RES;
    const f = Math.sqrt(1 - s * s);
    draw(k.g, k.px(x, y) + s * r, k.py(x, y, z) + f * r * 0.5, -0.5 * s + 0.25 * f - 0.2, Math.max(0.2, f), z);
  }
}

export function column(k: Kit, x: number, y: number, r: number, z0: number, z1: number, col: RGB, trim: RGB, flutes = true): void {
  const h = z1 - z0;
  lathe(k, x, y, [[r * 1.45, z0], [r * 1.45, z0 + 0.06], [r * 1.1, z0 + 0.12], [r, z0 + 0.18], [r * 1.02, z0 + h * 0.35], [r * 0.84, z1 - 0.16], [r * 1.05, z1 - 0.12], [r * 1.35, z1 - 0.05], [r * 1.35, z1]], col);
  if (flutes) ribs(k, x, y, [[r, z0 + 0.2], [r * 1.02, z0 + h * 0.35], [r * 0.84, z1 - 0.18]], 12, css(darker(col, 0.55), 0.4), 0.012, 0.2);
  ring(k, x, y, r * 1.12, z0 + 0.13, css(trim), 0.03);
  ring(k, x, y, r * 1.0, z1 - 0.14, css(trim), 0.035);
}

/** Regular prism or frustum with n sides (r1 = 0: a spire). paint works in the plane of every visible side. */
export function prism(k: Kit, x: number, y: number, r: number, n: number, z0: number, z1: number, r1: number, col: RGB, o: { rot?: number; paint?: (w: number, h: number, i: number) => void; top?: RGB; alpha?: number; glow?: RGB; glowA?: number } = {}): void {
  const rot = o.rot ?? Math.PI / n;
  const P = (i: number, q: number, z: number): V3 => [x + q * Math.cos(rot + (i * 2 * Math.PI) / n), y + q * Math.sin(rot + (i * 2 * Math.PI) / n), z];
  const sides: [number, V3[]][] = [];
  for (let i = 0; i < n; i++) {
    const b0 = P(i + 1, r, z0);
    const b1 = P(i, r, z0);
    const t1 = P(i, r1, z1);
    const t0 = P(i + 1, r1, z1);
    const X = [b0, b1, t1, t0].map((p) => [k.px(p[0], p[1]), k.py(p[0], p[1], p[2])]);
    let area = 0;
    for (let j = 0; j < 4; j++) area += X[j][0] * X[(j + 1) % 4][1] - X[(j + 1) % 4][0] * X[j][1];
    if (area >= -1) continue;
    sides.push([Math.cos(rot + ((i + 0.5) * 2 * Math.PI) / n - Math.PI / 4), r1 > 0.005 ? [b0, b1, t1, t0] : [b0, b1, t1]]);
  }
  sides.sort((a, b) => a[0] - b[0]);
  k.g.save();
  k.g.globalAlpha = o.alpha ?? 1;
  sides.forEach(([, pts], i) => {
    k.face(pts, (w, h) => {
      k.g.fillStyle = css(col);
      k.g.fillRect(-0.2, -0.2, w + 0.4, h + 0.4);
      o.paint?.(w, h, i);
    });
    if (o.glow) glowPoly(k, pts, o.glow, (o.glowA ?? 0.6) * (0.75 + 0.5 * k.r()));
  });
  if (r1 > 0.005) {
    const top: V3[] = [];
    for (let i = 0; i < n; i++) top.push(P(i, r1, z1));
    k.poly(top, css(o.top ?? lit(col, 0.16)));
  }
  k.g.restore();
}

/** Tall roof on a tower: rows of slates, bright hips, a finial. */
export function spire(k: Kit, x: number, y: number, r: number, n: number, z0: number, z1: number, col: RGB, trim: RGB, o: { rot?: number; rows?: number; finial?: boolean } = {}): void {
  prism(k, x, y, r, n, z0, z1, 0, col, {
    rot: o.rot,
    paint: (w, h) => {
      const { g } = k;
      const rh = 0.17;
      for (let v = 0, row = 0; v < h; v += rh, row++) {
        const sw = 0.17;
        for (let u = row % 2 ? -sw / 2 : 0; u < w; u += sw) {
          const c = vary(k, col, 0.2);
          g.fillStyle = css(c);
          g.fillRect(u + 0.006, v + 0.012, sw - 0.012, rh);
          g.fillStyle = css(lit(c, 0.35), 0.5);
          g.fillRect(u + 0.006, v + 0.012, sw - 0.012, 0.02);
          g.fillStyle = css(darker(c, 0.7), 0.45);
          g.fillRect(u, v + rh - 0.03, sw, 0.03);
        }
      }
      if (k.snow) {
        g.fillStyle = 'rgba(238,244,255,0.92)';
        g.beginPath();
        g.moveTo(w * 0.1, h);
        for (let i = 0; i <= 6; i++) g.lineTo((w * i) / 6, h * (0.34 + 0.16 * Math.sin(i * 2.3) + k.r() * 0.16));
        g.lineTo(w, h);
        g.fill();
      }
      g.fillStyle = css(darker(trim, 0.2));
      g.fillRect(-0.1, 0, w + 0.2, 0.05);
    },
  });
  const rot = o.rot ?? Math.PI / n;
  for (let i = 0; i < n; i++) {
    const a = rot + (i * 2 * Math.PI) / n;
    if (Math.cos(a - Math.PI / 4) < 0) continue;
    k.line([x + r * Math.cos(a), y + r * Math.sin(a), z0], [x, y, z1], css(lit(col, 0.28), 0.8), 0.022);
  }
  if (o.finial !== false) finial(k, x, y, z1 - 0.04, trim);
}

export function finial(k: Kit, x: number, y: number, z: number, col: RGB, s = 1): void {
  lathe(k, x, y, [[0.03 * s, z], [0.03 * s, z + 0.08 * s], [0.075 * s, z + 0.14 * s], [0.03 * s, z + 0.21 * s], [0.015 * s, z + 0.5 * s], [0, z + 0.52 * s]], col, { shine: 0.5 });
}

// ---------------------------------------------------------------- height fields

/** Ground shape given by height z = f(x, y) (null = nothing), painted as small lit patches from back to front. */
export function field(k: Kit, x0: number, y0: number, x1: number, y1: number, step: number, f: (x: number, y: number) => number | null, col: (x: number, y: number, z: number, up: number) => RGB, noise = 0.1): void {
  const nx = Math.round((x1 - x0) / step);
  const ny = Math.round((y1 - y0) / step);
  const Z: (number | null)[][] = [];
  for (let j = 0; j <= ny; j++) Z.push(Array.from({ length: nx + 1 }, (_, i) => f(x0 + i * step, y0 + j * step)));
  k.screen();
  const { g, glow } = k;
  glow.globalCompositeOperation = 'destination-out';
  for (let s = 0; s < nx + ny - 1; s++) {
    for (let i = Math.max(0, s - ny + 1); i <= Math.min(nx - 1, s); i++) {
      const j = s - i;
      const a = Z[j][i];
      const b = Z[j][i + 1];
      const c = Z[j + 1][i + 1];
      const d = Z[j + 1][i];
      const known = [a, b, c, d].filter((v): v is number => v != null);
      if (known.length < 3) continue;
      const lo = Math.min(...known);
      const [za, zb, zc, zd] = [a ?? lo, b ?? lo, c ?? lo, d ?? lo];
      const dx = (zb + zc - za - zd) / 2 / step;
      const dy = (zd + zc - za - zb) / 2 / step;
      const l = Math.hypot(dx, dy, 1);
      const up = 1 / l;
      // same light as the walls: from the upper left (south-west and above)
      const light = (0.62 * dx - 0.3 * dy) / l + 0.55 * up - 0.42;
      const x = x0 + i * step;
      const y = y0 + j * step;
      const fill = css(lit(col(x, y, (za + zc) / 2, up), light * 0.9 + (k.r() - 0.5) * noise * 2));
      const X = [k.px(x, y), k.px(x + step, y), k.px(x + step, y + step), k.px(x, y + step)];
      const Y = [k.py(x, y, za), k.py(x + step, y, zb), k.py(x + step, y + step, zc), k.py(x, y + step, zd)];
      for (const q of [g, glow]) {
        q.beginPath();
        for (let p = 0; p < 4; p++) q.lineTo(X[p], Y[p]);
        q.closePath();
        if (q === g) {
          g.fillStyle = g.strokeStyle = fill;
          g.lineWidth = 0.9;
          g.stroke();
        }
        q.fill();
      }
      if ((i + j) % 2 === 0) k.record([[x, y, za], [x + step, y, zb]]);
    }
  }
  glow.globalCompositeOperation = 'source-over';
}

/** Superellipse dome over a box: p = 2 round, 4 boxy. Returns the height function for field(). */
export const domeField = (x0: number, y0: number, x1: number, y1: number, h: number, p = 2.4, q = 2) => (x: number, y: number): number | null => {
  const u = Math.abs((x * 2 - x0 - x1) / (x1 - x0)) ** p + Math.abs((y * 2 - y0 - y1) / (y1 - y0)) ** p;
  return u > 1.02 ? null : h * Math.max(0, 1 - u) ** (1 / q);
};

// ---------------------------------------------------------------- foliage

/** A crown of leaves: heaps of small dabs lit from the upper left. R = radius in tiles across the screen, H = its height share. */
export function leaves(k: Kit, x: number, y: number, z: number, R: number, H: number, col: RGB, o: { flowers?: RGB; density?: number; glow?: RGB; lumps?: number } = {}): void {
  k.screen();
  const { g } = k;
  const cx = k.px(x, y);
  const cy = k.py(x, y, z);
  const rx = R * Q * RES;
  const ry = H * ISO_LIFT * RES * 0.5;
  const lumps: [number, number, number][] = [];
  const n = o.lumps ?? Math.max(6, Math.round(7 + R * 4));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + k.r() * 0.5;
    const d = i % 3 === 0 ? 0.25 + k.r() * 0.2 : 0.62 + k.r() * 0.12;
    lumps.push([Math.cos(a) * d, Math.sin(a) * d, 0.42 + k.r() * 0.16]);
  }
  lumps.push([0, 0, 0.55], [-0.15, -0.35, 0.5]);
  lumps.sort((p, q) => q[1] - p[1] || p[0] - q[0]);
  const body = (q: G): void => {
    q.beginPath();
    for (const [u, v, r] of lumps) {
      q.moveTo(cx + u * rx + r * rx, cy + v * ry);
      q.ellipse(cx + u * rx, cy + v * ry, r * rx * 0.94, r * ry * 0.94, 0, 0, 7);
    }
  };
  wipe(k, body);
  body(g);
  g.fillStyle = css(lit(col, -0.5));
  g.fill();
  const size = 4.2;
  for (const [u, v, r] of [...lumps].sort((p, q) => p[1] - q[1])) {
    const LX = cx + u * rx;
    const LY = cy + v * ry;
    const m = Math.round(((r * rx * r * ry) / (size * size)) * 1.5 * (o.density ?? 1));
    for (let i = 0; i < m; i++) {
      // from the dark rim below to the bright crown
      const t = i / m;
      const a = k.r() * Math.PI * 2;
      const d = Math.sqrt(k.r()) * (1.04 - 0.35 * t);
      const px = Math.cos(a) * d - 0.12 * t;
      const py = Math.sin(a) * d - 0.2 * t;
      const l = -0.42 * px - 0.5 * py - 0.18 + 0.26 * t + (k.r() - 0.5) * 0.22 - v * 0.14 - u * 0.12;
      g.fillStyle = css(lit(col, l * 0.85));
      g.beginPath();
      g.ellipse(LX + px * r * rx, LY + py * r * ry, size * (0.6 + k.r() * 0.7), size * (0.35 + k.r() * 0.35), k.r() * 3, 0, 7);
      g.fill();
    }
  }
  if (o.flowers || o.glow) {
    for (let i = 0; i < rx * ry * 0.0035; i++) {
      const a = k.r() * 7;
      const d = Math.sqrt(k.r());
      const X = cx + Math.cos(a) * d * rx;
      const Y = cy + Math.sin(a) * d * ry;
      const c = o.flowers ?? o.glow!;
      g.fillStyle = css(lit(c, 0.2));
      for (let j = 0; j < 4; j++) {
        g.beginPath();
        g.arc(X + Math.cos(j * 1.57) * 2, Y + Math.sin(j * 1.57) * 1.6, 1.9, 0, 7);
        g.fill();
      }
      if (o.glow) spark(k, X, Y, 9, o.glow, 0.9);
    }
  }
  const s = R * 0.5;
  for (const f of [0.35, 0.75, 1]) k.record([[x - s * f, y + s * f, z + (H / 2) * Math.sqrt(1 - f * f * 0.9)], [x + s * f, y - s * f, z + (H / 2) * Math.sqrt(1 - f * f * 0.9)]]);
}

/** A thick bent branch or root: tapered stroke through 3D points. */
export function limb(k: Kit, pts: readonly V3[], w0: number, w1: number, col: RGB): void {
  k.screen();
  const { g } = k;
  const P: [number, number, number][] = [];
  const n = 10;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = i ? 1 : 0; j <= n; j++) {
      const t = j / n;
      const c = [0, 1, 2].map((d) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t));
      P.push([k.px(c[0], c[1]), k.py(c[0], c[1], c[2]), 0]);
    }
  }
  const shape = (off: number, f: number) => (q: G): void => {
    const L: [number, number][] = [];
    const Rr: [number, number][] = [];
    P.forEach(([X, Y], i) => {
      const a = P[Math.max(0, i - 1)];
      const b = P[Math.min(P.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const w = (w0 + ((w1 - w0) * i) / (P.length - 1)) * RES * 0.5;
      const nx = -(b[1] - a[1]) / l;
      const ny = (b[0] - a[0]) / l;
      const s = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1;
      L.push([X + nx * s * w * (off + f), Y + ny * s * w * (off + f)]);
      Rr.push([X + nx * s * w * (off - f), Y + ny * s * w * (off - f)]);
    });
    q.beginPath();
    for (const p of L) q.lineTo(p[0], p[1]);
    for (const p of Rr.reverse()) q.lineTo(p[0], p[1]);
    q.closePath();
  };
  wipe(k, shape(0, 1));
  for (const [off, f, l] of [[0, 1, -0.42], [0.1, 0.86, -0.18], [0.3, 0.6, 0.02], [0.52, 0.3, 0.2]] as const) {
    shape(off, f)(g);
    g.fillStyle = css(lit(col, l));
    g.fill();
  }
  for (const p of pts) k.record([[p[0] - 0.01, p[1], p[2] + w0 * 0.4], [p[0] + 0.01, p[1], p[2] + w0 * 0.4]]);
}

/** Bark: long dark furrows and lit ridges on a round trunk. */
export function bark(k: Kit, x: number, y: number, prof: readonly (readonly [number, number])[], col: RGB, dens = 1): void {
  const h = prof[prof.length - 1][1] - prof[0][1];
  const r = Math.max(...prof.map((p) => p[0]));
  dabs(k, x, y, prof, Math.round(h * r * 90 * dens), (g, X, Y, l, sq) => {
    const dark = k.r() > 0.42;
    g.strokeStyle = css(lit(col, l + (dark ? -0.34 : 0.2)), 0.6);
    g.lineWidth = (1 + k.r() * 2.4) * sq;
    const q = 8 + k.r() * 22;
    g.beginPath();
    g.moveTo(X, Y);
    g.quadraticCurveTo(X + (k.r() - 0.5) * 7, Y - q / 2, X + (k.r() - 0.5) * 5, Y - q);
    g.stroke();
  });
}

/** Living trunk with root flare. */
export function trunk(k: Kit, x: number, y: number, r: number, z1: number, r1: number, col: RGB, roots = 7): void {
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + 0.3;
    const far = Math.cos(a - Math.PI / 4);
    if (far > 0) continue;
    root(k, x, y, r, a, col);
  }
  const prof: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    prof.push([r1 + (r - r1) * (1 - t) ** 1.6 + r * 0.3 * Math.exp(-t * z1 * 3.2), t * z1]);
  }
  lathe(k, x, y, prof, col);
  bark(k, x, y, prof, col);
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + 0.3;
    if (Math.cos(a - Math.PI / 4) > 0) root(k, x, y, r, a, col);
  }
}

function root(k: Kit, x: number, y: number, r: number, a: number, col: RGB): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const q = r * (1.6 + k.r() * 0.35);
  limb(k, [[x + c * r * 0.92, y + s * r * 0.92, r * 0.62], [x + c * r * 1.2, y + s * r * 1.2, r * 0.2], [x + c * q, y + s * q, 0.03]], r * 0.5, 0.05, col);
}

// ---------------------------------------------------------------- light

/** Soft spot in the night picture (screen px). */
export function spark(k: Kit, X: number, Y: number, r: number, rgb: RGB, a: number): void {
  const q = k.glow;
  q.setTransform(1, 0, 0, 1, 0, 0);
  const gr = q.createRadialGradient(X, Y, 0, X, Y, r);
  gr.addColorStop(0, css(lighter(rgb, 0.5), a));
  gr.addColorStop(0.4, css(rgb, a * 0.55));
  gr.addColorStop(1, css(rgb, 0));
  q.fillStyle = gr;
  q.fillRect(X - r, Y - r, r * 2, r * 2);
  q.fillStyle = '#000'; // the kit wipes with whatever is set: it must be opaque
  k.hasGlow = true;
}

export function halo(k: Kit, x: number, y: number, z: number, r: number, rgb: RGB, a = 0.7): void {
  spark(k, k.px(x, y), k.py(x, y, z), r * RES, rgb, a);
}

/** Lit surface: day tint and night glow. */
export function glowPoly(k: Kit, pts: readonly V3[], rgb: RGB, a: number): void {
  const q = k.glow;
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.beginPath();
  for (const p of pts) q.lineTo(k.px(p[0], p[1]), k.py(p[0], p[1], p[2]));
  q.closePath();
  q.fillStyle = css(rgb, a);
  q.fill();
  q.fillStyle = '#000';
  k.hasGlow = true;
}

/** Fire (any colour) standing at a point; s = height in tiles. */
export function flame(k: Kit, x: number, y: number, z: number, s: number, rgb: RGB = [255, 150, 50], light = 0): void {
  k.screen();
  const X = k.px(x, y);
  const Y = k.py(x, y, z);
  const h = s * ISO_LIFT * RES;
  const tongue = (g: G, dx: number, f: number, c: string): void => {
    const H = h * f;
    const W = h * 0.34 * f;
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(X + dx, Y - H);
    g.bezierCurveTo(X + dx + W * 0.4, Y - H * 0.6, X + dx + W * 1.3, Y - H * 0.35, X + dx + W * 0.7, Y + 1);
    g.lineTo(X + dx - W * 0.7, Y + 1);
    g.bezierCurveTo(X + dx - W * 1.4, Y - H * 0.4, X + dx - W * 0.2, Y - H * 0.55, X + dx, Y - H);
    g.fill();
  };
  halo(k, x, y, z + s * 0.4, s * 1.1, rgb, 0.8);
  for (const g of [k.g, k.glow]) {
    tongue(g, -h * 0.16, 0.7, css(darker(rgb, 0.15)));
    tongue(g, h * 0.15, 0.62, css(darker(rgb, 0.15)));
    tongue(g, 0, 1, css(rgb));
    tongue(g, h * 0.02, 0.66, css(lighter(rgb, 0.45)));
    tongue(g, 0, 0.36, css(lighter(rgb, 0.85)));
  }
  k.hasGlow = true;
  k.record([[x - 0.05, y, z + s], [x + 0.05, y, z + s]]);
  if (light) k.lamps.push({ x, y, r: light, rgb });
}

/** Bowl of fire on a foot. */
export function brazier(k: Kit, x: number, y: number, z: number, col: RGB, fire: RGB, s = 1, light = 2.6): void {
  lathe(k, x, y, [[0.15 * s, z], [0.13 * s, z + 0.05 * s], [0.05 * s, z + 0.1 * s], [0.05 * s, z + 0.32 * s], [0.13 * s, z + 0.38 * s], [0.21 * s, z + 0.52 * s]], col, { top: darker(fire, 0.55), shine: 0.25 });
  ring(k, x, y, 0.21 * s, z + 0.52 * s, css(lit(col, 0.35)), 0.025 * s, true);
  flame(k, x, y, z + 0.5 * s, 0.6 * s, fire, light);
}

/** Lantern hanging from (x, y, z) on a chain; form follows the people. */
export function hang(k: Kit, x: number, y: number, z: number, len: number, rgb: RGB, metal: RGB, s = 1, light = 1.8): void {
  k.line([x, y, z], [x, y, z - len], css(darker(metal, 0.2)), 0.016);
  const b = z - len;
  lathe(k, x, y, [[0.03 * s, b - 0.26 * s], [0.075 * s, b - 0.2 * s], [0.085 * s, b - 0.1 * s], [0.045 * s, b - 0.02 * s], [0, b + 0.02 * s]], lighter(rgb, 0.25), { lift: 0.15 });
  ring(k, x, y, 0.08 * s, b - 0.19 * s, css(metal), 0.02 * s);
  ring(k, x, y, 0.06 * s, b - 0.04 * s, css(metal), 0.022 * s);
  halo(k, x, y, b - 0.12 * s, 0.34 * s, rgb, 0.95);
  if (light) k.lamps.push({ x: x + 0.1, y: y + 0.1, r: light, rgb });
}

// ---------------------------------------------------------------- openings (in the current plane; u = middle, v = bottom)

export type Shape = 'rect' | 'round' | 'point' | 'circle' | 'trap' | 'onion' | 'oval' | 'shell' | 'horn';

export function shapePath(g: G, s: Shape, u: number, v: number, w: number, h: number, d = 0): void {
  const a = w / 2 + d;
  g.beginPath();
  switch (s) {
    case 'circle':
      g.ellipse(u, v + h / 2, a, h / 2 + d, 0, 0, 7);
      break;
    case 'oval':
      g.moveTo(u - a * 0.82, v - d);
      g.lineTo(u + a * 0.82, v - d);
      g.bezierCurveTo(u + a * 1.22, v + h * 0.45, u + a * 0.85, v + h + d, u, v + h + d);
      g.bezierCurveTo(u - a * 0.85, v + h + d, u - a * 1.22, v + h * 0.45, u - a * 0.82, v - d);
      break;
    case 'round': {
      const r = Math.min(w / 2, h * 0.6);
      g.moveTo(u - a, v - d);
      g.lineTo(u + a, v - d);
      g.lineTo(u + a, v + h - r);
      g.ellipse(u, v + h - r, a, r + d, 0, 0, Math.PI);
      break;
    }
    case 'point': {
      const s0 = v + h - Math.min(w * 1.05, h * 0.6);
      g.moveTo(u - a, v - d);
      g.lineTo(u + a, v - d);
      g.lineTo(u + a, s0);
      g.quadraticCurveTo(u + a * 0.94, v + h * 0.82 + d * 0.5, u, v + h + d * 1.4);
      g.quadraticCurveTo(u - a * 0.94, v + h * 0.82 + d * 0.5, u - a, s0);
      break;
    }
    case 'onion': {
      const s0 = v + h - Math.min(w, h * 0.55);
      g.moveTo(u - a, v - d);
      g.lineTo(u + a, v - d);
      g.lineTo(u + a, s0);
      g.bezierCurveTo(u + a * 1.15, s0 + (h - s0 + v) * 0.55, u + a * 0.25, v + h * 0.86 + d, u, v + h + d * 1.6);
      g.bezierCurveTo(u - a * 0.25, v + h * 0.86 + d, u - a * 1.15, s0 + (h - s0 + v) * 0.55, u - a, s0);
      break;
    }
    case 'trap':
      g.moveTo(u - a, v - d);
      g.lineTo(u + a, v - d);
      g.lineTo(u + a * 0.76, v + h + d);
      g.lineTo(u - a * 0.76, v + h + d);
      break;
    case 'horn':
      g.moveTo(u - a * 0.86, v - d);
      g.lineTo(u + a * 0.86, v - d);
      g.bezierCurveTo(u + a * 1.25, v + h * 0.4, u + a * 0.9, v + h * 0.75, u, v + h + d * 1.4);
      g.bezierCurveTo(u - a * 0.9, v + h * 0.75, u - a * 1.25, v + h * 0.4, u - a * 0.86, v - d);
      break;
    case 'shell': {
      g.moveTo(u - a * 0.8, v - d);
      g.lineTo(u + a * 0.8, v - d);
      g.lineTo(u + a, v + h * 0.5);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const t0 = (i / n) * Math.PI;
        const t1 = ((i + 1) / n) * Math.PI;
        const m = (t0 + t1) / 2;
        const R = (t: number, f: number): [number, number] => [u + Math.cos(t) * a * f, v + h * 0.5 + Math.sin(t) * (h * 0.5 + d) * f];
        g.quadraticCurveTo(...R(m, 1.2), ...R(t1, 1));
      }
      break;
    }
    default:
      g.rect(u - a, v - d, a * 2, h + d * 2);
  }
  g.closePath();
}

export interface WinO {
  shape?: Shape;
  frame?: RGB;
  /** Frame width. */
  t?: number;
  /** Night light; missing = the kit's. */
  rgb?: RGB;
  /** Coloured panes. */
  stain?: RGB[];
  bars?: 'cross' | 'lead' | 'spokes' | 'none' | 'rose';
  lit?: boolean;
  sill?: boolean;
  dim?: number;
}

/** Window with a frame, in the current plane. dim darkens it on shaded sides. */
export function pane(k: Kit, u: number, v: number, w: number, h: number, o: WinO = {}): void {
  const { g } = k;
  const s = o.shape ?? 'round';
  const fr = o.frame ?? ([90, 80, 76] as RGB);
  const t = o.t ?? 0.05;
  const rgb = o.rgb ?? k.glowRgb;
  shapePath(g, s, u + 0.015, v - 0.02, w, h, t + 0.025);
  g.fillStyle = css(darker(fr, 0.6), 0.65);
  g.fill();
  shapePath(g, s, u, v, w, h, t);
  g.fillStyle = css(fr);
  g.fill();
  g.strokeStyle = css(lit(fr, 0.4), 0.7);
  g.lineWidth = 0.014;
  g.stroke();
  const on = o.lit ?? k.r() < k.lit;
  const inner = (q: G, night: boolean): void => {
    q.save();
    shapePath(q, s, u, v, w, h);
    q.clip();
    const x = u - w / 2;
    if (night) {
      const gr = q.createLinearGradient(0, v + h, 0, v);
      gr.addColorStop(0, css(rgb));
      gr.addColorStop(0.6, css(lighter(rgb, 0.4)));
      gr.addColorStop(1, css(darker(rgb, 0.1)));
      q.fillStyle = gr;
    } else {
      const gr = q.createLinearGradient(x, v + h, x + w, v);
      gr.addColorStop(0, css(mixRgb([150, 178, 196], rgb, 0.3)));
      gr.addColorStop(0.45, css(mixRgb([66, 86, 108], rgb, 0.25)));
      gr.addColorStop(0.52, css(mixRgb([112, 142, 164], rgb, 0.3)));
      gr.addColorStop(1, css(mixRgb([36, 44, 66], rgb, 0.22)));
      q.fillStyle = gr;
    }
    q.fillRect(x - 0.1, v - 0.1, w + 0.2, h + 0.2);
    if (o.stain) {
      const n = 3;
      const m = Math.max(2, Math.round((h / w) * n));
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const c = o.stain[(i * 7 + j * 5 + ((i * j) % 3)) % o.stain.length];
        q.fillStyle = css(night ? lighter(c, 0.25) : c, night ? 0.8 : 0.75);
        q.fillRect(x + (w * i) / n, v + (h * j) / m, w / n, h / m);
      }
    }
    const b = night ? css(darker(rgb, 0.8)) : css(darker(fr, 0.1));
    q.strokeStyle = b;
    q.lineWidth = Math.min(0.03, w * 0.07);
    q.beginPath();
    const kind = o.bars ?? 'cross';
    if (kind === 'cross') {
      q.moveTo(u, v);
      q.lineTo(u, v + h);
      for (let j = 1; j < Math.max(2, Math.round(h / 0.32)); j++) {
        const y = v + (h * j) / Math.max(2, Math.round(h / 0.32));
        q.moveTo(x, y);
        q.lineTo(x + w, y);
      }
    } else if (kind === 'lead') {
      q.lineWidth = 0.013;
      for (let j = -6; j < 12; j++) {
        q.moveTo(x, v + j * 0.13);
        q.lineTo(x + w, v + j * 0.13 + w);
        q.moveTo(x + w, v + j * 0.13);
        q.lineTo(x, v + j * 0.13 + w);
      }
      q.moveTo(u, v);
      q.lineTo(u, v + h);
    } else if (kind === 'spokes' || kind === 'rose') {
      const cy = v + h / 2;
      const nn = kind === 'rose' ? 12 : 6;
      for (let i = 0; i < nn; i++) {
        const a = (i / nn) * Math.PI * 2;
        q.moveTo(u, cy);
        q.lineTo(u + Math.cos(a) * w, cy + Math.sin(a) * h);
      }
      q.stroke();
      q.beginPath();
      q.ellipse(u, cy, w * 0.17, h * 0.17, 0, 0, 7);
      if (kind === 'rose') {
        q.moveTo(u + w * 0.34, cy);
        q.ellipse(u, cy, w * 0.34, h * 0.34, 0, 0, 7);
      }
    }
    q.stroke();
    q.restore();
  };
  inner(g, false);
  g.save();
  shapePath(g, s, u, v, w, h);
  g.clip();
  g.fillStyle = 'rgba(12,14,34,0.4)';
  g.fillRect(u - w / 2, v + h * 0.9, w, h * 0.1);
  g.fillRect(u - w / 2, v, 0.03, h);
  g.restore();
  if (on) {
    inner(k.glow, true);
    k.glow.fillStyle = '#000';
    k.hasGlow = true;
  }
  if (o.sill) {
    g.fillStyle = css(darker(fr, 0.55), 0.6);
    g.fillRect(u - w / 2 - t - 0.03, v - t - 0.085, w + t * 2 + 0.06, 0.05);
    g.fillStyle = css(lit(fr, 0.2));
    g.fillRect(u - w / 2 - t - 0.04, v - t - 0.05, w + t * 2 + 0.08, 0.06);
  }
  if (o.dim) {
    shapePath(g, s, u, v, w, h, t + 0.02);
    g.fillStyle = css(NIGHT, o.dim);
    g.fill();
  }
}

export interface DoorO {
  shape?: Shape;
  col: RGB;
  frame: RGB;
  t?: number;
  kind?: 'plank' | 'double' | 'metal' | 'stone' | 'veil' | 'curtain' | 'bars' | 'round';
  /** Light of a veil, the small door window and the keyhole. */
  rgb?: RGB;
  dim?: number;
}

/** Door in the current plane, standing on v. */
export function gateway(k: Kit, u: number, v: number, w: number, h: number, o: DoorO): void {
  const { g } = k;
  const s = o.shape ?? 'round';
  const t = o.t ?? 0.11;
  const rgb = o.rgb ?? k.glowRgb;
  const kind = o.kind ?? 'plank';
  // no light of what lies behind the door
  k.glow.globalCompositeOperation = 'destination-out';
  k.glow.fillStyle = '#000';
  shapePath(k.glow, s, u, v, w, h, t);
  k.glow.fill();
  k.glow.globalCompositeOperation = 'source-over';
  shapePath(g, s, u + 0.02, v, w, h, t + 0.035);
  g.fillStyle = css(darker(o.frame, 0.62), 0.75);
  g.fill();
  shapePath(g, s, u, v, w, h, t);
  g.fillStyle = css(o.frame);
  g.fill();
  g.strokeStyle = css(lit(o.frame, 0.4), 0.8);
  g.lineWidth = 0.022;
  g.stroke();
  shapePath(g, s, u, v, w, h, t * 0.42);
  g.strokeStyle = css(darker(o.frame, 0.5), 0.6);
  g.lineWidth = 0.016;
  g.stroke();
  const x = u - w / 2;
  g.save();
  shapePath(g, s, u, v, w, h);
  g.fillStyle = '#0e0c14';
  g.fill();
  g.clip();
  if (kind === 'veil') {
    for (const [q, night] of [[g, false], [k.glow, true]] as const) {
      q.save();
      shapePath(q, s, u, v, w, h);
      q.clip();
      const gr = q.createRadialGradient(u, v + h * 0.45, 0, u, v + h * 0.45, h * 0.62);
      gr.addColorStop(0, css(lighter(rgb, 0.65), night ? 1 : 0.95));
      gr.addColorStop(0.5, css(rgb, night ? 0.9 : 0.8));
      gr.addColorStop(1, css(darker(rgb, 0.55), 0.85));
      q.fillStyle = gr;
      q.fillRect(x - 0.1, v - 0.1, w + 0.2, h + 0.2);
      q.strokeStyle = css(lighter(rgb, 0.7), 0.5);
      q.lineWidth = 0.018;
      for (let i = 0; i < 4; i++) {
        q.beginPath();
        for (let j = 0; j <= 10; j++) q.lineTo(x + (w * (i + 0.6)) / 4 + Math.sin(j * 0.9 + i * 2) * 0.035, v + (h * j) / 10);
        q.stroke();
      }
      q.restore();
    }
    k.hasGlow = true;
  } else if (kind === 'curtain') {
    const gr = k.glow;
    gr.save();
    shapePath(gr, s, u, v, w, h);
    gr.clip();
    gr.fillStyle = css(rgb);
    gr.fillRect(u - 0.09, v, 0.18, h);
    gr.restore();
    k.hasGlow = true;
    g.fillStyle = css(darker(rgb, 0.35));
    g.fillRect(x, v, w, h);
    const n = Math.max(6, Math.round(w / 0.11));
    for (let i = 0; i < n; i++) {
      const c = i % 2 ? o.col : darker(o.col, 0.3);
      const a = x + (w * i) / n;
      const lean = (a - u) * 0.25;
      if (Math.abs(a + w / n / 2 - u) < 0.07) continue;
      g.fillStyle = css(c);
      g.beginPath();
      g.moveTo(a, v + h);
      g.lineTo(a + w / n, v + h);
      g.lineTo(a + w / n + lean, v);
      g.lineTo(a + lean, v);
      g.fill();
    }
  } else if (kind === 'stone' || kind === 'metal') {
    g.fillStyle = css(o.col);
    g.fillRect(x, v, w, h);
    g.fillStyle = css(darker(o.col, 0.6));
    g.fillRect(u - 0.014, v, 0.028, h);
    for (const sx of [x + 0.07, u + 0.06]) for (const y of [0.1, 0.55]) {
      const pw = w / 2 - 0.13;
      g.strokeStyle = css(darker(o.col, 0.5));
      g.lineWidth = 0.03;
      g.strokeRect(sx, v + h * y, pw, h * 0.34);
      g.strokeStyle = css(lit(o.col, 0.4), 0.8);
      g.lineWidth = 0.014;
      g.strokeRect(sx + 0.02, v + h * y + 0.015, pw - 0.03, h * 0.34 - 0.03);
    }
    for (const d of [-0.1, 0.1]) {
      g.strokeStyle = css(GOLD);
      g.lineWidth = 0.025;
      g.beginPath();
      g.ellipse(u + d, v + h * 0.45, 0.05, 0.06, 0, 0, 7);
      g.stroke();
    }
  } else if (kind === 'bars') {
    const gr = g.createLinearGradient(0, v, 0, v + h);
    gr.addColorStop(0, css(darker(rgb, 0.45)));
    gr.addColorStop(1, '#0e0c14');
    g.fillStyle = gr;
    g.fillRect(x, v, w, h);
    g.fillStyle = css(o.col);
    for (let a = x + 0.05; a < x + w; a += 0.13) g.fillRect(a, v, 0.035, h);
    for (const y of [0.25, 0.7]) g.fillRect(x, v + h * y, w, 0.035);
  } else {
    const n = Math.max(3, Math.round(w / 0.16));
    for (let i = 0; i < n; i++) {
      g.fillStyle = css(vary(k, o.col, 0.14));
      g.fillRect(x + (w * i) / n + 0.006, v, w / n - 0.012, h);
      g.fillStyle = css(darker(o.col, 0.5), 0.5);
      g.fillRect(x + (w * (i + k.r())) / n, v + k.r() * h * 0.5, 0.01, h * 0.4);
    }
    if (kind === 'round') {
      g.strokeStyle = css(IRON);
      g.lineWidth = 0.05;
      g.beginPath();
      g.ellipse(u, v + h / 2, w * 0.32, h * 0.32, 0, 0, 7);
      g.stroke();
      for (const q of [g, k.glow]) {
        q.fillStyle = q === g ? css(mixRgb([110, 140, 150], rgb, 0.35)) : css(lighter(rgb, 0.3));
        q.beginPath();
        q.ellipse(u, v + h * 0.62, 0.1, 0.1, 0, 0, 7);
        q.fill();
      }
      k.hasGlow = true;
    } else {
      for (const y of [0.2, 0.66]) {
        g.fillStyle = css(IRON);
        g.fillRect(x, v + h * y, w, 0.05);
        g.fillStyle = css(lit(IRON, 0.35), 0.7);
        g.fillRect(x, v + h * y + 0.04, w, 0.012);
      }
    }
    if (kind === 'double') {
      g.fillStyle = css(darker(o.col, 0.7));
      g.fillRect(u - 0.016, v, 0.032, h);
    }
    g.fillStyle = css(lit(GOLD, 0.2));
    g.beginPath();
    g.ellipse(kind === 'double' ? u + 0.08 : u + w * 0.33, v + h * 0.44, 0.042, 0.042, 0, 0, 7);
    g.fill();
  }
  if (kind !== 'veil') {
    const gr = g.createLinearGradient(0, v + h, 0, v + h - 0.35);
    gr.addColorStop(0, 'rgba(10,10,28,0.6)');
    gr.addColorStop(1, 'rgba(10,10,28,0)');
    g.fillStyle = gr;
    g.fillRect(x - 0.1, v + h - 0.35, w + 0.2, 0.4);
  }
  g.restore();
  if (o.dim) {
    shapePath(g, s, u, v, w, h, t);
    g.fillStyle = css(NIGHT, o.dim);
    g.fill();
  }
}

/** Glowing (or carved) signs: letters without meaning, one set per people. */
export function glyph(g: G, u: number, v: number, s: number, seed: number, set: 'rune' | 'curl' | 'snake' = 'rune'): void {
  g.beginPath();
  if (set === 'rune') {
    const P: number[][] = [
      [0, -1, 0, 1, 0, 1, 0.7, 0.4, 0, 0.1, 0.7, -0.5], [-0.5, -1, -0.5, 1, 0.5, 1, 0.5, -1, -0.5, 0.2, 0.5, -0.2], [0, -1, 0, 1, -0.6, 0.4, 0, 1, 0.6, 0.4, 0, 1],
      [-0.5, 1, 0.5, 0.3, 0.5, 0.3, -0.5, -0.3, -0.5, -0.3, 0.5, -1], [-0.5, -1, 0, 1, 0, 1, 0.5, -1, -0.25, -0.1, 0.25, -0.1], [0, 1, -0.55, 0, -0.55, 0, 0, -1, 0, -1, 0.55, 0, 0.55, 0, 0, 1], [-0.4, -1, -0.4, 1, -0.4, 0.8, 0.5, 0.2, 0.5, 0.2, -0.4, -0.3],
    ];
    const p = P[seed % P.length];
    for (let i = 0; i + 3 < p.length; i += 4) {
      g.moveTo(u + p[i] * s * 0.6, v + p[i + 1] * s);
      g.lineTo(u + p[i + 2] * s * 0.6, v + p[i + 3] * s);
    }
  } else if (set === 'curl') {
    const n = 14;
    const f = 1 + (seed % 3) * 0.35;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2 * f + seed;
      const r = s * (0.2 + (0.8 * i) / n);
      g.lineTo(u + Math.cos(a) * r, v + Math.sin(a) * r);
    }
  } else {
    for (let i = 0; i <= 10; i++) g.lineTo(u + Math.sin(i * 0.9 + seed) * s * 0.45, v - s + (s * 2 * i) / 10);
  }
  g.stroke();
}

/** A row of glyphs, glowing at night when rgb is given. */
export function glyphs(k: Kit, u0: number, u1: number, v: number, s: number, col: RGB, glow: RGB | null, set: 'rune' | 'curl' | 'snake' = 'rune', gap = 2.2): void {
  const n = Math.max(1, Math.floor((u1 - u0) / (s * gap)));
  for (let i = 0; i < n; i++) {
    const u = u0 + ((u1 - u0) * (i + 0.5)) / n;
    const sd = Math.floor(k.r() * 97);
    const { g } = k;
    g.lineCap = 'round';
    g.strokeStyle = css(darker(col, 0.7), 0.7);
    g.lineWidth = s * 0.34;
    glyph(g, u + s * 0.08, v - s * 0.08, s, sd, set);
    g.strokeStyle = css(col);
    g.lineWidth = s * 0.26;
    glyph(g, u, v, s, sd, set);
    g.lineCap = 'butt';
    if (glow) {
      const q = k.glow;
      q.lineCap = 'round';
      q.strokeStyle = css(glow, 0.35);
      q.lineWidth = s * 0.7;
      glyph(q, u, v, s, sd, set);
      q.strokeStyle = css(lighter(glow, 0.4));
      q.lineWidth = s * 0.24;
      glyph(q, u, v, s, sd, set);
      q.lineCap = 'butt';
      k.hasGlow = true;
    }
  }
}

// ---------------------------------------------------------------- the front of a building

export interface Front {
  side: 'S' | 'E';
  /** Coordinate of the front wall (y for S, x for E). */
  at: number;
  /** Middle of the door along the front (x for S, y for E). */
  c: number;
}

export function frontOf(b: SiteBuilding, back = 0.45): Front {
  return b.side === 'S' ? { side: 'S', at: b.h - back, c: b.door.x + 0.5 - b.x } : { side: 'E', at: b.w - back, c: b.door.y + 0.5 - b.y };
}
/** Plane of the front moved outward by d; u = 0 at the door, growing to the right on screen. */
export function onFront(k: Kit, f: Front, d = 0, z = 0): number {
  if (f.side === 'S') {
    k.south(f.c, f.at + d, z);
    return 0;
  }
  k.east(f.at + d, f.c, z);
  return 0.24;
}
/** World position of (u, d) before the front. */
export const fp = (f: Front, u: number, d: number): [number, number] => (f.side === 'S' ? [f.c + u, f.at + d] : [f.at + d, f.c - u]);
/** Box given along the front (u0..u1, right on screen) and outward (d0..d1). */
export function fbox(k: Kit, f: Front, u0: number, u1: number, d0: number, d1: number, z0: number, z1: number, col: RGB, tex?: (w: number, h: number) => void): void {
  if (f.side === 'S') k.box(f.c + u0, f.at + d0, f.c + u1, f.at + d1, z0, z1, col, tex);
  else k.box(f.at + d0, f.c - u1, f.at + d1, f.c - u0, z0, z1, col, tex);
}

/** Steps to the door. */
export function steps(k: Kit, f: Front, w: number, n: number, z: number, col: RGB, d0 = 0, run = 0.13): void {
  for (let i = 0; i < n; i++) {
    const q = n - i;
    fbox(k, f, -w / 2 - q * 0.03, w / 2 + q * 0.03, d0, d0 + q * run, (z * i) / n, (z * (i + 1)) / n, col);
  }
}

const PURPOSE_ICON: Partial<Record<SiteBuilding['purpose'], Icon>> = {
  market: 'coin', shop: 'coin', guild: 'scroll', palace: 'crown', townhall: 'scroll', barracks: 'shield', training: 'swords', storage: 'crate', warehouse: 'crate', inn: 'mug', temple: 'sun',
  library: 'book', arena: 'swords', theatre: 'mask', alchemist: 'bottle', forge_hall: 'anvil', workshop: 'gear', clinic: 'cross', community: 'scroll',
};
export function iconFor(b: SiteBuilding): Icon | null {
  return PURPOSE_ICON[b.purpose] ?? (b.role ? ROLE_SIGN[b.role as NpcRole] ?? null : null);
}

export type PlaqueShape = 'board' | 'round' | 'leaf' | 'shield' | 'diamond' | 'shell' | 'slab';
/** Sign with the trade's symbol, in the current plane. s = half size. */
export function plaque(k: Kit, u: number, v: number, s: number, i: Icon, shape: PlaqueShape, board: RGB, paint: RGB, dim = 0): void {
  const { g } = k;
  const path = (d: number): void => {
    const q = s + d;
    g.beginPath();
    if (shape === 'round') g.ellipse(u, v, q, q, 0, 0, 7);
    else if (shape === 'leaf') {
      g.moveTo(u, v + q * 1.35);
      g.quadraticCurveTo(u + q * 1.5, v + q * 0.2, u, v - q * 1.25);
      g.quadraticCurveTo(u - q * 1.5, v + q * 0.2, u, v + q * 1.35);
    } else if (shape === 'shield') {
      g.moveTo(u - q, v + q * 0.95);
      g.quadraticCurveTo(u, v + q * 1.25, u + q, v + q * 0.95);
      g.quadraticCurveTo(u + q * 1.05, v - q * 0.55, u, v - q * 1.35);
      g.quadraticCurveTo(u - q * 1.05, v - q * 0.55, u - q, v + q * 0.95);
    } else if (shape === 'diamond') {
      for (const [a, b] of [[0, 1.4], [1.25, 0], [0, -1.4], [-1.25, 0]]) g.lineTo(u + a * q, v + b * q);
    } else if (shape === 'shell') {
      g.moveTo(u, v - q * 1.15);
      for (let j = 0; j <= 6; j++) {
        const t = Math.PI * (-0.12 + (1.24 * j) / 6);
        g.quadraticCurveTo(u + Math.cos(t - 0.3) * q * 1.32, v + Math.sin(t - 0.3) * q * 1.32, u + Math.cos(t) * q * 1.1, v + Math.sin(t) * q * 1.1);
      }
    } else g.roundRect(u - q * 1.25, v - q * 0.95, q * 2.5, q * 1.9, shape === 'slab' ? 0.01 : 0.06);
    g.closePath();
  };
  g.save();
  g.translate(0.05, -0.06);
  path(0.02);
  g.fillStyle = 'rgba(12,12,32,0.45)';
  g.fill();
  g.restore();
  path(0.045);
  g.fillStyle = css(darker(paint, 0.35));
  g.fill();
  path(0.02);
  g.fillStyle = css(darker(board, 0.45));
  g.fill();
  path(0);
  g.fillStyle = css(board);
  g.fill();
  g.save();
  g.translate(u, v);
  g.scale(s * 0.74, s * 0.74);
  icon(g, i, css(lighter(paint, 0.15)), css(darker(board, 0.4)));
  g.restore();
  // readable at night
  const q = k.glow;
  q.save();
  q.translate(u, v);
  q.scale(s * 0.74, s * 0.74);
  q.globalAlpha = 0.85;
  icon(q, i, css(lighter(paint, 0.35)), css(darker(board, 0.2)));
  q.restore();
  k.hasGlow = true;
  if (dim) {
    path(0.05);
    g.fillStyle = css(NIGHT, dim);
    g.fill();
  }
}

/** Long cloth hanging down the wall (current plane), top edge at v. */
export function cloth(k: Kit, u: number, v: number, w: number, h: number, col: RGB, trim: RGB, i: Icon | null, tail: 'fork' | 'point' | 'flat' = 'point', dim = 0): void {
  const { g } = k;
  const path = (d: number): void => {
    g.beginPath();
    g.moveTo(u - w / 2 - d, v);
    g.lineTo(u + w / 2 + d, v);
    g.lineTo(u + w / 2 + d, v - h);
    if (tail === 'fork') {
      g.lineTo(u + w * 0.25, v - h * 0.86);
      g.lineTo(u, v - h);
      g.lineTo(u - w * 0.25, v - h * 0.86);
    } else if (tail === 'point') g.lineTo(u, v - h - w * 0.45);
    g.lineTo(u - w / 2 - d, v - h);
    g.closePath();
  };
  g.save();
  g.translate(0.05, -0.04);
  path(0);
  g.fillStyle = 'rgba(12,12,32,0.4)';
  g.fill();
  g.restore();
  path(0);
  g.fillStyle = css(col);
  g.fill();
  g.save();
  g.clip();
  for (let a = 0; a < 3; a++) {
    const x = u - w / 2 + (w * (a + 0.6)) / 3;
    const gr = g.createLinearGradient(x - w * 0.14, 0, x + w * 0.14, 0);
    gr.addColorStop(0, css(darker(col, 0.5), 0));
    gr.addColorStop(0.5, css(darker(col, 0.5), 0.42));
    gr.addColorStop(0.6, css(lighter(col, 0.5), 0.25));
    gr.addColorStop(1, css(lighter(col, 0.5), 0));
    g.fillStyle = gr;
    g.fillRect(x - w * 0.14, v - h - w, w * 0.28, h + w);
  }
  g.strokeStyle = css(trim);
  g.lineWidth = Math.min(0.06, w * 0.14);
  path(-0.01);
  g.stroke();
  g.restore();
  if (i) {
    g.save();
    g.translate(u, v - h * 0.45);
    g.scale(w * 0.3, w * 0.3);
    icon(g, i, css(lighter(trim, 0.15)), css(darker(col, 0.4)));
    g.restore();
  }
  g.fillStyle = css(darker(trim, 0.3));
  g.fillRect(u - w / 2 - 0.06, v - 0.02, w + 0.12, 0.045);
  if (dim) {
    path(0);
    g.fillStyle = css(NIGHT, dim);
    g.fill();
  }
}

/** Soft, slightly uneven ground under the building. */
export function yard(k: Kit, col: RGB, a: number, inset = 0): void {
  k.flat(0);
  const { g } = k;
  const { w, h } = k;
  g.save();
  g.beginPath();
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const p = 6;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const q = (Math.abs(c) ** p + Math.abs(s) ** p) ** (-1 / p);
    const wob = 1 - k.r() * 0.05;
    g.lineTo(w / 2 + c * q * (w / 2 - inset) * wob, h / 2 + s * q * (h / 2 - inset) * wob);
  }
  g.clip();
  g.fillStyle = css(col, a);
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h * 9; i++) {
    g.fillStyle = css(k.r() > 0.5 ? lighter(col, 0.3) : darker(col, 0.35), a * 0.4);
    g.beginPath();
    g.ellipse(k.r() * w, k.r() * h, 0.03 + k.r() * 0.09, 0.02 + k.r() * 0.06, k.r() * 3, 0, 7);
    g.fill();
  }
  g.restore();
}

/** Tile floor slab with a low edge (terraces, plinths). */
export function slab(k: Kit, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, col: RGB, joint = 0.5): void {
  k.box(x0, y0, x1, y1, z0, z1, col, (w, h) => {
    k.g.strokeStyle = css(darker(col, 0.5), 0.5);
    k.g.lineWidth = 0.014;
    for (let u = joint; u < w; u += joint) {
      k.g.beginPath();
      k.g.moveTo(u, 0);
      k.g.lineTo(u, h);
      k.g.stroke();
    }
  });
  k.flat(z1);
  const { g } = k;
  for (let x = x0; x < x1 - 0.01; x += joint) for (let y = y0; y < y1 - 0.01; y += joint) {
    g.fillStyle = css(vary(k, lit(col, 0.2), 0.08));
    g.fillRect(x + 0.008, y + 0.008, Math.min(joint, x1 - x) - 0.016, Math.min(joint, y1 - y) - 0.016);
  }
}

/** Contact shade on a roof or floor around something standing on it. */
export function shade(k: Kit, x: number, y: number, z: number, r: number, a = 0.35): void {
  k.flat(z);
  const { g } = k;
  const gr = g.createRadialGradient(x, y, r * 0.5, x, y, r * 1.25);
  gr.addColorStop(0, css(NIGHT, a));
  gr.addColorStop(1, css(NIGHT, 0));
  g.fillStyle = gr;
  g.fillRect(x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
}

/** Things in front of a wall, common to all peoples. */
export function keg(k: Kit, x: number, y: number, col: RGB = [130, 88, 54], hoop: RGB = [70, 66, 68], s = 1): void {
  lathe(k, x, y, [[0.13 * s, 0], [0.17 * s, 0.12 * s], [0.175 * s, 0.22 * s], [0.17 * s, 0.32 * s], [0.13 * s, 0.44 * s]], col, { top: darker(col, 0.25) });
  ring(k, x, y, 0.165 * s, 0.1 * s, css(hoop), 0.03 * s);
  ring(k, x, y, 0.165 * s, 0.34 * s, css(hoop), 0.03 * s);
}
export function chest(k: Kit, x: number, y: number, s: number, z: number, col: RGB): void {
  k.box(x, y, x + s, y + s, z, z + s * 0.9, col, (w, h) => {
    k.g.strokeStyle = css(darker(col, 0.45));
    k.g.lineWidth = 0.045;
    k.g.strokeRect(0.022, 0.022, w - 0.045, h - 0.045);
    beam(k, 0.03, 0.03, w - 0.03, h - 0.03, 0.04, lighter(col, 0.05));
  });
}
export function anvil(k: Kit, x: number, y: number, col: RGB = [96, 100, 112]): void {
  k.cyl(x, y, 0.16, 0, 0.2, [104, 74, 50], { top: [140, 106, 72] });
  k.box(x - 0.08, y - 0.07, x + 0.08, y + 0.07, 0.2, 0.3, darker(col, 0.2));
  k.box(x - 0.24, y - 0.09, x + 0.2, y + 0.09, 0.3, 0.42, col);
}
/** Rack of spears and shields against the front. */
export function rack(k: Kit, f: Front, u: number, wood: RGB, metal: RGB, shield: RGB): void {
  onFront(k, f, 0.18);
  const { g } = k;
  const dim = f.side === 'E' ? 0.24 : 0;
  g.fillStyle = css(lit(wood, -dim));
  g.fillRect(u - 0.42, 0.2, 0.84, 0.05);
  g.fillRect(u - 0.42, 0.62, 0.84, 0.05);
  for (const x of [-0.4, 0.38]) g.fillRect(u + x, 0, 0.05, 0.75);
  for (let i = 0; i < 4; i++) {
    const x = u - 0.28 + i * 0.19;
    g.fillStyle = css(lit(lighter(wood, 0.15), -dim));
    g.fillRect(x - 0.014, 0.04, 0.028, 1);
    g.fillStyle = css(lit(metal, 0.2 - dim));
    g.beginPath();
    g.moveTo(x - 0.045, 1.02);
    g.lineTo(x, 1.24);
    g.lineTo(x + 0.045, 1.02);
    g.fill();
  }
  g.fillStyle = css(lit(metal, -dim));
  g.beginPath();
  g.ellipse(u + 0.05, 0.36, 0.19, 0.21, 0, 0, 7);
  g.fill();
  g.fillStyle = css(lit(shield, -dim));
  g.beginPath();
  g.ellipse(u + 0.05, 0.36, 0.15, 0.17, 0, 0, 7);
  g.fill();
  g.fillStyle = css(GOLD);
  g.beginPath();
  g.ellipse(u + 0.05, 0.36, 0.045, 0.05, 0, 0, 7);
  g.fill();
}
/** Straw man for training yards. */
export function dummy(k: Kit, x: number, y: number, col: RGB = [196, 164, 98]): void {
  k.line([x, y, 0], [x, y, 0.6], '#5a4230', 0.05);
  k.line([x - 0.2, y + 0.2, 0.78], [x + 0.2, y - 0.2, 0.78], '#6b4e36', 0.05);
  lathe(k, x, y, [[0.07, 0.46], [0.15, 0.58], [0.16, 0.8], [0.08, 0.92], [0.1, 1], [0.11, 1.1], [0, 1.2]], col);
  ring(k, x, y, 0.155, 0.62, '#8a3b30', 0.04);
}
/** Water, wine or ooze in a round basin. */
export function basin(k: Kit, x: number, y: number, r: number, z: number, h: number, rim: RGB, liquid: RGB, glow: RGB | null = null): void {
  lathe(k, x, y, [[r * 0.94, z], [r, z + h * 0.7], [r * 1.05, z + h]], rim, { top: lit(rim, 0.25) });
  k.screen();
  const X = k.px(x, y);
  const Y = k.py(x, y, z + h);
  const R = r * 0.88 * Q * RES;
  for (const q of glow ? [k.g, k.glow] : [k.g]) {
    const gr = q.createRadialGradient(X - R * 0.3, Y - R * 0.12, 0, X, Y, R);
    gr.addColorStop(0, css(lighter(q === k.g ? liquid : glow!, 0.45)));
    gr.addColorStop(1, css(q === k.g ? darker(liquid, 0.25) : glow!, q === k.g ? 1 : 0.7));
    q.fillStyle = gr;
    q.beginPath();
    q.ellipse(X, Y + 1.5, R, R * 0.5, 0, 0, 7);
    q.fill();
  }
  if (glow) k.hasGlow = true;
  k.g.strokeStyle = 'rgba(255,255,255,0.4)';
  k.g.lineWidth = 1.2;
  for (const q of [0.45, 0.72]) {
    k.g.beginPath();
    k.g.ellipse(X, Y + 1.5, R * q, R * q * 0.5, 0, 2.6, 4.4);
    k.g.stroke();
  }
}

/** Plane touching a round wall at ground angle a (0 = east side, π/2 = south side); u = 0 in the middle. Returns the shade for windows. */
export function onRound(k: Kit, x: number, y: number, r: number, a: number, z = 0): number {
  k.plane([x + r * Math.cos(a), y + r * Math.sin(a), z], [Math.sin(a), -Math.cos(a), 0], [0, 0, 1]);
  return 0.34 * Math.max(0, Math.cos(a)) ** 1.3;
}
