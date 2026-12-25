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
 * Class rework 2026-12-21: any kind may carry a `skin` (art/skins.ts: colours, particle picture, ground texture). New kinds:
 * zone (lasting area; sent again = refreshed / moved), trap (armed ring, gone when a burst lands on it), chain (beam or
 * lightning x,y → x2,y2), pull (ring closing on x,y), shield (bubble pop), gain (class resource full), block, minion_die.
 *
 * Everything is pooled (free lists per kind) and capped, so a busy fight does not allocate every frame. What repeats on the ground is a
 * prebuilt picture (vfxPics.ts), whatever is off the screen is not drawn, and the quality setting (hudPrefs.vfx) thins out particles only.
 */
import { COMBAT, ELEMENT_INFO, STATUSES } from '../../../shared/index';
import type { AttackMove, S2C, SkillFx, StatusId } from '../../../shared/index';
import { ICON } from './art/icons';
import { SKINS, type Skin } from './art/skins';
import { play } from './sound';
import { QUALITY, SpellLayer } from './vfx';
import { groundPic, lay, lookFrom, ring, seen, spot, starPath, type RingLook } from './vfxPics';
import { drawEmoji } from './sprites';
import { hudPrefs } from '../ui/hud/prefs';

type FxMsg = Extract<S2C, { t: 'fx' }>;
/** World point (+ height in tiles) → CSS px on the canvas. */
export type Project = (x: number, y: number, h?: number) => [number, number];

/** Extra context Game knows about an fx (who it hit). */
export interface FxHint {
  /** The number belongs to a boss (fixed, readable size instead of growing with the amount). */
  boss?: boolean;
  /** The number is damage the own player took (red) rather than damage dealt (warm white). */
  self?: boolean;
}

/** Element of a hit that sprinkles its own particles (lightning strokes bring their own impact). */
const HIT_SKIN: Record<string, SkillFx | undefined> = { fire: 'fire', ice: 'ice', holy: 'holy', shadow: 'shadow', poison: 'poison', nature: 'nature' };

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
  /** Line telegraph (charge, fx 'line'): end point; r = half width. */
  line: boolean;
  x2: number;
  y2: number;
  t0: number;
  dur: number; // ms
}

interface Ground {
  /** swing: the trail of a weapon move (shape). ring: a thin ring closing or opening (perfect dodge, parry, reaction). */
  kind: 'slash' | 'burst' | 'swing' | 'ring';
  /** swing. */
  move: AttackMove | null;
  /** ring: color "r,g,b". */
  rgb: string;
  x: number;
  y: number;
  r: number;
  a: number;
  t0: number;
  dur: number;
  skin: Skin | null;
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
  /** Number a shotEnd stops (0 = none). */
  id: number;
  skin: Skin | null;
}

/** Effects with an age: lasting areas (roots, poison, heal, zone, trap) and short ones (all others). */
interface Area {
  kind: 'roots' | 'poison' | 'heal' | 'aura' | 'phase' | 'dash' | 'status' | 'zone' | 'trap' | 'chain' | 'pull' | 'shield' | 'gain' | 'block';
  x: number;
  y: number;
  x2: number;
  y2: number;
  r: number;
  t0: number;
  dur: number;
  seed: number;
  text: string;
  skin: Skin | null;
}

/** Kinds that stay for the duration the server sent. */
const LASTING = new Set<Area['kind']>(['roots', 'poison', 'heal', 'zone', 'trap']);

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
  /** Pixel picture instead of a round dot. */
  ic: HTMLCanvasElement | null;
}

/** Swap-remove with a free list: arrays never shrink their backing objects. */
class Pool<T> {
  readonly live: T[] = [];
  private readonly free: T[] = [];
  constructor(
    private readonly make: () => T,
    private readonly cap: number,
  ) {}

