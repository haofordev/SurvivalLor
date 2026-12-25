/**
 * Monster archetypes, tiers and boss phases (RPG overhaul 2026-12-18). Shared by the open-world AI (monsters.ts,
 * nests.ts, boss.ts) and the dungeon AI (dungeons.ts) through a small `Host` (how to walk, line of sight).
 *
 * - Tiers: a wild or dungeon monster may spawn elite / champion (tierChance): MONSTER_TIERS multipliers and random
 *   distinct MONSTER_MODS. swift: speed × SWIFT_MULT. frenzied: attack cooldown ÷ FRENZY_RATE. regenerating: heals
 *   REGEN_FRAC of max hp per second after REGEN_DELAY s without damage. armored: + ARMORED_BONUS armor. vampiric and
 *   venomous live in combat.ts (monsterHitsPlayer).
 * - Statuses (status.ts): ticked first every tick; stunned monsters do nothing (a wind-up or a pending slam is
 *   cancelled); slow / root scale every walking step (speedOf); a taunt overrides the target.
 * - Archetypes (MonsterDef.behavior): ranged (keep distance, dodgeable bone arrows), caster (ranged + summons),
 *   ambush (hidden until close, then a leap), brute / slam (telegraphed area hit), flyer (weaving, no crowding),
 *   retreat (ranged / caster below RETREAT_BELOW hp run for RETREAT_SEC), pack alerts (wolves).
 * - Bosses: phase 1..3 by hp (PHASE_2 / PHASE_3), fx 'phase' on change; max hp × (1 + 0.5 × (n − 1)) (≤ ×3) for n
 *   players within BOSS_SCALE_RANGE, keeping the hp fraction.
 */
import {
  MONSTERS,
  MONSTER_MODS,
  MONSTER_TIERS,
  PLAYER_RADIUS,
  monsterLevel,
  moveCircle,
  statusIds,
  tierChance,
  type BiomeId,
  type MonsterDef,
  type MonsterKind,
  type MonsterMod,
  type MonsterTier,
} from '../../shared/index';
import { MONSTER_ECOLOGY, type CollisionWorld } from '../../shared/index';
import { isBossKind, monsterHitsPlayer } from './combat';
import { eliteDashBusy, tryEliteDash } from './eliteDash';
import { isHostileTo } from './hostility';
import { alertPackmates, cancelTraits, traitBusy, traitEngage } from './monsterAiTraits';
import type { Game } from './game';
import { PHASE_2, PHASE_3 } from './bossPhases';
import { monsterRadius, type Monster } from './monsters';
import { zoneOf, type Player } from './players';
import { applyStatus, canBeTargeted, monsterDisabled, monsterMoveMult, tickMonsterStatus } from './status';
import { round2 } from './util';

// ---------------------------------------------------------------- Numbers (chosen 2026-12-18)

export const SWIFT_MULT = 1.3;
export const FRENZY_RATE = 1.4;
export const REGEN_FRAC = 0.02;
export const REGEN_DELAY = 3;
export const ARMORED_BONUS = 40;
/** Nest guards roll tiers at this fraction of the wild chance. */
export const NEST_TIER_FACTOR = 0.5;
/** A monster arrow misses a player who moved farther than this from where it was aimed. */
export const DODGE_RADIUS = 0.7;
/** Ranged / caster monsters below this hp fraction run away for RETREAT_SEC (at most every RETREAT_EVERY s). */
export const RETREAT_BELOW = 0.2;
export const RETREAT_SEC = 2.5;
export const RETREAT_EVERY = 10;
/** Ambusher leap: tiles / s, and it stops this short of its target. */
export const LEAP_SPEED = 12;
const LEAP_STOP = 0.9;
/** An ambusher with nobody to fight for this long hides again. */
export const REHIDE_SEC = 6;
/** Wolves alert pack members within this many tiles; the alert lasts PACK_SEC. */
export const PACK_RANGE = 6;
export const PACK_SEC = 8;
/** Bats weave sideways this far (tiles) while chasing, WEAVE_HZ times a second. */
const WEAVE_AMP = 0.8;
const WEAVE_HZ = 1.3;
/** Bosses count players within this range for their hp scaling. */
export const BOSS_SCALE_RANGE = 20;
export const BOSS_SCALE_PER_PLAYER = 0.5;
export const BOSS_SCALE_MAX = 3;
/** Slam poison: dps = this × the monster's hit. */
const SLAM_POISON_DPS = 0.25;

