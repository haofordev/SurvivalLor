/**
 * Drawing kit of the layer monsters (canopy, underground, underwater, sky, crypts, abyss, divine, fallen realm; 2026-12-23):
 * tubes along paths, flat sheets (wings, fins, banners), crystals, boxes, rings, flames, feather wings, weapons, and `folk`, the rig of the
 * outlaws. Model units as in raster.ts: f forward, r right, u up, 1 = a tile at scale 1. Users: layerFolk.ts, layerBeasts.ts, layerBosses.ts.
 */
import type { MonsterKind } from '../../../../shared/index';
import { dim, lit } from './classOutfit';
import { add, cross, ik, lerpV, mul, norm, smooth, type V3 } from './human';
import { noise, type MPose } from './monsters';
import { mat, type Mat, type Raster, type Sample } from './raster';

export { add, cross, dim, ik, lerpV, lit, mat, mul, noise, norm, smooth };
export type { MPose, Mat, Raster, Sample, V3 };

/** One monster: box at scale 1 (like SHAPE_BOX in beasts.ts), how it moves, and its drawing. */
export interface LayerArt {
  /** Top above the foot (without `fly`), horizontal half extent of the model, half width on screen. */
  top: number;
  ext: number;
  half: number;
  /** Hover height (tiles at scale 1). */
  fly?: number;
  /** Never stands still: ms per frame of the move cycle (wings, swimming), also while idle. */
  loop?: number;
  /** Death without tipping over (gel, spirits, floating things: the drawing sinks by itself). */
  noFall?: boolean;
  /** Walk cycles per tile (3 when missing). */
  stride?: number;
  /** Emoji ≤ 12.0 for arrows and lists. */
  icon: string;
  draw: (R: Raster, p: MPose) => void;
}
export type LayerArtSet = Partial<Record<MonsterKind, LayerArt>>;

export const TAU = Math.PI * 2;
export const INK = mat('#1a1420', { flat: true });
export const IVORY = mat('#e8dcbc');
export const BONE = mat('#ded6bc');
export const BONE_DARK = mat('#a0957a');
export const STEEL = mat('#a9b3c0', { shiny: true });
export const STEEL_DARK = mat('#5f6976', { shiny: true });
export const IRON = mat('#494e5a', { shiny: true });
export const RUST = mat('#7a4a32');
export const WOOD = mat('#6a4a2c');
export const WOOD_DARK = mat('#46301e');
export const LEATHER = mat('#5a3a24');
export const GOLD = mat('#e0b040', { shiny: true });
export const GOLD_DARK = mat('#9a7024', { shiny: true });
export const em = (hex: string): Mat => mat(hex, { emissive: true });
export const gel = (hex: string, alpha = 0.72): Mat => mat(hex, { shiny: true, alpha });
export const FIRE = em('#ff7a2a');
export const FIRE_HOT = em('#ffe07a');

/** Phase of a looping motion: runs in idle and move, still in the other animations. */
export const cyc = (p: MPose): number => (p.anim === 'idle' || p.anim === 'move' ? p.e : 0);
export const osc = (p: MPose, k = 1, off = 0): number => Math.sin(cyc(p) * TAU * k + off);

/** Lifts the figure to its hover height with a bob; sinks when it dies. */
export function hover(R: Raster, p: MPose, h: number, bob = 0.03): void {
  const dead = p.anim === 'death' ? smooth(p.e) : 0;
  R.offU += (h + osc(p) * bob) * (1 - dead) + 0.02 * dead;
}

// ---------------------------------------------------------------- shapes

type Fx = (s: Sample) => Mat | null | undefined;
type FxK = (s: Sample, k: number) => Mat | null | undefined;

/** A chain of capsules through points (one part). rad(k) and the shader get k = 0..1 along the whole chain. */
export function tube(R: Raster, pts: V3[], rad: (k: number) => number, m: Mat, fx?: FxK): void {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    R.capsule(...a, ...b, rad(i / n), rad((i + 1) / n), m, fx ? (s) => fx(s, (i + s.t) / n) : undefined, i > 0);
  }
}
/** Samples a path function into n + 1 points. */
export function path(n: number, at: (k: number) => V3): V3[] {
  const o: V3[] = [];
  for (let i = 0; i <= n; i++) o.push(at(i / n));
  return o;
}
/** Smooth curve through control points (Catmull-Rom), n steps per piece. */
export function curve(c: V3[], n = 4): V3[] {
  const o: V3[] = [];
  for (let i = 0; i < c.length - 1; i++) {
    const p0 = c[Math.max(0, i - 1)]!;
    const p1 = c[i]!;
    const p2 = c[i + 1]!;
    const p3 = c[Math.min(c.length - 1, i + 2)]!;
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const q = (d: 0 | 1 | 2): number => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t);
      o.push([q(0), q(1), q(2)]);
    }
  }
  o.push(c[c.length - 1]!);
  return o;
}

