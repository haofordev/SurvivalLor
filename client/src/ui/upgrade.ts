/**
 * Work on items one already has: upgrade +1..+5, repair, and re-roll the affixes (reforge). One row per item of the bag, then
 * the worn gear. Used by the second tab of a crafting building (its own items; at the enchanting table every item with affixes)
 * and by the smith NPC (everything). The server decides; the buttons only mirror its rules (stations.ts canWorkOn).
 */
import {
  GEAR_LEVEL_BONUS,
  GEAR_PARTS,
  GEAR_PART_INFO,
  HOTBAR_SIZE,
  ITEMS,
  ITEM_LEVEL_DAMAGE,
  ITEM_LEVEL_GATHER,
  ITEM_MAX_LEVEL,
  RARITIES,
  affixLabel,
  canAfford,
  countItem,
  gatherPowerWith,
  gearPieceStats,
  hitDamage,
  isUpgradeable,
  itemStation,
  itemUpgradeCostFor,
  repairMats,
  slotLevel,
  slotRarity,
  slotWear,
  stationNeedText,
  stationServes,
} from '../../../shared/index';
import type { CraftStation, GearPart, ItemId, NodeKind, Slot } from '../../../shared/index';
import { el } from '../util/dom';
import { setItemIcon } from './itemCard';
import { GATHER_LABEL, costChips, itemTip, setDurBar, setLevelBadge, setRarity, setTierBadge, slotDamage, slotExtraSig, slotNameEl } from './items';
import { repairBox } from './smith';
import type { SmithDeps } from './smith';
import { bindTip } from './tooltip';
import { workPlace } from './where';

/** "⚔ Sát thương 16 → 19" (just the value at max level). */
function statLine(label: string, now: number | string, next: number | string | null): HTMLElement {
  return el('div', {}, [`${label}: ${now}`, next !== null && next !== now ? el('span', {}, [' → ', el('b', { text: String(next) })]) : null]);
}

/** Công / thủ lines of a gear piece at its level → the next one (only the stats the piece has). */
function gearStatLines(slot: Slot, next: number | null): HTMLElement[] {
  const now = gearPieceStats(slot);
  const after = next === null ? null : gearPieceStats({ ...slot, lvl: next });
  const out: HTMLElement[] = [];
  if (now.atk > 0) out.push(statLine('⚔ Công', `+${now.atk}%`, after ? `+${after.atk}%` : null));
  if (now.hp > 0) out.push(statLine('❤️ Máu tối đa', `+${now.hp}`, after ? `+${after.hp}` : null));
  if (now.def > 0) out.push(statLine('🛡 Thủ', `+${now.def}`, after ? `+${after.def}` : null));
  return out;
}

export class UpgradeList {
  readonly root = el('div', { class: 'craft-view upg-view' });
  private readonly list = el('div', { class: 'craft-list' });
  private readonly empty = el('div', { class: 'upg-empty muted' });
  private sig = '';
  private station: CraftStation | null = null;

  constructor(private readonly d: SmithDeps) {
    this.root.append(
      this.list,
      this.empty,
      el('div', {
        class: 'hint',
        text:
          `Mỗi cấp nâng: +${Math.round(ITEM_LEVEL_DAMAGE * 100)}% sát thương gốc; rìu, cuốc thêm +${ITEM_LEVEL_GATHER} sức chặt, đập; ` +
          `đồ mặc +${Math.round(GEAR_LEVEL_BONUS * 100)}% chỉ số gốc. Tối đa +${ITEM_MAX_LEVEL}. Chợ không nhận đồ đã nâng cấp.`,
      }),
    );
  }

  /** The building whose items are listed (null = everything: the smith NPC). */
  setStation(st: CraftStation | null): void {
    if (st === this.station) return;
    this.station = st;
    this.sig = '';
  }

