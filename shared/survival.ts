/**
 * Survival systems (Sinh tồn), user's "Major Survival Expansion" round 1, 2026-12-18 (user chose "Sinh tồn đủ bộ":
 * water, food, cooking, farming, weather, temperature, fatigue and sleep, illness and medicine, blueprints, survival
 * structures placed inside the own fence; the bigger map, cities, NPCs and boats come in later rounds).
 *
 * Every rate below is per real second of open-world time (the world clock runs only while the world is open).
 * The server is authoritative (server/src/survival.ts, structures.ts); the client only shows these numbers.
 *
 * Vitals (SelfState)
 * - thirst 0..maxThirst (= SURVIVAL_MAX, fixed 100 like hunger since the fix round 2026-12-18). Empties in THIRST_EMPTY_SEC, × weather (heat), × illness.
 *   At 0 the player loses THIRST_DAMAGE_FRAC of max hp per second (like starvation). Drinks restore a FRACTION of
 *   the max (ItemDef.thirst), so a bottle is worth the same at every level. Drinking at a lake (C2S drink) fills it.
 * - rest 0..100 (fatigue: 100 = rested). Falls to 0 in REST_EMPTY_SEC awake; sleeping (C2S sleep) refills it.
 *   Below REST_TIRED: stamina regen × TIRED_STAMINA_REGEN; below REST_EXHAUSTED also damage dealt × EXHAUSTED_DAMAGE
 *   and move × EXHAUSTED_MOVE (the client predicts with SelfState.cond).
 * - temp: body temperature °C (BODY_NORMAL 37). Moves toward bodyTarget(feels) at BODY_DRIFT per second, where
 *   feels = environment (weather, day / night) + clothing warmth + shelter + campfire − wetness (feelsLike).
 *   Cold (< BODY_COLD): stamina regen × COLD_STAMINA_REGEN. Freezing (< BODY_FREEZING): hp loss FREEZE_DAMAGE_FRAC / s
 *   down to FREEZE_HP_FLOOR of max hp. Hot (> BODY_HOT): thirst drain × HOT_THIRST. Heatstroke (> BODY_HEATSTROKE):
 *   stamina regen × 0.5 and hp loss down to HEAT_HP_FLOOR. Nobody dies from weather alone.
 * - wet 0..100: rises in the rain when not sheltered (WEATHERS[k].wetPerSec × clothing rain factor), dries at
 *   DRY_PER_SEC (faster indoors and near a campfire). Each 100 wet is −WET_FEELS_PENALTY °C of feels.
 *
 * Illness (statuses in status.ts, StatusId 'sick' / 'infected'; buff 'well_fed')
 * - sick (Đau bụng): from untreated water, raw meat / fish, raw mushrooms, spoiled food (ItemDef.illness chance).
 *   SICK_SEC; stamina regen × 0.5, hunger and thirst drain × SICK_DRAIN, hp loss SICK_DAMAGE_FRAC / s down to
 *   SICK_HP_FLOOR. Cured by herbal medicine, medicine, medkit (ItemDef.cures).
 * - infected (Nhiễm trùng): a monster's bleed has INFECT_CHANCE to infect (not while 'clean' from antiseptic).
 *   INFECT_SEC; no hp regen, hp loss INFECT_DAMAGE_FRAC / s down to INFECT_HP_FLOOR. Cured by antiseptic, medicine,
 *   medkit. Bandages stop bleeding.
 * - well_fed (No đủ chất): cooked meals (ItemDef.buff); hp regen × 1.5, stamina regen × 1.25.
 *
 * Sleep (C2S sleep / wake; SelfState.sleeping)
 * - Within reach of the own core or a bed: rest refills in SLEEP_FULL_SEC.BED. Anywhere else with a tent in the bag (not at night, no monster within SLEEP_MONSTER_RANGE): SLEEP_FULL_SEC.TENT.
 * - Moving, attacking, being hit, or a monster coming within SLEEP_MONSTER_RANGE wakes the player. Sleeping heals hp
 *   × SLEEP_REGEN_MULT.
 * - Night skip: at night, while every online player in the open world (at least one) is asleep and it is not a Blood
 *   Moon, the world clock runs × SLEEP_TIME_MULT. Nobody can skip the multiplayer events alone.
 *
 * Weather (TimeState.weather; server rolls a new one every WEATHER_MIN_SEC..WEATHER_MAX_SEC, weatherWeights(day))
 * - clear, rain, heavy_rain, fog, storm, cold (cold snap), heat (heat wave). Day 1 is always clear.
 * - Rain kinds wet players, fill rain collectors and water crops. Fog and storm shorten the view (client).
 *
 * Water
 * - Bottles: empty_bottle → fill at a lake (C2S drink while holding empty bottles) → water_dirty. Quality ladder:
 *   water_dirty (untreated, risky) < water_filtered (filter, rain) < water (boiled / well / shop) < water_pure.
 *   Drinking a bottle gives the empty bottle back.
 * - Lakes are untreated (LAKE_SICK_CHANCE when drinking straight from them). The sea (the map border) is salt water:
 *   it cannot be drunk or filled (isSeaWater). Not every source is equally risky: rain water is already filtered.
 *
 * Food: ItemDef.food, thirst, heal, stamina are PERCENTAGES of the max (fix round 2026-12-18: hunger and thirst are a
 * fixed 100, hp and stamina scale with the level), plus illness, buff, spoilMin.
 * - Freshness (fix round 2026-12-18, shared/freshness.ts): every perishable stack (ItemDef.spoilMin) carries Slot.fresh,
 *   active-world seconds left (a new stack: freshMax = spoilMin × SPOIL_TIME_MULT minutes). It ticks down (× the
 *   container's spoil multiplier, CONTAINER_SPOIL) and at 0 the WHOLE stack becomes spoiled_food. Merging two stacks
 *   keeps the lower freshness (older wins). Trades and market listings carry the freshness; market escrow does not
 *   tick. Preserved food (dried meat, smoked fish) never spoils. Before: each unit spoiled at random.
 *
 * Blueprints (Bản thiết kế): BLUEPRINTS. A recipe (RecipeDef.blueprint) or a structure (BuildingDef.blueprint) needs
 * the blueprint learned (SelfState.blueprints, saved). Every character knows STARTER_BLUEPRINTS. Others come as items
 * (blueprintItem(id)): story rewards, treasure chests, nest and dungeon drops, the shop. Using one (C2S use) learns it
 * and uses it up; already known = refused, kept (tradeable).
 *
 * Structures (Công trình sinh tồn): BuildingDef with `place` (data.ts). Placed where building is allowed (build.ts,
 * buildRules.ts; C2S place), one per tile, counted in BUILD_LIMIT; paid and created in one step
 * (if creating fails the cost is given back). C2S struct ops: put / take / plant / water / fertilize / harvest /
 * pickup (pickup gives back the full cost and the contents, refused if they do not fit). Processing (BuildingDef.process):
 * an input stack, an output stack, fuel units, progress; runs while the world is open, whether the owner is online or not.
 */
