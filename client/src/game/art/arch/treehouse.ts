/** Elves: rooms grown into living trunks. Round pods with roofs of overlapping leaves, ring platforms, lanterns on branches. */
import { arena, dress, goods, GOODS, sign, type Ctx, type Tone } from './common';
import {
  basin, brazier, css, dabs, darker, fp, gateway, halo, hang, lathe, leaves, lighter, limb, lit, mixRgb, onFront, onRound, pane, plaque, radiusAt, ribs, ring, spark, trunk, vary, yard,
  type Kit, type RGB, type V3,
} from './parts';

const BARK: RGB[] = [[126, 96, 70], [150, 138, 120], [118, 88, 74], [138, 108, 72]];
const LEAF: RGB[] = [[96, 142, 62], [70, 140, 104], [150, 156, 66], [112, 150, 74]];
const PALE: RGB = [214, 200, 166];
const SILVER: RGB = [196, 214, 206];

export const TONE: Tone = {
  wall: [168, 138, 98], trim: [226, 200, 122], wood: [142, 106, 70], metal: [150, 160, 150], cloth: [58, 116, 90], cloth2: [118, 84, 142], roof: LEAF[0], light: [255, 220, 138], fire: [150, 240, 190], sign: 'leaf',
};

/** Roof of big overlapping leaves; tips bend outward. */
function leafRoof(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB, tip = true): void {
  const prof: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    prof.push([r * (1 - t) ** 0.8 * (1 + 0.1 * Math.cos(t * 5)), z + h * t ** 1.12]);
  }
  lathe(k, x, y, prof, darker(col, 0.35));
  k.screen();
  const { g } = k;
  const rows = Math.max(4, Math.round(h / 0.24));
  const Q = 96 * Math.SQRT1_2;
  for (let j = 0; j < rows; j++) {
    const t = j / rows;
    const zz = z + h * t ** 1.12;
    const R = radiusAt(prof, zz);
    const zu = z + h * Math.min(1, t + 1.7 / rows) ** 1.12;
    const Ru = radiusAt(prof, zu);
    const n = Math.max(5, Math.round(R * 9));
    const order = Array.from({ length: n }, (_, i) => -Math.PI * 0.08 + ((i + (j % 2) * 0.5) / n) * Math.PI * 1.16).sort((a, b) => Math.abs(b - Math.PI / 2) - Math.abs(a - Math.PI / 2));
    for (const a of order) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const X0 = k.px(x, y) - c * Ru * Q;
      const Y0 = k.py(x, y, zu) + s * Ru * Q * 0.5;
      const out = j === 0 ? 1.12 : 1.04;
      const X1 = k.px(x, y) - c * R * Q * out;
      const Y1 = k.py(x, y, zz) + s * R * Q * 0.5 * out + 3;
      const w = ((R * Math.PI * Q) / n) * (0.55 + 0.45 * Math.max(0, s)) * 0.8;
      const cc = lit(vary(k, col, 0.13), 0.24 * c + 0.12 * s - 0.08 + t * 0.12);
      const nx = -(Y1 - Y0);
      const ny = X1 - X0;
      const l = Math.hypot(nx, ny) || 1;
      const leaf = (q: number): void => {
        g.beginPath();
        g.moveTo(X0, Y0);
        g.quadraticCurveTo((X0 * 0.4 + X1 * 0.6) + (nx / l) * w * q, (Y0 * 0.4 + Y1 * 0.6) + (ny / l) * w * q, X1, Y1);
        g.quadraticCurveTo((X0 * 0.4 + X1 * 0.6) - (nx / l) * w * q, (Y0 * 0.4 + Y1 * 0.6) - (ny / l) * w * q, X0, Y0);
      };
      leaf(1.12);
      g.fillStyle = css(darker(col, 0.62), 0.8);
      g.fill();
      leaf(0.98);
      g.fillStyle = css(cc);
      g.fill();
      g.strokeStyle = css(lit(cc, 0.3), 0.75);
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(X0, Y0);
      g.lineTo(X1, Y1);
      g.stroke();
    }
  }
  if (tip) {
    limb(k, [[x, y, z + h - 0.1], [x + 0.03, y - 0.03, z + h + 0.18], [x + 0.14, y - 0.14, z + h + 0.34]], 0.1, 0.02, darker(col, 0.2));
  }
}

