/** Lamia: stepped sandstone with green glaze and gold, great snakes wound around towers, cobra hoods over the doors, silk and still water. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { ashlar, bays, block, fair, mid, order, plan, plinth, reach, top, vol, type Vol } from './mass';
import {
  basin, brazier, cloth, css, darker, domeProfile, fbox, finial, flame, fp, gateway, glyphs, halo, hang, lathe, leaves, limb, lit, mixRgb, onFront, pane, plaque, ring, shade, slab, spark, steps, vary, yard,
  type Kit, type RGB, type V3,
} from './parts';

const SAND: RGB[] = [[226, 190, 134], [214, 172, 116], [232, 204, 156], [206, 162, 122]];
const GREEN: RGB = [52, 136, 98];
const JADE: RGB[] = [[58, 146, 104], [42, 122, 116], [98, 146, 74], [68, 132, 130]];
const GOLDEN: RGB = [232, 188, 86];
const RED: RGB = [176, 62, 50];
const LIGHT: RGB = [255, 206, 118];
const EYE: RGB = [166, 255, 140];

export const TONE: Tone = {
  wall: SAND[0], trim: GOLDEN, wood: [148, 100, 62], metal: [186, 146, 78], cloth: [34, 122, 96], cloth2: [184, 66, 52], roof: GREEN, light: LIGHT, fire: [150, 246, 130], sign: 'diamond',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- snakes

/** Snake body along points, with scales and a pale belly line. */
function body(k: Kit, pts: readonly V3[], w0: number, w1: number, col: RGB): void {
  limb(k, pts, w0, w1, col);
  const { g } = k;
  k.screen();
  const n = pts.length - 1;
  let odd = 0;
  for (let i = 0; i < n; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const [ax, ay, bx, by] = [k.px(a[0], a[1]), k.py(...a), k.px(b[0], b[1]), k.py(...b)];
    const l = Math.hypot(bx - ax, by - ay);
    const m = Math.max(1, Math.round(l / 11));
    for (let j = 0; j < m; j++) {
      const t = (j + 0.5) / m;
      const w = (w0 + ((w1 - w0) * (i + t)) / n) * 96;
      const ang = Math.atan2(by - ay, bx - ax);
      const [X, Y] = [ax + (bx - ax) * t, ay + (by - ay) * t];
      g.save();
      g.translate(X, Y);
      g.rotate(ang);
      g.fillStyle = css(odd++ % 2 ? GOLDEN : darker(col, 0.42), 0.85);
      g.beginPath();
      g.moveTo(-5.2, 0);
      g.lineTo(0, -w * 0.3);
      g.lineTo(5.2, 0);
      g.lineTo(0, w * 0.3);
      g.fill();
      g.restore();
    }
  }
}

/** A snake wound around a post: call with front = false before the post, true after it. */
function coil(k: Kit, x: number, y: number, r: number, z0: number, z1: number, turns: number, w: number, col: RGB, front: boolean): void {
  k.screen();
  const { g } = k;
  // half turns starting at the left edge on screen
  const n = Math.round(turns * 2);
  const c = front ? col : darker(col, 0.34);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    if ((i % 2 === 0) !== front) continue;
    const P: [number, number, number][] = [];
    for (let j = 0; j <= 16; j++) {
      const t = (i + j / 16) / n;
      const a = Math.PI * 0.75 - t * n * Math.PI;
      const [X, Y] = [k.px(x + Math.cos(a) * r, y + Math.sin(a) * r), k.py(x + Math.cos(a) * r, y + Math.sin(a) * r, z0 + (z1 - z0) * t)];
      P.push([X, Y, (j / 16 - 0.5) * 2 * (front ? 1 : -1)]);
    }
    const W = w * 96 * (1 - (0.3 * (i + 0.5)) / n);
    const run = (dx: number, dy: number, f: number, fill: string): void => {
      g.strokeStyle = fill;
      g.lineWidth = W * f;
      g.beginPath();
      for (const [X, Y] of P) g.lineTo(X + dx * W, Y + dy * W);
      g.stroke();
    };
    k.glow.globalCompositeOperation = 'destination-out';
    k.glow.strokeStyle = '#000';
    k.glow.lineWidth = W;
    k.glow.beginPath();
    for (const [X, Y] of P) k.glow.lineTo(X, Y);
    k.glow.stroke();
    k.glow.globalCompositeOperation = 'source-over';
    run(0, 0, 1, css(lit(c, -0.6)));
    run(-0.01, -0.03, 0.86, css(lit(c, -0.22)));
    run(-0.03, -0.1, 0.64, css(c));
    run(-0.05, -0.22, 0.24, css(lit(c, 0.26)));
    if (!front) continue;
    for (let j = 1; j < 16; j++) {
      const [X, Y, q] = P[j];
      const s = Math.sqrt(1 - q * q * 0.86);
      g.fillStyle = css(lit(j % 2 ? GOLDEN : darker(col, 0.45), -0.3 * q), 0.95);
      g.beginPath();
      g.moveTo(X - W * 0.2 * s, Y - W * 0.03);
      g.lineTo(X, Y - W * 0.31);
      g.lineTo(X + W * 0.2 * s, Y - W * 0.03);
      g.lineTo(X, Y + W * 0.25);
      g.fill();
    }
  }
  g.lineCap = 'butt';
}

