/**
 * Brushes shared by the plant and stone painters (flora.ts, floraLayers.ts, floraProps.ts): leaf crowns, trunks, branches, faceted
 * stones, crystals. Light comes from the upper left. All sizes in the units of the caller (flora: 1/100 view unit, foot at 0,0, y down).
 */
import { blade, css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB } from '../zonePalette';

export type G = CanvasRenderingContext2D;
export type R = () => number;

export interface Leaf {
  deep: RGB;
  mid: RGB;
  light: RGB;
  hi: RGB;
}
export const leaf = (mid: RGB, warm: RGB = [236, 226, 110]): Leaf => ({ deep: darker(mid, 0.56), mid, light: lighter(mixRgb(mid, warm, 0.2), 0.1), hi: lighter(mixRgb(mid, warm, 0.42), 0.26) });
export function ramp(l: Leaf, t: number): RGB {
  if (t <= 0) return l.deep;
  if (t < 0.45) return mixRgb(l.deep, l.mid, t / 0.45);
  if (t < 0.8) return mixRgb(l.mid, l.light, (t - 0.45) / 0.35);
  return mixRgb(l.light, l.hi, Math.min(1, (t - 0.8) / 0.25));
}

export type Blob = [x: number, y: number, r: number];

/** A crown of leaves: round masses from back to front, each built from leaf dabs shaded like a ball. */
export function crown(g: G, r: R, l: Leaf, blobs: Blob[], size: number, density = 1): void {
  let top = 1e9;
  let bottom = -1e9;
  for (const [, y, q] of blobs) {
    top = Math.min(top, y - q);
    bottom = Math.max(bottom, y + q);
  }
  for (const [bx, by, q] of blobs) {
    // dark core, ragged edge
    g.fillStyle = css(l.deep);
    g.beginPath();
    g.ellipse(bx, by, q * 0.94, q * 0.86, 0, 0, Math.PI * 2);
    g.fill();
    const n = Math.round(((q * q) / (size * size)) * 5.2 * density);
    const dabs: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 1.02;
      const nx = Math.cos(a) * d;
      const ny = Math.sin(a) * d;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const y = by + ny * q * 0.92;
      const t = 0.3 + (-nx * 0.42 - ny * 0.56 + nz * 0.24) * 0.62 + (1 - (y - top) / (bottom - top)) * 0.26 - 0.08 + (r() - 0.5) * 0.26;
      dabs.push([bx + nx * q, y, t]);
    }
    dabs.sort((a, b) => a[2] - b[2]);
    for (const [x, y, t] of dabs) {
      const s = size * (0.7 + r() * 0.6);
      const a = r() * Math.PI;
      g.fillStyle = css(ramp(l, t));
      g.beginPath();
      g.ellipse(x, y, s, s * 0.55, a, 0, Math.PI * 2);
      g.ellipse(x + Math.cos(a + 1.2) * s * 0.7, y + Math.sin(a + 1.2) * s * 0.6, s * 0.75, s * 0.42, a + 0.9, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Trunk from the ground up to h, with roots; col = bark. Returns nothing: the crown covers its top. */
export function trunk(g: G, r: R, h: number, w: number, bend: number, col: RGB, birch = false): void {
  const pts = (k: number): [number, number] => [bend * k * k, -h * k];
  const side = (s: number): void => {
    for (let i = 0; i <= 8; i++) {
      const k = s > 0 ? i / 8 : 1 - i / 8;
      const [x, y] = pts(k);
      const ww = w * (1 - k * 0.45) + (k < 0.12 ? (0.12 - k) * w * 5 : 0);
      g.lineTo(x + (s > 0 ? -ww : ww), y + (k < 0.01 ? 2 : 0));
    }
  };
  g.save();
  g.beginPath();
  side(1);
  side(-1);
  g.closePath();
  const gr = g.createLinearGradient(-w * 1.2, 0, w * 1.5 + bend * 0.4, 0);
  gr.addColorStop(0, css(lighter(col, 0.16)));
  gr.addColorStop(0.35, css(col));
  gr.addColorStop(1, css(darker(col, 0.62)));
  g.fillStyle = gr;
  g.fill();
  g.clip();
  for (let i = 0; i < h * w * 0.1; i++) {
    const k = r();
    const [x, y] = pts(k);
    const ox = (r() * 2 - 1) * w;
    if (birch) {
      g.fillStyle = 'rgba(40,36,40,0.7)';
      if (r() < 0.45) g.fillRect(x + ox - 2, y, 3 + r() * 4, 1.4);
      continue;
    }
    g.strokeStyle = css(r() < 0.6 ? darker(col, 0.6) : lighter(col, 0.24), 0.5);
    g.lineWidth = 0.8 + r();
    g.beginPath();
    g.moveTo(x + ox, y);
    g.lineTo(x + ox * 0.9 + (r() - 0.5) * 2, y - 5 - r() * 9);
    g.stroke();
  }
  // shade under the crown
  const top = g.createLinearGradient(0, -h, 0, -h * 0.45);
  top.addColorStop(0, 'rgba(14,16,34,0.62)');
  top.addColorStop(1, 'rgba(14,16,34,0)');
  g.fillStyle = top;
  g.fillRect(-w * 3 - Math.abs(bend), -h, w * 6 + Math.abs(bend) * 2, h * 0.6);
  g.restore();
}

/** Grass around the foot so nothing stands on a hard line. */
export function foot(g: G, r: R, w: number, col: RGB, n = 9): void {
  for (let i = 0; i < n; i++) {
    g.fillStyle = css(r() < 0.5 ? darker(col, 0.28) : lighter(col, 0.06));
    blade(g, (r() * 2 - 1) * w, 3 + r() * 3, 5 + r() * 6, (r() - 0.5) * 6, 1.8);
  }
}

/** Bare branches, recursive. */
export function branch(g: G, r: R, x: number, y: number, a: number, len: number, w: number, col: RGB, depth: number, tips?: [number, number][]): void {
  const bx = x + Math.cos(a) * len;
  const by = y + Math.sin(a) * len;
  const mx = (x + bx) / 2 + (r() - 0.5) * len * 0.25;
  const my = (y + by) / 2 + (r() - 0.5) * len * 0.25;
  for (const [dx, c, k] of [[0, darker(col, 0.4), 1], [-w * 0.2, lighter(col, 0.1), 0.45]] as [number, RGB, number][]) {
    g.strokeStyle = css(c);
    g.lineWidth = w * k;
    g.beginPath();
    g.moveTo(x + dx, y);
    g.quadraticCurveTo(mx + dx, my, bx + dx * 0.6, by);
    g.stroke();
  }
  if (!depth) {
    tips?.push([bx, by]);
    return;
  }
  const n = 2 + (r() < 0.4 ? 1 : 0);
  for (let i = 0; i < n; i++) branch(g, r, bx, by, a + (i - (n - 1) / 2) * (0.75 + r() * 0.3) + (r() - 0.5) * 0.3, len * (0.62 + r() * 0.18), w * 0.6, col, depth - 1, tips);
}

export type V3 = [number, number, number];

/** A convex-ish solid from rings of points, flat shaded. x right, y toward the viewer, z up; drawn as (x, y/2 − z). */
export function facets(g: G, rings: V3[][], col: RGB, opt: { top?: RGB; gloss?: number; alpha?: number } = {}): void {
  const quads: { p: V3[]; d: number }[] = [];
  const n = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      const p = [rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]];
      quads.push({ p, d: p.reduce((s, q) => s + q[1] + q[2] * 0.5, 0) });
    }
  }
  const last = rings[rings.length - 1];
  quads.push({ p: last, d: 1e6 });
  quads.sort((a, b) => a.d - b.d);
  for (const { p } of quads) {
    const c = p[2 % p.length];
    const ux = p[1][0] - p[0][0];
    const uy = p[1][1] - p[0][1];
    const uz = p[1][2] - p[0][2];
    const vx = c[0] - p[0][0];
    const vy = c[1] - p[0][1];
    const vz = c[2] - p[0][2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    // rings run counter-clockwise seen from above, so normals point outward; skip what faces away
    if (ny + nz * 0.9 < -0.02) continue;
    const t = -nx * 0.55 + nz * 0.62 + ny * 0.3;
    const base = opt.top && nz > 0.72 ? opt.top : col;
    let f = t > 0.42 ? lighter(base, Math.min(0.55, (t - 0.42) * 0.8)) : darker(base, Math.min(0.62, (0.42 - t) * 0.78));
    if (opt.gloss && t > 0.7) f = lighter(f, opt.gloss);
    g.beginPath();
    for (const q of p) g.lineTo(q[0], q[1] / 2 - q[2]);
    g.closePath();
    g.fillStyle = css(f, opt.alpha ?? 1);
    g.fill();
    g.strokeStyle = css(f, opt.alpha ?? 1);
    g.lineWidth = 0.8;
    g.stroke();
  }
}

export function rockRings(r: R, x: number, y: number, w: number, h: number, n = 8): V3[][] {
  const rot = r() * 6;
  const jit = Array.from({ length: n }, () => 0.84 + r() * 0.3);
  const ring = (k: number, z: number, wob: number): V3[] =>
    jit.map((j, i) => {
      const a = rot + (i / n) * Math.PI * 2;
      const q = w * k * j * (1 + (r() - 0.5) * wob);
      return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86, z * (1 + (r() - 0.5) * wob)];
    });
  return [ring(0.94, 0, 0), ring(1.02, h * 0.3, 0.16), ring(0.82, h * 0.72, 0.2), ring(0.46, h, 0.16)];
}

