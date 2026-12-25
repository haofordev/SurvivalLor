/** Dragonkin: leaning walls of basalt columns, vaulted roofs of scales with a spine of plates and a dragon's head at the end, terraces with beacon fires, long banners. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { bays, block, fair, mid, order, plan, plinth, reach, statue, top, vol, type Vol } from './mass';
import {
  basin, brazier, cloth, css, darker, flame, fp, gateway, halo, hang, lathe, limb, lit, onFront, pane, plaque, ring, shade, slab, steps, vary, yard,
  type G, type Kit, type RGB, type V3,
} from './parts';

const BASALT: RGB[] = [[182, 128, 98], [166, 124, 106], [196, 142, 102], [160, 108, 86]];
const SAND: RGB = [212, 156, 108];
const SCALE: RGB[] = [[190, 66, 44], [196, 122, 48], [72, 118, 104], [146, 48, 66]];
const BRONZE: RGB = [206, 142, 66];
const BONE: RGB = [228, 208, 172];
const EMBER: RGB = [255, 162, 72];

export const TONE: Tone = {
  wall: BASALT[0], trim: BRONZE, wood: [122, 78, 52], metal: [128, 92, 66], cloth: [176, 46, 38], cloth2: [206, 138, 52], roof: SCALE[0], light: [255, 186, 104], fire: [255, 142, 52], sign: 'shield',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- pieces

/** Basalt: six-sided columns side by side, broken at different heights; sandstone band above. */
function basalt(k: Kit, w: number, h: number, col: RGB, band = true): void {
  const { g } = k;
  g.fillStyle = css(darker(col, 0.62));
  g.fillRect(-0.05, -0.05, w + 0.1, h + 0.1);
  const n = Math.max(1, Math.round(w / 0.24));
  const s = w / n;
  for (let i = 0; i < n; i++) {
    let y = -0.1 - k.r() * 0.3;
    while (y < h) {
      const l = 0.35 + k.r() * 0.6;
      const c = vary(k, col, 0.1);
      const x = i * s;
      const [a, b] = [x + 0.008, x + s - 0.008];
      const p = [x + s * 0.3, x + s * 0.72];
      for (const [u0, u1, t] of [[a, p[0], 0.14], [p[0], p[1], 0.02], [p[1], b, -0.22]] as const) {
        g.fillStyle = css(lit(c, t));
        g.fillRect(u0, y, u1 - u0 + 0.004, l - 0.02);
      }
      g.fillStyle = css(lit(c, 0.34), 0.85);
      g.beginPath();
      g.moveTo(a, y + l - 0.045);
      g.lineTo(p[0], y + l - 0.075);
      g.lineTo(p[1], y + l - 0.075);
      g.lineTo(b, y + l - 0.045);
      g.lineTo(b, y + l - 0.02);
      g.lineTo(a, y + l - 0.02);
      g.fill();
      y += l;
    }
  }
  if (!band) return;
  const b = 0.2;
  g.fillStyle = css(darker(SAND, 0.5));
  g.fillRect(0, h - b - 0.03, w, b + 0.03);
  g.fillStyle = css(SAND);
  g.fillRect(0, h - b, w, b - 0.02);
  // teeth pattern
  const m = Math.max(1, Math.round(w / 0.2));
  for (let i = 0; i < m; i++) {
    const u = (w * i) / m;
    g.fillStyle = css(i % 2 ? SCALE[0] : darker(SAND, 0.4));
    g.beginPath();
    g.moveTo(u + 0.01, h - 0.035);
    g.lineTo(u + w / m - 0.01, h - 0.035);
    g.lineTo(u + w / m / 2, h - b + 0.02);
    g.fill();
  }
}

