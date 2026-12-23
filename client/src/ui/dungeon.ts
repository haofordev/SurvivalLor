/**
 * Dungeon UI (hầm ngục, shared/dungeon.ts):
 * - DungeonHud: the box under the top-right buttons while on a dungeon floor (`.dungeon-hud`): floor, monsters
 *   left, boss / stairs status, strength, gate countdown, players inside and the leave button (`.dungeon-leave`,
 *   two clicks).
 * - GatePanel: floor chooser when entering a gate whose dungeon already went deeper than floor 1 (`.panel-gate`).
 */
import { withKeys } from '../game/bindings';
import { lairLevel, DUNGEON_FLOORS, LAIR_EGGS, LAIR_EXIT_DELAY_SEC, LAIR_TOTEMS, LAIR_TOTEM_SHIELD, NEST_TIER_BONUS } from '../../../shared/index';
import type { DungeonView, Landmark, LairObjective } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import './dungeon.css';

/** The leave button waits this long for the confirming second click. */
const LEAVE_CONFIRM_MS = 4000;

/** Seconds → "m:ss". */
export function clockText(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "+50%" style strength of a dungeon / gate of nest tier `rank` (empty for rank 0). */
export function powerText(rank: number | undefined): string {
  return rank && rank > 0 ? `+${Math.round(rank * NEST_TIER_BONUS * 100)}%` : '';
}

/** Objective line of a lair (atlas 2026-12-18). */
export function lairObjectiveText(o: LairObjective): string {
  return o === 'core' ? '💠 Phá Lõi ổ' : o === 'eggs' ? `🥚 Đập ${LAIR_EGGS} trứng` : o === 'totems' ? `🗿 Phá ${LAIR_TOTEMS} cột tà thuật` : '👑 Hạ Chúa ổ';
}

const DANGER_SKULLS = (n: number) => '💀'.repeat(Math.max(1, Math.min(5, n)));

export class DungeonHud {
  readonly root: HTMLElement;
  private readonly title = el('div', { class: 'dungeon-title' });
  private readonly monsters = el('div', { class: 'dungeon-line dungeon-monsters' });
  private readonly boss = el('div', { class: 'dungeon-line dungeon-boss' });
  private readonly power = el('div', { class: 'dungeon-line dungeon-power' });
  private readonly gate = el('div', { class: 'dungeon-line dungeon-gate' });
  private readonly inside = el('div', { class: 'dungeon-line dungeon-inside' });
  private readonly leaveBtn: HTMLButtonElement;
  private sig = '';
  private confirmTimer = 0;
  /** performance.now() when the lair was first seen cleared (exit countdown). */
  private clearedAt = 0;
  private isLair = false;

  constructor(private readonly onLeave: () => void) {
    this.leaveBtn = el('button', { class: 'btn btn-small dungeon-leave', text: '🚪 Rời hầm ngục', onclick: () => this.leaveClick() });
    this.leaveBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root = el('div', { class: 'dungeon-hud' }, [this.title, this.monsters, this.boss, this.power, this.gate, this.inside, this.leaveBtn]);
  }

  /** gateLeft = seconds before the gate closes, counted down locally from DungeonView.gateSec. */
  update(d: DungeonView, gateLeft: number): void {
    if (d.lair) {
      this.updateLair(d);
      return;
    }
    const last = d.floor >= DUNGEON_FLOORS;
    const gl = Math.max(0, Math.ceil(gateLeft));
    const sig = `${d.floor}|${d.left}|${d.total}|${d.cleared ? 1 : 0}|${d.rank}|${gl}|${d.inside}|${d.reached}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.title.textContent = `⛓ Hầm ngục · Tầng ${d.floor}/${DUNGEON_FLOORS}`;
    this.monsters.textContent = `💀 Quái: ${d.left}/${d.total}`;
    this.root.classList.toggle('cleared', d.cleared);
    this.root.classList.toggle('final', last);
    if (d.cleared) {
      this.boss.textContent = last ? '🏆 Đã chinh phục hầm ngục!' : `✔ Cầu thang đã mở · xuống tầng ${d.floor + 1}`;
      this.boss.classList.add('ok');
    } else {
      this.boss.textContent = last ? '👑 Trùm cuối: Chúa hầm ngục còn sống' : '👑 Chúa hầm ngục còn sống';
      this.boss.classList.remove('ok');
    }
    const p = powerText(d.rank);
    this.power.textContent = p ? `💪 Quái mạnh ${p}` : '';
    this.power.classList.toggle('hidden', !p);
    this.gate.textContent = gl > 0 ? `⏳ Cổng đóng sau ${clockText(gl)}` : '🔒 Cổng đã đóng';
    this.gate.title = gl > 0 ? 'Sau đó không ai vào thêm được; người đang ở trong vẫn đi tiếp được' : 'Không ai vào thêm được; bạn vẫn đi tiếp được';
    this.gate.classList.toggle('closed', gl <= 0);
    this.inside.textContent = `👥 ${d.inside} người trong hầm · sâu nhất tầng ${Math.max(d.floor, d.reached)}`;
  }

  /** Inside a monster lair: name, danger, objective, targets left, totem shield, cleared + exit countdown. */
  private updateLair(d: DungeonView): void {
    const lr = d.lair!;
    if (!this.isLair) {
      this.isLair = true;
      this.root.classList.add('lair');
      this.resetConfirm();
    }
    if (d.cleared && !this.clearedAt) this.clearedAt = performance.now();
    if (!d.cleared) this.clearedAt = 0;
    const exitLeft = this.clearedAt ? Math.max(0, Math.ceil(LAIR_EXIT_DELAY_SEC - (performance.now() - this.clearedAt) / 1000)) : 0;
    const sig = `L|${lr.id}|${d.left}|${d.total}|${d.cleared ? 1 : 0}|${lr.totems}|${exitLeft}|${d.inside}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.title.textContent = `🕳️ ${lr.name}`;
    this.title.title = `Độ nguy hiểm ${lr.danger}/5 · quái khoảng cấp ${lairLevel(lr.danger)}`;
    this.root.classList.toggle('cleared', d.cleared);
    this.root.classList.remove('final');
    if (d.cleared) {
      this.monsters.textContent = '✔ Đã phá ổ quái!';
      this.boss.textContent = `🚪 Tự ra cửa ổ sau ${exitLeft} giây`;
      this.boss.classList.add('ok');
      this.power.textContent = withKeys('🎁 Nhận thưởng ở cửa ổ ([[interact]])');
      this.power.classList.remove('hidden');
    } else {
      this.monsters.textContent = `${lairObjectiveText(lr.objective)} · còn ${d.left}/${d.total}`;
      this.boss.textContent = `${DANGER_SKULLS(lr.danger)} Nguy hiểm ${lr.danger}/5 · ~Lv${lairLevel(lr.danger)}`;
      this.boss.classList.remove('ok');
      const sh = Math.round(Math.min(3, lr.totems) * LAIR_TOTEM_SHIELD * 100);
      this.power.textContent = lr.totems > 0 ? `🗿 Khiên tà thuật: quái chịu ít hơn ${sh}% sát thương` : '';
      this.power.classList.toggle('hidden', lr.totems <= 0);
      this.power.classList.toggle('shield', lr.totems > 0);
    }
    this.gate.textContent = '';
    this.gate.classList.add('hidden');
    this.inside.textContent = `👥 ${d.inside} người trong ổ`;
    if (!this.leaveBtn.classList.contains('confirm')) this.leaveBtn.textContent = '🚪 Rời ổ quái';
  }

  /** Two-step confirm (no blocking window.confirm, the game keeps running). */
  private leaveClick(): void {
    this.leaveBtn.blur();
    if (this.leaveBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.onLeave();
      return;
    }
    this.leaveBtn.classList.add('confirm');
    this.leaveBtn.textContent = '⚠ Bấm lần nữa để rời';
    window.clearTimeout(this.confirmTimer);
    this.confirmTimer = window.setTimeout(() => this.resetConfirm(), LEAVE_CONFIRM_MS);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.confirmTimer);
    this.leaveBtn.classList.remove('confirm');
    this.leaveBtn.textContent = this.isLair ? '🚪 Rời ổ quái' : '🚪 Rời hầm ngục';
  }

  destroy(): void {
    window.clearTimeout(this.confirmTimer);
  }
}