/** A pointed crystal leaning by (dx) with its foot at (x, y). */
export function crystal(g: G, x: number, y: number, w: number, h: number, dx: number, col: RGB): void {
  const ring = (k: number, z: number, ox: number): V3[] => Array.from({ length: 6 }, (_, i) => {
    const a = 0.35 + (i / 6) * Math.PI * 2;
    return [x + ox + Math.cos(a) * w * k, y + Math.sin(a) * w * k, z];
  });
  facets(g, [ring(0.82, 0, 0), ring(1, h * 0.64, dx * 0.64), ring(0.06, h, dx)], col, { gloss: 0.35 });
  g.strokeStyle = css(lighter(col, 0.75), 0.8);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - w * 0.36, y / 2 - h * 0.06);
  g.lineTo(x - w * 0.42 + dx * 0.64, y / 2 - h * 0.6);
  g.stroke();
}

// ---------------------------------------------------------------- shapes of the layer plants (floraLayers.ts, floraProps.ts)

export type P2 = [x: number, y: number];

/** Points of a quadratic curve a → c pulled toward b. */
export function bez(a: P2, b: P2, c: P2, n = 12): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
  }
  return out;
}

/** A round stem along points, width w0 → w1, lit from the upper left. */
export function tube(g: G, pts: P2[], w0: number, w1: number, col: RGB, hi = 0.24): void {
  const n = pts.length - 1;
  for (const [k, off, c] of [[1, 0, darker(col, 0.55)], [0.74, -0.11, col], [0.3, -0.24, lighter(col, hi)]] as [number, number, RGB][]) {
    g.strokeStyle = css(c);
    for (let i = 0; i < n; i++) {
      const w = w0 + ((w1 - w0) * i) / n;
      g.lineWidth = Math.max(0.5, w * k);
      g.beginPath();
      g.moveTo(pts[i][0] + off * w, pts[i][1] + off * w * 0.5);
      g.lineTo(pts[i + 1][0] + off * w, pts[i + 1][1] + off * w * 0.5);
      g.stroke();
    }
  }
}

