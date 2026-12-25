/**
 * In-game HUD (HUD redesign 2026-12-22). One layout, six regions inside the game view, all positions in
 * ui/hud/hud.css (tokens, regions, breakpoints, modes):
 * - top-left: SurvivalStatusHUD (health, stamina, hunger, thirst, rest, temperature, effects, level, awaken call);
 * - top-center: WorldStatusHUD (time pill + environment card), boss bar, target bar, warnings strip;
 * - top-right: QuickMenu (☰ + pinned icons), dungeon box, invite cards, events notifications;
 * - left-middle: QuestTracker, smithing job;
 * - bottom-center: feedback notes, InteractionPrompt, build bar, action dock (class row, skills + item hotbar);
 * - bottom-right: minimap (fold / size from the HUD settings).
 * Modes (data-mode on the root): explore, combat, build, craft, dialogue; `minimal` from the settings. Every setter
 * Game calls is kept; the components live in ui/hud/.
 */
import { HOTBAR_SIZE, ITEMS, MONSTER_MODS, MONSTER_TIERS, STATUSES, countItem, rangedOf } from '../../../shared/index';
import type { AlertId, ClassId, Inventory, ItemId, MonsterMod, MonsterTier, NeedLine, PartyView, ResourceDef, StatusId, SurvivalCond, Tier, WeatherKind } from '../../../shared/index';
import { el } from '../util/dom';
import { setItemIcon } from './itemCard';
import { itemTip, renderSlot, slotExtraSig } from './items';
import { fmt, resourceLines } from './classText';
import { bindTip } from './tooltip';
import { RealmHud } from './hud/realm';
import { NotificationManager, setNotifier } from './hud/notify';
import { hudPrefs, loadHudPrefs, onHudPrefs, setHudPref } from './hud/prefs';
import { InteractionPrompt, type PromptLine } from './hud/prompt';
import { PartyFrames } from './hud/party';
import { QuestTracker } from './hud/quest';
import { QuickMenu, type MenuEntry } from './hud/quickMenu';
import { HudSettings } from './hud/settings';
import { KeySettings } from './hud/controls';
import { HOT_ACTIONS, keyShort, onBindings, withKeys } from '../game/bindings';
import { SurvivalStatusHUD, tapTip } from './hud/status';
import { WorldStatusHUD } from './hud/world';
import { RoomBar, type RoomBarView } from './hud/roomBar';
import './trade.css';
import './survival.css';
import './atlas.css';
import './hud/hud.css';

export type { PromptLine } from './hud/prompt';
export type { RoomBarView } from './hud/roomBar';
export type { MenuEntry } from './hud/quickMenu';

/** A held or worn piece with little or no durability left. */
export interface GearWarning {
  item: ItemId;
  left: number;
  max: number;
  where: string;
}

export type MenuId = 'inventory' | 'character' | 'build' | 'talents' | 'skills' | 'house' | 'town' | 'players' | 'market' | 'shop' | 'map' | 'quests' | 'journal' | 'changelog' | 'tree' | (string & {});

export interface HudHandlers {
  onSlotClick(slot: number): void;
  onAdmin(): void;
  onHelp(): void;
  onRespawn(): void;
  onMenu(id: MenuId): void;
  /** The call under the bars: awaken, spin, or open the class tree on the next step (setAwaken). */
  onAwaken(): void;
  /** Sleeping overlay "Dậy" button (C2S wake). */
  onWake(): void;
  onBless(): void;
  /** Party frames, party quest line: the party tab. */
  onParty(): void;
  /** "🤝 Góp" in somebody else's house. */
  onFund(): void;
}

/** Class mechanics above the skill bar (SelfState res, empower, minions). */
export interface ClassHud {
  res: { def: ResourceDef; value: number } | null;
  /** The next normal hit is empowered by this skill. */
  empower: { icon: string; name: string; sec: number } | null;
  minions: { used: number; max: number; defend?: boolean } | null;
}

interface SlotEl {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
}

/** Settlement alert chip (Game.settlementView). */
export interface SettlementView {
  name: string;
  raid: boolean;
  left: number;
  total: number;
  dist: number;
  /** Screen direction, radians (0 = right, clockwise). */
  dir: number;
  /** Standing in the settlement: no distance / arrow. */
  inside: boolean;
  /** Other alerted settlements. */
  more: number;
}

/** Survival readout (SelfState + TimeState, survival 2026-12-18). */
export interface SurvivalView {
  thirst: number;
  maxThirst: number;
  rest: number;
  temp: number;
  feels: number;
  env: number;
  wet: number;
  cond: SurvivalCond[];
  weather: WeatherKind;
  weatherLeft: number;
  fastNight: boolean;
  /** Underground: no weather. */
  underground: boolean;
  /** In a room: dry and sheltered, the weather is only outside. */
  indoors?: boolean;
}

/** Story tracker card content (null fields hidden). */
export interface StoryView {
  /** 1-based index of the current goal; 0 = finished. */
  index: number;
  total: number;
  title: string;
  hint: string;
  progress: { have: number; need: number } | null;
  reward: string;
  /** "Chương 1: Những ngày đầu" (missing = no chapter line). */
  chapter?: string;
}