// ---------------------------------------------------------------- Spawn: fields, tiers

export function behaviorOf(kind: MonsterKind): NonNullable<MonsterDef['behavior']> {
  const def = MONSTERS[kind];
  if (def.behavior) return def.behavior;
  return kind === 'bat' ? 'flyer' : 'melee';
}

/** RPG fields every new monster gets (monsters.ts create). */
export function initRpg(m: Monster, level: number): void {
  const def = MONSTERS[m.kind];
  m.status = [];
  m.cc = {};
  m.armor = def.armor ?? 0;
  m.baseLv = Math.max(1, Math.floor(level));
  m.lv = m.baseLv;
  m.ai = 'idle';
  m.prevHp = m.hp;
  if (behaviorOf(m.kind) === 'ambush') m.hidden = true;
  if (def.boss || def.nestBoss || def.dungeonBoss) m.phase = 1;
}

/** Random source of tier rolls at spawn (tests pin it: setTierRandom(() => 1) = never tiered). */
let tierRandom: () => number = () => Math.random();
export function setTierRandom(fn: (() => number) | null): void {
  tierRandom = fn ?? (() => Math.random());
}

/** Elite / champion roll (undefined = normal). `factor` scales both chances (nest guards: NEST_TIER_FACTOR). */
export function rollTier(day: number, floor: number, rand: () => number = tierRandom, factor = 1): MonsterTier | undefined {
  const c = tierChance(day, floor);
  const r = rand();
  if (r < c.champion * factor) return 'champion';
  if (r < (c.champion + c.elite) * factor) return 'elite';
  return undefined;
}

/** Upgrades a fresh monster to `tier`: stat multipliers, random distinct mods, armor, level. */
export function applyTier(m: Monster, tier: MonsterTier, rand: () => number = Math.random): void {
  const t = MONSTER_TIERS[tier];
  m.tier = tier;
  m.maxHp = Math.max(1, Math.round(m.maxHp * t.hp));
  m.hp = m.maxHp;
  m.prevHp = m.hp;
  m.dmgMult *= t.damage;
  const pool = Object.keys(MONSTER_MODS) as MonsterMod[];
  const mods: MonsterMod[] = [];
  while (mods.length < t.mods && pool.length) mods.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  m.mods = mods;
  if (mods.includes('armored')) m.armor = (m.armor ?? 0) + ARMORED_BONUS;
  m.lv = monsterLevel(m.baseLv ?? 1, tier);
}

export function hasMod(m: Monster, mod: MonsterMod): boolean {
  return !!m.mods && m.mods.includes(mod);
}

/** Walking speed of `m` whose base speed is `base`: tier, swift, statuses (0 when stunned / rooted). */
export function moveSpeed(m: Monster, base: number, now: number): number {
  let s = base;
  if (m.tier) s *= MONSTER_TIERS[m.tier].speed;
  if (hasMod(m, 'swift')) s *= SWIFT_MULT;
  return s * monsterMoveMult(m, now);
}

/** Attack rate multiplier (frenzied). */
export function attackRate(m: Monster): number {
  return hasMod(m, 'frenzied') ? FRENZY_RATE : 1;
}

// ---------------------------------------------------------------- Ecology

/** Biome of an open-world tile: the home site (or house) region it lies in, else 'wild'. */
export function biomeAt(game: Game, x: number, y: number, radius: number): BiomeId | 'wild' {
  let best: BiomeId | 'wild' = 'wild';
  let bestD = radius;
  for (const s of game.sites.list()) {
    const d = Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y);
    if (d <= bestD) {
      bestD = d;
      best = s.biome;
    }
  }
  return best;
}

