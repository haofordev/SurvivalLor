/**
 * Outlaws and other figures that stand upright (layer monsters, 2026-12-23). They come from the same races as the peaceful people of the
 * cities, so each keeps the marks of its race (ears, beard, coils, fins, horns, fangs), but wears what no citizen wears: masks, war paint,
 * torn hems, looted plate, chains. Kit and rig: layerKit.ts.
 */
import {
  BONE, FIRE, FIRE_HOT, GOLD, GOLD_DARK, INK, IRON, IVORY, LEATHER, RUST, STEEL, STEEL_DARK, WOOD, WOOD_DARK,
  add, blade, bow, box, cape, chain, coils, curve, ears, em, featherWing, flame, folk, gel, horns, hover, lerpV, mat, mul, noise, norm, osc, plate, pole, ring, scales, shell, skinWing, spearHead, stare, tube,
  type LayerArtSet, type MPose, type Raster, type Sample, type V3,
} from './layerKit';

const PAINT = mat('#c8262a');
const CLOTH_RED = mat('#9a2424');

/** Bow archer of the Bloodthorn: torn leaf cloak, thorn crown, red hand painted over the mouth. */
function elfRenegade(R: Raster, p: MPose): void {
  const w = p.wind;
  const cloth = mat('#3f6a42');
  const dark = mat('#28402c');
  const skin = mat('#d8b48a');
  cape(R, p, 0.77, 0.15, 0.5, dark, { ragged: true, flare: 1.5, fx: (s) => (s.t > 0.5 && noise(s.v * 3, s.t * 5, 0, 2) < 0.4 ? cloth : undefined) });
  R.capsule(-0.14, 0.1, 0.52, -0.1, -0.08, 0.86, 0.045, 0.05, LEATHER, (s) => (s.t < 0.12 || Math.abs(s.t - 0.75) < 0.05 ? CLOTH_RED : undefined));
  for (let i = 0; i < 4; i++) R.capsule(-0.1 + i * 0.012, -0.06 - i * 0.022, 0.86, -0.09 + i * 0.014, -0.09 - i * 0.03, 0.97, 0.009, 0.014, i % 2 ? PAINT : IVORY);
  const o = folk(R, p, {
    skin, legs: mat('#5a4a36'), boot: mat('#3a2c20'), top: cloth, sleeve: cloth, glove: LEATHER, limb: 0.88, body: 0.92, sh: 0.95, leg: 0.46, headR: 0.108,
    legFx: (s) => (Math.abs(Math.sin(s.u * 60)) < 0.2 ? dark : undefined),
    topFx: (s) => (Math.abs(s.r + (s.u - 0.62) * 0.7) < 0.022 ? LEATHER : Math.abs(s.u - 0.52) < 0.02 ? CLOTH_RED : undefined),
    sleeveFx: (s) => (s.t > 0.5 && Math.abs(Math.sin(s.t * 14)) < 0.35 ? LEATHER : undefined),
    skirt: { len: 0.2, flare: 0.13, m: cloth, ragged: true, fx: (s) => (Math.sin(s.r * 60 + s.f * 40) > 0.75 ? dark : undefined) },
    headFx: (s) => (s.nf > 0.3 && s.nu < -0.05 ? (Math.abs(s.nr) < 0.62 && Math.sin(s.nr * 15) > -0.55 ? PAINT : undefined) : undefined),
    hands: [lerpV([0.24, -0.13, -0.16], [0.34, -0.06, 0.02], w), lerpV([0.12, 0.12, -0.2], [0.02, 0.13, 0.05], w)],
  });
  const h = o.head;
  shell(R, h, o.r, mat('#d8c890'), { face: 0.3, up: 0.55 });
  for (const s of [-1, 1]) R.capsule(h[0] - 0.05, s * 0.09, h[2] - 0.02, h[0] - 0.07, s * 0.12, h[2] - 0.25, 0.035, 0.012, mat('#d8c890'));
  ears(R, h, o.r, skin, 0.17);
  for (let i = 0; i < 7; i++) {
    const a = -1.5 + i * 0.5;
    R.capsule(h[0] + Math.cos(a) * 0.115, Math.sin(a) * 0.12, h[2] + 0.055, h[0] + Math.cos(a) * 0.15, Math.sin(a) * 0.16, h[2] + 0.14 + (i % 2) * 0.03, 0.014, 0.003, mat('#4a2a22'));
  }
  stare(R, h, o.r, mat('#e8ffb0', { flat: true }), { du: 0.012 });
  const n: V3 | null = w > 0.15 ? add(o.hr, [0.02, 0, 0]) : null;
  bow(R, add(o.hl, [0.02, 0, 0]), n, 0.31, mat('#5a2c22'), n ? IVORY : null);
  for (const k of [-1, 1]) R.capsule(o.hl[0], o.hl[1], o.hl[2] + k * 0.17, o.hl[0] + 0.07, o.hl[1], o.hl[2] + k * 0.2, 0.012, 0.003, PAINT);
  R.mark('head', h[0], 0, h[2] + 0.2);
  R.mark('hit', o.hl[0] + 0.14, o.hl[1], o.hl[2]);
}

/** Bomber of the Red Caps: tall red cap over goggles, bomb pack, fuse always lit. */
function goblinBomber(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#7a9a3a');
  const vest = mat('#6a4a30');
  R.sphere(-0.19, 0, 0.53 + p.breath, 0.17, mat('#5a4028'), (s) => (Math.abs(Math.abs(s.r) - 0.07) < 0.018 ? LEATHER : s.nu > 0.72 ? WOOD_DARK : undefined));
  for (const [r, u] of [[-0.09, 0.69], [0.08, 0.7], [0, 0.75]]) {
    R.sphere(-0.18, r!, u! + p.breath, 0.065, IRON);
    R.capsule(-0.18, r!, u! + 0.06 + p.breath, -0.2, r! * 1.3, u! + 0.12 + p.breath, 0.009, 0.007, IVORY);
  }
  const o = folk(R, p, {
    skin, legs: mat('#4a3a2c'), boot: mat('#2e241e'), top: vest, sleeve: skin, glove: mat('#8a5a32'), leg: 0.3, headR: 0.145, limb: 0.92, body: 0.98, sh: 0.98, stoop: 0.07,
    topFx: (s) => (Math.abs(Math.abs(s.r) - 0.055) < 0.014 ? IRON : s.nf > 0.4 && Math.abs(s.r) < 0.035 ? skin : undefined),
    skirt: { len: 0.1, flare: 0.13, m: vest, ragged: true },
    headFx: (s) => (s.nf > 0.72 && Math.abs(s.nr) < 0.42 && s.nu < -0.36 && s.nu > -0.58 ? (Math.sin(s.nr * 26) > 0 ? IVORY : INK) : undefined),
    hands: [lerpV([0.18, -0.12, -0.1], [0.16, -0.2, 0.02], w), lerpV([0.2, 0.1, -0.09], [-0.06, 0.14, 0.33], w)],
  });
  const h = o.head;
  ears(R, h, o.r, skin, 0.24, 0.35);
  R.capsule(h[0] + 0.12, 0, h[2] - 0.01, h[0] + 0.23, 0, h[2] - 0.05, 0.036, 0.022, skin);
  const red = mat('#c8302a');
  tube(R, curve([[h[0] - 0.01, 0, h[2] + 0.07], [h[0] - 0.03, 0, h[2] + 0.21], [h[0] - 0.13, 0.02 + osc(p) * 0.02, h[2] + 0.3], [h[0] - 0.23, 0.04 + osc(p) * 0.04, h[2] + 0.2]], 3), (k) => 0.135 * (1 - 0.85 * k), red, (_s, k) => (k < 0.12 ? mat('#8a1e1e') : undefined));
  R.sphere(h[0] - 0.24, 0.045 + osc(p) * 0.04, h[2] + 0.18, 0.035, IVORY);
  for (const s of [-1, 1]) {
    R.sphere(h[0] + 0.115, s * 0.06, h[2] + 0.045, 0.046, mat('#b08a3a', { shiny: true }), (q) => (q.nf > 0.55 && Math.hypot(q.nr, q.nu) < 0.62 ? em('#ffd07a') : undefined));
  }
  const b = lerpV([o.hr[0] + 0.07, -0.01, o.hr[2] + 0.03], add(o.hr, [0, 0, 0.12]), Math.min(1, w * 1.6));
  R.sphere(...b, 0.1, IRON, (s) => (Math.hypot(s.nf - 0.75, s.nr - 0.3) < 0.28 ? red : undefined));
  R.capsule(b[0], b[1], b[2] + 0.09, b[0] - 0.02, b[1], b[2] + 0.15, 0.022, 0.01, IVORY);
  const sp: V3 = [b[0] - 0.025, b[1], b[2] + 0.175];
  R.sphere(...sp, 0.024 + 0.008 * osc(p, 2), FIRE_HOT);
  R.glowAt(...sp, 5 + w * 5, FIRE);
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...b);
}

