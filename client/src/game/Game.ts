/**
 * One game session (from `welcome` until the world closes / the socket drops).
 * Owns the canvas, HUD, panels and input; predicts own movement; interpolates everyone else.
 */
import { exteriorStats } from './art/exteriors';
import { NO_BUILD_KINDS, NO_BUILD_MARGIN, SPRINT_MULT, SPRINT_STAMINA_FRAC, buildRestriction, type BuildSpots } from '../../../shared/index'; // agent W (2026-12-18)
import { Sprint } from './sprint'; // agent W (2026-12-18)
import { WORKSHOP_RANGE, type SocialEntry, type WorkshopPass } from '../../../shared/index'; // rework phase 7
import { WAYSTONE_RANGE, ZONES, gateLevelAt, zoneAt, type ZoneId } from '../../../shared/index'; // rework phase 5
import { NPC_ROLES as HUD_NPC_ROLES, TREASURES as HUD_TREASURES } from '../../../shared/index'; // HUD redesign: interaction prompt
import type { BuildView, PromptLine, RoomBarView } from '../ui/hud';
// Interiors 2026-12-23 (shared/interiors.ts): rooms, doors, the player house.
import {
  DOOR_RANGE,
  FURNITURE_MENU,
  HOUSE_FLOOR_NAMES,
  HOUSE_FOOT,
  HOUSE_LEVELS,
  HOUSE_NEED,
  HOUSE_REPAIR,
  circleHitsTile,
  furnitureBlocks,
  furnitureDist,
  furnitureSize,
  furnitureTiles,
  houseApron,
  houseLevel,
  placeWhere,
  roomPlacementError,
  type HouseState,
  type InteriorView,
  type NpcState,
  type QuestView,
  type SettlementAlert,
  type SiteBuilding,
} from '../../../shared/index';
import { ZoneTracker } from './zoneHud';
import { ITEMS as REALM_ITEMS, FALLEN_GODS, GODS, LINK_KINDS, LINK_RANGE, UNDERWATER_RANGE, LAYER_ORDER, MAP_H, MAP_W, WORLD_H, finalPrice, groundMove, layerAt, layerOfZone, relDiscount, type FactionId, type LayerLink } from '../../../shared/index'; // races and layers
import { blessingLeft, blessingOf, civ, civFor, factionLabel, factionOf, isUsable, onRep, repOf } from './civ';
import { TrialOverlay } from './trialOverlay';
import { PeoplesPanel } from '../ui/peoples';
import { FaithPanel } from '../ui/faith';
import { FieldRepairPanel } from '../ui/fieldRepair';
import { onMapLayer } from '../ui/atlasUi';
import { linkZone } from '../ui/map/route';
import { WaystonePanel } from '../ui/waystone';
import {
  ART_IDS,
  ART_SLOT,
  COMBAT_PERKS,
  WEAPON_ARTS,
  artRank,
  gatherTool,
  wornActive,
  type ActionState,
  type AttackMove,
  type NodeState as ResourceNode,
  type WeaponCat,
  BUILDINGS,
  DRINK_COOLDOWN_SEC,
  DRINK_RANGE,
  HIT_RANGE,
  HIT_STAMINA_COST,
  HOTBAR_SIZE,
  INTERACT_RANGE,
  INV_SIZE,
  INV_MAX,
  RARITIES,
  hasRarity,
  slotRarity,
  ITEMS,
  MONSTERS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  POS_SEND_HZ,
  SKILLS,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  STATION_RANGE,
  STORY,
  NO_CLASS_NAME,
  TALENTS,
  AWAKEN_LEVEL,
  CLASSES,
  TRADE_INVITE_SEC,
  NODES,
  MONSTER_TIERS,
  STATUSES,
  MIN_COOLDOWN_MULT,
  barSkill,
  classTitle,
  statusCooldownMult,
  statusPower,
  atRank,
  computePower,
  gearStats,
  skillAllowed,
  skillDamageType,
  statusMoveMult,
  withPower,
  clockLabel,
  countItem,
  FIXTURE_REPAIR_COOLDOWN,
  NPC_HELP_ITEMS,
  gameHour,
  hitCooldown,
  monsterScale,
  raidBuildingDamage,
  talentLabel,
  talentBlock,
  TALENT_ORDER,
  skillUpgradeCost,
  skillOfScroll,
  skillLearnBlock,
  rankSkillMaxLevel,
  isNight,
  moveCircle,
  nearWater,
  removeItem,
  talentEffects,
  marketOrderLimit,
  weaponStats,
  slotDur,
  slotQuality,
  eqOf,
  QUALITIES,
  slotMaxDur,
  usableSlot,
  DUR_WARN,
  EQ_PARTS,
  isCraftStation,
  stationLevel,
  BODY_NORMAL,
  CHAPTERS,
  EXHAUSTED_MOVE,
  FISH_RANGE,
  REST_MAX,
  Terrain,
  BLUEPRINTS,
  canAfford,
  canPlaceOnTile,
  isSeaWater,
  BUILD_MENU,
  BUILD_LIMIT,
  BUILD_RANGE,
  adjustedBuildCost,
  BRIDGE_REPAIR_RANGE,
  BOAT_ITEM,
  EXPLORE_CELL,
  NPC_TALK_RANGE,
  REGION_CELL,
  REPAIR_RANGE,
  SMITH_RANGE,
  blockingClaim,
  buildableTerrain,
  decodeBits,
  isFreshWaterTerrain,
  setBit,
  terrainSpeed,
  HOUSE_MAX_LEVEL,
} from '../../../shared/index';
import type {
  PartyMemberView,
  PartyView,
  ClassStage,
  MonsterKind,
  OwnSkill,
  BuildingType,
  AdminCommand,
  BuildingState,
  C2S,
  ChatChannel,
  DungeonView,
  Inventory,
  ItemId,
  Landmark,
  NodeKind,
  PlayerState,
  S2C,
  SelfState,
  SkillId,
  CraftStation,
  TalentEffects,
  TimeState,
  TownInfo,
  TradeState,
  Slot,
  WeaponStats,
  WeaponTrait,
  ClassId,
  Look,
  PowerStats,
  StatusInst,
  Mover,
  LairState,
  NoteState,
} from '../../../shared/index';
import {
  atlasPanels,
  onLairEvent,
  onLocationFound,
  onLore,
  onNpcDialog,
  onQuests,
  openMap,
  openQuestLog,
  type AtlasHost,
  type ClientAtlas,
} from '../ui/atlasUi';
import { AdminPanel } from '../ui/admin';
import { ChangelogPanel, changelogUnseen } from '../ui/changelog';
import { JournalPanel } from '../ui/journal';
import { BestiaryPanel, noteSeen } from '../ui/bestiary'; // rework phase 6
import { MonsterCard } from '../ui/monsterInfo';
import { StructurePanel } from '../ui/structure';
import { PlacementGhost } from './placement';
import { CharacterPanel } from '../ui/character';
import { ClassTreePanel, evolutionCtx, evolutionsReady, trialProgress } from '../ui/classPath';
import { skillCooldown, spendNeed, statusEffect } from '../ui/classText';
import { ClassPicker } from '../ui/classPicker';
import { SmithNpcPanel, jobOut } from '../ui/smith';
import type { SmithDeps } from '../ui/smith';
import { CombatMeter } from '../ui/combatMeter';
import type { GearWarning } from '../ui/hud';
import { setBlueprintContext, setItemContext, setProgressContext } from '../ui/items';
import { ChatOverlay, type ChatStore } from '../ui/chat';
import { ChestPanel } from '../ui/chest';
import { BuildPanel } from '../ui/build';
import { StationPanel } from '../ui/station';
import { NpcPanel } from '../ui/npc';
import { SocialPanel } from '../ui/social';
import { DungeonHud, GatePanel } from '../ui/dungeon';
import { perfOverlay, type PerfSource } from '../ui/perf';
import { roomFade } from '../ui/roomFade';
import { RoomRenderer } from './renderRoom';
import { HelpPanel } from '../ui/help';
import { HousePanel } from '../ui/house';
import { Hud, type MenuId, type SettlementView, type StatusChip, type StoryView, type TargetView } from '../ui/hud';
import { InventoryPanel } from '../ui/inventory';
import { MarketPanel } from '../ui/market';
import { Minimap } from '../ui/minimap';
import { Panel } from '../ui/panel';
import { PlayersPanel } from '../ui/players';
import { ShopPanel } from '../ui/shop';
import { SkillBar, SkillPanel, placeOnBar, skillCostText, type SkillSlotView } from '../ui/skills';
import { TalentPanel } from '../ui/talents';
import { TalentWheel } from '../ui/wheel';
import { toast } from '../ui/toast';
import { checkGuide, currentGuide, loadGuide } from './guide';
import { hideTip } from '../ui/tooltip';
import { TownPanel, type PendingInvite } from '../ui/town';
import { TradePanel } from '../ui/trade';
import type { PartyInviteView } from '../ui/party';
import { shareable, type ShareDeps } from '../ui/share';
import { el, isTyping } from '../util/dom';
import { readPref, writePref } from '../util/session';
import { INTERP_DELAY_MS, newMonster, newRemotePlayer, syncMinions, type MinionView, type MonsterView, type PlayerView, type RemotePlayer } from './entities';
import { LiveNpcs, helpItem, repairCost } from './npcs';
import { FxLayer, type FxHint } from './fx';
import { Input } from './input';
import { screenDirToWorld } from './iso';
import { Renderer, gateLeft, monsterRadius, viewSquare, type HitBlock, type Hover, type Scene } from './render';
import { TouchControls, isTouchDevice } from './touch';
import { actionOf, isDown, loadBindings, onBindings, setTouchNames, withKeys, type Action } from './bindings';
import { ActionClient, moveCat } from './combat';
import { play, wakeSound, type Sfx } from './sound';
import { ownAct, remoteAct, type ActAnim } from './entities';
import { Treasures } from './treasures';
import { showDeathScreen, showRaidReports } from '../ui/lifecycle';
import { groundStore } from './groundStore';
import { ClientWorld } from './world';

export type Welcome = Extract<S2C, { t: 'welcome' }>;
export type Status = Extract<S2C, { t: 'status' }>;
/** Messages the App forwards to the game. */
export type GameMsg = Extract<
  S2C,
  {
    t:
      | 'snap'
      | 'node'
      | 'nodeGone'
      | 'building'
      | 'buildingGone'
      | 'fx'
      | 'correct'
      | 'container'
      | 'containerClosed'
      | 'market'
      | 'marketDirty'
      | 'town'
      | 'townInvite'
      | 'landmark'
      | 'opening'
      | 'players'
      | 'tradeInvite'
      | 'trade'
      | 'landmarkGone'
      | 'dungeon'
      | 'wheel'
      | 'adminInspect'
      | 'nodeChunks'
      | 'terrainPatch'
      | 'explore'
      | 'locationFound'
      | 'lair'
      | 'bridge'
      | 'npcDialog'
      | 'interior' // rooms (interiors.ts)
      | 'house'
      | 'social' // rework phase 7
      | 'quests'
      | 'lore'
      | 'npcs'
      | 'fixtures' // living NPC round (settlement defense visuals)
      | 'settlementAlert' // living NPC round
      | 'smithDone' // blacksmithing
      | 'party' // rework phase 8 (party.ts)
      | 'partyInvite'
      | 'trader' // economy round (agent E)
      | 'death' // lifecycle (agent T)
      | 'raidReport' // lifecycle (agent T)
      | 'adminAccounts' // lifecycle (agent T)
      | 'spots' // races and layers
      | 'links'
      | 'mapLayer'
      | 'rep'
      | 'tension'
      | 'faith'
      | 'trial'
      | 'sense';
  }
>;
type Snap = Extract<S2C, { t: 'snap' }>;

export interface GameDeps {
  send(msg: C2S): void;
  chat: ChatStore;
  status: Status;
  getPing(): number | null;
  /** Characters received on this connection. */
  getReceived(): number;
  logout(): void;
}

/** What a map switch (a new welcome = a new Game) must not lose, because the server does not send it again. */
export interface GameCarry {
  quests: QuestView[];
  nicks: Map<string, string>;
  seenAt: Map<string, number>;
  wheelLater: boolean;
  lastCombatAt: number;
  alerts: Map<string, SettlementAlert>;
  party: PartyView | null;
  partyInvites: PartyInviteView[];
}

/** A door in reach outdoors: a building of the map, or a player house. */
type DoorNear = { dist: number; site: SiteBuilding; core?: undefined } | { dist: number; site?: undefined; core: BuildingState };

type PanelName =
  | 'smith'
  | 'inventory'
  | 'character'
  | 'tree'
  | 'build'
  | 'station'
  | 'talents'
  | 'skills'
  | 'chest'
  | 'house'
  | 'town'
  | 'players'
  | 'trade'
  | 'market'
  | 'shop'
  | 'admin'
  | 'help'
  | 'map'
  | 'gate'
  | 'peoples'
  | 'faith'
  | 'fieldRepair'
  | 'structure'
  | 'journal'
  | 'changelog'
  | 'npc'
  | 'quests'
  | 'lore'
  | 'waystone'
  | 'bestiary'
  | 'social';

/**
 * Isometric camera (2.5D update, 2026-12-17): the game view stays a square (viewSquare, black around it, HUD inside);
 * the camera follows the own player smoothly (frame-rate independent exponential smoothing, CAM_FOLLOW per second),
 * snaps on welcome / correct / respawn / long jumps, and is clamped to the map. The mouse wheel zooms again (the new
 * spec asks for it): `tilesAcross` tiles fit across the view, TILES_DEFAULT by default, TILES_MIN..TILES_MAX, eased,
 * saved in localStorage 'wso_iso_tiles'. Zoom only changes the view, never gameplay (ranges, aggro, fog stay in
 * world tiles). History: before the isometric view the camera was top-down with a fixed 9 × 9-tile square
 * (VIEW_TILES / viewZoom) and no wheel zoom; earlier the same day 11 tiles, a fixed zoom 1.6, and wheel 0.6..1.6.
 */
const TILES_DEFAULT = 12;
const TILES_MIN = 8;
const TILES_MAX = 18;
const TILES_PREF = 'wso_iso_tiles';
/** Camera follow rate (1/s): about 0.3 tiles behind a walking player. */
const CAM_FOLLOW = 12;
/** Zoom easing rate (1/s). */
const ZOOM_EASE = 12;
/** Camera snaps instead of gliding when it is this far (tiles) from the player. */
const CAM_SNAP_DIST = 6;
/** The camera center stays this many tiles inside the map edge (the map border is water). */
const CAM_EDGE = 3;
/** Entity ground-speed smoothing rate (1/s) for the walk / run animation. */
const SPEED_EASE = 10;
/** The target bar keeps the last hit monster this long. */
const TARGET_KEEP_MS = 8000;
/** The HUD stays in combat mode this long after the last hit taken or dealt (HUD redesign 2026-12-22). */
const COMBAT_HUD_MS = 5000;
/** Optimistic skill cooldowns count until the server confirms them (or this long). */
const SKILL_OPTIMISTIC_MS = 600;
/** Melee / skill target search slack in tiles (remote positions are ~100 ms old). */
const REACH_SLACK = 0.3;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function readTilesPref(): number {
  const v = Number(readPref(TILES_PREF));
  return Number.isFinite(v) && v > 0 ? clamp(v, TILES_MIN, TILES_MAX) : TILES_DEFAULT;
}
const MAX_DT = 0.1;
/** Moved further than this by the server: fade. */
const JUMP_FADE = 20;
const POS_INTERVAL = 1 / POS_SEND_HZ;
const SEL_GRACE_MS = 600;
/** A player seen in a snapshot this recently counts as online (town member list). */
const PARTY_SILENT_MS = 15000;
const SEEN_MS = 15000;
/** Added to the distance of a building that is not shared with us, so E prefers anything else (tiles). */
const LOCKED_LAST = 100;
/** E at the dungeon exit must be pressed twice within this time (players arrive standing on the exit). */
const LEAVE_E_MS = 3000;

export class Game implements Scene {
  // ---- Scene (read by the renderer)
  readonly world: ClientWorld;
  readonly self: PlayerView;
  readonly players = new Map<string, RemotePlayer>();
  readonly monsters = new Map<string, MonsterView>();
  dying: { m: MonsterView; at: number }[] = [];
  readonly minions = new Map<string, MinionView>();
  readonly hitAt = new Map<string, number>();
  time: TimeState;
  /** Global weather from the server; `time.weather` is what this player sees (coast zone: coastWeather). */
  private baseWeather: TimeState['weather'];
  readonly dayFraction: number;
  readonly fx = new FxLayer();
  /** Living NPCs, settlement fixtures and alerts (npcs.ts). */
  readonly live = new LiveNpcs(this.fx);
  /** The wounded NPC or damaged fixture in reach: prompt text, and what E / R would do (updateCare, every frame). */
  careHint: { id: string; kind: 'npc' | 'fixture'; text: string; ok: boolean; dist: number; e: boolean } | null = null;
  private lastFixAt = -1e9;
  hover: Hover | null = null;
  readonly landmarks = new Map<string, Landmark>();
  readonly treasures = new Treasures();
  /** Atlas state (map fog, locations, lairs, NPCs, bridges, notes, side quests); `version` bumps on every change. */
  readonly atlas: ClientAtlas;
  /** Read lore ids (SelfState.lore), for the note glow. */
  loreRead: ReadonlySet<string> = new Set();
  /** Own party (S2C party, about once a second), the other members and everybody's key (Scene), unanswered invitations. */
  private partyView: PartyView | null = null;
  party: readonly PartyMemberView[] = [];
  partyKeys: ReadonlySet<string> = new Set();
  private partyInvites: PartyInviteView[] = [];
  /** Placement mode or standing in a claim: the renderer draws home claims. */
  get showClaims(): boolean {
    return !!this.placing;
  }
  /**
   * The dungeon floor this game shows (welcome.dungeon, replaced by S2C dungeon); null in the open world. A map
   * switch (entering, going down, leaving) is a new `welcome`, i.e. a new Game.
   */
  dungeon: DungeonView | null;
  /** performance.now() when each landmark arrived (gates count Landmark.sec down from there). */
  readonly landmarkAt = new Map<string, number>();
  /** Zone of the own player: banner, hazard chip, Shadowlands darkness, gate colors (rework phase 5). */
  readonly zone: ZoneTracker;
  /** Rework phase 6: target card lines (ui/monsterInfo.ts) and the kind targetView last returned. */
  private readonly monsterCard = new MonsterCard();
  private targetKind: MonsterKind | null = null;
  private readonly waystonePanel: WaystonePanel;
  private lastGateWarnAt = -1e9;

  // ---- own state
  private readonly you: string;
  private px: number;
  private py: number;
  private pa = 0;
  private me: SelfState;
  /** Talent effects (talentEffects). */
  private talents: TalentEffects;
  /** Talent effects with the class / attribute power folded in (withPower): cooldowns, max hp / stamina. */
  private effects: TalentEffects;
  /** Class + attributes + items (computePower), recomputed on every snapshot and hotbar change. */
  private powerStats: PowerStats;
  private powerSig = '';
  /** Own statuses (SelfState.status) as StatusInst with `until` in performance.now() seconds. */
  private myStatus: StatusInst[] = [];
  /** performance.now() of the last own hit / skill on a monster or hp loss (class change needs some calm). */
  private lastCombatAt = -1e9;
  private readonly picker: ClassPicker;
  /** The help card opens after the first-login look instead of under the picker. */
  private helpAfterPick = false;
  /** The Class Awakening choice is open (SelfState.awakenReady; opened by the player: panel O, HUD hint). */
  private awakenOpen = false;
  /** The server protected this awakening choice (SelfState.protect): when that runs out, the choice closes. */
  private awakenGuarded = false;
  /** "🛡️ Đang được bảo vệ" chip over the overlays and the HUD (shared/protection.ts). */
  private readonly protectChip = el('div', { class: 'protect-chip hidden' });
  /** The basic class sent with C2S awaken (the reveal may land before the snapshot with the new line). */
  private awakening: ClassId | null = null;
  /** Awakening wheel overlay (ui/wheel.ts): shown after C2S awaken, or while a result is unseen (reconnect). */
  private readonly wheel: TalentWheel;
  private wheelSeenSent = false;
  /** "Để sau": the wheel does not open by itself again (HUD hint and panel T open it). */
  private wheelLater = false;
  /** The open wheel had protected time: it closes when that runs out. */
  private wheelGuarded = false;
  private talentSig = '';
  private selfSnap: PlayerState | null = null;
  private status: Status;
  private town: TownInfo | null;
  private invites: PendingInvite[] = [];
  private readonly seenAt = new Map<string, number>();
  /** username → nickname, from snapshots (house labels). */
  private readonly nicks = new Map<string, string>();
  /** Real seconds of one day + night (0 = unknown: no countdown). */
  private readonly cycleSeconds: number;
  /** performance.now() when `time` arrived, to extrapolate the clock between snapshots. */
  private timeAt = 0;

  // ---- infra
  private readonly deps: GameDeps;
  private readonly root: HTMLElement;
  /** The square game view inside root: canvas, HUD, chat. */
  private readonly view: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  readonly renderer: Renderer;
  private readonly input: Input;
  private touch: TouchControls | null = null;
  private readonly hud: Hud;
  private readonly chat: ChatOverlay;
  private readonly panels: Record<PanelName, Panel>;
  private readonly smithPanel: SmithNpcPanel;
  private readonly stationPanel: StationPanel;
  /** Relationships by NPC id (S2C social, npcSocial.ts). */
  private readonly social = new Map<string, SocialEntry>();
  /** The workshop of this NPC was just asked for: its panel opens when SelfState.workshop arrives. */
  private wantWorkshop: { npc: string; at: number } | null = null;
  private readonly meter: CombatMeter;
  private readonly adminPanel: AdminPanel;
  private readonly chestPanel: ChestPanel;
  private readonly marketPanel: MarketPanel;
  private readonly playersPanel: PlayersPanel;
  private readonly tradePanel: TradePanel;
  private readonly gatePanel: GatePanel;
  private readonly classTree: ClassTreePanel;
  private readonly skillPanel: SkillPanel;
  private readonly skillBar: SkillBar;
  private readonly offBindings: () => void;
  private readonly minimap: Minimap;
  /** Dungeon box under the top-right buttons (only on a dungeon floor). */
  private readonly dungeonHud: DungeonHud | null = null;
  /** performance.now() when `dungeon` arrived (its gateSec counts down from there). */
  private dungeonAt = 0;
  /** Own house (S2C house); null before it arrives. */
  private house: HouseState | null = null;
  /** performance.now() of the last hp loss of the own house (the HUD card shows "Nhà bị tấn công"). */
  private houseHurtAt = -1e9;
  /** Through a door: no walking or acting until the new welcome (or this time: the server refused). */
  private doorUntil = -1e9;
  /** Scene: the building (site or core id) whose door E opens now; its lamp glows. */
  doorHint: string | null = null;
  /** First E press at the dungeon exit (a second one within LEAVE_E_MS leaves). */
  private leaveEAt = -1e9;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private readonly onResize = () => {
    this.layoutView();
    this.renderer.resize();
  };

  // ---- timing / prediction bookkeeping
  private posTimer = 0;
  private sentX = NaN;
  private sentY = NaN;
  private sentA = NaN;
  /** Attack, guard, dodge, cast and gathering clock of the own player (game/combat.ts). */
  private combat!: ActionClient;
  /** Interact held on something to gather: this node, then the next one in reach. */
  private gathering: string | null = null;
  /** Camera kick: strength in tiles, and when. */
  private kick = { amp: 0, at: -1e9 };
  /** Sprint state (agent W, shared/movement.ts). */
  private readonly sprint = new Sprint();
  private lastWarnAt = -1e9;
  private lastDrinkAt = -1e9;
  private faceOverride: { a: number; until: number } | null = null;
  private pendingSel: { slot: number; at: number } | null = null;
  private lastPanelTick = 0;
  private wasNight: boolean;
  private wasEvening: boolean;
  private wasBloodMoon: boolean;
  private mouseWX = 0;
  private mouseWY = 0;
  private loreSig = -1;
  private readonly mover: Mover = {};

  // ---- camera (world tiles; see the camera comment at the top)
  private camX: number;
  private camY: number;
  private tiles: number;
  private tilesTarget: number;
  private camSnap = true;

  // ---- animation bookkeeping
  /** Previous ground position of every drawn entity (smoothed speed). */
  private readonly prevPos = new WeakMap<object, { x: number; y: number }>();

  // ---- targeting / skills
  /** Hidden treasure under the cursor (right click / E opens it). */
  private hoverTreasure: string | null = null;
  /** Monster last hit (target bar), and when. */
  private targetId: string | null = null;
  private targetAt = -1e9;
  /** skillCd from the last snapshot and when it arrived (counted down locally). */
  private skillCdAt = 0;
  /** Length of the cooldown in progress per skill (for the sweep). */
  private readonly cdMax = new Map<SkillId, number>();
  /** Optimistic cooldown ends (performance.now() ms) right after a cast, until the server confirms. */
  private readonly optimisticCd = new Map<SkillId, number>();
  private optimisticUntil = 0;
  private lastSkillSendAt = -1e9;
  // ---- survival 2026-12-18
  private readonly structPanel: StructurePanel;
  /** Placement mode: the structure type being placed (C → 🏗 Công trình → Đặt), null when off. */
  private placing: BuildingType | null = null;
  private readonly ghost = new PlacementGhost();
  private placeTile: { x: number; y: number; ok: boolean; why: string } | null = null;
  /** Rooms: facing of the piece being placed (R). */
  private placeRot = 0;
  /** World point the ghost hangs on (mouse, or where a finger put it). */
  private placeAt: [number, number] | null = null;
  /** Building tapped last while rearranging (touch). */
  private picked: string | null = null;
  /** Rearranging: pick a piece with a click (`moving` null), then put it down (its type is `placing`). */
  private arranging = false;
  private moving: BuildingState | null = null;
  /** X on a piece asks twice: which one, and when. */
  private takeArm: { id: string; at: number } | null = null;
  private lastWakeAt = -1e9;
  private lastFishAt = -1e9;
  /** Gods: marks of a running trial and of a sensing blessing over the view. */
  private readonly trials = new TrialOverlay();
  private readonly faithPanel: FaithPanel;
  private readonly fieldRepair: FieldRepairPanel;
  private lastBlessAt = -1e9;
  /** Reputation gains of the last moments, shown as one line per faction. */
  private readonly repTally = new Map<FactionId, { n: number; at: number }>();
  /** The first frame sets the zone without a banner for the start zone. */
  private zoneFirst = true;

