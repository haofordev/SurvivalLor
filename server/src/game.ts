/**
 * Game orchestration: connected sessions, world open / close, admin commands,
 * the simulation loop (only while open), snapshots, banners and saving.
 * Feature logic lives in its own module (players, houses, sites, nests, story, beats, treasures,
 * chests, towns, market, trade, xp, monsters, boss, bloodmoon, towers); this file wires them together.
 */
import { EventSystem } from './events'; // agent W (2026-12-18)
import { DiplomacySystem } from './diplomacy';
import type { WebSocket } from 'ws';
import {
  BIOMES,
  CloseCode,
  MAX_LEVEL,
  RESET_WORLD_CONFIRM,
  SNAPSHOT_HZ,
  STARTER_TOOLS,
  TICK_HZ,
  VIEW_RANGE,
  addItem,
  craftOnceItems,
  isNight,
  type BannerKind,
  type BuildingState,
  type ChatChannel,
  type ItemId,
  type S2C,
  type SelfState,
  type TimeState,
  MONSTERS,
  type MonsterKind,
} from '../../shared/index';
import { displayName, type Account, type Accounts } from './auth';
import { DayBeats } from './beats';
import { BloodMoon } from './bloodmoon';
import { BossSystem, clearLair } from './boss';
import { builtCount, handleBuild, handleBuildRepair, handleDemolish, sharedWith } from './buildings';
import { alertsFor } from './alerts';
import { checkChestViewers, handleChestClose, handleChestOpen, handleChestPut, handleChestTake } from './chests';
import { handleStationUpgrade } from './stations';
import { handleAttrAdd, handleAttrReset, handleLook, handleReforge } from './classes';
import { handleAttack, handleCharge, handleDodge, handleGuard, updateActions } from './action';
import { handleGather } from './gather';
import { handleAwaken, handleEvolve } from './awaken';
import { handleProgressionAdmin } from './progression';
import { handleSpin, handleWheelSeen } from './spin';
import { ENDS_PROTECTION, endProtection, handleAwakenOpen, protectOnEnter } from './protection';
import { PATHS, type GameConfig } from './config';
import { DungeonSystem } from './dungeons';
import { handleFurnMove, handleHouseAccess, handleHouseRepair, handleHouseUpgrade, isBreached, recoverLost, sendHouse, updateBreaches } from './playerHouse';
import { RoomSystem, onDungeonFloor } from './rooms';
import { handleEquip, handleGearUpgrade, handleUnequip } from './gear';
import { cancelJob, handleNpcForge, handleRepairItem, handleSmithCancel, handleSmithCraft, updateSmithing } from './smithing';
import { HouseSystem } from './houses';
import { LayerSystem } from './layers';
import { GodSystem } from './gods';
import { TRIAL_ALLOWED } from './godTrials';
import { HazardSystem } from './hazards';
import { ZoneBossSystem } from './zoneBosses';
import { handleWaystoneAttune, handleWaystoneTravel } from './waystones';
import { log, logError } from './log';
import type { GeneratedMap } from './mapgen';
import { Market } from './market';
import { MinionSystem } from './minions';
import { MonsterSystem, monsterState, type Monster } from './monsters';
import { LairSystem } from './lairs';
import { PartySystem } from './party';
import { ProjectileSystem } from './projectiles';
import { handleBuildingShare, handleFundGive, shareView, usableBy } from './share';
import { handleScrollCraft, handleSkill, handleSkillBar, handleSkillUpgrade, skillSelfState } from './skills';
import { serializeWorld, type WorldExtras } from './persist';
import {
  createPlayer,
  ensureValidPosition,
  moverOf,
  handleChat,
  handleCraft,
  handleDrink,
  handlePos,
  handleRespawn,
  handleSelect,
  handleSwap,
  handleDiscard,
  handleUse,
  loadSkills,
  cleanAlloc,
  publicState,
  refreshEffects,
  selfState,
  updateVitals,
  worldSpawnPoint,
  zoneOf,
  type Player,
  type PlayerMap,
  findFreeSpot,
} from './players';
import { handleItemUpgrade, handleShopBuy, handleShopSell } from './shop';
import { SiteManager } from './sites';
import { giveStarterTools, itemList } from './starter';
import { StorySystem } from './story';
import { handlePlace, handleStruct, updateStructures } from './structures';
import { updateNodeRegrowth } from './nodes';
import { writeBackup, writeFileAtomic } from './store';
import { updateTurrets } from './towers';
import { TownSystem } from './towns';
import { TradeSystem } from './trade';
import { TreasureSystem } from './treasures';
import { WeatherSystem } from './weather';
// Atlas 2026-12-18 (agent N)
import { handleAtlasAdmin } from './atlasAdmin';
import { BridgeSystem } from './bridges';
import { TraderSystem } from './traders'; // economy round (agent E)
import { ExploreSystem } from './explore';
import { NodeStream } from './nodestream';
import { NoteSystem } from './notes';
import { NpcSystem } from './npcs';
import { FactionSystem } from './factions';
import { SocialSystem } from './social';
import { QuestSystem } from './quests';
import { clockMult, giveSurvivalKit, handleFish, handleSleep, handleWake, nightSkipActive, stopFishing, wake, worldEnv } from './survival';
import { isInt, isItemId, itemLabel } from './util';
import { clockPaused, deliverRaidReports, handleLifecycleAdmin, onEnterWorld } from './lifecycle';
import { buildingState, type Building, type World } from './world';
import { handleTalent, handleTalentReset, payMilestones } from './xp';

export interface Session {
  readonly ws: WebSocket;
  /** Account key (lower-case username). */
  readonly key: string;
  /** Username, original casing (identity: owners, towns, market, admin commands). */
  readonly name: string;
  /** What others see: nickname if set, else the username. */
  display: string;
  readonly isAdmin: boolean;
  inWorld: boolean;
  player: Player | null;
  /** Id of the chest whose window this player has open (gets `container` pushes). */
  openChest: string | null;
  msgWindowStart: number;
  msgCount: number;
  lastChatAt: number;
  /** Banners waiting to be shown (one every BANNER_GAP_MS, so they never stack). */
  bannerQ: { kind: BannerKind; text: string; sub?: string }[];
  /** Date.now() before which no further banner is sent. */
  nextBannerAt: number;
}

const SYSTEM_NAME = 'Hệ thống';
const AUTOSAVE_SEC = 60;
const BACKUP_SEC = 600;
const KEEP_BACKUPS = 10;
/** The world opens itself at server start and never closes for an absent admin (user request 2026-12-18). */
export const ALWAYS_ON = true;
const AUTO_CLOSE_MS = 15_000;
const SNAPSHOT_EVERY_TICKS = Math.max(1, Math.round(TICK_HZ / SNAPSHOT_HZ));
const GIVE_MAX_QTY = 9999;
const BANNER_GAP_MS = 3000;
const MAX_DAY = 999;
/** C2S messages refused (error toast) while the player is on a dungeon floor: they are about open-world places. */
const DUNGEON_BLOCKED = new Set([
  'build',
  'demolish',
  'chestOpen',
  'chestPut',
  'chestTake',
  'buildRepair',
  'treasureOpen',
  'drink',
  'itemUpgrade',
  'gearUpgrade',
  'smithCraft',
  'repairItem',
  'npcForge',
  'sleep',
  'fish',
]);
/** C2S messages refused in a room (rooms.ts); everything else checks the map it is on itself. */
const ROOM_BLOCKED = new Set(['drink', 'fish']);
/** C2S messages that wake a sleeping player (survival.ts) and stop fishing. */
const WAKING = new Set(['attack', 'dodge', 'gather', 'skill', 'craft', 'use', 'drink', 'equip', 'unequip', 'treasureOpen', 'buildRepair', 'dungeonEnter', 'npcHelp', 'fixtureRepair', 'smithCraft', 'stationUpgrade', 'repairItem', 'npcForge', 'enter', 'leave', 'stairs', 'furnMove', 'layerUse']);
const STOP_FISHING = new Set([...WAKING, 'select', 'swap', 'sleep']);

