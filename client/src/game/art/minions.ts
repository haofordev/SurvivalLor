/**
 * Pixel-art minions from the class data (MinionSpec.art): twelve shapes, coloured by art.color / art.glow and sized by art.scale.
 * The rest of the look follows the role and stats, never the kind: tank = shield or plates, ranged = bow, cannon or orb,
 * support = halo ring, bomber = burning core, speed 0 = rooted, big ones get a mane, crown, wings or spikes.
 * Animations: idle (4), move (6), attack (4).
 */
import { MINIONS } from '../../../../shared/index';
import type { MinionKind, MinionSpec } from '../../../../shared/index';
import { hashString } from '../../util/color';
import { dim, lit } from './classOutfit';
import { add, ik, lerpV, type V3 } from './human';
import { RASTER, hexRgb, mat, type Mat, type PixelSprite, type Raster, type Sample } from './raster';

export type MinionAnim = 'idle' | 'move' | 'attack';
export const MINION_FRAMES: Record<MinionAnim, number> = { idle: 4, move: 6, attack: 4 };

/** Model scale on screen: the data's scale, squeezed so the biggest do not hide the fight. */
export function minionScale(kind: MinionKind): number {
  return Math.pow(MINIONS[kind].art.scale, 0.8);
}
/** Flying ones hover this high (model units of their own scale): gowned spirits just off the ground, wings higher. */
const flyU = (m: MinionSpec): number => (!m.flying ? 0 : m.art.shape === 'spirit' ? 0.12 : m.art.shape === 'wisp' ? 0.3 : 0.42);

/** Height of each shape's model (tiles at scale 1) and half width. */
const TOP: Record<MinionSpec['art']['shape'], [number, number]> = {
  wisp: [0.6, 0.26], wolf: [0.74, 0.42], bear: [0.82, 0.46], bird: [0.5, 0.45], dragon: [0.95, 0.55], skeleton: [1.08, 0.3],
  golem: [1.08, 0.42], demon: [1.18, 0.36], elemental: [0.98, 0.34], spirit: [1.1, 0.32], plant: [1.05, 0.34], boar: [0.68, 0.42],
};
/** Top above the foot, tiles (bars, statuses). */
export function minionTop(kind: MinionKind): number {
  const m = MINIONS[kind];
  return (TOP[m.art.shape][0] + flyU(m)) * minionScale(kind);
}
export function minionHalfW(kind: MinionKind): number {
  return TOP[MINIONS[kind].art.shape][1] * minionScale(kind);
}

const INK = mat('#1a1420', { flat: true });
const IVORY = mat('#e8dcbc');
const STEEL = mat('#a9b3c0', { shiny: true });
const STEEL_DARK = mat('#6f7986', { shiny: true });
const WOOD = mat('#7a5232');
const BARK = mat('#6a4a2c');

interface Look {
  spec: MinionSpec;
  main: Mat;
  dark: Mat;
  light: Mat;
  glow: Mat;
  /** Eyes: burning in magic creatures, dark in plain animals. */
  eye: Mat;
  /** Data gives a glow colour (magic creature), else a plain animal. */
  magic: boolean;
  big: boolean;
  /** Grey-blue colours: machines and iron. */
  metal: boolean;
  /** 0..3, stable per kind: small variations. */
  v: number;
}

interface Pose {
  e: number;
  sw: number;
  cw: number;
  amp: number;
  breath: number;
  /** Attack 0..1..0. */
  hit: number;
}

const looks = new Map<MinionKind, Look>();
function lookOf(kind: MinionKind): Look {
  let l = looks.get(kind);
  if (l) return l;
  const spec = MINIONS[kind];
  const { color, glow, shape, scale } = spec.art;
  const [r, g, b] = hexRgb(color);
  const metal = Math.max(r, g, b) - Math.min(r, g, b) < 42 && b >= r;
  const o = { shiny: metal || (shape === 'golem' && Math.min(r, g, b) > 120) };
  l = {
    spec, metal, big: scale >= 1.35, magic: !!glow, v: hashString(kind) % 4,
    eye: glow ? mat(glow, { emissive: true }) : INK,
    main: mat(color, o), dark: mat(dim(color, 0.62), o), light: mat(lit(color, 0.35), o), glow: mat(glow ?? lit(color, 0.5), { emissive: true }),
  };
  looks.set(kind, l);
  return l;
}

const TAU = Math.PI * 2;

function eyes(R: Raster, head: V3, hr: number, m: Mat, spread = 0.45, w = 1, h = 1): void {
  for (const s of [-1, 1]) {
    const nf = Math.cos(spread);
    const nr = s * Math.sin(spread);
    R.dot(head[0] + hr * 1.02 * nf, head[1] + hr * 1.02 * nr, head[2] + 0.01, m, w, h, 4, nf, nr, 0, m.emissive ? 1.4 : undefined);
  }
}

/** A flat ring of small balls (halo, crown base). */
function halo(R: Raster, c: V3, rad: number, m: Mat): void {
  R.newPart();
  for (let i = 0; i < 16; i++) R.sphere(c[0] + Math.cos((i / 16) * TAU) * rad, c[1] + Math.sin((i / 16) * TAU) * rad, c[2], 0.014, m, undefined, true);
}

/** Glowing ball held or thrown. */
function orb(R: Raster, p: V3, r: number, m: Mat): void {
  R.sphere(...p, r, m);
  R.glowAt(...p, r * 90, m);
}

// ---------------------------------------------------------------- four legs: wolf, bear, boar