/** Flat polygon in the plane o + x·ax + y·ay, fanned from its first corner. The shader gets the local x, y as s.t, s.v. */
export function sheet(R: Raster, o: V3, ax: V3, ay: V3, poly: [number, number][], m: Mat, fx?: Fx, bias = 0, same = false): void {
  if (!same) R.newPart();
  const P = poly.map(([x, y]): V3 => [o[0] + ax[0] * x + ay[0] * y, o[1] + ax[1] * x + ay[1] * y, o[2] + ax[2] * x + ay[2] * y]);
  for (let i = 1; i < P.length - 1; i++) R.tri(...P[0]!, ...P[i]!, ...P[i + 1]!, m, [...poly[0]!, ...poly[i]!, ...poly[i + 1]!], fx, bias);
}

/** Faceted crystal from `base` along d: prism body, then a point. */
export function crystal(R: Raster, base: V3, d: V3, len: number, rad: number, m: Mat, n = 5, shoulder = 0.62, fx?: Fx): V3 {
  const ax = norm(d);
  let e1 = cross(ax, [0, 1, 0.3]);
  e1 = norm(Math.hypot(...e1) < 0.1 ? cross(ax, [1, 0, 0]) : e1);
  const e2 = cross(ax, e1);
  const tip = add(base, mul(ax, len));
  const mid = add(base, mul(ax, len * shoulder));
  const at = (c: V3, r: number, i: number): V3 => {
    const a = (i / n) * TAU;
    return add(c, add(mul(e1, Math.cos(a) * r), mul(e2, Math.sin(a) * r)));
  };
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a0 = at(base, rad * 0.72, i);
    const a1 = at(base, rad * 0.72, i + 1);
    const b0 = at(mid, rad, i);
    const b1 = at(mid, rad, i + 1);
    R.tri(...a0, ...a1, ...b1, m, undefined, fx);
    R.tri(...a0, ...b1, ...b0, m, undefined, fx);
    R.tri(...b0, ...b1, ...tip, m, undefined, fx);
  }
  return tip;
}

/** Box from its center and three half-edge vectors; shader uv = −1..1 on each face (s.t, s.v), nf/nr/nu tell the face. */
export function box(R: Raster, c: V3, a: V3, b: V3, u: V3, m: Mat, fx?: Fx): void {
  R.newPart();
  const face = (n: V3, x: V3, y: V3): void => {
    for (const s of [-1, 1]) {
      const o = add(c, mul(n, s));
      const q = (i: number, j: number): V3 => add(o, add(mul(x, i), mul(y, j)));
      R.tri(...q(-1, -1), ...q(1, -1), ...q(1, 1), m, [-1, -1, 1, -1, 1, 1], fx);
      R.tri(...q(-1, -1), ...q(1, 1), ...q(-1, 1), m, [-1, -1, 1, 1, -1, 1], fx);
    }
  };
  face(a, b, u);
  face(b, a, u);
  face(u, a, b);
}

/** Ring of beads in the plane e1, e2, whole or an arc (broken halos). */
export function ring(R: Raster, c: V3, e1: V3, e2: V3, rad: number, th: number, m: Mat, o: { n?: number; from?: number; to?: number; fx?: (a: number) => Mat | undefined } = {}): void {
  const n = o.n ?? 22;
  const from = o.from ?? 0;
  const to = o.to ?? TAU;
  let prev: V3 | null = null;
  R.newPart();
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    const q = add(c, add(mul(e1, Math.cos(a) * rad), mul(e2, Math.sin(a) * rad)));
    if (prev) R.capsule(...prev, ...q, th, th, o.fx?.(a) ?? m, undefined, true);
    prev = q;
  }
}

/** Two-tone flame standing at b, flickering with the cycle. */
export function flame(R: Raster, b: V3, h: number, w: number, p: MPose, i = 0, m: Mat = FIRE, hot: Mat = FIRE_HOT, lean: V3 = [-0.25, 0, 0]): void {
  const k = 1 + 0.22 * osc(p, 2, i * 2.1);
  const sway = 0.12 * osc(p, 1, i * 1.7) * h;
  const top: V3 = [b[0] + lean[0] * h, b[1] + sway + lean[1] * h, b[2] + h * k];
  R.capsule(...b, ...lerpV(b, top, 0.45), w, w * 0.62, m);
  R.capsule(...lerpV(b, top, 0.45), ...top, w * 0.62, w * 0.08, m, undefined, true);
  R.capsule(b[0] + 0.01, b[1], b[2], ...lerpV(b, top, 0.42), w * 0.62, w * 0.2, hot);
}

