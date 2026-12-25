/**
 * Equipment item card (2026-12-21): the tooltip body of every eq_* piece, also used by the smithing panel and its result.
 * The four separate properties are always shown apart, each with its own label and color: Bậc (tier), Độ hiếm (rarity),
 * Chất lượng (quality), Nâng cấp (upgrade). Below: level and class use, stats with green / red comparison against the
 * held or worn piece, affixes, the special effect, durability, and how the piece is made.
 */
import {
  AFFIXES,
  CLASSES,
  EQ_BASES,
  EQ_PART_INFO,
  EQ_SET_PARTS,
  EQ_TIERS,
  ITEMS,
  ITEM_MAX_LEVEL,
  PLAN_FAMILIES,
  QUALITIES,
  RARITIES,
  affixBias,
  affixLabel,
  eqOf,
  eqSetBonus,
  eqStats,
  gearPieceStats,
  itemLevelReq,
  qualityMult,
  rarityMult,
  slotBlock,
  slotDur,
  slotLevel,
  slotMaxDur,
  slotQuality,
  slotRarity,
  smithRecipe,
  altText,
  weaponStats,
  ITEM_LEVEL_DAMAGE,
  INV_SIZE,
  bagSlots,
} from '../../../shared/index';
import type { AffixId, ClassId, EqBase, ItemId, Slot, WeaponCat } from '../../../shared/index';
import { itemIconUrl } from '../game/art/icons';
import { eqItemIcon } from '../game/art/eqIcons';
import { el } from '../util/dom';
import { gradeBadge, tierNumBadge } from './tier';
import { placeText, workPlace } from './where';
import './smith.css';

/** Puts an item's icon into an element: the pixel icon of equipment, smithing materials and plans, else its emoji. */
export function setItemIcon(root: HTMLElement, item: ItemId | null | undefined): void {
  const key = item ?? '';
  if (root.dataset.ico === key && root.childNodes.length > 0) return;
  root.dataset.ico = key;
  if (!item) {
    root.textContent = '';
    return;
  }
  const url = eqItemIcon(item) ? itemIconUrl(item, 3) : null;
  if (url) root.replaceChildren(el('img', { class: 'px-ico', src: url, alt: '', draggable: false }));
  else root.textContent = ITEMS[item].icon;
}

/** Inline icon (text size) of an item. */
export function inlineIcon(item: ItemId): HTMLElement {
  const s = el('span', { class: 'ico-in' });
  setItemIcon(s, item);
  return s;
}

/** Damage of a held piece: tier base × rarity × quality × upgrade (talents, class and attributes not included). */
export function pieceDamage(slot: Slot): number {
  const d = ITEMS[slot.item].damage ?? 0;
  return Math.round(d * rarityMult(slot) * qualityMult(slot) * (1 + ITEM_LEVEL_DAMAGE * slotLevel(slot)) * 10) / 10;
}

/** How well a weapon kind suits the viewer's class. */
function suits(base: EqBase, cls: ClassId | null | undefined): HTMLElement {
  if (!EQ_BASES[base].weapon) return el('span', { class: 'muted', text: 'Mọi lớp mặc được' });
  const c = cls ? CLASSES[cls] : null;
  const cat = base as WeaponCat;
  if (c?.forbidden?.includes(cat)) return el('span', { class: 'bad', text: `✘ ${c.name} cầm chỉ còn một nửa sát thương` });
  if (c?.weapons.includes(cat)) return el('span', { class: 'ok', text: `★ Hợp với lớp ${c.name}` });
  return el('span', { class: 'muted', text: c ? `Cầm được, nhưng không phải vũ khí chính của ${c.name}` : 'Mọi lớp cầm được' });
}

const num = (n: number): string => String(Math.round(n * 10) / 10).replace('.', ',');

