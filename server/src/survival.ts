/**
 * Player survival (sinh tồn, 2026-12-18; every rule and number in shared/survival.ts): thirst, fatigue and sleep
 * (night skip), body temperature and wetness, illness and infection, food spoilage, fishing, blueprints, journal
 * pages. The server is authoritative; SelfState carries the values and the derived conditions (cond).
 *
 * Choices made here (not in the contract):
 * - A fire building (BuildingDef.fire) warms and dries whether it has fuel or not.
 * - Weather / illness hp losses never go below their floors and do not count as being hit (no wake-up, no regen
 *   delay); only thirst at 0 can kill (like starvation).
 * - Heatstroke loses hp at FREEZE_DAMAGE_FRAC (the contract gives only its floor).
 * - Natural hp regen stops while infected, or sick / freezing / heatstroke above their floors (else regen cancels them).
 * - Bed sleep at night does not end at full rest: the sleeper stays asleep until dawn, so the night skip can happen.
 * - Spoilage runs on online players' bags and every house storage; offline bags do not spoil.
 */
import {
  BLUEPRINTS,
  BODY_COLD,
  BODY_FREEZING,
  BODY_HEATSTROKE,
  BODY_HOT,
  BODY_NORMAL,
  BODY_DRIFT,
  BUILDINGS,
  CAMPFIRE_RANGE,
  COLD_STAMINA_REGEN,
  DRY_IN_FENCE_PER_SEC,
  DRY_NEAR_FIRE_PER_SEC,
  DRY_PER_SEC,
  FISH_CATCH,
  FISH_MAX_SEC,
  FISH_MIN_SEC,
  FISH_RANGE,
  FREEZE_DAMAGE_FRAC,
  FREEZE_HP_FLOOR,
  HEAT_HP_FLOOR,
  HOT_THIRST,
  HOUSE_ROOF_RANGE,
  INFECT_CHANCE,
  INFECT_DAMAGE_FRAC,
  INFECT_HP_FLOOR,
  INFECT_SEC,
  INTERACT_RANGE,
  ITEMS,
  JOURNAL_INTRO,
  REST_EMPTY_SEC,
  REST_EXHAUSTED,
  REST_MAX,
  REST_TIRED,
  SICK_DAMAGE_FRAC,
  SICK_DRAIN,
  SICK_HP_FLOOR,
  SICK_SEC,
  SLEEP_FULL_SEC,
  SLEEP_MONSTER_RANGE,
  SLEEP_REGEN_MULT,
  SLEEP_TIME_MULT,
  SPOIL_CHECK_SEC,
  STARTER_BLUEPRINTS,
  STORY,
  TIRED_STAMINA_REGEN,
  Terrain,
  THIRST_DAMAGE_FRAC,
  THIRST_EMPTY_SEC,
  WELL_FED_REGEN,
  WELL_FED_STAMINA,
  WEATHERS,
  WET_MAX,
  XP_REWARDS,
  addItem,
  blueprintOfItem,
  bodyTarget,
  darkness,
  envTemp,
  feelsLike,
  hasStatus,
  HOME_SLEEP_RANGE,
  insideAnyClaim,
  isNight,
  isSeaWater,
  spoilChance,
  vitalMax,
  type BlueprintId,
  type CollisionWorld,
  type ItemId,
  type Slot,
  type SurvivalCond,
  type WeatherKind,
} from '../../shared/index';
import { pushContainer } from './chests';
import { damagePlayer } from './combat';
import { feelsWithColdResist, illnessChance } from './talentHooks';
import type { Game, Session } from './game';
import { log } from './log';
import { behaviorOf } from './monsterai';
import { zoneOf, type Player } from './players';
import { applyStatus } from './status';
import { round1, round2 } from './util';
import { giveXp } from './xp';

/** Random source of every survival roll (illness, infection, spoilage, fishing); tests replace it. */
let rng: () => number = Math.random;
export function setSurvivalRandom(fn: (() => number) | null): void {
  rng = fn ?? Math.random;
}
export function survivalRandom(): number {
  return rng();
}

/** Moving more than this from where the player lay down / cast wakes them / cancels fishing. */
const STILL_TOLERANCE = 0.3;
/** Sleeping at least this long counts for the story goal "Giấc ngủ" (or until rested). */
const SLEEP_STORY_SEC = 5;
/** Hp loss rate of heatstroke (the contract only gives the floor). */
const HEAT_DAMAGE_FRAC = FREEZE_DAMAGE_FRAC;
const HEAT_STAMINA_REGEN = 0.5;
const SICK_STAMINA_REGEN = 0.5;

