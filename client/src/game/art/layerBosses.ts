/**
 * The fourteen lords of the layer zones (2026-12-23). They stand 2 to 2.7 times as big as the other kinds, so the drawings carry more parts
 * than those of layerBeasts.ts. p.phase is the stage of the fight: from 2 on bodies crack or glow (phased() in layerKit.ts), in 3 each lord
 * shows its last trick (torn wings, burning crown, more masks). Kit: layerKit.ts.
 */
import { legs4 } from './layerBeasts';
import {
  BONE, BONE_DARK, FIRE, FIRE_HOT, GOLD, GOLD_DARK, INK, IRON, IVORY, RUST, STEEL, STEEL_DARK, TAU, WOOD_DARK,
  add, blade, box, cape, chain, coils, crystal, curve, cyc, em, featherWing, flame, folk, gel, horns, hover, ik, inside, lerpV, mat, motes, mul, noise, norm, osc, path, phased, plate, pole, ring, scales, sheet, shell, skinWing, skull, stare, tube,
  type LayerArtSet, type Mat, type MPose, type Raster, type Sample, type V3,
} from './layerKit';

/** Points of a crown round a head: n spikes on a band. */
function crownOf(R: Raster, c: V3, rad: number, h: number, m: Mat, gem: Mat | null, n = 8, tall = 1): void {
  ring(R, c, [1, 0, 0], [0, 1, 0], rad, 0.02, m, { n: 18 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const b: V3 = [c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad, c[2]];
    const l = h * (i % 2 ? 0.62 : 1) * (i === 0 ? tall : 1);
    R.capsule(...b, b[0] + Math.cos(a) * h * 0.18, b[1] + Math.sin(a) * h * 0.18, b[2] + l, 0.024, 0.006, m);
    if (gem && i % 2 === 0) R.dot(b[0] + Math.cos(a) * 0.02, b[1] + Math.sin(a) * 0.02, b[2] + 0.01, gem, 2, 2, 4, Math.cos(a), Math.sin(a), 0, 0.8);
  }
}

// ---------------------------------------------------------------- canopy, roots

const WING_UP: [number, number][] = [[0, 0.02], [0.2, 0.4], [0.5, 0.68], [0.82, 0.78], [1, 0.6], [0.97, 0.3], [0.78, 0.02], [0.42, -0.14], [0, -0.08]];
const WING_LOW: [number, number][] = [[0, 0.04], [0.42, 0.02], [0.68, -0.18], [0.7, -0.42], [0.54, -0.56], [0.47, -0.92], [0.37, -0.6], [0.16, -0.44]];

/** Moth queen: four dusty wings with eye spots, a mantle of fur, feather antennae like a crown. */
function mothQueen(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.22, 0.03);
  const fur = mat('#f0e0b8');
  const furD = mat('#c0a478');
  const body = mat('#6a5a98');
  const wing = mat('#8a7ab8');
  const wingL = mat('#b8a8dc');
  const wingD = mat('#4a3c74');
  const gold = mat('#e8c878');
  const hot = p.phase >= 2 ? em('#ff9ae8') : em('#d0b0ff');
  const beat = 0.5 + 0.5 * Math.sin(c) + w * 0.5;
  const torn = p.phase >= 3;
  for (const s of [-1, 1]) {
    const back = 0.25 + beat * 0.6;
    const ax = norm([-back, s, 0.1 + 0.12 * Math.sin(c)]);
    const eye = (q: Sample, x: number, y: number, r: number): Mat | undefined => {
      const d = Math.hypot(q.t - x, (q.v - y) * 1.1) / r;
      return d < 0.28 ? INK : d < 0.52 ? hot : d < 0.72 ? gold : d < 0.92 ? wingD : undefined;
    };
    sheet(R, [-0.07, s * 0.05, 0.6], mul(ax, 0.62), mul(norm([-0.25, s * 0.1, 1]), 0.62), WING_LOW, wing, (q) => {
      if (torn && Math.sin(q.t * 23 + 1) * Math.sin(q.v * 21 + q.t * 5) > 0.82 && q.t > 0.25) return null;
      return eye(q, 0.46, -0.3, 0.14) ?? (q.v < -0.6 || q.t > 0.6 ? wingD : Math.abs(Math.sin(Math.atan2(q.v - 0.1, q.t) * 11)) < 0.16 ? wingL : undefined);
    }, -0.5);
    sheet(R, [-0.05, s * 0.05, 0.66], mul(ax, 0.86), mul(norm([-0.3, -s * 0.12, 1]), 0.86), WING_UP, wing, (q) => {
      if (torn && Math.sin(q.t * 21) * Math.sin(q.v * 19 + q.t * 6) > 0.8 && q.t > 0.3) return null;
      const rim = Math.hypot(q.t * 0.92, q.v * 0.85 + 0.12);
      const e = eye(q, 0.62, 0.4, 0.2);
      if (e) return e;
      if (rim > 0.98) return Math.sin(Math.atan2(q.v, q.t) * 34) > 0.5 ? gold : wingD;
      if (rim > 0.9) return wingD;
      return Math.abs(Math.sin(Math.atan2(q.v + 0.03, q.t) * 10)) < 0.13 ? wingD : q.t < 0.24 + 0.08 * Math.sin(q.v * 30) ? wingL : undefined;
    }, -0.3);
  }
  // abdomen hanging behind, banded
  tube(R, curve([[-0.02, 0, 0.62], [-0.12, 0, 0.42], [-0.16, 0, 0.2], [-0.08, 0, 0.02 + 0.02 * Math.sin(c)]], 4), (k) => 0.12 + 0.02 * Math.sin(k * 3) - 0.1 * k * k, body, phased(p, hot, (s) => (Math.sin(s.u * 62) > 0.45 ? fur : Math.sin(s.u * 62) > 0.25 ? gold : undefined)));
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const hd: V3 = lerpV([0.13 + i * 0.02, s * (0.1 + i * 0.03), 0.3 - i * 0.1], [0.32 - i * 0.07, s * (0.12 + i * 0.07), 0.62 - i * 0.18], w);
    const [kn, an] = ik([0.04, s * 0.09, 0.62 - i * 0.05], hd, 0.2, 0.2, [0.2, s, 0.2]);
    tube(R, [[0.04, s * 0.09, 0.62 - i * 0.05], kn, an], (k) => 0.028 - 0.016 * k, wingD);
  }
  R.sphere(0, 0, 0.68, 0.15, fur, (s) => (noise(s.f, s.r, s.u, 22) < 0.3 ? furD : undefined));
  // mantle: two rows of fur tufts
  for (let j = 0; j < 2; j++) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + j * 0.26;
    const r = 0.13 + j * 0.02;
    const b: V3 = [Math.cos(a) * r, Math.sin(a) * r * 1.15, 0.78 - j * 0.06];
    R.capsule(...b, b[0] + Math.cos(a) * 0.1, b[1] + Math.sin(a) * 0.12, b[2] - 0.08, 0.05, 0.012, (i + j) % 2 ? fur : IVORY);
  }
  const h: V3 = [0.07, 0, 0.92];
  R.sphere(...h, 0.105, fur, (s) => (s.nu < -0.4 ? furD : undefined));
  for (const s of [-1, 1]) R.sphere(h[0] + 0.05, s * 0.06, h[2] + 0.015, 0.058, mat('#2a1c48', { shiny: true }), (q) => (q.nu > 0.35 && q.nf > 0.2 ? hot : undefined));
  R.capsule(h[0] + 0.1, 0, h[2] - 0.05, h[0] + 0.12, 0, h[2] - 0.11, 0.022, 0.008, furD);
  // feather antennae
  for (const s of [-1, 1]) {
    const q = curve([[h[0] + 0.03, s * 0.04, h[2] + 0.08], [h[0] + 0.06, s * 0.14, h[2] + 0.23], [h[0] - 0.02, s * 0.3, h[2] + 0.33 + 0.015 * Math.sin(c)]], 6);
    tube(R, q, (k) => 0.018 - 0.011 * k, gold);
    for (let i = 2; i < q.length; i++) for (const e of [-1, 1]) {
      const l = 0.085 * Math.sin((i / q.length) * Math.PI * 0.95 + 0.25);
      R.capsule(...q[i]!, q[i]![0] + 0.02, q[i]![1] + s * l * (e > 0 ? 0.9 : -0.1), q[i]![2] + l * (e > 0 ? -0.5 : 1), 0.012, 0.005, e > 0 ? gold : fur, undefined, true);
    }
  }
  ring(R, [h[0] - 0.01, 0, h[2] + 0.075], [1, 0, 0.2], [0, 1, 0], 0.075, 0.015, GOLD, { n: 14 });
  crystal(R, [h[0] + 0.075, 0, h[2] + 0.08], [0.2, 0, 1], 0.11, 0.026, hot, 4);
  motes(R, p, [0, 0, 0.5], 0.62, 8 + p.phase * 3, em('#ffe8c0'), { h: 0.35, px: 2, glow: 1.6 });
  if (w > 0.2) R.glowAt(0.05, 0, 0.75, 22 * w, hot);
  R.mark('head', h[0], 0, h[2] + 0.4);
  R.mark('hit', 0.3, 0, 0.55);
}

/** Root gnawer: naked mole rat the size of a cart, orange incisors, a crown of roots grown into the skull. */
function rootgnawer(R: Raster, p: MPose): void {
  const w = p.wind;
  const hide = mat('#a87a68');
  const fold = mat('#6e463c');
  const fur = mat('#5a4036');
  const pink = mat('#e0a898');
  const root = mat('#6a4a30');
  const rootL = mat('#94704a');
  const tooth = mat('#f0a848', { shiny: true });
  const glow = em('#ff9a6a');
  const b = p.breath + Math.abs(p.cw) * 0.025 * p.amp;
  const rear = w * 0.12;
  legs4(R, p, { u: 0.34, f: 0.26, b: -0.27, w: 0.19, r: 0.055, m: hide, paw: pink, fat: 1.4 });
  // digging claws on the front paws
  for (const s of [-1, 1]) {
    const k = (s < 0 ? p.sw : -p.sw) * p.amp;
    for (const c of [-1, 0, 1]) tube(R, [[0.33 + k * 0.15, s * 0.21 + c * 0.05, 0.06], [0.43 + k * 0.15, s * 0.22 + c * 0.06, 0.08 + w * 0.06], [0.5 + k * 0.15, s * 0.22 + c * 0.065, 0.02 + w * 0.05]], (q) => 0.03 - 0.022 * q, IVORY);
  }
  const wr = (s: Sample): Mat | undefined => {
    if (s.nu > 0.45 && noise(s.f, s.r, s.u, 9) < 0.45) return fur;
    if (Math.sin(s.f * 48 + Math.sin(s.r * 9) * 1.2) > 0.86 && s.nu > -0.5) return fold;
    return s.nu < -0.35 ? pink : undefined;
  };
  tube(R, curve([[-0.36, 0, 0.36 + b], [-0.1, 0, 0.43 + b], [0.16, 0, 0.45 + b + rear * 0.5], [0.34, 0, 0.47 + b + rear]], 4), (k) => 0.2 + 0.09 * Math.sin(k * Math.PI) + 0.01 * k, hide, phased(p, glow, wr));
  tube(R, curve([[-0.5, 0, 0.32 + b], [-0.68, 0.05 * osc(p), 0.18], [-0.86, 0.14 * osc(p, 1, 0.6), 0.1], [-1.0, 0.2 * osc(p, 1, 1.1), 0.18]], 4), (k) => 0.055 - 0.045 * k, pink, (_s, k) => (Math.sin(k * 60) > 0.4 ? hide : undefined));
  // roots grown through the back, with a few leaves still alive
  for (const [f, r, a, l] of [[-0.24, -0.1, -0.5, 0.24], [-0.14, 0.12, 0.6, 0.3], [0.02, -0.12, -0.7, 0.32], [0.1, 0.08, 0.4, 0.26], [-0.32, 0.05, 0.2, 0.2]] as const) {
    const o: V3 = [f, r, 0.62 + b];
    const m: V3 = add(o, [-0.06, a * 0.12, l * 0.6]);
    const e: V3 = add(m, [-0.12, a * 0.2, l * 0.35]);
    tube(R, curve([o, m, e], 3), (k) => 0.035 - 0.024 * k, root, (s) => (s.nu > 0.3 ? rootL : undefined));
    R.capsule(...m, m[0] + 0.07, m[1] - a * 0.12, m[2] + 0.11, 0.018, 0.006, root);
    sheet(R, e, norm([-0.4, a, 0.5]), norm([0.5, 0.2, 0.6]), [[0, 0], [0.06, 0.045], [0.13, 0], [0.06, -0.045]], mat('#7ab04a'));
  }
  const h: V3 = [0.53 + w * 0.04, 0, 0.55 + b + rear * 1.3];
  R.sphere(...h, 0.19, hide, wr);
  R.capsule(h[0] + 0.04, 0, h[2] - 0.02, h[0] + 0.22, 0, h[2] - 0.05, 0.155, 0.1, hide, (s) => (s.nu < -0.3 ? pink : Math.sin(s.f * 60) > 0.8 && s.nu > 0 ? fold : undefined), true);
  R.sphere(h[0] + 0.32, 0, h[2] - 0.02, 0.05, pink);
  // jaw and the four gnawing teeth
  const jaw = 0.05 + w * 0.09;
  R.capsule(h[0] + 0.02, 0, h[2] - 0.14 - jaw * 0.4, h[0] + 0.17, 0, h[2] - 0.16 - jaw, 0.09, 0.06, fold);
  for (const s of [-1, 1]) {
    tube(R, [[h[0] + 0.25, s * 0.035, h[2] - 0.1], [h[0] + 0.32, s * 0.035, h[2] - 0.17], [h[0] + 0.31, s * 0.032, h[2] - 0.27]], (k) => 0.036 - 0.012 * k, tooth, (q) => (q.u < h[2] - 0.23 ? IVORY : undefined));
    tube(R, [[h[0] + 0.19, s * 0.03, h[2] - 0.17 - jaw], [h[0] + 0.26, s * 0.03, h[2] - 0.13 - jaw * 0.6]], (k) => 0.03 - 0.008 * k, tooth);
    // whiskers, crumpled ears, tiny eyes
    for (const u of [0.03, -0.03]) R.capsule(h[0] + 0.24, s * 0.07, h[2] - 0.05 + u, h[0] + 0.3, s * 0.25, h[2] - 0.03 + u * 3, 0.007, 0.003, IVORY);
    R.sphere(h[0] - 0.06, s * 0.19, h[2] + 0.07, 0.06, pink, (q) => (q.nf > 0.3 ? fold : undefined));
  }
  stare(R, [h[0] + 0.05, 0, h[2] + 0.055], 0.18, glow, { spread: 0.62, w: 3, h: 3, glow: 3 });
  // antlers of root
  for (const s of [-1, 1]) {
    const a = curve([[h[0] - 0.03, s * 0.08, h[2] + 0.15], [h[0] - 0.1, s * 0.2, h[2] + 0.3], [h[0] - 0.02, s * 0.34, h[2] + 0.44], [h[0] + 0.06, s * 0.33, h[2] + 0.6]], 3);
    tube(R, a, (k) => 0.045 - 0.034 * k, root, (q) => (q.nu > 0.35 ? rootL : undefined));
    for (const [i, df, dr, du] of [[3, 0.16, 0.02, 0.12], [5, -0.12, 0.12, 0.12], [7, 0.12, 0.08, 0.1], [4, -0.06, -0.1, 0.2]] as const) R.capsule(...a[i]!, a[i]![0] + df, a[i]![1] + s * dr, a[i]![2] + du, 0.026, 0.006, root);
  }
  if (p.phase >= 2) R.glowAt(h[0] - 0.05, 0, h[2] + 0.2, 14, glow);
  R.mark('head', h[0], 0, h[2] + 0.62);
  R.mark('hit', h[0] + 0.32, 0, h[2] - 0.15);
}