/** ▲ / ▼ difference to the other piece (better = green); nothing when equal. */
function delta(d: number, unit = '', lowerBetter = false): HTMLElement | null {
  if (Math.abs(d) < 0.05) return el('i', { class: 'ic-delta same', text: '=' });
  const good = lowerBetter ? d < 0 : d > 0;
  return el('i', { class: `ic-delta ${good ? 'up' : 'down'}`, text: `${d > 0 ? '▲' : '▼'} ${num(Math.abs(d))}${unit}` });
}

export interface CardOpts {
  /** Character level for the level requirement. */
  level?: number;
  cls?: ClassId | null;
  /** The held / worn piece to compare with; undefined = no comparison, null = that slot is empty. */
  other?: Slot | null;
  otherWhat?: string;
  /** No "how it is made" part (the smithing panel shows it itself). */
  noCraft?: boolean;
  /** No durability, quality and rarity (a recipe: they are rolled when made). */
  recipe?: boolean;
  nameOf?: (item: ItemId) => string;
}

const prop = (label: string, value: string, color: string, cls: string): HTMLElement =>
  el('div', { class: `ic-prop ${cls}`, style: `--c:${color}` }, [el('span', { text: label }), el('b', { text: value })]);

/** The four property boxes. */
export function propRow(slot: Slot, recipe = false): HTMLElement {
  const e = eqOf(slot.item)!;
  const t = EQ_TIERS[e.tier];
  const r = RARITIES[slotRarity(slot)];
  const q = QUALITIES[slotQuality(slot)];
  const lvl = slotLevel(slot);
  const kids = [prop('Bậc', `${e.tier} · ${t.name}`, t.color, 'p-tier')];
  // A bag has a tier only: no rarity, quality or upgrade that would change anything.
  if (!recipe && e.base !== 'bag') {
    kids.push(prop('Độ hiếm', `${r.name} · ${r.grade}`, r.color, 'p-rar'), prop('Chất lượng', q.name, q.color, 'p-qual'), prop('Nâng cấp', `+${lvl}/${ITEM_MAX_LEVEL}`, lvl ? '#ffd27a' : '#8d8478', 'p-upg'));
  }
  return el('div', { class: 'ic-props' }, kids);
}

/** Durability bar with numbers; null for pieces that do not wear. */
export function durabilityRow(slot: Slot): HTMLElement | null {
  const max = slotMaxDur(slot);
  if (!max) return null;
  const d = slotDur(slot);
  const f = d / max;
  const fill = el('div', { class: 'ic-dur-fill' });
  fill.style.width = `${Math.round(f * 100)}%`;
  fill.style.background = durColor(f);
  return el('div', { class: `ic-dur${d <= 0 ? ' broken' : ''}` }, [el('span', { text: d <= 0 ? '💔 HỎNG' : '🔧 Độ bền' }), el('div', { class: 'ic-dur-track' }, [fill]), el('b', { text: `${d}/${max}` })]);
}

export function durColor(f: number): string {
  return f <= 0 ? '#ff3a2a' : f < 0.2 ? '#ff6a3a' : f < 0.5 ? '#e8b83a' : '#74c4e8';
}