/** Round wooden room with carved band and windows; angles for the windows. */
function pod(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB, o: { win?: number[]; leaf: RGB; roofH?: number; arch?: boolean; base?: boolean }): void {
  if (o.base) lathe(k, x, y, [[r * 0.3, z - r * 0.75], [r * 0.62, z - r * 0.45], [r * 0.95, z - 0.08], [r * 1.06, z]], darker(col, 0.22));
  const prof: [number, number][] = [[r * 0.94, z], [r * 1.02, z + h * 0.35], [r * 1.02, z + h * 0.65], [r * 0.95, z + h]];
  lathe(k, x, y, prof, col);
  ribs(k, x, y, prof, Math.round(r * 22), css(darker(col, 0.5), 0.5), 0.014);
  dabs(k, x, y, prof, Math.round(r * h * 60), (g, X, Y, l, sq) => {
    g.fillStyle = css(lit(col, l + (k.r() - 0.4) * 0.5), 0.4);
    g.fillRect(X, Y - 8, 2.4 * sq, 6 + k.r() * 12);
  });
  ring(k, x, y, r * 1.0, z + 0.1, css(darker(col, 0.4)), 0.07);
  ring(k, x, y, r * 0.99, z + h - 0.12, css(PALE), 0.055);
  ring(k, x, y, r * 0.995, z + h - 0.2, css([220, 184, 96]), 0.018);
  for (const a of o.win ?? []) {
    const dim = onRound(k, x, y, r * 1.02, a, 0);
    const w = Math.min(0.42, r * 0.5);
    pane(k, 0, z + h * 0.26, w, h * (o.arch ? 0.6 : 0.46), { shape: o.arch ? 'point' : 'oval', frame: PALE, bars: o.arch ? 'lead' : 'cross', dim, lit: k.r() < 0.85 });
  }
  k.screen();
  leafRoof(k, x, y, r * 1.27, z + h - 0.1, o.roofH ?? r * 1.15, o.leaf);
}

/** Round platform around a trunk; back = the part behind the trunk is painted first. */
function deck(k: Kit, x: number, y: number, r: number, z: number, col: RGB): void {
  lathe(k, x, y, [[r * 0.45, z - 0.42], [r * 0.9, z - 0.12], [r, z - 0.08], [r, z]], darker(col, 0.15), { top: lit(col, 0.12) });
  ribs(k, x, y, [[r * 0.45, z - 0.42], [r * 0.9, z - 0.12]], 14, css(darker(col, 0.6), 0.6), 0.03);
  k.flat(z);
  const { g } = k;
  g.strokeStyle = css(darker(col, 0.45), 0.55);
  g.lineWidth = 0.016;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.stroke();
  }
}
function rail(k: Kit, x: number, y: number, r: number, z: number, front: boolean, gap: number[] = []): void {
  const n = Math.max(14, Math.round(r * 16));
  const { g } = k;
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 4 + (front ? -Math.PI / 2 : Math.PI / 2) + ((i + 0.5) / n) * Math.PI;
    if (gap.some((q) => Math.abs(q - a) < 0.35)) continue;
    const [px, py] = [x + Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97];
    k.line([px, py, z], [px, py, z + 0.32], css(lit(PALE, i % 2 ? -0.12 : 0)), 0.026);
  }
  k.screen();
  g.strokeStyle = css(PALE);
  g.lineWidth = 0.045 * 96;
  g.beginPath();
  g.ellipse(k.px(x, y), k.py(x, y, z + 0.33), r * 0.97 * Math.SQRT1_2 * 96, r * 0.97 * Math.SQRT1_2 * 48, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
  g.stroke();
}

