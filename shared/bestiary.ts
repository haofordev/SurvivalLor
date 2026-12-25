/*
 * Bestiary (rework phase 6, 2026-12-22). Contract for the server monster AI, monster data (data.ts MONSTERS) and the
 * client art. Monsters differ by behavior, element, family and skills, not only by numbers.
 *
 * Elements: every hit has one (elementOfFx for skills, ELEMENT_OF_WEAPON for basic attacks; staff hits use the element
 * of their rotation; minions use their skin). A monster's `resist` multiplies damage of that element: 0 immune,
 * 0.5 resists, 1.5 weak. Missing = 1. Shown on the target card as icons (RESIST_SHOWN).
 *
 * New behaviors (MonsterDef.behavior, server/src/monsters.ts and server/src/monsterAi*.ts):
 *   neutral   wanders; attacks only once it (or its pack) is hit, or a player stays within 2 tiles for 3 s.
 *   healer    keeps away like ranged; every heal.every s heals the most hurt ally within heal.r by heal.frac max hp
 *             (telegraphed green fx), and shoots between heals.
 *   splitter  melee; on death splits into split.n × split.kind at its spot (the children never split again).
 *   burrower  moves underground (MonsterState.hide, untargetable, no collision) toward its target, surfaces within
 *             burrow.surface tiles with a telegraphed eruption (slam), stays up burrow.up s, burrows again.
 *   charger   melee; every charge.every s when the target is 3..charge.range tiles away: telegraphed line, rushes at
 *             charge.speed, hits everyone on the line × charge.mult and knocks back; stunned 1 s if it hits a wall.
 * Existing: melee, ranged, caster, ambush, brute, flyer, passive, static (data.ts MonsterDef.behavior).
 *
 * Extra traits any monster may have (MonsterDef): pack (spawns in a group with a leader; hitting one alerts all
 * within 8 tiles; packmates get +10% damage per other packmate nearby, max +30%), regen (fraction of max hp per second
 * out of fire: a fire hit stops it for REGEN_FIRE_STOP_SEC), heal, split, burrow, charge, slam, summon, onHit,
 * ranged, `time` (spawns only by day / by night; `nightBuff` ×1.25 damage at night), `thief` (desert bandit: steals
 * coins on hit, flees at 40% hp), `shield` (frontal block: from the front takes ×0.4, from the back ×1.2).
 *
 * Spawning in ring zones and islands: ZONE_FAUNA (weights, time of day). The start zone keeps biome spawning
 * (MonsterDef.biomes) and adds the forest kinds below. Rare monsters (`rare` weight, tiny) announce themselves in
 * chat to players within 40 tiles. Zone bosses are real kinds (ZONE_BOSS_KIND); world bosses roam (crystal_dragon:
 * celestial sea islands, every WORLD_BOSS_RESPAWN_SEC). Trial wraiths (`evolution`) appear at night near a player
 * whose next evolution trial is unfinished, 1 per player per night; a kill counts as one boss for evolution trials.
 */
import type { MonsterKind, StatusId } from './types';
import type { SkillFx } from './class/types';
import type { ZoneId } from './zones';

export type Element = 'physical' | 'fire' | 'ice' | 'lightning' | 'holy' | 'shadow' | 'poison' | 'nature';
export const ELEMENTS: Element[] = ['physical', 'fire', 'ice', 'lightning', 'holy', 'shadow', 'poison', 'nature'];
export const ELEMENT_INFO: Record<Element, { name: string; icon: string; color: string }> = {
  physical: { name: 'Vật lý', icon: '⚔️', color: '#d8d0c0' },
  fire: { name: 'Lửa', icon: '🔥', color: '#ff7a3a' },
  ice: { name: 'Băng', icon: '❄️', color: '#8fd4ff' },
  lightning: { name: 'Sét', icon: '⚡', color: '#ffe066' },
  holy: { name: 'Thánh', icon: '✨', color: '#fff3b0' },
  shadow: { name: 'Bóng tối', icon: '🌑', color: '#9a7cc8' },
  poison: { name: 'Độc', icon: '☠️', color: '#8fd14f' },
  nature: { name: 'Tự nhiên', icon: '🍃', color: '#5fbf6a' },
};

