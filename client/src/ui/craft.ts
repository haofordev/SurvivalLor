/** Crafting panel: every recipe with have/need per ingredient and station availability. */
import { ITEMS, RECIPES, STATION_NAMES, STATION_RANGE, canAfford } from '../../../shared/index';
import type { Inventory, RecipeDef, StationType } from '../../../shared/index';
import { el } from '../util/dom';
import { costChips, invCountsSig, itemTip } from './items';
import { Panel } from './panel';
import { bindTip } from './tooltip';

export interface CraftDeps {
  getInv(): Inventory;
  stationNear(station: StationType): boolean;
  /** Inside the fence of your own house or a town member's house: every station counts as present. */
  atHome(): boolean;
  craft(recipe: string): void;
}

interface Row {
  recipe: RecipeDef;
  cost: HTMLElement;
  station: HTMLElement | null;
  btn: HTMLButtonElement;
}

export class CraftPanel extends Panel {
  private readonly rows: Row[] = [];
  private sig = '';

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
    this.body.append(
      list,
      el('div', { class: 'hint', text: `🏠 Trong hàng rào nhà bạn (hoặc nhà người cùng thành) có sẵn mọi trạm chế tạo. Ở ngoài, trạm phải trong phạm vi ${STATION_RANGE} ô.` }),
    );
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    const near: Partial<Record<StationType, boolean>> = {};
    const home = this.deps.atHome();
    for (const r of this.rows) if (r.recipe.station && near[r.recipe.station] === undefined) near[r.recipe.station] = home || this.deps.stationNear(r.recipe.station);
    const sig = `${invCountsSig(inv)}|${home ? 1 : 0}${near.workbench ? 1 : 0}${near.campfire ? 1 : 0}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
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
}
