/** Vampires: narrow pointed windows with red light, buttresses, roofs steep as blades, needle spires. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { ashlar, bays, block, chain, fair, hip, mid, order, parapet, piers, plan, plinth, reach, slates, statue, top, vol, type Vol } from './mass';
import { basin, css, darker, fbox, finial, fp, gateway, hang, lathe, lit, onFront, pane, plaque, prism, ring, shapePath, slab, spire, steps, vary, yard, type Kit, type RGB } from './parts';

const STONE: RGB[] = [[128, 122, 136], [116, 112, 130], [138, 128, 132], [122, 120, 126]];
const SLATE: RGB[] = [[58, 50, 78], [70, 44, 62], [48, 56, 84], [62, 56, 70]];
const SILVER: RGB = [190, 190, 206];
const BLOOD: RGB = [164, 28, 44];
const STAIN: RGB[] = [[196, 34, 52], [120, 26, 74], [226, 130, 70], [150, 30, 44]];

export const TONE: Tone = {
  wall: STONE[0], trim: SILVER, wood: [74, 52, 54], metal: [96, 94, 108], cloth: [128, 22, 38], cloth2: [56, 42, 78], roof: SLATE[0], light: [255, 132, 96], fire: [255, 96, 84], sign: 'shield',
};

function masonry(k: Kit, w: number, h: number, col: RGB, course = true): void {
  const { g } = k;
  ashlar(k, w, h, col, 0.36, 0.2, 0.07);
  if (course) for (const y of [0.12, h - 0.12]) {
    g.fillStyle = css(darker(col, 0.5), 0.8);
    g.fillRect(0, y - 0.05, w, 0.04);
    g.fillStyle = css(lit(col, 0.2));
    g.fillRect(0, y - 0.01, w, 0.07);
  }
}

/** Little spire on a post: stands on buttresses, parapets and gables. */
function needle(k: Kit, x: number, y: number, z: number, h: number, s: number, col: RGB): void {
  k.box(x - s, y - s, x + s, y + s, z, z + h * 0.35, col);
  prism(k, x, y, s * 1.7, 4, z + h * 0.35, z + h, 0, lit(col, -0.08), { rot: Math.PI / 4 });
}

/** Ridge with iron thorns. */
function crest(k: Kit, a: readonly number[], b: readonly number[]): void {
  const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.17));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [x, y, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2]];
    k.line([x, y, z], [x, y, z + (i % 2 ? 0.11 : 0.19)], css(TONE.metal), 0.022);
  }
  finial(k, a[0], a[1], a[2], SILVER, 0.7);
  finial(k, b[0], b[1], b[2], SILVER, 0.7);
}

function gothRoof(k: Kit, v: Vol, z: number, rise: number, col: RGB, wall: RGB, rose = true): void {
  const [a, b] = hip(k, v, z, rise, 0, 0.1, (w, h) => slates(k, w, h, col, 0.15, 0.15, 0.5), lit(col, 0.12), (w, h) => {
    masonry(k, w, h, wall, false);
    if (rose && w > 1.6) pane(k, w / 2, h * 0.12, Math.min(0.95, w * 0.34), Math.min(0.95, w * 0.34), { shape: 'circle', frame: SILVER, bars: 'rose', stain: STAIN, lit: true });
    else pane(k, w / 2, h * 0.14, 0.24, h * 0.4, { shape: 'point', frame: SILVER, bars: 'lead', lit: true });
    k.g.strokeStyle = css(k.snow ? [232, 238, 250] : SILVER);
    k.g.lineWidth = 0.1;
    k.g.beginPath();
    k.g.moveTo(0, 0);
    k.g.lineTo(w / 2, h);
    k.g.lineTo(w, 0);
    k.g.stroke();
  });
  crest(k, a, b);
}