/** Reared cobra facing the viewer: hood, head, glowing eyes. (x, y, z) = where the neck leaves the ground or the tower. */
function cobra(k: Kit, x: number, y: number, z: number, s: number, col: RGB, o: { crown?: boolean; neck?: number } = {}): void {
  k.facing(x, y, z);
  const { g } = k;
  const h = o.neck ?? 0.5;
  // clean night picture behind it
  k.glow.globalCompositeOperation = 'destination-out';
  k.glow.fillStyle = '#000';
  k.glow.beginPath();
  k.glow.ellipse(0, s * (h + 0.42), s * 0.42, s * 0.52, 0, 0, 7);
  k.glow.fill();
  k.glow.globalCompositeOperation = 'source-over';
  const T = g.getTransform();
  g.save();
  g.setTransform(T);
  g.scale(s, s);
  const shape = (c: RGB, r: number, path: () => void): void => {
    const gr = g.createLinearGradient(-r, 0, r, 0);
    gr.addColorStop(0, css(lit(c, 0.26)));
    gr.addColorStop(0.45, css(c));
    gr.addColorStop(1, css(lit(c, -0.4)));
    g.beginPath();
    path();
    g.fillStyle = gr;
    g.fill();
    g.strokeStyle = css(darker(c, 0.65), 0.8);
    g.lineWidth = 0.02;
    g.stroke();
  };
  const hood = (d: number): void => {
    g.moveTo(-0.14, 0);
    g.bezierCurveTo(-0.14, h * 0.5, -0.46 - d, h * 0.6, -0.42 - d, h + 0.42);
    g.bezierCurveTo(-0.38 - d, h + 0.78 + d, -0.16, h + 0.9 + d, 0, h + 0.92 + d);
    g.bezierCurveTo(0.16, h + 0.9 + d, 0.38 + d, h + 0.78 + d, 0.42 + d, h + 0.42);
    g.bezierCurveTo(0.46 + d, h * 0.6, 0.14, h * 0.5, 0.14, 0);
  };
  shape(col, 0.44, () => hood(0));
  // ribs of the hood and the belly plates
  g.save();
  g.beginPath();
  hood(-0.03);
  g.clip();
  for (const q of [-1, 1]) for (let i = 0; i < 4; i++) {
    g.strokeStyle = css(i % 2 ? GOLDEN : darker(col, 0.45), 0.8);
    g.lineWidth = 0.032;
    g.beginPath();
    g.moveTo(q * 0.12, h * 0.55 + i * 0.12);
    g.quadraticCurveTo(q * 0.3, h * 0.72 + i * 0.15, q * 0.45, h + 0.12 + i * 0.2);
    g.stroke();
  }
  g.restore();
  shape([240, 214, 148], 0.14, () => {
    g.moveTo(-0.1, 0);
    g.quadraticCurveTo(-0.1, h * 0.5, -0.15, h + 0.35);
    g.lineTo(0.15, h + 0.35);
    g.quadraticCurveTo(0.1, h * 0.5, 0.1, 0);
  });
  g.strokeStyle = css([150, 112, 62], 0.7);
  g.lineWidth = 0.02;
  for (let v = 0.06; v < h + 0.34; v += 0.085) {
    const w = 0.095 + 0.05 * Math.max(0, (v - h * 0.5) / (h * 0.5 + 0.35));
    g.beginPath();
    g.moveTo(-w, v);
    g.quadraticCurveTo(0, v - 0.03, w, v);
    g.stroke();
  }
  // head
  shape(lit(col, 0.12), 0.2, () => {
    g.moveTo(0, h + 0.28);
    g.bezierCurveTo(-0.13, h + 0.28, -0.24, h + 0.46, -0.21, h + 0.62);
    g.bezierCurveTo(-0.18, h + 0.76, 0.18, h + 0.76, 0.21, h + 0.62);
    g.bezierCurveTo(0.24, h + 0.46, 0.13, h + 0.28, 0, h + 0.28);
  });
  g.strokeStyle = css([204, 52, 58]);
  g.lineWidth = 0.022;
  g.beginPath();
  g.moveTo(0, h + 0.33);
  g.lineTo(0, h + 0.2);
  g.lineTo(-0.045, h + 0.13);
  g.moveTo(0, h + 0.2);
  g.lineTo(0.045, h + 0.13);
  g.stroke();
  for (const c of [g, k.glow]) {
    if (c !== g) {
      c.save();
      c.scale(s, s);
    }
    c.fillStyle = css(EYE);
    for (const q of [-1, 1]) {
      c.beginPath();
      c.moveTo(q * 0.05, h + 0.52);
      c.quadraticCurveTo(q * 0.12, h + 0.62, q * 0.17, h + 0.59);
      c.quadraticCurveTo(q * 0.14, h + 0.49, q * 0.05, h + 0.52);
      c.fill();
    }
    if (c !== g) c.restore();
  }
  k.hasGlow = true;
  if (o.crown) {
    shape(GOLDEN, 0.2, () => {
      g.moveTo(-0.19, h + 0.68);
      for (const [u, v] of [[-0.24, 0.92], [-0.12, 0.8], [0, 1.02], [0.12, 0.8], [0.24, 0.92], [0.19, 0.68]]) g.lineTo(u, h + v);
      g.quadraticCurveTo(0, h + 0.74, -0.19, h + 0.68);
    });
    g.fillStyle = css([214, 60, 66]);
    g.beginPath();
    g.arc(0, h + 0.79, 0.045, 0, 7);
    g.fill();
  }
  g.restore();
  const e = 0.3 * s;
  k.record([[x - e, y + e, z + s * (h + 0.5)], [x, y, z + s * (h + 0.95)], [x + e, y - e, z + s * (h + 0.5)]]);
}

