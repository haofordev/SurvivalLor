/**
 * Network protocol between client and server. This file is the contract: both sides follow it exactly.
 *
 * Auth is REST (JSON), gameplay is one WebSocket at /ws?token=<token> carrying JSON text frames.
 * Entity ids are strings with a type prefix: "p" player, "n" resource node, "b" building, "m" monster.
 * Positions are in tiles (see types.ts).
 *
 * v2 (phase 2) added: XP / levels / talents, chests, cores (nhà chính) with land claims and upgrades,
 * towns, market + trade chat, Blood Moon raids, towers, the world boss and landmarks, banners.
 *
 * v3 (house mode, "kịch bản phim sinh tồn"): players no longer build. The server gives every player a
 * house (the `core` building) with a fence on first entry, far from other houses. Houses have armor
 * (giáp = building hp), 10 levels (bigger fence, more armor, storage, a turret from level 4),
 * reinforcement (gia cố, +max armor for stone) and repair (sửa, wood). Night monsters are stronger
 * every day and hit fences for `day` armor per hit (see house.ts, progression.ts). Days 1–2 punish
 * wandering far from home; monster nests (ổ quái) are landmarks. A story goal chain guides players.
 * Each home site has a resource biome (forest / rocky / meadow), so players trade what they lack.
 * Hidden treasure chests (rương báu) are
 * only revealed to players within TREASURE_SEE_RANGE and take TREASURE_OPEN_SEC to open.
 * Nights are short: one or two raiders per defended house (Blood Moon: three waves) hit its fence up to
 * RAID_HITS_BEFORE_LEAVE times, then leave. Melee never crosses an intact fence, so players go outside
 * to fight, or shoot over the fence with a bow (needs arrows).
 * 2026-12-17 additions (same protocol version, client and server ship together): night fog (inFog, FOG_* in
 * constants.ts: weak outside every fence at night), nests with a daily garrison and a boss (Landmark left /
 * total / lord / rank, monster kind nest_lord, destroyed nests have active false until the next dawn and come
 * back stronger), days 1–2 hunters limited per trip and the safe zone really safe, bow damage 5.
 * Also 2026-12-17 (shop.ts): NPC shop (shopBuy / shopSell; at trader NPCs since 2026-12-18, traders.ts), tool / weapon upgrades
 * (itemUpgrade, Slot.lvl), stacks up to STACK_MAX = 9999. Stamina refills slowly (STAMINA_FULL_REGEN_SEC = 60):
 * eat (ItemDef.stamina), drink a water flask (item 'water', sold in the shop) or drink at water (C2S drink).
 * Also 2026-12-17: smaller fences (CORE_LEVELS claimRadius 3..8, was 4..14), MonsterState.raid (monsters attacking
 * a house, for the client's direction arrows).
 * Also 2026-12-17: max hp / hunger / stamina grow with the level (vitalMax: 10 × level, was 100 for everyone),
 * SelfState.maxHunger; a hit or gather costs 1 stamina (was 5).
 * Also 2026-12-17 (trade.ts): tools / weapons are crafted only while you do not own one (craftOnce; SelfState.stored
 * lists those in your house storage), a player list (C2S / S2C `players`, key P) and direct trade between two
 * players (tradeInvite / tradeAccept / tradeDecline / tradeOffer / tradeReady / tradeCancel; S2C tradeInvite, trade).
 * Also 2026-12-17: AdminCommand resetWorld (a new world from day 1 without restarting the server; accounts kept).
 * Also 2026-12-17 (gear.ts, dungeon.ts): gear in four equipment slots (equip / unequip / gearUpgrade, SelfState.equip,
 * PlayerState.armor), and dungeons: a destroyed nest opens a gate (Landmark kind 'dungeon', S2C landmarkGone when it
 * closes) to a 10-floor dungeon (dungeonEnter / dungeonDown / dungeonLeave). Each map switch is a new `welcome`; a
 * dungeon floor's welcome carries `dungeon` (DungeonView), updated by S2C `dungeon` while on that floor.
 * Also 2026-12-17 (combat.ts, skills.ts; "isometric & combat balance" update): one damage pipeline with critical hits
 * (fx kind 'crit'), weapon stats (reach, knockback, stamina, crit), bow arrows that fly (fx 'arrow', damage lands
 * when the arrow arrives), monster attack wind-up (MonsterState.wind) and enrage (MonsterState.enraged), capped
 * monster scaling, and active skills (C2S skill / skillLearn / skillReset / skillBar; SelfState.skills, skillPoints,
 * skillBar, skillCd; PlayerState.cast / castN; fx 'slash', 'burst', 'summon', 'rock'). Positions in the
 * protocol stay world tiles: the isometric view is client-only.
 * RPG overhaul 2026-12-18 (classes.ts, power.ts, status.ts, rarity.ts; same protocol version, ship together):
 * classes and looks (C2S pathScroll / look, class scrolls via use; SelfState.cls / look / alloc; PlayerState.cls / look),
 * attributes (C2S attrAdd / attrReset), statuses (SelfState.status, PlayerState.st, MonsterState.st), item rarity and
 * affixes (Slot.rar / aff, C2S reforge), monster tiers / mods / level / boss phase / hidden ambushers (MonsterState),
 * class skill trees and a 4th skill slot, new fx kinds. The client computes PowerStats itself with computePower from
 * SelfState (cls, level, alloc, equip, held slot), exactly like the server.
 * Tiered progression 2026-12-18 (tiers.ts, scrolls.ts; round A of "Class, Talent & Skill Progression F → SSS"):
 * SelfState.talents are tiers (TalentTiers), essence / talentBase replace talentPoints, wheel / wheelSeen replace
 * innate (C2S wheelSpin / wheelSeen, S2C wheel); skills are owned levels learned from Skill Scrolls (C2S use on a
 * sk_* item), C2S skillUpgrade / scrollCraft replace skillLearn / skillReset; SelfState.classes + C2S classSwitch
 * (several unlocked classes); AdminCommand grantClass / revokeClass / grantSkill / grantTalent / addEssence /
 * resetWheel / inspect (S2C adminInspect).
 * Awakening round 2026-12-18 (awakening.ts): one class line per character. C2S awaken / evolve replace pathScroll,
 * classSwitch and wheelSpin (the wheel spins inside awaken); SelfState.line / rank / mastery / awakenReady / feats
 * replace classes / pathReady; class scrolls became evolution scrolls (evo_*); AdminCommand grantClass sets the class,
 * revokeClass is gone, setRank / addMastery are new, resetWheel resets the whole awakening. computePower also needs
 * line, rank and mastery (level) from SelfState.
 */
import type { CityDecor, SpotState } from './decor';
import type { LayerId, LayerLink } from './layers';
import type { FactionId, RepSource, TensionView } from './factions';
import type { FallenGodId, FaithView, GodId } from './gods';
import type { SenseView, TrialView } from './trials';
import type { ActView, SelfAct } from './action';
import type { ProtectView } from './protection';
import type { Feats } from './classes';
import type { MinionKind, PassiveMods, SkillFx, SkillId } from './class/types';
import type { VfxShape } from './vfx';
import type { TrialCounts } from './awakening';
import type {
  Attrs,
  BiomeId,
  ClassId,
  Look,
  MonsterMod,
  MonsterTier,
  StatusId,
  BuildingType,
  ChatChannel,
  Cost,
  Equipment,
  GearPart,
  ItemId,
  MonsterKind,
  NodeKind,
  Slot,
  TalentId,
  TalentTiers,
  TreasureTier,
} from './types';
import type { Wardrobe } from './appearance';
import type { SkillRanks } from './skills';
import type { Tier } from './tiers';
import type { SpinStage } from './wheel';
import type { BlueprintId, ProcState, StructOp, SurvivalCond, WeatherKind } from './survival';
import type { EqPart } from './equipment';
import type { HazardKind, ZoneId } from './zones';
import type { PlanId } from './smithing';
import type { FixtureState, NpcLive, SettlementAlert } from './npcAi';
import type { GroundChunk, PerfView, SnapDelta } from './streaming';
import type { DatePlanId, DateSceneView, FerryStop, NpcMood, NpcTopic, SocialActions, SocialEntry, WorkshopPass } from './npcSocial';
import type { HouseAccess, HouseRight, InteriorView, SiteBuilding } from './interiors';
import type { BuildingShare, PartyLoot, PartyView, ShareMode } from './party';
import type { BridgeState, LairObjective, LairState, MapLocation, NoteState, NpcState, QuestView, RegionId } from './atlas';
import type { TraderStockEntry } from './traders';
import type { AlertId } from './build';
import type { WorldEventKind } from './events';
import type { Element } from './bestiary';
import type { DeathInfo, InviteView, PendingAccountView, RaidReport, RegistrationMode } from './lifecycle';

/**
 * 4 (atlas, 2026-12-18; atlas.ts): 384 × 384 world with regions, real rivers, mountains, roads, bridges, a city, towns,
 * camps; terrain chars are atlas.ts terrainChar (not single digits any more); resource nodes streamed by chunks
 * (S2C nodeChunks); permanent monster lairs (LairState, C2S lairEnter / lairClaim, S2C lair) replace nests (Landmark
 * 'nest' is gone); permanent dungeon gates of cleared lairs (Landmark.permanent); map fog (welcome.explored, S2C
 * explore), discovered locations (welcome.locations, S2C locationFound), NPCs, side quests, lore notes, bridges.
 */
export const PROTOCOL_VERSION = 4;

/** AdminCommand resetWorld must carry this exact `confirm` text (typed by the admin). */
export const RESET_WORLD_CONFIRM = 'RESET';

/** WebSocket close codes sent by the server. */
export const CloseCode = {
  /** Token unknown or expired (e.g. server restarted): client clears token and shows login. */
  InvalidToken: 4001,
  /** Kicked by admin. */
  Kicked: 4002,
  /** Same account connected from another tab / device. */
  Replaced: 4003,
} as const;

// ---------------------------------------------------------------- Entity states