/** Skill / minion fx skin → element. */
export function elementOfFx(fx: SkillFx | undefined): Element {
  switch (fx) {
    case 'fire':
    case 'demon':
      return 'fire';
    case 'ice':
      return 'ice';
    case 'lightning':
    case 'arcane':
    case 'star':
      return 'lightning';
    case 'holy':
    case 'spirit':
      return 'holy';
    case 'shadow':
    case 'bone':
    case 'blood':
      return 'shadow';
    case 'poison':
      return 'poison';
    case 'nature':
    case 'earth':
    case 'wind':
      return 'nature';
    default:
      return 'physical';
  }
}

/** Damage multiplier of element `e` against a monster with resist table `r`. */
export function resistMult(r: Partial<Record<Element, number>> | undefined, e: Element): number {
  return r?.[e] ?? 1;
}
/** A resist entry is shown on the target card when it differs from 1 by at least this. */
export const RESIST_SHOWN = 0.2;

export type MonsterFamily =
  | 'beast'
  | 'insect'
  | 'undead'
  | 'elemental'
  | 'construct'
  | 'humanoid'
  | 'plant'
  | 'slime'
  | 'dragon'
  | 'aquatic'
  | 'spirit'
  | 'demon'
  | 'giant';
export const FAMILY_NAME: Record<MonsterFamily, string> = {
  beast: 'Thú', insect: 'Côn trùng', undead: 'Xác sống', elemental: 'Nguyên tố', construct: 'Khối đá', humanoid: 'Nhân hình',
  plant: 'Thực vật', slime: 'Chất nhờn', dragon: 'Rồng', aquatic: 'Thủy quái', spirit: 'Linh thể', demon: 'Quỷ', giant: 'Khổng lồ',
};

/** Client art recipe (client/src/game/art/monsters.ts draws `shape` in `color`, scaled). Old kinds keep their own art. */
export type MonsterShape =
  | 'boar' | 'wolf' | 'spider' | 'goblin' | 'mushroom' | 'treant' | 'golem' | 'troll' | 'bat' | 'drake' | 'ogre'
  | 'slime' | 'lizard' | 'soldier' | 'witch' | 'leech' | 'hydra' | 'elemental' | 'wyvern' | 'knight' | 'scorpion'
  | 'bandit' | 'worm' | 'crab' | 'siren' | 'serpent' | 'kraken' | 'hound' | 'titan' | 'shade' | 'skeleton'
  | 'mage' | 'lich' | 'guardian' | 'spirit' | 'dragon' | 'sentinel' | 'wraith';
export interface MonsterArt {
  shape: MonsterShape;
  color: string;
  /** Second color (belly, armor trim, crystals). */
  accent?: string;
  /** Glow / aura color. */
  glow?: string;
  /** Size × (1 = a wolf). */
  scale: number;
}

/**
 * Traits of the layer zones (2026-12-23, server/src/monsterAiTraits.ts). MonsterDef extends this. Every hit is warned (telegraph / line).
 */
export interface LayerTraits {
  /** Text of the bestiary panel. */
  lore?: string;
  /** Pulse around itself: every `every` s with a player within r (and at once when hurt from within r, onHurt): r tiles, `warn` s, × mult. */
  shock?: { every: number; r: number; warn: number; mult: number; status?: StatusId; statusDur?: number; onHurt?: boolean };
  /** Circles its target at r tiles while its charge recharges; bites only below half hp or when the target is right next to it. */
  circle?: { r: number };
  /** Throws something at the target's spot; `pool`: it keeps applying the status there for that many s; `flee`: runs away for that many s. */
  lob?: { every: number; range: number; r: number; warn: number; mult: number; status?: StatusId; statusDur?: number; pool?: number; flee?: number };
  /** Parry stance for `sec` s: hits from the front × taken, a melee hit within `reach` is answered with a warned strike × counter. */
  parry?: { every: number; sec: number; taken: number; counter: number; reach: number };
  /** A straight line of half-width `half` toward the target; `pull`: drags everyone hit that many tiles toward it. */
  beam?: { every: number; range: number; warn: number; half: number; mult: number; status?: StatusId; statusDur?: number; pull?: number };
  /** Every melee hit lands again `after` s later in a circle where the player stood. */
  echo?: { after: number; r: number; mult: number };
}

