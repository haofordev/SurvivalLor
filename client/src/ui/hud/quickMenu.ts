/**
 * QuickMenu (top-right, HUD redesign 2026-12-22): replaces the column of menu buttons with one ☰ button that opens a
 * categorized card, plus the entries the player pinned as small icons beside it. Every keyboard shortcut keeps working
 * (Game.onKeyDown); the card shows them. Badges (unspent points, unseen changelog) show on the entry, its pin and the
 * ☰ button. Other code can add entries with add() (e.g. a new panel and its key).
 */
import { el } from '../../util/dom';
import { tapTip } from './status';
import { hudPrefs, setHudPref } from './prefs';
import { keyOf, type Action } from '../../game/bindings';

export interface MenuEntry {
  /** Passed to onPick (MenuId of hud.ts, or any panel id). */
  id: string;
  icon: string;
  label: string;
  /** Its action in bindings.ts, whose key the card shows ('' = none). */
  key: Action | '';
  cat: MenuCat;
  /** Only for the admin. */
  admin?: boolean;
  /** Can be pinned beside the ☰ button (default true). */
  pin?: boolean;
}

export type MenuCat = 'char' | 'items' | 'skills' | 'quests' | 'world' | 'social' | 'build' | 'system';

const CATS: { id: MenuCat; label: string }[] = [
  { id: 'char', label: 'Nhân vật & lớp' },
  { id: 'items', label: 'Túi đồ & trang bị' },
  { id: 'skills', label: 'Kỹ năng' },
  { id: 'quests', label: 'Nhiệm vụ' },
  { id: 'world', label: 'Thế giới' },
  { id: 'social', label: 'Người chơi & NPC' },
  { id: 'build', label: 'Xây dựng' },
  { id: 'system', label: 'Cài đặt' },
];

export const MENU_ENTRIES: MenuEntry[] = [
  { id: 'character', icon: '🧙', label: 'Nhân vật', key: 'character', cat: 'char' },
  { id: 'looks', icon: '👗', label: 'Ngoại hình', key: '', cat: 'char' },
  { id: 'tree', icon: '🌳', label: 'Cây lớp', key: '', cat: 'char' },
  { id: 'talents', icon: '⭐', label: 'Thiên phú', key: 'talents', cat: 'char' },
  { id: 'inventory', icon: '🎒', label: 'Túi đồ & trang bị', key: 'inventory', cat: 'items' },
  { id: 'skills', icon: '⚔️', label: 'Kỹ năng', key: 'skills', cat: 'skills' },
  { id: 'quests', icon: '📜', label: 'Sổ nhiệm vụ', key: 'quests', cat: 'quests' },
  { id: 'journal', icon: '📔', label: 'Nhật ký', key: 'journal', cat: 'quests' },
  { id: 'map', icon: '🗺️', label: 'Bản đồ', key: 'map', cat: 'world' },
  { id: 'house', icon: '🏠', label: 'Nhà', key: '', cat: 'world' },
  { id: 'players', icon: '👥', label: 'Người chơi', key: 'players', cat: 'social' },
  { id: 'social', icon: '💞', label: 'Quan hệ', key: 'social', cat: 'social' },
  { id: 'town', icon: '🏘️', label: 'Thị trấn', key: 'town', cat: 'social' },
  { id: 'market', icon: '🏪', label: 'Chợ', key: 'market', cat: 'social' },
  { id: 'shop', icon: '🛍️', label: 'Thương nhân', key: 'shop', cat: 'social' },
  { id: 'build', icon: '🏗', label: 'Xây dựng', key: 'build', cat: 'build' },
  { id: 'hudSettings', icon: '🖥️', label: 'Giao diện HUD', key: '', cat: 'system', pin: false },
  { id: 'keys', icon: '⌨️', label: 'Phím điều khiển', key: '', cat: 'system', pin: false },
  { id: 'minimal', icon: '🧘', label: 'Chế độ gọn', key: '', cat: 'system' },
  { id: 'help', icon: '❓', label: 'Trợ giúp', key: 'help', cat: 'system' },
  { id: 'changelog', icon: '📰', label: 'Có gì mới', key: '', cat: 'system' },
  { id: 'admin', icon: '⚙', label: 'Admin', key: '', cat: 'system', admin: true },
];

export class QuickMenu {
  readonly root: HTMLElement;
  private readonly btn: HTMLButtonElement;
  private readonly btnDot = el('span', { class: 'menu-dot hidden' });
  private readonly pins = el('div', { class: 'qm-pins' });
  private readonly card = el('div', { class: 'hud-card qm-card hidden' });
  private readonly entries: MenuEntry[] = [...MENU_ENTRIES];
  private readonly badges = new Map<string, string>();
  private isAdmin = false;
  private pinSig = '';

