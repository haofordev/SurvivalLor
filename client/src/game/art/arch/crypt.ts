/** The undead: a city of mausoleums. Pale columns, heavy lids for roofs, skulls and ribs, blue flames, dead trees. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { ashlar, bays, block, fair, hip, mid, order, parapet, plan, plinth, reach, slates, statue, top, vol, type Vol } from './mass';
import { brazier, column, css, darker, domeProfile, fbox, flame, fp, gateway, glyphs, halo, lathe, lighter, limb, lit, onFront, pane, plaque, ribs, ring, slab, steps, yard, type Kit, type RGB, type V3 } from './parts';

const STONE: RGB[] = [[146, 148, 138], [128, 134, 132], [154, 146, 130], [136, 138, 142]];
const LID: RGB[] = [[88, 96, 104], [78, 92, 90], [98, 90, 96], [84, 88, 100]];
const BONE: RGB = [222, 212, 184];
const GHOST: RGB = [110, 206, 255];
const VERDI: RGB = [98, 146, 130];

export const TONE: Tone = {
  wall: STONE[0], trim: [186, 178, 150], wood: [92, 82, 74], metal: [112, 122, 118], cloth: [54, 62, 94], cloth2: [72, 96, 88], roof: LID[0], light: [130, 210, 255], fire: GHOST, sign: 'slab',
};
const HOMES = new Set(['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent']);

/** Old masonry: missing plaster, cracks, streaks of damp. */
function tomb(k: Kit, w: number, h: number, col: RGB): void {
  const { g } = k;
  ashlar(k, w, h, col, 0.55, 0.3, 0.07);
  for (let i = 0; i < w * 1.6; i++) {
    const x = k.r() * w;
    const gr = g.createLinearGradient(0, h, 0, h * 0.35);
    gr.addColorStop(0, css([58, 76, 72], 0.4));
    gr.addColorStop(1, css([58, 76, 72], 0));
    g.fillStyle = gr;
    g.fillRect(x, h * 0.3, 0.05 + k.r() * 0.14, h);
  }
  g.strokeStyle = 'rgba(24,28,40,0.6)';
  g.lineWidth = 0.016;
  for (let i = 0; i < Math.max(1, w * 0.45); i++) {
    let x = k.r() * w;
    let y = h * (0.4 + k.r() * 0.6);
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 5; j++) g.lineTo((x += (k.r() - 0.5) * 0.2), (y -= 0.08 + k.r() * 0.1));
    g.stroke();
  }
  g.fillStyle = css(lit(col, 0.2));
  g.fillRect(0, h - 0.2, w, 0.13);
  g.fillStyle = css(darker(col, 0.5), 0.7);
  g.fillRect(0, h - 0.235, w, 0.035);
}

/** Skull in the current plane, s = half width. */
export function skull(k: Kit, u: number, v: number, s: number, dim = 0, eyes: RGB | null = GHOST): void {
  const { g } = k;
  const b = lit(BONE, -dim);
  const head = (d: number): void => {
    g.beginPath();
    g.ellipse(u, v + s * 0.25, s + d, s * 0.95 + d, 0, 0, 7);
    g.rect(u - s * 0.55 - d, v - s * 1.1 - d, s * 1.1 + d * 2, s * 0.9);
  };
  head(0.03);
  g.fillStyle = css(darker(BONE, 0.72), 0.8);
  g.fill();
  head(0);
  g.fillStyle = css(b);
  g.fill();
  g.fillStyle = css(lit(b, 0.3), 0.7);
  g.beginPath();
  g.ellipse(u - s * 0.35, v + s * 0.65, s * 0.35, s * 0.25, 0.4, 0, 7);
  g.fill();
  for (const q of [-1, 1]) {
    g.fillStyle = '#17171f';
    g.beginPath();
    g.ellipse(u + q * s * 0.42, v + s * 0.08, s * 0.3, s * 0.32, 0, 0, 7);
    g.fill();
    if (eyes) for (const c of [g, k.glow]) {
      c.fillStyle = css(lighter(eyes, 0.4), 0.95);
      c.beginPath();
      c.ellipse(u + q * s * 0.42, v + s * 0.06, s * 0.13, s * 0.13, 0, 0, 7);
      c.fill();
    }
  }
  if (eyes) k.hasGlow = true;
  g.fillStyle = '#17171f';
  g.beginPath();
  g.moveTo(u, v - s * 0.15);
  g.lineTo(u - s * 0.13, v - s * 0.45);
  g.lineTo(u + s * 0.13, v - s * 0.45);
  g.fill();
  for (let i = -2; i <= 2; i++) g.fillRect(u + i * s * 0.2 - 0.006, v - s * 1.1, 0.012 + s * 0.03, s * 0.45);
}

