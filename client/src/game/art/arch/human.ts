/** Humans: walled towns of fields and guilds. Half-timbered storeys jutting out over stone, steep tile roofs, battlements, blue and gold banners. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { ashlar, bays, block, fair, mid, order, parapet, plan, plinth, reach, statue, top, vol, type Vol } from './mass';
import { beam, brazier, cloth, css, darker, fbox, flame, fp, gateway, halo, hang, lathe, leaves, lighter, lit, onFront, pane, plaque, ring, slab, spire, steps, vary, yard, type Kit, type RGB } from './parts';
import { cracks, stones, wall } from '../exteriorKit';

const PLASTER: RGB[] = [[232, 216, 182], [222, 196, 152], [236, 226, 204], [214, 178, 140]];
const OAK: RGB[] = [[96, 66, 46], [80, 58, 46], [112, 74, 46], [88, 60, 40]];
const TILE: RGB[] = [[176, 84, 54], [152, 96, 58], [140, 66, 54], [94, 110, 132]];
const STONE: RGB = [186, 176, 156];
const GREY: RGB = [160, 156, 150];
const BLUE: RGB = [62, 90, 146];
const GOLDEN: RGB = [230, 186, 84];

export const TONE: Tone = {
  wall: STONE, trim: GOLDEN, wood: [122, 84, 54], metal: [112, 114, 122], cloth: [48, 76, 142], cloth2: [176, 52, 46], roof: TILE[0], light: [255, 204, 120], fire: [255, 158, 62], sign: 'shield',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

/** Plastered oak frame on a foot of field stones. foot = height of the stones. */
function frame(k: Kit, w: number, h: number, col: RGB, oak: RGB, foot: number): void {
  const { g } = k;
  g.save();
  g.translate(0, foot);
  wall(k, 'timber', w, h - foot, col, oak);
  g.restore();
  if (foot > 0) {
    g.save();
    g.beginPath();
    g.rect(0, 0, w, foot);
    g.clip();
    stones(k, w, foot, GREY);
    g.restore();
    beam(k, 0, foot, w, foot, 0.09, darker(oak, 0.15));
  }
  const s = g.createLinearGradient(0, h, 0, h - 0.5);
  s.addColorStop(0, 'rgba(24,20,40,0.5)');
  s.addColorStop(1, 'rgba(24,20,40,0)');
  g.fillStyle = s;
  g.fillRect(0, h - 0.5, w, 0.5);
}

/** Steep gable roof over a volume; end = the gable turned to the street. */
function steep(k: Kit, v: Vol, z: number, axis: 'x' | 'y', col: RGB, o: { pitch?: number; stone?: boolean; mat?: 'tile' | 'slate' | 'thatch' | 'shingle'; plaster?: RGB; oak?: RGB; inGable?: (w: number, h: number) => void } = {}): number {
  const half = (axis === 'x' ? v.y1 - v.y0 : v.x1 - v.x0) / 2;
  const rise = half * (o.pitch ?? 1.15);
  k.gable(v.x0, v.y0, v.x1, v.y1, z, rise, axis, o.mat ?? 'tile', col, o.stone ? 'stone' : 'timber', o.stone ? STONE : (o.plaster ?? PLASTER[0]), o.oak ?? OAK[0], 0.2, o.inGable);
  return z + rise;
}

function smokestack(k: Kit, x: number, y: number, z0: number, z1: number): void {
  k.box(x - 0.17, y - 0.17, x + 0.17, y + 0.17, z0, z1, [150, 134, 122], (w, h) => ashlar(k, w, h, [150, 130, 116], 0.17, 0.1, 0.16));
  k.box(x - 0.22, y - 0.22, x + 0.22, y + 0.22, z1, z1 + 0.09, [132, 122, 114]);
  for (const [a, b] of [[-0.07, -0.05], [0.07, 0.05]]) lathe(k, x + a, y + b, [[0.06, z1 + 0.09], [0.05, z1 + 0.26]], [176, 92, 60], { top: [34, 24, 24] });
  k.smoke.push([x, y, z1 + 0.3]);
}

/** Dormer on a roof plane facing the front. */
function dormer(k: Kit, x: number, y: number, z: number, side: 'S' | 'E', col: RGB, oak: RGB, pl: RGB): void {
  const s = 0.3;
  const back = 0.55;
  const [x0, y0, x1, y1] = side === 'S' ? [x - s, y - back, x + s, y] : [x - back, y - s, x, y + s];
  k.walls(x0, y0, x1, y1, z, z + 0.5, 'plaster', pl, oak);
  if (side === 'S') k.south(x, y + 0.01, z);
  else k.east(x + 0.01, y, z);
  pane(k, 0, 0.1, 0.32, 0.36, { shape: 'rect', frame: oak, bars: 'lead', dim: side === 'E' ? 0.24 : 0 });
  k.gable(x0, y0, x1, y1, z + 0.5, 0.36, side === 'S' ? 'y' : 'x', 'tile', col, 'plaster', pl, oak, 0.1);
}

/** Flower box under a window (current plane). */
function flowers(k: Kit, u: number, v: number, w: number): void {
  const { g } = k;
  g.fillStyle = css([112, 76, 48]);
  g.fillRect(u - w / 2, v - 0.12, w, 0.1);
  for (let i = 0; i < w * 42; i++) {
    g.fillStyle = css(vary(k, i % 3 ? [96, 138, 62] : i % 2 ? [214, 72, 74] : [242, 206, 96], 0.12));
    g.beginPath();
    g.ellipse(u + (k.r() - 0.5) * w, v - 0.02 + k.r() * 0.09, 0.028, 0.026, 0, 0, 7);
    g.fill();
  }
}

