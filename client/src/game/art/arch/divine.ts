/** Celestials: white marble colonnades, golden domes, rings and suns hanging in the air. In the fallen realm the same city stands dark, cracked and half broken. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { ashlar, bays, block, fair, hip, mid, order, plan, plinth, reach, slates, statue, top, vol, type Vol } from './mass';
import {
  basin, brazier, cloth, column, css, darker, domeProfile, finial, fp, gateway, halo, lathe, leaves, lighter, lit, mixRgb, onFront, onRound, pane, plaque, ribs, ring, shade, slab, steps, vary, yard,
  type G, type Kit, type RGB,
} from './parts';
import { cracks } from '../exteriorKit';

interface Look {
  ruin: boolean;
  marble: RGB[];
  gold: RGB;
  roof: RGB[];
  light: RGB;
  stain: RGB[];
  leaf: RGB;
  bloom: RGB;
  floor: RGB;
}
const HEAVEN: Look = {
  ruin: false, marble: [[240, 234, 220], [232, 234, 236], [244, 228, 212], [230, 236, 224]], gold: [236, 192, 88], roof: [[96, 146, 204], [206, 142, 98], [122, 176, 164], [150, 140, 204]],
  light: [255, 230, 160], stain: [[250, 206, 116], [138, 192, 246], [246, 168, 176], [160, 222, 190]], leaf: [104, 158, 78], bloom: [255, 214, 232], floor: [222, 212, 186],
};
const FALLEN: Look = {
  ruin: true, marble: [[146, 134, 158], [136, 132, 156], [154, 134, 152], [140, 138, 152]], gold: [166, 132, 92], roof: [[78, 66, 112], [100, 66, 92], [72, 78, 110], [88, 62, 114]],
  light: [206, 124, 255], stain: [[198, 104, 255], [110, 84, 190], [230, 120, 200], [80, 60, 140]], leaf: [84, 66, 98], bloom: [204, 110, 255], floor: [96, 84, 110],
};
let L = HEAVEN;

export const TONE: Tone = {
  wall: [226, 216, 198], trim: HEAVEN.gold, wood: [176, 142, 104], metal: [206, 172, 96], cloth: [84, 128, 196], cloth2: [232, 206, 150], roof: HEAVEN.roof[0], light: HEAVEN.light, fire: [255, 226, 130], sign: 'round',
};
const DARK: Tone = {
  wall: [136, 124, 148], trim: FALLEN.gold, wood: [92, 76, 96], metal: [118, 98, 108], cloth: [92, 48, 124], cloth2: [70, 60, 100], roof: FALLEN.roof[0], light: FALLEN.light, fire: [208, 110, 255], sign: 'round',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- pieces

/** Smooth marble slabs with soft veins, a gold line near the top. */
function marble(k: Kit, w: number, h: number, col: RGB, o: { line?: boolean; pil?: number } = {}): void {
  ashlar(k, w, h, col, 0.62, 0.34, 0.035, 0.2);
  const { g } = k;
  g.lineCap = 'round';
  for (let i = 0; i < w * h * 0.9; i++) {
    let [x, y] = [k.r() * w, k.r() * h];
    g.strokeStyle = css(mixRgb(col, [120, 124, 150], 0.5), 0.35);
    g.lineWidth = 0.012 + k.r() * 0.014;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += 0.06 + k.r() * 0.14;
      y += (k.r() - 0.4) * 0.16;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.lineCap = 'butt';
  if (o.pil) {
    // flat pilasters
    const n = Math.max(1, Math.round(w / o.pil));
    for (let i = 0; i <= n; i++) {
      const u = Math.min(w - 0.1, Math.max(0.1, (w * i) / n));
      g.fillStyle = css(darker(col, 0.3), 0.7);
      g.fillRect(u - 0.06, 0, 0.17, h);
      g.fillStyle = css(lit(col, 0.16));
      g.fillRect(u - 0.08, 0, 0.15, h);
      g.fillStyle = css(darker(col, 0.25), 0.5);
      for (const q of [-0.035, 0.005]) g.fillRect(u + q, 0.18, 0.012, h - 0.36);
      g.fillStyle = css(L.gold);
      g.fillRect(u - 0.1, h - 0.2, 0.19, 0.07);
      g.fillRect(u - 0.1, 0.1, 0.19, 0.04);
    }
  }
  if (o.line !== false) {
    g.fillStyle = css(darker(L.gold, 0.4));
    g.fillRect(0, h - 0.1, w, 0.075);
    g.fillStyle = css(L.gold);
    g.fillRect(0, h - 0.085, w, 0.06);
  }
  if (L.ruin) {
    cracks(k, w, h, Math.round(w * 1.1), 0.6);
    // light seeping through one crack
    if (k.r() < 0.6 && w > 1) seep(k, w * (0.2 + k.r() * 0.6), h * 0.75, h * 0.5);
  }
}
function seep(k: Kit, u: number, v: number, l: number): void {
  const p: [number, number][] = [[u, v]];
  for (let i = 0; i < 4; i++) p.push([p[i][0] + (k.r() - 0.5) * 0.22, p[i][1] - l / 4]);
  const run = (q: G, col: string, w: number): void => {
    q.strokeStyle = col;
    q.lineWidth = w;
    q.beginPath();
    for (const e of p) q.lineTo(e[0], e[1]);
    q.stroke();
  };
  run(k.g, css(darker(L.light, 0.3), 0.6), 0.05);
  run(k.g, css(lighter(L.light, 0.4)), 0.018);
  run(k.glow, css(L.light, 0.4), 0.09);
  run(k.glow, css(lighter(L.light, 0.5)), 0.025);
  k.hasGlow = true;
}

/** Column; in the ruins some have lost their upper part. */
function post(k: Kit, x: number, y: number, r: number, z0: number, z1: number, whole = false): boolean {
  if (L.ruin && !whole && k.r() < 0.3) {
    const h = (z1 - z0) * (0.3 + k.r() * 0.35);
    lathe(k, x, y, [[r * 1.45, z0], [r * 1.45, z0 + 0.06], [r * 1.08, z0 + 0.12], [r, z0 + h]], L.marble[0], { top: darker(L.marble[0], 0.2) });
    return false;
  }
  column(k, x, y, r, z0, z1, L.marble[0], L.gold);
  return true;
}

/** Golden dome with ribs on a low drum. */
function dome(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB = L.gold): void {
  lathe(k, x, y, [[r * 1.02, z - 0.05], [r * 1.08, z], [r * 1.08, z + 0.08], [r, z + 0.12]], L.marble[0]);
  const prof = domeProfile(r, z + 0.1, h, 0.02);
  lathe(k, x, y, prof, col, { shine: L.ruin ? 0.12 : 0.5 });
  ribs(k, x, y, prof, 16, css(darker(col, 0.45), 0.6), 0.022, 0.1);
  ribs(k, x, y, prof.map(([a, b]) => [a, b + 0.012]), 16, css(lit(col, 0.5), 0.6), 0.012, 0.14);
  ring(k, x, y, r * 1.08, z + 0.04, css(L.gold), 0.04);
  if (L.ruin && r > 0.5) {
    // broken plate with the light of the sky behind it
    k.screen();
    const [X, Y, R] = [k.px(x, y) + r * 24, k.py(x, y, z + h * 0.55), r * 26];
    const p = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      const q = R * (0.6 + k.r() * 0.6);
      return [X + Math.cos(a) * q * 0.75, Y + Math.sin(a) * q * 0.7] as const;
    });
    for (const [q, c] of [[k.g, css([38, 26, 54])], [k.glow, css(L.light, 0.5)]] as const) {
      q.fillStyle = c;
      q.beginPath();
      for (const e of p) q.lineTo(e[0], e[1]);
      q.closePath();
      q.fill();
    }
    k.glow.fillStyle = '#000';
    k.g.strokeStyle = css(darker(col, 0.5));
    k.g.lineWidth = 2;
    k.g.stroke();
  }
  finial(k, x, y, z + h + 0.06, L.gold, 1.1);
}