/** Post of a gate with a small snake climbing it. */
function snakePost(k: Kit, x: number, y: number, r: number, z1: number, col: RGB): void {
  coil(k, x, y, r * 1.25, 0.12, z1 - 0.12, 2.5, r * 1.1, col, false);
  lathe(k, x, y, [[r * 1.7, 0], [r * 1.7, 0.1], [r, 0.16], [r * 0.95, z1 - 0.16], [r * 1.6, z1 - 0.05], [r * 1.6, z1 + 0.04]], SAND[2]);
  coil(k, x, y, r * 1.25, 0.12, z1 - 0.12, 2.5, r * 1.1, col, true);
}

// ---------------------------------------------------------------- walls and roofs

function zigzag(k: Kit, w: number, v: number, h: number, a: RGB, b: RGB): void {
  const { g } = k;
  g.fillStyle = css(b);
  g.fillRect(0, v, w, h);
  const n = Math.max(2, Math.round(w / (h * 1.3)));
  g.fillStyle = css(a);
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo((w * i) / n, v);
    g.lineTo((w * (i + 0.5)) / n, v + h);
    g.lineTo((w * (i + 1)) / n, v);
    g.fill();
  }
  g.fillStyle = css(GOLDEN);
  g.fillRect(0, v - 0.035, w, 0.035);
  g.fillRect(0, v + h, w, 0.035);
}
function sandWall(k: Kit, w: number, h: number, col: RGB, o: { zig?: boolean; tiles?: RGB } = {}): void {
  ashlar(k, w, h, col, 0.5, 0.26, 0.07, 0.3);
  const { g } = k;
  // glazed foot
  g.fillStyle = css(darker(o.tiles ?? GREEN, 0.2));
  g.fillRect(0, 0, w, 0.24);
  for (let i = 0, u = 0; u < w; u += 0.16, i++) {
    g.fillStyle = css(vary(k, i % 2 ? (o.tiles ?? GREEN) : lit(o.tiles ?? GREEN, 0.2), 0.08));
    g.fillRect(u + 0.008, 0.02, 0.144, 0.19);
  }
  g.fillStyle = css(GOLDEN);
  g.fillRect(0, 0.23, w, 0.028);
  if (o.zig !== false && h > 1) zigzag(k, w, h - 0.36, 0.2, GOLDEN, darker(o.tiles ?? GREEN, 0.1));
}
/** Flat roof stepping back in tiers with a glazed lip; returns the top. */
function tiers(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, n: number, col: RGB, glaze: RGB, h = 0.26): number {
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  const q = (w * 0.62) / 2 / Math.max(1, n);
  let zz = z;
  for (let i = 0; i < n; i++) {
    const o = -0.1 + i * q;
    k.box(v.x0 + o - 0.03, v.y0 + o - 0.03, v.x1 - o + 0.03, v.y1 - o + 0.03, zz, zz + 0.09, lit(glaze, 0.04), (ww, hh) => {
      for (let u = 0; u < ww; u += 0.14) {
        k.g.fillStyle = css(vary(k, glaze, 0.16));
        k.g.fillRect(u, 0, 0.125, hh);
      }
    });
    if (i < n - 1 || n === 1) {
      const p = o + 0.12;
      k.box(v.x0 + p, v.y0 + p, v.x1 - p, v.y1 - p, zz + 0.09, zz + h, lit(col, 0.04), (ww, hh) => ashlar(k, ww, hh, col, 0.4, 0.2, 0.07, 0.3));
    }
    zz += i < n - 1 || n === 1 ? h : 0.09;
  }
  return zz;
}
/** Egg-shaped dome covered in snake scales. */
function egg(k: Kit, x: number, y: number, r: number, z: number, h: number, col: RGB): void {
  lathe(k, x, y, [[r * 1.12, z], [r * 1.12, z + 0.1], [r, z + 0.13]], lit(GOLDEN, 0.05));
  const prof = domeProfile(r, z + 0.12, h, 0.16, 0.05, 18);
  lathe(k, x, y, prof, col, { shine: 0.28 });
  scales(k, x, y, prof, col);
  finial(k, x, y, z + h + 0.08, GOLDEN, 0.95);
}
function scales(k: Kit, x: number, y: number, prof: readonly (readonly [number, number])[], col: RGB): void {
  k.screen();
  const { g } = k;
  const z0 = prof[0][1];
  const z1 = prof[prof.length - 1][1];
  const rows = Math.max(5, Math.round((z1 - z0) / 0.13));
  for (let j = rows - 1; j >= 0; j--) {
    const z = z0 + ((z1 - z0) * (j + 0.4)) / rows;
    let i = 1;
    while (i < prof.length - 1 && prof[i][1] < z) i++;
    const t = (z - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1] || 1);
    const r = prof[i - 1][0] + (prof[i][0] - prof[i - 1][0]) * t;
    if (r < 0.05) continue;
    const n = Math.max(5, Math.round(r * 15));
    for (let q = 0; q < n; q++) {
      const a = (-0.5 + (q + (j % 2) * 0.5) / n) * Math.PI;
      if (Math.abs(a) > 1.45) continue;
      const X = k.px(x, y) + Math.sin(a) * r * 67.9;
      const Y = k.py(x, y, z) + Math.cos(a) * r * 34;
      const w = ((r * Math.PI * 67.9) / n) * 0.52 * (0.35 + 0.65 * Math.cos(a));
      const c = lit(vary(k, col, 0.1), -0.34 * Math.sin(a) + 0.16 * Math.cos(a) - 0.12 + (0.28 * j) / rows);
      g.fillStyle = css(darker(c, 0.5), 0.75);
      g.beginPath();
      g.ellipse(X + 0.4, Y + 1.6, w, 6.6, 0, 0, Math.PI);
      g.fill();
      g.fillStyle = css(c);
      g.beginPath();
      g.moveTo(X - w, Y - 3);
      g.quadraticCurveTo(X - w, Y + 4.6, X, Y + 5.6);
      g.quadraticCurveTo(X + w, Y + 4.6, X + w, Y - 3);
      g.fill();
    }
  }
}
function awning(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number, col: RGB): void {
  for (const [a, b] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const) k.line([a, b, z - 0.02], [a, b, z + 0.72], css(TONE.wood), 0.05);
  const P = (u: number, v: number): V3 => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + 0.72 - 0.16 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)];
  const n = 7;
  for (let i = 0; i < n; i++) k.poly([P(i / n, 0), P((i + 1) / n, 0), P((i + 1) / n, 0.5), P((i + 1) / n, 1), P(i / n, 1), P(i / n, 0.5)], css(lit(i % 2 ? col : lit(GOLDEN, 0.35), 0.05 - (i / n) * 0.16)));
}