/** A kind for an open-world spawn on a tile of `biome` (MONSTER_ECOLOGY), filtered by minDay and nightOnly. */
export function ecologyKind(biome: BiomeId | 'wild', night: boolean, day: number, rand: () => number = Math.random): MonsterKind {
  const table = MONSTER_ECOLOGY[biome][night ? 'night' : 'day'];
  const kinds = (Object.keys(table) as MonsterKind[]).filter((k) => {
    const d = MONSTERS[k];
    if ((d.minDay ?? 1) > day) return false;
    if (!night && d.nightOnly) return false;
    return (table[k] ?? 0) > 0;
  });
  if (!kinds.length) return night ? 'zombie' : 'wolf';
  let total = 0;
  for (const k of kinds) total += table[k]!;
  let r = rand() * total;
  for (const k of kinds) {
    r -= table[k]!;
    if (r < 0) return k;
  }
  return kinds[kinds.length - 1];
}

// ---------------------------------------------------------------- Per tick, before the AI

/**
 * Statuses, hurt tracking, regenerating. Returns false when the monster must skip its AI this tick: it died of a
 * status (removed from `map`), or it is stunned (its wind-up / slam / leap are cancelled).
 */
export function preTick(game: Game, m: Monster, map: Map<string, Monster>, dt: number): boolean {
  const now = game.world.simTime;
  if (m.prevHp !== undefined && m.hp < m.prevHp - 1e-9) m.lastHurt = now;
  tickMonsterStatus(game, m, now);
  if (map.get(m.id) !== m || m.hp <= 0) return false;
  if (hasMod(m, 'regenerating') && m.hp < m.maxHp && now - (m.lastHurt ?? -1e9) >= REGEN_DELAY) {
    m.hp = Math.min(m.maxHp, m.hp + m.maxHp * REGEN_FRAC * dt);
  }
  // Bestiary regeneration (trolls, hydra): always on, stopped for REGEN_FIRE_STOP_SEC by a fire hit (combat.ts damageMonster).
  const regen = MONSTERS[m.kind].regen;
  if (regen && m.hp < m.maxHp && (m.fireUntil ?? -1e9) <= now) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * regen * dt);
  m.prevHp = m.hp;
  if (monsterDisabled(m, now)) {
    cancelTraits(m);
    game.mobs.cancelWindup(m);
    m.slam = undefined;
    m.leap = undefined;
    return false;
  }
  return true;
}

/** Call after any AI that may lower hp itself (none today); keeps prevHp in step with self-heals. */
export function syncHp(m: Monster): void {
  m.prevHp = m.hp;
}

/** The living player `m` is taunted by, on its map; undefined when none. */
export function tauntedBy(game: Game, m: Monster, now: number): Player | undefined {
  const key = m.tauntKey && (m.tauntUntil ?? 0) > now ? m.tauntKey : undefined;
  if (!key) return undefined;
  const p = game.players.get(key);
  if (!p || !canBeTargeted(p, m, now) || zoneOf(p) !== m.zone || !game.sessionOf(p.key)?.inWorld) return undefined;
  return p;
}

// ---------------------------------------------------------------- Bosses: phases and multiplayer hp

export function phaseFor(frac: number): number {
  return frac > PHASE_2 ? 1 : frac > PHASE_3 ? 2 : 3;
}

/** Updates m.phase from its hp; on a change sends fx 'phase' and a text. Returns the phase. */
export function updatePhase(game: Game, m: Monster): number {
  const ph = phaseFor(m.hp / m.maxHp);
  const old = m.phase ?? 1;
  m.phase = ph;
  if (ph !== old && ph > old) {
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'phase', x: round2(m.x), y: round2(m.y), amount: ph }, m.zone);
    const text = ph === 2 ? '⚠ Giai đoạn 2!' : '🔥 Giai đoạn cuối!';
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1.3), text }, m.zone);
  }
  return ph;
}

export function bossHpFactor(n: number): number {
  return Math.min(BOSS_SCALE_MAX, 1 + BOSS_SCALE_PER_PLAYER * Math.max(0, n - 1));
}

/**
 * Multiplayer hp scaling of a boss: living players of its map within BOSS_SCALE_RANGE. When their count changes,
 * max hp = base × bossHpFactor(n), the hp fraction kept. A boss nobody is near keeps its last scale.
 */
