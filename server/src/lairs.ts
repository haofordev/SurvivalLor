/**
 * Monster lairs (atlas 2026-12-18; rules in the LAIRS section of shared/atlas.ts). Replaces the old nests: no
 * overworld guards, no daily respawn. The lairs themselves (position, theme, objective, danger, seed) come from the
 * atlas (game.world.atlas.lairs, deterministic from the seed); this module keeps what changes at runtime and saves it
 * as a world extra: status (active / cleared), the eligible and claimed account keys, and the deepest floor reached in
 * a cleared lair's dungeon.
 *
 * - The inside of an active lair and the dungeon of a cleared one run in dungeons.ts (zones, AI, floors).
 * - Clearing (dungeons.ts calls onCleared, exactly once per instance; status flips before anything else, so two kills
 *   in one tick or an admin clear at the same time cannot clear or reward twice): status 'cleared', banner to everyone
 *   inside, system chat, quests hook, S2C lair to the players who know it, the permanent dungeon gate landmark.
 * - Eligible = dealt ≥ LAIR_REWARD_MIN_SHARE of all damage done to the objective targets and the boss of the instance,
 *   or was inside at the moment of clearing and had hit anything there (admin clearLair: the admin too).
 * - Claims (C2S lairClaim at the entrance): once per eligible account. The reward is rolled, then it must fit in the
 *   bag as a whole: if it does not, NOTHING is given or lost and the claim stays open ("Cần N ô trống"), so a full bag
 *   never eats a lair reward. Claims are saved.
 */
import {
  lairLevel,
  lairLevelAt,
  rewardMult,
  MASTERY_XP,
  DUNGEON_FLOORS,
  INTERACT_RANGE,
  ITEMS,
  LAIR_REWARD_MIN_SHARE,
  LAIR_THEMES,
  RARITIES,
  SKILLS,
  TIERS,
  addItem,
  blueprintItem,
  blueprintsOfTiers,
  hasRarity,
  lairDungeonRank,
  lairReward,
  pathStage,
  rollEvoScroll,
  pickScrollSkill,
  rollTier,
  skillOfScroll,
  skillScrollItem,
  slotRarity,
  tierIndex,
  tileBlocked,
  type ItemId,
  type LairState,
  type LairStatus,
  type Landmark,
  type Slot,
} from '../../shared/index';
import type { Atlas, LairSite } from './atlasTypes';
import type { LairRun } from './dungeons';
import type { Game, Session } from './game';
import { log } from './log';
import type { Monster } from './monsters';
import type { Player } from './players';
import { ANNOUNCE_TIER, classesOf, giveEssence } from './scrollDrops';
import { talentCoins } from './talentHooks';
import { isInt, putSlot, round2 } from './util';
import { giveXp } from './xp';
import { giveMastery } from './mastery';
import { trialAdd } from './trial';
import { levelEquipment, levelExtras } from './worldLevel';

interface LairRec {
  status: LairStatus;
  eligible: Set<string>;
  claimed: Set<string>;
  /** Deepest floor reached in its dungeon (cleared lairs). */
  reached: number;
}

export interface LairsSave {
  v: 1;
  lairs: Record<string, { status: LairStatus; eligible: string[]; claimed: string[]; reached: number }>;
}

/** What lairs.ts needs from N's systems (optional until they exist). */
interface ExploreLike {
  knowsLair(p: Player, lairId: string): boolean;
}
interface QuestsLike {
  onLairCleared(lairId: string, eligibleKeys: string[]): void;
}

const KEY_RE = /^[a-z0-9_]{1,32}$/;
const ID_RE = /^lr\d+$/;
/** The permanent gate may stand this far from the entrance (lairEnter / dungeonEnter accept either tile). */
const GATE_OFFSETS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]];

/** Rolled reward of one claim (rollLairClaim). */
export interface LairClaimRoll {
  coins: number;
  xp: number;
  essence: number;
  /** Items in bag order (coins included); gear and weapons as rolled slots. */
  slots: Slot[];
}

