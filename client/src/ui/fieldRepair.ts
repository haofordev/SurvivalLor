/** 🧰 Đe Lưu Động (blessing field_anvil): while it runs, every worn item of the bag and the body can be repaired on the spot. */
import { EQ_PARTS, EQ_PART_INFO, slotMaxDur, slotWear } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip, renderSlot, slotNameEl } from './items';
import { Panel } from './panel';
import { repairBox, type SmithDeps } from './smith';
import { bindTip } from './tooltip';

export class FieldRepairPanel extends Panel {
  private sig = '';
  private readonly head = el('div', { class: 'muted' });
  private readonly list = el('div', { class: 'craft-list' });
  private readonly deps: SmithDeps;

  /** left: seconds the blessing still runs. */
  constructor(deps: SmithDeps, private readonly left: () => number, onClose: () => void) {
    super('🧰 Đe Lưu Động', 'panel-fieldrepair', onClose);
    this.deps = { ...deps, level: () => 99 };
    this.body.append(this.head, this.list);
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const left = Math.ceil(this.left());
    if (left <= 0 && !force) {
      this.hide();
      return;
    }
    this.head.textContent = `Sửa ngay tại chỗ, tốn nguyên liệu như ở công trình.${left > 0 ? ` Còn ${left} giây.` : ''}`;
    const me = this.deps.me();
    const sig = JSON.stringify([me.inv, me.equip]);
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const row = (s: NonNullable<(typeof me.inv)[number]>, where: string, box: HTMLElement | null): HTMLElement => {
      const icon = el('span', { class: 'slot-icon' });
      const qty = el('span', { class: 'slot-qty' });
      const slot = el('div', { class: 'slot' }, [icon, qty]);
      renderSlot(icon, qty, s);
      bindTip(slot, () => itemTip(s, undefined, { noCompare: true }));
      return el('div', { class: 'craft-row' }, [slot, el('div', { class: 'craft-info' }, [el('div', { class: 'craft-name' }, [slotNameEl(s), el('span', { class: 'upg-slot', text: where })]), box])]);
    };
    const rows: HTMLElement[] = [];
    for (const part of EQ_PARTS) {
      const s = me.equip?.[part];
      if (s && slotMaxDur(s) && slotWear(s) > 0) rows.push(row(s, `đang mặc · ${EQ_PART_INFO[part].name}`, repairBox({ where: 'worn', part }, this.deps)));
    }
    me.inv.forEach((s, slot) => {
      if (s && slotMaxDur(s) && slotWear(s) > 0) rows.push(row(s, 'trong túi', repairBox({ where: 'bag', slot }, this.deps)));
    });
    this.list.replaceChildren(...(rows.length ? rows : [el('div', { class: 'sm-empty', text: '✔ Đồ của bạn còn tốt, không có gì phải sửa.' })]));
  }
}