/** Chain links from a to b, hanging by `sag`. */
export function chain(R: Raster, a: V3, b: V3, m: Mat, r = 0.016, sag = 0, n = 8): void {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const q = lerpV(a, b, t);
    q[2] -= sag * 4 * t * (1 - t);
    if (i % 2) R.capsule(q[0], q[1] - r * 0.7, q[2], q[0], q[1] + r * 0.7, q[2], r, r, m);
    else R.sphere(...q, r * 1.05, m);
  }
}

// ---------------------------------------------------------------- wings

/** Skin wing, seen as a spread sheet: s = side, open 0..1.2 (raises the tip), back = how far it leans behind the body. */
export function skinWing(R: Raster, root: V3, s: number, span: number, open: number, bone: Mat, skin: Mat, o: { tall?: number; back?: number; vein?: Mat; torn?: boolean } = {}): void {
  const tall = o.tall ?? 0.8;
  const back = o.back ?? 0.35;
  const lift = -0.25 + open * 0.75;
  const ax = norm([-back, s, lift]);
  const ay = norm([-back * 0.7, -s * lift * 0.5, 1]);
  const at = (x: number, y: number): V3 => add(root, add(mul(ax, x * span), mul(ay, y * span)));
  const h = 0.42 * tall;
  const poly: [number, number][] = [[0, -0.05], [0.16, -0.5 * tall], [0.3, -0.22 * tall], [0.5, -0.62 * tall], [0.62, -0.24 * tall], [0.86, -0.42 * tall], [1, 0.12], [0.45, h], [0, 0.05]];
  sheet(R, root, mul(ax, span), mul(ay, span), poly, skin, (q) => {
    if (o.torn && noise(q.t, q.v, 0, 11) < 0.12 && q.v < -0.12) return null;
    return o.vein && Math.abs(Math.sin(q.t * 9 + q.v * 5)) < 0.1 ? o.vein : undefined;
  });
  const wrist = at(0.45, h);
  R.capsule(...root, ...wrist, span * 0.055, span * 0.04, bone);
  R.capsule(...wrist, ...at(1, 0.12), span * 0.035, span * 0.01, bone, undefined, true);
  R.capsule(...wrist, ...at(0.86, -0.42 * tall), span * 0.024, span * 0.008, bone);
  R.capsule(...wrist, ...at(0.5, -0.62 * tall), span * 0.024, span * 0.008, bone);
  R.capsule(...wrist, ...at(0.16, -0.5 * tall), span * 0.022, span * 0.008, bone);
  R.capsule(...wrist, ...add(wrist, [0.02, s * 0.02, span * 0.1]), span * 0.022, span * 0.004, IVORY);
}

/** Feathered wing: long primaries fanned from up-out to down, a covert row on top. bare: share of lost feathers. */
export function featherWing(R: Raster, root: V3, s: number, span: number, open: number, far: Mat, near: Mat, tip: Mat, o: { back?: number; n?: number; bare?: number } = {}): void {
  const n = o.n ?? 8;
  const back = o.back ?? 0.3;
  const lift = 0.15 + open * 0.75;
  const wrist = add(root, mul(norm([-back, s, lift]), span * 0.42));
  const hand = add(wrist, mul(norm([-back * 0.6, s * 1.1, lift * 0.55]), span * 0.18));
  const along = (k: number): V3 => (k < 0.45 ? lerpV(hand, wrist, k / 0.45) : lerpV(wrist, root, (k - 0.45) / 0.55));
  for (let i = 0; i < n; i++) {
    if (o.bare && noise(i, s, 3, 1) < o.bare) continue;
    const k = i / (n - 1);
    const from = along(k);
    const d = norm(lerpV(norm([-back, s * 1.1, 0.35 + open * 0.55]), norm([-0.15, s * 0.22, -1]), Math.pow(k, 0.8)));
    const len = span * (0.62 - 0.3 * k * k);
    const w = span * 0.075;
    const side = norm(cross(d, [1, 0, 0.15]));
    const e = add(from, mul(d, len));
    const c = lerpV(from, e, 0.6);
    const l1 = add(c, mul(side, w));
    const l2 = add(c, mul(side, -w));
    const fx = (q: Sample) => (q.t > 0.74 ? tip : undefined);
    R.newPart();
    R.tri(...from, ...l1, ...l2, far, [0, 0, 0.6, 1, 0.6, -1], fx);
    R.tri(...l1, ...l2, ...e, far, [0.6, 1, 0.6, -1, 1, 0], fx);
  }
  for (let i = 0; i < n - 1; i++) {
    const k = i / (n - 2);
    const from = add(along(k), [0.015, 0, 0.01]);
    const d = norm(lerpV(norm([-back * 0.5, s, 0.1 + open * 0.4]), norm([0, s * 0.2, -1]), Math.pow(k, 0.7)));
    R.capsule(...from, ...add(from, mul(d, span * (0.24 - 0.06 * k))), span * 0.055, span * 0.02, near);
  }
  R.capsule(...root, ...wrist, span * 0.06, span * 0.05, near);
  R.capsule(...wrist, ...hand, span * 0.05, span * 0.035, near, undefined, true);
}

