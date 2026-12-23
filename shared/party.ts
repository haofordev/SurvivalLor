/**
 * Playing together (rework phase 8, 2026-12-23). Every number here was chosen by Claude, not approved by the user. No PvP.
 *
 * PARTY
 * - 2..PARTY_MAX online players. Anybody not in a party (or its leader) invites from anywhere (C2S partyInvite); the first accept
 *   creates the party with the inviter as leader. The leader kicks and hands over the lead. Invites last PARTY_INVITE_SEC.
 * - Not saved with the world. A member who disconnects keeps the place for PARTY_OFFLINE_SEC; the lead passes to the member who has
 *   been in longest and is online. One member left = the party ends. Independent of towns.
 * - S2C party: the whole state on every change and about once a second (positions, hp) to its members; null = no party.
 * - Chat channel 'party'.
 *
 * TOGETHER = on the same map (zone string: open world, one dungeon floor, one room), alive, and within PARTY_RANGE tiles of the spot.
 * - Kill XP and class mastery of a kill credited to a member: everyone together gets partyXpShare(n) of what the monster is worth
 *   at THEIR level (killXp per member). n = 1 changes nothing. Raids, towers and minions count for their owner.
 * - Kill quests and the story kill goals count for everyone together. Visit, note, lair and discovery progress: see below.
 * - Loot of normal kills: `loot` of the party (leader sets it). 'killer' = as before; 'turns' = item drops go to the members
 *   together in turn (coins too). Personal rewards (scrolls, lair chests, boss rewards) always stay personal.
 * - Boss and lair rewards ask for a minimum share of the damage. In a party the share is counted for the members together at
 *   the death: the party's damage must reach the minimum once, and each member must have fought or supported (hit, healed, shielded, taunted
 *   or been hit) within PARTY_SUPPORT_SEC. So healers and tanks are paid. Boss hp already grows per player.
 * - Discovery: a location a member finds becomes known to the whole party (own XP / story count only for the finder and those
 *   together with them). Explored map cells of members together are explored for all of them, saved per player.
 * - Lairs / dungeons: E at the entrance works as before; the party frame shows who is inside where.
 *
 * PARTY QUESTS ("Nhiệm vụ nhóm")
 * - A quest giver NPC or the party panel shows PARTY_QUEST_OFFERS offers per world day (made from the day and the party's levels; needs
 *   PARTY_QUEST_MIN members online). The leader starts one at a time; progress is pooled over all members wherever they are.
 * - Goals: hunt (monsters of a zone the members can enter), elites, lair (clear any lair of danger d), zoneBoss, gather (materials
 *   picked from nodes after the start). Amounts scale with the member count at the start.
 * - Finished: everybody in the party who gave ≥ PARTY_QUEST_MIN_SHARE of 1 / members gets the reward for their level. Each player is
 *   paid at most PARTY_QUEST_PER_DAY party quests per world day. Lasts until finished, dropped by the leader, or PARTY_QUEST_DAYS days.
 *
 * SHARING ONE BUILDING ("Chia sẻ công trình")
 * - Any own building with a use (crafting building, storage, bed, cooking or water structure, pen, plot) can be opened to more people
 *   than the house rights allow, or closed to fewer, without changing its owner: BuildingShare, C2S buildingShare.
 *     'house'   = the house rights decide (default)
 *     'private' = only the owner
 *     'party'   = house rights + the members of the owner's current party
 *     'all'     = everybody
 *   `guests` (account keys) may always use it, in every mode. Use = craft, open, put, take, sleep, cook. Never: pick up, demolish, move, share.
 * - Somebody who may use a building inside the house may also come into the house (as 'visit').
 *
 * BUILDING TOGETHER ("Góp nguyên liệu")
 * - The house and crafting buildings keep a fund for their next level: anybody who may use the building (house: 'use' right)
 *   puts in materials it still needs (C2S fundGive). The upgrade takes the fund first, the rest from the upgrader's bag; the levels asked
 *   of the owner stay. The fund is never paid back to others; demolishing returns half of it like the rest of the price.
 * - Giving pays XP: fundXp. Materials put in by the owner pay nothing.
 */
import type { Cost, MonsterKind, NodeKind } from './types';
import type { ZoneId } from './zones';

export const PARTY_MAX = 5;
export const PARTY_INVITE_SEC = 60;
export const PARTY_OFFLINE_SEC = 300;
export const PARTY_RANGE = 40;
export const PARTY_SUPPORT_SEC = 30;

/** Part of a kill's XP each of `n` members together gets. The sum grows with n (1, 1.4, 1.74, 2.04, 2.3): company pays. */
const XP_SHARE = [1, 0.7, 0.58, 0.51, 0.46];
export function partyXpShare(n: number): number {
  return XP_SHARE[Math.max(1, Math.min(PARTY_MAX, n)) - 1]!;
}

