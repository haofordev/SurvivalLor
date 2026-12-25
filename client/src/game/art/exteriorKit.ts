/**
 * The painter behind exteriors.ts: draws solid shapes in world tiles (x east, y south, z up; all in tiles) onto an isometric
 * canvas. Every flat face is painted in its own plane (u along the face, v up the face, both in tiles), so bricks, shingles and
 * windows get the right slant for free. Light comes from the upper left of the screen: south faces are lit, east faces shaded.
 *
 * Two canvases are painted together: the building, and its night glow (lit windows, lanterns). Anything solid painted later also
 * wipes the glow behind it.
 */
import { ISO_LIFT } from '../iso';
import type { RGB } from '../zonePalette';
import { canvasOf, css, darker, lighter, mixRgb } from '../groundArt';

export type G = CanvasRenderingContext2D;
export type V3 = readonly [number, number, number];
/** Canvas px per view unit. */
export const EXT_RES = 96;

export type WallMat = 'timber' | 'log' | 'plank' | 'stone' | 'brick' | 'plaster' | 'concrete' | 'metal' | 'canvas' | 'marble' | 'adobe';
export type RoofMat = 'shingle' | 'thatch' | 'tile' | 'slate' | 'metal' | 'plank' | 'canvas';

export interface Lamp {
  /** Ground position (tiles) and radius of a warm light. */
  x: number;
  y: number;
  r: number;
  /** Colour of the light (missing = warm). */
  rgb?: RGB;
}

