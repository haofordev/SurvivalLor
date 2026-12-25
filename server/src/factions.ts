/**
 * Reputation with the civilizations (2026-12-23; the rules are the header of shared/factions.ts). One FactionSystem per game
 * (`game.factions`):
 * - rep(p, f) reads, repAdd(p, f, n, source, opts) is the only way to change it: capped per source, faction and world day (REP_SOURCES),
 *   then a share goes to allies and rivals (REP_SPILL; a rival's share stops at SPILL_FLOOR: helping one people never shuts the gates of another, only taking sides against it does).
 * - price / buyMult / sellMult: every price an NPC asks (finalPrice: friendship, reputation; the haggler perk on goods).
 * - Hooks: quests.ts (turn-in, outlaw kills, zone bosses, lairs), settlementRaids.ts (defence), traders.ts, social.ts (gifts), npcAi.ts
 *   (fixture repairs), and the tribute to an envoy (C2S npcTribute) here.
 * - The gates of a capital: below 'neutral' the guards warn (GUARD_WARN_SEC), then lead the player out through the nearest gate; 'hostile'
 *   ones are attacked (npcAi.ts asks foeOf) but never killed: at GUARD_MERCY_HP the guards drag them out too. Envoys stand outside.
 * Saved in PlayerSave.rep (RepSave), lost with the character. Diplomacy between the factions: diplomacy.ts.
 */
