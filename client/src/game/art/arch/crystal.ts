/** Slimes: rooms under drops of clear jelly, walls of cut crystal, shards growing at every corner, shared pools and soft inner light. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { fair, lobes, type Lobe } from './mass';
import {
  basin, css, darker, domeProfile, fp, gateway, glowPoly, halo, lathe, lighter, lit, mixRgb, onFront, onRound, pane, plaque, prism, ring, shade, slab, spark, steps, vary, yard,
  type G, type Kit, type RGB,
} from './parts';

const GEM: RGB[] = [[96, 206, 226], [122, 220, 160], [178, 146, 238], [240, 150, 194]];
const DEEP: RGB[] = [[42, 116, 156], [46, 132, 116], [98, 74, 172], [168, 76, 138]];
const ROCK: RGB = [92, 104, 128];
const WHITE: RGB = [232, 246, 250];
const SILVER: RGB = [196, 216, 226];
const LIGHT: RGB = [140, 240, 255];

export const TONE: Tone = {
  wall: [128, 190, 208], trim: SILVER, wood: [92, 122, 146], metal: [132, 158, 178], cloth: [92, 84, 176], cloth2: [44, 140, 154], roof: GEM[0], light: LIGHT, fire: [150, 246, 255], sign: 'round',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- crystals and jelly

/** One cut crystal from (x, y, z): lean = shift of the tip across the screen, tiles. */
function shard(k: Kit, x: number, y: number, z: number, h: number, w: number, lean: number, col: RGB, glow = 0.55): void {
  k.screen();
  const { g } = k;
  const bx = k.px(x, y);
  const by = k.py(x, y, z);
  const tx = bx + lean * 96;
  const ty = k.py(x, y, z + h);
  const l = Math.hypot(tx - bx, ty - by) || 1;
  const [ux, uy] = [(tx - bx) / l, (ty - by) / l];
  const [nx, ny] = [-uy, ux]; // to the right of the axis
  const W = w * 96 * 0.5;
  const shoulder = l - W * (2 + (k.r() - 0.5) * 0.6);
  const P = (n: number, a: number): [number, number] => [bx + nx * W * n + ux * a, by + ny * W * n + uy * a];
  // foot narrower than the shoulder, three faces showing
  const lb = P(-0.8, 0);
  const rb = P(0.8, 0);
  const ls = P(-1, shoulder * 0.98);
  const rs = P(1, shoulder * 0.86);
  const e = 0.12 - 0.3 * lean;
  const mb = P(e, W * 0.34);
  const ms = P(e, shoulder * 0.94);
  const tip = P(0.06, l);
  const path = (q: G, pts: [number, number][]): void => {
    q.beginPath();
    for (const p of pts) q.lineTo(p[0], p[1]);
    q.closePath();
  };
  const all = [lb, ls, tip, rs, rb, mb];
  const q = k.glow;
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.globalCompositeOperation = 'destination-out';
  path(q, all);
  q.fill();
  q.globalCompositeOperation = 'source-over';
  const face = (pts: [number, number][], a: RGB, b: RGB): void => {
    const gr = g.createLinearGradient(bx, by, tx, ty);
    gr.addColorStop(0, css(a));
    gr.addColorStop(1, css(b));
    g.fillStyle = gr;
    path(g, pts);
    g.fill();
  };
  face([lb, ls, ms, mb], darker(col, 0.12), lit(col, 0.5));
  face([mb, ms, rs, rb], darker(col, 0.5), darker(col, 0.14));
  face([ls, tip, ms], lit(col, 0.45), lit(col, 0.75));
  face([ms, tip, rs], darker(col, 0.2), lit(col, 0.18));
  g.strokeStyle = css(darker(col, 0.62), 0.75);
  g.lineWidth = 1.3;
  path(g, all);
  g.stroke();
  g.strokeStyle = css(WHITE, 0.85);
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(...mb);
  g.lineTo(...ms);
  g.lineTo(...tip);
  g.moveTo(...ms);
  g.lineTo(...ls);
  g.stroke();
  g.strokeStyle = css(WHITE, 0.4);
  g.beginPath();
  g.moveTo(...P(-0.62, shoulder * 0.2));
  g.lineTo(...P(-0.66, shoulder * 0.7));
  g.stroke();
  if (glow) {
    const gr = q.createLinearGradient(bx, by, tx, ty);
    gr.addColorStop(0, css(lighter(col, 0.3), glow));
    gr.addColorStop(1, css(col, glow * 0.45));
    q.fillStyle = gr;
    path(q, all);
    q.fill();
    q.strokeStyle = css(lighter(col, 0.6), glow);
    q.lineWidth = 1.2;
    q.beginPath();
    q.moveTo(...mb);
    q.lineTo(...ms);
    q.lineTo(...tip);
    q.stroke();
    q.fillStyle = '#000';
    k.hasGlow = true;
  }
  k.record([[x, y, z + h], [x + lean * 0.7, y - lean * 0.7, z + h]]);
}

/** Shards growing from one root, tallest in the middle. */
function cluster(k: Kit, x: number, y: number, z: number, s: number, col: RGB, n = 6): void {
  shade(k, x, y, z + 0.01, s * 0.55, 0.35);
  const list: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; // left to right
    const h = s * (1 - Math.abs(t) * 0.55) * (0.82 + k.r() * 0.3);
    list.push([t * s * 0.26, (i % 2 ? 0.11 : -0.08) * s, h, t * s * 0.34]);
  }
  list.sort((a, b) => a[1] - b[1]);
  for (const [u, d, h, lean] of list) shard(k, x + u * 0.71 + d, y - u * 0.71 + d, z, h, s * 0.24, lean, vary(k, col, 0.16));
}

