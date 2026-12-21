/**
 * Visual effects from S2C `fx` messages (2.5D isometric view, 2026-12-17). Two passes, both called by the renderer:
 * - drawWorld(ctx, now): flat things on the ground, in world tile units under the ground iso matrix (circles come out
 *   as ellipses): boss telegraphs, area bursts, weapon slashes, the shadow of a thrown rock.
 * - draw(ctx, project, now): screen space (ctx at the dpr transform, CSS px), things above the ground placed with
 *   project(x, y, h): floating numbers, flying arrows / rocks / turret shots, impact sparks, summon smoke.
 *
 * Kinds: dmg / crit / heal / text (floating numbers; crit bigger and gold; numbers on a boss keep a readable fixed
 * size), telegraph (warning circle filling up over dur, then a flash), shot (turret bolt), arrow (flies x,y → x2,y2
 * over dur with a small arc), rock (high arc with a ground shadow), slash (swing arc at angle a, radius r), burst
 * (expanding ground ring of radius r), summon (purple puff). Monster deaths are drawn by the renderer (Scene.dying).
 * RPG overhaul 2026-12-18: bolt (magic bolt, green core / purple trail), bone (bone arrow; text 'dark' = dark purple
 * bolt), spirit (wisp dart), dash (afterimage streak), roots (vines rising in radius r for dur), poison (green cloud
 * radius r for dur), aura (expanding blue ring), heal_area (green circle with rising sparkles for dur), status (icon
 * pop, text = StatusId), phase (boss phase change: big shockwave + flash). Pixel icons come from art/icons.ts.
 *
 * Everything is pooled (free lists per kind) and capped, so a busy fight does not allocate every frame.
 */
import { COMBAT, STATUSES } from '../../../shared/index';
import type { S2C, StatusId } from '../../../shared/index';
import { ICON } from './art/icons';
import { drawEmoji } from './sprites';

type FxMsg = Extract<S2C, { t: 'fx' }>;
/** World point (+ height in tiles) → CSS px on the canvas. */
export type Project = (x: number, y: number, h?: number) => [number, number];

/** Extra context Game knows about an fx (who it hit). */
export interface FxHint {
  /** The number belongs to a boss (fixed, readable size instead of growing with the amount). */
  boss?: boolean;
  /** The number is damage the own player took (red) rather than damage dealt (warm white). */
  self?: boolean;
  /** Element of a staff bolt (color). */
  bolt?: BoltTint;
}

export type BoltTint = 'fire' | 'ice' | 'spark';
/** core, middle, trail (r,g,b). */
const BOLT_RGB: Record<BoltTint, [string, string, string]> = {
  fire: ['255,236,170', '255,130,40', '200,50,20'],
  ice: ['240,252,255', '110,205,255', '60,110,230'],
  spark: ['255,255,220', '255,232,80', '170,130,255'],
};

const FONT = '"Segoe UI", system-ui, sans-serif';
const TEXT_LIFE_MS = 1000;
const CRIT_LIFE_MS = 1250;
const FLASH_MS = 260;
const SHOT_SPEED = 40; // tiles per second (turret bolt)
const SLASH_MS = 230;
const BURST_MS = 420;
const MAX_TEXT = 90;
const MAX_PROJ = 80;
const MAX_PARTS = 260;
const MAX_GROUND = 40;

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  crit: boolean;
  /** Sideways drift in tiles over the lifetime (separates numbers landing on the same spot). */
  drift: number;
  t0: number;
  life: number;
}

interface Telegraph {
  x: number;
  y: number;
  r: number;
  t0: number;
  dur: number; // ms
}

interface Ground {
  kind: 'slash' | 'burst';
  x: number;
  y: number;
  r: number;
  a: number;
  t0: number;
  dur: number;
}

type ProjKind = 'arrow' | 'rock' | 'shot' | 'bolt' | 'bone' | 'dark' | 'spirit';

interface Proj {
  kind: ProjKind;
  x: number;
  y: number;
  x2: number;
  y2: number;
  t0: number;
  dur: number; // ms
  /** Arc height in tiles at the midpoint. */
  arc: number;
  h0: number;
  h1: number;
  spin: number;
  tint: BoltTint | null;
}

/** Lasting area effects (roots, poison cloud, heal circle, aura ring, phase shockwave, dash streak, status pop). */
interface Area {
  kind: 'roots' | 'poison' | 'heal' | 'aura' | 'phase' | 'dash' | 'status';
  x: number;
  y: number;
  x2: number;
  y2: number;
  r: number;
  t0: number;
  dur: number;
  seed: number;
  text: string;
}

interface Part {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  /** Gravity in tiles / s² on h (0 = floats). */
  g: number;
  t0: number;
  life: number;
  size: number;
  /** Grows with age (smoke). */
  grow: number;
  color: string;
}