// ---------------------------------------------------------------- dwarf halls, crystal caves

/** Blind drake: no eyes, a forehead of smooth stone, stalactites down the spine, a throat that glows before the breath. */
function blindDrake(R: Raster, p: MPose): void {
  const w = p.wind;
  const stone = mat('#7e786c');
  const dark = mat('#4e4a46');
  const pale = mat('#cfc6ac');
  const drip = mat('#b8ae98', { shiny: true });
  const moss = mat('#6a8a5a');
  const glow = p.phase >= 2 ? em('#7ab4ff') : em('#a0c8ff');
  const b = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  const hideFx = (s: Sample): Mat | undefined => {
    if (s.nu < -0.4) return pale;
    if (s.nu > 0.35 && noise(s.f, s.r, s.u, 8) < 0.26) return moss;
    return Math.sin(s.f * 52) * Math.cos(s.r * 40 + s.u * 34) > 0.62 ? dark : undefined;
  };
  const fx = phased(p, glow, hideFx);
  legs4(R, p, { u: 0.42, f: 0.24, b: -0.26, w: 0.2, r: 0.06, m: stone, paw: dark, claw: IVORY, fat: 1.35, fx: hideFx });
  const wag = osc(p) * 0.08;
  const back = curve([[-0.95, wag * 2, 0.2], [-0.72, wag, 0.2 + b], [-0.42, 0, 0.42 + b], [-0.05, 0, 0.52 + b], [0.28, 0, 0.56 + b]], 5);
  tube(R, back, (k) => 0.04 + 0.2 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62), stone, fx);
  // club of stone on the tail
  for (const [f, r, u, q] of [[-0.98, 0, 0.21, 0.09], [-1.05, 0.05, 0.24, 0.06], [-1.02, -0.06, 0.18, 0.06]] as const) R.sphere(f, r + wag * 2, u, q, dark);
  const hd: V3 = lerpV([0.76, 0, 0.64], [0.72, 0, 0.78], w);
  const neck = curve([[0.22, 0, 0.56 + b], [0.42, 0, 0.7 + b], [0.6, 0, 0.78 + w * 0.12], hd], 4);
  tube(R, neck, (k) => 0.19 - 0.08 * k, stone, (s, k) => (s.nu < 0.05 && k > 0.15 ? (w > 0.25 || p.phase >= 2 ? (Math.sin(k * 44) > -0.2 ? glow : pale) : pale) : fx(s)));
  if (w > 0.15 || p.phase >= 2) R.glowAt(0.5, 0, 0.62, 12 + w * 14, glow);
  // stalactites standing on the spine
  const spine = [...back.slice(6), ...neck.slice(2, 11)];
  spine.forEach((q, i) => {
    if (i % 2) return;
    const big = 0.12 + 0.17 * Math.sin((i / spine.length) * Math.PI) + (i % 4 ? 0 : 0.05);
    const top = add(q, [0, 0, i > spine.length - 9 ? 0.09 : 0.19]);
    crystal(R, add(top, [0, (i % 4 ? 0.035 : -0.035), -0.06]), [-0.45, (i % 4 ? 0.25 : -0.25), 1], big + 0.06, 0.045 + big * 0.1, i % 4 ? drip : pale, 5, 0.3);
  });
  // head: wedge without eyes
  R.sphere(...hd, 0.135, stone, hideFx);
  R.capsule(hd[0], 0, hd[2] + 0.01, hd[0] + 0.27, 0, hd[2] - 0.04, 0.125, 0.07, stone, (s) => (s.nu > 0.25 && s.t < 0.75 ? drip : s.nu < -0.3 ? pale : undefined), true);
  const open = 0.03 + w * 0.12;
  R.capsule(hd[0] + 0.02, 0, hd[2] - 0.1, hd[0] + 0.24, 0, hd[2] - 0.11 - open, 0.075, 0.045, dark, (s) => (s.nu > 0.35 ? (w > 0.2 ? glow : mat('#7a3a3a')) : undefined));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const f = hd[0] + 0.1 + i * 0.045;
    R.capsule(f, s * (0.088 - i * 0.011), hd[2] - 0.065, f, s * (0.085 - i * 0.011), hd[2] - 0.115, 0.014, 0.004, IVORY);
  }
  for (const s of [-1, 1]) {
    R.dot(hd[0] + 0.325, s * 0.035, hd[2] - 0.015, INK, 2, 2, 5, 0.8, s * 0.5, 0.2);
    // sound frills instead of eyes and ears
    sheet(R, [hd[0] - 0.04, s * 0.11, hd[2] + 0.02], norm([-0.6, s, 0.25]), norm([-0.3, 0, 1]), [[0, 0.03], [0.12, 0.17], [0.17, 0.05], [0.22, 0.0], [0.16, -0.08], [0, -0.06]], mat('#a08a78'), (q) => (Math.abs(Math.sin(Math.atan2(q.v, q.t) * 7)) < 0.25 ? dark : undefined));
    crystal(R, [hd[0] - 0.05, s * 0.07, hd[2] + 0.09], [-0.9, s * 0.25, 0.6], 0.26, 0.04, pale, 5, 0.3);
  }
  R.mark('head', hd[0], 0, hd[2] + 0.34);
  R.mark('hit', hd[0] + 0.3, 0, hd[2] - 0.06);
}

/** Slime emperor: a hill of gel in the crown and cape of the king he swallowed; the rest of the court is still inside. */
function slimeEmperor(R: Raster, p: MPose): void {
  const w = p.wind;
  const hop = p.amp * Math.max(0, Math.sin(p.e * TAU));
  const dead = p.anim === 'death' ? p.e : 0;
  const sy = (1 + hop * 0.12 - w * 0.22 + 0.03 * osc(p)) * (1 - 0.72 * dead);
  const sx = (1 / Math.sqrt(Math.max(0.35, sy))) * (1 - 0.1 * dead);
  const melt = 1 - 0.55 * dead;
  R.offU += hop * 0.12;
  const g = gel('#cf78e2', 0.95);
  const gl = gel('#eab0f4', 0.95);
  const gd = gel('#a350c4', 0.95);
  const volt = em('#ffe066');
  const seen = (hex: string) => gel(hex, 0.95);
  const boneIn = seen('#f0d8f0');
  const goldIn = seen('#f0c070');
  const steelIn = seen('#b8a8e0');
  const at = (f: number, r: number, u: number): V3 => [f * sx, r * sx, u * sy];
  const court = inside(R, [
    // skull, thigh bone, sword, chalice, coins
    { a: at(0.1, -0.24, 0.42), r: 0.012, m: gd }, { a: at(0.1, -0.24, 0.42), r: 0.055, m: boneIn }, { a: at(0.1, -0.24, 0.36), r: 0.035, m: boneIn },
    { a: at(-0.1, 0.12, 0.12), b: at(0.14, 0.3, 0.18), r: 0.017, m: boneIn }, { a: at(-0.1, 0.12, 0.12), r: 0.032, m: boneIn }, { a: at(0.14, 0.3, 0.18), r: 0.032, m: boneIn },
    { a: at(0.02, 0.2, 0.38), b: at(0.02, 0.27, 0.36), r: 0.02, m: goldIn }, { a: at(0.02, 0.2, 0.42), b: at(0.02, 0.3, 0.32), r: 0.014, m: goldIn }, { a: at(0.02, 0.22, 0.36), b: at(0.02, 0.1, 0.62), r: 0.02, m: steelIn },
    { a: at(-0.12, -0.12, 0.14), r: 0.028, m: goldIn }, { a: at(0.0, -0.3, 0.12), r: 0.026, m: goldIn }, { a: at(0.2, 0.02, 0.1), r: 0.026, m: goldIn },
    { a: at(-0.2, -0.05, 0.4), b: at(-0.2, -0.05, 0.5), r: 0.04, m: goldIn },
  ]);
  const bub = (s: Sample) => (noise(s.f / sx, s.r / sx, s.u / sy, 11) < 0.07 ? gl : undefined);
  const skin = phased(p, volt, (s) => (s.nu > 0.72 ? gl : s.u < 0.05 * sy && Math.sin(Math.atan2(s.r, s.f) * 14) > 0 ? gd : (court(s) ?? bub(s))));
  // the hill: three stacked bulges and a melting foot
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU;
    const rr = 0.4 + 0.035 * Math.sin(i * 2.3);
    R.sphere(Math.cos(a) * rr * sx, Math.sin(a) * rr * sx, 0.05, 0.085 + 0.02 * Math.sin(i * 1.7), g, (s) => (s.nu > 0.75 ? gl : undefined));
  }
  R.capsule(0, 0, 0.16 * sy, 0, 0, 0.3 * sy, 0.42 * sx * melt, 0.39 * sx * melt, g, (s) => (s.u < 0.01 ? null : skin(s)));
  R.capsule(0, 0, 0.3 * sy, 0.01, 0, 0.6 * sy, 0.39 * sx * melt, 0.235 * sx * melt, g, skin, true);
  R.glowAt(0, 0, 0.35 * sy, 16 + p.phase * 6, em('#ff9af0'));
  // cape with an ermine collar, slipped halfway down
  cape(R, p, 0.62 * sy, 0.3 * sx, 0.5 * sy, mat('#a8243c'), { f: -0.27 * sx, flare: 1.5, fx: (s) => (s.t > 0.86 ? (Math.sin(s.v * 22) > 0.7 ? INK : IVORY) : Math.abs(Math.sin(s.v * 9)) < 0.1 ? mat('#6e1428') : undefined) });
  for (let i = 0; i <= 12; i++) {
    const a = 0.9 + (i / 12) * (TAU - 1.8);
    R.sphere(Math.cos(a) * 0.29 * sx, Math.sin(a) * 0.3 * sx, 0.6 * sy, 0.055, IVORY, (s) => (i % 3 === 1 && s.nu > 0.1 && s.nu < 0.7 && noise(s.f, s.r, s.u, 40) < 0.3 ? INK : undefined));
  }
  // royal face: heavy lids, curled moustache, wide mouth
  const F = 0.375 * sx * melt;
  const U = 0.42 * sy;
  for (const s of [-1, 1]) {
    R.sphere(F - 0.01, s * 0.13 * sx, U + 0.02, 0.085, IVORY, (q) => (q.nu > 0.25 - w * 0.4 ? gd : Math.hypot(q.nf - 0.86, q.nr - 0.02) < 0.5 && q.nu < 0.3 ? (p.phase >= 2 ? volt : INK) : undefined));
    tube(R, curve([[F + 0.03, s * 0.01, U - 0.1], [F + 0.035, s * 0.1, U - 0.125], [F - 0.02, s * 0.19, U - 0.09], [F - 0.02, s * 0.2, U - 0.03]], 3), (k) => 0.034 - 0.026 * k, GOLD);
  }
  const mo = 0.02 + w * 0.05;
  R.capsule(F + 0.02, -0.07, U - 0.18, F + 0.02, 0.07, U - 0.18, mo, mo, INK, (s) => (w > 0.4 && s.u < U - 0.2 ? gd : undefined));
  // the swallowed crown, a size too small
  const c: V3 = [0.0, 0.03, (0.83 - 0.0) * sy];
  R.capsule(c[0], c[1], c[2] - 0.05, c[0], c[1], c[2] + 0.05, 0.13, 0.12, mat('#a8243c'));
  ring(R, [c[0], c[1], c[2] - 0.05], [1, 0, 0], [0, 1, 0.12], 0.15, 0.035, GOLD, { n: 20, fx: (a) => (Math.sin(a * 6) > 0.8 ? em('#ff5a7a') : undefined) });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const b: V3 = [c[0] + Math.cos(a) * 0.15, c[1] + Math.sin(a) * 0.15, c[2] - 0.03 + Math.sin(a) * 0.018];
    R.capsule(...b, b[0] + Math.cos(a) * 0.05, b[1] + Math.sin(a) * 0.05, b[2] + 0.17, 0.035, 0.012, GOLD);
    R.sphere(b[0] + Math.cos(a) * 0.052, b[1] + Math.sin(a) * 0.052, b[2] + 0.19, 0.024, i % 2 ? em('#7ae8ff') : em('#ff5a7a'));
  }
  // sparks of the caves run over the gel when he is angry
  if (p.phase >= 2 || w > 0.3) for (let i = 0; i < 3 + p.phase; i++) {
    const a = i * 1.4 + cyc(p) * TAU;
    const q: V3 = [Math.cos(a) * 0.46 * sx, Math.sin(a) * 0.46 * sx, 0.3 * sy];
    tube(R, [q, add(q, [0.02, 0.05, 0.09]), add(q, [-0.02, -0.02, 0.15]), add(q, [0.02, 0.05, 0.25])], () => 0.011, volt);
  }
  if (p.phase >= 3) for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.6;
    R.sphere(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.06, 0.09, g, (s) => (s.nu > 0.6 ? gl : s.nf > 0.6 && Math.abs(Math.abs(s.nr) - 0.3) < 0.13 && Math.abs(s.nu - 0.1) < 0.2 ? INK : undefined));
  }
  R.mark('head', 0, 0, sy + 0.12);
  R.mark('hit', F, 0, U);
}

