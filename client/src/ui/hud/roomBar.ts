/**
 * RoomBar (interiors 2026-12-23): the small card under the ☰ menu. In a house: its name, floor and hp, with "🏠 Quản lý" and
 * "🏗 Xếp đồ" for whoever may. In another building only its name. Outdoors it shows the own house while it is being attacked.
 */
import { el } from '../../util/dom';

export interface RoomBarView {
  icon: string;
  name: string;
  /** "Tầng hai" etc. */
  sub?: string;
  hp?: { now: number; max: number; hurt: boolean; breached: boolean };
  manage: boolean;
  build: boolean;
  /** Somebody else's house whose next level we may give materials to. */
  fund?: boolean;
}

export class RoomBar {
  private readonly name = el('b', { class: 'rb-name' });
  private readonly sub = el('small', { class: 'rb-sub' });
  private readonly fill = el('div', { class: 'rb-fill' });
  private readonly hpText = el('span', { class: 'rb-hp-text' });
  private readonly hp = el('div', { class: 'rb-hp' }, [this.fill, this.hpText]);
  private readonly warn = el('div', { class: 'rb-warn' });
  private readonly manage: HTMLButtonElement;
  private readonly build: HTMLButtonElement;
  private readonly fund: HTMLButtonElement;
  readonly root: HTMLElement;
  private sig = '';

  constructor(h: { onManage(): void; onBuild(): void; onFund(): void }) {
    this.fund = el('button', { class: 'btn btn-small', type: 'button', text: '🤝 Góp', title: 'Góp nguyên liệu để nâng cấp nhà này', onclick: () => h.onFund() });
    this.manage = el('button', { class: 'btn btn-small', type: 'button', text: '🏠 Quản lý', title: 'Nâng cấp, sửa nhà, mời khách', onclick: () => h.onManage() });
    this.build = el('button', { class: 'btn btn-small', type: 'button', text: '🏗 Xếp đồ', title: 'Đặt và dời đồ đạc ([[build]])', onclick: () => h.onBuild() });
    this.root = el('div', { class: 'hud-card room-bar hidden' }, [el('div', { class: 'rb-head' }, [this.name, this.sub]), this.hp, this.warn, el('div', { class: 'rb-btns' }, [this.manage, this.fund, this.build])]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  set(v: RoomBarView | null): void {
    const sig = v ? JSON.stringify(v) : '';
    if (sig === this.sig) return;
    this.sig = sig;
    this.root.classList.toggle('hidden', !v);
    if (!v) return;
    this.name.textContent = `${v.icon} ${v.name}`;
    this.sub.textContent = v.sub ?? '';
    this.hp.classList.toggle('hidden', !v.hp);
    const w = v.hp;
    if (w) {
      this.fill.style.width = `${Math.max(0, Math.min(100, (100 * w.now) / Math.max(1, w.max)))}%`;
      this.hpText.textContent = `❤ ${Math.ceil(w.now)}/${w.max}`;
    }
    this.root.classList.toggle('hurt', !!w?.hurt);
    this.root.classList.toggle('breached', !!w?.breached);
    this.warn.textContent = w?.breached ? '🚪💥 Cửa đã vỡ: quái vào được khi có người bên trong' : w?.hurt ? '⚠ Nhà bị tấn công' : '';
    this.warn.classList.toggle('hidden', !this.warn.textContent);
    this.manage.classList.toggle('hidden', !v.manage);
    this.build.classList.toggle('hidden', !v.build);
    this.fund.classList.toggle('hidden', !v.fund);
  }
}
