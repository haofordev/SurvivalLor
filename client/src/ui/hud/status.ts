/**
 * SurvivalStatusHUD (top-left, HUD redesign 2026-12-22): level + class crest, health (with shield) and stamina bars,
 * hunger / thirst / rest as small meters that grow and turn red when low (full bars when expanded), body temperature
 * and wetness, one row of every active effect (survival conditions, buffs / debuffs, worn-out gear, items kept for a
 * full bag), the XP line and the awaken / wheel / evolve call. Exact values on hover; critical conditions also post a
 * sticky warning through the NotificationManager until they are gone.
 */
import { BODY_COLD, BODY_HOT, BODY_NORMAL, CLASSES, COND_INFO, ESSENCE_PER_LEVEL, ITEMS, REST_MAX, WEATHERS } from '../../../../shared/index';
import type { ClassId, ItemId, SurvivalCond, Tier } from '../../../../shared/index';
import { el } from '../../util/dom';
import { setItemIcon } from '../itemCard';
import { rankEmblem } from '../tier';
import { bindTip, hideTip, showTip, type TipContent } from '../tooltip';
import { workPlace } from '../where';
import { notifier } from './notify';
import { hudPrefs, setHudPref } from './prefs';

export interface StatusChipView {
  key: string;
  icon: string;
  text: string;
  cls: 'good' | 'bad' | 'info';
  tip: string;
}

export interface GearWarnView {
  item: ItemId;
  left: number;
  max: number;
  where: string;
}

export interface SurvivalNumbers {
  thirst: number;
  maxThirst: number;
  rest: number;
  temp: number;
  feels: number;
  env: number;
  wet: number;
  cond: SurvivalCond[];
  weather: keyof typeof WEATHERS;
  underground: boolean;
}

interface Meter {
  root: HTMLElement;
  fill: HTMLElement;
  num: HTMLElement;
  sig: string;
  ratio: number;
}

/** Conditions that put a sticky warning under the clock until they are gone. */
const CRITICAL: SurvivalCond[] = ['dehydrated', 'starving', 'exhausted', 'freezing', 'heatstroke', 'infected'];

function deg(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
}

/** Touch: a tap shows the tooltip for a moment (no hover on phones). */
export function tapTip(e: HTMLElement, tip: () => TipContent | null, ms = 2600): void {
  bindTip(e, tip);
  e.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse') return;
    const t = tip();
    if (!t) return;
    ev.stopPropagation();
    const r = e.getBoundingClientRect();
    showTip(r.right, r.bottom, t);
    window.setTimeout(hideTip, ms);
  });
}

function meter(cls: string, icon: string, label: string, big: boolean): Meter {
  const fill = el('i', { class: 'sv-fill' });
  const num = el('b', { class: 'sv-num' });
  const root = el('div', { class: `sv-meter ${cls}${big ? ' big' : ''}` }, [
    el('span', { class: 'sv-ico', text: icon }),
    el('span', { class: 'sv-track' }, [fill, el('span', { class: 'sv-label', text: label }), num]),
  ]);
  return { root, fill, num, sig: '', ratio: 1 };
}

function setMeter(m: Meter, v: number, max: number, extra = ''): void {
  const val = Math.max(0, Math.round(v));
  const mx = Math.max(1, Math.round(max));
  const sig = `${val}/${mx}${extra}`;
  if (sig === m.sig) return;
  m.sig = sig;
  m.ratio = val / mx;
  m.fill.style.width = `${Math.min(100, m.ratio * 100)}%`;
  m.num.textContent = `${val}/${mx}${extra}`;
  m.root.classList.toggle('low', m.ratio <= 0.3);
  m.root.classList.toggle('crit', m.ratio <= 0.12);
}

export class SurvivalStatusHUD {
  readonly root: HTMLElement;
  /** The call under the card (awaken / wheel / evolve). */
  readonly awakenBtn: HTMLButtonElement;
  private readonly hp = meter('m-hp', '❤', 'Máu', true);
  private readonly shield = el('i', { class: 'sv-shield' });
  private readonly st = meter('m-st', '⚡', 'Thể lực', true);
  private readonly hunger = meter('m-food', '🍗', 'Đói', false);
  private readonly thirst = meter('m-water', '💧', 'Nước', false);
  private readonly rest = meter('m-rest', '🥱', 'Tỉnh táo', false);
  private readonly temp = el('span', { class: 'sv-chip sv-temp' });
  private readonly wet = el('span', { class: 'sv-chip sv-wet hidden' });
  private readonly level = el('span', { class: 'sv-level' });
  private readonly cls = el('span', { class: 'sv-class hidden' });
  private readonly xpFill = el('i');
  private readonly xp = el('div', { class: 'sv-xp' }, [this.xpFill]);
  private readonly effects = el('div', { class: 'sv-effects' });
  private readonly condBox = el('span', { class: 'sv-fx-group' });
  private readonly chipBox = el('span', { class: 'sv-fx-group' });
  private readonly gearBox = el('span', { class: 'sv-fx-group' });
  private readonly toggle = el('button', { class: 'sv-toggle', type: 'button', title: 'Thu gọn / mở rộng chỉ số' });
  private readonly detail = el('div', { class: 'sv-detail' });
  private surv: SurvivalNumbers | null = null;
  private levelText = '';
  private xpText = '';
  private innate: string | null = null;
  private survSig = '';
  private chipSig = '';
  private gearSig = '';
  private clsSig = '?';
  private chips: StatusChipView[] = [];
  private readonly chipEls = new Map<string, HTMLElement>();
  private hpRatio = 1;
  private hpText = '';