function windows(c: Ctx, v: Vol, z: number, h: number, step: number): void {
  bays(c, v, step, (u, dim) => pane(c.k, u, z, 0.36, h, { shape: 'onion', frame: GOLDEN, bars: 'lead', dim, t: 0.05 }), { d: -0.02 });
}

function volume(c: Ctx, v: Vol, home: boolean): void {
  const { k } = c;
  const col = SAND[(c.v + (v.kind === 'tower' ? 2 : v.kind === 'wing' ? 1 : 0)) % 4];
  const gl = JADE[c.v];
  const [x, y] = mid(v);
  const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) / 2;
  if (v.kind === 'yard') return pool(c, v);
  if (v.kind === 'tower') return tower(c, x, y, r * 0.92, v.h, gl, c.b.purpose === 'barracks' ? 2 : 3);
  block(k, v, 0.12, (w, h) => sandWall(k, w, h, col, { tiles: gl, zig: v.kind !== 'wing' }), lit(col, 0.08));
  if (v.kind === 'forge') return furnace(c, v, col, gl);
  if (v.kind === 'drum') windows(c, v, v.h * 0.4, 0.95, 1.2);
  else windows(c, v, 0.52, Math.min(0.62, v.h * 0.45), 1.25);
  if (v.under) return;
  const p = c.b.purpose;
  if (home && v.kind === 'main') {
    if (c.v % 2 === 0 || r > 1.9) {
      const z = tiers(k, v, top(v), 2, col, gl);
      egg(k, x, y, r * 0.56, z, r * 0.72, gl);
    } else {
      tiers(k, v, top(v), 1, col, gl, 0.2);
      awning(k, x - r * 0.62, y - r * 0.55, x + r * 0.62, y + r * 0.45, top(v) + 0.2, c.v === 1 ? RED : GREEN);
      for (const q of [-1, 1]) lathe(k, x + q * r * 0.78, y + r * 0.72, [[0.1, top(v) + 0.18], [0.16, top(v) + 0.32], [0.1, top(v) + 0.46], [0.12, top(v) + 0.5]], RED, { top: [90, 130, 60] });
    }
    return;
  }
  if (v.kind === 'wing') {
    const z = tiers(k, v, top(v), 1, col, gl, 0.18);
    if (r > 0.6) egg(k, x, y, r * 0.55, z, r * 0.7, JADE[(c.v + 1) % 4]);
    return;
  }
  const z = tiers(k, v, top(v), p === 'storage' ? 2 : 3, col, gl);
  if (p === 'storage') {
    for (const [a, b] of [[-0.5, -0.2], [0.4, -0.2], [-0.1, 0.35]]) lathe(k, x + a, y + b, [[0.14, z], [0.25, z + 0.24], [0.2, z + 0.42], [0.11, z + 0.5], [0.14, z + 0.56]], [186, 104, 62], { top: [70, 40, 30] });
  } else egg(k, x, y, r * 0.42, z - 0.02, r * 0.66, gl);
}

/** Round tower with a great snake wound around it and its hood over the top. */
function tower(c: Ctx, x: number, y: number, r: number, h: number, col: RGB, turns: number, crown = false): void {
  const { k } = c;
  const w = Math.min(0.42, r * 0.5);
  const R = r * 0.78;
  coil(k, x, y, R + w * 0.42, w * 0.6, h * 0.94, turns, w, col, false);
  lathe(k, x, y, [[R * 1.08, 0], [R * 1.02, 0.24], [R, 0.28], [R * 0.86, h], [R * 1.05, h + 0.1], [R * 1.05, h + 0.24]], SAND[2], { top: darker(SAND[2], 0.2) });
  for (let i = 1; i < h / 0.26; i++) ring(k, x, y, R * (1.0 - (0.14 * i * 0.26) / h), i * 0.26 + 0.1, css(darker(SAND[2], 0.45), 0.45), 0.014);
  ring(k, x, y, R * 1.05, h + 0.17, css(GREEN), 0.09);
  ring(k, x, y, R * 1.055, h + 0.24, css(GOLDEN), 0.03);
  coil(k, x, y, R + w * 0.42, w * 0.6, h * 0.94, turns, w, col, true);
  cobra(k, x + 0.02, y + 0.02, h + 0.1, Math.max(0.85, r * 1.45), col, { crown, neck: 0.35 });
}

