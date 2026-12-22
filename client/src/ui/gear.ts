/**
 * Equipment section of the inventory panel (trang bị, shared/gear.ts): the 9 worn slots in EQ_PARTS order (head and bag since phase 4), which pieces do
 * not count right now (broken, level too low, shield with a two-handed weapon), the total công / thủ / máu with the set
 * bonus, and a hint when one part is missing for a full set.
 * The inventory panel owns the interactions (pick a bag piece, click a slot); this view only draws and reports clicks.
 */
import { EQ_SET_PARTS, EQ_TIERS, GEAR_PARTS, GEAR_PART_INFO, ITEMS, eqSetBonus, gearDefMult, gearStats, isTwoHanded, itemLevelReq, slotBlock, usableSlot } from '../../../shared/index';
import type { EqTier, Equipment, GearPart, Slot } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip, renderSlot, slotExtraSig } from './items';
import { bindTip, type TipContent } from './tooltip';
import { workPlace } from './where';
import './gear.css';

export interface EquipViewDeps {
  getEquip(): Equipment | undefined;
  /** Character level and the held slot: they decide which worn pieces count. */
  getLevel(): number;
  getHeld(): Slot | null | undefined;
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

/** Signature of the worn gear (item, level, rarity, quality, durability per part), to skip redundant renders. */
export function equipSig(equip: Equipment | undefined): string {
  return GEAR_PARTS.map((p) => {
    const s = equip?.[p];
    return s ? `${s.item}+${slotExtraSig(s)}` : '-';
  }).join(',');
}

/** Why a worn piece gives nothing right now, or null. */
export function wornOff(part: GearPart, s: Slot | undefined, level: number, held: Slot | null | undefined): string | null {
  if (!s) return null;
  const b = slotBlock(s, level);
  if (b === 'broken') return `💔 Hỏng: không cho chỉ số. Sửa ở ${workPlace(s.item)} hoặc nhờ thợ rèn`;
  if (b === 'level') return `🔒 Cần cấp ${itemLevelReq(s.item)}`;
  return part === 'offhand' && isTwoHanded(usableSlot(held, level)) ? '✋ Đang cầm vũ khí hai tay: khiên không có tác dụng' : null;
}

/** Percent of monster damage blocked by `def` thủ points (gearDefMult), rounded. */
export function defPercent(def: number): number {
  return Math.round((1 - gearDefMult(def)) * 100);
}

/** "Thiếu Giày để đủ bộ Thép (+6 công, +6 thủ)" when three of helmet, armor, gloves and boots share a tier; null otherwise. */
export function setHint(equip: Equipment | undefined): string | null {
  const tierOf = (part: GearPart) => (equip?.[part] ? ITEMS[equip[part]!.item].gear?.tier : undefined);
  for (const missing of EQ_SET_PARTS) {
    const rest = EQ_SET_PARTS.filter((p) => p !== missing).map(tierOf);
    const t = rest[0];
    if (!t || rest.some((x) => x !== t) || tierOf(missing) === t) continue;
    const b = eqSetBonus(t as EqTier);
    return `Thiếu ${GEAR_PART_INFO[missing].name} để đủ bộ ${EQ_TIERS[t as EqTier].name} (+${b.atk} công, +${b.def} thủ)`;
  }
  return null;
}

export class EquipView {
  readonly root: HTMLElement;
  private readonly cells = new Map<GearPart, GearCell>();
  private readonly atk = el('span', { class: 'gear-atk' });
  private readonly def = el('span', { class: 'gear-def' });
  private readonly hp = el('span', { class: 'gear-hp' });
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
      el('div', { class: 'gear-stats' }, [this.atk, this.def, this.hp]),
      this.set,
    ]);
  }

  private tip(part: GearPart): TipContent | null {
    const s = this.deps.getEquip()?.[part];
    if (s) return itemTip(s, wornOff(part, s, this.deps.getLevel(), this.deps.getHeld()) ?? 'Đang mặc · bấm hoặc chuột phải để tháo ra túi đồ', { noCompare: true });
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
        delete c.icon.dataset.ico;
      }
      c.root.classList.toggle('empty', !s);
      c.root.classList.toggle('off', !!wornOff(part, s, this.deps.getLevel(), this.deps.getHeld()));
      c.root.classList.toggle('target', !!picked && pickedPart === part);
      c.root.classList.toggle('dim', !!picked && pickedPart !== part);
    }
    const st = gearStats(equip, { level: this.deps.getLevel(), held: this.deps.getHeld() });
    this.atk.textContent = `⚔ Công +${st.atk}%`;
    this.def.replaceChildren(`🛡 Thủ ${st.def} `, el('span', { class: 'gear-def-pct', text: `(−${defPercent(st.def)}% sát thương nhận)` }));
    this.hp.textContent = st.hp ? `❤️ Máu +${st.hp}` : '';
    if (st.set) {
      const b = eqSetBonus(st.set);
      this.set.textContent = `✨ Đủ bộ ${EQ_TIERS[st.set].name}: +${b.atk} công, +${b.def} thủ`;
      this.set.className = 'gear-set';
      this.set.style.color = EQ_TIERS[st.set].color;
    } else {
      const hint = setHint(equip);
      this.set.textContent = hint ?? '';
      this.set.className = `gear-set hint${hint ? '' : ' hidden'}`;
      this.set.style.removeProperty('color');
    }
  }
}
