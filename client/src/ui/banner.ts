/** Big center-screen announcements (level up, Blood Moon, boss…). Queued, ~3.5 s each with fade. */
import type { BannerKind } from '../../../shared/index';
import { el } from '../util/dom';

const SHOW_MS = 3500;
const MAX_QUEUE = 4;

let root: HTMLElement | null = null;
let vignette: HTMLElement | null = null;
/** Zone banners (rework phase 5): tinted by the zone color, with a hazard line. */
export interface BannerOpts {
  cls?: string;
  color?: string;
  extra?: string;
}
const queue: { kind: BannerKind; text: string; sub?: string; opts?: BannerOpts }[] = [];
let busy = false;
const ZONE_CLS = 'banner-zone';
/** Ends the zone banner on screen early (null when none is showing). */
let currentZone: (() => void) | null = null;

export function mountBanner(parent: HTMLElement): void {
  if (root) return;
  vignette = el('div', { class: 'banner-vignette' });
  root = el('div', { class: 'banner-layer' });
  parent.append(vignette, root);
}

export function showBanner(kind: BannerKind, text: string, sub?: string, opts?: BannerOpts): void {
  if (!root) return;
  if (opts?.cls === ZONE_CLS) {
    // A newer zone replaces any zone banner still waiting, and cuts a zone banner on screen short.
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].opts?.cls === ZONE_CLS) queue.splice(i, 1);
    if (currentZone) currentZone();
  }
  queue.push({ kind, text, sub, opts });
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
  const node = el('div', { class: `banner banner-${b.kind}${b.opts?.cls ? ` ${b.opts.cls}` : ''}`, style: b.opts?.color ? `--zc:${b.opts.color}` : undefined }, [
    el('div', { class: 'banner-text', text: b.text }),
    b.sub ? el('div', { class: 'banner-sub', text: b.sub }) : null,
    b.opts?.extra ? el('div', { class: 'banner-hazard', text: b.opts.extra }) : null,
  ]);
  root.append(node);
  if (b.kind === 'blood' && vignette) {
    vignette.classList.remove('show');
    void vignette.offsetWidth;
    vignette.classList.add('show');
  }
  requestAnimationFrame(() => node.classList.add('show'));
  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    if (currentZone === finish) currentZone = null;
    node.classList.remove('show');
    node.classList.add('hide');
    window.setTimeout(() => {
      node.remove();
      next();
    }, 450);
  };
  const timer = window.setTimeout(finish, SHOW_MS);
  if (b.opts?.cls === ZONE_CLS) currentZone = finish;
}
