/**
 * Crafting panel, two tabs: every recipe with have/need per ingredient and station availability, and
 * "⚒ Nâng cấp": every tool / weapon / gear piece in the bag, and the worn gear, with its upgrade level,
 * stats now → next and the cost.
 * A tool / weapon / gear piece you already own (bag, house storage or worn) is not offered again (craftOnce,
 * trade.ts): upgrade it. Weapons, armor, jewelry and refining have their own tab "⚒ Rèn" (ui/smith.ts).
 */
import {
  GEAR_LEVEL_BONUS,
  GEAR_PARTS,
  GEAR_PART_INFO,
  EQ_TIERS,
  STATION_RANK,
  SMITH_STATIONS,
  slotMaxDur,
  slotWear,
  HOTBAR_SIZE,
  ITEMS,
  ITEM_LEVEL_DAMAGE,
  ITEM_LEVEL_GATHER,
  ITEM_MAX_LEVEL,
  RECIPES,
  STATION_NAMES,
  STATION_RANGE,
  canAfford,
  craftOnce,
  gatherPowerWith,
  gearPieceStats,
  hitDamage,
  isUpgradeable,
  itemLabel,
  itemUpgradeCostFor,
  ownsItem,
  slotLevel,
  slotRarity,
  RARITIES,
  affixLabel,
  countItem,
  BLUEPRINTS,
  BLUEPRINT_DROP,
  BLUEPRINT_IDS,
  BUILDINGS,
  BUILD_LIMIT,
  BUILD_MENU,
  STARTER_BLUEPRINTS,
  STORY,
  STRUCTURE_TYPES,
  SMITH_RANGE,
  adjustedBuildCost,
  lairReward,
} from '../../../shared/index';
import type { BlueprintId, BuildingType, Equipment, GearPart, Inventory, ItemId, NodeKind, RecipeDef, Slot, StationType, TalentEffects } from '../../../shared/index';
import { structureIdle } from '../game/art/props';
import { el } from '../util/dom';
import { equipSig } from './gear';
import { GATHER_LABEL, costChips, invCountsSig, itemTip, setDurBar, setLevelBadge, setRarity, setTierBadge, slotDamage, slotExtraSig, slotNameEl } from './items';
import { inlineIcon, setItemIcon } from './itemCard';
import { Panel } from './panel';
import { ForgeView, repairBox } from './smith';
import type { SmithDeps } from './smith';
import { bindTip } from './tooltip';
import { structureLines } from './structure';
import './shop.css';
import './survival.css';
import './trade.css';