export function scaleBossHp(m: Monster, players: Player[]): void {
  let n = 0;
  for (const p of players) if (!p.dead && zoneOf(p) === m.zone && Math.hypot(p.x - m.x, p.y - m.y) <= BOSS_SCALE_RANGE) n++;
  if (n === 0) return;
  if (m.baseMaxHp === undefined) {
    m.baseMaxHp = m.maxHp;
    m.bossN = 1;
  }
  if (n === m.bossN) return;
  const frac = m.hp / m.maxHp;
  m.bossN = n;
  m.maxHp = Math.max(1, Math.round(m.baseMaxHp * bossHpFactor(n)));
  m.hp = Math.max(1, frac * m.maxHp);
  m.prevHp = m.hp;
}

/** Bosses: phase + hp scaling. Call once per tick for every boss, before its AI. */
export function bossTick(game: Game, m: Monster, players: Player[]): void {
  if (!isBossKind(m.kind)) return;
  scaleBossHp(m, players);
  updatePhase(game, m);
}

// ---------------------------------------------------------------- Archetypes

/** What the archetype code needs from the map the monster lives on. */
export interface Host {
  game: Game;
  zone?: string;
  /** Collision of this map (plain slides: charges, knockback, burrowing; monsterAiTraits.ts). */
  collide: CollisionWorld;
  /** Walks toward (x, y) at most `step` tiles (open world: buildings in the way get hit; dungeon: along corridors). */
  moveTo(m: Monster, x: number, y: number, step: number): void;
  /** Walks straight away from (x, y). */
  moveAway(m: Monster, x: number, y: number, step: number): void;
  /** Nothing blocks a shot from (x0, y0) to (x1, y1). */
  los(x0: number, y0: number, x1: number, y1: number): boolean;
  /** Something stands between m and p that melee may not cross (none since build mode 2026-12-18: always false in the open world). */
  separated(m: Monster, p: Player): boolean;
  /** p may be hit by m right now (alive, same map, not sheltered). */
  canHit(m: Monster, p: Player): boolean;
  /** Walking speed of m this tick (statuses and tiers included). */
  speed(m: Monster): number;
  /** Adds a summoned minion near (x, y); null when no room. */
  summon(kind: MonsterKind, x: number, y: number, by: Monster): Monster | null;
  /** Living monsters of this map. */
  monsters(): Iterable<Monster>;
  /** Those whose centre is within r tiles of (x, y). */
  near(x: number, y: number, r: number): Monster[];
}

export function openWorldHost(game: Game): Host {
  const mobs = game.mobs;
  return {
    game,
    collide: game.world,
    moveTo: (m, x, y, step) => mobs.moveTo(m, x, y, step),
    moveAway: (m, x, y, step) => {
      // Straight back (backing off never hits a building).
      if (!(step > 0)) return;
      const d = Math.hypot(m.x - x, m.y - y) || 1;
      const r = monsterRadius(m.kind);
      const res = moveCircle(game.world, m.x, m.y, ((m.x - x) / d) * step, ((m.y - y) / d) * step, r, true);
      m.x = res.x;
      m.y = res.y;
    },
    los: () => true,
    separated: () => false,
    canHit: (m, p) =>
      canBeTargeted(p, m, game.world.simTime) &&
      isHostileTo(m, p, game.world.simTime) &&
      !p.dungeon &&
      !!game.sessionOf(p.key)?.inWorld &&
      (!!m.raidCoreId || !mobs.isSheltered(p)),
    speed: (m) => mobs.speedOf(m),
    summon: (kind, x, y, by) => {
      let made: Monster | null = null;
      mobs.spawnAround(kind, x, y, 1, 1.2, 2.8, {
        noBurn: true,
        minionOf: by.id,
        level: by.baseLv,
        onSpawn: (z) => {
          made = z;
        },
      });
      return made;
    },
    monsters: () => game.monsters.values(),
    near: (x, y, r) => game.monsters.within(x, y, r),
  };
}