export interface GameOptions {
  world: World;
  players: Map<string, Player>;
  /** Saved state of the other systems (missing for new worlds). */
  extras?: WorldExtras;
  /** New worlds: the generated map (home sites, nests). */
  generated?: GeneratedMap;
  cfg: GameConfig;
  accounts: Accounts;
  saveConfig: () => Promise<void>;
  /**
   * AdminCommand resetWorld: replaces this game by a fresh world (index.ts owns the swap). Resolves once the new
   * world runs; rejects with a Vietnamese message when nothing was changed. Missing in tests.
   */
  resetWorld?: (by: string, newMap: boolean) => Promise<void>;
}

export class Game {
  readonly world: World;
  readonly players: Map<string, Player>;
  readonly monsters = new Map<string, Monster>();
  readonly sessions = new Map<string, Session>();
  readonly cfg: GameConfig;
  readonly accounts: Accounts;
  readonly mobs: MonsterSystem;
  /** Units summoned by players (minions.ts). */
  readonly minions: MinionSystem;
  readonly towns: TownSystem;
  /** Parties (rework phase 8, party.ts). */
  readonly party: PartySystem;
  readonly market: Market;
  readonly blood: BloodMoon;
  readonly boss: BossSystem;
  readonly houses: HouseSystem;
  readonly sites: SiteManager;
  /** Monster lairs (atlas 2026-12-18, lairs.ts): status, claims, entering; replaces the nests. */
  readonly lairs: LairSystem;
  readonly story: StorySystem;
  readonly beats: DayBeats;
  readonly treasures: TreasureSystem;
  readonly trades: TradeSystem;
  readonly dungeons: DungeonSystem;
  /** Insides of houses and site buildings (rooms.ts, interiors 2026-12-23). */
  readonly rooms: RoomSystem;
  readonly projectiles: ProjectileSystem;
  /** Weather of the open world (survival 2026-12-18, weather.ts): isRaining(), isHeavyRain(). */
  readonly weather: WeatherSystem;
  // Atlas 2026-12-18 (agent N): map fog and discovery, node streaming, NPCs, side quests, lore notes, bridges.
  readonly explore: ExploreSystem;
  /** World layers, links between them, moving players (layers.ts). */
  readonly layers: LayerSystem;
  readonly nodeStream: NodeStream;
  readonly npcs: NpcSystem;
  readonly factions: FactionSystem; // reputation with the civilizations
  readonly social: SocialSystem; // relationships with NPCs (rework phase 7)
  readonly quests: QuestSystem;
  readonly notes: NoteSystem;
  readonly bridges: BridgeSystem;
  /** World events (agent W 2026-12-18, events.ts). */
  readonly events: EventSystem;
  /** Tension between the civilizations, caravans, border skirmishes, guests (diplomacy.ts). */
  readonly diplomacy: DiplomacySystem;
  /** Patrons, blessings, trials, seals (gods.ts). */
  readonly gods: GodSystem;
  readonly traders: TraderSystem; // economy round (agent E): NPC trader stock
  /** Zone hazards (rework phase 5, hazards.ts). */
  readonly hazards: HazardSystem;
  /** Regional bosses (rework phase 5, zoneBosses.ts). */
  readonly zoneBosses: ZoneBossSystem;
  open = false;
  private readonly saveConfig: () => Promise<void>;
  private readonly resetHook?: (by: string, newMap: boolean) => Promise<void>;
  private timers: NodeJS.Timeout[] = [];
  private lastStep = performance.now();
  private tickCount = 0;
  private autosaveAcc = 0;
  private backupAcc = 0;
  private adminGoneSince: number | null = null;

  constructor(opts: GameOptions) {
    this.world = opts.world;
    this.players = opts.players;
    this.cfg = opts.cfg;
    this.saveConfig = opts.saveConfig;
    this.resetHook = opts.resetWorld;
    this.accounts = opts.accounts;
    this.mobs = new MonsterSystem(this);
    this.minions = new MinionSystem(this);
    this.towns = new TownSystem(this);
    this.party = new PartySystem(this);
    this.market = new Market(this);
    this.blood = new BloodMoon(this);
    this.boss = new BossSystem(this);
    this.houses = new HouseSystem(this);
    this.sites = new SiteManager();
    this.lairs = new LairSystem(this);
    this.story = new StorySystem(this);
    this.beats = new DayBeats(this);
    this.treasures = new TreasureSystem(this);
    this.trades = new TradeSystem(this);
    this.dungeons = new DungeonSystem(this);
    this.rooms = new RoomSystem(this);
    this.projectiles = new ProjectileSystem(this);
    this.weather = new WeatherSystem(this);
    this.layers = new LayerSystem(this);
    this.explore = new ExploreSystem(this);
    this.nodeStream = new NodeStream(this);
    this.npcs = new NpcSystem(this);
    this.social = new SocialSystem(this);
    this.factions = new FactionSystem(this);
    this.quests = new QuestSystem(this);
    this.notes = new NoteSystem(this);
    this.bridges = new BridgeSystem(this);
    this.events = new EventSystem(this); // agent W
    this.traders = new TraderSystem(this); // economy round (agent E)
    this.diplomacy = new DiplomacySystem(this);
    this.gods = new GodSystem(this);
    this.hazards = new HazardSystem(this);
    this.zoneBosses = new ZoneBossSystem(this);
    const ex = opts.extras ?? {};
    const loadPart = (name: string, fn: () => void): void => {
      try {
        fn();
      } catch (err) {
        logError(`Could not load saved ${name}, starting empty:`, err);
      }
    };
    loadPart('towns', () => this.towns.load(ex.towns));
    loadPart('market', () => this.market.load(ex.market));
    loadPart('boss', () => this.boss.load(ex.boss));
    loadPart('blood moon', () => this.blood.load(ex.bloodMoon));
    loadPart('home sites', () => this.sites.load(ex.sites));
    loadPart('lairs', () => this.lairs.load((ex as { lairs?: unknown }).lairs));
    loadPart('treasures', () => this.treasures.load(ex.treasures));
    loadPart('bridges', () => this.bridges.load(ex.bridges)); // atlas (agent N)
    loadPart('quests', () => this.quests.load(ex.quests)); // atlas (agent N)
    loadPart('traders', () => this.traders.load(ex.traders)); // economy round (agent E)
    loadPart('settlement NPCs', () => this.npcs.ai.load(ex.npcs));
    loadPart('diplomacy', () => this.diplomacy.load(ex.diplomacy));
    loadPart('gods', () => this.gods.load(ex.gods));
    this.boss.setup();
    if (opts.generated) {
      this.sites.init(opts.generated.sites);
      clearLair(this.world);
    }
    loadPart('treasure placement', () => this.treasures.setup());
    loadPart('furniture', () => recoverLost(this.world, this.players));
  }

  /** Real seconds of one full day + night. */
  get cycleSeconds(): number {
    return this.cfg.daySeconds + this.cfg.nightSeconds;
  }

  get dayFraction(): number {
    return this.cfg.daySeconds / (this.cfg.daySeconds + this.cfg.nightSeconds);
  }

  get adminOnline(): boolean {
    for (const s of this.sessions.values()) if (s.isAdmin) return true;
    return false;
  }

  /**
   * Players currently in the open world (connected, in the world, not on a dungeon floor or in a building). Every open-world
   * system (monster spawns and AI, nests, boss, hunters, entity checks) uses this list, so the others never meet them.
   */
  worldPlayers(): Player[] {
    const list: Player[] = [];
    for (const s of this.sessions.values()) if (s.inWorld && s.player && !s.player.dungeon) list.push(s.player);
    return list;
  }

  /** Every connected in-world player, dungeon floors included (vitals). */
  allPlayers(): Player[] {
    const list: Player[] = [];
    for (const s of this.sessions.values()) if (s.inWorld && s.player) list.push(s.player);
    return list;
  }

  /** The account is outdoors or in a building right now (not offline, not in a dungeon): it guards its house (houses.defended). */
  present(key: string): boolean {
    const s = this.sessions.get(key);
    return !!s && s.inWorld && !!s.player && !onDungeonFloor(this, s.player);
  }

  /** The map a player moves on: their dungeon floor, or the open world. */
  mapOf(p: Player): PlayerMap {
    return (p.dungeon && this.dungeons.floorMapOf(p)) || this.world;
  }