/** Tilted golden ring floating around a point; draw the far half, then the thing, then the near half. */
function orbit(k: Kit, x: number, y: number, z: number, r: number, tilt: number, near: boolean, w = 0.09): void {
  k.screen();
  const [X, Y] = [k.px(x, y), k.py(x, y, z)];
  const R = r * 67.9;
  const arc = (q: G, dy: number): void => {
    // the fallen rings are broken in pieces
    const parts = L.ruin ? (near ? [[0.12, 0.38], [0.52, 0.86]] : [[1.1, 1.36], [1.55, 1.9]]) : near ? [[0, 1]] : [[1, 2]];
    for (const [a, b] of parts) {
      q.beginPath();
      q.ellipse(X, Y + dy, R, R * 0.34, tilt, Math.PI * a, Math.PI * b);
      q.stroke();
    }
  };
  const { g } = k;
  const s = near ? 1 : 0.78;
  g.lineCap = 'round';
  for (const [f, c, dy] of [[1.25, css(darker(L.gold, 0.6)), 1], [1, css(near ? L.gold : darker(L.gold, 0.25)), 0], [0.34, css(lighter(L.gold, 0.6)), -w * 18]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w * 96 * f * s;
    arc(g, dy);
  }
  const q = k.glow;
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.strokeStyle = css(L.light, 0.3);
  q.lineWidth = w * 96 * 2.4;
  arc(q, 0);
  q.strokeStyle = css(lighter(L.light, 0.3), 0.85);
  q.lineWidth = w * 96 * 0.7;
  arc(q, 0);
  k.hasGlow = true;
  g.lineCap = 'butt';
  k.record([[x - r * 0.7, y + r * 0.7, z + r * 0.3], [x + r * 0.7, y - r * 0.7, z + r * 0.3]]);
}

/** Spread wings in the screen plane, root at (x, y, z). */
function wings(k: Kit, x: number, y: number, z: number, s: number, col: RGB): void {
  k.facing(x, y, z);
  const { g } = k;
  for (const q of [-1, 1]) {
    if (L.ruin && q > 0) s *= 0.72; // one wing is broken
    for (const [n, len, a0, a1, l] of [[9, 1.45, 0.78, -0.55, -0.1], [7, 1, 0.92, -0.3, 0.1], [5, 0.6, 1.1, 0, 0.26]] as const) {
      for (let i = n - 1; i >= 0; i--) {
        const t = i / (n - 1);
        const a = a0 + (a1 - a0) * t;
        const root = [q * (0.06 + 0.16 * (1 - t)) * s, (0.05 + 0.32 * (1 - t)) * s];
        const le = len * s * (1 - t * 0.5);
        const [tx, ty] = [root[0] + q * Math.cos(a) * le, root[1] + Math.sin(a) * le];
        const w = 0.075 * s;
        const [nx, ny] = [-Math.sin(a) * w, q * Math.cos(a) * w];
        g.fillStyle = css(lit(col, l - (q > 0 ? 0.12 : 0)));
        g.strokeStyle = css(darker(col, 0.5), 0.6);
        g.lineWidth = 0.014;
        g.beginPath();
        g.moveTo(root[0], root[1]);
        g.quadraticCurveTo(root[0] + (tx - root[0]) * 0.6 + nx * 1.6, root[1] + (ty - root[1]) * 0.6 + ny * 1.6, tx, ty);
        g.quadraticCurveTo(root[0] + (tx - root[0]) * 0.6 - nx * 1.6, root[1] + (ty - root[1]) * 0.6 - ny * 1.6, root[0], root[1]);
        g.fill();
        g.stroke();
      }
    }
  }
  k.record([[x - s * 0.6, y + s * 0.6, z + s * 1.1], [x + s * 0.6, y - s * 0.6, z + s * 1.1]]);
}

/** Sun of gold with long rays, floating. */
function sun(k: Kit, x: number, y: number, z: number, s: number, light = 5): void {
  halo(k, x, y, z, s * 2.6, L.light, 0.75);
  k.facing(x, y, z);
  const { g } = k;
  const ray = (q: G, f: number): void => {
    q.beginPath();
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2 + Math.PI / 32;
      const r = i % 2 ? 0.62 : i % 4 ? 0.95 : 1.3;
      q.lineTo(Math.cos(a) * r * s * f, Math.sin(a) * r * s * f);
    }
    q.closePath();
  };
  ray(g, 1.06);
  g.fillStyle = css(darker(L.gold, 0.55));
  g.fill();
  ray(g, 1);
  g.fillStyle = css(L.gold);
  g.fill();
  const gr = g.createRadialGradient(-s * 0.15, s * 0.18, 0, 0, 0, s * 0.6);
  gr.addColorStop(0, css(L.ruin ? lighter(L.light, 0.6) : [255, 253, 236]));
  gr.addColorStop(1, css(L.ruin ? darker(L.light, 0.4) : lighter(L.gold, 0.3)));
  g.fillStyle = gr;
  g.strokeStyle = css(darker(L.gold, 0.45));
  g.lineWidth = 0.03;
  g.beginPath();
  g.arc(0, 0, s * 0.52, 0, 7);
  g.fill();
  g.stroke();
  k.glow.fillStyle = css(L.light, 0.85);
  ray(k.glow, 0.92);
  k.glow.fill();
  k.glow.fillStyle = '#000';
  k.hasGlow = true;
  k.record([[x - s * 0.7, y + s * 0.7, z + s], [x + s * 0.7, y - s * 0.7, z + s]]);
  if (light) k.lamps.push({ x, y, r: light, rgb: L.light });
}