/** Head and neck of a dragon in the screen plane, looking left (q = −1) or right (q = 1). */
function head(k: Kit, x: number, y: number, z: number, s: number, q: number, col: RGB, o: { fire?: boolean; neck?: number } = {}): void {
  k.facing(x, y, z);
  const { g } = k;
  const at = g.getTransform();
  for (const c of [g, k.glow]) {
    c.save();
    c.setTransform(at);
    c.scale(q * s, s);
  }
  const nk = o.neck ?? 0;
  const body = (c: G): void => {
    c.beginPath();
    c.moveTo(-0.8, -0.35 - nk);
    c.bezierCurveTo(-0.86, 0.2, -0.62, 0.62, -0.2, 0.72);
    c.quadraticCurveTo(0.02, 0.8, 0.2, 0.72);
    c.quadraticCurveTo(0.34, 0.6, 0.56, 0.56);
    c.quadraticCurveTo(0.66, 0.64, 0.8, 0.54);
    c.quadraticCurveTo(0.92, 0.42, 0.86, 0.26);
    c.quadraticCurveTo(0.8, 0.3, 0.72, 0.34);
    c.quadraticCurveTo(0.44, 0.36, 0.2, 0.26);
    c.quadraticCurveTo(0.42, 0.18, 0.68, 0.13);
    c.quadraticCurveTo(0.74, 0.04, 0.6, 0.0);
    c.quadraticCurveTo(0.24, -0.04, 0.02, 0.06);
    c.bezierCurveTo(-0.16, 0.06, -0.24, -0.1, -0.2, -0.35 - nk);
    c.closePath();
  };
  // far horn and frill
  const horn = (dx: number, dy: number, l: number): void => {
    g.fillStyle = css(lit(BONE, l));
    g.strokeStyle = css(darker(BONE, 0.6));
    g.lineWidth = 0.022;
    g.beginPath();
    g.moveTo(0.1 + dx, 0.7 + dy);
    g.quadraticCurveTo(-0.3 + dx, 0.92 + dy, -0.78 + dx, 1.12 + dy);
    g.quadraticCurveTo(-0.42 + dx, 0.78 + dy, -0.1 + dx, 0.62 + dy);
    g.closePath();
    g.fill();
    g.stroke();
  };
  horn(0.1, 0.1, -0.16);
  // plates down the neck
  for (const [u, v, a, l] of [[-0.3, 0.68, 2.2, 0.24], [-0.52, 0.52, 2.5, 0.27], [-0.68, 0.28, 2.8, 0.27], [-0.78, 0.0, 3.0, 0.25]]) {
    g.fillStyle = css(lit(SCALE[1], -0.05));
    g.strokeStyle = css(darker(SCALE[1], 0.6));
    g.lineWidth = 0.02;
    g.beginPath();
    g.moveTo(u + 0.09 * Math.sin(a), v - 0.09 * Math.cos(a));
    g.lineTo(u + Math.cos(a) * l, v + Math.sin(a) * l);
    g.lineTo(u - 0.11 * Math.sin(a), v + 0.11 * Math.cos(a));
    g.closePath();
    g.fill();
    g.stroke();
  }
  // mouth
  g.fillStyle = css([92, 20, 22]);
  g.beginPath();
  g.moveTo(0.14, 0.24);
  g.lineTo(0.74, 0.34);
  g.lineTo(0.64, 0.1);
  g.closePath();
  g.fill();
  k.glow.globalCompositeOperation = 'destination-out';
  body(k.glow);
  k.glow.fill();
  k.glow.globalCompositeOperation = 'source-over';
  body(g);
  g.fillStyle = css(darker(col, 0.65));
  g.strokeStyle = css(darker(col, 0.65));
  g.lineWidth = 0.05;
  if (nk) {
    // the neck runs on into the body: no line under it
    g.save();
    const cut = new Path2D();
    cut.rect(-2, -0.3 - nk, 4, 4);
    g.clip(cut);
    body(g);
    g.stroke();
    g.restore();
    body(g);
  } else g.stroke();
  const gr = g.createLinearGradient(0, 0.8, 0.1, -0.3);
  gr.addColorStop(0, css(lit(col, 0.32)));
  gr.addColorStop(0.45, css(col));
  gr.addColorStop(1, css(lit(col, nk ? -0.08 : -0.42)));
  g.fillStyle = gr;
  g.fill();
  g.save();
  body(g);
  g.clip();
  // scales
  for (let i = 0; i < 46; i++) {
    const [u, v] = [-0.8 + k.r() * 0.95, -0.35 - nk + k.r() * (1.05 + nk)];
    g.strokeStyle = css(darker(col, 0.5), 0.45);
    g.lineWidth = 0.018;
    g.beginPath();
    g.arc(u, v, 0.06, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
  }
  // pale throat plates
  for (let i = 0; i < 9 + nk * 8; i++) {
    const v = 0.02 - i * 0.07;
    g.fillStyle = css(lit(SAND, 0.1 - i * 0.03));
    g.beginPath();
    g.ellipse(-0.17 - Math.min(0.03, i * 0.01), v, 0.14, 0.03, -0.25, 0, 7);
    g.fill();
  }
  // brow and cheek
  g.strokeStyle = css(lit(col, 0.45), 0.9);
  g.lineWidth = 0.035;
  g.beginPath();
  g.moveTo(0.04, 0.6);
  g.quadraticCurveTo(0.2, 0.68, 0.36, 0.54);
  g.stroke();
  g.strokeStyle = css(darker(col, 0.55), 0.8);
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(0.2, 0.26);
  g.quadraticCurveTo(0.04, 0.3, -0.04, 0.46);
  g.stroke();
  g.restore();
  // teeth
  g.fillStyle = css(BONE);
  g.strokeStyle = css(darker(BONE, 0.55), 0.8);
  g.lineWidth = 0.012;
  for (const [u, v, h] of [[0.36, 0.33, -0.08], [0.48, 0.35, -0.09], [0.6, 0.355, -0.09], [0.77, 0.32, -0.15], [0.42, 0.175, 0.07], [0.52, 0.155, 0.08], [0.63, 0.135, 0.11]]) {
    g.beginPath();
    g.moveTo(u - 0.035, v);
    g.lineTo(u + 0.035, v);
    g.lineTo(u + 0.01, v + h);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // nostril, eye
  g.fillStyle = css(darker(col, 0.75));
  g.beginPath();
  g.ellipse(0.75, 0.48, 0.035, 0.022, -0.5, 0, 7);
  g.fill();
  for (const c of [g, k.glow]) {
    c.fillStyle = css(c === g ? [255, 224, 120] : [255, 190, 90]);
    c.beginPath();
    c.moveTo(0.12, 0.52);
    c.quadraticCurveTo(0.2, 0.61, 0.32, 0.52);
    c.quadraticCurveTo(0.2, 0.47, 0.12, 0.52);
    c.fill();
  }
  g.fillStyle = '#2a120c';
  g.fillRect(0.205, 0.49, 0.022, 0.08);
  horn(0, 0, 0);
  for (const c of [g, k.glow]) c.restore();
  k.glow.fillStyle = '#000';
  k.hasGlow = true;
  k.record([[x - s * 0.7, y + s * 0.7, z + s * 1.15], [x + s * 0.7, y - s * 0.7, z + s * 1.15]]);
  if (o.fire) {
    const d = q * s * 0.55;
    flame(k, x + d, y - d, z + s * 0.16, s * 0.36, [255, 140, 50], 2);
  }
}

/** Dragon perched with open wings, body in the screen plane. */
function drake(k: Kit, x: number, y: number, z: number, s: number, col: RGB, q = -1): void {
  k.facing(x, y, z);
  const { g } = k;
  const wing = (d: number): void => {
    const P = (u: number, v: number): [number, number] => [d * u * s, v * s];
    const tips = [P(1.95, 1.55), P(1.72, 0.8), P(1.28, 0.36), P(0.78, 0.16), P(0.3, 0.3)];
    const wrist = P(1.12, 2.0);
    const skin = new Path2D();
    skin.moveTo(...P(0.12, 1.1));
    skin.quadraticCurveTo(...P(0.5, 1.75), ...wrist);
    skin.quadraticCurveTo(...P(1.6, 2.0), ...tips[0]);
    for (let i = 1; i < 5; i++) {
      const [a, b] = [tips[i - 1], tips[i]];
      const c: [number, number] = [(a[0] + b[0]) / 2 + (wrist[0] * 0.9 - (a[0] + b[0]) / 2) * 0.3, (a[1] + b[1]) / 2 + (wrist[1] - (a[1] + b[1]) / 2) * 0.22];
      skin.quadraticCurveTo(c[0], c[1], b[0], b[1]);
    }
    skin.closePath();
    k.glow.save();
    k.glow.setTransform(g.getTransform());
    k.glow.globalCompositeOperation = 'destination-out';
    k.glow.fill(skin);
    k.glow.restore();
    const gr = g.createLinearGradient(0, 2 * s, 0, 0.2 * s);
    const m = SCALE[1];
    gr.addColorStop(0, css(lit(m, d < 0 ? 0.15 : -0.08)));
    gr.addColorStop(1, css(lit(m, d < 0 ? -0.35 : -0.5)));
    g.fillStyle = gr;
    g.fill(skin);
    g.strokeStyle = css(darker(m, 0.65));
    g.lineWidth = 0.03 * s;
    g.stroke(skin);
    g.lineCap = 'round';
    for (const [w, c] of [[0.09, darker(col, 0.6)], [0.055, lit(col, 0.12)]] as const) {
      g.strokeStyle = css(c);
      for (const t of tips.slice(0, 4)) {
        g.lineWidth = w * s * 0.8;
        g.beginPath();
        g.moveTo(...wrist);
        g.quadraticCurveTo((wrist[0] + t[0]) / 2 + d * 0.06 * s, (wrist[1] + t[1]) / 2 + 0.08 * s, t[0], t[1]);
        g.stroke();
      }
      g.lineWidth = w * s * 1.6;
      g.beginPath();
      g.moveTo(...P(0.12, 1.05));
      g.quadraticCurveTo(...P(0.5, 1.72), ...wrist);
      g.stroke();
    }
    g.lineCap = 'butt';
    g.fillStyle = css(BONE);
    g.beginPath();
    g.moveTo(...P(1.06, 1.98));
    g.lineTo(...P(1.2, 2.28));
    g.lineTo(...P(1.2, 1.96));
    g.fill();
  };
  wing(1);
  wing(-1);
  k.record([[x - s * 1.3, y + s * 1.3, z + s * 2], [x + s * 1.3, y - s * 1.3, z + s * 2]]);
  // tail, haunches, chest
  const S = (u: number, v: number, n = 0): V3 => [x + u * s * 0.71 + n, y - u * s * 0.71 + n, z + v * s];
  limb(k, [S(-q * 0.2, 0.2), S(-q * 0.7, 0.05, 0.1), S(-q * 1.0, -0.35, 0.2), S(-q * 0.75, -0.75, 0.25)], 0.26 * s, 0.03, col);
  lathe(k, x, y, [[0.3 * s, z - 0.02], [0.46 * s, z + 0.2 * s], [0.42 * s, z + 0.55 * s], [0.35 * s, z + 0.9 * s], [0.3 * s, z + 1.14 * s], [0.2 * s, z + 1.27 * s], [0, z + 1.32 * s]], col, { shine: 0.12 });
  k.facing(x, y, z);
  g.strokeStyle = css(darker(col, 0.5), 0.4);
  g.lineWidth = 0.016 * s;
  for (let j = 0; j < 9; j++) for (let i = -4; i <= 4; i++) {
    const v = (0.4 + j * 0.095) * s;
    const u = (i + (j % 2) * 0.5) * 0.095 * s;
    if (Math.abs(u) > (0.25 - j * 0.012) * s) continue;
    g.beginPath();
    g.arc(u, v, 0.05 * s, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    g.fillStyle = css(lit(SAND, 0.12 - i * 0.02));
    g.beginPath();
    g.ellipse(q * 0.06 * s, (1.08 - i * 0.115) * s, (0.13 + i * 0.012) * s, 0.05 * s, 0, 0, 7);
    g.fill();
  }
  for (const d of [-1, 1]) {
    limb(k, [S(d * 0.34, 0.55, 0.05), S(d * 0.52, 0.22, 0.1), S(d * 0.34, 0.02, 0.14)], 0.26 * s, 0.16 * s, lit(col, 0.03));
    for (const e of [-0.08, 0.02, 0.12]) limb(k, [S(d * 0.34 + e, 0.03, 0.16), S(d * 0.36 + e * 1.4, -0.04, 0.2), S(d * 0.36 + e * 1.5, -0.12, 0.2)], 0.07 * s, 0.01, BONE);
  }
  head(k, x + q * 0.34 * s * 0.71, y - q * 0.34 * s * 0.71, z + 1.3 * s, s * 0.82, q, col, { neck: 0.05 });
}

/** Vaulted roof of scales. The spine carries plates; a dragon's head looks out from the visible end. */
function vault(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, rise: number, col: RGB, wall: RGB, o: { ov?: number; head?: number; end?: (w: number, h: number) => void; plates?: boolean } = {}): void {
  const ov = o.ov ?? 0.16;
  const alongX = v.x1 - v.x0 >= v.y1 - v.y0;
  const [x0, x1, y0, y1] = [v.x0 - ov, v.x1 + ov, v.y0 - ov, v.y1 + ov];
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const half = (alongX ? y1 - y0 : x1 - x0) / 2;
  const [a0, a1] = alongX ? [x0, x1] : [y0, y1];
  // t: 0 near eave, 0.5 spine, 1 far eave
  const P = (a: number, t: number, out = 0): V3 => {
    const c = Math.cos(t * Math.PI);
    const s = Math.sin(t * Math.PI);
    const d = Math.sign(c) * Math.abs(c) ** 0.92 * (half + out);
    const zz = z - 0.08 + (rise + out) * s ** 0.82;
    return alongX ? [a, my + d, zz] : [mx + d, a, zz];
  };
  const N = 18;
  // outline: back arc up to the point where the far slope turns away, then the front arc down to its far eave
  const off = (t: number): number => {
    const p = P(a0, t);
    return -k.py(...p) + (alongX ? 0.5 : -0.5) * k.px(p[0], p[1]);
  };
  let turn = 0;
  for (let i = 0; i <= N; i++) if (off(i / N) > off(turn / N)) turn = i;
  const whole: V3[] = [];
  for (let i = 0; i <= turn; i++) whole.push(P(a0, i / N));
  for (let i = turn; i <= N; i++) whole.push(P(a1, i / N));
  whole.push(P(a1, 0));
  k.poly(whole, css(darker(col, 0.3)));
  k.screen();
  const { g } = k;
  const X = (p: V3): [number, number] => [k.px(p[0], p[1]), k.py(p[0], p[1], p[2])];
  const rows = Math.max(8, Math.round((half + rise) * 5.4));
  const n = Math.max(3, Math.round((a1 - a0) / 0.24));
  const row = (t0: number, t1: number, j: number, far: boolean): void => {
    const s = Math.sin(((t0 + t1) / 2) * Math.PI);
    const c = Math.cos(((t0 + t1) / 2) * Math.PI);
    const l = (alongX ? 0.02 : -0.26) * c + 0.3 * s - 0.14 - (far ? 0.05 : 0);
    for (let i = 0; i < n + (j % 2); i++) {
      const u0 = Math.max(a0, a0 + ((a1 - a0) * (i - (j % 2 ? 0.5 : 0))) / n);
      const u1 = Math.min(a1, a0 + ((a1 - a0) * (i + 1 - (j % 2 ? 0.5 : 0))) / n);
      const cc = lit(vary(k, col, 0.12), l);
      const low = far ? t1 : t0;
      const high = far ? t0 : t1;
      const [A, B, C, D] = [X(P(u0, low)), X(P(u1, low)), X(P(u1, high)), X(P(u0, high))];
      const m = X(P((u0 + u1) / 2, low + (low - high) * 0.55));
      g.beginPath();
      g.moveTo(...D);
      g.lineTo(...A);
      g.quadraticCurveTo(A[0] * 0.55 + m[0] * 0.45, A[1] * 0.1 + m[1] * 0.9, ...m);
      g.quadraticCurveTo(B[0] * 0.55 + m[0] * 0.45, B[1] * 0.1 + m[1] * 0.9, ...B);
      g.lineTo(...C);
      g.closePath();
      g.fillStyle = css(cc);
      g.fill();
      g.strokeStyle = css(darker(cc, 0.52), 0.8);
      g.lineWidth = 1.3;
      g.stroke();
      if (!far) {
        g.strokeStyle = css(lit(cc, 0.4), 0.4);
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo((A[0] + D[0]) / 2 + 2, (A[1] + D[1]) / 2);
        g.lineTo((m[0] + (C[0] + D[0]) / 2) / 2, (m[1] + (C[1] + D[1]) / 2) / 2);
        g.stroke();
      }
    }
  };
  // clip to the vault so that the lowest scales end at the eave
  g.save();
  g.beginPath();
  for (const p of whole) g.lineTo(...X(p));
  g.closePath();
  g.clip();
  for (let j = 0; j < Math.floor(rows * 0.6); j++) row(1 - ((j + 1) / rows) * 0.5, 1 - (j / rows) * 0.5, j, true);
  for (let j = 0; j < rows; j++) row((j / rows) * 0.5, ((j + 1) / rows) * 0.5, j, false);
  g.restore();
  // eave beam
  k.line(P(a0, 0), P(a1, 0), css(darker(BRONZE, 0.5)), 0.1);
  k.line([P(a0, 0)[0], P(a0, 0)[1], P(a0, 0)[2] + 0.02], [P(a1, 0)[0], P(a1, 0)[1], P(a1, 0)[2] + 0.02], css(lit(BRONZE, alongX ? 0 : -0.2)), 0.055);
  // end wall and its bronze arch
  const e = a1 - ov * 0.75;
  const end: V3[] = [];
  for (let i = 0; i <= N; i++) end.push(alongX ? P(e, i / N, -0.05) : P(e, 1 - i / N, -0.05));
  const face = [end[0], end[N], ...end.slice(1, N).reverse()];
  k.face(face, (w, h) => {
    basalt(k, w, h, lit(wall, -0.04), false);
    o.end?.(w, h);
  });
  k.screen();
  for (const [w, c, dy] of [[12, darker(BRONZE, 0.6), 1.5], [8.5, lit(BRONZE, alongX ? -0.2 : 0.02), 0], [2, lit(BRONZE, 0.45), -2.5]] as const) {
    g.strokeStyle = css(c);
    g.lineWidth = w;
    g.beginPath();
    for (let i = 0; i <= N * 2; i++) {
      const p = X(P(a1, i / (N * 2)));
      g.lineTo(p[0], p[1] + dy);
    }
    g.stroke();
  }
  // plates on the spine
  if (o.plates !== false) {
    const m = Math.max(2, Math.round((a1 - a0) / 0.42));
    for (let i = 0; i < m - 0.5; i++) {
      const a = a0 + ((a1 - a0) * (i + 0.4)) / m;
      const h = (0.24 + 0.1 * Math.sin((i / m) * Math.PI)) * (0.7 + rise * 0.28);
      const [p, q, r] = [P(a - 0.15, 0.5), P(a + 0.17, 0.5), P(a - 0.1, 0.5)];
      k.poly([p, q, [r[0], r[1], r[2] + h]], css(darker(BONE, 0.55)));
      k.poly([[p[0], p[1], p[2] + 0.02], [q[0], q[1], q[2] + 0.02], [r[0], r[1], r[2] + h - 0.03]], css(lit(BONE, alongX ? 0 : -0.12)));
      k.line(p, [r[0], r[1], r[2] + h], css(lit(BONE, 0.35)), 0.014);
    }
  }
  const s = o.head ?? 0;
  if (s) {
    const p = P(a1, 0.5);
    head(k, p[0], p[1], p[2] - 0.02 + s * 0.2, s, alongX ? 1 : -1, lit(col, 0.05));
  }
}

/** Terrace on top of a leaning block: dark floor, low wall, bone spikes at the corners. */
function terrace(k: Kit, v: Vol, bat: number, spikes = true): void {
  const z = top(v);
  const [x0, y0, x1, y1] = [v.x0 + bat - 0.06, v.y0 + bat - 0.06, v.x1 - bat + 0.06, v.y1 - bat + 0.06];
  slab(k, x0, y0, x1, y1, z, z + 0.06, [142, 116, 98], 0.42);
  const t = 0.12;
  const h = 0.2;
  const c = SAND;
  k.box(x0, y0, x1, y0 + t, z, z + h, c);
  k.box(x0, y0, x0 + t, y1, z, z + h, c);
  k.box(x1 - t, y0, x1, y1, z, z + h, c);
  k.box(x0, y1 - t, x1, y1, z, z + h, c);
  if (!spikes) return;
  // the far and the near corner point straight at the eye: no horn there
  for (const [x, y, dx, dy] of [[x1, y0, 1, -1], [x0, y1, -1, 1]] as const) {
    const e = 0.16;
    limb(k, [[x - dx * 0.08, y - dy * 0.08, z + 0.1], [x + dx * e, y + dy * e, z + 0.24], [x + dx * e * 1.4, y + dy * e * 1.4, z + 0.52], [x + dx * e, y + dy * e, z + 0.8]], 0.16, 0.015, BONE);
  }
}

/** Watchtower: strongly leaning, slit windows, a beacon on top. */
function tower(c: Ctx, v: Vol, col: RGB, beacon = true): void {
  const { k } = c;
  const [x, y] = mid(v);
  const w = Math.min(v.x1 - v.x0, v.y1 - v.y0);
  const bat = 0.08 + v.h * 0.05;
  block(k, v, bat, (ww, h) => {
    basalt(k, ww, h, col);
    pane(k, ww / 2, h * 0.52, 0.24, Math.min(0.9, h * 0.28), { shape: 'trap', frame: SAND, bars: 'none', lit: true });
    if (h > 2.4) pane(k, ww / 2, h * 0.18, 0.2, 0.5, { shape: 'trap', frame: SAND, bars: 'none', lit: k.r() < 0.7 });
  }, null);
  terrace(k, v, bat);
  if (beacon) {
    lathe(k, x, y, [[0.1, top(v) + 0.06], [0.12, top(v) + 0.22], [w * 0.2, top(v) + 0.42], [w * 0.24, top(v) + 0.5]], BRONZE, { top: [255, 170, 70] });
    flame(k, x, y, top(v) + 0.46, 0.55 + w * 0.12, TONE.fire, 3.4);
  }
}

/** Gate as a dragon's jaw: leaning frame, fangs from above and below, two eyes over the lintel. */
function maw(c: Ctx, w: number, h: number, big: boolean, d = 0.03): void {
  const { k, f } = c;
  const z = big ? 0.24 : 0.08;
  if (big) steps(k, f, w + 0.8, 3, z, SAND, d, 0.11);
  onFront(k, f, d);
  const { g } = k;
  const p = w / 2 + 0.26;
  const t = z + h;
  const col = lit(SCALE[c.v], -c.dim);
  // brow
  g.beginPath();
  g.moveTo(-p - 0.12, 0);
  g.lineTo(-p + 0.04, t + 0.04);
  g.quadraticCurveTo(-p - 0.02, t + 0.4, -p * 0.62, t + 0.46);
  g.quadraticCurveTo(-p * 0.3, t + 0.24, 0, t + 0.36);
  g.quadraticCurveTo(p * 0.3, t + 0.24, p * 0.62, t + 0.46);
  g.quadraticCurveTo(p + 0.02, t + 0.4, p - 0.04, t + 0.04);
  g.lineTo(p + 0.12, 0);
  g.closePath();
  g.fillStyle = css(darker(col, 0.62));
  g.strokeStyle = css(darker(col, 0.62));
  g.lineWidth = 0.06;
  g.stroke();
  const gr = g.createLinearGradient(0, t + 0.45, 0, 0);
  gr.addColorStop(0, css(lit(col, 0.22)));
  gr.addColorStop(0.35, css(col));
  gr.addColorStop(1, css(lit(col, -0.25)));
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = css(lit(BRONZE, -c.dim));
  g.lineWidth = 0.035;
  g.stroke();
  for (const [r, c2] of [[k.g, [255, 216, 110]], [k.glow, [255, 180, 80]]] as [G, RGB][]) for (const q of [-1, 1]) {
    r.fillStyle = css(c2);
    r.beginPath();
    r.moveTo(q * p * 0.28, t + 0.16);
    r.quadraticCurveTo(q * p * 0.5, t + 0.33, q * p * 0.78, t + 0.3);
    r.quadraticCurveTo(q * p * 0.6, t + 0.13, q * p * 0.28, t + 0.16);
    r.fill();
  }
  k.glow.fillStyle = '#000';
  gateway(k, 0, z, w, h, { shape: 'trap', col: [122, 66, 44], frame: BRONZE, kind: 'double', t: 0.06, dim: c.dim, rgb: TONE.light });
  // fangs
  const n = big ? 6 : 5;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n - 0.5) * w * 0.86;
    const l = i === 0 || i === n - 1 ? 0.3 : 0.16;
    g.fillStyle = css(lit(BONE, -c.dim));
    g.strokeStyle = css(darker(BONE, 0.6));
    g.lineWidth = 0.014;
    g.beginPath();
    g.moveTo(u - 0.055, t + 0.02);
    g.lineTo(u + 0.055, t + 0.02);
    g.lineTo(u, t - l);
    g.closePath();
    g.fill();
    g.stroke();
  }
  // horns over the brow
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const P = (u: number, dd: number, zz: number): V3 => {
      const [x, y] = fp(f, u, d + dd);
      return [x, y, zz];
    };
    limb(k, [P(q * p * 0.66, 0.02, t + 0.36), P(q * (p + 0.12), 0.1, t + 0.55), P(q * (p + 0.22), 0.14, t + 0.85), P(q * (p + 0.1), 0.14, t + 1.12)], big ? 0.2 : 0.15, 0.015, BONE);
  }
}

