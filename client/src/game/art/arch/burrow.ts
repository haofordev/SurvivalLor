/** Goblins: turf mounds cut open at the front, round doors, walls patched from boards and tin, crooked stovepipes, gears, glowing mushrooms, iron-hard roots. */
import { arena, dress, sign, type Ctx, type Tone } from './common';
import { fair, lobes, type Lobe } from './mass';
import {
  bark, brazier, cloth, css, darker, flame, fp, gateway, halo, hang, keg, lathe, lighter, limb, lit, onFront, onRound, pane, plaque, prism, ring, shade, spark, vary, yard,
  type Kit, type RGB, type V3,
} from './parts';

const TURF: RGB[] = [[122, 134, 58], [138, 134, 56], [104, 128, 62], [134, 124, 62]];
const EARTH: RGB = [150, 106, 66];
const WOODS: RGB[] = [[166, 118, 70], [142, 98, 60], [186, 142, 88], [120, 86, 62]];
const PAINT: RGB[] = [[84, 138, 128], [196, 108, 52], [206, 164, 66], [156, 68, 52]];
const TIN: RGB[] = [[140, 142, 134], [168, 112, 72], [118, 126, 126], [186, 134, 78]];
const RUST: RGB = [170, 96, 54];
const BRASS: RGB = [212, 164, 74];
const ROOT: RGB = [112, 82, 58];
const SHROOM: RGB[] = [[206, 84, 54], [222, 152, 60], [96, 164, 146], [170, 94, 138]];
const GLOW: RGB = [178, 255, 132];

export const TONE: Tone = {
  wall: EARTH, trim: BRASS, wood: [138, 98, 60], metal: [128, 118, 104], cloth: [196, 108, 46], cloth2: [70, 132, 122], roof: TURF[0], light: [255, 206, 110], fire: [255, 148, 56], sign: 'board',
};
const HOMES = ['house', 'shop', 'clinic', 'alchemist', 'workshop', 'cabin', 'tent'];

// ---------------------------------------------------------------- pieces

/** Boards of every width, some painted long ago, with nailed patches of tin. */
function patchwork(k: Kit, w: number, h: number, tin = 0.25): void {
  const { g } = k;
  g.fillStyle = css([48, 34, 26]);
  g.fillRect(-0.05, -0.05, w + 0.1, h + 0.1);
  let u = -0.02;
  while (u < w) {
    const s = 0.13 + k.r() * 0.13;
    const c = vary(k, k.r() < 0.16 ? lighter(PAINT[Math.floor(k.r() * 4)], 0.1) : WOODS[Math.floor(k.r() * 4)], 0.12);
    const [a, b] = [(k.r() - 0.5) * 0.03, (k.r() - 0.5) * 0.03];
    g.fillStyle = css(c);
    g.beginPath();
    g.moveTo(u + a, -0.05);
    g.lineTo(u + s - 0.016 + a, -0.05);
    g.lineTo(u + s - 0.016 + b, h + 0.05);
    g.lineTo(u + b, h + 0.05);
    g.fill();
    g.fillStyle = css(lit(c, 0.35), 0.6);
    g.fillRect(u + 0.004, 0, 0.018, h);
    g.strokeStyle = css(darker(c, 0.4), 0.55);
    g.lineWidth = 0.01;
    for (let i = 0; i < 2; i++) {
      const x = u + s * (0.3 + i * 0.35);
      const y = k.r() * h * 0.6;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 0.02, y + 0.2, x, y + 0.2 + k.r() * 0.5);
      g.stroke();
    }
    u += s;
  }
  for (let i = 0; i < w * h * tin * 2.4; i++) {
    const [pw, ph] = [0.26 + k.r() * 0.22, 0.2 + k.r() * 0.2];
    sheet(k, k.r() * Math.max(0.1, w - pw), k.r() * Math.max(0.1, h - ph), pw, ph, vary(k, TIN[Math.floor(k.r() * 4)], 0.1), (k.r() - 0.5) * 0.24);
  }
}

/** One riveted tin sheet with rust runs. */
function sheet(k: Kit, u: number, v: number, w: number, h: number, col: RGB, rot = 0): void {
  const { g } = k;
  g.save();
  g.translate(u + w / 2, v + h / 2);
  g.rotate(rot);
  g.fillStyle = 'rgba(24,16,20,0.45)';
  g.fillRect(-w / 2 + 0.02, -h / 2 - 0.03, w, h);
  g.fillStyle = css(col);
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = css(lit(col, 0.35), 0.8);
  g.fillRect(-w / 2, h / 2 - 0.022, w, 0.022);
  g.fillStyle = css(darker(col, 0.4), 0.7);
  g.fillRect(-w / 2, -h / 2, w, 0.02);
  g.fillStyle = css(RUST, 0.55);
  for (let i = 0; i < 3; i++) g.fillRect(-w / 2 + k.r() * w, h / 2 - 0.05 - k.r() * h * 0.5, 0.018, k.r() * h * 0.5);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    g.fillStyle = css(darker(col, 0.6));
    g.beginPath();
    g.arc(a * (w / 2 - 0.035), b * (h / 2 - 0.035), 0.016, 0, 7);
    g.fill();
  }
  g.restore();
}

/** Roof skin of overlapping tin sheets. */
function sheets(k: Kit, w: number, h: number): void {
  const { g } = k;
  g.fillStyle = css(darker(TIN[0], 0.65));
  g.fillRect(-0.05, -0.05, w + 0.1, h + 0.1);
  for (let v = 0; v < h; v += 0.3) for (let u = -0.1 - k.r() * 0.2; u < w; u += 0.36) sheet(k, u, v, 0.4, 0.36, vary(k, TIN[Math.floor(k.r() * 4)], 0.12), (k.r() - 0.5) * 0.06);
}

/** Toothed wheel in the current plane. */
function gear(k: Kit, u: number, v: number, r: number, col: RGB, teeth = 10, dim = 0): void {
  const { g } = k;
  const wheel = (o: number, q: number): void => {
    g.beginPath();
    for (let i = 0; i < teeth; i++) for (const [a, m] of [[-0.3, 0.84], [-0.18, 1], [0.18, 1], [0.3, 0.84]]) {
      const t = ((i + a) / teeth) * Math.PI * 2;
      g.lineTo(u + o + Math.cos(t) * r * m * q, v - o + Math.sin(t) * r * m * q);
    }
    g.closePath();
    for (let i = 0; i < 5; i++) {
      const t = (i / 5) * Math.PI * 2 + 0.3;
      const [x, y] = [u + o + Math.cos(t) * r * 0.46, v - o + Math.sin(t) * r * 0.46];
      g.moveTo(x + r * 0.17, y);
      g.arc(x, y, r * 0.17, 0, Math.PI * 2);
    }
  };
  const c = lit(col, -dim);
  wheel(0.035, 1);
  g.fillStyle = css(darker(c, 0.65));
  g.fill('evenodd');
  wheel(0, 1);
  const gr = g.createLinearGradient(u - r, v + r, u + r, v - r);
  gr.addColorStop(0, css(lit(c, 0.4)));
  gr.addColorStop(0.5, css(c));
  gr.addColorStop(1, css(lit(c, -0.3)));
  g.fillStyle = gr;
  g.fill('evenodd');
  g.strokeStyle = css(darker(c, 0.55));
  g.lineWidth = 0.016;
  g.stroke();
  g.fillStyle = css(darker(c, 0.5));
  g.beginPath();
  g.arc(u, v, r * 0.17, 0, 7);
  g.fill();
  g.fillStyle = css(lit(c, 0.45));
  g.beginPath();
  g.arc(u - r * 0.03, v + r * 0.03, r * 0.1, 0, 7);
  g.fill();
}

