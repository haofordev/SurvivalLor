/**
 * Pixel-art rasterizer for characters and monsters (RPG overhaul 2026-12-18).
 *
 * Figures are still posed as small 3D rigs (model units = tiles: forward f, right r, up u around the foot point), but
 * instead of vector strokes every part is rasterized into a low-resolution pixel buffer (PPU pixels per tile) with a
 * z-buffer, per-pixel lighting quantized to 3–4 tone ramps (hue-shifted shadows and highlights), internal contour
 * lines where parts overlap, and a dark outer outline. The buffer is cropped and stored in a canvas, then drawn scaled
 * up without smoothing (see cache.ts / characters.ts). Building happens only on cache misses.
 *
 * Camera: orthographic, looking down PITCH (30°, the 2:1 isometric ground), the figure turned to a screen facing
 * angle s (0 = screen right, π/2 = toward the viewer / screen down).
 */

export const PPU = 44;
const PITCH = Math.PI / 6;
const CP = Math.cos(PITCH);
const SP = Math.sin(PITCH);
/** Light direction in camera space (x right, y up, z toward the viewer): from the top left, a bit frontal. */
const LX = -0.48;
const LY = 0.66;
const LZ = 0.58;
const LN = Math.hypot(LX, LY, LZ);
const Lx = LX / LN;
const Ly = LY / LN;
const Lz = LZ / LN;

// ---------------------------------------------------------------- colours

export function packRgb(r: number, g: number, b: number, a = 255): number {
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function hexRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h: number;
  if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** Moves hue h toward target by up to `by` degrees. */
function hueToward(h: number, target: number, by: number): number {
  let d = ((target - h + 540) % 360) - 180;
  if (Math.abs(d) > by) d = Math.sign(d) * by;
  return h + d;
}

export interface Mat {
  id: number;
  /** Tones: 0 shadow, 1 base, 2 light, 3 highlight (shiny only), 4 contour line, 5 outline ink. */
  c: Uint32Array;
  shiny: boolean;
  flat: boolean;
  emissive: boolean;
  /** "r,g,b" of the base colour (glows). */
  rgb: string;
}

const MATS: Mat[] = [];
const MAT_BY_KEY = new Map<string, Mat>();

export interface MatOpts {
  shiny?: boolean;
  flat?: boolean;
  emissive?: boolean;
  /** See-through material (slime gel, fins): 0..1, missing = opaque. */
  alpha?: number;
  /** Skin: warm, light shadows and thin contour, as in painted figures. */
  soft?: boolean;
}

/** A material (tone ramp) from a base #rrggbb colour; cached. */
export function mat(hex: string, o: MatOpts = {}): Mat {
  const key = `${hex}|${o.shiny ? 1 : 0}${o.flat ? 1 : 0}${o.emissive ? 1 : 0}${o.soft ? 's' : ''}${o.alpha ? `|${o.alpha}` : ''}`;
  let m = MAT_BY_KEY.get(key);
  if (m) return m;
  const [r, g, b] = hexRgb(hex);
  const [h, s, l] = rgbHsl(r, g, b);
  const c = new Uint32Array(6);
  const tone = (hh: number, ss: number, ll: number) => {
    const [rr, gg, bb] = hslRgb(hh, ss, ll);
    return packRgb(rr, gg, bb);
  };
  const base = packRgb(r, g, b);
  if (o.emissive) {
    c[0] = tone(h, s, l * 0.85);
    c[1] = base;
    c[2] = tone(h, s * 0.8, l + (1 - l) * 0.45);
    c[3] = tone(h, s * 0.5, l + (1 - l) * 0.75);
  } else if (o.flat) {
    c[0] = c[1] = c[2] = c[3] = base;
  } else if (o.soft) {
    c[0] = tone(hueToward(h, 0, 7), s * 0.82, l * 0.86);
    c[1] = base;
    c[2] = c[3] = tone(hueToward(h, 45, 6), s, l + (1 - l) * 0.3);
  } else {
    c[0] = tone(hueToward(h, 250, 9), Math.min(1, s * 0.92 + 0.04), l * 0.68);
    c[1] = base;
    c[2] = tone(hueToward(h, 50, 8), s * 0.95, l + (1 - l) * (o.shiny ? 0.32 : 0.24));
    c[3] = tone(hueToward(h, 55, 10), s * 0.55, l + (1 - l) * 0.7);
  }
  c[4] = tone(hueToward(h, 255, 20), Math.min(1, s * 0.9 + 0.08), l * 0.38);
  if (o.soft) c[4] = tone(hueToward(h, 355, 12), s * 0.6, l * 0.55);
  c[5] = tone(hueToward(h, 265, 26), Math.min(0.6, s * 0.7 + 0.1), Math.min(0.13, l * 0.24));
  if (o.alpha) for (let i = 0; i < 6; i++) c[i] = ((Math.round(255 * (i < 4 ? o.alpha : Math.min(1, o.alpha + 0.18))) << 24) | (c[i] & 0xffffff)) >>> 0;
  m = { id: MATS.length, c, shiny: !!o.shiny, flat: !!o.flat, emissive: !!o.emissive, rgb: `${r},${g},${b}` };
  MATS.push(m);
  MAT_BY_KEY.set(key, m);
  return m;
}

// ---------------------------------------------------------------- sample passed to part shaders

/** A surface pixel being painted: model point and normal (pre-pose-transform model frame), param t / uv. */
export interface Sample {
  f: number;
  r: number;
  u: number;
  nf: number;
  nr: number;
  nu: number;
  /** Capsule: 0 at the first end, 1 at the second. Polygon: uv. */
  t: number;
  v: number;
  /** Pixel coordinates in the buffer. */
  x: number;
  y: number;
}

/** Returns the material to paint (undefined = the part's own, null = leave the pixel empty). */
export type Shader = (s: Sample) => Mat | null | undefined;

/** A finished, cropped sprite. ox, oy = the foot point inside the canvas (sprite px). */
export interface PixelSprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  ox: number;
  oy: number;
  /** Emissive glow points (x, y, r in sprite px, relative to the canvas) and their rgb. */
  glow: number[];
  glowRgb: string[];
  /** Pixels per PPU pixel (people are drawn finer than props and beasts); missing = 1. */
  res?: number;
  /** Approximate pixel area (cache accounting). */
  area: number;
  /** Last use, on the clock of its cache group (cache.ts). */
  used?: number;
  /** Lazily made silhouette tints, by colour. */
  tints?: Map<string, HTMLCanvasElement>;
  /** Named anchor points (sprite px in the canvas): 'tip' = weapon tip, 'hand', 'head'. */
  pts?: Record<string, [number, number]>;
}

