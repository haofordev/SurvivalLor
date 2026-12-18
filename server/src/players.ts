/** Player state, vitals, and handlers for basic player gameplay messages. */
import {
  CHAT_MAX_LEN,
  HIT_RANGE,
  HIT_STAMINA_COST,
  HOTBAR_SIZE,
  INV_SIZE,
  ITEMS,
  MAX_LEVEL,
  NODES,
  NODES_REGROW,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RECIPES,
  STORY,
  STATION_NAMES,
  STATION_RANGE,
  STAMINA_REGEN_DELAY_SEC,
  DRINK_COOLDOWN_SEC,
  EXHAUSTED_MOVE,
  BODY_NORMAL,
  LAKE_SICK_CHANCE,
  SICK_DRAIN,
  BLUEPRINTS,
  hasStatus,
  vitalMax,
  type StatusId,
  DRINK_RANGE,
  BUILDINGS,
  TALENTS,
  TALENT_ORDER,
  XP_REWARDS,
  addItem,
  canAfford,
  circleBlocked,
  circleHitsTile,
  countItem,
  craftOnce,
  emptyInventory,
  gatherPowerWith,
  gearStats,
  nearWater,
  ownsItem,
  removeCost,
  removeItem,
  slotLevel,
  staminaRegenPerSec,
  talentEffects,
  talentPointsSpent,
  ESSENCE_PER_LEVEL,
  INNATE_BONUS,
  STARTER_SKILLS,
  TIER_IDS,
  isTier,
  sanitizeClassList,
  sanitizeTalentTiers,
  tileBlocked,
  weaponStats,
  xpToNext,
  SKILL_BAR_SIZE,
  sanitizeSkillBar,
  sanitizeSkillRanks,
  type SkillId,
  type SkillRanks,
  type ChatChannel,
  type CollisionWorld,
  type Equipment,
  type GearPart,
  type GearTier,
  type Inventory,
  type ItemId,
  type NodeKind,
  type PlayerState,
  type SelfState,
  type Slot,
  type StationType,
  type TalentEffects,
  type TalentId,
  type TalentRanks,
  type TalentTiers,
  type Tier,
  type AlertId,
} from '../../shared/index';
import {
  CRAFT_RARITY_WEIGHTS,
  craftRarityWeights,
  MIN_COOLDOWN_MULT,
  RARITIES,
  applyRoll,
  computePower,
  emptyAttrs,
  hasRarity,
  isClassId,
  randomLook,
  sanitizeAttrAlloc,
  sanitizeLook,
  sanitizeRarity,
  slotRarity,
  statusIds,
  statusMoveMult,
  statusPower,
  withPower,
  type Attrs,
  type CcMemory,
  type ClassId,
  type Feats,
  type Look,
  type PowerStats,
  type StatusInst,
} from '../../shared/index';
import { noteNoStation } from './alerts';
import { stationNear } from './buildings';
import { damageMonster, damagePlayer, isBossKind, onMeleeLanded, playerHit, type PlayerHitOpts } from './combat';
import { applyStatus, cleanseStatus, selfStatusList, tickPlayerStatus } from './status';
import type { Game, Session } from './game';
import { log } from './log';
import { monsterRadius, type Monster } from './monsters';
import { fireArrow } from './projectiles';
import { addSlot, hasKey, isInt, isNum, round1, round2, sanitizeSlots } from './util';
import {
  clearActivity,
  exhausted,
  newSurvState,
  rollSick,
  survFromSave,
  survSelfState,
  survToSave,
  tentSleep,
  tickSurvival,
  survivalRandom,
  updateSpoilage,
  useBlueprintItem,
  waterNear,
  knowsBlueprint,
  type SurvSave,
  type SurvState,
} from './survival';
import { craftIsFree, gatherYieldMult } from './talentHooks';
import { classGatherPower, classGatherXp, classItemHeal, useClassScroll } from './classes';
import { featAdd, sanitizeBiomeMask, sanitizeFeats, tickFeats } from './feats';
import { atlasFromSave, atlasToSave, newAtlasFields } from './explore';
import { useSkillScroll } from './skills';
import { nodeState, World } from './world';
import { giveXp } from './xp';

// Vitals are fractions of the level-based maxima (vitalMax), so they take the same time at every level.
/** Hunger goes from full to empty in this many seconds (iron_stomach slows it). */
const HUNGER_EMPTY_SEC = 12 * 60;
/** At 0 hunger: this fraction of max hp lost per second (full to dead in 100 s). */
const STARVE_FRACTION_PER_SEC = 0.01;
/** HP regen: this fraction of max hp per second (full in 200 s), while hunger is above REGEN_MIN_HUNGER of its max. */
const REGEN_FRACTION_PER_SEC = 0.005;
const REGEN_MIN_HUNGER = 0.5;
const REGEN_DELAY_SEC = 5;
/** Respawning tops hunger up to at least this fraction of its max. */
const RESPAWN_MIN_HUNGER = 0.5;
const HIT_TOLERANCE_MS = 50;
const CHAT_INTERVAL_MS = 500;
const NICK_INTERVAL_MS = 5000;
const lastNickAt = new WeakMap<Session, number>();
const REGROW_RETRY_SEC = 30;