export function rngOf(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const at = (o: V3, u: V3, a: number): V3 => [o[0] + u[0] * a, o[1] + u[1] * a, o[2] + u[2] * a];

const SHADE: RGB = [22, 24, 56];

/** What the surface textures need: a canvas in the face's plane (v up) and a random source. */
export interface Brush {
  readonly g: G;
  readonly r: () => number;
}

export class Kit {
  readonly c: HTMLCanvasElement;
  readonly g: G;
  readonly glowC: HTMLCanvasElement;
  readonly glow: G;
  /** Position of world (0, 0, 0) in view units. */
  readonly ax: number;
  readonly ay: number;
  readonly r: () => number;
  readonly lamps: Lamp[] = [];
  /** Where smoke leaves the chimneys. */
  readonly smoke: V3[] = [];
  /** Highest painted point per 1/8 view unit column (view units from the top), for picking and see-through. */
  readonly top: Float32Array;
  hasGlow = false;
  /** Share of windows that are lit at night. */
  lit = 0.6;
  /** Warm (lamps) or cold (labs, shadow lands) window light. */
  glowRgb: RGB = [255, 196, 104];
  snow = false;

  constructor(readonly w: number, readonly h: number, zMax: number, seed: number) {
    const pad = 0.75;
    this.ax = h / 2 + pad;
    this.ay = zMax * ISO_LIFT + 0.2;
    const cw = Math.ceil(((w + h) / 2 + pad * 2) * EXT_RES);
    const ch = Math.ceil((this.ay + (w + h) / 4 + 0.45) * EXT_RES);
    [this.c, this.g] = canvasOf(cw, ch, true);
    [this.glowC, this.glow] = canvasOf(cw, ch, true);
    this.g.lineJoin = this.glow.lineJoin = 'round';
    this.r = rngOf(seed);
    this.top = new Float32Array(Math.ceil((cw / EXT_RES) * 8)).fill(99);
  }

  // ---- projection

  px(x: number, y: number): number {
    return (this.ax + (x - y) / 2) * EXT_RES;
  }
  py(x: number, y: number, z: number): number {
    return (this.ay + (x + y) / 4 - z * ISO_LIFT) * EXT_RES;
  }

  /** Paint in the plane through o with axes u and v (3D directions, tiles). */
  plane(o: V3, u: V3, v: V3): void {
    const x = this.px(o[0], o[1]);
    const y = this.py(o[0], o[1], o[2]);
    const m: [number, number, number, number, number, number] = [
      ((u[0] - u[1]) / 2) * EXT_RES,
      ((u[0] + u[1]) / 4 - u[2] * ISO_LIFT) * EXT_RES,
      ((v[0] - v[1]) / 2) * EXT_RES,
      ((v[0] + v[1]) / 4 - v[2] * ISO_LIFT) * EXT_RES,
      x,
      y,
    ];
    this.g.setTransform(...m);
    this.glow.setTransform(...m);
  }

  /** South wall plane: u east, v up. */
  south(x: number, y: number, z = 0): void {
    this.plane([x, y, z], [1, 0, 0], [0, 0, 1]);
  }
  /** East wall plane, starting at its south end: u north, v up. */
  east(x: number, y: number, z = 0): void {
    this.plane([x, y, z], [0, -1, 0], [0, 0, 1]);
  }
  /** Horizontal plane at height z in tile coordinates. */
  flat(z = 0): void {
    this.plane([0, 0, z], [1, 0, 0], [0, 1, 0]);
  }
  /** Upright plane facing the viewer, at a ground point: u right, v up, both in upright tiles. */
  facing(x: number, y: number, z = 0): void {
    this.plane([x, y, z], [ISO_LIFT, -ISO_LIFT, 0], [0, 0, 1]);
  }
  screen(): void {
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.glow.setTransform(1, 0, 0, 1, 0, 0);
  }

  private trace(g: G, pts: readonly V3[]): void {
    g.beginPath();
    for (const p of pts) g.lineTo(this.px(p[0], p[1]), this.py(p[0], p[1], p[2]));
    g.closePath();
  }

  /** Outline of something painted without poly() (for `top`). */
  record(pts: readonly V3[]): void {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const xa = (this.px(a[0], a[1]) / EXT_RES) * 8;
      const xb = (this.px(b[0], b[1]) / EXT_RES) * 8;
      const ya = this.py(...a) / EXT_RES;
      const yb = this.py(...b) / EXT_RES;
      const [x0, y0, x1, y1] = xa <= xb ? [xa, ya, xb, yb] : [xb, yb, xa, ya];
      for (let c = Math.max(0, Math.floor(x0)); c <= Math.min(this.top.length - 1, Math.floor(x1)); c++) {
        const t = x1 - x0 < 0.01 ? 0 : Math.max(0, Math.min(1, (c + 0.5 - x0) / (x1 - x0)));
        this.top[c] = Math.min(this.top[c], y0 + (y1 - y0) * t);
      }
    }
  }

  /** A filled 3D polygon (wipes the glow behind it). */
  poly(pts: readonly V3[], fill: string): void {
    this.screen();
    this.trace(this.glow, pts);
    this.glow.globalCompositeOperation = 'destination-out';
    this.glow.fill();
    this.glow.globalCompositeOperation = 'source-over';
    this.trace(this.g, pts);
    this.g.fillStyle = fill;
    this.g.fill();
    this.g.strokeStyle = fill;
    this.g.lineWidth = 0.7;
    this.g.stroke();
    this.record(pts);
  }

  line(a: V3, b: V3, col: string, w: number): void {
    this.screen();
    const g = this.g;
    g.beginPath();
    g.moveTo(this.px(a[0], a[1]), this.py(...a));
    g.lineTo(this.px(b[0], b[1]), this.py(...b));
    g.strokeStyle = col;
    g.lineWidth = w * EXT_RES;
    g.lineCap = 'round';
    g.stroke();
    g.lineCap = 'butt';
  }

  /**
   * A textured flat polygon: pts[0] → pts[1] is its bottom edge. `paint` works in the face's plane, width along the edge and
   * height up the face; afterwards the face is lit by its direction.
   */
  face(pts: readonly V3[], paint: (w: number, h: number) => void, lift = 0): void {
    const o = pts[0];
    const u = unit(sub(pts[1], o));
    let v: V3 = [0, 0, 0];
    let far = -1;
    for (const p of pts) {
      const d = sub(p, o);
      const perp = sub(d, at([0, 0, 0], u, dot(d, u)));
      const l = Math.hypot(...(perp as [number, number, number]));
      if (l > far) {
        far = l;
        v = unit(perp);
      }
    }
    const w = Math.max(...pts.map((p) => dot(sub(p, o), u)));
    this.poly(pts, '#444');
    this.g.save();
    this.trace(this.g, pts);
    this.g.clip();
    this.glow.save();
    this.trace(this.glow, pts);
    this.glow.clip();
    this.plane(o, u, v);
    paint(w, far);
    // light by direction
    const n: V3 = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
    const wall = Math.abs(n[2]) < 0.05;
    const f = -0.62 * n[0] + 0.12 * n[1] + 0.77 * n[2];
    const d = wall ? (n[0] > 0 ? 0.36 * n[0] ** 1.5 : 0.1 * n[0]) : (0.62 - f) * 0.62;
    this.screen();
    if (d + lift > 0.01) {
      this.g.fillStyle = css(SHADE, Math.min(0.6, d + lift));
      this.g.fillRect(0, 0, this.c.width, this.c.height);
    } else if (d < -0.01) {
      this.g.fillStyle = css([255, 240, 205], Math.min(0.3, -d * 0.6));
      this.g.fillRect(0, 0, this.c.width, this.c.height);
    }
    this.g.restore();
    this.glow.restore();
  }

  // ---- solids

  /** South and east walls of a box, textured, with soft darkness at the foot and under the eaves. */
  walls(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat: WallMat, col: RGB, trim: RGB, eave = true): void {
    const paint = (w: number, h: number): void => {
      wall(this, mat, w, h, col, trim);
      const g = this.g;
      const lo = g.createLinearGradient(0, 0, 0, 0.55);
      lo.addColorStop(0, css(SHADE, z0 < 0.3 ? 0.4 : 0.15));
      lo.addColorStop(1, css(SHADE, 0));
      g.fillStyle = lo;
      g.fillRect(0, 0, w, 0.55);
      if (eave) {
        const up = g.createLinearGradient(0, h, 0, h - 0.5);
        up.addColorStop(0, css(SHADE, 0.6));
        up.addColorStop(0.45, css(SHADE, 0.38));
        up.addColorStop(1, css(SHADE, 0));
        g.fillStyle = up;
        g.fillRect(0, h - 0.5, w, 0.5);
      }
    };
    this.face([[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]], paint);
    this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], paint);
    // the corner catches the light
    this.line([x1, y1, z0 + 0.02], [x1, y1, z1], css(lighter(trim, 0.25), 0.5), 0.014);
  }

  /** A plain box with flat colours: chimneys, steps, crates, parapets. */
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, col: RGB, tex?: (w: number, h: number) => void): void {
    const t = tex ?? (() => undefined);
    const side = (c: RGB) => (w: number, h: number): void => {
      this.g.fillStyle = css(c);
      this.g.fillRect(-0.1, -0.1, w + 0.2, h + 0.2);
      t(w, h);
    };
    this.face([[x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]], side(col));
    this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], side(col));
    this.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], css(lighter(col, 0.2)));
    this.line([x0, y1, z1], [x1, y1, z1], css(lighter(col, 0.45), 0.7), 0.012);
  }

  /** An upright cylinder (towers, barrels, tanks, columns). `paint` may add details, x −1..1 around, z up. */
  cyl(x: number, y: number, r: number, z0: number, z1: number, col: RGB, opt: { top?: RGB; r1?: number; bands?: [number, RGB][]; stones?: boolean } = {}): void {
    this.screen();
    const cx = this.px(x, y);
    const y0 = this.py(x, y, z0);
    const y1 = this.py(x, y, z1);
    const rx = r * 0.7071 * EXT_RES;
    const rt = (opt.r1 ?? r) * 0.7071 * EXT_RES;
    const shape = (g: G): void => {
      g.beginPath();
      g.moveTo(cx - rx, y0);
      g.ellipse(cx, y0, rx, rx / 2, 0, Math.PI, 0, true);
      g.lineTo(cx + rt, y1);
      g.ellipse(cx, y1, rt, rt / 2, 0, 0, Math.PI, true);
      g.closePath();
    };
    const g = this.g;
    shape(this.glow);
    this.glow.globalCompositeOperation = 'destination-out';
    this.glow.fill();
    this.glow.globalCompositeOperation = 'source-over';
    g.save();
    shape(g);
    g.fillStyle = css(col);
    g.fill();
    g.clip();
    if (opt.stones) {
      const rows = Math.max(1, Math.round((z1 - z0) / 0.2));
      for (let i = 0; i < rows; i++) {
        const zz = z0 + ((i + 0.5) * (z1 - z0)) / rows;
        const yy = this.py(x, y, zz);
        const n = 7;
        for (let j = 0; j < n; j++) {
          const a0 = ((j + (i % 2) * 0.5) / n) * Math.PI;
          const xa = cx - Math.cos(a0) * rx;
          const xb = cx - Math.cos(a0 + Math.PI / n) * rx;
          const sag = Math.sin(a0 + Math.PI / n / 2) * rx * 0.5;
          const c = this.r();
          g.fillStyle = css(c > 0.5 ? lighter(col, (c - 0.5) * 0.35) : darker(col, (0.5 - c) * 0.4));
          g.fillRect(xa + 0.8, yy + sag - 0.085 * EXT_RES * ISO_LIFT, xb - xa - 1.6, 0.165 * EXT_RES * ISO_LIFT);
        }
      }
    }
    for (const [z, c] of opt.bands ?? []) {
      const yy = this.py(x, y, z);
      g.strokeStyle = css(c);
      g.lineWidth = 0.05 * EXT_RES;
      g.beginPath();
      g.ellipse(cx, yy, rx + 1, rx / 2, 0, 0, Math.PI);
      g.stroke();
    }
    const gr = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    gr.addColorStop(0, 'rgba(255,240,205,0.12)');
    gr.addColorStop(0.28, 'rgba(255,240,205,0.22)');
    gr.addColorStop(0.55, css(SHADE, 0.08));
    gr.addColorStop(1, css(SHADE, 0.55));
    g.fillStyle = gr;
    g.fillRect(cx - rx - 2, y1 - rt, rx * 2 + 4, y0 - y1 + rx + rt);
    g.restore();
    if (rt > 1) {
      g.beginPath();
      g.ellipse(cx, y1, rt, rt / 2, 0, 0, Math.PI * 2);
      g.fillStyle = css(opt.top ?? lighter(col, 0.18));
      g.fill();
      g.strokeStyle = css(darker(col, 0.35), 0.5);
      g.lineWidth = 1;
      g.stroke();
    }
    const q = r * 0.5;
    this.record([[x - q, y + q, z1], [x + q, y - q, z1], [x + q, y - q, z0]]);
  }

  /** A cone roof with rows of shingles. */
  cone(x: number, y: number, r: number, z0: number, z1: number, col: RGB): void {
    this.screen();
    const g = this.g;
    const cx = this.px(x, y);
    const y0 = this.py(x, y, z0);
    const y1 = this.py(x, y, z1);
    const rx = r * 0.7071 * EXT_RES;
    const shape = (q: G): void => {
      q.beginPath();
      q.moveTo(cx - rx, y0);
      q.ellipse(cx, y0, rx, rx / 2, 0, Math.PI, 0, true);
      q.lineTo(cx, y1);
      q.closePath();
    };
    shape(this.glow);
    this.glow.globalCompositeOperation = 'destination-out';
    this.glow.fill();
    this.glow.globalCompositeOperation = 'source-over';
    g.save();
    shape(g);
    g.fillStyle = css(col);
    g.fill();
    g.clip();
    const rows = Math.max(4, Math.round((z1 - z0) / 0.15));
    for (let i = 0; i < rows; i++) {
      const f = i / rows;
      const yy = y0 + (y1 - y0) * f;
      const rr = rx * (1 - f);
      g.strokeStyle = css(darker(col, 0.45), 0.55);
      g.lineWidth = 1.3;
      g.beginPath();
      g.ellipse(cx, yy, rr, rr / 2, 0, 0, Math.PI);
      g.stroke();
      const n = 12;
      for (let j = 0; j < n; j++) {
        const a = ((j + (i % 2) * 0.5) / n) * Math.PI;
        const c = this.r();
        g.fillStyle = c > 0.5 ? css(lighter(col, 0.4), (c - 0.5) * 0.5) : css(darker(col, 0.6), (0.5 - c) * 0.6);
        g.fillRect(cx - Math.cos(a) * rr, yy + Math.sin(a) * rr * 0.5 - ((y0 - y1) / rows) * 0.95, rr / 5, (y0 - y1) / rows);
      }
    }
    const gr = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    gr.addColorStop(0, 'rgba(255,240,205,0.22)');
    gr.addColorStop(0.35, 'rgba(255,240,205,0.12)');
    gr.addColorStop(0.55, css(SHADE, 0.12));
    gr.addColorStop(1, css(SHADE, 0.6));
    g.fillStyle = gr;
    g.fillRect(cx - rx, y1, rx * 2, y0 - y1 + rx);
    if (this.snow) {
      g.fillStyle = 'rgba(238,244,255,0.9)';
      g.beginPath();
      g.moveTo(cx - rx, y1);
      g.lineTo(cx - rx * 0.62, y0 - (y0 - y1) * 0.3);
      g.quadraticCurveTo(cx - rx * 0.2, y0 - (y0 - y1) * 0.34, cx, y0 - (y0 - y1) * 0.22);
      g.quadraticCurveTo(cx + rx * 0.1, y0 - (y0 - y1) * 0.5, cx + rx * 0.4, y0 - (y0 - y1) * 0.55);
      g.lineTo(cx + rx, y1);
      g.fill();
    }
    g.restore();
    const q = r * 0.5;
    this.record([[x - q, y + q, z0], [x, y, z1], [x + q, y - q, z0]]);
  }

  // ---- roofs

  private roofFace(pts: readonly V3[], mat: RoofMat, col: RGB): void {
    this.face(pts, (w, h) => {
      roof(this, mat, w, h, col);
      if (this.snow && mat !== 'canvas') snowOn(this, w, h);
    });
  }

  /** Thickness of a roof edge: a strip hanging down from a → b. */
  private edge(a: V3, b: V3, t: number, col: RGB): void {
    this.poly([a, b, [b[0], b[1], b[2] - t], [a[0], a[1], a[2] - t]], css(col));
  }

  /**
   * Gable roof over a box; `axis` = direction of the ridge. The visible gable is closed with the wall material.
   * ov = overhang at the eaves and gables.
   */
  gable(x0: number, y0: number, x1: number, y1: number, z: number, rise: number, axis: 'x' | 'y', mat: RoofMat, col: RGB, wallMat: WallMat, wallCol: RGB, trim: RGB, ov = 0.28, inGable?: (w: number, h: number) => void): void {
    const board = darker(trim, 0.1);
    if (axis === 'x') {
      const m = (y0 + y1) / 2;
      const half = (y1 - y0) / 2;
      const d = (rise / half) * ov;
      const a = x0 - ov * 0.8;
      const b = x1 + ov * 0.8;
      this.roofFace([[b, y0 - ov, z - d], [a, y0 - ov, z - d], [a, m, z + rise], [b, m, z + rise]], mat, col);
      this.face([[x1, y1, z], [x1, y0, z], [x1, m, z + rise]], (w, h) => {
        wall(this, wallMat, w, h, wallCol, trim, true);
        inGable?.(w, h);
      });
      this.edge([b, m, z + rise + 0.02], [b, y0 - ov, z - d + 0.02], 0.15, darker(board, 0.3));
      this.roofFace([[a, y1 + ov, z - d], [b, y1 + ov, z - d], [b, m, z + rise], [a, m, z + rise]], mat, col);
      this.edge([a, y1 + ov, z - d], [b, y1 + ov, z - d], 0.1, board);
      this.edge([b, y1 + ov, z - d + 0.02], [b, m, z + rise + 0.02], 0.15, darker(board, 0.22));
      this.ridge([a, m, z + rise], [b, m, z + rise], mat, col);
    } else {
      const m = (x0 + x1) / 2;
      const half = (x1 - x0) / 2;
      const d = (rise / half) * ov;
      const a = y0 - ov * 0.8;
      const b = y1 + ov * 0.8;
      this.roofFace([[x0 - ov, a, z - d], [x0 - ov, b, z - d], [m, b, z + rise], [m, a, z + rise]], mat, col);
      this.face([[x0, y1, z], [x1, y1, z], [m, y1, z + rise]], (w, h) => {
        wall(this, wallMat, w, h, wallCol, trim, true);
        inGable?.(w, h);
      });
      this.edge([x0 - ov, b, z - d + 0.02], [m, b, z + rise + 0.02], 0.15, lighter(board, 0.08));
      this.roofFace([[x1 + ov, b, z - d], [x1 + ov, a, z - d], [m, a, z + rise], [m, b, z + rise]], mat, col);
      this.edge([x1 + ov, b, z - d], [x1 + ov, a, z - d], 0.1, darker(board, 0.35));
      this.edge([m, b, z + rise + 0.02], [x1 + ov, b, z - d + 0.02], 0.15, board);
      this.ridge([m, b, z + rise], [m, a, z + rise], mat, col);
    }
  }

  /** Four slopes meeting in a ridge along the longer side. */
  hip(x0: number, y0: number, x1: number, y1: number, z: number, rise: number, mat: RoofMat, col: RGB, trim: RGB, ov = 0.3): void {
    const W = x1 - x0;
    const H = y1 - y0;
    const half = Math.min(W, H) / 2;
    const d = (rise / half) * ov;
    const [a, b, c, e] = [x0 - ov, x1 + ov, y0 - ov, y1 + ov];
    const zd = z - d;
    const zt = z + rise;
    const p: V3 = W >= H ? [x0 + half, (y0 + y1) / 2, zt] : [(x0 + x1) / 2, y0 + half, zt];
    const q: V3 = W >= H ? [x1 - half, (y0 + y1) / 2, zt] : [(x0 + x1) / 2, y1 - half, zt];
    const wide = W >= H;
    this.roofFace([[b, c, zd], [a, c, zd], p, ...(wide ? [q] : [])], mat, col);
    this.roofFace([[a, c, zd], [a, e, zd], ...(wide ? [] : [q]), p], mat, col);
    this.roofFace([[b, e, zd], [b, c, zd], ...(wide ? [] : [p]), q], mat, col);
    this.roofFace([[a, e, zd], [b, e, zd], q, ...(wide ? [p] : [])], mat, col);
    this.edge([b, e, zd], [b, c, zd], 0.1, darker(trim, 0.35));
    this.edge([a, e, zd], [b, e, zd], 0.1, trim);
    this.ridge(p, q, mat, col);
    this.ridge([b, e, zd], q, mat, col);
    this.ridge([a, e, zd], wide ? p : q, mat, col);
    this.ridge([b, c, zd], wide ? q : p, mat, col);
  }

  /** Lean-to roof falling toward the south ('S') or east ('E'). */
  lean(x0: number, y0: number, x1: number, y1: number, zHigh: number, zLow: number, side: 'S' | 'E', mat: RoofMat, col: RGB, trim: RGB): void {
    if (side === 'S') {
      this.roofFace([[x0, y1, zLow], [x1, y1, zLow], [x1, y0, zHigh], [x0, y0, zHigh]], mat, col);
      this.edge([x0, y1, zLow], [x1, y1, zLow], 0.08, trim);
      this.edge([x1, y1, zLow], [x1, y0, zHigh], 0.08, darker(trim, 0.35));
    } else {
      this.roofFace([[x1, y1, zLow], [x1, y0, zLow], [x0, y0, zHigh], [x0, y1, zHigh]], mat, col);
      this.edge([x1, y1, zLow], [x1, y0, zLow], 0.08, darker(trim, 0.35));
      this.edge([x0, y1, zHigh], [x1, y1, zLow], 0.08, trim);
    }
  }

  private ridge(a: V3, b: V3, mat: RoofMat, col: RGB): void {
    if (mat === 'canvas') return;
    const c = this.snow ? ([236, 242, 252] as RGB) : mat === 'thatch' ? darker(col, 0.22) : lighter(col, 0.06);
    this.line([a[0], a[1], a[2] - 0.03], [b[0], b[1], b[2] - 0.03], css(darker(col, 0.55)), 0.085);
    this.line(a, b, css(c), 0.06);
    this.line([a[0], a[1], a[2] + 0.025], [b[0], b[1], b[2] + 0.025], css(lighter(c, 0.35), 0.7), 0.015);
  }

  /** Flat roof with a raised edge. */
  flatRoof(x0: number, y0: number, x1: number, y1: number, z: number, edge: number, col: RGB, trim: RGB): void {
    const t = 0.14;
    this.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], css(col));
    const g = this.g;
    g.save();
    this.flat(z);
    g.beginPath();
    g.rect(x0, y0, x1 - x0, y1 - y0);
    g.clip();
    blotches(this, x0, y0, x1 - x0, y1 - y0, col, 0.2, 14);
    if (this.snow) {
      g.fillStyle = 'rgba(236,242,252,0.85)';
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      blotches(this, x0, y0, x1 - x0, y1 - y0, [214, 226, 244], 0.25, 8);
    }
    // the raised edge throws a shadow inward from the west and north
    g.fillStyle = css(SHADE, 0.3);
    g.fillRect(x0, y0, edge * 1.1, y1 - y0);
    g.restore();
    this.box(x0, y0, x1, y0 + t, z, z + edge, trim);
    this.box(x0, y0, x0 + t, y1, z, z + edge, trim);
    this.box(x1 - t, y0, x1, y1, z, z + edge, trim);
    this.box(x0, y1 - t, x1, y1, z, z + edge, trim);
  }

  /** Teeth on top of a wall. */
  battlement(x0: number, y0: number, x1: number, y1: number, z: number, col: RGB): void {
    const t = 0.2;
    const n = Math.max(2, Math.round((x1 - x0) / 0.5));
    const m = Math.max(2, Math.round((y1 - y0) / 0.5));
    const sx = (x1 - x0) / (n * 2 - 1);
    const sy = (y1 - y0) / (m * 2 - 1);
    for (let i = 0; i < n; i++) this.box(x0 + i * 2 * sx, y0, x0 + (i * 2 + 1) * sx, y0 + t, z, z + 0.28, col);
    for (let j = 1; j < m - 1; j++) this.box(x0, y0 + j * 2 * sy, x0 + t, y0 + (j * 2 + 1) * sy, z, z + 0.28, col);
    for (let j = 1; j < m - 1; j++) this.box(x1 - t, y0 + j * 2 * sy, x1, y0 + (j * 2 + 1) * sy, z, z + 0.28, col);
    for (let i = 0; i < n; i++) this.box(x0 + i * 2 * sx, y1 - t, x0 + (i * 2 + 1) * sx, y1, z, z + 0.28, col);
  }

  chimney(x: number, y: number, z0: number, z1: number, col: RGB, size = 0.34): void {
    const s = size / 2;
    this.box(x - s, y - s, x + s, y + s, z0, z1, col, (w, h) => bricks(this, w, h, col, 0.13, 0.09));
    this.box(x - s - 0.05, y - s - 0.05, x + s + 0.05, y + s + 0.05, z1, z1 + 0.09, darker(col, 0.15));
    this.poly([[x - s * 0.6, y - s * 0.6, z1 + 0.1], [x + s * 0.6, y - s * 0.6, z1 + 0.1], [x + s * 0.6, y + s * 0.6, z1 + 0.1], [x - s * 0.6, y + s * 0.6, z1 + 0.1]], '#17141a');
    this.smoke.push([x, y, z1 + 0.15]);
  }

  /** A waving-shaped flag on a pole. */
  flag(x: number, y: number, z0: number, z1: number, col: RGB): void {
    this.line([x, y, z0], [x, y, z1], '#4a3a2c', 0.035);
    this.screen();
    const g = this.g;
    const X = this.px(x, y);
    const Y = this.py(x, y, z1);
    g.fillStyle = css(col);
    g.beginPath();
    g.moveTo(X, Y + 2);
    g.bezierCurveTo(X + 12, Y - 4, X + 20, Y + 10, X + 34, Y + 4);
    g.lineTo(X + 27, Y + 13);
    g.lineTo(X + 34, Y + 22);
    g.bezierCurveTo(X + 20, Y + 28, X + 12, Y + 14, X, Y + 21);
    g.fill();
    g.fillStyle = 'rgba(20,20,50,0.22)';
    g.beginPath();
    g.moveTo(X + 12, Y + 1);
    g.quadraticCurveTo(X + 18, Y + 5, X + 19, Y + 7);
    g.lineTo(X + 18, Y + 25);
    g.quadraticCurveTo(X + 14, Y + 21, X + 11, Y + 19);
    g.fill();
    this.record([[x, y, z1], [x + 0.3, y - 0.3, z1]]);
  }
}

