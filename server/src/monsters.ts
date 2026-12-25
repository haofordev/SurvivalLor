/**
 * Monster spawning and AI: zombies at night (away from homes), wolves in forests, night / Blood Moon
 * raiders sent against home cores (bloodmoon.ts), days 1–2 hunters, lair-free wild spawns and the boss
 * (boss.ts). Non-boss monsters get stronger every day (monsterScale, fixed at spawn).
 * Build mode (2026-12-18, shared/build.ts): no fences. Raiders walk to their core along a cost field where
 * monster-blocking buildings are passable at a cost (raidField) and hit the building that blocks their next step
 * (raidBuildingDamage); any monster blocked by a building while chasing hits it too. After RAID_BUILDING_HITS
 * building hits a monster gives up and leaves (LEAVE_SEC / LEAVE_DIST).
 * Days 1..EARLY_DAYS: a player inside their own safe zone (SAFE_RADIUS) is "sheltered": only night raiders attack
 * them, and every monster hunting them gives up (see recruitHunters / HUNT_ALERT_RANGE).
 */
import { paths } from './perf';
import { neutralCalm } from './monsterAiTraits';
import { onTrialWraithDeath, spawnTrialWraiths, trialWraithTick } from './trialWraith';
import { levelEquipment } from './worldLevel';
import { putSlot } from './util';
import {
  SLEEP_TICKS,
  SLEEP_AT,
  WAKE_AT,
  BOSS_SKILLS,
  BUILDINGS,
  BUILD_MENU,
  COMBAT,
  EARLY_DAYS,
  HOME_BIOME_RADIUS,
  HOME_CLAIM_RADIUS,
  HUNT_ALERT_RANGE,
  LEAVE_DIST,
  LEAVE_SEC,
  MONSTERS,
  MONSTER_RADIUS,
  NIGHT_QUIET_MARGIN,
  PASSIVE_ANIMALS_PER_PLAYER,
  PLAYER_RADIUS,
  RAID_BUILDING_HITS,
  RAID_MARK_SEC,
  Terrain,
  bossReach,
  circleBlocked,
  inDangerZone,
  isNight,
  GUARDIAN_LEVEL,
  LAIR_BOSS_HP,
  eliteDay,
  guardianScale,
  worldMonster,
  monsterWindup,
  moveCircle,
  raidBuildingDamage,
  tileBlocked,
  LAYERS,
  layerAt,
  sameLayer,
  type BiomeId,
  type BuildingType,
  type FactionId,
  type LayerId,
  type MonsterKind,
  type MonsterState,
  zoneAt,
  zonedMap,
  RARE_ANNOUNCE_RANGE,
  addItem,
  ITEMS,
} from '../../shared/index';
import { pickWildKind } from './ecology';
import { isHostileTo } from './hostility';
import { buildingDist } from './rooms';
import { raiderAtHouse } from './playerHouse';
/** No spawns within an outpost / waystone radius + this many tiles (nearSafePlace). */
export const SAFE_PLACE_SPAWN_GAP = 16;
import { placeLevelAt, zoneLevelOf } from './worldLevel';
import { ENEMY_ATTACK, OPEN_WORLD_SPEED_MAX, enemyPattern } from '../../shared/index'; // agent W (2026-12-18)
import type { CcMemory, MonsterMod, MonsterTier, StatusId, StatusInst } from '../../shared/index';
import { bossRage, isEnraged } from './bossSkills';
import {
  alertPack,
  ambushCheck,
  applyTier,
  archetypeBusy,
  archetypeEngage,
  attackRate,
  behaviorOf,
  biomeAt,
  bossTick,
  ecologyKind,
  initRpg,
  moveSpeed,
  onIdle,
  openWorldHost,
  preTick,
  rollTier,
  rpgState,
  tauntedBy,
  type Host,
} from './monsterai';
import { isStaggered, poiseFrac } from './action';
import { damageMonster, isBossKind, monsterHitsPlayer } from './combat';
import type { Game } from './game';
import { raidDamage } from './lifecycle';
import { zoneOf, type Player } from './players';
import { untouchable } from './protection';
import { canBeTargeted } from './status';
import { round1, round2 } from './util';
import type { Building } from './world';

export interface Monster {
  id: string;
  kind: MonsterKind;
  x: number;
  y: number;
  a: number;
  hp: number;
  maxHp: number;
  /** Attack damage multiplier fixed at spawn (monsterScale; 1 for the boss). */
  dmgMult: number;
  /** simTime when the next attack is allowed. */
  nextAttack: number;
  wanderDir: number;
  wanderUntil: number;
  wandering: boolean;
  /** While simTime < steerUntil, walk at an angle to get around an obstacle. */
  steerSide: number;
  steerUntil: number;
  /** Passive damage (sunlight, spikes) not yet shown as fx. */
  fxAcc: number;
  /** Night / Blood Moon raider: heads for this home core. */
  raidCoreId?: string;
  /** Does not burn in daylight (boss summons, night hunters). */
  noBurn?: boolean;
  /** Days 1–2 hunter: chases this player (account key) while they are outside their safe zone. */
  huntKey?: string;
  /** Night stalker (NIGHT_STALK_*): hunts huntKey any day while it is night; back home (a claim), it raids that core. */
  stalker?: boolean;
  /** Building hits so far (raids, or blocked while chasing); at RAID_BUILDING_HITS the monster leaves. */
  raidHits: number;
  /** Far from every player (MonsterSystem.due): thinks less often; which ticks, and the time not yet simulated. */
  asleep?: boolean;
  sleepDt?: number;
  phase0: number;
  /** Core of the home whose building it hit last, and when (simTime): counts as attacking that home for RAID_MARK_SEC (MonsterState.raid). */
  hitCoreId?: string;
  hitCoreAt?: number;
  /** Gave up: walks away from (x, y) without attacking, despawns at `until` or LEAVE_DIST beyond r. */
  leaving?: { x: number; y: number; r: number; until: number };
  /**
   * Dungeon monsters (dungeons.ts) only: the floor they live on (`${dungeonId}:${floor}`). They are kept in that
   * floor's own map, never in game.monsters, and run the dungeon AI. Missing = an open-world monster.
   */
  zone?: string;
  /** Moved by a trial of the gods (godTrials.ts): no AI of its own. */
  scripted?: boolean;
  /** Dungeon AI: account key of the player it is chasing. */
  targetKey?: string;
  /** Dungeon AI: spawn tile centre (the boss keeps close to it). */
  homeX?: number;
  homeY?: number;
  /**
   * Melee wind-up (attack telegraph, MonsterState.wind): the hit on player windKey lands at simTime windUntil if they
   * are still within windReach + COMBAT.windupReachSlack; then windCd of cooldown.
   */
  windUntil?: number;
  windKey?: string;
  windReach?: number;
  windDmg?: number;
  windCd?: number;
  /** Its start, when the facing locks, the pattern (ENEMY_ATTACK) and the extra swings still to come. */
  windFrom?: number;
  windLock?: number;
  windMore?: number;
  /** Poise damage taken, when last; staggered until; no poise damage until (action.ts poiseHit). */
  poise?: number;
  poiseAt?: number;
  stagUntil?: number;
  poiseImmune?: number;
  // ---------------------------------------------------------------- RPG overhaul 2026-12-18
  // Shared by both server work streams: status.ts (statuses, CC) and the monster AI / tiers. Optional so existing
  // spawn code keeps compiling; treat missing as empty / none.
  /** Active statuses (shared/status.ts); ticked by server/src/status.ts tickMonsterStatus. */
  status?: StatusInst[];
  /** CC diminishing-returns memory (shared/status.ts ccDuration). */
  cc?: CcMemory;
  /** Elite / champion (MONSTER_TIERS) and its modifiers. */
  tier?: MonsterTier;
  mods?: MonsterMod[];
  /** Level of its place (worldLevel.ts), without the tier bonus: scaling, XP, loot. */
  baseLv?: number;
  /** Level shown to clients (monsterLevel). */
  lv?: number;
  /** Armor points (MonsterDef.armor + 'armored' mod), used by armorMult. */
  armor?: number;
  /** Boss phase 1..3. */
  phase?: number;
  /** Ambusher still hidden (MonsterState.hide). */
  hidden?: boolean;
  /** Summoned minion (no drops); summoner id. */
  minionOf?: string;
  /** AI state (monster archetypes): idle / patrol / chase / attack / skill / retreat / return. */
  ai?: 'idle' | 'patrol' | 'chase' | 'attack' | 'skill' | 'retreat' | 'return';
  /** Archetype timers (simTime): next ranged shot / slam / summon / leap. */
  nextSkill?: number;
  /** Taunt: attacks only this player (account key) until tauntUntil (simTime). */
  tauntKey?: string;
  tauntUntil?: number;
  /** simTime of the last damage taken (regenerating mod). */
  lastHurt?: number;
  // ---- monster AI runtime (monsterai.ts)
  /** hp at the end of the last tick (lastHurt detection). */
  prevHp?: number;
  /** Pending telegraphed slam (MonsterDef.slam): lands at simTime `at`. */
  slam?: { x: number; y: number; r: number; at: number; mult: number; status?: StatusId; statusDur?: number };
  nextSlam?: number;
  /** Ambusher leap in progress. */
  leap?: { x: number; y: number; until: number };
  nextSummon?: number;
  retreatUntil?: number;
  nextRetreat?: number;
  /** Ambusher: simTime since it has had nobody to fight (hides again after REHIDE_SEC). */
  idleSince?: number;
  /** Wolf pack alert: goes for this player until packUntil. */
  packKey?: string;
  packUntil?: number;
  /** Boss hp scaling: max hp for one player, and the player count it is scaled for. */
  baseMaxHp?: number;
  bossN?: number;
  /** Necromancer minion: crumbles when its summoner is gone. */
  minionVanish?: boolean;
  /** Flyer weave phase. */
  weave?: number;
  // ---- living NPCs (npcAi.ts, settlementRaids.ts, 2026-12-21)
  /** Raider of a settlement raid (location id): goes for its fixtures and people; never despawns, hunts or stalks. */
  settleId?: string;
  /** The barricade (fixture id) it must break first ('' = none), and: it got inside. */
  settleGate?: string;
  settleIn?: boolean;
  /** simTime of its last hit on them (or of its start). */
  settleAt?: number;
  /** Summoned unit of a player it fights (minions.ts), and when it looks again. */
  unitTarget?: string;
  unitPickAt?: number;
  /** NPC it is after this tick. */
  npcTarget?: string;
  /** Damage by players (account key): kill credit when an NPC finishes it. */
  hurtBy?: Map<string, number>;
  /** Own name instead of the kind's (zone bosses, zoneBosses.ts; MonsterState.name). */
  name?: string;
  // ---- bestiary traits (monsterAiTraits.ts, rework phase 6)
  /** Pack it spawned with (pack alert and pack bonus). */
  packId?: string;
  /** Neutral / any: provoked by this player until provokeUntil; nearSince = a player has stood close since. */
  provokeKey?: string;
  provokeUntil?: number;
  nearSince?: number;
  /** A fire hit stops its regeneration until then. */
  fireUntil?: number;
  /** Burrower: underground (untargetable, MonsterState.hide), dives again at upUntil, must come up by burrowUntil. */
  burrowed?: boolean;
  burrowUntil?: number;
  upUntil?: number;
  /** Burrower eruption marked at (x, y), lands at `at`. */
  erupt?: { x: number; y: number; at: number };
  /** Charge in progress: direction, starts at `start` (after the telegraph), tiles left, players already hit. */
  rush?: { ux: number; uy: number; start: number; left: number; hit: string[] };
  nextCharge?: number;
  /** Healer: pending heal on healId landing at healAt; next heal check. */
  healAt?: number;
  healId?: string;
  nextHeal?: number;
  /** Thief: coins stolen (back to the killer), fleeing since it got low. */
  stolen?: number;
  fleeing?: boolean;
  fleeUntil?: number;
  /** simTime of spawn (despawnSec). */
  bornAt?: number;
  /** Evolution trial wraith of this player (trialWraith.ts). */
  trialKey?: string;
  /** Cannot be hit now (a boss in the air, bossSkills.ts 'fly'). */
  untargetable?: boolean;
  // ---- peoples (hostility.ts, 2026-12-23)
  /** The people it serves, and 'neutral' = a patrol that fights only who hits it. */
  faction?: FactionId;
  stance?: 'neutral' | 'hostile';
  // ---- layer traits (monsterAiTraits.ts)
  /** Shock ring landing at shockAt where it was started; next one; earliest next answer to a hit. */
  shockAt?: number;
  shockX?: number;
  shockY?: number;
  nextShock?: number;
  shockHurtAt?: number;
  /** Beam in its warning: from (x, y) along (ux, uy), lands at `at`. */
  beam?: { x: number; y: number; ux: number; uy: number; at: number };
  nextBeam?: number;
  nextLob?: number;
  /** Runs away until then (after a throw). */
  dartUntil?: number;
  /** On guard until then; the riposte it owes. */
  parryUntil?: number;
  nextParry?: number;
  riposte?: { x: number; y: number; at: number };
  /** No new echo before then. */
  echoUntil?: number;
}