/** Rarity weights of a lair's equipment piece by danger; its tier follows the lair's level and the player's (worldLevel.ts). */
export function lairGear(danger: number): 'dungeon_boss' | 'boss' | 'final_boss' {
  return danger <= 2 ? 'dungeon_boss' : danger <= 4 ? 'boss' : 'final_boss';
}

/**
 * Rolls one claim: lairReward(danger) (coins with the coin_finder talent, XP, essence, relics, a skill scroll
 * (scrollTiers, chance × scroll_seeker), an evolution scroll (rollEvoScroll 'nest_boss'), a blueprint
 * (blueprintTiers), an equipment piece (lairGear), a smithing plan and rare materials (worldLevel.ts); coins and XP × rewardMult) + LAIR_THEMES.extra, and the story lair's lab_keycard unless `hasKeycard`.
 */
export function rollLairClaim(site: LairSite, p: Player, hasKeycard: boolean, rand: () => number = Math.random, lairLv?: number): LairClaimRoll {
  const r = lairReward(site.danger);
  const level = lairLv ?? lairLevel(site.danger); // rework phase 5: lairLevelAt (zone of the lair) from the server
  const k = rewardMult(p.level, level);
  const slots: Slot[] = [];
  const add = (item: ItemId, qty: number) => {
    if (qty > 0) slots.push({ item, qty });
  };
  const coins = talentCoins(p, Math.round(r.coins * k));
  add('coin', coins);
  add('relic', r.relics);
  const classes = classesOf(p);
  if (rand() < r.scrollChance * (p.eff.scrollChanceMult ?? 1)) {
    const skill = pickScrollSkill(rollTier(r.scrollTiers, rand), classes, rand);
    if (skill) add(skillScrollItem(skill), 1);
  }
  if (rand() < r.evoScrollChance) {
    add(rollEvoScroll('nest_boss', pathStage(p.line, p.asc), rand), 1);
  }
  if (rand() < r.blueprintChance) {
    const ids = blueprintsOfTiers(r.blueprintTiers);
    if (ids.length) add(blueprintItem(ids[Math.min(ids.length - 1, Math.floor(rand() * ids.length))]), 1);
  }
  if (rand() < r.gearChance) {
    slots.push(levelEquipment(p, level, lairGear(site.danger), false, rand));
  }
  slots.push(...levelExtras(p, { from: 'lair', danger: site.danger }, { source: 'lair', danger: site.danger, level }, rand));
  for (const e of LAIR_THEMES[site.theme].extra) {
    if (e.chance !== undefined && !(rand() < e.chance)) continue;
    add(e.item, e.min + Math.floor(rand() * (e.max - e.min + 1)));
  }
  if (site.story && !hasKeycard) add('lab_keycard', 1);
  return { coins, xp: Math.round(r.xp * k), essence: r.essence, slots };
}

/** Puts a rolled slot into an inventory; leftover count (0 = all in). */
function putRolled(inv: (Slot | null)[], s: Slot): number {
  if (s.rar || s.aff || s.lvl || hasRarity(s.item)) return putSlot(inv, { ...s }) ? 0 : s.qty;
  return addItem(inv, s.item, s.qty);
}

export class LairSystem {
  private readonly recs = new Map<string, LairRec>();
  private readonly dirty = new Set<string>();
  private readonly gateTiles = new Map<string, { x: number; y: number }>();
  /** Saved entries for ids the atlas did not have yet when loaded (applied once it does). */
  private pending: LairsSave['lairs'] | null = null;

  constructor(private readonly game: Game) {}

  private get atlas(): Atlas | undefined {
    return (this.game.world as unknown as { atlas?: Atlas }).atlas;
  }

  sites(): LairSite[] {
    return this.atlas?.lairs ?? [];
  }

  site(id: string): LairSite | undefined {
    return this.sites().find((l) => l.id === id);
  }