/** Court with a still pool and palms. */
function pool(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.1, SAND[2], 0.4);
  const [x, y] = mid(v);
  const e = 0.34;
  const p: V3[] = [[v.x0 + e, v.y0 + e, 0.11], [v.x1 - e, v.y0 + e, 0.11], [v.x1 - e, v.y1 - e, 0.11], [v.x0 + e, v.y1 - e, 0.11]];
  k.poly(p, css(GREEN));
  water(k, v.x0 + e + 0.07, v.y0 + e + 0.07, v.x1 - e - 0.07, v.y1 - e - 0.07, 0.115);
  palm(k, v.x0 + 0.2, v.y0 + 0.25, 1.7);
  palm(k, v.x1 - 0.2, v.y1 - 0.3, 1.35);
  void [x, y];
}
function water(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number): void {
  k.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], css([44, 146, 150]));
  k.flat(z);
  const { g } = k;
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = css(lit([96, 206, 200], 0.2), 0.3 + k.r() * 0.35);
    g.lineWidth = 0.022;
    const [u, v] = [x0 + k.r() * (x1 - x0) * 0.75, y0 + (0.08 + k.r() * 0.84) * (y1 - y0)];
    g.beginPath();
    g.moveTo(u, v);
    g.lineTo(u + 0.14 + k.r() * 0.2, v);
    g.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const [u, v] = [x0 + (0.15 + k.r() * 0.7) * (x1 - x0), y0 + (0.15 + k.r() * 0.7) * (y1 - y0)];
    g.fillStyle = css([78, 142, 74]);
    g.beginPath();
    g.ellipse(u, v, 0.11, 0.11, 0, 0.4, 6);
    g.lineTo(u, v);
    g.fill();
    if (i === 0) {
      g.fillStyle = css([244, 176, 200]);
      g.beginPath();
      g.arc(u, v, 0.05, 0, 7);
      g.fill();
    }
  }
}
function palm(k: Kit, x: number, y: number, h: number): void {
  shade(k, x, y, 0.12, 0.45, 0.3);
  limb(k, [[x, y, 0], [x + 0.05, y - 0.05, h * 0.5], [x + 0.12, y - 0.12, h]], 0.15, 0.09, [146, 108, 70]);
  const [cx, cy] = [x + 0.12, y - 0.12];
  k.screen();
  const { g } = k;
  const [X, Y] = [k.px(cx, cy), k.py(cx, cy, h)];
  const as = [-2.75, -2.1, -1.5, -0.95, -0.35, 0.25, 0.9, 1.7, 2.35, 2.9];
  as.forEach((a, i) => {
    const l = h * 24 + (i % 3) * 5;
    const [ex, ey] = [X + Math.cos(a) * l, Y + Math.sin(a) * l * 0.5 + 9];
    const [mx, my] = [X + Math.cos(a) * l * 0.55, Y + Math.sin(a) * l * 0.42 - 11];
    for (const [w, c] of [[7, darker([78, 134, 66], 0.35)], [5, vary(k, [92, 152, 72], 0.14)]] as const) {
      g.fillStyle = css(lit(c, -0.16 * Math.cos(a)));
      g.beginPath();
      g.moveTo(X, Y);
      g.quadraticCurveTo(mx, my - w, ex, ey);
      g.quadraticCurveTo(mx, my + w, X, Y);
      g.fill();
    }
  });
}

function furnace(c: Ctx, v: Vol, col: RGB, gl: RGB): void {
  const { k, f } = c;
  const [x, y] = mid(v);
  const w = f.side === 'S' ? v.x1 - v.x0 : v.y1 - v.y0;
  if (f.side === 'S') k.south(x, v.y1 - 0.03, 0);
  else k.east(v.x1 - 0.03, y, 0);
  gateway(k, 0, 0.1, Math.min(1.05, w * 0.6), 0.86, { shape: 'onion', col: [40, 30, 30], frame: GOLDEN, kind: 'veil', rgb: [255, 140, 52], t: 0.1, dim: c.dim * 0.4 });
  const [lx, ly] = f.side === 'S' ? [x, v.y1 + 0.5] : [v.x1 + 0.5, y];
  k.lamps.push({ x: lx, y: ly, r: 3.4, rgb: [255, 150, 66] });
  const z = tiers(k, v, top(v), 2, col, gl);
  lathe(k, x, y, [[0.5, z], [0.42, z + 0.4], [0.24, z + 0.8], [0.2, z + 1.5], [0.26, z + 1.6]], [186, 104, 66], { top: [50, 24, 20] });
  ring(k, x, y, 0.33, z + 0.6, css(GOLDEN), 0.04);
  flame(k, x, y, z + 1.55, 0.4, [255, 150, 60], 1.4);
  k.smoke.push([x, y, z + 1.9]);
}