/** Two bent living branches meeting over the door, with a lantern in the middle. */
function arch(c: Ctx, h: number, w: number, d: number, col: RGB, s = 1): void {
  const { k, f } = c;
  const p = (u: number, z: number): V3 => [...fp(f, u, d), z];
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    limb(k, [p(q * w * 1.1, 0), p(q * w * 1.02, h * 0.45), p(q * w * 0.7, h * 0.86), p(q * 0.06, h * 1.04), p(-q * w * 0.35, h * 1.2)], 0.17 * s, 0.03, col);
    leaves(k, ...fp(f, q * w * 0.95, d), h * 0.96, 0.26 * s, 0.3 * s, LEAF[c.v % 4], { lumps: 4 });
  }
  hang(k, ...fp(f, 0, d), h * 1.02, 0.1, c.t.light, [214, 184, 104], 1.15 * s, 2.4);
}

function entry(c: Ctx, w = 0.8, h = 1.32, d = 0.02, z = 0.06): void {
  onFront(c.k, c.f, d);
  gateway(c.k, 0, z, w, h, { shape: 'oval', col: [128, 88, 56], frame: PALE, kind: w > 1 ? 'double' : 'round', dim: c.dim });
}

const vines = (k: Kit, x: number, y: number, r: number, z: number, col: RGB, n: number): void => {
  k.screen();
  const { g } = k;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.02 + 0.96 * k.r()) - Math.PI / 4 + 0.1;
    const X = k.px(x + Math.cos(a) * r, y + Math.sin(a) * r);
    let Y = k.py(x + Math.cos(a) * r, y + Math.sin(a) * r, z);
    const m = 5 + Math.floor(k.r() * 9);
    for (let j = 0; j < m; j++) {
      g.fillStyle = css(vary(k, col, 0.3));
      g.beginPath();
      g.ellipse(X + Math.sin(j) * 1.6, Y, 2.8 - j * 0.12, 2, j, 0, 7);
      g.fill();
      Y += 4.4;
    }
  }
};

function home(c: Ctx): void {
  const { k, f, v } = c;
  const bk = BARK[v % 4];
  const lf = LEAF[v % 4];
  const r = Math.min(c.W, c.D) * 0.27;
  const [x, y] = fp(f, 0, -r * 1.02);
  yard(k, [96, 104, 58], 0.45, 0.3);
  if (v % 2 === 0) {
    // hollow trunk under one great leaf cap, a small pod on a branch
    const up = v === 2 ? 0.35 : 0;
    trunk(k, x, y, r, 1.95 + up, r * 0.92, bk);
    entry(c);
    onRound(k, x, y, r * 0.98, 0.35);
    pane(k, 0, 1.02, 0.34, 0.42, { shape: 'circle', frame: PALE, bars: 'spokes', lit: true, dim: 0.2 });
    leafRoof(k, x, y, r * 1.75, 1.72 + up, r * 1.7, lf);
    vines(k, x, y, r * 1.7, 1.75 + up, lighter(lf, 0.1), 12);
    const [sx, sy] = [Math.min(c.W - 0.8, x + r * 1.5), Math.max(0.8, y - r * 0.35)];
    if (c.W > 4.4) pod(k, sx, sy, 0.5, 1.5, 0.75, mixRgb(bk, PALE, 0.35), { win: [0.9], leaf: LEAF[(v + 1) % 4], base: true });
    hang(k, ...fp(f, 0.75, 0.2), 1.6 + up, 0.25, c.t.light, [214, 184, 104]);
  } else {
    // tall tree with a room in the crown
    limb(k, [[x, y, 1.9], [x - r * 1.2, y - 0.1, 2.7], [x - r * 1.5, y, 3.3]], 0.3, 0.1, bk);
    trunk(k, x, y, r * 0.92, 2.2, r * 0.62, bk);
    entry(c);
    leaves(k, x - r * 0.9, y - r * 0.9, 3.75, r * 1.7, 1.7, lf, { flowers: v === 3 ? [240, 214, 150] : undefined });
    deck(k, x, y, r * 1.32, 2.12, mixRgb(bk, PALE, 0.25));
    rail(k, x, y, r * 1.32, 2.12, false);
    pod(k, x, y, r * 0.86, 2.14, 0.95, mixRgb(bk, PALE, 0.4), { win: [Math.PI / 2 - 0.1, 0.25], leaf: lf });
    rail(k, x, y, r * 1.32, 2.12, true);
    vines(k, x, y, r * 1.3, 2.05, lf, 9);
    leaves(k, x + r * 1.25, y - r * 0.4, 3.2, r * 0.75, 0.8, lf);
    hang(k, x + r * 0.95, y + r * 0.85, 2.06, 0.2, c.t.light, [214, 184, 104]);
  }
  sign(c, -0.86, 1.25, 0.25, 0.25);
  dress(c);
}