export const REGEN_FIRE_STOP_SEC = 4;
export const PACK_ALERT_RANGE = 8;
export const PACK_BONUS_PER_MATE = 0.1;
export const PACK_BONUS_MAX = 0.3;
export const NEUTRAL_PROVOKE_SEC = 3;
export const NIGHT_BUFF = 1.25;
export const WORLD_BOSS_RESPAWN_SEC = 3600;
export const RARE_ANNOUNCE_RANGE = 40;

/** Wild spawn table of a zone: kind, weight, when (missing = any time). */
export interface FaunaEntry {
  kind: MonsterKind;
  w: number;
  time?: 'day' | 'night';
}
export const ZONE_FAUNA: Record<Exclude<ZoneId, 'start'>, FaunaEntry[]> = {
  greenwood: [
    { kind: 'forest_wolf', w: 5 }, { kind: 'dire_wolf', w: 1.5 }, { kind: 'boar', w: 4 }, { kind: 'venom_spider', w: 3 },
    { kind: 'forest_goblin', w: 3 }, { kind: 'mushroom_creature', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  stonefall: [
    { kind: 'stone_golem', w: 3 }, { kind: 'mountain_troll', w: 3 }, { kind: 'bat', w: 3, time: 'night' }, { kind: 'crystal_spider', w: 3 },
    { kind: 'rock_drake', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  swamp: [
    { kind: 'poison_slime', w: 4 }, { kind: 'swamp_lizard', w: 3 }, { kind: 'undead_soldier', w: 3, time: 'night' }, { kind: 'marsh_witch', w: 1.5 },
    { kind: 'giant_leech', w: 3 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  frozen: [
    { kind: 'frost_wolf', w: 5 }, { kind: 'ice_elemental', w: 2.5 }, { kind: 'snow_troll', w: 2.5 }, { kind: 'ice_golem', w: 2 },
    { kind: 'frozen_knight', w: 1.5 }, { kind: 'blood_thrall', w: 1.2 }, { kind: 'vampire_duelist', w: 0.8, time: 'night' },
    { kind: 'blood_bat', w: 1.5, time: 'night' }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  desert: [
    { kind: 'sand_scorpion', w: 4 }, { kind: 'desert_bandit', w: 3, time: 'day' }, { kind: 'sand_worm', w: 2 }, { kind: 'sun_elemental', w: 2, time: 'day' },
    { kind: 'skeleton_warrior', w: 2, time: 'night' }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  coast: [
    { kind: 'reef_crab', w: 4 }, { kind: 'drowned_sailor', w: 3, time: 'night' }, { kind: 'siren', w: 2 }, { kind: 'sea_serpent', w: 2 },
    { kind: 'desert_bandit', w: 1, time: 'day' }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  volcano: [
    { kind: 'fire_elemental', w: 3 }, { kind: 'lava_slime', w: 3 }, { kind: 'magma_golem', w: 2.5 }, { kind: 'infernal_hound', w: 4 },
    { kind: 'fire_drake', w: 1.5 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  shadow: [
    { kind: 'shadow_creature', w: 4 }, { kind: 'skeleton_warrior', w: 3 }, { kind: 'skeleton_archer', w: 3 }, { kind: 'dark_mage', w: 2 },
    { kind: 'death_knight', w: 1 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  celestial: [
    { kind: 'celestial_guardian', w: 3 }, { kind: 'astral_spirit', w: 3 }, { kind: 'divine_sentinel', w: 3 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  // Layer zones (bestiaryLayers.ts). Zones without a sky have no day or night: no `time` there.
  canopy: [
    { kind: 'elf_renegade', w: 3 }, { kind: 'canopy_stalker', w: 3 }, { kind: 'sap_elemental', w: 3 }, { kind: 'venom_spider', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  ironroot: [
    { kind: 'goblin_bomber', w: 3 }, { kind: 'cave_crawler', w: 4 }, { kind: 'spore_brute', w: 2 }, { kind: 'forest_goblin', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  stonehalls: [
    { kind: 'dwarf_oathbreaker', w: 3 }, { kind: 'forge_construct', w: 2 }, { kind: 'deep_mole', w: 3 }, { kind: 'cave_crawler', w: 1.5 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  grotto: [
    { kind: 'prism_slime', w: 4 }, { kind: 'crystal_bat', w: 3 }, { kind: 'shard_golem', w: 2 }, { kind: 'crystal_spider', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  serpent: [
    { kind: 'lamia_zealot', w: 2 }, { kind: 'temple_cobra', w: 4 }, { kind: 'stone_sentinel', w: 2 }, { kind: 'skeleton_warrior', w: 1 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  reef: [
    { kind: 'reef_shark', w: 3 }, { kind: 'jelly_drifter', w: 3 }, { kind: 'spine_puffer', w: 3 }, { kind: 'reef_crab', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  atlantis: [
    { kind: 'deep_raider', w: 3 }, { kind: 'trident_automaton', w: 2.5 }, { kind: 'abyss_eel', w: 3 }, { kind: 'drowned_sailor', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  dragonsky: [
    { kind: 'drake_rider', w: 2 }, { kind: 'storm_harpy', w: 3 }, { kind: 'cloud_wyrmling', w: 3 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  crypts: [
    { kind: 'bone_colossus', w: 2 }, { kind: 'wailing_shade', w: 3 }, { kind: 'grave_hound', w: 3 }, { kind: 'skeleton_archer', w: 2 }, { kind: 'undead_soldier', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  abyss: [
    { kind: 'imp', w: 4 }, { kind: 'pit_fiend', w: 2 }, { kind: 'hell_knight', w: 2 }, { kind: 'infernal_hound', w: 2 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  divine: [
    { kind: 'trial_construct', w: 3 }, { kind: 'light_lion', w: 3 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
  fallen: [
    { kind: 'fallen_seraph', w: 3 }, { kind: 'corrupted_acolyte', w: 2 }, { kind: 'hollow_echo', w: 3 }, { kind: 'treasure_goblin', w: 0.05 },
  ],
};
/** Start-zone additions (by biome, like the old kinds): forest wolves, boars, spiders, goblins, mushrooms. */
export const START_FAUNA: FaunaEntry[] = [
  { kind: 'boar', w: 3 }, { kind: 'forest_wolf', w: 2 }, { kind: 'venom_spider', w: 1 }, { kind: 'forest_goblin', w: 1 }, { kind: 'mushroom_creature', w: 1 },
];

export const ZONE_BOSS_KIND: Record<Exclude<ZoneId, 'start'>, MonsterKind> = {
  greenwood: 'ancient_treant',
  stonefall: 'mountain_ogre',
  swamp: 'hydra',
  frozen: 'frost_wyvern',
  desert: 'desert_guardian',
  coast: 'abyss_kraken',
  volcano: 'volcano_titan',
  shadow: 'lich_king',
  celestial: 'celestial_titan',
  canopy: 'moth_queen',
  ironroot: 'rootgnawer',
  stonehalls: 'blind_drake',
  grotto: 'slime_emperor',
  serpent: 'medusa_queen',
  reef: 'reef_king_crab',
  atlantis: 'leviathan',
  dragonsky: 'storm_matriarch',
  crypts: 'bone_king',
  abyss: 'demon_king',
  divine: 'gate_warden',
  fallen: 'fallen_morvath',
};
/** More bosses of a zone besides ZONE_BOSS_KIND: same machinery (respawn, rewards), each at its own arena. */
export const EXTRA_ZONE_BOSSES: Partial<Record<ZoneId, MonsterKind[]>> = { fallen: ['fallen_ishkara', 'fallen_belthas'] };
export const WORLD_BOSS_KINDS: MonsterKind[] = ['crystal_dragon'];
export const TRIAL_KIND: MonsterKind = 'trial_wraith';
