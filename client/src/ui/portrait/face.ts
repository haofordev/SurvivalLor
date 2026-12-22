/** Head, features and expressions of the portraits. */
import type { NpcAgeGroup, NpcMood, NpcTrait } from '../../../../shared/index';
import { alpha, circle, inkOf, light, luma, mix, path, shadow, type Pen } from './pen';

/** Horizontal shift of the features: the head is turned slightly to its left (screen right). */
export const TURN = 3;
/** Centre of the features. */
export const CX = 100 + TURN;
/** Half width of the skull. */
export const HEAD_W = 30.5;

export interface FaceSpec {
  fem: boolean;
  age: NpcAgeGroup;
  skin: string;
  hair: string;
  iris: string;
  beard: Beard;
  trait: NpcTrait;
  mood: NpcMood;
  /** 0..1 variations: jaw, eyes, nose, mouth, brows. */
  v: number[];
  /** Small extras. */
  mole: boolean;
  freckles: boolean;
  scar: boolean;
}
export type Beard = 'none' | 'stubble' | 'goatee' | 'mustache' | 'full' | 'long';

// ---------------------------------------------------------------- expressions

interface Expr {
  /** Upper lid 0 closed .. 1 relaxed .. 1.25 wide. */
  open: number;
  /** Upper lid slope: + outer corner droops (sad), − inner corner drops (angry). */
  tilt: number;
  /** Lower lid pushed up 0..1. */
  lower: number;
  gx: number;
  gy: number;
  iris: number;
  /** Brow height (− up), slope (+ inner end up, − inner end down), arch. */
  by: number;
  bt: number;
  arch: number;
  /** Extra lift of one brow. */
  asym: number;
  /** Mouth corners −1..1, half width, opening 0..1, one-sided smirk. */
  curve: number;
  mw: number;
  gap: number;
  smirk: number;
  teeth: boolean;
  wavy: boolean;
  blush: number;
  /** Closed smiling eyes. */
  arcs: boolean;
}

const BASE: Expr = { open: 0.92, tilt: 0, lower: 0, gx: 0, gy: 0, iris: 1, by: 0, bt: 0, arch: 1, asym: 0, curve: 0.2, mw: 8, gap: 0, smirk: 0, teeth: false, wavy: false, blush: 0, arcs: false };
const TRAIT: Record<NpcTrait, Partial<Expr>> = {
  cheerful: { open: 1.02, by: -1.6, arch: 1.4, curve: 0.85, mw: 9.5, gap: 0.42, teeth: true, blush: 0.25, lower: 0.12 },
  gruff: { open: 0.7, by: 1.8, bt: -0.55, tilt: -0.3, arch: 0.6, curve: -0.45, mw: 9, smirk: -0.3 },
  shy: { open: 0.86, bt: 0.55, tilt: 0.2, gx: -2.2, gy: 1.4, curve: 0.12, mw: 5, blush: 0.5 },
  calm: { open: 0.72, by: -0.4, curve: 0.45, mw: 8, arch: 0.9 },
  playful: { open: 0.95, asym: 3, bt: -0.12, curve: 0.45, mw: 8.5, smirk: 0.9, gx: 1.2, lower: 0.18 },
  stern: { open: 0.8, by: 0.8, bt: -0.32, tilt: -0.15, arch: 0.7, curve: -0.12, mw: 8.5 },
  dreamy: { open: 0.68, by: -2.4, bt: 0.22, tilt: 0.12, gx: 1.8, gy: -1.8, curve: 0.35, mw: 6, blush: 0.18, iris: 1.06 },
  practical: { open: 0.84, asym: 1.3, by: 0, bt: -0.08, curve: 0.08, mw: 7.5, smirk: 0.25 },
};

