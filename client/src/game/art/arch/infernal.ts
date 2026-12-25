/** Demons: faceted obsidian with veins of fire, roofs that sweep up into horns, great curved horns at the doors, violet drapes and chains. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { bays, block, chain, fair, mid, order, piers, plan, plinth, reach, slates, statue, top, vol, type Vol } from './mass';
import {
  basin, brazier, cloth, css, darker, flame, fp, gateway, glyphs, hang, lathe, lighter, limb, lit, mixRgb, onFront, pane, plaque, prism, ring, shade, slab, steps, vary, yard,
  type G, type Kit, type RGB, type V3,
} from './parts';

const OBSIDIAN: RGB[] = [[104, 86, 114], [92, 80, 112], [116, 84, 100], [98, 90, 108]];
const ROOF: RGB[] = [[116, 34, 74], [74, 44, 110], [138, 42, 52], [92, 36, 96]];
const HORN: RGB = [216, 194, 166];
const GILT: RGB = [222, 158, 84];
const EMBER: RGB = [255, 122, 62];
const LIGHT: RGB = [255, 134, 96];
const PINK: RGB = [255, 84, 168];

export const TONE: Tone = {
  wall: OBSIDIAN[0], trim: GILT, wood: [84, 50, 58], metal: [92, 76, 92], cloth: [142, 36, 104], cloth2: [84, 44, 128], roof: ROOF[0], light: LIGHT, fire: PINK, sign: 'diamond',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- pieces

/** Stroke in the current plane that glows at night. */
function vein(k: Kit, pts: readonly [number, number][], w: number, rgb: RGB, a = 1): void {
  const run = (q: G): void => {
    q.beginPath();
    for (const p of pts) q.lineTo(p[0], p[1]);
    q.stroke();
  };
  for (const [f, col] of [[2.6, css(darker(rgb, 0.55), 0.35 * a)], [1.3, css(rgb, 0.9 * a)], [0.5, css(lighter(rgb, 0.6), a)]] as const) {
    k.g.strokeStyle = col;
    k.g.lineWidth = w * f;
    run(k.g);
  }
  k.glow.strokeStyle = css(rgb, 0.35 * a);
  k.glow.lineWidth = w * 4;
  run(k.glow);
  k.glow.strokeStyle = css(lighter(rgb, 0.35), a);
  k.glow.lineWidth = w * 1.1;
  run(k.glow);
  k.hasGlow = true;
}

/** Wall of large irregular facets of black glass; fire shows in a few joints near the ground. */
function facets(k: Kit, w: number, h: number, col: RGB, hot = 0.5): void {
  const { g } = k;
  g.fillStyle = css(darker(col, 0.62));
  g.fillRect(-0.05, -0.05, w + 0.1, h + 0.1);
  const nx = Math.max(1, Math.round(w / 0.55));
  const ny = Math.max(1, Math.round(h / 0.42));
  const P: [number, number][][] = [];
  for (let j = 0; j <= ny; j++) {
    P.push([]);
    for (let i = 0; i <= nx; i++) {
      const edge = i === 0 || i === nx;
      P[j].push([(w * i) / nx + (edge ? 0 : (k.r() - 0.5) * 0.26 + (j % 2 ? 0.1 : -0.1)), (h * j) / ny + (j === 0 || j === ny ? 0 : (k.r() - 0.5) * 0.18)]);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [a, b, c, d] = [P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]];
    const m: [number, number] = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4];
    const base = vary(k, col, 0.12);
    const q = (p: [number, number]): [number, number] => [p[0] + (m[0] - p[0]) * 0.05, p[1] + (m[1] - p[1]) * 0.07];
    const tri = (p: [number, number], r: [number, number], l: number): void => {
      g.fillStyle = css(lit(base, l));
      g.beginPath();
      g.moveTo(...q(p));
      g.lineTo(...q(r));
      g.lineTo(m[0] + 0.04, m[1] + 0.05);
      g.fill();
    };
    tri(a, b, -0.24);
    tri(b, c, -0.06);
    tri(d, a, 0.07);
    tri(c, d, 0.2);
  }
  // fire in the joints
  for (let i = 1; i < nx; i++) {
    if (k.r() > hot) continue;
    const up = 1 + Math.floor(k.r() * Math.min(2, ny - 1));
    const pts: [number, number][] = [];
    for (let j = 0; j <= up; j++) pts.push(P[j][i]);
    vein(k, pts, 0.028, EMBER, 0.9);
  }
}

/**
 * Roof that sweeps up: shallow at the eaves, steep at the top, corners drawn out into horns.
 * Long plans keep a ridge. Returns the ridge ends.
 */