/** Row of arches with teeth above: the head of a tower or a wall. */
function battlement(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, col: RGB): number {
  const o = 0.13;
  const b = { x0: v.x0 - o, y0: v.y0 - o, x1: v.x1 + o, y1: v.y1 + o };
  k.box(b.x0, b.y0, b.x1, b.y1, z, z + 0.3, lit(col, 0.05), (w, h) => {
    ashlar(k, w, h, lit(col, 0.05), 0.4, 0.3);
    const n = Math.max(3, Math.round(w / 0.27));
    k.g.fillStyle = 'rgba(30,26,44,0.62)';
    for (let i = 0; i < n; i++) {
      k.g.beginPath();
      k.g.ellipse(((i + 0.5) * w) / n, 0, w / n / 2.7, 0.15, 0, 0, Math.PI);
      k.g.fill();
    }
  });
  parapet(k, b, z + 0.3, lit(col, 0.08), darker(col, 0.25), { h: 0.14, teeth: 0.42, out: 0.02 });
  return z + 0.3;
}

/** Round tower of dressed stone; roof = pointed cap, else battlements. */
function round(k: Kit, x: number, y: number, r: number, z1: number, cap: RGB | null, o: { slit?: number[]; flag?: boolean; rise?: number } = {}): void {
  lathe(k, x, y, [[r * 1.16, 0], [r * 1.02, 0.34], [r, 0.4]], darker(STONE, 0.1));
  k.cyl(x, y, r, 0.38, z1, STONE, { stones: true });
  ring(k, x, y, r * 1.01, z1 * 0.52, css(lit(STONE, 0.25)), 0.05);
  for (const a of o.slit ?? [Math.PI * 0.62, Math.PI * 0.2]) for (const q of [0.3, 0.66]) {
    const dim = onRoundWin(k, x, y, r, a);
    pane(k, 0, z1 * q, 0.16, 0.5, { shape: 'round', frame: lit(STONE, 0.2), bars: 'none', dim });
  }
  lathe(k, x, y, [[r, z1 - 0.24], [r * 1.2, z1], [r * 1.2, z1 + 0.26]], lit(STONE, 0.04), { top: darker(STONE, 0.35) });
  ring(k, x, y, r * 1.2, z1 + 0.02, css(darker(STONE, 0.4), 0.7), 0.025);
  const n = Math.max(9, Math.round(r * 15));
  const t = Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2).sort((a, b) => Math.cos(a - Math.PI / 4) - Math.cos(b - Math.PI / 4));
  const tooth = (a: number): void => {
    const [px, py] = [x + Math.cos(a) * r * 1.12, y + Math.sin(a) * r * 1.12];
    k.box(px - 0.08, py - 0.08, px + 0.08, py + 0.08, z1 + 0.24, z1 + 0.44, lit(STONE, 0.06));
  };
  for (const a of t) if (Math.cos(a - Math.PI / 4) < 0) tooth(a);
  if (cap) {
    lathe(k, x, y, [[r * 0.86, z1 + 0.2], [r * 0.86, z1 + 0.62]], darker(STONE, 0.12));
    spire(k, x, y, r * 1.08, 14, z1 + 0.6, z1 + 0.6 + (o.rise ?? r * 2.5), cap, GOLDEN, { finial: !o.flag });
    if (o.flag) k.flag(x, y, z1 + 0.5 + (o.rise ?? r * 2.5), z1 + 1.35 + (o.rise ?? r * 2.5), TONE.cloth2);
  }
  for (const a of t) if (Math.cos(a - Math.PI / 4) >= 0) tooth(a);
}
function onRoundWin(k: Kit, x: number, y: number, r: number, a: number): number {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  k.plane([x + c * r * 1.01, y + s * r * 1.01, 0], [s, -c, 0], [0, 0, 1]);
  return Math.max(0, 0.32 * Math.cos(a) ** 2 - 0.02);
}

function windows(c: Ctx, v: Vol, z: number, h: number, step: number, o: { stone?: boolean; box?: boolean; w?: number } = {}): void {
  const { k } = c;
  bays(c, v, step, (u, dim, i) => {
    const w = o.w ?? 0.42;
    pane(k, u, z, w, h, { shape: o.stone ? 'round' : 'rect', frame: o.stone ? lit(STONE, 0.2) : OAK[c.v], bars: o.stone ? 'lead' : 'cross', dim, t: 0.055 });
    if (!o.stone) {
      const { g } = k;
      const sc = darker(i % 2 && c.b.purpose === 'inn' ? TONE.cloth2 : [[74, 104, 74], [58, 84, 128], [136, 56, 48], [92, 110, 66]][c.v] as RGB, dim * 1.2);
      for (const q of [-1, 1]) {
        const a = u + q * (w / 2 + 0.15) - 0.085;
        g.fillStyle = css(sc);
        g.fillRect(a, z - 0.02, 0.17, h + 0.04);
        g.fillStyle = css(lit(sc, 0.28));
        for (let y = z + 0.05; y < z + h - 0.02; y += 0.085) g.fillRect(a + 0.025, y, 0.12, 0.016);
      }
      if (o.box && i % 2 === 0) flowers(k, u, z - 0.05, w + 0.12);
    }
  }, { edge: 0.12 });
}

