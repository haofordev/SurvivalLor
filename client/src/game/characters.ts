/**
 * Upright characters for the isometric view (2026-12-17).
 *
 * Players and monsters are small procedural 3D rigs: points in (forward, right, up) tile units around the foot point,
 * turned to the facing (snapped to 8 screen directions, iso.ts dir8), projected with the iso mapping and painted back
 * to front as thick round lines (limbs), balls (heads, joints) and polygons (wings, capes, horns). No images: every
 * pose is computed, so walk / run cycles, swings, casts, wind-ups, hurt recoil and falling over come for free.
 *
 * All drawing happens in view units: the caller sets ctx to setTransform(s, 0, 0, s, footX, footY) (device px).
 * Nothing here allocates per frame except the first sight of an entity (its walk-phase record).
 */
import { GEAR_TIERS, ITEMS, MONSTERS, weaponStats } from '../../../shared/index';
import type { MonsterKind, SkillId } from '../../../shared/index';
import { nameColor, hashString } from '../util/color';
import type { MonsterView, PlayerView } from './entities';
import { ISO_H, ISO_LIFT, ISO_W, dir8, screenDirToWorld } from './iso';
import { emojiSprite } from './sprites';

// ---------------------------------------------------------------- rig

const MAXP = 160;
const MAXQ = 120;
const K_LINE = 0;
const K_BALL = 1;
const K_POLY = 2;
const K_EMOJI = 3;
const K_EYE = 4;
/** Outline width (view units per scale 1). */
const OL = 0.03;
const OUTLINE = 'rgba(16,12,10,0.72)';

/** World facing angles of the 8 screen directions (dir8 index → world angle). */
const DIR_ANGLE: number[] = [];
for (let i = 0; i < 8; i++) {
  const s = (i * Math.PI) / 4;
  const [wx, wy] = screenDirToWorld(Math.cos(s), Math.sin(s));
  DIR_ANGLE.push(Math.atan2(wy, wx));
}

/** Facing snapped to the 8 sprite directions. */
export function snapFacing(a: number): number {
  return DIR_ANGLE[dir8(a)];
}

class Rig {
  // pose transform
  private ca = 1;
  private sa = 0;
  private k = 1;
  private fallC = 1;
  private fallS = 0;
  private offF = 0;
  private offU = 0;
  // points (view units relative to the foot) and depth (world x + y, bigger = closer)
  readonly X = new Float32Array(MAXP);
  readonly Y = new Float32Array(MAXP);
  readonly D = new Float32Array(MAXP);
  private n = 0;
  // parts
  private readonly kind = new Uint8Array(MAXQ);
  private readonly pa = new Int16Array(MAXQ);
  private readonly pb = new Int16Array(MAXQ);
  private readonly pc = new Int16Array(MAXQ);
  private readonly pd = new Int16Array(MAXQ);
  private readonly w = new Float32Array(MAXQ);
  private readonly rot = new Float32Array(MAXQ);
  private readonly dep = new Float32Array(MAXQ);
  private readonly col: string[] = new Array(MAXQ).fill('');
  private readonly out: (string | null)[] = new Array(MAXQ).fill(null);
  private readonly txt: string[] = new Array(MAXQ).fill('');
  private readonly order = new Int16Array(MAXQ);
  private m = 0;

  /** angle: world facing; k: model scale; fall: 0 standing .. π/2 lying on its back. */
  begin(angle: number, k: number, fall = 0, offF = 0, offU = 0): void {
    this.ca = Math.cos(angle);
    this.sa = Math.sin(angle);
    this.k = k;
    this.fallC = Math.cos(fall);
    this.fallS = Math.sin(fall);
    this.offF = offF;
    this.offU = offU;
    this.n = 0;
    this.m = 0;
  }

  /** Scale of the current model (for widths). */
  get scale(): number {
    return this.k;
  }

  /** Forward component of the facing toward the viewer (+1 = facing the camera, −1 = showing its back). */
  get towardViewer(): number {
    return (this.ca + this.sa) * Math.SQRT1_2;
  }

  /** A point at (forward f, right r, up u) tiles from the foot; returns its index. */
  p(f: number, r: number, u: number): number {
    const i = this.n < MAXP - 1 ? this.n++ : this.n;
    f += this.offF;
    u += this.offU;
    // fall over backwards around the foot
    const ff = f * this.fallC - u * this.fallS;
    const uu = f * this.fallS + u * this.fallC;
    const k = this.k;
    const dx = (ff * this.ca - r * this.sa) * k;
    const dy = (ff * this.sa + r * this.ca) * k;
    this.X[i] = ((dx - dy) * ISO_W) / 2;
    this.Y[i] = ((dx + dy) * ISO_H) / 2 - Math.max(0, uu) * k * ISO_LIFT;
    this.D[i] = dx + dy;
    return i;
  }

  private part(kind: number, depth: number, color: string, outline: string | null, width: number): number {
    const q = this.m < MAXQ - 1 ? this.m++ : this.m;
    this.kind[q] = kind;
    this.dep[q] = depth;
    this.col[q] = color;
    this.out[q] = outline;
    this.w[q] = width * this.k * ISO_LIFT;
    return q;
  }

  line(a: number, b: number, width: number, color: string, outline: string | null = OUTLINE, bias = 0): void {
    const q = this.part(K_LINE, (this.D[a] + this.D[b]) / 2 + bias, color, outline, width);
    this.pa[q] = a;
    this.pb[q] = b;
  }

  ball(a: number, r: number, color: string, outline: string | null = OUTLINE, bias = 0): void {
    const q = this.part(K_BALL, this.D[a] + bias, color, outline, r);
    this.pa[q] = a;
  }

