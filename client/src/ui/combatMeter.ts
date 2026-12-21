/**
 * Small meter under the own character (2026-12-21): how far a charge weapon (greatsword, bow) is drawn, or how far the
 * crossbow is reloaded. Game places it at the character's feet every frame while it shows.
 */
import { el } from '../util/dom';

export class CombatMeter {
  readonly root: HTMLElement;
  private readonly fill = el('div', { class: 'cm-fill' });
  private readonly label = el('span');
  private sig = '';

  constructor() {
    this.root = el('div', { class: 'cm-root hidden' }, [el('div', { class: 'cm-track' }, [this.fill]), this.label]);
  }

  set(v: { kind: 'charge' | 'reload'; f: number } | null): void {
    const sig = v ? `${v.kind}${Math.round(v.f * 50)}` : '';
    if (sig === this.sig) return;
    this.sig = sig;
    this.root.classList.toggle('hidden', !v);
    if (!v) return;
    const full = v.f >= 1;
    this.root.className = `cm-root ${v.kind}${full ? ' full' : ''}`;
    this.fill.style.width = `${Math.round(v.f * 100)}%`;
    this.label.textContent = v.kind === 'charge' ? (full ? 'Đầy lực!' : 'Tích lực') : full ? 'Sẵn sàng' : 'Nạp tên';
  }

  place(x: number, y: number): void {
    this.root.style.transform = `translate(${Math.round(x)}px, ${Math.round(y + 14)}px) translateX(-50%)`;
  }
}