/** Clear dome of jelly: far wall and a glowing heart inside, bright rim, highlights, drips over the wall below. */
function jelly(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB, o: { tip?: number; bulge?: number; heart?: boolean; drip?: boolean } = {}): void {
  const { g } = k;
  const prof = domeProfile(r, z, h, o.bulge ?? 0.05, o.tip ?? 0, 22);
  const deep = mixRgb(col, darker(col, 0.5), 0.5);
  // inside: far wall
  lathe(k, x, y, prof, deep, { lift: -0.05, tint: (t) => mixRgb(darker(deep, 0.3), lighter(col, 0.2), t), glow: col, glowA: 0.5 });
  k.screen();
  const cx = k.px(x, y);
  const Y = (zz: number): number => k.py(x, y, zz);
  const R = r * 67.9;
  if (o.heart !== false) {
    // heart of light, dim shapes of a room
    const hy = Y(z + h * 0.34);
    for (const q of [g, k.glow]) {
      const gr = q.createRadialGradient(cx, hy, 0, cx, hy, R * 0.75);
      gr.addColorStop(0, css(WHITE, q === g ? 0.75 : 0.9));
      gr.addColorStop(0.25, css(lighter(col, 0.45), q === g ? 0.5 : 0.7));
      gr.addColorStop(1, css(col, 0));
      q.fillStyle = gr;
      q.beginPath();
      q.ellipse(cx, hy, R * 0.75, R * 0.6, 0, 0, 7);
      q.fill();
    }
    k.glow.fillStyle = '#000';
  }
  // skin
  lathe(k, x, y, prof, lighter(col, 0.1), { alpha: 0.34, shine: 0.45 });
  k.screen();
  const outline = (d: number): void => {
    g.beginPath();
    for (const [q, zz] of prof) g.lineTo(cx - Math.max(0, q * 67.9 - d), Y(zz) + d * 0.4);
    for (let i = prof.length - 1; i >= 0; i--) g.lineTo(cx + Math.max(0, prof[i][0] * 67.9 - d), Y(prof[i][1]) + d * 0.4);
  };
  g.lineJoin = 'round';
  outline(0.5);
  g.strokeStyle = css(darker(col, 0.55), 0.8);
  g.lineWidth = 1.6;
  g.stroke();
  outline(3.2);
  g.strokeStyle = css(WHITE, 0.5);
  g.lineWidth = 2.6;
  g.stroke();
  // light gathers low on the side away from the sun
  g.save();
  outline(1);
  g.ellipse(cx, Y(z), R, R * 0.5, 0, 0, Math.PI);
  g.clip();
  const gr = g.createRadialGradient(cx + R * 0.45, Y(z) + R * 0.12, 0, cx + R * 0.45, Y(z) + R * 0.12, R * 0.8);
  gr.addColorStop(0, css(lighter(col, 0.6), 0.7));
  gr.addColorStop(1, css(col, 0));
  g.fillStyle = gr;
  g.fillRect(cx - R, Y(z + h) - 5, R * 2, h * 80 + R);
  // big window-like highlight
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineCap = 'round';
  g.lineWidth = Math.max(2.5, R * 0.075);
  g.beginPath();
  for (let i = 0; i <= 8; i++) {
    const t = 0.38 + (i / 8) * 0.34;
    const j = t * (prof.length - 1);
    const p = prof[Math.floor(j)];
    g.lineTo(cx - p[0] * 67.9 * 0.68, Y(z + (p[1] - z) * 0.94) + 1);
  }
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.ellipse(cx - R * 0.72, Y(z + h * 0.26), R * 0.04 + 1, R * 0.06 + 1, 0.3, 0, 7);
  g.fill();
  // air bubbles
  for (let i = 0; i < 4 + r * 5; i++) {
    const a = (k.r() - 0.5) * 1.5;
    const t = 0.12 + k.r() * 0.6;
    const p = prof[Math.floor(t * (prof.length - 1))];
    const q = 1.4 + k.r() * 3.2;
    const [X, y0] = [cx + a * p[0] * 58, Y(p[1]) + (1 - Math.abs(a)) * p[0] * 14];
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(X, y0, q, 0, 7);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillRect(X - q * 0.5, y0 - q * 0.5, 1.4, 1.4);
  }
  g.restore();
  g.lineCap = 'butt';
  if (o.drip !== false) {
    // soft lower lip with drips
    const n = Math.max(9, Math.round(r * 11));
    g.beginPath();
    g.moveTo(cx - R * 1.01, Y(z + 0.1));
    for (let i = 0; i <= n; i++) {
      const a0 = Math.PI - (i / n) * Math.PI;
      const [X, y0] = [cx + Math.cos(a0) * R * 1.02, Y(z) + Math.sin(a0) * R * 0.51];
      const d = i % 3 === 1 ? 8 + k.r() * 13 : 4;
      if (i) {
        const a1 = Math.PI - ((i - 0.5) / n) * Math.PI;
        const [mx, my] = [cx + Math.cos(a1) * R * 1.03, Y(z) + Math.sin(a1) * R * 0.515];
        g.quadraticCurveTo(mx, my + d * 1.9, X, y0);
      } else g.lineTo(X, y0);
    }
    g.lineTo(cx + R * 1.01, Y(z + 0.1));
    for (let i = n; i >= 0; i--) {
      const a0 = Math.PI - (i / n) * Math.PI;
      g.lineTo(cx + Math.cos(a0) * R, Y(z + 0.1) + Math.sin(a0) * R * 0.5);
    }
    g.closePath();
    const lg = g.createLinearGradient(cx - R, 0, cx + R, 0);
    lg.addColorStop(0, css(lit(col, 0.35)));
    lg.addColorStop(0.4, css(lit(col, 0.12)));
    lg.addColorStop(1, css(darker(col, 0.22)));
    g.fillStyle = lg;
    g.fill();
    g.strokeStyle = css(darker(col, 0.5), 0.5);
    g.lineWidth = 1.2;
    g.stroke();
    g.strokeStyle = css(WHITE, 0.7);
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(cx, Y(z + 0.06), R * 0.985, R * 0.49, 0, Math.PI * 0.55, Math.PI * 0.95);
    g.stroke();
  }
}

