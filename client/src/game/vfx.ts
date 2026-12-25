/**
 * Spells on the screen (2026-12-25). The server says once what happens (S2C fx: bolt, sky, strike, erupt, beam, spikes, burst with a
 * `skin`); this layer plays it: flight, trail, impact, ground mark. Everything about a family is data: FAMILY below for how it breaks
 * apart and what stays on the ground, art/skins.ts for its colours; how a skill travels and what flies is shared/vfx.ts. A new skill
 * needs no code here.
 *
 * - Positions are world tiles; `project` turns them into CSS px with the height above the ground. Flat parts are drawn in the ground
 *   pass (drawWorld, under the iso matrix), the rest above everything (draw), upright pieces sorted by x + y among themselves.
 * - A bolt with `to` follows that monster, so it ends where the damage number appears. One with an `id` ends at the server's shotEnd,
 *   or fades at the end of its range without an impact.
 * - Pictures are painted once per family and shape and reused; items come from one pool. Quality (hudPrefs.vfx) and distance only thin out
 *   particles, puffs and marks: whatever tells where a spell flies and lands is always drawn.
 */
import type { S2C, SkillFx, VfxShape } from '../../../shared/index';
import { SKINS, type Skin } from './art/skins';
import type { Project } from './fx';
import { hudPrefs } from '../ui/hud/prefs';
import { groundPic, lay, paint, ring, seen, starPath, type RingLook } from './vfxPics';

type FxMsg = Extract<S2C, { t: 'fx' }>;
type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------- families

interface Family {
  /** What an area blow of this family looks like. */
  boom: 'fireball' | 'crystals' | 'arcs' | 'rubble' | 'glyph' | 'cloud' | 'pillar' | 'ring';
  /** Mark left on the ground, ms (0 = none). */
  mark: number;
  /** Things that break out of the ground: tall and thin, or stubby. */
  spike: 'crystal' | 'stone' | 'thorn' | 'flame' | 'light';
  /** Trail behind a flying spell: length in tiles, width, particles per tile. */
  trail: [number, number, number];
  /** Adds light around it at night (radius in tiles). */
  light: number;
}
const fam = (boom: Family['boom'], spike: Family['spike'], mark: number, trail: Family['trail'], light: number): Family => ({ boom, spike, mark, trail, light });
const FAMILY: Record<SkillFx, Family> = {
  fire: fam('fireball', 'flame', 2200, [1.3, 0.34, 5], 3),
  demon: fam('fireball', 'flame', 1500, [1.3, 0.32, 4], 2.4),
  ice: fam('crystals', 'crystal', 1800, [1.5, 0.2, 3], 2),
  lightning: fam('arcs', 'light', 500, [0.9, 0.16, 3], 2.8),
  earth: fam('rubble', 'stone', 1600, [0.7, 0.3, 3], 0),
  arcane: fam('glyph', 'light', 900, [1.5, 0.26, 4], 2.4),
  star: fam('glyph', 'light', 700, [1.6, 0.2, 4], 2.4),
  shadow: fam('cloud', 'crystal', 1300, [1.3, 0.36, 4], 0),
  poison: fam('cloud', 'thorn', 1500, [0.9, 0.24, 3], 0),
  potion: fam('cloud', 'thorn', 1200, [0.8, 0.22, 3], 0),
  nature: fam('cloud', 'thorn', 1200, [0.9, 0.22, 4], 1),
  spirit: fam('glyph', 'light', 700, [1.4, 0.26, 3], 2),
  holy: fam('pillar', 'light', 700, [1.2, 0.26, 4], 3),
  bone: fam('rubble', 'crystal', 700, [0.7, 0.18, 2], 0),
  wind: fam('ring', 'light', 0, [1.4, 0.22, 3], 0),
  steel: fam('ring', 'crystal', 0, [0.8, 0.16, 2], 0),
  blood: fam('ring', 'thorn', 900, [0.8, 0.2, 3], 0),
  slash: fam('ring', 'light', 0, [0.8, 0.16, 2], 0),
  arrow: fam('ring', 'thorn', 0, [0.8, 0.14, 2], 0),
};

// ---------------------------------------------------------------- pictures

/** Pixels per tile of the painted pictures. */
const PX = 96;
function glow(c: Ctx, x: number, y: number, r: number, stops: [number, string][]): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, s] of stops) g.addColorStop(o, s);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

function poly(c: Ctx, pts: number[], fill: string | CanvasGradient, line?: string, w = 2): void {
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = w;
    c.lineJoin = 'round';
    c.stroke();
  }
}

/** Shapes that tumble instead of pointing the way they fly. */
const TUMBLES = new Set<VfxShape>(['boulder']);
const FRAMES = 3;
const BW = 144;
const BH = 96;
/** The thing's centre in its picture; it flies toward +x. */
const BX = 96;
const BY = 48;