/** Telegraphs + stores a slam of `def.slam` (brute: around itself; others: at the target). */
function startSlam(host: Host, m: Monster, target: Player, now: number): void {
  const def = MONSTERS[m.kind];
  const sl = def.slam!;
  const self = behaviorOf(m.kind) === 'brute';
  const x = self ? m.x : target.x;
  const y = self ? m.y : target.y;
  m.slam = { x, y, r: sl.r, at: now + sl.warn, mult: sl.mult, status: sl.status, statusDur: sl.statusDur };
  m.nextSlam = now + sl.every / attackRate(m);
  m.ai = 'skill';
  m.a = Math.atan2(target.y - m.y, target.x - m.x);
  host.game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r: sl.r, dur: round2(sl.warn) }, host.zone);
  if (!self) host.game.sendNear(m.x, m.y, { t: 'fx', kind: 'bolt', x: round2(m.x), y: round2(m.y), x2: round2(x), y2: round2(y), dur: round2(sl.warn) }, host.zone);
}

/** Lands a pending slam: every hittable player within r takes mult × the monster's hit (+ status, poison cloud). */
function landSlam(host: Host, m: Monster, players: Iterable<Player>): void {
  const s = m.slam!;
  m.slam = undefined;
  const game = host.game;
  const hit = MONSTERS[m.kind].damage * m.dmgMult * s.mult;
  if (s.status === 'poison') game.sendNear(s.x, s.y, { t: 'fx', kind: 'poison', x: round2(s.x), y: round2(s.y), r: s.r, dur: 1.5 }, host.zone);
  else game.sendNear(s.x, s.y, { t: 'fx', kind: 'burst', x: round2(s.x), y: round2(s.y), r: s.r }, host.zone);
  game.minions.areaHit(m, s.x, s.y, s.r, hit);
  for (const p of players) {
    if (p.dead || zoneOf(p) !== host.zone || Math.hypot(p.x - s.x, p.y - s.y) > s.r + PLAYER_RADIUS * 0.5) continue;
    if (!host.canHit(m, p)) continue;
    monsterHitsPlayer(game, m, p, hit, `${m.kind} slam`, { noOnHit: !!s.status });
    if (s.status && !p.dead) applyStatus(game, { kind: 'player', p }, s.status, s.statusDur ?? 4, MONSTERS[m.kind].damage * m.dmgMult * SLAM_POISON_DPS, m.id);
  }
}

/**
 * A pending slam or leap: true while it takes the tick (the monster stands or leaps). Call every tick before the
 * monster's targeting (a slam lands even if the monster lost its target).
 */
export function archetypeBusy(host: Host, m: Monster, players: Iterable<Player>, dt: number): boolean {
  const now = host.game.world.simTime;
  if (eliteDashBusy(host, m, players, dt)) return true; // agent W: elite / champion dash (eliteDash.ts)
  if (traitBusy(host, m, players, dt)) return true; // bestiary: charge, eruption, underground, thief flight (monsterAiTraits.ts)
  if (m.slam) {
    if (now < m.slam.at) return true;
    landSlam(host, m, players);
    return true;
  }
  if (m.leap) {
    const l = m.leap;
    const d = Math.hypot(l.x - m.x, l.y - m.y);
    if (d > 0.15 && now < l.until) {
      const bx = m.x;
      const by = m.y;
      host.moveTo(m, l.x, l.y, LEAP_SPEED * dt * monsterMoveMult(m, now));
      if (Math.hypot(m.x - bx, m.y - by) > 1e-3) return true;
    }
    m.leap = undefined;
    m.nextAttack = Math.min(m.nextAttack, now); // swings right after landing
    return false;
  }
  return false;
}

/**
 * Hidden ambusher: stays hidden (and still) until a hittable player is within ambushRange, then reveals itself and
 * leaps at them. Returns true while it stays hidden (the caller does nothing else this tick).
 */
export function ambushCheck(host: Host, m: Monster, players: Iterable<Player>): boolean {
  if (!m.hidden) return false;
  const def = MONSTERS[m.kind];
  const range = def.ambushRange ?? 4;
  let best: Player | null = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.dead || !host.canHit(m, p)) continue;
    const d = Math.hypot(p.x - m.x, p.y - m.y);
    if (d <= range && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (!best) {
    m.ai = 'idle';
    return true;
  }
  reveal(host, m, best, bestD);
  return false;
}