  constructor(parent: HTMLElement, w: Welcome, deps: GameDeps, carry?: GameCarry) {
    this.deps = deps;
    this.status = deps.status;
    this.shareDeps.username = deps.status.username;
    this.world = new ClientWorld(w.w, w.h, w.terrain, w.layer, !w.dungeon && !w.interior && w.h === WORLD_H ? groundStore() : null);
    if (w.interior) this.world.setRoom(w.interior); // before the furniture: its tiles depend on it
    this.world.setSites(w.sites);
    for (const n of w.nodes) this.world.setNode(n);
    {
      const cellsW = Math.ceil(w.w / EXPLORE_CELL);
      const cellsH = Math.ceil(w.h / EXPLORE_CELL);
      const bytes = Math.ceil((cellsW * cellsH) / 8);
      this.atlas = {
        regions: w.regions ?? '',
        cellsW: Math.ceil(w.w / REGION_CELL),
        cellsH: Math.ceil(w.h / REGION_CELL),
        explored: w.explored ? decodeBits(w.explored, bytes) : new Uint8Array(bytes),
        locations: new Map((w.locations ?? []).map((l) => [l.id, l])),
        lairs: new Map((w.lairs ?? []).map((l) => [l.id, l])),
        npcs: new Map((w.npcs ?? []).filter((n) => !n.gone).map((n) => [n.id, n])), // gone: hidden by a world event (agent W)
        bridges: new Map((w.bridges ?? []).map((b) => [b.id, b])),
        notes: new Map(),
        quests: carry?.quests ?? [],
        version: 1,
        links: new Map((w.links ?? []).map((l) => [l.id, l])),
        decor: w.decor ?? [],
      };
      civFor(deps.status.username, w.me.look?.race);
      civ.spots = w.spots ?? [];
      civ.v++;
    }
    for (const b of w.buildings) this.world.setBuilding(b);
    const t0 = performance.now();
    for (const lm of w.landmarks ?? []) {
      this.landmarks.set(lm.id, lm);
      this.landmarkAt.set(lm.id, t0);
    }
    this.dungeon = w.dungeon ?? null;
    this.dungeonAt = t0;
    this.zone = new ZoneTracker(!this.dungeon && !w.interior);
    if (carry) {
      for (const [k, v] of carry.nicks) this.nicks.set(k, v);
      for (const [k, v] of carry.seenAt) this.seenAt.set(k, v);
      this.wheelLater = carry.wheelLater;
      this.lastCombatAt = carry.lastCombatAt;
      for (const [k, v] of carry.alerts) this.live.alerts.set(k, v);
    }
    this.town = w.town ?? null;
    this.you = w.you;
    this.px = w.x;
    this.py = w.y;
    this.me = { ...w.me, inv: normalizeInv(w.me.inv) };
    this.zone.onSelf(this.me, t0);
    this.talents = talentEffects(this.me.talents ?? {}, this.me.level);
    this.powerStats = this.computeMyPower();
    this.effects = withPower(this.talents, this.powerStats);
    this.setMyStatus(t0Now());
    this.talentSig = `${this.me.level}|${JSON.stringify(this.me.talents ?? {})}`;
    this.time = w.time;
    this.baseWeather = w.time.weather;
    this.timeAt = performance.now();
    this.cycleSeconds = w.cycleSeconds > 0 ? w.cycleSeconds : 0;
    this.dayFraction = w.dayFraction;
    this.wasNight = isNight(w.time.t, w.dayFraction);
    this.wasEvening = this.isEvening(w.time.t);
    this.wasBloodMoon = !!w.time.bloodMoon;

    this.self = { id: w.you, x: w.x, y: w.y, a: 0, state: this.selfState(), swingAt: -1e9, flashAt: -1e9, castAt: -1e9, castSkill: null, speed: 0, act: null, deadAt: this.me.dead ? t0 - 1e4 : -1e9 };
    this.camX = w.x;
    this.camY = w.y;
    this.tiles = this.tilesTarget = readTilesPref();
    this.skillCdAt = t0;

    loadBindings(this.status.username);
    loadGuide(this.status.username);
    setTouchNames(isTouchDevice());
    this.combat = this.makeCombat();
    // DOM
    this.canvas = el('canvas', { class: 'view' });
    this.hud = new Hud({
      onSlotClick: (i) => this.hotSlot(i),
      onAdmin: () => this.togglePanel('admin'),
      onHelp: () => this.togglePanel('help'),
      onRespawn: () => this.deps.send({ t: 'respawn' }),
      onMenu: (id: MenuId) => this.openMenu(id),
      onWake: () => this.wake(),
      onBless: () => this.useBlessing(),
      onParty: () => this.openParty(),
      onFund: () => this.openHouseVisit(),
      onAwaken: () => (this.me.spin ? this.openWheel() : this.me.awakenReady ? this.openAwaken() : this.openTree()),
    }, this.status.username);
    this.chat = new ChatOverlay(deps.chat, (text, channel: ChatChannel) => this.deps.send({ t: 'chat', text, channel }));
    const close = () => this.closePanels();
    const getInv = () => this.me.inv;
    const getMe = () => this.me;
    const send = (msg: C2S) => this.deps.send(msg);
    this.adminPanel = new AdminPanel((cmd: AdminCommand) => this.deps.send({ t: 'admin', ...cmd }), close, () => this.atlas.lairs.values());
    this.chestPanel = new ChestPanel(
      {
        getInv,
        put: (id, invSlot) => this.deps.send({ t: 'chestPut', id, invSlot }),
        take: (id, chestSlot) => this.deps.send({ t: 'chestTake', id, chestSlot }),
        closed: () => this.deps.send({ t: 'chestClose' }),
        share: this.shareDeps,
      },
      close,
    );
    this.marketPanel = new MarketPanel({ username: this.status.username, getInv, send, orderLimit: () => marketOrderLimit(this.talents) }, close);
    this.playersPanel = new PlayersPanel(
      {
        username: this.status.username,
        send,
        party: {
          getParty: () => this.partyView,
          getInvites: () => this.livePartyInvites(),
          answer: (id, yes) => this.answerParty(id, yes),
          level: () => this.me.level,
        },
      },
      close,
    );
    this.tradePanel = new TradePanel({ getInv, send }, close);
    this.waystonePanel = new WaystonePanel(
      {
        attuned: () => this.me.waystones ?? [],
        coins: () => countItem(this.me.inv, 'coin'),
        level: () => this.me.level,
        travel: (to) => {
          this.closePanels();
          this.deps.send({ t: 'waystoneTravel', to });
        },
      },
      close,
    );
    this.gatePanel = new GatePanel((id, floor) => {
      this.closePanels();
      this.deps.send({ t: 'dungeonEnter', id, floor });
    }, close);
    this.skillPanel = new SkillPanel(
      {
        getMe,
        getPower: () => this.powerStats,
        openTree: () => this.openTree(),
        setBar: (bar) => this.sendSkillBar(bar),
        upgrade: (id) => this.deps.send({ t: 'skillUpgrade', id }),
        use: (slot) => this.useSlot(slot),
      },
      close,
    );
    this.skillBar = new SkillBar({
      cast: (slot) => this.castSkill(slot),
      assign: (slot, id) => {
        if (!(this.me.skills ?? {})[id]) return;
        if (!skillAllowed(id, this.me.line ?? this.me.cls ?? null)) {
          toast('Chỉ gắn được kỹ năng chung và kỹ năng trong con đường lớp của bạn', 'error');
          return;
        }
        this.sendSkillBar(placeOnBar(this.me.skillBar, slot, id, this.me.level));
      },
      openPanel: () => this.togglePanel('skills'),
    }, () => ({ power: this.powerStats, maxHp: this.me.maxHp }));
    this.hud.setSkillBar(this.skillBar.root);
    this.offBindings = onBindings(() => this.skillBar.labelKeys());
    this.minimap = new Minimap(this, this.treasures, () => this.toggleMap(), close);
    this.hud.addOverlay(this.minimap.root);
    this.hud.addMenuEntry({ id: 'peoples', icon: '🏛️', label: 'Các tộc', key: 'peoples', cat: 'world' });
    this.hud.addMenuEntry({ id: 'faith', icon: '🙏', label: 'Đức tin', key: 'faith', cat: 'world' });
    this.hud.addMenuEntry({ id: 'bestiary', icon: '📖', label: 'Sổ quái', key: 'bestiary', cat: 'world' }); // rework phase 6 panel
    if (this.dungeon) {
      this.dungeonHud = new DungeonHud(() => this.deps.send({ t: 'dungeonLeave' }));
      this.hud.addTopRight(this.dungeonHud.root);
    }
    this.picker = new ClassPicker(
      {
        setLook: (look: Look) => this.deps.send({ t: 'look', look }),
        awaken: (cls: ClassId) => {
          this.awakenOpen = false;
          this.wheelSeenSent = false;
          this.wheelLater = false;
          this.awakening = cls;
          this.syncPicker();
          this.wheel.showWaiting(CLASSES[cls].name);
          this.deps.send({ t: 'awaken', cls });
        },
        closed: () => {
          this.awakenOpen = false;
          this.deps.send({ t: 'awakenOpen', open: false });
          this.syncPicker();
        },
      },
      this.me.look ?? { body: 'm', skin: 0, hair: 0, hairColor: 0 },
    );
    this.wheel = new TalentWheel({
      send: (act) => this.deps.send({ t: 'spin', do: act }),
      later: () => {
        this.wheelLater = true;
        this.maybeShowChangelog();
      },
      seen: () => {
        this.wheelSeenSent = true;
        this.deps.send({ t: 'wheelSeen' });
        this.afterWheel();
      },
      failed: () => {
        toast('Chưa thức tỉnh được. Đợi vài giây không chiến đấu rồi thử lại.', 'error', 5000);
        this.maybeShowChangelog();
      },
      getLine: () => (this.me.line?.length ? this.me.line : this.awakening ? [this.awakening] : []),
    });
    setItemContext({
      getEquip: () => this.me.equip,
      getHeld: () => this.me.inv[this.me.sel],
      getLevel: () => this.me.level,
      getClass: () => this.me.cls ?? null,
      getPlans: () => this.me.plans ?? [],
    });
    setProgressContext(() => ({
      level: this.me.level,
      classes: this.me.line ?? (this.me.cls ? [this.me.cls] : []),
      skills: this.me.skills ?? {},
      skillMax: rankSkillMaxLevel(this.me.rank ?? null, this.me.level),
      evo: evolutionCtx(this.me),
    }));
    setBlueprintContext(() => this.me.blueprints ?? []);
    this.structPanel = new StructurePanel(
      {
        getInv,
        getBuilding: (id) => this.world.buildings.get(id),
        isMine: (b) => b.owner === this.status.username,
        send: (id, op, slot, qty, as) => this.deps.send({ t: 'struct', id, op, slot, qty, as }),
        openStorage: (b) => {
          this.closePanels();
          this.chestPanel.openFor(b.id, `${BUILDINGS[b.type].icon} ${BUILDINGS[b.type].name}`);
          this.deps.send({ t: 'chestOpen', id: b.id });
        },
        nameOf: (u) => this.nameOf(u),
        share: this.shareDeps,
      },
      close,
    );
    this.meter = new CombatMeter();
    this.smithPanel = new SmithNpcPanel(this.smithDeps, close);
    this.stationPanel = new StationPanel(
      {
        smith: this.smithDeps,
        building: (id) => this.world.buildings.get(id),
        usable: (b) => this.sharedBuilding(b),
        dist: (b) => this.distTo(b),
        nameOf: (u) => this.nameOf(u),
        pass: () => this.workshopPass(),
        share: this.shareDeps,
      },
      close,
    );
    this.classTree = new ClassTreePanel(
      { getMe, send, openAwaken: () => this.openAwaken(), sinceCombat: () => (performance.now() - this.lastCombatAt) / 1000 },
      close,
    );
    this.faithPanel = new FaithPanel({ me: getMe, send, corruption: () => this.me.corruption ?? 0 }, close);
    this.fieldRepair = new FieldRepairPanel(this.smithDeps, () => this.blessActive('field_anvil'), close);
    this.panels = {
      character: new CharacterPanel(
        {
          getMe,
          getPower: () => this.powerStats,
          send,
          openAwaken: () => this.openAwaken(),
          openTree: () => this.openTree(),
          sinceCombat: () => (performance.now() - this.lastCombatAt) / 1000,
        },
        close,
      ),
      tree: this.classTree,
      inventory: new InventoryPanel(
        {
          getInv,
          getSel: () => this.me.sel,
          swap: (from, to) => this.deps.send({ t: 'swap', from, to }),
          discard: (slot, qty) => this.deps.send({ t: 'discard', slot, qty }),
          use: (slot) => this.useSlot(slot),
          // Gear (trang bị, shared/gear.ts): worn pieces and the equip / unequip requests.
          getEquip: () => this.me.equip,
          equip: (slot) => this.deps.send({ t: 'equip', slot }),
          unequip: (part) => this.deps.send({ t: 'unequip', part }),
          getLevel: () => this.me.level,
        },
        close,
      ),
      smith: this.smithPanel,
      station: this.stationPanel,
      build: new BuildPanel(
        {
          getInv,
          built: () => this.me.built ?? 0,
          getEffects: () => this.effects,
          getBlueprints: () => this.me.blueprints ?? [],
          seenStation: (st) => this.seenStation(st),
          ownStructures: () => this.ownStructures(),
          startPlace: (type) => this.startPlace(type),
          indoor: () => {
            const r = this.world.room;
            if (!r) return null;
            return { house: r.kind === 'house', can: !!r.can?.includes('build'), level: houseLevel(r.level) };
          },
          arrange: () => this.startArrange(),
        },
        close,
      ),
      talents: new TalentPanel(
        {
          getMe,
          learn: (id) => this.deps.send({ t: 'talent', id }),
          reset: () => this.deps.send({ t: 'talentReset' }),
          openWheel: () => this.openWheel(),
          openSkills: () => this.togglePanel('skills'),
        },
        close,
      ),
      skills: this.skillPanel,
      chest: this.chestPanel,
      house: new HousePanel(
        {
          getInv,
          getHouse: () => this.house,
          username: this.status.username,
          playerLevel: () => this.me.level,
          here: () => this.atOwnHouse(),
          built: () => this.me.built ?? 0,
          inside: () => this.world.room?.core === this.house?.core && !!this.house,
          players: () => this.playersPanel.known(),
          send,
          openBuild: () => this.togglePanel('build'),
          showOnMap: () => {
            const h = this.home;
            if (h) openMap(this, { x: h.x, y: h.y });
          },
          repairMult: () => this.effects.repairCostMult,
          share: this.shareDeps,
          shareables: () => [...this.world.buildings.values()].filter((b) => b.owner === this.status.username && shareable(b.type)),
          visiting: () => {
            const r = this.visitedHouse();
            return r ? { core: r.core!, owner: this.nameOf(r.owner ?? ''), level: houseLevel(r.level), fund: r.fund } : null;
          },
        },
        close,
      ),
      town: new TownPanel(
        {
          username: this.status.username,
          getTown: () => this.town,
          getInvites: () => this.invites,
          removeInvite: (id) => this.removeInvite(id),
          playerLevel: () => this.me.level,
          isOnline: (name) => this.isOnline(name),
          send,
        },
        close,
      ),
      players: this.playersPanel,
      trade: this.tradePanel,
      market: this.marketPanel,
      // Economy round (agent E): the shop is a trader NPC's (C2S traderOpen → S2C trader).
      shop: new ShopPanel(
        {
          getInv,
          send,
          rep: (npc) => {
            const f = this.npcFaction(npc);
            return f ? repOf(f) : null;
          },
          npcs: () => this.atlas.npcs.values(),
          pos: () => ({ x: this.px, y: this.py }),
          open: () => {
            if (!this.panels.shop.isOpen) this.togglePanel('shop');
          },
        },
        close,
      ),
      admin: this.adminPanel,
      help: new HelpPanel(close, () => this.deps.logout(), () => this.time.day, () => this.togglePanel('changelog')),
      map: this.minimap.panel,
      gate: this.gatePanel,
      waystone: this.waystonePanel,
      structure: this.structPanel,
      journal: new JournalPanel(getMe, close),
      bestiary: new BestiaryPanel(this.status.username, () => this.zone.zone, close),
      peoples: new PeoplesPanel(() => (this.dungeon ? null : factionOf(this.zone.zone)), close),
      faith: this.faithPanel,
      fieldRepair: this.fieldRepair,
      social: new SocialPanel(
        {
          list: () => this.social.values(),
          place: (e) => this.atlas.npcs.get(e.npc) ?? this.atlas.locations.get(e.loc) ?? null,
          indoors: (e) => this.world.siteById.get(this.atlas.npcs.get(e.npc)?.at ?? '')?.name ?? null,
          showOnMap: (x, y) => openMap(this, { x, y }),
        },
        close,
      ),
      changelog: new ChangelogPanel(close, () => this.hud.setChangelogNew(false)),
      ...this.makeAtlasPanels(send),
    };
    // The square game view (canvas + HUD + chat) sits centered on a black stage; panels float over the whole window.
    this.view = el('div', { class: 'game' }, [this.canvas, this.trials.canvas, this.meter.root, this.ghost.root, this.hud.root, this.chat.root]);
    this.root = el('div', { class: 'game-stage' }, [
      this.view,
      el('div', { class: 'panels' }, Object.values(this.panels).map((p) => p.root)),
      this.picker.root,
      this.wheel.root,
      this.protectChip,
    ]);
    parent.append(this.root);
    this.layoutView();

    if (carry) {
      this.partyInvites = carry.partyInvites;
      if (carry.party) this.setParty(carry.party);
      for (const i of this.livePartyInvites()) this.showPartyInvite(i);
    }

    this.renderer = this.world.room ? new RoomRenderer(this.canvas, this.world) : new Renderer(this.canvas, this.world, !!this.dungeon);
    this.refreshMover();
    this.input = new Input(this.canvas, {
      press: (code, e) => this.onPress(code, e),
      release: (code) => this.onRelease(code),
      touchDown: () => this.onTouch(),
      touchUp: () => {
        this.combat.releaseAttack();
        this.gathering = null;
      },
      wheel: (dy) => this.onWheel(dy),
      pinch: (ratio) => this.onPinch(ratio),
    });
    if (isTouchDevice()) {
      this.touch = new TouchControls({ input: this.input, chat: () => this.chat.open() });
      this.root.append(this.touch.root);
      this.root.classList.add('touch');
    }
    window.addEventListener('resize', this.onResize);

    this.onStatus(this.status);
    this.hud.setDead(this.me.dead);
    this.chat.setTownAvailable(!!this.me.townId);
    if (!readPref('wso_help_seen')) {
      writePref('wso_help_seen', '1');
      if (!this.me.lookSet) this.helpAfterPick = true;
      else this.togglePanel('help');
    }
    this.syncPicker();
    this.syncWheel();
    this.hud.setChangelogNew(changelogUnseen());
    this.maybeShowChangelog();
    // Test hook (headless E2E): localStorage wso_debug = 1 exposes the running game as window.__game.
    if (readPref('wso_debug') === '1') Object.assign(window, { __game: this, __paint: exteriorStats });
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.input.destroy();
    this.touch?.destroy();
    window.removeEventListener('resize', this.onResize);
    document.body.classList.remove('panel-open');
    this.chat.destroy();
    this.hud.destroy();
    this.offBindings();
    (this.panels.help as HelpPanel).destroy();
    this.picker.hide();
    this.wheel.hide();
    setItemContext(null);
    setProgressContext(null);
    setBlueprintContext(null);
    this.dungeonHud?.destroy();
    this.tradePanel.serverClosed(); // the server ends the trade when the player leaves: no tradeCancel
    for (const p of Object.values(this.panels)) if (p.isOpen && p !== this.chestPanel) p.hide();
    hideTip();
    this.root.remove();
  }

  /** For the next Game after a map switch. */
  carry(): GameCarry {
    return { quests: this.atlas.quests, nicks: this.nicks, seenAt: this.seenAt, wheelLater: this.wheelLater, lastCombatAt: this.lastCombatAt, alerts: this.live.alerts, party: this.partyView, partyInvites: this.partyInvites };
  }

  /** What the developer overlay reads (ui/perf.ts). */
  perfSource(): PerfSource {
    const { world, renderer, monsters, players, live, self } = this;
    return { world, renderer, monsters, players, live: { views: () => live.views.size }, self, send: (m) => this.deps.send(m), received: () => this.deps.getReceived(), ping: () => this.deps.getPing() };
  }

