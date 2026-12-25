/** Dwarves: halls cut into living rock. Leaning walls of big blocks, square pillars, trapezoid gates, runes that glow, fire everywhere. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { ashlar, bays, block, fair, hip, mid, order, plan, plinth, reach, slates, statue, top, vol, type Vol } from './mass';
import { brazier, css, darker, fbox, field, flame, fp, gateway, glyphs, halo, keg, lathe, lighter, lit, onFront, pane, plaque, ring, slab, steps, vary, yard, type Kit, type RGB } from './parts';

const STONE: RGB[] = [[146, 138, 132], [134, 130, 130], [154, 136, 116], [140, 130, 122]];
const ROCK: RGB = [96, 92, 98];
const GOLDEN: RGB = [226, 178, 84];
const BRONZE: RGB = [168, 116, 66];
const RUNE: RGB = [255, 176, 82];

export const TONE: Tone = {
  wall: STONE[0], trim: GOLDEN, wood: [112, 80, 56], metal: [136, 128, 122], cloth: [138, 44, 40], cloth2: [44, 74, 112], roof: [92, 98, 114], light: [255, 186, 96], fire: [255, 148, 52], sign: 'slab',
};

/** Wall of dressed blocks with flat pillars and a rune band under the edge. */
function stoneWall(k: Kit, w: number, h: number, col: RGB, o: { pil?: number; band?: boolean } = {}): void {
  const { g } = k;
  ashlar(k, w, h, col, 0.5, 0.28);
  if (o.pil) {
    const n = Math.max(1, Math.round(w / o.pil));
    for (let i = 0; i <= n; i++) {
      const u = Math.max(0.12, Math.min(w - 0.12, (w * i) / n));
      const c = lit(col, 0.12);
      g.fillStyle = css(darker(col, 0.55), 0.7);
      g.fillRect(u - 0.15, 0, 0.34, h);
      g.fillStyle = css(c);
      g.fillRect(u - 0.15, 0, 0.28, h);
      g.fillStyle = css(lit(c, 0.35), 0.7);
      g.fillRect(u - 0.15, 0, 0.03, h);
      g.fillStyle = css(darker(c, 0.4), 0.5);
      for (let y = 0.32; y < h; y += 0.36) g.fillRect(u - 0.15, y, 0.28, 0.018);
      g.fillStyle = css(BRONZE);
      g.fillRect(u - 0.18, 0, 0.34, 0.1);
      g.fillRect(u - 0.18, h - 0.42, 0.34, 0.07);
    }
  }
  if (o.band !== false) {
    g.fillStyle = css(darker(col, 0.42));
    g.fillRect(0, h - 0.33, w, 0.28);
    g.fillStyle = css(GOLDEN);
    g.fillRect(0, h - 0.35, w, 0.028);
    g.fillRect(0, h - 0.07, w, 0.035);
    glyphs(k, 0.1, w - 0.1, h - 0.2, 0.078, lighter(RUNE, 0.1), RUNE);
  }
}

/** Uneven rock grown over a block: shelves and cracks, not a smooth hill. */
function crag(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, h: number, seed: number, step = 0.15): void {
  const [x0, y0, x1, y1] = [v.x0 - 0.04, v.y0 - 0.04, v.x1 + 0.04, v.y1 + 0.04];
  const n = (x: number, y: number): number => Math.sin(x * 2.1 + seed) * Math.cos(y * 1.7 + seed * 2) * 0.5 + Math.sin(x * 4.7 - y * 3.1 + seed) * 0.22;
  field(k, x0, y0, x1, y1, step, (x, y) => {
    const e = Math.min(x - x0, x1 - x, y - y0, y1 - y);
    const ridge = Math.min(1, (e + 0.02) / (0.24 + 0.16 * (n(x * 2, y * 2) + 0.6)));
    const c = 1 - 0.55 * Math.max(Math.abs((x * 2 - x0 - x1) / (x1 - x0)), Math.abs((y * 2 - y0 - y1) / (y1 - y0))) ** 2;
    const raw = h * c * (0.72 + 0.34 * n(x, y)) * Math.max(0, ridge) ** 0.7;
    const s = 0.24;
    return z + Math.max(0, (Math.floor(raw / s) + Math.min(1, ((raw / s) % 1) * 2.4)) * s);
  }, (x, y, _z, up) => {
    const c = vary(k, ROCK, 0.05);
    return up > 0.86 && n(x * 1.3, y * 1.3) > -0.1 ? (k.snow ? [226, 234, 246] : [104, 112, 78]) : up > 0.86 ? lit(c, 0.1) : c;
  }, 0.07);
}

