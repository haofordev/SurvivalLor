/**
 * Pixel-art monsters (RPG overhaul 2026-12-18): one builder per kind, same Raster pipeline as people. Animations:
 * idle (4), move (8), wind (attack wind-up, 3), hurt (1), death (6). Bosses take a phase (1..3): phase 2 adds glowing
 * cracks, phase 3 brighter cracks (the renderer adds the aura).
 */
import type { MonsterKind } from '../../../../shared/index';
import { add, ik, lerpV, mul, norm, cross, smooth, type V3 } from './human';
import { RASTER, mat, type Mat, type PixelSprite, type Raster, type Sample } from './raster';

export type MonsterAnim = 'idle' | 'move' | 'wind' | 'hurt' | 'death';
export const MONSTER_ANIMS: MonsterAnim[] = ['idle', 'move', 'wind', 'hurt', 'death'];
export const MONSTER_FRAMES: Record<MonsterAnim, number> = { idle: 4, move: 8, wind: 3, hurt: 1, death: 6 };

export interface MPose {
  /** 0..1 cycle (idle / move), wind-up 0..1, death 0..1. */
  e: number;
  anim: MonsterAnim;
  /** Walk swing −1..1 and its cosine. */
  sw: number;
  cw: number;
  amp: number;
  breath: number;
  wind: number;
  hurt: number;
  phase: number;
}

/** Buffer sizes / anchors / model scale per kind. */
interface Frame {
  W: number;
  H: number;
  ax: number;
  ay: number;
  k: number;
}
/** Hand-made sprites (the phase 6 kinds are drawn by art/beasts.ts from MonsterDef.art). */
const FRAMES: Partial<Record<MonsterKind, Frame>> = {
  zombie: { W: 100, H: 92, ax: 50, ay: 78, k: 1 },
  wolf: { W: 110, H: 80, ax: 55, ay: 66, k: 1 },
  brute: { W: 140, H: 124, ax: 70, ay: 108, k: 1.45 },
  guardian: { W: 230, H: 210, ax: 115, ay: 188, k: 2.1 },
  nest_lord: { W: 170, H: 150, ax: 85, ay: 132, k: 1.7 },
  skeleton: { W: 104, H: 92, ax: 52, ay: 78, k: 1 },
  bat: { W: 100, H: 110, ax: 50, ay: 98, k: 1 },
  dungeon_lord: { W: 180, H: 160, ax: 90, ay: 140, k: 1.75 },
  corrupted_wolf: { W: 120, H: 90, ax: 60, ay: 74, k: 1.12 },
  shadow_stalker: { W: 110, H: 100, ax: 55, ay: 86, k: 1.05 },
  poison_crawler: { W: 120, H: 80, ax: 60, ay: 64, k: 1 },
  necromancer: { W: 110, H: 104, ax: 55, ay: 90, k: 1.05 },
  rock_golem: { W: 150, H: 130, ax: 75, ay: 112, k: 1.3 },
  deer: { W: 120, H: 120, ax: 60, ay: 100, k: 1 },
  // lair targets are drawn by the renderer (drawLairTarget), these frames are only for scale / boxes
  lair_core: { W: 140, H: 130, ax: 70, ay: 112, k: 1.4 },
  lair_egg: { W: 110, H: 120, ax: 55, ay: 104, k: 1.1 },
  lair_totem: { W: 90, H: 150, ax: 45, ay: 134, k: 1.2 },
};

/** Model scale per kind (the renderer uses it for name plates, boxes). */
export function monsterScale(kind: MonsterKind): number {
  return FRAMES[kind]?.k ?? 1;
}

/** Has its own hand-made sprite here (else art/beasts.ts draws it). */
export function hasLegacyArt(kind: MonsterKind): boolean {
  return !!FRAMES[kind];
}

// ---------------------------------------------------------------- materials

export const M = {
  zSkin: mat('#86a874'),
  zSkinDark: mat('#5f7d55'),
  zShirt: mat('#5b4a3a'),
  zPants: mat('#3d3a4a'),
  zHair: mat('#2a2a22'),
  rot: mat('#3c2c26'),
  blood: mat('#7a1e1e'),
  eyeRed: mat('#ff3a2a', { emissive: true }),
  eyeYellow: mat('#ffd24a', { emissive: true }),
  eyeBlue: mat('#8fe0ff', { emissive: true }),
  eyePurple: mat('#d68aff', { emissive: true }),
  eyeMagenta: mat('#ff4af0', { emissive: true }),
  eyeGreen: mat('#8aff6a', { emissive: true }),
  bone: mat('#e6e0cc'),
  boneDark: mat('#b8ae94'),
  dark: mat('#1a1420', { flat: true }),
  wolf: mat('#7d7d86'),
  wolfDark: mat('#55555f'),
  wolfLight: mat('#a8a8b2'),
  nose: mat('#151515', { flat: true }),
  cwolf: mat('#5a2d4a'),
  cwolfDark: mat('#3a1a32'),
  cwolfSpike: mat('#c9b6d6', { shiny: true }),
  bat: mat('#4a3d5c'),
  batWing: mat('#2b2138'),
  wood: mat('#8a5a32'),
  string: mat('#e8e2d0', { flat: true }),
  leather: mat('#4a2e1a'),
  shadow: mat('#2b2540'),
  shadowDeep: mat('#17121f'),
  shadowWisp: mat('#4c3f72'),
  crawler: mat('#6a9a2a'),
  crawlerDark: mat('#41661a'),
  crawlerShell: mat('#8ab83a', { shiny: true }),
  venom: mat('#b8ff4a', { emissive: true }),
  robe: mat('#3d2a5c'),
  robeDark: mat('#271a3c'),
  robeTrim: mat('#7ad04a'),
  skull: mat('#ddd6bf'),
  necroOrb: mat('#9a5aff', { emissive: true }),
  necroGlow: mat('#6aff9a', { emissive: true }),
  rock: mat('#7d7468'),
  rockLight: mat('#9a9184'),
  rockDark: mat('#5a534a'),
  moss: mat('#5d8a3a'),
  mossLight: mat('#7fae4a'),
  lava: mat('#ff7a2a', { emissive: true }),
  rune: mat('#78ebff', { emissive: true }),
  gold: mat('#e0b040', { shiny: true }),
  guardStone: mat('#8d8b84'),
  guardStoneDark: mat('#6c6a64'),
  lordSkin: mat('#7a2f2f'),
  lordShirt: mat('#5a1c1c'),
  lordPants: mat('#3a1212'),
  horn: mat('#d9ccb0'),
  dlArmor: mat('#2d2139', { shiny: true }),
  dlArmorLight: mat('#4a3a5e', { shiny: true }),
  dlCape: mat('#1b0e28'),
  dlBlade: mat('#2a2338', { shiny: true }),
  dlRune: mat('#c882ff', { emissive: true }),
  crackRed: mat('#ff5030', { emissive: true }),
  crackPurple: mat('#d070ff', { emissive: true }),
  crackCyan: mat('#80f0ff', { emissive: true }),
  deer: mat('#a8703e'),
  deerDark: mat('#7a4e2a'),
  deerLight: mat('#ecd8b4'),
  antler: mat('#e0d2b0'),
  hoof: mat('#2e241c'),
  eyeDeer: mat('#1a1410', { flat: true }),
};