  /** Listed here: made at this building, or affixes to re-roll at the enchanting table. */
  private belongs(s: Slot): boolean {
    if (!isUpgradeable(s.item)) return false;
    if (!this.station) return true;
    const at = itemStation(s.item);
    return at.station === this.station || (this.station === 'workbench' && !!at.bench) || (this.station === 'enchant_table' && slotRarity(s) > 0);
  }

  refresh(force = false): void {
    const me = this.d.me();
    const eff = this.d.effects();
    const smith = !this.station && this.d.nearSmith();
    const rows: { slot: Slot; where: string; bag?: number; part?: GearPart }[] = [];
    me.inv.forEach((s, i) => {
      if (s && this.belongs(s)) rows.push({ slot: s, where: i < HOTBAR_SIZE ? `phím ${i + 1}` : `túi, ô ${i + 1}`, bag: i });
    });
    for (const part of GEAR_PARTS) {
      const s = me.equip?.[part];
      if (s && this.belongs(s)) rows.push({ slot: s, where: `đang mặc · ${GEAR_PART_INFO[part].name}`, part });
    }
    // Only what the rows show: the list must not be rebuilt under the mouse by unrelated changes.
    const have = new Map<string, number>();
    for (const r of rows) {
      const lvl = slotLevel(r.slot);
      if (lvl < ITEM_MAX_LEVEL) for (const [i, n] of Object.entries(itemUpgradeCostFor(lvl + 1, r.slot.item, eff))) have.set(`${i}:${n}`, countItem(me.inv, i as ItemId));
      for (const i of Object.keys(repairMats(r.slot.item, slotWear(r.slot)))) have.set(i, countItem(me.inv, i as ItemId));
    }
    const lv = [...new Set(rows.map((r) => itemStation(r.slot.item).station))].map((s) => `${s}${this.d.level(s)}`).join();
    const sig = `${this.station}|${smith}|${lv}|${this.d.level('enchant_table')}|${this.d.level('workbench')}|${eff.upgradeCostMult}|${eff.damageMult}|${me.smith?.level}|${countItem(me.inv, 'reforge_stone')}|${[...have].join()}|${rows.map((r) => `${r.where}${r.slot.item}${slotExtraSig(r.slot)}`).join()}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.list.replaceChildren(...rows.map((r) => this.row(r.slot, r.where, r.bag, r.part, smith)));
    this.empty.classList.toggle('hidden', rows.length > 0);
    this.empty.textContent = this.station ? 'Bạn không có món nào nâng cấp hay sửa được ở công trình này. Mỗi món được nâng cấp và sửa ở nơi làm ra nó.' + (this.station === 'enchant_table' ? ' Riêng đồ có dòng phụ thì rèn lại dòng phụ ở đây được, món nào cũng vậy.' : '') : 'Bạn chưa có dụng cụ, vũ khí hay trang bị nào.';
  }

  /** One item: icon, name + where it is, stats now → next, affixes, repair, cost and the buttons. */
  private row(slot: Slot, where: string, bag: number | undefined, part: GearPart | undefined, smith: boolean): HTMLElement {
    const me = this.d.me();
    const eff = this.d.effects();
    const inv = me.inv;
    const d = ITEMS[slot.item];
    const lvl = slotLevel(slot);
    const next = lvl >= ITEM_MAX_LEVEL ? null : lvl + 1;
    const at = itemStation(slot.item);
    const here = smith || stationServes(at, (s) => this.d.level(s));
    /** A guest of the enchanting table: only its affixes are worked on here. */
    const guest = this.station === 'enchant_table' && at.station !== 'enchant_table';

    const icon = el('div', { class: 'craft-icon' });
    setItemIcon(icon, slot.item);
    setLevelBadge(icon, lvl);
    setTierBadge(icon, slot);
    setDurBar(icon, slot);
    setRarity(icon, slotRarity(slot));
    bindTip(icon, () => itemTip(slot, undefined, { noCompare: true }));

    const stats = el('div', { class: 'upg-stats' });
    // Damage with rarity, upgrade and the Strength talent (class and attributes: bảng Nhân vật O).
    const dmgAt = (l: number) => (d.damage ? Math.round(slotDamage({ ...slot, lvl: l }) * eff.damageMult) : hitDamage(slot.item, eff, l));
    if (guest) stats.append(el('div', { class: 'muted', text: `Nâng cấp và sửa ở ${workPlace(slot.item)}` }));
    else if (d.gear) stats.append(...gearStatLines(slot, next));
    else {
      stats.append(statLine('⚔ Sát thương', dmgAt(lvl), next === null ? null : dmgAt(next)));
      for (const kind of Object.keys(d.gather ?? {}) as NodeKind[]) {
        stats.append(statLine(GATHER_LABEL[kind] ?? kind, gatherPowerWith(slot.item, kind, eff, lvl), next === null ? null : gatherPowerWith(slot.item, kind, eff, next)));
      }
    }

    const rar = slotRarity(slot);
    const info = el('div', { class: 'craft-info' }, [
      el('div', { class: 'craft-name' }, [
        slotNameEl(slot),
        rar > 0 ? el('span', { class: 'rar-tag', text: RARITIES[rar].name, style: `--rar-color:${RARITIES[rar].color}` }) : null,
        el('span', { class: 'upg-slot', text: where }),
      ]),
      stats,
      slot.aff?.length ? el('div', { class: 'upg-affixes' }, slot.aff.map((a) => el('span', { class: 'affix-chip', text: affixLabel(a), style: `--rar-color:${RARITIES[rar].color}` }))) : null,
    ]);
    const actions = el('div', { class: 'upg-actions' });
    if (!guest) {
      const fix = !this.station ? null : bag !== undefined ? repairBox({ where: 'bag', slot: bag }, this.d) : part ? repairBox({ where: 'worn', part }, this.d) : null;
      if (fix) info.append(fix);
      if (next === null) actions.append(el('span', { class: 'upg-max', text: `Đã tối đa (+${ITEM_MAX_LEVEL})` }));
      else {
        const cost = itemUpgradeCostFor(next, slot.item, eff);
        const why = !here ? stationNeedText(at) : !canAfford(inv, cost) ? 'Không đủ nguyên liệu' : '';
        info.append(el('div', { class: 'craft-cost' }, [costChips(cost, inv)]));
        if (!here) info.append(el('div', { class: 'craft-bp', text: `📍 ${why}` }));
        actions.append(el('button', {
          class: 'btn btn-primary btn-small btn-upg',
          text: `⬆️ Nâng +${next}`,
          disabled: !!why,
          title: why || `Nâng ${d.name} lên +${next}`,
          onclick: () => (bag !== undefined ? this.d.send({ t: 'itemUpgrade', slot: bag }) : part && this.d.send({ t: 'gearUpgrade', part })),
        }));
      }
    }
    // Reforge (rarity ≥ 1): re-roll the affixes with a reforge stone, where the item is made, at the enchanting table or a smith.
    if (rar > 0) {
      const stones = countItem(inv, 'reforge_stone');
      const stone = ITEMS.reforge_stone;
      const why = bag === undefined ? 'Tháo ra túi đồ để rèn lại' : !here && this.d.level('enchant_table') < 1 ? stationNeedText(at) : stones <= 0 ? `Cần ${stone.name}` : '';
      actions.append(el('button', {
        class: 'btn btn-small btn-reforge',
        text: `${stone.icon} Đổi dòng phụ`,
        disabled: !!why,
        title: why || `Đổi ngẫu nhiên các dòng phụ, giữ món, độ hiếm và cấp (tốn 1 ${stone.name}, có ${stones})`,
        onclick: () => bag !== undefined && this.d.send({ t: 'reforge', slot: bag }),
      }), el('small', { class: 'muted', text: why || `có ${stones} đá rèn` }));
    }
    return el('div', { class: 'craft-row' }, [icon, info, actions]);
  }
}
