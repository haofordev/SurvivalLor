/**
 * Character panel (Nhân vật, key O, HUD menu "🧙 Nhân vật"; RPG overhaul 2026-12-18):
 * - left: animated preview, class badge, level, combat rating, "Đổi ngoại hình" (C2S look);
 * - middle: the five attributes (class + allocated + item affixes) with + buttons (C2S attrAdd, shift-click +5),
 *   unspent points and a free reset (C2S attrReset, two-step confirm);
 * - right: the power overview from PowerStats (computePower on the client, same numbers as the server), the class
 *   passive, the worn equipment, and the class section: unlocked classes (tier, active marker, "Đổi lớp" → C2S
 *   classSwitch), locked ones ("Cần Cuộn lớp", or "Dùng cuộn" when one is in the bag), the claim of the story goal
 *   "Chọn con đường" (SelfState.pathReady → class picker in path mode), class details to browse.
 */
import {
  ATTR_IDS,
  ATTR_INFO,
  ATTR_SCALING,
  CLASSES,
  CLASS_CHANGE_COMBAT_SEC,
  CLASS_IDS,
  CLASS_SCROLLS,
  NO_CLASS_NAME,
  GEAR_PARTS,
  GEAR_PART_INFO,
  TIERS,
  classAttrs,
  countItem,
  critChance,
  weaponStats,
} from '../../../shared/index';
import type { AttrId, C2S, ClassId, Look, PowerStats, SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { LookEditor, classDetails } from './classPicker';
import { itemTip, renderSlot } from './items';
import { Panel } from './panel';
import { animatePreview } from './preview';
import './rpg.css';
import { tierBadge } from './tier';
import { toast } from './toast';
import { bindTip } from './tooltip';

export interface CharacterDeps {
  getMe(): SelfState;
  getPower(): PowerStats;
  send(msg: C2S): void;
  /** Opens the class-scroll choice of the story goal "Chọn con đường" (SelfState.pathReady). */
  openPath(): void;
  /** Seconds since the own player last dealt or took damage (client estimate). */
  sinceCombat(): number;
}

const pctOf = (mult: number) => Math.round((mult - 1) * 100);
const signedPct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}%`;

/** What one point does, for the attribute tooltips. */
const ATTR_POINT: Record<AttrId, string> = {
  str: `+${ATTR_SCALING.strMelee * 100}% sát thương cận chiến mỗi điểm`,
  agi: `+${ATTR_SCALING.agiRanged * 100}% sát thương tầm xa mỗi điểm; chí mạng, tốc độ đánh, tốc độ chạy tăng dần (giảm dần hiệu quả)`,
  vit: `+${ATTR_SCALING.vitHp * 100}% máu tối đa mỗi điểm`,
  int: `+${ATTR_SCALING.intMagic * 100}% sát thương phép, +${ATTR_SCALING.intHeal * 100}% hồi máu mỗi điểm; hồi chiêu phép nhanh dần`,
  end: `+${ATTR_SCALING.endStamina * 100}% thể lực tối đa, +${ATTR_SCALING.endRegen * 100}% hồi thể lực, +${ATTR_SCALING.endDef} thủ mỗi điểm`,
};

interface AttrRow {
  total: HTMLElement;
  parts: HTMLElement;
  plus: HTMLButtonElement;
}

export class CharacterPanel extends Panel {
  private readonly canvas = el('canvas', { class: 'ch-canvas' });
  private readonly badge = el('div', { class: 'ch-badge' });
  private readonly levelEl = el('div', { class: 'ch-level' });
  private readonly rating = el('div', { class: 'ch-rating' });
  private readonly lookBox = el('div', { class: 'ch-look hidden' });
  private readonly lookBtn: HTMLButtonElement;
  private readonly editor: LookEditor;
  private previewLook: Look | null = null;
  private readonly attrRows = new Map<AttrId, AttrRow>();
  private readonly points = el('div', { class: 'ch-points' });
  private readonly resetBtn: HTMLButtonElement;
  private readonly stats = el('div', { class: 'ch-stats' });
  private readonly passive = el('div', { class: 'ch-passive' });
  private readonly equip = el('div', { class: 'ch-equip' });
  private readonly change = el('div', { class: 'ch-change' });
  private changeTo: ClassId | null = null;
  private stopAnim: (() => void) | null = null;
  private sig = '';
  private resetTimer = 0;

  constructor(
    private readonly deps: CharacterDeps,
    onClose: () => void,
  ) {
    super('🧙 Nhân vật', 'panel-character', onClose);
    this.editor = new LookEditor(deps.getMe().look, (l) => (this.previewLook = l));
    this.lookBtn = el('button', { class: 'btn btn-small', text: '🎨 Đổi ngoại hình', onclick: () => this.toggleLook() });
    this.lookBox.append(
      this.editor.root,
      el('div', { class: 'ch-look-actions' }, [
        el('button', { class: 'btn btn-primary btn-small', text: 'Lưu', onclick: () => this.saveLook() }),
        el('button', { class: 'btn btn-small btn-ghost', text: 'Hủy', onclick: () => this.toggleLook(false) }),
      ]),
    );
    const left = el('div', { class: 'ch-col ch-left' }, [
      el('div', { class: 'ch-stage' }, [this.canvas]),
      this.badge,
      this.levelEl,
      this.rating,
      this.lookBtn,
      this.lookBox,
    ]);

    const attrList = el('div', { class: 'ch-attrs' });
    for (const a of ATTR_IDS) {
      const info = ATTR_INFO[a];
      const total = el('span', { class: 'ch-attr-total' });
      const parts = el('span', { class: 'ch-attr-parts' });
      const plus = el('button', {
        class: 'ch-plus',
        type: 'button',
        text: '+',
        title: `Cộng 1 điểm vào ${info.name} (Shift: +5)`,
        onclick: (e: MouseEvent) => this.add(a, e.shiftKey ? 5 : 1),
      });
      const row = el('div', { class: 'ch-attr' }, [
        el('span', { class: 'ch-attr-icon', text: info.icon }),
        el('div', { class: 'ch-attr-main' }, [el('div', { class: 'ch-attr-name' }, [el('b', { text: info.name }), el('small', { text: info.short })]), parts]),
        total,
        plus,
      ]);
      bindTip(row, () => ({ title: `${info.icon} ${info.name}`, lines: [info.desc, ATTR_POINT[a], { text: 'Tổng = lớp (tăng theo cấp) + điểm đã cộng + chỉ số phụ của đồ', cls: 'muted' }] }));
      this.attrRows.set(a, { total, parts, plus });
      attrList.append(row);
    }
    this.resetBtn = el('button', { class: 'btn btn-small btn-ghost', text: '♻ Đặt lại điểm', onclick: () => this.onReset() });
    const mid = el('div', { class: 'ch-col ch-mid' }, [
      el('div', { class: 'ch-h', text: 'Chỉ số' }),
      this.points,
      attrList,
      el('div', { class: 'ch-row-end' }, [el('span', { class: 'muted ch-hint', text: 'Shift + bấm: +5 điểm' }), this.resetBtn]),
      el('div', { class: 'ch-h', text: 'Nội tại lớp' }),
      this.passive,
    ]);
    const right = el('div', { class: 'ch-col ch-right' }, [
      el('div', { class: 'ch-h', text: 'Sức mạnh' }),
      this.stats,
      el('div', { class: 'ch-h', text: 'Trang bị' }),
      this.equip,
      el('div', { class: 'ch-h', text: '📜 Lớp nhân vật' }),
      this.change,
    ]);
    this.body.append(el('div', { class: 'ch-grid' }, [left, mid, right]));
  }

  show(): void {
    super.show();
    this.stopAnim?.();
    this.stopAnim = animatePreview(this.canvas, () => {
      const me = this.deps.getMe();
      return {
        cls: me.cls,
        look: this.previewLook ?? me.look,
        armor: me.equip?.armor?.item ?? null,
        held: me.inv[me.sel]?.item ?? null,
        dir: 1,
      };
    });
  }

  hide(): void {
    super.hide();
    this.stopAnim?.();
    this.stopAnim = null;
    this.toggleLook(false);
    this.cancelChange();
    this.resetConfirm();
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const p = this.deps.getPower();
    const calm = this.deps.sinceCombat() >= CLASS_CHANGE_COMBAT_SEC;
        const eqSig = GEAR_PARTS.map((g) => JSON.stringify(me.equip?.[g] ?? null)).join('');
    const sig = [me.level, me.cls, (me.classes ?? []).join(','), me.dead, JSON.stringify(me.alloc), JSON.stringify(me.look), eqSig, JSON.stringify(me.inv), me.pathReady, calm, me.maxHp, me.maxStamina, this.changeTo].join('|');
    if (!force && sig === this.sig) return;
    this.sig = sig;

    const c = me.cls ? CLASSES[me.cls] : null;
    this.badge.textContent = c ? `${c.icon} ${c.name}` : `🧍 ${NO_CLASS_NAME}`;
    if (c) this.badge.append(' ', tierBadge(c.tier));
    this.badge.style.setProperty('--cls', c?.color ?? '#777');
    this.levelEl.textContent = `Cấp ${me.level}${c ? ` · ${c.role}` : ''}`;
    this.rating.replaceChildren(el('small', { text: 'Lực chiến' }), el('b', { text: p.rating.toLocaleString('vi-VN') }));

    // Attributes.
    const base = classAttrs(me.cls, me.level);
    for (const a of ATTR_IDS) {
      const r = this.attrRows.get(a)!;
      const alloc = Math.max(0, Math.floor(me.alloc?.[a] ?? 0));
      const bonus = p.attrs[a] - base[a] - alloc;
      r.total.textContent = String(p.attrs[a]);
      r.parts.replaceChildren(
        el('span', { text: `${c ? 'lớp' : 'gốc'} ${base[a]}` }),
        alloc ? el('span', { class: 'alloc', text: ` + ${alloc} điểm` }) : '',
        bonus ? el('span', { class: 'aff', text: ` + ${bonus} đồ` }) : '',
      );
      r.plus.disabled = p.attrPoints <= 0;
    }
    this.points.replaceChildren(el('span', { text: 'Điểm chưa cộng: ' }), el('b', { class: p.attrPoints > 0 ? 'has' : '', text: String(p.attrPoints) }), el('small', { class: 'muted', text: ' · mỗi cấp +2' }));
    this.points.classList.toggle('has', p.attrPoints > 0);
    const spent = ATTR_IDS.reduce((n, a) => n + Math.max(0, Math.floor(me.alloc?.[a] ?? 0)), 0);
    this.resetBtn.disabled = spent === 0;
    this.passive.textContent = c ? c.passive : 'Chưa có lớp nên chưa có nội tại. Dùng Cuộn lớp 📜 để có lớp.';

    this.renderStats(me, p);
    this.renderEquip(me);
    this.renderChange(me, calm);
  }

  private renderStats(me: SelfState, p: PowerStats): void {
    const held = me.inv[me.sel]?.item ?? null;
    const ws = weaponStats(held);
    const crit = critChance(ws, p.critBonus);
    const reduce = Math.round((1 - 100 / (100 + Math.max(0, p.def))) * 100);
    const rows: [string, string, string, string?][] = [
      ['⚔️', 'Sát thương cận chiến', signedPct(pctOf(p.meleeMult)), 'Từ Sức mạnh và nội tại lớp. Nhân với sát thương vũ khí.'],
      ['🏹', 'Sát thương tầm xa', signedPct(pctOf(p.rangedMult)), 'Cung: từ Nhanh nhẹn và nội tại lớp.'],
      ['🔮', 'Sát thương phép', signedPct(pctOf(p.magicMult)), 'Gậy và kỹ năng phép: từ Trí tuệ và nội tại lớp.'],
      ['🗡️', 'Công (đồ)', `+${Math.round(p.atk)}%`, 'Từ trang bị và chỉ số phụ: mọi đòn × (1 + công / 100).'],
      ['💥', 'Chí mạng', `${Math.round(crit * 100)}%`, `Vũ khí đang cầm ${Math.round(ws.crit * 100)}% + thưởng ${Math.round(p.critBonus * 100)}% (Nhanh nhẹn, lớp, đồ).`],
      ['✴️', 'Sát thương chí mạng', `×${p.critMult.toFixed(2).replace('.', ',')}`],
      ['⏱️', 'Tốc độ đánh', signedPct(Math.round((1 / p.attackSpeedMult - 1) * 100)), 'Từ Nhanh nhẹn (giảm dần hiệu quả).'],
      ['🛡️', 'Thủ', `${Math.round(p.def)} · giảm ${reduce}%`, 'Sát thương nhận × 100 / (100 + thủ). Từ trang bị, Bền bỉ, lớp Hộ vệ.'],
      ['🪓', 'Xuyên giáp', String(Math.round(p.pen)), 'Bỏ qua bấy nhiêu giáp của quái.'],
      ['💚', 'Sức hồi máu', signedPct(pctOf(p.healMult))],
      ['🏃', 'Tốc độ chạy', signedPct(pctOf(p.moveMult))],
      ['❤️', 'Máu tối đa', String(me.maxHp)],
      ['⚡', 'Thể lực tối đa', String(me.maxStamina)],
    ];
    if (p.takenMult < 1) rows.push(['🧱', 'Nhận sát thương', signedPct(pctOf(p.takenMult))]);
    if (p.magicCdMult < 0.995) rows.push(['⏳', 'Hồi chiêu phép', signedPct(pctOf(p.magicCdMult))]);
    if (p.skillStaminaMult < 1) rows.push(['🌿', 'Thể lực kỹ năng', signedPct(pctOf(p.skillStaminaMult))]);
    if (p.rangeBonus > 0) rows.push(['🎯', 'Tầm cung', `+${String(p.rangeBonus).replace('.', ',')} ô`]);
    this.stats.replaceChildren(
      ...rows.map(([icon, name, v, tip]) => {
        const row = el('div', { class: 'ch-stat' }, [el('span', { class: 'ch-stat-icon', text: icon }), el('span', { class: 'ch-stat-name', text: name }), el('b', { text: v })]);
        if (tip) bindTip(row, () => ({ title: `${icon} ${name}`, lines: [tip] }));
        return row;
      }),
    );
  }

  private renderEquip(me: SelfState): void {
    this.equip.replaceChildren(
      ...GEAR_PARTS.map((part) => {
        const s = me.equip?.[part];
        const icon = el('span', { class: 'slot-icon' });
        const qty = el('span', { class: 'slot-qty' });
        const slot = el('div', { class: 'slot ch-eq-slot' }, [icon, qty]);
        renderSlot(icon, qty, s);
        if (!s) {
          icon.textContent = GEAR_PART_INFO[part].icon;
          slot.classList.add('empty');
        }
        bindTip(slot, () => (s ? itemTip(s, 'Đang mặc', { noCompare: true }) : { title: `${GEAR_PART_INFO[part].name}: trống`, lines: ['Mặc trang bị trong Túi đồ (I)'] }));
        return el('div', { class: 'ch-eq' }, [slot, el('small', { text: GEAR_PART_INFO[part].name })]);
      }),
    );
  }

  /**
   * Class section (multi-class, 2026-12-18): every class with its tier; unlocked ones switch with C2S classSwitch
   * (free, anywhere, out of combat), locked ones need a class scroll ("Dùng cuộn" when one is in the bag); the
   * "Chọn con đường" claim; class details to browse.
   */
  private renderChange(me: SelfState, calm: boolean): void {
    const children: (HTMLElement | string)[] = [];
    const unlocked: ClassId[] = me.classes ?? (me.cls ? [me.cls] : []);
    if (me.pathReady) {
      children.push(el('button', { class: 'btn btn-primary btn-small ch-path', text: '📜 Nhận Cuộn lớp (Chọn con đường)', onclick: () => this.deps.openPath() }));
    } else if (!unlocked.length) {
      children.push(el('div', { class: 'muted ch-note', text: 'Bạn là Người sống sót: chưa có lớp. Sống qua đêm đầu tiên, làm tới nhiệm vụ "Chọn con đường" để nhận Cuộn lớp đầu tiên.' }));
    }
    const list = el('div', { class: 'ch-classes' });
    for (const id of CLASS_IDS) {
      const c = CLASSES[id];
      const isUnlocked = unlocked.includes(id);
      if (c.enabled === false) continue;
      const scrollSlot = me.inv.findIndex((x) => x?.item === CLASS_SCROLLS[id]);
      // Hidden classes (round B): only "❔ ???", the tier and the clue until unlocked (or an admin-given scroll is in the bag).
      if (c.hidden && !isUnlocked && scrollSlot < 0) {
        const row = el('div', { class: 'ch-class-row locked ch-class-hidden' }, [
          el('span', { text: '❔' }),
          el('span', { class: 'ch-class-name', text: '???' }),
          tierBadge(c.tier),
          el('span', { class: 'ch-class-clue', text: `“${c.clue ?? 'Lớp bí ẩn'}”` }),
        ]);
        bindTip(row, () => ({ title: '❔ Lớp bí ẩn', sub: `Bậc ${c.tier} · ${TIERS[c.tier].name}`, lines: [`“${c.clue ?? '…'}”`, { text: 'Không có cuộn: tự mở khóa khi bạn làm được điều lời gợi ý nói.', cls: 'muted' }] }));
        list.append(row);
        continue;
      }
      const active = me.cls === id;
      let action: HTMLElement;
      if (active) action = el('span', { class: 'ch-class-active', text: '● Đang dùng' });
      else if (isUnlocked) {
        action = el('button', {
          class: 'btn btn-small btn-primary',
          text: '⇄ Đổi lớp',
          disabled: !calm || me.dead,
          title: calm ? `Đổi sang ${c.name} (miễn phí)` : `Cần không chiến đấu ${CLASS_CHANGE_COMBAT_SEC} giây`,
          onclick: () => this.deps.send({ t: 'classSwitch', cls: id }),
        });
      } else if (scrollSlot >= 0) {
        action = el('button', {
          class: 'btn btn-small',
          text: `📜 Dùng cuộn (×${countItem(me.inv, CLASS_SCROLLS[id])})`,
          disabled: !calm || me.dead,
          onclick: () => this.deps.send({ t: 'use', slot: scrollSlot }),
        });
      } else action = el('span', { class: 'ch-class-lock', text: '🔒 Cần Cuộn lớp' });
      const row = el('div', { class: `ch-class-row${active ? ' active' : ''}${isUnlocked ? '' : ' locked'}` }, [
        el('span', { text: c.icon }),
        el('span', { class: 'ch-class-name', text: c.name }),
        tierBadge(c.tier),
        el('span', { class: 'spacer' }),
        action,
      ]);
      if (!isUnlocked && scrollSlot >= 0) row.classList.remove('locked');
      row.style.setProperty('--cls', c.color);
      bindTip(row, () => ({ title: `${c.icon} ${c.name}`, sub: `${c.role} · ${TIERS[c.tier].name}`, color: c.color, lines: [c.desc, `✦ ${c.passive}`] }));
      list.append(row);
    }
    children.push(list);
    if (unlocked.length > 1 || CLASS_IDS.some((id) => !unlocked.includes(id) && me.inv.some((x) => x?.item === CLASS_SCROLLS[id]))) {
      children.push(el('div', { class: `ch-cond ${calm ? 'ok' : 'bad'}`, text: `${calm ? '✔' : '✘'} Không chiến đấu trong ${CLASS_CHANGE_COMBAT_SEC} giây` }));
    }
    children.push(
      el('div', {
        class: 'muted ch-note',
        text: 'Cuộn lớp 📜 mở khóa một lớp mới (lần đầu được tặng kỹ năng đầu tiên của lớp). Lớp đã mở thì đổi qua lại miễn phí ở đây, ở đâu cũng được. Mỗi lớp giữ điểm chỉ số và thanh kỹ năng riêng; kỹ năng đã học của mọi lớp đều được giữ.',
      }),
    );
    const opts = el(
      'div',
      { class: 'ch-change-opts' },
      CLASS_IDS.filter((id) => !CLASSES[id].hidden || unlocked.includes(id)).map((id) => {
        const c = CLASSES[id];
        const b = el('button', { class: `ch-cls-btn${this.changeTo === id ? ' on' : ''}${me.cls === id ? ' current' : ''}`, type: 'button', onclick: () => this.pickChange(id) }, [
          el('span', { text: c.icon }),
          el('span', { text: c.name }),
        ]);
        b.style.setProperty('--cls', c.color);
        bindTip(b, () => ({ title: `${c.icon} ${c.name}`, sub: c.role, color: c.color, lines: [c.desc, `✦ ${c.passive}`] }));
        return b;
      }),
    );
    children.push(el('div', { class: 'cc-section', text: 'Xem các lớp' }), opts);
    if (this.changeTo) children.push(classDetails(this.changeTo));
    this.change.replaceChildren(...children);
  }

  // ---------------------------------------------------------------- actions

  private add(a: AttrId, n: number): void {
    const p = this.deps.getPower();
    const k = Math.min(n, p.attrPoints);
    if (k <= 0) return;
    this.deps.send({ t: 'attrAdd', attr: a, n: k });
  }

  private onReset(): void {
    if (this.resetBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.deps.send({ t: 'attrReset' });
      return;
    }
    this.resetBtn.classList.add('confirm');
    this.resetBtn.textContent = '⚠ Bấm lần nữa';
    this.resetTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.resetTimer);
    this.resetBtn.classList.remove('confirm');
    this.resetBtn.textContent = '♻ Đặt lại điểm';
  }

  private toggleLook(open?: boolean): void {
    const show = open ?? this.lookBox.classList.contains('hidden');
    this.lookBox.classList.toggle('hidden', !show);
    this.lookBtn.classList.toggle('hidden', show);
    if (show) {
      this.editor.setValue(this.deps.getMe().look);
      this.previewLook = this.deps.getMe().look;
    } else this.previewLook = null;
  }

  private saveLook(): void {
    this.deps.send({ t: 'look', look: this.editor.value });
    toast('🎨 Đã lưu ngoại hình', 'info', 1500);
    this.toggleLook(false);
  }

  private pickChange(id: ClassId): void {
    this.changeTo = this.changeTo === id ? null : id;
    this.refresh(true);
  }

  private cancelChange(): void {
    this.changeTo = null;
    if (this.isOpen) this.refresh(true);
  }
}
