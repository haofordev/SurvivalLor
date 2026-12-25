/**
 * Living NPCs and settlement defense (2026-12-21, "Equipment, Blacksmithing, Level 100 and NPC AI Rework" §9–15, 17, 18).
 *
 * NPCs are server-authoritative world entities: hp, weapon, home, workplace, patrol route, daily schedule and ONE
 * behavior state (NpcAiState). They are friendly to every player and to each other: players cannot damage them, they
 * never damage players. Monsters can: at 0 hp an NPC is DEAD in the sense of "incapacitated" (gục ngã): it lies where
 * it fell, gives no service, and recovers by itself after NPC_RECOVER_SEC, or at once when a player helps it
 * (C2S npcHelp: E next to it, uses NPC_HELP_ITEMS) or a healer NPC reaches it. Nobody is lost for good, so quests can
 * never lock. Quest turn-in stays possible at a conscious NPC in any state except COMBAT / FLEE.
 *
 * Where: every friendly settlement (MapLocation with NpcSites) is a Settlement (server npcAi): center, radius,
 * entrances (guards hold them), patrol loop, safe spots (building interiors, else the center), and FIXTURES.
 *
 * Buildings (2026-12-23): people live in a site building and most of them work in one. They walk to its door, go in (Npc.room on
 * the server, NpcState.at for clients) and are met there: talking, shopping, help work the same inside. Workers move between a
 * few spots of their workplace, guards pace at the gate. Monsters never go into site buildings: civilians run inside when the
 * bell rings and stay until it is over, fighters and the medic come out.
 *
 * What people are seen doing (2026-12-23): it follows from the place, never from the role alone. They sleep IN a bed (their own, else
 * a free one in the settlement, the inn's first; without any on a bedroll), sit on the edge of it before sleeping, eat on a chair of the
 * inn, work on the thing in front of them (hammer at the anvil, stir at the stove, read at the desk), carry goods between the
 * spots of their workplace, and chat with whoever stands next to them on the square. Nobody sits or lies on a bare floor except in hiding.
 *
 * Fixtures (SettlementFixture) are the settlement's damageable, repairable structures. They never block movement (the
 * terrain and collision are unchanged) but occupy a no-build tile. Raiding monsters smash them. A fixture at 0 hp is
 * wrecked (drawn as rubble, not removed) and its effect stops until repaired (> 0 hp by engineers after the fight, or by
 * players with C2S fixtureRepair):
 *   barricade  – at an entrance; raiders must smash a standing barricade before going further in;
 *   forge      – the smith's services;  infirmary – the medic's heal service;  storehouse – the trader's shop.
 *
 * State machine (server; decided every aiInterval, never at random: each transition has a cause):
 *   DEAD         hp 0. → REST after recovery.
 *   ALERT        a hostile monster is within the settlement's threat range (shared threat list per settlement, one
 *                spatial query per settlement and interval, not one per NPC). Bell rings: S2C settlement alert.
 *   COMBAT       fighters (NpcRoleDef.fighter) attack the threat nearest to a civilian / the entrance, only up to
 *                NPC_PURSUIT_MAX from the settlement edge; then RETURN_HOME. Civilians fight back only when cornered.
 *   FLEE         civilians with a threat near go to the nearest safe spot; fighters below retreatHp fall back to the medic.
 *   HEAL         medics: the most injured ally (NPC or player) in reach first; incapacitated allies when no threat is near.
 *   REPAIR       engineers (and the smith for the forge) when no threat is within the settlement.
 *   TRADE        a player has this NPC's dialog / shop open (keeps it still, facing the player).
 *   WORK / PATROL / IDLE / REST  from the schedule. RETURN_HOME walks back to the scheduled place.
 * Priority: DEAD > FLEE(retreat) > COMBAT / HEAL > FLEE(civilian) > ALERT > REPAIR > TRADE > schedule.
 *
 * Simulation levels: 'full' within NPC_FULL_RANGE of a player in the open world; 'simple' elsewhere (no pathfinding, no
 * combat: NPCs are placed at their scheduled spot, hp / fixtures recover slowly); nothing runs while the clock is paused.
 *
 * Settlement raids: SETTLEMENT_RAID. During a night at most `maxPerNight` settlements that have a player within
 * `playerRange` are attacked; blood moons are bigger. World events (events.ts infected village) keep their rule: NPCs hidden.
 * Rewards: contribution points (damage to raiders, healing NPCs, reviving NPCs, repairing fixtures) → at the end every
 * player with ≥ RAID_MIN_POINTS gets one reward; rewards are paid once per player and raid by the server.
 *
 * CHANGES FOR NU (all backward compatible, agent N):
 * - S2C npcDialog services[] entries may carry `closed: string` (why the service is unavailable now: "đóng cửa ban đêm",
 *   "lò rèn làng bị phá"…): show the button disabled with that text. The server refuses a closed service anyway (toast).
 * - FixtureState.x / y are TILE coordinates (integers, like buildings); the fixture's centre is x + 0.5, y + 0.5.
 * - S2C fixtures: right after every open-world welcome (all known settlements) and right after locationFound.
 * - Building ghost: pass the fixtures as BuildSpots.fixtures (buildRules.ts), the server refuses those tiles too.
 * - S2C settlementAlert null is also sent when the player leaves NPC_FULL_RANGE of an alerted settlement.
 * - NpcState.x / y (welcome, npcs, locationFound) are the position at that moment; Snapshot.npcs has the live one.
 *
 * Choices of agent N: monster statuses (poison…) and slams do not touch NPCs; one hit takes at most NPC_HIT_CAP of an
 * NPC's max hp; bosses are threats (civilians hide) but NPCs neither attack them nor are attacked by them; raiders
 * give up after RAID_BUILDING_HITS hits on fixtures like home raiders; raids need a guard in the settlement.
 * They also leave after 40 s without landing a hit. A raid interrupted by a server restart is paid out once on the next
 * start (without the perfect bonus). An NPC serving a customer is held for NPC_TRADE_HOLD_SEC, an alert ends it at once.
 */