// ---------------------------------------------------------------- old temple, seas

/** Medusa: once a queen. Hair of living snakes under her crown, golden breastplate, a staff of two serpents. */
function medusaQueen(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  const skin = mat('#8fb890');
  const scale = mat('#3f7a4e');
  const gold = mat('#d8b048', { shiny: true });
  const cloth = mat('#5a2a6a');
  const glow = em('#8affa0');
  const lit = p.phase >= 2 || w > 0.1;
  cape(R, p, 0.95, 0.16, 0.56, cloth, { flare: 1.9, ragged: p.phase >= 3, fx: (s) => (s.t > 0.9 ? gold : Math.abs(Math.sin(s.v * 8)) < 0.12 ? mat('#3a1a48') : undefined) });
  coils(R, p, 0.58, 0.125, 0.36, scale, (s, k) => {
    const base = scales({ light: mat('#8ac070'), dark: mat('#1e4a34'), belly: mat('#d8d08a') }, 20)(s, k);
    return k > 0.93 ? gold : base;
  }, 1.55);
  const o = folk(R, p, {
    skin, legs: scale, boot: scale, noLegs: true, top: gold, sleeve: skin, glove: skin, leg: 0.63, sh: 1.08, body: 1, limb: 0.9, headR: 0.104,
    topFx: (s) => (s.u > 1.0 ? skin : Math.sin(s.u * 105) * Math.sin(s.r * 95 + s.f * 95) > 0.35 ? GOLD_DARK : Math.abs(s.u - 0.71) < 0.02 ? cloth : undefined),
    sleeveFx: (s) => (Math.abs(s.t - 0.35) < 0.1 || s.t > 0.78 ? gold : undefined),
    skirt: { len: 0.24, flare: 0.17, m: cloth, fx: phased(p, glow, (s) => (Math.abs(Math.sin(s.r * 26 + 0.4)) < 0.16 ? gold : s.nf > 0.7 && Math.abs(s.r) < 0.045 ? gold : undefined)) },
    hands: [lerpV([0.18, -0.2, -0.1], [0.3, -0.16, 0.16], w), lerpV([0.04, 0.31, -0.08], [0.08, 0.32, 0.06], w)],
  });
  const h = o.head;
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.sphere(a[0], a[1] * 1.12, a[2] + 0.012, 0.068, gold, (q) => (q.nu < 0 ? null : Math.abs(q.nu - 0.4) < 0.1 ? GOLD_DARK : undefined));
  }
  // gorget
  ring(R, [h[0] - 0.02, 0, h[2] - 0.135], [1, 0, 0], [0, 1, 0], 0.075, 0.024, gold, { n: 14, fx: (a) => (Math.sin(a * 5) > 0.7 ? glow : undefined) });
  // snakes: each a small S with its own head
  for (let i = 0; i < 13; i++) {
    const a = -2.75 + (i / 12) * 5.5;
    const up = 0.5 + 0.5 * Math.cos(a * 0.9);
    const out = 0.17 + 0.05 * Math.sin(i * 2.4);
    const sway = 0.035 * Math.sin(c + i * 1.3);
    const b: V3 = [h[0] - 0.035 + 0.02 * Math.cos(a), Math.sin(a) * 0.075, h[2] + 0.03 + 0.05 * up];
    const e: V3 = [h[0] - 0.06 + (i % 3) * 0.05 + sway, Math.sin(a * 0.86) * out * 1.25 + sway, h[2] + 0.02 + (up - 0.35) * out * 1.55];
    const m: V3 = [(b[0] + e[0]) / 2 - 0.05, (b[1] + e[1]) / 2 + sway, (b[2] + e[2]) / 2 + 0.055];
    const sk = i % 2 ? mat('#5fa050') : mat('#2f6a48');
    const pts = curve([b, m, e], 3);
    tube(R, pts, (k) => 0.027 - 0.008 * k, sk, (s) => (Math.sin(s.t * 20) > 0.7 ? mat('#b8c860') : undefined));
    const d = norm(add(e, mul(m, -1)));
    const hd = add(e, mul(norm([d[0] + 0.7, d[1], d[2]]), 0.035));
    R.capsule(...e, ...hd, 0.028, 0.017, sk);
    R.dot(hd[0], hd[1], hd[2] + 0.018, i % 2 ? em('#ffe066') : glow, 1, 1, 5);
  }
  crownOf(R, [h[0], 0, h[2] + 0.055], 0.1, 0.13, gold, glow, 8, 1.35);
  // the gaze: lids low until the wind-up
  stare(R, h, o.r, glow, { du: 0.0, spread: 0.4, w: lit ? 3 : 2, h: lit ? 3 : 1, glow: lit ? 3.5 : 1.2 });
  R.dot(h[0] + 0.098, 0, h[2] - 0.05, mat('#7a2a4a'), 3, 1, 4, 1, 0, 0);
  if (w > 0.1) R.glowAt(h[0] + 0.1, 0, h[2], 22 * w, glow);
  // staff of two serpents round a green stone
  const d: V3 = lerpV([0.04, 0.16, 1], [0.3, 0.05, 1], w);
  const top = pole(R, o.hr, d, 0.5, 0.42, WOOD_DARK, 0.016);
  const nd = norm(d);
  for (const s of [-1, 1]) {
    const pts = path(14, (k) => add(add(o.hr, mul(nd, 0.12 + k * 0.38)), [Math.cos(k * 11 + (s > 0 ? 0 : Math.PI)) * (0.035 + 0.03 * k), Math.sin(k * 11 + (s > 0 ? 0 : Math.PI)) * (0.035 + 0.04 * k), 0]));
    tube(R, pts, (k) => 0.014 + 0.006 * k, gold);
    R.sphere(...pts[14]!, 0.027, gold);
  }
  R.sphere(...add(top, mul(nd, 0.1)), 0.052, glow);
  R.glowAt(...add(top, mul(nd, 0.1)), 9 + w * 8, glow);
  R.mark('head', h[0], 0, h[2] + 0.36);
  R.mark('hit', ...add(top, mul(nd, 0.1)));
}

/** Branching coral, grown from b. */
function coral(R: Raster, b: V3, h: number, m: Mat, tip: Mat, lean: number): void {
  const top: V3 = [b[0] - 0.05, b[1] + lean * h * 0.4, b[2] + h];
  const mid = lerpV(b, top, 0.45);
  const fx = (s: Sample) => (s.t > 0.8 ? tip : undefined);
  R.capsule(...b, ...mid, h * 0.16, h * 0.13, m);
  R.capsule(...mid, ...top, h * 0.13, h * 0.09, m, fx, true);
  for (const [s, k, l] of [[-1, 0.25, 0.5], [1, 0.42, 0.55], [-1, 0.6, 0.36]] as const) {
    const o = lerpV(b, top, k);
    const e = add(o, [0.02 * s, s * h * l * 0.62, h * l * 0.35]);
    R.capsule(...o, ...e, h * 0.1, h * 0.08, m, undefined, true);
    R.capsule(...e, e[0], e[1] + s * h * 0.04, e[2] + h * l * 0.6, h * 0.08, h * 0.07, m, fx, true);
  }
}