export interface Player {
  readonly id: string;
  readonly key: string;
  name: string;
  /** Nickname if set, else the username (kept in step with the account; not saved with the world). */
  display: string;
  isAdmin: boolean;
  x: number;
  y: number;
  a: number;
  hp: number;
  hunger: number;
  stamina: number;
  inv: Inventory;
  sel: number;
  dead: boolean;
  swing: number;
  level: number;
  /** XP inside the current level. */
  xp: number;
  /** Owned talents and their tier (progression.ts, tiers 2026-12-18). Saved. */
  talents: TalentTiers;
  /** Free base tier of each talent (wheel, migration, admin): talentReset goes back to these. Saved. */
  talentBase: TalentTiers;
  /** Talent Essence (Tinh hoa thiên phú). Saved. */
  essence: number;
  /** The one starting Talent Wheel spin (null = not spun yet) and whether its reveal was shown. Saved. */
  wheel: { talent: TalentId; tier: Tier } | null;
  wheelSeen: boolean;
  /** talentEffects(talents, level), cached: refresh with refreshEffects after changing any of them. */
  eff: TalentEffects;
  /** Story: index of the current goal in STORY (STORY.length = finished). */
  goal: number;
  /** Story: kills since the current goal started. */
  goalKills: number;
  /** Got the free starter tools (STARTER_TOOLS, starter.ts). Saved. */
  kit: boolean;
  /**
   * Days 1–2 (runtime): outside the safe radius, last warning (simTime), hunter spawn timer, hunters sent
   * this trip, and when the player last got back inside (simTime; the hunter budget refills after a while).
   */
  danger: boolean;
  dangerWarnAt: number;
  hunterAcc: number;
  huntersSent: number;
  safeSince: number;
  /**
   * Night stalkers (runtime, NIGHT_STALK_* in constants.ts): outside every claim at night (HUD alert stalked), last warning
   * (simTime), spawn timer, stalkers sent this trip, and when the player last got back inside a claim.
   */
  stalkOut: boolean;
  stalkWarnAt: number;
  stalkAcc: number;
  stalkSent: number;
  stalkSafeSince: number;
  /** performance.now() of the last accepted `pos`. */
  lastPosAt: number;
  /** performance.now() of the last accepted hit (cooldown). */
  lastHitAt: number;
  /** simTime of the last hit (stamina regen). */
  lastHitSim: number;
  /** simTime of the last damage taken (hp regen). */
  lastDamageSim: number;
  lastStaminaToastAt: number;
  /** performance.now() of the last "no arrows" / "need a tool" toast. */
  lastHitToastAt: number;
  /** performance.now() of the last `drink` (DRINK_COOLDOWN_SEC; runtime only, not saved). */
  lastDrinkAt: number;
  /** Worn gear (trang bị, shared/gear.ts). Saved. */
  equip: Equipment;
  /** gearStats(equip), cached: refresh with refreshGear after any change of equip. */
  gear: { atk: number; def: number; set: GearTier | null };
  /**
   * Runtime only: the dungeon floor the player is on (dungeons.ts); missing = the open world. back = where they
   * stood in the open world when they went in (they come back there; a save stores it as their position).
   */
  dungeon?: { id: string; floor: number; backX: number; backY: number };
  /** Active skills (shared/skills.ts): owned levels (every unlocked class + common) and the ACTIVE class's skill bar. Saved. */
  skills: SkillRanks;
  skillBar: (SkillId | null)[];
  /**
   * Multi-class 2026-12-18: unlocked classes (cls is one of them, or null), and the attribute allocation / skill bar
   * kept for each class while another one is active ('none' = no class). The ACTIVE class's live in alloc / skillBar.
   */
  classes: ClassId[];
  classAlloc: Partial<Record<ClassKey, Attrs>>;
  classBars: Partial<Record<ClassKey, (SkillId | null)[]>>;
  /** Runtime: simTime when each skill is ready again, and the global cooldown (SKILL_GCD_SEC) end. */
  skillReady: Partial<Record<SkillId, number>>;
  gcdUntil: number;
  /** Last skill cast and a counter bumped on every cast (PlayerState.cast / castN, animation). */
  cast?: SkillId;
  castN: number;
  /** performance.now() of the last refused-skill toast. */
  lastSkillToastAt: number;
  // ---------------------------------------------------------------- RPG overhaul 2026-12-18 (classes.ts, power.ts, status.ts)
  /** Class (null = no class yet, "Người sống sót"; a class comes from a class scroll) and look. Saved. */
  cls: ClassId | null;
  look: Look;
  /** The first look was chosen (first-login look picker). Saved. */
  lookSet: boolean;
  /** The class scroll of the story goal "Chọn con đường" was claimed. Saved. */
  pathClaimed: boolean;
  /** Allocated attribute points. Saved. */
  alloc: Attrs;
  /** computePower(...) cached: refresh (with eff = withPower(talentEffects(...), power)) after any change of level, class, alloc, equip, held slot. */
  power: PowerStats;
  /** Runtime: active statuses and CC memory. */
  status: StatusInst[];
  cc: CcMemory;
  /** Runtime: simTime of the last damage dealt or taken (class change / attribute reset need CLASS_CHANGE_COMBAT_SEC without). */
  lastCombatSim: number;
  /** Survival 2026-12-18 (survival.ts): thirst, rest, body temperature, wetness, blueprints, journal, sleep, fishing. Saved in part. */
  surv: SurvState;
  /** Round B 2026-12-18 (feats.ts): feats for hidden classes, and the visited home biomes (bitmask). Saved. */
  feats: Feats;
  featBiomes: number;
  // ---- Atlas 2026-12-18 (agent N: explore.ts, quests.ts, notes.ts). Saved (atlasFromSave / atlasToSave in explore.ts).
  /** Explored EXPLORE_CELL² cells, own (bitset, row-major). */
  explored: Uint8Array;
  /** Location ids (and hidden lair ids) the player discovered or was told about. */
  known: Set<string>;
  /** Own discoveries (story goal 'explore'). */
  found: number;
  /** LORE keys read, in reading order. */
  lore: string[];
  /** Active side quests and their progress. */
  quests: Map<string, { progress: number }>;
  questsDone: Set<string>;
}

/** Key of the per-class saved data (Player.classAlloc / classBars): a class, or 'none' for no class. */
export type ClassKey = ClassId | 'none';

export function classKey(cls: ClassId | null): ClassKey {
  return cls ?? 'none';
}

/** Where a player moves: the open world, or a dungeon floor (dungeonmap.ts). */
export type PlayerMap = CollisionWorld & { inBounds(tx: number, ty: number): boolean };

/** The zone key of a player: undefined = the open world, `${dungeonId}:${floor}` on a dungeon floor (Monster.zone). */
export function zoneOf(p: Player): string | undefined {
  return p.dungeon ? `${p.dungeon.id}:${p.dungeon.floor}` : undefined;
}

/** Recomputes the cached gear stats (p.gear) from p.equip, then the power (refreshPower). */
export function refreshGear(p: Player): void {
  p.gear = gearStats(p.equip);
  refreshPower(p);
}

/** computePower for `p` as it is now (class, level, allocated points, worn gear, the held slot's affixes). */
export function powerOf(p: Pick<Player, 'cls' | 'level' | 'alloc' | 'equip' | 'inv' | 'sel' | 'gear'>): PowerStats {
  return computePower({ cls: p.cls, level: p.level, alloc: p.alloc, equip: p.equip, held: p.inv[p.sel], gearAtk: p.gear.atk, gearDef: p.gear.def });
}

/**
 * Recomputes p.power and p.eff (talents with the power folded in: withPower) and clamps hp / hunger / stamina to the
 * new maxima. Call after any change of class, allocated points, worn gear or the held slot. Unlike refreshEffects a
 * higher maximum does not raise the current value (no free healing by swapping items back and forth).
 */
export function refreshPower(p: Player): void {
  p.power = powerOf(p);
  p.eff = withPower(talentEffects(p.talents, p.level), p.power);
  p.hp = Math.min(p.hp, p.eff.maxHp);
  p.hunger = Math.min(p.hunger, p.eff.maxHunger);
  p.stamina = Math.min(p.stamina, p.eff.maxStamina);
}

export interface PlayerSave {
  name: string;
  x: number;
  y: number;
  hp: number;
  hunger: number;
  stamina: number;
  inv: Inventory;
  sel: number;
  dead: boolean;
  level: number;
  xp: number;
  /** Tiers since talentV 2 (2026-12-18); learned ranks (TalentRanks) before. */
  talents: TalentTiers | TalentRanks;
  /** Old saves only (before talentV 2): the innate talent (+INNATE_BONUS ranks). */
  innate?: TalentId | null;
  /** 2 = tiered talents (talents are tiers; talentBase, essence, wheel saved). */
  talentV?: number;
  talentBase?: TalentTiers;
  essence?: number;
  wheel?: { talent: TalentId; tier: Tier } | null;
  wheelSeen?: boolean;
  /** Multi-class 2026-12-18 (missing = [cls] if any). */
  classes?: ClassId[];
  classAlloc?: Partial<Record<ClassKey, Attrs>>;
  classBars?: Partial<Record<ClassKey, (SkillId | null)[]>>;
  goal: number;
  goalKills: number;
  /** Worn gear (missing in saves from before 2026-12-17). */
  equip?: Equipment;
  /** Got the free starter tools (missing in saves from before 2026-12-17: they get them on their next entry). */
  kit?: boolean;
  /** Learned active skills and the skill bar (missing in older saves = none). */
  skills?: SkillRanks;
  skillBar?: (SkillId | null)[];
  /** RPG overhaul 2026-12-18: class (missing / null = not picked yet), look, allocated attribute points. */
  cls?: ClassId | null;
  look?: Look;
  alloc?: Attrs;
  /** 2026-12-18 class scrolls: look chosen, scroll claimed, story list version (2 = with the "path" goal). */
  lookSet?: boolean;
  pathClaimed?: boolean;
  storyV?: number;
  /** Survival 2026-12-18: id of the current story goal (storyV 3; 'done' = finished). Preferred over the index. */
  goalId?: string;
  /** Survival 2026-12-18 (missing in older saves = defaults). */
  surv?: SurvSave;
  /** Round B 2026-12-18 (feats.ts; missing = none). */
  feats?: Feats;
  featBiomes?: number;
  // ---- Atlas 2026-12-18 (agent N, explore.ts AtlasSave).
  explored?: string;
  known?: string[];
  found?: number;
  lore?: string[];
  quests?: Record<string, number>;
  questsDone?: string[];
}

/** Index of the story goal "Chọn con đường" (class scroll). */
export const PATH_GOAL = STORY.findIndex((g) => g.id === 'path');

/** SelfState.pathReady: the class scroll of the "path" goal can be claimed. */
export function pathReady(p: Player): boolean {
  return !p.pathClaimed && PATH_GOAL >= 0 && p.goal >= PATH_GOAL;
}

let nextPlayerSeq = 1;

const GEAR_PART_KEYS: GearPart[] = ['weapon', 'armor', 'hands', 'feet', 'cloak'];