/** Soft light spot. */
export function halo(g: G, x: number, y: number, q: number, rgb: RGB, a = 0.6): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, q);
  gr.addColorStop(0, css(rgb, a));
  gr.addColorStop(0.4, css(rgb, a * 0.4));
  gr.addColorStop(1, css(rgb, 0));
  g.fillStyle = gr;
  g.fillRect(x - q, y - q, q * 2, q * 2);
}

/** A small glowing bead with its light around it. */
export function bead(g: G, x: number, y: number, q: number, rgb: RGB): void {
  halo(g, x, y, q * 3.4, rgb, 0.5);
  g.fillStyle = css(rgb);
  g.beginPath();
  g.arc(x, y, q, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css(lighter(rgb, 0.8));
  g.beginPath();
  g.arc(x - q * 0.25, y - q * 0.3, q * 0.5, 0, Math.PI * 2);
  g.fill();
}

/** A pointed leaf or petal from (x, y) along angle a; the half that faces the light is brighter. bend curls the tip. */
export function petal(g: G, x: number, y: number, a: number, len: number, w: number, col: RGB, bend = 0, vein = true): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const lit = -0.6 * Math.sin(a) + 0.8 * Math.cos(a) > 0 ? -1 : 1;
  for (const s of [-1, 1]) {
    g.fillStyle = css(s === lit ? lighter(col, 0.2) : darker(col, 0.24));
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(len * 0.2, s * w * 1.1, len * 0.7, s * w + bend * 0.5, len, bend);
    g.quadraticCurveTo(len * 0.5, bend * 0.2, 0, 0);
    g.fill();
  }
  if (vein) {
    g.strokeStyle = css(darker(col, 0.4), 0.6);
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.5, bend * 0.2, len * 0.94, bend * 0.9);
    g.stroke();
  }
  g.restore();
}