/** Crooked stovepipe with joints and a little hat. */
function pipe(k: Kit, x: number, y: number, z: number, h: number, w = 0.13, d = 1, smoke = true): void {
  const c = vary(k, TIN[Math.floor(k.r() * 4)], 0.1);
  const P = (u: number, zz: number): V3 => [x + u * d * 0.71, y - u * d * 0.71, z + zz];
  const e = 0.2;
  limb(k, [P(0, 0), P(0, h * 0.42), P(0, h * 0.5)], w, w, c);
  limb(k, [P(0, h * 0.46), P(e * 0.5, h * 0.62), P(e, h * 0.72)], w * 1.02, w, lit(c, -0.08));
  limb(k, [P(e, h * 0.68), P(e, h * 0.85), P(e, h)], w, w, c);
  for (const [u, zz] of [[0, 0.3], [0, 0.47], [e, 0.71]]) {
    const p = P(u, h * zz);
    ring(k, p[0], p[1], w * 0.78, p[2], css(RUST), 0.05);
  }
  const q = P(e, h);
  lathe(k, q[0], q[1], [[w * 1.3, q[2] + 0.05], [w * 0.4, q[2] + 0.17], [0, q[2] + 0.18]], RUST);
  if (smoke) k.smoke.push([q[0], q[1], q[2] + 0.25]);
}

/** Smooth cap: foot radius r, height h. */
const capOf = (r: number, z: number, h: number): [number, number][] => [[r * 0.95, z], [r * 1.02, z + h * 0.05], ...Array.from({ length: 15 }, (_, i): [number, number] => {
  const a = (i / 14) * (Math.PI / 2);
  return [r * 1.04 * Math.cos(a) ** 0.8, z + h * (0.13 + 0.87 * Math.sin(a))];
})];
/** Pale spots lying on a cap; only where the cap faces the viewer. */
function dots(k: Kit, x: number, y: number, r: number, z: number, h: number, n: number, s: number, col: RGB, light: boolean): void {
  k.screen();
  const { g } = k;
  for (let i = 0; i < n; i++) {
    // a cap is drawn as its outline and its front rim: only the front half has a surface
    const a = ((i * 0.618 + 0.2) % 1) * Math.PI;
    const t = Math.sqrt((i + 0.5) / n) * 0.95;
    const e = Math.acos(Math.min(1, t) ** 1.25);
    const zz = z + h * (0.13 + 0.87 * Math.sin(e));
    const [X, Y] = [k.px(x, y) + Math.cos(a) * t * r * 67.9, k.py(x, y, zz) + Math.sin(a) * t * r * 34];
    const q = s * (0.7 + ((i * 7) % 5) * 0.13);
    const w = q * Math.max(0.45, Math.sqrt(1 - (Math.cos(a) * t) ** 2 * 0.75));
    const v = q * (0.55 + 0.35 * t * Math.max(0, Math.sin(a)));
    g.fillStyle = css(darker(col, 0.45), 0.55);
    g.beginPath();
    g.ellipse(X + q * 0.1, Y + q * 0.16, w, v, 0, 0, 7);
    g.fill();
    g.fillStyle = css(lit([248, 232, 200], -0.22 * Math.max(0, Math.cos(a) * t)));
    g.beginPath();
    g.ellipse(X, Y, w, v, 0, 0, 7);
    g.fill();
    if (light) spark(k, X, Y, q * 1.7, GLOW, 0.5);
  }
}

/** Mushroom; light > 0 makes it shine at night. */
function shroom(k: Kit, x: number, y: number, z: number, s: number, col: RGB, light = 0): void {
  lathe(k, x, y, [[s * 0.2, z], [s * 0.13, z + s * 0.25], [s * 0.12, z + s * 0.6], [s * 0.17, z + s * 0.74]], [232, 214, 178]);
  lathe(k, x, y, capOf(s * 0.52, z + s * 0.62, s * 0.52), col, { shine: 0.25 });
  dots(k, x, y, s * 0.52, z + s * 0.62, s * 0.52, Math.round(5 + s * 2), 3 + s * 3.2, col, light > 0);
  if (light) {
    halo(k, x, y, z + s * 0.9, s * 0.8, GLOW, 0.5);
    k.lamps.push({ x: x + 0.1, y: y + 0.1, r: light, rgb: GLOW });
  }
}

/** Height of a turf mound at distance t (0 centre … 1 foot). */
const rise = (h: number, t: number): number => (t >= 1 ? 0 : h * (1 - t ** 3) ** 0.55);