/** Long swallow-tailed banner on a pole in front of a wall. */
function longBanner(c: Ctx, u: number, h: number, i: 'flame' | 'crown' | 'swords' = 'flame', d = 0.16): void {
  const { k, f } = c;
  k.line([...fp(f, u, d), 0], [...fp(f, u, d), h + 0.25], css(darker(BRONZE, 0.45)), 0.065);
  k.line([...fp(f, u - 0.28, d), h + 0.06], [...fp(f, u + 0.28, d), h + 0.06], css(BRONZE), 0.05);
  onFront(k, f, d + 0.02);
  cloth(k, u, h + 0.04, 0.46, h * 0.66, TONE.cloth, BRONZE, i, 'fork', c.dim);
}

const roofOf = (c: Ctx): RGB => SCALE[(c.v + (c.b.purpose === 'inn' ? 1 : c.b.purpose === 'library' ? 2 : c.b.purpose === 'theatre' ? 3 : 0)) % 4];

function volume(c: Ctx, v: Vol): void {
  const { k, b } = c;
  const home = HOMES.includes(b.purpose);
  const col = BASALT[c.v];
  if (v.kind === 'yard') return ringYard(c, v);
  if (v.kind === 'tower') return tower(c, v, lit(col, 0.05));
  const bat = 0.05 + v.h * 0.06;
  block(k, v, bat, (w, h) => basalt(k, w, h, col), null);
  const step = home ? 1.25 : 1.15;
  bays(c, v, step, (u, dim) => {
    pane(k, u, v.h * 0.26, home ? 0.42 : 0.4, v.h * 0.4, { shape: 'trap', frame: SAND, bars: 'cross', dim, lit: k.r() < 0.88 });
  }, { d: -bat * 0.4 });
  if (v.under) return terrace(k, v, bat, false);
  const cap = { x0: v.x0 + bat, y0: v.y0 + bat, x1: v.x1 - bat, y1: v.y1 - bat };
  const w = Math.min(cap.x1 - cap.x0, cap.y1 - cap.y0);
  if (v.kind === 'forge') {
    // furnace: a jaw full of fire, chimney like a neck
    const [x, y] = mid(v);
    terrace(k, v, bat, false);
    if (c.f.side === 'S') k.south(x, v.y1 + 0.02, 0);
    else k.east(v.x1 + 0.02, y, 0);
    gateway(k, 0, 0.05, 1, 0.95, { shape: 'trap', col: [50, 30, 26], frame: BRONZE, kind: 'veil', rgb: [255, 140, 46], dim: c.dim * 0.3 });
    k.g.fillStyle = css(BONE);
    for (let i = 0; i < 6; i++) {
      const u = ((i + 0.5) / 6 - 0.5) * 0.82;
      k.g.beginPath();
      k.g.moveTo(u - 0.06, 1.02);
      k.g.lineTo(u + 0.06, 1.02);
      k.g.lineTo(u, 0.8);
      k.g.fill();
    }
    k.lamps.push({ x: x + 0.7, y: y + 0.9, r: 3.6, rgb: [255, 150, 70] });
    lathe(k, x, y, [[w * 0.36, top(v) + 0.06], [w * 0.26, top(v) + 0.5], [w * 0.2, top(v) + 1.1], [w * 0.25, top(v) + 1.3]], lit(col, 0.05), { top: [255, 150, 60] });
    for (const z of [0.45, 0.8]) ring(k, x, y, w * 0.25, top(v) + z, css(BRONZE), 0.05);
    flame(k, x, y, top(v) + 1.24, 0.6, TONE.fire, 3);
    k.smoke.push([x, y, top(v) + 1.9]);
    return;
  }
  const rise = Math.min(1.7, w * (home ? 0.52 : 0.5));
  vault(k, cap, top(v), rise, roofOf(c), col, {
    head: v.kind === 'wing' ? 0 : home ? 0.62 : 0.85,
    end: (ww, h) => {
      const s = Math.min(0.62, h * 0.52);
      pane(k, ww / 2, h * 0.2, s, s, { shape: 'circle', frame: BRONZE, bars: 'spokes', lit: true });
    },
  });
  if (home && v.kind === 'main') {
    const [x, y] = mid(v);
    k.smoke.push([x, y, top(v) + rise + 0.4]);
  }
}

