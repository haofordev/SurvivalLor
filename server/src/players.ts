/** Player state, vitals, and handlers for basic player gameplay messages. */
import {
  CHAT_MAX_LEN,
  FOG_GATHER_MULT,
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
  fenceSeparates,
  gatherPowerWith,
  gearStats,
  nearWater,
  ownsItem,
  removeCost,
  removeItem,
  slotLevel,
  staminaRegenPerSec,
  talentEffects,
  talentPointsForLevel,
  talentPointsSpent,
  tileBlocked,
  weaponStats,
  xpToNext,
  SKILL_BAR_SIZE,
  sanitizeSkillBar,
  sanitizeSkillRanks,
  skillPointsForLevel,
  skillPointsSpent,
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
} from '../../shared/index';
import { damageMonster, damagePlayer, isBossKind, playerHit } from './combat';
import type { Game, Session } from './game';
import { log } from './log';
import { monsterRadius, type Monster } from './monsters';
import { fireArrow } from './projectiles';
import { hasKey, isInt, isNum, round1, round2, sanitizeSlots } from './util';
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
  talents: TalentRanks;
  /** Innate talent (thiên phú bẩm sinh), rolled once at character creation: +INNATE_BONUS ranks. */
  innate: TalentId | null;
  /** talentEffects(talents, innate, level), cached: refresh with refreshEffects after changing any of them. */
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
   * Night stalkers (runtime, NIGHT_STALK_* in constants.ts): outside every fence at night, last warning
   * (simTime), spawn timer, stalkers sent this trip, and when the player last got back inside a fence.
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
  /** performance.now() of the last "can't hit through the fence" / "no arrows" toast. */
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
  /** Active skills (shared/skills.ts): learned ranks and the skill bar. Saved. */
  skills: SkillRanks;
  skillBar: (SkillId | null)[];
  /** Runtime: simTime when each skill is ready again, and the global cooldown (SKILL_GCD_SEC) end. */
  skillReady: Partial<Record<SkillId, number>>;
  gcdUntil: number;
  /** Runtime: Battle Focus crit bonus and the simTime it ends (dropped on death). */
  focusBonus: number;
  focusUntil: number;
  /** Last skill cast and a counter bumped on every cast (PlayerState.cast / castN, animation). */
  cast?: SkillId;
  castN: number;
  /** performance.now() of the last refused-skill toast. */
  lastSkillToastAt: number;
}

/** Where a player moves: the open world, or a dungeon floor (dungeonmap.ts). */
export type PlayerMap = CollisionWorld & { inBounds(tx: number, ty: number): boolean };

/** The zone key of a player: undefined = the open world, `${dungeonId}:${floor}` on a dungeon floor (Monster.zone). */
export function zoneOf(p: Player): string | undefined {
  return p.dungeon ? `${p.dungeon.id}:${p.dungeon.floor}` : undefined;
}

/** Recomputes the cached gear stats (p.gear) from p.equip. */
export function refreshGear(p: Player): void {
  p.gear = gearStats(p.equip);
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
  talents: TalentRanks;
  innate: TalentId | null;
  goal: number;
  goalKills: number;
  /** Worn gear (missing in saves from before 2026-12-17). */
  equip?: Equipment;
  /** Got the free starter tools (missing in saves from before 2026-12-17: they get them on their next entry). */
  kit?: boolean;
  /** Learned active skills and the skill bar (missing in older saves = none). */
  skills?: SkillRanks;
  skillBar?: (SkillId | null)[];
}

let nextPlayerSeq = 1;

const GEAR_PART_KEYS: GearPart[] = ['weapon', 'armor', 'hands', 'feet'];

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
    out[part] = slot;
  }
  return out;
}

/** A uniformly random talent: the innate talent of a new character. */
export function rollInnate(): TalentId {
  return TALENT_ORDER[Math.floor(Math.random() * TALENT_ORDER.length)];
}