/** Steps of thick slabs, narrower toward the top, with a capstone. */
function corbel(k: Kit, v: Vol, z: number, col: RGB, n = 3): number {
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  const q = (w * 0.78) / 2 / n;
  let zz = z;
  for (let i = 0; i < n; i++) {
    const o = -0.1 + i * q;
    const h = 0.24;
    slab(k, v.x0 + o, v.y0 + o, v.x1 - o, v.y1 - o, zz, zz + h, lit(col, i * 0.03), 0.62);
    k.line([v.x0 + o, v.y1 - o, zz + h], [v.x1 - o, v.y1 - o, zz + h], css(i ? lit(col, 0.35) : GOLDEN), 0.03);
    zz += h;
  }
  return zz;
}
function stack(k: Kit, x: number, y: number, z0: number, z1: number, s: number, fire = false): void {
  k.box(x - s, y - s, x + s, y + s, z0, z1, [112, 104, 104], (w, h) => ashlar(k, w, h, [112, 104, 104], 0.26, 0.17));
  k.box(x - s * 1.25, y - s * 1.25, x + s * 1.25, y + s * 1.25, z1, z1 + 0.12, BRONZE);
  k.poly([[x - s * 0.7, y - s * 0.7, z1 + 0.125], [x + s * 0.7, y - s * 0.7, z1 + 0.125], [x + s * 0.7, y + s * 0.7, z1 + 0.125], [x - s * 0.7, y + s * 0.7, z1 + 0.125]], '#1a1416');
  if (fire) flame(k, x, y, z1 + 0.1, 0.45, TONE.fire, 1.6);
  k.smoke.push([x, y, z1 + 0.2]);
}