function quadruped(R: Raster, l: Look, p: Pose): void {
  const shape = l.spec.art.shape;
  const bear = shape === 'bear';
  const boar = shape === 'boar';
  const bulk = bear ? 1.45 : boar ? 1.3 : 1;
  const legU = bear ? 0.3 : boar ? 0.26 : 0.33;
  const bob = Math.abs(p.cw) * 0.02 * p.amp + p.breath;
  const lunge = p.hit * 0.1;
  const striped = !bear && !boar && l.big;
  const pelt = (s: Sample): Mat | undefined => {
    if (striped && Math.sin(s.f * 48 + Math.abs(s.r) * 10) > 0.62 && s.nu > -0.3) return INK;
    if (bear && l.spec.role === 'ranged' && Math.sin(s.f * 43 + 1) * Math.sin(s.u * 47) * Math.sin(s.r * 41 + 2) > 0.5) return l.glow; // stars
    return s.nu > 0.6 ? l.dark : s.nu < -0.45 ? l.light : undefined;
  };
  R.offF = lunge;
  for (const [f, r, s] of [[0.16, -0.085, p.sw], [0.16, 0.085, -p.sw], [-0.21, -0.085, -p.sw], [-0.21, 0.085, p.sw]] as V3[]) {
    const front = f > 0;
    const top: V3 = [f, r * bulk, legU + bob];
    const paw: V3 = [f + s * 0.12 * p.amp + (front ? p.hit * 0.12 : 0), r * bulk, 0.03 + Math.max(0, s) * 0.05 * p.amp + (front && r > 0 ? p.hit * 0.14 : 0)];
    const [kn, pw] = ik(top, paw, legU * 0.52, legU * 0.52, front ? [-1, 0, 0] : [1, 0, 0]);
    R.capsule(...top, ...kn, 0.05 * bulk, 0.037 * bulk, l.main, pelt);
    R.capsule(...kn, ...pw, 0.035 * bulk, 0.032 * bulk, l.dark);
    R.sphere(pw[0] + 0.02, pw[1], pw[2], 0.032 * bulk, boar ? INK : l.dark);
  }
  const back: V3 = [-0.2, 0, legU + 0.05 * bulk + bob];
  const chest: V3 = [0.15, 0, legU + 0.08 * bulk + bob];
  R.capsule(...back, ...chest, 0.125 * bulk, 0.14 * bulk, l.main, pelt);
  if (bear || boar) R.sphere(0.06, 0, chest[2] + 0.07, 0.14 * bulk * 0.85, l.main, pelt, true); // hump
  const wag = Math.sin(p.e * TAU) * 0.08;
  if (bear) R.sphere(-0.39, 0, back[2] + 0.03, 0.05, l.dark);
  else if (boar) R.capsule(-0.36, 0, back[2] + 0.02, -0.44, wag, back[2] - 0.08, 0.02, 0.014, l.dark);
  else R.capsule(-0.31, 0, back[2] + 0.03, -0.5, wag, back[2] + (striped ? -0.06 : 0.1), 0.05, 0.03, l.main, pelt);
  const head: V3 = [0.34 + (bear ? 0.05 : 0), 0, legU + (bear ? 0.24 : boar ? 0.1 : 0.2) + bob];
  const hr = bear ? 0.13 : boar ? 0.12 : 0.105;
  R.capsule(...chest, ...head, 0.09 * bulk, hr * 0.85, l.main, pelt);
  R.sphere(...head, hr, l.main, pelt);
  const nose: V3 = [head[0] + (bear ? 0.14 : 0.17), 0, head[2] - 0.045];
  R.capsule(...head, ...nose, hr * 0.6, boar ? 0.055 : 0.044, boar ? l.main : l.light);
  R.sphere(nose[0] + (boar ? 0.035 : 0.018), 0, nose[2] + 0.01, boar ? 0.034 : 0.023, boar ? l.dark : INK);
  if (p.hit > 0.4) R.capsule(head[0] + 0.03, 0, head[2] - 0.075, nose[0] - 0.02, 0, nose[2] - 0.075, 0.034, 0.024, l.dark);
  for (const s of [-1, 1]) {
    if (bear) R.sphere(head[0] - 0.03, s * 0.09, head[2] + 0.1, 0.038, l.dark);
    else {
      R.newPart();
      R.tri(head[0] - 0.02, s * 0.035, head[2] + 0.07, head[0] - 0.05, s * 0.1, head[2] + (boar ? 0.15 : 0.2), head[0] + 0.03, s * 0.085, head[2] + 0.06, l.dark);
    }
    if (boar) R.capsule(nose[0] - 0.03, s * 0.05, nose[2] - 0.03, nose[0] + 0.05, s * 0.085, nose[2] + 0.07, 0.018, 0.006, IVORY);
  }
  eyes(R, [head[0] + 0.02, 0, head[2] + 0.025], hr * 0.95, l.eye, 0.55);
  if (boar || (l.magic && !striped)) {
    // bristles, or a burning mane along the spine
    const m = boar ? l.dark : l.glow;
    for (let i = 0; i < 6; i++) {
      const f = -0.22 + i * 0.09;
      const u = legU + 0.05 * bulk + bob + 0.115 * bulk + (bear || boar ? 0.07 * Math.max(0, 1 - Math.abs(f - 0.06) * 4) : 0);
      const h = 0.07 + 0.03 * Math.sin(p.e * TAU + i * 2);
      R.newPart();
      R.tri(f - 0.03, -0.025, u - 0.02, f + 0.045, 0.025, u - 0.02, f - 0.05, 0, u + h, m);
    }
    if (!boar) R.glowAt(0, 0, legU + 0.25 * bulk, 4, l.glow);
  }
  if (striped) R.capsule(chest[0] + 0.03, 0, chest[2] + 0.07, head[0] - 0.08, 0, head[2], 0.15, 0.135, l.light, (s) => (s.nf > 0.75 ? null : undefined)); // ruff
  if (l.spec.role === 'tank' || (bear && l.magic && l.spec.role === 'melee')) {
    // back plate with a glowing rune
    R.capsule(-0.16, 0, back[2] + 0.06 * bulk, 0.1, 0, chest[2] + 0.08 * bulk, 0.12 * bulk, 0.14 * bulk, boar ? l.dark : STEEL_DARK, (s) =>
      s.nu < 0.35 ? null : Math.abs(s.r) < 0.02 ? l.glow : undefined,
    );
  }
}

// ---------------------------------------------------------------- wings: bird, dragon

function wing(R: Raster, l: Look, root: V3, s: number, span: number, flap: number, skin: boolean): void {
  const wrist: V3 = [root[0] + 0.04, root[1] + s * span * 0.45, root[2] + 0.1 + flap * span * 0.3];
  const tip: V3 = [root[0] - 0.12, root[1] + s * span, root[2] + 0.02 + flap * span * 0.62];
  if (skin) {
    const t2: V3 = [root[0] - 0.26, root[1] + s * span * 0.66, root[2] - 0.08 + flap * span * 0.3];
    const t3: V3 = [root[0] - 0.24, root[1] + s * span * 0.25, root[2] - 0.1];
    R.newPart();
    R.tri(...wrist, ...tip, ...lerpV(lerpV(tip, t2, 0.5), wrist, 0.22), l.dark);
    R.tri(...wrist, ...lerpV(lerpV(tip, t2, 0.5), wrist, 0.22), ...t2, l.dark);
    R.tri(...wrist, ...t2, ...lerpV(lerpV(t2, t3, 0.5), wrist, 0.22), l.dark);
    R.tri(...wrist, ...lerpV(lerpV(t2, t3, 0.5), wrist, 0.22), ...t3, l.dark);
    R.tri(...wrist, ...t3, ...root, l.dark);
    R.capsule(...root, ...wrist, 0.03, 0.022, l.main);
    R.capsule(...wrist, ...tip, 0.02, 0.008, l.main, undefined, true);
    R.capsule(...wrist, ...t2, 0.012, 0.006, l.main);
  } else {
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      const a = k < 0.5 ? lerpV(root, wrist, k * 2) : lerpV(wrist, tip, k * 2 - 1);
      R.capsule(...a, a[0] - 0.17 + 0.05 * k, a[1] + s * 0.05 * k, a[2] - 0.03, 0.036, 0.02, i > 3 && l.magic ? l.glow : i % 2 ? l.dark : l.main, undefined, i > 0 && i % 2 === 0);
    }
    R.capsule(...root, ...wrist, 0.04, 0.034, l.light);
    R.capsule(...wrist, ...tip, 0.034, 0.014, l.light, undefined, true);
  }
}

