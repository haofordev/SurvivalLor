/**
 * Build menu (key C). Nothing is crafted here: every recipe belongs to a crafting building (ui/station.ts, opened with E).
 * Tabs: "🏗 Đặt đồ" (outdoors: walls and outdoor structures; in a house: crafting buildings, storage, water and power, furniture,
 * by category), "📘 Bản thiết kế", and "🔍 Làm ở đâu?": search an item, see which building and level makes it.
 */
import {
  BLUEPRINTS,
  BLUEPRINT_DROP,
  BLUEPRINT_IDS,
  BUILDINGS,
  BUILD_LIMIT,
  BUILD_MENU,
  CRAFT_STATIONS,
  EQ_TIERS,
  FURNITURE_MENU,
  HOUSE_LEVELS,
  HOUSE_NEED,
  ITEMS,
  RECIPES,
  STARTER_BLUEPRINTS,
  FACTIONS,
  FOLK_BLUEPRINTS,
  REP_RANKS,
  type FolkBlueprintId,
  STATIONS,
  STORY,
  STRUCTURE_TYPES,
  adjustedBuildCost,
  canAfford,
  countItem,
  eqOf,
  isCraftStation,
  lairReward,
  placeWhere,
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
  /** The room we are in (null = open world): a house or not, may we build here, the level of that house. */
  indoor(): { house: boolean; can: boolean; level: number } | null;
  /** "✋ Sắp xếp": move / take back what stands here. */
  arrange(): void;
}

/** Where a blueprint can be found (story rewards, starter, chests, nests, dungeon, shop). */
export function blueprintSources(id: BlueprintId): string[] {
  const out: string[] = [];
  if (STARTER_BLUEPRINTS.includes(id)) out.push('Biết sẵn từ đầu');
  for (const g of STORY) if (g.reward.blueprints?.includes(id)) out.push(`Nhiệm vụ "${g.title}"`);
  const tier = BLUEPRINTS[id].tier;
  if (tier === 0) {
    const f = FOLK_BLUEPRINTS[id as FolkBlueprintId];
    const rank = REP_RANKS.find((r) => r.id === f.rank)!;
    return [`${FACTIONS[f.faction].icon} ${FACTIONS[f.faction].name}, từ mức ${rank.name} (${f.price} xu)`];
  }
  if (BLUEPRINT_DROP.chest.tiers.includes(tier)) out.push('Rương ngẫu nhiên');
  if ([1, 2, 3, 4, 5].some((d) => lairReward(d).blueprintTiers.includes(tier))) out.push('Phần thưởng ổ quái');
  if (BLUEPRINT_DROP.dungeon.tiers.includes(tier)) out.push('Chúa hầm ngục');
  const price = BLUEPRINTS[id].price;
  if (price) out.push(`💰 Thương nhân ở thị trấn: từ ${price} xu`);
  return out;
}

interface Category {
  label: string;
  types: BuildingType[];
}
const structures = STRUCTURE_TYPES.filter((t) => !!BUILDINGS[t].place);
const OUTDOOR: Category[] = [
  { label: '🧱 Tường và phòng thủ', types: BUILD_MENU.filter((t) => placeWhere(t) !== 'indoor' && !BUILDINGS[t].place) },
  { label: '🏕️ Sinh tồn', types: structures.filter((t) => placeWhere(t) !== 'indoor') },
];
const STORE: BuildingType[] = ['chest', 'bed', 'clay_jar', 'insulated_box', 'fridge'];
const INDOOR: Category[] = [
  { label: '⚒️ Chế tạo', types: [...CRAFT_STATIONS] },
  { label: '📦 Kho và ngủ', types: STORE },
  { label: '🚰 Nước và điện', types: structures.filter((t) => placeWhere(t) !== 'outdoor' && !STORE.includes(t)) },
  { label: '🪑 Nội thất', types: [...FURNITURE_MENU, 'torch'] },
];

