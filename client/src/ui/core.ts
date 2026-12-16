/** Core (nhà chính) panel: level, HP, claim, upgrade cost, and what each level unlocks. */
import { BUILDINGS, CORE_LEVELS, CORE_MIN_DISTANCE, INTERACT_RANGE, MAX_CORE_LEVEL, TOWN_MIN_CORE_LEVEL, canAfford, coreLevelDef } from '../../../shared/index';
import type { BuildingState, BuildingType, Inventory, SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { costChips, invCountsSig } from './items';
import { Panel } from './panel';

export interface CoreDeps {
  getMe(): SelfState;
  getInv(): Inventory;
  /** Own core building (null when none). */
  getCore(): BuildingState | null;
  /** Own core within INTERACT_RANGE. */
  coreInRange(): boolean;
  upgrade(): void;
  openBuildMenu(): void;
}

function unlocksAt(level: number): BuildingType[] {
  return (Object.keys(BUILDINGS) as BuildingType[]).filter((t) => (BUILDINGS[t].coreLevel ?? 0) === level);
}

export class CorePanel extends Panel {
  private readonly content = el('div', { class: 'core-content' });
  private sig = '';

  constructor(
    private readonly deps: CoreDeps,
    onClose: () => void,
  ) {
    super('🏠 Nhà chính', 'panel-core', onClose);
    this.body.append(this.content);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const core = this.deps.getCore();
    const inv = this.deps.getInv();
    const inRange = this.deps.coreInRange();
    const sig = `${core ? `${core.id}|${core.level}|${core.hp}|${core.maxHp}` : '-'}|${inRange}|${invCountsSig(inv)}|${this.deps.getMe().townId}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.content.replaceChildren(...(core ? this.renderCore(core, inv, inRange) : this.renderNoCore(inv)));
  }

  private renderNoCore(inv: Inventory): Node[] {
    const def = BUILDINGS.core;
    return [
      el('div', { class: 'core-empty' }, [
        el('div', { class: 'core-big-icon', text: '🏕️' }),
        el('div', { class: 'core-empty-title', text: 'Bạn chưa có nhà chính' }),
      ]),
      el('ul', { class: 'core-explain' }, [
        el('li', { text: 'Mở menu Xây dựng (B) → chọn 🏠 Nhà chính rồi đặt xuống đất.' }),
        el('li', { text: `Nhà chính tạo lãnh địa bán kính ${coreLevelDef(1).claimRadius} ô: chỉ bạn (và người cùng thành) được xây trong đó.` }),
        el('li', { text: 'Bạn hồi sinh tại nhà chính nếu không có giường.' }),
        el('li', { text: 'Nâng cấp nhà chính để mở khóa rương, tường đá, tháp canh và lập thành.' }),
        el('li', { text: `Mỗi người chỉ có một nhà chính; phải cách nhà chính của người khác ít nhất ${CORE_MIN_DISTANCE} ô.` }),
      ]),
      el('div', { class: 'row' }, [el('span', { class: 'muted', text: 'Chi phí:' }), costChips(def.cost, inv)]),
      el('button', { class: 'btn btn-primary', text: '🔨 Mở menu Xây dựng', onclick: () => this.deps.openBuildMenu() }),
      this.levelTable(0),
    ];
  }

  private renderCore(core: BuildingState, inv: Inventory, inRange: boolean): Node[] {
    const level = core.level ?? 1;
    const def = coreLevelDef(level);
    const out: Node[] = [
      el('div', { class: 'core-head' }, [
        el('div', { class: 'core-big-icon', text: level >= 5 ? '🏰' : level >= 4 ? '🏛️' : level >= 2 ? '🏠' : '⛺' }),
        el('div', {}, [
          el('div', { class: 'core-name', text: `${def.name}` }),
          el('div', { class: 'muted', text: `Cấp ${level}/${MAX_CORE_LEVEL} · tại (${core.x}, ${core.y})` }),
        ]),
      ]),
      el('div', { class: 'core-hp' }, [
        el('div', { class: 'core-hp-fill', style: `width:${Math.max(0, Math.min(100, (core.hp / Math.max(1, core.maxHp)) * 100))}%` }),
        el('span', { text: `❤ ${Math.ceil(core.hp)} / ${core.maxHp}` }),
      ]),
      el('div', { class: 'row' }, [el('span', { class: 'muted', text: 'Lãnh địa:' }), el('b', { text: `bán kính ${def.claimRadius} ô` })]),
    ];
    if (level < MAX_CORE_LEVEL) {
      const next = CORE_LEVELS[level];
      const afford = canAfford(inv, next.upgradeCost);
      const btn = el('button', { class: 'btn btn-primary', text: `⬆ Nâng cấp lên ${next.name}`, onclick: () => this.deps.upgrade() });
      btn.disabled = !afford || !inRange;
      out.push(
        el('div', { class: 'core-upgrade' }, [
          el('div', { class: 'section-title', text: `Nâng cấp lên cấp ${next.level}: ${next.name}` }),
          el('div', { class: 'row' }, [costChips(next.upgradeCost, inv)]),
          el('div', { class: 'muted', text: `Lãnh địa → ${next.claimRadius} ô · Máu → ${next.maxHp}` }),
          btn,
          !inRange ? el('div', { class: 'hint warn', text: `Hãy đứng trong phạm vi ${INTERACT_RANGE} ô quanh nhà chính để nâng cấp.` }) : null,
          inRange && !afford ? el('div', { class: 'hint warn', text: 'Chưa đủ nguyên liệu.' }) : null,
        ]),
      );
    } else {
      out.push(el('div', { class: 'core-max', text: '🏆 Nhà chính đã đạt cấp tối đa' }));
    }
    out.push(this.levelTable(level));
    return out;
  }

  private levelTable(current: number): HTMLElement {
    const rows = CORE_LEVELS.map((d) => {
      const unlocks = unlocksAt(d.level).map((t) => `${BUILDINGS[t].icon} ${BUILDINGS[t].name}`);
      if (d.level === TOWN_MIN_CORE_LEVEL) unlocks.push('🏘️ Lập thành');
      return el('div', { class: `core-level${d.level <= current ? ' reached' : ''}${d.level === current ? ' current' : ''}` }, [
        el('span', { class: 'core-level-num', text: d.level <= current ? '✔' : String(d.level) }),
        el('div', {}, [
          el('div', { class: 'core-level-name', text: `Cấp ${d.level} · ${d.name} · lãnh địa ${d.claimRadius} ô` }),
          el('div', { class: 'muted', text: unlocks.length ? `Mở khóa: ${unlocks.join(', ')}` : 'Mở khóa: —' }),
        ]),
      ]);
    });
    return el('div', { class: 'core-levels' }, [el('div', { class: 'section-title', text: 'Các cấp nhà chính' }), ...rows]);
  }
}