function exprOf(trait: NpcTrait, mood: NpcMood): Expr {
  const e: Expr = { ...BASE, ...TRAIT[trait] };
  const loud = trait === 'cheerful' || trait === 'playful';
  const hard = trait === 'gruff' || trait === 'stern';
  switch (mood) {
    case 'happy':
      e.curve = hard ? 0.7 : 1;
      e.mw = Math.max(e.mw, hard ? 9 : 10);
      e.gap = loud ? 0.85 : trait === 'dreamy' || trait === 'practical' ? 0.45 : trait === 'calm' ? 0.25 : 0;
      e.teeth = e.gap > 0;
      e.smirk *= 0.4;
      e.lower = 0.35;
      e.by -= 1.6;
      e.bt = hard ? -0.15 : Math.max(0.08, e.bt * 0.6);
      e.tilt = 0;
      e.gx *= 0.3;
      e.gy *= 0.3;
      e.blush = Math.max(e.blush, 0.4);
      e.arcs = trait === 'cheerful' || trait === 'shy';
      e.open = Math.max(e.open, 0.85);
      break;
    case 'sad':
      e.open = Math.min(e.open, 0.8);
      e.tilt = 0.55;
      e.bt = hard ? 0.55 : 0.95;
      e.by = -0.6;
      e.asym *= 0.3;
      e.curve = hard ? -0.6 : -0.8;
      e.mw = 6.5;
      e.gap = 0;
      e.teeth = false;
      e.smirk = 0;
      e.gx = -1.2;
      e.gy = 1.8;
      e.blush *= 0.4;
      break;
    case 'angry':
      e.open = 0.8;
      e.tilt = -0.6;
      e.bt = -1;
      e.by = 2.2;
      e.asym *= 0.3;
      e.lower = 0.22;
      e.curve = -0.8;
      e.mw = hard || loud ? 9.5 : 6.5;
      e.gap = trait === 'gruff' || loud ? 0.4 : 0;
      e.teeth = e.gap > 0;
      e.smirk = 0;
      e.gx = 0;
      e.gy = 0;
      e.iris = 0.92;
      e.blush = trait === 'shy' ? 0.5 : 0;
      break;
    case 'blush':
      e.blush = 1;
      e.gx = -3;
      e.gy = 0.8;
      e.open = Math.min(0.92, e.open + 0.06);
      e.bt = hard ? -0.3 : 0.55;
      e.by = -0.6;
      e.curve = hard ? -0.2 : 0.4;
      e.mw = 6;
      e.gap = 0;
      e.teeth = false;
      e.smirk = 0;
      e.wavy = true;
      break;
    case 'surprised':
      e.open = 1.24;
      e.tilt = 0;
      e.lower = 0;
      e.iris = 0.84;
      e.by = hard ? -3 : -4.6;
      e.bt = 0.2;
      e.asym = 0;
      e.arch = 1.6;
      e.gx = 0;
      e.gy = 0;
      e.curve = 0;
      e.mw = 4;
      e.gap = 1;
      e.teeth = false;
      e.smirk = 0;
      e.blush *= 0.6;
      break;
    default:
      break;
  }
  return e;
}

// ---------------------------------------------------------------- head

export function facePath(s: FaceSpec): Path2D {
  const W = HEAD_W;
  const j = (s.fem ? 19.5 : 24.8) + (s.v[0] - 0.5) * 3 + (s.age === 'old' ? 1 : s.age === 'middle' ? 0.6 : 0);
  const ch = (s.fem ? 4.8 : 9.6) + (s.v[1] - 0.5) * 2.5;
  const chinY = (s.fem ? 122.5 : 127) + (s.v[2] - 0.5) * 2;
  const jy = s.fem ? 107 : 111;
  const L = 100 - W;
  const R = 100 + W;
  const c = 100 + TURN * 0.6;
  return path(
    `M${L} 70C${L} 84 ${L + 0.5} 94 ${100 - j} ${jy}Q${100 - j + 5} ${chinY - 5} ${c - ch} ${chinY}Q${c} ${chinY + 1.8} ${c + ch} ${chinY}Q${100 + j - 3} ${chinY - 5} ${100 + j} ${jy}C${R - 0.5} 94 ${R} 84 ${R} 70C${R} 30 ${L} 30 ${L} 70Z`,
  );
}