export interface CraftDeps {
  /** Blacksmithing tab and repairs (ui/smith.ts). */
  smith: SmithDeps;
  getInv(): Inventory;
  /** Tools / weapons in the own house storage (SelfState.stored): they lock their recipe too. */
  getStored(): readonly ItemId[] | null | undefined;
  stationNear(station: StationType): boolean;
  /** Obsolete since build mode (stations are real buildings now); ignored. */
  atHome?(): boolean;
  /** Within SMITH_RANGE of a smith NPC: item / gear upgrades allowed like at a workbench (atlas 2026-12-18). */
  nearSmith?(): boolean;
  /** Own buildings placed (SelfState.built, BUILD_LIMIT). */
  built?(): number;
  /** Start the placement ghost for a BUILD_MENU type (C2S build); missing = startPlace. */
  startBuild?(type: BuildingType): void;
  craft(recipe: string): void;
  /** Own talent effects: the upgrade previews include them. */
  getEffects(): TalentEffects;
  /** Upgrade the tool / weapon / gear piece in inventory slot `slot` by one level (itemUpgrade). */
  upgrade(slot: number): void;
  /** Worn gear (SelfState.equip): a worn piece locks its recipe too, and can be upgraded while worn. */
  getEquip(): Equipment | undefined;
  /** Upgrade the gear piece worn in `part` by one level (gearUpgrade). */
  gearUpgrade(part: GearPart): void;
  /** Re-roll the affixes of the item in inventory slot `slot` (C2S reforge, one reforge stone). */
  reforge(slot: number): void;
  /** Learned blueprints (SelfState.blueprints; survival 2026-12-18). */
  getBlueprints(): readonly BlueprintId[];
  /** Obsolete (no house levels any more); ignored. */
  ownHouseLevel?(): number | null;
  /** Count of own placed survival structures by type. */
  ownStructures(): Map<BuildingType, number>;
  /** Enter placement mode for a structure (closes the panel). */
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

interface Row {
  recipe: RecipeDef;
  cost: HTMLElement;
  station: HTMLElement | null;
  /** "Already own one" line of a craftOnce recipe (hidden otherwise). */
  lock: HTMLElement;
  /** "📘 Cần bản thiết kế" line (hidden when learned or not needed). */
  bp: HTMLElement;
  btn: HTMLButtonElement;
  /** Shown instead of btn when the tool is in the bag: jumps to the upgrade tab. */
  upgBtn: HTMLButtonElement;
}

export type CraftTab = 'craft' | 'smith' | 'upgrade' | 'construct' | 'build' | 'blueprints';
type Tab = CraftTab;

/** The tab the next open of the crafting panel shows (smith NPC → 'upgrade', core panel → 'construct'). */
let pendingTab: Tab | null = null;
export function requestCraftTab(tab: CraftTab): void {
  pendingTab = tab;
}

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

const bldUrls = new Map<BuildingType, string | null>();
function buildingIconUrl(type: BuildingType): string | null {
  let u = bldUrls.get(type);
  if (u === undefined) {
    const c = structureIdle(type)?.c;
    u = c instanceof HTMLCanvasElement ? c.toDataURL() : null;
    bldUrls.set(type, u);
  }
  return u;
}

/** Icon of a building: the drawn picture for the smithing stations, else its emoji. */
function buildIcon(type: BuildingType): HTMLElement {
  if (type in STATION_RANK) {
    const url = buildingIconUrl(type);
    if (url) return el('img', { class: 'px-ico bld-ico', src: url, alt: '', draggable: false });
  }
  return el('span', { text: BUILDINGS[type].icon });
}

export class CraftPanel extends Panel {
  /** The "⚒ Rèn" tab. */
  readonly forge: ForgeView;
  private readonly rows: Row[] = [];
  private sig = '';
  private tab: Tab = 'craft';
  private readonly tabBtns = new Map<Tab, HTMLButtonElement>();
  private readonly views = new Map<Tab, HTMLElement>();
  private readonly upgWhere = el('div', { class: 'upg-where' });
  private readonly upgList = el('div', { class: 'craft-list' });
  private readonly buildHead = el('div', { class: 'upg-where' });
  private readonly conHead = el('div', { class: 'upg-where' });
  private readonly conList = el('div', { class: 'craft-list build-menu' });
  private readonly buildList = el('div', { class: 'craft-list' });
  private readonly bpList = el('div', { class: 'craft-list' });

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
      const upgBtn = el('button', { class: 'btn btn-small hidden', text: '⬆️ Nâng cấp', title: 'Bạn đã có món này: nâng cấp nó', onclick: () => this.setTab('upgrade') });
      const lock = el('div', { class: 'craft-lock hidden' });
      const bp = el('div', { class: 'craft-bp hidden' });
      const icon = el('div', { class: 'craft-icon' });
      setItemIcon(icon, recipe.out);
      bindTip(icon, () => itemTip({ item: recipe.out, qty: recipe.qty }));
      list.append(
        el('div', { class: 'craft-row', 'data-recipe': recipe.id }, [
          icon,
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name', text: recipe.qty > 1 ? `${out.name} ×${recipe.qty}` : out.gear ? `${out.name} · ${GEAR_PART_INFO[out.gear.part].name}` : out.name }),
            cost,
            recipe.returns ? el('div', { class: 'craft-returns muted', text: `↩ Trả lại: ${Object.entries(recipe.returns).map(([i, n]) => `${ITEMS[i as ItemId].icon} ${ITEMS[i as ItemId].name} ×${n}`).join(', ')}` }) : null,
            station,
            bp,
            lock,
          ]),
          btn,
          upgBtn,
        ]),
      );
      this.rows.push({ recipe, cost, station, lock, bp, btn, upgBtn });
    }
    const tabs = el('div', { class: 'craft-tabs' });
    const tabDefs: [Tab, string][] = [
      ['craft', '🛠️ Chế tạo'],
      ['smith', '⚒ Rèn'],
      ['upgrade', '⬆️ Nâng cấp'],
      ['construct', '🏗 Xây dựng'],
      ['build', '🏗 Công trình'],
      ['blueprints', '📘 Bản thiết kế'],
    ];
    for (const [id, label] of tabDefs) {
      const b = el('button', { class: 'mk-tab', 'data-tab': id, text: label, onclick: () => this.setTab(id) });
      this.tabBtns.set(id, b);
      tabs.append(b);
    }
    const craftView = el('div', { class: 'craft-view' }, [
      list,
      el('div', { class: 'hint', text: '⚔️ Vũ khí, áo giáp, trang sức và thỏi kim loại làm ở thẻ ⚒ Rèn. Rìu, cuốc và đồ nghề: mỗi loại chỉ chế tạo khi chưa có; có rồi thì nâng cấp.' }),
      el('div', { class: 'hint', text: `🛠️ Món cần trạm: đứng trong ${STATION_RANGE} ô quanh trạm thật (bàn chế tạo, lửa trại, trạm y tế). Xây trạm ở thẻ 🏗 Xây dựng.` }),
    ]);
    const upgradeView = el('div', { class: 'craft-view' }, [
      this.upgWhere,
      this.upgList,
      el('div', {
        class: 'hint',
        text:
          `Mỗi cấp: +${Math.round(ITEM_LEVEL_DAMAGE * 100)}% sát thương gốc; rìu, cuốc thêm +${ITEM_LEVEL_GATHER} sức chặt cây / đập đá; ` +
          `đồ mặc +${Math.round(GEAR_LEVEL_BONUS * 100)}% chỉ số gốc. Giá theo bậc của món. ` +
          `Tối đa +${ITEM_MAX_LEVEL}. Cấp nâng cấp đi theo món đồ (đổi ô, cất kho, mặc vào vẫn giữ); Chợ không nhận đồ đã nâng cấp.`,
      }),
    ]);
    const buildView = el('div', { class: 'craft-view' }, [
      this.buildHead,
      this.buildList,
      el('div', {
        class: 'hint',
        text: 'Đặt ở đâu cũng được, trừ đất riêng của người khác, trong làng, trại và cạnh cửa ổ quái. Mỗi ô một công trình. Thu lại (E vào công trình) được trả đủ nguyên liệu.',
      }),
    ]);
    const conView = el('div', { class: 'craft-view' }, [
      this.conHead,
      this.conList,
      el('div', {
        class: 'hint',
        text: 'Bấm một món rồi chọn ô (tối đa 5 ô quanh bạn). Tường và cửa chặn quái; người đi qua cửa được. R sửa công trình hư nặng nhất gần bạn. Phá công trình của mình trả lại một phần nguyên liệu.',
      }),
    ]);
    const bpView = el('div', { class: 'craft-view' }, [
      this.bpList,
      el('div', { class: 'hint', text: '📘 Dùng vật phẩm Bản thiết kế (F hoặc chuột phải trong túi) để học. Đã biết thì giữ lại được để bán, giao dịch.' }),
    ]);
    this.forge = new ForgeView(this.deps.smith);
    this.views.set('craft', craftView);
    this.views.set('smith', this.forge.root);
    this.views.set('upgrade', upgradeView);
    this.views.set('construct', conView);
    this.views.set('build', buildView);
    this.views.set('blueprints', bpView);
    this.body.append(tabs, craftView, this.forge.root, upgradeView, conView, buildView, bpView);
    this.setTab('craft');
  }

  override show(): void {
    if (pendingTab) {
      this.tab = pendingTab;
      pendingTab = null;
      for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === this.tab);
      for (const [id, v] of this.views) v.classList.toggle('hidden', id !== this.tab);
    }
    super.show();
  }

  setTab(tab: Tab): void {
    this.tab = tab;
    for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === tab);
    for (const [id, v] of this.views) v.classList.toggle('hidden', id !== tab);
    this.refresh(true);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    if (this.tab === 'smith') this.forge.refresh(force);
    const inv = this.deps.getInv();
    const near: Partial<Record<StationType, boolean>> = {};
    // Build mode: stations are real buildings; crafting needs one within STATION_RANGE.
    for (const r of this.rows) {
      const st = r.recipe.station;
      if (st && near[st] === undefined) near[st] = this.deps.stationNear(st);
    }
    const known = this.deps.getBlueprints() ?? [];
    const built = this.deps.built?.() ?? 0;
    const placed = this.deps.ownStructures();
    // Upgrades: near a workbench, or near a smith NPC.
    const smith = this.deps.nearSmith?.() ?? false;
    const benchNear = near.workbench ?? this.deps.stationNear('workbench');
    const bench = benchNear || smith;
    /** At the smith only (no workbench in range). */
    const home = !benchNear && smith;
    const eff = this.deps.getEffects();
    let upgSig = '';
    inv.forEach((s, i) => {
      if (s && isUpgradeable(s.item)) upgSig += `${i}:${s.item}:${slotExtraSig(s)},`;
    });
    const effSig = `${eff.upgradeCostMult}|${eff.damageMult}|${eff.gatherBonus.tree},${eff.gatherBonus.rock},${eff.gatherBonus.bush}`;
    const stored = this.deps.getStored() ?? [];
    const equip = this.deps.getEquip();
    const placedSig = [...placed].map(([t, n]) => `${t}${n}`).join(',');
    const sig = `${this.tab}|${invCountsSig(inv)}|${home ? 1 : 0}${bench ? 1 : 0}${near.campfire ? 1 : 0}${near.medical ? 1 : 0}|${upgSig}|${effSig}|${eff.buildCostMult}|${stored.join(',')}|${equipSig(equip)}|${known.join(',')}|${built}|${placedSig}|${this.deps.smith.stationRank()}|${this.deps.smith.me().smith?.level}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (this.tab === 'upgrade') this.renderUpgrades(inv, eff, home, bench, stored, equip);
    if (this.tab === 'build') this.renderBuild(inv, known, built, placed);
    if (this.tab === 'construct') this.renderConstruct(inv, eff, built);
    if (this.tab === 'blueprints') this.renderBlueprints(known);
    for (const r of this.rows) {
      r.cost.replaceChildren(costChips(r.recipe.cost, inv));
      const afford = canAfford(inv, r.recipe.cost);
      let stationOk = true;
      if (r.recipe.station && r.station) {
        stationOk = !!near[r.recipe.station];
        const st = r.recipe.station;
        r.station.textContent = `${stationOk ? '✔' : '✘'} Cần ở gần: ${STATION_NAMES[st]}`;
        r.station.className = `craft-station ${stationOk ? 'ok' : 'bad'}`;
      }
      // One of each tool / weapon / gear piece: owned (bag, house storage or worn) → upgrade it instead (the server refuses too).
      const out = r.recipe.out;
      const owned = craftOnce(out) && ownsItem(inv, stored, out, equip);
      const inBag = owned && inv.some((s) => !!s && s.item === out && s.qty > 0);
      const worn = owned && !inBag && Object.values(equip ?? {}).some((s) => !!s && s.item === out);
      r.lock.className = `craft-lock ${inBag || worn ? 'ok' : 'stored'}${owned ? '' : ' hidden'}`;
      r.lock.textContent = inBag ? '✔ Đã có: chỉ nâng cấp được' : worn ? '✔ Đang mặc: chỉ nâng cấp được' : owned ? '📦 Đang ở kho nhà: lấy ra để nâng cấp' : '';
      r.btn.classList.toggle('hidden', owned);
      r.upgBtn.classList.toggle('hidden', !inBag && !worn);
      const needBp = r.recipe.blueprint && !known.includes(r.recipe.blueprint) ? r.recipe.blueprint : null;
      r.bp.textContent = needBp ? `📘 Cần bản thiết kế: ${BLUEPRINTS[needBp].name}` : '';
      r.bp.classList.toggle('hidden', !needBp);
      r.btn.closest('.craft-row')?.classList.toggle('locked', !!needBp);
      r.btn.disabled = !afford || !stationOk || !!needBp;
      r.btn.title = needBp
        ? `Chưa biết bản thiết kế ${BLUEPRINTS[needBp].name} (${blueprintSources(needBp).join(' · ')})`
        : !afford
          ? 'Không đủ nguyên liệu'
          : !stationOk
            ? `Cần đứng trong ${STATION_RANGE} ô quanh ${STATION_NAMES[r.recipe.station!]}`
            : '';
    }
  }

  /** "🏗 Công trình": every placeable structure with cost, blueprint lock, what it does, count, and "Đặt". */
  private renderBuild(inv: Inventory, known: readonly BlueprintId[], built: number, placed: Map<BuildingType, number>): void {
    const full = built >= BUILD_LIMIT;
    this.buildHead.textContent = `🏗 Công trình sinh tồn · đã xây ${built}/${BUILD_LIMIT} (tính chung mọi công trình)`;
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
            el('div', { class: 'struct-does' }, structureLines(def).map((l) => el('div', { text: l }))),
          ]),
          el('button', { class: 'btn btn-primary btn-small', text: '📍 Đặt', disabled: !!why, title: why || 'Chọn ô để đặt', onclick: () => this.deps.startPlace(type) }),
        ]),
      );
    }
    this.buildList.replaceChildren(...rows);
  }

  /** "🧱 Xây dựng": BUILD_MENU with the cost after the carpenter talent, owned material counts and "Xây". */
  private renderConstruct(inv: Inventory, eff: TalentEffects, built: number): void {
    const full = built >= BUILD_LIMIT;
    const carp = eff.buildCostMult < 1 ? ` · 🔨 Thợ mộc: −${Math.round((1 - eff.buildCostMult) * 100)}% nguyên liệu` : '';
    this.conHead.textContent = `🏗 Đã xây ${built}/${BUILD_LIMIT} công trình${carp}`;
    this.conHead.className = `upg-where ${full ? 'bad' : 'ok'}`;
    const rows: HTMLElement[] = [];
    for (const type of BUILD_MENU) {
      const def = BUILDINGS[type];
      const cost = adjustedBuildCost(def.cost, eff);
      const afford = canAfford(inv, cost);
      const can = Math.min(999, ...Object.entries(cost).map(([it, q]) => Math.floor(countItem(inv, it as ItemId) / Math.max(1, q as number))));
      const smithLv = this.deps.smith.me().smith?.level ?? 1;
      const lowSmith = !!def.smith && smithLv < def.smith;
      const why = lowSmith ? `Cần thợ rèn cấp ${def.smith} (bạn cấp ${smithLv})` : full ? `Đã xây tối đa ${BUILD_LIMIT} công trình` : !afford ? 'Không đủ nguyên liệu' : '';
      const facts: string[] = [`❤ ${def.maxHp} bền`];
      if (def.blocksMonster) facts.push(def.blocksPlayer ? 'chặn quái và người' : 'chặn quái, người đi qua được');
      if (def.light) facts.push(`💡 sáng ${def.light} ô`);
      if (def.damage) facts.push(`🩸 ${def.damage}/giây quái đứng trên`);
      if (type in STATION_RANK) facts.push(`⚒ ${SMITH_STATIONS[type as keyof typeof SMITH_STATIONS].desc}`);
      else if (def.station) facts.push(`trạm: ${STATION_NAMES[def.station]}`);
      if (def.container) facts.push(`📦 ${def.container} ô`);
      if (def.attack) facts.push(`🏹 bắn ${def.attack.damage} mỗi ${def.attack.cooldown}s, tầm ${def.attack.range}`);
      if (def.spawn) facts.push('hồi sinh ở đây');
      const btn = el('button', {
        class: 'btn btn-primary btn-small',
        text: '🔨 Xây',
        disabled: !!why,
        title: why || `Chọn ô để xây ${def.name}`,
        onclick: () => (this.deps.startBuild ? this.deps.startBuild(type) : this.deps.startPlace(type)),
      });
      rows.push(
        el('div', { class: `craft-row build-row${lowSmith ? ' locked' : afford ? '' : ' poor'}`, 'data-build': type }, [
          el('div', { class: 'craft-icon' }, [buildIcon(type)]),
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name' }, [el('span', { text: def.name }), afford ? el('span', { class: 'upg-slot', text: `đủ cho ${can}` }) : null]),
            el('div', { class: 'craft-cost' }, [costChips(cost, inv)]),
            lowSmith ? el('div', { class: 'craft-bp', text: `🔒 Cần thợ rèn cấp ${def.smith} (bạn cấp ${smithLv})` }) : null,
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

  /**
   * The "⚒ Nâng cấp" tab: one row per tool / weapon / gear slot of the bag, then the worn gear (the server decides,
   * the button only mirrors it).
   */
  private renderUpgrades(inv: Inventory, eff: TalentEffects, home: boolean, bench: boolean, stored: readonly ItemId[], equip: Equipment | undefined): void {
    this.upgWhere.textContent = !bench
      ? `✘ Đứng gần ${STATION_NAMES.workbench} (${STATION_RANGE} ô) hoặc thợ rèn ⚒️ (${SMITH_RANGE} ô) để nâng cấp`
      : home
        ? '✔ Đang ở cạnh thợ rèn: nâng cấp được'
        : `✔ Đang ở gần ${STATION_NAMES.workbench}: nâng cấp được`;
    this.upgWhere.className = `upg-where ${bench ? 'ok' : 'bad'}`;

    const rows: HTMLElement[] = [];
    inv.forEach((slot, i) => {
      if (!slot || !isUpgradeable(slot.item)) return;
      const d = ITEMS[slot.item];
      const lvl = slotLevel(slot);
      const atMax = lvl >= ITEM_MAX_LEVEL;
      const next = atMax ? null : lvl + 1;

      const where = i < HOTBAR_SIZE ? `phím ${i + 1}` : `túi, ô ${i + 1}`;
      rows.push(this.upgradeRow(slot, where, inv, eff, bench, () => this.deps.getInv()[i], () => this.deps.upgrade(i), i));
    });
    // Worn gear: upgraded in place (gearUpgrade).
    const worn = GEAR_PARTS.filter((part) => !!equip?.[part]);
    if (worn.length) {
      rows.push(el('div', { class: 'upg-section', text: '🛡️ Đang mặc' }));
      for (const part of worn) {
        const slot = equip![part]!;
        rows.push(
          this.upgradeRow(slot, `đang mặc · ${GEAR_PART_INFO[part].name}`, inv, eff, bench, () => this.deps.getEquip()?.[part], () => this.deps.gearUpgrade(part), undefined, part),
        );
      }
    }
    if (!rows.length) {
      rows.push(el('div', { class: 'upg-empty muted', text: 'Bạn chưa có công cụ, vũ khí hay trang bị nào để nâng cấp. Chế tạo ở thẻ 🛠️ Chế tạo.' }));
    }
    // Tools kept in the house storage: they block crafting another one, so say where they are.
    const away = stored.filter((id) => !inv.some((s) => !!s && s.item === id));
    if (away.length) {
      rows.push(
        el('div', {
          class: 'hint',
          text: `📦 Trong kho nhà: ${away.map((id) => `${ITEMS[id].icon} ${ITEMS[id].name}`).join(', ')}. Lấy ra túi đồ để nâng cấp.`,
        }),
      );
    }
    this.upgList.replaceChildren(...rows);
  }

  /** One upgrade row: icon, name + where it is, stats now → next, cost and the button (or "max"). */
  private upgradeRow(
    slot: Slot,
    where: string,
    inv: Inventory,
    eff: TalentEffects,
    bench: boolean,
    current: () => Slot | null | undefined,
    upgrade: () => void,
    /** Inventory slot (bag items can be reforged; worn ones must be taken off first). */
    invSlot?: number,
    part?: GearPart,
  ): HTMLElement {
    const d = ITEMS[slot.item];
    const lvl = slotLevel(slot);
    const next = lvl >= ITEM_MAX_LEVEL ? null : lvl + 1;

    const icon = el('div', { class: 'craft-icon' });
    setItemIcon(icon, slot.item);
    setLevelBadge(icon, lvl);
    setTierBadge(icon, slot);
    setDurBar(icon, slot);
    setRarity(icon, slotRarity(slot));
    bindTip(icon, () => itemTip(current(), undefined, { noCompare: true }));

    const stats = el('div', { class: 'upg-stats' });
    // Damage with rarity, upgrade and the Strength talent (class and attributes: bảng Nhân vật O).
    const dmgAt = (l: number) => (d.damage ? Math.round(slotDamage({ ...slot, lvl: l }) * eff.damageMult) : hitDamage(slot.item, eff, l));
    if (d.gear) stats.append(...gearStatLines(slot, next));
    else {
      stats.append(statLine('⚔ Sát thương', dmgAt(lvl), next === null ? null : dmgAt(next)));
      for (const kind of Object.keys(d.gather ?? {}) as NodeKind[]) {
        stats.append(
          statLine(GATHER_LABEL[kind] ?? kind, gatherPowerWith(slot.item, kind, eff, lvl), next === null ? null : gatherPowerWith(slot.item, kind, eff, next)),
        );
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
    const fix = invSlot !== undefined ? repairBox({ where: 'bag', slot: invSlot }, this.deps.smith) : part ? repairBox({ where: 'worn', part }, this.deps.smith) : null;
    if (fix) info.append(fix);
    let action: HTMLElement;
    if (next === null) {
      action = el('span', { class: 'upg-max', text: `Đã tối đa (+${ITEM_MAX_LEVEL})` });
    } else {
      const cost = itemUpgradeCostFor(next, slot.item, eff);
      const afford = canAfford(inv, cost);
      info.append(el('div', { class: 'craft-cost' }, [costChips(cost, inv)]));
      action = el('button', {
        class: 'btn btn-primary btn-small',
        text: `Nâng cấp +${next}`,
        disabled: !afford || !bench,
        title: !bench ? 'Đứng gần bàn chế tạo hoặc thợ rèn để nâng cấp' : !afford ? 'Không đủ nguyên liệu' : `Nâng ${d.name} lên +${next}`,
        onclick: upgrade,
      });
    }
    // Reforge (rarity ≥ 1): re-roll the affixes with a reforge stone, at the workbench like upgrades.
    let reforge: HTMLElement | null = null;
    if (rar > 0) {
      const stones = countItem(inv, 'reforge_stone');
      const stone = ITEMS.reforge_stone;
      const why = invSlot === undefined ? 'Tháo ra túi đồ để rèn lại' : stones <= 0 ? `Cần ${stone.icon} ${stone.name}` : !bench ? 'Đứng gần bàn chế tạo hoặc thợ rèn để rèn lại' : '';
      reforge = el('button', {
        class: 'btn btn-small btn-reforge',
        text: `${stone.icon} Rèn lại`,
        disabled: !!why,
        title: why || `Đổi ngẫu nhiên chỉ số phụ, giữ món, độ hiếm và cấp (tốn 1 ${stone.name}, có ${stones})`,
        onclick: () => invSlot !== undefined && this.deps.reforge(invSlot),
      });
    }
    return el('div', { class: 'craft-row' }, [icon, info, el('div', { class: 'upg-actions' }, [action, reforge])]);
  }
}
