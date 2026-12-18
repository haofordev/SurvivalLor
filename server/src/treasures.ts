/**
 * Hidden treasure chests (rương báu, v3). The server hides TREASURES[tier].count chests per tier:
 * common 8–25 tiles from a home, rare in the wilderness ≥ 25 from every home, epic 3–8 tiles from a nest
 * (at most one per nest). A player only learns of a chest within TREASURE_SEE_RANGE (snap.treasures).
 * Opening takes a TREASURE_OPEN_SEC channel that moving away, dying or taking damage cancels; the loot goes
 * into the inventory and the chest comes back elsewhere (same tier) after TREASURE_RESPAWN_SEC.
 */
import {
  INTERACT_RANGE,
  ITEMS,
  TREASURES,
  TREASURE_FREE_SLOTS,
  TREASURE_OPEN_SEC,
  TREASURE_RESPAWN_SEC,
  TREASURE_SEE_RANGE,
  Terrain,
  addItem,
  type ItemId,
  type TreasureDef,
  type TreasureState,
  type TreasureTier,
} from '../../shared/index';
import { rollBlueprintDrop } from './structures';
import { giveScrollDrop } from './scrollDrops';
import { talentCoins } from './talentHooks';
import type { Game, Session } from './game';
import { log } from './log';
import { minTileDist, tileDist, type Tile } from './mapgen';
import type { Player } from './players';
import { hasKey, idNumber, isInt, isNum, round2 } from './util';
import { giveXp } from './xp';

const TIERS: TreasureTier[] = ['common', 'rare', 'epic'];
/** Placement distances (tiles, tile center to tile center). */
const COMMON_MIN = 8;
const COMMON_MAX = 25;
const RARE_MIN_HOME = 25;
const EPIC_MIN = 3;
const EPIC_MAX = 8;
/** No two chests closer than this. */
const CHEST_MIN_APART = 6;
/** Chests keep this far from the boss lair tile. */
const LAIR_MIN = 6;
/** Chests keep this far from the map edge. */
const EDGE = 3;
/** A placed chest stays at least this many tiles outside every house fence. */
const FENCE_MARGIN = 1;
/** Seconds of open-world time between top-up / fence checks. */
const TOP_UP_EVERY = 10;
/** A respawn that found no spot tries again after this many seconds. */
const RETRY_SEC = 30;
/** Cancel when farther than this from the chest tile center while opening. */
const CANCEL_RANGE = INTERACT_RANGE + 0.5;

interface Chest {
  id: string;
  tier: TreasureTier;
  x: number;
  y: number;
}

interface Pending {
  tier: TreasureTier;
  /** simTime at which a new chest of this tier is hidden. */
  at: number;
}

interface Opening {
  key: string;
  id: string;
  /** simTime when the channel completes. */
  end: number;
}

export interface TreasuresSave {
  nextId: number;
  chests: Chest[];
  pending: Pending[];
}

export class TreasureSystem {
  private readonly chests = new Map<string, Chest>();
  /** Tile index -> chest. */
  private readonly byTile = new Map<number, Chest>();
  private pending: Pending[] = [];
  /** Running channels by player key. */
  private readonly openings = new Map<string, Opening>();
  private nextId = 1;
  private topUpAcc = 0;

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Persistence