  /** `cap`: a lower limit than the pool's own. */
  get(cap = this.cap): T {
    if (this.live.length >= cap) {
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

/** Ground texture of a skin inside radius r (world tile units): rune star, stains, cracks, scorched ring or spirals. Decoration. */
function groundMark(ctx: CanvasRenderingContext2D, k: Skin, x: number, y: number, r: number, alpha: number, seed: number, now: number): void {
  const TAU = Math.PI * 2;
  if (k.ground === 'blot' || k.ground === 'flame') {
    // stains (blot) or embers in a ring (flame)
    const flame = k.ground === 'flame';
    const pic = spot(flame ? k.mid : k.dark);
    ctx.globalAlpha = Math.min(1, Math.max(0, alpha * 0.7));
    for (let i = 0; i < 9; i++) {
      const a = seed + i * (flame ? TAU / 9 : 2.4);
      const d = r * (flame ? 0.72 + 0.1 * Math.sin(now * 0.004 + i * 2) : 0.8 * Math.sqrt((i + 0.3) / 9));
      const q = r * (flame ? 0.1 : 0.1 + 0.07 * (i % 3)) * (0.9 + 0.1 * Math.sin(now * 0.003 + i));
      lay(ctx, pic, x + Math.cos(a) * d, y + Math.sin(a) * d, q);
    }
    ctx.globalAlpha = 1;
    return;
  }
  const v = Math.floor(seed) % 3;
  const pic = groundPic(`${k.ground}:${k.id}:${k.ground === 'crack' ? v : 0}`, r, 0.05, (c) => {
    c.strokeStyle = `rgb(${k.mid})`;
    c.beginPath();
    if (k.ground === 'rune') {
      c.arc(0, 0, 0.8, 0, TAU);
      starPath(c, k.points, 0.8);
    } else if (k.ground === 'crack') {
      for (let i = 0; i < 7; i++) {
        const a = (i * TAU) / 7;
        c.moveTo(Math.cos(a) * 0.12, Math.sin(a) * 0.12);
        for (let j = 1; j <= 4; j++) {
          const b = a + Math.sin(v * 3 + i * 5 + j * 2.7) * 0.28;
          const d = (0.12 + 0.2 * j) * (i % 2 && j === 4 ? 0.8 : 1);
          c.lineTo(Math.cos(b) * d, Math.sin(b) * d);
        }
      }
    } else {
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j <= 8; j++) {
          const b = (i * TAU) / 3 + j * 0.28;
          const d = 0.95 - j * 0.095;
          if (j) c.lineTo(Math.cos(b) * d, Math.sin(b) * d);
          else c.moveTo(Math.cos(b) * d, Math.sin(b) * d);
        }
      }
    }
    c.stroke();
  });
  if (!pic) return;
  ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
  lay(ctx, pic, x, y, r, k.ground === 'rune' ? now * 0.0003 : k.ground === 'swirl' ? now * 0.003 : seed);
  ctx.globalAlpha = 1;
}

/** Rings of a colour set, built once: the shock of a burst, the edge of a zone. */
const LOOKS = new Map<string, RingLook>();
function look(id: string, make: () => Omit<RingLook, 'id'>): RingLook {
  let l = LOOKS.get(id);
  if (!l) LOOKS.set(id, (l = { id, ...make() }));
  return l;
}

/** Ground of a zone: its dark colour with its main one over it. */
const ZONE_FILL = new Map<string, string>();
function zoneFill(k: Skin): string {
  let c = ZONE_FILL.get(k.id);
  if (!c) {
    const [rgb, a] = over(k.dark, 0.28, k.mid, 0.14);
    ZONE_FILL.set(k.id, (c = `rgba(${rgb},${a.toFixed(3)})`));
  }
  return c;
}

/** Two see-through colours laid over each other, as one: "r,g,b" and its alpha. */
function over(low: string, la: number, high: string, ha: number): [string, number] {
  const a = 1 - (1 - la) * (1 - ha);
  const h = high.split(',').map(Number);
  return [low.split(',').map((v, i) => Math.round((h[i] * ha + Number(v) * la * (1 - ha)) / a)).join(','), a];
}

/** Trail of a weapon move, world tile units: `t` ms after the blow began, `active` ms long. Heavier moves (poise) draw thicker and warmer. */
function drawSwing(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, reach: number, move: AttackMove, t: number, active: number): void {
  const shape = move.shape;
  if (!shape) return;
  const heavy = move.poise >= 26;
  const go = Math.min(1, t / active);
  const fade = Math.max(0, 1 - Math.max(0, t - active) / 150);
  const rgb = heavy ? '255,226,170' : '240,248,255';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  if (shape.kind === 'arc' && move.anim !== 'overhead' && move.anim !== 'smash') {
    // A crescent whose bright edge runs along the arc; the back stroke runs the other way.
    const half = (Math.min(350, shape.deg) * Math.PI) / 360;
    const strokes = move.anim === 'cross' ? [1, -1] : [move.anim === 'backslash' ? -1 : 1];
    for (const f of strokes) {
      const from = -half * f;
      const to = from + 2 * half * f * (1 - (1 - go) * (1 - go));
      const n = 14;
      const thick = (heavy ? 0.5 : 0.34) * reach;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const w = from + ((to - from) * i) / n;
        const px = Math.cos(w) * reach;
        const py = Math.sin(w) * reach;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      for (let i = n; i >= 0; i--) {
        const w = from + ((to - from) * i) / n;
        const rr = reach - thick * Math.sin((i / n) * Math.PI * 0.5 + 0.02) * fade;
        ctx.lineTo(Math.cos(w) * rr, Math.sin(w) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${rgb},${(0.42 * fade).toFixed(3)})`;
      ctx.fill();
      ctx.beginPath();
      const tail = to - (to - from) * 0.55;
      ctx.arc(0, 0, reach * 0.97, Math.min(tail, to), Math.max(tail, to));
      ctx.strokeStyle = `rgba(255,255,255,${(0.9 * fade).toFixed(3)})`;
      ctx.lineWidth = (heavy ? 0.12 : 0.07) * fade + 0.01;
      ctx.stroke();
    }
  } else if (shape.kind === 'circle') {
    const r = shape.r * (0.35 + 0.65 * go);
    ctx.beginPath();
    ctx.arc(shape.ahead, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${rgb},${(0.28 * fade).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255,240,205,${(0.9 * fade).toFixed(3)})`;
    ctx.lineWidth = 0.12 * fade + 0.01;
    ctx.stroke();
    // cracks
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const w = i * 0.9 + 0.3;
      ctx.moveTo(shape.ahead + Math.cos(w) * r * 0.25, Math.sin(w) * r * 0.25);
      ctx.lineTo(shape.ahead + Math.cos(w + 0.15) * r * 0.8, Math.sin(w + 0.15) * r * 0.8);
    }
    ctx.strokeStyle = `rgba(60,40,24,${(0.55 * fade).toFixed(3)})`;
    ctx.lineWidth = 0.05;
    ctx.stroke();
  } else {
    // Thrusts and falling blows: a tapered streak forward.
    const wide = shape.kind === 'line' ? shape.width * 0.32 : reach * 0.24;
    const tip = reach * (0.35 + 0.65 * go);
    const back = reach * 0.25 + (tip - reach * 0.25) * (1 - fade) * 0.8;
    ctx.beginPath();
    ctx.moveTo(back, 0);
    ctx.lineTo(back + (tip - back) * 0.72, -wide * fade);
    ctx.lineTo(tip, 0);
    ctx.lineTo(back + (tip - back) * 0.72, wide * fade);
    ctx.closePath();
    ctx.fillStyle = `rgba(${rgb},${(0.6 * fade).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${(0.85 * fade).toFixed(3)})`;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(back, 0);
    ctx.lineTo(tip, 0);
    ctx.stroke();
    if (shape.kind === 'arc' && go >= 1) {
      ctx.beginPath();
      ctx.arc(reach * 0.85, 0, reach * 0.45 * (1.3 - fade * 0.5), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgb},${(0.7 * fade).toFixed(3)})`;
      ctx.lineWidth = 0.08 * fade + 0.01;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export class FxLayer {
  private readonly texts = new Pool<FloatText>(() => ({ x: 0, y: 0, text: '', color: '', size: 15, crit: false, drift: 0, t0: 0, life: 0 }), MAX_TEXT);
  private readonly telegraphs = new Pool<Telegraph>(() => ({ x: 0, y: 0, r: 0, line: false, x2: 0, y2: 0, t0: 0, dur: 0 }), 24);
  private readonly ground = new Pool<Ground>(() => ({ kind: 'burst', move: null, rgb: '', x: 0, y: 0, r: 0, a: 0, t0: 0, dur: 0, skin: null }), MAX_GROUND);
  private readonly projs = new Pool<Proj>(() => ({ kind: 'arrow', x: 0, y: 0, x2: 0, y2: 0, t0: 0, dur: 0, arc: 0, h0: 0, h1: 0, spin: 0, id: -1, skin: null }), MAX_PROJ);
  private readonly areas = new Pool<Area>(() => ({ kind: 'aura', x: 0, y: 0, x2: 0, y2: 0, r: 0, t0: 0, dur: 0, seed: 0, text: '', skin: null }), 64);
  private readonly parts = new Pool<Part>(() => ({ x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, g: 0, t0: 0, life: 0, size: 0, grow: 0, color: '', ic: null }), MAX_PARTS);
  /** Spells: flight, impact, ground marks (vfx.ts). */
  readonly spells = new SpellLayer({
    bits: (k, x, y, r, n, now) => this.bits(k, x, y, r, n, now),
    sound: (name, x, y) => play(name, Math.hypot(x - this.spells.px, y - this.spells.py)),
  });
  /** Last number position: numbers landing on the same spot within a moment stack upward. */
  private lastNum = { x: 0, y: 0, t: -1e9, n: 0 };

  /** Decoration particles left at this quality; at least one, none where nobody sees them. */
  private few(n: number, x: number, y: number): number {
    return seen(x, y, 3) ? Math.max(1, Math.round(n * QUALITY[hudPrefs.vfx])) : 0;
  }

  /** Next particle; fewer may live at a lower quality. */
  private part(): Part {
    return this.parts.get(Math.round(MAX_PARTS * QUALITY[hudPrefs.vfx]));
  }

  add(m: FxMsg, hint: FxHint = {}): void {
    const now = performance.now();
    if (this.spells.add(m, now)) {
      if (m.kind === 'burst') this.springTrap(m.x, m.y);
      return;
    }
    const k = m.skin ? SKINS[m.skin] : null;
    switch (m.kind) {
      case 'telegraph': {
        const t = this.telegraphs.get();
        t.x = m.x;
        t.y = m.y;
        t.r = m.r ?? 2.5;
        t.line = false;
        t.t0 = now;
        t.dur = Math.max(100, (m.dur ?? 1.2) * 1000);
        return;
      }
      case 'line': {
        // Charge telegraph (bestiary 2026-12-22): a red lane from the monster to where it will rush.
        const t = this.telegraphs.get();
        t.line = true;
        t.x = m.x;
        t.y = m.y;
        t.x2 = m.x2 ?? m.x;
        t.y2 = m.y2 ?? m.y;
        t.r = m.r ?? 0.5;
        t.t0 = now;
        t.dur = Math.max(100, (m.dur ?? 0.8) * 1000);
        return;
      }
      case 'burrow':
        // A burrower dives or comes up: dirt thrown up.
        this.dust(m.x, m.y, now);
        this.sparks(m.x, m.y, 0.1, 14, '#8a6a42', 3, now);
        this.sparks(m.x, m.y, 0.1, 6, '#5a4028', 2.4, now);
        return;
      case 'split':
        // A splitter bursts into small ones.
        this.puff(m.x, m.y, now, SKINS.poison);
        this.sparks(m.x, m.y, 0.3, 8 + 3 * (m.amount ?? 2), '#9ae05a', 3, now);
        return;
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
        g.skin = k;
        if (k) this.sprinkle(k, m.x + Math.cos(g.a) * g.r * 0.7, m.y + Math.sin(g.a) * g.r * 0.7, g.r * 0.4, 4, now);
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
        g.skin = k;
        if (k) this.sprinkle(k, m.x, m.y, g.r * 0.7, Math.min(16, 6 + Math.round(g.r * 3)), now);
        else this.sparks(m.x, m.y, 0.3, 14, '#ffd27a', 3.2, now);
        this.springTrap(m.x, m.y);
        return;
      }
      case 'summon':
        this.puff(m.x, m.y, now, k);
        return;
      case 'minion_die':
        this.puff(m.x, m.y, now, k ?? SKINS.spirit);
        if (m.r) this.add({ ...m, kind: 'burst', skin: m.skin ?? 'fire' });
        return;
      case 'bolt':
      case 'bone':
      case 'spirit':
        this.addProj(m, now);
        return;
      case 'shotEnd':
        for (const p of this.projs.live) {
          if (p.id !== m.id || p.kind !== 'arrow') continue;
          // It met something: the rest of its way is gone.
          p.x2 = m.x;
          p.y2 = m.y;
          p.dur = Math.max(1, now - p.t0);
        }
        return;
      case 'sky':
      case 'strike':
      case 'erupt':
      case 'beam':
      case 'spikes':
        return; // always with a skin: vfx.ts
      case 'dash':
        this.addArea('dash', m, now, 0, 380);
        this.dust(m.x, m.y, now);
        if (k) for (let i = 1; i <= 4; i++) this.sprinkle(k, lerp(m.x, m.x2 ?? m.x, i / 4), lerp(m.y, m.y2 ?? m.y, i / 4), 0.25, 2, now);
        return;
      case 'roots':
        this.addArea('roots', m, now, 1.6, 2500);
        return;
      case 'poison':
        this.addArea('poison', m, now, 1.8, 4000);
        return;
      case 'heal_area':
        this.addArea('heal', m, now, 2.5, 3000);
        if (!k) this.sparks(m.x, m.y, 0.2, 10, '#8affa8', 1.8, now);
        return;
      case 'aura':
        this.addArea('aura', m, now, 3, 900);
        if (k) this.sprinkle(k, m.x, m.y, 0.6, 8, now);
        return;
      case 'status':
        this.addArea('status', m, now, 0, 900);
        return;
      case 'phase':
        this.addArea('phase', m, now, 5, 1200);
        this.sparks(m.x, m.y, 1.0, 26, '#ffe08a', 4.5, now);
        this.sparks(m.x, m.y, 0.6, 14, '#ff6a4a', 3.5, now);
        return;
      case 'zone': {
        // The same zone again (it follows its caster, or was cast on the same spot): move and extend it.
        const old = this.areas.live.find((a) => a.kind === 'zone' && a.skin === (k ?? SKINS.arcane) && a.r === (m.r ?? 2) && now - a.t0 < a.dur && Math.hypot(a.x2 - m.x, a.y2 - m.y) < 2);
        if (old) {
          old.x2 = m.x;
          old.y2 = m.y;
          old.dur = now - old.t0 + Math.max(300, (m.dur ?? 3) * 1000);
        } else this.addArea('zone', { ...m, skin: m.skin ?? 'arcane' }, now, 2, 3000);
        return;
      }
      case 'trap':
        this.addArea('trap', m, now, 0.8, 20000);
        return;
      case 'chain':
        this.addArea('chain', m, now, 0, 320);
        this.sprinkle(k ?? SKINS.lightning, m.x2 ?? m.x, m.y2 ?? m.y, 0.25, 3, now);
        return;
      case 'pull':
        this.addArea('pull', m, now, 3, 480);
        return;
      case 'shield':
        this.addArea('shield', m, now, 0, 520);
        this.sprinkle(k ?? SKINS.steel, m.x, m.y, 0.4, 5, now);
        return;
      case 'gain':
        this.addArea('gain', m, now, 0.8, 750);
        this.rise(m.x, m.y, 10, '#ffe08a');
        return;
      case 'parry':
        this.ring(m.x, m.y, 0.9, 300, '255,236,150', now);
        this.sparks(m.x, m.y, 0.75, 16, '#ffe9a0', 4.2, now);
        this.sparks(m.x, m.y, 0.75, 8, '#ffffff', 5, now);
        this.callout(m.x, m.y, 'Phản đòn!', '#ffe27a', 17, now);
        return;
      case 'perfect':
        this.ring(m.x, m.y, 1.1, 360, '150,230,255', now);
        this.callout(m.x, m.y, 'Né hoàn hảo', '#a8ecff', 15, now);
        return;
      case 'guardbreak':
        this.ring(m.x, m.y, 1, 340, '255,120,70', now);
        this.sparks(m.x, m.y, 0.7, 18, '#ff9a5a', 4.4, now);
        this.callout(m.x, m.y, 'Vỡ thế thủ!', '#ff8a5a', 17, now);
        return;
      case 'stagger':
        this.ring(m.x, m.y, 0.8, 300, '255,240,190', now);
        this.sparks(m.x, m.y, 0.8, 10, '#fff2b0', 3.4, now);
        return;
      case 'weak':
        this.sparks(m.x, m.y, 0.7, 9, '#ffd23a', 3.6, now);
        this.callout(m.x, m.y, 'Điểm yếu', '#ffd86a', 12, now);
        return;
      case 'reaction':
        this.ring(m.x, m.y, m.r ?? 0.9, 420, '215,170,255', now);
        this.sparks(m.x, m.y, 0.6, 12, '#e0c0ff', 3.8, now);
        this.callout(m.x, m.y, m.text ?? '', '#dcb8ff', 14, now);
        return;
      case 'block':
        this.addArea('block', m, now, 0, 420);
        this.sparks(m.x, m.y, 0.6, 7, '#e0f0ff', 2.6, now);
        return;
    }
    this.addText(m, hint, now);
  }

  /** The trail of a weapon swing (shared/action.ts AttackMove), over the ground it hits. */
  swing(x: number, y: number, a: number, reach: number, move: AttackMove, activeMs: number): void {
    const g = this.ground.get();
    g.kind = 'swing';
    g.move = move;
    g.x = x;
    g.y = y;
    g.r = reach;
    g.a = a;
    g.t0 = performance.now();
    g.dur = Math.max(90, activeMs) + 150;
    g.skin = null;
    if (move.shape?.kind === 'circle') {
      const cx = x + Math.cos(a) * move.shape.ahead;
      const cy = y + Math.sin(a) * move.shape.ahead;
      this.dust(cx, cy, g.t0);
      this.sparks(cx, cy, 0.05, 8, '#c8b088', 3, g.t0);
    }
  }

  /** The trap a burst came from is gone. */
  private springTrap(x: number, y: number): void {
    for (const a of this.areas.live) if (a.kind === 'trap' && Math.hypot(a.x - x, a.y - y) < 0.6) a.dur = 0;
  }

  private ring(x: number, y: number, r: number, dur: number, rgb: string, now: number): void {
    const g = this.ground.get();
    g.kind = 'ring';
    g.x = x;
    g.y = y;
    g.r = r;
    g.a = 0;
    g.rgb = rgb;
    g.t0 = now;
    g.dur = dur;
    g.skin = null;
  }

  /** A word over somebody's head; the same word on the same spot is not repeated within a moment. */
  private callout(x: number, y: number, text: string, color: string, size: number, now: number): void {
    if (!text) return;
    for (const o of this.texts.live) if (o.text === text && now - o.t0 < 500 && Math.hypot(o.x - x, o.y - y) < 1.2) return;
    const f = this.texts.get();
    // toward the viewer's top: above the numbers
    f.x = x - 0.5;
    f.y = y - 0.5;
    f.text = text;
    f.color = color;
    f.size = size;
    f.crit = false;
    f.drift = 0;
    f.t0 = now;
    f.life = 800;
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
    a.dur = m.dur && LASTING.has(kind) ? Math.max(300, m.dur * 1000) : m.dur && kind === 'aura' ? Math.min(2000, m.dur * 1000) : durMs;
    a.seed = Math.random() * 1000;
    a.text = m.text ?? '';
    a.skin = m.skin ? SKINS[m.skin] : null;
  }

  /** bits() thinned out by quality: for effects of this layer (spells thin out their own). */
  private sprinkle(k: Skin, x: number, y: number, r: number, n: number, now: number): void {
    this.bits(k, x, y, r, this.few(n, x, y), now);
  }

  /** n particles of a skin around x,y within r, moving the way that family moves. */
  private bits(k: Skin, x: number, y: number, r: number, n: number, now: number): void {
    if (!seen(x, y, 3)) return;
    const ic = k.bit();
    for (let i = 0; i < n; i++) {
      const p = this.part();
      const a = Math.random() * Math.PI * 2;
      const d = r * Math.sqrt(Math.random());
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.x = x + c * d;
      p.y = y + s * d;
      p.t0 = now;
      p.color = '';
      p.ic = ic;
      p.grow = 0;
      p.size = 1;
      p.h = 0.1 + Math.random() * 0.4;
      p.vx = p.vy = p.vh = p.g = 0;
      p.life = 420 + Math.random() * 260;
      if (k.move === 'rise') p.vh = 1 + Math.random() * 0.9;
      else if (k.move === 'fall') {
        p.h = 1.1 + Math.random() * 0.7;
        p.vh = -2.6;
      } else if (k.move === 'fly') {
        p.vx = c * 1.8;
        p.vy = s * 1.8;
        p.vh = 1.5 + Math.random() * 2;
        p.g = 9;
      } else if (k.move === 'swirl') {
        p.vx = -s * 1.9 + c * 0.4;
        p.vy = c * 1.9 + s * 0.4;
        p.vh = 0.5;
      } else {
        p.h = Math.random();
        p.life *= 0.5;
      }
    }
  }

  private dust(x: number, y: number, now: number): void {
    for (let i = this.few(6, x, y); i > 0; i--) {
      const p = this.part();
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
      p.ic = null;
    }
  }

  private addProj(m: FxMsg, now: number): void {
    const x2 = m.x2 ?? m.x;
    const y2 = m.y2 ?? m.y;
    const dist = Math.hypot(x2 - m.x, y2 - m.y);
    const p = this.projs.get();
    p.kind = m.kind === 'bone' && m.text === 'dark' ? 'dark' : (m.kind as ProjKind);
    p.id = m.id ?? -1;
    p.skin = m.skin ? SKINS[m.skin] : null;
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
    // HUD settings: "Số sát thương" off hides the numbers on monsters (hits taken by me stay).
    if ((m.kind === 'dmg' || m.kind === 'crit') && !hint.self && !hudPrefs.damageNumbers) return;
    if (m.kind === 'dmg' || m.kind === 'crit') {
      crit = m.kind === 'crit';
      s = amt !== undefined ? `${Math.round(amt)}` : (m.text ?? '');
      if (crit && s) s += '!';
      if (hint.self) {
        color = '#ff5a4a';
        s = s && amt !== undefined ? `-${s}` : s;
      } else color = crit ? '#ffd23a' : '#fff1e0';
      // Bestiary 2026-12-22: element and resist of the hit on a monster.
      const ei = m.elem ? ELEMENT_INFO[m.elem] : null;
      let bump = 0;
      if (m.eff === 'immune') {
        s = 'Miễn nhiễm';
        color = '#a0a0a8';
      } else if (m.eff === 'weak' && s) {
        s = `${ei?.icon ?? ''}${s} ▲`;
        color = crit ? '#ffd23a' : (ei?.color ?? '#ffb04a');
        bump = 2;
      } else if (m.eff === 'resist' && s) {
        s = `${s} ▼`;
        color = '#b4b4bc';
        bump = -2;
      }
      // Bigger hits read bigger, but bosses (thousands of hp) keep a fixed readable size.
      const grow = hint.boss || amt === undefined ? 0 : Math.min(5, Math.log10(Math.max(1, amt)) * 2.5);
      size = (crit ? 21 + grow : 15 + grow) + bump;
      if (crit) life = CRIT_LIFE_MS;
      // Impact: a few sparks where it landed (crit: more, gold).
      const hs = m.skin ?? (m.elem && !hint.self ? HIT_SKIN[m.elem] : undefined);
      if (hs) this.sprinkle(SKINS[hs], m.x, m.y, 0.25, crit ? 5 : 3, now);
      else if (!hint.self) this.sparks(m.x, m.y, 0.5, crit ? 9 : 4, crit ? '#ffd23a' : '#ffffff', crit ? 3 : 2.2, now);
    } else if (m.kind === 'heal') {
      s = amt !== undefined ? `+${Math.round(amt)}` : (m.text ?? '');
      color = '#6cff7a';
      size = 16;
    } else {
      s = m.text ?? (amt !== undefined ? String(amt) : '');
      color = s.includes('XP') ? '#8fd0ff' : '#ffffff';
      if (s.includes('🟡')) {
        // A thief stole coins: gold flying off.
        color = '#ffd24a';
        this.sparks(m.x, m.y + 0.9, 0.8, 10, '#ffd24a', 3.2, now);
      }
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
    for (let i = this.few(n, x, y); i > 0; i--) {
      const p = this.part();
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
      p.ic = null;
    }
  }

  private sparks(x: number, y: number, h: number, n: number, color: string, speed: number, now: number): void {
    for (let i = this.few(n, x, y); i > 0; i--) {
      const p = this.part();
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
      p.ic = null;
    }
  }

  private puff(x: number, y: number, now: number, k: Skin | null): void {
    const g = this.ground.get();
    g.kind = 'burst';
    g.x = x;
    g.y = y;
    g.r = 0.9;
    g.a = 0;
    g.skin = k ?? SKINS.arcane;
    g.t0 = now;
    g.dur = 500;
    for (let i = this.few(12, x, y); i > 0; i--) {
      const p = this.part();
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
      p.color = k ? k.hex[i % 3 === 0 ? 0 : 1] : i % 3 === 0 ? '#c28cff' : '#8a7a9a';
      p.ic = null;
    }
  }

  // ---------------------------------------------------------------- ground pass (world tile units, iso matrix)

  drawWorld(ctx: CanvasRenderingContext2D, now: number): void {
    lookFrom(ctx);
    // 'medium' (left on by the figures) makes the graphics card build smaller copies of a picture for every single draw: up to 30 ms
    // a frame in a busy fight. Effects do not need it; the caller's setting comes back afterwards.
    const quality = ctx.imageSmoothingQuality;
    ctx.imageSmoothingQuality = 'low';
    this.groundPass(ctx, now);
    ctx.imageSmoothingQuality = quality;
  }

  private groundPass(ctx: CanvasRenderingContext2D, now: number): void {
    this.telegraphs.sweep((t) => now - t.t0 < t.dur + FLASH_MS);
    for (const t of this.telegraphs.live) {
      if (t.line ? !seen((t.x + t.x2) / 2, (t.y + t.y2) / 2, Math.hypot(t.x2 - t.x, t.y2 - t.y) / 2 + t.r + 0.5) : !seen(t.x, t.y, t.r * 1.2 + 0.5)) continue;
      const e = Math.max(0, (now - t.t0) / t.dur);
      if (t.line) {
        const len = Math.hypot(t.x2 - t.x, t.y2 - t.y);
        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.rotate(Math.atan2(t.y2 - t.y, t.x2 - t.x));
        if (e < 1) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.025);
          ctx.fillStyle = `rgba(255,40,30,${(0.14 + 0.1 * e).toFixed(3)})`;
          ctx.fillRect(0, -t.r, len, t.r * 2);
          ctx.fillStyle = 'rgba(255,70,40,0.35)';
          ctx.fillRect(0, -t.r, len * e, t.r * 2);
          ctx.strokeStyle = `rgba(255,60,40,${(0.65 + 0.35 * pulse).toFixed(3)})`;
          ctx.lineWidth = 0.07;
          ctx.strokeRect(0, -t.r, len, t.r * 2);
          // chevrons pointing the way it will rush
          ctx.beginPath();
          for (let d = 0.6; d < len - 0.2; d += 0.9) {
            ctx.moveTo(d, -t.r * 0.55);
            ctx.lineTo(d + 0.3, 0);
            ctx.lineTo(d, t.r * 0.55);
          }
          ctx.stroke();
        } else {
          const f = (now - t.t0 - t.dur) / FLASH_MS;
          ctx.fillStyle = `rgba(255,200,160,${(0.4 * (1 - f)).toFixed(3)})`;
          ctx.fillRect(0, -t.r, len, t.r * 2);
        }
        ctx.restore();
        continue;
      }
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
      if (!seen(g.x, g.y, g.r + 1.5)) continue;
      const e = Math.min(1, Math.max(0, (now - g.t0) / g.dur));
      if (g.kind === 'swing') drawSwing(ctx, g.x, g.y, g.a, g.r, g.move!, now - g.t0, g.dur - 150);
      else if (g.kind === 'ring') {
        const alpha = 1 - e;
        ctx.strokeStyle = `rgba(${g.rgb},${(0.95 * alpha).toFixed(3)})`;
        ctx.lineWidth = 0.13 * alpha + 0.02;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * (0.3 + 0.7 * (1 - (1 - e) * (1 - e))), 0, Math.PI * 2);
        ctx.stroke();
      } else if (g.kind === 'slash') {
        // A bright crescent sweeping through the swing direction.
        const span = 1.9;
        const sweep = lerp(-span / 2, span / 2, Math.min(1, e * 1.6));
        const a0 = g.a - span / 2;
        const alpha = 1 - e;
        ctx.strokeStyle = `rgba(${g.skin?.core ?? '255,255,255'},${((g.skin ? 0.95 : 0.75) * alpha).toFixed(3)})`;
        ctx.lineWidth = 0.16 * (1 - e * 0.6);
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * (0.85 + 0.15 * e), a0, g.a + sweep);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${g.skin?.mid ?? '255,230,170'},${((g.skin ? 0.6 : 0.35) * alpha).toFixed(3)})`;
        ctx.lineWidth = 0.4 * (1 - e);
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * 0.7, a0, g.a + sweep);
        ctx.stroke();
      } else {
        const r = g.r * (0.25 + 0.75 * (1 - (1 - e) * (1 - e)));
        const alpha = 1 - e;
        const k = g.skin;
        ring(ctx, look(`b:${k?.id ?? ''}`, () => ({ fill: [k?.mid ?? '255,170,70', 0.3], lines: [[k?.core ?? '255,236,190', 0.95, 1]] })), g.x, g.y, r, 0.14 * alpha + 0.02, alpha);
        if (g.skin && g.r >= 0.8) groundMark(ctx, g.skin, g.x, g.y, r, 0.8 * alpha, g.t0 * 0.01, now);
      }
    }