  /** Freeze input while the socket is reconnecting (the frame keeps rendering under the overlay). */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.dropInput();
  }

  // ---- Scene getters
  get username(): string {
    return this.status.username;
  }

  get townId(): string | null {
    return this.me.townId ?? null;
  }

  /** Own house (by coreId, else the first house owned by this username). */
  get home(): BuildingState | null {
    const id = this.me.coreId;
    const b = id ? this.world.buildings.get(id) : undefined;
    if (b) return b;
    for (const c of this.world.cores.values()) if (c.owner === this.status.username) return c;
    return null;
  }

  nameOf(username: string): string {
    return this.nicks.get(username) || username;
  }

  // ================================================================ network

  onStatus(s: Status): void {
    this.status = s;
    this.hud.setOnline(s.online);
    this.hud.setAdmin(s.isAdmin);
    if (s.isAdmin) this.adminPanel.update(s);
    else if (this.panels.admin.isOpen) this.closePanels();
  }

  handle(m: GameMsg): void {
    const now = performance.now();
    switch (m.t) {
      case 'snap':
        this.onSnap(m, now);
        break;
      case 'node': {
        const old = this.world.nodes.get(m.node.id);
        if (old && m.node.hp < old.hp) this.hitAt.set(m.node.id, now);
        this.world.setNode(m.node);
        break;
      }
      case 'nodeGone':
        this.world.removeNode(m.id);
        this.hitAt.delete(m.id);
        break;
      case 'building': {
        const old = this.world.buildings.get(m.b.id);
        if (old && m.b.hp < old.hp) this.hitAt.set(m.b.id, now);
        this.world.setBuilding(m.b);
        break;
      }
      case 'buildingGone':
        this.world.removeBuilding(m.id);
        if (this.moving?.id === m.id) this.cancelPlace();
        this.hitAt.delete(m.id);
        this.chestPanel.serverClosed(m.id);
        this.structPanel.serverClosed(m.id);
        this.stationPanel.serverClosed(m.id);
        break;
      case 'interior': {
        if (!this.world.room) break;
        if (m.terrain) this.world.replaceTerrain(m.terrain);
        this.world.setRoom(m.v);
        this.renderer.terrainChanged([]);
        if (!m.v.can?.includes('build')) this.cancelPlace();
        break;
      }
      case 'house':
        if (m.h && this.house && m.h.hp < this.house.hp) this.houseHurtAt = now;
        this.house = m.h;
        this.panels.house.refresh();
        break;
      case 'fx':
        if (m.kind === 'dmg' || m.kind === 'crit') {
          const hint = this.fxHint(m.x, m.y);
          if (!hint.self) play(m.eff === 'weak' ? 'weak' : m.eff === 'resist' || m.eff === 'immune' ? 'resist' : m.kind === 'crit' ? 'crit' : this.pending?.heavy ? 'hitHeavy' : 'hit', Math.hypot(m.x - this.px, m.y - this.py));
          this.fx.add(m, hint);
          if (!hint.self) this.traitLand(m.x, m.y);
        } else {
          this.fxSound(m);
          // The staff's own bolt wears the color of its element.
          const mine = m.kind === 'bolt' && this.weapon.trait?.kind === 'elements' && Math.hypot(m.x - this.px, m.y - this.py) < 0.9;
          this.fx.add(m, mine ? { bolt: (['fire', 'ice', 'spark'] as const)[this.element] } : undefined);
        }
        break;
      case 'correct':
        // moved far by the server (waystone, respawn, ship): the new place is painted behind the fade
        if (!this.world.room && Math.hypot(m.x - this.px, m.y - this.py) > JUMP_FADE) {
          roomFade.cut('');
          roomFade.in(() => this.renderer.settled);
        }
        this.px = m.x;
        this.py = m.y;
        this.sentX = m.x;
        this.sentY = m.y;
        this.doorUntil = -1e9;
        this.camSnap = true;
        break;
      case 'container':
        if (this.chestPanel.openId === m.id) this.chestPanel.setContents(m.id, m.slots);
        break;
      case 'containerClosed':
        this.chestPanel.serverClosed(m.id);
        break;
      case 'market':
        this.marketPanel.setListings(m.listings ?? []);
        break;
      case 'marketDirty':
        this.marketPanel.dirty();
        break;
      case 'town':
        this.setTown(m.town);
        break;
      case 'townInvite':
        this.addInvite({ id: m.id, name: m.name, from: m.from });
        break;
      case 'landmark':
        this.landmarks.set(m.lm.id, m.lm);
        this.landmarkAt.set(m.lm.id, now);
        break;
      case 'landmarkGone':
        this.landmarks.delete(m.id);
        this.landmarkAt.delete(m.id);
        if (this.gatePanel.isOpen && this.gatePanel.gateId === m.id) {
          this.gatePanel.hide();
          toast('⛓ Cổng hầm ngục đã đóng', 'info');
        }
        break;
      case 'dungeon':
        // Only meaningful on the floor this game shows (a floor change always comes as a new welcome).
        if (this.dungeon) {
          this.dungeon = m.d;
          this.dungeonAt = now;
        }
        break;
      case 'opening':
        this.treasures.onOpening(m.id, m.dur);
        break;
      case 'players':
        this.playersPanel.setList(m.list ?? []);
        break;
      case 'party':
        this.setParty(m.party);
        break;
      case 'partyInvite':
        this.addPartyInvite({ id: m.id, from: m.from, members: m.members, until: now + m.sec * 1000 });
        break;
      case 'tradeInvite':
        this.showTradeInvite(m.id, m.from, m.fromName);
        break;
      case 'trade':
        if (m.trade) this.openTrade(m.trade);
        else this.tradePanel.serverClosed();
        break;
      case 'wheel':
        this.wheel.onSpin(m);
        break;
      case 'adminInspect':
        this.adminPanel.showInspect(m.name, m.text);
        break;
      case 'nodeChunks':
        for (const c of m.chunks) {
          this.world.replaceChunk(c.c, c.nodes);
          for (const b of c.b ?? []) this.world.setBuilding(b);
        }
        if (m.drop) this.world.dropChunks(m.drop, this.status.username);
        break;
      case 'terrainPatch':
        for (const [x, y, t] of m.tiles) this.world.setTerrain(x, y, t);
        this.renderer.terrainChanged(m.tiles);
        this.bumpAtlas();
        break;
      case 'explore': {
        const ex = this.atlas.explored;
        for (const c of m.cells) setBit(ex, c);
        this.bumpAtlas();
        break;
      }
      case 'locationFound':
        this.atlas.locations.set(m.loc.id, m.loc);
        for (const l of m.lairs ?? []) this.atlas.lairs.set(l.id, l);
        for (const n of m.npcs ?? []) n.gone ? this.atlas.npcs.delete(n.id) : this.atlas.npcs.set(n.id, n);
        this.bumpAtlas();
        onLocationFound(this, m);
        break;
      case 'lair':
        this.atlas.lairs.set(m.lair.id, m.lair);
        this.bumpAtlas();
        onLairEvent(this, m.lair);
        break;
      case 'bridge':
        this.atlas.bridges.set(m.b.id, m.b);
        this.bumpAtlas();
        break;
      case 'smithDone':
        if (this.stationPanel.isOpen) this.stationPanel.onDone(m);
        else if (!this.smithPanel.isOpen) this.showSmithDone(m);
        break;
      case 'trader': // economy round (agent E)
        (this.panels.shop as ShopPanel).setTrader(m);
        break;
      case 'npcs':
        for (const n of m.list) n.gone ? this.atlas.npcs.delete(n.id) : this.atlas.npcs.set(n.id, n); // gone: agent W events
        this.bumpAtlas();
        break;
      case 'fixtures':
        this.live.onFixtures(m.list, performance.now());
        return;
      case 'settlementAlert':
        this.live.onAlert(m.loc, m.alert);
        return;
      case 'npcDialog':
        this.social.set(m.social.npc, m.social);
        onNpcDialog(this, m);
        break;
      case 'social':
        if (m.full) this.social.clear();
        for (const e of m.list) this.social.set(e.npc, e);
        this.panels.social.refresh();
        break;
      case 'quests':
        this.atlas.quests = m.list;
        this.bumpAtlas();
        onQuests(this, m.list);
        break;
      case 'lore':
        onLore(this, m);
        break;
      case 'links':
        for (const l of m.links) this.atlas.links!.set(l.id, l);
        this.bumpAtlas();
        break;
      case 'mapLayer':
        onMapLayer(this, m);
        break;
      case 'spots':
        civ.spots = m.spots;
        civ.v++;
        this.bumpAtlas();
        break;
      case 'rep':
        this.onReputation(m, now);
        break;
      case 'tension':
        civ.tension = m.pairs;
        civ.v++;
        break;
      case 'faith': {
        const anvil = this.blessActive('field_anvil') > 0;
        const lab = this.blessActive('field_alchemy') > 0;
        civ.faith = m.v;
        civ.faithAt = now;
        civ.v++;
        if (!anvil && this.blessActive('field_anvil') > 0 && !this.anyPanelOpen()) this.togglePanel('fieldRepair');
        if (!lab && this.blessActive('field_alchemy') > 0 && !this.anyPanelOpen()) this.openWorkshop();
        break;
      }
      case 'trial':
        this.trials.setTrial(m.v, now);
        break;
      case 'sense':
        this.trials.setSense(m.v, now);
        break;
      // Lifecycle (agent T, ui/lifecycle.ts): permadeath screen, night raid reports, registration admin.
      case 'death':
        showDeathScreen(this.root, m.info, () => this.deps.send({ t: 'respawn' }));
        break;
      case 'raidReport':
        showRaidReports(this.root, m.reports);
        break;
      case 'adminAccounts':
        this.adminPanel.showAccounts(m);
        break;
    }
  }

  /** S2C rep: gains of one faction within 4 seconds add up in one note; a new rank is news of its own. */
  private onReputation(m: Extract<S2C, { t: 'rep' }>, now: number): void {
    const { change, ranks } = onRep(m);
    if (change?.n) {
      const t = this.repTally.get(change.f);
      const n = change.n + (t && now - t.at < 4000 ? t.n : 0);
      this.repTally.set(change.f, { n, at: now });
      this.hud.notes.tally(`rep_${change.f}`, `${factionLabel(change.f)}: ${n > 0 ? '+' : '−'}${Math.abs(n)} danh tiếng`, n > 0 ? 'info' : 'error', 4000);
    }
    for (const r of ranks) this.hud.notes.note(`${r.up ? '⬆️' : '⬇️'} ${factionLabel(r.f)}: ${r.rank.name}`, r.up ? 'level' : 'error', 6000, 2);
  }

  /** Seconds a timed blessing still runs (0 = not this one, or not running). */
  private blessActive(id: string): number {
    const f = civ.faith;
    if (!f || f.blessing !== id || !f.active) return 0;
    return Math.max(0, f.active - (performance.now() - civ.faithAt) / 1000);
  }

  /** The blessing key: aimed at the cursor, without a mouse at the nearest monster or a little ahead. */
  private useBlessing(): void {
    const now = performance.now();
    if (now - this.lastBlessAt < 300) return;
    this.lastBlessAt = now;
    const b = blessingOf(civ.faith?.blessing);
    if (!b) return this.warn(civ.faith?.patron ? '🙏 Chưa chọn phước lành: chọn ở đền thờ' : '🙏 Chưa theo vị thần nào ([[faith]])');
    if (this.blessActive('field_anvil') > 0) return this.togglePanel('fieldRepair');
    if (this.blessActive('field_alchemy') > 0) return this.openWorkshop();
    const left = blessingLeft(now);
    const why = !isUsable(b.def) ? `${b.def.icon} ${b.def.name} tự có tác dụng, không cần bấm` : left > 0.05 ? `⏳ ${b.def.name}: còn ${mmss(left)}` : '';
    this.hud.realm.pressed(!why);
    if (why) return this.warn(why);
    const p = this.aimPoint(8);
    this.deps.send({ t: 'blessUse', x: p.x, y: p.y });
  }

  /** Breath, corruption, trial and blessing on the HUD. */
  private updateRealm(now: number): void {
    const r = this.hud.realm;
    r.setBreath(this.me.breath ?? null, this.me.breathMax ?? 1);
    r.setCorruption(this.me.corruption ?? 0);
    r.setTrial(this.trials.trial, this.trials.left(now));
    const b = blessingOf(civ.faith?.blessing);
    r.setBlessing(b && isUsable(b.def) ? { god: b.god, def: b.def, left: blessingLeft(now), active: this.blessActive(b.def.id), marked: !!civ.faith?.marked } : null);
    this.touch?.setBless(b && isUsable(b.def) ? b.def.icon : null, blessingLeft(now) > 0.05);
    if (this.fieldRepair.isOpen) this.fieldRepair.refresh();
  }

  private bumpAtlas(): void {
    this.atlas.version++;
  }

  /** atlasUi panels (npc dialog, quest log, lore reader); none while C2's module is a stub. */
  private makeAtlasPanels(send: (m: C2S) => void): Record<'npc' | 'quests' | 'lore', Panel> {
    const host: AtlasHost = {
      send,
      me: () => this.me,
      npcLive: (id) => this.live.live(id),
      closePanels: () => this.closePanels(),
      partyQuests: () => (this.partyView ? { n: this.partyView.offers.length, running: this.partyView.quest?.def.title ?? null } : null),
      openParty: () => this.openParty(),
      openSmith: (npc, name) => {
        this.closePanels();
        this.smithPanel.setNpc(npc, name);
        this.togglePanel('smith');
      },
      night: () => isNight(this.localT(performance.now()), this.dayFraction),
      openTree: (id) => this.openTree(undefined, id),
      openWorkshop: (soon) => {
        if (soon) this.wantWorkshop = { npc: soon, at: performance.now() };
        else this.openWorkshop();
      },
      openPanel: (name) => {
        if (name === 'map') {
          if (!this.panels.map.isOpen) this.toggleMap();
        } else if (!this.panels[name].isOpen) this.togglePanel(name);
      },
    };
    try {
      return atlasPanels(this, host);
    } catch (e) {
      console.warn('atlas panels unavailable', e);
      const none = () => new Panel('', 'atlas-missing', () => this.closePanels());
      return { npc: none(), quests: none(), lore: none() };
    }
  }

  /** Movement rules of the own player: a boat in the bag, the level. */
  private refreshMover(): void {
    this.mover.boat = countItem(this.me.inv, BOAT_ITEM) > 0 || civ.faith?.blessing === 'water_walk';
    this.mover.level = this.me.level;
  }

  /** People who are where we are: outdoors the ones inside buildings (NpcState.at) cannot be reached. */
  private *npcsHere(): Generator<NpcState> {
    const room = !!this.world.room;
    for (const n of this.atlas.npcs.values()) if (room || !n.at) yield n;
  }

  /** The people an NPC answers to (server factions.ts ofNpc): their own, else that of the zone their settlement stands in. */
  private npcFaction(id: string): FactionId | null {
    const n = this.atlas.npcs.get(id);
    if (n?.faction) return n.faction;
    const z = this.social.get(id)?.zone;
    if (z) return factionOf(z);
    const at = n ? (this.atlas.locations.get(n.loc) ?? n) : null;
    return at ? factionOf(zoneAt(at.x, at.y, MAP_W, MAP_H)) : null;
  }

  /** Price of an NPC's service for the own player (server factions.price). */
  private npcPrice(id: string, base: number): number {
    if (base <= 0) return 0;
    const f = this.npcFaction(id);
    return finalPrice(base, relDiscount(this.social.get(id)?.points ?? 0), f ? repOf(f) : 0);
  }

  /** Within SMITH_RANGE of a smith NPC (every item can be upgraded, repaired and reforged there). */
  private nearSmith(): boolean {
    for (const n of this.npcsHere()) {
      if (n.role === 'smith' && Math.hypot(n.x - this.px, n.y - this.py) <= SMITH_RANGE) return true;
    }
    return false;
  }

  /** What the crafting, upgrade and repair views need (ui/smith.ts, station.ts, upgrade.ts). */
  private readonly smithDeps: SmithDeps = {
    me: () => this.me,
    level: (st) => this.stationNear(st),
    nearSmith: () => this.nearSmith(),
    effects: () => this.effects,
    qualityBonus: () => Math.min(0.2, 0.02 * this.talents.craftRarity), // server/src/smithing.ts ARTISAN_QUALITY
    send: (m) => this.deps.send(m),
    underground: () => !!this.dungeon,
    npcPrice: (npc, base) => this.npcPrice(npc, base),
  };

  /** The rented NPC workshop: whose it is and how far they are (their live position); null = none, or the NPC is gone. */
  private workshopPass(): { pass: WorkshopPass; name: string; dist: number } | null {
    // Field Alchemy (blessing): the lab in the pocket, like the best one seen.
    const lab = this.blessActive('field_alchemy');
    if (lab > 0) return { pass: { npc: '@god', station: 'alchemy_lab', level: Math.max(1, this.seenStation('alchemy_lab')), sec: lab }, name: GODS.ssethis.name, dist: 0 };
    const pass = this.me.workshop;
    const n = pass && this.atlas.npcs.get(pass.npc);
    return n ? { pass, name: n.name, dist: Math.hypot(n.x - this.px, n.y - this.py) } : null;
  }

  private openWorkshop(): void {
    if (!this.workshopPass() || this.tradeBusy()) return;
    this.closePanels();
    this.stationPanel.openPass();
  }

  /** Own building, or one the server says we may use: house rights, town, party, guest list (party.ts mayUse). */
  private sharedBuilding(b: BuildingState): boolean {
    return b.owner === this.status.username || !!b.use;
  }

  /** Opens with E, but not for us. */
  private locked(b: BuildingState): boolean {
    return b.type !== 'core' && !this.sharedBuilding(b) && !(this.status.isAdmin && !isCraftStation(b.type));
  }

  /** Scene: a word about somebody else's building ('' for own ones). */
  useNote(b: BuildingState): string {
    if (b.owner === this.status.username || !b.owner || b.type === 'core') return '';
    return this.locked(b) ? `🔒 của ${this.nameOf(b.owner)}, chưa chia sẻ với bạn` : `🤝 của ${this.nameOf(b.owner)}, bạn dùng được`;
  }

  private readonly shareDeps: ShareDeps = {
    building: (id) => this.world.buildings.get(id),
    username: '',
    players: () => this.playersPanel.known(),
    inParty: () => !!this.partyView,
    send: (m) => this.deps.send(m),
  };

  /** The house of somebody else we are in and may use (its fund takes our materials). */
  private visitedHouse(): InteriorView | null {
    const r = this.world.room;
    return r && r.kind === 'house' && r.core && r.owner !== this.status.username && r.can?.includes('use') ? r : null;
  }

  private openHouseVisit(): void {
    if (this.tradeBusy() || !this.visitedHouse()) return;
    this.cancelPlace();
    this.closePanels();
    (this.panels.house as HousePanel).openVisit();
  }

  // ---------------------------------------------------------------- party

  /** performance.now() of the last S2C party: it comes every second, so silence means the party ended while we were away. */
  private partyAt = 0;

  private setParty(p: PartyView | null): void {
    this.partyAt = performance.now();
    const me = this.status.username.toLowerCase();
    this.partyView = p;
    this.party = p ? p.members.filter((m) => m.key !== me) : [];
    this.partyKeys = new Set(this.party.map((m) => m.key));
    if (p && this.partyInvites.length) {
      this.partyInvites = [];
      this.hud.clearInvites('party');
    }
    this.hud.setParty(p, me);
    this.chat.setPartyAvailable(!!p);
    this.playersPanel.refresh();
  }

  /** The party tab of the player list; a second press closes it. */
  private openParty(): void {
    if (this.tradeBusy()) return;
    this.cancelPlace();
    const was = this.playersPanel.isOpen;
    this.closePanels();
    if (was) return;
    this.playersPanel.setTab('party');
    this.playersPanel.show();
  }

  private livePartyInvites(): PartyInviteView[] {
    const now = performance.now();
    return this.partyInvites.filter((i) => i.until > now);
  }

  private addPartyInvite(i: PartyInviteView): void {
    this.partyInvites = [...this.livePartyInvites().filter((x) => x.id !== i.id && x.from !== i.from), i];
    this.showPartyInvite(i);
    this.playersPanel.refresh(true);
  }

  private showPartyInvite(i: PartyInviteView): void {
    const ms = i.until - performance.now();
    if (ms < 1000) return;
    this.hud.showInvite({
      kind: 'party',
      key: `party:${i.id}`,
      title: '🚩 Lời mời vào tổ đội',
      body: [el('b', { text: this.nameOf(i.from) }), ` rủ bạn vào nhóm (${i.members} người)`],
      ttlMs: ms,
      onAccept: () => this.answerParty(i.id, true),
      onDecline: () => this.answerParty(i.id, false),
    });
  }

  private answerParty(id: string, yes: boolean): void {
    this.deps.send({ t: 'partyAnswer', id, yes });
    this.partyInvites = this.partyInvites.filter((i) => i.id !== id);
    this.hud.clearInvites('party', `party:${id}`);
    this.playersPanel.refresh(true);
  }

  /** Best level of an own / town crafting building of this kind within STATION_RANGE (0 = none). Same rule as the server. */
  private stationNear(st: CraftStation): number {
    if (this.dungeon) return 0;
    const r = Math.ceil(STATION_RANGE);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    const rent = this.workshopPass();
    let best = rent && rent.pass.station === st && rent.dist <= WORKSHOP_RANGE ? rent.pass.level : 0;
    for (let ty = cy - r; ty <= cy + r; ty++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        const b = this.world.buildingOnTile(tx, ty);
        if (b?.type === st && this.distTo(b) <= STATION_RANGE && this.sharedBuilding(b)) best = Math.max(best, stationLevel(st, b.lvl));
      }
    }
    return best;
  }

  /** Best level among the own / town buildings of this kind the client knows of (0 = none seen; the server knows them all). */
  private seenStation(st: CraftStation): number {
    let best = 0;
    for (const b of this.world.buildings.values()) if (b.type === st && this.sharedBuilding(b)) best = Math.max(best, stationLevel(st, b.lvl));
    return best;
  }

  /** Worn-out gear for the HUD row: the held piece and everything worn, broken first. */
  private gearWarnings(): GearWarning[] {
    const out: GearWarning[] = [];
    const add = (s: Slot | null | undefined, where: string) => {
      const max = slotMaxDur(s);
      if (!s || !max) return;
      const left = slotDur(s);
      if (left / max < DUR_WARN) out.push({ item: s.item, left, max, where });
    };
    add(this.me.inv[this.me.sel], 'đang cầm');
    for (const p of EQ_PARTS) add(this.me.equip?.[p], 'đang mặc');
    return out.sort((a, b) => a.left / a.max - b.left / b.max);
  }

  /** Trade window state from the server: a new trade closes the other panels first (they never cancel it). */
  private openTrade(t: TradeState): void {
    if (!this.tradePanel.wants(t)) return;
    if (!this.tradePanel.isOpen) {
      this.closePanels();
      this.hud.clearInvites('trade');
    }
    this.tradePanel.setTrade(t);
  }

  /** A craft finished while the forge tab was closed (or an NPC order): one line with what came out. */
  private showSmithDone(m: Extract<GameMsg, { t: 'smithDone' }>): void {
    const e = eqOf(m.slot.item);
    // Tier (bậc đồ) and rarity grade are told apart: "Kiếm Đồng (bậc 2) · Hiếm B · Khá".
    const r = RARITIES[slotRarity(m.slot)];
    const q = e ? `bậc ${e.tier}${hasRarity(m.slot.item) ? ` · ${r.name} ${r.grade}` : ''} · ${QUALITIES[slotQuality(m.slot)].name}` : `×${m.slot.qty}`;
    toast(`⚒ Rèn xong: ${ITEMS[m.slot.item].name} (${q})${m.xp ? ` · +${m.xp} XP thợ rèn` : ''}`, 'info', 5000);
  }

  private showTradeInvite(id: string, from: string, fromName: string): void {
    this.hud.showInvite({
      kind: 'trade',
      key: `trade:${from}`,
      title: '🤝 Lời mời giao dịch',
      body: [el('b', { text: fromName || from }), ' muốn giao dịch với bạn'],
      ttlMs: TRADE_INVITE_SEC * 1000,
      onAccept: () => this.deps.send({ t: 'tradeAccept', id }),
      onDecline: () => this.deps.send({ t: 'tradeDecline', id }),
    });
  }

  private setTown(town: TownInfo | null): void {
    this.town = town;
    if (town) {
      this.invites = [];
      this.hud.clearInvites('town');
    }
    this.panels.town.refresh(true);
  }

  private addInvite(inv: PendingInvite): void {
    this.invites = [...this.invites.filter((i) => i.id !== inv.id), inv];
    this.hud.showInvite({
      kind: 'town',
      title: '📨 Lời mời vào thành',
      body: [el('b', { text: inv.from }), ' mời bạn vào thành ', el('b', { text: inv.name })],
      onAccept: () => {
        this.deps.send({ t: 'townAccept', id: inv.id });
        this.removeInvite(inv.id);
      },
      onDecline: () => {
        this.deps.send({ t: 'townDecline', id: inv.id });
        this.removeInvite(inv.id);
      },
    });
    this.panels.town.refresh(true);
  }

  private removeInvite(id: string): void {
    this.invites = this.invites.filter((i) => i.id !== id);
    this.panels.town.refresh(true);
  }

  private isOnline(name: string): boolean {
    if (name === this.status.username) return true;
    const t = this.seenAt.get(name);
    return t !== undefined && performance.now() - t < SEEN_MS;
  }

  private onSnap(s: Snap, now: number): void {
    this.updateTime(s.time);
    this.treasures.onSnap(s.treasures, this.px, this.py);
    this.live.onSnap(s.npcs, this.atlas.npcs, now);
    // Lore notes in see range (missing = none).
    {
      const notes = this.atlas.notes;
      const list = s.notes ?? [];
      let changed = list.length !== notes.size;
      if (!changed) for (const n of list) if (!notes.has(n.id)) changed = true;
      if (changed) {
        notes.clear();
        for (const n of list) notes.set(n.id, n as NoteState);
        this.bumpAtlas();
      }
    }

    // Own private state.
    const prevHp = this.me.hp;
    const prevMaxHp = this.me.maxHp;
    const prevCls = this.me.cls;
    const wasDead = this.me.dead;
    let sel = s.me.sel;
    if (this.pendingSel) {
      if (s.me.sel === this.pendingSel.slot || now - this.pendingSel.at > SEL_GRACE_MS) this.pendingSel = null;
      else sel = this.pendingSel.slot;
    }
    this.trackSkillCds(s.me, now);
    const hadHp = this.me.hp;
    this.me = { ...s.me, inv: normalizeInv(s.me.inv), sel };
    this.refreshMover();
    if (this.wantWorkshop) {
      const w = this.wantWorkshop;
      if (this.me.workshop?.npc === w.npc) {
        this.wantWorkshop = null;
        this.openWorkshop();
      } else if (now - w.at > 3000) this.wantWorkshop = null;
    }
    this.zone.onSelf(this.me, now);
    const lore = this.me.lore ?? [];
    if (lore.length !== this.loreSig) {
      this.loreSig = lore.length;
      this.loreRead = new Set(lore);
    }
    this.hud.setAlerts(this.me.alerts);
    this.skillCdAt = now;
    const tSig = `${this.me.level}|${JSON.stringify(this.me.talents ?? {})}`;
    if (tSig !== this.talentSig) {
      this.talentSig = tSig;
      this.talents = talentEffects(this.me.talents ?? {}, this.me.level);
      this.treasures.extraRange = this.talents.treasureRange;
      this.powerSig = '';
    }
    this.refreshPower();
    this.setMyStatus(now);
    // A class switch (or level / gear change) that lowers max hp also lowers hp: not a hit.
    if (this.me.hp < prevHp && !this.me.dead && this.me.maxHp >= prevMaxHp && this.me.cls === prevCls) {
      if (this.awakenOpen) {
        this.awakenOpen = false; // hit while choosing: back to the game at once
        toast('Bị tấn công! Thức tỉnh lại khi an toàn', 'error');
      }
      this.self.flashAt = now;
      this.lastCombatAt = now;
      this.hud.hurt();
      const share = (hadHp - this.me.hp) / Math.max(1, this.me.maxHp);
      play('hurt', 0, Math.min(1.4, 0.6 + share * 4));
      this.shake(Math.min(0.16, 0.03 + share * 0.5));
    }
    this.combat.onServer(this.me.act);
    this.syncProtect();
    this.syncPicker();
    if (this.me.dead && !wasDead) this.onDeath();
    if (!this.me.dead && wasDead) {
      // Respawned at home: the camera jumps with the player.
      this.self.deadAt = -1e9;
      this.camSnap = true;
    }
    this.syncWheel();

    // Players.
    const seen = new Set<string>();
    for (const p of s.players) {
      this.seenAt.set(p.name, now);
      if (p.nick) this.nicks.set(p.name, p.nick);
      else this.nicks.delete(p.name);
      if (p.id === this.you) {
        // Skill cast confirmed by the server: animate it unless the optimistic animation is still playing.
        if (p.castN !== undefined && p.castN !== this.selfSnap?.castN && this.selfSnap) {
          const ms = p.cast ? SKILLS[p.cast]?.castMs ?? 300 : 300;
          if (now - this.self.castAt > ms) {
            this.self.castAt = now;
            this.self.castSkill = p.cast ?? null;
          }
        }
        this.selfSnap = p;
        continue;
      }
      seen.add(p.id);
      const rp = this.players.get(p.id);
      if (!rp) {
        const np = newRemotePlayer(p, now);
        if (p.dead) np.deadAt = now - 1e4; // already lying down
        this.players.set(p.id, np);
        continue;
      }
      if (p.act?.n !== rp.state.act?.n || p.act?.k !== rp.state.act?.k) rp.act = remoteAct(p.act, p.held, now);
      if (p.hp < rp.state.hp) rp.flashAt = now;
      if (p.castN !== undefined && p.castN !== rp.state.castN) {
        rp.castAt = now;
        rp.castSkill = p.cast ?? null;
      }
      if (p.dead && !rp.state.dead) rp.deadAt = now;
      else if (!p.dead) rp.deadAt = -1e9;
      rp.state = p;
      rp.interp.push(now, p.x, p.y, p.a);
    }
    for (const id of this.players.keys()) if (!seen.has(id)) this.players.delete(id);

    syncMinions(this.minions, s.minions, now);

    // Monsters.
    seen.clear();
    for (const m of s.monsters) {
      seen.add(m.id);
      const mv = this.monsters.get(m.id);
      if (!mv) {
        noteSeen(this.status.username, m.kind);
        const nm = newMonster(m, now);
        if (m.wind !== undefined) nm.windAt = now;
        this.monsters.set(m.id, nm);
        continue;
      }
      if (m.hp < mv.state.hp) mv.flashAt = now;
      // A new wind-up (telegraphed attack) started.
      if (m.wind !== undefined && (mv.state.wind === undefined || m.wind > mv.state.wind + 0.05)) mv.windAt = now;
      mv.state = m;
      mv.interp.push(now, m.x, m.y, m.a);
    }
    for (const [id, mv] of this.monsters) {
      if (seen.has(id)) continue;
      this.monsters.delete(id);
      this.dying.push({ m: mv, at: now });
    }
    if (this.dying.length) this.dying = this.dying.filter((d) => now - d.at < 300);
  }

  private isEvening(t: number): boolean {
    return isNight(t, this.dayFraction) || gameHour(t, this.dayFraction) >= 18.5;
  }

  private updateTime(time: TimeState): void {
    this.time = time;
    this.baseWeather = time.weather;
    this.timeAt = performance.now();
    const night = isNight(time.t, this.dayFraction);
    const evening = this.isEvening(time.t);
    const blood = !!time.bloodMoon;
    if (this.dungeon) {
      // Underground: no house warnings (a player inside does not guard the house).
    } else if (blood && !this.wasBloodMoon && !evening) toast('🩸 Đêm nay có Trăng máu: hãy chuẩn bị phòng thủ!', 'error', 6000);
    if (evening && !this.wasEvening && !this.dungeon) {
      if (blood) toast('🩸 Trăng máu đang lên: quái sẽ kéo đến nhà 3 đợt!', 'error', 6000);
      else toast('🌙 Trời sắp tối: quái sẽ kéo đến phá nhà. Ở gần nhà để giữ, sửa bằng [[repair]].', 'info', 6000);
    }
    // Dawn / dusk banners come from the server (v3 story beats).
    this.wasNight = night;
    this.wasEvening = evening;
    this.wasBloodMoon = blood;
  }

  private onDeath(): void {
    this.self.deadAt = performance.now();
    // An open trade survives death (closing its window would cancel it).
    for (const p of Object.values(this.panels)) if (p.isOpen && p !== this.tradePanel) p.hide();
    this.dropInput();
  }

  // ================================================================ frame

  private readonly projectTile = (x: number, y: number, h = 0): [number, number] => this.renderer.project(x, y, h);

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(MAX_DT, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    try {
      const t0 = performance.now();
      this.update(dt, now);
      const t1 = performance.now();
      this.renderer.draw(this, now);
      this.trials.draw(this.projectTile, now, dt, this.px, this.py);
      if (perfOverlay.open) perfOverlay.frame(t1 - t0, performance.now() - t1);
    } catch (err) {
      console.error('[game] frame error', err);
    }
  };

  private get canAct(): boolean {
    return !this.me.dead && !this.paused && !this.picker.isOpen && !this.wheel.isOpen && performance.now() >= this.doorUntil;
  }

  // ================================================================ class, power, statuses

  /** PowerStats of the own player (same inputs as the server). */
  private computeMyPower(): PowerStats {
    const g = gearStats(this.me.equip, { level: this.me.level, held: this.me.inv[this.me.sel] });
    return computePower({
      level: this.me.level,
      alloc: this.me.alloc ?? {},
      line: this.me.line ?? [],
      asc: this.me.asc ?? [],
      res: this.me.res ?? 0,
      extra: this.me.auras,
      rank: this.me.rank ?? null,
      mastery: this.me.mastery?.level ?? 0,
      equip: this.me.equip,
      held: this.me.inv[this.me.sel],
      gearAtk: g.atk,
      gearDef: g.def,
      gearHp: g.hp,
    });
  }

  /** Recomputes power (and the folded talent effects) when its inputs changed. */
  private refreshPower(): void {
    const me = this.me;
    const sig = `${(me.line ?? []).join()}|${(me.asc ?? []).join()}|${Math.floor(me.res ?? 0)}|${JSON.stringify(me.auras ?? 0)}|${me.rank}|${me.mastery?.level}|${me.level}|${JSON.stringify(me.alloc ?? {})}|${JSON.stringify(me.equip ?? {})}|${JSON.stringify(me.inv[me.sel] ?? null)}`;
    if (sig === this.powerSig) return;
    this.powerSig = sig;
    this.powerStats = this.computeMyPower();
    this.effects = withPower(this.talents, this.powerStats);
  }

  /** The own power (character panel, skill costs). */
  get power(): PowerStats {
    return this.powerStats;
  }

  private setMyStatus(now: number): void {
    const t = now / 1000;
    this.myStatus = (this.me.status ?? []).map((x) => ({ id: x.id, until: t + x.sec, power: x.power, src: '' }));
  }

  /** Seconds between normal hits right now (players.ts attack cooldown: rage and haste included). */
  private hitSec(held = this.held): number {
    const t = performance.now() / 1000;
    const mult = Math.max(MIN_COOLDOWN_MULT, this.effects.cooldownMult * (1 - 0.5 * statusPower(this.myStatus, 'rage', t)) * statusCooldownMult(this.myStatus, t));
    return (hitCooldown(held, this.effects) / this.effects.cooldownMult) * mult;
  }

  /** Movement multiplier of the own statuses right now (slow, root, stun, freeze, iron wall, haste). */
  private statusMove(now: number): number {
    return statusMoveMult(this.myStatus, now / 1000);
  }

  /**
   * Shows the picker: the look while SelfState.lookSet is false, the Class Awakening once the player opened it
   * (openAwaken) and while SelfState.awakenReady; hides it otherwise.
   */
  private syncPicker(): void {
    if (!this.me.awakenReady || this.me.dead) this.awakenOpen = false;
    const mode = this.dungeon && !this.awakenOpen ? null : !this.me.lookSet ? 'look' : this.awakenOpen ? 'awaken' : null;
    const open = this.picker.openMode;
    if (mode === open) return;
    if (open) {
      this.picker.hide();
      this.view.append(this.chat.root);
      if (open === 'look' && this.me.lookSet && !this.me.cls && this.me.level < 2) {
        toast(`🧍 Bạn là ${NO_CLASS_NAME}. Lên cấp ${AWAKEN_LEVEL} để Thức tỉnh và chọn lớp ✨.`, 'info', 6000);
        if (this.helpAfterPick) {
          this.helpAfterPick = false;
          this.togglePanel('help');
        }
      }
      if (!mode) {
        this.syncWheel();
        this.maybeShowChangelog();
      }
    }
    if (mode) {
      this.closePanels();
      this.dropInput();
      this.picker.show(mode, this.me.look ?? { body: 'm', skin: 0, hair: 0, hairColor: 0 }, this.me.cls, this.me.level);
      this.picker.chatSlot.append(this.chat.root); // chat stays usable while choosing
    }
  }

  /** Protected time: the chip with the seconds left; an awakening choice closes when its protection has run out. */
  private syncProtect(): void {
    const g = this.me.protect;
    if (this.awakenOpen) {
      if (g?.kind === 'awaken') this.awakenGuarded = true;
      else if (this.awakenGuarded && !g) {
        this.awakenOpen = false;
        toast('Hết thời gian bảo vệ: mở lại thức tỉnh ở chỗ an toàn', 'error', 4000);
      }
    }
    const text = g ? `🛡️ Đang được bảo vệ${g.left === null ? '' : ` · ${g.left} giây`}` : '';
    if (this.protectChip.textContent !== text) this.protectChip.textContent = text;
    this.protectChip.classList.toggle('hidden', !g);
  }

  /**
   * Opens the Class Awakening. Never by itself: it covers the screen and dying is permanent, so the player picks a safe
   * moment (HUD hint, panel O).
   */
  private openAwaken(): void {
    if (!this.me.awakenReady || this.me.dead || this.wheel.isOpen) return;
    if ((performance.now() - this.lastCombatAt) / 1000 < 3) {
      toast('Đang chiến đấu: tới chỗ an toàn rồi thức tỉnh', 'error');
      return;
    }
    this.awakenOpen = true;
    this.awakenGuarded = false;
    this.deps.send({ t: 'awakenOpen', open: true });
    this.syncPicker();
  }

  /** Opens the wheel still to be spun (HUD hint, panel T). */
  private openWheel(): void {
    const sp = this.me.spin;
    if (!sp || this.me.dead || this.wheel.isOpen || this.picker.isOpen) return;
    if ((performance.now() - this.lastCombatAt) / 1000 < 3) {
      toast('Đang chiến đấu: tới chỗ an toàn rồi quay', 'error');
      return;
    }
    this.closePanels();
    this.dropInput();
    this.wheelLater = false;
    this.wheelGuarded = false;
    this.wheelSeenSent = false;
    this.wheel.openStage(sp.stage, sp.tier);
  }

  /**
   * Awakening wheel (ui/wheel.ts): opens after the awakening, and on login while a spin is pending (only when the server
   * protects the player: it covers the screen) or its result was not seen; closes when the protected time has run out.
   */
  private syncWheel(): void {
    if (this.picker.isOpen) return;
    const w = this.me.wheel;
    if (this.wheel.isOpen) {
      if (this.wheel.waiting) {
        if (!this.me.cls) return;
        this.wheelGuarded = false;
        if (this.me.spin) this.wheel.openStage(this.me.spin.stage, this.me.spin.tier);
        else if (w) this.wheel.showResult(w);
      } else if (this.me.protect?.kind === 'wheel') this.wheelGuarded = true;
      else if ((this.me.dead || this.wheelGuarded) && this.wheel.idle) {
        if (!this.me.dead) toast('Hết thời gian bảo vệ: mở lại vòng quay ở chỗ an toàn', 'error', 4000);
        this.wheel.later();
      }
      return;
    }
    if (!this.me.lookSet) return;
    if (w && this.me.wheelSeen === false && !this.wheelSeenSent) {
      this.closePanels();
      this.dropInput();
      this.wheel.showResult(w);
    } else if (this.me.spin && !this.wheelLater && !this.me.dead && this.me.protect?.kind === 'wheel') this.openWheel();
  }

  /** The wheel overlay closed after an awakening: the character panel shows the new class and rank. */
  private afterWheel(): void {
    if (this.me.cls && !Object.values(this.panels).some((p) => p.isOpen)) this.togglePanel('character');
  }

  /** Talents that can be learned / raised now (dot on the Thiên phú menu button). */
  private talentsReady(): number {
    const t = this.me.talents ?? {};
    const e = this.me.essence ?? 0;
    return TALENT_ORDER.filter((id) => talentBlock(id, this.me.level, t, e) === null).length;
  }

  /** Owned skills that can be upgraded now + learnable scrolls in the bag (dot on the Kỹ năng menu button). */
  private skillsReady(): number {
    const owned = this.me.skills ?? {};
    const frags = countItem(this.me.inv, 'skill_fragment');
    const coins = countItem(this.me.inv, 'coin');
    let n = 0;
    for (const id of Object.keys(owned) as SkillId[]) {
      const lv = owned[id] ?? 0;
      if (lv <= 0 || lv >= rankSkillMaxLevel(this.me.rank ?? null, this.me.level) || !SKILLS[id]) continue;
      const c = skillUpgradeCost(SKILLS[id].tier, lv);
      if (frags >= c.fragments && coins >= c.coins) n++;
    }
    const classes = this.me.line ?? (this.me.cls ? [this.me.cls] : []);
    for (const s of this.me.inv) {
      const id = s ? skillOfScroll(s.item) : null;
      if (id && skillLearnBlock(id, this.me.level, classes, owned) === null) n++;
    }
    return n;
  }

  /** Opens "📰 Có gì mới" once per new version, when nothing else (picker, a panel) is in the way. */
  private maybeShowChangelog(): void {
    if (this.picker.isOpen || this.wheel.isOpen || !changelogUnseen()) return;
    if (Object.values(this.panels).some((p) => p.isOpen)) return;
    this.panels.changelog.show();
  }

  private update(dt: number, now: number): void {
    const typing = isTyping();
    const keys = this.input.keys;
    const led = currentGuide();
    if (led && !this.world.room && !this.dungeon && checkGuide(this.self.x, this.self.y, this.atlas.locations)) toast(`📍 Đã tới ${led.name}`);

    // Movement prediction (same collision code as the server). Keys are screen directions (W = up the screen);
    // screenDirToWorld turns them into a unit world vector, so speed, collision and POS stay in world tiles.
    if (this.canAct && !typing && this.me.sleeping) {
      // Asleep: no movement; any movement input wakes (the server would wake us on a move too).
      const [mx, my] = this.moveDir();
      if (mx !== 0 || my !== 0) this.wake();
    } else if (this.canAct && !typing) {
      const [dx, dy] = this.moveDir();
      this.combat.update();
      // Sprint (agent W, shared/movement.ts): Shift held or the touch 🏃 toggle, while moving and with stamina.
      const sprinting = this.sprint.update((isDown(keys, 'sprint') || this.input.sprintToggle) && !this.combat.guarding && this.combat.charge() < 0, dx !== 0 || dy !== 0, this.me, dt);
      // No mouse (touch): face where we walk.
      if ((dx !== 0 || dy !== 0) && !this.input.mouseIn && this.touch) this.pa = Math.atan2(dy, dx);
      const roll = this.combat.dodgeSpeed(now / 1000, dt);
      // The ground: shallow water slows, roads speed up, swimming, and the push of a current (also while standing still).
      const ground = groundMove(this.world, this.px, this.py, this.me.equip?.cloak?.item);
      if (ground.px || ground.py) {
        const r = moveCircle(this.world, this.px, this.py, ground.px * dt, ground.py * dt, PLAYER_RADIUS, false, this.mover);
        this.px = r.x;
        this.py = r.y;
      }
      if (roll > 0) {
        // The dodge carries the player by itself; small steps, so a slow frame does not jump a fence.
        const a = this.combat.st.a ?? this.pa;
        for (let left = roll * dt; left > 0; left -= 0.2) {
          const step = Math.min(0.2, left);
          const r = moveCircle(this.world, this.px, this.py, Math.cos(a) * step, Math.sin(a) * step, PLAYER_RADIUS, false, this.mover);
          this.px = r.x;
          this.py = r.y;
        }
      } else if (dx !== 0 || dy !== 0) {
        // Attacks, guarding, charging and gathering slow the walk (shared/action.ts actionMove): no free hit-and-run.
        // Class / attribute move speed (power.ts moveMult), talent Lanh lẹ (eff.moveMult) and statuses (slow, root, iron wall) as on the server.
        const tiredMult = this.me.cond?.includes('exhausted') ? EXHAUSTED_MOVE : 1;
        const base = PLAYER_SPEED * this.powerStats.moveMult * this.talents.moveMult * this.statusMove(now) * tiredMult * ground.mult;
        const speed = base * this.combat.move(now / 1000) * (sprinting ? SPRINT_MULT : 1);
        const step = speed * dt;
        const r = moveCircle(this.world, this.px, this.py, dx * step, dy * step, PLAYER_RADIUS, false, this.mover);
        if (Math.abs(r.x - this.px) + Math.abs(r.y - this.py) < step * 0.3) this.gateBump(dx, dy);
        this.px = r.x;
        this.py = r.y;
      }
    }

    if (!this.canAct && this.combat.st.kind !== 'idle') this.dropInput();

    // Everyone else, ~100 ms in the past.
    const rt = now - INTERP_DELAY_MS;
    for (const p of this.players.values()) p.interp.sample(rt, p);
    for (const m of this.monsters.values()) m.interp.sample(rt, m);
    for (const m of this.minions.values()) m.interp.sample(rt, m);
    this.live.frame(rt, now, dt, this.atlas.npcs);
    this.updateCare();

    // Camera + mouse.
    this.updateCamera(dt);
    if (this.renderer instanceof RoomRenderer) this.renderer.dock = this.touch && (this.placing || this.arranging) ? 5 : 0;
    // A hit taken or a heavy blow kicks the view for a moment.
    const kf = 1 - (now - this.kick.at) / 180;
    const kx = kf > 0 ? Math.sin(now * 0.09) * this.kick.amp * kf : 0;
    const ky = kf > 0 ? Math.cos(now * 0.11) * this.kick.amp * kf : 0;
    this.renderer.setCamera(this.camX + kx, this.camY + ky, this.tiles);
    if (this.input.mouseIn) [this.mouseWX, this.mouseWY] = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY);
    if (this.faceOverride && now < this.faceOverride.until) this.pa = this.faceOverride.a;
    else if (this.input.mouseIn && this.canAct) this.pa = Math.atan2(this.mouseWY - this.py, this.mouseWX - this.px);

    this.self.x = this.px;
    this.self.y = this.py;
    this.self.a = this.pa;
    this.self.state = this.selfState();
    this.updateSpeeds(dt);
    this.zone.update(this.world, this.px, this.py, this.held, now, this.zoneFirst);
    this.zoneFirst = false;

    this.updateHover();
    this.updatePlacement();

    // Actions.
    if (this.canAct && !this.me.sleeping) {
      if (!typing) this.gatherStroke(now);
    } else this.gathering = null;
    this.showSwings(now);
    this.updateMeter(now);

    // Position upload.
    this.posTimer += dt;
    if (this.posTimer >= POS_INTERVAL) {
      this.posTimer = Math.min(this.posTimer - POS_INTERVAL, POS_INTERVAL);
      if (this.canAct && (this.px !== this.sentX || this.py !== this.sentY || Math.abs(angleDiff(this.pa, this.sentA)) > 0.02)) {
        this.deps.send({ t: 'pos', x: this.px, y: this.py, a: this.pa, ...(this.sprint.active ? { sp: 1 as const } : {}) });
        this.sentX = this.px;
        this.sentY = this.py;
        this.sentA = this.pa;
      }
    }

    this.updateHud(now);
    if (!this.world.room) this.minimap.update(now);
  }

  /** Smooth follow (exponential, frame-rate independent), zoom easing, map clamp; snaps when asked or far away. */
  private updateCamera(dt: number): void {
    const w = this.world.w;
    const h = this.world.h;
    const edge = this.world.room ? 0 : CAM_EDGE; // a room's renderer keeps itself in view
    const tx = clamp(this.px, Math.min(edge, w / 2), Math.max(w - edge, w / 2));
    const ty = clamp(this.py, Math.min(edge, h / 2), Math.max(h - edge, h / 2));
    if (this.camSnap || Math.hypot(tx - this.camX, ty - this.camY) > CAM_SNAP_DIST) {
      this.camSnap = false;
      this.camX = tx;
      this.camY = ty;
    } else {
      const f = 1 - Math.exp(-CAM_FOLLOW * dt);
      this.camX += (tx - this.camX) * f;
      this.camY += (ty - this.camY) * f;
    }
    const z = 1 - Math.exp(-ZOOM_EASE * dt);
    this.tiles += (this.tilesTarget - this.tiles) * z;
    if (Math.abs(this.tilesTarget - this.tiles) < 0.005) this.tiles = this.tilesTarget;
  }

  /** Smoothed ground speed (tiles / s) of every drawn entity: idle / walk / run animation. */
  private updateSpeeds(dt: number): void {
    if (dt <= 0) return;
    const f = 1 - Math.exp(-SPEED_EASE * dt);
    const step = (v: { x: number; y: number; speed: number }) => {
      const p = this.prevPos.get(v);
      if (p) {
        const d = Math.hypot(v.x - p.x, v.y - p.y);
        // A jump (teleport, respawn) is not running.
        const inst = d > 3 ? 0 : d / dt;
        v.speed += (inst - v.speed) * f;
        if (v.speed < 0.02) v.speed = 0;
        p.x = v.x;
        p.y = v.y;
      } else this.prevPos.set(v, { x: v.x, y: v.y });
    };
    step(this.self);
    for (const p of this.players.values()) step(p);
    for (const m of this.monsters.values()) step(m);
    for (const m of this.minions.values()) step(m);
  }

  private selfState(): PlayerState {
    const held: ItemId | null = this.me.inv[this.me.sel]?.item ?? null;
    const base: PlayerState = this.selfSnap ?? {
      id: this.you,
      name: this.status.username,
      x: this.px,
      y: this.py,
      a: this.pa,
      hp: this.me.hp,
      maxHp: this.me.maxHp,
      dead: this.me.dead,
      held,
      swing: 0,
      admin: this.status.isAdmin,
      level: this.me.level,
      town: this.town?.name ?? null,
    };
    return {
      ...base,
      hp: this.me.hp,
      maxHp: this.me.maxHp,
      dead: this.me.dead,
      held,
      level: this.me.level,
      cls: this.me.cls ?? base.cls,
      look: this.me.look ?? base.look,
    };
  }

  /** The nearest alerted settlement for the HUD chip (raids anywhere, wandering threats only nearby). */
  private settlementView(): SettlementView | null {
    if (this.dungeon || this.world.room) return null;
    let best: SettlementView | null = null;
    let more = 0;
    for (const a of this.live.alerts.values()) {
      const dist = Math.hypot(a.x - this.px, a.y - this.py);
      if (a.kind === 'threat' && dist > 80) continue;
      if (best) more++;
      if (best && dist >= best.dist) continue;
      const dx = a.x - this.px;
      const dy = a.y - this.py;
      best = { name: a.name, raid: a.kind === 'raid', left: a.left, total: a.total, dist, dir: Math.atan2((dx + dy) / 2, dx - dy), inside: dist <= (this.atlas.locations.get(a.loc)?.r ?? 8), more: 0 };
    }
    if (best) best.more = more;
    return best;
  }

  private updateHud(now: number): void {
    const me = this.me;
    this.hud.setBars(me.hp, me.maxHp, me.hunger, me.maxHunger, me.stamina, me.maxStamina, me.shield?.hp ?? 0);
    // Survival readout; fields default for an older server.
    const tm = this.time;
    // Rework phase 5: players in the coast zone live in its own stormier weather (TimeState.coastWeather).
    const inCoast = !this.dungeon && !this.world.room && zoneAt(this.px, this.py, this.world.w, this.world.h) === 'coast';
    tm.weather = inCoast && tm.coastWeather ? tm.coastWeather : this.baseWeather;
    this.hud.setSurvival({
      thirst: me.thirst ?? me.maxThirst ?? 1,
      maxThirst: me.maxThirst ?? 1,
      rest: me.rest ?? REST_MAX,
      temp: me.temp ?? BODY_NORMAL,
      feels: me.feels ?? tm.env ?? 20,
      env: tm.env ?? 20,
      wet: me.wet ?? 0,
      cond: me.cond ?? [],
      weather: tm.weather ?? 'clear',
      weatherLeft: Math.max(0, (tm.weatherLeft ?? 0) - (now - this.timeAt) / 1000),
      fastNight: !!tm.fastNight,
      underground: !!this.dungeon,
      indoors: !!this.world.room,
    });
    this.hud.setRoom(this.roomView(now), !!this.world.room);
    this.hud.setSleeping(me.dead ? null : (me.sleeping ?? null), !!tm.fastNight);
    this.hud.setLevel(me.level, me.xp, me.xpNext);
    this.hud.setTalentPoints(this.talentsReady());
    this.hud.setSkillPoints(this.skillsReady());
    this.hud.setAttrPoints(me.cls ? this.powerStats.attrPoints : 0);
    const evo = evolutionCtx(me);
    const canEvolve = !!me.cls && evolutionsReady(evo) > 0;
    this.hud.setClass(me.cls ?? null, me.rank ?? null, canEvolve, classTitle(me.line ?? [], me.asc ?? []));
    this.hud.setTrial(me.dead ? null : trialProgress(evo));
    const res = this.powerStats.resource;
    const emp = me.empower ? SKILLS[me.empower.id] : null;
    this.hud.setClassHud({ res: res ? { def: res, value: me.res ?? 0 } : null, empower: emp ? { icon: emp.icon, name: emp.name, sec: me.empower!.sec } : null, minions: me.minions ?? null });
    this.hud.setAwaken(me.dead || this.picker.isOpen || this.wheel.isOpen ? null : me.awakenReady ? 'awaken' : me.spin ? 'spin' : canEvolve ? 'evolve' : null);
    const views = this.skillViews(now);
    this.skillBar.update(views);
    this.touch?.setSkills(views);
    this.hud.setStatus(this.statusChips(now));
    this.hud.setHotbar(me.inv, me.sel);
    this.hud.setGearWarnings(me.dead ? [] : this.gearWarnings(), me.owed?.length ?? 0);
    this.hud.setSmithJob(me.smithJob && !this.stationPanel.isOpen ? { item: jobOut(me.smithJob.recipe), left: me.smithJob.left, sec: me.smithJob.sec } : null);
    document.body.classList.toggle('panel-open', this.anyPanelOpen());
    const wh = me.wheel && TALENTS[me.wheel.talent] ? me.wheel : null;
    this.hud.setInnate(wh ? `${talentLabel(wh.talent, wh.tier)} · mỗi bậc ${TALENTS[wh.talent].desc}` : null, wh ? TALENTS[wh.talent].icon : undefined);

    // Clock + "how long until dark / dawn" (the time of day is extrapolated between snapshots).
    const t = this.localT(now);
    const night = isNight(t, this.dayFraction);
    const blood = !!this.time.bloodMoon;
    const cls = night ? (blood ? 'blood' : 'night') : 'day';
    const icon = night ? (blood ? '🩸' : '🌙') : '☀️';
    this.hud.setClock(`${icon} Ngày ${this.time.day} · ${clockLabel(t, this.dayFraction)}`, cls);
    const dg = this.dungeon;
    if (dg) {
      // Underground: the dungeon box instead of the house countdown, Blood Moon badge and safe-zone warning.
      this.dungeonHud?.update(dg, dg.gateSec - Math.max(0, now - this.dungeonAt) / 1000);
    } else if (this.cycleSeconds > 0) {
      // What one night zombie's hit takes from a wall tonight (server: raidBuildingDamage of its scaled damage).
      const hit = raidBuildingDamage(MONSTERS.zombie.damage * monsterScale(this.time.day, true).damage, MONSTERS.zombie.buildingMult);
      if (night) {
        const left = (1 - t) * this.cycleSeconds;
        this.hud.setCountdown(`☀️ Trời sáng sau ${mmss(left)}`, `${blood ? '🩸 ' : ''}Đêm ${this.time.day}: quái đánh nhà −${hit}/đòn`, cls, left, true);
      } else {
        const left = (this.dayFraction - t) * this.cycleSeconds;
        this.hud.setCountdown(`🌙 Trời tối sau ${mmss(left)}`, `${blood ? '🩸 Đêm nay Trăng máu · ' : 'Đêm nay: '}quái đánh nhà −${hit}/đòn`, blood ? 'blood' : left < 60 ? 'night' : 'day', left, false);
      }
    }
    this.hud.setBloodBadge(blood && !dg ? (night ? '🩸 Trăng máu — hãy cố thủ đến bình minh!' : '🩸 Đêm nay: Trăng máu') : null);
    this.hud.setPing(this.deps.getPing());
    this.hud.setDead(me.dead);
    const boss = this.bossInView();
    this.hud.setBoss(boss);
    const tv = this.targetView(now, boss);
    this.hud.setTarget(tv);
    this.monsterCard.set(tv ? this.targetKind : null); // rework phase 6: family / element / resist / behavior lines

    // Warnings are HUD alert icons now (SelfState.alerts, set on every snapshot).
    this.hud.setSettlement(this.settlementView());
    this.hud.setHazard(this.zone.hazardView(now));
    this.updateRealm(now);

    this.hud.setStory(this.storyView());
    // HUD redesign 2026-12-22: one contextual prompt, the build bar while placing, the HUD mode.
    this.hud.setPrompt(this.placing || this.arranging || me.dead ? [] : this.promptView());
    this.hud.setBuild(this.buildView());
    this.hud.setContext({
      building: !!this.placing || this.arranging,
      crafting: this.stationPanel.isOpen || this.smithPanel.isOpen || this.structPanel.isOpen,
      dialogue: !!this.panels.npc?.isOpen,
      combat: !!boss || !!tv || now - this.lastCombatAt < COMBAT_HUD_MS,
    });
    this.chat.setTownAvailable(!!me.townId);
    if (this.partyView && !this.paused && now - this.partyAt > PARTY_SILENT_MS) this.setParty(null);
    // Panels: cheap signature checks; some depend on position (stations, house / chest range), so tick a few times a second.
    if (now - this.lastPanelTick > 200) {
      this.lastPanelTick = now;
      const chestId = this.chestPanel.openId;
      if (chestId) {
        const b = this.world.buildings.get(chestId);
        const ok = !!b && this.distTo(b) <= INTERACT_RANGE + 1.2;
        if (!ok) this.chestPanel.hide();
      }
      const sid = this.structPanel.openId;
      if (sid) {
        const b = this.world.buildings.get(sid);
        if (!b || this.distTo(b) > INTERACT_RANGE + 1.2) this.structPanel.hide();
      }
      // Waystone list: walked away from the stone.
      if (this.waystonePanel.at && Math.hypot(this.waystonePanel.x + 0.5 - this.px, this.waystonePanel.y + 0.5 - this.py) > WAYSTONE_RANGE + 1.2) this.waystonePanel.hide();
      // Gate floor chooser: walked away from the gate.
      const gateId = this.gatePanel.gateId;
      if (gateId) {
        const lm = this.landmarks.get(gateId);
        if (!lm || this.distToTile(lm.x, lm.y) > INTERACT_RANGE + 1.2) this.gatePanel.hide();
      }
      // Walked away from the person: the talk is over (a date too, on the server).
      const talkTo = this.panels.npc instanceof NpcPanel ? this.panels.npc.npcId : null;
      if (talkTo) {
        const n = this.atlas.npcs.get(talkTo);
        if (!n || Math.hypot(n.x - this.px, n.y - this.py) > NPC_TALK_RANGE + 2) {
          // Mostly the NPC running to a fight or to shelter: say why the talk ended.
          this.closePanels();
          toast(n ? `${n.name} ở xa quá, câu chuyện dừng lại` : 'Câu chuyện dừng lại', 'info');
        }
      }
      for (const p of Object.values(this.panels)) if (p.isOpen) p.refresh();
    }
  }

  /** Time of day now, extrapolated from the last snapshot (never past the end of the cycle). */
  private localT(now: number): number {
    if (this.cycleSeconds <= 0) return this.time.t;
    return Math.min(0.99999, this.time.t + Math.max(0, now - this.timeAt) / 1000 / this.cycleSeconds);
  }

  private storyView(): StoryView | null {
    const g = this.me.goal;
    if (typeof g !== 'number' || g < 0) return null;
    if (g >= STORY.length) return { index: 0, total: STORY.length, title: '', hint: '', progress: null, reward: '' };
    const goal = STORY[g];
    const c = goal.check;
    let progress: StoryView['progress'] = null;
    if (c.kind === 'have') progress = { have: countItem(this.me.inv, c.item), need: c.qty };
    else if (c.kind === 'kill') progress = { have: this.me.goalProgress ?? 0, need: c.qty };
    const rw = goal.reward;
    const extra = [
      ...Object.entries(rw.items ?? {}).map(([i, n]) => `${n} ${ITEMS[i as ItemId].icon}`),
      ...(rw.blueprints ?? []).map((b) => `📘 ${BLUEPRINTS[b].name}`),
    ];
    const reward = `+${rw.xp} XP${rw.coin ? ` · +${rw.coin} 🟡` : ''}${extra.length ? ` · ${extra.join(' · ')}` : ''}`;
    const ch = CHAPTERS.find((c) => c.n === (goal.chapter ?? 1));
    const chapter = ch ? `📖 Chương ${ch.n}: ${ch.name}` : undefined;
    return { index: g + 1, total: STORY.length, title: goal.title, hint: goal.hint, progress, reward, chapter };
  }

  private bossInView(): { name: string; hp: number; maxHp: number; phase?: number } | null {
    for (const m of this.monsters.values()) {
      const d = MONSTERS[m.state.kind];
      if (d?.boss || d?.dungeonBoss) return { name: m.state.name ?? d.name, hp: m.state.hp, maxHp: m.state.maxHp, phase: m.state.phase };
    }
    return null;
  }

  // ================================================================ targeting

  private distToTile(tx: number, ty: number): number {
    return Math.hypot(tx + 0.5 - this.px, ty + 0.5 - this.py);
  }

  /** Distance to a building like the server measures it: furniture and houses to their nearest tile, others to the centre. */
  private distTo(b: BuildingState): number {
    if (this.world.room) return furnitureDist(b, this.px, this.py);
    if (b.type !== 'core') return this.distToTile(b.x, b.y);
    const f = HOUSE_FOOT;
    const dx = Math.max(b.x + f.dx0 + 0.5 - this.px, 0, this.px - (b.x + f.dx1 + 0.5));
    const dy = Math.max(b.y + f.dy0 + 0.5 - this.py, 0, this.py - (b.y + f.dy1 + 0.5));
    return Math.hypot(dx, dy);
  }

  /** At a house door outside (E goes in). */
  private atDoor(b: BuildingState): boolean {
    const a = houseApron(b);
    return this.distToTile(a.x, a.y) <= DOOR_RANGE;
  }

  /** At the own house: its door outside, or any floor inside (upgrade, repair). */
  private atOwnHouse(): boolean {
    const h = this.house;
    if (!h) return false;
    const r = this.world.room;
    if (r) return r.core === h.core;
    const b = this.world.buildings.get(h.core);
    return !!b && this.atDoor(b);
  }

  /** May the own player come into this house (BuildingState.open: the server knows the guest list)? */
  private houseAccess(b: BuildingState): boolean {
    return b.owner === this.status.username || this.status.isAdmin || !!b.open;
  }

  /** Things that open with E: houses, crafting buildings, chests, beds, survival structures. */
  private canInteract(b: BuildingState): boolean {
    if (b.type === 'core') return true; // a closed one says so
    const d = BUILDINGS[b.type];
    // Those we may not use too: the prompt says so before E.
    return isCraftStation(b.type) || !!d.container || !!d.place || b.type === 'home_chest';
  }

  /**
   * What the cursor points at. The renderer's pick (topmost upright sprite under the cursor: monster, node, treasure,
   * house…) comes first, so a tall tree or a monster standing in front of a house is what gets clicked; then the
   * ground point under the cursor (screenToWorld) for flat things and near-misses.
   */
  private updateHover(): void {
    this.hover = null;
    if (this.placing) return; // the ghost says it all
    this.hoverTreasure = null;
    if (!this.input.mouseIn || !this.canAct) return;
    const pk = this.renderer.pick(this.input.mouseX, this.input.mouseY);
    if (pk) {
      switch (pk.kind) {
        case 'monster': {
          const m = this.monsters.get(pk.id);
          if (m) {
            this.hover = this.monsterHover(m);
            return;
          }
          break;
        }
        case 'node': {
          const n = this.world.nodes.get(pk.id);
          if (n) {
            this.hover = { kind: 'node', node: n, inRange: this.nodeInRange(n.x, n.y) };
            return;
          }
          break;
        }
        case 'treasure':
          if (this.treasures.visible.has(pk.id)) {
            this.hoverTreasure = pk.id;
            return;
          }
          break;
        case 'building': {
          const b = this.world.buildings.get(pk.id);
          if (b && this.canInteract(b)) {
            this.hover = { kind: 'building', b, inRange: this.inReach(b) };
            return;
          }
          break;
        }
        case 'site': {
          const site = this.world.siteById.get(pk.id);
          if (site) {
            this.hover = this.siteHover(site);
            return;
          }
          break;
        }
        case 'player':
          break; // no PvP: look at what is on the ground under the cursor
      }
    }

    // Ground point fallback.
    const mx = this.mouseWX;
    const my = this.mouseWY;
    const tx = Math.floor(mx);
    const ty = Math.floor(my);
    let best: MonsterView | null = null;
    let bestD = Infinity;
    for (const m of this.monsters.values()) {
      const r = monsterRadius(m.state.kind);
      const d = Math.hypot(m.x - mx, m.y - my);
      if (d <= r + 0.35 && d - r < bestD) {
        best = m;
        bestD = d - r;
      }
    }
    if (best) {
      this.hover = this.monsterHover(best);
      return;
    }
    const node = this.world.nodeOnTile(tx, ty);
    if (node) {
      this.hover = { kind: 'node', node, inRange: this.nodeInRange(node.x, node.y) };
      return;
    }
    for (const t of this.treasures.visible.values()) {
      if (t.x === tx && t.y === ty) {
        this.hoverTreasure = t.id;
        return;
      }
    }
    const site = this.world.siteAt(tx, ty);
    if (site) {
      this.hover = this.siteHover(site);
      return;
    }
    const b = this.world.buildingOnTile(tx, ty);
    if (b && this.canInteract(b)) this.hover = { kind: 'building', b, inRange: this.inReach(b) };
  }

  private inReach(b: BuildingState): boolean {
    return b.type === 'core' ? this.atDoor(b) : this.distTo(b) <= INTERACT_RANGE;
  }

  private siteHover(site: SiteBuilding): Hover {
    return { kind: 'site', site, inRange: this.distToTile(site.apron.x, site.apron.y) <= DOOR_RANGE };
  }

  private monsterHover(m: MonsterView): Hover {
    const r = this.monsterReach(m);
    const near = r.dist <= r.reach;
    // No arrows: say so at any distance; other blocks only when the monster would otherwise be in reach.
    const blocked = r.blocked === 'ammo' || (near && r.blocked) ? r.blocked : null;
    return { kind: 'monster', m, inRange: near && !r.blocked, blocked };
  }

  private nodeInRange(tx: number, ty: number): boolean {
    return this.distToTile(tx, ty) <= HIT_RANGE + 0.5;
  }

  /** What the hand really uses: a broken or too-high-level piece counts as bare hands (server: usableHeld). */
  private get held(): ItemId | null {
    return usableSlot(this.me.inv[this.me.sel], this.me.level)?.item ?? null;
  }

  /**
   * The held item as a weapon (combat.ts weaponStats): reach (spear 2.4), cooldown, ranged range / ammo, stamina per
   * hit, crit. Public so the renderer can draw range rings (e.g. the bow's range) from the same numbers.
   */
  get weapon(): WeaponStats {
    return weaponStats(this.held);
  }

  /** Range of the held ranged weapon: the bow gets the ranger passive's extra range (power.ts rangeBonus). */
  private rangedRange(ws: WeaponStats): number {
    if (!ws.ranged) return ws.range;
    const wet = !ws.ranged.magic && !this.world.room && !this.dungeon && layerAt(this.px, this.py) === 'underwater';
    return (ws.ranged.range + (ws.ranged.magic ? 0 : this.powerStats.rangeBonus)) * (wet ? UNDERWATER_RANGE : 1);
  }

  /**
   * The held item against a monster (newest known position): center distance, reach (center to center),
   * and what blocks the hit even in reach (a bow without arrows).
   */
  private monsterReach(m: MonsterView): { dist: number; reach: number; blocked: HitBlock | null } {
    const l = m.interp.latest;
    const r = monsterRadius(m.state.kind);
    const dist = Math.hypot(l.x - this.px, l.y - this.py);
    const ws = this.weapon;
    if (ws.ranged) {
      const ammo = ws.ranged.ammo;
      return { dist, reach: this.rangedRange(ws) + r, blocked: !ammo || countItem(this.me.inv, ammo) > 0 ? null : 'ammo' };
    }
    return { dist, reach: ws.range + r, blocked: null };
  }

  /** The nearest thing in reach that the bag's tools can gather; `need` = the nearest one that lacks its tool. */
  private nearestNode(): { node: ResourceNode | null; need: ResourceNode | null } {
    let node: ResourceNode | null = null;
    let need: ResourceNode | null = null;
    let bestD = Infinity;
    let needD = Infinity;
    const range = Math.ceil(HIT_RANGE + 1);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - range; ty <= cy + range; ty++) {
      for (let tx = cx - range; tx <= cx + range; tx++) {
        const n = this.world.nodeOnTile(tx, ty);
        if (!n || !this.nodeInRange(tx, ty)) continue;
        const d = this.distToTile(tx, ty);
        if (gatherTool(this.me.inv, n.kind) === null) {
          if (d < needD) [need, needD] = [n, d];
        } else if (d < bestD) [node, bestD] = [n, d];
      }
    }
    return { node, need };
  }

  /** Trees and rocks need their tool (NodeDef.tool): which one, and on which hotbar key it is. */
  private warnTool(kind: NodeKind): void {
    const tool = NODES[kind].tool;
    if (!tool) return;
    const verb = kind === 'tree' || kind === 'elder_tree' ? 'chặt cây' : kind === 'rock' || kind.endsWith('_vein') ? 'đập đá' : `lấy ${NODES[kind].name.toLowerCase()}`;
    this.warn(`${ITEMS[tool].icon} Muốn ${verb} cần có ${ITEMS[tool].name} trong túi`);
  }

  /** Nearest chest, station or structure that opens with E within INTERACT_RANGE (houses have doors: doorNear). */
  private nearestInteractable(): { b: BuildingState; dist: number } | null {
    let best: { b: BuildingState; dist: number } | null = null;
    const r = Math.ceil(INTERACT_RANGE + 1);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - r; ty <= cy + r; ty++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        const b = this.world.buildingOnTile(tx, ty);
        if (!b || b.type === 'core' || !this.canInteract(b)) continue;
        if (this.distTo(b) > INTERACT_RANGE) continue;
        // A locked one only when there is nothing else to use.
        const d = this.distTo(b) + (this.locked(b) ? LOCKED_LAST : 0);
        if (!best || d < best.dist) best = { b, dist: d };
      }
    }
    return best;
  }

  /** The nearest door in reach (outdoors): a building of the map or a player house. */
  private doorNear(): DoorNear | null {
    if (this.world.room || this.dungeon) return null;
    let best: DoorNear | null = null;
    const r = Math.ceil(DOOR_RANGE) + 1;
    for (let ty = Math.floor(this.py) - r; ty <= Math.floor(this.py) + r; ty++) {
      for (let tx = Math.floor(this.px) - r; tx <= Math.floor(this.px) + r; tx++) {
        const site = this.world.siteAt(tx, ty);
        const b = site ? undefined : this.world.buildingOnTile(tx, ty);
        const core = b?.type === 'core' ? b : undefined;
        if (!site && !core) continue;
        const a = site ? site.apron : houseApron(core!);
        const dist = this.distToTile(a.x, a.y);
        if (dist > DOOR_RANGE || (best && dist >= best.dist)) continue;
        best = site ? { dist, site } : { dist, core: core! };
      }
    }
    return best;
  }

  /** Why a door does not open for us (null = it does). */
  private doorBlock(d: DoorNear): string | null {
    if (d.site) {
      const key = d.site.locked;
      return key && !this.status.isAdmin && countItem(this.me.inv, key) <= 0 ? `Khóa: cần ${ITEMS[key].icon} ${ITEMS[key].name}` : null;
    }
    return this.houseAccess(d.core) ? null : 'chủ nhà chưa mời bạn';
  }

  private useDoor(d: DoorNear): void {
    const why = this.doorBlock(d);
    if (why) {
      this.warn(d.core ? '🔒 Chủ nhà chưa mời bạn vào' : `🔒 ${why}`);
      return;
    }
    this.throughDoor({ t: 'enter', id: d.site ? d.site.id : d.core.id });
  }

  /** Enter, leave, stairs: stand still in the dark until the new map arrives. */
  private throughDoor(msg: C2S): void {
    if (!this.canAct) return;
    this.closePanels();
    this.cancelPlace();
    // The server measures from the last position it has.
    if (this.px !== this.sentX || this.py !== this.sentY) this.deps.send({ t: 'pos', x: this.px, y: this.py, a: this.pa });
    this.sentX = this.px;
    this.sentY = this.py;
    this.sentA = this.pa;
    this.deps.send(msg);
    this.doorUntil = performance.now() + 800;
    this.dropInput();
    roomFade.out();
  }

  /** Everything E can do in a room, nearest first: the door, stairs, people, furniture, chests, notes. */
  private roomTargets(room: InteriorView): { dist: number; line: PromptLine; run: () => void }[] {
    const out: { dist: number; line: PromptLine; run: () => void }[] = [];
    if (!room.floor) {
      const d = this.distToTile(room.exit.x, room.exit.y);
      if (d <= DOOR_RANGE) out.push({ dist: d, line: { key: 'interact', verb: 'Ra ngoài', name: '🚪' }, run: () => this.throughDoor({ t: 'leave' }) });
    }
    for (const st of room.stairs ?? []) {
      const d = this.distToTile(st.x, st.y);
      if (d <= DOOR_RANGE) {
        const up = st.to === 1 || (st.to === 0 && room.floor === 2);
        out.push({ dist: d, line: { key: 'interact', verb: up ? 'Đi lên' : 'Đi xuống', name: HOUSE_FLOOR_NAMES[st.to] }, run: () => this.throughDoor({ t: 'stairs', to: st.to }) });
      }
    }
    out.push(...this.realmTargets());
    const care = this.careHint?.e ? this.careHint : null;
    if (care) out.push({ dist: -1, line: this.careLine(care), run: () => this.doCare() });
    for (const n of this.npcsHere()) {
      if (n.id === care?.id || this.live.down(n.id)) continue;
      const d = Math.hypot(n.x - this.px, n.y - this.py);
      // People first: they stand among furniture that is always nearer.
      if (d <= NPC_TALK_RANGE) out.push({ dist: Math.min(d, 0.9 + d * 0.1), line: this.talkLine(n), run: () => this.deps.send({ t: 'npcTalk', id: n.id }) });
    }
    for (const n of this.atlas.notes.values()) {
      const d = this.distToTile(n.x, n.y);
      if (d <= INTERACT_RANGE) out.push({ dist: d, line: { key: 'interact', verb: 'Đọc ghi chép', name: '📜' }, run: () => this.deps.send({ t: 'noteRead', id: n.id }) });
    }
    const near = this.nearestInteractable();
    if (near) out.push({ dist: near.dist, line: this.buildingLine(near.b), run: () => this.openBuilding(near.b) });
    const tr = this.treasures.nearest(this.px, this.py);
    if (tr) out.push({ dist: tr.dist, line: { key: 'interact', verb: 'Mở', name: HUD_TREASURES[tr.tier]?.name ?? 'Rương' }, run: () => this.deps.send({ t: 'treasureOpen', id: tr.id }) });
    return out.sort((a, b) => a.dist - b.dist);
  }

  /** What the cursor is on in a room, when it is in reach (mouse only: it wins over the nearest thing). */
  private roomHover(): { line: PromptLine; run: () => void } | null {
    const ht = this.hoverTreasure ? this.treasures.visible.get(this.hoverTreasure) : undefined;
    if (ht && this.distToTile(ht.x, ht.y) <= INTERACT_RANGE) return { line: { key: 'interact', verb: 'Mở', name: HUD_TREASURES[ht.tier]?.name ?? 'Rương' }, run: () => this.deps.send({ t: 'treasureOpen', id: ht.id }) };
    const h = this.hover;
    if (h?.kind === 'building' && h.inRange) return { line: this.buildingLine(h.b), run: () => this.openBuilding(h.b) };
    return null;
  }

  private careLine(care: NonNullable<Game['careHint']>): PromptLine {
    return { key: 'interact', verb: care.text.replace(/^\[\[\w+\]\]:\s*/, ''), ok: care.ok };
  }

  private talkLine(n: NpcState): PromptLine {
    const role = HUD_NPC_ROLES[n.role];
    return { key: 'interact', verb: 'Nói chuyện', name: `${role?.icon ?? ''} ${n.name}${role ? ` · ${role.name}` : ''}` };
  }

  // ---------------------------------------------------------------- interact: use, gather, water (one key)

  /**
   * What the interact key does here, in order; the prompt says the same. A node under the cursor, then everything interact() opens, then
   * the nearest node, then water.
   */
  private interactPlan(): { k: 'gather'; node: ResourceNode } | { k: 'use' } | { k: 'water'; do: WaterUse } | null {
    if (this.placing || this.arranging) return null;
    const h = this.hover;
    if (h?.kind === 'node' && h.inRange && gatherTool(this.me.inv, h.node.kind) !== null) return { k: 'gather', node: h.node };
    if (this.usePanelOpen() || this.ePrompt()) return { k: 'use' };
    const { node } = this.nearestNode();
    if (node) return { k: 'gather', node };
    const w = this.waterUse();
    return w ? { k: 'water', do: w } : null;
  }

  private pressInteract(): void {
    if (!this.canAct || this.tradeBusy()) return;
    this.syncMouse();
    this.updateHover();
    const plan = this.interactPlan();
    if (plan?.k === 'gather') this.gathering = plan.node.id;
    else if (plan?.k === 'water') this.useWater(plan.do);
    else if (plan) this.interact();
    else {
      const { need } = this.nearestNode();
      if (need) this.warnTool(need.kind);
      else if (this.waterNear(DRINK_RANGE) === 'sea') this.warn('🌊 Nước biển mặn, không uống hay câu được');
      else if (this.waterNear(DRINK_RANGE)) this.warn('💧 Bạn không khát');
      else this.interact();
    }
  }

  /** While interact is held on something to gather: one stroke after the other, then the next node in reach. */
  private gatherStroke(now: number): void {
    if (!this.gathering) return;
    if (!this.combat.can('gather') || this.combat.st.kind === 'gather') return;
    let node = this.world.nodes.get(this.gathering);
    if (!node || !this.nodeInRange(node.x, node.y)) {
      const near = this.nearestNode();
      node = near.node ?? undefined;
      this.gathering = node?.id ?? null;
      if (!node) return;
    }
    const at = gatherTool(this.me.inv, node.kind);
    if (at === null) {
      this.warnTool(node.kind);
      this.gathering = null;
      return;
    }
    if (this.me.stamina < HIT_STAMINA_COST) {
      this.warn('⚡ Bạn đã kiệt sức — hãy nghỉ một chút');
      this.gathering = null;
      return;
    }
    const tool = at >= 0 ? (this.me.inv[at]?.item ?? null) : null;
    if (!this.combat.gather(this.hitSec(tool))) return;
    this.deps.send({ t: 'gather', id: node.id });
    this.me.stamina -= HIT_STAMINA_COST; // optimistic until the next snapshot
    const a = Math.atan2(node.y + 0.5 - this.py, node.x + 0.5 - this.px);
    const st = this.combat.st;
    this.faceOverride = { a, until: st.end * 1000 + 60 };
    this.self.act = ownAct({ ...st, a }, null, tool);
    const sound: Sfx = !NODES[node.kind].tool ? 'pluck' : node.kind === 'tree' || node.kind === 'elder_tree' ? 'chop' : 'mine';
    this.later.push({ at: now + (st.end - st.start) * 400, run: () => play(sound) });
  }

  // ---------------------------------------------------------------- attack, guard, dodge (game/combat.ts)

  /** Small things that happen a moment later (gathering sounds). */
  private later: { at: number; run: () => void }[] = [];

  private makeCombat(): ActionClient {
    return new ActionClient({
      send: (m) => this.deps.send(m),
      weapon: () => this.weapon,
      cat: () => moveCat(this.held),
      heldKey: () => `${this.me.sel}|${this.held}`,
      shield: () => !!wornActive(this.me.equip, { level: this.me.level, held: this.me.inv[this.me.sel] }).offhand,
      perk: () => this.perk,
      cooldown: () => this.hitSec(),
      speedK: () => this.hitSec() / Math.max(0.05, this.weapon.cooldown),
      stamina: () => ({ cur: this.me.stamina, max: this.me.maxStamina }),
      pay: (n) => {
        this.me.stamina = Math.max(0, this.me.stamina - n);
      },
      takeAmmo: () => {
        const ammo = this.weapon.ranged?.ammo;
        if (!ammo) return true;
        if (countItem(this.me.inv, ammo) <= 0) {
          this.warnBlocked('ammo');
          return false;
        }
        removeItem(this.me.inv, ammo, 1);
        return true;
      },
      aim: () => this.aimAngle(),
      dodgeDir: () => {
        const [dx, dy] = this.moveDir();
        return dx || dy ? Math.atan2(dy, dx) : this.pa;
      },
      rooted: () => this.statusMove(performance.now()) === 0,
      tired: () => {
        this.hud.blinkStamina();
        this.warn('⚡ Không đủ thể lực — hãy nghỉ một chút');
      },
      began: (st, move, charge) => this.actionBegan(st, move, charge),
    });
  }

  private get perk() {
    return COMBAT_PERKS[(this.me.line?.[0] ?? '') as keyof typeof COMBAT_PERKS] as (typeof COMBAT_PERKS)['warrior'] | undefined;
  }

  /** Walking direction of the keys or the joystick, world tiles (0, 0 = standing). Screen directions: W = up the screen. */
  private moveDir(): [number, number] {
    const keys = this.input.keys;
    let sx = (isDown(keys, 'right') ? 1 : 0) - (isDown(keys, 'left') ? 1 : 0);
    let sy = (isDown(keys, 'down') ? 1 : 0) - (isDown(keys, 'up') ? 1 : 0);
    // Touch joystick (full speed past its dead zone, any angle).
    if (sx === 0 && sy === 0) {
      sx = this.input.stickX;
      sy = this.input.stickY;
    }
    return screenDirToWorld(sx, sy);
  }

  /** Where attacks and skills go: the monster under the cursor, else the cursor; fingers: the nearest monster near reach, else ahead. */
  private aimPoint(reach: number): { x: number; y: number } {
    if (this.input.mouseIn) {
      this.syncMouse();
      if (this.hover?.kind === 'monster') return this.hover.m.interp.latest;
      return { x: this.mouseWX, y: this.mouseWY };
    }
    let best: { x: number; y: number } | null = null;
    let bestD = reach;
    for (const m of this.monsters.values()) {
      if (m.state.hide) continue;
      const l = m.interp.latest;
      const d = Math.hypot(l.x - this.px, l.y - this.py) - monsterRadius(m.state.kind);
      if (d < bestD) {
        best = l;
        bestD = d;
      }
    }
    return best ?? { x: this.px + Math.cos(this.pa) * 2, y: this.py + Math.sin(this.pa) * 2 };
  }

  private aimAngle(): number {
    const ws = this.weapon;
    const p = this.aimPoint(ws.ranged ? this.rangedRange(ws) * this.combat.aimRange : ws.range + 1.6);
    return Math.atan2(p.y - this.py, p.x - this.px);
  }

  private pressAttack(): void {
    // Tools and food in the hand: draw the first weapon of the hotbar (tools work from the bag).
    if (!this.weapon.cat) {
      const i = this.weaponSlot(-1);
      if (i !== null) {
        this.selectSlot(i);
        this.combat.update();
      }
    }
    const h = this.hover;
    if (h?.kind === 'node' && h.inRange && !this.monsterNear(4)) this.warn('🖐 Giữ [[interact]] để thu thập, chuột trái chỉ để đánh');
    this.combat.pressAttack();
  }

  private pressGuard(): void {
    if (this.combat.guardDef) this.combat.pressGuard();
    else this.interact(true); // bare hands: the right button still opens things
  }

  /** The next hotbar slot after `from` with a weapon we can use. */
  private weaponSlot(from: number): number | null {
    for (let k = 1; k <= HOTBAR_SIZE; k++) {
      const i = (from + k + HOTBAR_SIZE) % HOTBAR_SIZE;
      const it = usableSlot(this.me.inv[i], this.me.level)?.item;
      if (it && weaponStats(it).cat) return i;
    }
    return null;
  }

  private monsterNear(dist: number): boolean {
    for (const m of this.monsters.values()) if (!m.state.hide && Math.hypot(m.x - this.px, m.y - this.py) < dist) return true;
    return false;
  }

  /** Own action started (game/combat.ts): pose, facing, sound. */
  private actionBegan(st: ActionState, move: AttackMove | null, charge: number): void {
    const now = performance.now();
    this.gathering = null;
    this.self.act = ownAct(st, move, this.held);
    if (st.kind === 'attack') {
      const a = st.a ?? this.pa;
      this.faceOverride = { a, until: Math.max(st.hitEnd * 1000 + 80, now + 220) };
      if (this.monsterNear(9)) this.lastCombatAt = now;
      this.pending = { at: now, trait: this.weapon.trait, charge, heavy: (move?.poise ?? 0) >= 26 };
    } else if (st.kind === 'dodge') {
      this.faceOverride = { a: st.a ?? this.pa, until: st.hitEnd * 1000 };
      play('dodge');
      this.fx.add({ t: 'fx', kind: 'dash', x: this.px, y: this.py, x2: this.px + Math.cos(st.a ?? 0) * 0.8, y2: this.py + Math.sin(st.a ?? 0) * 0.8 });
    } else if (st.kind === 'stagger') play('stagger');
  }

  /** The trail and sound of every melee swing when its active part begins, own and others'; shots only sound. */
  private showSwings(now: number): void {
    if (this.later.length) {
      const due = this.later.filter((l) => now >= l.at);
      this.later = this.later.filter((l) => now < l.at);
      for (const l of due) l.run();
    }
    if (this.combat.justCharged()) {
      this.fx.sparkle(this.px, this.py, 0.8, 8, '#ffe28a', 2.4);
      play('charged');
    }
    // The own pose follows the prediction: a hold ends, a stagger comes from the server.
    const st = this.combat.st;
    if (st.kind === 'idle' ? this.self.act && this.self.act.k !== 'attack' : st.kind === 'charge' && this.self.act?.k !== 'charge') this.self.act = st.kind === 'idle' ? null : ownAct(st, null, this.held);
    const show = (p: PlayerView): void => {
      const act = p.act;
      if (!act || act.shown || act.k !== 'attack' || now < act.hitAt) return;
      act.shown = true;
      const own = p === this.self;
      if (own && this.combat.st.kind !== 'attack' && now < act.hitEnd) return; // cancelled by a dodge
      const ws = weaponStats(own ? this.held : p.state.held);
      const dist = Math.hypot(p.x - this.px, p.y - this.py);
      const heavy = (act.move?.poise ?? 0) >= 26;
      if (act.move?.shape) this.fx.swing(p.x, p.y, act.a ?? p.a, ws.range, act.move, act.hitEnd - act.hitAt);
      play(ws.ranged ? (ws.ranged.magic ? 'cast' : 'shoot') : heavy ? 'swingHeavy' : (act.move?.poise ?? 10) < 10 ? 'swingLight' : 'swing', dist);
      if (own && heavy && !ws.ranged) this.shake(0.05);
    };
    show(this.self);
    for (const p of this.players.values()) show(p);
  }

  private shake(amp: number): void {
    const now = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || (now - this.kick.at < 120 && amp < this.kick.amp)) return;
    this.kick = { amp, at: now };
  }

  /** Hint for a monster in reach that the held item cannot hit (rate-limited, nothing is sent). */
  private warnBlocked(why: HitBlock): void {
    if (why === 'ammo') this.warn('🏹 Hết mũi tên: làm thêm ở Bàn chế tạo hoặc Xưởng mộc');
  }

  /** Charge meter, crossbow reload, and the draw pose of the own figure. */
  private updateMeter(now: number): void {
    const c = this.combat.charge(now / 1000);
    let view: Parameters<CombatMeter['set']>[0] = null;
    if (c >= 0 && now / 1000 - this.combat.chargeFrom > 0.09) view = { kind: 'charge', f: c };
    else if (this.weapon.trait?.kind === 'reload') {
      const left = this.combat.readyAt - now / 1000;
      if (left > 0) view = { kind: 'reload', f: clamp(1 - left / this.hitSec(), 0, 1) };
      else if (left > -0.35) view = { kind: 'reload', f: 1 };
    }
    this.meter.set(view);
    if (view) {
      const [x, y] = this.renderer.project(this.px, this.py, 0);
      this.meter.place(x, y);
    }
  }

  // ---------------------------------------------------------------- weapon traits: what the own attack shows

  /** The staff's next element (0 fire, 1 ice, 2 lightning). */
  private element = 0;
  /** The attack in flight, until its first damage number shows. */
  private pending: { at: number; trait: WeaponTrait | null; charge: number; heavy: boolean } | null = null;

  /** A damage number landed at x, y: the trait effect of the own attack on that monster. */
  private traitLand(x: number, y: number): void {
    const p = this.pending;
    if (!p || performance.now() - p.at > 1500) return;
    const reach = this.weapon.ranged ? 20 : this.weapon.range + 2;
    let id: string | null = null;
    let bestD = 1.1;
    let behind = false;
    for (const m of this.monsters.values()) {
      const l = m.interp.latest;
      const d = Math.hypot(l.x - x, l.y - y);
      if (d >= bestD) continue;
      bestD = d;
      id = m.id;
      behind = Math.abs(angleDiff(m.a, Math.atan2(l.y - this.py, l.x - this.px))) <= Math.PI / 3;
    }
    if (!id || Math.hypot(x - this.px, y - this.py) > reach) return;
    this.pending = null;
    const now = performance.now();
    this.targetId = id;
    this.targetAt = this.lastCombatAt = now;
    if (p.heavy) this.shake(0.07);
    switch (p.trait?.kind) {
      case 'sunder':
        this.fx.sparkle(x, y, 0.6, 7, '#b8c4d4', 3.4);
        break;
      case 'stun':
        this.fx.sparkle(x, y, 0.1, 9, '#c8b08a', 2.6);
        break;
      case 'backstab':
        if (behind) this.fx.sparkle(x, y, 0.6, 12, '#ff4a5a', 3.4);
        break;
      case 'reload':
        this.fx.sparkle(x, y, 0.5, 10, '#ffe9b0', 4);
        break;
      case 'elements':
        this.fx.sparkle(x, y, 0.5, 9, ['#ff8a3a', '#9fe4ff', '#fff27a'][this.element], 2.8);
        this.element = (this.element + 1) % 3;
        break;
      case 'mend':
        this.fx.sparkle(x, y, 0.6, 6, '#fff0a8', 2);
        break;
      case 'focus':
        this.fx.rise(this.px, this.py, 3, '#8fb4ff');
        break;
      default:
        break;
    }
  }

  // ================================================================ skills (Q, Z, X)

  /** Seconds of cooldown left of a skill: the last snapshot counted down locally, or the optimistic one after a cast. */
  private skillCdLeft(id: SkillId, now: number): number {
    const base = this.me.skillCd?.[id] ?? 0;
    let left = Math.max(0, base - (now - this.skillCdAt) / 1000);
    if (now < this.optimisticUntil) {
      const end = this.optimisticCd.get(id);
      if (end !== undefined) left = Math.max(left, (end - now) / 1000);
    }
    return left;
  }

  /** Before a new snapshot replaces `me`: remember the length of every cooldown that (re)started (for the sweep). */
  private trackSkillCds(next: SelfState, now: number): void {
    const cds = next.skillCd ?? {};
    for (const k of Object.keys(cds) as SkillId[]) {
      const v = cds[k] ?? 0;
      if (!this.cdMax.has(k) || v > this.skillCdLeft(k, now) + 0.25) this.cdMax.set(k, v);
    }
    for (const k of this.cdMax.keys()) if (!(k in cds) && !(now < this.optimisticUntil && this.optimisticCd.has(k))) this.cdMax.delete(k);
  }

  /** Why the skill in a bar slot cannot be cast now, cooldown aside (null = it can). */
  private skillReason(id: SkillId, rank: number): string | null {
    if (this.me.dead) return 'Bạn đã gục ngã';
    if (rank <= 0) return 'Chưa học kỹ năng này ([[skills]])';
    const d = this.ownSkill(id);
    if (!ART_IDS.has(id) && !skillAllowed(id, this.me.line ?? [])) return d.tree === 'common' ? 'Không dùng được' : `Chỉ lớp ${CLASSES[d.tree].name} dùng được`;
    const ws = this.weapon;
    if (d.needs === 'bow' && (!ws.ranged || ws.ranged.magic)) return 'Cần cầm cung hoặc nỏ 🏹';
    if (d.needs === 'staff' && !ws.ranged?.magic) return 'Cần cầm vũ khí phép 🔮';
    if (d.needs === 'melee' && ws.ranged) return `Cần vũ khí cận chiến (đang cầm vũ khí ${ws.ranged.magic ? 'phép' : 'tầm xa'})`;
    const ammo = atRank(d.ammo, rank);
    if (ammo > 0) {
      const have = countItem(this.me.inv, ws.ranged?.ammo ?? 'arrow');
      if (have < ammo) return `Thiếu mũi tên ${ITEMS.arrow.icon} (cần ${ammo}, có ${have})`;
    }
    if (this.lacksPoints(d)) {
      const r = this.powerStats.resource;
      return r ? `Cần ${spendNeed(d)} ${r.icon} ${r.name} (đang có ${Math.floor(this.me.res ?? 0)})` : 'Cần cơ chế của lớp chuyên môn';
    }
    // 5% of the max hp always stays (server HP_COST_KEEP).
    const hp = atRank(d.hpCost, rank);
    if (hp > 0 && this.me.hp < (hp + 0.05) * this.me.maxHp) return 'Không đủ máu để dùng kỹ năng này';
    if (d.target === 'minions' && !this.me.minions?.used) return 'Chưa có vật triệu hồi nào';
    const st = this.skillStamina(id, rank);
    if (st > 0 && this.me.stamina < st) return `Không đủ thể lực (cần ${st} ⚡)`;
    if (d.target === 'dash' && this.statusMove(performance.now()) === 0) return 'Đang không đi được nên không lướt được';
    return null;
  }

  /** The own version of a skill (class upgrades, the ascension's bonus for the first ultimate). */
  private ownSkill(id: SkillId): OwnSkill {
    if (ART_IDS.has(id)) return WEAPON_ARTS[id.slice(3) as WeaponCat] as OwnSkill;
    return barSkill(id, this.me.skillBar ?? [], this.me.line ?? [], this.me.asc ?? []);
  }

  /** Not enough of the class resource. */
  private lacksPoints(d: OwnSkill): boolean {
    return Math.floor(this.me.res ?? 0) < spendNeed(d);
  }

  /** Stamina of a cast. */
  private skillStamina(id: SkillId, rank: number): number {
    return Math.round(atRank(this.ownSkill(id).stamina, rank) * this.powerStats.skillStaminaMult * 10) / 10;
  }

  /** Cooldown of a cast for the optimistic sweep (the server confirms). */
  private castCooldown(id: SkillId, rank: number): number {
    const d = this.ownSkill(id);
    const r = this.weapon.ranged;
    return skillCooldown(d, rank, this.powerStats, skillDamageType(d, r ? (r.magic ? 'magic' : 'ranged') : 'melee'));
  }

  /** Skill in a bar slot (ART_SLOT = the art of the held weapon) and its rank. */
  private slotSkill(slot: number): { id: SkillId | null; rank: number } {
    if (slot === ART_SLOT) {
      const cat = this.weapon.cat;
      return cat ? { id: WEAPON_ARTS[cat].id, rank: artRank(this.me.level) } : { id: null, rank: 0 };
    }
    const id = this.me.skillBar?.[slot] ?? null;
    return id && SKILLS[id] ? { id, rank: this.me.skills?.[id] ?? 0 } : { id: null, rank: 0 };
  }

  /** HUD view of the weapon art, then of every skill bar slot. */
  private skillViews(now: number): SkillSlotView[] {
    const out: SkillSlotView[] = [];
    for (let i = ART_SLOT; i < SKILL_BAR_SIZE; i++) {
      const { id, rank } = this.slotSkill(i);
      if (!id) {
        out.push({ id: null, def: null, poor: false, rank: 0, cd: 0, cdMax: 1, reason: null, cost: '' });
        continue;
      }
      const cd = this.skillCdLeft(id, now);
      const def = this.ownSkill(id);
      out.push({
        id,
        def,
        poor: this.lacksPoints(def),
        rank,
        cd,
        cdMax: Math.max(cd, this.cdMax.get(id) ?? this.castCooldown(id, Math.max(1, rank))),
        reason: this.skillReason(id, rank),
        cost: skillCostText(def, Math.max(1, rank), this.powerStats.skillStaminaMult, this.powerStats.resource),
      });
    }
    return out;
  }

  /**
   * The monster an 'enemy' skill hits: the hovered one if valid, else the nearest valid one to the player. Valid =
   * within the skill's range (0 = the held weapon's reach) + radius.
   */
  private skillTarget(id: SkillId): { id: string; x: number; y: number } | null {
    const d = this.ownSkill(id);
    const ws = this.weapon;
    const range = d.range > 0 ? d.range : ws.ranged ? this.rangedRange(ws) : ws.range;
    // Ranged picks (hunter's mark, poison thorn…): the monster nearest the cursor; melee: the nearest to the player.
    const byCursor = d.range > 0 && this.input.mouseIn;
    const valid = (m: MonsterView): { x: number; y: number; dist: number } | null => {
      const l = m.interp.latest;
      const dist = Math.hypot(l.x - this.px, l.y - this.py);
      if (dist > range + monsterRadius(m.state.kind) + REACH_SLACK) return null;
      return { x: l.x, y: l.y, dist };
    };
    const h = this.hover;
    if (h?.kind === 'monster') {
      const v = valid(h.m);
      if (v) return { id: h.m.id, x: v.x, y: v.y };
    }
    let best: { id: string; x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const m of this.monsters.values()) {
      if (m.state.hide) continue; // unrevealed ambushers are never auto-targeted
      const v = valid(m);
      if (!v) continue;
      const dd = byCursor ? Math.hypot(v.x - this.mouseWX, v.y - this.mouseWY) : v.dist - monsterRadius(m.state.kind);
      if (dd < bestD) {
        bestD = dd;
        best = { id: m.id, x: v.x, y: v.y };
      }
    }
    return best;
  }

  /** A skill key (or a click on the HUD slot): casts bar slot `slot` (ART_SLOT = weapon art) now, or right after the running action. */
  private castSkill(slot: number): void {
    const now = performance.now();
    if (!this.canAct || slot < ART_SLOT || slot >= SKILL_BAR_SIZE) return;
    if (this.tradePanel.isOpen) return;
    const { id, rank } = this.slotSkill(slot);
    if (!id) {
      this.skillBar.pressed(slot, false);
      this.warn(slot === ART_SLOT ? 'Cầm vũ khí để dùng kỹ năng vũ khí' : 'Ô kỹ năng trống: mở bảng Kỹ năng ([[skills]]) để học và gắn kỹ năng');
      return;
    }
    const d = this.ownSkill(id);
    const reason = this.skillReason(id, rank);
    if (reason) {
      this.skillBar.pressed(slot, false);
      this.warn(`${d.icon} ${reason}`);
      return;
    }
    const cd = this.skillCdLeft(id, now);
    if (cd > 0.05) {
      this.skillBar.pressed(slot, false);
      this.warn(`⏳ ${d.name}: còn ${cd.toFixed(1)} giây`);
      return;
    }
    if (now - this.lastSkillSendAt < 150) return;
    this.combat.cast(() => this.sendCast(slot, id, rank));
  }

  private sendCast(slot: number, id: SkillId, rank: number): void {
    const now = performance.now();
    if (!this.canAct || this.slotSkill(slot).id !== id) return;
    const d = this.ownSkill(id);
    // Aim: the cursor (fingers: the nearest monster), else 2 tiles ahead along the facing.
    let { x: ax, y: ay } = this.aimPoint(Math.max(d.range, 3));
    let target: string | undefined;
    if (d.target === 'enemy') {
      const t = this.skillTarget(id);
      if (!t) {
        this.skillBar.pressed(slot, false);
        this.warn(`${d.icon} Không có quái trong tầm của ${d.name}`);
        return;
      }
      target = t.id;
      ax = t.x;
      ay = t.y;
    }
    this.lastSkillSendAt = now;
    this.deps.send({ t: 'skill', slot, x: ax, y: ay, ...(target ? { id: target } : {}) });

    // Optimistic: cost, cooldowns (own + global), animation, facing. The next snapshots confirm or correct it.
    this.me.stamina -= this.skillStamina(id, rank);
    const ammo = atRank(d.ammo, rank);
    if (ammo > 0) removeItem(this.me.inv, this.weapon.ranged?.ammo ?? 'arrow', ammo);
    if (d.spend && this.me.res !== undefined) this.me.res = d.spend.points === 'all' ? 0 : this.me.res - d.spend.points;
    this.me.hp -= atRank(d.hpCost, rank) * this.me.maxHp;
    const own = this.castCooldown(id, rank);
    this.optimisticCd.clear();
    this.optimisticCd.set(id, now + own * 1000);
    this.cdMax.set(id, own);
    for (const other of [...(this.me.skillBar ?? []), this.slotSkill(ART_SLOT).id]) {
      if (!other || other === id || this.skillCdLeft(other, now) >= SKILL_GCD_SEC) continue;
      this.optimisticCd.set(other, now + SKILL_GCD_SEC * 1000);
      this.cdMax.set(other, SKILL_GCD_SEC);
    }
    this.optimisticUntil = now + SKILL_OPTIMISTIC_MS;
    this.self.castAt = now;
    this.self.castSkill = id;
    this.self.act = null;
    this.gathering = null;
    this.combat.casting(d.castMs / 1000);
    play('cast');
    if (d.target !== 'self' && d.target !== 'minions') {
      this.faceOverride = { a: Math.atan2(ay - this.py, ax - this.px), until: now + Math.max(220, d.castMs) };
    }
    if (target) {
      this.targetId = target;
      this.targetAt = now;
    }
    if (d.mult.length || d.status) this.lastCombatAt = now;
    this.skillBar.pressed(slot, true);
  }

  private sendSkillBar(bar: (SkillId | null)[]): void {
    this.deps.send({ t: 'skillBar', bar });
    this.me.skillBar = bar; // optimistic; the next snapshot confirms
    this.skillPanel.refresh(true);
  }

  // ================================================================ HUD helpers (target, status, fx hints)

  /** The target bar: the hovered monster, else the one last hit (for TARGET_KEEP_MS); bosses have their own bar. */
  private targetView(now: number, boss: { name: string } | null): TargetView | null {
    let m: MonsterView | undefined;
    const h = this.hover;
    if (h?.kind === 'monster') m = h.m;
    else if (this.targetId && now - this.targetAt < TARGET_KEEP_MS) m = this.monsters.get(this.targetId);
    if (!m) return null;
    const d = MONSTERS[m.state.kind];
    if (!d) return null;
    const isBoss = !!(d.boss || d.dungeonBoss || d.nestBoss);
    if ((d.boss || d.dungeonBoss) && boss && boss.name === (m.state.name ?? d.name)) return null; // already in the boss bar
    const st = m.state;
    this.targetKind = st.kind;
    return {
      name: d.name,
      hp: st.hp,
      maxHp: st.maxHp,
      boss: isBoss || !!st.tier,
      enraged: !!st.enraged,
      lv: st.lv,
      tier: st.tier && MONSTER_TIERS[st.tier] ? st.tier : undefined,
      mods: st.mods,
      st: st.st,
      phase: st.phase,
    };
  }

  /** Combat status chips: Battle Focus, attack slowdown, exhausted. */
  private statusChips(now: number): StatusChip[] {
    const out: StatusChip[] = [];
    // Own statuses (SelfState.status), counted down locally between snapshots; one chip per status id.
    const t = now / 1000;
    const seen = new Set<string>();
    if (!this.me.dead) {
      for (const s of this.myStatus) {
        const left = s.until - t;
        const def = STATUSES[s.id];
        if (left <= 0.05 || !def || seen.has(s.id)) continue;
        seen.add(s.id);
        out.push({
          key: `st:${s.id}`,
          icon: def.icon,
          text: `${def.name} ${Math.ceil(left)}s`,
          cls: def.buff ? 'good' : 'bad',
          tip: statusTip(s.id, s.power, left),
        });
      }
    }
    if (!this.me.dead && this.combat.riposteUntil > t) out.push({ key: 'riposte', icon: '⚡', text: 'Phản công', cls: 'good', tip: 'Vừa phản đòn: nhát đánh kế tiếp mạnh hơn 60%' });
    if (this.sprint.active) out.push({ key: 'sprint', icon: '🏃', text: 'Chạy nhanh', cls: 'info', tip: `Giữ [[sprint]]: chạy nhanh ×${SPRINT_MULT}, tốn ${Math.round(SPRINT_STAMINA_FRAC * 100)}% thể lực mỗi giây` }); // agent W
    if (!this.me.dead && this.me.stamina < 1) out.push({ key: 'tired', icon: '💨', text: 'Kiệt sức', cls: 'bad', tip: 'Hết thể lực: không đánh được. Nghỉ, ăn hoặc uống nước.' });
    return out;
  }

  /** Who a damage number belongs to: a player (red, "-N") or a monster (boss: fixed readable size). */
  private fxHint(x: number, y: number): FxHint {
    let monD = Infinity;
    let boss = false;
    for (const m of this.monsters.values()) {
      const l = m.interp.latest;
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < monD) {
        monD = d;
        const def = MONSTERS[m.state.kind];
        boss = !!(def?.boss || def?.dungeonBoss || def?.nestBoss);
      }
    }
    let plD = Math.hypot(this.px - x, this.py - y);
    for (const p of this.players.values()) plD = Math.min(plD, Math.hypot(p.interp.latest.x - x, p.interp.latest.y - y));
    if (plD < 0.9 && plD < monD) return { self: true };
    return monD < 2.5 ? { boss } : {};
  }

  /** Sounds of combat effects; a block or parry on the own spot also tells the prediction. */
  private fxSound(m: Extract<S2C, { t: 'fx' }>): void {
    const d = Math.hypot(m.x - this.px, m.y - this.py);
    const own = d < (m.kind === 'parry' ? 1.6 : 0.8);
    switch (m.kind) {
      case 'block':
        play('block', d);
        if (own) this.combat.guarded(false);
        return;
      case 'parry':
        play('parry', d);
        if (own && this.combat.guarding) {
          this.combat.guarded(true);
          this.shake(0.06);
        }
        return;
      case 'guardbreak':
        play('guardbreak', d);
        if (own) this.shake(0.14);
        return;
      case 'perfect':
        play('perfect', d);
        return;
      case 'stagger':
        play('stagger', d);
        return;
      case 'reaction':
        play('weak', d);
        return;
    }
  }

  /** Rate-limited error toast for repeated actions. */
  private warn(text: string): void {
    const now = performance.now();
    if (now - this.lastWarnAt < 1500) return;
    this.lastWarnAt = now;
    toast(text, 'error', 2000);
  }

  // ================================================================ interaction (E / right click)

  /** A panel of something in the world is open: interact closes it. */
  private usePanelOpen(): boolean {
    return this.chestPanel.isOpen || this.panels.house.isOpen || this.gatePanel.isOpen || this.waystonePanel.isOpen || this.structPanel.isOpen || this.stationPanel.isOpen;
  }

  /** The interact key (pressInteract), a tap on something, or the right button with bare hands. */
  private interact(fromMouse = false): void {
    if (!this.canAct || this.tradeBusy()) return;
    if (this.placing || this.arranging) return;
    if (this.usePanelOpen()) {
      this.closePanels();
      return;
    }
    if (this.dungeon) {
      this.dungeonInteract(this.dungeon, fromMouse);
      return;
    }
    const room = this.world.room;
    if (room) {
      (this.roomHover() ?? this.roomTargets(room)[0])?.run();
      return;
    }
    // A door in reach, unless somebody stands even closer.
    const door = this.doorNear();
    if (door && !this.closerThanDoor(door.dist)) {
      this.useDoor(door);
      return;
    }
    // Atlas first: a lair entrance (claim the reward / enter), a dungeon gate, an NPC, a lore note, a broken bridge.
    if (this.atlasInteract()) return;
    const gate = this.nearestGate();
    if (gate) {
      this.enterGate(gate.lm);
      return;
    }
    // A hidden treasure under the cursor (right click / E while pointing at it).
    const ht = this.hoverTreasure ? this.treasures.visible.get(this.hoverTreasure) : undefined;
    if (ht) {
      if (this.distToTile(ht.x, ht.y) > INTERACT_RANGE) this.warn('Quá xa — hãy lại gần rương hơn');
      else this.deps.send({ t: 'treasureOpen', id: ht.id });
      return;
    }
    const h = this.hover;
    if (h && (h.kind === 'site' || (h.kind === 'building' && h.b.type === 'core'))) {
      this.warn('🚪 Lại gần cửa hơn để vào');
      return;
    }
    if (h && h.kind === 'building') {
      if (!h.inRange) this.warn('Quá xa — hãy lại gần hơn');
      else this.openBuilding(h.b);
      return;
    }
    // Everything in reach; the nearest wins.
    const cands: { dist: number; run: () => void }[] = [];
    const near = this.nearestInteractable();
    if (near) cands.push({ dist: near.dist, run: () => this.openBuilding(near.b) });
    const tr = this.treasures.nearest(this.px, this.py);
    if (tr) cands.push({ dist: tr.dist, run: () => this.deps.send({ t: 'treasureOpen', id: tr.id }) });
    if (cands.length) {
      cands.sort((a, b) => a.dist - b.dist);
      cands[0].run();
      return;
    }
  }

  /** Something E would rather use than a door at distance `dist`: someone wounded, or a person nearer than the door. */
  private closerThanDoor(dist: number): boolean {
    if (this.careHint?.e) return true;
    for (const n of this.npcsHere()) if (!this.live.down(n.id) && Math.hypot(n.x - this.px, n.y - this.py) < Math.min(dist, NPC_TALK_RANGE)) return true;
    return false;
  }

  /** Finds the wounded NPC or damaged fixture in reach and words its prompt. */
  private updateCare(): void {
    this.careHint = null;
    const door = this.doorNear();
    this.doorHint = door ? (door.site?.id ?? door.core!.id) : null;
    if (!this.canAct || this.dungeon) return;
    // Nearest NPC that E would talk to (a fallen one cannot talk).
    let talk = Infinity;
    const pt = this.live.patient(this.atlas.npcs, this.px, this.py);
    const item = pt ? helpItem(this.me.inv) : null;
    for (const n of this.npcsHere()) {
      if (n.id === pt?.n.id || this.live.down(n.id)) continue;
      const d = Math.hypot(n.x - this.px, n.y - this.py);
      if (d <= NPC_TALK_RANGE) talk = Math.min(talk, d);
    }
    // Without a bandage, E still talks to somebody who is hurt but standing.
    if (pt && (pt.down || item) && (pt.down || pt.dist <= talk)) {
      const def = item ? ITEMS[item.item] : null;
      const first = ITEMS[NPC_HELP_ITEMS[0].item];
      const text = def ? `[[interact]]: ${pt.down ? 'cứu dậy' : 'băng bó'} · dùng ${def.icon} ${def.name}` : `🆘 Cần ${first.icon} ${first.name} hoặc thuốc để cứu`;
      this.careHint = { id: pt.n.id, kind: 'npc', text, ok: !!def, dist: pt.dist, e: true };
      return;
    }
    const fx = this.live.damagedFixture(this.px, this.py);
    if (!fx) return;
    const cost = repairCost(fx.f, this.me.inv);
    const ok = cost.every((c) => c.have >= c.need);
    const e = fx.dist <= talk;
    const list = cost.map((c) => `${ITEMS[c.item].icon} ${c.need}${c.have < c.need ? ` (có ${c.have})` : ''}`).join('  ');
    this.careHint = { id: fx.f.id, kind: 'fixture', text: ok ? `[[${e ? 'interact' : 'repair'}]]: sửa · ${list}` : `🔧 Thiếu đồ sửa: ${list}`, ok, dist: fx.dist, e };
  }

  /** E / R on careHint: C2S npcHelp / fixtureRepair, or why not. */
  private doCare(): void {
    const h = this.careHint;
    if (!h) return;
    if (!h.ok) {
      this.warn(h.text);
      return;
    }
    if (h.kind === 'npc') {
      this.deps.send({ t: 'npcHelp', id: h.id });
      return;
    }
    const now = performance.now();
    if (now - this.lastFixAt < FIXTURE_REPAIR_COOLDOWN * 1000) return;
    this.lastFixAt = now;
    this.deps.send({ t: 'fixtureRepair', id: h.id });
  }

  /**
   * E on atlas things, nearest first within their ranges: a lair entrance (INTERACT_RANGE; claimable → lairClaim,
   * active → lairEnter, cleared → its dungeon, floor picker past floor 1), the reward chest beside a cleared lair,
   * an NPC (NPC_TALK_RANGE), a lore note, a broken bridge (BRIDGE_REPAIR_RANGE of a gap tile). True when handled.
   */
  private atlasInteract(): boolean {
    const cands: { dist: number; run: () => void }[] = [];
    for (const l of this.atlas.lairs.values()) {
      if (l.hidden) continue;
      const d = Math.min(this.distToTile(l.x, l.y), l.status === 'cleared' ? this.distToTile(l.x + 1, l.y + 1) : Infinity);
      if (d <= INTERACT_RANGE) cands.push({ dist: d, run: () => this.enterLair(l) });
    }
    const care = this.careHint?.e ? this.careHint : null;
    if (care) cands.push({ dist: care.kind === 'npc' ? -1 : care.dist, run: () => this.doCare() });
    for (const n of this.npcsHere()) {
      if (n.id === care?.id || this.live.down(n.id)) continue;
      const d = Math.hypot(n.x - this.px, n.y - this.py);
      if (d <= NPC_TALK_RANGE) cands.push({ dist: d, run: () => this.deps.send({ t: 'npcTalk', id: n.id }) });
    }
    for (const n of this.atlas.notes.values()) {
      const d = this.distToTile(n.x, n.y);
      if (d <= INTERACT_RANGE) cands.push({ dist: d, run: () => this.deps.send({ t: 'noteRead', id: n.id }) });
    }
    const br = this.brokenBridgeNear();
    if (br) cands.push({ dist: br.dist + 0.5, run: () => this.deps.send({ t: 'bridgeRepair', id: br.id }) });
    // Waystones (rework phase 5): attune, or open the travel list once attuned.
    for (const l of this.atlas.locations.values()) {
      if (l.kind !== 'waystone') continue;
      const d = Math.hypot(l.x + 0.5 - this.px, l.y + 0.5 - this.py);
      if (d <= WAYSTONE_RANGE) cands.push({ dist: d, run: () => this.useWaystone(l.x, l.y) });
    }
    for (const c of this.realmTargets()) cands.push(c);
    if (!cands.length) return false;
    cands.sort((a, b) => a.dist - b.dist);
    cands[0].run();
    return true;
  }

  /** The ways between layers, shrines, fallen seals and trial marks in reach (nearest first is the caller's work). */
  private realmTargets(): { dist: number; line: PromptLine; run: () => void }[] {
    const out: { dist: number; line: PromptLine; run: () => void }[] = [];
    const act = this.trials.actNear(this.px, this.py);
    if (act) out.push({ dist: -2, line: { key: 'interact', verb: act.act!, name: act.icon }, run: () => this.deps.send({ t: 'trialAct', id: act.id }) });
    if (!this.world.room && !this.dungeon) {
      for (const l of this.atlas.links?.values() ?? []) {
        const d = Math.hypot(l.x + 0.5 - this.px, l.y + 0.5 - this.py);
        if (d > LINK_RANGE) continue;
        const k = LINK_KINDS[l.kind];
        const ok = this.me.level >= l.level;
        out.push({ dist: d, line: { key: 'interact', verb: this.linkVerb(l), name: `${k.icon} ${l.to}`, ok, note: ok ? undefined : `🔒 cần cấp ${l.level}` }, run: () => this.useLink(l) });
      }
    }
    const f = civ.faith;
    if (f?.nearSeal) {
      const s = f.nearSeal;
      out.push({ dist: 1, line: { key: 'interact', verb: 'Phong ấn', name: FALLEN_GODS[s.id].name, note: s.needs.map((n) => `${REALM_ITEMS[n.item].icon} ${n.qty}`).join('  ') }, run: () => { this.closePanels(); this.faithPanel.openSeals(); } });
    }
    if (f?.shrine) out.push({ dist: 1.4, line: { key: 'interact', verb: 'Cầu nguyện', name: f.shrine === 'any' ? '🙏 Đền thờ' : `${GODS[f.shrine].icon} ${GODS[f.shrine].name}` }, run: () => this.togglePanel('faith') });
    return out;
  }

  /** The way back is named the other way round: down the cave, out of the cave. */
  private linkVerb(l: LayerLink): string {
    const from = LAYER_ORDER.indexOf(layerAt(l.x, l.y) ?? 'surface');
    const up = LAYER_ORDER.indexOf(layerOfZone(linkZone(l))) < from;
    if (up && l.kind === 'cave') return 'Ra khỏi hang';
    if (up && l.kind === 'dive') return 'Ngoi lên';
    const v = LINK_KINDS[l.kind].verb;
    return v[0].toUpperCase() + v.slice(1);
  }

  private useLink(l: LayerLink): void {
    if (this.me.level < l.level) return this.warn(`🔒 Cần cấp ${l.level} để đi tới ${l.to}`);
    this.throughDoor({ t: 'layerUse', id: l.id });
  }

  /** E at the waystone on tile (x, y): attune it (C2S waystoneAttune) or open the travel list. */
  private useWaystone(x: number, y: number): void {
    const z: ZoneId = zoneAt(x + 0.5, y + 0.5, this.world.w, this.world.h);
    const def = ZONES[z];
    if (!(this.me.waystones ?? []).includes(z)) {
      if (this.me.level < def.gate) {
        this.warn(`🗿 Cần cấp ${def.gate} để kết nối cột ở ${def.name}`);
        return;
      }
      this.deps.send({ t: 'waystoneAttune' });
      return;
    }
    this.closePanels();
    this.waystonePanel.openAt(z, x, y);
  }

  /** Walking into a zone gate the own level does not pass: say which level it needs (at most every 2 s). */
  private gateBump(dx: number, dy: number): void {
    const now = performance.now();
    if (now - this.lastGateWarnAt < 2000 || this.dungeon) return;
    const tx = Math.floor(this.px + Math.sign(dx) * 0.6);
    const ty = Math.floor(this.py + Math.sign(dy) * 0.6);
    for (const [x, y] of [[tx, Math.floor(this.py)], [Math.floor(this.px), ty], [tx, ty]] as const) {
      if (!this.world.inBounds(x, y) || this.world.terrain[y * this.world.w + x] !== Terrain.ZoneGate) continue;
      const need = gateLevelAt(x, y, this.world.w, this.world.h);
      if (this.me.level >= need) return;
      this.lastGateWarnAt = now;
      const z = ZONES[zoneAt(x + 0.5, y + 0.5, this.world.w, this.world.h)];
      toast(`⛩️ Cổng vào ${z.icon} ${z.name}: cần cấp ${need} (bạn cấp ${this.me.level})`, 'error', 2500);
      return;
    }
  }

  private enterLair(l: LairState): void {
    if (l.claimable) {
      this.deps.send({ t: 'lairClaim', id: l.id });
      return;
    }
    if (l.status === 'cleared' && l.dungeon) {
      const lm = this.landmarks.get(l.dungeon);
      if (lm && (lm.reached ?? 0) > 1) {
        this.closePanels();
        this.gatePanel.openFor(lm, 0);
        return;
      }
    }
    this.deps.send({ t: 'lairEnter', id: l.id });
  }

  /** The broken bridge with a gap tile within BRIDGE_REPAIR_RANGE (nearest bridge center wins). */
  private brokenBridgeNear(): { id: string; dist: number } | null {
    const w = this.world;
    const R = BRIDGE_REPAIR_RANGE;
    let gap = Infinity;
    for (let ty = Math.floor(this.py - R); ty <= Math.ceil(this.py + R); ty++) {
      for (let tx = Math.floor(this.px - R); tx <= Math.ceil(this.px + R); tx++) {
        if (!w.inBounds(tx, ty) || w.terrain[ty * w.w + tx] !== Terrain.BrokenBridge) continue;
        gap = Math.min(gap, this.distToTile(tx, ty));
      }
    }
    if (gap > R) return null;
    let best: { id: string; dist: number } | null = null;
    for (const b of this.atlas.bridges.values()) {
      if (!b.broken) continue;
      const d = Math.hypot(b.x + 0.5 - this.px, b.y + 0.5 - this.py);
      if (!best || d < best.dist) best = { id: b.id, dist: d };
    }
    return best ? { id: best.id, dist: gap } : null;
  }

  /** E / right click on a dungeon floor: the exit (twice: players arrive standing on it) or the stairs. */
  private dungeonInteract(d: DungeonView, fromMouse: boolean): void {
    const ex = this.distToTile(d.exit.x, d.exit.y);
    const st = d.stairs ? this.distToTile(d.stairs.x, d.stairs.y) : Infinity;
    const now = performance.now();
    if (st <= INTERACT_RANGE && st <= ex) {
      if (d.cleared) this.deps.send({ t: 'dungeonDown' });
      else this.warn('🔒 Hạ Chúa hầm ngục để mở cầu thang');
      return;
    }
    if (ex <= INTERACT_RANGE) {
      if (now - this.leaveEAt < LEAVE_E_MS) {
        this.leaveEAt = -1e9;
        this.deps.send({ t: 'dungeonLeave' });
      } else {
        this.leaveEAt = now;
        toast('🌀 Bấm [[interact]] lần nữa để rời hầm ngục', 'info', LEAVE_E_MS);
      }
      return;
    }
    if (!fromMouse) this.warn('⛓ Đến 🌀 lối ra để rời hầm ngục, hoặc cầu thang ⬇ (sau khi hạ Chúa hầm ngục) để xuống tầng');
  }

  /** The nearest open dungeon gate within INTERACT_RANGE (open world). */
  private nearestGate(): { lm: Landmark; dist: number } | null {
    let best: { lm: Landmark; dist: number } | null = null;
    for (const lm of this.landmarks.values()) {
      if (lm.kind !== 'dungeon' || !lm.active) continue;
      const d = this.distToTile(lm.x, lm.y);
      if (d <= INTERACT_RANGE && (!best || d < best.dist)) best = { lm, dist: d };
    }
    return best;
  }

  /** E at a gate: floor 1 at once, or the floor chooser when its dungeon already went deeper. */
  private enterGate(lm: Landmark): void {
    if ((lm.reached ?? 0) <= 1) {
      this.deps.send({ t: 'dungeonEnter', id: lm.id });
      return;
    }
    this.closePanels();
    this.gatePanel.openFor(lm, gateLeft(this, lm, performance.now()));
  }

  private openBuilding(b: BuildingState): void {
    this.closePanels();
    if (b.type === 'core') {
      this.useDoor({ dist: 0, core: b });
      return;
    }
    if (this.locked(b)) {
      this.warn(`🔒 ${BUILDINGS[b.type].name} của ${this.nameOf(b.owner)}: chủ chưa chia sẻ với bạn`);
      return;
    }
    if (b.type === 'bed') {
      this.sleep();
      return;
    }
    if (b.type === 'home_chest') {
      this.chestPanel.openFor(b.id, b.owner === this.status.username ? '🧰 Kho nhà của bạn' : `🧰 Kho nhà ${this.nameOf(b.owner)}`);
      this.deps.send({ t: 'chestOpen', id: b.id });
      return;
    }
    if (isCraftStation(b.type)) {
      this.stationPanel.openFor(b);
      return;
    }
    // Survival structures (water barrel included: its panel has "Mở thùng").
    if (BUILDINGS[b.type].place) {
      this.structPanel.openFor(b.id);
      return;
    }
    const d = BUILDINGS[b.type];
    this.chestPanel.openFor(b.id, `${d.icon} ${d.name}${b.owner === this.status.username ? '' : ` của ${this.nameOf(b.owner)}`}`);
    this.deps.send({ t: 'chestOpen', id: b.id });
  }

  /**
   * R: repair a damaged own / town building within REPAIR_RANGE (C2S buildRepair; the one under the cursor if it is
   * damaged, else the server picks the most damaged one in range).
   */
  private quickRepair(): void {
    if (this.dungeon) return;
    if (this.careHint?.kind === 'fixture') {
      this.doCare();
      return;
    }
    if (this.repairHint()) {
      this.deps.send({ t: 'houseRepair' });
      return;
    }
    const mine = (b: BuildingState) => (this.world.room ? this.sharedBuilding(b) : b.owner === this.status.username || (!!this.me.townId && b.town === this.me.townId));
    const h = this.hover;
    if (h && h.kind === 'building' && h.b.type !== 'core' && h.b.hp < h.b.maxHp && mine(h.b) && this.distTo(h.b) <= REPAIR_RANGE) {
      this.deps.send({ t: 'buildRepair', id: h.b.id });
      return;
    }
    let any = false;
    const R = Math.ceil(REPAIR_RANGE);
    const w = this.world;
    for (let ty = Math.floor(this.py) - R; ty <= Math.floor(this.py) + R && !any; ty++) {
      for (let tx = Math.floor(this.px) - R; tx <= Math.floor(this.px) + R; tx++) {
        const b = w.inBounds(tx, ty) ? w.buildingGrid[ty * w.w + tx] : undefined;
        if (b && b.type !== 'core' && b.hp < b.maxHp && mine(b) && this.distTo(b) <= REPAIR_RANGE) {
          any = true;
          break;
        }
      }
    }
    if (!any) {
      this.warn('🔧 Không có công trình nào bị hỏng ở gần');
      return;
    }
    this.deps.send({ t: 'buildRepair' });
  }

  /** The damaged house R would repair from here (own, or shared with us), and what a full repair costs. */
  private repairHint(): { hp: number; max: number } | null {
    const r = this.world.room;
    if (r) {
      if (!r.core || !r.can?.includes('use')) return null;
      const h = this.house?.core === r.core ? this.house : null;
      return h && h.hp < h.maxHp ? { hp: h.hp, max: h.maxHp } : null;
    }
    const d = this.doorNear();
    if (!d?.core || d.core.hp >= d.core.maxHp) return null;
    const own = d.core.owner === this.status.username || (!!this.me.townId && d.core.town === this.me.townId);
    return own ? { hp: Math.ceil(d.core.hp), max: d.core.maxHp } : null;
  }

  /** "[R] Sửa nhà — ❤ 420/600 · 11 🌲 8 🗿". */
  private repairLine(): PromptLine | null {
    const h = this.repairHint();
    if (!h) return null;
    const need = (Object.entries(HOUSE_REPAIR) as [ItemId, number][]).map(([it, q]) => [it, Math.max(1, Math.ceil((q * (h.max - h.hp) * this.effects.repairCostMult) / 100))] as const);
    return { key: 'repair', verb: 'Sửa nhà', name: `❤ ${h.hp}/${h.max}`, note: need.map(([it, q]) => `${q} ${ITEMS[it].icon}`).join(' '), ok: need.every(([it]) => countItem(this.me.inv, it) > 0) };
  }

  /** M / map menu / minimap click: the big map (atlasUi when available, else the minimap's panel). */
  private toggleMap(): void {
    if (this.panels.map.isOpen) {
      this.closePanels();
      return;
    }
    if (this.world.room) {
      this.warn('🗺️ Ra ngoài rồi mở bản đồ');
      return;
    }
    this.closePanels();
    try {
      openMap(this, { x: this.px, y: this.py });
    } catch {
      /* stub */
    }
    if (!this.anyPanelOpen()) this.togglePanel('map');
  }

  // ================================================================ inventory / crafting

  private selectSlot(slot: number): void {
    if (!this.canAct || slot < 0 || slot >= HOTBAR_SIZE) return;
    if (slot !== this.me.sel) {
      this.deps.send({ t: 'select', slot });
      this.me.sel = slot;
      this.pendingSel = { slot, at: performance.now() };
    }
  }

  /** A hotbar key or click: food, medicine, scrolls are used at once; everything else goes into the hand. */
  private hotSlot(slot: number): void {
    const s = this.me.inv[slot];
    if (s && usable(s.item)) this.useSlot(slot);
    else this.selectSlot(slot);
  }

  private useSlot(slot: number): void {
    if (!this.canAct || slot < 0 || slot >= this.me.inv.length) return;
    const s = this.me.inv[slot];
    if (!s) return;
    const d = ITEMS[s.item];
    if (d.evoScroll) {
      // Evolution scrolls are used up by evolving: open the class tree on that stage.
      this.openTree(d.evoScroll);
      return;
    }
    if (!usable(s.item)) {
      this.warn(`Không thể dùng ${d.name}`);
      return;
    }
    this.deps.send({ t: 'use', slot });
  }

  /**
   * Fresh (lake / river) water within `range` of the own player, measured to the tile's nearest point like
   * nearWater (collision.ts): 'fresh', 'sea' (only salt water near the map edge, isSeaWater) or null.
   */
  private waterNear(range: number): 'fresh' | 'sea' | null {
    if (this.dungeon || this.world.room) return null; // no lakes underground or in houses
    if (!nearWater(this.world, this.px, this.py, range)) return null;
    const w = this.world;
    const x0 = Math.max(0, Math.floor(this.px - range));
    const x1 = Math.min(w.w - 1, Math.floor(this.px + range));
    const y0 = Math.max(0, Math.floor(this.py - range));
    const y1 = Math.min(w.h - 1, Math.floor(this.py + range));
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!isFreshWaterTerrain(w.terrainAt(tx, ty)) || isSeaWater(tx, ty, w.w, w.h)) continue;
        const dx = Math.max(tx - this.px, 0, this.px - (tx + 1));
        const dy = Math.max(ty - this.py, 0, this.py - (ty + 1));
        if (dx * dx + dy * dy <= range * range) return 'fresh';
      }
    }
    return 'sea';
  }

  /**
   * What the interact key does at the water: the rod or bottle in the hand first, then drinking when thirsty, then a rod or a bottle of the
   * hotbar (it is taken into the hand).
   */
  private waterUse(): WaterUse | null {
    if (this.me.fishing !== undefined) return null;
    const near = this.waterNear(DRINK_RANGE) === 'fresh';
    const fish = this.waterNear(FISH_RANGE) === 'fresh';
    const me = this.me;
    if (this.held && ITEMS[this.held].rod) return fish ? { k: 'fish' } : null;
    if (near && this.held === 'empty_bottle') return { k: 'fill' };
    if (near && ((me.thirst ?? 0) < (me.maxThirst ?? 0) * 0.9 || me.stamina < me.maxStamina * 0.5)) return { k: 'drink' };
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const it = me.inv[i]?.item;
      if (it && ITEMS[it].rod && fish) return { k: 'fish', slot: i };
      if (it === 'empty_bottle' && near) return { k: 'fill', slot: i };
    }
    return null;
  }

  private useWater(w: WaterUse): void {
    const now = performance.now();
    if (w.slot !== undefined) this.selectSlot(w.slot);
    if (w.k === 'fish') {
      if (now - this.lastFishAt < 800) return;
      this.lastFishAt = now;
      this.deps.send({ t: 'fish' });
      return;
    }
    if (now - this.lastDrinkAt < DRINK_COOLDOWN_SEC * 1000) return;
    this.lastDrinkAt = now;
    this.deps.send({ t: 'drink' });
  }

  /** ☰ menu entries and pinned icons (HUD QuickMenu): the map and quest log have their own toggles, the class tree opens on the own step. */
  private openMenu(id: MenuId): void {
    if (id === 'map') this.toggleMap();
    else if (id === 'quests') this.toggleQuests();
    else if (id === 'tree') this.openTree();
    else if (id in this.panels) this.togglePanel(id as PanelName);
  }

  /**
   * The interaction prompt (HUD redesign 2026-12-22): what E does right now, in the same order interact() uses, plus
   * the F line (drink, fish, fill a bottle) and what a left click gathers on the hovered node.
   */
  private promptView(): PromptLine[] {
    if (!this.canAct) return [];
    const out: PromptLine[] = [];
    const e = this.ePrompt();
    if (e) out.push(e);
    const r = this.repairLine();
    if (r) out.push(r);
    if (this.me.fishing !== undefined) out.push({ key: '', verb: '🎣 Đang câu cá… đứng yên chờ cá cắn câu (di chuyển để thôi)' });
    const plan = this.interactPlan();
    if (plan?.k === 'gather') {
      // The node under the cursor wins over what E would open.
      if (e) out.shift();
      out.unshift({ key: 'hold', verb: 'Thu thập', name: NODES[plan.node.kind].name });
    } else if (plan?.k === 'water') {
      const verb = { fish: '🎣 Thả câu', fill: '🍶 Múc nước vào bình', drink: '💧 Uống nước' }[plan.do.k];
      out.push({ key: 'interact', verb, note: plan.do.k === 'fish' ? undefined : 'nước chưa lọc' });
    } else if (!plan) {
      const need = this.nearestNode().need;
      const tool = need && NODES[need.kind].tool;
      if (tool) out.push({ key: 'interact', verb: 'Thu thập', name: NODES[need.kind].name, ok: false, note: `cần ${ITEMS[tool].icon} ${ITEMS[tool].name}` });
    }
    return out.slice(0, 2);
  }

  /** The E line of promptView (null = E does nothing useful here). */
  private ePrompt(): PromptLine | null {
    const R = INTERACT_RANGE;
    const dg = this.dungeon;
    if (dg) {
      const ex = this.distToTile(dg.exit.x, dg.exit.y);
      const st = dg.stairs ? this.distToTile(dg.stairs.x, dg.stairs.y) : Infinity;
      if (st <= R && st <= ex) return dg.cleared ? { key: 'interact', verb: 'Xuống tầng', name: `${dg.floor + 1}` } : { key: 'interact', verb: 'Cầu thang', note: '🔒 hạ Chúa hầm ngục trước', ok: false };
      if (ex <= R) return { key: 'interact', verb: dg.lair ? 'Rời ổ quái' : 'Rời hầm ngục', note: 'bấm 2 lần' };
      return null;
    }
    const room = this.world.room;
    if (room) return (this.roomHover() ?? this.roomTargets(room)[0])?.line ?? null;
    const door = this.doorNear();
    if (door && !this.closerThanDoor(door.dist)) {
      const why = this.doorBlock(door);
      const own = door.core?.owner === this.status.username;
      const name = door.site ? door.site.name : own ? '🏠 Nhà của bạn' : `🏠 Nhà của ${this.nameOf(door.core.owner)}`;
      return { key: 'interact', verb: 'Vào', name, ok: !why, note: why ? `🔒 ${why}` : undefined };
    }
    const cands: { dist: number; line: PromptLine }[] = [];
    for (const l of this.atlas.lairs.values()) {
      if (l.hidden) continue;
      const d = Math.min(this.distToTile(l.x, l.y), l.status === 'cleared' ? this.distToTile(l.x + 1, l.y + 1) : Infinity);
      if (d <= R) cands.push({ dist: d, line: { key: 'interact', verb: l.claimable ? 'Nhận rương thưởng' : l.status === 'cleared' ? 'Vào hầm ngục' : 'Vào ổ quái', name: l.name } });
    }
    const care = this.careHint?.e ? this.careHint : null;
    if (care) cands.push({ dist: care.kind === 'npc' ? -1 : care.dist, line: this.careLine(care) });
    for (const n of this.npcsHere()) {
      if (n.id === care?.id || this.live.down(n.id)) continue;
      const d = Math.hypot(n.x - this.px, n.y - this.py);
      if (d <= NPC_TALK_RANGE) cands.push({ dist: d, line: this.talkLine(n) });
    }
    for (const n of this.atlas.notes.values()) {
      const d = this.distToTile(n.x, n.y);
      if (d <= R) cands.push({ dist: d, line: { key: 'interact', verb: 'Đọc ghi chép', name: '📜' } });
    }
    const br = this.brokenBridgeNear();
    if (br) cands.push({ dist: br.dist + 0.5, line: { key: 'interact', verb: 'Sửa cầu gãy' } });
    for (const l of this.atlas.locations.values()) {
      if (l.kind !== 'waystone') continue;
      const d = Math.hypot(l.x + 0.5 - this.px, l.y + 0.5 - this.py);
      if (d > WAYSTONE_RANGE) continue;
      const z = zoneAt(l.x + 0.5, l.y + 0.5, this.world.w, this.world.h);
      const on = (this.me.waystones ?? []).includes(z);
      cands.push({ dist: d, line: { key: 'interact', verb: on ? 'Dịch chuyển' : 'Kết nối cột đá', name: `${ZONES[z].icon} ${ZONES[z].name}`, ok: on || this.me.level >= ZONES[z].gate } });
    }
    for (const c of this.realmTargets()) cands.push(c);
    if (cands.length) {
      cands.sort((a, b) => a.dist - b.dist);
      return cands[0].line;
    }
    if (this.nearestGate()) return { key: 'interact', verb: 'Vào hầm ngục' };
    const ht = this.hoverTreasure ? this.treasures.visible.get(this.hoverTreasure) : undefined;
    if (ht) return { key: 'interact', verb: 'Mở', name: HUD_TREASURES[ht.tier]?.name ?? 'Rương', ok: this.distToTile(ht.x, ht.y) <= R, note: this.distToTile(ht.x, ht.y) <= R ? undefined : 'lại gần hơn' };
    const h = this.hover;
    if (h && h.kind === 'building' && h.b.type !== 'core') return h.inRange ? this.buildingLine(h.b) : { ...this.buildingLine(h.b), ok: false, note: 'lại gần hơn' };
    const near = this.nearestInteractable();
    const tr = this.treasures.nearest(this.px, this.py);
    if (tr && (!near || tr.dist < near.dist)) return { key: 'interact', verb: 'Mở', name: HUD_TREASURES[tr.tier]?.name ?? 'Rương' };
    if (near) return this.buildingLine(near.b);
    return null;
  }

  /** The E line of a building; one that is not shared with us says so. */
  private buildingLine(b: BuildingState): PromptLine {
    const locked = this.locked(b);
    const foreign = b.owner && b.owner !== this.status.username;
    return { key: 'interact', verb: this.buildingVerb(b), name: this.buildingName(b), ok: locked ? false : undefined, note: locked ? '🔒 chưa chia sẻ với bạn' : foreign ? '🤝 dùng chung' : undefined };
  }

  private buildingName(b: BuildingState): string {
    const d = BUILDINGS[b.type];
    const own = b.owner === this.status.username;
    return `${d.icon} ${d.name}${own || !b.owner ? '' : ` · ${this.nameOf(b.owner)}`}${b.lvl && b.lvl > 1 ? ` cấp ${b.lvl}` : ''}`;
  }

  private buildingVerb(b: BuildingState): string {
    if (isCraftStation(b.type)) return 'Chế tạo';
    if (b.type === 'bed') return 'Ngủ';
    if (BUILDINGS[b.type].container || b.type === 'home_chest') return 'Mở';
    return 'Dùng';
  }

  /** The build bar while placing or rearranging (null otherwise): materials after the carpenter talent, why the spot is refused, buttons. */
  private buildView(): BuildView | null {
    const type = this.placing;
    if (!type && !this.arranging) return null;
    const room = this.world.room;
    const cancel = { key: 'Esc', label: this.moving ? 'Đặt lại chỗ cũ' : this.arranging ? 'Xong' : 'Hủy', run: () => this.cancelPlace() };
    if (!type) {
      const b = this.arrangeTarget();
      const armed = !!b && this.takeArm?.id === b.id && performance.now() - this.takeArm.at < 3000;
      return {
        icon: room ? '✋' : '🔨',
        name: b ? BUILDINGS[b.type].name : room ? 'Sắp xếp đồ đạc' : 'Dọn công trình',
        cost: [],
        why: null,
        note: b ? (armed ? `Bấm lần nữa để thu lại (${this.refundText(b)})` : room ? 'Bấm để nhấc lên và dời đi' : `Bấm X để dỡ (${this.refundText(b)})`) : room ? 'Bấm vào món muốn dời' : 'Chọn công trình của bạn ở gần',
        actions: [...(b && b.type !== 'home_chest' ? [{ key: 'X', label: room ? 'Thu lại' : 'Dỡ', run: () => this.takeBack() }] : []), cancel],
      };
    }
    const d = BUILDINGS[type];
    const cost = this.moving ? {} : adjustedBuildCost(d.cost, this.talents);
    return {
      icon: d.icon,
      name: this.moving ? `Dời ${d.name}` : d.name,
      cost: (Object.entries(cost) as [ItemId, number][]).filter(([, n]) => n > 0).map(([item, need]) => ({ item, need, have: countItem(this.me.inv, item) })),
      why: this.placeTile ? this.placeTile.why : null,
      note: this.touch ? 'Chạm hoặc kéo tới chỗ muốn đặt' : undefined,
      actions: [
        ...(this.touch ? [{ key: '', label: '✔ Đặt', run: () => this.confirmPlace() }] : []),
        ...(room ? [{ key: 'R', label: 'Xoay', run: () => this.rotatePlace() }] : []),
        ...(this.moving || this.touch ? [] : [{ key: 'Shift', label: 'giữ: đặt tiếp', run: () => undefined }]),
        ...(this.moving && this.moving.type !== 'home_chest' ? [{ key: 'X', label: 'Thu lại', run: () => this.takeBack() }] : []),
        cancel,
      ],
    };
  }

  /** The card under the menu: the room we are in, or outdoors the own house while it is under attack. */
  private roomView(now: number): RoomBarView | null {
    const r = this.world.room;
    const h = this.house;
    const own = !!h && (!r || r.core === h.core);
    const hurt = own && now - this.houseHurtAt < 10_000;
    if (!r) return h && hurt ? { icon: '🏠', name: 'Nhà của bạn', hp: { now: h.hp, max: h.maxHp, hurt, breached: h.breached }, manage: false, build: false } : null;
    if (r.kind === 'site') return { icon: '🚪', name: r.name, manage: false, build: false };
    return {
      icon: '🏠',
      name: r.name,
      sub: `cấp ${r.level ?? 1}`,
      hp: own ? { now: h!.hp, max: h!.maxHp, hurt, breached: h!.breached } : undefined,
      manage: own,
      build: !!r.can?.includes('build'),
      fund: !!this.visitedHouse() && houseLevel(r.level) < HOUSE_MAX_LEVEL,
    };
  }

  // ================================================================ survival: sleep, structures, placement

  private sleep(): void {
    if (!this.canAct) return;
    this.closePanels();
    this.deps.send({ t: 'sleep' });
  }

  /** Wake up (any key, movement, the overlay button); optimistic so movement is not blocked until the next snap. */
  private wake(): void {
    const now = performance.now();
    if (now - this.lastWakeAt < 300) return;
    this.lastWakeAt = now;
    this.deps.send({ t: 'wake' });
    this.me.sleeping = undefined;
  }

  /** Own placed survival structures by type (limit and the build tab). */
  private ownStructures(): Map<BuildingType, number> {
    const out = new Map<BuildingType, number>();
    for (const b of this.world.buildings.values()) {
      if (b.type === 'core' || b.owner !== this.status.username || !BUILDINGS[b.type].place) continue;
      out.set(b.type, (out.get(b.type) ?? 0) + 1);
    }
    return out;
  }

  private startPlace(type: BuildingType): void {
    if (this.dungeon) {
      this.warn('🏗 Không đặt công trình trong hầm ngục');
      return;
    }
    this.closePanels();
    this.arranging = false;
    this.moving = null;
    this.placing = type;
    this.placeAt = this.touch ? [this.px, this.py - 1.5] : null;
    this.placeRot = 0;
    this.dropInput();
    this.ghost.show(type, !!this.world.room);
  }

  /** "✋ Sắp xếp": move and take back furniture; outdoors take down own buildings. */
  private startArrange(): void {
    this.cancelPlace();
    this.closePanels();
    this.arranging = true;
    this.takeArm = null;
    this.dropInput();
  }

  /** Esc / right click: put a lifted piece back, else leave placing and rearranging. */
  private cancelPlace(): void {
    const lifted = !!this.moving;
    this.moving = null;
    if (!lifted) this.arranging = false;
    this.placing = null;
    this.placeTile = null;
    this.takeArm = null;
    this.ghost.hide();
    this.renderer.setGhost(null);
    if (this.renderer instanceof RoomRenderer) this.renderer.movingId = null;
  }

  private rotatePlace(): void {
    if (this.placing && this.world.room) this.placeRot = (this.placeRot + 1) % 4;
  }

  /** The own building under the cursor while rearranging. */
  private arrangeTarget(): BuildingState | null {
    if (!this.arranging) return null;
    // Fingers: the tapped piece stays chosen (outdoors, where a tap does not lift it).
    if (!this.input.mouseIn) return this.touch && this.picked ? (this.world.buildings.get(this.picked) ?? null) : null;
    const w = this.world;
    const pk = this.renderer.pick(this.input.mouseX, this.input.mouseY);
    const tx = Math.floor(this.mouseWX);
    const ty = Math.floor(this.mouseWY);
    let b = pk?.kind === 'building' ? w.buildings.get(pk.id) : undefined;
    if (!b) b = w.buildingOnTile(tx, ty) ?? w.wallOnTile(tx, ty) ?? w.flatOnTile(tx, ty);
    if (!b || b.type === 'core') return null;
    return w.room || b.owner === this.status.username ? b : null;
  }

  /** What taking a building back returns: survival structures everything, the rest half of what was paid. */
  private refundText(b: BuildingState): string {
    return this.fullRefund(b) ? 'trả đủ nguyên liệu' : 'trả một nửa nguyên liệu';
  }
  private fullRefund(b: BuildingState): boolean {
    return !!BUILDINGS[b.type].place && b.owner === this.status.username;
  }

  /** X: take the lifted / pointed piece back (asks twice). */
  private takeBack(): void {
    const b = this.moving ?? this.arrangeTarget() ?? (this.takeArm ? this.world.buildings.get(this.takeArm.id) : undefined);
    if (!b) return;
    if (b.type === 'home_chest') {
      this.warn('🧰 Kho nhà chỉ dời được, không thu lại được');
      return;
    }
    const now = performance.now();
    if (this.takeArm?.id !== b.id || now - this.takeArm.at > 3000) {
      this.takeArm = { id: b.id, at: now };
      if (this.moving) toast(`Bấm X lần nữa để thu lại ${BUILDINGS[b.type].name} (${this.refundText(b)})`, 'info', 2500);
      return;
    }
    this.deps.send(this.fullRefund(b) ? { t: 'struct', id: b.id, op: 'pickup' } : { t: 'demolish', id: b.id });
    this.takeArm = null;
    if (this.moving) this.cancelPlace(); // back to picking pieces
  }

  /**
   * Why `type` cannot go on tile (tx, ty) ('' = it can). The client checks what it can know; the server checks everything.
   * In a room: rights, house level, blueprint, reach and shared/interiors.ts roomPlacementError.
   */
  private placeCheck(type: BuildingType, tx: number, ty: number): string {
    const def = BUILDINGS[type];
    const mv = this.moving;
    if (!mv && def.blueprint && !(this.me.blueprints ?? []).includes(def.blueprint)) return `Cần bản thiết kế ${BLUEPRINTS[def.blueprint].name}`;
    const room = this.world.room;
    if (room) return this.roomPlaceCheck(room, type, tx, ty);
    if (placeWhere(type) === 'indoor') return 'Món này đặt trong nhà: vào nhà rồi đặt';
    if (this.distToTile(tx, ty) > BUILD_RANGE) return 'Quá xa: lại gần hơn';
    const w = this.world;
    if (!w.inBounds(tx, ty) || !buildableTerrain(w.terrain[ty * w.w + tx] as Terrain)) return 'Không xây được trên địa hình này';
    if (!canPlaceOnTile(w, tx, ty)) return 'Ô đã có thứ khác (cây, đá, công trình)';
    for (const c of w.cores.values()) {
      const a = houseApron(c);
      if (a.x === tx && a.y === ty) return 'Chừa lối vào cửa nhà';
    }
    const onTile = (x: number, y: number) => Math.floor(x) === tx && Math.floor(y) === ty;
    if (onTile(this.px, this.py)) return 'Bạn đang đứng ở ô này';
    for (const p of this.players.values()) if (!p.state.dead && onTile(p.x, p.y)) return 'Có người đứng ở ô này';
    for (const m of this.monsters.values()) if (onTile(m.x, m.y)) return 'Có quái ở ô này';
    for (const t of this.treasures.visible.values()) if (t.x === tx && t.y === ty) return 'Có rương ở ô này';
    for (const n of this.atlas.notes.values()) if (n.x === tx && n.y === ty) return 'Có ghi chép ở ô này';
    for (const n of this.npcsHere()) if (onTile(n.x, n.y)) return 'Có người ở ô này';
    for (const fx of this.live.fixtures.values()) if (fx.x === tx && fx.y === ty) return 'Có công trình của làng ở ô này';
    // Roads, bridges, fords, passes, settlements, NPCs, lair entrances, notes, chests, sealing a route (agent W, shared/buildRules.ts).
    const rule = buildRestriction(w, tx, ty, this.buildSpots(), !!def.blocksPlayer);
    if (rule) return rule;
    const claim = blockingClaim(w.claimCores(), tx, ty, this.status.username, this.me.townId ?? null);
    if (claim) return `Đất riêng của ${this.nameOf(claim.owner)}`;
    if ((this.me.built ?? 0) >= BUILD_LIMIT) return `Đã đủ ${BUILD_LIMIT} công trình`;
    if (!canAfford(this.me.inv, adjustedBuildCost(def.cost, this.talents))) return 'Không đủ nguyên liệu';
    return '';
  }

  private roomPlaceCheck(room: InteriorView, type: BuildingType, x: number, y: number): string {
    const mv = this.moving;
    if (room.kind !== 'house') return 'Chỉ đặt được đồ trong nhà mình';
    if (!room.can?.includes('build')) return 'Bạn không có quyền sắp xếp nhà này';
    if (placeWhere(type) === 'outdoor') return `${BUILDINGS[type].name} phải đặt ngoài trời`;
    const level = houseLevel(room.level);
    const need = HOUSE_NEED[type] ?? 1;
    if (!mv && level < need) return `Cần nhà cấp ${need} (${HOUSE_LEVELS[need].name})`;
    if (!mv && furnitureDist({ type, x, y, rot: this.placeRot }, this.px, this.py) > BUILD_RANGE) return 'Quá xa: lại gần hơn';
    const why = roomPlacementError(level, room.floor ?? 0, this.world.buildings.values(), type, x, y, this.placeRot, mv?.id);
    if (why) return why;
    if (furnitureBlocks(type)) {
      const tiles = furnitureTiles({ type, x, y, rot: this.placeRot });
      const hit = (ex: number, ey: number, r: number) => tiles.some((t) => circleHitsTile(ex, ey, r, t.x, t.y));
      if (hit(this.px, this.py, PLAYER_RADIUS)) return 'Bạn đang đứng ở đây';
      for (const p of this.players.values()) if (!p.state.dead && hit(p.x, p.y, PLAYER_RADIUS)) return 'Có người đứng ở đây';
      for (const n of this.npcsHere()) if (hit(n.x, n.y, PLAYER_RADIUS)) return 'Có người đứng ở đây';
      for (const m of this.monsters.values()) if (hit(m.x, m.y, 0.4)) return 'Có quái ở đây';
    }
    if (!mv && !canAfford(this.me.inv, adjustedBuildCost(BUILDINGS[type].cost, this.talents))) return 'Không đủ nguyên liệu';
    return '';
  }

  /** What the client knows of the places shared/buildRules.ts keeps free (agent W; the server checks everything). */
  private buildSpots(): BuildSpots {
    const locs = [...this.atlas.locations.values()];
    return {
      npcs: this.atlas.npcs.values(),
      fixtures: this.live.fixtures.values(),
      entrances: [
        ...[...this.atlas.lairs.values()].map((l) => ({ x: l.x + 0.5, y: l.y + 0.5 })),
        ...[...this.landmarks.values()].filter((lm) => lm.kind === 'dungeon').map((lm) => ({ x: lm.x + 0.5, y: lm.y + 0.5 })),
      ],
      spots: [...this.atlas.notes.values(), ...this.treasures.visible.values()],
      doors: this.world.sites.map((b) => b.apron),
      passes: locs.filter((l) => l.kind === 'pass'),
      zones: locs.filter((l) => NO_BUILD_KINDS.includes(l.kind)).map((l) => ({ x: l.x, y: l.y, r: l.r + NO_BUILD_MARGIN })),
    };
  }

  /** Placement ghost on the hovered tile (every frame while placing). */
  private updatePlacement(): void {
    const type = this.placing;
    if (!type) {
      this.renderer.setGhost(null);
      return;
    }
    // A mouse carries the ghost; a finger puts it down (tap or drag) and "✔ Đặt" confirms.
    if (this.input.mouseIn) this.placeAt = [this.mouseWX, this.mouseWY];
    if (!this.canAct || !this.placeAt || (!this.input.mouseIn && !this.touch)) {
      this.placeTile = null;
      this.ghost.update(null, false, '');
      this.renderer.setGhost(null);
      return;
    }
    // The cursor holds the middle of the piece.
    const [fw, fh] = this.world.room ? furnitureSize(type, this.placeRot) : [1, 1];
    const tx = Math.floor(this.placeAt[0] - (fw - 1) / 2);
    const ty = Math.floor(this.placeAt[1] - (fh - 1) / 2);
    const why = this.placeCheck(type, tx, ty);
    this.placeTile = { x: tx, y: ty, ok: !why, why };
    const r = this.renderer;
    r.setGhost(type, tx, ty, !why, this.placeRot);
    this.ghost.update([r.project(tx, ty), r.project(tx + fw, ty), r.project(tx + fw, ty + fh), r.project(tx, ty + fh)], !why, why);
  }

  /**
   * Left click while placing: C2S furnMove for a lifted piece, C2S place for survival structures, else C2S build (the server
   * answers with the building or an error toast). Shift held: stay in placement mode for the next one.
   */
  private confirmPlace(): void {
    this.updatePlacement();
    const type = this.placing;
    const t = this.placeTile;
    if (!type || !t) return;
    if (!t.ok) {
      this.warn(`🏗 ${t.why}`);
      return;
    }
    if (this.moving) {
      this.deps.send({ t: 'furnMove', id: this.moving.id, x: t.x, y: t.y, rot: this.placeRot });
      this.cancelPlace(); // back to picking pieces
      return;
    }
    const rot = this.world.room ? { rot: this.placeRot } : {};
    if ((BUILD_MENU as readonly BuildingType[]).includes(type) || (FURNITURE_MENU as readonly BuildingType[]).includes(type) || !BUILDINGS[type].place) this.deps.send({ t: 'build', type, x: t.x, y: t.y, ...rot });
    else this.deps.send({ t: 'place', type, x: t.x, y: t.y, ...rot });
    const keep = this.input.keys.has('ShiftLeft') || this.input.keys.has('ShiftRight');
    if (!keep) this.cancelPlace();
  }

  /** Click while rearranging: lift the piece under the cursor. */
  private liftPiece(): void {
    const b = this.arrangeTarget();
    if (!b || !this.world.room) return;
    if (!this.world.room.can?.includes('build')) return;
    this.moving = b;
    this.placing = b.type;
    this.placeAt = null;
    this.placeRot = b.rot ?? 0;
    this.takeArm = null;
    this.dropInput();
    this.ghost.show(b.type, true);
    if (this.renderer instanceof RoomRenderer) this.renderer.movingId = b.id;
  }

  // ================================================================ panels

  /** While a trade window is open, other panels stay shut (closing the window would cancel the trade). */
  private tradeBusy(): boolean {
    if (!this.tradePanel.isOpen) return false;
    this.warn('Đang giao dịch: bấm Sẵn sàng hoặc Hủy giao dịch (Esc) trước');
    return true;
  }

  /** The class tree, on the next step (of `stage`, for an evolution scroll) or the own place. */
  private openTree(stage?: ClassStage, focus?: string): void {
    if (this.tradeBusy()) return;
    this.cancelPlace();
    this.closePanels();
    this.classTree.open(stage, focus);
  }

  private togglePanel(name: PanelName): void {
    if (name !== 'trade' && this.tradeBusy()) return;
    this.cancelPlace();
    const wasOpen = this.panels[name].isOpen;
    this.closePanels();
    if (wasOpen) return;
    if (name === 'admin' && !this.status.isAdmin) return;
    if (name === 'chest' || name === 'gate' || name === 'structure' || name === 'station') return; // opened through interact()
    if (name === 'trade') return; // opened by the server (S2C trade)
    if (name === 'house' && this.dungeon) {
      this.warn('🏠 Đang ở hầm ngục: rời hầm ngục để về nhà');
      return;
    }
    if (name !== 'help' && name !== 'character' && name !== 'admin' && name !== 'town' && name !== 'players' && name !== 'market' && name !== 'shop' && name !== 'talents' && name !== 'skills' && name !== 'map' && name !== 'journal' && name !== 'bestiary' && name !== 'social' && name !== 'peoples' && name !== 'faith' && name !== 'changelog' && name !== 'quests' && name !== 'lore' && name !== 'npc' && name !== 'smith' && !this.canAct) return;
    this.panels[name].show();
  }

  private closePanels(): void {
    for (const p of Object.values(this.panels)) if (p.isOpen) p.hide();
  }

  /** L / quest menu: the side-quest log (atlasUi). */
  private toggleQuests(): void {
    if (this.panels.quests.isOpen) {
      this.closePanels();
      return;
    }
    this.closePanels();
    try {
      openQuestLog(this);
    } catch {
      /* stub */
    }
    if (!this.anyPanelOpen()) this.togglePanel('quests');
  }

  private anyPanelOpen(): boolean {
    for (const p of Object.values(this.panels)) if (p.isOpen) return true;
    return false;
  }

  // ================================================================ input handlers

  /** Every key and mouse button (game/input.ts); what it means is in game/bindings.ts. */
  private onPress(code: string, e?: KeyboardEvent): void {
    wakeSound();
    const act = actionOf(code);
    if (e) {
      // Ctrl+R, Ctrl+C…: the browser's, unless Ctrl itself plays the game.
      if ((e.ctrlKey || e.metaKey) && !code.startsWith('Control') && !actionOf('ControlLeft')) return;
      if (act || code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) e.preventDefault();
      const a = document.activeElement;
      if (a instanceof HTMLButtonElement) a.blur(); // Space / Enter must not re-click the last pressed button
    }

    if (code === 'F9' && (this.status.isAdmin || readPref('wso_debug') === '1')) {
      e?.preventDefault();
      perfOverlay.toggle(this.perfSource());
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      e?.preventDefault();
      this.chat.open();
      return;
    }
    if (e?.repeat) return;
    // Asleep: any key wakes (and does nothing else).
    if (this.me.sleeping && !this.picker.isOpen && !this.me.dead) {
      this.wake();
      return;
    }
    if (this.wheel.isOpen) {
      if (code === 'Space') this.wheel.pressKey();
      else if (code === 'Escape') this.wheel.later();
      return;
    }
    if (this.picker.isOpen) {
      // Choosing: only the chat works; Esc closes the awakening ("Để sau").
      if (code === 'Escape' && this.picker.openMode === 'awaken') {
        this.awakenOpen = false;
        this.syncPicker();
      }
      return;
    }
    if (code === 'Escape') {
      if (this.placing || this.arranging) {
        this.cancelPlace();
        return;
      }
      if (this.hud.closePopups()) return;
      this.closePanels();
      return;
    }
    // A date scene waits for a reply: 1–3 answer it (only then).
    if (code.startsWith('Digit') && this.panels.npc instanceof NpcPanel && this.panels.npc.replyKey(Number(code.slice(5)))) return;
    // Placing and rearranging own the mouse buttons, R (turn) and X (take back).
    if ((this.placing || this.arranging) && this.canAct) {
      if (code === 'Mouse0' || code === 'Mouse2') return this.placeClick(code === 'Mouse0');
      if (code === 'KeyR') return this.rotatePlace();
      if (code === 'KeyX' && this.arranging) return this.takeBack();
      if (act === 'attack' || act === 'guard' || act === 'dodge' || act === 'art' || act?.startsWith('skill') && act !== 'skills') return;
    }
    if (act) this.doAction(act);
  }

  private onRelease(code: string): void {
    const act = actionOf(code);
    if (act === 'attack') this.combat.releaseAttack();
    else if (act === 'guard') this.combat.releaseGuard();
    else if (act === 'interact') this.gathering = null;
  }

  private doAction(act: Action): void {
    switch (act) {
      case 'help':
      case 'talents':
      case 'skills':
      case 'character':
      case 'town':
      case 'players':
      case 'market':
      case 'shop':
      case 'journal':
      case 'bestiary':
      case 'social':
      case 'peoples':
      case 'faith':
        return this.togglePanel(act);
      case 'map':
        return this.toggleMap();
      case 'quests':
        return this.toggleQuests();
    }
    if (!this.canAct) return;
    switch (act) {
      case 'inventory':
      case 'build':
        return this.togglePanel(act);
      case 'attack':
        return this.pressAttack();
      case 'guard':
        return this.pressGuard();
      case 'dodge':
        return this.combat.pressDodge();
      case 'interact':
        return this.pressInteract();
      case 'bless':
        return this.useBlessing();
      case 'repair':
        return this.quickRepair();
      case 'art':
        return this.castSkill(ART_SLOT);
      case 'skill1':
      case 'skill2':
      case 'skill3':
      case 'skill4':
      case 'skill5':
        return this.castSkill(Number(act.slice(5)) - 1);
      case 'hot1':
      case 'hot2':
      case 'hot3':
      case 'hot4':
      case 'hot5':
      case 'hot6':
        return this.hotSlot(Number(act.slice(3)) - 1);
      case 'swap': {
        const i = this.weaponSlot(this.me.sel);
        if (i !== null) this.selectSlot(i);
      }
    }
  }

  /** Nothing is held any more: death, a door, a screen over the game, a lost connection. */
  private dropInput(): void {
    this.input?.reset();
    this.combat.reset();
    this.gathering = null;
    this.self.act = null;
  }

  /** The world point under the pointer now (a tap moves it between two frames). */
  private syncMouse(): void {
    if (this.input.mouseIn) [this.mouseWX, this.mouseWY] = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY);
  }

  /** Mouse button (or finger) while placing or rearranging. */
  private placeClick(left: boolean): void {
    this.syncMouse();
    if (!left) return this.cancelPlace();
    if (this.placing) {
      if (this.touch) this.updatePlacement();
      else this.confirmPlace();
      return;
    }
    this.picked = this.arrangeTarget()?.id ?? null;
    this.liftPiece();
  }

  /** A finger on the world: strike a monster, gather a node while held, open or talk to the rest. */
  private onTouch(): void {
    wakeSound();
    if (this.me.sleeping && !this.me.dead) return this.wake();
    if (!this.canAct) return;
    if (this.placing || this.arranging) return this.placeClick(true);
    this.syncMouse();
    this.updateHover();
    const h = this.hover;
    if (h?.kind === 'monster') this.pressAttack();
    else if (h?.kind === 'node') {
      if (!h.inRange) this.warn('Quá xa — hãy lại gần hơn');
      else if (gatherTool(this.me.inv, h.node.kind) === null) this.warnTool(h.node.kind);
      else this.gathering = h.node.id;
    } else if (h || this.hoverTreasure) this.interact(true);
  }

  /** Places the square game view (viewSquare) in the window. */
  private layoutView(): void {
    const { w, h, left, top } = viewSquare();
    const st = this.view.style;
    st.width = `${w}px`;
    st.height = `${h}px`;
    st.left = `${left}px`;
    st.top = `${top}px`;
  }

  /** Two-finger zoom: like the wheel, but proportional. */
  private onPinch(ratio: number): void {
    const next = clamp(this.tilesTarget * ratio, TILES_MIN, TILES_MAX);
    if (Math.abs(next - this.tilesTarget) < 1e-3) return;
    this.tilesTarget = next;
    this.tiles = next; // follow the fingers without easing
    writePref(TILES_PREF, next.toFixed(2));
  }

  /** Mouse wheel: zoom (tiles across the view, TILES_MIN..TILES_MAX), eased in updateCamera, saved for next time. */
  private onWheel(deltaY: number): void {
    if (!deltaY) return;
    // Line-mode wheels report ~3, pixel-mode ~100 per notch: normalise to about ±10% per notch.
    const d = Math.abs(deltaY) < 20 ? deltaY * 33 : deltaY;
    const next = clamp(this.tilesTarget * Math.exp(clamp(d, -200, 200) * 0.001), TILES_MIN, TILES_MAX);
    if (Math.abs(next - this.tilesTarget) < 1e-3) return;
    this.tilesTarget = next;
    writePref(TILES_PREF, next.toFixed(2));
  }
}

