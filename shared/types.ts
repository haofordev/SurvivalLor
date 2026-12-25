import type { BlueprintId } from './survival';
import type { SkillId } from './class/types';
import type { Tier } from './tiers';
import type { EqItemId, EqPart, EqTier, Quality } from './equipment';
import type { PlanItemId, SmithMaterialId } from './smithing';
import type { CraftStation } from './stations';
/**
 * Core shared types.
 *
 * World units are tiles: 1 unit = 1 tile.
 * An entity on tile (x, y) covers [x, x+1) × [y, y+1); its center is (x + 0.5, y + 0.5).
 * Players and monsters have float positions (their center), in the same units.
 */

/**
 * Rocky (v3) = gravel / rocky ground around rocky home regions; walkable like grass.
 * DungeonFloor / DungeonWall (2026-12-17): only in dungeon floor maps (dungeon.ts), never in the open world.
 * A wall blocks players and monsters like water (tileBlocked); the floor is walkable.
 */
/*
 * Atlas (2026-12-18, atlas.ts): Mountain (never walkable), Shallow (fresh water you wade through, ×0.6 speed), Road and
 * Pavement (×1.1), Floor (building inside: walkable, shelter), Wall (building wall: blocks), Bridge (walkable over
 * water), BrokenBridge (blocks like water until repaired; a boat crosses), Farmland (walkable crop rows, visual). Encoded with atlas.ts terrainChar.
 */