export type InviteKind = 'town' | 'trade' | 'party';

/** An invitation card with Đồng ý / Từ chối (top-right). */
export interface InviteCard {
  /** clearInvites(kind) removes only cards of this kind. */
  kind: InviteKind;
  /** A newer card with the same key replaces the older one (e.g. the same player inviting again). */
  key?: string;
  title: string;
  body: (Node | string)[];
  onAccept(): void;
  onDecline(): void;
  /** Auto-dismiss after this many ms (default INVITE_CARD_MS). */
  ttlMs?: number;
}

const INVITE_CARD_MS = 30000;

/** The monster under the cursor or last hit (HUD bar under the boss bar). */
export interface TargetView {
  name: string;
  hp: number;
  maxHp: number;
  /** Boss / elite marker. */
  boss: boolean;
  enraged: boolean;
  /** Level on the name plate (MonsterState.lv). */
  lv?: number;
  tier?: MonsterTier;
  mods?: MonsterMod[];
  /** Active statuses on the monster. */
  st?: StatusId[];
  /** Boss phase 1..3. */
  phase?: number;
}

/** A small combat status chip (focus, slowed…), shown in the effects row of the status card. */
export interface StatusChip {
  key: string;
  icon: string;
  text: string;
  cls: 'good' | 'bad' | 'info';
  tip: string;
}

/** What the hazard chip shows (game/zoneHud.ts). */
export interface HazardView {
  icon: string;
  text: string;
  state: 'danger' | 'warded' | 'info';
  tip: { title: string; lines: string[]; color?: string };
}

/** What the game is doing now (HUD mode). */
export interface HudContext {
  combat: boolean;
  building: boolean;
  crafting: boolean;
  dialogue: boolean;
}

/** Build mode bar (placing a structure). */
export interface BuildView {
  icon: string;
  name: string;
  cost: { item: ItemId; need: number; have: number }[];
  /** Why the hovered tile is refused ('' = it can go there; null = cursor off the map). */
  why: string | null;
  /** Instead of `why` null / '': "bấm vào món muốn dời". */
  note?: string;
  /** Buttons with their key (rotate, take back, cancel): the same on touch. */
  actions: { key: string; label: string; run(): void }[];
}

export type HudMode = 'explore' | 'combat' | 'build' | 'craft' | 'dialogue';

export class Hud {
  readonly root: HTMLElement;
  private readonly status: SurvivalStatusHUD;
  private readonly world: WorldStatusHUD;
  private readonly menu: QuickMenu;
  private readonly quest: QuestTracker;
  private readonly partyFrames: PartyFrames;
  private readonly prompt = new InteractionPrompt();
  private readonly keySettings = new KeySettings();
  private readonly settings = new HudSettings(() => this.keySettings.open());
  private readonly hotKeys: HTMLElement[] = [];
  private readonly offBindings: () => void;
  private readonly roomBar: RoomBar;
  readonly notes = new NotificationManager();
  private readonly regions: Record<'tl' | 'tc' | 'tr' | 'lm' | 'bc' | 'br', HTMLElement>;
  private readonly sleepOverlay = el('div', { class: 'sleep-overlay hidden' });
  private readonly sleepText = el('div', { class: 'sleep-text' });
  private sleepSig = '';
  private readonly slots: SlotEl[] = [];
  private readonly hotbar = el('div', { class: 'hotbar' });
  /** Breath, corruption, trial, blessing (hud/realm.ts). */
  readonly realm: RealmHud;
  /** Zone hazard chip (rework phase 5, zones.ts HAZARDS): red unwarded, green with the ward timer. */
  private readonly hazardChip = el('div', { class: 'hazard-chip hidden' });
  private hazardSig = '';
  private hazardTip: { title: string; lines: string[]; color?: string } | null = null;
  private readonly smithJob = el('div', { class: 'sm-hud hidden' });
  private smithSig = '';
  /** Settlement alert chip (living NPCs, npcAi.ts): name, distance + direction, monsters left. */
  private readonly settleArrow = el('span', { class: 'settle-arrow', text: '➤' });
  private readonly settleText = el('span', { class: 'settle-text' });
  private readonly settleLeft = el('span', { class: 'settle-left' });
  private readonly settleChip = el('div', { class: 'settle-chip hidden' }, [el('span', { class: 'settle-bell', text: '🔔' }), this.settleText, this.settleArrow, this.settleLeft]);
  private settle: SettlementView | null = null;
  private settleSig = '';
  private readonly targetBar = el('div', { class: 'target-bar hidden' });
  private readonly targetName = el('div', { class: 'target-name' });
  private readonly targetFill = el('div', { class: 'target-fill' });
  private readonly targetText = el('span', { class: 'target-text' });
  private readonly targetTags = el('div', { class: 'target-tags' });
  private readonly bossPhase = el('span', { class: 'boss-phase hidden' });
  private readonly resFill = el('div', { class: 'res-fill' });
  private readonly resText = el('span', { class: 'res-text' });
  private readonly resBar = el('div', { class: 'res-bar hidden' }, [this.resFill, this.resText]);
  private readonly empChip = el('span', { class: 'cls-chip emp hidden' });
  private readonly minionChip = el('span', { class: 'cls-chip hidden' });
  private readonly classRow = el('div', { class: 'class-row' }, [this.empChip, this.resBar, this.minionChip]);
  private readonly skillHost = el('div', { class: 'dock-skills' });
  private readonly buildBar = el('div', { class: 'hud-card build-bar hidden' });
  private buildSig = '';
  private classView: ClassHud = { res: null, empower: null, minions: null };
  private classSig = '';
  private targetSig = '';
  private readonly bossBar = el('div', { class: 'boss-bar hidden' });
  private readonly bossName = el('div', { class: 'boss-name' });
  private readonly bossFill = el('div', { class: 'boss-fill' });
  private readonly bossText = el('span', { class: 'boss-text' });
  private readonly invites = el('div', { class: 'invite-cards' });
  private readonly mmFold = el('button', { class: 'mm-fold', type: 'button' });
  private readonly mmHost = el('div', { class: 'mm-host' });
  private readonly dead: HTMLElement;
  private readonly respawnBtn: HTMLButtonElement;
  private readonly vignette = el('div', { class: 'hurt-vignette' });
  private hotbarSig = '';
  private bossSig = '';
  private isDead = false;
  private inv: Inventory = [];
  private mode: HudMode = 'explore';
  private readonly offPrefs: () => void;