  private rec(id: string): LairRec {
    this.applyPending();
    let r = this.recs.get(id);
    if (!r) {
      r = { status: 'active', eligible: new Set(), claimed: new Set(), reached: 0 };
      this.recs.set(id, r);
    }
    return r;
  }

  // ---------------------------------------------------------------- Persistence

  load(raw: unknown): void {
    const d = raw as Partial<LairsSave> | null | undefined;
    if (!d || typeof d !== 'object' || !d.lairs || typeof d.lairs !== 'object') return;
    this.pending = d.lairs as LairsSave['lairs'];
    this.applyPending();
  }

  /** Validates saved entries against the atlas (unknown ids dropped, claimed ⊆ eligible, active lairs reset). */
  private applyPending(): void {
    const raw = this.pending;
    if (!raw || !this.atlas) return;
    this.pending = null;
    const ids = new Set(this.sites().map((l) => l.id));
    let n = 0;
    for (const [id, e] of Object.entries(raw)) {
      if (!ID_RE.test(id) || !ids.has(id) || !e || typeof e !== 'object') continue;
      if (e.status !== 'cleared') continue; // an active lair has nothing worth keeping (instances are never saved)
      const keys = (v: unknown) => new Set((Array.isArray(v) ? v : []).filter((k): k is string => typeof k === 'string' && KEY_RE.test(k)));
      const eligible = keys(e.eligible);
      const claimed = new Set([...keys(e.claimed)].filter((k) => eligible.has(k)));
      const reached = isInt(e.reached) ? Math.max(0, Math.min(DUNGEON_FLOORS, e.reached)) : 0;
      this.recs.set(id, { status: 'cleared', eligible, claimed, reached });
      n++;
    }
    log(`Lairs: ${n} cleared lair(s) loaded`);
  }

  toSave(): LairsSave {
    this.applyPending();
    const lairs: LairsSave['lairs'] = { ...(this.pending ?? {}) };
    for (const [id, r] of this.recs) {
      if (r.status !== 'cleared') continue;
      lairs[id] = { status: r.status, eligible: [...r.eligible], claimed: [...r.claimed], reached: r.reached };
    }
    return { v: 1, lairs };
  }

  // ---------------------------------------------------------------- Queries

  isCleared(id: string): boolean {
    return this.recs.get(id)?.status === 'cleared' || (this.applyPending(), this.recs.get(id)?.status === 'cleared');
  }

  /** Lairs whose reward this account is eligible for (claimed or not). */
  eligibleCount(key: string): number {
    this.applyPending();
    let n = 0;
    for (const r of this.recs.values()) if (r.eligible.has(key)) n++;
    return n;
  }

  /** Deepest floor reached in a cleared lair's dungeon. */
  reached(id: string): number {
    return this.recs.get(id)?.reached ?? 0;
  }

  setReached(id: string, n: number): void {
    const r = this.rec(id);
    if (n > r.reached) {
      r.reached = Math.min(DUNGEON_FLOORS, n);
      this.markDirty(id);
    }
  }

  /** Whether p knows the lair (explore.ts: own ∪ town ∪ start-known); everyone while explore is missing. */
  knows(p: Player, id: string): boolean {
    const ex = (this.game as unknown as { explore?: ExploreLike }).explore;
    return ex ? ex.knowsLair(p, id) : true;
  }

  view(id: string, p: Player | null): LairState | null {
    const site = this.site(id);
    if (!site) return null;
    const r = this.rec(id);
    const cleared = r.status === 'cleared';
    const theme = LAIR_THEMES[site.theme];
    const v: LairState = {
      id: site.id,
      loc: site.loc,
      name: site.name,
      theme: site.theme,
      x: site.x,
      y: site.y,
      danger: site.danger,
      objective: site.objective,
      status: r.status,
      hidden: site.hidden,
      dungeon: cleared ? `dg_${site.id}` : null,
      inside: this.game.dungeons.insideOf(cleared ? `dg_${site.id}` : `li_${site.id}`),
    };
    if (cleared) v.dungeonName = theme.dungeon;
    else {
      const lt = this.game.dungeons.lairLeft(site.id);
      if (lt) {
        v.left = lt.left;
        v.total = lt.total;
      }
    }
    if (p) {
      const elig = r.eligible.has(p.key);
      const claimed = r.claimed.has(p.key);
      if (elig && !claimed) v.claimable = true;
      if (claimed) v.claimed = true;
    }
    return v;
  }