/** Turf mound: grass on top that hangs over an earth foot. `cut` = depth of a vertical cut at the front of the building (null: whole). */
function mound(c: Ctx, x: number, y: number, r: number, h: number, turf: RGB, cut: number | null): void {
  const { k, f } = c;
  shade(k, x, y, 0.01, r * 1.25, 0.4);
  const n = [k.r() * 6, k.r() * 6, k.r() * 6];
  const [ox, oy] = fp(f, 0, 0);
  const S = f.side === 'S';
  const at = (a: number, t: number): V3 => {
    const R = r * (1 + 0.03 * Math.sin(a * 3 + n[0]) + 0.02 * Math.sin(a * 7 + n[1]) * t);
    let [px, py, q] = [x + Math.cos(a) * R * t, y + Math.sin(a) * R * t, t];
    if (cut !== null) {
      if (S) py = Math.min(py, oy + cut);
      else px = Math.min(px, ox + cut);
      q = Math.min(t, Math.hypot(px - x, py - y) / R);
    }
    return [px, py, rise(h, q)];
  };
  k.screen();
  const { g, glow } = k;
  const X = (p: V3): [number, number] => [k.px(p[0], p[1]), k.py(p[0], p[1], p[2])];
  const na = Math.round(26 + r * 14);
  // rings close together where the side gets steep
  const ts = Array.from({ length: 17 }, (_, i) => Math.sin(((i / 16) * Math.PI) / 2) ** 0.9);
  const spots: [number, number, number, boolean, RGB][] = [];
  const fringe: [number, number, number, number, RGB][] = [];
  glow.globalCompositeOperation = 'destination-out';
  for (let q = 0; q < na; q++) {
    const [a0, a1] = [(q / na) * Math.PI * 2, ((q + 1) / na) * Math.PI * 2];
    const am = (a0 + a1) / 2;
    const hem = h * (0.36 + 0.1 * Math.sin(am * 5 + n[2]) + 0.07 * Math.sin(am * 11 + n[0]));
    for (let i = 0; i < 16; i++) {
      const [A, B, C, D] = [at(a0, ts[i]), at(a1, ts[i]), at(a1, ts[i + 1]), at(a0, ts[i + 1])];
      // outward normal from the diagonals
      const [ux, uy, uz, vx, vy, vz] = [C[0] - A[0], C[1] - A[1], C[2] - A[2], B[0] - D[0], B[1] - D[1], B[2] - D[2]];
      let [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(nx, ny, nz) || 1;
      if (nz < 0) [nx, ny, nz] = [-nx, -ny, -nz];
      [nx, ny, nz] = [nx / l, ny / l, nz / l];
      if (nx + ny + nz * 0.82 < -0.12) continue;
      const z = (A[2] + C[2]) / 2;
      const soil = z < hem;
      const li = 0.02 * ny - 0.4 * Math.max(0, nx) + 0.17 * nz - 0.05 + (k.r() - 0.5) * 0.08 - (soil ? 0.06 + 0.16 * Math.max(0, 1 - (hem - z) / 0.16) : 0) - (z < 0.12 ? 0.12 : 0);
      const cc = lit(soil ? vary(k, EARTH, 0.05) : turf, li);
      const P = [A, B, C, D].map(X);
      if (soil && (at(a0, ts[i - 1] ?? 0)[2] + B[2]) / 2 >= hem) fringe.push([P[0][0], P[0][1], P[1][0], P[1][1], lit(turf, li + 0.02)]);
      g.beginPath();
      for (const p of P) g.lineTo(...p);
      g.closePath();
      g.fillStyle = css(cc);
      g.strokeStyle = css(cc);
      g.lineWidth = 1.6;
      g.fill();
      g.stroke();
      glow.beginPath();
      for (const p of P) glow.lineTo(...p);
      glow.fill();
      const area = Math.hypot(P[2][0] - P[0][0], P[2][1] - P[0][1]);
      for (let m = 0; m < area / 9; m++) {
        const [e, w] = [k.r(), k.r()];
        const [xa, ya] = [P[0][0] + (P[1][0] - P[0][0]) * e, P[0][1] + (P[1][1] - P[0][1]) * e];
        const [xb, yb] = [P[3][0] + (P[2][0] - P[3][0]) * e, P[3][1] + (P[2][1] - P[3][1]) * e];
        spots.push([xa + (xb - xa) * w, ya + (yb - ya) * w, li, soil, cc]);
      }
    }
  }
  glow.globalCompositeOperation = 'source-over';
  k.hasGlow = true;
  k.record([[x - r, y + r, 0], [x + r, y - r, 0], [x, y, h], [x + r, y + r, 0]]);
  for (const [px, py, li, soil, cc] of spots) {
    if (soil) {
      if (k.r() > 0.4) continue;
      const t = k.r();
      g.fillStyle = css(lit(t < 0.35 ? [172, 158, 136] : t < 0.7 ? darker(EARTH, 0.28) : lighter(EARTH, 0.16), li));
      g.beginPath();
      g.ellipse(px, py, 1.4 + k.r() * (t < 0.35 ? 3.4 : 4.5), 1.1 + k.r() * (t < 0.35 ? 2 : 1), 0, 0, 7);
      g.fill();
      continue;
    }
    // blades follow the slope: they hang where it is steep
    g.strokeStyle = css(lit(cc, k.r() < 0.55 ? 0.17 : -0.24), 0.8);
    g.lineWidth = 1.4;
    g.beginPath();
    const o = 4 + k.r() * 5;
    for (const a of [-2.4, 0.4, 2.6]) {
      g.moveTo(px + a, py - o * 0.4);
      g.lineTo(px + a * 1.5, py + o * 0.5);
    }
    g.stroke();
    if (k.r() < 0.012) {
      g.fillStyle = css(lit(k.r() < 0.5 ? [250, 226, 124] : [244, 236, 218], li));
      g.beginPath();
      g.arc(px, py, 2.3, 0, 7);
      g.fill();
    }
  }
  // turf hanging over the bare earth
  for (const [xa, ya, xb, yb, cc] of fringe) {
    const m = Math.max(2, Math.round(Math.hypot(xb - xa, yb - ya) / 3.2));
    for (let i = 0; i <= m; i++) {
      const [px, py] = [xa + ((xb - xa) * i) / m, ya + ((yb - ya) * i) / m - 4];
      const o = 9 + k.r() * 17;
      const w = 2.6 + k.r() * 2.4;
      g.fillStyle = css(lit(cc, (k.r() - 0.6) * 0.3));
      g.beginPath();
      g.moveTo(px - w, py);
      g.quadraticCurveTo(px - w * 0.7, py + o * 0.6, px + (k.r() - 0.5) * 4, py + o);
      g.quadraticCurveTo(px + w * 0.8, py + o * 0.5, px + w, py);
      g.fill();
    }
  }
}

/** Thick root creeping down a mound from its top: a = direction. */
function roots(k: Kit, x: number, y: number, r: number, h: number, list: number[], w = 0.17): void {
  for (const a of list) {
    const path = (a0: number, t0: number, bend: number, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => {
      const e = i / n;
      const t = t0 + (1.1 - t0) * Math.sqrt(e);
      const b = a0 + bend * Math.sin(e * 5 + a0 * 3) * (0.4 + e * 0.6);
      return [x + Math.cos(b) * r * t, y + Math.sin(b) * r * t, rise(h, Math.min(0.998, t)) + 0.03];
    });
    limb(k, path(a + 0.14, 0.72, 0.16, 6), w * 0.5, w * 0.35, darker(ROOT, 0.1));
    limb(k, path(a, 0.3, 0.1, 9), w * 0.65, w, ROOT);
    limb(k, path(a - 0.1, 0.8, -0.14, 5), w * 0.55, w * 0.35, lit(ROOT, 0.05));
  }
}

/** The cut front of a mound: arched wall of boards between two crooked posts, round door, round windows. */
function facade(c: Ctx, o: { w: number; h: number; d: number; door: number; win?: boolean }): void {
  const { k, f } = c;
  onFront(k, f, o.d);
  const { g } = k;
  const [hw, h] = [o.w / 2, o.h];
  const arch = (e: number): void => {
    g.beginPath();
    g.moveTo(-hw - e, 0);
    g.lineTo(-hw - e * 0.8, h * 0.38);
    g.bezierCurveTo(-hw * 0.92 - e, h * 0.84 + e * 0.6, -hw * 0.5, h + e, 0, h + e);
    g.bezierCurveTo(hw * 0.5, h + e, hw * 0.92 + e, h * 0.84 + e * 0.6, hw + e * 0.8, h * 0.38);
    g.lineTo(hw + e, 0);
    g.closePath();
  };
  // earth lip, then timber rim
  arch(0.15);
  g.fillStyle = css(lit(darker(EARTH, 0.45), -c.dim));
  g.fill();
  k.glow.save();
  k.glow.setTransform(g.getTransform());
  k.glow.globalCompositeOperation = 'destination-out';
  k.glow.fillRect(-hw, 0, hw * 2, h);
  k.glow.restore();
  arch(0.1);
  const gr = g.createLinearGradient(-hw, h, hw, 0);
  gr.addColorStop(0, css(lit(WOODS[2], 0.12 - c.dim)));
  gr.addColorStop(1, css(lit(WOODS[1], -0.2 - c.dim)));
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = css(darker(WOODS[3], 0.55));
  g.lineWidth = 0.022;
  g.stroke();
  g.save();
  arch(-0.02);
  g.clip();
  g.translate(-hw, 0);
  patchwork(k, hw * 2, h, 0.2);
  g.translate(hw, 0);
  // rubble foot, shadow under the rim
  for (let u = -hw; u < hw; u += 0.2) {
    const s = vary(k, [150, 138, 122], 0.14);
    g.fillStyle = css(darker(s, 0.5));
    g.beginPath();
    g.ellipse(u + 0.1, 0.07, 0.115, 0.115, 0, 0, 7);
    g.fill();
    g.fillStyle = css(s);
    g.beginPath();
    g.ellipse(u + 0.095, 0.08, 0.095, 0.09, 0, 0, 7);
    g.fill();
  }
  if (c.dim) {
    g.fillStyle = `rgba(20,18,46,${c.dim})`;
    g.fillRect(-hw, 0, hw * 2, h);
  }
  arch(-0.02);
  g.strokeStyle = 'rgba(20,12,16,0.5)';
  g.lineWidth = 0.13;
  g.stroke();
  g.restore();
  // iron straps on the rim
  for (const t of [0.12, 0.5, 0.88]) {
    const a = Math.PI * t;
    const [u, v] = [Math.cos(a) * (hw + 0.03), h * 0.42 + Math.sin(a) * (h * 0.58 + 0.03)];
    g.fillStyle = css(lit(RUST, -c.dim));
    g.save();
    g.translate(u, v);
    g.rotate(a);
    g.fillRect(-0.07, -0.05, 0.16, 0.1);
    g.restore();
  }
  if (o.win !== false) for (const q of [-1, 1]) {
    const u = q * (hw + o.door / 2) * 0.5;
    if (hw - o.door / 2 < 0.44) continue;
    const s = Math.min(0.42, (hw - o.door / 2) * 0.62);
    pane(k, u, h * 0.3, s, s, { shape: 'circle', frame: BRASS, bars: 'cross', dim: c.dim, lit: k.r() < 0.92 });
  }
  gateway(k, 0, 0.03, o.door, o.door * 1.12, { shape: 'circle', col: lighter(PAINT[c.v], 0.08), frame: BRASS, kind: 'plank', dim: c.dim, t: 0.09, rgb: TONE.light });
}

/** Drum of patched boards with a hat of tin: the goblin tower. */
function stack(c: Ctx, x: number, y: number, r: number, z: number, h: number, o: { hat?: number; rot?: number; win?: number; belt?: boolean } = {}): void {
  const { k } = c;
  const rot = o.rot ?? Math.PI / 8;
  let n = 0;
  prism(k, x, y, r, 8, z, z + h, r * 1.07, WOODS[0], {
    rot, top: [118, 90, 62],
    paint: (w, hh) => {
      patchwork(k, w, hh, 0.16);
      k.g.fillStyle = css([92, 66, 46]);
      k.g.fillRect(0, hh - 0.09, w, 0.09);
      k.g.fillRect(0, 0, w, 0.08);
      if ((n++ + (o.win ?? 0)) % 2 === 0 && w > 0.42 && hh > 0.7) pane(k, w / 2, hh * 0.36, Math.min(0.4, w * 0.6), Math.min(0.4, w * 0.6), { shape: 'circle', frame: BRASS, bars: 'cross', lit: k.r() < 0.9 });
    },
  });
  if (o.belt) ring(k, x, y, r * 1.02, z + h * 0.16, css(RUST), 0.07);
  if (o.hat) {
    prism(k, x, y, r * 1.34, 8, z + h - 0.05, z + h + o.hat, r * 0.12, TIN[0], { rot, paint: (w, hh) => sheets(k, w, hh) });
    lathe(k, x, y, [[0.05, z + h + o.hat - 0.03], [0.04, z + h + o.hat + 0.3]], RUST);
  }
}

/** Little flag of cloth on a mast. */
function pennon(k: Kit, x: number, y: number, z: number, h: number, col: RGB, s = 0.5): void {
  k.line([x, y, z], [x, y, z + h], css(darker(WOODS[1], 0.2)), 0.05);
  k.facing(x, y, z + h);
  const { g } = k;
  g.fillStyle = css(col);
  g.strokeStyle = css(darker(col, 0.5));
  g.lineWidth = 0.018;
  g.beginPath();
  g.moveTo(0.02, 0);
  g.quadraticCurveTo(s * 0.5, 0.1, s, -0.12);
  g.lineTo(s * 0.72, -0.22);
  g.lineTo(s * 0.92, -0.36);
  g.quadraticCurveTo(s * 0.5, -0.3, 0.02, -0.42);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = css(PAINT[2]);
  g.fillRect(s * 0.26, -0.27, 0.13, 0.13);
}

const HEIGHTS = { home: 1.95, hall: 2.35 };
const spot = (x: number, y: number, r: number, h: number, a: number, t: number): V3 => [x + Math.cos(a) * r * t, y + Math.sin(a) * r * t, rise(h, t) - 0.03];

// ---------------------------------------------------------------- buildings

function lobe(c: Ctx, s: Lobe & { i: number }, kind: 'mound' | 'tower' | 'boiler', big = false): void {
  const { k, v } = c;
  const { x, y, r } = s;
  if (kind === 'boiler') return boiler(c, x, y, r);
  if (kind === 'tower') {
    shade(k, x, y, 0.01, r * 1.4, 0.4);
    const w = r * 0.84;
    stack(c, x, y, w, 0, big ? 2.5 : 1.6, { hat: w * 1.25, win: s.i, belt: true });
    return;
  }
  const h = r * 1.35;
  mound(c, x, y, r, h, TURF[(v + s.i + 1) % 4], null);
  for (const a of [Math.PI * 0.55, Math.PI * 0.1]) {
    const dim = onRound(k, x, y, r * 0.93, a, 0);
    pane(k, 0, h * 0.24, 0.34, 0.34, { shape: 'circle', frame: BRASS, bars: 'cross', dim, lit: k.r() < 0.85 });
  }
  const p = spot(x, y, r, h, Math.PI * 1.3, 0.3);
  if (s.i % 2) pipe(k, ...p, 0.8, 0.11, -1);
  else shroom(k, ...p, 0.6, SHROOM[(v + 2) % 4], 1.6);
}

function boiler(c: Ctx, x: number, y: number, r: number): void {
  const { k } = c;
  shade(k, x, y, 0.01, r * 1.4, 0.4);
  const w = r * 0.86;
  const p: [number, number][] = [[w * 1.06, 0], [w * 1.06, 0.14], [w, 0.18], [w, 1.1], [w * 0.9, 1.34], [w * 0.6, 1.54], [w * 0.3, 1.6]];
  lathe(k, x, y, p, TIN[1], { shine: 0.35, top: darker(TIN[1], 0.4) });
  for (const z of [0.24, 0.66, 1.08]) {
    ring(k, x, y, w * 1.01, z, css(darker(RUST, 0.25)), 0.09);
    k.screen();
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * ((i + 0.5) / 11);
      k.g.fillStyle = css(lighter(BRASS, 0.2));
      k.g.beginPath();
      k.g.arc(k.px(x, y) - Math.cos(a) * w * 67.9, k.py(x, y, z) + Math.sin(a) * w * 34, 2, 0, 7);
      k.g.fill();
    }
  }
  const a = c.f.side === 'S' ? Math.PI * 0.5 : 0;
  onRound(k, x, y, w, a, 0);
  gateway(k, 0, 0.2, w * 1.05, 0.66, { shape: 'round', col: [60, 40, 34], frame: IRONISH, kind: 'veil', rgb: [255, 140, 46], dim: 0 });
  k.lamps.push({ x: x + 0.8, y: y + 0.8, r: 3.4, rgb: [255, 150, 70] });
  const dim = onRound(k, x, y, w, Math.PI * 0.25, 0);
  pane(k, 0, 0.82, 0.26, 0.26, { shape: 'circle', frame: BRASS, bars: 'none', dim, lit: true, rgb: GLOW });
  pipe(k, x - w * 0.3, y - w * 0.3, 1.45, 1.7, 0.19, -1);
  pipe(k, x + w * 0.2, y - w * 0.35, 1.45, 1.1, 0.12, 1, false);
}
const IRONISH: RGB = [98, 88, 82];