/** Fighting ring among standing ribs. */
function ringYard(c: Ctx, v: Vol): void {
  const { k } = c;
  slab(k, v.x0, v.y0, v.x1, v.y1, 0, 0.08, [170, 134, 106], 0.6);
  const [x, y] = mid(v);
  const r = Math.min(v.x1 - v.x0, v.y1 - v.y0) * 0.42;
  ring(k, x, y, r, 0.09, css(SCALE[0], 0.8), 0.07, true);
  const rib = (sx: number, yy: number): void => {
    const X = sx < 0 ? v.x0 + 0.12 : v.x1 - 0.12;
    limb(k, [[X, yy, 0.05], [X + sx * 0.12, yy, 0.7], [X - sx * 0.1, yy, 1.3], [X - sx * 0.5, yy, 1.62]], 0.18, 0.03, BONE);
  };
  const ys = [0.2, 0.5, 0.8].map((t) => v.y0 + (v.y1 - v.y0) * t);
  ys.forEach((yy) => rib(-1, yy));
  plinth(k, x, y, 0.18, 0.08, 0.2, BASALT[1]);
  statue(k, x, y, 0.34, 0.95, BRONZE, 'axe', { horns: true, armour: true, wide: 1.1 });
  ys.forEach((yy) => rib(1, yy));
}