/** Wall of cut crystal: a many-sided room with facets, light behind them. */
function drum(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB, o: { n?: number; win?: number[]; tall?: boolean } = {}): void {
  const n = o.n ?? Math.max(8, Math.round(r * 5) * 2);
  prism(k, x, y, r * 1.05, n, z, z + 0.14, r * 1.03, ROCK);
  prism(k, x, y, r, n, z + 0.14, z + h, r * 0.97, col, {
    glow: col, glowA: 0.22, top: lit(col, 0.2),
    paint: (w, hh) => {
      const { g } = k;
      const m: [number, number] = [w * (0.35 + k.r() * 0.3), hh * (0.4 + k.r() * 0.25)];
      const e = [[0, 0], [w, 0], [w, hh], [0, hh]] as const;
      const L = [-0.34, -0.1, 0.36, 0.14];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [e[i], e[(i + 1) % 4]];
        g.fillStyle = css(lit(vary(k, col, 0.08), L[i]));
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
        g.lineTo(m[0], m[1]);
        g.fill();
      }
      g.strokeStyle = css(WHITE, 0.5);
      g.lineWidth = 0.014;
      g.beginPath();
      for (const p of e) {
        g.moveTo(p[0], p[1]);
        g.lineTo(m[0], m[1]);
      }
      g.stroke();
      g.strokeStyle = css(darker(col, 0.55), 0.8);
      g.lineWidth = 0.02;
      g.strokeRect(0, 0, w, hh);
      const s = g.createLinearGradient(0, 0, 0, 0.5);
      s.addColorStop(0, 'rgba(16,24,60,0.4)');
      s.addColorStop(1, 'rgba(16,24,60,0)');
      g.fillStyle = s;
      g.fillRect(0, 0, w, 0.5);
    },
  });
  ring(k, x, y, r * 0.985, z + h - 0.03, css(SILVER), 0.05);
  for (const a of o.win ?? []) {
    const dim = onRound(k, x, y, r * 0.99, a, z);
    const w = Math.min(0.42, r * 0.42);
    if (o.tall) pane(k, 0, h * 0.24, w * 0.9, h * 0.5, { shape: 'oval', frame: SILVER, bars: 'none', dim, lit: true });
    else pane(k, 0, h * 0.34, w, w, { shape: 'circle', frame: SILVER, bars: 'none', dim, lit: k.r() < 0.9 });
  }
}

/** Door: a curtain of water in a silver ring, shards on both sides. */
function portal(c: Ctx, w = 0.8, h = 1.15, col: RGB = GEM[c.v], d = 0.03): void {
  const { k, f } = c;
  onFront(k, f, d);
  const { g } = k;
  g.fillStyle = css(lit(darker(col, 0.35), -c.dim * 0.5));
  g.beginPath();
  g.ellipse(0, 0.05 + h - w * 0.52, w * 0.72, w * 0.76, 0, 0, Math.PI);
  g.lineTo(-w * 0.72, 0);
  g.lineTo(w * 0.72, 0);
  g.closePath();
  g.fill();
  g.strokeStyle = css(WHITE, 0.7);
  g.lineWidth = 0.03;
  g.stroke();
  gateway(k, 0, 0.05, w, h, { shape: 'round', col: DEEP[c.v], frame: SILVER, kind: 'veil', rgb: [128, 232, 250], dim: c.dim * 0.6, t: 0.08 });
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = fp(f, q * (w * 0.5 + 0.3), d + 0.14);
    shard(k, x, y, 0, h * 0.62, 0.2, q * 0.16, lit(col, 0.05), 0.7);
    shard(k, x + 0.06, y + 0.06, 0, h * 0.95, 0.2, q * 0.05, col, 0.7);
  }
  const [x, y] = fp(f, 0, 0.6);
  k.lamps.push({ x, y, r: 2.4, rgb: LIGHT });
}

const angles = (c: Ctx, n = 2): number[] => {
  const a = c.f.side === 'S' ? [Math.PI * 0.84, Math.PI * 0.15, -0.05, Math.PI * 0.7] : [Math.PI * 0.66, Math.PI * 0.42, Math.PI * 0.86, Math.PI * 0.26];
  return a.slice(0, n + 1);
};

