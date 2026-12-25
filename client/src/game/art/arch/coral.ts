/** Atlanteans: white shell-stone domes, spiral shell towers, scallops over the gates, living coral, pearls and rising bubbles. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { fair, lobes, plinth, statue, type Lobe } from './mass';
import {
  basin, brazier, cloth, column, css, dabs, darker, domeProfile, finial, fp, gateway, halo, hang, lathe, lighter, limb, lit, mixRgb, onFront, onRound, pane, plaque, radiusAt, ribs, ring, shade, slab, spark, steps, vary, yard,
  type Kit, type RGB, type V3,
} from './parts';

const SHELL: RGB[] = [[236, 226, 214], [222, 230, 226], [240, 216, 204], [214, 224, 236]];
const REEF: RGB[] = [[232, 104, 92], [240, 148, 88], [208, 92, 142], [236, 176, 112]];
const ROOF: RGB[] = [[236, 138, 124], [74, 160, 172], [222, 116, 150], [98, 134, 192]];
const GOLDEN: RGB = [236, 204, 124];
const PEARL: RGB = [242, 236, 238];
const TEAL: RGB = [42, 132, 146];
const LIGHT: RGB = [126, 236, 240];

export const TONE: Tone = {
  wall: SHELL[0], trim: GOLDEN, wood: [104, 134, 138], metal: [128, 176, 172], cloth: [30, 104, 146], cloth2: [206, 86, 106], roof: ROOF[0], light: LIGHT, fire: [110, 246, 226], sign: 'shell',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- pieces

/** Iridescent ball. */
function pearl(k: Kit, x: number, y: number, z: number, r: number, light = 0): void {
  const p: [number, number][] = [];
  for (let i = 0; i <= 22; i++) {
    const a = (i / 22) * Math.PI;
    p.push([r * Math.sin(a), z + r * 0.86 * (1 - Math.cos(a))]);
  }
  lathe(k, x, y, p, PEARL, { shine: 0.9, tint: (t) => mixRgb(mixRgb([150, 186, 214], [244, 206, 220], t), PEARL, 0.45), lift: 0.05 });
  halo(k, x, y, z + r, r * 3.2, [196, 236, 255], 0.75);
  if (light) k.lamps.push({ x, y, r: light, rgb: [170, 230, 255] });
}

/** Air bubbles rising from a point. */
function bubbles(k: Kit, x: number, y: number, z: number, n: number, h = 1.2): void {
  k.screen();
  const { g } = k;
  for (let i = 0; i < n; i++) {
    const t = (i + k.r() * 0.6) / n;
    const X = k.px(x, y) + Math.sin(i * 2.4) * (4 + t * 13);
    const Y = k.py(x, y, z + t * h);
    const r = 2.2 + k.r() * 4.4 * (0.4 + t);
    g.fillStyle = 'rgba(190,238,248,0.22)';
    g.strokeStyle = 'rgba(226,250,255,0.8)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(X, Y, r, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(X - r * 0.35, Y - r * 0.4, r * 0.24, 0, 7);
    g.fill();
  }
}

/** Branching coral with round pale tips. */
function reef(k: Kit, x: number, y: number, z: number, h: number, col: RGB, w = 0.12): void {
  const tips: V3[] = [];
  const grow = (p: V3, a: number, l: number, t: number, d: number): void => {
    // spread across the screen (north-east to south-west), so the fan is seen from the front
    const e: V3 = [p[0] + Math.sin(a) * l * 0.62, p[1] - Math.sin(a) * l * 0.62, p[2] + Math.cos(a) * l];
    const m: V3 = [(p[0] + e[0]) / 2 + Math.sin(a) * l * 0.08, (p[1] + e[1]) / 2 - Math.sin(a) * l * 0.08, (p[2] + e[2]) / 2 - l * 0.02];
    limb(k, [p, m, e], t, t * 0.72, lit(col, (2 - d) * 0.06));
    if (d <= 0) {
      tips.push(e);
      return;
    }
    const n = d > 1 ? 3 : 2;
    for (let i = 0; i < n; i++) grow(e, a * 0.6 + (i - (n - 1) / 2) * (0.75 + k.r() * 0.25), l * (0.62 + k.r() * 0.16), t * 0.7, d - 1);
  };
  shade(k, x, y, z + 0.01, h * 0.3, 0.35);
  for (const a of [-0.55, 0.6, 0.02]) grow([x, y, z], a, h * 0.42, w, h > 0.8 ? 2 : 1);
  k.screen();
  for (const e of tips) {
    k.g.fillStyle = css(lit(col, 0.5));
    k.g.beginPath();
    k.g.arc(k.px(e[0], e[1]), k.py(...e), Math.max(2, w * 34), 0, 7);
    k.g.fill();
    spark(k, k.px(e[0], e[1]), k.py(...e), 7, lit(col, 0.3), 0.35);
  }
}

/** Waving weed at the foot of a wall. */
function weed(k: Kit, x: number, y: number, h: number, col: RGB = [66, 142, 104]): void {
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.07;
    const s = i % 2 ? 0.07 : -0.07;
    const q = h * (0.65 + k.r() * 0.5);
    limb(k, [[x + a, y - a, 0], [x + a + s, y - a - s, q * 0.35], [x + a - s, y - a + s, q * 0.7], [x + a + s * 0.6, y - a - s * 0.6, q]], 0.075, 0.02, vary(k, col, 0.15));
  }
}

