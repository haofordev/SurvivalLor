/**
 * Dungeons (hầm ngục): 10 floors of monsters and bosses, rewards. The rule book is the doc comment of shared/dungeon.ts;
 * floor maps come from dungeonmap.ts.
 *
 * Atlas 2026-12-18 (shared/atlas.ts LAIRS): three kinds of Dungeon live here, all on the same zone machinery:
 * - 'gate': the admin's temporary test gate (AdminCommand dungeonGate), DUNGEON_GATE_SEC, rank 0 (as before);
 * - 'lair': the inside of an ACTIVE monster lair (id "li_<lairId>", one floor laid out by generateLair from the lair's
 *   seed): guards, objective targets (static), the boss (nest_lord, run by the floor boss AI below with the nest lord's
 *   phases), DungeonView.lair. Clearing it calls lairs.ts (status, rewards are claimed later);
 * - 'lairDungeon': the permanent dungeon of a CLEARED lair (id "dg_<lairId>", never closes, rank =
 *   lairDungeonRank(danger), day = the day of the first entrant of this instance). The deepest floor reached is saved
 *   by lairs.ts. An instance with nobody inside is dropped (floors are fresh next time).
 *
 * A player on a dungeon floor has Player.dungeon set (players.ts) and moves on that floor's own map. Monsters of a
 * floor live in the floor's own Map (never in game.monsters) and run the small AI below, so no open-world system
 * (spawns, nests, towers, hunters, the boss) ever sees them. Game.worldPlayers() leaves dungeon players out;
 * snapshots, fx (sendNear zone) and broadcasts are per map. Nothing here is saved: a save stores a player inside
 * at their gate (playerToSave), and closing the world or restarting the server ends every dungeon.
 */
import { neutralCalm } from './monsterAiTraits';
import { dungeonLevel, dungeonLevelAt, lairLevelAt, levelScale, LAIR_BOSS_HP, rewardMult, xpGapMult, DUNGEON_NORMAL_SPEED_MAX } from '../../shared/index'; // agent W (2026-12-18)
import { leashAllows, leashGiveUp, leashReturning } from './eliteDash'; // agent W (2026-12-18)
import { randomInt } from 'node:crypto';
import {
  MASTERY_XP,
  LAIR_BOSS_DANGER,
  LAIR_EGGS,
  LAIR_EXIT_DELAY_SEC,
  LAIR_RESET_EMPTY_SEC,
  LAIR_THEMES,
  LAIR_TOTEMS,
  LAIR_TOTEM_SHIELD,
  lairGuards,
  lairPower,
  type LairObjective,
  DUNGEON_BOSS,
  DUNGEON_BOSS_SLAM,
  DUNGEON_FINAL_BOSS,
  DUNGEON_FLOORS,
  DUNGEON_GATE_SEC,
  DUNGEON_LOOT_MIN_SHARE,
  INTERACT_RANGE,
  ITEMS,
  MONSTERS,
  PLAYER_RADIUS,
  addItem,
  circleBlocked,
  dungeonBossReward,
  dungeonKillBonus,
  dungeonScale,
  dungeonSpeed,
  moveCircle,
  type DungeonView,
  type ItemId,
  type Landmark,
  type MonsterKind,
  RARITIES,
  slotRarity,
  type Slot,
  ZONE_FAUNA,
  zoneAt,
  zonedMap,
} from '../../shared/index';
import { PHASE_2, PHASE_3 } from './bossPhases';
import { closeChestFor } from './chests';
import { monsterHitsPlayer, type Attacker } from './combat';
import { houseChanged } from './playerHouse';
import {
  applyTier,
  archetypeBusy,
  archetypeEngage,
  attackRate,
  behaviorOf,
  bossTick,
  moveSpeed,
  onIdle,
  preTick,
  rollTier,
  tauntedBy,
  ambushCheck,
  type Host,
} from './monsterai';
import { applyStatus, canBeTargeted, monsterMoveMult } from './status';
import type { LairSite } from './atlasTypes';
import type { RoomInfo } from './roomTypes';
import { DungeonFloorMap, generateFloor, generateLair, mulberry32, type FloorLayout, type Rng } from './dungeonmap';
import { giveBlueprintDrop } from './structures';
import { BOSS_ESSENCE, giveEssence, giveScrollDrop } from './scrollDrops';
import { giveMastery } from './mastery';
import { trialAdd } from './trial';
import { giveSlots, killXp, levelEquipment, levelExtras } from './worldLevel';
import { rollMonsterDrops, talentCoins } from './talentHooks';
import type { Game, Session } from './game';
import { log } from './log';
import { WALL_RADIUS_MAX, monsterRadius, separateMonsters, type Monster } from './monsters';
import { ensureValidPosition, zoneOf, type Player } from './players';
import { isInt, round2 } from './util';
import { giveXp } from './xp';

const GATE_NAME = 'Cổng hầm ngục';
/** Players on a floor get a fresh DungeonView at least this often (gate countdown). */
const VIEW_PUSH_SEC = 5;
/** A distance field toward a tile is reused this long. */
const FIELD_TTL = 0.5;
/**
 * Dungeon monsters notice players within min(def.aggroRange, AGGRO_MAX) tiles in a straight line (zombies and brutes
 * have 20+ in the open world: on a 48-tile floor that would pull half the floor through the walls). A chase is
 * measured on foot (BFS steps), so a monster walking a long way round a wall never gives up halfway: it keeps its
 * target while the walk to it is at most max(walk when the chase began, aggro × CHASE_MULT) + CHASE_EXTRA steps.
 */
export const AGGRO_MAX = 10;
/** In a room (a raider that broke into a house) everybody on the floor is noticed. */
const ROOM_AGGRO = 40;
const CHASE_MULT = 2;
const CHASE_EXTRA = 4;
/** Blocked while walking: turn this much to one side for STEER_SEC to slide around the corner. */
const STEER_ANGLE = Math.PI / 3;
const STEER_SEC = 0.4;
/** Idle monsters wander within this distance of their spawn tile. */
const WANDER_HOME = 4;
/**
 * The boss only goes for players at most this many steps (on foot) from its spawn tile, and walks back home when it
 * is farther than that + 2 (out of its room into the corridors, never across the floor).
 */
export const BOSS_LEASH_STEPS = 20;
/** The boss heals to full (and forgets who hurt it) when no living player is this close. */
const BOSS_HEAL_RANGE = 20;
/**
 * Against walls a floor monster counts as at most this big (brutes are 0.5, the boss 0.6): a few room/corridor
 * corners leave a gap of exactly one tile, where a bigger circle would stick for good. Reach and crowding keep the
 * real radius.
 */
const wallRadius = (m: Monster): number => Math.min(monsterRadius(m.kind), WALL_RADIUS_MAX);
const NEIGHBOURS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** What walkTo moves: a monster, or a summoned unit (minions.ts). */
type Walker = Pick<Monster, 'x' | 'y' | 'a' | 'steerSide' | 'steerUntil'>;

interface Floor {
  dungeonId: string;
  n: number;
  /** `${dungeonId}:${n}` (Monster.zone, zoneOf). */
  zone: string;
  layout: FloorLayout;
  map: DungeonFloorMap;
  monsters: Map<string, Monster>;
  /** Monsters at the start (boss included). */
  total: number;
  bossId: string | null;
  /** The boss is dead: stairs open (last floor: dungeon cleared). */
  cleared: boolean;
  /** Damage dealt to the boss, by player key (reward shares). */
  damage: Map<string, number>;
  slam: { x: number; y: number; at: number; r: number; pool: boolean } | null;
  nextSlam: number;
  /** Boss charge (DUNGEON_BOSS.charge): telegraphed at (x, y) until `at`, then dashing there until `until`. */
  charge: { x: number; y: number; at: number; until: number } | null;
  nextCharge: number;
  /** How many DUNGEON_BOSS.summon thresholds have fired (reset when the boss heals to full). */
  summoned: number;
  /** HP / damage multipliers of this floor's monsters (summons use them). */
  scale: { hp: number; damage: number };
  fighting: boolean;
  /** BFS distance fields toward a tile index (8-way, no corner cutting), cached FIELD_TTL. */
  fields: Map<number, { at: number; dist: Int32Array }>;
  /** Day the dungeon opened (tier rolls, levels). */
  day: number;
  /** Phase-3 boss slams leave poison pools (BOSS_POOL_*). */
  pools: { x: number; y: number; r: number; until: number; next: number; dps: number }[];
  /** Archetype host (monsterai.ts), made with the floor. */
  host: Host;
  /** "Floor" used for monster levels and tier rolls (a lair: its danger). */
  levelFloor: number;
  /** Monster level of the floor (worldLevel.ts dungeonLevel / lairLevel). */
  level: number;
  /** What the boss calls in (phase 2 summons). */
  summonKind: MonsterKind;
  /** The inside of an active lair. */
  lair?: LairRun;
  /** A room of a house or building (rooms.ts), not part of any dungeon: monsters only come in as raiders (playerHouse.ts). */
  room?: RoomInfo;
}

/** Objective state of an active lair's instance (atlas.ts LAIRS). */
export interface LairRun {
  site: LairSite;
  /** Living objective targets (lair_core / lair_egg / lair_totem ids). */
  targets: Set<string>;
  /** Living totems (subset of targets): LAIR_TOTEM_SHIELD each. */
  totems: Set<string>;
  /** Objective targets + boss at the start. */
  total: number;
  /** Damage dealt to the objective targets and the boss, by account key (reward eligibility). */
  damage: Map<string, number>;
  /** Accounts that hit anything in this instance. */
  hitters: Set<string>;
  /** Cleared (once): the instance stops; everyone is sent out at exitAt. */
  cleared: boolean;
}
/** Most totems that count for the shield. */
export const LAIR_TOTEM_MAX = 3;

