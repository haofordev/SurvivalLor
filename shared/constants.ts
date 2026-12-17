/** Shared tuning constants. World units are tiles. */

/** Size of newly generated worlds (v3: bigger, so every house gets its own corner). Saved worlds keep their size. */
export const MAP_W = 192;
export const MAP_H = 192;

export const TICK_HZ = 20; // server simulation rate
export const SNAPSHOT_HZ = 10; // server -> client snapshot rate
export const POS_SEND_HZ = 15; // client -> server position rate

export const PLAYER_SPEED = 4.5; // tiles per second
export const PLAYER_RADIUS = 0.3;
/** Default monster radius; MonsterDef.radius overrides it (bigger monsters). */
export const MONSTER_RADIUS = 0.35;

/** Max distance from player center to the edge-adjusted target (see server rules) for hitting. */
export const HIT_RANGE = 1.6;
/** Max distance from player center to the target tile center for build / demolish. */
export const BUILD_RANGE = 5;
/** A crafting station must be within this distance (player center to station tile center). */
export const STATION_RANGE = 3;
/** Max distance (player center to tile center) to open a chest or upgrade a core. */
export const INTERACT_RANGE = 3;
/** Players and monsters farther than this from the receiving player are left out of its snapshot. */
export const VIEW_RANGE = 30;

/** Base values; talents raise max HP / stamina (see progression.ts). */
export const MAX_HP = 100;
export const MAX_HUNGER = 100;
export const MAX_STAMINA = 100;
export const HIT_STAMINA_COST = 5;

export const INV_SIZE = 24;
/** Inventory slots 0..HOTBAR_SIZE-1 are the hotbar. */
export const HOTBAR_SIZE = 6;
export const CHEST_SIZE = 12;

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

/** v2 rule for placing a core by hand (v3 places houses itself; see HOME_MIN_DISTANCE). */
export const CORE_MIN_DISTANCE = 12;
export const TOWN_MAX_MEMBERS = 12;
/** The town creator's house must be at least this level. */
export const TOWN_MIN_CORE_LEVEL = 2;
/** Town names: 3–20 chars, letters (incl. Vietnamese), digits, spaces. Trimmed before checking. */
export const TOWN_NAME_RE = /^[\p{L}\p{N} ]{3,20}$/u;
export const MARKET_MAX_LISTINGS = 10; // open listings per player
export const MARKET_MAX_QTY = 999;

// ---------------------------------------------------------------- Boss

/** Seconds of open-world time before a defeated boss returns. */
export const BOSS_RESPAWN_SEC = 1200;
/** Boss returns to its lair (and heals) when farther than this from it. */
export const BOSS_LEASH = 15;
/** Ground slam: telegraphed for `delay` s, then hits players within `radius`. Repeats every `every` s while fighting. */
export const BOSS_SLAM = { every: 6, radius: 2.5, delay: 1.2, damage: 30 } as const;
/** A player gets boss loot if they dealt at least this fraction of its max HP. */
export const BOSS_LOOT_MIN_SHARE = 0.05;

// ---------------------------------------------------------------- Houses, nests, early days (v3)
// Every player gets a house (the `core` building) with a fence the first time they enter a world.
// Players no longer build: they gather, upgrade / reinforce / repair the house, and survive the nights.

/** Two players' houses are at least this far apart (tile centers) when the server picks a home site. */
export const HOME_MIN_DISTANCE = 40;
/** Home sites keep at least this far from the map edge. */
export const HOME_EDGE_MARGIN = 12;
/** Home sites keep at least this far from the boss lair. */
export const HOME_LAIR_MIN = 24;

/** Days 1..EARLY_DAYS: farther than safeRadius(level) from your own house is monster territory (vùng ổ quái). */
export const EARLY_DAYS = 2;
/** safeRadius(level) = fence radius + SAFE_MARGIN. */
export const SAFE_MARGIN = 14;

/** Monster nest (ổ quái): radius of its marked ground. Its guards stay within NEST_LEASH of it. */
export const NEST_RADIUS = 5;
export const NEST_LEASH = 14;
/** No house within this distance of a nest, and no nest this close to a house. */
export const NEST_HOME_MIN = 24;

/** A monster hits a house fence at most once per this many seconds. */
export const FENCE_HIT_INTERVAL = 3;
/**
 * A monster that has hit a house fence this many times gives up: it walks away from the house
 * (no longer attacking) and despawns after LEAVE_SEC or once LEAVE_DIST tiles beyond the fence.
 */
export const RAID_HITS_BEFORE_LEAVE = 10;
export const LEAVE_SEC = 20;
export const LEAVE_DIST = 20;
/**
 * Ambient night monsters (zombies, wolves) do not spawn for a player within fenceRadius + NIGHT_QUIET_MARGIN
 * of any house, and none spawn on tiles that close to a house: at home the only night attackers are the
 * raiders sent against the house (see nightRaiders / bloodMoonWave in progression.ts).
 */
export const NIGHT_QUIET_MARGIN = 25;
/** Armor restored per wood when repairing (architect talent raises it, see talentEffects). */
export const REPAIR_ARMOR_PER_WOOD = 1;
/** Each reinforcement (gia cố) adds this much max armor; a house can be reinforced 2 × its level times. */
export const REINFORCE_ARMOR = 3;
export const REINFORCE_PER_LEVEL = 2;

/** Each home site shapes the terrain and nodes within this radius to its biome (see BIOMES). */
export const HOME_BIOME_RADIUS = 22;

/** Innate talent (thiên phú bẩm sinh): every new character rolls one random talent with this many bonus ranks. */
export const INNATE_BONUS = 5;

/** Hidden treasure chests: a player only learns of one within this distance (server-side, truly hidden). */
export const TREASURE_SEE_RANGE = 6;
/** Seconds of channeling to open one; moving out of INTERACT_RANGE + 0.5, dying or taking damage cancels. */
export const TREASURE_OPEN_SEC = 2.5;
/** An opened chest reappears at a new hidden spot (same tier) after this many seconds of open-world time. */
export const TREASURE_RESPAWN_SEC = 900;
/** Free inventory slots needed to start opening a chest. */
export const TREASURE_FREE_SLOTS = 3;
