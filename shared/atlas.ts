/**
 * Atlas: the big world (2026-12-18, "World Map Expansion & Monster Lair Rework"). The user chose: do everything in
 * one round, a CLEAN reset (like the Reset button: only accounts and nicknames stay), and map discovery that is
 * per player plus shared with the player's town.
 *
 * WORLD
 * - MAP_W × MAP_H = 384 × 384 (constants.ts), generated from the seed (server mapgen.ts). Regions (REGIONS) are laid
 *   out as real geography, not noise blobs: a mountain range (Terrain.Mountain, never walkable) with passes, two or
 *   more rivers (deep Water in the middle, Shallow along the banks and at fords) crossing several regions to lakes or
 *   the sea, bridges (Terrain.Bridge; some start broken: Terrain.BrokenBridge, repaired by players, BRIDGE_REPAIR_COST),
 *   roads (Road; Pavement in the city) linking the city, towns, villages and camps, a big ruined city with districts,
 *   towns, villages, survivor camps, caves, a mine, a factory, a hospital, a water plant, a research lab (locked by
 *   a key card, SiteBuilding.key), farms, cabins, a radio tower and an island in a lake (boat only).
 * - Buildings are real: Wall tiles (block everything) around Floor tiles (walkable, indoors = shelter), with door
 *   gaps. Each building has a purpose (PURPOSES) that decides the supply caches inside it.
 * - The edge is sea (isSeaWater). Home sites (houses) keep the v3 rules (HOME_MIN_DISTANCE apart, a resource biome
 *   each) and sit in forest / mountain foothills / grassland / riverlands, never in the city.
 * - Terrain travels as one char per tile (terrainChar / charTerrain), regions as one char per REGION_CELL² cell.
 *
 * MOVEMENT (collision.ts, used by client prediction, server validation and monsters)
 * - Blocks: Water and BrokenBridge (unless the mover has a boat), Mountain, Wall, Building, DungeonWall.
 * - Speed × terrainSpeed: Shallow 0.6, Road / Pavement / Bridge 1.1, Water by boat 0.8, else 1.
 * - Monsters never use boats; they are slowed by Shallow too.
 * - Shallow is fresh water for drinking, scooping, fishing (like a lake shore). Floor tiles are shelter (no rain
 *   wetness, SHELTER_WARMTH °C felt).
 *
 * LOCATIONS (MapLocation, ids "L<n>")
 * - Every settlement / site is a location with a kind, region, danger 0..5 and a short description. `hidden` ones are
 *   never sent before discovery. Non-hidden ones (the city, towns, villages, big landmarks) are known to everyone from
 *   the start (survivors knew the old world), but their terrain is still under the fog until explored.
 * - Discovery: a player whose position comes within location.r + DISCOVER_MARGIN tiles of its center discovers it
 *   (S2C locationFound, toast "📍 …"), as do NPC scouts, quest rewards and an Old map item. Known locations are
 *   saved per player; town members see each other's (union).
 *
 * MAP FOG (explored cells)
 * - The world is cut in EXPLORE_CELL × EXPLORE_CELL tile cells (48 × 48). A cell becomes explored for a player when
 *   its center is within EXPLORE_RADIUS tiles of the player (checked about once a second). Saved per player as a
 *   bitset (encodeBits); welcome.explored = own ∪ town members'; S2C explore sends new cells (own or a town mate's).
 *
 * MONSTER LAIRS (LairState, ids "lr<n>"), replacing the old nests (no more overworld guards, no daily respawn)
 * - A lair is a permanent place with an entrance tile in the world, inside a location (a cave mouth, a factory door,
 *   a hospital basement stair, a mine shaft, a sewer grate, a ruin, a nest pit, a subway stair), LAIR_COUNT of them,
 *   danger 1..5 (rises with distance from home sites and in the city / mountains). At least LAIR_NEAR_HOME within
 *   LAIR_HOME_RANGE of every home site, never closer than LAIR_HOME_MIN.
 * - E at the entrance (INTERACT_RANGE) enters (C2S lairEnter): a separate map (like a dungeon floor, LAIR_MAP_SIZE,
 *   laid out by theme), shared by everyone inside. It holds guards (lairGuards), the objective targets (objective:
 *   'core' one lair_core, 'eggs' LAIR_EGGS lair_egg, 'totems' LAIR_TOTEMS lair_totem; 'boss' none) and, from danger
 *   LAIR_BOSS_DANGER, a boss (nest_lord, "Chúa ổ") guarding the objective. Monsters: lairPower(danger) × the usual
 *   day scaling. The lair is CLEARED when every objective target and the boss are dead (guards need not all die).
 * - While active: if nobody is inside for LAIR_RESET_EMPTY_SEC the instance is dropped (everything back next time).
 * - Clearing is atomic and happens once: status 'cleared' (saved), banner to everyone inside, system chat to all, its
 *   instance stops spawning, everyone inside is sent out to the entrance after LAIR_EXIT_DELAY_SEC. A reward chest
 *   stands at the entrance for good, and a permanent dungeon gate (Landmark kind 'dungeon', permanent: true, id
 *   "dg_<lairId>") opens next to it. The lair never becomes active again; E at a cleared entrance enters the dungeon.
 * - Reward (lairReward): each ELIGIBLE player claims their own share once (C2S lairClaim at the entrance), any time
 *   later, even after a restart. Eligible = dealt ≥ LAIR_REWARD_MIN_SHARE of all damage done to the objective targets
 *   and the boss, or was inside at the moment of clearing and hit anything in that instance. Claims are saved.
 * - Theme-specific extras: LAIR_THEMES.extra. The hospital-basement lair of the story always gives a lab_keycard.
 * - Dungeons of a lair: dungeon power rank = danger − 1 (nestPower(rank)), day = the current day when entering.
 *   The deepest floor reached per dungeon is saved. Floors are generated fresh for each instance.
 *
 * RANDOM CHESTS (TREASURES, server treasures.ts), now the LOW-grade source only
 * - Kinds 'common' (wild, forest clearings, roadside), 'supply' (camps, cabins, farms, riverbanks), 'cache' (ruined
 *   houses, storage) plus building caches by purpose: 'medical', 'food', 'tools', 'industrial', 'police', 'water'.
 *   They stand at spots chosen by mapgen (never deep water, cliffs, inside walls, inside lairs); after one is opened a
 *   new one of the same kind appears after TREASURE_RESPAWN_SEC at a RANDOM free spot of that kind's pool (no camping).
 * - Loot is capped: skill / evolution scrolls at most RANDOM_CHEST_MAX_TIER (D), blueprints tier 1 only, gear rarity at
 *   most RANDOM_CHEST_MAX_RARITY, never relics, guardian swords or key items.
 *
 * NPCs (NpcState, ids "np<n>") in friendly settlements and camps. Static (stand at a spot, may turn). E within
 * NPC_TALK_RANGE: C2S npcTalk → S2C npcDialog (lines, quests to accept / turn in, services). Roles:
 * trader (opens the shop), quest (gives quests), medic (heal + cure for MEDIC_COST_PER_LEVEL × level coins),
 * smith (item / gear upgrades allowed while standing near him, like at a workbench), scout (reveals one undiscovered
 * hidden location for SCOUT_REVEAL_COST coins), radio (story quests, lore), elder (lore + quests).
 *
 * SIDE QUESTS (QuestDef, ids "q<n>"): generated with the world from templates bound to real places (clear the lair
 * near this town, bring 20 iron ore, visit the radio tower, repair the bridge, read the note in the hospital, kill 10
 * zombies in the city). Saved in world.json. A player has at most QUEST_MAX_ACTIVE active; progress counts after
 * accepting; 'bring' takes the items when turned in; every quest is turned in at its giver (C2S questTurnIn).
 * Story quests (story: true) form the radio chain: radio tower → hospital lair (key card) → research lab → truth.
 *
 * LORE NOTES (NoteState, ids "nt<n>"): papers lying in buildings and camps. Within NOTE_SEE_RANGE they appear in
 * snapshots; E reads (C2S noteRead → S2C lore); read ones are saved (SelfState.lore) and shown in the journal (N).
 *
 * PERFORMANCE: resource nodes are streamed by NODE_CHUNK × NODE_CHUNK chunks: welcome carries only the chunks within
 * NODE_STREAM_RADIUS chunks of the player; S2C nodeChunks adds chunks as the player moves (the server remembers which
 * chunks each session has; `node` / `nodeGone` events go only to sessions that have the chunk).
 */
