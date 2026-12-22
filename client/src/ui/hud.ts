/**
 * Always-visible HUD: stat bars + level/XP, hotbar, clock / online / ping, side menu, mode bar,
 * Blood Moon badge, alert icons (SelfState.alerts) with a soft red screen edge, boss bar, current-target bar, combat dock (status chips + skill bar, above the
 * hotbar), invite cards (town, trade), death overlay, hurt vignette. Everything sits inside the square game view and
 * is never moved by the camera or the zoom.
 */
import {
  ALERTS,
  BODY_COLD,
  BODY_HOT,
  BODY_NORMAL,
  CLASSES,
  COND_INFO,
  HOTBAR_SIZE,
  ITEMS,
  MONSTER_MODS,
  MONSTER_TIERS,
  REST_MAX,
  STATUSES,
  WEATHERS,
  ESSENCE_PER_LEVEL,
  countItem,
  rangedOf,
} from '../../../shared/index';
import type { AlertId, ClassId, Inventory, ItemId, MonsterMod, MonsterTier, NeedLine, ResourceDef, StatusId, SurvivalCond, Tier, WeatherKind } from '../../../shared/index';
import { workPlace } from './where';
import { el } from '../util/dom';
import { setItemIcon } from './itemCard';
import { itemTip, renderSlot, slotExtraSig } from './items';
import { fmt, resourceLines } from './classText';
import { rankEmblem } from './tier';
import { bindTip, hideTip, showTip } from './tooltip';
import './trade.css';
import './survival.css';
import './atlas.css';

/** A held or worn piece with little or no durability left. */
export interface GearWarning {
  item: ItemId;
  left: number;
  max: number;
  where: string;
}

export type MenuId = 'inventory' | 'character' | 'build' | 'talents' | 'skills' | 'house' | 'town' | 'players' | 'market' | 'shop' | 'map' | 'quests' | 'journal' | 'changelog';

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
}

/** Class mechanics above the skill bar (SelfState res, empower, minions). */
export interface ClassHud {
  res: { def: ResourceDef; value: number } | null;
  /** The next normal hit is empowered by this skill. */
  empower: { icon: string; name: string; sec: number } | null;
  minions: { used: number; max: number; defend?: boolean } | null;
}

interface Bar {
  root: HTMLElement;
  fill: HTMLElement;
  text: HTMLElement;
  sig: string;
}

interface SlotEl {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
}

const MENU: { id: MenuId; icon: string; label: string; key: string }[] = [
  { id: 'inventory', icon: '🎒', label: 'Túi đồ', key: 'I' },
  { id: 'character', icon: '🧙', label: 'Nhân vật', key: 'O' },
  { id: 'build', icon: '🏗', label: 'Xây dựng', key: 'C' },
  { id: 'talents', icon: '⭐', label: 'Thiên phú', key: 'T' },
  { id: 'skills', icon: '⚔️', label: 'Kỹ năng', key: 'J' },
  { id: 'house', icon: '🏠', label: 'Lõi nhà', key: 'E' },
  { id: 'town', icon: '🏘️', label: 'Thành', key: 'G' },
  { id: 'players', icon: '👥', label: 'Người chơi', key: 'P' },
  { id: 'market', icon: '🏪', label: 'Chợ', key: 'K' },
  { id: 'shop', icon: '🛍️', label: 'Thương nhân', key: 'B' },
  { id: 'map', icon: '🗺️', label: 'Bản đồ', key: 'M' },
  { id: 'quests', icon: '📜', label: 'Nhiệm vụ', key: 'L' },
  { id: 'journal', icon: '📔', label: 'Nhật ký', key: 'N' },
];

/** Survival readout (SelfState + TimeState, survival 2026-12-18). */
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
}

/** "37,2" (one decimal, Vietnamese comma). */
function deg(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
}