/** Reef king crab: a whole reef grows on the shell; one claw is as big as a boat. */
function reefKingCrab(R: Raster, p: MPose): void {
  const w = p.wind;
  const shell1 = mat('#b84a34', { shiny: true });
  const dark = mat('#7a2a24');
  const pale = mat('#f0c8a8');
  const sand = mat('#d8c090');
  const weed = mat('#3a8a6a');
  const glow = em('#ffb0a0');
  const b = 0.3 + p.breath * 2 + Math.abs(p.cw) * 0.02 * p.amp - w * 0.03;
  // eight legs, sideways gait
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const f = 0.12 - i * 0.13;
    const ph = Math.sin(p.e * TAU + i * 1.7 + (s > 0 ? Math.PI : 0)) * p.amp;
    const o: V3 = [f * 0.8, s * 0.32, b];
    const kn: V3 = [f * 1.3 + ph * 0.05, s * (0.6 - i * 0.02), b + 0.17 + Math.max(0, ph) * 0.06];
    const ft: V3 = [f * 1.9 + ph * 0.09, s * (0.78 - i * 0.035), 0.0 + Math.max(0, ph) * 0.09];
    R.capsule(...o, ...kn, 0.062, 0.045, shell1, (q) => (q.nu < -0.2 ? pale : undefined));
    R.capsule(...kn, ...ft, 0.045, 0.01, shell1, (q) => (q.t > 0.72 ? dark : Math.sin(q.t * 26) > 0.85 ? pale : undefined), false);
  }
  // carapace: wide dome with a spiny edge
  const skin = phased(p, glow, (s) => (s.nu < -0.1 ? pale : noise(s.f, s.r, s.u, 11) < 0.24 ? dark : s.nu > 0.5 && noise(s.f, s.r, 3, 6) < 0.42 ? sand : undefined));
  R.capsule(-0.03, -0.2, b + 0.07, -0.03, 0.2, b + 0.07, 0.235, 0.235, shell1, skin);
  R.capsule(-0.06, -0.09, b + 0.16, -0.06, 0.09, b + 0.16, 0.22, 0.22, shell1, skin, true);
  for (let i = 0; i < 9; i++) {
    const a = -1.45 + (i / 8) * 2.9;
    const q: V3 = [Math.cos(a) * 0.22 - 0.02, Math.sin(a) * 0.43, b + 0.07];
    R.capsule(...q, q[0] + Math.cos(a) * 0.07, q[1] + Math.sin(a) * 0.08, q[2] + 0.02, 0.03, 0.006, pale);
  }
  // the reef
  const U = b + 0.35;
  coral(R, [-0.1, -0.2, U - 0.04], 0.34, mat('#e86a90'), mat('#ffc8d8'), -0.7);
  coral(R, [-0.16, 0.12, U - 0.02], 0.4, mat('#f0a040'), mat('#fff0b0'), 0.35);
  coral(R, [0.06, 0.24, U - 0.08], 0.22, mat('#a070d0'), mat('#e8c8ff'), 0.8);
  for (const [f, r, q] of [[0.02, -0.05, 0.095], [-0.2, -0.06, 0.085], [-0.05, 0.3, 0.06]] as const) R.sphere(f, r, U - 0.03, q, mat('#4aa88a'), (s) => (Math.sin(s.f * 90) * Math.sin(s.r * 90 + s.u * 60) > 0.35 ? mat('#2a6a5a') : undefined));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    tube(R, [[0.09 + Math.cos(a) * 0.03, -0.13 + Math.sin(a) * 0.03, U - 0.07], [0.1 + Math.cos(a) * 0.075, -0.13 + Math.sin(a) * 0.075, U + 0.04 + 0.01 * osc(p, 1, i)]], (k) => 0.02 - 0.006 * k, mat('#ffd0e8'), (s) => (s.t > 0.75 ? em('#ff8ad0') : undefined));
  }
  for (const s of [-1, 1]) tube(R, curve([[-0.24, s * 0.22, U - 0.1], [-0.36, s * 0.27, U + 0.02], [-0.42, s * (0.25 + 0.04 * osc(p)), U + 0.17]], 3), (k) => 0.03 - 0.02 * k, weed);
  // a broken amphora and a pearl: treasure of the king
  R.sphere(-0.02, 0.09, U + 0.03, 0.05, em('#fff0f8'));
  R.glowAt(-0.02, 0.09, U + 0.03, 8, em('#ffd0f0'));
  // eyes on stalks
  for (const s of [-1, 1]) {
    const e: V3 = [0.29, s * 0.1, b + 0.31 + 0.012 * osc(p, 1, s)];
    R.capsule(0.19, s * 0.08, b + 0.14, ...e, 0.03, 0.024, shell1);
    R.sphere(...e, 0.047, mat('#1e1420', { shiny: true }), (q) => (q.nf > 0.55 && q.nu > 0.1 ? (p.phase >= 2 ? em('#ff4a3a') : em('#ffe8a0')) : undefined));
    R.capsule(0.22, s * 0.03, b + 0.08, 0.32, s * 0.16, b + 0.24, 0.008, 0.003, pale);
  }
  for (const r of [-0.06, 0, 0.06]) R.capsule(0.22, r, b + 0.05, 0.245, r * 0.8, b - 0.05, 0.03, 0.016, pale);
  // claws: small one left, the great one right
  const claw = (s: number, k: number, hd: V3, open: number): void => {
    const o: V3 = [0.14, s * 0.32, b + 0.03];
    const el: V3 = [o[0] + 0.16, s * (0.52 + k * 0.05), b + 0.12 + w * 0.1];
    R.capsule(...o, ...el, 0.06 * k, 0.07 * k, shell1);
    R.capsule(...el, ...hd, 0.07 * k, 0.095 * k, shell1, (q) => (q.nu < -0.3 ? pale : undefined));
    const up = 0.35 * open;
    R.capsule(hd[0], hd[1], hd[2], hd[0] + 0.17 * k, hd[1] - s * 0.04 * k, hd[2] + 0.03 * k, 0.125 * k, 0.09 * k, shell1, phased(p, glow, (q) => (q.nu < -0.35 ? pale : noise(q.f, q.r, q.u, 13) < 0.2 ? dark : undefined)));
    const j: V3 = [hd[0] + 0.17 * k, hd[1] - s * 0.04 * k, hd[2] + 0.03 * k];
    tube(R, curve([add(j, [0.02, s * 0.045 * k, 0.0]), add(j, [0.16 * k, s * 0.09 * k, 0.02 + up * 0.16 * k]), add(j, [0.28 * k, s * 0.02 * k, -0.01 + up * 0.1 * k])], 4), (q) => (0.075 - 0.062 * q) * k, shell1, (q, t) => (t > 0.7 ? INK : q.nr * s < -0.3 && Math.sin(t * 34) > 0.2 ? pale : undefined));
    tube(R, curve([add(j, [0.0, -s * 0.05 * k, -0.02]), add(j, [0.13 * k, -s * (0.1 + open * 0.05) * k, -0.02 - up * 0.1]), add(j, [0.24 * k, -s * (0.03 + open * 0.05) * k, 0.0])], 4), (q) => (0.058 - 0.048 * q) * k, dark, (_q, t) => (t > 0.72 ? INK : undefined));
  };
  claw(-1, 0.8, lerpV([0.42, -0.42, b - 0.06], [0.42, -0.5, b + 0.2], w), 0.4 + w * 0.6);
  claw(1, 1.45, lerpV([0.4, 0.42, b - 0.02], [0.3, 0.56, b + 0.4], w), 0.25 + w * 0.9);
  R.mark('head', 0, 0, U + 0.42);
  R.mark('hit', 0.75, 0.4, b);
}

/** Leviathan: a coil of the deep, crested and finned, still wearing the broken chains of Atlantis. */
function leviathan(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  const hide = mat('#1f5878');
  const dark = mat('#123448');
  const belly = mat('#b8d8c8');
  const fin = mat('#2fa09a');
  const finD = mat('#1c6a72');
  const glow = p.phase >= 2 ? em('#8affe8') : em('#4ad0ff');
  const bronze = mat('#a07a3a', { shiny: true });
  const hd: V3 = lerpV([0.5, 0.05 * Math.sin(c), 1.02], [0.62, 0, 0.92], w);
  // tail out of the coil behind, one flat turn, then the neck rears up
  const pts = curve([
    [-0.98, 0.32 + 0.05 * Math.sin(c), 0.4], [-0.82, 0.12, 0.16], [-0.5, -0.34, 0.12], [0.0, -0.48, 0.14], [0.38, -0.2, 0.14], [0.34, 0.24, 0.15], [-0.04, 0.4, 0.2], [-0.34, 0.14, 0.34],
    [-0.24, -0.04 + 0.03 * Math.sin(c + 1), 0.66], [0.04, 0.04 * Math.sin(c + 0.5), 0.94], [0.32, 0.05 * Math.sin(c + 0.2), 1.04], hd,
  ], 4);
  const rad = (k: number) => (k < 0.5 ? 0.02 + 0.165 * Math.sin(k * Math.PI) : 0.185 - 0.085 * (k - 0.5) * 2);
  const fx = phased(p, glow, undefined);
  tube(R, pts, rad, hide, (s, k) => {
    const crack = fx(s);
    if (crack) return crack;
    if (k > 0.62 ? s.nf > 0.35 + 0.4 * (k - 0.62) || s.nu < -0.4 : s.nu < -0.3) return Math.sin(k * 170) > 0.65 ? mat('#8ab0a8') : belly;
    if (s.nu > -0.05 && s.nu < 0.15 && Math.sin(k * 88) > 0.72) return glow;
    return Math.sin(k * 120) * Math.sin(s.r * 40 + s.f * 30) > 0.62 ? dark : undefined;
  });
  // sail along the spine
  for (let i = 3; i < pts.length - 4; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const k = i / pts.length;
    const up: V3 = k > 0.68 ? norm([-0.9, 0, 0.55]) : [0, 0, 1];
    const r0 = rad(k) * 0.9;
    const hgt = 0.05 + 0.17 * Math.sin(k * Math.PI * 1.05);
    const o = add(a, mul(up, r0));
    const e = add(b, mul(up, r0));
    R.newPart();
    R.tri(...o, ...e, ...add(o, add(mul(up, hgt), [-0.03, 0, 0])), i % 2 ? fin : finD);
    R.tri(...e, ...add(o, add(mul(up, hgt), [-0.03, 0, 0])), ...add(e, mul(up, hgt * 0.55)), i % 2 ? fin : finD);
  }
  // forked tail fin
  for (const s of [-1, 1]) sheet(R, pts[0]!, norm([-0.7, 0.3 * s + 0.25, 0.1]), norm([0.1, 0.1, s]), [[0.05, 0], [-0.03, 0.09], [-0.26, 0.24], [-0.17, 0.08], [-0.14, 0.0]].map(([x, y]) => [-x!, y!] as [number, number]), fin, (q) => (Math.sin(Math.atan2(q.v, q.t) * 16) > 0.5 ? finD : undefined));
  // broken chains: a collar and two shackles with loose ends
  for (const [i, sag] of [[33, 0.3], [21, 0.24]] as const) {
    const a = pts[i]!;
    const d = norm(add(pts[i + 1]!, mul(a, -1)));
    const e1 = norm([d[2], 0.001, -d[0]]);
    const e2: V3 = norm([d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]]);
    ring(R, a, e1, e2, rad(i / 44) + 0.02, 0.032, bronze, { n: 18, fx: (q) => (Math.sin(q * 6) > 0.7 ? GOLD : Math.sin(q * 6) < -0.8 ? RUST : undefined) });
    for (const s of [-1, 1]) chain(R, add(a, [0.05, s * (rad(i / 44) + 0.02), -0.02]), add(a, [0.12 + 0.03 * Math.sin(c + s), s * (rad(i / 44) + 0.1), -sag]), IRON, 0.022, 0, 6);
  }
  // head: long jaws, brow horns, fins that open with the wind-up
  const open = 0.03 + w * 0.13 + 0.01 * Math.sin(c);
  R.sphere(...hd, 0.13, hide, (s) => (s.nu < -0.45 ? belly : undefined));
  R.capsule(hd[0], 0 + hd[1], hd[2] + 0.02, hd[0] + 0.34, hd[1], hd[2] - 0.05, 0.115, 0.062, hide, (s) => (s.nu > 0.5 && Math.sin(s.f * 60) > 0.4 ? dark : s.nu < -0.35 ? belly : undefined), true);
  R.capsule(hd[0] + 0.02, hd[1], hd[2] - 0.09, hd[0] + 0.29, hd[1], hd[2] - 0.13 - open, 0.075, 0.045, dark, (s) => (s.nu > 0.3 ? mat('#8a3a5a') : s.nu < -0.2 ? belly : undefined));
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const f = hd[0] + 0.1 + i * 0.045;
    const y = hd[1] + s * (0.085 - i * 0.008);
    R.capsule(f, y, hd[2] - 0.07, f + 0.005, y, hd[2] - 0.13 - (i === 4 ? 0.03 : 0), 0.013, 0.003, IVORY);
    if (i < 5) R.capsule(f, y * 0.9, hd[2] - 0.1 - open * (0.4 + i * 0.12), f, y * 0.9, hd[2] - 0.05 - open * (0.4 + i * 0.12), 0.011, 0.003, IVORY);
  }
  const frill = 0.7 + w * 0.5 + 0.08 * Math.sin(c);
  for (const s of [-1, 1]) {
    sheet(R, [hd[0] - 0.05, hd[1] + s * 0.1, hd[2]], norm([-0.55, s * frill, 0.15]), norm([-0.35, 0, 1]), [[0, 0.02], [0.1, 0.3], [0.17, 0.14], [0.33, 0.2], [0.28, 0.03], [0.36, -0.06], [0.22, -0.1], [0.2, -0.24], [0, -0.08]], fin, (q) => (Math.abs(Math.sin(Math.atan2(q.v, q.t) * 6)) < 0.16 ? glow : Math.hypot(q.t, q.v) < 0.12 ? finD : undefined));
    tube(R, curve([[hd[0] + 0.01, hd[1] + s * 0.07, hd[2] + 0.1], [hd[0] - 0.12, hd[1] + s * 0.13, hd[2] + 0.22], [hd[0] - 0.32, hd[1] + s * 0.13, hd[2] + 0.27]], 3), (k) => 0.04 - 0.034 * k, belly);
    tube(R, curve([[hd[0] + 0.26, hd[1] + s * 0.05, hd[2] - 0.13 - open], [hd[0] + 0.26, hd[1] + s * 0.16, hd[2] - 0.26], [hd[0] + 0.14, hd[1] + s * 0.24, hd[2] - 0.34 + 0.03 * Math.sin(c)]], 3), (k) => 0.013 - 0.009 * k, fin);
    // front fins on the neck
    sheet(R, [0.02, s * 0.12, 0.72], norm([-0.35, s, -0.25 + 0.15 * Math.sin(c + s)]), norm([-0.6, 0, 0.8]), [[0, 0.05], [0.24, 0.16], [0.42, 0.06], [0.33, -0.02], [0.35, -0.14], [0.16, -0.14], [0, -0.07]], fin, (q) => (Math.abs(Math.sin(Math.atan2(q.v, q.t) * 9)) < 0.22 ? finD : undefined));
  }
  stare(R, [hd[0] + 0.03, hd[1], hd[2] + 0.045], 0.125, glow, { spread: 0.72, w: 4, h: 3, glow: 4 });
  if (w > 0.2) R.glowAt(hd[0] + 0.25, hd[1], hd[2] - 0.1, 18 * w, glow);
  R.mark('head', hd[0], 0, hd[2] + 0.34);
  R.mark('hit', hd[0] + 0.32, 0, hd[2] - 0.1);
}