/** The flying picture of a family: 3 flickering frames. */
function boltPic(k: Skin, shape: VfxShape, frame: number): HTMLCanvasElement {
  return paint(`b:${k.id}:${shape}:${frame}`, BW, BH, (c) => {
    const [hi, main, edge] = k.hex;
    const f = frame;
    glow(c, BX, BY, 46, [[0, `rgba(${k.mid},0.55)`], [0.5, `rgba(${k.mid},0.22)`], [1, `rgba(${k.mid},0)`]]);
    switch (shape) {
      case 'spear': {
        const t = f * 1.5;
        poly(c, [BX + 40, BY, BX + 6, BY - 13, BX - 52 - t, BY - 5, BX - 40, BY, BX - 56 + t, BY + 6, BX + 4, BY + 13], main, edge, 3);
        poly(c, [BX + 38, BY, BX + 6, BY - 11, BX - 40, BY - 3, BX - 8, BY], hi);
        poly(c, [BX - 6, BY - 12, BX - 24, BY - 24, BX - 22, BY - 8], main, edge, 2);
        poly(c, [BX - 10, BY + 12, BX - 30, BY + 22, BX - 26, BY + 7], main, edge, 2);
        c.fillStyle = '#ffffff';
        c.fillRect(BX + 2, BY - 5, 20, 2);
        break;
      }
      case 'missile':
        poly(c, [BX + 26, BY, BX, BY - 9, BX - 46 - f * 5, BY, BX, BY + 9], main, edge, 3);
        poly(c, [BX + 20, BY, BX, BY - 4, BX - 24, BY, BX, BY + 4], '#ffffff');
        break;
      case 'thorn':
        poly(c, [BX + 34, BY + 4, BX - 4, BY - 11, BX - 40, BY - 14 + f, BX - 22, BY, BX - 38, BY + 10 - f, BX - 2, BY + 13], main, edge, 3);
        poly(c, [BX + 26, BY + 2, BX - 4, BY - 7, BX - 28, BY - 8, BX - 6, BY], hi);
        break;
      case 'boulder': {
        const pts: number[] = [];
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU;
          const r = 25 + 5 * Math.sin(i * 2.3);
          pts.push(BX + Math.cos(a) * r, BY + Math.sin(a) * r);
        }
        poly(c, pts, main, edge, 4);
        poly(c, [BX - 18, BY - 10, BX + 4, BY - 22, BX + 16, BY - 10, BX - 2, BY - 2], hi);
        c.strokeStyle = edge;
        c.lineWidth = 2.5;
        c.beginPath();
        c.moveTo(BX - 2, BY - 2);
        c.lineTo(BX + 4, BY + 12);
        c.lineTo(BX + 14, BY + 16);
        c.stroke();
        break;
      }
      case 'spark': {
        glow(c, BX, BY, 20, [[0, '#ffffff'], [0.5, hi], [1, `rgba(${k.mid},0)`]]);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + f * 0.7;
          c.beginPath();
          c.moveTo(BX, BY);
          for (let j = 1; j <= 3; j++) c.lineTo(BX + Math.cos(a + (j % 2 ? 0.35 : -0.25)) * j * 11, BY + Math.sin(a + (j % 2 ? 0.35 : -0.25)) * j * 11);
          c.strokeStyle = `rgba(${k.dark},0.9)`;
          c.lineWidth = 5;
          c.stroke();
          c.strokeStyle = hi;
          c.lineWidth = 2;
          c.stroke();
        }
        break;
      }
      case 'skull': {
        // a head of dark smoke with burning eyes
        for (let i = 4; i >= 0; i--) {
          c.fillStyle = i ? `rgba(${k.dark},${0.8 - i * 0.12})` : edge;
          c.beginPath();
          c.arc(BX - i * 13, BY + Math.sin(i * 1.7 + f * 2) * 7, 22 - i * 3, 0, TAU);
          c.fill();
        }
        c.strokeStyle = main;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(BX, BY, 21, -1.9, 1.9);
        c.stroke();
        glow(c, BX + 7, BY - 7, 7, [[0, '#ffffff'], [0.5, hi], [1, `rgba(${k.core},0)`]]);
        glow(c, BX + 7, BY + 7, 7, [[0, '#ffffff'], [0.5, hi], [1, `rgba(${k.core},0)`]]);
        break;
      }
      case 'comet':
      case 'orb':
      default: {
        // licking tail, then the ball: dark rim, colour, white heart
        const hot = k.id === 'fire' || k.id === 'demon' || shape !== 'orb';
        if (hot) {
          for (const [col, s] of [[edge, 1], [main, 0.8], [hi, 0.45]] as const) {
            const w = 24 * s;
            const l = (shape === 'comet' ? 86 : 62) * s;
            c.beginPath();
            c.moveTo(BX + 10 * s, BY - w);
            c.quadraticCurveTo(BX - l * 0.4, BY - w * (1.1 + 0.2 * Math.sin(f * 2)), BX - l, BY - 10 * Math.cos(f * 2.1) * s);
            c.quadraticCurveTo(BX - l * 0.55, BY - 2, BX - l * 0.72, BY + 12 * Math.cos(f * 1.7) * s);
            c.quadraticCurveTo(BX - l * 0.3, BY + w * 1.1, BX + 10 * s, BY + w);
            c.closePath();
            c.fillStyle = col;
            c.globalAlpha = col === edge ? 0.75 : 1;
            c.fill();
            c.globalAlpha = 1;
          }
        }
        c.fillStyle = edge;
        c.beginPath();
        c.arc(BX, BY, 25, 0, TAU);
        c.fill();
        glow(c, BX + 2, BY, 23, [[0, '#ffffff'], [0.3, hi], [0.72, main], [1, main]]);
        if (!hot) {
          // two bright bands turning around the ball
          c.strokeStyle = hi;
          c.lineWidth = 3;
          for (const q of [0, 1]) {
            c.beginPath();
            c.ellipse(BX, BY, 33, 11, f * 1.05 + (q * Math.PI) / 2, 0.3, 4.6);
            c.stroke();
          }
        }
      }
    }
  });
}

/** A ball of smoke, flame or dust. */
function puffPic(k: Skin, hot: boolean): HTMLCanvasElement {
  return paint(`p:${k.id}:${hot}`, 96, 96, (c) => {
    const blobs: [number, number, number][] = [[48, 50, 26], [30, 44, 16], [64, 42, 17], [40, 64, 16], [60, 62, 15], [48, 32, 16]];
    for (const [pass, col] of [[4, `rgba(${k.dark},0.85)`], [0, k.hex[1]]] as const) {
      c.fillStyle = col;
      for (const [x, y, r] of blobs) {
        c.beginPath();
        c.arc(x, y, r + pass, 0, TAU);
        c.fill();
      }
    }
    glow(c, 44, 42, 26, hot ? [[0, '#ffffff'], [0.4, k.hex[0]], [1, `rgba(${k.core},0)`]] : [[0, `rgba(${k.core},0.75)`], [1, `rgba(${k.core},0)`]]);
  });
}