/** Survival state of a player (Player.surv). */
export interface SurvState {
  thirst: number;
  rest: number;
  temp: number;
  wet: number;
  /** Runtime: felt temperature, conditions, and the multipliers updateVitals applies. */
  feels: number;
  cond: SurvivalCond[];
  regenMult: number;
  staminaMult: number;
  noRegen: boolean;
  /** Runtime: max thirst seen last tick (a level-up raises thirst by as much, like hunger). */
  maxThirst: number;
  blueprints: BlueprintId[];
  /** Journal page ids unlocked ('intro', story goal ids). */
  journal: string[];
  /** Got the survival starter kit (bottles, water, berries, the intro page). Saved. */
  kit2: boolean;
  sleeping?: { kind: 'bed' | 'tent'; since: number; x: number; y: number };
  fishing?: { until: number; since: number; x: number; y: number; sel: number; item: ItemId };
}

export function newSurvState(level = 1): SurvState {
  const max = vitalMax(level);
  return {
    thirst: max,
    rest: REST_MAX,
    temp: BODY_NORMAL,
    wet: 0,
    feels: 22,
    cond: [],
    regenMult: 1,
    staminaMult: 1,
    noRegen: false,
    maxThirst: max,
    blueprints: [...STARTER_BLUEPRINTS],
    journal: [],
    kit2: false,
  };
}

const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

/** Saved part of SurvState (PlayerSave.surv). */
export interface SurvSave {
  thirst?: number;
  rest?: number;
  temp?: number;
  wet?: number;
  blueprints?: string[];
  journal?: string[];
  kit2?: boolean;
}

export function survToSave(s: SurvState): SurvSave {
  return { thirst: round2(s.thirst), rest: round2(s.rest), temp: round2(s.temp), wet: round2(s.wet), blueprints: s.blueprints, journal: s.journal, kit2: s.kit2 };
}

/** Survival state from a save (missing = defaults: full thirst, rested, normal temperature, dry, starter blueprints). */
export function survFromSave(raw: unknown, level: number): SurvState {
  const s = newSurvState(level);
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as SurvSave;
  s.thirst = num(r.thirst, 0, s.maxThirst, s.maxThirst);
  s.rest = num(r.rest, 0, REST_MAX, REST_MAX);
  s.temp = num(r.temp, 30, 44, BODY_NORMAL);
  s.wet = num(r.wet, 0, WET_MAX, 0);
  if (Array.isArray(r.blueprints)) for (const id of r.blueprints) if (typeof id === 'string' && id in BLUEPRINTS && !s.blueprints.includes(id as BlueprintId)) s.blueprints.push(id as BlueprintId);
  if (Array.isArray(r.journal)) s.journal = [...new Set(r.journal.filter((j): j is string => typeof j === 'string' && (j === 'intro' || STORY.some((g) => g.id === j))))];
  s.kit2 = r.kit2 === true;
  return s;
}

// ---------------------------------------------------------------- blueprints, journal

export function knowsBlueprint(p: Player, id: BlueprintId): boolean {
  return p.surv.blueprints.includes(id);
}

/** Learns a blueprint; false when already known. */
export function learnBlueprint(p: Player, id: BlueprintId): boolean {
  if (knowsBlueprint(p, id)) return false;
  p.surv.blueprints.push(id);
  return true;
}

/** Unlocks journal page `id` and shows it as a banner (once). */
export function unlockJournal(game: Game, p: Player, id: string, text: string, title = '📖 Nhật ký'): boolean {
  if (p.surv.journal.includes(id)) return false;
  p.surv.journal.push(id);
  const s = game.sessionOf(p.key);
  if (s) game.banner(s, 'info', title, text);
  return true;
}

/** The survival starter kit, once per character: 2 empty bottles, 2 bottles of water, 4 berries, the intro page. */
export const SURVIVAL_KIT: { item: ItemId; qty: number }[] = [
  { item: 'empty_bottle', qty: 2 },
  { item: 'water', qty: 2 },
  { item: 'berries', qty: 4 },
];

