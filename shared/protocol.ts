/**
 * Network protocol between client and server. This file is the contract: both sides follow it exactly.
 *
 * Auth is REST (JSON), gameplay is one WebSocket at /ws?token=<token> carrying JSON text frames.
 * Entity ids are strings with a type prefix: "p" player, "n" resource node, "b" building, "m" monster.
 * Positions are in tiles (see types.ts).
 *
 * v2 (phase 2) added: XP / levels / talents, chests, cores (nhà chính) with land claims and upgrades,
 * towns, market + trade chat, Blood Moon raids, towers, the world boss and landmarks, banners.
 */
import type { BuildingType, ChatChannel, ItemId, MonsterKind, NodeKind, Slot, TalentId, TalentRanks } from './types';

export const PROTOCOL_VERSION = 2;

/** WebSocket close codes sent by the server. */
export const CloseCode = {
  /** Token unknown or expired (e.g. server restarted): client clears token and shows login. */
  InvalidToken: 4001,
  /** Kicked by admin. */
  Kicked: 4002,
  /** Same account connected from another tab / device. */
  Replaced: 4003,
} as const;

// ---------------------------------------------------------------- Entity states

export interface NodeState {
  id: string;
  kind: NodeKind;
  x: number; // tile
  y: number; // tile
  hp: number;
  maxHp: number;
}

export interface BuildingState {
  id: string;
  type: BuildingType;
  x: number; // tile
  y: number; // tile
  hp: number;
  maxHp: number;
  owner: string; // username
  /** Core only: level 1..MAX_CORE_LEVEL. */
  level?: number;
  /** Core only: owner's town id (null if none). The server re-sends the core when it changes. */
  town?: string | null;
}

export interface MonsterState {
  id: string;
  kind: MonsterKind;
  x: number; // center, float
  y: number;
  a: number; // facing angle, radians
  hp: number;
  maxHp: number;
}

export interface PlayerState {
  id: string;
  name: string;
  x: number; // center, float
  y: number;
  a: number; // facing angle, radians
  hp: number;
  maxHp: number;
  dead: boolean;
  held: ItemId | null; // item in the selected hotbar slot
  swing: number; // increments on every accepted hit, so clients can play a swing animation
  admin: boolean;
  level: number;
  town: string | null; // town NAME, for display under the player name
  /** Nickname (biệt danh) shown above the character instead of `name`; missing = none. `name` stays the identity. */
  nick?: string;
}

/** Private state of the receiving player. */
export interface SelfState {
  id: string;
  hp: number;
  maxHp: number; // MAX_HP + talents
  hunger: number;
  stamina: number;
  maxStamina: number; // MAX_STAMINA + talents
  inv: (Slot | null)[]; // length INV_SIZE; slots 0..HOTBAR_SIZE-1 are the hotbar
  sel: number; // selected hotbar slot
  dead: boolean;
  level: number;
  xp: number; // progress inside the current level
  xpNext: number; // xpToNext(level); 0 at MAX_LEVEL
  talents: TalentRanks;
  talentPoints: number; // unspent
  coreId: string | null; // own core building id
  /** Effective core level for build requirements: max(own core level, town hall level); 0 without any. */
  coreLevel: number;
  townId: string | null;
}

export interface TimeState {
  day: number; // 1-based day counter
  t: number; // [0, 1) position in the day/night cycle, see time.ts
  /** Tonight (the night of `day`) is a Blood Moon. True for the whole day, so the client can warn early. */
  bloodMoon: boolean;
}

export interface Landmark {
  id: string;
  kind: 'boss_lair';
  name: string;
  x: number; // tile
  y: number;
  /** Boss lair: the boss is alive. */
  active: boolean;
}

export interface MarketListing {
  id: string;
  seller: string;
  give: Slot; // held by the server (escrow) while open
  want: Slot;
  created: number; // ms since epoch
  status: 'open' | 'sold';
  buyer?: string;
}

export interface TownInfo {
  id: string;
  name: string;
  mayor: string;
  members: string[]; // usernames, mayor included
  /** The mayor's core level (0 if the mayor has no core). */
  hallLevel: number;
}

export type FxKind = 'dmg' | 'heal' | 'text' | 'telegraph' | 'shot';
export type BannerKind = 'info' | 'level' | 'blood' | 'boss' | 'victory';