/** Onion gate with silk, snake posts and a cobra hood above. */
function portal(c: Ctx, w = 0.82, h = 1.3, o: { d?: number; posts?: boolean; hood?: number; kind?: 'curtain' | 'double' } = {}): void {
  const { k, f } = c;
  const d = o.d ?? 0.02;
  onFront(k, f, d);
  gateway(k, 0, 0.05, w, h, { shape: 'onion', col: c.v % 2 ? RED : [40, 128, 100], frame: GOLDEN, kind: o.kind ?? 'curtain', dim: c.dim, t: 0.13 });
  if (o.posts !== false) for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = fp(f, q * (w / 2 + 0.3), d + 0.18);
    snakePost(k, x, y, 0.1, h + 0.1, JADE[c.v]);
    halo(k, x, y, h + 0.25, 0.3, LIGHT, 0.9);
    lathe(k, x, y, [[0.05, h + 0.12], [0.12, h + 0.22], [0.12, h + 0.3], [0, h + 0.44]], lit(LIGHT, 0.3), { shine: 0.5 });
    k.lamps.push({ x, y, r: 2, rgb: LIGHT });
  }
  if (o.hood) cobra(k, ...fp(f, 0, d + 0.12), h + 0.12, o.hood, JADE[c.v], { neck: 0.12 });
}

function common(c: Ctx): void {
  const { k, f } = c;
  const home = HOMES.includes(c.b.purpose);
  yard(k, [214, 184, 128], 0.5, 0.15);
  for (const v of plan(c, home ? 1.45 : 1.65)) volume(c, v, home);
  if (home) {
    portal(c, 0.78, 1.12, { posts: false });
    hang(k, ...fp(f, 0.68, 0.18), 1.4, 0.12, LIGHT, GOLDEN, 1.1, 2.2);
    sign(c, -0.8, 1.2, 0.22, 0.16);
    const q = reach(c);
    const u = q.r > 1.9 ? 1.45 : -1.45;
    if (c.v === 0) palm(k, ...fp(f, u, 0.12), 1.35);
  } else {
    portal(c, 1, 1.38);
    sign(c, 0, 1.84, 0.26, 0.2);
  }
  dress(c, { gap: home ? 0.9 : 1.1, d: 0.26 });
}

function market(c: Ctx): void {
  const { k, W, D, f, v } = c;
  slab(k, 0.1, 0.1, W - 0.1, D - 0.1, 0, 0.06, SAND[2], 0.4);
  fair(c, (x, y, w, d, i) => {
    // tent of silk drawn up to a gold ring
    const [x0, x1, y0, y1] = [x - w / 2 - 0.1, x + w / 2 + 0.1, y - d / 2 - 0.08, y + d / 2 + 0.16];
    k.box(x1 - 0.13, y1 - 0.13, x1 - 0.07, y1 - 0.07, 0, 1.4, TONE.wood);
    k.box(x0 + 0.07, y1 - 0.13, x0 + 0.13, y1 - 0.07, 0, 1.4, TONE.wood);
    const col = [RED, GREEN, [226, 160, 62], [96, 84, 150]][(i + v) % 4] as RGB;
    const tip: V3 = [x, y, 2.05];
    const n = 5;
    const strip = (a: V3, b: V3, l: number): void => {
      for (let j = 0; j < n; j++) {
        const m = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.4];
        const cc = lit(j % 2 ? col : lit(GOLDEN, 0.4), l);
        k.poly([m(j / n), m((j + 1) / n), tip], css(cc));
        k.poly([m(j / n), m((j + 1) / n), [m((j + 1) / n)[0], m((j + 1) / n)[1], 1.28], [m((j + 0.5) / n)[0], m((j + 0.5) / n)[1], 1.18], [m(j / n)[0], m(j / n)[1], 1.28]], css(darker(cc, 0.12)));
      }
    };
    strip([x0, y0, 0], [x1, y0, 0], -0.3);
    strip([x0, y1, 0], [x0, y0, 0], -0.2);
    strip([x1, y1, 0], [x1, y0, 0], -0.24);
    strip([x0, y1, 0], [x1, y1, 0], 0.06);
    finial(k, x, y, 2, GOLDEN, 0.7);
  }, (x, y) => {
    basin(k, x, y, 0.6, 0.06, 0.34, SAND[1], [46, 150, 154], null);
    plinth(k, x, y, 0.16, 0.3, 0.22, GREEN);
    cobra(k, x, y, 0.52, 1.05, JADE[1], { crown: true, neck: 0.4 });
  });
  for (const u of f.side === 'S' ? [-0.98, 0.98] : [0.98, -0.98]) {
    const [x, y] = fp(f, u, -0.08);
    snakePost(k, x, y, 0.13, 1.85, JADE[v]);
  }
  fbox(k, f, -1.22, 1.22, -0.2, 0.04, 1.9, 2.12, SAND[0], (w, h) => {
    k.g.fillStyle = css(darker(GREEN, 0.1));
    k.g.fillRect(0, 0, w, h);
    if (w > 0.6) glyphs(k, 0.1, w - 0.1, h / 2, 0.07, GOLDEN, GOLDEN, 'snake');
  });
  sign(c, 0, 1.62, 0.26, 0.1);
  dress(c, { gap: 1.3 });
}