function volume(c: Ctx, v: Vol): void {
  const { k } = c;
  const col = STONE[(c.v + (v.kind === 'tower' ? 1 : 0)) % 4];
  const [x, y] = mid(v);
  if (v.kind === 'yard') return court(c, v);
  const halls = !['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'].includes(c.b.purpose);
  block(k, v, v.kind === 'tower' ? 0.16 : 0.09, (w, h) => stoneWall(k, w, h, col, { pil: v.kind === 'tower' ? 0 : 1.5, band: v.kind !== 'wing' }), lit(col, 0.1));
  if (v.kind === 'forge') return furnace(c, v, col);
  const tall = v.kind === 'tower' || v.kind === 'drum';
  bays(c, v, 1.5, (u, dim) => {
    const h = tall ? 0.95 : 0.62;
    if (tall) pane(k, u, v.h * 0.5, 0.36, h, { shape: 'trap', frame: BRONZE, bars: 'cross', dim });
    else pane(k, u, v.h * 0.3, 0.46, h, { shape: 'trap', frame: BRONZE, bars: 'cross', dim, sill: true });
  }, { d: -0.02 });
  if (v.under) return;
  if (v.kind === 'tower') {
    const z = corbel(k, v, top(v), col, 2);
    brazier(k, x, y, z - 0.02, BRONZE, TONE.fire, 1.5, 3);
  } else if (halls || v.kind === 'drum') {
    crag(k, v, top(v), v.kind === 'drum' ? 1.9 : 1.35, x * 3 + c.v);
    if (c.b.purpose !== 'storage') stack(k, x + (v.x1 - v.x0) * 0.22, y - (v.y1 - v.y0) * 0.1, top(v) + 0.5, top(v) + 1.7, 0.16);
  } else {
    const z = corbel(k, v, top(v), v.kind === 'wing' ? TONE.roof : lit(TONE.roof, 0.05 * c.v), v.kind === 'wing' ? 2 : 3);
    if (v.kind !== 'wing') stack(k, x + 0.25, y - 0.1, z - 0.3, z + 0.45, 0.15);
  }
}
function court(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.08, [120, 112, 104]);
  const t = 0.18;
  const col = STONE[c.v];
  const tex = (w: number, h: number): void => ashlar(k, w, h, col, 0.34, 0.2);
  k.box(v.x0, v.y0, v.x1, v.y0 + t, 0.08, 0.7, col, tex);
  k.box(v.x0, v.y0, v.x0 + t, v.y1, 0.08, 0.7, col, tex);
  const [x, y] = mid(v);
  lathe(k, x, y, [[0.5, 0.08], [0.5, 0.2], [0.42, 0.24]], lit(col, 0.1), { top: [150, 122, 86] });
  plinth(k, x, y, 0.13, 0.24, 0.5, BRONZE);
  for (const [a, b] of [[v.x1 - 0.12, v.y0 + 0.2], [v.x0 + 0.2, v.y1 - 0.12], [v.x1 - 0.12, v.y1 - 0.12]]) brazier(k, a, b, 0.08, BRONZE, TONE.fire, 0.9, 1.8);
}
/** Open furnace mouth with chimneys. */
function furnace(c: Ctx, v: Vol, col: RGB): void {
  const { k, f } = c;
  const [x, y] = mid(v);
  const w = f.side === 'S' ? v.x1 - v.x0 : v.y1 - v.y0;
  if (f.side === 'S') k.south(x, v.y1 + 0.01, 0);
  else k.east(v.x1 + 0.01, y, 0);
  gateway(k, 0, 0.16, Math.min(1.15, w * 0.6), 0.85, { shape: 'trap', col: [40, 30, 30], frame: BRONZE, kind: 'veil', rgb: [255, 132, 44], t: 0.13, dim: c.dim * 0.4 });
  const [lx, ly] = f.side === 'S' ? [x, v.y1 + 0.5] : [v.x1 + 0.5, y];
  k.lamps.push({ x: lx, y: ly, r: 3.6, rgb: [255, 140, 60] });
  halo(k, lx, ly, 0.3, 1, [255, 130, 50], 0.5);
  const z = corbel(k, v, top(v), darker(col, 0.15), 2);
  stack(k, x - 0.4, y - 0.4, z - 0.24, z + 1.6, 0.24, true);
  stack(k, x + 0.42, y - 0.1, z - 0.24, z + 1, 0.2);
}

/** Gate with square pillars and a heavy lintel. s = scale. */
function portal(c: Ctx, w = 0.86, h = 1.36, o: { lintel?: boolean; z?: number } = {}): void {
  const { k, f } = c;
  const col = lit(STONE[c.v], 0.06);
  onFront(k, f, 0.02);
  gateway(k, 0, o.z ?? 0.06, w, h, { shape: 'trap', col: [116, 106, 100], frame: GOLDEN, kind: 'stone', t: 0.1, dim: c.dim });
  const p = w / 2 + 0.24;
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    fbox(k, f, q * p - 0.13, q * p + 0.13, 0.02, 0.26, 0, h + 0.16, col, (ww, hh) => {
      ashlar(k, ww, hh, col, 0.4, 0.3);
      glyphs(k, 0.02, ww - 0.02, hh * 0.55, 0.08, RUNE, RUNE);
      glyphs(k, 0.02, ww - 0.02, hh * 0.32, 0.08, RUNE, RUNE);
    });
    fbox(k, f, q * p - 0.17, q * p + 0.17, 0, 0.3, h + 0.16, h + 0.24, BRONZE);
  }
  if (o.lintel !== false) {
    fbox(k, f, -p - 0.24, p + 0.24, 0, 0.32, h + 0.24, h + 0.56, col, (ww, hh) => {
      ashlar(k, ww, hh, col, 0.6, hh);
      if (ww > 0.6) {
        k.g.strokeStyle = css(GOLDEN);
        k.g.lineWidth = 0.025;
        k.g.strokeRect(0.05, 0.05, ww - 0.1, hh - 0.1);
      }
    });
  }
}