/** Standing scallop in the current plane: hinge at (u, v), s = height. */
function scallop(k: Kit, u: number, v: number, s: number, col: RGB, dim = 0, wide = 1): void {
  const { g } = k;
  const n = 9;
  const a0 = Math.PI * 0.06;
  const A = (i: number): number => a0 + ((Math.PI - a0 * 2) * i) / n;
  const P = (a: number, r: number): [number, number] => [u + Math.cos(a) * r * wide * (0.62 + 0.38 * Math.sin(a) ** 0.6), v + Math.sin(a) * r + s * 0.06];
  const path = (r: number): void => {
    g.beginPath();
    g.moveTo(u - s * 0.2 * wide, v);
    g.lineTo(u + s * 0.2 * wide, v);
    g.lineTo(...P(A(0), r));
    for (let i = 0; i < n; i++) {
      const m = (A(i) + A(i + 1)) / 2;
      const [qx, qy] = P(m, r * 1.1);
      g.quadraticCurveTo(qx, qy, ...P(A(i + 1), r));
    }
    g.closePath();
  };
  path(s * 0.97);
  g.fillStyle = css(darker(col, 0.55));
  g.fill();
  path(s * 0.93);
  const gr = g.createRadialGradient(u, v, s * 0.1, u, v, s);
  gr.addColorStop(0, css(lit(col, 0.5)));
  gr.addColorStop(0.55, css(col));
  gr.addColorStop(0.82, css(lit(col, 0.18)));
  gr.addColorStop(1, css(lit(col, 0.5)));
  g.fillStyle = gr;
  g.fill();
  g.save();
  path(s * 0.93);
  g.clip();
  for (let i = 0; i <= n; i++) {
    g.strokeStyle = css(darker(col, 0.42), 0.75);
    g.lineWidth = 0.022;
    g.beginPath();
    g.moveTo(u, v);
    g.lineTo(...P(A(i), s));
    g.stroke();
    if (i === n) break;
    g.strokeStyle = css(lit(col, 0.55), 0.55);
    g.lineWidth = 0.035;
    g.beginPath();
    g.moveTo(...P((A(i) * 0.62 + A(i + 1) * 0.38), s * 0.3));
    g.lineTo(...P((A(i) * 0.62 + A(i + 1) * 0.38), s * 0.9));
    g.stroke();
  }
  g.strokeStyle = css(darker(col, 0.3), 0.4);
  g.lineWidth = 0.018;
  for (const r of [0.5, 0.72, 0.86]) {
    g.beginPath();
    for (let i = 0; i <= 24; i++) g.lineTo(...P(a0 + ((Math.PI - a0 * 2) * i) / 24, s * r));
    g.stroke();
  }
  if (dim) {
    g.fillStyle = `rgba(22,24,56,${dim})`;
    g.fillRect(u - s * 2, v - 1, s * 4, s * 3);
  }
  g.restore();
}

/** Dome like a scallop lying on its rim: deep flutes, a wavy edge. */
function shellDome(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB, tip = true): void {
  const prof = domeProfile(r, z, h, 0.06);
  lathe(k, x, y, [[r * 0.94, z - 0.06], [r * 1.06, z - 0.02], ...prof], col, { shine: 0.3 });
  const { g } = k;
  k.screen();
  const n = Math.max(12, Math.round(r * 13));
  const at = (a: number, q: number, zz: number): [number, number] => [k.px(x + Math.cos(a) * q, y + Math.sin(a) * q), k.py(x + Math.cos(a) * q, y + Math.sin(a) * q, zz)];
  const list = Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2 + 0.1).filter((a) => Math.cos(a - Math.PI / 4) > -0.3).sort((a, b) => Math.cos(a - Math.PI / 4) - Math.cos(b - Math.PI / 4));
  const w = Math.PI / n;
  for (const a of list) {
    const l = -0.32 * Math.cos(a) * 1.1 + 0.2 * Math.sin(a) - 0.02;
    // one flute: lit on its left, dark in the valley
    for (const [f0, f1, dl] of [[1, -1, -0.24], [0.8, -0.75, 0.04], [0.62, -0.1, 0.22]] as const) {
      g.fillStyle = css(lit(col, Math.max(-0.7, Math.min(0.6, l + dl))));
      g.beginPath();
      for (const [q, zz] of prof) g.lineTo(...at(a + w * f0, q, zz));
      for (let i = prof.length - 1; i >= 0; i--) g.lineTo(...at(a + w * f1, prof[i][0], prof[i][1]));
      g.fill();
    }
    // round lip at the rim
    const [X, Y] = at(a, r * 1.02, z);
    const R = r * w * 66 * Math.max(0.34, Math.abs(Math.sin(a - Math.PI / 4 + Math.PI / 2)));
    g.fillStyle = css(lit(col, l * 0.6 - 0.35));
    g.beginPath();
    g.ellipse(X + 0.8, Y + 1.8, R, 5.2, 0, 0, 7);
    g.fill();
    g.fillStyle = css(lit(col, l * 0.6 + 0.34));
    g.beginPath();
    g.ellipse(X, Y, R * 0.94, 4.6, 0, 0, 7);
    g.fill();
  }
  if (tip) pearl(k, x, y, z + h - 0.05, Math.min(0.2, r * 0.16));
}