/** Stable hash noise 0..1 of a model point (patterns: cracks, moss, fur spots). */
export function noise(f: number, r: number, u: number, sc: number): number {
  const x = Math.floor(f * sc);
  const y = Math.floor(r * sc);
  const z = Math.floor(u * sc);
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Glowing crack pattern for boss phases: thin bands of a sine field. */
export function cracks(s: Sample, phase: number, m: Mat): Mat | undefined {
  if (phase < 2) return undefined;
  const v = Math.sin(s.f * 41 + s.u * 23) + Math.sin(s.r * 37 - s.u * 29) + Math.sin(s.f * 17 - s.r * 19);
  const w = phase >= 3 ? 0.42 : 0.26;
  return Math.abs(v) < w ? m : undefined;
}

// ---------------------------------------------------------------- biped (zombies, lords, skeleton, robed)

export interface BipedOpts {
  skin: Mat;
  torso: Mat;
  torsoFx?: (s: Sample) => Mat | null | undefined;
  pants: Mat;
  legFx?: (s: Sample) => Mat | null | undefined;
  arm: Mat;
  armFx?: (s: Sample) => Mat | null | undefined;
  hand: Mat;
  headFx?: (s: Sample) => Mat | null | undefined;
  headR: number;
  bodyW: number;
  limb: number;
  hunch: number;
  eyes: Mat | null;
  /** Hands: 'hang', 'reach' (zombie), or explicit targets. */
  hands: 'hang' | 'reach' | [V3, V3];
  legs?: boolean;
  shoulderU?: number;
}

interface BipedOut {
  head: V3;
  hl: V3;
  hr: V3;
  chest: V3;
  shL: V3;
  shR: V3;
  pelvis: V3;
}

export function biped(R: Raster, o: BipedOpts, p: MPose): BipedOut {
  const sw = p.sw * p.amp;
  const bob = -Math.abs(p.cw) * 0.015 * p.amp + p.breath;
  const hipU = 0.42 + bob;
  const chestU = (o.shoulderU ?? 0.68) + bob;
  const lean = o.hunch + (p.anim === 'wind' ? -0.1 * p.wind : 0) - 0.08 * p.hurt;
  const pelvis: V3 = [lean * 0.2, 0, hipU + 0.04];
  const chest: V3 = [lean, 0, chestU];
  const hipW = 0.075 * o.bodyW;
  if (o.legs !== false) {
    for (const s of [-1, 1]) {
      const fs = s < 0 ? sw : -sw;
      const lift = Math.max(0, s < 0 ? p.cw : -p.cw) * 0.05 * p.amp;
      const hip: V3 = [pelvis[0] * 0.5, s * hipW, hipU];
      const foot: V3 = [fs * 0.15, s * 0.08 * o.bodyW, 0.05 + lift];
      const [knee, ank] = ik(hip, foot, 0.21, 0.21, [1, 0, 0]);
      R.capsule(...hip, ...knee, 0.055 * o.limb, 0.045 * o.limb, o.pants, o.legFx);
      R.capsule(...knee, ...ank, 0.045 * o.limb, 0.038 * o.limb, o.pants, o.legFx);
      R.capsule(...ank, ank[0] + 0.07, ank[1], ank[2] - 0.025, 0.04 * o.limb, 0.034 * o.limb, M.leather);
    }
    R.capsule(pelvis[0], -hipW, hipU, pelvis[0], hipW, hipU, 0.068 * o.limb, 0.068 * o.limb, o.pants, o.legFx);
  }
  const tr = 0.09 * o.bodyW;
  R.capsule(...pelvis, ...chest, tr * 0.95, tr, o.torso, o.torsoFx);
  for (const s of [-1, 1]) R.capsule(pelvis[0], s * 0.045 * o.bodyW, pelvis[2], chest[0], s * 0.068 * o.bodyW, chest[2] + 0.01, 0.07 * o.bodyW, 0.08 * o.bodyW, o.torso, o.torsoFx, true);
  const shW = 0.145 * o.bodyW;
  const shL: V3 = [chest[0] - 0.01, -shW, chest[2] + 0.045];
  const shR: V3 = [chest[0] - 0.01, shW, chest[2] + 0.045];
  const headR = o.headR;
  const head: V3 = [lean * 1.25 + (p.anim === 'wind' ? -0.03 * p.wind : 0), 0, chestU + 0.09 + headR * 0.95];
  R.capsule(lean * 1.1, 0, chestU + 0.06, ...head, 0.045 * o.limb, 0.045 * o.limb, o.skin);
  R.sphere(...head, headR, o.skin, o.headFx);
  let hl: V3;
  let hr: V3;
  const armLen = 0.165 * Math.max(1, o.bodyW * 0.9);
  if (o.hands === 'reach') {
    const up = p.anim === 'wind' ? 0.25 * p.wind : 0;
    hl = [chest[0] + 0.3 + sw * 0.04, -0.13 * o.bodyW, chestU - 0.04 + sw * 0.03 + up];
    hr = [chest[0] + 0.3 - sw * 0.04, 0.13 * o.bodyW, chestU - 0.04 - sw * 0.03 + up];
  } else if (o.hands === 'hang') {
    const up = p.anim === 'wind' ? p.wind : 0;
    hl = lerpV([chest[0] - sw * 0.12, -shW - 0.04, chestU - 0.3], [chest[0] + 0.05, -shW, chestU + 0.28], up);
    hr = lerpV([chest[0] + sw * 0.12, shW + 0.04, chestU - 0.3], [chest[0] + 0.05, shW, chestU + 0.28], up);
  } else [hl, hr] = o.hands;
  const arm = (sh: V3, h: V3, s: number): V3 => {
    const [el, hd] = ik(sh, h, armLen, armLen, [-0.6, s * 0.5, -0.3]);
    R.capsule(...sh, ...el, 0.045 * o.limb, 0.04 * o.limb, o.arm, o.armFx);
    R.capsule(...el, ...hd, 0.04 * o.limb, 0.034 * o.limb, o.arm, o.armFx);
    R.sphere(...hd, 0.038 * o.limb, o.hand);
    return hd;
  };
  hl = arm(shL, hl, -1);
  hr = arm(shR, hr, 1);
  if (o.eyes) eyes(R, head, headR, o.eyes, 0.42, 0);
  return { head, hl, hr, chest, shL, shR, pelvis };
}

/** Two glowing eyes on a head sphere (registered for the night eye glow). */
export function eyes(R: Raster, head: V3, hr: number, m: Mat, spread: number, du: number, w = 1, h = 1): void {
  for (const s of [-1, 1]) {
    const a = s * spread;
    const nf = Math.cos(a);
    const nr = Math.sin(a);
    R.dot(head[0] + hr * 0.92 * nf, head[1] + hr * 0.92 * nr, head[2] + du, m, w, h, 3, nf, nr, 0, 1.6);
  }
}

// ---------------------------------------------------------------- quadruped (wolves)

function wolf(R: Raster, p: MPose, corrupted: boolean): void {
  const body = corrupted ? M.cwolf : M.wolf;
  const dark = corrupted ? M.cwolfDark : M.wolfDark;
  const light = corrupted ? mat('#7a4a6a') : M.wolfLight;
  const sw = p.sw * Math.max(0.12, p.amp);
  const crouch = p.anim === 'wind' ? p.wind : 0;
  const low = crouch * 0.07 + p.hurt * 0.03;
  const bob = Math.abs(p.cw) * 0.02 * p.amp + p.breath;
  const rear: V3 = [-0.22, 0, 0.36 - low + bob];
  const front: V3 = [0.16, 0, 0.4 - low * 1.4 + bob];
  const furFx = (s: Sample): Mat | undefined => (s.nu > 0.55 ? dark : s.nu < -0.45 ? light : undefined);
  // legs: diagonal pairs
  const legs: [number, number, number][] = [
    [0.16, -0.085, sw],
    [0.16, 0.085, -sw],
    [-0.21, -0.085, -sw],
    [-0.21, 0.085, sw],
  ];
  for (const [f, r, s] of legs) {
    const top: V3 = [f, r, 0.33 - low + bob];
    const paw: V3 = [f + s * 0.13 + crouch * (f > 0 ? 0.04 : -0.03), r, 0.03 + Math.max(0, s) * 0.05 * p.amp];
    const [kn, pw] = ik(top, paw, 0.17, 0.17, f > 0 ? [-1, 0, 0] : [1, 0, 0]);
    R.capsule(...top, ...kn, 0.05, 0.035, body, furFx);
    R.capsule(...kn, ...pw, 0.035, 0.03, dark);
    R.sphere(pw[0] + 0.02, pw[1], pw[2] - 0.005, 0.03, dark);
  }
  R.capsule(...rear, ...front, 0.13, 0.145, body, furFx);
  // tail
  const wag = Math.sin(p.e * Math.PI * 2) * 0.08;
  R.capsule(-0.32, 0, 0.42 - low + bob, -0.5, wag, 0.5 - low + bob - crouch * 0.1, 0.055, 0.03, body, furFx);
  // neck + head
  const head: V3 = [0.34 + crouch * 0.04, 0, 0.52 - low * 1.8 + bob];
  R.capsule(...front, ...head, 0.09, 0.08, body, furFx);
  R.sphere(...head, 0.105, body, furFx);
  const jawOpen = crouch * 0.05;
  const snoutEnd: V3 = [head[0] + 0.17, 0, head[2] - 0.04 + jawOpen * 0.3];
  R.capsule(...head, ...snoutEnd, 0.06, 0.042, light);
  R.sphere(snoutEnd[0] + 0.015, 0, snoutEnd[2] + 0.01, 0.022, M.nose);
  if (jawOpen > 0.01) {
    R.capsule(head[0] + 0.03, 0, head[2] - 0.06, snoutEnd[0] - 0.02, 0, snoutEnd[2] - 0.05 - jawOpen, 0.035, 0.025, dark);
    R.dot(snoutEnd[0] - 0.04, 0.02, snoutEnd[2] - 0.035, M.bone, 1, 1, 3);
  }
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(head[0] - 0.02, s * 0.035, head[2] + 0.07, head[0] - 0.05, s * 0.095, head[2] + 0.2, head[0] + 0.03, s * 0.085, head[2] + 0.07, dark);
  }
  eyes(R, [head[0] + 0.03, 0, head[2] + 0.025], 0.085, corrupted ? M.eyeMagenta : M.eyeYellow, 0.55, 0);
  if (corrupted) {
    // bone spikes along the spine
    for (let i = 0; i < 5; i++) {
      const f = -0.2 + i * 0.09;
      const u = 0.36 + (f + 0.22) * 0.1 - low + bob + 0.12;
      R.newPart();
      R.tri(f - 0.035, -0.02, u - 0.02, f + 0.035, 0.02, u - 0.02, f - 0.04, 0, u + 0.09 + (i % 2) * 0.03, M.cwolfSpike);
    }
    R.sphere(0.12, 0, 0.47 - low + bob, 0.06, M.cwolfDark, undefined);
  }
  R.mark('head', head[0], head[1], head[2] + 0.12);
  R.mark('hit', ...snoutEnd);
}