/** Tower: tall lancets, a crown of needles and a long spire. */
function tower(c: Ctx, v: Vol, col: RGB, roof: RGB, tall = 1): void {
  const { k } = c;
  const [x, y] = mid(v);
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  block(k, v, 0.04, (ww, h) => masonry(k, ww, h, col), lit(col, 0.1));
  bays(c, v, 0.75, (u, dim) => {
    pane(k, u, v.h * 0.56, 0.22, Math.min(1.15, v.h * 0.32), { shape: 'point', frame: SILVER, bars: 'lead', dim, stain: STAIN });
  }, { edge: 0.12 });
  bays(c, v, 3, (_u, dim) => pane(k, 0, v.h * 0.22, 0.2, 0.55, { shape: 'point', frame: SILVER, bars: 'lead', dim }), { edge: 0.12 });
  if (v.under) return;
  const z = top(v);
  parapet(k, v, z, lit(col, 0.06), darker(col, 0.3), { h: 0.14, out: 0.1 });
  const e = 0.02;
  const s = 0.075;
  needle(k, v.x0 + e, v.y0 + e, z + 0.14, 0.75, s, col);
  needle(k, v.x1 - e, v.y0 + e, z + 0.14, 0.75, s, col);
  needle(k, v.x0 + e, v.y1 - e, z + 0.14, 0.75, s, col);
  spire(k, x, y, w * 0.56, 8, z + 0.06, z + w * 1.9 * tall, roof, SILVER);
  needle(k, v.x1 - e, v.y1 - e, z + 0.14, 0.75, s, col);
}

function volume(c: Ctx, v: Vol): void {
  const { k } = c;
  const col = STONE[c.v];
  const roof = SLATE[(c.v + (c.b.purpose === 'inn' ? 1 : c.b.purpose === 'library' ? 2 : 0)) % 4];
  const home = HOMES.has(c.b.purpose);
  if (v.kind === 'yard') return grave(c, v);
  if (v.kind === 'tower') return tower(c, v, lit(col, 0.05), roof, home ? 0.85 : 1);
  block(k, v, 0.02, (w, h) => masonry(k, w, h, col), lit(col, 0.1));
  const step = home ? 1.15 : 1.05;
  bays(c, v, step, (u, dim) => {
    pane(k, u, v.h * 0.28, home ? 0.34 : 0.36, v.h * 0.52, { shape: 'point', frame: SILVER, bars: 'lead', dim, stain: home ? undefined : STAIN, sill: true });
  });
  if (!home && v.kind !== 'upper') piers(c, v, step, v.h * 0.72, lit(col, 0.05), { cap: v.kind === 'drum' ? (x, y, z) => needle(k, x, y, z + 0.1, 0.8, 0.06, col) : undefined });
  if (v.under) return;
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  if (v.kind === 'forge') {
    const [x, y] = mid(v);
    if (c.f.side === 'S') k.south(x, v.y1 + 0.02, 0);
    else k.east(v.x1 + 0.02, y, 0);
    gateway(k, 0, 0.05, 0.95, 1.05, { shape: 'point', col: [40, 30, 34], frame: SILVER, kind: 'veil', rgb: [255, 96, 60], dim: c.dim * 0.4 });
    k.lamps.push({ x: x + 0.7, y: y + 0.9, r: 3.2, rgb: [255, 110, 80] });
  }
  gothRoof(k, v, top(v), Math.min(2.7, w * (home ? 0.72 : 0.68)), roof, col, !home);
  if (v.kind === 'forge' || (home && v.kind === 'main')) {
    const [x, y] = mid(v);
    k.chimney(x + 0.4, y - w * 0.22, top(v) + 0.4, top(v) + w * 0.72 + 0.35, darker(col, 0.1), 0.3);
  }
}
const HOMES = new Set(['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent']);

/** Yard behind an iron fence, a black tree and headstones for targets. */
function grave(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.06, [104, 100, 112]);
  const [x, y] = mid(v);
  fence(k, v.x0, v.y0, v.x1, v.y0);
  fence(k, v.x0, v.y0, v.x0, v.y1);
  plinth(k, x, y, 0.3, 0.06, 0.2, STONE[1]);
  statue(k, x, y, 0.32, 0.95, [150, 146, 160], 'sword', { hood: true });
  fence(k, v.x1, v.y0, v.x1, v.y1);
}
function fence(k: Kit, x0: number, y0: number, x1: number, y1: number, z = 0.06): void {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.15));
  const c = css(TONE.metal);
  for (const h of [0.14, 0.52]) k.line([x0, y0, z + h], [x1, y1, z + h], c, 0.026);
  for (let i = 0; i <= n; i++) {
    const [x, y] = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n];
    const post = i % 5 === 0;
    k.line([x, y, z], [x, y, z + (post ? 0.78 : 0.64)], c, post ? 0.05 : 0.024);
  }
}