function bird(R: Raster, l: Look, p: Pose): void {
  const flap = Math.sin(p.e * TAU) * (p.hit > 0 ? 0.4 : 1);
  R.offF = p.hit * 0.14;
  R.offU += flap * -0.03 - p.hit * 0.1;
  const c: V3 = [0, 0, 0.12];
  R.capsule(-0.1, 0, 0.11, 0.08, 0, 0.14, 0.06, 0.075, l.main, (s) => (s.nu < -0.2 ? l.light : undefined));
  R.newPart();
  for (const s of [-1, 0, 1]) R.capsule(-0.13, s * 0.015, 0.1, -0.3, s * 0.06, 0.08, 0.03, 0.022, s ? l.dark : l.main, undefined, true);
  const head: V3 = [0.15, 0, 0.21];
  R.sphere(...head, 0.066, l.light);
  R.capsule(head[0] + 0.05, 0, head[2], head[0] + 0.115, 0, head[2] - 0.035, 0.026, 0.008, mat('#e8a83a'));
  if (l.big) for (const s of [-1, 0, 1]) R.capsule(head[0] - 0.03, s * 0.02, head[2] + 0.05, head[0] - 0.13, s * 0.05, head[2] + 0.13, 0.014, 0.006, l.glow);
  eyes(R, head, 0.062, l.magic ? l.glow : INK, 0.7);
  for (const s of [-1, 1]) wing(R, l, [c[0] + 0.02, s * 0.05, c[2] + 0.04], s, 0.46, flap, false);
  for (const s of [-1, 1]) R.capsule(0.02, s * 0.035, 0.06, 0.05 + p.hit * 0.08, s * 0.04, 0, 0.012, 0.01, mat('#e8a83a'));
}

function dragon(R: Raster, l: Look, p: Pose): void {
  const flap = Math.sin(p.e * TAU);
  const fly = !!l.spec.flying;
  if (fly) R.offU += flap * -0.04;
  const belly = (s: Sample) => (s.nu < -0.25 ? l.light : s.nu > 0.88 ? l.dark : undefined);
  const base = 0.26 + p.breath;
  for (const [f, r, s] of [[0.13, -0.1, p.sw], [0.13, 0.1, -p.sw], [-0.17, -0.1, -p.sw], [-0.17, 0.1, p.sw]] as V3[]) {
    const foot: V3 = fly ? [f - 0.1, r * 0.9, 0.08] : [f + 0.03 + s * 0.09 * p.amp, r * 1.15, 0.03 + Math.max(0, s) * 0.04 * p.amp];
    R.capsule(f, r, base, ...foot, 0.055, 0.038, l.main);
    R.sphere(foot[0] + 0.03, foot[1], foot[2], 0.034, l.dark);
  }
  R.capsule(-0.16, 0, base + 0.03, 0.14, 0, base + 0.08, 0.12, 0.13, l.main, belly);
  // tail in three bends
  const wag = Math.sin(p.e * TAU) * 0.08;
  const t1: V3 = [-0.36, wag * 0.5, base - 0.02];
  const t2: V3 = [-0.54, wag, base + 0.03];
  R.capsule(-0.18, 0, base + 0.02, ...t1, 0.09, 0.055, l.main, belly);
  R.capsule(...t1, ...t2, 0.055, 0.022, l.main, belly, true);
  R.newPart();
  R.tri(t2[0] + 0.02, t2[1] - 0.05, t2[2], t2[0] + 0.02, t2[1] + 0.05, t2[2], t2[0] - 0.1, t2[1], t2[2] + 0.02, l.dark);
  const neck: V3 = [0.27, 0, base + 0.26];
  const head: V3 = [0.36 + p.hit * 0.08, 0, base + 0.36 - p.hit * 0.05];
  R.capsule(0.14, 0, base + 0.1, ...neck, 0.09, 0.06, l.main, belly);
  R.capsule(...neck, ...head, 0.06, 0.07, l.main, belly, true);
  R.sphere(...head, 0.085, l.main);
  R.capsule(...head, head[0] + 0.15, 0, head[2] - 0.03, 0.06, 0.042, l.main);
  if (p.hit > 0.3) {
    R.capsule(head[0] + 0.02, 0, head[2] - 0.07, head[0] + 0.12, 0, head[2] - 0.13, 0.036, 0.024, l.dark);
    orb(R, [head[0] + 0.2, 0, head[2] - 0.07], 0.05, l.glow);
  }
  for (const s of [-1, 1]) R.capsule(head[0] - 0.03, s * 0.05, head[2] + 0.05, head[0] - 0.17, s * 0.09, head[2] + 0.15, 0.024, 0.006, IVORY);
  eyes(R, head, 0.085, l.glow, 0.65);
  for (let i = 0; i < 5; i++) {
    const f = -0.2 + i * 0.09;
    R.newPart();
    R.tri(f - 0.03, 0, base + 0.13, f + 0.04, 0, base + 0.15, f - 0.04, 0, base + 0.23, l.magic ? l.glow : l.dark);
  }
  for (const s of [-1, 1]) wing(R, l, [0.02, s * 0.08, base + 0.16], s, l.big ? 0.6 : 0.42, fly ? flap : 0.55 + 0.12 * flap, true);
}

// ---------------------------------------------------------------- two legs: skeleton (and corpse), demon

interface Body {
  head: V3;
  chest: V3;
  hl: V3;
  hr: V3;
}