/** Stepped temple: four terraces, a long stair, a cobra over the shrine. */
function temple(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.2);
  yard(k, [214, 184, 128], 0.5, 0.05);
  const B = -q.back;
  const n = 4;
  let z = 0;
  const run = Math.min(q.back / 2, (q.l + q.r) / 2) / (n + 1.1);
  const mU = (q.r - q.l) / 2;
  const last: Vol[] = [];
  for (let i = 0; i < n; i++) {
    const h = [0.95, 0.8, 0.7, 0.62][i];
    const v = vol(f, -q.l + run * i, q.r - run * i, B + run * i, -0.55 - run * i * 0.85, z, h);
    last[0] = v;
    block(k, v, 0.07, (w, hh) => {
      ashlar(k, w, hh, SAND[i % 2 ? 0 : 2], 0.5, 0.24, 0.07, 0.3);
      zigzag(k, w, hh - 0.3, 0.16, GOLDEN, JADE[i % 2]);
      if (i === 0) for (let u = 0.35; u < w - 0.2; u += 0.62) glyphs(k, u - 0.12, u + 0.12, 0.32, 0.13, GREEN, null, 'snake', 1.6);
    }, lit(SAND[2], 0.12));
    z += h;
    k.box(v.x0 - 0.05, v.y0 - 0.05, v.x1 + 0.05, v.y1 + 0.05, z, z + 0.08, JADE[(i + 1) % 2]);
    z += 0.08;
    // fire bowls on the corners
    if (i < 3) for (const [a, b] of [[v.x0 + 0.22, v.y1 - 0.24], [v.x1 - 0.24, v.y0 + 0.22], [v.x1 - 0.24, v.y1 - 0.24]]) if (i % 2 === 0) brazier(k, a, b, z, GOLDEN, TONE.fire, 0.75, i ? 0 : 2);
  }
  // shrine
  const s = last[0];
  const [x, y] = mid(s);
  void mU;
  const r = Math.min(s.x1 - s.x0, s.y1 - s.y0) * 0.33;
  k.box(x - r, y - r, x + r, y + r, z, z + 0.85, SAND[2], (w, h) => sandWall(k, w, h, SAND[2], { zig: false }));
  if (f.side === 'S') k.south(x, y + r + 0.01, z);
  else k.east(x + r + 0.01, y, z);
  pane(k, 0, 0.12, 0.36, 0.58, { shape: 'onion', frame: GOLDEN, bars: 'none', rgb: EYE, lit: true, dim: c.dim });
  k.box(x - r - 0.08, y - r - 0.08, x + r + 0.08, y + r + 0.08, z + 0.85, z + 0.95, GREEN);
  cobra(k, x, y, z + 0.9, 1.7, JADE[0], { crown: true, neck: 0.3 });
  halo(k, x, y, z + 1.9, 1.1, EYE, 0.35);
  k.lamps.push({ x, y, r: 4, rgb: EYE });
  // the way in: a gate house at the foot, a stair above it
  const P = (u: number, d: number, zz: number): V3 => [...fp(f, u, d), zz];
  const zt = z - 0.62 - 0.08;
  const d0 = -0.5;
  const d1 = -0.55 - run * 3 * 0.85;
  const m = 12;
  for (let i = 0; i < m; i++) {
    const t0 = i / m;
    const [da, za, zb] = [d0 + (d1 - d0) * t0, 0.95 + (zt - 0.95) * t0, 0.95 + (zt - 0.95) * ((i + 1) / m)];
    const db = d0 + (d1 - d0) * ((i + 1) / m);
    k.poly([P(-0.42, da, za), P(0.42, da, za), P(0.42, da, zb), P(-0.42, da, zb)], css(lit(SAND[1], c.f.side === 'S' ? -0.06 : -0.26)));
    k.poly([P(-0.42, da, zb), P(0.42, da, zb), P(0.42, db, zb), P(-0.42, db, zb)], css(lit(SAND[2], 0.2)));
  }
  for (const u of f.side === 'S' ? [-0.5, 0.5] : [0.5, -0.5]) body(k, [P(u, d1, zt + 0.14), P(u, (d0 + d1) / 2, (0.95 + zt) / 2 + 0.14), P(u, d0, 1.08)], 0.13, 0.2, JADE[1]);
  const g0 = vol(f, -0.98, 0.98, -0.75, -0.02, 0, 1.75);
  block(k, g0, 0.06, (w, h) => sandWall(k, w, h, SAND[0]), SAND[2]);
  tiers(k, g0, 1.75, 1, SAND[0], GREEN, 0.14);
  portal(c, 0.96, 1.32, { d: 0.0, kind: 'double' });
  for (const u of f.side === 'S' ? [-1.55, 1.55] : [1.55, -1.55]) if (u > -q.l && u < q.r) {
    const [a, b] = fp(f, u, -0.1);
    plinth(k, a, b, 0.24, 0, 0.36, SAND[1]);
    cobra(k, a, b, 0.4, 1.05, JADE[1], { neck: 0.45 });
  }
}

