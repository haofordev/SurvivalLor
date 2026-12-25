/**
 * Painter for the outdoor things of the civilizations and layers (cityDecor.ts, layerObjects.ts): the building kit plus round and
 * organic shapes: turned stone (lathe), crystals, foliage, silhouettes with volume, statues, cloth. Same light as Kit: from the upper left.
 * Live parts (flames, orbs, bubbles, falling water) are only noted in `fx`; objectLayer.ts animates them.
 */
import { canvasOf, css, darker, lighter, mixRgb } from '../groundArt';
import { ISO_LIFT } from '../iso';
import type { RGB } from '../zonePalette';
import { EXT_RES, Kit, blotches, type G, type V3 } from './exteriorKit';
import { artImage, hasArt } from './images';

/** A moving part, position in tiles relative to the footprint corner. */
export interface ObjFx {
  t: 'flame' | 'orb' | 'bubbles' | 'motes' | 'jet' | 'swirl' | 'veil' | 'ray' | 'drip' | 'steam';
  x: number;
  y: number;
  z: number;
  /** Size in tiles. */
  s: number;
  rgb: string;
}
/** A light for the night layer, tiles relative to the footprint corner. */
export interface ObjLight {
  x: number;
  y: number;
  r: number;
  rgb: [number, number, number];
}
export interface ObjectSprite {
  c: CanvasImageSource;
  glow: HTMLCanvasElement | null;
  /** View units; (ax, ay) = the north corner of the footprint in the picture. */
  w: number;
  h: number;
  ax: number;
  ay: number;
  /** Outline from above per 1/8 view unit column. */
  top: Float32Array;
  fx: ObjFx[];
  lights: ObjLight[];
  /** Highest point above the ground, tiles. */
  tall: number;
}

const INK: RGB = [26, 22, 40];

export class OKit extends Kit {
  readonly fx: ObjFx[] = [];
  readonly lights: ObjLight[] = [];
  tall = 0;

  light(x: number, y: number, r: number, rgb: string): void {
    this.lights.push({ x, y, r, rgb: rgb.split(',').map(Number) as [number, number, number] });
  }

  live(t: ObjFx['t'], x: number, y: number, z: number, s: number, rgb: string): void {
    this.fx.push({ t, x, y, z, s, rgb });
  }

  /** Notes the outline of something `half` tiles wide around a ground point. */
  mark(x: number, y: number, z: number, half: number): void {
    const v = this.py(x, y, z) / EXT_RES;
    const c = this.px(x, y) / EXT_RES;
    for (let i = Math.max(0, Math.floor((c - half * 0.72) * 8)); i <= Math.min(this.top.length - 1, Math.floor((c + half * 0.72) * 8)); i++) this.top[i] = Math.min(this.top[i], v);
    this.tall = Math.max(this.tall, z);
  }

  /** Upright drawing plane at a ground point, scaled: u right, v up. */
  up(x: number, y: number, z = 0, sx = 1, sy = Math.abs(sx)): void {
    this.facing(x, y, z);
    this.g.scale(sx, sy);
    this.glow.scale(sx, sy);
  }