function biped(R: Raster, l: Look, p: Pose, o: { limb: number; w: number; hunch: number; bare: Mat; torso: Mat; torsoFx?: (s: Sample) => Mat | null | undefined; hl: V3; hr: V3 }): Body {
  const bob = -Math.abs(p.cw) * 0.015 * p.amp + p.breath;
  const hipU = 0.4 + bob;
  const lean = o.hunch + p.hit * 0.07;
  const chest: V3 = [lean, 0, 0.67 + bob];
  for (const s of [-1, 1]) {
    const hip: V3 = [0, s * 0.07 * o.w, hipU];
    const foot: V3 = [-s * p.sw * 0.14 * p.amp, s * 0.085 * o.w, 0.045 + Math.max(0, -s * p.cw) * 0.05 * p.amp];
    const [kn, an] = ik(hip, foot, 0.2, 0.2, [1, 0, 0]);
    R.capsule(...hip, ...kn, 0.055 * o.limb, 0.044 * o.limb, o.bare);
    R.capsule(...kn, ...an, 0.044 * o.limb, 0.038 * o.limb, o.bare);
    R.capsule(...an, an[0] + 0.075, an[1], an[2] - 0.02, 0.036, 0.03, l.dark);
  }
  for (const s of [-1, 0, 1]) R.capsule(0, s * 0.045 * o.w, hipU, chest[0], s * 0.07 * o.w, chest[2], 0.068 * o.w, 0.08 * o.w, o.torso, o.torsoFx, s > -1);
  const arm = (s: number, h: V3): V3 => {
    const sh: V3 = [chest[0], s * 0.145 * o.w, chest[2] + 0.04];
    const [el, hd] = ik(sh, h, 0.17 * Math.max(1, o.w * 0.95), 0.17 * Math.max(1, o.w * 0.95), [-0.6, s * 0.5, -0.3]);
    R.capsule(...sh, ...el, 0.046 * o.limb, 0.04 * o.limb, o.bare);
    R.capsule(...el, ...hd, 0.04 * o.limb, 0.036 * o.limb, o.bare);
    R.sphere(...hd, 0.036 * Math.max(0.8, o.limb), o.bare);
    return hd;
  };
  const hl = arm(-1, add(o.hl, [0, 0, bob]));
  const hr = arm(1, add(o.hr, [0, 0, bob]));
  const head: V3 = [lean * 1.3, 0, chest[2] + 0.215];
  R.capsule(...chest, ...head, 0.04 * o.limb, 0.04 * o.limb, o.bare);
  return { head, chest, hl, hr };
}

function skeleton(R: Raster, l: Look, p: Pose): void {
  const { role } = l.spec;
  const pale = hexRgb(l.spec.art.color).reduce((a, b) => a + b, 0) > 480 || role !== 'melee'; // darker colours keep their flesh
  const up = p.hit;
  const hr: V3 = role === 'ranged' ? lerpV([0.2, 0.03, 0.7], [-0.02, 0.1, 0.76], up) : [0.14 + up * 0.2, 0.17 - up * 0.08, 0.5 + up * 0.26];
  const hl: V3 = role === 'ranged' ? [0.3, -0.06, 0.72] : pale ? [0.2, -0.16, 0.54] : [0.32, -0.12, 0.66 + 0.02 * p.sw];
  const b = biped(R, l, p, {
    limb: pale ? 0.55 : 0.95, w: pale ? 0.8 : 1, hunch: pale ? 0.02 : 0.08, bare: l.main, torso: pale ? l.main : l.dark, hl, hr: pale ? hr : [0.32, 0.12, 0.64 + up * 0.18],
    torsoFx: pale ? (s) => (role === 'bomber' && s.nf > -0.2 && Math.sin(s.u * 80) > 0 ? l.glow : Math.sin(s.u * 80) > 0.35 ? INK : undefined) : (s) => (Math.sin(s.f * 60 + s.u * 45) > 0.75 ? l.main : undefined),
  });
  const [hf, , hu] = b.head;
  R.sphere(...b.head, 0.125, l.main, (s) => {
    if (!pale) return s.nu > 0.45 ? l.dark : s.nf > 0.7 && Math.abs(s.nu + 0.45) < 0.1 ? INK : undefined;
    if (s.nf > 0.5 && Math.abs(s.nu + 0.02) < 0.2 && Math.abs(Math.abs(s.nr) - 0.38) < 0.2) return INK; // sockets
    return s.nf > 0.6 && s.nu < -0.45 && Math.sin(s.nr * 30) > 0 ? INK : undefined; // teeth
  });
  eyes(R, b.head, 0.122, pale || l.magic ? l.glow : IVORY, 0.42);
  if (l.magic && pale && role !== 'bomber') {
    // helmet with a crest
    R.sphere(hf, 0, hu + 0.012, 0.148, role === 'tank' ? STEEL_DARK : l.dark, (s) => (s.nu < 0.12 || (s.nf > 0.4 && s.nu < 0.35) ? null : Math.abs(s.nr) < 0.12 ? l.glow : undefined));
    for (const s of [-1, 1]) R.sphere(b.chest[0], s * 0.13, b.chest[2] + 0.06, 0.066, l.dark, (q) => (q.nu < -0.1 ? l.glow : undefined));
  }
  if (role === 'bomber') {
    R.glowAt(b.chest[0], 0, 0.56, 6, l.glow);
    for (const s of [-1, 1]) R.capsule(b.chest[0] - 0.05, s * 0.07, 0.74, b.chest[0] - 0.12, s * 0.12, 0.95, 0.03, 0.008, l.glow);
  } else if (role === 'ranged') {
    R.newPart();
    for (let i = 0; i < 6; i++) {
      const q = (k: number): V3 => [b.hl[0] + 0.07 * (1 - k * k), b.hl[1], b.hl[2] + k * 0.27];
      R.capsule(...q(-1 + i / 3), ...q(-1 + (i + 1) / 3), 0.015, 0.015, WOOD, undefined, true);
    }
    const nock: V3 = up > 0.2 ? b.hr : [b.hl[0] - 0.01, b.hl[1], b.hl[2]];
    for (const k of [-1, 1]) R.capsule(b.hl[0], b.hl[1], b.hl[2] + k * 0.27, ...nock, 0.004, 0.004, IVORY);
    R.capsule(...nock, b.hl[0] + 0.14, b.hl[1], b.hl[2], 0.007, 0.007, l.glow);
  } else if (pale) {
    // sword; a tank adds a tall shield
    const d: V3 = [0.35 + up * 0.8, 0.15, 1 - up * 0.9];
    R.capsule(...b.hr, b.hr[0] + d[0] * 0.38, b.hr[1] + d[1] * 0.38, b.hr[2] + d[2] * 0.38, 0.026, 0.01, STEEL, (s) => (s.t < 0.14 ? WOOD : l.magic && Math.abs(s.t - 0.5) < 0.2 ? l.glow : undefined));
    if (role === 'tank') {
      const c = add(b.hl, [0.07, -0.01, 0.02]);
      const e1: V3 = [0.25, 0.97, 0];
      R.disc(c, e1, [0, 0, 1.35], 0.17, l.dark, (s) => (s.t > 0.84 ? STEEL : s.t < 0.3 ? l.glow : undefined));
    }
  }
}