/** Reveals an ambusher and starts its leap at `p` (fx 'dash'). */
export function reveal(host: Host, m: Monster, p: Player, d: number): void {
  const now = host.game.world.simTime;
  m.hidden = false;
  m.idleSince = undefined;
  m.targetKey = p.key;
  const leap = Math.min(MONSTERS[m.kind].leap ?? 4, Math.max(0, d - LEAP_STOP));
  if (leap > 0.3 && d > 1e-6) {
    const ux = (p.x - m.x) / d;
    const uy = (p.y - m.y) / d;
    const x = m.x + ux * leap;
    const y = m.y + uy * leap;
    m.leap = { x, y, until: now + leap / LEAP_SPEED + 0.3 };
    m.a = Math.atan2(uy, ux);
    host.game.sendNear(m.x, m.y, { t: 'fx', kind: 'dash', x: round2(m.x), y: round2(m.y), x2: round2(x), y2: round2(y), dur: round2(leap / LEAP_SPEED) }, host.zone);
  }
  host.game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1), text: '❗' }, host.zone);
  m.ai = 'chase';
}

/** No target this tick: ambushers hide again after REHIDE_SEC. */
export function onIdle(m: Monster, now: number): void {
  if (behaviorOf(m.kind) !== 'ambush' || m.hidden) return;
  m.idleSince ??= now;
  if (now - m.idleSince >= REHIDE_SEC) {
    m.hidden = true;
    m.idleSince = undefined;
  }
}

/** A monster arrow / dark bolt: flies to where the target stands now; hits on arrival only if they are still there. */
export function fireBolt(host: Host, m: Monster, target: Player, dmg: number): void {
  const game = host.game;
  const def = MONSTERS[m.kind];
  const speed = def.ranged?.speed ?? 8;
  const sx = m.x;
  const sy = m.y;
  const tx = target.x;
  const ty = target.y;
  const dur = Math.hypot(tx - sx, ty - sy) / speed;
  const key = target.key;
  const zone = host.zone;
  game.sendNear(sx, sy, {
    t: 'fx', kind: 'bone', x: round2(sx), y: round2(sy), x2: round2(tx), y2: round2(ty), dur: round2(dur),
    ...(behaviorOf(m.kind) === 'caster' ? { text: 'dark' } : {}),
  }, zone);
  game.projectiles.add(dur, () => {
    const p = game.players.get(key);
    if (!p || p.dead || zoneOf(p) !== zone) return;
    if (Math.hypot(p.x - tx, p.y - ty) > DODGE_RADIUS) return; // dodged
    if (!host.canHit(m, p)) return;
    monsterHitsPlayer(game, m, p, dmg, `${m.kind} shot`);
  });
}

/** Living minions summoned by m on its map. */
function minionCount(host: Host, m: Monster): number {
  let n = 0;
  for (const x of host.monsters()) if (x.minionOf === m.id && x.hp > 0) n++;
  return n;
}

/** Caster summons: every summon.every s while it has fewer than summon.max living minions. */
function trySummon(host: Host, m: Monster, now: number): void {
  const sm = MONSTERS[m.kind].summon;
  if (!sm) return;
  if (m.nextSummon === undefined) m.nextSummon = now + sm.every * 0.3;
  if (now < m.nextSummon) return;
  m.nextSummon = now + sm.every;
  const room = Math.min(sm.n, sm.max - minionCount(host, m));
  let made = 0;
  for (let i = 0; i < room; i++) {
    const z = host.summon(sm.kind, m.x, m.y, m);
    if (!z) continue;
    z.minionVanish = true;
    made++;
    host.game.sendNear(z.x, z.y, { t: 'fx', kind: 'summon', x: round2(z.x), y: round2(z.y) }, host.zone);
  }
  if (made) host.game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1), text: '💀 Trỗi dậy!' }, host.zone);
}

/**
 * Archetype behaviour against `target` (center distance `dist`). True = handled this tick (the caller does nothing
 * else); false = plain melee (the caller chases and swings).
 */
