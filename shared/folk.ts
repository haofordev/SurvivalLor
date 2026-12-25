/*
 * Specialties of the civilizations (2026-12-23): items, recipes and the blueprints that teach them.
 *
 * - Two blueprints per faction: folk_<faction>_1 (Bí quyết, from rank friendly) and folk_<faction>_2 (Bí truyền, from rank honoured).
 *   Their tier is 0, so no chest, lair, dungeon or random quest pool ever gives one: only the faction does (its trader at `price`, or a
 *   reputation reward). They stay normal items: learned players may sell or give them away.
 * - A recipe needs the blueprint, its building and level, and the material of the faction's own zone. Once made, anybody can use the item.
 * - Strength follows the common potions and meals (data.ts): the same buffs last longer or are a little stronger at the level of the
 *   zone. Buffs of one kind never add up (statusPower reads the strongest), so a specialty replaces a common potion, never stacks on it.
 * - FOLK_GOODS: what a trader of the faction may also sell ready-made (small stock), at FOLK_PRICES.
 */
import type { FactionId, RepRankId } from './factions';
import type { ItemDef, RecipeDef } from './data';
import type { ItemId } from './types';

export type FolkBlueprintId = `folk_${FactionId}_${1 | 2}`;
export type FolkItemId =
  | 'country_bread' | 'field_ration' | 'moon_bread' | 'moon_dew' | 'stone_ale' | 'mithril_whetstone' | 'goblin_hotpot' | 'goblin_dare' | 'prism_jelly' | 'prism_salve'
  | 'blood_wine' | 'night_essence' | 'serpent_venom' | 'serpent_serum' | 'shed_skin_draught' | 'kelp_roll' | 'pearl_soup' | 'dragon_roast' | 'dragon_blood' | 'soul_tea' | 'wake_draught'
  | 'pact_liquor' | 'dream_incense' | 'ambrosia_nectar' | 'holy_oil';

export interface FolkBlueprint {
  faction: FactionId;
  rank: RepRankId;
  price: number;
  name: string;
  desc: string;
}
const pair = (f: FactionId, people: string, price: number, one: string, two: string): Record<string, FolkBlueprint> => ({
  [`folk_${f}_1`]: { faction: f, rank: 'friendly', price, name: `Bí quyết ${people}`, desc: one },
  [`folk_${f}_2`]: { faction: f, rank: 'honoured', price: Math.round(price * 2.2 / 50) * 50, name: `Bí truyền ${people}`, desc: two },
});
export const FOLK_BLUEPRINTS = {
  ...pair('kingdom', 'loài người', 300, 'Bếp nấu: Bánh mì đồng quê', 'Bếp nấu: Lương khô viễn chinh, không bao giờ hỏng'),
  ...pair('canopy', 'tộc Elf', 400, 'Bếp nấu: Bánh lá trăng, ăn vào chân nhẹ hẳn', 'Phòng giả kim: Sương trăng, mắt sáng tay vững'),
  ...pair('ironroot', 'yêu tinh', 450, 'Bếp nấu: Lẩu hổ lốn. Phòng giả kim: Thuốc soi sáng từ nấm', 'Phòng giả kim: Thuốc liều, chạy như bị đuổi'),
  ...pair('stoneforge', 'người lùn', 650, 'Bếp nấu: Bia lò đá', 'Lò rèn: Đá mài mithril, mài một lần đánh sắc 10 phút'),
  ...pair('marsh', 'tộc Slime', 750, 'Bếp nấu: Thạch lăng kính', 'Phòng giả kim: Gel tái sinh, khép miệng vết thương'),
  ...pair('crimson', 'Huyết tộc', 900, 'Bếp nấu: Rượu huyết hoa', 'Phòng giả kim: Tinh huyết dạ yến'),
  ...pair('serpent', 'tộc Lamia', 1100, 'Phòng giả kim: Nọc bôi vũ khí, Huyết thanh rắn, Thuốc chống độc đầm từ vảy rắn', 'Phòng giả kim: Thuốc lột xác'),
  ...pair('atlantis', 'Atlantis', 1300, 'Bếp nấu: Cơm cuộn tảo, Súp ngọc trai', 'Xưởng may: Áo choàng thủy triều, thở lâu và bơi nhanh'),
  ...pair('dragonspine', 'Long tộc', 1500, 'Bếp nấu: Thịt nướng lửa rồng', 'Phòng giả kim: Huyết rồng pha loãng'),
  ...pair('forsaken', 'người chết tỉnh thức', 1700, 'Bếp nấu: Trà hoa linh hồn. Phòng giả kim: Thuốc soi sáng từ tro linh hồn', 'Phòng giả kim: Thuốc tỉnh hồn'),
  ...pair('abyssal', 'quỷ tộc', 1900, 'Phòng giả kim: Rượu khế ước, Thuốc kháng lửa từ đá hỏa ngục', 'Phòng giả kim: Hương mộng của Succubus'),
  ...pair('divine', 'Thiên tộc', 2200, 'Phòng giả kim: Nước ambrosia', 'Phòng giả kim: Dầu thánh'),
} as Record<FolkBlueprintId, FolkBlueprint>;
export const FOLK_BLUEPRINT_IDS = Object.keys(FOLK_BLUEPRINTS) as FolkBlueprintId[];

