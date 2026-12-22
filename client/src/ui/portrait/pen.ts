/** Drawing helpers for the portraits: colour maths, inked cel-shaded shapes and tapered strokes. Units: a 200 x 200 square. */

type Rgb = [number, number, number];

const rgb = (h: string): Rgb => {
  const n = parseInt(h.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (c: Rgb): string => `#${((1 << 24) | (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2])).toString(16).slice(1)}`;

/** a → b by t (hex colours). */
export function mix(a: string, b: string, t: number): string {
  const p = rgb(a);
  const q = rgb(b);
  return hex([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
}
export function luma(a: string): number {
  const p = rgb(a);
  return (p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11) / 255;
}
/** The one shadow tone: darker, pulled toward violet. */
export const shadow = (c: string, k = 1): string => mix(c, mix(mix(c, '#000000', 0.42), '#3b2a63', 0.28), 0.72 * k);
export const light = (c: string, k = 0.35): string => mix(c, '#fff8ea', k);
/** Outline colour of a material: a very dark tint of it. */
export const inkOf = (c: string): string => mix(mix(c, '#1a1020', 0.8), '#1a1020', 0.25);
export const alpha = (c: string, a: number): string => {
  const p = rgb(c);
  return `rgba(${p[0]},${p[1]},${p[2]},${a})`;
};

export const path = (d: string): Path2D => new Path2D(d);
/** The same path mirrored at x = 100. */
export function mirror(p: Path2D): Path2D {
  const q = new Path2D();
  q.addPath(p, new DOMMatrix([-1, 0, 0, 1, 200, 0]));
  return q;
}
export function join(...ps: Path2D[]): Path2D {
  const q = new Path2D();
  for (const p of ps) q.addPath(p);
  return q;
}
export function circle(x: number, y: number, rx: number, ry = rx, rot = 0): Path2D {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  return p;
}

export class Pen {
  /** @param k line width factor: above 1 on small portraits so lines never vanish. */
  constructor(readonly c: CanvasRenderingContext2D, readonly k: number) {
    c.lineJoin = 'round';
    c.lineCap = 'round';
  }

  fill(p: Path2D, col: string | CanvasGradient, rule: CanvasFillRule = 'nonzero'): void {
    this.c.fillStyle = col;
    this.c.fill(p, rule);
  }

  stroke(p: Path2D, col: string, w: number): void {
    this.c.strokeStyle = col;
    this.c.lineWidth = w * this.k;
    this.c.stroke(p);
  }

  /** Outer contour only (fill the shape afterwards), heavier on the lower right. */
  outline(p: Path2D, col: string, w = 1): void {
    this.stroke(p, col, 2.3 * w);
    this.c.save();
    this.c.translate(0.55, 0.8);
    this.stroke(p, col, 2 * w);
    this.c.restore();
  }

  /** Inked shape with its shadow side; `sh` draws clipped inside in the shadow tone. */
  shape(p: Path2D, col: string, o: { ink?: string; w?: number; sh?: Path2D | string; hi?: string; rule?: CanvasFillRule } = {}): void {
    if (o.w !== 0) this.outline(p, o.ink ?? inkOf(col), o.w ?? 1);
    this.fill(p, col, o.rule);
    if (o.sh || o.hi)
      this.clip(p, () => {
        if (o.sh) this.fill(typeof o.sh === 'string' ? path(o.sh) : o.sh, shadow(col));
        if (o.hi) this.fill(path(o.hi), light(col));
      }, o.rule);
  }

  clip(p: Path2D, fn: () => void, rule: CanvasFillRule = 'nonzero'): void {
    this.c.save();
    this.c.clip(p, rule);
    fn();
    this.c.restore();
  }

  /** Brush stroke along a quadratic curve, thickest at `at`: tapers to both ends ('mid'), or starts / ends thick. */
  swoosh(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number, col: string, at: 'mid' | 'start' | 'end' = 'mid'): void {
    const { c } = this;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    const h = (w * this.k) / 2;
    const nx = (-dy / l) * h;
    const ny = (dx / l) * h;
    const a = at === 'start' ? 1 : at === 'end' ? 0 : 0.12;
    const b = at === 'end' ? 1 : at === 'start' ? 0 : 0.12;
    const m = at === 'mid' ? 1.6 : 1;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x0 + nx * a, y0 + ny * a);
    c.quadraticCurveTo(cx + nx * m, cy + ny * m, x1 + nx * b, y1 + ny * b);
    if (b > 0.5) c.arc(x1, y1, h, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
    c.lineTo(x1 - nx * b, y1 - ny * b);
    c.quadraticCurveTo(cx - nx * m, cy - ny * m, x0 - nx * a, y0 - ny * a);
    if (a > 0.5) c.arc(x0, y0, h, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
    c.closePath();
    c.fill();
  }
}