/** Big round hall grown around a tree, with smaller rooms beside it on wide ground. */
function hall(c: Ctx, o: { h?: number; col?: RGB; crown?: boolean } = {}): void {
  const { k, f, v, W, D } = c;
  const bk = BARK[(v + 1) % 4];
  const lf = LEAF[(v + (c.b.purpose === 'library' ? 1 : c.b.purpose === 'inn' ? 2 : 0)) % 4];
  const r = Math.min(W * 0.36, (D - 0.7) * 0.5, 2.3);
  const h = o.h ?? 1.75;
  const [x, y] = fp(f, 0, -r * 1.0);
  const col = o.col ?? mixRgb(bk, PALE, 0.42);
  yard(k, [96, 104, 58], 0.45, 0.25);
  // side rooms (behind the big one when they lie north or west)
  const side = (sx: number, sy: number, i: number): void => {
    const q = Math.min(0.95, r * 0.55);
    const zz = i ? 0.9 : 0.02;
    if (zz > 0.5) trunk(k, sx, sy, q * 0.5, zz + 0.2, q * 0.42, bk, 5);
    pod(k, sx, sy, q, zz, 1.15, mixRgb(col, bk, 0.25), { win: [Math.PI / 2, 0.45], leaf: LEAF[(v + 1 + i) % 4], base: zz > 0.5 });
  };
  const spots: [number, number][] = [];
  if (f.side === 'S') {
    if (x - r > 1) spots.push([(x - r) * 0.62 + 0.1, D * 0.52]);
    if (W - x - r > 1) spots.push([W - (W - x - r) * 0.62 - 0.1, D * 0.4]);
  } else {
    if (y - r > 1) spots.push([W * 0.45, (y - r) * 0.62 + 0.1]);
    if (D - y - r > 1) spots.push([W * 0.45, D - (D - y - r) * 0.62 - 0.1]);
  }
  const before = spots.filter(([a, b]) => a + b < x + y);
  before.forEach(([a, b], i) => side(a, b, i));
  // the tree behind and through the roof
  if (o.crown !== false) {
    const [tx, ty] = [x - r * 0.35, y - r * 0.35];
    trunk(k, tx, ty, r * 0.42, h + r * 1.1, r * 0.24, bk, 0);
    leaves(k, tx + r * 0.7, ty - r * 0.7, h + r * 1.2, r * 0.75, r * 0.7, darker(lf, 0.08));
    leaves(k, tx - r * 0.7, ty + r * 0.45, h + r * 1.3, r * 0.7, r * 0.65, darker(lf, 0.05));
    leaves(k, tx - 0.2, ty - 0.2, h + r * 1.6, r * 1.15, r * 1.05, lf, { flowers: c.b.purpose === 'inn' || c.b.purpose === 'theatre' ? [236, 170, 190] : undefined });
  }
  const win = f.side === 'S' ? [Math.PI * 0.86, Math.PI * 0.17, -0.05] : [Math.PI * 0.62, Math.PI * 0.42, Math.PI * 0.86];
  pod(k, x, y, r, 0.02, h, col, { win, leaf: lf, roofH: r * 1.02, arch: true });
  const p = c.b.purpose;
  if (p === 'inn' || p === 'townhall' || p === 'theatre') {
    // balcony room above
    deck(k, x, y, r * 0.86, h + r * 0.42, [176, 150, 112]);
    rail(k, x, y, r * 0.86, h + r * 0.42, false);
    pod(k, x, y, r * 0.58, h + r * 0.42, 1, mixRgb(col, PALE, 0.3), { win: [Math.PI * 0.7, Math.PI * 0.4, 0.2], leaf: lighter(lf, 0.08), roofH: r * 0.75, arch: true });
    rail(k, x, y, r * 0.86, h + r * 0.42, true);
    for (const a of [0.15, 0.45, 0.8]) hang(k, x + Math.cos(a * Math.PI) * r * 0.86, y + Math.sin(a * Math.PI) * r * 0.86, h + r * 0.4, 0.14, p === 'theatre' ? [255, 170, 190] : c.t.light, [214, 184, 104], 1.2);
  } else if (p === 'library') {
    pod(k, x, y, r * 0.52, h + r * 0.5, 1.7, PALE, { win: [Math.PI * 0.72, Math.PI * 0.5, Math.PI * 0.28], leaf: lighter(lf, 0.1), roofH: r * 0.8, arch: true });
  } else if (p !== 'storage') {
    // light well: small lantern room on top
    pod(k, x, y, r * 0.3, 0.02 + h + r * 0.72, 0.42, PALE, { win: [Math.PI / 2, 0.2], leaf: lighter(lf, 0.1), roofH: r * 0.38 });
  }
  entry(c, c.b.purpose === 'house' ? 0.8 : 1.05, 1.4);
  arch(c, 1.75, 0.72, 0.34, bk);
  spots.filter(([a, b]) => a + b >= x + y).forEach(([a, b], i) => side(a, b, i));
  sign(c, 0, 1.98, 0.32, 0.4);
  dress(c, { gap: 1 });
}