export interface NodeState {
  id: string;
  kind: NodeKind;
  x: number; // tile
  y: number; // tile
  hp: number;
  maxHp: number;
}

export interface BuildingState {
  id: string;
  type: BuildingType;
  x: number; // tile
  y: number; // tile
  /** Current hp (a core always has 1 / 1: it is never damaged). */
  hp: number;
  maxHp: number;
  owner: string; // username
  /** Core only: owner's town id (null if none). The server re-sends the core when it changes. */
  town?: string | null;
  /** Core only: resource biome of the home site. */
  biome?: BiomeId;
  /** Crafting building level (stations.ts); missing = 1. */
  lvl?: number;
  /** Stands in this room (interiors.ts), x, y = its top-left tile there; missing = outdoors. Only sent to players in that room. */
  room?: string;
  /** Furniture facing (interiors.ts); missing = 0. */
  rot?: number;
  /** Core only: the house is breached (hp <= HOUSE_BREACH). */
  breached?: boolean;
  /** Core only: the receiver may come in / its people inside right now. */
  open?: boolean;
  inside?: number;
  /** Party round (party.ts): who may use it, only sent to the owner (missing = 'house' without guests). */
  share?: BuildingShare & { names: Record<string, string> };
  /** The receiver may use it (missing = no; only for buildings of somebody else). */
  use?: boolean;
  /** Materials put in for the next level (house, crafting buildings). */
  fund?: Cost;
  /** Survival structure state (survival.ts ProcState); re-sent when it changes (at most once a second per structure). */
  proc?: ProcState;
}

/** The own house (interiors.ts), for the house panel and the HUD. */
export interface HouseState {
  core: string;
  level: number;
  hp: number;
  maxHp: number;
  breached: boolean;
  access: HouseAccess;
  /** Guest key → display name. */
  names: Record<string, string>;
  /** Display names of the people inside. */
  inside: string[];
  /** Materials put in for the next level (party.ts). */
  fund?: Cost;
}

/** A hidden treasure chest, only sent to players within TREASURE_SEE_RANGE. Id prefix "t". */
export interface TreasureState {
  id: string;
  x: number; // tile
  y: number;
  tier: TreasureTier;
}

export interface MonsterState {
  id: string;
  kind: MonsterKind;
  x: number; // center, float
  y: number;
  a: number; // facing angle, radians
  hp: number;
  maxHp: number;
  /**
   * Id of the house (core building) this monster is attacking: sent against it (night raid, Blood Moon wave)
   * or it hit that fence in the last RAID_MARK_SEC seconds. Missing = none, or it gave up and is leaving.
   * The client points edge-of-screen arrows at monsters attacking the own house.
   */
  raid?: string;
  /** Seconds until this monster's winding-up melee hit lands (attack telegraph); missing = not winding up. */
  wind?: number;
  /** With wind: total seconds of the wind-up, reach (tiles from its centre) and arc (degrees) of the hit; hv = heavy (breaks blocks). Facing = a. */
  windT?: number;
  wr?: number;
  wa?: number;
  hv?: true;
  /** Staggered (action.ts POISE): it stands reeling; bosses: broken, takes more damage. */
  stg?: true;
  /** Bosses and tiers: poise left, 0..1 (thin bar under the hp bar); missing = full. */
  ps?: number;
  /** Boss enraged (below its enrage threshold): clients show a red aura. */
  enraged?: boolean;
  /** Elite / champion (data.ts MONSTER_TIERS); missing = normal. */
  tier?: MonsterTier;
  /** Modifiers of an elite / champion (MONSTER_MODS). */
  mods?: MonsterMod[];
  /** Level shown on the name plate (monsterLevel). */
  lv?: number;
  /** Own name instead of MONSTERS[kind].name (rework phase 5: regional bosses, ZONES[].boss). */
  name?: string;
  /** Active statuses (status.ts), for icons and tints. */
  st?: StatusId[];
  /** Boss phase 1..3 (bosses only; phases change attack patterns, see the server's boss code). */
  phase?: number;
  /** Ambusher not revealed yet: clients draw it faint (or not at all beyond a few tiles). */
  hide?: boolean;
  /** Summoned minion (necromancer / boss): no drops. */
  minion?: boolean;
}

/**
 * A unit summoned by a player (class rework; MINIONS[kind] in shared/class). Lives in the owner's map; snapshot like monsters. Not a
 * MonsterState: monsters may attack it, players cannot.
 */
export interface MinionState {
  id: string; // "s…"
  kind: MinionKind;
  /** PlayerState.id of the owner. */
  owner: string;
  x: number;
  y: number;
  a: number;
  /** 0..1 of its max hp. */
  hp: number;
  /** Counts its attacks (animation). */
  atk: number;
  /** Active statuses (empowered, …). */
  st?: StatusId[];
}

export interface PlayerState {
  id: string;
  name: string;
  x: number; // center, float
  y: number;
  a: number; // facing angle, radians
  hp: number;
  maxHp: number;
  dead: boolean;
  held: ItemId | null; // item in the selected hotbar slot
  swing: number; // increments on every accepted hit, so clients can play a swing animation
  admin: boolean;
  level: number;
  town: string | null; // town NAME, for display under the player name
  /** Nickname (biệt danh) shown above the character instead of `name`; missing = none. `name` stays the identity. */
  nick?: string;
  /** Worn armor piece (SelfState.equip.armor), so clients can draw it; missing = none. */
  armor?: ItemId;
  /** Worn shield (SelfState.equip.offhand), drawn in the free hand or on the back; missing = none. */
  offhand?: ItemId;
  /** Phase 4: worn helmet (SelfState.equip.head) and bag (equip.bag), drawn on the character; missing = none. */
  head?: ItemId;
  bag?: ItemId;
  /** Last skill this player cast (animation), with castN incremented on every cast; missing = none yet. */
  cast?: SkillId;
  castN?: number;
  /** Current class (missing = Survivor) and look, so clients draw the right character; asc = latest ascension id (title, extra glow). */
  cls?: ClassId;
  asc?: string;
  /** Absorb shield left, fraction of max hp (missing = none). */
  sh?: number;
  look?: Look;
  /** Cosmetics and hidden gear (appearance.ts appearanceOf); missing = the gear shows as it is. */
  ward?: Wardrobe;
  /** Active statuses (status.ts). */
  st?: StatusId[];
  /** Rarity of the held weapon (weapon glow); missing = common. */
  wr?: number;
  /** Survival 2026-12-18: asleep / fishing (animations); worn cloak item (drawn over the body). */
  sleep?: boolean;
  fish?: boolean;
  cloak?: ItemId;
  /** Protected time (protection.ts): drawn as a bubble. */
  guard?: true;
  /** Sun lantern (gods.ts): this player lights this many tiles, even in the dark zones. */
  glow?: number;
  /** Action combat: what the player does right now (action.ts). */
  act?: ActView;
}