function volume(c: Ctx, v: Vol, home: boolean): void {
  const { k, f } = c;
  const oak = OAK[c.v];
  const pl = PLASTER[(c.v + (v.kind === 'wing' ? 1 : 0)) % 4];
  const til = home ? TILE[c.v] : ['library', 'guild', 'townhall'].includes(c.b.purpose) ? TILE[3] : TILE[c.v % 3];
  const [x, y] = mid(v);
  const long: 'x' | 'y' = v.x1 - v.x0 >= v.y1 - v.y0 ? 'x' : 'y';
  if (v.kind === 'yard') return court(c, v);
  if (v.kind === 'tower') return tower(c, v, home);
  if (v.kind === 'forge') return smithy(c, v);
  if (v.kind === 'upper') {
    // storey standing out over the one below on beam ends
    const j = 0.14;
    const w = { ...v, x1: v.x1 + (home ? 0 : 0.2) + j, y1: v.y1 + j + (home ? 0 : 0.15), x0: v.x0 - 0.05, y0: v.y0 };
    for (let a = w.x0 + 0.12; a < w.x1; a += 0.3) k.box(a - 0.04, w.y1 - 0.24, a + 0.04, w.y1 + 0.03, v.z0 - 0.09, v.z0, darker(oak, 0.1));
    for (let a = w.y0 + 0.12; a < w.y1; a += 0.3) k.box(w.x1 - 0.24, a - 0.04, w.x1 + 0.03, a + 0.04, v.z0 - 0.09, v.z0, darker(oak, 0.1));
    block(k, { ...w, h: v.h }, 0, (ww, h) => frame(k, ww, h, pl, oak, 0), null);
    windows(c, { ...w, h: v.h, door: false }, 0.42, 0.5, 1.15, { box: true });
    return roofOn(c, w, long, til, pl, oak, home);
  }
  const masonry = ['barracks', 'storage', 'warehouse', 'theatre', 'library', 'townhall'].includes(c.b.purpose) || (c.b.purpose === 'guild' && v.kind === 'main') || v.under;
  if (masonry) {
    block(k, v, 0, (w, h) => {
      ashlar(k, w, h, STONE, 0.44, 0.22, 0.1, 0.42);
      k.g.fillStyle = css(lit(STONE, 0.22));
      k.g.fillRect(0, h - 0.16, w, 0.1);
      for (let yy = 0; yy < h; yy += 0.3) for (const q of [0, 1]) {
        const s = Math.round(yy / 0.3) % 2 ? 0.2 : 0.32;
        k.g.fillStyle = css(vary(k, lit(STONE, 0.18), 0.06));
        k.g.fillRect(q ? w - s : 0, yy + 0.01, s, 0.28);
      }
    }, darker(STONE, 0.2));
    windows(c, v, v.kind === 'drum' ? v.h * 0.36 : 0.55, v.kind === 'drum' ? 1.2 : 0.72, 1.3, { stone: true, w: 0.44 });
  } else {
    block(k, v, 0, (w, h) => frame(k, w, h, pl, oak, 0.42), null);
    windows(c, v, 0.68, 0.48, 1.25, { box: home });
  }
  if (v.under) {
    if (home) parapet(k, v, top(v), lit(STONE, 0.08), [168, 146, 116], { h: 0.2 });
    return;
  }
  const turn: 'x' | 'y' = f.side === 'S' ? 'y' : 'x';
  roofOn(c, v, v.kind === 'main' && home && c.v % 2 === 0 ? turn : c.b.purpose === 'theatre' && v.kind === 'main' ? turn : long, til, pl, oak, home, masonry);
  void [x, y];
}

function roofOn(c: Ctx, v: Vol, axis: 'x' | 'y', til: RGB, pl: RGB, oak: RGB, home: boolean, stone = false): void {
  const { k, f } = c;
  const span = axis === 'x' ? v.y1 - v.y0 : v.x1 - v.x0;
  const pitch = span > 3.4 ? 0.92 : 1.12;
  const z = top(v);
  const ridge = z + (span / 2) * pitch;
  const [x, y] = mid(v);
  const chim = v.kind !== 'wing' && c.b.purpose !== 'storage';
  const q = axis === 'x' ? [x - (v.x1 - v.x0) * 0.3, y - span * 0.12] : [x - span * 0.12, y - (v.y1 - v.y0) * 0.3];
  const mat = c.b.purpose === 'cabin' || (home && c.v === 1 && v.kind === 'wing') ? 'thatch' : 'tile';
  if (chim) smokestack(k, q[0], q[1], z, ridge + 0.5);
  steep(k, v, z, axis, mat === 'thatch' ? [196, 164, 96] : til, {
    pitch, plaster: pl, oak, stone, mat,
    inGable: (w, h) => {
      if (h > 0.95) pane(k, w / 2, h * 0.2, 0.36, Math.min(0.52, h * 0.36), { shape: 'round', frame: stone ? lit(STONE, 0.2) : oak, bars: 'cross' });
    },
  });
  // dormers in long roofs
  const len = axis === 'x' ? v.x1 - v.x0 : v.y1 - v.y0;
  if (len > 3 && c.b.purpose !== 'storage' && (axis === 'x') === (f.side === 'S') && !(c.b.purpose === 'theatre')) {
    const n = Math.max(1, Math.floor(len / 1.9));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const d = 0.22;
      const zz = z + d * pitch * 1 + 0.02;
      if (axis === 'x') dormer(k, v.x0 + len * t, v.y1 - d, zz - d * pitch * 0.2, 'S', til, oak, pl);
      else dormer(k, v.x1 - d, v.y0 + len * t, zz - d * pitch * 0.2, 'E', til, oak, pl);
    }
  }
}