function market(c: Ctx): void {
  const { k, W, D, v, f } = c;
  yard(k, [128, 112, 74], 0.6, 0.15);
  // three leaf canopies on bent posts over tables
  const n = Math.max(2, Math.round((f.side === 'S' ? W : D) / 2.7));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const [x, y] = f.side === 'S' ? [W * t, D * 0.42] : [W * 0.42, D * t];
    const r = Math.min(1.45, (f.side === 'S' ? W : D) / n / 2);
    const h = 1.7 + (i % 2) * 0.35;
    const bk = BARK[(v + i) % 4];
    trunk(k, x - 0.35, y - 0.35, 0.2, h + 0.3, 0.13, bk, 5);
    k.box(x - r * 0.7, y - 0.1, x + r * 0.62, y + 0.5, 0, 0.5, TONE.wood);
    goods(k, x - r * 0.6, y, x + r * 0.55, y + 0.42, 0.5, GOODS[(i + v) % 5], 34);
    leafRoof(k, x, y, r * 1.18, h, 1.05, LEAF[(v + i) % 4]);
    hang(k, x + r * 0.55, y + r * 0.55, h, 0.18, c.t.light, [214, 184, 104]);
    hang(k, x - r * 0.75, y + r * 0.45, h + 0.05, 0.12, [170, 240, 200], [214, 184, 104], 0.9, 1.4);
  }
  arch(c, 1.95, 0.8, -0.05, BARK[v % 4], 1.2);
  sign(c, 0, 1.55, 0.3, 0.05);
  dress(c, { gap: 1 });
}

