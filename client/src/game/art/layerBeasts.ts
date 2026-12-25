/**
 * Beasts, constructs and drifting things of the layer zones (2026-12-23). One drawing per kind; each has its own silhouette, checked
 * against the 54 older kinds. Kit: layerKit.ts. Bosses: layerBosses.ts.
 */
import {
  BONE, BONE_DARK, FIRE, FIRE_HOT, GOLD, GOLD_DARK, INK, IRON, IVORY, LEATHER, RUST, STEEL_DARK, TAU, WOOD, WOOD_DARK,
  add, blade, box, chain, coils, crystal, curve, cyc, em, featherWing, flame, folk, forkHead, gel, horns, hover, ik, inside, lerpV, mat, motes, mul, noise, norm, osc, path, plate, pole, ring, shell, skinWing, skull, sheet, stare, tube, veins,
  type LayerArtSet, type MPose, type Mat, type Raster, type Sample, type V3,
} from './layerKit';

// ---------------------------------------------------------------- four legs

interface PawO { u: number; f: number; b: number; w: number; r: number; m: Mat; paw: Mat; claw?: Mat; fx?: (s: Sample) => Mat | null | undefined; fat?: number }
/** Four walking legs in diagonal pairs, crouching with the wind-up. */
export function legs4(R: Raster, p: MPose, o: PawO): void {
  const sw = p.sw * Math.max(0.12, p.amp);
  for (const [f, s, k] of [[o.f, -1, sw], [o.f, 1, -sw], [o.b, -1, -sw], [o.b, 1, sw]] as const) {
    const front = f > 0;
    const top: V3 = [f, s * o.w, o.u - p.wind * 0.06];
    const pw: V3 = [f + k * 0.15 + p.wind * (front ? 0.07 : -0.04), s * o.w * 1.08, 0.035 + Math.max(0, k) * 0.07 * p.amp];
    const [kn, an] = ik(top, pw, o.u * 0.54, o.u * 0.54, front ? [-1, 0, 0] : [1, 0, 0]);
    R.capsule(...top, ...kn, o.r * (front ? 1.25 : 1.6) * (o.fat ?? 1), o.r, o.m, o.fx);
    R.capsule(...kn, ...an, o.r, o.r * 0.78, o.m, o.fx, true);
    R.capsule(...an, an[0] + 0.05, an[1], an[2], o.r * 0.95, o.r * 0.85, o.paw);
    if (o.claw) for (const c of [-1, 0, 1]) R.capsule(an[0] + 0.06, an[1] + c * o.r * 0.6, an[2], an[0] + 0.115, an[1] + c * o.r * 0.7, 0.012, 0.012, 0.003, o.claw, undefined, c > -1);
  }
}

/** Canopy cat: long low body, moss saddle, leaf ruff, ringed tail that curls over the back. */
function canopyStalker(R: Raster, p: MPose): void {
  const fur = mat('#3f5a44');
  const dark = mat('#1f3026');
  const pale = mat('#a8c890');
  const leaf = mat('#6fae4a');
  const low = p.wind * 0.09;
  const b = p.breath + Math.abs(p.cw) * 0.02 * p.amp - low;
  const coat = (s: Sample) => (s.nu < -0.4 ? pale : Math.abs(Math.sin(s.f * 26 + Math.abs(s.r) * 20)) < 0.24 && s.nu > -0.2 ? dark : s.nu > 0.65 && noise(s.f, s.r, s.u, 24) < 0.4 ? leaf : undefined);
  legs4(R, p, { u: 0.3, f: 0.24, b: -0.26, w: 0.085, r: 0.044, m: fur, paw: dark, claw: IVORY, fx: (s) => (Math.abs(Math.sin(s.u * 50)) < 0.22 ? dark : undefined) });
  tube(R, curve([[-0.32, 0, 0.37 + b], [-0.1, 0, 0.36 + b], [0.14, 0, 0.35 + b], [0.31, 0, 0.42 + b]], 4), (k) => 0.115 + 0.025 * Math.sin(k * 5), fur, coat);
  const t = osc(p) * 0.07;
  tube(R, curve([[-0.36, 0, 0.4 + b], [-0.54, t, 0.36 + b], [-0.68, t * 1.5, 0.52 + b], [-0.62, t, 0.74 + b], [-0.47, t * 0.4, 0.75 + b], [-0.45, 0, 0.64 + b]], 4), (k) => 0.05 - 0.016 * k, fur, (_s, k) => (Math.sin(k * 44) > 0.2 ? dark : k > 0.9 ? leaf : undefined));
  const h: V3 = [0.44 + p.wind * 0.03, 0, 0.5 + b - low * 0.6];
  // leaf ruff, laid back in the pounce
  for (let i = 0; i < 9; i++) {
    const a = -1.9 + (i * 3.8) / 8;
    sheet(R, [h[0] - 0.07, Math.sin(a) * 0.07, h[2] + Math.cos(a) * 0.05], norm([-0.5 - p.wind * 0.6, Math.sin(a), Math.cos(a)]), norm([0.2, Math.cos(a), -Math.sin(a)]), [[0, 0], [0.09, 0.035], [0.17, 0], [0.09, -0.035]], i % 2 ? leaf : mat('#4a8a3a'));
  }
  R.sphere(...h, 0.108, fur, (s) => (s.nu > 0.35 && Math.abs(Math.sin(s.nr * 9)) < 0.3 ? dark : undefined));
  R.capsule(h[0] + 0.06, 0, h[2] - 0.035, h[0] + 0.115, 0, h[2] - 0.045, 0.066, 0.05, pale);
  R.sphere(h[0] + 0.165, 0, h[2] - 0.02, 0.018, INK);
  if (p.wind > 0.2) {
    R.capsule(h[0] + 0.07, 0, h[2] - 0.09, h[0] + 0.13, 0, h[2] - 0.12, 0.04, 0.03, dark);
    for (const s of [-1, 1]) R.capsule(h[0] + 0.14, s * 0.03, h[2] - 0.07, h[0] + 0.145, s * 0.03, h[2] - 0.13, 0.011, 0.003, IVORY);
  }
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(h[0] - 0.03, s * 0.03, h[2] + 0.085, h[0] + 0.02, s * 0.1, h[2] + 0.06, h[0] - 0.05, s * 0.13, h[2] + 0.2, dark);
    R.capsule(h[0] - 0.05, s * 0.13, h[2] + 0.19, h[0] - 0.07, s * 0.14, h[2] + 0.25, 0.008, 0.003, leaf);
  }
  stare(R, h, 0.108, em('#c8ff7a'), { spread: 0.5, du: 0.02, w: 2, h: 1, glow: 2 });
  R.mark('head', h[0], 0, h[2] + 0.24);
  R.mark('hit', h[0] + 0.16, 0, h[2] - 0.05);
}

/** Star-nosed mole the size of a pony: spade claws, plated shoulders, a snapped mine harness. */
function deepMole(R: Raster, p: MPose): void {
  const fur = mat('#564a52');
  const dark = mat('#352c34');
  const pink = mat('#e0a090');
  const claw = mat('#e8d8b8', { shiny: true });
  const w = p.wind;
  const sw = p.sw * p.amp;
  const b = p.breath;
  for (const s of [-1, 1]) R.capsule(-0.26, s * 0.13, 0.13, -0.24 + s * sw * 0.08, s * 0.17, 0.04, 0.06, 0.045, pink);
  R.capsule(-0.36, 0, 0.18, -0.52, 0.05 * osc(p), 0.12, 0.035, 0.012, pink);
  tube(R, curve([[-0.3, 0, 0.21 + b], [-0.12, 0, 0.27 + b], [0.1, 0, 0.28 + b + w * 0.05], [0.26, 0, 0.25 + b + w * 0.08]], 4), (k) => 0.15 + 0.075 * Math.sin(k * Math.PI) - 0.045 * k, fur, (s) => (s.nu < -0.4 ? mat('#8a7a80') : noise(s.f, s.r, s.u, 30) < 0.16 ? dark : undefined));
  // stone lumps grown over the shoulders
  for (const [f, r, u, q] of [[0.05, -0.12, 0.42, 0.085], [0.04, 0.12, 0.42, 0.085], [0.08, 0, 0.48, 0.085], [-0.1, 0, 0.47, 0.075], [-0.22, 0, 0.39, 0.06]] as const) R.sphere(f, r, u + b, q, mat('#7a7068'), (s) => (noise(s.f, s.r, s.u, 26) < 0.2 ? mat('#a09488') : undefined));
  R.capsule(-0.05, -0.2, 0.3 + b, -0.05, 0.2, 0.3 + b, 0.034, 0.034, LEATHER);
  chain(R, [-0.05, 0.21, 0.28], [-0.28, 0.27, 0.04], IRON, 0.015, 0.02, 7);
  const h: V3 = [0.36, 0, 0.25 + b + w * 0.09];
  R.capsule(0.24, 0, 0.26 + b + w * 0.08, ...h, 0.125, 0.09, fur);
  R.capsule(...h, h[0] + 0.12, 0, h[2] - 0.02, 0.08, 0.05, pink);
  // the star: a ring of feelers around the nose
  const n: V3 = [h[0] + 0.16, 0, h[2] - 0.02];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU;
    const o = 0.75 + 0.2 * osc(p, 2, i * 1.3);
    R.capsule(...n, n[0] + 0.05, Math.cos(a) * 0.09 * o, n[2] + Math.sin(a) * 0.09 * o, 0.017, 0.012, i % 2 ? pink : mat('#f0b8a8'), undefined, i > 0);
  }
  R.sphere(n[0] + 0.01, 0, n[2], 0.026, mat('#8a3a3a'));
  if (w > 0.2) for (const s of [-1, 1]) R.capsule(h[0] + 0.08, s * 0.02, h[2] - 0.07, h[0] + 0.1, s * 0.02, h[2] - 0.13, 0.014, 0.008, IVORY);
  for (const s of [-1, 1]) {
    const k = s < 0 ? sw : -sw;
    const sh: V3 = [0.16, s * 0.15, 0.24 + b];
    const hd: V3 = lerpV([0.3 + k * 0.1, s * 0.27, 0.09 + Math.max(0, k) * 0.07], [0.3, s * 0.24, 0.52], w);
    R.capsule(...sh, ...hd, 0.085, 0.065, fur);
    R.sphere(...hd, 0.075, pink);
    for (let c = -2; c <= 2; c++) R.capsule(hd[0] + 0.03, hd[1] + c * 0.03, hd[2], hd[0] + 0.19 - Math.abs(c) * 0.02, hd[1] + c * 0.048, hd[2] - 0.05 + w * 0.05, 0.022, 0.004, claw, undefined, c > -2);
  }
  R.mark('head', 0.15, 0, 0.62);
  R.mark('hit', 0.45, 0, 0.3);
}

