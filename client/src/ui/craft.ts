/**
 * Crafting panel, two tabs: every recipe with have/need per ingredient and station availability, and
 * "⚒ Nâng cấp": every tool / weapon in the bag with its upgrade level, stats now → next and the cost.
 */
import {
  HOTBAR_SIZE,
  ITEMS,
  ITEM_LEVEL_DAMAGE,
  ITEM_LEVEL_GATHER,
  ITEM_MAX_LEVEL,
  RECIPES,
  STATION_NAMES,
  STATION_RANGE,
  canAfford,
  gatherPowerWith,
  hitDamage,
  isUpgradeable,
  itemLabel,
  itemUpgradeCost,
  slotLevel,
} from '../../../shared/index';
import type { Inventory, NodeKind, RecipeDef, StationType, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { GATHER_LABEL, costChips, invCountsSig, itemTip, setLevelBadge } from './items';
import { Panel } from './panel';
import { bindTip } from './tooltip';
import './shop.css';

export interface CraftDeps {
  getInv(): Inventory;
  stationNear(station: StationType): boolean;
  /** Inside the fence of your own house or a town member's house: every station counts as present. */
  atHome(): boolean;
  craft(recipe: string): void;
  /** Own talent effects: the upgrade previews include them. */
  getEffects(): TalentEffects;
  /** Upgrade the tool / weapon in inventory slot `slot` by one level (itemUpgrade). */
  upgrade(slot: number): void;
}

interface Row {
  recipe: RecipeDef;
  cost: HTMLElement;
  station: HTMLElement | null;
  btn: HTMLButtonElement;
}

type Tab = 'craft' | 'upgrade';

/** "⚔ Sát thương 16 → 19" (just the value at max level). */
function statLine(label: string, now: number, next: number | null): HTMLElement {
  return el('div', {}, [`${label}: ${now}`, next !== null && next !== now ? el('span', {}, [' → ', el('b', { text: String(next) })]) : null]);
}

export class CraftPanel extends Panel {
  private readonly rows: Row[] = [];
  private sig = '';
  private tab: Tab = 'craft';
  private readonly tabBtns = new Map<Tab, HTMLButtonElement>();
  private readonly views = new Map<Tab, HTMLElement>();
  private readonly upgWhere = el('div', { class: 'upg-where' });
  private readonly upgList = el('div', { class: 'craft-list' });

  constructor(
    private readonly deps: CraftDeps,
    onClose: () => void,
  ) {
    super('🛠️ Chế tạo', 'panel-craft', onClose);
    const list = el('div', { class: 'craft-list' });
    for (const recipe of RECIPES) {
      const out = ITEMS[recipe.out];
      const cost = el('div', { class: 'craft-cost' });
      const station = recipe.station ? el('div', { class: 'craft-station' }) : null;
      const btn = el('button', { class: 'btn btn-primary btn-small', text: 'Chế tạo', onclick: () => this.deps.craft(recipe.id) });
      const icon = el('div', { class: 'craft-icon', text: out.icon });
      bindTip(icon, () => itemTip({ item: recipe.out, qty: recipe.qty }));
      list.append(
        el('div', { class: 'craft-row' }, [
          icon,
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name', text: recipe.qty > 1 ? `${out.name} ×${recipe.qty}` : out.name }),
            cost,
            station,
          ]),
          btn,
        ]),
      );
      this.rows.push({ recipe, cost, station, btn });
    }
    const tabs = el('div', { class: 'craft-tabs' });
    const tabDefs: [Tab, string][] = [
      ['craft', '🛠️ Chế tạo'],
      ['upgrade', '⚒ Nâng cấp'],
    ];
    for (const [id, label] of tabDefs) {
      const b = el('button', { class: 'mk-tab', text: label, onclick: () => this.setTab(id) });
      this.tabBtns.set(id, b);
      tabs.append(b);
    }
    const craftView = el('div', { class: 'craft-view' }, [
      list,
      el('div', { class: 'hint', text: `🏠 Trong hàng rào nhà bạn (hoặc nhà người cùng thành) có sẵn mọi trạm chế tạo. Ở ngoài, trạm phải trong phạm vi ${STATION_RANGE} ô.` }),
    ]);
    const upgradeView = el('div', { class: 'craft-view' }, [
      this.upgWhere,
      this.upgList,
      el('div', {
        class: 'hint',
        text:
          `Mỗi cấp: +${Math.round(ITEM_LEVEL_DAMAGE * 100)}% sát thương gốc; rìu, cuốc thêm +${ITEM_LEVEL_GATHER} sức chặt cây / đập đá. ` +
          `Tối đa +${ITEM_MAX_LEVEL}, từ +4 cần thêm mảnh cổ vật ${ITEMS.ancient_shard.icon}. Cấp nâng cấp đi theo món đồ (đổi ô, cất kho vẫn giữ); Chợ không nhận đồ đã nâng cấp.`,
      }),
    ]);
    this.views.set('craft', craftView);
    this.views.set('upgrade', upgradeView);
    this.body.append(tabs, craftView, upgradeView);
    this.setTab('craft');
  }

  private setTab(tab: Tab): void {
    this.tab = tab;
    for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === tab);
    for (const [id, v] of this.views) v.classList.toggle('hidden', id !== tab);
    this.refresh(true);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    const near: Partial<Record<StationType, boolean>> = {};
    const home = this.deps.atHome();
    for (const r of this.rows) if (r.recipe.station && near[r.recipe.station] === undefined) near[r.recipe.station] = home || this.deps.stationNear(r.recipe.station);
    // Upgrades need the workbench, like crafting: inside the (town) house fence or near one.
    const bench = near.workbench ?? (home || this.deps.stationNear('workbench'));
    const eff = this.deps.getEffects();
    let upgSig = '';
    inv.forEach((s, i) => {
      if (s && isUpgradeable(s.item)) upgSig += `${i}:${s.item}:${slotLevel(s)},`;
    });
    const effSig = `${eff.damageMult}|${eff.gatherBonus.tree},${eff.gatherBonus.rock},${eff.gatherBonus.bush}`;
    const sig = `${this.tab}|${invCountsSig(inv)}|${home ? 1 : 0}${bench ? 1 : 0}${near.campfire ? 1 : 0}|${upgSig}|${effSig}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (this.tab === 'upgrade') this.renderUpgrades(inv, eff, home, bench);
    for (const r of this.rows) {
      r.cost.replaceChildren(costChips(r.recipe.cost, inv));
      const afford = canAfford(inv, r.recipe.cost);
      let stationOk = true;
      if (r.recipe.station && r.station) {
        stationOk = !!near[r.recipe.station];
        r.station.textContent = home ? `✔ ${STATION_NAMES[r.recipe.station]}: có sẵn trong nhà` : `${stationOk ? '✔' : '✘'} Cần ở gần: ${STATION_NAMES[r.recipe.station]} (hoặc về nhà)`;
        r.station.className = `craft-station ${stationOk ? 'ok' : 'bad'}`;
      }
      r.btn.disabled = !afford || !stationOk;
      r.btn.title = !afford ? 'Không đủ nguyên liệu' : !stationOk ? 'Cần ở gần trạm chế tạo hoặc trong hàng rào nhà' : '';
    }
  }

  /** The "⚒ Nâng cấp" tab: one row per tool / weapon slot (the server decides, the button only mirrors it). */
  private renderUpgrades(inv: Inventory, eff: TalentEffects, home: boolean, bench: boolean): void {
    this.upgWhere.textContent = !bench
      ? '✘ Về trong hàng rào nhà để nâng cấp'
      : home
        ? '✔ Đang ở trong hàng rào nhà: nâng cấp được'
        : `✔ Đang ở gần ${STATION_NAMES.workbench}: nâng cấp được`;
    this.upgWhere.className = `upg-where ${bench ? 'ok' : 'bad'}`;

    const rows: HTMLElement[] = [];
    inv.forEach((slot, i) => {
      if (!slot || !isUpgradeable(slot.item)) return;
      const d = ITEMS[slot.item];
      const lvl = slotLevel(slot);
      const atMax = lvl >= ITEM_MAX_LEVEL;
      const next = atMax ? null : lvl + 1;

      const icon = el('div', { class: 'craft-icon', text: d.icon });
      setLevelBadge(icon, lvl);
      bindTip(icon, () => itemTip(this.deps.getInv()[i]));

      const stats = el('div', { class: 'upg-stats' }, [statLine('⚔ Sát thương', hitDamage(slot.item, eff, lvl), next === null ? null : hitDamage(slot.item, eff, next))]);
      for (const kind of Object.keys(d.gather ?? {}) as NodeKind[]) {
        stats.append(
          statLine(GATHER_LABEL[kind] ?? kind, gatherPowerWith(slot.item, kind, eff, lvl), next === null ? null : gatherPowerWith(slot.item, kind, eff, next)),
        );
      }

      const where = i < HOTBAR_SIZE ? `phím ${i + 1}` : `túi, ô ${i + 1}`;
      const info = el('div', { class: 'craft-info' }, [
        el('div', { class: 'craft-name' }, [itemLabel(slot.item, lvl), el('span', { class: 'upg-slot', text: where })]),
        stats,
      ]);
      let action: HTMLElement;
      if (next === null) {
        action = el('span', { class: 'upg-max', text: `Đã tối đa (+${ITEM_MAX_LEVEL})` });
      } else {
        const cost = itemUpgradeCost(next);
        const afford = canAfford(inv, cost);
        info.append(el('div', { class: 'craft-cost' }, [costChips(cost, inv)]));
        action = el('button', {
          class: 'btn btn-primary btn-small',
          text: `Nâng cấp +${next}`,
          disabled: !afford || !bench,
          title: !bench ? 'Về trong hàng rào nhà để nâng cấp' : !afford ? 'Không đủ nguyên liệu' : `Nâng ${d.name} lên +${next}`,
          onclick: () => this.deps.upgrade(i),
        });
      }
      rows.push(el('div', { class: 'craft-row' }, [icon, info, action]));
    });
    if (!rows.length) {
      rows.push(el('div', { class: 'upg-empty muted', text: 'Bạn chưa có công cụ hay vũ khí nào để nâng cấp. Chế tạo ở thẻ 🛠️ Chế tạo.' }));
    }
    this.upgList.replaceChildren(...rows);
  }
}