// ---------------------------------------------------------------- deer (passive animal, survival 2026-12-18)

/** Slender quadruped with antlers and a white tail. move = trot (the renderer speeds the cycle up when it flees). */
function deer(R: Raster, p: MPose): void {
  const sw = p.sw * Math.max(0.12, p.amp);
  const startle = p.anim === 'wind' ? p.wind : 0;
  const bob = Math.abs(p.cw) * 0.035 * p.amp + p.breath;
  const graze = p.anim === 'idle' ? Math.max(0, Math.sin(p.e * Math.PI * 2 - 1)) * 0.6 : 0;
  const rear: V3 = [-0.2, 0, 0.5 + bob];
  const front: V3 = [0.16, 0, 0.53 + bob];
  const furFx = (s: Sample): Mat | undefined => (s.nu < -0.4 ? M.deerLight : s.nu > 0.7 ? M.deerDark : undefined);
  const legs: [number, number, number][] = [
    [0.15, -0.07, sw],
    [0.15, 0.07, -sw],
    [-0.19, -0.07, -sw],
    [-0.19, 0.07, sw],
  ];
  for (const [f, r, s] of legs) {
    const top: V3 = [f, r, 0.47 + bob];
    const hoof: V3 = [f + s * 0.16, r, 0.03 + Math.max(0, s) * 0.08 * p.amp];
    const [kn, hf] = ik(top, hoof, 0.24, 0.24, f > 0 ? [1, 0, 0] : [-1, 0, 0]);
    R.capsule(...top, ...kn, 0.045, 0.026, M.deer, furFx);
    R.capsule(...kn, ...hf, 0.024, 0.02, M.deerDark);
    R.sphere(hf[0] + 0.01, hf[1], hf[2] - 0.005, 0.022, M.hoof);
  }
  R.capsule(...rear, ...front, 0.12, 0.125, M.deer, furFx);
  // white tail, up when startled
  R.capsule(-0.32, 0, 0.56 + bob, -0.38, 0, 0.62 + bob + startle * 0.06, 0.04, 0.03, M.deerLight);
  // neck and head (lowered while grazing)
  const head: V3 = [0.36 + graze * 0.08, 0, 0.88 + bob - graze * 0.62 + startle * 0.05];
  const neckTop: V3 = lerpV(front, head, 0.75);
  R.capsule(front[0] + 0.03, 0, front[2] + 0.06, ...neckTop, 0.07, 0.055, M.deer, furFx);
  R.sphere(...head, 0.075, M.deer, furFx);
  const snout: V3 = [head[0] + 0.12, 0, head[2] - 0.05];
  R.capsule(...head, ...snout, 0.05, 0.03, M.deer, (s) => (s.t > 0.8 ? M.hoof : undefined));
  // ears
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(head[0] - 0.02, s * 0.03, head[2] + 0.04, head[0] - 0.05, s * 0.13, head[2] + 0.1, head[0] + 0.01, s * 0.1, head[2] + 0.03, M.deerDark);
  }
  // antlers
  for (const s of [-1, 1]) {
    const b: V3 = [head[0] - 0.02, s * 0.035, head[2] + 0.06];
    const t1: V3 = [b[0] - 0.04, s * 0.1, b[2] + 0.15];
    const t2: V3 = [t1[0] - 0.05, s * 0.14, t1[2] + 0.09];
    R.capsule(...b, ...t1, 0.012, 0.01, M.antler);
    R.capsule(...t1, ...t2, 0.01, 0.007, M.antler, undefined, true);
    R.capsule(...lerpV(b, t1, 0.55), t1[0] + 0.06, s * 0.08, t1[2] + 0.03, 0.009, 0.006, M.antler, undefined, true);
    R.capsule(...t1, t1[0] + 0.03, s * 0.18, t1[2] + 0.04, 0.008, 0.006, M.antler, undefined, true);
  }
  for (const s of [-1, 1]) {
    const nf = Math.cos(s * 0.75);
    const nr = Math.sin(s * 0.75);
    R.dot(head[0] + 0.02 + 0.064 * nf, 0.064 * nr, head[2] + 0.015, M.eyeDeer, 1, 1, 3, nf, nr, 0);
  }
  R.mark('head', head[0], head[1], head[2] + 0.2);
  R.mark('hit', ...snout);
}

