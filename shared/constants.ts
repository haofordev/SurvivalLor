/** Shared tuning constants. World units are tiles. */

/** Size of newly generated worlds (v3: bigger, so every house gets its own corner). Saved worlds keep their size. */
export const MAP_W = 192;
export const MAP_H = 192;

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
/** Max distance (player center to tile center) to open a chest or upgrade a core. */
export const INTERACT_RANGE = 3;
/** Players and monsters farther than this from the receiving player are left out of its snapshot. */
export const VIEW_RANGE = 30;

/**
 * Max hp, hunger and stamina grow with the character level: VITAL_PER_LEVEL × level before talents (vitalMax in
 * progression.ts), so level 1 has 10 of each, level 10 has 100 and level 30 has 300. Before 2026-12-17 every
 * character had 100 of each. Hunger drain, hp regen and starvation are fractions of the max (server players.ts),
 * so they take the same time at every level; monster damage and food are fixed amounts.
 */
export const VITAL_PER_LEVEL = 10;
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
export const MARKET_MAX_QTY = 9999;

// ---------------------------------------------------------------- Boss

/** Seconds of open-world time before a defeated boss returns. */
export const BOSS_RESPAWN_SEC = 1200;
/** Boss returns to its lair (and heals) when farther than this from it. */
export const BOSS_LEASH = 15;
// The boss's skills (slam, charge, rock throw, summons, rage) are in BOSS_SKILLS (bossSkills.ts).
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
/**
 * safeRadius(level) = fence radius × SAFE_SCALE: the safe zone grows with the house level (level 1: 3 × 1.3 = 3.9
 * tiles, level 10: 8 × 1.3 = 10.4). User requests 2026-12-17: first "thu nhỏ phạm vi an toàn" (fence + 14 → + 6),
 * then "phạm vi hàng rào + 20 hoặc 30 [%], dựa vào cấp nhà".
 */
export const SAFE_SCALE = 1.3;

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
 * Night stalkers (xác sống săn đêm), user request 2026-12-17: at night, a player standing outside every house
 * fence is hunted. Every NIGHT_STALK_EVERY s a zombie spawns NIGHT_STALK_MIN..MAX tiles away and chases them,
 * at most nightStalkers(day) per trip (refills after NIGHT_STALK_REFILL_SEC back inside a fence); ambient
 * monsters within HUNT_ALERT_RANGE join in. When the player gets back inside a fence the stalkers do not give
 * up: they follow to that house and hit its fence like a night raider (RAID_HITS_BEFORE_LEAVE hits, then leave).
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

/** Monster nest (ổ quái): radius of its marked ground. Its guards (and its boss) stay within NEST_LEASH of it. */
export const NEST_RADIUS = 5;
export const NEST_LEASH = 14;
/** No house within this distance of a nest, and no nest this close to a house. */
export const NEST_HOME_MIN = 24;
/**
 * A nest has a fixed garrison for the day: nestGarrison(day) guards. A killed guard does not come back that day.
 * Once all are dead its boss, Chúa ổ (nest_lord), comes out; killing it destroys the nest and gives NEST_REWARD
 * to everyone who dealt at least NEST_LOOT_MIN_SHARE of its max HP.
 * Every dawn ("hôm sau") each nest gets a full garrison for the new day, and a destroyed nest is rebuilt at the same
 * spot. Each destruction raises the nest's tier by one: its guards and boss get ×nestPower(tier) HP and damage
 * (+NEST_TIER_BONUS per tier, on top of monsterScale), and its reward ×nestPower(tier) coins and XP.
 */
export function nestGarrison(day: number): number {
  return Math.min(10, 4 + Math.max(1, Math.floor(day)));
}
export const NEST_TIER_BONUS = 0.5;
export function nestPower(tier: number): number {
  return 1 + NEST_TIER_BONUS * Math.max(0, Math.floor(tier));
}
export const NEST_LOOT_MIN_SHARE = 0.05;
/** Reward for destroying a nest (per helper): coins in [min, max] and XP = MONSTERS.nest_lord.xp (both × nestPower), ancient shards. */
export const NEST_REWARD = { coinMin: 25, coinMax: 40, shards: 1 } as const;

/**
 * Night fog (màn sương): at night a player outside every house fence deals FOG_DAMAGE_MULT damage, gathers
 * with FOG_GATHER_MULT power (on average: each hit rounds randomly) and takes FOG_DAMAGE_TAKEN_MULT × damage
 * from monsters. Inside any fence there is no fog: the night is fought from behind the fence (bow, repair).
 */
export const FOG_DAMAGE_MULT = 0.1;
export const FOG_GATHER_MULT = 0.1;
export const FOG_DAMAGE_TAKEN_MULT = 3;

/** A monster hits a house fence at most once per this many seconds. */
export const FENCE_HIT_INTERVAL = 3;
/**
 * A monster that has hit a house fence this many times gives up: it walks away from the house
 * (no longer attacking) and despawns after LEAVE_SEC or once LEAVE_DIST tiles beyond the fence.
 */
export const RAID_HITS_BEFORE_LEAVE = 10;
/** A monster that hit a house fence counts as attacking it (MonsterState.raid) for this many seconds after the hit. */
export const RAID_MARK_SEC = 6;
export const LEAVE_SEC = 20;
export const LEAVE_DIST = 20;
/**
 * Ambient night monsters (zombies, wolves) do not spawn for a player within fenceRadius + NIGHT_QUIET_MARGIN
 * of any house, and none spawn on tiles that close to a house: at home the only night attackers are the
 * raiders sent against the house (see nightRaiders / bloodMoonWave in progression.ts).
 */
export const NIGHT_QUIET_MARGIN = 25;
/**
 * Whether depleted resource nodes (trees, rocks, bushes) grow back. Off since 2026-12-17: a node that is
 * used up is gone for good, so players have to travel further and further for resources. Turning it back on
 * makes nodes regrow after NODES[kind].respawnSec of open-world time.
 * Survival 2026-12-18: leave this off. Renewable kinds (NodeDef.regrowSec) now come back by density instead: the
 * world keeps each kind near a target count, regrowing at random fitting spots away from players and fences
 * (server/src/nodes.ts), not on the tile that was used up.
 */
export const NODES_REGROW = false;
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