export function drawNeck(p: Pen, s: FaceSpec): void {
  const w = s.fem ? 10.5 : 15;
  const n = path(`M${100 - w} 104L${100 - w} 140L${100 - w - 3} 152L100 192L${100 + w + 3} 152L${100 + w} 140L${100 + w} 104Z`);
  p.shape(n, s.skin, { ink: skinInk(s.skin), sh: `M70 100L132 100L${100 + w} 142Q104 134 ${100 - w} 128Z` });
  const ink = alpha(skinInk(s.skin), 0.55);
  p.swoosh(97, 157, 88, 152, 74, 153, 1.5, ink, 'start');
  p.swoosh(104, 157, 113, 152, 127, 153, 1.5, ink, 'start');
  if (s.age === 'old') {
    p.swoosh(96, 130, 95, 138, 97, 147, 1.2, ink);
    p.swoosh(106, 130, 107, 138, 104, 147, 1.2, ink);
  }
}

export const skinInk = (skin: string): string => mix(mix(skin, '#5a1f1c', 0.62), '#1a0d14', luma(skin) < 0.35 ? 0.62 : 0.38);
export const skinShadow = (skin: string): string => mix(skin, mix('#a2434a', '#2c1030', luma(skin) < 0.4 ? 0.75 : 0.25), luma(skin) < 0.4 ? 0.42 : 0.34);

export function drawEars(p: Pen, s: FaceSpec): void {
  const ink = skinInk(s.skin);
  const sh = skinShadow(s.skin);
  for (const k of [-1, 1]) {
    const x = 100 + k * (HEAD_W + 1.5);
    const e = circle(x, 87, 5, 8.5, k * 0.18);
    p.outline(e, ink, 0.9);
    p.fill(e, s.skin);
    p.clip(e, () => p.fill(circle(x + k * 0.6, 88, 2.6, 5.4, k * 0.18), sh));
  }
}

/** Skin, cast shadow of the hair (`cast`, a path), then every feature. Brows are drawn separately (over the hair). */
export function drawFace(p: Pen, s: FaceSpec, cast: Path2D | null): void {
  const f = facePath(s);
  const ink = skinInk(s.skin);
  const sh = skinShadow(s.skin);
  const e = exprOf(s.trait, s.mood);
  p.outline(f, ink);
  p.fill(f, s.skin);
  p.clip(f, () => {
    // side shadow along the far cheek and jaw
    p.fill(path(`M140 60L127 72Q128 92 ${s.fem ? 118 : 121} 107Q113 117 100 121L104 130L140 130Z`), sh);
    if (cast) {
      p.c.save();
      p.c.translate(1.2, 4.2);
      p.fill(cast, sh);
      p.c.restore();
    }
    const cheek = e.blush * (s.fem || s.mood === 'blush' ? 1 : 0.5);
    if (cheek > 0 || s.fem) {
      const a = Math.max(s.fem ? 0.14 : 0, cheek * 0.5);
      for (const k of [-1, 1]) {
        const x = CX + k * 18.5;
        const g = p.c.createRadialGradient(x, 99, 0, x, 99, 11);
        g.addColorStop(0, alpha('#f0485a', a));
        g.addColorStop(1, alpha('#f0485a', 0));
        p.fill(circle(x, 99, 11), g);
      }
      if (cheek > 0.8) for (const k of [-1, 1]) for (let i = -1; i <= 1; i++) p.swoosh(CX + k * 18.5 + i * 3.4 + 1, 97.5, CX + k * 18.5 + i * 3.4, 99, CX + k * 18.5 + i * 3.4 - 1.4, 101, 1.1, alpha('#c22a44', 0.75));
    }
    if (s.freckles) for (const [x, y] of [[-15, 97], [-19, 99], [-12, 100], [14, 97], [18, 99], [11, 100], [-2, 95], [3, 95.5]]) p.fill(circle(CX + x, y, 0.8 * p.k), alpha(ink, 0.45));
    if (s.age !== 'young') wrinkles(p, s, ink);
    if (s.beard !== 'none') drawStubbleBase(p, s);
  });
  if (s.scar) {
    p.swoosh(CX + 17, 91, CX + 20, 98, CX + 19, 106, 2.2, alpha(mix(s.skin, '#b8424a', 0.6), 0.9));
    p.swoosh(CX + 16.2, 91, CX + 19, 98, CX + 18.2, 106, 0.8, alpha(light(s.skin, 0.7), 0.8));
  }
  drawNose(p, s, ink, sh);
  if (s.beard === 'full' || s.beard === 'long' || s.beard === 'goatee') drawBeard(p, s);
  drawMouth(p, s, e, ink);
  if (s.beard !== 'none' && s.beard !== 'stubble') drawMustache(p, s, e);
  if (s.mole) p.fill(circle(CX - 10, 112, 0.9 * p.k), ink);
  drawEye(p, s, e, -1, ink);
  drawEye(p, s, e, 1, ink);
}

