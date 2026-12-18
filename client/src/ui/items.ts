/** Item / cost presentation helpers shared by HUD and panels. */
import {
  GEAR_PART_INFO,
  GEAR_SET_BONUS,
  GEAR_TIERS,
  ITEMS,
  ITEM_MAX_LEVEL,
  countItem,
  gearPieceStats,
  isUpgradeable,
  itemLabel,
  leveledDamage,
  leveledGatherPower,
  slotLevel,
} from '../../../shared/index';
import type { Cost, Inventory, ItemId, NodeKind, Slot } from '../../../shared/index';
import { el } from '../util/dom';
import type { TipContent } from './tooltip';
import './shop.css';
import './gear.css';

export const GATHER_LABEL: Record<string, string> = {
  tree: '🌲 Chặt cây',
  rock: '🪨 Đập đá',
  bush: '🌿 Hái bụi cây',
};

export function itemTip(slot: Slot | null | undefined, extra?: string): TipContent | null {
  if (!slot) return null;
  const d = ITEMS[slot.item];
  const lvl = slotLevel(slot);
  const lines: string[] = [];
  if (slot.qty > 1) lines.push(`Số lượng: ${slot.qty}`);
  if (d.food) lines.push(`🍗 +${d.food} no`);
  if (d.heal) lines.push(`❤ +${d.heal} máu`);
  if (d.stamina) lines.push(`⚡ +${d.stamina} thể lực`);
  // Item stats at its upgrade level (talents not included).
  if (d.damage) lines.push(lvl > 0 ? `⚔ Sát thương: ${Math.round(leveledDamage(slot.item, lvl))} (gốc ${d.damage})` : `⚔ Sát thương: ${d.damage}`);
  if (d.ranged) lines.push(`🎯 Tầm bắn ${d.ranged.range} ô, bắn được qua hàng rào · mỗi phát 1 ${ITEMS[d.ranged.ammo].icon} ${ITEMS[d.ranged.ammo].name}`);
  if (d.gather) {
    for (const [kind, power] of Object.entries(d.gather)) {
      const now = leveledGatherPower(slot.item, kind as NodeKind, lvl);
      lines.push(`${GATHER_LABEL[kind] ?? kind} ×${now}${now !== power ? ` (gốc ${power})` : ''}`);
    }
  }
  if (d.gear) lines.push(...gearTipLines(slot));
  if (isUpgradeable(slot.item)) {
    lines.push(lvl >= ITEM_MAX_LEVEL ? `⚒ Nâng cấp: +${lvl} (tối đa)` : `⚒ Nâng cấp: +${lvl}/${ITEM_MAX_LEVEL} · bảng Chế tạo (C), trong rào nhà`);
  }
  if (d.food || d.heal || d.stamina) lines.push(slot.item === 'water' ? 'F / chuột phải: uống (đứng sát sông, hồ thì F uống nước miễn phí)' : 'F / chuột phải: dùng');
  if (extra) lines.push(extra);
  return { title: `${d.icon} ${itemLabel(slot.item, lvl)}`, lines };
}

/** "⚔ Công +10% · 🛡 Thủ +4" for gear stats (parts with 0 are left out). */
export function gearStatText(st: { atk: number; def: number }): string {
  const parts: string[] = [];
  if (st.atk > 0) parts.push(`⚔ Công +${st.atk}%`);
  if (st.def > 0) parts.push(`🛡 Thủ +${st.def}`);
  return parts.join(' · ') || '—';
}