/** Bare black tree. */
export function deadTree(k: Kit, x: number, y: number, h: number, col: RGB = [74, 66, 68]): void {
  limb(k, [[x, y, 0], [x + 0.05, y, h * 0.3], [x - 0.04, y + 0.03, h * 0.62], [x + 0.06, y, h]], h * 0.14, 0.02, col);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.2 + 0.4;
    const z = h * (0.4 + i * 0.09);
    const l = h * (0.34 - i * 0.03);
    const e: V3 = [x + Math.cos(a) * l, y + Math.sin(a) * l, z + l * 0.6];
    limb(k, [[x, y, z], [x + Math.cos(a) * l * 0.6, y + Math.sin(a) * l * 0.6, z + l * 0.2], e], 0.055, 0.012, col);
    k.line([x + Math.cos(a) * l * 0.6, y + Math.sin(a) * l * 0.6, z + l * 0.2], [x + Math.cos(a + 0.8) * l * 0.95, y + Math.sin(a + 0.8) * l * 0.95, z + l * 0.35], css(col), 0.02);
  }
}
/** Great ribs arching over from both sides of a line. */
function ribcage(k: Kit, x0: number, x1: number, y: number, r: number, z: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    const s = 0.75 + 0.25 * Math.sin(((i + 0.5) / n) * Math.PI);
    for (const q of [-1, 1]) limb(k, [[x, y + q * r * 0.9, z], [x, y + q * r * 1.1, z + h * 0.45 * s], [x, y + q * r * 0.62, z + h * 0.88 * s], [x, y + q * 0.05, z + h * s]], 0.15, 0.07, BONE);
  }
  limb(k, [[x0, y, z + h * 0.72], [(x0 + x1) / 2, y, z + h], [x1, y, z + h * 0.74]], 0.17, 0.12, lit(BONE, -0.06));
}

/** Coffin-lid roof: low hip, thick edge, corner horns. */
function lid(k: Kit, v: Vol, z: number, col: RGB, s = 1, horns = true): void {
  slab(k, v.x0 - 0.1, v.y0 - 0.1, v.x1 + 0.1, v.y1 + 0.1, z, z + 0.14, lit(TONE.trim, -0.05), 0.7);
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  hip(k, v, z + 0.14, Math.min(1.15, w * 0.34) * s, w * 0.32, 0.02, (ww, h) => slates(k, ww, h, col, 0.26, 0.42), lit(TONE.trim, -0.05));
  if (!horns) return;
  for (const [x, y, a, b] of [[v.x0, v.y1, -1, 1], [v.x1, v.y0, 1, -1], [v.x1, v.y1, 1, 1]]) {
    k.box(x - 0.12, y - 0.12, x + 0.12, y + 0.12, z + 0.14, z + 0.32, TONE.trim);
    limb(k, [[x, y, z + 0.3], [x + a * 0.09, y + b * 0.09, z + 0.5], [x + a * 0.02, y + b * 0.02, z + 0.74]], 0.15, 0.03, BONE);
  }
}

/** Row of columns with a flat lintel standing before the front, open at the door. */
function colonnade(c: Ctx, u0: number, u1: number, h: number, gap: number, step = 0.75): void {
  const { k, f } = c;
  fbox(k, f, u0, u1, -0.42, 0.06, 0, 0.12, lit(TONE.trim, -0.1));
  const n = Math.max(1, Math.round((u1 - u0) / step));
  const us = Array.from({ length: n + 1 }, (_, i) => u0 + 0.14 + ((u1 - u0 - 0.28) * i) / n).filter((u) => Math.abs(u) > gap);
  if (f.side === 'E') us.reverse();
  for (const u of us) column(k, ...fp(f, u, -0.1), 0.11, 0.12, h, lit(STONE[c.v], 0.12), TONE.trim);
  fbox(k, f, u0 - 0.05, u1 + 0.05, -0.5, 0.1, h, h + 0.3, lit(STONE[c.v], 0.08), (w, hh) => {
    tomb(k, w, hh, lit(STONE[c.v], 0.06));
    if (w > 1) for (let i = 0; i < Math.floor(w / 0.8); i++) skull(k, 0.45 + i * 0.8, hh * 0.5, 0.085, 0, i % 2 ? null : GHOST);
  });
}