// ---------------------------------------------------------------- the raster

export class Raster {
  W = 0;
  H = 0;
  col = new Uint32Array(0);
  dep = new Float32Array(0);
  mid = new Uint16Array(0);
  pid = new Uint16Array(0);
  /** Material that already brings its own outline (rendered figures), −1 = none. Reset by begin. */
  noInk = -1;
  private ax = 0;
  private ay = 0;
  private cs = 1;
  private sn = 0;
  private k = 1;
  private fc = 1;
  private fs = 0;
  private ppu = PPU;
  private res = 1;
  private part = 0;
  /** Pose offsets added to every point (model units). */
  offF = 0;
  offR = 0;
  offU = 0;
  /** Flat two-tone shading (people) instead of the rounder one of beasts and things. Reset by begin. */
  cel = false;
  /** Height factor (gel bodies stretch and flatten), 1 = none. */
  squash = 1;
  readonly glow: number[] = [];
  readonly glowRgb: string[] = [];
  readonly pts: Record<string, [number, number]> = {};
  private readonly s: Sample = { f: 0, r: 0, u: 0, nf: 0, nr: 0, nu: 0, t: 0, v: 0, x: 0, y: 0 };
  // projection scratch
  px = 0;
  py = 0;
  pz = 0;

  /**
   * Starts a sprite: buffer W × H, foot at (ax, ay), facing screen angle `facing`, model scale k, fall angle (0
   * standing, π/2 lying on its back).
   */
  begin(W: number, H: number, ax: number, ay: number, facing: number, k = 1, fall = 0, res = 1): void {
    this.res = res;
    this.ppu = PPU * res;
    if (res !== 1) {
      W = Math.ceil(W * res);
      H = Math.ceil(H * res);
      ax = Math.round(ax * res);
      ay = Math.round(ay * res);
    }
    if (this.col.length < W * H) {
      this.col = new Uint32Array(W * H);
      this.dep = new Float32Array(W * H);
      this.mid = new Uint16Array(W * H);
      this.pid = new Uint16Array(W * H);
    }
    this.W = W;
    this.H = H;
    this.col.fill(0, 0, W * H);
    this.dep.fill(-1e9, 0, W * H);
    this.pid.fill(0, 0, W * H);
    this.ax = ax;
    this.ay = ay;
    this.cs = Math.cos(facing);
    this.sn = Math.sin(facing);
    this.k = k;
    this.fc = Math.cos(fall);
    this.fs = Math.sin(fall);
    this.part = 0;
    this.offF = this.offR = this.offU = 0;
    this.squash = 1;
    this.cel = false;
    this.noInk = -1;
    this.glow.length = 0;
    this.glowRgb.length = 0;
    for (const key in this.pts) delete this.pts[key];
  }