/** Floor chooser of a dungeon gate (only when its dungeon already reached floor 2+). Opened by E at the gate. */
export class GatePanel extends Panel {
  /** Id of the gate this panel is open for (null when closed). */
  gateId: string | null = null;
  private readonly titleEl: Element | null;
  private readonly info = el('div', { class: 'gate-info' });
  private readonly floors = el('div', { class: 'gate-floors' });

  constructor(
    private readonly enter: (id: string, floor: number) => void,
    onClose: () => void,
  ) {
    super('⛓ Cổng hầm ngục', 'panel-gate', onClose);
    this.titleEl = this.root.querySelector('.panel-title');
    this.body.append(
      this.info,
      el('div', { class: 'section-title', text: 'Chọn tầng để vào' }),
      this.floors,
      el('div', {
        class: 'hint',
        text: `Hầm ngục có ${DUNGEON_FLOORS} tầng. Mỗi tầng có quái và một Chúa hầm ngục 👑 canh cầu thang: hạ nó để mở đường xuống tầng sau. Càng sâu quái càng mạnh, thưởng càng lớn (xu, Di vật 💎, trang bị). 💀 Chết trong hầm cũng như chết ở ngoài: với chế độ chết vĩnh viễn (mặc định) là mất nhân vật, làm lại từ cấp 1.`,
      }),
    );
  }