/** Seconds → "m:ss". */
function mmss(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function angleDiff(a: number, b: number): number {
  if (Number.isNaN(b)) return Math.PI;
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** At the water: what the interact key does, and the hotbar slot it takes into the hand first. */
type WaterUse = { k: 'fish' | 'fill' | 'drink'; slot?: number };

function t0Now(): number {
  return performance.now();
}

/** Statuses on a player whose power is health a second, not a share. */
const HP_STATUS: Partial<Record<StatusInst['id'], string>> = { poison: 'mất', bleed: 'mất', burn: 'mất', curse: 'mất', regen: 'hồi' };
/** Statuses without a power. */
const PLAIN_STATUS: Partial<Record<StatusInst['id'], string>> = {
  root: 'không di chuyển được',
  stun: 'không hành động được',
  evade: 'mọi đòn quái đều trượt',
  sick: 'thể lực hồi chậm, đói và khát nhanh, mất máu dần · uống thuốc thảo dược',
  infected: 'không hồi máu, mất máu dần · dùng thuốc sát trùng',
  clean: 'không bị nhiễm trùng',
  well_fed: 'hồi máu và thể lực nhanh hơn',
};

/** Tooltip text of an own status: what it does at `power`, seconds left. */
function statusTip(id: StatusInst['id'], power: number, left: number): string {
  const hp = HP_STATUS[id];
  const what = hp ? `${hp} ${power.toFixed(1).replace('.', ',')} máu mỗi giây` : (PLAIN_STATUS[id] ?? statusEffect(id, power));
  return `${what || STATUSES[id].name} · còn ${Math.ceil(left)} giây${hp === 'mất' && id !== 'curse' ? ' · 🧴 Thuốc giải chữa được' : ''}`;
}

/**
 * Items `use` accepts: food, drinks, medicine (cures), anything restoring stamina, antidote, evolution scrolls (open the class tree), and
 * (survival 2026-12-18) blueprint items (learn) and the tent (sleep here).
 */
function usable(item: ItemId): boolean {
  const d = ITEMS[item];
  return !!(d.food || d.heal || d.stamina || d.cleanse || d.evoScroll || d.skillScroll || d.thirst || d.cures?.length || d.buff || d.blueprint || d.plan || d.tent);
}

/**
 * At least INV_SIZE entries (null for empty), at most INV_MAX, whatever the server sends. The length is the server's:
 * INV_SIZE plus the slots of the worn bag (equipment.ts bagSlots).
 */
function normalizeInv(inv: Inventory | undefined): Inventory {
  const n = Math.max(INV_SIZE, Math.min(INV_MAX, inv?.length ?? 0));
  const out: Inventory = new Array(n).fill(null);
  if (inv) for (let i = 0; i < Math.min(n, inv.length); i++) out[i] = inv[i] ?? null;
  return out;
}