  /** A filled silhouette in the current plane with light from the left; wipes the glow behind. */
  vol(d: string, col: RGB, x0 = -0.2, x1 = 0.2, ink = 0.012, dark = 0.45): void {
    const p = new Path2D(d);
    const g = this.g;
    this.glow.globalCompositeOperation = 'destination-out';
    this.glow.fillStyle = '#000';
    this.glow.fill(p);
    this.glow.globalCompositeOperation = 'source-over';
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, css(lighter(col, 0.22)));
    gr.addColorStop(0.35, css(col));
    gr.addColorStop(1, css(darker(col, dark)));
    g.fillStyle = gr;
    g.fill(p);
    if (ink) {
      g.strokeStyle = css(mixRgb(darker(col, 0.62), INK, 0.35), 0.75);
      g.lineWidth = ink;
      g.lineJoin = 'round';
      g.stroke(p);
    }
  }

  /** Strokes in the current plane. */
  ink(d: string, col: string, w: number, cap: CanvasLineCap = 'round'): void {
    const g = this.g;
    g.strokeStyle = col;
    g.lineWidth = w;
    g.lineCap = cap;
    g.stroke(new Path2D(d));
    g.lineCap = 'butt';
  }

  fill(d: string, col: string): void {
    this.g.fillStyle = col;
    this.g.fill(new Path2D(d));
  }

  /** Something that shines by itself: on the picture and over the night. */
  emit(d: string, rgb: string, a = 1, line = 0): void {
    const p = new Path2D(d);
    for (const g of [this.g, this.glow]) {
      if (line) {
        g.strokeStyle = `rgba(${rgb},${a})`;
        g.lineWidth = line;
        g.lineCap = 'round';
        g.stroke(p);
        g.lineCap = 'butt';
      } else {
        g.fillStyle = `rgba(${rgb},${a})`;
        g.fill(p);
      }
    }
    this.hasGlow = true;
  }

  /** Soft halo around a point in space. */
  halo(x: number, y: number, z: number, r: number, rgb: string, a = 0.6): void {
    this.screen();
    const [X, Y, R] = [this.px(x, y), this.py(x, y, z), r * 0.72 * EXT_RES];
    for (const [g, q] of [[this.g, a * 0.6], [this.glow, a]] as [G, number][]) {
      const gr = g.createRadialGradient(X, Y, 0, X, Y, R);
      gr.addColorStop(0, `rgba(${rgb},${q})`);
      gr.addColorStop(0.4, `rgba(${rgb},${q * 0.4})`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.fillRect(X - R, Y - R, R * 2, R * 2);
    }
    this.hasGlow = true;
  }

  /** A glowing ball: glass, pearl, magic. */
  orb(x: number, y: number, z: number, r: number, rgb: string): void {
    this.halo(x, y, z, r * 3.4, rgb, 0.5);
    this.screen();
    const [X, Y, R] = [this.px(x, y), this.py(x, y, z), r * 0.72 * EXT_RES];
    for (const g of [this.g, this.glow]) {
      const gr = g.createRadialGradient(X - R * 0.3, Y - R * 0.35, 0, X, Y, R);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.45, `rgb(${rgb})`);
      gr.addColorStop(1, `rgba(${rgb},0.75)`);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(X, Y, R, 0, 7);
      g.fill();
    }
    this.mark(x, y, z + r, r);
  }

  /** Turned stone: profile of [radius, height] from the ground up. Equal heights make a ledge. */
  lathe(x: number, y: number, prof: readonly (readonly [number, number])[], col: RGB, opt: { top?: RGB; flutes?: number; bands?: readonly (readonly [number, RGB])[] } = {}): void {
    this.screen();
    const g = this.g;
    const cx = this.px(x, y);
    const R = (r: number): number => r * 0.7071 * EXT_RES;
    const wipe = (path: (q: G) => void): void => {
      path(this.glow);
      this.glow.globalCompositeOperation = 'destination-out';
      this.glow.fill();
      this.glow.globalCompositeOperation = 'source-over';
    };
    const disc = (r: number, z: number, c: RGB): void => {
      const path = (q: G): void => {
        q.beginPath();
        q.ellipse(cx, this.py(x, y, z), R(r), R(r) / 2, 0, 0, 7);
      };
      wipe(path);
      path(g);
      g.fillStyle = css(c);
      g.fill();
    };
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, z0] = prof[i];
      const [r1, z1] = prof[i + 1];
      if (z1 - z0 < 0.001) {
        if (r1 < r0) disc(r0, z0, lighter(col, 0.24));
        continue;
      }
      const [a, b, y0, y1] = [R(r0), R(r1), this.py(x, y, z0), this.py(x, y, z1)];
      const path = (q: G): void => {
        q.beginPath();
        q.moveTo(cx - a, y0);
        q.ellipse(cx, y0, a, a / 2, 0, Math.PI, 0, true);
        q.lineTo(cx + b, y1);
        q.ellipse(cx, y1, b, b / 2, 0, 0, Math.PI, true);
        q.closePath();
      };
      wipe(path);
      path(g);
      // faces turned to the sky are lighter, overhangs darker
      const slope = (r0 - r1) / (z1 - z0);
      const c = slope > 0 ? lighter(col, Math.min(0.25, slope * 0.25)) : darker(col, Math.min(0.35, -slope * 0.3));
      const m = Math.max(a, b);
      const gr = g.createLinearGradient(cx - m, 0, cx + m, 0);
      gr.addColorStop(0, css(darker(c, 0.06)));
      gr.addColorStop(0.26, css(lighter(c, 0.24)));
      gr.addColorStop(0.55, css(c));
      gr.addColorStop(1, css(mixRgb(darker(c, 0.5), INK, 0.2)));
      g.fillStyle = gr;
      g.fill();
      g.strokeStyle = gr;
      g.lineWidth = 0.8;
      g.stroke();
      if (opt.flutes && z1 - z0 > 0.4) {
        g.lineWidth = 1.4;
        for (let j = 1; j < opt.flutes; j++) {
          const t = Math.cos((j / opt.flutes) * Math.PI);
          const d = Math.sin((j / opt.flutes) * Math.PI) / 2;
          g.strokeStyle = css(darker(c, 0.5), 0.35);
          g.beginPath();
          g.moveTo(cx - t * a, y0 + d * a);
          g.lineTo(cx - t * b, y1 + d * b);
          g.stroke();
        }
      }
    }
    const [rt, zt] = prof[prof.length - 1];
    if (rt > 0.01) {
      disc(rt, zt, opt.top ?? lighter(col, 0.26));
      g.strokeStyle = css(lighter(col, 0.5), 0.5);
      g.lineWidth = 1;
      g.stroke();
    }
    for (const [z, c] of opt.bands ?? []) {
      let r = prof[0][0];
      for (let i = 0; i + 1 < prof.length; i++) if (z >= prof[i][1] && z <= prof[i + 1][1] && prof[i + 1][1] > prof[i][1]) r = prof[i][0] + ((prof[i + 1][0] - prof[i][0]) * (z - prof[i][1])) / (prof[i + 1][1] - prof[i][1]);
      const gr = g.createLinearGradient(cx - R(r), 0, cx + R(r), 0);
      gr.addColorStop(0, css(c));
      gr.addColorStop(0.3, css(lighter(c, 0.5)));
      gr.addColorStop(1, css(darker(c, 0.5)));
      g.strokeStyle = gr;
      g.lineWidth = 0.045 * EXT_RES;
      g.beginPath();
      g.ellipse(cx, this.py(x, y, z), R(r) + 0.6, R(r) / 2 + 0.3, 0, 0, Math.PI);
      g.stroke();
    }
    for (const [r, z] of prof) this.mark(x, y, z, r);
  }

  /** A six sided crystal, tip at height h leaning by (lx, ly). */
  crystal(x: number, y: number, r: number, h: number, col: RGB, lx = 0, ly = 0, shine = 0.55, z0 = 0): void {
    const n = 6;
    const a0 = this.r();
    const cut = h * (0.62 + this.r() * 0.12);
    const P = (i: number, q: number, z: number): V3 => {
      const a = a0 + (i / n) * Math.PI * 2;
      return [x + Math.cos(a) * r * q + lx * (z / h), y + Math.sin(a) * r * q + ly * (z / h), z0 + z];
    };
    const tip: V3 = [x + lx, y + ly, z0 + h];
    const seen: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + 0.5) / n) * Math.PI * 2;
      const f = Math.cos(a) + Math.sin(a);
      if (f > -0.35) seen.push([i, f]);
    }
    seen.sort((p, q) => p[1] - q[1]);
    for (const [i] of seen) {
      const a = a0 + ((i + 0.5) / n) * Math.PI * 2;
      // light from the west: faces toward the south-west are bright
      const l = -0.7 * Math.cos(a) + 0.5 * Math.sin(a);
      const c = l > 0 ? lighter(col, l * 0.5) : darker(col, -l * 0.5);
      const f: V3[] = [P(i, 0.8, 0), P(i + 1, 0.8, 0), P(i + 1, 1, cut), P(i, 1, cut)];
      const up: V3[] = [P(i, 1, cut), P(i + 1, 1, cut), tip];
      this.poly(f, css(c));
      this.poly(up, css(lighter(c, 0.28)));
      if (shine) {
        for (const [pts, q] of [[f, shine * 0.7], [up, shine]] as const) {
          this.glow.beginPath();
          for (const p of pts) this.glow.lineTo(this.px(p[0], p[1]), this.py(p[0], p[1], p[2]));
          this.glow.closePath();
          this.glow.fillStyle = css(lighter(c, 0.3), q);
          this.glow.fill();
        }
        this.hasGlow = true;
      }
      this.line(P(i, 0.82, 0.02), P(i, 1, cut), css(lighter(c, 0.7), 0.55), 0.01);
      this.line(P(i, 1, cut), tip, css(lighter(c, 0.8), 0.6), 0.01);
    }
    this.tall = Math.max(this.tall, z0 + h);
  }

  /** Round clump of leaves (or coral, moss): dark below, lit from the upper left. r in tiles. */
  leaves(x: number, y: number, z: number, r: number, col: RGB, n = 60, leaf = 0.085, flat = 0.8): void {
    this.screen();
    const g = this.g;
    const X = this.px(x, y);
    const Y = this.py(x, y, z);
    const R = r * 0.72 * EXT_RES;
    const q = leaf * EXT_RES;
    this.glow.globalCompositeOperation = 'destination-out';
    this.glow.beginPath();
    this.glow.ellipse(X, Y, R, R * flat, 0, 0, 7);
    this.glow.fill();
    this.glow.globalCompositeOperation = 'source-over';
    const tones: [RGB, number, number, number][] = [
      [darker(col, 0.55), 1, 0, 0.1],
      [darker(col, 0.28), 0.9, -0.05, 0.02],
      [col, 0.76, -0.12, -0.1],
      [lighter(col, 0.2), 0.55, -0.24, -0.24],
      [lighter(col, 0.42), 0.32, -0.34, -0.36],
    ];
    g.fillStyle = css(darker(col, 0.5));
    g.beginPath();
    g.ellipse(X, Y + R * 0.05, R * 0.88, R * flat * 0.88, 0, 0, 7);
    g.fill();
    for (const [c, sp, dx, dy] of tones) {
      const m = Math.round(n * (0.4 + sp * 0.6));
      for (let i = 0; i < m; i++) {
        const a = this.r() * 6.283;
        const d = Math.sqrt(this.r()) * sp * R;
        g.fillStyle = css(this.r() > 0.5 ? c : mixRgb(c, darker(col, 0.3), 0.25));
        g.beginPath();
        g.ellipse(X + dx * R + Math.cos(a) * d, Y + (dy * R + Math.sin(a) * d) * flat, q * (0.6 + this.r() * 0.6), q * 0.42, a + this.r(), 0, 7);
        g.fill();
      }
    }
    this.mark(x, y, z + r * flat, r * 0.8);
  }

  /** Tapered branch through points in space. */
  branch(pts: readonly V3[], w0: number, w1: number, col: RGB): void {
    this.screen();
    const g = this.g;
    const P = pts.map((p) => [this.px(p[0], p[1]), this.py(p[0], p[1], p[2])] as const);
    const N = 26;
    const at = (t: number): [number, number] => {
      // Catmull-Rom through the points
      const f = t * (P.length - 1);
      const i = Math.min(P.length - 2, Math.floor(f));
      const u = f - i;
      const p = (j: number): readonly [number, number] => P[Math.max(0, Math.min(P.length - 1, j))];
      const c = (d: 0 | 1): number => {
        const [a, b, e, h] = [p(i - 1)[d], p(i)[d], p(i + 1)[d], p(i + 2)[d]];
        return 0.5 * (2 * b + (e - a) * u + (2 * a - 5 * b + 4 * e - h) * u * u + (3 * b - a - 3 * e + h) * u * u * u);
      };
      return [c(0), c(1)];
    };
    const L: [number, number][] = [];
    const M: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const [x, y] = at(i / N);
      const [xb, yb] = at(Math.min(1, i / N + 0.02));
      const [xa, ya] = at(Math.max(0, i / N - 0.02));
      const l = Math.hypot(xb - xa, yb - ya) || 1;
      const w = ((w0 + (w1 - w0) * (i / N)) * EXT_RES * 0.72) / 2;
      const nx = (-(yb - ya) / l) * w;
      const ny = ((xb - xa) / l) * w;
      L.push([x + nx, y + ny]);
      M.push([x - nx, y - ny]);
    }
    const shape = (q: G, a: [number, number][], b: [number, number][]): void => {
      q.beginPath();
      for (const p of a) q.lineTo(...p);
      for (const p of [...b].reverse()) q.lineTo(...p);
      q.closePath();
    };
    shape(this.glow, L, M);
    this.glow.globalCompositeOperation = 'destination-out';
    this.glow.fill();
    this.glow.globalCompositeOperation = 'source-over';
    shape(g, L, M);
    g.fillStyle = css(col);
    g.fill();
    g.strokeStyle = css(darker(col, 0.6), 0.7);
    g.lineWidth = 1.2;
    g.stroke();
    const mid = (f: number): [number, number][] => L.map((p, i) => [p[0] + (M[i][0] - p[0]) * f, p[1] + (M[i][1] - p[1]) * f]);
    // the side whose normal points right / down is the dark one
    const right = L[N / 2][0] > M[N / 2][0];
    shape(g, right ? L : M, mid(right ? 0.45 : 0.55));
    g.fillStyle = css(mixRgb(darker(col, 0.5), INK, 0.2), 0.6);
    g.fill();
    shape(g, right ? M : L, mid(right ? 0.78 : 0.22));
    g.fillStyle = css(lighter(col, 0.35), 0.55);
    g.fill();
    for (const p of pts) this.mark(p[0], p[1], p[2], 0.08);
  }

  /** Hanging cloth on the current plane: top centre (x, y), `cut` = the lower edge. */
  cloth(x: number, y: number, w: number, h: number, col: RGB, trim: RGB, cut: 'point' | 'swallow' | 'round' | 'torn' = 'point'): void {
    const [a, b, lo] = [x - w / 2, x + w / 2, y - h];
    const t = h * 0.16;
    const edge = cut === 'point' ? `L${b} ${lo + t}L${x} ${lo}L${a} ${lo + t}` : cut === 'swallow' ? `L${b} ${lo}L${x} ${lo + t}L${a} ${lo}` : cut === 'round' ? `L${b} ${lo + t}Q${x} ${lo - t} ${a} ${lo + t}` : `L${b} ${lo + t}L${x + w * 0.3} ${lo + t * 0.3}L${x + w * 0.12} ${lo + t * 1.5}L${x - w * 0.1} ${lo}L${x - w * 0.28} ${lo + t * 1.2}L${a} ${lo + t * 0.4}`;
    const d = `M${a} ${y}L${b} ${y}${edge}Z`;
    this.vol(d, col, a, b, 0.01, 0.3);
    const g = this.g;
    g.save();
    g.clip(new Path2D(d));
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.1)' : 'rgba(16,10,36,0.2)';
      g.fillRect(a + (w * (i + 0.6)) / 3.4, lo - 1, w * 0.12, h + 2);
    }
    g.strokeStyle = css(trim);
    g.lineWidth = w * 0.12;
    g.stroke(new Path2D(d));
    g.restore();
  }

  /** Skirt of soft darkness where a thing meets the ground. */
  foot(x: number, y: number, r: number, a = 0.35): void {
    this.flat(0.004);
    const g = this.g;
    const gr = g.createRadialGradient(x + 0.05, y, r * 0.5, x + 0.08, y, r * 1.25);
    gr.addColorStop(0, css(INK, a));
    gr.addColorStop(1, css(INK, 0));
    g.fillStyle = gr;
    g.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
  }

  /** Box side texture: blotchy stone or metal. */
  worn(col: RGB, a = 0.28, n = 6): (w: number, h: number) => void {
    return (w, h) => blotches(this, 0, 0, w, h, col, a, n);
  }
}