import { FOLK_BLUEPRINTS, FOLK_BLUEPRINT_IDS, type FolkBlueprintId } from './folk';
import type { BuildingType, ItemId } from './types';
import { MAP_H } from './constants';
import { layerAt } from './layers';
import { zoneAt } from './zones';

// ---------------------------------------------------------------- vitals

export const THIRST_EMPTY_SEC = 960; // full → empty in 16 min (one game day), before heat / illness
export const THIRST_DAMAGE_FRAC = 0.01; // of max hp per second at 0 thirst
/** Drinking straight from a lake (C2S drink, not holding bottles): thirst to full, stamina to full, this sick chance. */
export const LAKE_SICK_CHANCE = 0.2;
/** Water tiles within this many tiles of the map edge are sea (salt water): not drinkable, bottles do not fill. */
export const SEA_EDGE = 8;
/** Also every water tile of the Celestial Isles (rework phase 5): the open sea the islands float in. */
export function isSeaWater(tx: number, ty: number, w: number, h: number): boolean {
  const lay = h > MAP_H ? layerAt(tx, ty) : 'surface'; // other layers: caves have fresh water, the sea floor none
  if (lay !== 'surface') return lay === 'underwater';
  if (tx < SEA_EDGE || ty < SEA_EDGE || tx >= w - SEA_EDGE || ty >= Math.min(h, MAP_H) - SEA_EDGE) return true;
  return zoneAt(tx + 0.5, ty + 0.5, w, h) === 'celestial';
}