/** Gives the survival kit if not given yet (all or nothing: a full bag waits for the next entry). Returns 'given' | 'full' | 'had'. */
export function giveSurvivalKit(game: Game, p: Player): 'given' | 'full' | 'had' {
  if (p.surv.kit2) return 'had';
  const next = p.inv.map((sl) => (sl ? { ...sl } : null));
  for (const k of SURVIVAL_KIT) if (addItem(next, k.item, k.qty) > 0) return 'full';
  p.inv.splice(0, p.inv.length, ...next);
  p.surv.kit2 = true;
  unlockJournal(game, p, 'intro', JOURNAL_INTRO);
  return 'given';
}

// ---------------------------------------------------------------- environment

/** Every house core within `range` of the position (roof shelter). */
function nearHouse(game: Game, x: number, y: number, range: number): boolean {
  for (const b of game.world.byType('core')) if (Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y) <= range) return true;
  return false;
}

/**
 * Indoors (build mode 2026-12-18): on a Floor tile of an atlas building, or on a built wooden floor (floor_wood).
 * Shelter from the rain; counts as "in the fence" for warmth and drying.
 */
export function indoors(game: Game, x: number, y: number): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (!game.world.inBounds(tx, ty)) return false;
  if (game.world.terrainAt(tx, ty) === Terrain.Floor) return true;
  return game.world.buildingObjAt(tx, ty)?.type === 'floor_wood';
}

/** A fire building (BuildingDef.fire: campfire, boiling pot) within CAMPFIRE_RANGE. */
export function nearFire(game: Game, x: number, y: number): boolean {
  for (const b of game.world.buildingsNear(x, y, CAMPFIRE_RANGE + 1)) {
    if (BUILDINGS[b.type]?.fire && Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y) <= CAMPFIRE_RANGE) return true;
  }
  return false;
}

/** Worn clothing (gear part cloak): warmth and the rain factor. */
function clothing(p: Player): { warmth: number; rain: number } {
  const c = p.equip.cloak ? ITEMS[p.equip.cloak.item] : undefined;
  return { warmth: c?.warmth ?? 0, rain: c?.rain ?? 1 };
}

/** The weather a player is in (dungeons: none). */
export function weatherOf(game: Game, p: Player): WeatherKind {
  return p.dungeon ? 'clear' : game.weather.kind;
}

/** Environment temperature right now in the open world (TimeState.env). */
export function worldEnv(game: Game): number {
  return envTemp(darkness(game.world.t, game.dayFraction), game.weather.kind);
}

/** Water tiles within `range`: any fresh one (not sea), any sea one. */
export function waterNear(map: CollisionWorld, x: number, y: number, range: number): { fresh: boolean; sea: boolean } {
  const out = { fresh: false, sea: false };
  const x0 = Math.max(0, Math.floor(x - range));
  const x1 = Math.min(map.w - 1, Math.floor(x + range));
  const y0 = Math.max(0, Math.floor(y - range));
  const y1 = Math.min(map.h - 1, Math.floor(y + range));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (map.terrainAt(tx, ty) !== Terrain.Water) continue;
      const dx = Math.max(tx - x, 0, x - (tx + 1));
      const dy = Math.max(ty - y, 0, y - (ty + 1));
      if (dx * dx + dy * dy > range * range) continue;
      if (isSeaWater(tx, ty, map.w, map.h)) out.sea = true;
      else out.fresh = true;
    }
  }
  return out;
}

/** Makes the player sick (SICK_SEC) with chance `chance`. Returns true if it happened. */
export function rollSick(game: Game, p: Player, chance: number): boolean {
  // Round B: immune talent (talentHooks illnessChance).
  if (!(chance > 0) || rng() >= illnessChance(p, chance)) return false;
  applyStatus(game, { kind: 'player', p }, 'sick', SICK_SEC, 1, '');
  const s = game.sessionOf(p.key);
  if (s) game.toast(s, '🤢 Bạn bị đau bụng: uống Thuốc thảo dược để khỏi', 'error');
  return true;
}

/**
 * A monster's bleed just landed on player `p` (status.ts applyStatus): INFECT_CHANCE to infect, unless 'clean'
 * (antiseptic). Returns true if infected.
 */
