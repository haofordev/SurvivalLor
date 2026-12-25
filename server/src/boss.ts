/** World boss: lair placement, spawning / respawning, AI (leash, skills: bossSkills.ts) and loot. */
import { randomInt } from 'node:crypto';
import {
  GUARDIAN_LEVEL,
  rewardMult,
  MASTERY_XP,
  BOSS_LEASH,
  BOSS_LOOT_MIN_SHARE,
  BOSS_RESPAWN_SEC,
  BOSS_RETURN_HEAL_PER_SEC,
  MAP_H,
  MONSTERS,
  Terrain,
  addItem,
  type Landmark,
} from '../../shared/index';
import { resetBossSkills, startBossSkill, tickBossSkills } from './bossSkills';
import { tauntedBy } from './monsterai';
import { talentCoins } from './talentHooks';
import type { Game } from './game';
import { log } from './log';
import { mulberry32 } from './mapgen';
import { monsterRadius, type Monster } from './monsters';
import { findFreeSpot, type Player } from './players';
import { untouchable } from './protection';
import { isNum } from './util';
import type { World } from './world';
import { BOSS_ESSENCE, giveEssence, giveScrollDrop } from './scrollDrops';
import { giveMastery } from './mastery';
import { trialAdd } from './trial';
import { giveXp } from './xp';
import { giveSlots, levelEquipment, levelExtras } from './worldLevel';

const LAIR_ID = 'lair1';
const LAIR_NAME = 'Hang Hộ vệ cổ đại';
const LAIR_MIN_SPAWN_DIST = 45;
const LAIR_CLEAR_RADIUS = 4;
const LAIR_WATER_MARGIN = 5;
/** The boss heals to full when no living player is within aggroRange + this. */
const HEAL_CLEAR_EXTRA = 8;
/** Walking back to the lair without getting this much closer for RETURN_STUCK_SEC: snap back to the lair. */
const RETURN_PROGRESS = 0.5;
const RETURN_STUCK_SEC = 3;

/** The Guardian lives on the surface (rows below MAP_H are other layers). */
const surfaceRows = (world: World): number => Math.min(world.h, MAP_H);

function lairTileOk(world: World, tx: number, ty: number, minDist: number): boolean {
  if (tx < 8 || ty < 8 || tx >= world.w - 8 || ty >= surfaceRows(world) - 8) return false;
  const t = world.terrainAt(tx, ty);
  if (t !== Terrain.Grass && t !== Terrain.Forest && t !== Terrain.Rocky) return false;
  if (Math.hypot(tx + 0.5 - world.spawn.x, ty + 0.5 - world.spawn.y) < minDist) return false;
  const m = LAIR_WATER_MARGIN;
  for (let dy = -m; dy <= m; dy++) {
    for (let dx = -m; dx <= m; dx++) {
      if (dx * dx + dy * dy <= m * m && world.terrainAt(tx + dx, ty + dy) === Terrain.Water) return false;
    }
  }
  return true;
}

/** Deterministic lair tile from the seed: grass/forest, ≥ 45 tiles from spawn, away from water. */
export function pickLair(world: World): { x: number; y: number } {
  const rng = mulberry32((world.seed ^ 0x5bd1e995) >>> 0);
  for (let i = 0; i < 5000; i++) {
    const tx = Math.floor(rng() * world.w);
    const ty = Math.floor(rng() * surfaceRows(world));
    if (lairTileOk(world, tx, ty, LAIR_MIN_SPAWN_DIST)) return { x: tx, y: ty };
  }
  // Tiny or odd maps: the valid tile farthest from spawn.
  let best = { x: Math.floor(world.spawn.x), y: Math.floor(world.spawn.y) };
  let bestD = -1;
  for (let ty = 0; ty < surfaceRows(world); ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      const d = Math.hypot(tx - world.spawn.x, ty - world.spawn.y);
      if (d > bestD && lairTileOk(world, tx, ty, 0)) {
        best = { x: tx, y: ty };
        bestD = d;
      }
    }
  }
  return best;
}

/** Removes resource nodes (and their pending regrowth) around the lair. Returns how many were cleared. */
export function clearLair(world: World): number {
  const { x, y } = world.lair;
  const r2 = LAIR_CLEAR_RADIUS * LAIR_CLEAR_RADIUS;
  let n = 0;
  for (let ty = y - LAIR_CLEAR_RADIUS; ty <= y + LAIR_CLEAR_RADIUS; ty++) {
    for (let tx = x - LAIR_CLEAR_RADIUS; tx <= x + LAIR_CLEAR_RADIUS; tx++) {
      if ((tx - x) ** 2 + (ty - y) ** 2 > r2) continue;
      const node = world.nodeObjAt(tx, ty);
      if (node) {
        world.removeNode(node);
        n++;
      }
    }
  }
  return n;
}