/** Oathbreaker: tower shield with the scratched-out clan rune, hammer, braided beard, horned helm. */
function dwarfOathbreaker(R: Raster, p: MPose): void {
  const w = p.wind;
  const mail = mat('#6f747e', { shiny: true });
  const plateM = mat('#54463e', { shiny: true });
  const beard = mat('#8a3a1c');
  cape(R, p, 0.62, 0.2, 0.4, mat('#4a2a24'), { ragged: true, flare: 1.15 });
  const o = folk(R, p, {
    skin: mat('#c89a78'), legs: mat('#4a3a30'), boot: IRON, top: mail, sleeve: mail, glove: LEATHER, leg: 0.27, headR: 0.125, sh: 1.35, body: 1.42, limb: 1.38, arm: 0.95,
    topFx: (s) => (Math.sin(s.u * 130) * Math.sin(s.r * 130 + s.f * 130) > 0.5 ? STEEL_DARK : Math.abs(s.u - 0.36) < 0.03 ? LEATHER : undefined),
    skirt: { len: 0.13, flare: 0.17, m: mat('#6a3a28'), fx: (s) => (Math.abs(Math.sin(s.r * 26)) < 0.18 ? LEATHER : undefined) },
    hands: [lerpV([0.24, -0.13, -0.2], [0.18, -0.2, -0.16], w), lerpV([0.14, 0.22, -0.17], [-0.06, 0.2, 0.26], w)],
  });
  const h = o.head;
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.sphere(a[0], a[1] * 1.08, a[2] + 0.015, 0.1, plateM, (q) => (q.nu < -0.1 ? null : Math.abs(q.nu - 0.05) < 0.12 ? RUST : undefined));
    R.capsule(a[0], a[1] * 1.15, a[2] + 0.09, a[0], a[1] * 1.35, a[2] + 0.17, 0.025, 0.004, IVORY);
  }
  R.sphere(h[0], 0, h[2] + 0.015, 0.146, plateM, (s) => (s.nu < 0.08 ? null : Math.abs(s.nr) < 0.12 || s.nu < 0.22 ? GOLD_DARK : undefined));
  R.capsule(h[0] + 0.14, 0, h[2] + 0.06, h[0] + 0.145, 0, h[2] - 0.03, 0.02, 0.016, GOLD_DARK);
  horns(R, h, 0.135, IVORY, 0.2, { out: 0.75, back: -0.1, r: 0.036, tip: BONE });
  R.sphere(h[0] + 0.07, 0, h[2] - 0.08, 0.1, beard, (s) => (Math.abs(Math.sin(s.r * 70)) < 0.25 ? mat('#5a2412') : undefined));
  for (const r of [-0.055, 0.0, 0.055]) {
    R.capsule(h[0] + 0.11, r, h[2] - 0.12, h[0] + 0.12, r * 1.5, h[2] - 0.31 + Math.abs(r), 0.04, 0.018, beard, (s) => (Math.sin(s.t * 24) > 0.75 ? mat('#5a2412') : s.t > 0.84 ? GOLD_DARK : undefined));
  }
  stare(R, h, 0.125, em('#ffb04a'), { du: 0.02, w: 1, h: 1, glow: 1 });
  const top = pole(R, o.hr, lerpV([0.5, 0.12, 0.75], [-0.25, 0.05, 1], w), 0.14, 0.3, WOOD_DARK, 0.02);
  const hd = norm(lerpV([0.5, 0.12, 0.75], [-0.25, 0.05, 1], w));
  box(R, top, mul(norm([hd[2], 0, -hd[0]]), 0.105), [0, 0.06, 0], mul(hd, 0.06), STEEL_DARK, (s) => (Math.abs(s.t) > 0.8 ? STEEL : Math.abs(s.v) > 0.8 ? RUST : undefined));
  const sh: V3 = lerpV([0.33, -0.1, 0.38], [0.24, -0.24, 0.4], w);
  plate(R, sh, 0.18, 0.29, mat('#6a4a34'), STEEL_DARK, {
    yaw: -0.25,
    fx: (s) => (Math.abs(s.t + s.v * 0.8) < 0.09 || Math.abs(s.t - s.v * 0.5 + 0.1) < 0.06 ? PAINT : Math.hypot(s.t, s.v) < 0.42 && Math.hypot(s.t, s.v) > 0.3 ? GOLD_DARK : Math.abs(Math.abs(s.t) - 0.4) < 0.04 ? WOOD_DARK : undefined),
  });
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...top);
}

/** Zealot of the Venom Fang: bone half mask under a cobra cowl, scimitar dripping venom, a healing vial at the belt. */
function lamiaZealot(R: Raster, p: MPose): void {
  const w = p.wind;
  const tail = { light: mat('#a8983a'), dark: mat('#3a3216'), belly: mat('#d8c88a') };
  const cloth = mat('#8a2440');
  const green = em('#b8ff4a');
  coils(R, p, 0.46, 0.105, 0.3, mat('#7a6a2a'), scales(tail));
  const o = folk(R, p, {
    skin: mat('#b8a060'), legs: tail.light, boot: tail.light, noLegs: true, top: cloth, sleeve: mat('#b8a060'), glove: GOLD_DARK, limb: 0.9, body: 0.92, sh: 0.98, leg: 0.5,
    topFx: (s) => (Math.abs(s.u - 0.6) < 0.018 || (s.nf > 0.4 && Math.abs(Math.abs(s.r) - (s.u - 0.6) * 0.5) < 0.014) ? GOLD : undefined),
    sleeveFx: (s) => (Math.abs(s.t - 0.5) < 0.12 ? GOLD_DARK : Math.sin(s.u * 160) * Math.sin(s.r * 160) > 0.6 ? tail.light : undefined),
    skirt: { len: 0.17, flare: 0.15, m: cloth, ragged: true, fx: (s) => (Math.abs(Math.sin(s.r * 30 + 0.5)) < 0.14 ? GOLD_DARK : undefined) },
    headFx: (s) => (s.nf > 0.2 && s.nu < 0.02 ? BONE : undefined),
    hands: [lerpV([0.17, -0.18, -0.16], [0.28, -0.14, 0.12], w), lerpV([0.18, 0.18, -0.13], [-0.03, 0.17, 0.26], w)],
  });
  const h = o.head;
  // cowl spread like a cobra hood, with the eye pattern on the back
  for (const s of [-1, 1])
    tube(R, curve([[h[0] - 0.05, s * 0.03, h[2] + 0.13], [h[0] - 0.05, s * 0.15, h[2] + 0.05], [h[0] - 0.045, s * 0.16, h[2] - 0.12], [h[0] - 0.05, s * 0.07, h[2] - 0.24]], 3), (k) => 0.05 + 0.02 * Math.sin(k * Math.PI), cloth, (q) => (q.nf > 0.55 ? mat('#5a1428') : q.nf < -0.6 && Math.hypot(q.r - s * 0.13, q.u - h[2] + 0.02) < 0.05 ? GOLD : undefined));
  shell(R, h, o.r, cloth, { face: 0.35, up: 0.5, trim: GOLD });
  for (const s of [-1, 1]) R.capsule(h[0] + 0.115, s * 0.03, h[2] - 0.05, h[0] + 0.12, s * 0.032, h[2] - 0.12, 0.011, 0.003, IVORY);
  stare(R, h, o.r, green, { du: 0.018, h: 1, w: 2 });
  const d: V3 = lerpV([0.5, 0.25, 0.6], [-0.3, 0.1, 1], w);
  const tip = blade(R, o.hr, d, 0.4, 0.028, STEEL, { edge: green, guard: GOLD, curve: 0.28 });
  for (let i = 1; i < 3; i++) R.dot(...lerpV(o.hr, tip, i * 0.32 + 0.1), green, 1, 2, 4, undefined, undefined, undefined, 1.4);
  R.sphere(o.hl[0] + 0.03, o.hl[1], o.hl[2] + 0.05, 0.045, gel('#8adf4a', 0.85));
  R.capsule(o.hl[0] + 0.03, o.hl[1], o.hl[2] + 0.08, o.hl[0] + 0.03, o.hl[1], o.hl[2] + 0.12, 0.018, 0.018, WOOD);
  if (w > 0.3) R.glowAt(o.hl[0] + 0.03, o.hl[1], o.hl[2] + 0.05, 5 * w, green);
  R.mark('head', h[0], 0, h[2] + 0.2);
  R.mark('hit', ...tip);
}

