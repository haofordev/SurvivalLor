/** Base class for the centered in-game panels (inventory, crafting, build, admin, help). */
import { el } from '../util/dom';
import { hideTip } from './tooltip';

export class Panel {
  readonly root: HTMLElement;
  protected readonly body: HTMLElement;

  constructor(title: string, cls: string, onClose: () => void) {
    this.body = el('div', { class: 'panel-body' });
    this.root = el('div', { class: `panel ${cls} hidden` }, [
      el('div', { class: 'panel-head' }, [
        el('span', { class: 'panel-title', text: title }),
        el('button', { class: 'panel-close', text: '✕', title: 'Đóng (Esc)', onclick: onClose }),
      ]),
      this.body,
    ]);
    // Keep clicks inside panels from reaching anything behind them.
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.refresh(true);
  }

  hide(): void {
    this.root.classList.add('hidden');
    hideTip();
  }

  /** Re-render if the underlying data changed (or always when force). */
  refresh(_force = false): void {}
}
