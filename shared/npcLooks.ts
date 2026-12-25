/*
 * How every NPC looks (character rework 2026-12-25, docs/CHARACTER_SPEC.md §6). Pure functions of what NpcSite and NpcState both carry
 * (id, name, role, look, race, g, ages): the same person on every client, after a restart, a reconnect or a visit indoors. Nothing is saved.
 *
 * - Important people have looks written by hand: RULERS (np_<faction>_ruler), ENVOYS (np_<faction>_envoy), ELDERS (elders of human places).
 * - Everybody else is put together from lists: clothes by the kind of work (GROUP) and the people (CLOTH), head and apron by the trade (HATS, APRONS).
 * - No twins next to each other: the server numbers the people of a settlement (numberNpcs → NpcSite.look), sorted by trade, and cloth, cut, hat
 *   and hair each take turns by that number. So two people of one trade never share cloth colour and hat (test-npc-looks.ts).
 * - The trade stays readable: apron, tools and hats are drawn by the client (art/npcOutfits.ts) from NpcDress; without a dress it draws the
 *   first entry of every list, as before this rework.
 *
 * More variety = one more entry in a list. The order of a list matters to nobody, but changing it changes faces people may know.
 */
import type { NpcRole } from './atlas';
import { RACE_FEATURES, type OutfitArt, type OutfitCut } from './appearance';
import { FACTIONS, type FactionId } from './factions';
import { npcHash, npcPersona, type NpcAgeGroup, type NpcTrait, type PersonaSource } from './npcSocial';
import { RACES, type RaceId } from './races';
import { LOOK_SKINS } from './classes';
import type { Look } from './types';

export interface NpcLookIn extends PersonaSource {
  look: number;
  /** Where they live: guards of one place wear one livery. */
  loc?: string;
}

// ---------------------------------------------------------------- what the painter gets

export type NpcHat =
  | 'none' | 'wrap' | 'kerchief' | 'flatcap' | 'feathercap' | 'furhat' | 'straw' | 'toque' | 'roundcap' | 'turban' | 'fez' | 'plumed' | 'beret' | 'peaked' | 'tricorn' | 'tophat'
  | 'pointed' | 'mortar' | 'pith' | 'hardhat' | 'nurse' | 'kettle' | 'nasal' | 'crest' | 'coif' | 'hood'
  // these leave the hair free
  | 'headband' | 'circlet' | 'crown' | 'goggles' | 'phones' | 'flowers';
export type NpcAccShape = 'glasses' | 'eyepatch' | 'scarf' | 'necklace' | 'earrings' | 'pearls' | 'satchel' | 'bow';
export interface NpcAcc { shape: NpcAccShape; main: string; trim: string }
/** The clothes of an NPC: an outfit recipe plus the signs of the trade. */
export interface NpcDress extends OutfitArt {
  hat: NpcHat;
  hatMain: string;
  hatTrim: string;
  /** Apron, tabard, vest or stole of the trade. */
  apron?: string;
  acc?: NpcAcc[];
}

// ---------------------------------------------------------------- lists

/** Index into LOOK_HAIR_COLORS: grey, white. */
export const GREY_HAIR = 6;
const WHITE_HAIR = 12;
/** The older hair style (0..7) closest to each of LOOK_HAIRS, for painters that know only those (ui/portrait). */
export const HAIR_KIN = [0, 1, 2, 3, 4, 5, 6, 7, 6, 0, 2, 0, 1, 5, 0, 4, 3, 2, 4, 0];

type Ages = Record<NpcAgeGroup, number[]>;
/** Indices into LOOK_HAIRS. */
const HAIR: Record<'m' | 'f', Ages> = {
  m: { young: [0, 17, 14, 3, 2, 12, 11, 9, 16, 10, 18], middle: [14, 0, 11, 16, 1, 10, 12, 2, 7], old: [7, 11, 16, 4, 1, 14] },
  f: { young: [4, 8, 19, 3, 15, 13, 6, 18, 9, 5, 14, 10, 16], middle: [5, 15, 19, 16, 6, 14, 18, 10, 4], old: [5, 16, 19, 6, 15] },
};
const RACE_HAIR: Partial<Record<RaceId, Record<'m' | 'f', number[]>>> = {
  elf: { m: [4, 18, 16, 15, 11, 6, 3], f: [4, 18, 15, 8, 6, 9, 5, 16] },
  fairy: { m: [2, 17, 0, 14, 10, 18], f: [13, 15, 8, 19, 18, 10, 9, 3] },
  goblin: { m: [7, 17, 12, 1, 3, 2, 10], f: [13, 3, 17, 8, 5, 12, 6] },
  dwarf: { m: [7, 11, 3, 1, 6, 12, 16], f: [8, 5, 6, 15, 19, 13, 16] },
  slime: { m: [0, 2, 4, 14, 9], f: [4, 0, 15, 3, 19, 8] },
  undead: { m: [7, 4, 12, 2, 1, 11], f: [4, 15, 2, 6, 9, 16] },
  vampire: { m: [11, 16, 4, 14, 15, 18], f: [4, 5, 15, 18, 9, 6, 13] },
  lamia: { m: [4, 11, 6, 7, 3, 16], f: [4, 6, 9, 15, 18, 8, 5] },
  celestial: { m: [15, 4, 14, 0, 18, 11], f: [15, 5, 4, 6, 18, 9] },
};
/** Long and loose styles, which would come out through a hood. */
const LONG_HAIR = new Set([3, 4, 5, 6, 8, 9, 13, 15, 18, 19]);
const HOODED = new Set<NpcHat>(['hood', 'coif']);
/** Natural hair first; every so often black, copper. Dark skins take the first four. */
const HAIR_COLORS = [0, 1, 8, 2, 1, 0, 5, 3, 13, 2, 4, 7];
const SKINS = [1, 0, 2, 1, 3, 0, 2, 4, 1, 5];
/** The resting face follows the character people meet when they talk (LOOK_FACES). */
const FACE: Record<NpcTrait, number> = { cheerful: 2, gruff: 3, shy: 5, calm: 0, playful: 4, stern: 1, dreamy: 5, practical: 0 };
const BEARD: Ages = { young: [0, 0, 1, 0, 3, 0, 0, 2], middle: [2, 4, 1, 3, 0, 4, 2, 5], old: [4, 5, 2, 4, 5] };
/** Marks (LOOK_MARKS) by what life did to them. */
const TOUGH = new Set<NpcRole>(['guard', 'hunter', 'instructor', 'captain', 'explorer', 'scout']);