function wrinkles(p: Pen, s: FaceSpec, ink: string): void {
  const old = s.age === 'old';
  const c = alpha(ink, old ? 0.62 : 0.4);
  const w = old ? 1.35 : 1;
  // nose to mouth, under the eyes, crow's feet
  p.swoosh(CX - 7.5, 101.5, CX - 13, 105, CX - 13.5, old ? 113 : 109.5, w, c);
  p.swoosh(CX + 7.5, 101.5, CX + 13, 105, CX + 13.5, old ? 113 : 109.5, w, c);
  for (const k of [-1, 1]) {
    p.swoosh(CX + k * 9.5, 95, CX + k * 14, 97.6, CX + k * 19, 95.6, w * 0.9, c);
    p.swoosh(CX + k * 24.5, 86, CX + k * 26.5, 85.5, CX + k * 28.5, 84, w * 0.8, c);
    if (old) {
      p.swoosh(CX + k * 24.3, 88.5, CX + k * 26.5, 89.6, CX + k * 28, 90.6, w * 0.8, c);
      p.swoosh(CX + k * 22, 101, CX + k * 21, 106, CX + k * 17, 110, 1.2, c);
    }
  }
  if (old) {
    p.swoosh(CX - 13, 62, CX, 59.8, CX + 13, 62, 1.2, c);
    p.swoosh(CX - 15, 67, CX, 64.6, CX + 15, 67, 1.2, c);
  }
}

// ---------------------------------------------------------------- eyes

function eyeBox(s: FaceSpec, k: number): { x: number; y: number; w: number; h: number } {
  const old = s.age === 'old' ? 0.86 : s.age === 'middle' ? 0.94 : 1;
  const far = k > 0 ? 0.93 : 1;
  const x = CX + k * (s.fem ? 14.6 : 14.4) + (k > 0 ? -0.6 : -0.4);
  return { x, y: 87, w: (s.fem ? 8.9 : 8.2) * far * (0.96 + old * 0.04), h: (s.fem ? 7.2 : 5.5) * old * (0.94 + s.v[3] * 0.14) };
}