/** Skeletal hound: open ribs with a soul flame inside, burial collar with a broken chain. */
function graveHound(R: Raster, p: MPose): void {
  const hide = mat('#3f403a');
  const soul = em('#8affc8');
  const soulHot = em('#e8fff4');
  const low = p.wind * 0.07;
  const b = p.breath + Math.abs(p.cw) * 0.025 * p.amp - low;
  legs4(R, p, { u: 0.4, f: 0.21, b: -0.24, w: 0.075, r: 0.025, m: BONE, paw: hide, claw: BONE, fat: 1.35 });
  tube(R, curve([[-0.28, 0, 0.45 + b], [-0.02, 0, 0.49 + b], [0.22, 0, 0.51 + b]], 5), () => 0.036, BONE, (s) => (Math.sin(s.f * 75) > 0.3 ? BONE_DARK : undefined));
  R.sphere(-0.27, 0, 0.42 + b, 0.08, hide, (s) => (noise(s.f, s.r, s.u, 26) < 0.25 ? BONE : undefined));
  for (let i = 0; i < 5; i++) {
    const f = -0.12 + i * 0.075;
    const q = 0.1 + 0.02 * Math.sin(i * 0.9);
    ring(R, [f, 0, 0.4 + b], [0.12, 1, 0], [0, 0, 1], q, 0.016, BONE, { n: 12 });
  }
  R.sphere(0.03, 0, 0.4 + b, 0.055, soulHot);
  flame(R, [0.03, 0, 0.4 + b], 0.13, 0.05, p, 0, soul, soulHot);
  R.glowAt(0.03, 0, 0.42 + b, 10, soul);
  // torn mantle of hide on neck and shoulders
  R.capsule(0.18, 0, 0.5 + b, 0.34, 0, 0.62 + b - low, 0.085, 0.07, hide, (s) => (noise(s.f, s.r, s.u, 20) < 0.16 ? BONE : undefined));
  for (let i = 0; i < 5; i++) {
    R.newPart();
    const f = 0.15 + i * 0.045;
    R.tri(f - 0.035, 0, 0.56 + i * 0.03 + b, f + 0.035, 0, 0.58 + i * 0.03 + b, f - 0.07, 0.01, 0.69 + i * 0.03 + b, hide);
  }
  const col: V3 = [0.29, 0, 0.58 + b];
  ring(R, col, norm([-0.5, 0, 0.8]), [0, 1, 0], 0.095, 0.022, IRON, { n: 12, fx: (a) => (Math.sin(a * 4) > 0.75 ? GOLD_DARK : undefined) });
  chain(R, [0.33, 0, 0.5 + b], [0.3, 0.06 + osc(p) * 0.03, 0.2], IRON, 0.013, 0, 7);
  const h: V3 = [0.42, 0, 0.66 + b - low];
  skull(R, h, 0.085, null);
  R.capsule(h[0] + 0.03, 0, h[2] - 0.02, h[0] + 0.19, 0, h[2] - 0.06, 0.058, 0.035, BONE, (s) => (s.nu > 0.4 && s.t > 0.8 ? INK : undefined));
  R.capsule(h[0] + 0.02, 0, h[2] - 0.075, h[0] + 0.16, 0, h[2] - 0.11 - p.wind * 0.06, 0.03, 0.022, BONE_DARK);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) R.dot(h[0] + 0.09 + i * 0.03, s * 0.035, h[2] - 0.085, IVORY, 1, 2, 3, 0.2, s, 0);
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(h[0] - 0.02, s * 0.03, h[2] + 0.06, h[0] - 0.01, s * 0.08, h[2] + 0.04, h[0] - 0.1, s * 0.1, h[2] + 0.2, hide);
  }
  stare(R, h, 0.09, soul, { spread: 0.6, w: 2, h: 2, glow: 2.4 });
  tube(R, curve([[-0.32, 0, 0.46 + b], [-0.45, 0.04 * osc(p), 0.42 + b], [-0.55, 0.09 * osc(p), 0.55 + b]], 3), (k) => 0.024 - 0.012 * k, BONE, (_s, k) => (Math.sin(k * 40) > 0.4 ? BONE_DARK : undefined));
  flame(R, [-0.55, 0.09 * osc(p), 0.55 + b], 0.14, 0.032, p, 1, soul, soulHot);
  R.mark('head', h[0], 0, h[2] + 0.22);
  R.mark('hit', h[0] + 0.18, 0, h[2] - 0.05);
}

/** Temple lion: heavy chest, mane of light in layered rays, small sun disc behind the head. */
function lightLion(R: Raster, p: MPose): void {
  const coat = mat('#f0dca0');
  const dark = mat('#c89a50');
  const gold = mat('#f0b840', { shiny: true });
  const ray = em('#ffe08a');
  const white = em('#fff6d0');
  const low = p.wind * 0.07;
  const b = p.breath + Math.abs(p.cw) * 0.02 * p.amp - low;
  legs4(R, p, { u: 0.36, f: 0.23, b: -0.26, w: 0.095, r: 0.054, m: coat, paw: mat('#fff4d8'), claw: GOLD_DARK, fx: (s) => (s.u < 0.13 && s.u > 0.09 ? gold : undefined) });
  tube(R, curve([[-0.3, 0, 0.42 + b], [-0.05, 0, 0.41 + b], [0.22, 0, 0.45 + b]], 4), (k) => 0.12 + 0.045 * k, coat, (s) => (s.nu < -0.4 ? mat('#fff4d8') : undefined));
  const t = osc(p) * 0.08;
  tube(R, curve([[-0.38, 0, 0.46 + b], [-0.55, t, 0.38 + b], [-0.66, t * 1.6, 0.52 + b], [-0.62, t * 1.4, 0.7 + b]], 4), (k) => 0.034 - 0.01 * k, coat);
  flame(R, [-0.62, t * 1.4, 0.68 + b], 0.17, 0.052, p, 1, ray, white, [0, 0, 0]);
  const h: V3 = [0.38, 0, 0.64 + b - low];
  // sun disc
  ring(R, [h[0] - 0.13, 0, h[2] + 0.05], [0, 1, 0], [0, 0, 1], 0.27, 0.017, gold, { n: 20, fx: (a) => (Math.sin(a * 8) > 0.8 ? white : undefined) });
  // mane: two rows of rays
  for (let row = 0; row < 2; row++) {
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + row * 0.24;
      const fl = 1 + 0.12 * osc(p, 1, i * 1.9) + p.wind * 0.15;
      const c: V3 = [h[0] - 0.09 + row * 0.055, Math.sin(a) * 0.08, h[2] + Math.cos(a) * 0.08];
      const len = (row ? 0.14 : 0.2) * fl;
      sheet(R, c, norm([-0.45, Math.sin(a), Math.cos(a)]), norm([0, Math.cos(a), -Math.sin(a)]), [[0, 0.04], [len * 0.6, 0.042], [len, 0], [len * 0.6, -0.042], [0, -0.04]], row ? gold : dark, (s) => (s.t > len * 0.68 ? (row ? white : ray) : undefined));
    }
  }
  R.glowAt(h[0] - 0.05, 0, h[2], 15, ray);
  R.sphere(...h, 0.118, coat);
  R.capsule(h[0] + 0.05, 0, h[2] - 0.03, h[0] + 0.13, 0, h[2] - 0.045, 0.074, 0.056, mat('#fff4d8'));
  R.capsule(h[0] + 0.05, 0, h[2] + 0.05, h[0] + 0.16, 0, h[2] - 0.005, 0.036, 0.026, coat);
  R.sphere(h[0] + 0.185, 0, h[2] - 0.012, 0.022, mat('#8a4a3a'));
  if (p.wind > 0.2) {
    R.capsule(h[0] + 0.07, 0, h[2] - 0.1, h[0] + 0.14, 0, h[2] - 0.14, 0.05, 0.036, mat('#8a3a3a'));
    for (const s of [-1, 1]) R.capsule(h[0] + 0.165, s * 0.034, h[2] - 0.06, h[0] + 0.17, s * 0.034, h[2] - 0.13, 0.013, 0.003, IVORY);
  }
  R.capsule(h[0] + 0.09, 0, h[2] + 0.09, h[0] + 0.07, 0, h[2] + 0.13, 0.024, 0.012, white);
  stare(R, h, 0.118, em('#6ad0ff'), { spread: 0.45, du: 0.02, w: 2, h: 1, glow: 1.8 });
  R.mark('head', h[0], 0, h[2] + 0.34);
  R.mark('hit', h[0] + 0.18, 0, h[2] - 0.04);
}

/** Storm hatchling: long furry body, no wings, cloud ruff and cloud paws, stub antlers, rides its own mist. */
function cloudWyrmling(R: Raster, p: MPose): void {
  const hide = mat('#a8c0e4');
  const dark = mat('#5a7ac8');
  const belly = mat('#f4f4ee');
  const cloud = mat('#f0f4fc');
  const spark = em('#ffe066');
  const c = cyc(p) * TAU;
  const w = p.wind;
  R.offU += p.anim === 'death' ? 0 : 0.03 + 0.02 * Math.sin(c);
  const pts = path(18, (k) => [0.34 - k * 0.95, 0.12 * Math.sin(k * 7 - c) * Math.min(1, k * 2.4), 0.36 + 0.09 * Math.sin(k * 5.4 - c * 1) + (k < 0.2 ? (0.2 - k) * 0.7 : 0) + k * 0.12]);
  tube(R, pts, (k) => 0.1 * (1 - 0.72 * k) + 0.012 * Math.sin(k * 9), hide, (s, k) => (s.nu < -0.3 ? belly : Math.abs(Math.sin(k * 40)) < 0.2 && s.nu > 0.1 ? dark : undefined));
  // tuft crest along the back and the plume
  for (let i = 2; i < 17; i += 2) {
    const q = pts[i]!;
    R.sphere(q[0], q[1], q[2] + 0.095 * (1 - i * 0.035), 0.05 - i * 0.0014, i % 4 ? cloud : dark);
  }
  const e = pts[18]!;
  for (let i = -1; i <= 1; i++) R.capsule(...e, e[0] - 0.14, e[1] + i * 0.08, e[2] + 0.07 - Math.abs(i) * 0.05, 0.036, 0.008, i ? cloud : dark, undefined, i > -1);
  for (const [k, s] of [[4, -1], [4, 1], [11, -1], [11, 1]] as const) {
    const q = pts[k]!;
    const ft: V3 = [q[0] + 0.05 + 0.04 * Math.sin(c + k + s), q[1] + s * 0.13, q[2] - 0.2];
    R.capsule(q[0], q[1] + s * 0.05, q[2] - 0.03, ...ft, 0.042, 0.028, hide);
    for (const [dx, dy, r] of [[0, 0, 0.055], [0.05, 0.02, 0.04], [-0.05, -0.01, 0.042]] as const) R.sphere(ft[0] + dx, ft[1] + dy, ft[2] - 0.02, r, cloud, undefined, dx !== 0);
  }
  const h: V3 = [0.45 + w * 0.05, 0, 0.62 + 0.04 * Math.sin(-c) - w * 0.06];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    R.sphere(h[0] - 0.1, Math.sin(a) * 0.1, h[2] - 0.02 + Math.cos(a) * 0.1, 0.055, cloud);
  }
  R.sphere(...h, 0.112, hide);
  R.capsule(h[0] + 0.05, 0, h[2] - 0.02, h[0] + 0.17, 0, h[2] - 0.045, 0.072, 0.052, hide, (s) => (s.nu < -0.2 ? belly : undefined));
  R.sphere(h[0] + 0.215, 0, h[2] - 0.01, 0.018, dark);
  for (const s of [-1, 1]) {
    tube(R, curve([[h[0] - 0.01, s * 0.05, h[2] + 0.09], [h[0] - 0.06, s * 0.1, h[2] + 0.19], [h[0] - 0.03, s * 0.12, h[2] + 0.28]], 2), (k) => 0.02 - 0.012 * k, GOLD);
    R.capsule(h[0] - 0.05, s * 0.09, h[2] + 0.18, h[0] + 0.02, s * 0.14, h[2] + 0.21, 0.012, 0.005, GOLD);
    tube(R, curve([[h[0] + 0.18, s * 0.045, h[2] - 0.03], [h[0] + 0.22, s * 0.13, h[2] - 0.05], [h[0] + 0.13, s * 0.22, h[2] - 0.02 + 0.03 * Math.sin(c + 1)]], 3), () => 0.008, dark);
    R.newPart();
    R.tri(h[0] - 0.05, s * 0.08, h[2] + 0.05, h[0] - 0.03, s * 0.1, h[2] - 0.02, h[0] - 0.14, s * 0.21, h[2] + 0.05, dark);
  }
  stare(R, h, 0.112, INK, { spread: 0.5, du: 0.03, w: 2, h: 2 });
  stare(R, h, 0.115, em('#ffffff'), { spread: 0.44, du: 0.042, w: 1, h: 1, glow: 0 });
  if (w > 0.1) {
    R.sphere(h[0] + 0.25, 0, h[2] - 0.05, 0.03 + w * 0.03, spark);
    R.glowAt(h[0] + 0.25, 0, h[2] - 0.05, 9 * w, spark);
  }
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', h[0] + 0.25, 0, h[2] - 0.05);
}

// ---------------------------------------------------------------- many legs, no legs