function temple(c: Ctx): void {
  const { k, f, W, D, v } = c;
  const r = Math.min(W * 0.36, (D - 0.7) * 0.44);
  const [x, y] = fp(f, 0, -r - 0.1);
  const white: RGB = [216, 212, 196];
  const lf: RGB = LEAF[1];
  yard(k, [104, 124, 78], 0.5, 0.15);
  lathe(k, x, y, [[r * 1.22, 0], [r * 1.22, 0.14], [r * 1.12, 0.14], [r * 1.12, 0.26]], [196, 192, 176], { top: [210, 206, 188] });
  const posts = 8;
  const bough = (i: number): void => {
    const a = (i / posts) * Math.PI * 2 + 0.2;
    const q = (d: number, z: number): V3 => [x + Math.cos(a) * r * d, y + Math.sin(a) * r * d, z];
    limb(k, [q(1.12, 0.2), q(1.24, 1.3), q(1.02, 2.7), q(0.42, 3.8), q(0.08, 4.5)], 0.24, 0.07, white);
    leaves(k, ...(q(1.02, 2.75) as [number, number, number]), 0.42, 0.42, lf, { lumps: 5, flowers: [250, 240, 200] });
  };
  const back = Array.from({ length: posts }, (_, i) => i).filter((i) => Math.cos((i / posts) * Math.PI * 2 + 0.2 - Math.PI / 4) < 0);
  back.forEach(bough);
  pod(k, x, y, r * 0.78, 0.26, 2.05, [206, 192, 160], { win: [Math.PI * 0.92, Math.PI * 0.66, Math.PI * 0.34, Math.PI * 0.08], leaf: lf, roofH: 1.35, arch: true });
  for (const a of [Math.PI * 0.79, Math.PI * 0.21]) {
    onRound(k, x, y, r * 0.8, a);
    pane(k, 0, 0.75, 0.3, 1.25, { shape: 'point', frame: [226, 200, 122], stain: [[120, 210, 150], [240, 220, 130], [110, 180, 220]], bars: 'none', lit: true });
  }
  for (let i = 0; i < posts; i++) if (!back.includes(i)) bough(i);
  // seed of light where the boughs meet
  lathe(k, x, y, [[0.05, 4.45], [0.2, 4.7], [0.22, 4.9], [0.1, 5.2], [0, 5.35]], [240, 252, 214], { shine: 0.6 });
  halo(k, x, y, 4.85, 1, [214, 255, 190], 1);
  k.lamps.push({ x, y, r: 4, rgb: [190, 255, 180] });
  onFront(k, f, -0.02);
  gateway(k, 0, 0.1, 1.1, 1.75, { shape: 'point', col: [150, 118, 78], frame: [226, 200, 122], kind: 'double', dim: c.dim, t: 0.14 });
  arch(c, 2.1, 0.86, 0.22, white, 1.15);
  sign(c, 0, 2.05, 0.26, 0.2);
  dress(c, { gap: 1.1 });
}

function forge(c: Ctx): void {
  const { k, f, W, D, v } = c;
  hall({ ...c, W, D }, { crown: false, col: [172, 160, 138] });
  // kiln of white clay beside the hall
  const r0 = Math.min(W * 0.36, (D - 0.7) * 0.5, 2.3);
  const [x, y] = f.side === 'S' ? [f.c + r0 + 0.75 < W - 0.4 ? f.c + r0 + 0.72 : f.c - r0 - 0.72, D * 0.62] : [W * 0.66, f.c + r0 + 0.72 < D - 0.4 ? f.c + r0 + 0.72 : f.c - r0 - 0.72];
  lathe(k, x, y, [[0.62, 0], [0.66, 0.4], [0.55, 0.95], [0.3, 1.5], [0.2, 2.5], [0.25, 2.62]], [200, 186, 160], { top: [40, 30, 28] });
  ring(k, x, y, 0.64, 0.55, css([226, 200, 122]), 0.04);
  k.smoke.push([x, y, 2.7]);
  onRound(k, x, y, 0.66, Math.PI * 0.42);
  gateway(k, 0, 0.16, 0.5, 0.56, { shape: 'round', col: [60, 50, 46], frame: [150, 120, 90], kind: 'veil', rgb: [255, 150, 60] });
  k.lamps.push({ x: x + 0.3, y: y + 0.7, r: 2.6, rgb: [255, 160, 80] });
  void v;
}