export type PartyLoot = 'killer' | 'turns';
export const PARTY_LOOT_NAME: Record<PartyLoot, string> = { killer: 'Ai hạ người đó nhặt', turns: 'Chia lần lượt' };

export interface PartyMemberView {
  key: string;
  name: string;
  level: number;
  cls: string | null;
  online: boolean;
  dead: boolean;
  hp: number;
  maxHp: number;
  /** World tile position (inside a dungeon, lair or building: its entrance). */
  x: number;
  y: number;
  /** Where they are when not in the open world, e.g. "Hầm ngục tầng 3". */
  place?: string;
  /** On the receiver's map and within PARTY_RANGE. */
  together: boolean;
}

export interface PartyView {
  id: string;
  leader: string; // key
  loot: PartyLoot;
  members: PartyMemberView[];
  quest: PartyQuestView | null;
  /** Only when no quest runs and PARTY_QUEST_MIN members are online. */
  offers: PartyQuestDef[];
  /** Party quests the receiver can still be paid for today. */
  paidLeft: number;
}

// ---------------------------------------------------------------- Party quests

export type PartyQuestKind = 'hunt' | 'elites' | 'lair' | 'zoneBoss' | 'gather';
export interface PartyQuestDef {
  /** "<world day>:<index>". */
  id: string;
  kind: PartyQuestKind;
  title: string;
  desc: string;
  zone?: ZoneId;
  monster?: MonsterKind;
  node?: NodeKind;
  /** lair: at least this danger. */
  danger?: number;
  count: number;
}
export interface PartyQuestView {
  def: PartyQuestDef;
  progress: number;
  /** Member key → what they added. */
  given: Record<string, number>;
  /** Last world day it lasts. */
  untilDay: number;
}
export const PARTY_QUEST_OFFERS = 3;
export const PARTY_QUEST_MIN = 2;
export const PARTY_QUEST_PER_DAY = 3;
export const PARTY_QUEST_DAYS = 3;
/** Of an equal part (progress / members). */
export const PARTY_QUEST_MIN_SHARE = 0.3;
export const PARTY_QUEST_NAME: Record<PartyQuestKind, string> = { hunt: 'Săn quái', elites: 'Săn tinh anh', lair: 'Dọn ổ quái', zoneBoss: 'Hạ chúa vùng', gather: 'Gom tài nguyên' };

const COUNT: Record<PartyQuestKind, [base: number, perMember: number]> = { hunt: [10, 10], elites: [1, 2], lair: [1, 0], zoneBoss: [1, 0], gather: [40, 40] };
export function partyQuestCount(kind: PartyQuestKind, members: number): number {
  const [b, m] = COUNT[kind];
  return b + m * members;
}
const WEIGHT: Record<PartyQuestKind, number> = { hunt: 1, elites: 1.2, gather: 0.8, lair: 2, zoneBoss: 2.5 };
/** Reward of one member at `level`. */
export function partyQuestReward(kind: PartyQuestKind, level: number): { xp: number; coins: number; essence: number } {
  const w = WEIGHT[kind];
  return { xp: Math.round(w * (80 + 22 * level)), coins: Math.round(w * (15 + 3 * level)), essence: kind === 'lair' || kind === 'zoneBoss' ? 2 : 1 };
}

// ---------------------------------------------------------------- One building, more people

export type ShareMode = 'house' | 'private' | 'party' | 'all';
export interface BuildingShare {
  mode: ShareMode;
  /** Account keys that may always use it. At most SHARE_GUESTS_MAX. */
  guests: string[];
}
export const SHARE_GUESTS_MAX = 20;
export const SHARE_MODE_NAME: Record<ShareMode, string> = { house: 'Theo quyền nhà', private: 'Chỉ mình tôi', party: 'Thêm tổ đội', all: 'Mọi người' };

/** May `key` use the building? `house` = the house rights give them 'use' (hasRight). The owner always may. */
export function mayUse(share: BuildingShare | undefined, ownerKey: string, key: string, house: boolean, sameParty: boolean): boolean {
  if (key === ownerKey || share?.guests.includes(key)) return true;
  switch (share?.mode ?? 'house') {
    case 'private':
      return false;
    case 'all':
      return true;
    case 'party':
      return house || sameParty;
    default:
      return house;
  }
}

// ---------------------------------------------------------------- Fund of the next level

/** What a next level at `cost` still lacks with `fund` in it. */
export function fundMissing(cost: Cost, fund: Cost | undefined): Cost {
  const out: Cost = {};
  for (const [k, n] of Object.entries(cost) as [keyof Cost, number][]) {
    const left = n - (fund?.[k] ?? 0);
    if (left > 0) out[k] = left;
  }
  return out;
}
/** XP for giving `units` items (coins do not count) to somebody else's building. */
export function fundXp(units: number): number {
  return Math.ceil(units / 4);
}