// ---------------------------------------------------------------- surface textures (in the current plane, 0..w × 0..h, v up)

export function blotches(k: Brush, x: number, y: number, w: number, h: number, col: RGB, a: number, n: number): void {
  const g = k.g;
  const { r } = k;
  for (let i = 0; i < n; i++) {
    const cx = x + r() * w;
    const cy = y + r() * h;
    const q = (0.25 + r() * 0.5) * Math.min(1.6, Math.max(0.4, Math.min(w, h)));
    const c = r() > 0.45 ? darker(col, 0.5) : lighter(col, 0.5);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, q);
    gr.addColorStop(0, css(c, a * (0.4 + r() * 0.6)));
    gr.addColorStop(1, css(c, 0));
    g.fillStyle = gr;
    g.fillRect(cx - q, cy - q, q * 2, q * 2);
  }
}

const vary = (k: Brush, col: RGB, a: number): RGB => {
  const t = k.r();
  return t > 0.5 ? lighter(col, (t - 0.5) * 2 * a) : darker(col, (0.5 - t) * 2 * a);
};

export function bricks(k: Brush, w: number, h: number, col: RGB, bw = 0.24, bh = 0.1): void {
  const g = k.g;
  g.fillStyle = css(darker(mixRgb(col, [150, 140, 130], 0.45), 0.18));
  g.fillRect(0, 0, w, h);
  let row = 0;
  for (let y = 0; y < h; y += bh, row++) {
    for (let x = row % 2 ? -bw / 2 : 0; x < w; x += bw) {
      g.fillStyle = css(vary(k, col, 0.2));
      g.fillRect(x + 0.008, y + 0.01, bw - 0.018, bh - 0.02);
      g.fillStyle = css(lighter(col, 0.4), 0.28);
      g.fillRect(x + 0.008, y + bh - 0.024, bw - 0.018, 0.014);
    }
  }
}