function around(c: Ctx, r: number): void {
  const { k, f, v } = c;
  const put = (u: number, d: number, fn: (x: number, y: number) => void): void => {
    const [x, y] = fp(f, u, d);
    if (x > 0.12 && y > 0.12 && x < c.W - 0.05 && y < c.D - 0.05) fn(x, y);
  };
  put(-r - 0.28, -0.25, (x, y) => shroom(k, x, y, 0, 0.62, SHROOM[v], 1.8));
  put(-r - 0.02, -0.08, (x, y) => shroom(k, x, y, 0, 0.34, SHROOM[v]));
  put(r + 0.25, -0.22, (x, y) => shroom(k, x, y, 0, 0.46, SHROOM[(v + 1) % 4]));
}

function home(c: Ctx): void {
  const { k, v, b } = c;
  const L = lobes(c, 1.5);
  const { x, y, r } = L;
  const h = HEIGHTS.home;
  yard(k, [150, 114, 72], 0.5, 0.12);
  const kind = (i: number): 'mound' | 'tower' | 'boiler' => (b.purpose === 'workshop' ? 'boiler' : (v + i) % 2 ? 'tower' : 'mound');
  L.side.filter((s) => s.back).forEach((s) => lobe(c, s, kind(s.i)));
  mound(c, x, y, r, h, TURF[v], -0.16);
  const a0 = c.f.side === 'S' ? [-0.15, 0.62] : [Math.PI * 0.62, 0.95];
  roots(k, x, y, r, h, [a0[0]], 0.15);
  const dim = onRound(k, x, y, r * 0.94, c.f.side === 'S' ? 0.12 : Math.PI * 0.42, 0);
  pane(k, 0, 0.62, 0.4, 0.4, { shape: 'circle', frame: BRASS, bars: 'cross', dim, lit: true });
  if (v === 2) {
    const p = spot(x, y, r, h, Math.PI * 1.25, 0.12);
    stack(c, p[0], p[1], 0.52, p[2] - 0.05, 0.75, { hat: 0.62, belt: true });
    pipe(k, p[0] + 0.5, p[1] - 0.6, p[2] - 0.12, 0.9, 0.11);
  } else {
    pipe(k, ...spot(x, y, r, h, Math.PI * 1.25, 0.35), 1.15, 0.14, v % 2 ? -1 : 1);
    shroom(k, ...spot(x, y, r, h, v % 2 ? -0.5 : 2.1, 0.45), 0.55, SHROOM[(v + 1) % 4], 1.6);
    if (v === 3) pennon(k, ...spot(x, y, r, h, 0.6, 0.2), 1.1, PAINT[1]);
  }
  facade(c, { w: r * 1.42, h: 1.52, d: -0.1, door: 0.98 });
  hang(k, ...fp(c.f, c.f.side === 'S' ? -0.74 : 0.74, 0.1), 1.42, 0.1, TONE.light, BRASS, 1.05, 2.2);
  L.side.filter((s) => !s.back).forEach((s) => lobe(c, s, kind(s.i)));
  around(c, r);
  sign(c, 0, 1.52, 0.23, 0.02);
  dress(c, { gap: 1.0 });
}

