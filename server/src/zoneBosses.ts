/**
 * Regional bosses (Chúa vùng, rework phase 5, shared/zones.ts ZONES[].boss). One per non-start zone, standing at the
 * zone's atlas location of kind 'zone_boss' (mapgen, agent W).
 *
 * - The boss is a Chúa ổ (nest_lord: bossSkills.ts skills, 3 phases from monsterai.ts bossTick, hp scaled by the players
 *   around it) of level ZONES[z].max × ZONE_BOSS_POWER, named ZONES[z].boss (MonsterState.name). It never despawns or
 *   burns, keeps to ZONE_BOSS_LEASH tiles of its arena (walks back healing BOSS_RETURN_HEAL_PER_SEC), heals to full when
 *   nobody is near.
 * - Killed: respawns after ZONE_BOSS_RESPAWN_SEC of world time. The respawn timers are saved with the world boss
 *   (boss.ts toSave → zones), like the Hộ vệ cổ đại's.
 * - Rewards for every player with ≥ BOSS_LOOT_MIN_SHARE of its max hp: coins, XP (× rewardMult), essence, the zone material
 *   ×5–10, one equipment piece of the zone's level, rare materials and a plan roll, a skill scroll roll, relics from the coast up,
 *   mastery and the evolution trial's boss count. Chat broadcast on kill.
 */
import { randomInt } from 'node:crypto';
import {
  BOSS_LOOT_MIN_SHARE,
  BOSS_RETURN_HEAL_PER_SEC,
  MASTERY_XP,
  MONSTERS,
  ZONES,
  addItem,
  rewardMult,
  zoneAt,
  type ItemId,
  type MapLocation,
  type ZoneId,
} from '../../shared/index';
import { resetBossSkills, startBossSkill, tickBossSkills } from './bossSkills';
import { atlasOf } from './explore';
import type { Game } from './game';
import { log } from './log';
import { tauntedBy } from './monsterai';
import { monsterRadius, type Monster } from './monsters';
import { findFreeSpot, type Player } from './players';
import { untouchable } from './protection';
import { giveMastery } from './mastery';
import { BOSS_ESSENCE, giveEssence, giveScrollDrop } from './scrollDrops';
import { talentCoins } from './talentHooks';
import { trialAdd } from './trial';
import { isNum } from './util';
import { giveSlots, levelEquipment, levelExtras } from './worldLevel';
import { giveXp } from './xp';

export const ZONE_BOSS_RESPAWN_SEC = 1800;
/** HP and damage × this on top of the level curve and LAIR_BOSS_HP. */
export const ZONE_BOSS_POWER = 1.5;
export const ZONE_BOSS_LEASH = 18;
/** Heals to full when no living player is within this many tiles. */
const CLEAR_RANGE = 24;
/** Zones from the coast up give relics: zone → relics. */
export const ZONE_BOSS_RELICS: Partial<Record<ZoneId, number>> = { coast: 2, volcano: 3, shadow: 4, celestial: 5 };
/** Coins: (ZONE_BOSS_COINS + 2 × zone.max ± 20) × rewardMult; XP: (300 + 10 × zone.max) × rewardMult; essence 2 + ⌊max / 25⌋. */
const ZONE_BOSS_COINS = 60;
export function zoneBossXp(z: ZoneId): number {
  return 300 + 10 * ZONES[z].max;
}
export function zoneBossEssence(z: ZoneId): number {
  return BOSS_ESSENCE.nest + Math.floor(ZONES[z].max / 25);
}

interface ZoneBoss {
  zone: ZoneId;
  loc: MapLocation;
  bossId: string | null;
  deadUntil: number | null;
  damage: Map<string, number>;
  returning: boolean;
}

export class ZoneBossSystem {
  private bosses: ZoneBoss[] | null = null;
  private saved: Record<string, number> = {};
  private readonly byMob = new Map<string, ZoneBoss>();

  constructor(private readonly game: Game) {}

  load(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (isNum(v)) this.saved[k] = v;
  }

  toSave(): Record<string, number> {
    const out: Record<string, number> = { ...this.saved };
    for (const b of this.bosses ?? []) if (b.deadUntil !== null) out[b.zone] = b.deadUntil;
    return out;
  }