  constructor(private readonly onPick: (id: string) => void) {
    this.btn = el('button', { class: 'qm-btn', type: 'button', title: 'Menu (mọi bảng và phím tắt)' }, [el('span', { class: 'qm-burger', text: '☰' }), this.btnDot]);
    this.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });
    for (const n of [this.btn, this.card, this.pins]) n.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root = el('div', { class: 'qm' }, [this.pins, this.btn, this.card]);
    document.addEventListener('pointerdown', this.outside, true);
    window.addEventListener('keydown', this.onKey);
    this.renderCard();
  }

  get isOpen(): boolean {
    return !this.card.classList.contains('hidden');
  }

  /** Adds (or replaces) an entry, e.g. a panel added later with its key. */
  add(e: MenuEntry): void {
    const i = this.entries.findIndex((x) => x.id === e.id);
    if (i >= 0) this.entries[i] = e;
    else {
      // Before the system entries.
      const s = this.entries.findIndex((x) => x.cat === 'system');
      this.entries.splice(s < 0 ? this.entries.length : s, 0, e);
    }
    this.renderCard();
    this.renderPins(true);
  }

  setAdmin(on: boolean): void {
    if (on === this.isAdmin) return;
    this.isAdmin = on;
    this.renderCard();
  }

  /** A small badge on an entry ('' hides it). */
  setBadge(id: string, text: string): void {
    if ((this.badges.get(id) ?? '') === text) return;
    if (text) this.badges.set(id, text);
    else this.badges.delete(id);
    for (const d of this.root.querySelectorAll<HTMLElement>(`[data-badge="${id}"]`)) {
      d.textContent = text;
      d.classList.toggle('hidden', !text);
    }
    this.btnDot.classList.toggle('hidden', !this.badges.size);
    this.btnDot.textContent = this.badges.size ? '!' : '';
  }

  open(): void {
    this.renderCard();
    this.card.classList.remove('hidden');
    this.btn.classList.add('on');
  }

  close(): void {
    this.card.classList.add('hidden');
    this.btn.classList.remove('on');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** Pins and minimal-mode state follow the preferences. */
  applyPrefs(): void {
    this.renderPins();
    this.pins.classList.toggle('hidden', !hudPrefs.quickPins);
    for (const b of this.card.querySelectorAll<HTMLElement>('.qm-pin')) b.classList.toggle('on', hudPrefs.pins.includes(b.dataset.id ?? ''));
    const m = this.card.querySelector<HTMLElement>('[data-id="minimal"] .qm-label');
    if (m) m.textContent = hudPrefs.minimal ? 'Tắt chế độ gọn' : 'Chế độ gọn';
  }

  destroy(): void {
    document.removeEventListener('pointerdown', this.outside, true);
    window.removeEventListener('keydown', this.onKey);
  }

  private readonly outside = (e: Event): void => {
    if (!this.isOpen) return;
    const t = e.target;
    if (t instanceof Node && this.root.contains(t)) return;
    this.close();
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && this.isOpen) this.close();
  };

  private badge(id: string): HTMLElement {
    const t = this.badges.get(id) ?? '';
    const d = el('span', { class: `menu-dot${t ? '' : ' hidden'}`, text: t });
    d.dataset.badge = id;
    return d;
  }

  private pick(id: string): void {
    this.close();
    this.onPick(id);
  }

  private renderCard(): void {
    const kids: HTMLElement[] = [];
    for (const c of CATS) {
      const list = this.entries.filter((e) => e.cat === c.id && (!e.admin || this.isAdmin));
      if (!list.length) continue;
      kids.push(el('div', { class: 'qm-cat', text: c.label }));
      for (const e of list) {
        const row = el('div', { class: 'qm-row' });
        row.dataset.id = e.id;
        const go = el('button', { class: 'qm-item', type: 'button', onclick: () => this.pick(e.id) }, [
          el('span', { class: 'qm-ico', text: e.icon }),
          el('span', { class: 'qm-label', text: e.label }),
          this.badge(e.id),
          e.key ? el('kbd', { text: keyOf(e.key) }) : '',
        ]);
        row.append(go);
        if (e.pin !== false) {
          const pin = el('button', { class: `qm-pin${hudPrefs.pins.includes(e.id) ? ' on' : ''}`, type: 'button', text: '📌', title: 'Ghim cạnh nút menu' });
          pin.dataset.id = e.id;
          pin.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const cur = hudPrefs.pins;
            setHudPref('pins', cur.includes(e.id) ? cur.filter((x) => x !== e.id) : [...cur, e.id].slice(-6));
          });
          row.append(pin);
        }
        kids.push(row);
      }
    }
    this.card.replaceChildren(el('div', { class: 'qm-head' }, [el('b', { text: 'Menu' }), el('small', { text: 'Phím tắt dùng được cả khi menu đóng · 📌 ghim lên thanh' })]), el('div', { class: 'qm-grid' }, kids));
    this.applyPrefs();
  }

  private renderPins(force = false): void {
    const ids = hudPrefs.pins.filter((id) => this.entries.some((e) => e.id === id && (!e.admin || this.isAdmin)));
    const sig = ids.join(',');
    if (sig === this.pinSig && !force) return;
    this.pinSig = sig;
    this.pins.replaceChildren(
      ...ids.map((id) => {
        const e = this.entries.find((x) => x.id === id)!;
        const b = el('button', { class: 'qm-pinned', type: 'button', onclick: (ev: Event) => {
          ev.stopPropagation();
          this.pick(id);
        } }, [el('span', { text: e.icon }), this.badge(id)]);
        b.dataset.id = id;
        b.setAttribute('aria-label', e.label);
        tapTip(b, () => ({ title: `${e.icon} ${e.label}${e.key ? ` (${keyOf(e.key)})` : ''}` }));
        return b;
      }),
    );
  }
}