  /** Connected session of an account key (lower-case username), if online. */
  sessionOf(key: string): Session | undefined {
    return this.sessions.get(key);
  }

  start(): void {
    this.lastStep = performance.now();
    this.timers.push(setInterval(() => this.safeStep(), 1000 / TICK_HZ));
    this.timers.push(setInterval(() => this.checkAutoClose(), 1000));
  }

  stop(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
  }

  // ---------------------------------------------------------------- Sending

  send(s: Session, msg: S2C): void {
    if (s.ws.readyState === 1) s.ws.send(JSON.stringify(msg));
  }

  broadcastAll(msg: S2C): void {
    const data = JSON.stringify(msg);
    for (const s of this.sessions.values()) if (s.ws.readyState === 1) s.ws.send(data);
  }

  /**
   * Open-world state (nodes, buildings, landmarks) to everyone in the open world. Players on a dungeon floor are
   * skipped: they get a fresh `welcome` with the whole open world when they come back.
   */
  broadcastWorld(msg: S2C): void {
    // Atlas node streaming (nodestream.ts): node events only to sessions that have the node's chunk.
    // Things that stand somewhere go only to the players of that layer (layers.ts reaches).
    if (msg.t === 'node' || msg.t === 'nodeGone') return this.nodeStream.broadcast(msg);
    const data = JSON.stringify(msg);
    for (const s of this.sessions.values()) if (s.inWorld && s.player && !s.player.dungeon && s.ws.readyState === 1 && this.layers.reaches(s.player, msg)) s.ws.send(data);
  }