function tower(c: Ctx, v: Vol, home: boolean): void {
  const { k } = c;
  const [x, y] = mid(v);
  const r = (Math.min(v.x1 - v.x0, v.y1 - v.y0) / 2) * 0.94;
  const p = c.b.purpose;
  if (p === 'library' || home) return round(k, x, y, r * 0.95, v.h, home ? TILE[c.v] : TILE[3], { rise: r * 2.3 });
  block(k, v, 0.05, (w, h) => ashlar(k, w, h, STONE, 0.42, 0.24, 0.1, 0.42), STONE);
  bays(c, v, 1.4, (u, dim) => {
    if (p === 'townhall') {
      pane(k, u, v.h * 0.5, 0.5, 0.62, { shape: 'round', frame: lit(STONE, 0.2), bars: 'lead', dim });
    } else pane(k, u, v.h * 0.55, 0.18, 0.62, { shape: 'round', frame: lit(STONE, 0.15), bars: 'none', dim });
  }, { gap: p === 'townhall' ? 0.01 : 0.8 });
  const z = battlement(k, v, top(v), STONE);
  if (p === 'townhall') {
    // clock and pointed cap
    const e = 0.26;
    k.box(v.x0 + e, v.y0 + e, v.x1 - e, v.y1 - e, z, z + 1.02, PLASTER[2], (w, h) => {
      frame(k, w, h, PLASTER[2], OAK[0], 0);
      const { g } = k;
      g.fillStyle = css(GOLDEN);
      g.beginPath();
      g.arc(w / 2, h * 0.46, 0.33, 0, 7);
      g.fill();
      g.fillStyle = css([246, 240, 222]);
      g.beginPath();
      g.arc(w / 2, h * 0.46, 0.27, 0, 7);
      g.fill();
      k.glow.fillStyle = css([255, 232, 170], 0.8);
      k.glow.beginPath();
      k.glow.arc(w / 2, h * 0.46, 0.27, 0, 7);
      k.glow.fill();
      k.hasGlow = true;
      beam(k, w / 2, h * 0.46, w / 2, h * 0.46 + 0.2, 0.03, [40, 34, 40]);
      beam(k, w / 2, h * 0.46, w / 2 + 0.12, h * 0.46 - 0.04, 0.035, [40, 34, 40]);
    });
    spire(k, x, y, (v.x1 - v.x0 - 2 * e) * 0.72, 4, z + 1, z + 2.6, TILE[3], GOLDEN, { rot: Math.PI / 4, finial: false });
    k.flag(x, y, z + 2.5, z + 3.2, TONE.cloth);
  } else k.flag(x, y, z, z + 1.3, TONE.cloth2);
}

function court(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.03, [176, 146, 100], 0.2);
  const post = (x: number, y: number): void => {
    k.box(x - 0.05, y - 0.05, x + 0.05, y + 0.05, 0, 0.72, TONE.wood);
  };
  const run = (a: [number, number], b: [number, number]): void => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6));
    for (const z of [0.32, 0.58]) k.line([...a, z], [...b, z], css(TONE.wood), 0.06);
    for (let i = 0; i <= n; i++) post(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
  };
  run([v.x0 + 0.1, v.y0 + 0.1], [v.x1 - 0.1, v.y0 + 0.1]);
  const [x, y] = mid(v);
  // archery butt
  k.facing(x, y - 0.2, 0.5);
  const { g } = k;
  for (const [r, col] of [[0.42, [214, 186, 124]], [0.36, [236, 230, 212]], [0.26, [70, 104, 168]], [0.16, [196, 60, 50]], [0.07, GOLDEN]] as [number, RGB][]) {
    g.fillStyle = css(col);
    g.beginPath();
    g.arc(0, 0.1, r, 0, 7);
    g.fill();
  }
  run([v.x1 - 0.1, v.y0 + 0.1], [v.x1 - 0.1, v.y1 - 0.1]);
}

/** Open forge under a roof on posts. */
function smithy(c: Ctx, v: Vol): void {
  const { k, f } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.05, GREY);
  const w = 0.12;
  k.box(v.x0, v.y0, v.x1, v.y0 + w, 0, v.h, STONE, (ww, h) => ashlar(k, ww, h, darker(STONE, 0.15), 0.4, 0.22));
  k.box(v.x0, v.y0, v.x0 + w, v.y1, 0, v.h, STONE);
  const [x, y] = mid(v);
  const [hx, hy] = [x - 0.15, y - 0.25];
  k.box(hx - 0.55, hy - 0.45, hx + 0.55, hy + 0.45, 0.05, 0.66, GREY, (ww, h) => stones(k, ww, h, GREY));
  k.poly([[hx - 0.4, hy - 0.3, 0.67], [hx + 0.4, hy - 0.3, 0.67], [hx + 0.4, hy + 0.3, 0.67], [hx - 0.4, hy + 0.3, 0.67]], css([72, 34, 26]));
  flame(k, hx - 0.15, hy, 0.66, 0.5, [255, 130, 44]);
  flame(k, hx + 0.16, hy + 0.05, 0.66, 0.4, [255, 130, 44]);
  halo(k, hx, hy, 0.8, 1.3, [255, 140, 60], 0.6);
  const [lx, ly] = fp(f, f.side === 'S' ? x - f.c : f.c - y, 0.1);
  k.lamps.push({ x: lx, y: ly, r: 3.4, rgb: [255, 150, 70] });
  for (const [a, b] of [[v.x1 - 0.08, v.y0 + 0.1], [v.x0 + 0.08, v.y1 - 0.08], [v.x1 - 0.08, v.y1 - 0.08]]) k.box(a - 0.07, b - 0.07, a + 0.07, b + 0.07, 0, v.h, OAK[c.v]);
  smokestack(k, hx - 0.2, hy - 0.2, v.h, v.h + 1.9);
  steep(k, v, v.h, v.x1 - v.x0 >= v.y1 - v.y0 ? 'x' : 'y', TILE[(c.v + 1) % 3], { pitch: 0.75, plaster: PLASTER[1], oak: OAK[c.v] });
}

