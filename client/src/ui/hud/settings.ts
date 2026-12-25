/**
 * HUDSettings (HUD redesign 2026-12-22): a small card opened from ☰ → Giao diện HUD. Every change applies at once and
 * is saved per player (prefs.ts); "Mặc định" restores the defaults.
 */
import { el } from '../../util/dom';
import { NEWS_MODES, VFX_QUALITIES, hudPrefs, resetHudPrefs, setHudPref, type HudPrefs, type MinimapSize } from './prefs';

type BoolKey = { [K in keyof HudPrefs]: HudPrefs[K] extends boolean ? K : never }[keyof HudPrefs];

const TOGGLES: { k: BoolKey; label: string }[] = [
  { k: 'survival', label: 'Chỉ số sinh tồn' },
  { k: 'survivalExpanded', label: 'Chỉ số sinh tồn đầy đủ' },
  { k: 'questTracker', label: 'Theo dõi nhiệm vụ' },
  { k: 'party', label: 'Khung tổ đội' },
  { k: 'notifications', label: 'Thông báo' },
  { k: 'damageNumbers', label: 'Số sát thương' },
  { k: 'enemyBars', label: 'Thanh máu quái' },
  { k: 'quickPins', label: 'Biểu tượng ghim cạnh menu' },
  { k: 'minimapCollapsed', label: 'Thu gọn bản đồ nhỏ' },
  { k: 'figures', label: 'Nhân vật dựng từ mô hình 3D (bản thử)' },
  { k: 'minimal', label: 'Chế độ gọn (chỉ máu, thanh hành động, cảnh báo)' },
];

export class HudSettings {
  readonly root = el('div', { class: 'hud-card hs hidden' });

  constructor(private readonly openKeys: () => void) {
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    window.addEventListener('keydown', this.onKey);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(): void {
    this.render();
    this.root.classList.remove('hidden');
  }

  close(): void {
    this.root.classList.add('hidden');
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKey);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && this.isOpen) this.close();
  };

  /** Re-renders when open (another control changed a preference). */
  refresh(): void {
    if (this.isOpen) this.render();
  }

  private render(): void {
    const p = hudPrefs;
    const range = (label: string, k: 'scale' | 'opacity' | 'volume', min: number, max: number, step: number, fmt: (v: number) => string) => {
      const out = el('b', { text: fmt(p[k]) });
      const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(p[k]) });
      input.addEventListener('input', () => {
        out.textContent = fmt(Number(input.value));
        setHudPref(k, Number(input.value));
      });
      return el('label', { class: 'hs-row' }, [el('span', { text: label }), input, out]);
    };
    const sizes: { v: MinimapSize; label: string }[] = [
      { v: 'small', label: 'Nhỏ' },
      { v: 'medium', label: 'Vừa' },
      { v: 'large', label: 'Lớn' },
    ];
    const mm = el('div', { class: 'hs-seg' }, sizes.map((s) => el('button', { type: 'button', class: p.minimap === s.v ? 'on' : '', text: s.label, onclick: () => {
      setHudPref('minimap', s.v);
      this.render();
    } })));
    const news = el('div', { class: 'hs-seg' }, NEWS_MODES.map((m) => el('button', { type: 'button', class: p.news === m.v ? 'on' : '', text: m.label, onclick: () => {
      setHudPref('news', m.v);
      this.render();
    } })));
    const vfx = el('div', { class: 'hs-seg' }, VFX_QUALITIES.map((m) => el('button', { type: 'button', class: p.vfx === m.v ? 'on' : '', text: m.label, onclick: () => {
      setHudPref('vfx', m.v);
      this.render();
    } })));
    this.root.replaceChildren(
      el('div', { class: 'hs-head' }, [el('b', { text: '🖥️ Giao diện HUD' }), el('button', { class: 'qt-btn', type: 'button', text: '✕', title: 'Đóng (Esc)', onclick: () => this.close() })]),
      range('Cỡ HUD', 'scale', 0.8, 1.3, 0.05, (v) => `${Math.round(v * 100)}%`),
      range('Độ đậm nền', 'opacity', 0.4, 1, 0.05, (v) => `${Math.round(v * 100)}%`),
      range('Âm thanh', 'volume', 0, 1, 0.05, (v) => (v ? `${Math.round(v * 100)}%` : 'Tắt')),
      el('div', { class: 'hs-row' }, [el('span', { text: 'Bản đồ nhỏ' }), mm]),
      el('div', { class: 'hs-row' }, [el('span', { text: '📢 Tin thế giới' }), news]),
      el('div', { class: 'hs-row', title: 'Mức thấp bớt tàn lửa, khói và vết trên đất; đường bay, vùng báo trước và chỗ trúng luôn hiện' }, [el('span', { text: '✨ Hiệu ứng phép' }), vfx]),
      ...TOGGLES.map((t) => {
        const c = el('input', { type: 'checkbox', checked: !!p[t.k] });
        c.addEventListener('change', () => setHudPref(t.k, c.checked));
        return el('label', { class: 'hs-check' }, [c, el('span', { text: t.label })]);
      }),
      el('div', { class: 'hs-foot' }, [
        el('button', { class: 'btn btn-small', type: 'button', text: '⌨️ Phím', onclick: () => {
          this.close();
          this.openKeys();
        } }),
        el('small', { text: 'Lưu riêng cho nhân vật này trên máy này' }),
        el('button', { class: 'btn btn-small', type: 'button', text: '↺ Mặc định', onclick: () => {
          resetHudPrefs();
          this.render();
        } }),
      ]),
    );
  }
}