/** Centipede with two dozen legs, banded plates and a venom fork at each end. */
function caveCrawler(R: Raster, p: MPose): void {
  const shell1 = mat('#7a4a34', { shiny: true });
  const shell2 = mat('#4a2c26', { shiny: true });
  const leg = mat('#e09a50');
  const w = p.wind;
  const c = cyc(p) * TAU * (p.amp ? 1 : 0.5);
  const N = 12;
  const at = (k: number): V3 => {
    const f = 0.46 - k * 1.05;
    const rear = Math.max(0, 0.3 - k) * (0.25 + w * 1.5);
    return [f - rear * 0.35, 0.1 * Math.sin(k * 8 - c) * Math.min(1, k * 3), 0.1 + rear];
  };
  for (let i = N; i >= 0; i--) {
    const k = i / N;
    const q = at(k);
    const r = 0.078 * (1 - 0.35 * k) + (i === 1 ? 0.012 : 0);
    for (const s of [-1, 1]) {
      const st = Math.sin(c * 2 + i * 1.4 + (s > 0 ? Math.PI : 0)) * (p.amp ? 1 : 0.25);
      const kn: V3 = [q[0] + st * 0.03, q[1] + s * 0.15, q[2] + 0.075];
      const ft: V3 = [q[0] + st * 0.07 - 0.02, q[1] + s * 0.23, Math.max(0, q[2] - 0.1) + Math.max(0, st) * 0.03];
      R.capsule(q[0], q[1] + s * r * 0.7, q[2], ...kn, 0.018, 0.014, leg);
      R.capsule(...kn, ...ft, 0.014, 0.004, leg, undefined, true);
    }
    R.sphere(q[0], q[1], q[2], r, i % 2 ? shell1 : shell2, (s) => (s.nu < -0.2 ? leg : s.nu > 0.86 ? mat('#c87a4a', { shiny: true }) : undefined));
  }
  const h = add(at(0), [0.075, 0, 0.01]);
  R.sphere(...h, 0.082, mat('#c8542a', { shiny: true }));
  for (const s of [-1, 1]) {
    tube(R, curve([[h[0] + 0.03, s * 0.055, h[2] - 0.03], [h[0] + 0.12, s * (0.09 + w * 0.04), h[2] - 0.05], [h[0] + 0.18, s * 0.02 * (1 + w * 2), h[2] - 0.06]], 3), (k) => 0.026 * (1 - k) + 0.004, shell2);
    tube(R, curve([[h[0] + 0.05, s * 0.03, h[2] + 0.06], [h[0] + 0.17, s * 0.1, h[2] + 0.18], [h[0] + 0.3, s * 0.2, h[2] + 0.12 + 0.03 * osc(p, 1, s)]], 3), (k) => 0.011 - 0.006 * k, leg);
    const e = at(1);
    tube(R, curve([e, [e[0] - 0.1, e[1] + s * 0.06, e[2] + 0.06], [e[0] - 0.24, e[1] + s * 0.11, e[2] + 0.1]], 2), (k) => 0.018 - 0.013 * k, leg);
  }
  stare(R, h, 0.082, em('#b8ff4a'), { spread: 0.55, du: 0.02, h: 1, w: 1, glow: 1.2 });
  R.mark('head', h[0], 0, h[2] + 0.2);
  R.mark('hit', h[0] + 0.16, 0, h[2] - 0.05);
}

/** Temple cobra: raised trunk, painted hood, gold bands; leans back before it spits. */
function templeCobra(R: Raster, p: MPose): void {
  const w = p.wind;
  const body = mat('#c0a040');
  const dark = mat('#3a2a1c');
  const belly = mat('#f0e0b0');
  const ven = em('#d8ff4a');
  const sway = osc(p) * 0.05;
  const fx = (s: Sample, k: number) => (s.nu < -0.4 ? belly : Math.sin(k * 60) > 0.45 ? dark : undefined);
  coils(R, p, 0.3, 0.1, 0.3, body, fx, 1.35);
  const top: V3 = [0.06 - w * 0.14, sway, 0.84 + w * 0.05 + p.breath];
  tube(R, curve([[0.02, 0, 0.22], [-0.07, sway * 0.4, 0.42], [-0.04 - w * 0.1, sway * 0.8, 0.64], top], 5), (k) => 0.092 - 0.025 * k, body, (s, k) => (s.nf > 0.35 ? (Math.abs(Math.sin(k * 26)) < 0.25 ? mat('#c8b070') : belly) : k > 0.2 && k < 0.27 ? GOLD : Math.sin(k * 30) > 0.5 ? dark : undefined));
  // hood
  const c: V3 = [top[0] - 0.045, sway, top[2] - 0.11];
  for (const s of [-1, 1])
    sheet(R, c, [-0.07, s, 0], [0.05, 0, 1], [[0, 0.13], [0.09, 0.12], [0.18, 0.03], [0.2, -0.07], [0.12, -0.2], [0, -0.31]], body, (q) => {
      const eye = Math.hypot(q.t - 0.1, q.v + 0.01);
      if (R.toward < 0.1 && eye < 0.045) return eye < 0.022 ? INK : belly;
      if (q.t > 0.15 - Math.abs(q.v + 0.03) * 0.25) return dark;
      return R.toward >= 0 && q.t < 0.11 ? (Math.abs(Math.sin(q.v * 55)) < 0.3 ? mat('#c8b070') : belly) : undefined;
    });
  R.capsule(top[0] - 0.02, sway, top[2], top[0] + 0.1, sway, top[2] + 0.005, 0.076, 0.052, body, (s) => (s.nu > 0.35 && Math.abs(s.r - sway) < 0.02 ? dark : s.nu < -0.35 ? belly : undefined));
  const mouth: V3 = [top[0] + 0.12, sway, top[2] - 0.05 - w * 0.03];
  if (w > 0.15) {
    R.capsule(top[0] + 0.02, sway, top[2] - 0.05, ...mouth, 0.045, 0.034, mat('#c85a5a'));
    for (const s of [-1, 1]) R.capsule(top[0] + 0.12, sway + s * 0.025, top[2] - 0.02, top[0] + 0.125, sway + s * 0.025, top[2] - 0.085, 0.012, 0.003, IVORY);
    R.sphere(mouth[0] + 0.05, sway, mouth[2] + 0.01, 0.025 * (1 + w), ven);
    R.glowAt(mouth[0] + 0.05, sway, mouth[2], 7 * w, ven);
  } else for (const s of [-1, 1]) R.capsule(top[0] + 0.14, sway, top[2] - 0.03, top[0] + 0.23, sway + s * 0.025, top[2] - 0.05, 0.006, 0.004, mat('#c8303a'));
  R.sphere(top[0] + 0.04, sway, top[2] + 0.075, 0.024, em('#ff4a3a'));
  R.capsule(top[0] - 0.01, sway - 0.05, top[2] + 0.055, top[0] - 0.01, sway + 0.05, top[2] + 0.055, 0.017, 0.017, GOLD);
  stare(R, [top[0] + 0.05, sway, top[2] + 0.02], 0.068, ven, { spread: 0.7, w: 1, h: 2, glow: 1.6 });
  R.mark('head', top[0], 0, top[2] + 0.2);
  R.mark('hit', ...mouth);
}

/** Gulper eel out of the silt: huge hinged jaw, light organs down the flanks, a lure. */
function abyssEel(R: Raster, p: MPose): void {
  const w = p.wind;
  const body = mat('#22345e');
  const dark = mat('#121c38');
  const lure = em('#4affe0');
  const c = cyc(p) * TAU;
  const pts = path(20, (k) => {
    const lift = Math.sin(Math.min(1, k * 1.35) * Math.PI) * 0.12;
    return [0.3 - k * 1.05, 0.13 * Math.sin(k * 8.5 - c) * Math.min(1, k * 2.2), 0.34 * (1 - k) + 0.09 + lift + (k < 0.15 ? w * 0.08 : 0)];
  });
  tube(R, pts, (k) => 0.105 * Math.pow(1 - k, 0.7) + 0.012, body, (s, k) => (s.nu > 0.55 ? dark : Math.abs(s.nu) < 0.2 && Math.sin(k * 75) > 0.35 ? lure : s.nu < -0.5 ? mat('#3a5080') : undefined));
  for (let i = 1; i < 20; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const h = 0.12 + 0.03 * Math.sin(i * 1.7 - c);
    R.newPart();
    R.tri(...a, a[0] - 0.02, a[1], a[2] + h * (1 - i * 0.02) + 0.05, ...b, gel('#3a6ab0', 0.75));
    R.tri(a[0] - 0.02, a[1], a[2] + h * (1 - i * 0.02) + 0.05, b[0] - 0.02, b[1], b[2] + h * (1 - i * 0.02) + 0.04, ...b, gel('#3a6ab0', 0.75));
    if (i % 4 === 1) R.glowAt(a[0], a[1], a[2], 2.5, lure);
  }
  const h: V3 = [0.36, 0, 0.5 + w * 0.09];
  const op = 0.05 + w * 0.13;
  R.capsule(h[0] - 0.02, 0, h[2], h[0] + 0.24, 0, h[2] + 0.045 + op * 0.4, 0.1, 0.045, body, (s) => (s.nu < -0.25 ? mat('#a03a5a') : s.nu > 0.5 ? dark : undefined));
  R.capsule(h[0] - 0.02, 0, h[2] - 0.05, h[0] + 0.25, 0, h[2] - 0.1 - op, 0.095, 0.05, body, (s) => (s.nu > 0.25 ? mat('#a03a5a') : undefined));
  for (let i = 0; i < 6; i++) {
    const f = h[0] + 0.07 + i * 0.034;
    for (const s of [-1, 1]) {
      const y = s * (0.075 - i * 0.008);
      R.capsule(f, y, h[2] - 0.0 + op * 0.2, f + 0.015, y, h[2] - 0.055, 0.011, 0.002, IVORY);
      R.capsule(f, y, h[2] - 0.08 - op * 0.7, f + 0.015, y, h[2] - 0.015 - op * 0.6, 0.011, 0.002, IVORY);
    }
  }
  tube(R, curve([[h[0] + 0.02, 0, h[2] + 0.09], [h[0] + 0.06, 0, h[2] + 0.27], [h[0] + 0.25, 0, h[2] + 0.31], [h[0] + 0.35, 0.02 * Math.sin(c), h[2] + 0.2]], 4), (k) => 0.017 - 0.009 * k, dark);
  const l: V3 = [h[0] + 0.355, 0.02 * Math.sin(c), h[2] + 0.17];
  R.sphere(...l, 0.036, lure);
  R.glowAt(...l, 10 + w * 6, lure);
  stare(R, [h[0] + 0.05, 0, h[2] + 0.045], 0.09, em('#e8fff8'), { spread: 1.1, w: 2, h: 2, glow: 1.4 });
  R.mark('head', h[0], 0, h[2] + 0.36);
  R.mark('hit', h[0] + 0.25, 0, h[2] - 0.04);
}

// ---------------------------------------------------------------- swimmers

