/**
 * Monster nests (ổ quái): landmarks whose guards attack anyone near, day and night.
 * Positions come from mapgen (world generation and `nestSpotsNearHouse` when a house is placed);
 * this module keeps the list, sends the landmarks, spawns guards and runs their AI.
 *
 * A nest has a garrison for the day (nestGarrison(day) guards): a killed guard is gone until the next dawn,
 * one that merely despawned comes back later. When every guard is dead, its boss Chúa ổ (nest_lord) comes
 * out. Killing the boss destroys the nest and rewards every helper (NEST_REWARD × nestPower). Every dawn each
 * nest gets a full garrison for the new day; a destroyed nest is rebuilt one tier stronger (nestPower: +50%
 * HP and damage per tier for its guards and boss).
 */
import { randomInt } from 'node:crypto';
import {
  BOSS_RETURN_HEAL_PER_SEC,
  DUNGEON_GATE_SEC,
  MONSTERS,
  NEST_LEASH,
  NEST_LOOT_MIN_SHARE,
  NEST_RADIUS,
  NEST_REWARD,
  NEST_TIER_BONUS,
  addItem,
  isNight,
  nestGarrison,
  nestPower,
  type Landmark,
  type MonsterKind,
} from '../../shared/index';
import { resetBossSkills, startBossSkill, tickBossSkills } from './bossSkills';
import { tauntedBy } from './monsterai';
import { giveBlueprintDrop } from './structures';
import { BOSS_ESSENCE, giveEssence, giveScrollDrop } from './scrollDrops';
import { talentCoins } from './talentHooks';
import type { Game } from './game';
import { log } from './log';
import { nestSpotsNearHouse } from './mapgen';
import { monsterRadius, type Monster } from './monsters';
import { findFreeSpot, type Player } from './players';
import { isInt, round2 } from './util';
import type { Building } from './world';
import { giveXp } from './xp';

export interface Nest {
  id: string;
  /** Tile. */
  x: number;
  y: number;
  /** Seconds since the last guard spawn (runtime). */
  acc: number;
  /** Guards in today's full garrison (set at dawn, or when the nest is built). */
  total: number;
  /** Guards not killed yet today: out now or still to come out. 0 = only the boss is left. */
  left: number;
  /** The boss was killed: the nest is gone until the next dawn. */
  destroyed: boolean;
  /** Times destroyed so far: its monsters have ×nestPower(tier) HP and damage. */
  tier: number;
  /** Runtime: the boss (Chúa ổ) while it is out. */
  lordId: string | null;
  /** Runtime: damage dealt to the current boss, by player key. */
  damage: Map<string, number>;
}

export interface NestsSave {
  nextId: number;
  list: { id: string; x: number; y: number; total: number; left: number; destroyed: boolean; tier: number }[];
}

const NEST_NAME = 'Ổ quái';
/** A nest spawns guards (and its boss) while a living player is within this distance of it. */
const ACTIVE_RANGE = 40;
const SPAWN_EVERY = 4;
const GUARD_AGGRO = 9;
const BRUTE_FROM_DAY = 4;
const BRUTE_CHANCE = 0.2;
/** Guards don't spawn closer than this to a player. */
const SPAWN_PLAYER_GAP = 2;
/** A guard that cannot get back to its nest for this long is removed (it is not killed: it comes out again later). */
const RETURN_GIVE_UP_SEC = 10;
/** The boss heals to full (and forgets who hurt it) when no living player is this close. */
const LORD_HEAL_RANGE = 20;
/** Players within this distance of a nest get the "Chúa ổ đã xuất hiện" banner. */
const LORD_BANNER_RANGE = ACTIVE_RANGE;

/** Guards of one nest out at the same time on `day` (the rest of the garrison waits in the nest). */
export function maxGuards(day: number): number {
  return Math.min(6, 2 + Math.ceil(day / 2));
}

export class NestSystem {
  private readonly nests = new Map<string, Nest>();
  private nextId = 1;

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Persistence

  load(raw: unknown): void {
    const d = raw as Partial<NestsSave> | undefined;
    if (!d || typeof d !== 'object') return;
    const world = this.game.world;
    for (const n of Array.isArray(d.list) ? d.list : []) {
      if (!n || typeof n.id !== 'string' || !/^nest\d+$/.test(n.id) || this.nests.has(n.id)) continue;
      if (!isInt(n.x) || !isInt(n.y) || !world.inBounds(n.x, n.y)) continue;
      // Saves from before garrisons: a full garrison for today.
      const total = isInt(n.total) && n.total > 0 ? n.total : nestGarrison(world.day);
      const left = isInt(n.left) ? Math.max(0, Math.min(total, n.left)) : total;
      const tier = isInt(n.tier) && n.tier > 0 ? n.tier : 0;
      this.nests.set(n.id, this.make(n.id, n.x, n.y, total, left, n.destroyed === true, tier));
      const num = Number(n.id.slice(4));
      if (num >= this.nextId) this.nextId = num + 1;
    }
    if (isInt(d.nextId) && d.nextId > this.nextId) this.nextId = d.nextId;
  }