  /** Eye: a ball without outline; also reported to the night eye-glow list when it faces the camera. */
  eye(a: number, r: number, color: string, bias = 0.02): void {
    const q = this.part(K_EYE, this.D[a] + bias, color, null, r);
    this.pa[q] = a;
  }

  /** Triangle (c = d) or quad. */
  poly(a: number, b: number, c: number, d: number, color: string, outline: string | null = OUTLINE, bias = 0): void {
    const q = this.part(K_POLY, (this.D[a] + this.D[b] + this.D[c] + this.D[d]) / 4 + bias, color, outline, 0);
    this.pa[q] = a;
    this.pb[q] = b;
    this.pc[q] = c;
    this.pd[q] = d;
  }

  emoji(a: number, ch: string, size: number, rot: number, bias = 0.03): void {
    const q = this.part(K_EMOJI, this.D[a] + bias, '', null, size);
    this.pa[q] = a;
    this.txt[q] = ch;
    this.rot[q] = rot;
  }

  /** Screen angle (radians) from point a to point b. */
  angle(a: number, b: number): number {
    return Math.atan2(this.Y[b] - this.Y[a], this.X[b] - this.X[a]);
  }

  /**
   * Paints the parts back to front. ctx is in view units around the foot. tint: a flash colour painted over every
   * part (hurt). eyes: receives visible eye positions (view units) for the night glow.
   */
  flush(ctx: CanvasRenderingContext2D, tint: string | null, eyes: EyeSink | null, eyeRgb: string): void {
    const m = this.m;
    const order = this.order;
    for (let i = 0; i < m; i++) order[i] = i;
    // insertion sort by depth (stable; parts ≤ ~100)
    for (let i = 1; i < m; i++) {
      const v = order[i];
      const d = this.dep[v];
      let j = i - 1;
      while (j >= 0 && this.dep[order[j]] > d) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = v;
    }
    const X = this.X;
    const Y = this.Y;
    const ol = OL * Math.min(1.6, Math.max(0.8, this.k));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let o = 0; o < m; o++) {
      const q = order[o];
      const kind = this.kind[q];
      const a = this.pa[q];
      if (kind === K_LINE) {
        const b = this.pb[q];
        ctx.beginPath();
        ctx.moveTo(X[a], Y[a]);
        ctx.lineTo(X[b], Y[b]);
        const outline = this.out[q];
        if (outline) {
          ctx.strokeStyle = outline;
          ctx.lineWidth = this.w[q] + ol * 2;
          ctx.stroke();
        }
        ctx.strokeStyle = this.col[q];
        ctx.lineWidth = this.w[q];
        ctx.stroke();
        if (tint) {
          ctx.strokeStyle = tint;
          ctx.stroke();
        }
      } else if (kind === K_BALL || kind === K_EYE) {
        ctx.beginPath();
        ctx.arc(X[a], Y[a], this.w[q], 0, Math.PI * 2);
        ctx.fillStyle = this.col[q];
        ctx.fill();
        const outline = this.out[q];
        if (outline) {
          ctx.strokeStyle = outline;
          ctx.lineWidth = ol;
          ctx.stroke();
        }
        if (tint && kind === K_BALL) {
          ctx.fillStyle = tint;
          ctx.fill();
        }
        if (kind === K_EYE && eyes) eyes.add(X[a], Y[a], this.w[q], eyeRgb);
      } else if (kind === K_POLY) {
        ctx.beginPath();
        ctx.moveTo(X[a], Y[a]);
        ctx.lineTo(X[this.pb[q]], Y[this.pb[q]]);
        ctx.lineTo(X[this.pc[q]], Y[this.pc[q]]);
        if (this.pd[q] !== this.pc[q]) ctx.lineTo(X[this.pd[q]], Y[this.pd[q]]);
        ctx.closePath();
        ctx.fillStyle = this.col[q];
        ctx.fill();
        const outline = this.out[q];
        if (outline) {
          ctx.strokeStyle = outline;
          ctx.lineWidth = ol;
          ctx.stroke();
        }
        if (tint) {
          ctx.fillStyle = tint;
          ctx.fill();
        }
      } else {
        const size = this.w[q];
        const c = emojiSprite(this.txt[q]);
        const r = this.rot[q];
        if (r) {
          ctx.save();
          ctx.translate(X[a], Y[a]);
          ctx.rotate(r);
          ctx.drawImage(c, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else ctx.drawImage(c, X[a] - size / 2, Y[a] - size / 2, size, size);
      }
    }
  }
}

/** Collects eye positions in device px for the glow drawn over the night layer. */
export interface EyeSink {
  add(x: number, y: number, r: number, rgb: string): void;
}

// ---------------------------------------------------------------- shared pose helpers

/** Per-entity walk phase, integrated from its speed (so the stride matches the ground speed). */
interface Stride {
  ph: number;
  t: number;
}

const SKILL_RGB: Record<SkillId, string> = {
  heavy_strike: '255,150,60',
  whirlwind: '255,190,80',
  shield_breaker: '255,120,70',
  piercing_arrow: '140,255,140',
  multi_shot: '170,255,120',
  explosive_arrow: '255,110,60',
  second_wind: '140,230,255',
  emergency_heal: '120,255,150',
  battle_focus: '255,235,120',
};

const CAST_MS = 550;
const DEATH_MS = 450;
const FLASH_MS = 180;

/** Top of each figure above its foot, in tiles (labels, HP bars, pick boxes). */
export const PLAYER_TOP = 1.12;
export const MONSTER_TOP: Record<MonsterKind, number> = {
  zombie: 1.08,
  wolf: 0.74,
  brute: 1.55,
  guardian: 2.35,
  nest_lord: 1.95,
  skeleton: 1.08,
  bat: 1.2,
  dungeon_lord: 2.0,
};
/** Half width of each figure on screen, in tiles (pick boxes). */
export const MONSTER_HALF_W: Record<MonsterKind, number> = {
  zombie: 0.36,
  wolf: 0.5,
  brute: 0.55,
  guardian: 1.0,
  nest_lord: 0.75,
  skeleton: 0.34,
  bat: 0.45,
  dungeon_lord: 0.8,
};
/** Flying monsters hover this high (tiles). */
export const FLY_HEIGHT: Partial<Record<MonsterKind, number>> = { bat: 0.72 };

const EYE_RGB: Record<MonsterKind, string> = {
  zombie: '255,60,50',
  wolf: '255,215,70',
  brute: '255,50,40',
  guardian: '255,210,80',
  nest_lord: '255,40,30',
  skeleton: '120,220,255',
  bat: '255,70,90',
  dungeon_lord: '210,110,255',
};

interface HumanStyle {
  skin: string;
  shirt: string;
  pants: string;
  hair: string | null;
  bodyW: number;
  headR: number;
  limbW: number;
  handR: number;
  /** Lean forward (tiles of head offset). */
  lean: number;
  eye: string;
  eyeR: number;
}

interface HumanPose {
  /** Leg swing −1..1 (walk cycle sin). */
  swing: number;
  /** Stride amplitude 0..1.3 (idle 0, run > 1). */
  amp: number;
  /** Breathing offset of the chest. */
  breath: number;
  /** Arms: 0 hang, 1 reach forward (zombie), 2 raised (cast / wind-up). */
  arms: number;
  /** Right arm swing progress 0..1, or −1. */
  swingT: number;
  /** Extra lean (wind-up: negative = leaning back). */
  lean: number;
}

/** Hands of the last humanoid built (for held items). */
const H = { rHand: 0, lHand: 0, rShoulder: 0, head: 0, chest: 0 };

function humanoid(rig: Rig, st: HumanStyle, pose: HumanPose): void {
  const sw = pose.swing * pose.amp;
  const lift = Math.abs(sw) * 0.05;
  const bob = Math.abs(pose.swing) * 0.025 * pose.amp;
  const lean = st.lean + pose.lean;
  const hipU = 0.44 + bob;
  const hipL = rig.p(0, -0.085, hipU);
  const hipR = rig.p(0, 0.085, hipU);
  const footL = rig.p(sw * 0.17, -0.1, 0.03 + (sw > 0 ? lift : 0));
  const footR = rig.p(-sw * 0.17, 0.1, 0.03 + (sw < 0 ? lift : 0));
  rig.line(hipL, footL, st.limbW * 1.1, st.pants);
  rig.line(hipR, footR, st.limbW * 1.1, st.pants);
  // feet
  rig.ball(rig.p(sw * 0.17 + 0.04, -0.1, 0.04 + (sw > 0 ? lift : 0)), st.limbW * 0.62, '#2c2420');
  rig.ball(rig.p(-sw * 0.17 + 0.04, 0.1, 0.04 + (sw < 0 ? lift : 0)), st.limbW * 0.62, '#2c2420');
  const pelvis = rig.p(0, 0, hipU + 0.04);
  const chestU = 0.72 + bob + pose.breath;
  const chest = rig.p(lean * 0.55, 0, chestU);
  rig.line(pelvis, chest, st.bodyW, st.shirt);
  const shU = chestU - 0.02;
  const shL = rig.p(lean * 0.55, -0.17 * (st.bodyW / 0.3), shU);
  const shR = rig.p(lean * 0.55, 0.17 * (st.bodyW / 0.3), shU);
  // arms
  let hl: number;
  let hr: number;
  const armL = 0.3 * (st.bodyW / 0.3) ** 0.3;
  if (pose.arms === 1) {
    hl = rig.p(lean * 0.55 + armL + sw * 0.03, -0.15, shU - 0.06 + sw * 0.03);
    hr = rig.p(lean * 0.55 + armL - sw * 0.03, 0.15, shU - 0.06 - sw * 0.03);
  } else if (pose.arms === 2) {
    hl = rig.p(lean * 0.55 + 0.08, -0.2, shU + armL * 0.95);
    hr = rig.p(lean * 0.55 + 0.08, 0.2, shU + armL * 0.95);
  } else {
    hl = rig.p(lean * 0.55 - sw * 0.13, -0.2, shU - armL * 0.92);
    hr = rig.p(lean * 0.55 + sw * 0.13, 0.2, shU - armL * 0.92);
  }
  if (pose.swingT >= 0) {
    // Right arm: raised behind the head, slashing down to the front.
    const e = 1 - (1 - pose.swingT) * (1 - pose.swingT);
    const th = -1.9 + 3.3 * e; // angle from straight up, toward the front
    hr = rig.p(lean * 0.55 + Math.sin(th) * armL * 1.05, 0.16 + 0.05 * Math.sin(e * Math.PI), shU + Math.cos(th) * armL * 1.05);
  }
  rig.line(shL, hl, st.limbW, st.shirt);
  rig.line(shR, hr, st.limbW, st.shirt);
  rig.ball(hl, st.handR, st.skin);
  rig.ball(hr, st.handR, st.skin);
  // head
  const headU = chestU + 0.04 + st.headR * 1.05;
  const head = rig.p(lean, 0, headU);
  rig.ball(head, st.headR, st.skin, OUTLINE, 0.01);
  if (st.hair) {
    // hair cap: a ball a little behind and above the head center
    rig.ball(rig.p(lean - st.headR * 0.28, 0, headU + st.headR * 0.32), st.headR * 0.86, st.hair, null, 0.005);
  }
  const er = st.eyeR;
  rig.eye(rig.p(lean + st.headR * 0.86, -st.headR * 0.42, headU + st.headR * 0.05), er, st.eye);
  rig.eye(rig.p(lean + st.headR * 0.86, st.headR * 0.42, headU + st.headR * 0.05), er, st.eye);
  H.rHand = hr;
  H.lHand = hl;
  H.rShoulder = shR;
  H.head = head;
  H.chest = chest;
}

// ---------------------------------------------------------------- figures

export class Figures {
  private readonly rig = new Rig();
  private readonly strides = new WeakMap<object, Stride>();
  private eyeSink: EyeSink | null = null;
  private readonly style: HumanStyle = {
    skin: '#f1c9a0',
    shirt: '#888',
    pants: '#3b4252',
    hair: '#4a3020',
    bodyW: 0.3,
    headR: 0.165,
    limbW: 0.1,
    handR: 0.055,
    lean: 0,
    eye: '#1b1b1b',
    eyeR: 0.028,
  };
  private readonly pose: HumanPose = { swing: 0, amp: 0, breath: 0, arms: 0, swingT: -1, lean: 0 };