/** Drowned Company raider: brass diving helm with a lure lantern, net cloak, barbed harpoon on a line. */
function deepRaider(R: Raster, p: MPose): void {
  const w = p.wind;
  const suit = mat('#2a5a6a');
  const hide = mat('#1c3a48');
  const brass = mat('#c8a050', { shiny: true });
  const lamp = em('#4affd0');
  // net thrown over one shoulder, coiled line on the hip
  cape(R, p, 0.78, 0.16, 0.42, mat('#8a7a5a'), { flare: 1.3, ragged: true, fx: (s) => (Math.abs(Math.sin(s.t * 22 + s.v * 9)) < 0.3 || Math.abs(Math.sin(s.t * 22 - s.v * 9)) < 0.3 ? undefined : null) });
  for (const s of [-1, 1]) R.capsule(-0.13, s * 0.06, 0.5, -0.13, s * 0.06, 0.74, 0.055, 0.055, brass, (q) => (Math.abs(q.t - 0.5) < 0.1 ? RUST : undefined));
  const o = folk(R, p, {
    skin: mat('#5a9a9a'), legs: suit, boot: hide, top: suit, sleeve: suit, glove: hide, sh: 1.08, body: 1.05, limb: 1.02, headR: 0.115,
    topFx: (s) => (Math.abs(s.u - 0.55) < 0.024 ? LEATHER : s.nf > 0.3 && Math.abs(Math.sin(s.u * 48)) < 0.2 ? hide : undefined),
    legFx: (s) => (Math.abs(s.t - 0.75) < 0.14 ? brass : undefined),
    sleeveFx: (s) => (s.t > 0.8 ? brass : undefined),
    hands: [lerpV([0.2, -0.19, -0.18], [0.3, -0.18, 0.06], w), lerpV([0.14, 0.2, -0.14], [-0.12, 0.2, 0.18], w)],
  });
  const h = o.head;
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    R.sphere(a[0], a[1] * 1.1, a[2] + 0.01, 0.072, brass, (q) => (q.nu < 0 ? null : undefined));
    // forearm and calf fins
    R.newPart();
    const hd = s < 0 ? o.hl : o.hr;
    R.tri(hd[0] - 0.03, hd[1], hd[2], hd[0] - 0.12, hd[1] + s * 0.03, hd[2] + 0.13, hd[0] - 0.17, hd[1] + s * 0.07, hd[2] + 0.02, mat('#d8705a'));
  }
  ring(R, [h[0] - 0.01, 0, h[2] - 0.11], [1, 0, 0], [0, 1, 0], 0.12, 0.024, brass, { n: 14 });
  R.sphere(h[0], 0, h[2] + 0.01, 0.15, brass, (s) => {
    if (s.nf > 0.5) {
      const d = Math.hypot(s.nr, s.nu + 0.02);
      if (d < 0.5) return Math.abs(s.nr) < 0.07 || Math.abs(s.nu) < 0.05 ? RUST : hide;
      if (d < 0.64) return RUST;
    }
    return noise(s.f, s.r, s.u, 26) < 0.12 ? mat('#5a9a7a') : undefined;
  });
  stare(R, [h[0] + 0.03, 0, h[2] - 0.005], 0.135, lamp, { spread: 0.24, h: 1, w: 2 });
  tube(R, curve([[h[0] - 0.02, 0, h[2] + 0.15], [h[0] + 0.03, 0, h[2] + 0.27], [h[0] + 0.17, 0, h[2] + 0.27], [h[0] + 0.22, 0, h[2] + 0.18 + osc(p) * 0.015]], 3), (k) => 0.018 - 0.01 * k, hide);
  R.sphere(h[0] + 0.22, 0, h[2] + 0.15 + osc(p) * 0.015, 0.034, lamp);
  R.glowAt(h[0] + 0.22, 0, h[2] + 0.15, 7, lamp);
  const d: V3 = lerpV([0.75, 0, 0.5], [1, -0.1, -0.02], w);
  const top = pole(R, o.hr, d, 0.36, 0.42, WOOD_DARK, 0.017);
  const tip = spearHead(R, top, d, 0.17, 0.045, STEEL);
  for (const s of [-1, 1]) R.capsule(...top, ...add(top, [-0.08, s * 0.05, 0.03]), 0.012, 0.004, STEEL);
  chain(R, add(o.hr, mul(norm(d), -0.34)), [0.0, 0.14, 0.44], mat('#c8b890'), 0.011, 0.1, 9);
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...tip);
}