export const REST_MAX = 100;
export const REST_EMPTY_SEC = 2400; // awake: 100 → 0 in 40 min
export const REST_TIRED = 30;
export const REST_EXHAUSTED = 10;
export const TIRED_STAMINA_REGEN = 0.6;
export const EXHAUSTED_DAMAGE = 0.85;
export const EXHAUSTED_MOVE = 0.9;

export const BODY_NORMAL = 37;
export const BODY_MIN = 32;
export const BODY_MAX = 41;
export const BODY_DRIFT = 0.04; // °C per second toward the target
export const BODY_COLD = 35.5;
export const BODY_FREEZING = 34;
export const BODY_HOT = 38.5;
export const BODY_HEATSTROKE = 39.5;
export const COLD_STAMINA_REGEN = 0.5;
export const FREEZE_DAMAGE_FRAC = 0.005;
export const FREEZE_HP_FLOOR = 0.25;
export const HOT_THIRST = 1.6;
export const HEAT_HP_FLOOR = 0.5;
/** Comfortable "feels like" range (°C): inside it the body goes back to BODY_NORMAL. */
export const COMFORT_MIN = 12;
export const COMFORT_MAX = 28;

/** Body temperature the body drifts toward for a felt temperature. */
export function bodyTarget(feels: number): number {
  if (feels < COMFORT_MIN) return Math.max(BODY_MIN, BODY_NORMAL - (COMFORT_MIN - feels) * 0.3);
  if (feels > COMFORT_MAX) return Math.min(BODY_MAX, BODY_NORMAL + (feels - COMFORT_MAX) * 0.15);
  return BODY_NORMAL;
}

export const WET_MAX = 100;
export const DRY_PER_SEC = 0.5;
export const DRY_INDOORS_PER_SEC = 1.5;
export const DRY_NEAR_FIRE_PER_SEC = 4;
export const WET_FEELS_PENALTY = 8;
/** Standing within this distance of a burning campfire: +CAMPFIRE_WARMTH °C feels, dries faster. */
export const CAMPFIRE_RANGE = 4;
export const CAMPFIRE_WARMTH = 10;
/** Indoors (Floor tile, wooden floor, the core's roof): +SHELTER_WARMTH °C feels. Within HOUSE_ROOF_RANGE of a core: no rain. */
export const SHELTER_WARMTH = 5;
export const HOUSE_ROOF_RANGE = 1.6;

/** Environment temperature (°C) before clothing / shelter: day 22, night 10 (smooth at dusk / dawn), + weather. */
export function envTemp(darkness: number, weather: WeatherKind): number {
  return 22 - 12 * Math.max(0, Math.min(1, darkness)) + WEATHERS[weather].temp;
}

export interface FeelsInputs {
  env: number;
  /** Sum of worn clothing warmth (ItemDef.warmth). */
  warmth: number;
  wet: number;
  indoors: boolean;
  nearFire: boolean;
}

export function feelsLike(i: FeelsInputs): number {
  return i.env + i.warmth + (i.indoors ? SHELTER_WARMTH : 0) + (i.nearFire ? CAMPFIRE_WARMTH : 0) - (Math.max(0, Math.min(WET_MAX, i.wet)) / WET_MAX) * WET_FEELS_PENALTY;
}

// ---------------------------------------------------------------- illness