// ---------------------------------------------------------------- kinds

function zombie(R: Raster, p: MPose): void {
  const o = biped(R, {
    skin: M.zSkin, arm: M.zSkin, hand: M.zSkinDark, pants: M.zPants,
    torso: M.zShirt,
    torsoFx: (s) => (noise(s.f, s.r, s.u, 22) < 0.16 ? M.zSkin : noise(s.f, s.r, s.u, 30) < 0.06 ? M.blood : undefined),
    armFx: (s) => (s.t < 0.35 ? M.zShirt : undefined),
    legFx: (s) => (s.u < 0.12 && noise(s.f, s.r, s.u, 25) < 0.3 ? M.zSkin : undefined),
    headR: 0.125, bodyW: 1, limb: 0.95, hunch: 0.1, eyes: M.eyeRed, hands: 'reach',
  }, p);
  R.sphere(o.head[0] - 0.015, 0, o.head[2] + 0.02, 0.137, M.zHair, (s) => (s.nu > 0.25 - s.nf * 0.1 && noise(s.f, s.r, s.u, 18) > 0.25 ? undefined : null));
  R.dot(o.head[0] + 0.12, 0, o.head[2] - 0.06, M.dark, 2, 1, 2.5, 1, 0, -0.4);
  R.mark('head', o.head[0], 0, o.head[2] + 0.16);
  R.mark('hit', ...o.hr);
}

function brute(R: Raster, p: MPose): void {
  const o = biped(R, {
    skin: mat('#5a7a50'), arm: mat('#5a7a50'), hand: mat('#43603c'), pants: mat('#2e3a2a'),
    torso: mat('#4d6b45'),
    torsoFx: (s) => (noise(s.f, s.r, s.u, 26) < 0.05 ? M.blood : s.nu < -0.3 && s.u < 0.55 ? mat('#3e5a38') : undefined),
    headR: 0.11, bodyW: 1.45, limb: 1.45, hunch: 0.16, eyes: M.eyeRed, hands: 'reach',
  }, p);
  // stitched shoulder lump, bone sticking out
  R.sphere(o.shL[0], o.shL[1] - 0.02, o.shL[2] + 0.03, 0.08, mat('#4a6a42'));
  R.capsule(o.shR[0], o.shR[1], o.shR[2] + 0.04, o.shR[0] - 0.02, o.shR[1] + 0.06, o.shR[2] + 0.14, 0.022, 0.012, M.bone);
  R.dot(o.head[0] + 0.1, 0, o.head[2] - 0.05, M.dark, 2, 1, 2.5, 1, 0, -0.4);
  R.mark('head', o.head[0], 0, o.head[2] + 0.14);
  R.mark('hit', ...o.hr);
}