/** Low roof with a carved pediment. */
function pediment(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, rise: number, col: RGB, wall: RGB): void {
  const [a, b] = hip(k, v, z, rise, 0, 0.12, (w, h) => {
    slates(k, w, h, col, 0.17, 0.16, 0.6, 0.1);
    if (L.ruin) holes(k, w, h);
  }, L.gold, (w, h) => {
    const { g } = k;
    g.fillStyle = css(lit(wall, 0.06));
    g.fillRect(0, 0, w, h);
    // sunk field with a relief: sun between wings
    g.fillStyle = css(darker(wall, 0.28));
    g.beginPath();
    g.moveTo(w * 0.13, 0.09);
    g.lineTo(w * 0.87, 0.09);
    g.lineTo(w / 2, h * 0.84);
    g.fill();
    const s = Math.min(h * 0.34, 0.4);
    const [cx, cy] = [w / 2, 0.12 + s * 0.8];
    g.fillStyle = css(lit(wall, 0.2));
    for (const q of [-1, 1]) for (let i = 0; i < 5; i++) {
      const l = s * (2.3 - i * 0.36);
      g.beginPath();
      g.moveTo(cx, cy + s * (0.45 - i * 0.2));
      g.quadraticCurveTo(cx + q * l * 0.6, cy + s * (0.65 - i * 0.24), cx + q * l, cy + s * (0.12 - i * 0.2));
      g.quadraticCurveTo(cx + q * l * 0.6, cy + s * (0.3 - i * 0.24), cx, cy + s * (0.24 - i * 0.2));
      g.fill();
    }
    g.fillStyle = css(L.gold);
    g.strokeStyle = css(darker(L.gold, 0.5));
    g.lineWidth = 0.02;
    g.beginPath();
    g.arc(cx, cy, s * 0.55, 0, 7);
    g.fill();
    g.stroke();
    g.strokeStyle = css(L.gold);
    g.lineWidth = 0.1;
    g.beginPath();
    g.moveTo(0, 0.02);
    g.lineTo(w / 2, h);
    g.lineTo(w, 0.02);
    g.closePath();
    g.stroke();
  }, true);
  for (const p of [a, b]) finial(k, p[0], p[1], p[2], L.gold, 0.9);
}
/** Missing tiles. */
function holes(k: Kit, w: number, h: number): void {
  const { g } = k;
  for (let i = 0; i < Math.max(1, w * h * 0.2); i++) {
    const [u, v, s] = [w * (0.15 + k.r() * 0.7), h * (0.2 + k.r() * 0.55), 0.16 + k.r() * 0.24];
    g.fillStyle = css([36, 26, 50]);
    g.beginPath();
    for (let j = 0; j < 9; j++) {
      const a = (j / 9) * Math.PI * 2;
      const q = s * (0.6 + k.r() * 0.6);
      g.lineTo(u + Math.cos(a) * q * 1.3, v + Math.sin(a) * q * 0.8);
    }
    g.fill();
    g.strokeStyle = css([120, 96, 110], 0.8);
    g.lineWidth = 0.03;
    g.beginPath();
    g.moveTo(u - s, v - s * 0.2);
    g.lineTo(u + s, v + s * 0.1);
    g.stroke();
  }
}