function demon(R: Raster, l: Look, p: Pose): void {
  const up = p.hit;
  const { role } = l.spec;
  const small = l.spec.art.scale < 1;
  const b = biped(R, l, p, {
    limb: small ? 0.8 : 1.25, w: small ? 0.9 : 1.25, hunch: 0.06, bare: l.main, torso: l.main,
    hl: [0.12 + up * 0.18, -0.26 + up * 0.08, 0.42 + up * 0.36], hr: [0.12 + up * 0.22, 0.26 - up * 0.1, 0.42 + up * 0.42],
    torsoFx: (s) => (s.u < 0.44 ? l.dark : s.nf > 0.5 && Math.abs(s.r) < 0.012 ? l.dark : s.nf > 0.2 && l.magic && Math.abs(s.u - 0.62 - Math.abs(s.r) * 0.7) < 0.014 ? l.glow : undefined),
  });
  const [hf, , hu] = b.head;
  const hr = small ? 0.14 : 0.125;
  R.sphere(...b.head, hr, l.main, (s) => (s.nf > 0.65 && Math.abs(s.nu + 0.42) < 0.12 ? (Math.sin(s.nr * 26) > 0.2 ? IVORY : INK) : s.nu > 0.6 ? l.dark : undefined));
  eyes(R, b.head, hr, l.glow, 0.45, l.big ? 2 : 1);
  for (const s of [-1, 1]) {
    const m: V3 = [hf + 0.01, s * (hr + 0.07), hu + 0.12];
    R.capsule(hf, s * hr * 0.7, hu + 0.07, ...m, 0.036, 0.026, IVORY);
    R.capsule(...m, hf + (l.v % 2 ? 0.08 : -0.05), s * (hr + 0.04), hu + (l.big ? 0.29 : 0.21), 0.026, 0.006, IVORY, undefined, true);
    const h = s < 0 ? b.hl : b.hr;
    R.newPart();
    for (const k of [-1, 0, 1]) R.capsule(h[0] + 0.02, h[1] + k * 0.02, h[2] - 0.02, h[0] + 0.07, h[1] + k * 0.03, h[2] - 0.05, 0.012, 0.004, IVORY, undefined, true); // claws
  }
  // tail with a spade tip
  const wag = Math.sin(p.e * TAU) * 0.08;
  R.capsule(-0.06, 0, 0.4, -0.26, wag, 0.24, 0.034, 0.02, l.main);
  R.capsule(-0.26, wag, 0.24, -0.38, wag * 1.6, 0.36, 0.02, 0.03, l.dark, undefined, true);
  if (role === 'tank') {
    // broken chains across the chest and from the wrists
    for (const s of [-1, 1]) {
      R.capsule(b.chest[0] + 0.1, s * 0.13, b.chest[2] + 0.05, 0.08, -s * 0.1, 0.45, 0.022, 0.022, STEEL, (q) => (Math.sin(q.t * 40) > 0.2 ? undefined : STEEL_DARK));
      const h = s < 0 ? b.hl : b.hr;
      R.capsule(...h, h[0], h[1] + s * 0.03, h[2] - 0.2 + 0.02 * p.sw, 0.02, 0.02, STEEL, (q) => (Math.sin(q.t * 30) > 0 ? undefined : STEEL_DARK));
    }
  } else for (const s of [-1, 1]) wing(R, l, [b.chest[0] - 0.1, s * 0.05, b.chest[2] + 0.04], s, small ? 0.3 : l.big ? 0.56 : 0.42, 0.45 + 0.12 * Math.sin(p.e * TAU), true);
  if (role === 'ranged') orb(R, add(b.hr, [0.05, 0, 0.09]), 0.042 + up * 0.02, l.glow);
  else if (l.big && l.magic) R.glowAt(b.chest[0] + 0.08, 0, 0.66, 4, l.glow);
}

// ---------------------------------------------------------------- golem (also turret, mech, corpse), elemental

function golem(R: Raster, l: Look, p: Pose): void {
  const { role, speed, art } = l.spec;
  const up = p.hit;
  const lum = hexRgb(art.color).reduce((a, b) => a + b, 0) / 3;
  const crystal = lum > 185;
  const skin = (s: Sample): Mat | undefined => {
    if (l.metal) return Math.abs(Math.sin(s.u * 26)) < 0.09 ? l.dark : Math.sin(s.u * 80) * Math.sin(s.r * 80) > 0.92 ? l.light : undefined; // plates, rivets
    const n = Math.sin(s.f * 41 + s.u * 23) + Math.sin(s.r * 37 - s.u * 29) + Math.sin(s.f * 17 - s.r * 19);
    if (l.magic && Math.abs(n) < 0.13) return l.glow; // cracks, stitches
    if (crystal) return s.nr * s.nf > 0.12 ? l.light : s.nu < -0.3 ? l.dark : undefined; // facets
    return n > 1.5 ? l.dark : n < -1.6 ? l.light : undefined;
  };
  if (!speed) {
    // planted gun: tripod, box, barrel that kicks back
    for (const a of [0.6, 2.7, 4.7]) R.capsule(0, 0, 0.42, Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0.02, 0.032, 0.026, STEEL_DARK);
    R.capsule(-0.12, 0, 0.55, 0.08, 0, 0.55, 0.13, 0.12, l.main, skin);
    R.capsule(0.08 - up * 0.07, 0, 0.58, 0.42 - up * 0.1, 0, 0.58, 0.05, 0.06, STEEL_DARK, (s) => (s.t > 0.86 ? (s.nf > 0.6 ? (up > 0.3 ? l.glow : INK) : l.light) : undefined));
    R.sphere(-0.03, 0, 0.7, 0.05, l.glow);
    if (up > 0.3) orb(R, [0.48, 0, 0.58], 0.06, l.glow);
    return;
  }
  const bob = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  for (const s of [-1, 1]) R.capsule(0, s * 0.11, 0.32 + bob, -s * p.sw * 0.12 * p.amp, s * 0.13, 0.08 + Math.max(0, -s * p.cw) * 0.04 * p.amp, 0.08, 0.092, l.main, skin);
  const lean = 0.05 + up * 0.08;
  R.sphere(lean * 0.5, 0, 0.47 + bob, 0.18, l.dark, skin);
  R.capsule(lean, -0.08, 0.68 + bob, lean, 0.08, 0.68 + bob, 0.2, 0.2, l.main, skin);
  R.sphere(lean + 0.17, 0, 0.68 + bob, 0.055, l.glow); // heart
  if (l.magic) R.glowAt(lean + 0.2, 0, 0.68 + bob, 4, l.glow);
  const head: V3 = [lean + 0.1, 0, 0.92 + bob];
  R.sphere(...head, 0.1, l.main, skin);
  eyes(R, head, 0.1, l.glow, 0.4, 2, 1);
  if (crystal || (l.big && !l.metal)) {
    // crystals or boulders growing on the back
    for (const [r, u, h] of [[-0.13, 0.78, 0.2], [0.1, 0.8, 0.27], [0, 0.72, 0.16]] as V3[]) {
      const tip: V3 = [lean - 0.24, r * 1.6, u + h + bob];
      if (crystal) R.capsule(lean - 0.1, r, u + bob, ...tip, 0.06, 0.008, l.light, (s) => (s.nr > 0.1 ? l.glow : undefined));
      else R.sphere(lean - 0.14, r, u + 0.05 + bob, 0.075, l.dark, skin);
    }
  } else if (l.metal) for (const s of [-1, 1]) R.capsule(lean - 0.16, s * 0.1, 0.76 + bob, lean - 0.18, s * 0.1, 1.02 + bob, 0.036, 0.042, STEEL_DARK, (q) => (q.t > 0.9 ? l.glow : undefined)); // exhausts
  for (const s of [-1, 1]) {
    const sh: V3 = [lean - 0.02, s * 0.25, 0.79 + bob];
    const gun = role === 'ranged' && s > 0;
    const fist: V3 = gun ? [lean + 0.24, s * 0.27, 0.66 + bob] : lerpV([lean + 0.1 + s * p.sw * -0.08, s * 0.32, 0.28], [lean + 0.24, s * 0.18, 1.0], up);
    const [el, hd] = ik(sh, fist, 0.26, 0.26, [-0.3, s * 0.8, -0.2]);
    R.sphere(...sh, l.big ? 0.12 : 0.1, l.dark, skin);
    R.capsule(...sh, ...el, 0.082, 0.072, l.main, skin);
    R.capsule(...el, ...hd, 0.072, 0.09, l.main, skin);
    if (gun) {
      R.capsule(...hd, hd[0] + 0.2 - up * 0.05, hd[1], hd[2], 0.075, 0.085, crystal ? l.light : STEEL_DARK, (q) => (q.t > 0.9 && q.nf > 0.5 ? l.glow : undefined));
      if (up > 0.3) orb(R, [hd[0] + 0.3, hd[1], hd[2]], 0.06, l.glow);
    } else R.sphere(...hd, 0.108, l.dark, skin);
  }
}

