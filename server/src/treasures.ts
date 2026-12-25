/**
 * Random chests (atlas 2026-12-18, shared/atlas.ts RANDOM CHESTS): the LOW-grade loot source. For each of the
 * TREASURES kinds (common, supply, cache, medical, food, tools, industrial, police, water) the server keeps
 * TREASURES[kind].count chests (at most the pool size) at spots of that kind's pool, chosen by mapgen
 * (game.world.atlas.chestSpots[kind]). A spot is free when it is walkable, has no node, building or other chest, and is
 * more than NO_BUILD_NEAR_ENTRANCE tiles from every lair entrance. Spots with `site` are inside that building: seen and opened
 * only there (x, y are tiles of its room).
 *
 * A player only learns of a chest within TREASURE_SEE_RANGE (+ treasure_sense talent; snap.treasures). Opening takes
 * a TREASURE_OPEN_SEC channel (quick_hands talent) that moving away, dying or taking damage cancels and needs
 * TREASURE_FREE_SLOTS free slots; the whole loot must fit or the channel is cancelled and nothing is lost. The opened
 * chest comes back TREASURE_RESPAWN_SEC later at a RANDOM free spot of its pool, never the same spot while another is
 * free (no camping).
 *
 * Loot (rollChestLoot): TREASURES[kind].loot (RANDOM_CHEST_BANNED items never), gear / weapons with a rarity of at
 * most RANDOM_CHEST_MAX_RARITY, a skill scroll with TreasureDef.scrollChance (× scroll_seeker) of a tier at most
 * RANDOM_CHEST_MAX_TIER, fragments (SCROLL_DROPS.treasure), an evolution scroll (EVO_SCROLL_DROPS.treasure; the tiers capped
 * likewise), a tier-1 blueprint with TreasureDef.blueprintChance.
 */
import {
  dropEqTier,
  eqId,
  eqOf,
  homeLevel,
  lootLevel,
  rewardMult,
  EVO_SCROLL_DROPS,
  DROP_RARITY_WEIGHTS,
  INTERACT_RANGE,
  ITEMS,
  NO_BUILD_NEAR_ENTRANCE,
  RANDOM_CHEST_BANNED,
  RANDOM_CHEST_MAX_RARITY,
  RANDOM_CHEST_MAX_TIER,
  SCROLL_DROPS,
  TREASURES,
  MAP_H,
  TREASURE_FREE_SLOTS,
  TREASURE_OPEN_SEC,
  TREASURE_RESPAWN_SEC,
  TREASURE_SEE_RANGE,
  addItem,
  applyRoll,
  blueprintItem,
  blueprintsOfTiers,
  hasRarity,
  pathStage,
  rollEvoScroll,
  pickScrollSkill,
  rollTier,
  skillScrollItem,
  tierIndex,
  tileBlocked,
  type ClassId,
  type ItemId,
  type Slot,
  type TierWeights,
  type TreasureDef,
  type TreasureState,
  type TreasureTier,
} from '../../shared/index';
import type { Atlas, SpotTile } from './atlasTypes';
import { outdoorSpot, spotRoom } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import { classesOf } from './scrollDrops';
import { talentCoins } from './talentHooks';
import { hasKey, idNumber, isInt, isNum, putSlot, round2 } from './util';
import { giveXp } from './xp';
import { levelExtras, placeLevelAt } from './worldLevel';

/** Seconds of open-world time between top-up checks. */
const TOP_UP_EVERY = 10;
/** A respawn that found no free spot tries again after this many seconds. */
const RETRY_SEC = 30;
/** Cancel when farther than this from the chest tile center while opening. */
const CANCEL_RANGE = INTERACT_RANGE + 0.5;

interface Chest {
  id: string;
  tier: TreasureTier;
  x: number;
  y: number;
  /** Inside this site building. */
  site?: string;
}