/** Entablature: marble band with gold dentils and a cornice. */
function cornice(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, h: number, col: RGB, ov = 0.05, topCol?: RGB): void {
  k.box(v.x0 - ov, v.y0 - ov, v.x1 + ov, v.y1 + ov, z, z + h, col, (w, hh) => {
    const { g } = k;
    g.fillStyle = css(lit(col, 0.05));
    g.fillRect(0, 0, w, hh);
    const n = Math.round(w / 0.22);
    for (let i = 0; i < n; i++) {
      g.fillStyle = css(i % 2 ? L.gold : darker(col, 0.22));
      g.fillRect((w * (i + 0.2)) / n, hh * 0.24, (w / n) * 0.6, hh * 0.42);
    }
  });
  const e = ov + 0.07;
  k.box(v.x0 - e, v.y0 - e, v.x1 + e, v.y1 + e, z + h, z + h + 0.07, L.gold);
  const zt = z + h + 0.07;
  const top0 = topCol ?? lit(col, -0.06);
  if (!topCol) {
    k.poly([[v.x0 - e, v.y0 - e, zt], [v.x1 + e, v.y0 - e, zt], [v.x1 + e, v.y1 + e, zt], [v.x0 - e, v.y1 + e, zt]], css(top0));
    return;
  }
  // terrace: slabs with a gold and blue inlay
  k.face([[v.x0 - e, v.y1 + e, zt], [v.x1 + e, v.y1 + e, zt], [v.x1 + e, v.y0 - e, zt], [v.x0 - e, v.y0 - e, zt]], (w, hh) => {
    const { g } = k;
    g.fillStyle = css(darker(top0, 0.25));
    g.fillRect(0, 0, w, hh);
    for (let i = 0, u = 0.06; u < w - 0.06; u += 0.44, i++) for (let j = 0, t = 0.06; t < hh - 0.06; t += 0.44, j++) {
      g.fillStyle = css(vary(k, (i + j) % 2 ? top0 : darker(top0, 0.1), 0.05));
      g.fillRect(u, t, Math.min(0.42, w - 0.06 - u), Math.min(0.42, hh - 0.06 - t));
    }
    const m = 0.24;
    if (w < 0.9 || hh < 0.9) return;
    g.strokeStyle = css(L.gold);
    g.lineWidth = 0.07;
    g.strokeRect(m, m, w - m * 2, hh - m * 2);
    g.strokeStyle = css(L.roof[0], 0.85);
    g.lineWidth = 0.035;
    g.strokeRect(m + 0.1, m + 0.1, w - m * 2 - 0.2, hh - m * 2 - 0.2);
  });
}

/** Hall with columns before both visible walls, carrying cornice and pediment. */
function peri(c: Ctx, v: Vol, roof: RGB | null, o: { rise?: number; step?: number; win?: boolean } = {}): void {
  const { k, f } = c;
  const col = L.marble[c.v];
  const a = 0.36;
  const z = v.z0;
  slab(k, v.x0 - 0.06, v.y0 - 0.06, v.x1 + 0.06, v.y1 + 0.06, z, z + 0.14, L.marble[1], 0.6);
  const cella: Vol = { ...v, x1: v.x1 - a, y1: v.y1 - a, z0: z + 0.14, h: v.h - 0.14 };
  block(k, cella, 0, (w, h) => marble(k, w, h, lit(col, 0.08), { line: false }), null);
  const step = o.step ?? 0.92;
  if (o.win !== false) bays(c, cella, step, (u, dim) => pane(k, u, v.h * 0.22, 0.36, v.h * 0.52, { shape: 'round', frame: L.gold, bars: 'lead', stain: L.stain, dim: dim + 0.05, lit: k.r() < (L.ruin ? 0.5 : 0.95) }));
  const r = 0.105;
  const cols: [number, number][] = [];
  const nx = Math.max(1, Math.round((v.x1 - v.x0 - 0.3) / step));
  const ny = Math.max(1, Math.round((v.y1 - v.y0 - 0.3) / step));
  for (let i = 0; i <= nx; i++) cols.push([v.x0 + 0.16 + ((v.x1 - v.x0 - 0.32) * i) / nx, v.y1 - 0.15]);
  for (let i = 0; i < ny; i++) cols.push([v.x1 - 0.16, v.y0 + 0.16 + ((v.y1 - v.y0 - 0.32) * i) / ny]);
  cols.sort((p, q) => p[0] + p[1] - q[0] - q[1]);
  for (const [i, [x, y]] of cols.entries()) {
    const u = f.side === 'S' ? x - f.c : f.c - y;
    const front = f.side === 'S' ? y > v.y1 - 0.2 : x > v.x1 - 0.2;
    if (v.door && front && Math.abs(u) < 0.62) continue;
    post(k, x, y, r, z + 0.14, z + v.h, i === cols.length - 1);
  }
  if (v.under) {
    cornice(k, v, z + v.h, 0.2, col, 0.05, L.ruin ? [104, 92, 118] : [226, 216, 194]);
    return;
  }
  cornice(k, v, z + v.h, 0.24, col);
  if (!roof) return garden(c, v, z + v.h + 0.31);
  pediment(k, v, z + v.h + 0.31, o.rise ?? Math.min(1.3, Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.36), roof, col);
}