/** Reef shark: scarred torpedo with coral grown on its back; the tail sweeps, the jaw opens before the charge. */
function reefShark(R: Raster, p: MPose): void {
  const w = p.wind;
  const back = mat('#5a7a94');
  const dark = mat('#3a526a');
  const belly = mat('#e8eef0');
  const c = cyc(p) * TAU;
  hover(R, p, 0.24, 0.03);
  const y = (k: number) => 0.13 * k * k * Math.sin(c - k * 3.2);
  const at = (k: number): V3 => [0.52 - k * 1.05, y(k), 0.02 * Math.sin(k * 3)];
  tube(R, path(16, at), (k) => 0.028 + 0.155 * Math.pow(Math.sin(Math.min(1, k * 1.02 + 0.06) * Math.PI), 0.85) * (1 - 0.32 * k), back, (s, k) => {
    if (s.nu < -0.12) return belly;
    if (k > 0.24 && k < 0.36 && Math.abs(Math.sin(k * 150)) < 0.35 && s.nu < 0.35) return dark;
    if (k > 0.45 && k < 0.7 && Math.abs(s.nu - 0.45 - Math.sin(k * 40) * 0.06) < 0.05) return mat('#b08a94');
    return s.nu > 0.7 ? dark : undefined;
  });
  const fin = (o: V3, ax: V3, ay: V3, poly: [number, number][]) => sheet(R, o, ax, ay, poly, dark, undefined, 0.3);
  fin([0.03, y(0.46), 0.13], [-1, 0, 0], [0, 0, 1], [[-0.1, 0], [0.09, 0.24], [0.15, 0.22], [0.12, 0]]);
  for (const s of [-1, 1]) fin([0.16, s * 0.09, -0.05], norm([-0.55, s * 0.9, -0.3]), [-1, 0, 0], [[0, -0.09], [0.32, 0.13], [0.26, 0.16], [0, 0.09]]);
  const e = at(1);
  const sw = Math.cos(c - 3.2) * 0.35;
  fin(e, norm([-1, sw, 0]), [0, 0, 1], [[-0.05, 0], [0.24, 0.31], [0.12, 0.04], [0.19, -0.2]]);
  fin(at(0.78), [-1, 0, 0], [0, 0, 1], [[-0.03, 0.03], [0.06, 0.12], [0.07, 0.02]]);
  // coral and barnacles
  for (const [f, r, u, m] of [[0.14, -0.07, 0.13, '#e0705a'], [0.19, 0.05, 0.13, '#f0a0b0'], [-0.12, 0.05, 0.12, '#e0a040']] as const) {
    const cm = mat(m);
    for (let i = 0; i < 3; i++) R.capsule(f, r, u, f + (i - 1) * 0.05, r * 1.5, u + 0.1 + (i % 2) * 0.03, 0.02, 0.013, cm, undefined, i > 0);
  }
  const h: V3 = [0.4, 0, -0.02];
  // mouth
  R.capsule(0.3, 0, -0.085, 0.43, 0, -0.075 - w * 0.06, 0.085, 0.05, belly, (s) => (s.nu > 0.1 ? mat('#8a2a3a') : undefined));
  for (let i = -4; i <= 4; i++) R.capsule(0.455 - Math.abs(i) * 0.02, i * 0.018, -0.05, 0.46 - Math.abs(i) * 0.02, i * 0.018, -0.085 - w * 0.02, 0.012, 0.002, IVORY);
  for (const s of [-1, 1]) {
    R.dot(0.39, s * 0.09, 0.035, INK, 2, 2, 4, 0.5, s, 0.1);
    R.dot(0.4, s * 0.092, 0.045, em('#ffd23a'), 1, 1, 5, 0.5, s, 0.1, 1);
  }
  R.mark('head', 0.1, 0, 0.42);
  R.mark('hit', h[0] + 0.12, 0, h[2] - 0.05);
}

/** Lantern jelly: clear bell with a glowing core, ruffled arms, long stinging threads. */
function jellyDrifter(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.3, 0.05);
  const pulse = 1 + 0.09 * Math.sin(c) + w * 0.12;
  const bell = gel('#a878f0', 0.86);
  const rim = gel('#ecd0ff', 0.94);
  const core = em('#a0e0ff');
  const hot = em('#ffffff');
  const U = 0.52;
  R.glowAt(0, 0, U + 0.04, 13 + w * 14, core);
  // threads
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const r0 = 0.21 * pulse;
    tube(R, path(6, (k) => [Math.cos(a) * r0 * (1 - 0.35 * k) - 0.1 * k * p.amp + 0.03 * Math.sin(k * 6 - c + i), Math.sin(a) * r0 * (1 - 0.35 * k) + 0.03 * Math.cos(k * 6 - c + i), U - 0.06 - k * (0.44 + (i % 3) * 0.05)]), (k) => 0.013 - 0.007 * k, i % 2 ? rim : gel('#a0d8ff', 0.75), (_s, k) => (Math.sin(k * 30 + i) > 0.86 || (w > 0.4 && Math.sin(k * 24 - i) > 0.5) ? core : undefined));
  }
  // ruffled arms
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    tube(R, path(8, (k) => [Math.cos(a) * 0.07 - 0.08 * k * p.amp + 0.035 * Math.sin(k * 9 - c + i * 2), Math.sin(a) * 0.07 + 0.03 * Math.cos(k * 8 - c + i), U - 0.03 - k * 0.38]), (k) => 0.05 * (1 - k * 0.75) * (0.72 + 0.28 * Math.sin(k * 26)), mat('#f0b0e0'));
  }
  // bell: upper half of a sphere, scalloped hem, the organs shining through
  const organs = inside(R, [{ a: [0, 0, U + 0.05], r: 0.05, m: w > 0.2 ? hot : core }, { a: [0, -0.05, U + 0.04], b: [0, 0.05, U + 0.04], r: 0.085, m: gel('#f070c8', 0.92) }]);
  R.sphere(0, 0, U, 0.27 * pulse, bell, (s) => {
    if (s.u < U - 0.05 + 0.02 * Math.sin(Math.atan2(s.r, s.f) * 10)) return null;
    if (s.u < U - 0.012) return rim;
    const o = organs(s);
    if (o) return o;
    return Math.abs(Math.sin(Math.atan2(s.r, s.f) * 5)) < 0.13 && s.nu < 0.86 ? rim : s.nu > 0.9 ? rim : undefined;
  });
  for (let i = 0; i < 8; i++) R.dot(Math.cos((i / 8) * TAU) * 0.25 * pulse, Math.sin((i / 8) * TAU) * 0.25 * pulse, U - 0.03, core, 2, 2, 5, Math.cos((i / 8) * TAU), Math.sin((i / 8) * TAU), 0, 1.6);
  if (w > 0.3) for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + w * 3;
    R.capsule(Math.cos(a) * 0.3, Math.sin(a) * 0.3, U - 0.05, Math.cos(a + 0.2) * 0.4, Math.sin(a + 0.2) * 0.4, U + 0.04 * (i % 2 ? 1 : -1), 0.008, 0.004, hot);
  }
  R.mark('head', 0, 0, U + 0.35);
  R.mark('hit', 0.2, 0, U);
}

/** Puffer: round, pouting, harmless until it swells (wind-up) and the spines stand out. */
function spinePuffer(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.2, 0.04);
  const r = 0.235 + w * 0.08;
  const U = 0.28 + w * 0.05;
  const skin = mat('#e8bc4a');
  const brown = mat('#8a5a2a');
  const belly = mat('#fff4dc');
  R.sphere(0, 0, U, r, skin, (s) => (s.nu < -0.15 ? belly : s.nu > 0.35 && noise(s.nf, s.nr, s.nu, 5) < 0.42 ? brown : undefined));
  const sp = w > 0.05 ? 0.12 + w * 0.06 : 0.07;
  for (let i = 0; i < 30; i++) {
    const z = 1 - (2 * (i + 0.5)) / 30;
    const a = i * 2.39996;
    const q = Math.sqrt(1 - z * z);
    const n: V3 = [Math.cos(a) * q, Math.sin(a) * q, z];
    if (n[0] > 0.8) continue;
    const d = norm([n[0] - (1 - w) * 0.7, n[1], n[2]]);
    const b: V3 = [n[0] * r * 0.96, n[1] * r * 0.96, U + n[2] * r * 0.96];
    R.capsule(...b, ...add(b, mul(d, sp)), 0.016, 0.002, n[2] < -0.15 ? belly : brown);
  }
  const t: V3 = [-r - 0.02, 0, U];
  sheet(R, t, norm([-1, 0.5 * Math.sin(c), 0]), [0, 0, 1], [[-0.03, 0.03], [0.14, 0.1], [0.12, 0], [0.14, -0.1], [-0.03, -0.03]], mat('#e08a3a'), (s) => (Math.abs(Math.sin(s.v * 70)) < 0.3 ? brown : undefined));
  for (const s of [-1, 1]) sheet(R, [0.02, s * r * 0.95, U - 0.03], norm([-0.5, s, 0.2 + 0.7 * Math.sin(c * 2)]), [0, 0, 1], [[0, 0.03], [0.11, 0.07], [0.14, 0], [0.11, -0.07], [0, -0.03]], mat('#e08a3a'), (q) => (Math.abs(Math.sin(q.v * 80)) < 0.3 ? brown : undefined));
  sheet(R, [-r * 0.55, 0, U + r * 0.8], [-1, 0, 0], [0, 0, 1], [[-0.05, 0], [0.02, 0.1], [0.1, 0.07], [0.07, -0.02]], mat('#e08a3a'));
  // big eyes, small round lips
  for (const s of [-1, 1]) {
    const e: V3 = [r * 0.72, s * r * 0.58, U + r * 0.36];
    R.sphere(...e, 0.066, belly, (q) => (Math.hypot(q.nf - 0.72, q.nr - s * 0.5) < 0.52 ? (q.nu > 0.4 ? belly : INK) : undefined));
    if (w > 0.2) R.capsule(e[0] + 0.02, e[1] - s * 0.045, e[2] + 0.028, e[0], e[1] + s * 0.05, e[2] + 0.062, 0.016, 0.014, brown);
  }
  R.capsule(r * 0.97, -0.022, U - r * 0.12, r * 0.97, 0.022, U - r * 0.12, 0.028, 0.028, mat('#e8908a'));
  R.dot(r + 0.03, 0, U - r * 0.12, INK, 2, 1, 5, 1, 0, 0);
  R.mark('head', 0, 0, U + r + 0.14);
  R.mark('hit', r, 0, U);
}

// ---------------------------------------------------------------- gel, crystal, plants

/** Walking sap: amber gel body over a wooden core, twig antlers, drips that never let go. */
function sapElemental(R: Raster, p: MPose): void {
  const w = p.wind;
  const sw = p.sw * p.amp;
  const amber = gel('#d07818', 0.96);
  const lite = gel('#ffc048', 0.96);
  const bark = mat('#5a3a22');
  const glow = em('#ffc04a');
  const b = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  const deep = gel('#7a3c10', 0.96);
  // core of roots and the glowing heart, seen through the sap
  const core = inside(R, [
    { a: [0.03, 0, 0.55 + b], r: 0.05, m: glow },
    { a: [0.03, 0, 0.55 + b], r: 0.078, m: lite },
    { a: [-0.02, 0.05, 0.08], b: [0, -0.04, 0.34 + b], r: 0.035, m: deep },
    { a: [0, -0.04, 0.34 + b], b: [0.03, 0.02, 0.72 + b], r: 0.03, m: deep },
    { a: [0, -0.02, 0.4 + b], b: [0, 0.13, 0.18], r: 0.018, m: deep },
  ]);
  const drip = (s: Sample) => (s.nu > 0.62 ? lite : Math.sin(s.r * 50 + s.f * 30) > 0.9 ? lite : undefined);
  const body = (s: Sample) => core(s) ?? drip(s);
  R.glowAt(0.03, 0, 0.55 + b, 9, glow);
  R.capsule(-0.02, 0, 0.04, 0, 0, 0.26 + b, 0.25, 0.17, amber, (s) => (s.u < 0.005 ? null : body(s)));
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.3;
    R.sphere(Math.cos(a) * 0.23 - sw * 0.04, Math.sin(a) * 0.23, 0.03, 0.05 + (i % 3) * 0.014, amber, drip);
  }
  R.capsule(0, 0, 0.3 + b, 0.03, 0, 0.62 + b, 0.15, 0.185, amber, body, true);
  const h: V3 = [0.06 + w * 0.03, 0, 0.84 + b];
  R.sphere(...h, 0.12, amber, drip);
  R.sphere(h[0] - 0.01, 0, h[2] + 0.01, 0.075, bark);
  for (const s of [-1, 1]) {
    tube(R, curve([[h[0] - 0.02, s * 0.05, h[2] + 0.08], [h[0] - 0.05, s * 0.14, h[2] + 0.19], [h[0] - 0.02, s * 0.17, h[2] + 0.31]], 3), (k) => 0.024 - 0.015 * k, bark);
    R.capsule(h[0] - 0.045, s * 0.13, h[2] + 0.18, h[0] + 0.03, s * 0.21, h[2] + 0.24, 0.014, 0.006, bark);
    for (const [f, r, u] of [[0.03, 0.21, 0.24], [-0.02, 0.17, 0.32], [-0.06, 0.12, 0.2]] as const) sheet(R, [h[0] + f, s * r, h[2] + u], norm([0.3, s, 0.4]), norm([0.6, -s * 0.2, 0.5]), [[0, 0], [0.04, 0.03], [0.09, 0], [0.04, -0.03]], mat('#7ab04a'));
    const sh: V3 = [0.02, s * 0.19, 0.66 + b];
    const hd: V3 = lerpV([0.18 - s * sw * 0.06, s * 0.27, 0.32], [0.22, s * 0.22, 1.02], w);
    tube(R, curve([sh, lerpV([0.06, s * 0.31, 0.5], [0.08, s * 0.33, 0.8], w), hd], 4), (k) => 0.075 - 0.02 * Math.sin(k * 3) + 0.03 * k * k, amber, drip);
    R.sphere(...hd, 0.09, amber, drip);
    for (let i = 0; i < 2; i++) {
      const y = hd[1] + (i ? 0.05 : -0.03);
      R.capsule(hd[0], y, hd[2] - 0.06, hd[0], y, hd[2] - 0.15 - i * 0.05 - 0.02 * osc(p, 1, i), 0.026, 0.017, amber, undefined, true);
    }
  }
  stare(R, [h[0], 0, h[2] - 0.005], 0.125, em('#fff0b0'), { spread: 0.4, w: 2, h: 2, glow: 2 });
  R.mark('head', h[0], 0, h[2] + 0.36);
  R.mark('hit', 0.24, 0.25, 0.4);
}