/** Storm matriarch: long-necked thunder dragon, a mane of cloud, wings lit from inside by lightning. */
function stormMatriarch(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  const hide = mat('#54669f');
  const dark = mat('#333f74');
  const belly = mat('#dfe6f2');
  const cloud = mat('#e4e8f4');
  const cloudD = mat('#a8b0cc');
  const bolt = em('#ffe066');
  const gold = mat('#e0b85a', { shiny: true });
  const b = p.breath + 0.015 * Math.sin(c);
  const skin = (s: Sample): Mat | undefined => (s.nu < -0.35 ? belly : Math.sin(s.f * 46 + s.u * 20) * Math.sin(s.r * 46 - s.u * 26) > 0.55 ? dark : undefined);
  const fx = phased(p, bolt, skin);
  const flap = 0.55 + 0.16 * Math.sin(c) + w * 0.55;
  const vein = (q: Sample): boolean => {
    const a = Math.sin(q.t * 13 + Math.sin(q.v * 17) * 1.4 + p.e * 6);
    return Math.abs(a) < (p.phase >= 2 ? 0.17 : 0.1) && q.t > 0.14;
  };
  for (const s of [-1, 1]) {
    const span = 0.98;
    const back = 0.42;
    const lift = -0.12 + flap * 0.72;
    const ax = norm([-back, s, lift]);
    const ay = norm([-back * 0.7, -s * lift * 0.5, 1]);
    const root: V3 = [0.06, s * 0.13, 0.72 + b];
    const at = (x: number, y: number): V3 => add(root, add(mul(ax, x * span), mul(ay, y * span)));
    sheet(R, root, mul(ax, span), mul(ay, span), [[0, -0.05], [0.13, -0.5], [0.26, -0.27], [0.4, -0.56], [0.52, -0.27], [0.68, -0.52], [0.76, -0.2], [0.97, -0.3], [1.02, 0.12], [0.44, 0.34], [0, 0.05]], dark, (q) => (vein(q) ? bolt : q.v < -0.3 ? hide : undefined), -0.2);
    const wr = at(0.44, 0.34);
    R.capsule(...root, ...wr, 0.058, 0.044, hide);
    for (const [x, y] of [[1.02, 0.12], [0.97, -0.3], [0.68, -0.52], [0.4, -0.56], [0.13, -0.5]] as const) R.capsule(...wr, ...at(x, y), 0.028, 0.008, hide);
    R.capsule(...wr, ...add(wr, [0.04, s * 0.03, 0.12]), 0.024, 0.004, gold);
  }
  legs4(R, p, { u: 0.48, f: 0.2, b: -0.25, w: 0.15, r: 0.05, m: hide, paw: dark, claw: gold, fat: 1.4, fx: skin });
  const wag = 0.08 * Math.sin(c);
  tube(R, curve([[-0.24, 0, 0.55 + b], [-0.58, -wag, 0.42 + b], [-0.86, wag, 0.3], [-1.1, wag * 2.4, 0.42]], 5), (k) => 0.15 * (1 - k) + 0.018, hide, fx);
  for (let i = 0; i < 6; i++) R.sphere(-1.1 - 0.03 * (i % 3), wag * 2.4 + 0.07 * Math.sin(i * 2.1), 0.44 + 0.07 * Math.cos(i * 2.1), 0.055, i % 2 ? cloud : cloudD);
  R.capsule(-0.26, 0, 0.55 + b, 0.18, 0, 0.6 + b, 0.18, 0.2, hide, fx);
  const hd: V3 = lerpV([0.66, 0.02 * Math.sin(c), 1.12], [0.74, 0, 0.98], w);
  const neck = curve([[0.16, 0, 0.62 + b], [0.36, 0, 0.78 + b], [0.36, 0, 1.0], [0.48, 0, 1.14], hd], 4);
  tube(R, neck, (k) => 0.17 - 0.075 * k, hide, (s, k) => (s.nf > 0.3 && k < 0.85 ? (Math.sin(k * 60) > 0.5 ? cloudD : belly) : fx(s)));
  // mane of cloud down the neck and shoulders, small bolts inside
  for (let i = 0; i < 26; i++) {
    const k = (i % 13) / 13;
    const s = i < 13 ? -1 : 1;
    const q = neck[Math.min(neck.length - 1, Math.round(k * 15))]!;
    const r = 0.095 - 0.035 * k + 0.018 * Math.sin(i * 2.7);
    R.sphere(q[0] - 0.13 + 0.05 * k, q[1] + s * (0.05 + 0.07 * Math.abs(Math.sin(i * 1.9))) * (1.2 - k * 0.5), q[2] + 0.07 + 0.02 * Math.sin(c + i), r, i % 3 === 0 ? cloudD : cloud);
  }
  for (let i = 0; i < 2 + p.phase; i++) {
    const q = neck[3 + ((i * 4 + Math.floor(p.e * 7)) % 12)]!;
    const s = i % 2 ? 1 : -1;
    tube(R, [add(q, [-0.12, s * 0.12, 0.16]), add(q, [-0.17, s * 0.2, 0.1]), add(q, [-0.13, s * 0.21, 0.05]), add(q, [-0.2, s * 0.29, -0.05])], () => 0.013, bolt);
  }
  // head
  R.sphere(...hd, 0.12, hide, skin);
  R.capsule(hd[0], hd[1], hd[2], hd[0] + 0.25, hd[1], hd[2] - 0.06, 0.105, 0.058, hide, (s) => (s.nu < -0.3 ? belly : s.nu > 0.55 ? dark : undefined), true);
  R.capsule(hd[0] + 0.02, hd[1], hd[2] - 0.09, hd[0] + 0.21, hd[1], hd[2] - 0.12 - w * 0.09, 0.06, 0.04, belly, (s) => (s.nu > 0.35 ? (w > 0.25 ? bolt : dark) : undefined));
  R.sphere(hd[0] + 0.27, hd[1], hd[2] - 0.025, 0.036, dark);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) R.capsule(hd[0] + 0.12 + i * 0.05, hd[1] + s * 0.07, hd[2] - 0.07, hd[0] + 0.12 + i * 0.05, hd[1] + s * 0.07, hd[2] - 0.12, 0.012, 0.003, IVORY);
    const a = curve([[hd[0] - 0.03, hd[1] + s * 0.06, hd[2] + 0.09], [hd[0] - 0.16, hd[1] + s * 0.14, hd[2] + 0.2], [hd[0] - 0.2, hd[1] + s * 0.22, hd[2] + 0.36], [hd[0] - 0.34, hd[1] + s * 0.24, hd[2] + 0.44]], 3);
    tube(R, a, (k) => 0.032 - 0.025 * k, gold);
    R.capsule(...a[4]!, a[4]![0] + 0.1, a[4]![1] + s * 0.05, a[4]![2] + 0.14, 0.02, 0.005, gold);
    R.capsule(...a[7]!, a[7]![0] + 0.06, a[7]![1] + s * 0.06, a[7]![2] + 0.13, 0.016, 0.004, gold);
    tube(R, curve([[hd[0] + 0.24, hd[1] + s * 0.05, hd[2] - 0.05], [hd[0] + 0.33, hd[1] + s * 0.2, hd[2] + 0.0], [hd[0] + 0.18, hd[1] + s * 0.36, hd[2] - 0.05 + 0.05 * Math.sin(c + 1)]], 4), (k) => 0.014 - 0.009 * k, gold);
    sheet(R, [hd[0] - 0.05, hd[1] + s * 0.1, hd[2] + 0.01], norm([-0.6, s, 0.35]), norm([-0.3, 0, 1]), [[0, 0.04], [0.2, 0.1], [0.14, 0], [0.16, -0.08], [0, -0.05]], cloudD);
  }
  stare(R, [hd[0] + 0.02, hd[1], hd[2] + 0.04], 0.12, bolt, { spread: 0.62, w: 3, h: 2, glow: 3.5 });
  R.glowAt(0.3, 0, 0.95, 12 + p.phase * 4 + w * 10, bolt);
  R.mark('head', hd[0], 0, hd[2] + 0.5);
  R.mark('hit', hd[0] + 0.26, 0, hd[2] - 0.1);
}

// ---------------------------------------------------------------- crypts, abyss

/** Bone king: gold on bare bone, a crown grown too tall, the soul burning behind the ribs. */
function boneKing(R: Raster, p: MPose): void {
  const w = p.wind;
  const soul = em('#8affc8');
  const hot = em('#eafff4');
  const gold = mat('#c8a040', { shiny: true });
  const robe = mat('#4c2f5e');
  const robeD = mat('#2e1c3c');
  const b = p.breath;
  const L = 0.58;
  cape(R, p, 1.02, 0.25, 0.94, robe, { ragged: true, flare: 1.5, f: -0.1, fx: (s) => (s.t > 0.78 && Math.sin(s.v * 17) * Math.sin(s.t * 40) > 0.72 ? null : Math.abs(Math.abs(s.v) - 0.86) < 0.07 ? gold : Math.abs(Math.sin(s.v * 8)) < 0.13 ? robeD : undefined) });
  const o = folk(R, p, {
    skin: BONE, legs: BONE, boot: BONE_DARK, top: INK, sleeve: BONE, glove: BONE, leg: L, sh: 1.5, body: 0.92, limb: 0.78, headR: 0.112, arm: 1.35,
    legFx: (s) => (s.t > 0.8 ? gold : Math.abs(s.nr) < 0.15 ? BONE_DARK : undefined),
    sleeveFx: (s) => (s.t > 0.62 ? (Math.sin(s.t * 30) > 0.6 ? GOLD_DARK : gold) : undefined),
    topFx: (s) => (noise(s.f, s.r, s.u + cyc(p), 18) < 0.42 ? soul : noise(s.f, s.r, s.u, 26) < 0.3 ? hot : mat('#123c34')),
    skirt: { len: 0.36, flare: 0.19, m: robe, ragged: true, fx: (s) => (s.nf > 0.4 && Math.abs(s.r) < 0.03 ? null : Math.abs(Math.sin(s.r * 26)) < 0.17 ? robeD : s.u > L + 0.05 ? gold : undefined) },
    hands: [lerpV([0.18, -0.34, -0.24], [0.34, -0.3, 0.02], w), lerpV([0.24, 0.32, -0.2], [-0.02, 0.24, 0.42], w)],
  });
  const h = o.head;
  // rib cage over the fire
  for (let i = 0; i < 5; i++) {
    const u = L + 0.1 + i * 0.062 + b;
    const q = 0.13 + 0.035 * Math.sin((i / 4) * 2.4);
    for (const s of [-1, 1]) tube(R, path(6, (k) => [-0.1 + 0.26 * Math.sin(k * 2.2), s * q * Math.sin(k * Math.PI * 0.86 + 0.18) * 1.1, u - k * 0.035]), (k) => 0.021 - 0.006 * k, i % 2 ? BONE : BONE_DARK);
  }
  R.capsule(0.155, 0, L + 0.14 + b, 0.15, 0, L + 0.34 + b, 0.018, 0.022, BONE);
  R.glowAt(0.08, 0, L + 0.22 + b, 16 + p.phase * 6 + w * 8, soul);
  // pauldrons: gilded skulls
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.sphere(a[0], a[1] * 1.08, a[2] + 0.02, 0.115, gold, (q) => (q.nu < -0.1 ? null : Math.abs(q.nu - 0.05) < 0.12 ? GOLD_DARK : undefined));
    skull(R, [a[0] + 0.05, a[1] * 1.12, a[2] + 0.07], 0.07, p.phase >= 2 ? soul : null, 0, gold);
    for (let i = 0; i < 2; i++) R.capsule(a[0] - 0.02, a[1] * (1.2 + i * 0.12), a[2] + 0.09 - i * 0.05, a[0] - 0.05, a[1] * (1.45 + i * 0.22), a[2] + 0.24 - i * 0.12, 0.026, 0.004, BONE);
    // finger bones on the free hand
    const hd = s < 0 ? o.hl : o.hr;
    if (s < 0) for (const k of [-1, 0, 1]) R.capsule(...hd, hd[0] + 0.1, hd[1] + k * 0.035, hd[2] - 0.05 + w * 0.12, 0.014, 0.005, BONE, undefined, k > -1);
  }
  skull(R, h, 0.128, soul, w * 0.8);
  // tall crown, one point broken off; burns in the last stage
  crownOf(R, [h[0] - 0.015, 0, h[2] + 0.075], 0.125, 0.24, gold, soul, 8, 1.55);
  if (p.phase >= 3) for (let i = 0; i < 5; i++) flame(R, [h[0] - 0.02 + 0.09 * Math.cos(i * 1.26), 0.09 * Math.sin(i * 1.26), h[2] + 0.12], 0.26, 0.045, p, i, soul, hot);
  for (const s of [-1, 1]) R.capsule(h[0] - 0.05, s * 0.1, h[2] - 0.02, h[0] - 0.08, s * 0.14, h[2] - 0.26, 0.035, 0.008, mat('#d8d4c8'));
  // greatsword of black iron with a green heart
  const d: V3 = lerpV([0.5, 0.35, -0.42], [-0.25, -0.1, 1], w);
  const tip = blade(R, o.hr, d, 0.72, 0.062, mat('#56606c', { shiny: true }), { core: soul, guard: gold, edge: STEEL, grip: INK });
  R.sphere(...add(o.hr, mul(norm(d), 0.045)), 0.034, soul);
  R.glowAt(...lerpV(o.hr, tip, 0.6), 9, soul);
  // souls circling: more as he weakens
  motes(R, p, [0, 0, 0.5], 0.5, 2 + p.phase * 2, soul, { h: 0.2, px: 3, glow: 3 });
  R.mark('head', h[0], 0, h[2] + 0.46);
  R.mark('hit', ...tip);
}