/** Roof garden behind a balustrade. */
function garden(c: Ctx, v: Vol, z: number): void {
  const { k } = c;
  const rail = (ax: number, ay: number, bx: number, by: number): void => {
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 0.17));
    for (let i = 0; i <= n; i++) {
      if (L.ruin && k.r() < 0.3) continue;
      const [x, y] = [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n];
      k.line([x, y, z], [x, y, z + 0.2], css(L.marble[1]), 0.055);
    }
    k.line([ax, ay, z + 0.23], [bx, by, z + 0.23], css(lit(L.marble[0], 0.1)), 0.075);
  };
  rail(v.x0, v.y0, v.x1, v.y0);
  rail(v.x0, v.y0, v.x0, v.y1);
  const n = Math.max(1, Math.round(((v.x1 - v.x0) * (v.y1 - v.y0)) / 1.6));
  for (let i = 0; i < n; i++) {
    const [x, y] = [v.x0 + (v.x1 - v.x0) * ((i + 0.5) / n), v.y0 + (v.y1 - v.y0) * (0.35 + 0.3 * (i % 2))];
    leaves(k, x, y, z + 0.18, 0.42, 0.42, L.leaf, { flowers: L.bloom });
  }
  rail(v.x1, v.y0, v.x1, v.y1);
  rail(v.x0, v.y1, v.x1, v.y1);
}

/** Round belvedere: solid drum, open lantern, dome, floating ring. */
function belvedere(c: Ctx, v: Vol, big = 1): void {
  const { k } = c;
  const [x, y] = mid(v);
  const r = (Math.min(v.x1 - v.x0, v.y1 - v.y0) / 2) * 0.95;
  const col = L.marble[c.v];
  const z1 = v.z0 + v.h;
  shade(k, x, y, v.z0 + 0.01, r * 1.5, 0.3);
  lathe(k, x, y, [[r * 1.08, v.z0], [r * 1.08, v.z0 + 0.12], [r, v.z0 + 0.18], [r * 0.95, z1]], col);
  const { g } = k;
  k.screen();
  for (let z = v.z0 + 0.5; z < z1 - 0.2; z += 0.34) ring(k, x, y, r * (1 - (0.05 * (z - v.z0)) / v.h), z, css(darker(col, 0.3), 0.35), 0.012);
  void g;
  for (const a of [Math.PI * 0.68, Math.PI * 0.32, Math.PI * 0.04]) {
    const dim = onRound(k, x, y, r * 0.97, a, v.z0);
    if (v.h > 1.6) pane(k, 0, v.h * 0.5, Math.min(0.3, r * 0.5), Math.min(1, v.h * 0.34), { shape: 'round', frame: L.gold, bars: 'lead', stain: L.stain, dim, lit: true });
  }
  lathe(k, x, y, [[r * 0.96, z1 - 0.05], [r * 1.12, z1 + 0.05], [r * 1.12, z1 + 0.16]], L.marble[1], { top: lit(L.marble[1], 0.05) });
  ring(k, x, y, r * 1.12, z1 + 0.1, css(L.gold), 0.05);
  // lantern
  const zl = z1 + 0.16;
  const h = 0.8 * big;
  const n = 8;
  const at = (i: number): [number, number] => [x + Math.cos(((i + 0.5) / n) * Math.PI * 2) * r * 0.82, y + Math.sin(((i + 0.5) / n) * Math.PI * 2) * r * 0.82];
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => at(a)[0] + at(a)[1] - at(b)[0] - at(b)[1]);
  idx.slice(0, 4).forEach((i) => column(k, ...at(i), 0.055, zl, zl + h, L.marble[0], L.gold));
  halo(k, x, y, zl + h * 0.5, r * 1.1, L.light, 0.9);
  lathe(k, x, y, [[0.1, zl], [0.14, zl + 0.16], [0.09, zl + 0.36], [0, zl + 0.5]], lighter(L.light, 0.4), { glow: L.light });
  idx.slice(4).forEach((i) => column(k, ...at(i), 0.055, zl, zl + h, L.marble[0], L.gold));
  const zd = zl + h;
  orbit(k, x, y, zd + r * 0.75, r * 1.5, -0.2, false);
  dome(k, x, y, r * 0.98, zd + 0.02, r * 1.02);
  orbit(k, x, y, zd + r * 0.75, r * 1.5, -0.2, true);
  k.lamps.push({ x, y, r: 2.6, rgb: L.light });
}

function volume(c: Ctx, v: Vol): void {
  const { k, b } = c;
  const home = HOMES.includes(b.purpose);
  const col = L.marble[c.v];
  const roof = L.roof[(c.v + (b.purpose === 'inn' ? 1 : b.purpose === 'library' ? 3 : b.purpose === 'theatre' ? 3 : 0)) % 4];
  if (v.kind === 'yard') return court(c, v);
  if (v.kind === 'tower') return belvedere(c, home ? { ...v, h: v.h * 0.8 } : v);
  if (v.kind === 'forge') return hearth(c, v);
  if (!home && v.kind !== 'upper') return peri(c, v, v.kind === 'wing' ? null : roof);
  block(k, v, 0, (w, h) => marble(k, w, h, col, { pil: home ? 1.3 : 0.95 }), null);
  bays(c, v, home ? 1.3 : 0.95, (u, dim) => pane(k, u, v.h * 0.26, home ? 0.42 : 0.36, v.h * 0.48, { shape: 'round', frame: L.gold, bars: 'lead', stain: home ? undefined : L.stain, dim, sill: true, lit: k.r() < (L.ruin ? 0.5 : 0.9) }), { gap: 1 });
  cornice(k, v, top(v), 0.16, col, 0.04, L.ruin ? [104, 92, 118] : [226, 216, 194]);
  if (v.under) return;
  const z = top(v) + 0.23;
  const [w, d] = [v.x1 - v.x0, v.y1 - v.y0];
  if (v.kind === 'wing') return garden(c, v, z);
  if (v.kind === 'upper' && Math.abs(w - d) < 1.1) return dome(k, ...mid(v), Math.min(w, d) * 0.46, z, Math.min(w, d) * 0.44, home ? roof : L.gold);
  pediment(k, v, z, Math.min(1.35, Math.min(w, d) * 0.4), roof, col);
}