// ---------------------------------------------------------------- statues

export interface FigureLook {
  body: 'robe' | 'armor' | 'tail' | 'dress';
  head?: 'bare' | 'hood' | 'helm' | 'crown' | 'long' | 'sun' | 'moon' | 'skull' | 'mitre' | 'none';
  ears?: boolean;
  horns?: boolean;
  beard?: boolean;
  wings?: 'feather' | 'bat';
  cape?: boolean;
  hold?: 'sword' | 'staff' | 'trident' | 'hammer' | 'bow' | 'book' | 'lantern' | 'scales' | 'bowl' | 'spear' | 'orb' | 'none';
  shield?: boolean;
}

/** A carved figure, `h` tiles tall, standing at z. `gild` = metal parts; `aura` = colour of anything that shines on it. */
export function figure(k: OKit, x: number, y: number, z: number, h: number, col: RGB, gild: RGB, f: FigureLook, aura = ''): void {
  k.up(x, y, z, h);
  const back = darker(col, 0.24);
  const wing = (s: 1 | -1): void => {
    k.up(x, y, z, h * s, h);
    if (f.wings === 'feather') {
      k.vol('M.05 .7C.16 .95 .34 1.08 .42 1.02C.46 .9 .43 .7 .38 .56C.34 .44 .27 .33 .2 .28C.2 .4 .14 .5 .05 .56Z', s > 0 ? darker(col, 0.18) : lighter(col, 0.05), s > 0 ? 0 : 0.5, s > 0 ? 0.5 : 0);
      for (let i = 0; i < 5; i++) k.ink(`M${0.12 + i * 0.05} ${0.66 + i * 0.05}Q${0.2 + i * 0.045} ${0.52 + i * 0.05} ${0.21 + i * 0.045} ${0.36 + i * 0.075}`, css(darker(col, 0.55), 0.6), 0.012);
    } else {
      k.vol('M.05 .68L.2 .98L.46 .92Q.38 .78 .44 .62Q.32 .62 .3 .46Q.2 .54 .06 .5Z', s > 0 ? darker(col, 0.3) : darker(col, 0.12), s > 0 ? 0 : 0.5, s > 0 ? 0.5 : 0);
      k.ink('M.2 .97L.43 .63M.2 .97L.3 .48', css(darker(col, 0.6), 0.7), 0.014);
    }
  };
  if (f.wings) {
    wing(1);
    wing(-1);
    k.up(x, y, z, h);
  }
  if (f.cape) k.vol('M-.13 .72C-.2 .5 -.24 .2 -.23 .01L.23 .01C.24 .2 .2 .5 .13 .72Z', back);
  if (f.hold === 'bow') {
    k.ink('M.2 .16C.4 .34 .4 .66 .2 .86', css(darker(gild, 0.45)), 0.05);
    k.ink('M.2 .16C.4 .34 .4 .66 .2 .86', css(gild), 0.032);
    k.ink('M.2 .16L.2 .86', css(lighter(col, 0.4), 0.8), 0.008);
  }
  const folds = (d: string): void => {
    k.ink(d, css(darker(col, 0.55), 0.6), 0.013);
    k.g.save();
    k.g.translate(-0.013, 0);
    k.ink(d, css(lighter(col, 0.5), 0.4), 0.008);
    k.g.restore();
  };
  if (f.body === 'robe' || f.body === 'dress') {
    const wide = f.body === 'dress' ? 0.21 : 0.165;
    k.vol(`M${-wide} 0C${0.01 - wide} .2 -.09 .38 -.085 .52L-.13 .7C-.1 .77 -.05 .785 0 .785C.05 .785 .1 .77 .13 .7L.085 .52C.09 .38 ${wide - 0.01} .2 ${wide} 0Q0 -.035 ${-wide} 0Z`, col);
    folds('M-.05 .5Q-.06 .2 -.1 .01M0 .48Q.01 .2 -.02 -.01M.05 .5Q.07 .2 .09 .01');
    k.ink('M-.09 .52Q0 .49 .09 .52', css(gild), 0.026);
  } else if (f.body === 'tail') {
    k.vol('M-.09 .56C-.11 .4 -.14 .34 -.05 .27C.05 .2 .2 .24 .23 .14C.25 .03 .05 -.02 -.1 0C-.26 .02 -.3 .12 -.2 .17C-.12 .2 0 .1 .1 .1C.12 .14 -.02 .14 -.1 .2C-.2 .28 -.16 .4 -.12 .56Z', mixRgb(col, gild, 0.12), -0.3, 0.26);
    k.ink('M-.13 .3Q-.05 .24 .06 .22M-.02 .06Q.1 .03 .2 .1M-.24 .11Q-.18 .06 -.1 .05', css(darker(col, 0.5), 0.55), 0.012);
    k.vol('M-.1 .5L-.13 .7C-.1 .77 -.05 .785 0 .785C.05 .785 .1 .77 .13 .7L.1 .5Q0 .44 -.1 .5Z', col);
    k.ink('M-.1 .53Q0 .48 .1 .53', css(gild), 0.03);
  } else {
    k.vol('M-.12 0L-.105 .44L.105 .44L.12 0L.035 0L.01 .34L-.01 .34L-.035 0Z', darker(col, 0.08));
    k.vol('M-.13 .36L-.115 .5L.115 .5L.13 .36L.05 .4L0 .33L-.05 .4Z', col);
    k.vol('M-.1 .47L-.14 .68Q-.1 .78 0 .785Q.1 .78 .14 .68L.1 .47Z', col);
    folds('M0 .74L0 .5M-.1 .6Q0 .56 .1 .6');
    k.ink('M-.1 .49L.1 .49', css(gild), 0.026);
    for (const s of [-1, 1]) k.vol(`M${s * 0.09} .76Q${s * 0.2} .76 ${s * 0.19} .64Q${s * 0.13} .62 ${s * 0.09} .66Z`, lighter(col, 0.06));
  }
  // arms
  const front = f.hold === 'sword' || f.hold === 'hammer' || f.hold === 'book' || f.hold === 'bowl' || f.hold === 'orb';
  if (front) {
    k.vol('M-.14 .7C-.2 .58 -.16 .48 -.03 .47L-.02 .51C-.09 .53 -.1 .6 -.08 .68Z', col, -0.2, 0);
    k.vol('M.14 .7C.2 .58 .16 .48 .03 .47L.02 .51C.09 .53 .1 .6 .08 .68Z', darker(col, 0.14), 0, 0.2);
  } else {
    k.vol('M.13 .7C.22 .62 .24 .56 .2 .46L.155 .48C.17 .55 .12 .6 .08 .66Z', darker(col, 0.12), 0.05, 0.25);
    k.vol(f.hold === 'scales' ? 'M-.13 .7C-.26 .7 -.3 .74 -.32 .82L-.27 .84C-.24 .78 -.18 .76 -.09 .75Z' : 'M-.13 .7C-.2 .58 -.19 .5 -.16 .4L-.115 .42C-.12 .52 -.12 .6 -.07 .66Z', col, -0.3, 0);
  }
  const metal = css(gild);
  const dim = css(darker(gild, 0.45));
  switch (f.hold) {
    case 'sword':
      k.vol('M-.026 .46L-.02 .06L0 0L.02 .06L.026 .46Z', lighter(gild, 0.1), -0.03, 0.03, 0.008);
      k.ink('M-.1 .47L.1 .47', dim, 0.045);
      k.ink('M-.1 .475L.1 .475', metal, 0.026);
      k.ink('M0 .47L0 .58', metal, 0.034);
      break;
    case 'hammer':
      k.ink('M0 .1L0 .56', dim, 0.05);
      k.vol('M-.15 .02L.15 .02L.15 .17L-.15 .17Z', gild, -0.15, 0.15);
      break;
    case 'staff':
    case 'spear':
    case 'trident': {
      const top = f.hold === 'staff' ? 0.9 : 1.02;
      k.ink(`M.2 0L.2 ${top}`, dim, 0.04);
      k.ink(`M.194 0L.194 ${top}`, metal, 0.022);
      if (f.hold === 'staff') {
        k.ink('M.2 .88Q.12 .92 .14 1.0Q.2 1.08 .26 1.0Q.28 .92 .2 .88', metal, 0.022);
        if (aura) k.emit('M.158 .97a.042 .042 0 1 0 .084 0a.042 .042 0 1 0 -.084 0Z', aura);
      } else if (f.hold === 'spear') k.vol('M.2 1.2L.155 1.05L.2 1L.245 1.05Z', lighter(gild, 0.15), 0.15, 0.25, 0.008);
      else k.ink('M.1 1.2L.1 1.04Q.2 .98 .3 1.04L.3 1.2M.2 1L.2 1.24', metal, 0.028);
      break;
    }
    case 'lantern':
      k.ink('M.18 .47L.18 .38', dim, 0.016);
      k.vol('M.12 .22L.24 .22L.22 .38L.14 .38Z', darker(gild, 0.3), 0.12, 0.24);
      if (aura) k.emit('M.145 .24L.215 .24L.205 .35L.155 .35Z', aura);
      break;
    case 'scales':
      k.ink('M-.46 .86L-.14 .86M-.44 .86L-.5 .7M-.44 .86L-.38 .7M-.16 .86L-.22 .7M-.16 .86L-.1 .7', metal, 0.014);
      k.vol('M-.52 .7L-.36 .7Q-.44 .62 -.52 .7Z', gild, -0.52, -0.36, 0.008);
      k.vol('M-.24 .7L-.08 .7Q-.16 .62 -.24 .7Z', gild, -0.24, -0.08, 0.008);
      break;
    case 'book':
      k.vol('M-.1 .46Q-.05 .5 0 .47Q.05 .5 .1 .46L.1 .57Q.05 .61 0 .58Q-.05 .61 -.1 .57Z', lighter(gild, 0.25), -0.1, 0.1);
      k.ink('M0 .47L0 .58', dim, 0.012);
      break;
    case 'bowl':
      k.vol('M-.1 .55L.1 .55Q.08 .45 0 .45Q-.08 .45 -.1 .55Z', gild, -0.1, 0.1);
      if (aura) k.emit('M-.08 .555Q0 .59 .08 .555Q0 .53 -.08 .555Z', aura);
      break;
    case 'orb':
      if (aura) k.emit('M-.055 .54a.055 .055 0 1 0 .11 0a.055 .055 0 1 0 -.11 0Z', aura);
      break;
  }
  if (f.shield) {
    k.vol('M-.27 .5Q-.17 .54 -.07 .5L-.07 .32Q-.09 .2 -.17 .14Q-.25 .2 -.27 .32Z', gild, -0.27, -0.07);
    k.ink('M-.17 .49L-.17 .19M-.25 .38L-.09 .38', dim, 0.018);
  }
  k.mark(x, y, z + h * 1.02, h * 0.15);
  // head
  if (f.head === 'none') return;
  if (f.head === 'long') k.vol('M-.085 .92C-.13 .8 -.14 .66 -.1 .56L.1 .56C.14 .66 .13 .8 .085 .92Q0 1.02 -.085 .92Z', darker(col, 0.2));
  if (f.head === 'hood') {
    k.vol('M-.12 .74Q-.12 .98 0 1Q.12 .98 .12 .74Q0 .7 -.12 .74Z', darker(col, 0.05));
    k.fill('M-.066 .77Q-.066 .93 0 .94Q.066 .93 .066 .77Q0 .74 -.066 .77Z', css(INK, 0.85));
    if (aura) k.emit('M-.036 .855a.012 .012 0 1 0 .024 0a.012 .012 0 1 0 -.024 0ZM.012 .855a.012 .012 0 1 0 .024 0a.012 .012 0 1 0 -.024 0Z', aura);
  } else if (f.head === 'skull') {
    k.vol('M-.075 .9Q-.075 .99 0 .99Q.075 .99 .075 .9Q.075 .85 .045 .84L.04 .78L-.04 .78L-.045 .84Q-.075 .85 -.075 .9Z', lighter(col, 0.3), -0.08, 0.08);
    k.fill('M-.05 .885a.02 .022 0 1 0 .04 0a.02 .022 0 1 0 -.04 0ZM.01 .885a.02 .022 0 1 0 .04 0a.02 .022 0 1 0 -.04 0Z', css(INK));
  } else {
    if (f.ears) k.vol('M-.06 .9L-.17 .96L-.065 .84ZM.06 .9L.17 .96L.065 .84Z', col, -0.17, 0.17, 0.008);
    k.vol('M-.034 .74L-.034 .8L.034 .8L.034 .74Z', darker(col, 0.2), -0.04, 0.04, 0);
    k.vol('M-.07 .9C-.07 .985 .07 .985 .07 .9C.07 .84 .04 .79 0 .785C-.04 .79 -.07 .84 -.07 .9Z', col, -0.08, 0.08);
    k.ink('M-.045 .885L-.015 .88M.045 .885L.015 .88M0 .88L-.008 .85M-.018 .825L.018 .825', css(darker(col, 0.6), 0.75), 0.011);
    if (f.beard) k.vol('M-.07 .86Q-.08 .7 0 .6Q.08 .7 .07 .86Q0 .8 -.07 .86Z', lighter(col, 0.14), -0.08, 0.08);
    if (f.head === 'long' || f.head === 'crown' || f.head === 'sun' || f.head === 'moon') k.vol('M-.082 .88Q-.09 .995 0 1Q.09 .995 .082 .88Q.05 .95 0 .95Q-.05 .95 -.082 .88Z', darker(col, 0.15), -0.09, 0.09, 0.008);
    if (f.head === 'helm') {
      k.vol('M-.084 .84L-.084 .92Q-.07 1.01 0 1.01Q.07 1.01 .084 .92L.084 .84L.05 .86L.05 .91L-.05 .91L-.05 .86Z', gild, -0.09, 0.09);
      k.vol('M-.015 1L-.02 1.09Q.06 1.08 .11 .98L.02 1.02Z', lighter(gild, 0.1), -0.02, 0.11, 0.008);
    }
    if (f.head === 'crown') k.vol('M-.08 .95L-.09 1.05L-.045 1L0 1.075L.045 1L.09 1.05L.08 .95Q0 .92 -.08 .95Z', gild, -0.09, 0.09, 0.008);
    if (f.head === 'mitre') k.vol('M-.08 .93L-.075 1.03L0 1.14L.075 1.03L.08 .93Q0 .9 -.08 .93Z', gild, -0.09, 0.09, 0.008);
  }
  if (f.horns) k.vol('M-.05 .97C-.12 .99 -.14 1.06 -.1 1.14C-.17 1.1 -.19 .98 -.07 .92ZM.05 .97C.12 .99 .14 1.06 .1 1.14C.17 1.1 .19 .98 .07 .92Z', darker(col, 0.35), -0.18, 0.18, 0.008);
  if (f.head === 'sun') {
    let d = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      const p = (b: number, q: number): string => `${(Math.cos(a + b) * q).toFixed(3)} ${(0.9 + Math.sin(a + b) * q).toFixed(3)}`;
      if (a > 3.6 && a < 5.9) continue;
      d += `M${p(-0.12, 0.13)}L${p(0, 0.22)}L${p(0.12, 0.13)}Z`;
    }
    k.fill(d, css(gild));
    k.ink('M-.12 .86A.125 .125 0 0 1 .12 .86', css(gild), 0.022);
    if (aura) k.emit(d, aura, 0.7);
  }
  if (f.head === 'moon') {
    const d = 'M-.09 .97A.13 .13 0 1 0 .09 .97A.1 .1 0 1 1 -.09 .97Z';
    k.g.save();
    k.glow.save();
    k.g.translate(0, 0.04);
    k.glow.translate(0, 0.04);
    k.fill(d, css(gild));
    if (aura) k.emit(d, aura, 0.7);
    k.g.restore();
    k.glow.restore();
  }
}