/** Chance of an equipment piece per helper. */
const GUARDIAN_GEAR_CHANCE = 0.5;

export class BossSystem {
  /** simTime until which the boss stays dead (null = alive or never killed). */
  deadUntil: number | null = null;
  private bossId: string | null = null;
  private readonly damage = new Map<string, number>();
  private returning = false;
  /** While returning: best distance to the lair so far and when it last improved. */
  private returnBest = Infinity;
  private returnProgressAt = 0;

  constructor(private readonly game: Game) {}

  /** Picks the lair if the save has none and clears it. Call once after loading. */
  setup(): void {
    const world = this.game.world;
    if (!world.inBounds(world.lair.x, world.lair.y) || (world.lair.x === 0 && world.lair.y === 0)) world.lair = pickLair(world);
    const cleared = clearLair(world);
    log(`Boss lair at ${world.lair.x},${world.lair.y}${cleared ? ` (cleared ${cleared} nodes)` : ''}`);
  }

  load(raw: unknown): void {
    const d = raw as { deadUntil?: unknown; zones?: unknown } | undefined;
    if (d && isNum(d.deadUntil)) this.deadUntil = d.deadUntil;
    // Rework phase 5: the zone bosses' respawn timers ride along with the world boss (zoneBosses.ts).
    if (d?.zones) this.game.zoneBosses?.load(d.zones);
  }

  toSave(): { deadUntil: number | null; zones?: Record<string, number> } {
    const zones = this.game.zoneBosses?.toSave();
    return { deadUntil: this.deadUntil, ...(zones && Object.keys(zones).length ? { zones } : {}) };
  }

  current(): Monster | undefined {
    return this.bossId ? this.game.monsters.get(this.bossId) : undefined;
  }

  landmark(): Landmark {
    const { x, y } = this.game.world.lair;
    return { id: LAIR_ID, kind: 'boss_lair', name: LAIR_NAME, x, y, active: !!this.current() };
  }

  /** World opened: the boss is there unless it is still dead. */
  onOpen(): void {
    if (!this.current() && (this.deadUntil === null || this.game.world.simTime >= this.deadUntil)) this.spawn(false);
  }

  /** Per tick: respawn when the timer runs out. */
  update(): void {
    if (!this.current() && this.deadUntil !== null && this.game.world.simTime >= this.deadUntil) this.spawn(true);
  }

  /** Admin: replace the current boss (no loot) and spawn a fresh one now. */
  forceSpawn(): void {
    const old = this.current();
    if (old) this.game.monsters.delete(old.id);
    this.bossId = null;
    this.spawn(true);
  }

  private spawn(announce: boolean): void {
    const game = this.game;
    const world = game.world;
    const r = monsterRadius('guardian');
    const cx = world.lair.x + 0.5;
    const cy = world.lair.y + 0.5;
    const spot = findFreeSpot(world, cx, cy, 10, r, true) ?? { x: cx, y: cy };
    const m = game.mobs.add('guardian', spot.x, spot.y);
    this.bossId = m.id;
    this.deadUntil = null;
    this.damage.clear();
    this.returning = false;
    game.broadcastWorld({ t: 'landmark', lm: this.landmark() });
    if (announce) {
      game.bannerAll('boss', '👹 Hộ vệ cổ đại đã thức tỉnh!', `${LAIR_NAME} (${world.lair.x}, ${world.lair.y})`);
      log('World boss spawned');
    }
  }

  recordDamage(key: string, amount: number): void {
    if (amount > 0) this.damage.set(key, (this.damage.get(key) ?? 0) + amount);
  }