// ---------------------------------------------------------------- weapons

/** Side vector of a flat thing held along d, turned to the viewer. */
export function flatSide(R: Raster, d: V3): V3 {
  const v = cross(d, [R.toward * 0.87, R.side * 0.87, 0.5]);
  return norm(Math.hypot(...v) < 0.1 ? [0, 1, 0] : v);
}
export interface BladeO {
  edge?: Mat;
  guard?: Mat;
  /** Sideways bend at the tip, share of the length. */
  curve?: number;
  grip?: Mat;
  core?: Mat;
  jag?: boolean;
}
export function blade(R: Raster, hand: V3, dir: V3, len: number, w: number, m: Mat, o: BladeO = {}): V3 {
  const d = norm(dir);
  const sd = flatSide(R, d);
  const at = (k: number, s = 0): V3 => add(add(hand, mul(d, k)), mul(sd, s + (o.curve ?? 0) * (k / len) ** 2 * len));
  R.capsule(...at(-0.07), ...at(0.03), 0.017, 0.017, o.grip ?? LEATHER);
  if (o.guard) R.capsule(...at(0.04, -w * 2), ...at(0.04, w * 2), 0.015, 0.015, o.guard);
  R.newPart();
  const n = o.curve ? 5 : o.jag ? 6 : 1;
  const wid = (i: number) => w * (1 - (0.25 * i) / n) * (o.jag ? 1 + 0.35 * (i % 2) : 1);
  const fx = (s: Sample) => (o.core && Math.abs(s.v - 0.5) < 0.14 ? o.core : o.edge && s.v < 0.22 ? o.edge : undefined);
  for (let i = 0; i < n; i++) {
    const a = 0.05 + ((len - 0.05) * i) / n;
    const b = 0.05 + ((len - 0.05) * (i + 1)) / n;
    const p1 = at(a, -wid(i));
    const p2 = at(a, wid(i));
    const p3 = at(b, wid(i + 1));
    const p4 = at(b, -wid(i + 1));
    R.tri(...p1, ...p2, ...p3, m, [0, 0, 0, 1, 1, 1], fx);
    R.tri(...p1, ...p3, ...p4, m, [0, 0, 1, 1, 1, 0], fx);
  }
  const tip = at(len + w * 2.4);
  R.tri(...at(len, wid(n)), ...at(len, -wid(n)), ...tip, m);
  return tip;
}
/** Straight pole through the hand; returns the head end. */
export function pole(R: Raster, hand: V3, dir: V3, down: number, up: number, m: Mat = WOOD, r = 0.017): V3 {
  const d = norm(dir);
  const b = add(hand, mul(d, up));
  R.capsule(...add(hand, mul(d, -down)), ...b, r, r, m);
  return b;
}
/** Fork head (trident) at the end of a pole. */
export function forkHead(R: Raster, at: V3, dir: V3, size: number, m: Mat): V3 {
  const d = norm(dir);
  const sd = flatSide(R, d);
  R.capsule(...add(at, mul(sd, -size * 0.45)), ...add(at, mul(sd, size * 0.45)), 0.018, 0.018, m);
  for (const k of [-1, 0, 1]) {
    const b = add(at, mul(sd, k * size * 0.45));
    R.capsule(...b, ...add(b, mul(d, size * (k ? 0.8 : 1.15))), 0.02, 0.006, m, undefined, k > -1);
  }
  return add(at, mul(d, size * 1.15));
}
/** Leaf-shaped spear head. */
export function spearHead(R: Raster, at: V3, dir: V3, len: number, w: number, m: Mat, edge?: Mat): V3 {
  const d = norm(dir);
  const sd = flatSide(R, d);
  sheet(R, at, mul(sd, w), mul(d, len), [[0, 0], [0.9, 0.3], [0.5, 0.62], [0, 1], [-0.5, 0.62], [-0.9, 0.3]], m, (q) => (edge && q.t < 0 ? edge : undefined), 0.6);
  return add(at, mul(d, len));
}
/** Axe head on a pole end. two = both sides. */
export function axeHead(R: Raster, at: V3, dir: V3, size: number, m: Mat, edge: Mat, two = false): void {
  const d = norm(dir);
  const sd = flatSide(R, d);
  for (const s of two ? [-1, 1] : [1])
    sheet(R, at, mul(sd, s * size), mul(d, size), [[0, -0.25], [0.55, -0.75], [0.85, -0.35], [0.92, 0.1], [0.85, 0.5], [0.55, 0.85], [0, 0.3]], m, (q) => (q.t > 0.66 ? edge : undefined), 0.6);
}
/** Bow held at h; nock = where the string is drawn to (null = at rest). */
export function bow(R: Raster, h: V3, nock: V3 | null, size: number, m: Mat, arrow: Mat | null): void {
  const pts = curve([[h[0] - 0.09, h[1], h[2] - size], [h[0] - 0.01, h[1], h[2] - size * 0.55], [h[0] + 0.01, h[1], h[2]], [h[0] - 0.01, h[1], h[2] + size * 0.55], [h[0] - 0.09, h[1], h[2] + size]], 3);
  tube(R, pts, (k) => 0.019 - 0.02 * Math.abs(k - 0.5), m);
  const mid = nock ?? [h[0] - 0.09, h[1], h[2]];
  const str = mat('#e8e2d0', { flat: true });
  R.capsule(...pts[0]!, ...mid, 0.004, 0.004, str);
  R.capsule(...mid, ...pts[pts.length - 1]!, 0.004, 0.004, str, undefined, true);
  if (nock && arrow) R.capsule(...nock, h[0] + 0.14, h[1], h[2], 0.007, 0.007, arrow);
}
/** Convex shield plate facing forward: poly in −1..1 units. */
export function plate(R: Raster, c: V3, w: number, h: number, m: Mat, trim: Mat, o: { round?: boolean; boss?: Mat; fx?: Fx; yaw?: number } = {}): void {
  const y = o.yaw ?? 0;
  const ax: V3 = [Math.sin(y) * w, Math.cos(y) * w, 0];
  const poly: [number, number][] = o.round
    ? Array.from({ length: 14 }, (_, i): [number, number] => [Math.cos((i / 14) * TAU), Math.sin((i / 14) * TAU)])
    : [[-0.9, 1], [0, 1.1], [0.9, 1], [1, 0.2], [0.7, -0.6], [0, -1.15], [-0.7, -0.6], [-1, 0.2]];
  const edge = (x: number, v: number) => (o.round ? Math.hypot(x, v) > 0.82 : Math.abs(x) > 0.78 - Math.max(0, -v - 0.2) * 0.5 || v > 0.84 || v < -0.95 + Math.abs(x) * 0.6);
  sheet(R, [c[0] - 0.02, c[1], c[2]], mul(ax, 1.04), [0, 0, h * 1.04], poly, trim, undefined, 0.3);
  sheet(R, c, ax, [0, 0, h], poly, m, (s) => (edge(s.t, s.v) ? trim : o.fx?.(s)), 1, true);
  if (o.boss) R.sphere(c[0] + 0.015, c[1], c[2], Math.min(w, h) * 0.28, o.boss);
}