type Tab = 'construct' | 'blueprints' | 'where';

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
  /** Chosen category, outdoors and indoors. */
  private readonly cat = { out: 0, in: 0 };
  private readonly conHead = el('div', { class: 'build-head' });
  private readonly cats = el('div', { class: 'build-cats' });
  private readonly conList = el('div', { class: 'craft-list build-menu' });
  private readonly conHint = el('div', { class: 'hint' });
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
    view('construct', '🏗 Đặt đồ', [this.conHead, this.cats, this.conList, this.conHint]);
    view('blueprints', '📘 Bản thiết kế', [this.bpList, hint('📘 Dùng vật phẩm Bản thiết kế (chuột phải trong túi, hoặc phím ô túi nhanh) để học. Đã biết thì giữ lại được để bán, giao dịch.')]);
    view('where', '🔍 Làm ở đâu?', [this.query, this.whereList, hint('Xây công trình, đứng cạnh bấm [[interact]] để chế tạo. Mỗi công trình có cấp: cấp cao hơn làm được đồ tốt hơn.')]);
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
    const eff = this.deps.getEffects();
    const room = this.deps.indoor();
    const types = this.category(room)[1]?.types ?? [];
    // Only the materials shown: unrelated changes must not rebuild the list under the mouse.
    const mats = new Set(types.flatMap((t) => Object.keys(BUILDINGS[t].cost) as ItemId[]));
    const sig = `${this.tab}|${[...mats].map((i) => countItem(inv, i)).join()}|${eff.buildCostMult}|${known.join()}|${this.deps.built()}|${JSON.stringify(room)}|${this.cat.out}|${this.cat.in}|${types.map((t) => (BUILDINGS[t].needs ? this.deps.seenStation(BUILDINGS[t].needs!.station) : 0)).join()}|${[...this.deps.ownStructures()].join()}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (this.tab === 'construct') this.renderConstruct(inv, eff, known);
    if (this.tab === 'blueprints') this.renderBlueprints(known);
  }

  /** Categories of the place we are in, and the chosen one. */
  private category(room: ReturnType<BuildDeps['indoor']>): [Category[], Category] {
    const list = room ? INDOOR : OUTDOOR;
    return [list, list[room ? this.cat.in : this.cat.out] ?? list[0]];
  }

  /** BuildingDef.needs as a line. The client only sees buildings nearby, so an unseen one is not a refusal: the server decides. */
  private needsLine(type: BuildingType): HTMLElement | null {
    const n = BUILDINGS[type].needs;
    if (!n) return null;
    const have = this.deps.seenStation(n.station) >= n.lv;
    const name = `${STATIONS[n.station].name}${n.lv > 1 ? ` cấp ${n.lv}` : ''}`;
    return el('div', { class: `build-needs${have ? ' ok' : ''}`, text: have ? `✔ Đã có ${name}` : `📍 Cần có ${name} của bạn hoặc thị trấn` });
  }

  /** What a building does, in one line. */
  private facts(type: BuildingType): string[] {
    const def = BUILDINGS[type];
    if (def.place && !BUILD_MENU.includes(type)) return structureLines(def);
    const facts: string[] = [];
    if (isCraftStation(type)) facts.push(`${STATIONS[type].desc} Tối đa cấp ${STATIONS[type].maxLevel}.`);
    if (placeWhere(type) !== 'indoor') facts.push(`❤ ${def.maxHp} bền`);
    if (def.blocksMonster && placeWhere(type) === 'outdoor') facts.push(def.blocksPlayer ? 'chặn quái và người' : 'chặn quái, người đi qua được');
    if (def.light && !isCraftStation(type)) facts.push(`💡 sáng ${def.light} ô`);
    if (def.damage) facts.push(`🩸 ${def.damage}/giây quái đứng trên`);
    if (def.container) facts.push(`📦 ${def.container} ô`);
    if (def.attack) facts.push(`🏹 bắn ${def.attack.damage} mỗi ${def.attack.cooldown}s, tầm ${def.attack.range}`);
    if (def.sleep) facts.push('💤 ngủ, hồi sinh ở đây');
    return facts.length ? [facts.join(' · ')] : [];
  }

  /** "🏗 Đặt đồ": what may stand here, by category, with cost after the carpenter talent and the reason when locked. */
  private renderConstruct(inv: Inventory, eff: TalentEffects, known: readonly BlueprintId[]): void {
    const room = this.deps.indoor();
    const [list, cat] = this.category(room);
    const blocked = room ? (!room.house ? 'Đây không phải nhà của bạn' : !room.can ? 'Bạn không có quyền xếp đồ trong nhà này' : '') : '';
    const built = this.deps.built();
    const full = built >= BUILD_LIMIT;
    const carp = eff.buildCostMult < 1 ? ` · 🔨 Thợ mộc −${Math.round((1 - eff.buildCostMult) * 100)}%` : '';
    this.conHead.replaceChildren(
      el('span', { class: full || blocked ? 'bad' : 'muted', text: blocked || `Đã xây ${built}/${BUILD_LIMIT}${carp}` }),
      el('button', { class: 'btn btn-small', text: room ? '✋ Dời đồ đạc' : '🔨 Dỡ công trình', disabled: !!blocked, onclick: () => this.deps.arrange() }),
    );
    this.cats.replaceChildren(
      ...list.map((c, i) =>
        el('button', {
          class: `build-cat${c === cat ? ' active' : ''}`,
          text: c.label,
          onclick: () => {
            this.cat[room ? 'in' : 'out'] = i;
            this.conList.scrollTop = 0;
            this.refresh(true);
          },
        }),
      ),
    );
    const placed = this.deps.ownStructures();
    this.conList.replaceChildren(
      ...cat.types.map((type) => {
        const def = BUILDINGS[type];
        const cost = adjustedBuildCost(def.cost, eff);
        const afford = canAfford(inv, cost);
        const needBp = def.blueprint && !known.includes(def.blueprint) ? def.blueprint : null;
        const need = room ? (HOUSE_NEED[type] ?? 1) : 1;
        const low = !!room && room.level < need;
        const why = blocked || (needBp ? `Cần bản thiết kế ${BLUEPRINTS[needBp].name}` : low ? `Cần nhà cấp ${need}` : full ? `Đã đủ ${BUILD_LIMIT} công trình` : !afford ? 'Không đủ nguyên liệu' : '');
        const n = placed.get(type) ?? 0;
        return el('div', { class: `craft-row build-row${needBp || low ? ' locked' : afford ? '' : ' poor'}`, 'data-build': type }, [
          el('div', { class: 'craft-icon' }, [buildIcon(type)]),
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name' }, [el('span', { text: def.name }), n ? el('span', { class: 'upg-slot', text: `đã có ${n}` }) : null]),
            el('div', { class: 'craft-cost' }, [costChips(cost, inv)]),
            low ? el('div', { class: 'build-needs', text: `🏠 Cần nhà cấp ${need} (${HOUSE_LEVELS[need].name})` }) : null,
            needBp ? el('div', { class: 'craft-bp', text: `📘 Cần bản thiết kế: ${BLUEPRINTS[needBp].name} · ${blueprintSources(needBp).join(' · ')}` }) : null,
            this.needsLine(type),
            el('div', { class: 'struct-does muted' }, this.facts(type).map((l) => el('div', { text: l }))),
          ]),
          el('button', { class: 'btn btn-primary btn-small', text: '📍 Đặt', disabled: !!why, title: why || 'Chọn chỗ đặt', onclick: () => this.deps.startPlace(type) }),
        ]);
      }),
    );
    this.conHint.textContent = room
      ? 'Công trình tường, bẫy, giếng, luống đất… đặt ngoài trời. Nâng cấp nhà để có thêm phòng.'
      : 'Công trình chế tạo, rương, giường và nội thất đặt trong nhà: vào nhà rồi mở lại bảng này.';
  }

  /** "📘 Bản thiết kế": every blueprint by tier, learned or not, what it unlocks and where to find it. */
  private renderBlueprints(known: readonly BlueprintId[]): void {
    const rows: HTMLElement[] = [];
    const tierName = { 1: 'Cấp 1 · Sinh tồn cơ bản', 2: 'Cấp 2 · Sinh tồn cải tiến', 3: 'Cấp 3 · Phát triển khu định cư', 0: 'Bí quyết của các tộc' } as const;
    for (const tier of [1, 2, 3, 0] as const) {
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