/** Private state of the receiving player. */
export interface SelfState {
  /** Underwater layer only (underwater.ts), seconds. */
  breath?: number;
  breathMax?: number;
  /** Fallen realm only, 0..100 (gods.ts). */
  corruption?: number;
  id: string;
  hp: number;
  maxHp: number; // hpMax(level) + talents (fix round 2026-12-18: 40 + 10 × level)
  hunger: number;
  maxHunger: number; // SURVIVAL_MAX (fixed 100 since the fix round 2026-12-18)
  stamina: number;
  maxStamina: number; // staminaMax(level) + talents (40 + 5 × level)
  inv: (Slot | null)[]; // length INV_SIZE + bagSlots of the worn bag (equipment.ts); slots 0..HOTBAR_SIZE-1 are the hotbar
  sel: number; // selected hotbar slot
  dead: boolean;
  level: number;
  xp: number; // progress inside the current level
  xpNext: number; // xpToNext(level); 0 at MAX_LEVEL
  /** Owned talents and their tier (progression.ts). */
  talents: TalentTiers;
  /** Free base tier of each talent (wheel, old-save migration, admin): a talent reset goes back to these. */
  talentBase: TalentTiers;
  /** Talent Essence (Tinh hoa thiên phú): learn / raise talents (C2S talent). */
  essence: number;
  /**
   * Final result of the two awakening spins (wheel.ts): talent and tier; null = not (fully) spun yet. Its tier is also
   * `rank`. wheelSeen false with a result = the reveal was not shown yet (reconnect): the client shows it, then sends C2S
   * wheelSeen.
   */
  wheel: { talent: TalentId; tier: Tier } | null;
  wheelSeen: boolean;
  /** A spin the player can still make (has a class): which wheel, and the tier the first wheel gave (null before it). */
  spin?: { stage: SpinStage; tier: Tier | null };
  /** Owned skills: level 1..SKILL_MAX_LEVEL each, of common trees and every class of the line (skills.ts); capped by rankSkillMaxLevel(rank); missing = none. */
  skills?: SkillRanks;
  /** The SKILL_BAR_SIZE skill bar slots (default keys E, 1–4); missing = all empty. */
  skillBar?: (SkillId | null)[];
  /** Seconds of cooldown left per skill (only skills still cooling down), counting the global cooldown. */
  skillCd?: Partial<Record<SkillId, number>>;
  /** Own house building id. Every player in a v3 world has one (null only for a moment before it is placed). */
  coreId: string | null;
  /** Build mode 2026-12-18 (build.ts): HUD alerts (icons, soft red screen edge for danger ones) instead of warning toasts. */
  alerts: AlertId[];
  /** Own buildings placed (BUILD_LIMIT). */
  built: number;
  townId: string | null;
  /** Current story goal: index into STORY (data.ts); STORY.length = the story is finished. */
  goal: number;
  /** Progress of the current goal ('have': count held, 'kill': kills so far; otherwise 0). */
  goalProgress: number;
  /**
   * Tools / weapons (craftOnce items) in the own house storage, distinct (craftOnceItems; missing = none).
   * With the bag they decide which recipes are locked: you craft a tool only while you own none (trade.ts).
   */
  stored?: ItemId[];
  /** Worn gear (trang bị, gear.ts): one slot per part; missing (or a missing part) = nothing worn there. */
  equip?: Equipment;
  /** Current class = last of `line`; null = Survivor (balanced attributes, common skills) until the awakening (C2S awaken). */
  cls: ClassId | null;
  /** The class path (shared/class): basic class first … `cls` last. Skills and passives of every class in it are active. */
  line: ClassId[];
  /** Ascensions taken (stages 4–6), in order. */
  asc: string[];
  /** Class trial counters since the last awakening / evolution (awakening.ts). */
  trial: TrialCounts;
  /** Class resource points held (one decimal); definition and max: computePower(...).resource. Missing = the class has none. */
  res?: number;
  /** Absorb shield: hp it still takes, seconds left. */
  shield?: { hp: number; sec: number };
  /** Next normal hit is empowered (skill id, seconds left). */
  empower?: { id: SkillId; sec: number };
  /** Own minions: slots used / allowed and whether they defend only (skill `minion: 'command'`). Missing = none and no summon skill. */
  minions?: { used: number; max: number; defend?: boolean };
  /** Zones whose waystone this character has attuned (rework phase 5, zones.ts). */
  waystones?: ZoneId[];
  /** Rented NPC workshop (npcSocial.ts); only sent while it runs. */
  workshop?: WorkshopPass;
  /** Hazard wards active: hazard kind → seconds left (zones.ts HAZARDS[].ward). */
  wards?: Partial<Record<HazardKind, number>>;
  /** Passive bonuses from minion auras near (computePower `extra`); missing = none. */
  auras?: PassiveMods[];
  /** Class rank F..SSS rolled by the wheel at the awakening (awakening.ts RANK_EFFECTS); null before it. Not level, not stage. */
  rank: Tier | null;
  /** Class mastery (1..MASTERY_MAX, kept across evolutions; level 0 before the awakening); next = masteryNext(level), 0 at the max. */
  mastery: { level: number; xp: number; next: number };
  /** The Class Awakening can be done now: level ≥ AWAKEN_LEVEL and not awakened yet (C2S awaken). */
  awakenReady: boolean;
  /** Feat counters for evolution requirements (classes.ts FeatId; evolutionStatus). */
  feats: Feats;
  look: Look;
  /** False until the first look is chosen: the client shows the look picker (C2S look). */
  lookSet: boolean;
  /** Cosmetics worn over the gear and gear that is hidden (C2S wardrobe). Never changes a number. */
  ward: Wardrobe;
  /** Protected time (protection.ts); missing = none. */
  protect?: ProtectView;
  // ---- Survival 2026-12-18 (survival.ts)
  thirst: number;
  maxThirst: number;
  /** Fatigue: 0..REST_MAX, 100 = rested. */
  rest: number;
  /** Body temperature °C (one decimal). */
  temp: number;
  /** Felt temperature °C right now (environment + clothing + shelter + fire − wetness), one decimal. */
  feels: number;
  /** Wetness 0..WET_MAX. */
  wet: number;
  /** Current conditions (HUD icons; client prediction of EXHAUSTED_MOVE). */
  cond: SurvivalCond[];
  /** Learned blueprints. */
  blueprints: BlueprintId[];
  /** Asleep (C2S sleep): 'bed' (house / bed) or 'tent'. Missing = awake. */
  sleeping?: 'bed' | 'tent';
  /** Fishing: seconds until the bite (C2S fish). Missing = not fishing. */
  fishing?: number;
  /** Ids of the journal pages unlocked (STORY goal ids with a journal, plus 'intro'). */
  journal: string[];
  /** Allocated attribute points (classes.ts). Totals and power: computePower on the client too. */
  alloc: Attrs;
  /** Active statuses with seconds left and power (HUD timers; slow is also applied to the client's prediction). */
  status?: { id: StatusId; sec: number; power: number }[];
  /** Action combat: own action on the server's clock (action.ts); missing = idle. */
  act?: SelfAct;
  // ---- Atlas 2026-12-18 (atlas.ts). The boat (Mover.boat) comes from `inv` on both sides.
  /** Lore notes read (NoteState.lore ids), journal order. */
  lore: string[];
  /** Locations discovered by the player (own, not the town's; story goal 'explore' counts these). */
  found: number;
  /** Side quests: active ones with progress (QuestView details come in S2C quests). */
  quests: { id: string; progress: number; ready: boolean; /** Not counted for QUEST_MAX_ACTIVE. */ free?: boolean }[];
  // ---- Blacksmithing 2026-12-21 (smithing.ts)
  /** Blacksmith level (1..SMITH_MAX), XP inside it, smithNext(level) (0 at the max). Separate from the character level. */
  smith: { level: number; xp: number; next: number };
  /** Learned equipment plans (tiers below PLAN_MIN_TIER need none). */
  plans: PlanId[];
  /** The running craft: recipe id (SMITH_RECIPES or REFINE_RECIPES), seconds left and in total, quantity. Missing = none. */
  smithJob?: { recipe: string; left: number; sec: number; qty: number };
  /** Things waiting for room in the bag (finished crafts, refunds, moved old gear); given as soon as they fit. Missing = none. */
  owed?: Slot[];
}

export interface TimeState {
  day: number; // 1-based day counter
  t: number; // [0, 1) position in the day/night cycle, see time.ts
  /** Tonight (the night of `day`) is a Blood Moon. True for the whole day, so the client can warn early. */
  bloodMoon: boolean;
  /** Survival 2026-12-18: current weather and seconds until it may change; environment °C before clothing. */
  weather: WeatherKind;
  weatherLeft: number;
  /** Rework phase 5 (server/src/hazards.ts): the coast zone's own, stormier weather; players in the coast live in it. */
  coastWeather?: WeatherKind;
  env: number;
  /** The night is passing faster because every player is asleep (survival.ts SLEEP_TIME_MULT). */
  fastNight?: boolean;
}

export interface Landmark {
  id: string;
  /**
   * dungeon = dungeon gate (Cổng hầm ngục, dungeon.ts): opened on the tile of a destroyed nest for DUNGEON_GATE_SEC;
   * E within INTERACT_RANGE enters (C2S dungeonEnter). active = open; S2C landmarkGone when it closes.
   * nest = monster nest (ổ quái): marked ground of radius NEST_RADIUS whose guards attack anyone near, day and night.
   * Its garrison is fixed for the day (nestGarrison); when all guards are dead its boss Chúa ổ (nest_lord) comes
   * out, and killing the boss destroys the nest until the next dawn, when it comes back one tier stronger
   * (nestPower). The server re-sends the landmark whenever `active`, `left`, `total`, `lord` or `rank` changes.
   */
  /** event (agent W 2026-12-18, events.ts): a world event (`ev`), `sec` left, `left` / `total` monsters. */
  kind: 'boss_lair' | 'dungeon' | 'event';
  /** kind 'event' of the peoples (diplomacy.ts) instead of `ev`: a caravan (`sec` to arrival) or a border skirmish. */
  dip?: 'caravan' | 'skirmish';
  /**
   * Atlas 2026-12-18: nests are gone (lairs are LairState, S2C lair). Dungeon gate of a cleared lair: permanent
   * (never closes, no `sec`), id "dg_<lairId>", `lair` = that lair, rank = lairDungeonRank(danger). Only the admin's
   * test gate (AdminCommand dungeonGate) is temporary. Dungeon gates are sent like lairs: once their lair is known.
   */
  permanent?: boolean;
  lair?: string;
  name: string;
  x: number; // tile
  y: number;
  /** Boss lair: the boss is alive. Nest: standing (false = destroyed, back at the next dawn). */
  active: boolean;
  /** Nest: guards of the garrison still alive or not yet out (0 = only the boss is left). */
  left?: number;
  /** Nest: guards in the full garrison (for "left / total"). */
  total?: number;
  /** Nest: its boss Chúa ổ is out right now. */
  lord?: boolean;
  /**
   * Nest: its tier, i.e. times destroyed so far; its monsters have ×nestPower(rank) HP and damage (1 = +50%).
   * (Not named `tier`: that word is kept for treasure chests, which must never appear in a welcome.)
   * Dungeon gate: the tier of the nest that was beaten when it opened (its monsters have ×nestPower(rank)).
   */
  rank?: number;
  /** Dungeon gate: seconds of open-world time left before it closes, when this landmark was sent (count down locally). */
  sec?: number;
  /** Dungeon gate: deepest floor reached so far in its dungeon (0 = nobody went in yet). */
  reached?: number;
  /** Dungeon gate: players inside its dungeon right now (all floors). */
  inside?: number;
  /** World event (kind 'event', agent W 2026-12-18): which one (shared/events.ts). */
  ev?: WorldEventKind;
}

/**
 * The dungeon floor the receiving player is on (dungeon.ts): in the `welcome` of that floor and in S2C `dungeon`,
 * which the server sends whenever left / cleared / reached / inside change and at least every 5 s.
 */
export interface DungeonView {
  /** Id of the dungeon = the Landmark id of its gate ("dg<n>"). */
  id: string;
  /** 1..DUNGEON_FLOORS. */
  floor: number;
  /** Tile of the exit portal, where players arrive: E within INTERACT_RANGE (or the HUD button) leaves (dungeonLeave). */
  exit: { x: number; y: number };
  /** Tile of the stairs down, next to the boss; missing on the last floor. */
  stairs?: { x: number; y: number };
  /** The floor boss is dead: the stairs are open (on the last floor: the dungeon is cleared). */
  cleared: boolean;
  /** Monsters of this floor still alive (boss included), and how many there were. */
  left: number;
  total: number;
  /** Tier of the beaten nest (×nestPower(rank)), as Landmark.rank. */
  rank: number;
  /** Seconds of open-world time before the gate closes, when sent (0 = closed: nobody new gets in; you can go on). */
  gateSec: number;
  /** Deepest floor reached in this dungeon by anyone. */
  reached: number;
  /** Players inside this dungeon right now (all floors). */
  inside: number;
  /** Atlas: the gate never closes (a cleared lair's dungeon). gateSec is then 0 and means nothing. */
  permanent?: boolean;
  /**
   * Atlas 2026-12-18: present = this "floor" is the INSIDE of a monster lair (atlas.ts), not a dungeon floor. floor 1,
   * no stairs; `exit` leaves to the lair entrance; left / total count objective targets + boss; cleared = the lair was
   * just cleared (everyone is sent out after LAIR_EXIT_DELAY_SEC). totems = living totems (LAIR_TOTEM_SHIELD each).
   */
  lair?: { id: string; name: string; objective: LairObjective; danger: number; totems: number };
}