  /** Eye positions for the night glow: set before a frame's figures, null to skip. */
  setEyes(sink: EyeSink | null): void {
    this.eyeSink = sink;
  }

  /** Walk phase of an entity, advanced by its ground speed. */
  private stride(o: object, speed: number, now: number, perTile: number): number {
    let s = this.strides.get(o);
    if (!s) {
      s = { ph: (hashString(String((o as { id?: string }).id ?? '')) % 628) / 100, t: now };
      this.strides.set(o, s);
    }
    const dt = Math.min(0.1, Math.max(0, (now - s.t) / 1000));
    s.t = now;
    s.ph += dt * speed * perTile;
    return s.ph;
  }

  /**
   * A player: ctx = setTransform(s, 0, 0, s, footX, footY). Name colour shirt, worn armor in its set colour,
   * the held item in the right hand, swing / cast / hurt / death animations.
   */
  drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerView, now: number): void {
    const st = p.state;
    const rig = this.rig;
    const dead = !!st.dead;
    let fall = 0;
    if (dead) {
      const e = p.deadAt > 0 ? Math.min(1, (now - p.deadAt) / DEATH_MS) : 1;
      fall = (Math.PI / 2) * (1 - (1 - e) * (1 - e));
    }
    const fe = now - p.flashAt;
    const hurt = fe >= 0 && fe < FLASH_MS ? 1 - fe / FLASH_MS : 0;
    const angle = snapFacing(p.a);
    rig.begin(angle, 1, fall, -0.08 * hurt);
    const speed = dead ? 0 : p.speed;
    const ph = this.stride(p, speed, now, 3.6);
    const pose = this.pose;
    pose.swing = Math.sin(ph);
    pose.amp = Math.min(1.3, speed / 2.6);
    pose.breath = Math.sin(now * 0.0032 + ph) * 0.012;
    pose.lean = speed > 2.9 ? 0.06 : 0;
    const held = st.held ?? null;
    const anim = weaponStats(held).animMs;
    const se = now - p.swingAt;
    pose.swingT = !dead && se >= 0 && se < anim ? se / anim : -1;
    const ce = now - p.castAt;
    const casting = !dead && p.castSkill && ce >= 0 && ce < CAST_MS ? ce / CAST_MS : -1;
    pose.arms = casting >= 0 ? 2 : 0;
    if (casting >= 0) pose.swingT = -1;
    const sty = this.style;
    const body = dead ? '#8a8a8a' : nameColor(st.name);
    const tier = st.armor && !dead ? ITEMS[st.armor]?.gear?.tier : undefined;
    sty.shirt = tier ? mix(body, GEAR_TIERS[tier].color) : body;
    sty.skin = dead ? '#b8b0a8' : '#f1c9a0';
    sty.hair = HAIR[hashString(st.name) % HAIR.length];
    sty.pants = dead ? '#5a5a5a' : '#3b4252';
    sty.bodyW = 0.3;
    sty.headR = 0.165;
    sty.limbW = 0.1;
    sty.handR = 0.055;
    sty.lean = 0;
    sty.eye = dead ? '#555' : '#1b1b1b';
    sty.eyeR = 0.028;
    humanoid(rig, sty, pose);
    if (tier) {
      // Shoulder plates and a belt in the gear set's colour.
      const c = GEAR_TIERS[tier].color;
      rig.ball(rig.p(0, -0.2, 0.71), 0.075, c, OUTLINE, 0.01);
      rig.ball(rig.p(0, 0.2, 0.71), 0.075, c, OUTLINE, 0.01);
      rig.line(rig.p(0.02, -0.15, 0.5), rig.p(0.02, 0.15, 0.5), 0.05, c, null, 0.16);
    }
    if (held && ITEMS[held] && !dead) {
      const it = ITEMS[held];
      if (it.ranged) {
        // Bow held in front, pointing where the player faces.
        const hand = rig.p(0.32, 0.12, 0.66);
        const tip = rig.p(1.32, 0.12, 0.66);
        rig.emoji(hand, it.icon, 0.46, rig.angle(hand, tip) + Math.PI / 4, 0.05);
      } else {
        const a = rig.angle(H.rShoulder, H.rHand);
        // the item sticks out past the hand along the arm
        rig.emoji(H.rHand, it.icon, 0.44, a + Math.PI / 4 + (pose.swingT >= 0 ? 0 : -0.5), 0.04);
      }
    }
    if (casting >= 0 && p.castSkill) castGlow(ctx, SKILL_RGB[p.castSkill] ?? '255,255,255', casting, now);
    if (dead) ctx.globalAlpha *= 0.75;
    rig.flush(ctx, hurt ? `rgba(255,50,50,${(0.6 * hurt).toFixed(3)})` : null, null, '');
    if (dead) ctx.globalAlpha /= 0.75;
    if (casting >= 0 && p.castSkill) {
      // sparks around the raised hands
      ctx.globalCompositeOperation = 'lighter';
      const rgb = SKILL_RGB[p.castSkill] ?? '255,255,255';
      for (const h of [H.lHand, H.rHand]) {
        const g = ctx.createRadialGradient(rig.X[h], rig.Y[h], 0, rig.X[h], rig.Y[h], 0.2);
        g.addColorStop(0, `rgba(${rgb},${(0.9 * (1 - casting)).toFixed(3)})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(rig.X[h] - 0.2, rig.Y[h] - 0.2, 0.4, 0.4);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /**
   * A monster: ctx = setTransform(s, 0, 0, s, footX, footY). dying: 0..1 death progress for the `sc.dying` list,
   * −1 alive. Eye glow positions go to the sink (device px = foot + view · s) when eyeOrigin is given.
   */
  drawMonster(ctx: CanvasRenderingContext2D, m: MonsterView, now: number, dying: number, ex: number, ey: number, s: number): void {
    const rig = this.rig;
    const kind = m.state.kind;
    const def = MONSTERS[kind];
    const fe = now - m.flashAt;
    const hurt = fe >= 0 && fe < 150 ? 1 - fe / 150 : 0;
    const fall = dying >= 0 ? (Math.PI / 2) * Math.min(1, dying * 1.4) : 0;
    const wind = m.state.wind !== undefined && m.state.wind > 0 && dying < 0;
    const we = wind ? Math.min(1, (now - m.windAt) / 250) : 0;
    const speed = dying >= 0 ? 0 : m.speed;
    const ph = this.stride(m, speed, now, kind === 'wolf' ? 3.2 : kind === 'bat' ? 0 : 3.0);
    const angle = snapFacing(m.a);
    const fly = FLY_HEIGHT[kind] ?? 0;
    const enraged = !!m.state.enraged && dying < 0;
    if (enraged) rageAura(ctx, MONSTER_HALF_W[kind], now);
    else if (def.boss || def.nestBoss || def.dungeonBoss) bossAura(ctx, kind, MONSTER_HALF_W[kind], now);
    const fly0 = fly ? fly + Math.sin(now * 0.006 + ph) * 0.06 : 0;
    rig.begin(angle, 1, fall, -0.1 * hurt - (wind ? 0.05 * we : 0), fly0);
    const pose = this.pose;
    pose.swing = Math.sin(ph);
    pose.amp = Math.min(1.2, speed / 2.2);
    pose.breath = Math.sin(now * 0.0028 + ph) * 0.012;
    pose.swingT = -1;
    pose.arms = 0;
    pose.lean = wind ? -0.12 * we : 0;
    const sty = this.style;
    switch (kind) {
      case 'zombie':
        this.zombie(sty, pose, def.color, false, wind);
        humanoid(rig, sty, pose);
        // torn shirt patch, tilted head bandage
        rig.ball(rig.p(0.04, 0.08, 0.6), 0.05, 'rgba(60,40,30,0.85)', null, 0.12);
        break;
      case 'brute':
        rig.begin(angle, 1.45, fall, -0.08 * hurt, fly0);
        this.zombie(sty, pose, def.color, true, wind);
        humanoid(rig, sty, pose);
        rig.ball(rig.p(0.05, -0.12, 0.68), 0.06, '#5a7a50', null, 0.12);
        break;
      case 'skeleton':
        this.skeleton(pose, wind);
        break;
      case 'wolf':
        this.wolf(pose, def.color, now, wind ? we : 0);
        break;
      case 'bat':
        this.bat(def.color, now, ph);
        break;
      case 'nest_lord':
        rig.begin(angle, 1.7, fall, -0.06 * hurt, fly0);
        this.zombie(sty, pose, def.color, true, wind);
        sty.shirt = '#5a1c1c';
        sty.pants = '#3a1212';
        sty.skin = def.color;
        humanoid(rig, sty, pose);
        this.horns(H.head, '#d9ccb0', 0.18);
        this.crown(H.head, '#efe4cc', 0.15);
        // bone claws
        rig.line(H.rHand, rig.p(0.62, 0.18, pose.arms === 2 ? 1.1 : 0.62), 0.03, '#e8dcc4', OUTLINE, 0.02);
        rig.line(H.lHand, rig.p(0.62, -0.18, pose.arms === 2 ? 1.1 : 0.62), 0.03, '#e8dcc4', OUTLINE, 0.02);
        break;
      case 'dungeon_lord':
        rig.begin(angle, 1.75, fall, -0.06 * hurt, fly0);
        this.dungeonLord(pose, def.color, now, wind);
        break;
      case 'guardian':
        rig.begin(angle, 2.1, fall, -0.05 * hurt, fly0);
        this.guardian(pose, now, wind);
        break;
    }
    if (wind) {
      // red glint at the striking hand / jaw
      const hp = kind === 'wolf' || kind === 'bat' ? H.head : H.rHand;
      glint(ctx, rig.X[hp], rig.Y[hp] - 0.05, 0.16 * Math.max(0.6, rig.scale * 0.6), now);
    }
    const sink = this.eyeSink;
    const visibleEyes = sink && dying < 0 && rig.towardViewer > -0.35;
    if (visibleEyes) this.eyeAdapter.set(sink, ex, ey, s);
    if (dying >= 0) ctx.globalAlpha *= Math.max(0, 1 - dying);
    rig.flush(ctx, hurt ? `rgba(255,255,255,${(0.7 * hurt).toFixed(3)})` : enraged ? `rgba(255,30,20,${(0.12 + 0.1 * Math.sin(now * 0.012)).toFixed(3)})` : null, visibleEyes ? this.eyeAdapter : null, EYE_RGB[kind]);
    if (dying >= 0) ctx.globalAlpha = 1;
  }

  private readonly eyeAdapter = new (class implements EyeSink {
    private sink: EyeSink | null = null;
    private ex = 0;
    private ey = 0;
    private s = 1;
    set(sink: EyeSink, ex: number, ey: number, s: number): void {
      this.sink = sink;
      this.ex = ex;
      this.ey = ey;
      this.s = s;
    }
    add(x: number, y: number, r: number, rgb: string): void {
      this.sink?.add(this.ex + x * this.s, this.ey + y * this.s, r * this.s, rgb);
    }
  })();

  // ---------------------------------------------------------------- models

  private zombie(sty: HumanStyle, pose: HumanPose, skin: string, big: boolean, wind: boolean): void {
    sty.skin = big ? '#5a7a50' : '#86a874';
    sty.shirt = big ? skin : '#5b4a3a';
    sty.pants = big ? '#2e3a2a' : '#3d3a4a';
    sty.hair = big ? null : '#2a2a22';
    sty.bodyW = big ? 0.42 : 0.29;
    sty.headR = big ? 0.15 : 0.155;
    sty.limbW = big ? 0.14 : 0.09;
    sty.handR = big ? 0.085 : 0.05;
    sty.lean = big ? 0.14 : 0.1;
    sty.eye = '#ff3a2a';
    sty.eyeR = 0.032;
    pose.amp *= 0.7; // shamble
    pose.arms = wind ? 2 : 1;
  }

  private skeleton(pose: HumanPose, wind: boolean): void {
    const rig = this.rig;
    const bone = '#e6e0cc';
    const sw = pose.swing * pose.amp;
    const hipU = 0.44;
    const footL = rig.p(sw * 0.17, -0.09, 0.03);
    const footR = rig.p(-sw * 0.17, 0.09, 0.03);
    const hipL = rig.p(0, -0.08, hipU);
    const hipR = rig.p(0, 0.08, hipU);
    rig.line(hipL, footL, 0.05, bone);
    rig.line(hipR, footR, 0.05, bone);
    rig.line(hipL, hipR, 0.06, bone);
    const lean = pose.lean + 0.04;
    const neck = rig.p(lean, 0, 0.78);
    rig.line(rig.p(0, 0, hipU), neck, 0.045, bone);
    // ribs
    for (const u of [0.56, 0.64, 0.72]) rig.line(rig.p(lean * 0.6 + 0.04, -0.12, u), rig.p(lean * 0.6 + 0.04, 0.12, u), 0.035, bone, OUTLINE, 0.04);
    const shL = rig.p(lean, -0.14, 0.75);
    const shR = rig.p(lean, 0.14, 0.75);
    const hl = wind ? rig.p(lean + 0.05, -0.18, 1.05) : rig.p(lean + 0.3 + sw * 0.04, -0.14, 0.66);
    const hr = wind ? rig.p(lean + 0.05, 0.18, 1.05) : rig.p(lean + 0.3 - sw * 0.04, 0.14, 0.66);
    rig.line(shL, hl, 0.045, bone);
    rig.line(shR, hr, 0.045, bone);
    const head = rig.p(lean + 0.02, 0, 0.93);
    rig.ball(head, 0.15, '#ece6d2', OUTLINE, 0.01);
    rig.ball(rig.p(lean + 0.1, 0, 0.84), 0.07, '#d6cfba', OUTLINE, 0.005);
    rig.ball(rig.p(lean + 0.14, -0.06, 0.95), 0.04, '#1a1420', null, 0.015);
    rig.ball(rig.p(lean + 0.14, 0.06, 0.95), 0.04, '#1a1420', null, 0.015);
    rig.eye(rig.p(lean + 0.15, -0.06, 0.95), 0.018, '#8fe0ff', 0.03);
    rig.eye(rig.p(lean + 0.15, 0.06, 0.95), 0.018, '#8fe0ff', 0.03);
    H.head = head;
    H.rHand = hr;
    H.lHand = hl;
  }

  private wolf(pose: HumanPose, color: string, now: number, crouch: number): void {
    const rig = this.rig;
    const sw = pose.swing * Math.max(0.15, pose.amp);
    const low = crouch * 0.07;
    const rear = rig.p(-0.24, 0, 0.36 - low);
    const front = rig.p(0.18, 0, 0.4 - low);
    // legs (diagonal pairs move together)
    const legs: [number, number, number][] = [
      [0.16, -0.09, sw],
      [0.16, 0.09, -sw],
      [-0.22, -0.09, -sw],
      [-0.22, 0.09, sw],
    ];
    for (const [f, r, s] of legs) {
      rig.line(rig.p(f, r, 0.32 - low), rig.p(f + s * 0.14, r, 0.03 + Math.max(0, s) * 0.04), 0.07, '#5f5f68');
    }
    rig.line(rear, front, 0.27, color);
    rig.ball(rig.p(-0.02, 0, 0.47 - low), 0.08, '#8e8e98', null, 0.01); // back fur
    // tail
    const wag = Math.sin(now * 0.012) * 0.07;
    rig.line(rig.p(-0.34, 0, 0.4 - low), rig.p(-0.5, wag, 0.5 - low), 0.07, '#6a6a72');
    // head + snout + ears
    const head = rig.p(0.36, 0, 0.5 - low * 1.6);
    rig.ball(head, 0.13, color, OUTLINE, 0.02);
    const snoutEnd = rig.p(0.54, 0, 0.45 - low * 1.6);
    rig.line(head, snoutEnd, 0.1, '#a2a2aa', OUTLINE, 0.05);
    rig.ball(rig.p(0.57, 0, 0.46 - low * 1.6), 0.03, '#151515', null, 0.07);
    for (const sgn of [-1, 1]) {
      rig.poly(rig.p(0.33, sgn * 0.04, 0.6 - low), rig.p(0.3, sgn * 0.11, 0.72 - low), rig.p(0.38, sgn * 0.1, 0.6 - low), rig.p(0.38, sgn * 0.1, 0.6 - low), '#6a6a72', OUTLINE, 0.03);
    }
    rig.eye(rig.p(0.46, -0.06, 0.55 - low * 1.6), 0.026, '#ffd24a', 0.06);
    rig.eye(rig.p(0.46, 0.06, 0.55 - low * 1.6), 0.026, '#ffd24a', 0.06);
    H.head = head;
    H.rHand = snoutEnd;
  }

  private bat(color: string, now: number, ph: number): void {
    const rig = this.rig;
    const flap = Math.sin(now * 0.03 + ph);
    const body = rig.p(0, 0, 0.0);
    rig.ball(body, 0.1, color, OUTLINE, 0);
    const head = rig.p(0.09, 0, 0.06);
    rig.ball(head, 0.075, color, OUTLINE, 0.02);
    for (const sgn of [-1, 1]) {
      const root = rig.p(0, sgn * 0.05, 0.02);
      const tip = rig.p(-0.04, sgn * 0.42, 0.06 + flap * 0.26);
      const mid = rig.p(-0.16, sgn * 0.26, -0.04 + flap * 0.12);
      const back = rig.p(-0.1, sgn * 0.08, -0.02);
      rig.poly(root, tip, mid, back, '#2b2138', OUTLINE, -0.02);
      rig.poly(rig.p(0.08, sgn * 0.03, 0.11), rig.p(0.07, sgn * 0.07, 0.2), rig.p(0.11, sgn * 0.06, 0.11), rig.p(0.11, sgn * 0.06, 0.11), color, OUTLINE, 0.03);
    }
    rig.eye(rig.p(0.15, -0.035, 0.08), 0.02, '#ff4a5a', 0.06);
    rig.eye(rig.p(0.15, 0.035, 0.08), 0.02, '#ff4a5a', 0.06);
    H.head = head;
    H.rHand = head;
  }

  private horns(head: number, color: string, r: number): void {
    const rig = this.rig;
    const hx = rig.X[head];
    void hx;
    for (const sgn of [-1, 1]) {
      const base = rig.p(0.06, sgn * 0.1, 1.05 + r * 0.7);
      const mid = rig.p(0.1, sgn * 0.24, 1.17 + r * 0.7);
      const tip = rig.p(0.22, sgn * 0.26, 1.3 + r * 0.7);
      rig.line(base, mid, 0.055, color, OUTLINE, 0.01);
      rig.line(mid, tip, 0.035, color, OUTLINE, 0.01);
    }
  }

  private crown(head: number, color: string, r: number): void {
    const rig = this.rig;
    void head;
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.6 + i * 0.2);
      const base = rig.p(0.08 + Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, 1.2);
      const tip = rig.p(0.08 + Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, 1.3);
      rig.line(base, tip, 0.035, color, OUTLINE, 0.015);
    }
  }

  private dungeonLord(pose: HumanPose, color: string, now: number, wind: boolean): void {
    const rig = this.rig;
    const sty = this.style;
    const glow = 0.55 + 0.45 * Math.sin(now * 0.005);
    // cape behind
    const capeWave = Math.sin(now * 0.004) * 0.04;
    rig.poly(rig.p(-0.04, -0.2, 0.74), rig.p(-0.04, 0.2, 0.74), rig.p(-0.3 + capeWave, 0.26, 0.08), rig.p(-0.3 - capeWave, -0.26, 0.08), '#1b0e28', OUTLINE, -0.2);
    sty.skin = '#251a31';
    sty.shirt = '#2a1f36';
    sty.pants = '#1d1427';
    sty.hair = null;
    sty.bodyW = 0.36;
    sty.headR = 0.15;
    sty.limbW = 0.11;
    sty.handR = 0.07;
    sty.lean = 0.02;
    sty.eye = '#d68aff';
    sty.eyeR = 0.03;
    pose.arms = wind ? 2 : 0;
    pose.amp *= 0.8;
    humanoid(rig, sty, pose);
    // violet chest rune, pauldrons
    rig.ball(rig.p(0.15, 0, 0.62), 0.05, `rgba(200,130,255,${glow.toFixed(3)})`, null, 0.17);
    rig.ball(rig.p(0.02, -0.21, 0.72), 0.09, '#2d2139', OUTLINE, 0.01);
    rig.ball(rig.p(0.02, 0.21, 0.72), 0.09, '#2d2139', OUTLINE, 0.01);
    this.horns(H.head, '#c4b6da', 0.15);
    this.crown(H.head, '#e8c050', 0.14);
    // greatsword from the right hand
    const tipU = wind ? 1.7 : 0.95;
    const tip = rig.p(wind ? -0.1 : 0.55, 0.26, tipU);
    rig.line(H.rHand, tip, 0.07, '#2a2338', OUTLINE, 0.05);
    rig.line(H.rHand, tip, 0.025, `rgba(200,130,255,${glow.toFixed(3)})`, null, 0.06);
    rig.line(rig.p(0.02, 0.17, 0.42), rig.p(0.02, 0.35, 0.42), 0.04, '#c9a640', null, 0.06);
    void color;
  }

  private guardian(pose: HumanPose, now: number, wind: boolean): void {
    const rig = this.rig;
    const sty = this.style;
    const glow = 0.55 + 0.45 * Math.sin(now * 0.005);
    sty.skin = '#6f6d68';
    sty.shirt = '#8d8b84';
    sty.pants = '#6c6a64';
    sty.hair = null;
    sty.bodyW = 0.5;
    sty.headR = 0.12;
    sty.limbW = 0.16;
    sty.handR = 0.13;
    sty.lean = 0.06;
    sty.eye = '#ffd24a';
    sty.eyeR = 0.025;
    pose.arms = wind ? 2 : 0;
    pose.amp *= 0.6;
    humanoid(rig, sty, pose);
    // gold band, glowing rune, head crest
    rig.line(rig.p(0.06, -0.24, 0.6), rig.p(0.06, 0.24, 0.6), 0.06, '#e0b040', null, 0.27);
    rig.ball(rig.p(0.2, 0, 0.7), 0.06, `rgba(120,235,255,${glow.toFixed(3)})`, null, 0.25);
    rig.ball(rig.p(0.04, -0.27, 0.72), 0.12, '#7a7872', OUTLINE, 0.01);
    rig.ball(rig.p(0.04, 0.27, 0.72), 0.12, '#7a7872', OUTLINE, 0.01);
    rig.line(rig.p(0.05, 0, 1.08), rig.p(-0.05, 0, 1.18), 0.06, '#d9ae45', OUTLINE, 0.02);
  }
}

// ---------------------------------------------------------------- effects around figures (view units)

function castGlow(ctx: CanvasRenderingContext2D, rgb: string, e: number, now: number): void {
  const a = Math.sin(e * Math.PI);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, ISO_H / ISO_W);
  const r = 0.45 + e * 0.35;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${(0.45 * a).toFixed(3)})`);
  g.addColorStop(0.7, `rgba(${rgb},${(0.2 * a).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.strokeStyle = `rgba(${rgb},${(0.8 * a).toFixed(3)})`;
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, now * 0.004, now * 0.004 + Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();
}

function rageAura(ctx: CanvasRenderingContext2D, half: number, now: number): void {
  const p = 0.5 + 0.5 * Math.sin(now * 0.012);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.scale(1, ISO_H / ISO_W);
  const r = half * 1.5 + 0.15 * p;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(255,40,20,${(0.35 + 0.25 * p).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,20,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

function bossAura(ctx: CanvasRenderingContext2D, kind: MonsterKind, half: number, now: number): void {
  const glow = 0.55 + 0.45 * Math.sin(now * 0.005);
  const rgb = kind === 'dungeon_lord' ? '150,60,255' : kind === 'guardian' ? '255,200,90' : '210,20,20';
  ctx.save();
  ctx.scale(1, ISO_H / ISO_W);
  const r = half * 1.45;
  const g = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb},${(0.3 * glow).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

/** Red four-point glint (monster wind-up). */
function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, now: number): void {
  const p = 0.6 + 0.4 * Math.sin(now * 0.04);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.4);
  g.addColorStop(0, `rgba(255,80,60,${(0.8 * p).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
  const k = r * 0.16;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + k, y - k, x + r, y);
  ctx.quadraticCurveTo(x + k, y + k, x, y + r);
  ctx.quadraticCurveTo(x - k, y + k, x - r, y);
  ctx.quadraticCurveTo(x - k, y - k, x, y - r);
  ctx.fillStyle = `rgba(255,230,210,${p.toFixed(3)})`;
  ctx.fill();
  ctx.restore();
}

const HAIR = ['#3a2416', '#5a3a20', '#1e1a18', '#8a5a2a', '#c09048', '#6a2a1a', '#2a2a3a'];

/** 50/50 mix of two CSS colours (hsl or #rrggbb) via a cache: name colour + gear colour. */
const mixCache = new Map<string, string>();
function mix(a: string, b: string): string {
  const key = a + '|' + b;
  let c = mixCache.get(key);
  if (!c) {
    const ca = parseColor(a);
    const cb = parseColor(b);
    c = `rgb(${Math.round(ca[0] * 0.45 + cb[0] * 0.55)},${Math.round(ca[1] * 0.45 + cb[1] * 0.55)},${Math.round(ca[2] * 0.45 + cb[2] * 0.55)})`;
    mixCache.set(key, c);
  }
  return c;
}

let parseCtx: CanvasRenderingContext2D | null = null;
function parseColor(c: string): [number, number, number] {
  if (!parseCtx) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    parseCtx = cv.getContext('2d', { willReadFrequently: true })!;
  }
  parseCtx.clearRect(0, 0, 1, 1);
  parseCtx.fillStyle = c;
  parseCtx.fillRect(0, 0, 1, 1);
  const d = parseCtx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