function hall(c: Ctx): void {
  const { k, v, b } = c;
  const p = b.purpose;
  const L = lobes(c, 2.2);
  const { x, y, r } = L;
  const h = HEIGHTS.hall;
  yard(k, [150, 114, 72], 0.5, 0.1);
  const side = (s: Lobe & { i: number }): void => {
    if (p === 'training') return pitYard(c, s);
    if (p === 'forge_hall') return lobe(c, s, 'boiler');
    lobe(c, s, p === 'barracks' || p === 'guild' || (p === 'townhall' && s.i % 2 === 0) || p === 'library' ? 'tower' : 'mound', p !== 'library');
  };
  L.side.filter((s) => s.back).forEach(side);
  mound(c, x, y, r, h, TURF[v], -0.2);
  roots(k, x, y, r, h, c.f.side === 'S' ? [-0.25] : [Math.PI * 0.68], 0.2);
  const dim = onRound(k, x, y, r * 0.95, c.f.side === 'S' ? 0.14 : Math.PI * 0.4, 0);
  pane(k, 0, 0.62, 0.46, 0.46, { shape: 'circle', frame: BRASS, bars: 'spokes', dim, lit: true });
  const top = spot(x, y, r, h, Math.PI * 1.25, 0.1);
  if (p === 'storage') {
    pipe(k, ...spot(x, y, r, h, Math.PI * 1.2, 0.4), 0.9, 0.13, -1, false);
    for (const [a, t, s] of [[0.2, 0.3, 0.75], [2.5, 0.42, 0.5], [0.9, 0.12, 0.4]]) shroom(k, ...spot(x, y, r, h, a, t), s, SHROOM[(v + 1) % 4], s > 0.6 ? 2 : 0);
  } else if (p === 'inn') {
    // a mushroom as big as a house on the roof, room inside its stalk
    pipe(k, ...spot(x, y, r, h, Math.PI * 1.2, 0.55), 1.4, 0.15, -1);
    greatShroom(c, top[0], top[1], top[2] - 0.05, 1.3, 1.25, SHROOM[0]);
  } else if (p === 'theatre') {
    // horn of a gramophone as big as the hall
    lathe(k, top[0], top[1], [[0.6, top[2] - 0.1], [0.5, top[2] + 0.3], [0.32, top[2] + 0.45]], WOODS[1], { top: darker(WOODS[1], 0.3) });
    limb(k, [[top[0], top[1], top[2] + 0.4], [top[0] - 0.3, top[1] - 0.3, top[2] + 0.9], [top[0] - 0.05, top[1] - 0.05, top[2] + 1.35], [top[0] + 0.3, top[1] + 0.3, top[2] + 1.45]], 0.16, 0.34, BRASS);
    horn(k, top[0] + 0.42, top[1] + 0.42, top[2] + 1.5, 0.95);
  } else if (p !== 'forge_hall' && p !== 'training') {
    const w = p === 'library' ? 0.72 : 0.86;
    stack(c, top[0], top[1], w, top[2] - 0.12, p === 'library' ? 1.5 : 1.15, { hat: w * 1.1, belt: true });
    if (p === 'library') {
      // spyglass on the tower's shoulder
      const z = top[2] + 1.0;
      const Q = (t: number): V3 => [top[0] + 0.4 + t, top[1] - 0.4 - t, z + t * 0.75];
      limb(k, [Q(0.35), [Q(0.35)[0], Q(0.35)[1], z - 0.3], [Q(0.1)[0], Q(0.1)[1], z - 0.75]], 0.09, 0.09, WOODS[1]);
      for (const [a, b, w, m] of [[-0.05, 0.4, 0.17, RUST], [0.36, 0.72, 0.23, BRASS], [0.68, 1.02, 0.3, RUST], [0.98, 1.08, 0.36, BRASS]] as const) limb(k, [Q(a), Q((a + b) / 2), Q(b)], w, w, m);
    } else pipe(k, top[0] + 0.75, top[1] - 0.95, rise(h, 0.6) - 0.1, 1.5, 0.14);
    if (p === 'barracks' || p === 'guild') pennon(k, top[0], top[1], top[2] + 1.15 + w * 1.1, 0.75, PAINT[p === 'guild' ? 0 : 3], 0.6);
  } else {
    pipe(k, ...spot(x, y, r, h, Math.PI * 1.3, 0.3), 1.5, 0.17, -1);
    pipe(k, ...spot(x, y, r, h, -0.6, 0.35), 1.05, 0.13, 1, false);
    k.facing(...spot(x, y, r, h, 0.8, 0.25));
    gear(k, 0, 0.42, 0.62, RUST, 12);
    gear(k, 0.72, 0.18, 0.34, BRASS, 9);
  }
  facade(c, { w: r * 1.44, h: 1.86, d: -0.12, door: 1.2 });
  L.side.filter((s) => !s.back).forEach(side);
  around(c, r);
  sign(c, 0, 1.88, 0.28, 0.02);
  dress(c, { gap: 1.2, d: 0.35, poles: true });
}