import {
  FACTIONS,
  FACTION_ORDER,
  GUARD_WARN_SEC,
  ITEMS,
  OUTLAWS,
  RACES,
  RACE_PERKS,
  REP_MAX,
  REP_MIN,
  REP_SOURCES,
  REP_SPILL,
  countItem,
  factionOfZone,
  finalPrice,
  raceOf,
  relDiscount,
  relationOf,
  removeItem,
  repRank,
  sameLayer,
  startRep,
  zoneAt,
  type FactionId,
  type ItemId,
  type MonsterKind,
  type OutlawDef,
  type OutlawId,
  type RacePerkId,
  type RepRank,
  type RepSource,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { openPos } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import type { Npc, Settlement } from './npcAi';
import { findFreeSpot, type Player } from './players';

type Today = Partial<Record<FactionId, Partial<Record<RepSource, number>>>>;

/** Reputation of a character: values (missing = startRep for their race) and what each capped source gave on world day `day`. */
export interface PlayerRep {
  v: Partial<Record<FactionId, number>>;
  day: number;
  got: Today;
}
export type RepSave = PlayerRep;
export const newRep = (): PlayerRep => ({ v: {}, day: 0, got: {} });

/** The share a rival of the helped faction takes away never brings a player below this (the edge of "Trung lập"). */
export const SPILL_FLOOR = -100;
/** Coins traded with a faction's trader for one point. */
export const TRADE_COINS_PER_REP = 25;
/** Guards stop beating a hostile player at this hp fraction and lead them out. */
export const GUARD_MERCY_HP = 0.25;
/** One guard blow takes at most this fraction of max hp. */
export const GUARD_HIT_CAP = 0.12;
/** NPC prices never fall below this fraction of the base, every cut together (finalPrice). */
export const PRICE_FLOOR = 0.7;
/** A player led out is put this far beyond the gate. */
const OUT_DIST = 5;
const TICK_SEC = 0.5;

/** What an envoy asks for (one tribute = REP_SOURCES.tribute.each points): things the people lacks at home. */
export const TRIBUTES: Record<FactionId, { item: ItemId; count: number }> = {
  kingdom: { item: 'iron_ore', count: 12 },
  canopy: { item: 'herb', count: 15 },
  ironroot: { item: 'scrap_metal', count: 12 },
  stoneforge: { item: 'cooked_meat', count: 10 },
  marsh: { item: 'water', count: 12 },
  crimson: { item: 'berries', count: 40 },
  serpent: { item: 'venom_sac', count: 3 },
  dragonspine: { item: 'copper_ore', count: 12 },
  forsaken: { item: 'cloth', count: 12 },
  abyssal: { item: 'coin', count: 120 },
  atlantis: { item: 'wood', count: 60 },
  divine: { item: 'herb_tea', count: 4 },
};

const isFaction = (f: unknown): f is FactionId => typeof f === 'string' && Object.hasOwn(FACTIONS, f);
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clampRep = (n: number): number => Math.max(REP_MIN, Math.min(REP_MAX, Math.round(n * 100) / 100));

/** Saved reputation cleaned (missing or broken = the starting values). */
export function sanitizeRep(raw: unknown): PlayerRep {
  const out = newRep();
  const o = raw as Partial<RepSave> | undefined;
  if (!o || typeof o !== 'object') return out;
  for (const [f, n] of Object.entries(o.v ?? {})) if (isFaction(f) && isNum(n)) out.v[f] = clampRep(n);
  if (isNum(o.day)) out.day = o.day;
  for (const [f, by] of Object.entries(o.got ?? {})) {
    if (!isFaction(f)) continue;
    for (const [src, n] of Object.entries(by ?? {})) if (Object.hasOwn(REP_SOURCES, src) && isNum(n) && n > 0) (out.got[f] ??= {})[src as RepSource] = n;
  }
  return out;
}

/** Value of perk `id` for `p`: RACE_PERKS[id].v when it is their race's perk, else 0. */
export function perkOf(p: Pick<Player, 'look'>, id: RacePerkId): number {
  return RACES[raceOf(p.look)].perk === id ? RACE_PERKS[id].v : 0;
}

/** Outlaw groups that send this monster kind. */
const OUTLAWS_OF = new Map<MonsterKind, OutlawDef[]>();
for (const o of Object.values(OUTLAWS)) for (const k of o.kinds) OUTLAWS_OF.set(k, [...(OUTLAWS_OF.get(k) ?? []), o]);

/** What diplomacy.ts tells this system (optional: tests run without it). */
interface Diplomacy {
  outlawKilled?(id: OutlawId, p: Player): void;
  priceMult?(f: FactionId): number;
}
const diplomacyOf = (game: Game): Diplomacy | undefined => (game as { diplomacy?: Diplomacy }).diplomacy;

export interface RepOpts {
  /** Text of the change instead of REP_SOURCES[source].why. */
  why?: string;
  /** No share for allies and rivals. */
  raw?: boolean;
}

export class FactionSystem {
  private acc = 0;
  /** Players told to leave a settlement: which, and when the guards act (simTime). */
  private readonly warned = new WeakMap<Player, { loc: string; at: number }>();
  private readonly walls = new Map<string, number>();

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Reading

  rep(p: Player, f: FactionId): number {
    return p.rep.v[f] ?? startRep(f, raceOf(p.look));
  }

  rank(p: Player, f: FactionId): RepRank {
    return repRank(this.rep(p, f));
  }

  all(p: Player): Record<FactionId, number> {
    return Object.fromEntries(FACTION_ORDER.map((f) => [f, Math.round(this.rep(p, f))])) as Record<FactionId, number>;
  }

  private today(p: Player): Today {
    const { day } = this.game.world;
    if (p.rep.day !== day) {
      p.rep.day = day;
      p.rep.got = {};
    }
    return p.rep.got;
  }

  /** The faction holding a place: its location's, else its zone's; null in no man's land (fallen realm). */
  at(x: number, y: number, loc?: string | null): FactionId | null {
    const { world } = this.game;
    return (loc && world.atlas?.locationById.get(loc)?.faction) || factionOfZone(zoneAt(x, y, world.w, world.h));
  }

  /** The people an NPC answers to. */
  ofNpc(n: Pick<NpcSite, 'faction' | 'loc' | 'x' | 'y'>): FactionId | null {
    return n.faction ?? this.at(n.x, n.y, n.loc);
  }

  // ---------------------------------------------------------------- Changing

  /** Changes the reputation of `p` with `f` by `n` (undefined = REP_SOURCES[source].each; losses are not capped). Returns what `f` really took. */
  repAdd(p: Player, f: FactionId | null | undefined, n: number | undefined, source: RepSource, opts: RepOpts = {}): number {
    if (!f) return 0;
    const src = REP_SOURCES[source];
    n ??= src.each;
    if (n > 0 && src.day > 0) {
      const today = (this.today(p)[f] ??= {});
      n = Math.min(n, src.day - (today[source] ?? 0));
      if (n <= 0) return 0;
      today[source] = Math.round(((today[source] ?? 0) + n) * 100) / 100;
    }
    const got = this.shift(p, f, n);
    if (!opts.raw) {
      for (const o of FACTION_ORDER) {
        const rel = o === f ? 'neutral' : relationOf(f, o);
        if (rel === 'neutral') continue;
        let d = got * REP_SPILL[rel];
        if (d < 0) d = Math.min(0, Math.max(d, SPILL_FLOOR - this.rep(p, o)));
        this.shift(p, o, d);
      }
    }
    const s = this.game.sessionOf(p.key);
    if (s?.inWorld && got) this.sendFull(s, p, { f, n: Math.round(got * 10) / 10, why: opts.why ?? src.why });
    return got;
  }

  /** Test / admin helper: sets the value outright. */
  set(p: Player, f: FactionId, v: number): void {
    this.shift(p, f, v - this.rep(p, f));
    const s = this.game.sessionOf(p.key);
    if (s?.inWorld) this.sendFull(s, p);
  }

  private shift(p: Player, f: FactionId, n: number): number {
    const before = this.rep(p, f);
    const after = clampRep(before + n);
    if (after === before) return 0;
    p.rep.v[f] = after;
    const [a, b] = [repRank(before), repRank(after)];
    if (a !== b) {
      const s = this.game.sessionOf(p.key);
      const d = FACTIONS[f];
      if (s) {
        this.game.toast(s, `${d.icon} ${d.name}: ${b.icon} ${b.name}`, after < before ? 'error' : undefined);
        this.game.quests.sendList(s, p); // offers open with the rank
      }
      log(`${p.name} is now ${b.id} with ${f} (${after})`);
    }
    return after - before;
  }

  /** S2C rep: after every welcome and on change. */
  sendFull(s: Session, p: Player, change?: { f: FactionId; n: number; why: string }): void {
    this.game.send(s, { t: 'rep', rep: this.all(p), today: this.today(p), ...(change ? { change } : {}) });
  }

  // ---------------------------------------------------------------- Prices

  /** What an NPC asks `p` for a service of base price `cost` (0 stays free). */
  price(p: Player, n: NpcSite, cost: number): number {
    if (cost <= 0) return 0;
    const f = this.ofNpc(n);
    return finalPrice(cost, relDiscount(this.game.social.points(p, n.id)), f ? this.rep(p, f) : 0);
  }

  /** Multiplier on goods bought from trader `n`: the parts of finalPrice, the haggler perk, the talent and a truce, never below PRICE_FLOOR together. */
  buyMult(p: Player, n: NpcSite): number {
    const f = this.ofNpc(n);
    const rel = relDiscount(this.game.social.points(p, n.id));
    const people = f ? this.rank(p, f).price * (diplomacyOf(this.game)?.priceMult?.(f) ?? 1) : 1;
    return Math.max(PRICE_FLOOR, (1 - rel) * people * (1 - perkOf(p, 'haggler')) * p.eff.shopBuyMult);
  }

  /**
   * Multiplier on what trader `n` pays: people who distrust you pay less, trust never pays more. Nothing can be resold at a gain: the most
   * anybody gets is 0.5 × 1.3 (merchant talent) = 0.65 of the base, the least anybody pays is PRICE_FLOOR.
   */
  sellMult(p: Player, n: NpcSite): number {
    const f = this.ofNpc(n);
    return p.eff.shopSellMult * (f ? Math.min(1, 1 / this.rank(p, f).price) : 1);
  }

  // ---------------------------------------------------------------- Hooks

  /** A kill credited to `p`: outlaws. */
  onKill(p: Player, kind: MonsterKind): void {
    for (const o of OUTLAWS_OF.get(kind) ?? []) {
      this.repAdd(p, o.of, undefined, 'outlaw');
      diplomacyOf(this.game)?.outlawKilled?.(o.id, p);
    }
  }

  /** `coins` changed hands with a trader. */
  onTrade(p: Player, n: NpcSite, coins: number): void {
    this.repAdd(p, this.ofNpc(n), coins / TRADE_COINS_PER_REP, 'trade');
  }

  // ---------------------------------------------------------------- Envoys

  /** npcDialog.tribute of an envoy. */
  tributeOf(p: Player, n: NpcSite): { item: ItemId; count: number; points: number; why?: string } | undefined {
    const f = n.envoy ? this.ofNpc(n) : null;
    if (!f) return undefined;
    const { each, day } = REP_SOURCES.tribute;
    return { ...TRIBUTES[f], points: each, ...((this.today(p)[f]?.tribute ?? 0) >= day ? { why: 'Hôm nay đã nhận đủ cống phẩm, mai hãy quay lại' } : {}) };
  }

  /** C2S npcTribute. */
  handleTribute(s: Session, p: Player, m: Record<string, unknown>): void {
    const n = this.game.npcs.approach(s, p, m.npc, false);
    const t = n && this.tributeOf(p, n);
    if (!n || !t) return;
    const d = ITEMS[t.item];
    if (t.why) return this.game.toast(s, t.why, 'error');
    if (countItem(p.inv, t.item) < t.count) return this.game.toast(s, `Cần ${t.count} ${d.icon} ${d.name}`, 'error');
    removeItem(p.inv, t.item, t.count);
    const f = this.ofNpc(n)!;
    const got = this.repAdd(p, f, undefined, 'tribute');
    this.game.toast(s, `${FACTIONS[f].icon} ${n.name} đã nhận cống phẩm (−${t.count} ${d.icon}, danh tiếng +${Math.round(got)})`);
    log(`${p.name} paid tribute to ${f} (${t.count} ${t.item})`);
    this.game.npcs.refresh(s, p, n.id);
  }

  // ---------------------------------------------------------------- Gates

  /** Radius of the ground the guards keep: just inside the nearest gate. */
  private wall(set: Settlement): number {
    let r = this.walls.get(set.id);
    if (r === undefined) {
      const { gates, cx, cy } = set.plan;
      r = gates.length ? Math.max(4, Math.min(...gates.map((g) => Math.hypot(g.x - cx, g.y - cy))) - 1) : set.plan.r;
      this.walls.set(set.id, r);
    }
    return r;
  }

  /** `p` is inside the walls of `set`, or in a building there. */
  private inside(p: Player, set: Settlement): boolean {
    const at = openPos(p);
    const { cx, cy } = set.plan;
    return !!at && sameLayer(at.x, at.y, cx, cy) && Math.hypot(at.x - cx, at.y - cy) <= this.wall(set);
  }

  /** The hostile player guard `n` goes for (npcAi.ts): in the open inside the settlement, not beaten yet. */
  foeOf(n: Npc): Player | undefined {
    if (n.role !== 'guard' || n.room) return undefined;
    const f = this.ofNpc(n.places.site);
    if (!f) return undefined;
    let best: Player | undefined;
    let bd = Infinity;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || p.dungeon || p.guard || p.dead || p.hp <= p.eff.maxHp * GUARD_MERCY_HP) continue;
      if (this.rank(p, f).guards !== 'attack' || !this.inside(p, n.set)) continue;
      const d = Math.hypot(p.x - n.x, p.y - n.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /** Warns, leads out. */
  tick(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    const now = this.game.world.simTime;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || p.dead || p.guard) continue;
      const set = this.game.npcs.ai.settlements.find((o) => !o.hidden && o.plan.guarded && this.inside(p, o));
      const f = set && this.at(set.plan.cx, set.plan.cy, set.id);
      const rank = f ? this.rank(p, f) : null;
      // A capital keeps out everybody below neutral; other places only their enemies.
      if (!set || !f || !rank || rank.enter || (set.plan.loc.kind !== 'capital' && rank.guards !== 'attack')) {
        this.warned.delete(p);
        continue;
      }
      const w = this.warned.get(p);
      if (!w || w.loc !== set.id) {
        this.warned.set(p, { loc: set.id, at: now + GUARD_WARN_SEC });
        this.game.banner(
          s, 'blood', `${FACTIONS[f].icon} ${set.plan.loc.name} không chào đón bạn`,
          rank.guards === 'attack' ? 'Lính gác rút vũ khí: chạy ra cổng ngay!' : `Lính gác sẽ đưa bạn ra cổng sau ${GUARD_WARN_SEC} giây. Sứ giả ngoài cổng vẫn tiếp bạn.`,
        );
        continue;
      }
      const beaten = rank.guards === 'attack' && p.hp <= p.eff.maxHp * GUARD_MERCY_HP;
      // Enemies hiding in a house are led out like the others; in the open they fight or run.
      if (beaten || (now >= w.at && (rank.guards === 'escort' || p.dungeon))) this.leadOut(s, p, set);
    }
  }

  /** Puts `p` on the road outside the nearest gate: nobody is ever trapped inside. */
  private leadOut(s: Session, p: Player, set: Settlement): void {
    const { cx, cy, gates, r } = set.plan;
    const at = openPos(p);
    if (!at) return;
    const gate = [...gates].sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0] ?? { x: cx + r, y: cy };
    const d = Math.hypot(gate.x - cx, gate.y - cy) || 1;
    const k = (d + OUT_DIST) / d;
    const spot = findFreeSpot(this.game.world, cx + (gate.x - cx) * k, cy + (gate.y - cy) * k, 8) ?? findFreeSpot(this.game.world, gate.x, gate.y, 6);
    if (!spot) return;
    if (p.dungeon) {
      p.dungeon.backX = spot.x;
      p.dungeon.backY = spot.y;
      this.game.rooms.takeOut(p);
    } else {
      p.x = spot.x;
      p.y = spot.y;
      this.game.send(s, { t: 'correct', x: p.x, y: p.y });
    }
    p.lastPosAt = performance.now();
    this.warned.delete(p);
    this.game.toast(s, `🛡️ Lính gác đưa bạn ra khỏi ${set.plan.loc.name}. Gặp sứ giả ngoài cổng để hòa giải`, 'error');
    log(`${p.name} was led out of ${set.plan.loc.name}`);
  }
}