/** Stone arch with a round oak door. */
function portal(c: Ctx, w = 0.82, h = 1.3, o: { d?: number; stone?: RGB; kind?: 'plank' | 'double' | 'bars'; hood?: boolean } = {}): void {
  const { k, f } = c;
  onFront(k, f, o.d ?? 0.03);
  gateway(k, 0, 0.05, w, h, { shape: 'round', col: [128, 82, 48], frame: o.stone ?? lit(STONE, 0.1), kind: o.kind ?? 'plank', dim: c.dim, t: 0.13 });
  if (o.hood) {
    // little tiled porch roof on brackets
    const p = w / 2 + 0.28;
    const z = h + 0.22;
    const P = (u: number, d: number, zz: number): [number, number, number] => [...fp(f, u, d), zz];
    for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) k.line(P(q * (p - 0.1), 0.02, z - 0.42), P(q * (p - 0.1), 0.42, z - 0.02), css(OAK[c.v]), 0.07);
    k.poly([P(-p, 0, z + 0.34), P(p, 0, z + 0.34), P(p, 0.55, z), P(-p, 0.55, z)], css(TILE[c.v]));
    k.face([P(-p, 0.55, z), P(p, 0.55, z), P(p, 0, z + 0.34), P(-p, 0, z + 0.34)], (ww, hh) => {
      for (let y = 0, r = 0; y < hh; y += 0.13, r++) for (let x = r % 2 ? -0.07 : 0; x < ww; x += 0.14) {
        k.g.fillStyle = css(vary(k, TILE[c.v], 0.18));
        k.g.fillRect(x + 0.005, y + 0.01, 0.13, 0.12);
      }
    });
    k.poly([P(-p, 0.55, z), P(p, 0.55, z), P(p, 0.55, z - 0.07), P(-p, 0.55, z - 0.07)], css(OAK[c.v]));
  }
  hang(k, ...fp(f, w / 2 + 0.36, 0.2), h + 0.12, 0.08, TONE.light, [70, 64, 66], 1.05, 2.2);
}

function common(c: Ctx): void {
  const home = HOMES.includes(c.b.purpose);
  yard(c.k, [150, 132, 98], 0.4, 0.2);
  for (const v of plan(c, home ? 1.5 : 1.6)) volume(c, v, home);
  if (home) {
    portal(c, 0.8, 1.16, { hood: c.v % 2 === 1 });
    sign(c, -0.78, 1.36, 0.22, 0.3);
  } else {
    const drum = c.b.purpose === 'theatre' || c.b.purpose === 'barracks';
    portal(c, drum ? 1.1 : 1, 1.32, { kind: 'double' });
    sign(c, 0, 1.74, 0.26, 0.16);
  }
  if (home && c.v % 2 === 0) {
    const [x, y] = fp(c.f, 0.95, 0.1);
    leaves(c.k, x, y, 0.2, 0.3, 0.42, [92, 132, 62], { lumps: 5, flowers: c.v ? [240, 210, 110] : [226, 96, 110] });
  }
  dress(c, { gap: home ? 1.15 : 1.05, d: 0.3 });
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  slab(k, 0.1, 0.1, W - 0.1, D - 0.1, 0, 0.05, [178, 164, 140], 0.45);
  fair(c, null, (x, y) => {
    // market well with a tiled roof
    lathe(k, x, y, [[0.46, 0.05], [0.46, 0.5], [0.5, 0.52], [0.5, 0.6]], STONE, { top: [58, 92, 122] });
    ring(k, x, y, 0.47, 0.3, css(darker(STONE, 0.45), 0.6), 0.02);
    ring(k, x, y, 0.45, 0.6, css(lit(STONE, 0.3)), 0.09, true);
    for (const q of [-0.42, 0.42]) k.box(x + q - 0.05, y - 0.05, x + q + 0.05, y + 0.05, 0.5, 1.5, TONE.wood);
    k.line([x - 0.42, y, 1.25], [x + 0.42, y, 1.25], css(TONE.wood), 0.08);
    k.line([x, y, 1.25], [x, y, 0.75], css([90, 70, 50]), 0.02);
    steep(k, { x0: x - 0.5, x1: x + 0.5, y0: y - 0.36, y1: y + 0.36, z0: 0, h: 0, kind: 'main', door: false, under: false, i: 0 }, 1.5, 'x', TILE[0], { pitch: 1.1 });
  });
  const [a, b] = [fp(f, -0.95, -0.05), fp(f, 0.95, -0.05)];
  for (const [x, y] of f.side === 'S' ? [a, b] : [b, a]) {
    plinth(k, x, y, 0.17, 0, 0.4, STONE);
    k.box(x - 0.09, y - 0.09, x + 0.09, y + 0.09, 0.46, 2.1, OAK[2]);
    hang(k, x, y + 0.02, 1.7, 0.1, TONE.light, [70, 64, 66], 1, 2);
  }
  fbox(k, f, -1.15, 1.15, -0.12, 0.02, 2.02, 2.18, OAK[2]);
  onFront(k, f, 0.05);
  for (let i = 0; i < 7; i++) {
    const u = -0.93 + i * 0.31;
    if (i !== 3) cloth(k, u, 2.02, 0.26, 0.42, i % 2 ? TONE.cloth : TONE.cloth2, GOLDEN, null, 'point', c.dim);
  }
  sign(c, 0, 1.78, 0.28, 0.12);
  dress(c, { gap: 1.3 });
}