import type { BiomeId, ItemId, MonsterKind, Rarity, Terrain } from './types';
import type { Tier, TierWeights } from './tiers';
import type { BlueprintId } from './survival';

// ---------------------------------------------------------------- Terrain encoding

/** One char per Terrain value (welcome.terrain, terrainPatch). */
export const TERRAIN_CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEF';
export function terrainChar(t: Terrain): string {
  return TERRAIN_CHARS[t] ?? '0';
}
export function charTerrain(c: string): Terrain {
  const i = TERRAIN_CHARS.indexOf(c);
  return (i < 0 ? 0 : i) as Terrain;
}

/** Movement speed multiplier of a tile (collision.ts terrainSpeed applies it; boat: the mover is on water by boat). */
export const TERRAIN_SPEED = { shallow: 0.6, road: 1.1, boat: 0.8 } as const;
// ---------------------------------------------------------------- Regions

export type RegionId = 'forest' | 'mountain' | 'riverlands' | 'grassland' | 'city' | 'wild';
export const REGION_ORDER: RegionId[] = ['forest', 'mountain', 'riverlands', 'grassland', 'city', 'wild'];
export interface RegionDef {
  id: RegionId;
  name: string;
  icon: string;
  /** Map color (map UI). */
  color: string;
  /** Resource density rules borrowed from a home biome (BIOMES) outside home areas; null = wilderness mix. */
  biome: BiomeId | null;
  /** Base danger of lairs placed here (danger = clamp(base + distance factor)). */
  danger: number;
  desc: string;
}
export const REGIONS: Record<RegionId, RegionDef> = {
  forest: { id: 'forest', name: 'Rừng rậm', icon: '🌲', color: '#3c6b2c', biome: 'forest', danger: 1, desc: 'Gỗ, thảo dược, nấm, thú săn. Cabin bỏ hoang và hang ẩn.' },
  mountain: { id: 'mountain', name: 'Núi đá', icon: '⛰️', color: '#7e7465', biome: 'rocky', danger: 3, desc: 'Đá, quặng sắt, quặng đồng. Đèo hẹp, hang núi, mỏ bỏ hoang, quái mạnh.' },
  riverlands: { id: 'riverlands', name: 'Vùng sông nước', icon: '🏞️', color: '#4f8fb0', biome: 'meadow', danger: 1, desc: 'Sông, hồ, chỗ lội, cầu. Câu cá, lấy nước, trại ven sông, nhà máy nước.' },
  grassland: { id: 'grassland', name: 'Đồng cỏ', icon: '🌾', color: '#8fae55', biome: 'meadow', danger: 1, desc: 'Ruộng, trang trại, làng nhỏ, trại người sống sót.' },
  city: { id: 'city', name: 'Thành phố hoang', icon: '🏙️', color: '#6d6a72', biome: null, danger: 4, desc: 'Bệnh viện, siêu thị, đồn cảnh sát, nhà máy, cống ngầm. Nguy hiểm và giàu có.' },
  wild: { id: 'wild', name: 'Hoang dã', icon: '🗺️', color: '#5e7a45', biome: null, danger: 2, desc: 'Vùng giáp ranh hỗn hợp.' },
};
/** Region grid and explore grid cell size, tiles. MAP_W / REGION_CELL cells per row. */
export const REGION_CELL = 8;
/** welcome.regions: one char per cell, row-major, char = index in REGION_ORDER as a digit. */
export function regionAt(regions: string, cellsW: number, tx: number, ty: number): RegionId {
  const i = Math.floor(ty / REGION_CELL) * cellsW + Math.floor(tx / REGION_CELL);
  return REGION_ORDER[Number(regions[i] ?? 5)] ?? 'wild';
}