/** Ash-Wing lancer: horned dragonkin in ash plate on a two-legged young drake wearing a chain bridle. */
function drakeRider(R: Raster, p: MPose): void {
  const w = p.wind;
  const sw = p.sw * p.amp;
  const hide = mat('#a8522e');
  const hideD = mat('#6a2e1e');
  const belly = mat('#e0b880');
  const plateM = mat('#54505a', { shiny: true });
  const bob = p.breath + Math.abs(p.cw) * 0.03 * p.amp;
  const skinFx = (s: Sample) => (s.nu < -0.35 ? belly : s.nu > 0.3 && Math.sin(s.f * 42) > 0.55 ? hideD : undefined);
  // the drake: long striding hind legs, low neck, counterweight tail
  for (const s of [-1, 1]) {
    const k = s < 0 ? sw : -sw;
    const hip: V3 = [-0.06, s * 0.1, 0.4 + bob];
    const kn: V3 = [0.09 + k * 0.1, s * 0.14, 0.27];
    const an: V3 = [-0.07 + k * 0.17, s * 0.14, 0.13 + Math.max(0, k) * 0.08];
    const ft: V3 = [0.03 + k * 0.19, s * 0.15, 0.03 + Math.max(0, k) * 0.05];
    R.capsule(...hip, ...kn, 0.095, 0.055, hide, skinFx);
    R.capsule(...kn, ...an, 0.05, 0.032, hide);
    R.capsule(...an, ...ft, 0.032, 0.028, hideD);
    for (const c of [-1, 0, 1]) R.capsule(...ft, ft[0] + 0.08, ft[1] + c * 0.035, 0.015, 0.017, 0.005, IVORY, undefined, c > -1);
  }
  const wag = osc(p) * 0.06 + sw * 0.05;
  tube(R, curve([[0.02, 0, 0.44 + bob], [-0.26, 0, 0.43 + bob], [-0.5, wag, 0.4], [-0.74, wag * 2.2, 0.47]], 4), (k) => 0.14 * (1 - k) + 0.012, hide, skinFx);
  const head: V3 = [0.5 + w * 0.06, 0, 0.6 - w * 0.1 + bob];
  tube(R, curve([[-0.02, 0, 0.44 + bob], [0.2, 0, 0.45 + bob], [0.33, 0, 0.55 + bob], head], 4), (k) => 0.145 - 0.075 * k, hide, skinFx);
  R.sphere(...head, 0.085, hide);
  R.capsule(...head, head[0] + 0.17, 0, head[2] - 0.035, 0.062, 0.04, hide, skinFx);
  R.capsule(head[0], 0, head[2] - 0.05, head[0] + 0.15, 0, head[2] - 0.075 - w * 0.06, 0.04, 0.026, hideD);
  if (w > 0.3) {
    R.sphere(head[0] + 0.17, 0, head[2] - 0.06, 0.03, FIRE_HOT);
    R.glowAt(head[0] + 0.17, 0, head[2] - 0.06, 5, FIRE);
  }
  horns(R, head, 0.085, IVORY, 0.13, { out: 0.35, back: 1.3, r: 0.022 });
  stare(R, [head[0] + 0.02, 0, head[2] + 0.025], 0.085, em('#ffd23a'), { spread: 0.75, h: 1 });
  R.capsule(head[0] + 0.07, -0.06, head[2], head[0] + 0.07, 0.06, head[2], 0.018, 0.018, IRON);
  for (let i = 0; i < 5; i++) {
    const f = -0.55 + i * 0.07;
    R.newPart();
    R.tri(f - 0.03, 0, 0.44 + i * 0.012, f + 0.035, 0, 0.46 + i * 0.012, f - 0.03, wag * (1 - i * 0.2), 0.55 + i * 0.012, hideD);
  }
  // saddle, then the rider
  R.capsule(-0.06, 0, 0.55 + bob, 0.08, 0, 0.56 + bob, 0.11, 0.1, LEATHER, (s) => (s.nu < -0.2 ? null : s.nu < 0.1 ? CLOTH_RED : undefined));
  const u = 0.63 + bob;
  for (const s of [-1, 1]) {
    R.capsule(0.02, s * 0.05, u, 0.12, s * 0.17, u - 0.09, 0.055, 0.045, plateM);
    R.capsule(0.12, s * 0.17, u - 0.09, 0.05, s * 0.19, u - 0.27, 0.042, 0.032, plateM, undefined, true);
    R.capsule(0.05, s * 0.19, u - 0.27, 0.12, s * 0.19, u - 0.29, 0.032, 0.026, hideD, undefined, true);
  }
  R.offU += u - 0.3;
  R.offF += -0.01;
  cape(R, p, 0.63, 0.13, 0.38, mat('#3a3034'), { ragged: true, flare: 1.3, f: -0.06, fx: (s) => (s.t > 0.8 ? FIRE : undefined) });
  const skin = mat('#7a3a2a');
  const o = folk(R, { ...p, amp: 0 }, {
    skin, legs: plateM, boot: plateM, noLegs: true, top: plateM, sleeve: plateM, glove: hideD, leg: 0.3, body: 0.95, limb: 0.95, headR: 0.1,
    topFx: (s) => (s.nf > 0.5 && Math.abs(s.r) < 0.02 ? FIRE : Math.abs(s.u - 0.42) < 0.02 ? CLOTH_RED : undefined),
    hands: [[0.26, -0.08, -0.2], lerpV([0.14, 0.2, -0.16], [0.02, 0.19, -0.1], w)],
  });
  const h = o.head;
  R.sphere(h[0], 0, h[2] + 0.01, 0.124, plateM, (s) => (s.nf > 0.62 && Math.abs(s.nu) < 0.12 ? INK : s.nf > 0.45 && s.nu < -0.3 && Math.abs(s.nr) < 0.4 ? CLOTH_RED : undefined));
  R.capsule(h[0] + 0.05, 0, h[2] - 0.05, h[0] + 0.17, 0, h[2] - 0.065, 0.06, 0.03, plateM);
  horns(R, h, 0.12, IVORY, 0.17, { out: 0.45, back: 1.1, r: 0.026 });
  stare(R, h, 0.122, FIRE_HOT, { spread: 0.33, h: 1 });
  chain(R, o.hl, [head[0] + 0.02 - R.offF, 0.05, head[2] - R.offU], IRON, 0.01, 0.03, 9);
  const d: V3 = lerpV([0.62, 0.05, 0.62], [1, -0.05, 0.02], w);
  const nd = norm(d);
  const top = pole(R, o.hr, d, 0.3, 0.66, mat('#5a3a2c'), 0.018);
  R.capsule(...add(o.hr, mul(nd, 0.06)), ...add(o.hr, mul(nd, 0.15)), 0.055, 0.02, plateM);
  const tip = spearHead(R, top, d, 0.18, 0.038, STEEL);
  const f0 = add(top, mul(nd, -0.05));
  R.newPart();
  R.tri(...f0, ...add(f0, mul(nd, -0.17)), ...add(f0, add(mul(nd, -0.15), [-0.1, 0.05 + osc(p) * 0.04, 0.09])), CLOTH_RED);
  R.mark('head', h[0], 0, h[2] + 0.22);
  R.mark('hit', ...tip);
}

/** Starved thrall: collar and broken chain, torn finery, long nails. */
function bloodThrall(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#c8bcb8');
  const rag = mat('#6a2a38');
  const o = folk(R, p, {
    skin, legs: mat('#3a3038'), boot: mat('#a89a98'), top: mat('#b8aca0'), sleeve: skin, glove: skin, limb: 0.8, body: 0.86, sh: 0.98, stoop: 0.17, arm: 1.12, headR: 0.112,
    topFx: (s) => (s.nf > 0.2 && Math.abs(s.r) < 0.03 ? skin : Math.abs(s.r) > 0.06 && s.u < 0.75 ? rag : noise(s.f, s.r, s.u, 22) < 0.09 ? mat('#7a1e1e') : undefined),
    legFx: (s) => (s.t > 0.8 && noise(s.f, s.r, s.u, 40) < 0.5 ? skin : undefined),
    skirt: { len: 0.13, flare: 0.125, m: rag, ragged: true },
    headFx: (s) => (s.nf > 0.55 && s.nu < -0.3 && Math.abs(s.nr) < 0.42 ? (s.nu > -0.5 ? INK : mat('#8a1420')) : undefined),
    hands: [lerpV([0.24 + p.sw * p.amp * 0.05, -0.17, -0.2], [0.26, -0.2, 0.24], w), lerpV([0.2 - p.sw * p.amp * 0.05, 0.19, -0.26], [0.2, 0.2, 0.28], w)],
  });
  const h = o.head;
  shell(R, h, o.r, mat('#3a2a2e'), { face: 0.12, up: 0.62, k: 1.13 });
  for (const [r, l] of [[-0.09, 0.17], [0.09, 0.2], [-0.05, 0.22], [0.04, 0.23]]) R.capsule(h[0] - 0.05 - (Math.abs(r!) < 0.07 ? 0.05 : 0), r!, h[2] + 0.02, h[0] - 0.03, r! * 1.35, h[2] - l!, 0.032, 0.008, mat('#3a2a2e'));
  ears(R, h, o.r, skin, 0.09);
  for (const s of [-1, 1]) R.dot(h[0] + 0.115, s * 0.022, h[2] - 0.045, IVORY, 1, 2, 4, 1, 0, 0);
  stare(R, h, o.r, em('#ff3a4a'), { du: 0.01, w: 2, h: 1 });
  const c: V3 = [h[0] - 0.02, 0, h[2] - 0.13];
  ring(R, c, [1, 0, 0], [0, 1, 0], 0.08, 0.024, IRON, { n: 12 });
  chain(R, [c[0] + 0.08, 0, c[2] - 0.02], [0.15, 0.03 + osc(p) * 0.02, 0.47], IRON, 0.014, 0.0, 7);
  for (const hd of [o.hl, o.hr]) for (const k of [-1, 0, 1]) R.capsule(...hd, hd[0] + 0.085, hd[1] + k * 0.028, hd[2] - 0.05 + w * 0.08, 0.011, 0.003, mat('#e8d8d0'), undefined, k > -1);
  R.mark('head', h[0], 0, h[2] + 0.18);
  R.mark('hit', ...o.hr);
}

