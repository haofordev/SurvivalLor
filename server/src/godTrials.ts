/**
 * Trials of the gods: the engine (what each trial asks: shared/trials.ts; how each plays: godTrialList.ts).
 *
 * - A trial runs in a private room of one player (id `tr_<account>`), registered with rooms.ts and the dungeon floors, so walking,
 *   hits, skills, projectiles and snapshots work in it unchanged. It ends on the next tick after it was won or lost.
 * - Nobody dies in there: at 0 hp GodSystem.saves() asks fail(). hp, needs, statuses, durability and spent arrows come back as they
 *   were at the start. Leaving the game loses the trial and puts the player where they started, or outside the temple.
 * - Scripted monsters (Monster.scripted) skip the floor AI: the trial moves them. Trial monsters pay nothing (combat.ts asks owns()).
 */
import {
  LAYERS,
  MONSTERS,
  Terrain,
  TRIALS,
  TRIAL_ACT_RANGE,
  TRIAL_RETRY_SEC,
  addItem,
  countItem,
  levelScale,
  moveCircle,
  setSlotDur,
  slotDur,
  type FloorStyle,
  type GodId,
  type MonsterKind,
  type PropKind,
  type RoomProp,
  type Slot,
  type StatusInst,
  type TrialMark,
  type TrialView,
  type WallStyle,
} from '../../shared/index';
import { inDodge } from './action';
import { damagePlayer } from './combat';
import type { Game, Session } from './game';
import type { GodSystem } from './gods';
import { TRIAL_LIST } from './godTrialList';
import { log, logError } from './log';
import type { Monster } from './monsters';
import type { Player } from './players';
import type { RoomInfo } from './roomTypes';
import { applyStatus } from './status';
import { round2 } from './util';

export interface Pt {
  x: number;
  y: number;
}
export interface TrialLayout {
  w: number;
  h: number;
  floor: FloorStyle;
  wall: WallStyle;
  light: number;
  props?: RoomProp[];
  /** Tiles without floor (pits). */
  pit?: (x: number, y: number) => boolean;
  /** Where the player begins (default: at the way out, south). */
  start?: Pt;
}
/** What a trial does; made fresh for every attempt. `text`, `left` and `bar` are read on every push. */
export interface TrialPlay {
  text: string;
  left?: number;
  bar?: TrialView['bar'];
  tick(dt: number): void;
  marks(): TrialMark[];
  act?(id: string): void;
  /** A hit of the player on a trial monster; true = it does no damage. */
  hit?(m: Monster, amount: number): boolean;
  killed?(m: Monster): void;
}
export interface TrialDef {
  layout: TrialLayout | (() => TrialLayout);
  play(a: Arena): TrialPlay;
}

/** A function declaration on purpose: godTrialList.ts, imported from here, uses it while it loads. */
export function prop(k: PropKind, x: number, y: number, w = 1, h = 1, solid = true): RoomProp {
  return { k, x, y, w, h, solid, rot: 0 } as RoomProp;
}

/** Part of the player's life a plain hit of a trial foe takes. */
const FOE_HIT = 0.1;

/** What a trial works with. Coordinates are tiles of its room. */
export class Arena {
  /** Seconds since it began. */
  t = 0;
  end: { won: boolean; text: string } | null = null;

  constructor(readonly game: Game, readonly p: Player, readonly room: RoomInfo, readonly w: number, readonly h: number) {}