/** Tooltip lines of a gear piece (trang bị, shared/gear.ts): set and part, stats at its level, next level, set bonus. */
export function gearTipLines(slot: Slot): string[] {
  const g = ITEMS[slot.item].gear;
  if (!g) return [];
  const lvl = slotLevel(slot);
  const lines = [`◆ ${GEAR_TIERS[g.tier].name} · ô ${GEAR_PART_INFO[g.part].name}`, gearStatText(gearPieceStats(slot))];
  if (lvl < ITEM_MAX_LEVEL) lines.push(`Lên +${lvl + 1}: ${gearStatText(gearPieceStats({ ...slot, lvl: lvl + 1 }))}`);
  const set = GEAR_SET_BONUS[g.tier];
  lines.push(`✨ Đủ bộ 4 món ${GEAR_TIERS[g.tier].name}: +${set.atk} công, +${set.def} thủ`);
  lines.push('Mặc / tháo: chuột phải trong Túi đồ (I) · cầm trên tay thì không có tác dụng');
  return lines;
}

/**
 * Colors a slot-like element by the gear tier of its item (`gear` class + --gear-color), or clears it
 * (tier 0 = not a gear piece). Used for every slot drawn by renderSlot and for craft icons.
 */
export function setGearTier(root: HTMLElement | null, tier: number): void {
  if (!root) return;
  const def = tier > 0 ? GEAR_TIERS[tier as 1 | 2 | 3] : undefined;
  root.classList.toggle('gear', !!def);
  if (def) {
    root.style.setProperty('--gear-color', def.color);
    root.dataset.tier = String(tier);
  } else {
    root.style.removeProperty('--gear-color');
    delete root.dataset.tier;
  }
}

/** Gear tier of a slot's item (0 when it is not gear). */
export function slotGearTier(slot: Slot | null | undefined): number {
  return slot ? (ITEMS[slot.item].gear?.tier ?? 0) : 0;
}

/** Ingredient chips "🪵 3/6", green when enough, red otherwise. */
export function costChips(cost: Cost, inv: Inventory): HTMLElement {
  const wrap = el('span', { class: 'cost' });
  for (const [item, need] of Object.entries(cost) as [ItemId, number][]) {
    const have = countItem(inv, item);
    wrap.append(
      el('span', {
        class: `chip ${have >= need ? 'ok' : 'bad'}`,
        title: ITEMS[item].name,
        text: `${ITEMS[item].icon} ${have}/${need}`,
      }),
    );
  }
  return wrap;
}

/** Short plain-text cost "🪵6 🪨4". */
export function costText(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, n]) => `${ITEMS[item].icon}${n}`).join(' ');
}

/** Signature of item counts and upgrade levels, used to skip redundant re-renders. */
export function invCountsSig(inv: Inventory): string {
  let s = '';
  for (const id of Object.keys(ITEMS) as ItemId[]) s += `${countItem(inv, id)},`;
  inv.forEach((slot, i) => {
    const lvl = slotLevel(slot);
    if (lvl > 0) s += `${i}+${lvl},`;
  });
  return s;
}

/**
 * Shows the "+N" upgrade badge (a .slot-lvl child, created on demand) on a slot-like element and
 * toggles its `upgraded` class. lvl 0 hides the badge.
 */
export function setLevelBadge(root: HTMLElement | null, lvl: number): void {
  if (!root) return;
  let badge = root.querySelector<HTMLElement>(':scope > .slot-lvl');
  if (lvl > 0 && !badge) {
    badge = el('span', { class: 'slot-lvl' });
    root.append(badge);
  }
  if (badge) {
    badge.textContent = lvl > 0 ? `+${lvl}` : '';
    badge.classList.toggle('hidden', lvl <= 0);
  }
  root.classList.toggle('upgraded', lvl > 0);
}

/** Fills a slot element (expects .slot-icon and .slot-qty children of the same .slot). */
export function renderSlot(icon: HTMLElement, qty: HTMLElement, slot: Slot | null | undefined): void {
  icon.textContent = slot ? ITEMS[slot.item].icon : '';
  const n = slot && slot.qty > 1 ? slot.qty : 0;
  qty.textContent = n ? String(n) : '';
  qty.classList.toggle('big', n >= 1000);
  setLevelBadge(icon.parentElement, slotLevel(slot));
  setGearTier(icon.parentElement, slotGearTier(slot));
}