import type { NpcRole } from './atlas';
import { RACES, type RaceId } from './races';
import type { ItemId } from './types';

export type NpcAiState =
  | 'IDLE'
  | 'PATROL'
  | 'WORK'
  | 'TRADE'
  | 'ALERT'
  | 'COMBAT'
  | 'FLEE'
  | 'HEAL'
  | 'REPAIR'
  | 'REST'
  | 'RETURN_HOME'
  | 'DEAD';

/** Bubble icon and name of each state (UI; empty icon = no bubble). */
export const NPC_STATES: Record<NpcAiState, { name: string; icon: string }> = {
  IDLE: { name: 'Nghỉ chân', icon: '' },
  PATROL: { name: 'Tuần tra', icon: '' },
  WORK: { name: 'Làm việc', icon: '' },
  TRADE: { name: 'Tiếp khách', icon: '' },
  ALERT: { name: 'Cảnh giác', icon: '❗' },
  COMBAT: { name: 'Chiến đấu', icon: '⚔️' },
  FLEE: { name: 'Chạy trốn', icon: '😱' },
  HEAL: { name: 'Cứu chữa', icon: '💚' },
  REPAIR: { name: 'Sửa chữa', icon: '🔨' },
  REST: { name: 'Nghỉ ngơi', icon: '💤' },
  RETURN_HOME: { name: 'Về chỗ', icon: '' },
  DEAD: { name: 'Gục ngã', icon: '🆘' },
};

/** What the NPC is visibly doing this moment (client animation). */
export type NpcAct = 'attack' | 'shoot' | 'cast' | 'hammer' | 'farm' | 'carry' | 'sit' | 'sleep' | 'down' | 'talk' | 'read' | 'tend' | 'eat';

/** evening = the inn or the square after work. Homes and most workplaces are inside buildings (interiors.ts). */
export type NpcPlace = 'home' | 'work' | 'patrol' | 'gate' | 'square' | 'evening' | 'safe';

/** One schedule entry: from game hour `from` until the next entry. */
export interface ScheduleEntry {
  from: number;
  state: 'IDLE' | 'PATROL' | 'WORK' | 'REST';
  at: NpcPlace;
}