/** Spiral shell standing on its mouth: whorls getting smaller. */
function conch(k: Kit, x: number, y: number, r: number, z: number, h: number, n: number, col: RGB, light = 0): void {
  const p: [number, number][] = [];
  const m = n * 7;
  for (let i = 0; i <= m; i++) {
    const t = i / m;
    const q = (t * n) % 1;
    // bulge of each whorl, tight at the seams; whorls get lower toward the tip
    const zz = z + h * (1 - (1 - t) ** 1.45);
    p.push([Math.max(0, r * (1 - t) ** 0.95 * (0.84 + 0.24 * Math.sin(q * Math.PI)) + 0.02 * (1 - t)), zz]);
  }
  p[m][0] = 0;
  lathe(k, x, y, p, col, { shine: 0.35, tint: (t) => mixRgb(col, lit(PEARL, 0.1), 0.15 + 0.35 * Math.sin(t * 9) ** 2 * (1 - t * 0.5)) });
  k.screen();
  const { g } = k;
  // slanting seams and flecks
  for (let i = 0; i < n; i++) {
    const at = (t: number, a: number): [number, number] => {
      const zz = z + h * (1 - (1 - t) ** 1.45);
      const q = radiusAt(p, zz);
      return [k.px(x, y) + Math.sin(a) * q * 67.9, k.py(x, y, zz) + Math.cos(a) * q * 34];
    };
    g.strokeStyle = css(darker(col, 0.55), 0.7);
    g.lineWidth = 2.6 * (1 - (i / n) * 0.6);
    g.beginPath();
    for (let j = 0; j <= 14; j++) g.lineTo(...at(Math.min(0.999, (i + 0.12 - (j / 14 - 0.5) * 0.34) / n), -1.5 + (j / 14) * 3));
    g.stroke();
    const rows = Math.max(5, Math.round(12 * (1 - i / n)));
    for (let j = 0; j < rows; j++) {
      const a = -1.35 + (j / (rows - 1)) * 2.7;
      const t = (i + 0.62 - (a / 3) * 0.34) / n;
      if (t > 0.97) continue;
      g.fillStyle = css(darker(mixRgb(col, REEF[0], 0.35), 0.18), 0.5);
      const [X, Y] = at(t, a);
      g.beginPath();
      g.ellipse(X, Y, 3.6 * (1 - t) * Math.cos(a) + 0.8, 5.5 * (1 - t) + 1, 0.3, 0, 7);
      g.fill();
    }
  }
  if (light) {
    halo(k, x, y, z + h, 0.5, LIGHT, 0.9);
    k.lamps.push({ x, y, r: light, rgb: LIGHT });
  }
}

/** Round room: base course, plastered shell-stone with a wave band, windows. */
function drum(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB, o: { win?: number[]; tall?: boolean; cols?: number } = {}): void {
  const prof: [number, number][] = [[r * 1.05, z], [r * 1.02, z + 0.2], [r, z + 0.24], [r * 0.98, z + h * 0.6], [r * 0.96, z + h - 0.1], [r * 1.02, z + h]];
  lathe(k, x, y, prof, col, { top: lit(col, 0.1) });
  dabs(k, x, y, prof, Math.round(r * h * 55), (g, X, Y, l, sq) => {
    const c = k.r();
    g.fillStyle = css(lit(c < 0.24 ? [240, 190, 176] : c < 0.44 ? [170, 208, 208] : col, l + (k.r() - 0.4) * 0.35), 0.5);
    g.beginPath();
    g.ellipse(X, Y, (1.4 + k.r() * 3) * sq, 1.2 + k.r() * 1.8, 0, 0, 7);
    g.fill();
  });
  ring(k, x, y, r * 1.02, z + 0.22, css(GOLDEN), 0.03);
  // waves under the edge
  k.screen();
  const { g } = k;
  const zz = z + h - 0.3;
  ring(k, x, y, r * 0.975, zz, css(TEAL), 0.17);
  ring(k, x, y, r * 0.98, zz + 0.12, css(GOLDEN), 0.024);
  ring(k, x, y, r * 0.98, zz - 0.12, css(GOLDEN), 0.024);
  k.screen();
  g.strokeStyle = css([196, 238, 234], 0.95);
  g.lineWidth = 1.8;
  g.beginPath();
  const n = Math.round(r * 34);
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (i / n);
    g.lineTo(k.px(x, y) - Math.cos(a) * r * 0.98 * 67.9, k.py(x, y, zz + 0.045 * Math.sin(i * 1.5)) + Math.sin(a) * r * 0.98 * 34);
  }
  g.stroke();
  for (const a of o.win ?? []) {
    const dim = onRound(k, x, y, r * 1.0, a, z);
    const w = Math.min(0.44, r * 0.42);
    if (o.tall) pane(k, 0, h * 0.26, w * 0.85, h * 0.42, { shape: 'round', frame: GOLDEN, bars: 'lead', dim, lit: k.r() < 0.9 });
    else pane(k, 0, Math.min(h * 0.32, 0.62), w, w, { shape: 'circle', frame: GOLDEN, bars: 'spokes', dim, lit: k.r() < 0.85 });
  }
}

/** Gate under a standing scallop, between two columns with pearls. */
function portal(c: Ctx, o: { w?: number; h?: number; col?: RGB; d?: number; cols?: boolean } = {}): void {
  const { k, f } = c;
  const [w, h] = [o.w ?? 0.82, o.h ?? 1.2];
  const d = o.d ?? 0.04;
  onFront(k, f, d);
  scallop(k, 0, h + 0.02, w * 0.92, o.col ?? ROOF[c.v], c.dim, 1.12);
  onFront(k, f, d + 0.02);
  gateway(k, 0, 0.05, w, h, { shape: 'round', col: [70, 132, 144], frame: PEARL, kind: w > 0.9 ? 'double' : 'plank', dim: c.dim, t: 0.12 });
  if (o.cols !== false) for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = fp(f, q * (w / 2 + 0.26), d + 0.14);
    column(k, x, y, 0.09, 0, h + 0.02, PEARL, GOLDEN);
    pearl(k, x, y, h + 0.02, 0.11, 1.9);
  }
}

