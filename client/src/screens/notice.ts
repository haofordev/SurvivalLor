/** Simple message screen (connecting, replaced) or translucent overlay (reconnecting over the game). */
import { el } from '../util/dom';

export interface NoticeButton {
  label: string;
  onClick(): void;
  primary?: boolean;
}

export class NoticeScreen {
  readonly root: HTMLElement;

  constructor(parent: HTMLElement, message: string, buttons: NoticeButton[] = [], opts: { overlay?: boolean; spinner?: boolean } = {}) {
    this.root = el('div', { class: `screen screen-notice${opts.overlay ? ' overlay' : ''}` }, [
      el('div', { class: 'card notice-card' }, [
        opts.spinner ? el('div', { class: 'spinner' }) : null,
        el('div', { class: 'notice-text', text: message }),
        buttons.length
          ? el(
              'div',
              { class: 'notice-buttons' },
              buttons.map((b) => el('button', { class: b.primary ? 'btn btn-primary' : 'btn', text: b.label, onclick: b.onClick })),
            )
          : null,
      ]),
    ]);
    parent.append(this.root);
  }

  destroy(): void {
    this.root.remove();
  }
}
