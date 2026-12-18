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
  INNATE_BONUS,
  INTERACT_RANGE,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  POS_SEND_HZ,
  STATION_RANGE,
  STORY,
  TALENTS,
  TRADE_INVITE_SEC,
  NODES,
  canGather,
  clockLabel,
  countItem,
  fenceSeparates,
  gameHour,
  hitCooldown,
  houseDist,
  houseHitDamage,
  inDangerZone,
  inFog,
  innateLabel,
  insideFence,
  isNight,
  moveCircle,
  nearWater,
  rangedOf,
  removeItem,
  talentEffects,
} from '../../../shared/index';
import type {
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
  StationType,
  TalentEffects,
  TimeState,
  TownInfo,
  TradeState,
} from '../../../shared/index';
import { AdminPanel } from '../ui/admin';
import { ChatOverlay, type ChatStore } from '../ui/chat';
import { ChestPanel } from '../ui/chest';
import { CraftPanel } from '../ui/craft';
import { DungeonHud, GatePanel } from '../ui/dungeon';
import { HelpPanel } from '../ui/help';
import { HousePanel } from '../ui/house';
import { Hud, type MenuId, type StoryView } from '../ui/hud';
import { InventoryPanel } from '../ui/inventory';
import { MarketPanel } from '../ui/market';
import { Minimap } from '../ui/minimap';
import type { Panel } from '../ui/panel';
import { PlayersPanel } from '../ui/players';
import { ShopPanel } from '../ui/shop';
import { TalentPanel } from '../ui/talents';
import { toast } from '../ui/toast';
import { hideTip } from '../ui/tooltip';
import { TownPanel, type PendingInvite } from '../ui/town';
import { TradePanel } from '../ui/trade';
import { el, isTyping } from '../util/dom';
import { readPref, writePref } from '../util/session';
import { INTERP_DELAY_MS, newMonster, newRemotePlayer, type MonsterView, type PlayerView, type RemotePlayer } from './entities';
import { FxLayer } from './fx';
import { Input } from './input';
import { Renderer, gateLeft, monsterRadius, viewSquare, type HitBlock, type Hover, type Scene } from './render';
import { TouchControls, isTouchDevice } from './touch';
import { TILE } from './sprites';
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
      | 'dungeon';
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
  | 'craft'
  | 'talents'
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
  | 'gate';

/**
 * Close camera (user requests 2026-12-17): the game view is a square (viewSquare, black around it, HUD inside)
 * showing about VIEW_TILES × VIEW_TILES tiles, so players see only their yard and a little around it. The zoom
 * follows the window size (viewZoom). Earlier the same day: 11 × 11 tiles; 11 tiles on the shorter side over the
 * whole window; a fixed zoom of 1.6 over the whole window (about 21 × 37 tiles at 1080p); the wheel zoomed
 * 0.6..1.6 (localStorage 'wso_zoom' / 'wso_zoom2'). The mouse wheel does not zoom.
 */
const VIEW_TILES = 9;
const ZOOM_MIN = 1;
const ZOOM_MAX = 5;