export function skeleton(R: Raster, p: MPose): void {
  const draw = p.anim === 'wind' ? p.wind : 0;
  const hl: V3 = [0.3, -0.06, 0.72];
  const hr: V3 = lerpV([0.22, 0.02, 0.72], [-0.02, 0.1, 0.76], draw);
  const o = biped(R, {
    skin: M.bone, arm: M.bone, hand: M.bone, pants: M.bone, torso: M.bone,
    torsoFx: (s) => (Math.abs(Math.sin(s.u * 70)) > 0.55 && s.u > 0.5 ? null : s.u <= 0.5 && Math.abs(s.r) < 0.02 ? M.boneDark : s.u <= 0.5 ? null : undefined),
    headR: 0.12, bodyW: 0.75, limb: 0.45, hunch: 0.04, eyes: M.eyeBlue,
    headFx: (s) => (s.nf > 0.55 && Math.abs(s.nu + 0.05) < 0.18 && Math.abs(Math.abs(s.nr) - 0.38) < 0.2 ? M.dark : s.nf > 0.6 && s.nu < -0.45 ? M.boneDark : undefined),
    hands: p.anim === 'death' ? 'hang' : [hl, hr],
  }, p);
  // ribcage
  for (let i = 0; i < 3; i++) R.capsule(o.chest[0] + 0.02, -0.075, 0.55 + i * 0.055, o.chest[0] + 0.02, 0.075, 0.55 + i * 0.055, 0.02, 0.02, M.bone, undefined, i > 0);
  R.capsule(o.pelvis[0], 0, o.pelvis[2] - 0.02, o.chest[0], 0, o.chest[2], 0.022, 0.022, M.boneDark);
  // jaw
  R.sphere(o.head[0] + 0.07, 0, o.head[2] - 0.08, 0.06, M.boneDark);
  if (p.anim !== 'death') {
    // bow in the left hand
    const aim: V3 = [1, 0, 0];
    const up: V3 = [0.1, 0, 1];
    const pts: V3[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = -1 + i / 3;
      pts.push(add(add(o.hl, mul(up, a * 0.28)), mul(aim, 0.07 * (1 - a * a) - 0.02)));
    }
    R.newPart();
    for (let i = 0; i < 6; i++) R.capsule(...pts[i], ...pts[i + 1], 0.014, 0.014, mat('#5a4636'), undefined, true);
    const mid = draw > 0 ? o.hr : add(lerpV(pts[0], pts[6], 0.5), [-0.03, 0, 0]);
    R.capsule(...pts[0], ...mid, 0.004, 0.004, M.string);
    R.capsule(...mid, ...pts[6], 0.004, 0.004, M.string, undefined, true);
    if (draw > 0.2) {
      const tip = add(mid, [0.4, 0, 0]);
      R.capsule(...mid, ...tip, 0.007, 0.007, M.boneDark);
      R.dot(...tip, M.eyeBlue, 2, 1, 3);
    }
  }
  R.mark('head', o.head[0], 0, o.head[2] + 0.15);
  R.mark('hit', ...o.hl);
}

function bat(R: Raster, p: MPose): void {
  const flap = Math.sin(p.e * Math.PI * 2);
  const dead = p.anim === 'death';
  R.offU = dead ? 0.72 * (1 - smooth(p.e)) + 0.08 : 0.72 + flap * 0.04;
  const body: V3 = [0, 0, 0];
  R.sphere(...body, 0.1, M.bat, (s) => (s.nu < -0.3 ? mat('#5e4f72') : undefined));
  const head: V3 = [0.09, 0, 0.07];
  R.sphere(...head, 0.075, M.bat);
  for (const s of [-1, 1]) {
    const ft = dead ? 0 : flap;
    const root: V3 = [0, s * 0.05, 0.03];
    const tip: V3 = [-0.03, s * 0.44, 0.07 + ft * 0.28];
    const mid: V3 = [-0.16, s * 0.27, -0.04 + ft * 0.13];
    const back: V3 = [-0.1, s * 0.08, -0.02];
    R.newPart();
    R.tri(...root, ...tip, ...mid, M.batWing, undefined, (smp) => (Math.abs(smp.r) > 0.2 && noise(smp.f, smp.r, 0, 30) < 0.08 ? mat('#3c2f4e') : undefined));
    R.tri(...root, ...mid, ...back, M.batWing);
    R.capsule(...root, ...tip, 0.012, 0.008, M.bat);
    R.newPart();
    R.tri(head[0] - 0.01, s * 0.03, head[2] + 0.04, head[0] - 0.02, s * 0.075, head[2] + 0.14, head[0] + 0.03, s * 0.06, head[2] + 0.04, M.bat);
  }
  eyes(R, head, 0.07, mat('#ff4a5a', { emissive: true }), 0.45, 0.01);
  R.dot(head[0] + 0.07, 0.015, head[2] - 0.03, M.bone, 1, 1, 3);
  R.mark('head', 0, 0, 0.2);
  R.mark('hit', ...head);
}

function shadowStalker(R: Raster, p: MPose): void {
  const crouch = p.anim === 'wind' ? p.wind : 0;
  const lean = 0.12 + crouch * 0.1;
  const sw = p.sw * p.amp;
  const bob = p.breath + Math.abs(p.cw) * 0.012 * p.amp;
  // cloak body: a tapered capsule, tattered hem
  const top: V3 = [lean, 0, 0.72 - crouch * 0.1 + bob];
  const bot: V3 = [-0.04 - sw * 0.05, 0, 0.08];
  R.capsule(...top, ...bot, 0.1, 0.19, M.shadow, (s) => {
    if (s.u < 0.04 + noise(s.f, s.r, 0, 26) * 0.16) return null;
    if (s.u < 0.2) return noise(s.f, s.r, s.u, 20) < 0.5 ? M.shadowDeep : M.shadowWisp;
    return s.nf > 0.6 && Math.abs(s.r) < 0.015 ? M.shadowDeep : undefined;
  });
  // shoulders / mantle
  R.capsule(lean - 0.02, -0.15, 0.68 + bob, lean - 0.02, 0.15, 0.68 + bob, 0.07, 0.07, M.shadowDeep);
  // hood
  const head: V3 = [lean + 0.06 + crouch * 0.05, 0, 0.84 - crouch * 0.12 + bob];
  R.sphere(...head, 0.135, M.shadow, (s) => (s.nf > 0.45 && s.nu < 0.45 && s.nu > -0.7 ? M.shadowDeep : undefined));
  R.capsule(head[0] - 0.08, 0, head[2] + 0.08, head[0] - 0.2, 0, head[2] + 0.02, 0.06, 0.02, M.shadow, undefined, true);
  eyes(R, [head[0] + 0.02, 0, head[2] - 0.01], 0.12, M.eyePurple, 0.32, 0, 2, 1);
  // clawed arms
  const reach = crouch;
  for (const s of [-1, 1]) {
    const sh: V3 = [lean - 0.02, s * 0.15, 0.66 + bob];
    const hand: V3 = [lean + 0.22 + reach * 0.15 + (s > 0 ? sw : -sw) * 0.05, s * 0.18, 0.42 + reach * 0.35];
    const [el, hd] = ik(sh, hand, 0.18, 0.18, [-0.5, s * 0.6, -0.3]);
    R.capsule(...sh, ...el, 0.04, 0.032, M.shadowDeep);
    R.capsule(...el, ...hd, 0.032, 0.025, M.shadowDeep);
    for (let c = -1; c <= 1; c++) R.capsule(...hd, hd[0] + 0.08, hd[1] + c * 0.025, hd[2] - 0.05, 0.01, 0.004, M.cwolfSpike, undefined, c > -1);
  }
  R.mark('head', head[0], 0, head[2] + 0.17);
  R.mark('hit', lean + 0.3, 0.18, 0.5);
}