/** Something that breaks out of the ground; foot at the bottom middle. */
function spikePic(k: Skin, kind: Family['spike'], v: number): HTMLCanvasElement {
  const W = 56;
  const H = 128;
  return paint(`s:${k.id}:${kind}:${v}`, W, H, (c) => {
    const [hi, main, edge] = k.hex;
    const lean = (v - 1) * 9;
    if (kind === 'crystal' || kind === 'stone') {
      const top = kind === 'stone' ? 34 : 6;
      const w = kind === 'stone' ? 21 : 14;
      poly(c, [28 - w, H - 2, 28 - w * 0.8, 62, 28 + lean, top, 28 + w * 0.8, 58, 28 + w, H - 2], main, edge, 3);
      poly(c, [28 - w * 0.7, H - 6, 28 - w * 0.6, 64, 28 + lean, top + 5, 28 - 1, 66, 28 - 2, H - 6], hi);
      if (kind === 'crystal') {
        poly(c, [28 + 6, H - 2, 28 + 16, 84, 28 + 24, 72, 28 + 25, 90, 28 + 22, H - 2], main, edge, 2);
        poly(c, [6, H - 2, 4, 92, 9, 78, 16, 94, 18, H - 2], hi, edge, 2);
      }
    } else if (kind === 'thorn') {
      c.lineCap = 'round';
      for (const [col, w] of [[edge, 13], [main, 8]] as const) {
        c.strokeStyle = col;
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(28, H);
        c.bezierCurveTo(28 + lean * 2, 90, 28 - lean * 2 - 12, 60, 28 + lean, 22);
        c.stroke();
      }
      for (const [x, y, s] of [[22, 88, -1], [32, 66, 1], [20, 48, -1]] as const) poly(c, [x, y - 6, x + s * 18, y - 14, x, y + 5], hi, edge, 2);
    } else if (kind === 'flame') {
      for (const [col, s] of [[edge, 1], [main, 0.78], [hi, 0.46]] as const) {
        c.beginPath();
        c.moveTo(28 - 20 * s, H);
        c.bezierCurveTo(28 - 32 * s, H - 60 * s, 28 - 4 * s + lean, H - 62 * s, 28 + lean, H - 120 * s);
        c.bezierCurveTo(28 + 10 * s + lean, H - 70 * s, 28 + 30 * s, H - 56 * s, 28 + 20 * s, H);
        c.closePath();
        c.fillStyle = col;
        c.fill();
      }
    } else {
      const g = c.createLinearGradient(0, H, 0, 0);
      g.addColorStop(0, `rgba(${k.core},1)`);
      g.addColorStop(0.4, `rgba(${k.mid},0.8)`);
      g.addColorStop(1, `rgba(${k.mid},0)`);
      poly(c, [18, H, 24, 10, 32, 10, 38, H], g);
      poly(c, [25, H, 27, 40, 29, 40, 31, H], '#ffffff');
    }
  });
}

/** Straight trail behind a flying spell, tail at the left: dark edge, colour, bright middle. */
function trailPic(k: Skin): HTMLCanvasElement {
  return paint(`t:${k.id}`, 160, 48, (c) => {
    for (const [w, rgb, a] of [[1, k.dark, 0.35], [0.8, k.mid, 0.6], [0.336, k.core, 0.9]] as const) {
      c.fillStyle = `rgba(${rgb},${a})`;
      c.beginPath();
      c.moveTo(0, 24);
      c.lineTo(160, 24 - 24 * w);
      c.lineTo(160, 24 + 24 * w);
      c.fill();
    }
  });
}

/** Rings of a family: the shock of a blow, the edge of a warned area, the ring closing on it, the stain of light spells. */
interface Rings {
  shock: RingLook;
  edge: RingLook;
  close: RingLook;
  stain: RingLook;
}
const rings = new Map<string, Rings>();
function ringsOf(k: Skin): Rings {
  let r = rings.get(k.id);
  if (!r) {
    r = {
      shock: { id: `s:${k.id}`, fill: [k.mid, 0.34], lines: [[k.dark, 0.7, 1], [k.core, 1, 0.5]] },
      edge: { id: `e:${k.id}`, fill: null, lines: [[k.mid, 0.9, 1]] },
      close: { id: `c:${k.id}`, fill: null, lines: [[k.core, 0.9, 1]] },
      stain: { id: `t:${k.id}`, fill: null, lines: [[k.mid, 0.5, 1]] },
    };
    rings.set(k.id, r);
  }
  return r;
}

// ---------------------------------------------------------------- items

type Kind = 'bolt' | 'sky' | 'strike' | 'erupt' | 'beam' | 'spikes' | 'boom' | 'hit' | 'mark';
interface Item {
  kind: Kind;
  k: Skin;
  f: Family;
  shape: VfxShape;
  x: number;
  y: number;
  x2: number;
  y2: number;
  r: number;
  size: number;
  t0: number;
  /** ms: flight, warning, or life of the short ones. */
  dur: number;
  seed: number;
  arc: number;
  to: string;
  id: number;
  /** bolt: ends without an impact (nothing was met). sky, strike, erupt: 1 once the blow was played. */
  done: boolean;
  /** Distance already sprinkled with trail particles. */
  shed: number;
}

/** ms a kind stays after `dur`. */
const AFTER: Record<Kind, number> = { bolt: 0, sky: 0, strike: 300, erupt: 750, beam: 0, spikes: 750, boom: 0, hit: 0, mark: 0 };
const MAX = 150;
/** Height a sky spell falls from, and how far to the side (tiles). */
const FALL_H = 8;
const FALL_SIDE = 2.4;

export interface VfxHost {
  /** Particles of a family around a point. */
  bits(k: Skin, x: number, y: number, r: number, n: number, now: number): void;
  sound(name: 'boomFire' | 'boomIce' | 'zap' | 'boomEarth' | 'boomMagic' | 'pop', x: number, y: number): void;
}

/** Share of the particles, puffs and marks kept. */
export const QUALITY = { low: 0.35, medium: 0.7, high: 1 } as const;
/** Beyond this many tiles from the player effects lose particles. */
const FAR = 13;

export class SpellLayer {
  private readonly live: Item[] = [];
  private readonly free: Item[] = [];
  /** Set by Game: where a monster is now, where the player is. */
  track: (id: string) => { x: number; y: number } | null = () => null;
  px = 0;
  py = 0;

  constructor(private readonly host: VfxHost) {}

  /** Takes the message if it is a spell's; false = not mine. */
  add(m: FxMsg, now: number): boolean {
    const k = m.skin ? SKINS[m.skin] : null;
    switch (m.kind) {
      case 'shotEnd':
        this.end(m.id ?? -1, m.x, m.y, now);
        return false; // arrows of fx.ts may carry the number too
      case 'bolt': {
        if (!k) return false;
        const it = this.item('bolt', m, k, now);
        const a = Math.atan2(it.y2 - it.y, it.x2 - it.x);
        const far = Math.hypot(it.x2 - it.x, it.y2 - it.y);
        // from the hand, not from the belly
        const lead = Math.min(0.35, far * 0.3);
        it.x += Math.cos(a) * lead;
        it.y += Math.sin(a) * lead;
        it.dur = Math.max(70, (m.dur ?? far / 12) * 1000);
        it.arc = m.arc ? Math.min(1.6, 0.35 + far * 0.13) : 0.06;
        this.hit(k, it.x, it.y, 0.55, now, true);
        return true;
      }
      case 'sky':
      case 'strike':
      case 'erupt':
      case 'spikes':
        if (!k) return false;
        this.item(m.kind, m, k, now).dur = Math.max(40, (m.dur ?? 0.3) * 1000);
        return true;
      case 'beam': {
        if (!k) return false;
        this.item('beam', m, k, now).dur = 420;
        const L = Math.hypot((m.x2 ?? m.x) - m.x, (m.y2 ?? m.y) - m.y);
        const n = this.thin(Math.round(L * 2), m.x, m.y);
        for (let i = 0; i <= n; i++) this.host.bits(k, lerp(m.x, m.x2 ?? m.x, i / Math.max(1, n)), lerp(m.y, m.y2 ?? m.y, i / Math.max(1, n)), 0.2, 1, now);
        this.hit(k, m.x2 ?? m.x, m.y2 ?? m.y, 0.9, now, true);
        this.host.sound(k.id === 'lightning' ? 'zap' : 'boomMagic', m.x, m.y);
        return true;
      }
      case 'burst':
        if (!k || (m.r ?? 0) < 0.8 || FAMILY[k.id].boom === 'ring') return false;
        this.boom(k, m.x, m.y, m.r ?? 2, now);
        return true;
    }
    return false;
  }