/** Demon king: four horns, a signed coat of contracts, wings folded like a mantle, a sceptre of standing fire. */
function demonKing(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#d2483c');
  const skinD = mat('#6a1424');
  const coat = mat('#2e2030');
  const lining = mat('#8a1c34');
  const gold = mat('#d8a840', { shiny: true });
  const lava = em('#ff5a2a');
  const rage = p.phase >= 3;
  for (const s of [-1, 1]) skinWing(R, [-0.12, s * 0.12, 1.0 + p.breath], s, 0.92, 0.42 + w * 0.5 + 0.05 * osc(p), skinD, mat('#5c1830'), { back: 0.75, tall: 0.95, torn: rage, vein: p.phase >= 2 ? lava : mat('#7a2440') });
  tube(R, curve([[-0.06, 0, 0.6], [-0.3, 0.03, 0.34], [-0.52, osc(p) * 0.1, 0.18], [-0.74, 0.1 + osc(p) * 0.14, 0.26]], 4), (k) => 0.05 * (1 - k) + 0.014, skin);
  sheet(R, [-0.74, 0.1 + osc(p) * 0.14, 0.26], [-1, 0, 0.5], [0, 1, 0.2], [[-0.02, 0], [0.03, 0.07], [0.15, 0], [0.03, -0.07]], skinD);
  const o = folk(R, p, {
    skin, legs: coat, boot: mat('#1c1218', { shiny: true }), top: coat, sleeve: coat, glove: skin, leg: 0.58, sh: 1.5, body: 1.2, limb: 1.14, headR: 0.126, arm: 1.3,
    topFx: (s) => (s.nf > 0.3 && Math.abs(s.r) < 0.05 + (s.u - 0.7) * 0.16 ? (s.u > 0.86 ? skin : Math.abs(s.r) < 0.015 && Math.sin(s.u * 60) > 0.2 ? gold : lining) : s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.065 - (s.u - 0.7) * 0.16) < 0.014 ? gold : undefined),
    sleeveFx: (s) => (s.t > 0.82 ? gold : s.t > 0.68 ? lining : undefined),
    legFx: phased(p, lava, undefined),
    // long coat open in front, sigils of contracts along the hem
    skirt: { len: 0.46, flare: 0.24, m: coat, fx: (s) => (s.nf > 0.5 && Math.abs(s.r) < 0.075 ? null : s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.095) < 0.016 ? gold : s.u < 0.17 ? gold : s.u < 0.27 && Math.sin(Math.atan2(s.r, s.f) * 14) * Math.sin(s.u * 75) > 0.35 ? lava : s.u > 0.58 && s.u < 0.625 ? gold : undefined) },
    hands: [lerpV([0.22, -0.32, -0.14], [0.34, -0.26, 0.14], w), lerpV([0.18, 0.34, -0.1], [0.06, 0.28, 0.32], w)],
  });
  const h = o.head;
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.sphere(a[0], a[1] * 1.08, a[2] + 0.02, 0.12, gold, (q) => (q.nu < 0.0 ? null : Math.abs(Math.sin(Math.atan2(q.nr, q.nf) * 4)) < 0.2 ? GOLD_DARK : undefined));
    for (let i = 0; i < 3; i++) R.capsule(a[0] + 0.05 - i * 0.06, a[1] * 1.25, a[2] + 0.08, a[0] + 0.06 - i * 0.09, a[1] * 1.55, a[2] + 0.2, 0.026, 0.004, mat('#2a1a20'));
    // standing collar
    sheet(R, [h[0] - 0.08, s * 0.05, h[2] - 0.16], [0.06, s * 0.17, 0.03], [-0.06, s * 0.09, 0.26], [[0, 0], [1, 0], [1.2, 0.5], [0.5, 0.8], [0, 0.6]], coat, (q) => (q.v > 0.52 || q.t > 1.02 ? gold : undefined));
  }
  // jaw, pointed beard, fangs
  R.capsule(h[0] + 0.05, 0, h[2] - 0.06, h[0] + 0.09, 0, h[2] - 0.08, 0.075, 0.06, skin);
  tube(R, curve([[h[0] + 0.1, 0, h[2] - 0.11], [h[0] + 0.13, 0, h[2] - 0.2], [h[0] + 0.09, 0, h[2] - 0.29]], 3), (k) => 0.05 - 0.043 * k, INK);
  for (const s of [-1, 1]) {
    R.capsule(h[0] + 0.14, s * 0.035, h[2] - 0.09, h[0] + 0.155, s * 0.04, h[2] - 0.045, 0.013, 0.003, IVORY);
    R.capsule(h[0] + 0.1, s * 0.02, h[2] + 0.035, h[0] + 0.075, s * 0.085, h[2] + 0.06, 0.018, 0.012, skinD);
    R.newPart();
    R.tri(h[0], s * 0.1, h[2] + 0.02, h[0] - 0.03, s * 0.1, h[2] - 0.05, h[0] - 0.09, s * 0.24, h[2] + 0.05, skin);
  }
  // two great horns sweeping up, two curling down
  const horn = mat('#3a2a30');
  const ringed = (_s: Sample, k: number) => (k > 0.86 ? lava : Math.sin(k * 46) > 0.75 ? mat('#6e5450') : undefined);
  for (const s of [-1, 1]) {
    tube(R, curve([[h[0] + 0.02, s * 0.06, h[2] + 0.08], [h[0] - 0.02, s * 0.2, h[2] + 0.17], [h[0] - 0.04, s * 0.29, h[2] + 0.36], [h[0] + 0.05, s * 0.23, h[2] + 0.56]], 4), (k) => 0.052 * (1 - k) + 0.006, horn, ringed);
    tube(R, curve([[h[0] - 0.03, s * 0.09, h[2] + 0.04], [h[0] - 0.1, s * 0.2, h[2] + 0.04], [h[0] - 0.05, s * 0.26, h[2] - 0.1], [h[0] + 0.08, s * 0.23, h[2] - 0.13]], 4), (k) => 0.04 * (1 - k) + 0.005, horn, ringed);
  }
  ring(R, [h[0], 0, h[2] + 0.065], [1, 0, 0.1], [0, 1, 0], 0.103, 0.017, gold, { n: 16 });
  crystal(R, [h[0] + 0.105, 0, h[2] + 0.07], [0.25, 0, 1], 0.1, 0.026, lava, 4);
  // brow in shadow, so the eyes burn
  for (const s of [-1, 1]) R.capsule(h[0] + 0.118, s * 0.02, h[2] + 0.01, h[0] + 0.085, s * 0.085, h[2] + 0.02, 0.022, 0.018, INK);
  stare(R, h, 0.142, em('#ffe04a'), { spread: 0.38, w: 3, h: 2, glow: 4 });
  // sceptre, and a contract burning in the other hand
  const d: V3 = lerpV([0.1, 0.08, 1], [0.35, -0.1, 1], w);
  const nd = norm(d);
  const top = pole(R, o.hr, d, 0.58, 0.44, mat('#1e1418'), 0.022);
  for (const k of [0.1, 0.3, -0.35]) R.sphere(...add(o.hr, mul(nd, k)), 0.034, gold);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    tube(R, curve([top, add(top, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.07]), add(top, [Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.2])], 2), (k) => 0.021 - 0.014 * k, gold);
  }
  R.sphere(...add(top, [0, 0, 0.08]), 0.062, FIRE_HOT);
  for (let i = 0; i < 3; i++) flame(R, add(top, [0.03 * Math.cos(i * 2.1), 0.05 * Math.sin(i * 2.1), 0.08]), 0.3 + w * 0.1, 0.06, p, i);
  R.glowAt(...add(top, [0, 0, 0.12]), 18 + w * 12, lava);
  flame(R, add(o.hl, [0.03, 0, 0.05]), 0.16 + w * 0.2, 0.055 + w * 0.03, p, 1);
  R.glowAt(...o.hl, 7 + w * 12, FIRE);
  if (rage) for (const s of [-1, 1]) flame(R, [h[0] - 0.04, s * 0.29, h[2] + 0.36], 0.18, 0.04, p, 3 + s);
  R.mark('head', h[0], 0, h[2] + 0.58);
  R.mark('hit', ...add(top, [0, 0, 0.1]));
}

// ---------------------------------------------------------------- heaven, fallen gods

/** Gate warden: he carries the two leaves of the gate as shields; light stands where his face would be. */
function gateWarden(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.1, 0.02);
  const white = mat('#f0e8d4');
  const shade = mat('#c0b494');
  const gold = mat('#e0b040', { shiny: true });
  const blue = mat('#5a80b8');
  const light = p.phase >= 2 ? em('#ffd27a') : em('#fff3b0');
  // small stacked wings of the seal, folded behind
  for (const s of [-1, 1]) {
    featherWing(R, [-0.1, s * 0.08, 0.98], s, 0.62, 0.95 + 0.06 * Math.sin(c), shade, white, gold, { back: 0.55, n: 7 });
    featherWing(R, [-0.1, s * 0.08, 0.86], s, 0.5, 0.1 + 0.05 * Math.sin(c + 0.6), shade, white, gold, { back: 0.6, n: 6 });
  }
  const o = folk(R, { ...p, amp: 0 }, {
    skin: light, legs: white, boot: white, noLegs: true, top: white, sleeve: white, glove: gold, leg: 0.62, sh: 1.45, body: 1.25, limb: 1.15, headR: 0.112, arm: 1.25,
    topFx: phased(p, light, (s) => (s.nf > 0.4 && Math.abs(s.r) < 0.03 ? blue : Math.abs(s.u - 0.74) < 0.022 || (s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.045) < 0.012) ? gold : undefined)),
    sleeveFx: (s) => (s.t > 0.55 ? gold : undefined),
    skirt: { len: 0.6, flare: 0.25, m: white, fx: (s) => (s.u < 0.02 + 0.025 * Math.abs(Math.sin(Math.atan2(s.r, s.f) * 5)) ? null : s.u < 0.11 ? gold : s.nf > 0.4 && Math.abs(s.r) < 0.06 ? (Math.abs(s.r) > 0.045 ? gold : blue) : Math.abs(Math.sin(Math.atan2(s.r, s.f) * 8)) < 0.16 ? shade : undefined) },
    hands: [lerpV([0.24, -0.24, -0.14], [0.2, -0.46, 0.0], w), lerpV([0.24, 0.24, -0.14], [0.2, 0.46, 0.0], w)],
  });
  const h = o.head;
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    for (let i = 0; i < 3; i++) R.sphere(a[0], a[1] * (1.05 + i * 0.1), a[2] + 0.05 - i * 0.055, 0.115 - i * 0.012, i % 2 ? white : gold, (q) => (q.nu < -0.05 ? null : undefined));
  }
  // closed helm with a door for a visor
  R.sphere(h[0], 0, h[2], 0.138, white, (s) => (s.nf > 0.35 && Math.abs(s.nr) < 0.42 && s.nu < 0.45 ? (Math.abs(s.nr) < 0.1 + w * 0.2 ? light : Math.abs(s.nr) > 0.33 || s.nu > 0.36 ? gold : shade) : Math.abs(s.nr) < 0.1 ? gold : undefined));
  R.glowAt(h[0] + 0.13, 0, h[2], 9 + w * 14, light);
  for (let i = 0; i < 5; i++) R.capsule(h[0] - 0.02 - i * 0.035, 0, h[2] + 0.13 - i * 0.014, h[0] - 0.05 - i * 0.06, 0, h[2] + 0.31 - i * 0.045, 0.028, 0.008, gold);
  // halo: gate arch and turning ring
  ring(R, [h[0] - 0.13, 0, h[2] + 0.03], [0, 1, 0], [0, 0, 1], 0.31, 0.018, gold, { n: 32, fx: (a) => (Math.sin(a * 8 + c) > 0.6 ? light : undefined) });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + c / 8;
    const q: V3 = [h[0] - 0.13, Math.cos(a) * 0.31, h[2] + 0.03 + Math.sin(a) * 0.31];
    R.capsule(...q, q[0], q[1] + Math.cos(a) * 0.09, q[2] + Math.sin(a) * 0.09, 0.02, 0.005, i % 2 ? gold : light);
  }
  // the gate leaves
  for (const s of [-1, 1]) {
    const hd = s < 0 ? o.hl : o.hr;
    const yaw = s * lerpV([0.55, 0, 0], [0.12, 0, 0], w)[0];
    const ax: V3 = [-Math.sin(yaw) * s * s, Math.cos(yaw), 0];
    const ctr: V3 = [hd[0] + 0.09, hd[1] + s * 0.08, hd[2] - 0.04];
    const nrm: V3 = [Math.cos(yaw), Math.sin(yaw), 0];
    // leaf with an arched top on the outer side; hinge gold outside
    const face = (q: Sample): Mat | undefined => {
      const x = q.t * s;
      if (Math.abs(q.t) > 0.86 || q.v < -0.92 || q.v > 0.98 - (x > 0 ? x * x * 0.32 : 0) ) return gold;
      if (Math.abs(q.v - 0.05) < 0.045 || Math.abs(q.t) < 0.06) return gold;
      if (Math.hypot(q.t, (q.v - 0.05) * 2.1) < 0.36) return Math.hypot(q.t, (q.v - 0.05) * 2.1) < 0.24 ? light : gold;
      const px = (Math.abs(q.t) - 0.45) / 0.3;
      const py = (Math.abs(q.v - 0.05) - 0.5) / 0.33;
      return Math.max(Math.abs(px), Math.abs(py)) > 0.8 && Math.max(Math.abs(px), Math.abs(py)) < 1 ? shade : Math.hypot(px, py) < 0.42 ? blue : undefined;
    };
    const poly: [number, number][] = [[-1, -1], [1, -1], [1, s > 0 ? 0.7 : 1.1], [s > 0 ? 0.6 : 0.6, s > 0 ? 0.95 : 1.12], [s > 0 ? -0.6 : -0.6, s > 0 ? 1.12 : 0.95], [-1, s > 0 ? 1.1 : 0.7]];
    sheet(R, add(ctr, mul(nrm, -0.045)), mul(ax, 0.215), [0, 0, 0.43], poly, shade, (q) => (Math.abs(q.t) > 0.86 || Math.abs(q.v) > 0.93 ? GOLD_DARK : Math.abs(q.v) < 0.06 || Math.abs(q.v - 0.55) < 0.05 || Math.abs(q.v + 0.55) < 0.05 ? GOLD_DARK : undefined), -0.4);
    sheet(R, ctr, mul(ax, 0.21), [0, 0, 0.42], poly, white, face, 0.6);
    R.capsule(ctr[0] + ax[0] * 0.21 * s, ctr[1] + ax[1] * 0.21 * s, ctr[2] - 0.42, ctr[0] + ax[0] * 0.21 * s, ctr[1] + ax[1] * 0.21 * s, ctr[2] + 0.33, 0.026, 0.026, gold);
  }
  if (w > 0.15) {
    crystal(R, [0.3, 0, 0.32], [0, 0, 1], 0.55 * w + 0.1, 0.04, light, 6, 0.5);
    R.glowAt(0.3, 0, 0.6, 26 * w, light);
  }
  // key ring at the belt
  ring(R, [0.17, 0.12, 0.6], [0, 1, 0], [0, 0, 1], 0.045, 0.01, gold, { n: 12 });
  R.mark('head', h[0], 0, h[2] + 0.45);
  R.mark('hit', 0.35, 0, 0.6);
}