  /** Foot point in the buffer. */
  get footX(): number {
    return this.ax;
  }
  get footY(): number {
    return this.ay;
  }

  /** Facing toward the viewer: +1 front, −1 back. */
  get toward(): number {
    return this.sn;
  }

  /** Side component of the facing on screen: +1 facing screen right. */
  get side(): number {
    return this.cs;
  }

  /** Projects a model point into px, py (buffer px) and pz (depth px, bigger = nearer). */
  proj(f: number, r: number, u: number): void {
    f += this.offF;
    r += this.offR;
    u = (u + this.offU) * this.squash;
    const ff = f * this.fc - u * this.fs;
    const uu = f * this.fs + u * this.fc;
    const k = this.k * this.ppu;
    const camX = ff * this.cs - r * this.sn;
    const tow = ff * this.sn + r * this.cs;
    this.px = this.ax + camX * k;
    this.py = this.ay - (uu * CP - tow * SP) * k;
    this.pz = (tow * CP + uu * SP) * k;
  }

  /** Model direction → camera direction into px (x), py (y up), pz (toward viewer). */
  private dirCam(f: number, r: number, u: number): void {
    const ff = f * this.fc - u * this.fs;
    const uu = f * this.fs + u * this.fc;
    const camX = ff * this.cs - r * this.sn;
    const tow = ff * this.sn + r * this.cs;
    this.px = camX;
    this.py = uu * CP - tow * SP;
    this.pz = tow * CP + uu * SP;
  }

  /** Camera normal → model normal (writes s.nf, s.nr, s.nu). */
  private camToModel(nx: number, ny: number, nz: number): void {
    const u = ny * CP + nz * SP;
    const tow = -ny * SP + nz * CP;
    const f = nx * this.cs + tow * this.sn;
    const r = -nx * this.sn + tow * this.cs;
    const s = this.s;
    s.nf = f * this.fc + u * this.fs;
    s.nu = -f * this.fs + u * this.fc;
    s.nr = r;
  }

  /** Records a named point (model) in buffer px. */
  mark(name: string, f: number, r: number, u: number): void {
    this.proj(f, r, u);
    this.pts[name] = [this.px, this.py];
  }

  /** Starts a new part (contour lines appear between different parts). */
  newPart(): void {
    this.part = (this.part + 1) & 0xffff;
  }

  private tone(m: Mat, lum: number, nz: number): number {
    if (m.flat) return 1;
    if (m.emissive) return lum > 0.55 ? 3 : lum > 0.1 ? 2 : 1;
    let t: number;
    if (this.cel) {
      // painted people: large flat areas, one shadow, a small light
      t = lum < 0.02 ? 0 : lum < (m.shiny ? 0.66 : 0.8) ? 1 : lum < 0.93 || !m.shiny ? 2 : 3;
      return nz < 0.16 && t > 0 ? t - 1 : t;
    }
    if (lum < -0.12) t = 0;
    else if (lum < 0.36) t = 1;
    else if (lum < 0.8 || !m.shiny) t = 2;
    else t = 3;
    if (nz < 0.2 && t > 0) t--; // rim
    return t;
  }

  private put(i: number, z: number, m: Mat, tone: number): void {
    this.col[i] = m.c[tone];
    this.dep[i] = z;
    this.mid[i] = m.id;
    this.pid[i] = this.part;
  }