function elemental(R: Raster, l: Look, p: Pose): void {
  const up = p.hit;
  const rock = l.spec.role === 'tank';
  const hov = 0.03 * Math.sin(p.e * TAU);
  const flick = (i: number) => Math.sin(p.e * TAU + i * 2.1);
  const skin = (s: Sample): Mat | undefined => {
    const n = Math.sin(s.f * 31 + s.u * 27 - p.e * TAU) + Math.sin(s.r * 33 + s.u * 19);
    return n > 1.15 ? l.glow : n < -1.2 ? l.dark : undefined;
  };
  // body tapering to a tail over the ground
  R.capsule(-0.03 - 0.03 * p.amp, 0, 0.12 + hov, 0.02, 0, 0.42 + hov, 0.05, 0.13, l.main, skin);
  R.capsule(0.02, 0, 0.42 + hov, 0.04 + up * 0.05, 0, 0.62 + hov, 0.13, 0.17, l.main, skin, true);
  R.sphere(0.13 + up * 0.05, 0, 0.6 + hov, 0.055, l.glow);
  R.glowAt(0.05, 0, 0.58 + hov, 6, l.glow);
  const head: V3 = [0.07 + up * 0.06, 0, 0.86 + hov];
  R.sphere(...head, 0.105, l.main, skin);
  eyes(R, head, 0.105, INK, 0.45, 1, 2);
  // crest: flames, or stones
  for (let i = 0; i < 5; i++) {
    const r = (i - 2) * 0.05;
    if (rock) R.sphere(head[0] - 0.03, r * 1.6, head[2] + 0.08 - Math.abs(r) * 0.6, 0.045, i % 2 ? l.dark : l.light);
    else R.capsule(head[0] - 0.02, r, head[2] + 0.05, head[0] - 0.09 - 0.03 * flick(i), r * 1.7, head[2] + 0.2 + 0.05 * flick(i) - Math.abs(r), 0.042, 0.006, i % 2 ? l.main : l.glow);
  }
  for (const s of [-1, 1]) {
    const h: V3 = lerpV([0.12 + s * 0.03 * flick(1), s * 0.3, 0.42 + hov], [0.34, s * 0.14, 0.74 + hov], up);
    R.capsule(0.03, s * 0.17, 0.68 + hov, ...h, 0.055, 0.045, l.main, skin);
    R.sphere(...h, rock ? 0.1 : 0.075, rock ? l.dark : l.main, skin);
  }
  // shards circling the waist
  for (let i = 0; i < 4; i++) {
    const a = (i / 4 + p.e / 4) * TAU;
    R.sphere(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.24 + hov + 0.03 * flick(i), rock ? 0.045 : 0.028, rock ? l.main : l.glow);
  }
  if (l.spec.role === 'ranged') orb(R, [0.36 + up * 0.08, 0.16, 0.62 + hov + up * 0.14], 0.045, l.glow);
}

// ---------------------------------------------------------------- floating: spirit, wisp

