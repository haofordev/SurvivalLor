/**
 * Body, skin and hair of an NPC (rework phase 7): the single source for the map figure (game/npcs.ts) and the portrait
 * (ui/portrait.ts), so both show the same person. Gender and age come from npcPersona; the rest is stable per id.
 */
import { npcHash, npcPersona, type Look, type NpcAgeGroup, type NpcRole } from '../../../../shared/index';

export interface NpcLookIn { id: string; name: string; role: NpcRole; look: number }

/** LOOK_HAIR_COLORS index of white / grey hair. */
export const GREY_HAIR = 6;

// Indices into LOOK_HAIRS (0 short / bob, 1 buzz, 2 messy, 3 ponytail, 4 long, 5 bun, 6 braid, 7 bald) and LOOK_HAIR_COLORS.
const HAIR: Record<'m' | 'f', Record<NpcAgeGroup, number[]>> = {
  m: { young: [0, 2, 0, 3, 2, 1, 4, 5], middle: [0, 1, 2, 0, 3, 7, 4, 0], old: [0, 7, 4, 1, 0, 5, 7, 4] },
  f: { young: [4, 0, 3, 6, 5, 2, 4, 0], middle: [5, 0, 4, 3, 6, 0, 5, 4], old: [5, 0, 5, 6, 0, 5, 4, 0] },
};
/** Natural colours first: middle-aged people use the first 6, dark skins the first 4. */
const COLORS = [0, 1, 0, 2, 5, 1, 3, 7, 0, 4, 2, 1];
const SKINS = [1, 0, 2, 1, 3, 0, 2, 4, 1, 5];

/** How old the NPC looks: an elder always looks old. */
export function npcLooksAge(n: NpcLookIn): NpcAgeGroup {
  return n.role === 'elder' ? 'old' : npcPersona(n).ageGroup;
}

export function npcLook(n: NpcLookIn): Look {
  const p = npcPersona(n);
  const age = npcLooksAge(n);
  const h = npcHash(`look|${n.id}|${n.name}`) + (n.look | 0);
  const skin = SKINS[h % SKINS.length]!;
  let hair = HAIR[p.gender][age][(h >>> 5) % HAIR[p.gender][age].length]!;
  // Under a hood: no tail, braid or long hair sticking through it.
  if ((n.role === 'scout' || n.role === 'summoner') && hair >= 3 && hair <= 6) hair = 0;
  return {
    body: p.gender,
    skin,
    hair,
    hairColor: age === 'old' ? GREY_HAIR : COLORS[(h >>> 9) % (skin >= 4 ? 4 : age === 'middle' ? 6 : COLORS.length)]!,
  };
}