interface Pending {
  tier: TreasureTier;
  /** simTime at which a new chest of this kind appears. */
  at: number;
  /** Spot of the opened chest (not reused while another spot of the pool is free). */
  fx?: number;
  fy?: number;
  fs?: string;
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

/** Rarity weights of chest gear: DROP_RARITY_WEIGHTS.treasure with everything above RANDOM_CHEST_MAX_RARITY removed. */
export const CHEST_RARITY_WEIGHTS: number[] = DROP_RARITY_WEIGHTS.treasure.map((w, r) => (r <= RANDOM_CHEST_MAX_RARITY ? w : 0));

/** Tier weights with every tier above RANDOM_CHEST_MAX_TIER removed (an empty result keeps the lowest tier). */
export function capTiers(w: TierWeights): TierWeights {
  const out: TierWeights = {};
  for (const [t, v] of Object.entries(w) as [keyof TierWeights, number][]) if (tierIndex(t) <= tierIndex(RANDOM_CHEST_MAX_TIER) && v > 0) out[t] = v;
  return Object.keys(out).length ? out : { F: 1 };
}

/** Who opens the chest, for the loot roll (classes lean scroll picks, talents). */
export interface ChestOpener {
  cls: ClassId | null;
  classes: readonly ClassId[];
  /** Class stage reached (pathStage; evolution scroll picks). */
  stage?: number;
  scrollChanceMult: number;
  coins: (qty: number) => number;
  /** Player level and place level of the chest (worldLevel.ts; missing = low-level loot as in the table). */
  level?: number;
  place?: number;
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

/** The whole loot of one chest, capped (see the file comment). Gear / weapons come one slot each with their roll. */
export function rollChestLoot(def: TreasureDef, who: ChestOpener, rand: () => number = Math.random): Slot[] {
  const out: Slot[] = [];
  const banned = new Set<ItemId>(RANDOM_CHEST_BANNED);
  for (const [item, qty0] of rollLoot(def, rand)) {
    if (banned.has(item)) continue;
    const qty = item === 'coin' ? Math.max(1, who.coins(qty0)) : qty0;
    if (hasRarity(item)) for (let i = 0; i < qty; i++) out.push(applyRoll({ item: chestTier(item, who, rand), qty: 1 }, CHEST_RARITY_WEIGHTS, who.cls, rand));
    else out.push({ item, qty });
  }
  const rule = SCROLL_DROPS.treasure;
  if (rand() < def.scrollChance * who.scrollChanceMult) {
    const skill = pickScrollSkill(rollTier(capTiers(rule.tiers), rand), who.classes, rand);
    if (skill) out.push({ item: skillScrollItem(skill), qty: 1 });
  }
  if (rand() < rule.fragChance) {
    const [a, b] = rule.fragments;
    out.push({ item: 'skill_fragment', qty: a + Math.floor(rand() * (b - a + 1)) });
  }
  if (rand() < EVO_SCROLL_DROPS.treasure.chance) {
    out.push({ item: rollEvoScroll('treasure', who.stage ?? 0, rand), qty: 1 });
  }
  if (rand() < def.blueprintChance) {
    const ids = blueprintsOfTiers([1]);
    if (ids.length) out.push({ item: blueprintItem(ids[Math.min(ids.length - 1, Math.floor(rand() * ids.length))]), qty: 1 });
  }
  out.push(...levelExtras({ level: who.level ?? 1 }, null, { source: 'chest', level: who.place ?? 1 }, rand));
  return out.filter((s) => !banned.has(s.item));
}

/** Equipment of the table raised to the tier of the chest's place and the player's level (never lowered). */
function chestTier(item: ItemId, who: ChestOpener, rand: () => number): ItemId {
  const e = eqOf(item);
  if (!e || !who.level || !who.place) return item;
  const t = dropEqTier(lootLevel(who.place, who.level), false, rand);
  return t > e.tier ? eqId(e.base, t) : item;
}

function putLoot(inv: (Slot | null)[], s: Slot): boolean {
  if (s.rar || s.aff || s.lvl) return putSlot(inv, { ...s });
  return addItem(inv, s.item, s.qty) === 0;
}

const spotKey = (t: SpotTile): string => `${t.site ?? ''}:${t.x},${t.y}`;

export class TreasureSystem {
  private readonly chests = new Map<string, Chest>();
  /** spotKey -> chest. */
  private readonly byTile = new Map<string, Chest>();
  private pending: Pending[] = [];
  /** Running channels by player key. */
  private readonly openings = new Map<string, Opening>();
  private nextId = 1;
  private topUpAcc = 0;

  constructor(private readonly game: Game) {}

  private get atlas(): Atlas | undefined {
    return (this.game.world as unknown as { atlas?: Atlas }).atlas;
  }

  /** Spot pool of a kind (atlas.chestSpots). */
  pool(tier: TreasureTier): SpotTile[] {
    return this.atlas?.chestSpots?.[tier] ?? [];
  }

  // ---------------------------------------------------------------- Persistence