/** Rough stone bowl broken open, crystals inside. */
function geode(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB): void {
  const rock = ROCK;
  const prof = domeProfile(r, z, h, 0.08, 0, 14);
  lathe(k, x, y, prof, rock);
  k.screen();
  const { g } = k;
  for (let i = 0; i < r * 60; i++) {
    const t = k.r();
    const p = prof[Math.floor(t * 11)];
    const a = (k.r() - 0.5) * 2.6;
    const [X, Y] = [k.px(x, y) + Math.sin(a) * p[0] * 66, k.py(x, y, p[1]) + Math.cos(a) * p[0] * 33];
    g.fillStyle = css(lit(vary(k, rock, 0.25), -Math.sin(a) * 0.3), 0.8);
    g.beginPath();
    g.ellipse(X, Y, 3 + k.r() * 7, 2 + k.r() * 4, 0, 0, 7);
    g.fill();
  }
  // broken mouth on top, tilted to the viewer
  const cx = k.px(x, y);
  const cy = k.py(x, y, z + h * 0.74);
  const R = r * 67.9 * 0.72;
  const edge = (q: G, s: number): void => {
    q.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const j = 1 + 0.07 * Math.sin(i * 2.3) + 0.04 * Math.sin(i * 5.1);
      q.lineTo(cx + Math.cos(a) * R * s * j, cy + Math.sin(a) * R * 0.62 * s * j);
    }
    q.closePath();
  };
  for (const [s, c] of [[1.12, darker(rock, 0.45)], [1.05, lit(rock, 0.35)], [0.96, lit(col, 0.55)], [0.88, col], [0.76, darker(col, 0.45)]] as const) {
    edge(g, s);
    g.fillStyle = css(c);
    g.fill();
  }
  edge(k.glow, 0.95);
  k.glow.fillStyle = css(col, 0.8);
  k.glow.fill();
  k.glow.fillStyle = '#000';
  k.hasGlow = true;
  const m: [number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    m.push([Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.55 + k.r() * 0.35]);
  }
  m.push([0, 0, 1.25], [-0.25, 0.1, 0.95], [0.28, 0.12, 0.9]);
  m.sort((p, q) => p[1] - q[1]);
  for (const [u, v, hh] of m) {
    // points on the tilted mouth
    const q = r * 0.72;
    shard(k, x + (u * 0.71 + v * 0.6) * q, y + (-u * 0.71 + v * 0.6) * q, z + h * 0.7 - Math.abs(v) * 0.02, r * 0.62 * hh, r * 0.17, u * 0.3 * r * 0.6, vary(k, col, 0.14), 0.7);
  }
}

// ---------------------------------------------------------------- buildings

const FLOOR: RGB = [104, 142, 152];

function lobe(c: Ctx, s: Lobe & { i: number }, h = 0.8, kind: 'jelly' | 'spike' | 'geode' = 'jelly'): void {
  const { k, v } = c;
  const col = GEM[(v + 1 + s.i) % 4];
  shade(k, s.x, s.y, 0.01, s.r * 1.4, 0.35);
  if (kind === 'geode') return geode(k, s.x, s.y, s.r, 0, s.r * 1.35, col);
  drum(k, s.x, s.y, s.r * 0.96, 0, h, mixRgb(col, ROCK, 0.25), { win: [Math.PI * 0.6, Math.PI * 0.16] });
  if (kind === 'spike') {
    prism(k, s.x, s.y, s.r * 0.86, 8, h, h + 0.12, s.r * 0.8, SILVER);
    cluster(k, s.x, s.y, h + 0.08, s.r * 2.4, col, 7);
  } else jelly(k, s.x, s.y, s.r * 1.03, h, s.r * 1.02, col);
}

function garden(c: Ctx, spots: [number, number, number][]): void {
  for (const [i, [u, d, s]] of spots.entries()) {
    const [x, y] = fp(c.f, u, d);
    if (x < 0.15 || y < 0.15 || x > c.W - 0.1 || y > c.D - 0.1) continue;
    cluster(c.k, x, y, 0, s, GEM[(c.v + i + 1) % 4], 5);
  }
}

function home(c: Ctx): void {
  const { k, v } = c;
  const L = lobes(c, 1.45);
  const { x, y, r } = L;
  yard(k, FLOOR, 0.45, 0.15);
  const kind = v === 3 ? 'spike' : 'jelly';
  L.side.filter((s) => s.back).forEach((s) => lobe(c, s, 0.75, kind));
  shade(k, x, y, 0.01, r * 1.35, 0.35);
  const col = GEM[v];
  const wall = mixRgb(col, ROCK, 0.3);
  if (v === 2) {
    drum(k, x, y, r, 0, 1.3, wall, { win: angles(c) });
    jelly(k, x, y, r * 1.05, 1.3, r * 1.75, col, { tip: 0.6, bulge: 0.1 });
  } else if (v === 3) {
    drum(k, x, y, r, 0, 1.35, wall, { win: angles(c) });
    jelly(k, x, y, r * 1.05, 1.35, r * 0.7, col, { heart: false });
    cluster(k, x, y, 1.35 + r * 0.6, 1, GEM[2], 5);
  } else {
    drum(k, x, y, r, 0, 1.3, wall, { win: angles(c) });
    jelly(k, x, y, r * 1.06, 1.3, r * 1.12, col);
  }
  portal(c, 0.76, 1.1);
  L.side.filter((s) => !s.back).forEach((s) => lobe(c, s, 0.75, kind));
  garden(c, [[-r - 0.2, -0.3, 0.65], [r + 0.3, -0.12, 0.6]]);
  sign(c, 0, 1.5, 0.22, 0.16);
  dress(c, { gap: 1 });
}