/** The card of an equipment piece (slot.item must be eq_*). */
export function itemCard(slot: Slot, o: CardOpts = {}): HTMLElement {
  const e = eqOf(slot.item)!;
  const b = EQ_BASES[e.base];
  const base = eqStats(e.base, e.tier);
  const icon = el('div', { class: 'ic-icon' });
  setItemIcon(icon, slot.item);
  icon.style.setProperty('--rar-color', RARITIES[slotRarity(slot)].color);
  const name = el('div', { class: 'ic-name', text: ITEMS[slot.item].name });
  if (slotRarity(slot) > 0) name.style.color = RARITIES[slotRarity(slot)].color;
  if (slotLevel(slot)) name.append(el('span', { class: 'ic-plus', text: ` +${slotLevel(slot)}` }));
  // Tier (what it is) and rarity grade (how lucky) side by side, never mixed: "Kiếm Đồng [T2] [S]".
  name.append(' ', tierNumBadge(e.tier));
  if (!o.recipe && e.base !== 'bag') name.append(' ', gradeBadge(slotRarity(slot), 'grade-inline'));
  const kind = b.weapon
    ? `Vũ khí · ${b.weapon.type === 'melee' ? 'cận chiến' : b.weapon.type === 'ranged' ? 'tầm xa' : 'phép'} · ${b.weapon.twoHanded ? 'hai tay' : 'một tay'}`
    : e.base === 'bag'
      ? 'Đeo ở ô Túi đeo'
      : `Mặc ở ô ${EQ_PART_INFO[b.part!].name}`;
  const rows: HTMLElement[] = [];
  const cmp = o.other !== undefined && o.other !== slot;
  const other = cmp ? o.other : null;
  const stat = (icon_: string, label: string, value: string, extra: string | null, d: HTMLElement | null) =>
    rows.push(el('div', { class: 'ic-stat' }, [el('span', { text: `${icon_} ${label}` }), el('b', { text: value }), extra ? el('small', { text: extra }) : null, d]));
  if (b.weapon) {
    const w = weaponStats(slot.item);
    const ow = other && ITEMS[other.item].damage ? weaponStats(other.item) : null;
    const dmg = pieceDamage(slot);
    const od = other && ow ? pieceDamage(other) : 0;
    const bonus = Math.round((dmg - base.damage) * 10) / 10;
    stat('⚔️', 'Sát thương', num(dmg), bonus ? `gốc ${num(base.damage)} ${bonus > 0 ? '+' : '−'} ${num(Math.abs(bonus))}` : 'gốc', ow ? delta(dmg - od) : null);
    stat('⏱️', 'Mỗi giây', num(dmg / w.cooldown), `hồi đòn ${String(Math.round(w.cooldown * 100) / 100).replace('.', ',')} giây`, ow ? delta(dmg / w.cooldown - od / ow.cooldown) : null);
    stat('📏', 'Tầm đánh', `${num(w.range)} ô`, null, ow ? delta(w.range - ow.range) : null);
    stat('💥', 'Chí mạng', `${Math.round(w.crit * 100)}%`, `thể lực ${w.stamina}/đòn`, ow ? delta((w.crit - ow.crit) * 100, '%') : null);
  } else if (e.base === 'bag') {
    const n = bagSlots(e.tier);
    const ob = other && eqOf(other.item)?.base === 'bag' ? bagSlots(eqOf(other.item)!.tier) : 0;
    stat('🎒', 'Ô túi đồ', `+${n} ô`, `tổng ${INV_SIZE + n} ô`, cmp ? delta(n - ob, ' ô') : null);
  } else {
    const st = gearPieceStats(slot);
    const os = other ? gearPieceStats(other) : { atk: 0, def: 0, hp: 0 };
    const line = (i: string, label: string, k: 'atk' | 'def' | 'hp', unit: string) => {
      if (!st[k] && !os[k]) return;
      const bonus = st[k] - base[k];
      stat(i, label, `+${st[k]}${unit}`, bonus ? `gốc ${base[k]} ${bonus > 0 ? '+' : '−'} ${Math.abs(bonus)}` : 'gốc', cmp ? delta(st[k] - os[k], unit) : null);
    };
    line('⚔️', 'Công', 'atk', '%');
    line('🛡️', 'Thủ', 'def', '');
    line('❤️', 'Máu tối đa', 'hp', '');
  }
  const aff = (s: Slot | null | undefined) => {
    const m: Partial<Record<AffixId, number>> = {};
    for (const a of s?.aff ?? []) m[a.id] = (m[a.id] ?? 0) + a.v;
    return m;
  };
  const fits = affixBias(o.cls ?? null);
  const affs: HTMLElement[] = (slot.aff ?? []).map((a) => el('div', { class: 'ic-aff' }, [el('span', { text: `◆ ${affixLabel(a)}` }), fits[a.id] ? el('small', { class: 'ic-fit', text: 'hợp lớp' }) : null, cmp && other ? delta(a.v - (aff(other)[a.id] ?? 0), AFFIXES[a.id].unit) : null]));
  if (cmp && other) for (const a of other.aff ?? []) if (!aff(slot)[a.id]) affs.push(el('div', { class: 'ic-aff lost' }, [el('span', { text: `◇ mất ${affixLabel(a)}` })]));

  const need = itemLevelReq(slot.item);
  const low = o.level !== undefined && o.level < need;
  const use = el('div', { class: 'ic-use' }, [
    el('span', { class: low ? 'bad' : 'ok', text: `${low ? '🔒' : '✔'} Cần cấp ${need}${low ? ` (bạn cấp ${o.level})` : ''}` }),
    suits(e.base, o.cls),
  ]);
  const block = o.recipe ? null : slotBlock(slot, o.level ?? 999);
  const kids: (HTMLElement | null)[] = [
    el('div', { class: 'ic-head' }, [icon, el('div', {}, [name, el('div', { class: 'ic-kind', text: kind })])]),
    propRow(slot, o.recipe),
    use,
    cmp ? el('div', { class: 'ic-cmp', text: other ? `${o.otherWhat ?? 'So với'}: ${ITEMS[other.item].name}${slotLevel(other) ? ` +${slotLevel(other)}` : ''}` : (o.otherWhat ?? 'Ô đang trống') }) : null,
    el('div', { class: 'ic-stats' }, rows),
    affs.length ? el('div', { class: 'ic-affs' }, affs) : null,
    b.weapon ? el('div', { class: 'ic-trait' }, [el('b', { text: 'Đặc biệt ' }), b.weapon.desc]) : null,
    b.weapon?.twoHanded ? el('div', { class: 'ic-note', text: '✋ Hai tay: khiên không có tác dụng khi cầm' }) : null,
    b.part && EQ_SET_PARTS.includes(b.part) ? el('div', { class: 'ic-note', text: `✨ Mũ, áo giáp, găng, giày cùng bậc ${e.tier}: +${eqSetBonus(e.tier).atk} công, +${eqSetBonus(e.tier).def} thủ` }) : null,
    e.base === 'bag' ? el('div', { class: 'ic-note', text: '🎒 Không có chỉ số. Muốn tháo túi thì dọn hết các ô 🎒 trước' }) : null,
    o.recipe ? null : durabilityRow(slot),
    !o.recipe && !slotMaxDur(slot) ? el('div', { class: 'ic-note', text: e.base === 'bag' ? '♾️ Túi đeo không hao mòn' : '♾️ Trang sức không hao mòn' }) : null,
    block === 'broken' ? el('div', { class: 'ic-warn', text: b.weapon ? `Hỏng: đánh như tay không. Sửa ở ${workPlace(slot.item)} hoặc nhờ thợ rèn.` : `Hỏng: không cho chỉ số nào. Sửa ở ${workPlace(slot.item)} hoặc nhờ thợ rèn.` }) : null,
  ];
  if (!o.noCraft) kids.push(craftNote(e.base, e.tier));
  return el('div', { class: 'item-card' }, kids);
}

/** "Chế tạo": building, smith level, plan and materials of the piece's recipe. */
function craftNote(base: EqBase, tier: number): HTMLElement | null {
  const r = smithRecipe(`sm_${base}_t${tier}`);
  if (!r) return null;
  return el('div', { class: 'ic-craft' }, [
    el('div', { text: `⚒ Làm ở ${placeText(r)} · thợ rèn cấp ${r.smith}${r.plan ? ` · bản vẽ ${PLAN_FAMILIES[EQ_BASES[base].family].name}` : ''}` }),
    el('div', { class: 'ic-mats' }, (Object.entries(r.cost) as [ItemId, number][]).map(([it, n]) => el('span', {}, [inlineIcon(it), `${n} ${ITEMS[it].name}`]))),
    r.alts.length ? el('div', { class: 'muted', text: `🔁 ${altText(r, (i) => ITEMS[i as ItemId].name)}` }) : null,
  ]);
}