function common(c: Ctx): void {
  const home = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'].includes(c.b.purpose);
  yard(c.k, [104, 100, 96], 0.45, 0.2);
  for (const v of plan(c, home ? 1.5 : 1.75)) volume(c, v);
  if (home) {
    portal(c, 0.8, 1.22, { lintel: true });
    sign(c, 0, 1.62, 0.2, 0.33);
  } else {
    portal(c, 1, 1.42);
    sign(c, 0, 1.84, 0.26, 0.34);
  }
  dress(c, { gap: home ? 0.95 : 1.05, d: 0.26 });
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  slab(k, 0.12, 0.12, W - 0.12, D - 0.12, 0, 0.06, [118, 112, 110], 0.6);
  fair(c, (x, y, w, d, i) => {
    const col = STONE[i % 4];
    slab(k, x - w / 2 - 0.12, y - d / 2 - 0.12, x + w / 2 + 0.12, y + d / 2 + 0.14, 1.42, 1.58, col, 0.7);
    hip(k, { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2 }, 1.58, 0.4, 0.45, 0.02, (ww, hh) => slates(k, ww, hh, i % 2 ? TONE.roof : [116, 74, 62], 0.14, 0.18), GOLDEN);
  }, (x, y) => {
    plinth(k, x, y, 0.42, 0.06, 0.26, STONE[1]);
    k.box(x - 0.2, y - 0.2, x + 0.2, y + 0.2, 0.38, 2.1, STONE[0], (w, h) => {
      ashlar(k, w, h, STONE[0], 0.4, 0.3);
      for (let i = 0; i < 4; i++) glyphs(k, 0.03, w - 0.03, 0.3 + i * 0.4, 0.12, RUNE, RUNE);
    });
    brazier(k, x, y, 2.08, BRONZE, TONE.fire, 1.5, 3.4);
  });
  const [a, b] = [fp(f, -0.85, -0.05), fp(f, 0.85, -0.05)];
  for (const [x, y] of f.side === 'S' ? [a, b] : [b, a]) {
    plinth(k, x, y, 0.2, 0, 1.6, STONE[c.v]);
    k.lamps.push({ x, y, r: 2, rgb: TONE.light });
  }
  fbox(k, f, -1.15, 1.15, -0.22, 0.12, 1.66, 1.94, STONE[c.v], (w, h) => {
    ashlar(k, w, h, STONE[c.v], 0.6, h);
    glyphs(k, 0.1, w - 0.1, h / 2, 0.08, RUNE, RUNE);
  });
  sign(c, 0, 1.4, 0.24, 0.13);
  dress(c, { gap: 1.25 });
}

