/**
 * Body, skin and hair of an NPC (rework phase 7): the single source for the map figure (game/npcs.ts) and the portrait
 * (ui/portrait.ts), so both show the same person. Gender and age come from npcPersona; the rest is stable per id.
 */
import { RACES, npcHash, npcPersona, type Look, type NpcAgeGroup, type PersonaSource, type RaceId } from '../../../../shared/index';

export interface NpcLookIn extends PersonaSource { look: number }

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

/** Hair styles of the races that do not follow HAIR (same indices). Undead have little left; elves and celestials wear it long. */
const RACE_HAIR: Partial<Record<RaceId, Record<'m' | 'f', number[]>>> = {
  elf: { m: [4, 3, 4, 6, 0, 4, 3, 2], f: [4, 6, 4, 3, 5, 4, 6, 4] },
  goblin: { m: [7, 2, 1, 7, 3, 2, 7, 5], f: [3, 5, 2, 6, 3, 0, 5, 2] },
  dwarf: { m: [7, 0, 1, 3, 7, 2, 5, 0], f: [5, 0, 5, 3, 5, 0, 2, 5] },
  slime: { m: [0, 2, 0, 2, 4, 0, 2, 3], f: [4, 0, 3, 5, 4, 0, 4, 3] },
  undead: { m: [7, 7, 4, 2, 7, 1, 7, 4], f: [4, 2, 4, 6, 7, 0, 4, 5] },
  vampire: { m: [0, 3, 4, 0, 2, 3, 0, 4], f: [4, 5, 0, 4, 6, 4, 3, 5] },
  lamia: { m: [4, 7, 3, 4, 6, 7, 2, 4], f: [4, 6, 4, 3, 4, 6, 5, 4] },
  celestial: { m: [4, 0, 3, 4, 2, 0, 4, 3], f: [4, 5, 4, 6, 3, 4, 0, 4] },
};

/** How old the NPC looks: an elder always looks old. */
export function npcLooksAge(n: NpcLookIn): NpcAgeGroup {
  return n.role === 'elder' ? 'old' : npcPersona(n).ageGroup;
}

export function npcLook(n: NpcLookIn): Look {
  const p = npcPersona(n);
  const age = npcLooksAge(n);
  const h = npcHash(`look|${n.id}|${n.name}`) + (n.look | 0);
  const race = n.race && n.race !== 'human' ? n.race : undefined;
  const skin = race ? h % RACES[race].skins.length : SKINS[h % SKINS.length]!;
  const styles = (race && RACE_HAIR[race]?.[p.gender]) || HAIR[p.gender][age];
  let hair = styles[(h >>> 5) % styles.length]!;
  // Under a hood: no tail, braid or long hair sticking through it.
  if ((n.role === 'scout' || n.role === 'summoner') && hair >= 3 && hair <= 6) hair = 0;
  // Their own palettes (raceBody.ts) have no unnatural colour: use all of it but the grey.
  if (race) return { race, body: p.gender, skin, hair, hairColor: age === 'old' && race !== 'slime' ? GREY_HAIR : [0, 1, 2, 3, 4, 5, 7][(h >>> 9) % 7]! };
  return {
    body: p.gender,
    skin,
    hair,
    hairColor: age === 'old' ? GREY_HAIR : COLORS[(h >>> 9) % (skin >= 4 ? 4 : age === 'middle' ? 6 : COLORS.length)]!,
  };
}