// ---------------------------------------------------------------- REST
// POST /api/login      body LoginRequest    -> AuthResponse
// Errors are returned as { ok: false, error } with a Vietnamese message the UI can show as is.
// There is no self-registration: the admin creates accounts (AdminCommand createAccount).

export interface LoginRequest {
  username: string;
  password: string;
}

export type AuthResponse =
  | { ok: true; token: string; username: string; isAdmin: boolean }
  | { ok: false; error: string };

// ---------------------------------------------------------------- Client -> Server

export type AdminCommand =
  | { cmd: 'open' } // open the world: everyone connected enters
  | { cmd: 'close' } // save, then close: everyone goes back to the waiting screen
  | { cmd: 'save' }
  | { cmd: 'kick'; name: string }
  | { cmd: 'autoClose'; value: boolean } // close the world automatically when the admin leaves
  | { cmd: 'setTime'; value: 'day' | 'night' } // testing aid
  | { cmd: 'bloodMoon' } // make tonight a Blood Moon and jump to dusk
  | { cmd: 'spawnBoss' } // (re)spawn the world boss now
  | { cmd: 'give'; name: string; item: ItemId; qty: number } // gift items to a player (events, testing)
  /** Create a player account (USERNAME_RE, PASSWORD_MIN, optional nickname). Reply: toast. */
  | { cmd: 'createAccount'; username: string; password: string; nick?: string }
  /** Set or clear (empty string) any account's nickname. */
  | { cmd: 'setNick'; name: string; nick: string }
  /** Reset any account's password. */
  | { cmd: 'setPassword'; name: string; password: string };

export type C2S =
  /** Own position, sent ~POS_SEND_HZ while moving. Server validates speed + collision, replies `correct` if rejected. */
  | { t: 'pos'; x: number; y: number; a: number }
  /** Hit a node or monster by id with the held item. Server checks range, cooldown, stamina. */
  | { t: 'hit'; id: string }
  | { t: 'craft'; recipe: string }
  /** Place a building. Server checks range, tile, claims, core level, cost (after talents), unique. */
  | { t: 'build'; type: BuildingType; x: number; y: number }
  /** Remove own building (admin: any), refunding DEMOLISH_REFUND of its cost. A chest must be empty. */
  | { t: 'demolish'; id: string }
  | { t: 'select'; slot: number }
  /** Eat / use the item in a slot (food, medical). */
  | { t: 'use'; slot: number }
  /** Swap two inventory slots; same item stacks merge up to maxStack. */
  | { t: 'swap'; from: number; to: number }
  /**
   * channel missing = 'all'. 'town' only reaches town members.
   * "/nick <biệt danh>" sets your own nickname ("/nick" alone clears it) and is not broadcast.
   */
  | { t: 'chat'; text: string; channel?: ChatChannel }
  | { t: 'respawn' }
  // --- chests (owner, owner's town members, admin; within INTERACT_RANGE)
  /** Server replies `container`, then re-sends it whenever the contents change until closed. */
  | { t: 'chestOpen'; id: string }
  | { t: 'chestClose' }
  /** Move a whole inventory stack into the chest (merging); what doesn't fit stays. */
  | { t: 'chestPut'; id: string; invSlot: number }
  /** Move a whole chest stack into the inventory; what doesn't fit stays. */
  | { t: 'chestTake'; id: string; chestSlot: number }
  // --- progression
  /** Upgrade own core one level (within INTERACT_RANGE), paying CORE_LEVELS[next].upgradeCost. */
  | { t: 'coreUpgrade' }
  | { t: 'talent'; id: TalentId }
  /** Refund all talent points (free). */
  | { t: 'talentReset' }
  // --- market (usable anywhere)
  /** Request the listing snapshot; server replies `market`. */
  | { t: 'market' }
  /** Post an offer: `give` is taken from the inventory into escrow. */
  | { t: 'marketPost'; give: Slot; want: Slot }
  /** Accept an open listing: pay `want`, receive `give`. */
  | { t: 'marketBuy'; id: string }
  /** Seller cancels an open listing: `give` comes back. */
  | { t: 'marketCancel'; id: string }
  /** Seller collects `want` from a sold listing, which is then removed. */
  | { t: 'marketClaim'; id: string }
  // --- towns
  /** Create a town; own core must be ≥ TOWN_MIN_CORE_LEVEL; it becomes the town hall. */
  | { t: 'townCreate'; name: string }
  /** Mayor only; the player must be online and not in a town. */
  | { t: 'townInvite'; name: string }
  | { t: 'townAccept'; id: string }
  | { t: 'townDecline'; id: string }
  /** Leave the town. If the mayor leaves, the oldest remaining member becomes mayor; an empty town is removed. */
  | { t: 'townLeave' }
  /** Mayor only. */
  | { t: 'townKick'; name: string }
  | ({ t: 'admin' } & AdminCommand)
  | { t: 'ping'; n: number };