function palace(c: Ctx): void {
  const { k, f, W, D } = c;
  const bk: RGB = [150, 132, 108];
  const lf: RGB = [92, 150, 84];
  const gold: RGB = [232, 200, 110];
  yard(k, [112, 124, 78], 0.55, 0.1);
  // the Mother Tree
  const [cx, cy] = f.side === 'S' ? [f.c, D * 0.36] : [W * 0.36, f.c];
  const R = Math.min(W, D) * 0.2;
  leaves(k, cx - 1.4, cy - 1.4, 7.1, 3.1, 2.4, darker(lf, 0.12), {});
  leaves(k, cx + 1.7, cy - 1.7, 6.9, 2.4, 2.1, darker(lf, 0.08), {});
  leaves(k, cx - 2, cy + 0.6, 6.5, 2.1, 1.8, lf, {});
  trunk(k, cx, cy, R, 6.4, R * 0.55, bk, 9);
  limb(k, [[cx, cy, 4.9], [cx + 1, cy - 1.2, 6], [cx + 1.7, cy - 2, 6.6]], 0.6, 0.2, bk);
  limb(k, [[cx, cy, 4.6], [cx - 1.2, cy + 0.6, 5.7], [cx - 2.1, cy + 1, 6.3]], 0.55, 0.2, bk);
  leaves(k, cx + 0.2, cy + 0.2, 7.5, 2.7, 2.2, lighter(lf, 0.06), { glow: [255, 236, 160] });
  // throne room high in the trunk
  deck(k, cx, cy, R * 2.05, 3.5, [176, 150, 112]);
  rail(k, cx, cy, R * 2.05, 3.5, false);
  pod(k, cx, cy, R * 1.28, 3.52, 1.25, [206, 184, 142], { win: [Math.PI * 0.75, Math.PI / 2, Math.PI * 0.25, 0], leaf: lf, roofH: 1.3, arch: true });
  rail(k, cx, cy, R * 2.05, 3.5, true);
  vines(k, cx, cy, R * 2, 3.4, lf, 26);
  // two raised side halls on trunks of their own, tied to the tree by bridges
  const wing = (x: number, y: number, z: number, i: number): void => {
    trunk(k, x, y, 0.62, z + 0.1, 0.5, bk, 6);
    // bridge
    const p = (t: number, off: number, up: number): V3 => {
      const [ax, ay, az] = [x, y, z + 0.02];
      const [bx, by, bz] = [cx + (x - cx) * 0.3, cy + (y - cy) * 0.3, 3.45];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      return [ax + (bx - ax) * t - ((by - ay) / l) * off, ay + (by - ay) * t + ((bx - ax) / l) * off, az + (bz - az) * t - Math.sin(t * Math.PI) * 0.22 + up];
    };
    for (let j = 0; j < 14; j++) k.poly([p(j / 14, -0.22, 0), p(j / 14, 0.22, 0), p((j + 0.8) / 14, 0.22, 0), p((j + 0.8) / 14, -0.22, 0)], css(vary(k, [170, 140, 98], 0.12)));
    for (const s of [-0.22, 0.22]) for (let j = 0; j < 14; j++) k.line(p(j / 14, s, 0.3), p((j + 1) / 14, s, 0.3), css(gold), 0.03);
    deck(k, x, y, 1.5, z, [176, 150, 112]);
    rail(k, x, y, 1.5, z, false);
    pod(k, x, y, 0.98, z + 0.02, 1.15, [214, 194, 154], { win: [Math.PI * 0.68, Math.PI * 0.3], leaf: LEAF[(i + 1) % 4], roofH: 1.35, arch: true });
    rail(k, x, y, 1.5, z, true);
    vines(k, x, y, 1.48, z - 0.05, lf, 12);
    hang(k, x + 1, y + 1, z - 0.05, 0.3, c.t.light, gold);
  };
  const ws: [number, number][] = f.side === 'S' ? [[1.75, D * 0.42], [W - 1.75, D * 0.3]] : [[W * 0.42, 1.75], [W * 0.3, D - 1.75]];
  ws.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  const late = ws.filter(([a, b]) => a + b > cx + cy + 1);
  ws.filter((w) => !late.includes(w)).forEach(([a, b], i) => wing(a, b, 1.9 + i * 0.4, i));
  late.forEach(([a, b], i) => wing(a, b, 1.7, i + 1));
  // the great front hall at the roots
  const r = 1.75;
  const [hx, hy] = fp(f, 0, -r);
  pod(k, hx, hy, r, 0.02, 1.7, [206, 184, 142], { win: f.side === 'S' ? [Math.PI * 0.84, Math.PI * 0.16, -0.05] : [Math.PI * 0.6, Math.PI * 0.42, Math.PI * 0.85], leaf: lf, roofH: 1.35, arch: true });
  for (const u of f.side === 'S' ? [-1.7, 1.7] : [1.7, -1.7]) {
    const [px, py] = fp(f, u, 0.02);
    trunk(k, px, py, 0.17, 2.3, 0.1, [196, 188, 168], 4);
    lathe(k, px, py, [[0.06, 2.3], [0.17, 2.5], [0.17, 2.66], [0, 2.95]], [250, 240, 196], { shine: 0.4 });
    halo(k, px, py, 2.6, 0.55, [255, 236, 160], 1);
    k.lamps.push({ x: px, y: py, r: 2.6, rgb: [255, 232, 160] });
  }
  onFront(k, f, 0.02);
  gateway(k, 0, 0.12, 1.25, 1.75, { shape: 'point', col: [158, 122, 80], frame: gold, kind: 'double', dim: c.dim, t: 0.15 });
  arch(c, 2.35, 1.02, 0.26, [196, 188, 168], 1.35);
  onFront(k, f, 0.28);
  plaque(k, 0, 2.45, 0.34, 'crown', 'leaf', [58, 96, 66], gold, c.dim * 0.6);
  // moon pool in the corner of the court
  const [qx, qy] = f.side === 'S' ? [W - 1.5, D - 1.35] : [W - 1.35, D - 1.5];
  basin(k, qx, qy, 0.95, 0, 0.26, [206, 200, 178], [96, 176, 190], [150, 230, 240]);
  lathe(k, qx, qy, [[0.2, 0.2], [0.09, 0.4], [0.08, 0.8], [0.36, 1.02]], [214, 208, 188], { top: [130, 206, 214] });
  halo(k, qx, qy, 1.05, 0.5, [170, 240, 250], 0.8);
  for (const [a, b] of [[-1.15, 0.5], [0.3, -1.15], [1, 0.95]]) leaves(k, qx + a, qy + b, 0.3, 0.42, 0.5, LEAF[1], { flowers: [236, 180, 210], lumps: 5 });
  dress(c, { gap: 1.25 });
}