  /** To in-world players within VIEW_RANGE of (x, y) in `zone` (undefined = the open world; see zoneOf). */
  sendNear(x: number, y: number, msg: S2C, zone?: string): void {
    let data: string | null = null;
    for (const s of this.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || s.ws.readyState !== 1) continue;
      if (zoneOf(p) !== zone) continue;
      if (Math.hypot(p.x - x, p.y - y) > VIEW_RANGE) continue;
      data ??= JSON.stringify(msg);
      s.ws.send(data);
    }
  }

  /** To the online sessions of these account keys. */
  sendToKeys(keys: Iterable<string>, msg: S2C): void {
    let data: string | null = null;
    for (const key of keys) {
      const s = this.sessions.get(key);
      if (!s || s.ws.readyState !== 1) continue;
      data ??= JSON.stringify(msg);
      s.ws.send(data);
    }
  }

  toast(s: Session, text: string, level: 'info' | 'error' = 'info'): void {
    this.send(s, { t: 'toast', text, level });
  }

  /** Big center-screen banner. Queued per session so banners never stack (BANNER_GAP_MS apart). */
  banner(s: Session, kind: BannerKind, text: string, sub?: string): void {
    s.bannerQ.push({ kind, text, ...(sub ? { sub } : {}) });
    this.flushBanners(s);
  }

  /** Banner to everyone in the world. */
  bannerAll(kind: BannerKind, text: string, sub?: string): void {
    for (const s of this.sessions.values()) if (s.inWorld) this.banner(s, kind, text, sub);
  }

  private flushBanners(s: Session): void {
    const now = Date.now();
    if (!s.bannerQ.length || now < s.nextBannerAt) return;
    const b = s.bannerQ.shift()!;
    s.nextBannerAt = now + BANNER_GAP_MS;
    this.send(s, { t: 'banner', ...b });
  }

  /** System chat line to everyone connected ('all' when no channel is given). */
  systemChat(text: string, channel?: ChatChannel): void {
    this.broadcastAll({ t: 'chat', from: SYSTEM_NAME, text, system: true, ...(channel ? { channel } : {}) });
  }

  /** Building state as sent to `p` (houses: the owner's town, breached, people inside, whether `p` may come in). */
  bState(b: Building, p?: Player | null): BuildingState {
    const st = buildingState(b, b.type === 'core' ? this.towns.townIdOf(b.ownerKey) : null);
    // Who may use it (share.ts): the owner sees the sharing, others only their own answer; the fund only those who may use it.
    const own = b.ownerKey === p?.key;
    const use = !!p && usableBy(this, b, p);
    const share = own ? shareView(this, b) : undefined;
    if (share) st.share = share;
    if (use && !own) st.use = true;
    if (use && b.fund) st.fund = b.fund;
    if (b.type !== 'core') return st;
    if (isBreached(b)) st.breached = true;
    const inside = this.rooms.peopleIn(b).length;
    if (inside) st.inside = inside;
    if (p && (p.isAdmin || sharedWith(this, b, p.key, 'visit'))) st.open = true;
    return st;
  }

  /** To everybody who sees building `b`: the people in its room, or everybody outdoors. */
  sendToViewers(b: Building, msg: S2C): void {
    if (!b.room) return this.broadcastWorld(msg);
    for (const s of this.sessions.values()) if (s.inWorld && s.player?.dungeon?.id === b.room) this.send(s, msg);
  }

  broadcastBuilding(b: Building): void {
    // One text per kind of receiver: the owner, who may use it, everybody else (a house: per receiver, it says who may come in).
    const texts = new Map<string, string>();
    for (const s of this.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p || p.dungeon?.id !== b.room || s.ws.readyState !== 1) continue;
      if (!b.room && !this.layers.sees(p, b)) continue;
      const kind = b.type === 'core' ? s.key : p.key === b.ownerKey ? 'own' : usableBy(this, b, p) ? 'use' : 'no';
      let text = texts.get(kind);
      if (!text) texts.set(kind, (text = JSON.stringify({ t: 'building', b: this.bState(b, p) } satisfies S2C)));
      s.ws.send(text);
    }
  }

  selfStateFor(p: Player): SelfState {
    const st = selfState(p, {
      coreId: this.world.coreOf(p.key)?.id ?? null,
      townId: this.towns.townIdOf(p.key),
      goalProgress: this.story.progress(p),
      now: this.world.simTime,
      alerts: alertsFor(this, p),
      built: builtCount(this, p.key),
    });
    const stored = this.storedTools(p.key);
    if (stored.length) st.stored = stored;
    Object.assign(st, skillSelfState(p, this.world.simTime));
    const units = this.minions.view(p);
    if (units) st.minions = units;
    st.quests = this.quests.summary(p); // atlas (agent N)
    const workshop = this.social.workshopView(p);
    if (workshop) st.workshop = workshop;
    return st;
  }

  /** Tools / weapons (craftOnce items) in the own house storage of an account: SelfState.stored. */
  storedTools(key: string): ItemId[] {
    return craftOnceItems(this.world.coreOf(key)?.slots);
  }

  private statusFor(s: Session): S2C {
    return {
      t: 'status',
      username: s.name,
      isAdmin: s.isAdmin,
      open: this.open,
      adminOnline: this.adminOnline,
      online: this.sessions.size,
      ...(s.isAdmin ? { autoClose: this.cfg.autoClose } : {}),
    };
  }

  broadcastStatus(): void {
    for (const s of this.sessions.values()) this.send(s, this.statusFor(s));
  }

  timeState(): TimeState {
    return {
      day: this.world.day,
      t: Math.round(this.world.t * 1e5) / 1e5,
      bloodMoon: this.blood.isBloodDay(this.world.day),
      weather: this.weather.kind,
      coastWeather: this.weather.coastKind,
      weatherLeft: Math.max(0, Math.round(this.weather.left)),
      env: Math.round(worldEnv(this) * 10) / 10,
      ...(nightSkipActive(this) ? { fastNight: true } : {}),
    };
  }

  // ---------------------------------------------------------------- Connections

  connect(ws: WebSocket, account: Account): Session {
    const key = account.username.toLowerCase();
    const old = this.sessions.get(key);
    if (old) {
      this.sessions.delete(key);
      old.inWorld = false;
      old.openChest = null;
      this.trades.onLeave(key);
      this.send(old, { t: 'kicked', reason: 'Tài khoản đã đăng nhập ở nơi khác' });
      closeSocket(old.ws, CloseCode.Replaced, 'replaced');
    }
    const s: Session = {
      ws,
      key,
      name: account.username,
      display: displayName(account),
      isAdmin: account.isAdmin,
      inWorld: false,
      player: null,
      openChest: null,
      msgWindowStart: 0,
      msgCount: 0,
      lastChatAt: 0,
      bannerQ: [],
      nextBannerAt: 0,
    };
    this.sessions.set(key, s);
    if (s.isAdmin) this.adminGoneSince = null;
    log(`${s.name}${s.isAdmin ? ' (admin)' : ''} ${old ? 'reconnected (replaced old tab)' : 'connected'} - ${this.sessions.size} online`);
    this.broadcastStatus();
    if (this.open) this.enterWorld(s);
    if (!old) this.systemChat(`${s.display} đã vào game`);
    return s;
  }

  disconnect(s: Session): void {
    if (this.sessions.get(s.key) !== s) return; // already replaced or kicked
    this.sessions.delete(s.key);
    if (s.player) this.gods.onLeaveGame(s.player);
    if (s.player) this.dungeons.onLeaveGame(s.player);
    if (s.player) cancelJob(this, s.player); // materials back; the job never runs on without its smith
    s.inWorld = false;
    s.openChest = null;
    this.trades.onLeave(s.key);
    this.party.onDisconnect(s.key);
    log(`${s.name} left - ${this.sessions.size} online`);
    this.broadcastStatus();
    this.systemChat(`${s.display} đã rời game`);
  }

  private kick(target: Session, reason: string): void {
    this.send(target, { t: 'kicked', reason });
    closeSocket(target.ws, CloseCode.Kicked, 'kicked');
    this.disconnect(target);
  }

  /** Closes every socket (server shutdown). */
  closeAll(): void {
    for (const s of this.sessions.values()) closeSocket(s.ws, 1001, 'server shutting down');
    this.sessions.clear();
  }

  /** The player of a session, created (new character) if this account has none yet. */
  getOrCreatePlayer(s: Session): Player {
    let p = this.players.get(s.key);
    if (!p) {
      const spot = worldSpawnPoint(this.world);
      p = createPlayer(s.key, s.name, spot.x, spot.y);
      this.players.set(s.key, p);
      log(`New player ${s.name}`);
    }
    p.name = s.name;
    p.display = s.display;
    p.isAdmin = s.isAdmin;
    return p;
  }

  /** Public for the permadeath restart (lifecycle.ts). */
  enterWorld(s: Session): void {
    const p = this.getOrCreatePlayer(s);
    // Reconnecting (or replacing an old tab) while on a dungeon floor: back out at the gate first.
    this.gods.onLeaveGame(p);
    if (p.dungeon) this.dungeons.onLeaveGame(p);
    cancelJob(this, p); // a job left over from a replaced tab
    let newHouse = false;
    try {
      newHouse = this.houses.ensureHouse(p);
    } catch (err) {
      logError(`Could not give ${p.name} a house:`, err);
    }
    ensureValidPosition(this.world, p, moverOf(p)); // a boat keeps them on water, their level on a gate
    p.danger = false;
    p.hunterAcc = 0;
    p.huntersSent = 0;
    p.stalkOut = false;
    p.stalkAcc = 0;
    p.stalkSent = 0;
    // Free axe and pickaxe, once per character (trees and rocks need tools): before the welcome, so it shows them.
    const kit = giveStarterTools(p, this.storedTools(p.key));
    s.player = p;
    s.inWorld = true;
    s.openChest = null;
    protectOnEnter(this, p);
    this.sendWelcome(s, p);
    payMilestones(this, p); // milestones.ts: rewards not paid yet (old characters, a bag that was full)
    onEnterWorld(this, s, p); // lifecycle.ts (agent T): pending raid reports, the death screen, birth day
    this.party.onEnter(s.key);
    if (newHouse) {
      this.banner(s, 'info', '🏠 NHÀ CỦA BẠN', 'Bấm [[interact]] ở cửa để vào: bên trong có giường và kho. Thu gỗ, đá, đặt bàn chế tạo trong nhà, rồi xây tường bên ngoài trước khi trời tối.');
      const biome = this.world.coreOf(p.key)?.biome;
      if (biome) this.toast(s, `Vùng nhà bạn: ${BIOMES[biome].icon} ${BIOMES[biome].name} (${BIOMES[biome].desc})`);
    }
    if (kit.given.length) {
      this.toast(s, `🎁 Được phát miễn phí ${itemList(kit.given)}: tay không không chặt cây, đập đá được`);
      log(`${p.name} got the starter tools: ${kit.given.join(', ')}`);
    }
    if (kit.full) this.toast(s, `Túi đồ đầy: dọn một ô rồi vào lại để nhận ${itemList(STARTER_TOOLS)} miễn phí`, 'error');
    // Survival starter kit (bottles, water, berries) and the first journal page, once per character.
    if (giveSurvivalKit(this, p) === 'full') this.toast(s, 'Túi đồ đầy: dọn 3 ô rồi vào lại để nhận bình nước và đồ ăn khởi đầu', 'error');
    this.story.check(p);
  }

  /**
   * Sends the `welcome` of the map the player is on now: a room (with `interior`, its furniture as buildings, its NPCs), a dungeon
   * floor (with `dungeon`), or the open world. Used on entering the world and on every map switch (dungeons.ts, rooms.ts, respawn).
   */
  sendWelcome(s: Session, p: Player): void {
    p.lastPosAt = performance.now();
    const base = {
      t: 'welcome' as const,
      you: p.id,
      dayFraction: this.dayFraction,
      cycleSeconds: this.cycleSeconds,
      time: this.timeState(),
      x: p.x,
      y: p.y,
      me: this.selfStateFor(p),
      town: this.towns.infoFor(p.key),
    };
    const room = this.rooms.roomOf(p);
    if (room) {
      this.send(s, {
        ...base,
        w: room.map.w,
        h: room.map.h,
        terrain: room.map.terrainString,
        nodes: [],
        buildings: this.rooms.furniture(room.id).map((b) => this.bState(b, p)),
        landmarks: [],
        npcs: this.npcs.views(p),
        interior: this.rooms.view(room, p),
      });
      this.npcs.resetSession(s, p);
      this.social.sendFull(s, p);
    this.factions.sendFull(s, p);
    this.diplomacy.sendTo(s);
    this.gods.sendFull(s, p);
      sendHouse(this, s, p);
      this.party.sendTo(s, p);
      return;
    }
    const floor = p.dungeon ? this.dungeons.welcomeFloor(p) : null;
    if (floor) {
      this.send(s, { ...base, w: floor.w, h: floor.h, terrain: floor.terrain, nodes: [], buildings: [], landmarks: [], dungeon: floor.view });
      this.social.sendFull(s, p);
    this.factions.sendFull(s, p);
    this.diplomacy.sendTo(s);
    this.gods.sendFull(s, p);
      sendHouse(this, s, p);
      this.party.sendTo(s, p);
      return;
    }
    const layer = this.layers.of(p);
    const here = (o: { x: number; y: number }) => this.layers.sees(p, o);
    this.send(s, {
      ...base,
      w: this.world.w,
      h: this.world.h,
      terrain: layer ? this.world.layerTerrain(layer) : this.world.terrainString,
      ...this.nodeStream.welcome(s, p.x, p.y), // atlas: nodes + chunks around the player (agent N)
      buildings: [...this.world.buildings.values()].filter((b) => !b.room && here(b)).map((b) => this.bState(b, p)),
      landmarks: [this.boss.landmark(), ...this.lairs.dungeonGateLandmarks(p), ...this.dungeons.landmarks(), ...this.events.landmarks(), ...this.diplomacy.landmarks()].filter(here),
      ...this.explore.welcomeFields(s, p), // atlas fields (agent N)
    });
    this.npcs.resetSession(s, p);
    this.npcs.ai.sendFixtures(s, p); // living NPCs 2026-12-21
    this.social.sendFull(s, p);
    this.factions.sendFull(s, p);
    this.diplomacy.sendTo(s);
    this.gods.sendFull(s, p);
    sendHouse(this, s, p);
    this.party.sendTo(s, p);
  }

  // ---------------------------------------------------------------- Open / close

  openWorld(by: string): void {
    if (this.open) return;
    this.open = true;
    this.lastStep = performance.now();
    this.adminGoneSince = null;
    log(`World OPENED by ${by} (day ${this.world.day})`);
    this.boss.onOpen();
    this.broadcastStatus();
    for (const s of this.sessions.values()) this.enterWorld(s);
    this.systemChat('Thế giới đã mở');
  }

  async closeWorld(by: string): Promise<boolean> {
    if (!this.open) return true;
    this.trades.closeAll();
    // Everyone comes back out of the dungeons (at their gate) and every dungeon and gate ends: they are never saved.
    this.gods.closeAll();
    this.dungeons.closeAll();
    for (const p of this.players.values()) cancelJob(this, p);
    this.open = false;
    for (const s of this.sessions.values()) {
      s.inWorld = false;
      s.openChest = null;
    }
    log(`World CLOSED by ${by}`);
    this.broadcastStatus();
    this.systemChat('Thế giới đã đóng');
    return this.save(true, 'close');
  }

  private checkAutoClose(): void {
    // Since 2026-12-18 the world is always on (opened at server start); autoClose is ignored.
    if (ALWAYS_ON || !this.open || !this.cfg.autoClose || this.adminOnline) {
      this.adminGoneSince = null;
      return;
    }
    const now = Date.now();
    if (this.adminGoneSince === null) this.adminGoneSince = now;
    else if (now - this.adminGoneSince >= AUTO_CLOSE_MS) {
      this.adminGoneSince = null;
      void this.closeWorld('autoClose (admin offline 15 s)');
    }
  }

  // ---------------------------------------------------------------- Messages

  handleMessage(s: Session, m: Record<string, unknown>): void {
    switch (m.t) {
      case 'ping':
        this.send(s, { t: 'pong', n: typeof m.n === 'number' && Number.isFinite(m.n) ? m.n : 0 });
        return;
      case 'chat':
        handleChat(this, s, m);
        return;
      case 'admin':
        this.handleAdmin(s, m);
        return;
    }
    const p = s.player;
    if (!this.open || !s.inWorld || !p) return;
    if (p.dungeon && typeof m.t === 'string') {
      const inRoom = !onDungeonFloor(this, p);
      if ((inRoom ? ROOM_BLOCKED : DUNGEON_BLOCKED).has(m.t)) {
        this.toast(s, inRoom ? 'Không làm được trong nhà' : 'Không làm được trong hầm ngục', 'error');
        return;
      }
    }
    if (typeof m.t === 'string' && this.gods.trials.of(p)) {
      if (m.t === 'leave' || m.t === 'dungeonLeave') {
        this.gods.trials.leave(s, p);
        return;
      }
      if (!TRIAL_ALLOWED.has(m.t)) {
        if (m.t !== 'gather') this.toast(s, 'Không làm được trong thử thách', 'error');
        return;
      }
    }
    if (p.guard && ENDS_PROTECTION.has(m.t as string)) endProtection(p); // protected time ends when they act
    // Survival: acting wakes a sleeper; acting or switching items stops fishing.
    if (typeof m.t === 'string') {
      if (WAKING.has(m.t) && m.t !== 'treasureOpen') this.treasures.interrupt(p);
      if (p.surv.sleeping && WAKING.has(m.t)) wake(this, p, 'Bạn đã thức dậy');
      if (p.surv.fishing && STOP_FISHING.has(m.t)) stopFishing(this, p);
    }
    switch (m.t) {
      case 'pos':
        return handlePos(this, s, p, m);
      // Action combat (action.ts, gather.ts)
      case 'attack':
        return handleAttack(this, s, p, m);
      case 'charge':
        return handleCharge(this, p, m);
      case 'dodge':
        return handleDodge(this, s, p, m);
      case 'guard':
        return handleGuard(this, p, m);
      case 'gather':
        return handleGather(this, s, p, m);
      case 'craft':
        return handleCraft(this, s, p, m);
      case 'itemUpgrade':
        return handleItemUpgrade(this, s, p, m);
      // Gear (trang bị)
      case 'equip':
        return handleEquip(this, s, p, m);
      case 'unequip':
        return handleUnequip(this, s, p, m);
      case 'gearUpgrade':
        return handleGearUpgrade(this, s, p, m);
      // Blacksmithing (smithing.ts, 2026-12-21)
      case 'smithCraft':
        return handleSmithCraft(this, s, p, m);
      case 'stationUpgrade':
        return handleStationUpgrade(this, s, p, m);
      case 'smithCancel':
        return handleSmithCancel(this, p);
      case 'repairItem':
        return handleRepairItem(this, s, p, m);
      case 'npcForge':
        return handleNpcForge(this, s, p, m);
      // Dungeons (hầm ngục)
      case 'dungeonEnter':
        return this.dungeons.handleEnter(s, p, m);
      case 'dungeonDown':
        return this.dungeons.handleDown(s, p);
      case 'dungeonLeave':
        return this.dungeons.handleLeave(s, p);
      // Rooms and the player house (rooms.ts, playerHouse.ts)
      case 'enter':
        return this.rooms.handleEnter(s, p, m);
      case 'leave':
        return this.rooms.handleLeave(s, p);
      case 'stairs':
        return this.rooms.handleStairs(s, p, m);
      case 'furnMove':
        return handleFurnMove(this, s, p, m);
      case 'houseUpgrade':
        return handleHouseUpgrade(this, s, p);
      case 'houseRepair':
        return handleHouseRepair(this, s, p);
      case 'houseAccess':
        return handleHouseAccess(this, s, p, m);
      // Monster lairs (atlas 2026-12-18, lairs.ts)
      case 'lairEnter':
        return this.lairs.handleEnter(s, p, m);
      case 'lairClaim':
        return this.lairs.handleClaim(s, p, m);
      case 'build':
        handleBuild(this, s, p, m);
        return;
      case 'buildRepair':
        return handleBuildRepair(this, s, p, m);
      case 'demolish':
        return handleDemolish(this, s, p, m);
      case 'select':
        return handleSelect(p, m);
      case 'use':
        return handleUse(this, s, p, m);
      case 'drink':
        return handleDrink(this, s, p);
      // Zones (rework phase 5, waystones.ts)
      case 'waystoneAttune':
        return handleWaystoneAttune(this, s, p);
      case 'waystoneTravel':
        return handleWaystoneTravel(this, s, p, m);
      // World layers (layers.ts)
      // Gods (gods.ts, blessings.ts, godTrials.ts)
      case 'godPledge':
        return this.gods.handlePledge(s, p, m);
      case 'godBless':
        return this.gods.handleBless(s, p, m);
      case 'godTrial':
        return this.gods.handleTrial(s, p);
      case 'blessUse':
        return this.gods.bless.handleUse(s, p, m);
      case 'godLegend':
        return this.gods.handleLegend(s, p);
      case 'sealGive':
        return this.gods.handleSealGive(s, p);
      case 'trialAct':
        return this.gods.trials.handleAct(p, m.id);
      case 'layerUse':
        return this.layers.handleUse(s, p, m);
      case 'mapLayer':
        return this.layers.handleMapLayer(s, p, m);
      // Survival 2026-12-18 (survival.ts)
      case 'sleep':
        return handleSleep(this, s, p);
      case 'wake':
        return handleWake(this, p);
      case 'fish':
        return handleFish(this, s, p);
      // Survival structures (structures.ts)
      case 'place':
        return handlePlace(this, s, p, m);
      case 'struct':
        return handleStruct(this, s, p, m);
      case 'swap':
        return handleSwap(p, m);
      case 'discard':
        return handleDiscard(this, s, p, m);
      case 'respawn':
        return handleRespawn(this, s, p);
      // Chests
      case 'chestOpen':
        return handleChestOpen(this, s, p, m);
      case 'chestClose':
        return handleChestClose(s);
      case 'chestPut':
        return handleChestPut(this, s, p, m);
      case 'chestTake':
        return handleChestTake(this, s, p, m);
      // Progression
      case 'treasureOpen':
        return this.treasures.handleOpen(s, p, m);
      case 'talent':
        return handleTalent(this, s, p, m);
      case 'talentReset':
        return handleTalentReset(this, s, p);
      // Active skills (shared/skills.ts)
      case 'skill':
        return handleSkill(this, s, p, m);
      case 'skillBar':
        return handleSkillBar(this, s, p, m);
      case 'skillUpgrade':
        return handleSkillUpgrade(this, s, p, m);
      case 'scrollCraft':
        return handleScrollCraft(this, s, p, m);
      // Awakening round 2026-12-18 (awaken.ts): Class Awakening, the wheels (spin.ts), evolutions
      case 'awaken':
        void handleAwaken(this, s, p, m).catch((err: unknown) => logError('awaken failed:', err));
        return;
      case 'evolve':
        return handleEvolve(this, s, p, m);
      case 'wheelSeen':
        return handleWheelSeen(this, p);
      case 'spin':
        void handleSpin(this, s, p, m.do).catch((err: unknown) => logError('spin failed:', err));
        return;
      case 'awakenOpen':
        return handleAwakenOpen(this, s, p, m.open);
      // Classes, look, attributes, reforge (RPG overhaul 2026-12-18)
      case 'look':
        return handleLook(this, s, p, m);
      case 'attrAdd':
        return handleAttrAdd(this, s, p, m);
      case 'attrReset':
        return handleAttrReset(this, s, p);
      case 'reforge':
        return handleReforge(this, s, p, m);
      // Market
      case 'market':
        return this.market.handleList(s);
      case 'marketPost':
        return this.market.handlePost(s, p, m);
      case 'marketBuy':
        return this.market.handleBuy(s, p, m);
      case 'marketCancel':
        return this.market.handleCancel(s, p, m);
      case 'marketClaim':
        return this.market.handleClaim(s, p, m);
      // NPC shop
      case 'shopBuy':
        return handleShopBuy(this, s, p, m);
      case 'shopSell':
        return handleShopSell(this, s, p, m);
      case 'traderOpen': // economy round (agent E)
        return this.traders.handleOpen(s, p, m);
      // Towns
      case 'townCreate':
        return this.towns.handleCreate(s, p, m);
      case 'townInvite':
        return this.towns.handleInvite(s, p, m);
      case 'townAccept':
        return this.towns.handleAccept(s, p, m);
      case 'townDecline':
        return this.towns.handleDecline(s, p, m);
      case 'townLeave':
        return this.towns.handleLeave(s, p);
      case 'townKick':
        return this.towns.handleKick(s, p, m);
      // Parties, sharing a building, building together (rework phase 8)
      case 'partyInvite':
        return this.party.handleInvite(s, p, m);
      case 'partyAnswer':
        return this.party.handleAnswer(s, p, m);
      case 'partyLeave':
        return this.party.handleLeave(s, p);
      case 'partyKick':
        return this.party.handleKick(s, p, m);
      case 'partyLead':
        return this.party.handleLead(s, p, m);
      case 'partyLoot':
        return this.party.handleLoot(s, p, m);
      case 'partyQuest':
        return this.party.handleQuest(s, p, m);
      case 'buildingShare':
        return handleBuildingShare(this, s, p, m);
      case 'fundGive':
        return handleFundGive(this, s, p, m);
      // Player list and direct trade
      case 'players':
        return this.trades.handlePlayers(s, p);
      case 'tradeInvite':
        return this.trades.handleInvite(s, p, m);
      case 'tradeAccept':
        return this.trades.handleAccept(s, p, m);
      case 'tradeDecline':
        return this.trades.handleDecline(s, p, m);
      case 'tradeOffer':
        return this.trades.handleOffer(s, p, m);
      case 'tradeReady':
        return this.trades.handleReady(s, p, m);
      case 'tradeCancel':
        return this.trades.handleCancel(s, p);
      // Atlas 2026-12-18 (agent N): NPCs, side quests, bridges, lore notes
      case 'npcTalk':
        return this.npcs.handleTalk(s, p, m);
      case 'npcService':
        return this.npcs.handleService(s, p, m);
      case 'npcHelp': // living NPCs 2026-12-21 (npcAi.ts)
        return this.handleNpcHelp(s, p, m);
      case 'npcTribute':
        return this.factions.handleTribute(s, p, m);
      // Relationships (rework phase 7, social.ts)
      case 'npcTopic':
        return this.social.handleTopic(s, p, m);
      case 'npcGift':
        return this.social.handleGift(s, p, m);
      case 'npcCourt':
        return this.social.handleCourt(s, p, m);
      case 'npcFavor':
        return this.social.handleFavor(s, p, m);
      case 'npcDate':
        return this.social.handleDate(s, p, m);
      case 'npcDateAnswer':
        return this.social.handleDateAnswer(s, p, m);
      case 'npcFerry':
        return this.social.handleFerry(s, p, m);
      case 'fixtureRepair':
        return this.npcs.ai.handleRepair(s, p, m);
      case 'questAccept':
        return this.quests.handleAccept(s, p, m);
      case 'questAbandon':
        return this.quests.handleAbandon(s, p, m);
      case 'questTurnIn':
        return this.quests.handleTurnIn(s, p, m);
      case 'bridgeRepair':
        return this.bridges.handleRepair(s, p, m);
      case 'noteRead':
        return this.notes.handleRead(s, p, m);
    }
  }

  private handleAdmin(s: Session, m: Record<string, unknown>): void {
    if (!s.isAdmin) {
      this.toast(s, 'Bạn không có quyền quản trị', 'error');
      return;
    }
    if (handleProgressionAdmin(this, s, m)) return;
    if (this.gods.handleAdmin(s, m)) return;
    if (handleLifecycleAdmin(this, s, m)) return; // registration modes, invites, approvals (agent T)
    if (handleAtlasAdmin(this, s, m)) return; // revealMap, teleport (agent N)
    switch (m.cmd) {
      case 'open':
        this.openWorld(s.name);
        return;
      case 'close':
        void this.closeWorld(s.name);
        return;
      case 'save':
        void this.save(true, `admin ${s.name}`).then((ok) =>
          this.toast(s, ok ? 'Đã lưu thế giới' : 'Lưu thất bại, xem log máy chủ', ok ? 'info' : 'error'),
        );
        return;
      case 'kick': {
        const name = typeof m.name === 'string' ? m.name.trim() : '';
        const target = this.sessions.get(name.toLowerCase());
        if (!target) {
          this.toast(s, `Không tìm thấy người chơi đang online: ${name}`, 'error');
          return;
        }
        if (target === s) {
          this.toast(s, 'Không thể tự kick chính mình', 'error');
          return;
        }
        log(`${target.name} kicked by ${s.name}`);
        this.kick(target, 'Bạn đã bị quản trị viên mời ra khỏi game');
        this.toast(s, `Đã kick ${target.name}`);
        return;
      }
      case 'autoClose': {
        if (typeof m.value !== 'boolean') return;
        if (ALWAYS_ON) {
          this.toast(s, 'Thế giới luôn mở, không còn tự đóng khi admin rời', 'info');
          return;
        }
        this.cfg.autoClose = m.value;
        this.adminGoneSince = null;
        this.saveConfig().catch((err) => logError('Saving config.json failed:', err));
        log(`autoClose ${m.value ? 'enabled' : 'disabled'} by ${s.name}`);
        this.broadcastStatus();
        this.toast(s, m.value ? 'Tự động đóng thế giới khi admin rời: BẬT' : 'Tự động đóng thế giới khi admin rời: TẮT');
        return;
      }
      case 'setTime': {
        const w = this.world;
        if (m.value === 'day') {
          if (isNight(w.t, this.dayFraction)) {
            const prevDay = w.day;
            w.day++;
            w.t = 0;
            this.onDawn(prevDay);
          } else w.t = 0;
          this.toast(s, 'Đã chuyển sang ban ngày');
        } else if (m.value === 'night') {
          w.t = this.dayFraction;
          this.toast(s, 'Đã chuyển sang ban đêm');
        } else return;
        log(`Time set to ${m.value} by ${s.name} (day ${w.day})`);
        if (this.open) this.sendSnapshots();
        return;
      }
      case 'bloodMoon': {
        if (!this.open) {
          this.toast(s, 'Thế giới chưa mở', 'error');
          return;
        }
        this.blood.forceTonight();
        log(`Blood Moon forced by ${s.name} (day ${this.world.day})`);
        this.toast(s, 'Đã kích hoạt Đêm trăng máu tối nay');
        this.sendSnapshots();
        return;
      }
      case 'resetWorld': {
        if (m.confirm !== RESET_WORLD_CONFIRM || typeof m.newMap !== 'boolean') {
          this.toast(s, `Gõ đúng ${RESET_WORLD_CONFIRM} để xác nhận reset thế giới`, 'error');
          return;
        }
        if (!this.resetHook) {
          this.toast(s, 'Máy chủ này không hỗ trợ reset thế giới', 'error');
          return;
        }
        log(`World reset requested by ${s.name} (${m.newMap ? 'new map' : 'same map'})`);
        this.resetHook(s.display, m.newMap).catch((err: unknown) => {
          logError('World reset failed:', err);
          if (this.sessions.get(s.key) === s) this.toast(s, `Reset thất bại: ${err instanceof Error ? err.message : String(err)}`, 'error');
        });
        return;
      }
      case 'setDay': {
        if (!isInt(m.day) || m.day < 1 || m.day > MAX_DAY) {
          this.toast(s, `Ngày phải từ 1 đến ${MAX_DAY}`, 'error');
          return;
        }
        this.world.day = m.day;
        this.beats.resetDay();
        this.blood.resetDay();
        log(`Day set to ${m.day} by ${s.name}`);
        this.toast(s, `Đã đặt ngày ${m.day}`);
        if (this.open) this.sendSnapshots();
        return;
      }
      case 'spawn': {
        // Testing aid (bestiary): one monster of any kind in the open world, by the admin when x / y are missing.
        const kind = m.kind as MonsterKind;
        const me = s.player;
        if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(MONSTERS, kind)) {
          this.toast(s, `Không có loại quái: ${String(kind)}`, 'error');
          return;
        }
        if (m.level !== undefined && (!isInt(m.level) || m.level < 1 || m.level > MAX_LEVEL)) {
          this.toast(s, `Cấp phải từ 1 đến ${MAX_LEVEL}`, 'error');
          return;
        }
        const hasXY = typeof m.x === 'number' && typeof m.y === 'number' && Number.isFinite(m.x) && Number.isFinite(m.y);
        if (!hasXY && (!me || me.dungeon)) {
          this.toast(s, 'Cần tọa độ, hoặc đứng ngoài trời', 'error');
          return;
        }
        const cx = hasXY ? Math.max(1, Math.min(this.world.w - 1, m.x as number)) : me!.x;
        const cy = hasXY ? Math.max(1, Math.min(this.world.h - 1, m.y as number)) : me!.y;
        const spot = findFreeSpot(this.world, cx + (hasXY ? 0 : 3), cy, 6, 0.6, true);
        if (!spot) {
          this.toast(s, 'Không có chỗ trống', 'error');
          return;
        }
        const mon = this.mobs.add(kind, spot.x, spot.y, { noTier: true, ...(m.level !== undefined ? { level: m.level as number } : {}) });
        log(`Admin ${s.name} spawned ${kind} at ${Math.round(spot.x)},${Math.round(spot.y)} (level ${mon.lv})`);
        this.toast(s, `Đã gọi ${MONSTERS[kind].name} (cấp ${mon.lv})`);
        return;
      }
      case 'setLevel': {
        const name = typeof m.name === 'string' ? m.name.trim() : '';
        const target = this.sessions.get(name.toLowerCase());
        if (!target) {
          this.toast(s, `Không tìm thấy người chơi đang online: ${name}`, 'error');
          return;
        }
        if (!isInt(m.level) || m.level < 1 || m.level > MAX_LEVEL) {
          this.toast(s, `Cấp phải từ 1 đến ${MAX_LEVEL}`, 'error');
          return;
        }
        const p = target.player ?? this.getOrCreatePlayer(target);
        p.level = m.level;
        p.xp = 0;
        loadSkills(p, p.skills, p.skillBar);
        p.alloc = cleanAlloc(p, p.alloc); // a lower level: attribute points that no longer fit are refunded
        refreshEffects(p);
        if (!p.dead) {
          p.hp = p.eff.maxHp;
          p.hunger = p.eff.maxHunger;
          p.stamina = p.eff.maxStamina;
        }
        log(`Admin ${s.name} set ${target.name} to level ${m.level}`);
        payMilestones(this, p);
        this.toast(s, `Đã đặt ${target.name} lên cấp ${m.level}`);
        return;
      }
      case 'clearLair':
        this.lairs.adminClear(s, m.id);
        return;
      case 'dungeonGate': {
        const p = s.player;
        if (!this.open || !s.inWorld || !p) {
          this.toast(s, 'Thế giới chưa mở', 'error');
          return;
        }
        if (p.dungeon) {
          this.toast(s, 'Hãy ra ngoài trời trước', 'error');
          return;
        }
        const d = this.dungeons.openGate(Math.floor(p.x), Math.floor(p.y), 0);
        log(`Dungeon gate ${d.id} opened by admin ${s.name} at ${d.x},${d.y}`);
        this.toast(s, `Đã mở cổng hầm ngục tại (${d.x}, ${d.y}): đứng gần và bấm [[interact]] để vào`);
        return;
      }
      case 'spawnBoss': {
        if (!this.open) {
          this.toast(s, 'Thế giới chưa mở', 'error');
          return;
        }
        this.boss.forceSpawn();
        log(`World boss (re)spawned by ${s.name}`);
        this.toast(s, 'Đã triệu hồi Hộ vệ cổ đại');
        return;
      }
      case 'give': {
        const name = typeof m.name === 'string' ? m.name.trim() : '';
        const target = this.sessions.get(name.toLowerCase());
        if (!target) {
          this.toast(s, `Không tìm thấy người chơi đang online: ${name}`, 'error');
          return;
        }
        if (!isItemId(m.item)) {
          this.toast(s, 'Vật phẩm không hợp lệ', 'error');
          return;
        }
        if (!isInt(m.qty) || m.qty < 1 || m.qty > GIVE_MAX_QTY) {
          this.toast(s, `Số lượng phải từ 1 đến ${GIVE_MAX_QTY}`, 'error');
          return;
        }
        const p = target.player ?? this.getOrCreatePlayer(target);
        const given = m.qty - addItem(p.inv, m.item, m.qty);
        if (given <= 0) {
          this.toast(s, `Túi đồ của ${target.name} đã đầy`, 'error');
          return;
        }
        const label = itemLabel(m.item, given);
        log(`Admin ${s.name} gave ${given} ${m.item} to ${target.name}`);
        this.toast(s, `Đã tặng ${label} cho ${target.name}${given < m.qty ? ` (túi đầy, ${m.qty - given} không vừa)` : ''}`);
        if (target !== s) this.toast(target, `Quản trị viên đã tặng bạn ${label}`);
        return;
      }
      case 'createAccount': {
        const username = typeof m.username === 'string' ? m.username.trim() : '';
        const password = typeof m.password === 'string' ? m.password : '';
        const nick = typeof m.nick === 'string' ? m.nick : '';
        void this.accounts.createAccount(username, password, nick).then((r) => {
          if (!r.ok) {
            this.toast(s, r.error, 'error');
            return;
          }
          log(`Admin ${s.name} created account ${r.account.username}${r.account.nick ? ` (${r.account.nick})` : ''} - ${this.accounts.count} total`);
          this.toast(s, `Đã tạo tài khoản ${r.account.username}${r.account.nick ? ` — biệt danh "${r.account.nick}"` : ''}`);
        });
        return;
      }
      case 'setNick': {
        const name = typeof m.name === 'string' ? m.name.trim() : '';
        const nick = typeof m.nick === 'string' ? m.nick : '';
        void this.setNick(s, name, nick);
        return;
      }
      case 'setPassword': {
        const name = typeof m.name === 'string' ? m.name.trim() : '';
        const password = typeof m.password === 'string' ? m.password : '';
        void this.accounts.resetPassword(name, password).then((r) => {
          if (!r.ok) {
            this.toast(s, r.error, 'error');
            return;
          }
          log(`Admin ${s.name} reset the password of ${r.account.username}`);
          this.toast(s, `Đã đặt lại mật khẩu cho ${r.account.username}`);
        });
        return;
      }
    }
  }

  /**
   * Sets ('' clears) the nickname of account `name`, on behalf of session `by`
   * (the player themself via "/nick", or the admin). Applies at once to the online session and player.
   */
  async setNick(by: Session, name: string, nickRaw: string): Promise<void> {
    const r = await this.accounts.setNick(name, nickRaw);
    if (!r.ok) {
      this.toast(by, r.error, 'error');
      return;
    }
    const key = r.account.username.toLowerCase();
    const display = displayName(r.account);
    const target = this.sessions.get(key);
    if (target) {
      const before = target.display;
      target.display = display;
      if (target.player) target.player.display = display;
      if (before !== display) this.systemChat(`${before} giờ có biệt danh: ${display}`);
    } else {
      const p = this.players.get(key);
      if (p) p.display = display;
    }
    log(`Nickname of ${r.account.username} set to "${r.account.nick ?? ''}" by ${by.name}`);
    this.toast(by, r.account.nick ? `Biệt danh của ${r.account.username}: ${r.account.nick}` : `Đã xóa biệt danh của ${r.account.username}`);
  }

  // ---------------------------------------------------------------- Simulation

  private safeStep(): void {
    try {
      this.step();
    } catch (err) {
      logError('Tick failed:', err);
    }
  }

  /** The night of `prevDay` just ended. */
  private onDawn(prevDay: number): void {
    log(`Day ${this.world.day} begins`);
    const wasBloodMoon = this.blood.isBloodDay(prevDay);
    this.beats.onDawn(prevDay);
    this.blood.onDawn(prevDay);
    this.story.onDawn(wasBloodMoon);
    this.gods.onDawn();
    deliverRaidReports(this); // lifecycle.ts (agent T): "Báo cáo đêm N"
  }

  /** npcHelp, and the thanks for it (social.ts): only when it really treated someone. */
  private handleNpcHelp(s: Session, p: Player, m: Record<string, unknown>): void {
    if (this.diplomacy.help(s, p, m.id)) return;
    const n = typeof m.id === 'string' ? this.npcs.ai.byId.get(m.id) : undefined;
    const before = n?.hp ?? 0;
    this.npcs.ai.handleHelp(s, p, m);
    if (n && n.hp > before) this.social.onHelp(p, n.id);
  }

  private step(): void {
    const now = performance.now();
    const rawDt = (now - this.lastStep) / 1000;
    this.lastStep = now;
    for (const s of this.sessions.values()) this.flushBanners(s);
    if (!this.open) return;
    // Active world time (lifecycle.ts, agent T): nothing runs while nobody is in the world; no catch-up later.
    if (clockPaused(this)) return;
    const dt = Math.min(Math.max(rawDt, 0), 0.25);
    if (dt <= 0) return;

    const w = this.world;
    w.simTime += dt;
    // Night skip (survival.ts): every open-world player asleep at night = the clock runs SLEEP_TIME_MULT times faster.
    w.t += (dt * clockMult(this)) / this.cycleSeconds;
    while (w.t >= 1) {
      w.t -= 1;
      const prevDay = w.day;
      w.day++;
      this.onDawn(prevDay);
    }

    this.gods.updateVeils();
    this.weather.update(dt);
    updateVitals(this, dt);
    this.hazards.tick(dt);
    this.beats.update(dt);
    this.blood.update();
    this.boss.update();
    this.zoneBosses.update(dt);
    this.minions.update(dt);
    this.mobs.update(dt);
    this.events.update(dt); // agent W: world events
    this.diplomacy.update(dt);
    this.gods.tick(dt);
    this.dungeons.update(dt);
    updateBreaches(this); // raiders inside houses (playerHouse.ts)
    this.lairs.update(dt);
    updateActions(this, dt); // swings, shots, dodges, guards
    this.projectiles.update();
    updateTurrets(this);
    updateStructures(this, dt);
    updateNodeRegrowth(this, dt);
    this.treasures.update(dt);
    this.trades.update();
    updateSmithing(this, dt);
    // Atlas (agent N)
    this.explore.tick(dt);
    this.nodeStream.tick(dt);
    this.npcs.tick(dt);
    this.social.tick(dt);
    this.factions.tick(dt);
    this.traders.tick(dt); // economy round (agent E): restock in active time
    this.quests.tick(dt);
    this.party.tick(dt);

    if (++this.tickCount % SNAPSHOT_EVERY_TICKS === 0) {
      this.sendSnapshots();
      checkChestViewers(this);
    }

    this.autosaveAcc += dt;
    this.backupAcc += dt;
    if (this.backupAcc >= BACKUP_SEC) {
      this.backupAcc = 0;
      this.autosaveAcc = 0;
      void this.save(true, 'autosave');
    } else if (this.autosaveAcc >= AUTOSAVE_SEC) {
      this.autosaveAcc = 0;
      void this.save(false, 'autosave');
    }
  }

  /**
   * Snapshots per map: everybody sees the players and monsters of their own map (open world, dungeon floor, room). Chests, notes
   * and NPCs filter by the map the player is on themselves.
   */
  private sendSnapshots(): void {
    const entries: { s: Session; p: Player; zone: string | undefined; st: ReturnType<typeof publicState> }[] = [];
    for (const s of this.sessions.values()) {
      const p = s.player;
      if (s.inWorld && p && s.ws.readyState === 1) entries.push({ s, p, zone: zoneOf(p), st: publicState(p, this.towns.townOf(p.key)?.name ?? null, this.world.simTime) });
    }
    if (!entries.length) return;
    const now = this.world.simTime;
    const byZone = new Map<string | undefined, { m: Monster; st: ReturnType<typeof monsterState> }[]>();
    const monstersIn = (zone: string | undefined) => {
      let list = byZone.get(zone);
      if (!list) {
        const src = zone === undefined ? this.monsters : this.dungeons.monstersOf(zone);
        list = src ? [...src.values()].map((m) => ({ m, st: monsterState(m, now) })) : [];
        byZone.set(zone, list);
      }
      return list;
    };
    const time = this.timeState();
    for (const e of entries) {
      this.story.check(e.p);
      const players = entries
        .filter((o) => o === e || (o.zone === e.zone && Math.hypot(o.p.x - e.p.x, o.p.y - e.p.y) <= VIEW_RANGE))
        .map((o) => o.st);
      const monsters = monstersIn(e.zone)
        .filter((o) => Math.hypot(o.m.x - e.p.x, o.m.y - e.p.y) <= VIEW_RANGE)
        .map((o) => o.st);
      const treasures = this.treasures.visibleTo(e.p);
      const notes = this.notes.visibleTo(e.p); // atlas (agent N)
      const npcs = this.npcs.ai.liveFor(e.p);
      const minions = this.minions.snapshot(e.zone, e.p.x, e.p.y, VIEW_RANGE);
      this.send(e.s, { t: 'snap', time, players, monsters, me: this.selfStateFor(e.p), ...(treasures.length ? { treasures } : {}), ...(notes.length ? { notes } : {}), ...(npcs.length ? { npcs } : {}), ...(minions.length ? { minions } : {}) });
    }
  }

  // ---------------------------------------------------------------- Persistence

  /** Saves world.json (and a backup if asked). Returns false on failure (already logged). */
  async save(backup: boolean, reason: string): Promise<boolean> {
    try {
      const data = serializeWorld(this);
      await writeFileAtomic(PATHS.world, data);
      let extra = '';
      if (backup) extra = `, backup ${await writeBackup(PATHS.backups, data, KEEP_BACKUPS)}`;
      log(`World saved (${reason}, ${Math.round(data.length / 1024)} KB${extra})`);
      return true;
    } catch (err) {
      logError(`World save failed (${reason}):`, err);
      return false;
    }
  }
}

function closeSocket(ws: WebSocket, code: number, reason: string): void {
  try {
    ws.close(code, reason);
  } catch {
    /* ignore */
  }
  // Don't wait forever for a close handshake from a dead client.
  setTimeout(() => {
    if (ws.readyState !== 3) ws.terminate();
  }, 3000).unref();
}