export function maybeInfect(game: Game, p: Player): boolean {
  const now = game.world.simTime;
  if (p.dead || hasStatus(p.status, 'clean', now) || rng() >= illnessChance(p, INFECT_CHANCE)) return false;
  applyStatus(game, { kind: 'player', p }, 'infected', INFECT_SEC, 1, '');
  const s = game.sessionOf(p.key);
  if (s) game.toast(s, '🦠 Vết thương bị nhiễm trùng: không hồi máu được. Dùng Thuốc sát trùng', 'error');
  return true;
}

/** Hp loss that stops at `floor` × max hp and never kills nor counts as a hit. */
function drainTo(p: Player, perSec: number, floor: number, dt: number): void {
  const min = p.eff.maxHp * floor;
  if (p.hp <= min) return;
  p.hp = Math.max(min, p.hp - p.eff.maxHp * perSec * dt);
}

// ---------------------------------------------------------------- sleep

/** Is a live, non-passive monster within SLEEP_MONSTER_RANGE of the player (open world)? */
function monsterNear(game: Game, p: Player): boolean {
  if (p.dungeon) return true;
  for (const m of game.monsters.values()) {
    if (m.hp <= 0 || behaviorOf(m.kind) === 'passive') continue;
    if (Math.hypot(m.x - p.x, m.y - p.y) <= SLEEP_MONSTER_RANGE) return true;
  }
  return false;
}

/**
 * Starts sleeping ('bed': the caller checked the place: house or bed; 'tent': checked here too by handleSleep).
 * Common checks: alive, open world, awake, no monster near, tired enough (always allowed in bed at night).
 * Exported for structures.ts (C2S struct op 'sleep' on a bed). Returns true when asleep.
 */
export function startSleep(game: Game, s: Session | null, p: Player, kind: 'bed' | 'tent'): boolean {
  const say = (t: string) => s && game.toast(s, t, 'error');
  if (p.dead) return false;
  if (p.dungeon) {
    say('Không ngủ được trong hầm ngục');
    return false;
  }
  if (p.surv.sleeping) return true;
  if (monsterNear(game, p)) {
    say('Có quái ở gần, không ngủ được');
    return false;
  }
  const night = isNight(game.world.t, game.dayFraction);
  if (p.surv.rest >= REST_MAX - 0.5 && !(kind === 'bed' && night)) {
    say('Bạn chưa buồn ngủ');
    return false;
  }
  p.surv.fishing = undefined;
  p.surv.sleeping = { kind, since: game.world.simTime, x: p.x, y: p.y };
  if (s) game.toast(s, kind === 'tent' ? '⛺ Bạn ngủ trong lều. Di chuyển để thức dậy' : '🛏️ Bạn đi ngủ. Di chuyển để thức dậy');
  return true;
}

/** Ends sleep; the story counts it after SLEEP_STORY_SEC or when rested. `why` = toast. */
export function wake(game: Game, p: Player, why?: string): void {
  const sl = p.surv.sleeping;
  if (!sl) return;
  p.surv.sleeping = undefined;
  const slept = game.world.simTime - sl.since;
  const s = game.sessionOf(p.key);
  if (s && why) game.toast(s, why, 'info');
  if (slept >= SLEEP_STORY_SEC || p.surv.rest >= REST_MAX - 0.5) game.story.onSleep(p);
}

/** Within HOME_SLEEP_RANGE of the own core, or INTERACT_RANGE of one of the own beds (anywhere). */
function bedSpot(game: Game, p: Player): boolean {
  const own = game.world.coreOf(p.key);
  if (own && Math.hypot(own.x + 0.5 - p.x, own.y + 0.5 - p.y) <= HOME_SLEEP_RANGE) return true;
  for (const b of game.world.byType('bed')) {
    if (b.ownerKey === p.key && Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) <= INTERACT_RANGE) return true;
  }
  return false;
}

function hasTent(p: Player): boolean {
  return p.inv.some((sl) => !!sl && !!ITEMS[sl.item].tent);
}

/** C2S sleep: a bed spot first, else a tent outside every claim by day. */
export function handleSleep(game: Game, s: Session, p: Player): void {
  if (p.dead || p.surv.sleeping) return;
  if (p.dungeon) {
    game.toast(s, 'Không ngủ được trong hầm ngục', 'error');
    return;
  }
  if (bedSpot(game, p)) {
    startSleep(game, s, p, 'bed');
    return;
  }
  if (!hasTent(p)) {
    game.toast(s, 'Ngủ gần Lõi nhà hoặc giường của mình, hoặc mang theo Lều ⛺', 'error');
    return;
  }
  tentSleep(game, s, p);
}

