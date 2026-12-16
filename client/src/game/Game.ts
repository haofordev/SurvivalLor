/**
 * One game session (from `welcome` until the world closes / the socket drops).
 * Owns the canvas, HUD, panels and input; predicts own movement; interpolates everyone else.
 */
import {
  BUILD_RANGE,
  BUILDINGS,
  CORE_MIN_DISTANCE,
  HIT_RANGE,
  HIT_STAMINA_COST,
  HOTBAR_SIZE,
  INTERACT_RANGE,
  INV_SIZE,
  ITEMS,
  MAX_HUNGER,
  MONSTERS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  POS_SEND_HZ,
  STATION_RANGE,
  adjustedBuildCost,
  blockingClaim,
  canAfford,
  canPlaceOnTile,
  circleHitsTile,
  clockLabel,
  coreSpotBlocked,
  gameHour,
  hitCooldown,
  isNight,
  moveCircle,
  removeCost,
  talentEffects,
} from '../../../shared/index';
import type {
  AdminCommand,
  BuildingState,
  BuildingType,
  C2S,
  ChatChannel,
  Cost,
  Inventory,
  ItemId,
  Landmark,
  PlayerState,
  S2C,
  SelfState,
  StationType,
  TalentEffects,
  TimeState,
  TownInfo,
} from '../../../shared/index';
import { AdminPanel } from '../ui/admin';
import { BuildPanel, buildLock } from '../ui/build';
import { ChatOverlay, type ChatStore } from '../ui/chat';
import { ChestPanel } from '../ui/chest';
import { CorePanel } from '../ui/core';
import { CraftPanel } from '../ui/craft';
import { HelpPanel } from '../ui/help';
import { Hud, type MenuId } from '../ui/hud';
import { InventoryPanel } from '../ui/inventory';
import { costText } from '../ui/items';
import { MarketPanel } from '../ui/market';
import type { Panel } from '../ui/panel';
import { TalentPanel } from '../ui/talents';
import { toast } from '../ui/toast';
import { hideTip } from '../ui/tooltip';
import { TownPanel, type PendingInvite } from '../ui/town';
import { el, isTyping } from '../util/dom';
import { readPref, writePref } from '../util/session';
import { INTERP_DELAY_MS, newMonster, newRemotePlayer, type MonsterView, type PlayerView, type RemotePlayer } from './entities';
import { FxLayer } from './fx';
import { Input } from './input';
import { Renderer, monsterRadius, type BuildGhost, type DemolishHover, type Hover, type Mode, type Scene } from './render';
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
      | 'landmark';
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

type PanelName = 'inventory' | 'craft' | 'build' | 'talents' | 'chest' | 'core' | 'town' | 'market' | 'admin' | 'help';

const ZOOM_MIN = 0.6;
const ZOOM_MAX = 1.6;
const MAX_DT = 0.1;
const POS_INTERVAL = 1 / POS_SEND_HZ;
const PENDING_BUILD_MS = 2000;
const SEL_GRACE_MS = 600;
/** A player seen in a snapshot this recently counts as online (town member list). */
const SEEN_MS = 15000;