  constructor(h: HudHandlers, username = '') {
    loadHudPrefs(username);
    setNotifier(this.notes);
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const icon = el('span', { class: 'slot-icon' });
      const qty = el('span', { class: 'slot-qty' });
      const key = el('span', { class: 'slot-key', text: keyShort(HOT_ACTIONS[i]) });
      this.hotKeys.push(key);
      const root = el('div', { class: 'slot' }, [key, icon, qty]);
      root.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        if (e.button === 0) h.onSlotClick(i);
      });
      bindTip(root, () => itemTip(this.inv[i]));
      this.hotbar.append(root);
      this.slots.push({ root, icon, qty });
    }

    this.status = new SurvivalStatusHUD({ onAwaken: () => h.onAwaken(), onCharacter: () => h.onMenu('character') });
    this.world = new WorldStatusHUD({ onPlayers: () => h.onMenu('players') });
    this.quest = new QuestTracker(() => h.onMenu('quests'), () => h.onParty());
    this.partyFrames = new PartyFrames(() => h.onParty());
    this.menu = new QuickMenu((id) => {
      if (id === 'help') h.onHelp();
      else if (id === 'admin') h.onAdmin();
      else if (id === 'hudSettings') this.settings.open();
      else if (id === 'keys') this.keySettings.open();
      else if (id === 'minimal') setHudPref('minimal', !hudPrefs.minimal);
      else h.onMenu(id);
    });

    this.roomBar = new RoomBar({ onManage: () => h.onMenu('house'), onBuild: () => h.onMenu('build'), onFund: () => h.onFund() });
    this.respawnBtn = el('button', {
      class: 'btn btn-primary btn-big',
      text: 'Hồi sinh',
      onclick: () => {
        h.onRespawn();
        this.respawnBtn.disabled = true;
        window.setTimeout(() => (this.respawnBtn.disabled = false), 1500);
      },
    });
    this.dead = el('div', { class: 'dead-overlay hidden' }, [
      el('div', { class: 'dead-card' }, [
        el('div', { class: 'dead-skull', text: '💀' }),
        el('div', { class: 'dead-title', text: 'Bạn đã gục ngã' }),
        el('div', { class: 'dead-sub', text: 'Bạn sẽ hồi sinh ở giường gần nhất hoặc trong nhà mình.' }),
        this.respawnBtn,
      ]),
    ]);
    this.bossBar.append(el('div', { class: 'boss-head' }, [this.bossName, this.bossPhase]), el('div', { class: 'boss-track' }, [this.bossFill, this.bossText]));
    this.targetBar.append(this.targetName, el('div', { class: 'target-track' }, [this.targetFill, this.targetText]), this.targetTags);
    bindTip(this.resBar, () => {
      const r = this.classView.res;
      return r ? { title: `${r.def.icon} ${r.def.name} ${Math.floor(r.value)}/${fmt(r.def.max)}`, color: r.def.color, lines: [r.def.desc, ...resourceLines(r.def)] } : null;
    });
    bindTip(this.empChip, () => {
      const e = this.classView.empower;
      return e ? { title: `${e.icon} ${e.name}`, lines: [`Đòn thường kế tiếp được cường hóa, còn ${Math.ceil(e.sec)} giây`] } : null;
    });
    bindTip(this.minionChip, () => {
      const m = this.classView.minions;
      return m ? { title: `🐾 Vật triệu hồi ${m.used}/${m.max}`, lines: ['Số chỗ đang dùng / tối đa', m.defend ? 'Lệnh: phòng thủ, chỉ đánh quái lại gần' : 'Lệnh: tấn công quái gần mình'] } : null;
    });
    const wakeBtn = el('button', { class: 'btn btn-primary', text: '☀️ Dậy', onclick: () => h.onWake() });
    this.sleepOverlay.append(el('div', { class: 'sleep-card' }, [el('div', { class: 'sleep-z', text: '💤' }), this.sleepText, el('div', { class: 'muted', text: 'Nhấn phím bất kỳ hoặc di chuyển để dậy' }), wakeBtn]));
    tapTip(this.settleChip, () => ({
      title: `🔔 ${this.settle?.name ?? ''} ${this.settle?.raid ? 'bị tấn công' : 'có quái lảng vảng'}`,
      color: this.settle?.raid ? '#ff8a7a' : '#ffd27a',
      lines: this.settle?.raid ? ['Hạ quái, băng bó người bị thương ([[interact]]) và sửa công trình ([[repair]]) để được thưởng khi làng giữ được.'] : ['Lính gác đang lo. Cẩn thận khi tới gần.'],
    }), 3500);
    tapTip(this.hazardChip, () => this.hazardTip, 3000);
    this.mmFold.addEventListener('click', (e) => {
      e.stopPropagation();
      setHudPref('minimapCollapsed', !hudPrefs.minimapCollapsed);
    });
    this.mmFold.addEventListener('mousedown', (e) => e.stopPropagation());

    this.realm = new RealmHud(this.notes, () => h.onBless());
    // Warnings strip (top-center): alerts, hazard, settlement, dusk, sticky critical notes.
    this.world.warnings.append(this.hazardChip, this.settleChip, this.notes.critical);
    const dock = el('div', { class: 'dock' }, [this.classRow, el('div', { class: 'dock-bar' }, [this.skillHost, el('span', { class: 'dock-sep' }), this.hotbar])]);
    // Left column: status card, its call, then the quest tracker (left-middle) in the same flow, so they never overlap.
    const lm = el('div', { class: 'r-lm' }, [this.quest.root, this.smithJob]);
    this.regions = {
      tl: el('div', { class: 'hud-r r-tl' }, [this.status.root, this.status.awakenBtn, lm, this.partyFrames.root]),
      tc: el('div', { class: 'hud-r r-tc' }, [this.world.root, this.bossBar, this.targetBar, this.world.warnings]),
      tr: el('div', { class: 'hud-r r-tr' }, [this.menu.root, this.roomBar.root, this.invites, this.notes.events]),
      lm,
      bc: el('div', { class: 'hud-r r-bc' }, [this.notes.feedback, this.prompt.root, this.buildBar, this.realm.root, dock]),
      br: el('div', { class: 'hud-r r-br' }, [this.mmFold, this.mmHost]),
    };
    this.root = el('div', { class: 'hud', 'data-mode': 'explore' }, [
      this.vignette,
      this.world.dangerVignette,
      this.regions.tl,
      this.regions.tc,
      this.regions.tr,
      this.regions.bc,
      this.regions.br,
      this.settings.root,
      this.keySettings.root,
      this.sleepOverlay,
      this.dead,
    ]);
    this.offBindings = onBindings(() => {
      this.hotKeys.forEach((k, i) => (k.textContent = keyShort(HOT_ACTIONS[i])));
      this.menu.applyPrefs();
    });
    this.offPrefs = onHudPrefs(() => this.applyPrefs());
  }

  private applyPrefs(): void {
    const p = hudPrefs;
    const r = this.root;
    r.style.setProperty('--hud-scale', String(p.scale));
    r.style.setProperty('--hud-alpha', String(p.opacity));
    r.dataset.mm = p.minimap;
    r.classList.toggle('minimal', p.minimal);
    r.classList.toggle('no-survival', !p.survival);
    r.classList.toggle('mm-collapsed', p.minimapCollapsed);
    this.mmFold.textContent = p.minimapCollapsed ? '🗺️' : '–';
    this.mmFold.title = p.minimapCollapsed ? withKeys('Hiện bản đồ nhỏ ([[map]]: bản đồ lớn)') : 'Thu gọn bản đồ nhỏ';
    this.status.applyPrefs();
    this.quest.applyPrefs();
    this.partyFrames.applyPrefs();
    this.menu.applyPrefs();
    this.settings.refresh();
  }

  /** HUD mode from what the game is doing (build > craft > dialogue > combat > explore). */
  setContext(c: HudContext): void {
    const m: HudMode = c.building ? 'build' : c.crafting ? 'craft' : c.dialogue ? 'dialogue' : c.combat ? 'combat' : 'explore';
    if (m === this.mode) return;
    this.mode = m;
    this.root.dataset.mode = m;
    if (m !== 'explore') this.world.closeCard();
    if (m === 'build' || m === 'craft' || m === 'dialogue') this.menu.close();
  }

  get hudMode(): HudMode {
    return this.mode;
  }

  /** Adds an entry to the ☰ menu (e.g. a panel added later, with its key). */
  addMenuEntry(e: MenuEntry): void {
    this.menu.add(e);
  }

  /** The contextual interaction line above the action bar ([] hides it). */
  setPrompt(lines: PromptLine[]): void {
    this.prompt.set(lines);
  }

  /** The house / building card under the menu (null hides it); `indoors` hides the minimap. */
  setRoom(v: RoomBarView | null, indoors: boolean): void {
    this.roomBar.set(v);
    this.root.classList.toggle('indoors', indoors);
  }

  /** Party frames and the running party quest. `me` = own account key. */
  setParty(p: PartyView | null, me: string): void {
    this.partyFrames.set(p, me);
    this.quest.setParty(p?.quest ?? null);
  }

  /** Build mode bar (null hides it). */
  setBuild(v: BuildView | null): void {
    const sig = v ? `${v.name}|${v.why}|${v.note}|${v.actions.map((a) => a.label).join()}|${v.cost.map((c) => `${c.item}${c.have}`).join()}` : '';
    if (sig === this.buildSig) return;
    this.buildSig = sig;
    this.buildBar.classList.toggle('hidden', !v);
    if (!v) return;
    const cost = v.cost.map((c) => {
      const ico = el('span', { class: 'bb-ico' });
      setItemIcon(ico, c.item);
      return el('span', { class: `bb-cost${c.have < c.need ? ' no' : ''}`, title: `${ITEMS[c.item].name}: cần ${c.need}, có ${c.have}` }, [ico, el('b', { text: `${c.need}` }), el('small', { text: `/${c.have}` })]);
    });
    this.buildBar.replaceChildren(
      el('div', { class: 'bb-head' }, [el('span', { class: 'bb-big', text: v.icon }), el('b', { text: v.name }), el('span', { class: 'bb-costs' }, cost)]),
      el('div', { class: `bb-state${v.why ? ' no' : v.why === '' ? ' ok' : ''}`, text: v.why ? `✖ ${v.why}` : v.note ?? (v.why === null ? 'Chọn ô muốn đặt' : '✔ Đặt được ở đây') }),
      el('div', { class: 'bb-keys' }, v.actions.map((a) => el('button', { class: 'bb-act', type: 'button', onclick: () => a.run() }, [a.key ? el('kbd', { text: a.key }) : '', a.label]))),
    );
  }

  /** Thirst, rest, body temperature, wetness, conditions; weather goes to the clock pill. */
  setSurvival(v: SurvivalView): void {
    this.status.setSurvival(v);
    this.world.setWeather(v.weather, v.weatherLeft, v.fastNight, v.underground, v.indoors);
  }

  /** Sleeping overlay (null hides it). */
  setSleeping(kind: 'bed' | 'tent' | null, fastNight: boolean): void {
    const sig = `${kind ?? ''}|${fastNight}`;
    if (sig === this.sleepSig) return;
    this.sleepSig = sig;
    this.sleepOverlay.classList.toggle('hidden', !kind);
    if (kind) this.sleepText.textContent = `💤 Đang ngủ${kind === 'tent' ? ' trong lều' : ''}…${fastNight ? ' Mọi người đều ngủ: đêm trôi nhanh ⏩' : ''}`;
  }

  /** "!" on the changelog entry while the changelog has an unseen version. */
  setChangelogNew(on: boolean): void {
    this.menu.setBadge('changelog', on ? 'mới' : '');
  }

  /** An attack or a dodge failed for stamina. */
  blinkStamina(): void {
    this.status.blinkStamina();
  }

  setBars(hp: number, maxHp: number, hunger: number, maxHunger: number, stamina: number, maxStamina: number, shield = 0): void {
    this.status.setBars(hp, maxHp, hunger, maxHunger, stamina, maxStamina, shield);
    this.root.classList.toggle('needs-low', this.status.needsLow);
  }

  setLevel(level: number, xp: number, xpNext: number): void {
    this.status.setLevel(level, xp, xpNext);
  }

  setTalentPoints(n: number): void {
    this.menu.setBadge('talents', n > 0 ? String(n) : '');
  }

  /** Unspent attribute points (badge on Nhân vật). */
  setAttrPoints(n: number): void {
    this.menu.setBadge('character', n > 0 ? String(n) : '');
  }

  setSkillPoints(n: number): void {
    this.menu.setBadge('skills', n > 0 ? String(n) : '');
  }

  /** Class resource bar, empowered hit, minions (above the action bar). */
  setClassHud(v: ClassHud): void {
    this.classView = v;
    const r = v.res;
    const full = !!r && r.value >= r.def.max;
    const sig = `${r ? `${r.def.name}${Math.floor(r.value * 10)}/${r.def.max}` : ''}|${v.empower ? `${v.empower.icon}${Math.ceil(v.empower.sec)}` : ''}|${v.minions ? `${v.minions.used}/${v.minions.max}${v.minions.defend}` : ''}`;
    if (sig === this.classSig) return;
    this.classSig = sig;
    this.resBar.classList.toggle('hidden', !r);
    this.resBar.classList.toggle('full', full);
    if (r) {
      this.resBar.style.setProperty('--res', r.def.color);
      this.resFill.style.width = `${Math.min(100, (r.value / Math.max(1, r.def.max)) * 100)}%`;
      this.resText.textContent = `${r.def.icon} ${r.def.name} ${Math.floor(r.value)}/${fmt(r.def.max)}`;
    }
    this.empChip.classList.toggle('hidden', !v.empower);
    if (v.empower) this.empChip.textContent = `${v.empower.icon} ${Math.ceil(v.empower.sec)}s`;
    const m = v.minions;
    this.minionChip.classList.toggle('hidden', !m || (!m.max && !m.used));
    if (m) this.minionChip.textContent = `🐾 ${m.used}/${m.max} ${m.defend ? '🛡️' : '⚔️'}`;
    this.classRow.classList.toggle('hidden', !r && !v.empower && !(m && (m.max || m.used)));
  }

  /** The class trial of the nearest evolution (null = none open or done): second line of the quest tracker. */
  setTrial(n: NeedLine | null): void {
    this.quest.setTrial(n);
  }

  /** Class icon + class rank crest next to the level (null = Survivor); `evo`: an evolution can be done now. */
  setClass(cls: ClassId | null, rank: Tier | null, evo: boolean, title: string): void {
    this.status.setClass(cls, rank, evo, title);
    this.menu.setBadge('tree', evo ? '✨' : '');
  }

  /** The call under the status card: 'awaken', 'spin', 'evolve'. */
  setAwaken(what: 'awaken' | 'spin' | 'evolve' | null): void {
    this.status.setAwaken(what);
  }

  /** The skill bar (ui/skills.ts) goes left of the item hotbar in the action dock. */
  setSkillBar(node: HTMLElement): void {
    this.skillHost.replaceChildren(node, this.realm.slot);
  }

  /** Current target bar (null hides it). */
  setTarget(t: TargetView | null): void {
    const sig = t ? `${t.name}|${Math.ceil(t.hp)}|${t.maxHp}|${t.enraged}|${t.lv}|${t.tier}|${t.mods?.join()}|${t.st?.join()}|${t.phase}` : '';
    if (sig === this.targetSig) return;
    this.targetSig = sig;
    this.targetBar.classList.toggle('hidden', !t);
    if (!t) return;
    this.targetBar.classList.toggle('boss', t.boss);
    this.targetBar.classList.toggle('enraged', t.enraged);
    const tier = t.tier ? MONSTER_TIERS[t.tier] : null;
    this.targetBar.classList.toggle('tiered', !!tier);
    this.targetBar.style.setProperty('--tier', tier?.color ?? '');
    this.targetName.replaceChildren(
      el('span', { text: `${t.enraged ? '😡 ' : '🎯 '}${t.name}` }),
      t.lv ? el('span', { class: 'target-lv', text: `Lv ${t.lv}` }) : '',
      tier ? el('span', { class: 'target-tier', text: tier.name }) : '',
      t.phase ? el('span', { class: 'target-phase', text: `P${t.phase}` }) : '',
    );
    const tags: HTMLElement[] = [];
    for (const m of t.mods ?? []) {
      const d = MONSTER_MODS[m];
      if (!d) continue;
      const e = el('span', { class: 'target-mod', text: `${d.icon} ${d.name}` });
      bindTip(e, () => ({ title: `${d.icon} ${d.name}`, lines: [d.desc] }));
      tags.push(e);
    }
    for (const id of t.st ?? []) {
      const d = STATUSES[id];
      if (!d) continue;
      const e = el('span', { class: `target-st ${d.buff ? 'buff' : 'debuff'}`, text: d.icon });
      e.style.borderColor = d.color;
      bindTip(e, () => ({ title: `${d.icon} ${d.name}`, color: d.color }));
      tags.push(e);
    }
    this.targetTags.replaceChildren(...tags);
    this.targetTags.classList.toggle('hidden', !tags.length);
    this.targetFill.style.width = `${Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100))}%`;
    this.targetText.textContent = `${Math.max(0, Math.ceil(t.hp))} / ${t.maxHp}`;
  }

  get hasTarget(): boolean {
    return !this.targetBar.classList.contains('hidden') || !this.bossBar.classList.contains('hidden');
  }

  /** Buffs / debuffs in the effects row of the status card. */
  setStatus(chips: StatusChip[]): void {
    this.status.setStatus(chips);
  }

  setHotbar(inv: Inventory, sel: number): void {
    this.inv = inv;
    let sig = `${sel}|`;
    // Ranged weapons (bow) show the ammo left anywhere in the bag instead of a stack count.
    const ammo: ({ icon: string; n: number } | null)[] = [];
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const s = inv[i];
      const ranged = rangedOf(s?.item ?? null);
      // The druid's staff shoots magic bolts: no ammo, no counter.
      const a = ranged?.ammo ? { icon: ITEMS[ranged.ammo].icon, n: countItem(inv, ranged.ammo) } : null;
      ammo.push(a);
      sig += s ? `${s.item}:${s.qty}:${s.lvl ?? 0}:${s.rar ?? 0}:${a ? a.n : ''}:${slotExtraSig(s)},` : '-,';
    }
    if (sig === this.hotbarSig) return;
    this.hotbarSig = sig;
    this.slots.forEach((s, i) => {
      renderSlot(s.icon, s.qty, inv[i]);
      const a = ammo[i];
      if (a) {
        s.qty.textContent = a.n >= 1000 ? `${Math.floor(a.n / 1000)}k` : String(a.n);
        s.qty.title = `${a.icon} ${a.n}`;
      }
      s.qty.classList.toggle('ammo', !!a);
      s.qty.classList.toggle('empty', !!a && a.n <= 0);
      s.root.classList.toggle('selected', i === sel);
      s.root.classList.toggle('vacant', !inv[i]);
    });
  }

  setClock(text: string, cls: 'day' | 'night' | 'blood'): void {
    this.world.setClock(text, cls);
  }

  /** Day/night countdown: a short timer in the clock pill, the full lines in its card, a dusk warning near dark. */
  setCountdown(main: string, sub: string | null, cls: 'day' | 'night' | 'blood', left = 0, night = false): void {
    this.world.setCountdown({ main, sub, cls, left, night });
  }

  /** HUD alerts (SelfState.alerts): one icon each in the warnings strip, a soft red screen edge on danger. */
  setAlerts(ids: readonly AlertId[] | undefined): void {
    this.world.setAlerts(ids);
  }

  /** Zone hazard chip; null hides it. */
  setHazard(v: HazardView | null): void {
    const sig = v ? `${v.icon}|${v.text}|${v.state}|${v.tip.lines.join('|')}` : '';
    if (sig === this.hazardSig) return;
    this.hazardSig = sig;
    this.hazardChip.classList.toggle('hidden', !v);
    if (!v) return;
    this.hazardTip = v.tip;
    this.hazardChip.className = `hazard-chip${v.state === 'danger' ? ' danger' : v.state === 'warded' ? ' warded' : ''}`;
    this.hazardChip.replaceChildren(el('span', { class: 'hz-ico', text: v.icon }), el('span', { text: v.text }));
  }

  /** Durability warnings and items kept for a full bag: in the effects row of the status card. */
  setGearWarnings(list: GearWarning[], owed: number): void {
    this.status.setGearWarnings(list, owed);
  }

  /** The running smithing job while no building panel is open. */
  setSmithJob(j: { item: ItemId | null; left: number; sec: number } | null): void {
    const sig = j ? `${j.item}|${Math.ceil(j.left)}` : '';
    if (sig === this.smithSig) return;
    const fresh = !this.smithSig || !this.smithSig.startsWith(`${j?.item}|`);
    this.smithSig = sig;
    this.smithJob.classList.toggle('hidden', !j);
    if (!j) return;
    if (fresh || !this.smithJob.childNodes.length) {
      const ico = el('span', { class: 'gw-ico' });
      setItemIcon(ico, j.item);
      this.smithJob.replaceChildren(ico, el('span'), el('div', { class: 'sm-hud-track' }, [el('div', { class: 'sm-job-fill' })]));
    }
    this.smithJob.children[1].textContent = `Đang làm · ${Math.ceil(j.left)} giây`;
    (this.smithJob.querySelector('.sm-job-fill') as HTMLElement).style.width = `${Math.round((1 - j.left / Math.max(0.1, j.sec)) * 100)}%`;
  }

  /** The alerted settlement (null = none): one compact chip in the warnings strip; details in the tooltip. */
  setSettlement(v: SettlementView | null): void {
    this.settle = v;
    const deg8 = v ? Math.round((v.dir * 180) / Math.PI / 5) * 5 : 0;
    const sig = v ? `${v.name}|${v.raid}|${v.left}|${v.total}|${Math.round(v.dist)}|${deg8}|${v.inside}|${v.more}` : '';
    if (sig === this.settleSig) return;
    const fresh = !this.settleSig;
    this.settleSig = sig;
    this.settleChip.classList.toggle('hidden', !v);
    if (!v) return;
    this.settleChip.classList.toggle('raid', v.raid);
    if (fresh) {
      this.settleChip.classList.remove('new');
      void this.settleChip.offsetWidth;
      this.settleChip.classList.add('new');
    }
    this.settleText.textContent = v.name;
    this.settleArrow.classList.toggle('hidden', v.inside);
    this.settleArrow.style.transform = `rotate(${deg8}deg)`;
    this.settleLeft.textContent = `${v.inside ? '' : `${Math.round(v.dist)} m · `}👹 ${v.raid && v.total ? `${v.left}/${v.total}` : v.left}${v.more ? ` · +${v.more}` : ''}`;
  }

  /** Story tracker (left-middle). */
  setStory(v: StoryView | null): void {
    this.quest.setStory(v);
  }

  /** Extra widget with the environment info (e.g. the dungeon box): top-center, in the warnings strip. */
  addTopRight(node: HTMLElement): void {
    this.world.warnings.prepend(node);
  }

  /** The minimap (bottom-right region; size and fold from the HUD settings). */
  addOverlay(node: HTMLElement): void {
    this.mmHost.append(node);
  }

  /** Innate talent shown on the level tooltip (null = none). */
  setInnate(text: string | null, _icon = '🎡'): void {
    this.status.setInnate(text);
  }

  setBloodBadge(text: string | null): void {
    this.world.setBlood(text);
  }

  setOnline(n: number): void {
    this.world.setOnline(n);
  }

  setPing(ms: number | null): void {
    this.world.setPing(ms);
  }

  setAdmin(isAdmin: boolean): void {
    this.menu.setAdmin(isAdmin);
  }

  /** Old bottom hint line: now the F line of the interaction prompt (Game.promptView). Kept for callers. */
  setMode(_text: string | null): void {
    /* merged into setPrompt */
  }

  /** Boss health bar, top-center under the clock (null hides it). */
  setBoss(boss: { name: string; hp: number; maxHp: number; phase?: number } | null): void {
    const sig = boss ? `${boss.name}|${Math.ceil(boss.hp)}|${boss.maxHp}|${boss.phase ?? 0}` : '';
    if (sig === this.bossSig) return;
    this.bossSig = sig;
    this.bossBar.classList.toggle('hidden', !boss);
    document.body.classList.toggle('boss-active', !!boss);
    if (!boss) return;
    this.bossName.textContent = `👹 ${boss.name}`;
    this.bossPhase.textContent = boss.phase ? `Giai đoạn ${boss.phase}/3` : '';
    this.bossPhase.classList.toggle('hidden', !boss.phase);
    this.bossBar.dataset.phase = String(boss.phase ?? 0);
    this.bossFill.style.width = `${Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100))}%`;
    this.bossText.textContent = `${Math.ceil(boss.hp)} / ${boss.maxHp}`;
  }

  setDead(dead: boolean): void {
    if (dead === this.isDead) return;
    this.isDead = dead;
    this.dead.classList.toggle('hidden', !dead);
    if (dead) this.respawnBtn.disabled = false;
  }

  /** Opens the ☰ menu (touch ☰ button). */
  toggleMenu(): void {
    this.menu.toggle();
  }

  /** Closes the ☰ card, the clock card and the HUD settings (Esc). */
  closePopups(): boolean {
    const was = this.menu.isOpen || this.settings.isOpen || this.keySettings.isOpen;
    this.menu.close();
    this.settings.close();
    this.keySettings.close();
    this.world.closeCard();
    return was;
  }

  /**
   * Invitation card (top-right): town invites (they also stay in the town panel) and trade invites.
   * Disappears after card.ttlMs.
   */
  showInvite(card: InviteCard): void {
    if (card.key) {
      for (const c of Array.from(this.invites.children)) if (c instanceof HTMLElement && c.dataset.key === card.key) c.remove();
    }
    const root = el('div', { class: 'invite-card' });
    root.dataset.kind = card.kind;
    if (card.key) root.dataset.key = card.key;
    const close = () => {
      root.classList.add('hide');
      window.setTimeout(() => root.remove(), 300);
    };
    const ttl = card.ttlMs ?? INVITE_CARD_MS;
    const left = el('small', { class: 'invite-left' });
    const end = performance.now() + ttl;
    const tick = () => (left.textContent = `còn ${Math.max(0, Math.ceil((end - performance.now()) / 1000))} giây`);
    tick();
    const timer = window.setInterval(() => (root.isConnected ? tick() : window.clearInterval(timer)), 500);
    root.append(
      el('div', { class: 'invite-title' }, [card.title, left]),
      el('div', { class: 'invite-body' }, card.body),
      el('div', { class: 'invite-actions' }, [
        el('button', {
          class: 'btn btn-primary btn-small',
          text: 'Đồng ý',
          onclick: () => {
            card.onAccept();
            close();
          },
        }),
        el('button', {
          class: 'btn btn-small',
          text: 'Từ chối',
          onclick: () => {
            card.onDecline();
            close();
          },
        }),
      ]),
    );
    root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.invites.append(root);
    while (this.invites.childElementCount > 3) this.invites.firstElementChild?.remove();
    window.setTimeout(close, ttl);
  }

  /** Removes the invitation cards of one kind (all when kind is missing). */
  clearInvites(kind?: InviteKind, key?: string): void {
    if (!kind) {
      this.invites.replaceChildren();
      return;
    }
    for (const c of Array.from(this.invites.children)) if (c instanceof HTMLElement && c.dataset.kind === kind && (!key || c.dataset.key === key)) c.remove();
  }

  /** Red screen-edge flash when the own player takes damage. */
  hurt(): void {
    this.vignette.classList.remove('flash');
    void this.vignette.offsetWidth; // restart the CSS animation
    this.vignette.classList.add('flash');
  }

  destroy(): void {
    document.body.classList.remove('boss-active');
    this.offPrefs();
    this.menu.destroy();
    this.settings.destroy();
    this.keySettings.destroy();
    this.offBindings();
    this.notes.destroy();
    setNotifier(null);
  }
}