const angles = (c: Ctx, n = 2): number[] => {
  const a = c.f.side === 'S' ? [Math.PI * 0.83, Math.PI * 0.16, -0.06, Math.PI * 0.68] : [Math.PI * 0.66, Math.PI * 0.4, Math.PI * 0.86, Math.PI * 0.28];
  return a.slice(0, n + 1);
};

// ---------------------------------------------------------------- buildings

function lobe(c: Ctx, s: Lobe & { i: number }, kind: 'dome' | 'conch', h = 1.05): void {
  const { k, v } = c;
  shade(k, s.x, s.y, 0.01, s.r * 1.5, 0.3);
  if (kind === 'conch') {
    drum(k, s.x, s.y, s.r * 0.86, 0, h * 0.8, SHELL[(v + 1) % 4], { win: [Math.PI * 0.45] });
    conch(k, s.x, s.y, s.r * 0.98, h * 0.78, s.r * 2.5, 5, mixRgb(SHELL[2], ROOF[(v + s.i) % 4], 0.28));
  } else {
    drum(k, s.x, s.y, s.r, 0, h, SHELL[(v + 1 + s.i) % 4], { win: [Math.PI * 0.62, Math.PI * 0.2] });
    shellDome(k, s.x, s.y, s.r * 1.02, h, s.r * 0.78, ROOF[(v + 1 + s.i) % 4]);
  }
}

function garden(c: Ctx, spots: [number, number][], big = false): void {
  const { k, f, v } = c;
  for (const [i, [u, d]] of spots.entries()) {
    const [x, y] = fp(f, u, d);
    if (x < 0.1 || y < 0.1 || x > c.W - 0.05 || y > c.D - 0.05) continue;
    if (i % 3 === 2) weed(k, x, y, 0.7);
    else reef(k, x, y, 0, big ? 1.05 : 0.7, REEF[(v + i) % 4], big ? 0.13 : 0.1);
  }
}

function home(c: Ctx): void {
  const { k, v } = c;
  const L = lobes(c, 1.45);
  const { x, y, r } = L;
  yard(k, [206, 190, 148], 0.45, 0.15);
  L.side.filter((s) => s.back).forEach((s) => lobe(c, s, v === 1 ? 'conch' : 'dome', v === 3 ? 1.2 : 0.9));
  shade(k, x, y, 0.01, r * 1.35, 0.3);
  const col = SHELL[v % 4];
  if (v === 2) {
    // whole house in a great spiral shell
    drum(k, x, y, r * 0.94, 0, 1.45, col, { win: angles(c) });
    conch(k, x, y, r * 1.12, 1.4, r * 2, 5, mixRgb(SHELL[2], ROOF[2], 0.3));
  } else {
    drum(k, x, y, r, 0, 1.55, col, { win: angles(c) });
    shellDome(k, x, y, r * 1.06, 1.55, r * (v === 1 ? 0.7 : 0.86), ROOF[v % 4]);
  }
  portal(c, { cols: false, w: 0.78, h: 1.12 });
  hang(k, ...fp(c.f, 0.72, 0.2), 1.35, 0.1, LIGHT, GOLDEN, 1.05, 2.2);
  L.side.filter((s) => !s.back).forEach((s) => lobe(c, s, v === 1 ? 'conch' : 'dome', v === 3 ? 1.2 : 0.9));
  garden(c, [[-r - 0.25, -0.35], [r + 0.2, -0.15], [r + 0.55, -0.3]]);
  sign(c, -0.86, 1.2, 0.23, 0.24);
  dress(c, { gap: 0.95 });
  bubbles(k, ...fp(c.f, -r * 0.5, -r), 1.7 + r * 0.7, 5, 0.9);
}