function temple(c: Ctx): void {
  const { k, f, W } = c;
  const q = reach(c, 0.3);
  const col = STONE[1];
  slab(k, 0.15, 0.15, W - 0.15, f.at, 0, 0.16, lit(col, -0.05), 0.6);
  const r = Math.min(q.l, q.r, q.back / 2) * 0.98;
  const [x, y] = fp(f, 0, -q.back / 2);
  // round shrine of the ever-burning forge
  const drum = [[r * 1.02, 0.16], [r, 0.3], [r * 0.92, 2.1]] as const;
  lathe(k, x, y, drum, col);
  for (let i = 0; i < 9; i++) ring(k, x, y, r * (1 - 0.0108 * i), 0.4 + i * 0.2, css(darker(col, 0.5), 0.5), 0.014);
  k.screen();
  for (let i = 0; i < 9; i++) for (let j = 0; j < 14; j++) {
    const a = Math.PI * ((j + (i % 2) * 0.5) / 14) * 1.05 - Math.PI * 0.27;
    const R = r * (1 - 0.0045 * i * 2.4);
    k.line([x + Math.cos(a) * R, y + Math.sin(a) * R, 0.4 + i * 0.2], [x + Math.cos(a) * R, y + Math.sin(a) * R, 0.6 + i * 0.2], css(darker(col, 0.5), 0.4), 0.013);
  }
  ring(k, x, y, r * 0.94, 1.86, css(GOLDEN), 0.05);
  lathe(k, x, y, [[r * 1.02, 2.1], [r * 1.05, 2.18], [r * 1.05, 2.36]], lit(col, 0.08));
  ring(k, x, y, r * 1.05, 2.24, css(GOLDEN), 0.03);
  const prof: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const R = r * (0.98 - i * 0.12);
    prof.push([R, 2.36 + i * 0.22], [R, 2.36 + i * 0.22 + 0.2]);
  }
  lathe(k, x, y, prof, TONE.roof, { top: lit(TONE.roof, 0.2) });
  for (let i = 0; i < 6; i++) ring(k, x, y, r * (0.98 - i * 0.12), 2.55 + i * 0.22, css(i % 2 ? lit(TONE.roof, 0.35) : GOLDEN), 0.028);
  brazier(k, x, y, 3.66, BRONZE, TONE.fire, 2.6, 5);
  // square pillars around the drum with fire on them
  for (const a of [Math.PI * 0.98, Math.PI * 0.72, Math.PI * 0.28, Math.PI * 0.02, -Math.PI * 0.2]) {
    const [px, py] = [x + Math.cos(a) * r * 1.12, y + Math.sin(a) * r * 1.12];
    if (Math.abs(f.side === 'S' ? px - x : py - y) < 0.7 || px > W - 0.2) continue;
    k.box(px - 0.15, py - 0.15, px + 0.15, py + 0.15, 0.16, 2.15, lit(col, 0.12), (w, h) => {
      ashlar(k, w, h, lit(col, 0.12), 0.5, 0.33);
      for (let i = 0; i < 3; i++) glyphs(k, 0.02, w - 0.02, 0.55 + i * 0.5, 0.1, RUNE, RUNE);
    });
    k.box(px - 0.2, py - 0.2, px + 0.2, py + 0.2, 2.15, 2.25, BRONZE);
  }
  // porch
  const p = vol(f, -0.95, 0.95, -r * 0.45, -0.02, 0, 1.95);
  block(k, p, 0.05, (w, h) => stoneWall(k, w, h, lit(col, 0.05)), lit(col, 0.14));
  corbel(k, p, 1.95, TONE.roof, 2);
  portal(c, 1.05, 1.45, { lintel: false, z: 0.1 });
  onFront(k, f, 0.06);
  plaque(k, 0, 1.92, 0.24, 'sun', 'slab', darker(TONE.cloth, 0.3), GOLDEN, c.dim);
  dress(c, { gap: 1.2 });
}