export const Terrain = {
  Grass: 0,
  Water: 1,
  Sand: 2,
  Forest: 3,
  Rocky: 4,
  DungeonFloor: 5,
  DungeonWall: 6,
  Mountain: 7,
  Shallow: 8,
  Road: 9,
  Pavement: 10,
  Floor: 11,
  Wall: 12,
  Bridge: 13,
  BrokenBridge: 14,
  // 15 was a locked door tile (until world file v6)
  Farmland: 16,
  // Zones (rework phase 5, zones.ts): Lava (walkable, burns), ZoneGate (walkable for players with level >= the zone's
  // gate, never for monsters), Bog (swamp mud: slow ×BOG_SPEED, poisons unwarded).
  Lava: 17,
  ZoneGate: 18,
  Bog: 19,
  // Interiors (2026-12-23, interiors.ts): Building = the solid footprint of an enterable building outdoors; the Room* ones only
  // exist in room maps (RoomWall and RoomVoid block).
  Building: 20,
  RoomFloor: 21,
  RoomWall: 22,
  RoomVoid: 23,
  // Layers (2026-12-23, layers.ts). Chasm (canopy void, sky, lava rift: blocks), Platform (living wood / carved floor over a chasm), Rail
  // (goblin track, fast like Road), Seabed (swim speed), AirVent (refills breath), Current (pushes; direction = (tx + ty * 3) of its
  // region's current field, layers server), Crystal, RootWall, CarvedWall (blocking region walls), Moss, CaveFloor, Marble, Corrupt.
  Chasm: 24,
  Platform: 25,
  Rail: 26,
  Seabed: 27,
  AirVent: 28,
  Current: 29,
  Crystal: 30,
  RootWall: 31,
  CarvedWall: 32,
  Moss: 33,
  CaveFloor: 34,
  Marble: 35,
  Corrupt: 36,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

/** herb, mushroom, clay, sand (survival 2026-12-18, survival.ts): gathered by hand or any tool. */
/** iron_vein, copper_vein (atlas 2026-12-18): mountain ores, need a pickaxe. */
export type NodeKind =
  | 'tree' | 'rock' | 'bush' | 'herb' | 'mushroom' | 'clay' | 'sand' | 'iron_vein' | 'copper_vein'
  // Zone nodes (rework phase 5, zones.ts ZONES[].node).
  | 'elder_tree' | 'silver_vein' | 'bog_lotus' | 'frost_crystal' | 'sun_cactus' | 'coral' | 'obsidian_vein' | 'shadow_bloom' | 'star_crystal'
  // Layer zone nodes (2026-12-23).
  | 'moonleaf_vine' | 'glowcap_cluster' | 'mithril_vein' | 'prism_cluster' | 'venom_orchid' | 'kelp_forest' | 'orichalcum_vein' | 'sky_ore_vein' | 'soul_bloom' | 'brimstone_vein' | 'ambrosia_tree' | 'ruin_crystal';
/**
 * nest_lord = Chúa ổ: a monster nest's boss, out once the nest's guards are all dead (see NestSystem).
 * skeleton, bat, dungeon_lord (2026-12-17): dungeon monsters (dungeon.ts); dungeon_lord is the boss of every dungeon floor.
 */
export type MonsterKind =
  | 'zombie'
  | 'wolf'
  | 'brute'
  | 'guardian'
  | 'nest_lord'
  | 'skeleton'
  | 'bat'
  | 'dungeon_lord'
  // RPG overhaul (2026-12-18, classes.ts / monsters): advanced archetypes, see MonsterDef.behavior in data.ts.
  | 'corrupted_wolf'
  | 'shadow_stalker'
  | 'poison_crawler'
  | 'necromancer'
  | 'rock_golem'
  // Survival 2026-12-18: passive animal (hunting), flees from players.
  | 'deer'
  // Atlas 2026-12-18: lair objective targets (behavior 'static': never move; atlas.ts LairObjective).
  | 'lair_core'
  | 'lair_egg'
  | 'lair_totem'
  // Rework phase 6 (bestiary.ts): zone monsters, rare, zone bosses, world boss, trial wraith.
  | 'boar' | 'forest_wolf' | 'dire_wolf' | 'venom_spider' | 'forest_goblin' | 'mushroom_creature' | 'ancient_treant'
  | 'stone_golem' | 'mountain_troll' | 'crystal_spider' | 'rock_drake' | 'mountain_ogre'
  | 'poison_slime' | 'slimeling' | 'swamp_lizard' | 'undead_soldier' | 'marsh_witch' | 'giant_leech' | 'hydra'
  | 'frost_wolf' | 'ice_elemental' | 'snow_troll' | 'frost_wyvern' | 'ice_golem' | 'frozen_knight'
  | 'sand_scorpion' | 'desert_bandit' | 'sand_worm' | 'sun_elemental' | 'desert_guardian'
  | 'reef_crab' | 'drowned_sailor' | 'siren' | 'sea_serpent' | 'abyss_kraken'
  | 'fire_elemental' | 'lava_slime' | 'magma_golem' | 'infernal_hound' | 'fire_drake' | 'volcano_titan'
  | 'shadow_creature' | 'skeleton_warrior' | 'skeleton_archer' | 'dark_mage' | 'death_knight' | 'lich_king'
  | 'celestial_guardian' | 'astral_spirit' | 'divine_sentinel' | 'celestial_titan' | 'crystal_dragon'
  | 'treasure_goblin' | 'trial_wraith'
  // Layer zones and outlaws (2026-12-23, bestiaryLayers.ts). Last of each line = the zone boss.
  | 'elf_renegade' | 'canopy_stalker' | 'sap_elemental' | 'moth_queen'
  | 'goblin_bomber' | 'cave_crawler' | 'spore_brute' | 'rootgnawer'
  | 'dwarf_oathbreaker' | 'forge_construct' | 'deep_mole' | 'blind_drake'
  | 'prism_slime' | 'crystal_bat' | 'shard_golem' | 'slime_emperor'
  | 'lamia_zealot' | 'temple_cobra' | 'stone_sentinel' | 'medusa_queen'
  | 'reef_shark' | 'jelly_drifter' | 'spine_puffer' | 'reef_king_crab'
  | 'deep_raider' | 'trident_automaton' | 'abyss_eel' | 'leviathan'
  | 'drake_rider' | 'storm_harpy' | 'cloud_wyrmling' | 'storm_matriarch'
  | 'bone_colossus' | 'wailing_shade' | 'grave_hound' | 'bone_king'
  | 'blood_thrall' | 'vampire_duelist' | 'blood_bat'
  | 'imp' | 'pit_fiend' | 'hell_knight' | 'demon_king'
  | 'trial_construct' | 'light_lion' | 'gate_warden'
  | 'fallen_seraph' | 'corrupted_acolyte' | 'hollow_echo' | 'fallen_ishkara' | 'fallen_belthas' | 'fallen_morvath';

/** Resource region around a home site (v3): each house sits in one, so players lack different things and trade. */
export type BiomeId = 'forest' | 'rocky' | 'meadow';

/** Random chest kind (atlas.ts TreasureKind, 2026-12-18; before: 'common' | 'rare' | 'epic'). Low-grade loot only. */
export type TreasureTier = 'common' | 'supply' | 'cache' | 'medical' | 'food' | 'tools' | 'industrial' | 'police' | 'water';

export type BuildingType =
  | 'core'
  | 'floor_wood'
  | 'wall_wood'
  | 'door_wood'
  | 'wall_stone'
  | 'chest'
  | 'campfire'
  | 'torch'
  | 'bed'
  | 'spikes'
  | 'tower'
  // Survival structures (2026-12-18, survival.ts STRUCTURE_TYPES; campfire and bed are reused).
  | 'water_filter'
  | 'charcoal_filter'
  | 'rain_collector'
  | 'water_barrel'
  | 'boiling_pot'
  | 'purifier'
  | 'well'
  | 'food_dryer'
  | 'farm_plot'
  | 'compost_bin'
  | 'fridge'
  // Preservation and electricity (agent S, fix round 2026-12-18; shared/electric.ts).
  | 'clay_jar'
  | 'insulated_box'
  | 'generator'
  | 'solar_panel'
  | 'battery'
  // House furniture and the animal pen (interiors.ts). home_chest = the house storage (the core's slots).
  | 'home_chest' | 'table' | 'chair' | 'shelf' | 'bookshelf' | 'wardrobe' | 'rug' | 'lamp' | 'plant_pot' | 'painting' | 'fireplace' | 'weapon_rack' | 'armor_stand' | 'trophy'
  | 'animal_pen'
  // The nine crafting buildings (stations.ts, rework phase 2).
  | CraftStation;

export type ItemId =
  // Zone materials and hazard wards (rework phase 5, zones.ts).
  | 'heartwood' | 'silver_ore' | 'bog_resin' | 'frost_shard' | 'sunstone' | 'pearl' | 'obsidian' | 'void_shard' | 'starshard'
  // Layer materials, wards, diving gear (2026-12-23).
  | 'moonleaf' | 'glowcap' | 'mithril_ore' | 'prism_shard' | 'serpent_scale' | 'sea_silk' | 'orichalcum' | 'dragon_ore' | 'soul_ash' | 'hellstone' | 'ambrosia' | 'fallen_halo'
  | 'ward_tide' | 'ward_grace' | 'diving_suit' | 'tide_mantle'
  // Specialties of the civilizations (folk.ts).
  | import('./folk').FolkItemId
  | 'ward_bog' | 'ward_frost' | 'ward_sun' | 'ward_ember' | 'ward_light' | 'ward_air'
  | 'egg'
  | 'omelet'
  | 'wood'
  | 'stone'
  | 'fiber'
  | 'coin'
  // Economy round (2026-12-18): one rare currency 'relic' (💎 Di vật) replaces ancient_shard and crystal.
  | 'relic'
  | 'berries'
  | 'raw_meat'
  | 'cooked_meat'
  | 'bandage'
  | 'stone_axe'
  | 'stone_pickaxe'
  | 'arrow'
  | 'water'
  // Equipment rework 2026-12-21: every weapon and gear piece is eq_<base>_t<tier> (equipment.ts), its materials and its plans (smithing.ts; plan items exist from PLAN_MIN_TIER).
  | EqItemId
  | SmithMaterialId
  | PlanItemId
  // RPG overhaul (2026-12-18): monster materials (biome drops) and what they craft.
  | 'wolf_pelt'
  | 'venom_sac'
  | 'shadow_essence'
  | 'golem_core'
  | 'bone_dust'
  // Rework phase 6 (bestiary): monster materials.
  | 'spider_silk'
  | 'troll_blood'
  | 'drake_scale'
  | 'slime_gel'
  | 'ectoplasm'
  | 'antidote'
  | 'reforge_stone'
  // Rework phase 7 (npcSocial.ts): to confess and to promise.
  | 'bouquet'
  | 'promise_ring'
  // Evolution scrolls (Cuộn tiến hóa), one per class stage 2–4 (shared/class/index.ts STAGE_NEEDS).
  | 'evo_2'
  | 'evo_3'
  | 'evo_4'
  // Survival 2026-12-18 (survival.ts). Water.
  | 'empty_bottle'
  | 'water_dirty'
  | 'water_filtered'
  | 'water_pure'
  // Resources.
  | 'sand'
  | 'gravel'
  | 'clay'
  | 'charcoal'
  | 'cloth'
  | 'herb'
  | 'hide'
  | 'bone'
  | 'fertilizer'
  // Food.
  | 'fish_raw'
  | 'fish_cooked'
  | 'smoked_fish'
  | 'dried_meat'
  | 'mushroom'
  | 'carrot'
  | 'potato'
  | 'baked_potato'
  | 'vegetable_soup'
  | 'fish_stew'
  | 'spoiled_food'
  | 'carrot_seed'
  | 'potato_seed'
  | 'herb_seed'
  // Medicine.
  | 'herbal_medicine'
  | 'antiseptic'
  | 'medicine'
  | 'medkit'
  // Alchemy (rework phase 2): potions share POTION_CD_SEC.
  | 'potion_health'
  | 'potion_stamina'
  | 'potion_rage'
  | 'potion_guard'
  | 'potion_focus'
  | 'elixir_life'
  // Cooking station meals and drinks.
  | 'meat_skewer'
  | 'berry_juice'
  | 'herb_tea'
  | 'hunter_stew'
  | 'spicy_wrap'
  | 'feast'
  // Tools, clothing (gear part 'cloak').
  | 'fishing_rod'
  | 'tent'
  | 'warm_cloak'
  | 'raincoat'
  | 'winter_coat'
  // Blueprint items (survival.ts blueprintItem): one per BlueprintId.
  | `bp_${BlueprintId}`
  // Skill progression 2026-12-18 (scrolls.ts): skill fragments and one Skill Scroll per skill (sk_<SkillId>).
  | 'skill_fragment'
  | `sk_${SkillId}`
  // Atlas 2026-12-18 (atlas.ts): ores, salvage, iron tools, the boat, the lab key card, old maps.
  | 'iron_ore'
  | 'copper_ore'
  | 'scrap_metal'
  | 'iron_axe'
  | 'iron_pickaxe'
  | 'boat'
  | 'lab_keycard'
  | 'old_map'
  // Electricity (agent S, fix round 2026-12-18; shared/electric.ts): parts found in city / industrial chests.
  | 'copper_wire'
  | 'electronic_parts'
  | 'fuel_can';

/** Worn equipment slot and gear tier: aliases of the equipment rework's types (equipment.ts EQ_PARTS, EQ_TIERS). */
export type GearPart = EqPart;
export type GearTier = EqTier;

export type TalentId =
  | 'lumberjack'
  | 'miner'
  | 'forager'
  | 'strength'
  | 'agility'
  | 'toughness'
  | 'vitality'
  | 'iron_stomach'
  | 'endurance'
  | 'regeneration'
  | 'carpenter'
  | 'architect'
  | 'engineer'
  // Round B of the F → SSS progression (2026-12-18), progression.ts TALENTS (branch in brackets).
  // [combat]
  | 'crit_eye'
  | 'bloodlust'
  | 'boss_slayer'
  // [gather]
  | 'fisher'
  | 'digger'
  | 'lucky_gather'
  // [loot]
  | 'treasure_sense'
  | 'scavenger'
  | 'coin_finder'
  | 'scroll_seeker'
  // [survival]
  | 'camel'
  | 'night_owl'
  | 'cold_blood'
  | 'immune'
  // [craft]
  | 'thrifty'
  | 'smith'
  | 'artisan'
  | 'cook'
  // [explore]
  | 'swift'
  | 'quick_hands'
  | 'waterproof'
  | 'scholar'
  // [farm]
  | 'green_thumb'
  | 'harvester'
  | 'seed_saver'
  | 'irrigator'
  // [trade]
  | 'bargainer'
  | 'merchant'
  | 'stall_keeper';

/** Owned talents and their tier (progression.ts); missing = not owned. */
export type TalentTiers = Partial<Record<TalentId, Tier>>;

export type ChatChannel = 'all' | 'trade' | 'town' | 'party';

export interface Slot {
  item: ItemId;
  qty: number;
  /** Upgrade level of a tool / weapon / gear piece (nâng cấp, 1..ITEM_MAX_LEVEL; see shop.ts). Missing = 0 = not upgraded. */
  lvl?: number;
  /**
   * Rarity of a weapon / gear piece (rarity.ts): 0 common … 5 mythic. Missing = 0. Multiplies the base damage / atk / def
   * (RARITIES[r].mult). Rolled by the server when the item is made (craft, drop, treasure); kept by trade, storage, save.
   */
  rar?: Rarity;
  /** Random secondary stats of a weapon / gear piece (rarity.ts). Missing = none. */
  aff?: Affix[];
  /** Quality of an equipment piece (equipment.ts QUALITIES, 0 Kém … 4 Kiệt tác). Missing = 1 (Bình thường). */
  q?: Quality;
  /** Durability left of equipment and tools (eqslot.ts slotMaxDur). Missing = full; 0 = broken: unusable, never destroyed. */
  dur?: number;
  /**
   * Freshness of a perishable stack (agent S, fix round 2026-12-18; shared/freshness.ts): active-world seconds left
   * before the whole stack turns into spoiled_food. Missing on a perishable = full (freshMax). Merging two stacks keeps
   * the LOWER value (older wins).
   */
  fresh?: number;
}

/** Item rarity (rarity.ts): 0 Thường, 1 Tốt, 2 Hiếm, 3 Sử thi, 4 Huyền thoại, 5 Thần thoại. */
export type Rarity = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * A secondary stat on an item (rarity.ts AFFIXES): an attribute (str…end, points), or crit (% chance), critDmg (% crit
 * damage), pen (armor penetration points), heal (% healing), atk (gear attack points), def (defense points).
 */
export type AffixId = 'str' | 'agi' | 'vit' | 'int' | 'end' | 'crit' | 'critDmg' | 'pen' | 'heal' | 'atk' | 'def';
export interface Affix {
  id: AffixId;
  v: number;
}

/** Classes, skills and minion kinds are data (shared/class/): plain string ids. */
export type { ClassId, SkillId } from './class/types';

/** The five attributes (chỉ số, classes.ts). */
export type AttrId = 'str' | 'agi' | 'vit' | 'int' | 'end';
export type Attrs = Record<AttrId, number>;

/** Character appearance, chosen with the class (classes.ts LOOK_*). Indices into the palettes there. */
export interface Look {
  /** m = nam, f = nữ. */
  body: 'm' | 'f';
  skin: number;
  hair: number;
  hairColor: number;
  /** Missing = human (races.ts). */
  race?: import('./races').RaceId;
  /** Since 2026-12-25, all optional (missing = 0): indices into LOOK_EYES, LOOK_FACES, LOOK_MARKS, LOOK_BEARDS (appearance.ts). */
  eyes?: number;
  face?: number;
  mark?: number;
  beard?: number;
  /** Indices into the options of the race's own features (RACE_FEATURES). */
  feat?: number;
  pat?: number;
}

/** Status effects (status.ts) on players and monsters. */
export type StatusId =
  | 'poison'
  | 'bleed'
  | 'burn'
  | 'stun'
  | 'slow'
  | 'root'
  | 'regen'
  | 'marked'
  | 'taunted'
  | 'guard'
  | 'iron'
  | 'rage'
  | 'counter'
  | 'spirit'
  | 'evade'
  | 'focus'
  // Survival 2026-12-18 (survival.ts): illness and buffs on players.
  | 'sick'
  | 'infected'
  | 'clean'
  | 'well_fed'
  // Round B classes (2026-12-18): gatherer's Đào sâu (gather power × (1 + power)), assassin's Tẩm độc (melee hits
  // poison the target: dot power × the hit), elementalist's Lá chắn nguyên tố / night warden's Canh đêm are guard / rage.
  | 'gather_boost'
  | 'venom_blade'
  // Class rework (phase 3): see status.ts.
  | 'freeze'
  | 'weaken'
  | 'curse'
  | 'stealth'
  | 'haste';

/** Monster tier (data.ts MONSTER_TIERS): normal is the default (missing); bosses are bosses by kind. */
export type MonsterTier = 'elite' | 'champion';

/** Extra modifier of an elite / champion monster (data.ts MONSTER_MODS). */
export type MonsterMod = 'swift' | 'armored' | 'vampiric' | 'venomous' | 'frenzied' | 'regenerating';

/** Worn gear (trang bị): one slot per part, qty 1; missing part = nothing worn there. */
export type Equipment = Partial<Record<EqPart, Slot>>;

export type Inventory = (Slot | null)[];

export type Cost = Partial<Record<ItemId, number>>;
