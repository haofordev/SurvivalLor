/**
 * What the non-human peoples say (races rework, 2026-12-23): own greetings, places, stories, tips and rumours per race, reputation lines,
 * and the rulers (raceRulers.ts). Terms and names: raceVoice.ts. Texts: raceWood.ts, raceDusk.ts, raceTide.ts. Humans never get here.
 */
import { CELESTIAL, ATLANTEAN, LAMIA } from './raceTide';
import { DEMON, DRAGONKIN, UNDEAD, VAMPIRE } from './raceDusk';
import { DWARF, ELF, FAIRY, GOBLIN, SLIME } from './raceWood';
import { LAYERS, factionOfZone, layerOfZone, raceHour, repRank } from '../../../shared/index';
import type { LineCtx } from '../npcLines';
import { RULERS, type RulerTalk } from './raceRulers';
import { VOICES, folkOf, rulerOf, type FolkId } from './raceVoice';

export interface FolkTalk {
  /** First meetings / from friends on. */
  hello: string[];
  again: string[];
  /** To a player of the same people. */
  kin: string;
  /** About their own country: only inside a zone of their faction. */
  place: string[];
  origin: string[];
  past: string[];
  secret: string;
  dream: string;
  mood: string[];
  work: string[];
  /** Openers: the hint follows. */
  rumor: string[];
  /** Reputation wary or worse / honoured or better. */
  low: string[];
  high: string[];
  /** While a guest in another settlement ({visiting}). */
  away: string[];
  /** The envoy outside the gate, to people of bad reputation. */
  envoy: string;
}
export const BY_RACE: Record<FolkId, FolkTalk> = {
  elf: ELF, fairy: FAIRY, dwarf: DWARF, goblin: GOBLIN, slime: SLIME, dragonkin: DRAGONKIN, undead: UNDEAD, vampire: VAMPIRE, demon: DEMON,
  lamia: LAMIA, atlantean: ATLANTEAN, celestial: CELESTIAL,
};

/** Lines of the speaker's people; null for humans, whose talk never changes because of the tables here. */
export function folkTalk(c: LineCtx): FolkTalk | null {
  const f = folkOf(c);
  return f && BY_RACE[f];
}
/** Lines of a ruler (a human one too); null for everybody else and for a ruler in love. */
export function rulerTalk(c: LineCtx): RulerTalk | null {
  const f = rulerOf(c);
  return f && RULERS[f];
}
export function repute(c: LineCtx): 'low' | 'high' | null {
  const r = c.rep === undefined ? null : repRank(c.rep).id;
  return r === 'hostile' || r === 'wary' ? 'low' : r === 'honoured' || r === 'exalted' ? 'high' : null;
}
/** The settlement stands in the country of the speaker's people. */
export function atHome(c: LineCtx): boolean {
  return !!c.faction && factionOfZone(c.zone) === c.faction;
}
/** The shared night lines (dark, stars, zombies outside) fit the speaker: humans always; others under the open sky and awake by day. */
export function fearsNight(c: LineCtx): boolean {
  const f = folkOf(c);
  return !f || (LAYERS[layerOfZone(c.zone)].sky && raceHour(6, f) === 6);
}
/** The shared lines a non-human may say: `not` = indices that speak of human things or of the sky. Humans get the very same list. */
export function forFolk<T>(c: LineCtx, list: T[], not: readonly number[] = []): T[] {
  if (!not.length || !folkOf(c)) return list;
  const out = list.filter((_, i) => !not.includes(i));
  return out.length ? out : list;
}
/** An exclamation of the people now and then, before a shared line. */
export function oh(c: LineCtx): string | null {
  const f = folkOf(c);
  return f && !c.romance && c.n % 3 === 1 ? VOICES[f].oh[(c.n / 3 | 0) % VOICES[f].oh.length]! : null;
}
