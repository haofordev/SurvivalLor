/** Item / cost presentation helpers shared by HUD and panels. */
import { ITEMS, countItem } from '../../../shared/index';
import type { Cost, Inventory, ItemId, Slot } from '../../../shared/index';
import { el } from '../util/dom';
import type { TipContent } from './tooltip';

const GATHER_LABEL: Record<string, string> = {
  tree: '🌲 Chặt cây',
  rock: '🪨 Đập đá',
  bush: '🌿 Hái bụi cây',
};

export function itemTip(slot: Slot | null | undefined, extra?: string): TipContent | null {
  if (!slot) return null;
  const d = ITEMS[slot.item];
  const lines: string[] = [];
  if (slot.qty > 1) lines.push(`Số lượng: ${slot.qty}`);
  if (d.food) lines.push(`🍗 +${d.food} no`);
  if (d.heal) lines.push(`❤ +${d.heal} máu`);
  if (d.damage) lines.push(`⚔ Sát thương: ${d.damage}`);
  if (d.ranged) lines.push(`🎯 Tầm bắn ${d.ranged.range} ô, bắn được qua hàng rào · mỗi phát 1 ${ITEMS[d.ranged.ammo].icon} ${ITEMS[d.ranged.ammo].name}`);
  if (d.gather) {
    for (const [kind, power] of Object.entries(d.gather)) lines.push(`${GATHER_LABEL[kind] ?? kind} ×${power}`);
  }
  if (d.food || d.heal) lines.push('F / chuột phải: dùng');
  if (extra) lines.push(extra);
  return { title: `${d.icon} ${d.name}`, lines };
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

/** Signature of item counts, used to skip redundant re-renders. */
export function invCountsSig(inv: Inventory): string {
  let s = '';
  for (const id of Object.keys(ITEMS) as ItemId[]) s += `${countItem(inv, id)},`;
  return s;
}

/** Fills a slot element (expects .slot-icon and .slot-qty children). */
export function renderSlot(icon: HTMLElement, qty: HTMLElement, slot: Slot | null | undefined): void {
  icon.textContent = slot ? ITEMS[slot.item].icon : '';
  qty.textContent = slot && slot.qty > 1 ? String(slot.qty) : '';
}