/** Fungus giant: small head sunk under a back full of glowing shelves, fists like stumps. */
function sporeBrute(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#7a9098');
  const dark = mat('#4a5e6a');
  const cap = mat('#3e6a86');
  const gill = em('#8affd0');
  const pale = mat('#d8e8dc');
  const fx = (s: Sample) => (noise(s.f, s.r, s.u, 20) < 0.13 ? dark : s.nf > 0.4 && s.u < 0.6 && s.u > 0.35 ? pale : undefined);
  const o = folk(R, p, {
    skin, legs: dark, boot: dark, top: skin, sleeve: skin, glove: dark, leg: 0.32, sh: 1.6, body: 1.75, limb: 1.65, headR: 0.1, stoop: 0.2, arm: 1.3,
    topFx: fx, sleeveFx: (s) => (noise(s.f, s.r, s.u, 20) < 0.13 ? dark : undefined),
    skirt: { len: 0.08, flare: 0.2, m: mat('#6a5a3a'), ragged: true },
    hands: [lerpV([0.22, -0.32, -0.38], [0.12, -0.3, 0.42], w), lerpV([0.22, 0.32, -0.38], [0.12, 0.3, 0.42], w)],
  });
  for (const hd of [o.hl, o.hr]) R.sphere(...hd, 0.115, dark, (s) => (s.nu > 0.4 ? skin : noise(s.f, s.r, s.u, 26) < 0.12 ? gill : undefined));
  const h = o.head;
  // hump of caps
  const caps: [number, number, number, number][] = [[-0.12, 0, 0.98, 0.27], [-0.2, -0.24, 0.8, 0.17], [-0.2, 0.25, 0.84, 0.19], [-0.3, 0.03, 0.72, 0.18], [-0.24, -0.1, 0.56, 0.13], [0.02, 0.24, 1.0, 0.1], [0, -0.22, 0.98, 0.11]];
  for (const [f, r, u, q] of caps) {
    const uu = u + p.breath - w * 0.04;
    R.capsule(f + 0.05, r * 0.8, uu - q * 0.7, f, r, uu, q * 0.3, q * 0.34, pale);
    R.sphere(f, r, uu - q * 0.18, q, cap, (s) => {
      if (s.nu < -0.02) return null;
      if (s.nu < 0.17) return gill;
      return noise(s.nf, s.nr, s.nu, 4.5) < 0.2 ? pale : s.nu > 0.8 ? mat('#5a8aa4') : undefined;
    });
    R.sphere(f, r, uu - q * 0.18, q * 0.93, mat('#2e4e62'), (s) => (s.nu > 0 || s.nu < -0.24 ? null : Math.sin(Math.atan2(s.nr, s.nf) * 16) > 0 ? gill : undefined), true);
    R.glowAt(f + q * 0.4, r, uu - q * 0.2, 3 + q * 16, gill);
  }
  R.capsule(h[0] + 0.04, 0, h[2] - 0.08, h[0] + 0.09, 0, h[2] - 0.1, 0.075, 0.06, skin, (s) => (s.nf > 0.5 && s.nu < 0.05 && s.nu > -0.25 ? INK : undefined));
  for (const s of [-1, 1]) R.capsule(h[0] + 0.13, s * 0.045, h[2] - 0.13, h[0] + 0.15, s * 0.055, h[2] - 0.05, 0.016, 0.005, IVORY);
  stare(R, h, 0.1, gill, { spread: 0.45, w: 2, h: 1, glow: 2 });
  if (w > 0.3) motes(R, p, [0, 0, 1.0], 0.38, 9, gill, { h: 0.2, px: 2, glow: 2 });
  R.mark('head', h[0], 0, 1.3);
  R.mark('hit', ...o.hr);
}

const PRISM = ['#c8a0f8', '#a8c0ff', '#f0a8e0', '#b0f0f0', '#d0b8ff', '#ffc8d8'].map((c) => mat(c, { shiny: true, alpha: 0.93 }));
/** Wild slime with swallowed crystals: flat facets instead of a round jelly, every facet another colour of the rainbow. */
function prismSlime(R: Raster, p: MPose): void {
  const w = p.wind;
  const hop = p.amp * Math.max(0, Math.sin(p.e * TAU));
  const dead = p.anim === 'death' ? p.e : 0;
  const sy = (1 + hop * 0.16 - w * 0.3 + 0.05 * osc(p)) * (1 - 0.7 * dead);
  const sx = 1 / Math.sqrt(Math.max(0.35, sy));
  R.offU += hop * 0.14;
  const T = 0.5 * sy;
  // swallowed crystals
  for (const [f, r, d, l, m] of [[0.03, -0.09, [0.1, -0.3, 1], 0.2, '#f0e0ff'], [-0.05, 0.08, [-0.2, 0.3, 1], 0.24, '#d0f0ff'], [0.09, 0.07, [0.5, 0.2, 0.8], 0.14, '#ffe0f0']] as const) crystal(R, [f * sx, r * sx, 0.08], d as V3, l * sy, 0.042, mat(m, { shiny: true }));
  R.sphere(0, 0, T * 0.42, 0.05, em('#ffffff'));
  R.glowAt(0, 0, T * 0.45, 12, em('#e0a0ff'));
  const N = 8;
  const rows: [number, number][] = [[0.27, 0.0], [0.33, 0.14], [0.25, 0.34], [0.12, 0.47]];
  const pt = (j: number, i: number): V3 => {
    const [r, u] = rows[j]!;
    const a = ((i + (j % 2) * 0.5) / N) * TAU;
    const wob = 1 + 0.04 * osc(p, 1, i + j);
    return [Math.cos(a) * r * sx * wob, Math.sin(a) * r * sx * wob, u * sy];
  };
  R.newPart();
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < N; i++) {
      const a = pt(j, i);
      const b = pt(j, i + 1);
      const c = pt(j + 1, j % 2 ? i + 1 : i);
      const d = pt(j + 1, j % 2 ? i + 2 : i + 1);
      const e = pt(j + 1, j % 2 ? i : i - 1);
      void d;
      R.tri(...a, ...b, ...c, PRISM[(i + j * 2) % 6]!);
      R.tri(...a, ...c, ...(j % 2 ? pt(j + 1, i) : e), PRISM[(i + j * 2 + 3) % 6]!);
    }
  const top: V3 = [0, 0, 0.52 * sy];
  for (let i = 0; i < N; i++) R.tri(...pt(3, i), ...pt(3, i + 1), ...top, PRISM[i % 6]!);
  for (const [f, r, d, l] of [[-0.12, 0.1, [-0.5, 0.4, 0.9], 0.2], [-0.05, -0.16, [-0.2, -0.7, 0.8], 0.16], [-0.18, -0.03, [-0.9, 0, 0.7], 0.15]] as const) crystal(R, [f * sx, r * sx, T * 0.7], d as V3, l, 0.04, mat('#e8f8ff', { shiny: true }));
  for (const s of [-1, 1]) R.dot(0.31 * sx, s * 0.09, T * 0.5, INK, 3, 4, 14, 1, s * 0.25, 0);
  for (const s of [-1, 1]) R.dot(0.32 * sx, s * 0.085, T * 0.5 + 0.03, IVORY, 1, 1, 16, 1, s * 0.25, 0);
  R.dot(0.33 * sx, 0, T * 0.5 - 0.075, INK, w > 0.3 ? 4 : 3, w > 0.3 ? 3 : 1, 16, 1, 0, 0);
  R.mark('head', 0, 0, T + 0.24);
  R.mark('hit', 0.3 * sx, 0, T * 0.5);
}

/** Crystal golem: long shards standing apart, held together by light; the chest prism fires the beam. */
function shardGolem(R: Raster, p: MPose): void {
  const w = p.wind;
  const sw = p.sw * p.amp;
  const m1 = mat('#8a9ae8', { shiny: true });
  const m2 = mat('#b8a0f0', { shiny: true });
  const m3 = mat('#ffe0ff', { shiny: true });
  const core = em('#d8b8ff');
  const hot = em('#ffffff');
  const b = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  for (const s of [-1, 1]) {
    const k = s < 0 ? sw : -sw;
    const lift = Math.max(0, s < 0 ? p.cw : -p.cw) * 0.05 * p.amp;
    crystal(R, [k * 0.07, s * 0.14, 0.42 + b], [k * 0.3 + 0.05, s * 0.15, -1], 0.2, 0.075, m2);
    crystal(R, [k * 0.13, s * 0.17, 0.27 + lift], [0.1, 0, -1], 0.26, 0.095, m1, 5, 0.75);
    R.sphere(k * 0.1, s * 0.155, 0.25 + lift, 0.034, core);
  }
  crystal(R, [0.02, 0, 0.66 + b], [0, 0, -1], 0.3, 0.13, m1, 6, 0.4);
  const ch: V3 = [0.05, 0, 0.72 + b];
  crystal(R, [0, 0, 0.55 + b], [0.12, 0, 1], 0.42, 0.21, m2, 6, 0.55);
  // chest prism
  crystal(R, [0.14, 0, 0.72 + b], [1, 0, 0.1], 0.15 + w * 0.05, 0.075, hot, 4, 0.3);
  R.glowAt(0.24, 0, 0.73 + b, 10 + w * 16, core);
  for (const s of [-1, 1]) {
    crystal(R, [-0.06, s * 0.12, 0.78 + b], [-0.45, s * 0.75, 0.9], 0.42, 0.08, m1);
    crystal(R, [-0.1, s * 0.05, 0.8 + b], [-0.6, s * 0.2, 1], 0.36, 0.065, m3);
    const sh: V3 = [0.02, s * 0.3, 0.82 + b];
    crystal(R, sh, [-0.1, s * 0.5, 0.8], 0.17, 0.085, m2);
    const el: V3 = lerpV([0.04, s * 0.38, 0.62 + b], [0.12, s * 0.38, 0.72 + b], w);
    const hd: V3 = lerpV([0.18 - s * sw * 0.07, s * 0.38, 0.3], [0.34, s * 0.26, 0.6 + b], w);
    R.sphere(...lerpV(sh, el, 0.4), 0.04, core);
    crystal(R, lerpV(sh, el, 0.5), add(el, mul(sh, -1)), 0.17, 0.065, m1);
    crystal(R, el, add(hd, mul(el, -1)), 0.34, 0.1, m2, 5, 0.7);
    for (const c of [-1, 1]) crystal(R, add(hd, [0, c * 0.05, 0.02]), add(add(hd, mul(el, -1)), [0.03, c * 0.08, 0]), 0.17, 0.034, m3, 4);
  }
  const h: V3 = [0.12, 0, 1.0 + b];
  crystal(R, [h[0] - 0.05, 0, h[2] - 0.08], [0.25, 0, 1], 0.3, 0.095, m3, 5, 0.4);
  for (const s of [-1, 1]) R.dot(h[0] + 0.09, s * 0.04, h[2] - 0.005, INK, 3, 2, 8, 1, s * 0.3, 0);
  stare(R, [h[0], 0, h[2]], 0.1, em('#c0a0ff'), { spread: 0.38, w: 2, h: 1, glow: 2.4 });
  for (let i = 0; i < 4; i++) {
    const a = cyc(p) * TAU + i * 1.57;
    crystal(R, [ch[0] + Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.62 + 0.06 * Math.sin(a * 2)], [0, 0.2, 1], 0.1, 0.025, m3, 4, 0.5);
  }
  R.mark('head', h[0], 0, h[2] + 0.28);
  R.mark('hit', 0.3, 0, 0.73);
}

// ---------------------------------------------------------------- constructs