// ---------------------------------------------------------------- cache

const MAX_PX = 14_000_000;
const cache = new Map<string, ObjectSprite & { area: number }>();
let area = 0;
let builds = 0;
/** Paint budget per frame: a street coming into view fills over a few frames instead of one long one. */
export function objectsFrame(): void {
  builds = 0;
}
export const objectStats = { ms: 0, max: 0, n: 0, area: 0 };

/** Paints a w × h tile footprint once; null when this frame's budget is spent. */
export function objectSprite(key: string, w: number, h: number, zMax: number, paint: (k: OKit) => void, budget = 5): ObjectSprite | null {
  const art = hasArt(`landmarks/${key}`) ? artImage(`landmarks/${key}`) : null;
  const id = art ? `i:${key}` : key;
  const hit = cache.get(id);
  if (hit) {
    cache.delete(id);
    cache.set(id, hit);
    return hit;
  }
  if (builds >= budget) return null;
  builds++;
  const t0 = performance.now();
  let seed = 11;
  for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  const k = new OKit(w, h, zMax, seed);
  paint(k);
  k.screen();
  let sp: ObjectSprite;
  if (art) {
    const vw = (w + h) / 2;
    const vh = (vw * art.naturalHeight) / art.naturalWidth;
    const ay = vh * 0.98 - (w + h) / 4;
    sp = { c: art, glow: null, w: vw, h: vh, ax: h / 2, ay, top: new Float32Array(Math.ceil(vw * 8)).fill(0), fx: [], lights: k.lights, tall: ay / ISO_LIFT };
  } else sp = { c: k.c, glow: k.hasGlow ? k.glowC : null, w: k.c.width / EXT_RES, h: k.c.height / EXT_RES, ax: k.ax, ay: k.ay, top: k.top, fx: k.fx, lights: k.lights, tall: k.tall || zMax * 0.7 };
  const px = k.c.width * k.c.height * (sp.glow ? 2 : 1);
  if (!k.hasGlow) k.glowC.width = 0;
  cache.set(id, { ...sp, area: px });
  area += px;
  for (const [o, v] of cache) {
    if (area <= MAX_PX) break;
    if (o === id) continue;
    area -= v.area;
    cache.delete(o);
  }
  const ms = performance.now() - t0;
  objectStats.ms += ms;
  objectStats.n++;
  objectStats.max = Math.max(objectStats.max, ms);
  objectStats.area = area;
  return cache.get(id)!;
}

/** Small round sprite of soft light, tinted; shared by every live effect. */
const puffs = new Map<string, HTMLCanvasElement>();
export function puff(rgb: string): HTMLCanvasElement {
  let c = puffs.get(rgb);
  if (!c) {
    const [cv, g] = canvasOf(48, 48);
    const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, `rgba(${rgb},1)`);
    gr.addColorStop(0.35, `rgba(${rgb},0.55)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 48, 48);
    puffs.set(rgb, (c = cv));
  }
  return c;
}