export const SICK_SEC = 150;
export const SICK_DRAIN = 1.5;
export const SICK_DAMAGE_FRAC = 0.003;
export const SICK_HP_FLOOR = 0.5;
export const INFECT_CHANCE = 0.15;
export const INFECT_SEC = 600;
export const INFECT_DAMAGE_FRAC = 0.002;
export const INFECT_HP_FLOOR = 0.4;
export const WELL_FED_REGEN = 1.5;
export const WELL_FED_STAMINA = 1.25;

/**
 * Derived conditions shown on the HUD (SelfState.cond), computed by the server every tick from the vitals and
 * statuses. sick / infected / well_fed are also statuses (with timers in SelfState.status).
 */
export type SurvivalCond =
  | 'thirsty' // thirst < 25 %
  | 'dehydrated' // thirst 0
  | 'hungry' // hunger < 25 %
  | 'starving' // hunger 0
  | 'tired' // rest < REST_TIRED
  | 'exhausted' // rest < REST_EXHAUSTED
  | 'cold' // body < BODY_COLD
  | 'freezing' // body < BODY_FREEZING
  | 'hot' // body > BODY_HOT
  | 'heatstroke' // body > BODY_HEATSTROKE
  | 'wet' // wet ≥ 30
  | 'sick'
  | 'infected'
  | 'well_fed'
  | 'sheltered' // under a roof (near the house) or in a tent
  | 'warm_fire'; // near a campfire

export const COND_INFO: Record<SurvivalCond, { icon: string; name: string; bad: boolean; desc: string }> = {
  thirsty: { icon: '💧', name: 'Khát', bad: true, desc: 'Uống nước: bình nước ở túi nhanh, hoặc đứng sát hồ bấm [[interact]]' },
  dehydrated: { icon: '🥵', name: 'Mất nước', bad: true, desc: 'Đang mất máu mỗi giây. Uống nước ngay' },
  hungry: { icon: '🍗', name: 'Đói', bad: true, desc: 'Ăn gì đó (F khi cầm đồ ăn)' },
  starving: { icon: '💀', name: 'Chết đói', bad: true, desc: 'Đang mất máu mỗi giây. Ăn ngay' },
  tired: { icon: '🥱', name: 'Mệt', bad: true, desc: 'Thể lực hồi chậm. Ngủ ở nhà, trên giường hoặc trong lều' },
  exhausted: { icon: '😵', name: 'Kiệt sức', bad: true, desc: 'Đánh yếu và đi chậm hơn. Đi ngủ' },
  cold: { icon: '🥶', name: 'Lạnh', bad: true, desc: 'Thể lực hồi chậm. Mặc áo ấm, đứng gần lửa trại hoặc vào trong nhà' },
  freezing: { icon: '🧊', name: 'Hạ thân nhiệt', bad: true, desc: 'Mất máu dần. Sưởi ấm ngay' },
  hot: { icon: '🌡️', name: 'Nóng', bad: true, desc: 'Khát nhanh hơn. Uống nhiều nước' },
  heatstroke: { icon: '☀️', name: 'Say nắng', bad: true, desc: 'Mất máu dần, thể lực hồi chậm. Vào bóng râm, uống nước' },
  wet: { icon: '🌧️', name: 'Ướt', bad: true, desc: 'Lạnh hơn. Hong khô gần lửa trại, mặc áo mưa' },
  sick: { icon: '🤢', name: 'Đau bụng', bad: true, desc: 'Do nước bẩn, đồ sống, đồ ôi. Uống thuốc thảo dược' },
  infected: { icon: '🦠', name: 'Nhiễm trùng', bad: true, desc: 'Không hồi máu. Dùng thuốc sát trùng' },
  well_fed: { icon: '😋', name: 'No đủ chất', bad: false, desc: 'Hồi máu và thể lực nhanh hơn' },
  sheltered: { icon: '🏠', name: 'Có mái che', bad: false, desc: 'Không bị mưa ướt' },
  warm_fire: { icon: '🔥', name: 'Sưởi ấm', bad: false, desc: 'Ấm và khô nhanh' },
};

// ---------------------------------------------------------------- sleep