  constructor(h: { onAwaken(): void; onCharacter(): void }) {
    this.hp.root.querySelector('.sv-track')!.insertBefore(this.shield, this.hp.num);
    this.awakenBtn = el('button', { class: 'awaken-hint hidden', type: 'button', onclick: () => h.onAwaken() }, [
      el('span', { class: 'awaken-hint-icon', text: '✨' }),
      el('span', {}, [el('b', { text: 'Thức tỉnh' }), el('small', { text: 'Chọn lớp của bạn' })]),
    ]);
    this.awakenBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    this.cls.addEventListener('click', () => h.onCharacter());
    this.level.addEventListener('click', () => h.onCharacter());
    this.toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setHudPref('survivalExpanded', !hudPrefs.survivalExpanded);
    });
    this.toggle.addEventListener('mousedown', (e) => e.stopPropagation());
    tapTip(this.level, () => ({
      title: `${this.levelText} · ${this.xpText}`,
      lines: [...(this.innate ? [`🎡 Vòng quay: ${this.innate}`] : []), `Mỗi lần lên cấp: +${ESSENCE_PER_LEVEL} ✨ tinh hoa ([[talents]])`, 'Bấm: bảng Nhân vật ([[character]])'],
    }));
    tapTip(this.hp.root, () => ({ title: `❤ Máu ${this.hp.num.textContent}`, lines: ['Hồi dần khi no và 5 giây không bị đánh'] }));
    tapTip(this.st.root, () => ({ title: `⚡ Thể lực ${this.st.num.textContent}`, lines: ['Mỗi đòn đánh, thu thập, chạy nhanh đều tốn thể lực'] }));
    tapTip(this.hunger.root, () => ({ title: `🍗 Đói ${this.hunger.num.textContent}`, lines: ['Cạn thì mất máu dần. Ăn: để đồ ăn ở túi nhanh rồi bấm phím của ô đó'] }));
    tapTip(this.thirst.root, () => ({ title: `💧 Nước ${this.thirst.num.textContent}`, lines: ['Cạn thì mất máu dần. Uống: bình nước ở túi nhanh, hoặc đứng sát hồ bấm [[interact]]'] }));
    tapTip(this.rest.root, () => ({ title: `🥱 Tỉnh táo ${this.rest.num.textContent}`, lines: ['Dưới 30: mệt, dưới 10: kiệt sức. Ngủ ở giường trong nhà hoặc lều'] }));
    tapTip(this.temp, () => {
      const v = this.surv;
      if (!v) return null;
      const lines = [`Cảm giác: ${deg(v.feels)}°C`];
      if (!v.underground) lines.push(`Ngoài trời: ${deg(v.env)}°C (${WEATHERS[v.weather].name})`);
      lines.push(`Bình thường ${deg(BODY_NORMAL)}°C · dưới ${deg(BODY_COLD)}°C lạnh, trên ${deg(BODY_HOT)}°C nóng`);
      lines.push('Áo ấm, lửa trại, ở trong nhà làm ấm hơn; ướt làm lạnh hơn');
      return { title: `🌡️ Thân nhiệt ${deg(v.temp)}°C`, lines };
    });
    tapTip(this.wet, () => (this.surv ? { title: `💦 Ướt ${Math.round(this.surv.wet)}%`, lines: ['Ướt làm lạnh hơn. Hong khô gần lửa trại, vào trong nhà, mặc áo mưa'] } : null));
    this.effects.append(this.condBox, this.chipBox, this.gearBox);
    this.root = el('div', { class: 'hud-card sv' }, [
      el('div', { class: 'sv-top' }, [
        el('div', { class: 'sv-badges' }, [this.level, this.cls]),
        el('div', { class: 'sv-main' }, [this.hp.root, this.st.root]),
      ]),
      el('div', { class: 'sv-needs' }, [this.hunger.root, this.thirst.root, this.rest.root, this.temp, this.wet, this.toggle]),
      this.detail,
      this.effects,
      this.xp,
    ]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  setBars(hp: number, maxHp: number, hunger: number, maxHunger: number, stamina: number, maxStamina: number, shield: number): void {
    const sh = Math.round(shield);
    setMeter(this.hp, hp, maxHp, sh > 0 ? ` +${sh}🛡️` : '');
    const ss = `${sh}/${maxHp}`;
    if (this.shield.dataset.v !== ss) {
      this.shield.dataset.v = ss;
      this.shield.style.width = `${Math.min(100, (sh / Math.max(1, maxHp)) * 100)}%`;
    }
    setMeter(this.st, stamina, maxStamina);
    setMeter(this.hunger, hunger, maxHunger);
    this.hpRatio = this.hp.ratio;
    this.root.classList.toggle('hp-low', this.hpRatio <= 0.3);
  }

  blinkStamina(): void {
    const m = this.root.querySelector<HTMLElement>('.m-st');
    m?.animate?.([{ boxShadow: '0 0 0 2px #ffd84a' }, { boxShadow: '0 0 0 2px transparent' }], { duration: 220, iterations: 3 });
  }

  get healthRatio(): number {
    return this.hpRatio;
  }

  /** Hunger / thirst / rest / rest are low: the needs row stays open even when the card is folded. */
  get needsLow(): boolean {
    return this.hunger.ratio <= 0.3 || this.thirst.ratio <= 0.3 || this.rest.ratio <= 0.3 || this.temp.classList.contains('bad');
  }

  setSurvival(v: SurvivalNumbers): void {
    this.surv = v;
    setMeter(this.thirst, v.thirst, v.maxThirst);
    setMeter(this.rest, v.rest, REST_MAX);
    const sig = `${deg(v.temp)}|${Math.round(v.wet)}|${v.cond.join(',')}|${v.underground}`;
    if (sig === this.survSig) return;
    this.survSig = sig;
    const cold = v.temp < BODY_COLD;
    const hot = v.temp > BODY_HOT;
    this.temp.textContent = `🌡️ ${deg(v.temp)}°`;
    this.temp.classList.toggle('cold', cold);
    this.temp.classList.toggle('hot', hot);
    this.temp.classList.toggle('bad', cold || hot);
    const wet = Math.round(v.wet);
    this.wet.textContent = `💦 ${wet}%`;
    this.wet.classList.toggle('hidden', wet <= 0);
    const conds = v.cond.filter((c) => !!COND_INFO[c]);
    this.condBox.replaceChildren(
      ...conds.map((c) => {
        const d = COND_INFO[c];
        const e = el('span', { class: `sv-fx ${d.bad ? 'bad' : 'good'}${CRITICAL.includes(c) ? ' crit' : ''}`, text: d.icon });
        tapTip(e, () => ({ title: `${d.icon} ${d.name}`, lines: [d.desc] }));
        return e;
      }),
    );
    this.syncEffects();
    // Sticky critical warnings (until the condition is gone).
    const n = notifier();
    if (!n) return;
    for (const c of CRITICAL) {
      const id = `cond:${c}`;
      if (conds.includes(c)) {
        const d = COND_INFO[c];
        n.setSticky(id, `${d.icon} ${d.name} · ${d.desc.split('.')[0]}`, c === 'exhausted' || c === 'infected' ? 'warn' : 'danger', d.desc);
      } else n.clearSticky(id);
    }
  }

  setLevel(level: number, xp: number, xpNext: number): void {
    const lt = `Cấp ${level}`;
    if (lt !== this.levelText) {
      this.levelText = lt;
      this.level.textContent = String(level);
    }
    const r = xpNext > 0 ? Math.min(1, xp / xpNext) : 1;
    this.xpText = xpNext > 0 ? `${Math.floor(xp)}/${xpNext} XP` : 'Cấp tối đa';
    const w = `${(r * 100).toFixed(1)}%`;
    if (this.xpFill.style.width !== w) this.xpFill.style.width = w;
  }

  setInnate(text: string | null): void {
    this.innate = text;
  }

  setClass(cls: ClassId | null, rank: Tier | null, evo: boolean, title: string): void {
    const sig = `${title}|${cls}|${rank}|${evo}`;
    if (sig === this.clsSig) return;
    this.clsSig = sig;
    const c = cls ? CLASSES[cls] : null;
    this.cls.classList.toggle('hidden', !c);
    if (!c) return;
    this.cls.replaceChildren(el('span', { text: c.icon }), rank ? rankEmblem(rank, 'mini') : '');
    this.cls.classList.toggle('evo-ready', evo);
    this.cls.title = `${title}${rank ? ` · bậc lớp ${rank}` : ''}${evo ? ' · ✨ tiến hóa được!' : ''} (O: bảng Nhân vật)`;
    this.cls.style.setProperty('--cls', c.color);
  }

  setAwaken(what: 'awaken' | 'spin' | 'evolve' | null): void {
    const b = this.awakenBtn;
    if (b.dataset.what === String(what)) return;
    b.dataset.what = String(what);
    b.classList.toggle('hidden', !what);
    if (!what) return;
    const [icon, title, sub] = { awaken: ['✨', 'Thức tỉnh', 'Chọn lớp của bạn'], spin: ['✨', 'Vòng quay', 'Bạn còn lượt quay'], evolve: ['🧬', 'Tiến hóa', 'Đủ điều kiện, mở Cây lớp'] }[what];
    b.querySelector('.awaken-hint-icon')!.textContent = icon;
    b.querySelector('b')!.textContent = title;
    b.querySelector('small')!.textContent = sub;
  }

  /** Buffs and debuffs (statusChips): icon + short timer, keyed so only new ones animate in. */
  setStatus(chips: StatusChipView[]): void {
    const sig = chips.map((c) => `${c.key}:${c.text}`).join('|');
    if (sig === this.chipSig) return;
    this.chipSig = sig;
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
        e = el('span', { class: `sv-fx ${c.cls}` }, [el('span', { class: 'fx-ico', text: c.icon }), el('small', { class: 'fx-t' })]);
        tapTip(e, () => {
          const cur = this.chips.find((x) => x.key === key);
          return cur ? { title: `${cur.icon} ${cur.text}`, lines: [cur.tip] } : null;
        });
        this.chipEls.set(c.key, e);
      }
      e.className = `sv-fx ${c.cls}`;
      const t = e.lastElementChild!;
      // Only the short part (timer / stacks) stays on screen; the full text is in the tooltip.
      const short = shortChip(c.text);
      if (t.textContent !== short) t.textContent = short;
      if (this.chipBox.children[i] !== e) this.chipBox.insertBefore(e, this.chipBox.children[i] ?? null);
    });
    this.syncEffects();
  }

  setGearWarnings(list: GearWarnView[], owed: number): void {
    const sig = `${list.map((w) => `${w.item}${w.left}${w.where}`).join(',')}|${owed}`;
    if (sig === this.gearSig) return;
    this.gearSig = sig;
    const chip = (cls: string, kids: (HTMLElement | string)[], title: string, text: string) => {
      const e = el('span', { class: `sv-fx gear ${cls}` }, kids);
      tapTip(e, () => ({ title, lines: [text] }));
      return e;
    };
    this.gearBox.replaceChildren(
      ...list.map((w) => {
        const broken = w.left <= 0;
        const ico = el('span', { class: 'gw-ico' });
        setItemIcon(ico, w.item);
        return chip(broken ? 'bad crit' : 'bad', [ico, el('small', { class: 'fx-t', text: broken ? '💔' : '🔧' })], `${ITEMS[w.item].name} · ${broken ? 'ĐÃ HỎNG' : `sắp hỏng (${w.left}/${w.max})`}`, `${w.where === 'đang cầm' ? 'Đang cầm' : 'Đang mặc'}. ${broken ? 'Không còn tác dụng. ' : ''}Sửa ở ${workPlace(w.item)} hoặc nhờ thợ rèn ⚒️ trong làng.`);
      }),
      ...(owed ? [chip('info', ['🎁', el('small', { class: 'fx-t', text: String(owed) })], `${owed} món đang được giữ hộ`, 'Túi đồ đầy: dọn chỗ trống là nhận được ngay.')] : []),
    );
    this.syncEffects();
  }

  /** Folded / open card and the survival setting. */
  applyPrefs(): void {
    this.root.classList.toggle('expanded', hudPrefs.survivalExpanded);
    this.toggle.textContent = hudPrefs.survivalExpanded ? '▴' : '▾';
    this.toggle.title = hudPrefs.survivalExpanded ? 'Thu gọn chỉ số' : 'Mở rộng chỉ số';
  }

  private syncEffects(): void {
    this.effects.classList.toggle('hidden', !this.condBox.childElementCount && !this.chipBox.childElementCount && !this.gearBox.childElementCount);
  }
}

/** "Tập trung 6s" → "6s"; texts without a number keep their first word. */
function shortChip(text: string): string {
  const m = /(\d+[,.]?\d*\s*(?:s|giây|%|×)?)\s*$/.exec(text);
  if (m) return m[1].replace(/\s*giây$/, 's').replace(/\s+/g, '');
  return '';
}