export function createPlayer(key: string, name: string, x: number, y: number, innate: TalentId | null = rollInnate()): Player {
  const eff = talentEffects({}, innate, 1);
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
    inv: emptyInventory(INV_SIZE),
    sel: 0,
    dead: false,
    swing: 0,
    level: 1,
    xp: 0,
    talents: {},
    innate,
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
    skills: {},
    skillBar: Array<SkillId | null>(SKILL_BAR_SIZE).fill(null),
    skillReady: {},
    gcdUntil: -1e9,
    focusBonus: 0,
    focusUntil: -1e9,
    castN: 0,
    lastSkillToastAt: -1e9,
  };
}

/** Cleans saved skills: corrupt (more ranks than the level gives points for) = refund everything. */
export function loadSkills(p: Player, rawSkills: unknown, rawBar: unknown): void {
  let skills = sanitizeSkillRanks(rawSkills);
  if (skillPointsSpent(skills) > skillPointsForLevel(p.level)) skills = {};
  p.skills = skills;
  p.skillBar = sanitizeSkillBar(rawBar, skills);
}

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
  p.eff = talentEffects(p.talents, p.innate, p.level);
  if (!p.dead) {
    p.hp += Math.max(0, p.eff.maxHp - before.maxHp);
    p.hunger += Math.max(0, p.eff.maxHunger - before.maxHunger);
    p.stamina += Math.max(0, p.eff.maxStamina - before.maxStamina);
  }
  p.hp = Math.min(p.hp, p.eff.maxHp);
  p.hunger = Math.min(p.hunger, p.eff.maxHunger);
  p.stamina = Math.min(p.stamina, p.eff.maxStamina);
}

/** Replaces learned talents (the innate one stays) and refreshes cached effects (see refreshEffects). */
export function setTalents(p: Player, talents: TalentRanks): void {
  p.talents = talents;
  refreshEffects(p);
}

/** Loads a saved player (missing fields get defaults; a missing innate talent is rolled now). */
export function playerFromSave(key: string, raw: Partial<PlayerSave>, world: World): Player {
  const name = typeof raw.name === 'string' && raw.name ? raw.name : key;
  const inBounds = isNum(raw.x) && isNum(raw.y) && raw.x > 0 && raw.y > 0 && raw.x < world.w && raw.y < world.h;
  const innate = hasKey(TALENTS, raw.innate) ? raw.innate : rollInnate();
  const p = createPlayer(key, name, inBounds ? raw.x! : world.spawn.x, inBounds ? raw.y! : world.spawn.y, innate);
  p.goal = isInt(raw.goal) ? Math.max(0, Math.min(STORY.length, raw.goal)) : 0;
  p.goalKills = isInt(raw.goalKills) ? Math.max(0, raw.goalKills) : 0;
  p.kit = raw.kit === true;
  p.level = isInt(raw.level) ? Math.max(1, Math.min(MAX_LEVEL, raw.level)) : 1;
  p.xp = isNum(raw.xp) ? Math.max(0, Math.min(Math.floor(raw.xp), Math.max(0, xpToNext(p.level) - 1))) : 0;
  let talents = sanitizeTalents(raw.talents);
  if (talentPointsSpent(talents) > talentPointsForLevel(p.level)) talents = {}; // corrupt: refund everything
  setTalents(p, talents);
  const clampStat = (v: unknown, max: number, fallback: number) => (isNum(v) ? Math.max(0, Math.min(max, v)) : fallback);
  p.dead = raw.dead === true;
  p.hp = p.dead ? 0 : clampStat(raw.hp, p.eff.maxHp, p.eff.maxHp);
  if (p.hp <= 0 && !p.dead) p.hp = 1;
  p.hunger = clampStat(raw.hunger, p.eff.maxHunger, p.eff.maxHunger);
  p.stamina = clampStat(raw.stamina, p.eff.maxStamina, p.eff.maxStamina);
  p.inv = sanitizeSlots(raw.inv, INV_SIZE);
  p.sel = isInt(raw.sel) && raw.sel >= 0 && raw.sel < HOTBAR_SIZE ? raw.sel : 0;
  p.equip = sanitizeEquip(raw.equip);
  refreshGear(p);
  loadSkills(p, raw.skills, raw.skillBar);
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
    innate: p.innate,
    goal: p.goal,
    goalKills: p.goalKills,
    equip: p.equip,
    kit: p.kit,
    skills: p.skills,
    skillBar: p.skillBar,
  };
}