function drawEye(p: Pen, s: FaceSpec, e: Expr, k: number, ink: string): void {
  const { x, y, w, h } = eyeBox(s, k);
  const lash = mix(mix(s.hair, '#1a0f16', s.age === 'old' ? 0.72 : 0.82), '#1a0f16', 0.3);
  const X = (u: number) => x + k * u * w; // u: −1 inner corner .. 1 outer corner
  if (e.arcs) {
    p.swoosh(X(-1), y + 2.4, X(0), y - h * 1.15, X(1.05), y + 1.6, 3.4, lash);
    if (s.fem) p.swoosh(X(0.85), y - 0.6, X(1.2), y - 0.6, X(1.45), y - 2.6, 1.6, lash, 'start');
    return;
  }
  const inY = y + 1.6 + e.tilt * -1.6;
  const outY = y - (s.fem ? 0.6 : 0.2) + e.tilt * 2.6;
  // top lid passes over the iris at −h·open
  const top = y - h * 1.32 * e.open + 0.4;
  const topIn = top + (e.tilt < 0 ? -e.tilt * 5.5 : -e.tilt * 1.6);
  const topOut = top + (e.tilt > 0 ? e.tilt * 5 : e.tilt * 1.6);
  const bot = y + h * (1.04 - e.lower * 0.55);
  const lid = `M${X(-1)} ${inY}C${X(-0.62)} ${topIn} ${X(0.45)} ${topOut} ${X(1)} ${outY}`;
  const eye = path(`${lid}C${X(0.72)} ${bot + 0.6} ${X(-0.5)} ${bot + 1.2} ${X(-1)} ${inY}Z`);
  p.fill(eye, '#fdfaf6');
  p.clip(eye, () => {
    p.fill(path(`M${x - w - 2} ${y - h * 1.6}L${x + w + 2} ${y - h * 1.6}L${x + w + 2} ${top + h * 0.72}Q${x} ${top + h * 0.34} ${x - w - 2} ${top + h * 0.72}Z`), '#c9bfd2');
    const ix = x + e.gx + 0.4;
    const iy = y + h * 0.02 + e.gy;
    const ry = h * (s.fem ? 1.06 : 1.08) * e.iris;
    const rx = Math.min(ry * 0.86, w * 0.62);
    const iris = circle(ix, iy, rx, ry);
    p.fill(iris, mix(s.iris, '#150a18', 0.72));
    const g = p.c.createLinearGradient(0, iy - ry, 0, iy + ry);
    g.addColorStop(0, mix(s.iris, '#180c20', 0.7));
    g.addColorStop(0.5, s.iris);
    g.addColorStop(1, mix(s.iris, '#fff2c8', 0.5));
    p.fill(circle(ix, iy + 0.15, rx * 0.86, ry * 0.88), g);
    p.fill(circle(ix, iy, rx * 0.42, ry * 0.46), mix(s.iris, '#0c0510', 0.88));
    // reflected light low in the iris
    p.fill(path(`M${ix - rx * 0.62} ${iy + ry * 0.36}Q${ix} ${iy + ry * 1.02} ${ix + rx * 0.62} ${iy + ry * 0.36}Q${ix} ${iy + ry * 0.68} ${ix - rx * 0.62} ${iy + ry * 0.36}Z`), alpha(mix(s.iris, '#ffffff', 0.65), 0.75));
    // shadow of the lid on the eyeball
    p.c.save();
    p.c.translate(0, 1.7);
    p.c.lineWidth = 2.6;
    p.c.strokeStyle = 'rgba(40,20,50,0.4)';
    p.c.stroke(path(lid));
    p.c.restore();
    p.fill(circle(ix - rx * 0.36, iy - ry * 0.38, rx * 0.34, ry * 0.3), '#ffffff');
    p.fill(circle(ix + rx * 0.42, iy + ry * 0.4, rx * 0.17, ry * 0.15), 'rgba(255,255,255,0.9)');
    if (s.mood === 'sad' || (s.trait === 'dreamy' && s.mood !== 'angry')) p.fill(circle(ix + rx * 0.05, iy + ry * 0.66, rx * 0.2, ry * 0.12), 'rgba(255,255,255,0.85)');
  });
  // upper lash line, thick toward the outer corner
  const t = (s.fem ? 2.9 : 2.3) * p.k ** 0.6;
  const fl = s.fem ? 0.26 : 0.1;
  p.fill(
    path(
      `M${X(-1.02)} ${inY + 0.3}C${X(-0.66)} ${topIn - t * 0.75} ${X(0.42)} ${topOut - t * 1.1} ${X(1.06)} ${outY - t * 0.35}L${X(1.06 + fl)} ${outY - t * 0.6 - (s.fem ? 1.4 : 0)}L${X(1.0)} ${outY + 1.3}C${X(0.5)} ${topOut + 0.3} ${X(-0.58)} ${topIn + 0.25} ${X(-1.02)} ${inY + 0.3}Z`,
    ),
    lash,
  );
  if (s.fem && s.age !== 'old') {
    p.swoosh(X(0.72), outY - t * 1.1 - 1.4, X(1), outY - t - 2.6, X(1.18), outY - t - 4.2, 1.5, lash, 'start');
  }
  // lower lid and the crease above
  p.swoosh(X(0.95), outY + 0.8, X(0.62), bot + 0.5, X(-0.15), bot + 0.7, s.fem ? 1.3 : 1.1, alpha(lash, 0.7), 'start');
  p.swoosh(X(-0.62), top - 1.2 + (e.tilt < 0 ? -e.tilt * 2 : 0), X(0.2), top - t - 2.3 + (s.age === 'old' ? 1.2 : 0), X(1.02), outY - t - (s.age === 'old' ? 1.4 : 2.6), 1.1, alpha(ink, 0.62));
  if (s.mood === 'sad') p.fill(path(`M${X(-0.55)} ${bot + 0.6}Q${X(0)} ${bot + 2.6} ${X(0.6)} ${bot - 0.2}Q${X(0)} ${bot + 1.1} ${X(-0.55)} ${bot + 0.6}Z`), 'rgba(214,238,255,0.85)');
}