/** Sleep in a tent (C2S sleep, or using the tent item): outside every claim, not at night. */
export function tentSleep(game: Game, s: Session, p: Player): void {
  if (insideAnyClaim(game.world.byType('core'), p.x, p.y)) {
    game.toast(s, 'Trong đất nhà thì ngủ gần Lõi nhà hoặc giường', 'error');
    return;
  }
  if (isNight(game.world.t, game.dayFraction)) {
    game.toast(s, 'Ban đêm không dựng lều ngoài hoang dã được: về nhà mà ngủ', 'error');
    return;
  }
  startSleep(game, s, p, 'tent');
}

export function handleWake(game: Game, p: Player): void {
  wake(game, p, '☀️ Bạn đã thức dậy');
}

/** Night skip: at night, not a Blood Moon, every open-world player (at least one) asleep. */
export function nightSkipActive(game: Game): boolean {
  if (!isNight(game.world.t, game.dayFraction) || game.blood.isBloodDay(game.world.day)) return false;
  const list = game.worldPlayers();
  return list.length > 0 && list.every((p) => !!p.surv.sleeping);
}

/** Clock speed of the world (day / night position): SLEEP_TIME_MULT while the night skip is on. */
export function clockMult(game: Game): number {
  return nightSkipActive(game) ? SLEEP_TIME_MULT : 1;
}

// ---------------------------------------------------------------- fishing

/** C2S fish: holding a rod near fresh water, awake, in the open world. */
export function handleFish(game: Game, s: Session, p: Player): void {
  if (p.dead || p.dungeon) return;
  const held = p.inv[p.sel];
  if (!held || !ITEMS[held.item].rod) {
    game.toast(s, 'Cần cầm Cần câu 🎣 để câu cá', 'error');
    return;
  }
  if (p.surv.sleeping) return;
  if (p.surv.fishing) return;
  const w = waterNear(game.world, p.x, p.y, FISH_RANGE);
  if (!w.fresh) {
    game.toast(s, w.sea ? 'Biển không câu được: tìm hồ, sông' : 'Đứng sát hồ, sông để câu cá', 'error');
    return;
  }
  const now = game.world.simTime;
  // Round B: fisher talent shortens the wait (eff.fishTimeMult).
  p.surv.fishing = { until: now + (FISH_MIN_SEC + rng() * (FISH_MAX_SEC - FISH_MIN_SEC)) * p.eff.fishTimeMult, since: now, x: p.x, y: p.y, sel: p.sel, item: held.item };
  game.toast(s, '🎣 Đang câu... đứng yên chờ cá cắn câu');
}

/** Cancels fishing (moved, hit, swapped). */
export function stopFishing(game: Game, p: Player, why?: string): void {
  if (!p.surv.fishing) return;
  p.surv.fishing = undefined;
  const s = game.sessionOf(p.key);
  if (s && why) game.toast(s, why, 'error');
}

function rollCatch(): { item: ItemId; qty: number } {
  const total = FISH_CATCH.reduce((a, c) => a + c.w, 0);
  let x = rng() * total;
  for (const c of FISH_CATCH) {
    x -= c.w;
    if (x < 0) return c;
  }
  return FISH_CATCH[0];
}

function tickFishing(game: Game, p: Player): void {
  const f = p.surv.fishing;
  if (!f) return;
  const held = p.inv[p.sel];
  if (p.sel !== f.sel || !held || held.item !== f.item) return stopFishing(game, p, 'Đã thôi câu cá');
  if (Math.hypot(p.x - f.x, p.y - f.y) > STILL_TOLERANCE) return stopFishing(game, p, 'Di chuyển làm cá sợ chạy mất');
  if (p.lastCombatSim > f.since) return stopFishing(game, p, 'Đang đánh nhau, không câu được');
  if (game.world.simTime < f.until) return;
  p.surv.fishing = undefined;
  const c = rollCatch();
  const got = c.qty - addItem(p.inv, c.item, c.qty);
  const s = game.sessionOf(p.key);
  if (s) {
    if (got > 0) {
      game.toast(s, `🎣 Câu được ${ITEMS[c.item].icon} ${ITEMS[c.item].name}${got > 1 ? ` ×${got}` : ''}`);
      game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `+${got} ${ITEMS[c.item].icon}` });
    } else game.toast(s, 'Túi đồ đã đầy: con cá sổng mất', 'error');
  }
  if (got > 0) giveXp(game, p, got * XP_REWARDS.gatherPerUnit * 2);
  game.story.check(p);
}