function hall(c: Ctx): void {
  const { k, v, b } = c;
  const p = b.purpose;
  const L = lobes(c, 2.15);
  const { x, y, r } = L;
  const tint = p === 'library' ? 2 : p === 'inn' ? 3 : p === 'barracks' ? 0 : p === 'theatre' ? 2 : p === 'storage' ? 1 : v;
  const col = GEM[tint];
  const wall = mixRgb(col, ROCK, 0.3);
  yard(k, FLOOR, 0.45, 0.1);
  const side = (s: Lobe & { i: number }): void => {
    if (p === 'training') return pool(c, s);
    if (p === 'forge_hall' && s.i === L.side.length - 1) return lens(c, s);
    lobe(c, s, p === 'barracks' ? 1.3 : 0.95, p === 'storage' ? 'geode' : p === 'barracks' || p === 'library' ? 'spike' : 'jelly');
  };
  L.side.filter((s) => s.back).forEach(side);
  shade(k, x, y, 0.01, r * 1.35, 0.4);
  const h = p === 'storage' ? 1.3 : 1.65;
  if (p === 'theatre') {
    // fan of tall shards behind the hall: sound rings in them
    for (const i of [-3, 3, -2, 2, -1, 1, 0]) shard(k, x - r * 0.5 + i * 0.36, y - r * 0.5 - i * 0.36, 0.6, 4.2 - Math.abs(i) * 0.55, 0.62, i * 0.26, vary(k, GEM[(i + 4) % 2 ? 2 : 3], 0.1));
  }
  drum(k, x, y, r, 0, h, wall, { win: angles(c, 3), tall: p !== 'storage' });
  if (p === 'inn' || p === 'guild') {
    prism(k, x, y, r * 1.04, 16, h, h + 0.1, r * 1.02, SILVER, { top: lit(mixRgb(col, ROCK, 0.45), 0.2) });
    ring(k, x, y, r * 0.9, h + 0.1, css(WHITE, 0.6), 0.03, true);
    drum(k, x, y, r * 0.7, h + 0.1, 1.05, mixRgb(GEM[(tint + 1) % 4], ROCK, 0.25), { win: angles(c, 3) });
    jelly(k, x, y, r * 0.76, h + 1.15, r * 0.88, col);
  } else if (p === 'townhall') {
    prism(k, x, y, r * 1.04, 16, h, h + 0.1, r * 1.02, SILVER, { top: lit(ROCK, 0.3) });
    cluster(k, x, y, h + 0.1, 3.3, col, 9);
  } else if (p === 'library') {
    jelly(k, x, y, r * 1.05, h, r * 0.66, col, { heart: false });
    floating(k, x, y, h + r * 0.66 + 0.25, 1.15, GEM[2]);
  } else if (p === 'barracks') {
    jelly(k, x, y, r * 1.05, h, r * 0.8, col);
    cluster(k, x, y, h + r * 0.74, 0.95, WHITE, 5);
  } else if (p === 'storage') jelly(k, x, y, r * 1.05, h, r * 0.62, col, { heart: false });
  else jelly(k, x, y, r * 1.05, h, r * 0.95, col, { tip: p === 'forge_hall' ? 0 : 0.25 });
  portal(c, 0.98, 1.3, GEM[tint]);
  L.side.filter((s) => !s.back).forEach(side);
  sign(c, 0, 1.76, 0.26, 0.2);
  garden(c, [[-r - 0.3, -0.35, 0.95], [r + 0.4, -0.15, 0.85]]);
  dress(c, { gap: 1.18, poles: true });
}

/** Double-pointed gem hanging in the air: three faces above the belt, three below. */
function gem(k: Kit, x: number, y: number, z: number, w: number, up: number, down: number, col: RGB): void {
  k.screen();
  const X = k.px(x, y);
  const [yt, y1, y0, yb] = [z + down + up, z + down + w * 0.28, z + down, z].map((q) => k.py(x, y, q));
  const W = w * 48;
  // belt corners from left to right, the middle ones nearer
  const B = [[-1, 0], [-0.38, 0.24], [0.46, 0.22], [1, 0]].map(([u, v]) => [X + u * W, v * W] as const);
  const { g } = k;
  const q = k.glow;
  const path = (c: G, p: readonly (readonly [number, number])[]): void => {
    c.beginPath();
    for (const e of p) c.lineTo(e[0], e[1]);
    c.closePath();
  };
  const all: [number, number][] = [[X, yt], [B[3][0], y1], [B[3][0], y0], [X, yb], [B[0][0], y0], [B[0][0], y1]];
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.globalCompositeOperation = 'destination-out';
  path(q, all);
  q.fill();
  q.globalCompositeOperation = 'source-over';
  const face = (p: readonly (readonly [number, number])[], a: RGB, b: RGB): void => {
    const gr = g.createLinearGradient(0, Math.min(...p.map((e) => e[1])), 0, Math.max(...p.map((e) => e[1])));
    gr.addColorStop(0, css(a));
    gr.addColorStop(1, css(b));
    g.fillStyle = gr;
    path(g, p);
    g.fill();
    g.strokeStyle = css(b);
    g.lineWidth = 0.7;
    g.stroke();
  };
  const top = [0.5, 0.2, -0.16];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [B[i], B[i + 1]];
    face([[a[0], y0 + a[1]], [b[0], y0 + b[1]], [X, yb]], lit(col, top[i] * 0.4 - 0.12), lit(col, top[i] * 0.4 - 0.36));
    face([[a[0], y1 + a[1]], [b[0], y1 + b[1]], [b[0], y0 + b[1]], [a[0], y0 + a[1]]], lit(col, top[i] + 0.12), lit(col, top[i]));
    face([[X, yt], [b[0], y1 + b[1]], [a[0], y1 + a[1]]], lit(col, top[i] + 0.26), lit(col, top[i] - 0.06));
  }
  g.strokeStyle = css(darker(col, 0.6), 0.8);
  g.lineWidth = 1.4;
  path(g, all);
  g.stroke();
  const edges = (c: G): void => {
    c.beginPath();
    for (const e of [B[1], B[2]]) {
      c.moveTo(X, yt);
      c.lineTo(e[0], y1 + e[1]);
      c.lineTo(e[0], y0 + e[1]);
      c.lineTo(X, yb);
    }
    for (const yy of [y1, y0]) {
      c.moveTo(B[0][0], yy);
      for (const e of B) c.lineTo(e[0], yy + e[1]);
    }
    c.stroke();
  };
  g.strokeStyle = css(WHITE, 0.8);
  g.lineWidth = Math.max(1, w * 1.8);
  edges(g);
  q.fillStyle = css(col, 0.6);
  path(q, all);
  q.fill();
  q.strokeStyle = css(lighter(col, 0.7), 0.9);
  q.lineWidth = 1.6;
  edges(q);
  q.fillStyle = '#000';
  k.hasGlow = true;
  k.record([[x - w * 0.35, y + w * 0.35, z + down], [x + w * 0.35, y - w * 0.35, z + down], [x, y, z + down + up]]);
}