/** Exiled duelist: high collar, red-lined cape, gold half mask, rapier; the wind-up is the parry stance. */
function vampireDuelist(R: Raster, p: MPose): void {
  const w = p.wind;
  const coat = mat('#2e2230');
  const red = mat('#a01c30');
  const skin = mat('#e8dcd8');
  cape(R, p, 0.82, 0.18, 0.72, coat, { flare: 1.55, fx: (s) => (R.toward > -0.2 ? (Math.abs(s.v) > 0.9 ? GOLD_DARK : red) : s.t > 0.94 ? red : undefined) });
  const o = folk(R, p, {
    skin, legs: mat('#4a3a48'), boot: mat('#1e161c', { shiny: true }), top: coat, sleeve: coat, glove: mat('#f0e8e0'), leg: 0.48, sh: 1.02, body: 0.94, limb: 0.92, headR: 0.106,
    topFx: (s) => (s.nf > 0.25 && Math.abs(s.r) < 0.034 ? (s.u > 0.7 ? mat('#f4ece8') : red) : s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.046) < 0.012 ? GOLD : undefined),
    sleeveFx: (s) => (s.t > 0.86 ? mat('#f0e8e0') : s.t > 0.74 ? red : undefined),
    skirt: { len: 0.24, flare: 0.15, m: coat, fx: (s) => (s.nf > 0.55 && Math.abs(s.r) < 0.05 ? null : s.u < 0.29 ? red : undefined) },
    headFx: (s) => (s.nf > 0.25 && s.nu > -0.16 && s.nu < 0.34 && s.nr > -0.1 ? GOLD : s.nf > 0.7 && Math.abs(s.nu + 0.45) < 0.1 && Math.abs(s.nr) < 0.24 ? red : undefined),
    hands: [lerpV([-0.05, -0.13, -0.2], [-0.12, -0.17, -0.05], w), lerpV([0.2, 0.18, -0.12], [0.21, 0.04, 0.04], w)],
  });
  const h = o.head;
  for (const s of [-1, 1])
    collarLeaf(R, [h[0] - 0.06, s * 0.05, h[2] - 0.17], [0.05, s * 0.13, 0.02], [-0.05, s * 0.09, 0.2], coat, red);
  const hair = mat('#e8e4ee');
  shell(R, h, o.r, hair, { face: 0.3, up: 0.58 });
  tube(R, curve([[h[0] - 0.09, 0, h[2] + 0.02], [h[0] - 0.15, 0, h[2] - 0.12], [h[0] - 0.16, 0.02 + osc(p) * 0.02, h[2] - 0.32]], 3), (k) => 0.055 - 0.043 * k, hair);
  R.capsule(h[0] + 0.06, -0.05, h[2] + 0.1, h[0] + 0.11, -0.08, h[2] - 0.02, 0.028, 0.008, hair);
  ears(R, h, o.r, skin, 0.09);
  stare(R, h, o.r, em('#ff3a5a'), { du: 0.012 });
  const d: V3 = lerpV([0.85, 0.12, 0.35], [0.12, -0.35, 1], w);
  const tip = blade(R, o.hr, d, 0.58, 0.012, STEEL, { grip: INK });
  ring(R, add(o.hr, mul(norm(d), 0.035)), [0, 1, 0], norm([-d[2], 0, d[0]]), 0.05, 0.012, GOLD, { n: 12 });
  if (w > 0.4) R.glowAt(...lerpV(o.hr, tip, 0.6), 5, STEEL);
  R.mark('head', h[0], 0, h[2] + 0.18);
  R.mark('hit', ...tip);
}
/** Stiff collar leaf: quad from a corner along two edges, lined with another colour in front. */
function collarLeaf(R: Raster, o: V3, a: V3, b: V3, back: ReturnType<typeof mat>, front: ReturnType<typeof mat>): void {
  R.quad(o, add(o, a), add(add(o, mul(a, 1.15)), b), add(o, b), R.toward > 0 ? front : back, undefined, 0.6);
}

/** Free imp: pot belly, spade tail, stolen purse, a fireball in the paw. */
function imp(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#c8442c');
  const dark = mat('#7a2220');
  const hop = Math.abs(osc(p)) * (p.amp ? 0.1 : 0.025);
  R.offU += p.anim === 'death' ? 0 : hop;
  tube(R, curve([[-0.06, 0, 0.3], [-0.24, 0.03, 0.2], [-0.36, -0.05 + osc(p) * 0.06, 0.34], [-0.3, -0.12 + osc(p) * 0.08, 0.5]], 4), (k) => 0.032 - 0.018 * k, skin);
  const tt: V3 = [-0.3, -0.12 + osc(p) * 0.08, 0.5];
  R.newPart();
  R.tri(tt[0], tt[1] - 0.05, tt[2], tt[0], tt[1] + 0.05, tt[2], tt[0] + 0.02, tt[1], tt[2] + 0.13, dark, undefined, undefined, 1);
  for (const s of [-1, 1]) skinWing(R, [-0.07, s * 0.05, 0.6], s, 0.36, 0.7 + 0.5 * osc(p, 2), dark, mat('#4a1a22'), { back: 0.55 });
  const o = folk(R, p, {
    skin, legs: mat('#3a2628'), boot: dark, top: skin, sleeve: skin, glove: dark, leg: 0.3, headR: 0.148, limb: 0.8, body: 0.92, sh: 0.86, stoop: 0.06,
    topFx: (s) => (s.nf > 0.35 && s.u < 0.56 ? mat('#e88a5a') : Math.abs(s.r - (s.u - 0.5) * 0.9) < 0.018 ? LEATHER : undefined),
    skirt: { len: 0.09, flare: 0.13, m: mat('#3a2628'), ragged: true },
    headFx: (s) => (s.nf > 0.55 && s.nu < -0.18 + Math.abs(s.nr) * 0.5 && s.nu > -0.44 + Math.abs(s.nr) * 0.62 ? (Math.sin(s.nr * 28) > -0.2 ? IVORY : INK) : undefined),
    hands: [lerpV([0.18, -0.16, -0.1], [0.2, -0.2, 0.02], w), lerpV([0.18, 0.17, 0.0], [-0.02, 0.2, 0.3], w)],
  });
  const h = o.head;
  horns(R, h, 0.14, IVORY, 0.24, { out: 0.55, back: 0.2, curl: 0.35, r: 0.036, tip: dark });
  ears(R, h, o.r, skin, 0.17, 0.1);
  R.capsule(h[0] + 0.13, 0, h[2] - 0.005, h[0] + 0.18, 0, h[2] - 0.03, 0.026, 0.014, skin);
  stare(R, h, o.r, em('#ffe04a'), { spread: 0.4, du: 0.035, w: 2, h: 2, glow: 2 });
  R.sphere(-0.02, -0.15, 0.31, 0.055, mat('#8a6a3a'), (s) => (s.nu > 0.5 ? GOLD : undefined));
  const f = add(o.hr, [0.02, 0, 0.06]);
  R.sphere(...f, 0.05 + w * 0.025, FIRE);
  flame(R, add(f, [0, 0, 0.02]), 0.14 + w * 0.06, 0.045, p, 1);
  R.glowAt(...f, 7 + w * 6, FIRE);
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...f);
}