// ---------------------------------------------------------------- Locations

export type LocationKind =
  | 'capital' // city of a civilization (cities.ts)
  | 'shrine'
  | 'city'
  | 'district'
  | 'town'
  | 'village'
  | 'camp'
  | 'cave'
  | 'mine'
  | 'factory'
  | 'hospital'
  | 'lab'
  | 'water_plant'
  | 'farm'
  | 'cabin'
  | 'radio_tower'
  | 'ruin'
  | 'bridge'
  | 'pass'
  | 'island'
  // Rework phase 5 (zones.ts): one waystone, one outpost (friendly settlement: guards, trader, healer, quest giver) and
  // one regional boss arena per non-start zone (the start zone gets a waystone too); docks on the coast and the islands;
  // gates on zone borders (one location per gate opening, hidden: false).
  | 'waystone'
  | 'outpost'
  | 'zone_boss'
  | 'dock'
  | 'zone_gate';
export const LOCATION_KINDS: Record<LocationKind, { name: string; icon: string; /** Map label priority: higher shows at lower zoom. */ rank: number }> = {
  city: { name: 'Thành phố', icon: '🏙️', rank: 5 },
  district: { name: 'Quận', icon: '🏢', rank: 3 },
  town: { name: 'Thị trấn', icon: '🏘️', rank: 4 },
  village: { name: 'Làng', icon: '🏡', rank: 3 },
  camp: { name: 'Trại', icon: '⛺', rank: 2 },
  cave: { name: 'Hang', icon: '🕳️', rank: 2 },
  mine: { name: 'Mỏ', icon: '⛏️', rank: 2 },
  factory: { name: 'Nhà máy', icon: '🏭', rank: 3 },
  hospital: { name: 'Bệnh viện', icon: '🏥', rank: 3 },
  lab: { name: 'Phòng thí nghiệm', icon: '🧪', rank: 3 },
  water_plant: { name: 'Nhà máy nước', icon: '🚰', rank: 2 },
  farm: { name: 'Trang trại', icon: '🚜', rank: 2 },
  cabin: { name: 'Cabin', icon: '🏚️', rank: 1 },
  radio_tower: { name: 'Trạm phát sóng', icon: '📡', rank: 3 },
  ruin: { name: 'Phế tích', icon: '🏛️', rank: 2 },
  bridge: { name: 'Cầu', icon: '🌉', rank: 1 },
  pass: { name: 'Đèo', icon: '🏔️', rank: 2 },
  island: { name: 'Đảo', icon: '🏝️', rank: 2 },
  waystone: { name: 'Cột dịch chuyển', icon: '🗿', rank: 4 },
  outpost: { name: 'Tiền đồn', icon: '🏕️', rank: 4 },
  zone_boss: { name: 'Hang chúa vùng', icon: '👑', rank: 3 },
  dock: { name: 'Bến thuyền', icon: '⚓', rank: 3 },
  zone_gate: { name: 'Cổng vùng', icon: '⛩️', rank: 3 },
  capital: { name: 'Kinh thành', icon: '🏰', rank: 5 },
  shrine: { name: 'Miếu thờ', icon: '🛐', rank: 2 },
};