function crawler(R: Raster, p: MPose): void {
  const sw = p.sw * Math.max(0.2, p.amp);
  const rear = p.anim === 'wind' ? p.wind : 0;
  const bob = p.breath * 0.5;
  const thorax: V3 = [0.12, 0, 0.2 + rear * 0.08 + bob];
  const abdomen: V3 = [-0.2, 0, 0.24 + bob];
  const head: V3 = [0.3, 0, 0.2 + rear * 0.18 + bob];
  // legs (6), alternating tripod
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) {
      const ph = (i % 2 === 0 ? 1 : -1) * (s > 0 ? 1 : -1) * sw;
      const root: V3 = [0.2 - i * 0.1, s * 0.07, 0.2 + bob];
      const knee: V3 = [0.24 - i * 0.12 + ph * 0.06, s * 0.24, 0.32 + Math.max(0, ph) * 0.05];
      const foot: V3 = [0.28 - i * 0.16 + ph * 0.1, s * 0.34, 0.0];
      R.capsule(...root, ...knee, 0.024, 0.02, M.crawlerDark);
      R.capsule(...knee, ...foot, 0.02, 0.01, M.crawlerDark, undefined, true);
    }
  }
  R.capsule(...thorax, ...abdomen, 0.11, 0.16, M.crawlerShell, (s) => (Math.abs(Math.sin(s.f * 40)) < 0.25 && s.nu > 0 ? M.crawlerDark : undefined));
  // venom sacs on the abdomen
  for (const s of [-1, 1]) {
    R.sphere(abdomen[0] - 0.04, s * 0.11, abdomen[2] + 0.09, 0.055 + p.breath * 0.4, M.venom);
    R.glowAt(abdomen[0] - 0.04, s * 0.11, abdomen[2] + 0.09, 3, M.venom);
  }
  R.sphere(abdomen[0] - 0.13, 0, abdomen[2] + 0.04, 0.05, M.venom);
  R.sphere(...head, 0.085, M.crawler);
  for (const s of [-1, 1]) {
    // mandibles
    const open = rear * 0.05;
    R.capsule(head[0] + 0.05, s * 0.03, head[2] - 0.02, head[0] + 0.13, s * (0.01 + open), head[2] - 0.05, 0.016, 0.006, M.crawlerDark);
    // antennae
    R.capsule(head[0] + 0.03, s * 0.03, head[2] + 0.06, head[0] + 0.15, s * 0.1, head[2] + 0.16 + rear * 0.05, 0.006, 0.004, M.crawlerDark);
  }
  eyes(R, head, 0.08, M.eyeGreen, 0.55, 0.02);
  R.mark('head', 0, 0, 0.5);
  R.mark('hit', head[0] + 0.12, 0, head[2]);
}

function necromancer(R: Raster, p: MPose): void {
  const cast = p.anim === 'wind' ? p.wind : 0;
  const sw = p.sw * p.amp;
  const bob = p.breath + Math.abs(p.cw) * 0.01 * p.amp;
  const top: V3 = [0.03, 0, 0.7 + bob];
  R.capsule(...top, -0.03 - sw * 0.04, 0, 0.08, 0.1, 0.18, M.robe, (s) => {
    if (s.u < 0.035) return null;
    if (s.u < 0.09) return M.robeTrim;
    if (s.nf > 0.5 && Math.abs(s.r) < 0.03) return Math.abs(s.r) < 0.012 ? M.robeTrim : M.robeDark;
    return undefined;
  });
  R.capsule(0, -0.15, 0.67 + bob, 0, 0.15, 0.67 + bob, 0.07, 0.07, M.robeDark);
  // skull pendant / belt
  R.sphere(0.12, 0, 0.52 + bob, 0.035, M.skull);
  const head: V3 = [0.05, 0, 0.83 + bob];
  R.sphere(...head, 0.12, M.skull, (s) => (s.nf > 0.5 && Math.abs(s.nu + 0.05) < 0.17 && Math.abs(Math.abs(s.nr) - 0.38) < 0.2 ? M.dark : undefined));
  R.sphere(head[0] - 0.015, 0, head[2] + 0.01, 0.15, M.robe, (s) => (s.nf > 0.3 && s.nu < 0.55 && s.nu > -0.9 ? null : undefined));
  R.capsule(head[0] - 0.1, 0, head[2] + 0.1, head[0] - 0.25, 0, head[2] + 0.05, 0.07, 0.02, M.robe, undefined, true);
  eyes(R, head, 0.11, M.necroGlow, 0.38, -0.01);
  // arms: staff in the right hand, left hand casting
  const hr: V3 = lerpV([0.1, 0.19, 0.5], [0.24, 0.16, 0.74], cast);
  const hl: V3 = lerpV([0.06, -0.19, 0.46], [0.3, -0.12, 0.8], cast);
  for (const [s, h] of [[-1, hl], [1, hr]] as [number, V3][]) {
    const sh: V3 = [0, s * 0.15, 0.7 + bob];
    const [el, hd] = ik(sh, h, 0.17, 0.17, [-0.6, s * 0.5, -0.3]);
    R.capsule(...sh, ...el, 0.048, 0.05, M.robe);
    R.capsule(...el, ...hd, 0.05, 0.06, M.robe, (smp) => (smp.t > 0.8 ? M.robeTrim : undefined));
    R.sphere(...hd, 0.032, M.skull);
  }
  const d = norm([0.1 + cast * 0.3, 0, 1]);
  const a = add(hr, mul(d, -0.42));
  const b = add(hr, mul(d, 0.5));
  R.capsule(...a, ...b, 0.018, 0.016, mat('#3a2a20'));
  const sk = add(b, mul(d, 0.06));
  R.sphere(...sk, 0.055, M.skull, (s) => (s.nf > 0.45 && Math.abs(s.nu + 0.05) < 0.2 && Math.abs(Math.abs(s.nr) - 0.4) < 0.22 ? M.necroGlow : undefined));
  R.sphere(...add(sk, [0, 0, 0.08]), 0.03 + cast * 0.012, M.necroOrb);
  R.glowAt(...add(sk, [0, 0, 0.08]), 4 + cast * 4, M.necroOrb);
  if (cast > 0.3) {
    R.sphere(...add(hl, [0.04, 0, 0.03]), 0.03 * cast, M.necroGlow);
    R.glowAt(...hl, 5 * cast, M.necroGlow);
  }
  R.mark('head', head[0], 0, head[2] + 0.2);
  R.mark('hit', ...sk);
}