function swoop(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, rise: number, col: RGB, o: { ov?: number; up?: number; horns?: boolean; tip?: number } = {}): [V3, V3] {
  const ov = o.ov ?? 0.24;
  const up = o.up ?? 0.26;
  const cx = (v.x0 + v.x1) / 2;
  const cy = (v.y0 + v.y1) / 2;
  const hx = (v.x1 - v.x0) / 2 + ov;
  const hy = (v.y1 - v.y0) / 2 + ov;
  const rx = Math.max(0, hx - hy) * 0.9 + (o.tip ?? 0);
  const ry = Math.max(0, hy - hx) * 0.9 + (o.tip ?? 0);
  // point on side S or E: u −1..1 along the eave, t 0..1 upward
  const at = (side: 'S' | 'E' | 'N' | 'W', u: number, t: number): V3 => {
    const q = (1 - t) ** 1.9;
    const ex = rx + (hx - rx) * q;
    const ey = ry + (hy - ry) * q;
    const zz = z - 0.06 + rise * t + up * Math.abs(u) ** 3.4 * (1 - t) ** 5;
    const out = 1 + 0.05 * Math.abs(u) ** 4 * q;
    if (side === 'S') return [cx + u * ex * out, cy + ey * out, zz];
    if (side === 'E') return [cx + ex * out, cy - u * ey * out, zz];
    if (side === 'N') return [cx - u * ex * out, cy - ey * out, zz];
    return [cx - ex * out, cy + u * ey * out, zz];
  };
  const { g } = k;
  const N = 14;
  const rows = Math.max(7, Math.round(rise * 8));
  const X = (p: V3): [number, number] => [k.px(p[0], p[1]), k.py(p[0], p[1], p[2])];
  const horn = (s: 'W' | 'S' | 'E', u: number, dx: number, dy: number): void => {
    if (o.horns === false) return;
    const h = 0.42 + Math.min(0.35, rise * 0.14);
    const [x, y, zz] = at(s, u, 0);
    const e = 0.18;
    limb(k, [[x - dx * 0.05, y - dy * 0.05, zz - 0.02], [x + dx * e, y + dy * e, zz + h * 0.22], [x + dx * e * 1.3, y + dy * e * 1.3, zz + h * 0.65], [x + dx * e * 0.7, y + dy * e * 0.7, zz + h]], 0.13, 0.015, HORN);
  };
  horn('W', -1, -1, -1);
  // underside of the far eaves
  for (const s of ['N', 'W'] as const) {
    const e: V3[] = [];
    for (let i = 0; i <= N; i++) e.push(at(s, -1 + (2 * i) / N, 0));
    for (let i = N; i >= 0; i--) e.push(at(s, -1 + (2 * i) / N, 0.22));
    k.poly(e, css(darker(col, 0.55)));
  }
  for (const s of ['E', 'S'] as const) {
    const e: V3[] = [];
    for (let i = 0; i <= N; i++) e.push(at(s, -1 + (2 * i) / N, 0));
    for (let j = 1; j <= rows; j++) e.push(at(s, 1, j / rows));
    for (let j = rows; j >= 1; j--) e.push(at(s, -1, j / rows));
    k.poly(e, css(col));
    k.screen();
    const base = s === 'S' ? 0.02 : -0.32;
    for (let j = 0; j < rows; j++) {
      const t0 = j / rows;
      const t1 = (j + 1) / rows;
      const n = Math.max(3, Math.round(((s === 'S' ? hx : hy) * 2 * (1 - t0) ** 1.4 + (s === 'S' ? rx : ry)) / 0.21));
      for (let i = 0; i < n; i++) {
        const o2 = j % 2 ? 0.5 : 0;
        const u0 = Math.max(-1, -1 + (2 * (i - o2)) / n);
        const u1 = Math.min(1, -1 + (2 * (i + 1 - o2)) / n);
        const c = lit(vary(k, col, 0.1), base + (1 - t0) * 0.2 - 0.08);
        const [a, b, cc, d] = [X(at(s, u0, t0)), X(at(s, u1, t0)), X(at(s, u1, t1)), X(at(s, u0, t1))];
        const m = X(at(s, (u0 + u1) / 2, Math.max(0, t0 - 0.4 / rows)));
        g.fillStyle = css(c);
        g.strokeStyle = css(darker(c, 0.5), 0.75);
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(...d);
        g.lineTo(...a);
        g.lineTo(m[0], m[1] + 1);
        g.lineTo(...b);
        g.lineTo(...cc);
        g.closePath();
        g.fill();
        g.stroke();
        g.strokeStyle = css(lit(c, 0.35), 0.45);
        g.beginPath();
        g.moveTo(a[0] + 1.5, a[1] - 2);
        g.lineTo(m[0], m[1] - 2);
        g.stroke();
      }
    }
    // gilded eave
    for (const [w, c, dy] of [[7, darker(GILT, 0.55), 1.5], [4.2, lit(GILT, s === 'S' ? 0 : -0.25), 0]] as const) {
      g.strokeStyle = css(c);
      g.lineWidth = w;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const p = X(at(s, -1 + (2 * i) / N, 0));
        g.lineTo(p[0], p[1] + dy);
      }
      g.stroke();
    }
  }
  // hips and ridge
  const hip = (s: 'S' | 'E', u: number): void => {
    k.screen();
    g.lineCap = 'round';
    for (const [w, c] of [[7, darker(GILT, 0.5)], [4, lit(GILT, 0.12)]] as const) {
      g.strokeStyle = css(c);
      g.lineWidth = w;
      g.beginPath();
      for (let j = 0; j <= 12; j++) g.lineTo(...X(at(s, u, j / 12)));
      g.stroke();
    }
    g.lineCap = 'butt';
  };
  hip('S', -1);
  hip('E', 1);
  hip('S', 1);
  const A = at('S', -1, 1);
  const B = ry > rx ? at('N', 1, 1) : at('S', 1, 1);
  k.line(A, B, css(lit(GILT, 0.1)), 0.06);
  horn('S', -1, -1, 1);
  horn('E', 1, 1, -1);
  horn('S', 1, 1, 1);
  return [A, B];
}