function volume(c: Ctx, v: Vol): void {
  const { k } = c;
  const col = STONE[c.v];
  const roof = LID[(c.v + v.i) % 4];
  const home = HOMES.has(c.b.purpose);
  const [x, y] = mid(v);
  if (v.kind === 'yard') return yardOf(c, v);
  if (v.kind === 'tower') {
    // obelisk of skulls with a flame
    block(k, v, 0.2, (w, h) => {
      tomb(k, w, h, lit(col, 0.04));
      for (let i = 0; i < 3; i++) skull(k, w / 2, h * (0.3 + i * 0.22), 0.13);
    }, col);
    parapet(k, { x0: v.x0 + 0.2, y0: v.y0 + 0.2, x1: v.x1 - 0.2, y1: v.y1 - 0.2 }, top(v), TONE.trim, darker(col, 0.4), { h: 0.14, out: 0.12, teeth: 0.5, spike: true });
    brazier(k, x, y, top(v), TONE.metal, GHOST, 1.5, 3);
    return;
  }
  block(k, v, 0.03, (w, h) => tomb(k, w, h, col), lit(col, 0.1));
  if (v.kind === 'forge') {
    if (c.f.side === 'S') k.south(x, v.y1 + 0.01, 0);
    else k.east(v.x1 + 0.01, y, 0);
    gateway(k, 0, 0.08, 0.95, 0.8, { shape: 'round', col: [40, 40, 50], frame: TONE.trim, kind: 'veil', rgb: GHOST, dim: c.dim * 0.4 });
    skull(k, 0, 1.12, 0.15, c.dim);
    k.lamps.push({ x: x + 0.6, y: y + 0.8, r: 3.2, rgb: GHOST });
  } else bays(c, v, home ? 1.2 : 1.15, (u, dim, i) => {
    if (i % 2 && !home && v.kind !== 'upper') {
      // sealed burial niche
      gateway(k, u, v.h * 0.25, 0.36, v.h * 0.46, { shape: 'round', col: darker(col, 0.2), frame: TONE.trim, kind: 'stone', t: 0.05, dim });
    } else pane(k, u, v.h * 0.27, 0.32, v.h * 0.44, { shape: 'round', frame: TONE.trim, bars: 'cross', dim });
  });
  if (v.under) return;
  if (v.kind === 'drum' || c.b.purpose === 'library' || c.b.purpose === 'townhall') {
    parapet(k, v, top(v), TONE.trim, darker(col, 0.25), { h: 0.16 });
    const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.4;
    lathe(k, x, y, [[r * 1.06, top(v)], [r * 1.06, top(v) + 0.3]], lit(col, 0.05));
    dome(k, x, y, r, top(v) + 0.3, r * 0.95);
  } else lid(k, v, top(v), roof, 1, !home || v.kind === 'main');
  if (v.kind === 'forge') k.chimney(x, y - 0.4, top(v) + 0.3, top(v) + 1.6, darker(col, 0.15), 0.42);
}
/** Verdigris dome with bone ribs and a skull lantern. */
function dome(k: Kit, x: number, y: number, r: number, z: number, h: number): void {
  const p = domeProfile(r, z, h, 0.03);
  lathe(k, x, y, p, VERDI, { shine: 0.2 });
  ribs(k, x, y, p, 12, css(BONE), 0.045, 0.2);
  ring(k, x, y, r, z + 0.03, css(TONE.trim), 0.07);
  lathe(k, x, y, [[0.17, z + h - 0.06], [0.17, z + h + 0.12], [0.08, z + h + 0.18]], TONE.trim);
  flame(k, x, y, z + h + 0.14, 0.55, GHOST, 2.4);
}
function yardOf(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.06, [104, 108, 104]);
  const [x, y] = mid(v);
  deadTree(k, x, v.y0 + 0.4, 1.7);
  for (let i = 0; i < 6; i++) {
    const px = v.x0 + 0.4 + (i % 2) * (v.x1 - v.x0 - 0.9);
    const py = v.y0 + 0.75 + Math.floor(i / 2) * ((v.y1 - v.y0 - 1.1) / 2.2);
    headstone(k, px, py, i);
  }
  lathe(k, x, y + 0.2, [[0.4, 0.06], [0.4, 0.16]], TONE.trim, { top: [120, 116, 100] });
}
export function headstone(k: Kit, x: number, y: number, i: number, z = 0.06): void {
  k.box(x - 0.17, y - 0.05, x + 0.17, y + 0.05, z, z + 0.42 + (i % 3) * 0.06, STONE[i % 4], (w, h) => {
    if (w > 0.2) {
      k.g.fillStyle = css(darker(STONE[i % 4], 0.5));
      k.g.fillRect(w / 2 - 0.02, h * 0.3, 0.04, h * 0.5);
      k.g.fillRect(w / 2 - 0.07, h * 0.58, 0.14, 0.035);
    }
  });
}

