/**
 * Build mode (2026-12-18, the user: "remove the house upgrade and fences, we should go back to build freely, remove
 * the 'outside the fence deals less damage and takes more' rule, remove all the text warnings or make them UX/UI").
 * The user chose: keep a free home core (Lõi nhà: respawn point, storage, sleep) without fence or levels; build
 * anywhere; night raiders break the walls and doors players build; a private claim around each core; warnings become
 * HUD icons. Replaces the v3 house mode rules (fences, armor, upgrades, reinforce, fog, fence-separated melee).
 *
 * HOME CORE ('core' building, given by the server at a home site the first time a player enters a world, as before)
 * - Never destroyed, never damaged, never upgraded (BuildingState.level stays 1, hp = maxHp = 1, no armor).
 * - Respawn point (a bed of the owner is preferred, nearest to the death spot), storage of HOME_STORAGE slots (owner,
 *   town members, admin), sleep within HOME_SLEEP_RANGE (or a bed), light at night.
 * - Claim (đất riêng): tiles within HOME_CLAIM_RADIUS of the core. Only the owner and the owner's town members build,
 *   demolish or repair there. Claims never overlap at placement (home sites are HOME_MIN_DISTANCE apart).
 *
 * BUILDING (C2S build {type, x, y} for every type of BUILD_MENU; C2S place stays for survival structures and follows
 * the same rules)
 * - Within BUILD_RANGE of the player (tile center), on buildableTerrain (collision.ts), not on a node / building /
 *   player / monster / treasure / note / NPC, not inside another player's claim (unless same town), not within a
 *   location's no-build circle (NO_BUILD_KINDS: settlements, camps, lab, hospital, factory… r + 2; lair entrances
 *   and dungeon gates within 3), not on a world-boss lair. Max BUILD_LIMIT buildings per player (core excluded).
 * - Cost BuildingDef.cost × buildCostMult(carpenter rank) (rounded up, at least 1 of each). Stations (workbench,
 *   campfire, medical station) are real placed buildings: crafting needs one within STATION_RANGE, there is no more
 *   "inside the fence counts as every station".
 * - Demolish own (or town's, inside your claim) building: C2S demolish; refund DEMOLISH_REFUND of the cost (survival
 *   structures with `place` still give everything back with C2S struct pickup).
 * - Repair: C2S buildRepair {id} (key R: the most damaged own / town building within REPAIR_RANGE). Cost to repair
 *   from 0 to full = REPAIR_COST_FRACTION × BuildingDef.cost (proportional to missing HP, at least 1 of the main
 *   material), × repairCostMult(repairman rank). +1 XP per 20 HP.
 *
 * NIGHT RAIDS (replace fence raids; counts and timing unchanged: night N → N raiders per home with its owner or a town
 * member online, nightWaveTime; Blood Moon: 3 waves of bloodMoonWave)
 * - Raiders spawn 16–22 tiles from the core and walk toward the core (or the owner when the owner is within
 *   HOME_CLAIM_RADIUS + 6 of it). Their path search treats monster-blocking buildings as passable at a cost; when the
 *   next step is a monster-blocking building they hit it (raidBuildingDamage), at most RAID_BUILDING_HITS hits each,
 *   then they give up and leave (as before: 20 s or 20 tiles). Players in reach are attacked first.
 * - Day-scaling of the hit: raidBuildingDamage(damage after monsterScale, MonsterDef.buildingMult).
 * - A building at 0 HP is destroyed (gone; nothing refunded), the owner gets an alert.
 * - Spikes hurt monsters standing on them; towers shoot (TOWER range / damage, engineer talent).
 *
 * EARLY DAYS AND NIGHT
 * - Days 1..EARLY_DAYS the safe zone is SAFE_RADIUS around the own core (was fence × 1.3). Hunting rules unchanged.
 * - At night outside every claim, night stalkers come as before (NIGHT_STALK_*). There is NO fog penalty any more:
 *   damage dealt, gathering and damage taken are normal everywhere. Melee is never blocked by anything but walls.
 * - Ambient night spawns stay away from cores (HOME_CLAIM_RADIUS + NIGHT_QUIET_MARGIN).
 *
 * ALERTS (SelfState.alerts): conditions the HUD shows as icons with a tooltip and, for danger ones, a soft red screen
 * edge. The server no longer toasts / banners these ("⚠ VÙNG Ổ QUÁI", "🧟 Xác sống đánh hơi thấy bạn", fog, "không
 * đánh xuyên rào"…). Big banners stay only for dusk, dawn, Blood Moon, boss, lair cleared and level up. Refused
 * actions still answer with a short error toast, which the client shows small and briefly (no stacking spam).
 */