/**
 * Chúa hầm ngục phases (RPG overhaul 2026-12-18, like the nest lord): P1 melee + charge; P2 adds the ground slam and
 * skeleton summons (at PHASE_2 and BOSS_SECOND_SUMMON of its hp, DUNGEON_BOSS.summon.count each); P3 enrage
 * (DUNGEON_BOSS.enrage numbers), slam radius × BOSS_BIG_SLAM and every slam leaves a poison pool.
 */
const BOSS_SUMMON_AT = [PHASE_2, 0.4];
const BOSS_BIG_SLAM = 1.3;
const BOSS_POOL_SEC = 5;
const BOSS_POOL_DPS = 0.15;
const BOSS_POOL_POISON_SEC = 3;

interface Dungeon {
  id: string;
  /** 'gate' (admin test gate, temporary), 'lair' (inside an active lair), 'lairDungeon' (a cleared lair's dungeon, permanent). */
  kind: 'gate' | 'lair' | 'lairDungeon';
  /** Lair of a 'lair' / 'lairDungeon'. */
  lairId?: string;
  /** 'lair' cleared: everyone inside is sent out at this simTime. */
  exitAt?: number;
  /** simTime since which nobody is inside (an active lair's instance is dropped after LAIR_RESET_EMPTY_SEC). */
  emptySince?: number;
  /** Gate tile in the open world. */
  x: number;
  y: number;
  /** Power rank (×nestPower(rank)): 0 for the admin gate, lairDungeonRank(danger) for a lair's dungeon. */
  rank: number;
  /** Day the gate opened / the instance began (dungeonScale). */
  day: number;
  seed: number;
  /** simTime at which the gate closes. */
  until: number;
  /** The gate is open: new players may come in. */
  open: boolean;
  floors: Map<number, Floor>;
  /** Deepest floor reached by anyone. */
  reached: number;
  /** Account keys of the players inside (any floor). */
  inside: Set<string>;
  /** simTime of the next periodic DungeonView push. */
  pushAt: number;
}

/** Objective targets of a lair by its objective (atlas.ts). */
const OBJECTIVE_TARGETS: Record<LairObjective, { kind: MonsterKind | null; count: number }> = {
  boss: { kind: null, count: 0 },
  core: { kind: 'lair_core', count: 1 },
  eggs: { kind: 'lair_egg', count: LAIR_EGGS },
  totems: { kind: 'lair_totem', count: LAIR_TOTEMS },
};
/** Banner sub-line of a lair by its objective. */
const OBJECTIVE_TEXT: Record<LairObjective, string> = {
  boss: 'Hạ Chúa ổ',
  core: 'Phá Lõi ổ',
  eggs: 'Đập hết trứng quái',
  totems: 'Phá các Cột tà thuật',
};

export class DungeonSystem {
  private readonly dungeons = new Map<string, Dungeon>();
  /** Steps (on foot) from a monster to its target when the chase began (pickTarget). */
  private readonly chaseFrom = new WeakMap<Monster, number>();
  private readonly zones = new Map<string, Floor>();
  private nextId = 1;

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Gates

  /** Opens a temporary gate (admin test gate) on tile (x, y) for DUNGEON_GATE_SEC. */
  openGate(x: number, y: number, rank: number): Dungeon {
    const game = this.game;
    const now = game.world.simTime;
    const d: Dungeon = {
      id: `dg${this.nextId++}`,
      kind: 'gate',
      x,
      y,
      rank: Math.max(0, Math.floor(rank)),
      day: game.world.day,
      seed: randomInt(1, 2 ** 31 - 1),
      until: now + DUNGEON_GATE_SEC,
      open: true,
      floors: new Map(),
      reached: 0,
      inside: new Set(),
      pushAt: now + VIEW_PUSH_SEC,
    };
    this.dungeons.set(d.id, d);
    game.broadcastWorld({ t: 'landmark', lm: this.landmark(d) });
    game.systemChat(`⛓ ${GATE_NAME} đã mở tại (${x}, ${y}) trong ${Math.round(DUNGEON_GATE_SEC / 60)} phút: ${DUNGEON_FLOORS} tầng quái và boss`);
    log(`Dungeon ${d.id} gate opened at ${x},${y} (rank ${d.rank}, day ${d.day})`);
    return d;
  }

  private closeGate(d: Dungeon): void {
    if (!d.open) return;
    d.open = false;
    this.game.broadcastWorld({ t: 'landmarkGone', id: d.id });
    for (const key of d.inside) {
      const s = this.game.sessionOf(key);
      if (s) this.game.toast(s, `${GATE_NAME} đã đóng: bạn vẫn đi tiếp được, nhưng ra ngoài rồi thì không vào lại được`);
    }
    log(`Dungeon ${d.id} gate closed (${d.inside.size} inside)`);
    if (!d.inside.size) this.remove(d);
    else this.pushViews(d);
  }

  private remove(d: Dungeon): void {
    this.dungeons.delete(d.id);
    for (const f of d.floors.values()) this.zones.delete(f.zone);
    if (d.lairId) this.game.lairs.markDirty(d.lairId);
    log(`Dungeon ${d.id} ended (reached floor ${d.reached})`);
  }

  landmark(d: Dungeon): Landmark {
    return {
      id: d.id,
      kind: 'dungeon',
      name: GATE_NAME,
      x: d.x,
      y: d.y,
      active: d.open,
      rank: d.rank,
      sec: Math.max(0, Math.round(d.until - this.game.world.simTime)),
      reached: d.reached,
      inside: d.inside.size,
    };
  }

  /** Open temporary gates (admin test gates), for the open-world welcome. Lair dungeon gates: lairs.ts. */
  landmarks(): Landmark[] {
    return [...this.dungeons.values()].filter((d) => d.open && d.kind === 'gate').map((d) => this.landmark(d));
  }

  /** Players inside the dungeon / lair instance with this id right now. */
  insideOf(id: string): number {
    return this.dungeons.get(id)?.inside.size ?? 0;
  }

  /** The run of an active lair's instance ("li_<lairId>"), if it exists. */
  lairRun(lairId: string): LairRun | undefined {
    return this.dungeons.get(`li_${lairId}`)?.floors.get(1)?.lair;
  }

  /** The lair run a monster belongs to (it lives inside an active lair's instance). */
  lairRunOf(m: Monster): LairRun | undefined {
    return m.zone ? this.zones.get(m.zone)?.lair : undefined;
  }

  /** Objective targets + boss still alive in an active lair's instance (null when there is no instance). */
  lairLeft(lairId: string): { left: number; total: number } | null {
    const f = this.dungeons.get(`li_${lairId}`)?.floors.get(1);
    if (!f?.lair) return null;
    return { left: f.lair.targets.size + (f.bossId && f.monsters.has(f.bossId) ? 1 : 0), total: f.lair.total };
  }

  /** Multiplier of damage taken by m: living totems of its lair shield the lair's other monsters. */
  damageTakenMult(m: Monster): number {
    const run = this.lairRunOf(m);
    if (!run || m.kind === 'lair_totem' || run.cleared) return 1;
    return Math.max(0, 1 - LAIR_TOTEM_SHIELD * Math.min(LAIR_TOTEM_MAX, run.totems.size));
  }

  /** A player hit a monster inside a lair (eligibility: objective / boss damage and "hit anything"). */
  recordLairHit(m: Monster, key: string, amount: number): void {
    const f = m.zone ? this.zones.get(m.zone) : undefined;
    const run = f?.lair;
    if (!f || !run || run.cleared) return;
    run.hitters.add(key);
    if ((run.targets.has(m.id) || m.id === f.bossId) && amount > 0) run.damage.set(key, (run.damage.get(key) ?? 0) + amount);
  }

  // ---------------------------------------------------------------- Rooms (rooms.ts)

  /** Registers a room as a floor, so monsters, units, projectiles and snapshots work in it. */
  addRoom(info: RoomInfo): void {
    const f: Floor = {
      dungeonId: info.id,
      n: 0,
      zone: info.zone,
      layout: { w: info.map.w, h: info.map.h, terrain: info.map.terrain, rooms: [], exit: info.exit, boss: info.exit, bossRoom: -1, spots: [] },
      map: info.map,
      monsters: new Map(),
      total: 0,
      bossId: null,
      cleared: false,
      damage: new Map(),
      slam: null,
      nextSlam: 0,
      charge: null,
      nextCharge: 0,
      summoned: 0,
      scale: levelScale(1),
      fighting: false,
      fields: new Map(),
      day: this.game.world.day,
      pools: [],
      host: undefined as unknown as Host,
      levelFloor: 1,
      level: 1,
      summonKind: 'zombie',
      room: info,
    };
    f.host = this.floorHost(f);
    this.zones.set(f.zone, f);
  }

  dropRoom(zone: string): void {
    this.zones.delete(zone);
  }

  // ---------------------------------------------------------------- Lookups (combat, snapshots, movement)

  /** The map of a floor zone (Monster.zone). */
  zoneMap(zone: string): DungeonFloorMap | undefined {
    return this.zones.get(zone)?.map;
  }

  floorMapOf(p: Player): DungeonFloorMap | undefined {
    const z = zoneOf(p);
    return z ? this.zones.get(z)?.map : undefined;
  }

  /** Archetype host of a floor or lair (monsterAiTraits.ts: splits, death bursts). */
  hostOf(zone: string): Host | undefined {
    return this.zones.get(zone)?.host;
  }

  monstersOf(zone: string): Map<string, Monster> | undefined {
    return this.zones.get(zone)?.monsters;
  }

  /** A monster of the player's own floor. */
  monsterFor(p: Player, id: string): Monster | undefined {
    const z = zoneOf(p);
    return z ? this.zones.get(z)?.monsters.get(id) : undefined;
  }