type Group = 'work' | 'learned' | 'rich' | 'wild';
const GROUP: Record<NpcRole, Group> = {
  guard: 'wild', hunter: 'wild', scout: 'wild', explorer: 'wild', smith: 'work', farmer: 'work', engineer: 'work', carpenter: 'work', cook: 'work', radio: 'work', innkeeper: 'work',
  medic: 'learned', alchemist: 'learned', instructor: 'learned', enchanter: 'learned', summoner: 'learned', elder: 'learned', trader: 'rich', quest: 'rich', captain: 'rich',
};
/** Cut and pattern, e.g. 'coat2'. */
type Cut = `${OutfitCut}${0 | 1 | 2 | 3}`;
interface Cloth { work: Cut[]; learned: Cut[]; rich: Cut[]; wild: Cut[]; main: string[]; trim: string[]; under: string[] }
/** Twelve cloth colours each, neighbours in the list far apart. Trims are lighter or darker than all of them. */
const CLOTH: Record<RaceId, Cloth> = {
  human: {
    work: ['tunic0', 'tunic1', 'coat0', 'tunic3'], learned: ['gown2', 'coat1', 'coat3'], rich: ['noble0', 'coat2', 'gown1', 'noble1'], wild: ['coat0', 'tunic0', 'wrap1', 'coat3'],
    main: ['#7a4a30', '#3f6a8a', '#6a7a3a', '#9a4438', '#4a4a62', '#b08a4a', '#2f6a5a', '#7a4a72', '#8a8074', '#c06a34', '#33506a', '#5a3a2c'],
    trim: ['#e0c890', '#e8e0cc', '#d8a848', '#c8d0c0'], under: ['#efe4cc', '#d8ccb0', '#c8d0d8', '#e4e0d0'],
  },
  elf: {
    work: ['leaf0', 'leaf2', 'tunic0', 'leaf1'], learned: ['leaf1', 'gown2', 'leaf3'], rich: ['leaf3', 'gown3', 'leaf1'], wild: ['leaf0', 'leaf2', 'wrap1'],
    main: ['#4f7a3a', '#8a6a3a', '#2f6a6a', '#a8b060', '#5a4a7a', '#7a9a70', '#a05a3a', '#34563a', '#4a7a9a', '#c8b070', '#6a4a3a', '#8a9aa0'],
    trim: ['#f0e0a0', '#e8f0d8', '#d8b050', '#cfe8e0'], under: ['#f0ecd8', '#dfe8c8', '#e8dcc0', '#d8e4e4'],
  },
  fairy: {
    work: ['leaf2', 'leaf3'], learned: ['gown3', 'leaf1', 'leaf2'], rich: ['leaf3', 'gown3', 'leaf2'], wild: ['leaf2', 'leaf0'],
    main: ['#d87aa8', '#5a9ad0', '#e0b04a', '#7a5ab0', '#58a878', '#e07a5a', '#4a6ab0', '#c8a0e0', '#a8c850', '#a84a7a', '#60c0c0', '#e8a0b8'],
    trim: ['#fff0c0', '#f4e4ff', '#e0fff0', '#ffe0ec'], under: ['#fff0f6', '#eafaf0', '#f0ecff', '#fff8e0'],
  },
  dwarf: {
    work: ['tunic2', 'tunic0', 'coat3', 'tunic3'], learned: ['coat3', 'gown2', 'coat1'], rich: ['coat2', 'coat3', 'noble0'], wild: ['coat3', 'wrap1', 'tunic2'],
    main: ['#7a3a2a', '#3f5a7a', '#6a6a3a', '#5a4a52', '#a8642a', '#2f5a4a', '#8a7a5a', '#6a2f4a', '#4a5058', '#94502c', '#3a4a8a', '#7a6248'],
    trim: ['#d8a848', '#c8ccd0', '#e8c060', '#d09060'], under: ['#d8c8a8', '#5a4a40', '#c0b090', '#8a6a4a'],
  },
  goblin: {
    work: ['tunic3', 'tunic0', 'coat0', 'wrap0'], learned: ['coat1', 'tunic3', 'gown2'], rich: ['coat2', 'coat1', 'noble1'], wild: ['tunic3', 'wrap1', 'coat1'],
    main: ['#8a6a3a', '#7a4a6a', '#b0582a', '#4a5a6a', '#a89040', '#6a3a30', '#3a6a68', '#94603a', '#5a4a80', '#c07a3a', '#4a4038', '#a04a4a'],
    trim: ['#e0b040', '#e8d8a0', '#d86a3a', '#a8d060'], under: ['#c8b088', '#8a7a58', '#d8c8a0', '#a89a78'],
  },
  slime: {
    work: ['wrap0', 'gown2', 'wrap1'], learned: ['gown2', 'gown3', 'wrap0'], rich: ['gown0', 'gown3', 'wrap0'], wild: ['wrap1', 'wrap0'],
    main: ['#e8f4fa', '#5a8ad0', '#f0c8d8', '#8a7ae0', '#f0e0a0', '#3f7a9a', '#c0e8c8', '#b080c8', '#4a5a9a', '#f0a890', '#a8d8f0', '#6a9a8a'],
    trim: ['#5a6ac0', '#ffffff', '#f0c860', '#e87aa8'], under: ['#ffffff', '#e0f0f8', '#f8ecf8', '#f0f8e8'],
  },
  dragonkin: {
    work: ['wrap1', 'tunic0', 'wrap0'], learned: ['gown2', 'wrap0', 'coat3'], rich: ['coat3', 'wrap0', 'coat2'], wild: ['wrap1', 'wrap0', 'coat3'],
    main: ['#7a2a20', '#2f4a6a', '#c08a3a', '#3a3238', '#a8502a', '#4a6a5a', '#8a7a68', '#5a2a4a', '#d0b888', '#8a3a34', '#3a5a8a', '#5a4430'],
    trim: ['#f0c060', '#e8d8c0', '#f08a40', '#c8d0d8'], under: ['#e8d8c0', '#3a2420', '#d8c0a0', '#5a4a48'],
  },
  undead: {
    work: ['shroud0', 'tunic3', 'shroud0'], learned: ['shroud0', 'gown2', 'coat1'], rich: ['noble0', 'shroud0', 'coat1'], wild: ['shroud0', 'tunic3', 'coat1'],
    main: ['#4a5268', '#6a5a48', '#3f5a54', '#6a4a5a', '#8a8878', '#3a3a4a', '#5a6a80', '#7a6a58', '#504068', '#4a5a40', '#7a5048', '#2f4458'],
    trim: ['#8fd8c8', '#c8c0a0', '#a8b8f0', '#c0a060'], under: ['#c0b8a4', '#a8a48e', '#9aa0a8', '#b8a890'],
  },
  vampire: {
    work: ['noble0', 'tunic1', 'coat2'], learned: ['coat2', 'gown2', 'noble1'], rich: ['noble1', 'gown1', 'noble0'], wild: ['coat2', 'coat1', 'noble0'],
    main: ['#3a2430', '#7a2038', '#4a4a5a', '#5a2a4a', '#8a7a78', '#2a3048', '#8a4a3a', '#30363a', '#6a4a6a', '#a03040', '#4a3a30', '#5a6a78'],
    trim: ['#d8b0a0', '#d8c890', '#e0d8e0', '#e05a6a'], under: ['#f0e8e4', '#e0d0d4', '#d8d8e0', '#ecdcc8'],
  },
  demon: {
    work: ['coat1', 'tunic0', 'wrap1'], learned: ['gown2', 'coat1', 'coat2'], rich: ['coat2', 'noble1', 'gown1'], wild: ['coat1', 'wrap1', 'coat0'],
    main: ['#4a2850', '#8a2a3a', '#2f3a50', '#a85a3a', '#5a3a2f', '#7a3a7a', '#3a2a34', '#c08048', '#44506a', '#6a2040', '#7a6a70', '#2f5050'],
    trim: ['#f0a040', '#f0d8c0', '#e05a80', '#d8c060'], under: ['#e8d0c0', '#c8a8b0', '#f0e0d0', '#b8a0c0'],
  },
  lamia: {
    work: ['wrap0', 'wrap1', 'wrap2'], learned: ['gown2', 'wrap3', 'wrap0'], rich: ['wrap3', 'wrap2', 'wrap0'], wild: ['wrap1', 'wrap0'],
    main: ['#2f8a84', '#e8d8b0', '#a8482f', '#4a4a8a', '#c89a3a', '#6a8a4a', '#7a3a5a', '#e0705a', '#2f5a6a', '#b8c0a0', '#4a3a4a', '#5a9ab0'],
    trim: ['#e8b840', '#f4ecd0', '#d87a3a', '#8ae0d0'], under: ['#f0e4c4', '#d8f0e8', '#f8f4ec', '#e8e0f0'],
  },
  atlantean: {
    work: ['shell0', 'wrap0', 'shell1'], learned: ['gown2', 'shell1', 'wrap0'], rich: ['shell1', 'gown0', 'wrap0'], wild: ['shell0', 'wrap1'],
    main: ['#2a6a8a', '#e08a70', '#3a9a9a', '#5a4a9a', '#e8d0a8', '#1f4a6a', '#a85a80', '#5ab088', '#8ab0d8', '#34506a', '#c8a050', '#6a7ac8'],
    trim: ['#f0dcc0', '#f8c8b8', '#c8f4f0', '#f0d070'], under: ['#e8fcf4', '#c8ecf0', '#fff0e4', '#dce4fa'],
  },
  celestial: {
    work: ['wrap0', 'gown2', 'tunic0'], learned: ['gown2', 'gown3', 'wrap0'], rich: ['gown0', 'gown2', 'wrap0'], wild: ['wrap0', 'wrap1'],
    main: ['#f4f0e4', '#8aa8d8', '#e8c890', '#c8b0e0', '#d8e8e0', '#5a6aa0', '#f0c8c0', '#a8c8b8', '#b89a68', '#f0e8b0', '#7a8ab0', '#dcd4e8'],
    trim: ['#e0b850', '#ffffff', '#d89a4a', '#6a80c0'], under: ['#ffffff', '#e4ecf8', '#fbf4dc', '#f0e8f8'],
  },
};

