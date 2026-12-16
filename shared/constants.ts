/** Shared tuning constants. World units are tiles. */

export const MAP_W = 160;
export const MAP_H = 160;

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
export const DEFAULT_NIGHT_SECONDS = 420; // 7 min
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

/** A new core must be at least this far (tile centers) from every core not in the placer's town. */
export const CORE_MIN_DISTANCE = 12;
export const TOWN_MAX_MEMBERS = 12;
/** The town creator's core must be at least this level. */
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
