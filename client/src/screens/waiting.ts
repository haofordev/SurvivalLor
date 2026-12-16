/** Waiting room shown while the world is closed. Chat works here; the admin can open the world. */
import type { C2S, S2C } from '../../../shared/index';
import { ChatBox, type ChatStore } from '../ui/chat';
import { accountTools } from '../ui/accounts';
import { el } from '../util/dom';

type Status = Extract<S2C, { t: 'status' }>;

export interface WaitingDeps {
  chat: ChatStore;
  send(msg: C2S): void;
  logout(): void;
}

export class WaitingScreen {
  readonly root: HTMLElement;
  private readonly hello: HTMLElement;
  private readonly adminState: HTMLElement;
  private readonly online: HTMLElement;
  private readonly adminBox: HTMLElement;
  private readonly openBtn: HTMLButtonElement;
  private readonly autoClose: HTMLInputElement;
  private readonly chatBox: ChatBox;

  constructor(parent: HTMLElement, deps: WaitingDeps) {
    this.hello = el('div', { class: 'hello' });
    this.adminState = el('span', { class: 'pill' });
    this.online = el('span', { class: 'pill' });

    this.openBtn = el('button', {
      class: 'btn btn-primary btn-big',
      text: '🌍 Mở thế giới',
      onclick: () => {
        deps.send({ t: 'admin', cmd: 'open' });
        this.openBtn.disabled = true;
        window.setTimeout(() => (this.openBtn.disabled = false), 2000);
      },
    });
    this.autoClose = el('input', { type: 'checkbox' });
    this.autoClose.addEventListener('change', () => {
      deps.send({ t: 'admin', cmd: 'autoClose', value: this.autoClose.checked });
      this.autoClose.blur();
    });
    this.adminBox = el('div', { class: 'admin-box hidden' }, [
      el('div', { class: 'admin-title', text: '👑 Bạn là admin' }),
      this.openBtn,
      el('label', { class: 'row check' }, [this.autoClose, el('span', { text: 'Tự đóng thế giới khi admin thoát' })]),
      accountTools((cmd) => deps.send({ t: 'admin', ...cmd })),
    ]);

    this.chatBox = new ChatBox(deps.chat, (text) => deps.send({ t: 'chat', text }));

    this.root = el('div', { class: 'screen screen-waiting' }, [
      el('div', { class: 'card waiting-card' }, [
        el('div', { class: 'waiting-head' }, [
          el('div', { class: 'logo small', text: '🌲' }),
          el('div', {}, [el('h1', { text: 'Wood Survival Online' }), this.hello]),
          el('button', { class: 'btn btn-small btn-ghost', text: 'Đăng xuất', onclick: () => deps.logout() }),
        ]),
        el('div', { class: 'closed-banner' }, [el('div', { class: 'closed-icon', text: '🔒' }), el('div', { text: 'Thế giới đang đóng — chờ admin mở' })]),
        el('div', { class: 'pills' }, [this.adminState, this.online]),
        this.adminBox,
        el('div', { class: 'section-title', text: '💬 Trò chuyện' }),
        this.chatBox.root,
      ]),
    ]);
    parent.append(this.root);
  }

  update(s: Status): void {
    this.hello.replaceChildren('Xin chào, ', el('b', { text: s.username }));
    this.adminState.textContent = s.adminOnline ? '🟢 Admin đang online' : '⚫ Admin đang offline';
    this.adminState.classList.toggle('good', s.adminOnline);
    this.online.textContent = `👥 ${s.online} người đang online`;
    this.adminBox.classList.toggle('hidden', !s.isAdmin);
    if (s.isAdmin) {
      this.autoClose.checked = !!s.autoClose;
    }
  }

  destroy(): void {
    this.chatBox.destroy();
    this.root.remove();
  }
}