function portal(c: Ctx, w = 0.8, h = 1.25, big = false): void {
  const { k, f } = c;
  onFront(k, f, 0.02);
  gateway(k, 0, big ? 0.24 : 0.08, w, h, { shape: 'round', col: [108, 108, 104], frame: TONE.trim, kind: 'stone', t: 0.13, dim: c.dim });
  skull(k, 0, h + (big ? 0.44 : 0.3), big ? 0.24 : 0.16, c.dim * 0.7);
}

function common(c: Ctx): void {
  const home = HOMES.has(c.b.purpose);
  yard(c.k, [92, 96, 90], 0.45, 0.2);
  for (const v of plan(c, home ? 1.5 : 1.7)) volume(c, v);
  portal(c, home ? 0.8 : 0.95, home ? 1.2 : 1.35);
  for (const u of c.f.side === 'S' ? [-0.72, 0.72] : [0.72, -0.72]) {
    column(c.k, ...fp(c.f, u, 0.12), 0.09, 0, home ? 1.5 : 1.75, lit(STONE[c.v], 0.12), TONE.trim);
    flame(c.k, ...fp(c.f, u, 0.12), home ? 1.5 : 1.75, 0.3, GHOST, 1.3);
  }
  if (home) sign(c, -1.08, 1.18, 0.2, 0.1);
  else sign(c, 1.12, 1.4, 0.24, 0.1);
  dress(c, { gap: home ? 0.95 : 1.05, d: 0.28 });
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  yard(k, [96, 100, 94], 0.6, 0.1);
  fair(c, (x, y, w, d, i) => {
    ribcage(k, x - w / 2, x + w / 2, y, d * 0.56, 1.3, 0.62, 4);
    k.g.save();
    k.g.globalAlpha = 0.9;
    hip(k, { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2 }, 1.4, 0.36, 0.3, 0.02, (ww, hh) => {
      k.g.fillStyle = css(i % 2 ? TONE.cloth : TONE.cloth2);
      k.g.fillRect(0, 0, ww, hh);
      k.g.fillStyle = 'rgba(16,18,34,0.4)';
      for (let u = 0.12; u < ww; u += 0.31) k.g.fillRect(u, 0, 0.1, hh);
    }, TONE.trim);
    k.g.restore();
    for (const q of [0.2, 0.5, 0.8]) limb(k, [[x - w / 2 + w * q, y + d * 0.55, 1.36], [x - w / 2 + w * q, y + d * 0.3, 1.72], [x - w / 2 + w * q, y, 1.86]], 0.07, 0.05, BONE);
  }, (x, y) => {
    deadTree(k, x, y, 2.4);
    for (const [a, b, z] of [[0.35, 0.1, 1.35], [-0.3, 0.3, 1.5], [0.1, -0.35, 1.7]]) {
      halo(k, x + a, y + b, z, 0.4, GHOST, 0.9);
      flame(k, x + a, y + b, z - 0.12, 0.24, GHOST, 1.6);
    }
  });
  // gate of two tusks
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const p = (u: number, z: number): V3 => [...fp(f, u * q, -0.05), z];
    limb(k, [p(1, 0), p(1.12, 0.8), p(0.75, 1.7), p(0.04, 2.15)], 0.24, 0.05, BONE);
  }
  sign(c, 0, 1.62, 0.26, 0);
  dress(c, { gap: 1.25 });
}

