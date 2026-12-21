/** One floating tooltip that follows the cursor. */
import { el } from '../util/dom';

/**
 * A tooltip line: plain text, or text with a class (good = green delta, bad = red delta, muted, affix, head = small
 * section heading) and / or a color (rarity, status).
 */
export type TipLine = string | { text: string; cls?: 'good' | 'bad' | 'muted' | 'affix' | 'head'; color?: string };

export interface TipContent {
  title: string;
  /** Title color (item rarity, class color). */
  color?: string;
  /** Small line under the title (rarity name, item kind). */
  sub?: string;
  lines?: TipLine[];
  /** A ready body instead of title and sub (equipment card); `lines` follow it. */
  node?: HTMLElement;
}

let tip: HTMLElement | null = null;

function ensure(): HTMLElement {
  if (!tip) {
    tip = el('div', { class: 'tooltip hidden' });
    document.body.append(tip);
  }
  return tip;
}

function lineEl(l: TipLine): HTMLElement {
  if (typeof l === 'string') return el('div', { class: 'tip-line', text: l });
  const e = el('div', { class: `tip-line${l.cls ? ` tip-${l.cls}` : ''}`, text: l.text });
  if (l.color) e.style.color = l.color;
  return e;
}

export function showTip(x: number, y: number, content: TipContent): void {
  const t = ensure();
  const title = el('div', { class: 'tip-title', text: content.title });
  if (content.color) title.style.color = content.color;
  t.classList.toggle('card', !!content.node);
  if (content.node) {
    if (content.node.parentElement !== t || t.dataset.n !== String(content.lines?.length ?? 0)) t.replaceChildren(content.node, ...(content.lines ?? []).map(lineEl));
    t.dataset.n = String(content.lines?.length ?? 0);
  } else t.replaceChildren(title, content.sub ? el('div', { class: 'tip-sub', text: content.sub }) : '', ...(content.lines ?? []).map(lineEl));
  t.style.borderColor = content.color ?? '';
  t.classList.remove('hidden');
  const w = t.offsetWidth;
  const h = t.offsetHeight;
  let left = x + 14;
  let top = y + 16;
  if (left + w > window.innerWidth - 6) left = x - w - 10;
  if (top + h > window.innerHeight - 6) top = y - h - 10;
  t.style.left = `${Math.max(4, left)}px`;
  t.style.top = `${Math.max(4, top)}px`;
}

export function hideTip(): void {
  tip?.classList.add('hidden');
}

/** Shows the tooltip returned by `get` while hovering `target` (null = nothing to show). */
export function bindTip(target: HTMLElement, get: () => TipContent | null): void {
  const show = (e: MouseEvent) => {
    const c = get();
    if (c) showTip(e.clientX, e.clientY, c);
    else hideTip();
  };
  target.addEventListener('mouseenter', show);
  target.addEventListener('mousemove', show);
  target.addEventListener('mouseleave', hideTip);
}