/** Valid worn gear from a save: each part holds one gear piece made for that part (qty 1, level clamped). */
export function sanitizeEquip(raw: unknown): Equipment {
  const out: Equipment = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const part of GEAR_PART_KEYS) {
    const v = (raw as Record<string, unknown>)[part] as { item?: unknown; lvl?: unknown } | undefined;
    if (!v || typeof v !== 'object' || !hasKey(ITEMS, v.item)) continue;
    const item = v.item;
    if (ITEMS[item].gear?.part !== part) continue;
    const slot: Slot = { item, qty: 1 };
    const lvl = slotLevel(v as Slot);
    if (lvl > 0) slot.lvl = lvl;
    const r = v as Slot;
    if (r.rar !== undefined) slot.rar = r.rar;
    if (r.aff !== undefined) slot.aff = r.aff;
    out[part] = sanitizeRarity(slot);
  }
  return out;
}

/** A new character (no talents: the Talent Wheel comes after the look picker; knows STARTER_SKILLS). */
export function createPlayer(key: string, name: string, x: number, y: number): Player {
  const inv = emptyInventory(INV_SIZE);
  const power = computePower({ cls: null, level: 1, alloc: {}, equip: {}, held: null, gearAtk: 0, gearDef: 0 });
  const eff = withPower(talentEffects({}, 1), power);
  const skills: SkillRanks = {};
  for (const id of STARTER_SKILLS) skills[id] = 1;
  return {
    id: `p${nextPlayerSeq++}`,
    key,
    name,
    display: name,
    isAdmin: false,
    x,
    y,
    a: 0,
    hp: eff.maxHp,
    hunger: eff.maxHunger,
    stamina: eff.maxStamina,
    inv,
    sel: 0,
    dead: false,
    swing: 0,
    level: 1,
    xp: 0,
    talents: {},
    talentBase: {},
    essence: 0,
    wheel: null,
    wheelSeen: false,
    eff,
    goal: 0,
    goalKills: 0,
    kit: false,
    danger: false,
    dangerWarnAt: -1e9,
    hunterAcc: 0,
    huntersSent: 0,
    safeSince: -1e9,
    stalkOut: false,
    stalkWarnAt: -1e9,
    stalkAcc: 0,
    stalkSent: 0,
    stalkSafeSince: -1e9,
    lastPosAt: 0,
    lastHitAt: -1e9,
    lastHitSim: -1e9,
    lastDamageSim: -1e9,
    lastStaminaToastAt: -1e9,
    lastHitToastAt: -1e9,
    lastDrinkAt: -1e9,
    equip: {},
    gear: { atk: 0, def: 0, set: null },
    skills,
    skillBar: Array<SkillId | null>(SKILL_BAR_SIZE).fill(null),
    classes: [],
    classAlloc: {},
    classBars: {},
    skillReady: {},
    gcdUntil: -1e9,
    castN: 0,
    lastSkillToastAt: -1e9,
    cls: null,
    look: randomLook(),
    lookSet: false,
    pathClaimed: false,
    alloc: emptyAttrs(),
    power,
    status: [],
    cc: {},
    lastCombatSim: -1e9,
    surv: newSurvState(1),
    feats: {},
    featBiomes: 0,
    ...newAtlasFields(), // atlas (agent N)
  };
}

/** Cleans owned skills (common + unlocked classes, levels 1..max) and the active class's bar. */
export function loadSkills(p: Player, rawSkills: unknown, rawBar: unknown): void {
  p.skills = sanitizeSkillRanks(rawSkills, p.classes);
  p.skillBar = sanitizeSkillBar(rawBar, p.skills, p.cls);
}

/** Cleans the stored per-class allocations / bars of the inactive classes (unlocked ones, plus 'none'). */
export function loadClassData(p: Player, rawAlloc: unknown, rawBars: unknown): void {
  p.classAlloc = {};
  p.classBars = {};
  const keys: ClassKey[] = ['none', ...p.classes];
  for (const k of keys) {
    if (k === classKey(p.cls)) continue;
    const a = rawAlloc && typeof rawAlloc === 'object' ? (rawAlloc as Record<string, unknown>)[k] : undefined;
    if (a) p.classAlloc[k] = sanitizeAttrAlloc(a, p.level);
    const b = rawBars && typeof rawBars === 'object' ? (rawBars as Record<string, unknown>)[k] : undefined;
    if (b) p.classBars[k] = sanitizeSkillBar(b, p.skills, k === 'none' ? null : k);
  }
}

/** OLD saves (before talentV 2): learned ranks per talent. */
function sanitizeTalents(raw: unknown): TalentRanks {
  const out: TalentRanks = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, rank] of Object.entries(raw as Record<string, unknown>)) {
    if (hasKey(TALENTS, id) && isInt(rank) && rank > 0) out[id] = Math.min(rank, TALENTS[id].maxRank);
  }
  return out;
}

/**
 * Recomputes p.eff from talents, innate talent and level. A maximum that went up raises the current value by as
 * much (learning Sinh lực, leveling up); one that went down clamps it.
 */
export function refreshEffects(p: Player): void {
  const before = p.eff;
  p.power = powerOf(p);
  p.eff = withPower(talentEffects(p.talents, p.level), p.power);
  if (!p.dead) {
    p.hp += Math.max(0, p.eff.maxHp - before.maxHp);
    p.hunger += Math.max(0, p.eff.maxHunger - before.maxHunger);
    p.stamina += Math.max(0, p.eff.maxStamina - before.maxStamina);
  }
  p.hp = Math.min(p.hp, p.eff.maxHp);
  p.hunger = Math.min(p.hunger, p.eff.maxHunger);
  p.stamina = Math.min(p.stamina, p.eff.maxStamina);
}

/** Replaces owned talent tiers and refreshes cached effects (see refreshEffects). */
export function setTalents(p: Player, talents: TalentTiers): void {
  p.talents = talents;
  refreshEffects(p);
}

/**
 * Story goal ids of the older STORY lists, for saves that only stored the index: v1 (before the "path" goal) and v2
 * (before the survival goals of 2026-12-18). Since storyV 3 the save stores the goal id (goalId).
 */
const STORY_V1 = ['wood', 'stone', 'house2', 'bow', 'night1', 'repair', 'reinforce', 'kill5', 'trade', 'house3', 'night2', 'treasure', 'blood', 'house5', 'boss'];
const STORY_V2 = ['wood', 'stone', 'house2', 'bow', 'night1', 'path', 'repair', 'reinforce', 'kill5', 'trade', 'house3', 'night2', 'treasure', 'blood', 'house5', 'boss'];
/** PlayerSave.goalId of a finished story. */
const STORY_DONE = 'done';

/**
 * Index of the current story goal from a save: goalId (storyV 3) first; else the index in the list of its storyV
 * (missing = v1, 2 = v2) mapped by id. Goals added later before that point are skipped (old players do not go back).
 */
export function storyGoalFromSave(raw: Partial<PlayerSave>): number {
  if (raw.goalId === STORY_DONE) return STORY.length;
  if (typeof raw.goalId === 'string') {
    const i = STORY.findIndex((g) => g.id === raw.goalId);
    if (i >= 0) return i;
  }
  if (!isInt(raw.goal) || raw.goal <= 0) return 0;
  const list = raw.storyV === 2 ? STORY_V2 : STORY_V1;
  if (raw.goal >= list.length) return STORY.length;
  const i = STORY.findIndex((g) => g.id === list[raw.goal as number]);
  return i >= 0 ? i : 0;
}

/**
 * Old saves (no talentV 2): learned ranks + the innate talent (+INNATE_BONUS) become tiers (rank r → TIER_IDS[r − 1],
 * at most SSS), all free (base = same); the innate talent counts as the wheel spin; unspent talent points (one per
 * level after the first) become essence.
 */
export function migrateTalents(raw: Partial<PlayerSave>, level: number): { talents: TalentTiers; base: TalentTiers; essence: number; wheel: Player['wheel'] } {
  const ranks = sanitizeTalents(raw.talents);
  const innate = hasKey(TALENTS, raw.innate) ? raw.innate : null;
  const spent = talentPointsSpent(ranks);
  const total: TalentRanks = { ...ranks };
  if (innate) total[innate] = (total[innate] ?? 0) + INNATE_BONUS;
  const talents: TalentTiers = {};
  for (const id of TALENT_ORDER) {
    const r = total[id] ?? 0;
    if (r >= 1) talents[id] = TIER_IDS[Math.min(TIER_IDS.length - 1, r - 1)];
  }
  return {
    talents,
    base: { ...talents },
    essence: Math.max(0, level - 1 - spent) * ESSENCE_PER_LEVEL,
    wheel: innate ? { talent: innate, tier: talents[innate]! } : null,
  };
}