/** a: 1 on the skin, lower when drawn again over the hair. */
export function drawBrows(p: Pen, s: FaceSpec, a: number): void {
  const e = exprOf(s.trait, s.mood);
  const col = alpha(mix(s.hair, '#1c1016', s.age === 'old' ? 0.12 : 0.5), a);
  const th = ((s.fem ? 2.3 : 4) + (s.v[4] - 0.5) * (s.fem ? 0.6 : 1.4) + (s.age === 'old' && !s.fem ? 0.9 : 0)) * p.k ** 0.5;
  for (const k of [-1, 1]) {
    const { x, w, h } = eyeBox(s, k);
    const y = 87 - h * 1.35 - (s.fem ? 6.6 : 5) + e.by - (k > 0 ? e.asym : 0);
    const x0 = x - k * w * 0.98;
    const x1 = x + k * w * 1.18;
    const y0 = y + 1 - e.bt * 4.4;
    const y1 = y + 1.6 + e.bt * 2.6;
    const cx = x + k * w * 0.35;
    const cy = y - 2.4 * e.arch - Math.abs(e.bt) * 0.4;
    p.fill(
      path(
        `M${x0} ${y0 - th * 0.42}Q${cx} ${cy - th * 0.62} ${x1} ${y1}Q${cx} ${cy + th * 0.55} ${x0 + k * 0.5} ${y0 + th * 0.5}Q${x0 - k * 1.1} ${y0} ${x0} ${y0 - th * 0.42}Z`,
      ),
      col,
    );
  }
  if (a === 1 && (s.mood === 'angry' || (s.trait === 'gruff' && s.mood === 'neutral'))) {
    const c = alpha(skinInk(s.skin), 0.6);
    p.swoosh(CX - 2.4, 75, CX - 1.4, 78, CX - 2, 81, 1.2, c);
    p.swoosh(CX + 2.2, 75, CX + 1.4, 78, CX + 1.8, 81, 1.2, c);
  }
}

// ---------------------------------------------------------------- nose, mouth

function drawNose(p: Pen, s: FaceSpec, ink: string, sh: string): void {
  const y = 101.5 + (s.v[2] - 0.5) * 2;
  const x = CX + 1.6;
  const big = !s.fem || s.age === 'old';
  p.fill(path(`M${x - 0.6} ${y - 5}L${x + (big ? 5 : 3.6)} ${y + 0.4}Q${x + 1.5} ${y + 2.4} ${x - 2.6} ${y + 1}Z`), sh);
  if (big) p.swoosh(x + 1.2, 88, x + 2.6, 95, x + 3.8 + s.v[1], y - 1.2, 1.2, alpha(ink, 0.5));
  p.swoosh(x - (big ? 4 : 2.6), y + 0.8, x - 0.2, y + 3, x + (big ? 4 : 2.8), y + 0.4, big ? 1.7 : 1.4, alpha(ink, 0.85));
  p.fill(circle(CX - 0.4, y - 3.6, 1.2, 1.7), alpha(light(s.skin, 0.75), 0.8));
}

