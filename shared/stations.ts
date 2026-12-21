/**
 * Crafting buildings (rework phase 2, 2026-12-21). NOTHING is crafted from the character menu: every recipe belongs to one of
 * these nine buildings and needs one within STATION_RANGE that the player may use (own, or a town member's).
 *
 * - One building per trade (no more five separate forges): it has a LEVEL (Building.lvl, 1 when built) raised in place with
 *   C2S stationUpgrade { id }: stationUpgradeCost(type, to) and the character level stationUpgradeLevel(type, to).
 * - Equipment buildings go to level 10 and make equipment up to the tier equal to their level; the others go to 3 or 5.
 * - Tier-1 equipment and a few basics (`bench: true` on the recipe) can also be made at any workbench.
 * - Upgrading (+1..+5), repairing and reforging an item is done where it is made (crafting.ts itemStation); smith NPCs still
 *   repair and upgrade everything.
 * - Upgrades also raise the building's hp (stationMaxHp); demolishing refunds DEMOLISH_REFUND of the upgrades too.
 * The campfire is not one of them: it keeps its timed cooking (BuildingDef.process).
 */
import type { ItemId } from './types';

/** A crafting building; the id is also its BuildingType. */
export type CraftStation =
  | 'workbench'
  | 'carpenter_shop'
  | 'forge'
  | 'tailor_shop'
  | 'alchemy_lab'
  | 'cook_station'
  | 'enchant_table'
  | 'jewel_bench'
  | 'summon_altar';

type StationCost = Partial<Record<ItemId, number>>;

export interface StationDef {
  name: string;
  icon: string;
  /** One line: what it makes. */
  desc: string;
  hp: number;
  color: string;
  cost: StationCost;
  maxLevel: number;
  /** What each level opens (index 0 = level 1), for the panel. */
  levels: string[];
}

const EQUIP_LEVELS = (first: string): string[] => [
  first, 'Đồ bậc 2 · Đồng', 'Đồ bậc 3 · Sắt', 'Đồ bậc 4 · Thép', 'Đồ bậc 5 · Gia cường', 'Đồ bậc 6 · Phù phép', 'Đồ bậc 7 · Cổ đại', 'Đồ bậc 8 · Anh hùng', 'Đồ bậc 9 · Truyền kỳ', 'Đồ bậc 10 · Thần khí',
];

