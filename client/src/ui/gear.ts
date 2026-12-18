/**
 * Equipment section of the inventory panel (trang bị, shared/gear.ts): the worn slots in GEAR_PARTS order (4 set parts + the cloak),
 * the total công / thủ with the set bonus, and a hint when one part is missing for a full set.
 * The inventory panel owns the interactions (pick a bag piece, click a slot); this view only draws and reports clicks.
 */
import { GEAR_PARTS, GEAR_PART_INFO, GEAR_SET_BONUS, GEAR_TIERS, ITEMS, SET_PARTS, gearDefMult, gearStats, slotLevel } from '../../../shared/index';
import type { Equipment, GearPart, GearTier, Slot } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip, renderSlot } from './items';
import { bindTip, type TipContent } from './tooltip';
import './gear.css';

export interface EquipViewDeps {
  getEquip(): Equipment | undefined;
  /** Left click on a worn slot (equip the picked bag piece, or take the worn one off). */
  onClick(part: GearPart): void;
  /** Right click on a worn slot (take it off). */
  onContext(part: GearPart): void;
}

interface GearCell {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
}

/** Signature of the worn gear (item + level per part), to skip redundant renders. */
export function equipSig(equip: Equipment | undefined): string {
  return GEAR_PARTS.map((p) => {
    const s = equip?.[p];
    return s ? `${s.item}+${slotLevel(s)}r${s.rar ?? 0}${(s.aff ?? []).map((x) => x.id + x.v).join('')}` : '-';
  }).join(',');
}

/** Percent of monster damage blocked by `def` thủ points (gearDefMult), rounded. */
export function defPercent(def: number): number {
  return Math.round((1 - gearDefMult(def)) * 100);
}

/**
 * "Thiếu Giày để đủ Bộ Tinh thạch (+10 công, +10 thủ)" when three worn parts share a tier and the fourth
 * does not; null otherwise.
 */
export function setHint(equip: Equipment | undefined): string | null {
  const counts = new Map<GearTier, number>();
  for (const part of SET_PARTS) {
    const g = equip?.[part] ? ITEMS[equip[part]!.item].gear : undefined;
    if (g && g.part === part) counts.set(g.tier, (counts.get(g.tier) ?? 0) + 1);
  }
  for (const [tier, n] of counts) {
    if (n !== 3) continue;
    const missing = SET_PARTS.find((part) => {
      const g = equip?.[part] ? ITEMS[equip[part]!.item].gear : undefined;
      return !g || g.tier !== tier;
    });
    if (!missing) continue;
    const b = GEAR_SET_BONUS[tier];
    return `Thiếu ${GEAR_PART_INFO[missing].name} để đủ ${GEAR_TIERS[tier].name} (+${b.atk} công, +${b.def} thủ)`;
  }
  return null;
}

export class EquipView {
  readonly root: HTMLElement;
  private readonly cells = new Map<GearPart, GearCell>();
  private readonly atk = el('span', { class: 'gear-atk' });
  private readonly def = el('span', { class: 'gear-def' });
  private readonly set = el('div', { class: 'gear-set hidden' });

  constructor(private readonly deps: EquipViewDeps) {
    const slots = el('div', { class: 'gear-slots' });
    for (const part of GEAR_PARTS) {
      const info = GEAR_PART_INFO[part];
      const icon = el('span', { class: 'slot-icon' });
      const qty = el('span', { class: 'slot-qty' });
      const root = el('div', { class: 'slot gear-slot empty', 'data-part': part }, [icon, qty]);
      root.addEventListener('click', () => this.deps.onClick(part));
      root.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.deps.onContext(part);
      });
      bindTip(root, () => this.tip(part));
      slots.append(el('div', { class: 'gear-cell' }, [root, el('span', { class: 'gear-cell-label', text: info.name })]));
      this.cells.set(part, { root, icon, qty });
    }
    this.root = el('div', { class: 'gear-box' }, [
      el('div', { class: 'gear-head' }, [el('span', { text: '🛡️ Trang bị' }), el('span', { class: 'muted', text: 'chuột phải để tháo' })]),
      slots,
      el('div', { class: 'gear-stats' }, [this.atk, this.def]),
      this.set,
    ]);
  }

  private tip(part: GearPart): TipContent | null {
    const s = this.deps.getEquip()?.[part];
    if (s) return itemTip(s, 'Đang mặc · bấm hoặc chuột phải để tháo ra túi đồ');
    return {
      title: `${GEAR_PART_INFO[part].icon} ${GEAR_PART_INFO[part].name}: trống`,
      lines: ['Chuột phải một món trang bị trong túi để mặc,', 'hoặc bấm món đó rồi bấm ô này.'],
    };
  }

  /** Draws the worn pieces; `picked` = the bag slot being moved (its part's slot lights up as the target). */
  render(equip: Equipment | undefined, picked: Slot | null | undefined): void {
    const pickedPart = picked ? (ITEMS[picked.item].gear?.part ?? null) : null;
    for (const part of GEAR_PARTS) {
      const c = this.cells.get(part)!;
      const s = equip?.[part];
      if (s) renderSlot(c.icon, c.qty, s);
      else {
        renderSlot(c.icon, c.qty, null);
        c.icon.textContent = GEAR_PART_INFO[part].icon;
      }
      c.root.classList.toggle('empty', !s);
      c.root.classList.toggle('target', !!picked && pickedPart === part);
      c.root.classList.toggle('dim', !!picked && pickedPart !== part);
    }
    const st = gearStats(equip);
    this.atk.textContent = `⚔ Công +${st.atk}%`;
    this.def.replaceChildren(`🛡 Thủ ${st.def} `, el('span', { class: 'gear-def-pct', text: `(−${defPercent(st.def)}% sát thương nhận)` }));
    if (st.set) {
      const b = GEAR_SET_BONUS[st.set];
      this.set.textContent = `✨ Đủ ${GEAR_TIERS[st.set].name}: +${b.atk} công, +${b.def} thủ`;
      this.set.className = 'gear-set';
      this.set.style.color = GEAR_TIERS[st.set].color;
    } else {
      const hint = setHint(equip);
      this.set.textContent = hint ?? '';
      this.set.className = `gear-set hint${hint ? '' : ' hidden'}`;
      this.set.style.removeProperty('color');
    }
  }
}
