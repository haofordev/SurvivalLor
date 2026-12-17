/**
 * Inventory panel: click a slot, then another to swap; right-click to use. Above the bag, the equipment section
 * (trang bị, shared/gear.ts): right-click a gear piece in the bag to wear it, or pick it and click its slot;
 * click or right-click a worn slot to take the piece off.
 */
import { GEAR_PART_INFO, HOTBAR_SIZE, INV_SIZE, ITEMS, gearPart } from '../../../shared/index';
import type { Equipment, GearPart, Inventory } from '../../../shared/index';
import { el } from '../util/dom';
import { EquipView, equipSig } from './gear';
import { itemTip, renderSlot } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';

export interface InventoryDeps {
  getInv(): Inventory;
  getSel(): number;
  swap(from: number, to: number): void;
  use(slot: number): void;
  /** Worn gear (SelfState.equip). */
  getEquip(): Equipment | undefined;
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

  constructor(
    private readonly deps: InventoryDeps,
    onClose: () => void,
  ) {
    super('🎒 Túi đồ', 'panel-inv', onClose);
    this.gear = new EquipView({
      getEquip: () => this.deps.getEquip(),
      onClick: (part) => this.onGearCell(part),
      onContext: (part) => {
        this.picked = -1;
        this.takeOff(part);
      },
    });
    const grid = el('div', { class: 'inv-grid' });
    for (let i = 0; i < INV_SIZE; i++) {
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
      grid.append(root);
      this.cells.push({ root, icon, qty });
    }
    this.body.append(
      this.gear.root,
      el('div', { class: 'inv-caption', text: `Hàng đầu (1–${HOTBAR_SIZE}) là thanh công cụ` }),
      grid,
      el('div', { class: 'hint', text: 'Bấm một ô rồi bấm ô khác để đổi chỗ / gộp · Chuột phải để dùng, hoặc mặc trang bị' }),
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
    let sig = `${sel}|${this.picked}|${equipSig(equip)}|`;
    for (let i = 0; i < INV_SIZE; i++) {
      const s = inv[i];
      sig += s ? `${s.item}:${s.qty}:${s.lvl ?? 0},` : '-,';
    }
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.cells.forEach((c, i) => {
      renderSlot(c.icon, c.qty, inv[i]);
      c.root.classList.toggle('selected', i === sel);
      c.root.classList.toggle('picked', i === this.picked);
    });
    const picked = this.picked >= 0 ? inv[this.picked] : null;
    this.gear.render(equip, picked && gearPart(picked.item) ? picked : null);
  }

  private onCell(i: number): void {
    const inv = this.deps.getInv();
    if (this.picked < 0) {
      if (inv[i]) this.picked = i;
    } else if (this.picked === i) {
      this.picked = -1;
    } else {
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
    if (!this.deps.getInv().some((s) => !s)) {
      toast('Túi đồ đã đầy: dọn một ô trống để tháo trang bị', 'error');
      return;
    }
    this.deps.unequip(part);
    this.refresh(true);
  }
}