function temple(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.25);
  const col = STONE[2];
  const b = vol(f, -q.l, q.r, -q.back, -0.02, 0, 0.18);
  slab(k, b.x0, b.y0, b.x1, b.y1, 0, 0.18, TONE.trim, 0.7);
  const s = Math.min(q.l, q.r, 2.9);
  const body = vol(f, -s, s, -q.back + 0.15, -0.9, 0.18, 1.95, 'main');
  block(k, body, 0.03, (w, h) => tomb(k, w, h, col), lit(col, 0.1));
  bays(c, body, 1.1, (u, dim) => pane(k, u, 0.55, 0.32, 0.95, { shape: 'round', frame: TONE.trim, dim, lit: true }));
  parapet(k, body, top(body), TONE.trim, darker(col, 0.25), { h: 0.18 });
  const [x, y] = mid(body);
  const r = Math.min(body.x1 - body.x0, body.y1 - body.y0) * 0.46;
  lathe(k, x, y, [[r * 1.05, 2.1], [r * 1.05, 2.75]], lit(col, 0.05));
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.2 + i * Math.PI * 0.235;
    const lx = x + Math.cos(a) * r * 1.06;
    const ly = y + Math.sin(a) * r * 1.06;
    k.plane([lx, ly, 2.2], [Math.sin(a), -Math.cos(a), 0], [0, 0, 1]);
    pane(k, 0, 0.06, 0.24, 0.38, { shape: 'round', frame: TONE.trim, bars: 'none', lit: true });
  }
  dome(k, x, y, r, 2.75, r * 1.05);
  colonnade(c, -s, s, 1.9, 0.62, 0.72);
  // pediment with a great skull
  onFront(k, f, 0.11);
  const { g } = k;
  g.beginPath();
  g.moveTo(-s * 0.72, 2.2);
  g.lineTo(0, 3.15);
  g.lineTo(s * 0.72, 2.2);
  g.closePath();
  g.fillStyle = css(lit(col, 0.06 - c.dim));
  g.fill();
  g.strokeStyle = css(lit(TONE.trim, 0.15 - c.dim));
  g.lineWidth = 0.09;
  g.stroke();
  k.record([[...fp(f, -s * 0.72, 0.1), 2.2], [...fp(f, 0, 0.1), 3.15], [...fp(f, s * 0.72, 0.1), 2.2]]);
  skull(k, 0, 2.55, 0.23, c.dim * 0.6);
  onFront(k, f, -0.4);
  onFront(k, f, 0.0);
  gateway(k, 0, 0.14, 1.0, 1.55, { shape: 'round', col: [98, 104, 104], frame: TONE.trim, kind: 'veil', rgb: GHOST, t: 0.12, dim: c.dim * 0.5 });
  dress(c, { gap: 1.05 });
}