  /** What the floor `welcome` needs; null (after putting the player back at their gate) if the floor is gone. */
  welcomeFloor(p: Player): { w: number; h: number; terrain: string; view: DungeonView } | null {
    const info = p.dungeon;
    const d = info ? this.dungeons.get(info.id) : undefined;
    const f = info ? d?.floors.get(info.floor) : undefined;
    if (!info || !d || !f) {
      this.takeOut(p, true);
      ensureValidPosition(this.game.world, p);
      return null;
    }
    return { w: f.map.w, h: f.map.h, terrain: f.map.terrainString, view: this.view(d, f) };
  }

  private view(d: Dungeon, f: Floor): DungeonView {
    const v: DungeonView = {
      id: d.id,
      floor: f.n,
      exit: { x: f.layout.exit.x, y: f.layout.exit.y },
      cleared: f.cleared,
      left: f.monsters.size,
      total: f.total,
      rank: d.rank,
      gateSec: d.kind === 'gate' && d.open ? Math.max(0, Math.round(d.until - this.game.world.simTime)) : 0,
      reached: d.reached,
      inside: d.inside.size,
    };
    if (f.layout.stairs) v.stairs = { x: f.layout.stairs.x, y: f.layout.stairs.y };
    if (d.kind === 'lairDungeon') v.permanent = true;
    const run = f.lair;
    if (run) {
      const site = run.site;
      const left = run.targets.size + (f.bossId && f.monsters.has(f.bossId) ? 1 : 0);
      v.left = left;
      v.total = run.total;
      v.cleared = run.cleared;
      v.permanent = true;
      v.lair = { id: site.id, name: site.name, objective: site.objective, danger: site.danger, totems: Math.min(LAIR_TOTEM_MAX, run.totems.size) };
    }
    return v;
  }

  /** S2C dungeon to every player inside `d` (each gets the view of their own floor). */
  private pushViews(d: Dungeon): void {
    const game = this.game;
    for (const key of d.inside) {
      const s = game.sessionOf(key);
      const p = s?.player;
      if (!s || !s.inWorld || !p || p.dungeon?.id !== d.id) continue;
      const f = d.floors.get(p.dungeon.floor);
      if (f) game.send(s, { t: 'dungeon', d: this.view(d, f) });
    }
  }

  /** inside / reached changed: views to the players inside, the gate landmark (or the lair) to the open world. */
  private changed(d: Dungeon): void {
    this.pushViews(d);
    if (d.lairId) this.game.lairs.markDirty(d.lairId);
    else if (d.open) this.game.broadcastWorld({ t: 'landmark', lm: this.landmark(d) });
  }

  // ---------------------------------------------------------------- Floors

  private ensureFloor(d: Dungeon, n: number): Floor {
    const have = d.floors.get(n);
    if (have) return have;
    const rng = mulberry32((d.seed + n * 7919) >>> 0);
    const layout = generateFloor(rng, n);
    const map = new DungeonFloorMap(layout.w, layout.h, layout.terrain);
    // Rework phase 5: a lair's dungeon takes its level from the zone of the lair (dungeonLevelAt); the admin gate keeps rank 0.
    const w = this.game.world;
    const floorLevel = d.kind === 'gate' ? dungeonLevel(d.rank + 1, n) : dungeonLevelAt(d.rank + 1, n, d.x + 0.5, d.y + 0.5, w.w, w.h);
    const f: Floor = {
      dungeonId: d.id,
      n,
      zone: `${d.id}:${n}`,
      layout,
      map,
      monsters: new Map(),
      total: 0,
      bossId: null,
      cleared: false,
      damage: new Map(),
      slam: null,
      nextSlam: 0,
      charge: null,
      nextCharge: 0,
      summoned: 0,
      scale: levelScale(floorLevel),
      fighting: false,
      fields: new Map(),
      day: d.day,
      pools: [],
      host: undefined as unknown as Host,
      levelFloor: n,
      level: floorLevel,
      summonKind: 'skeleton',
    };
    f.host = this.floorHost(f);
    const scale = f.scale;
    // Bestiary: a dungeon under a lair of a ring / island zone is home to that zone's monsters (kindFor otherwise).
    const fauna = d.kind === 'gate' ? [] : caveFauna(w.w, w.h, d.x + 0.5, d.y + 0.5);
    layout.spots.forEach((spot, i) => this.spawn(f, i >= 2 && fauna.length ? pickFauna(fauna, rng) : kindFor(n, i, rng), spot.x + 0.5, spot.y + 0.5, scale.hp, scale.damage, true));
    const last = n >= DUNGEON_FLOORS;
    const boss = this.spawn(
      f,
      'dungeon_lord',
      layout.boss.x + 0.5,
      layout.boss.y + 0.5,
      scale.hp * DUNGEON_BOSS.hpMult * (last ? DUNGEON_FINAL_BOSS.hp : 1),
      scale.damage * (last ? DUNGEON_FINAL_BOSS.damage : 1),
    );
    f.bossId = boss.id;
    f.total = f.monsters.size;
    d.floors.set(n, f);
    this.zones.set(f.zone, f);
    log(`Dungeon ${d.id}: floor ${n} generated (${layout.rooms.length} rooms, ${f.total} monsters, boss ${boss.maxHp} HP)`);
    return f;
  }

  /** A floor monster; `tiered` = may roll elite / champion (tierChance(day, floor)). */
  private spawn(f: Floor, kind: MonsterKind, x: number, y: number, hpMult: number, dmgMult: number, tiered = false): Monster {
    const m = this.game.mobs.create(kind, x, y, hpMult, dmgMult, f.level);
    const def = MONSTERS[kind];
    if (tiered && !def.dungeonBoss && !def.nestBoss && def.behavior !== 'static') {
      const tier = rollTier(f.day, f.levelFloor);
      if (tier) applyTier(m, tier);
    }
    m.zone = f.zone;
    m.noBurn = true;
    m.homeX = x;
    m.homeY = y;
    f.monsters.set(m.id, m);
    return m;
  }

  // ---------------------------------------------------------------- Lairs (atlas 2026-12-18)

  /** C2S lairEnter on an ACTIVE lair (lairs.ts checked range and status): into its instance, created on demand. */
  enterLair(s: Session, p: Player, site: LairSite): void {
    const id = `li_${site.id}`;
    let d = this.dungeons.get(id);
    if (!d) {
      d = this.newDungeon(id, 'lair', site, 0);
      this.ensureLairFloor(d, site);
    }
    log(`${p.name} entered lair ${site.id} (${site.theme}, danger ${site.danger})`);
    this.place(s, p, d, 1);
  }

  /** C2S lairEnter on a CLEARED lair (or dungeonEnter on "dg_<lairId>"): into its permanent dungeon. */
  enterLairDungeon(s: Session, p: Player, site: LairSite, rank: number, reached: number, floor: unknown): void {
    const game = this.game;
    const id = `dg_${site.id}`;
    const deepest = Math.max(1, reached);
    let n = deepest;
    if (floor !== undefined) {
      if (!isInt(floor) || floor < 1 || floor > deepest) {
        game.toast(s, deepest > 1 ? `Chỉ vào được tầng 1 đến ${deepest}` : 'Chỉ vào được tầng 1', 'error');
        return;
      }
      n = floor;
    }
    let d = this.dungeons.get(id);
    if (!d) d = this.newDungeon(id, 'lairDungeon', site, rank);
    d.reached = Math.max(d.reached, reached);
    log(`${p.name} entered the dungeon of lair ${site.id} at floor ${n}`);
    this.place(s, p, d, n);
  }

  private newDungeon(id: string, kind: 'lair' | 'lairDungeon', site: LairSite, rank: number): Dungeon {
    const now = this.game.world.simTime;
    const d: Dungeon = {
      id,
      kind,
      lairId: site.id,
      x: site.x,
      y: site.y,
      rank,
      day: this.game.world.day,
      seed: kind === 'lair' ? site.seed : randomInt(1, 2 ** 31 - 1),
      until: Infinity,
      open: true,
      floors: new Map(),
      reached: 0,
      inside: new Set(),
      pushAt: now + VIEW_PUSH_SEC,
    };
    this.dungeons.set(id, d);
    return d;
  }