// ---------------------------------------------------------------- buildings

const GROUND: RGB = [140, 108, 82];

function common(c: Ctx): void {
  const { k, f, b } = c;
  const home = HOMES.includes(b.purpose);
  yard(k, c.pal === 'ash' ? [70, 58, 56] : GROUND, 0.45, 0.12);
  for (const v of plan(c, home ? 1.5 : 1.75)) volume(c, v);
  maw(c, home ? 0.78 : 0.98, home ? 1.1 : 1.34, !home);
  if (home) {
    hang(k, ...fp(f, f.side === 'S' ? -0.92 : 0.92, 0.14), 1.3, 0.1, TONE.light, BRONZE, 1.05, 2.2);
    sign(c, f.side === 'S' ? 0.95 : -0.95, 1.12, 0.21, 0.1);
  } else sign(c, 0, 2.02, 0.25, 0.14);
  dress(c, { gap: home ? 1.02 : 1.2, d: 0.32 });
  if (b.purpose === 'barracks' || b.purpose === 'guild') for (const u of f.side === 'S' ? [-1.05, 1.05] : [1.05, -1.05]) longBanner(c, u, 2.5, b.purpose === 'guild' ? 'flame' : 'swords');
}

function market(c: Ctx): void {
  const { k, W, D, f } = c;
  slab(k, 0.12, 0.12, W - 0.12, D - 0.12, 0, 0.06, [184, 146, 114], 0.5);
  fair(c, (x, y, w, d, i) => {
    for (const [a, b] of [[x - w / 2 + 0.04, y + d / 2 - 0.04], [x + w / 2 - 0.04, y + d / 2 - 0.04]]) limb(k, [[a, b, 0], [a + 0.04, b + 0.04, 0.7], [a, b, 1.42]], 0.11, 0.07, BONE);
    vault(k, { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2 }, 1.4, 0.46, SCALE[i % 4], BASALT[2], { ov: 0.1 });
  }, (x, y) => {
    basin(k, x, y, 0.66, 0.06, 0.26, SAND, [255, 150, 56], EMBER);
    lathe(k, x, y, [[0.3, 0.2], [0.2, 0.4], [0.16, 1.1], [0.26, 1.2]], BASALT[1], { top: SAND });
    drake(k, x, y, 1.2, 0.62, SCALE[0]);
  });
  // gate of two rib bones with a skull sign
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const P = (u: number, z: number): V3 => {
      const [x, y] = fp(f, u, -0.05);
      return [x, y, z];
    };
    limb(k, [P(q * 0.95, 0), P(q * 1.2, 0.8), P(q * 1.05, 1.6), P(q * 0.5, 2.15), P(q * 0.02, 2.25)], 0.26, 0.05, BONE);
    ring(k, ...fp(f, q * 1.04, -0.05), 0.13, 0.36, css(BRONZE), 0.07);
  }
  sign(c, 0, 2.0, 0.28, 0.04);
  dress(c, { gap: 1.35 });
}