  win(): void {
    this.end ??= { won: true, text: '' };
  }
  lose(text: string): void {
    this.end ??= { won: false, text };
  }
  /** Takes this fraction of the player's life, whatever they wear. */
  hurt(frac: number, dodgeable = false): void {
    if (this.end || (dodgeable && inDodge(this.p, this.game.world.simTime))) return;
    damagePlayer(this.game, this.p, frac * this.p.eff.maxHp, { by: 'trial', ...(frac < 0.02 ? { fx: false } : {}) });
  }
  /** Moves the player there. */
  put(x: number, y: number): void {
    this.p.x = x;
    this.p.y = y;
    this.p.lastPosAt = performance.now();
    const s = this.game.sessionOf(this.p.key);
    if (s) this.game.send(s, { t: 'correct', x, y });
  }
  say(text: string, bad = false): void {
    const s = this.game.sessionOf(this.p.key);
    if (s) this.game.toast(s, text, bad ? 'error' : 'info');
  }
  dist(o: Pt): number {
    return Math.hypot(o.x - this.p.x, o.y - this.p.y);
  }
  /** Free tile centre at least `far` from every point of `from`. */
  spot(from: Pt[] = [], far = 0, box?: { x0: number; y0: number; x1: number; y1: number }): Pt {
    const b = box ?? { x0: 2, y0: 2, x1: this.w - 3, y1: this.h - 3 };
    let best: Pt = { x: this.w / 2, y: this.h / 2 };
    let bd = -1;
    for (let i = 0; i < 60; i++) {
      const o = { x: Math.floor(b.x0 + Math.random() * (b.x1 - b.x0 + 1)) + 0.5, y: Math.floor(b.y0 + Math.random() * (b.y1 - b.y0 + 1)) + 0.5 };
      if (!this.room.map.isFloor(Math.floor(o.x), Math.floor(o.y))) continue;
      const d = from.length ? Math.min(...from.map((q) => Math.hypot(q.x - o.x, q.y - o.y))) : Infinity;
      if (d >= far) return o;
      if (d > bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }
  /** Life of a plain monster of the player's level. */
  foePlainHp(): number {
    return 45 * levelScale(this.p.level).hp;
  }
  /** A foe: `k` × the life of a plain monster of the player's level; a hit takes FOE_HIT × `dmg` of the player's life, whatever they wear. */
  foe(kind: MonsterKind, x: number, y: number, k: number, dmg: number, scripted: boolean): Monster {
    const def = MONSTERS[kind];
    const raw = (FOE_HIT * dmg * this.p.eff.maxHp * (1 + this.p.power.def / 100)) / this.p.eff.damageTakenMult;
    const m = this.game.mobs.create(kind, x, y, (this.foePlainHp() * k) / def.maxHp, def.damage > 0 ? raw / def.damage : 0, this.p.level);
    m.zone = this.room.zone;
    m.noBurn = true;
    m.homeX = x;
    m.homeY = y;
    if (scripted) m.scripted = true;
    this.foes.set(m.id, m);
    this.fx('summon', x, y);
    return m;
  }
  get foes(): Map<string, Monster> {
    return this.game.dungeons.monstersOf(this.room.zone)!;
  }
  gone(m: Monster): void {
    this.foes.delete(m.id);
    this.fx('summon', m.x, m.y);
  }
  /** A scripted monster walks toward (x, y); false = it hardly moved. */
  walk(m: Monster, x: number, y: number, speed: number, dt: number): boolean {
    const d = Math.hypot(x - m.x, y - m.y);
    if (d < 0.02) return false;
    const v = Math.min(d, speed * dt);
    const res = moveCircle(this.room.map, m.x, m.y, ((x - m.x) / d) * v, ((y - m.y) / d) * v, 0.3, true);
    const moved = Math.hypot(res.x - m.x, res.y - m.y);
    m.a = Math.atan2(y - m.y, x - m.x);
    m.x = res.x;
    m.y = res.y;
    return moved > v * 0.3;
  }
  /** walk() round corners and pits: along the shortest way over the floor. */
  walkRound(m: { x: number; y: number }, to: Pt, speed: number, dt: number): void {
    const { map } = this.room;
    const goal = Math.floor(to.y) * this.w + Math.floor(to.x);
    const here = Math.floor(m.y) * this.w + Math.floor(m.x);
    const next = new Map<number, number>([[goal, goal]]);
    const queue = [goal];
    const free = (x: number, y: number) => x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1 && map.isFloor(x, y) && !map.solidAt(x, y);
    for (let i = 0; i < queue.length && !next.has(here); i++) {
      const c = queue[i]!;
      const cx = c % this.w;
      const cy = (c - cx) / this.w;
      for (const [dx, dy] of STEPS) {
        const n = (cy + dy) * this.w + cx + dx;
        if (next.has(n) || !free(cx + dx, cy + dy) || (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy)))) continue;
        next.set(n, c);
        queue.push(n);
      }
    }
    const n = next.get(here);
    const aim = n === undefined || n === goal ? to : { x: (n % this.w) + 0.5, y: Math.floor(n / this.w) + 0.5 };
    this.walk(m as Monster, aim.x, aim.y, speed, dt);
  }
  /** haste / slow of a current. */
  status(id: 'haste' | 'slow', power: number): void {
    applyStatus(this.game, { kind: 'player', p: this.p }, id, 0.4, power, 'current');
  }
  fx(kind: 'summon' | 'burst' | 'telegraph' | 'heal_area' | 'zone', x: number, y: number, o: { r?: number; dur?: number; skin?: 'holy' | 'ice' | 'nature' | 'earth' | 'shadow' | 'lightning' | 'spirit' | 'poison' | 'fire' } = {}): void {
    this.game.sendNear(x, y, { t: 'fx', kind, x: round2(x), y: round2(y), ...o }, this.room.zone);
  }
}

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