/** Two horns and a burning gem: crowns towers and ridges. */
function crown(k: Kit, x: number, y: number, z: number, s: number, gem: RGB = PINK): void {
  lathe(k, x, y, [[0.16 * s, z - 0.05], [0.2 * s, z + 0.06 * s], [0.1 * s, z + 0.14 * s]], GILT, { shine: 0.4 });
  for (const q of [-1, 1]) {
    // spread across the screen
    const p = (u: number, zz: number): V3 => [x + q * u * s, y - q * u * s, z + zz * s];
    limb(k, [p(0.05, 0.06), p(0.27, 0.16), p(0.36, 0.5), p(0.2, 0.86)], 0.16 * s, 0.015, HORN);
  }
  prism(k, x, y, 0.09 * s, 6, z + 0.1 * s, z + 0.3 * s, 0.13 * s, gem);
  prism(k, x, y, 0.13 * s, 6, z + 0.3 * s, z + 0.66 * s, 0, lit(gem, 0.2), { glow: gem, glowA: 0.8 });
}

/** Tall horn growing out of the ground at u, bending in over the door. */
function greatHorn(c: Ctx, u: number, d: number, q: number, h: number, w: number): void {
  const { k, f } = c;
  const P = (uu: number, z: number): V3 => {
    const [x, y] = fp(f, uu, d);
    return [x, y, z];
  };
  const [x, y] = fp(f, u, d);
  shade(k, x, y, 0.02, w * 1.6, 0.45);
  prism(k, x, y, w * 0.8, 8, 0, 0.16, w * 0.74, OBSIDIAN[1]);
  const pts: V3[] = [P(u, 0.1), P(u + q * h * 0.14, h * 0.32), P(u + q * h * 0.1, h * 0.68), P(u - q * h * 0.14, h * 0.96), P(u - q * h * 0.33, h * 1.06)];
  limb(k, pts, w, 0.02, HORN);
  // growth rings and a gold band
  k.screen();
  const { g } = k;
  for (let i = 1; i < 12; i++) {
    const t = i / 16;
    const s = t * (pts.length - 1);
    const j = Math.floor(s);
    const e = s - j;
    const at = (n: number): number => pts[j][n] + (pts[j + 1][n] - pts[j][n]) * e;
    const [px, py, pz] = [at(0), at(1), at(2)];
    const r = (w * (1 - t) * 96) / 2;
    g.strokeStyle = css(darker(HORN, 0.5), 0.45);
    g.lineWidth = 1.6;
    const lean = t > 0.6 ? -q * (t - 0.6) * 2.4 : q * (0.25 - t) * 0.8;
    g.beginPath();
    g.ellipse(k.px(px, py) + (t > 0.25 && t < 0.6 ? q * 4 * (1 - t) * w * 3 : 0), k.py(px, py, pz), r * 0.92, r * 0.3, lean, 0.1, Math.PI - 0.1);
    g.stroke();
  }
  for (const [z, ww] of [[0.32, 0.075], [0.45, 0.035]]) ring(k, ...fp(f, u + q * z * 0.36, d), w * 0.5, z, css(lit(GILT, 0.1)), ww);
}

