/** One floating tooltip that follows the cursor. */
import { el } from '../util/dom';

export interface TipContent {
  title: string;
  lines?: string[];
}

let tip: HTMLElement | null = null;

function ensure(): HTMLElement {
  if (!tip) {
    tip = el('div', { class: 'tooltip hidden' });
    document.body.append(tip);
  }
  return tip;
}

export function showTip(x: number, y: number, content: TipContent): void {
  const t = ensure();
  t.replaceChildren(el('div', { class: 'tip-title', text: content.title }), ...(content.lines ?? []).map((l) => el('div', { class: 'tip-line', text: l })));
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
