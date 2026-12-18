/**
 * Tier (bậc F → SSS, shared/tiers.ts) presentation helpers shared by the talent, skill, character, wheel panels and
 * item tooltips: a colored badge, and the CSS variables (--tier-color, --tier-glow) for borders.
 */
import { TIERS } from '../../../shared/index';
import type { Tier } from '../../../shared/index';
import { el } from '../util/dom';
import './progress.css';

/** A small colored "B" badge (glow for A+). */
export function tierBadge(tier: Tier, cls = ''): HTMLElement {
  const b = el('span', { class: `tier-badge${cls ? ` ${cls}` : ''}`, text: tier, title: TIERS[tier].name });
  paintTier(b, tier);
  return b;
}

/** Sets --tier-color / --tier-glow and data-tier on an element (null clears). */
export function paintTier(root: HTMLElement, tier: Tier | null): void {
  if (!tier) {
    root.style.removeProperty('--tier-color');
    root.style.removeProperty('--tier-glow');
    delete root.dataset.tier;
    return;
  }
  const t = TIERS[tier];
  root.style.setProperty('--tier-color', t.color);
  root.style.setProperty('--tier-glow', t.glow || 'transparent');
  root.dataset.tier = tier;
}