/** Pointed gate between two great horns, a brow of gold above. */
function gate(c: Ctx, w: number, h: number, big: boolean): void {
  const { k, f } = c;
  const z = big ? 0.24 : 0.08;
  if (big) steps(k, f, w + 0.6, 3, z, lit(OBSIDIAN[c.v], 0.14), 0, 0.11);
  onFront(k, f, 0.03);
  const { g } = k;
  const p = w / 2 + 0.2;
  // dark gable behind the arch
  g.beginPath();
  g.moveTo(-p, 0);
  g.lineTo(-p, z + h * 0.72);
  g.quadraticCurveTo(-p * 0.7, z + h * 1.02, 0, z + h + w * 0.55);
  g.quadraticCurveTo(p * 0.7, z + h * 1.02, p, z + h * 0.72);
  g.lineTo(p, 0);
  g.closePath();
  g.fillStyle = css(lit(darker(OBSIDIAN[c.v], 0.35), -c.dim * 0.6));
  g.fill();
  g.strokeStyle = css(lit(GILT, -c.dim));
  g.lineWidth = 0.055;
  g.stroke();
  gateway(k, 0, z, w, h, { shape: 'point', col: [128, 34, 82], frame: GILT, kind: 'double', t: 0.08, dim: c.dim, rgb: LIGHT });
  vein(k, [[-w * 0.16, z + h + 0.06], [0, z + h + 0.24], [w * 0.16, z + h + 0.06]], 0.035, PINK);
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) greatHorn(c, q * (w / 2 + 0.28), 0.2, q, h * (big ? 1.45 : 1.35), big ? 0.34 : 0.25);
}

/** Tapering tower: ember slits, a collar of thorns, a horned roof. */
function tower(c: Ctx, v: Vol, col: RGB, roof: RGB, slim = 1): void {
  const { k } = c;
  const [x, y] = mid(v);
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  const bat = 0.1 + v.h * 0.022;
  block(k, v, bat, (ww, h) => {
    facets(k, ww, h, col, 0.5);
    // tall slit of light up the middle
    pane(k, ww / 2, h * 0.5, 0.26, Math.min(1.3, h * 0.36), { shape: 'horn', frame: GILT, bars: 'none', lit: true });
    if (h > 2.6) pane(k, ww / 2, h * 0.16, 0.2, 0.55, { shape: 'horn', frame: GILT, bars: 'none', lit: k.r() < 0.7 });
  }, lit(col, 0.1));
  if (v.under) return;
  const z = top(v);
  const q = bat - 0.1;
  const cap = { x0: v.x0 + q, y0: v.y0 + q, x1: v.x1 - q, y1: v.y1 - q };
  k.box(cap.x0, cap.y0, cap.x1, cap.y1, z, z + 0.14, lit(col, 0.05));
  const rise = w * 1.55 * slim;
  swoop(k, cap, z + 0.16, rise, roof, { ov: 0.18, up: 0.22 });
  crown(k, x, y, z + 0.1 + rise, 0.62 + w * 0.12);
}

const roofOf = (c: Ctx): RGB => ROOF[(c.v + (c.b.purpose === 'inn' ? 2 : c.b.purpose === 'library' ? 1 : c.b.purpose === 'theatre' ? 3 : 0)) % 4];

function band(c: Ctx, v: Vol): void {
  // gilded string course with sigils
  bays(c, v, 99, (_u, dim) => {
    const w = 0.5;
    glyphs(c.k, -w, w, v.h - 0.14, 0.13, lit(GILT, -dim), PINK, 'curl', 2.4);
  });
}