export interface MarketListing {
  id: string;
  seller: string;
  give: Slot; // held by the server (escrow) while open
  want: Slot;
  created: number; // ms since epoch
  status: 'open' | 'sold';
  buyer?: string;
}

/** One row of the player list (key P): every character of the world, online ones first. */
export interface PlayerListEntry {
  /** Username: the identity (tradeInvite takes it). */
  name: string;
  /** Nickname, if set. */
  nick?: string;
  level: number;
  /** Town name, or null. */
  town: string | null;
  admin: boolean;
  /** Connected and in the world right now (only online players can be invited to trade). */
  online: boolean;
  /** Online: tiles from the requesting player, rounded (0 for yourself). Missing when offline. */
  dist?: number;
  /** Has a home core (false right after a permadeath until the new core is placed). */
  home: boolean;
  /** Resource biome of the player's home site: tells others what they have plenty of. */
  biome?: BiomeId;
  /** In a trade right now (cannot be invited until it ends). */
  trading: boolean;
  dead: boolean;
  /** In a dungeon right now: the floor (then `dist` is missing). */
  dungeon?: number;
  /** Class, if picked. */
  cls?: ClassId;
}

/** The open trade window, as seen by the receiving player (trade.ts). */
export interface TradeState {
  id: string;
  /** The other side: username and display name (nickname if set). */
  with: string;
  withName: string;
  /** Offer revision: bumped by every offer change of either side; tradeReady must name the current one. */
  rev: number;
  /** Own offer and the other side's, merged (mergeOffer): distinct item + level, upgraded tools carry lvl. */
  mine: Slot[];
  theirs: Slot[];
  myReady: boolean;
  theirReady: boolean;
}

export interface TownInfo {
  id: string;
  name: string;
  mayor: string;
  members: string[]; // usernames, mayor included
}

/**
 * dmg / crit (bigger, highlighted) / heal: floating numbers; amount = value.
 * arrow: a flying arrow from x,y to x2,y2 taking dur seconds (bow; damage shows when it lands).
 * rock: a boss-thrown rock from x,y to x2,y2 over dur seconds (lands with the telegraph at x2,y2).
 * slash: a weapon / skill swing at x,y, facing angle a, radius r. burst: an area hit (whirlwind, explosion) of radius r.
 * summon: a puff where a minion appears. telegraph, shot, text: as before.
 */
/*
 * RPG overhaul 2026-12-18 kinds:
 * bolt: a magic bolt from x,y to x2,y2 over dur (staff, poison thorn). bone: a monster arrow / dark bolt from x,y to
 * x2,y2 over dur (skeleton, necromancer; text 'dark' = necromancer). spirit: the druid's spirit striking from x,y to x2,y2.
 * dash: a roll / leap streak from x,y to x2,y2. roots: roots growing at x,y radius r for dur. poison: a poison cloud
 * at x,y radius r for dur. aura: a protective ring at x,y radius r. heal_area: a healing circle at x,y radius r for dur.
 * status: a status icon popping at x,y (text = StatusId). phase: a boss phase change at x,y (amount = new phase).
 */
/*
 * Class rework 2026-12-21 kinds (all with `skin`): zone: a lasting ground area at x,y radius r for dur. trap: a trap armed at x,y
 * radius r for at most dur. chain: a jump of a chained hit from x,y to x2,y2. pull: monsters dragged to x,y from radius r. shield: an
 * absorb shield on a player at x,y. gain: the class resource is full at x,y (amount = points). block: a blocked hit at x,y.
 * minion_die: a minion disappears at x,y (r = blast radius if it exploded).
 */
export type FxKind =
  | 'dmg' | 'crit' | 'heal' | 'text' | 'telegraph' | 'shot' | 'arrow' | 'rock' | 'slash' | 'burst' | 'summon'
  | 'bolt' | 'bone' | 'spirit' | 'dash' | 'roots' | 'poison' | 'aura' | 'heal_area' | 'status' | 'phase'
  | 'zone' | 'trap' | 'chain' | 'pull' | 'shield' | 'gain' | 'block' | 'minion_die'
  | 'line' | 'burrow' | 'split'
  // skill effects (shared/vfx.ts); the damage lands when they arrive. sky / strike / erupt: on x,y radius r after dur (`to`: on that
  // monster). beam: the line x,y → x2,y2 at once. spikes: the line over dur. shotEnd: the shot `id` met its last monster at x,y.
  | 'sky' | 'strike' | 'erupt' | 'beam' | 'spikes' | 'shotEnd'
  // action combat: perfect dodge, parry (x, y = between the two), guard broken, monster staggered, weak point hit, reaction (text = its name)
  | 'perfect' | 'parry' | 'guardbreak' | 'stagger' | 'weak' | 'reaction';
/*
 * Bestiary 2026-12-22 kinds (server/src/monsterAiTraits.ts): line: a charge telegraph from x,y to x2,y2, half-width r, for dur
 * (then the monster rushes along it). burrow: dirt thrown up at x,y radius r (a burrower dives or comes up). split: a splitter
 * bursts at x,y into `amount` small ones within r. dmg / crit on a monster also carry `elem` (the hit's element) and `eff`
 * ('weak' = resist > 1, 'resist' = below 1, 'immune' = 0; missing = normal).
 */
export type BannerKind = 'info' | 'level' | 'blood' | 'boss' | 'victory';

// ---------------------------------------------------------------- REST
// POST /api/login      body LoginRequest    -> AuthResponse
// Errors are returned as { ok: false, error } with a Vietnamese message the UI can show as is.
// POST /api/register   body RegisterRequest -> AuthResponse (logs straight in). Since 2026-12-18 players create
// their own accounts; the admin can still create them (AdminCommand createAccount).

export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  username: string;
  password: string;
  /** Optional nickname shown over the character and in chat. */
  nick?: string;
  /** Lifecycle (agent T): invite code, required when GET /api/registration says mode 'invite'. */
  invite?: string;
}

export type AuthResponse =
  | { ok: true; token: string; username: string; isAdmin: boolean }
  /** pending (agent T, registration 'approval'): the account was created and waits for the admin; not an error. */
  | { ok: false; error: string; pending?: boolean };

// ---------------------------------------------------------------- Client -> Server

export type AdminCommand =
  | { cmd: 'open' } // open the world: everyone connected enters
  | { cmd: 'close' } // save, then close: everyone goes back to the waiting screen
  | { cmd: 'save' }
  | { cmd: 'kick'; name: string }
  | { cmd: 'autoClose'; value: boolean } // close the world automatically when the admin leaves
  | { cmd: 'setTime'; value: 'day' | 'night' } // testing aid
  | { cmd: 'bloodMoon' } // make tonight a Blood Moon and jump to dusk
  | { cmd: 'spawnBoss' } // (re)spawn the world boss now
  | { cmd: 'give'; name: string; item: ItemId; qty: number } // gift items to a player (events, testing)
  | { cmd: 'setDay'; day: number } // testing aid: set the day counter (1..999), keeps the time of day
  // Blacksmithing (2026-12-21): set the smith level (1..SMITH_MAX, XP 0); teach one plan, or every plan ('all').
  | { cmd: 'setSmith'; name: string; level: number }
  | { cmd: 'givePlan'; name: string; plan: PlanId | 'all' }
  | { cmd: 'setLevel'; name: string; level: number } // testing aid: set an online player's level (1..MAX_LEVEL), XP 0, vitals full
  | { cmd: 'spawn'; kind: MonsterKind; x?: number; y?: number; level?: number } // testing aid: one monster (open world; next to the admin when x / y are missing; level 1..MAX_LEVEL, default the place's)
  /** Create a player account (USERNAME_RE, PASSWORD_MIN, optional nickname). Reply: toast. */
  | { cmd: 'createAccount'; username: string; password: string; nick?: string }
  /** Set or clear (empty string) any account's nickname. */
  | { cmd: 'setNick'; name: string; nick: string }
  /** Reset any account's password. */
  | { cmd: 'setPassword'; name: string; password: string }
  /**
   * Reset the world (chơi lại từ ngày 1) without restarting the server: the current world is saved and moved to
   * data/backups/reset-world-<time>.json (gone from the game), newMap: true also picks a new random map seed, and a
   * fresh world (day 1) is generated. Accounts, passwords and nicknames are kept; levels, items, houses, towns,
   * market and trades are gone. Every socket is closed with code 1001, so clients reconnect into the new world
   * (opened again if it was open). Refused unless confirm === RESET_WORLD_CONFIRM.
   */
  | { cmd: 'resetWorld'; newMap: boolean; confirm: string }
  /** Testing aid: open a dungeon gate (rank 0) on the admin's tile in the open world, as if a nest had been destroyed there. */
  | { cmd: 'dungeonGate' }
  // Progression admin tools (2026-12-18), on an ONLINE player by username or nickname, like give / setLevel.
  /** Set the class (no requirements): the path becomes pathTo(cls), or is extended when cls evolves from the current class. No rank yet → F, mastery level 1. */
  | { cmd: 'grantClass'; name: string; cls: ClassId }
  /** Take an ascension offered next, without requirements. */
  | { cmd: 'grantAscension'; name: string; asc: string }
  /** Faith (gods.ts), on an ONLINE player: patron, favour with it, rank 0..3, ready blessing. */
  | { cmd: 'setFaith'; name: string; god: GodId | null; favour?: number; rank?: number }
  /** Start a trial at once, anywhere outdoors or in a room (testing aid). */
  | { cmd: 'startTrial'; name: string; god: GodId; n: number }
  /** Progress of a fallen seal in percent (100 restores it). */
  | { cmd: 'setSeal'; seal: FallenGodId; pct: number }
  /** Fill every counter of the class trial (testing aid). */
  | { cmd: 'fillTrial'; name: string }
  /** Set the class rank (awakened characters only). */
  | { cmd: 'setRank'; name: string; rank: Tier }
  /** Add class mastery XP (not multiplied by the rank; awakened characters only). */
  | { cmd: 'addMastery'; name: string; xp: number }
  /** Set an owned skill's level (1..SKILL_MAX_LEVEL; 0 = remove). Ignores the class lock and the level requirement. */
  | { cmd: 'grantSkill'; name: string; skill: SkillId; level: number }
  /** Set a talent's tier, also as its free base tier (null = remove it). */
  | { cmd: 'grantTalent'; name: string; talent: TalentId; tier: Tier | null }
  /** Add (or with a negative n remove, not below 0) Talent Essence. */
  | { cmd: 'addEssence'; name: string; n: number }
  /** Reset the awakening: back to Survivor (class, line, rank, mastery, class skills gone; the old wheel talent stays), so the player can awaken and spin again. */
  | { cmd: 'resetWheel'; name: string }
  /** S2C adminInspect with the player's classes, skills, talents, wheel, essence, fragments. */
  | { cmd: 'inspect'; name: string }
  // Atlas 2026-12-18 testing aids.
  /** The admin knows every location and lair and the whole map is explored for them. */
  | { cmd: 'revealMap' }
  /** Clear a lair at once (as if its objective and boss died), the admin eligible for its reward. */
  | { cmd: 'clearLair'; id: string }
  /** Teleport the admin (or online player `name`, economy round: smoke tests) to a tile of the open world (nearest walkable). */
  | { cmd: 'teleport'; x: number; y: number; name?: string }
  // Lifecycle (agent T, 2026-12-18): registration controls. Each answers with S2C adminAccounts (to every admin).
  /** Ask for the registration mode, invite codes and accounts waiting for approval. */
  | { cmd: 'accounts' }
  /** Switch the registration mode (saved to config.json). */
  | { cmd: 'registrationMode'; mode: RegistrationMode }
  /** New invite code: 1..INVITE_MAX_USES uses, expires after `days` (1..INVITE_MAX_DAYS; 0 / missing = never). */
  | { cmd: 'inviteCreate'; maxUses: number; days?: number }
  | { cmd: 'inviteRevoke'; code: string }
  /** Approve / reject (delete) an account waiting for approval. */
  | { cmd: 'accountApprove'; username: string }
  | { cmd: 'accountReject'; username: string }
  /** Testing aid (agent T, smoke): kill an online player at once, as if a monster did (permadeath applies). */
  | { cmd: 'kill'; name: string };