// ---------------------------------------------------------------- per tick

/**
 * Survival part of the vitals tick for one live player (called from updateVitals before hunger / regen): thirst,
 * rest, wetness, temperature and their effects, sleep and fishing, and the multipliers updateVitals applies
 * (p.surv.regenMult, staminaMult, noRegen). Players in a dungeon: no weather, they dry, the body goes back to normal.
 */
export function tickSurvival(game: Game, p: Player, dt: number): void {
  const sv = p.surv;
  const now = game.world.simTime;
  const inDungeon = !!p.dungeon;
  const max = vitalMax(p.level);
  if (max > sv.maxThirst) sv.thirst += max - sv.maxThirst;
  sv.maxThirst = max;
  sv.thirst = Math.min(sv.thirst, max);

  // Sleep: woken by moving, fighting, a monster near, rested (bed at night: at dawn).
  const sl = sv.sleeping;
  if (sl) {
    const night = isNight(game.world.t, game.dayFraction);
    if (inDungeon) wake(game, p);
    else if (Math.hypot(p.x - sl.x, p.y - sl.y) > STILL_TOLERANCE) wake(game, p, 'Bạn đã thức dậy');
    else if (p.lastCombatSim > sl.since) wake(game, p, '⚠ Bị tấn công, bạn bừng tỉnh!');
    else if (monsterNear(game, p)) wake(game, p, '⚠ Có quái lại gần, bạn bừng tỉnh!');
    else if (sv.rest >= REST_MAX && !(sl.kind === 'bed' && night)) wake(game, p, '☀️ Bạn đã ngủ đủ giấc');
    else if (sl.kind === 'tent' && night) wake(game, p, '🌙 Trời tối: ngủ ngoài hoang dã quá nguy hiểm');
  }
  tickFishing(game, p);

  const sleeping = sv.sleeping;
  const sick = hasStatus(p.status, 'sick', now);
  const infected = hasStatus(p.status, 'infected', now);
  const wellFed = hasStatus(p.status, 'well_fed', now);
  const weather = WEATHERS[weatherOf(game, p)];

  // Thirst.
  const hot = sv.temp > BODY_HOT;
  const drain = (max / THIRST_EMPTY_SEC) * weather.thirst * (hot ? HOT_THIRST : 1) * (sick ? SICK_DRAIN : 1) * p.eff.thirstMult; // camel talent
  sv.thirst = Math.max(0, sv.thirst - drain * dt);
  if (sv.thirst <= 0) {
    damagePlayer(game, p, p.eff.maxHp * THIRST_DAMAGE_FRAC * dt, { fx: false, by: 'thirst' });
    if (p.dead) return;
  }

  // Rest.
  if (sleeping) sv.rest = Math.min(REST_MAX, sv.rest + (REST_MAX / (sleeping.kind === 'tent' ? SLEEP_FULL_SEC.TENT : SLEEP_FULL_SEC.BED)) * dt);
  else sv.rest = Math.max(0, sv.rest - (REST_MAX / REST_EMPTY_SEC) * p.eff.fatigueMult * dt); // night_owl talent

  // Shelter (indoors: Floor tile or wooden floor; the core's roof; a tent), fire; wetness; felt and body temperature.
  const inside = !inDungeon && indoors(game, p.x, p.y);
  const inFence = inside; // feelsLike / drying: "in the fence" = indoors since build mode 2026-12-18
  const fire = !inDungeon && nearFire(game, p.x, p.y);
  const sheltered = !inDungeon && (sleeping?.kind === 'tent' || inside || nearHouse(game, p.x, p.y, HOUSE_ROOF_RANGE));
  const cloth = clothing(p);
  if (!inDungeon && weather.wetPerSec > 0 && !sheltered) sv.wet = Math.min(WET_MAX, sv.wet + weather.wetPerSec * cloth.rain * p.eff.wetMult * dt); // waterproof talent
  else sv.wet = Math.max(0, sv.wet - (fire ? DRY_NEAR_FIRE_PER_SEC : inFence ? DRY_IN_FENCE_PER_SEC : DRY_PER_SEC) * dt);
  let target = BODY_NORMAL;
  if (inDungeon) sv.feels = 22;
  else {
    // cold_blood talent: warmer while it feels cold (talentHooks feelsWithColdResist).
    sv.feels = feelsWithColdResist(feelsLike({ env: worldEnv(game), warmth: cloth.warmth, wet: sv.wet, inFence, nearFire: fire }), p.eff);
    target = bodyTarget(sv.feels);
  }
  const step = BODY_DRIFT * dt;
  sv.temp = sv.temp < target ? Math.min(target, sv.temp + step) : Math.max(target, sv.temp - step);

  // Effects.
  let staminaMult = 1;
  let regenMult = 1;
  const cold = sv.temp < BODY_COLD;
  const freezing = sv.temp < BODY_FREEZING;
  const heatstroke = sv.temp > BODY_HEATSTROKE;
  if (cold) staminaMult *= COLD_STAMINA_REGEN;
  if (freezing) drainTo(p, FREEZE_DAMAGE_FRAC, FREEZE_HP_FLOOR, dt);
  if (heatstroke) {
    staminaMult *= HEAT_STAMINA_REGEN;
    drainTo(p, HEAT_DAMAGE_FRAC, HEAT_HP_FLOOR, dt);
  }
  if (sick) {
    staminaMult *= SICK_STAMINA_REGEN;
    drainTo(p, SICK_DAMAGE_FRAC, SICK_HP_FLOOR, dt);
  }
  if (infected) drainTo(p, INFECT_DAMAGE_FRAC, INFECT_HP_FLOOR, dt);
  if (sv.rest < REST_TIRED) staminaMult *= TIRED_STAMINA_REGEN;
  if (wellFed) {
    regenMult *= WELL_FED_REGEN;
    staminaMult *= WELL_FED_STAMINA;
  }
  if (sleeping) regenMult *= SLEEP_REGEN_MULT;
  sv.staminaMult = staminaMult;
  sv.regenMult = regenMult;
  // Infection blocks natural hp regen (contract); so does any condition that is draining hp right now, else the
  // regen (0.5 % / s) would cancel it out.
  sv.noRegen = infected || (sick && p.hp > p.eff.maxHp * SICK_HP_FLOOR) || (freezing && p.hp > p.eff.maxHp * FREEZE_HP_FLOOR) || (heatstroke && p.hp > p.eff.maxHp * HEAT_HP_FLOOR);

  // Conditions (HUD).
  const cond: SurvivalCond[] = [];
  if (sv.thirst <= 0) cond.push('dehydrated');
  else if (sv.thirst < max * 0.25) cond.push('thirsty');
  if (p.hunger <= 0) cond.push('starving');
  else if (p.hunger < p.eff.maxHunger * 0.25) cond.push('hungry');
  if (sv.rest < REST_EXHAUSTED) cond.push('exhausted');
  else if (sv.rest < REST_TIRED) cond.push('tired');
  if (freezing) cond.push('freezing');
  else if (cold) cond.push('cold');
  if (heatstroke) cond.push('heatstroke');
  else if (hot) cond.push('hot');
  if (sv.wet >= 30) cond.push('wet');
  if (sick) cond.push('sick');
  if (infected) cond.push('infected');
  if (wellFed) cond.push('well_fed');
  if (sheltered) cond.push('sheltered');
  if (fire) cond.push('warm_fire');
  sv.cond = cond;
}