  private item(kind: Kind, m: { x: number; y: number; x2?: number; y2?: number; r?: number; k?: number; v?: VfxShape; to?: string; id?: number }, k: Skin, now: number): Item {
    const it = this.live.length >= MAX ? this.oldest() : (this.free.pop() ?? ({} as Item));
    it.kind = kind;
    it.k = k;
    it.f = FAMILY[k.id];
    it.shape = m.v ?? 'orb';
    it.x = m.x;
    it.y = m.y;
    it.x2 = m.x2 ?? m.x;
    it.y2 = m.y2 ?? m.y;
    it.r = m.r ?? 1;
    it.size = m.k ?? 1;
    it.t0 = now;
    it.dur = 300;
    it.seed = Math.random() * 100;
    it.arc = 0;
    it.to = m.to ?? '';
    it.id = m.id ?? -1;
    it.done = false;
    it.shed = 0;
    this.live.push(it);
    return it;
  }

  /** Full: the oldest decoration makes room, a flying spell only if there is nothing else. */
  private oldest(): Item {
    const i = this.live.findIndex((o) => o.kind === 'mark' || o.kind === 'hit' || o.kind === 'boom');
    return this.live.splice(Math.max(0, i), 1)[0];
  }

  /** Particle count for this quality and distance. */
  private thin(n: number, x: number, y: number): number {
    return Math.round(n * QUALITY[hudPrefs.vfx] * (Math.hypot(x - this.px, y - this.py) > FAR ? 0.4 : 1));
  }

  private end(id: number, x: number, y: number, now: number): void {
    if (id < 0) return;
    const i = this.live.findIndex((o) => o.kind === 'bolt' && o.id === id);
    if (i < 0) return;
    const [it] = this.live.splice(i, 1);
    this.free.push(it);
    this.hit(it.k, x, y, it.size, now);
  }

  /** A small burst where one spell met one thing; `soft`: only the flash (leaving the hand). */
  private hit(k: Skin, x: number, y: number, size: number, now: number, soft = false): void {
    const it = this.item('hit', { x, y, k: size }, k, now);
    it.dur = soft ? 170 : 300;
    it.done = soft;
    if (soft) return;
    this.host.bits(k, x, y, 0.3 * size, this.thin(7, x, y), now);
    this.host.sound('pop', x, y);
  }

  private boom(k: Skin, x: number, y: number, r: number, now: number): void {
    const f = FAMILY[k.id];
    const it = this.item('boom', { x, y, r }, k, now);
    it.dur = f.boom === 'crystals' ? 900 : f.boom === 'arcs' ? 380 : f.boom === 'pillar' ? 520 : 620;
    this.host.bits(k, x, y, r * 0.8, this.thin(Math.min(22, 8 + Math.round(r * 4)), x, y), now);
    if (f.mark && hudPrefs.vfx !== 'low') this.item('mark', { x, y, r: r * 0.9 }, k, now).dur = f.mark;
    this.host.sound(f.boom === 'fireball' ? 'boomFire' : f.boom === 'crystals' ? 'boomIce' : f.boom === 'arcs' ? 'zap' : f.boom === 'rubble' ? 'boomEarth' : 'boomMagic', x, y);
  }

  private sweep(now: number): void {
    const a = this.live;
    // Blows that are due start new items: run them before the array is compacted.
    for (let i = 0; i < a.length; i++) {
      const it = a[i];
      if (it.done || now - it.t0 < it.dur) continue;
      if (it.kind === 'bolt') {
        it.done = true;
        if (it.id < 0) this.hit(it.k, it.x2, it.y2, it.size, now);
        else this.hit(it.k, it.x2, it.y2, 0.4, now, true);
      } else if (it.kind === 'sky') {
        it.done = true;
        this.boom(it.k, it.x, it.y, it.r, now);
      } else if (it.kind === 'strike' || it.kind === 'erupt') {
        it.done = true;
        this.host.bits(it.k, it.x, it.y, it.r * 0.6, this.thin(10, it.x, it.y), now);
        if (it.f.mark && hudPrefs.vfx !== 'low') this.item('mark', { x: it.x, y: it.y, r: it.r * 0.85 }, it.k, now).dur = it.f.mark;
        this.host.sound(it.k.id === 'lightning' ? 'zap' : it.k.id === 'ice' ? 'boomIce' : it.k.id === 'fire' ? 'boomFire' : it.k.id === 'earth' ? 'boomEarth' : 'boomMagic', it.x, it.y);
      }
    }
    let w = 0;
    for (let i = 0; i < a.length; i++) {
      const it = a[i];
      if (now - it.t0 < it.dur + AFTER[it.kind]) a[w++] = it;
      else this.free.push(it);
    }
    a.length = w;
  }

  /** Moving lights for the night (x, y, radius, "r,g,b"). */
  lights(now: number, add: (x: number, y: number, r: number, rgb: string) => void): void {
    for (const it of this.live) {
      if (!it.f.light || it.kind === 'mark' || it.kind === 'hit') continue;
      const e = clamp((now - it.t0) / it.dur);
      if (it.kind === 'bolt') add(lerp(it.x, it.x2, e), lerp(it.y, it.y2, e), it.f.light, it.k.mid);
      else if (it.kind === 'boom') add(it.x, it.y, (it.f.light + it.r) * (1 - e * 0.7), it.k.mid);
      else if (it.done || it.kind === 'beam') add(it.x2, it.y2, it.f.light + 1, it.k.mid);
    }
  }

  // ---------------------------------------------------------------- ground