/** Ishkara: goddess of the hearth, burnt through. Hair of fire, a gown of ash with embers in its folds, the last brazier in her hands. */
function fallenIshkara(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#8a4a3a');
  const ash = mat('#4e4048');
  const ashD = mat('#2e252c');
  const ember = em('#ff7a2a');
  const hot = em('#ffd27a');
  const gold = mat('#d89a48', { shiny: true });
  const shawl = mat('#b8442c');
  const crack = (s: Sample) => (Math.abs(Math.sin(s.f * 39 + s.u * 21) + Math.sin(s.r * 35 - s.u * 27)) < 0.12 + p.phase * 0.05 ? ember : undefined);
  const o = folk(R, p, {
    skin, legs: ash, boot: ash, noLegs: true, top: shawl, sleeve: shawl, glove: skin, leg: 0.62, sh: 1.05, body: 1.04, limb: 0.94, headR: 0.108, arm: 1.1,
    topFx: (s) => (Math.abs(s.u - 0.74) < 0.025 ? gold : Math.abs(s.r + (s.u - 0.85) * 0.8) < 0.02 && s.nf > 0 ? gold : undefined),
    sleeveFx: (s) => (s.t > 0.75 ? gold : Math.sin(s.t * 34) > 0.8 ? mat('#7a2820') : undefined),
    headFx: (s) => (s.nf > 0.2 && Math.abs(Math.sin(s.nr * 9 + s.nu * 4) + s.nu * 1.2) < 0.14 && s.nr > 0.1 ? ember : undefined),
    skirt: {
      len: 0.62, flare: 0.31, m: ash, fx: (s) => {
        const a = Math.atan2(s.r, s.f);
        const edge = 0.02 + 0.07 * noise(a * 3, 1, 0, 3);
        if (s.u < edge) return null;
        if (s.u < edge + 0.045) return hot;
        if (s.u < edge + 0.1) return ember;
        if (s.u > 0.62) return gold;
        const fold = Math.sin(a * 7 + s.u * 3);
        return fold > 0.93 - (0.6 - s.u) * 0.25 ? ember : fold < -0.6 ? ashD : crack(s);
      },
    },
    hands: [lerpV([0.24, -0.11, -0.17], [0.16, -0.18, 0.34], w), lerpV([0.24, 0.11, -0.17], [0.16, 0.18, 0.34], w)],
  });
  const h = o.head;
  // apron of the house keeper, keys of every home at the belt
  sheet(R, [0.17, 0, 0.62], [0, 0.085, 0], [0.12, 0, -0.36], [[-1, 0], [1, 0], [1.4, 1], [-1.4, 1]], mat('#d8b890'), (q) => (q.v > 0.84 ? ember : Math.abs(q.t) > 0.95 ? gold : Math.abs(Math.sin(q.v * 14)) < 0.12 ? gold : undefined), 0.8);
  for (let i = 0; i < 3; i++) R.capsule(0.12, 0.13 + i * 0.025, 0.63, 0.13, 0.14 + i * 0.03, 0.53 - i * 0.015, 0.012, 0.018, gold);
  // shawl over the shoulders
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.capsule(a[0] - 0.02, a[1] * 0.45, a[2] + 0.03, a[0] - 0.01, a[1] * 1.15, a[2] - 0.05, 0.085, 0.07, shawl, (q) => (q.nu < -0.2 ? null : q.t > 0.88 ? gold : undefined));
  }
  // hair: tongues of fire rising and falling back
  R.sphere(h[0] - 0.025, 0, h[2] + 0.02, 0.122, ember, (s) => (s.nf > 0.32 && s.nu < 0.5 ? null : undefined));
  for (let i = 0; i < 15; i++) {
    const a = (i / 14) * Math.PI - Math.PI / 2;
    const row = i % 2;
    const b0: V3 = [h[0] - 0.05 - row * 0.04, Math.sin(a) * 0.1, h[2] + 0.05 + Math.cos(a) * 0.055];
    const l = (0.3 + 0.12 * Math.cos(a) + 0.05 * osc(p, 2, i * 1.9)) * (1 + (p.phase - 1) * 0.18 + w * 0.2);
    const sway = 0.05 * osc(p, 1, i * 0.8);
    const e: V3 = [b0[0] - 0.12 - 0.1 * row, b0[1] + Math.sin(a) * l * 0.42 + sway, b0[2] + l * (0.55 + 0.5 * Math.cos(a))];
    tube(R, curve([b0, add(lerpV(b0, e, 0.5), [-0.05, Math.sin(a) * 0.05, 0.02]), e], 3), (k) => 0.055 * (1 - k) + 0.006, row ? ember : mat('#ff9a3a', { emissive: true }), (_s, k) => (k < 0.3 ? hot : k > 0.8 ? mat('#c8301e', { emissive: true }) : undefined));
  }
  // hearth crown: small bricks
  for (let i = 0; i < 7; i++) {
    const a = -1.35 + i * 0.45;
    box(R, [h[0] - 0.01 + Math.cos(a) * 0.115, Math.sin(a) * 0.12, h[2] + 0.075], [Math.cos(a) * 0.014, Math.sin(a) * 0.014, 0], [-Math.sin(a) * 0.023, Math.cos(a) * 0.023, 0], [0, 0, 0.026 + (i === 3 ? 0.02 : 0)], i % 2 ? gold : mat('#9a4a34'));
  }
  stare(R, h, 0.11, hot, { du: 0.002, spread: 0.4, w: 3, h: 2, glow: 3 });
  R.dot(h[0] + 0.105, 0, h[2] - 0.055, ashD, 3, 1, 4, 1, 0, 0);
  // brazier: held low, lifted for the throw
  const c: V3 = add(lerpV(o.hl, o.hr, 0.5), [0.07, 0, 0.02]);
  R.sphere(c[0], c[1], c[2] - 0.0, 0.12, gold, (s) => (s.nu > 0.15 ? null : Math.abs(s.nu + 0.1) < 0.14 ? GOLD_DARK : undefined));
  ring(R, [c[0], c[1], c[2] + 0.02], [1, 0, 0], [0, 1, 0], 0.12, 0.018, gold, { n: 18 });
  R.capsule(c[0], c[1], c[2] - 0.11, c[0], c[1], c[2] - 0.15, 0.035, 0.05, GOLD_DARK);
  for (let i = 0; i < 6; i++) R.sphere(c[0] + 0.065 * Math.cos(i * 1.05), c[1] + 0.065 * Math.sin(i * 1.05), c[2] + 0.02, 0.04, i % 2 ? ashD : ember);
  for (let i = 0; i < 4; i++) flame(R, [c[0] + 0.05 * Math.cos(i * 1.6), c[1] + 0.05 * Math.sin(i * 1.6), c[2] + 0.03], 0.2 + w * 0.24, 0.05, p, i);
  R.glowAt(c[0], c[1], c[2] + 0.1, 18 + w * 16, FIRE);
  R.glowAt(h[0] - 0.1, 0, h[2] + 0.2, 16 + p.phase * 4, ember);
  motes(R, p, [-0.05, 0, 0.6], 0.42, 4 + p.phase * 3, hot, { h: 0.4, px: 2, glow: 1.6 });
  R.mark('head', h[0], 0, h[2] + 0.42);
  R.mark('hit', c[0] + 0.1, c[1], c[2]);
}

/** Belthas: nobody remembers the face, so there is none; masks try to replace it, and everything about him is there twice. */
function fallenBelthas(R: Raster, p: MPose): void {
  const w = p.wind;
  const c = cyc(p) * TAU;
  hover(R, p, 0.12, 0.03);
  const robe = mat('#77779c');
  const robeD = mat('#4a4a6e');
  const trim = mat('#c8c8e4');
  const page = mat('#ece4d0');
  const glow = p.phase >= 2 ? em('#d8a8ff') : em('#c0c0ff');
  // the echo: his own outline half a step behind
  const ghost = (df: number, dr: number, al: number): void => {
    const g = gel('#a8a8d8', al);
    R.capsule(-0.1 + df, dr, 1.02, -0.16 + df, dr * 1.4, 0.06, 0.13, 0.2, g, (s) => (s.u < 0.05 + 0.14 * noise(Math.atan2(s.r, s.f) * 3, df, 0, 4) ? null : Math.sin(Math.atan2(s.r - dr, s.f) * 7) > 0.8 ? gel('#e0e0ff', al) : undefined));
    const dark = gel('#3c3c5c', al);
    const lean = Math.sign(dr);
    R.sphere(-0.05 + df, dr, 1.18, 0.14, g, (s) => (s.nf > 0.42 && Math.hypot(s.nr, s.nu * 0.8) < 0.6 ? dark : undefined));
    R.capsule(-0.09 + df, dr, 1.24, -0.2 + df, dr + lean * 0.05, 1.36, 0.1, 0.01, g);
    for (const e of [-1, 1]) R.sphere(0.075 + df, dr + e * 0.045, 1.19, 0.018, glow);
  };
  ghost(-0.06, -0.33 - 0.03 * Math.sin(c), 0.5);
  if (p.phase >= 2) ghost(-0.04, 0.35 + 0.03 * Math.sin(c + 1), 0.42);
  const o = folk(R, { ...p, amp: 0 }, {
    skin: INK, legs: robe, boot: robe, noLegs: true, top: robe, sleeve: robe, glove: mat('#d8d4e4'), leg: 0.62, sh: 1.2, body: 1.12, limb: 1.0, headR: 0.1, arm: 1.15,
    topFx: phased(p, glow, (s) => (s.nf > 0.3 && Math.abs(s.r) < 0.035 ? INK : s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.05) < 0.014 ? trim : undefined)),
    skirt: {
      len: 0.6, flare: 0.27, m: robe, fx: (s) => {
        const a = Math.atan2(s.r, s.f);
        const e = 0.02 + 0.15 * noise(a * 3, 2, 0, 4);
        if (s.u < e) return null;
        if (Math.abs(a) < 0.2) return Math.abs(a) > 0.14 ? trim : INK;
        if (s.u < e + 0.03) return robeD;
        // names written on the cloth, line by line
        if (s.u > 0.18 && s.u < 0.5 && Math.sin(s.u * 95) > 0.55 && Math.sin(a * 40 + Math.floor(s.u * 15) * 2.3) > -0.2) return trim;
        return Math.sin(a * 7) > 0.88 ? robeD : undefined;
      },
    },
    hands: [lerpV([0.22, -0.2, -0.13], [0.26, -0.3, 0.16], w), lerpV([0.24, 0.18, -0.12], [0.26, 0.3, 0.16], w)],
  });
  const h = o.head;
  // wide sleeves
  for (const [hd, s] of [[o.hl, -1], [o.hr, 1]] as const) {
    R.capsule(hd[0] - 0.06, hd[1] + s * 0.0, hd[2] + 0.02, hd[0] - 0.1, hd[1] + s * 0.03, hd[2] - 0.17, 0.052, 0.085, robe, (q) => (q.t > 0.86 ? trim : Math.sin(q.r * 70) > 0.8 ? robeD : undefined));
    for (const k of [-1, 0, 1]) R.capsule(...hd, hd[0] + 0.075, hd[1] + k * 0.026, hd[2] - 0.02 + w * 0.07, 0.014, 0.006, mat('#d8d4e4'), undefined, k > -1);
  }
  // deep hood around nothing
  R.sphere(h[0] - 0.01, 0, h[2] + 0.015, 0.165, robe, (s) => (s.nf > 0.5 && Math.hypot(s.nr, (s.nu + 0.1) * 0.8) < 0.62 ? (Math.hypot(s.nr, (s.nu + 0.1) * 0.8) > 0.52 ? trim : INK) : undefined));
  tube(R, curve([[h[0] - 0.08, 0, h[2] + 0.11], [h[0] - 0.2, 0, h[2] + 0.14], [h[0] - 0.3, 0.03 * Math.sin(c), h[2] + 0.02]], 3), (k) => 0.09 * (1 - k) + 0.012, robe);
  R.capsule(o.chest[0], -0.13, o.chest[2] + 0.09, o.chest[0], 0.13, o.chest[2] + 0.09, 0.09, 0.09, robeD, (s) => (s.nu < -0.3 ? null : undefined));
  R.glowAt(h[0] + 0.13, 0, h[2], 5 + w * 10, glow);
  // masks: joy, grief, anger, sleep, circling him; one drifts before the empty hood
  const mask = (q: V3, a: number, sz: number, mood: number): void => {
    const nx: V3 = [Math.cos(a), Math.sin(a), 0];
    const ax: V3 = [-nx[1] * sz, nx[0] * sz, 0];
    const poly: [number, number][] = [[-0.75, 0.9], [0, 1.05], [0.75, 0.9], [0.9, 0.2], [0.55, -0.7], [0, -1.05], [-0.55, -0.7], [-0.9, 0.2]];
    sheet(R, add(q, mul(nx, -0.02)), mul(ax, 1.08), [0, 0, sz * 1.32], poly, robeD, undefined, -0.2);
    sheet(R, q, ax, [0, 0, sz * 1.25], poly, mood % 2 ? page : mat('#d0c4dc'), (s) => {
      const x = Math.abs(s.t);
      const slope = mood === 0 ? (x - 0.42) * 0.5 : mood === 1 ? -(x - 0.42) * 0.6 : mood === 2 ? (x - 0.42) * 1.1 : 0;
      if (Math.abs(x - 0.42) < 0.22 && Math.abs(s.v - 0.25 - slope) < (mood === 3 ? 0.07 : 0.15)) return mood === 3 ? INK : p.phase >= 2 ? glow : INK;
      const m = mood === 0 ? -0.55 + x * x * 0.9 : mood === 1 ? -0.35 - x * x * 0.9 : -0.45;
      if (x < 0.42 && Math.abs(s.v - m) < 0.1) return INK;
      return mood === 2 && Math.abs(s.t - 0.1 - s.v * 0.15) < 0.05 && s.v > 0.35 ? INK : x > 0.35 && x < 0.5 && s.v < 0.05 && s.v > -0.25 && mood === 1 ? glow : undefined;
    }, 0.4);
  };
  const n = 3 + p.phase;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + c / n;
    mask([Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.78 + 0.07 * Math.sin(c + i * 2)], a, 0.095, i % 4);
  }
  mask([h[0] + lerpV([0.16, 0, 0], [0.3, 0, 0], w)[0], 0, h[2] - 0.01 - w * 0.03], 0, 0.085, 3);
  // book of names, pages leaving it
  const b: V3 = add(o.hl, [0.08, 0.02, 0.04]);
  box(R, b, [0.05, 0, 0.02], [0, 0.085, 0], [-0.012, 0, 0.022], robeD, (s) => (s.nu > 0.5 ? (Math.sin(s.t * 14) > 0.4 ? trim : page) : undefined));
  for (let i = 0; i < 3; i++) {
    const k = (p.e + i / 3) % 1;
    sheet(R, add(b, [-0.05 - k * 0.12, -0.05 - k * 0.12 + 0.04 * Math.sin(k * 9), 0.06 + k * 0.42]), norm([0.4, 1, 0.3 * Math.sin(k * 8)]), norm([0.4, -0.3, 1]), [[-0.03, -0.04], [0.03, -0.04], [0.03, 0.04], [-0.03, 0.04]], page, (q) => (Math.sin(q.v * 260) > 0.5 ? robeD : undefined));
  }
  R.mark('head', h[0], 0, h[2] + 0.28);
  R.mark('hit', 0.36, 0, 0.8);
}