export type C2S =
  /** Own position, sent ~POS_SEND_HZ while moving. Server validates speed + collision, replies `correct` if rejected. */
  | { t: 'pos'; x: number; y: number; a: number; /** Sprint held (movement.ts, agent W 2026-12-18). */ sp?: 1 }
  // --- action combat (action.ts, 2026-12-23); the server drops what canStart() does not allow, without a toast
  /** Normal attack along `a` (radians, world). charge: 0..1 (charge trait); heavy: the held attack (MOVESET heavy), refused when held too shortly. */
  | { t: 'attack'; a: number; charge?: number; heavy?: 1 }
  /** The button is held down: the character draws / charges (animation, slower walk). Off is sent only without an attack following. */
  | { t: 'charge'; on: boolean }
  | { t: 'dodge'; a: number }
  /** Right button: block, ward or aim (guardOf). `a` = facing; later turns come with pos. */
  | { t: 'guard'; on: boolean; a?: number }
  /** One gathering action on a node in reach, with the best tool of the bag (gatherTool). */
  | { t: 'gather'; id: string }
  // --- blacksmithing (smithing.ts, 2026-12-21; not in dungeons)
  /**
   * Start a job: an equipment recipe (SMITH_RECIPES id, qty 1) or a refining one (REFINE_RECIPES id, qty 1..REFINE_MAX_QTY).
   * smithBlock / refineBlock must be empty. The materials are taken now; the result comes after `sec` (S2C smithDone).
   * One job at a time: a second smithCraft is refused.
   */
  | { t: 'smithCraft'; recipe: string; qty?: number }
  /** Stop the running job: every material comes back. */
  | { t: 'smithCancel' }
  /**
   * Repair a bag slot or a worn piece to full. Without npc: at the building that makes it (crafting.ts itemStation) with
   * repairMats and smith level repairSmithLevel(tier); gives smith XP. With npc (a smith NPC in range and open):
   * npcRepairCoins, no level, no XP.
   */
  | { t: 'repairItem'; where: 'bag' | 'worn'; slot?: number; part?: EqPart; npc?: string }
  /** A smith NPC makes recipe `recipe` (tier ≤ NPC_SMITH_MAX_TIER) at once for its materials + npcFee coins; no level or plan needed. */
  | { t: 'npcForge'; npc: string; recipe: string }
  /** Instant recipe (RECIPES) × qty (1..CRAFT_MAX_QTY, 1 for tools) at its building (crafting.ts instantBlock must be empty); all or nothing. */
  | { t: 'craft'; recipe: string; qty?: number }
  /** Raise the own (or town) crafting building `id`, within STATION_RANGE, one level: stationUpgradeCost, stationUpgradeLevel. */
  | { t: 'stationUpgrade'; id: string }
  /**
   * Upgrade the tool / weapon in inventory slot `slot` one level (shop.ts): needs isUpgradeable, slotLevel < ITEM_MAX_LEVEL,
   * the building that makes it (crafting.ts itemStation, own / town) or a smith NPC, and itemUpgradeCost(lvl + 1).
   * Success: slot.lvl + 1, +ITEM_UPGRADE_XP × new level XP, success toast. Otherwise an error toast.
   */
  | { t: 'itemUpgrade'; slot: number }
  // --- gear (trang bị, gear.ts; usable anywhere, dungeons included)
  /**
   * Wear the gear piece in inventory slot `slot` in its part's equipment slot; the piece worn there before (if any)
   * goes to that inventory slot. Error toast for a non-gear item.
   */
  | { t: 'equip'; slot: number }
  /** Take off the piece worn in `part` into the first free inventory slot. Error toast when the bag is full. */
  | { t: 'unequip'; part: GearPart }
  /** Upgrade the piece worn in `part` one level: same rules, cost and XP as itemUpgrade (itemStation, itemUpgradeCost(lvl + 1, item)). */
  | { t: 'gearUpgrade'; part: GearPart }
  /** Disabled since v3 (the house replaces building): the server answers with an error toast. */
  | { t: 'build'; type: BuildingType; x: number; y: number; rot?: number }
  /** Disabled since v3 for players (error toast). Admin may still remove any non-house building. */
  | { t: 'demolish'; id: string }
  | { t: 'select'; slot: number }
  /**
   * Eat / use the item in a slot: food, drinks (thirst, gives the bottle back), medicine (cures), skill scrolls,
   * blueprint items (learn; refused if known), a tent (sleep here, C2S sleep semantics).
   * An evolution scroll (evo_*) is NOT used up by this: the client opens the evolution panel (C2S evolve).
   */
  | { t: 'use'; slot: number }
  // --- survival 2026-12-18 (survival.ts)
  /** Place a survival structure (BuildingDef.place) on tile x, y inside the own fence: blueprint, cost, limit, free tile. */
  | { t: 'place'; type: BuildingType; x: number; y: number; rot?: number }
  /**
   * A structure action (own structures; a town member's too, except pickup): put (from bag slot, qty or all) as input
   * or fuel; take (all output; container: storage slot `slot`); plant (seed from bag slot), water (a water item from bag
   * slot, any quality; empty bottle back), fertilize (bag slot), harvest; pickup (back into the bag with its full cost
   * and contents); sleep (bed).
   */
  | {
      t: 'struct';
      id: string;
      op: StructOp;
      slot?: number;
      qty?: number;
      /**
       * put only (added by the client agent, 2026-12-18): an item that is both an input and a fuel of the structure
       * (wood in a campfire: charcoal or firewood) goes where the player chose. Missing = the server decides.
       */
      as?: 'in' | 'fuel';
    }
  /** Sleep: in the own fence near the house or a bed ('bed'), or with a tent in the bag out of the fence ('tent'). */
  | { t: 'sleep' }
  | { t: 'wake' }
  /** Start fishing (holding a fishing rod near a lake); moving or acting cancels. */
  | { t: 'fish' }
  /**
   * Drink water (uống nước) at a lake or river: needs a water tile within DRINK_RANGE (nearWater in collision.ts).
   * Refills stamina and thirst to the max (lake water: LAKE_SICK_CHANCE to get sick; sea water refused); at most once
   * per DRINK_COOLDOWN_SEC. Holding empty bottles: fills them all with water_dirty instead (survival 2026-12-18).
   * (Food and the water flask restore ItemDef.stamina through `use`.)
   */
  | { t: 'drink' }
  /** Swap two inventory slots; same item stacks merge up to maxStack. */
  | { t: 'swap'; from: number; to: number }
  /** Throw away `qty` (default all) of the item in inventory slot `slot` (2026-12-18). Gone for good. */
  | { t: 'discard'; slot: number; qty?: number }
  /**
   * channel missing = 'all'. 'town' only reaches town members.
   * "/nick <biệt danh>" sets your own nickname ("/nick" alone clears it) and is not broadcast.
   */
  | { t: 'chat'; text: string; channel?: ChatChannel }
  | { t: 'respawn' }
  // --- chests and house storage (owner, owner's town members, admin)
  // A chest: within INTERACT_RANGE. The home chest in a house holds HOME_STORAGE slots (build.ts).
  /** Server replies `container`, then re-sends it whenever the contents change until closed. */
  | { t: 'chestOpen'; id: string }
  | { t: 'chestClose' }
  /** Move a whole inventory stack into the chest (merging); what doesn't fit stays. */
  | { t: 'chestPut'; id: string; invSlot: number }
  /** Move a whole chest stack into the inventory; what doesn't fit stays. */
  | { t: 'chestTake'; id: string; chestSlot: number }
  // --- progression
  // --- build mode (2026-12-18, build.ts): coreUpgrade / coreRepair / coreReinforce are gone.
  /** Repair one own / town building within REPAIR_RANGE (missing id = the most damaged one in range; key R). */
  | { t: 'buildRepair'; id?: string }
  /** Learn talent `id` at F, or raise it one tier, paying essence (progression.ts talentBlock / talentNextCost). */
  | { t: 'talent'; id: TalentId }
  /**
   * Start opening a hidden treasure chest within INTERACT_RANGE (needs TREASURE_FREE_SLOTS free slots).
   * Server replies `opening` (dur TREASURE_OPEN_SEC); after it the loot lands in the inventory (toast + fx),
   * the chest vanishes, and rare / epic finds are announced in chat.
   */
  | { t: 'treasureOpen'; id: string }
  /** Free, out of combat: every talent back to its base tier, all essence spent refunded (talentRefund). */
  | { t: 'talentReset' }
  /** The wheel reveal was shown (SelfState.wheelSeen). */
  | { t: 'wheelSeen' }
  /** The awakening wheel (wheel.ts), when SelfState.spin is set: opened, pressed, released (answer: S2C wheel), put off. */
  | { t: 'spin'; do: 'open' | 'hold' | 'release' | 'close' }
  /**
   * Cast the skill in skill bar `slot` (0..SKILL_BAR_SIZE-1; ART_SLOT = the weapon art, weaponArts.ts) aimed at world point (x, y); `id` = targeted monster
   * (optional, for 'enemy' skills). The server validates everything (skills.ts) and answers with fx / a toast.
   */
  | { t: 'skill'; slot: number; x: number; y: number; id?: string }
  /** Raise an owned skill one level paying skillUpgradeCost (fragments + coins), anywhere; atomic. */
  | { t: 'skillUpgrade'; id: SkillId }
  /** Craft the scroll of skill `id` from SCROLL_CRAFT_FRAGMENTS[tier] fragments at a summoning altar of SCROLL_ALTAR_LEVEL[tier] (ownable, not hidden; needs a bag slot). */
  | { t: 'scrollCraft'; id: SkillId }
  /** Set the whole skill bar (owned, allowed skills or null, no duplicates, ≤ ULTIMATES_PER_BAR ultimate). */
  | { t: 'skillBar'; bar: (SkillId | null)[] }
  // --- classes, look, attributes (classes.ts; RPG overhaul 2026-12-18)
  /**
   * Class Awakening (awakening.ts; SelfState.awakenReady): become the basic class `cls` (BASIC_CLASSES), once per
   * character. Rank F until the player spins the wheels (SelfState.spin, C2S spin).
   */
  | { t: 'awaken'; cls: ClassId }
  /** The Class Awakening choice opened / was closed without choosing: protected time while it is open (protection.ts). */
  | { t: 'awakenOpen'; open: boolean }
  /**
   * Take one step further along the class tree: `to` = a class or an ascension id offered by nextChoices. evolutionStatusOf must be ok;
   * alive, out of combat CLASS_CHANGE_COMBAT_SEC. Takes the cost; rank, mastery, skills and points stay; the trial starts again.
   */
  | { t: 'evolve'; to: string }
  /** Rework phase 5 (zones.ts): attune the waystone within WAYSTONE_RANGE (needs level >= zone gate). */
  | { t: 'waystoneAttune' }
  /** Travel from an attuned waystone within WAYSTONE_RANGE to another attuned one; costs waystoneCost(to) xu; out of combat. Server answers S2C correct + toast. */
  | { t: 'waystoneTravel'; to: ZoneId }
  /** Use the layer link standing within LINK_RANGE (layers.ts). */
  | { t: 'layerUse'; id: string }
  /** Gods (gods.ts): at a shrine or temple, except blessUse. */
  | { t: 'godPledge'; god: GodId | null }
  | { t: 'godBless'; id: string | null }
  | { t: 'godTrial' }
  | { t: 'blessUse'; x: number; y: number }
  /** Next step of the court's legendary quest (FaithView.legend.can), at a shrine. */
  | { t: 'godLegend' }
  /** Give everything the seal within reach still needs from the bag. */
  | { t: 'sealGive' }
  /** [E] on a mark of the running trial (trials.ts). */
  | { t: 'trialAct'; id: string }
  /** Map panel: ask for the compact map of a layer or city the player is not on. */
  | { t: 'mapLayer'; layer: LayerId; /** The client still has this layer's terrain: answer with terrain ''. */ have?: true }
  /** Developer overlay on / off (admins only): S2C perf once a second. */
  | { t: 'perf'; on: boolean }
  /** Change the look (free, anywhere). The first one also sets SelfState.lookSet (first-login look picker). */
  | { t: 'look'; look: Look }
  /** Replace the whole wardrobe (appearance.ts). Unknown or locked cosmetics are dropped by the server. */
  | { t: 'wardrobe'; ward: Wardrobe }
  /** Spend n (1..ATTR_ADD_MAX) free attribute points on `attr`. */
  | { t: 'attrAdd'; attr: keyof Attrs; n: number }
  /** Refund all attribute points (free, out of combat). */
  | { t: 'attrReset' }
  /**
   * Re-roll the affixes of the weapon / gear piece in inventory slot `slot` (rarity ≥ 1), paying one reforge_stone;
   * inside the own / a town member's house fence (workbench rule, like itemUpgrade). Item, rarity and level kept.
   */
  | { t: 'reforge'; slot: number }
  // --- market (usable anywhere)
  /** Request the listing snapshot; server replies `market`. */
  | { t: 'market' }
  /** Post an offer: `give` is taken from the inventory into escrow. */
  | { t: 'marketPost'; give: Slot; want: Slot }
  /** Accept an open listing: pay `want`, receive `give`. */
  | { t: 'marketBuy'; id: string }
  /** Seller cancels an open listing: `give` comes back. */
  | { t: 'marketCancel'; id: string }
  /** Seller collects `want` from a sold listing, which is then removed. */
  | { t: 'marketClaim'; id: string }
  // --- shop at a trader NPC (economy round 2026-12-18, traders.ts): within NPC_TALK_RANGE of trader `npc`, item in
  // its goods. qty 1..SHOP_MAX_QTY. Success / error toasts; the trader's S2C `trader` is re-sent after a trade.
  /** Buy qty units (≤ its stock) for traderBuyTotal coins. Refused without the coins or when it does not fit in the inventory. */
  | { t: 'shopBuy'; item: ItemId; qty: number; npc: string }
  /** Sell qty units for traderSellTotal coins. Refused when not held, the trader is overstocked, or the coins do not fit. */
  | { t: 'shopSell'; item: ItemId; qty: number; npc: string }
  // --- towns
  /** Create a town; needs character level ≥ TOWN_MIN_LEVEL. */
  | { t: 'townCreate'; name: string }
  /** Mayor only; the player must be online and not in a town. */
  | { t: 'townInvite'; name: string }
  | { t: 'townAccept'; id: string }
  | { t: 'townDecline'; id: string }
  /** Leave the town. If the mayor leaves, the oldest remaining member becomes mayor; an empty town is removed. */
  | { t: 'townLeave' }
  /** Mayor only. */
  | { t: 'townKick'; name: string }
  // --- player list and direct trade (trade.ts; usable anywhere in the world)
  /** Request the player list; the server replies `players`. The client re-sends it every PLAYER_LIST_REFRESH_SEC while the list is open. */
  | { t: 'players' }
  /**
   * Invite an online player (username) to trade. Refused (error toast) for yourself, offline players, while either
   * side is in a trade, or within TRADE_INVITE_COOLDOWN_SEC of your last invite. A new invite replaces your older one.
   * Success: info toast; the target gets S2C `tradeInvite`.
   */
  | { t: 'tradeInvite'; name: string }
  /** Accept an invitation within TRADE_INVITE_SEC: both sides get S2C `trade` with an empty window. */
  | { t: 'tradeAccept'; id: string }
  /** Decline an invitation: the inviter gets a toast. */
  | { t: 'tradeDecline'; id: string }
  /**
   * Replace your whole offer in the open trade. The server merges it (mergeOffer) and refuses it (error toast,
   * offer unchanged) with more than TRADE_MAX_SLOTS entries or items you do not hold (holdsOffer). Accepted:
   * rev + 1, both ready flags cleared, `trade` to both sides. An empty list clears the offer.
   */
  | { t: 'tradeOffer'; items: Slot[] }
  /**
   * Set or clear your ready flag for offer revision `rev` (ignored when rev is not the current one). When both
   * sides are ready the server swaps the goods (applyTrade) and the trade ends with `trade: null` + a success
   * toast; if a side no longer holds its offer or has no room, nothing moves, both flags clear and both get a toast.
   */
  | { t: 'tradeReady'; ready: boolean; rev: number }
  /** Cancel the open trade (both sides get `trade: null` and a toast), or withdraw your pending invitation. */
  | { t: 'tradeCancel' }
  // --- dungeons (dungeon.ts)
  /**
   * Enter the dungeon behind gate `id` (Landmark kind 'dungeon', active, within INTERACT_RANGE of its tile, alive).
   * floor: 1..reached (missing = the deepest floor reached; 1 when nobody went in yet). Reply: a `welcome` with `dungeon`.
   */
  | { t: 'dungeonEnter'; id: string; floor?: number }
  /** Go down the stairs of the current floor: within INTERACT_RANGE of DungeonView.stairs, floor cleared. Reply: `welcome` of the next floor. */
  | { t: 'dungeonDown' }
  /** Leave the dungeon (from anywhere inside, alive): back to the gate's tile in the open world. Reply: a plain `welcome`. */
  | { t: 'dungeonLeave' }
  // ---- Atlas 2026-12-18 (atlas.ts)
  /** E at a lair entrance (INTERACT_RANGE): active = enter its instance (S2C welcome with dungeon.lair); cleared = enter its dungeon (like dungeonEnter on "dg_<id>", floor picker if reached > 1). */
  | { t: 'lairEnter'; id: string; floor?: number }
  /** Claim the own reward of a cleared lair, at its entrance (INTERACT_RANGE). Once per eligible player. */
  | { t: 'lairClaim'; id: string }
  /** E at an NPC (NPC_TALK_RANGE): S2C npcDialog. */
  | { t: 'npcTalk'; id: string }
  /** Use an NPC service from its dialog ('heal' medic, 'reveal' scout; 'shop' and 'smith' just open client panels). */
  | { t: 'npcService'; npc: string; service: 'heal' | 'reveal' | 'workshop' | 'train' | /** Stand with a border patrol (skirmish.ts). */ 'side' }
  /** A tribute to a faction envoy (S2C npcDialog.tribute): reputation, a few times a world day. */
  | { t: 'npcTribute'; npc: string }
  // Rework phase 7 (npcSocial.ts). All need NPC_TALK_RANGE and an NPC free to talk; answered by S2C npcDialog (and social).
  | { t: 'npcTopic'; npc: string; topic: NpcTopic }
  /** One item from bag slot `slot` as a gift. */
  | { t: 'npcGift'; npc: string; slot: number }
  | { t: 'npcCourt'; npc: string; act: 'confess' | 'promise' | 'breakup' }
  /** Bạn thân: a small present from them. Partner: their care for the day. */
  | { t: 'npcFavor'; npc: string; act: 'keepsake' | 'care' }
  | { t: 'npcDate'; npc: string; plan: DatePlanId }
  /** Reply 0..2 to the open date scene (`step` must match). */
  | { t: 'npcDateAnswer'; npc: string; step: number; choice: number }
  /** Boat captain: travel to FerryStop.loc. */
  | { t: 'npcFerry'; npc: string; to: string }
  /** Help an injured or fallen NPC within NPC_HELP_RANGE: uses the first NPC_HELP_ITEMS item in the bag (npcAi.ts). */
  | { t: 'npcHelp'; id: string }
  /** Repair a settlement fixture within FIXTURE_REPAIR_RANGE (FIXTURES repair cost, npcAi.ts). */
  | { t: 'fixtureRepair'; id: string }
  /** Accept an offered side quest (at its giver), give one up, or turn in a finished one at its giver. */
  | { t: 'questAccept'; id: string }
  | { t: 'questAbandon'; id: string }
  | { t: 'questTurnIn'; id: string }
  /** Repair a broken bridge (BRIDGE_REPAIR_COST, within BRIDGE_REPAIR_RANGE of any of its tiles). */
  | { t: 'bridgeRepair'; id: string }
  /** Read a lore note (INTERACT_RANGE): S2C lore. */
  | { t: 'noteRead'; id: string }
  | ({ t: 'admin' } & AdminCommand)
  | { t: 'ping'; n: number }
  // Economy round 2026-12-18 (agent E, traders.ts): open the shop of trader NPC `npc` (in talk range): S2C trader.
  | { t: 'traderOpen'; npc: string }
  // ---- Interiors 2026-12-23 (interiors.ts). While in a room, `build` and `place` mean this room (rot used), else outdoors.
  /** Go in: a site building ("bd<n>") or a house (core id), within DOOR_RANGE of its apron tile. Reply: welcome with interior. */
  | { t: 'enter'; id: string }
  /** Leave by the front door, within DOOR_RANGE of the exit tile. Reply: a plain welcome (on the apron tile). */
  | { t: 'leave' }
  /** Take the stairs of this floor to floor `to` (within DOOR_RANGE of them). */
  | { t: 'stairs'; to: number }
  /** Next level of the own house (at its door or inside). */
  | { t: 'houseUpgrade' }
  /** Repair the house (at its door or by the exit): as much as the bag pays for. */
  | { t: 'houseRepair' }
  | { t: 'houseAccess'; visit?: HouseAccess['visit']; town?: boolean; guest?: { name: string; right: HouseRight | null } }
  /** Move a piece of furniture of this floor ('build' right). */
  | { t: 'furnMove'; id: string; x: number; y: number; rot: number }
  // --- playing together (party.ts)
  | { t: 'partyInvite'; name: string }
  | { t: 'partyAnswer'; id: string; yes: boolean }
  | { t: 'partyLeave' }
  /** Leader only. */
  | { t: 'partyKick'; key: string }
  | { t: 'partyLead'; key: string }
  | { t: 'partyLoot'; loot: PartyLoot }
  | { t: 'partyQuest'; id: string | null } // start an offer; null = drop the running one
  /** Owner only; `guest` adds (on) or removes an account by name. */
  | { t: 'buildingShare'; id: string; mode?: ShareMode; guest?: { name: string; on: boolean } }
  /** Put `qty` of an item the next level still needs into the fund of a house (core id) or crafting building in range. */
  | { t: 'fundGive'; id: string; item: ItemId; qty: number };