function mmssShort(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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

function makeBar(icon: string, label: string, cls: string): Bar {
  const fill = el('div', { class: 'bar-fill' });
  const text = el('span', { class: 'bar-text' });
  const root = el('div', { class: `bar ${cls}` }, [
    el('span', { class: 'bar-icon', text: icon }),
    el('div', { class: 'bar-track' }, [fill, el('span', { class: 'bar-label', text: label }), text]),
  ]);
  return { root, fill, text, sig: '' };
}

function setBar(b: Bar, value: number, max: number, extra = 0): void {
  const v = Math.max(0, Math.round(value));
  const m = Math.max(1, Math.round(max));
  const sig = `${v}/${m}${extra > 0 ? ` +${extra}🛡️` : ''}`;
  if (sig === b.sig) return;
  b.sig = sig;
  b.fill.style.width = `${Math.min(100, (v / m) * 100)}%`;
  b.text.textContent = sig;
  b.root.classList.toggle('low', v / m <= 0.25);
}

export type InviteKind = 'town' | 'trade';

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

/** A small combat status chip above the skill bar (focus, slowed…). */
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

export class Hud {
  readonly root: HTMLElement;
  private readonly hp = makeBar('❤', 'Máu', 'bar-hp');
  /** Absorb shield over the hp bar. */
  private readonly shieldFill = el('div', { class: 'bar-shield' });
  private readonly hunger = makeBar('🍗', 'Đói', 'bar-hunger');
  private readonly stamina = makeBar('⚡', 'Thể lực', 'bar-stamina');
  private readonly thirst = makeBar('💧', 'Nước', 'bar-thirst');
  private readonly rest = makeBar('🥱', 'Tỉnh táo', 'bar-rest');
  private readonly survRow = el('div', { class: 'surv-row' });
  private readonly tempChip = el('span', { class: 'surv-chip surv-temp' });
  private readonly wetChip = el('span', { class: 'surv-chip surv-wet hidden' });
  private readonly condRow = el('span', { class: 'surv-conds' });
  private readonly weatherBadge = el('div', { class: 'weather-badge hidden' });
  private readonly sleepOverlay = el('div', { class: 'sleep-overlay hidden' });
  private readonly sleepText = el('div', { class: 'sleep-text' });
  private readonly changelogDot = el('span', { class: 'menu-dot hidden', text: '!' });
  private surv: SurvivalView | null = null;
  private survSig = '';
  private sleepSig = '';
  private readonly level = el('span', { class: 'level-badge' });
  private readonly xpFill = el('div', { class: 'xp-fill' });
  private readonly xpText = el('span', { class: 'xp-text' });
  private readonly innateChip = el('span', { class: 'innate-chip hidden' });
  private readonly slots: SlotEl[] = [];
  private readonly clock = el('span', { class: 'info-item clock' });
  private readonly online = el('span', { class: 'info-item' });
  private readonly ping = el('span', { class: 'info-item' });
  private readonly bloodBadge = el('div', { class: 'blood-badge hidden' });
  /** Build mode 2026-12-18: SelfState.alerts as icons (build.ts ALERTS) under the bars. */
  private readonly alertRow = el('div', { class: 'alert-row hidden' });
  /** Worn-out gear and items the server keeps for a full bag. */
  private readonly gearRow = el('div', { class: 'alert-row gear-row hidden' });
  private gearSig = '';
  /** Zone hazard chip (rework phase 5, zones.ts HAZARDS): red unwarded, green with the ward timer. */
  private readonly hazardChip = el('div', { class: 'hazard-chip hidden' });
  private hazardSig = '';
  private hazardTip: { title: string; lines: string[]; color?: string } | null = null;
  private readonly smithJob = el('div', { class: 'sm-hud hidden' });
  private smithSig = '';
  private alertSig = '';
  /** Settlement alert chip (living NPCs, npcAi.ts): name, distance + direction, monsters left. */
  private readonly settleArrow = el('span', { class: 'settle-arrow', text: '➤' });
  private readonly settleText = el('span', { class: 'settle-text' });
  private readonly settleLeft = el('span', { class: 'settle-left' });
  private readonly settleChip = el('div', { class: 'settle-chip hidden' }, [el('span', { class: 'settle-bell', text: '🔔' }), this.settleText, this.settleArrow, this.settleLeft]);
  private settle: SettlementView | null = null;
  private settleSig = '';
  private readonly adminBtn: HTMLButtonElement;
  private readonly talentDot = el('span', { class: 'menu-dot hidden' });
  private readonly skillDot = el('span', { class: 'menu-dot hidden' });
  private readonly targetBar = el('div', { class: 'target-bar hidden' });
  private readonly targetName = el('div', { class: 'target-name' });
  private readonly targetFill = el('div', { class: 'target-fill' });
  private readonly targetText = el('span', { class: 'target-text' });
  private readonly targetTags = el('div', { class: 'target-tags' });
  private readonly attrDot = el('span', { class: 'menu-dot hidden' });
  private readonly classChip = el('span', { class: 'class-chip hidden' });
  private attrPts = -1;
  private readonly awakenBtn: HTMLButtonElement;
  private clsSig = '?';
  private readonly bossPhase = el('span', { class: 'boss-phase hidden' });
  private readonly statusRow = el('div', { class: 'status-chips' });
  private readonly combatDock = el('div', { class: 'combat-dock' });
  private readonly resFill = el('div', { class: 'res-fill' });
  private readonly resText = el('span', { class: 'res-text' });
  private readonly resBar = el('div', { class: 'res-bar hidden' }, [this.resFill, this.resText]);
  private readonly empChip = el('span', { class: 'cls-chip emp hidden' });
  private readonly minionChip = el('span', { class: 'cls-chip hidden' });
  private readonly classRow = el('div', { class: 'class-row' }, [this.empChip, this.resBar, this.minionChip]);
  private classView: ClassHud = { res: null, empower: null, minions: null };
  private classSig = '';
  private readonly trial = el('div', { class: 'trial-line hidden' });
  private trialSig = '';
  private targetSig = '';
  private statusSig = '';
  private skillPts = -1;
  private chips: StatusChip[] = [];
  private readonly chipEls = new Map<string, HTMLElement>();
  private readonly modeBar = el('div', { class: 'mode-bar hidden' });
  private readonly bossBar = el('div', { class: 'boss-bar hidden' });
  private readonly bossName = el('div', { class: 'boss-name' });
  private readonly bossFill = el('div', { class: 'boss-fill' });
  private readonly bossText = el('span', { class: 'boss-text' });
  private readonly invites = el('div', { class: 'invite-cards' });
  private readonly countdown = el('div', { class: 'countdown hidden' });
  private readonly countMain = el('div', { class: 'countdown-main' });
  private readonly countSub = el('div', { class: 'countdown-sub' });
  private readonly dangerVignette = el('div', { class: 'danger-vignette hidden' });
  private readonly story = el('div', { class: 'story-card hidden' });
  private readonly storyHead = el('div', { class: 'story-head' });
  private readonly storyHint = el('div', { class: 'story-hint' });
  private readonly storyProg = el('div', { class: 'story-progress' });
  private readonly storyFill = el('div', { class: 'story-fill' });
  private readonly storyProgText = el('span', { class: 'story-progress-text' });
  private readonly storyReward = el('div', { class: 'story-reward' });
  private readonly topRight: HTMLElement;
  private countSig = '';
  private storySig = '';
  private storyIndex = -1;
  private readonly dead: HTMLElement;
  private readonly respawnBtn: HTMLButtonElement;
  private readonly vignette = el('div', { class: 'hurt-vignette' });
  private hotbarSig = '';
  private levelSig = '';
  private clockText = '';
  private onlineN = -1;
  private pingText = '';
  private modeText = '';
  private bloodText = '';
  private bossSig = '';
  private talentPts = -1;
  private isDead = false;
  private inv: Inventory = [];
  private innate: string | null = null;

  constructor(h: HudHandlers) {
    const hotbar = el('div', { class: 'hotbar' });
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const icon = el('span', { class: 'slot-icon' });
      const qty = el('span', { class: 'slot-qty' });
      const root = el('div', { class: 'slot' }, [el('span', { class: 'slot-key', text: String(i + 1) }), icon, qty]);
      root.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        if (e.button === 0) h.onSlotClick(i);
      });
      bindTip(root, () => itemTip(this.inv[i]));
      hotbar.append(root);
      this.slots.push({ root, icon, qty });
    }

    bindTip(this.innateChip, () => (this.innate ? { title: '🎡 Thiên phú từ vòng quay thức tỉnh', lines: [this.innate, 'Bậc gốc: không mất khi tẩy thiên phú'] } : null));
    bindTip(this.level, () => ({
      title: this.level.textContent ?? '',
      lines: [
        ...(this.innate ? [`🎡 Vòng quay: ${this.innate}`] : []),
        `Mỗi lần lên cấp: +${ESSENCE_PER_LEVEL} ✨ tinh hoa thiên phú (bảng Thiên phú, T)`,
      ],
    }));

    const menu = el('div', { class: 'side-menu' });
    for (const m of MENU) {
      const btn = el('button', { class: 'menu-btn', title: `${m.label} (${m.key})`, onclick: () => h.onMenu(m.id) }, [
        el('span', { class: 'menu-icon', text: m.icon }),
        el('span', { class: 'menu-label', text: m.label }),
        el('kbd', { text: m.key }),
      ]);
      if (m.id === 'talents') btn.append(this.talentDot);
      if (m.id === 'skills') btn.append(this.skillDot);
      if (m.id === 'character') btn.append(this.attrDot);
      menu.append(btn);
    }

    this.adminBtn = el('button', { class: 'btn btn-small hidden', text: '⚙ Admin', onclick: () => h.onAdmin() });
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
        el('div', { class: 'dead-sub', text: 'Bạn sẽ hồi sinh ở giường gần nhất hoặc Lõi nhà.' }),
        this.respawnBtn,
      ]),
    ]);
    this.bossBar.append(el('div', { class: 'boss-head' }, [this.bossName, this.bossPhase]), el('div', { class: 'boss-track' }, [this.bossFill, this.bossText]));
    this.targetBar.append(this.targetName, el('div', { class: 'target-track' }, [this.targetFill, this.targetText]), this.targetTags);
    this.awakenBtn = el('button', { class: 'awaken-hint hidden', type: 'button', onclick: () => h.onAwaken() }, [
      el('span', { class: 'awaken-hint-icon', text: '✨' }),
      el('span', {}, [el('b', { text: 'Thức tỉnh' }), el('small', { text: 'Chọn lớp của bạn' })]),
    ]);
    this.awakenBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    this.classChip.classList.add('clickable');
    this.classChip.addEventListener('click', () => h.onMenu('character'));
    this.combatDock.append(this.statusRow, this.classRow);
    this.hp.fill.after(this.shieldFill);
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

    this.online.classList.add('clickable');
    this.online.addEventListener('click', () => h.onMenu('players'));

    this.countdown.append(this.countMain, this.countSub);
    this.storyProg.append(this.storyFill, this.storyProgText);
    this.story.append(this.storyHead, this.storyHint, this.storyProg, this.storyReward);
    // Phones show the card folded (title + progress); a tap opens and folds it.
    this.story.addEventListener('click', () => this.story.classList.toggle('open'));
    this.topRight = el('div', { class: 'top-right' }, [
      el('div', { class: 'info' }, [this.clock, this.online, this.ping]),
      this.countdown,
      this.weatherBadge,
      this.bloodBadge,
      el('div', { class: 'top-buttons' }, [this.adminBtn, el('button', { class: 'btn btn-small', text: '❓ Trợ giúp (H)', onclick: () => h.onHelp() })]),
      this.invites,
    ]);

    bindTip(this.tempChip, () => {
      const v = this.surv;
      if (!v) return null;
      const lines = [`Cảm giác: ${deg(v.feels)}°C`];
      if (!v.underground) lines.push(`Ngoài trời: ${deg(v.env)}°C (${WEATHERS[v.weather].name})`);
      lines.push(`Bình thường ${deg(BODY_NORMAL)}°C · dưới ${deg(BODY_COLD)}°C là lạnh, trên ${deg(BODY_HOT)}°C là nóng`);
      lines.push('Áo ấm, lửa trại, ở trong nhà (sàn có mái) làm ấm hơn; ướt mưa làm lạnh hơn');
      return { title: `🌡️ Thân nhiệt ${deg(v.temp)}°C`, lines };
    });
    bindTip(this.wetChip, () => (this.surv ? { title: `💦 Ướt ${Math.round(this.surv.wet)}%`, lines: ['Ướt làm lạnh hơn. Hong khô gần lửa trại, vào trong nhà, mặc áo mưa'] } : null));
    bindTip(this.weatherBadge, () => {
      const v = this.surv;
      if (!v) return null;
      const w = WEATHERS[v.weather];
      const lines = [w.desc, `Có thể đổi sau ~${mmssShort(v.weatherLeft)}`];
      if (v.fastNight) lines.push('⏩ Mọi người đều đang ngủ: đêm trôi nhanh');
      return { title: `${w.icon} ${w.name}`, lines };
    });
    this.survRow.append(this.tempChip, this.wetChip, this.condRow);
    const wakeBtn = el('button', { class: 'btn btn-primary', text: '☀️ Dậy', onclick: () => h.onWake() });
    this.sleepOverlay.append(el('div', { class: 'sleep-card' }, [el('div', { class: 'sleep-z', text: '💤' }), this.sleepText, el('div', { class: 'muted', text: 'Nhấn phím bất kỳ hoặc di chuyển để dậy' }), wakeBtn]));
    const clBtn = el('button', { class: 'btn btn-small btn-changelog', text: '📰', title: 'Có gì mới', onclick: () => h.onMenu('changelog') }, [this.changelogDot]);
    this.topRight.querySelector('.top-buttons')?.prepend(clBtn);

    const settleTip = () => ({
      title: `🔔 ${this.settle?.name ?? ''} ${this.settle?.raid ? 'bị tấn công' : 'có quái lảng vảng'}`,
      color: this.settle?.raid ? '#ff8a7a' : '#ffd27a',
      lines: this.settle?.raid ? ['Hạ quái, băng bó người bị thương (E) và sửa công trình (R) để được thưởng khi làng giữ được.'] : ['Lính gác đang lo. Cẩn thận khi tới gần.'],
    });
    bindTip(this.settleChip, settleTip);
    this.settleChip.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse') return;
      ev.stopPropagation();
      const r = this.settleChip.getBoundingClientRect();
      showTip(r.left, r.bottom, settleTip());
      window.setTimeout(hideTip, 3500);
    });
    this.root = el('div', { class: 'hud' }, [
      this.smithJob,
      this.vignette,
      this.dangerVignette,
      el('div', { class: 'bars' }, [
        this.hp.root,
        this.hunger.root,
        this.thirst.root,
        this.stamina.root,
        this.rest.root,
        this.survRow,
        this.alertRow,
        this.gearRow,
        this.hazardChip,
        this.settleChip,
        el('div', { class: 'xp-row' }, [this.classChip, this.level, el('div', { class: 'xp-track' }, [this.xpFill, this.xpText]), this.innateChip]),
        this.awakenBtn,
        this.trial,
        this.story,
        this.bossBar,
        this.targetBar,
      ]),
      this.topRight,
      menu,
      this.modeBar,
      this.combatDock,
      hotbar,
      this.sleepOverlay,
      this.dead,
    ]);
  }

  /** Thirst, rest, body temperature, wetness, condition icons, weather badge (survival 2026-12-18). */
  setSurvival(v: SurvivalView): void {
    this.surv = v;
    setBar(this.thirst, v.thirst, v.maxThirst);
    setBar(this.rest, v.rest, REST_MAX);
    const sig = `${deg(v.temp)}|${Math.round(v.wet)}|${v.cond.join(',')}|${v.underground ? '' : v.weather}|${v.fastNight}`;
    if (sig === this.survSig) return;
    this.survSig = sig;
    this.tempChip.textContent = `🌡️ ${deg(v.temp)}°C`;
    this.tempChip.classList.toggle('cold', v.temp < BODY_COLD);
    this.tempChip.classList.toggle('hot', v.temp > BODY_HOT);
    const wet = Math.round(v.wet);
    this.wetChip.textContent = `💦 ${wet}%`;
    this.wetChip.classList.toggle('hidden', wet <= 0);
    const conds = v.cond.filter((c) => !!COND_INFO[c]);
    this.condRow.replaceChildren(
      ...conds.map((c) => {
        const d = COND_INFO[c];
        const e = el('span', { class: `surv-cond ${d.bad ? 'bad' : 'good'}`, text: d.icon });
        bindTip(e, () => ({ title: `${d.icon} ${d.name}`, lines: [d.desc] }));
        return e;
      }),
    );
    if (v.underground) this.weatherBadge.classList.add('hidden');
    else {
      const w = WEATHERS[v.weather];
      this.weatherBadge.textContent = `${w.icon} ${w.name}${v.fastNight ? ' · ⏩ đêm trôi nhanh' : ''}`;
      this.weatherBadge.dataset.w = v.weather;
      this.weatherBadge.classList.remove('hidden');
    }
  }

  /** Sleeping overlay (null hides it). */
  setSleeping(kind: 'bed' | 'tent' | null, fastNight: boolean): void {
    const sig = `${kind ?? ''}|${fastNight}`;
    if (sig === this.sleepSig) return;
    this.sleepSig = sig;
    this.sleepOverlay.classList.toggle('hidden', !kind);
    if (kind) this.sleepText.textContent = `💤 Đang ngủ${kind === 'tent' ? ' trong lều' : ''}…${fastNight ? ' Mọi người đều ngủ: đêm trôi nhanh ⏩' : ''}`;
  }

  /** "!" on the 📰 button while the changelog has an unseen version. */
  setChangelogNew(on: boolean): void {
    this.changelogDot.classList.toggle('hidden', !on);
  }

  setBars(hp: number, maxHp: number, hunger: number, maxHunger: number, stamina: number, maxStamina: number, shield = 0): void {
    const sh = Math.round(shield);
    setBar(this.hp, hp, maxHp, sh);
    if (this.shieldFill.dataset.v !== `${sh}/${maxHp}`) {
      this.shieldFill.dataset.v = `${sh}/${maxHp}`;
      this.shieldFill.style.width = `${Math.min(100, (sh / Math.max(1, maxHp)) * 100)}%`;
    }
    setBar(this.hunger, hunger, maxHunger);
    setBar(this.stamina, stamina, maxStamina);
  }

  setLevel(level: number, xp: number, xpNext: number): void {
    const sig = `${level}|${xp}|${xpNext}`;
    if (sig === this.levelSig) return;
    this.levelSig = sig;
    this.level.textContent = `Cấp ${level}`;
    if (xpNext > 0) {
      this.xpFill.style.width = `${Math.min(100, (xp / xpNext) * 100)}%`;
      this.xpText.textContent = `${Math.floor(xp)}/${xpNext} XP`;
    } else {
      this.xpFill.style.width = '100%';
      this.xpText.textContent = 'Cấp tối đa';
    }
  }

  setTalentPoints(n: number): void {
    if (n === this.talentPts) return;
    this.talentPts = n;
    this.talentDot.textContent = String(n);
    this.talentDot.classList.toggle('hidden', n <= 0);
  }

  /** Unspent attribute points (dot on the Nhân vật menu button). */
  setAttrPoints(n: number): void {
    if (n === this.attrPts) return;
    this.attrPts = n;
    this.attrDot.textContent = String(n);
    this.attrDot.classList.toggle('hidden', n <= 0);
  }

  /** Class resource bar, empowered hit, minions (above the skill bar). */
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
    if (v.empower) this.empChip.textContent = `${v.empower.icon} Đòn mạnh ${Math.ceil(v.empower.sec)}s`;
    const m = v.minions;
    this.minionChip.classList.toggle('hidden', !m || (!m.max && !m.used));
    if (m) this.minionChip.textContent = `🐾 ${m.used}/${m.max} ${m.defend ? '🛡️' : '⚔️'}`;
  }

  /** The class trial of the nearest evolution (null = none open or done). */
  setTrial(n: NeedLine | null): void {
    const sig = n ? `${n.text}|${n.have}` : '';
    if (sig === this.trialSig) return;
    this.trialSig = sig;
    this.trial.classList.toggle('hidden', !n);
    if (!n) return;
    const fill = el('i');
    fill.style.width = `${Math.min(100, (n.have / Math.max(1, n.want)) * 100)}%`;
    this.trial.replaceChildren(
      el('span', { text: `${n.icon} ${n.text}` }),
      el('b', { text: `${Math.min(n.have, n.want).toLocaleString('vi-VN')}/${n.want.toLocaleString('vi-VN')}` }),
      el('div', { class: 'trial-track' }, [fill]),
    );
  }

  /** Class icon + class rank crest next to the level badge (null = Survivor); `evo`: an evolution can be done now. */
  setClass(cls: ClassId | null, rank: Tier | null, evo: boolean, title: string): void {
    const sig = `${title}|${cls}|${rank}|${evo}`;
    if (sig === this.clsSig) return;
    this.clsSig = sig;
    const c = cls ? CLASSES[cls] : null;
    this.classChip.classList.toggle('hidden', !c);
    if (!c) return;
    this.classChip.replaceChildren(el('span', { text: c.icon }), rank ? rankEmblem(rank, 'mini') : '');
    this.classChip.classList.toggle('evo-ready', evo);
    this.classChip.title = `${title}${rank ? ` · bậc lớp ${rank}` : ''}${evo ? ' · ✨ tiến hóa được!' : ''} (O: bảng Nhân vật)`;
    this.classChip.style.setProperty('--cls', c.color);
  }

  /** The call under the bars: 'awaken' = the class choice is open, 'spin' = a wheel is still to be spun, 'evolve' = a next class step is ready. */
  setAwaken(what: 'awaken' | 'spin' | 'evolve' | null): void {
    if (this.awakenBtn.dataset.what === String(what)) return;
    this.awakenBtn.dataset.what = String(what);
    this.awakenBtn.classList.toggle('hidden', !what);
    if (!what) return;
    const [icon, title, sub] = { awaken: ['✨', 'Thức tỉnh', 'Chọn lớp của bạn'], spin: ['✨', 'Vòng quay', 'Bạn còn lượt quay'], evolve: ['🧬', 'Tiến hóa', 'Đủ điều kiện, mở Cây lớp'] }[what];
    this.awakenBtn.querySelector('.awaken-hint-icon')!.textContent = icon;
    this.awakenBtn.querySelector('b')!.textContent = title;
    this.awakenBtn.querySelector('small')!.textContent = sub;
  }

  setSkillPoints(n: number): void {
    if (n === this.skillPts) return;
    this.skillPts = n;
    this.skillDot.textContent = String(n);
    this.skillDot.classList.toggle('hidden', n <= 0);
  }

  /** The skill bar (ui/skills.ts) goes in the combat dock above the hotbar, under the status chips. */
  setSkillBar(node: HTMLElement): void {
    this.combatDock.append(node);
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

  /** Combat status chips above the skill bar (focus, slowed…), keyed: only added chips animate in. */
  setStatus(chips: StatusChip[]): void {
    const sig = chips.map((c) => `${c.key}:${c.text}`).join('|');
    if (sig === this.statusSig) return;
    this.statusSig = sig;
    this.chips = chips;
    const keep = new Set(chips.map((c) => c.key));
    for (const [k, e] of this.chipEls) {
      if (keep.has(k)) continue;
      e.remove();
      this.chipEls.delete(k);
    }
    chips.forEach((c, i) => {
      let e = this.chipEls.get(c.key);
      if (!e) {
        const key = c.key;
        e = el('div', { class: `status-chip ${c.cls}` }, [el('span', { class: 'chip-icon', text: c.icon }), el('span', { class: 'chip-text' })]);
        bindTip(e, () => {
          const cur = this.chips.find((x) => x.key === key);
          return cur ? { title: `${cur.icon} ${cur.text}`, lines: [cur.tip] } : null;
        });
        this.chipEls.set(c.key, e);
      }
      const t = e.lastElementChild!;
      if (t.textContent !== c.text) t.textContent = c.text;
      if (this.statusRow.children[i] !== e) this.statusRow.insertBefore(e, this.statusRow.children[i] ?? null);
    });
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
      sig += s ? `${s.item}:${s.qty}:${s.lvl ?? 0}:${s.rar ?? 0}:${a ? a.n : ''}:${slotExtraSig(s)},` : '-,'; // fresh: agent S
    }
    if (sig === this.hotbarSig) return;
    this.hotbarSig = sig;
    this.slots.forEach((s, i) => {
      renderSlot(s.icon, s.qty, inv[i]);
      const a = ammo[i];
      if (a) {
        s.qty.textContent = `${a.icon}${a.n}`;
        s.qty.classList.toggle('big', a.n >= 1000);
      }
      s.qty.classList.toggle('ammo', !!a);
      s.qty.classList.toggle('empty', !!a && a.n <= 0);
      s.root.classList.toggle('selected', i === sel);
    });
  }

  setClock(text: string, cls: 'day' | 'night' | 'blood'): void {
    const t = `${cls}|${text}`;
    if (t === this.clockText) return;
    this.clockText = t;
    this.clock.textContent = text;
    this.clock.classList.toggle('night', cls === 'night');
    this.clock.classList.toggle('blood', cls === 'blood');
  }

  /** Day/night countdown under the clock (main line + optional sub line). */
  setCountdown(main: string, sub: string | null, cls: 'day' | 'night' | 'blood'): void {
    const sig = `${cls}|${main}|${sub ?? ''}`;
    if (sig === this.countSig) return;
    this.countSig = sig;
    this.countdown.classList.remove('hidden', 'day', 'night', 'blood');
    this.countdown.classList.add(cls);
    this.countMain.textContent = main;
    this.countSub.textContent = sub ?? '';
    this.countSub.classList.toggle('hidden', !sub);
  }

  /**
   * HUD alerts (SelfState.alerts): one icon per alert under the bars, tooltip on hover / tap with ALERTS[id].name and
   * desc; a soft pulsing red screen edge while any danger alert is on. No text banners.
   */
  setAlerts(ids: readonly AlertId[] | undefined): void {
    const list = (ids ?? []).filter((id) => !!ALERTS[id]);
    const sig = list.join(',');
    if (sig === this.alertSig) return;
    const before = new Set(this.alertSig ? this.alertSig.split(',') : []);
    this.alertSig = sig;
    this.alertRow.classList.toggle('hidden', !list.length);
    this.alertRow.replaceChildren(
      ...list.map((id) => {
        const a = ALERTS[id];
        const e = el('span', { class: `alert-ico${a.danger ? ' danger' : ''}${before.has(id) ? '' : ' new'}`, text: a.icon });
        e.dataset.alert = id;
        const tip = () => ({ title: `${a.icon} ${a.name}`, color: a.danger ? '#ff8a7a' : undefined, lines: [a.desc] });
        bindTip(e, tip);
        // Touch: a tap shows the tooltip for a moment.
        e.addEventListener('pointerdown', (ev) => {
          if (ev.pointerType === 'mouse') return;
          ev.stopPropagation();
          const r = e.getBoundingClientRect();
          showTip(r.right, r.top, tip());
          window.setTimeout(hideTip, 2500);
        });
        return e;
      }),
    );
    const danger = list.some((id) => ALERTS[id].danger);
    this.dangerVignette.classList.toggle('hidden', !danger);
    this.dangerVignette.classList.toggle('soft', danger);
  }

  /** Zone hazard chip; null hides it. */
  setHazard(v: HazardView | null): void {
    const sig = v ? `${v.icon}|${v.text}|${v.state}|${v.tip.lines.join('|')}` : '';
    if (sig === this.hazardSig) return;
    const first = !this.hazardSig;
    this.hazardSig = sig;
    this.hazardChip.classList.toggle('hidden', !v);
    if (!v) return;
    this.hazardTip = v.tip;
    this.hazardChip.className = `hazard-chip${v.state === 'danger' ? ' danger' : v.state === 'warded' ? ' warded' : ''}`;
    this.hazardChip.replaceChildren(el('span', { class: 'hz-ico', text: v.icon }), el('span', { text: v.text }));
    if (first && !this.hazardChip.dataset.bound) {
      this.hazardChip.dataset.bound = '1';
      bindTip(this.hazardChip, () => this.hazardTip);
      this.hazardChip.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' || !this.hazardTip) return;
        ev.stopPropagation();
        const r = this.hazardChip.getBoundingClientRect();
        showTip(r.right, r.top, this.hazardTip);
        window.setTimeout(hideTip, 3000);
      });
    }
  }

  /** Durability warnings: one icon per piece below DUR_WARN (broken = red, pulsing), and waiting items (SelfState.owed). */
  setGearWarnings(list: GearWarning[], owed: number): void {
    const sig = `${list.map((w) => `${w.item}${w.left}${w.where}`).join(',')}|${owed}`;
    if (sig === this.gearSig) return;
    this.gearSig = sig;
    this.gearRow.classList.toggle('hidden', !list.length && !owed);
    const chip = (cls: string, kids: (HTMLElement | string)[], title: string, text: string) => {
      const e = el('span', { class: `alert-ico gear-warn ${cls}` }, kids);
      const tip = () => ({ title, lines: [text] });
      bindTip(e, tip);
      e.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse') return;
        ev.stopPropagation();
        const r = e.getBoundingClientRect();
        showTip(r.right, r.top, tip());
        window.setTimeout(hideTip, 2500);
      });
      return e;
    };
    this.gearRow.replaceChildren(
      ...list.map((w) => {
        const broken = w.left <= 0;
        const ico = el('span', { class: 'gw-ico' });
        setItemIcon(ico, w.item);
        return chip(broken ? 'broken' : 'low', [ico, el('i', { text: broken ? '💔' : '🔧' })], `${ITEMS[w.item].name} · ${broken ? 'ĐÃ HỎNG' : `sắp hỏng (${w.left}/${w.max})`}`, `${w.where === 'đang cầm' ? 'Đang cầm' : 'Đang mặc'}. ${broken ? 'Không còn tác dụng. ' : ''}Sửa ở ${workPlace(w.item)} hoặc nhờ thợ rèn ⚒️ trong làng.`);
      }),
      ...(owed ? [chip('owed', ['🎁', el('b', { text: String(owed) })], `${owed} món đang được giữ hộ`, 'Túi đồ đầy: dọn chỗ trống là nhận được ngay.')] : []),
    );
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

  /** The alerted settlement (null = none): one compact chip under the alert icons; details in the tooltip. */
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

  /** Story tracker card; flashes when the goal changes. */
  setStory(v: StoryView | null): void {
    const sig = v ? JSON.stringify(v) : '';
    if (sig === this.storySig) return;
    this.storySig = sig;
    this.story.classList.toggle('hidden', !v);
    if (!v) return;
    this.story.classList.toggle('done', v.index === 0);
    if (v.index === 0) {
      this.storyHead.textContent = '🏆 Đã hoàn thành kịch bản';
      this.storyHint.textContent = 'Bạn đã sống sót qua mọi thử thách. Hãy tiếp tục giữ nhà qua những đêm tiếp theo!';
      this.storyProg.classList.add('hidden');
      this.storyReward.textContent = '';
    } else {
      this.storyHead.textContent = `🎯 Nhiệm vụ ${v.index}/${v.total}: ${v.title}`;
      if (v.chapter) this.storyHead.prepend(el('div', { class: 'story-chapter', text: v.chapter }));
      this.storyHint.textContent = v.hint;
      this.storyProg.classList.toggle('hidden', !v.progress);
      if (v.progress) {
        const r = Math.min(1, v.progress.have / Math.max(1, v.progress.need));
        this.storyFill.style.width = `${r * 100}%`;
        this.storyProgText.textContent = `${Math.min(v.progress.have, v.progress.need)}/${v.progress.need}`;
      }
      this.storyReward.textContent = `Thưởng: ${v.reward}`;
    }
    if (this.storyIndex !== -1 && v.index !== this.storyIndex) {
      this.story.classList.remove('flash');
      void this.story.offsetWidth;
      this.story.classList.add('flash');
    }
    this.storyIndex = v.index;
  }

  /** Extra widget under the top-right buttons. */
  addTopRight(node: HTMLElement): void {
    this.topRight.insertBefore(node, this.invites);
  }

  /** Free-positioned HUD element (e.g. the minimap, bottom-right). */
  addOverlay(node: HTMLElement): void {
    this.root.append(node);
  }

  /** Innate talent shown on the level badge tooltip (null = none). */
  setInnate(text: string | null, icon = '🎡'): void {
    if (text === this.innate) return;
    this.innate = text;
    this.innateChip.textContent = `🎡${icon}`;
    this.innateChip.classList.toggle('hidden', !text);
  }

  setBloodBadge(text: string | null): void {
    const t = text ?? '';
    if (t === this.bloodText) return;
    this.bloodText = t;
    this.bloodBadge.textContent = t;
    this.bloodBadge.classList.toggle('hidden', !t);
  }


  setOnline(n: number): void {
    if (n === this.onlineN) return;
    this.onlineN = n;
    this.online.textContent = `👥 ${n}`;
    this.online.title = `${n} người đang online · bấm để xem danh sách (P)`;
  }

  setPing(ms: number | null): void {
    const t = ms === null ? '📶 —' : `📶 ${ms} ms`;
    if (t === this.pingText) return;
    this.pingText = t;
    this.ping.textContent = t;
    this.ping.classList.toggle('bad', ms !== null && ms > 200);
  }

  setAdmin(isAdmin: boolean): void {
    this.adminBtn.classList.toggle('hidden', !isAdmin);
  }

  setMode(text: string | null): void {
    const t = text ?? '';
    if (t === this.modeText) return;
    this.modeText = t;
    this.modeBar.textContent = t;
    this.modeBar.classList.toggle('hidden', !t);
  }

  /** Boss health bar in the left column, under the quest card (null hides it). */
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
    root.append(
      el('div', { class: 'invite-title', text: card.title }),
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
    this.invites.append(root);
    while (this.invites.childElementCount > 3) this.invites.firstElementChild?.remove();
    window.setTimeout(close, card.ttlMs ?? INVITE_CARD_MS);
  }

  /** Removes the invitation cards of one kind (all when kind is missing). */
  clearInvites(kind?: InviteKind): void {
    if (!kind) {
      this.invites.replaceChildren();
      return;
    }
    for (const c of Array.from(this.invites.children)) if (c instanceof HTMLElement && c.dataset.kind === kind) c.remove();
  }

  /** Red screen-edge flash when the own player takes damage. */
  hurt(): void {
    this.vignette.classList.remove('flash');
    void this.vignette.offsetWidth; // restart the CSS animation
    this.vignette.classList.add('flash');
  }

  destroy(): void {
    document.body.classList.remove('boss-active');
  }
}