function rockGolem(R: Raster, p: MPose, boss = false): void {
  const slam = p.anim === 'wind' ? p.wind : 0;
  const sw = p.sw * p.amp;
  const bob = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  const stone = boss ? M.guardStone : M.rock;
  const dark = boss ? M.guardStoneDark : M.rockDark;
  const crackM = boss ? M.crackCyan : M.lava;
  const rockFx = (s: Sample): Mat | undefined => {
    const c = cracks(s, p.phase, crackM);
    if (c) return c;
    if (!boss && s.nu > 0.35 && noise(s.f, s.r, s.u, 14) < 0.55) return noise(s.f, s.r, s.u, 31) < 0.5 ? M.moss : M.mossLight;
    const n = noise(s.f, s.r, s.u, 12);
    return n < 0.18 ? dark : n > 0.9 ? (boss ? mat('#a7a49b') : M.rockLight) : undefined;
  };
  // legs: stumpy boulders
  for (const s of [-1, 1]) {
    const fs = s < 0 ? sw : -sw;
    const lift = Math.max(0, s < 0 ? p.cw : -p.cw) * 0.04 * p.amp;
    R.capsule(0, s * 0.11, 0.34 + bob, fs * 0.12, s * 0.13, 0.08 + lift, 0.085, 0.095, stone, rockFx);
  }
  // torso: big boulder + chest
  const lean = 0.06 + slam * 0.1 - p.hurt * 0.06;
  R.sphere(lean * 0.5, 0, 0.5 + bob, 0.2, stone, rockFx);
  R.sphere(lean, 0, 0.7 + bob, 0.23, stone, rockFx);
  R.sphere(lean - 0.05, 0, 0.82 + bob, 0.18, dark, rockFx, true);
  // head: small rock with glowing slit eyes
  const head: V3 = [lean + 0.12, 0, 0.9 + bob - slam * 0.05];
  R.sphere(...head, 0.1, stone, rockFx);
  eyes(R, head, 0.095, boss ? M.eyeYellow : mat('#ffb04a', { emissive: true }), 0.4, 0.0, 2, 1);
  if (boss) {
    // gold band, glowing rune, crest
    R.capsule(lean + 0.02, -0.24, 0.62 + bob, lean + 0.02, 0.24, 0.62 + bob, 0.05, 0.05, M.gold);
    R.sphere(lean + 0.2, 0, 0.72 + bob, 0.05, M.rune);
    R.glowAt(lean + 0.2, 0, 0.72 + bob, 5, M.rune);
    R.capsule(head[0] - 0.02, 0, head[2] + 0.09, head[0] - 0.12, 0, head[2] + 0.14, 0.035, 0.02, M.gold);
  }
  // arms: huge boulder fists, raised on slam
  for (const s of [-1, 1]) {
    const sh: V3 = [lean - 0.02, s * 0.27, 0.8 + bob];
    const fist: V3 = lerpV([lean + 0.1 + (s > 0 ? -sw : sw) * 0.08, s * 0.33, 0.28], [lean + 0.08, s * 0.24, 1.18], slam);
    const [el, hd] = ik(sh, fist, 0.27, 0.27, [-0.3, s * 0.8, -0.2]);
    R.sphere(...sh, 0.12, dark, rockFx);
    R.capsule(...sh, ...el, 0.09, 0.08, stone, rockFx);
    R.capsule(...el, ...hd, 0.08, 0.1, stone, rockFx);
    R.sphere(...hd, 0.12, dark, rockFx);
  }
  R.mark('head', head[0], 0, head[2] + 0.18);
  R.mark('hit', lean + 0.2, 0, 0.5);
}

function nestLord(R: Raster, p: MPose): void {
  const o = biped(R, {
    skin: M.lordSkin, arm: M.lordSkin, hand: mat('#5a2020'), pants: M.lordPants,
    torso: M.lordShirt,
    torsoFx: (s) => cracks(s, p.phase, M.crackRed) ?? (Math.abs(Math.sin(s.u * 40)) < 0.2 && s.nf > 0.3 ? M.bone : undefined),
    armFx: (s) => cracks(s, p.phase, M.crackRed),
    headR: 0.12, bodyW: 1.35, limb: 1.3, hunch: 0.14, eyes: M.eyeRed, hands: p.anim === 'wind' ? 'hang' : 'reach',
  }, p);
  const h = o.head;
  for (const s of [-1, 1]) {
    // horns
    const b: V3 = [h[0] + 0.02, s * 0.08, h[2] + 0.08];
    const m: V3 = [h[0] + 0.04, s * 0.2, h[2] + 0.17];
    const t: V3 = [h[0] + 0.14, s * 0.22, h[2] + 0.28];
    R.capsule(...b, ...m, 0.035, 0.026, M.horn);
    R.capsule(...m, ...t, 0.026, 0.01, M.horn, undefined, true);
    // bone claws
    const hd = s < 0 ? o.hl : o.hr;
    for (let c = -1; c <= 1; c++) R.capsule(...hd, hd[0] + 0.1, hd[1] + c * 0.03, hd[2] - 0.04, 0.012, 0.005, M.bone, undefined, c > -1);
    // spiked pauldron
    const sh = s < 0 ? o.shL : o.shR;
    R.sphere(sh[0], sh[1] + s * 0.02, sh[2] + 0.03, 0.08, M.boneDark);
    R.capsule(sh[0], sh[1] + s * 0.04, sh[2] + 0.08, sh[0] - 0.02, sh[1] + s * 0.08, sh[2] + 0.18, 0.022, 0.006, M.bone);
  }
  // bone crown
  R.newPart();
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.6 + i * 0.2);
    R.capsule(h[0] + Math.cos(a) * 0.09, Math.sin(a) * 0.09, h[2] + 0.1, h[0] + Math.cos(a) * 0.1, Math.sin(a) * 0.1, h[2] + 0.18, 0.016, 0.008, M.bone, undefined, true);
  }
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...o.hr);
}