  /** Known lairs of p, with p's claim flags. */
  viewsFor(p: Player): LairState[] {
    const out: LairState[] = [];
    for (const site of this.sites()) {
      if (!this.knows(p, site.id)) continue;
      const v = this.view(site.id, p);
      if (v) out.push(v);
    }
    return out;
  }

  /** Tile of the permanent dungeon gate of a lair: a walkable tile next to the entrance (else the entrance). */
  gateTile(site: LairSite): { x: number; y: number } {
    const have = this.gateTiles.get(site.id);
    if (have) return have;
    const w = this.game.world;
    let t = { x: site.x, y: site.y };
    for (const [dx, dy] of GATE_OFFSETS) {
      const x = site.x + dx;
      const y = site.y + dy;
      if (x < 1 || y < 1 || x >= w.w - 1 || y >= w.h - 1) continue;
      if (tileBlocked(w, x, y, false)) continue;
      t = { x, y };
      break;
    }
    this.gateTiles.set(site.id, t);
    return t;
  }

  gateLandmark(site: LairSite): Landmark {
    const t = this.gateTile(site);
    return {
      id: `dg_${site.id}`,
      kind: 'dungeon',
      name: LAIR_THEMES[site.theme].dungeon,
      x: t.x,
      y: t.y,
      active: true,
      permanent: true,
      lair: site.id,
      rank: lairDungeonRank(site.danger),
      reached: this.reached(site.id),
      inside: this.game.dungeons.insideOf(`dg_${site.id}`),
    };
  }

  /** Permanent gates of cleared lairs (only those p knows when p is given). */
  dungeonGateLandmarks(p?: Player): Landmark[] {
    const out: Landmark[] = [];
    for (const site of this.sites()) {
      if (!this.isCleared(site.id) || (p && !this.knows(p, site.id))) continue;
      out.push(this.gateLandmark(site));
    }
    return out;
  }

  // ---------------------------------------------------------------- Pushes

  /** Something of this lair changed: S2C lair (and the gate) go out at the end of the tick. */
  markDirty(id: string): void {
    this.dirty.add(id);
  }

  /** Per tick: flushes the changed lairs to every online player who knows them. */
  update(_dt: number): void {
    if (!this.dirty.size) return;
    const ids = [...this.dirty];
    this.dirty.clear();
    const game = this.game;
    for (const id of ids) {
      const site = this.site(id);
      if (!site) continue;
      const cleared = this.isCleared(id);
      const lm = cleared ? this.gateLandmark(site) : null;
      for (const s of game.sessions.values()) {
        const p = s.player;
        if (!s.inWorld || !p || !this.knows(p, id)) continue;
        const v = this.view(id, p);
        if (v) game.send(s, { t: 'lair', lair: v });
        if (lm && !p.dungeon) game.send(s, { t: 'landmark', lm });
      }
    }
  }

  // ---------------------------------------------------------------- Combat hooks (combat.ts)

  /** A player hit a monster (inside a lair instance: eligibility bookkeeping). */
  recordDamage(m: Monster, key: string, amount: number): void {
    this.game.dungeons.recordLairHit(m, key, amount);
  }

  /** Damage taken multiplier of m (lair totems shield the lair's other monsters, LAIR_TOTEM_SHIELD each). */
  damageTakenMult(m: Monster): number {
    return this.game.dungeons.damageTakenMult(m);
  }

  // ---------------------------------------------------------------- Clearing