/** Exercise court: a statue on a mosaic. */
function court(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.1, L.marble[1], 0.45);
  const [x, y] = mid(v);
  const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.42;
  ring(k, x, y, r, 0.11, css(L.gold), 0.06, true);
  ring(k, x, y, r * 0.8, 0.11, css(L.roof[0], 0.8), 0.05, true);
  for (const [a, b2] of [[v.x0 + 0.16, v.y0 + 0.16], [v.x1 - 0.16, v.y0 + 0.16], [v.x0 + 0.16, v.y1 - 0.16]]) post(k, a, b2, 0.09, 0.1, 1.3);
  plinth(k, x, y, 0.2, 0.1, 0.24, L.marble[0]);
  statue(k, x, y, 0.4, 1, lit(L.marble[1], -0.04), 'sword', { wings: true, armour: true });
  post(k, v.x1 - 0.16, v.y1 - 0.16, 0.09, 0.1, 1.3);
}

/** Forge of light: an open pavilion around a star. */
function hearth(c: Ctx, v: Vol): void {
  const { k } = c;
  const [x, y] = mid(v);
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.14, L.marble[1], 0.5);
  const e = 0.2;
  const h = v.h + 0.45;
  for (const [a, b] of [[v.x0 + e, v.y0 + e], [v.x1 - e, v.y0 + e], [v.x0 + e, v.y1 - e]]) column(k, a, b, 0.12, 0.14, h, L.marble[0], L.gold);
  basin(k, x, y, 0.5, 0.14, 0.4, L.gold, [255, 236, 170], L.light);
  sun(k, x + 0.1, y + 0.1, 0.92, 0.4, 3.6);
  column(k, v.x1 - e, v.y1 - e, 0.12, 0.14, h, L.marble[0], L.gold);
  cornice(k, v, h, 0.18, L.marble[c.v], 0.05, L.ruin ? [104, 92, 118] : [226, 216, 194]);
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  dome(k, x, y, w * 0.42, h + 0.25, w * 0.36);
  k.smoke.push([x, y, h + 0.4 + w * 0.36]);
}

/** Doorway: steps, two columns, a small golden arch with a sun. */
function portal(c: Ctx, w: number, h: number, big: boolean, d = 0.03): void {
  const { k, f } = c;
  const z = 0.14;
  const col = L.marble[0];
  steps(k, f, w + 0.7, 2, z, L.marble[1], d, 0.12);
  onFront(k, f, d);
  const { g } = k;
  g.fillStyle = css(lit(col, 0.1 - c.dim));
  g.beginPath();
  g.moveTo(-w / 2 - 0.2, 0);
  g.lineTo(-w / 2 - 0.2, z + h - w * 0.5);
  g.ellipse(0, z + h - w * 0.5, w / 2 + 0.2, w / 2 + 0.2, 0, Math.PI, 0, true);
  g.lineTo(w / 2 + 0.2, 0);
  g.fill();
  g.strokeStyle = css(lit(L.gold, -c.dim));
  g.lineWidth = 0.05;
  g.stroke();
  gateway(k, 0, z, w, h, { shape: 'round', col: L.ruin ? [74, 52, 96] : [92, 134, 190], frame: L.gold, kind: 'double', t: 0.07, dim: c.dim, rgb: L.light });
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = fp(f, q * (w / 2 + 0.36), d + 0.14);
    column(k, x, y, big ? 0.12 : 0.09, 0, z + h * 0.9, col, L.gold);
    const zz = z + h * 0.9;
    lathe(k, x, y, [[0.05, zz], [0.13, zz + 0.1], [0.12, zz + 0.22], [0, zz + 0.32]], lighter(L.light, 0.35), { glow: L.light, shine: 0.6 });
    halo(k, x, y, zz + 0.16, 0.45, L.light, 0.9);
    k.lamps.push({ x, y, r: 1.9, rgb: L.light });
  }
}

// ---------------------------------------------------------------- buildings