export function archetypeEngage(host: Host, m: Monster, target: Player, dist: number, dt: number): boolean {
  const game = host.game;
  const now = game.world.simTime;
  const def = MONSTERS[m.kind];
  const beh = behaviorOf(m.kind);
  const separated = host.separated(m, target);
  if (!separated && tryEliteDash(host, m, target, dist)) return true; // agent W: elite / champion dash (eliteDash.ts)
  if (!separated && traitEngage(host, m, target, dist, dt)) return true; // bestiary: burrow, charge, heal, flee (monsterAiTraits.ts)

  // A burrower's slam is its eruption (monsterAiTraits.ts), not a slam from where it stands.
  if (def.slam && !separated && !def.burrow) {
    if (m.nextSlam === undefined) m.nextSlam = now + def.slam.every * 0.4;
    if (now >= m.nextSlam && dist <= def.slam.range) {
      startSlam(host, m, target, now);
      return true;
    }
  }

  if (beh === 'ranged' || beh === 'caster' || (beh === 'healer' && def.ranged)) {
    const r = def.ranged;
    if (!r) return false;
    if (beh === 'caster') trySummon(host, m, now);
    if (m.hp < m.maxHp * RETREAT_BELOW && now >= (m.nextRetreat ?? 0)) {
      m.retreatUntil = now + RETREAT_SEC;
      m.nextRetreat = now + RETREAT_EVERY;
    }
    if (now < (m.retreatUntil ?? 0)) {
      m.ai = 'retreat';
      host.moveAway(m, target.x, target.y, host.speed(m) * dt);
      return true;
    }
    if (separated) return false; // (dungeon hosts only) walk up like anyone
    const clear = host.los(m.x, m.y, target.x, target.y);
    const step = host.speed(m) * dt;
    if (dist < r.keepAway - 0.6 && clear) {
      m.ai = 'retreat';
      host.moveAway(m, target.x, target.y, step);
    } else if (dist > r.range - 0.3 || !clear) {
      m.ai = 'chase';
      host.moveTo(m, target.x, target.y, step);
    } else {
      m.ai = 'attack';
    }
    m.a = Math.atan2(target.y - m.y, target.x - m.x);
    if (dist <= r.range && clear && now >= m.nextAttack && host.canHit(m, target)) {
      m.nextAttack = now + def.attackCooldown / attackRate(m);
      fireBolt(host, m, target, def.damage * m.dmgMult);
    }
    return true;
  }

  if (beh === 'flyer') {
    const reach = PLAYER_RADIUS + monsterRadius(m.kind) + 0.4;
    if (dist <= reach || separated) return false;
    const ux = (target.x - m.x) / dist;
    const uy = (target.y - m.y) / dist;
    const off = Math.sin(now * Math.PI * 2 * WEAVE_HZ + (m.weave ?? 0)) * WEAVE_AMP * Math.min(1, dist / 3);
    m.ai = 'chase';
    host.moveTo(m, target.x - uy * off, target.y + ux * off, host.speed(m) * dt);
    return true;
  }
  return false;
}

/** Wolves: the one that just picked `p` alerts idle pack members within PACK_RANGE. */
export function alertPack(host: Host, m: Monster, p: Player): void {
  if (m.packId) alertPackmates(host, m, p); // bestiary packs (monsterAiTraits.ts)
  if (m.kind !== 'wolf' && m.kind !== 'corrupted_wolf') return;
  const now = host.game.world.simTime;
  for (const o of host.near(m.x, m.y, PACK_RANGE)) {
    if (o === m || (o.kind !== 'wolf' && o.kind !== 'corrupted_wolf') || o.huntKey || o.raidCoreId || o.leaving) continue;
    if (o.packKey && (o.packUntil ?? 0) > now) continue;
    o.packKey = p.key;
    o.packUntil = now + PACK_SEC;
  }
}

/** Serialized RPG fields of a monster (MonsterState). */
export function rpgState(m: Monster, now: number): {
  tier?: MonsterTier; mods?: MonsterMod[]; lv?: number; st?: ReturnType<typeof statusIds>; phase?: number; hide?: boolean; minion?: boolean;
} {
  const o: ReturnType<typeof rpgState> = {};
  if (m.tier) o.tier = m.tier;
  if (m.mods && m.mods.length) o.mods = m.mods;
  if (m.lv) o.lv = m.lv;
  const st = statusIds(m.status, now);
  if (st) o.st = st;
  if (m.phase) o.phase = m.phase;
  if (m.hidden) o.hide = true;
  if (m.minionOf) o.minion = true;
  return o;
}
