/** Shared tuning constants. World units are tiles. */

/**
 * Size of newly generated worlds. Atlas (2026-12-18): 384 × 384 with regions, rivers, mountains, a city (atlas.ts);
 * before: 192 × 192. Saved worlds keep their size.
 */
/** Rework phase 5 (2026-12-22, zones.ts): 768 × 768, the old 384 × 384 world is the middle start zone. */
export const MAP_W = 768;
export const MAP_H = 768;
/** Side of the start zone, the old world size (mapgen runs the old generator there). */
export const START_MAP = 384;

export const TICK_HZ = 20; // server simulation rate
export const SNAPSHOT_HZ = 10; // server -> client snapshot rate
export const POS_SEND_HZ = 15; // client -> server position rate

/**
 * Tiles per second. 4.5 before 2026-12-17: the user found it too fast ("đi đánh boss hit and run và boss không làm
 * được gì"). Wolves (3.2) stay a little slower so a player can still run home from them.
 */
export const PLAYER_SPEED = 3.5;
/**
 * For ATTACK_SLOW_SEC after every hit, gather or shot the player walks at ATTACK_SLOW_MULT of PLAYER_SPEED (client
 * movement prediction; the server's speed check keeps its tolerance). Hit-and-run is no longer free.
 */
export const ATTACK_SLOW_SEC = 0.45;
export const ATTACK_SLOW_MULT = 0.5;
export const PLAYER_RADIUS = 0.3;
/** Default monster radius; MonsterDef.radius overrides it (bigger monsters). */
export const MONSTER_RADIUS = 0.35;

/** Max distance from player center to the edge-adjusted target (see server rules) for hitting. */
export const HIT_RANGE = 1.6;
/** Max distance from player center to the target tile center for build / demolish. */
export const BUILD_RANGE = 5;
/** A crafting station must be within this distance (player center to station tile center). */
export const STATION_RANGE = 3;
/** Seconds between two potions (ItemDef.potion; one cooldown for all of them). */
export const POTION_CD_SEC = 20;
/** Max distance (player center to tile center) to open a chest or upgrade a core. */
export const INTERACT_RANGE = 3;
/** Players and monsters farther than this from the receiving player are left out of its snapshot. */
export const VIEW_RANGE = 30;

/**
 * Vitals (fix round 2026-12-18, survival vs combat progression): hunger and thirst are a fixed SURVIVAL_MAX (100)
 * at every level, so food and drinks restore a PERCENTAGE of the max (ItemDef.food / thirst / heal / stamina are
 * percentages). Max hp = HP_BASE + HP_PER_LEVEL × level and max stamina = STAMINA_BASE + STAMINA_PER_LEVEL × level
 * before talents and attributes (hpMax / staminaMax in progression.ts): level 1 has 50 hp and 45 stamina, level 30
 * 340 / 190. Before: everything was 10 × level. Hunger / thirst drain, hp regen and starvation are
 * fractions of the max (server players.ts, survival.ts), so they take the same time at every level.
 */
export const SURVIVAL_MAX = 100;
export const HP_BASE = 40;
export const HP_PER_LEVEL = 10;
export const STAMINA_BASE = 40;
export const STAMINA_PER_LEVEL = 5;
/** Stamina per hit or gather. Was 5 when everyone had 100 stamina; level 1 (10 stamina) gets 10 hits. */
export const HIT_STAMINA_COST = 1;
/**
 * Stamina refills by itself from 0 to full in STAMINA_FULL_REGEN_SEC (faster with the endurance talent, see
 * staminaRegenPerSec), starting STAMINA_REGEN_DELAY_SEC after the last hit or gather. Before 2026-12-17 it was
 * 15 per second (full in about 7 s). Eating (ItemDef.stamina) and drinking water restore it at once.
 */
export const STAMINA_FULL_REGEN_SEC = 60;
export const STAMINA_REGEN_DELAY_SEC = 1;
/** C2S drink: needs a water tile within DRINK_RANGE tiles (nearWater in collision.ts); refills stamina to the max. */
export const DRINK_RANGE = 1.5;
export const DRINK_COOLDOWN_SEC = 1;

/** Inventory slots without a bag; a worn bag adds bagSlots (equipment.ts, INV_MAX). */
export const INV_SIZE = 24;
/** Inventory slots 0..HOTBAR_SIZE-1 are the hotbar. */
export const HOTBAR_SIZE = 6;

/** Default day / night lengths in real seconds (server may override from config). */
export const DEFAULT_DAY_SECONDS = 780; // 13 min
/** Nights are short (v3): a few monsters come for the house, the players fight them, and morning comes. */
export const DEFAULT_NIGHT_SECONDS = 180; // 3 min
/** Every Nth day's night is a Blood Moon (day % N === 0). Server config may override. */
export const DEFAULT_BLOOD_MOON_EVERY = 3;

export const CHAT_MAX_LEN = 200;
export const USERNAME_RE = /^[a-zA-Z0-9_]{3,16}$/;
export const PASSWORD_MIN = 4;