/** Item definitions, spread into ITEMS (data.ts passes its STACK_MAX). */
export function folkItems(maxStack: number): Record<FolkItemId, ItemDef> {
  const food = (id: FolkItemId, name: string, icon: string, d: Partial<ItemDef>): ItemDef => ({ id, name, icon, kind: 'food', maxStack, ...d });
  const drug = (id: FolkItemId, name: string, icon: string, d: Partial<ItemDef>): ItemDef => ({ id, name, icon, kind: 'medical', maxStack, ...d });
  const bottle = { potion: true, returns: 'empty_bottle' } as const;
  return {
    country_bread: food('country_bread', 'Bánh mì đồng quê', '🍞', { food: 38, heal: 8, stamina: 30, spoilMin: 120, buff: { status: 'well_fed', sec: 420 } }),
    field_ration: food('field_ration', 'Lương khô viễn chinh', '🥫', { food: 45, heal: 12, stamina: 40, thirst: -5, buff: { status: 'well_fed', sec: 600 } }),
    moon_bread: food('moon_bread', 'Bánh lá trăng', '🥮', { food: 30, heal: 8, stamina: 55, spoilMin: 120, buff: { status: 'haste', sec: 240, power: 0.06 } }),
    moon_dew: drug('moon_dew', 'Sương trăng', '🥛', { ...bottle, thirst: 20, buff: { status: 'focus', sec: 240, power: 0.12 } }),
    stone_ale: food('stone_ale', 'Bia lò đá', '🍺', { thirst: 20, stamina: 45, returns: 'empty_bottle', buff: { status: 'guard', sec: 300, power: 0.06 } }),
    mithril_whetstone: drug('mithril_whetstone', 'Đá mài mithril', '🧱', { buff: { status: 'rage', sec: 600, power: 0.08 } }),
    goblin_hotpot: food('goblin_hotpot', 'Lẩu hổ lốn', '🍜', { food: 50, heal: 6, stamina: 45, thirst: 10, illness: 0.05, spoilMin: 45, buff: { status: 'well_fed', sec: 420 } }),
    goblin_dare: drug('goblin_dare', 'Thuốc liều yêu tinh', '🧨', { ...bottle, thirst: -10, buff: { status: 'haste', sec: 90, power: 0.14 } }),
    prism_jelly: food('prism_jelly', 'Thạch lăng kính', '🍮', { food: 15, thirst: 45, stamina: 25, cures: ['sick'], spoilMin: 90 }),
    prism_salve: drug('prism_salve', 'Gel tái sinh', '🧫', { heal: 30, cures: ['infected', 'bleed', 'burn'], potion: true, buff: { status: 'regen', sec: 15, power: 0.015 } }),
    blood_wine: food('blood_wine', 'Rượu huyết hoa', '🥂', { heal: 15, thirst: 25, returns: 'empty_bottle', buff: { status: 'rage', sec: 300, power: 0.08 } }),
    night_essence: drug('night_essence', 'Tinh huyết dạ yến', '🦇', { ...bottle, heal: 15, buff: { status: 'rage', sec: 180, power: 0.14 } }),
    serpent_venom: drug('serpent_venom', 'Nọc bôi vũ khí', '🦂', { buff: { status: 'venom_blade', sec: 180, power: 0.12 } }),
    serpent_serum: drug('serpent_serum', 'Huyết thanh rắn', '💉', { heal: 25, cures: ['poison', 'sick', 'infected', 'curse', 'weaken'] }),
    shed_skin_draught: drug('shed_skin_draught', 'Thuốc lột xác', '🦎', { ...bottle, heal: 20, cures: ['poison', 'bleed', 'burn', 'curse', 'weaken', 'slow'], buff: { status: 'guard', sec: 180, power: 0.15 } }),
    kelp_roll: food('kelp_roll', 'Cơm cuộn tảo', '🍙', { food: 35, heal: 10, stamina: 60, spoilMin: 60, buff: { status: 'well_fed', sec: 480 } }),
    pearl_soup: food('pearl_soup', 'Súp ngọc trai', '🍛', { food: 50, heal: 28, stamina: 45, thirst: 30, spoilMin: 45, buff: { status: 'well_fed', sec: 900 } }),
    dragon_roast: food('dragon_roast', 'Thịt nướng lửa rồng', '🌶️', { food: 55, heal: 22, stamina: 50, thirst: -10, spoilMin: 90, buff: { status: 'rage', sec: 420, power: 0.09 } }),
    dragon_blood: drug('dragon_blood', 'Huyết rồng pha loãng', '🏮', { ...bottle, heal: 20, buff: { status: 'guard', sec: 240, power: 0.16 } }),
    soul_tea: food('soul_tea', 'Trà hoa linh hồn', '🍵', { thirst: 45, stamina: 40, returns: 'empty_bottle', buff: { status: 'regen', sec: 60, power: 0.006 } }),
    wake_draught: drug('wake_draught', 'Thuốc tỉnh hồn', '⚰️', { ...bottle, heal: 65, cleanse: true, cures: ['curse', 'weaken', 'slow'] }),
    pact_liquor: drug('pact_liquor', 'Rượu khế ước', '🥃', { ...bottle, thirst: -20, buff: { status: 'rage', sec: 240, power: 0.17 } }),
    dream_incense: drug('dream_incense', 'Hương mộng', '💤', { potion: true, stamina: 100, buff: { status: 'focus', sec: 240, power: 0.17 } }),
    ambrosia_nectar: drug('ambrosia_nectar', 'Nước ambrosia', '🌼', { ...bottle, heal: 60, thirst: 100, stamina: 100, buff: { status: 'regen', sec: 30, power: 0.02 } }),
    holy_oil: drug('holy_oil', 'Dầu thánh', '🔔', { ...bottle, cures: ['curse', 'weaken', 'poison', 'burn'], buff: { status: 'guard', sec: 300, power: 0.18 } }),
  };
}

