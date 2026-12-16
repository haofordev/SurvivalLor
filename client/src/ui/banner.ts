/** Big center-screen announcements (level up, Blood Moon, boss…). Queued, ~3.5 s each with fade. */
import type { BannerKind } from '../../../shared/index';
import { el } from '../util/dom';

const SHOW_MS = 3500;
const MAX_QUEUE = 4;

let root: HTMLElement | null = null;
let vignette: HTMLElement | null = null;
const queue: { kind: BannerKind; text: string; sub?: string }[] = [];
let busy = false;

export function mountBanner(parent: HTMLElement): void {
  if (root) return;
  vignette = el('div', { class: 'banner-vignette' });
  root = el('div', { class: 'banner-layer' });
  parent.append(vignette, root);
}

export function showBanner(kind: BannerKind, text: string, sub?: string): void {
  if (!root) return;
  queue.push({ kind, text, sub });
  while (queue.length > MAX_QUEUE) queue.shift();
  if (!busy) next();
}

/** Drop anything pending (e.g. when leaving the game). */
export function clearBanners(): void {
  queue.length = 0;
}

function next(): void {
  const b = queue.shift();
  if (!b || !root) {
    busy = false;
    return;
  }
  busy = true;
  const node = el('div', { class: `banner banner-${b.kind}` }, [
    el('div', { class: 'banner-text', text: b.text }),
    b.sub ? el('div', { class: 'banner-sub', text: b.sub }) : null,
  ]);
  root.append(node);
  if (b.kind === 'blood' && vignette) {
    vignette.classList.remove('show');
    void vignette.offsetWidth;
    vignette.classList.add('show');
  }
  requestAnimationFrame(() => node.classList.add('show'));
  window.setTimeout(() => {
    node.classList.remove('show');
    node.classList.add('hide');
    window.setTimeout(() => {
      node.remove();
      next();
    }, 450);
  }, SHOW_MS);
}