export function stones(k: Brush, w: number, h: number, col: RGB, size = 0.26): void {
  const g = k.g;
  g.fillStyle = css(darker(col, 0.42));
  g.fillRect(0, 0, w, h);
  let y = 0;
  while (y < h) {
    const rh = size * (0.75 + k.r() * 0.45);
    let x = -k.r() * size;
    while (x < w) {
      const rw = size * (0.9 + k.r() * 1.15);
      const c = vary(k, col, 0.24);
      const [a, b, p, q] = [x + 0.012, y + 0.012, rw - 0.024, rh - 0.024];
      const rr = Math.min(0.05, p / 3, q / 3);
      g.fillStyle = css(c);
      g.beginPath();
      g.roundRect(a, b, p, q, rr);
      g.fill();
      g.fillStyle = css(lighter(c, 0.35), 0.45);
      g.fillRect(a + rr, b + q - 0.025, p - rr * 2, 0.02);
      g.fillRect(a, b + rr, 0.016, q - rr * 2);
      g.fillStyle = css(darker(c, 0.5), 0.35);
      g.fillRect(a + rr, b, p - rr * 2, 0.022);
      x += rw;
    }
    y += rh;
  }
}

function planks(k: Brush, w: number, h: number, col: RGB, upright: boolean, bw = 0.2): void {
  const g = k.g;
  const L = upright ? w : h;
  const M = upright ? h : w;
  g.fillStyle = css(darker(col, 0.5));
  g.fillRect(0, 0, w, h);
  const rect = (a: number, b: number, p: number, q: number): void => (upright ? g.fillRect(a, b, p, q) : g.fillRect(b, a, q, p));
  for (let a = 0; a < L; a += bw) {
    const c = vary(k, col, 0.2);
    g.fillStyle = css(c);
    rect(a + 0.01, 0, bw - 0.02, M);
    g.fillStyle = css(lighter(c, 0.4), 0.35);
    if (upright) rect(a + 0.012, 0, 0.016, M);
    else rect(a + bw - 0.03, 0, 0.018, M);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = css(darker(c, 0.4), 0.35);
      rect(a + 0.03 + k.r() * (bw - 0.06), k.r() * M * 0.6, 0.01, M * (0.2 + k.r() * 0.4));
    }
    if (M > 1.6) {
      const j = (0.3 + k.r() * 0.4) * M;
      g.fillStyle = css(darker(col, 0.55), 0.8);
      rect(a, j, bw, 0.016);
    }
  }
}