function common(c: Ctx): void {
  const { k, f } = c;
  const home = HOMES.includes(c.b.purpose);
  yard(k, L.floor, 0.5, 0.1);
  for (const v of plan(c, home ? 1.5 : 1.75)) volume(c, v);
  portal(c, home ? 0.78 : 0.98, home ? 1.14 : 1.36, !home);
  if (home) sign(c, 0, 1.66, 0.21, 0.1);
  else sign(c, 0, 1.98, 0.26, 0.16);
  if (home) for (const u of f.side === 'S' ? [-1.05, 1.05] : [1.05, -1.05]) {
    const [x, y] = fp(f, u, 0.16);
    if (c.v !== 1 || u < 0) {
      lathe(k, x, y, [[0.1, 0], [0.17, 0.14], [0.15, 0.24], [0.19, 0.28]], L.marble[0], { top: [96, 72, 58] });
      leaves(k, x, y, 0.4, 0.24, 0.34, L.leaf, { flowers: L.bloom, lumps: 3 });
    }
  }
  dress(c, { gap: home ? 1.2 : 1.12, d: 0.3 });
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  slab(k, 0.1, 0.1, W - 0.1, D - 0.1, 0, 0.06, L.marble[0], 0.5);
  fair(c, (x, y, w, d, i) => {
    for (const [a, b] of [[x + w / 2 - 0.04, y - d / 2 + 0.04], [x - w / 2 + 0.04, y + d / 2 - 0.04], [x + w / 2 - 0.04, y + d / 2 - 0.04]]) column(k, a, b, 0.05, 0, 1.4, L.marble[0], L.gold, false);
    const v = { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2 };
    cornice(k, v, 1.4, 0.1, L.marble[0], 0.02);
    hip(k, v, 1.57, 0.4, 0.45, 0.08, (ww, hh) => slates(k, ww, hh, L.roof[i % 4], 0.13, 0.14, 0.6, 0.08), L.gold);
  }, (x, y) => {
    basin(k, x, y, 0.66, 0.06, 0.26, L.marble[1], L.ruin ? [90, 60, 130] : [120, 200, 228], L.light);
    column(k, x, y, 0.1, 0.3, 1.35, L.marble[0], L.gold);
    orbit(k, x, y, 1.85, 0.62, -0.25, false, 0.06);
    sun(k, x, y, 1.85, 0.34, 3.4);
    orbit(k, x, y, 1.85, 0.62, -0.25, true, 0.06);
  });
  for (const u of f.side === 'S' ? [-0.95, 0.95] : [0.95, -0.95]) column(k, ...fp(f, u, -0.08), 0.13, 0, 1.8, L.marble[0], L.gold);
  onFront(k, f, -0.02);
  const { g } = k;
  g.fillStyle = css(L.marble[0]);
  g.fillRect(-1.15, 1.8, 2.3, 0.2);
  g.fillStyle = css(L.gold);
  g.fillRect(-1.2, 1.98, 2.4, 0.07);
  g.beginPath();
  g.moveTo(-1.1, 2.05);
  g.lineTo(0, 2.42);
  g.lineTo(1.1, 2.05);
  g.fillStyle = css(lit(L.marble[0], -0.06));
  g.fill();
  g.strokeStyle = css(L.gold);
  g.lineWidth = 0.05;
  g.stroke();
  sign(c, 0, 1.96, 0.26, 0.05);
  dress(c, { gap: 1.3 });
}

/** Great temple: high stairs, a deep porch, a winged sun over the roof. */
function temple(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.3);
  const s = Math.min(q.l, q.r, 3.3);
  yard(k, L.floor, 0.5, 0.05);
  const base = vol(f, -s - 0.1, s + 0.1, -q.back - 0.1, -0.35, 0, 0.42);
  slab(k, base.x0 - 0.14, base.y0 - 0.14, base.x1 + 0.14, base.y1 + 0.14, 0, 0.2, L.marble[1], 0.7);
  slab(k, base.x0, base.y0, base.x1, base.y1, 0.2, 0.42, L.marble[0], 0.7);
  const hall = vol(f, -s, s, -q.back, -0.5, 0.42, 2.05, 'main', true);
  peri(c, hall, L.roof[0], { rise: 1.35, step: 0.8 });
  // stairs and door inside the porch
  steps(k, f, 2, 4, 0.42, L.marble[1], -0.36, 0.12);
  onFront(k, f, -0.84);
  gateway(k, 0, 0.56, 1, 1.42, { shape: 'round', col: L.ruin ? [74, 52, 96] : [92, 134, 190], frame: L.gold, kind: 'double', t: 0.09, dim: c.dim, rgb: L.light });
  for (const u of f.side === 'S' ? [-0.78, 0.78] : [0.78, -0.78]) column(k, ...fp(f, u, -0.65), 0.12, 0.56, 2.47, L.marble[0], L.gold);
  const [x, y] = mid(hall);
  const z = 5.05;
  orbit(k, x, y, z, 1.5, -0.16, false);
  wings(k, x, y, z - 0.35, 1.25, L.ruin ? [120, 104, 136] : [250, 244, 230]);
  sun(k, x, y, z, 0.62, 6);
  orbit(k, x, y, z, 1.5, -0.16, true);
  for (const u of f.side === 'S' ? [-1.75, 1.75] : [1.75, -1.75]) {
    const [a, b] = fp(f, u, -0.02);
    plinth(k, a, b, 0.24, 0, 0.42, L.marble[1]);
    statue(k, a, b, 0.48, 1.05, lit(L.marble[1], -0.05), 'staff', { wings: true });
  }
  for (const u of f.side === 'S' ? [-2.5, 2.5] : [2.5, -2.5]) brazier(k, ...fp(f, u, 0.02), 0, L.gold, c.t.fire, 1.2, 3);
}

