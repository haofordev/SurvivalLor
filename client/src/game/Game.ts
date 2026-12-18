/**
 * One game session (from `welcome` until the world closes / the socket drops).
 * Owns the canvas, HUD, panels and input; predicts own movement; interpolates everyone else.
 */
import {
  ATTACK_SLOW_MULT,
  ATTACK_SLOW_SEC,
  BUILDINGS,
  DRINK_COOLDOWN_SEC,
  DRINK_RANGE,
  FOG_DAMAGE_MULT,
  FOG_DAMAGE_TAKEN_MULT,
  HIT_RANGE,
  HIT_STAMINA_COST,
  HOTBAR_SIZE,
  INTERACT_RANGE,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  POS_SEND_HZ,
  SKILLS,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_KEYS,
  STATION_RANGE,
  STORY,
  NO_CLASS_NAME,
  TALENTS,
  TRADE_INVITE_SEC,
  NODES,
  MONSTER_TIERS,
  STATUSES,
  CLASSES as CLASS_DEFS,
  atRank,
  canGather,
  computePower,
  gearStats,
  skillAllowed,
  skillDamageType,
  statusMoveMult,
  withPower,
  clockLabel,
  countItem,
  fenceSeparates,
  gameHour,
  hitCooldown,
  houseDist,
  houseHitDamage,
  inDangerZone,
  inFog,
  talentLabel,
  talentBlock,
  TALENT_ORDER,
  skillLevelCd,
  skillUpgradeCost,
  skillOfScroll,
  skillLearnBlock,
  SKILL_MAX_LEVEL,
  insideFence,
  isNight,
  moveCircle,
  nearWater,
  removeItem,
  talentEffects,
  marketOrderLimit,
  weaponStats,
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
  structureLimit,
} from '../../../shared/index';
import type {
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
  StationType,
  TalentEffects,
  TimeState,
  TownInfo,
  TradeState,
  WeaponStats,
  ClassId,
  Look,
  PowerStats,
  StatusInst,
} from '../../../shared/index';
import { AdminPanel } from '../ui/admin';
import { ChangelogPanel, changelogUnseen } from '../ui/changelog';
import { JournalPanel } from '../ui/journal';
import { StructurePanel } from '../ui/structure';
import { PlacementGhost } from './placement';
import { CharacterPanel } from '../ui/character';
import { ClassPicker } from '../ui/classPicker';
import { setBlueprintContext, setItemContext, setProgressContext } from '../ui/items';
import { ChatOverlay, type ChatStore } from '../ui/chat';
import { ChestPanel } from '../ui/chest';
import { CraftPanel } from '../ui/craft';
import { DungeonHud, GatePanel } from '../ui/dungeon';
import { HelpPanel } from '../ui/help';
import { HousePanel } from '../ui/house';
import { Hud, type MenuId, type StatusChip, type StoryView, type TargetView } from '../ui/hud';
import { InventoryPanel } from '../ui/inventory';
import { MarketPanel } from '../ui/market';
import { Minimap } from '../ui/minimap';
import type { Panel } from '../ui/panel';
import { PlayersPanel } from '../ui/players';
import { ShopPanel } from '../ui/shop';
import { SkillBar, SkillPanel, placeOnBar, skillCostText, type SkillSlotView } from '../ui/skills';
import { TalentPanel } from '../ui/talents';
import { TalentWheel } from '../ui/wheel';
import { toast } from '../ui/toast';
import { hideTip } from '../ui/tooltip';
import { TownPanel, type PendingInvite } from '../ui/town';
import { TradePanel } from '../ui/trade';
import { el, isTyping } from '../util/dom';
import { readPref, writePref } from '../util/session';
import { INTERP_DELAY_MS, newMonster, newRemotePlayer, type MonsterView, type PlayerView, type RemotePlayer } from './entities';
import { FxLayer, type FxHint } from './fx';
import { Input } from './input';
import { screenDirToWorld } from './iso';
import { Renderer, gateLeft, monsterRadius, viewSquare, type HitBlock, type Hover, type Scene } from './render';
import { TouchControls, isTouchDevice } from './touch';
import { Treasures } from './treasures';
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
      | 'adminInspect';
  }
>;
type Snap = Extract<S2C, { t: 'snap' }>;

export interface GameDeps {
  send(msg: C2S): void;
  chat: ChatStore;
  status: Status;
  getPing(): number | null;
  logout(): void;
}

type PanelName =
  | 'inventory'
  | 'character'
  | 'craft'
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
  | 'structure'
  | 'journal'
  | 'changelog';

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
const POS_INTERVAL = 1 / POS_SEND_HZ;
const SEL_GRACE_MS = 600;
/** A player seen in a snapshot this recently counts as online (town member list). */
const SEEN_MS = 15000;
/** Night fog haze fades in / out over this many seconds. */
const FOG_FADE_SEC = 0.5;
/** At most one "you left the fence into the fog" warning this often. */
const FOG_WARN_MS = 20000;
/** Night fog damage malus in percent (FOG_DAMAGE_MULT 0.1 → 90). */
const FOG_PCT = Math.round((1 - FOG_DAMAGE_MULT) * 100);
const FOG_BADGE = `🌫️ Màn sương: sát thương −${FOG_PCT}%, nhận ×${FOG_DAMAGE_TAKEN_MULT} sát thương · vào trong hàng rào!`;
/** E at the dungeon exit must be pressed twice within this time (players arrive standing on the exit). */
const LEAVE_E_MS = 3000;

export class Game implements Scene {
  // ---- Scene (read by the renderer)
  readonly world: ClientWorld;
  readonly self: PlayerView;
  readonly players = new Map<string, RemotePlayer>();
  readonly monsters = new Map<string, MonsterView>();
  dying: { m: MonsterView; at: number }[] = [];
  readonly hitAt = new Map<string, number>();
  time: TimeState;
  readonly dayFraction: number;
  readonly fx = new FxLayer();
  hover: Hover | null = null;
  readonly landmarks = new Map<string, Landmark>();
  readonly treasures = new Treasures();
  /** Night fog haze level 0..1, eased toward "outside every fence at night" (see updateFog). */
  fog = 0;
  /**
   * The dungeon floor this game shows (welcome.dungeon, replaced by S2C dungeon); null in the open world. A map
   * switch (entering, going down, leaving) is a new `welcome`, i.e. a new Game.
   */
  dungeon: DungeonView | null;
  /** performance.now() when each landmark arrived (gates count Landmark.sec down from there). */
  readonly landmarkAt = new Map<string, number>();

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
  /** The player closed the "Chọn con đường" choice ("Để sau"); the panel O reopens it. */
  private pathDismissed = false;
  /** Talent Wheel overlay (ui/wheel.ts): shown while SelfState.wheel is null (until "Để sau") or a result is unseen. */
  private readonly wheel: TalentWheel;
  private wheelDismissed = false;
  private wheelSeenSent = false;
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
  private readonly renderer: Renderer;
  private readonly input: Input;
  private touch: TouchControls | null = null;
  private readonly hud: Hud;
  private readonly chat: ChatOverlay;
  private readonly panels: Record<PanelName, Panel>;
  private readonly adminPanel: AdminPanel;
  private readonly chestPanel: ChestPanel;
  private readonly marketPanel: MarketPanel;
  private readonly playersPanel: PlayersPanel;
  private readonly tradePanel: TradePanel;
  private readonly gatePanel: GatePanel;
  private readonly skillPanel: SkillPanel;
  private readonly skillBar: SkillBar;
  private readonly minimap: Minimap;
  /** Dungeon box under the top-right buttons (only on a dungeon floor). */
  private readonly dungeonHud: DungeonHud | null = null;
  /** performance.now() when `dungeon` arrived (its gateSec counts down from there). */
  private dungeonAt = 0;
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
  private lastHitAt = -1e9;
  /** Movement slowed (ATTACK_SLOW_*) until then: after a hit, gather, shot or skill. */
  private slowUntil = -1e9;
  /** A skill cast also starts the normal hit cooldown (skills.ts): no hits before this. */
  private hitReadyAt = -1e9;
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
  /** Fog / night state of the previous frame (null before the first frame: no warning on login). */
  private fogPrev: boolean | null = null;
  private fogNightPrev = false;
  private lastFogWarnAt = -1e9;
  private fogged = false;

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
  private focusAt = 0;
  private lastSkillSendAt = -1e9;
  // ---- survival 2026-12-18
  private readonly structPanel: StructurePanel;
  /** Placement mode: the structure type being placed (C → 🏗 Công trình → Đặt), null when off. */
  private placing: BuildingType | null = null;
  private readonly ghost = new PlacementGhost();
  private placeTile: { x: number; y: number; ok: boolean; why: string } | null = null;
  private lastWakeAt = -1e9;
  private lastFishAt = -1e9;

