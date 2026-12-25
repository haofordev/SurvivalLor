/**
 * RealmHud (2026-12-23): what the other layers and the gods add to the HUD. Above the action dock: breath under water, corruption in the
 * fallen realm, the text / clock / gauge of a running trial. Beside the skills: the active blessing (key `), on touch a button in the
 * control row (game/touch.ts). Warnings that must not be missed are sticky notes of the NotificationManager.
 */
import { BREATH_WARN, GODS, HAZARDS } from '../../../../shared/index';
import type { BlessingDef, GodId, TrialView } from '../../../../shared/index';
import { el } from '../../util/dom';
import { keyShort } from '../../game/bindings';
import { bindTip } from '../tooltip';
import type { NotificationManager } from './notify';
import { tapTip } from './status';
import '../faith.css';

export interface BlessingView {
  god: GodId;
  def: BlessingDef;
  left: number;
  /** Seconds a timed blessing still runs. */
  active: number;
  /** root_road: a tree is marked. */
  marked: boolean;
}
const CORRUPT_WARN = 70;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.max(0, Math.ceil(s) % 60)).padStart(2, '0')}`;

function bar(cls: string, icon: string): { root: HTMLElement; fill: HTMLElement; num: HTMLElement } {
  const fill = el('i');
  const num = el('span', { class: 'rl-num' });
  return { root: el('div', { class: `rl-bar ${cls} hidden` }, [el('span', { class: 'rl-ico', text: icon }), el('span', { class: 'rl-track' }, [fill]), num]), fill, num };
}

export class RealmHud {
  private readonly breath = bar('rl-breath', '💨');
  private readonly corrupt = bar('rl-corrupt', HAZARDS.corrupt?.icon ?? '💔');
  private readonly trialName = el('span');
  private readonly trialClock = el('span', { class: 'rl-clock' });
  private readonly trialText = el('p');
  private readonly gaugeFill = el('i');
  private readonly gaugeBand = el('em');
  private readonly gaugeText = el('b');
  private readonly gauge = el('div', { class: 'rl-gauge' }, [this.gaugeBand, this.gaugeFill, this.gaugeText]);
  private readonly trial = el('div', { class: 'hud-card rl-trial hidden' }, [el('h5', {}, [this.trialName, this.trialClock]), this.trialText, this.gauge]);
  readonly root = el('div', { class: 'rl' }, [this.trial, this.corrupt.root, this.breath.root]);

  private readonly bIcon = el('span', { class: 'skill-icon' });
  private readonly bSweep = el('div', { class: 'skill-sweep' });
  private readonly bSecs = el('span', { class: 'skill-secs' });
  /** Goes beside the skill bar. */
  readonly slot = el('div', { class: 'skill-slot bless hidden' }, [this.bIcon, this.bSweep, this.bSecs, el('kbd', { class: 'skill-key', text: '' })]);
  private view: BlessingView | null = null;
  private sig = '';
  private breathSig = '';
  private corruptSig = '';

  constructor(private readonly notes: NotificationManager, onBless: () => void) {
    this.slot.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (e.button === 0) onBless();
    });
    bindTip(this.slot, () => {
      const v = this.view;
      if (!v) return null;
      return {
        title: `${v.def.icon} ${v.def.name}`,
        color: GODS[v.god].color,
        lines: [v.def.desc, `Phước lành của ${GODS[v.god].name}. Phím [[bless]]`, v.active > 0 ? `✨ Còn tác dụng ${Math.ceil(v.active)} giây` : v.left > 0 ? `⏳ Hồi sau ${clock(v.left)}` : 'Sẵn sàng', ...(v.def.id === 'root_road' ? [v.marked ? 'Đã đánh dấu một cây lớn: đứng cạnh cây lớn khác để đi tới đó' : 'Đứng cạnh một cây lớn để đánh dấu nó trước'] : [])],
      };
    });
    tapTip(this.breath.root, () => ({ title: '💨 Hơi thở', color: '#8adcff', lines: ['Hết hơi thì mất máu liên tục.', 'Lấy lại hơi ở luồng bọt khí, trong nhà, hoặc cạnh lối lên mặt nước.', 'Bơi nhanh thì tốn hơi hơn. Đồ lặn cho nhiều hơi hơn.'] }), 3500);
    tapTip(this.corrupt.root, () => ({ title: `${HAZARDS.corrupt?.icon ?? '💔'} Tha hóa`, color: '#d08aff', lines: ['Đất mục làm bạn tha hóa. Tới 100 thì bóng sa ngã của chính bạn hiện ra.', 'Rời đất mục, tới bàn thờ thanh tẩy, hoặc dùng Nước thánh trước khi vào.'] }), 3500);
  }

  /** Seconds of breath; null out of the water. */
  setBreath(now: number | null, max: number): void {
    const f = now === null ? 1 : now / Math.max(1, max);
    const sig = now === null ? '' : `${Math.ceil(now)}/${max}`;
    if (sig === this.breathSig) return;
    this.breathSig = sig;
    this.breath.root.classList.toggle('hidden', now === null);
    if (now === null) {
      this.notes.clearSticky('breath');
      return;
    }
    this.breath.fill.style.width = `${Math.max(0, Math.min(100, f * 100))}%`;
    this.breath.num.textContent = clock(now);
    this.breath.root.classList.toggle('low', f <= BREATH_WARN);
    if (now <= 0.5) this.notes.setSticky('breath', '💨 Hết hơi: đang chết đuối! Tìm bọt khí hoặc vào nhà ngay', 'danger');
    else if (f <= BREATH_WARN) this.notes.setSticky('breath', '💨 Sắp hết hơi: tìm luồng bọt khí, cửa nhà hoặc lối lên', 'warn');
    else this.notes.clearSticky('breath');
  }

  setCorruption(v: number): void {
    const n = Math.round(v);
    const sig = String(n);
    if (sig === this.corruptSig) return;
    this.corruptSig = sig;
    this.corrupt.root.classList.toggle('hidden', n <= 0);
    this.corrupt.root.classList.toggle('low', n >= CORRUPT_WARN);
    this.corrupt.fill.style.width = `${Math.min(100, n)}%`;
    this.corrupt.num.textContent = `${n}%`;
    if (n >= 100) this.notes.setSticky('corrupt', '💔 Bóng sa ngã của bạn đã hiện ra', 'danger');
    else if (n >= CORRUPT_WARN) this.notes.setSticky('corrupt', '💔 Sắp tha hóa: rời đất mục hoặc tới bàn thờ thanh tẩy', 'warn');
    else this.notes.clearSticky('corrupt');
  }

  /** left: the clock counted down locally. */
  setTrial(v: TrialView | null, left: number | null): void {
    this.trial.classList.toggle('hidden', !v);
    if (!v) return;
    this.trial.style.setProperty('--gc', GODS[v.god].color);
    const set = (e: HTMLElement, t: string): void => {
      if (e.textContent !== t) e.textContent = t;
    };
    set(this.trialName, `${GODS[v.god].icon} Thử thách ${v.n}: ${v.name}`);
    set(this.trialClock, left === null ? '' : `⏱ ${clock(left)}`);
    this.trialClock.classList.toggle('low', left !== null && left <= 10);
    set(this.trialText, v.text);
    this.gauge.style.display = v.bar ? '' : 'none';
    if (!v.bar) return;
    set(this.gaugeText, v.bar.label);
    this.gaugeFill.style.width = `${Math.max(0, Math.min(1, v.bar.v)) * 100}%`;
    const b = v.bar.band;
    this.gaugeBand.style.display = b ? '' : 'none';
    if (b) {
      this.gaugeBand.style.left = `${b[0] * 100}%`;
      this.gaugeBand.style.width = `${(b[1] - b[0]) * 100}%`;
    }
  }

  setBlessing(v: BlessingView | null): void {
    const key = this.slot.lastElementChild!;
    if (key.textContent !== keyShort('bless')) key.textContent = keyShort('bless');
    this.view = v;
    const run = !!v && v.active > 0;
    const sig = v ? `${v.def.id}|${run ? `a${Math.ceil(v.active)}` : Math.ceil(v.left)}` : '';
    if (sig === this.sig) return;
    this.sig = sig;
    this.slot.classList.toggle('hidden', !v);
    if (!v) return;
    this.slot.style.setProperty('--gc', GODS[v.god].color);
    this.bIcon.textContent = v.def.icon;
    this.slot.classList.toggle('running', run);
    const cooling = !run && v.left > 0;
    this.slot.classList.toggle('cooling', cooling);
    this.bSecs.textContent = run ? String(Math.ceil(v.active)) : cooling ? (v.left >= 100 ? `${Math.ceil(v.left / 60)}p` : String(Math.ceil(v.left))) : '';
    if (cooling) this.bSweep.style.setProperty('--cd', `${Math.min(1, v.left / Math.max(1, v.def.cooldown)) * 360}deg`);
  }

  pressed(ok: boolean): void {
    this.slot.classList.remove('pressed', 'denied');
    void this.slot.offsetWidth;
    this.slot.classList.add(ok ? 'pressed' : 'denied');
  }
}
