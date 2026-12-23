/**
 * Party members on the screen (shared/party.ts): where each of the others is right now, for the edge arrows, the minimap and the
 * big map. Members in sight move with their snapshot position, the rest with the position of S2C party (about once a second).
 */
import { CLASSES } from '../../../shared/index';
import type { ClassId, PartyMemberView } from '../../../shared/index';
import type { PlayerView } from './entities';

/** Names, dots, arrows and chat lines of the own party. */
export const PARTY_COLOR = '#5fe0d0';

export interface PartySpot {
  key: string;
  name: string;
  icon: string;
  x: number;
  y: number;
  dead: boolean;
  /** Inside a dungeon, lair or building: x / y are its entrance. */
  place?: string;
}

export interface PartyScene {
  /** The other members (empty without a party) and their account keys. */
  readonly party: readonly PartyMemberView[];
  readonly partyKeys: ReadonlySet<string>;
}

export const classIcon = (cls: string | null | undefined): string => (cls && CLASSES[cls as ClassId]?.icon) || '❔';

/** `sameMap`: a dungeon floor or a room, where only members in sight can be placed. */
export function partySpots(sc: PartyScene & { players: ReadonlyMap<string, PlayerView> }, sameMap: boolean): PartySpot[] {
  if (!sc.party.length) return [];
  const seen = new Map<string, PlayerView>();
  for (const p of sc.players.values()) if (!p.npc && sc.partyKeys.has(p.state.name.toLowerCase())) seen.set(p.state.name.toLowerCase(), p);
  const out: PartySpot[] = [];
  for (const m of sc.party) {
    const p = seen.get(m.key);
    if (!p && (sameMap || !m.online)) continue;
    out.push({ key: m.key, name: m.name, icon: classIcon(m.cls), x: p ? p.x : m.x + 0.5, y: p ? p.y : m.y + 0.5, dead: p ? p.state.dead : m.dead, place: p ? undefined : m.place });
  }
  return out;
}