export const SLEEP_FULL_SEC = { BED: 20, TENT: 40 } as const;
export const SLEEP_MONSTER_RANGE = 8;
export const SLEEP_REGEN_MULT = 3;
export const SLEEP_TIME_MULT = 4;

// ---------------------------------------------------------------- weather

export type WeatherKind = 'clear' | 'rain' | 'heavy_rain' | 'fog' | 'storm' | 'cold' | 'heat';

export interface WeatherDef {
  name: string;
  icon: string;
  /** Added to the environment temperature (°C). */
  temp: number;
  /** Wetness per second outdoors without a roof (before clothing). 0 = dry weather. */
  wetPerSec: number;
  /** Thirst drain multiplier. */
  thirst: number;
  /** Client view: fraction of the normal view kept (fog / storm darken the edges). */
  view: number;
  /** Rain collectors fill / crops get watered. */
  rain: boolean;
  desc: string;
}

export const WEATHERS: Record<WeatherKind, WeatherDef> = {
  clear: { name: 'Nắng ráo', icon: '☀️', temp: 0, wetPerSec: 0, thirst: 1, view: 1, rain: false, desc: 'Trời đẹp' },
  rain: { name: 'Mưa', icon: '🌦️', temp: -3, wetPerSec: 1, thirst: 0.9, view: 0.9, rain: true, desc: 'Ướt dần khi ở ngoài. Thùng hứng mưa đầy nhanh' },
  heavy_rain: { name: 'Mưa to', icon: '🌧️', temp: -5, wetPerSec: 2.2, thirst: 0.85, view: 0.75, rain: true, desc: 'Ướt nhanh, lạnh. Mặc áo mưa' },
  fog: { name: 'Sương mù', icon: '🌫️', temp: -2, wetPerSec: 0, thirst: 1, view: 0.6, rain: false, desc: 'Khó nhìn xa' },
  storm: { name: 'Bão', icon: '⛈️', temp: -8, wetPerSec: 3.5, thirst: 0.85, view: 0.55, rain: true, desc: 'Rất lạnh và ướt, khó nhìn. Nên ở nhà' },
  cold: { name: 'Rét đậm', icon: '❄️', temp: -12, wetPerSec: 0, thirst: 0.9, view: 1, rain: false, desc: 'Lạnh. Mặc áo ấm, đốt lửa trại' },
  heat: { name: 'Nắng nóng', icon: '🔥', temp: 14, wetPerSec: 0, thirst: 1.5, view: 1, rain: false, desc: 'Khát nhanh. Mang theo nhiều nước' },
};

export const WEATHER_MIN_SEC = 180;
export const WEATHER_MAX_SEC = 360;

/** Relative weights of the next weather on a day. Day 1 is always clear; storms and extremes get likelier later. */
export function weatherWeights(day: number): Record<WeatherKind, number> {
  if (day <= 1) return { clear: 1, rain: 0, heavy_rain: 0, fog: 0, storm: 0, cold: 0, heat: 0 };
  const late = Math.min(1, (day - 2) / 8);
  return { clear: 5, rain: 2, heavy_rain: 0.6 + late, fog: 1, storm: 0.2 + 0.8 * late, cold: 0.5 + late, heat: 0.5 + late };
}

// ---------------------------------------------------------------- spoilage, fishing

/**
 * Food lasts SPOIL_TIME_MULT × ItemDef.spoilMin minutes (user request 2026-12-18: "rotten too fast"; was ×1), longer in
 * a preserving container (freshness.ts CONTAINER_SPOIL, BuildingDef.spoilMult).
 */
export const SPOIL_TIME_MULT = 3;
/** Minutes a fresh stack of a perishable item lasts in the bag (freshMax / 60). */
export function spoilMinutes(spoilMin: number): number {
  return spoilMin * SPOIL_TIME_MULT;
}

