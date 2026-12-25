/**
 * What NPCs say (rework phase 7, shared/npcSocial.ts): greeting, topics, gifts, dating scenes. Pure text: the tables are in
 * lines/*.ts (voice.ts: address terms and placeholders), the rules live in social.ts and npcs.ts. Lines differ by personality (trait), place (zone, settlement kind) and relationship.
 */
import type { DatePlanId, DateTone, GiftTaste, ItemId, NpcMood, NpcPersona, NpcRole, NpcTopic, RaceId, Romance, ZoneId, FactionId } from '../../shared/index';
import { dateScene, reactionText } from './lines/dates';
import { eventText, giftText } from './lines/events';
import { greeting as greetingText } from './lines/greet';
import { placeLine } from './lines/place';
import { selfLine } from './lines/self';
import { moodLine, rumorLine } from './lines/talk';
import { workLine } from './lines/work';

/** Everything a line may depend on. */
export interface LineCtx {
  /** Player's display name. */
  player: string;
  npc: { id: string; name: string; role: NpcRole };
  persona: NpcPersona;
  /** relLevel(points) 0..4. */
  level: number;
  romance?: Romance;
  locName: string;
  zone: ZoneId;
  /** Settlement kind (atlas MapLocation.kind). */
  place: string;
  night: boolean;
  hour: number;
  day: number;
  /** Weather id (survival.ts). */
  weather: string;
  /** This settlement was attacked last night. */
  raided?: boolean;
  /** World days since the last contact (0 = today). */
  since: number;
  /** Rotates lines: grows with every talk to this NPC. */
  n: number;
  /** The NPC's people (missing = human: only the shared tables speak). */
  race?: RaceId;
  faction?: FactionId;
  /** The player's reputation with that faction. */
  rep?: number;
  /** The player's people (missing = human). */
  you?: RaceId;
  /** Name of the settlement a travelling NPC is a guest in (locName and zone stay home). */
  visiting?: string;
  /** Envoy outside the gate: takes tribute. */
  envoy?: boolean;
}
export interface Line { text: string; mood: NpcMood }
export interface DateScript { scene: string; say: string; mood: NpcMood; /** Exactly 3, different tones. */ replies: { text: string; tone: DateTone }[] }

/** First line of a talk. `quest`: a quest to turn in / to offer. */
export function greeting(c: LineCtx, quest: 'ready' | 'offer' | null): Line { return greetingText(c, quest); }
/** `rumor` topic: the hint text is given (place, direction, distance) or null = knows nothing new. */
export function topicLine(c: LineCtx, topic: NpcTopic, rumor?: { hint: string; marked: boolean } | null): Line {
  switch (topic) {
    case 'mood': return moodLine(c);
    case 'place': return placeLine(c);
    case 'work': return workLine(c);
    case 'self': return selfLine(c);
    case 'rumor': return rumorLine(c, rumor);
  }
}
export function giftLine(c: LineCtx, taste: GiftTaste, item: ItemId): Line { return giftText(c, taste, item); }
/** Something refused or done: courting, favors, date edges. */
export type SocialEvent = 'confess' | 'promise' | 'breakup' | 'keepsake' | 'care' | 'dateEndGood' | 'dateEndOk' | 'dateEndBad' | 'dateBroken' | 'levelUp' | 'workshop' | 'train';
export function eventLine(c: LineCtx, ev: SocialEvent): Line { return eventText(c, ev); }
/** Scene `step` (1..DATE_SCENES) of a date; deterministic for (npc, plan, step, seed). */
export function dateScript(c: LineCtx, plan: DatePlanId, step: number, seed: number): DateScript { return dateScene(c, plan, step, seed); }
/** Reaction to a reply: liked / other / disliked. */
export function dateReaction(c: LineCtx, how: 'liked' | 'other' | 'disliked'): Line { return reactionText(c, how); }