/** Swap-remove with a free list: arrays never shrink their backing objects. */
class Pool<T> {
  readonly live: T[] = [];
  private readonly free: T[] = [];
  constructor(
    private readonly make: () => T,
    private readonly cap: number,
  ) {}

  get(): T {
    if (this.live.length >= this.cap) {
      // Recycle the oldest.
      const old = this.live.shift()!;
      this.live.push(old);
      return old;
    }
    const o = this.free.pop() ?? this.make();
    this.live.push(o);
    return o;
  }

  /** Keeps the items for which keep() is true; the others go back to the free list. Order is kept. */
  sweep(keep: (o: T) => boolean): void {
    const a = this.live;
    let w = 0;
    for (let i = 0; i < a.length; i++) {
      const o = a[i];
      if (keep(o)) a[w++] = o;
      else this.free.push(o);
    }
    a.length = w;
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class FxLayer {
  private readonly texts = new Pool<FloatText>(() => ({ x: 0, y: 0, text: '', color: '', size: 15, crit: false, drift: 0, t0: 0, life: 0 }), MAX_TEXT);
  private readonly telegraphs = new Pool<Telegraph>(() => ({ x: 0, y: 0, r: 0, t0: 0, dur: 0 }), 24);
  private readonly ground = new Pool<Ground>(() => ({ kind: 'burst', x: 0, y: 0, r: 0, a: 0, t0: 0, dur: 0 }), MAX_GROUND);
  private readonly projs = new Pool<Proj>(() => ({ kind: 'arrow', x: 0, y: 0, x2: 0, y2: 0, t0: 0, dur: 0, arc: 0, h0: 0, h1: 0, spin: 0, tint: null }), MAX_PROJ);
  private readonly areas = new Pool<Area>(() => ({ kind: 'aura', x: 0, y: 0, x2: 0, y2: 0, r: 0, t0: 0, dur: 0, seed: 0, text: '' }), 48);
  private readonly parts = new Pool<Part>(() => ({ x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, g: 0, t0: 0, life: 0, size: 0, grow: 0, color: '' }), MAX_PARTS);
  /** Last number position: numbers landing on the same spot within a moment stack upward. */
  private lastNum = { x: 0, y: 0, t: -1e9, n: 0 };

  add(m: FxMsg, hint: FxHint = {}): void {
    const now = performance.now();
    switch (m.kind) {
      case 'telegraph': {
        const t = this.telegraphs.get();
        t.x = m.x;
        t.y = m.y;
        t.r = m.r ?? 2.5;
        t.t0 = now;
        t.dur = Math.max(100, (m.dur ?? 1.2) * 1000);
        return;
      }
      case 'shot':
      case 'arrow':
      case 'rock':
        this.addProj(m, now);
        return;
      case 'slash': {
        const g = this.ground.get();
        g.kind = 'slash';
        g.x = m.x;
        g.y = m.y;
        g.r = m.r ?? 1.4;
        g.a = m.a ?? 0;
        g.t0 = now;
        g.dur = m.dur ? m.dur * 1000 : SLASH_MS;
        return;
      }
      case 'burst': {
        const g = this.ground.get();
        g.kind = 'burst';
        g.x = m.x;
        g.y = m.y;
        g.r = m.r ?? 2;
        g.a = 0;
        g.t0 = now;
        g.dur = BURST_MS;
        this.sparks(m.x, m.y, 0.3, 14, '#ffd27a', 3.2, now);
        return;
      }
      case 'summon':
        this.puff(m.x, m.y, now);
        return;
      case 'bolt':
      case 'bone':
      case 'spirit':
        this.addProj(m, now, hint.bolt);
        return;
      case 'dash':
        this.addArea('dash', m, now, 0, 380);
        this.dust(m.x, m.y, now);
        return;
      case 'roots':
        this.addArea('roots', m, now, 1.6, 2500);
        return;
      case 'poison':
        this.addArea('poison', m, now, 1.8, 4000);
        return;
      case 'heal_area':
        this.addArea('heal', m, now, 2.5, 3000);
        this.sparks(m.x, m.y, 0.2, 10, '#8affa8', 1.8, now);
        return;
      case 'aura':
        this.addArea('aura', m, now, 3, 900);
        return;
      case 'status':
        this.addArea('status', m, now, 0, 900);
        return;
      case 'phase':
        this.addArea('phase', m, now, 5, 1200);
        this.sparks(m.x, m.y, 1.0, 26, '#ffe08a', 4.5, now);
        this.sparks(m.x, m.y, 0.6, 14, '#ff6a4a', 3.5, now);
        return;
    }
    this.addText(m, hint, now);
  }

  private addArea(kind: Area['kind'], m: FxMsg, now: number, r: number, durMs: number): void {
    const a = this.areas.get();
    a.kind = kind;
    a.x = m.x;
    a.y = m.y;
    a.x2 = m.x2 ?? m.x;
    a.y2 = m.y2 ?? m.y;
    a.r = m.r ?? r;
    a.t0 = now;
    a.dur = kind === 'dash' || kind === 'status' || kind === 'phase' || kind === 'aura' ? (m.dur && kind === 'aura' ? Math.min(2000, m.dur * 1000) : durMs) : Math.max(300, m.dur ? m.dur * 1000 : durMs);
    a.seed = Math.random() * 1000;
    a.text = m.text ?? '';
  }

  private dust(x: number, y: number, now: number): void {
    for (let i = 0; i < 6; i++) {
      const p = this.parts.get();
      const a = Math.random() * Math.PI * 2;
      p.x = x;
      p.y = y;
      p.h = 0.05;
      p.vx = Math.cos(a) * 0.5;
      p.vy = Math.sin(a) * 0.5;
      p.vh = 0.4 + Math.random() * 0.4;
      p.g = 0;
      p.t0 = now;
      p.life = 400 + Math.random() * 200;
      p.size = 3 + Math.random() * 2;
      p.grow = 1.5;
      p.color = 'rgba(210,200,180,0.7)';
    }
  }

  private addProj(m: FxMsg, now: number, tint: BoltTint | null = null): void {
    const x2 = m.x2 ?? m.x;
    const y2 = m.y2 ?? m.y;
    const dist = Math.hypot(x2 - m.x, y2 - m.y);
    const p = this.projs.get();
    p.kind = m.kind === 'bone' && m.text === 'dark' ? 'dark' : (m.kind as ProjKind);
    p.tint = tint;
    p.x = m.x;
    p.y = m.y;
    p.x2 = x2;
    p.y2 = y2;
    p.t0 = now;
    p.spin = Math.random() * Math.PI * 2;
    if (m.kind === 'shot') {
      p.dur = Math.max(80, Math.min(300, (dist / SHOT_SPEED) * 1000));
      p.arc = 0;
      p.h0 = 1.4; // turret top
      p.h1 = 0.5;
    } else if (m.kind === 'arrow') {
      p.dur = Math.max(60, (m.dur ?? dist / COMBAT.arrowSpeed) * 1000);
      p.arc = Math.min(0.9, 0.12 + dist * 0.05);
      p.h0 = 0.6; // bow height
      p.h1 = 0.45; // chest height of the target
    } else if (m.kind === 'rock') {
      p.dur = Math.max(200, (m.dur ?? 1) * 1000);
      p.arc = Math.min(4, 1.5 + dist * 0.15);
      p.h0 = 1.2;
      p.h1 = 0;
    } else {
      // magic bolts, bone arrows, spirit darts: straight-ish, chest height
      p.dur = Math.max(60, (m.dur ?? dist / 10) * 1000);
      p.arc = m.kind === 'bone' && p.kind === 'bone' ? Math.min(0.6, 0.1 + dist * 0.04) : 0.05;
      p.h0 = m.kind === 'spirit' ? 0.9 : 0.65;
      p.h1 = 0.45;
    }
  }

  private addText(m: FxMsg, hint: FxHint, now: number): void {
    let s: string;
    let color: string;
    let size = 15;
    let crit = false;
    let life = TEXT_LIFE_MS;
    const amt = m.amount;
    if (m.kind === 'dmg' || m.kind === 'crit') {
      crit = m.kind === 'crit';
      s = amt !== undefined ? `${Math.round(amt)}` : (m.text ?? '');
      if (crit && s) s += '!';
      if (hint.self) {
        color = '#ff5a4a';
        s = s && amt !== undefined ? `-${s}` : s;
      } else color = crit ? '#ffd23a' : '#fff1e0';
      // Bigger hits read bigger, but bosses (thousands of hp) keep a fixed readable size.
      const grow = hint.boss || amt === undefined ? 0 : Math.min(5, Math.log10(Math.max(1, amt)) * 2.5);
      size = crit ? 21 + grow : 15 + grow;
      if (crit) life = CRIT_LIFE_MS;
      // Impact: a few sparks where it landed (crit: more, gold).
      if (!hint.self) this.sparks(m.x, m.y, 0.5, crit ? 9 : 4, crit ? '#ffd23a' : '#ffffff', crit ? 3 : 2.2, now);
    } else if (m.kind === 'heal') {
      s = amt !== undefined ? `+${Math.round(amt)}` : (m.text ?? '');
      color = '#6cff7a';
      size = 16;
    } else {
      s = m.text ?? (amt !== undefined ? String(amt) : '');
      color = s.includes('XP') ? '#8fd0ff' : '#ffffff';
      size = 14;
    }
    if (!s) return;
    // Stack numbers that land on the same spot quickly.
    const L = this.lastNum;
    const same = now - L.t < 350 && Math.hypot(m.x - L.x, m.y - L.y) < 0.8;
    L.n = same ? (L.n + 1) % 4 : 0;
    L.x = m.x;
    L.y = m.y;
    L.t = now;
    const f = this.texts.get();
    f.x = m.x + (Math.random() - 0.5) * 0.3;
    f.y = m.y + L.n * 0.0001;
    f.text = s;
    f.color = color;
    f.size = Math.round(size);
    f.crit = crit;
    f.drift = (L.n % 2 ? 1 : -1) * L.n * 0.18 + (Math.random() - 0.5) * 0.15;
    f.t0 = now - L.n * 90; // stacked numbers start a little higher
    f.life = life + L.n * 90;
  }

  /** Impact sparks for callers outside S2C fx (NPC work, fixtures). */
  sparkle(x: number, y: number, h: number, n: number, color: string, speed: number): void {
    this.sparks(x, y, h, n, color, speed, performance.now());
  }

  /** Motes floating up around a person or structure being healed / repaired. */
  rise(x: number, y: number, n: number, color: string): void {
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      const p = this.parts.get();
      const a = Math.random() * Math.PI * 2;
      const r = 0.1 + Math.random() * 0.3;
      p.x = x + Math.cos(a) * r;
      p.y = y + Math.sin(a) * r;
      p.h = Math.random() * 0.6;
      p.vx = 0;
      p.vy = 0;
      p.vh = 0.7 + Math.random() * 0.7;
      p.g = 0;
      p.t0 = now;
      p.life = 550 + Math.random() * 450;
      p.size = 1.8 + Math.random() * 1.4;
      p.grow = 0;
      p.color = color;
    }
  }

  private sparks(x: number, y: number, h: number, n: number, color: string, speed: number, now: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.parts.get();
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.6);
      p.x = x;
      p.y = y;
      p.h = h;
      p.vx = Math.cos(a) * v * 0.6;
      p.vy = Math.sin(a) * v * 0.6;
      p.vh = 1 + Math.random() * 2.5;
      p.g = 9;
      p.t0 = now;
      p.life = 260 + Math.random() * 220;
      p.size = 1.6 + Math.random() * 1.4;
      p.grow = 0;
      p.color = color;
    }
  }

  private puff(x: number, y: number, now: number): void {
    const g = this.ground.get();
    g.kind = 'burst';
    g.x = x;
    g.y = y;
    g.r = 0.9;
    g.a = 1; // purple
    g.t0 = now;
    g.dur = 500;
    for (let i = 0; i < 12; i++) {
      const p = this.parts.get();
      const a = Math.random() * Math.PI * 2;
      const v = 0.4 + Math.random() * 0.7;
      p.x = x + Math.cos(a) * 0.15;
      p.y = y + Math.sin(a) * 0.15;
      p.h = 0.1 + Math.random() * 0.3;
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
      p.vh = 0.6 + Math.random() * 0.8;
      p.g = 0;
      p.t0 = now;
      p.life = 550 + Math.random() * 350;
      p.size = 4 + Math.random() * 4;
      p.grow = 2.2;
      p.color = i % 3 === 0 ? '#c28cff' : '#8a7a9a';
    }
  }

  // ---------------------------------------------------------------- ground pass (world tile units, iso matrix)

  drawWorld(ctx: CanvasRenderingContext2D, now: number): void {
    this.telegraphs.sweep((t) => now - t.t0 < t.dur + FLASH_MS);
    for (const t of this.telegraphs.live) {
      const e = Math.max(0, (now - t.t0) / t.dur);
      if (e < 1) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.025);
        ctx.fillStyle = `rgba(255,40,30,${(0.12 + 0.1 * e).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,70,40,0.35)';
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * e, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,60,40,${(0.65 + 0.35 * pulse).toFixed(3)})`;
        ctx.lineWidth = 0.09;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const f = (now - t.t0 - t.dur) / FLASH_MS;
        ctx.strokeStyle = `rgba(255,220,180,${(1 - f).toFixed(3)})`;
        ctx.lineWidth = 0.2 * (1 - f) + 0.02;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r * (1 + 0.15 * f), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(255,120,60,${(0.35 * (1 - f)).toFixed(3)})`;
        ctx.fill();
      }
    }

    this.ground.sweep((g) => now - g.t0 < g.dur);
    ctx.lineCap = 'round';
    for (const g of this.ground.live) {
      const e = Math.min(1, Math.max(0, (now - g.t0) / g.dur));
      if (g.kind === 'slash') {
        // A bright crescent sweeping through the swing direction.
        const span = 1.9;
        const sweep = lerp(-span / 2, span / 2, Math.min(1, e * 1.6));
        const a0 = g.a - span / 2;
        const alpha = 1 - e;
        ctx.strokeStyle = `rgba(255,255,255,${(0.75 * alpha).toFixed(3)})`;
        ctx.lineWidth = 0.16 * (1 - e * 0.6);
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * (0.85 + 0.15 * e), a0, g.a + sweep);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,230,170,${(0.35 * alpha).toFixed(3)})`;
        ctx.lineWidth = 0.4 * (1 - e);
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * 0.7, a0, g.a + sweep);
        ctx.stroke();
      } else {
        const purple = g.a === 1;
        const r = g.r * (0.25 + 0.75 * (1 - (1 - e) * (1 - e)));
        const alpha = 1 - e;
        ctx.fillStyle = purple ? `rgba(170,110,255,${(0.25 * alpha).toFixed(3)})` : `rgba(255,170,70,${(0.3 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(g.x, g.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = purple ? `rgba(220,190,255,${(0.9 * alpha).toFixed(3)})` : `rgba(255,236,190,${(0.95 * alpha).toFixed(3)})`;
        ctx.lineWidth = 0.14 * alpha + 0.02;
        ctx.stroke();
      }
    }

    this.areas.sweep((a) => now - a.t0 < a.dur);
    for (const a of this.areas.live) this.drawAreaGround(ctx, a, now);

    // Shadows of thrown rocks (bigger and darker as the rock comes down).
    for (const p of this.projs.live) {
      if (p.kind !== 'rock') continue;
      const e = (now - p.t0) / p.dur;
      if (e < 0 || e > 1) continue;
      const h = p.arc * 4 * e * (1 - e);
      const r = 0.32 / (1 + h * 0.35);
      ctx.fillStyle = `rgba(0,0,0,${(0.35 / (1 + h * 0.3)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(lerp(p.x, p.x2, e), lerp(p.y, p.y2, e), r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------- screen pass (CSS px, dpr transform)

  draw(ctx: CanvasRenderingContext2D, project: Project, now: number): void {
    // One tile of world x on screen, in px: sizes of arrows and rocks follow the zoom.
    const [ox, oy] = project(0, 0);
    const [ux, uy] = project(1, 1);
    const tilePx = Math.max(8, Math.hypot(ux - ox, uy - oy));

    this.drawAreasScreen(ctx, project, now, tilePx);
    this.drawProjs(ctx, project, now, tilePx);
    this.drawParts(ctx, project, now, tilePx);
    this.drawTexts(ctx, project, now);
  }

  // ---------------------------------------------------------------- RPG overhaul areas

  /** Ground part of an area effect (world tile units under the iso matrix). */
  private drawAreaGround(ctx: CanvasRenderingContext2D, a: Area, now: number): void {
    const e = Math.min(1, Math.max(0, (now - a.t0) / a.dur));
    const fadeIn = Math.min(1, (now - a.t0) / 250);
    const fadeOut = Math.min(1, (1 - e) * a.dur / 350);
    const f = Math.min(fadeIn, fadeOut);
    switch (a.kind) {
      case 'roots': {
        ctx.fillStyle = `rgba(40,70,20,${(0.35 * f).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(110,190,60,${(0.7 * f).toFixed(3)})`;
        ctx.lineWidth = 0.06;
        ctx.setLineDash([0.18, 0.12]);
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r * (0.95 + 0.05 * Math.sin(now * 0.006)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }
      case 'poison': {
        for (let i = 0; i < 7; i++) {
          const ang = a.seed + i * 0.9 + now * 0.0004 * (i % 2 ? 1 : -1);
          const rr = a.r * (i === 0 ? 0 : 0.55);
          const cx = a.x + Math.cos(ang) * rr;
          const cy = a.y + Math.sin(ang) * rr;
          const br = a.r * (i === 0 ? 0.75 : 0.5) * (0.9 + 0.1 * Math.sin(now * 0.004 + i));
          ctx.fillStyle = `rgba(${i % 2 ? '120,200,40' : '90,160,30'},${(0.16 * f).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(cx, cy, br, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(160,240,70,${(0.45 * f).toFixed(3)})`;
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }
      case 'heal': {
        const p = 0.5 + 0.5 * Math.sin(now * 0.008);
        ctx.fillStyle = `rgba(90,230,130,${(0.14 * f).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(140,255,170,${((0.5 + 0.3 * p) * f).toFixed(3)})`;
        ctx.lineWidth = 0.07;
        ctx.stroke();
        // inner rotating rune ring
        ctx.setLineDash([0.25, 0.2]);
        ctx.lineDashOffset = -now * 0.0008;
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r * 0.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }
      case 'aura': {
        const r = a.r * (0.2 + 0.8 * (1 - (1 - e) * (1 - e)));
        ctx.strokeStyle = `rgba(122,184,255,${(0.9 * (1 - e)).toFixed(3)})`;
        ctx.lineWidth = 0.16 * (1 - e) + 0.03;
        ctx.beginPath();
        ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(122,184,255,${(0.14 * (1 - e)).toFixed(3)})`;
        ctx.fill();
        return;
      }
      case 'phase': {
        for (let k = 0; k < 2; k++) {
          const ek = Math.min(1, e * (k ? 1.4 : 1));
          const r = a.r * (0.1 + 0.9 * (1 - (1 - ek) * (1 - ek)));
          ctx.strokeStyle = k ? `rgba(255,110,60,${(0.8 * (1 - ek)).toFixed(3)})` : `rgba(255,240,200,${(0.95 * (1 - ek)).toFixed(3)})`;
          ctx.lineWidth = 0.3 * (1 - ek) + 0.04;
          ctx.beginPath();
          ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = `rgba(255,200,120,${(0.3 * (1 - e)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r * 0.6 * e + 0.5, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      case 'dash': {
        // a fading streak with afterimage blobs along x,y → x2,y2
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(220,235,255,${(0.35 * (1 - e)).toFixed(3)})`;
        ctx.lineWidth = 0.5 * (1 - e);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x2, a.y2);
        ctx.stroke();
        for (let i = 1; i <= 3; i++) {
          const t = i / 4;
          ctx.fillStyle = `rgba(200,225,255,${(0.25 * (1 - e) * t).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(lerp(a.x, a.x2, t), lerp(a.y, a.y2, t), 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      default:
        return;
    }
  }

  /** Upright parts of area effects (CSS px): vines, bubbles, sparkles, status pops, phase flash. */
  private drawAreasScreen(ctx: CanvasRenderingContext2D, project: Project, now: number, tilePx: number): void {
    if (!this.areas.live.length) return;
    const k = Math.max(1, Math.round(tilePx * 0.04));
    ctx.imageSmoothingEnabled = false;
    for (const a of this.areas.live) {
      const age = now - a.t0;
      const e = Math.min(1, Math.max(0, age / a.dur));
      const fade = Math.min(1, Math.min(age / 250, ((1 - e) * a.dur) / 350));
      switch (a.kind) {
        case 'roots': {
          const ic = ICON.vine();
          const n = Math.max(5, Math.round(a.r * 5));
          for (let i = 0; i < n; i++) {
            const ang = a.seed + i * 2.39996;
            const rr = a.r * Math.sqrt(((i * 0.618 + 0.13) % 1));
            const [sx, sy] = project(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr, 0);
            const grow = Math.min(1, age / (250 + (i % 4) * 80)) * fade;
            const sway = Math.round(Math.sin(now * 0.004 + i) * k * 0.5);
            const h = Math.max(1, Math.round(ic.height * k * 1.3 * grow));
            ctx.drawImage(ic, Math.round(sx - (ic.width * k) / 2) + sway, Math.round(sy - h), ic.width * k, h);
          }
          break;
        }
        case 'poison': {
          const ic = ICON.bubble();
          ctx.globalAlpha = fade;
          for (let i = 0; i < 8; i++) {
            const t = ((now * 0.0006 + i / 8 + a.seed) % 1);
            const ang = a.seed * 3 + i * 2.1;
            const rr = a.r * 0.8 * (((i * 0.37) % 1) * 0.9 + 0.1);
            const [sx, sy] = project(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr, t * 1.1);
            ctx.globalAlpha = fade * (1 - t);
            ctx.drawImage(ic, Math.round(sx), Math.round(sy), ic.width * k, ic.height * k);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'heal': {
          const ic = ICON.sparkle();
          for (let i = 0; i < 10; i++) {
            const t = ((now * 0.0007 + i / 10 + a.seed) % 1);
            const ang = a.seed + i * 2.4;
            const rr = a.r * 0.85 * (((i * 0.53) % 1) * 0.85 + 0.15);
            const [sx, sy] = project(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr, t * 1.4);
            ctx.globalAlpha = fade * Math.sin(t * Math.PI);
            ctx.drawImage(ic, Math.round(sx), Math.round(sy), ic.width * k, ic.height * k);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'status': {
          const def = STATUSES[a.text as StatusId];
          if (!def) break;
          const pop = e < 0.15 ? 0.6 + (e / 0.15) * 0.7 : 1.3 - Math.min(0.3, (e - 0.15) * 0.6);
          const [sx, sy] = project(a.x, a.y, 1.25 + e * 0.6);
          ctx.globalAlpha = e < 0.7 ? 1 : 1 - (e - 0.7) / 0.3;
          ctx.fillStyle = 'rgba(10,8,14,0.65)';
          const bw = 20 * pop;
          ctx.fillRect(sx - bw / 2, sy - bw / 2, bw, bw);
          ctx.strokeStyle = def.color;
          ctx.lineWidth = 2;
          ctx.strokeRect(sx - bw / 2 + 1, sy - bw / 2 + 1, bw - 2, bw - 2);
          ctx.imageSmoothingEnabled = true;
          drawEmoji(ctx, def.icon, sx, sy, 15 * pop);
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = 1;
          break;
        }
        case 'phase': {
          if (e < 0.35) {
            const [sx, sy] = project(a.x, a.y, 1.2);
            const r = tilePx * (1.5 + 5 * e);
            ctx.globalCompositeOperation = 'lighter';
            const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
            g.addColorStop(0, `rgba(255,250,230,${(0.9 * (1 - e / 0.35)).toFixed(3)})`);
            g.addColorStop(1, 'rgba(255,180,90,0)');
            ctx.fillStyle = g;
            ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
            ctx.globalCompositeOperation = 'source-over';
          }
          break;
        }
        default:
          break;
      }
    }
    ctx.imageSmoothingEnabled = true;
  }

  private projHeight(p: Proj, e: number): number {
    return lerp(p.h0, p.h1, e) + p.arc * 4 * e * (1 - e);
  }

  private drawProjs(ctx: CanvasRenderingContext2D, project: Project, now: number, tilePx: number): void {
    this.projs.sweep((p) => now - p.t0 < p.dur + (p.kind === 'rock' ? 0 : 140));
    if (!this.projs.live.length) return;
    ctx.lineCap = 'round';
    for (const p of this.projs.live) {
      const e = (now - p.t0) / p.dur;
      if (e > 1) {
        // Landed: a short flash at the target (arrows and bolts).
        const f = (now - p.t0 - p.dur) / 140;
        const [sx, sy] = project(p.x2, p.y2, p.h1);
        ctx.fillStyle =
          p.kind === 'shot'
            ? `rgba(255,230,150,${(1 - f).toFixed(3)})`
            : p.kind === 'bolt'
              ? `rgba(150,255,140,${(0.9 * (1 - f)).toFixed(3)})`
              : p.kind === 'dark'
                ? `rgba(190,110,255,${(0.9 * (1 - f)).toFixed(3)})`
                : p.kind === 'spirit'
                  ? `rgba(200,255,245,${(0.9 * (1 - f)).toFixed(3)})`
                  : `rgba(255,255,255,${(0.7 * (1 - f)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (0.06 + 0.12 * f) * tilePx, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const ec = Math.max(0, e);
      const hx = lerp(p.x, p.x2, ec);
      const hy = lerp(p.y, p.y2, ec);
      const [sx, sy] = project(hx, hy, this.projHeight(p, ec));
      if (p.kind === 'rock') {
        const r = 0.2 * tilePx;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.spin + e * 9);
        ctx.fillStyle = '#7a6a58';
        ctx.strokeStyle = '#3a3026';
        ctx.lineWidth = Math.max(1, tilePx * 0.03);
        ctx.beginPath();
        ctx.moveTo(-r, -r * 0.3);
        ctx.lineTo(-r * 0.4, -r);
        ctx.lineTo(r * 0.6, -r * 0.8);
        ctx.lineTo(r, r * 0.1);
        ctx.lineTo(r * 0.3, r);
        ctx.lineTo(-r * 0.7, r * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        continue;
      }
      // Direction on screen from a point slightly behind.
      const eb = Math.max(0, ec - 0.04);
      const [bx, by] = project(lerp(p.x, p.x2, eb), lerp(p.y, p.y2, eb), this.projHeight(p, eb));
      let dx = sx - bx;
      let dy = sy - by;
      const len = Math.hypot(dx, dy);
      if (len < 1e-3) {
        const [tx, ty] = project(p.x2, p.y2, p.h1);
        const [fx, fy] = project(p.x, p.y, p.h0);
        dx = tx - fx;
        dy = ty - fy;
      }
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      if (p.kind === 'shot') {
        const L = tilePx * 0.9;
        ctx.strokeStyle = 'rgba(255,200,80,0.35)';
        ctx.lineWidth = Math.max(2, tilePx * 0.1);
        ctx.beginPath();
        ctx.moveTo(sx - dx * L, sy - dy * L);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,245,190,0.95)';
        ctx.lineWidth = Math.max(1, tilePx * 0.035);
        ctx.stroke();
        continue;
      }
      if (p.kind === 'bolt' || p.kind === 'dark' || p.kind === 'spirit') {
        this.drawBolt(ctx, project, p, ec, sx, sy, tilePx, now);
        continue;
      }
      // Arrow: shaft, head, fletching (bone arrows: pale shaft, dark head).
      const L = tilePx * 0.55;
      const tx = sx - dx * L;
      const ty = sy - dy * L;
      const nx = -dy;
      const ny = dx;
      const w = Math.max(1.2, tilePx * 0.03);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = w * 3;
      ctx.beginPath();
      ctx.moveTo(tx - dx * L * 0.6, ty - dy * L * 0.6);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      const bone = p.kind === 'bone';
      ctx.strokeStyle = bone ? '#e6dfc8' : '#8a5a2b';
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      const hl = tilePx * 0.12;
      ctx.fillStyle = bone ? '#6a5a78' : '#d8d8d8';
      ctx.beginPath();
      ctx.moveTo(sx + dx * hl * 0.6, sy + dy * hl * 0.6);
      ctx.lineTo(sx - dx * hl * 0.4 + nx * hl * 0.45, sy - dy * hl * 0.4 + ny * hl * 0.45);
      ctx.lineTo(sx - dx * hl * 0.4 - nx * hl * 0.45, sy - dy * hl * 0.4 - ny * hl * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f2f2f2';
      ctx.lineWidth = Math.max(1, w * 0.8);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - dx * hl + nx * hl * 0.5, ty - dy * hl + ny * hl * 0.5);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - dx * hl - nx * hl * 0.5, ty - dy * hl - ny * hl * 0.5);
      ctx.stroke();
    }
  }

  /** Magic bolt (green core, purple trail), dark bolt (necromancer) or spirit dart, with a pixel trail. */
  private drawBolt(ctx: CanvasRenderingContext2D, project: Project, p: Proj, e: number, sx: number, sy: number, tilePx: number, now: number): void {
    const t = p.tint ? BOLT_RGB[p.tint] : null;
    const core = t ? t[0] : p.kind === 'bolt' ? '200,255,170' : p.kind === 'dark' ? '230,180,255' : '230,255,250';
    const mid = t ? t[1] : p.kind === 'bolt' ? '110,230,90' : p.kind === 'dark' ? '150,60,230' : '140,240,220';
    const trail = t ? t[2] : p.kind === 'bolt' ? '170,90,255' : p.kind === 'dark' ? '70,20,120' : '120,200,255';
    const px = Math.max(2, Math.round(tilePx * 0.05));
    ctx.globalCompositeOperation = 'lighter';
    // trail: pixel squares behind along the path
    for (let i = 1; i <= 7; i++) {
      const et = e - i * 0.035;
      if (et < 0) break;
      const [tx, ty] = project(lerp(p.x, p.x2, et), lerp(p.y, p.y2, et), this.projHeight(p, et));
      const a = (1 - i / 8) * 0.8;
      ctx.fillStyle = `rgba(${i < 3 ? mid : trail},${a.toFixed(3)})`;
      const sz = Math.max(1, Math.round(px * (1.4 - i * 0.12)));
      const jx = p.kind === 'spirit' ? Math.round(Math.sin(now * 0.03 + i) * px * 0.6) : 0;
      ctx.fillRect(Math.round(tx - sz / 2) + jx, Math.round(ty - sz / 2), sz, sz);
    }
    const r = tilePx * (p.kind === 'spirit' ? 0.2 : 0.24);
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, `rgba(${core},0.95)`);
    g.addColorStop(0.45, `rgba(${mid},0.55)`);
    g.addColorStop(1, `rgba(${mid},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgb(${core})`;
    ctx.fillRect(Math.round(sx - px), Math.round(sy - px), px * 2, px * 2);
    if (p.kind === 'spirit') {
      const ic = ICON.owl();
      const k = Math.max(1, Math.round(tilePx * 0.035));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(ic, Math.round(sx - (ic.width * k) / 2), Math.round(sy - (ic.height * k) / 2 - px * 2), ic.width * k, ic.height * k);
      ctx.imageSmoothingEnabled = true;
    }
  }

  private drawParts(ctx: CanvasRenderingContext2D, project: Project, now: number, tilePx: number): void {
    this.parts.sweep((p) => now - p.t0 < p.life);
    if (!this.parts.live.length) return;
    const k = tilePx / 40; // particle sizes are tuned for a 40 px tile
    for (const p of this.parts.live) {
      const t = (now - p.t0) / 1000;
      const e = (now - p.t0) / p.life;
      const h = Math.max(0, p.h + p.vh * t - 0.5 * p.g * t * t);
      const [sx, sy] = project(p.x + p.vx * t, p.y + p.vy * t, h);
      ctx.globalAlpha = Math.max(0, 1 - e * e);
      ctx.fillStyle = p.color;
      const s = (p.size + p.grow * p.size * e) * k;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.8, s), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawTexts(ctx: CanvasRenderingContext2D, project: Project, now: number): void {
    this.texts.sweep((f) => now - f.t0 < f.life);
    if (!this.texts.live.length) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of this.texts.live) {
      const e = Math.max(0, (now - f.t0) / f.life);
      const rise = 1 - (1 - e) * (1 - e); // ease out
      const alpha = e < 0.6 ? 1 : 1 - (e - 0.6) / 0.4;
      // Pop: crits overshoot (1.6 → 1), normal numbers grow in quickly.
      const pop = f.crit ? (e < 0.15 ? 1.6 - (e / 0.15) * 0.6 : 1) : e < 0.12 ? 0.75 + (e / 0.12) * 0.25 : 1;
      const [sx, sy] = project(f.x + f.drift * rise, f.y, 1.05 + rise * 0.9);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `${f.crit ? 900 : 'bold'} ${Math.round(f.size * pop)}px ${FONT}`;
      ctx.lineWidth = f.crit ? 4 : 3;
      ctx.strokeStyle = f.crit ? 'rgba(80,30,0,0.9)' : 'rgba(0,0,0,0.75)';
      ctx.strokeText(f.text, sx, sy);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