/** Temple: a leaning terrace mount with stairs, a hall of ribs open to the sky, the dragon over its fire. */
function temple(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.28);
  const s = Math.min(q.l, q.r);
  yard(k, c.pal === 'ash' ? [70, 58, 56] : GROUND, 0.45, 0.08);
  const list = [
    vol(f, -s, s, -q.back, -0.75, 0, 1.2, 'main'),
    vol(f, -s + 0.75, s - 0.75, -q.back + 0.5, -1.35, 1.2, 1, 'upper'),
    vol(f, -1.3, 1.3, -0.95, 0, 0, 1.95, 'main', true),
  ];
  for (const v of order(list)) {
    const bat = v.door ? 0.12 : 0.24;
    const col = v.kind === 'upper' ? BASALT[2] : BASALT[0];
    block(k, v, bat, (w, h) => basalt(k, w, h, col), null);
    if (!v.door) bays(c, v, 1.05, (u, dim) => pane(k, u, v.h * 0.22, 0.38, v.h * 0.42, { shape: 'trap', frame: SAND, bars: 'cross', dim, lit: true }), { d: -0.09 });
    terrace(k, v, bat, !v.door);
    if (v.kind === 'upper') {
      const [x, y] = mid(v);
      const z = top(v) + 0.06;
      // ribs left and right of the shrine, seen from the front
      const rib = (u: number, dd: number, d: number): void => {
        const X = x + u * 0.71 + dd * 0.71;
        const Y = y - u * 0.71 + dd * 0.71;
        limb(k, [[X, Y, z], [X + d * 0.2, Y - d * 0.2, z + 0.8], [X + d * 0.1, Y - d * 0.1, z + 1.5], [X - d * 0.22, Y + d * 0.22, z + 2]], 0.2, 0.03, BONE);
      };
      for (const dd of [-0.5, 0.05]) for (const d of [-1, 1]) rib(d * 1.25, dd, d);
      lathe(k, x, y, [[0.72, z], [0.66, z + 0.24], [0.56, z + 0.3], [0.5, z + 0.5]], SAND, { top: BASALT[1] });
      ring(k, x, y, 0.6, z + 0.27, css(BRONZE), 0.06);
      drake(k, x, y, z + 0.5, 1.02, SCALE[0]);
      for (const d of [-1, 1]) brazier(k, x + d * 0.75 * 0.71 + 0.35, y - d * 0.75 * 0.71 + 0.35, z, BRONZE, TONE.fire, 1, 3);
    }
  }
  maw(c, 1.04, 1.34, true);
  onFront(k, f, 0.12);
  plaque(k, 0, 2.02, 0.26, 'flame', 'shield', TONE.cloth, BRONZE, c.dim * 0.6);
  for (const u of f.side === 'S' ? [-1.75, 1.75] : [1.75, -1.75]) longBanner(c, u, 2.4, 'flame', 0.02);
  for (const u of f.side === 'S' ? [-s + 0.4, s - 0.4] : [s - 0.4, -s + 0.4]) brazier(k, ...fp(f, u, -0.05), 0, BRONZE, TONE.fire, 1.4, 3);
}