type Hat = [NpcHat, string, string];
/** Head wear of a trade; the first one is the classic one. */
export const HATS: Record<NpcRole, Hat[]> = {
  guard: [['kettle', '#a9b3c0', '#6f7986'], ['nasal', '#8f9aa8', '#d0a848'], ['crest', '#b4bcc8', '#8a2432'], ['coif', '#7d858f', '#6f7986'], ['headband', '#5e1822', '#e0b040']],
  smith: [['wrap', '#d02a2a', '#8a1a1a'], ['headband', '#c8b890', '#6b4426'], ['goggles', '#c89040', '#4a2e1a'], ['kerchief', '#4a5a7a', '#e0d8c0']],
  medic: [['nurse', '#eeeae0', '#d02a2a'], ['kerchief', '#f0ece4', '#d02a2a'], ['headband', '#f4f0e8', '#d02a2a'], ['nurse', '#d8e4ea', '#d02a2a']],
  farmer: [['straw', '#e0c060', '#d02a2a'], ['kerchief', '#c85a3a', '#f0e0c0'], ['straw', '#c8a868', '#4a7a9a'], ['flatcap', '#7a6a4a', '#5a4a34'], ['straw', '#d8b04a', '#4f7a46'], ['none', '#e0c060', '#d02a2a']],
  hunter: [['feathercap', '#3f6a34', '#d84a2e'], ['furhat', '#7e6a4a', '#b09a74'], ['feathercap', '#6a4a2c', '#e8e0d0'], ['headband', '#4a5a30', '#c8a060'], ['furhat', '#8a8480', '#d8d4cc']],
  engineer: [['hardhat', '#2f6ac0', '#234e92'], ['hardhat', '#e8b830', '#b08820'], ['goggles', '#c89040', '#4a2e1a'], ['hardhat', '#c84a34', '#8e2f22'], ['flatcap', '#5a6470', '#3e4650']],
  innkeeper: [['toque', '#eeeae0', '#c8c2b4'], ['none', '#eeeae0', '#c8c2b4'], ['kerchief', '#8a2432', '#f0e0c0'], ['beret', '#6a3a2a', '#e0c890']],
  elder: [['none', '#7a7468', '#c8b07a'], ['circlet', '#c8a860', '#6ac0a0']],
  trader: [['turban', '#7a3a94', '#c89a3a'], ['fez', '#a02a34', '#e0b040'], ['turban', '#1f6a8a', '#e8d8a0'], ['beret', '#4a6a3a', '#e0c070'], ['turban', '#b0562a', '#f0d890'], ['tophat', '#3a3036', '#c89a3a']],
  scout: [['hood', '#a8843a', '#7a5e26'], ['hood', '#4a6a50', '#2f4a36'], ['headband', '#8a3a2a', '#e0c890'], ['hood', '#6a5a72', '#4a3c52']],
  radio: [['phones', '#3c4650', '#f07a20']],
  carpenter: [['flatcap', '#8a7a68', '#5c5044'], ['kerchief', '#a8642a', '#f0e0c0'], ['none', '#8a7a68', '#5c5044'], ['flatcap', '#4a5a70', '#34404e'], ['headband', '#c9a878', '#6b4426']],
  alchemist: [['goggles', '#e0b040', '#4a2e1a'], ['pointed', '#4a5a34', '#d89a34'], ['kerchief', '#7a3c2a', '#d8c070'], ['beret', '#3a4a5a', '#8fe0d8']],
  cook: [['roundcap', '#2c2a32', '#d02a2a'], ['toque', '#f0ece4', '#c8c2b4'], ['kerchief', '#3f74a0', '#f0ece4'], ['none', '#2c2a32', '#d02a2a'], ['roundcap', '#f0ece4', '#4f7a46']],
  instructor: [['mortar', '#33384a', '#e0b040'], ['beret', '#6a2434', '#e0b040'], ['none', '#33384a', '#e0b040'], ['mortar', '#4a2a3a', '#d8d0c0']],
  explorer: [['pith', '#efe6cc', '#6b4426'], ['tricorn', '#6a4a30', '#c8a060'], ['goggles', '#c89040', '#5a3a24'], ['kerchief', '#c0503a', '#f0e0c0'], ['pith', '#8a8a5a', '#4a3420']],
  captain: [['peaked', '#eeeae0', '#e0b040'], ['tricorn', '#24304c', '#e0b848'], ['peaked', '#24304c', '#e8e0d0'], ['tricorn', '#5a2430', '#e8c868']],
  enchanter: [['pointed', '#6a3fa8', '#f6dc7a'], ['circlet', '#d8c8f0', '#c08aff'], ['pointed', '#2f4a8a', '#c8e0ff'], ['pointed', '#8a2f5a', '#f6dc7a'], ['none', '#6a3fa8', '#f6dc7a']],
  summoner: [['hood', '#2a2632', '#e6dcc0'], ['hood', '#3a2430', '#d8b888'], ['hood', '#24343a', '#c8e0d8'], ['hood', '#3c3a2c', '#e6dcc0']],
  quest: [['plumed', '#2f4a9a', '#e0b040'], ['beret', '#2f4a9a', '#e0b040'], ['plumed', '#8a2f3a', '#f0e0b0'], ['none', '#2f4a9a', '#e0b040'], ['plumed', '#3a6a4a', '#f0d070'], ['tricorn', '#3a3450', '#e0b040']],
};
/** Apron, tabard, vest or stole; the first one is the classic one. */
export const APRONS: Partial<Record<NpcRole, string[]>> = {
  smith: ['#6b4426', '#4a3a34', '#8a5a34'], medic: ['#eeeae0', '#e0eaf0', '#f4ead8'], farmer: ['#4f7a46', '#4a6284', '#8a6238', '#6a5a78'], carpenter: ['#c9a878', '#a89a80', '#8a6a44'],
  cook: ['#2c2a32', '#eeeae0', '#8a3a34', '#4a6a8a'], innkeeper: ['#eeeae0', '#d8c8a8', '#c8d4d8'], alchemist: ['#d89a34', '#7a5a38', '#a8b8a0'], engineer: ['#f07a20', '#d8c020', '#e04a34'],
  instructor: ['#e0b040', '#8a2432', '#c8d0e0', '#4a8a6a'], trader: ['#8a2432', '#d8a030', '#4a3a72', '#2f6a5a'],
};
/** Tabards of human towns, one per place; the civilizations wear the colour of their faction. */
const LIVERIES = ['#8a2432', '#2f4f8a', '#3a6a44', '#8a6a2a', '#5a3a72', '#2f6a72', '#a0502a'];
const WATER_HATS = new Set<NpcHat>(['straw', 'pith', 'furhat', 'toque']);