  drawWorld(ctx: Ctx, now: number): void {
    this.sweep(now);
    ctx.lineCap = 'round';
    for (const it of this.live) {
      if (!this.shows(it, now)) continue;
      const age = now - it.t0;
      const e = clamp(age / it.dur);
      const { k } = it;
      switch (it.kind) {
        case 'mark': {
          const a = Math.min(1, age / 90) * (1 - e);
          this.mark(ctx, it, a);
          break;
        }
        case 'bolt': {
          const x = lerp(it.x, it.x2, e);
          const y = lerp(it.y, it.y2, e);
          const h = it.arc * 4 * e * (1 - e);
          ctx.fillStyle = `rgba(0,0,0,${(0.26 / (1 + h)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, 0.17 * it.size, 0, TAU);
          ctx.fill();
          if (it.f.light) {
            ctx.fillStyle = `rgba(${k.mid},0.2)`;
            ctx.beginPath();
            ctx.arc(x, y, 0.5 * it.size, 0, TAU);
            ctx.fill();
          }
          break;
        }
        case 'sky':
        case 'strike':
        case 'erupt': {
          if (age < it.dur) {
            // where it will land: the ring closes as the blow comes
            ctx.fillStyle = `rgba(${k.mid},${(0.1 + 0.16 * e).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(it.x, it.y, it.r, 0, TAU);
            ctx.fill();
            ring(ctx, ringsOf(k).edge, it.x, it.y, it.r, 0.06, 1);
            ring(ctx, ringsOf(k).close, it.x, it.y, it.r * (1 - e * 0.85), 0.05, 1);
          } else this.shock(ctx, k, it.x, it.y, it.r, clamp((age - it.dur) / 380));
          break;
        }
        case 'beam': {
          const a = 1 - e;
          for (const [w, c] of [[0.7, `rgba(${k.mid},${(0.28 * a).toFixed(3)})`], [0.3, `rgba(${k.core},${(0.3 * a).toFixed(3)})`]] as const) {
            ctx.strokeStyle = c;
            ctx.lineWidth = w * it.size;
            ctx.beginPath();
            ctx.moveTo(it.x, it.y);
            ctx.lineTo(it.x2, it.y2);
            ctx.stroke();
          }
          break;
        }
        case 'boom':
          this.shock(ctx, k, it.x, it.y, it.r, clamp(age / 420));
          if (it.f.boom === 'glyph') this.glyph(ctx, it, now, (1 - e) * Math.min(1, age / 80));
          break;
        default:
          break;
      }
    }
  }

  /** Is any of it on the screen? A flying spell is asked about where it is now. */
  private shows(it: Item, now: number): boolean {
    if (it.kind === 'bolt') {
      const e = clamp((now - it.t0) / it.dur);
      return seen(lerp(it.x, it.x2, e), lerp(it.y, it.y2, e), 2.5);
    }
    if (it.kind === 'beam' || it.kind === 'spikes') return seen((it.x + it.x2) / 2, (it.y + it.y2) / 2, Math.hypot(it.x2 - it.x, it.y2 - it.y) / 2 + 1);
    if (it.kind === 'sky' && !it.done) return seen(it.x, it.y, it.r + 1) || seen(it.x + FALL_SIDE, it.y - FALL_SIDE, it.r + 2, FALL_H + 1);
    return seen(it.x, it.y, it.r * 1.3 + 1, it.kind === 'strike' ? 8 : 4);
  }

  private shock(ctx: Ctx, k: Skin, x: number, y: number, r: number, e: number): void {
    if (e >= 1) return;
    ring(ctx, ringsOf(k).shock, x, y, r * (0.25 + 0.75 * (1 - (1 - e) ** 3)), 0.26 * (1 - e) + 0.03, 1 - e);
  }

  private glyph(ctx: Ctx, it: Item, now: number, a: number): void {
    const { k } = it;
    const r = it.r * 0.86;
    const pic = groundPic(`g:${k.id}`, r, 0.06, (c) => {
      c.strokeStyle = `rgba(${k.core},0.95)`;
      c.beginPath();
      c.arc(0, 0, 0.96, 0, TAU);
      c.moveTo(0.6, 0);
      c.arc(0, 0, 0.6, 0, TAU);
      starPath(c, k.points || 4, 0.96);
      c.stroke();
    });
    if (!pic) return;
    ctx.globalAlpha = clamp(a);
    lay(ctx, pic, it.x, it.y, r / 0.96, now * 0.0012 + it.seed);
    ctx.globalAlpha = 1;
  }

  /** Scorch, frost, cracks or a stain that stays for a moment. */
  private mark(ctx: Ctx, it: Item, a: number): void {
    const { k } = it;
    const boom = it.f.boom;
    if (boom === 'arcs' || boom === 'glyph' || boom === 'pillar') {
      ring(ctx, ringsOf(k).stain, it.x, it.y, it.r, 0.05, a);
      return;
    }
    const v = Math.floor(it.seed) % 3;
    const pic = groundPic(`m:${k.id}:${v}`, it.r, 0.05, (c) => {
      const seed = v * 2.1 + 0.7;
      c.fillStyle = `rgba(${boom === 'crystals' ? k.mid : boom === 'fireball' ? '26,14,10' : k.dark},${boom === 'fireball' ? 0.5 : 0.3})`;
      c.beginPath();
      for (let i = 0; i <= 18; i++) {
        const w = (i / 18) * TAU;
        const q = 0.8 + 0.18 * Math.sin(seed + i * 2.4);
        c.lineTo(Math.cos(w) * q, Math.sin(w) * q);
      }
      c.fill();
      c.strokeStyle = `rgba(${boom === 'crystals' ? k.core : boom === 'fireball' ? k.mid : k.dark},${boom === 'fireball' ? 0.65 : 0.8})`;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const w = seed + (i / 6) * TAU;
        c.moveTo(Math.cos(w) * 0.15, Math.sin(w) * 0.15);
        c.lineTo(Math.cos(w + 0.2) * 0.45, Math.sin(w + 0.2) * 0.45);
        c.lineTo(Math.cos(w - 0.05) * 0.8, Math.sin(w - 0.05) * 0.8);
      }
      c.stroke();
    });
    if (!pic) return;
    ctx.globalAlpha = clamp(a);
    lay(ctx, pic, it.x, it.y, it.r, it.seed);
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- above the ground (CSS px)

  draw(ctx: Ctx, project: Project, now: number, tilePx: number): void {
    if (!this.live.length) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const it of this.live) {
      if (it.kind === 'mark') continue;
      const age = now - it.t0;
      const e = clamp(age / it.dur);
      if (it.kind === 'bolt') this.follow(it);
      if (!this.shows(it, now)) continue;
      switch (it.kind) {
        case 'bolt':
          this.bolt(ctx, project, it, e, now, tilePx);
          break;
        case 'sky':
          this.falling(ctx, project, it, e, now, tilePx);
          break;
        case 'strike':
          if (age >= it.dur) this.strike(ctx, project, it, clamp((age - it.dur) / AFTER.strike), age, tilePx);
          break;
        case 'erupt':
          if (age >= it.dur) this.spikes(ctx, project, it, age - it.dur, tilePx);
          break;
        case 'spikes':
          this.spikeLine(ctx, project, it, age, tilePx);
          break;
        case 'beam':
          this.beam(ctx, project, it, e, now, tilePx);
          break;
        case 'boom':
          this.boomUp(ctx, project, it, e, age, now, tilePx);
          break;
        case 'hit': {
          const [sx, sy] = project(it.x, it.y, 0.55);
          this.flash(ctx, it.k, sx, sy, (it.done ? 0.34 : 0.62) * it.size * tilePx * (0.6 + 0.6 * e), 1 - e);
          if (!it.done && hudPrefs.vfx !== 'low') this.star(ctx, it, sx, sy, e, tilePx);
          break;
        }
        default:
          break;
      }
    }
    ctx.globalAlpha = 1;
  }