export const STATIONS: Record<CraftStation, StationDef> = {
  workbench: {
    name: 'Bàn chế tạo', icon: '🛠️', desc: 'Dụng cụ cơ bản, đồ thô sơ, vải, băng gạc, mũi tên.', hp: 120, color: '#b08850', cost: { wood: 15, stone: 5 }, maxLevel: 3,
    levels: ['Dụng cụ đá, đồ thô sơ, vải, băng gạc', 'Lều; dựng được công trình điện', 'Linh kiện điện tử'],
  },
  carpenter_shop: {
    name: 'Xưởng mộc', icon: '🪑', desc: 'Cung, nỏ, mũi tên, cần câu, thuyền; mở công trình gỗ lớn.', hp: 200, color: '#a8763e', cost: { wood: 30, stone: 10, fiber: 5 }, maxLevel: 10,
    levels: EQUIP_LEVELS('Mũi tên, cần câu; dựng được Tháp canh, thùng nước'),
  },
  forge: {
    name: 'Lò rèn', icon: '⚒️', desc: 'Nấu quặng; vũ khí cận chiến, giáp, khiên và dụng cụ kim loại.', hp: 300, color: '#8a5a44', cost: { stone: 40, clay: 10, wood: 20, charcoal: 10 }, maxLevel: 10,
    levels: EQUIP_LEVELS('Thỏi đồng, dây đồng, đồ thô sơ'),
  },
  tailor_shop: {
    name: 'Xưởng may', icon: '✂️', desc: 'Áo khoác, đồ da, găng tay, giày.', hp: 160, color: '#b06a8a', cost: { wood: 20, stone: 5, cloth: 5 }, maxLevel: 10,
    levels: EQUIP_LEVELS('Da thuộc, áo ấm, áo mưa'),
  },
  alchemy_lab: {
    name: 'Phòng giả kim', icon: '⚗️', desc: 'Thuốc chữa bệnh, bình thuốc và tiên dược.', hp: 160, color: '#6fae9a', cost: { wood: 15, stone: 15, clay: 10, herb: 5 }, maxLevel: 5,
    levels: ['Thuốc thảo dược, thuốc giải, sát trùng', 'Bình máu, bình thể lực, thuốc', 'Bình cuồng nộ, bình hộ thể, bộ sơ cứu', 'Bình tập trung', 'Tiên dược sinh mệnh'],
  },
  cook_station: {
    name: 'Bếp nấu', icon: '🍳', desc: 'Món ăn, đồ uống và món có hiệu ứng.', hp: 160, color: '#c9854a', cost: { stone: 20, clay: 8, wood: 15 }, maxLevel: 5,
    levels: ['Xiên nướng, nước quả', 'Súp, canh, trà thảo dược', 'Món hầm thợ săn', 'Bánh cuốn cay', 'Đại tiệc'],
  },
  enchant_table: {
    name: 'Bàn phù phép', icon: '🔮', desc: 'Trượng, đũa, ma thư, đá rèn; đổi dòng phụ của đồ.', hp: 200, color: '#5a62b8', cost: { stone: 30, wood: 10, bone_dust: 3, coin: 50 }, maxLevel: 10,
    levels: EQUIP_LEVELS('Vũ khí phép thô sơ, đá rèn'),
  },
  jewel_bench: {
    name: 'Bàn kim hoàn', icon: '💎', desc: 'Nhẫn và dây chuyền.', hp: 160, color: '#c8b04a', cost: { wood: 20, stone: 20, copper_ingot: 3, coin: 50 }, maxLevel: 10,
    levels: EQUIP_LEVELS('Trang sức thô sơ'),
  },
  summon_altar: {
    name: 'Tế đàn triệu hồi', icon: '🕯️', desc: 'Cuộn kỹ năng từ mảnh kỹ năng.', hp: 260, color: '#7a4aa8', cost: { stone: 40, bone: 8, charcoal: 10, coin: 50 }, maxLevel: 5,
    levels: ['Cuộn bậc F, E', 'Cuộn bậc D', 'Cuộn bậc C', 'Cuộn bậc B', 'Cuộn bậc A'],
  },
};
export const CRAFT_STATIONS = Object.keys(STATIONS) as CraftStation[];

export function isCraftStation(t: unknown): t is CraftStation {
  return typeof t === 'string' && Object.prototype.hasOwnProperty.call(STATIONS, t);
}
/** Level of a building record (missing = 1), clamped to the type's maximum. */
export function stationLevel(type: CraftStation, lvl: number | undefined): number {
  return Math.max(1, Math.min(STATIONS[type].maxLevel, Math.floor(lvl ?? 1) || 1));
}
export function stationMaxHp(type: CraftStation, lvl: number): number {
  return Math.round(STATIONS[type].hp * (1 + 0.25 * (lvl - 1)));
}