// ---------------------------------------------------------------- Server -> Client

export type S2C =
  /**
   * Sent right after connecting, and to everyone whenever open / adminOnline / online changes.
   * autoClose is only included for the admin.
   */
  | {
      t: 'status';
      username: string;
      isAdmin: boolean;
      open: boolean;
      adminOnline: boolean;
      online: number;
      autoClose?: boolean;
    }
  /** World is open and this player enters it (on connect while open, or when the admin opens it). */
  | {
      t: 'welcome';
      you: string; // own player id
      w: number;
      h: number;
      /** w*h chars, row-major (index y*w+x), atlas.ts terrainChar (charTerrain to decode). */
      terrain: string;
      dayFraction: number;
      /** Real seconds of one full day + night (for "trời tối sau m:ss" countdowns). */
      cycleSeconds: number;
      time: TimeState;
      x: number; // own spawn position
      y: number;
      /** Open world: only the nodes of the chunks listed in `chunks` (NODE_CHUNK, chunk index cy * ceil(w / NODE_CHUNK) + cx). Dungeon / lair maps: none. */
      nodes: NodeState[];
      chunks?: number[];
      buildings: BuildingState[];
      me: SelfState;
      landmarks: Landmark[];
      town: TownInfo | null;
      // ---- Atlas (open world only; missing on a dungeon / lair map)
      /**
       * Lean clients (streaming.ts): `terrain` is '' and this is the terrain around the player they do not have yet; `buildings` holds the
       * near ones, every house and the own ones. regions, sites and decor come once per connection and layer.
       */
      ground?: GroundChunk[];
      /** Region grid, one char per REGION_CELL² cell (atlas.ts regionAt). */
      regions?: string;
      /** Explored cells, own ∪ town (encodeBits of a (w / EXPLORE_CELL) × (h / EXPLORE_CELL) bitset, row-major). */
      explored?: string;
      /** Known locations (own ∪ town ∪ start-known). */
      locations?: MapLocation[];
      /** Known lairs, with per-player claimable / claimed. */
      lairs?: LairState[];
      /** NPCs of known friendly locations. */
      npcs?: NpcState[];
      /** Every bridge (broken or not) of the world: bridges are not secret. */
      bridges?: BridgeState[];
      /**
       * Present = this welcome is a dungeon floor (terrain = the floor map, no nodes, buildings or landmarks).
       * Missing = the open world. The client builds a fresh game view on every welcome.
       */
      dungeon?: DungeonView;
      /** Present = this welcome is a room (interiors.ts): terrain = the room, buildings = its furniture, npcs = who is inside. */
      interior?: InteriorView;
      /** Open world: every enterable building (their outsides are no secret). */
      sites?: SiteBuilding[];
      /**
       * Open world: the layer the receiver is on. `terrain` then holds only that layer's rows (LAYERS[layer].y .. + h, full width w);
       * the client fills every other row with Terrain.Mountain. w × h stay the whole grid, all coordinates are grid coordinates.
       */
      layer?: LayerId;
      /** Known links of that layer. */
      links?: LayerLink[];
      /** Street furniture and ruins of that layer (decor.ts), never changes. */
      decor?: CityDecor[];
      /** Shrines, trial grounds, cleansing altars and seals of that layer. */
      spots?: SpotState[];
    }
  /** All spots of the receiver's layer again (a seal was restored). */
  | { t: 'spots'; spots: SpotState[] }
  | { t: 'links'; links: LayerLink[] }
  /**
   * Answer to mapLayer: terrain as in welcome (that layer's rows, full width; '' when asked with `have`), explored = the bitset of the
   * whole grid as in welcome, plus what the receiver knows there. sites / npcs: that layer's only, for the city maps.
   */
  | { t: 'mapLayer'; layer: LayerId; terrain: string; explored: string; locations: MapLocation[]; lairs: LairState[]; links: LayerLink[]; /** Lean clients, instead of terrain: explored chunks they do not have yet. */ ground?: GroundChunk[]; sites?: SiteBuilding[]; npcs?: NpcState[] }
  /** Reputation of every faction (after welcome and on change), why = short text for the notice. */
  | { t: 'rep'; rep: Record<FactionId, number>; change?: { f: FactionId; n: number; why: string }; /** Points taken today per capped source (REP_SOURCES day). */ today?: Partial<Record<FactionId, Partial<Record<RepSource, number>>>> }
  /** Every rival pair (factions.ts, server diplomacy.ts): after welcome and when one changes. */
  | { t: 'tension'; pairs: TensionView[] }
  | { t: 'faith'; v: FaithView }
  /** The running trial (trials.ts); null = over. */
  | { t: 'trial'; v: TrialView | null }
  /** A sensing blessing shows these for a while. */
  | { t: 'sense'; v: SenseView }
  /** The room the receiver is in changed (house level, access, style); same map size, `terrain` when it changed. */
  | { t: 'interior'; v: InteriorView; terrain?: string }
  /** Own house: to the owner after welcome and on every change. */
  | { t: 'house'; h: HouseState | null }
  /**
   * ~SNAPSHOT_HZ. Players (including self) and monsters within VIEW_RANGE.
   * treasures: hidden chests within TREASURE_SEE_RANGE of this player (missing = none).
   */
  /** The same as differences, for lean clients (streaming.ts SnapDecoder turns it back into `snap`). */
  | SnapDelta
  /** Lean clients: more terrain of the receiver's layer (or, after mapLayer, of the asked one). */
  | { t: 'ground'; chunks: GroundChunk[] }
  /** Numbers for the developer overlay, once a second while C2S perf is on. */
  | { t: 'perf'; v: PerfView }
  | { t: 'snap'; time: TimeState; players: PlayerState[]; monsters: MonsterState[]; me: SelfState; minions?: MinionState[]; treasures?: TreasureState[]; notes?: NoteState[]; npcs?: NpcLive[] } // npcs: living NPCs in view (npcAi.ts)
  // --- living NPCs and settlement defense (2026-12-21, npcAi.ts)
  /** Settlement fixtures of a known location: full list at welcome / discovery, then the changed ones. */
  | { t: 'fixtures'; list: FixtureState[] }
  /** Settlement alert started / changed for a player within NPC_FULL_RANGE; null = over (for `loc`). */
  | { t: 'settlementAlert'; loc: string; alert: SettlementAlert | null }
  /** Node added or its hp changed. */
  | { t: 'node'; node: NodeState }
  | { t: 'nodeGone'; id: string }
  /** Building added or changed (hp, core level, core town). */
  | { t: 'building'; b: BuildingState }
  | { t: 'buildingGone'; id: string }
  /** channel missing = 'all'. `from` is the sender's display name (nickname if set, else username). */
  | { t: 'chat'; from: string; text: string; system?: boolean; channel?: ChatChannel }
  /**
   * Visual effect.
   * dmg / heal: floating number at x,y. text: floating text (e.g. "+3 🌳", "+15 XP"), usually only to the actor.
   * telegraph: warning circle of radius r at x,y for dur seconds (boss slam), then the hit lands.
   * shot: projectile from x,y to x2,y2 (house turret or a player's bow).
   */
  | { t: 'fx'; kind: FxKind; x: number; y: number; amount?: number; text?: string; r?: number; dur?: number; x2?: number; y2?: number; a?: number; /** Colours / shape family of a skill (class data SkillFx), on any kind. */ skin?: SkillFx; /** arrow / bolt: picture (default by skin), size (1 = normal), thrown in an arc, the monster it follows, number of a straight shot that a shotEnd may stop. */ v?: VfxShape; k?: number; arc?: 1; to?: string; id?: number; /** dmg / crit: element of the hit and how the target took it (bestiary). */ elem?: Element; eff?: 'weak' | 'resist' | 'immune' }
  /** Server moved the player (rejected move, respawn, admin): client must snap its local position here. */
  | { t: 'correct'; x: number; y: number }
  | { t: 'toast'; text: string; level?: 'info' | 'error' }
  /** Treasure opening progress for this player: show a bar for dur seconds. dur 0 = finished or cancelled. */
  | { t: 'opening'; id: string; dur: number }
  /**
   * Big center-screen announcement: level up, Blood Moon, boss spawned / defeated, raid survived,
   * and the v3 story beats: dusk ("🌙 Đêm thứ N"), dawn ("☀️ Ngày N"), fence broken, leaving home on days 1–2.
   */
  | { t: 'banner'; kind: BannerKind; text: string; sub?: string }
  /** A released wheel (already saved): start angle and speed at the release; the disc stops on `tier` (rank) or `talent` (talent). */
  | { t: 'wheel'; stage: SpinStage; start: number; speed: number; tier: Tier; talent?: TalentId }
  /** A smithing job (or an NPC order, xp 0) is finished: the made slot, smith XP gained, levels gained. */
  | { t: 'smithDone'; slot: Slot; xp: number; levels: number }
  /** Answer to AdminCommand inspect: a readable multi-line summary of a player's progression. */
  | { t: 'adminInspect'; name: string; text: string }
  /** Sent just before the server closes the socket with a CloseCode. */
  | { t: 'kicked'; reason: string }
  | { t: 'pong'; n: number }
  // --- chests
  /** Contents of the open chest (length = BuildingDef.container). */
  | { t: 'container'; id: string; slots: (Slot | null)[] }
  /** The open chest was closed by the server (destroyed, out of range, access lost). */
  | { t: 'containerClosed'; id: string }
  // --- market
  /** All open listings plus this player's own sold, unclaimed ones. Newest first. */
  | { t: 'market'; listings: MarketListing[] }
  /** Listings changed; a client with the market panel open should send `market` again. */
  | { t: 'marketDirty' }
  // --- towns
  /** Own town info, sent on welcome and whenever it changes (null = no town). */
  | { t: 'town'; town: TownInfo | null }
  /** Invitation to join a town. */
  | { t: 'townInvite'; id: string; name: string; from: string }
  | { t: 'party'; party: PartyView | null }
  | { t: 'partyInvite'; id: string; from: string; members: number; sec: number }
  // --- player list and trade
  /** The player list: online players first (nearest first), then offline ones by name. Includes yourself. */
  | { t: 'players'; list: PlayerListEntry[] }
  /** Someone invites you to trade: `from` is their username, `fromName` their display name. Expires after TRADE_INVITE_SEC. */
  | { t: 'tradeInvite'; id: string; from: string; fromName: string }
  /**
   * The open trade window: sent to both sides on start and after every change. null = the trade is over
   * (done, cancelled, the other side left); a toast says why.
   */
  | { t: 'trade'; trade: TradeState | null }
  // --- world
  | { t: 'landmark'; lm: Landmark }
  /** A landmark is gone (a dungeon gate closed). */
  | { t: 'landmarkGone'; id: string }
  /** The dungeon floor the player is on changed (see DungeonView). Only sent while on a dungeon floor. */
  | { t: 'dungeon'; d: DungeonView }
  // ---- Atlas 2026-12-18 (atlas.ts)
  /** More resource node chunks (the player moved); the client replaces what it had for those chunks. */
  | { t: 'nodeChunks'; chunks: { c: number; nodes: NodeState[]; /** Lean clients: the buildings standing there. */ b?: BuildingState[] }[]; /** Chunks to forget, with what stands there (never houses or own buildings). */ drop?: number[] }
  /** Terrain changed (a bridge was repaired): [x, y, Terrain] triples. */
  | { t: 'terrainPatch'; tiles: [number, number, number][] }
  /** Newly explored cells (by the player or a town mate). */
  | { t: 'explore'; cells: number[] }
  /** A location became known (by: who found it when a town mate / NPC / map revealed it), with its lairs and NPCs. */
  | { t: 'locationFound'; loc: MapLocation; by?: string; /** Told where it is (scout, Old map): the client points the way there. */ guide?: true; lairs?: LairState[]; npcs?: NpcState[] }
  /** A known lair changed (status, inside, left, claimable / claimed for this player). */
  | { t: 'lair'; lair: LairState }
  /** A bridge changed (repaired). */
  | { t: 'bridge'; b: BridgeState }
  /** NPC dialog (reply to npcTalk; re-sent after a quest action at that NPC). */
  | {
      t: 'npcDialog';
      npc: string;
      name: string;
      role: NpcState['role'];
      text: string;
      /** Quests of this NPC for the receiver: offers, active (progress), ready to turn in. */
      quests: QuestView[];
      services: { /** smith: upgrades, NPC repair (repairItem npc) and forging (npcForge). */ id: 'heal' | 'reveal' | 'shop' | 'smith' | 'workshop' | 'train' | /** Stand with this side of a border skirmish. */ 'side' | /** Client opens the class tree at the next branches. */ 'classes'; label: string; cost?: number; /** Unavailable now, and why (npcAi.ts). */ closed?: string }[];
      // Rework phase 7 (npcSocial.ts); persona = npcPersona({ id: npc, name, role }).
      look: number;
      /** Peoples (races.ts, factions.ts): missing = human persona; `rep` = the receiver's reputation with `faction`. */
      race?: import('./races').RaceId;
      g?: 'm' | 'f';
      ages?: import('./npcSocial').NpcAgeGroup;
      faction?: import('./factions').FactionId;
      rep?: number;
      /** Shown job instead of the role name ("Nữ hoàng", "Sứ giả"). */
      title?: string;
      /** Envoy of a faction: what C2S npcTribute costs now (`why` = not today). */
      tribute?: { item: ItemId; count: number; points: number; why?: string };
      mood: NpcMood;
      social: SocialEntry;
      actions: SocialActions;
      /** Points just gained or lost by the action this dialog answers. */
      gain?: number;
      date?: DateSceneView;
      /** Captain only. */
      ferry?: FerryStop[];
    }
  /** Everyone the receiver has met (after welcome, and whenever an entry changes: only the changed ones, `full` = whole list). */
  | { t: 'social'; list: SocialEntry[]; full?: true }
  /** The receiver's side quests (offers they saw, active, ready, done), whenever they change. */
  | { t: 'quests'; list: QuestView[] }
  /** A lore note's text (reply to noteRead). */
  | { t: 'lore'; id: string; title: string; text: string }
  /** NPC changes (facing, quest marks for the receiver). */
  | { t: 'npcs'; list: NpcState[] }
  // Lifecycle (agent T, 2026-12-18; shared/lifecycle.ts)
  /** Permadeath: this character is dead for good; the death screen (C2S respawn = start over as a new character). */
  | { t: 'death'; info: DeathInfo }
  /** Night raid reports of the own home (at dawn when online, else on the next login), oldest first. */
  | { t: 'raidReport'; reports: RaidReport[] }
  /** Admin: registration mode, invite codes, accounts waiting for approval. */
  | { t: 'adminAccounts'; mode: RegistrationMode; invites: InviteView[]; pending: PendingAccountView[] }
  // Economy round 2026-12-18 (agent E, traders.ts): a trader's shop (reply to traderOpen, re-sent after trades and
  // restocks while open). region = region of its settlement; locName = settlement name.
  | { t: 'trader'; npc: string; name: string; region: RegionId; locName: string; stock: TraderStockEntry[]; /** Final multipliers of this player on the buy and sell totals (talents, friendship, reputation). */ buy: number; sell: number };