  private flash(ctx: Ctx, k: Skin, x: number, y: number, r: number, a: number): void {
    const pic = paint(`f:${k.id}`, 96, 96, (c) => glow(c, 48, 48, 48, [[0, '#ffffff'], [0.22, k.hex[0]], [0.55, `rgba(${k.mid},0.75)`], [1, `rgba(${k.mid},0)`]]));
    ctx.globalAlpha = clamp(a);
    ctx.drawImage(pic, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  /** Rays shooting out of an impact. */
  private star(ctx: Ctx, it: Item, x: number, y: number, e: number, tilePx: number): void {
    const n = 7;
    const r1 = 0.7 * it.size * tilePx * (1 - (1 - e) ** 2);
    const r0 = r1 * (0.35 + 0.6 * e);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = it.seed + (i / n) * TAU;
      const q = i % 2 ? 0.72 : 1;
      ctx.moveTo(x + Math.cos(a) * r0 * q, y + Math.sin(a) * r0 * q * 0.8);
      ctx.lineTo(x + Math.cos(a) * r1 * q, y + Math.sin(a) * r1 * q * 0.8);
    }
    ctx.strokeStyle = `rgba(${it.k.dark},${(0.8 * (1 - e)).toFixed(3)})`;
    ctx.lineWidth = 0.09 * tilePx;
    ctx.stroke();
    ctx.strokeStyle = `rgba(${it.k.core},${(1 - e).toFixed(3)})`;
    ctx.lineWidth = 0.045 * tilePx;
    ctx.stroke();
  }

  private height(it: Item, e: number): number {
    return lerp(0.72, it.f.boom && it.to ? 0.5 : it.arc > 0.2 ? 0.1 : 0.55, e) + it.arc * 4 * e * (1 - e);
  }

  /** Glides the end point with the target, never jumps. */
  private follow(it: Item): void {
    const m = it.to ? this.track(it.to) : null;
    if (!m) return;
    it.x2 = lerp(it.x2, m.x, 0.35);
    it.y2 = lerp(it.y2, m.y, 0.35);
  }

  private bolt(ctx: Ctx, project: Project, it: Item, e: number, now: number, tilePx: number): void {
    const far = Math.max(0.01, Math.hypot(it.x2 - it.x, it.y2 - it.y));
    const at = (q: number): [number, number] => project(lerp(it.x, it.x2, q), lerp(it.y, it.y2, q), this.height(it, q));
    const [sx, sy] = at(e);
    const [ax, ay] = at(Math.min(1, e + 0.03));
    const [bx, by] = at(Math.max(0, e - 0.03));
    const dir = Math.atan2(ay - by, ax - bx);
    if (it.shape === 'flame') {
      // a breath, not a ball: puffs that widen with the way
      const pic = puffPic(it.k, true);
      for (let i = 5; i >= 0; i--) {
        const q = e - (i * 0.42) / far;
        if (q < 0) continue;
        const [x, y] = at(q);
        const z = (0.16 + 0.34 * q + 0.05 * Math.sin(it.seed + i * 2 + now * 0.02)) * it.size * tilePx;
        ctx.globalAlpha = 0.95 - i * 0.13;
        ctx.drawImage(pic, x - z, y - z, z * 2, z * 2);
      }
      ctx.globalAlpha = 1;
      return;
    }
    this.trail(ctx, it.k, at, e, it.f.trail[0] / far, it.f.trail[1] * it.size * tilePx, it.arc < 0.2);
    // particles left behind, by distance flown, so the frame rate does not matter
    const gone = e * far;
    const every = 1 / Math.max(0.5, this.thin(it.f.trail[2] * 10, it.x, it.y) / 10);
    while (gone - it.shed > every) {
      it.shed += every;
      const q = it.shed / far;
      this.host.bits(it.k, lerp(it.x, it.x2, q), lerp(it.y, it.y2, q), 0.12, 1, now);
    }
    this.pic(ctx, it, sx, sy, TUMBLES.has(it.shape) ? it.seed + now * 0.01 : dir, it.size, now, tilePx);
  }

  private pic(ctx: Ctx, it: Item, x: number, y: number, dir: number, size: number, now: number, tilePx: number): void {
    const p = boltPic(it.k, it.shape, Math.floor(now / 70 + it.seed) % FRAMES);
    const z = (tilePx / PX) * 0.92 * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir);
    ctx.drawImage(p, -BX * z, -BY * z, BW * z, BH * z);
    ctx.restore();
  }