/** Palace: a wide stepped base, colonnades and pools, the World Snake wound around the middle tower. */
function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.2);
  yard(k, [214, 184, 128], 0.5, 0.05);
  const B = -q.back;
  const list: Vol[] = [
    vol(f, -q.l, q.r, B, -1.7, 0, 1.75, 'main'),
    vol(f, -q.l + 0.75, q.r - 0.75, B + 0.45, -2.35, 1.75, 1.3, 'upper'),
    vol(f, -1.55, 1.55, B + 0.7, -2.9, 3.05, 0.6, 'drum'),
    vol(f, -1.4, 1.4, -1.7, -0.05, 0, 2.05, 'main', true),
    vol(f, -q.l, -2.0, -1.7, -0.1, 0, 0.2, 'yard'),
    vol(f, 2.0, q.r, -1.7, -0.1, 0, 0.2, 'yard'),
  ];
  for (const v of order(list)) {
    const [x, y] = mid(v);
    if (v.kind === 'yard') {
      if (Math.min(v.x1 - v.x0, v.y1 - v.y0) > 0.9) pool(c, v);
      continue;
    }
    const col = v.kind === 'upper' ? SAND[2] : SAND[0];
    block(k, v, 0.08, (w, h) => sandWall(k, w, h, col, { tiles: v.kind === 'upper' ? JADE[1] : GREEN }), lit(SAND[2], 0.12));
    if (!v.door && v.kind !== 'drum') bays(c, v, 1.05, (u, dim) => pane(k, u, 0.42, 0.42, v.h * 0.45, { shape: 'onion', frame: GOLDEN, bars: 'lead', dim, lit: true }), { d: -0.02 });
    tiers(k, v, top(v), 1, col, v.kind === 'upper' ? JADE[1] : GREEN, 0.16);
    if (v.kind === 'main' && !v.door) {
      // scaled domes on the shoulders
      const e = 0.38;
      const at: [number, number][] = f.side === 'S' ? [[v.x0 + e, v.y1 - e], [v.x1 - e, v.y0 + e], [v.x1 - e, v.y1 - e]] : [[v.x1 - e, v.y0 + e], [v.x0 + e, v.y1 - e], [v.x1 - e, v.y1 - e]];
      for (const [a, b] of at) egg(k, a, b, 0.33, top(v) + 0.14, 0.62, GOLDEN);
    }
    if (v.kind === 'upper') {
      const e = 0.62;
      for (const [a, b] of [[v.x0 + e, v.y0 + e], [v.x1 - e, v.y0 + e], [v.x0 + e, v.y1 - e], [v.x1 - e, v.y1 - e]]) egg(k, a, b, 0.5, top(v) + 0.14, 0.92, JADE[1]);
    }
    if (v.kind === 'drum') {
      const w = 0.46;
      const [z0, h] = [top(v) + 0.1, 3];
      const R = 0.86;
      const col2 = JADE[0];
      coil(k, x, y, R + 0.2, z0 + 0.25, z0 + h, 3.5, w, col2, false);
      lathe(k, x, y, [[R * 1.05, z0], [R, z0 + 0.2], [R * 0.84, z0 + h], [R * 1.05, z0 + h + 0.1], [R * 1.05, z0 + h + 0.24]], SAND[2], { top: SAND[1] });
      ring(k, x, y, R * 1.05, z0 + h + 0.17, css(GREEN), 0.1);
      coil(k, x, y, R + 0.2, z0 + 0.25, z0 + h, 3.5, w, col2, true);
      cobra(k, x, y, z0 + h + 0.1, 2.1, col2, { crown: true, neck: 0.4 });
      halo(k, x, y, z0 + h + 1.4, 1.2, EYE, 0.3);
      k.lamps.push({ x, y, r: 5, rgb: EYE });
    }
    if (v.door) {
      onFront(k, f, -0.02);
      cloth(k, -1.12, 1.72, 0.4, 1.15, TONE.cloth2, GOLDEN, null, 'point', c.dim);
      cloth(k, 1.12, 1.72, 0.4, 1.15, TONE.cloth2, GOLDEN, null, 'point', c.dim);
    }
  }
  portal(c, 1.15, 1.55, { d: 0, posts: true, kind: 'double' });
  onFront(k, f, 0.06);
  plaque(k, 0, 2.02, 0.3, 'crown', 'diamond', darker(GREEN, 0.3), GOLDEN, c.dim * 0.5);
  steps(k, f, 1.6, 2, 0.12, SAND[2], 0.02);
  for (const u of f.side === 'S' ? [-1.72, 1.72] : [1.72, -1.72]) {
    const [x, y] = fp(f, u, 0.05);
    plinth(k, x, y, 0.27, 0, 0.42, SAND[1]);
    cobra(k, x, y, 0.46, 1.3, JADE[1], { crown: false, neck: 0.45 });
  }
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.6, sand: [226, 188, 122],
    wallPaint: (w, h) => {
      sandWall(k, w, h, SAND[0], { zig: true });
      glyphs(k, w / 2 - 0.2, w / 2 + 0.2, h * 0.46, 0.2, GREEN, null, 'snake', 1.8);
    },
    post: (x, y, z, i) => {
      k.box(x - 0.13, y - 0.13, x + 0.13, y + 0.13, z - 0.1, z + 0.3, SAND[2]);
      if (i % 8) brazier(k, x, y, z + 0.3, GOLDEN, TONE.fire, 0.95, 2);
      else cobra(k, x, y, z + 0.28, 0.85, JADE[(i / 8) % 2], { neck: 0.35 });
    },
    gate: () => {
      portal(c, 1.1, 1.45, { kind: 'double' });
      onFront(k, f, 0.12);
      plaque(k, 0, 1.92, 0.26, 'swords', 'diamond', darker(GREEN, 0.3), GOLDEN, c.dim);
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
export const HEIGHT = { palace: 9.8, temple: 7.2, arena: 4, hall: 6.6, home: 4.4 };
void [leaves, mixRgb, spark];