/** Pointed doorway under its own steep gable. */
function portal(c: Ctx, w = 0.85, h = 1.38, grand = false): void {
  const { k, f } = c;
  const col = lit(STONE[c.v], 0.08);
  const z = grand ? 0.24 : 0.1;
  if (grand) steps(k, f, w + 0.7, 3, z, lit(col, 0.05), 0, 0.11);
  onFront(k, f, 0.03);
  const { g } = k;
  const p = w / 2 + 0.3;
  const hh = z + h;
  g.beginPath();
  g.moveTo(-p, 0);
  g.lineTo(-p, hh * 0.78);
  g.lineTo(0, hh + w * 0.95);
  g.lineTo(p, hh * 0.78);
  g.lineTo(p, 0);
  g.closePath();
  g.save();
  g.clip();
  g.translate(-p, 0);
  masonry(k, p * 2, hh + w, col, false);
  g.restore();
  g.fillStyle = `rgba(22,24,56,${c.dim * 0.9})`;
  g.fill();
  g.strokeStyle = css(k.snow ? [234, 240, 252] : lit(SILVER, -c.dim));
  g.lineWidth = 0.09;
  g.beginPath();
  g.moveTo(-p - 0.06, hh * 0.78 - 0.04);
  g.lineTo(0, hh + w * 0.95);
  g.lineTo(p + 0.06, hh * 0.78 - 0.04);
  g.stroke();
  // three receding arches
  for (const [d, a] of [[0.25, 0.3], [0.17, 0.5], [0.09, 0.7]] as const) {
    shapePath(g, 'point', 0, z, w, h, d);
    g.strokeStyle = css(darker(col, 0.55), a);
    g.lineWidth = 0.03;
    g.stroke();
  }
  gateway(k, 0, z, w, h, { shape: 'point', col: [92, 34, 44], frame: SILVER, kind: 'double', t: 0.08, dim: c.dim });
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) hang(k, ...fp(f, q * (p + 0.1), 0.18), h * 1.02 + z, 0.14, TONE.light, TONE.metal, 1.1, 2.2);
}

function common(c: Ctx): void {
  const home = HOMES.has(c.b.purpose);
  yard(c.k, c.k.snow ? [206, 212, 228] : [92, 88, 100], 0.4, 0.2);
  for (const v of plan(c, home ? 1.6 : 1.85)) volume(c, v);
  portal(c, home ? 0.8 : 1, home ? 1.25 : 1.5);
  if (home) sign(c, -0.98, 1.2, 0.2, 0.14);
  else sign(c, 0, 2.08, 0.24, 0.1);
  dress(c, { gap: home ? 0.98 : 1.1, d: 0.3 });
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  slab(k, 0.12, 0.12, W - 0.12, D - 0.12, 0, 0.06, [118, 112, 126], 0.5);
  fair(c, (x, y, w, d, i) => {
    hip(k, { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2 }, 1.42, 0.95, 0, 0.1, (ww, hh) => slates(k, ww, hh, SLATE[i % 4], 0.13, 0.14, 0.5), SILVER, (ww, hh) => {
      k.g.fillStyle = css(i % 2 ? TONE.cloth : TONE.cloth2);
      k.g.fillRect(0, 0, ww, hh);
      pane(k, ww / 2, hh * 0.12, 0.3, 0.3, { shape: 'circle', frame: SILVER, bars: 'rose', stain: STAIN, lit: true });
    });
  }, (x, y) => {
    basin(k, x, y, 0.62, 0.06, 0.24, STONE[2], [120, 26, 40], [220, 60, 70]);
    needle(k, x, y, 0.2, 2.5, 0.12, STONE[0]);
  });
  for (const u of f.side === 'S' ? [-0.95, 0.95] : [0.95, -0.95]) needle(k, ...fp(f, u, -0.05), 0, 2.4, 0.13, STONE[c.v]);
  chain(k, [...fp(f, -0.95, -0.05), 1.5], [...fp(f, 0.95, -0.05), 1.5], 0.16, TONE.metal);
  hang(k, ...fp(f, 0, -0.05), 1.36, 0.05, TONE.light, TONE.metal, 1.3, 2.6);
  sign(c, 0, 1.02, 0.22, 0);
  dress(c, { gap: 1.25 });
}