function dungeonLord(R: Raster, p: MPose): void {
  const wind = p.anim === 'wind' ? p.wind : 0;
  const sw = p.sw * p.amp;
  // cape first (behind)
  const capeSway = 0.05 + p.amp * 0.1 + Math.sin(p.e * Math.PI * 2) * 0.02;
  R.quad([-0.05, -0.18, 0.76], [-0.05, 0.18, 0.76], [-0.24 - capeSway, 0.26, 0.08], [-0.24 - capeSway, -0.26, 0.08], M.dlCape, (s) => (s.t > 0.92 ? M.dlRune : undefined), -1);
  const hr: V3 = lerpV([0.12 - sw * 0.05, 0.2, 0.46], [-0.04, 0.2, 0.98], wind);
  const hl: V3 = lerpV([0.06 + sw * 0.05, -0.21, 0.44], [0.0, -0.16, 0.9], wind);
  const o = biped(R, {
    skin: mat('#251a31'), arm: M.dlArmor, hand: M.dlArmorLight, pants: M.dlArmor,
    torso: M.dlArmor,
    torsoFx: (s) => cracks(s, p.phase, M.crackPurple) ?? (s.nf > 0.6 && Math.abs(s.r) < 0.03 && Math.abs(s.u - 0.62) < 0.05 ? M.dlRune : Math.abs(s.u - 0.5) < 0.02 ? M.gold : undefined),
    armFx: (s) => cracks(s, p.phase, M.crackPurple),
    legFx: (s) => cracks(s, p.phase, M.crackPurple),
    headR: 0.12, bodyW: 1.15, limb: 1.15, hunch: 0.02, eyes: null, hands: [hl, hr],
  }, p);
  const h = o.head;
  // great helm
  R.sphere(h[0], 0, h[2] + 0.005, 0.14, M.dlArmorLight, (s) => (s.nf > 0.55 && s.nu > -0.15 && s.nu < 0.05 ? M.dark : undefined));
  eyes(R, h, 0.13, M.eyePurple, 0.3, -0.04, 2, 1);
  for (const s of [-1, 1]) {
    R.capsule(h[0], s * 0.1, h[2] + 0.06, h[0] + 0.05, s * 0.22, h[2] + 0.18, 0.03, 0.022, mat('#c4b6da'));
    R.capsule(h[0] + 0.05, s * 0.22, h[2] + 0.18, h[0] + 0.15, s * 0.22, h[2] + 0.3, 0.022, 0.008, mat('#c4b6da'), undefined, true);
    const sh = s < 0 ? o.shL : o.shR;
    R.sphere(sh[0], sh[1] + s * 0.02, sh[2] + 0.02, 0.09, M.dlArmorLight);
  }
  // crown
  R.newPart();
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.6 + i * 0.2);
    R.capsule(h[0] + Math.cos(a) * 0.1, Math.sin(a) * 0.1, h[2] + 0.11, h[0] + Math.cos(a) * 0.11, Math.sin(a) * 0.11, h[2] + 0.19, 0.016, 0.008, M.gold, undefined, true);
  }
  // greatsword
  const d = norm(lerpV([0.6, 0.1, 0.5], [-0.3, 0.05, 1], wind));
  const view: V3 = [R.toward * 0.87, R.side * 0.87, 0.5];
  let side = cross(d, view);
  side = norm(Math.hypot(...side) < 0.1 ? [0, 1, 0] : side);
  const at = (k: number, s = 0): V3 => add(add(o.hr, mul(d, k)), mul(side, s));
  R.capsule(...at(-0.08), ...at(0.05), 0.02, 0.02, M.leather);
  R.capsule(...at(0.06, -0.1), ...at(0.06, 0.1), 0.02, 0.02, M.gold);
  R.quad(at(0.07, -0.04), at(0.07, 0.04), at(0.7, 0.03), at(0.7, -0.03), M.dlBlade, (s) => (Math.abs(s.v - 0.5) < 0.12 ? M.dlRune : undefined));
  R.tri(...at(0.7, 0.03), ...at(0.7, -0.03), ...at(0.8), M.dlBlade);
  R.glowAt(...at(0.4), 6, M.dlRune);
  R.mark('head', h[0], 0, h[2] + 0.32);
  R.mark('hit', ...at(0.7));
}

// ---------------------------------------------------------------- build

/** death / wind frames progress 0..1 (last frame = 1); cycles wrap. */
export function poseFor(anim: MonsterAnim, frame: number, phase: number): MPose {
  const n = MONSTER_FRAMES[anim];
  const cyc = anim === 'idle' || anim === 'move';
  const e = cyc ? frame / n : n > 1 ? frame / (n - 1) : 0;
  const ph = e * Math.PI * 2;
  return {
    e,
    anim,
    sw: anim === 'move' ? Math.sin(ph) : 0,
    cw: anim === 'move' ? Math.cos(ph) : 0,
    amp: anim === 'move' ? 1 : 0,
    breath: anim === 'idle' ? 0.012 * Math.sin(ph) : 0,
    wind: anim === 'wind' ? 0.35 + 0.65 * e : 0,
    hurt: anim === 'hurt' ? 1 : 0,
    phase,
  };
}

export function buildMonster(kind: MonsterKind, dir: number, anim: MonsterAnim, frame: number, phase: number, ink: number): PixelSprite {
  const fr = FRAMES[kind] ?? FRAMES.zombie!;
  const pose = poseFor(anim, frame, phase);
  const fall = anim === 'death' && kind !== 'bat' ? smooth(Math.min(1, pose.e * 1.3)) * (Math.PI / 2) * 0.95 : 0;
  const R = RASTER;
  R.begin(fr.W, fr.H, fr.ax, fr.ay, (dir * Math.PI) / 4, fr.k, fall);
  if (anim === 'hurt') R.offF = -0.06;
  switch (kind) {
    case 'zombie':
      zombie(R, pose);
      break;
    case 'brute':
      brute(R, pose);
      break;
    case 'wolf':
      wolf(R, pose, false);
      break;
    case 'corrupted_wolf':
      wolf(R, pose, true);
      break;
    case 'skeleton':
      skeleton(R, pose);
      break;
    case 'bat':
      bat(R, pose);
      break;
    case 'shadow_stalker':
      shadowStalker(R, pose);
      break;
    case 'poison_crawler':
      crawler(R, pose);
      break;
    case 'necromancer':
      necromancer(R, pose);
      break;
    case 'rock_golem':
      rockGolem(R, pose);
      break;
    case 'guardian':
      rockGolem(R, pose, true);
      break;
    case 'nest_lord':
      nestLord(R, pose);
      break;
    case 'dungeon_lord':
      dungeonLord(R, pose);
      break;
    case 'deer':
      deer(R, pose);
      break;
  }
  return R.finish(ink);
}