  /**
   * dungeons.ts: the instance of `site` was just cleared (called once per instance). `inside` = accounts inside right
   * now; extraEligible = the admin of clearLair.
   */
  onCleared(site: LairSite, run: LairRun, inside: string[], extraEligible?: string): void {
    const r = this.rec(site.id);
    if (r.status === 'cleared') return; // guard: never twice
    r.status = 'cleared';
    const game = this.game;
    const total = [...run.damage.values()].reduce((a, b) => a + b, 0);
    const eligible = new Set<string>();
    if (total > 0) for (const [key, dealt] of run.damage) if (dealt >= LAIR_REWARD_MIN_SHARE * total) eligible.add(key);
    if (run.at) for (const key of game.party.shares(run.damage, LAIR_REWARD_MIN_SHARE * total, run.at.zone, run.at.x, run.at.y)) if (total > 0) eligible.add(key);
    for (const key of inside) if (run.hitters.has(key)) eligible.add(key);
    if (extraEligible) eligible.add(extraEligible);
    for (const k of eligible) {
      r.eligible.add(k);
      const q = game.players.get(k);
      if (!q) continue;
      giveMastery(game, q, MASTERY_XP.boss); // class mastery and trial: lair contribution (awakening.ts)
      trialAdd(game, q, 'lair');
      game.gods.onBoss(q);
    }
    const theme = LAIR_THEMES[site.theme];
    for (const key of inside) {
      const s = game.sessionOf(key);
      if (s && s.inWorld) game.banner(s, 'victory', '🔥 Ổ quái đã bị dọn sạch', theme.reveal);
    }
    const names = [...eligible].map((k) => game.players.get(k)?.display ?? k);
    game.systemChat(`🔥 ${site.name} đã bị dọn sạch${names.length ? ` bởi ${names.join(', ')}` : ''}! ${theme.icon} ${theme.dungeon} đã mở.`);
    (game as unknown as { quests?: QuestsLike }).quests?.onLairCleared(site.id, [...eligible]);
    game.party.quests.onLairCleared([...eligible], site.danger);
    this.markDirty(site.id);
    log(`Lair ${site.id} (${site.name}) cleared; eligible: ${[...eligible].join(', ') || 'nobody'}`);
  }

  /** AdminCommand clearLair: clears at once (the running instance if any), the admin eligible. */
  adminClear(s: Session, id: unknown): void {
    const game = this.game;
    const site = typeof id === 'string' ? this.site(id) : undefined;
    if (!site) {
      game.toast(s, `Không có ổ quái ${String(id)}`, 'error');
      return;
    }
    if (this.isCleared(site.id)) {
      game.toast(s, `${site.name} đã bị dọn sạch từ trước`, 'error');
      return;
    }
    const key = s.player?.key ?? s.key;
    if (!game.dungeons.forceClearLair(site.id, key)) {
      const run: LairRun = { site, targets: new Set(), totems: new Set(), total: 0, damage: new Map(), hitters: new Set(), cleared: true };
      this.onCleared(site, run, [], key);
    }
    log(`Admin ${s.name} cleared lair ${site.id}`);
    game.toast(s, `Đã dọn sạch ${site.name}`);
  }

  // ---------------------------------------------------------------- Player actions

  private nearEntrance(p: Player, site: LairSite): boolean {
    const g = this.gateTile(site);
    const d = Math.min(Math.hypot(p.x - (site.x + 0.5), p.y - (site.y + 0.5)), Math.hypot(p.x - (g.x + 0.5), p.y - (g.y + 0.5)));
    return d <= INTERACT_RANGE + 0.5;
  }

  /** C2S lairEnter {id, floor?} (also dungeonEnter on "dg_<id>"). */
  handleEnter(s: Session, p: Player, m: Record<string, unknown>): void {
    const game = this.game;
    if (p.dead) return;
    const site = typeof m.id === 'string' ? this.site(m.id) : undefined;
    if (!site) {
      game.toast(s, 'Không có ổ quái này', 'error');
      return;
    }
    if (p.dungeon) {
      game.toast(s, 'Bạn đang ở trong hầm ngục', 'error');
      return;
    }
    if (!this.nearEntrance(p, site)) {
      game.toast(s, 'Hãy lại gần lối vào hơn', 'error');
      return;
    }
    if (this.isCleared(site.id)) {
      game.dungeons.enterLairDungeon(s, p, site, lairDungeonRank(site.danger), this.reached(site.id), m.floor);
      return;
    }
    game.dungeons.enterLair(s, p, site);
  }