  toSave(): NestsSave {
    return {
      nextId: this.nextId,
      list: this.list().map(({ id, x, y, total, left, destroyed, tier }) => ({ id, x, y, total, left, destroyed, tier })),
    };
  }

  /** Fresh world: the nests chosen by world generation. */
  init(spots: readonly { x: number; y: number }[]): void {
    for (const s of spots) this.add(s.x, s.y);
  }

  // ---------------------------------------------------------------- Queries

  list(): Nest[] {
    return [...this.nests.values()];
  }

  get(id: string): Nest | undefined {
    return this.nests.get(id);
  }

  landmark(n: Nest): Landmark {
    return {
      id: n.id,
      kind: 'nest',
      name: NEST_NAME,
      x: n.x,
      y: n.y,
      active: !n.destroyed,
      left: n.left,
      total: n.total,
      lord: !!n.lordId,
      rank: n.tier,
    };
  }

  landmarks(): Landmark[] {
    return this.list().map((n) => this.landmark(n));
  }

  private broadcast(n: Nest): void {
    this.game.broadcastWorld({ t: 'landmark', lm: this.landmark(n) });
  }

  private make(id: string, x: number, y: number, total: number, left: number, destroyed: boolean, tier: number): Nest {
    return { id, x, y, acc: SPAWN_EVERY, total, left, destroyed, tier, lordId: null, damage: new Map() };
  }

  private add(x: number, y: number): Nest {
    const total = nestGarrison(this.game.world.day);
    const n = this.make(`nest${this.nextId++}`, x, y, total, total, false, 0);
    this.nests.set(n.id, n);
    return n;
  }

  /** A house was placed: make sure at least two nests lie near it (mapgen picks the spots). */
  ensureNear(house: Building): void {
    const game = this.game;
    const homes = [...game.sites.list().map((s) => ({ x: s.x, y: s.y })), ...game.houses.all().map((b) => ({ x: b.x, y: b.y }))];
    let spots: { x: number; y: number }[] = [];
    try {
      spots = nestSpotsNearHouse(game.world, { x: house.x, y: house.y }, { nests: this.list(), homes });
    } catch (err) {
      log(`No new nests near ${house.owner}'s house: ${(err as Error).message}`);
      return;
    }
    for (const s of spots) {
      const n = this.add(s.x, s.y);
      this.broadcast(n);
      log(`Nest ${n.id} added at ${n.x},${n.y} near ${house.owner}'s house`);
    }
  }

  // ---------------------------------------------------------------- Guards and boss

  /**
   * Per tick: active standing nests (a living player within ACTIVE_RANGE) send out guards from what is left
   * of today's garrison, up to maxGuards(day) at once, and their boss once every guard is dead.
   */
  update(dt: number, players: Player[]): void {
    if (!this.nests.size) return;
    const game = this.game;
    const world = game.world;
    const alive = players.filter((p) => !p.dead);
    let counts: Map<string, number> | null = null;
    for (const n of this.nests.values()) {
      if (n.destroyed) continue;
      if (n.lordId && !game.monsters.has(n.lordId)) {
        // The boss despawned (nobody near): it comes out again, healed, next time.
        n.lordId = null;
        n.damage.clear();
        this.broadcast(n);
      }
      const cx = n.x + 0.5;
      const cy = n.y + 0.5;
      if (!alive.some((p) => Math.hypot(p.x - cx, p.y - cy) <= ACTIVE_RANGE)) {
        n.acc = SPAWN_EVERY; // spawn at once when someone comes near again
        continue;
      }
      n.acc += dt;
      if (n.acc < SPAWN_EVERY) continue;
      n.acc = 0;
      if (!counts) {
        counts = new Map();
        for (const m of game.monsters.values()) if (m.nestId && m.kind !== 'nest_lord') counts.set(m.nestId, (counts.get(m.nestId) ?? 0) + 1);
      }
      const out = counts.get(n.id) ?? 0;
      if (n.left > 0) {
        if (out >= n.left || out >= maxGuards(world.day)) continue;
        const night = isNight(world.t, game.dayFraction);
        const kind: MonsterKind = night ? (world.day >= BRUTE_FROM_DAY && Math.random() < BRUTE_CHANCE ? 'brute' : 'zombie') : 'wolf';
        const got = game.mobs.spawnAround(kind, cx, cy, 1, 0.5, NEST_RADIUS, {
          nestId: n.id,
          noBurn: true,
          minPlayerDist: SPAWN_PLAYER_GAP,
          power: nestPower(n.tier),
        });
        if (got) counts.set(n.id, out + got);
      } else if (!n.lordId && out === 0) {
        this.spawnLord(n, alive);
      }
    }
  }