/** House of light: a wide nave with round arches, a bell tower and a golden sun. */
function temple(c: Ctx): void {
  const { k, f, W, D } = c;
  const q = reach(c, 0.35);
  const cream: RGB = [222, 212, 188];
  slab(k, 0.12, 0.12, W - 0.12, D - 0.2, 0, 0.14, [196, 186, 164], 0.4);
  const m = q.r >= q.l;
  const s = m ? 1 : -1;
  const V = (u0: number, u1: number, d0: number, d1: number, z0: number, h: number, kind: Vol['kind'], door = false): Vol => vol(f, Math.min(u0 * s, u1 * s), Math.max(u0 * s, u1 * s), d0, d1, z0, h, kind, door);
  const far = m ? q.r : q.l;
  const near = m ? q.l : q.r;
  const nave = Math.min(near, 1.75);
  const list = [V(-nave, nave, -q.back, 0, 0.14, 2.35, 'main', true), V(nave, Math.min(far, nave + 1.55), -q.back * 0.72, -q.back * 0.72 + 1.6, 0.14, 4.1, 'tower')];
  if (far > nave + 2.2) list.push(V(nave + 1.55, far, -q.back * 0.7, -q.back * 0.7 + 1.5, 0.14, 1.5, 'wing'));
  if (near > nave + 0.6) list.push(V(-near, -nave, -q.back + 0.2, -0.7, 0.14, 1.35, 'wing'));
  const paint = (w: number, h: number): void => {
    ashlar(k, w, h, cream, 0.48, 0.24, 0.07, 0.34);
    k.g.fillStyle = css(lit(cream, 0.3));
    k.g.fillRect(0, h - 0.2, w, 0.09);
    k.g.fillStyle = css(GOLDEN);
    k.g.fillRect(0, h - 0.24, w, 0.03);
  };
  const stain: RGB[] = [[70, 120, 200], [236, 190, 80], [200, 70, 74], [110, 176, 210]];
  for (const v of order(list)) {
    block(k, v, 0.03, paint, cream);
    const [x, y] = mid(v);
    if (v.kind === 'tower') {
      bays(c, v, 2, (_u, dim) => {
        pane(k, 0, 1.5, 0.3, 0.8, { shape: 'round', frame: lit(cream, 0.2), stain, bars: 'none', dim, lit: true });
      });
      // open belfry
      const z = top(v);
      k.box(v.x0 - 0.06, v.y0 - 0.06, v.x1 + 0.06, v.y1 + 0.06, z, z + 0.12, lit(cream, 0.1));
      k.poly([[v.x0, v.y0, z + 0.13], [v.x1, v.y0, z + 0.13], [v.x1, v.y1, z + 0.13], [v.x0, v.y1, z + 0.13]], css([92, 84, 86]));
      const p = 0.13;
      const post = (a: number, b: number): void => k.box(a - p, b - p, a + p, b + p, z + 0.12, z + 1.12, cream);
      post(v.x0 + p, v.y0 + p);
      post(v.x1 - p, v.y0 + p);
      post(v.x0 + p, v.y1 - p);
      lathe(k, x, y, [[0.36, z + 0.36], [0.27, z + 0.5], [0.22, z + 0.8], [0.12, z + 0.95], [0, z + 1]], GOLDEN, { shine: 0.8 });
      post(v.x1 - p, v.y1 - p);
      k.box(v.x0 - 0.1, v.y0 - 0.1, v.x1 + 0.1, v.y1 + 0.1, z + 1.1, z + 1.28, lit(cream, 0.08));
      spire(k, x, y, (v.x1 - v.x0) * 0.78, 4, z + 1.28, z + 3.1, BLUE, GOLDEN, { rot: Math.PI / 4 });
    } else {
      bays(c, v, 1.05, (_u, dim) => {
        pane(k, _u, v.kind === 'wing' ? 0.5 : 0.62, 0.36, v.kind === 'wing' ? 0.55 : 1.15, { shape: 'round', frame: lit(cream, 0.2), stain, bars: 'lead', dim, lit: true });
      }, { gap: 1.4 });
      const main = v.kind === 'main';
      const axis = main ? (f.side === 'S' ? 'y' : 'x') : v.x1 - v.x0 >= v.y1 - v.y0 ? 'x' : 'y';
      k.gable(v.x0, v.y0, v.x1, v.y1, top(v), main ? nave * 0.98 : 0.8, axis, 'slate', BLUE, 'marble', cream, GOLDEN, 0.16);
    }
    if (v.kind === 'main') {
      onFront(k, f, 0.04);
      const { g } = k;
      pane(k, 0, 1.98, 1.02, 1.02, { shape: 'circle', frame: GOLDEN, stain, bars: 'rose', dim: c.dim * 0.8, lit: true, t: 0.09 });
      g.strokeStyle = css(lit(cream, 0.25));
      g.lineWidth = 0.05;
      for (const u of [-1.35, 1.35]) {
        g.fillStyle = 'rgba(40,34,60,0.35)';
        g.beginPath();
        g.moveTo(u - 0.2, 0.55);
        g.lineTo(u + 0.2, 0.55);
        g.lineTo(u + 0.2, 1.5);
        g.ellipse(u, 1.5, 0.2, 0.2, 0, 0, Math.PI);
        g.fill();
        g.stroke();
      }
    }
  }
  // cloister garden on the free side
  const g0 = nave + 0.75;
  if (far - g0 > 1) {
    const [ax, ay] = fp(f, s * (nave + (far - nave) / 2 + 0.1), -0.95);
    slab(k, ax - 0.85, ay - 0.6, ax + 0.85, ay + 0.6, 0.14, 0.26, [170, 160, 138], 0.5);
    k.poly([[ax - 0.72, ay - 0.47, 0.265], [ax + 0.72, ay - 0.47, 0.265], [ax + 0.72, ay + 0.47, 0.265], [ax - 0.72, ay + 0.47, 0.265]], css([98, 126, 66]));
    leaves(k, ax - 0.42, ay - 0.2, 0.5, 0.42, 0.62, [92, 134, 66], { lumps: 6, flowers: [244, 226, 236] });
    statue(k, ax, ay, 0.28, 0.72, [214, 208, 194], 'staff', { crown: GOLDEN });
    leaves(k, ax + 0.42, ay + 0.2, 0.5, 0.42, 0.62, [92, 134, 66], { lumps: 6, flowers: [240, 206, 110] });
  }
  // rays of the sun on the ridge
  const [sx, sy] = fp(f, 0, 0.02);
  const zz = 2.49 + nave * 0.98 + 0.42;
  k.facing(sx, sy, zz);
  const { g } = k;
  g.fillStyle = css(GOLDEN);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const R = i % 2 ? 0.34 : 0.46;
    g.beginPath();
    g.moveTo(Math.cos(a - 0.2) * 0.18, Math.sin(a - 0.2) * 0.18);
    g.lineTo(Math.cos(a) * R, Math.sin(a) * R);
    g.lineTo(Math.cos(a + 0.2) * 0.18, Math.sin(a + 0.2) * 0.18);
    g.fill();
  }
  lathe(k, sx, sy, [[0.02, zz - 0.42], [0.05, zz - 0.2], [0.17, zz - 0.1], [0.2, zz], [0.14, zz + 0.14], [0, zz + 0.2]], lit(GOLDEN, 0.1), { shine: 0.8 });
  halo(k, sx, sy, zz, 0.7, [255, 226, 140], 0.8);
  portal(c, 1.12, 1.4, { d: 0.05, stone: lit(cream, 0.15), kind: 'double' });
  steps(k, f, 1.6, 2, 0.14, [204, 194, 172], 0.04);
  for (const u of f.side === 'S' ? [-1.45, 1.45] : [1.45, -1.45]) if (u > -q.l && u < q.r) {
    const [x, y] = fp(f, u, 0.14);
    leaves(k, x, y, 0.32, 0.26, 0.62, [84, 128, 66], { lumps: 5 });
  }
}

