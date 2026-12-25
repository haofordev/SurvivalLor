/**
 * Snapshots, 10 per second (Game.step). What each player gets is decided here: the players, monsters, units and NPCs within VIEW_RANGE
 * on their own map, chests and notes in reach, themselves.
 *
 * Lean sessions (shared/streaming.ts) get differences (`sd`): per entity the session remembers the state object it was sent last. State
 * objects are shared: an entity that did not change keeps its object, so "nothing new" is one comparison, and the text of a difference
 * is made once per (old, new) pair and used for everybody who needs it. Sockets are ordered and reliable, so nothing is acknowledged.
 */
import { BACKLOG_MAX, SYNC_FAR_EVERY, SYNC_NEAR, VIEW_RANGE, type MinionState, type MonsterState, type NpcLive, type PlayerState, type S2C, type TimeState } from '../../shared/index';
import type { Game, Session } from './game';
import { monsterState, type Monster } from './monsters';
import { publicState, zoneOf, type Player } from './players';

type Ent = { id: string; x: number; y: number };
type Rec = Record<string, unknown>;

/** What a session was sent last. */
interface Sync {
  time: Rec | null;
  me: Map<string, string>;
  p: Map<string, Ent>;
  m: Map<string, Ent>;
  u: Map<string, Ent>;
  n: Map<string, Ent>;
  tr: string;
  no: string;
}

const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Changed fields of `cur` as JSON members without braces, '' when equal; gone fields go to `gone`. */
function changes(old: Rec, cur: Rec, gone: string[]): string {
  let out = '';
  for (const k in cur) {
    const v = cur[k];
    if (v === undefined || same(old[k], v)) continue;
    out += (out ? ',' : '') + JSON.stringify(k) + ':' + JSON.stringify(v);
  }
  for (const k in old) if (old[k] !== undefined && cur[k] === undefined) gone.push(k);
  return out;
}

export class Snapshots {
  private readonly syncs = new WeakMap<Session, Sync>();
  /** Current state object per entity of one list, replaced every snapshot. */
  private last = new Map<string, Ent>();
  private seen = new Map<string, Ent>();
  private time: Rec = {};
  private readonly whole = new WeakMap<object, string>();
  /** new state → old state → JSON of the difference ('' = nothing). */
  private readonly diffs = new WeakMap<object, Map<object, string>>();
  private n = 0;

  constructor(private readonly game: Game) {}

  /** After a welcome: the next snapshot starts over. */
  reset(s: Session): void {
    this.syncs.delete(s);
  }

  /** The state object of last time when nothing changed. */
  private keep<T extends Ent>(list: string, st: T): T {
    const key = list + st.id;
    const old = (this.seen.get(key) ?? this.last.get(key)) as T | undefined;
    const use = old && this.diff(old, st) === '' ? old : st;
    this.seen.set(key, use);
    return use;
  }

  private json(st: object): string {
    let t = this.whole.get(st);
    if (t === undefined) this.whole.set(st, (t = JSON.stringify(st)));
    return t;
  }

  private diff(old: Ent, cur: Ent): string {
    if (old === cur) return '';
    let by = this.diffs.get(cur);
    if (!by) this.diffs.set(cur, (by = new Map()));
    let t = by.get(old);
    if (t === undefined) {
      const gone: string[] = [];
      const set = changes(old as unknown as Rec, cur as unknown as Rec, gone);
      t = !set && !gone.length ? '' : `{"id":${JSON.stringify(cur.id)}${set ? ',' + set : ''}${gone.length ? ',"_x":' + JSON.stringify(gone) : ''}}`;
      by.set(old, t);
    }
    return t;
  }

  /** One list of the message, '' when nothing changed. */
  private list(name: string, had: Map<string, Ent>, now: readonly Ent[], p: Player, far: boolean): string {
    let a = '';
    let s = '';
    let g = '';
    const ids = new Set<string>();
    for (const e of now) {
      ids.add(e.id);
      const old = had.get(e.id);
      if (old === e) continue;
      if (!far && Math.hypot(e.x - p.x, e.y - p.y) > SYNC_NEAR) continue;
      if (!old) a += (a ? ',' : '') + this.json(e);
      else {
        const d = this.diff(old, e);
        if (d) s += (s ? ',' : '') + d;
      }
      had.set(e.id, e);
    }
    for (const id of [...had.keys()]) {
      if (ids.has(id)) continue;
      had.delete(id);
      g += (g ? ',' : '') + JSON.stringify(id);
    }
    if (!a && !s && !g) return '';
    const parts = [a && `"a":[${a}]`, s && `"s":[${s}]`, g && `"g":[${g}]`].filter(Boolean);
    return `,"${name}":{${parts.join(',')}}`;
  }