/** Forge automaton: barrel body with a slag-dark front plate, open furnace and two chimneys at the back, hammer hand and tongs. */
function forgeConstruct(R: Raster, p: MPose): void {
  const w = p.wind;
  const sw = p.sw * p.amp;
  const iron = mat('#74747e', { shiny: true });
  const dark = mat('#45454f', { shiny: true });
  const brass = mat('#c0883a', { shiny: true });
  const hot = em('#ffb04a');
  const b = p.breath * 0.6 + Math.abs(p.cw) * 0.025 * p.amp;
  for (const s of [-1, 1]) {
    const k = s < 0 ? sw : -sw;
    const lift = Math.max(0, s < 0 ? p.cw : -p.cw) * 0.05 * p.amp;
    R.capsule(0, s * 0.14, 0.36 + b, k * 0.1, s * 0.16, 0.14 + lift, 0.05, 0.05, dark);
    R.sphere(k * 0.05, s * 0.15, 0.25 + lift * 0.5, 0.062, brass);
    box(R, [k * 0.12 + 0.04, s * 0.17, 0.06 + lift], [0.13, 0, 0], [0, 0.085, 0], [0, 0, 0.06], iron, (q) => (Math.abs(q.v) > 0.7 ? dark : undefined));
  }
  const rivet = (s: Sample) => (Math.abs(s.u - 0.47 - b) < 0.024 || Math.abs(s.u - 0.8 - b) < 0.024 ? (Math.sin(Math.atan2(s.r, s.f) * 14) > 0.7 ? brass : dark) : undefined);
  R.capsule(0, 0, 0.5 + b, 0.01, 0, 0.78 + b, 0.24, 0.26, iron, (s) => (s.nf < -0.6 && Math.hypot(s.r, s.u - 0.62 - b) < 0.15 ? (Math.hypot(s.r, s.u - 0.62 - b) < 0.115 ? (Math.abs(Math.sin(s.r * 60)) < 0.3 ? INK : hot) : brass) : rivet(s)));
  R.glowAt(-0.27, 0, 0.62 + b, 11, FIRE);
  if (R.toward < 0.2) for (let i = -1; i <= 1; i++) flame(R, [-0.26, i * 0.06, 0.56 + b], 0.15, 0.04, p, i);
  // front plate with the maker's sign and a grille
  plate(R, [0.27, 0, 0.63 + b], 0.2, 0.2, dark, brass, { fx: (s) => (Math.abs(s.t) < 0.55 && s.v < 0.05 && s.v > -0.6 ? (Math.sin(s.v * 26) > 0.2 ? hot : undefined) : Math.abs(Math.abs(s.t) + s.v - 0.72) < 0.09 ? brass : undefined) });
  R.glowAt(0.3, 0, 0.58 + b, 4 + w * 10, hot);
  for (const s of [-1, 1]) {
    R.capsule(-0.16, s * 0.12, 0.9 + b, -0.19, s * 0.13, 1.2 + b, 0.055, 0.05, dark, (q) => (q.t > 0.84 ? brass : undefined));
    for (let i = 0; i < 3; i++) {
      const e = (cyc(p) + i / 3 + (s > 0 ? 0.15 : 0)) % 1;
      R.sphere(-0.2 - e * 0.12, s * 0.14 + 0.03 * Math.sin(e * 6), 1.27 + b + e * 0.24, 0.03 + e * 0.045, gel('#a8a0a0', 0.55 * (1 - e) + 0.12));
    }
  }
  const h: V3 = [0.13, 0, 1.02 + b];
  box(R, h, [0.095, 0, 0], [0, 0.11, 0], [0, 0, 0.075], iron, (s) => (s.nf > 0.5 && Math.abs(s.v - 0.05) < 0.34 && Math.abs(s.t) < 0.8 ? INK : Math.abs(s.v) > 0.8 ? brass : undefined));
  for (const s of [-1, 1]) R.dot(h[0] + 0.1, s * 0.05, h[2] + 0.005, hot, 2, 2, 5, 1, 0, 0, 2.4);
  // hammer arm and tongs
  const joint = (sh: V3, el: V3, hd: V3) => {
    R.sphere(...sh, 0.1, brass);
    R.capsule(...sh, ...el, 0.055, 0.05, dark);
    R.sphere(...el, 0.064, brass);
    R.capsule(...el, ...hd, 0.075, 0.085, iron, (s) => (Math.abs(s.t - 0.5) < 0.09 ? brass : undefined));
  };
  const hr: V3 = lerpV([0.2, 0.4, 0.36], [0.06, 0.34, 1.22], w);
  joint([0.02, 0.31, 0.8 + b], lerpV([0.0, 0.43, 0.6], [-0.12, 0.44, 0.96], w), hr);
  const hc: V3 = add(hr, lerpV([0.06, 0, -0.08], [0, 0, 0.1], w));
  box(R, hc, [0.16, 0, 0], [0, 0.085, 0], [0, 0, 0.085], dark, (s) => (s.nf !== 0 && Math.abs(s.nf) > 0.5 ? (w > 0.3 ? hot : iron) : Math.abs(s.t) > 0.75 ? brass : undefined));
  const hl: V3 = [0.28 + w * 0.06, -0.37, 0.42 + w * 0.12];
  joint([0.02, -0.31, 0.8 + b], [0.02, -0.43, 0.58 + w * 0.08], hl);
  for (const s of [-1, 1]) tube(R, curve([hl, [hl[0] + 0.09, hl[1] + s * 0.085, hl[2] - 0.01], [hl[0] + 0.21, hl[1] + s * 0.02, hl[2] - 0.02]], 3), (k) => 0.03 - 0.014 * k, dark);
  R.sphere(hl[0] + 0.2, hl[1], hl[2] - 0.02, 0.035, hot);
  R.mark('head', h[0], 0, h[2] + 0.2);
  R.mark('hit', ...hc);
}

/** Four-armed serpent-headed temple statue, one coil of stone for a base, moss in the joints; shields in front. */
function stoneSentinel(R: Raster, p: MPose): void {
  const w = p.wind;
  const stone = mat('#b8a884');
  const dark = mat('#83765c');
  const moss = mat('#5f8a4e');
  const gold = mat('#d8a840', { shiny: true });
  const eye = em('#8aff9a');
  const fx = (s: Sample) => (s.nu > 0.45 && noise(s.f, s.r, s.u, 15) < 0.4 ? moss : noise(s.f, s.r, s.u, 13) < 0.13 ? dark : undefined);
  const b = Math.abs(p.cw) * 0.015 * p.amp;
  const ph = p.sw * 0.2 * p.amp;
  tube(R, path(16, (k) => [Math.cos(k * TAU * 1.15 + ph) * (0.27 + 0.06 * k), Math.sin(k * TAU * 1.15 + ph) * (0.27 + 0.06 * k), 0.12 - 0.05 * k]), (k) => 0.125 * (1 - 0.75 * k * k), stone, (s, k) => (Math.sin(k * 70) > 0.75 ? dark : fx(s)));
  R.capsule(0, 0, 0.12, 0, 0, 0.45 + b, 0.17, 0.12, stone, (s) => (s.nf > 0.4 && Math.sin(s.u * 70) > 0.6 ? dark : fx(s)));
  R.capsule(0, 0, 0.42 + b, 0.02, 0, 0.72 + b, 0.13, 0.17, stone, (s) => (Math.abs(s.u - 0.47 - b) < 0.024 ? gold : s.nf > 0.4 && Math.abs(Math.hypot(s.r, s.u - 0.68 - b) - 0.075) < 0.014 ? gold : fx(s)));
  R.capsule(0.01, -0.17, 0.78 + b, 0.01, 0.17, 0.78 + b, 0.095, 0.095, stone, fx);
  const arm = (sh: V3, el: V3, hd: V3) => {
    R.capsule(...sh, ...el, 0.062, 0.055, stone, fx);
    R.capsule(...el, ...hd, 0.055, 0.048, stone, (s) => (s.t > 0.6 && s.t < 0.8 ? gold : fx(s)));
    R.sphere(...hd, 0.055, dark);
  };
  // lower arms: tower shields; upper arms: two sickle blades
  for (const s of [-1, 1]) {
    const hd: V3 = [0.28, s * (0.15 + w * 0.15), 0.5 + b];
    arm([0.02, s * 0.17, 0.64 + b], [0.08, s * 0.33, 0.5 + b], hd);
    const up: V3 = lerpV([0.14, s * 0.42, 0.7 + b], [-0.02, s * 0.33, 1.16 + b], w);
    arm([0, s * 0.24, 0.8 + b], lerpV([0.02, s * 0.42, 0.72 + b], [-0.06, s * 0.45, 0.94 + b], w), up);
    blade(R, up, lerpV([0.35, s * 0.35, 1], [-0.1, s * 0.1, 1], w), 0.42, 0.036, mat('#c8a050', { shiny: true }), { edge: IVORY, curve: 0.3 * (R.toward >= 0 ? s : -s) });
  }
  for (const s of [-1, 1]) plate(R, [0.35, s * (0.17 + w * 0.15), 0.46 + b], 0.145, 0.27, stone, gold, { yaw: s * 0.35, fx: (q) => (Math.abs(q.t - 0.32 * Math.sin(q.v * 5)) < 0.13 ? moss : noise(q.t, q.v, s, 6) < 0.12 ? dark : undefined) });
  // cobra head with stone hood
  const h: V3 = [0.1, 0, 1.06 + b];
  for (const s of [-1, 1]) sheet(R, [0.0, 0, 0.96 + b], [-0.05, s, 0], [0, 0, 1], [[0, 0.2], [0.12, 0.16], [0.2, 0.02], [0.16, -0.12], [0, -0.16]], stone, (q) => (q.t > 0.15 ? gold : Math.sin(q.v * 70) > 0.55 ? dark : undefined));
  R.capsule(0, 0, 0.84 + b, 0.03, 0, 1.0 + b, 0.075, 0.07, stone, fx);
  R.capsule(...h, h[0] + 0.12, 0, h[2] - 0.02, 0.09, 0.055, stone, (s) => (s.nu > 0.5 ? dark : undefined));
  R.capsule(h[0], 0, h[2] - 0.07, h[0] + 0.11, 0, h[2] - 0.09 - w * 0.03, 0.05, 0.035, dark);
  R.capsule(h[0], -0.06, h[2] + 0.08, h[0], 0.06, h[2] + 0.08, 0.024, 0.024, gold);
  stare(R, h, 0.095, eye, { spread: 0.6, du: 0.02, w: 2, h: 1, glow: 1.6 + w * 2 });
  R.mark('head', h[0], 0, h[2] + 0.18);
  R.mark('hit', 0.36, 0, 0.5);
}