/** Zoom (screen px per 32-px tile) that fits VIEW_TILES tiles across the shorter side of a cssW × cssH screen. */
function viewZoom(cssW: number, cssH: number): number {
  const z = Math.min(cssW, cssH) / (VIEW_TILES * TILE);
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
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
  private effects: TalentEffects;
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
    this.effects = talentEffects(this.me.talents ?? {}, this.me.innate ?? null, this.me.level);
    this.talentSig = `${this.me.level}|${this.me.innate ?? ''}|${JSON.stringify(this.me.talents ?? {})}`;
    this.time = w.time;
    this.timeAt = performance.now();
    this.cycleSeconds = w.cycleSeconds > 0 ? w.cycleSeconds : 0;
    this.dayFraction = w.dayFraction;
    this.wasNight = isNight(w.time.t, w.dayFraction);
    this.wasEvening = this.isEvening(w.time.t);
    this.wasBloodMoon = !!w.time.bloodMoon;

    this.self = { id: w.you, x: w.x, y: w.y, a: 0, state: this.selfState(), swingAt: -1e9, flashAt: -1e9 };

    // DOM
    this.canvas = el('canvas', { class: 'view' });
    this.hud = new Hud({
      onSlotClick: (i) => this.selectSlot(i),
      onAdmin: () => this.togglePanel('admin'),
      onHelp: () => this.togglePanel('help'),
      onRespawn: () => this.deps.send({ t: 'respawn' }),
      onMenu: (id: MenuId) => (id === 'map' ? this.toggleMap() : this.togglePanel(id)),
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
    this.marketPanel = new MarketPanel({ username: this.status.username, getInv, send }, close);
    this.playersPanel = new PlayersPanel({ username: this.status.username, send }, close);
    this.tradePanel = new TradePanel({ getInv, send }, close);
    this.gatePanel = new GatePanel((id, floor) => {
      this.closePanels();
      this.deps.send({ t: 'dungeonEnter', id, floor });
    }, close);
    this.minimap = new Minimap(this, this.treasures, () => this.toggleMap(), close);
    this.hud.addOverlay(this.minimap.root);
    if (this.dungeon) {
      this.dungeonHud = new DungeonHud(() => this.deps.send({ t: 'dungeonLeave' }));
      this.hud.addTopRight(this.dungeonHud.root);
    }
    this.panels = {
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
        },
        close,
      ),
      talents: new TalentPanel(
        { getMe, learn: (id) => this.deps.send({ t: 'talent', id }), reset: () => this.deps.send({ t: 'talentReset' }) },
        close,
      ),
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
      shop: new ShopPanel({ getInv, send }, close),
      admin: this.adminPanel,
      help: new HelpPanel(close, () => this.deps.logout(), () => this.time.day),
      map: this.minimap.panel,
      gate: this.gatePanel,
    };
    // The square game view (canvas + HUD + chat) sits centered on a black stage; panels float over the whole window.
    this.view = el('div', { class: 'game' }, [this.canvas, this.hud.root, this.chat.root]);
    this.root = el('div', { class: 'game-stage' }, [
      this.view,
      el('div', { class: 'panels' }, Object.values(this.panels).map((p) => p.root)),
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
      this.togglePanel('help');
    }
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
        break;
      case 'fx':
        this.fx.add(m);
        break;
      case 'correct':
        this.px = m.x;
        this.py = m.y;
        this.sentX = m.x;
        this.sentY = m.y;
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
    const wasDead = this.me.dead;
    let sel = s.me.sel;
    if (this.pendingSel) {
      if (s.me.sel === this.pendingSel.slot || now - this.pendingSel.at > SEL_GRACE_MS) this.pendingSel = null;
      else sel = this.pendingSel.slot;
    }
    this.me = { ...s.me, inv: normalizeInv(s.me.inv), sel };
    const tSig = `${this.me.level}|${this.me.innate ?? ''}|${JSON.stringify(this.me.talents ?? {})}`;
    if (tSig !== this.talentSig) {
      this.talentSig = tSig;
      this.effects = talentEffects(this.me.talents ?? {}, this.me.innate ?? null, this.me.level);
    }
    if (this.me.hp < prevHp && !this.me.dead) {
      this.self.flashAt = now;
      this.hud.hurt();
    }
    if (this.me.dead && !wasDead) this.onDeath();

    // Players.
    const seen = new Set<string>();
    for (const p of s.players) {
      this.seenAt.set(p.name, now);
      if (p.nick) this.nicks.set(p.name, p.nick);
      else this.nicks.delete(p.name);
      if (p.id === this.you) {
        if (this.selfSnap && p.swing > this.selfSnap.swing && now - this.self.swingAt > 350) this.self.swingAt = now;
        this.selfSnap = p;
        continue;
      }
      seen.add(p.id);
      const rp = this.players.get(p.id);
      if (!rp) {
        this.players.set(p.id, newRemotePlayer(p, now));
        continue;
      }
      if (p.swing > rp.state.swing) rp.swingAt = now;
      if (p.hp < rp.state.hp) rp.flashAt = now;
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
        this.monsters.set(m.id, newMonster(m, now));
        continue;
      }
      if (m.hp < mv.state.hp) mv.flashAt = now;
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
    return !this.me.dead && !this.paused;
  }

  private update(dt: number, now: number): void {
    const typing = isTyping();
    const keys = this.input.keys;

    // Movement prediction (same collision code as the server).
    if (this.canAct && !typing) {
      let dx = 0;
      let dy = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
      // Touch joystick (full speed past its dead zone, any angle).
      if (dx === 0 && dy === 0 && (this.input.stickX !== 0 || this.input.stickY !== 0)) {
        dx = this.input.stickX;
        dy = this.input.stickY;
      }
      // No mouse (touch): face where we walk.
      if ((dx !== 0 || dy !== 0) && !this.input.mouseIn && this.touch) this.pa = Math.atan2(dy, dx);
      if (dx !== 0 || dy !== 0) {
        // Slower for a moment after every hit, gather or shot (ATTACK_SLOW_*): no free hit-and-run.
        const speed = now - this.lastHitAt < ATTACK_SLOW_SEC * 1000 ? PLAYER_SPEED * ATTACK_SLOW_MULT : PLAYER_SPEED;
        const step = (speed * dt) / Math.hypot(dx, dy);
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
    this.renderer.setCamera(this.px, this.py, viewZoom(this.renderer.cssW, this.renderer.cssH));
    if (this.input.mouseIn) [this.mouseWX, this.mouseWY] = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY);
    if (this.faceOverride && now < this.faceOverride.until) this.pa = this.faceOverride.a;
    else if (this.input.mouseIn && this.canAct) this.pa = Math.atan2(this.mouseWY - this.py, this.mouseWX - this.px);

    this.self.x = this.px;
    this.self.y = this.py;
    this.self.a = this.pa;
    this.self.state = this.selfState();

    this.updateHover();
    this.updateFog(dt, now);

    // Actions.
    if (this.canAct) {
      if (this.input.leftDown) this.hitHover();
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

  /**
   * Night fog (màn sương): at night, outside every house fence (same helper as the server). Eases the haze,
   * shows the HUD badge, and warns once (rate-limited) when the player steps out of a fence into it.
   */
  private updateFog(dt: number, now: number): void {
    if (this.dungeon) {
      // No night fog underground.
      this.fog = 0;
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
    return { ...base, hp: this.me.hp, maxHp: this.me.maxHp, dead: this.me.dead, held, level: this.me.level };
  }

  private updateHud(now: number): void {
    const me = this.me;
    this.hud.setBars(me.hp, me.maxHp, me.hunger, me.maxHunger, me.stamina, me.maxStamina);
    this.hud.setLevel(me.level, me.xp, me.xpNext);
    this.hud.setTalentPoints(me.talentPoints);
    this.hud.setHotbar(me.inv, me.sel);
    const innate = me.innate && TALENTS[me.innate] ? me.innate : null;
    this.hud.setInnate(innate ? `${innateLabel(innate)} · mỗi cấp ${TALENTS[innate].desc} (×${INNATE_BONUS})` : null, innate ? TALENTS[innate].icon : undefined);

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
    this.hud.setBoss(this.bossInView());

    // Days 1–2: monster territory beyond the safe ring.
    const home = dg ? null : this.home;
    if (!me.dead && home && inDangerZone(this.time.day, { x: home.x, y: home.y, level: home.level ?? 1 }, this.px, this.py)) {
      this.hud.setDanger(`⚠ VÙNG Ổ QUÁI: quái sẽ đuổi theo, chạy về trong vòng đỏ (cách nhà ${Math.round(houseDist({ x: home.x, y: home.y, level: home.level ?? 1 }, this.px, this.py))} m)`);
    } else this.hud.setDanger(null);

    this.hud.setStory(this.storyView());
    this.hud.setMode(this.drinkHint());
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
    const reward = `+${goal.reward.xp} XP${goal.reward.coin ? ` · +${goal.reward.coin} 🪙` : ''}`;
    return { index: g + 1, total: STORY.length, title: goal.title, hint: goal.hint, progress, reward };
  }

  private bossInView(): { name: string; hp: number; maxHp: number } | null {
    for (const m of this.monsters.values()) {
      const d = MONSTERS[m.state.kind];
      if (d?.boss || d?.dungeonBoss) return { name: d.name, hp: m.state.hp, maxHp: m.state.maxHp };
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
    if (!BUILDINGS[b.type].container) return false;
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

  private updateHover(): void {
    this.hover = null;
    if (!this.input.mouseIn || !this.canAct) return;
    const mx = this.mouseWX;
    const my = this.mouseWY;
    const tx = Math.floor(mx);
    const ty = Math.floor(my);

    // Monsters first (rendered position under the cursor, range from the newest known position).
    let best: MonsterView | null = null;
    let bestD = Infinity;
    for (const m of this.monsters.values()) {
      const r = monsterRadius(m.state.kind);
      const d = Math.hypot(m.x - mx, m.y - my);
      if (d <= r + 0.25 && d - r < bestD) {
        best = m;
        bestD = d - r;
      }
    }
    if (best) {
      const r = this.monsterReach(best);
      const near = r.dist <= r.reach;
      // No arrows: say so at any distance. Fence: only when the monster would otherwise be in reach.
      const blocked = r.blocked === 'ammo' || (near && r.blocked) ? r.blocked : null;
      this.hover = { kind: 'monster', m: best, inRange: near && !r.blocked, blocked };
      return;
    }
    let node = this.world.nodeOnTile(tx, ty);
    if (!node) {
      // Tree canopies extend into the tile above the trunk.
      const below = this.world.nodeOnTile(tx, ty + 1);
      if (below && below.kind === 'tree' && my - ty > 0.35) node = below;
    }
    if (node) {
      this.hover = { kind: 'node', node, inRange: this.nodeInRange(node.x, node.y) };
      return;
    }
    const house = this.renderer.houseAt(mx, my);
    if (house) {
      if (this.canInteract(house)) this.hover = { kind: 'building', b: house, inRange: this.houseReach(house) };
      return;
    }
    const b = this.world.buildingOnTile(tx, ty) ?? this.tallBuildingAbove(tx, ty, my);
    if (b && this.canInteract(b)) this.hover = { kind: 'building', b, inRange: this.distToTile(b.x, b.y) <= INTERACT_RANGE };
  }

  /** Walls, doors, chests and towers are drawn taller than their tile: hovering their top part counts too. */
  private tallBuildingAbove(tx: number, ty: number, my: number): BuildingState | undefined {
    const b = this.world.buildingOnTile(tx, ty + 1);
    if (!b) {
      const b2 = this.world.buildingOnTile(tx, ty + 2);
      if (b2 && b2.type === 'tower' && my - ty > 0.4) return b2;
      return undefined;
    }
    if (my - ty < 0.2) return undefined;
    switch (b.type) {
      case 'wall_wood':
      case 'wall_stone':
      case 'door_wood':
      case 'torch':
        return my - ty > 0.6 ? b : undefined;
      case 'chest':
        return my - ty > 0.8 ? b : undefined;
      case 'tower':
        return b;
      default:
        return undefined;
    }
  }

  private nodeInRange(tx: number, ty: number): boolean {
    return this.distToTile(tx, ty) <= HIT_RANGE + 0.5;
  }

  private get held(): ItemId | null {
    return this.me.inv[this.me.sel]?.item ?? null;
  }

  /**
   * The held item against a monster (newest known position): center distance, reach (center to center),
   * and what blocks the hit even in reach (melee across an intact fence, a bow without arrows).
   */
  private monsterReach(m: MonsterView): { dist: number; reach: number; blocked: HitBlock | null } {
    const l = m.interp.latest;
    const r = monsterRadius(m.state.kind);
    const dist = Math.hypot(l.x - this.px, l.y - this.py);
    const ranged = rangedOf(this.held);
    if (ranged) return { dist, reach: ranged.range + r, blocked: countItem(this.me.inv, ranged.ammo) > 0 ? null : 'ammo' };
    return { dist, reach: HIT_RANGE + r, blocked: fenceSeparates(this.world.cores.values(), this.px, this.py, l.x, l.y) ? 'fence' : null };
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
    const byCursor = aim && this.input.mouseIn && !!rangedOf(this.held);
    for (const m of this.monsters.values()) {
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
      this.tryHit(h.m.id, h.m.x, h.m.y, true);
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
    if (now - this.lastHitAt < hitCooldown(held, this.effects) * 1000 + 30) return;
    if (this.me.stamina < HIT_STAMINA_COST) {
      this.warn('⚡ Bạn đã kiệt sức — hãy nghỉ một chút');
      return;
    }
    this.lastHitAt = now;
    this.me.stamina -= HIT_STAMINA_COST; // optimistic until the next snapshot
    const ranged = monster ? rangedOf(held) : null;
    if (ranged) removeItem(this.me.inv, ranged.ammo, 1); // the shot's arrow, optimistic too
    this.deps.send({ t: 'hit', id });
    this.self.swingAt = now;
    this.faceOverride = { a: Math.atan2(y - this.py, x - this.px), until: now + 220 };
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
    if (this.chestPanel.isOpen || this.panels.house.isOpen || this.gatePanel.isOpen) {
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

  /** A water tile within DRINK_RANGE of the own player (same helper as the server). */
  private get nearWater(): boolean {
    if (this.dungeon) return false; // no drinking underground
    return nearWater(this.world, this.px, this.py, DRINK_RANGE);
  }

  /**
   * F: use the held food / medicine; otherwise drink at a lake or river when one is in reach (the water
   * flask is kept for later when free water is right here); otherwise the usual "cannot use" hint.
   */
  private useOrDrink(): void {
    const held = this.held;
    const water = this.nearWater;
    if (held && usable(held) && !(water && held === 'water')) {
      this.useSlot(this.me.sel);
      return;
    }
    if (!water) {
      this.useSlot(this.me.sel);
      return;
    }
    if (this.me.stamina >= this.me.maxStamina) {
      this.warn('⚡ Thể lực đang đầy');
      return;
    }
    const now = performance.now();
    if (now - this.lastDrinkAt < DRINK_COOLDOWN_SEC * 1000) return;
    this.lastDrinkAt = now;
    this.deps.send({ t: 'drink' });
  }

  /** Bottom hint while a drink would help: near water, stamina not full, F would not eat the held item. */
  private drinkHint(): string | null {
    const me = this.me;
    if (!this.canAct || me.stamina >= me.maxStamina || !this.nearWater) return null;
    const held = this.held;
    if (held && usable(held) && held !== 'water') return null;
    return '💧 F: uống nước (hồi đầy thể lực)';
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
    const wasOpen = this.panels[name].isOpen;
    this.closePanels();
    if (wasOpen) return;
    if (name === 'admin' && !this.status.isAdmin) return;
    if (name === 'chest' || name === 'gate') return; // opened through interact()
    if (name === 'trade') return; // opened by the server (S2C trade)
    if (name === 'house' && this.dungeon) {
      this.warn('🏠 Đang ở hầm ngục: rời hầm ngục để về nhà');
      return;
    }
    if (name !== 'help' && name !== 'admin' && name !== 'town' && name !== 'players' && name !== 'market' && name !== 'shop' && name !== 'talents' && name !== 'map' && !this.canAct) return;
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
    if (code === 'Escape') {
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
    }
    if (!this.canAct) return;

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

  /** The zoom follows the screen size (viewZoom): two-finger pinch does nothing, like the wheel. */
  private onPinch(_ratio: number): void {}

  /** The zoom follows the screen size (viewZoom): the wheel does nothing in the game view (input.ts still stops the page from scrolling). */
  private onWheel(_deltaY: number): void {}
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

/** Items `use` accepts: food, medicine, anything restoring stamina (the water flask). */
function usable(item: ItemId): boolean {
  const d = ITEMS[item];
  return !!(d.food || d.heal || d.stamina);
}

/** Guarantees INV_SIZE entries (null for empty) whatever the server sends. */
function normalizeInv(inv: Inventory | undefined): Inventory {
  const out: Inventory = new Array(INV_SIZE).fill(null);
  if (inv) for (let i = 0; i < Math.min(INV_SIZE, inv.length); i++) out[i] = inv[i] ?? null;
  return out;
}