/** Exhausted (rest < REST_EXHAUSTED): damage dealt × EXHAUSTED_DAMAGE, moves × EXHAUSTED_MOVE. */
export function exhausted(p: Player): boolean {
  return p.surv.rest < REST_EXHAUSTED;
}

/** Clears runtime sleep / fishing (death, map switch). */
export function clearActivity(p: Player): void {
  p.surv.sleeping = undefined;
  p.surv.fishing = undefined;
}

/** The SelfState survival fields. */
export function survSelfState(p: Player, now: number) {
  const sv = p.surv;
  return {
    thirst: round1(sv.thirst),
    maxThirst: vitalMax(p.level),
    rest: round1(sv.rest),
    temp: round1(sv.temp),
    feels: round1(sv.feels),
    wet: round1(sv.wet),
    cond: sv.cond,
    blueprints: sv.blueprints,
    journal: sv.journal,
    ...(sv.sleeping ? { sleeping: sv.sleeping.kind } : {}),
    ...(sv.fishing ? { fishing: Math.max(0, Math.round((sv.fishing.until - now) * 10) / 10) } : {}),
  };
}

// ---------------------------------------------------------------- spoilage

/** Units out of `n` that spoil with chance `c` each (exact for small stacks, normal approximation for big ones). */
function binomial(n: number, c: number, rand: () => number): number {
  if (c <= 0 || n <= 0) return 0;
  if (c >= 1) return n;
  if (n <= 60) {
    let k = 0;
    for (let i = 0; i < n; i++) if (rand() < c) k++;
    return k;
  }
  const mean = n * c;
  const sd = Math.sqrt(n * c * (1 - c));
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(0, Math.min(n, Math.round(mean + sd * z)));
}

