/**
 * Inventory panel: click a slot, then another to swap; right-click to use. Above the bag, the equipment section
 * (trang bị, shared/gear.ts): right-click a gear piece in the bag to wear it, or pick it and click its slot;
 * click or right-click a worn slot to take the piece off.
 */
import { GEAR_PART_INFO, HOTBAR_SIZE, INV_MAX, INV_SIZE, ITEMS, freshOf, gearPart, perishable, isUpgradeable } from '../../../shared/index';
import type { Equipment, GearPart, Inventory } from '../../../shared/index';
import { el } from '../util/dom';
import { EquipView, equipSig } from './gear';
import { itemTip, renderSlot, slotExtraSig, slotNameEl } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';
import { workPlace } from './where';

export interface InventoryDeps {
  getInv(): Inventory;
  getSel(): number;
  swap(from: number, to: number): void;
  /** Throw away `qty` of the item in slot `slot` (C2S discard). */
  discard(slot: number, qty: number): void;
  use(slot: number): void;
  /** Worn gear (SelfState.equip). */
  getEquip(): Equipment | undefined;
  getLevel(): number;
  /** Wear the gear piece in inventory slot `slot` (C2S equip). */
  equip(slot: number): void;
  /** Take off the piece worn in `part` (C2S unequip). */
  unequip(part: GearPart): void;
}

interface Cell {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
}

export class InventoryPanel extends Panel {
  private readonly cells: Cell[] = [];
  private readonly gear: EquipView;
  private picked = -1;
  private sig = '';
  /** Slot whose 🗑️ button was pressed once (second press within 4 s confirms). */
  private discardArm = -1;
  private discardArmAt = 0;
  /** Quantity typed in the discard box (kept across re-renders while the same slot is picked). */
  private discardQty: { slot: number; n: number } | null = null;
  /** Picked-item action bar (reforge). */
  private readonly actions = el('div', { class: 'inv-actions hidden' });
  /** Extra slots of the worn bag (Túi đeo), under the 24 normal ones; hidden without a bag. */
  private readonly bagBox = el('div', { class: 'inv-bag hidden' });
  private readonly bagCaption = el('div', { class: 'inv-caption inv-bag-caption' });