export interface SpawnOptions {
  raidCoreId?: string;
  noBurn?: boolean;
  huntKey?: string;
  stalker?: boolean;
  /** Spawn tile at least this far from every in-world player. */
  minPlayerDist?: number;
  /** Fixed level instead of the place's (minions: their master's, traveling boss): levelScale(level), never below the day curve. */
  level?: number;
  /** Extra HP and damage multiplier on top of the scaling. */
  power?: number;
  /** spawnAround: called with each monster it spawned (boss summons send fx 'summon'). */
  onSpawn?: (m: Monster) => void;
  /** Summoned minion of this monster id: never tiered (MonsterState.minion). */
  minionOf?: string;
  /** Never roll a tier (raiders on days 1–2, scripted spawns). */
  noTier?: boolean;
  /** The people it serves; stance 'neutral' = a patrol (hostility.ts). */
  faction?: FactionId;
  stance?: 'neutral' | 'hostile';
  /** Bestiary: spawn its pack around it (MonsterDef.pack; the ambient spawners). */
  pack?: boolean;
}

const GLOBAL_CAP = 100;
/**
 * Layers other than the surface (shared/layers.ts): own cap each, and their fauna comes from one spawner by day and by night alike:
 * up to LAYER_WILD_PER_PLAYER per player there, at most LAYER_LOCAL_MAX within ZOMBIE_LOCAL_RANGE of the one it spawns for.
 */
export const LAYER_CAP = 70;
export const LAYER_WILD_PER_PLAYER = 5;
const LAYER_LOCAL_MAX = 7;
const LAYER_SPAWN_TRIES = 3;
/** Treasure goblin loot (bestiary): coins + per level of its place, and a champion-grade equipment piece. */
const GOBLIN_COINS = 60;
const GOBLIN_COINS_PER_LV = 4;

/** Rough direction in Vietnamese for (dx, dy) (y grows southward). */
function compass(dx: number, dy: number): string {
  const a = (Math.atan2(dy, dx) * 180) / Math.PI;
  const dirs = ['đông', 'đông nam', 'nam', 'tây nam', 'tây', 'tây bắc', 'bắc', 'đông bắc'];
  return dirs[(Math.round(a / 45) + 8) % 8]!;
}
/** Ambient daytime monsters (wolves and biome kinds) at most this many per player in the world (was 1 wolf each). */
const WILD_PER_PLAYER = 1.5;
const BLOOD_MOON_CAP = 160;
const ZOMBIE_SPAWN_INTERVAL = 3;
const WOLF_SPAWN_INTERVAL = 4;
/** Passive animals (deer, survival 2026-12-18): a spawn try this often, PASSIVE_SPAWN_MIN..MAX tiles from a player. */
const PASSIVE_SPAWN_INTERVAL = 6;
const PASSIVE_SPAWN_MIN = 16;
const PASSIVE_SPAWN_MAX = 36;
/** A fleeing animal runs this much faster than it wanders (def.speed is its full run). */
const PASSIVE_WANDER_MULT = 0.3;
const ZOMBIE_LOCAL_RANGE = 25;
const DESPAWN_DIST = 50;
const SUN_DPS = 10;
/** Raiders leave their path to chase a player this close. */
const RAID_AGGRO = 6;
/** Raid waves spawn this far from the core (build mode: no fence). */
export const RAID_MIN_OUT = 16;
export const RAID_MAX_OUT = 22;
/** Raiders go for the owner instead of the core when the owner is within HOME_CLAIM_RADIUS + this of the core. */
const RAID_OWNER_MARGIN = 6;
/** ... and the raider is this close to the owner (farther: it follows the core's field). */
const RAID_OWNER_CHASE = 10;
/** Hunters keep chasing their player up to this distance. */
const HUNT_RANGE = 40;
/** Nothing spawns within HOME_CLAIM_RADIUS + this of a core. */
const HOUSE_SPAWN_GAP = 3;
const STEER_ANGLE = (75 * Math.PI) / 180;
/** Raiders walk to their core along a cost field over tiles within this range of it. */
const FIELD_RANGE = RAID_MAX_OUT + 12;
/** Seconds before a core's cost field is rebuilt (buildings get built / broken, nodes cut). */
const FIELD_TTL = 3;
/** Field cost of a straight / diagonal step, and the extra of stepping through a breakable building (+ hp / BUILDING_COST_HP). */
const STEP_COST = 10;
const DIAG_COST = 14;
export const BUILDING_PASS_COST = 60;
const BUILDING_COST_HP = 10;
const NEIGHBOURS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Cost from each tile to the tiles next to a core (Dijkstra, 8-way without cutting corners; breakable buildings cost extra). */
interface HouseField {
  at: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** -1 = blocked / unreachable. */
  dist: Int32Array;
}

/** Raiders break this building on their way (monster-blocking, not the core, not a survival-only structure). */
export function raidBreakable(type: BuildingType): boolean {
  const def = BUILDINGS[type];
  return type !== 'core' && def.blocksMonster && (!def.place || BUILD_MENU.includes(type));
}
const MAX_LIGHT = Math.max(...Object.values(BUILDINGS).map((b) => b.light ?? 0));

/** Layer of an open-world spot ('surface' on maps without layers and in the gutters between them). */
export function layerOf(p: { x: number; y: number }): LayerId {
  return layerAt(p.x, p.y) ?? 'surface';
}
export function onSurface(p: { x: number; y: number }): boolean {
  return layerOf(p) === 'surface';
}

/** No kind is bigger: how much further than its reach a query must look (SpatialMap.within goes by centres). */
export const MAX_RADIUS = Math.max(...Object.values(MONSTERS).map((d) => d.radius ?? MONSTER_RADIUS));

export function monsterRadius(kind: MonsterKind): number {
  return MONSTERS[kind].radius ?? MONSTER_RADIUS;
}

/** Snapshot of a monster; `now` = world simTime (for MonsterState.raid). */
export function monsterState(m: Monster, now: number): MonsterState {
  const st: MonsterState = { id: m.id, kind: m.kind, x: round2(m.x), y: round2(m.y), a: round2(m.a), hp: round1(Math.max(0, m.hp)), maxHp: m.maxHp, ...rpgState(m, now) };
  const raid = raidTarget(m, now);
  if (raid) st.raid = raid;
  if (m.name) st.name = m.name;
  if (m.windUntil !== undefined) {
    const e = ENEMY_ATTACK[enemyPattern(m.kind)];
    st.wind = round2(Math.max(0, m.windUntil - now));
    st.windT = round2(m.windUntil - (m.windFrom ?? now));
    st.wr = round2((m.windReach ?? 0) + COMBAT.windupReachSlack);
    st.wa = e.arc;
    if (e.heavy) st.hv = true;
  }
  if (isStaggered(m, now)) st.stg = true;
  const ps = poiseFrac(m, now);
  if (ps < 1) st.ps = round2(ps);
  const def = MONSTERS[m.kind];
  if (def.dungeonBoss ? (m.phase ?? 1) >= 3 : isEnraged(m)) st.enraged = true;
  return st;
}