function logs(k: Brush, w: number, h: number, col: RGB): void {
  const g = k.g;
  const n = Math.max(1, Math.round(h / 0.21));
  const d = h / n;
  for (let i = 0; i < n; i++) {
    const c = vary(k, col, 0.12);
    const gr = g.createLinearGradient(0, i * d, 0, (i + 1) * d);
    gr.addColorStop(0, css(darker(c, 0.62)));
    gr.addColorStop(0.22, css(darker(c, 0.25)));
    gr.addColorStop(0.68, css(lighter(c, 0.12)));
    gr.addColorStop(0.9, css(lighter(c, 0.3)));
    gr.addColorStop(1, css(darker(c, 0.35)));
    g.fillStyle = gr;
    g.fillRect(0, i * d, w, d + 0.01);
    for (let j = 0; j < w * 1.5; j++) {
      g.fillStyle = css(darker(c, 0.5), 0.35);
      g.fillRect(k.r() * w, i * d + d * (0.25 + k.r() * 0.5), 0.15 + k.r() * 0.4, 0.012);
    }
  }
  // crossed log ends at the corners
  for (const x of [0.09, w - 0.09]) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = css(darker(col, 0.55));
      g.beginPath();
      g.ellipse(x, (i + 0.5) * d, 0.1, d * 0.5, 0, 0, 7);
      g.fill();
      g.fillStyle = css(lighter(col, 0.22));
      g.beginPath();
      g.ellipse(x - 0.008, (i + 0.52) * d, 0.078, d * 0.38, 0, 0, 7);
      g.fill();
      g.strokeStyle = css(darker(col, 0.25), 0.7);
      g.lineWidth = 0.012;
      g.beginPath();
      g.ellipse(x - 0.008, (i + 0.52) * d, 0.04, d * 0.2, 0, 0, 7);
      g.stroke();
    }
  }
}