  constructor(parent: HTMLElement, w: Welcome, deps: GameDeps) {
    this.deps = deps;
    this.status = deps.status;
    this.world = new ClientWorld(w.w, w.h, w.terrain);
    for (const n of w.nodes) this.world.setNode(n);
    for (const b of w.buildings) this.world.setBuilding(b);
    const t0 = performance.now();
    for (const lm of w.landmarks ?? []) {
      this.landmarks.set(lm.id, lm);
      this.landmarkAt.set(lm.id, t0);
    }
    this.dungeon = w.dungeon ?? null;
    this.dungeonAt = t0;
    this.town = w.town ?? null;
    this.you = w.you;
    this.px = w.x;
    this.py = w.y;
    this.me = { ...w.me, inv: normalizeInv(w.me.inv) };
    this.talents = talentEffects(this.me.talents ?? {}, this.me.level);
    this.powerStats = this.computeMyPower();
    this.effects = withPower(this.talents, this.powerStats);
    this.setMyStatus(t0Now());
    this.talentSig = `${this.me.level}|${JSON.stringify(this.me.talents ?? {})}`;
    this.time = w.time;
    this.timeAt = performance.now();
    this.cycleSeconds = w.cycleSeconds > 0 ? w.cycleSeconds : 0;
    this.dayFraction = w.dayFraction;
    this.wasNight = isNight(w.time.t, w.dayFraction);
    this.wasEvening = this.isEvening(w.time.t);
    this.wasBloodMoon = !!w.time.bloodMoon;

    this.self = { id: w.you, x: w.x, y: w.y, a: 0, state: this.selfState(), swingAt: -1e9, flashAt: -1e9, castAt: -1e9, castSkill: null, speed: 0, deadAt: this.me.dead ? t0 - 1e4 : -1e9 };
    this.camX = w.x;
    this.camY = w.y;
    this.tiles = this.tilesTarget = readTilesPref();
    this.skillCdAt = t0;
    this.focusAt = t0;

    // DOM
    this.canvas = el('canvas', { class: 'view' });
    this.hud = new Hud({
      onSlotClick: (i) => this.selectSlot(i),
      onAdmin: () => this.togglePanel('admin'),
      onHelp: () => this.togglePanel('help'),
      onRespawn: () => this.deps.send({ t: 'respawn' }),
      onMenu: (id: MenuId) => (id === 'map' ? this.toggleMap() : this.togglePanel(id)),
      onWake: () => this.wake(),
    });
    this.chat = new ChatOverlay(deps.chat, (text, channel: ChatChannel) => this.deps.send({ t: 'chat', text, channel }));
    const close = () => this.closePanels();
    const getInv = () => this.me.inv;
    const getMe = () => this.me;
    const send = (msg: C2S) => this.deps.send(msg);
    this.adminPanel = new AdminPanel((cmd: AdminCommand) => this.deps.send({ t: 'admin', ...cmd }), close);
    this.chestPanel = new ChestPanel(
      {
        getInv,
        put: (id, invSlot) => this.deps.send({ t: 'chestPut', id, invSlot }),
        take: (id, chestSlot) => this.deps.send({ t: 'chestTake', id, chestSlot }),
        closed: () => this.deps.send({ t: 'chestClose' }),
      },
      close,
    );
    this.marketPanel = new MarketPanel({ username: this.status.username, getInv, send, orderLimit: () => marketOrderLimit(this.talents) }, close);
    this.playersPanel = new PlayersPanel({ username: this.status.username, send }, close);
    this.tradePanel = new TradePanel({ getInv, send }, close);
    this.gatePanel = new GatePanel((id, floor) => {
      this.closePanels();
      this.deps.send({ t: 'dungeonEnter', id, floor });
    }, close);
    this.skillPanel = new SkillPanel(
      {
        getMe,
        setBar: (bar) => this.sendSkillBar(bar),
        upgrade: (id) => this.deps.send({ t: 'skillUpgrade', id }),
        craft: (id) => this.deps.send({ t: 'scrollCraft', id }),
        use: (slot) => this.useSlot(slot),
      },
      close,
    );
    this.skillBar = new SkillBar({
      cast: (slot) => this.castSkill(slot),
      assign: (slot, id) => {
        if (!(this.me.skills ?? {})[id]) return;
        if (!skillAllowed(id, this.me.cls ?? null)) {
          toast('Chỉ gắn được kỹ năng chung và kỹ năng của lớp đang dùng', 'error');
          return;
        }
        this.sendSkillBar(placeOnBar(this.me.skillBar, slot, id));
      },
      openPanel: () => this.togglePanel('skills'),
    });
    this.hud.setSkillBar(this.skillBar.root);
    this.minimap = new Minimap(this, this.treasures, () => this.toggleMap(), close);
    this.hud.addOverlay(this.minimap.root);
    if (this.dungeon) {
      this.dungeonHud = new DungeonHud(() => this.deps.send({ t: 'dungeonLeave' }));
      this.hud.addTopRight(this.dungeonHud.root);
    }
    this.picker = new ClassPicker(
      {
        setLook: (look: Look) => this.deps.send({ t: 'look', look }),
        claim: (cls: ClassId) => this.deps.send({ t: 'pathScroll', cls }),
        closed: () => {
          this.pathDismissed = true;
          this.syncPicker();
        },
      },
      this.me.look ?? { body: 'm', skin: 0, hair: 0, hairColor: 0 },
    );
    this.wheel = new TalentWheel({
      spin: () => this.deps.send({ t: 'wheelSpin' }),
      seen: () => {
        this.wheelSeenSent = true;
        this.deps.send({ t: 'wheelSeen' });
        this.afterWheel();
      },
      later: () => {
        this.wheelDismissed = true;
        this.afterWheel();
      },
    });
    setItemContext({ getEquip: () => this.me.equip, getHeld: () => this.me.inv[this.me.sel] });
    setProgressContext(() => ({ level: this.me.level, classes: this.me.classes ?? (this.me.cls ? [this.me.cls] : []), skills: this.me.skills ?? {} }));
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
        openCraft: () => this.togglePanel('craft'),
        nameOf: (u) => this.nameOf(u),
      },
      close,
    );
    this.panels = {
      character: new CharacterPanel(
        {
          getMe,
          getPower: () => this.powerStats,
          send,
          openPath: () => {
            this.pathDismissed = false;
            this.closePanels();
            this.syncPicker();
          },
          sinceCombat: () => (performance.now() - this.lastCombatAt) / 1000,
        },
        close,
      ),
      inventory: new InventoryPanel(
        {
          getInv,
          getSel: () => this.me.sel,
          swap: (from, to) => this.deps.send({ t: 'swap', from, to }),
          use: (slot) => this.useSlot(slot),
          // Gear (trang bị, shared/gear.ts): worn pieces and the equip / unequip requests.
          getEquip: () => this.me.equip,
          equip: (slot) => this.deps.send({ t: 'equip', slot }),
          unequip: (part) => this.deps.send({ t: 'unequip', part }),
          reforge: (slot) => this.deps.send({ t: 'reforge', slot }),
          atHome: () => this.atHome(),
        },
        close,
      ),
      craft: new CraftPanel(
        {
          getInv,
          getStored: () => this.me.stored,
          stationNear: (s) => this.stationNear(s),
          atHome: () => this.atHome(),
          craft: (recipe) => this.deps.send({ t: 'craft', recipe }),
          getEffects: () => this.effects,
          upgrade: (slot) => this.deps.send({ t: 'itemUpgrade', slot }),
          // Gear: worn pieces lock their recipe too (ownsItem) and can be upgraded while worn (gearUpgrade).
          getEquip: () => this.me.equip,
          gearUpgrade: (part) => this.deps.send({ t: 'gearUpgrade', part }),
          reforge: (slot) => this.deps.send({ t: 'reforge', slot }),
          getBlueprints: () => this.me.blueprints ?? [],
          ownHouseLevel: () => {
            const h = this.dungeon ? null : this.home;
            return h && h.owner === this.status.username ? (h.level ?? 1) : null;
          },
          ownStructures: () => this.ownStructures(),
          startPlace: (type) => this.startPlace(type),
        },
        close,
      ),
      talents: new TalentPanel(
        {
          getMe,
          learn: (id) => this.deps.send({ t: 'talent', id }),
          reset: () => this.deps.send({ t: 'talentReset' }),
          openSkills: () => this.togglePanel('skills'),
          openWheel: () => {
            this.wheelDismissed = false;
            this.closePanels();
            this.syncWheel();
          },
        },
        close,
      ),
      skills: this.skillPanel,
      chest: this.chestPanel,
      house: new HousePanel(
        {
          getInv,
          getEffects: () => this.effects,
          getHouse: () => this.home,
          inReach: () => {
            const h = this.home;
            return !!h && this.houseReach(h);
          },
          upgrade: () => this.deps.send({ t: 'coreUpgrade' }),
          reinforce: () => this.deps.send({ t: 'coreReinforce' }),
          repair: () => this.deps.send({ t: 'coreRepair' }),
          openStorage: () => this.openStorage(),
          sleep: () => this.sleep(),
          sleeping: () => !!this.me.sleeping,
        },
        close,
      ),
      town: new TownPanel(
        {
          username: this.status.username,
          getTown: () => this.town,
          getInvites: () => this.invites,
          removeInvite: (id) => this.removeInvite(id),
          ownCoreLevel: () => {
            const c = this.home;
            return c ? (c.level ?? 1) : this.me.coreId ? 1 : 0;
          },
          isOnline: (name) => this.isOnline(name),
          send,
        },
        close,
      ),
      players: this.playersPanel,
      trade: this.tradePanel,
      market: this.marketPanel,
      shop: new ShopPanel({ getInv, send, getEffects: () => this.talents }, close),
      admin: this.adminPanel,
      help: new HelpPanel(close, () => this.deps.logout(), () => this.time.day, () => this.togglePanel('changelog')),
      map: this.minimap.panel,
      gate: this.gatePanel,
      structure: this.structPanel,
      journal: new JournalPanel(getMe, close),
      changelog: new ChangelogPanel(close, () => this.hud.setChangelogNew(false)),
    };
    // The square game view (canvas + HUD + chat) sits centered on a black stage; panels float over the whole window.
    this.view = el('div', { class: 'game' }, [this.canvas, this.ghost.root, this.hud.root, this.chat.root]);
    this.root = el('div', { class: 'game-stage' }, [
      this.view,
      el('div', { class: 'panels' }, Object.values(this.panels).map((p) => p.root)),
      this.picker.root,
      this.wheel.root,
    ]);
    parent.append(this.root);
    this.layoutView();

    this.renderer = new Renderer(this.canvas, this.world, !!this.dungeon);
    this.input = new Input(this.canvas, {
      keyDown: (e) => this.onKeyDown(e),
      mouseDown: (b) => this.onMouseDown(b),
      wheel: (dy) => this.onWheel(dy),
      pinch: (ratio) => this.onPinch(ratio),
    });
    if (isTouchDevice()) {
      this.touch = new TouchControls({ input: this.input, press: (code) => this.pressKey(code) });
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
    if (readPref('wso_debug') === '1') (window as unknown as { __game?: Game }).__game = this;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.input.destroy();
    this.touch?.destroy();
    window.removeEventListener('resize', this.onResize);
    this.chat.destroy();
    this.hud.destroy();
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

  /** Freeze input while the socket is reconnecting (the frame keeps rendering under the overlay). */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.input.reset();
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
        this.hitAt.delete(m.id);
        this.chestPanel.serverClosed(m.id);
        this.structPanel.serverClosed(m.id);
        break;
      case 'fx':
        this.fx.add(m, m.kind === 'dmg' || m.kind === 'crit' ? this.fxHint(m.x, m.y) : undefined);
        break;
      case 'correct':
        this.px = m.x;
        this.py = m.y;
        this.sentX = m.x;
        this.sentY = m.y;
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
      case 'tradeInvite':
        this.showTradeInvite(m.id, m.from, m.fromName);
        break;
      case 'trade':
        if (m.trade) this.openTrade(m.trade);
        else this.tradePanel.serverClosed();
        break;
      case 'wheel':
        // The server saved the spin: animate onto it (opens the overlay on a reconnect too).
        this.me = { ...this.me, wheel: { talent: m.talent, tier: m.tier }, wheelSeen: false };
        if (!this.picker.isOpen) {
          if (!this.wheel.isOpen) this.closePanels();
          this.wheel.onResult({ talent: m.talent, tier: m.tier });
        }
        break;
      case 'adminInspect':
        this.adminPanel.showInspect(m.name, m.text);
        break;
    }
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
    this.me = { ...s.me, inv: normalizeInv(s.me.inv), sel };
    this.skillCdAt = now;
    this.focusAt = now;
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
      this.self.flashAt = now;
      this.lastCombatAt = now;
      this.hud.hurt();
    }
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
        if (this.selfSnap && p.swing > this.selfSnap.swing && now - this.self.swingAt > 350) this.self.swingAt = now;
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
      if (p.swing > rp.state.swing) rp.swingAt = now;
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

    // Monsters.
    seen.clear();
    for (const m of s.monsters) {
      seen.add(m.id);
      const mv = this.monsters.get(m.id);
      if (!mv) {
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
    this.timeAt = performance.now();
    const night = isNight(time.t, this.dayFraction);
    const evening = this.isEvening(time.t);
    const blood = !!time.bloodMoon;
    if (this.dungeon) {
      // Underground: no house warnings (a player inside does not guard the house).
    } else if (blood && !this.wasBloodMoon && !evening) toast('🩸 Đêm nay sẽ có Trăng máu — hãy chuẩn bị phòng thủ!', 'error', 6000);
    if (evening && !this.wasEvening && !this.dungeon) {
      if (blood) toast('🩸 Trăng máu đang lên… quái sẽ kéo đến nhà 3 đợt!', 'error', 6000);
      else toast(`🌙 Trời sắp tối: quái sẽ đến phá nhà. Ở trong hàng rào: ngoài rào có màn sương (−${FOG_PCT}% sát thương). Bắn cung 🏹 qua rào, sửa nhà (R).`, 'info', 6000);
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
    this.input.leftDown = false;
  }

  // ================================================================ frame

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(MAX_DT, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    try {
      this.update(dt, now);
      this.renderer.draw(this, now);
    } catch (err) {
      console.error('[game] frame error', err);
    }
  };

  private get canAct(): boolean {
    return !this.me.dead && !this.paused && !this.picker.isOpen && !this.wheel.isOpen;
  }

  // ================================================================ class, power, statuses

  /** PowerStats of the own player (same inputs as the server: class, level, allocated points, worn gear, held slot). */
  private computeMyPower(): PowerStats {
    const g = gearStats(this.me.equip);
    return computePower({
      cls: this.me.cls ?? null,
      level: this.me.level,
      alloc: this.me.alloc ?? {},
      equip: this.me.equip,
      held: this.me.inv[this.me.sel],
      gearAtk: g.atk,
      gearDef: g.def,
    });
  }

  /** Recomputes power (and the folded talent effects) when its inputs changed. */
  private refreshPower(): void {
    const me = this.me;
    const sig = `${me.cls}|${me.level}|${JSON.stringify(me.alloc ?? {})}|${JSON.stringify(me.equip ?? {})}|${JSON.stringify(me.inv[me.sel] ?? null)}`;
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

  /** Movement multiplier of the own statuses right now (slow, root, stun, iron wall). */
  private statusMove(now: number): number {
    return statusMoveMult(this.myStatus, now / 1000);
  }

  /**
   * Shows the picker: the look while SelfState.lookSet is false, the class scroll choice while SelfState.pathReady
   * (until the player closes it); hides it otherwise.
   */
  private syncPicker(): void {
    const mode = this.dungeon ? null : !this.me.lookSet ? 'look' : this.me.pathReady && !this.pathDismissed ? 'path' : null;
    const open = this.picker.openMode;
    if (mode === open) return;
    if (open) {
      this.picker.hide();
      this.view.append(this.chat.root);
      if (open === 'look' && this.me.lookSet) {
        toast(`🧍 Bạn là ${NO_CLASS_NAME}. Sống qua đêm đầu tiên để nhận Cuộn lớp 📜.`, 'info', 6000);
        // A new character spins the Talent Wheel next; the help card waits until it closes (afterWheel).
        if (this.helpAfterPick && this.me.wheel !== null) {
          this.helpAfterPick = false;
          this.togglePanel('help');
        }
      }
      if (open === 'path' && !this.me.pathReady) toast('📜 Đã nhận Cuộn lớp: dùng cuộn (F khi cầm, chuột phải trong túi đồ) để có lớp. Sau đó mở bảng Kỹ năng (J).', 'info', 7000);
      if (!mode) {
        this.syncWheel();
        this.maybeShowChangelog();
      }
    }
    if (mode) {
      this.closePanels();
      this.input.leftDown = false;
      this.picker.show(mode, this.me.look ?? { body: 'm', skin: 0, hair: 0, hairColor: 0 }, this.me.cls);
      this.picker.chatSlot.append(this.chat.root); // chat stays usable while choosing
    }
  }


  /**
   * Talent Wheel (ui/wheel.ts): opens after the look picker while SelfState.wheel is null (unless "Để sau"), shows the
   * spin again for a saved result not seen yet (reconnect), and lands a pending spin when a snapshot has the result.
   * `wheel` undefined (older server) never opens it.
   */
  private syncWheel(): void {
    if (this.picker.isOpen) return;
    const w = this.me.wheel;
    if (this.wheel.isOpen) {
      if (this.wheel.waiting && w) this.wheel.onResult(w);
      return;
    }
    if (!this.me.lookSet) return;
    if (w === null && !this.wheelDismissed) {
      this.closePanels();
      this.input.leftDown = false;
      this.wheel.showSpin();
    } else if (w && this.me.wheelSeen === false && !this.wheelSeenSent) {
      this.closePanels();
      this.input.leftDown = false;
      this.wheel.onResult(w);
    }
  }

  /** The wheel overlay closed: the deferred first-login help card, then the changelog. */
  private afterWheel(): void {
    if (this.helpAfterPick) {
      this.helpAfterPick = false;
      this.togglePanel('help');
    }
    this.maybeShowChangelog();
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
      if (lv <= 0 || lv >= SKILL_MAX_LEVEL || !SKILLS[id]) continue;
      const c = skillUpgradeCost(SKILLS[id].tier, lv);
      if (frags >= c.fragments && coins >= c.coins) n++;
    }
    const classes = this.me.classes ?? (this.me.cls ? [this.me.cls] : []);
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

  /** Inside the own house fence (class change). */
  private atOwnHome(): boolean {
    if (this.dungeon) return false;
    const h = this.home;
    return !!h && h.owner === this.status.username && insideFence(this.houseLike(h), this.px, this.py);
  }

  private update(dt: number, now: number): void {
    const typing = isTyping();
    const keys = this.input.keys;

    // Movement prediction (same collision code as the server). Keys are screen directions (W = up the screen);
    // screenDirToWorld turns them into a unit world vector, so speed, collision and POS stay in world tiles.
    if (this.canAct && !typing && this.me.sleeping) {
      // Asleep: no movement; any movement input wakes (the server would wake us on a move too).
      const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => keys.has(k)) || this.input.stickX !== 0 || this.input.stickY !== 0;
      if (moving) this.wake();
    } else if (this.canAct && !typing) {
      let sx = 0;
      let sy = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) sy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) sy += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) sx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) sx += 1;
      // Touch joystick (full speed past its dead zone, any angle).
      if (sx === 0 && sy === 0 && (this.input.stickX !== 0 || this.input.stickY !== 0)) {
        sx = this.input.stickX;
        sy = this.input.stickY;
      }
      const [dx, dy] = screenDirToWorld(sx, sy);
      // No mouse (touch): face where we walk.
      if ((dx !== 0 || dy !== 0) && !this.input.mouseIn && this.touch) this.pa = Math.atan2(dy, dx);
      if (dx !== 0 || dy !== 0) {
        // Slower for a moment after every hit, gather, shot or skill (ATTACK_SLOW_*): no free hit-and-run.
        // Class / attribute move speed (power.ts moveMult), talent Lanh lẹ (eff.moveMult) and statuses (slow, root, iron wall) as on the server.
        const tiredMult = this.me.cond?.includes('exhausted') ? EXHAUSTED_MOVE : 1;
        const base = PLAYER_SPEED * this.powerStats.moveMult * this.talents.moveMult * this.statusMove(now) * tiredMult;
        const speed = now < this.slowUntil ? base * ATTACK_SLOW_MULT : base;
        const step = speed * dt;
        const r = moveCircle(this.world, this.px, this.py, dx * step, dy * step, PLAYER_RADIUS, false);
        this.px = r.x;
        this.py = r.y;
      }
    }

    // Everyone else, ~100 ms in the past.
    const rt = now - INTERP_DELAY_MS;
    for (const p of this.players.values()) p.interp.sample(rt, p);
    for (const m of this.monsters.values()) m.interp.sample(rt, m);

    // Camera + mouse.
    this.updateCamera(dt);
    this.renderer.setCamera(this.camX, this.camY, this.tiles);
    if (this.input.mouseIn) [this.mouseWX, this.mouseWY] = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY);
    if (this.faceOverride && now < this.faceOverride.until) this.pa = this.faceOverride.a;
    else if (this.input.mouseIn && this.canAct) this.pa = Math.atan2(this.mouseWY - this.py, this.mouseWX - this.px);

    this.self.x = this.px;
    this.self.y = this.py;
    this.self.a = this.pa;
    this.self.state = this.selfState();
    this.updateSpeeds(dt);

    this.updateHover();
    this.updateFog(dt, now);
    this.updatePlacement();

    // Actions.
    if (this.canAct && !this.me.sleeping) {
      if (this.input.leftDown && !this.placing) this.hitHover();
      if (keys.has('Space') && !typing) {
        const t = this.nearestTarget();
        if (t && 'blocked' in t) this.warnBlocked(t.blocked);
        else if (t) this.tryHit(t.id, t.x, t.y, t.id.startsWith('m'));
      }
    }

    // Position upload.
    this.posTimer += dt;
    if (this.posTimer >= POS_INTERVAL) {
      this.posTimer = Math.min(this.posTimer - POS_INTERVAL, POS_INTERVAL);
      if (this.canAct && (this.px !== this.sentX || this.py !== this.sentY || Math.abs(angleDiff(this.pa, this.sentA)) > 0.02)) {
        this.deps.send({ t: 'pos', x: this.px, y: this.py, a: this.pa });
        this.sentX = this.px;
        this.sentY = this.py;
        this.sentA = this.pa;
      }
    }

    this.updateHud(now);
    this.minimap.update(now);
  }

  /** Smooth follow (exponential, frame-rate independent), zoom easing, map clamp; snaps when asked or far away. */
  private updateCamera(dt: number): void {
    const w = this.world.w;
    const h = this.world.h;
    const tx = clamp(this.px, Math.min(CAM_EDGE, w / 2), Math.max(w - CAM_EDGE, w / 2));
    const ty = clamp(this.py, Math.min(CAM_EDGE, h / 2), Math.max(h - CAM_EDGE, h / 2));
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
  }

  /**
   * Night fog (màn sương): at night, outside every house fence (same helper as the server). Eases the haze,
   * shows the HUD badge, and warns once (rate-limited) when the player steps out of a fence into it.
   */
  private updateFog(dt: number, now: number): void {
    if (this.dungeon) {
      // No night fog underground.
      this.fog = 0;
      this.fogged = false;
      this.hud.setFog(null);
      return;
    }
    const night = isNight(this.localT(now), this.dayFraction);
    const fogged = !this.me.dead && inFog(night, this.world.cores.values(), this.px, this.py);
    const step = dt / FOG_FADE_SEC;
    this.fog = fogged ? Math.min(1, this.fog + step) : Math.max(0, this.fog - step);
    // Only a step out of a fence: not the fog falling at dusk around a player already outside, not the login.
    if (fogged && this.fogPrev === false && this.fogNightPrev && now - this.lastFogWarnAt > FOG_WARN_MS) {
      this.lastFogWarnAt = now;
      toast(`🌫️ Bạn đã ra khỏi hàng rào: màn sương làm bạn yếu đi (−${FOG_PCT}% sát thương, nhận ×${FOG_DAMAGE_TAKEN_MULT})`, 'error', 5000);
    }
    this.fogPrev = fogged;
    this.fogged = fogged;
    this.fogNightPrev = night;
    this.hud.setFog(fogged ? FOG_BADGE : null);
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

  private updateHud(now: number): void {
    const me = this.me;
    this.hud.setBars(me.hp, me.maxHp, me.hunger, me.maxHunger, me.stamina, me.maxStamina);
    // Survival readout; fields default for an older server.
    const tm = this.time;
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
    });
    this.hud.setSleeping(me.dead ? null : (me.sleeping ?? null), !!tm.fastNight);
    this.hud.setLevel(me.level, me.xp, me.xpNext);
    this.hud.setTalentPoints(this.talentsReady());
    this.hud.setSkillPoints(this.skillsReady());
    this.hud.setAttrPoints(me.cls ? this.powerStats.attrPoints : 0);
    this.hud.setClass(me.cls ?? null);
    this.skillBar.update(this.skillViews(now));
    this.hud.setStatus(this.statusChips(now));
    this.hud.setHotbar(me.inv, me.sel);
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
      const hit = houseHitDamage('zombie', this.time.day);
      if (night) {
        const left = (1 - t) * this.cycleSeconds;
        this.hud.setCountdown(`☀️ Trời sáng sau ${mmss(left)}`, `${blood ? '🩸 ' : ''}Đêm ${this.time.day}: quái đánh nhà −${hit} giáp/đòn`, cls);
      } else {
        const left = (this.dayFraction - t) * this.cycleSeconds;
        this.hud.setCountdown(`🌙 Trời tối sau ${mmss(left)}`, `${blood ? '🩸 Đêm nay Trăng máu · ' : 'Đêm nay: '}−${hit} giáp/đòn`, blood ? 'blood' : left < 60 ? 'night' : 'day');
      }
    }
    this.hud.setBloodBadge(blood && !dg ? (night ? '🩸 Trăng máu — hãy cố thủ đến bình minh!' : '🩸 Đêm nay: Trăng máu') : null);
    this.hud.setPing(this.deps.getPing());
    this.hud.setDead(me.dead);
    const boss = this.bossInView();
    this.hud.setBoss(boss);
    this.hud.setTarget(this.targetView(now, boss));

    // Days 1–2: monster territory beyond the safe ring.
    const home = dg ? null : this.home;
    if (!me.dead && home && inDangerZone(this.time.day, { x: home.x, y: home.y, level: home.level ?? 1 }, this.px, this.py)) {
      this.hud.setDanger(`⚠ VÙNG Ổ QUÁI: quái sẽ đuổi theo, chạy về trong vòng đỏ (cách nhà ${Math.round(houseDist({ x: home.x, y: home.y, level: home.level ?? 1 }, this.px, this.py))} m)`);
    } else this.hud.setDanger(null);

    this.hud.setStory(this.storyView());
    this.hud.setMode(this.placing ? null : this.drinkHint());
    this.chat.setTownAvailable(!!me.townId);
    // Panels: cheap signature checks; some depend on position (stations, house / chest range), so tick a few times a second.
    if (now - this.lastPanelTick > 200) {
      this.lastPanelTick = now;
      const chestId = this.chestPanel.openId;
      if (chestId) {
        const b = this.world.buildings.get(chestId);
        const ok = !!b && (b.type === 'core' ? this.houseReach(b, 1.2) : this.distToTile(b.x, b.y) <= INTERACT_RANGE + 1.2);
        if (!ok) this.chestPanel.hide();
      }
      const sid = this.structPanel.openId;
      if (sid) {
        const b = this.world.buildings.get(sid);
        if (!b || this.distToTile(b.x, b.y) > INTERACT_RANGE + 1.2) this.structPanel.hide();
      }
      // Gate floor chooser: walked away from the gate.
      const gateId = this.gatePanel.gateId;
      if (gateId) {
        const lm = this.landmarks.get(gateId);
        if (!lm || this.distToTile(lm.x, lm.y) > INTERACT_RANGE + 1.2) this.gatePanel.hide();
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
    else if (c.kind === 'houseLevel') progress = { have: this.home?.level ?? 1, need: c.level };
    const rw = goal.reward;
    const extra = [
      ...Object.entries(rw.items ?? {}).map(([i, n]) => `${n} ${ITEMS[i as ItemId].icon}`),
      ...(rw.blueprints ?? []).map((b) => `📘 ${BLUEPRINTS[b].name}`),
    ];
    const reward = `+${rw.xp} XP${rw.coin ? ` · +${rw.coin} 🪙` : ''}${extra.length ? ` · ${extra.join(' · ')}` : ''}`;
    const ch = CHAPTERS.find((c) => c.n === (goal.chapter ?? 1));
    const chapter = ch ? `📖 Chương ${ch.n}: ${ch.name}` : undefined;
    return { index: g + 1, total: STORY.length, title: goal.title, hint: goal.hint, progress, reward, chapter };
  }

  private bossInView(): { name: string; hp: number; maxHp: number; phase?: number } | null {
    for (const m of this.monsters.values()) {
      const d = MONSTERS[m.state.kind];
      if (d?.boss || d?.dungeonBoss) return { name: d.name, hp: m.state.hp, maxHp: m.state.maxHp, phase: m.state.phase };
    }
    return null;
  }

  // ================================================================ targeting

  private distToTile(tx: number, ty: number): number {
    return Math.hypot(tx + 0.5 - this.px, ty + 0.5 - this.py);
  }

  private houseLike(b: BuildingState): { x: number; y: number; level: number } {
    return { x: b.x, y: b.y, level: b.level ?? 1 };
  }

  /** Inside the house's fence, or within INTERACT_RANGE (+ slack) of the house itself. */
  private houseReach(b: BuildingState, slack = 0): boolean {
    return insideFence(this.houseLike(b), this.px, this.py) || this.distToTile(b.x, b.y) <= INTERACT_RANGE + slack;
  }

  /** A house this player may open: own, a town member's (storage), or any for the admin. */
  private houseAccess(b: BuildingState): boolean {
    if (b.owner === this.status.username || this.status.isAdmin) return true;
    const town = this.me.townId;
    return (!!town && b.town === town) || (!!this.town && this.town.members.includes(b.owner));
  }

  /** Buildings that open with E: the own house, town members' houses (storage), accessible chests. */
  private canInteract(b: BuildingState): boolean {
    if (b.type === 'core') return this.houseAccess(b);
    if (!BUILDINGS[b.type].container && !BUILDINGS[b.type].place) return false;
    if (b.owner === this.status.username || this.status.isAdmin) return true;
    return !!this.town && this.town.members.includes(b.owner);
  }

  /** Inside the fence of the own house or a town member's house: every crafting station counts as present. */
  private atHome(): boolean {
    if (this.dungeon) return false;
    for (const c of this.world.cores.values()) {
      if (c.owner !== this.status.username && !(this.me.townId && c.town === this.me.townId)) continue;
      if (insideFence(this.houseLike(c), this.px, this.py)) return true;
    }
    return false;
  }

  /**
   * What the cursor points at. The renderer's pick (topmost upright sprite under the cursor: monster, node, treasure,
   * house…) comes first, so a tall tree or a monster standing in front of a house is what gets clicked; then the
   * ground point under the cursor (screenToWorld) for flat things and near-misses.
   */
  private updateHover(): void {
    this.hover = null;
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
            this.hover = { kind: 'building', b, inRange: b.type === 'core' ? this.houseReach(b) : this.distToTile(b.x, b.y) <= INTERACT_RANGE };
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
    const house = this.renderer.houseAt(mx, my);
    if (house) {
      if (this.canInteract(house)) this.hover = { kind: 'building', b: house, inRange: this.houseReach(house) };
      return;
    }
    const b = this.world.buildingOnTile(tx, ty);
    if (b && this.canInteract(b)) this.hover = { kind: 'building', b, inRange: this.distToTile(b.x, b.y) <= INTERACT_RANGE };
  }

  private monsterHover(m: MonsterView): Hover {
    const r = this.monsterReach(m);
    const near = r.dist <= r.reach;
    // No arrows: say so at any distance. Fence: only when the monster would otherwise be in reach.
    const blocked = r.blocked === 'ammo' || (near && r.blocked) ? r.blocked : null;
    return { kind: 'monster', m, inRange: near && !r.blocked, blocked };
  }

  private nodeInRange(tx: number, ty: number): boolean {
    return this.distToTile(tx, ty) <= HIT_RANGE + 0.5;
  }

  private get held(): ItemId | null {
    return this.me.inv[this.me.sel]?.item ?? null;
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
    return ws.ranged.range + (ws.ranged.magic ? 0 : this.powerStats.rangeBonus);
  }

  /**
   * The held item against a monster (newest known position): center distance, reach (center to center),
   * and what blocks the hit even in reach (melee across an intact fence, a bow without arrows).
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
    return { dist, reach: ws.range + r, blocked: fenceSeparates(this.world.cores.values(), this.px, this.py, l.x, l.y) ? 'fence' : null };
  }

  /**
   * The monster the held item can hit right now (in reach, nothing in the way), and why one in reach can't be hit
   * (fence, no arrows). Melee: the nearest to the player. Bow (`aim` = the mouse): the nearest to the cursor.
   * Monsters come before trees, rocks and bushes for every item (2026-12-17, user: "khi dùng vũ khí ưu tiên đánh quái,
   * khi quái gần ưu tiên đánh quái").
   */
  private monsterInReach(aim: boolean): { target: { id: string; x: number; y: number } | null; blocked: HitBlock | null } {
    let target: { id: string; x: number; y: number } | null = null;
    let bestD = Infinity;
    let blocked: HitBlock | null = null;
    const byCursor = aim && this.input.mouseIn && !!this.weapon.ranged;
    for (const m of this.monsters.values()) {
      if (m.state.hide) continue; // unrevealed ambushers are never auto-targeted
      const r = this.monsterReach(m);
      if (r.dist > r.reach) continue;
      if (r.blocked) {
        blocked ??= r.blocked;
        continue;
      }
      const l = m.interp.latest;
      const d = byCursor ? Math.hypot(l.x - this.mouseWX, l.y - this.mouseWY) : r.dist - monsterRadius(m.state.kind);
      if (d < bestD) {
        target = { id: m.id, x: l.x, y: l.y };
        bestD = d;
      }
    }
    return { target, blocked };
  }

  /**
   * Space: the monster the held item can hit, else the nearest node in melee range it can gather, else why a monster
   * in reach can't be hit (or which tool a tree / rock in reach needs).
   */
  private nearestTarget(): { id: string; x: number; y: number } | { blocked: HitBlock } | null {
    const { target, blocked } = this.monsterInReach(false);
    if (target) return target;
    let best: { id: string; x: number; y: number } | null = null;
    let bestD = Infinity;
    let needTool: NodeKind | null = null;
    const range = Math.ceil(HIT_RANGE + 1);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - range; ty <= cy + range; ty++) {
      for (let tx = cx - range; tx <= cx + range; tx++) {
        const n = this.world.nodeOnTile(tx, ty);
        if (!n) continue;
        const d = this.distToTile(tx, ty);
        if (d > HIT_RANGE + 0.5 || d >= bestD) continue;
        if (!canGather(this.held, n.kind)) {
          needTool ??= n.kind;
          continue;
        }
        best = { id: n.id, x: tx + 0.5, y: ty + 0.5 };
        bestD = d;
      }
    }
    // A monster in reach that can't be hit (fence, no arrows): say why, even when Space hits a node instead.
    if (best && blocked) this.warnBlocked(blocked);
    if (!best && !blocked && needTool) this.warnTool(needTool);
    return best ?? (blocked ? { blocked } : null);
  }

  /** Trees and rocks need their tool (NodeDef.tool): which one, and on which hotbar key it is. */
  private warnTool(kind: NodeKind): void {
    const tool = NODES[kind].tool;
    if (!tool) return;
    const slot = this.me.inv.findIndex((s, i) => i < HOTBAR_SIZE && !!s && !!ITEMS[s.item].gather?.[kind]);
    const verb = kind === 'tree' ? 'chặt cây' : 'đập đá';
    this.warn(`${ITEMS[tool].icon} Tay không không ${verb} được: cầm ${ITEMS[tool].name}${slot >= 0 ? ` (phím ${slot + 1})` : ''}`);
  }

  /** Nearest chest / house that opens with E within INTERACT_RANGE (houses: of the house tile). */
  private nearestInteractable(): { b: BuildingState; dist: number } | null {
    let best: BuildingState | null = null;
    let bestD = Infinity;
    const r = Math.ceil(INTERACT_RANGE + 1);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - r; ty <= cy + r; ty++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        const b = this.world.buildingOnTile(tx, ty);
        if (!b || b.type === 'core' || !this.canInteract(b)) continue;
        const d = this.distToTile(tx, ty);
        if (d <= INTERACT_RANGE && d < bestD) {
          best = b;
          bestD = d;
        }
      }
    }
    for (const c of this.world.cores.values()) {
      if (!this.canInteract(c)) continue;
      const d = this.distToTile(c.x, c.y);
      if (d <= INTERACT_RANGE && d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best ? { b: best, dist: bestD } : null;
  }

  /**
   * Left mouse (held): the hovered monster if it can be hit, else any monster in reach (monsters first, see
   * monsterInReach), else the hovered node if the held item gathers it. `click` = a fresh press: say "too far".
   */
  private hitHover(click = false): void {
    const h = this.hover;
    if (h?.kind === 'monster' && h.inRange) {
      const l = h.m.interp.latest;
      this.tryHit(h.m.id, l.x, l.y, true);
      return;
    }
    const { target } = this.monsterInReach(true);
    if (target) {
      this.tryHit(target.id, target.x, target.y, true);
      return;
    }
    if (!h) return;
    if (h.kind === 'monster' && h.blocked) this.warnBlocked(h.blocked);
    if (!h.inRange) {
      if (click && h.kind !== 'building') this.warn('Quá xa — hãy lại gần hơn');
      return;
    }
    if (h.kind !== 'node') return;
    if (!canGather(this.held, h.node.kind)) this.warnTool(h.node.kind);
    else this.tryHit(h.node.id, h.node.x + 0.5, h.node.y + 0.5);
  }

  /** Hint for a monster in reach that the held item cannot hit (rate-limited, nothing is sent). */
  private warnBlocked(why: HitBlock): void {
    if (why === 'fence') this.warn('🚧 Không đánh xuyên hàng rào được: dùng cung 🏹 (ban ngày có thể ra ngoài rào để chém)');
    else this.warn('🏹 Hết mũi tên: chế tạo thêm (C)');
  }

  private tryHit(id: string, x: number, y: number, monster = false): void {
    const now = performance.now();
    const held = this.held;
    if (now < this.hitReadyAt) return;
    if (now - this.lastHitAt < hitCooldown(held, this.effects) * 1000 + 30) return;
    const ws = this.weapon;
    const cost = monster ? ws.stamina : HIT_STAMINA_COST;
    if (this.me.stamina < cost) {
      this.warn('⚡ Bạn đã kiệt sức — hãy nghỉ một chút');
      return;
    }
    this.lastHitAt = now;
    this.slowUntil = now + ATTACK_SLOW_SEC * 1000;
    this.me.stamina -= cost; // optimistic until the next snapshot
    const ranged = monster ? ws.ranged : null;
    if (ranged?.ammo) removeItem(this.me.inv, ranged.ammo, 1); // the shot's arrow, optimistic too (staff: none)
    this.deps.send({ t: 'hit', id });
    this.self.swingAt = now;
    this.faceOverride = { a: Math.atan2(y - this.py, x - this.px), until: now + Math.max(220, ws.animMs) };
    if (monster) {
      this.targetId = id;
      this.targetAt = now;
      this.lastCombatAt = now;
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
    if (rank <= 0) return 'Chưa học kỹ năng này (J)';
    const d = SKILLS[id];
    if (!skillAllowed(id, this.me.cls ?? null)) {
      return d.tree === 'common' ? 'Không dùng được' : `Chỉ lớp ${CLASSES_INFO(d.tree).name} dùng được`;
    }
    const ws = this.weapon;
    if (d.needs === 'bow' && (!ws.ranged || ws.ranged.magic)) return `Cần cầm cung ${ITEMS.bow.icon}`;
    if (d.needs === 'staff' && !ws.ranged?.magic) return `Cần cầm gậy phép ${ITEMS.wood_staff.icon}`;
    if (d.needs === 'melee' && ws.ranged) return `Cần vũ khí cận chiến (đang cầm ${ws.ranged.magic ? 'gậy' : 'cung'})`;
    const ammo = atRank(d.ammo, rank);
    if (ammo > 0) {
      const have = countItem(this.me.inv, ws.ranged?.ammo ?? 'arrow');
      if (have < ammo) return `Thiếu mũi tên ${ITEMS.arrow.icon} (cần ${ammo}, có ${have})`;
    }
    const st = this.skillStamina(id, rank);
    if (st > 0 && this.me.stamina < st) return `Không đủ thể lực (cần ${st} ⚡)`;
    if (d.target === 'dash' && this.statusMove(performance.now()) === 0) return 'Đang bị trói, không lướt được';
    return null;
  }

  /** Stamina of a cast (druid passive: × skillStaminaMult). */
  private skillStamina(id: SkillId, rank: number): number {
    return Math.round(atRank(SKILLS[id].stamina, rank) * this.powerStats.skillStaminaMult * 10) / 10;
  }

  /** Cooldown of a cast for the optimistic sweep (magic skills × magicCdMult; the server confirms). */
  private skillCooldown(id: SkillId, rank: number): number {
    const d = SKILLS[id];
    return atRank(d.cooldown, rank) * skillLevelCd(d, rank) * (skillDamageType(d) === 'magic' ? this.powerStats.magicCdMult : 1);
  }

  /** HUD view of every skill bar slot. */
  private skillViews(now: number): SkillSlotView[] {
    const out: SkillSlotView[] = [];
    for (let i = 0; i < SKILL_BAR_SIZE; i++) {
      const id = this.me.skillBar?.[i] ?? null;
      if (!id || !SKILLS[id]) {
        out.push({ id: null, rank: 0, cd: 0, cdMax: 1, reason: null, cost: '' });
        continue;
      }
      const rank = this.me.skills?.[id] ?? 0;
      const cd = this.skillCdLeft(id, now);
      out.push({
        id,
        rank,
        cd,
        cdMax: Math.max(cd, this.cdMax.get(id) ?? atRank(SKILLS[id].cooldown, Math.max(1, rank))),
        reason: this.skillReason(id, rank),
        cost: skillCostText(SKILLS[id], Math.max(1, rank), this.powerStats.skillStaminaMult),
      });
    }
    return out;
  }

  /**
   * The monster an 'enemy' skill hits: the hovered one if valid, else the nearest valid one to the player. Valid =
   * within the skill's range (0 = the held weapon's reach) + radius, and melee skills never across an intact fence.
   */
  private skillTarget(id: SkillId): { id: string; x: number; y: number } | null {
    const d = SKILLS[id];
    const ws = this.weapon;
    const range = d.range > 0 ? d.range : ws.ranged ? this.rangedRange(ws) : ws.range;
    // Only melee skills are stopped by an intact fence (bow, staff and spells go over it, like shots).
    const melee = skillDamageType(d) === 'melee' && d.range === 0;
    // Ranged picks (hunter's mark, poison thorn…): the monster nearest the cursor; melee: the nearest to the player.
    const byCursor = d.range > 0 && this.input.mouseIn;
    const valid = (m: MonsterView): { x: number; y: number; dist: number } | null => {
      const l = m.interp.latest;
      const dist = Math.hypot(l.x - this.px, l.y - this.py);
      if (dist > range + monsterRadius(m.state.kind) + REACH_SLACK) return null;
      if (melee && fenceSeparates(this.world.cores.values(), this.px, this.py, l.x, l.y)) return null;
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

  /** Q / Z / X (or a click on the HUD slot): cast the skill in bar slot `slot` at the mouse / the target. */
  private castSkill(slot: number): void {
    const now = performance.now();
    if (!this.canAct || slot < 0 || slot >= SKILL_BAR_SIZE) return;
    if (this.tradePanel.isOpen) return;
    const id = this.me.skillBar?.[slot] ?? null;
    if (!id || !SKILLS[id]) {
      this.skillBar.pressed(slot, false);
      this.warn('Ô kỹ năng trống: mở bảng Kỹ năng (J) để học và gắn kỹ năng');
      return;
    }
    const d = SKILLS[id];
    const rank = this.me.skills?.[id] ?? 0;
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

    // Aim: the mouse ground point, else 2 tiles ahead along the facing.
    let ax = this.input.mouseIn ? this.mouseWX : this.px + Math.cos(this.pa) * 2;
    let ay = this.input.mouseIn ? this.mouseWY : this.py + Math.sin(this.pa) * 2;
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
    const own = this.skillCooldown(id, rank);
    this.optimisticCd.clear();
    this.optimisticCd.set(id, now + own * 1000);
    this.cdMax.set(id, own);
    for (const other of this.me.skillBar ?? []) {
      if (!other || other === id || this.skillCdLeft(other, now) >= SKILL_GCD_SEC) continue;
      this.optimisticCd.set(other, now + SKILL_GCD_SEC * 1000);
      this.cdMax.set(other, SKILL_GCD_SEC);
    }
    this.optimisticUntil = now + SKILL_OPTIMISTIC_MS;
    this.self.castAt = now;
    this.self.castSkill = id;
    if (d.target !== 'self') {
      this.faceOverride = { a: Math.atan2(ay - this.py, ax - this.px), until: now + Math.max(220, d.castMs) };
      this.slowUntil = now + ATTACK_SLOW_SEC * 1000;
      this.hitReadyAt = now + hitCooldown(this.held, this.effects) * 1000;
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
    if ((d.boss || d.dungeonBoss) && boss && boss.name === d.name) return null; // already in the boss bar
    const st = m.state;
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

  /** Combat status chips: Battle Focus, night fog, attack slowdown, exhausted. */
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
    // Battle Focus from an older server (SelfState.focus) when it is not in the status list.
    const focus = Math.max(0, (this.me.focus ?? 0) - (now - this.focusAt) / 1000);
    if (focus > 0.05 && !this.me.dead && !seen.has('focus')) {
      out.push({ key: 'focus', icon: SKILLS.battle_focus.icon, text: `Tập trung ${Math.ceil(focus)}s`, cls: 'good', tip: `Tỉ lệ chí mạng tăng trong ${Math.ceil(focus)} giây nữa` });
    }
    if (this.fogged) out.push({ key: 'fog', icon: '🌫️', text: 'Sương', cls: 'bad', tip: FOG_BADGE });
    if (now < this.slowUntil && !this.me.dead) {
      out.push({ key: 'slow', icon: '🐢', text: 'Chậm', cls: 'info', tip: `Vừa đánh: chạy còn ${Math.round(ATTACK_SLOW_MULT * 100)}% tốc độ trong ${ATTACK_SLOW_SEC} giây` });
    }
    if (!this.me.dead && this.me.stamina < 1) out.push({ key: 'tired', icon: '😮‍💨', text: 'Kiệt sức', cls: 'bad', tip: 'Hết thể lực: không đánh được. Nghỉ, ăn hoặc uống nước (F).' });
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

  /** Rate-limited error toast for repeated actions. */
  private warn(text: string): void {
    const now = performance.now();
    if (now - this.lastWarnAt < 1500) return;
    this.lastWarnAt = now;
    toast(text, 'error', 2000);
  }

  // ================================================================ interaction (E / right click)

  /** E / right click. fromMouse: a right click far from home does nothing instead of opening the house panel. */
  private interact(fromMouse = false): void {
    if (!this.canAct || this.tradeBusy()) return;
    if (this.placing) return;
    if (this.chestPanel.isOpen || this.panels.house.isOpen || this.gatePanel.isOpen || this.structPanel.isOpen) {
      this.closePanels();
      return;
    }
    if (this.dungeon) {
      this.dungeonInteract(this.dungeon, fromMouse);
      return;
    }
    // A dungeon gate in reach always wins (it is often opened right by a house, whose panel would steal E).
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
    // Inside a town member's fence: their storage. Otherwise the own house panel (actions need reach).
    for (const c of this.world.cores.values()) {
      if (c.owner !== this.status.username && this.houseAccess(c) && insideFence(this.houseLike(c), this.px, this.py)) {
        this.openBuilding(c);
        return;
      }
    }
    const home = this.home;
    if (fromMouse && !(home && this.houseReach(home))) return;
    this.togglePanel('house');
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
        toast('🌀 Bấm E lần nữa để rời hầm ngục', 'info', LEAVE_E_MS);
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
      if (b.owner === this.status.username) {
        this.panels.house.show();
        return;
      }
      this.chestPanel.openFor(b.id, `📦 Kho nhà ${this.nameOf(b.owner)}`);
      this.deps.send({ t: 'chestOpen', id: b.id });
      return;
    }
    // Survival structures (water barrel included: its panel has "Mở thùng").
    if (BUILDINGS[b.type].place) {
      this.structPanel.openFor(b.id);
      return;
    }
    this.chestPanel.openFor(b.id, b.owner === this.status.username ? '📦 Rương của bạn' : `📦 Rương của ${this.nameOf(b.owner)}`);
    this.deps.send({ t: 'chestOpen', id: b.id });
  }

  /** House storage (kho đồ): the chest UI on the house id. */
  private openStorage(): void {
    const h = this.home;
    if (!h) return;
    if (!this.houseReach(h)) {
      this.warn('Hãy vào trong hàng rào nhà để mở kho');
      return;
    }
    this.closePanels();
    this.chestPanel.openFor(h.id, '📦 Kho nhà của bạn');
    this.deps.send({ t: 'chestOpen', id: h.id });
  }

  /** R: repair the own house with wood, from inside its fence. */
  private quickRepair(): void {
    if (this.dungeon) return;
    const h = this.home;
    if (!h) return;
    if (!this.houseReach(h)) {
      this.warn('🔧 Hãy vào trong hàng rào nhà để sửa');
      return;
    }
    if (h.hp >= h.maxHp) {
      this.warn('🛡 Giáp nhà đang đầy');
      return;
    }
    if (countItem(this.me.inv, 'wood') <= 0) {
      this.warn('🪵 Cần gỗ để sửa nhà, hãy chặt cây');
      return;
    }
    this.deps.send({ t: 'coreRepair' });
  }

  /** M / map menu / minimap click: the full map. */
  private toggleMap(): void {
    this.togglePanel('map');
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

  private useSlot(slot: number): void {
    if (!this.canAct || slot < 0 || slot >= INV_SIZE) return;
    const s = this.me.inv[slot];
    if (!s) return;
    const d = ITEMS[s.item];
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
    if (this.dungeon) return null; // no drinking underground
    if (!nearWater(this.world, this.px, this.py, range)) return null;
    const w = this.world;
    const x0 = Math.max(0, Math.floor(this.px - range));
    const x1 = Math.min(w.w - 1, Math.floor(this.px + range));
    const y0 = Math.max(0, Math.floor(this.py - range));
    const y1 = Math.min(w.h - 1, Math.floor(this.py + range));
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (w.terrainAt(tx, ty) !== Terrain.Water || isSeaWater(tx, ty, w.w, w.h)) continue;
        const dx = Math.max(tx - this.px, 0, this.px - (tx + 1));
        const dy = Math.max(ty - this.py, 0, this.py - (ty + 1));
        if (dx * dx + dy * dy <= range * range) return 'fresh';
      }
    }
    return 'sea';
  }

  /** A fresh water tile within DRINK_RANGE (drinking, filling bottles). */
  private get nearWater(): boolean {
    return this.waterNear(DRINK_RANGE) === 'fresh';
  }

  /**
   * F, in order: a fishing rod near a lake → fish; empty bottles near a lake → fill them (C2S drink); the held food,
   * drink, medicine, blueprint, tent → use; otherwise drink straight from a lake (untreated: may make you sick).
   */
  private useOrDrink(): void {
    const held = this.held;
    const d = held ? ITEMS[held] : null;
    const now = performance.now();
    if (d?.rod) {
      const w = this.waterNear(FISH_RANGE);
      if (w !== 'fresh') {
        this.warn(w === 'sea' ? '🌊 Biển không câu được: tìm hồ, sông trong đất liền' : '🎣 Đứng sát hồ, sông để câu cá');
        return;
      }
      if (this.me.fishing !== undefined) {
        this.warn('🎣 Đang câu: đứng yên chờ cá cắn câu');
        return;
      }
      if (now - this.lastFishAt < 800) return;
      this.lastFishAt = now;
      this.deps.send({ t: 'fish' });
      return;
    }
    const water = this.waterNear(DRINK_RANGE);
    if (held === 'empty_bottle') {
      if (water !== 'fresh') {
        this.warn(water === 'sea' ? '🌊 Nước biển mặn: tìm hồ, sông trong đất liền để múc nước' : '🫙 Đứng sát hồ, sông và bấm F để múc nước vào bình');
        return;
      }
      if (now - this.lastDrinkAt < DRINK_COOLDOWN_SEC * 1000) return;
      this.lastDrinkAt = now;
      this.deps.send({ t: 'drink' });
      return;
    }
    if (held && usable(held)) {
      this.useSlot(this.me.sel);
      return;
    }
    if (water !== 'fresh') {
      if (water === 'sea') this.warn('🌊 Nước biển mặn, không uống được');
      else this.useSlot(this.me.sel);
      return;
    }
    const me = this.me;
    if (me.stamina >= me.maxStamina && (me.thirst ?? 0) >= (me.maxThirst ?? 0)) {
      this.warn('💧 Bạn không khát');
      return;
    }
    if (now - this.lastDrinkAt < DRINK_COOLDOWN_SEC * 1000) return;
    this.lastDrinkAt = now;
    this.deps.send({ t: 'drink' });
  }

  /** Bottom hint: fishing in progress; rod / empty bottle / thirst near a lake (only when F would do that). */
  private drinkHint(): string | null {
    const me = this.me;
    if (!this.canAct) return null;
    if (me.fishing !== undefined) return '🎣 Đang câu cá… đứng yên chờ cá cắn câu (di chuyển để thôi)';
    const held = this.held;
    if (held && ITEMS[held].rod) return this.waterNear(FISH_RANGE) === 'fresh' ? '🎣 F: thả câu' : null;
    if (!this.nearWater) return null;
    if (held === 'empty_bottle') return '🫙 F: múc nước vào bình (nước chưa lọc)';
    if (held && usable(held)) return null;
    if (me.stamina >= me.maxStamina && (me.thirst ?? 0) >= (me.maxThirst ?? 0)) return null;
    return '💧 F: uống nước hồ (chưa lọc, có thể đau bụng)';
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
    this.placing = type;
    this.input.leftDown = false;
    this.ghost.show(type);
  }

  private cancelPlace(): void {
    if (!this.placing) return;
    this.placing = null;
    this.placeTile = null;
    this.ghost.hide();
  }

  /** Why the structure cannot go on tile (tx, ty) ('' = it can; the server checks the same and more). */
  private placeCheck(type: BuildingType, tx: number, ty: number): string {
    const def = BUILDINGS[type];
    const h = this.home;
    if (!h || h.owner !== this.status.username) return 'Bạn chưa có nhà';
    if (def.blueprint && !(this.me.blueprints ?? []).includes(def.blueprint)) return `Cần bản thiết kế ${BLUEPRINTS[def.blueprint].name}`;
    if (!insideFence(this.houseLike(h), tx + 0.5, ty + 0.5)) return 'Chỉ đặt trong hàng rào nhà mình';
    if (tx === h.x && ty === h.y) return 'Ô của ngôi nhà';
    if (!canPlaceOnTile(this.world, tx, ty)) return 'Ô đã có thứ khác (cây, đá, nước, công trình)';
    if (def.blocksPlayer && Math.floor(this.px) === tx && Math.floor(this.py) === ty) return 'Bạn đang đứng ở ô này';
    let used = 0;
    for (const n of this.ownStructures().values()) used += n;
    if (used >= structureLimit(h.level ?? 1)) return `Đã đủ ${structureLimit(h.level ?? 1)} công trình: nâng cấp nhà để đặt thêm`;
    if (!canAfford(this.me.inv, def.cost)) return 'Không đủ nguyên liệu';
    return '';
  }

  /** Placement ghost on the hovered tile (every frame while placing). */
  private updatePlacement(): void {
    const type = this.placing;
    if (!type) return;
    if (!this.canAct || !this.input.mouseIn) {
      this.placeTile = null;
      this.ghost.update(null, false, '');
      return;
    }
    const tx = Math.floor(this.mouseWX);
    const ty = Math.floor(this.mouseWY);
    const why = this.placeCheck(type, tx, ty);
    this.placeTile = { x: tx, y: ty, ok: !why, why };
    const r = this.renderer;
    this.ghost.update([r.project(tx, ty), r.project(tx + 1, ty), r.project(tx + 1, ty + 1), r.project(tx, ty + 1)], !why, why);
  }

  /** Left click while placing: send it (the server answers with the building or an error toast). */
  private confirmPlace(): void {
    const type = this.placing;
    const t = this.placeTile;
    if (!type || !t) return;
    if (!t.ok) {
      this.warn(`🏗 ${t.why}`);
      return;
    }
    this.deps.send({ t: 'place', type, x: t.x, y: t.y });
    this.cancelPlace();
  }

  private stationNear(station: StationType): boolean {
    if (this.dungeon) return false;
    const r = Math.ceil(STATION_RANGE);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - r; ty <= cy + r; ty++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        const b = this.world.buildingOnTile(tx, ty);
        if (b && BUILDINGS[b.type].station === station && this.distToTile(tx, ty) <= STATION_RANGE) return true;
      }
    }
    return false;
  }

  // ================================================================ panels

  /** While a trade window is open, other panels stay shut (closing the window would cancel the trade). */
  private tradeBusy(): boolean {
    if (!this.tradePanel.isOpen) return false;
    this.warn('Đang giao dịch: bấm Sẵn sàng hoặc Hủy giao dịch (Esc) trước');
    return true;
  }

  private togglePanel(name: PanelName): void {
    if (name !== 'trade' && this.tradeBusy()) return;
    this.cancelPlace();
    const wasOpen = this.panels[name].isOpen;
    this.closePanels();
    if (wasOpen) return;
    if (name === 'admin' && !this.status.isAdmin) return;
    if (name === 'chest' || name === 'gate' || name === 'structure') return; // opened through interact()
    if (name === 'trade') return; // opened by the server (S2C trade)
    if (name === 'house' && this.dungeon) {
      this.warn('🏠 Đang ở hầm ngục: rời hầm ngục để về nhà');
      return;
    }
    if (name !== 'help' && name !== 'character' && name !== 'admin' && name !== 'town' && name !== 'players' && name !== 'market' && name !== 'shop' && name !== 'talents' && name !== 'skills' && name !== 'map' && name !== 'journal' && name !== 'changelog' && !this.canAct) return;
    this.panels[name].show();
  }

  private closePanels(): void {
    for (const p of Object.values(this.panels)) if (p.isOpen) p.hide();
  }

  // ================================================================ input handlers

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) e.preventDefault();
    const a = document.activeElement;
    if (a instanceof HTMLButtonElement) a.blur(); // Space / Enter must not re-click the last pressed button

    if (code === 'Enter' || code === 'NumpadEnter') {
      e.preventDefault();
      this.chat.open();
      return;
    }
    if (e.repeat) return;
    // Asleep: any key wakes (and does nothing else).
    if (this.me.sleeping && !this.picker.isOpen && !this.me.dead) {
      this.wake();
      return;
    }
    if (this.wheel.isOpen) {
      if (code === 'Escape' && this.wheel.idle) {
        this.wheel.hide();
        this.wheelDismissed = true;
        this.afterWheel();
      }
      return;
    }
    if (this.picker.isOpen) {
      // Choosing: only the chat works; Esc closes the class scroll choice ("Để sau").
      if (code === 'Escape' && this.picker.openMode === 'path') {
        this.pathDismissed = true;
        this.syncPicker();
      }
      return;
    }
    if (code === 'Escape') {
      if (this.placing) {
        this.cancelPlace();
        return;
      }
      this.closePanels();
      return;
    }
    switch (code) {
      case 'KeyH':
        this.togglePanel('help');
        return;
      case 'KeyT':
        this.togglePanel('talents');
        return;
      case 'KeyJ':
        this.togglePanel('skills');
        return;
      case 'KeyO':
        this.togglePanel('character');
        return;
      case 'KeyG':
        this.togglePanel('town');
        return;
      case 'KeyP':
        this.togglePanel('players');
        return;
      case 'KeyK':
        this.togglePanel('market');
        return;
      case 'KeyB':
        this.togglePanel('shop');
        return;
      case 'KeyM':
        this.toggleMap();
        return;
      case 'KeyN':
        this.togglePanel('journal');
        return;
    }
    if (!this.canAct) return;

    const skillSlot = (SKILL_KEYS as readonly string[]).indexOf(code);
    if (skillSlot >= 0) {
      this.castSkill(skillSlot);
      return;
    }
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (n >= 1 && n <= HOTBAR_SIZE) this.selectSlot(n - 1);
      return;
    }
    switch (code) {
      case 'KeyF':
        this.useOrDrink();
        break;
      case 'KeyE':
        this.interact();
        break;
      case 'KeyR':
        this.quickRepair();
        break;
      case 'KeyI':
      case 'Tab':
        this.togglePanel('inventory');
        break;
      case 'KeyC':
        this.togglePanel('craft');
        break;
    }
  }

  private onMouseDown(button: number): void {
    if (!this.canAct) return;
    if (this.placing) {
      if (button === 0) this.confirmPlace();
      else if (button === 2) this.cancelPlace();
      return;
    }
    if (button === 2) {
      // Right click = E (hovered house / chest first, else the nearest thing in reach, else the house panel).
      this.interact(true);
      return;
    }
    if (button !== 0) return;
    this.hitHover(true);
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

  /** Touch buttons (game/touch.ts): the same path as a real key press. */
  private pressKey(code: string): void {
    if (isTyping()) return;
    this.onKeyDown({ code, repeat: false, preventDefault: () => undefined } as KeyboardEvent);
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

function t0Now(): number {
  return performance.now();
}

function CLASSES_INFO(cls: ClassId): { name: string; icon: string } {
  return CLASS_DEFS[cls];
}

/** Tooltip text of an own status: what it does at `power`, seconds left. */
function statusTip(id: StatusInst['id'], power: number, left: number): string {
  const p = Math.round(power * 100);
  const what: Partial<Record<StatusInst['id'], string>> = {
    poison: `mất ${power.toFixed(1).replace('.', ',')} máu mỗi giây`,
    bleed: `mất ${power.toFixed(1).replace('.', ',')} máu mỗi giây`,
    burn: `mất ${power.toFixed(1).replace('.', ',')} máu mỗi giây`,
    slow: `chạy chậm ${p}%`,
    root: 'không di chuyển được',
    stun: 'không hành động được',
    regen: `hồi ${power.toFixed(1).replace('.', ',')} máu mỗi giây`,
    guard: `nhận ít hơn ${p}% sát thương`,
    iron: `nhận ít hơn ${p}% sát thương, đi chậm`,
    rage: `+${p}% sát thương, đánh nhanh hơn, nhận thêm 10% sát thương`,
    counter: 'phản lại đòn quái đánh trúng',
    spirit: 'bạn đồng hành (linh thú, chó săn, máy bắn, sói linh hồn) tấn công quái gần nhất',
    evade: 'mọi đòn quái đều trượt',
    focus: `+${p}% chí mạng`,
    sick: 'thể lực hồi chậm, đói và khát nhanh, mất máu dần · uống thuốc thảo dược',
    infected: 'không hồi máu, mất máu dần · dùng thuốc sát trùng',
    clean: 'không bị nhiễm trùng',
    well_fed: 'hồi máu và thể lực nhanh hơn',
    gather_boost: `sức thu thập +${p}%`,
    venom_blade: 'đòn cận chiến làm quái trúng độc',
  };
  return `${what[id] ?? STATUSES[id].name} · còn ${Math.ceil(left)} giây${id === 'poison' || id === 'bleed' || id === 'burn' ? ' · 🧴 Thuốc giải chữa được' : ''}`;
}

/**
 * Items `use` accepts: food, drinks, medicine (cures), anything restoring stamina, antidote, class scrolls, and
 * (survival 2026-12-18) blueprint items (learn) and the tent (sleep here).
 */
function usable(item: ItemId): boolean {
  const d = ITEMS[item];
  return !!(d.food || d.heal || d.stamina || d.cleanse || d.classScroll || d.skillScroll || d.thirst || d.cures?.length || d.buff || d.blueprint || d.tent);
}

/** Guarantees INV_SIZE entries (null for empty) whatever the server sends. */
function normalizeInv(inv: Inventory | undefined): Inventory {
  const out: Inventory = new Array(INV_SIZE).fill(null);
  if (inv) for (let i = 0; i < Math.min(INV_SIZE, inv.length); i++) out[i] = inv[i] ?? null;
  return out;
}
