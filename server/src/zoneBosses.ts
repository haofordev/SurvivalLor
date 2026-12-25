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
 * - Bestiary 2026-12-22: each zone has its own boss kind (ZONE_BOSS_KIND: treant, ogre, hydra, wyvern, …) with signature skills
 *   (BOSS_SKILLS special, bossSkills.ts). The world boss (WORLD_BOSS_KINDS, Rồng Pha Lê) roams the celestial islands between their
 *   atlas places at level WORLD_BOSS_LEVEL × WORLD_BOSS_POWER, respawns WORLD_BOSS_RESPAWN_SEC after its death (saved under
 *   `world:<kind>`), announced in chat on spawn and death; its contributors get the celestial zone boss reward and WORLD_BOSS_EXTRA.
 * - Rewards for every player with ≥ BOSS_LOOT_MIN_SHARE of its max hp: coins, XP (× rewardMult), essence, the zone material
 *   ×5–10, one equipment piece of the zone's level, rare materials and a plan roll, a skill scroll roll, relics from the coast up,
 *   mastery and the evolution trial's boss count. Chat broadcast on kill.
 */
import { randomInt } from 'node:crypto';
import {
  BOSS_LOOT_MIN_SHARE,
  BOSS_RETURN_HEAL_PER_SEC,
  EXTRA_ZONE_BOSSES,
  MASTERY_XP,
  MONSTERS,
  ZONES,
  ZONE_BOSS_KIND,
  WORLD_BOSS_KINDS,
  WORLD_BOSS_RESPAWN_SEC,
  zonedMap,
  addItem,
  rewardMult,
  zoneAt,
  factionOfZone,
  type ItemId,
  type MapLocation,
  type MonsterKind,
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
export const ZONE_BOSS_RELICS: Partial<Record<ZoneId, number>> = {
  coast: 2, volcano: 3, shadow: 4, celestial: 5,
  serpent: 2, reef: 2, atlantis: 3, dragonsky: 3, crypts: 4, abyss: 4, divine: 5, fallen: 5,
};
/** Coins: (ZONE_BOSS_COINS + 2 × zone.max ± 20) × rewardMult; XP: (300 + 10 × zone.max) × rewardMult; essence 2 + ⌊max / 25⌋. */
const ZONE_BOSS_COINS = 60;
export function zoneBossXp(z: ZoneId): number {
  return 300 + 10 * ZONES[z].max;
}
export function zoneBossEssence(z: ZoneId): number {
  return BOSS_ESSENCE.nest + Math.floor(ZONES[z].max / 25);
}

/** World boss: level, power, extra reward on top of the celestial zone boss reward. */
export const WORLD_BOSS_LEVEL = 100;
export const WORLD_BOSS_POWER = 1.5;
export const WORLD_BOSS_EXTRA = { coins: 400, relics: 3, essence: 5 };
/** The world boss roams (no leash): seconds without getting closer to its waypoint before it picks the next one. */
const WORLD_BOSS_STUCK_SEC = 4;

interface ZoneBoss {
  zone: ZoneId;
  /** Monster kind (ZONE_BOSS_KIND, or the world boss). */
  kind: MonsterKind;
  /** The roaming world boss: waypoints (atlas places of the celestial islands) and the one it heads for. */
  world?: { points: MapLocation[]; at: number; stuck: number };
  /** A further boss of the zone (EXTRA_ZONE_BOSSES): own save key, does not count as "the" boss of its zone. */
  extra?: boolean;
  loc: { x: number; y: number };
  bossId: string | null;
  deadUntil: number | null;
  damage: Map<string, number>;
  returning: boolean;
}

/** Save key of a boss: its zone, or `extra:<kind>` / `world:<kind>`. */
function saveKey(b: ZoneBoss): string {
  return b.world ? `world:${b.kind}` : b.extra ? `extra:${b.kind}` : b.zone;
}
function bossName(b: ZoneBoss): string {
  return b.world || b.extra ? MONSTERS[b.kind].name : ZONES[b.zone].boss ?? MONSTERS[b.kind].name;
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
    for (const b of this.bosses ?? []) if (b.deadUntil !== null) out[saveKey(b)] = b.deadUntil;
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
      out.push({ zone, kind: ZONE_BOSS_KIND[zone], loc, bossId: null, deadUntil: isNum(dead) ? dead : null, damage: new Map(), returning: false });
      delete this.saved[zone];
    }
    // Further bosses of a zone: the fallen gods stand at their broken seals (atlas spots).
    for (const [zone, kinds] of Object.entries(EXTRA_ZONE_BOSSES) as [ZoneId, MonsterKind[]][]) {
      for (const kind of kinds) {
        const seal = a.spots?.find((q) => q.kind === 'seal' && q.zone === zone && !!q.fallen && kind === `fallen_${q.fallen}`);
        if (!seal) continue;
        const key = `extra:${kind}`;
        const dead = this.saved[key];
        delete this.saved[key];
        out.push({ zone, kind, extra: true, loc: { x: seal.x, y: seal.y }, bossId: null, deadUntil: isNum(dead) ? dead : null, damage: new Map(), returning: false });
      }
    }
    // The world boss: only on a zoned map with celestial island places.
    if (zonedMap(w.w, w.h)) {
      const points = a.locations.filter((l) => zoneAt(l.x, l.y, w.w, w.h) === 'celestial' && l.kind !== 'zone_boss');
      for (const kind of WORLD_BOSS_KINDS) {
        if (!points.length) break;
        const key = `world:${kind}`;
        const dead = this.saved[key];
        delete this.saved[key];
        out.push({ zone: 'celestial', kind, world: { points, at: 0, stuck: 0 }, loc: points[0]!, bossId: null, deadUntil: isNum(dead) ? dead : null, damage: new Map(), returning: false });
      }
    }
    this.bosses = out;
    return out;
  }

  /** The living boss of a zone (`kind`: one of its further bosses). */
  current(zone: ZoneId, kind?: MonsterKind): Monster | undefined {
    const b = this.list().find((x) => x.zone === zone && !x.world && (kind ? x.kind === kind : !x.extra));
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
        b.deadUntil ??= now + (b.world ? WORLD_BOSS_RESPAWN_SEC : ZONE_BOSS_RESPAWN_SEC);
      }
      if (!b.bossId && (b.deadUntil === null || now >= b.deadUntil)) this.spawn(b, b.deadUntil !== null);
    }
  }

  /** Admin / tests: spawn the boss of `zone` now (replacing a living one). */
  forceSpawn(zone: ZoneId | 'world', kind?: MonsterKind): Monster | null {
    const b = this.list().find((x) => (zone === 'world' ? !!x.world : x.zone === zone && !x.world && (kind ? x.kind === kind : !x.extra)));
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
    const r = monsterRadius(b.kind);
    const spot = findFreeSpot(game.world, b.loc.x, b.loc.y, 12, r, true);
    if (!spot) return null;
    const m = b.world
      ? game.mobs.add(b.kind, spot.x, spot.y, { level: WORLD_BOSS_LEVEL, power: WORLD_BOSS_POWER, noBurn: true, noTier: true })
      : game.mobs.add(b.kind, spot.x, spot.y, { level: z.max, power: ZONE_BOSS_POWER, noBurn: true, noTier: true });
    if (!b.world) m.name = bossName(b);
    m.homeX = spot.x;
    m.homeY = spot.y;
    b.bossId = m.id;
    b.deadUntil = null;
    b.damage.clear();
    b.returning = false;
    this.byMob.set(m.id, b);
    if (b.world) {
      game.systemChat(`🐉 ${MONSTERS[b.kind].name} đã xuất hiện trên ${z.icon} ${z.name}!`);
      log(`World boss ${b.kind} spawned at ${Math.round(spot.x)},${Math.round(spot.y)}`);
      return m;
    }
    if (announce) game.systemChat(`👑 ${bossName(b)} đã trở lại ${z.icon} ${z.name}.`);
    log(`Zone boss ${saveKey(b)} spawned at ${Math.round(spot.x)},${Math.round(spot.y)} (level ${z.max})`);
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
    b.deadUntil = game.world.simTime + (b.world ? WORLD_BOSS_RESPAWN_SEC : ZONE_BOSS_RESPAWN_SEC);
    const ranked = game.party.shares(b.damage, BOSS_LOOT_MIN_SHARE * m.maxHp, undefined, m.x, m.y);
    b.damage.clear();
    const names: string[] = [];
    for (const key of ranked) {
      const p = game.players.get(key);
      if (!p) continue;
      names.push(p.display);
      this.reward(p, b.zone, b.extra ? b.kind : undefined);
      if (b.world) this.rewardWorld(p);
    }
    if (!b.world) game.party.quests.onZoneBoss(ranked, b.zone);
    if (b.world) {
      game.systemChat(`🐉 ${MONSTERS[b.kind].name} đã bị hạ${names.length ? ` bởi ${names.join(', ')}` : ''}! Nó sẽ trở lại sau ${Math.round(WORLD_BOSS_RESPAWN_SEC / 60)} phút.`);
      log(`World boss ${b.kind} defeated by ${names.join(', ') || 'nobody'}`);
      return true;
    }
    game.systemChat(`👑 ${bossName(b)} (${z.icon} ${z.name}) đã bị hạ${names.length ? ` bởi ${names.join(', ')}` : ''}!`);
    log(`Zone boss ${b.zone} defeated by ${names.join(', ') || 'nobody'}`);
    return true;
  }

  /** One contributor's reward. Exported shape for tests: returns the parts text. */
  reward(p: Player, zone: ZoneId, extra?: MonsterKind): string[] {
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
    game.gods.onBoss(p, extra);
    if (!extra) game.quests.onZoneBoss?.(p, zone);
    game.factions?.repAdd(p, factionOfZone(zone), undefined, 'boss');
    const s = game.sessionOf(p.key);
    if (s) {
      game.toast(s, `👑 Phần thưởng hạ ${extra ? MONSTERS[extra].name : z.boss}: ${parts.join(' ')}`);
      if (lost) game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
    }
    return parts;
  }

  /** The world boss's extra on top of the celestial zone boss reward. */
  rewardWorld(p: Player): string[] {
    const k = rewardMult(p.level, WORLD_BOSS_LEVEL);
    const coins = talentCoins(p, Math.round(WORLD_BOSS_EXTRA.coins * k));
    let lost = addItem(p.inv, 'coin', coins) > 0;
    lost = addItem(p.inv, 'relic', WORLD_BOSS_EXTRA.relics) > 0 || lost;
    giveEssence(this.game, p, WORLD_BOSS_EXTRA.essence);
    const slots = [levelEquipment(p, WORLD_BOSS_LEVEL, 'final_boss', true)];
    const parts = [`+${coins} 🟡`, `+${WORLD_BOSS_EXTRA.relics} 💎`];
    lost = giveSlots(p, slots, parts) || lost;
    const s = this.game.sessionOf(p.key);
    if (s) {
      this.game.toast(s, `🐉 Thưởng thêm boss thế giới: ${parts.join(' ')}`);
      if (lost) this.game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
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
    const leash = ZONE_BOSS_LEASH;
    if (!b.world && (b.returning || dHome > leash)) {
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
      if (d <= def.aggroRange && d < td && (!!b.world || Math.hypot(p.x - hx, p.y - hy) <= leash + 2)) {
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
      if (b.world) {
        // Roams: at its waypoint, heads for the next one (it becomes the new home of its leash).
        // Water between islands, a wall: given up after WORLD_BOSS_STUCK_SEC without getting closer.
        if (dHome <= 2 || b.world.stuck >= WORLD_BOSS_STUCK_SEC) {
          b.world.stuck = 0;
          b.world.at = (b.world.at + 1) % b.world.points.length;
          const nx = b.world.points[b.world.at]!;
          m.homeX = nx.x + 0.5;
          m.homeY = nx.y + 0.5;
        }
        m.ai = 'patrol';
        mobs.moveTo(m, m.homeX ?? hx, m.homeY ?? hy, mobs.speedOf(m) * 0.5 * dt);
        const after = Math.hypot(m.x - (m.homeX ?? hx), m.y - (m.homeY ?? hy));
        b.world.stuck = after < dHome - 0.01 ? 0 : b.world.stuck + dt;
        return true;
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