function sanitizeWheel(v: unknown): Player['wheel'] {
  if (!v || typeof v !== 'object') return null;
  const w = v as { talent?: unknown; tier?: unknown };
  return hasKey(TALENTS, w.talent) && isTier(w.tier) ? { talent: w.talent, tier: w.tier } : null;
}

/** Loads a saved player (missing fields get defaults; old talent / class / skill models are migrated). */
export function playerFromSave(key: string, raw: Partial<PlayerSave>, world: World): Player {
  const name = typeof raw.name === 'string' && raw.name ? raw.name : key;
  const inBounds = isNum(raw.x) && isNum(raw.y) && raw.x > 0 && raw.y > 0 && raw.x < world.w && raw.y < world.h;
  const p = createPlayer(key, name, inBounds ? raw.x! : world.spawn.x, inBounds ? raw.y! : world.spawn.y);
  p.goal = storyGoalFromSave(raw);
  p.goalKills = isInt(raw.goalKills) ? Math.max(0, raw.goalKills) : 0;
  p.kit = raw.kit === true;
  p.level = isInt(raw.level) ? Math.max(1, Math.min(MAX_LEVEL, raw.level)) : 1;
  p.xp = isNum(raw.xp) ? Math.max(0, Math.min(Math.floor(raw.xp), Math.max(0, xpToNext(p.level) - 1))) : 0;
  // RPG overhaul 2026-12-18: characters from before have no class (null: a class comes from a class scroll).
  p.cls = isClassId(raw.cls) ? raw.cls : null;
  // Multi-class 2026-12-18: unlocked classes (old saves: the one class they had).
  p.classes = sanitizeClassList(Array.isArray(raw.classes) ? [...raw.classes, ...(p.cls ? [p.cls] : [])] : p.cls ? [p.cls] : []);
  if (p.cls && !p.classes.includes(p.cls)) p.cls = p.classes[0] ?? null; // a switched-off class
  p.look = raw.look && typeof raw.look === 'object' ? sanitizeLook(raw.look) : randomLook();
  // Characters that already had a look (picked in the class picker of the first overhaul build) keep it.
  p.lookSet = raw.lookSet === true || (raw.lookSet === undefined && !!raw.look);
  p.pathClaimed = raw.pathClaimed === true;
  p.alloc = sanitizeAttrAlloc(raw.alloc, p.level);
  p.inv = sanitizeSlots(raw.inv, INV_SIZE);
  p.sel = isInt(raw.sel) && raw.sel >= 0 && raw.sel < HOTBAR_SIZE ? raw.sel : 0;
  p.equip = sanitizeEquip(raw.equip);
  p.gear = gearStats(p.equip);
  const tiered = raw.talentV === 2;
  if (tiered) {
    p.talentBase = sanitizeTalentTiers(raw.talentBase);
    p.essence = isNum(raw.essence) ? Math.max(0, Math.floor(raw.essence)) : 0;
    p.wheel = sanitizeWheel(raw.wheel);
    p.wheelSeen = raw.wheelSeen === true;
    setTalents(p, sanitizeTalentTiers(raw.talents));
  } else {
    const mig = migrateTalents(raw, p.level);
    p.talentBase = mig.base;
    p.essence = mig.essence;
    p.wheel = mig.wheel;
    p.wheelSeen = true;
    setTalents(p, mig.talents);
  }
  const clampStat = (v: unknown, max: number, fallback: number) => (isNum(v) ? Math.max(0, Math.min(max, v)) : fallback);
  p.dead = raw.dead === true;
  p.hp = p.dead ? 0 : clampStat(raw.hp, p.eff.maxHp, p.eff.maxHp);
  if (p.hp <= 0 && !p.dead) p.hp = 1;
  p.hunger = clampStat(raw.hunger, p.eff.maxHunger, p.eff.maxHunger);
  p.stamina = clampStat(raw.stamina, p.eff.maxStamina, p.eff.maxStamina);
  loadSkills(p, raw.skills, raw.skillBar);
  // Old saves (before the tiered progression) learn the starter skills too, like a new character.
  if (!tiered) for (const id of STARTER_SKILLS) if (!p.skills[id]) p.skills[id] = 1;
  loadClassData(p, raw.classAlloc, raw.classBars);
  p.surv = survFromSave(raw.surv, p.level);
  p.feats = sanitizeFeats(raw.feats);
  p.featBiomes = sanitizeBiomeMask(raw.featBiomes);
  atlasFromSave(p, raw); // atlas (agent N)
  return p;
}

export function playerToSave(p: Player): PlayerSave {
  // Dungeons are never saved: a player inside is stored where they will come back, at the gate.
  const x = p.dungeon ? p.dungeon.backX : p.x;
  const y = p.dungeon ? p.dungeon.backY : p.y;
  return {
    name: p.name,
    x: round2(x),
    y: round2(y),
    hp: round2(p.hp),
    hunger: round2(p.hunger),
    stamina: round2(p.stamina),
    inv: p.inv,
    sel: p.sel,
    dead: p.dead,
    level: p.level,
    xp: p.xp,
    talents: p.talents,
    talentV: 2,
    talentBase: p.talentBase,
    essence: p.essence,
    wheel: p.wheel,
    wheelSeen: p.wheelSeen,
    classes: p.classes,
    classAlloc: p.classAlloc,
    classBars: p.classBars,
    goal: p.goal,
    goalKills: p.goalKills,
    equip: p.equip,
    kit: p.kit,
    skills: p.skills,
    skillBar: p.skillBar,
    cls: p.cls,
    look: p.look,
    alloc: p.alloc,
    lookSet: p.lookSet,
    pathClaimed: p.pathClaimed,
    storyV: 3,
    goalId: STORY[p.goal]?.id ?? STORY_DONE,
    surv: survToSave(p.surv),
    feats: p.feats,
    featBiomes: p.featBiomes,
    ...atlasToSave(p), // atlas (agent N)
  };
}

export function heldItem(p: Player): ItemId | null {
  return p.inv[p.sel]?.item ?? null;
}

/** Upgrade level of the held item (0 for bare hands or a plain item; shared/shop.ts). */
export function heldLevel(p: Player): number {
  return slotLevel(p.inv[p.sel]);
}

export function publicState(p: Player, townName: string | null, now = 0): PlayerState {
  const st = statusIds(p.status, now);
  const held = p.inv[p.sel];
  const wr = held && hasRarity(held.item) ? slotRarity(held) : 0;
  return {
    id: p.id,
    name: p.name,
    x: round2(p.x),
    y: round2(p.y),
    a: round2(p.a),
    hp: round1(p.hp),
    maxHp: p.eff.maxHp,
    dead: p.dead,
    held: heldItem(p),
    swing: p.swing,
    admin: p.isAdmin,
    level: p.level,
    town: townName,
    ...(p.display !== p.name ? { nick: p.display } : {}),
    ...(p.equip.armor ? { armor: p.equip.armor.item } : {}),
    ...(p.cast ? { cast: p.cast, castN: p.castN } : {}),
    ...(p.cls ? { cls: p.cls } : {}),
    look: p.look,
    ...(st ? { st } : {}),
    ...(wr > 0 ? { wr } : {}),
    ...(p.surv.sleeping ? { sleep: true } : {}),
    ...(p.surv.fishing ? { fish: true } : {}),
    ...(p.equip.cloak ? { cloak: p.equip.cloak.item } : {}),
  };
}

