/**
 * What the own player knows about the civilizations and the gods (S2C rep, tension, faith, spots): shared by the peoples and faith
 * panels, the HUD, NPC prices and the zone banner. A module store, because every map switch builds a new Game while the reputation
 * stays the same; login as somebody else resets it.
 */
import { FACTIONS, FACTION_ORDER, FAVOUR_DAY, GODS, repRank, startRep } from '../../../shared/index';
import type { BlessingDef, FactionId, FaithView, GodId, RaceId, RepRank, RepSource, S2C, SpotState, TensionView, ZoneId } from '../../../shared/index';

export interface Civ {
  user: string;
  rep: Partial<Record<FactionId, number>>;
  today: Partial<Record<FactionId, Partial<Record<RepSource, number>>>>;
  tension: TensionView[];
  faith: FaithView | null;
  /** performance.now() of `faith` (its `ready` counts down from there). */
  faithAt: number;
  /** Shrines, trial grounds, altars and seals of the layer shown. */
  spots: SpotState[];
  /** The race of the character (starting reputation until the server has spoken). */
  race: RaceId;
  /** Bumped on every change (panel signatures). */
  v: number;
}
const empty = (user: string): Civ => ({ user, rep: {}, today: {}, tension: [], faith: null, faithAt: 0, spots: [], race: 'human', v: 0 });
export let civ: Civ = empty('');

export function civFor(user: string, race: RaceId | undefined): Civ {
  if (civ.user !== user) civ = empty(user);
  civ.race = race ?? 'human';
  return civ;
}
export const repOf = (f: FactionId): number => civ.rep[f] ?? startRep(f, civ.race);

export interface RepNews {
  f: FactionId;
  n: number;
  why: string;
}
/** Takes the new values in; `ranks` are the factions whose rank changed (none on the first message). */
export function onRep(m: Extract<S2C, { t: 'rep' }>): { change: RepNews | null; ranks: { f: FactionId; rank: RepRank; up: boolean }[] } {
  const first = !Object.keys(civ.rep).length;
  const ranks: { f: FactionId; rank: RepRank; up: boolean }[] = [];
  for (const f of FACTION_ORDER) {
    const v = m.rep[f];
    if (v === undefined) continue;
    const was = repRank(repOf(f));
    const now = repRank(v);
    if (!first && was.id !== now.id) ranks.push({ f, rank: now, up: now.at > was.at });
    civ.rep[f] = v;
  }
  if (m.today) civ.today = m.today;
  civ.v++;
  return { change: m.change ? { f: m.change.f, n: m.change.n, why: m.change.why } : null, ranks };
}

/** Blessings the player triggers with the key; the others work by themselves while active. */
const SELF_WORKING = new Set(['second_dawn']);
export const isUsable = (b: BlessingDef): boolean => b.cooldown > 0 && !SELF_WORKING.has(b.id);
export function blessingOf(id: string | null | undefined): { god: GodId; def: BlessingDef } | null {
  if (!id) return null;
  for (const g of Object.values(GODS)) for (const def of g.blessings) if (def.id === id) return { god: g.id, def };
  return null;
}
export function blessingLeft(now: number): number {
  return civ.faith ? Math.max(0, civ.faith.ready - (now - civ.faithAt) / 1000) : 0;
}
export const favourOf = (g: GodId): number => civ.faith?.favour[g] ?? 0;
export const rankOf = (g: GodId): number => civ.faith?.rank[g] ?? 0;
export const favourLeft = (): number => Math.max(0, FAVOUR_DAY - (civ.faith?.today ?? 0));

/** "🏰 Vương Quốc Loài Người" */
export const factionLabel = (f: FactionId): string => `${FACTIONS[f].icon} ${FACTIONS[f].name}`;
export function factionOf(z: ZoneId): FactionId | null {
  return FACTION_ORDER.find((f) => FACTIONS[f].zones.includes(z)) ?? null;
}