/** Gem over a ring of light. */
function floating(k: Kit, x: number, y: number, z: number, s: number, col: RGB): void {
  halo(k, x, y, z + s * 0.5, s * 1.1, col, 0.6);
  gem(k, x, y, z, s * 0.52, s * 0.72, s * 0.36, col);
  ring(k, x, y, s * 0.46, z + s * 0.4, css(WHITE, 0.9), 0.025);
  k.lamps.push({ x, y, r: 3.4, rgb: lighter(col, 0.3) });
}

/** Practice pool with standing shards. */
function pool(c: Ctx, s: Lobe): void {
  const { k } = c;
  const r = s.r * 1.1;
  for (const a of [-2.7, -2.1, -1.4, -0.8]) shard(k, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 0, 0.75, 0.2, 0, GEM[2]);
  basin(k, s.x, s.y, r * 0.95, 0, 0.16, SILVER, [70, 178, 200], LIGHT);
  floating(k, s.x, s.y, 0.45, 0.8, GEM[3]);
  for (const a of [0.1, 0.9, 1.6, 2.3]) shard(k, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 0, 0.55, 0.18, 0, GEM[2]);
}

/** Forge: a lens of crystal gathers light on a bed of glowing stone. */
function lens(c: Ctx, s: Lobe): void {
  const { k } = c;
  const { x, y, r } = s;
  shade(k, x, y, 0.01, r * 1.4, 0.35);
  drum(k, x, y, r, 0, 0.7, ROCK);
  basin(k, x, y, r * 0.82, 0.7, 0.14, SILVER, [255, 150, 70], [255, 150, 70]);
  k.screen();
  const [X, Y0, Y1] = [k.px(x, y), k.py(x, y, 0.86), k.py(x, y, 2.05)];
  for (const q of [k.g, k.glow]) {
    const gr = q.createLinearGradient(0, Y1, 0, Y0);
    gr.addColorStop(0, 'rgba(255,250,220,0.75)');
    gr.addColorStop(1, 'rgba(255,190,90,0.35)');
    q.fillStyle = gr;
    q.beginPath();
    q.moveTo(X - 5, Y0);
    q.lineTo(X - 24, Y1);
    q.lineTo(X + 24, Y1);
    q.lineTo(X + 5, Y0);
    q.fill();
  }
  k.glow.fillStyle = '#000';
  for (const q of [-1, 1]) k.line([x + q * r * 0.6, y - q * r * 0.6, 0.8], [x + q * 0.3, y - q * 0.3, 2.1], css(SILVER), 0.07);
  lathe(k, x, y, [[0.04, 1.9], [0.3, 1.98], [0.4, 2.1], [0.3, 2.22], [0.04, 2.3]], GEM[0], { shine: 0.8, glow: [255, 236, 190], glowA: 0.8 });
  k.lamps.push({ x: x + 0.5, y: y + 0.5, r: 3, rgb: [255, 190, 110] });
}

function market(c: Ctx): void {
  const { k, W, D, f, v } = c;
  slab(k, 0.1, 0.1, W - 0.1, D - 0.1, 0, 0.05, [134, 168, 178], 0.4);
  fair(c, (x, y, w, d, i) => {
    k.line([x, y - d * 0.4, 0], [x, y - d * 0.4, 1.5], css(SILVER), 0.07);
    jelly(k, x, y, w * 0.6, 1.34, 0.5, GEM[(i + v) % 4], { heart: false });
  }, (x, y) => {
    basin(k, x, y, 0.66, 0.05, 0.3, SILVER, [70, 178, 200], LIGHT);
    cluster(k, x, y, 0.3, 1.5, GEM[2], 6);
  });
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = fp(f, q * 1, -0.05);
    shard(k, x - 0.08, y - 0.08, 0, 1.1, 0.24, q * 0.28, GEM[2]);
    shard(k, x, y, 0, 2, 0.3, -q * 0.12, GEM[0]);
  }
  onFront(k, f, -0.03);
  k.g.strokeStyle = css(SILVER);
  k.g.lineWidth = 0.05;
  k.g.beginPath();
  k.g.ellipse(0, 1.7, 0.9, 0.3, 0, 0, Math.PI);
  k.g.stroke();
  sign(c, 0, 1.98, 0.28, 0);
  dress(c, { gap: 1.3 });
}

