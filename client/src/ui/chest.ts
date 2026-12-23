/** Chest panel: chest slots next to the player inventory. Click an inventory slot to store it, a chest slot to take it. */
import { INV_MAX } from '../../../shared/index';
import type { Inventory, Slot } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip, renderSlot, showInvCell } from './items';
import { Panel } from './panel';
import { ShareBox, type ShareDeps } from './share';
import { bindTip } from './tooltip';

export interface ChestDeps {
  getInv(): Inventory;
  put(chestId: string, invSlot: number): void;
  take(chestId: string, chestSlot: number): void;
  /** Player closed the panel: send chestClose. */
  closed(chestId: string): void;
  share: ShareDeps;
}

interface Cell {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
}

function makeCell(onClick: () => void, tip: () => ReturnType<typeof itemTip>): Cell {
  const icon = el('span', { class: 'slot-icon' });
  const qty = el('span', { class: 'slot-qty' });
  const root = el('div', { class: 'slot' }, [icon, qty]);
  root.addEventListener('click', onClick);
  bindTip(root, tip);
  return { root, icon, qty };
}

export class ChestPanel extends Panel {
  private chestId: string | null = null;
  private slots: (Slot | null)[] | null = null;
  private readonly title = el('div', { class: 'chest-title' });
  private readonly chestGrid = el('div', { class: 'chest-grid' });
  private readonly loading = el('div', { class: 'muted', text: 'Đang mở kho…' });
  private chestCells: Cell[] = [];
  private readonly invCells: Cell[] = [];
  private sig = '';
  private notify = true;
  private readonly share: ShareBox;

  constructor(
    private readonly deps: ChestDeps,
    onClose: () => void,
  ) {
    super('📦 Kho đồ', 'panel-chest', onClose);
    this.share = new ShareBox(deps.share);
    const invGrid = el('div', { class: 'inv-grid' });
    for (let i = 0; i < INV_MAX; i++) {
      const c = makeCell(
        () => {
          if (this.chestId && this.deps.getInv()[i]) this.deps.put(this.chestId, i);
        },
        () => itemTip(this.deps.getInv()[i], 'Bấm để cất vào kho'),
      );
      invGrid.append(c.root);
      this.invCells.push(c);
    }
    this.body.append(
      el('div', { class: 'chest-cols' }, [
        el('div', { class: 'chest-side' }, [this.title, this.loading, this.chestGrid]),
        el('div', { class: 'chest-side' }, [el('div', { class: 'chest-title', text: '🎒 Túi đồ của bạn' }), invGrid]),
      ]),
      this.share.root,
      el('div', { class: 'hint', text: 'Bấm ô trong túi để cất vào kho · Bấm ô trong kho để lấy ra' }),
    );
  }

  get openId(): string | null {
    return this.chestId;
  }

  /** Opens the panel for a chest or house storage; contents arrive with the `container` message. */
  openFor(id: string, title: string): void {
    this.chestId = id;
    this.slots = null;
    this.title.textContent = title;
    this.chestGrid.replaceChildren();
    this.chestCells = [];
    this.loading.classList.remove('hidden');
    this.share.set(id);
    this.show();
  }

  setContents(id: string, slots: (Slot | null)[]): void {
    if (id !== this.chestId) return;
    this.slots = slots;
    if (this.chestCells.length !== slots.length) {
      this.chestCells = slots.map((_, i) =>
        makeCell(
          () => {
            if (this.chestId && this.slots?.[i]) this.deps.take(this.chestId, i);
          },
          () => itemTip(this.slots?.[i], 'Bấm để lấy ra'),
        ),
      );
      this.chestGrid.replaceChildren(...this.chestCells.map((c) => c.root));
      const cols = slots.length <= 12 ? 4 : slots.length <= 24 ? 6 : 8;
      this.chestGrid.style.gridTemplateColumns = `repeat(${cols}, 56px)`;
    }
    this.loading.classList.add('hidden');
    this.refresh(true);
  }

  /** The server closed the chest (destroyed, out of range, access lost): no chestClose needed. */
  serverClosed(id: string): void {
    if (id !== this.chestId) return;
    this.notify = false;
    this.hide();
    this.notify = true;
  }

  hide(): void {
    super.hide();
    const id = this.chestId;
    this.chestId = null;
    this.slots = null;
    if (id && this.notify) this.deps.closed(id);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    this.share.refresh();
    const inv = this.deps.getInv();
    const sig = JSON.stringify(inv) + JSON.stringify(this.slots);
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.invCells.forEach((c, i) => {
      showInvCell(c.root, i, inv.length);
      renderSlot(c.icon, c.qty, inv[i]);
    });
    if (this.slots) this.chestCells.forEach((c, i) => renderSlot(c.icon, c.qty, this.slots?.[i]));
  }
}