  load(raw: unknown): void {
    const d = raw as Partial<TreasuresSave> | null | undefined;
    if (!d || typeof d !== 'object') return;
    const world = this.game.world;
    if (isInt(d.nextId) && d.nextId > 0) this.nextId = d.nextId;
    for (const c of Array.isArray(d.chests) ? (d.chests as unknown[]) : []) {
      const r = c as Partial<Chest> | null;
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^t\d+$/.test(r.id) || this.chests.has(r.id)) continue;
      if (!hasKey(TREASURES, r.tier) || !isInt(r.x) || !isInt(r.y)) continue;
      const spot: SpotTile = { x: r.x, y: r.y, ...(r.site ? { site: r.site } : {}) };
      if (this.byTile.has(spotKey(spot))) continue;
      if (spot.site ? !this.pool(r.tier).some((t) => spotKey(t) === spotKey(spot)) : !world.inBounds(r.x, r.y) || tileBlocked(world, r.x, r.y, false)) continue;
      this.add({ id: r.id, tier: r.tier, ...spot });
      this.nextId = Math.max(this.nextId, idNumber(r.id) + 1);
    }
    for (const p of Array.isArray(d.pending) ? (d.pending as unknown[]) : []) {
      const r = p as Partial<Pending> | null;
      if (!r || typeof r !== 'object' || !hasKey(TREASURES, r.tier) || !isNum(r.at)) continue;
      const e: Pending = { tier: r.tier, at: r.at };
      if (isInt(r.fx) && isInt(r.fy)) {
        e.fx = r.fx;
        e.fy = r.fy;
        if (typeof r.fs === 'string') e.fs = r.fs;
      }
      this.pending.push(e);
    }
  }

  toSave(): TreasuresSave {
    return {
      nextId: this.nextId,
      chests: [...this.chests.values()].map((c) => ({ ...c })),
      pending: this.pending.map((p) => ({ ...p })),
    };
  }

  /** Call once after loading or generating: places the missing chests. */
  setup(): void {
    this.topUp();
    const counts = (Object.keys(TREASURES) as TreasureTier[]).map((t) => `${[...this.chests.values()].filter((c) => c.tier === t).length} ${t}`);
    log(`Treasures: ${counts.join(', ')} (${this.pending.length} waiting to respawn)`);
  }

  // ---------------------------------------------------------------- Queries

  /** A chest stands on this open-world tile (no node may regrow / be added there, nothing built). */
  occupies(tx: number, ty: number): boolean {
    return this.byTile.has(spotKey({ x: tx, y: ty }));
  }

  /** Chests within TREASURE_SEE_RANGE (+ treasure_sense talent, eff.treasureRange) of the player on the same map: the only way chests ever reach a client. */
  visibleTo(p: Player): TreasureState[] {
    const out: TreasureState[] = [];
    const range = TREASURE_SEE_RANGE + p.eff.treasureRange;
    for (const c of this.chests.values()) {
      if (this.distTo(p, c) <= range) out.push({ id: c.id, x: c.x, y: c.y, tier: c.tier });
    }
    return out;
  }

  /** Every live chest (tests, admin). */
  list(): Readonly<Chest>[] {
    return [...this.chests.values()];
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

  /** Infinity on another map. */
  private distTo(p: Player, c: Chest): number {
    if (p.dungeon?.id !== spotRoom(c)) return Infinity;
    return Math.hypot(p.x - (c.x + 0.5), p.y - (c.y + 0.5));
  }

  /** The player starts something else (attack, dodge, gather). */
  interrupt(p: Player): void {
    const o = this.openings.get(p.key);
    if (o) this.cancel(o, null);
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
      if (!c) this.cancel(o, 'rương đã biến mất');
      else if (p.dungeon?.id !== spotRoom(c)) this.cancel(o, null); // went through a door, into a dungeon / lair
      else if (p.dead) this.cancel(o, 'bạn đã gục ngã');
      else if (this.distTo(p, c) > CANCEL_RANGE) this.cancel(o, 'bạn đã đi quá xa rương');
      else if (now >= o.end) this.complete(o, s, p, c);
    }
  }