function spirit(R: Raster, l: Look, p: Pose): void {
  const up = p.hit;
  const hov = 0.05 + 0.025 * Math.sin(p.e * TAU);
  const sway = Math.sin(p.e * TAU) * 0.04 + 0.06 * p.amp;
  // gown with a ragged hem
  R.capsule(0, 0, 0.56 + hov, -sway, 0, 0.12 + hov, 0.1, 0.17, l.main, (s) => {
    if (s.u < 0.06 + hov + 0.05 * Math.abs(Math.sin(Math.atan2(s.r, s.f) * 4))) return null;
    return Math.sin(Math.atan2(s.r, s.f) * 7) > 0.8 ? l.dark : undefined;
  });
  R.capsule(0, 0, 0.54 + hov, 0.02, 0, 0.68 + hov, 0.095, 0.1, l.main, (s) => (Math.abs(s.u - 0.56 - hov) < 0.018 || (s.nf > 0.4 && Math.abs(s.r) < 0.016) ? l.glow : undefined));
  const head: V3 = [0.04 + up * 0.03, 0, 0.88 + hov];
  // dark face in a hood, or a bare shining head with long hair
  if (l.v % 2 || l.spec.role === 'melee') {
    R.sphere(...head, 0.105, INK);
    R.sphere(head[0] - 0.016, 0, head[2] + 0.01, 0.135, l.main, (s) => (s.nf > 0.32 && s.nu < 0.55 ? null : s.nf > 0.2 && s.nu < 0.66 ? l.glow : undefined));
    R.capsule(head[0] - 0.09, 0, head[2] + 0.07, head[0] - 0.2, 0, head[2] + 0.02, 0.05, 0.016, l.main, undefined, true);
  } else {
    R.sphere(...head, 0.108, l.light);
    R.sphere(head[0] - 0.012, 0, head[2] + 0.016, 0.122, l.dark, (s) => (s.nu > 0.36 - (s.nf < 0 ? 1.1 : 0) ? undefined : null));
    for (const s of [-1, 1]) R.capsule(head[0] - 0.04, s * 0.09, head[2], head[0] - 0.14 - sway, s * 0.12, head[2] - 0.32, 0.045, 0.016, l.dark);
  }
  eyes(R, head, 0.108, l.spec.role === 'support' || l.v % 2 || l.spec.role === 'melee' ? l.glow : INK, 0.42, 1, 2);
  R.glowAt(0.04, 0, 0.7 + hov, 5, l.glow);
  const hands: V3[] = [];
  for (const s of [-1, 1]) {
    const h: V3 = lerpV([0.17, s * 0.19, 0.5 + hov], [0.32, s * 0.1, 0.78 + hov], up);
    R.capsule(0.01, s * 0.11, 0.7 + hov, ...h, 0.045, 0.062, l.main, (q) => (q.t > 0.82 ? l.glow : undefined));
    R.sphere(h[0] + 0.05, h[1], h[2], 0.03, l.light);
    hands.push([h[0] + 0.05, h[1], h[2]]);
  }
  if (l.spec.role === 'melee') {
    // scythe over the shoulder, brought down on a hit
    const g = hands[1];
    const d = lerpV([-0.1, 0.12, 1], [1, -0.1, 0.35], up);
    const top = add(g, [d[0] * 0.6, d[1] * 0.6, d[2] * 0.6]);
    R.capsule(g[0] - d[0] * 0.35, g[1] - d[1] * 0.35, g[2] - d[2] * 0.35, ...top, 0.018, 0.018, WOOD);
    const m = add(top, [0.17, 0, 0.05 - up * 0.1]);
    R.capsule(...top, ...m, 0.034, 0.034, STEEL, (s) => (s.nu < -0.2 ? l.glow : undefined));
    R.capsule(...m, m[0] + 0.13, m[1], m[2] - 0.13, 0.034, 0.005, STEEL, (s) => (s.nu < -0.2 ? l.glow : undefined), true);
  } else if (l.spec.role === 'support') halo(R, [head[0], 0, head[2] + 0.2], 0.12, l.glow);
  else orb(R, add(hands[1], [0.06 + up * 0.08, -0.04, 0.08]), 0.042 + up * 0.018, l.glow);
  if (l.big && l.spec.role !== 'melee') {
    R.newPart();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      R.capsule(head[0] + Math.cos(a) * 0.115, Math.sin(a) * 0.115, head[2] + 0.075, head[0] + Math.cos(a) * 0.14, Math.sin(a) * 0.14, head[2] + (i ? 0.2 : 0.26), 0.024, 0.006, l.glow, undefined, true);
    }
  }
}

function wisp(R: Raster, l: Look, p: Pose): void {
  const up = p.hit;
  const c: V3 = [0.03 + up * 0.1, 0, 0.26 + 0.03 * Math.sin(p.e * TAU)];
  if (l.metal) {
    // little machine: shell, lens, two rotors
    R.sphere(...c, 0.12, l.main, (s) => (Math.abs(s.nu) < 0.1 ? l.dark : undefined));
    R.sphere(c[0] + 0.1, 0, c[2], 0.05, l.glow);
    for (const s of [-1, 1]) {
      R.capsule(c[0], s * 0.08, c[2] + 0.06, c[0], s * 0.2, c[2] + 0.13, 0.018, 0.018, l.dark);
      R.disc([c[0], s * 0.2, c[2] + 0.17], [1, 0, 0], [0, 1, 0], 0.13, l.light, (q) => (Math.floor(q.v * 4 + p.e * 2) % 2 ? null : undefined));
    }
    R.capsule(c[0] + 0.02, 0, c[2] - 0.1, c[0] + 0.1, 0, c[2] - 0.2, 0.02, 0.012, STEEL_DARK);
    return;
  }
  const spike = l.spec.art.scale >= 1 ? 2 : l.v % 2;
  if (spike === 2) {
    // large: a floating crystal eye in a turning ring
    R.capsule(...c, c[0], 0, c[2] + 0.2, 0.12, 0.01, l.main, (s) => (s.nr > 0.15 ? l.light : s.nr < -0.5 ? l.dark : undefined));
    R.capsule(...c, c[0], 0, c[2] - 0.18, 0.12, 0.01, l.main, (s) => (s.nr > 0.15 ? l.light : s.nr < -0.5 ? l.dark : undefined), true);
    R.sphere(c[0] + 0.07, 0, c[2], 0.07, l.glow, (s) => (s.nf > 0.7 && Math.abs(s.nr) < 0.25 ? INK : undefined));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5 + p.e / 5) * TAU;
      R.sphere(c[0] + Math.cos(a) * 0.24, Math.sin(a) * 0.24, c[2] + Math.sin(a) * 0.05, 0.03, l.glow);
    }
  } else if (spike) {
    // star
    R.sphere(...c, 0.095, l.glow);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Math.PI / 2;
      const t: V3 = [c[0], Math.cos(a) * 0.23, c[2] + Math.sin(a) * 0.23];
      R.capsule(...lerpV(c, t, 0.3), ...t, 0.06, 0.008, l.main, undefined, i > 0);
    }
  } else {
    // flame ball with a trailing tail
    R.sphere(...c, 0.115, l.main, (s) => (s.nf > 0.3 && Math.hypot(s.nr, s.nu) < 0.62 ? l.glow : undefined));
    for (let i = 0; i < 4; i++) {
      const w = Math.sin(p.e * TAU + i * 1.7);
      R.capsule(c[0] - 0.05, (i - 1.5) * 0.04, c[2] + 0.05, c[0] - 0.2 - 0.05 * p.amp - 0.03 * w, (i - 1.5) * 0.07, c[2] + 0.16 + 0.05 * w, 0.05, 0.006, i % 2 ? l.glow : l.main);
    }
  }
  if (spike !== 2) eyes(R, c, 0.115, INK, 0.4, 1, 2);
  if (l.spec.role === 'support') halo(R, [c[0], 0, c[2] + 0.2], 0.1, l.glow);
  R.glowAt(...c, 7, l.glow);
}

// ---------------------------------------------------------------- plant