function hall(c: Ctx): void {
  const { k, v, b, f } = c;
  const p = b.purpose;
  const L = lobes(c, 2.15);
  const { x, y, r } = L;
  const col = SHELL[v % 4];
  const roof = ROOF[p === 'library' ? 3 : p === 'inn' ? 0 : p === 'theatre' ? 2 : p === 'barracks' ? 1 : v % 4];
  yard(k, [206, 190, 148], 0.45, 0.1);
  const side = (s: Lobe & { i: number }): void => {
    if (p === 'training') return ringYard(c, s);
    if (p === 'forge_hall' && s.i === L.side.length - 1) return vent(c, s);
    if (p === 'theatre' || p === 'inn') return lobe(c, s, 'dome', 1.25);
    lobe(c, s, p === 'storage' ? 'dome' : 'conch', p === 'barracks' ? 1.7 : 1.1);
  };
  L.side.filter((s) => s.back).forEach(side);
  shade(k, x, y, 0.01, r * 1.35, 0.35);
  if (p === 'theatre') {
    // stage shell rising behind the hall
    k.facing(x - r * 0.55, y - r * 0.55, 1.3);
    scallop(k, 0, 0, r * 1.9, [240, 160, 160], 0, 1.05);
    k.record([[x - r * 1.6, y + r * 0.4, 2.6], [x - r * 0.55, y - r * 0.55, 1.3 + r * 1.9], [x + r * 0.4, y - r * 1.6, 2.6]]);
  }
  const h = p === 'storage' ? 1.3 : 1.7;
  drum(k, x, y, r, 0, h, col, { win: angles(c, 3), tall: p !== 'storage' });
  if (p === 'inn' || p === 'townhall' || p === 'guild') {
    const q = r * 0.66;
    lathe(k, x, y, [[r * 1.04, h - 0.04], [r * 1.04, h + 0.1], [r * 0.98, h + 0.12]], PEARL, { top: [196, 208, 206] });
    ring(k, x, y, r * 1.04, h + 0.02, css(GOLDEN), 0.04);
    railing(k, x, y, r * 0.99, h + 0.12, false);
    drum(k, x, y, q, h + 0.12, 1.25, SHELL[(v + 1) % 4], { win: angles(c, 3) });
    if (p === 'townhall') conch(k, x, y, q * 1.12, h + 1.34, 2.4, 6, mixRgb(SHELL[2], ROOF[3], 0.35), 3);
    else shellDome(k, x, y, q * 1.08, h + 1.37, q * 0.9, roof);
    railing(k, x, y, r * 0.99, h + 0.12, true);
  } else {
    shellDome(k, x, y, r * 1.05, h, r * (p === 'storage' ? 0.5 : 0.72), roof, p !== 'library');
    if (p === 'library') {
      const z = h + r * 0.6;
      drum(k, x, y, r * 0.34, z, 0.95, PEARL, { win: [Math.PI * 0.62, Math.PI * 0.3] });
      conch(k, x, y, r * 0.42, z + 0.93, 1.35, 5, mixRgb(SHELL[2], ROOF[3], 0.35), 2.4);
    }
  }
  portal(c, { w: 1, h: 1.32, col: ROOF[(v + 2) % 4] });
  L.side.filter((s) => !s.back).forEach(side);
  sign(c, 0, 1.72, 0.27, 0.22);
  garden(c, [[-r - 0.35, -0.3], [r + 0.3, -0.1], [r + 0.75, -0.35], [-r * 0.98, 0.1]], true);
  dress(c, { gap: 1.05, poles: true });
  bubbles(k, ...fp(f, r * 0.5, -r), h + r * 0.8, 6, 1.1);
}

function railing(k: Kit, x: number, y: number, r: number, z: number, front: boolean): void {
  const n = Math.round(r * 15);
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 4 + (front ? -Math.PI / 2 : Math.PI / 2) + ((i + 0.5) / n) * Math.PI;
    const [px, py] = [x + Math.cos(a) * r, y + Math.sin(a) * r];
    k.line([px, py, z], [px, py, z + 0.22], css(lit(PEARL, -0.1)), 0.045);
  }
  k.screen();
  k.g.strokeStyle = css(PEARL);
  k.g.lineWidth = 5;
  k.g.beginPath();
  k.g.ellipse(k.px(x, y), k.py(x, y, z + 0.24), r * 67.9, r * 34, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
  k.g.stroke();
}

function ringYard(c: Ctx, s: Lobe): void {
  const { k } = c;
  const r = s.r * 1.12;
  lathe(k, s.x, s.y, [[r, 0], [r, 0.08]], [208, 194, 154], { top: [224, 210, 168] });
  ring(k, s.x, s.y, r * 0.6, 0.085, css(TEAL, 0.7), 0.05, true);
  railing(k, s.x, s.y, r * 0.98, 0.08, false);
  plinth(k, s.x, s.y, 0.16, 0.08, 0.2, PEARL);
  statue(k, s.x, s.y, 0.32, 0.85, [214, 220, 218], 'staff', { crown: GOLDEN });
  railing(k, s.x, s.y, r * 0.98, 0.08, true);
}
/** Black smoker: the forge burns on the heat of the deep. */
function vent(c: Ctx, s: Lobe): void {
  const { k } = c;
  const { x, y, r } = s;
  shade(k, x, y, 0.01, r * 1.4, 0.35);
  const rock: RGB = [96, 88, 100];
  lathe(k, x, y, [[r * 1.02, 0], [r * 0.94, 0.4], [r * 0.7, 1], [r * 0.5, 1.5], [r * 0.42, 2], [r * 0.48, 2.14]], rock, { top: [255, 160, 76] });
  dabs(k, x, y, [[r * 1.02, 0], [r * 0.94, 0.4], [r * 0.7, 1], [r * 0.42, 2]], 90, (g, X, Y, l, sq) => {
    g.fillStyle = css(lit(rock, l + (k.r() - 0.4) * 0.6), 0.7);
    g.beginPath();
    g.ellipse(X, Y, (2 + k.r() * 6) * sq, 2 + k.r() * 3, 0, 0, 7);
    g.fill();
  });
  halo(k, x, y, 2.1, 0.8, [255, 150, 70], 0.9);
  k.smoke.push([x, y, 2.3]);
  onRound(k, x, y, r * 0.98, Math.PI * 0.42);
  gateway(k, 0, 0.12, r * 0.8, 0.62, { shape: 'round', col: [50, 40, 46], frame: GOLDEN, kind: 'veil', rgb: [255, 150, 66], t: 0.08 });
  k.lamps.push({ x: x + 0.3, y: y + r + 0.2, r: 3, rgb: [255, 160, 84] });
}