/** A known place (sent only once known to the player or their town). */
export interface MapLocation {
  id: string;
  kind: LocationKind;
  name: string;
  region: RegionId;
  /** Center tile and radius (tiles). */
  x: number;
  y: number;
  r: number;
  /** 0 = safe (friendly settlement) … 5 = deadly. */
  danger: number;
  /** Not known before discovery (never sent before). */
  hidden: boolean;
  /** Has friendly NPCs. */
  friendly?: boolean;
  /** Hostile / infested (lair inside or many monsters). */
  hostile?: boolean;
  /** Lair ids inside / at this place. */
  lairs?: string[];
  /** Parent location (a district of the city). */
  parent?: string;
  /** Civilization that holds it (factions.ts). */
  faction?: import('./factions').FactionId;
  /** Template of a civilization's city or village (cities.ts CITIES): the client derives its street furniture and districts. */
  city?: string;
  /** One or two sentences of flavor (map info panel). */
  desc: string;
  /** Known resources, display names (map info panel): e.g. ['Gỗ', 'Quặng sắt']. */
  resources?: string[];
}
/** A player discovers a location coming within r + this many tiles of its center. */
export const DISCOVER_MARGIN = 6;

/** Purpose of a building (its supply caches). */
export type BuildingPurpose =
  // Cities of the civilizations (2026-12-23, cities.ts).
  | 'market' | 'guild' | 'palace' | 'townhall' | 'barracks' | 'training' | 'storage' | 'inn' | 'temple' | 'library' | 'arena' | 'theatre' | 'alchemist' | 'forge_hall'
  | 'apartment'
  | 'house'
  | 'hospital'
  | 'clinic'
  | 'supermarket'
  | 'shop'
  | 'school'
  | 'police'
  | 'factory'
  | 'warehouse'
  | 'workshop'
  | 'mall'
  | 'power_station'
  | 'water_plant'
  | 'farmhouse'
  | 'barn'
  | 'cabin'
  | 'lab'
  | 'community'
  | 'tent';
export const PURPOSES: Record<BuildingPurpose, { name: string; caches: TreasureKind[] }> = {
  apartment: { name: 'Chung cư', caches: ['cache', 'food'] },
  house: { name: 'Nhà dân', caches: ['cache'] },
  hospital: { name: 'Bệnh viện', caches: ['medical'] },
  clinic: { name: 'Trạm xá', caches: ['medical'] },
  supermarket: { name: 'Siêu thị', caches: ['food'] },
  shop: { name: 'Cửa hàng', caches: ['food', 'cache'] },
  school: { name: 'Trường học', caches: ['cache'] },
  police: { name: 'Đồn cảnh sát', caches: ['police'] },
  factory: { name: 'Nhà máy', caches: ['industrial'] },
  warehouse: { name: 'Nhà kho', caches: ['industrial', 'food'] },
  workshop: { name: 'Xưởng', caches: ['tools'] },
  mall: { name: 'Trung tâm thương mại', caches: ['food', 'cache'] },
  power_station: { name: 'Trạm điện', caches: ['industrial'] },
  water_plant: { name: 'Nhà máy nước', caches: ['water'] },
  farmhouse: { name: 'Nhà trang trại', caches: ['food', 'supply'] },
  barn: { name: 'Nhà kho nông trại', caches: ['supply'] },
  cabin: { name: 'Cabin', caches: ['supply'] },
  lab: { name: 'Phòng thí nghiệm', caches: ['medical', 'industrial'] },
  community: { name: 'Nhà văn hóa', caches: ['supply'] },
  tent: { name: 'Lều', caches: ['supply'] },
  market: { name: 'Khu chợ', caches: ['food', 'supply'] },
  guild: { name: 'Hội quán', caches: ['cache'] },
  palace: { name: 'Cung điện', caches: ['cache'] },
  townhall: { name: 'Tòa thị chính', caches: ['cache'] },
  barracks: { name: 'Doanh trại', caches: ['tools'] },
  training: { name: 'Võ đường', caches: ['tools'] },
  storage: { name: 'Kho hàng', caches: ['supply', 'tools'] },
  inn: { name: 'Quán trọ', caches: ['food'] },
  temple: { name: 'Đền thờ', caches: ['medical'] },
  library: { name: 'Thư viện', caches: ['cache'] },
  arena: { name: 'Đấu trường', caches: ['supply'] },
  theatre: { name: 'Nhà hát', caches: ['cache'] },
  alchemist: { name: 'Tiệm giả kim', caches: ['medical'] },
  forge_hall: { name: 'Sảnh rèn', caches: ['tools'] },
};