export function selfState(
  p: Player,
  base: { coreId: string | null; townId: string | null; goalProgress: number; now?: number; alerts?: AlertId[]; built?: number },
): SelfState {
  const status = selfStatusList(p, base.now ?? 0);
  return {
    id: p.id,
    hp: round1(p.hp),
    maxHp: p.eff.maxHp,
    hunger: round1(p.hunger),
    maxHunger: p.eff.maxHunger,
    stamina: round1(p.stamina),
    maxStamina: p.eff.maxStamina,
    inv: p.inv,
    sel: p.sel,
    dead: p.dead,
    level: p.level,
    xp: p.xp,
    xpNext: xpToNext(p.level),
    talents: p.talents,
    talentBase: p.talentBase,
    essence: p.essence,
    wheel: p.wheel,
    wheelSeen: p.wheelSeen,
    coreId: base.coreId,
    alerts: base.alerts ?? [],
    built: base.built ?? 0,
    townId: base.townId,
    goal: p.goal,
    goalProgress: base.goalProgress,
    equip: p.equip,
    cls: p.cls,
    classes: p.classes,
    look: p.look,
    lookSet: p.lookSet,
    pathReady: pathReady(p),
    alloc: p.alloc,
    ...survSelfState(p, base.now ?? 0),
    ...(status ? { status } : {}),
    // Atlas (agent N): Game.selfStateFor fills `quests` from quests.ts.
    lore: p.lore,
    found: p.found,
    quests: [],
  };
}

// ---------------------------------------------------------------- Placement helpers

export function spotFree(world: PlayerMap, x: number, y: number): boolean {
  return !circleBlocked(world, x, y, PLAYER_RADIUS, false);
}

/** Nearest free tile center to (x, y), searching rings outward. */
export function findFreeSpot(world: PlayerMap, x: number, y: number, maxR = 40, radius = PLAYER_RADIUS, forMonster = false): { x: number; y: number } | null {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const px = cx + dx + 0.5;
        const py = cy + dy + 0.5;
        if (world.inBounds(cx + dx, cy + dy) && !circleBlocked(world, px, py, radius, forMonster)) return { x: px, y: py };
      }
    }
  }
  return null;
}

/** A random free tile near the world spawn (so respawning players don't stack). */
export function worldSpawnPoint(world: World): { x: number; y: number } {
  const options: { x: number; y: number }[] = [];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dy * dy > 9) continue;
      const x = Math.floor(world.spawn.x) + dx + 0.5;
      const y = Math.floor(world.spawn.y) + dy + 0.5;
      if (spotFree(world, x, y)) options.push({ x, y });
    }
  }
  if (options.length) return options[Math.floor(Math.random() * options.length)];
  return findFreeSpot(world, world.spawn.x, world.spawn.y) ?? { ...world.spawn };
}

/** Moves a player out of anything solid (used when entering the world or a dungeon floor). */
export function ensureValidPosition(world: PlayerMap, p: Player): void {
  const ok = p.x > 0 && p.y > 0 && p.x < world.w && p.y < world.h && spotFree(world, p.x, p.y);
  if (ok) return;
  const spot = findFreeSpot(world, p.x, p.y) ?? (world instanceof World ? worldSpawnPoint(world) : { x: p.x, y: p.y });
  p.x = spot.x;
  p.y = spot.y;
}