function temple(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.3);
  const s = Math.min(q.l, q.r);
  yard(k, k.snow ? [206, 212, 228] : [92, 88, 100], 0.4, 0.15);
  const col = STONE[1];
  // cathedral: high nave, low aisles, twin towers
  const aisle = Math.min(s, 2.9);
  const list = [
    vol(f, -aisle, -1.15, -q.back, -1.3, 0, 1.5, 'wing'), vol(f, 1.15, aisle, -q.back, -1.3, 0, 1.5, 'wing'),
    vol(f, -1.15, 1.15, -q.back, -0.02, 0, 3, 'main', true),
    vol(f, -2.25, -1.15, -1.25, -0.02, 0, 3.7, 'tower'), vol(f, 1.15, 2.25, -1.25, -0.02, 0, 3.7, 'tower'),
  ];
  for (const v of order(list)) {
    if (v.kind === 'tower') {
      tower(c, v, lit(col, 0.05), SLATE[0], 1.15);
      continue;
    }
    block(k, v, 0.02, (w, h) => masonry(k, w, h, col), lit(col, 0.1));
    bays(c, v, 0.95, (u, dim) => pane(k, u, v.h * (v.kind === 'main' ? 0.56 : 0.22), 0.34, v.h * (v.kind === 'main' ? 0.32 : 0.6), { shape: 'point', frame: SILVER, bars: 'lead', stain: STAIN, dim, lit: true }));
    if (v.kind === 'wing') {
      piers(c, v, 0.95, 1.25, lit(col, 0.05), { cap: (x, y, z) => needle(k, x, y, z + 0.1, 0.9, 0.06, col) });
      slabRoof(k, v, SLATE[0]);
    } else gothRoof(k, v, top(v), 1.9, SLATE[0], col);
  }
  onFront(k, f, 0.03);
  pane(k, 0, 2.3, 1.05, 1.05, { shape: 'circle', frame: SILVER, bars: 'rose', stain: STAIN, lit: true, dim: c.dim, t: 0.09 });
  portal(c, 1.05, 1.5, true);
  dress(c, { gap: 1.15, d: 0.3 });
}
function slabRoof(k: Kit, v: Vol, col: RGB): void {
  hip(k, v, top(v), 0.5, 0.5, 0.06, (w, h) => slates(k, w, h, col, 0.15, 0.15, 0.5), lit(col, 0.12));
}