/** Orichalcum guard: porthole helm with a dorsal fin, scale plates, gears bare at the back, trident. */
function tridentAutomaton(R: Raster, p: MPose): void {
  const w = p.wind;
  const br = mat('#c0a04a', { shiny: true });
  const brD = mat('#7a622a', { shiny: true });
  const teal = mat('#3a8a96', { shiny: true });
  const glow = em('#6affe0');
  const o = folk(R, p, {
    skin: brD, legs: br, boot: teal, top: br, sleeve: br, glove: brD, sh: 1.35, body: 1.25, limb: 1.15, headR: 0.1, arm: 1.1, leg: 0.45,
    legFx: (s) => (s.t > 0.85 || s.t < 0.12 ? teal : undefined),
    topFx: (s) => (s.nf > 0.1 ? (Math.sin(s.u * 80) + Math.abs(Math.sin(s.r * 40)) > 1.25 ? brD : undefined) : INK),
    sleeveFx: (s) => (s.t > 0.3 && s.t < 0.45 ? INK : s.t > 0.7 ? teal : undefined),
    skirt: { len: 0.17, flare: 0.17, m: teal, fx: (s) => (Math.abs(Math.sin(Math.atan2(s.r, s.f) * 6)) < 0.18 ? brD : s.u < 0.31 ? br : undefined) },
    hands: [lerpV([0.24, -0.2, -0.14], [0.36, -0.12, -0.06], w), lerpV([0.18, 0.22, -0.12], [-0.12, 0.22, 0.02], w)],
  });
  // gear train on the back
  for (const [r, u, q, k] of [[0.02, 0.62, 0.1, 1], [-0.1, 0.75, 0.065, -1.6], [0.12, 0.76, 0.06, -1.7]] as const) {
    const a = cyc(p) * TAU * 0.25 * k;
    const c: V3 = [-0.15, r, u + p.breath];
    R.disc(c, [0, 1, 0], [0, 0, 1], q, brD, (s) => (s.t < 0.3 ? glow : s.t < 0.42 ? INK : undefined), 14);
    for (let i = 0; i < 8; i++) R.capsule(c[0], c[1] + Math.cos(a + i * 0.785) * q, c[2] + Math.sin(a + i * 0.785) * q, c[0], c[1] + Math.cos(a + i * 0.785) * q * 1.25, c[2] + Math.sin(a + i * 0.785) * q * 1.25, 0.018, 0.014, br, undefined, i > 0);
  }
  R.glowAt(-0.17, 0.02, 0.62, 6, glow);
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.sphere(a[0], a[1] * 1.12, a[2] + 0.01, 0.105, teal, (q) => (q.nu < -0.1 ? null : q.nu < 0.08 ? br : Math.abs(Math.sin(q.nf * 8)) < 0.25 ? brD : undefined));
  }
  const h = o.head;
  R.sphere(h[0], 0, h[2] + 0.02, 0.15, br, (s) => {
    const d = Math.hypot(s.nr, s.nu);
    if (s.nf > 0.4 && d < 0.72) return d < 0.52 ? (Math.abs(s.nu) < 0.13 && d < 0.4 ? glow : INK) : brD;
    return Math.abs(s.nr) > 0.88 ? teal : undefined;
  });
  R.glowAt(h[0] + 0.14, 0, h[2] + 0.02, 7, glow);
  sheet(R, [h[0] - 0.03, 0, h[2] + 0.13], [-1, 0, 0], [0, 0, 1], [[-0.13, 0], [-0.02, 0.15], [0.13, 0.17], [0.2, -0.04], [0.12, -0.1]], teal, (s) => (Math.abs(Math.sin(s.t * 38)) < 0.28 ? br : undefined));
  const d: V3 = lerpV([0.15, -0.05, 1], [1, -0.08, 0.05], w);
  const top = pole(R, o.hr, d, 0.42, 0.6, brD, 0.02);
  const tip = forkHead(R, top, d, 0.2, br);
  R.glowAt(...top, 6 + w * 6, glow);
  R.sphere(...top, 0.03, glow);
  R.mark('head', h[0], 0, h[2] + 0.32);
  R.mark('hit', ...tip);
}

/** Trial engine: a marble eye held in three turning gold rings between four floating tablets; plate in front, bare core behind. */
function trialConstruct(R: Raster, p: MPose): void {
  const w = p.wind;
  const marble = mat('#ece4d0');
  const vein = mat('#c0b8a8');
  const gold = mat('#e8b848', { shiny: true });
  const blue = em('#6ab8f0');
  const light = em('#fff3b0');
  hover(R, p, 0.12, 0.03);
  const c: V3 = [0, 0, 0.6];
  const a = cyc(p) * TAU;
  const t = cyc(p) * (TAU / 4);
  // tablets, closing around the eye while it aims
  for (let i = 0; i < 4; i++) {
    const g = t + (i * TAU) / 4 + 0.785;
    const r = 0.46 - w * 0.08;
    const q: V3 = [Math.cos(g) * r, Math.sin(g) * r, 0.52 + 0.03 * Math.sin(a + i * 1.6)];
    box(R, q, [Math.cos(g) * 0.035, Math.sin(g) * 0.035, 0], [-Math.sin(g) * 0.1, Math.cos(g) * 0.1, 0], [0, 0, 0.21], marble, (s) => (Math.abs(s.t) > 0.8 || Math.abs(s.v) > 0.88 ? gold : Math.abs(Math.sin(s.v * 9)) < 0.3 && Math.abs(s.t) < 0.55 && Math.abs(s.nu) < 0.5 ? blue : noise(s.f, s.r, s.u, 9) < 0.1 ? vein : undefined));
  }
  R.sphere(...c, 0.19, marble, (s) => {
    if (s.nf > 0.25) {
      const d = Math.hypot(s.nr, s.nu);
      if (d < 0.2 + w * 0.12) return light;
      if (d < 0.46) return blue;
      if (d < 0.6) return gold;
    }
    if (s.nf < -0.45) return Math.hypot(s.nr, s.nu) < 0.5 ? light : gold;
    return noise(s.f, s.r, s.u, 15) < 0.14 ? vein : undefined;
  });
  R.glowAt(0.18, 0, 0.6, 9 + w * 16, light);
  R.glowAt(-0.18, 0, 0.6, 6, light);
  const y = 0.5 * Math.sin(a);
  ring(R, c, [Math.cos(y), Math.sin(y), 0], [0, 0, 1], 0.32, 0.026, gold, { n: 26, fx: (q) => (Math.sin(q * 12) > 0.8 ? light : undefined) });
  ring(R, c, [1, 0, 0.35 * Math.cos(a)], [0, 1, 0.35 * Math.sin(a)], 0.38, 0.022, gold, { n: 26, fx: (q) => (Math.sin(q * 8 + a) > 0.85 ? blue : undefined) });
  ring(R, c, norm([0.4, 1, 0.2 * Math.sin(a)]), [0, 0, 1], 0.265, 0.018, GOLD_DARK, { n: 22 });
  // crown rays
  for (let i = -2; i <= 2; i++) R.capsule(-0.02, i * 0.07, 0.93 - Math.abs(i) * 0.035, -0.03, i * 0.11, 1.08 - Math.abs(i) * 0.055, 0.017, 0.004, gold);
  crystal(R, [0, 0, 0.2], [0, 0, -1], 0.2, 0.07, marble, 6, 0.3);
  ring(R, [0, 0, 0.19], [1, 0, 0], [0, 1, 0], 0.08, 0.017, gold, { n: 14 });
  R.mark('head', 0, 0, 1.14);
  R.mark('hit', 0.22, 0, 0.6);
}

/** Heap of the unclaimed: rib cage full of soul light, a yoke of skulls, arms of bundled long bones. */
function boneColossus(R: Raster, p: MPose): void {
  const w = p.wind;
  const sw = p.sw * p.amp;
  const soul = em('#8affc8');
  const b = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  const bone = (a: V3, c: V3, r: number, m: Mat = BONE) => {
    R.capsule(...a, ...c, r, r * 0.85, m, (s) => (Math.abs(s.nr) < 0.12 && s.t > 0.2 && s.t < 0.8 ? BONE_DARK : undefined));
    R.sphere(...a, r * 1.45, m);
    R.sphere(...c, r * 1.35, m);
  };
  const bundle = (a: V3, c: V3, r: number) => {
    const d = add(c, mul(a, -1));
    const sd = norm([-d[1], d[0], 0.01]);
    for (const [k, m] of [[-1, BONE_DARK], [1, BONE], [0, BONE]] as const) bone(add(a, mul(sd, k * r)), add(c, mul(sd, k * r * 0.8)), r * 0.72, m);
    const mid = lerpV(a, c, 0.5);
    R.capsule(...add(mid, mul(sd, -r * 1.5)), ...add(mid, mul(sd, r * 1.5)), r * 0.65, r * 0.65, mat('#5a4a3a'));
  };
  for (const s of [-1, 1]) {
    const k = s < 0 ? sw : -sw;
    const lift = Math.max(0, s < 0 ? p.cw : -p.cw) * 0.05 * p.amp;
    bundle([0, s * 0.12, 0.42 + b], [k * 0.13 + 0.02, s * 0.17, 0.09 + lift], 0.042);
    for (const c of [-1, 0, 1]) R.capsule(k * 0.13 + 0.03, s * 0.17, 0.05 + lift, k * 0.13 + 0.16, s * 0.17 + c * 0.05, 0.03 + lift, 0.03, 0.018, BONE, undefined, c > -1);
  }
  R.capsule(-0.02, -0.12, 0.45 + b, -0.02, 0.12, 0.45 + b, 0.08, 0.08, BONE, (s) => (noise(s.f, s.r, s.u, 18) < 0.25 ? BONE_DARK : undefined));
  tube(R, curve([[-0.06, 0, 0.45 + b], [-0.12, 0, 0.7 + b], [-0.02, 0, 0.96 + b]], 5), () => 0.05, BONE, (_s, k) => (Math.sin(k * 45) > 0.3 ? BONE_DARK : undefined));
  R.sphere(0.02, 0, 0.72 + b, 0.1, soul, (s) => (noise(s.f + cyc(p), s.r, s.u, 16) < 0.3 ? em('#e8fff4') : undefined));
  R.glowAt(0.02, 0, 0.72 + b, 20, soul);
  for (let i = 0; i < 5; i++) {
    const u = 0.55 + i * 0.085 + b;
    const q = 0.17 + 0.05 * Math.sin((i / 4) * 2.6);
    for (const s of [-1, 1]) tube(R, path(6, (k) => [-0.12 + 0.3 * Math.sin(k * 2.3), s * q * Math.sin(k * Math.PI * 0.86 + 0.18), u - k * 0.05]), (k) => 0.027 - 0.008 * k, i % 2 ? BONE : BONE_DARK);
  }
  // yoke of skulls
  bone([0, -0.34, 0.98 + b], [0, 0.34, 0.98 + b], 0.05);
  for (const [f, r, u, q] of [[0.03, -0.36, 1.04, 0.095], [0.03, 0.36, 1.06, 0.1], [-0.08, -0.17, 1.12, 0.08], [-0.08, 0.19, 1.13, 0.075]] as const) skull(R, [f, r, u + b], q, null);
  const h: V3 = [0.14, 0, 1.1 + b - w * 0.03];
  skull(R, h, 0.135, soul, w);
  horns(R, h, 0.12, BONE_DARK, 0.24, { out: 0.9, back: 0, curl: 0.3, r: 0.034 });
  for (const s of [-1, 1]) {
    const sh: V3 = [0, s * 0.36, 0.95 + b];
    const el: V3 = lerpV([0.0, s * 0.5, 0.64], [-0.1, s * 0.47, 1.16], w);
    const hd: V3 = lerpV([0.18 - s * sw * 0.07, s * 0.46, 0.3], [0.1, s * 0.3, 1.46], w);
    bundle(sh, el, 0.036);
    bundle(el, hd, 0.044);
    R.sphere(...hd, 0.085, BONE_DARK);
    const dn = w > 0.4 ? 1 : -1;
    for (let c = -1; c <= 1; c++) tube(R, [add(hd, [0.03, c * 0.06, 0]), add(hd, [0.13, c * 0.08, dn * 0.03]), add(hd, [0.19, c * 0.07, -0.08])], (k) => 0.028 - 0.018 * k, BONE);
  }
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', 0.2, 0.42, 0.35);
}

// ---------------------------------------------------------------- flyers