/** C2S fish: holding a fishing rod within FISH_RANGE of a lake tile; a bite comes after FISH_MIN..MAX_SEC if the player stays. */
export const FISH_RANGE = 2;
export const FISH_MIN_SEC = 4;
export const FISH_MAX_SEC = 9;
/** What a catch gives (weights). */
export const FISH_CATCH: { item: ItemId; qty: number; w: number }[] = [
  { item: 'fish_raw', qty: 1, w: 80 },
  { item: 'fish_raw', qty: 2, w: 8 },
  { item: 'empty_bottle', qty: 1, w: 8 },
  { item: 'bone', qty: 1, w: 4 },
];

// ---------------------------------------------------------------- farming

export interface CropDef {
  seed: ItemId;
  name: string;
  /** Seconds to grow while watered. */
  growSec: number;
  /** Harvest: out × min..max, plus seed back with seedChance. */
  out: ItemId;
  min: number;
  max: number;
  seedChance: number;
}

export const CROPS: CropDef[] = [
  { seed: 'carrot_seed', name: 'Cà rốt', growSec: 420, out: 'carrot', min: 2, max: 4, seedChance: 0.6 },
  { seed: 'potato_seed', name: 'Khoai tây', growSec: 540, out: 'potato', min: 3, max: 5, seedChance: 0.6 },
  { seed: 'herb_seed', name: 'Thảo dược', growSec: 360, out: 'herb', min: 2, max: 3, seedChance: 0.5 },
];

export function cropOf(seed: ItemId): CropDef | undefined {
  return CROPS.find((c) => c.seed === seed);
}

/** One watering keeps a plot growing this long; rain keeps it watered. */
export const PLOT_WATER_SEC = 300;
/** Fertilized crop grows this much faster (until harvested). */
export const FERTILIZER_SPEED = 1.6;

// ---------------------------------------------------------------- blueprints

export type BlueprintId =
  // Tier 1: primitive survival
  | 'water_filter'
  | 'fishing_rod'
  | 'farm_plot'
  | 'tent'
  | 'herbal_medicine'
  | 'warm_cloak'
  // Tier 2: improved survival
  | 'charcoal_filter'
  | 'rain_collector'
  | 'water_barrel'
  | 'boiling_pot'
  | 'food_dryer'
  | 'compost_bin'
  | 'antiseptic'
  | 'raincoat'
  | 'hearty_meals'
  // Atlas 2026-12-18: the boat (quests, NPC traders, lair rewards).
  | 'boat'
  // Tier 3: settlement development
  | 'purifier'
  | 'well'
  | 'advanced_medicine'
  | 'winter_coat'
  // Electricity (agent S, fix round 2026-12-18; electric.ts): generator tier 2, solar panel and powered fridge tier 3.
  | 'generator'
  | 'solar_panel'
  | 'fridge'
  // Civilizations (2026-12-23, folk.ts): from their traders and reputation only.
  | FolkBlueprintId;

export interface BlueprintDef {
  id: BlueprintId;
  name: string;
  /** 0 = blueprint of a civilization (folk.ts FOLK_BLUEPRINTS): in no random pool. */
  tier: 0 | 1 | 2 | 3;
  /** What it unlocks (UI). */
  desc: string;
  /** Shop price in coins of the blueprint item (missing = not sold). */
  price?: number;
}