function volume(c: Ctx, v: Vol): void {
  const { k, b } = c;
  const home = HOMES.includes(b.purpose);
  const col = OBSIDIAN[c.v];
  const roof = roofOf(c);
  if (v.kind === 'yard') return circle(c, v);
  if (v.kind === 'tower') return tower(c, v, lit(col, 0.05), roof, home ? 0.85 : 1);
  block(k, v, 0.1, (w, h) => facets(k, w, h, col, home ? 0.35 : 0.5), lit(col, 0.1));
  const step = home ? 1.2 : 1.1;
  bays(c, v, step, (u, dim) => {
    pane(k, u, v.h * 0.3, home ? 0.4 : 0.38, v.h * 0.46, { shape: 'horn', frame: GILT, bars: 'lead', dim, sill: true, lit: k.r() < 0.85 });
  }, { d: -0.02 });
  if (!home) piers(c, v, step, v.h * 0.86, lit(col, 0.08), { d: 0.13, w: 0.17, cap: (x, y, z) => limb(k, [[x, y, z], [x + 0.06, y + 0.06, z + 0.2], [x, y, z + 0.44]], 0.12, 0.012, HORN) });
  if (v.under) {
    deck(k, v, 0.1);
    band(c, v);
    return;
  }
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  if (v.kind === 'forge') {
    const [x, y] = mid(v);
    if (c.f.side === 'S') k.south(x, v.y1 + 0.02, 0);
    else k.east(v.x1 + 0.02, y, 0);
    gateway(k, 0, 0.05, 1, 1.05, { shape: 'horn', col: [40, 26, 34], frame: GILT, kind: 'veil', rgb: [255, 120, 50], dim: c.dim * 0.4 });
    k.lamps.push({ x: x + 0.7, y: y + 0.9, r: 3.4, rgb: [255, 130, 70] });
  }
  const rise = Math.min(2.3, w * (home ? 0.62 : 0.6));
  const z = top(v);
  if (v.kind === 'forge') {
    // open crater: the fire comes out of the roof
    const [x, y] = mid(v);
    const cap = { x0: v.x0 + 0.08, y0: v.y0 + 0.08, x1: v.x1 - 0.08, y1: v.y1 - 0.08 };
    swoop(k, cap, z + 0.05, 0.6, roof, { ov: 0.2, tip: w * 0.24 });
    prism(k, x, y, w * 0.3, 8, z + 0.5, z + 1.25, w * 0.24, lit(col, -0.05), { paint: (ww, h) => facets(k, ww, h, col, 1), top: EMBER });
    flame(k, x, y, z + 1.2, 0.6, [255, 130, 50], 3);
    k.smoke.push([x, y, z + 1.6]);
    return;
  }
  const [a, e] = swoop(k, { x0: v.x0 + 0.08, y0: v.y0 + 0.08, x1: v.x1 - 0.08, y1: v.y1 - 0.08 }, z + 0.04, rise, roof);
  if (home) {
    const p = a;
    crown(k, p[0], p[1], p[2] - 0.06, 0.55, EMBER);
    if (Math.hypot(e[0] - a[0], e[1] - a[1]) > 0.5) crown(k, e[0], e[1], e[2] - 0.06, 0.55, EMBER);
  } else {
    const n = Math.max(1, Math.round(Math.hypot(e[0] - a[0], e[1] - a[1]) / 0.32));
    for (let i = 1; i < n; i++) {
      const [x, y] = [a[0] + ((e[0] - a[0]) * i) / n, a[1] + ((e[1] - a[1]) * i) / n];
      limb(k, [[x, y, a[2] - 0.03], [x + 0.02, y - 0.02, a[2] + 0.12], [x - 0.02, y + 0.02, a[2] + 0.26]], 0.09, 0.01, HORN);
    }
    crown(k, a[0], a[1], a[2] - 0.06, 0.72);
    crown(k, e[0], e[1], e[2] - 0.06, 0.72);
  }
}

/** Summoning circle: fighters train against what steps out of it. */
function circle(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.1, [92, 78, 96]);
  const [x, y] = mid(v);
  const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.42;
  k.flat(0.105);
  const poly = (n: number, st: number, q: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos(i * st + 0.3) * q, y + Math.sin(i * st + 0.3) * q]);
  vein(k, poly(28, (Math.PI * 2) / 28, r), 0.035, PINK);
  vein(k, poly(28, (Math.PI * 2) / 28, r * 0.78), 0.02, PINK);
  vein(k, poly(5, (Math.PI * 4) / 5, r * 0.78), 0.026, PINK);
  k.lamps.push({ x, y, r: 2.6, rgb: PINK });
  const posts: [number, number][] = [[v.x0 + 0.2, v.y0 + 0.2], [v.x1 - 0.2, v.y0 + 0.2], [v.x0 + 0.2, v.y1 - 0.2], [v.x1 - 0.2, v.y1 - 0.2]];
  const post = (p: [number, number]): void => {
    prism(k, p[0], p[1], 0.14, 6, 0.1, 1.05, 0.1, OBSIDIAN[1]);
    crown(k, p[0], p[1], 1.08, 0.5);
  };
  posts.slice(0, 3).forEach(post);
  chain(k, [...posts[0], 0.95], [...posts[1], 0.95], 0.3, TONE.metal);
  chain(k, [...posts[0], 0.95], [...posts[2], 0.95], 0.3, TONE.metal);
  chain(k, [...posts[1], 0.95], [...posts[3], 0.95], 0.3, TONE.metal);
  post(posts[3]);
}

// ---------------------------------------------------------------- buildings

const GROUND: RGB = [66, 46, 58];