const B = { empty_bottle: 1 } as const;
/** Spread at the end of RECIPES. Ids equal the item, or <item>_<material> for a second way to make a common item. */
export const FOLK_RECIPES: RecipeDef[] = [
  { id: 'country_bread', out: 'country_bread', qty: 2, cost: { potato: 3, egg: 1, water: 1 }, returns: B, level: 8, blueprint: 'folk_kingdom_1', station: 'cook_station', lv: 2 },
  { id: 'field_ration', out: 'field_ration', qty: 2, cost: { dried_meat: 2, baked_potato: 2, berries: 6, cloth: 1 }, level: 18, blueprint: 'folk_kingdom_2', station: 'cook_station', lv: 3 },
  { id: 'moon_bread', out: 'moon_bread', qty: 2, cost: { moonleaf: 1, egg: 1, berries: 6 }, level: 12, blueprint: 'folk_canopy_1', station: 'cook_station', lv: 2 },
  { id: 'moon_dew', out: 'moon_dew', qty: 1, cost: { moonleaf: 4, herb: 3, mana_crystal: 1, water: 1 }, level: 22, blueprint: 'folk_canopy_2', station: 'alchemy_lab', lv: 3 },
  { id: 'goblin_hotpot', out: 'goblin_hotpot', qty: 1, cost: { glowcap: 1, mushroom: 2, raw_meat: 2, water: 1 }, returns: B, level: 15, blueprint: 'folk_ironroot_1', station: 'cook_station', lv: 2 },
  { id: 'ward_light_glowcap', out: 'ward_light', qty: 1, cost: { glowcap: 4, herb: 2, water: 1 }, level: 18, blueprint: 'folk_ironroot_1', station: 'alchemy_lab', lv: 3 },
  { id: 'goblin_dare', out: 'goblin_dare', qty: 1, cost: { glowcap: 3, venom_sac: 1, charcoal: 2, water: 1 }, level: 22, blueprint: 'folk_ironroot_2', station: 'alchemy_lab', lv: 3 },
  { id: 'stone_ale', out: 'stone_ale', qty: 2, cost: { potato: 3, herb: 1, charcoal: 1, water: 2 }, level: 24, blueprint: 'folk_stoneforge_1', station: 'cook_station', lv: 3 },
  { id: 'mithril_whetstone', out: 'mithril_whetstone', qty: 2, cost: { mithril_ore: 3, stone: 10, sand: 6 }, level: 30, blueprint: 'folk_stoneforge_2', station: 'forge', lv: 4 },
  { id: 'prism_jelly', out: 'prism_jelly', qty: 2, cost: { slime_gel: 2, prism_shard: 1, berries: 4 }, level: 28, blueprint: 'folk_marsh_1', station: 'cook_station', lv: 3 },
  { id: 'prism_salve', out: 'prism_salve', qty: 1, cost: { prism_shard: 2, slime_gel: 3, herb: 4 }, level: 36, blueprint: 'folk_marsh_2', station: 'alchemy_lab', lv: 4 },
  { id: 'blood_wine', out: 'blood_wine', qty: 2, cost: { frost_shard: 1, berries: 10, herb: 2, water: 2 }, level: 35, blueprint: 'folk_crimson_1', station: 'cook_station', lv: 4 },
  { id: 'night_essence', out: 'night_essence', qty: 1, cost: { frost_shard: 2, troll_blood: 2, shadow_essence: 1, water_pure: 1 }, level: 44, blueprint: 'folk_crimson_2', station: 'alchemy_lab', lv: 4 },
  { id: 'serpent_venom', out: 'serpent_venom', qty: 2, cost: { serpent_scale: 2, venom_sac: 3 }, level: 44, blueprint: 'folk_serpent_1', station: 'alchemy_lab', lv: 4 },
  { id: 'serpent_serum', out: 'serpent_serum', qty: 2, cost: { serpent_scale: 1, venom_sac: 1, herb: 4, water: 1 }, returns: B, level: 44, blueprint: 'folk_serpent_1', station: 'alchemy_lab', lv: 4 },
  { id: 'ward_bog_scale', out: 'ward_bog', qty: 3, cost: { serpent_scale: 2, herb: 3, water: 2 }, level: 44, blueprint: 'folk_serpent_1', station: 'alchemy_lab', lv: 3 },
  { id: 'shed_skin_draught', out: 'shed_skin_draught', qty: 1, cost: { serpent_scale: 4, troll_blood: 1, sunstone: 1, water_pure: 1 }, level: 52, blueprint: 'folk_serpent_2', station: 'alchemy_lab', lv: 5 },
  { id: 'kelp_roll', out: 'kelp_roll', qty: 2, cost: { sea_silk: 1, fish_cooked: 2, potato: 2 }, level: 50, blueprint: 'folk_atlantis_1', station: 'cook_station', lv: 4 },
  { id: 'pearl_soup', out: 'pearl_soup', qty: 1, cost: { pearl: 1, sea_silk: 1, fish_cooked: 2, carrot: 1, water: 1 }, returns: B, level: 54, blueprint: 'folk_atlantis_1', station: 'cook_station', lv: 5 },
  { id: 'tide_mantle', out: 'tide_mantle', qty: 1, cost: { sea_silk: 14, orichalcum: 8, pearl: 8, leather: 6, relic: 2 }, level: 60, blueprint: 'folk_atlantis_2', station: 'tailor_shop', lv: 7 },
  { id: 'dragon_roast', out: 'dragon_roast', qty: 2, cost: { dragon_ore: 1, cooked_meat: 5, mushroom: 2 }, level: 62, blueprint: 'folk_dragonspine_1', station: 'cook_station', lv: 5 },
  { id: 'dragon_blood', out: 'dragon_blood', qty: 1, cost: { dragon_ore: 3, drake_scale: 2, troll_blood: 1, water_pure: 1 }, level: 68, blueprint: 'folk_dragonspine_2', station: 'alchemy_lab', lv: 5 },
  { id: 'soul_tea', out: 'soul_tea', qty: 2, cost: { soul_ash: 1, herb: 3, water: 2 }, level: 72, blueprint: 'folk_forsaken_1', station: 'cook_station', lv: 5 },
  { id: 'ward_light_soul', out: 'ward_light', qty: 3, cost: { soul_ash: 2, herb: 3, water: 2 }, level: 72, blueprint: 'folk_forsaken_1', station: 'alchemy_lab', lv: 4 },
  { id: 'wake_draught', out: 'wake_draught', qty: 1, cost: { soul_ash: 3, ectoplasm: 2, bone_dust: 4, water_pure: 1 }, level: 76, blueprint: 'folk_forsaken_2', station: 'alchemy_lab', lv: 5 },
  { id: 'pact_liquor', out: 'pact_liquor', qty: 1, cost: { hellstone: 2, berries: 10, venom_sac: 1, water_pure: 1 }, level: 78, blueprint: 'folk_abyssal_1', station: 'alchemy_lab', lv: 5 },
  { id: 'ward_ember_hell', out: 'ward_ember', qty: 3, cost: { hellstone: 2, herb: 3, water: 2 }, level: 78, blueprint: 'folk_abyssal_1', station: 'alchemy_lab', lv: 4 },
  { id: 'dream_incense', out: 'dream_incense', qty: 1, cost: { hellstone: 2, shadow_essence: 2, herb: 6, mana_crystal: 1 }, level: 82, blueprint: 'folk_abyssal_2', station: 'alchemy_lab', lv: 5 },
  { id: 'ambrosia_nectar', out: 'ambrosia_nectar', qty: 1, cost: { ambrosia: 3, herb: 4, water_pure: 1 }, level: 88, blueprint: 'folk_divine_1', station: 'alchemy_lab', lv: 5 },
  { id: 'holy_oil', out: 'holy_oil', qty: 1, cost: { ambrosia: 3, fallen_halo: 2, starshard: 1, water_pure: 1 }, level: 92, blueprint: 'folk_divine_2', station: 'alchemy_lab', lv: 5 },
];