/** Pit fiend: slab of muscle on hooves, ram horns, furnace mouth, a burning chain whip. */
function pitFiend(R: Raster, p: MPose): void {
  const w = p.wind;
  const skin = mat('#8a2420');
  const dark = mat('#4a1618');
  const lava = em('#ff6a2a');
  for (const s of [-1, 1]) skinWing(R, [-0.1, s * 0.12, 0.88 + p.breath], s, 0.5, 0.35 + w * 0.5 + 0.06 * osc(p), dark, mat('#5a1c22'), { back: 0.7, torn: true });
  tube(R, curve([[-0.06, 0, 0.42], [-0.28, 0.02, 0.22], [-0.46, osc(p) * 0.08, 0.16], [-0.58, osc(p) * 0.12, 0.28]], 3), (k) => 0.07 * (1 - k) + 0.014, skin);
  const v = (s: Sample) => (Math.abs(Math.sin(s.f * 33 + s.u * 17) + Math.sin(s.r * 31 - s.u * 23)) < 0.13 && s.nu < 0.5 ? lava : undefined);
  const o = folk(R, p, {
    skin, legs: skin, boot: dark, top: skin, sleeve: skin, glove: dark, leg: 0.42, sh: 1.62, body: 1.55, limb: 1.62, headR: 0.115, stoop: 0.13, arm: 1.4,
    topFx: (s) => v(s) ?? (s.nf > 0.4 && Math.abs(s.u - 0.63) < 0.012 && Math.abs(s.r) < 0.13 ? dark : s.nf > 0.5 && Math.abs(s.r) < 0.012 ? dark : undefined),
    sleeveFx: (s) => (s.t > 0.55 && s.t < 0.9 ? (Math.abs(Math.sin(s.t * 30)) < 0.3 ? GOLD_DARK : IRON) : undefined),
    skirt: { len: 0.2, flare: 0.2, m: mat('#2a1a1a'), ragged: true, fx: (s) => (s.u > 0.42 ? IRON : undefined) },
    hands: [lerpV([0.28, -0.32, -0.33], [0.3, -0.34, 0.12], w), lerpV([0.24, 0.32, -0.25], [-0.1, 0.32, 0.4], w)],
  });
  const h = o.head;
  // bull neck, jaw full of embers
  R.sphere(o.chest[0] - 0.04, 0, o.chest[2] + 0.07, 0.17, skin, undefined);
  R.capsule(h[0] + 0.06, 0, h[2] - 0.04, h[0] + 0.15, 0, h[2] - 0.06, 0.075, 0.055, skin);
  R.capsule(h[0] + 0.07, 0, h[2] - 0.11 - w * 0.03, h[0] + 0.16, 0, h[2] - 0.12 - w * 0.04, 0.055, 0.045, dark, (s) => (s.nu > 0.3 ? lava : undefined));
  for (const s of [-1, 1]) R.capsule(h[0] + 0.15, s * 0.05, h[2] - 0.12, h[0] + 0.18, s * 0.06, h[2] - 0.03, 0.018, 0.004, IVORY);
  for (const s of [-1, 1])
    tube(R, curve([[h[0], s * 0.08, h[2] + 0.07], [h[0] - 0.09, s * 0.2, h[2] + 0.13], [h[0] - 0.06, s * 0.31, h[2] + 0.0], [h[0] + 0.1, s * 0.3, h[2] - 0.05], [h[0] + 0.17, s * 0.25, h[2] + 0.05]], 3), (k) => 0.05 * (1 - k) + 0.008, mat('#3a2a2a'), (_s, k) => (Math.sin(k * 40) > 0.7 ? mat('#6a5048') : undefined));
  stare(R, [h[0] + 0.02, 0, h[2] + 0.02], 0.115, em('#ffd23a'), { w: 2, h: 1, glow: 2.4 });
  R.glowAt(h[0] + 0.15, 0, h[2] - 0.09, 6 + w * 5, lava);
  // chain whip: hangs in a loop, swings overhead in the wind-up
  const e: V3 = lerpV([0.62, 0.42, 0.05], [-0.45, 0.2, 1.42], w);
  const c1: V3 = lerpV([0.42, 0.42, 0.12], [-0.3, 0.42, 1.1], w);
  const whip = curve([o.hr, c1, e], 7);
  whip.forEach((q, i) => (i % 2 ? R.capsule(q[0], q[1] - 0.015, q[2], q[0], q[1] + 0.015, q[2], 0.024, 0.024, IRON) : R.sphere(...q, 0.026, i > 6 ? lava : IRON)));
  flame(R, e, 0.16, 0.05, p, 2);
  R.glowAt(...e, 8, lava);
  R.mark('head', h[0], 0, h[2] + 0.2);
  R.mark('hit', ...e);
}

/** Knight of a signed contract: blackened plate split by heat, demon-face shield, burning greatsword held up to parry. */
function hellKnight(R: Raster, p: MPose): void {
  const w = p.wind;
  const arm = mat('#3c3238', { shiny: true });
  const armL = mat('#5e4e54', { shiny: true });
  const lava = em('#ff6a2a');
  cape(R, p, 0.8, 0.2, 0.62, mat('#8a1e1e'), { ragged: true, flare: 1.35, fx: (s) => (s.t > 0.72 && noise(s.v * 4, s.t * 9, 0, 1) < 0.4 ? mat('#3a1214') : undefined) });
  const crack = (s: Sample) => (Math.abs(Math.sin(s.f * 41 + s.u * 23) + Math.sin(s.r * 37 - s.u * 29)) < 0.1 ? lava : undefined);
  const o = folk(R, p, {
    skin: INK, legs: arm, boot: arm, top: arm, sleeve: arm, glove: armL, sh: 1.28, body: 1.22, limb: 1.24, headR: 0.115, leg: 0.45, arm: 1.1,
    topFx: (s) => (s.nf > 0.5 && Math.abs(s.r) < 0.1 && Math.abs(Math.abs(s.r) - (s.u - 0.58) * 0.6) < 0.014 ? GOLD_DARK : crack(s)),
    legFx: (s) => (s.t > 0.8 ? armL : undefined),
    skirt: { len: 0.2, flare: 0.17, m: arm, fx: (s) => (Math.abs(Math.sin(s.u * 36)) < 0.2 ? INK : Math.abs(s.r) < 0.05 && s.nf > 0.5 ? CLOTH_RED : undefined) },
    hands: [lerpV([0.24, -0.2, -0.18], [0.26, -0.24, -0.16], w), lerpV([0.2, 0.22, -0.14], [0.16, 0.14, 0.1], w)],
  });
  const h = o.head;
  for (const s of [-1, 1]) {
    const a = s < 0 ? o.shL : o.shR;
    for (let i = 0; i < 2; i++) R.sphere(a[0], a[1] * (1.12 + i * 0.12), a[2] + 0.03 - i * 0.05, 0.1 - i * 0.012, i ? arm : armL, (q) => (q.nu < -0.15 ? null : undefined));
    R.capsule(a[0], a[1] * 1.2, a[2] + 0.11, a[0] - 0.03, a[1] * 1.5, a[2] + 0.25, 0.028, 0.004, arm);
  }
  R.sphere(h[0], 0, h[2] + 0.01, 0.145, armL, (s) => (s.nf > 0.5 && Math.abs(s.nu - 0.02 - Math.abs(s.nr) * 0.18) < 0.09 && Math.abs(s.nr) < 0.62 ? lava : s.nf > 0.6 && s.nu < -0.2 && Math.abs(Math.sin(s.nr * 18)) < 0.35 ? INK : undefined));
  R.glowAt(h[0] + 0.13, 0, h[2] + 0.02, 5, lava);
  R.capsule(h[0] + 0.1, 0, h[2] - 0.08, h[0] + 0.15, 0, h[2] - 0.13, 0.05, 0.02, arm);
  horns(R, h, 0.14, mat('#2a2024'), 0.27, { out: 0.7, back: 0.1, curl: 0.3, r: 0.04, tip: lava });
  const d: V3 = lerpV([0.65, 0.18, 0.62], [0.1, -0.62, 0.75], w);
  const tip = blade(R, o.hr, d, 0.62, 0.044, mat('#4a3a3c', { shiny: true }), { core: lava, guard: armL, jag: true, grip: LEATHER });
  for (let i = 1; i < 4; i++) flame(R, lerpV(o.hr, tip, 0.22 + i * 0.2), 0.12, 0.034, p, i);
  R.glowAt(...lerpV(o.hr, tip, 0.6), 9, lava);
  plate(R, lerpV([0.36, -0.2, 0.55], [0.3, -0.3, 0.52], w), 0.17, 0.24, arm, armL, {
    yaw: -0.3,
    fx: (s) => (Math.abs(Math.abs(s.t) - 0.34) < 0.17 && Math.abs(s.v - 0.28 - Math.abs(s.t) * 0.35) < 0.13 ? lava : Math.abs(s.t) < 0.5 && Math.abs(s.v + 0.32) < 0.16 ? (Math.sin(s.t * 20) > 0 ? IVORY : lava) : undefined),
  });
  R.mark('head', h[0], 0, h[2] + 0.32);
  R.mark('hit', ...tip);
}