  constructor(
    private readonly deps: InventoryDeps,
    onClose: () => void,
  ) {
    super('🎒 Túi đồ', 'panel-inv', onClose);
    this.gear = new EquipView({
      getEquip: () => this.deps.getEquip(),
      getLevel: () => this.deps.getLevel(),
      getHeld: () => this.deps.getInv()[this.deps.getSel()],
      onClick: (part) => this.onGearCell(part),
      onContext: (part) => {
        this.picked = -1;
        this.takeOff(part);
      },
    });
    const grid = el('div', { class: 'inv-grid' });
    const bagGrid = el('div', { class: 'inv-grid inv-bag-grid' });
    this.bagBox.append(this.bagCaption, bagGrid);
    for (let i = 0; i < INV_MAX; i++) {
      const icon = el('span', { class: 'slot-icon' });
      const qty = el('span', { class: 'slot-qty' });
      const root = el('div', { class: `slot${i < HOTBAR_SIZE ? ' hot' : ''}` }, [
        i < HOTBAR_SIZE ? el('span', { class: 'slot-key', text: String(i + 1) }) : null,
        icon,
        qty,
      ]);
      root.addEventListener('click', () => this.onCell(i));
      root.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.picked = -1;
        const s = this.deps.getInv()[i];
        // Right-click a gear piece: wear it (the server swaps out what was worn there).
        if (s && gearPart(s.item)) this.deps.equip(i);
        else this.deps.use(i);
        this.refresh(true);
      });
      bindTip(root, () => itemTip(this.deps.getInv()[i]));
      if (i >= INV_SIZE) {
        root.classList.add('bag-slot');
        root.append(el('span', { class: 'slot-bagmark', text: '🎒' }));
      }
      (i < INV_SIZE ? grid : bagGrid).append(root);
      this.cells.push({ root, icon, qty });
    }
    this.body.append(
      el('div', { class: 'inv-layout' }, [
        this.gear.root,
        el('div', { class: 'inv-main' }, [el('div', { class: 'inv-caption', text: `Hàng đầu (1–${HOTBAR_SIZE}) là thanh công cụ` }), grid, this.bagBox]),
      ]),
      this.actions,
      el('div', { class: 'hint', text: 'Bấm một ô rồi bấm ô khác để đổi chỗ / gộp · Bấm một ô rồi 🗑️ Bỏ để vứt đi · Chuột phải để dùng, hoặc mặc trang bị · Viền màu = độ hiếm' }),
    );
  }

  hide(): void {
    super.hide();
    this.picked = -1;
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    const sel = this.deps.getSel();
    const equip = this.deps.getEquip();
    let sig = `${this.deps.getLevel()}|${sel}|${this.picked}|${equipSig(equip)}|`;
    for (let i = 0; i < inv.length; i++) {
      const s = inv[i];
      sig += s ? `${s.item}:${s.qty}:${slotExtraSig(s)},` : '-,';
    }
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const extra = Math.max(0, inv.length - INV_SIZE);
    this.bagBox.classList.toggle('hidden', extra === 0);
    const bag = equip?.bag;
    const free = inv.slice(INV_SIZE).filter((x) => !x).length;
    this.bagCaption.textContent = extra ? `🎒 ${bag ? ITEMS[bag.item].name : 'Túi đeo'}: +${extra} ô (còn trống ${free})` : '';
    if (this.picked >= inv.length) this.picked = -1;
    this.cells.forEach((c, i) => {
      c.root.classList.toggle('hidden', i >= inv.length);
      renderSlot(c.icon, c.qty, inv[i]);
      c.root.classList.toggle('selected', i === sel);
      c.root.classList.toggle('picked', i === this.picked);
    });
    const picked = this.picked >= 0 ? inv[this.picked] : null;
    this.gear.render(equip, picked && gearPart(picked.item) ? picked : null);
    this.renderActions(picked ?? null);
  }

  /** Under the bag: what can be done with the picked item: throw it away (🗑️), and where it is worked on. */
  private renderActions(picked: Inventory[number]): void {
    if (!picked) {
      this.actions.classList.add('hidden');
      return;
    }
    const slot = this.picked;
    this.actions.classList.remove('hidden');
    this.actions.replaceChildren(slotNameEl(picked, 'inv-act-name'), ...this.discardControls(slot, picked.qty));
    if (isUpgradeable(picked.item)) this.actions.append(el('span', { class: 'muted', text: `Nâng cấp, sửa: ${workPlace(picked.item)}` }));
  }

  /** 🗑️ Bỏ: a quantity box (stacks) and a button that needs a second press within 4 s. */
  private discardControls(slot: number, have: number): HTMLElement[] {
    const kept = this.discardQty?.slot === slot ? Math.min(have, this.discardQty.n) : have;
    const qty = el('input', { type: 'number', class: 'inv-discard-qty', min: '1', max: String(have), value: String(kept), title: 'Số lượng bỏ đi' });
    qty.addEventListener('input', () => {
      this.discardQty = { slot, n: Math.max(1, Math.floor(Number(qty.value) || have)) };
    });
    const armed = this.discardArm === slot && performance.now() - this.discardArmAt < 4000;
    const btn = el('button', {
      class: `btn btn-small btn-discard${armed ? ' btn-danger' : ''}`,
      text: armed ? '🗑️ Bấm lần nữa để bỏ' : '🗑️ Bỏ',
      title: 'Vứt bỏ hẳn (không lấy lại được)',
      onclick: () => {
        const n = Math.max(1, Math.min(have, Math.floor(Number(qty.value) || have)));
        if (this.discardArm === slot && performance.now() - this.discardArmAt < 4000) {
          this.deps.discard(slot, n);
          this.discardArm = -1;
          this.discardQty = null;
          this.picked = -1;
        } else {
          this.discardArm = slot;
          this.discardArmAt = performance.now();
          this.discardQty = { slot, n };
        }
        this.refresh(true);
      },
    });
    return have > 1 ? [qty, btn] : [btn];
  }

  private onCell(i: number): void {
    const inv = this.deps.getInv();
    if (this.picked < 0) {
      if (inv[i]) this.picked = i;
    } else if (this.picked === i) {
      this.picked = -1;
    } else {
      // Freshness (agent S): merging two stacks of perishable food keeps the shorter shelf life.
      const a = inv[this.picked];
      const b = inv[i];
      if (a && b && a.item === b.item && perishable(a.item) && Math.abs(freshOf(a) - freshOf(b)) >= 60) toast('Gộp: lấy hạn dùng ngắn hơn', 'info');
      this.deps.swap(this.picked, i);
      this.picked = -1;
    }
    this.refresh(true);
  }

  /** A worn slot was clicked: wear the picked bag piece there, or take the worn one off. */
  private onGearCell(part: GearPart): void {
    const { picked } = this;
    this.picked = -1;
    if (picked >= 0) {
      const s = this.deps.getInv()[picked];
      if (s && gearPart(s.item) === part) this.deps.equip(picked);
      else if (s) {
        const want = gearPart(s.item);
        toast(
          want
            ? `${ITEMS[s.item].name} mặc ở ô ${GEAR_PART_INFO[want].name}, không phải ô ${GEAR_PART_INFO[part].name}`
            : `${ITEMS[s.item].name} không phải trang bị: ô ${GEAR_PART_INFO[part].name} chỉ nhận ${GEAR_PART_INFO[part].name.toLowerCase()}`,
          'error',
        );
      }
    } else this.takeOff(part);
    this.refresh(true);
  }

  private takeOff(part: GearPart): void {
    if (!this.deps.getEquip()?.[part]) return;
    const inv = this.deps.getInv();
    if (part === 'bag') {
      // The bag's own slots disappear with it: they must be empty, and the bag itself needs a free normal slot.
      const held = inv.slice(INV_SIZE).filter((s) => !!s).length;
      if (held) {
        toast(`Dọn ${held} món trong các ô 🎒 Túi đeo ra trước khi tháo túi`, 'error');
        return;
      }
      if (!inv.slice(0, INV_SIZE).some((s) => !s)) {
        toast('Túi đồ đã đầy: dọn một ô trống để tháo túi đeo', 'error');
        return;
      }
    }
    if (!inv.some((s) => !s)) {
      toast('Túi đồ đã đầy: dọn một ô trống để tháo trang bị', 'error');
      return;
    }
    this.deps.unequip(part);
    this.refresh(true);
  }
}