export function heldItem(p: Player): ItemId | null {
  return p.inv[p.sel]?.item ?? null;
}

/** Upgrade level of the held item (0 for bare hands or a plain item; shared/shop.ts). */
export function heldLevel(p: Player): number {
  return slotLevel(p.inv[p.sel]);
}

export function talentPoints(p: Player): number {
  return Math.max(0, talentPointsForLevel(p.level) - talentPointsSpent(p.talents));
}

export function publicState(p: Player, townName: string | null): PlayerState {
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
  };
}

export function selfState(p: Player, base: { coreId: string | null; coreLevel: number; townId: string | null; goalProgress: number }): SelfState {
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
    talentPoints: talentPoints(p),
    coreId: base.coreId,
    coreLevel: base.coreLevel,
    townId: base.townId,
    goal: p.goal,
    goalProgress: base.goalProgress,
    innate: p.innate,
    equip: p.equip,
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

export function updateVitals(game: Game, dt: number): void {
  const now = game.world.simTime;
  // Every player in the game, dungeons included (hunger, regen and stamina keep running down there).
  for (const p of game.allPlayers()) {
    if (p.dead) continue;
    const eff = p.eff;
    p.hunger = Math.max(0, p.hunger - (eff.maxHunger / HUNGER_EMPTY_SEC) * eff.hungerMult * dt);
    if (p.hunger <= 0) {
      damagePlayer(game, p, eff.maxHp * STARVE_FRACTION_PER_SEC * dt, { fx: false, by: 'hunger' });
      if (p.dead) continue;
    }
    if (p.hunger > eff.maxHunger * REGEN_MIN_HUNGER && now - p.lastDamageSim >= REGEN_DELAY_SEC) {
      p.hp = Math.min(eff.maxHp, p.hp + eff.maxHp * REGEN_FRACTION_PER_SEC * eff.regenMult * dt);
    }
    // Slow on purpose (empty to full in STAMINA_FULL_REGEN_SEC): eating or drinking is the quick way back.
    if (now - p.lastHitSim >= STAMINA_REGEN_DELAY_SEC) p.stamina = Math.min(eff.maxStamina, p.stamina + staminaRegenPerSec(eff) * dt);
  }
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
    moved <= PLAYER_SPEED * elapsed * 1.25 + 0.25 &&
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

export function handleHit(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || typeof m.id !== 'string') return;
  const now = performance.now();
  const held = heldItem(p);
  const weapon = weaponStats(held);
  if (now - p.lastHitAt < weapon.cooldown * p.eff.cooldownMult * 1000 - HIT_TOLERANCE_MS) return;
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
    let power = gatherPowerWith(held, node.kind, p.eff, heldLevel(p));
    if (power <= 0) {
      // Trees and rocks need their tool (NodeDef.tool): bare hands and weapons do nothing.
      hitToast(game, s, p, now, needToolText(p, node.kind));
      return;
    }
    if (!spendStamina(game, s, p, now)) return;
    p.a = Math.atan2(cy - p.y, cx - p.x);
    if (game.fogged(p)) {
      // Night fog: FOG_GATHER_MULT of the power on average (rounded at random, so nodes keep whole hp).
      const f = power * FOG_GATHER_MULT;
      power = Math.floor(f) + (Math.random() < f - Math.floor(f) ? 1 : 0);
      if (power <= 0) {
        game.send(s, { t: 'fx', kind: 'text', x: cx, y: cy, text: '🌫️ trượt' });
        return;
      }
    }
    const dmg = Math.min(power, node.hp);
    const parts: string[] = [];
    let units = 0;
    let overflow = false;
    for (const drop of def.drops) {
      const qty = Math.floor(dmg * drop.perPower);
      if (qty <= 0) continue;
      const got = qty - addItem(p.inv, drop.item, qty);
      if (got > 0) parts.push(`+${got} ${ITEMS[drop.item].icon}`);
      if (got < qty) overflow = true;
      units += got;
    }
    const xp = units * XP_REWARDS.gatherPerUnit;
    if (xp > 0) parts.push(`· +${xp} XP`);
    if (parts.length) game.send(s, { t: 'fx', kind: 'text', x: cx, y: cy, text: parts.join(' ') });
    if (overflow) game.toast(s, 'Túi đồ đã đầy', 'error');
    node.hp -= dmg;
    if (node.hp <= 0) {
      world.removeNode(node);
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
    // weaponStats: reach (spear 2.4) or bow range, stamina per hit (guardian sword 2), crit, knockback.
    if (dist > weapon.range + monsterRadius(mon.kind)) return;
    const ranged = weapon.ranged;
    if (ranged) {
      // Bow: long range and over fences, one arrow per shot; the damage lands when the arrow arrives.
      if (countItem(p.inv, ranged.ammo) <= 0) {
        hitToast(game, s, p, now, `Hết ${ITEMS[ranged.ammo].name.toLowerCase()}: chế tạo thêm (C)`);
        return;
      }
      if (!spendStamina(game, s, p, now, weapon.stamina)) return;
      removeItem(p.inv, ranged.ammo, 1);
      p.a = Math.atan2(mon.y - p.y, mon.x - p.x);
      const hit = playerHit(game, p);
      fireArrow(game, p, mon, hit.amount, hit.crit, ranged.speed, ranged.range);
      return;
    }
    if (!inDungeon && fenceSeparates(world.byType('core'), p.x, p.y, mon.x, mon.y)) {
      hitToast(game, s, p, now, 'Không đánh xuyên hàng rào được: dùng cung 🏹 (ban ngày có thể ra ngoài rào để chém)');
      return;
    }
    if (!spendStamina(game, s, p, now, weapon.stamina)) return;
    p.a = Math.atan2(mon.y - p.y, mon.x - p.x);
    meleeHit(game, s, p, mon, 1);
  }
}

/**
 * A melee hit (normal or skill) of `p` on `mon`: damage through playerHit (crit fx), then the held weapon's
 * knockback (spear) if the monster lives and is not a boss. Range, fence and stamina are the caller's checks.
 */
export function meleeHit(game: Game, s: Session | null, p: Player, mon: Monster, skillMult: number): void {
  const hit = playerHit(game, p, skillMult);
  damageMonster(game, mon, hit.amount, { player: p, session: s }, true, hit.crit);
  const kb = weaponStats(heldItem(p)).knockback;
  if (kb > 0 && mon.hp > 0 && !isBossKind(mon.kind)) {
    const d = Math.hypot(mon.x - p.x, mon.y - p.y);
    const ux = d > 1e-6 ? (mon.x - p.x) / d : Math.cos(p.a);
    const uy = d > 1e-6 ? (mon.y - p.y) / d : Math.sin(p.a);
    game.mobs.knockback(mon, ux, uy, kb);
  }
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
  // No station in a dungeon (the fence / station checks are open-world positions).
  if (recipe.station && p.dungeon) {
    game.toast(s, `Không có ${STATION_NAMES[recipe.station]} trong hầm ngục`, 'error');
    return;
  }
  // Inside the fence of your own (or a town member's) house every station counts as present.
  if (recipe.station && !nearStation(game.world, p, recipe.station) && !game.houses.insideHomeFence(p)) {
    game.toast(s, `Cần đứng gần ${STATION_NAMES[recipe.station]}`, 'error');
    return;
  }
  if (!canAfford(p.inv, recipe.cost)) {
    game.toast(s, 'Thiếu nguyên liệu', 'error');
    return;
  }
  // Simulate on a copy: paying the cost may free the slot the output needs.
  const next = cloneInventory(p.inv);
  removeCost(next, recipe.cost);
  if (addItem(next, recipe.out, recipe.qty) > 0) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  p.inv.splice(0, p.inv.length, ...next);
  const name = ITEMS[recipe.out].name;
  game.toast(s, recipe.qty > 1 ? `Đã chế tạo: ${name} ×${recipe.qty}` : `Đã chế tạo: ${name}`);
  game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `+${XP_REWARDS.craft} XP` });
  giveXp(game, p, XP_REWARDS.craft);
  game.story.onCraft(p, recipe.out);
}