// ---------------------------------------------------------------- Random chests (low grade)

/** TreasureTier in types.ts = TreasureKind. */
export type TreasureKind = 'common' | 'supply' | 'cache' | 'medical' | 'food' | 'tools' | 'industrial' | 'police' | 'water';
/** Highest skill / evolution scroll tier a random chest may give. */
export const RANDOM_CHEST_MAX_TIER: Tier = 'D';
/** Highest gear rarity a random chest may give. */
export const RANDOM_CHEST_MAX_RARITY: Rarity = 2; // Hiếm (blue)
/** Never in a random chest. */
export const RANDOM_CHEST_BANNED: ItemId[] = ['relic', 'lab_keycard'];

// ---------------------------------------------------------------- Lairs

export type LairTheme = 'cave' | 'mine' | 'factory' | 'hospital' | 'sewer' | 'ruin' | 'nest' | 'subway';
export type LairObjective = 'boss' | 'core' | 'eggs' | 'totems';
export type LairStatus = 'active' | 'cleared';
export const LAIR_THEMES: Record<
  LairTheme,
  {
    /** Lair name pattern ({loc} = location name). */
    name: string;
    /** Dungeon name after clearing. */
    dungeon: string;
    icon: string;
    /** Clearing flavor (banner sub-line). */
    reveal: string;
    /** Monster mix inside (weights). */
    guards: Partial<Record<MonsterKind, number>>;
    /** Objectives this theme rolls among. */
    objectives: LairObjective[];
    /** Extra reward items of the theme (each claim). */
    extra: { item: ItemId; min: number; max: number; chance?: number }[];
    /** Where mapgen may put it. */
    in: LocationKind[];
  }
> = {
  cave: {
    name: 'Hang {loc}', dungeon: 'Hầm cổ dưới hang', icon: '🕳️', reveal: 'Sâu trong hang lộ ra một đường hầm cổ.',
    guards: { wolf: 3, corrupted_wolf: 2, bat: 2, poison_crawler: 1 }, objectives: ['eggs', 'boss'],
    extra: [{ item: 'wolf_pelt', min: 1, max: 3 }, { item: 'venom_sac', min: 1, max: 2, chance: 0.5 }], in: ['cave'],
  },
  mine: {
    name: 'Mỏ {loc}', dungeon: 'Đường hầm mỏ sâu', icon: '⛏️', reveal: 'Dưới đáy mỏ là những đường hầm chưa ai khai thác.',
    guards: { rock_golem: 2, skeleton: 3, bat: 1 }, objectives: ['core', 'totems'],
    extra: [{ item: 'iron_ore', min: 8, max: 16 }, { item: 'copper_ore', min: 6, max: 12 }, { item: 'golem_core', min: 1, max: 1, chance: 0.5 }], in: ['mine', 'cave'],
  },
  factory: {
    name: 'Nhà máy {loc}', dungeon: 'Phòng thí nghiệm ngầm', icon: '🏭', reveal: 'Sau bức tường nhà máy là một phòng thí nghiệm bị niêm phong.',
    guards: { zombie: 3, brute: 1, necromancer: 1 }, objectives: ['core', 'boss'],
    extra: [{ item: 'scrap_metal', min: 6, max: 14 }, { item: 'iron_ore', min: 4, max: 8 }, { item: 'electronic_parts', min: 2, max: 4 }], in: ['factory', 'district'],
  },
  hospital: {
    name: 'Tầng hầm {loc}', dungeon: 'Khu cách ly ngầm', icon: '🏥', reveal: 'Cầu thang dưới tầng hầm dẫn xuống khu cách ly.',
    guards: { zombie: 4, necromancer: 1, poison_crawler: 1 }, objectives: ['eggs', 'core'],
    extra: [{ item: 'medicine', min: 1, max: 2 }, { item: 'antiseptic', min: 1, max: 3 }, { item: 'bandage', min: 3, max: 6 }], in: ['hospital', 'district'],
  },
  sewer: {
    name: 'Cống ngầm {loc}', dungeon: 'Mê cung cống ngầm', icon: '🕸️', reveal: 'Nắp cống vỡ, lộ ra mê cung dưới lòng thành phố.',
    guards: { poison_crawler: 3, zombie: 2, shadow_stalker: 1 }, objectives: ['eggs', 'totems'],
    extra: [{ item: 'venom_sac', min: 2, max: 4 }, { item: 'scrap_metal', min: 3, max: 6 }], in: ['district', 'town'],
  },
  ruin: {
    name: 'Phế tích {loc}', dungeon: 'Đền cổ dưới phế tích', icon: '🏛️', reveal: 'Phế tích sụp xuống, lộ ra lối vào một ngôi đền cổ.',
    guards: { skeleton: 3, necromancer: 1, shadow_stalker: 1 }, objectives: ['totems', 'boss'],
    extra: [{ item: 'bone_dust', min: 2, max: 5 }, { item: 'shadow_essence', min: 1, max: 2, chance: 0.6 }], in: ['ruin', 'village'],
  },
  nest: {
    name: 'Ổ quái {loc}', dungeon: 'Đường hầm dưới ổ', icon: '🕳️', reveal: 'Ổ quái bị phá, lộ ra một đường hầm sâu.',
    guards: { zombie: 3, wolf: 2, corrupted_wolf: 1 }, objectives: ['core', 'eggs', 'boss'],
    extra: [{ item: 'wolf_pelt', min: 1, max: 2 }, { item: 'bone', min: 2, max: 4 }], in: ['camp', 'village', 'farm', 'ruin', 'cave'],
  },
  subway: {
    name: 'Ga tàu điện {loc}', dungeon: 'Đường tàu điện ngầm', icon: '🚇', reveal: 'Cửa ga mở ra đường tàu điện ngầm tối om.',
    guards: { zombie: 3, brute: 1, shadow_stalker: 1 }, objectives: ['core', 'boss'],
    extra: [{ item: 'scrap_metal', min: 4, max: 10 }, { item: 'cloth', min: 4, max: 8 }], in: ['district'],
  },
};