/** Brass horn opening toward the viewer. */
function horn(k: Kit, x: number, y: number, z: number, s: number): void {
  k.facing(x, y, z);
  const { g } = k;
  k.glow.save();
  k.glow.setTransform(g.getTransform());
  k.glow.globalCompositeOperation = 'destination-out';
  k.glow.beginPath();
  k.glow.arc(0, 0, s, 0, 7);
  k.glow.fill();
  k.glow.restore();
  const petals = (r: number): void => {
    g.beginPath();
    for (let i = 0; i <= 80; i++) {
      const a = (i / 80) * Math.PI * 2;
      const q = r * (0.94 + 0.06 * Math.abs(Math.cos(a * 4)));
      g.lineTo(Math.cos(a) * q * 0.94, Math.sin(a) * q);
    }
    g.closePath();
  };
  petals(s * 1.03);
  g.fillStyle = css(darker(BRASS, 0.6));
  g.fill();
  petals(s);
  const gr = g.createRadialGradient(-0.05 * s, 0.05 * s, s * 0.06, 0, 0, s);
  gr.addColorStop(0, css([46, 26, 22]));
  gr.addColorStop(0.24, css(darker(BRASS, 0.55)));
  gr.addColorStop(0.7, css(BRASS));
  gr.addColorStop(0.93, css(lighter(BRASS, 0.45)));
  gr.addColorStop(1, css(darker(BRASS, 0.2)));
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = css(darker(BRASS, 0.5), 0.6);
  g.lineWidth = 0.02;
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.cos(a) * s * 0.2, Math.sin(a) * s * 0.2);
    g.lineTo(Math.cos(a) * s * 0.9, Math.sin(a) * s * 0.94);
    g.stroke();
  }
  k.record([[x - s, y + s, z + s], [x + s, y - s, z + s]]);
}

/** Mushroom with a room in its stalk, lights under the cap. */
function greatShroom(c: Ctx, x: number, y: number, z: number, h: number, r: number, col: RGB, light = 3.4): void {
  const { k } = c;
  const s = r * 0.46;
  const p: [number, number][] = [[s * 1.5, z], [s * 1.16, z + h * 0.18], [s, z + h * 0.45], [s * 0.94, z + h * 0.8], [s * 1.2, z + h]];
  lathe(k, x, y, p, [226, 206, 168]);
  bark(k, x, y, p, [208, 186, 146], 0.6);
  for (const a of [Math.PI * 0.62, Math.PI * 0.12]) {
    const dim = onRound(k, x, y, s * 0.98, a, z);
    pane(k, 0, h * 0.36, Math.min(0.42, s * 0.7), Math.min(0.42, s * 0.7), { shape: 'circle', frame: BRASS, bars: 'cross', dim, lit: true });
  }
  const zc = z + h * 0.94;
  // gills in shadow, then the cap with a rolled edge
  lathe(k, x, y, [[s * 1.1, zc - 0.1], [r * 0.93, zc + 0.02], [r * 0.96, zc + 0.06]], [196, 150, 110]);
  lathe(k, x, y, capOf(r, zc, r * 0.8), col, { shine: 0.3 });
  dots(k, x, y, r, zc, r * 0.8, 12, 5 + r * 6, col, light > 0);
  if (light) {
    halo(k, x, y, zc + r * 0.3, r * 1.2, GLOW, 0.4);
    k.lamps.push({ x: x + 0.3, y: y + 0.3, r: light, rgb: GLOW });
  }
  for (const a of [Math.PI * 0.86, Math.PI * 0.5, 0, -Math.PI * 0.3]) hang(k, x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95, zc + 0.06, 0.3, TONE.light, BRASS, 0.9, 0);
}

function pitYard(c: Ctx, s: Lobe): void {
  const { k } = c;
  const { x, y, r } = s;
  shade(k, x, y, 0.01, r * 1.15, 0.3);
  k.flat(0.02);
  k.g.fillStyle = css([196, 156, 104]);
  k.g.beginPath();
  k.g.arc(x, y, r * 0.98, 0, 7);
  k.g.fill();
  const post = (a: number): void => limb(k, [[x + Math.cos(a) * r, y + Math.sin(a) * r, 0], [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.3], [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.55]], 0.11, 0.08, WOODS[1]);
  for (let i = 0; i < 12; i++) if (Math.cos((i / 12) * Math.PI * 2 - Math.PI / 4) < 0) post((i / 12) * Math.PI * 2);
  // straw boar on a barrel, struck by a swinging log
  keg(k, x - 0.12, y - 0.12, WOODS[0], IRONISH, 1.5);
  limb(k, [[x - 0.5, y + 0.3, 0.85], [x - 0.1, y - 0.1, 0.95], [x + 0.35, y - 0.55, 0.85]], 0.3, 0.38, [214, 178, 104]);
  k.facing(x - 0.4, y + 0.2, 0.9);
  plaque(k, 0, 0, 0.17, 'shield', 'round', PAINT[3], [240, 226, 190], 0);
  for (let i = 0; i < 12; i++) if (Math.cos((i / 12) * Math.PI * 2 - Math.PI / 4) >= 0) post((i / 12) * Math.PI * 2);
}