  send(): void {
    const game = this.game;
    const now = game.world.simTime;
    const far = ++this.n % SYNC_FAR_EVERY === 0;
    const entries: { s: Session; p: Player; zone: string | undefined; st: PlayerState }[] = [];
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (s.inWorld && p && s.ws.readyState === 1) entries.push({ s, p, zone: zoneOf(p), st: this.keep('p', publicState(p, game.towns.townOf(p.key)?.name ?? null, now)) });
    }
    if (entries.length) {
      const states = new Map<Monster, MonsterState>();
      const monster = (m: Monster): MonsterState => {
        let st = states.get(m);
        if (!st) states.set(m, (st = this.keep('m', monsterState(m, now))));
        return st;
      };
      const time = game.timeState();
      const gone: string[] = [];
      if (changes(this.time, time as unknown as Rec, gone) || gone.length) this.time = time as unknown as Rec;
      for (const e of entries) this.one(e.s, e.p, e.zone, entries, monster, time, far);
    }
    this.last = this.seen;
    this.seen = new Map();
  }

  private one(s: Session, p: Player, zone: string | undefined, all: { p: Player; zone: string | undefined; st: PlayerState }[], monster: (m: Monster) => MonsterState, time: TimeState, far: boolean): void {
    const game = this.game;
    game.story.check(p);
    if (s.lean && s.ws.bufferedAmount > BACKLOG_MAX) return;
    const players = all.filter((o) => o.p === p || (o.zone === zone && Math.hypot(o.p.x - p.x, o.p.y - p.y) <= VIEW_RANGE)).map((o) => o.st);
    const monsters = (zone === undefined ? game.monsters : game.dungeons.monstersOf(zone))?.within(p.x, p.y, VIEW_RANGE).map(monster) ?? [];
    const treasures = game.treasures.visibleTo(p);
    const notes = game.notes.visibleTo(p); // atlas (agent N)
    const npcs = game.npcs.ai.liveFor(p);
    const minions = game.minions.snapshot(zone, p.x, p.y, VIEW_RANGE);
    const me = game.selfStateFor(p);
    if (!s.lean) {
      game.send(s, { t: 'snap', time, players, monsters, me, ...(treasures.length ? { treasures } : {}), ...(notes.length ? { notes } : {}), ...(npcs.length ? { npcs } : {}), ...(minions.length ? { minions } : {}) } satisfies S2C);
      return;
    }
    let sync = this.syncs.get(s);
    let out = '{"t":"sd"';
    if (!sync) {
      this.syncs.set(s, (sync = { time: null, me: new Map(), p: new Map(), m: new Map(), u: new Map(), n: new Map(), tr: '[]', no: '[]' }));
      out += ',"f":1';
      far = true;
    }
    if (sync.time !== this.time) {
      const gone: string[] = [];
      const set = changes(sync.time ?? {}, this.time, gone);
      if (set) out += `,"time":{${set}}`;
      if (gone.length) out += `,"tx":${JSON.stringify(gone)}`;
      sync.time = this.time;
    }
    out += this.self(sync.me, me as unknown as Rec);
    out += this.list('p', sync.p, players, p, far);
    out += this.list('m', sync.m, monsters, p, far);
    out += this.list('u', sync.u, minions.map((u: MinionState) => this.keep('u', u)), p, far);
    out += this.list('n', sync.n, npcs.map((n: NpcLive) => this.keep('n', n)), p, far);
    const tr = JSON.stringify(treasures);
    if (tr !== sync.tr) out += `,"tr":${(sync.tr = tr)}`;
    const no = JSON.stringify(notes);
    if (no !== sync.no) out += `,"no":${(sync.no = no)}`;
    s.ws.send(out + '}');
  }

  private self(had: Map<string, string>, me: Rec): string {
    let set = '';
    for (const k in me) {
      const v = me[k];
      if (v === undefined) continue;
      const t = JSON.stringify(v);
      if (had.get(k) === t) continue;
      had.set(k, t);
      set += (set ? ',' : '') + JSON.stringify(k) + ':' + t;
    }
    const gone = [...had.keys()].filter((k) => me[k] === undefined);
    for (const k of gone) had.delete(k);
    return (set ? `,"me":{${set}}` : '') + (gone.length ? `,"mx":${JSON.stringify(gone)}` : '');
  }
}