function plant(R: Raster, l: Look, p: Pose): void {
  const { role } = l.spec;
  const up = p.hit;
  const sway = 0.03 * Math.sin(p.e * TAU);
  if (role === 'melee') {
    // tentacles out of the ground
    for (const [r0, h, w] of [[0, 0.95, 0.1], [-0.2, 0.55, 0.06], [0.2, 0.62, 0.065]] as V3[]) {
      let a: V3 = [r0 ? -0.06 : 0, r0, 0];
      R.newPart();
      for (let i = 1; i <= 7; i++) {
        const k = i / 7;
        const bend = Math.sin(k * 3.4 + p.e * TAU * 0.5 + r0 * 9) * 0.1;
        const b: V3 = [a[0] * 0 + (r0 ? -0.06 : 0) + k * k * (0.16 + up * 0.38) + bend * 0.5, r0 * (1 + k * 0.4) + bend, h * Math.sin(k * (1.5 + up * 0.7))];
        R.capsule(...a, ...b, w * (1.05 - k * 0.8), w * (1.05 - (k + 0.14) * 0.8), l.main, (s) => (s.nf > 0.45 && Math.sin(s.u * 70) > 0.45 && Math.abs(s.nr) < 0.55 ? l.glow : s.nf < -0.4 ? l.dark : undefined), true);
        a = b;
      }
    }
    for (let i = 0; i < 7; i++) R.sphere(Math.cos(i * 0.9) * 0.26, Math.sin(i * 0.9) * 0.26, 0.02, 0.05, l.dark); // broken ground
    return;
  }
  if (role === 'ranged') {
    // flower on a stalk, spits
    const head: V3 = [0.1 + sway + up * 0.12, 0, 0.62 - up * 0.04];
    R.capsule(0, 0, 0.03, -0.05 + sway, 0, 0.32, 0.05, 0.036, l.main);
    R.capsule(-0.05 + sway, 0, 0.32, ...head, 0.036, 0.04, l.main, undefined, true);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.256 + 0.3;
      R.newPart();
      R.tri(0, 0, 0.08, Math.cos(a - 0.35) * 0.17, Math.sin(a - 0.35) * 0.17, 0.13, Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.05, i % 2 ? l.main : l.light);
      R.tri(0, 0, 0.08, Math.cos(a + 0.35) * 0.17, Math.sin(a + 0.35) * 0.17, 0.13, Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.05, l.dark);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      R.sphere(head[0] - 0.01, Math.cos(a) * 0.13, head[2] + Math.sin(a) * 0.13, 0.058, l.glow, undefined, i > 0);
    }
    R.sphere(...head, 0.105, l.main, (s) => (s.nf > 0.55 && s.nu < 0 ? (up > 0.3 ? l.glow : INK) : undefined));
    eyes(R, [head[0], 0, head[2] + 0.03], 0.1, INK, 0.4, 1, 2);
    return;
  }
  // tree: walking (arms, face) or rooted; the crown carries glowing blossoms
  const walk = l.spec.speed > 0;
  if (walk) for (const s of [-1, 1]) R.capsule(0, s * 0.08, 0.3, -s * p.sw * 0.12 * p.amp, s * 0.12, 0.05 + Math.max(0, -s * p.cw) * 0.04 * p.amp, 0.07, 0.08, BARK);
  else for (let i = 0; i < 6; i++) R.capsule(0, 0, 0.12, Math.cos(i * 1.05) * 0.27, Math.sin(i * 1.05) * 0.27, 0.02, 0.05, 0.022, BARK, undefined, i > 0);
  const top: V3 = [sway, 0, 0.66];
  const wood = walk ? l.main : BARK;
  const bark = (s: Sample) => (Math.sin(Math.atan2(s.r, s.f) * 6 + s.u * 14) > 0.75 ? l.dark : undefined);
  R.capsule(0, 0, 0.14, ...top, 0.12, 0.1, wood, bark);
  if (walk) {
    R.dot(0.14, 0, 0.42, INK, 5, 2, 6, 1, 0, 0);
    eyes(R, [0.02, 0, 0.53], 0.13, l.glow, 0.42, 1, 2);
    for (const s of [-1, 1]) {
      const h: V3 = lerpV([0.16, s * 0.3, 0.3], [0.36, s * 0.14, 0.78], up);
      R.capsule(0, s * 0.11, 0.6, ...h, 0.055, 0.045, wood, bark);
      R.newPart();
      for (const k of [-1, 0, 1]) R.capsule(...h, h[0] + 0.09, h[1] + k * 0.05, h[2] + 0.03, 0.022, 0.008, wood, undefined, true);
    }
  }
  const leaf = walk ? mat('#4f8a3a') : l.main;
  const leafDark = walk ? mat('#35682a') : l.dark;
  for (const [f, r, u, q] of [[-0.02, 0, 0.92, 0.2], [0.08, -0.17, 0.82, 0.14], [0.08, 0.17, 0.82, 0.14], [-0.16, 0, 0.82, 0.15]])
    R.sphere(f + sway, r, u, q, leaf, (s) => {
      const n = Math.sin(s.f * 53 + 1) * Math.sin(s.r * 49 + 2) * Math.sin(s.u * 51);
      return n > 0.45 ? l.glow : n < -0.3 || s.nu < -0.4 ? leafDark : undefined;
    });
  R.glowAt(sway, 0, 0.9, 4, l.glow);
  if (role === 'support') halo(R, [sway, 0, 0.62], 0.3, l.glow);
}

// ---------------------------------------------------------------- build

const DRAW: Record<MinionSpec['art']['shape'], (R: Raster, l: Look, p: Pose) => void> = {
  wisp, wolf: quadruped, bear: quadruped, boar: quadruped, bird, dragon, skeleton, golem, demon, elemental, spirit, plant,
};

export function buildMinion(kind: MinionKind, dir: number, anim: MinionAnim, frame: number): PixelSprite {
  const l = lookOf(kind);
  const k = minionScale(kind);
  const e = frame / MINION_FRAMES[anim];
  const cyc = e * TAU;
  const move = anim === 'move';
  const p: Pose = {
    e, sw: move ? Math.sin(cyc) : 0, cw: move ? Math.cos(cyc) : 0, amp: move ? 1 : 0, breath: anim === 'idle' ? 0.012 * Math.sin(cyc) : 0,
    hit: anim === 'attack' ? [0.35, 1, 0.8, 0.3][frame] : 0,
  };
  const R = RASTER;
  const W = Math.ceil(124 * k) + 8;
  const up = Math.ceil((l.spec.flying ? 80 : 66) * k) + 6;
  R.begin(W, up + Math.ceil(34 * k) + 4, W >> 1, up, (dir * Math.PI) / 4, k);
  R.offU = flyU(l.spec);
  DRAW[l.spec.art.shape](R, l, p);
  return R.finish();
}