// ---------------------------------------------------------------- Server -> Client

export type S2C =
  /**
   * Sent right after connecting, and to everyone whenever open / adminOnline / online changes.
   * autoClose is only included for the admin.
   */
  | {
      t: 'status';
      username: string;
      isAdmin: boolean;
      open: boolean;
      adminOnline: boolean;
      online: number;
      autoClose?: boolean;
    }
  /** World is open and this player enters it (on connect while open, or when the admin opens it). */
  | {
      t: 'welcome';
      you: string; // own player id
      w: number;
      h: number;
      /** w*h chars, row-major (index y*w+x), each a digit = Terrain value. */
      terrain: string;
      dayFraction: number;
      time: TimeState;
      x: number; // own spawn position
      y: number;
      nodes: NodeState[];
      buildings: BuildingState[];
      me: SelfState;
      landmarks: Landmark[];
      town: TownInfo | null;
    }
  /** ~SNAPSHOT_HZ. Players (including self) and monsters within VIEW_RANGE. */
  | { t: 'snap'; time: TimeState; players: PlayerState[]; monsters: MonsterState[]; me: SelfState }
  /** Node added or its hp changed. */
  | { t: 'node'; node: NodeState }
  | { t: 'nodeGone'; id: string }
  /** Building added or changed (hp, core level, core town). */
  | { t: 'building'; b: BuildingState }
  | { t: 'buildingGone'; id: string }
  /** channel missing = 'all'. `from` is the sender's display name (nickname if set, else username). */
  | { t: 'chat'; from: string; text: string; system?: boolean; channel?: ChatChannel }
  /**
   * Visual effect.
   * dmg / heal: floating number at x,y. text: floating text (e.g. "+3 🪵", "+15 XP"), usually only to the actor.
   * telegraph: warning circle of radius r at x,y for dur seconds (boss slam), then the hit lands.
   * shot: tower projectile from x,y to x2,y2.
   */
  | { t: 'fx'; kind: FxKind; x: number; y: number; amount?: number; text?: string; r?: number; dur?: number; x2?: number; y2?: number }
  /** Server moved the player (rejected move, respawn, admin): client must snap its local position here. */
  | { t: 'correct'; x: number; y: number }
  | { t: 'toast'; text: string; level?: 'info' | 'error' }
  /** Big center-screen announcement: level up, Blood Moon, boss spawned / defeated, raid survived. */
  | { t: 'banner'; kind: BannerKind; text: string; sub?: string }
  /** Sent just before the server closes the socket with a CloseCode. */
  | { t: 'kicked'; reason: string }
  | { t: 'pong'; n: number }
  // --- chests
  /** Contents of the open chest (length = BuildingDef.container). */
  | { t: 'container'; id: string; slots: (Slot | null)[] }
  /** The open chest was closed by the server (destroyed, out of range, access lost). */
  | { t: 'containerClosed'; id: string }
  // --- market
  /** All open listings plus this player's own sold, unclaimed ones. Newest first. */
  | { t: 'market'; listings: MarketListing[] }
  /** Listings changed; a client with the market panel open should send `market` again. */
  | { t: 'marketDirty' }
  // --- towns
  /** Own town info, sent on welcome and whenever it changes (null = no town). */
  | { t: 'town'; town: TownInfo | null }
  /** Invitation to join a town. */
  | { t: 'townInvite'; id: string; name: string; from: string }
  // --- world
  | { t: 'landmark'; lm: Landmark };