export function beam(k: Brush, x0: number, y0: number, x1: number, y1: number, t: number, col: RGB): void {
  const g = k.g;
  g.lineCap = 'butt';
  g.strokeStyle = css(darker(col, 0.5), 0.55);
  g.lineWidth = t;
  g.beginPath();
  g.moveTo(x0 + 0.025, y0 - 0.025);
  g.lineTo(x1 + 0.025, y1 - 0.025);
  g.stroke();
  g.strokeStyle = css(vary(k, col, 0.1));
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.strokeStyle = css(lighter(col, 0.35), 0.5);
  g.lineWidth = t * 0.16;
  const nx = -(y1 - y0);
  const ny = x1 - x0;
  const l = (Math.hypot(nx, ny) || 1) / (t * 0.38);
  const s = nx > 0 || (nx === 0 && ny < 0) ? -1 : 1;
  g.beginPath();
  g.moveTo(x0 + (nx / l) * s, y0 + (ny / l) * s);
  g.lineTo(x1 + (nx / l) * s, y1 + (ny / l) * s);
  g.stroke();
}

/** Wall material over 0..w × 0..h. trim = beams, corner stones, seams. gable: only the parts that fit a triangle. */
export function wall(k: Brush, mat: WallMat, w: number, h: number, col: RGB, trim: RGB, gable = false): void {
  const g = k.g;
  switch (mat) {
    case 'log':
      if (gable) planks(k, w, h, darker(col, 0.05), true, 0.2);
      else logs(k, w, h, col);
      return;
    case 'plank':
      planks(k, w, h, col, true, 0.2);
      if (!gable) for (const x of [0.06, w - 0.06]) beam(k, x, 0, x, h, 0.13, trim);
      if (!gable && h > 1) beam(k, 0, h * 0.5, w, h * 0.5, 0.07, trim);
      return;
    case 'stone':
      stones(k, w, h, col);
      return;
    case 'brick':
      bricks(k, w, h, col);
      if (!gable) {
        for (let y = 0; y < h; y += 0.24) {
          const q = Math.round(y / 0.24) % 2 ? 0.16 : 0.26;
          g.fillStyle = css(vary(k, trim, 0.1));
          g.fillRect(0, y + 0.01, q, 0.215);
          g.fillRect(w - q, y + 0.01, q, 0.215);
        }
      }
      return;
    case 'metal': {
      g.fillStyle = css(col);
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 0.12) {
        g.fillStyle = css(darker(col, 0.5), 0.55);
        g.fillRect(x, 0, 0.035, h);
        g.fillStyle = css(lighter(col, 0.5), 0.35);
        g.fillRect(x + 0.05, 0, 0.03, h);
      }
      blotches(k, 0, 0, w, h, col, 0.2, 8);
      for (let i = 0; i < w * 1.2; i++) {
        const x = k.r() * w;
        const y = k.r() * h * 0.8 + h * 0.2;
        const gr = g.createLinearGradient(0, y, 0, y - 0.6);
        gr.addColorStop(0, 'rgba(132,72,34,0.45)');
        gr.addColorStop(1, 'rgba(132,72,34,0)');
        g.fillStyle = gr;
        g.fillRect(x, y - 0.6, 0.04 + k.r() * 0.12, 0.6);
      }
      return;
    }
    case 'canvas': {
      g.fillStyle = css(col);
      g.fillRect(0, 0, w, h);
      for (let x = 0.3; x < w; x += 0.45) {
        const gr = g.createLinearGradient(x - 0.2, 0, x + 0.2, 0);
        gr.addColorStop(0, css(darker(col, 0.5), 0));
        gr.addColorStop(0.5, css(darker(col, 0.5), 0.3));
        gr.addColorStop(0.55, css(lighter(col, 0.5), 0.3));
        gr.addColorStop(1, css(lighter(col, 0.5), 0));
        g.fillStyle = gr;
        g.fillRect(x - 0.2, 0, 0.4, h);
      }
      return;
    }
    default: {
      // smooth walls
      g.fillStyle = css(col);
      g.fillRect(0, 0, w, h);
      blotches(k, 0, 0, w, h, col, mat === 'concrete' ? 0.16 : 0.13, Math.ceil(w * h * 1.6));
      // fine trowel marks
      for (let i = 0; i < w * h * 9; i++) {
        g.fillStyle = k.r() > 0.5 ? css(lighter(col, 0.5), 0.2) : css(darker(col, 0.4), 0.16);
        g.fillRect(k.r() * w, k.r() * h, 0.04 + k.r() * 0.12, 0.012);
      }
      if (mat === 'timber') {
        const n = Math.max(1, Math.round(w / 1.15));
        const t = 0.12;
        if (gable) {
          for (let i = 1; i < n * 2; i++) beam(k, (w * i) / (n * 2), 0, (w * i) / (n * 2), h, 0.09, trim);
          beam(k, 0, h * 0.42, w, h * 0.42, 0.09, trim);
          beam(k, 0, 0.05, w, 0.05, t, trim);
          return;
        }
        for (let i = 0; i < n; i++) {
          const a = (w * i) / n;
          const b = (w * (i + 1)) / n;
          if (i === 0) beam(k, a, 0.1, b, h * 0.52, 0.085, trim);
          else if (i === n - 1) beam(k, b, 0.1, a, h * 0.52, 0.085, trim);
        }
        beam(k, 0, h * 0.52, w, h * 0.52, 0.085, trim);
        for (let i = 0; i <= n; i++) {
          const x = Math.min(w - t / 2, Math.max(t / 2, (w * i) / n));
          beam(k, x, 0, x, h, t, trim);
        }
        beam(k, 0, 0.06, w, 0.06, t, trim);
        beam(k, 0, h - 0.05, w, h - 0.05, 0.12, trim);
      } else if (mat === 'marble') {
        g.strokeStyle = css(darker(col, 0.3), 0.3);
        g.lineWidth = 0.014;
        for (let y = 0, i = 0; y < h; y += 0.34, i++) {
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(w, y);
          g.stroke();
          for (let x = i % 2 ? 0.35 : 0; x < w; x += 0.7) {
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x, y + 0.34);
            g.stroke();
          }
        }
        if (!gable) for (const x of [0.09, w - 0.09]) beam(k, x, 0, x, h, 0.18, trim);
      } else if (mat === 'adobe') {
        g.fillStyle = css(darker(col, 0.22), 0.5);
        g.fillRect(0, 0, w, 0.24);
        if (!gable && h > 1.2) {
          for (let x = 0.35; x < w - 0.1; x += 0.55) {
            // roof beam ends
            g.fillStyle = css(darker(trim, 0.55));
            g.beginPath();
            g.ellipse(x + 0.02, h - 0.24, 0.085, 0.075, 0, 0, 7);
            g.fill();
            g.fillStyle = css(lighter(trim, 0.12));
            g.beginPath();
            g.ellipse(x, h - 0.22, 0.075, 0.066, 0, 0, 7);
            g.fill();
          }
        }
        cracks(k, w, h, 2, 0.3);
      } else if (mat === 'concrete') {
        g.fillStyle = css(darker(col, 0.5), 0.35);
        for (let y = 1; y < h; y += 1) g.fillRect(0, y, w, 0.018);
        for (let i = 0; i < w * 1.6; i++) {
          const x = k.r() * w;
          const l = 0.4 + k.r() * 1.1;
          const gr = g.createLinearGradient(0, h, 0, h - l);
          gr.addColorStop(0, css(darker(col, 0.7), 0.3));
          gr.addColorStop(1, css(darker(col, 0.7), 0));
          g.fillStyle = gr;
          g.fillRect(x, h - l, 0.03 + k.r() * 0.12, l);
        }
      } else if (!gable) {
        // plaster: corner stones
        for (let y = 0; y < h; y += 0.3) {
          const q = Math.round(y / 0.3) % 2 ? 0.18 : 0.3;
          g.fillStyle = css(vary(k, trim, 0.12));
          g.beginPath();
          g.roundRect(0, y + 0.012, q, 0.275, 0.03);
          g.roundRect(w - q, y + 0.012, q, 0.275, 0.03);
          g.fill();
        }
      }
    }
  }
}