/** Ready-made specialties a trader of the faction may carry (stock 3–6, slow restock). */
export const FOLK_GOODS: Record<FactionId, ItemId[]> = {
  kingdom: ['country_bread', 'field_ration'],
  canopy: ['moon_bread', 'moon_dew'],
  ironroot: ['goblin_hotpot', 'goblin_dare', 'ward_light'],
  stoneforge: ['stone_ale', 'mithril_whetstone'],
  marsh: ['prism_jelly', 'prism_salve', 'ward_bog'],
  crimson: ['blood_wine', 'night_essence'],
  serpent: ['serpent_venom', 'serpent_serum', 'shed_skin_draught', 'ward_bog'],
  atlantis: ['kelp_roll', 'pearl_soup', 'ward_tide'],
  dragonspine: ['dragon_roast', 'dragon_blood', 'ward_air'],
  forsaken: ['soul_tea', 'wake_draught', 'ward_light'],
  abyssal: ['pact_liquor', 'dream_incense', 'ward_ember'],
  divine: ['ambrosia_nectar', 'holy_oil', 'ward_grace'],
};
/** Base prices (coins, full stock) of the specialties: about 1.6 × the trader price of their materials. */
export const FOLK_PRICES: Record<FolkItemId, number> = {
  country_bread: 22, field_ration: 40, moon_bread: 30, moon_dew: 170, stone_ale: 26, mithril_whetstone: 110, goblin_hotpot: 45, goblin_dare: 140, prism_jelly: 55, prism_salve: 170,
  blood_wine: 60, night_essence: 260, serpent_venom: 130, serpent_serum: 90, shed_skin_draught: 480, kelp_roll: 75, pearl_soup: 220, dragon_roast: 95, dragon_blood: 480, soul_tea: 90,
  wake_draught: 480, pact_liquor: 360, dream_incense: 400, ambrosia_nectar: 600, holy_oil: 850,
};