// ---------------------------------------------------------------- written by hand

type LookPart = Partial<Omit<Look, 'race' | 'body'>>;
interface Portrait { look: LookPart; dress: NpcDress }
const dress = (cut: Cut, main: string, trim: string, under: string, hat: NpcHat, hatMain: string, hatTrim: string, more: Partial<NpcDress> = {}): NpcDress => ({
  body: cut.slice(0, -1) as OutfitCut, pat: Number(cut.at(-1)), main, trim, under, head: 'none', hat, hatMain, hatTrim, ...more,
});
const acc = (shape: NpcAccShape, main: string, trim: string): NpcAcc => ({ shape, main, trim });

export const RULER_LOOKS: Record<FactionId, Portrait> = {
  // Elinor: the young realm's blue, a plain gold crown, a scarlet mantle
  kingdom: { look: { skin: 0, hair: 15, hairColor: 5, eyes: 2, face: 1 }, dress: dress('gown1', '#28488a', '#e8c050', '#f4ecd8', 'crown', '#e8b840', '#d83048', { back: 'cape', acc: [acc('necklace', '#e8b840', '#d83048')] }) },
  // Sylvane: silver hair to the waist, leaves of the Mother Tree
  canopy: { look: { skin: 1, hair: 18, hairColor: 6, eyes: 2, face: 0, feat: 0, pat: 3 }, dress: dress('leaf1', '#1f5a44', '#f0d880', '#f0f4dc', 'flowers', '#f8f4e0', '#f0c860', { back: 'cape', acc: [acc('earrings', '#e8d080', '#60d0a0')] }) },
  // Zikka: everything that glitters, one eye for business
  ironroot: { look: { skin: 1, hair: 13, hairColor: 2, eyes: 1, face: 4, feat: 1, pat: 0 }, dress: dress('coat2', '#6a2a6a', '#f0b830', '#e8c870', 'tophat', '#2f2430', '#f0b830', { acc: [acc('eyepatch', '#221c22', '#e0b040'), acc('necklace', '#f0c030', '#50c060')] }) },
  // Borin Tay Thép: steel shoulders, red beard gone grey at the ends
  stoneforge: { look: { skin: 1, hair: 11, hairColor: 5, eyes: 1, face: 3, mark: 2, feat: 1, pat: 2 }, dress: dress('tunic2', '#7a1f28', '#e8b040', '#4a4a56', 'crown', '#d0a040', '#f08a30', { shoulders: 'big', back: 'cape' }) },
  // Aquelle: a lake at night
  marsh: { look: { skin: 2, hair: 4, hairColor: 12, eyes: 8, face: 2, feat: 0, pat: 2 }, dress: dress('gown0', '#4a5ac0', '#f4e8ff', '#c8e8ff', 'none', '#e8f0ff', '#c0a0ff', { acc: [acc('pearls', '#ffffff', '#c0a0ff')] }) },
  // Carmine: black silk, blood-red lining
  crimson: { look: { skin: 0, hair: 4, hairColor: 4, eyes: 0, face: 1, feat: 0, pat: 0 }, dress: dress('gown1', '#241a26', '#d02840', '#8a1428', 'crown', '#3a3038', '#ff3048', { acc: [acc('earrings', '#c8c0c8', '#e02840')] }) },
  // Sethira: white linen, gold, turquoise
  serpent: { look: { skin: 0, hair: 9, hairColor: 0, eyes: 0, face: 0, feat: 0, pat: 1 }, dress: dress('wrap3', '#f6efdc', '#e0a828', '#1f8a8a', 'none', '#e0a828', '#20a0a0', { back: 'cape' }) },
  // Vharok: obsidian and embers
  dragonspine: { look: { skin: 0, hair: 17, hairColor: 6, eyes: 1, face: 3, mark: 3, feat: 2, pat: 0 }, dress: dress('coat3', '#2a2226', '#f08030', '#7a2018', 'none', '#e0a040', '#ff6020', { shoulders: 'spikes', back: 'cape' }) },
  // Ossian: a king's shroud, faded blue and old gold (the cut brings the crown)
  forsaken: { look: { skin: 0, hair: 4, hairColor: 6, eyes: 1, face: 0, feat: 2, pat: 0 }, dress: dress('shroud1', '#22304e', '#d8c070', '#9a98a4', 'none', '#d8c070', '#a0d0ff', { back: 'cape' }) },
  // Lilivane: violet and rose gold, the best seat of the theatre
  abyssal: { look: { skin: 1, hair: 15, hairColor: 5, eyes: 2, face: 4, feat: 0, pat: 0 }, dress: dress('gown1', '#4a1a5a', '#f0a888', '#201426', 'circlet', '#f0b090', '#ff4a80', { acc: [acc('necklace', '#f0b090', '#ff4a80')] }) },
  // Thalassa: deep blue scales, coral crown
  atlantis: { look: { skin: 1, hair: 15, hairColor: 4, eyes: 8, face: 0, feat: 2, pat: 2 }, dress: dress('shell1', '#183a6a', '#ffb098', '#c8f4f0', 'crown', '#ffb098', '#8af0ff', { back: 'cape', acc: [acc('pearls', '#fff8f0', '#f0c8d0')] }) },
  // Aurel: the scales hang from a plain white robe
  divine: { look: { skin: 1, hair: 11, hairColor: 4, eyes: 0, face: 0, feat: 2 }, dress: dress('gown2', '#fbf8f0', '#d8a030', '#c8d8f0', 'none', '#e8c050', '#ffffff', { acc: [acc('necklace', '#e0b040', '#80b0ff')] }) },
};
/** The envoys outside the gates: dressed to be recognised from afar as the voice of their people. Skin, hair and face stay their own. */
export const ENVOY_LOOKS: Record<FactionId, NpcDress> = {
  kingdom: dress('noble0', '#b0302e', '#f0d080', '#f4f0e4', 'plumed', '#b0302e', '#f8f0d8'),
  canopy: dress('leaf3', '#2f7a6a', '#f0e8c0', '#fbfaf0', 'feathercap', '#3f7a4a', '#f0e0a0', { back: 'cape' }),
  ironroot: dress('coat1', '#d08a28', '#4a2a5a', '#e8d8a0', 'tricorn', '#4a2a5a', '#f0b830', { acc: [acc('glasses', '#d8a848', '#ffffff')] }),
  stoneforge: dress('coat3', '#34507a', '#e0b050', '#c8b890', 'furhat', '#5a4638', '#d8c8a8', { shoulders: 'small' }),
  marsh: dress('gown3', '#f4d8e8', '#5a7ae0', '#ffffff', 'flowers', '#a0e0f0', '#f0a0c8'),
  crimson: dress('noble1', '#8a1a30', '#e8d8c8', '#f4ece8', 'tophat', '#2a2028', '#d02840'),
  serpent: dress('wrap2', '#1f7a7a', '#f0c040', '#f4e8c8', 'turban', '#f4ecd8', '#e0a828'),
  dragonspine: dress('wrap1', '#d8b060', '#8a2a1c', '#f0e4cc', 'headband', '#8a2a1c', '#f0c060', { shoulders: 'spikes', back: 'cape' }),
  forsaken: dress('coat1', '#2f5a7a', '#d8d0a8', '#4a4658', 'tricorn', '#3a4458', '#a8d8d0'),
  abyssal: dress('coat2', '#1f6a78', '#f0b060', '#f4dcd0', 'plumed', '#3a1c40', '#f0a040'),
  atlantis: dress('shell0', '#f0e4d0', '#2f7ab0', '#a8e8f0', 'circlet', '#e8d0a0', '#40b0e0', { back: 'cape' }),
  divine: dress('gown2', '#6a8ad0', '#f8f0d8', '#fdfaf0', 'hood', '#f4f0e4', '#e0b850'),
};
/** Village elders of humans. */
const ELDER_DRESS: NpcDress[] = [
  dress('gown2', '#7a7468', '#8a5a6a', '#d8d0bc', 'none', '#7a7468', '#c8b07a'),
  dress('coat3', '#5a4434', '#d8d0c4', '#c8b890', 'furhat', '#6a5a4c', '#d8d0c4', { acc: [acc('glasses', '#c8a048', '#ffffff')] }),
  dress('gown2', '#3f5a5a', '#d0b060', '#e4e0d0', 'beret', '#3f5a5a', '#d0b060', { acc: [acc('necklace', '#c8a048', '#4a9a8a')] }),
  dress('wrap0', '#8a5a34', '#e0c890', '#ece4d0', 'headband', '#c8a860', '#8a3a2a', { acc: [acc('scarf', '#a04a34', '#e8d8b0')] }),
  dress('noble0', '#4a3a4a', '#c8a860', '#e8e4dc', 'none', '#4a3a4a', '#c8a860', { acc: [acc('glasses', '#9aa0a8', '#ffffff')] }),
  dress('coat0', '#6a6a48', '#d8c890', '#e8e0c8', 'flatcap', '#5a5040', '#40382c', { acc: [acc('scarf', '#8a7a3a', '#e8e0c8')] }),
  dress('gown2', '#6a3a34', '#d8c0a0', '#f0e8d8', 'circlet', '#c0a060', '#c84a3a'),
  dress('coat3', '#4a5a72', '#e4e4e0', '#c8ccd0', 'kerchief', '#8a94a4', '#f0ece0', { acc: [acc('satchel', '#6a4a30', '#c8a860')] }),
];