/** The house this monster is attacking (see MonsterState.raid), if any. */
export function raidTarget(m: Monster, now: number): string | undefined {
  if (m.leaving) return undefined;
  if (m.hitCoreId && m.hitCoreAt !== undefined && now - m.hitCoreAt <= RAID_MARK_SEC) return m.hitCoreId;
  return m.raidCoreId;
}

function rotate(x: number, y: number, ang: number): [number, number] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [x * c - y * s, x * s + y * c];
}

/** A passive animal (MonsterDef.behavior 'passive', e.g. deer): never attacks, never hunts, raids or stalks. */
export function isPassive(m: Monster): boolean {
  return MONSTERS[m.kind].behavior === 'passive';
}

export class MonsterSystem {
  private zombieTimer = 0;
  private wolfTimer = 0;
  private passiveTimer = 0;
  private nextId = 1;
  private readonly fields = new Map<string, HouseField>();
  /** Days 1..EARLY_DAYS: players inside their own safe zone this tick (see isSheltered). */
  private readonly sheltered = new Set<Player>();
  /** Archetype host of the open world (monsterai.ts). */
  private hostCache: Host | null = null;

  constructor(private readonly game: Game) {}

  get host(): Host {
    return (this.hostCache ??= openWorldHost(this.game));
  }

  /** Walking speed of an open-world monster this tick: tier, swift mod, statuses (slow, root, stun), boss rage. */
  speedOf(m: Monster): number {
    const speed = moveSpeed(m, MONSTERS[m.kind].speed * bossRage(m).speed, this.game.world.simTime);
    // A sprinting player outruns every normal monster (agent W, shared/movement.ts OPEN_WORLD_SPEED_MAX).
    return isBossKind(m.kind) || isPassive(m) ? speed : Math.min(OPEN_WORLD_SPEED_MAX, speed);
  }

  /** Cap of the surface. */
  get cap(): number {
    return this.game.blood.isBloodNight() ? BLOOD_MOON_CAP : GLOBAL_CAP;
  }

  /** How many more monsters fit in the layer of (x, y): every layer has its own cap, so they never use up each other's. */
  roomAt(x: number, y: number): number {
    const layer = layerOf({ x, y });
    let n = 0;
    for (const m of this.game.monsters.values()) if (layerOf(m) === layer) n++;
    return (layer === 'surface' ? this.cap : LAYER_CAP) - n;
  }

  update(dt: number): void {
    const players = this.game.worldPlayers();
    this.updateSheltered(players);
    this.spawn(dt, players);
    const map = this.game.monsters;
    map.refresh();
    this.tick++;
    for (const m of [...map.values()]) {
      if (map.get(m.id) !== m) continue;
      // A necromancer's minion crumbles when its summoner is gone.
      if (m.minionOf && m.minionVanish && !map.has(m.minionOf)) {
        map.delete(m.id);
        this.game.sendNear(m.x, m.y, { t: 'fx', kind: 'summon', x: round2(m.x), y: round2(m.y) });
        continue;
      }
      const sec = this.due(m, dt, players);
      if (!sec) continue;
      bossTick(this.game, m, players);
      if (!preTick(this.game, m, map, sec)) continue; // died of a status, or stunned
      if (MONSTERS[m.kind].boss) this.game.boss.ai(m, sec, players);
      else this.updateOne(m, sec, players);
    }
    this.separate();
  }

  private tick = 0;
  /** Monsters far from everybody think in every SLEEP_TICKS-th tick only, with the time summed up; 0 = not now. */
  private due(m: Monster, dt: number, players: Player[]): number {
    const range = m.asleep ? WAKE_AT : SLEEP_AT;
    m.asleep = !MONSTERS[m.kind].boss && !players.some((p) => Math.abs(p.x - m.x) <= range && Math.abs(p.y - m.y) <= range);
    const sec = dt + (m.sleepDt ?? 0);
    if (m.asleep && (this.tick + m.phase0) % SLEEP_TICKS) {
      m.sleepDt = sec;
      return 0;
    }
    m.sleepDt = 0;
    return Math.min(sec, 0.25);
  }

  // ---------------------------------------------------------------- Safe zone (days 1–2)

  private updateSheltered(players: Player[]): void {
    this.sheltered.clear();
    const world = this.game.world;
    if (world.day > EARLY_DAYS) return;
    for (const p of players) {
      if (p.dead) continue;
      const home = world.coreOf(p.key);
      if (home && !inDangerZone(world.day, home, p.x, p.y)) this.sheltered.add(p);
    }
  }

  /**
   * Days 1..EARLY_DAYS, inside the own safe zone: no monster attacks this player except the night raiders
   * sent against houses, and monsters hunting them give up.
   */
  isSheltered(p: Player): boolean {
    return this.sheltered.has(p);
  }

  /**
   * Days 1–2, `p` is outside their safe zone: every monster within HUNT_ALERT_RANGE joins the hunt
   * (ambient monsters, hunters), except raiders, the bosses and monsters walking away / home.
   */
  recruitHunters(p: Player): void {
    for (const m of this.game.monsters.within(p.x, p.y, HUNT_ALERT_RANGE)) {
      if (m.huntKey || m.raidCoreId || m.settleId || m.leaving || m.stance === 'neutral') continue;
      const def = MONSTERS[m.kind];
      if (def.boss || def.nestBoss || def.behavior === 'passive' || !canBeTargeted(p, m, this.game.world.simTime)) continue;
      if (this.sameZone(m, p)) m.huntKey = p.key;
    }
  }

  /**
   * Night, `p` is outside every claim: ambient monsters within HUNT_ALERT_RANGE (not raiders,
   * bosses, monsters walking away) become night stalkers after them.
   */
  recruitStalkers(p: Player): void {
    for (const m of this.game.monsters.within(p.x, p.y, HUNT_ALERT_RANGE)) {
      if (m.huntKey || m.raidCoreId || m.settleId || m.leaving || m.stance === 'neutral') continue;
      const def = MONSTERS[m.kind];
      if (def.boss || def.nestBoss || def.behavior === 'passive' || !canBeTargeted(p, m, this.game.world.simTime)) continue;
      if (this.sameZone(m, p)) {
        m.huntKey = p.key;
        m.stalker = true;
      }
    }
  }

  /** Monsters never pass a zone gate: those over the border do not join a hunt. */
  private sameZone(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    const { w, h } = this.game.world;
    return !zonedMap(w, h) || zoneAt(a.x, a.y, w, h) === zoneAt(b.x, b.y, w, h);
  }

  /** The core whose claim (x, y) is inside, if any. */
  private houseAt(x: number, y: number): Building | undefined {
    return this.game.houses.claimAt(x, y);
  }

  // ---------------------------------------------------------------- Spawning

  /**
   * A new monster object with a game-wide unique id ("m<n>"), NOT added anywhere: HP = def.maxHp × hpMult,
   * damage × dmgMult. Open-world monsters go through add(); dungeons.ts keeps its own per-floor maps.
   */
  create(kind: MonsterKind, x: number, y: number, hpMult: number, dmgMult: number, level = 1): Monster {
    const maxHp = Math.max(1, Math.round(MONSTERS[kind].maxHp * hpMult));
    const m: Monster = {
      id: `m${this.nextId++}`,
      kind,
      x,
      y,
      a: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      dmgMult,
      nextAttack: 0,
      raidHits: 0,
      phase0: this.nextId % SLEEP_TICKS,
      wanderDir: Math.random() * Math.PI * 2,
      wanderUntil: 0,
      wandering: false,
      steerSide: 1,
      steerUntil: 0,
      fxAcc: 0,
      weave: (this.nextId * 2.399963) % (Math.PI * 2), // no Math.random here: keeps other rolls' sequences
    };
    initRpg(m, level);
    return m;
  }

  /**
   * Adds a monster, scaled by the level of its place (worldLevel.ts worldMonster): the day curve around homes and for everything
   * sent after a player or a home, the place's level in the wilds. The world boss has its own fixed level.
   */
  add(kind: MonsterKind, x: number, y: number, opts: SpawnOptions = {}): Monster {
    const def = MONSTERS[kind];
    const world = this.game.world;
    const forHome = !!(opts.raidCoreId || opts.huntKey || opts.stalker || def.behavior === 'passive');
    // Rework phase 5: in a ring / island zone everything (raiders and hunters too) has the zone's level there.
    const zoneLv = def.boss || def.behavior === 'passive' ? null : zoneLevelOf(world, x, y);
    const place = opts.level ?? zoneLv ?? (forHome || def.boss ? 0 : placeLevelAt(this.game, x, y));
    const scale = def.boss ? { level: GUARDIAN_LEVEL, ...guardianScale() } : worldMonster(place, world.day, isNight(world.t, this.game.dayFraction));
    const bossHp = def.nestBoss ? LAIR_BOSS_HP : 1;
    const power = opts.power && opts.power > 0 ? opts.power : 1;
    const m = this.create(kind, x, y, scale.hp * power * bossHp, scale.damage * power, scale.level);
    if (opts.raidCoreId) m.raidCoreId = opts.raidCoreId;
    if (opts.noBurn) m.noBurn = true;
    if (opts.huntKey) m.huntKey = opts.huntKey;
    if (opts.stalker) m.stalker = true;
    if (opts.minionOf) m.minionOf = opts.minionOf;
    if (opts.faction) m.faction = opts.faction;
    if (opts.stance) m.stance = opts.stance;
    // Tiers (elite / champion): never bosses, minions, scripted spawns, or raiders / hunters / stalkers on days 1–2.
    const early = world.day <= EARLY_DAYS && !!(opts.raidCoreId || opts.huntKey || opts.stalker);
    if (!def.boss && !def.nestBoss && !def.dungeonBoss && !opts.minionOf && !opts.noTier && !early) {
      const tier = rollTier(place > 0 ? eliteDay(world.day, scale.level) : world.day, 0);
      if (tier) applyTier(m, tier);
    }
    m.bornAt = world.simTime;
    this.game.monsters.set(m.id, m);
    if (def.rare && !opts.minionOf) this.announceRare(m);
    if (opts.pack && def.pack && !opts.minionOf) this.spawnPack(m, opts);
    return m;
  }