/** The castle: ring wall with round towers, gatehouse, great hall and keep. */
function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.35);
  yard(k, [150, 140, 112], 0.5, 0.05);
  const B = -q.back;
  const T = 0.72;
  const wall1 = -0.95;
  const list: Vol[] = [
    vol(f, -q.l + T * 1.6, q.r - T * 1.6, B, B + 2.35, 0, 3, 'main'),
    vol(f, -1.35, 1.35, B + 2.35 - 2.2, B + 2.35 + 0.25, 3, 2.9, 'upper'),
    vol(f, -q.l, -q.l + T * 2, B, B + T * 2, 0, 3.9, 'tower'),
    vol(f, q.r - T * 2, q.r, B, B + T * 2, 0, 3.9, 'tower'),
    vol(f, -q.l, -q.l + T * 2, -T * 2, 0, 0, 2.9, 'tower'),
    vol(f, q.r - T * 2, q.r, -T * 2, 0, 0, 2.9, 'tower'),
    vol(f, -q.l + T * 2, -1.95, wall1, -0.25, 0, 1.95, 'wing'),
    vol(f, 1.95, q.r - T * 2, wall1, -0.25, 0, 1.95, 'wing'),
    vol(f, -1.02, 1.02, -1.5, -0.1, 0, 2.65, 'drum', true),
    vol(f, -1.95, -1.02, -1.15, -0.02, 0, 3.2, 'forge'),
    vol(f, 1.02, 1.95, -1.15, -0.02, 0, 3.2, 'forge'),
  ];
  // side walls of the ring that can be seen
  const sideU = f.side === 'S' ? q.r - 0.95 : -q.l + 0.25;
  list.push(vol(f, sideU, sideU + 0.7, B + T * 2, -T * 2, 0, 1.95, 'wing'));
  const other = f.side === 'S' ? -q.l + 0.25 : q.r - 0.95;
  list.push(vol(f, other, other + 0.7, B + T * 2, -T * 2, 0, 1.95, 'wing'));
  const tex = (w: number, h: number): void => {
    ashlar(k, w, h, STONE, 0.44, 0.24, 0.1, 0.42);
  };
  for (const v of order(list)) {
    const [x, y] = mid(v);
    const r = (v.x1 - v.x0) / 2;
    if (v.kind === 'tower') {
      round(k, x, y, T * 0.93, v.h, BLUE, { flag: v.h > 3, rise: 1.75 });
    } else if (v.kind === 'forge') {
      round(k, x, y, Math.min(r, (v.y1 - v.y0) / 2) * 1.02, v.h, BLUE, { rise: 1.3, slit: f.side === 'S' ? [Math.PI * 0.55] : [0] });
    } else if (v.kind === 'wing') {
      block(k, v, 0.03, tex, STONE);
      bays(c, v, 1.1, (u, dim) => pane(k, u, 0.85, 0.12, 0.5, { shape: 'round', frame: lit(STONE, 0.12), bars: 'none', dim, lit: false }));
      battlement(k, v, top(v), STONE);
    } else if (v.kind === 'drum') {
      block(k, v, 0, tex, STONE);
      onFront(k, f, -0.08);
      cloth(k, 0, 2.6, 0.62, 0.78, TONE.cloth, GOLDEN, 'crown', 'point', c.dim);
      battlement(k, v, top(v), STONE);
    } else if (v.kind === 'upper') {
      // keep
      block(k, v, 0.06, tex, STONE);
      bays(c, v, 1.1, (u, dim) => {
        pane(k, u, 0.5, 0.36, 0.75, { shape: 'round', frame: lit(STONE, 0.2), bars: 'lead', dim, lit: true });
        pane(k, u, 1.75, 0.36, 0.7, { shape: 'round', frame: lit(STONE, 0.2), bars: 'lead', dim, lit: true });
      });
      const z = battlement(k, v, top(v), STONE);
      const [w, d] = [(v.x1 - v.x0) / 2 - 0.3, (v.y1 - v.y0) / 2 - 0.3];
      k.box(x - w, y - d, x + w, y + d, z, z + 0.45, PLASTER[2], (ww, h) => frame(k, ww, h, PLASTER[2], OAK[0], 0));
      k.hip(x - w, y - d, x + w, y + d, z + 0.45, 1.75, 'slate', BLUE, GOLDEN, 0.16);
      k.flag(x, y, z + 2.05, z + 3.1, TONE.cloth);
    } else {
      block(k, v, 0, (w, h) => {
        tex(w, h);
        k.g.fillStyle = css(lit(STONE, 0.24));
        k.g.fillRect(0, h * 0.62, w, 0.08);
      }, STONE);
      bays(c, v, 1.05, (u, dim) => pane(k, u, 2.05, 0.36, 0.66, { shape: 'round', frame: lit(STONE, 0.2), bars: 'lead', dim, lit: true }));
      const ax = v.x1 - v.x0 >= v.y1 - v.y0 ? 'x' : 'y';
      k.gable(v.x0, v.y0, v.x1, v.y1, top(v), 1.45, ax, 'slate', BLUE, 'stone', STONE, GOLDEN, 0.18);
    }
  }
  // gate with a raised portcullis
  onFront(k, f, -0.07);
  gateway(k, 0, 0.03, 1.16, 1.55, { shape: 'round', col: [120, 78, 46], frame: lit(STONE, 0.18), kind: 'double', dim: c.dim, t: 0.15 });
  const { g } = k;
  g.strokeStyle = css([44, 42, 50]);
  g.lineWidth = 0.035;
  for (let i = 0; i < 6; i++) {
    const u = -0.45 + i * 0.18;
    g.beginPath();
    g.moveTo(u, 1.12);
    g.lineTo(u, 1.02 + 0.5 - Math.abs(u) * 0.35);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(-0.55, 1.24);
  g.lineTo(0.55, 1.24);
  g.stroke();
  for (const u of f.side === 'S' ? [-0.84, 0.84] : [0.84, -0.84]) hang(k, ...fp(f, u, 0.16), 1.62, 0.08, TONE.light, [70, 64, 66], 1.3, 2.8);
  // banners on the walls and the founders by the road
  onFront(k, f, -0.22);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
    const u = s * (2.6 + i * 1.05);
    if (u > -q.l + T * 2 + 0.1 && u < q.r - T * 2 - 0.1) cloth(k, u, 1.72, 0.44, 1.05, i ? TONE.cloth2 : TONE.cloth, GOLDEN, null, 'fork', c.dim);
  }
  for (const u of f.side === 'S' ? [-1.5, 1.5] : [1.5, -1.5]) {
    const [x, y] = fp(f, u, 0.24);
    plinth(k, x, y, 0.21, 0, 0.3, GREY);
    statue(k, x, y, 0.36, 0.92, [206, 200, 186], 'sword', { crown: GOLDEN, wide: 1.05 });
  }
}