function drawMouth(p: Pen, s: FaceSpec, e: Expr, ink: string): void {
  const y = 111.6 + (s.fem ? 0 : 1.8);
  const x = CX + 0.4;
  const w = e.mw * (s.fem ? 0.92 : 1.06);
  const c = e.curve;
  const lineC = mix(ink, '#2a0c14', 0.3);
  const lip = mix(s.skin, s.fem ? '#d0384e' : '#a8463e', s.fem ? 0.5 : 0.28);
  const yl = y - c * 2.4 + (e.smirk < 0 ? 0.8 : 0);
  const yr = y - c * 2.4 - e.smirk * 2.2;
  if (e.gap > 0) {
    const g = e.gap;
    let m: Path2D;
    if (g === 1) m = circle(x, y + 1.4, 3.6, 4.8);
    else if (c >= 0) m = path(`M${x - w} ${yl}Q${x} ${y + 2.4 * c} ${x + w} ${yr}Q${x + w * 0.62} ${y + 4 + g * 8} ${x} ${y + 4 + g * 8}Q${x - w * 0.62} ${y + 4 + g * 8} ${x - w} ${yl}Z`);
    else m = path(`M${x - w} ${y + 2.6}Q${x - w * 0.6} ${y - 3.2} ${x} ${y - 2.6}Q${x + w * 0.6} ${y - 3.2} ${x + w} ${y + 2.6}Q${x} ${y + 1.4 + g * 5} ${x - w} ${y + 2.6}Z`);
    p.outline(m, lineC, 0.55);
    p.fill(m, '#7a1f2c');
    p.clip(m, () => {
      if (g !== 1) p.fill(circle(x + 0.5, y + 6.5 + g * 7, w * 0.62, 4.6), '#e0606a');
      else p.fill(circle(x, y + 6, 3, 2.6), '#d2545f');
      if (e.teeth) {
        if (c >= 0) p.fill(path(`M${x - w} ${yl - 2}L${x + w} ${yr - 2}L${x + w} ${yr + 1}Q${x} ${y + 2.4 * c + 4.4} ${x - w} ${yl + 1}Z`), '#fffaf2');
        else {
          p.fill(path(`M${x - w} ${y - 5}H${x + w}V${y + 6}H${x - w}Z`), '#fffaf2');
          p.swoosh(x - w, y + 1.4, x, y - 0.6, x + w, y + 1.4, 1, alpha(lineC, 0.8));
        }
      }
    });
    if (g !== 1) p.swoosh(x - 3.4, y + 7.4 + g * 7, x, y + 8.8 + g * 7, x + 3.4, y + 7.4 + g * 7, 1.1, alpha(ink, 0.45));
    return;
  }
  if (e.wavy) {
    p.c.strokeStyle = lineC;
    p.c.lineWidth = 1.7 * p.k;
    p.c.stroke(path(`M${x - w} ${yl}Q${x - w * 0.5} ${y + 2.6} ${x} ${y}Q${x + w * 0.5} ${y - 2} ${x + w} ${yr + 0.4}`));
  } else {
    if (s.fem) p.fill(path(`M${x - w * 0.62} ${y + 0.4}Q${x} ${y + 5.4 + c} ${x + w * 0.62} ${y + 0.4}Q${x} ${y + 1.6 + c * 2} ${x - w * 0.62} ${y + 0.4}Z`), alpha(lip, 0.85));
    p.swoosh(x - w, yl, x, y + c * 3.4, x + w, yr, 2, lineC);
    p.fill(circle(x - w, yl, 0.75 * p.k), lineC);
    p.fill(circle(x + w, yr, 0.75 * p.k), lineC);
  }
  p.swoosh(x - 3.2, y + 6, x, y + 7.4, x + 3.2, y + 6, 1.4, alpha(ink, 0.42));
}

// ---------------------------------------------------------------- beards