function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.2);
  const col = STONE[0];
  yard(k, [104, 100, 96], 0.5, 0.1);
  const B = -q.back;
  // the mountain
  const list: Vol[] = [
    vol(f, -q.l, q.r, B, -1.75, 0, 2.7, 'main'),
    vol(f, -q.l + 0.7, q.r - 0.7, B + 0.35, -2.5, 2.7, 1.9, 'upper'),
    vol(f, -1.7, 1.7, B + 0.7, -3.1, 4.6, 1.5, 'drum'),
    vol(f, -1.35, 1.35, -1.75, 0, 0, 2.95, 'main', true),
    vol(f, -q.l, -q.l + 1.25, -1.75, -0.5, 0, 3.6, 'tower'),
    vol(f, q.r - 1.25, q.r, -1.75, -0.5, 0, 3.6, 'tower'),
  ];
  for (const v of order(list)) {
    const gate = v.door;
    const w = v.kind === 'tower' ? 0.18 : 0.1;
    block(k, v, w, (ww, h) => stoneWall(k, ww, h, gate ? lit(col, 0.08) : v.kind === 'upper' ? STONE[1] : col, { pil: v.kind === 'tower' ? 0 : gate ? 0 : 1.25 }), lit(col, 0.1));
    if (!gate) bays(c, v, 1.25, (u, dim) => pane(k, u, v.h * 0.32, 0.4, v.kind === 'tower' ? 1.1 : v.h * 0.4, { shape: 'trap', frame: GOLDEN, dim, lit: true }), { d: -0.03 });
    if (v.kind === 'main' && !gate) crag(k, v, top(v), 0.85, 2.2, 0.17);
    if (v.kind === 'upper') crag(k, v, top(v), 0.8, 5.1, 0.17);
    if (v.kind === 'drum') {
      const z = corbel(k, v, top(v), TONE.roof, 3);
      const [x, y] = mid(v);
      brazier(k, x, y, z, GOLDEN, TONE.fire, 2.8, 5);
    }
    if (v.kind === 'tower') brazier(k, ...mid(v), corbel(k, v, top(v), TONE.roof, 2), BRONZE, TONE.fire, 1.7, 3);
    if (gate) {
      corbel(k, v, top(v), TONE.roof, 2);
      onFront(k, f, -0.06);
      plaque(k, 0, 2.34, 0.3, 'crown', 'shield', TONE.cloth, GOLDEN, c.dim * 0.6);
    }
  }
  portal(c, 1.3, 1.7, { lintel: false, z: 0.1 });
  // kings of old beside the gate
  for (const u of f.side === 'S' ? [-2.05, 2.05] : [2.05, -2.05]) {
    if (u < -q.l + 0.4 || u > q.r - 0.4) continue;
    const [x, y] = fp(f, u, -0.45);
    plinth(k, x, y, 0.42, 0, 0.42, STONE[1]);
    statue(k, x, y, 0.48, 1.75, [158, 152, 146], 'axe', { beard: true, crown: GOLDEN, wide: 1.25 });
  }
  dress(c, { gap: 2.85, d: 0.2 });
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.7, sand: [150, 126, 92],
    wallPaint: (w, h) => {
      ashlar(k, w, h, STONE[0], 0.4, 0.26);
      k.g.fillStyle = css(darker(STONE[0], 0.4));
      k.g.fillRect(0, h - 0.34, w, 0.24);
      k.g.fillStyle = css(GOLDEN);
      k.g.fillRect(0, h - 0.36, w, 0.03);
      glyphs(k, 0.05, w - 0.05, h - 0.22, 0.075, RUNE, RUNE);
    },
    post: (x, y, z) => {
      k.box(x - 0.15, y - 0.15, x + 0.15, y + 0.15, z - 0.1, z + 0.55, STONE[1], (w, h) => ashlar(k, w, h, STONE[1], 0.3, 0.2));
      brazier(k, x, y, z + 0.55, BRONZE, TONE.fire, 1.1, 2.2);
    },
    gate: () => {
      portal(c, 1.15, 1.5);
      onFront(k, f, 0.34);
      plaque(k, 0, 1.92, 0.22, 'swords', 'slab', TONE.cloth, GOLDEN, c.dim);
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
export const HEIGHT = { palace: 9, temple: 6, arena: 4, hall: 6.2, home: 4.2 };
void [steps, keg];