/** Is any in-world player or monster overlapping the tile? */
export function tileHasEntity(game: Game, tx: number, ty: number, players: boolean, monsters: boolean): boolean {
  if (players) {
    for (const p of game.worldPlayers()) if (circleHitsTile(p.x, p.y, PLAYER_RADIUS, tx, ty)) return true;
  }
  if (monsters) {
    for (const m of game.monsters.values()) if (circleHitsTile(m.x, m.y, monsterRadius(m.kind), tx, ty)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- Vitals + regrowth

/** The held slot object last seen by updateVitals (power is refreshed when it changes). */
const heldRef = new WeakMap<Player, Slot | null>();

export function updateVitals(game: Game, dt: number): void {
  const now = game.world.simTime;
  // Every player in the game, dungeons included (hunger, regen and stamina keep running down there).
  for (const p of game.allPlayers()) {
    // Whatever put a different item into the held slot (pickups, chests, trades, treasure), its affixes now count.
    const held = p.inv[p.sel] ?? null;
    if (heldRef.get(p) !== held) {
      heldRef.set(p, held);
      refreshPower(p);
    }
    tickPlayerStatus(game, p, now);
    tickFeats(game, p, dt); // round B: hidden-class feats and unlocks (feats.ts)
    if (p.dead) {
      clearActivity(p);
      continue;
    }
    // Survival (survival.ts): thirst, rest, temperature, wetness, illness, sleep, fishing; sets p.surv multipliers.
    tickSurvival(game, p, dt);
    if (p.dead) continue;
    const eff = p.eff;
    const sv = p.surv;
    const sickDrain = hasStatus(p.status, 'sick', now) ? SICK_DRAIN : 1;
    p.hunger = Math.max(0, p.hunger - (eff.maxHunger / HUNGER_EMPTY_SEC) * eff.hungerMult * sickDrain * dt);
    if (p.hunger <= 0) {
      damagePlayer(game, p, eff.maxHp * STARVE_FRACTION_PER_SEC * dt, { fx: false, by: 'hunger' });
      if (p.dead) continue;
    }
    // Infection blocks hp regen; well fed and sleep speed it up.
    if (!sv.noRegen && p.hunger > eff.maxHunger * REGEN_MIN_HUNGER && now - p.lastDamageSim >= REGEN_DELAY_SEC) {
      p.hp = Math.min(eff.maxHp, p.hp + eff.maxHp * REGEN_FRACTION_PER_SEC * eff.regenMult * sv.regenMult * dt);
    }
    // Slow on purpose (empty to full in STAMINA_FULL_REGEN_SEC): eating or drinking is the quick way back.
    if (now - p.lastHitSim >= STAMINA_REGEN_DELAY_SEC) p.stamina = Math.min(eff.maxStamina, p.stamina + staminaRegenPerSec(eff) * sv.staminaMult * dt);
  }
  updateSpoilage(game, dt);
}

/** Brings back depleted nodes whose timer ran out (retrying later if the tile is occupied). No-op unless NODES_REGROW. */
export function processRegrowth(game: Game): void {
  const world = game.world;
  if (!NODES_REGROW || !world.regrow.length) return;
  const now = world.simTime;
  const keep = [];
  for (const r of world.regrow) {
    if (r.at > now) {
      keep.push(r);
      continue;
    }
    if (world.nodeObjAt(r.x, r.y) || world.buildingObjAt(r.x, r.y) || game.treasures.occupies(r.x, r.y) || tileHasEntity(game, r.x, r.y, true, true)) {
      r.at = now + REGROW_RETRY_SEC;
      keep.push(r);
      continue;
    }
    const node = world.addNode(r.kind, r.x, r.y, undefined, r.id);
    game.broadcastWorld({ t: 'node', node: nodeState(node) });
  }
  world.regrow = keep;
}

// ---------------------------------------------------------------- Message handlers

type Msg = Record<string, unknown>;

/** True if the straight path between two points passes through a player-blocking tile. */
function pathCrossesSolid(world: PlayerMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(d / 0.2);
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    if (tileBlocked(world, Math.floor(x0 + (x1 - x0) * f), Math.floor(y0 + (y1 - y0) * f), false)) return true;
  }
  return false;
}

export function handlePos(game: Game, s: Session, p: Player, m: Msg): void {
  const { x, y, a } = m;
  if (!isNum(x) || !isNum(y)) return;
  if (isNum(a)) p.a = a;
  const world = game.mapOf(p);
  if (p.dead) {
    if (Math.abs(x - p.x) > 0.01 || Math.abs(y - p.y) > 0.01) game.send(s, { t: 'correct', x: p.x, y: p.y });
    return;
  }
  const now = performance.now();
  const elapsed = Math.min(1, Math.max(0, (now - p.lastPosAt) / 1000));
  const moved = Math.hypot(x - p.x, y - p.y);
  const ok =
    x > 0 &&
    y > 0 &&
    x < world.w &&
    y < world.h &&
    moved <= PLAYER_SPEED * p.power.moveMult * p.eff.moveMult * statusMoveMult(p.status, game.world.simTime) * (exhausted(p) ? EXHAUSTED_MOVE : 1) * elapsed * 1.25 + 0.25 &&
    !circleBlocked(world, x, y, PLAYER_RADIUS, false) &&
    !pathCrossesSolid(world, p.x, p.y, x, y);
  if (!ok) {
    // If the last accepted spot itself became solid, move the player out instead of trapping them.
    if (!spotFree(world, p.x, p.y)) {
      ensureValidPosition(world, p);
      p.lastPosAt = now;
    }
    game.send(s, { t: 'correct', x: p.x, y: p.y });
    return;
  }
  p.x = x;
  p.y = y;
  p.lastPosAt = now;
}

function spendStamina(game: Game, s: Session, p: Player, now: number, cost = HIT_STAMINA_COST): boolean {
  if (p.stamina < cost) {
    if (now - p.lastStaminaToastAt > 1500) {
      p.lastStaminaToastAt = now;
      game.toast(s, 'Hết thể lực', 'error');
    }
    return false;
  }
  p.stamina -= cost;
  p.lastHitAt = now;
  p.lastHitSim = game.world.simTime;
  p.swing++;
  return true;
}

/** "Cần cầm 🪓 Rìu đá để chặt cây (phím 1)": the hint for a node the held item cannot gather (no tool). */
export function needToolText(p: Player, kind: NodeKind): string {
  const tool = NODES[kind].tool;
  const verb = kind === 'tree' ? 'chặt cây' : kind === 'rock' ? 'đập đá' : `thu ${NODES[kind].name.toLowerCase()}`;
  if (!tool) return `Không ${verb} được bằng món đang cầm`;
  const slot = p.inv.findIndex((sl, i) => i < HOTBAR_SIZE && !!sl && !!ITEMS[sl.item].gather?.[kind]);
  const where = slot >= 0 ? ` (phím ${slot + 1})` : '';
  return `Tay không không ${verb} được: cầm ${ITEMS[tool].icon} ${ITEMS[tool].name}${where}`;
}

/** Error toast for a refused hit, at most every 1.5 s (players hold the mouse button). */
export function hitToast(game: Game, s: Session, p: Player, now: number, text: string): void {
  if (now - p.lastHitToastAt <= 1500) return;
  p.lastHitToastAt = now;
  game.toast(s, text, 'error');
}

/** Toast for anything a player without a class may not do yet (hits, skills, gathering). */

/**
 * Attack cooldown multiplier: talents and AGI (eff.cooldownMult, withPower), Berserker rage (× (1 − 0.5 × power)),
 * never below MIN_COOLDOWN_MULT.
 */
export function attackCooldownMult(p: Player, now: number): number {
  return Math.max(MIN_COOLDOWN_MULT, p.eff.cooldownMult * (1 - 0.5 * statusPower(p.status, 'rage', now)));
}

export function handleHit(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || typeof m.id !== 'string') return;
  const now = performance.now();
  const held = heldItem(p);
  const weapon = weaponStats(held);
  if (now - p.lastHitAt < weapon.cooldown * attackCooldownMult(p, game.world.simTime) * 1000 - HIT_TOLERANCE_MS) return;
  const world = game.world;
  const inDungeon = !!p.dungeon;

  if (m.id.startsWith('n')) {
    if (inDungeon) return; // no nodes in a dungeon (and open-world ids must not be gathered from down there)
    const node = world.nodes.get(m.id);
    if (!node) return;
    const cx = node.x + 0.5;
    const cy = node.y + 0.5;
    if (Math.hypot(cx - p.x, cy - p.y) > HIT_RANGE + 0.5) return;
    const def = NODES[node.kind];
    // Round B classes: gatherer +2, deep dig (gather_boost) × (1 + power) (classes.ts classGatherPower).
    let power = classGatherPower(game, p, gatherPowerWith(held, node.kind, p.eff, heldLevel(p)));
    if (power <= 0) {
      // Trees and rocks need their tool (NodeDef.tool): bare hands and weapons do nothing.
      hitToast(game, s, p, now, needToolText(p, node.kind));
      return;
    }
    if (!spendStamina(game, s, p, now)) return;
    p.a = Math.atan2(cy - p.y, cx - p.x);
    const dmg = Math.min(power, node.hp);
    const parts: string[] = [];
    let units = 0;
    let overflow = false;
    // Round B: lucky_gather talent, a hit may pay twice (talentHooks gatherYieldMult; node hp loses dmg once).
    const yieldMult = gatherYieldMult(p);
    if (yieldMult > 1) parts.push('🍀');
    for (const drop of def.drops) {
      const qty = Math.floor(dmg * drop.perPower) * yieldMult;
      if (qty <= 0) continue;
      const got = qty - addItem(p.inv, drop.item, qty);
      if (got > 0) parts.push(`+${got} ${ITEMS[drop.item].icon}`);
      if (got < qty) overflow = true;
      units += got;
    }
    // Survival 2026-12-18: bonus drops (gravel from rocks, seeds from bushes), one roll per hit.
    for (const b of def.bonus ?? []) {
      if (dmg <= 0 || survivalRandom() >= b.chance) continue;
      const got = b.qty - addItem(p.inv, b.item, b.qty);
      if (got > 0) parts.push(`+${got} ${ITEMS[b.item].icon}`);
      if (got < b.qty) overflow = true;
    }
    const xp = classGatherXp(p, units * XP_REWARDS.gatherPerUnit);
    if (xp > 0) parts.push(`· +${xp} XP`);
    if (parts.length) game.send(s, { t: 'fx', kind: 'text', x: cx, y: cy, text: parts.join(' ') });
    if (overflow) game.toast(s, 'Túi đồ đã đầy', 'error');
    node.hp -= dmg;
    if (node.hp <= 0) {
      world.removeNode(node);
      if (node.kind === 'tree') featAdd(p, 'trees', 1); // round B: hidden class feat (feats.ts)
      // Gone for good unless regrowth is turned on (NODES_REGROW).
      if (NODES_REGROW) world.regrow.push({ id: node.id, kind: node.kind, x: node.x, y: node.y, at: world.simTime + def.respawnSec });
      game.broadcastWorld({ t: 'nodeGone', id: node.id });
    } else {
      game.broadcastWorld({ t: 'node', node: nodeState(node) });
    }
    giveXp(game, p, xp);
    return;
  }

  if (m.id.startsWith('m')) {
    // A dungeon player can only hit monsters of their own floor; open-world players only open-world monsters.
    const mon = inDungeon ? game.dungeons.monsterFor(p, m.id) : game.monsters.get(m.id);
    if (!mon) return;
    const dist = Math.hypot(mon.x - p.x, mon.y - p.y);
    const ranged = weapon.ranged;
    // weaponStats: reach (spear 2.4) or bow range (+ ranger passive), stamina per hit (guardian sword 2), crit, knockback.
    const range = ranged ? ranged.range + (ranged.magic ? 0 : p.power.rangeBonus) : weapon.range;
    if (dist > range + monsterRadius(mon.kind)) return;
    if (ranged) {
      // Bow: long range, one arrow per shot; the damage lands when the arrow arrives.
      // Staff (ranged.magic, no ammo): a magic bolt.
      const ammo = ranged.ammo;
      if (ammo && countItem(p.inv, ammo) <= 0) {
        hitToast(game, s, p, now, `Hết ${ITEMS[ammo].name.toLowerCase()}: chế tạo thêm (C)`);
        return;
      }
      if (!spendStamina(game, s, p, now, weapon.stamina)) return;
      if (ammo) removeItem(p.inv, ammo, 1);
      p.a = Math.atan2(mon.y - p.y, mon.x - p.x);
      const hit = playerHit(game, p, 1, undefined, { target: mon });
      fireArrow(game, p, mon, hit.amount, hit.crit, ranged.speed, range, true, ranged.magic ? 'bolt' : 'arrow');
      return;
    }
    if (!spendStamina(game, s, p, now, weapon.stamina)) return;
    p.a = Math.atan2(mon.y - p.y, mon.x - p.x);
    meleeHit(game, s, p, mon, 1);
  }
}

/**
 * A melee hit (normal or skill) of `p` on `mon`: damage through playerHit (crit fx), then the held weapon's
 * knockback (spear) if the monster lives and is not a boss. Range and stamina are the caller's checks.
 */
export function meleeHit(game: Game, s: Session | null, p: Player, mon: Monster, skillMult: number, opts: PlayerHitOpts & { knockback?: number } = {}): { amount: number; crit: boolean } {
  const hit = playerHit(game, p, skillMult, undefined, { ...opts, target: mon });
  damageMonster(game, mon, hit.amount, { player: p, session: s }, true, hit.crit);
  onMeleeLanded(game, p, mon, hit.amount); // round B: envenom (venom_blade) poison
  const kb = Math.max(weaponStats(heldItem(p)).knockback, opts.knockback ?? 0);
  if (kb > 0 && mon.hp > 0 && !isBossKind(mon.kind)) {
    const d = Math.hypot(mon.x - p.x, mon.y - p.y);
    const ux = d > 1e-6 ? (mon.x - p.x) / d : Math.cos(p.a);
    const uy = d > 1e-6 ? (mon.y - p.y) / d : Math.sin(p.a);
    game.mobs.knockback(mon, ux, uy, kb);
  }
  return hit;
}

export function nearStation(world: World, p: Player, station: StationType): boolean {
  for (const b of world.buildingsNear(p.x, p.y, STATION_RANGE + 1)) {
    if (BUILDINGS[b.type].station === station && Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) <= STATION_RANGE) return true;
  }
  return false;
}