interface PendingBuild {
  at: number;
  cost: Cost;
  confirmed: boolean;
}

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
  ghost: BuildGhost | null = null;
  demolish: DemolishHover | null = null;
  mode: Mode = { kind: 'none' };
  readonly landmarks = new Map<string, Landmark>();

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

  // ---- infra
  private readonly deps: GameDeps;
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer;
  private readonly input: Input;
  private readonly hud: Hud;
  private readonly chat: ChatOverlay;
  private readonly panels: Record<PanelName, Panel>;
  private readonly adminPanel: AdminPanel;
  private readonly chestPanel: ChestPanel;
  private readonly marketPanel: MarketPanel;
  private raf = 0;
  private lastFrame = 0;
  private zoom = 1;
  private paused = false;
  private readonly onResize = () => this.renderer.resize();

  // ---- timing / prediction bookkeeping
  private posTimer = 0;
  private sentX = NaN;
  private sentY = NaN;
  private sentA = NaN;
  private lastHitAt = -1e9;
  private lastWarnAt = -1e9;
  private faceOverride: { a: number; until: number } | null = null;
  private pendingSel: { slot: number; at: number } | null = null;
  private readonly pendingBuilds = new Map<number, PendingBuild>();
  private lastBuildTile = -1;
  private lastPanelTick = 0;
  private wasNight: boolean;
  private wasEvening: boolean;
  private wasBloodMoon: boolean;
  private mouseWX = 0;
  private mouseWY = 0;

  constructor(parent: HTMLElement, w: Welcome, deps: GameDeps) {
    this.deps = deps;
    this.status = deps.status;
    this.world = new ClientWorld(w.w, w.h, w.terrain);
    for (const n of w.nodes) this.world.setNode(n);
    for (const b of w.buildings) this.world.setBuilding(b);
    for (const lm of w.landmarks ?? []) this.landmarks.set(lm.id, lm);
    this.town = w.town ?? null;
    this.you = w.you;
    this.px = w.x;
    this.py = w.y;
    this.me = { ...w.me, inv: normalizeInv(w.me.inv) };
    this.effects = talentEffects(this.me.talents ?? {});
    this.talentSig = JSON.stringify(this.me.talents ?? {});
    this.time = w.time;
    this.dayFraction = w.dayFraction;
    this.wasNight = isNight(w.time.t, w.dayFraction);
    this.wasEvening = this.isEvening(w.time.t);
    this.wasBloodMoon = !!w.time.bloodMoon;
    const savedZoom = Number(readPref('wso_zoom'));
    if (savedZoom >= ZOOM_MIN && savedZoom <= ZOOM_MAX) this.zoom = savedZoom;

    this.self = { id: w.you, x: w.x, y: w.y, a: 0, state: this.selfState(), swingAt: -1e9, flashAt: -1e9 };

    // DOM
    this.canvas = el('canvas', { class: 'view' });
    this.hud = new Hud({
      onSlotClick: (i) => this.selectSlot(i),
      onAdmin: () => this.togglePanel('admin'),
      onHelp: () => this.togglePanel('help'),
      onRespawn: () => this.deps.send({ t: 'respawn' }),
      onMenu: (id: MenuId) => this.togglePanel(id),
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
    this.panels = {
      inventory: new InventoryPanel(
        { getInv, getSel: () => this.me.sel, swap: (from, to) => this.deps.send({ t: 'swap', from, to }), use: (slot) => this.useSlot(slot) },
        close,
      ),
      craft: new CraftPanel({ getInv, stationNear: (s) => this.stationNear(s), craft: (recipe) => this.deps.send({ t: 'craft', recipe }) }, close),
      build: new BuildPanel(
        { getInv, getMe, getEffects: () => this.effects, choose: (type) => this.enterBuild(type), demolish: () => this.enterDemolish() },
        close,
      ),
      talents: new TalentPanel(
        { getMe, learn: (id) => this.deps.send({ t: 'talent', id }), reset: () => this.deps.send({ t: 'talentReset' }) },
        close,
      ),
      chest: this.chestPanel,
      core: new CorePanel(
        {
          getMe,
          getInv,
          getCore: () => this.ownCore(),
          coreInRange: () => {
            const c = this.ownCore();
            return !!c && this.distToTile(c.x, c.y) <= INTERACT_RANGE;
          },
          upgrade: () => this.deps.send({ t: 'coreUpgrade' }),
          openBuildMenu: () => this.togglePanel('build'),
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
            const c = this.ownCore();
            return c ? (c.level ?? 1) : this.me.coreId ? 1 : 0;
          },
          isOnline: (name) => this.isOnline(name),
          send,
        },
        close,
      ),
      market: this.marketPanel,
      admin: this.adminPanel,
      help: new HelpPanel(close, () => this.deps.logout()),
    };
    this.root = el('div', { class: 'game' }, [
      this.canvas,
      this.hud.root,
      this.chat.root,
      el('div', { class: 'panels' }, Object.values(this.panels).map((p) => p.root)),
    ]);
    parent.append(this.root);

    this.renderer = new Renderer(this.canvas, this.world);
    this.input = new Input(this.canvas, {
      keyDown: (e) => this.onKeyDown(e),
      mouseDown: (b) => this.onMouseDown(b),
      wheel: (dy) => this.onWheel(dy),
    });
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
    window.removeEventListener('resize', this.onResize);
    this.chat.destroy();
    this.hud.destroy();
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
        const pending = this.pendingBuilds.get(this.tileKey(m.b.x, m.b.y));
        if (pending) pending.confirmed = true;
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
        break;
    }
  }

  private setTown(town: TownInfo | null): void {
    this.town = town;
    if (town) {
      this.invites = [];
      this.hud.clearInvites();
    }
    this.panels.town.refresh(true);
  }

  private addInvite(inv: PendingInvite): void {
    this.invites = [...this.invites.filter((i) => i.id !== inv.id), inv];
    this.hud.showInvite({
      from: inv.from,
      name: inv.name,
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

    // Own private state.
    const prevHp = this.me.hp;
    const wasDead = this.me.dead;
    let sel = s.me.sel;
    if (this.pendingSel) {
      if (s.me.sel === this.pendingSel.slot || now - this.pendingSel.at > SEL_GRACE_MS) this.pendingSel = null;
      else sel = this.pendingSel.slot;
    }
    this.me = { ...s.me, inv: normalizeInv(s.me.inv), sel };
    const tSig = JSON.stringify(this.me.talents ?? {});
    if (tSig !== this.talentSig) {
      this.talentSig = tSig;
      this.effects = talentEffects(this.me.talents ?? {});
    }
    if (this.me.hp < prevHp && !this.me.dead) {
      this.self.flashAt = now;
      this.hud.hurt();
    }
    if (this.me.dead && !wasDead) this.onDeath();

    // Builds whose result is now reflected in the inventory.
    for (const [k, p] of this.pendingBuilds) if (p.confirmed || now - p.at > PENDING_BUILD_MS) this.pendingBuilds.delete(k);

    // Players.
    const seen = new Set<string>();
    for (const p of s.players) {
      this.seenAt.set(p.name, now);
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
    const night = isNight(time.t, this.dayFraction);
    const evening = this.isEvening(time.t);
    const blood = !!time.bloodMoon;
    if (blood && !this.wasBloodMoon && !evening) toast('🩸 Đêm nay sẽ có Trăng máu — hãy chuẩn bị phòng thủ!', 'error', 6000);
    if (evening && !this.wasEvening) {
      if (blood) toast('🩸 Trăng máu đang lên… quái vật sẽ kéo đến rất đông!', 'error', 6000);
      else toast('🌙 Màn đêm buông xuống… quái vật sắp xuất hiện!', 'info', 5000);
    }
    if (!night && this.wasNight) toast('☀️ Bình minh đã đến', 'info', 4000);
    this.wasNight = night;
    this.wasEvening = evening;
    this.wasBloodMoon = blood;
  }

  private onDeath(): void {
    this.exitMode();
    this.closePanels();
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
      if (dx !== 0 || dy !== 0) {
        const step = (PLAYER_SPEED * dt) / Math.hypot(dx, dy);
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
    this.renderer.setCamera(this.px, this.py, this.zoom);
    if (this.input.mouseIn) [this.mouseWX, this.mouseWY] = this.renderer.screenToWorld(this.input.mouseX, this.input.mouseY);
    if (this.faceOverride && now < this.faceOverride.until) this.pa = this.faceOverride.a;
    else if (this.input.mouseIn && this.canAct) this.pa = Math.atan2(this.mouseWY - this.py, this.mouseWX - this.px);

    this.self.x = this.px;
    this.self.y = this.py;
    this.self.a = this.pa;
    this.self.state = this.selfState();

    // The core was placed: nothing more to place in core build mode.
    if (this.mode.kind === 'build' && this.mode.type === 'core' && this.me.coreId) this.exitMode();

    this.updateHover();

    // Actions.
    if (this.canAct) {
      if (this.mode.kind === 'none' && this.input.leftDown) this.hitHover();
      if (keys.has('Space') && !typing) {
        const t = this.nearestTarget();
        if (t) this.tryHit(t.id, t.x, t.y);
      }
      if (this.mode.kind === 'build' && this.input.leftDown) this.tryBuild(false);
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
    this.hud.setBars(me.hp, me.maxHp, me.hunger, MAX_HUNGER, me.stamina, me.maxStamina);
    this.hud.setLevel(me.level, me.xp, me.xpNext);
    this.hud.setTalentPoints(me.talentPoints);
    this.hud.setHotbar(me.inv, me.sel);
    const night = isNight(this.time.t, this.dayFraction);
    const blood = !!this.time.bloodMoon;
    const icon = night ? (blood ? '🩸' : '🌙') : '☀️';
    this.hud.setClock(`${icon} Ngày ${this.time.day} · ${clockLabel(this.time.t, this.dayFraction)}`, night ? (blood ? 'blood' : 'night') : 'day');
    this.hud.setBloodBadge(blood ? (night ? '🩸 Trăng máu — hãy cố thủ đến bình minh!' : '🩸 Đêm nay: Trăng máu') : null);
    this.hud.setPing(this.deps.getPing());
    this.hud.setDead(me.dead);
    this.hud.setMode(this.modeText());
    this.hud.setBoss(this.bossInView());
    this.chat.setTownAvailable(!!me.townId);
    // Panels: cheap signature checks; some depend on position (stations, core / chest range), so tick a few times a second.
    if (now - this.lastPanelTick > 200) {
      this.lastPanelTick = now;
      const chestId = this.chestPanel.openId;
      if (chestId) {
        const b = this.world.buildings.get(chestId);
        if (!b || this.distToTile(b.x, b.y) > INTERACT_RANGE + 1.2) this.chestPanel.hide();
      }
      for (const p of Object.values(this.panels)) if (p.isOpen) p.refresh();
    }
  }

  private bossInView(): { name: string; hp: number; maxHp: number } | null {
    for (const m of this.monsters.values()) {
      const d = MONSTERS[m.state.kind];
      if (d?.boss) return { name: d.name, hp: m.state.hp, maxHp: m.state.maxHp };
    }
    return null;
  }

  private modeText(): string | null {
    if (this.mode.kind === 'build') {
      const d = BUILDINGS[this.mode.type];
      return `🔨 Đang xây: ${d.icon} ${d.name} (${costText(adjustedBuildCost(d.cost, this.effects))}) — Chuột trái: đặt, giữ để kéo · Chuột phải / Esc: thoát · B: đổi`;
    }
    if (this.mode.kind === 'demolish') return '🪓 Chế độ phá dỡ — bấm vào công trình của bạn · X / Esc: thoát';
    return null;
  }

  // ================================================================ targeting

  private distToTile(tx: number, ty: number): number {
    return Math.hypot(tx + 0.5 - this.px, ty + 0.5 - this.py);
  }

  private ownCore(): BuildingState | null {
    const id = this.me.coreId;
    return id ? (this.world.buildings.get(id) ?? null) : null;
  }

  /** Buildings that open with E: accessible chests and the own core. */
  private canInteract(b: BuildingState): boolean {
    const me = this.status.username;
    if (b.type === 'core') return b.owner === me;
    if (!BUILDINGS[b.type].container) return false;
    if (b.owner === me || this.status.isAdmin) return true;
    return !!this.town && this.town.members.includes(b.owner);
  }

  private updateHover(): void {
    this.hover = null;
    this.ghost = null;
    this.demolish = null;
    if (!this.input.mouseIn || !this.canAct) return;
    const mx = this.mouseWX;
    const my = this.mouseWY;
    const tx = Math.floor(mx);
    const ty = Math.floor(my);

    if (this.mode.kind === 'build') {
      if (this.world.inBounds(tx, ty)) this.ghost = { type: this.mode.type, tx, ty, reason: this.buildBlockReason(this.mode.type, tx, ty) };
      return;
    }
    if (this.mode.kind === 'demolish') {
      const b = this.world.buildingOnTile(tx, ty) ?? this.tallBuildingAbove(tx, ty, my);
      if (b && (b.owner === this.status.username || this.status.isAdmin)) {
        this.demolish = { b, inRange: this.distToTile(b.x, b.y) <= BUILD_RANGE };
      }
      return;
    }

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
      const l = best.interp.latest;
      this.hover = { kind: 'monster', m: best, inRange: Math.hypot(l.x - this.px, l.y - this.py) <= HIT_RANGE + monsterRadius(best.state.kind) };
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
    const b = this.world.buildingOnTile(tx, ty) ?? this.tallBuildingAbove(tx, ty, my);
    if (b && this.canInteract(b)) this.hover = { kind: 'building', b, inRange: this.distToTile(b.x, b.y) <= INTERACT_RANGE };
  }

  /** Walls, doors, cores, chests and towers are drawn taller than their tile: hovering their top part counts too. */
  private tallBuildingAbove(tx: number, ty: number, my: number): BuildingState | undefined {
    const b = this.world.buildingOnTile(tx, ty + 1);
    if (!b) {
      // Towers and big cores reach two tiles up.
      const b2 = this.world.buildingOnTile(tx, ty + 2);
      if (b2 && (b2.type === 'tower' || (b2.type === 'core' && (b2.level ?? 1) >= 4)) && my - ty > 0.4) return b2;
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
      case 'core':
      case 'tower':
        return b;
      default:
        return undefined;
    }
  }

  private nodeInRange(tx: number, ty: number): boolean {
    return this.distToTile(tx, ty) <= HIT_RANGE + 0.5;
  }

  private nearestTarget(): { id: string; x: number; y: number } | null {
    let best: { id: string; x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const m of this.monsters.values()) {
      const l = m.interp.latest;
      const r = monsterRadius(m.state.kind);
      const d = Math.hypot(l.x - this.px, l.y - this.py);
      if (d <= HIT_RANGE + r && d - r < bestD) {
        best = { id: m.id, x: l.x, y: l.y };
        bestD = d - r;
      }
    }
    if (best) return best;
    const range = Math.ceil(HIT_RANGE + 1);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - range; ty <= cy + range; ty++) {
      for (let tx = cx - range; tx <= cx + range; tx++) {
        const n = this.world.nodeOnTile(tx, ty);
        if (!n) continue;
        const d = this.distToTile(tx, ty);
        if (d <= HIT_RANGE + 0.5 && d < bestD) {
          best = { id: n.id, x: tx + 0.5, y: ty + 0.5 };
          bestD = d;
        }
      }
    }
    return best;
  }

  /** Nearest chest / own core within INTERACT_RANGE. */
  private nearestInteractable(): BuildingState | null {
    let best: BuildingState | null = null;
    let bestD = Infinity;
    const r = Math.ceil(INTERACT_RANGE + 1);
    const cx = Math.floor(this.px);
    const cy = Math.floor(this.py);
    for (let ty = cy - r; ty <= cy + r; ty++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        const b = this.world.buildingOnTile(tx, ty);
        if (!b || !this.canInteract(b)) continue;
        const d = this.distToTile(tx, ty);
        if (d <= INTERACT_RANGE && d < bestD) {
          best = b;
          bestD = d;
        }
      }
    }
    return best;
  }

  private hitHover(): void {
    const h = this.hover;
    if (!h || !h.inRange) return;
    if (h.kind === 'monster') this.tryHit(h.m.id, h.m.x, h.m.y);
    else if (h.kind === 'node') this.tryHit(h.node.id, h.node.x + 0.5, h.node.y + 0.5);
  }

  private tryHit(id: string, x: number, y: number): void {
    const now = performance.now();
    const held = this.me.inv[this.me.sel]?.item ?? null;
    if (now - this.lastHitAt < hitCooldown(held, this.effects) * 1000 + 30) return;
    if (this.me.stamina < HIT_STAMINA_COST) {
      this.warn('⚡ Bạn đã kiệt sức — hãy nghỉ một chút');
      return;
    }
    this.lastHitAt = now;
    this.me.stamina -= HIT_STAMINA_COST; // optimistic until the next snapshot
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

  private interact(): void {
    if (!this.canAct) return;
    if (this.chestPanel.isOpen || this.panels.core.isOpen) {
      this.closePanels();
      return;
    }
    const h = this.hover;
    if (h && h.kind === 'building') {
      if (!h.inRange) this.warn('Quá xa — hãy lại gần hơn');
      else this.openBuilding(h.b);
      return;
    }
    const b = this.nearestInteractable();
    if (b) this.openBuilding(b);
    // Nothing nearby: the core panel still shows info (and how to build one).
    else this.togglePanel('core');
  }

  private openBuilding(b: BuildingState): void {
    this.closePanels();
    if (b.type === 'core') {
      this.panels.core.show();
      return;
    }
    this.chestPanel.openFor(b.id, b.owner);
    this.deps.send({ t: 'chestOpen', id: b.id });
  }

  // ================================================================ building

  private tileKey(tx: number, ty: number): number {
    return ty * this.world.w + tx;
  }

  /** Inventory minus the cost of builds the server has not confirmed yet (so drag-building does not overspend). */
  private effectiveInv(): Inventory {
    if (this.pendingBuilds.size === 0) return this.me.inv;
    const inv = this.me.inv.map((s) => (s ? { ...s } : null));
    for (const p of this.pendingBuilds.values()) if (canAfford(inv, p.cost)) removeCost(inv, p.cost);
    return inv;
  }

  /** null = can build here; otherwise a Vietnamese reason. */
  private buildBlockReason(type: BuildingType, tx: number, ty: number): string | null {
    if (this.pendingBuilds.has(this.tileKey(tx, ty))) return 'Đang chờ máy chủ…';
    const lock = buildLock(type, this.me);
    if (lock) return lock.replace('🔒 ', '');
    if (!canPlaceOnTile(this.world, tx, ty)) return 'Không thể đặt ở đây';
    if (this.distToTile(tx, ty) > BUILD_RANGE) return 'Quá xa';
    const cores = this.world.claimCores();
    const claim = blockingClaim(cores, tx, ty, this.status.username, this.me.townId);
    if (claim) return `Lãnh địa của ${claim.owner}`;
    if (type === 'core' && coreSpotBlocked(cores, tx, ty, this.status.username, this.me.townId)) {
      return `Quá gần nhà chính khác (tối thiểu ${CORE_MIN_DISTANCE} ô)`;
    }
    if (!canAfford(this.effectiveInv(), adjustedBuildCost(BUILDINGS[type].cost, this.effects))) return 'Không đủ nguyên liệu';
    if (circleHitsTile(this.px, this.py, PLAYER_RADIUS, tx, ty)) return 'Bạn đang đứng ở đó';
    for (const p of this.players.values()) {
      const l = p.interp.latest;
      if (circleHitsTile(l.x, l.y, PLAYER_RADIUS, tx, ty)) return 'Có người đang đứng ở đó';
    }
    for (const m of this.monsters.values()) {
      const l = m.interp.latest;
      if (circleHitsTile(l.x, l.y, monsterRadius(m.state.kind), tx, ty)) return 'Có quái vật ở đó';
    }
    return null;
  }

  /** click = the initial mouse press (shows why it failed); drag only tries each new tile once. */
  private tryBuild(click: boolean): void {
    if (this.mode.kind !== 'build' || !this.input.mouseIn) return;
    const tx = Math.floor(this.mouseWX);
    const ty = Math.floor(this.mouseWY);
    if (!this.world.inBounds(tx, ty)) return;
    const key = this.tileKey(tx, ty);
    if (!click && key === this.lastBuildTile) return;
    this.lastBuildTile = key;
    const type = this.mode.type;
    const reason = this.buildBlockReason(type, tx, ty);
    if (reason) {
      if (click) this.warn(reason);
      return;
    }
    this.deps.send({ t: 'build', type, x: tx, y: ty });
    this.pendingBuilds.set(key, { at: performance.now(), cost: adjustedBuildCost(BUILDINGS[type].cost, this.effects), confirmed: false });
  }

  private enterBuild(type: BuildingType): void {
    if (!this.canAct) return;
    this.mode = { kind: 'build', type };
    this.lastBuildTile = -1;
    this.closePanels();
    this.canvas.classList.add('mode-build');
    this.canvas.classList.remove('mode-demolish');
  }

  private enterDemolish(): void {
    if (!this.canAct) return;
    this.mode = { kind: 'demolish' };
    this.closePanels();
    this.canvas.classList.add('mode-demolish');
    this.canvas.classList.remove('mode-build');
  }

  private exitMode(): void {
    this.mode = { kind: 'none' };
    this.canvas.classList.remove('mode-build', 'mode-demolish');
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
    if (!d.food && !d.heal) {
      this.warn(`Không thể dùng ${d.name}`);
      return;
    }
    this.deps.send({ t: 'use', slot });
  }

  private stationNear(station: StationType): boolean {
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

  private togglePanel(name: PanelName): void {
    const wasOpen = this.panels[name].isOpen;
    this.closePanels();
    if (wasOpen) return;
    if (name === 'admin' && !this.status.isAdmin) return;
    if (name === 'chest') return; // opened through interact()
    if (name !== 'help' && name !== 'admin' && name !== 'town' && name !== 'market' && name !== 'talents' && !this.canAct) return;
    if (name === 'build') this.exitMode();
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
      if (this.mode.kind !== 'none') this.exitMode();
      else this.closePanels();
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
      case 'KeyM':
        this.togglePanel('market');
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
        this.useSlot(this.me.sel);
        break;
      case 'KeyE':
        this.interact();
        break;
      case 'KeyI':
      case 'Tab':
        this.togglePanel('inventory');
        break;
      case 'KeyC':
        this.togglePanel('craft');
        break;
      case 'KeyB':
        this.togglePanel('build');
        break;
      case 'KeyX':
        if (this.mode.kind === 'demolish') this.exitMode();
        else this.enterDemolish();
        break;
    }
  }

  private onMouseDown(button: number): void {
    if (!this.canAct) return;
    if (button === 2) {
      if (this.mode.kind !== 'none') this.exitMode();
      else if (this.hover?.kind === 'building') {
        if (!this.hover.inRange) this.warn('Quá xa — hãy lại gần hơn');
        else this.openBuilding(this.hover.b);
      }
      return;
    }
    if (button !== 0) return;
    if (this.mode.kind === 'build') {
      this.lastBuildTile = -1;
      this.tryBuild(true);
    } else if (this.mode.kind === 'demolish') {
      const d = this.demolish;
      if (!d) return;
      if (!d.inRange) this.warn('Quá xa');
      else this.deps.send({ t: 'demolish', id: d.b.id });
    } else {
      const h = this.hover;
      if (h && h.kind !== 'building' && !h.inRange) this.warn('Quá xa — hãy lại gần hơn');
      this.hitHover();
    }
  }

  private onWheel(deltaY: number): void {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * Math.exp(-deltaY * 0.0015)));
    writePref('wso_zoom', this.zoom.toFixed(3));
  }
}

function angleDiff(a: number, b: number): number {
  if (Number.isNaN(b)) return Math.PI;
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Guarantees INV_SIZE entries (null for empty) whatever the server sends. */
function normalizeInv(inv: Inventory | undefined): Inventory {
  const out: Inventory = new Array(INV_SIZE).fill(null);
  if (inv) for (let i = 0; i < Math.min(INV_SIZE, inv.length); i++) out[i] = inv[i] ?? null;
  return out;
}