export function cracks(k: Brush, w: number, h: number, n: number, a: number): void {
  const g = k.g;
  for (let i = 0; i < n; i++) {
    let x = k.r() * w;
    let y = h * (0.35 + k.r() * 0.65);
    g.strokeStyle = `rgba(18,14,20,${a})`;
    g.lineWidth = 0.028;
    g.beginPath();
    g.moveTo(x, y);
    const m = 4 + Math.floor(k.r() * 5);
    for (let j = 0; j < m; j++) {
      x += (k.r() - 0.5) * 0.34;
      y -= 0.06 + k.r() * 0.16;
      g.lineTo(x, y);
      if (k.r() > 0.6) {
        g.lineTo(x + (k.r() - 0.5) * 0.3, y - k.r() * 0.14);
        g.moveTo(x, y);
      }
    }
    g.stroke();
  }
}

/** Roof cover over 0..w along the eave × 0..h up the slope. */
export function roof(k: Kit, mat: RoofMat, w: number, h: number, col: RGB): void {
  const g = k.g;
  const { r } = k;
  switch (mat) {
    case 'thatch': {
      g.fillStyle = css(darker(col, 0.25));
      g.fillRect(0, 0, w, h);
      const bands = Math.max(3, Math.round(h / 0.55));
      for (let b = 0; b < bands; b++) {
        const y0 = (h * b) / bands;
        const bh = h / bands;
        const n = Math.ceil(w * 30);
        for (let i = 0; i < n; i++) {
          const x = r() * w;
          const l = bh * (0.8 + r() * 0.55);
          g.strokeStyle = css(vary(k, col, 0.42), 0.9);
          g.lineWidth = 0.022 + r() * 0.02;
          g.beginPath();
          g.moveTo(x + (r() - 0.5) * 0.06, y0 - 0.05 + r() * 0.08);
          g.lineTo(x, y0 + l);
          g.stroke();
        }
        const gr = g.createLinearGradient(0, y0 + bh, 0, y0 + bh * 0.55);
        gr.addColorStop(0, css(darker(col, 0.8), 0.42));
        gr.addColorStop(1, css(darker(col, 0.8), 0));
        g.fillStyle = gr;
        g.fillRect(0, y0 + bh * 0.5, w, bh * 0.5);
      }
      break;
    }
    case 'metal': {
      g.fillStyle = css(col);
      g.fillRect(0, 0, w, h);
      blotches(k, 0, 0, w, h, col, 0.26, Math.ceil(w * 2));
      for (let x = 0; x < w; x += 0.3) {
        g.fillStyle = css(darker(col, 0.5), 0.7);
        g.fillRect(x + 0.03, 0, 0.025, h);
        g.fillStyle = css(lighter(col, 0.55), 0.6);
        g.fillRect(x, 0, 0.025, h);
      }
      for (let i = 0; i < w * 1.5; i++) {
        g.fillStyle = `rgba(140,76,36,${0.12 + r() * 0.2})`;
        g.beginPath();
        g.ellipse(r() * w, r() * h, 0.08 + r() * 0.25, 0.1 + r() * 0.4, 0, 0, 7);
        g.fill();
      }
      break;
    }
    case 'plank':
      planks(k, w, h, col, true, 0.24);
      break;
    case 'canvas':
      wall(k, 'canvas', w, h, col, col);
      break;
    case 'tile': {
      // curved clay tiles
      const tw = 0.21;
      const th = 0.27;
      g.fillStyle = css(darker(col, 0.55));
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += th) {
        for (let x = 0; x < w; x += tw) {
          const c = vary(k, col, 0.24);
          g.fillStyle = css(c);
          g.beginPath();
          g.moveTo(x + 0.008, y + th);
          g.lineTo(x + 0.008, y + 0.05);
          g.quadraticCurveTo(x + tw / 2, y - 0.045, x + tw - 0.008, y + 0.05);
          g.lineTo(x + tw - 0.008, y + th);
          g.fill();
          g.fillStyle = css(lighter(c, 0.45), 0.4);
          g.fillRect(x + tw * 0.22, y + 0.03, tw * 0.2, th - 0.07);
          g.fillStyle = css(darker(c, 0.6), 0.34);
          g.fillRect(x + tw * 0.72, y + 0.03, tw * 0.24, th);
          g.fillRect(x, y + th - 0.06, tw, 0.06);
        }
      }
      break;
    }
    default: {
      // shingles and slates
      const slate = mat === 'slate';
      const rh = slate ? 0.2 : 0.25;
      g.fillStyle = css(darker(col, 0.62));
      g.fillRect(0, 0, w, h);
      let row = 0;
      for (let y = 0; y < h; y += rh, row++) {
        let x = -r() * 0.25;
        while (x < w) {
          const sw = slate ? 0.2 : 0.17 + r() * 0.17;
          const drop = slate ? 0 : r() * 0.035;
          const c = vary(k, col, slate ? 0.2 : 0.3);
          g.fillStyle = css(c);
          g.beginPath();
          if (slate) g.roundRect(x + 0.007, y + 0.012, sw - 0.014, rh, 0.05);
          else g.rect(x + 0.008, y + 0.012 - drop, sw - 0.016, rh + drop);
          g.fill();
          g.fillStyle = css(lighter(c, 0.4), 0.38);
          g.fillRect(x + 0.012, y + 0.02 - drop, sw - 0.024, 0.022);
          g.fillStyle = css(darker(c, 0.7), 0.4);
          g.fillRect(x, y + rh - 0.05, sw, 0.05);
          x += sw;
        }
      }
    }
  }
  if (mat === 'canvas') return;
  // weathering: big soft patches, darker toward the eave, a little moss
  blotches(k, 0, 0, w, h, col, 0.16, Math.ceil(w * h * 0.7));
}

