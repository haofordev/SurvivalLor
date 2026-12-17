/** Inventory panel: click a slot, then another to swap; right-click to use. */
import { HOTBAR_SIZE, INV_SIZE } from '../../../shared/index';
import type { Inventory } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip, renderSlot } from './items';
import { Panel } from './panel';
import { bindTip } from './tooltip';

export interface InventoryDeps {
  getInv(): Inventory;
  getSel(): number;
  swap(from: number, to: number): void;
  use(slot: number): void;
}

interface Cell {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
}

export class InventoryPanel extends Panel {
  private readonly cells: Cell[] = [];
  private picked = -1;
  private sig = '';

  constructor(
    private readonly deps: InventoryDeps,
    onClose: () => void,
  ) {
    super('🎒 Túi đồ', 'panel-inv', onClose);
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
        this.deps.use(i);
        this.refresh(true);
      });
      bindTip(root, () => itemTip(this.deps.getInv()[i]));
      grid.append(root);
      this.cells.push({ root, icon, qty });
    }
    this.body.append(
      el('div', { class: 'inv-caption', text: `Hàng đầu (1–${HOTBAR_SIZE}) là thanh công cụ` }),
      grid,
      el('div', { class: 'hint', text: 'Bấm một ô rồi bấm ô khác để đổi chỗ / gộp · Chuột phải để dùng' }),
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
    let sig = `${sel}|${this.picked}|`;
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
}