  /** A ribbon that narrows toward its tail: dark edge, colour, bright middle. */
  private trail(ctx: Ctx, k: Skin, at: (q: number) => [number, number], e: number, len: number, width: number, straight: boolean): void {
    const from = Math.max(0, e - len);
    if (e - from < 1e-3) return;
    if (straight) {
      const [x0, y0] = at(from);
      const [x1, y1] = at(e);
      const h = width * 1.25;
      ctx.save();
      ctx.translate(x1, y1);
      ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
      const L = Math.hypot(x1 - x0, y1 - y0);
      ctx.drawImage(trailPic(k), -L, -h / 2, L, h);
      ctx.restore();
      return;
    }
    const n = 7;
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) pts.push(at(lerp(from, e, i / n)));
    for (const [w, c, a] of [[1.25, k.dark, 0.35], [1, k.mid, 0.6], [0.42, k.core, 0.9]] as const) {
      ctx.beginPath();
      for (const side of [1, -1]) {
        for (let j = 0; j <= n; j++) {
          const i = side > 0 ? j : n - j;
          const [x, y] = pts[i];
          const [x0, y0] = pts[Math.max(0, i - 1)];
          const [x1, y1] = pts[Math.min(n, i + 1)];
          const l = Math.hypot(x1 - x0, y1 - y0) || 1;
          const half = ((width * w) / 2) * (i / n) * side;
          ctx.lineTo(x - ((y1 - y0) / l) * half, y + ((x1 - x0) / l) * half);
        }
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${c},${a})`;
      ctx.fill();
    }
  }

  private falling(ctx: Ctx, project: Project, it: Item, e: number, now: number, tilePx: number): void {
    // One big thing, or a few small ones spread over the area.
    const n = it.size >= 1.8 ? 1 : Math.max(2, Math.round(it.r * 1.6));
    for (let i = 0; i < n; i++) {
      const a = it.seed + i * 2.4;
      const d = n === 1 ? 0 : it.r * 0.75 * Math.sqrt((i + 0.4) / n);
      const gx = it.x + Math.cos(a) * d;
      const gy = it.y + Math.sin(a) * d;
      const q = clamp((e - (i / n) * 0.25) / 0.75);
      if (q <= 0) continue;
      const at = (t: number): [number, number] => project(gx + FALL_SIDE * (1 - t), gy - FALL_SIDE * (1 - t), FALL_H * (1 - t) + 0.2);
      const g = q * q * 0.6 + q * 0.4;
      const [sx, sy] = at(g);
      const [bx, by] = at(Math.max(0, g - 0.05));
      this.trail(ctx, it.k, at, g, 0.45, it.f.trail[1] * 1.5 * it.size * tilePx, true);
      this.pic(ctx, it, sx, sy, Math.atan2(sy - by, sx - bx), it.size, now, tilePx);
    }
  }

  private jag(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, amp: number, seed: number): void {
    const L = Math.hypot(x1 - x0, y1 - y0) || 1;
    const n = Math.max(3, Math.min(14, Math.round(L / Math.max(6, amp * 1.6))));
    ctx.moveTo(x0, y0);
    for (let i = 1; i < n; i++) {
      const o = Math.sin(seed + i * 12.9898) * amp;
      ctx.lineTo(lerp(x0, x1, i / n) - ((y1 - y0) / L) * o, lerp(y0, y1, i / n) + ((x1 - x0) / L) * o);
    }
    ctx.lineTo(x1, y1);
  }

  /** Strokes the current path as a glowing bolt. */
  private bright(ctx: Ctx, k: Skin, w: number, a: number): void {
    for (const [q, c, o] of [[3.4, k.dark, 0.5], [2, k.mid, 0.85], [0.8, '255,255,255', 1]] as const) {
      if (q > 3 && hudPrefs.vfx === 'low') continue;
      ctx.strokeStyle = `rgba(${c},${(o * a).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, w * q);
      ctx.stroke();
    }
  }

  private strike(ctx: Ctx, project: Project, it: Item, e: number, age: number, tilePx: number): void {
    const { k } = it;
    const [x, y] = project(it.x, it.y, 0.1);
    if (k.id === 'lightning') {
      const [tx, ty] = project(it.x, it.y, 7);
      // A new path every 60 ms: it flickers.
      const s = it.seed + Math.floor(age / 60) * 3.1;
      ctx.beginPath();
      this.jag(ctx, tx + Math.sin(s) * tilePx * 0.8, ty, x, y, 0.32 * tilePx, s);
      if (it.size > 1.2 || hudPrefs.vfx === 'high') {
        const [fx, fy] = project(it.x, it.y, 2.6);
        this.jag(ctx, fx, fy, x + Math.cos(s) * tilePx, y - 0.7 * tilePx, 0.2 * tilePx, s + 5);
      }
      this.bright(ctx, k, 0.055 * tilePx * it.size, 1 - e * e);
      this.groundArcs(ctx, project, it, s, 1 - e, tilePx);
      this.flash(ctx, k, x, y - 0.2 * tilePx, (0.9 + 0.5 * e) * tilePx * it.size, 1 - e);
      return;
    }
    this.pillar(ctx, project, it, it.r * 0.55, 1 - e, tilePx);
  }