// ---------------------------------------------------------------- outlaws

export interface FolkO {
  skin: Mat;
  legs: Mat;
  legFx?: Fx;
  boot: Mat;
  top: Mat;
  topFx?: Fx;
  sleeve: Mat;
  sleeveFx?: Fx;
  glove: Mat;
  headFx?: Fx;
  /** Hem of a coat or robe: length below the waist, flare radius; ragged cuts the edge. */
  skirt?: { len: number; flare: number; m: Mat; fx?: Fx; ragged?: boolean };
  /** Leg length; factors of shoulder width, torso, limbs; head radius; stoop; arm length factor. */
  leg?: number;
  sh?: number;
  body?: number;
  limb?: number;
  headR?: number;
  stoop?: number;
  arm?: number;
  noLegs?: boolean;
  /** Hands from the middle of the shoulders: left (−r), right. */
  hands: [V3, V3];
}
export interface FolkOut {
  head: V3;
  hl: V3;
  hr: V3;
  shL: V3;
  shR: V3;
  chest: V3;
  hip: number;
  r: number;
}
export function folk(R: Raster, p: MPose, o: FolkO): FolkOut {
  const L = o.leg ?? 0.43;
  const sh = o.sh ?? 1;
  const tb = o.body ?? 1;
  const lb = o.limb ?? 1;
  const HR = o.headR ?? 0.112;
  const sw = p.sw * p.amp;
  const hipU = L - Math.abs(p.cw) * 0.018 * p.amp + p.breath;
  const lean = (o.stoop ?? 0.03) + p.wind * 0.03 - p.hurt * 0.09;
  const chest: V3 = [lean, 0, hipU + 0.27];
  if (!o.noLegs) {
    for (const s of [-1, 1]) {
      const st = s < 0 ? sw : -sw;
      const lift = Math.max(0, s < 0 ? p.cw : -p.cw) * 0.055 * p.amp;
      const hip: V3 = [0, s * 0.062 * tb, hipU];
      const foot: V3 = [st * L * 0.38 - s * 0.025 * (1 - p.amp), s * 0.085 * tb, 0.045 + lift];
      const [kn, an] = ik(hip, foot, L * 0.5, L * 0.5, [1, 0, 0]);
      R.capsule(...hip, ...kn, 0.062 * lb, 0.046 * lb, o.legs, o.legFx);
      R.capsule(...kn, ...an, 0.047 * lb, 0.036 * lb, o.boot);
      R.capsule(...an, an[0] + 0.075, an[1], an[2] - 0.018, 0.038 * lb, 0.03 * lb, o.boot, undefined, true);
    }
  }
  if (o.skirt) {
    const k = o.skirt;
    const low = hipU - k.len;
    R.capsule(lean * 0.4, 0, hipU + 0.1, -0.02 - Math.abs(sw) * 0.03, 0, low, 0.1 * tb, k.flare, k.m, (s) => (s.u < low + (k.ragged ? noise(s.f, s.r, 0, 24) * 0.12 : 0) ? null : k.fx?.(s)));
  }
  R.capsule(lean * 0.3, 0, hipU + 0.05, ...chest, 0.092 * tb, 0.105 * tb, o.top, o.topFx);
  for (const s of [-1, 1]) R.capsule(lean * 0.3, s * 0.03 * tb, hipU + 0.06, chest[0], s * 0.075 * sh, chest[2] + 0.015, 0.075 * tb, 0.082 * tb, o.top, o.topFx, true);
  const mid: V3 = [chest[0], 0, chest[2] + 0.045];
  const shL: V3 = [mid[0], -0.15 * sh, mid[2]];
  const shR: V3 = [mid[0], 0.15 * sh, mid[2]];
  const head: V3 = [lean * 1.5 + 0.015, 0, chest[2] + 0.115 + HR * 0.95];
  R.capsule(lean, 0, chest[2] + 0.05, ...head, 0.045 * lb, 0.045 * lb, o.skin);
  R.sphere(...head, HR, o.skin, o.headFx);
  R.capsule(head[0] + 0.03, 0, head[2] - HR * 0.35, head[0] + 0.035, 0, head[2] - HR * 0.6, HR * 0.68, HR * 0.5, o.skin, o.headFx, true);
  const al = 0.168 * (o.arm ?? 1);
  const arm = (a: V3, h: V3, s: number): V3 => {
    const [el, hd] = ik(a, add(mid, h), al, al, [-0.6, s * 0.55, -0.35]);
    R.capsule(...a, ...el, 0.05 * lb, 0.04 * lb, o.sleeve, o.sleeveFx);
    R.capsule(...el, ...hd, 0.041 * lb, 0.034 * lb, o.sleeve, o.sleeveFx, true);
    R.sphere(...hd, 0.036 * lb, o.glove);
    return hd;
  };
  const hl = arm(shL, o.hands[0], -1);
  const hr = arm(shR, o.hands[1], 1);
  return { head, hl, hr, shL, shR, chest, hip: hipU, r: HR };
}