function common(c: Ctx): void {
  const { k, f } = c;
  const home = HOMES.includes(c.b.purpose);
  yard(k, GROUND, 0.45, 0.15);
  for (const v of plan(c, home ? 1.55 : 1.8)) volume(c, v);
  gate(c, home ? 0.76 : 0.96, home ? 1.12 : 1.36, !home);
  if (home) {
    sign(c, 0, 1.62, 0.21, 0.32);
    hang(k, ...fp(f, f.side === 'S' ? -0.86 : 0.86, 0.12), 1.36, 0.12, PINK, GILT, 1.05, 2.2);
  } else sign(c, 0, 2.1, 0.27, 0.3);
  dress(c, { gap: home ? 0.98 : 1.18, d: 0.32 });
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  slab(k, 0.12, 0.12, W - 0.12, D - 0.12, 0, 0.06, [96, 78, 94], 0.5);
  fair(c, (x, y, w, d, i) => {
    for (const [a, b] of [[x - w / 2 + 0.04, y + d / 2 - 0.04], [x + w / 2 - 0.04, y + d / 2 - 0.04]]) k.line([a, b, 0], [a, b, 1.45], css(lit(GILT, -0.2)), 0.05);
    swoop(k, { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2 }, 1.44, 0.78, ROOF[i % 4], { ov: 0.12, up: 0.2 });
  }, (x, y) => {
    basin(k, x, y, 0.64, 0.06, 0.24, OBSIDIAN[3], [255, 128, 52], EMBER);
    prism(k, x, y, 0.2, 5, 0.3, 1.9, 0.12, OBSIDIAN[0], { paint: (w, h) => facets(k, w, h, OBSIDIAN[0], 1) });
    crown(k, x, y, 1.92, 0.95);
    k.lamps.push({ x, y, r: 3.6, rgb: EMBER });
  });
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) greatHorn(c, q * 1, -0.05, q, 2.15, 0.32);
  chain(k, [...fp(f, -1.02, -0.05), 1.5], [...fp(f, 1.02, -0.05), 1.5], 0.22, TONE.metal);
  hang(k, ...fp(f, 0, -0.05), 1.3, 0.05, PINK, GILT, 1.3, 2.6);
  sign(c, 0, 1.98, 0.27, 0);
  dress(c, { gap: 1.3 });
}

/** Sanctuary: a stepped mound with a burning eye between two giant horns. */
function temple(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.28);
  const s = Math.min(q.l, q.r);
  yard(k, GROUND, 0.45, 0.1);
  const col = OBSIDIAN[0];
  const list = [
    vol(f, -s, s, -q.back, -1.05, 0, 1.25, 'main'),
    vol(f, -s + 0.8, s - 0.8, -q.back + 0.5, -1.65, 1.25, 1.05, 'upper'),
    vol(f, -1.3, 1.3, -1.05, 0, 0, 1.85, 'main', true),
  ];
  const back: Vol[] = order(list);
  for (const v of back) {
    block(k, v, 0.16, (w, h) => facets(k, w, h, v.kind === 'upper' ? OBSIDIAN[1] : col, 0.7), lit(col, 0.12));
    if (!v.door) bays(c, v, 1.05, (u, dim) => pane(k, u, v.h * 0.26, 0.36, v.h * 0.5, { shape: 'horn', frame: GILT, bars: 'lead', dim, lit: true }), { d: -0.05 });
    for (const [x, y] of [[v.x0 + 0.2, v.y0 + 0.2], [v.x1 - 0.2, v.y0 + 0.2], [v.x0 + 0.2, v.y1 - 0.2], [v.x1 - 0.2, v.y1 - 0.2]]) {
      const [dx, dy] = [Math.sign(x - (v.x0 + v.x1) / 2) * 0.2, Math.sign(y - (v.y0 + v.y1) / 2) * 0.2];
      limb(k, [[x, y, top(v) - 0.05], [x + dx * 0.8, y + dy * 0.8, top(v) + 0.25], [x + dx, y + dy, top(v) + 0.6], [x + dx * 0.4, y + dy * 0.4, top(v) + 0.95]], 0.18, 0.015, HORN);
    }
    if (!v.door) deck(k, v, 0.16);
    if (v.kind === 'upper') eye(k, ...mid(v), top(v));
    if (v.door) {
      const [x, y] = mid(v);
      swoop(k, { x0: v.x0 + 0.12, y0: v.y0 + 0.12, x1: v.x1 - 0.12, y1: v.y1 - 0.12 }, top(v) + 0.04, 1.1, ROOF[0], { up: 0.3 });
      void [x, y];
    }
  }
  gate(c, 1.02, 1.4, true);
  onFront(k, f, 0.3);
  plaque(k, 0, 2.2, 0.28, 'sun', 'diamond', TONE.cloth, GILT, c.dim * 0.6);
  for (const u of f.side === 'S' ? [-s + 0.65, s - 0.65] : [s - 0.65, -s + 0.65]) {
    const [x, y] = fp(f, u, -0.1);
    plinth(k, x, y, 0.26, 0, 0.4, OBSIDIAN[3]);
    statue(k, x, y, 0.46, 1.05, [150, 128, 156], 'sword', { horns: true, wings: true });
  }
  dress(c, { gap: 1.45, d: 0.34 });
}

/** Roof terrace: dark floor behind a gilded edge, fire running in a channel. */
function deck(k: Kit, v: Vol, bat: number): void {
  const z = top(v);
  const [x0, y0, x1, y1] = [v.x0 + bat, v.y0 + bat, v.x1 - bat, v.y1 - bat];
  k.face([[x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]], (w, h) => {
    const { g } = k;
    g.fillStyle = css(darker(GILT, 0.1));
    g.fillRect(0, 0, w, h);
    g.fillStyle = css([64, 50, 70]);
    g.fillRect(0.06, 0.06, w - 0.12, h - 0.12);
    for (let u = 0.1; u < w - 0.1; u += 0.42) for (let t = 0.1; t < h - 0.1; t += 0.42) {
      g.fillStyle = css(vary(k, [84, 68, 90], 0.1));
      g.fillRect(u, t, Math.min(0.39, w - 0.1 - u), Math.min(0.39, h - 0.1 - t));
    }
    const e = 0.3;
    vein(k, [[e, e], [w - e, e], [w - e, h - e], [e, h - e], [e, e]], 0.045, EMBER);
  });
}