/** Acolyte of the fallen choir: tall mitre, wax-sealed eyes, corruption crystals through the back, ink censer. */
function corruptedAcolyte(R: Raster, p: MPose): void {
  const w = p.wind;
  const robe = mat('#4a3460');
  const white = mat('#c8bcd0');
  const glow = em('#c06aff');
  const o = folk(R, p, {
    skin: mat('#a898b0'), legs: robe, boot: INK, top: robe, sleeve: robe, glove: mat('#2a1e34'), stoop: 0.12, body: 0.98, headR: 0.108,
    topFx: (s) => (s.nf > 0.25 && Math.abs(s.r) < 0.045 ? (Math.abs(s.r) > 0.032 ? GOLD : white) : undefined),
    sleeveFx: (s) => (s.t > 0.82 ? GOLD_DARK : undefined),
    skirt: { len: 0.4, flare: 0.2, m: robe, ragged: true, fx: (s) => (s.nf > 0.45 && Math.abs(s.r) < 0.055 ? (Math.abs(s.r) > 0.04 ? GOLD : Math.abs(Math.sin(s.u * 30)) < 0.15 ? glow : white) : s.u < 0.14 && noise(s.f, s.r, s.u, 20) < 0.5 ? INK : undefined) },
    headFx: (s) => (s.nf > 0.45 && Math.abs(s.nu - 0.05) < 0.17 ? INK : s.nf > 0.75 && s.nu < -0.4 ? INK : undefined),
    hands: [lerpV([0.24, -0.16, -0.06], [0.32, -0.12, 0.2], w), lerpV([0.18, 0.2, -0.1], [0.14, 0.2, 0.1], w)],
  });
  const h = o.head;
  shell(R, h, o.r, robe, { face: 0.25, up: 0.42, trim: GOLD });
  // mitre, cracked
  R.newPart();
  for (const s of [1, -1]) {
    const f = h[0] + s * 0.05;
    R.tri(f, -0.1, h[2] + 0.09, f, 0.1, h[2] + 0.09, f - s * 0.03, 0, h[2] + 0.37, white, [-1, 0, 1, 0, 0, 1], (q) => (Math.abs(q.t) < 0.1 || Math.abs(q.v - 0.3) < 0.06 ? GOLD : q.t + q.v > 0.72 ? null : undefined));
  }
  R.capsule(h[0], -0.09, h[2] + 0.09, h[0], 0.09, h[2] + 0.09, 0.055, 0.055, GOLD_DARK);
  // tears of ink and light
  for (const s of [-1, 1]) R.dot(h[0] + 0.1, s * 0.045, h[2] - 0.015, glow, 1, 4, 4, 1, s * 0.4, 0, 1.4);
  for (const [f, r, len, a] of [[-0.12, -0.06, 0.26, -0.5], [-0.14, 0.05, 0.32, 0.25], [-0.1, 0.11, 0.2, 0.9], [-0.1, -0.12, 0.17, -1.1]] as const)
    shardWing(R, [f, r, 0.72 + p.breath], [-0.6, a, 0.8], len, glow);
  // staff with a broken ring, censer on a chain
  const top = pole(R, o.hr, [0.06 + w * 0.25, 0.05, 1], 0.5, 0.42, mat('#6a5a4a'), 0.017);
  ring(R, add(top, [0, 0, 0.09]), [0, 1, 0], [0, 0, 1], 0.09, 0.016, GOLD, { n: 14, from: -1.2, to: 4.1 });
  R.sphere(top[0], top[1], top[2] + 0.09, 0.034 + w * 0.02, glow);
  R.glowAt(top[0], top[1], top[2] + 0.09, 6 + w * 7, glow);
  const c: V3 = [o.hl[0] + 0.03, o.hl[1] + osc(p) * 0.06, o.hl[2] - 0.22];
  chain(R, o.hl, [c[0], c[1], c[2] + 0.05], GOLD_DARK, 0.01, 0, 6);
  R.sphere(...c, 0.055, GOLD_DARK, (s) => (Math.abs(Math.sin(s.nr * 9)) < 0.35 && Math.abs(s.nu) < 0.5 ? glow : undefined));
  R.mark('head', h[0], 0, h[2] + 0.4);
  R.mark('hit', top[0], top[1], top[2] + 0.09);
}
function shardWing(R: Raster, b: V3, d: V3, len: number, m: ReturnType<typeof mat>): void {
  const e = add(b, mul(norm(d), len));
  R.capsule(...b, ...lerpV(b, e, 0.6), 0.03, 0.034, mat('#6a3a9a', { shiny: true }));
  R.capsule(...lerpV(b, e, 0.6), ...e, 0.034, 0.004, m, undefined, true);
}

/** Fallen angel: wings white only at the root, blindfold, split halo, black spear. */
function fallenSeraph(R: Raster, p: MPose): void {
  const w = p.wind;
  const robe = mat('#4a4058');
  const pale = mat('#c8bcd0');
  const glow = em('#c06aff');
  hover(R, p, 0.16);
  const fl = 0.45 + 0.35 * osc(p) + w * 0.4;
  for (const s of [-1, 1]) featherWing(R, [-0.07, s * 0.06, 0.78], s, 0.72, fl, mat('#3a3048'), mat('#f0eaf4'), mat('#1e1628'), { bare: 0.12, n: 9 });
  const o = folk(R, { ...p, amp: 0 }, {
    skin: pale, legs: robe, boot: robe, noLegs: true, top: mat('#5a5070', { shiny: true }), sleeve: pale, glove: pale, limb: 0.92, headR: 0.106, leg: 0.44,
    topFx: (s) => (s.nf > 0.4 && Math.abs(s.r) < 0.02 ? glow : Math.abs(s.u - 0.53) < 0.022 ? GOLD_DARK : undefined),
    sleeveFx: (s) => (s.t > 0.6 ? GOLD_DARK : undefined),
    skirt: { len: 0.42, flare: 0.12, m: robe, ragged: true, fx: (s) => (Math.abs(Math.sin(s.r * 34 + s.u * 6)) < 0.15 ? mat('#2e2640') : s.u < 0.2 ? mat('#2e2640') : undefined) },
    headFx: (s) => (s.nf > 0.05 && Math.abs(s.nu - 0.06) < 0.2 ? INK : undefined),
    hands: [lerpV([0.14, -0.2, -0.16], [0.3, -0.16, 0.06], w), lerpV([0.18, 0.2, -0.12], [-0.1, 0.2, 0.2], w)],
  });
  const h = o.head;
  const hair = mat('#d8d0e4');
  shell(R, h, o.r, hair, { face: 0.3, up: 0.5, k: 1.16 });
  for (const s of [-1, 1]) R.capsule(h[0] - 0.05, s * 0.07, h[2] - 0.02, h[0] - 0.08, s * 0.11, h[2] - 0.28, 0.045, 0.012, hair);
  R.dot(h[0] + 0.105, 0.045, h[2] - 0.03, glow, 1, 3, 4, 1, 0.4, 0, 1.2);
  ring(R, [h[0] - 0.05, 0, h[2] + 0.19], [0.5, 0, 0.35], [0, 1, 0], 0.13, 0.014, em('#d8a8ff'), { n: 16, from: 0.4, to: 5.2 });
  R.glowAt(h[0] - 0.05, 0, h[2] + 0.2, 5, glow);
  const d: V3 = lerpV([0.35, 0.05, 1], [1, -0.05, -0.08], w);
  const top = pole(R, o.hr, d, 0.45, 0.42, INK, 0.016);
  const tip = spearHead(R, top, d, 0.24, 0.045, mat('#2a2038', { shiny: true }), glow);
  R.glowAt(...top, 5, glow);
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...tip);
}

