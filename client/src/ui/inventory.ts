/**
 * Inventory panel: click a slot, then another to swap; right-click to use. Above the bag, the equipment section
 * (trang bị, shared/gear.ts): right-click a gear piece in the bag to wear it, or pick it and click its slot;
 * click or right-click a worn slot to take the piece off.
 */
import { GEAR_PART_INFO, HOTBAR_SIZE, INV_SIZE, ITEMS, countItem, freshOf, gearPart, perishable, slotRarity } from '../../../shared/index';
import type { Equipment, GearPart, Inventory } from '../../../shared/index';
import { el } from '../util/dom';
import { EquipView, equipSig } from './gear';
import { itemTip, renderSlot, slotExtraSig, slotNameEl } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';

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
  /** Re-roll the affixes of the item in slot `slot` with a reforge stone (C2S reforge). */
  reforge(slot: number): void;
  /** Repair (C2S repairItem): the panel shows cost and what is missing (ui/smith.ts repairBox). */
  repairBox(where: 'bag', slot: number): HTMLElement | null;
  /** Inside the own / a town member's claim (the reforge button shows there; the server checks the workbench). */
  atHome(): boolean;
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
    const home = this.deps.atHome();
    let sig = `${this.deps.getLevel()}|${sel}|${this.picked}|${equipSig(equip)}|${home}|`;
    for (let i = 0; i < INV_SIZE; i++) {
      const s = inv[i];
      sig += s ? `${s.item}:${s.qty}:${slotExtraSig(s)},` : '-,';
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
    this.renderActions(inv, picked ?? null, home);
  }

  /** Under the bag: what can be done with the picked item: throw it away (🗑️), and reforge for items with rarity ≥ 1. */
  private renderActions(inv: Inventory, picked: Inventory[number], home: boolean): void {
    if (!picked) {
      this.actions.classList.add('hidden');
      return;
    }
    const slot = this.picked;
    this.actions.classList.remove('hidden');
    this.actions.replaceChildren(slotNameEl(picked, 'inv-act-name'), ...this.discardControls(slot, picked.qty));
    const fix = this.deps.repairBox('bag', slot);
    if (fix) this.actions.append(fix);
    if (slotRarity(picked) < 1) return;
    const stones = countItem(inv, 'reforge_stone');
    const why = stones <= 0 ? `Cần ${ITEMS.reforge_stone.icon} ${ITEMS.reforge_stone.name} (chế tạo từ nguyên liệu quái)` : !home ? 'Đứng gần bàn chế tạo để rèn lại' : '';
    this.actions.append(
      el('span', { class: 'muted', text: why || `Có ${stones} ${ITEMS.reforge_stone.icon}` }),
      el('button', {
        class: 'btn btn-small btn-reforge',
        text: `${ITEMS.reforge_stone.icon} Rèn lại chỉ số phụ`,
        disabled: !!why,
        title: why || 'Đổi ngẫu nhiên các chỉ số phụ (giữ món, độ hiếm, cấp nâng cấp). Tốn 1 Đá rèn.',
        onclick: () => {
          this.deps.reforge(slot);
          this.picked = -1;
          this.refresh(true);
        },
      }),
    );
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
    if (!this.deps.getInv().some((s) => !s)) {
      toast('Túi đồ đã đầy: dọn một ô trống để tháo trang bị', 'error');
      return;
    }
    this.deps.unequip(part);
    this.refresh(true);
  }
}
