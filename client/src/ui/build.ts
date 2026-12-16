/** Build menu: pick a building to enter build mode; also the entry to demolish mode. */
import { BUILD_MENU, BUILDINGS, DEMOLISH_REFUND, adjustedBuildCost, canAfford, claimRadius } from '../../../shared/index';
import type { BuildingType, Inventory, SelfState, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { costChips, invCountsSig } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';

export interface BuildDeps {
  getInv(): Inventory;
  getMe(): SelfState;
  getEffects(): TalentEffects;
  choose(type: BuildingType): void;
  demolish(): void;
}

interface Entry {
  type: BuildingType;
  root: HTMLButtonElement;
  cost: HTMLElement;
  lock: HTMLElement;
}

/** Why the player may not pick this building at all (null = allowed). */
export function buildLock(type: BuildingType, me: SelfState): string | null {
  const d = BUILDINGS[type];
  if (type === 'core' && me.coreId) return '🔒 Đã có nhà chính';
  if ((d.coreLevel ?? 0) > me.coreLevel) return `🔒 Cần nhà chính cấp ${d.coreLevel}`;
  return null;
}

function buildingLines(type: BuildingType): string[] {
  const d = BUILDINGS[type];
  const lines = [`Độ bền: ${d.maxHp}`];
  if (type === 'core') {
    lines.push(`🏠 Căn cứ của bạn: lãnh địa bán kính ${claimRadius(1)} ô`);
    lines.push('Người khác không xây được trong lãnh địa');
    lines.push('Mỗi người chỉ có 1 nhà chính');
  }
  if (d.blocksMonster && !d.blocksPlayer) lines.push('Người đi qua được, quái vật thì không');
  else if (d.blocksMonster) lines.push('Chặn quái vật');
  if (d.light) lines.push(`💡 Chiếu sáng ${d.light} ô vào ban đêm`);
  if (d.station) lines.push('🛠️ Trạm chế tạo');
  if (d.spawn) lines.push(type === 'bed' ? '🛏️ Hồi sinh tại đây khi gục ngã' : '🛏️ Hồi sinh tại đây (nếu không có giường)');
  if (d.damage) lines.push(`⚔ Gây ${d.damage} sát thương/giây cho quái vật`);
  if (d.container) lines.push(`📦 Chứa ${d.container} ô đồ · E để mở`);
  if (d.attack) lines.push(`🏹 Bắn quái trong ${d.attack.range} ô · ${d.attack.damage} sát thương/${d.attack.cooldown}s`);
  if (d.coreLevel) lines.push(`Yêu cầu nhà chính cấp ${d.coreLevel}`);
  return lines;
}

export class BuildPanel extends Panel {
  private readonly entries: Entry[] = [];
  private sig = '';

  constructor(
    private readonly deps: BuildDeps,
    onClose: () => void,
  ) {
    super('🔨 Xây dựng', 'panel-build', onClose);
    const grid = el('div', { class: 'build-grid' });
    for (const type of BUILD_MENU) {
      const d = BUILDINGS[type];
      const cost = el('div', { class: 'build-cost' });
      const lock = el('div', { class: 'build-lock' });
      const root = el('button', {
        class: 'build-entry',
        onclick: () => {
          const reason = buildLock(type, this.deps.getMe());
          if (reason) toast(reason.replace('🔒 ', ''), 'error');
          else this.deps.choose(type);
        },
      }, [
        el('div', { class: 'build-icon', text: d.icon }),
        el('div', { class: 'build-name', text: d.name }),
        cost,
        lock,
      ]);
      bindTip(root, () => {
        const reason = buildLock(type, this.deps.getMe());
        const lines = buildingLines(type);
        if (reason) lines.push(reason);
        return { title: `${d.icon} ${d.name}`, lines };
      });
      grid.append(root);
      this.entries.push({ type, root, cost, lock });
    }
    this.body.append(
      grid,
      el('div', { class: 'build-footer' }, [
        el('button', { class: 'btn btn-danger btn-small', text: '🪓 Chế độ phá dỡ (X)', onclick: () => this.deps.demolish() }),
        el('span', { class: 'hint', text: `Phá dỡ hoàn lại ${Math.round(DEMOLISH_REFUND * 100)}% nguyên liệu` }),
      ]),
    );
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    const me = this.deps.getMe();
    const eff = this.deps.getEffects();
    const sig = `${invCountsSig(inv)}|${me.coreLevel}|${me.coreId ?? ''}|${eff.buildCostMult}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    for (const e of this.entries) {
      const cost = adjustedBuildCost(BUILDINGS[e.type].cost, eff);
      const reason = buildLock(e.type, me);
      e.cost.replaceChildren(costChips(cost, inv));
      e.lock.textContent = reason ?? '';
      e.root.classList.toggle('locked', !!reason);
      e.root.classList.toggle('unaffordable', !reason && !canAfford(inv, cost));
    }
  }
}