export const BLUEPRINTS: Record<BlueprintId, BlueprintDef> = {
  water_filter: { id: 'water_filter', name: 'Bộ lọc nước cơ bản', tier: 1, desc: 'Công trình: lọc nước chưa lọc thành nước lọc' },
  fishing_rod: { id: 'fishing_rod', name: 'Cần câu', tier: 1, desc: 'Chế tạo cần câu cá', price: 120 },
  farm_plot: { id: 'farm_plot', name: 'Luống đất', tier: 1, desc: 'Công trình: trồng cà rốt, khoai tây, thảo dược', price: 150 },
  tent: { id: 'tent', name: 'Lều', tier: 1, desc: 'Chế tạo lều: ngủ ngoài hoang dã', price: 150 },
  herbal_medicine: { id: 'herbal_medicine', name: 'Thuốc thảo dược', tier: 1, desc: 'Chế tạo thuốc chữa đau bụng', price: 120 },
  warm_cloak: { id: 'warm_cloak', name: 'Áo ấm', tier: 1, desc: 'Chế tạo áo ấm (giữ ấm)', price: 150 },
  charcoal_filter: { id: 'charcoal_filter', name: 'Bộ lọc than cải tiến', tier: 2, desc: 'Công trình: lọc nhanh hơn, chứa nhiều hơn', price: 450 },
  rain_collector: { id: 'rain_collector', name: 'Thùng hứng mưa', tier: 2, desc: 'Công trình: trời mưa tự có nước lọc', price: 400 },
  water_barrel: { id: 'water_barrel', name: 'Thùng chứa nước', tier: 2, desc: 'Công trình: kho chứa bình nước', price: 300 },
  boiling_pot: { id: 'boiling_pot', name: 'Nồi đun nước', tier: 2, desc: 'Công trình: đun sôi nước chưa lọc thành nước sạch', price: 400 },
  food_dryer: { id: 'food_dryer', name: 'Giàn phơi', tier: 2, desc: 'Công trình: làm thịt khô, cá hun khói (không hỏng)', price: 400 },
  compost_bin: { id: 'compost_bin', name: 'Thùng ủ phân', tier: 2, desc: 'Công trình: đồ ôi, xương thành phân bón', price: 300 },
  antiseptic: { id: 'antiseptic', name: 'Thuốc sát trùng', tier: 2, desc: 'Chế tạo thuốc chữa nhiễm trùng', price: 400 },
  raincoat: { id: 'raincoat', name: 'Áo mưa', tier: 2, desc: 'Chế tạo áo mưa (không ướt)', price: 350 },
  hearty_meals: { id: 'hearty_meals', name: 'Món ăn bổ dưỡng', tier: 2, desc: 'Nấu súp rau, canh cá, khoai nướng (No đủ chất)', price: 400 },
  boat: { id: 'boat', name: 'Thuyền gỗ', tier: 2, desc: 'Chế tạo thuyền: đi trên nước sâu, qua cầu gãy, ra đảo', price: 600 },
  purifier: { id: 'purifier', name: 'Máy lọc tiên tiến', tier: 3, desc: 'Công trình: nước chưa lọc thành nước tinh khiết' },
  well: { id: 'well', name: 'Giếng', tier: 3, desc: 'Công trình: tự có nước sạch' },
  advanced_medicine: { id: 'advanced_medicine', name: 'Y học nâng cao', tier: 3, desc: 'Phòng giả kim: thuốc tốt, bộ sơ cứu' },
  winter_coat: { id: 'winter_coat', name: 'Áo lông mùa đông', tier: 3, desc: 'Chế tạo áo lông (rất ấm)' },
  generator: { id: 'generator', name: 'Máy phát điện', tier: 2, desc: 'Công trình: đốt gỗ, than, can xăng để phát điện' },
  solar_panel: { id: 'solar_panel', name: 'Tấm pin mặt trời', tier: 3, desc: 'Công trình: phát điện ban ngày, không cần chất đốt' },
  fridge: { id: 'fridge', name: 'Tủ lạnh', tier: 3, desc: 'Công trình: có điện thì đồ ăn gần như không hỏng' },
  ...(Object.fromEntries(FOLK_BLUEPRINT_IDS.map((id) => [id, { id, name: FOLK_BLUEPRINTS[id].name, tier: 0, desc: FOLK_BLUEPRINTS[id].desc }])) as Record<FolkBlueprintId, BlueprintDef>),
};

export const BLUEPRINT_IDS = Object.keys(BLUEPRINTS) as BlueprintId[];
/** Every character knows these from the start (the user's spec: only the basic water filter). */
export const STARTER_BLUEPRINTS: BlueprintId[] = ['water_filter'];