  /**
   * A new day began ("hôm sau"): every nest gets a full garrison for the new day, destroyed ones are rebuilt
   * (their tier already went up when destroyed). A nest whose boss is out right now keeps fighting as it is.
   */
  onDawn(): void {
    const day = this.game.world.day;
    let rebuilt = 0;
    for (const n of this.nests.values()) {
      if (n.lordId && this.game.monsters.has(n.lordId)) continue;
      const total = nestGarrison(day);
      if (!n.destroyed && n.left === total && n.total === total) continue;
      if (n.destroyed) rebuilt++;
      n.destroyed = false;
      n.total = total;
      n.left = total;
      n.acc = SPAWN_EVERY;
      n.lordId = null;
      n.damage.clear();
      this.broadcast(n);
    }
    if (rebuilt) log(`Dawn of day ${day}: ${rebuilt} destroyed nest(s) rebuilt, garrisons refilled to ${nestGarrison(day)}`);
  }

  private spawnLord(n: Nest, alive: Player[]): void {
    const game = this.game;
    const cx = n.x + 0.5;
    const cy = n.y + 0.5;
    const spot = findFreeSpot(game.world, cx, cy, NEST_RADIUS, monsterRadius('nest_lord'), true);
    if (!spot) return;
    const m = game.mobs.add('nest_lord', spot.x, spot.y, { nestId: n.id, noBurn: true, power: nestPower(n.tier) });
    n.lordId = m.id;
    n.damage.clear();
    this.broadcast(n);
    for (const s of game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || !alive.includes(p) || Math.hypot(p.x - cx, p.y - cy) > LORD_BANNER_RANGE) continue;
      game.banner(s, 'boss', '👑 Chúa ổ đã xuất hiện!', `Ổ quái (${n.x}, ${n.y}): hạ nó để diệt ổ và nhận thưởng`);
    }
    log(`Nest ${n.id}: lord ${m.id} came out`);
  }

  /** The nest boss took damage from a player (loot shares). */
  recordDamage(m: Monster, key: string, amount: number): void {
    const n = m.nestId ? this.nests.get(m.nestId) : undefined;
    if (n && n.lordId === m.id && amount > 0) n.damage.set(key, (n.damage.get(key) ?? 0) + amount);
  }

  /** A monster of some nest died (any cause). A guard is gone from the garrison; the boss destroys the nest. */
  onMonsterDeath(m: Monster): void {
    const n = m.nestId ? this.nests.get(m.nestId) : undefined;
    if (!n || n.destroyed) return;
    if (m.kind === 'nest_lord') {
      if (n.lordId === m.id) this.destroy(n, m);
      return;
    }
    if (n.left <= 0) return;
    n.left--;
    this.broadcast(n);
  }

  /**
   * The boss died: the nest is destroyed until the next dawn and comes back one tier stronger; every helper
   * gets NEST_REWARD × the power of the nest that was beaten.
   */
  private destroy(n: Nest, m: Monster): void {
    const game = this.game;
    const power = nestPower(n.tier);
    const xp = Math.round(MONSTERS.nest_lord.xp * power);
    const ranked = [...n.damage].sort((a, b) => b[1] - a[1]).filter(([, dealt]) => dealt >= NEST_LOOT_MIN_SHARE * m.maxHp);
    n.damage.clear();
    n.lordId = null;
    n.left = 0;
    n.destroyed = true;
    // A dungeon gate opens on the nest (dungeon.ts), as strong as the nest that was just beaten.
    const gate = game.dungeons.openGate(n.x, n.y, n.tier, n.id);
    n.tier++;
    const names: string[] = [];
    for (const [key] of ranked) {
      const p = game.players.get(key);
      if (!p) continue;
      names.push(p.display);
      const coins = talentCoins(p, Math.round(randomInt(NEST_REWARD.coinMin, NEST_REWARD.coinMax + 1) * power)); // coin_finder talent
      const lostCoins = addItem(p.inv, 'coin', coins);
      const lostShards = addItem(p.inv, 'ancient_shard', NEST_REWARD.shards);
      giveXp(game, p, xp);
      giveBlueprintDrop(game, p, 'nest'); // survival 2026-12-18
      giveScrollDrop(game, p, 'nest_boss'); // tiered progression 2026-12-18
      giveEssence(game, p, BOSS_ESSENCE.nest);
      const s = game.sessionOf(key);
      if (s) {
        const text = `+${coins} 🪙 +${NEST_REWARD.shards} 💎 +${xp} XP`;
        game.send(s, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y), text });
        game.toast(s, `Phần thưởng diệt ổ quái: ${text}`);
        if (lostCoins || lostShards) game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
      }
    }
    const bonus = Math.round(NEST_TIER_BONUS * 100);
    const gateMin = Math.round(DUNGEON_GATE_SEC / 60);
    game.bannerAll(
      'victory',
      '🔥 Ổ quái đã bị tiêu diệt!',
      `${names.length ? `${names.join(', ')} · ` : ''}⛓ Cổng hầm ngục đã mở tại (${gate.x}, ${gate.y}) trong ${gateMin} phút · sáng mai ổ mọc lại, mạnh hơn ${bonus}%`,
    );
    this.broadcast(n);
    log(`Nest ${n.id} destroyed by ${names.join(', ') || 'nobody'}; back at dawn as tier ${n.tier} (×${nestPower(n.tier)})`);
  }

  /**
   * Guard / boss AI: attack players within GUARD_AGGRO, never stray beyond NEST_LEASH (walk back first).
   * Players sheltered in their safe zone (days 1–2) are left alone. Returns false if the monster's nest is
   * gone (the caller runs the normal AI).
   */
  ai(m: Monster, dt: number, players: Player[]): boolean {
    const n = m.nestId ? this.nests.get(m.nestId) : undefined;
    if (!n) {
      m.nestId = undefined;
      return false;
    }
    const game = this.game;
    const mobs = game.mobs;
    const now = game.world.simTime;
    const speed = mobs.speedOf(m);
    const cx = n.x + 0.5;
    const cy = n.y + 0.5;
    const dHome = Math.hypot(m.x - cx, m.y - cy);
    const lord = m.kind === 'nest_lord';

    if (lord && m.hp < m.maxHp && !players.some((p) => !p.dead && Math.hypot(p.x - m.x, p.y - m.y) <= LORD_HEAL_RANGE)) {
      m.hp = m.maxHp;
      n.damage.clear();
      resetBossSkills(m); // summons and rage come again
    }
    // Boss skills (bossSkills.ts): warned hits land; a slam wind-up or a charge in progress takes the whole tick.
    if (lord && tickBossSkills(game, m, players, dt)) return true;
    // The lord's melee wind-up (guards tick theirs in the normal monster AI).
    if (lord && mobs.tickWindup(m)) return true;

    if (m.returning) {
      if (dHome > NEST_RADIUS - 1) {
        if (lord) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * BOSS_RETURN_HEAL_PER_SEC * dt);
        if (now - (m.returnSince ?? now) > RETURN_GIVE_UP_SEC) {
          if (lord) {
            // Never lose the boss: put it back in its nest.
            const spot = findFreeSpot(game.world, cx, cy, NEST_RADIUS, monsterRadius(m.kind), true);
            if (spot) {
              m.x = spot.x;
              m.y = spot.y;
            }
            m.returning = false;
            return true;
          }
          game.monsters.delete(m.id);
          return true;
        }
        mobs.moveTo(m, cx, cy, speed * dt);
        return true;
      }
      m.returning = false;
    }
    if (dHome > NEST_LEASH) {
      m.returning = true;
      m.returnSince = now;
      mobs.moveTo(m, cx, cy, speed * dt);
      return true;
    }

    const aggro = lord ? MONSTERS.nest_lord.aggroRange : GUARD_AGGRO;
    let target: Player | null = null;
    let targetDist = Infinity;
    for (const p of players) {
      if (p.dead || mobs.isSheltered(p)) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= aggro && d < targetDist) {
        target = p;
        targetDist = d;
      }
    }
    const taunt = lord ? tauntedBy(game, m, now) : undefined;
    if (taunt && Math.hypot(taunt.x - m.x, taunt.y - m.y) <= LORD_HEAL_RANGE) {
      target = taunt;
      targetDist = Math.hypot(taunt.x - m.x, taunt.y - m.y);
    }
    if (target) {
      if (lord && startBossSkill(game, m, target, targetDist)) return true;
      mobs.engage(m, target, targetDist, dt);
      return true;
    }
    if (dHome > NEST_RADIUS) mobs.moveTo(m, cx, cy, speed * 0.5 * dt);
    else mobs.wander(m, dt);
    return true;
  }
}