export interface NpcRoleDef {
  /** Attacks threats by itself. */
  fighter: boolean;
  hp: number;
  /** Armor points (combat.ts armorMult style: damage × 100 / (100 + armor)). */
  armor: number;
  /** Tiles / s: walking, and running (COMBAT / FLEE). */
  walk: number;
  run: number;
  /** Weapon shown and used in COMBAT; range in tiles; damage at settlement level 1 (npcPower scales it). */
  weapon: { item: ItemId | null; damage: number; range: number; cooldown: number };
  /** Fighters fall back below this hp fraction, and return above NPC_REJOIN_HP. */
  retreatHp: number;
  /** Healing per cast (medic) / hp per second (repairs). */
  heal?: number;
  repair?: number;
  schedule: ScheduleEntry[];
}

const CIVIL_DAY: ScheduleEntry[] = [
  { from: 6, state: 'IDLE', at: 'home' },
  { from: 7, state: 'WORK', at: 'work' },
  { from: 12, state: 'IDLE', at: 'square' },
  { from: 13, state: 'WORK', at: 'work' },
  { from: 18, state: 'IDLE', at: 'evening' },
  { from: 19.5, state: 'REST', at: 'safe' },
];
const GUARD_DAY: ScheduleEntry[] = [
  { from: 6, state: 'REST', at: 'home' },
  { from: 9, state: 'PATROL', at: 'patrol' },
  { from: 18, state: 'PATROL', at: 'gate' },
];

/**
 * Guard shifts, so a settlement always has a guard awake: A rests 06:00–09:00 (GUARD_DAY), B rests 13:00–16:00, 'full' never
 * rests (the only guard of a place without another fighter awake at dawn). All hold the gates from 18:00; an alert wakes
 * everyone. Guards of one settlement alternate A, B, A… (guardShift).
 */
export type GuardShift = 'A' | 'B' | 'full';
const GUARD_SHIFTS: Record<GuardShift, ScheduleEntry[]> = {
  A: GUARD_DAY,
  B: [
    { from: 6, state: 'PATROL', at: 'patrol' },
    { from: 13, state: 'REST', at: 'home' },
    { from: 16, state: 'PATROL', at: 'patrol' },
    { from: 18, state: 'PATROL', at: 'gate' },
  ],
  full: [
    { from: 6, state: 'PATROL', at: 'patrol' },
    { from: 18, state: 'PATROL', at: 'gate' },
  ],
};

/** Shift of guard number `index` (0..) in a settlement whose NPCs have these roles. */
export function guardShift(index: number, roles: readonly NpcRole[]): GuardShift {
  if (roles.filter((r) => r === 'guard').length >= 2) return index % 2 ? 'B' : 'A';
  return roles.includes('hunter') || roles.includes('scout') ? 'A' : 'full'; // both are up from 06:00
}

const FIST_WEAPON = { item: null, damage: 6, range: 1.2, cooldown: 1 };