/** Burning eye held by two horns. */
function eye(k: Kit, x: number, y: number, z: number): void {
  prism(k, x, y, 0.72, 8, z, z + 0.2, 0.62, OBSIDIAN[3]);
  const S = (u: number, zz: number): V3 => [x + u * 0.71, y - u * 0.71, z + zz];
  for (const q of [-1, 1]) limb(k, [S(q * 0.42, 0.12), S(q * 1.0, 0.5), S(q * 1.18, 1.35), S(q * 0.72, 2.25)], 0.4, 0.02, HORN);
  k.facing(x, y, z + 1.15);
  const { g } = k;
  k.record([S(-0.7, 1.9), S(0.7, 1.9)]);
  const almond = (q: G, s: number): void => {
    q.beginPath();
    q.moveTo(-0.66 * s, 0);
    q.quadraticCurveTo(0, 0.78 * s, 0.66 * s, 0);
    q.quadraticCurveTo(0, -0.78 * s, -0.66 * s, 0);
  };
  almond(g, 1.12);
  g.fillStyle = css(darker(GILT, 0.35));
  g.fill();
  almond(g, 1.05);
  g.fillStyle = css(lit(GILT, 0.15));
  g.fill();
  almond(g, 0.94);
  const gr = g.createRadialGradient(0, 0, 0.05, 0, 0, 0.6);
  gr.addColorStop(0, '#fff0b0');
  gr.addColorStop(0.45, css(PINK));
  gr.addColorStop(1, css(darker(PINK, 0.6)));
  g.fillStyle = gr;
  g.fill();
  g.fillStyle = '#2a0c22';
  g.beginPath();
  g.ellipse(0, 0, 0.07, 0.31, 0, 0, 7);
  g.fill();
  k.glow.fillStyle = css(PINK, 0.85);
  almond(k.glow, 0.94);
  k.glow.fill();
  k.glow.fillStyle = '#000';
  k.glow.globalCompositeOperation = 'destination-out';
  k.glow.beginPath();
  k.glow.ellipse(0, 0, 0.07, 0.31, 0, 0, 7);
  k.glow.fill();
  k.glow.globalCompositeOperation = 'source-over';
  k.hasGlow = true;
  k.lamps.push({ x, y, r: 5, rgb: PINK });
}