  private pillar(ctx: Ctx, project: Project, it: Item, w: number, a: number, tilePx: number): void {
    const { k } = it;
    const pic = paint(`l:${k.id}`, 64, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 64, 0);
      g.addColorStop(0, `rgba(${k.mid},0)`);
      g.addColorStop(0.3, `rgba(${k.mid},0.7)`);
      g.addColorStop(0.5, '#ffffff');
      g.addColorStop(0.7, `rgba(${k.mid},0.7)`);
      g.addColorStop(1, `rgba(${k.mid},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 256);
      c.globalCompositeOperation = 'destination-in';
      const v = c.createLinearGradient(0, 0, 0, 256);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(0.5, 'rgba(0,0,0,0.9)');
      v.addColorStop(0.94, '#000');
      v.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = v;
      c.fillRect(0, 0, 64, 256);
    });
    const [x, y] = project(it.x, it.y, 0);
    const half = w * tilePx * (0.35 + 0.65 * a);
    ctx.globalAlpha = clamp(a * 1.2);
    ctx.drawImage(pic, x - half, y - 3.4 * tilePx, half * 2, 3.55 * tilePx);
    ctx.globalAlpha = 1;
  }

  /** Jagged arcs crawling outward over the ground. */
  private groundArcs(ctx: Ctx, project: Project, it: Item, s: number, a: number, tilePx: number): void {
    const [x, y] = project(it.x, it.y, 0.08);
    const n = 4 + Math.round(it.r * 2);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const w = it.seed + (i / n) * TAU + Math.sin(s + i) * 0.3;
      const [ex, ey] = project(it.x + Math.cos(w) * it.r, it.y + Math.sin(w) * it.r, 0.08);
      this.jag(ctx, x, y, ex, ey, 0.14 * tilePx, s + i * 4);
    }
    this.bright(ctx, it.k, 0.028 * tilePx, a);
  }

  /** Crystals, stones, thorns or flames all over the area; `t` ms since they broke out. */
  private spikes(ctx: Ctx, project: Project, it: Item, t: number, tilePx: number): void {
    const n = Math.min(26, Math.max(5, Math.round(it.r * it.r * 3.2 * Math.max(0.5, QUALITY[hudPrefs.vfx]))));
    const list: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const w = it.seed + i * 2.39996;
      const d = it.r * 0.92 * Math.sqrt((i + 0.3) / n);
      list.push([it.x + Math.cos(w) * d, it.y + Math.sin(w) * d, i]);
    }
    list.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [x, y, i] of list) this.spike(ctx, project, it, x, y, i, t - (Math.hypot(x - it.x, y - it.y) / it.r) * 110, AFTER.erupt - 130, tilePx, 1.15 - 0.45 * (Math.hypot(x - it.x, y - it.y) / it.r));
  }

  private spike(ctx: Ctx, project: Project, it: Item, x: number, y: number, i: number, t: number, life: number, tilePx: number, tall: number): void {
    if (t <= 0 || t >= life) return;
    const up = t < 110 ? 1.12 * (t / 110) : Math.max(1, 1.12 - (t - 110) / 500);
    const out = clamp((t - life * 0.6) / (life * 0.4));
    const pic = spikePic(it.k, it.f.spike, i % 3);
    const [sx, sy] = project(x, y, 0);
    const w = 0.52 * tilePx * tall * Math.sqrt(it.size);
    const h = 1.15 * tilePx * tall * Math.sqrt(it.size) * up * (1 - out * 0.5);
    ctx.globalAlpha = 1 - out;
    ctx.drawImage(pic, sx - w / 2, sy - h + 0.05 * tilePx, w, h);
    ctx.globalAlpha = 1;
  }

  private spikeLine(ctx: Ctx, project: Project, it: Item, age: number, tilePx: number): void {
    const L = Math.hypot(it.x2 - it.x, it.y2 - it.y);
    const n = Math.max(2, Math.round(L / 0.55));
    const back = it.x2 - it.x + (it.y2 - it.y) < 0;
    for (let j = 1; j <= n; j++) {
      const i = back ? n + 1 - j : j; // far ones first
      const q = i / n;
      const side = (i % 2 ? 1 : -1) * 0.13;
      this.spike(ctx, project, it, lerp(it.x, it.x2, q) - ((it.y2 - it.y) / (L || 1)) * side, lerp(it.y, it.y2, q) + ((it.x2 - it.x) / (L || 1)) * side, i, age - q * it.dur, AFTER.spikes - 60, tilePx, 0.95);
    }
  }

  private beam(ctx: Ctx, project: Project, it: Item, e: number, now: number, tilePx: number): void {
    const a = Math.atan2(it.y2 - it.y, it.x2 - it.x);
    const [x0, y0] = project(it.x + Math.cos(a) * 0.35, it.y + Math.sin(a) * 0.35, 0.72);
    const [x1, y1] = project(it.x2, it.y2, 0.5);
    const w = 0.1 * tilePx * it.size * (e < 0.15 ? e / 0.15 : 1 - ((e - 0.15) / 0.85) ** 2);
    ctx.beginPath();
    if (it.k.id === 'lightning') this.jag(ctx, x0, y0, x1, y1, 0.22 * tilePx, it.seed + Math.floor(now / 60));
    else {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    this.bright(ctx, it.k, w, 1 - e * e);
    this.flash(ctx, it.k, x0, y0, 0.45 * tilePx * it.size, 1 - e);
    this.flash(ctx, it.k, x1, y1, 0.6 * tilePx * it.size, 1 - e);
  }

  private boomUp(ctx: Ctx, project: Project, it: Item, e: number, age: number, now: number, tilePx: number): void {
    const { k, r } = it;
    const [x, y] = project(it.x, it.y, 0.3);
    const boom = it.f.boom;
    if (e < 0.4) this.flash(ctx, k, x, y, r * tilePx * (0.5 + e), 1 - e / 0.4);
    if (boom === 'crystals') return this.spikes(ctx, project, it, age * 0.7, tilePx);
    if (boom === 'arcs') return this.groundArcs(ctx, project, it, it.seed + Math.floor(age / 60) * 3.1, 1 - e, tilePx);
    if (boom === 'pillar') return this.pillar(ctx, project, it, r * 0.6, 1 - e, tilePx);
    if (boom === 'glyph') {
      // shards of light rising from the circle
      const pic = spikePic(k, 'light', 0);
      const n = Math.max(6, Math.round(r * 5 * Math.max(0.5, QUALITY[hudPrefs.vfx])));
      for (let i = 0; i < n; i++) {
        const w = it.seed + (i / n) * TAU + now * 0.0012;
        const [sx, sy] = project(it.x + Math.cos(w) * r * 0.86, it.y + Math.sin(w) * r * 0.86, e * 0.5);
        const h = 0.9 * tilePx * (1 - (1 - Math.min(1, age / 120)) ** 2) * (i % 2 ? 0.7 : 1);
        ctx.globalAlpha = 1 - e;
        ctx.drawImage(pic, sx - 0.14 * tilePx, sy - h, 0.28 * tilePx, h);
      }
      ctx.globalAlpha = 1;
      return;
    }
    // fireball, rubble, cloud: puffs thrown out, cooling into smoke
    const hot = boom === 'fireball';
    const pic = puffPic(k, hot);
    const smoke = puffPic(boom === 'rubble' ? SKINS.earth : hot ? SOOT : k, false);
    const n = Math.max(4, Math.round((5 + r * 4) * Math.max(0.5, QUALITY[hudPrefs.vfx])));
    const burn = clamp(1 - e / 0.55);
    const haze = hudPrefs.vfx === 'low' ? 0 : (1 - e) * (1 - burn) * 0.6;
    const blaze = hot ? burn : (1 - e) * 0.8;
    // One picture after the other: switching between two for every puff costs the graphics card a batch each time.
    for (const [p, a, big] of [[smoke, haze, 1.15], [pic, blaze, 1]] as const) {
      if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      for (let i = 0; i < n; i++) {
        const w = it.seed + i * 2.39996;
        const d = r * (0.25 + 0.62 * Math.sqrt((i + 0.5) / n)) * (1 - (1 - e) ** 3);
        const [sx, sy] = project(it.x + Math.cos(w) * d, it.y + Math.sin(w) * d, 0.15 + e * (hot ? 0.9 : 0.5) * (i % 3 ? 1 : 1.5));
        const z = tilePx * (0.34 + 0.12 * (i % 3)) * (0.55 + 0.6 * Math.sqrt(e)) * Math.min(1.5, 0.7 + r * 0.25) * big;
        ctx.drawImage(p, sx - z, sy - z, z * 2, z * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Smoke after a fire. */
const SOOT: Skin = { ...SKINS.fire, hex: ['#8a8078', '#4a423e', '#241e1c'], core: '138,128,120', mid: '74,66,62', dark: '36,30,28', id: 'soot' as SkillFx };
