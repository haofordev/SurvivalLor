/**
 * Build menu (key C). Nothing is crafted here: every recipe belongs to a crafting building (ui/station.ts, opened with E).
 * Tabs: "🏗 Xây dựng" (BUILD_MENU, the crafting buildings first), "🏕️ Sinh tồn" (survival structures), "📘 Bản thiết kế", and
 * "🔍 Làm ở đâu?": search an item, see which building and level makes it.
 */
import {
  BLUEPRINTS,
  BLUEPRINT_DROP,
  BLUEPRINT_IDS,
  BUILDINGS,
  BUILD_LIMIT,
  BUILD_MENU,
  EQ_TIERS,
  ITEMS,
  RECIPES,
  STARTER_BLUEPRINTS,
  STATIONS,
  STORY,
  STRUCTURE_TYPES,
  adjustedBuildCost,
  canAfford,
  countItem,
  eqOf,
  isCraftStation,
  lairReward,
  smithRecipe,
  refineRecipe,
} from '../../../shared/index';
import type { BlueprintId, BuildingType, CraftStation, Inventory, ItemId, TalentEffects } from '../../../shared/index';
import { stationIconUrl } from '../game/art/props';
import { el } from '../util/dom';
import { costChips, itemTip } from './items';
import { setItemIcon } from './itemCard';
import { Panel } from './panel';
import { structureLines } from './structure';
import { bindTip } from './tooltip';
import { fold, madeBy, placeText, processedAt } from './where';
import './shop.css';
import './survival.css';
import './build.css';

export interface BuildDeps {
  getInv(): Inventory;
  /** Own buildings placed (SelfState.built, BUILD_LIMIT). */
  built(): number;
  getEffects(): TalentEffects;
  /** Learned blueprints (SelfState.blueprints). */
  getBlueprints(): readonly BlueprintId[];
  /** Best level of an own / town building of this kind among the buildings the client can see (0 = none seen). */
  seenStation(station: CraftStation): number;
  /** Count of own placed buildings by type (the ones in sight). */
  ownStructures(): Map<BuildingType, number>;
  /** Placement ghost for a building (closes the panel). */
  startPlace(type: BuildingType): void;
}

/** Where a blueprint can be found (story rewards, starter, chests, nests, dungeon, shop). */
export function blueprintSources(id: BlueprintId): string[] {
  const out: string[] = [];
  if (STARTER_BLUEPRINTS.includes(id)) out.push('Biết sẵn từ đầu');
  for (const g of STORY) if (g.reward.blueprints?.includes(id)) out.push(`Nhiệm vụ "${g.title}"`);
  const tier = BLUEPRINTS[id].tier;
  if (BLUEPRINT_DROP.chest.tiers.includes(tier)) out.push('Rương ngẫu nhiên');
  if ([1, 2, 3, 4, 5].some((d) => lairReward(d).blueprintTiers.includes(tier))) out.push('Phần thưởng ổ quái');
  if (BLUEPRINT_DROP.dungeon.tiers.includes(tier)) out.push('Chúa hầm ngục');
  const price = BLUEPRINTS[id].price;
  if (price) out.push(`💰 Thương nhân ở thị trấn: từ ${price} xu`);
  return out;
}

/** Placeable survival structures, in STRUCTURE_TYPES order. */
const PLACEABLE: BuildingType[] = STRUCTURE_TYPES.filter((t) => !!BUILDINGS[t].place);

type Tab = 'construct' | 'build' | 'blueprints' | 'where';

/** Picture of a building: drawn for the crafting buildings, else its emoji. */
function buildIcon(type: BuildingType): HTMLElement {
  const url = isCraftStation(type) ? stationIconUrl(type, 1) : null;
  return url ? el('img', { class: 'px-ico bld-ico', src: url, alt: '', draggable: false }) : el('span', { text: BUILDINGS[type].icon });
}

/** Items with a known place of making, by name. */
const MAKEABLE: ItemId[] = (Object.keys(ITEMS) as ItemId[]).filter((id) => {
  const e = madeBy(id);
  return e ? e.kind !== 'scroll' : processedAt(id).length > 0;
});
const WHERE_MAX = 40;

export class BuildPanel extends Panel {
  private sig = '';
  private tab: Tab = 'construct';
  private readonly tabBtns = new Map<Tab, HTMLButtonElement>();
  private readonly views = new Map<Tab, HTMLElement>();
  private readonly buildHead = el('div', { class: 'upg-where' });
  private readonly conHead = el('div', { class: 'upg-where' });
  private readonly conList = el('div', { class: 'craft-list build-menu' });
  private readonly buildList = el('div', { class: 'craft-list' });
  private readonly bpList = el('div', { class: 'craft-list' });
  private readonly query = el('input', { type: 'search', class: 'where-search', placeholder: '🔍 Gõ tên món, ví dụ: cuoc sat', autocomplete: 'off', spellcheck: false });
  private readonly whereList = el('div', { class: 'craft-list' });