/** Eyes on a head: glowing or plain pixels. */
export function stare(R: Raster, h: V3, hr: number, m: Mat, o: { spread?: number; du?: number; w?: number; h?: number; glow?: number } = {}): void {
  for (const s of [-1, 1]) {
    const a = s * (o.spread ?? 0.42);
    const nf = Math.cos(a);
    const nr = Math.sin(a);
    R.dot(h[0] + hr * 0.95 * nf, h[1] + hr * 0.95 * nr, h[2] + (o.du ?? 0), m, o.w ?? 1, o.h ?? 2, 4, nf, nr, 0, o.glow ?? (m.emissive ? 1.6 : 0));
  }
}
/** Hair or hood cap: a slightly bigger head shell without the face. */
export function shell(R: Raster, h: V3, hr: number, m: Mat, o: { face?: number; low?: number; trim?: Mat; up?: number; k?: number } = {}): void {
  const face = o.face ?? 0.4;
  const up = o.up ?? 0.42;
  R.sphere(h[0] - 0.012, h[1], h[2] + 0.012, hr * (o.k ?? 1.2), m, (s) => {
    if (s.nu < (o.low ?? -0.7)) return null;
    if (s.nf > face && s.nu < up) return null;
    return o.trim && s.nf > face - 0.16 && s.nu < up + 0.14 ? o.trim : undefined;
  });
}
/** Long pointed ears (elf, goblin). */
export function ears(R: Raster, h: V3, hr: number, m: Mat, len: number, droop = 0): void {
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(h[0] + 0.02, s * hr * 0.85, h[2] + 0.03, h[0] - 0.03, s * hr * 0.85, h[2] - 0.045, h[0] - len * 0.5, s * (hr + len * 0.85), h[2] + len * (0.55 - droop), m, undefined, undefined, 0.8);
  }
}
/** Curved horn pair. */
export function horns(R: Raster, h: V3, hr: number, m: Mat, len: number, o: { out?: number; back?: number; curl?: number; r?: number; tip?: Mat } = {}): void {
  const out = o.out ?? 0.6;
  const back = o.back ?? 0.3;
  const r = o.r ?? 0.03;
  for (const s of [-1, 1]) {
    const b: V3 = [h[0] + hr * 0.15, h[1] + s * hr * 0.62, h[2] + hr * 0.68];
    const m1: V3 = [b[0] - back * len * 0.6, b[1] + s * out * len * 0.7, b[2] + len * 0.45];
    const t: V3 = [b[0] - back * len * 0.5 + (o.curl ?? 0) * len, b[1] + s * out * len * 0.75, b[2] + len];
    tube(R, curve([b, m1, t], 3), (k) => r * (1 - 0.8 * k), m, o.tip ? (_s, k) => (k > 0.7 ? o.tip : undefined) : undefined);
  }
}
/** Cape hanging from the shoulders; shader uv: s.t = 0 top..1 hem, s.v = −1..1 across. */
export function cape(R: Raster, p: MPose, top: number, w: number, len: number, m: Mat, o: { fx?: Fx; f?: number; flare?: number; ragged?: boolean } = {}): void {
  const f = o.f ?? -0.07;
  const sway = 0.06 + p.amp * 0.12 + 0.025 * osc(p);
  const fl = o.flare ?? 1.4;
  const n = 5;
  const fold = (x: number) => 0.03 * Math.cos(x * 7);
  const cut = (x: number) => (o.ragged ? 0.22 * len * noise(x + 3, len, 1, 5) : 0);
  const up = (x: number): V3 => [f + fold(x) * 0.5, x * w, top - Math.abs(x) * 0.03];
  const dn = (x: number): V3 => [f - sway - 0.08 + fold(x), x * w * fl, top - len + cut(x)];
  R.newPart();
  for (let i = 0; i < n; i++) {
    const x0 = -1 + (2 * i) / n;
    const x1 = -1 + (2 * (i + 1)) / n;
    R.tri(...up(x0), ...up(x1), ...dn(x1), m, [0, x0, 0, x1, 1, x1], o.fx, -0.5);
    R.tri(...up(x0), ...dn(x1), ...dn(x0), m, [0, x0, 1, x1, 1, x0], o.fx, -0.5);
  }
}
/** Lower body of a lamia: trunk down from [0, 0, u0], a coil on the ground, the tail tip raised. */
export function coils(R: Raster, p: MPose, u0: number, r0: number, rad: number, m: Mat, fx: FxK, turns = 1.15): void {
  const ph = p.sw * 0.35 * p.amp;
  const w = osc(p) * 0.03;
  const pts = path(24, (k) => {
    if (k < 0.22) {
      const q = k / 0.22;
      return [0.02 * (1 - q) + rad * 0.5 * q, (0.02 + w) * q, u0 * (1 - q) + r0 * 0.95 * q];
    }
    const q = (k - 0.22) / 0.78;
    const a = 0.2 + q * TAU * turns + ph;
    const rr = rad * (0.55 + 0.6 * q + (q > 0.82 ? (q - 0.82) * 1.9 : 0));
    return [Math.cos(a) * rr - 0.05 * q, Math.sin(a) * rr, r0 * (0.95 - 0.55 * q) + (q > 0.85 ? (q - 0.85) * 0.7 : 0)];
  });
  tube(R, pts, (k) => r0 * (k < 0.25 ? 1 : 1 - 0.88 * Math.pow((k - 0.25) / 0.75, 1.4)), m, fx);
}
/** Scale pattern of serpents: bands along the body, pale scutes on the belly side. */
export function scales(m: { light: Mat; dark: Mat; belly: Mat }, bands = 16) {
  return (s: Sample, k: number): Mat | undefined => {
    if (s.nu < -0.35) return m.belly;
    if (Math.sin(k * bands * TAU) > 0.72) return m.dark;
    return Math.sin(s.f * 95 + s.r * 60) * Math.sin(s.r * 95 - s.f * 60 + s.u * 80) > 0.55 ? m.light : undefined;
  };
}
/**
 * Shader of a gel body: things inside it, as seen through the skin. The rasterizer keeps only the nearest surface, so the swallowed capsules
 * (a → b, radius, material) are painted where they stand behind the pixel on screen.
 */