interface Snapshot {
  hp: number;
  hunger: number;
  stamina: number;
  thirst: number;
  rest: number;
  temp: number;
  wet: number;
  status: StatusInst[];
  at: number;
  dur: [Slot, number][];
  arrows: number;
}
interface Run {
  god: GodId;
  n: 1 | 2 | 3;
  /** Started by an admin: no rank, no retry wait. */
  look: boolean;
  a: Arena;
  play: TrialPlay;
  snap: Snapshot;
  back: { room: string; x: number; y: number } | null;
  nextPush: number;
}

/** C2S that work during a trial (game.ts handleMessage). */
export const TRIAL_ALLOWED = new Set(['pos', 'attack', 'charge', 'dodge', 'guard', 'skill', 'select', 'swap', 'leave', 'dungeonLeave', 'trialAct']);

export class GodTrials {
  private readonly runs = new Map<string, Run>();
  private readonly retry = new Map<string, number>();

  constructor(private readonly game: Game, private readonly gods: GodSystem) {}

  of(p: Player): { god: GodId; n: 1 | 2 | 3; text: string; left?: number } | null {
    const r = this.runs.get(p.key);
    return r ? { god: r.god, n: r.n, text: r.play.text, left: r.play.left } : null;
  }

  /** Test hook: the running trial. */
  running(p: Player): { a: Arena; play: TrialPlay } | undefined {
    return this.runs.get(p.key);
  }

  /** Seconds before `p` may try again. */
  wait(p: Player): number {
    return Math.max(0, (this.retry.get(p.key) ?? 0) - this.game.world.simTime);
  }

  owns(m: Monster): boolean {
    return !!m.zone && m.zone.startsWith('tr_');
  }

  // ---------------------------------------------------------------- Start and end

