/**
 * Crafting panel, two tabs: every recipe with have/need per ingredient and station availability, and
 * "⚒ Nâng cấp": every tool / weapon / gear piece in the bag, and the worn gear, with its upgrade level,
 * stats now → next and the cost.
 * A tool / weapon / gear piece you already own (bag, house storage or worn) is not offered again (craftOnce,
 * trade.ts): upgrade it. Gear recipes (shared/gear.ts) are listed last, grouped by set.
 */
import {
  GEAR_LEVEL_BONUS,
  GEAR_PARTS,
  GEAR_PART_INFO,
  GEAR_TIERS,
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
  itemUpgradeCost,
  ownsItem,
  slotLevel,
  slotRarity,
  RARITIES,
  affixLabel,
  countItem,
} from '../../../shared/index';
import type { Equipment, GearPart, Inventory, ItemId, NodeKind, RecipeDef, Slot, StationType, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { equipSig } from './gear';
import { GATHER_LABEL, costChips, invCountsSig, itemTip, setGearTier, setLevelBadge, setRarity, slotDamage, slotGearTier, slotNameEl } from './items';
import { Panel } from './panel';
import { bindTip } from './tooltip';
import './shop.css';
import './trade.css';

export interface CraftDeps {
  getInv(): Inventory;
  /** Tools / weapons in the own house storage (SelfState.stored): they lock their recipe too. */
  getStored(): readonly ItemId[] | null | undefined;
  stationNear(station: StationType): boolean;
  /** Inside the fence of your own house or a town member's house: every station counts as present. */
  atHome(): boolean;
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
}

interface Row {
  recipe: RecipeDef;
  cost: HTMLElement;
  station: HTMLElement | null;
  /** "Already own one" line of a craftOnce recipe (hidden otherwise). */
  lock: HTMLElement;
  btn: HTMLButtonElement;
  /** Shown instead of btn when the tool is in the bag: jumps to the upgrade tab. */
  upgBtn: HTMLButtonElement;
}

type Tab = 'craft' | 'upgrade';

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
  if (now.def > 0) out.push(statLine('🛡 Thủ', `+${now.def}`, after ? `+${after.def}` : null));
  return out;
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
    // Plain recipes first, then gear by set (tier 1 → 3, parts in GEAR_PARTS order), each set under a heading.
    const gearOrder = (r: RecipeDef) => {
      const g = ITEMS[r.out].gear;
      return g ? g.tier * 10 + GEAR_PARTS.indexOf(g.part) : 0;
    };
    const ordered = RECIPES.map((r, i) => ({ r, i })).sort((a, b) => gearOrder(a.r) - gearOrder(b.r) || a.i - b.i);
    let lastTier = 0;
    for (const { r: recipe } of ordered) {
      const out = ITEMS[recipe.out];
      const tier = out.gear?.tier ?? 0;
      if (tier && tier !== lastTier) {
        const head = el('div', { class: 'craft-group', 'data-tier': String(tier), text: `🛡️ Trang bị · ${GEAR_TIERS[tier].name}` });
        head.style.setProperty('--gear-color', GEAR_TIERS[tier].color);
        list.append(head);
      }
      lastTier = tier;
      const cost = el('div', { class: 'craft-cost' });
      const station = recipe.station ? el('div', { class: 'craft-station' }) : null;
      const btn = el('button', { class: 'btn btn-primary btn-small', text: 'Chế tạo', onclick: () => this.deps.craft(recipe.id) });
      const upgBtn = el('button', { class: 'btn btn-small hidden', text: '⚒ Nâng cấp', title: 'Bạn đã có món này: nâng cấp nó', onclick: () => this.setTab('upgrade') });
      const lock = el('div', { class: 'craft-lock hidden' });
      const icon = el('div', { class: 'craft-icon', text: out.icon });
      setGearTier(icon, tier);
      bindTip(icon, () => itemTip({ item: recipe.out, qty: recipe.qty }));
      list.append(
        el('div', { class: 'craft-row', 'data-recipe': recipe.id }, [
          icon,
          el('div', { class: 'craft-info' }, [
            el('div', { class: 'craft-name', text: recipe.qty > 1 ? `${out.name} ×${recipe.qty}` : out.gear ? `${out.name} · ${GEAR_PART_INFO[out.gear.part].name}` : out.name }),
            cost,
            station,
            lock,
          ]),
          btn,
          upgBtn,
        ]),
      );
      this.rows.push({ recipe, cost, station, lock, btn, upgBtn });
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
      el('div', { class: 'hint', text: 'Công cụ, vũ khí và trang bị: mỗi loại chỉ chế tạo được khi chưa có (kể cả món đang mặc); có rồi thì nâng cấp ở thẻ ⚒ Nâng cấp.' }),
      el('div', {
        class: 'hint',
        text: `🛡️ Trang bị mặc ở Túi đồ (I). ${GEAR_TIERS[2].name}, ${GEAR_TIERS[3].name} cần ${ITEMS.crystal.icon} ${ITEMS.crystal.name.toLowerCase()} (rơi trong hầm ngục) và bàn chế tạo.`,
      }),
      el('div', { class: 'hint', text: `🏠 Trong hàng rào nhà bạn (hoặc nhà người cùng thành) có sẵn mọi trạm chế tạo. Ở ngoài, trạm phải trong phạm vi ${STATION_RANGE} ô.` }),
    ]);
    const upgradeView = el('div', { class: 'craft-view' }, [
      this.upgWhere,
      this.upgList,
      el('div', {
        class: 'hint',
        text:
          `Mỗi cấp: +${Math.round(ITEM_LEVEL_DAMAGE * 100)}% sát thương gốc; rìu, cuốc thêm +${ITEM_LEVEL_GATHER} sức chặt cây / đập đá; ` +
          `trang bị +${Math.round(GEAR_LEVEL_BONUS * 100)}% công / thủ gốc (${GEAR_TIERS[2].name}, ${GEAR_TIERS[3].name} cần thêm ${ITEMS.crystal.icon}). ` +
          `Tối đa +${ITEM_MAX_LEVEL}, từ +4 cần thêm mảnh cổ vật ${ITEMS.ancient_shard.icon}. Cấp nâng cấp đi theo món đồ (đổi ô, cất kho, mặc vào vẫn giữ); Chợ không nhận đồ đã nâng cấp.`,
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
    const stored = this.deps.getStored() ?? [];
    const equip = this.deps.getEquip();
    const sig = `${this.tab}|${invCountsSig(inv)}|${home ? 1 : 0}${bench ? 1 : 0}${near.campfire ? 1 : 0}|${upgSig}|${effSig}|${stored.join(',')}|${equipSig(equip)}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    if (this.tab === 'upgrade') this.renderUpgrades(inv, eff, home, bench, stored, equip);
    for (const r of this.rows) {
      r.cost.replaceChildren(costChips(r.recipe.cost, inv));
      const afford = canAfford(inv, r.recipe.cost);
      let stationOk = true;
      if (r.recipe.station && r.station) {
        stationOk = !!near[r.recipe.station];
        r.station.textContent = home ? `✔ ${STATION_NAMES[r.recipe.station]}: có sẵn trong nhà` : `${stationOk ? '✔' : '✘'} Cần ở gần: ${STATION_NAMES[r.recipe.station]} (hoặc về nhà)`;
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
      r.btn.disabled = !afford || !stationOk;
      r.btn.title = !afford ? 'Không đủ nguyên liệu' : !stationOk ? 'Cần ở gần trạm chế tạo hoặc trong hàng rào nhà' : '';
    }
  }

  /**
   * The "⚒ Nâng cấp" tab: one row per tool / weapon / gear slot of the bag, then the worn gear (the server decides,
   * the button only mirrors it).
   */
  private renderUpgrades(inv: Inventory, eff: TalentEffects, home: boolean, bench: boolean, stored: readonly ItemId[], equip: Equipment | undefined): void {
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
          this.upgradeRow(slot, `đang mặc · ${GEAR_PART_INFO[part].name}`, inv, eff, bench, () => this.deps.getEquip()?.[part], () => this.deps.gearUpgrade(part)),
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
  ): HTMLElement {
    const d = ITEMS[slot.item];
    const lvl = slotLevel(slot);
    const next = lvl >= ITEM_MAX_LEVEL ? null : lvl + 1;

    const icon = el('div', { class: 'craft-icon', text: d.icon });
    setLevelBadge(icon, lvl);
    setGearTier(icon, slotGearTier(slot));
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
    let action: HTMLElement;
    if (next === null) {
      action = el('span', { class: 'upg-max', text: `Đã tối đa (+${ITEM_MAX_LEVEL})` });
    } else {
      const cost = itemUpgradeCost(next, slot.item);
      const afford = canAfford(inv, cost);
      info.append(el('div', { class: 'craft-cost' }, [costChips(cost, inv)]));
      action = el('button', {
        class: 'btn btn-primary btn-small',
        text: `Nâng cấp +${next}`,
        disabled: !afford || !bench,
        title: !bench ? 'Về trong hàng rào nhà để nâng cấp' : !afford ? 'Không đủ nguyên liệu' : `Nâng ${d.name} lên +${next}`,
        onclick: upgrade,
      });
    }
    // Reforge (rarity ≥ 1): re-roll the affixes with a reforge stone, at the workbench like upgrades.
    let reforge: HTMLElement | null = null;
    if (rar > 0) {
      const stones = countItem(inv, 'reforge_stone');
      const stone = ITEMS.reforge_stone;
      const why = invSlot === undefined ? 'Tháo ra túi đồ để rèn lại' : stones <= 0 ? `Cần ${stone.icon} ${stone.name}` : !bench ? 'Về trong hàng rào nhà để rèn lại' : '';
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