export const NPC_ROLE_DEFS: Record<NpcRole, NpcRoleDef> = {
  guard: { fighter: true, hp: 260, armor: 30, walk: 1.6, run: 3.4, weapon: { item: 'eq_spear_t3', damage: 22, range: 1.9, cooldown: 0.9 }, retreatHp: 0.25, schedule: GUARD_DAY },
  hunter: {
    fighter: true, hp: 160, armor: 10, walk: 1.7, run: 3.5, weapon: { item: 'eq_bow_t3', damage: 18, range: 7, cooldown: 1.2 }, retreatHp: 0.35,
    schedule: [{ from: 6, state: 'IDLE', at: 'home' }, { from: 8, state: 'PATROL', at: 'patrol' }, { from: 17, state: 'IDLE', at: 'square' }, { from: 19, state: 'PATROL', at: 'gate' }],
  },
  smith: { fighter: false, hp: 200, armor: 20, walk: 1.4, run: 3, weapon: { item: 'stone_axe', damage: 16, range: 1.4, cooldown: 1 }, retreatHp: 0.5, repair: 6, schedule: CIVIL_DAY },
  medic: { fighter: false, hp: 130, armor: 5, walk: 1.5, run: 3.2, weapon: FIST_WEAPON, retreatHp: 0.5, heal: 30, schedule: CIVIL_DAY },
  engineer: { fighter: false, hp: 150, armor: 10, walk: 1.5, run: 3.2, weapon: FIST_WEAPON, retreatHp: 0.5, repair: 12, schedule: CIVIL_DAY },
  trader: { fighter: false, hp: 120, armor: 0, walk: 1.4, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  farmer: { fighter: false, hp: 130, armor: 0, walk: 1.5, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  innkeeper: { fighter: false, hp: 120, armor: 0, walk: 1.4, run: 3, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  scout: {
    fighter: true, hp: 150, armor: 5, walk: 1.9, run: 3.8, weapon: { item: 'eq_bow_t3', damage: 14, range: 6.5, cooldown: 1.2 }, retreatHp: 0.45,
    schedule: [{ from: 6, state: 'IDLE', at: 'square' }, { from: 9, state: 'WORK', at: 'work' }, { from: 15, state: 'PATROL', at: 'patrol' }, { from: 19, state: 'IDLE', at: 'gate' }],
  },
  elder: { fighter: false, hp: 110, armor: 0, walk: 1.1, run: 2.6, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  quest: { fighter: false, hp: 120, armor: 0, walk: 1.4, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  carpenter: { fighter: false, hp: 160, armor: 5, walk: 1.5, run: 3.1, weapon: { item: 'stone_axe', damage: 14, range: 1.4, cooldown: 1 }, retreatHp: 0.5, repair: 10, schedule: CIVIL_DAY },
  alchemist: { fighter: false, hp: 115, armor: 0, walk: 1.4, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  cook: { fighter: false, hp: 130, armor: 0, walk: 1.4, run: 3, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  instructor: {
    fighter: true, hp: 240, armor: 20, walk: 1.6, run: 3.4, weapon: { item: 'eq_sword_t3', damage: 24, range: 1.7, cooldown: 0.8 }, retreatHp: 0.3,
    schedule: [{ from: 6, state: 'IDLE', at: 'home' }, { from: 8, state: 'WORK', at: 'work' }, { from: 17, state: 'IDLE', at: 'square' }, { from: 19.5, state: 'REST', at: 'home' }],
  },
  explorer: {
    fighter: true, hp: 160, armor: 10, walk: 1.8, run: 3.7, weapon: { item: 'eq_crossbow_t3', damage: 24, range: 7, cooldown: 1.7 }, retreatHp: 0.4,
    schedule: [{ from: 6, state: 'IDLE', at: 'square' }, { from: 9, state: 'WORK', at: 'work' }, { from: 16, state: 'PATROL', at: 'patrol' }, { from: 20, state: 'REST', at: 'home' }],
  },
  captain: { fighter: false, hp: 170, armor: 10, walk: 1.5, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.5, schedule: CIVIL_DAY },
  enchanter: { fighter: false, hp: 115, armor: 0, walk: 1.4, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  summoner: { fighter: false, hp: 120, armor: 0, walk: 1.4, run: 3.1, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
  radio: { fighter: false, hp: 110, armor: 0, walk: 1.3, run: 3, weapon: FIST_WEAPON, retreatHp: 0.6, schedule: CIVIL_DAY },
};

/** The hour a people lives by: nocturnal races run the same schedules 12 hours later (their morning is 18:00). */
export function raceHour(hour: number, race?: RaceId): number {
  return race && RACES[race].nocturnal ? (hour + 12) % 24 : hour;
}

/** Weapon guards of each people carry (same damage and reach as the human spear, only the item drawn differs). */
const GUARD_ARMS: Partial<Record<RaceId, ItemId>> = {
  dwarf: 'eq_hammer_t3', goblin: 'eq_dagger_t3', dragonkin: 'eq_greatsword_t3', undead: 'eq_axe_t3', vampire: 'eq_sword_t3', demon: 'eq_axe_t3', elf: 'eq_sword_t3', celestial: 'eq_sword_t3',
};
const raceDefs = new Map<string, NpcRoleDef>();
/** NPC_ROLE_DEFS[role] with the multipliers of a people (RaceDef.stats); humans get the table itself. */
export function npcRoleDef(role: NpcRole, race?: RaceId): NpcRoleDef {
  const base = NPC_ROLE_DEFS[role];
  if (!race || race === 'human') return base;
  const key = `${role}|${race}`;
  let def = raceDefs.get(key);
  if (!def) {
    const { hp, dmg, speed } = RACES[race].stats;
    const item = role === 'guard' ? (GUARD_ARMS[race] ?? base.weapon.item) : base.weapon.item;
    def = { ...base, hp: Math.round(base.hp * hp), walk: base.walk * speed, run: base.run * speed, weapon: { ...base.weapon, item, damage: base.weapon.damage * dmg } };
    raceDefs.set(key, def);
  }
  return def;
}

/** The schedule entry at game hour `hour` (0..24); before the first entry the last one still runs. `shift`: guards only (missing = A). */
export function scheduleAt(role: NpcRole, hour: number, shift?: GuardShift, race?: RaceId): ScheduleEntry {
  hour = raceHour(hour, race);
  const list = role === 'guard' && shift ? GUARD_SHIFTS[shift] : NPC_ROLE_DEFS[role].schedule;
  let cur = list[list.length - 1];
  for (const e of list) if (hour >= e.from) cur = e;
  return cur;
}

/** hp / damage multiplier of NPCs and fixtures on day `day`: settlements arm up over time, slower than monsters. */
export function npcPower(day: number): number {
  return Math.min(4, 1 + 0.12 * Math.max(0, day - 1));
}

// ---------------------------------------------------------------- tuning (configurable intervals)

export const NPC_AI = {
  /** Seconds between decisions of one NPC (calm / while its settlement is alerted). Spread over ticks. */
  aiIntervalCalm: 1,
  aiIntervalAlert: 0.25,
  /** Seconds between threat scans per settlement. */
  threatInterval: 0.5,
  /** Monsters this close to the settlement's edge are threats (tiles beyond its radius): alert, civilians flee. */
  threatRange: 8,
  /** Fighters alert each other settlement-wide; alert ends this long after the last threat. */
  calmSec: 8,
  /** New path searches (flow fields, shared by everyone walking to the same tile) allowed per tick for all NPCs. */
  pathsPerTick: 4,
} as const;

/** Fighters never go further than this beyond the settlement edge. */
export const NPC_PURSUIT_MAX = 12;
export const NPC_REJOIN_HP = 0.7;
/** Full simulation when a player in the open world is this close to the settlement edge. */
export const NPC_FULL_RANGE = 45;
/** Seconds an incapacitated NPC lies before getting up by itself, and its hp then. */
export const NPC_RECOVER_SEC = 180;
export const NPC_RECOVER_HP = 0.4;
/** hp fraction per second out of combat. */
export const NPC_REGEN = 0.01;
/** Help an injured / fallen NPC (C2S npcHelp): the first of these the player has is used (hp fraction restored). */
export const NPC_HELP_ITEMS: { item: ItemId; heal: number }[] = [
  { item: 'bandage', heal: 0.5 },
  { item: 'herbal_medicine', heal: 0.6 },
  { item: 'medicine', heal: 1 },
  { item: 'medkit', heal: 1 },
];
export const NPC_HELP_RANGE = 2.5;
/** One monster hit takes at most this fraction of an NPC's max hp. */
export const NPC_HIT_CAP = 0.6;
/** Below this hp fraction an NPC is too hurt for services (shop, forge, heal, reveal) until it recovers. */
export const NPC_SERVICE_MIN_HP = 0.3;
/** Medic: cast range (tiles), seconds between casts; allies below HEAL_BELOW of their max hp are patients. */
export const NPC_HEAL_RANGE = 4;
export const NPC_HEAL_COOLDOWN = 3;
export const NPC_HEAL_BELOW = 0.9;
/** Hostiles this close make a medic run (and stop the revival of a fallen NPC next to them). */
export const NPC_MEDIC_DANGER = 4;
/** A civilian with a hostile this close (and nowhere to run) fights back. */
export const NPC_CORNERED_RANGE = 1.6;
/** An NPC keeps still for a talking player this long after their last action (and while they stay near). */
export const NPC_TRADE_HOLD_SEC = 45;
/** NPC landing the killing blow: the player who dealt the most damage (≥ this share of its max hp) gets the kill (loot, XP). */
export const NPC_KILL_SHARE = 0.05;
/** Fixture hp per second while far from players (a conscious engineer or smith there). */
export const FIXTURE_FAR_REPAIR = 1;

// ---------------------------------------------------------------- fixtures

export type FixtureKind = 'barricade' | 'forge' | 'infirmary' | 'storehouse';

export const FIXTURES: Record<FixtureKind, { name: string; icon: string; hp: number; repair: Partial<Record<ItemId, number>>; repairHp: number }> = {
  // repair: cost of one player repair (C2S fixtureRepair), which restores repairHp.
  barricade: { name: 'Rào chắn', icon: '🚧', hp: 400, repair: { wood: 5 }, repairHp: 100 },
  forge: { name: 'Lò rèn làng', icon: '⚒️', hp: 600, repair: { stone: 5, wood: 3 }, repairHp: 120 },
  infirmary: { name: 'Trạm xá', icon: '🏥', hp: 450, repair: { wood: 4, fiber: 3 }, repairHp: 110 },
  storehouse: { name: 'Nhà kho', icon: '🏪', hp: 500, repair: { wood: 6 }, repairHp: 110 },
};
export const FIXTURE_REPAIR_RANGE = 2.5;
export const FIXTURE_REPAIR_COOLDOWN = 1;

export interface FixtureState {
  /** "fx<n>". */
  id: string;
  loc: string;
  kind: FixtureKind;
  /** Tile coordinates (integers). */
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

// ---------------------------------------------------------------- live state on the wire

/** Per-snapshot NPC state (Snapshot.npcs, NPCs within view range only). Static data stays in NpcState (by id). */
export interface NpcLive {
  id: string;
  x: number;
  y: number;
  a: number;
  st: NpcAiState;
  act?: NpcAct;
  /** On a piece of furniture: x, y, a are its lying / sitting place. Asleep without it = on a bedroll. */
  on?: 'bed' | 'seat';
  hp: number;
  maxHp: number;
  /** Held weapon while it is drawn (ALERT / COMBAT) or tool (WORK / REPAIR). */
  held?: ItemId;
}

export interface SettlementAlert {
  loc: string;
  name: string;
  /** raid = a night attack with rewards; threat = wandering monsters. */
  kind: 'raid' | 'threat';
  /** Monsters left / total of the raid. */
  left: number;
  total: number;
  x: number;
  y: number;
}

// ---------------------------------------------------------------- settlement raids

export const SETTLEMENT_RAID = {
  maxPerNight: 2,
  /** A player in the open world this close to the settlement when the raid starts. */
  playerRange: 60,
  /** Start window, fraction of the night. */
  from: 0.1,
  until: 0.35,
  /** Monsters: base + perDay·day + perPlayer·players near, at most cap; blood moon × bloodMult (cap × too). */
  base: 3,
  perDay: 0.5,
  perPlayer: 1.5,
  cap: 14,
  bloodMult: 1.5,
  /** Reward per player who helped (XP and coins × npcPower(day) rounded); all standing = nobody down, no fixture wrecked. */
  xp: 120,
  coins: 25,
  perfectMult: 1.5,
} as const;

export const RAID_MIN_POINTS = 20;
/** Contribution points. */
export const RAID_POINTS = { perDamage: 0.2, perKill: 15, perHealHp: 0.3, revive: 40, perRepair: 15 } as const;

/** Number of raiders. */
export function settlementRaidSize(day: number, playersNear: number, blood: boolean): number {
  const m = blood ? SETTLEMENT_RAID.bloodMult : 1;
  return Math.round(Math.min(SETTLEMENT_RAID.cap, SETTLEMENT_RAID.base + SETTLEMENT_RAID.perDay * day + SETTLEMENT_RAID.perPlayer * playersNear) * m);
}