export function handleSelect(p: Player, m: Msg): void {
  if (isInt(m.slot) && m.slot >= 0 && m.slot < HOTBAR_SIZE) p.sel = m.slot;
}

export function handleUse(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isInt(m.slot) || m.slot < 0 || m.slot >= INV_SIZE || p.dead) return;
  const slot = p.inv[m.slot];
  if (!slot) return;
  const def = ITEMS[slot.item];
  if (!def.food && !def.heal && !def.stamina) {
    game.toast(s, 'Không thể dùng vật phẩm này', 'error');
    return;
  }
  const hunger = def.food ? Math.min(def.food, p.eff.maxHunger - p.hunger) : 0;
  const heal = def.heal ? Math.min(def.heal, p.eff.maxHp - p.hp) : 0;
  const stamina = def.stamina ? Math.min(def.stamina, p.eff.maxStamina - p.stamina) : 0;
  // Refused only when nothing would change (e.g. full hunger but low stamina still eats).
  if (hunger <= 0.01 && heal <= 0.01 && stamina <= 0.01) {
    game.toast(s, def.kind === 'medical' ? 'Máu đã đầy' : def.food ? 'Bạn đã no rồi' : 'Thể lực đã đầy', 'error');
    return;
  }
  p.hunger += Math.max(0, hunger);
  p.hp += Math.max(0, heal);
  p.stamina += Math.max(0, stamina);
  slot.qty -= 1;
  if (slot.qty <= 0) p.inv[m.slot] = null;
  if (heal >= 1) game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(heal) }, zoneOf(p));
  if (stamina >= 1) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `⚡ +${Math.round(stamina)} thể lực` });
}