  start(p: Player, god: GodId, n: 1 | 2 | 3, look = false): void {
    const game = this.game;
    const def = TRIAL_LIST[god][n - 1]!;
    const L = typeof def.layout === 'function' ? def.layout() : def.layout;
    const terrain = new Uint8Array(L.w * L.h).fill(Terrain.RoomFloor);
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        if (x === 0 || y === 0 || x === L.w - 1 || y === L.h - 1) terrain[y * L.w + x] = Terrain.RoomWall;
        else if (L.pit?.(x, y)) terrain[y * L.w + x] = Terrain.RoomVoid;
      }
    }
    const exit = { x: Math.floor(L.w / 2), y: L.h - 2 };
    terrain[exit.y * L.w + exit.x] = Terrain.RoomFloor;
    const from = game.rooms.roomOf(p);
    const wp = game.rooms.worldPos(p);
    const look3 = god === 'thalor' ? LAYERS.underwater : null; // sea light through the walls
    const name = `${TRIALS[god][n - 1]!.name}`;
    const room = game.rooms.register(`tr_${p.key}`, { x: wp.x, y: wp.y }, {
      w: L.w, h: L.h, terrain, floorStyle: L.floor, wallStyle: L.wall, light: L.light, exit, props: L.props ?? [], work: [], rest: [], beds: [], seats: [], chests: [],
    }, { name, x: look3 ? look3.x + 8 : Math.floor(wp.x), y: look3 ? look3.y + 8 : Math.floor(wp.y) });
    const snap: Snapshot = {
      hp: p.hp, hunger: p.hunger, stamina: p.stamina, thirst: p.surv.thirst, rest: p.surv.rest, temp: p.surv.temp, wet: p.surv.wet,
      status: p.status.map((s) => ({ ...s })), at: game.world.simTime,
      dur: [...p.inv, ...Object.values(p.equip)].filter((s): s is Slot => !!s && slotDur(s) > 0).map((s) => [s, slotDur(s)]),
      arrows: countItem(p.inv, 'arrow'),
    };
    const back = from ? { room: from.id, x: p.x, y: p.y } : null;
    p.hp = p.eff.maxHp;
    p.stamina = p.eff.maxStamina;
    p.status = [];
    const a = new Arena(game, p, room, L.w, L.h);
    game.rooms.put(p, room.id, L.start ?? { x: exit.x + 0.5, y: exit.y - 0.5 });
    const run: Run = { god, n, look, a, play: def.play(a), snap, back, nextPush: 0 };
    this.runs.set(p.key, run);
    run.play.tick(0); // text and bar of the first picture
    log(`${p.name} began trial ${n} of ${god}`);
    this.push(run);
  }

  /** The trial is lost (on the next tick; `now` = at once, without a welcome: the player leaves the game). False = none is running. */
  fail(p: Player, text: string, now = false): boolean {
    const r = this.runs.get(p.key);
    if (!r) return false;
    if (p.hp <= 0) p.hp = 1;
    p.dead = false;
    r.a.lose(text);
    if (now) this.finish(r, true);
    return true;
  }

  private finish(r: Run, quiet: boolean): void {
    const game = this.game;
    const p = r.a.p;
    const end = r.a.end ?? { won: false, text: '' };
    this.runs.delete(p.key);
    // Everything as it was.
    const s0 = r.snap;
    p.dead = false;
    p.hp = Math.max(1, Math.min(p.eff.maxHp, s0.hp));
    p.stamina = Math.min(p.eff.maxStamina, s0.stamina);
    p.hunger = s0.hunger;
    p.surv.thirst = s0.thirst;
    p.surv.rest = s0.rest;
    p.surv.temp = s0.temp;
    p.surv.wet = s0.wet;
    const passed = game.world.simTime - s0.at;
    p.status = s0.status.map((s) => ({ ...s, until: s.until + passed, ...(s.next !== undefined ? { next: s.next + passed } : {}) }));
    p.shield = null;
    for (const [slot, d] of s0.dur) if (slotDur(slot) < d) setSlotDur(slot, d);
    const used = s0.arrows - countItem(p.inv, 'arrow');
    if (used > 0) addItem(p.inv, 'arrow', used);
    // Out first, then the room goes.
    if (quiet) game.rooms.setOutside(p);
    else if (r.back && game.rooms.get(r.back.room)) game.rooms.put(p, r.back.room, { x: r.back.x, y: r.back.y });
    else game.rooms.takeOut(p);
    game.rooms.forget(r.a.room.id);
    const s = game.sessionOf(p.key);
    if (s) game.send(s, { t: 'trial', v: null });
    if (end.won) this.gods.trialWon(p, r.god, r.n, !r.look);
    else {
      if (!r.look) this.retry.set(p.key, game.world.simTime + TRIAL_RETRY_SEC);
      if (s) game.banner(s, 'info', `${TRIALS[r.god][r.n - 1]!.name}: chưa qua`, end.text);
      log(`${p.name} lost trial ${r.n} of ${r.god} (${end.text})`);
    }
    if (!quiet) this.gods.push(p);
  }

  closeAll(): void {
    for (const r of [...this.runs.values()]) this.fail(r.a.p, 'Thế giới đóng lại', true);
  }

  // ---------------------------------------------------------------- Play

  handleAct(p: Player, id: unknown): void {
    const r = this.runs.get(p.key);
    if (!r || r.a.end || typeof id !== 'string') return;
    const m = r.play.marks().find((o) => o.id === id && o.act);
    if (!m || Math.hypot(m.x - p.x, m.y - p.y) > TRIAL_ACT_RANGE + 0.5) return;
    r.play.act?.(id);
    this.push(r);
  }

  /** C2S leave / dungeonLeave during a trial: gives up. */
  leave(_s: Session, p: Player): boolean {
    return this.fail(p, 'Bạn đã bỏ cuộc');
  }

  onHit(m: Monster, amount: number): boolean {
    if (!this.owns(m)) return false;
    for (const r of this.runs.values()) if (r.a.room.zone === m.zone) return r.play.hit?.(m, amount) ?? false;
    return false;
  }

  onDead(m: Monster): void {
    for (const r of this.runs.values()) if (r.a.room.zone === m.zone) r.play.killed?.(m);
  }

  tick(dt: number): void {
    for (const r of [...this.runs.values()]) {
      if (!r.a.end) {
        r.a.t += dt;
        try {
          r.play.tick(dt);
        } catch (err) {
          logError(`Trial ${r.n} of ${r.god} broke:`, err);
          r.a.lose('Thử thách gặp trục trặc');
        }
      }
      if (r.a.end) {
        this.finish(r, false);
        continue;
      }
      if (this.game.world.simTime >= r.nextPush) this.push(r);
    }
  }

  private push(r: Run): void {
    const s = this.game.sessionOf(r.a.p.key);
    r.nextPush = this.game.world.simTime + 0.2;
    if (!s?.inWorld) return;
    const { text, left, bar } = r.play;
    const marks = r.play.marks().map((m) => ({ ...m, x: round2(m.x), y: round2(m.y), ...(m.to ? { to: { x: round2(m.to.x), y: round2(m.to.y) } } : {}) }));
    this.game.send(s, { t: 'trial', v: { god: r.god, n: r.n, name: TRIALS[r.god][r.n - 1]!.name, text, ...(left !== undefined ? { left: Math.max(0, left) } : {}), ...(bar ? { bar } : {}), marks } });
  }
}