  load(raw: unknown): void {
    const d = raw as Partial<TreasuresSave> | null | undefined;
    if (!d || typeof d !== 'object') return;
    const world = this.game.world;
    if (isInt(d.nextId) && d.nextId > 0) this.nextId = d.nextId;
    for (const c of Array.isArray(d.chests) ? (d.chests as unknown[]) : []) {
      const r = c as Partial<Chest> | null;
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^t\d+$/.test(r.id) || this.chests.has(r.id)) continue;
      if (!hasKey(TREASURES, r.tier) || !isInt(r.x) || !isInt(r.y) || !world.inBounds(r.x, r.y)) continue;
      if (world.terrainAt(r.x, r.y) === Terrain.Water || this.byTile.has(this.tileIndex(r.x, r.y))) continue;
      this.add({ id: r.id, tier: r.tier, x: r.x, y: r.y });
      this.nextId = Math.max(this.nextId, idNumber(r.id) + 1);
    }
    for (const p of Array.isArray(d.pending) ? (d.pending as unknown[]) : []) {
      const r = p as Partial<Pending> | null;
      if (r && typeof r === 'object' && hasKey(TREASURES, r.tier) && isNum(r.at)) this.pending.push({ tier: r.tier, at: r.at });
    }
  }

  toSave(): TreasuresSave {
    return {
      nextId: this.nextId,
      chests: [...this.chests.values()].map((c) => ({ ...c })),
      pending: this.pending.map((p) => ({ ...p })),
    };
  }

  /** Call once after loading or generating, when sites and nests exist: hides the missing chests. */
  setup(): void {
    this.topUp();
    const n = (tier: TreasureTier) => [...this.chests.values()].filter((c) => c.tier === tier).length;
    log(`Treasures: ${n('common')} common, ${n('rare')} rare, ${n('epic')} epic hidden (${this.pending.length} waiting to respawn)`);
  }

  // ---------------------------------------------------------------- Queries

  /** A chest stands on this tile (no node may regrow / be added there). */
  occupies(tx: number, ty: number): boolean {
    return this.byTile.has(this.tileIndex(tx, ty));
  }

  /** Chests within TREASURE_SEE_RANGE (+ treasure_sense talent, eff.treasureRange) of the player: the only way chests ever reach a client. */
  visibleTo(p: Player): TreasureState[] {
    const out: TreasureState[] = [];
    const range = TREASURE_SEE_RANGE + p.eff.treasureRange;
    for (const c of this.chests.values()) {
      if (Math.hypot(p.x - (c.x + 0.5), p.y - (c.y + 0.5)) <= range) out.push({ id: c.id, x: c.x, y: c.y, tier: c.tier });
    }
    return out;
  }

  // ---------------------------------------------------------------- Opening

  /** C2S treasureOpen {id}. */
  handleOpen(s: Session, p: Player, m: Record<string, unknown>): void {
    const game = this.game;
    const id = m.id;
    if (typeof id !== 'string') return;
    if (p.dead) return;
    const c = this.chests.get(id);
    if (!c) {
      game.toast(s, 'Rương này không còn ở đây', 'error');
      return;
    }
    const cur = this.openings.get(p.key);
    if (cur?.id === id) return; // already opening this one
    if (this.distTo(p, c) > INTERACT_RANGE) {
      game.toast(s, 'Hãy lại gần rương hơn', 'error');
      return;
    }
    const free = p.inv.filter((slot) => !slot).length;
    if (free < TREASURE_FREE_SLOTS) {
      game.toast(s, `Cần ít nhất ${TREASURE_FREE_SLOTS} ô trống trong túi đồ để mở rương`, 'error');
      return;
    }
    for (const o of this.openings.values()) {
      if (o.id === id && o.key !== p.key) {
        game.toast(s, 'Có người khác đang mở rương này', 'error');
        return;
      }
    }
    if (cur) this.cancel(cur, null);
    // Round B: quick_hands talent (eff.treasureOpenMult).
    const dur = Math.round(TREASURE_OPEN_SEC * p.eff.treasureOpenMult * 100) / 100;
    this.openings.set(p.key, { key: p.key, id, end: game.world.simTime + dur });
    game.send(s, { t: 'opening', id, dur });
  }

  /** Hook: the player took damage (monster / boss). Cancels their opening. */
  onPlayerDamaged(p: Player): void {
    const o = this.openings.get(p.key);
    if (o) this.cancel(o, 'bạn bị tấn công');
  }

  private distTo(p: Player, c: Chest): number {
    return Math.hypot(p.x - (c.x + 0.5), p.y - (c.y + 0.5));
  }

  /** Ends a channel without loot. reason null = silent (only the bar is cleared). */
  private cancel(o: Opening, reason: string | null): void {
    this.openings.delete(o.key);
    const s = this.game.sessionOf(o.key);
    if (!s) return;
    this.game.send(s, { t: 'opening', id: o.id, dur: 0 });
    if (reason) this.game.toast(s, `Mở rương bị gián đoạn: ${reason}`, 'error');
  }

  private updateOpenings(): void {
    const game = this.game;
    const now = game.world.simTime;
    for (const o of [...this.openings.values()]) {
      const s = game.sessionOf(o.key);
      const p = game.players.get(o.key);
      if (!s || !s.inWorld || !p || s.player !== p) {
        this.openings.delete(o.key);
        continue;
      }
      const c = this.chests.get(o.id);
      if (p.dungeon) this.cancel(o, null); // went down into a dungeon
      else if (!c) this.cancel(o, 'rương đã biến mất');
      else if (p.dead) this.cancel(o, 'bạn đã gục ngã');
      else if (this.distTo(p, c) > CANCEL_RANGE) this.cancel(o, 'bạn đã đi quá xa rương');
      else if (now >= o.end) this.complete(o, s, p, c);
    }
  }

  private complete(o: Opening, s: Session, p: Player, c: Chest): void {
    const game = this.game;
    const def = TREASURES[c.tier];
    const loot = rollLoot(def);
    // Round B: coin_finder talent (talentCoins).
    const coins = loot.get('coin');
    if (coins) loot.set('coin', Math.max(1, talentCoins(p, coins)));
    // Everything must fit (the free slots may have filled up during the channel).
    const copy = p.inv.map((slot) => (slot ? { ...slot } : null));
    for (const [item, qty] of loot) {
      if (addItem(copy, item, qty) > 0) {
        this.cancel(o, `túi đồ không đủ chỗ (cần ${TREASURE_FREE_SLOTS} ô trống)`);
        return;
      }
    }
    // Survival 2026-12-18: a chance of one blueprint item of the tier's pool (BLUEPRINT_DROP); only if it fits too.
    const bp = rollBlueprintDrop(c.tier);
    if (bp && addItem(copy, bp, 1) === 0) loot.set(bp, (loot.get(bp) ?? 0) + 1);
    for (const [item, qty] of loot) addItem(p.inv, item, qty);
    this.openings.delete(o.key);
    this.remove(c);
    this.pending.push({ tier: c.tier, at: game.world.simTime + TREASURE_RESPAWN_SEC });

    game.send(s, { t: 'opening', id: c.id, dur: 0 });
    const short = [...loot].map(([item, qty]) => `+${qty} ${ITEMS[item].icon}`);
    game.send(s, { t: 'fx', kind: 'text', x: round2(c.x + 0.5), y: round2(c.y + 0.5), text: `${short.join(' ')} · +${def.xp} XP` });
    const long = [...loot].map(([item, qty]) => `${qty} ${ITEMS[item].icon} ${ITEMS[item].name}`);
    game.toast(s, `${def.icon} ${def.name}: ${long.join(', ')} (+${def.xp} XP)`);
    if (def.announce) game.systemChat(`💰 ${p.display} đã tìm thấy ${def.name}!`);
    log(`${p.name} opened ${def.name} ${c.id} at ${c.x},${c.y}: ${[...loot].map(([item, qty]) => `${qty} ${item}`).join(', ')}`);
    giveXp(game, p, def.xp);
    // Skill scrolls / fragments (scrollDrops.ts): iron and relic chests only.
    if (c.tier !== 'common') giveScrollDrop(game, p, 'treasure');
    game.story.onTreasure(p);
  }

  // ---------------------------------------------------------------- Tick

  /** Every tick while the world is open: channels, respawns, periodic top-up. */
  update(dt: number): void {
    this.updateOpenings();
    const now = this.game.world.simTime;
    if (this.pending.some((p) => p.at <= now)) {
      const due = this.pending.filter((p) => p.at <= now);
      this.pending = this.pending.filter((p) => p.at > now);
      const ctx = this.placeContext();
      for (const p of due) {
        if (!this.place(p.tier, ctx)) this.pending.push({ tier: p.tier, at: now + RETRY_SEC });
      }
    }
    this.topUpAcc += dt;
    if (this.topUpAcc >= TOP_UP_EVERY) {
      this.topUpAcc = 0;
      this.topUp();
    }
  }

  /** Target count per tier (epic: one per nest at most). */
  private target(tier: TreasureTier): number {
    const n = TREASURES[tier].count;
    return tier === 'epic' ? Math.min(n, this.game.nests.list().length) : n;
  }

  /**
   * Hides chests until each tier has its target (live + waiting to respawn), and moves chests that a house
   * fence has grown over (upgrades) to a new spot.
   */
  private topUp(): void {
    const ctx = this.placeContext();
    const opening = new Set([...this.openings.values()].map((o) => o.id));
    for (const c of [...this.chests.values()]) {
      if (opening.has(c.id) || !this.game.houses.nearAnyHouse(c.x + 0.5, c.y + 0.5, 0)) continue;
      this.remove(c);
      if (!this.place(c.tier, ctx)) this.pending.push({ tier: c.tier, at: this.game.world.simTime + RETRY_SEC });
    }
    for (const tier of TIERS) {
      let have = this.pending.filter((p) => p.tier === tier).length;
      for (const c of this.chests.values()) if (c.tier === tier) have++;
      for (let i = have; i < this.target(tier); i++) if (!this.place(tier, ctx)) break;
    }
  }

  // ---------------------------------------------------------------- Placement

  private placeContext(): PlaceContext {
    const game = this.game;
    const sites: Tile[] = game.sites.list().map((s) => ({ x: s.x, y: s.y }));
    const homes = [...sites];
    for (const b of game.houses.all()) if (minTileDist(b.x, b.y, sites) > 1) homes.push({ x: b.x, y: b.y });
    const regrow = new Set(game.world.regrow.map((r) => this.tileIndex(r.x, r.y)));
    return { homes, nests: game.nests.list().map((n) => ({ x: n.x, y: n.y })), regrow };
  }

  /** Hides one chest of `tier`; false if no valid spot was found. */
  private place(tier: TreasureTier, ctx: PlaceContext): boolean {
    const spot = tier === 'common' ? this.commonSpot(ctx) : tier === 'rare' ? this.rareSpot(ctx) : this.epicSpot(ctx);
    if (!spot) return false;
    this.add({ id: `t${this.nextId++}`, tier, x: spot.x, y: spot.y });
    return true;
  }

  /** On land, nothing on it, outside every fence, away from other chests, the lair and the edge. */
  private spotOk(x: number, y: number, ctx: PlaceContext): boolean {
    const world = this.game.world;
    if (x < EDGE || y < EDGE || x >= world.w - EDGE || y >= world.h - EDGE) return false;
    if (world.terrainAt(x, y) === Terrain.Water || world.nodeObjAt(x, y) || world.buildingObjAt(x, y)) return false;
    if (ctx.regrow.has(this.tileIndex(x, y)) || this.byTile.has(this.tileIndex(x, y))) return false;
    if (tileDist(x, y, world.lair.x, world.lair.y) < LAIR_MIN) return false;
    if (this.game.houses.nearAnyHouse(x + 0.5, y + 0.5, FENCE_MARGIN)) return false;
    for (const c of this.chests.values()) if (tileDist(x, y, c.x, c.y) < CHEST_MIN_APART) return false;
    return true;
  }

  /** A random spot at distance lo..hi from `center` (tile), or null. */
  private ringSpot(center: Tile, lo: number, hi: number, ctx: PlaceContext, extra: (x: number, y: number) => boolean, tries = 80): Tile | null {
    for (let k = 0; k < tries; k++) {
      const ang = Math.random() * Math.PI * 2;
      const d = lo + Math.random() * (hi - lo);
      const x = Math.floor(center.x + 0.5 + Math.cos(ang) * d);
      const y = Math.floor(center.y + 0.5 + Math.sin(ang) * d);
      const cd = tileDist(x, y, center.x, center.y);
      if (cd < lo || cd > hi) continue;
      if (extra(x, y) && this.spotOk(x, y, ctx)) return { x, y };
    }
    return null;
  }

  /** common: COMMON_MIN..COMMON_MAX from a home, spread evenly over the homes. */
  private commonSpot(ctx: PlaceContext): Tile | null {
    const homes = ctx.homes
      .map((h) => {
        let n = 0;
        for (const c of this.chests.values()) if (c.tier === 'common' && tileDist(c.x, c.y, h.x, h.y) <= COMMON_MAX) n++;
        return { h, n, r: Math.random() };
      })
      .sort((a, b) => a.n - b.n || a.r - b.r);
    for (const { h } of homes) {
      const spot = this.ringSpot(h, COMMON_MIN, COMMON_MAX, ctx, (x, y) => minTileDist(x, y, ctx.homes) >= COMMON_MIN);
      if (spot) return spot;
    }
    return null;
  }

  /** rare: wilderness, ≥ RARE_MIN_HOME from every home; best of a few candidates (spread out). */
  private rareSpot(ctx: PlaceContext): Tile | null {
    const world = this.game.world;
    const rares = [...this.chests.values()].filter((c) => c.tier === 'rare');
    let best: Tile | null = null;
    let bestD = -1;
    let found = 0;
    for (let k = 0; k < 4000 && found < 25; k++) {
      const x = EDGE + Math.floor(Math.random() * (world.w - 2 * EDGE));
      const y = EDGE + Math.floor(Math.random() * (world.h - 2 * EDGE));
      if (minTileDist(x, y, ctx.homes) < RARE_MIN_HOME || !this.spotOk(x, y, ctx)) continue;
      found++;
      const d = Math.min(minTileDist(x, y, rares), 200) + Math.random();
      if (d > bestD) {
        bestD = d;
        best = { x, y };
      }
    }
    return best;
  }

  /** epic: EPIC_MIN..EPIC_MAX from a nest that has no epic chest yet. */
  private epicSpot(ctx: PlaceContext): Tile | null {
    const epics = [...this.chests.values()].filter((c) => c.tier === 'epic');
    const free = ctx.nests.filter((n) => !epics.some((c) => tileDist(c.x, c.y, n.x, n.y) <= EPIC_MAX));
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }
    for (const n of free) {
      const spot = this.ringSpot(n, EPIC_MIN, EPIC_MAX, ctx, () => true, 120);
      if (spot) return spot;
    }
    return null;
  }

  private add(c: Chest): void {
    this.chests.set(c.id, c);
    this.byTile.set(this.tileIndex(c.x, c.y), c);
  }

  private remove(c: Chest): void {
    this.chests.delete(c.id);
    if (this.byTile.get(this.tileIndex(c.x, c.y)) === c) this.byTile.delete(this.tileIndex(c.x, c.y));
  }

  private tileIndex(x: number, y: number): number {
    return y * this.game.world.w + x;
  }
}

interface PlaceContext {
  /** Every home site plus every house not on a site (tiles). */
  homes: Tile[];
  nests: Tile[];
  /** Tile indices with a node waiting to regrow. */
  regrow: Set<number>;
}

/**
 * `rolls` random picks from the loot table; each pays out with its `chance` (missing = always) a uniform
 * quantity in min..max; the same item adds up. Never empty (re-rolled, then the first entry).
 */
export function rollLoot(def: TreasureDef, rand: () => number = Math.random): Map<ItemId, number> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const out = new Map<ItemId, number>();
    for (let r = 0; r < def.rolls; r++) {
      const e = def.loot[Math.floor(rand() * def.loot.length)];
      if (e.chance !== undefined && rand() >= e.chance) continue;
      const qty = e.min + Math.floor(rand() * (e.max - e.min + 1));
      out.set(e.item, (out.get(e.item) ?? 0) + qty);
    }
    if (out.size) return out;
  }
  const e = def.loot[0];
  return new Map([[e.item, e.min]]);
}