/** World lair as the client sees it (sent once its location / itself is known to the player or their town). */
export interface LairState {
  id: string;
  /** Location it belongs to. */
  loc: string;
  name: string;
  theme: LairTheme;
  /** Entrance tile in the open world. */
  x: number;
  y: number;
  danger: number;
  objective: LairObjective;
  status: LairStatus;
  /** Not on the map before discovery. */
  hidden: boolean;
  /** Dungeon gate landmark id once cleared ("dg_<lairId>"); null while active. */
  dungeon: string | null;
  /** Dungeon display name once cleared. */
  dungeonName?: string;
  /** Players inside the lair instance right now. */
  inside: number;
  /** Active and someone is inside: objective targets + boss still alive. */
  left?: number;
  total?: number;
  /** Per receiving player: has an unclaimed reward here. */
  claimable?: boolean;
  /** Per receiving player: already claimed. */
  claimed?: boolean;
}

export const LAIR_COUNT = 28;
/** Every home site gets at least this many lairs within LAIR_HOME_RANGE (where room allows). */
export const LAIR_NEAR_HOME = 2;
export const LAIR_HOME_RANGE = 45;
export const LAIR_HOME_MIN = 24;
export const LAIR_MAP_SIZE = 40;
export const LAIR_RESET_EMPTY_SEC = 600;
export const LAIR_EXIT_DELAY_SEC = 20;
export const LAIR_BOSS_DANGER = 2;
export const LAIR_EGGS = 4;
export const LAIR_TOTEMS = 3;
export const LAIR_REWARD_MIN_SHARE = 0.05;
/** Guards inside a lair. */
export function lairGuards(danger: number): number {
  return 6 + 2 * danger;
}
/** HP and damage multiplier of a lair's monsters (on top of the day scaling of night monsters). */
export function lairPower(danger: number): number {
  return 1 + 0.6 * (Math.max(1, danger) - 1);
}
/** Dungeon power rank of a cleared lair's dungeon (dungeon.ts nestPower(rank)). */
export function lairDungeonRank(danger: number): number {
  return Math.max(0, danger - 1);
}
/** The reward of one eligible player's claim (server adds LAIR_THEMES.extra and the drop tables). */
export function lairReward(danger: number): {
  coins: number;
  xp: number;
  essence: number;
  /** Relics (💎 Di vật, economy round 2026-12-18: replaces shards + crystals). */
  relics: number;
  scrollChance: number;
  scrollTiers: TierWeights;
  evoScrollChance: number;
  blueprintChance: number;
  blueprintTiers: (1 | 2 | 3)[];
  gearChance: number;
} {
  const d = Math.max(1, Math.min(5, danger));
  return {
    coins: 30 + 30 * d,
    xp: 120 + 100 * d,
    essence: 1 + d,
    relics: d + (d >= 3 ? d - 2 : 0),
    scrollChance: 0.4 + 0.1 * d,
    scrollTiers: d <= 2 ? { D: 50, C: 40, B: 10 } : d <= 4 ? { C: 45, B: 40, A: 15 } : { B: 50, A: 45, S: 5 },
    evoScrollChance: 0.05 + 0.03 * d,
    blueprintChance: 0.35 + 0.1 * d,
    blueprintTiers: d <= 2 ? [2] : [2, 3],
    gearChance: 0.3 + 0.12 * d,
  };
}