  private complete(o: Opening, s: Session, p: Player, c: Chest): void {
    const game = this.game;
    const def = TREASURES[c.tier];
    const at = outdoorSpot(game.world.atlas, c);
    const place = Math.max(homeLevel(game.world.day, false), placeLevelAt(game, at.x + 0.5, at.y + 0.5));
    const xp = Math.round(def.xp * rewardMult(p.level, place));
    const loot = rollChestLoot(def, {
      level: p.level,
      place,
      cls: p.cls ?? null,
      classes: classesOf(p),
      stage: pathStage(p.line, p.asc),
      scrollChanceMult: p.eff.scrollChanceMult ?? 1,
      coins: (q) => talentCoins(p, q),
    });
    // Everything must fit (the free slots may have filled up during the channel); nothing is lost otherwise.
    const copy = p.inv.map((slot) => (slot ? { ...slot } : null));
    if (!loot.every((sl) => putLoot(copy, sl))) {
      this.cancel(o, `túi đồ không đủ chỗ (cần ${TREASURE_FREE_SLOTS} ô trống)`);
      return;
    }
    for (const sl of loot) putLoot(p.inv, sl);
    this.openings.delete(o.key);
    this.remove(c);
    this.pending.push({ tier: c.tier, at: game.world.simTime + TREASURE_RESPAWN_SEC, fx: c.x, fy: c.y, ...(c.site ? { fs: c.site } : {}) });

    game.send(s, { t: 'opening', id: c.id, dur: 0 });
    const short = loot.map((sl) => `+${sl.qty} ${ITEMS[sl.item].icon}`);
    game.send(s, { t: 'fx', kind: 'text', x: round2(c.x + 0.5), y: round2(c.y + 0.5), text: `${short.join(' ')} · +${xp} XP` });
    const long = loot.map((sl) => `${sl.qty} ${ITEMS[sl.item].icon} ${ITEMS[sl.item].name}`);
    game.toast(s, `${def.icon} ${def.name}: ${long.join(', ')} (+${xp} XP)`);
    if (def.announce) game.systemChat(`💰 ${p.display} đã tìm thấy ${def.name}!`);
    log(`${p.name} opened ${def.name} ${c.id} at ${at.x},${at.y}${c.site ? ` (in ${c.site})` : ''}: ${loot.map((sl) => `${sl.qty} ${sl.item}${sl.rar ? `(r${sl.rar})` : ''}`).join(', ')}`);
    giveXp(game, p, xp);
    game.story.onTreasure(p);
    game.gods.deed(p, 'chest');
  }

  // ---------------------------------------------------------------- Tick

  /** Every tick while the world is open: channels, respawns, periodic top-up. */
  update(dt: number): void {
    this.updateOpenings();
    const now = this.game.world.simTime;
    if (this.pending.some((p) => p.at <= now)) {
      const due = this.pending.filter((p) => p.at <= now);
      this.pending = this.pending.filter((p) => p.at > now);
      for (const p of due) {
        if (!this.place(p.tier, p.fx !== undefined && p.fy !== undefined ? { x: p.fx, y: p.fy, site: p.fs } : undefined)) {
          this.pending.push({ ...p, at: now + RETRY_SEC });
        }
      }
    }
    this.topUpAcc += dt;
    if (this.topUpAcc >= TOP_UP_EVERY) {
      this.topUpAcc = 0;
      this.topUp();
    }
  }

  /** Target count of a kind: TreasureDef.count for the surface, as many per spot in the other layers, at most the pool size. */
  target(tier: TreasureTier): number {
    const pool = this.pool(tier);
    const top = pool.reduce((n, t) => n + (t.y < MAP_H ? 1 : 0), 0);
    return Math.min(top ? Math.round((TREASURES[tier].count * pool.length) / top) : TREASURES[tier].count, pool.length);
  }

  /** Places chests until each kind has its target (live + waiting to respawn). */
  private topUp(): void {
    for (const tier of Object.keys(TREASURES) as TreasureTier[]) {
      let have = this.pending.filter((p) => p.tier === tier).length;
      for (const c of this.chests.values()) if (c.tier === tier) have++;
      for (let i = have; i < this.target(tier); i++) if (!this.place(tier)) break;
    }
  }

  // ---------------------------------------------------------------- Placement

  /** Free spot: no chest; outdoors also walkable, no node / building, not within NO_BUILD_NEAR_ENTRANCE of a lair entrance. */
  spotFree(t: SpotTile): boolean {
    const world = this.game.world;
    if (this.byTile.has(spotKey(t))) return false;
    if (t.site) return true;
    const { x, y } = t;
    if (!world.inBounds(x, y) || tileBlocked(world, x, y, false) || world.nodeObjAt(x, y) || world.buildingObjAt(x, y)) return false;
    for (const l of this.atlas?.lairs ?? []) if (Math.hypot(l.x - x, l.y - y) <= NO_BUILD_NEAR_ENTRANCE) return false;
    return true;
  }

  /** Places one chest of `tier` at a random free spot of its pool, avoiding `not` while another spot is free. */
  private place(tier: TreasureTier, not?: SpotTile): boolean {
    const free = this.pool(tier).filter((t) => this.spotFree(t));
    if (!free.length) return false;
    const others = not ? free.filter((t) => spotKey(t) !== spotKey(not)) : free;
    const list = others.length ? others : free;
    const spot = list[Math.floor(Math.random() * list.length)];
    this.add({ id: `t${this.nextId++}`, tier, x: spot.x, y: spot.y, ...(spot.site ? { site: spot.site } : {}) });
    return true;
  }

  private add(c: Chest): void {
    this.chests.set(c.id, c);
    this.byTile.set(spotKey(c), c);
  }

  private remove(c: Chest): void {
    this.chests.delete(c.id);
    if (this.byTile.get(spotKey(c)) === c) this.byTile.delete(spotKey(c));
  }
}
