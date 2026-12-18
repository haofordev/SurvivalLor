/**
 * Top-center toasts, kept small (build mode 2026-12-18: "remove the text warnings or make them UX/UI"; warnings
 * are HUD alert icons now). Errors are small and short (ERROR_MS); identical toasts on screen merge into one with a
 * ×N counter; at most MAX_VISIBLE at a time (the oldest goes first).
 */
import { el } from '../util/dom';

export type ToastLevel = 'info' | 'error';

interface ActiveToast {
  el: HTMLElement;
  text: string;
  count: number;
  timer: number;
}

const MAX_VISIBLE = 3;
const ERROR_MS = 2000;
const INFO_MS = 2800;
let root: HTMLElement | null = null;
const active = new Map<string, ActiveToast>();

export function mountToasts(parent: HTMLElement): void {
  if (root) return;
  root = el('div', { class: 'toasts' });
  parent.append(root);
}

export function toast(text: string, level: ToastLevel = 'info', ms?: number): void {
  if (!root) return;
  const life = level === 'error' ? Math.min(ms ?? ERROR_MS, ERROR_MS) : (ms ?? INFO_MS);
  const key = `${level}|${text}`;
  const existing = active.get(key);
  if (existing) {
    existing.count++;
    existing.el.textContent = `${text} ×${existing.count}`;
    existing.el.classList.remove('bump');
    void existing.el.offsetWidth;
    existing.el.classList.add('bump');
    window.clearTimeout(existing.timer);
    existing.timer = window.setTimeout(() => dismiss(key), life);
    return;
  }
  const node = el('div', { class: `toast toast-${level}${level === 'error' ? ' toast-small' : ''}`, text });
  root.append(node);
  active.set(key, { el: node, text, count: 1, timer: window.setTimeout(() => dismiss(key), life) });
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