// ---------------------------------------------------------------- Bridges, boat, keys

export interface BridgeState {
  id: string;
  name: string;
  /** Center tile. */
  x: number;
  y: number;
  broken: boolean;
}
export const BRIDGE_REPAIR_COST: Partial<Record<ItemId, number>> = { wood: 60, stone: 30, iron_ore: 8 };
export const BRIDGE_REPAIR_XP = 80;
/** E / C2S bridgeRepair within this many tiles of any tile of the bridge. */
export const BRIDGE_REPAIR_RANGE = 2.5;
/** Boat (Thuyền gỗ, item 'boat'): in the bag, deep water and broken bridges become walkable (TERRAIN_SPEED.boat). */
export const BOAT_ITEM: ItemId = 'boat';

// ---------------------------------------------------------------- NPCs, quests, lore

export type NpcRole = 'trader' | 'quest' | 'medic' | 'smith' | 'scout' | 'radio' | 'elder' | 'guard' | 'hunter' | 'farmer' | 'engineer' | 'innkeeper' // last five: living NPCs 2026-12-21, npcAi.ts
  | 'carpenter' | 'alchemist' | 'cook' | 'instructor' | 'explorer' | 'captain' | 'enchanter' | 'summoner'; // rework phase 7, npcSocial.ts
export const NPC_ROLES: Record<NpcRole, { name: string; icon: string }> = {
  trader: { name: 'Thương nhân', icon: '💰' },
  quest: { name: 'Người nhờ việc', icon: '❗' },
  medic: { name: 'Y sĩ', icon: '⚕️' },
  smith: { name: 'Thợ rèn', icon: '⚒️' },
  scout: { name: 'Trinh sát', icon: '🧭' },
  radio: { name: 'Người giữ trạm', icon: '📻' },
  elder: { name: 'Trưởng làng', icon: '👴' },
  guard: { name: 'Lính gác', icon: '🛡️' },
  hunter: { name: 'Thợ săn', icon: '🏹' },
  farmer: { name: 'Nông dân', icon: '🌾' },
  engineer: { name: 'Thợ máy', icon: '🔧' },
  innkeeper: { name: 'Chủ quán trọ', icon: '🍲' },
  carpenter: { name: 'Thợ mộc', icon: '🪑' },
  alchemist: { name: 'Nhà giả kim', icon: '⚗️' },
  cook: { name: 'Đầu bếp', icon: '🍳' },
  instructor: { name: 'Thầy dạy lớp', icon: '🎓' },
  explorer: { name: 'Nhà thám hiểm', icon: '🗺️' },
  captain: { name: 'Thuyền trưởng', icon: '⚓' },
  enchanter: { name: 'Thợ phù phép', icon: '🔮' },
  summoner: { name: 'Thầy triệu hồi', icon: '🕯️' },
};
export interface NpcState {
  id: string;
  name: string;
  role: NpcRole;
  /** Float tile center. */
  x: number;
  y: number;
  /** Facing angle (radians). */
  a: number;
  loc: string;
  /** Missing = human / the faction of its location (races.ts, factions.ts). */
  race?: import('./races').RaceId;
  faction?: import('./factions').FactionId;
  /** Explicit persona for races without Vietnamese honorifics. */
  g?: 'm' | 'f';
  ages?: 'young' | 'middle' | 'old';
  /** Number of this person in their settlement: everything that must differ between neighbours takes turns by it (npcLooks.ts). */
  look: number;
  /** Has a quest to offer or turn in for the receiving player (❗ / ❓ over the head). */
  mark?: 'offer' | 'turnin';
  /**
   * Inside this site building right now (interiors.ts, "bd<n>"); missing = outdoors. Outdoors x, y are then its apron tile: do not
   * draw the NPC there, but point quest marks and arrows to it. In a room's welcome / npcs list x, y are room coordinates.
   */
  at?: string;
  /** Hidden right now (agent W 2026-12-18: its settlement is overrun by a world event): the client drops it. */
  gone?: true;
}
export const NPC_TALK_RANGE = 2.5;
export const MEDIC_COST_PER_LEVEL = 5;
export const SCOUT_REVEAL_COST = 40;
/** Smith: item / gear upgrades allowed within this many tiles of a smith. */
export const SMITH_RANGE = 4;