function market(c: Ctx): void {
  const { k, W, D, f, v } = c;
  slab(k, 0.1, 0.1, W - 0.1, D - 0.1, 0, 0.05, [214, 206, 180], 0.35);
  fair(c, (x, y, w, d, i) => {
    // canopy: half a scallop on posts
    for (const [a, b] of [[x + w / 2 - 0.02, y + d / 2 - 0.02], [x - w / 2 + 0.02, y + d / 2 - 0.02]]) k.box(a - 0.035, b - 0.035, a + 0.035, b + 0.035, 0, 1.45, PEARL);
    shellDome(k, x, y, w * 0.6, 1.42, 0.52, ROOF[(i + v) % 4], false);
    pearl(k, x, y, 1.9, 0.07);
  }, (x, y) => {
    basin(k, x, y, 0.62, 0.05, 0.36, PEARL, [70, 170, 184], LIGHT);
    lathe(k, x, y, [[0.16, 0.36], [0.08, 0.5], [0.07, 0.85], [0.3, 1.02]], PEARL, { top: [110, 200, 208] });
    ring(k, x, y, 0.3, 1.02, css(GOLDEN), 0.03, true);
    pearl(k, x, y, 1.02, 0.2, 3.4);
    bubbles(k, x, y, 1.4, 6, 0.9);
  });
  for (const u of f.side === 'S' ? [-0.95, 0.95] : [0.95, -0.95]) {
    const [x, y] = fp(f, u, -0.08);
    column(k, x, y, 0.13, 0, 1.75, PEARL, GOLDEN);
    pearl(k, x, y, 1.75, 0.15, 2.2);
  }
  onFront(k, f, -0.06);
  k.g.strokeStyle = css(REEF[v]);
  k.g.lineWidth = 0.11;
  k.g.beginPath();
  k.g.ellipse(0, 1.62, 0.92, 0.55, 0, 0.1, Math.PI - 0.1);
  k.g.stroke();
  k.g.strokeStyle = css(lit(REEF[v], 0.4));
  k.g.lineWidth = 0.03;
  k.g.beginPath();
  k.g.ellipse(-0.01, 1.64, 0.93, 0.56, 0, 0.6, Math.PI - 0.2);
  k.g.stroke();
  sign(c, 0, 2.02, 0.29, 0);
  dress(c, { gap: 1.25 });
}

/** Round temple: columns around a pearl resting in an open shell. */
function temple(c: Ctx): void {
  const { k, f, W, D } = c;
  const [len, deep] = f.side === 'S' ? [W, D] : [D, W];
  const r = Math.min(len * 0.4, (deep - 0.5) * 0.46);
  const [x, y] = fp(f, 0, -r - 0.1);
  yard(k, [206, 190, 148], 0.4, 0.05);
  lathe(k, x, y, [[r * 1.16, 0], [r * 1.16, 0.13], [r * 1.07, 0.13], [r * 1.07, 0.26], [r * 1.0, 0.26], [r, 0.38]], [214, 218, 212], { top: [204, 214, 210] });
  for (const [q, z] of [[1.16, 0.13], [1.07, 0.26], [1, 0.38]]) ring(k, x, y, r * q, z, css(lit(PEARL, 0.3)), 0.02);
  const n = 12;
  const post = (i: number): void => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const [px, py] = [x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88];
    // leave the way to the door open
    const off = f.side === 'S' ? px - x : py - y;
    if (Math.abs(off) < 0.6 && (f.side === 'S' ? py > y : px > x)) return;
    column(k, px, py, 0.13, 0.38, 2.2, PEARL, GOLDEN);
  };
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.cos(((a + 0.5) / n) * Math.PI * 2 - Math.PI / 4) - Math.cos(((b + 0.5) / n) * Math.PI * 2 - Math.PI / 4));
  idx.slice(0, n / 2).forEach(post);
  drum(k, x, y, r * 0.66, 0.38, 1.85, [204, 224, 224], { win: [Math.PI * 0.9, Math.PI * 0.68, Math.PI * 0.3, Math.PI * 0.08], tall: true });
  idx.slice(n / 2).forEach(post);
  lathe(k, x, y, [[r * 0.98, 2.2], [r * 1.04, 2.26], [r * 1.04, 2.48], [r * 0.99, 2.54]], PEARL, { top: [214, 220, 216] });
  ring(k, x, y, r * 1.04, 2.36, css(TEAL), 0.1);
  ring(k, x, y, r * 1.045, 2.47, css(GOLDEN), 0.03);
  // open shell: far half standing, near half lying
  const z = 2.54;
  shellDome(k, x, y, r * 0.98, z, 0.62, ROOF[1], false);
  lathe(k, x, y, [[r * 0.4, z + 0.52], [r * 0.52, z + 0.72], [r * 0.5, z + 0.8]], GOLDEN, { top: [255, 236, 214] });
  k.facing(x - 0.32, y - 0.32, z + 0.66);
  scallop(k, 0, 0, r * 1.02, [246, 178, 168], 0, 1.15);
  k.record([[x - r * 0.9, y + r * 0.3, z + 1.3], [x - 0.3, y - 0.3, z + 0.66 + r], [x + r * 0.3, y - r * 0.9, z + 1.3]]);
  pearl(k, x + 0.05, y + 0.05, z + 0.74, r * 0.25, 5);
  bubbles(k, x, y, z + 1.6, 8, 1.4);
  steps(k, f, 1.5, 3, 0.38, [224, 226, 218], -0.02);
  const [dx, dy] = fp(f, 0, -r * 0.44);
  void [dx, dy];
  onFront(k, f, -0.42);
  gateway(k, 0, 0.38, 1.02, 1.42, { shape: 'round', col: [58, 124, 142], frame: GOLDEN, kind: 'double', dim: c.dim, t: 0.13 });
  onFront(k, f, -0.02);
  plaque(k, 0, 2.38, 0.27, 'sun', 'shell', TEAL, GOLDEN, c.dim);
  for (const u of f.side === 'S' ? [-1.25, 1.25] : [1.25, -1.25]) brazier(k, ...fp(f, u, 0), 0.12, GOLDEN, TONE.fire, 1.1, 3);
  garden(c, [[-len * 0.42, -0.4], [len * 0.44, -0.25], [len * 0.38, -0.6]], true);
}