/** The queen's court: a horned keep over tiers, talon towers, drapes and a throne balcony. */
function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.28);
  yard(k, GROUND, 0.5, 0.1);
  const col = OBSIDIAN[0];
  const B = -q.back;
  const list: Vol[] = [
    vol(f, -q.l + 0.7, q.r - 0.7, B + 0.2, -2.5, 0, 2.7, 'drum'),
    vol(f, -q.l, -q.l + 1.45, B, B + 1.45, 0, 5, 'tower'),
    vol(f, q.r - 1.45, q.r, B, B + 1.45, 0, 5, 'tower'),
    vol(f, -1.95, 1.95, B + 0.7, -2.8, 2.7, 1.9, 'upper'),
    vol(f, -q.l + 0.15, -1.5, -2.5, -1, 0, 1.5, 'wing'),
    vol(f, 1.5, q.r - 0.15, -2.5, -1, 0, 1.5, 'wing'),
    vol(f, -1.5, 1.5, -2.5, 0, 0, 2.3, 'main', true),
  ];
  for (const v of order(list)) {
    if (v.kind === 'tower') {
      tower(c, v, lit(col, 0.05), ROOF[1], 1.15);
      continue;
    }
    const wide = v.kind === 'drum';
    block(k, v, 0.12, (w, h) => facets(k, w, h, v.kind === 'wing' ? OBSIDIAN[1] : col, 0.6), lit(col, 0.12));
    bays(c, v, 1.1, (u, dim, i) => {
      if (wide && i % 2) return;
      pane(k, u, v.h * (wide ? 0.5 : 0.28), 0.4, v.h * (wide ? 0.36 : 0.5), { shape: 'horn', frame: GILT, bars: 'lead', dim, lit: true, sill: true });
    }, { d: -0.03 });
    if (v.kind === 'wing' || wide) piers(c, v, 1.1, v.h * 0.85, lit(col, 0.08), { d: 0.15, w: 0.18, cap: (x, y, z) => limb(k, [[x, y, z], [x + 0.08, y + 0.08, z + 0.26], [x, y, z + 0.56]], 0.14, 0.012, HORN) });
    const inn = { x0: v.x0 + 0.1, y0: v.y0 + 0.1, x1: v.x1 - 0.1, y1: v.y1 - 0.1 };
    if (v.kind === 'wing') swoop(k, inn, top(v) + 0.04, 0.85, ROOF[1], { ov: 0.2 });
    else if (wide) {
      // skirt roof around the keep
      swoop(k, inn, top(v) + 0.04, 0.5, ROOF[0], { ov: 0.26, up: 0.3, tip: Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.3 });
      const m = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.3 + Math.max(0, v.x1 - v.x0 - v.y1 + v.y0) * 0.45;
      const n = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.3 + Math.max(0, v.y1 - v.y0 - v.x1 + v.x0) * 0.45;
      const [x, y] = mid(v);
      deck(k, { ...v, x0: x - m, x1: x + m, y0: y - n, y1: y + n, h: v.h + 0.5 }, 0);
    } else if (v.kind === 'upper') {
      swoop(k, inn, top(v) + 0.04, 1.35, ROOF[0], { ov: 0.32, up: 0.36, tip: 0.55 });
      const [x, y] = mid(v);
      const z = top(v) + 1.3;
      const t = { x0: x - 0.62, y0: y - 0.62, x1: x + 0.62, y1: y + 0.62, z0: z, h: 1 };
      block(k, t, 0.06, (w, h) => {
        facets(k, w, h, lit(col, 0.05), 0);
        pane(k, w / 2, 0.22, 0.42, 0.62, { shape: 'horn', frame: GILT, bars: 'none', lit: true });
      }, lit(col, 0.1));
      swoop(k, t, z + 1.02, 1.75, ROOF[0], { ov: 0.28, up: 0.34 });
      crown(k, x, y, z + 2.7, 1.25);
      k.lamps.push({ x, y, r: 5, rgb: PINK });
    } else {
      swoop(k, inn, top(v) + 0.04, 1.5, ROOF[0], { up: 0.34 });
    }
  }
  // great drapes on the gatehouse
  onFront(k, f, 0.02);
  for (const u of [-1.17, 1.17]) cloth(k, u, 2.15, 0.42, 1.6, TONE.cloth, GILT, 'crown', 'fork', c.dim);
  gate(c, 1.16, 1.5, true);
  onFront(k, f, 0.36);
  plaque(k, 0, 2.42, 0.3, 'crown', 'diamond', TONE.cloth, GILT, c.dim * 0.5);
  for (const u of f.side === 'S' ? [-2.35, 2.35] : [2.35, -2.35]) {
    const [x, y] = fp(f, u, -0.35);
    plinth(k, x, y, 0.3, 0, 0.5, OBSIDIAN[3]);
    statue(k, x, y, 0.56, 1.2, [158, 134, 164], 'sword', { horns: true, wings: true, armour: true });
  }
  for (const u of f.side === 'S' ? [-3.2, 3.2] : [3.2, -3.2]) if (u > -q.l && u < q.r) brazier(k, ...fp(f, u, -0.35), 0, TONE.metal, PINK, 1.5, 3.4);
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.7, sand: [128, 78, 72],
    wallPaint: (w, h) => {
      facets(k, w, h, OBSIDIAN[0], 0.9);
      pane(k, w / 2, h * 0.24, Math.min(0.42, w * 0.55), h * 0.46, { shape: 'horn', frame: GILT, bars: 'lead', lit: true });
      k.g.fillStyle = css(GILT);
      k.g.fillRect(0, h - 0.13, w, 0.05);
    },
    post: (x, y, z, i) => {
      const [dx, dy] = [x < c.W / 2 ? -1 : 1, y < c.D / 2 ? -1 : 1];
      limb(k, [[x, y, z - 0.08], [x + dx * 0.22, y + dy * 0.22, z + 0.35], [x + dx * 0.2, y + dy * 0.2, z + 0.85], [x - dx * 0.05, y - dy * 0.05, z + 1.25]], 0.26, 0.015, HORN);
      if (i % 8 === 0) flame(k, x, y, z + 0.02, 0.4, PINK, 1.8);
    },
    gate: () => {
      gate(c, 1.08, 1.4, false);
      onFront(k, f, 0.36);
      plaque(k, 0, 2.02, 0.27, 'swords', 'diamond', TONE.cloth, GILT, c.dim);
    },
  });
}

export function draw(c: Ctx): void {
  switch (c.b.purpose) {
    case 'palace': return palace(c);
    case 'temple': return temple(c);
    case 'market': return market(c);
    case 'arena': return pit(c);
    default: return common(c);
  }
}
export const HEIGHT = { palace: 11, temple: 6.4, arena: 4, hall: 7.4, home: 5.2 };
void [mixRgb, slates];