/** Mushroom cap seen from slightly above: rim centre (x, y), half width w, height h. */
export function cap(g: G, r: R, x: number, y: number, w: number, h: number, col: RGB, o: { spots?: RGB; streak?: boolean; rim?: RGB; peak?: number } = {}): void {
  const pk = o.peak ?? 0.55;
  const path = (): void => {
    g.beginPath();
    g.moveTo(x - w, y);
    g.bezierCurveTo(x - w * 0.98, y - h * pk * 1.5, x - w * pk * 0.8, y - h, x, y - h);
    g.bezierCurveTo(x + w * pk * 0.8, y - h, x + w * 0.98, y - h * pk * 1.5, x + w, y);
    g.bezierCurveTo(x + w * 0.8, y + w * 0.3, x - w * 0.8, y + w * 0.3, x - w, y);
    g.closePath();
  };
  g.save();
  path();
  const gr = g.createRadialGradient(x - w * 0.4, y - h * 0.75, 0, x - w * 0.15, y - h * 0.4, w * 1.35);
  gr.addColorStop(0, css(lighter(col, 0.42)));
  gr.addColorStop(0.35, css(lighter(col, 0.08)));
  gr.addColorStop(0.7, css(darker(col, 0.2)));
  gr.addColorStop(1, css(darker(col, 0.62)));
  g.fillStyle = gr;
  g.fill();
  g.clip();
  if (o.streak !== false) {
    for (let i = 0; i < w * 0.9; i++) {
      const u = r() * 2 - 1;
      g.strokeStyle = css(r() < 0.6 ? darker(col, 0.4) : lighter(col, 0.35), 0.3);
      g.lineWidth = 0.8 + r();
      g.beginPath();
      g.moveTo(x + u * w * 0.3, y - h * (0.7 + r() * 0.2));
      g.quadraticCurveTo(x + u * w * 0.8, y - h * 0.5, x + u * w * 0.98, y + w * 0.16 * (1 - u * u));
      g.stroke();
    }
  }
  if (o.spots) {
    for (let i = 0; i < 9 + w * 0.14; i++) {
      const u = r() * 2 - 1;
      const t = r();
      const q = (1.6 + r() * 2.6) * Math.sqrt(w / 30) * (1 - Math.abs(u) * 0.45);
      const sx = x + u * w * (0.35 + 0.6 * (1 - t));
      const sy = y - h * t * 0.94 + w * 0.12 * (1 - t);
      g.fillStyle = css(darker(col, 0.5), 0.5);
      g.beginPath();
      g.ellipse(sx + 0.7, sy + 0.9, q * 1.15, q * 0.72, u * 0.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = css(u > 0.35 ? darker(o.spots, 0.25) : o.spots);
      g.beginPath();
      g.ellipse(sx, sy, q, q * 0.62, u * 0.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
  if (o.rim) {
    g.strokeStyle = css(o.rim, 0.9);
    g.lineWidth = Math.max(1.2, w * 0.045);
    g.beginPath();
    g.moveTo(x - w * 0.98, y + 1);
    g.bezierCurveTo(x - w * 0.8, y + w * 0.29, x + w * 0.8, y + w * 0.29, x + w * 0.98, y + 1);
    g.stroke();
  }
}

/** An upright drum (column piece): foot centre (x, y), radius w, height h, fluted. */
export function drum(g: G, x: number, y: number, w: number, h: number, col: RGB, flutes = 7, broken = 0, r?: R): void {
  const e = w * 0.42;
  const top: P2[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI - (i / 12) * Math.PI;
    top.push([x + Math.cos(a) * w, y - h + Math.sin(a) * e - (broken && r ? r() * broken : 0)]);
  }
  g.beginPath();
  g.moveTo(x - w, y);
  g.ellipse(x, y, w, e, 0, Math.PI, 0, true);
  for (let i = 12; i >= 0; i--) g.lineTo(top[i][0], top[i][1]);
  g.closePath();
  const gr = g.createLinearGradient(x - w, 0, x + w, 0);
  gr.addColorStop(0, css(darker(col, 0.12)));
  gr.addColorStop(0.28, css(lighter(col, 0.3)));
  gr.addColorStop(0.55, css(col));
  gr.addColorStop(1, css(darker(col, 0.58)));
  g.fillStyle = gr;
  g.fill();
  // the top face behind the front rim
  g.beginPath();
  g.moveTo(top[0][0], top[0][1]);
  for (const p of top) g.lineTo(p[0], p[1]);
  g.ellipse(x, y - h, w, e, 0, 0, Math.PI, true);
  g.closePath();
  g.fillStyle = css(lighter(col, broken ? 0.12 : 0.34));
  g.fill();
  for (let i = 1; i < flutes; i++) {
    const a = Math.PI - (i / flutes) * Math.PI;
    const fx = x + Math.cos(a) * w;
    const dy = Math.sin(a) * e;
    g.strokeStyle = css(darker(col, 0.55), 0.42);
    g.lineWidth = w * 0.11;
    g.beginPath();
    g.moveTo(fx, y + dy - 1);
    g.lineTo(fx, y - h + dy + 1.5);
    g.stroke();
  }
}

/** Hanging strand of small leaves with blossoms at the end part. */
export function strand(g: G, r: R, x: number, y: number, len: number, l: Leaf, bloom: RGB | null, wave = 3): void {
  const ph = r() * 6;
  g.strokeStyle = css(l.deep, 0.9);
  g.lineWidth = 1;
  g.beginPath();
  for (let t = 0; t <= len; t += 4) g.lineTo(x + Math.sin(t * 0.08 + ph) * wave * (t / len), y + t);
  g.stroke();
  for (let t = 3; t < len; t += 3.4) {
    const px = x + Math.sin(t * 0.08 + ph) * wave * (t / len);
    const s = t % 2 < 1 ? -1 : 1;
    const fl = bloom && t > len * 0.4;
    g.fillStyle = css(fl ? (r() < 0.35 ? lighter(bloom, 0.45) : r() < 0.5 ? darker(bloom, 0.2) : bloom) : ramp(l, 0.35 + r() * 0.5));
    g.beginPath();
    const q = fl ? 3.1 * (1.25 - t / len) + 1 : 2.4;
    g.ellipse(px + s * q * 0.6, y + t, q, q * 0.72, s * 0.6, 0, Math.PI * 2);
    g.fill();
  }
}