  /**
   * The one floor of an active lair: generateLair(site.seed) by theme, guards (lairGuards(danger), LAIR_THEMES.guards
   * weights), the objective targets deep inside, the boss (nest_lord) next to them from LAIR_BOSS_DANGER (always for
   * objective 'boss'). HP / damage by the lair's level (worldLevel.ts lairLevel, levelScale).
   */
  private ensureLairFloor(d: Dungeon, site: LairSite): Floor {
    const have = d.floors.get(1);
    if (have) return have;
    const theme = LAIR_THEMES[site.theme];
    const want = OBJECTIVE_TARGETS[site.objective];
    const layout = generateLair(site.seed, site.theme, want.count, lairGuards(site.danger));
    const map = new DungeonFloorMap(layout.w, layout.h, layout.terrain);
    const day = this.game.world.day;
    const level = lairLevelAt(site.danger, site.x + 0.5, site.y + 0.5, this.game.world.w, this.game.world.h);
    const guardKinds = Object.entries(theme.guards).filter(([, w]) => (w ?? 0) > 0) as [MonsterKind, number][];
    guardKinds.sort((a, b) => b[1] - a[1]);
    const summonKind = guardKinds[0]?.[0] ?? 'zombie';
    // Bestiary: in a ring / island zone LAIR_ZONE_SHARE of the guards are the zone's own monsters, the rest the theme's.
    const fauna = caveFauna(this.game.world.w, this.game.world.h, site.x + 0.5, site.y + 0.5);
    if (fauna.length) {
      const themeSum = guardKinds.reduce((a, [, w]) => a + w, 0);
      const faunaSum = fauna.reduce((a, [, w]) => a + w, 0);
      const k = (themeSum * LAIR_ZONE_SHARE) / (1 - LAIR_ZONE_SHARE) / faunaSum;
      for (const [kind, w] of fauna) guardKinds.push([kind, w * k]);
    }
    const f: Floor = {
      dungeonId: d.id,
      n: 1,
      zone: `${d.id}:1`,
      layout: { w: layout.w, h: layout.h, terrain: layout.terrain, rooms: [], exit: layout.exit, boss: layout.boss, bossRoom: -1, spots: layout.guards },
      map,
      monsters: new Map(),
      total: 0,
      bossId: null,
      cleared: false,
      damage: new Map(),
      slam: null,
      nextSlam: 0,
      charge: null,
      nextCharge: 0,
      summoned: 0,
      scale: levelScale(level),
      fighting: false,
      fields: new Map(),
      day,
      pools: [],
      host: undefined as unknown as Host,
      levelFloor: Math.max(1, site.danger),
      level,
      summonKind,
    };
    f.host = this.floorHost(f);
    const run: LairRun = { site, targets: new Set(), totems: new Set(), total: 0, damage: new Map(), hitters: new Set(), cleared: false };
    f.lair = run;
    // Guards: kinds picked by weight (deterministic from the seed, so a lair always has the same garrison).
    const rng = mulberry32((site.seed ^ 0x5bd1e995) >>> 0);
    const sum = guardKinds.reduce((a, [, w]) => a + w, 0);
    for (const g of layout.guards) {
      let r = rng() * sum;
      let kind = guardKinds[0]?.[0] ?? 'zombie';
      for (const [k, w] of guardKinds) {
        r -= w;
        if (r < 0) {
          kind = k;
          break;
        }
      }
      this.spawn(f, kind, g.x + 0.5, g.y + 0.5, f.scale.hp, f.scale.damage, true);
    }
    if (want.kind) {
      for (const t of layout.targets) {
        const m = this.spawn(f, want.kind, t.x + 0.5, t.y + 0.5, f.scale.hp, f.scale.damage);
        m.a = 0;
        run.targets.add(m.id);
        if (want.kind === 'lair_totem') run.totems.add(m.id);
      }
    }
    if (site.danger >= LAIR_BOSS_DANGER || site.objective === 'boss') {
      const boss = this.spawn(f, 'nest_lord', layout.boss.x + 0.5, layout.boss.y + 0.5, f.scale.hp * LAIR_BOSS_HP, f.scale.damage);
      f.bossId = boss.id;
    }
    run.total = run.targets.size + (f.bossId ? 1 : 0);
    f.total = f.monsters.size;
    d.floors.set(1, f);
    this.zones.set(f.zone, f);
    log(`Lair ${site.id} (${site.theme}/${site.objective}, danger ${site.danger}): instance with ${layout.guards.length} guards, ${run.targets.size} targets${f.bossId ? ', boss' : ''}`);
    return f;
  }

  /** Objective targets: never move or attack; a core / egg calls in its summon while a player is within its aggro range. */
  private staticTick(f: Floor, m: Monster, players: Player[]): void {
    const sm = MONSTERS[m.kind].summon;
    const run = f.lair;
    if (!sm || (run && run.cleared)) return;
    const range = MONSTERS[m.kind].aggroRange;
    if (!players.some((p) => !p.dead && Math.hypot(p.x - m.x, p.y - m.y) <= range)) return;
    const now = this.game.world.simTime;
    if (m.nextSummon === undefined) m.nextSummon = now + sm.every * 0.3;
    if (now < m.nextSummon) return;
    m.nextSummon = now + sm.every;
    let living = 0;
    for (const x of f.monsters.values()) if (x.minionOf === m.id) living++;
    const room = Math.min(sm.n, sm.max - living);
    let made = 0;
    for (let i = 0; i < room; i++) if (f.host.summon(sm.kind, m.x, m.y, m)) made++;
    if (made) {
      f.total = Math.max(f.total, f.monsters.size);
      this.say(f, m, m.kind === 'lair_egg' ? '🥚 Nở!' : '📯 Gọi quân!');
    }
  }