function drawStubbleBase(p: Pen, s: FaceSpec): void {
  if (s.beard === 'mustache') return;
  const a = s.beard === 'stubble' ? 0.4 : 0.22;
  const col = mix(s.hair, '#2a2230', 0.4);
  const g = p.c.createLinearGradient(0, 98, 0, 116);
  g.addColorStop(0, alpha(col, 0));
  g.addColorStop(1, alpha(col, a));
  p.fill(path('M66 90L134 90L134 130L66 130Z'), g);
  if (s.beard === 'stubble') p.fill(path(`M${CX - 11} 108Q${CX - 6} 103.5 ${CX} 105Q${CX + 6} 103.5 ${CX + 11} 108Q${CX} 106.6 ${CX - 11} 108Z`), alpha(col, 0.3));
}

function drawBeard(p: Pen, s: FaceSpec): void {
  const L = 100 - HEAD_W;
  const R = 100 + HEAD_W;
  let b: Path2D;
  if (s.beard === 'goatee') b = path(`M${CX - 11} 111Q${CX - 14.5} 121 ${CX - 8} 128Q${CX - 2} 134 ${CX + 1} 133Q${CX + 7} 131 ${CX + 9} 127Q${CX + 14} 120 ${CX + 11} 111Q${CX + 9.5} 118 ${CX + 5} 118.4Q${CX} 120.6 ${CX - 5} 118.4Q${CX - 9.5} 118 ${CX - 11} 111Z`);
  else {
    const tip = s.beard === 'long' ? `Q76 142 88 158Q95 170 ${CX - 2} 176Q${CX + 9} 166 113 156Q126 140 126 122` : 'Q80 130 88 134L93 132L99 138L105 133L112 134.5Q123 129 126 118';
    b = path(`M${L - 0.5} 86Q${L} 106 75 ${s.beard === 'long' ? 124 : 119}${tip}Q${R} 106 ${R + 0.5} 86Q${R - 3} 98 ${CX + 16} 104Q${CX + 8} 101.5 ${CX} 105Q${CX - 8} 101.5 ${CX - 16} 104Q${L + 3} 98 ${L - 0.5} 86Z`);
  }
  const col = s.hair;
  if (s.beard === 'goatee') {
    const q = new Path2D();
    q.addPath(b, new DOMMatrix([1, 0, 0, 1, 0, 2.6]));
    b = q;
  }
  p.outline(b, inkOf(col));
  p.fill(b, col);
  p.clip(b, () => {
    p.fill(path('M118 96L140 80L140 180L104 180Q124 140 118 96Z'), shadow(col, 0.9));
    const c = alpha(inkOf(col), 0.55);
    if (s.beard === 'long') for (const x of [-15, -8, 0, 7, 14]) p.swoosh(CX + x, 120, CX + x * 1.1 + 3, 142, CX + x * 0.42, 164, 1.3, c);
    else if (s.beard === 'full') for (const x of [-17, -10, 8, 15]) p.swoosh(CX + x, 114, CX + x + 1, 122, CX + x * 0.8, 130, 1.2, c);
  });
  if (s.beard !== 'goatee') p.fill(circle(CX + 0.4, 114.6, 9.8, 4.8), mix(s.skin, skinShadow(s.skin), 0.55));
}

function drawMustache(p: Pen, s: FaceSpec, e: Expr): void {
  const y = (s.beard === 'goatee' ? 106.4 : 107.4) - e.gap * 1.2 - Math.max(0, e.curve) * 0.8;
  const w = s.beard === 'mustache' ? 13.5 : 12.5;
  const d = s.beard === 'long' ? 9 : 4.6;
  const t = s.beard === 'goatee' ? 2.6 : 4.4;
  const m = path(`M${CX + 0.4} ${y - 1}Q${CX - 6} ${y - 4} ${CX - w} ${y + d}Q${CX - 6} ${y + t} ${CX + 0.4} ${y + 2.4}Q${CX + 6.8} ${y + t} ${CX + w + 0.8} ${y + d}Q${CX + 6.8} ${y - 4} ${CX + 0.4} ${y - 1}Z`);
  p.shape(m, s.hair, { ink: inkOf(s.hair), w: 0.7, sh: `M${CX + 3} ${y - 5}L130 ${y - 5}L130 130L${CX + 6} 130Z` });
}