    this.areas.sweep((a) => now - a.t0 < a.dur);
    for (const a of this.areas.live) {
      if (a.kind === 'zone') {
        // Glides to where it was last sent (zones that follow their caster).
        a.x = lerp(a.x, a.x2, 0.12);
        a.y = lerp(a.y, a.y2, 0.12);
      }
      if (this.areaSeen(a)) this.drawAreaGround(ctx, a, now);
    }
    this.spells.drawWorld(ctx, now);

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

    const quality = ctx.imageSmoothingQuality;
    ctx.imageSmoothingQuality = 'low';
    this.drawAreasScreen(ctx, project, now, tilePx);
    this.drawProjs(ctx, project, now, tilePx);
    this.spells.draw(ctx, project, now, tilePx);
    this.drawParts(ctx, project, now, tilePx);
    ctx.imageSmoothingQuality = quality;
    this.drawTexts(ctx, project, now);
  }

  // ---------------------------------------------------------------- RPG overhaul areas

  private areaSeen(a: Area): boolean {
    if (a.kind === 'dash' || a.kind === 'chain') return seen((a.x + a.x2) / 2, (a.y + a.y2) / 2, Math.hypot(a.x2 - a.x, a.y2 - a.y) / 2 + 1);
    return seen(a.x, a.y, a.r + 1.5);
  }

  /** Ground part of an area effect (world tile units under the iso matrix). */
  private drawAreaGround(ctx: CanvasRenderingContext2D, a: Area, now: number): void {
    const e = Math.min(1, Math.max(0, (now - a.t0) / a.dur));
    const fadeIn = Math.min(1, (now - a.t0) / 250);
    const fadeOut = Math.min(1, (1 - e) * a.dur / 350);
    const f = Math.min(fadeIn, fadeOut);
    switch (a.kind) {
      case 'roots': {
        ctx.fillStyle = `rgba(${a.skin?.dark ?? '40,70,20'},${(0.35 * f).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${a.skin?.mid ?? '110,190,60'},${(0.7 * f).toFixed(3)})`;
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
          ctx.fillStyle = `rgba(${a.skin?.mid ?? (i % 2 ? '120,200,40' : '90,160,30')},${(0.16 * f).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(cx, cy, br, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(${a.skin?.core ?? '160,240,70'},${(0.45 * f).toFixed(3)})`;
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }
      case 'heal': {
        const p = 0.5 + 0.5 * Math.sin(now * 0.008);
        ctx.fillStyle = `rgba(${a.skin?.mid ?? '90,230,130'},${(0.16 * f).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${a.skin?.core ?? '140,255,170'},${((0.5 + 0.3 * p) * f).toFixed(3)})`;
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
        ctx.strokeStyle = `rgba(${a.skin?.mid ?? '122,184,255'},${(0.9 * (1 - e)).toFixed(3)})`;
        ctx.lineWidth = 0.16 * (1 - e) + 0.03;
        ctx.beginPath();
        ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(${a.skin?.mid ?? '122,184,255'},${(0.14 * (1 - e)).toFixed(3)})`;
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
        ctx.strokeStyle = `rgba(${a.skin?.mid ?? '220,235,255'},${(0.4 * (1 - e)).toFixed(3)})`;
        ctx.lineWidth = 0.5 * (1 - e);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x2, a.y2);
        ctx.stroke();
        for (let i = 1; i <= 3; i++) {
          const t = i / 4;
          ctx.fillStyle = `rgba(${a.skin?.core ?? '200,225,255'},${(0.25 * (1 - e) * t).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(lerp(a.x, a.x2, t), lerp(a.y, a.y2, t), 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      case 'zone': {
        const k = a.skin ?? SKINS.arcane;
        const r = a.r * (0.6 + 0.4 * fadeIn);
        ctx.globalAlpha = Math.max(0, f);
        ctx.fillStyle = zoneFill(k);
        ctx.beginPath();
        ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        ctx.fill();
        ring(ctx, look(`z:${k.id}`, () => ({ fill: null, lines: [[k.mid, 1, 1]] })), a.x, a.y, r, 0.07, (0.7 + 0.2 * Math.sin(now * 0.005)) * f);
        groundMark(ctx, k, a.x, a.y, r, 0.55 * f, a.seed, now);
        return;
      }
      case 'trap': {
        const k = a.skin ?? SKINS.steel;
        const r = a.r;
        const blink = 0.45 + 0.35 * Math.max(0, Math.sin(now * 0.006));
        ctx.fillStyle = `rgba(${k.dark},${(0.35 * f).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, Math.min(0.42, r), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${k.mid},${f.toFixed(3)})`;
        ctx.lineWidth = 0.06;
        ctx.stroke();
        ctx.strokeStyle = `rgba(${k.core},${(blink * f).toFixed(3)})`;
        ctx.lineWidth = 0.04;
        ctx.setLineDash([0.14, 0.16]);
        ctx.beginPath();
        ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }
      case 'pull': {
        const k = a.skin ?? SKINS.shadow;
        const r = a.r * (1 - e * e * 0.9);
        ctx.fillStyle = `rgba(${k.dark},${(0.25 * (1 - e)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${k.mid},${(0.9 - 0.5 * e).toFixed(3)})`;
        ctx.lineWidth = 0.12;
        ctx.stroke();
        ctx.lineWidth = 0.07;
        ctx.strokeStyle = `rgba(${k.core},${(0.9 - 0.6 * e).toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          // streaks curling inward
          const b = a.seed + i * 0.698;
          ctx.moveTo(a.x + Math.cos(b) * r, a.y + Math.sin(b) * r);
          ctx.lineTo(a.x + Math.cos(b + 0.35) * r * 0.62, a.y + Math.sin(b + 0.35) * r * 0.62);
        }
        ctx.stroke();
        return;
      }
      case 'gain': {
        ctx.strokeStyle = `rgba(255,214,90,${(1 - e).toFixed(3)})`;
        ctx.lineWidth = 0.1 * (1 - e) + 0.02;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r * (0.4 + 0.6 * e), 0, Math.PI * 2);
        ctx.stroke();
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
      if (!this.areaSeen(a)) continue;
      const age = now - a.t0;
      const e = Math.min(1, Math.max(0, age / a.dur));
      const fade = Math.min(1, Math.min(age / 250, ((1 - e) * a.dur) / 350));
      switch (a.kind) {
        case 'roots': {
          const ic = !a.skin || a.skin.id === 'nature' ? ICON.vine() : a.skin.bit();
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
          const ic = a.skin ? a.skin.bit() : ICON.bubble();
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
          for (let i = 0; i < 10; i++) {
            // Green sparkles always say "heal"; every other one is the skin's.
            const ic = a.skin && i % 2 ? a.skin.bit() : ICON.sparkle();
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
        case 'zone': {
          const kk = a.skin ?? SKINS.arcane;
          const ic = kk.bit();
          const n = Math.max(4, Math.round(Math.min(14, 4 + Math.round(a.r * 2.5)) * QUALITY[hudPrefs.vfx]));
          for (let i = 0; i < n; i++) {
            const speed = kk.move === 'strike' ? 0.0016 : kk.move === 'fall' ? 0.0011 : 0.0007;
            const run = now * speed + i * 0.618 + a.seed;
            const t = run % 1;
            // A new random spot each time round.
            const spin = kk.move === 'swirl' ? now * 0.0016 : 0;
            const ang = i * 2.4 + Math.floor(run) * 1.7 + spin;
            const rr = a.r * Math.sqrt((i * 0.618 + Math.floor(run) * 0.37 + 0.1) % 1) * 0.92;
            const h = kk.move === 'fall' ? (1 - t) * 1.6 : kk.move === 'strike' ? 0.25 : kk.move === 'fly' ? 2.4 * t * (1 - t) : kk.move === 'swirl' ? 0.15 + 0.35 * t : t;
            const [sx, sy] = project(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr, h);
            ctx.globalAlpha = fade * Math.min(1, 1.6 * Math.sin(t * Math.PI));
            ctx.drawImage(ic, Math.round(sx - (ic.width * k) / 2), Math.round(sy - (ic.height * k) / 2), ic.width * k, ic.height * k);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'trap': {
          const ic = (a.skin ?? SKINS.steel).bit();
          const [sx, sy] = project(a.x, a.y, 0.08);
          ctx.globalAlpha = fade * 0.9;
          ctx.drawImage(ic, Math.round(sx - (ic.width * k) / 2), Math.round(sy - (ic.height * k) / 2), ic.width * k, ic.height * k);
          ctx.globalAlpha = 1;
          break;
        }
        case 'chain': {
          const kk = a.skin ?? SKINS.lightning;
          const [x0, y0] = project(a.x, a.y, 0.6);
          const [x1, y1] = project(a.x2, a.y2, 0.5);
          const L = Math.hypot(x1 - x0, y1 - y0) || 1;
          const n = Math.max(3, Math.round(L / (tilePx * 0.3)));
          const jag = kk.move === 'strike' ? 0.17 : 0.06;
          const step = kk.move === 'strike' ? Math.floor(age / 55) : age * 0.012;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          for (let i = 1; i < n; i++) {
            const o = (kk.move === 'strike' ? (i % 2 ? 1 : -1) * (0.35 + 0.65 * Math.abs(Math.sin(a.seed + i * 1.9 + step * 7.7))) : Math.sin(a.seed + i * 0.9 + step)) * jag * tilePx;
            ctx.lineTo(lerp(x0, x1, i / n) - ((y1 - y0) / L) * o, lerp(y0, y1, i / n) + ((x1 - x0) / L) * o);
          }
          ctx.lineTo(x1, y1);
          ctx.lineJoin = 'miter';
          ctx.strokeStyle = `rgba(${kk.dark},${(0.45 * (1 - e)).toFixed(3)})`;
          ctx.lineWidth = 0.18 * tilePx;
          ctx.stroke();
          ctx.strokeStyle = `rgba(${kk.mid},${(0.9 * (1 - e)).toFixed(3)})`;
          ctx.lineWidth = 0.09 * tilePx;
          ctx.stroke();
          ctx.strokeStyle = `rgba(${kk.core},${(1 - e * e).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, 0.03 * tilePx);
          ctx.stroke();
          break;
        }
        case 'shield': {
          const [sx, sy] = project(a.x, a.y, 0.6);
          const g = 1.35 - 0.35 * Math.min(1, e * 2.5);
          ctx.fillStyle = `rgba(${a.skin?.mid ?? '110,190,255'},${(0.35 * (1 - e)).toFixed(3)})`;
          ctx.strokeStyle = `rgba(${a.skin?.core ?? '220,240,255'},${(1 - e).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, 0.05 * tilePx);
          ctx.beginPath();
          ctx.ellipse(sx, sy, 0.32 * tilePx * g, 0.47 * tilePx * g, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        }
        case 'gain': {
          // a short column of light
          const [sx, sy] = project(a.x, a.y, 0);
          const w = 0.34 * tilePx * (1 - e);
          ctx.fillStyle = `rgba(255,224,130,${(0.3 * (1 - e)).toFixed(3)})`;
          ctx.fillRect(sx - w, sy - 1.3 * tilePx, w * 2, 1.3 * tilePx);
          ctx.fillStyle = `rgba(255,250,220,${(0.4 * (1 - e)).toFixed(3)})`;
          ctx.fillRect(sx - w * 0.4, sy - 1.3 * tilePx, w * 0.8, 1.3 * tilePx);
          break;
        }
        case 'block': {
          const ic = ICON.shield();
          const kk = Math.max(1, Math.round(k * (e < 0.25 ? 1.2 + e * 3.5 : 2)));
          const [sx, sy] = project(a.x, a.y, 0.75);
          ctx.globalAlpha = e < 0.6 ? 1 : 1 - (e - 0.6) / 0.4;
          ctx.drawImage(ic, Math.round(sx - (ic.width * kk) / 2), Math.round(sy - (ic.height * kk) / 2), ic.width * kk, ic.height * kk);
          ctx.globalAlpha = 1;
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
        if (!seen(p.x2, p.y2, 1)) continue;
        const f = (now - p.t0 - p.dur) / 140;
        const [sx, sy] = project(p.x2, p.y2, p.h1);
        ctx.fillStyle = p.skin
          ? `rgba(${p.skin.core},${(0.9 * (1 - f)).toFixed(3)})`
          : p.kind === 'shot'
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
      if (!seen(hx, hy, 2, 5)) continue;
      const [sx, sy] = project(hx, hy, this.projHeight(p, ec));
      if (p.kind === 'rock') {
        const r = 0.2 * tilePx;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.spin + e * 9);
        ctx.fillStyle = p.skin?.hex[1] ?? '#7a6a58';
        ctx.strokeStyle = p.skin?.hex[2] ?? '#3a3026';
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
        ctx.strokeStyle = `rgba(${p.skin?.mid ?? '255,200,80'},0.4)`;
        ctx.lineWidth = Math.max(2, tilePx * 0.1);
        ctx.beginPath();
        ctx.moveTo(sx - dx * L, sy - dy * L);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${p.skin?.core ?? '255,245,190'},0.95)`;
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
      ctx.strokeStyle = p.skin ? `rgba(${p.skin.mid},0.5)` : 'rgba(255,255,255,0.18)';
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
      ctx.fillStyle = p.skin?.hex[0] ?? (bone ? '#6a5a78' : '#d8d8d8');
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

  /** Bolts without a skin: magic bolt (green core, purple trail), dark bolt (necromancer) or spirit dart, with a pixel trail. */
  private drawBolt(ctx: CanvasRenderingContext2D, project: Project, p: Proj, e: number, sx: number, sy: number, tilePx: number, now: number): void {
    const t = p.skin ? [p.skin.core, p.skin.mid, p.skin.dark] : null;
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
    for (const [c, rr, a] of [[mid, r, 0.3], [mid, r * 0.65, 0.4], [core, r * 0.35, 0.8]] as const) {
      ctx.fillStyle = `rgba(${c},${a})`;
      ctx.beginPath();
      ctx.arc(sx, sy, rr, 0, Math.PI * 2);
      ctx.fill();
    }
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
    const px = Math.max(1, Math.round(tilePx * 0.035));
    for (const p of this.parts.live) {
      if (!seen(p.x, p.y, 2, 4)) continue;
      const t = (now - p.t0) / 1000;
      const e = (now - p.t0) / p.life;
      const h = Math.max(0, p.h + p.vh * t - 0.5 * p.g * t * t);
      const [sx, sy] = project(p.x + p.vx * t, p.y + p.vy * t, h);
      ctx.globalAlpha = Math.max(0, 1 - e * e);
      if (p.ic) {
        ctx.imageSmoothingEnabled = false;
        const w = p.ic.width * px;
        const hh = p.ic.height * px;
        ctx.drawImage(p.ic, Math.round(sx - w / 2), Math.round(sy - hh / 2), w, hh);
        continue;
      }
      ctx.fillStyle = p.color;
      const s = (p.size + p.grow * p.size * e) * k;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.8, s), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
  }

  private drawTexts(ctx: CanvasRenderingContext2D, project: Project, now: number): void {
    this.texts.sweep((f) => now - f.t0 < f.life);
    if (!this.texts.live.length) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of this.texts.live) {
      if (!seen(f.x, f.y, 2, 3)) continue;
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