export function cloneInventory(inv: Inventory): Inventory {
  return inv.map((s) => (s ? { ...s } : null));
}

export function handleCraft(game: Game, s: Session, p: Player, m: Msg): void {
  const recipe = RECIPES.find((r) => r.id === m.recipe);
  if (!recipe || p.dead) return;
  // One of each tool / weapon: while you own one (bag or own house storage), upgrade it instead (shared/trade.ts).
  if (craftOnce(recipe.out)) {
    const def = ITEMS[recipe.out];
    if (ownsItem(p.inv, null, recipe.out, p.equip)) {
      game.toast(s, `Bạn đã có ${def.icon} ${def.name}: không chế tạo thêm được, hãy nâng cấp nó (C → ⚒ Nâng cấp)`, 'error');
      return;
    }
    if (game.storedTools(p.key).includes(recipe.out)) {
      game.toast(s, `${def.icon} ${def.name} của bạn đang ở kho nhà: lấy ra để nâng cấp, không chế tạo thêm được`, 'error');
      return;
    }
  }
  // Survival 2026-12-18: some recipes need a learned blueprint.
  if (recipe.blueprint && !knowsBlueprint(p, recipe.blueprint)) {
    game.toast(s, `Cần bản thiết kế ${BLUEPRINTS[recipe.blueprint].name} 📘`, 'error');
    return;
  }
  // No station in a dungeon (stations are open-world buildings).
  if (recipe.station && p.dungeon) {
    game.toast(s, `Không có ${STATION_NAMES[recipe.station]} trong hầm ngục`, 'error');
    return;
  }
  // Build mode 2026-12-18: a real station within STATION_RANGE (no more "inside the fence counts as every station").
  if (recipe.station && !stationNear(game, p, recipe.station)) {
    noteNoStation(game, p);
    game.toast(s, `Cần đứng gần ${STATION_NAMES[recipe.station]}`, 'error');
    return;
  }
  if (!canAfford(p.inv, recipe.cost)) {
    game.toast(s, 'Thiếu nguyên liệu', 'error');
    return;
  }
  // Simulate on a copy: paying the cost may free the slot the output needs.
  const next = cloneInventory(p.inv);
  // Round B talents (talentHooks): thrifty = chance the craft takes no ingredients (and gives nothing back);
  // artisan shifts the rarity weights (craftRarityWeights).
  const free = craftIsFree(p);
  if (!free) removeCost(next, recipe.cost);
  // Weapons and gear get a rarity and affixes (CRAFT_RARITY_WEIGHTS, leaning to the crafter's class).
  const rolled = hasRarity(recipe.out) ? applyRoll({ item: recipe.out, qty: 1 }, craftRarityWeights(CRAFT_RARITY_WEIGHTS, p.eff.craftRarity), p.cls) : null;
  let left = rolled ? addSlot(next, rolled) + (recipe.qty > 1 ? addItem(next, recipe.out, recipe.qty - 1) : 0) : addItem(next, recipe.out, recipe.qty);
  // What the recipe gives back (the bottle of a water ingredient) must fit too.
  if (!free) for (const [item, qty] of Object.entries(recipe.returns ?? {}) as [ItemId, number][]) left += addItem(next, item, qty);
  if (left > 0) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  p.inv.splice(0, p.inv.length, ...next);
  refreshPower(p); // the held slot may now hold the new item
  const name = ITEMS[recipe.out].name;
  const rar = rolled ? slotRarity(rolled) : 0;
  const tag = rar > 0 ? ` (${RARITIES[rar].name})` : '';
  game.toast(s, (recipe.qty > 1 ? `Đã chế tạo: ${name} ×${recipe.qty}` : `Đã chế tạo: ${name}${tag}`) + (free ? ' · ♻️ không mất nguyên liệu' : ''));
  game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `+${XP_REWARDS.craft} XP` });
  giveXp(game, p, XP_REWARDS.craft);
  game.story.onCraft(p, recipe.out);
  // Story goal "Cung tên": any ranged weapon counts (the druid's staff too).
  if (recipe.out === 'wood_staff') game.story.onCraft(p, 'bow');
}

export function handleSelect(p: Player, m: Msg): void {
  if (isInt(m.slot) && m.slot >= 0 && m.slot < HOTBAR_SIZE && m.slot !== p.sel) {
    p.sel = m.slot;
    refreshPower(p); // the held slot's affixes count while held
  }
}

export function handleUse(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isInt(m.slot) || m.slot < 0 || m.slot >= INV_SIZE || p.dead) return;
  const slot = p.inv[m.slot];
  if (!slot) return;
  const def = ITEMS[slot.item];
  if (def.classScroll) {
    useClassScroll(game, s, p, m.slot);
    return;
  }
  // Skill Scrolls (scrolls.ts): learn, or a duplicate turns into fragments (skills.ts).
  if (def.skillScroll) {
    useSkillScroll(game, s, p, m.slot);
    return;
  }
  // Survival 2026-12-18: blueprint items teach (kept when known), a tent puts the player to sleep (not used up).
  if (def.blueprint) {
    useBlueprintItem(game, s, p, m.slot);
    return;
  }
  if (def.tent) {
    tentSleep(game, s, p);
    return;
  }
  // Atlas (agent N): the Old map reveals an undiscovered hidden location.
  if (slot.item === 'old_map') {
    game.explore.useOldMap(s, p, m.slot);
    return;
  }
  if (!def.food && !def.heal && !def.stamina && !def.cleanse && !def.thirst && !def.cures && !def.buff) {
    game.toast(s, 'Không thể dùng vật phẩm này', 'error');
    return;
  }
  const now = game.world.simTime;
  const sv = p.surv;
  const maxThirst = vitalMax(p.level);
  const hunger = def.food ? Math.min(def.food, p.eff.maxHunger - p.hunger) : 0;
  const heal = def.heal ? Math.min(classItemHeal(p, def.heal), p.eff.maxHp - p.hp) : 0;
  const stamina = def.stamina ? Math.min(def.stamina, p.eff.maxStamina - p.stamina) : 0;
  // Thirst is a fraction of the max; negative (dried meat) makes thirstier and never counts as a reason to use.
  const thirst = def.thirst ? (def.thirst > 0 ? Math.min(def.thirst * maxThirst, maxThirst - sv.thirst) : Math.max(def.thirst * maxThirst, -sv.thirst)) : 0;
  // Antidote (cleanse) and medicine (cures) remove statuses: usable at full hp while one of them is on.
  const cureIds: StatusId[] = [...(def.cleanse ? (['poison', 'bleed', 'burn'] as StatusId[]) : []), ...(def.cures ?? [])];
  const curable = cureIds.some((id) => hasStatus(p.status, id, now));
  const buff = !!def.buff;
  // Refused only when nothing would change (e.g. full hunger but low stamina still eats; water at full hunger drinks).
  if (hunger <= 0.01 && heal <= 0.01 && stamina <= 0.01 && thirst <= 0.01 && !curable && !buff) {
    const msg = def.kind === 'medical' ? 'Máu đã đầy' : def.thirst && !def.food ? 'Bạn không khát' : def.food ? 'Bạn đã no rồi' : 'Thể lực đã đầy';
    game.toast(s, msg, 'error');
    return;
  }
  const cleansed = cureIds.length ? cleanseStatus(p, cureIds) : 0;
  if (cleansed > 0) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.8), text: `${def.icon} ${def.cleanse ? 'Đã giải độc' : 'Đã chữa khỏi'}` });
  p.hunger += Math.max(0, hunger);
  p.hp += Math.max(0, heal);
  p.stamina += Math.max(0, stamina);
  sv.thirst = Math.max(0, Math.min(maxThirst, sv.thirst + thirst));
  const item = slot.item;
  slot.qty -= 1;
  if (slot.qty <= 0) p.inv[m.slot] = null;
  // A drunk bottle gives the empty bottle back (a full bag: the bottle is lost, the drink still counts).
  if (def.returns) addItem(p.inv, def.returns, 1);
  if (def.buff) applyStatus(game, { kind: 'player', p }, def.buff.status, def.buff.sec, 1, '');
  if (heal >= 1) game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(heal) }, zoneOf(p));
  if (stamina >= 1) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `⚡ +${Math.round(stamina)} thể lực` });
  if (thirst >= 1) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.4), text: `💧 +${Math.round(thirst)}` });
  if (def.illness) rollSick(game, p, def.illness);
  if (item === 'spoiled_food') log(`${p.name} ate spoiled food`);
}