  /** A monster of an active lair died: kill pay, objective bookkeeping, and the clear (exactly once). */
  private lairDeath(d: Dungeon, f: Floor, run: LairRun, m: Monster, killer: { player: Player; session: Session | null } | null): void {
    const game = this.game;
    const wasBoss = m.id === f.bossId;
    if (wasBoss) f.bossId = null;
    run.targets.delete(m.id);
    run.totems.delete(m.id);
    if (killer) {
      const { player, session } = killer;
      const def = MONSTERS[m.kind];
      const parts: string[] = [];
      let overflow = false;
      if (!m.minionOf && !wasBoss) {
        for (const g of rollMonsterDrops(player, def.drops)) {
          const n = g.qty - addItem(player.inv, g.item, g.qty);
          if (n > 0) parts.push(`+${n} ${ITEMS[g.item].icon}`);
          if (n < g.qty) overflow = true;
        }
      }
      const xp = killXp(m, player.level, def.xp * (m.minionOf ? 0.5 : 1) * (wasBoss ? lairPower(run.site.danger) : 1));
      if (xp > 0) parts.push(`· +${xp} XP`);
      if (session && parts.length) game.send(session, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y), text: parts.join(' ') });
      if (session && overflow) game.toast(session, 'Túi đồ đã đầy', 'error');
      giveXp(game, player, xp);
      game.story.onKill(player);
    }
    if (!run.cleared && run.targets.size === 0 && !f.bossId) this.clearRun(d, f, run);
    else if (run.targets.has(m.id) || wasBoss || MONSTERS[m.kind].behavior === 'static') this.changed(d);
    else this.pushViews(d);
  }

  /** Clears an active lair's instance (exactly once): lairs.ts decides the rewards; everyone is sent out later. */
  private clearRun(d: Dungeon, f: Floor, run: LairRun, extraEligible?: string): void {
    if (run.cleared) return;
    run.cleared = true;
    f.cleared = true;
    f.slam = null;
    f.charge = null;
    d.exitAt = this.game.world.simTime + LAIR_EXIT_DELAY_SEC;
    const inside = [...d.inside];
    this.game.lairs.onCleared(run.site, run, inside, extraEligible);
    this.changed(d);
  }

  /** Admin clearLair: clears the instance if one runs (everyone inside as usual); false = no instance. */
  forceClearLair(lairId: string, adminKey: string): boolean {
    const d = this.dungeons.get(`li_${lairId}`);
    const f = d?.floors.get(1);
    if (!d || !f?.lair) return false;
    if (f.lair.cleared) return true;
    this.clearRun(d, f, f.lair, adminKey);
    return true;
  }

  /** LAIR_EXIT_DELAY_SEC after a clear: everyone still inside goes back out to the entrance; the instance ends. */
  private sendAllOut(d: Dungeon): void {
    const game = this.game;
    for (const key of [...d.inside]) {
      const s = game.sessionOf(key);
      const p = game.players.get(key);
      if (!p || p.dungeon?.id !== d.id) {
        d.inside.delete(key);
        continue;
      }
      game.trades.cancelForMove(p.key);
      if (s) closeChestFor(game, s);
      p.dungeon = undefined;
      d.inside.delete(key);
      p.x = d.x + 0.5;
      p.y = d.y + 0.5;
      ensureValidPosition(game.world, p);
      if (s && s.inWorld) game.sendWelcome(s, p);
    }
    this.remove(d);
  }

  // ---------------------------------------------------------------- Moving players between maps

  /** Puts the player on floor n of d (entering, or going down) and sends that floor's welcome. */
  private place(s: Session, p: Player, d: Dungeon, n: number): void {
    const game = this.game;
    const f = this.ensureFloor(d, n);
    game.trades.cancelForMove(p.key);
    closeChestFor(game, s);
    if (p.dungeon) {
      p.dungeon.id = d.id;
      p.dungeon.floor = n;
    } else {
      p.dungeon = { id: d.id, floor: n, backX: p.x, backY: p.y };
    }
    p.x = f.layout.exit.x + 0.5;
    p.y = f.layout.exit.y + 0.5;
    ensureValidPosition(f.map, p);
    d.inside.add(p.key);
    d.emptySince = undefined;
    if (n > d.reached) d.reached = n;
    if (d.kind === 'lairDungeon' && d.lairId) this.game.lairs.setReached(d.lairId, n);
    game.sendWelcome(s, p);
    if (f.lair) {
      const run = f.lair;
      const left = run.targets.size + (f.bossId && f.monsters.has(f.bossId) ? 1 : 0);
      const goal = OBJECTIVE_TEXT[run.site.objective] + (run.site.objective !== 'boss' && f.bossId ? ' và hạ Chúa ổ' : '');
      game.banner(s, 'info', `${LAIR_THEMES[run.site.theme].icon} ${run.site.name.toUpperCase()}`, run.cleared ? 'Ổ quái đã bị dọn sạch' : `${goal} · còn ${left}/${run.total}`);
      this.changed(d);
      return;
    }
    const last = n >= DUNGEON_FLOORS;
    const left = f.monsters.size;
    const sub = f.cleared
      ? last
        ? 'Hầm ngục đã bị chinh phục'
        : 'Tầng này đã sạch: cầu thang xuống đã mở'
      : last
        ? `Tầng cuối · ${left} quái · hạ Chúa hầm ngục để chinh phục hầm ngục`
        : `${left} quái · hạ Chúa hầm ngục để mở cầu thang xuống tầng ${n + 1}`;
    game.banner(s, 'info', `⛓ HẦM NGỤC · TẦNG ${n}/${DUNGEON_FLOORS}`, sub);
    this.changed(d);
  }

  /** Takes the player off their dungeon (toBack: back to the gate tile). Ends the dungeon if its gate is closed and it is empty. */
  private takeOut(p: Player, toBack: boolean): void {
    const info = p.dungeon;
    if (!info) return;
    p.dungeon = undefined;
    if (toBack) {
      p.x = info.backX;
      p.y = info.backY;
    }
    const d = this.dungeons.get(info.id);
    if (!d) return;
    d.inside.delete(p.key);
    if (!d.inside.size) {
      if (d.kind === 'gate' && !d.open) return this.remove(d);
      if (d.kind === 'lairDungeon') return this.remove(d); // floors are fresh next time; reached is kept by lairs.ts
      if (d.kind === 'lair') {
        if (d.floors.get(1)?.lair?.cleared) return this.remove(d);
        d.emptySince = this.game.world.simTime;
      }
    }
    this.changed(d);
  }

  /** C2S dungeonEnter {id, floor?}. */
  handleEnter(s: Session, p: Player, m: Record<string, unknown>): void {
    const game = this.game;
    if (p.dead) return;
    if (p.dungeon) {
      game.toast(s, game.rooms.roomOf(p) ? 'Hãy ra ngoài trước' : 'Bạn đang ở trong hầm ngục', 'error');
      return;
    }
    // A cleared lair's permanent gate ("dg_<lairId>"): lairs.ts checks the lair and enters its dungeon.
    if (typeof m.id === 'string' && m.id.startsWith('dg_')) {
      game.lairs.handleEnter(s, p, { id: m.id.slice(3), floor: m.floor });
      return;
    }
    const d = typeof m.id === 'string' ? this.dungeons.get(m.id) : undefined;
    if (!d || !d.open || d.kind !== 'gate') {
      game.toast(s, `${GATE_NAME} đã đóng`, 'error');
      return;
    }
    if (Math.hypot(p.x - (d.x + 0.5), p.y - (d.y + 0.5)) > INTERACT_RANGE + 0.5) {
      game.toast(s, `Hãy lại gần ${GATE_NAME.toLowerCase()} hơn`, 'error');
      return;
    }
    const deepest = Math.max(1, d.reached);
    let floor = deepest;
    if (m.floor !== undefined) {
      if (!isInt(m.floor) || m.floor < 1 || m.floor > deepest) {
        game.toast(s, deepest > 1 ? `Chỉ vào được tầng 1 đến ${deepest}` : 'Chỉ vào được tầng 1', 'error');
        return;
      }
      floor = m.floor;
    }
    log(`${p.name} entered dungeon ${d.id} at floor ${floor}`);
    this.place(s, p, d, floor);
  }

  /** C2S dungeonDown: the stairs of a cleared floor. */
  handleDown(s: Session, p: Player): void {
    const game = this.game;
    const info = p.dungeon;
    if (!info || p.dead) return;
    const d = this.dungeons.get(info.id);
    const f = d?.floors.get(info.floor);
    if (!d || !f) return;
    const st = f.layout.stairs;
    if (!st) {
      game.toast(s, 'Đây là tầng cuối của hầm ngục', 'error');
      return;
    }
    if (!f.cleared) {
      game.toast(s, 'Cầu thang còn khóa: hạ Chúa hầm ngục của tầng này trước', 'error');
      return;
    }
    if (Math.hypot(p.x - (st.x + 0.5), p.y - (st.y + 0.5)) > INTERACT_RANGE + 0.5) {
      game.toast(s, 'Hãy lại gần cầu thang hơn', 'error');
      return;
    }
    log(`${p.name} went down to floor ${f.n + 1} of dungeon ${d.id}`);
    this.place(s, p, d, f.n + 1);
  }

  /** C2S dungeonLeave: back to the gate in the open world. */
  handleLeave(s: Session, p: Player): void {
    const game = this.game;
    if (!p.dungeon || p.dead) return;
    if (game.rooms.roomOf(p)) return game.rooms.handleLeave(s, p);
    game.trades.cancelForMove(p.key);
    closeChestFor(game, s);
    const id = p.dungeon.id;
    this.takeOut(p, true);
    ensureValidPosition(game.world, p);
    game.sendWelcome(s, p);
    game.toast(s, 'Đã rời hầm ngục');
    log(`${p.name} left dungeon ${id}`);
  }

  /** A dead player respawns: out of the dungeon (the caller puts them home and sends the open-world welcome). */
  exitForRespawn(s: Session, p: Player): boolean {
    if (!p.dungeon) return false;
    if (this.game.rooms.roomOf(p)) {
      this.game.trades.cancelForMove(p.key);
      closeChestFor(this.game, s);
      this.onLeaveGame(p);
      return true;
    }
    this.game.trades.cancelForMove(p.key);
    closeChestFor(this.game, s);
    this.takeOut(p, false);
    return true;
  }

  /** The player left the game (disconnect, replaced) while inside: they wait at the gate. */
  onLeaveGame(p: Player): void {
    if (!p.dungeon) return;
    const room = this.game.rooms.roomOf(p);
    if (room) {
      this.game.rooms.setOutside(p);
      if (room.core) houseChanged(this.game, room.core);
      return;
    }
    this.takeOut(p, true);
    ensureValidPosition(this.game.world, p);
  }

  /** The world closes: everyone inside is put back at their gate and every dungeon and gate ends. */
  closeAll(): void {
    for (const p of this.game.players.values()) {
      if (!p.dungeon) continue;
      p.x = p.dungeon.backX;
      p.y = p.dungeon.backY;
      p.dungeon = undefined;
    }
    this.game.rooms.clear();
    if (this.dungeons.size) log(`${this.dungeons.size} dungeon(s) ended (world closed)`);
    const lairIds = [...this.dungeons.values()].map((d) => d.lairId).filter((id): id is string => !!id);
    this.dungeons.clear();
    this.zones.clear();
    for (const id of lairIds) this.game.lairs.markDirty(id);
  }

  // ---------------------------------------------------------------- Tick

  update(dt: number): void {
    const game = this.game;
    const now = game.world.simTime;
    for (const d of [...this.dungeons.values()]) {
      if (d.kind === 'lair') {
        if (d.exitAt !== undefined && now >= d.exitAt) this.sendAllOut(d);
        else if (!d.inside.size && d.emptySince !== undefined && now - d.emptySince >= LAIR_RESET_EMPTY_SEC) {
          log(`Lair instance ${d.id} dropped (empty for ${LAIR_RESET_EMPTY_SEC} s)`);
          this.remove(d);
        }
        continue;
      }
      if (d.kind === 'lairDungeon') {
        if (!d.inside.size) this.remove(d);
        continue;
      }
      if (d.open && now >= d.until) this.closeGate(d);
      else if (!d.open && !d.inside.size) this.remove(d);
    }
    // Living players per floor: only floors with someone alive on them run.
    const byZone = new Map<string, Player[]>();
    for (const p of game.allPlayers()) {
      if (p.dead || !p.dungeon) continue;
      const z = zoneOf(p)!;
      const list = byZone.get(z);
      if (list) list.push(p);
      else byZone.set(z, [p]);
    }
    for (const [zone, players] of byZone) {
      const f = this.zones.get(zone);
      if (f) this.updateFloor(f, players, dt);
    }
    for (const d of this.dungeons.values()) {
      if (now < d.pushAt) continue;
      d.pushAt = now + VIEW_PUSH_SEC;
      this.pushViews(d);
    }
  }

  private updateFloor(f: Floor, players: Player[], dt: number): void {
    for (const m of [...f.monsters.values()]) {
      if (f.monsters.get(m.id) !== m) continue;
      if (behaviorOf(m.kind) === 'static') {
        preTick(this.game, m, f.monsters, dt); // statuses (damage over time) only; it never moves or attacks
        if (f.monsters.get(m.id) === m) this.staticTick(f, m, players);
        continue;
      }
      if (m.minionOf && m.minionVanish && !f.monsters.has(m.minionOf)) {
        f.monsters.delete(m.id);
        f.total = Math.max(0, f.total - 1);
        this.game.sendNear(m.x, m.y, { t: 'fx', kind: 'summon', x: round2(m.x), y: round2(m.y) }, f.zone);
        continue;
      }
      if (m.id === f.bossId) bossTick(this.game, m, players);
      if (!preTick(this.game, m, f.monsters, dt)) continue; // died of a status, or stunned
      if (m.id === f.bossId) this.bossAi(f, m, players, dt);
      else this.mobAi(f, m, players, dt);
    }
    this.separate(f);
  }

  /** Archetype host of a floor: walks along the corridors, shots need a clear line over floor tiles. */
  private floorHost(f: Floor): Host {
    const game = this.game;
    return {
      game,
      zone: f.zone,
      collide: f.map,
      moveTo: (m, x, y, step) => this.walkTo(f, m, x, y, step),
      moveAway: (m, x, y, step) => {
        if (!(step > 0)) return;
        const d = Math.hypot(m.x - x, m.y - y) || 1;
        const res = moveCircle(f.map, m.x, m.y, ((m.x - x) / d) * step, ((m.y - y) / d) * step, wallRadius(m), true);
        m.x = res.x;
        m.y = res.y;
      },
      los: (x0, y0, x1, y1) => sightClear(f.map, x0, y0, x1, y1),
      separated: () => false,
      canHit: (m, p) => canBeTargeted(p, m, game.world.simTime) && zoneOf(p) === f.zone && !!game.sessionOf(p.key)?.inWorld,
      speed: (m) => this.speedOf(f, m),
      summon: (kind, x, y, by) => {
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 1.2 + Math.random() * 1.3;
          const sx = x + Math.cos(a) * r;
          const sy = y + Math.sin(a) * r;
          if (circleBlocked(f.map, sx, sy, 0.4, true) || !this.lineClear(f.map, x, y, sx, sy, 0.4)) continue;
          const z = this.spawn(f, kind, sx, sy, f.scale.hp, f.scale.damage);
          z.minionOf = by.id;
          z.homeX = by.homeX;
          z.homeY = by.homeY;
          f.total++;
          return z;
        }
        return null;
      },
      monsters: () => f.monsters.values(),
    };
  }

  // ---------------------------------------------------------------- AI

  /** Steps on foot from (fx, fy) to the tile of (tx, ty) on floor f; -1 = no way. */
  private steps(f: Floor, fx: number, fy: number, tx: number, ty: number): number {
    return this.field(f, Math.floor(tx), Math.floor(ty))[Math.floor(fy) * f.map.w + Math.floor(fx)] ?? -1;
  }

  /**
   * The current target while the walk to it is not much longer than when the chase began, else the nearest living
   * player within aggro range (straight line). `allowed` filters both (the boss's leash).
   */
  private pickTarget(f: Floor, m: Monster, players: Player[], allowed?: (p: Player) => boolean): { p: Player; d: number } | null {
    const aggro = f.room ? ROOM_AGGRO : Math.min(MONSTERS[m.kind].aggroRange, AGGRO_MAX);
    if (m.targetKey) {
      const p = players.find((q) => q.key === m.targetKey && canBeTargeted(q, m, this.game.world.simTime));
      if (p && (!allowed || allowed(p))) {
        const d = Math.hypot(p.x - m.x, p.y - m.y);
        const s = this.steps(f, m.x, m.y, p.x, p.y);
        const limit = Math.max(this.chaseFrom.get(m) ?? 0, aggro * CHASE_MULT) + CHASE_EXTRA;
        if (s >= 0 ? s <= limit : d <= aggro * CHASE_MULT + CHASE_EXTRA) return { p, d };
      }
      m.targetKey = undefined;
    }
    let best: { p: Player; d: number } | null = null;
    for (const p of players) {
      if (!canBeTargeted(p, m, this.game.world.simTime) || (allowed && !allowed(p))) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d <= aggro && (!best || d < best.d)) best = { p, d };
    }
    if (best) {
      m.targetKey = best.p.key;
      this.chaseFrom.set(m, Math.max(0, this.steps(f, m.x, m.y, best.p.x, best.p.y)));
    }
    return best;
  }

  private mobAi(f: Floor, m: Monster, players: Player[], dt: number): void {
    const game = this.game;
    if (game.mobs.tickWindup(m)) return; // a melee wind-up in progress (MonsterState.wind)
    if (archetypeBusy(f.host, m, players, dt)) return; // a slam or a leap in progress
    const taunt = tauntedBy(game, m, game.world.simTime);
    if (taunt) {
      m.hidden = false;
      m.targetKey = taunt.key;
      this.engage(f, m, taunt, Math.hypot(taunt.x - m.x, taunt.y - m.y), dt);
      return;
    }
    if (ambushCheck(f.host, m, players)) return; // hidden until someone comes close
    if (neutralCalm(f.host, m, players)) {
      // Neutral (bestiary): minds its own business until provoked.
      m.ai = 'patrol';
      this.wander(f, m, dt);
      return;
    }
    // Chase leash (agent W, eliteDash.ts): a player chased CHASE_LEASH_SEC without being reached is ignored a moment.
    const now = game.world.simTime;
    const t = this.pickTarget(f, m, players, (p) => leashAllows(m, p.key, now));
    const gap = t ? this.steps(f, m.x, m.y, t.p.x, t.p.y) : -1;
    if (t && !leashGiveUp(m, t.p, t.d, now, gap >= 0 ? gap : t.d)) {
      m.idleSince = undefined;
      this.engage(f, m, t.p, t.d, dt);
      return;
    }
    if (game.minions.monsterTick(f.host, m, dt)) return; // summoned units of players near it
    onIdle(m, now);
    m.ai = 'patrol';
    if (leashReturning(m, now) && m.homeX !== undefined && m.homeY !== undefined && Math.hypot(m.x - m.homeX, m.y - m.homeY) > 1.5) {
      m.ai = 'return';
      this.walkTo(f, m, m.homeX, m.homeY, this.speedOf(f, m) * dt);
      return;
    }
    this.wander(f, m, dt);
  }

  /** Walking speed of a floor monster (dungeonSpeed; the boss has its own, faster when enraged), with tiers and statuses. */
  private speedOf(f: Floor, m: Monster): number {
    // Lair monsters walk at their open-world speed (no dungeon buff); the lair boss as the nest lord.
    const kindSpeed = f.lair || f.room ? MONSTERS[m.kind].speed : dungeonSpeed(MONSTERS[m.kind].speed);
    const bossSpeed = f.lair ? MONSTERS[m.kind].speed : DUNGEON_BOSS.speed;
    const base = m.id !== f.bossId ? kindSpeed : bossSpeed * (this.enraged(m) ? DUNGEON_BOSS.enrage.speed : 1);
    const speed = moveSpeed(m, base, this.game.world.simTime);
    // Normal monsters never outrun a walking player (agent W, shared/movement.ts); elites dash instead (eliteDash.ts).
    return m.id !== f.bossId ? Math.min(DUNGEON_NORMAL_SPEED_MAX, speed) : speed;
  }

  /** Phase 3 (below PHASE_3 of its hp) = enraged. */
  private enraged(m: Monster): boolean {
    return (m.phase ?? 1) >= 3 || m.hp < m.maxHp * PHASE_3;
  }

  private bossAi(f: Floor, m: Monster, players: Player[], dt: number): void {
    const game = this.game;
    const now = game.world.simTime;
    const def = MONSTERS[m.kind];
    const hit = def.damage * m.dmgMult;
    const rate = this.enraged(m) ? DUNGEON_BOSS.enrage.rate : 1;
    const phase = m.phase ?? 1;

    // Poison pools of phase-3 slams.
    if (f.pools.length) {
      f.pools = f.pools.filter((pl) => {
        if (now >= pl.until) return false;
        if (now >= pl.next) {
          pl.next = now + 1;
          for (const p of players) if (!p.dead && Math.hypot(p.x - pl.x, p.y - pl.y) <= pl.r) applyStatus(game, { kind: 'player', p }, 'poison', BOSS_POOL_POISON_SEC, pl.dps, m.id);
        }
        return true;
      });
    }

    // A telegraphed slam lands after its delay; the boss stands still meanwhile.
    if (f.slam) {
      if (now < f.slam.at) return;
      const { x, y, r, pool } = f.slam;
      f.slam = null;
      f.nextSlam = now + DUNGEON_BOSS_SLAM.every / rate;
      const dmg = hit * DUNGEON_BOSS_SLAM.mult;
      game.minions.areaHit(m, x, y, r, dmg);
      for (const p of players) if (!p.dead && Math.hypot(p.x - x, p.y - y) <= r) monsterHitsPlayer(game, m, p, dmg, `${m.kind} slam`);
      if (pool) {
        f.pools.push({ x, y, r, until: now + BOSS_POOL_SEC, next: now, dps: hit * BOSS_POOL_DPS });
        game.sendNear(x, y, { t: 'fx', kind: 'poison', x: round2(x), y: round2(y), r, dur: BOSS_POOL_SEC }, f.zone);
      }
    }

    // Charge: stand and aim during the warning, then rush to the marked spot; hit whoever is there when it stops.
    if (f.charge) {
      const c = f.charge;
      if (now < c.at) return;
      const cs = DUNGEON_BOSS.charge;
      const left = Math.hypot(c.x - m.x, c.y - m.y);
      if (left > 0.3 && now < c.until) {
        const bx = m.x;
        const by = m.y;
        this.walkTo(f, m, c.x, c.y, cs.dashSpeed * dt * monsterMoveMult(m, now));
        if (Math.hypot(m.x - bx, m.y - by) > 1e-3) return;
      }
      f.charge = null;
      f.nextCharge = now + cs.every / rate;
      m.nextAttack = Math.max(m.nextAttack, now + 0.5);
      game.minions.areaHit(m, m.x, m.y, cs.radius, hit * cs.mult);
      for (const p of players) if (!p.dead && Math.hypot(p.x - m.x, p.y - m.y) <= cs.radius) monsterHitsPlayer(game, m, p, hit * cs.mult, `${m.kind} charge`);
      return;
    }

    // A melee wind-up in progress (MonsterState.wind) takes the tick.
    if (game.mobs.tickWindup(m)) return;

    if (!players.some((p) => !p.dead && Math.hypot(p.x - m.x, p.y - m.y) <= BOSS_HEAL_RANGE)) {
      if (m.hp < m.maxHp) {
        m.hp = m.maxHp;
        m.prevHp = m.hp;
        m.phase = 1;
        f.damage.clear();
        f.summoned = 0;
      }
      f.fighting = false;
      m.targetKey = undefined;
    }

    // Summon (phase 2+): skeletons the first time its HP drops below each threshold.
    const sm = DUNGEON_BOSS.summon;
    while (f.summoned < BOSS_SUMMON_AT.length && m.hp < m.maxHp * BOSS_SUMMON_AT[f.summoned]) {
      f.summoned++;
      let made = 0;
      for (let i = 0; i < sm.count * 4 && made < sm.count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 1.5 + Math.random() * 1.5;
        const x = m.x + Math.cos(a) * r;
        const y = m.y + Math.sin(a) * r;
        if (circleBlocked(f.map, x, y, 0.4, true) || !this.lineClear(f.map, m.x, m.y, x, y, 0.4)) continue;
        const s = this.spawn(f, f.summonKind, x, y, f.scale.hp, f.scale.damage);
        s.homeX = m.homeX;
        s.homeY = m.homeY;
        s.minionOf = m.id;
        made++;
        game.sendNear(x, y, { t: 'fx', kind: 'summon', x: round2(x), y: round2(y) }, f.zone);
      }
      f.total += made;
      if (made) this.say(f, m, '📯 Gọi quân!');
    }

    const hx = m.homeX ?? m.x;
    const hy = m.homeY ?? m.y;
    const dHome = Math.hypot(m.x - hx, m.y - hy);
    const home = this.field(f, Math.floor(hx), Math.floor(hy));
    const w = f.map.w;
    const fromHome = (x: number, y: number) => home[Math.floor(y) * w + Math.floor(x)] ?? -1;
    const mine = fromHome(m.x, m.y);
    const speed = this.speedOf(f, m);
    if (mine < 0 ? dHome > BOSS_LEASH_STEPS : mine > BOSS_LEASH_STEPS + 2) {
      m.targetKey = undefined;
      f.fighting = false;
      this.walkTo(f, m, hx, hy, speed * dt);
      return;
    }
    const inLeash = (p: Player) => {
      const s = fromHome(p.x, p.y);
      return s >= 0 && s <= BOSS_LEASH_STEPS;
    };
    const taunt = tauntedBy(game, m, now);
    const t = taunt && inLeash(taunt) ? { p: taunt, d: Math.hypot(taunt.x - m.x, taunt.y - m.y) } : this.pickTarget(f, m, players, inLeash);
    if (!t) {
      f.fighting = false;
      if (dHome > 1.5) this.walkTo(f, m, hx, hy, speed * 0.6 * dt);
      return;
    }
    if (!f.fighting) {
      f.fighting = true;
      f.nextSlam = now + DUNGEON_BOSS_SLAM.every * 0.6;
      f.nextCharge = now + 1.5;
    }
    const reach = PLAYER_RADIUS + monsterRadius(m.kind) + 0.4 + DUNGEON_BOSS.reach;
    if (phase >= 2 && now >= f.nextSlam && t.d <= reach + 1) {
      const r = DUNGEON_BOSS_SLAM.radius * (phase >= 3 ? BOSS_BIG_SLAM : 1);
      f.slam = { x: m.x, y: m.y, at: now + DUNGEON_BOSS_SLAM.delay / rate, r, pool: phase >= 3 };
      this.telegraph(f, m.x, m.y, r, DUNGEON_BOSS_SLAM.delay / rate);
      this.say(f, m, '⚠ Đập đất!');
      return;
    }
    const cs = DUNGEON_BOSS.charge;
    if (now >= f.nextCharge && t.d >= cs.minDist) {
      const steps = this.steps(f, m.x, m.y, t.p.x, t.p.y);
      if (steps >= 0 && steps <= cs.maxDist) {
        const delay = cs.delay / rate;
        f.charge = { x: t.p.x, y: t.p.y, at: now + delay, until: now + delay + cs.dashMax };
        this.telegraph(f, t.p.x, t.p.y, cs.radius, delay + 0.3);
        this.say(f, m, '⚡ Lao tới!');
        return;
      }
    }
    this.engage(f, m, t.p, t.d, dt, DUNGEON_BOSS.reach, rate);
  }

  private telegraph(f: Floor, x: number, y: number, r: number, dur: number): void {
    this.game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r, dur: round2(dur) }, f.zone);
  }

  private say(f: Floor, m: Monster, text: string): void {
    this.game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1), text }, f.zone);
  }

  /** Melee in reach, otherwise chase (walls are walked around along the distance field). */
  private engage(f: Floor, m: Monster, target: Player, dist: number, dt: number, extraReach = 0, rate = 1): void {
    if (this.game.minions.divert(f.host, m, dist, dt, extraReach, rate)) return; // a summoned unit in between
    const def = MONSTERS[m.kind];
    m.a = Math.atan2(target.y - m.y, target.x - m.x);
    // Archetypes (ranged skeletons, necromancers, golem slams, bats): monsterai.ts; false = plain melee below.
    if (m.id !== f.bossId && archetypeEngage(f.host, m, target, dist, dt)) return;
    const reach = PLAYER_RADIUS + monsterRadius(m.kind) + 0.4 + extraReach;
    if (dist <= reach) {
      m.ai = 'attack';
      // Wind-up first (MonsterState.wind); the hit lands in tickWindup if the player is still in reach.
      if (this.game.world.simTime >= m.nextAttack) this.game.mobs.startWindup(m, target, reach, def.damage * m.dmgMult, def.attackCooldown, rate * attackRate(m));
      return;
    }
    m.ai = 'chase';
    this.walkTo(f, m, target.x, target.y, this.speedOf(f, m) * dt);
  }

  /** BFS steps toward tile (tx, ty) over floor tiles (8-way, no corner cutting); -1 = unreachable. */
  private field(f: Floor, tx: number, ty: number): Int32Array {
    const map = f.map;
    const key = ty * map.w + tx;
    const now = this.game.world.simTime;
    const cached = f.fields.get(key);
    if (cached && now - cached.at < FIELD_TTL) return cached.dist;
    const w = map.w;
    const dist = new Int32Array(w * map.h).fill(-1);
    if (map.isFloor(tx, ty)) {
      const q = [tx, ty];
      dist[key] = 0;
      for (let i = 0; i < q.length; i += 2) {
        const x = q[i];
        const y = q[i + 1];
        const d = dist[y * w + x];
        for (const [dx, dy] of NEIGHBOURS) {
          const nx = x + dx;
          const ny = y + dy;
          if (!map.isFloor(nx, ny) || dist[ny * w + nx] >= 0) continue;
          if (dx && dy && (!map.isFloor(x + dx, y) || !map.isFloor(x, y + dy))) continue;
          dist[ny * w + nx] = d + 1;
          q.push(nx, ny);
        }
      }
    }
    if (f.fields.size > 64) f.fields.clear();
    f.fields.set(key, { at: now, dist });
    return dist;
  }

  /** Whether a circle of radius r can slide straight from (x0, y0) to (x1, y1). */
  private lineClear(map: DungeonFloorMap, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(d / 0.25));
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      if (circleBlocked(map, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, r, true)) return false;
    }
    return true;
  }

  /**
   * Walks toward (gx, gy): straight when the way is clear, otherwise along the distance field, aiming at the
   * farthest of the next few tiles on the path that can be reached in a straight line (smooth corners).
   */
  private walkTo(f: Floor, m: Walker, gx: number, gy: number, step: number, r = wallRadius(m as Monster)): void {
    const map = f.map;
    let ax = gx;
    let ay = gy;
    if (!this.lineClear(map, m.x, m.y, gx, gy, r)) {
      const w = map.w;
      const dist = this.field(f, Math.floor(gx), Math.floor(gy));
      let cx = Math.floor(m.x);
      let cy = Math.floor(m.y);
      let aim: [number, number] | null = null;
      for (let k = 0; k < 4; k++) {
        const here = dist[cy * w + cx];
        if (here <= 0) break;
        let best: [number, number] | null = null;
        let bestD = here;
        for (const [dx, dy] of NEIGHBOURS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!map.inBounds(nx, ny)) continue;
          // Same moves as the field: no cutting a wall corner diagonally (two walls meeting at a point).
          if (dx && dy && (!map.isFloor(cx + dx, cy) || !map.isFloor(cx, cy + dy))) continue;
          const nd = dist[ny * w + nx];
          if (nd < 0 || nd >= bestD) continue;
          best = [nx, ny];
          bestD = nd;
        }
        if (!best) break;
        [cx, cy] = best;
        const pt = aimPoint(map, cx, cy, r);
        if (!aim || this.lineClear(map, m.x, m.y, pt[0], pt[1], r)) aim = pt;
        else break;
      }
      if (aim) [ax, ay] = aim;
    }
    const dx = ax - m.x;
    const dy = ay - m.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-3 || !(step > 0)) return;
    const s = Math.min(step, d);
    const ux = dx / d;
    const uy = dy / d;
    // Stuck on a corner (no progress): slide off at an angle for a moment.
    const now = this.game.world.simTime;
    const steering = now < m.steerUntil;
    const turn = steering ? m.steerSide * STEER_ANGLE : 0;
    const mx = ux * Math.cos(turn) - uy * Math.sin(turn);
    const my = ux * Math.sin(turn) + uy * Math.cos(turn);
    const res = moveCircle(map, m.x, m.y, mx * s, my * s, r, true);
    const progress = (res.x - m.x) * ux + (res.y - m.y) * uy;
    m.x = res.x;
    m.y = res.y;
    m.a = Math.atan2(dy, dx);
    if (!steering && progress < s * 0.35) {
      m.steerSide = Math.random() < 0.5 ? 1 : -1;
      m.steerUntil = now + STEER_SEC;
    }
  }

  /** A summoned unit (minions.ts) of radius `r` walks on a floor like its monsters do. */
  walkUnit(zone: string, u: Walker, r: number, gx: number, gy: number, step: number): void {
    const f = this.zones.get(zone);
    if (f) this.walkTo(f, u, gx, gy, step, r);
  }

  private wander(f: Floor, m: Monster, dt: number): void {
    const now = this.game.world.simTime;
    const hx = m.homeX ?? m.x;
    const hy = m.homeY ?? m.y;
    if (Math.hypot(m.x - hx, m.y - hy) > WANDER_HOME + 1) {
      this.walkTo(f, m, hx, hy, this.speedOf(f, m) * 0.5 * dt);
      return;
    }
    if (now >= m.wanderUntil) {
      m.wanderDir = Math.random() * Math.PI * 2;
      m.wandering = Math.random() < 0.5;
      m.wanderUntil = now + 2 + Math.random() * 3;
    }
    if (!m.wandering || m.hidden) return;
    const step = this.speedOf(f, m) * 0.3 * dt;
    const res = moveCircle(f.map, m.x, m.y, Math.cos(m.wanderDir) * step, Math.sin(m.wanderDir) * step, wallRadius(m), true);
    if (Math.hypot(res.x - m.x, res.y - m.y) < step * 0.5 || Math.hypot(res.x - hx, res.y - hy) > WANDER_HOME) m.wanderUntil = now;
    m.x = res.x;
    m.y = res.y;
    m.a = m.wanderDir;
  }

  /** Pushes crowding monsters of a floor apart (collision avoidance, never into walls). */
  private separate(f: Floor): void {
    separateMonsters([...f.monsters.values()].filter((m) => behaviorOf(m.kind) !== 'flyer' && !m.hidden), (m, dx, dy) => {
      if (behaviorOf(m.kind) === 'static') return; // objective targets never move
      const res = moveCircle(f.map, m.x, m.y, dx, dy, wallRadius(m), true);
      m.x = res.x;
      m.y = res.y;
    });
  }

  // ---------------------------------------------------------------- Rewards

  /** A floor boss took damage from a player (reward shares). */
  recordDamage(m: Monster, key: string, amount: number): void {
    const f = m.zone ? this.zones.get(m.zone) : undefined;
    if (f && f.bossId === m.id && amount > 0) f.damage.set(key, (f.damage.get(key) ?? 0) + amount);
  }

  /** A dungeon monster died (already removed from its floor's map by combat.ts). */
  onMonsterDeath(m: Monster, attacker?: Attacker): void {
    const f = m.zone ? this.zones.get(m.zone) : undefined;
    const d = f ? this.dungeons.get(f.dungeonId) : undefined;
    if (!f || !d) return;
    const killer = attacker && 'player' in attacker ? attacker : null;
    if (f.lair) {
      this.lairDeath(d, f, f.lair, m, killer);
      return;
    }
    if (m.id === f.bossId) {
      this.bossDefeated(d, f, m);
      if (killer) this.game.story.onKill(killer.player);
      this.pushViews(d);
      return;
    }
    if (killer) {
      const game = this.game;
      const { player, session } = killer;
      const def = MONSTERS[m.kind];
      const bonus = dungeonKillBonus(f.n);
      const got: { item: ItemId; qty: number }[] = [];
      // Summoned minions (boss / necromancer skeletons): half XP, no drops, coins or relics (as in the open world).
      const minion = !!m.minionOf;
      if (!minion) {
        // Round B: scavenger / coin_finder talents (talentHooks rollMonsterDrops, talentCoins).
        got.push(...rollMonsterDrops(player, def.drops));
        if (bonus.coins > 0) got.push({ item: 'coin', qty: talentCoins(player, bonus.coins) });
        if (Math.random() < bonus.relicChance) got.push({ item: 'relic', qty: 1 });
        got.push(...levelExtras(player, { from: 'kill', kind: m.kind, level: f.level, floor: f.n }, null));
      }
      const parts: string[] = [];
      let overflow = false;
      for (const g of got) {
        const n = g.qty - addItem(player.inv, g.item, g.qty);
        if (n > 0) parts.push(`+${n} ${ITEMS[g.item].icon}`);
        if (n < g.qty) overflow = true;
      }
      const xp = killXp(m, player.level, def.xp * bonus.xpMult * (minion ? 0.5 : 1));
      if (xp > 0) parts.push(`· +${xp} XP`);
      if (session && parts.length) game.send(session, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y), text: parts.join(' ') });
      if (session && overflow) game.toast(session, 'Túi đồ đã đầy', 'error');
      giveXp(game, player, xp);
      game.story.onKill(player);
    }
    this.pushViews(d);
  }

  /** The floor boss died: rewards for every helper, the stairs open (last floor: the dungeon is conquered). */
  private bossDefeated(d: Dungeon, f: Floor, m: Monster): void {
    const game = this.game;
    const reward = dungeonBossReward(f.n, d.rank);
    const ranked = [...f.damage].sort((a, b) => b[1] - a[1]).filter(([, dealt]) => dealt >= DUNGEON_LOOT_MIN_SHARE * m.maxHp);
    f.damage.clear();
    f.bossId = null;
    f.cleared = true;
    f.slam = null;
    f.charge = null;
    const names: string[] = [];
    const last = f.n >= DUNGEON_FLOORS;
    for (const [key] of ranked) {
      const p = game.players.get(key);
      if (!p) continue;
      names.push(p.display);
      const k = rewardMult(p.level, f.level); // level bands (worldLevel.ts)
      const coins = talentCoins(p, Math.round(reward.coins * k)); // coin_finder talent
      const xp = Math.round(reward.xp * k * xpGapMult(p.level, f.level));
      const extra: string[] = [];
      const danger = d.rank + 1;
      const lostExtra = giveSlots(p, levelExtras(p, { from: 'dungeon_boss', danger, floor: f.n }, { source: last ? 'dungeon_final' : 'dungeon_boss', danger, level: f.level }), extra);
      const lost =
        addItem(p.inv, 'coin', coins) + addItem(p.inv, 'relic', reward.relics) + (lostExtra ? 1 : 0);
      giveXp(game, p, xp);
      giveBlueprintDrop(game, p, 'dungeon'); // survival 2026-12-18
      giveScrollDrop(game, p, 'dungeon_boss', f.n); // tiered progression 2026-12-18
      giveEssence(game, p, BOSS_ESSENCE.dungeon(f.n));
      giveMastery(game, p, MASTERY_XP.boss);
      trialAdd(game, p, 'boss');
      let gear: ItemId | null = null;
      let gearLost = false;
      let gearSlot: Slot | null = null;
      if (Math.random() < reward.gearChance) {
        // Tier by the floor's level and the player's; rarity: dungeon boss weights, the final floor's boss better ones.
        gearSlot = levelEquipment(p, f.level, last ? 'final_boss' : 'dungeon_boss', last);
        gear = gearSlot!.item;
        const free = p.inv.findIndex((x) => !x);
        if (free >= 0) p.inv[free] = gearSlot;
        else gearLost = true;
      }
      const s = game.sessionOf(key);
      if (!s) continue;
      const text = `+${coins} 🟡 +${reward.relics} 💎 +${xp} XP${extra.length ? ` ${extra.join(' ')}` : ''}`;
      if (zoneOf(p) === f.zone) game.send(s, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y), text });
      game.toast(s, `Phần thưởng Chúa hầm ngục tầng ${f.n}: ${text}`);
      if (gear) {
        const label = `${ITEMS[gear].icon} ${ITEMS[gear].name} (${RARITIES[slotRarity(gearSlot)].name})`;
        if (gearLost) game.toast(s, `Rơi trang bị ${label} nhưng túi đồ đã đầy: trang bị bị mất`, 'error');
        else game.toast(s, `🎁 Rơi trang bị: ${label}`);
      }
      if (lost) game.toast(s, 'Túi đồ đã đầy, một phần phần thưởng bị mất', 'error');
    }
    if (last) {
      const who = names.length ? names.join(', ') : undefined;
      game.bannerAll('victory', '🏆 Chinh phục hầm ngục!', who);
      game.systemChat(`🏆 ${who ?? 'Ai đó'} đã chinh phục hầm ngục ${DUNGEON_FLOORS} tầng!`);
    } else {
      for (const s of game.sessions.values()) {
        if (!s.inWorld || !s.player || zoneOf(s.player) !== f.zone) continue;
        game.banner(s, 'victory', '⬇ Cầu thang đã mở', `Đến cầu thang và bấm E để xuống tầng ${f.n + 1}`);
      }
    }
    log(`Dungeon ${d.id}: floor ${f.n} boss defeated by ${names.join(', ') || 'nobody'}${last ? ' (dungeon conquered)' : ''}`);
  }
}