  /**
   * Tapered capsule from model point A to B with radii ra, rb (model units). sphere = capsule with A = B.
   * New part unless `same`.
   */
  capsule(f1: number, r1: number, u1: number, f2: number, r2: number, u2: number, ra: number, rb: number, m: Mat, fx?: Shader, same = false): void {
    if (!same) this.newPart();
    this.proj(f1, r1, u1);
    const Ax = this.px;
    const Ay = this.py;
    const Az = this.pz;
    this.proj(f2, r2, u2);
    const Bx = this.px;
    const By = this.py;
    const Bz = this.pz;
    const kp = this.k * this.ppu;
    const Ra = Math.max(0.55, ra * kp);
    const Rb = Math.max(0.55, rb * kp);
    const R = Math.max(Ra, Rb);
    const x0 = Math.max(0, Math.floor(Math.min(Ax, Bx) - R - 1));
    const x1 = Math.min(this.W - 1, Math.ceil(Math.max(Ax, Bx) + R + 1));
    const y0 = Math.max(0, Math.floor(Math.min(Ay, By) - R - 1));
    const y1 = Math.min(this.H - 1, Math.ceil(Math.max(Ay, By) + R + 1));
    const dx = Bx - Ax;
    const dy = By - Ay;
    const len2 = dx * dx + dy * dy;
    const s = this.s;
    const W = this.W;
    for (let y = y0; y <= y1; y++) {
      const cy = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const cx = x + 0.5;
        let t = len2 > 1e-6 ? ((cx - Ax) * dx + (cy - Ay) * dy) / len2 : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const qx = Ax + dx * t;
        const qy = Ay + dy * t;
        const rr = Ra + (Rb - Ra) * t;
        const ox = cx - qx;
        const oy = cy - qy;
        const d2 = ox * ox + oy * oy;
        if (d2 > rr * rr) continue;
        const nx = ox / rr;
        const ny = -oy / rr;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const z = Az + (Bz - Az) * t + nz * rr;
        const i = y * W + x;
        if (z <= this.dep[i]) continue;
        let mm: Mat | null | undefined = m;
        if (fx) {
          this.camToModel(nx, ny, nz);
          const rad = ra + (rb - ra) * t;
          s.f = f1 + (f2 - f1) * t + s.nf * rad;
          s.r = r1 + (r2 - r1) * t + s.nr * rad;
          s.u = u1 + (u2 - u1) * t + s.nu * rad;
          s.t = t;
          s.v = 0;
          s.x = x;
          s.y = y;
          mm = fx(s);
          if (mm === null) continue;
          if (mm === undefined) mm = m;
        }
        const lum = nx * Lx + ny * Ly + nz * Lz;
        this.put(i, z, mm, this.tone(mm, lum, nz));
      }
    }
  }

  sphere(f: number, r: number, u: number, rad: number, m: Mat, fx?: Shader, same = false): void {
    this.capsule(f, r, u, f, r, u, rad, rad, m, fx, same);
  }

  /**
   * Triangle with uv (model points). Two-sided; the back side is shaded darker. bias: depth bias in px.
   */
  tri(
    f1: number, r1: number, u1: number,
    f2: number, r2: number, u2: number,
    f3: number, r3: number, u3: number,
    m: Mat,
    uv?: [number, number, number, number, number, number],
    fx?: Shader,
    bias = 0,
  ): void {
    this.proj(f1, r1, u1);
    const x1 = this.px, y1 = this.py, z1 = this.pz;
    this.proj(f2, r2, u2);
    const x2 = this.px, y2 = this.py, z2 = this.pz;
    this.proj(f3, r3, u3);
    const x3 = this.px, y3 = this.py, z3 = this.pz;
    const area = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
    if (Math.abs(area) < 1e-6) return;
    // normal (model) → camera
    const af = f2 - f1, ar = r2 - r1, au = u2 - u1;
    const bf = f3 - f1, br = r3 - r1, bu = u3 - u1;
    let nf = ar * bu - au * br;
    let nr = au * bf - af * bu;
    let nu = af * br - ar * bf;
    const nl = Math.hypot(nf, nr, nu) || 1;
    nf /= nl;
    nr /= nl;
    nu /= nl;
    this.dirCam(nf, nr, nu);
    let cx = this.px, cy = this.py, cz = this.pz;
    let back = 1;
    if (cz < 0) {
      cx = -cx;
      cy = -cy;
      cz = -cz;
      back = 0.65;
    }
    const lum = (cx * Lx + cy * Ly + cz * Lz) * back;
    const X0 = Math.max(0, Math.floor(Math.min(x1, x2, x3)));
    const X1 = Math.min(this.W - 1, Math.ceil(Math.max(x1, x2, x3)));
    const Y0 = Math.max(0, Math.floor(Math.min(y1, y2, y3)));
    const Y1 = Math.min(this.H - 1, Math.ceil(Math.max(y1, y2, y3)));
    const s = this.s;
    const W = this.W;
    const inv = 1 / area;
    for (let y = Y0; y <= Y1; y++) {
      const py = y + 0.5;
      for (let x = X0; x <= X1; x++) {
        const px = x + 0.5;
        const w1 = ((x2 - px) * (y3 - py) - (y2 - py) * (x3 - px)) * inv;
        const w2 = ((x3 - px) * (y1 - py) - (y3 - py) * (x1 - px)) * inv;
        const w3 = 1 - w1 - w2;
        if (w1 < -1e-4 || w2 < -1e-4 || w3 < -1e-4) continue;
        const z = w1 * z1 + w2 * z2 + w3 * z3 + bias;
        const i = y * W + x;
        if (z <= this.dep[i]) continue;
        let mm: Mat | null | undefined = m;
        if (fx) {
          s.f = w1 * f1 + w2 * f2 + w3 * f3;
          s.r = w1 * r1 + w2 * r2 + w3 * r3;
          s.u = w1 * u1 + w2 * u2 + w3 * u3;
          s.nf = nf;
          s.nr = nr;
          s.nu = nu;
          if (uv) {
            s.t = w1 * uv[0] + w2 * uv[2] + w3 * uv[4];
            s.v = w1 * uv[1] + w2 * uv[3] + w3 * uv[5];
          } else s.t = s.v = 0;
          s.x = x;
          s.y = y;
          mm = fx(s);
          if (mm === null) continue;
          if (mm === undefined) mm = m;
        }
        this.put(i, z, mm, this.tone(mm, lum, 1));
      }
    }
  }

  /** Quad a-b-c-d (uv 00, 10, 11, 01) as two triangles of one part. */
  quad(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    m: Mat,
    fx?: Shader,
    bias = 0,
  ): void {
    this.newPart();
    this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], m, [0, 0, 1, 0, 1, 1], fx, bias);
    this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], m, [0, 0, 1, 1, 0, 1], fx, bias);
  }

  /**
   * A flat disc of radius rad centered at c, in the plane spanned by unit vectors e1, e2 (model). Fan of triangles;
   * shader gets t = radius fraction 0..1, v = angle 0..1.
   */
  disc(c: [number, number, number], e1: [number, number, number], e2: [number, number, number], rad: number, m: Mat, fx?: Shader, n = 14, bias = 0): void {
    this.newPart();
    let pf = c[0] + e1[0] * rad;
    let pr = c[1] + e1[1] * rad;
    let pu = c[2] + e1[2] * rad;
    for (let i = 1; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const ca = Math.cos(a) * rad;
      const sa = Math.sin(a) * rad;
      const qf = c[0] + e1[0] * ca + e2[0] * sa;
      const qr = c[1] + e1[1] * ca + e2[1] * sa;
      const qu = c[2] + e1[2] * ca + e2[2] * sa;
      const v0 = (i - 1) / n;
      const v1 = i / n;
      this.tri(c[0], c[1], c[2], pf, pr, pu, qf, qr, qu, m, [0, v0, 1, v0, 1, v1], fx, bias);
      pf = qf;
      pr = qr;
      pu = qu;
    }
  }

  /**
   * Pixel decal at a model point (eyes, buttons, gems): w × h px block. Drawn only if not hidden behind a nearer
   * surface (tolerance tol px) and, when normal is given, if that normal faces the viewer.
   */
  dot(f: number, r: number, u: number, m: Mat, w = 1, h = 1, tol = 2.5, nf?: number, nr?: number, nu?: number, glowR = 0): void {
    if (nf !== undefined) {
      this.dirCam(nf, nr!, nu!);
      if (this.pz < 0.05) return;
    }
    w = Math.round(w * this.res);
    h = Math.round(h * this.res);
    this.proj(f, r, u);
    const x0 = Math.floor(this.px - w / 2 + 0.5);
    const y0 = Math.floor(this.py - h / 2 + 0.5);
    const z = this.pz;
    tol *= this.res;
    let drawn = false;
    for (let y = y0; y < y0 + h; y++) {
      if (y < 0 || y >= this.H) continue;
      for (let x = x0; x < x0 + w; x++) {
        if (x < 0 || x >= this.W) continue;
        const i = y * this.W + x;
        if (z < this.dep[i] - tol) continue;
        this.col[i] = m.c[m.emissive ? 3 : 1];
        this.dep[i] = Math.max(this.dep[i], z);
        this.mid[i] = m.id;
        drawn = true;
      }
    }
    if (drawn && glowR > 0) {
      this.glow.push(this.px, this.py, glowR * this.res);
      this.glowRgb.push(m.rgb);
    }
  }

  /** Registers a glow point (emissive orb / eye) at a model point. */
  glowAt(f: number, r: number, u: number, rad: number, m: Mat): void {
    this.proj(f, r, u);
    this.glow.push(this.px, this.py, rad * this.res);
    this.glowRgb.push(m.rgb);
  }

  /**
   * Contour lines, outline, crop, canvas. ink: outline colour override (packed) for tier glows, or 0 for the
   * material's own dark ink. contourDepth: depth jump (px) that draws an inner line. soft: a coloured outline
   * instead of dark ink, for things that stand among the painted trees and houses.
   */
  finish(ink = 0, contourDepth = 2.2, soft = false): PixelSprite {
    contourDepth *= this.res;
    const W = this.W;
    const H = this.H;
    const col = this.col;
    const dep = this.dep;
    const mid = this.mid;
    const pid = this.pid;
    const n = W * H;
    // Inner contours: a pixel next to a nearer pixel of another part becomes its material's contour tone.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!col[i]) continue;
        const m = MATS[mid[i]];
        if (m.emissive) continue;
        const d = dep[i];
        const p = pid[i];
        let edge = false;
        if (x > 0 && col[i - 1] && pid[i - 1] !== p && dep[i - 1] - d > contourDepth) edge = true;
        else if (x < W - 1 && col[i + 1] && pid[i + 1] !== p && dep[i + 1] - d > contourDepth) edge = true;
        else if (y > 0 && col[i - W] && pid[i - W] !== p && dep[i - W] - d > contourDepth) edge = true;
        else if (y < H - 1 && col[i + W] && pid[i + W] !== p && dep[i + W] - d > contourDepth) edge = true;
        if (edge) col[i] = m.c[4];
      }
    }
    // Outline (into a second pass so new pixels do not grow further).
    let minX = W;
    let minY = H;
    let maxX = -1;
    let maxY = -1;
    const out = this.outBuf(n);
    out.set(col.subarray(0, n));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (col[i]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          continue;
        }
        let j = -1;
        if (x > 0 && col[i - 1]) j = i - 1;
        else if (x < W - 1 && col[i + 1]) j = i + 1;
        else if (y > 0 && col[i - W]) j = i - W;
        else if (y < H - 1 && col[i + W]) j = i + W;
        if (j < 0 || mid[j] === this.noInk) continue;
        out[i] = ink || MATS[mid[j]].c[soft ? 4 : 5];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) {
      minX = minY = 0;
      maxX = maxY = 0;
    }
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d')!;
    const img = g.createImageData(cw, ch);
    const dst = new Uint32Array(img.data.buffer);
    for (let y = 0; y < ch; y++) {
      const row = (y + minY) * W + minX;
      dst.set(out.subarray(row, row + cw), y * cw);
    }
    g.putImageData(img, 0, 0);
    const glow: number[] = [];
    for (let i = 0; i < this.glow.length; i += 3) glow.push(this.glow[i] - minX, this.glow[i + 1] - minY, this.glow[i + 2]);
    const pts: Record<string, [number, number]> = {};
    let any = false;
    for (const key in this.pts) {
      pts[key] = [this.pts[key][0] - minX, this.pts[key][1] - minY];
      any = true;
    }
    return {
      c,
      w: cw,
      h: ch,
      ox: this.ax - minX,
      oy: this.ay - minY,
      ...(this.res === 1 ? null : { res: this.res }),
      glow,
      glowRgb: this.glowRgb.slice(),
      area: cw * ch,
      pts: any ? pts : undefined,
    };
  }

  private outB = new Uint32Array(0);
  private outBuf(n: number): Uint32Array {
    if (this.outB.length < n) this.outB = new Uint32Array(n);
    return this.outB;
  }
}

/** A silhouette tint of a sprite (hurt flash, poison green…), cached on the sprite. */
export function tintOf(sp: PixelSprite, color: string): HTMLCanvasElement {
  let m = sp.tints;
  if (!m) m = sp.tints = new Map();
  let c = m.get(color);
  if (!c) {
    c = document.createElement('canvas');
    c.width = sp.w;
    c.height = sp.h;
    const g = c.getContext('2d')!;
    g.drawImage(sp.c, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = color;
    g.fillRect(0, 0, sp.w, sp.h);
    m.set(color, c);
  }
  return c;
}

/** Shared raster (sprites are built one at a time on the main thread). */
export const RASTER = new Raster();