function market(c: Ctx): void {
  const { k, f } = c;
  yard(k, [166, 126, 82], 0.7, 0.1);
  fair(c, (x, y, w, d, i) => {
    if (i % 2 === 0) {
      // a mushroom cap for a roof
      lathe(k, x, y - d * 0.3, [[0.1, 0.66], [0.08, 0.8], [0.09, 1.5]], [226, 206, 168]);
      const r = 0.92;
      lathe(k, x, y, capOf(r, 1.34, 0.6), SHROOM[(i / 2) % 4], { shine: 0.3 });
      dots(k, x, y, r, 1.34, 0.6, 11, 8, SHROOM[(i / 2) % 4], false);
      return;
    }
    // tin and cloth on crooked poles
    const [x0, x1, y0, y1] = [x - w / 2, x + w / 2, y - d / 2, y + d / 2];
    for (const [a, b, z] of [[x1, y0, 1.75], [x0, y1, 1.3], [x1, y1, 1.36]]) limb(k, [[a, b, 0], [a + 0.03, b - 0.03, z / 2], [a, b, z]], 0.09, 0.06, WOODS[1]);
    k.face([[x0 - 0.1, y1 + 0.12, 1.26], [x1 + 0.1, y1 + 0.12, 1.32], [x1 + 0.1, y0 - 0.05, 1.8], [x0 - 0.1, y0 - 0.05, 1.72]], (ww, h) => {
      sheets(k, ww, h);
      k.g.fillStyle = css(PAINT[i % 4]);
      k.g.fillRect(ww * 0.12, 0, ww * 0.3, h);
      k.g.strokeStyle = css(lighter(PAINT[i % 4], 0.5));
      k.g.setLineDash([0.05, 0.04]);
      k.g.lineWidth = 0.018;
      k.g.strokeRect(ww * 0.12 + 0.03, 0.03, ww * 0.3 - 0.06, h - 0.06);
      k.g.setLineDash([]);
    });
    k.line([x0 - 0.1, y1 + 0.12, 1.25], [x1 + 0.1, y1 + 0.12, 1.31], css(darker(WOODS[3], 0.4)), 0.05);
  }, (x, y) => {
    // scrap heap with a crane
    shade(k, x, y, 0.02, 0.95, 0.35);
    lathe(k, x, y, [[0.78, 0.02], [0.62, 0.2], [0.4, 0.42], [0.18, 0.55], [0, 0.58]], [112, 92, 74]);
    k.facing(x - 0.25, y + 0.25, 0.3);
    gear(k, 0, 0.12, 0.34, RUST, 10);
    k.facing(x + 0.4, y - 0.05, 0.16);
    gear(k, 0, 0.12, 0.25, BRASS, 9);
    keg(k, x + 0.18, y + 0.5, TIN[1], IRONISH, 1);
    limb(k, [[x, y, 0.4], [x, y, 1.3], [x, y, 2.3]], 0.16, 0.12, WOODS[1]);
    limb(k, [[x + 0.1, y - 0.1, 2.0], [x - 0.5, y + 0.5, 2.5], [x - 1, y + 1, 2.75]], 0.12, 0.08, WOODS[0]);
    k.line([x - 1, y + 1, 2.72], [x - 1, y + 1, 1.95], css([60, 50, 44]), 0.025);
    hang(k, x - 1, y + 1, 1.98, 0.05, TONE.light, BRASS, 1.6, 3);
    pennon(k, x, y, 2.3, 0.7, PAINT[0], 0.55);
  });
  for (const q of f.side === 'S' ? [-1, 1] : [1, -1]) {
    const [x, y] = fp(f, q * 0.95, -0.05);
    limb(k, [[x, y, 0], [x + 0.04, y - 0.04, 1], [x, y, 2.1]], 0.17, 0.13, WOODS[1]);
    hang(k, x, y, 1.75, 0.06, TONE.light, BRASS, 1.1, 2.2);
  }
  onFront(k, f, -0.02);
  k.g.save();
  k.g.translate(-1.15, 1.84);
  k.g.rotate(0.035);
  patchwork(k, 2.3, 0.34, 0.1);
  k.g.restore();
  gear(k, -1.05, 1.98, 0.26, RUST, 9, c.dim);
  sign(c, 0, 1.98, 0.26, 0.04);
  dress(c, { gap: 1.35 });
}

/** Temple: the mother mushroom over a mound held by roots, small ones around it. */
function temple(c: Ctx): void {
  const { k, f } = c;
  const L = lobes(c, 2.7, 0.4);
  const { x, y, r } = L;
  const h = 1.9;
  yard(k, [140, 108, 70], 0.55, 0.08);
  L.side.filter((s) => s.back).forEach((s) => {
    mound(c, s.x, s.y, s.r, s.r * 1.1, TURF[2], null);
    greatShroom(c, s.x, s.y, s.r * 1.1 - 0.12, 0.8, s.r * 0.9, SHROOM[2], 2.4);
  });
  mound(c, x, y, r, h, TURF[2], -0.2);
  roots(k, x, y, r, h, f.side === 'S' ? [-0.7, -0.2, 0.25] : [Math.PI * 0.85, Math.PI * 0.62, Math.PI * 0.42], 0.26);
  greatShroom(c, x - 0.2, y - 0.2, h - 0.12, 1.9, 2.1, SHROOM[2], 5);
  // a second, smaller cap growing from the same foot
  const q = spot(x, y, r, h, f.side === 'S' ? -0.35 : Math.PI * 0.8, 0.62);
  greatShroom(c, q[0], q[1], q[2], 0.75, 0.72, SHROOM[1], 2);
  facade(c, { w: Math.min(3.2, r * 1.3), h: 1.86, d: -0.12, door: 1.24 });
  L.side.filter((s) => !s.back).forEach((s) => {
    mound(c, s.x, s.y, s.r, s.r * 1.1, TURF[2], null);
    greatShroom(c, s.x, s.y, s.r * 1.1 - 0.12, 0.8, s.r * 0.9, SHROOM[2], 2.4);
  });
  onFront(k, f, 0.02);
  plaque(k, 0, 1.9, 0.3, 'sun', 'round', TONE.cloth, BRASS, c.dim * 0.5);
  for (const u of f.side === 'S' ? [-1.95, 1.95] : [1.95, -1.95]) brazier(k, ...fp(f, u, 0), 0, RUST, GLOW, 1.3, 2.8);
  around(c, r);
}