/** The item that teaches a blueprint (one ItemId per blueprint, `bp_<id>`). */
export function blueprintItem(id: BlueprintId): ItemId {
  return `bp_${id}` as ItemId;
}
export function blueprintOfItem(item: ItemId): BlueprintId | null {
  if (!item.startsWith('bp_')) return null;
  const id = item.slice(3) as BlueprintId;
  return id in BLUEPRINTS ? id : null;
}

/**
 * Blueprint drop pools. Atlas 2026-12-18: random chests ('chest', chance per kind = TreasureDef.blueprintChance)
 * give tier 1 only; lairs use lairReward (atlas.ts); dungeon bosses as before.
 */
export const BLUEPRINT_DROP: Record<'chest' | 'dungeon', { tiers: (1 | 2 | 3)[]; chance: number }> = {
  chest: { tiers: [1], chance: 0.1 },
  dungeon: { tiers: [2, 3], chance: 0.3 },
};

export function blueprintsOfTiers(tiers: (1 | 2 | 3)[]): BlueprintId[] {
  return BLUEPRINT_IDS.filter((id) => (tiers as number[]).includes(BLUEPRINTS[id].tier));
}

// ---------------------------------------------------------------- structures

/** Survival structure types (placed with C2S place). */
export const STRUCTURE_TYPES: BuildingType[] = [
  'campfire',
  'bed',
  'water_filter',
  'charcoal_filter',
  'rain_collector',
  'water_barrel',
  'boiling_pot',
  'purifier',
  'well',
  'food_dryer',
  'farm_plot',
  'compost_bin',
  'fridge',
  // Preservation and electricity (agent S, fix round 2026-12-18).
  'clay_jar',
  'insulated_box',
  'generator',
  'solar_panel',
  'battery',
];

/**
 * Live state of a structure (BuildingState.proc, saved with the building):
 * - process: `in` input stack waiting, `out` output stack ready, `fuel` units left, `prog` 0..1 of the current unit.
 * - farm_plot: `crop` seed item planted, `grow` 0..1, `water` seconds of water left, `fert` fertilized.
 * - rain_collector / well: `out` stack.
 */
export interface ProcState {
  /** `fresh`: freshness of a perishable stack (freshness.ts), like Slot.fresh. */
  in?: { item: ItemId; qty: number; fresh?: number };
  out?: { item: ItemId; qty: number; fresh?: number };
  fuel?: number;
  prog?: number;
  crop?: ItemId;
  grow?: number;
  water?: number;
  fert?: boolean;
  // ---- Electricity (agent S, fix round 2026-12-18; electric.ts). Generator: `fuel` = seconds of running left.
  /** Consumer (fridge): 1 = powered this second, 0 = not. Producer: current output (⚡). Missing = 0. */
  pw?: number;
  /** Battery: stored energy (⚡·s). */
  chg?: number;
  /** Every power building: its network's [production ⚡/s, use ⚡/s, stored ⚡·s, capacity ⚡·s] (structure panel). */
  net?: [number, number, number, number];
}

/** C2S struct ops (see protocol.ts). */
export type StructOp = 'put' | 'take' | 'plant' | 'water' | 'fertilize' | 'harvest' | 'pickup' | 'sleep';

// ---------------------------------------------------------------- story chapters

export const CHAPTERS: { n: number; name: string }[] = [
  { n: 1, name: 'Những ngày đầu' },
  { n: 2, name: 'Những người sống sót' },
  { n: 3, name: 'Thành phố bị lãng quên' },
  { n: 4, name: 'Tái thiết' },
  { n: 5, name: 'Vượt khỏi hoang dã' },
];

/** First journal page, shown once to a new character (and to old characters on their next login). */
export const JOURNAL_INTRO =
  'Nhật ký của người đi trước: "Nếu bạn đọc được những dòng này, nghĩa là bạn đã tìm thấy căn lều của tôi. Nước ở đây không còn sạch nữa: hồ nào cũng nhiễm bẩn từ sau thảm họa. Tôi để lại bản thiết kế bộ lọc nước, vài cái bình và chút đồ ăn. Lọc nước trước, rồi dựng chỗ trú. Ban đêm đừng đi xa nhà."';