/** Palace: colonnades around a golden dome, belvederes at the corners, rings and a crown of light above. */
function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.3);
  const col = L.marble[c.v];
  const B = -q.back;
  yard(k, L.floor, 0.5, 0.05);
  const list: Vol[] = [
    vol(f, -q.l, -q.l + 1.35, B, B + 1.35, 0, 3.2, 'tower'),
    vol(f, q.r - 1.35, q.r, B, B + 1.35, 0, 3.2, 'tower'),
    vol(f, -q.l + 1.4, q.r - 1.4, B, -2.35, 0, 2.2, 'drum'),
    vol(f, -q.l, -1.55, -2.35, -0.75, 0, 1.45, 'wing'),
    vol(f, 1.55, q.r, -2.35, -0.75, 0, 1.45, 'wing'),
    vol(f, -1.55, 1.55, -2.35, -0.05, 0, 2.15, 'main', true),
  ];
  for (const v of order(list)) {
    if (v.kind === 'tower') belvedere(c, v, 1.1);
    else if (v.kind === 'wing') peri(c, v, null, { step: 0.8 });
    else if (v.kind === 'main') peri(c, v, L.roof[0], { rise: 1.05, step: 0.78 });
    else {
      peri(c, { ...v, under: true }, null, { step: 0.85 });
      const [x, y] = mid(v);
      const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.45;
      const z = top(v) + 0.27;
      shade(k, x, y, z + 0.01, r * 1.35, 0.35);
      lathe(k, x, y, [[r * 1.06, z], [r * 1.06, z + 0.14], [r, z + 0.18]], L.marble[1]);
      lathe(k, x, y, [[r * 0.86, z + 0.18], [r * 0.86, z + 1.35]], darker(col, 0.05));
      for (const a of [0.92, 0.75, 0.58, 0.42, 0.25, 0.08]) {
        const dim = onRound(k, x, y, r * 0.87, Math.PI * a, z);
        pane(k, 0, 0.4, 0.34, 0.72, { shape: 'round', frame: L.gold, bars: 'lead', stain: L.stain, dim, lit: true });
      }
      const n = 18;
      for (const i of Array.from({ length: n }, (_, j) => j).sort((a, b) => Math.cos(((a + 0.5) / n) * Math.PI * 2 - Math.PI / 4) - Math.cos(((b + 0.5) / n) * Math.PI * 2 - Math.PI / 4)).slice(n / 2 - 1)) {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        post(k, x + Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97, 0.075, z + 0.18, z + 1.35, i % 2 === 0);
      }
      lathe(k, x, y, [[r * 1.04, z + 1.35], [r * 1.08, z + 1.42], [r * 1.08, z + 1.6]], L.marble[0], { top: lit(L.marble[0], -0.05) });
      ring(k, x, y, r * 1.085, z + 1.5, css(L.gold), 0.07);
      const zd = z + 1.62;
      orbit(k, x, y, zd + r * 0.62, r * 1.42, -0.17, false, 0.13);
      dome(k, x, y, r * 0.96, zd, r * 0.92);
      orbit(k, x, y, zd + r * 0.62, r * 1.42, -0.17, true, 0.13);
      const zs = zd + r * 0.95 + 1.2;
      wings(k, x, y, zs - 0.35, 1.15, L.ruin ? [120, 104, 136] : [250, 244, 230]);
      sun(k, x, y, zs, 0.56, 7);
    }
  }
  portal(c, 1.1, 1.48, true, 0.02);
  onFront(k, f, 0.12);
  plaque(k, 0, 1.98, 0.3, 'crown', 'round', c.t.cloth, L.gold, c.dim * 0.5);
  onFront(k, f, -0.72);
  for (const u of [-1.75, 1.75]) cloth(k, u, 1.5, 0.4, 1.15, c.t.cloth, L.gold, 'sun', 'point', c.dim);
  for (const u of f.side === 'S' ? [-2.15, 2.15] : [2.15, -2.15]) {
    const [x, y] = fp(f, u, -0.22);
    plinth(k, x, y, 0.28, 0, 0.5, L.marble[1]);
    statue(k, x, y, 0.56, 1.25, lit(L.marble[1], -0.05), 'staff', { wings: true, crown: L.gold });
  }
  for (const u of f.side === 'S' ? [-3.05, 3.05] : [3.05, -3.05]) if (u > -q.l && u < q.r) brazier(k, ...fp(f, u, -0.25), 0, L.gold, c.t.fire, 1.4, 3.2);
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.75, sand: L.ruin ? [126, 112, 134] : [240, 222, 176],
    wallPaint: (w, h) => {
      marble(k, w, h, L.marble[0], { pil: w });
      const { g } = k;
      // arcade
      g.fillStyle = css(darker(L.marble[0], 0.35));
      g.beginPath();
      g.ellipse(w / 2, h * 0.5, w * 0.27, w * 0.27, 0, 0, Math.PI);
      g.lineTo(w * 0.23, 0.1);
      g.lineTo(w * 0.77, 0.1);
      g.fill();
      pane(k, w / 2, 0.24, w * 0.38, h * 0.46, { shape: 'round', frame: L.gold, bars: 'lead', stain: L.stain, lit: true, t: 0.03 });
    },
    post: (x, y, z, i) => {
      if (i % 8) {
        column(k, x, y, 0.09, z, z + 0.55, L.marble[0], L.gold);
        lathe(k, x, y, [[0.05, z + 0.55], [0.13, z + 0.65], [0.1, z + 0.78], [0, z + 0.86]], lighter(L.light, 0.35), { glow: L.light, shine: 0.5 });
        k.lamps.push({ x, y, r: 1.8, rgb: L.light });
      } else statue(k, x, y, z, 0.85, lit(L.marble[1], -0.05), 'sword', { wings: true, armour: true });
    },
    gate: () => {
      portal(c, 1.06, 1.42, true);
      onFront(k, f, 0.2);
      plaque(k, 0, 1.94, 0.27, 'swords', 'round', c.t.cloth, L.gold, c.dim);
    },
  });
}

export function draw(c: Ctx): void {
  L = c.pal === 'fallen' ? FALLEN : HEAVEN;
  if (L.ruin) c.t = DARK;
  c.k.glowRgb = L.light;
  switch (c.b.purpose) {
    case 'palace': return palace(c);
    case 'temple': return temple(c);
    case 'market': return market(c);
    case 'arena': return pit(c);
    default: return common(c);
  }
}
export const HEIGHT = { palace: 10.5, temple: 7.2, arena: 4.2, hall: 7.4, home: 5 };
void vary;