/**
 * One spoilage check (SPOIL_CHECK_SEC) on a list of slots (bag, storage, structure contents), in place: each unit
 * of a perishable item (ItemDef.spoilMin) turns into spoiled_food with spoilChance. Spoiled food goes into the same
 * slots (stacks stay valid); what does not fit is lost. Returns the number of units that spoiled.
 */
export function spoilStacks(slots: (Slot | null)[], rand: () => number = rng): number {
  let total = 0;
  for (let i = 0; i < slots.length; i++) {
    const sl = slots[i];
    if (!sl) continue;
    const min = ITEMS[sl.item]?.spoilMin;
    if (!min) continue;
    const k = binomial(sl.qty, spoilChance(min), rand);
    if (k <= 0) continue;
    sl.qty -= k;
    if (sl.qty <= 0) slots[i] = null;
    total += k;
  }
  if (total > 0) addItem(slots, 'spoiled_food', total);
  return total;
}

/** Seconds since the last spoilage check, per game. */
const spoilAcc = new WeakMap<Game, number>();

/** Spoilage of online bags and house storages, every SPOIL_CHECK_SEC of open-world time. */
export function updateSpoilage(game: Game, dt: number): void {
  const acc = (spoilAcc.get(game) ?? 0) + dt;
  spoilAcc.set(game, acc >= SPOIL_CHECK_SEC ? acc - SPOIL_CHECK_SEC : acc);
  if (acc < SPOIL_CHECK_SEC) return;
  runSpoilCheck(game);
}

/** One spoilage check now (exported for tests). */
export function runSpoilCheck(game: Game): void {
  for (const p of game.allPlayers()) {
    if (p.dead) continue;
    const n = spoilStacks(p.inv);
    if (n > 0) {
      const s = game.sessionOf(p.key);
      if (s) game.toast(s, `🤮 ${n} món ăn trong túi đã ôi thiu`, 'error');
    }
  }
  // House storage and built chests spoil like the bag (only a fridge keeps food fresh, 2026-12-18).
  for (const type of ['core', 'chest'] as const) {
    for (const b of game.world.byType(type)) {
      if (b.slots && spoilStacks(b.slots) > 0) pushContainer(game, b);
    }
  }
}

// ---------------------------------------------------------------- misc helpers for players.ts

/** "📘 Đã học: …" text of a blueprint. */
export function blueprintLabel(id: BlueprintId): string {
  return `📘 ${BLUEPRINTS[id].name}`;
}

/** Learns the blueprint an item teaches (C2S use of a bp_* item). Returns false (item kept) when known. */
export function useBlueprintItem(game: Game, s: Session, p: Player, slotIndex: number): void {
  const sl = p.inv[slotIndex];
  if (!sl) return;
  const id = ITEMS[sl.item].blueprint ?? blueprintOfItem(sl.item);
  if (!id) return;
  if (!learnBlueprint(p, id)) {
    game.toast(s, `Bạn đã biết bản thiết kế ${BLUEPRINTS[id].name} (có thể đem bán hoặc tặng)`, 'error');
    return;
  }
  sl.qty -= 1;
  if (sl.qty <= 0) p.inv[slotIndex] = null;
  game.toast(s, `📘 Đã học: ${BLUEPRINTS[id].name}. ${BLUEPRINTS[id].desc}`);
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.8), text: `📘 ${BLUEPRINTS[id].name}` }, zoneOf(p));
  log(`${p.name} learned blueprint ${id}`);
}