  /** A rare monster (MonsterDef.rare) appeared: system chat to every player within RARE_ANNOUNCE_RANGE. */
  private announceRare(m: Monster): void {
    const name = m.name ?? MONSTERS[m.kind].name;
    for (const s of this.game.sessions.values()) {
      const p = s.inWorld ? this.game.players.get(s.key) : undefined;
      if (!p || p.dungeon || Math.hypot(p.x - m.x, p.y - m.y) > RARE_ANNOUNCE_RANGE) continue;
      const dir = compass(m.x - p.x, m.y - p.y);
      this.game.send(s, { t: 'chat', from: 'Hệ thống', text: `✨ ${name} xuất hiện gần đây (${Math.round(Math.hypot(p.x - m.x, p.y - m.y))} ô về phía ${dir})!`, system: true });
    }
  }

  /**
   * Its pack (MonsterDef.pack) around a freshly spawned leader: pack.min..max members in all (the leader kind, if any, is the
   * first); shared packId. In the start zone the pack is at most 1 + ⌊day / 2⌋.
   */
  private spawnPack(first: Monster, opts: SpawnOptions): void {
    const def = MONSTERS[first.kind];
    const pk = def.pack!;
    const world = this.game.world;
    let n = pk.min + Math.floor(Math.random() * (pk.max - pk.min + 1));
    const start = !zonedMap(world.w, world.h) || zoneAt(first.x, first.y, world.w, world.h) === 'start';
    if (start) n = Math.min(n, 1 + Math.floor(world.day / 2));
    first.packId = `pk${first.id}`;
    const mates: MonsterKind[] = [];
    if (pk.leader && n > 1) mates.push(pk.leader);
    while (mates.length < n - 1) mates.push(first.kind);
    const room = Math.max(0, this.roomAt(first.x, first.y));
    for (const kind of mates.slice(0, room)) {
      this.spawnAround(kind, first.x, first.y, 1, 1, 3, {
        level: first.baseLv,
        noBurn: opts.noBurn,
        faction: opts.faction,
        stance: opts.stance,
        onSpawn: (z) => {
          z.packId = first.packId;
        },
      });
    }
  }