/** Drink at a lake or river (C2S drink): stamina back to the max, at most once per DRINK_COOLDOWN_SEC. */
export function handleDrink(game: Game, s: Session, p: Player): void {
  if (p.dead) return;
  const now = performance.now();
  if (now - p.lastDrinkAt < DRINK_COOLDOWN_SEC * 1000) return;
  p.lastDrinkAt = now; // also paces the error toast
  const water = waterNear(game.mapOf(p), p.x, p.y, DRINK_RANGE);
  if (!water.fresh && !water.sea) {
    game.toast(s, 'Không có nước ở gần: đứng sát bờ sông, hồ để uống', 'error');
    return;
  }
  // Survival 2026-12-18: the sea (map border) is salt water.
  if (!water.fresh) {
    game.toast(s, 'Nước biển mặn, không uống được', 'error');
    return;
  }
  // Holding empty bottles: fill the whole held stack with untreated water (same slot).
  const held = p.inv[p.sel];
  if (held && held.item === 'empty_bottle') {
    held.item = 'water_dirty';
    game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `🥤 +${held.qty} ${ITEMS.water_dirty.name}` });
    game.toast(s, `Đã múc ${held.qty} bình ${ITEMS.water_dirty.name.toLowerCase()}: lọc hoặc đun sôi trước khi uống cho an toàn`);
    refreshPower(p);
    return;
  }
  const gain = Math.max(0, p.eff.maxStamina - p.stamina);
  const maxThirst = vitalMax(p.level);
  const thirstGain = Math.max(0, maxThirst - p.surv.thirst);
  p.stamina = p.eff.maxStamina;
  p.surv.thirst = maxThirst;
  const parts = [thirstGain >= 1 ? `💧 +${Math.round(thirstGain)}` : '', gain >= 1 ? `⚡ +${Math.round(gain)} thể lực` : ''].filter(Boolean);
  game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: parts.length ? parts.join(' ') : '💧 Đã no nước' });
  // Lake water is untreated.
  if (thirstGain >= 1 || gain >= 1) rollSick(game, p, LAKE_SICK_CHANCE);
}

export function handleSwap(p: Player, m: Msg): void {
  const { from, to } = m;
  if (!isInt(from) || !isInt(to) || from === to) return;
  if (from < 0 || to < 0 || from >= INV_SIZE || to >= INV_SIZE) return;
  const a = p.inv[from];
  const b = p.inv[to];
  if (!a && !b) return;
  // Merge stacks only between equal upgrade levels (upgraded items have maxStack 1, so they just swap).
  if (a && b && a.item === b.item && slotLevel(a) === slotLevel(b)) {
    const max = ITEMS[a.item].maxStack;
    const move = Math.min(a.qty, max - b.qty);
    if (move > 0) {
      b.qty += move;
      a.qty -= move;
      if (a.qty <= 0) p.inv[from] = null;
      return;
    }
  }
  p.inv[from] = b;
  p.inv[to] = a;
  if (from === p.sel || to === p.sel) refreshPower(p);
}

/** C2S discard: throw items away for good (user request 2026-12-18). */
export function handleDiscard(game: Game, s: Session, p: Player, m: Msg): void {
  const { slot } = m;
  if (!isInt(slot) || slot < 0 || slot >= INV_SIZE) return;
  const st = p.inv[slot];
  if (!st) return;
  const qty = m.qty === undefined ? st.qty : m.qty;
  if (!isInt(qty) || qty <= 0) return;
  const n = Math.min(qty, st.qty);
  st.qty -= n;
  if (st.qty <= 0) p.inv[slot] = null;
  if (slot === p.sel) refreshPower(p);
  game.toast(s, `🗑️ Đã bỏ ${n} ${ITEMS[st.item].icon} ${ITEMS[st.item].name}`, 'info');
}

export function handleChat(game: Game, s: Session, m: Msg): void {
  if (typeof m.text !== 'string') return;
  const channel: ChatChannel = m.channel === 'trade' || m.channel === 'town' ? m.channel : 'all';
  // eslint-disable-next-line no-control-regex
  const text = m.text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, CHAT_MAX_LEN).trim();
  if (!text) return;
  const now = Date.now();
  if (now - s.lastChatAt < CHAT_INTERVAL_MS) {
    game.toast(s, 'Bạn gửi tin nhắn quá nhanh', 'error');
    return;
  }
  // "/nick <biệt danh>" sets your own nickname; "/nick" alone clears it. Never broadcast as chat.
  const nickCmd = /^\/nick(?:\s+(.*))?$/i.exec(text);
  if (nickCmd) {
    const last = lastNickAt.get(s) ?? 0;
    if (now - last < NICK_INTERVAL_MS) {
      game.toast(s, 'Đợi vài giây rồi hãy đổi biệt danh tiếp', 'error');
      return;
    }
    lastNickAt.set(s, now);
    s.lastChatAt = now;
    void game.setNick(s, s.name, nickCmd[1] ?? '');
    return;
  }
  if (channel === 'town') {
    const town = game.towns.townOf(s.key);
    if (!town) {
      game.toast(s, 'Bạn chưa ở trong thị trấn nào', 'error');
      return;
    }
    s.lastChatAt = now;
    game.sendToKeys(town.members, { t: 'chat', from: s.display, text, channel: 'town' });
    return;
  }
  s.lastChatAt = now;
  game.broadcastAll(channel === 'all' ? { t: 'chat', from: s.display, text } : { t: 'chat', from: s.display, text, channel });
}

/**
 * Respawn at the own bed nearest to the death spot, else next to the own core (out of a dungeon too: then the client
 * gets a new `welcome`).
 */
export function handleRespawn(game: Game, s: Session, p: Player): void {
  if (!p.dead) return;
  const world = game.world;
  const fromDungeon = game.dungeons.exitForRespawn(s, p);
  const spot = game.houses.respawnSpot(p);
  p.x = spot.x;
  p.y = spot.y;
  p.dead = false;
  p.hp = p.eff.maxHp;
  p.hunger = Math.max(p.hunger, p.eff.maxHunger * RESPAWN_MIN_HUNGER);
  p.stamina = p.eff.maxStamina;
  // Survival: like hunger, thirst comes back to at least half; dry and warm again at home.
  clearActivity(p);
  p.surv.thirst = Math.max(p.surv.thirst, vitalMax(p.level) * RESPAWN_MIN_HUNGER);
  p.surv.wet = 0;
  p.surv.temp = BODY_NORMAL;
  p.lastDamageSim = world.simTime;
  p.lastPosAt = performance.now();
  if (fromDungeon) game.sendWelcome(s, p);
  else game.send(s, { t: 'correct', x: p.x, y: p.y });
  log(`${p.name} respawned${fromDungeon ? ' (died in a dungeon)' : ''}`);
}