function lists(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.65, sand: [204, 176, 124],
    wallPaint: (w, h) => {
      ashlar(k, w, h, STONE, 0.4, 0.22, 0.1, 0.42);
      const { g } = k;
      // round arches of the walk below the seats
      g.fillStyle = 'rgba(38,32,48,0.7)';
      g.beginPath();
      g.rect(w * 0.24, 0, w * 0.52, h * 0.38);
      g.ellipse(w / 2, h * 0.38, w * 0.26, 0.22, 0, 0, Math.PI);
      g.fill();
      g.strokeStyle = css(lit(STONE, 0.25));
      g.lineWidth = 0.05;
      g.stroke();
      g.fillStyle = css(lit(STONE, 0.22));
      g.fillRect(0, h - 0.22, w, 0.07);
    },
    post: (x, y, z, i) => {
      k.box(x - 0.12, y - 0.12, x + 0.12, y + 0.12, z - 0.1, z + 0.36, STONE);
      k.flag(x, y, z + 0.36, z + 1.35, i % 8 ? TONE.cloth2 : TONE.cloth);
    },
    gate: () => {
      const vs = f.side === 'S' ? [-0.98, 0.98] : [0.98, -0.98];
      for (const u of vs) {
        const [x, y] = fp(f, u, -0.12);
        round(k, x, y, 0.34, 2, TILE[0], { rise: 0.95, slit: [] });
      }
      fbox(k, f, -0.7, 0.7, -0.3, 0.05, 1.55, 1.95, STONE, (w, h) => ashlar(k, w, h, STONE, 0.4, 0.2, 0.1, 0.42));
      portal(c, 1.1, 1.4, { d: 0.06, kind: 'bars' });
      onFront(k, f, 0.12);
      plaque(k, 0, 1.86, 0.26, 'swords', 'shield', TONE.cloth, GOLDEN, c.dim);
    },
  });
}

export function draw(c: Ctx): void {
  switch (c.b.purpose) {
    case 'palace': return palace(c);
    case 'temple': return temple(c);
    case 'market': return market(c);
    case 'arena': return lists(c);
    default: return common(c);
  }
}
export const HEIGHT = { palace: 9.4, temple: 7.4, arena: 4.4, hall: 7.6, home: 5.2 };
void [cracks, brazier, lighter];