/** Drink at a lake or river (C2S drink): stamina back to the max, at most once per DRINK_COOLDOWN_SEC. */
export function handleDrink(game: Game, s: Session, p: Player): void {
  if (p.dead) return;
  const now = performance.now();
  if (now - p.lastDrinkAt < DRINK_COOLDOWN_SEC * 1000) return;
  p.lastDrinkAt = now; // also paces the error toast
  if (!nearWater(game.mapOf(p), p.x, p.y, DRINK_RANGE)) {
    game.toast(s, 'Không có nước ở gần: đứng sát bờ sông, hồ để uống', 'error');
    return;
  }
  const gain = Math.max(0, p.eff.maxStamina - p.stamina);
  p.stamina = p.eff.maxStamina;
  game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: gain >= 1 ? `💧 +${Math.round(gain)} thể lực` : '💧 Thể lực đã đầy' });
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

/** Respawn always happens at the player's own house (out of a dungeon too: then the client gets a new `welcome`). */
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
  p.lastDamageSim = world.simTime;
  p.lastPosAt = performance.now();
  if (fromDungeon) game.sendWelcome(s, p);
  else game.send(s, { t: 'correct', x: p.x, y: p.y });
  log(`${p.name} respawned at home${fromDungeon ? ' (died in a dungeon)' : ''}`);
}