function ringArena(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.5, sand: [150, 142, 92],
    wallPaint: (w, h) => {
      const { g } = k;
      g.fillStyle = css([140, 112, 78]);
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 0.13) {
        g.fillStyle = css(vary(k, [150, 120, 84], 0.2));
        g.fillRect(x, 0, 0.115, h);
      }
      g.fillStyle = css(PALE);
      g.fillRect(0, h * 0.8, w, 0.05);
      g.fillStyle = css(vary(k, LEAF[0], 0.1));
      for (let i = 0; i < 16; i++) {
        g.beginPath();
        g.ellipse(k.r() * w, h - k.r() * k.r() * h * 0.7, 0.05, 0.04, 0, 0, 7);
        g.fill();
      }
    },
    post: (x, y, z, i) => {
      limb(k, [[x, y, z - 0.2], [x, y, z + 0.6], [x + 0.06, y - 0.06, z + 1]], 0.16, 0.06, BARK[1]);
      leaves(k, x, y, z + 1.15, 0.52, 0.6, LEAF[i % 4], { lumps: 6 });
      hang(k, x + 0.2, y + 0.2, z + 0.85, 0.1, TONE.light, [214, 184, 104], 0.8, 1.6);
    },
    gate: () => {
      entry(c, 1.2, 1.5, 0.02);
      arch(c, 1.95, 0.85, 0.2, BARK[1], 1.2);
      onFront(k, f, 0.24);
      plaque(k, 0, 2.05, 0.28, 'swords', 'leaf', [58, 96, 66], TONE.trim, c.dim);
    },
  });
}

export function draw(c: Ctx): void {
  switch (c.b.purpose) {
    case 'palace': return palace(c);
    case 'temple': return temple(c);
    case 'market': return market(c);
    case 'arena': return ringArena(c);
    case 'forge_hall': return forge(c);
    case 'house': case 'shop': case 'clinic': case 'alchemist': case 'workshop': case 'cabin': case 'tent': return home(c);
    default: return hall(c, { crown: c.b.purpose !== 'storage' && c.b.purpose !== 'library' });
  }
}
export const HEIGHT = { palace: 9.4, temple: 6, arena: 4, hall: 6.4, home: 5 };
void [basin, brazier, spark, lighter, SILVER];