/** The palace: a great pearl-crowned dome on terraces between spiral towers. */
function palace(c: Ctx): void {
  const { k, f, W, D } = c;
  const [len, deep] = f.side === 'S' ? [W, D] : [D, W];
  const a = f.side === 'S' ? f.c : len - f.c;
  yard(k, [206, 190, 148], 0.45, 0.05);
  const P = (u: number, d: number): [number, number] => fp(f, u, d);
  const L = -a + 0.35;
  const R = len - a - 0.35;
  // terrace
  const t0 = P(L, -deep + 0.6);
  const t1 = P(R, -0.25);
  slab(k, Math.min(t0[0], t1[0]), Math.min(t0[1], t1[1]), Math.max(t0[0], t1[0]), Math.max(t0[1], t1[1]), 0, 0.22, [206, 214, 206], 0.3);
  const tower = (u: number, d: number, r: number, h: number, i: number): void => {
    const [x, y] = P(u, d);
    shade(k, x, y, 0.23, r * 1.6, 0.3);
    drum(k, x, y, r, 0.22, h, SHELL[i % 4], { win: [Math.PI * 0.62, Math.PI * 0.18] });
    pane2(k, x, y, r, 0.22 + h * 0.62);
    conch(k, x, y, r * 1.16, 0.2 + h, r * 3.1, 6, mixRgb(SHELL[2], ROOF[i % 4], 0.38), 2.6);
  };
  const r = Math.min(2.45, deep * 0.31);
  const [cx, cy] = P(0, -deep + 0.75 + r);
  const main = (): void => {
    shade(k, cx, cy, 0.23, r * 1.4, 0.35);
    drum(k, cx, cy, r, 0.22, 2.5, SHELL[1], { win: [Math.PI * 0.94, Math.PI * 0.78, Math.PI * 0.62, Math.PI * 0.38, Math.PI * 0.22, Math.PI * 0.06], tall: true });
    lathe(k, cx, cy, [[r * 1.04, 2.7], [r * 1.07, 2.78], [r * 1.07, 2.92]], PEARL, { top: [204, 214, 212] });
    ring(k, cx, cy, r * 1.07, 2.8, css(GOLDEN), 0.05);
    railing(k, cx, cy, r * 1.02, 2.92, false);
    drum(k, cx, cy, r * 0.72, 2.92, 1.25, SHELL[0], { win: [Math.PI * 0.86, Math.PI * 0.62, Math.PI * 0.38, Math.PI * 0.14] });
    shellDome(k, cx, cy, r * 0.78, 4.17, r * 0.72, [226, 124, 130], false);
    railing(k, cx, cy, r * 1.02, 2.92, true);
    const z = 4.17 + r * 0.7;
    lathe(k, cx, cy, [[0.3, z - 0.06], [0.36, z + 0.1], [0.2, z + 0.16]], GOLDEN, { shine: 0.5 });
    // trident through the pearl
    k.facing(cx, cy, z + 0.12);
    const { g } = k;
    g.strokeStyle = css(darker(GOLDEN, 0.35));
    for (const [w, col] of [[0.13, darker(GOLDEN, 0.5)], [0.085, GOLDEN]] as const) {
      g.strokeStyle = css(col);
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, 1.72);
      g.moveTo(-0.34, 1.6);
      g.quadraticCurveTo(-0.36, 1.05, 0, 1.02);
      g.quadraticCurveTo(0.36, 1.05, 0.34, 1.6);
      g.stroke();
      g.fillStyle = css(col);
      for (const [u, v0] of [[0, 1.94], [-0.34, 1.8], [0.34, 1.8]]) {
        g.beginPath();
        g.moveTo(u, v0 + w * 0.4);
        g.lineTo(u - 0.07 - w * 0.4, v0 - 0.24);
        g.lineTo(u + 0.07 + w * 0.4, v0 - 0.24);
        g.fill();
      }
    }
    k.record([[cx - 0.3, cy + 0.3, z + 1.7], [cx + 0.3, cy - 0.3, z + 1.7]]);
    pearl(k, cx, cy, z + 0.14, 0.34, 6);
  };
  const S: [number, () => void][] = [];
  const add = (u: number, d: number, fn: () => void): void => {
    const [x, y] = P(u, d);
    S.push([x + y, fn]);
  };
  const br = 0.72;
  add(L + 0.95, -deep + 1.55, () => tower(L + 0.95, -deep + 1.55, br, 3, 3));
  add(R - 0.95, -deep + 1.55, () => tower(R - 0.95, -deep + 1.55, br, 3, 1));
  S.push([cx + cy, main]);
  const wing = (u: number, i: number): void => {
    const [x, y] = P(u, -1.75);
    shade(k, x, y, 0.23, 1.5, 0.3);
    drum(k, x, y, 1.05, 0.22, 1.35, SHELL[(i + 2) % 4], { win: [Math.PI * 0.72, Math.PI * 0.42, Math.PI * 0.12] });
    shellDome(k, x, y, 1.1, 1.57, 0.8, ROOF[i ? 3 : 1]);
  };
  if (-L > 3.2) add(L + 1.25, -1.6, () => wing(L + 1.25, 0));
  if (R > 3.2) add(R - 1.25, -1.6, () => wing(R - 1.25, 1));
  S.sort((p, q) => p[0] - q[0]).forEach((e) => e[1]());
  // moon pool on the terrace
  const [px, py] = f.side === 'S' ? [W - 1.5, D * 0.5] : [W * 0.5, D - 1.5];
  basin(k, px, py, 0.62, 0.22, 0.2, PEARL, [64, 164, 184], LIGHT);
  bubbles(k, px, py, 0.4, 5, 0.9);
  // gate house: columns, scallop crest, long steps
  const gr = 1.3;
  const [hx, hy] = P(0, -gr - 0.32);
  drum(k, hx, hy, gr, 0.22, 1.75, SHELL[0], { win: f.side === 'S' ? [Math.PI * 0.88, Math.PI * 0.1] : [Math.PI * 0.62, Math.PI * 0.4].slice(0, 1) });
  lathe(k, hx, hy, [[gr * 1.04, 1.95], [gr * 1.04, 2.1]], PEARL, { top: [214, 220, 216] });
  shellDome(k, hx, hy, gr * 0.9, 2.1, 0.62, ROOF[0], false);
  onFront(k, f, -0.26);
  scallop(k, 0, 1.72, 1.35, [246, 176, 160], c.dim, 1.15);
  gateway(k, 0, 0.22, 1.2, 1.55, { shape: 'round', col: [58, 124, 142], frame: GOLDEN, kind: 'double', dim: c.dim, t: 0.16 });
  plaque(k, 0, 2.24, 0.3, 'crown', 'shell', TEAL, GOLDEN, c.dim * 0.5);
  steps(k, f, 2, 2, 0.22, [222, 226, 218], -0.24);
  for (const u of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = P(u, 0.02);
    column(k, x, y, 0.14, 0, 1.95, PEARL, GOLDEN);
    pearl(k, x, y, 1.95, 0.17, 2.6);
  }
  for (const u of f.side === 'S' ? [-1.75, 1.75] : [1.75, -1.75]) {
    const [x, y] = P(u, -0.02);
    plinth(k, x, y, 0.26, 0, 0.36, [206, 214, 210]);
    statue(k, x, y, 0.42, 1.15, [198, 214, 214], 'staff', { crown: GOLDEN, wide: 1.05 });
  }
  garden(c, [[L + 0.35, -0.05], [R - 0.3, -0.02], [R - 0.8, 0.08], [L + 0.9, 0.05]], true);
  bubbles(k, cx, cy, 5.6, 9, 1.6);
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.55, sand: [222, 206, 162],
    wallPaint: (w, h) => {
      const { g } = k;
      g.fillStyle = css(SHELL[1]);
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < w * h * 16; i++) {
        g.fillStyle = css(vary(k, k.r() < 0.3 ? [238, 190, 178] : [184, 210, 208], 0.12), 0.55);
        g.beginPath();
        g.ellipse(k.r() * w, k.r() * h, 0.03 + k.r() * 0.04, 0.025, 0, 0, 7);
        g.fill();
      }
      g.fillStyle = css(TEAL);
      g.fillRect(0, h - 0.4, w, 0.2);
      g.fillStyle = css(GOLDEN);
      g.fillRect(0, h - 0.42, w, 0.03);
      g.fillRect(0, h - 0.2, w, 0.03);
      scallop(k, w / 2, 0.16, 0.6, ROOF[1], 0, 1);
    },
    post: (x, y, z, i) => {
      if (i % 8) {
        column(k, x, y, 0.1, z - 0.1, z + 0.62, PEARL, GOLDEN);
        pearl(k, x, y, z + 0.62, 0.14, 1.8);
      } else reef(k, x, y, z - 0.05, 0.95, REEF[(i / 4) % 4], 0.11);
    },
    gate: () => {
      portal(c, { w: 1.12, h: 1.42, col: ROOF[0], d: 0.02 });
      onFront(k, f, 0.2);
      plaque(k, 0, 1.86, 0.26, 'swords', 'shell', TEAL, GOLDEN, c.dim);
    },
  });
}

export function draw(c: Ctx): void {
  switch (c.b.purpose) {
    case 'palace': return palace(c);
    case 'temple': return temple(c);
    case 'market': return market(c);
    case 'arena': return pit(c);
    default: return HOMES.includes(c.b.purpose) ? home(c) : hall(c);
  }
}
/** Lit window high on a round tower. */
function pane2(k: Kit, x: number, y: number, r: number, z: number): void {
  for (const a of [Math.PI * 0.62, Math.PI * 0.18]) {
    const dim = onRound(k, x, y, r, a, z);
    pane(k, 0, 0, 0.26, 0.46, { shape: 'round', frame: GOLDEN, bars: 'lead', dim, lit: true });
  }
}
export const HEIGHT = { palace: 9, temple: 6.6, arena: 4, hall: 6.8, home: 5 };
void [cloth, finial, ribs, lighter];