/** Palace: a mountain of three terraces, vaulted wings, beacon towers and a great dragon holding the summit. */
function palace(c: Ctx): void {
  const { k, f } = c;
  const q = reach(c, 0.28);
  yard(k, c.pal === 'ash' ? [70, 58, 56] : GROUND, 0.5, 0.08);
  const B = -q.back;
  const col = BASALT[0];
  const list: Vol[] = [
    vol(f, -q.l, -q.l + 1.5, B, B + 1.5, 0, 4.3, 'tower'),
    vol(f, q.r - 1.5, q.r, B, B + 1.5, 0, 4.3, 'tower'),
    vol(f, -q.l + 1.5, q.r - 1.5, B, -2.3, 0, 2.2, 'drum'),
    vol(f, -2.0, 2.0, B + 0.35, -2.75, 2.2, 1.6, 'upper'),
    vol(f, -1.35, 1.35, B + 0.75, -3.2, 3.8, 1.1, 'upper'),
    vol(f, -q.l, -1.5, -2.3, -0.75, 0, 1.4, 'wing'),
    vol(f, 1.5, q.r, -2.3, -0.75, 0, 1.4, 'wing'),
    vol(f, -1.5, 1.5, -2.3, 0, 0, 2.05, 'main', true),
  ];
  for (const v of order(list)) {
    if (v.kind === 'tower') {
      tower(c, v, lit(col, 0.05));
      continue;
    }
    const bat = v.kind === 'drum' || v.kind === 'upper' ? 0.2 : 0.1;
    block(k, v, bat, (w, h) => basalt(k, w, h, v.kind === 'upper' ? BASALT[2] : col), null);
    bays(c, v, 1.1, (u, dim) => pane(k, u, v.h * 0.3, 0.42, v.h * 0.4, { shape: 'trap', frame: SAND, bars: 'cross', dim, lit: true }), { d: -bat * 0.4 });
    const cap = { x0: v.x0 + bat, y0: v.y0 + bat, x1: v.x1 - bat, y1: v.y1 - bat };
    if (v.kind === 'wing') vault(k, cap, top(v), 0.72, SCALE[3], col, { head: 0 });
    else if (v.kind === 'main') vault(k, cap, top(v), 1.1, SCALE[0], col, { head: 0.95, end: (w, h) => pane(k, w / 2, h * 0.18, 0.6, 0.6, { shape: 'circle', frame: BRONZE, bars: 'spokes', lit: true }) });
    else {
      terrace(k, v, bat);
      if (v.z0 > 3) {
        const [x, y] = mid(v);
        const z = top(v) + 0.06;
        shade(k, x, y, z + 0.01, 1, 0.4);
        lathe(k, x, y, [[0.75, z], [0.68, z + 0.3], [0.58, z + 0.36]], SAND, { top: BASALT[1] });
        ring(k, x, y, 0.7, z + 0.2, css(BRONZE), 0.08);
        halo(k, x, y, z + 1, 2, EMBER, 0.4);
        drake(k, x, y, z + 0.36, 1.5, SCALE[0]);
        k.lamps.push({ x, y, r: 5, rgb: EMBER });
      }
    }
  }
  maw(c, 1.16, 1.42, true);
  onFront(k, f, 0.12);
  plaque(k, 0, 2.1, 0.28, 'crown', 'shield', TONE.cloth, BRONZE, c.dim * 0.5);
  for (const u of f.side === 'S' ? [-1.78, 1.78] : [1.78, -1.78]) longBanner(c, u, 3, 'crown', 0.05);
  for (const u of f.side === 'S' ? [-2.6, 2.6] : [2.6, -2.6]) if (u > -q.l + 0.2 && u < q.r - 0.2) brazier(k, ...fp(f, u, -0.25), 0, BRONZE, TONE.fire, 1.6, 3.4);
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.65, sand: [206, 164, 116],
    wallPaint: (w, h) => {
      basalt(k, w, h, BASALT[0]);
      pane(k, w / 2, h * 0.22, Math.min(0.42, w * 0.55), h * 0.38, { shape: 'trap', frame: SAND, bars: 'cross', lit: true });
    },
    post: (x, y, z, i) => {
      if (i % 8) {
        const d = x - y > (c.W - c.D) / 2 ? -1 : 1;
        const [dx, dy] = [d, -d];
        limb(k, [[x, y, z - 0.08], [x - dx * 0.16, y - dy * 0.16, z + 0.45], [x - dx * 0.04, y - dy * 0.04, z + 0.95], [x + dx * 0.26, y + dy * 0.26, z + 1.25]], 0.26, 0.02, BONE);
      } else head(k, x, y, z + 0.34, 0.85, x - y > (c.W - c.D) / 2 ? 1 : -1, SCALE[(i / 8) % 4], { neck: 0.05 });
    },
    gate: () => {
      maw(c, 1.08, 1.32, true);
      onFront(k, f, 0.12);
      plaque(k, 0, 1.98, 0.26, 'swords', 'shield', TONE.cloth, BRONZE, c.dim);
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
export const HEIGHT = { palace: 9.6, temple: 6.6, arena: 4.2, hall: 6.8, home: 4.8 };