/** Temple: the singing crystal floating above the shared pool, inside a ring of leaning shards. */
function temple(c: Ctx): void {
  const { k, f, W, D } = c;
  const [len, deep] = f.side === 'S' ? [W, D] : [D, W];
  const r = Math.min(len * 0.41, (deep - 0.4) * 0.47);
  const [x, y] = fp(f, 0, -r - 0.12);
  yard(k, FLOOR, 0.4, 0.05);
  prism(k, x, y, r * 1.12, 16, 0, 0.16, r * 1.1, lit(ROCK, 0.2), { top: [150, 184, 194] });
  prism(k, x, y, r, 16, 0.16, 0.36, r * 0.98, lit(ROCK, 0.3), { top: [166, 200, 208] });
  const n = 14;
  const post = (i: number): void => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const [px, py] = [x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86];
    const off = f.side === 'S' ? px - x : y - py;
    if (Math.abs(off) < 0.75 && (f.side === 'S' ? py > y : px > x)) return;
    const side = Math.cos(a) - Math.sin(a); // to the right on screen
    const back = Math.cos(a) + Math.sin(a) < 0;
    shard(k, px, py, 0.34, back ? 2.5 : 1.5, 0.4, -side * 0.24, GEM[i % 2 ? 0 : 2]);
    shard(k, px + 0.1, py + 0.1, 0.34, back ? 1.3 : 0.8, 0.26, side * 0.18, GEM[i % 2 ? 2 : 0]);
  };
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.cos(((a + 0.5) / n) * Math.PI * 2 - Math.PI / 4) - Math.cos(((b + 0.5) / n) * Math.PI * 2 - Math.PI / 4));
  idx.slice(0, n / 2).forEach(post);
  basin(k, x, y, r * 0.6, 0.36, 0.22, SILVER, [70, 184, 208], LIGHT);
  // light rising from the pool
  k.screen();
  const [X, Y0, Y1] = [k.px(x, y), k.py(x, y, 0.58), k.py(x, y, 2.3)];
  for (const q of [k.g, k.glow]) {
    const gr = q.createLinearGradient(0, Y1, 0, Y0);
    gr.addColorStop(0, 'rgba(200,250,255,0)');
    gr.addColorStop(1, 'rgba(200,250,255,0.5)');
    q.fillStyle = gr;
    q.beginPath();
    q.ellipse(X, Y0, r * 32, r * 16, 0, 0, Math.PI);
    q.lineTo(X - r * 38, Y1);
    q.lineTo(X + r * 38, Y1);
    q.fill();
  }
  k.glow.fillStyle = '#000';
  // great crystal with its halves and small ones circling
  for (const [u, z, s] of [[-0.95, 2.3, 0.5], [0.5, 3.5, 0.42]]) floating(k, x + u * 0.71 - 0.3, y - u * 0.71 - 0.3, z, s, GEM[3]);
  const z = 1.2;
  halo(k, x, y, z + 1.6, 1.9, GEM[0], 0.45);
  gem(k, x, y, z, 1.6, 2.1, 1.15, GEM[0]);
  ring(k, x, y, 1.15, z + 1.2, css(SILVER), 0.06);
  ring(k, x, y, 1.15, z + 1.22, css(WHITE), 0.02);
  for (const [u, zz, s] of [[0.98, 2, 0.55], [-0.4, 1.35, 0.34]]) floating(k, x + u * 0.71 + 0.35, y - u * 0.71 + 0.35, zz, s, GEM[1]);
  k.lamps.push({ x, y, r: 6, rgb: LIGHT });
  idx.slice(n / 2).forEach(post);
  steps(k, f, 1.4, 3, 0.36, [176, 206, 214], -0.12);
  // free-standing gate
  onFront(k, f, -0.1);
  gateway(k, 0, 0.36, 1, 1.25, { shape: 'round', col: DEEP[0], frame: SILVER, kind: 'veil', rgb: [128, 232, 250], dim: c.dim * 0.5, t: 0.13 });
  onFront(k, f, 0.06);
  plaque(k, 0, 1.95, 0.27, 'star', 'round', TONE.cloth, SILVER, c.dim * 0.5);
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) cluster(k, ...fp(f, q * 1.15, 0.05), 0, 1, GEM[2], 5);
}