/** Echo of a forgotten one: an empty robe, a cracked mask that floats off-centre, each shape repeated thinner behind it. */
function hollowEcho(R: Raster, p: MPose): void {
  const w = p.wind;
  hover(R, p, 0.1, 0.025);
  const glow = em('#d0d0ff');
  for (let i = 2; i >= 0; i--) {
    const m = i === 0 ? mat('#8e8ea4') : gel(i === 1 ? '#a8a8c0' : '#c4c4d8', i === 1 ? 0.5 : 0.28);
    const dk = i === 0 ? mat('#5a5a72') : m;
    const off = i * (0.1 + 0.03 * osc(p, 1, i));
    const top: V3 = [0.02 - off, off * 0.5, 0.76 + off * 0.3];
    const bot: V3 = [-0.06 - off * 1.2, off * 0.5, 0.1];
    R.capsule(...top, ...bot, 0.12, 0.17, m, (s) => {
      if (s.u < 0.12 + noise(s.f + i, s.r, 0, 18) * 0.24) return null;
      // the robe is open and nothing is inside
      if (i === 0 && s.nf > 0.42 && Math.abs(s.r) < 0.085 && s.u < 0.74 && s.u > 0.3) return INK;
      return Math.abs(Math.sin(s.r * 40 + s.u * 5)) < 0.18 ? dk : undefined;
    });
    const h: V3 = [0.05 - off, off * 0.6 + 0.012, 0.92 + off * 0.35];
    R.sphere(...h, 0.135, m, (s) => (s.nf > 0.3 && s.nu < 0.55 ? (i === 0 ? INK : null) : undefined));
    if (i === 0) {
      const mk: V3 = [h[0] + 0.115 + w * 0.05, 0.02 + 0.015 * osc(p), h[2] - 0.01];
      R.sphere(mk[0] - 0.05, mk[1], mk[2], 0.1, IVORY, (s) => {
        if (s.nf < 0.25 || s.nr + s.nu * 0.4 > 0.72) return null;
        if (Math.abs(Math.abs(s.nr) - 0.34) < 0.16 && Math.abs(s.nu - 0.12) < 0.1) return INK;
        if (Math.abs(s.nr + 0.1) < 0.13 && s.nu < -0.35 && s.nu > -0.6) return INK;
        return Math.abs(s.nr - 0.25 - s.nu * 0.4) < 0.045 ? glow : undefined;
      });
      R.glowAt(mk[0], mk[1], mk[2], 5, glow);
    }
    for (const s of [-1, 1]) {
      const hd: V3 = lerpV([0.24 - off, s * 0.25, 0.5 + 0.03 * osc(p, 1, s)], [0.3 - off * 2, s * 0.2, 0.88], w);
      R.sphere(...hd, 0.042, i === 0 ? IVORY : m);
      for (const c of [-1, 0, 1]) R.capsule(...hd, hd[0] + 0.085, hd[1] + c * 0.03, hd[2] - 0.02, 0.013, 0.005, i === 0 ? IVORY : m, undefined, true);
    }
  }
  R.mark('head', 0.05, 0, 1.14);
  R.mark('hit', 0.34, 0.15, 0.85);
}

/** Weeping ghost: veil and long hair streaming, hollow mouth, translucent gown. */
function wailingShade(R: Raster, p: MPose): void {
  const w = p.wind;
  hover(R, p, 0.12);
  const veil = gel('#a8c0d8', 0.62);
  const veilL = gel('#dce8f4', 0.72);
  const glow = em('#a0e0ff');
  const s0 = osc(p) * 0.04;
  tube(R, curve([[0.02, 0, 0.72], [0, 0, 0.5], [-0.08, s0, 0.28], [-0.26, s0 * 2, 0.1]], 4), (k) => 0.1 + 0.08 * Math.sin(k * 2.6) - 0.03 * k, veil, (s, k) => {
    if (k > 0.72 && noise(s.f, s.r, s.u, 20) < (k - 0.6) * 1.5) return null;
    return Math.abs(Math.sin(s.r * 45 + s.u * 8)) < 0.22 ? veilL : undefined;
  });
  const head: V3 = [0.06, 0, 0.87 - w * 0.03];
  R.sphere(head[0], 0, head[2], 0.105, mat('#d0dce8'), (s) => {
    if (s.nf > 0.4 && Math.abs(Math.abs(s.nr) - 0.4) < 0.2 && Math.abs(s.nu - 0.12) < 0.16) return INK;
    if (s.nf > 0.5 && Math.abs(s.nr) < 0.22 && s.nu < -0.16 + w * 0.1 && s.nu > -0.45 - w * 0.4) return INK;
    return undefined;
  });
  stare(R, [head[0], 0, head[2] + 0.012], 0.105, glow, { spread: 0.42, h: 1, glow: 2 });
  for (const s of [-1, 1]) R.dot(head[0] + 0.09, s * 0.045, head[2] - 0.045, glow, 1, 3, 4, 1, s * 0.4, 0, 1);
  const hair = mat('#7a90a8');
  R.sphere(head[0] - 0.02, 0, head[2] + 0.015, 0.125, hair, (s) => (s.nf > 0.25 && s.nu < 0.55 ? null : undefined));
  for (let i = 0; i < 7; i++) {
    const a = -1 + i / 3;
    const y = a * 0.11;
    tube(R, curve([[head[0] - 0.05, y, head[2] + 0.03], [head[0] - 0.13, y * 1.4, head[2] - 0.15], [head[0] - 0.24 - 0.03 * osc(p, 1, i), y * 1.8 + 0.04 * osc(p, 1, i * 0.8), head[2] - 0.36 + (i % 2) * 0.07]], 3), (k) => 0.04 * (1 - k) + 0.006, i % 2 ? hair : gel('#a8c0d8', 0.8));
  }
  // funeral veil held by a thin crown
  ring(R, [head[0] - 0.01, 0, head[2] + 0.075], [1, 0, 0.1], [0, 1, 0], 0.108, 0.013, STEEL_DARK, { n: 14 });
  for (const s of [-1, 1]) {
    const sh: V3 = [0.03, s * 0.12, 0.7];
    const hd: V3 = lerpV([0.2, s * 0.16, 0.52 + 0.02 * osc(p, 1, s)], [0.2, s * 0.13, 0.92], w);
    tube(R, curve([sh, [0.06, s * 0.24, 0.55 + w * 0.2], hd], 3), (k) => 0.045 - 0.022 * k, veilL);
    tube(R, curve([[0.06, s * 0.22, 0.54 + w * 0.2], [0.02, s * 0.24, 0.36 + w * 0.2], [-0.05, s * 0.27, 0.22 + w * 0.2]], 2), (k) => 0.05 - 0.03 * k, veil);
    for (const c of [-1, 0, 1]) R.capsule(...hd, hd[0] + 0.07, hd[1] + c * 0.022, hd[2] + 0.02 * (w > 0.4 ? 1 : -1), 0.011, 0.004, mat('#d0dce8'), undefined, c > -1);
  }
  if (w > 0.2) R.glowAt(head[0] + 0.1, 0, head[2] - 0.05, 9 * w, glow);
  R.mark('head', head[0], 0, head[2] + 0.2);
  R.mark('hit', head[0] + 0.12, 0, head[2] - 0.05);
}

export const FOLK_ART: LayerArtSet = {
  elf_renegade: { top: 1.18, ext: 0.55, half: 0.38, icon: '🏹', draw: elfRenegade },
  goblin_bomber: { top: 1.1, ext: 0.5, half: 0.4, icon: '💣', draw: goblinBomber },
  dwarf_oathbreaker: { top: 1.05, ext: 0.6, half: 0.44, icon: '🔨', draw: dwarfOathbreaker },
  lamia_zealot: { top: 1.25, ext: 0.65, half: 0.46, icon: '🐍', draw: lamiaZealot },
  deep_raider: { top: 1.25, ext: 0.7, half: 0.42, icon: '🔱', draw: deepRaider },
  drake_rider: { top: 1.35, ext: 0.95, half: 0.6, icon: '🐲', stride: 2.4, draw: drakeRider },
  blood_thrall: { top: 1.08, ext: 0.45, half: 0.36, icon: '🧛', draw: bloodThrall },
  vampire_duelist: { top: 1.2, ext: 0.75, half: 0.42, icon: '🧛', draw: vampireDuelist },
  imp: { top: 1.05, ext: 0.55, half: 0.42, icon: '👿', draw: imp },
  pit_fiend: { top: 1.2, ext: 0.75, half: 0.62, icon: '👹', draw: pitFiend },
  hell_knight: { top: 1.3, ext: 0.75, half: 0.5, icon: '⚔️', draw: hellKnight },
  corrupted_acolyte: { top: 1.35, ext: 0.6, half: 0.4, icon: '🕯️', draw: corruptedAcolyte },
  fallen_seraph: { top: 1.3, ext: 0.85, half: 0.62, fly: 0.16, noFall: true, loop: 95, icon: '👼', draw: fallenSeraph },
  hollow_echo: { top: 1.1, ext: 0.5, half: 0.38, fly: 0.1, noFall: true, icon: '🎭', draw: hollowEcho },
  wailing_shade: { top: 1.05, ext: 0.55, half: 0.38, fly: 0.12, noFall: true, icon: '👻', draw: wailingShade },
};