/**
 * Where a monster of radius r aims for path tile (tx, ty): its centre, moved off a wall on one side when r is too
 * big to stand there with room to spare (brutes 0.5, the boss 0.6 in 2-tile corridors).
 */
function aimPoint(map: DungeonFloorMap, tx: number, ty: number, r: number): [number, number] {
  let x = tx + 0.5;
  let y = ty + 0.5;
  const need = r + 0.05 - 0.5;
  if (need > 0) {
    const wl = !map.isFloor(tx - 1, ty);
    const wr = !map.isFloor(tx + 1, ty);
    const wu = !map.isFloor(tx, ty - 1);
    const wd = !map.isFloor(tx, ty + 1);
    if (wl && !wr) x += need;
    else if (wr && !wl) x -= need;
    if (wu && !wd) y += need;
    else if (wd && !wu) y -= need;
  }
  return [x, y];
}

/**
 * Monster kind for spot i of floor n: a skeleton (archer) and a bat on every floor; then brutes from floor 6, rock
 * golems from floor 5, necromancers and zombies from floor 3, otherwise bats and skeletons (RPG overhaul 2026-12-18:
 * necromancer 3+, golem 5+).
 */
/** Share of a zoned lair's guards that are the zone's own monsters. */
const LAIR_ZONE_SHARE = 0.75;