/** deliver: ready at once, turned in at `to`; repair: be inside the target location with `count` of `item` (used up there). */
export type QuestKind = 'clear_lair' | 'kill' | 'bring' | 'visit' | 'repair_bridge' | 'read_note' | 'deliver' | 'repair';
/** One of the two NPCs a conflict quest may be turned in to; the player chooses by going there. */
export interface QuestSide {
  npc: string;
  faction: import('./factions').FactionId;
  /** What this side says. */
  text: string;
  rep: Partial<Record<import('./factions').FactionId, number>>;
}
export interface QuestDef {
  id: string;
  /** NPC id of the giver (turn in there). */
  giver: string;
  title: string;
  text: string;
  kind: QuestKind;
  /** clear_lair: lair id; visit: location id; repair_bridge: bridge id; read_note: note id; kill: optional location id (kills within its r + 10). */
  target?: string;
  monster?: MonsterKind;
  item?: ItemId;
  count: number;
  /** Rework phase 7 (npcSocial.ts): only offered from this relationship level with the giver (REL_LEVELS index); a personal request. */
  minRel?: number;
  reward: { xp: number; coins: number; items?: Partial<Record<ItemId, number>>; blueprints?: BlueprintId[]; reveal?: string[] };
  /** Only offered after this quest is done. */
  after?: string;
  /** Part of the radio story chain. */
  story?: boolean;
  /** Rework phase 5 (zones.ts): a zone outpost's quest; kill quests then count kills anywhere in this zone. */
  zone?: import('./zones').ZoneId;
  /** Quest of a civilization (factions.ts): turning it in pays `rep` there; offered from RepRank.questTier `tier` (0 = everybody). */
  faction?: import('./factions').FactionId;
  tier?: 0 | 1 | 2 | 3;
  /** Reputation per faction (missing with `faction` = REP_SOURCES.quest there). */
  rep?: Partial<Record<import('./factions').FactionId, number>>;
  /** Moves the tension of a rival pair when turned in ("a|b", factions.ts pairKey). */
  tension?: { pair: string; by: number };
  /** kill: any of these kinds counts (missing = `monster`). */
  kinds?: MonsterKind[];
  /** Name of what `kinds` are (goal text). */
  mob?: string;
  /** NPC it is turned in to instead of the giver. */
  to?: string;
  /** Conflict quest: both NPCs offer it and either takes it (their `rep` replaces `rep`). */
  sides?: QuestSide[];
  /** Not offered below this character level. */
  minLv?: number;
  /** Does not count for QUEST_MAX_ACTIVE (envoy quests, capital storylines). */
  free?: boolean;
  /** Capital storyline of `faction`: its name. */
  saga?: string;
  /** Envoy's way back: offered again whenever the reputation is below 0 (then only reputation is paid). */
  again?: boolean;
}
export interface QuestView extends QuestDef {
  status: 'offer' | 'active' | 'ready' | 'done';
  progress: number;
  /** Display names resolved by the server: the giver and the target place. */
  giverName: string;
  targetName?: string;
  /** Target position when known (map marker). */
  tx?: number;
  ty?: number;
  /** Where to turn it in when not (only) at the giver: "Tên (Nơi)" of each NPC. */
  turnIn?: { npc: string; name: string }[];
}
export const QUEST_MAX_ACTIVE = 5;

export interface NoteState {
  id: string;
  x: number;
  y: number;
  lore: string;
}
export const NOTE_SEE_RANGE = 8;

// ---------------------------------------------------------------- Fog of war + node streaming

export const EXPLORE_CELL = REGION_CELL;
export const EXPLORE_RADIUS = 14;
export const NODE_CHUNK = 16;
export const NODE_STREAM_RADIUS = 3;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Bitset → base64 (same on node and the browser). */
export function encodeBits(bits: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bits.length; i += 3) {
    const a = bits[i]!;
    const b = bits[i + 1] ?? 0;
    const c = bits[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  return out;
}
export function decodeBits(s: string, bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  let o = 0;
  for (let i = 0; i + 3 < s.length && o < bytes; i += 4) {
    const n = (B64.indexOf(s[i]!) << 18) | (B64.indexOf(s[i + 1]!) << 12) | (B64.indexOf(s[i + 2]!) << 6) | B64.indexOf(s[i + 3]!);
    out[o++] = (n >> 16) & 255;
    if (o < bytes) out[o++] = (n >> 8) & 255;
    if (o < bytes) out[o++] = n & 255;
  }
  return out;
}
export function getBit(bits: Uint8Array, i: number): boolean {
  return ((bits[i >> 3] ?? 0) & (1 << (i & 7))) !== 0;
}
export function setBit(bits: Uint8Array, i: number): boolean {
  const was = getBit(bits, i);
  bits[i >> 3] = (bits[i >> 3] ?? 0) | (1 << (i & 7));
  return !was;
}