// ---------------------------------------------------------------- the person

const pick = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length]!;
/** Faction whose ruler / envoy this is. */
function office(n: NpcLookIn): { f: FactionId; ruler: boolean } | null {
  const m = /^np_([a-z]+)_(ruler|envoy)$/.exec(n.id);
  return m && Object.hasOwn(FACTIONS, m[1]!) ? { f: m[1] as FactionId, ruler: m[2] === 'ruler' } : null;
}
/** Own random numbers, each from its own salt. */
const dice = (n: NpcLookIn) => (salt: string, size: number): number => npcHash(`${salt}|${n.id}|${n.name}`) % size;

/** How old the NPC looks: an elder always looks old, a ruler is as old as they say. */
export function npcLooksAge(n: NpcLookIn): NpcAgeGroup {
  return n.role === 'elder' && !n.ages ? 'old' : npcPersona(n).ageGroup;
}

export function npcLook(n: NpcLookIn): Look {
  const p = npcPersona(n);
  const age = npcLooksAge(n);
  const at = dice(n);
  const race = n.race ?? 'human';
  const human = race === 'human';
  const body = p.gender;
  const skin = human ? pick(SKINS, n.look * 3) : n.look % RACES[race].skins.length;
  let styles = RACE_HAIR[race]?.[body] ?? HAIR[body][age];
  if (HOODED.has(pick(HATS[n.role], n.look)[0])) {
    styles = styles.filter((h) => !LONG_HAIR.has(h));
    if (!styles.length) styles = [16, 14, 10];
  }
  const old = age === 'old' && race !== 'slime';
  const colors = human ? HAIR_COLORS.slice(0, skin >= 4 ? 4 : age === 'middle' ? 8 : 12) : [0, 1, 2, 3, 4, 5, 7];
  const beard = body === 'm' ? pick(BEARD[age], at('beard', 40)) : 0;
  let mark = 0;
  if (TOUGH.has(n.role) && at('scar', 3) === 0) mark = pick([2, 3, 5], at('mark', 9));
  else if (age === 'young' && at('mark', 4) === 0) mark = pick([1, 4, 7, 6], at('which', 8));
  const [f1, f2] = RACE_FEATURES[race];
  const extra: Partial<Look> = { eyes: at('eyes', 10), face: FACE[p.trait], mark, beard };
  // The human feature is an accessory, which NPCs get from their clothes (NpcDress.acc).
  if (!human) Object.assign(extra, { feat: at('feat', f1?.options.length ?? 1), pat: at('pat', f2?.options.length ?? 1) });
  const own: Look = {
    ...(human ? null : { race }), body, skin, hair: pick(styles, n.look), hairColor: old ? (at('grey', 3) ? GREY_HAIR : WHITE_HAIR) : pick(colors, n.look * 5), ...extra,
  };
  const o = office(n);
  return o?.ruler && race === FACTIONS[o.f].race ? { ...own, mark: 0, beard: 0, ...RULER_LOOKS[o.f].look } : own;
}