import { CRAFT_STATIONS } from './stations';
import type { BuildingType, ItemId } from './types';
import type { LocationKind } from './atlas';
// BUILD_RANGE (5) and STATION_RANGE (3) live in constants.ts.

export const HOME_CLAIM_RADIUS = 9;
export const HOME_STORAGE = 24;
export const HOME_SLEEP_RANGE = 3;
/** Days 1..EARLY_DAYS: farther than this from the own core is monster territory (vùng săn). */
export const SAFE_RADIUS = 10;
export const BUILD_LIMIT = 400;
export const REPAIR_RANGE = 3;
export const REPAIR_COST_FRACTION = 0.5;
export const RAID_BUILDING_HITS = 15;
/** Locations nobody builds in (their radius + NO_BUILD_MARGIN). */
export const NO_BUILD_KINDS: LocationKind[] = [
  'city', 'district', 'town', 'village', 'camp', 'mine', 'factory', 'hospital', 'lab', 'water_plant', 'farm', 'radio_tower', 'ruin', 'cabin', 'bridge',
  // Zones (rework phase 5): settlements, waystones, boss arenas, docks and zone gates stay free (a wall must never shut a gate).
  'outpost', 'waystone', 'zone_boss', 'dock', 'zone_gate',
];
export const NO_BUILD_MARGIN = 2;
export const NO_BUILD_NEAR_ENTRANCE = 3;

/** HP a raider's hit takes from a building: its (day-scaled) damage × buildingMult × 1.5, at least 1. */
export function raidBuildingDamage(damage: number, buildingMult = 1): number {
  return Math.max(1, Math.round(damage * buildingMult * 1.5));
}
/** Build cost multiplier of the carpenter talent rank (rank = talentRank, F 1 … SSS 9). */
export function buildCostMult(carpenterRank: number): number {
  return Math.max(0.4, 1 - 0.08 * carpenterRank);
}
/** Repair cost multiplier of the repairman talent rank. */
export function repairCostMult(repairmanRank: number): number {
  return Math.max(0.3, 1 - 0.12 * repairmanRank);
}

/**
 * The build menu (Crafting panel C, tab "🏗 Xây dựng"), in order. Survival structures with `place` keep their tab
 * "🏗 Công trình"; both are placed with the same ghost preview.
 */
export const BUILD_MENU: BuildingType[] = ['wall_wood', 'door_wood', 'wall_stone', 'floor_wood', 'torch', 'chest', 'bed', 'campfire', 'spikes', 'tower',
  // The nine crafting buildings (stations.ts, rework phase 2), always built at level 1.
  ...CRAFT_STATIONS,
];

export type AlertId =
  /** Days 1–2 outside the safe zone: hunters come. */
  | 'hunted'
  /** Night outside every claim: night stalkers come. */
  | 'stalked'
  /** One of your buildings / your core area is being attacked by raiders. */
  | 'raid'
  /** A building of yours was destroyed in the last 10 s. */
  | 'wall_down'
  /** Inside a lair or dungeon with its boss awake. */
  | 'boss'
  /** No station in range for what you tried to craft (shown 3 s). */
  | 'no_station';
export const ALERTS: Record<AlertId, { icon: string; name: string; desc: string; danger: boolean }> = {
  hunted: { icon: '🐺', name: 'Bị săn', desc: 'Ngoài vùng an toàn ngày 1–2: quái đang lùng bạn. Về gần Lõi nhà để thoát.', danger: true },
  stalked: { icon: '🧟', name: 'Bị đánh hơi', desc: 'Ban đêm ngoài đất nhà: xác sống đang tới. Về nhà và giữ tường.', danger: true },
  raid: { icon: '⚔️', name: 'Nhà bị tấn công', desc: 'Quái đang phá công trình của bạn.', danger: true },
  wall_down: { icon: '💥', name: 'Công trình bị phá', desc: 'Một công trình của bạn vừa bị phá hủy.', danger: true },
  boss: { icon: '👑', name: 'Boss', desc: 'Boss đang hoạt động gần bạn.', danger: true },
  no_station: { icon: '🛠️', name: 'Thiếu trạm', desc: 'Cần đứng gần trạm chế tạo phù hợp.', danger: false },
};

/** Items a door / LockedDoor may require (atlas). */
export type KeyItem = Extract<ItemId, 'lab_keycard'>;