function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.25);
  const col = STONE[0];
  yard(k, [92, 96, 90], 0.5, 0.1);
  const B = -q.back;
  const list: Vol[] = [
    vol(f, -q.l, q.r, B, -1.9, 0, 2.3, 'main'),
    vol(f, -q.l + 0.9, q.r - 0.9, B + 0.5, -2.5, 2.3, 1.7, 'upper'),
    vol(f, -1.55, 1.55, -1.9, -0.02, 0, 2.5, 'wing', true),
    vol(f, -q.l, -q.l + 1.3, -1.9, -0.6, 0, 3.4, 'tower'),
    vol(f, q.r - 1.3, q.r, -1.9, -0.6, 0, 3.4, 'tower'),
  ];
  for (const v of order(list)) {
    if (v.kind === 'tower') {
      volume(c, v);
      continue;
    }
    block(k, v, 0.04, (w, h) => tomb(k, w, h, v.kind === 'upper' ? STONE[1] : col), lit(col, 0.1));
    if (!v.door) bays(c, v, 1.05, (u, dim, i) => (i % 2 ? skull(k, u, v.h * 0.52, 0.2, dim) : pane(k, u, v.h * 0.28, 0.36, v.h * 0.48, { shape: 'round', frame: TONE.trim, dim, lit: true })));
    const [x, y] = mid(v);
    if (v.kind === 'main') parapet(k, v, top(v), TONE.trim, darker(col, 0.25), { h: 0.18, teeth: 0.7, spike: true });
    if (v.kind === 'upper') {
      parapet(k, v, top(v), TONE.trim, darker(col, 0.25), { h: 0.18 });
      const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.46;
      lathe(k, x, y, [[r * 1.1, top(v)], [r * 1.1, top(v) + 0.55]], lit(col, 0.05));
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI * 0.2 + i * Math.PI * 0.235;
        k.plane([x + Math.cos(a) * r * 1.11, y + Math.sin(a) * r * 1.11, top(v) + 0.08], [Math.sin(a), -Math.cos(a), 0], [0, 0, 1]);
        pane(k, 0, 0.02, 0.24, 0.36, { shape: 'round', frame: TONE.trim, bars: 'none', lit: true });
      }
      dome(k, x, y, r, top(v) + 0.55, r * 1.15);
      // a dragon's ribs hold the dome
      for (const [a, s] of [[Math.PI * 0.86, 1], [Math.PI * 0.62, 1], [Math.PI * 0.36, 1], [Math.PI * 0.12, 1], [-Math.PI * 0.12, 1]]) {
        const p = (d: number, z: number): V3 => [x + Math.cos(a) * r * d, y + Math.sin(a) * r * d, top(v) + z];
        limb(k, [p(1.42, 0), p(1.5, 0.9 * s), p(1.05, 1.7), p(0.3, 2.35)], 0.2, 0.06, BONE);
      }
    }
    if (v.kind === 'wing') {
      parapet(k, v, top(v), TONE.trim, darker(col, 0.25), { h: 0.16 });
      onFront(k, f, 0.03);
      k.g.strokeStyle = css(lit(BONE, -c.dim));
    }
  }
  // giant skull above the gate, the entrance glows between the columns
  onFront(k, f, 0.04);
  gateway(k, 0, 0.14, 1.15, 1.6, { shape: 'round', col: [98, 104, 104], frame: TONE.trim, kind: 'veil', rgb: GHOST, t: 0.12, dim: c.dim * 0.5 });
  onFront(k, f, 0.08);
  skull(k, 0, 2.5, 0.52, c.dim * 0.6);
  for (const u of f.side === 'S' ? [-1.32, -0.88, 0.88, 1.32] : [1.32, 0.88, -0.88, -1.32]) column(k, ...fp(f, u, 0.14), 0.12, 0, 1.95, lit(col, 0.12), TONE.trim);
  for (const s of f.side === 'S' ? [[-1.5, -0.7], [0.7, 1.5]] : [[0.7, 1.5], [-1.5, -0.7]]) fbox(k, f, s[0], s[1], -0.02, 0.28, 1.95, 2.12, TONE.trim);
  onFront(k, f, 0.3);
  plaque(k, 0, 3.32, 0.22, 'crown', 'slab', TONE.cloth, BONE, c.dim * 0.6);
  for (const u of f.side === 'S' ? [-2.4, 2.4] : [2.4, -2.4]) {
    const [x, y] = fp(f, u, -0.4);
    plinth(k, x, y, 0.32, 0, 0.4, STONE[1]);
    statue(k, x, y, 0.46, 1.3, [168, 170, 158], 'sword', { hood: true });
  }
  const [tx, ty] = fp(f, q.l > 3.6 ? -q.l + 0.6 : q.r - 0.6, -0.15);
  deadTree(k, tx, ty, 1.8);
  dress(c, { gap: 1.75, d: 0.3 });
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.6, sand: [130, 126, 110],
    wallPaint: (w, h) => {
      tomb(k, w, h, STONE[0]);
      skull(k, w / 2, h * 0.45, Math.min(0.2, w * 0.3), 0, null);
    },
    post: (x, y, z, i) => {
      if (i % 8) brazier(k, x, y, z, TONE.metal, GHOST, 1.2, 2.2);
      else for (const q of [-1, 1]) limb(k, [[x - q * 0.12, y + q * 0.12, z - 0.1], [x - q * 0.34, y + q * 0.34, z + 0.5], [x - q * 0.1, y + q * 0.1, z + 1.05]], 0.15, 0.03, BONE);
    },
    gate: () => {
      portal(c, 1.1, 1.35);
      onFront(k, f, 0.2);
      plaque(k, 0, 2.16, 0.22, 'swords', 'slab', TONE.cloth, BONE, c.dim);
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
export const HEIGHT = { palace: 9.4, temple: 6.6, arena: 4, hall: 6.4, home: 4.4 };
void [glyphs, steps];