/** Palace: a crown of giant crystals out of jelly domes, pools on the terrace. */
function palace(c: Ctx): void {
  const { k, f, W, D } = c;
  const [len, deep] = f.side === 'S' ? [W, D] : [D, W];
  const a = f.side === 'S' ? f.c : len - f.c;
  const P = (u: number, d: number): [number, number] => fp(f, u, d);
  const [L, R] = [-a + 0.35, len - a - 0.35];
  yard(k, FLOOR, 0.45, 0.05);
  const t0 = P(L, -deep + 0.6);
  const t1 = P(R, -0.25);
  slab(k, Math.min(t0[0], t1[0]), Math.min(t0[1], t1[1]), Math.max(t0[0], t1[0]), Math.max(t0[1], t1[1]), 0, 0.22, [142, 178, 188], 0.35);
  const S: [number, () => void][] = [];
  const add = (u: number, d: number, fn: (x: number, y: number) => void): void => {
    const [x, y] = P(u, d);
    S.push([x + y, () => fn(x, y)]);
  };
  const r = Math.min(2.4, deep * 0.3);
  const cu = 0;
  add(cu, -deep + 0.8 + r, (x, y) => {
    shade(k, x, y, 0.23, r * 1.4, 0.4);
    // giant crystals behind and through the hall
    for (const [u, h, w, lean] of [[-1.75, 4.6, 0.8, -0.7], [1.75, 4.9, 0.82, 0.7], [-1.0, 6.4, 0.95, -0.34], [1.0, 6.1, 0.92, 0.34]]) shard(k, x + u * 0.71 - 0.55, y - u * 0.71 - 0.55, 0.6, h, w, lean, GEM[Math.abs(u) > 1.5 ? 3 : 2]);
    drum(k, x, y, r, 0.22, 2.2, mixRgb(GEM[0], ROCK, 0.25), { win: [Math.PI * 0.94, Math.PI * 0.78, Math.PI * 0.62, Math.PI * 0.4, Math.PI * 0.24, Math.PI * 0.08], tall: true });
    prism(k, x, y, r * 1.05, 20, 2.42, 2.56, r * 1.04, SILVER, { top: lit(ROCK, 0.3) });
    shard(k, x - 0.2, y - 0.2, 2.6, 5.9, 1.25, 0, GEM[0], 0.7);
    for (const [u, h, lean] of [[-0.75, 3.7, -0.3], [0.8, 3.3, 0.36]]) shard(k, x + u * 0.71, y - u * 0.71, 2.55, h, 0.72, lean, GEM[u < 0 ? 0 : 2], 0.7);
    jelly(k, x + 0.12, y + 0.12, r * 0.88, 2.5, r * 0.72, GEM[0], {});
    for (const [u, h, lean] of [[-1.5, 1.7, -0.34], [1.55, 1.6, 0.34], [-0.1, 1.1, 0]]) shard(k, x + u * 0.71 + 0.95, y - u * 0.71 + 0.95, 2.5, h, 0.4, lean, GEM[2], 0.7);
    halo(k, x, y, 6, 2, GEM[0], 0.4);
    k.lamps.push({ x, y, r: 6, rgb: LIGHT });
  });
  const tower = (u: number, d: number, q: number, h: number, i: number): void => add(u, d, (x, y) => {
    shade(k, x, y, 0.23, q * 1.6, 0.35);
    drum(k, x, y, q, 0.22, h, mixRgb(GEM[i], ROCK, 0.25), { win: [Math.PI * 0.62, Math.PI * 0.2], tall: true });
    jelly(k, x, y, q * 1.1, 0.22 + h, q * 2, GEM[i], { tip: 0.7, bulge: 0.1 });
    halo(k, x, y, 0.3 + h + q * 2, 0.5, GEM[i], 0.8);
  });
  tower(L + 0.95, -deep + 1.6, 0.78, 2.9, 3);
  tower(R - 0.95, -deep + 1.6, 0.78, 2.9, 1);
  if (-L > 3.1) add(L + 1.2, -1.55, (x, y) => {
    drum(k, x, y, 1, 0.22, 1.1, mixRgb(GEM[1], ROCK, 0.25), { win: [Math.PI * 0.72, Math.PI * 0.42, Math.PI * 0.12] });
    jelly(k, x, y, 1.06, 1.32, 1.05, GEM[1]);
  });
  if (R > 3.1) add(R - 1.2, -1.55, (x, y) => {
    drum(k, x, y, 1, 0.22, 1.1, mixRgb(GEM[3], ROCK, 0.25), { win: [Math.PI * 0.72, Math.PI * 0.42, Math.PI * 0.12] });
    jelly(k, x, y, 1.06, 1.32, 1.05, GEM[3]);
  });
  S.sort((p, q) => p[0] - q[0]).forEach((e) => e[1]());
  // gatehouse drop
  const gr = 1.22;
  const [hx, hy] = P(0, -gr - 0.32);
  shade(k, hx, hy, 0.23, gr * 1.4, 0.35);
  drum(k, hx, hy, gr, 0.22, 1.6, mixRgb(GEM[2], ROCK, 0.25), { win: f.side === 'S' ? [Math.PI * 0.9, Math.PI * 0.08] : [Math.PI * 0.64] });
  jelly(k, hx, hy, gr * 1.06, 1.82, 1.1, GEM[2]);
  steps(k, f, 2, 2, 0.22, [176, 206, 214], -0.24);
  portal(c, 1.12, 1.5, GEM[0], -0.22);
  onFront(k, f, -0.05);
  plaque(k, 0, 2.02, 0.3, 'crown', 'round', TONE.cloth, SILVER, c.dim * 0.5);
  const [px, py] = f.side === 'S' ? [W - 1.5, D * 0.52] : [W * 0.52, D - 1.5];
  basin(k, px, py, 0.6, 0.22, 0.18, SILVER, [70, 178, 200], LIGHT);
  floating(k, px, py, 0.6, 0.62, GEM[3]);
  for (const [i, u] of (f.side === 'S' ? [L + 0.4, -1.75, 1.75, R - 0.4] : [R - 0.4, 1.75, -1.75, L + 0.4]).entries()) cluster(k, ...P(u, 0), 0, i % 3 ? 1.05 : 1.3, GEM[(i + 2) % 4], 5);
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.5, sand: [150, 196, 204],
    wallPaint: (w, h) => {
      const { g } = k;
      const col = mixRgb(GEM[0], ROCK, 0.35);
      const n = 2;
      for (let i = 0; i < n; i++) {
        const [u0, u1] = [(w * i) / n, (w * (i + 1)) / n];
        const m: [number, number] = [(u0 + u1) / 2 + (k.r() - 0.5) * 0.14, h * (0.35 + k.r() * 0.3)];
        for (const [a, b, l] of [[[u0, 0], [u1, 0], -0.32], [[u1, 0], [u1, h], -0.1], [[u1, h], [u0, h], 0.34], [[u0, h], [u0, 0], 0.12]] as const) {
          g.fillStyle = css(lit(vary(k, col, 0.08), l));
          g.beginPath();
          g.moveTo(a[0], a[1]);
          g.lineTo(b[0], b[1]);
          g.lineTo(...m);
          g.fill();
        }
        g.strokeStyle = css(WHITE, 0.4);
        g.lineWidth = 0.014;
        g.strokeRect(u0, 0, u1 - u0, h);
      }
      pane(k, w / 2, h * 0.34, 0.34, 0.34, { shape: 'circle', frame: SILVER, bars: 'none', lit: true });
    },
    post: (x, y, z, i) => {
      if (i % 8) cluster(k, x, y, z - 0.04, 0.85, GEM[2], 4);
      else floating(k, x, y, z + 0.2, 0.7, GEM[3]);
    },
    gate: () => {
      portal(c, 1.08, 1.4, GEM[2]);
      onFront(k, f, 0.2);
      plaque(k, 0, 1.86, 0.27, 'swords', 'round', TONE.cloth, SILVER, c.dim);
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
export const HEIGHT = { palace: 10, temple: 6.4, arena: 3.8, hall: 6.8, home: 5 };
void [glowPoly, spark];