/** Clumps of moss or a creeper. */
export function moss(k: Kit, w: number, h: number, n: number, col: RGB): void {
  const g = k.g;
  for (let i = 0; i < n; i++) {
    const cx = k.r() * w;
    const cy = k.r() * h;
    for (let j = 0; j < 9; j++) {
      g.fillStyle = css(vary(k, col, 0.35), 0.75);
      g.beginPath();
      g.ellipse(cx + (k.r() - 0.5) * 0.55, cy + (k.r() - 0.5) * 0.3, 0.03 + k.r() * 0.06, 0.02 + k.r() * 0.05, 0, 0, 7);
      g.fill();
    }
  }
}

function snowOn(k: Kit, w: number, h: number): void {
  const g = k.g;
  const f = 0.18 + k.r() * 0.14;
  g.fillStyle = 'rgb(236,243,253)';
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(0, h * f);
  let x = 0;
  while (x < w) {
    const s = 0.25 + k.r() * 0.5;
    const y = h * (f * 0.35 + k.r() * f * 1.2);
    g.quadraticCurveTo(x + s / 2, y - 0.12, x + s, y + 0.06);
    x += s;
  }
  g.lineTo(w, h);
  g.fill();
  blotches(k, 0, h * f, w, h * (1 - f), [206, 220, 242], 0.35, Math.ceil(w * 2));
  // small icicles / leftover at the eave
  for (let i = 0; i < w * 3; i++) {
    const a = k.r() * w;
    g.fillStyle = 'rgba(240,246,255,0.9)';
    g.beginPath();
    g.ellipse(a, 0.02, 0.06 + k.r() * 0.12, 0.03 + k.r() * 0.05, 0, 0, 7);
    g.fill();
  }
}

/** Ivy climbing up the wall from its foot. */
export function ivy(k: Kit, x: number, h: number, spread: number, col: RGB): void {
  const g = k.g;
  const { r } = k;
  for (let s = 0; s < 5; s++) {
    let a = x + (r() - 0.5) * spread;
    let y = 0;
    const top = h * (0.45 + r() * 0.5);
    while (y < top) {
      a += (r() - 0.5) * 0.12;
      y += 0.05;
      for (let i = 0; i < 3; i++) {
        const q = 0.03 + r() * 0.045;
        const c = vary(k, col, 0.4);
        const lx = a + (r() - 0.5) * 0.2;
        const ly = y + (r() - 0.5) * 0.1;
        g.fillStyle = css(darker(c, 0.5), 0.5);
        g.beginPath();
        g.ellipse(lx + 0.02, ly - 0.025, q, q, 0, 0, 7);
        g.fill();
        g.fillStyle = css(c);
        g.beginPath();
        g.ellipse(lx, ly, q, q * 0.85, 0, 0, 7);
        g.fill();
      }
    }
  }
}