/** Palace of the scrap king: a hill with a leaning tower of tubs, tin and boards, pipes on every side and a crown on top. */
function palace(c: Ctx): void {
  const { k, f } = c;
  const L = lobes(c, 3.1, 0.34);
  const { x, y, r } = L;
  const h = 2.3;
  yard(k, [150, 114, 72], 0.6, 0.08);
  const side = (s: Lobe & { i: number }): void => {
    if (s.i % 2) {
      mound(c, s.x, s.y, s.r, 1.3, TURF[1], null);
      stack(c, s.x, s.y, s.r * 0.6, 1.16, 1.7, { hat: s.r * 0.8, belt: true, win: 1 });
      pennon(k, s.x, s.y, 2.8 + s.r * 0.8, 0.8, PAINT[0], 0.6);
    } else boiler(c, s.x, s.y, Math.min(1.35, s.r));
  };
  L.side.filter((s) => s.back).forEach(side);
  mound(c, x, y, r, h, TURF[0], -0.2);
  roots(k, x, y, r, h, f.side === 'S' ? [-0.45, 0.1] : [Math.PI * 0.72, Math.PI * 0.45], 0.26);
  const P = (u: number, d: number): [number, number] => [x - 0.35 + (u + d) * 0.71, y - 0.35 + (d - u) * 0.71];
  pipe(k, ...P(-1.35, 0.1), rise(h, 0.55) - 0.1, 3.1, 0.24, -1);
  pipe(k, ...P(1.3, -0.4), rise(h, 0.55) - 0.1, 4.1, 0.2, 1);
  const z = h - 0.14;
  const A = P(0, 0);
  const B = P(0.16, 0);
  const C = P(-0.08, 0);
  stack(c, ...A, 1.32, z, 1.5, { rot: 0.2, belt: true });
  balcony(k, ...A, 1.62, z + 1.5);
  stack(c, ...B, 1.04, z + 1.6, 1.35, { rot: 0.5, win: 1 });
  // the great clockwork on the tower's face
  k.facing(B[0] + 0.78, B[1] + 0.78, z + 1.62);
  gear(k, -0.12, 0.82, 0.62, RUST, 13);
  gear(k, 0.62, 0.36, 0.36, BRASS, 10);
  balcony(k, ...B, 1.28, z + 2.95);
  stack(c, ...C, 0.78, z + 3.05, 1.0, { rot: 0.1, win: 0 });
  crown(k, ...C, 0.98, z + 4.0);
  for (const [u, d] of [[-0.95, 0.7], [1, 0.62]]) {
    const q = P(u, d);
    hang(k, q[0], q[1], z + 1.5, 0.2, TONE.light, BRASS, 1.4, 3);
  }
  facade(c, { w: 3.5, h: 2.25, d: -0.1, door: 1.42 });
  onFront(k, f, 0.0);
  plaque(k, 0, 2.28, 0.33, 'crown', 'round', PAINT[3], BRASS, c.dim * 0.5);
  L.side.filter((s) => !s.back).forEach(side);
  for (const u of f.side === 'S' ? [-1.95, 1.95] : [1.95, -1.95]) {
    const [a, b] = fp(f, u, 0.05);
    k.line([a, b, 0], [a, b, 2.5], css(darker(WOODS[1], 0.2)), 0.08);
    onFront(k, f, 0.08);
    cloth(k, u, 2.35, 0.56, 1.4, TONE.cloth, BRASS, 'gear', 'fork', c.dim);
  }
  for (const u of f.side === 'S' ? [-1.35, 1.35] : [1.35, -1.35]) brazier(k, ...fp(f, u, 0.1), 0, RUST, TONE.fire, 1.2, 3);
  around(c, r);
}

/** Walkway of planks with a rope rail around a tower. */
function balcony(k: Kit, x: number, y: number, r: number, z: number): void {
  prism(k, x, y, r, 8, z, z + 0.1, r, WOODS[1], { rot: 0.3, top: [150, 112, 72] });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    if (Math.cos(a - Math.PI / 4) < -0.75) continue;
    const [px, py] = [x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95];
    if (Math.cos(a - Math.PI / 4) < 0.2) k.line([px, py, z + 0.1], [px, py, z + 0.36], css(WOODS[3]), 0.05);
  }
}

/** Crown hammered from tin sheets, a fire burning in it. */
function crown(k: Kit, x: number, y: number, r: number, z: number): void {
  lathe(k, x, y, [[r * 0.86, z], [r, z + 0.12], [r * 1.04, z + 0.42]], BRASS, { shine: 0.4, top: [70, 44, 34] });
  const spike = (a: number): void => {
    const [cx, cy] = [Math.cos(a), Math.sin(a)];
    const w = 0.3;
    const at = (s: number, q: number, zz: number): V3 => [x + (cx * q - cy * s) * r, y + (cy * q + cx * s) * r, z + zz];
    const back = Math.cos(a - Math.PI / 4) < 0;
    const col = lit(BRASS, back ? -0.35 : 0.14 - 0.4 * Math.max(0, cx - cy) * 0.7);
    k.poly([at(-w, 1.02, 0.4), at(w, 1.02, 0.4), at(0, 1.2, 1.12)], css(darker(BRASS, 0.6)));
    k.poly([at(-w * 0.88, 1.02, 0.4), at(w * 0.88, 1.02, 0.4), at(0, 1.19, 1.05)], css(col));
    const t = at(0, 1.2, 1.1);
    k.screen();
    k.g.fillStyle = css(PAINT[3]);
    k.g.beginPath();
    k.g.arc(k.px(t[0], t[1]), k.py(...t), 6.5, 0, 7);
    k.g.fill();
    k.g.fillStyle = css(lighter(PAINT[3], 0.6));
    k.g.beginPath();
    k.g.arc(k.px(t[0], t[1]) - 2, k.py(...t) - 2, 2, 0, 7);
    k.g.fill();
  };
  const all = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 + 0.15);
  const depth = (a: number): number => Math.cos(a - Math.PI / 4);
  all.filter((a) => depth(a) < 0).forEach(spike);
  flame(k, x, y, z + 0.3, 1, TONE.fire, 5);
  all.filter((a) => depth(a) >= 0).sort((a, b) => depth(a) - depth(b)).forEach(spike);
  ring(k, x, y, r * 1.01, z + 0.16, css(RUST), 0.07);
  ring(k, x, y, r * 1.05, z + 0.38, css(lighter(BRASS, 0.3)), 0.05);
}

function pit(c: Ctx): void {
  const { k, f } = c;
  arena(c, {
    h: 1.55, sand: [198, 158, 104],
    wallPaint: (w, h) => {
      patchwork(k, w, h, 0.4);
      k.g.fillStyle = css(darker(WOODS[3], 0.2));
      k.g.fillRect(0, h - 0.1, w, 0.1);
      k.g.fillRect(-0.03, 0, 0.08, h);
    },
    post: (x, y, z, i) => {
      if (i % 8 === 0) {
        limb(k, [[x, y, z - 0.1], [x + 0.03, y - 0.03, z + 0.5], [x, y, z + 1]], 0.15, 0.11, WOODS[1]);
        hang(k, x, y, z + 1.02, 0.02, TONE.light, BRASS, 1.5, 2.6);
      } else if (i % 8 === 4) pennon(k, x, y, z, 1.25, PAINT[(i / 4) % 4], 0.6);
      else shroom(k, x, y, z - 0.03, 0.5, SHROOM[i % 4]);
    },
    gate: () => {
      facade(c, { w: 2.3, h: 1.95, d: 0.02, door: 1.24, win: false });
      gear(k, -0.98, 1.72, 0.4, RUST, 11, c.dim);
      gear(k, 0.98, 1.72, 0.4, BRASS, 11, c.dim);
      plaque(k, 0, 1.98, 0.28, 'swords', 'round', PAINT[3], BRASS, c.dim);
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
export const HEIGHT = { palace: 9.8, temple: 6.8, arena: 4, hall: 6.4, home: 4.4 };
