/** Tiny DOM helpers (no framework). */
import { withKeys } from '../game/bindings';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/**
 * Creates an element. Props: `class`, `text`, `onxxx` listeners (e.g. onclick), DOM properties, else attributes.
 * Values that are undefined / null / false are skipped.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const key of Object.keys(props)) {
    const v = props[key];
    if (v === undefined || v === null || v === false) continue;
    if (key === 'class') e.className = String(v);
    else if (key === 'text') e.textContent = withKeys(String(v)); // [[action]] = the player's key
    else if (key === 'title') e.title = withKeys(String(v));
    else if (key.startsWith('on') && typeof v === 'function') e.addEventListener(key.slice(2), v as EventListener);
    else if (key in e) (e as unknown as Record<string, unknown>)[key] = v;
    else e.setAttribute(key, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

const TEXT_INPUT_TYPES = new Set(['text', 'password', 'search', 'email', 'number', 'url', 'tel', '']);

/** True while the user is typing into a text field: game keys must be ignored. */
export function isTyping(): boolean {
  const a = document.activeElement;
  if (!a) return false;
  if (a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement) return true;
  if (a instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(a.type);
  return a instanceof HTMLElement && a.isContentEditable;
}

/** Copies text to the clipboard; falls back to execCommand on plain-http LAN hosts (no secure context). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  const ta = el('textarea', { value: text });
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
