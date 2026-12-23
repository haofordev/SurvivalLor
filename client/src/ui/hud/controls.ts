/** Key settings (☰ → Phím điều khiển): click a row, press the new key or mouse button. bindings.ts holds and saves the mapping. */
import { el } from '../../util/dom';
import { ACTION_GROUPS, ACTION_LABELS, PRESETS, bind, codeName, codeOf, currentPreset, isCustom, setPreset, type Action, type Preset } from '../../game/bindings';

export class KeySettings {
  readonly root = el('div', { class: 'hud-card hs ks hidden' });
  private waiting: Action | null = null;
  private note = '';
  private assignedAt = -1e9;

  constructor() {
    this.root.addEventListener('mousedown', this.onMouse, true);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    // Capture: the game must not see the key that is being assigned.
    window.addEventListener('keydown', this.onKey, true);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }
  open(): void {
    this.waiting = null;
    this.note = '';
    this.render();
    this.root.classList.remove('hidden');
  }
  close(): void {
    this.waiting = null;
    this.root.classList.add('hidden');
  }
  destroy(): void {
    window.removeEventListener('keydown', this.onKey, true);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    if (this.waiting) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') this.waiting = null;
      else this.assign(e.code);
      this.render();
    } else if (e.code === 'Escape') {
      e.stopImmediatePropagation();
      this.close();
    }
  };

  private readonly onMouse = (e: MouseEvent): void => {
    if (!this.waiting) {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    this.assign(`Mouse${e.button}`);
    this.render();
  };

  private assign(code: string): void {
    const a = this.waiting!;
    this.waiting = null;
    this.assignedAt = performance.now(); // the click that ends this mouse press is not a new choice
    const r = bind(a, code);
    this.note = r === 'fixed' ? `Không dùng được phím ${codeName(code)}` : r ? `"${ACTION_LABELS[r].split(' · ')[0]}" chuyển sang ${codeName(codeOf(r))}` : '';
  }

  private render(): void {
    const top = this.root.scrollTop;
    const row = (a: Action): HTMLElement => {
      const on = this.waiting === a;
      const b = el('button', { type: 'button', class: `ks-key${on ? ' on' : ''}${isCustom(a) ? ' own' : ''}`, text: on ? 'Bấm phím…' : codeName(codeOf(a)) });
      // click, not mousedown: the capture handler above would take the same press as the new key.
      b.addEventListener('click', () => {
        if (this.waiting === a || performance.now() - this.assignedAt < 250) return;
        this.waiting = a;
        this.note = '';
        this.render();
      });
      return el('div', { class: 'ks-row' }, [el('span', { text: ACTION_LABELS[a] }), b]);
    };
    this.root.replaceChildren(
      el('div', { class: 'hs-head' }, [el('b', { text: '⌨️ Phím điều khiển' }), el('button', { class: 'qt-btn', type: 'button', text: '✕', title: 'Đóng (Esc)', onclick: () => this.close() })]),
      el('div', { class: 'hs-seg ks-seg' }, (Object.keys(PRESETS) as Preset[]).map((p) => el('button', { type: 'button', class: currentPreset() === p ? 'on' : '', text: PRESETS[p].name, title: 'Đặt lại mọi phím theo kiểu này', onclick: () => {
        setPreset(p);
        this.note = '';
        this.render();
      } }))),
      el('small', { class: 'ks-note', text: this.note || 'Bấm vào một phím để đổi. Phím đang dùng cho việc khác thì hai việc đổi phím cho nhau.' }),
      ...ACTION_GROUPS.flatMap((g) => [el('div', { class: 'ks-group', text: g.label }), ...g.list.map(row)]),
    );
    this.root.scrollTop = top;
  }
}