  /** The bosses of the atlas (built once the atlas exists). */
  list(): ZoneBoss[] {
    if (this.bosses) return this.bosses;
    const a = atlasOf(this.game);
    if (!a) return [];
    const w = this.game.world;
    const out: ZoneBoss[] = [];
    for (const loc of a.locations) {
      if (loc.kind !== 'zone_boss') continue;
      const zone = zoneAt(loc.x, loc.y, w.w, w.h);
      if (zone === 'start' || !ZONES[zone].boss || out.some((b) => b.zone === zone)) continue;
      const dead = this.saved[zone];
      out.push({ zone, loc, bossId: null, deadUntil: isNum(dead) ? dead : null, damage: new Map(), returning: false });
      delete this.saved[zone];
    }
    this.bosses = out;
    return out;
  }

  current(zone: ZoneId): Monster | undefined {
    const b = this.list().find((x) => x.zone === zone);
    return b?.bossId ? this.game.monsters.get(b.bossId) : undefined;
  }

  /** Per tick: (re)spawn every boss whose timer ran out. */
  update(_dt: number): void {
    const now = this.game.world.simTime;
    for (const b of this.list()) {
      if (b.bossId && !this.game.monsters.has(b.bossId)) {
        // Removed by something else (admin, reset): back after the respawn time.
        this.byMob.delete(b.bossId);
        b.bossId = null;
        b.deadUntil ??= now + ZONE_BOSS_RESPAWN_SEC;
      }
      if (!b.bossId && (b.deadUntil === null || now >= b.deadUntil)) this.spawn(b, b.deadUntil !== null);
    }
  }

  /** Admin / tests: spawn the boss of `zone` now (replacing a living one). */
  forceSpawn(zone: ZoneId): Monster | null {
    const b = this.list().find((x) => x.zone === zone);
    if (!b) return null;
    if (b.bossId) {
      this.game.monsters.delete(b.bossId);
      this.byMob.delete(b.bossId);
      b.bossId = null;
    }
    return this.spawn(b, false);
  }

  private spawn(b: ZoneBoss, announce: boolean): Monster | null {
    const game = this.game;
    const z = ZONES[b.zone];
    const r = monsterRadius('nest_lord');
    const spot = findFreeSpot(game.world, b.loc.x, b.loc.y, 12, r, true);
    if (!spot) return null;
    const m = game.mobs.add('nest_lord', spot.x, spot.y, { level: z.max, power: ZONE_BOSS_POWER, noBurn: true, noTier: true });
    m.name = z.boss ?? undefined;
    m.homeX = spot.x;
    m.homeY = spot.y;
    b.bossId = m.id;
    b.deadUntil = null;
    b.damage.clear();
    b.returning = false;
    this.byMob.set(m.id, b);
    if (announce) game.systemChat(`👑 ${z.boss} đã trở lại ${z.icon} ${z.name}.`);
    log(`Zone boss ${b.zone} spawned at ${Math.round(spot.x)},${Math.round(spot.y)} (level ${z.max})`);
    return m;
  }

  isZoneBoss(m: Monster): boolean {
    return this.byMob.has(m.id);
  }

  /** combat.ts damageMonster: damage by a player. */
  recordDamage(m: Monster, key: string, dealt: number): void {
    const b = this.byMob.get(m.id);
    if (b && dealt > 0) b.damage.set(key, (b.damage.get(key) ?? 0) + dealt);
  }

  /** combat.ts: the monster died. True = it was a zone boss (rewards given here). */
  onDeath(m: Monster): boolean {
    const b = this.byMob.get(m.id);
    if (!b) return false;
    this.byMob.delete(m.id);
    const game = this.game;
    const z = ZONES[b.zone];
    b.bossId = null;
    b.deadUntil = game.world.simTime + ZONE_BOSS_RESPAWN_SEC;
    const ranked = [...b.damage].sort((x, y) => y[1] - x[1]);
    b.damage.clear();
    const names: string[] = [];
    for (const [key, dealt] of ranked) {
      if (dealt < BOSS_LOOT_MIN_SHARE * m.maxHp) continue;
      const p = game.players.get(key);
      if (!p) continue;
      names.push(p.display);
      this.reward(p, b.zone);
    }
    game.systemChat(`👑 ${z.boss} (${z.icon} ${z.name}) đã bị hạ${names.length ? ` bởi ${names.join(', ')}` : ''}!`);
    log(`Zone boss ${b.zone} defeated by ${names.join(', ') || 'nobody'}`);
    return true;
  }