  /** Bestiary deaths handled here: the treasure goblin's loot, a trial wraith (trialWraith.ts). */
  onBestiaryDeath(m: Monster, killer: Player | undefined): void {
    const def = MONSTERS[m.kind];
    if (def.evolution) onTrialWraithDeath(this.game, m, killer);
    if (m.kind !== 'treasure_goblin' || !killer) return;
    const lv = m.baseLv ?? 1;
    const coins = GOBLIN_COINS + GOBLIN_COINS_PER_LV * lv;
    const got = coins - addItem(killer.inv, 'coin', coins);
    const slot = levelEquipment(killer, lv, 'champion');
    const put = putSlot(killer.inv, slot);
    const s = this.game.sessionOf(killer.key);
    if (s) {
      this.game.send(s, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 0.8), text: `💰 +${got} 🟡${put ? ` + ${ITEMS[slot.item].icon}` : ''}` });
      this.game.toast(s, `💰 Yêu tinh kho báu rơi ${got} xu${put ? ` và ${ITEMS[slot.item].name}` : ' (túi đầy, mất món đồ)'}!`);
    }
  }

  private spawn(dt: number, everyone: Player[]): void {
    const world = this.game.world;
    const layers = new Map<LayerId, Player[]>();
    for (const p of everyone) {
      const l = layerOf(p);
      const at = layers.get(l);
      if (at) at.push(p);
      else layers.set(l, [p]);
    }
    this.spawnLayers(dt, layers);
    // The surface, as always: only its own players and monsters count.
    const players = layers.get('surface') ?? [];
    const alive = players.filter((p) => !untouchable(p));
    // Counted only when a timer below asks.
    let onTop: Monster[] | null = null;
    const monsters = (): Monster[] => (onTop ??= [...this.game.monsters.values()].filter(onSurface));

    this.zombieTimer += dt;
    if (this.zombieTimer >= ZOMBIE_SPAWN_INTERVAL) {
      this.zombieTimer = 0;
      if (isNight(world.t, this.game.dayFraction)) {
        spawnTrialWraiths(this.game, alive); // evolution trial wraiths (trialWraith.ts)
        const blood = this.game.blood.isBloodNight();
        const limit = Math.min(10, 2 + world.day) * (blood ? 2 : 1);
        for (const p of alive) {
          if (this.nearHome(p.x, p.y)) continue; // at home only the raiders come (bloodmoon.ts)
          for (let k = 0; k < (blood ? 2 : 1); k++) {
            if (this.roomAt(p.x, p.y) <= 0) break;
            const near = this.game.monsters.within(p.x, p.y, ZOMBIE_LOCAL_RANGE).length;
            if (near < limit) this.trySpawnZombie(p, players);
          }
        }
      }
    }

    this.wolfTimer += dt;
    if (this.wolfTimer >= WOLF_SPAWN_INTERVAL) {
      this.wolfTimer = 0;
      // Ambient non-zombie monsters (wolves and the biome kinds of MONSTER_ECOLOGY's day table).
      let wild = 0;
      for (const m of monsters()) {
        if (!MONSTERS[m.kind].nightOnly && !m.huntKey && !m.raidCoreId && !m.settleId && !m.minionOf && !isBossKind(m.kind) && !isPassive(m)) wild++;
      }
      const limit = Math.max(1, Math.ceil(players.length * WILD_PER_PLAYER));
      if (alive.length && wild < limit && monsters().length < this.cap) this.trySpawnWild(alive, players);
    }

    // Passive animals (deer): day and night, up to PASSIVE_ANIMALS_PER_PLAYER per open-world player.
    this.passiveTimer += dt;
    if (this.passiveTimer >= PASSIVE_SPAWN_INTERVAL) {
      this.passiveTimer = 0;
      let animals = 0;
      for (const m of monsters()) if (isPassive(m)) animals++;
      if (alive.length && animals < PASSIVE_ANIMALS_PER_PLAYER * players.length && monsters().length < this.cap) this.trySpawnPassive(alive, players);
    }
  }

  private layerTimer = 0;
  /** Fauna of the layers below, above and beyond: by day and night, for the players who are there. */
  private spawnLayers(dt: number, layers: Map<LayerId, Player[]>): void {
    this.layerTimer += dt;
    if (this.layerTimer < WOLF_SPAWN_INTERVAL) return;
    this.layerTimer = 0;
    for (const [layer, players] of layers) {
      if (layer === 'surface') continue;
      const alive = players.filter((p) => !untouchable(p));
      let wild = 0;
      for (const m of this.game.monsters.values()) {
        if (layerOf(m) === layer && !m.settleId && !m.minionOf && !m.stance && !isBossKind(m.kind) && !isPassive(m)) wild++;
      }
      const limit = Math.ceil(players.length * LAYER_WILD_PER_PLAYER);
      for (let i = 0; i < LAYER_SPAWN_TRIES && alive.length && wild < limit; i++) {
        const p = alive[Math.floor(Math.random() * alive.length)]!;
        const near = this.game.monsters.within(p.x, p.y, ZOMBIE_LOCAL_RANGE).length;
        if (near >= LAYER_LOCAL_MAX || this.roomAt(p.x, p.y) <= 0) continue;
        if (this.trySpawnLayer(p, players)) wild++;
      }
    }
  }

  /** One wild monster of the zone's fauna 15–32 tiles from p, in the same region of the layer. */
  trySpawnLayer(p: Player, players: Player[]): Monster | null {
    const world = this.game.world;
    const night = isNight(world.t, this.game.dayFraction) || !LAYERS[layerOf(p)].sky;
    for (let i = 0; i < 25; i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = 15 + Math.random() * 17;
      const x = Math.floor(p.x + Math.cos(ang) * d) + 0.5;
      const y = Math.floor(p.y + Math.sin(ang) * d) + 0.5;
      if (!world.inBounds(Math.floor(x), Math.floor(y)) || !sameLayer(p.x, p.y, x, y)) continue;
      const kind = pickWildKind(this.game, x, y, night);
      if (!kind || !this.spawnTileOk(Math.floor(x), Math.floor(y), kind)) continue;
      if (players.some((q) => Math.hypot(q.x - x, q.y - y) < 14)) continue;
      // Without a sky there is no sun: night kinds never burn there (updateOne).
      return this.add(kind, x, y, { pack: true });
    }
    return null;
  }

  /** Within HOME_CLAIM_RADIUS + NIGHT_QUIET_MARGIN of some core: no ambient night spawns for / at such a spot. */
  nearHome(x: number, y: number): boolean {
    return this.game.houses.nearAnyHouse(x, y, NIGHT_QUIET_MARGIN);
  }

  /** Is (x, y) inside the light radius of a lit building (the house)? Zombies don't spawn there. */
  private isLit(x: number, y: number): boolean {
    for (const b of this.game.world.buildingsNear(x, y, MAX_LIGHT)) {
      const light = BUILDINGS[b.type].light;
      if (light && Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y) <= light) return true;
    }
    return false;
  }

  /** Free land tile for a monster, not near any core (nothing spawns within HOME_CLAIM_RADIUS + 3 of a core). */
  private spawnTileOk(tx: number, ty: number, kind: MonsterKind): boolean {
    const world = this.game.world;
    if (!world.inBounds(tx, ty) || tileBlocked(world, tx, ty, true) || world.buildingObjAt(tx, ty)) return false;
    if (this.game.houses.nearAnyHouse(tx + 0.5, ty + 0.5, HOUSE_SPAWN_GAP)) return false;
    if (this.nearSafePlace(tx + 0.5, ty + 0.5)) return false;
    return !circleBlocked(world, tx + 0.5, ty + 0.5, monsterRadius(kind), true);
  }

  private safePlaces: { x: number; y: number; r: number }[] | null = null;
  /**
   * Zone outposts, waystones and docks (rework phase 5, agent S): no wild or night monster spawns within the place radius +
   * SAFE_PLACE_SPAWN_GAP, so the outpost NPCs of high-level zones are not fighting all day and a waystone arrival is quiet.
   */
  nearSafePlace(x: number, y: number): boolean {
    this.safePlaces ??= (this.game.world.atlas?.locations ?? [])
      .filter((l) => l.kind === 'outpost' || l.kind === 'waystone' || l.kind === 'dock' || l.kind === 'capital')
      .map((l) => ({ x: l.x + 0.5, y: l.y + 0.5, r: l.r + SAFE_PLACE_SPAWN_GAP }));
    return this.safePlaces.some((c) => Math.hypot(c.x - x, c.y - y) < c.r);
  }

  private trySpawnZombie(p: Player, players: Player[]): void {
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = 14 + Math.random() * 6;
      const tx = Math.floor(p.x + Math.cos(ang) * d);
      const ty = Math.floor(p.y + Math.sin(ang) * d);
      if (!this.spawnTileOk(tx, ty, 'zombie')) continue;
      const x = tx + 0.5;
      const y = ty + 0.5;
      if (players.some((q) => Math.hypot(q.x - x, q.y - y) < 12)) continue;
      if (this.isLit(x, y) || this.nearHome(x, y)) continue;
      // Biome ecology (MONSTER_ECOLOGY night table): zombies mostly, plus the biome's own night monsters.
      const kind = pickWildKind(this.game, x, y, true) ?? 'zombie'; // region ecology (ecology.ts, agent W)
      if (kind !== 'zombie' && !this.spawnTileOk(tx, ty, kind)) continue;
      this.add(kind, x, y, { pack: true });
      return;
    }
  }

  /** Biome of an open-world spot for spawning (home-site region within HOME_BIOME_RADIUS, else 'wild'). */
  biomeAt(x: number, y: number): BiomeId | 'wild' {
    return biomeAt(this.game, x, y, HOME_BIOME_RADIUS);
  }

  /**
   * Ambient monster away from players: by day a kind of the tile's biome (MONSTER_ECOLOGY day table; wolves wherever the
   * ecology picks them, any ground), at night only the wolves the day table picks (the night table is used by the zombie spawner).
   */
  private trySpawnWild(alive: Player[], players: Player[]): void {
    const world = this.game.world;
    const night = isNight(world.t, this.game.dayFraction);
    for (let i = 0; i < 25; i++) {
      const p = alive[Math.floor(Math.random() * alive.length)];
      const ang = Math.random() * Math.PI * 2;
      const d = 16 + Math.random() * 24;
      const tx = Math.floor(p.x + Math.cos(ang) * d);
      const ty = Math.floor(p.y + Math.sin(ang) * d);
      if (!world.inBounds(tx, ty)) continue;
      const x = tx + 0.5;
      const y = ty + 0.5;
      // Region ecology (ecology.ts, agent W), any ground; at night only its wolves (zombies have their own spawner).
      // Ring / island zones (bestiary): their fauna of the hour, by night too (nightOnly kinds come with the zombie spawner).
      const zoned = zonedMap(world.w, world.h) && zoneAt(x, y, world.w, world.h) !== 'start';
      const picked = pickWildKind(this.game, x, y, zoned ? night : false);
      const kind = night && !zoned ? (picked === 'wolf' || picked === 'corrupted_wolf' ? picked : null) : picked && night && MONSTERS[picked].nightOnly ? null : picked;
      if (!kind) continue;
      if (!this.spawnTileOk(tx, ty, kind)) continue;
      if (players.some((q) => Math.hypot(q.x - x, q.y - y) < 15)) continue;
      if (night && this.nearHome(x, y)) continue;
      this.add(kind, x, y, { pack: true });
      return;
    }
  }

  /** A passive animal (a kind with behavior 'passive' and biomes) in its biome, away from players and houses. */
  trySpawnPassive(alive: Player[], players: Player[]): Monster | null {
    const kinds = (Object.keys(MONSTERS) as MonsterKind[]).filter((k) => MONSTERS[k].behavior === 'passive' && MONSTERS[k].biomes?.length);
    if (!kinds.length || !alive.length) return null;
    const world = this.game.world;
    for (let i = 0; i < 25; i++) {
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const p = alive[Math.floor(Math.random() * alive.length)];
      const ang = Math.random() * Math.PI * 2;
      const d = PASSIVE_SPAWN_MIN + Math.random() * (PASSIVE_SPAWN_MAX - PASSIVE_SPAWN_MIN);
      const tx = Math.floor(p.x + Math.cos(ang) * d);
      const ty = Math.floor(p.y + Math.sin(ang) * d);
      if (!world.inBounds(tx, ty)) continue;
      const x = tx + 0.5;
      const y = ty + 0.5;
      if (!MONSTERS[kind].biomes!.includes(this.biomeAt(x, y))) continue;
      if (!this.spawnTileOk(tx, ty, kind)) continue;
      if (players.some((q) => Math.hypot(q.x - x, q.y - y) < PASSIVE_SPAWN_MIN - 1)) continue;
      return this.add(kind, x, y, { noTier: true });
    }
    return null;
  }

  /**
   * Passive animal AI (deer): never attacks; flees from the nearest living player within aggroRange at full speed
   * (steering around trees, water and buildings, never hitting one), else wanders. Despawns far from everyone.
   */
  private passiveAi(m: Monster, dt: number, players: Player[]): void {
    const def = MONSTERS[m.kind];
    let near: Player | null = null;
    let nd = Infinity;
    let far = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      far = Math.min(far, d);
      if (!p.dead && d <= def.aggroRange && d < nd) {
        near = p;
        nd = d;
      }
    }
    if (far > DESPAWN_DIST) {
      this.game.monsters.delete(m.id);
      return;
    }
    if (!near) {
      m.ai = 'patrol';
      this.wander(m, dt);
      return;
    }
    m.ai = 'retreat';
    const ux = nd > 1e-6 ? (m.x - near.x) / nd : Math.cos(m.a);
    const uy = nd > 1e-6 ? (m.y - near.y) / nd : Math.sin(m.a);
    this.flee(m, ux, uy, this.speedOf(m) * dt);
  }

  /** Moves `step` roughly along (ux, uy), trying ±45° / ±90° / ±135° when blocked. */
  private flee(m: Monster, ux: number, uy: number, step: number): void {
    if (!(step > 0)) return;
    const world = this.game.world;
    const r = monsterRadius(m.kind);
    for (const ang of [0, STEER_ANGLE, -STEER_ANGLE, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
      const [dx, dy] = rotate(ux, uy, m.steerSide * ang);
      const res = moveCircle(world, m.x, m.y, dx * step, dy * step, r, true);
      if (Math.hypot(res.x - m.x, res.y - m.y) < step * 0.5) continue;
      m.x = res.x;
      m.y = res.y;
      m.a = Math.atan2(dy, dx);
      return;
    }
    m.steerSide = -m.steerSide; // cornered: try the other way first next tick
  }

  /** Spawns `count` monsters of `kind` on valid tiles between minD and maxD from (cx, cy). Returns how many spawned. */
  spawnAround(kind: MonsterKind, cx: number, cy: number, count: number, minD: number, maxD: number, opts: SpawnOptions = {}): number {
    let spawned = 0;
    const players = opts.minPlayerDist ? this.game.worldPlayers() : [];
    for (let i = 0; i < count; i++) {
      if (this.roomAt(cx, cy) <= 0) break;
      for (let attempt = 0; attempt < 20; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const d = minD + Math.random() * (maxD - minD);
        const tx = Math.floor(cx + Math.cos(ang) * d);
        const ty = Math.floor(cy + Math.sin(ang) * d);
        if (!sameLayer(cx, cy, tx + 0.5, ty + 0.5) && layerOf({ x: cx, y: cy }) !== layerOf({ x: tx + 0.5, y: ty + 0.5 })) continue;
        if (!this.sameZone({ x: cx, y: cy }, { x: tx + 0.5, y: ty + 0.5 })) continue;
        if (!this.spawnTileOk(tx, ty, kind)) continue;
        if (opts.minPlayerDist && players.some((p) => Math.hypot(p.x - tx - 0.5, p.y - ty - 0.5) < opts.minPlayerDist!)) continue;
        const m = this.add(kind, tx + 0.5, ty + 0.5, opts);
        opts.onSpawn?.(m);
        spawned++;
        break;
      }
    }
    return spawned;
  }

  /** Raiders against a home core (night or Blood Moon wave): spawned RAID_MIN_OUT..RAID_MAX_OUT tiles from it. */
  spawnRaid(core: Building, kinds: readonly MonsterKind[]): number {
    const cx = core.x + 0.5;
    const cy = core.y + 0.5;
    let n = 0;
    for (const kind of kinds) n += this.spawnAround(kind, cx, cy, 1, RAID_MIN_OUT, RAID_MAX_OUT, { raidCoreId: core.id });
    return n;
  }

  /** The monster gave up (enough building hits, or back at a safe zone by day): it walks away from `b` and despawns. */
  startLeaving(m: Monster, b: { x: number; y: number }): void {
    m.raidCoreId = undefined;
    m.huntKey = undefined;
    m.stalker = false;
    m.hitCoreId = undefined;
    m.leaving = { x: b.x + 0.5, y: b.y + 0.5, r: 0, until: this.game.world.simTime + LEAVE_SEC };
  }

  /** Leaving AI: straight away from where it gave up (steering around obstacles); gone after LEAVE_SEC or LEAVE_DIST tiles. */
  private leave(m: Monster, dt: number): void {
    const l = m.leaving!;
    const dx = m.x - l.x;
    const dy = m.y - l.y;
    const d = Math.hypot(dx, dy);
    if (this.game.world.simTime >= l.until || d >= l.r + LEAVE_DIST) {
      this.game.monsters.delete(m.id);
      return;
    }
    const ux = d > 1e-6 ? dx / d : Math.cos(m.a);
    const uy = d > 1e-6 ? dy / d : Math.sin(m.a);
    m.a = Math.atan2(uy, ux);
    this.chase(m, ux, uy, this.speedOf(m) * dt, m.x + ux * 50, m.y + uy * 50);
  }

  // ---------------------------------------------------------------- AI

  private updateOne(m: Monster, dt: number, players: Player[]): void {
    const game = this.game;
    const world = game.world;
    const def = MONSTERS[m.kind];
    const night = isNight(world.t, game.dayFraction);

    // Passive damage: sunlight for night-only monsters, spikes underfoot.
    let passive = 0;
    if (def.nightOnly && !m.noBurn && !night && LAYERS[layerOf(m)].sky) passive += SUN_DPS * dt;
    const under = world.buildingObjAt(Math.floor(m.x), Math.floor(m.y));
    const spikeDps = under ? BUILDINGS[under.type].damage : undefined;
    if (spikeDps) passive += spikeDps * dt;
    if (passive > 0) {
      m.fxAcc += passive;
      const show = m.fxAcc >= 5 || m.hp - passive <= 0;
      damageMonster(game, m, passive, undefined, false);
      if (show) {
        game.sendNear(m.x, m.y, { t: 'fx', kind: 'dmg', x: round2(m.x), y: round2(m.y), amount: Math.round(m.fxAcc) });
        m.fxAcc = 0;
      }
      if (!game.monsters.has(m.id)) return;
    }

    // Bestiary: a kind that only stays a while (treasure goblin) is gone after despawnSec.
    if (def.despawnSec && world.simTime - (m.bornAt ?? world.simTime) >= def.despawnSec) {
      game.monsters.delete(m.id);
      game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 0.8), text: '💨' });
      return;
    }
    // Passive animals (deer) never fight: flee or wander.
    if (isPassive(m)) {
      this.passiveAi(m, dt, players);
      return;
    }

    // A melee wind-up in progress takes the tick (boss-skill users tick it in their own AI, after their skills).
    if (!BOSS_SKILLS[m.kind] && this.tickWindup(m)) return;
    // A telegraphed slam or an ambusher's leap in progress (monsterai.ts).
    if (archetypeBusy(this.host, m, players, dt)) return;
    // Trial wraith (trialWraith.ts): only its player, gone at dawn or without them.
    if (m.trialKey && trialWraithTick(game, this.host, m, dt)) return;
    // Zone bosses (rework phase 5, zoneBosses.ts): own arena, leash and boss AI, never despawn.
    if (game.zoneBosses?.monsterTick(m, dt, players)) return;
    // World event monsters (agent W, events.ts): own leash / route / boss AI, never despawn.
    if (game.events?.monsterTick(m, dt, players)) return;
    // Skirmishes and caravan ambushes between peoples (diplomacy.ts).
    if ((game as unknown as { diplomacy?: { monsterTick(m: Monster, dt: number, players: Player[]): boolean } }).diplomacy?.monsterTick(m, dt, players)) return;

    if (m.leaving) {
      m.ai = 'retreat';
      this.leave(m, dt);
      return;
    }

    let core: Building | undefined;
    if (m.raidCoreId) {
      core = world.buildings.get(m.raidCoreId);
      if (!core) m.raidCoreId = undefined;
    }

    // Despawn when far from everyone (raiders stay until they die or burn at dawn).
    let nearest = Infinity;
    for (const p of players) nearest = Math.min(nearest, Math.hypot(p.x - m.x, p.y - m.y));
    if (!core && !m.settleId && nearest > DESPAWN_DIST) {
      game.monsters.delete(m.id);
      return;
    }

    // Taunted (status.ts): only the taunting player, wherever it is.
    const now = world.simTime;
    const taunt = isBossKind(m.kind) ? undefined : tauntedBy(game, m, now); // bosses: in their own AI
    if (taunt) {
      if (m.hidden) m.hidden = false;
      this.engage(m, taunt, Math.hypot(taunt.x - m.x, taunt.y - m.y), dt);
      return;
    }
    // Hidden ambusher: still until someone comes close, then it leaps (monsterai.ts).
    if (ambushCheck(this.host, m, players)) return;

    // Days 1–2 hunter: goes after its player until they are back in their safe zone (or die / leave / get far).
    // From day EARLY_DAYS + 1 nobody is hunted any more ("Rừng đã mở"): a night hunter left over from day 2 stops
    // chasing and burns in the sun like any zombie (before, it kept hunting its player through day 3, unburnt).
    // Night stalkers hunt on any day but only at night: at dawn they stop (and burn like any zombie).
    if (m.huntKey && (m.stalker ? !night : world.day > EARLY_DAYS)) {
      m.huntKey = undefined;
      m.stalker = false;
      m.noBurn = false;
    }
    if (m.huntKey) {
      const prey = game.players.get(m.huntKey);
      const at = prey ? game.rooms.worldPos(prey) : undefined; // in a house: its door
      const d = at ? Math.hypot(at.x - m.x, at.y - m.y) : Infinity;
      // Early hunters stop at the safe zone; stalkers at any claim (days 1–2 also at the safe zone).
      const shelter = !!prey && (this.sheltered.has(prey) || !!game.rooms.roomOf(prey)?.core);
      const fenced = at && m.stalker ? this.houseAt(at.x, at.y) : undefined;
      const safe = shelter || !!fenced;
      if (prey && canBeTargeted(prey, m, now) && !safe && !prey.dungeon && game.sessionOf(prey.key)?.inWorld && d <= HUNT_RANGE) {
        this.engage(m, prey, d, dt);
        return;
      }
      m.huntKey = undefined;
      m.stalker = false;
      if (safe && prey && at) {
        if (night) {
          // Night: the monster followed the player home (a claim) and now raids that core (breaks walls, then leaves).
          const house = fenced ?? this.houseAt(at.x, at.y) ?? world.coreOf(prey.key);
          if (house) {
            m.raidCoreId = house.id;
            return;
          }
        } else {
          // Day, back in the safe zone: stop at its edge and walk away.
          const home = world.coreOf(prey.key);
          if (home) {
            this.startLeaving(m, home);
            return;
          }
        }
      }
    }


    // Neutral (bestiary): minds its own business until provoked (hit, its pack hit, or crowded).
    if (!core && !m.settleId && neutralCalm(this.host, m, players)) {
      m.ai = 'patrol';
      this.wander(m, dt);
      return;
    }
    const aggro = core || m.settleId ? RAID_AGGRO : def.aggroRange;
    const hadTarget = m.ai === 'chase' || m.ai === 'attack' || m.ai === 'skill' || m.ai === 'retreat';
    let target: Player | null = null;
    let targetDist = Infinity;
    for (const p of players) {
      if (!canBeTargeted(p, m, now) || !isHostileTo(m, p, now) || (!core && this.sheltered.has(p))) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= aggro && d < targetDist) {
        target = p;
        targetDist = d;
      }
    }
    // Provoked (hit, crowded): goes for whoever provoked it even if it wandered out of aggro range.
    if (!target && !core && m.provokeKey && (m.provokeUntil ?? 0) > now) {
      const p = game.players.get(m.provokeKey);
      if (p && canBeTargeted(p, m, now) && !p.dungeon && !this.sheltered.has(p) && Math.hypot(p.x - m.x, p.y - m.y) <= def.aggroRange * 3) {
        target = p;
        targetDist = Math.hypot(p.x - m.x, p.y - m.y);
      }
    }
    // Wolf pack alert: a pack member went for this player.
    if (!target && !core && m.packKey && (m.packUntil ?? 0) > now) {
      const p = game.players.get(m.packKey);
      if (p && canBeTargeted(p, m, now) && !p.dungeon && !this.sheltered.has(p) && Math.hypot(p.x - m.x, p.y - m.y) <= def.aggroRange * 3) {
        target = p;
        targetDist = Math.hypot(p.x - m.x, p.y - m.y);
      }
    }
    if (target) {
      if (!hadTarget) alertPack(this.host, m, target);
      m.idleSince = undefined;
      this.engage(m, target, targetDist, dt);
      return;
    }
    if (game.minions.monsterTick(this.host, m, dt)) return; // summoned units of players near it
    onIdle(m, now);
    if (core) {
      m.ai = 'chase';
      // The owner near home (HOME_CLAIM_RADIUS + RAID_OWNER_MARGIN): straight for them, breaking what is in the way.
      const owner = game.players.get(core.ownerKey);
      const od = owner ? Math.hypot(owner.x - m.x, owner.y - m.y) : Infinity;
      const ownerHome = !!owner && canBeTargeted(owner, m, now) && !owner.dungeon && !!game.sessionOf(owner.key)?.inWorld && Math.hypot(owner.x - core.x - 0.5, owner.y - core.y - 0.5) <= HOME_CLAIM_RADIUS + RAID_OWNER_MARGIN;
      if (owner && ownerHome && od <= RAID_OWNER_CHASE && od > 1e-6) {
        this.chase(m, (owner.x - m.x) / od, (owner.y - m.y) / od, this.speedOf(m) * dt, owner.x, owner.y);
        return;
      }
      this.walkToHouse(m, core, this.speedOf(m) * dt);
      return;
    }
    // Nobody to fight and no home to raid: settlement raiders and monsters near an NPC (npcAi.ts).
    if (game.npcs.ai.monsterTick(m, dt)) return;
    m.ai = 'patrol';
    this.wander(m, dt);
  }

  // ---------------------------------------------------------------- Raider pathing

  /**
   * Cost field of a house (cached FIELD_TTL s): Dijkstra from the free tiles along its footprint over tiles within
   * FIELD_RANGE. Terrain, trees and unbreakable buildings block; breakable buildings (raidBreakable) are passable at
   * BUILDING_PASS_COST + hp / BUILDING_COST_HP, so raiders go around a wall when the detour is short and break
   * through it otherwise.
   */
  raidField(core: Building): HouseField {
    const world = this.game.world;
    const now = world.simTime;
    const cached = this.fields.get(core.id);
    if (cached && now - cached.at < FIELD_TTL && now >= cached.at) return cached;
    const reach = FIELD_RANGE;
    const x0 = Math.max(0, core.x - reach);
    const y0 = Math.max(0, core.y - reach);
    const w = Math.min(world.w, core.x + reach + 1) - x0;
    const h = Math.min(world.h, core.y + reach + 1) - y0;
    const n = w * h;
    // Per tile: -1 blocked, else the extra cost of entering it.
    const extra = new Int32Array(n);
    for (let ty = y0; ty < y0 + h; ty++) {
      for (let tx = x0; tx < x0 + w; tx++) {
        const i = (ty - y0) * w + (tx - x0);
        const b = world.buildingObjAt(tx, ty);
        if (b && raidBreakable(b.type)) {
          // Breakable: passable at a cost if the ground under it is walkable for monsters.
          extra[i] = !tileBlockedIgnoringBuildings(world, tx, ty) ? BUILDING_PASS_COST + Math.round(b.hp / BUILDING_COST_HP) : -1;
        } else extra[i] = tileBlocked(world, tx, ty, true) ? -1 : 0;
      }
    }
    const dist = new Int32Array(n).fill(-1);
    paths.n++;
    const heap = new MinHeap();
    for (let ty = y0; ty < y0 + h; ty++) {
      for (let tx = x0; tx < x0 + w; tx++) {
        const i = (ty - y0) * w + (tx - x0);
        if (extra[i] !== 0 || buildingDist(core, tx + 0.5, ty + 0.5) > 1.01) continue; // along the walls of the house
        dist[i] = 0;
        heap.push(0, i);
      }
    }
    const free = (x: number, y: number) => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && extra[(y - y0) * w + (x - x0)] === 0;
    while (heap.size) {
      const [d, i] = heap.pop();
      if (d > dist[i]) continue;
      const tx = x0 + (i % w);
      const ty = y0 + Math.floor(i / w);
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < x0 || ny < y0 || nx >= x0 + w || ny >= y0 + h) continue;
        const j = (ny - y0) * w + (nx - x0);
        const e = extra[j];
        if (e < 0) continue;
        // Diagonals never cut a corner (both sides free; a breakable building is entered straight).
        if (dx && dy && (e > 0 || extra[i] > 0 || !free(tx + dx, ty) || !free(tx, ty + dy))) continue;
        // Stepping from j into i (toward the core) costs the step plus breaking i's building, if any.
        const nd = d + (dx && dy ? DIAG_COST : STEP_COST) + extra[i];
        if (dist[j] >= 0 && dist[j] <= nd) continue;
        dist[j] = nd;
        heap.push(nd, j);
      }
    }
    const field = { at: now, x0, y0, w, h, dist };
    this.fields.set(core.id, field);
    return field;
  }

  /**
   * Raider: follow the core's cost field around trees, rocks and water; when the next tile holds a breakable
   * building, hit it (hitBuilding). At the house it strikes the house; once that is breached it goes in or leaves
   * (playerHouse.ts raiderAtHouse).
   */
  private walkToHouse(m: Monster, core: Building, step: number): void {
    const world = this.game.world;
    const f = this.raidField(core);
    const tx = Math.floor(m.x);
    const ty = Math.floor(m.y);
    const at = (x: number, y: number) => (x >= f.x0 && y >= f.y0 && x < f.x0 + f.w && y < f.y0 + f.h ? f.dist[(y - f.y0) * f.w + (x - f.x0)] : -1);
    const here = at(tx, ty);
    if (here > 0) {
      let best: [number, number] | null = null;
      let bestD = here;
      for (const [dx, dy] of NEIGHBOURS) {
        const d = at(tx + dx, ty + dy);
        if (d < 0 || d >= bestD) continue;
        if (dx && dy && (tileBlocked(world, tx + dx, ty, true) || tileBlocked(world, tx, ty + dy, true))) continue;
        best = [tx + dx, ty + dy];
        bestD = d;
      }
      if (best) {
        const b = world.buildingObjAt(best[0], best[1]);
        if (b && raidBreakable(b.type)) {
          m.a = Math.atan2(best[1] + 0.5 - m.y, best[0] + 0.5 - m.x);
          this.hitBuilding(m, b);
          return;
        }
        this.moveTo(m, best[0] + 0.5, best[1] + 0.5, step);
        return;
      }
    }
    if (here === 0) {
      m.a = Math.atan2(core.y + 0.5 - m.y, core.x + 0.5 - m.x);
      if (!raiderAtHouse(this.game, m, core)) this.hitBuilding(m, core);
      return;
    }
    this.moveTo(m, core.x + 0.5, core.y + 0.5, step);
  }

  /**
   * One hit on a building (at the monster's attack rate): raidBuildingDamage of its day-scaled damage × buildingMult
   * (a house never drops below 1 hp), the owner's raid mark; at RAID_BUILDING_HITS hits the monster leaves.
   */
  hitBuilding(m: Monster, b: Building): void {
    const game = this.game;
    const now = game.world.simTime;
    if (m.leaving || now < m.nextAttack) return;
    const def = MONSTERS[m.kind];
    m.nextAttack = now + def.attackCooldown / attackRate(m);
    m.raidHits++;
    const core = game.world.coreOf(b.ownerKey);
    if (core) {
      m.hitCoreId = core.id;
      m.hitCoreAt = now;
    }
    // Lifecycle (agent T): raid log + the offline cap (no guardian online: no building below 25%, none destroyed).
    raidDamage(game, m, b, raidBuildingDamage(def.damage * m.dmgMult, def.buildingMult));
    if (m.raidHits >= RAID_BUILDING_HITS && game.monsters.get(m.id) === m) this.startLeaving(m, b);
  }

  /**
   * Melee the target if in reach, otherwise chase it (a building in the way gets hit, see chase). No fence rule any
   * more (build mode): only walls, by blocking the way, keep a monster out of reach.
   */
  engage(m: Monster, target: Player, dist: number, dt: number): void {
    const def = MONSTERS[m.kind];
    const dx = target.x - m.x;
    const dy = target.y - m.y;
    if (m.windUntil !== undefined) {
      this.tickWindup(m); // normally already resolved by the AI this tick
      return;
    }
    m.a = Math.atan2(dy, dx);
    if (this.game.minions.divert(this.host, m, dist, dt, bossReach(m.kind), bossRage(m).rate)) return; // a unit of a player in between
    m.targetKey = target.key;
    // Archetypes (ranged, caster, flyer, slams): monsterai.ts; false = plain melee below.
    if (archetypeEngage(this.host, m, target, dist, dt)) return;
    // Bosses reach further (bossReach) and, enraged, move and attack faster (bossRage); both 0 / 1 for others.
    const rage = bossRage(m);
    const reach = PLAYER_RADIUS + monsterRadius(m.kind) + 0.4 + bossReach(m.kind);
    if (dist <= reach) {
      m.ai = 'attack';
      if (this.game.world.simTime >= m.nextAttack) this.startWindup(m, target, reach, def.damage * m.dmgMult, def.attackCooldown, rage.rate * attackRate(m));
      return;
    }
    m.ai = 'chase';
    if (dist > 1e-6) this.chase(m, dx / dist, dy / dist, this.speedOf(m) * dt, target.x, target.y);
  }

  // ---------------------------------------------------------------- Wind-up, knockback (combat.ts update)

  /**
   * Starts a melee wind-up against `target` (open world or a dungeon floor): the hit (`dmg`) lands
   * monsterWindup(kind) / rate seconds later if the target is still in reach (tickWindup), then `cooldown` / rate.
   * `target` is a player, an NPC / fixture with the key "npc:<id>" / "fx:<id>" (npcAi.ts), or a summoned unit "min:<id>" (minions.ts).
   */
  startWindup(m: Monster, target: { key: string; x: number; y: number }, reach: number, dmg: number, cooldown: number, rate = 1): void {
    const now = this.game.world.simTime;
    const e = ENEMY_ATTACK[enemyPattern(m.kind)];
    const wind = monsterWindup(m.kind) / rate;
    m.windFrom = now;
    m.windUntil = now + wind;
    m.windLock = now + wind * e.lock;
    m.windMore = e.extra?.n ?? 0;
    m.windKey = target.key;
    m.windReach = reach;
    m.windDmg = dmg;
    // A long wind-up is part of the cooldown: the rate of fire stays what the balance tables expect.
    m.windCd = Math.max(0.25, cooldown / rate - Math.max(0, wind - COMBAT.monsterWindupSec / rate));
    m.a = Math.atan2(target.y - m.y, target.x - m.x);
  }

  /** Drops a wind-up without a hit (the monster still waits its cooldown). */
  cancelWindup(m: Monster): void {
    if (m.windUntil === undefined) return;
    m.nextAttack = Math.max(m.nextAttack, this.game.world.simTime + (m.windCd ?? 0));
    m.windUntil = m.windFrom = m.windLock = m.windMore = m.windKey = m.windReach = m.windDmg = m.windCd = undefined;
  }

  /**
   * A wind-up in progress: true while winding up (the monster stands, facing its target). When the time is up the
   * hit lands on every player within reach + COMBAT.windupReachSlack and the arc of the locked facing (open world, not a
   * raider: not those sheltered in their safe zone); then the cooldown starts. True on that tick too (the swing used it).
   */
  tickWindup(m: Monster): boolean {
    if (m.windUntil === undefined) return false;
    const game = this.game;
    const now = game.world.simTime;
    const key = m.windKey;
    const target = key ? game.players.get(key) : undefined;
    if (now < m.windUntil) {
      if (target && now < (m.windLock ?? Infinity)) m.a = Math.atan2(target.y - m.y, target.x - m.x);
      return true;
    }
    const reach = (m.windReach ?? 0) + COMBAT.windupReachSlack;
    const dmg = m.windDmg ?? 0;
    const e = ENEMY_ATTACK[enemyPattern(m.kind)];
    const swing = e.extra && m.windMore! < e.extra.n ? e.extra.mult : 1;
    if (e.extra && (m.windMore ?? 0) > 0) {
      // Flurry: the next swing has its own short telegraph and turns to the target once more.
      m.windMore!--;
      m.windFrom = now;
      m.windUntil = now + e.extra.gap;
      m.windLock = now + e.extra.gap * e.lock;
    } else {
      m.nextAttack = now + (m.windCd ?? 0);
      m.windUntil = m.windFrom = m.windLock = m.windMore = m.windKey = m.windReach = m.windDmg = m.windCd = undefined;
    }
    if (key && (game.minions.windupLands(m, key, reach, dmg * swing) || (!m.zone && game.npcs.ai.windupLands(m, key, reach, dmg * swing)))) return true;
    if (!target) return true;
    // Everyone in the arc in front of it is hit, not only the target; who stepped out or behind it is not.
    for (const p of m.zone ? game.allPlayers() : game.worldPlayers()) {
      if (p.dead || untouchable(p) || zoneOf(p) !== m.zone) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d > reach || (d > 0.3 && Math.abs(Math.atan2(Math.sin(Math.atan2(p.y - m.y, p.x - m.x) - m.a), Math.cos(Math.atan2(p.y - m.y, p.x - m.x) - m.a))) > (e.arc * Math.PI) / 360 + Math.asin(Math.min(1, PLAYER_RADIUS / d)))) continue;
      if (!m.zone && !m.raidCoreId && this.sheltered.has(p)) continue;
      monsterHitsPlayer(game, m, p, dmg * swing, m.kind, { heavy: !!e.heavy });
    }
    return true;
  }

  /**
   * Pushes a monster `dist` tiles along (ux, uy) (spear knockback), with the movement collision rules: never into
   * walls, water, trees or buildings; on a dungeon floor against its walls.
   */
  knockback(m: Monster, ux: number, uy: number, dist: number): void {
    const game = this.game;
    const steps = Math.max(1, Math.ceil(dist / 0.2));
    const sx = (ux * dist) / steps;
    const sy = (uy * dist) / steps;
    if (m.zone) {
      const map = game.dungeons.zoneMap(m.zone);
      if (!map) return;
      const r = Math.min(monsterRadius(m.kind), WALL_RADIUS_MAX);
      const res = moveCircle(map, m.x, m.y, ux * dist, uy * dist, r, true);
      m.x = res.x;
      m.y = res.y;
      return;
    }
    const r = monsterRadius(m.kind);
    for (let i = 0; i < steps; i++) {
      const res = moveCircle(game.world, m.x, m.y, sx, sy, r, true);
      m.x = res.x;
      m.y = res.y;
    }
  }

  /** Walks toward a point (hitting a blocking building in the way). */
  moveTo(m: Monster, x: number, y: number, step: number): void {
    const dx = x - m.x;
    const dy = y - m.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-3 || !(step > 0)) return;
    m.a = Math.atan2(dy, dx);
    this.chase(m, dx / d, dy / d, Math.min(step, d), x, y);
  }

  wander(m: Monster, dt: number): void {
    const world = this.game.world;
    const now = world.simTime;
    if (now >= m.wanderUntil) {
      m.wanderDir = Math.random() * Math.PI * 2;
      m.wandering = Math.random() < 0.6;
      m.wanderUntil = now + 2 + Math.random() * 3;
    }
    if (!m.wandering || m.hidden) return;
    const step = this.speedOf(m) * 0.3 * dt;
    const dx = Math.cos(m.wanderDir) * step;
    const dy = Math.sin(m.wanderDir) * step;
    const r = monsterRadius(m.kind);
    const res = moveCircle(world, m.x, m.y, dx, dy, r, true);
    if (Math.hypot(res.x - m.x, res.y - m.y) < step * 0.5) m.wanderUntil = now; // bumped into something
    m.x = res.x;
    m.y = res.y;
    m.a = m.wanderDir;
  }

  /**
   * Moves toward (ux, uy) aiming at (gx, gy). Obstacles: breakable buildings in the way are hit (hitBuilding, at most
   * RAID_BUILDING_HITS before the monster gives up), trees / water are steered around.
   */
  chase(m: Monster, ux: number, uy: number, step: number, gx: number, gy: number): void {
    if (!(step > 0)) return; // rooted / stunned
    const game = this.game;
    const world = game.world;
    const now = world.simTime;
    const r = monsterRadius(m.kind);
    const steering = now < m.steerUntil;
    const [dx, dy] = steering ? rotate(ux, uy, m.steerSide * STEER_ANGLE) : [ux, uy];
    const res = moveCircle(world, m.x, m.y, dx * step, dy * step, r, true);
    void gx;
    void gy;
    const moved = Math.hypot(res.x - m.x, res.y - m.y);
    const progress = (res.x - m.x) * ux + (res.y - m.y) * uy;
    m.x = res.x;
    m.y = res.y;

    if (steering) {
      if (moved < step * 0.2) {
        // This side is blocked too: try the other one.
        m.steerSide = -m.steerSide;
        m.steerUntil = now + 0.8;
      }
      return;
    }
    if (progress >= step * 0.35) return;

    const b = this.blockingBuildingAhead(m, ux, uy);
    if (b) {
      this.hitBuilding(m, b);
      return;
    }
    m.steerSide = this.pickSide(m, ux, uy);
    m.steerUntil = now + 0.5 + Math.random() * 0.7;
  }

  private blockingBuildingAhead(m: Monster, ux: number, uy: number): Building | undefined {
    const world = this.game.world;
    const probe = monsterRadius(m.kind) + 0.45;
    const candidates: [number, number][] = [[m.x + ux * probe, m.y + uy * probe]];
    if (Math.abs(ux) > 0.2) candidates.push([m.x + Math.sign(ux) * probe, m.y]);
    if (Math.abs(uy) > 0.2) candidates.push([m.x, m.y + Math.sign(uy) * probe]);
    for (const [px, py] of candidates) {
      const b = world.buildingObjAt(Math.floor(px), Math.floor(py));
      // Survival-only structures (a well) are walked around, not attacked (survival 2026-12-18); the core is never hit.
      if (b && raidBreakable(b.type)) return b;
    }
    return undefined;
  }

  /** Which way to turn (+1 / -1) to get around an obstacle: the side that lets us move further. */
  private pickSide(m: Monster, ux: number, uy: number): number {
    const world = this.game.world;
    const probe = 0.6;
    const r = monsterRadius(m.kind);
    const reach = (side: number) => {
      const [dx, dy] = rotate(ux, uy, side * STEER_ANGLE);
      const res = moveCircle(world, m.x, m.y, dx * probe, dy * probe, r, true);
      return Math.hypot(res.x - m.x, res.y - m.y);
    };
    const left = reach(1);
    const right = reach(-1);
    if (Math.abs(left - right) < 0.05) return Math.random() < 0.5 ? 1 : -1;
    return left > right ? 1 : -1;
  }

  /** Pushes crowding monsters apart (collision avoidance, never through walls, buildings or water). */
  private separate(): void {
    const world = this.game.world;
    // Flyers (bats) ignore crowding; hidden ambushers too.
    separateMonsters([...this.game.monsters.values()].filter((m) => !m.asleep && behaviorOf(m.kind) !== 'flyer' && !m.hidden), (m, dx, dy) => {
      const r = monsterRadius(m.kind);
      const res = moveCircle(world, m.x, m.y, dx, dy, r, true);
      m.x = res.x;
      m.y = res.y;
    });
  }
}