function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.25);
  const col = STONE[0];
  yard(k, k.snow ? [206, 212, 228] : [92, 88, 100], 0.45, 0.1);
  const B = -q.back;
  const list: Vol[] = [
    vol(f, -q.l + 0.5, q.r - 0.5, B, -2.4, 0, 3.3, 'drum'),
    vol(f, -q.l, -q.l + 1.5, B, B + 1.5, 0, 6, 'tower'),
    vol(f, q.r - 1.5, q.r, B, B + 1.5, 0, 5.2, 'tower'),
    vol(f, -1.6, 1.6, B + 0.6, -2.9, 3.3, 2.2, 'upper'),
    vol(f, -q.l + 0.2, -1.3, -2.4, -0.9, 0, 1.9, 'wing'),
    vol(f, 1.3, q.r - 0.2, -2.4, -0.9, 0, 1.9, 'wing'),
    vol(f, -1.3, 1.3, -2.4, 0, 0, 2.7, 'main', true),
  ];
  for (const v of order(list)) {
    if (v.kind === 'tower') {
      tower(c, v, lit(col, 0.05), SLATE[0], 1.05);
      continue;
    }
    block(k, v, 0.02, (w, h) => masonry(k, w, h, v.kind === 'wing' ? STONE[1] : col), lit(col, 0.1));
    bays(c, v, 1.05, (u, dim) => pane(k, u, v.h * (v.kind === 'drum' ? 0.5 : 0.28), 0.38, v.h * (v.kind === 'drum' ? 0.38 : 0.52), { shape: 'point', frame: SILVER, bars: 'lead', stain: STAIN, dim, lit: true, sill: true }));
    if (v.kind !== 'upper' && v.kind !== 'main') piers(c, v, 1.05, v.h * 0.78, lit(col, 0.05), { cap: (x, y, z) => needle(k, x, y, z + 0.1, 0.85, 0.06, col) });
    if (v.kind === 'wing') parapet(k, v, top(v), lit(col, 0.06), darker(col, 0.3), { h: 0.16, teeth: 0.55, spike: true });
    else if (v.kind === 'drum') parapet(k, v, top(v), lit(col, 0.06), darker(SLATE[0], 0.1), { h: 0.16, teeth: 0.7, spike: true });
    else {
      gothRoof(k, v, top(v), v.kind === 'upper' ? 2.1 : 1.8, SLATE[0], col);
      if (v.kind === 'upper') {
        const [x, y] = mid(v);
        prism(k, x, y, 0.36, 8, top(v) + 1.5, top(v) + 2.7, 0.34, lit(col, 0.05), { paint: (w) => pane(k, w / 2, 0.35, w * 0.5, 0.65, { shape: 'point', frame: SILVER, bars: 'none', lit: true }) });
        spire(k, x, y, 0.48, 8, top(v) + 2.7, top(v) + 4.7, SLATE[1], SILVER);
      }
    }
  }
  // corner turrets of the gatehouse
  for (const u of f.side === 'S' ? [-1.42, 1.42] : [1.42, -1.42]) {
    const [x, y] = fp(f, u, -0.12);
    lathe(k, x, y, [[0.3, 0], [0.26, 0.2], [0.26, 2.9], [0.34, 3.05], [0.34, 3.2]], lit(col, 0.05));
    for (let i = 1; i < 14; i++) ring(k, x, y, 0.262, 0.2 + i * 0.19, css(darker(col, 0.5), 0.4), 0.012);
    ring(k, x, y, 0.34, 3.12, css(SILVER), 0.035);
    spire(k, x, y, 0.4, 10, 3.2, 4.9, SLATE[1], SILVER, { rows: 8 });
  }
  onFront(k, f, 0.04);
  portal(c, 1.15, 1.6, true);
  onFront(k, f, 0.06);
  plaque(k, 0, 2.5, 0.28, 'crown', 'shield', TONE.cloth, SILVER, c.dim * 0.6);
  // hooded watchers and a well of dark wine
  for (const u of f.side === 'S' ? [-2.5, 2.5] : [2.5, -2.5]) {
    const [x, y] = fp(f, u, -0.3);
    plinth(k, x, y, 0.3, 0, 0.5, STONE[1]);
    statue(k, x, y, 0.56, 1.15, [160, 156, 172], 'sword', { hood: true, wings: true });
  }
  dress(c, { gap: 1.62, d: 0.32 });
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.75, sand: [128, 110, 112],
    wallPaint: (w, h) => {
      masonry(k, w, h, STONE[0]);
      pane(k, w / 2, h * 0.24, Math.min(0.42, w * 0.55), h * 0.5, { shape: 'point', frame: SILVER, bars: 'lead', stain: STAIN });
    },
    post: (x, y, z) => {
      needle(k, x, y, z - 0.05, 1.3, 0.12, STONE[1]);
      hang(k, x + 0.15, y + 0.15, z + 0.35, 0.06, TONE.light, TONE.metal, 1, 1.8);
    },
    gate: () => {
      portal(c, 1.05, 1.45);
      onFront(k, f, 0.06);
      plaque(k, 0, 1.98, 0.22, 'swords', 'shield', TONE.cloth, SILVER, c.dim);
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
export const HEIGHT = { palace: 11, temple: 7.2, arena: 4, hall: 8, home: 5.6 };
void [fbox, vary, BLOOD];