/** Fighting fauna of the ring / island zone at (x, y) (no rare kinds), with weights; empty in the start zone or an old map. */
function caveFauna(w: number, h: number, x: number, y: number): [MonsterKind, number][] {
  if (!zonedMap(w, h)) return [];
  const z = zoneAt(x, y, w, h);
  if (z === 'start') return [];
  const out = new Map<MonsterKind, number>();
  for (const e of ZONE_FAUNA[z]) if (!MONSTERS[e.kind].rare) out.set(e.kind, (out.get(e.kind) ?? 0) + e.w);
  return [...out];
}

function pickFauna(list: [MonsterKind, number][], rng: Rng): MonsterKind {
  const sum = list.reduce((a, [, w]) => a + w, 0);
  let r = rng() * sum;
  for (const [k, w] of list) {
    r -= w;
    if (r < 0) return k;
  }
  return list[list.length - 1]![0];
}

function kindFor(n: number, i: number, rng: Rng): MonsterKind {
  if (i === 0) return 'skeleton';
  if (i === 1) return 'bat';
  const r = rng();
  if (n >= 6 && r < 0.12) return 'brute';
  if (n >= 5 && r < 0.22) return 'rock_golem';
  if (n >= 3 && r < 0.32) return 'necromancer';
  if (n >= 3 && r < 0.55) return 'zombie';
  return rng() < 0.5 ? 'bat' : 'skeleton';
}

/** A straight shot over floor tiles only (no wall tile on the line). */
export function sightClear(map: DungeonFloorMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d / 0.25));
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    if (!map.isFloor(Math.floor(x0 + (x1 - x0) * k), Math.floor(y0 + (y1 - y0) * k))) return false;
  }
  return true;
}