/** Metal that raises a level-10 building to level `to` (made at a forge one level below, or found). */
const METAL: Record<number, ItemId> = {
  2: 'copper_ingot', 3: 'iron_ingot', 4: 'steel_ingot', 5: 'hard_plate', 6: 'arcane_ingot', 7: 'ancient_ingot', 8: 'ancient_ingot', 9: 'star_metal', 10: 'star_metal',
};
/** The trade's own material on top, per level. */
const TRADE: Partial<Record<CraftStation, (to: number) => StationCost>> = {
  forge: (to) => ({ clay: 5 * to, charcoal: 4 * to }),
  carpenter_shop: (to) => ({ wood: 20 * to }),
  tailor_shop: (to) => ({ leather: 2 * to, cloth: 2 * to }),
  enchant_table: (to): StationCost => (to >= 4 ? { mana_crystal: to } : { bone_dust: 3 * to }),
  jewel_bench: (to) => ({ sand: 5 * to }),
};
/** The short buildings, by target level. */
const SHORT: Partial<Record<CraftStation, Record<number, StationCost>>> = {
  workbench: { 2: { wood: 40, stone: 30, iron_ingot: 4 }, 3: { wood: 60, iron_ingot: 12, scrap_metal: 10, coin: 150 } },
  alchemy_lab: {
    2: { clay: 20, herb: 15, copper_ingot: 6, coin: 60 },
    3: { iron_ingot: 10, herb: 25, venom_sac: 4, coin: 200 },
    4: { steel_ingot: 10, mana_crystal: 4, shadow_essence: 4, coin: 600 },
    5: { arcane_ingot: 8, mana_crystal: 10, relic: 4, coin: 1800 },
  },
  cook_station: {
    2: { clay: 20, stone: 30, copper_ingot: 6, coin: 40 },
    3: { iron_ingot: 10, clay: 30, coin: 150 },
    4: { steel_ingot: 8, coin: 450 },
    5: { arcane_ingot: 5, relic: 2, coin: 1200 },
  },
  summon_altar: {
    2: { stone: 60, bone_dust: 10, copper_ingot: 6, coin: 100 },
    3: { iron_ingot: 10, shadow_essence: 6, coin: 300 },
    4: { steel_ingot: 10, mana_crystal: 6, relic: 2, coin: 900 },
    5: { arcane_ingot: 8, mana_crystal: 12, relic: 6, coin: 2500 },
  },
};

/** Cost to raise a building of `type` to level `to` (2..maxLevel); null above the maximum. */
export function stationUpgradeCost(type: CraftStation, to: number): StationCost | null {
  if (to < 2 || to > STATIONS[type].maxLevel) return null;
  const short = SHORT[type]?.[to];
  if (short) return { ...short };
  return { stone: 12 * to, [METAL[to]]: 3 + to, coin: 12 * to * to, ...(to >= 8 ? { relic: (to - 6) * 2 } : {}), ...TRADE[type]?.(to) };
}
/** Character level needed to raise it to level `to`. */
export function stationUpgradeLevel(type: CraftStation, to: number): number {
  const steps: Record<number, number[]> = { 3: [1, 6, 15], 5: [1, 8, 18, 32, 50] };
  return (steps[STATIONS[type].maxLevel] ?? [1, 4, 9, 18, 28, 38, 52, 66, 80, 95])[to - 1] ?? 1;
}
/** Everything paid for a building of this level, build cost included (demolish refund). */
export function stationPaid(type: CraftStation, lvl: number): StationCost {
  const out: StationCost = { ...STATIONS[type].cost };
  for (let to = 2; to <= lvl; to++) for (const [k, n] of Object.entries(stationUpgradeCost(type, to) ?? {}) as [ItemId, number][]) out[k] = (out[k] ?? 0) + n;
  return out;
}

/** Where a recipe is made. `bench`: any workbench does too. */
export interface MadeAt {
  station: CraftStation;
  /** Building level needed. */
  lv: number;
  bench?: boolean;
}
/** `level(st)` = best level of that building in reach that the player may use (0 = none). */
export function stationServes(at: MadeAt, level: (st: CraftStation) => number): boolean {
  return level(at.station) >= at.lv || (!!at.bench && level('workbench') >= 1);
}
export function stationNeedText(at: MadeAt): string {
  return `Đứng gần ${STATIONS[at.station].name}${at.lv > 1 ? ` cấp ${at.lv}` : ''}${at.bench && at.station !== 'workbench' ? ` hoặc ${STATIONS.workbench.name}` : ''}`;
}