/** Longer or shorter way to one RGB mix; shared has no colour helper of its own. */
function blend(a: string, b: string, k: number): string {
  const v = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(v(a, i) + (v(b, i) - v(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** Distance of two colours, 0..441. */
export function colorGap(a: string, b: string): number {
  const v = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return Math.hypot(...[0, 1, 2].map((i) => v(a, i) - v(b, i)));
}
/** Cloth and skin are at least this far apart. */
export const CLOTH_GAP = 60;

function accessories(n: NpcLookIn, body: 'm' | 'f', age: NpcAgeGroup, trim: string): NpcAcc[] | undefined {
  const at = dice(n);
  const color = pick(['#b03a3a', '#3f6a9a', '#d8a040', '#4a7a4a', '#7a4a8a', '#c86a34'], at('acc', 60));
  const gem = pick(['#4ac0e0', '#e05060', '#60c070', '#c080f0', '#f0c050'], at('gem', 50));
  const list: NpcAcc[] = [];
  const eyes = at('glass', 100);
  if (eyes < (GROUP[n.role] === 'learned' ? 34 : age === 'young' ? 5 : 14)) list.push(acc('glasses', pick(['#c8a048', '#4a4038', '#9aa4b0'], at('frame', 9)), '#ffffff'));
  else if (TOUGH.has(n.role) && eyes > 92) list.push(acc('eyepatch', '#2a2226', '#8a6a3a'));
  const neck = at('neck', 100);
  // cooks, farmers and explorers wear the cloth of their trade round the neck, guards mail
  if (!['cook', 'farmer', 'explorer', 'guard', 'scout'].includes(n.role)) {
    if (neck < 18) list.push(acc('scarf', color, trim));
    else if (neck < 34 && n.role !== 'smith') list.push(acc(body === 'f' && neck < 24 ? 'pearls' : 'necklace', neck < 24 ? '#fbf4f0' : '#e0b040', gem));
  }
  if (at('ear', 100) < (body === 'f' ? 40 : 14) && !['slime', 'undead'].includes(n.race ?? 'human')) list.push(acc('earrings', '#e0b850', gem));
  return list.length ? list : undefined;
}

/** What they wear. Never null: the painter falls back to the classic clothes of the trade only for callers that pass nothing. */
export function npcDress(n: NpcLookIn): NpcDress {
  const race = n.race ?? 'human';
  const o = office(n);
  if (o && (FACTIONS[o.f].race === race)) return o.ruler ? RULER_LOOKS[o.f].dress : ENVOY_LOOKS[o.f];
  const p = npcPersona(n);
  const age = npcLooksAge(n);
  const at = dice(n);
  const s = n.look;
  const c = CLOTH[race];
  if (n.role === 'elder' && race === 'human') return pick(ELDER_DRESS, s);
  // The frilly skirts are for women; men get the stole robe instead.
  const cuts = c[GROUP[n.role]].map((x) => (p.gender === 'm' && /^gown[013]$/.test(x) ? 'gown2' : x) as Cut);
  let main = pick(c.main, s * 5);
  if (age === 'old') main = blend(main, '#5a5650', 0.35);
  if (n.role === 'summoner') main = blend(main, '#221c2c', 0.6); // dark robes under the horns
  let under = pick(c.under, at('under', 40));
  // Cloth must read as cloth: never the colour of the wearer's skin.
  const skin = (race === 'human' ? LOOK_SKINS : RACES[race].skins)[npcLook(n).skin]!;
  if (colorGap(main, skin) < CLOTH_GAP) main = blend(main, colorGap(skin, '#000000') < 200 ? '#d8d4e8' : '#2c2a3c', 0.55);
  if (colorGap(under, skin) < CLOTH_GAP) under = blend(under, '#f8f8ff', 0.7);
  const trim = pick(c.trim, at('trim', 40));
  let [hat, hatMain, hatTrim] = pick(HATS[n.role], s);
  if (race === 'atlantean' && WATER_HATS.has(hat)) hat = 'kerchief';
  if (hat === 'tophat' && !['human', 'goblin', 'vampire', 'demon'].includes(race)) hat = 'beret';
  // Half of the caps follow the clothes.
  if (['kerchief', 'beret', 'flatcap', 'turban', 'plumed', 'feathercap'].includes(hat) && at('hat', 2)) hatMain = blend(main, '#2a2430', 0.25);
  const d = dress(pick(cuts, s + Math.floor(s / cuts.length)), main, trim, under, hat, hatMain, hatTrim);
  if (n.role === 'guard') {
    const f = race === 'human' ? null : Object.values(FACTIONS).find((x) => x.race === (race === 'fairy' ? 'elf' : race));
    d.apron = f ? blend(f.color, '#30242c', 0.28) : pick(LIVERIES, npcHash(`livery|${n.loc ?? ''}`));
    if (hat === 'crest' || hat === 'headband') d.hatTrim = d.apron;
    // Some wear the padded coat under the tabard, some a cape.
    d.main = pick(['#7d858f', '#6a5a48', '#5a626e', '#7a6a54'], s);
    d.pat = s % 3;
    if (s % 4 === 1) d.back = 'cape';
  } else if (APRONS[n.role]) d.apron = pick(APRONS[n.role]!, s + Math.floor(s / 5));
  const more = accessories(n, p.gender, age, trim);
  if (more) d.acc = more;
  return d;
}

// ---------------------------------------------------------------- numbering (server)

/** Gives everybody of a settlement a number of its own (NpcSite.look), people of one trade in a row. Depends only on the map. */
export function numberNpcs<T extends { loc: string; role: NpcRole; look: number; race?: RaceId; ruler?: boolean }>(npcs: T[]): T[] {
  const places = new Map<string, T[]>();
  for (const n of npcs) places.set(n.loc, [...(places.get(n.loc) ?? []), n]);
  for (const [loc, list] of places) {
    const from = npcHash(`folk|${loc}`) % 60;
    list
      .map((n, i) => ({ n, i }))
      .sort((a, b) => (a.n.role < b.n.role ? -1 : a.n.role > b.n.role ? 1 : a.i - b.i))
      .forEach(({ n }, k) => (n.look = from + k));
  }
  // Every village elder of the humans has clothes of their own (ELDER_DRESS), also across the map.
  let k = 0;
  for (const n of npcs)
    if (n.role === 'elder' && !n.ruler && (n.race ?? 'human') === 'human') n.look = 200 + ((k++ * 3) % ELDER_DRESS.length);
  return npcs;
}