  /** One contributor's reward. Exported shape for tests: returns the parts text. */
  reward(p: Player, zone: ZoneId): string[] {
    const game = this.game;
    const z = ZONES[zone];
    const level = z.max;
    const k = rewardMult(p.level, level);
    const parts: string[] = [];
    const coins = talentCoins(p, Math.round((ZONE_BOSS_COINS + 2 * z.max + randomInt(-20, 21)) * k));
    let lost = addItem(p.inv, 'coin', coins) > 0;
    parts.push(`+${coins} 🟡`);
    const relics = ZONE_BOSS_RELICS[zone] ?? 0;
    if (relics) {
      lost = addItem(p.inv, 'relic', relics) > 0 || lost;
      parts.push(`+${relics} 💎`);
    }
    const slots = [];
    if (z.material) slots.push({ item: z.material as ItemId, qty: randomInt(5, 11) });
    slots.push(levelEquipment(p, level, 'boss'));
    const danger = Math.max(1, Math.min(5, Math.round(level / 20)));
    slots.push(...levelExtras(p, { from: 'lair', danger }, { source: 'travel_boss', level }));
    lost = giveSlots(p, slots, parts) || lost;
    const xp = Math.round(zoneBossXp(zone) * k);
    giveXp(game, p, xp);
    parts.push(`+${xp} XP`);
    giveScrollDrop(game, p, 'nest_boss');
    giveEssence(game, p, zoneBossEssence(zone));
    giveMastery(game, p, MASTERY_XP.boss);
    trialAdd(game, p, 'boss');
    game.quests.onZoneBoss?.(p, zone);
    const s = game.sessionOf(p.key);
    if (s) {
      game.toast(s, `👑 Phần thưởng hạ ${z.boss}: ${parts.join(' ')}`);
      if (lost) game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
    }
    return parts;
  }

  // ---------------------------------------------------------------- AI (monsters.ts updateOne hook)

  /** True = this tick of `m` is handled here (it is a zone boss). */
  monsterTick(m: Monster, dt: number, players: Player[]): boolean {
    const b = this.byMob.get(m.id);
    if (!b) return false;
    const game = this.game;
    const mobs = game.mobs;
    const now = game.world.simTime;
    m.huntKey = undefined;
    m.stalker = false;
    m.raidCoreId = undefined;
    m.leaving = undefined;
    if (tickBossSkills(game, m, players, dt)) return true;
    if (mobs.tickWindup(m)) return true;
    const hx = m.homeX ?? b.loc.x;
    const hy = m.homeY ?? b.loc.y;
    const dHome = Math.hypot(m.x - hx, m.y - hy);
    if (b.returning || dHome > ZONE_BOSS_LEASH) {
      if (dHome > 1.5) {
        b.returning = true;
        m.ai = 'return';
        m.hp = Math.min(m.maxHp, m.hp + m.maxHp * BOSS_RETURN_HEAL_PER_SEC * dt);
        mobs.moveTo(m, hx, hy, mobs.speedOf(m) * dt);
        return true;
      }
      b.returning = false;
    }
    const def = MONSTERS[m.kind];
    let target: Player | null = null;
    let td = Infinity;
    let anyNear = false;
    for (const p of players) {
      if (p.dead || untouchable(p)) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= CLEAR_RANGE) anyNear = true;
      if (d <= def.aggroRange && d < td && Math.hypot(p.x - hx, p.y - hy) <= ZONE_BOSS_LEASH + 2) {
        target = p;
        td = d;
      }
    }
    const taunt = tauntedBy(game, m, now);
    if (taunt && Math.hypot(taunt.x - m.x, taunt.y - m.y) <= def.aggroRange + 8) {
      target = taunt;
      td = Math.hypot(taunt.x - m.x, taunt.y - m.y);
    }
    if (!target) {
      if (!anyNear && m.hp < m.maxHp) {
        m.hp = m.maxHp;
        b.damage.clear();
        resetBossSkills(m);
      }
      m.ai = 'idle';
      if (dHome > 2) mobs.moveTo(m, hx, hy, mobs.speedOf(m) * 0.6 * dt);
      return true;
    }
    if (startBossSkill(game, m, target, td)) return true;
    mobs.engage(m, target, td, dt);
    return true;
  }
}
