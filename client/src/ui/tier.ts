/**
 * Tier (bậc F → SSS, shared/tiers.ts) presentation helpers shared by the talent, skill, character, wheel panels and
 * item tooltips: a colored badge, and the CSS variables (--tier-color, --tier-glow) for borders.
 */
import { STAGE_NAMES, TIERS } from '../../../shared/index';
import type { ClassStage, Tier } from '../../../shared/index';
import { el } from '../util/dom';
import './progress.css';
import './awaken.css';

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

/**
 * The CLASS RANK emblem (SelfState.rank): a crest in the rank color, used only for the rank so it is never mistaken
 * for the character level (round gold badge), the class stage (row of diamonds) or an item / skill tier (small badge).
 */
export function rankEmblem(rank: Tier | null, size: 'big' | 'mid' | 'mini' = 'mid'): HTMLElement {
  const e = el('span', { class: `rank-emblem ${size}${rank ? '' : ' none'}`, title: rank ? `Bậc lớp ${rank}` : 'Chưa có bậc lớp' }, [el('b', { text: rank ?? '?' })]);
  e.dataset.len = String((rank ?? '?').length);
  paintTier(e, rank);
  return e;
}

const STAGES = Object.keys(STAGE_NAMES).map(Number) as ClassStage[];
/** Class STAGE as diamonds: ◆◆◇◇◇◇ + "Giai đoạn 2 · Chuyên môn". */
export function stageMark(stage: ClassStage, withText = true): HTMLElement {
  return el('span', { class: 'stage-mark', title: `Giai đoạn ${stage}/${STAGES.length}: ${STAGE_NAMES[stage]}` }, [
    el('span', { class: 'stage-gems' }, STAGES.map((i) => el('i', { class: i <= stage ? 'on' : '' }))),
    withText ? el('span', { text: `Giai đoạn ${stage} · ${STAGE_NAMES[stage]}` }) : null,
  ]);
}