/** Against walls a dungeon floor monster counts as at most this big (see dungeons.ts wallRadius). */
export const WALL_RADIUS_MAX = 0.45;

/** Grid cell (tiles) of the separation pass: bigger than any (r1 + r2) × COMBAT.monsterSeparation. */
const SEP_CELL = 2;

/**
 * Collision avoidance: every pair of monsters closer than (r1 + r2) × COMBAT.monsterSeparation is pushed apart, half
 * the overlap each, through `move` (which applies the map's collision rules). Pairs come from a grid of SEP_CELL
 * tiles, so it stays cheap with many monsters. Coincident monsters split in a random direction.
 */
export function separateMonsters(list: Monster[], move: (m: Monster, dx: number, dy: number) => void): void {
  if (list.length < 2) return;
  const cells = new Map<number, number[]>();
  const key = (cx: number, cy: number) => (cx + 1024) * 4096 + (cy + 1024);
  const cellOf = list.map((m) => [Math.floor(m.x / SEP_CELL), Math.floor(m.y / SEP_CELL)] as const);
  cellOf.forEach(([cx, cy], i) => {
    const k = key(cx, cy);
    const c = cells.get(k);
    if (c) c.push(i);
    else cells.set(k, [i]);
  });
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const [cx, cy] = cellOf[i];
    for (let gy = cy - 1; gy <= cy + 1; gy++) {
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        const c = cells.get(key(gx, gy));
        if (!c) continue;
        for (const j of c) {
          if (j <= i) continue;
          const b = list[j];
          const minDist = (monsterRadius(a.kind) + monsterRadius(b.kind)) * COMBAT.monsterSeparation;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minDist * minDist) continue;
          const d = Math.sqrt(d2);
          const push = (minDist - d) / 2;
          const ang = d < 1e-4 ? Math.random() * Math.PI * 2 : Math.atan2(dy, dx);
          const nx = Math.cos(ang) * push;
          const ny = Math.sin(ang) * push;
          move(a, -nx, -ny);
          move(b, nx, ny);
        }
      }
    }
  }
}

/** tileBlocked for monsters, ignoring any building on the tile (the ground under a wall). */
function tileBlockedIgnoringBuildings(world: Game['world'], tx: number, ty: number): boolean {
  return tileBlocked({ w: world.w, h: world.h, terrainAt: (x, y) => world.terrainAt(x, y), nodeAt: (x, y) => world.nodeAt(x, y), buildingAt: () => null }, tx, ty, true);
}

/** Binary min-heap of (cost, index) pairs (raidField). */
class MinHeap {
  private readonly k: number[] = [];
  private readonly v: number[] = [];
  get size(): number {
    return this.k.length;
  }
  push(key: number, val: number): void {
    const k = this.k;
    const v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): [number, number] {
    const k = this.k;
    const v = this.v;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!;
    const lv = v.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && k[r] < k[l] ? r : l;
        if (k[c] >= lk) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}
