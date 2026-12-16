/** Top-center toasts. Identical toasts already on screen are merged with a counter instead of stacking. */
import { el } from '../util/dom';

export type ToastLevel = 'info' | 'error';

interface ActiveToast {
  el: HTMLElement;
  text: string;
  count: number;
  timer: number;
}

const MAX_VISIBLE = 5;
let root: HTMLElement | null = null;
const active = new Map<string, ActiveToast>();

export function mountToasts(parent: HTMLElement): void {
  if (root) return;
  root = el('div', { class: 'toasts' });
  parent.append(root);
}

export function toast(text: string, level: ToastLevel = 'info', ms = 3000): void {
  if (!root) return;
  const key = `${level}|${text}`;
  const existing = active.get(key);
  if (existing) {
    existing.count++;
    existing.el.textContent = `${text} ×${existing.count}`;
    window.clearTimeout(existing.timer);
    existing.timer = window.setTimeout(() => dismiss(key), ms);
    return;
  }
  const node = el('div', { class: `toast toast-${level}`, text });
  root.append(node);
  active.set(key, { el: node, text, count: 1, timer: window.setTimeout(() => dismiss(key), ms) });
  requestAnimationFrame(() => node.classList.add('show'));
  while (active.size > MAX_VISIBLE) {
    const oldest = active.keys().next().value;
    if (oldest === undefined) break;
    dismiss(oldest);
  }
}

function dismiss(key: string): void {
  const t = active.get(key);
  if (!t) return;
  active.delete(key);
  window.clearTimeout(t.timer);
  t.el.classList.remove('show');
  t.el.classList.add('hide');
  window.setTimeout(() => t.el.remove(), 300);
}