  constructor(
    private readonly deps: BuildDeps,
    onClose: () => void,
  ) {
    super('🏗 Xây dựng', 'panel-craft', onClose);
    const tabs = el('div', { class: 'craft-tabs' });
    const view = (id: Tab, label: string, kids: (HTMLElement | null)[]) => {
      const b = el('button', { class: 'mk-tab', 'data-tab': id, text: label, onclick: () => this.setTab(id) });
      this.tabBtns.set(id, b);
      tabs.append(b);
      this.views.set(id, el('div', { class: 'craft-view' }, kids));
    };
    const hint = (text: string) => el('div', { class: 'hint', text });
    view('construct', '🏗 Xây dựng', [
      this.conHead,
      this.conList,
      hint('Bấm Xây rồi chọn ô (tối đa 5 ô quanh bạn). Tường và cửa chặn quái; người đi qua cửa được. R sửa công trình hư nặng nhất gần bạn. Phá công trình của mình trả lại một phần nguyên liệu.'),
    ]);
    view('build', '🏕️ Sinh tồn', [
      this.buildHead,
      this.buildList,
      hint('Đặt ở đâu cũng được, trừ đất riêng của người khác, trong làng, trại và cạnh cửa ổ quái. Mỗi ô một công trình. Thu lại (E vào công trình) được trả đủ nguyên liệu.'),
    ]);
    view('blueprints', '📘 Bản thiết kế', [this.bpList, hint('📘 Dùng vật phẩm Bản thiết kế (F hoặc chuột phải trong túi) để học. Đã biết thì giữ lại được để bán, giao dịch.')]);
    view('where', '🔍 Làm ở đâu?', [this.query, this.whereList, hint('Xây công trình, đứng cạnh bấm E để chế tạo. Mỗi công trình có cấp: cấp cao hơn làm được đồ tốt hơn.')]);
    this.query.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') e.stopPropagation();
    });
    this.query.addEventListener('input', () => this.renderWhere());
    this.body.append(tabs, ...this.views.values());
    this.setTab('construct');
  }

  setTab(tab: Tab): void {
    this.tab = tab;
    for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === tab);
    for (const [id, v] of this.views) v.classList.toggle('hidden', id !== tab);
    if (tab === 'where') this.renderWhere();
    this.refresh(true);
  }

  override hide(): void {
    this.query.blur();
    super.hide();
  }

  refresh(force = false): void {
    if (!this.isOpen || this.tab === 'where') return;
    const inv = this.deps.getInv();
    const known = this.deps.getBlueprints();
    const built = this.deps.built();
    const eff = this.deps.getEffects();
    const placed = this.tab === 'build' ? this.deps.ownStructures() : new Map<BuildingType, number>();
    const types = this.tab === 'construct' ? BUILD_MENU : this.tab === 'build' ? PLACEABLE : [];
    // Only the materials shown: unrelated changes must not rebuild the list under the mouse.
    const mats = new Set(types.flatMap((t) => Object.keys(BUILDINGS[t].cost) as ItemId[]));
    const needs = new Set(types.flatMap((t) => (BUILDINGS[t].needs ? [BUILDINGS[t].needs!.station] : [])));
    const sig = `${this.tab}|${[...mats].map((i) => countItem(inv, i)).join()}|${eff.buildCostMult}|${known.join()}|${built}|${[...placed].join()}|${[...needs].map((s) => this.deps.seenStation(s)).join()}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (this.tab === 'construct') this.renderConstruct(inv, eff, built);
    if (this.tab === 'build') this.renderBuild(inv, known, built, placed);
    if (this.tab === 'blueprints') this.renderBlueprints(known);
  }

  /** BuildingDef.needs as a line. The client only sees buildings nearby, so an unseen one is not a refusal: the server decides. */
  private needsLine(type: BuildingType): HTMLElement | null {
    const n = BUILDINGS[type].needs;
    if (!n) return null;
    const have = this.deps.seenStation(n.station) >= n.lv;
    const name = `${STATIONS[n.station].name}${n.lv > 1 ? ` cấp ${n.lv}` : ''}`;
    return el('div', { class: `build-needs${have ? ' ok' : ''}`, text: have ? `✔ Đã có ${name}` : `📍 Cần có ${name} của bạn hoặc thị trấn` });
  }

  /** "🏗 Công trình": every placeable structure with cost, blueprint lock, what it does, count, and "Đặt". */
  private renderBuild(inv: Inventory, known: readonly BlueprintId[], built: number, placed: Map<BuildingType, number>): void {
    const full = built >= BUILD_LIMIT;
    this.buildHead.textContent = `🏕️ Công trình sinh tồn · đã xây ${built}/${BUILD_LIMIT} (tính chung mọi công trình)`;
    this.buildHead.className = `upg-where ${full ? 'bad' : 'ok'}`;
    const rows: HTMLElement[] = [];
    for (const type of PLACEABLE) {
      const def = BUILDINGS[type];
      const needBp = def.blueprint && !known.includes(def.blueprint) ? def.blueprint : null;
      const afford = canAfford(inv, def.cost);
      const n = placed.get(type) ?? 0;
      const why = needBp ? `Chưa biết bản thiết kế ${BLUEPRINTS[needBp].name}` : full ? `Đã xây tối đa ${BUILD_LIMIT} công trình` : !afford ? 'Không đủ nguyên liệu' : '';
      const icon = el('div', { class: 'craft-icon', text: def.icon });
      rows.push(
        el('div', { class: `craft-row struct-row-build${needBp ? ' locked' : ''}` }, [
          icon,
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name' }, [el('span', { text: def.name }), n ? el('span', { class: 'upg-slot', text: `đã đặt ${n}` }) : null]),
            el('div', { class: 'craft-cost' }, [costChips(def.cost, inv)]),
            needBp ? el('div', { class: 'craft-bp', text: `📘 Cần bản thiết kế: ${BLUEPRINTS[needBp].name} · ${blueprintSources(needBp).join(' · ')}` }) : null,
            this.needsLine(type),
            el('div', { class: 'struct-does' }, structureLines(def).map((l) => el('div', { text: l }))),
          ]),
          el('button', { class: 'btn btn-primary btn-small', text: '📍 Đặt', disabled: !!why, title: why || 'Chọn ô để đặt', onclick: () => this.deps.startPlace(type) }),
        ]),
      );
    }
    this.buildList.replaceChildren(...rows);
  }

  /** "🏗 Xây dựng": BUILD_MENU with the cost after the carpenter talent, owned material counts and "Xây". */
  private renderConstruct(inv: Inventory, eff: TalentEffects, built: number): void {
    const full = built >= BUILD_LIMIT;
    const carp = eff.buildCostMult < 1 ? ` · 🔨 Thợ mộc: −${Math.round((1 - eff.buildCostMult) * 100)}% nguyên liệu` : '';
    this.conHead.textContent = `🏗 Đã xây ${built}/${BUILD_LIMIT} công trình${carp}`;
    this.conHead.className = `upg-where ${full ? 'bad' : 'ok'}`;
    const rows: HTMLElement[] = [];
    let group = '';
    for (const type of [...BUILD_MENU].sort((a, b) => Number(isCraftStation(b)) - Number(isCraftStation(a)))) {
      const g = isCraftStation(type) ? '⚒ Công trình chế tạo · bấm E để dùng, nâng cấp được' : '🧱 Tường, cửa, phòng thủ và đồ đạc';
      if (g !== group) rows.push(el('div', { class: 'craft-group', text: (group = g) }));
      const def = BUILDINGS[type];
      const cost = adjustedBuildCost(def.cost, eff);
      const afford = canAfford(inv, cost);
      const can = Math.min(999, ...Object.entries(cost).map(([it, q]) => Math.floor(countItem(inv, it as ItemId) / Math.max(1, q as number))));
      const why = full ? `Đã xây tối đa ${BUILD_LIMIT} công trình` : !afford ? 'Không đủ nguyên liệu' : '';
      const facts: string[] = [`❤ ${def.maxHp} bền`];
      if (def.blocksMonster) facts.push(def.blocksPlayer ? 'chặn quái và người' : 'chặn quái, người đi qua được');
      if (def.light) facts.push(`💡 sáng ${def.light} ô`);
      if (def.damage) facts.push(`🩸 ${def.damage}/giây quái đứng trên`);
      if (isCraftStation(type)) facts.unshift(`${STATIONS[type].desc} Tối đa cấp ${STATIONS[type].maxLevel}.`);
      if (def.container) facts.push(`📦 ${def.container} ô`);
      if (def.attack) facts.push(`🏹 bắn ${def.attack.damage} mỗi ${def.attack.cooldown}s, tầm ${def.attack.range}`);
      if (def.spawn) facts.push('hồi sinh ở đây');
      const btn = el('button', {
        class: 'btn btn-primary btn-small',
        text: '🔨 Xây',
        disabled: !!why,
        title: why || `Chọn ô để xây ${def.name}`,
        onclick: () => this.deps.startPlace(type),
      });
      rows.push(
        el('div', { class: `craft-row build-row${afford ? '' : ' poor'}`, 'data-build': type }, [
          el('div', { class: 'craft-icon' }, [buildIcon(type)]),
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name' }, [el('span', { text: def.name }), afford ? el('span', { class: 'upg-slot', text: `đủ cho ${can}` }) : null]),
            el('div', { class: 'craft-cost' }, [costChips(cost, inv)]),
            this.needsLine(type),
            el('div', { class: 'struct-does muted', text: facts.join(' · ') }),
          ]),
          btn,
        ]),
      );
    }
    this.conList.replaceChildren(...rows);
  }

  /** "📘 Bản thiết kế": every blueprint by tier, learned or not, what it unlocks and where to find it. */
  private renderBlueprints(known: readonly BlueprintId[]): void {
    const rows: HTMLElement[] = [];
    const tierName = { 1: 'Cấp 1 · Sinh tồn cơ bản', 2: 'Cấp 2 · Sinh tồn cải tiến', 3: 'Cấp 3 · Phát triển khu định cư' } as const;
    for (const tier of [1, 2, 3] as const) {
      rows.push(el('div', { class: 'craft-group', text: `📘 ${tierName[tier]}` }));
      for (const id of BLUEPRINT_IDS) {
        const b = BLUEPRINTS[id];
        if (b.tier !== tier) continue;
        const have = known.includes(id);
        rows.push(
          el('div', { class: `craft-row bp-row${have ? ' known' : ' locked'}` }, [
            el('div', { class: 'craft-icon', text: have ? '📘' : '🔒' }),
            el('div', { class: 'craft-info' }, [
              el('div', { class: 'craft-name' }, [el('span', { text: b.name }), el('span', { class: `bp-state ${have ? 'ok' : ''}`, text: have ? '✔ Đã biết' : 'Chưa biết' })]),
              el('div', { class: 'muted', text: b.desc }),
              have ? null : el('div', { class: 'bp-src', text: `Tìm ở: ${blueprintSources(id).join(' · ') || '—'}` }),
            ]),
          ]),
        );
      }
    }
    this.bpList.replaceChildren(...rows);
  }

  /** "🔍 Làm ở đâu?": the building and level of each item whose name matches. */
  private renderWhere(): void {
    const words = fold(this.query.value).split(/\s+/).filter(Boolean);
    const hits = MAKEABLE.filter((id) => {
      const name = fold(ITEMS[id].name);
      return words.every((w) => name.includes(w));
    });
    const rows = hits.slice(0, words.length ? WHERE_MAX : 12).map((id) => {
      const icon = el('div', { class: 'craft-icon' });
      setItemIcon(icon, id);
      bindTip(icon, () => itemTip({ item: id, qty: 1 }, undefined, { noCompare: true }));
      const e = madeBy(id);
      const lines: string[] = [];
      if (e) lines.push(`${STATIONS[e.station].icon} ${placeText(e)}`);
      for (const p of processedAt(id)) lines.push(`${BUILDINGS[p.building].icon} ${BUILDINGS[p.building].name}, từ ${ITEMS[p.from].name}`);
      const extra: string[] = [];
      const smith = e?.kind === 'smith' ? smithRecipe(e.id) : e?.kind === 'refine' ? refineRecipe(e.id) : undefined;
      const recipe = e?.kind === 'instant' ? RECIPES.find((r) => r.id === e.id) : undefined;
      const t = eqOf(id)?.tier;
      if (t) extra.push(`bậc ${t} ${EQ_TIERS[t].name}`);
      if (smith && smith.smith > 1) extra.push(`thợ rèn cấp ${smith.smith}`);
      if (recipe?.level) extra.push(`nhân vật cấp ${recipe.level}`);
      if (recipe?.blueprint) extra.push(`bản thiết kế ${BLUEPRINTS[recipe.blueprint].name}`);
      return el('div', { class: 'craft-row where-row', 'data-item': id }, [
        icon,
        el('div', { class: 'craft-info' }, [
          el('div', { class: 'craft-name', text: ITEMS[id].name }),
          ...lines.map((l) => el('div', { class: 'where-at', text: l })),
          extra.length ? el('div', { class: 'muted', text: `Cần ${extra.join(' · ')}` }) : null,
        ]),
      ]);
    });
    if (!rows.length) rows.push(el('div', { class: 'upg-empty muted', text: 'Không có món nào khớp, hoặc món đó không chế tạo được (phải tìm, săn hoặc mua).' }));
    else if (hits.length > rows.length) rows.push(el('div', { class: 'muted', text: `… còn ${hits.length - rows.length} món nữa, gõ thêm để thu hẹp.` }));
    this.whereList.replaceChildren(...rows);
  }
}