/** Ice-clear bat: shard wings on thin bones, sonar rings before the shriek. */
function crystalBat(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.72, 0.05);
  const fl = p.anim === 'death' ? -0.4 : Math.sin(c) * 0.8;
  const body = mat('#4a5a9a');
  const ice = mat('#7ac8f0', { shiny: true, alpha: 0.95 });
  const ice2 = mat('#d8f4ff', { shiny: true, alpha: 0.97 });
  const glow = em('#8fe8ff');
  R.capsule(-0.09, 0, 0, 0.03, 0, 0.02, 0.09, 0.115, body, (s) => (s.nu < -0.3 ? ice2 : undefined));
  for (const s of [-1, 1]) {
    const root: V3 = [0.0, s * 0.06, 0.05];
    const wr: V3 = [0.1, s * 0.3, 0.14 + fl * 0.16];
    const tip: V3 = [-0.08, s * 0.68, 0 + fl * 0.36];
    // each wing: four long shards hung from the arm
    const pts: V3[] = [tip, [-0.24, s * 0.58, -0.2 + fl * 0.24], [-0.26, s * 0.38, -0.27 + fl * 0.12], [-0.22, s * 0.17, -0.22 + fl * 0.02]];
    const from: V3[] = [wr, lerpV(wr, tip, 0.45), lerpV(root, wr, 0.95), lerpV(root, wr, 0.4)];
    for (let i = 0; i < 4; i++) {
      const a = from[i]!;
      const e = pts[i]!;
      const sd: V3 = [0.05, s * 0.075, 0.03];
      R.newPart();
      const m1 = add(lerpV(a, e, 0.4), sd);
      const m2 = add(lerpV(a, e, 0.4), mul(sd, -1));
      R.tri(...a, ...m1, ...e, ice);
      R.tri(...a, ...m2, ...e, ice2);
    }
    R.capsule(...root, ...wr, 0.018, 0.014, body);
    R.capsule(...wr, ...tip, 0.014, 0.006, body, undefined, true);
    crystal(R, wr, [0.6, 0, 0.8], 0.09, 0.016, ice2, 4);
  }
  const h: V3 = [0.15, 0, 0.1];
  R.sphere(...h, 0.1, body);
  R.capsule(h[0] + 0.04, 0, h[2] - 0.02, h[0] + 0.08, 0, h[2] - 0.025, 0.042, 0.03, ice2);
  for (const s of [-1, 1]) {
    crystal(R, [h[0] - 0.01, s * 0.05, h[2] + 0.05], [-0.25, s * 0.5, 1], 0.24, 0.05, ice, 4, 0.4);
    R.capsule(h[0] + 0.085, s * 0.018, h[2] - 0.04, h[0] + 0.09, s * 0.018, h[2] - 0.085, 0.009, 0.002, IVORY);
  }
  for (const f of [-0.02, -0.08]) crystal(R, [f, 0, 0.08], [-0.6, 0, 1], 0.12, 0.024, ice2, 4);
  stare(R, h, 0.102, glow, { spread: 0.48, du: 0.015, w: 2, h: 2, glow: 2 });
  if (w > 0.2) {
    for (const q of [0.12, 0.2]) ring(R, [h[0] + 0.12 + q, 0, h[2] - 0.02], [0, 1, 0], [0, 0, 1], q * w, 0.008, glow, { n: 14 });
    R.glowAt(h[0] + 0.12, 0, h[2], 8 * w, glow);
  }
  R.mark('head', 0, 0, 0.32);
  R.mark('hit', h[0] + 0.08, 0, h[2]);
}

/** Blood bat: swollen red belly, ragged wide wings, ears as big as its head, needle fangs. */
function bloodBat(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.75, 0.05);
  const fl = p.anim === 'death' ? -0.5 : 0.25 + 0.95 * Math.sin(c);
  const fur = mat('#a03444');
  const dark = mat('#5a1c2a');
  const red = mat('#d8303a', { shiny: true });
  R.sphere(-0.05, 0, -0.04, 0.115, red, (s) => (s.nu > 0.2 ? fur : Math.abs(Math.sin(s.nr * 7)) < 0.12 ? dark : undefined));
  R.sphere(0.02, 0, 0.05, 0.1, fur, (s) => (s.nf > 0.4 && s.nu < 0.1 ? mat('#e8b0a8') : noise(s.f, s.r, s.u, 40) < 0.2 ? dark : undefined));
  for (const s of [-1, 1]) skinWing(R, [-0.02, s * 0.07, 0.06], s, 0.58, 0.1 + fl * 0.75, dark, mat('#8a2636'), { back: 0.5, tall: 0.95, torn: true, vein: red });
  const h: V3 = [0.12, 0, 0.12];
  R.sphere(...h, 0.09, fur);
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(h[0] - 0.01, s * 0.02, h[2] + 0.07, h[0] + 0.01, s * 0.09, h[2] + 0.02, h[0] - 0.05, s * 0.15, h[2] + 0.28, fur);
    R.tri(h[0] + 0.005, s * 0.035, h[2] + 0.08, h[0] + 0.02, s * 0.08, h[2] + 0.04, h[0] - 0.035, s * 0.13, h[2] + 0.22, mat('#e8a0a0'), undefined, undefined, 1.2);
    R.capsule(h[0] + 0.095, s * 0.022, h[2] - 0.03, h[0] + 0.1, s * 0.024, h[2] - 0.1 - w * 0.02, 0.011, 0.002, IVORY);
    for (const k of [-1, 1]) R.capsule(-0.06, s * 0.05, -0.13, -0.02 + k * 0.03, s * 0.06, -0.2, 0.014, 0.005, dark);
  }
  R.capsule(h[0] + 0.05, 0, h[2] - 0.02, h[0] + 0.09, 0, h[2] - 0.015, 0.045, 0.034, mat('#c8606a'));
  R.dot(h[0] + 0.12, 0, h[2] - 0.0, INK, 2, 1, 4, 1, 0, 0);
  stare(R, h, 0.09, em('#ffd0c0'), { spread: 0.5, du: 0.025, w: 2, h: 1, glow: 1.6 });
  R.mark('head', 0, 0, 0.4);
  R.mark('hit', h[0] + 0.1, 0, h[2] - 0.04);
}

/** Storm harpy: feathered arms, crested helm-like plume, bronze breastplate over a feather coat, hooked talons. */
function stormHarpy(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.4, 0.05);
  const fl = p.anim === 'death' ? -0.2 : 0.42 + 0.6 * Math.sin(c) + w * 0.3;
  const feather = mat('#5f70b0');
  const deep = mat('#36417a');
  const cream = mat('#ece4d4');
  const spark = em('#ffe066');
  const skin = mat('#d8b8a0');
  for (const s of [-1, 1]) featherWing(R, [-0.02, s * 0.11, 0.62], s, 0.86, fl, feather, mat('#8a9ad0'), deep, { n: 10, back: 0.32 });
  // tail fan
  for (let i = -2; i <= 2; i++) R.capsule(-0.12, i * 0.02, 0.3, -0.42, i * 0.1, 0.16 + 0.03 * osc(p), 0.035, 0.022, i % 2 ? deep : feather, (s) => (s.t > 0.8 ? cream : undefined));
  // legs: feather breeches, scaled shins, talons thrown forward to strike
  for (const s of [-1, 1]) {
    const hip: V3 = [-0.02, s * 0.075, 0.33];
    const kn: V3 = lerpV([0.06, s * 0.1, 0.17], [0.16, s * 0.12, 0.28], w);
    const an: V3 = lerpV([-0.04, s * 0.1, 0.0], [0.34, s * 0.13, 0.14], w);
    R.capsule(...hip, ...kn, 0.085, 0.05, cream, (q) => (Math.sin(q.u * 60 + q.r * 40) > 0.6 ? mat('#b8b0c0') : undefined));
    R.capsule(...kn, ...an, 0.03, 0.024, GOLD_DARK);
    for (const [df, dr] of [[0.11, -0.05], [0.12, 0], [0.11, 0.05], [-0.08, 0]] as const) tube(R, [an, add(an, [df * 0.6, dr, -0.015]), add(an, [df, dr * 1.2, -0.075])], (k) => 0.021 - 0.015 * k, INK);
  }
  R.capsule(-0.02, 0, 0.36, 0.05, 0, 0.66, 0.1, 0.105, feather, (s) => (s.nf > 0.2 ? (s.u > 0.5 ? mat('#b87a3a', { shiny: true }) : cream) : Math.sin(s.u * 70 + s.r * 50) > 0.6 ? deep : undefined));
  R.capsule(0.05, -0.1, 0.51, 0.05, 0.1, 0.51, 0.04, 0.04, LEATHER);
  const h: V3 = [0.12, 0, 0.88];
  R.capsule(0.05, 0, 0.72, ...h, 0.05, 0.045, skin);
  R.sphere(...h, 0.105, skin, (s) => (s.nf > 0.2 && Math.abs(s.nu - 0.05) < 0.2 ? deep : undefined));
  // crest swept back like flames
  for (let i = 0; i < 9; i++) {
    const a = -1.4 + i * 0.35;
    const o: V3 = [h[0] - 0.03, Math.sin(a) * 0.085, h[2] + 0.05 + Math.cos(a) * 0.045];
    const e = add(o, [-0.17 - 0.05 * Math.cos(a), Math.sin(a) * 0.12, 0.12 * Math.cos(a) + 0.02 * osc(p, 1, i)]);
    R.capsule(...o, ...lerpV(o, e, 0.55), 0.045, 0.04, i % 2 ? feather : deep);
    R.capsule(...lerpV(o, e, 0.55), ...e, 0.04, 0.006, i % 2 ? cream : feather, undefined, true);
  }
  R.capsule(h[0] + 0.09, 0, h[2] - 0.015, h[0] + 0.145, 0, h[2] - 0.05, 0.026, 0.008, GOLD);
  if (w > 0.2) R.dot(h[0] + 0.1, 0, h[2] - 0.065, INK, 3, 2 + Math.round(w), 5, 1, 0, 0);
  stare(R, h, 0.107, spark, { spread: 0.45, du: 0.02, w: 2, h: 1, glow: 2 });
  if (w > 0.3) for (const s of [-1, 1]) {
    const q: V3 = [0.1, s * 0.5, 0.85];
    tube(R, [q, add(q, [0.05, s * 0.05, 0.08]), add(q, [0.02, s * 0.12, 0.03]), add(q, [0.08, s * 0.17, 0.12])], () => 0.01, spark);
    R.glowAt(...q, 6 * w, spark);
  }
  R.mark('head', h[0], 0, h[2] + 0.26);
  R.mark('hit', 0.36, 0, 0.12);
}

export const BEAST_ART: LayerArtSet = {
  canopy_stalker: { top: 0.75, ext: 0.75, half: 0.55, stride: 2.8, icon: '🐆', draw: canopyStalker },
  sap_elemental: { top: 1.2, ext: 0.5, half: 0.42, icon: '🍯', draw: sapElemental },
  cave_crawler: { top: 0.5, ext: 0.85, half: 0.6, stride: 2.4, icon: '🐛', draw: caveCrawler },
  spore_brute: { top: 1.25, ext: 0.7, half: 0.6, icon: '🍄', draw: sporeBrute },
  forge_construct: { top: 1.35, ext: 0.65, half: 0.58, icon: '🤖', draw: forgeConstruct },
  deep_mole: { top: 0.6, ext: 0.65, half: 0.5, icon: '🐀', draw: deepMole },
  prism_slime: { top: 0.7, ext: 0.5, half: 0.42, noFall: true, stride: 2.2, icon: '💎', draw: prismSlime },
  crystal_bat: { top: 0.5, ext: 0.85, half: 0.66, fly: 0.72, loop: 60, noFall: true, icon: '🦇', draw: crystalBat },
  shard_golem: { top: 1.3, ext: 0.65, half: 0.58, icon: '💎', draw: shardGolem },
  temple_cobra: { top: 1.0, ext: 0.55, half: 0.42, icon: '🐍', draw: templeCobra },
  stone_sentinel: { top: 1.3, ext: 0.7, half: 0.56, icon: '🗿', draw: stoneSentinel },
  reef_shark: { top: 0.45, ext: 0.85, half: 0.68, fly: 0.24, loop: 95, noFall: true, icon: '🦈', draw: reefShark },
  jelly_drifter: { top: 0.9, ext: 0.45, half: 0.36, fly: 0.3, loop: 150, noFall: true, icon: '🎐', draw: jellyDrifter },
  spine_puffer: { top: 0.65, ext: 0.5, half: 0.36, fly: 0.2, loop: 130, noFall: true, icon: '🐡', draw: spinePuffer },
  trident_automaton: { top: 1.35, ext: 0.85, half: 0.5, icon: '🔱', draw: tridentAutomaton },
  abyss_eel: { top: 0.95, ext: 0.85, half: 0.6, loop: 110, icon: '🐟', draw: abyssEel },
  storm_harpy: { top: 1.15, ext: 0.95, half: 0.75, fly: 0.4, loop: 75, noFall: true, icon: '🦅', draw: stormHarpy },
  cloud_wyrmling: { top: 0.95, ext: 0.8, half: 0.6, loop: 120, icon: '🐲', draw: cloudWyrmling },
  bone_colossus: { top: 1.5, ext: 0.75, half: 0.62, icon: '💀', draw: boneColossus },
  grave_hound: { top: 0.85, ext: 0.7, half: 0.52, stride: 3.2, icon: '🐕', draw: graveHound },
  blood_bat: { top: 0.5, ext: 0.7, half: 0.58, fly: 0.75, loop: 55, noFall: true, icon: '🦇', draw: bloodBat },
  trial_construct: { top: 1.15, ext: 0.6, half: 0.52, fly: 0.12, loop: 160, noFall: true, icon: '👁️', draw: trialConstruct },
  light_lion: { top: 1.0, ext: 0.75, half: 0.55, stride: 2.8, icon: '🦁', draw: lightLion },
};