/** Nickname (biệt danh) shown instead of the username: Vietnamese letters, digits, spaces, a little punctuation. Check after normalizeNick. */
export const NICK_RE = /^[\p{L}\p{M}\p{N} _.'!?-]{1,20}$/u;

/** Collapses whitespace and trims, before NICK_RE is checked. */
export function normalizeNick(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- Bases, towns, market

export const TOWN_MAX_MEMBERS = 12;
/** Founding a town needs this character level. */
export const TOWN_MIN_LEVEL = 3;
/** Town names: 3–20 chars, letters (incl. Vietnamese), digits, spaces. Trimmed before checking. */
export const TOWN_NAME_RE = /^[\p{L}\p{N} ]{3,20}$/u;
export const MARKET_MAX_LISTINGS = 10; // open listings per player
export const MARKET_MAX_QTY = 9999;

// ---------------------------------------------------------------- Boss

/** Seconds of open-world time before a defeated boss returns. */
export const BOSS_RESPAWN_SEC = 1200;
/** Boss returns to its lair (and heals) when farther than this from it. */
export const BOSS_LEASH = 15;
// The boss's skills (slam, charge, rock throw, summons, rage) are in BOSS_SKILLS (bossSkills.ts).
/** A player gets boss loot if they dealt at least this fraction of its max HP. */
export const BOSS_LOOT_MIN_SHARE = 0.05;

// ---------------------------------------------------------------- Home cores, early days, night hunts
// Every player gets a home core (the `core` building, build.ts) the first time they enter a world.

/** Two players' cores are at least this far apart (tile centers) when the server picks a home site. */
/** Atlas 2026-12-18: 40 → 56 on the 384 map. */
export const HOME_MIN_DISTANCE = 56;
/** Home sites keep at least this far from the map edge. */
export const HOME_EDGE_MARGIN = 12;
/** Home sites keep at least this far from the boss lair. */
export const HOME_LAIR_MIN = 24;

/** Days 1..EARLY_DAYS: farther than SAFE_RADIUS (build.ts) from your own core is monster territory (vùng săn). */
export const EARLY_DAYS = 2;

/**
 * Days 1..EARLY_DAYS, outside the safe zone: at most HUNTERS_PER_TRIP_BASE + day hunters are sent after a
 * player per trip (not endless); the budget refills after HUNTER_REFILL_SEC back inside the safe zone. Every
 * monster within HUNT_ALERT_RANGE of a player outside joins the hunt (nest guards too, not the nest boss) and
 * gives up once the player is back inside the safe zone. On those days monsters never attack a player inside
 * their own safe zone, except the night raiders sent against houses.
 */
export const HUNTERS_PER_TRIP_BASE = 2;
export const HUNTER_REFILL_SEC = 20;
export const HUNT_ALERT_RANGE = 20;

/**
 * Night stalkers (xác sống săn đêm): at night, a player standing outside every home claim is hunted. Every
 * NIGHT_STALK_EVERY s a zombie spawns NIGHT_STALK_MIN..MAX tiles away and chases them, at most nightStalkers(day)
 * per trip (refills after NIGHT_STALK_REFILL_SEC back inside a claim); ambient monsters within HUNT_ALERT_RANGE
 * join in. When the player gets back inside a claim the stalkers do not give up: they follow to that core and
 * attack it like night raiders (walls and doors in the way, RAID_HITS_BEFORE_LEAVE hits, then leave).
 * Days 1..EARLY_DAYS the day-1–2 hunters already cover the area beyond the safe zone; at night they too follow
 * the player home instead of walking away. At dawn the stalkers stop and burn in the sun.
 */
export const NIGHT_STALK_EVERY = 4;
export const NIGHT_STALK_REFILL_SEC = 20;
export const NIGHT_STALK_MIN = 10;
export const NIGHT_STALK_MAX = 14;
/** Stalkers sent after one player per trip outside at night: 2, +1 every 3 days, at most 5. */
export function nightStalkers(day: number): number {
  return Math.min(5, 2 + Math.floor(Math.max(1, day) / 3));
}

export const NEST_TIER_BONUS = 0.5;
export function nestPower(tier: number): number {
  return 1 + NEST_TIER_BONUS * Math.max(0, Math.floor(tier));
}


/** A monster that hit a building of a home counts as attacking that home (MonsterState.raid) for this many seconds after the hit. */
export const RAID_MARK_SEC = 6;
export const LEAVE_SEC = 20;
export const LEAVE_DIST = 20;
/**
 * Ambient night monsters (zombies, wolves) do not spawn for a player within HOME_CLAIM_RADIUS + NIGHT_QUIET_MARGIN
 * of any core, and none spawn on tiles that close to a core: at home the only night attackers are the
 * raiders sent against the home (see nightRaiders / bloodMoonWave in progression.ts).
 */
export const NIGHT_QUIET_MARGIN = 25;

/** Each home site shapes the terrain and nodes within this radius to its biome (see BIOMES). */
export const HOME_BIOME_RADIUS = 22;

/** Hidden treasure chests: a player only learns of one within this distance (server-side, truly hidden). */
export const TREASURE_SEE_RANGE = 6;
/** Seconds of channeling to open one; moving out of INTERACT_RANGE + 0.5, dying or taking damage cancels. */
export const TREASURE_OPEN_SEC = 2.5;
/** An opened chest reappears at a new hidden spot (same tier) after this many seconds of open-world time. */
export const TREASURE_RESPAWN_SEC = 900;
/** Free inventory slots needed to start opening a chest. */
export const TREASURE_FREE_SLOTS = 3;