  onDeath(m: Monster): void {
    const game = this.game;
    const def = MONSTERS.guardian;
    this.bossId = null;
    this.deadUntil = game.world.simTime + BOSS_RESPAWN_SEC;
    const ranked = [...this.damage].sort((a, b) => b[1] - a[1]);
    const paid = game.party.shares(this.damage, BOSS_LOOT_MIN_SHARE * m.maxHp, undefined, m.x, m.y);
    this.damage.clear();
    const names = [...new Set([...ranked.map(([k]) => k), ...paid])].map((k) => game.players.get(k)?.display ?? k);
    game.bannerAll('boss', '⚔️ Hộ vệ cổ đại đã bị đánh bại!', names.length ? names.join(', ') : undefined);
    const topKey = ranked[0]?.[0];
    for (const key of paid) {
      const p = game.players.get(key);
      if (!p) continue;
      const k = rewardMult(p.level, GUARDIAN_LEVEL);
      const coins = talentCoins(p, Math.round((40 + randomInt(0, 21)) * k)); // coin_finder talent
      const xp = Math.round(def.xp * k);
      const shards = key === topKey ? 3 : 2; // relics (economy round 2026-12-18)
      const lostCoins = addItem(p.inv, 'coin', coins);
      const lostShards = addItem(p.inv, 'relic', shards);
      // Smithing plan, rare materials, and half the time equipment, by the boss's and the player's level (worldLevel.ts).
      const extra: string[] = [];
      const loot = levelExtras(p, { from: 'guardian' }, { source: 'guardian', level: GUARDIAN_LEVEL });
      if (Math.random() < GUARDIAN_GEAR_CHANCE) loot.push(levelEquipment(p, GUARDIAN_LEVEL, 'boss'));
      const lostExtra = giveSlots(p, loot, extra);
      giveXp(game, p, xp);
      giveScrollDrop(game, p, 'world_boss'); // tiered progression 2026-12-18
      giveEssence(game, p, BOSS_ESSENCE.world);
      giveMastery(game, p, MASTERY_XP.boss);
      trialAdd(game, p, 'boss');
      game.gods.onBoss(p);
      game.story.onBossShare(p);
      const s = game.sessionOf(key);
      if (s) {
        game.toast(s, `Phần thưởng hạ boss: +${coins} 🟡 +${shards} 💎 +${xp} XP${extra.length ? ` ${extra.join(' ')}` : ''}`);
        if (lostCoins || lostShards || lostExtra) game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
      }
    }
    game.broadcastWorld({ t: 'landmark', lm: this.landmark() });
    log(`World boss defeated by ${names.join(', ') || 'nobody'}`);
  }

  // ---------------------------------------------------------------- AI

  ai(m: Monster, dt: number, players: Player[]): void {
    const game = this.game;
    const mobs = game.mobs;
    const now = game.world.simTime;
    const def = MONSTERS[m.kind];
    const lx = game.world.lair.x + 0.5;
    const ly = game.world.lair.y + 0.5;
    const dLair = Math.hypot(m.x - lx, m.y - ly);

    // Warned hits land; a slam wind-up or a charge in progress takes the whole tick.
    if (tickBossSkills(game, m, players, dt)) return;
    // A melee wind-up in progress (MonsterState.wind) takes the tick.
    if (mobs.tickWindup(m)) return;

    if (this.returning) {
      if (dLair > 2) {
        m.hp = Math.min(m.maxHp, m.hp + m.maxHp * BOSS_RETURN_HEAL_PER_SEC * dt);
        if (dLair < this.returnBest - RETURN_PROGRESS) {
          this.returnBest = dLair;
          this.returnProgressAt = now;
        } else if (now - this.returnProgressAt > RETURN_STUCK_SEC) {
          // Stuck behind obstacles: reset to the lair (it heals there once nobody is around).
          const spot = findFreeSpot(game.world, lx, ly, 6, monsterRadius(m.kind), true);
          if (spot) {
            m.x = spot.x;
            m.y = spot.y;
          }
          this.returning = false;
          return;
        }
        mobs.moveTo(m, lx, ly, mobs.speedOf(m) * dt);
        return;
      }
      this.returning = false;
    }
    if (dLair > BOSS_LEASH) {
      this.returning = true;
      this.returnBest = dLair;
      this.returnProgressAt = now;
      return;
    }

    let target: Player | null = null;
    let targetDist = Infinity;
    let anyNear = false;
    for (const p of players) {
      if (untouchable(p)) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= def.aggroRange + HEAL_CLEAR_EXTRA) anyNear = true;
      if (d <= def.aggroRange && d < targetDist) {
        target = p;
        targetDist = d;
      }
    }

    // Taunted (status.ts): the taunting player, if it is around the lair.
    const taunt = tauntedBy(game, m, now);
    if (taunt && Math.hypot(taunt.x - m.x, taunt.y - m.y) <= def.aggroRange + HEAL_CLEAR_EXTRA) {
      target = taunt;
      targetDist = Math.hypot(taunt.x - m.x, taunt.y - m.y);
    }

    if (!target) {
      if (!anyNear && m.hp < m.maxHp) {
        m.hp = m.maxHp;
        this.damage.clear();
        resetBossSkills(m); // summons and rage come again
      }
      if (dLair > 2) mobs.moveTo(m, lx, ly, mobs.speedOf(m) * 0.6 * dt);
      return;
    }

    // Skills (bossSkills.ts): slam when close, charge or rock throw when the target keeps its distance, summons, rage.
    if (startBossSkill(game, m, target, targetDist)) return;
    mobs.engage(m, target, targetDist, dt);
  }
}