export function inside(R: Raster, things: { a: V3; b?: V3; r: number; m: Mat }[]): (s: Sample) => Mat | undefined {
  const sx = (f: number, r: number): number => f * R.side - r * R.toward;
  const sy = (f: number, r: number, u: number): number => u * 0.866 - (f * R.toward + r * R.side) * 0.5;
  const L = things.map((o) => {
    const b = o.b ?? o.a;
    const x = sx(o.a[0], o.a[1]);
    const y = sy(...o.a);
    const dx = sx(b[0], b[1]) - x;
    const dy = sy(...b) - y;
    return { x, y, dx, dy, q: dx * dx + dy * dy || 1e-9, r: o.r * o.r, m: o.m };
  });
  return (s) => {
    const X = sx(s.f, s.r);
    const Y = sy(s.f, s.r, s.u);
    for (const o of L) {
      const t = Math.max(0, Math.min(1, ((X - o.x) * o.dx + (Y - o.y) * o.dy) / o.q));
      if ((X - o.x - o.dx * t) ** 2 + (Y - o.y - o.dy * t) ** 2 < o.r) return o.m;
    }
    return undefined;
  };
}
/** Bright veins on a body: w = width. */
export function veins(m: Mat, w: number) {
  return (s: Sample): Mat | undefined => {
    const v = Math.sin(s.f * 41 + s.u * 23) + Math.sin(s.r * 37 - s.u * 29) + Math.sin(s.f * 17 - s.r * 19);
    return Math.abs(v) < w ? m : undefined;
  };
}
/** Shader of boss bodies: cracks from phase 2 on, else the base shader. */
export function phased(p: MPose, m: Mat, base?: Fx): Fx {
  if (p.phase < 2) return base ?? (() => undefined);
  const v = veins(m, p.phase >= 3 ? 0.3 : 0.15);
  return (s) => v(s) ?? base?.(s);
}
/** Motes circling a point (sparks, pages, pollen). */
export function motes(R: Raster, p: MPose, c: V3, rad: number, n: number, m: Mat, o: { h?: number; px?: number; glow?: number } = {}): void {
  for (let i = 0; i < n; i++) {
    const a = cyc(p) * TAU + (i * TAU) / n;
    R.dot(c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad, c[2] + Math.sin(a * 2 + i) * (o.h ?? 0.06), m, o.px ?? 2, o.px ?? 2, 5, undefined, undefined, undefined, o.glow ?? 1.4);
  }
}
/** Skull with sockets, jaw and teeth; r = size, open 0..1. */
export function skull(R: Raster, c: V3, r: number, eye: Mat | null, open = 0, bone: Mat = BONE): void {
  R.sphere(...c, r, bone, (s) => {
    if (s.nf > 0.45 && Math.hypot(Math.abs(s.nr) - 0.4, (s.nu + 0.08) * 1.1) < 0.24) return INK;
    if (s.nf > 0.7 && Math.abs(s.nr) < 0.1 && s.nu < -0.3 && s.nu > -0.5) return INK;
    return s.nu < -0.55 ? BONE_DARK : undefined;
  });
  const j: V3 = [c[0] + r * 0.42, c[1], c[2] - r * (0.78 + open * 0.35)];
  R.capsule(j[0], j[1] - r * 0.28, j[2], j[0], j[1] + r * 0.28, j[2], r * 0.42, r * 0.42, bone, (s) => (s.nf > 0.3 && s.u > j[2] - r * 0.15 && Math.sin(((s.r - c[1]) / r) * 14) > 0 ? INK : undefined));
  const px = Math.max(1, Math.round(r * 10));
  if (eye) stare(R, [c[0], c[1], c[2] - r * 0.06], r, eye, { spread: 0.42, h: px, w: px, glow: 1 + r * 12 });
}