  /** C2S lairClaim {id}: the own reward of a cleared lair, at its entrance, once. */
  handleClaim(s: Session, p: Player, m: Record<string, unknown>): void {
    const game = this.game;
    if (p.dead) return;
    const site = typeof m.id === 'string' ? this.site(m.id) : undefined;
    if (!site) {
      game.toast(s, 'Không có ổ quái này', 'error');
      return;
    }
    const r = this.rec(site.id);
    if (r.status !== 'cleared') {
      game.toast(s, 'Ổ quái chưa bị dọn sạch', 'error');
      return;
    }
    if (!r.eligible.has(p.key)) {
      game.toast(s, 'Bạn không góp sức dọn ổ quái này', 'error');
      return;
    }
    if (r.claimed.has(p.key)) {
      game.toast(s, 'Bạn đã nhận thưởng ổ quái này rồi', 'error');
      return;
    }
    if (p.dungeon || !this.nearEntrance(p, site)) {
      game.toast(s, 'Hãy đến lối vào ổ quái để nhận thưởng', 'error');
      return;
    }
    const roll = rollLairClaim(site, p, p.inv.some((x) => x?.item === 'lab_keycard'), Math.random, lairLevelAt(site.danger, site.x + 0.5, site.y + 0.5, this.game.world.w, this.game.world.h));
    // All or nothing: the whole reward must fit (nothing is ever lost to a full bag; the claim stays open).
    const copy = p.inv.map((x) => (x ? { ...x } : null));
    if (roll.slots.some((sl) => putRolled(copy, sl) > 0)) {
      const need = roll.slots.length;
      game.toast(s, `Túi đồ không đủ chỗ cho phần thưởng: cần khoảng ${need} ô trống`, 'error');
      return;
    }
    r.claimed.add(p.key);
    for (const sl of roll.slots) putRolled(p.inv, sl);
    giveXp(game, p, roll.xp);
    giveEssence(game, p, roll.essence);
    const parts = roll.slots.map((sl) => `+${sl.qty} ${ITEMS[sl.item].icon}`);
    game.send(s, { t: 'fx', kind: 'text', x: round2(site.x + 0.5), y: round2(site.y), text: `${parts.join(' ')} · +${roll.xp} XP` });
    const long = roll.slots.map((sl) => {
      const def = ITEMS[sl.item];
      const rar = slotRarity(sl);
      return `${sl.qty > 1 ? `${sl.qty} ` : ''}${def.icon} ${def.name}${rar ? ` (${RARITIES[rar].name})` : ''}`;
    });
    game.toast(s, `🎁 Thưởng ${site.name}: ${long.join(', ')} · +${roll.xp} XP · +${roll.essence} ✨`);
    for (const sl of roll.slots) {
      const skill = skillOfScroll(sl.item);
      if (skill && tierIndex(SKILLS[skill].tier) >= tierIndex(ANNOUNCE_TIER)) game.systemChat(`📃 ${p.display} nhận được ${ITEMS[sl.item].name} (${TIERS[SKILLS[skill].tier].name})!`);
      if (ITEMS[sl.item].evoScroll) game.systemChat(`📜 ${p.display} nhận được ${ITEMS[sl.item].name}!`);
    }
    log(`${p.name} claimed lair ${site.id}: ${roll.slots.map((sl) => `${sl.qty} ${sl.item}`).join(', ')}, ${roll.xp} XP, ${roll.essence} essence`);
    const v = this.view(site.id, p);
    if (v) game.send(s, { t: 'lair', lair: v });
  }
}
