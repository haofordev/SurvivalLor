/**
 * Relations between the civilizations (rules: header of shared/factions.ts, docs/GAME_RULES.md §35). Every pair of rivals has a tension
 * 0..100, saved with the world: it drifts a little every world day and moves with lost and protected caravans (caravans.ts), quests
 * (quests.ts), killed outlaws and skirmishes (skirmish.ts). At 0 the pair makes a truce for TRUCE_DAYS (cheaper goods, travellers and
 * caravans between them), at 100 a border skirmish starts as soon as somebody online could reach it.
 *
 * This file owns the tension and is the one door for the rest of the server: the people of caravans and patrols (ids "cv…" / "sk…", see
 * bodies.ts) answer npcTalk / npcService / npcHelp here, monsters.ts asks monsterTick for the outlaws, npcs.ts and npcAi.ts ask for what a
 * player sees. NPCs staying in another city: travellers.ts.
 *
 * Cost: with nothing going on a tick is a few comparisons; the pairs are looked at once a second; routes are searched in slices.
 */
import {
  FACTIONS,
  FACTION_ORDER,
  NPC_TALK_RANGE,
  OUTLAWS,
  VIEW_RANGE,
  pairKey,
  relationOf,
  zoneAt,
  type FactionId,
  type Landmark,
  type NpcLive,
  type NpcState,
  type OutlawId,
  type S2C,
  type TensionView,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { LIVE_RANGE, bodyLive, bodyState, countOutlaws, helpBody, hurtBody, outlawTick, standing, type Band, type Body } from './bodies';
import { CaravanSystem } from './caravans';
import type { Game, Session } from './game';
import type { Monster } from './monsters';
import type { Player } from './players';
import { RouteFinder } from './routes';
import { SkirmishSystem } from './skirmish';
import { TravellerSystem } from './travellers';

/** Start value of a pair: from, span (by hash of the pair). */
const START: [number, number] = [30, 31];
/** Drift per world day. */
const DRIFT: [number, number] = [-2, 10];
export const TENSE = 70;
export const TRUCE_DAYS = 3;
export const AFTER_TRUCE = 25;
const TRUCE_PRICE = 0.92;
/** Nobody could reach the skirmish for this many days: the patrols go home. */
const STALE_DAYS = 1;
export const AFTER_STALE = 60;
const OUTLAW_KILL = -0.5;
/** S2C tension at most this often. */
const SEND_SEC = 10;
/** Tiles of a route search per tick (routes.ts). */
const ROUTE_BUDGET = 5000;
const TALK_SLACK = 0.5;

export interface Pair {
  key: string;
  a: FactionId;
  b: FactionId;
  v: number;
  /** World day (with fraction) the truce ends. */
  truceEnd?: number;
  /** World day (with fraction) it reached 100. */
  hotSince?: number;
  why?: string;
}
interface DiplomacySave {
  v: 1;
  pairs: Record<string, { v: number; truce?: number; why?: string }>;
  away: unknown;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class DiplomacySystem {
  readonly pairs = new Map<string, Pair>();
  readonly routes: RouteFinder;
  readonly caravans: CaravanSystem;
  readonly skirmish: SkirmishSystem;
  readonly travellers: TravellerSystem;
  /** Tests: false = nothing starts or drifts by itself. */
  auto = true;
  rand: () => number = Math.random;
  private day: number;
  private acc = 0;
  private dirty = false;
  private nextSend = 0;

  constructor(readonly game: Game) {
    this.day = game.world.day;
    this.routes = new RouteFinder(game.world);
    this.caravans = new CaravanSystem(game, this);
    this.skirmish = new SkirmishSystem(game, this);
    this.travellers = new TravellerSystem(game, this);
    FACTION_ORDER.forEach((x, i) => {
      for (const y of FACTION_ORDER.slice(i + 1)) {
        if (relationOf(x, y) !== 'rival') continue;
        const key = pairKey(x, y);
        const [a, b] = key.split('|') as [FactionId, FactionId];
        this.pairs.set(key, { key, a, b, v: START[0] + (hash(key) % START[1]) });
      }
    });
  }

  // ---------------------------------------------------------------- Save

  load(raw: unknown): void {
    const d = raw as Partial<DiplomacySave> | undefined;
    this.day = this.game.world.day;
    if (!d || typeof d !== 'object') return;
    for (const [key, q] of Object.entries(d.pairs ?? {})) {
      const p = this.pairs.get(key);
      if (!p || !q || typeof q.v !== 'number' || !Number.isFinite(q.v)) continue;
      p.v = Math.max(0, Math.min(100, q.v));
      if (typeof q.why === 'string') p.why = q.why.slice(0, 80);
      if (typeof q.truce === 'number' && Number.isFinite(q.truce)) p.truceEnd = Math.min(q.truce, this.when + TRUCE_DAYS);
      if (p.v >= 100) p.hotSince = this.when;
    }
    this.travellers.load(d.away);
  }

  toSave(): DiplomacySave {
    const r = (n: number) => Math.round(n * 100) / 100;
    return {
      v: 1,
      pairs: Object.fromEntries([...this.pairs.values()].map((p) => [p.key, { v: r(p.v), ...(p.truceEnd !== undefined ? { truce: r(p.truceEnd) } : {}), ...(p.why ? { why: p.why } : {}) }])),
      away: this.travellers.toSave(),
    };
  }

  // ---------------------------------------------------------------- Tension

  /** World day with its fraction. */
  get when(): number {
    return this.game.world.day + this.game.world.t;
  }

  tensionOf(pair: string): number | null {
    return this.pairs.get(pair)?.v ?? null;
  }

  truce(pair: string): boolean {
    return this.pairs.get(pair)?.truceEnd !== undefined;
  }

  /** Different peoples that let each other's caravans and travellers in. */
  open(a: FactionId, b: FactionId): boolean {
    return a !== b && (relationOf(a, b) !== 'rival' || this.truce(pairKey(a, b)));
  }

  /** Multiplier on the goods of a people's traders. */
  priceMult(f: FactionId): number {
    for (const p of this.pairs.values()) if (p.truceEnd !== undefined && (p.a === f || p.b === f)) return TRUCE_PRICE;
    return 1;
  }

  /** Moves the tension of a pair (unknown, in a truce or fighting right now = nothing happens). */
  move(pair: string, by: number, why: string): void {
    const p = this.pairs.get(pair);
    if (!p || p.truceEnd !== undefined || !Number.isFinite(by) || !by || this.skirmish.pair === pair) return;
    this.put(p, p.v + by, why);
  }

  /** Sets the tension after a skirmish. */
  settle(pair: string, v: number, why: string): void {
    const p = this.pairs.get(pair);
    if (p) this.put(p, v, why);
  }

  private put(p: Pair, to: number, why: string): void {
    const was = p.v;
    p.v = Math.max(0, Math.min(100, to));
    if (why) p.why = why;
    this.dirty = true;
    const names = this.names(p);
    p.hotSince = p.v >= 100 ? p.hotSince ?? this.when : undefined;
    if (p.v <= 0) {
      p.truceEnd = this.when + TRUCE_DAYS;
      this.game.systemChat(`🕊️ ${names} đình chiến ${TRUCE_DAYS} ngày: hàng của thương nhân hai bên rẻ hơn ${Math.round((1 - TRUCE_PRICE) * 100)}%.`);
    } else if (was < TENSE && p.v >= TENSE && p.v < 100) this.game.systemChat(`⚠️ Biên giới ${names} đang căng thẳng.`);
  }

  names(p: { a: FactionId; b: FactionId }): string {
    return `${FACTIONS[p.a].icon} ${FACTIONS[p.a].name} và ${FACTIONS[p.b].icon} ${FACTIONS[p.b].name}`;
  }

  /** A player killed an outlaw: the people it broke from get on a little better with their rivals. */
  outlawKilled(id: OutlawId, _p: Player): void {
    const f = OUTLAWS[id]?.of;
    if (!f) return;
    for (const p of this.pairs.values()) if (p.a === f || p.b === f) this.move(p.key, OUTLAW_KILL, `${OUTLAWS[id].name} bị dẹp`);
  }

  views(): TensionView[] {
    return [...this.pairs.values()].map((p) => {
      const fight = this.skirmish.pair === p.key;
      const state = p.truceEnd !== undefined ? 'truce' : fight ? 'skirmish' : p.v >= TENSE ? 'tense' : 'calm';
      const sec = p.truceEnd !== undefined ? Math.max(0, (p.truceEnd - this.when) * this.game.cycleSeconds) : fight ? this.skirmish.left : undefined;
      return { a: p.a, b: p.b, v: Math.round(p.v), state, ...(sec !== undefined ? { sec: Math.round(sec) } : {}), ...(p.why ? { why: p.why } : {}) };
    });
  }

  sendTo(s: Session): void {
    this.game.send(s, { t: 'tension', pairs: this.views() });
  }

  /** What clients know changed (a skirmish began). */
  touch(): void {
    this.dirty = true;
  }

  // ---------------------------------------------------------------- Tick

  update(dt: number): void {
    if (this.routes.busy) this.routes.tick(ROUTE_BUDGET);
    this.caravans.update(dt);
    this.skirmish.update(dt);
    this.acc += dt;
    if (this.acc < 1) return;
    this.acc = 0;
    this.travellers.update();
    if (this.game.world.day !== this.day) {
      const days = Math.min(3, Math.max(0, this.game.world.day - this.day));
      this.day = this.game.world.day;
      if (this.auto) for (let i = 0; i < days; i++) for (const p of this.pairs.values()) this.move(p.key, DRIFT[0] + this.rand() * (DRIFT[1] - DRIFT[0]), '');
    }
    for (const p of this.pairs.values()) {
      if (p.truceEnd !== undefined && this.when >= p.truceEnd) {
        p.truceEnd = undefined;
        this.put(p, AFTER_TRUCE, 'hết hạn đình chiến');
        this.game.systemChat(`📯 Hết hạn đình chiến giữa ${this.names(p)}.`);
      }
      if (p.v < 100 || this.skirmish.pair === p.key) continue;
      p.hotSince ??= this.when;
      if (this.when - p.hotSince > STALE_DAYS) this.put(p, AFTER_STALE, 'hai bên rút quân');
      else if (this.auto) this.skirmish.tryStart(p);
    }
    const now = this.game.world.simTime;
    if (!this.dirty || now < this.nextSend) return;
    this.dirty = false;
    this.nextSend = now + SEND_SEC;
    for (const s of this.game.sessions.values()) if (s.inWorld) this.sendTo(s);
  }

  // ---------------------------------------------------------------- People on the way

  private *bands(): Generator<Band> {
    for (const c of this.caravans.active) yield c.band;
    if (this.skirmish.fight) yield this.skirmish.fight.band;
  }

  private find(id: unknown): { band: Band; b: Body } | null {
    if (typeof id !== 'string' || !/^(cv|sk)\d/.test(id)) return null;
    for (const band of this.bands()) {
      const b = band.bodies.find((q) => q.id === id);
      if (b) return { band, b };
    }
    return null;
  }

  /** An atlas NPC that stays in another city now. */
  away(npcId: string): { loc: string; until: number } | null {
    return this.travellers.away(npcId);
  }

  site(id: string): NpcSite | undefined {
    return this.find(id)?.b.site;
  }

  private *near(p: Player, r: number): Generator<Body> {
    for (const band of this.bands()) {
      if (!band.live) continue;
      for (const b of band.bodies) if (Math.hypot(b.x - p.x, b.y - p.y) <= r && this.game.layers.sees(p, b)) yield b;
    }
  }

  /** NpcState of the people near an outdoor player. */
  npcViews(p: Player): NpcState[] {
    return this.idle ? [] : [...this.near(p, LIVE_RANGE + 5)].map(bodyState);
  }

  liveFor(p: Player): NpcLive[] {
    return this.idle ? [] : [...this.near(p, VIEW_RANGE)].map(bodyLive);
  }

  private get idle(): boolean {
    return !this.caravans.active.length && !this.skirmish.fight;
  }

  /** The body a message names, if near enough and able to talk; toasts why not. Undefined = not one of ours. */
  private meet(s: Session, p: Player, id: unknown): { band: Band; b: Body } | null | undefined {
    if (typeof id !== 'string' || !/^(cv|sk)\d/.test(id)) return undefined;
    const f = this.find(id);
    if (!f || p.dead || p.dungeon) return null;
    if (Math.hypot(p.x - f.b.x, p.y - f.b.y) > NPC_TALK_RANGE + TALK_SLACK) {
      this.game.toast(s, 'Lại gần hơn để nói chuyện', 'error');
      return null;
    }
    if (standing(f.b)) return f;
    this.game.toast(s, `${f.b.site.name} đang gục ngã: lại gần cứu bằng băng gạc hoặc thuốc`, 'error');
    return null;
  }

  /** C2S npcTalk: true = it was one of the people here. */
  talk(s: Session, p: Player, id: unknown): boolean {
    const f = this.meet(s, p, id);
    if (f) this.answer(s, p, f.band, f.b);
    return f !== undefined;
  }

  service(s: Session, p: Player, id: unknown, service: unknown): boolean {
    const f = this.meet(s, p, id);
    if (f && service === 'side' && this.skirmish.side(s, p, f.b.side)) this.answer(s, p, f.band, f.b);
    return f !== undefined;
  }

  help(s: Session, p: Player, id: unknown): boolean {
    if (typeof id !== 'string' || !/^(cv|sk)\d/.test(id)) return false;
    const f = this.find(id);
    if (f && helpBody(this.game, s, p, f.b)) this.caravans.helped(f.band, p);
    return true;
  }

  private answer(s: Session, p: Player, band: Band, b: Body): void {
    const said = this.caravans.talk(band, b, p) ?? this.skirmish.talk(b, p);
    if (!said) return;
    const { world, factions } = this.game;
    const { id, name, role, look, race, g, ages, loc } = b.site;
    const msg: Extract<S2C, { t: 'npcDialog' }> = {
      t: 'npcDialog', npc: id, name, role, look, text: said.text, mood: said.mood, ...(race ? { race } : {}), ...(g ? { g } : {}), ...(ages ? { ages } : {}),
      faction: b.side, rep: Math.round(factions.rep(p, b.side)), title: said.title, quests: [], services: said.services,
      social: { npc: id, name, role, look, loc, locName: '', zone: zoneAt(b.x, b.y, world.w, world.h), points: 0, dates: 0, tastes: {}, last: world.day },
      actions: { topics: [], gift: { ok: false, why: 'Đang bận việc' } },
    };
    this.game.send(s, msg);
  }

  // ---------------------------------------------------------------- Monsters

  /** monsters.ts updateOne: an outlaw of a caravan ambush or a skirmish. True = handled here. */
  monsterTick(m: Monster, dt: number, players: Player[]): boolean {
    if (this.idle) return false;
    for (const band of this.bands()) {
      if (!band.mobs.has(m)) continue;
      if (band.live) return outlawTick(this.game, band, m, dt, players);
      m.ai = 'idle';
      return true;
    }
    return false;
  }

  /** The blow of an outlaw on one of the people (npcAi.ts windupLands). */
  windupLands(m: Monster, id: string, reach: number, share: number): void {
    const f = this.find(id);
    if (f && Math.hypot(f.b.x - m.x, f.b.y - m.y) <= reach) hurtBody(this.game, f.band, f.b, share);
  }

  /** Players who did at least `share` of the outlaws' hp (party members together count as one, like events.ts). */
  fighters(band: Band, share: number): Player[] {
    countOutlaws(this.game, band);
    const dealt = new Map(band.damage);
    for (const m of band.mobs) for (const [k, d] of m.hurtBy ?? []) dealt.set(k, (dealt.get(k) ?? 0) + d);
    if (!(band.mobHp > 0) || !dealt.size) return [];
    return this.game.party.shares(dealt, share * band.mobHp, undefined, band.x, band.y).flatMap((k) => this.game.players.get(k) ?? []);
  }

  landmarks(): Landmark[] {
    return [...this.caravans.landmarks(), ...this.skirmish.landmarks()];
  }
}