/** Morvath: god of the oath he broke. Black plate, the split seal on his breast, half a halo, one wing left. */
function fallenMorvath(R: Raster, p: MPose): void {
  const w = p.wind;
  const arm = mat('#3a3150', { shiny: true });
  const armL = mat('#5e5478', { shiny: true });
  const gold = mat('#c8b060', { shiny: true });
  const void1 = em('#a04aff');
  const oath = em('#ffe9a8');
  const cloth = mat('#5a1e3c');
  cape(R, p, 1.03, 0.26, 0.92, cloth, { ragged: true, flare: 1.45, f: -0.11, fx: (s) => (s.t > 0.82 && noise(s.v * 4, s.t * 9, 0, 1) < 0.4 ? mat('#2c0e22') : Math.abs(Math.sin(s.v * 8)) < 0.13 ? mat('#3a1228') : undefined) });
  featherWing(R, [-0.12, -0.13, 1.0], -1, 1.0, 0.55 + 0.1 * osc(p) + w * 0.35, mat('#2c2440'), armL, void1, { back: 0.45, n: 11, bare: p.phase >= 3 ? 0.22 : 0.06 });
  // stump of the other wing, still burning
  R.capsule(-0.12, 0.13, 0.99, -0.22, 0.28, 1.1, 0.055, 0.03, armL);
  for (let i = 0; i < 3; i++) R.capsule(-0.2, 0.24 + i * 0.02, 1.07, -0.3 - i * 0.02, 0.33 + i * 0.03, 1.12 - i * 0.07, 0.018, 0.004, i === 1 ? void1 : mat('#2c2440'));
  R.glowAt(-0.23, 0.29, 1.1, 8, void1);
  const crack = phased(p, void1, undefined);
  const o = folk(R, p, {
    skin: INK, legs: arm, boot: arm, top: arm, sleeve: arm, glove: armL, leg: 0.59, sh: 1.45, body: 1.24, limb: 1.2, headR: 0.108, arm: 1.3,
    topFx: (s) => (Math.abs(s.u - 0.7) < 0.022 ? gold : crack(s)),
    legFx: (s) => (s.t > 0.82 ? armL : s.nf > 0.7 && Math.abs(s.nr) < 0.14 ? gold : crack(s)),
    sleeveFx: (s) => (s.t > 0.55 ? (s.t > 0.9 || s.t < 0.62 ? gold : armL) : undefined),
    skirt: { len: 0.33, flare: 0.21, m: arm, fx: (s) => (s.nf > 0.55 && Math.abs(s.r) < 0.055 ? (Math.abs(s.r) > 0.04 ? gold : cloth) : s.u < 0.3 ? gold : Math.abs(Math.sin(Math.atan2(s.r, s.f) * 5)) < 0.12 ? INK : undefined) },
    hands: [lerpV([0.18, -0.34, -0.22], [0.34, -0.24, 0.08], w), lerpV([0.24, 0.3, -0.18], [0.0, 0.2, 0.44], w)],
  });
  const h = o.head;
  // seal of the oath, broken in two halves that no longer meet
  const sc: V3 = [o.chest[0] + 0.155, 0, o.chest[2] - 0.02];
  for (const s of [-1, 1])
    sheet(R, add(sc, [0, s * 0.012, s * 0.014]), [0, 0.1, 0], [0.01, 0, 0.1], s < 0 ? [[-0.05, 1], [-0.75, 0.68], [-1, 0], [-0.7, -0.7], [-0.15, -1], [0.1, -0.4], [-0.15, 0.1], [0.1, 0.5]] : [[0.05, 1], [0.15, 0.5], [-0.1, 0.1], [0.15, -0.4], [-0.1, -1], [0.7, -0.7], [1, 0], [0.75, 0.68]], gold, (q) => (Math.hypot(q.t, q.v) < 0.68 && Math.hypot(q.t, q.v) > 0.5 ? GOLD_DARK : Math.hypot(q.t, q.v) < 0.24 ? oath : undefined), 1.2);
  R.glowAt(...sc, 7 + p.phase * 2, void1);
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    for (let i = 0; i < 3; i++) R.sphere(a[0], a[1] * (1.06 + i * 0.12), a[2] + 0.055 - i * 0.055, 0.125 - i * 0.014, i % 2 ? arm : armL, (q) => (q.nu < -0.08 ? null : q.nu < 0.08 ? gold : undefined));
    R.capsule(a[0], a[1] * 1.15, a[2] + 0.14, a[0] - 0.05, a[1] * 1.42, a[2] + 0.33, 0.034, 0.005, armL);
  }
  // helm: T slit, swept wings of iron, broken halo behind
  R.sphere(h[0], 0, h[2] + 0.008, 0.138, armL, (s) => (s.nf > 0.4 && ((Math.abs(s.nu - 0.08) < 0.1 && Math.abs(s.nr) < 0.55) || (Math.abs(s.nr) < 0.08 && s.nu < 0.08 && s.nu > -0.75)) ? (Math.abs(s.nu - 0.08) < 0.1 && Math.abs(s.nr) > 0.12 ? void1 : INK) : Math.abs(s.nr) < 0.1 && s.nu > 0.2 ? gold : undefined));
  R.capsule(h[0] + 0.08, 0, h[2] - 0.09, h[0] + 0.12, 0, h[2] - 0.13, 0.055, 0.025, arm);
  R.glowAt(h[0] + 0.13, 0, h[2] + 0.01, 7, void1);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) R.capsule(h[0] - 0.01, s * 0.12, h[2] + 0.06 - i * 0.04, h[0] - 0.15 - i * 0.02, s * (0.2 + i * 0.025), h[2] + 0.27 - i * 0.1, 0.026, 0.005, i % 2 ? gold : armL);
  const hc: V3 = [h[0] - 0.14, 0, h[2] + 0.1];
  ring(R, hc, [0, 1, 0], [0, 0, 1], 0.29, 0.022, oath, { n: 24, from: 0.75, to: 3.5 });
  ring(R, add(hc, [0.02, 0.05 + 0.01 * osc(p), -0.07]), [0, 1, 0], [0, 0, 1], 0.29, 0.02, mat('#8a7a50', { shiny: true }), { n: 8, from: -0.55, to: 0.35 });
  R.glowAt(hc[0], -0.1, hc[2] + 0.25, 11, oath);
  // sword of the oath: the blade is cracked, light still leaks out
  const d: V3 = lerpV([0.55, 0.22, -0.5], [-0.3, -0.25, 1], w);
  const tip = blade(R, o.hr, d, 0.8, 0.066, arm, { core: oath, edge: void1, guard: gold, grip: cloth });
  const nd = norm(d);
  R.sphere(...add(o.hr, mul(nd, -0.09)), 0.032, gold);
  for (const k of [0.35, 0.6]) R.capsule(...add(o.hr, add(mul(nd, k), [0, -0.05, 0.02])), ...add(o.hr, add(mul(nd, k + 0.08), [0, 0.05, -0.01])), 0.01, 0.006, oath);
  R.glowAt(...lerpV(o.hr, tip, 0.55), 12 + w * 6, oath);
  if (p.phase >= 2) motes(R, p, [0, 0, 0.7], 0.52, 3 + p.phase * 2, void1, { h: 0.35, px: 3, glow: 2.4 });
  R.mark('head', h[0], 0, h[2] + 0.44);
  R.mark('hit', ...tip);
}

export const BOSS_ART: LayerArtSet = {
  moth_queen: { top: 1.45, ext: 1.0, half: 0.8, fly: 0.22, loop: 95, noFall: true, icon: '🦋', draw: mothQueen },
  rootgnawer: { top: 1.25, ext: 1.05, half: 0.75, stride: 2.6, icon: '🐀', draw: rootgnawer },
  blind_drake: { top: 1.15, ext: 1.15, half: 0.8, stride: 2.6, icon: '🐉', draw: blindDrake },
  slime_emperor: { top: 1.1, ext: 0.75, half: 0.55, noFall: true, stride: 2, icon: '👑', draw: slimeEmperor },
  medusa_queen: { top: 1.45, ext: 0.75, half: 0.52, icon: '🐍', draw: medusaQueen },
  reef_king_crab: { top: 1.05, ext: 1.0, half: 0.8, stride: 4, icon: '🦀', draw: reefKingCrab },
  leviathan: { top: 1.45, ext: 1.15, half: 0.85, loop: 140, icon: '🐉', draw: leviathan },
  storm_matriarch: { top: 1.4, ext: 1.2, half: 0.95, loop: 130, icon: '🐲', draw: stormMatriarch },
  bone_king: { top: 1.6, ext: 0.85, half: 0.5, icon: '👑', draw: boneKing },
  demon_king: { top: 1.6, ext: 0.95, half: 0.7, icon: '😈', draw: demonKing },
  gate_warden: { top: 1.55, ext: 0.85, half: 0.7, fly: 0.1, noFall: true, icon: '⛩️', draw: gateWarden },
  fallen_ishkara: { top: 1.55, ext: 0.75, half: 0.5, loop: 110, icon: '🔥', draw: fallenIshkara },
  fallen_belthas: { top: 1.45, ext: 0.75, half: 0.55, fly: 0.12, noFall: true, icon: '🎭', draw: fallenBelthas },
  fallen_morvath: { top: 1.6, ext: 0.95, half: 0.6, icon: '⚖️', draw: fallenMorvath },
};