  /** Shows the chooser for gate `lm`; secLeft = seconds before it closes (counted down locally). */
  openFor(lm: Landmark, secLeft: number): void {
    this.gateId = lm.id;
    if (this.titleEl) this.titleEl.textContent = `⛓ ${lm.name || 'Cổng hầm ngục'}`;
    const reached = Math.max(1, Math.min(DUNGEON_FLOORS, lm.reached ?? 1));
    const p = powerText(lm.rank);
    const lines = [
      el('div', { class: 'gate-line', text: `Tầng sâu nhất đã tới: ${reached}/${DUNGEON_FLOORS}` }),
      el('div', { class: 'gate-line', text: `👥 ${lm.inside ?? 0} người đang ở bên trong` }),
    ];
    if (p) lines.push(el('div', { class: 'gate-line gate-power', text: `💪 Quái mạnh ${p}` }));
    lines.push(el('div', { class: 'gate-line muted', text: lm.permanent ? '♾ Cổng mở mãi mãi (ổ quái đã bị phá)' : `⏳ Cổng đóng sau ${clockText(secLeft)}` }));
    this.info.replaceChildren(...lines);
    const btns: HTMLElement[] = [];
    for (let f = 1; f <= reached; f++) {
      const deepest = f === reached;
      const btn = el('button', {
        class: `btn gate-floor${deepest ? ' btn-primary' : ''}`,
        text: deepest ? `⬇ Tầng ${f} (sâu nhất)` : `Tầng ${f}`,
        onclick: () => this.pick(f),
      });
      btn.dataset.floor = String(f);
      btns.push(btn);
    }
    this.floors.replaceChildren(...btns);
    this.show();
    btns[btns.length - 1]?.focus();
  }

  private pick(floor: number): void {
    const id = this.gateId;
    if (!id) return;
    this.enter(id, floor);
  }

  hide(): void {
    super.hide();
    this.gateId = null;
  }
}
