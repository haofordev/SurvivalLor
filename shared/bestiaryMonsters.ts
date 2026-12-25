/**
 * Monster definitions of the rework phase 6 bestiary (bestiary.ts contract): the zone fauna, the zone bosses, the world boss,
 * the treasure goblin and the trial wraith. Spread into data.ts MONSTERS. Base numbers are level-1 numbers like the old kinds
 * (zombie 45 hp / 10 damage): the level of the place (worldLevel.ts levelScale) makes them strong, so a heavy kind is about
 * 3–5 × a zombie's hp and a light one ½–1 ×. Numbers chosen by Claude (2026-12-22), not yet approved by the user.
 *
 * Each kind plays differently; the one-line comment above it says how.
 */
import type { MonsterDef } from './data';
import { LAYER_MONSTERS } from './bestiaryLayers';
import type { MonsterKind } from './types';

type NewKind = Exclude<
  MonsterKind,
  | 'zombie' | 'wolf' | 'brute' | 'guardian' | 'nest_lord' | 'skeleton' | 'bat' | 'dungeon_lord' | 'corrupted_wolf' | 'shadow_stalker'
  | 'poison_crawler' | 'necromancer' | 'rock_golem' | 'deer' | 'lair_core' | 'lair_egg' | 'lair_totem'
>;

const coin = (qty: number, chance?: number) => ({ item: 'coin' as const, qty, ...(chance !== undefined ? { chance } : {}) });

export const BESTIARY_MONSTERS: Record<NewKind, MonsterDef> = {
  ...LAYER_MONSTERS,
  // ================================================================ Rừng Xanh Thẳm (greenwood)
  // Neutral grazer: ignores you until hit or crowded, then charges in a telegraphed line (knockback).
  boar: {
    kind: 'boar', name: 'Lợn rừng', maxHp: 60, speed: 2.8, damage: 9, attackCooldown: 1.1, aggroRange: 7, nightOnly: false, xp: 16, radius: 0.42,
    drops: [{ item: 'raw_meat', qty: 3 }, { item: 'hide', qty: 1, chance: 0.7 }, { item: 'heartwood', qty: 1, chance: 0.04 }, coin(1, 0.5)], color: '#7a5a3c',
    behavior: 'neutral', charge: { every: 6, range: 7, speed: 9, mult: 1.5 }, family: 'beast', element: 'physical', resist: { physical: 0.8, fire: 1.3 },
    art: { shape: 'boar', color: '#7a5a3c', accent: '#e8dcc0', scale: 1.05 },
  },
  // Pack hunter (3–5 with a dire wolf leader): the pack shares one alert and hits harder together.
  forest_wolf: {
    kind: 'forest_wolf', name: 'Sói rừng', maxHp: 30, speed: 3.3, damage: 7, attackCooldown: 0.8, aggroRange: 8, nightOnly: false, xp: 11, minDay: 2,
    drops: [{ item: 'raw_meat', qty: 2 }, { item: 'hide', qty: 1, chance: 0.5 }, { item: 'bone', qty: 1, chance: 0.3 }, coin(1, 0.4)], color: '#6c7a5a',
    behavior: 'melee', pack: { min: 3, max: 5, leader: 'dire_wolf' }, family: 'beast', resist: { fire: 1.3, nature: 0.7 },
    art: { shape: 'wolf', color: '#6c7a5a', accent: '#c9d1b2', scale: 0.95 },
  },
  // Pack leader: big, bleeding bites; its howl (pack trait) brings the whole pack.
  dire_wolf: {
    kind: 'dire_wolf', name: 'Sói đầu đàn', maxHp: 110, speed: 3.2, damage: 12, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 40, radius: 0.48, minDay: 3,
    drops: [{ item: 'raw_meat', qty: 3 }, { item: 'wolf_pelt', qty: 1, chance: 0.8 }, { item: 'heartwood', qty: 1, chance: 0.08 }, coin(3)], color: '#3f4a36',
    behavior: 'melee', onHit: { id: 'bleed', chance: 0.4, dur: 4, power: 0.25 }, pack: { min: 1, max: 1 }, family: 'beast', resist: { fire: 1.3, physical: 0.85 },
    art: { shape: 'wolf', color: '#3f4a36', accent: '#a0a68c', glow: '#ffcf4a', scale: 1.35 },
  },
  // Ambusher in the canopy: invisible until close, leaps in, poisons and webs (slow) the spot you stand on.
  venom_spider: {
    kind: 'venom_spider', name: 'Nhện độc', maxHp: 45, speed: 2.9, damage: 8, attackCooldown: 1.0, aggroRange: 8, nightOnly: false, xp: 20, radius: 0.4, minDay: 2,
    drops: [{ item: 'venom_sac', qty: 1, chance: 0.6 }, { item: 'spider_silk', qty: 2, chance: 0.7 }, coin(1, 0.5)], color: '#4a3a2a',
    behavior: 'ambush', ambushRange: 4, leap: 3.5, onHit: { id: 'poison', chance: 0.5, dur: 5, power: 0.3 },
    slam: { every: 8, range: 7, r: 1.5, warn: 1.0, mult: 0.6, status: 'slow', statusDur: 3 }, family: 'insect', element: 'poison', resist: { poison: 0, fire: 1.5 },
    art: { shape: 'spider', color: '#4a3a2a', accent: '#c83a3a', scale: 0.9 },
  },
  // Spear thrower in groups of 2–3: keeps 4 tiles away, runs when hurt.
  forest_goblin: {
    kind: 'forest_goblin', name: 'Yêu tinh rừng', maxHp: 40, speed: 2.9, damage: 7, attackCooldown: 1.5, aggroRange: 10, nightOnly: false, xp: 18, radius: 0.36, minDay: 2,
    drops: [coin(3), { item: 'arrow', qty: 4, chance: 0.5 }, { item: 'fiber', qty: 2, chance: 0.5 }, { item: 'heartwood', qty: 1, chance: 0.05 }], color: '#5f8a3a',
    behavior: 'ranged', ranged: { range: 6.5, speed: 10, keepAway: 4 }, pack: { min: 2, max: 3 }, family: 'humanoid', resist: { holy: 1.3, nature: 0.6 },
    art: { shape: 'goblin', color: '#5f8a3a', accent: '#8a5a2a', scale: 0.8 },
  },
  // Slow fungus brute: a spore cloud around itself (poison), immune to poison, burns well.
  mushroom_creature: {
    kind: 'mushroom_creature', name: 'Nấm biết đi', maxHp: 90, speed: 1.6, damage: 8, attackCooldown: 1.6, aggroRange: 6, nightOnly: false, xp: 24, radius: 0.45,
    drops: [{ item: 'mushroom', qty: 3 }, { item: 'herb', qty: 1, chance: 0.5 }, coin(2)], color: '#c0503a',
    behavior: 'brute', slam: { every: 6, range: 2.4, r: 2.4, warn: 1.1, mult: 0.8, status: 'poison', statusDur: 5 }, family: 'plant', element: 'poison',
    resist: { poison: 0, fire: 1.6, nature: 0.5 },
    art: { shape: 'mushroom', color: '#c0503a', accent: '#f2e6c8', scale: 1 },
  },
  // Zone boss: roots the ground under you, calls walking mushrooms, slams; regrows bark unless burnt.
  ancient_treant: {
    kind: 'ancient_treant', name: 'Vua Rừng Già', maxHp: 2300, speed: 2.0, damage: 17, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 150, radius: 0.85,
    drops: [], color: '#4a6a2a', nestBoss: true, zoneBoss: true, regen: 0.0007, family: 'plant', element: 'nature', resist: { fire: 1.6, nature: 0.3, physical: 0.85 },
    art: { shape: 'treant', color: '#4a6a2a', accent: '#7a5a3a', glow: '#9fe06a', scale: 2.2 },
  },

  // ================================================================ Núi Đá Lở (stonefall)
  // Plated golem: its stone front blocks a good part (×0.6), its back cracks (×1.25); slow area slam.
  stone_golem: {
    kind: 'stone_golem', name: 'Người đá núi', maxHp: 90, speed: 1.4, damage: 16, attackCooldown: 1.8, aggroRange: 7, nightOnly: false, xp: 60, radius: 0.55, armor: 15, buildingMult: 2,
    drops: [{ item: 'stone', qty: 8 }, { item: 'golem_core', qty: 1, chance: 0.5 }, { item: 'silver_ore', qty: 1, chance: 0.1 }, coin(4)], color: '#8a8278',
    behavior: 'brute', slam: { every: 6, range: 2.2, r: 2.2, warn: 1.1, mult: 1.4 }, shield: { front: 0.6, back: 1.25 }, family: 'construct',
    resist: { lightning: 1.5, physical: 0.8, poison: 0 },
    art: { shape: 'golem', color: '#8a8278', accent: '#5a544c', scale: 1.4 },
  },
  // Regenerating troll: heals 0.4 %/s unless a fire hit landed in the last 4 s; heavy club.
  mountain_troll: {
    kind: 'mountain_troll', name: 'Quỷ núi', maxHp: 140, speed: 2.2, damage: 15, attackCooldown: 1.5, aggroRange: 8, nightOnly: false, xp: 55, radius: 0.55,
    drops: [{ item: 'troll_blood', qty: 1, chance: 0.6 }, { item: 'hide', qty: 2 }, { item: 'silver_ore', qty: 1, chance: 0.1 }, coin(4)], color: '#6a7a5a',
    behavior: 'melee', regen: 0.004, windup: 0.45, family: 'giant', resist: { fire: 1.5, physical: 0.85 },
    art: { shape: 'troll', color: '#6a7a5a', accent: '#a89070', scale: 1.45 },
  },
  // Crystal shard sniper: shots slow you; shatters easily on blows, shrugs off magic.
  crystal_spider: {
    kind: 'crystal_spider', name: 'Nhện pha lê', maxHp: 55, speed: 2.6, damage: 9, attackCooldown: 1.6, aggroRange: 10, nightOnly: false, xp: 26, radius: 0.42,
    drops: [{ item: 'spider_silk', qty: 1, chance: 0.6 }, { item: 'mana_crystal', qty: 1, chance: 0.05 }, { item: 'silver_ore', qty: 1, chance: 0.1 }, coin(2)], color: '#9ad0e8',
    behavior: 'ranged', ranged: { range: 7, speed: 11, keepAway: 4.5 }, onHit: { id: 'slow', chance: 0.6, dur: 2, power: 0.35 }, family: 'insect', element: 'ice',
    resist: { physical: 1.3, lightning: 0.6, ice: 0.5 },
    art: { shape: 'spider', color: '#9ad0e8', accent: '#e0f6ff', glow: '#bfefff', scale: 1 },
  },
  // Flying drake: weaves in and out, bleeding tail strikes.
  rock_drake: {
    kind: 'rock_drake', name: 'Rồng đá con', maxHp: 75, speed: 3.4, damage: 11, attackCooldown: 0.9, aggroRange: 10, nightOnly: false, xp: 32, radius: 0.45,
    drops: [{ item: 'drake_scale', qty: 1, chance: 0.5 }, { item: 'bone', qty: 2 }, coin(3)], color: '#7a6a5a',
    behavior: 'flyer', onHit: { id: 'bleed', chance: 0.3, dur: 4, power: 0.25 }, family: 'dragon', resist: { ice: 1.4, physical: 0.8, fire: 0.6 },
    art: { shape: 'drake', color: '#7a6a5a', accent: '#c0a080', scale: 1.1 },
  },
  // Zone boss: long charges that knock you flat, earth-shaking slams, rocks.
  mountain_ogre: {
    kind: 'mountain_ogre', name: 'Người Khổng Lồ Đá', maxHp: 2300, speed: 2.3, damage: 20, attackCooldown: 1.4, aggroRange: 10, nightOnly: false, xp: 150, radius: 0.9, buildingMult: 2,
    drops: [], color: '#7a6a58', nestBoss: true, zoneBoss: true, armor: 15, family: 'giant', resist: { lightning: 1.4, physical: 0.85 },
    art: { shape: 'ogre', color: '#7a6a58', accent: '#4a3a2a', scale: 2.3 },
  },

  // ================================================================ Đầm Lầy Thì Thầm (swamp)
  // Splitter: on death bursts into 3 slimelings; soft to fire, rubbery against blows.
  poison_slime: {
    kind: 'poison_slime', name: 'Chất nhờn độc', maxHp: 70, speed: 1.9, damage: 8, attackCooldown: 1.2, aggroRange: 7, nightOnly: false, xp: 24, radius: 0.45,
    drops: [{ item: 'slime_gel', qty: 2, chance: 0.8 }, { item: 'bog_resin', qty: 1, chance: 0.08 }, coin(1)], color: '#7ac03a',
    behavior: 'splitter', split: { kind: 'slimeling', n: 3 }, onHit: { id: 'poison', chance: 0.4, dur: 4, power: 0.3 }, family: 'slime', element: 'poison',
    resist: { physical: 0.75, fire: 1.5, poison: 0 },
    art: { shape: 'slime', color: '#7ac03a', accent: '#d8ff9a', scale: 1 },
  },
  // Slimeling: a small fast piece of a slime; never splits again.
  slimeling: {
    kind: 'slimeling', name: 'Nhờn con', maxHp: 16, speed: 2.8, damage: 4, attackCooldown: 0.9, aggroRange: 9, nightOnly: false, xp: 4, radius: 0.28,
    drops: [{ item: 'slime_gel', qty: 1, chance: 0.3 }], color: '#9ad050',
    behavior: 'melee', family: 'slime', element: 'poison', resist: { physical: 0.75, fire: 1.5, poison: 0 },
    art: { shape: 'slime', color: '#9ad050', accent: '#e6ffb0', scale: 0.5 },
  },
  // Bog lurker: hides under the mud and leaps out; poison bite.
  swamp_lizard: {
    kind: 'swamp_lizard', name: 'Thằn lằn đầm', maxHp: 65, speed: 3.0, damage: 10, attackCooldown: 0.9, aggroRange: 8, nightOnly: false, xp: 30, radius: 0.42,
    drops: [{ item: 'hide', qty: 2 }, { item: 'venom_sac', qty: 1, chance: 0.4 }, { item: 'bog_resin', qty: 1, chance: 0.08 }, coin(2)], color: '#4a6a3a',
    behavior: 'ambush', ambushRange: 4.5, leap: 4.5, onHit: { id: 'poison', chance: 0.35, dur: 4, power: 0.3 }, family: 'beast', resist: { poison: 0.5, ice: 1.4 },
    art: { shape: 'lizard', color: '#4a6a3a', accent: '#b0c070', scale: 1.05 },
  },
  // Shield-and-sword dead: blocks from the front, rises at night stronger (night buff), weak to holy.
  undead_soldier: {
    kind: 'undead_soldier', name: 'Lính xác sống', maxHp: 70, speed: 2.2, damage: 11, attackCooldown: 1.1, aggroRange: 9, nightOnly: true, xp: 34, radius: 0.42, armor: 10,
    drops: [{ item: 'bone_dust', qty: 1, chance: 0.6 }, { item: 'scrap_metal', qty: 1, chance: 0.3 }, coin(3)], color: '#6a7a6a',
    behavior: 'melee', shield: { front: 0.6, back: 1.2 }, nightBuff: true, family: 'undead', element: 'shadow', resist: { holy: 1.6, shadow: 0.5, poison: 0 },
    art: { shape: 'soldier', color: '#6a7a6a', accent: '#8a8070', scale: 1 },
  },
  // Caster: poison bolts from afar and calls slimelings out of the bog.
  marsh_witch: {
    kind: 'marsh_witch', name: 'Phù thủy đầm', maxHp: 75, speed: 2.2, damage: 10, attackCooldown: 1.8, aggroRange: 11, nightOnly: false, xp: 44, radius: 0.4,
    drops: [{ item: 'herb', qty: 2 }, { item: 'venom_sac', qty: 1, chance: 0.5 }, { item: 'bog_resin', qty: 1, chance: 0.15 }, coin(5)], color: '#5a4a6a',
    behavior: 'caster', ranged: { range: 7, speed: 7, keepAway: 5 }, summon: { kind: 'slimeling', n: 2, every: 11, max: 4 }, onHit: { id: 'poison', chance: 0.5, dur: 4, power: 0.3 },
    family: 'humanoid', element: 'poison', resist: { fire: 1.4, poison: 0.3 },
    art: { shape: 'witch', color: '#5a4a6a', accent: '#8fd14f', glow: '#8fd14f', scale: 1 },
  },
  // Leech: drains half of what it bites back as health, bleeds you; salted by fire.
  giant_leech: {
    kind: 'giant_leech', name: 'Đỉa khổng lồ', maxHp: 85, speed: 2.0, damage: 9, attackCooldown: 1.0, aggroRange: 6, nightOnly: false, xp: 30, radius: 0.42,
    drops: [{ item: 'slime_gel', qty: 1, chance: 0.5 }, { item: 'raw_meat', qty: 1 }, { item: 'bog_resin', qty: 1, chance: 0.08 }, coin(1)], color: '#5a2a3a',
    behavior: 'melee', lifesteal: 0.5, onHit: { id: 'bleed', chance: 0.5, dur: 4, power: 0.3 }, family: 'aquatic', resist: { fire: 1.5, physical: 0.8 },
    art: { shape: 'leech', color: '#5a2a3a', accent: '#a05060', scale: 1 },
  },
  // Zone boss: three heads bite in quick bursts; heads regrow (regen) unless burnt.
  hydra: {
    kind: 'hydra', name: 'Mẹ Đầm Lầy', maxHp: 2700, speed: 2.2, damage: 18, attackCooldown: 1.2, aggroRange: 10, nightOnly: false, xp: 150, radius: 0.9,
    drops: [], color: '#3a6a4a', nestBoss: true, zoneBoss: true, regen: 0.001, onHit: { id: 'poison', chance: 0.4, dur: 5, power: 0.3 }, family: 'dragon', element: 'poison',
    resist: { fire: 1.5, poison: 0, ice: 0.8 },
    art: { shape: 'hydra', color: '#3a6a4a', accent: '#b0d080', scale: 2.2 },
  },

  // ================================================================ Cao Nguyên Băng Giá (frozen)
  // Pack of 3–4 with chilling (slowing) bites; immune to ice.
  frost_wolf: {
    kind: 'frost_wolf', name: 'Sói tuyết', maxHp: 40, speed: 3.3, damage: 9, attackCooldown: 0.85, aggroRange: 9, nightOnly: false, xp: 16,
    drops: [{ item: 'raw_meat', qty: 2 }, { item: 'hide', qty: 1, chance: 0.6 }, { item: 'frost_shard', qty: 1, chance: 0.06 }, coin(1, 0.6)], color: '#c8d8e8',
    behavior: 'melee', pack: { min: 3, max: 4 }, onHit: { id: 'slow', chance: 0.4, dur: 2, power: 0.3 }, family: 'beast', element: 'ice', resist: { ice: 0, fire: 1.5 },
    art: { shape: 'wolf', color: '#c8d8e8', accent: '#6a8aa8', glow: '#bfe6ff', scale: 1 },
  },
  // Ice caster: freezing bolts (slow), shatters in a frost burst when it dies.
  ice_elemental: {
    kind: 'ice_elemental', name: 'Tinh linh băng', maxHp: 70, speed: 2.0, damage: 11, attackCooldown: 1.7, aggroRange: 10, nightOnly: false, xp: 34, radius: 0.45,
    drops: [{ item: 'frost_shard', qty: 1, chance: 0.15 }, { item: 'mana_crystal', qty: 1, chance: 0.05 }, coin(3)], color: '#8fd4ff',
    behavior: 'ranged', ranged: { range: 7, speed: 8, keepAway: 5 }, onHit: { id: 'slow', chance: 0.7, dur: 2.5, power: 0.4 },
    deathBurst: { r: 2, warn: 0.8, mult: 1, status: 'slow', statusDur: 3 }, family: 'elemental', element: 'ice', resist: { ice: 0, fire: 1.6, physical: 0.7, poison: 0 },
    art: { shape: 'elemental', color: '#8fd4ff', accent: '#ffffff', glow: '#bfefff', scale: 1.1 },
  },
  // Snowball thrower that regenerates (fire stops it); runs in to club when you get close.
  snow_troll: {
    kind: 'snow_troll', name: 'Quỷ tuyết', maxHp: 140, speed: 2.1, damage: 14, attackCooldown: 1.9, aggroRange: 10, nightOnly: false, xp: 55, radius: 0.55,
    drops: [{ item: 'troll_blood', qty: 1, chance: 0.6 }, { item: 'hide', qty: 2 }, { item: 'frost_shard', qty: 1, chance: 0.1 }, coin(4)], color: '#e0e8f0',
    behavior: 'ranged', ranged: { range: 6, speed: 7, keepAway: 2.5 }, regen: 0.004, onHit: { id: 'slow', chance: 0.5, dur: 2, power: 0.35 }, family: 'giant', element: 'ice',
    resist: { fire: 1.5, ice: 0.3 },
    art: { shape: 'troll', color: '#e0e8f0', accent: '#8aa0b8', scale: 1.45 },
  },
  // Zone boss: freezing breath in a cone, takes off (untargetable) and dives at you.
  frost_wyvern: {
    kind: 'frost_wyvern', name: 'Rồng Băng Cổ', maxHp: 2000, speed: 2.6, damage: 19, attackCooldown: 1.2, aggroRange: 11, nightOnly: false, xp: 150, radius: 0.9,
    drops: [], color: '#9ac8e8', nestBoss: true, zoneBoss: true, family: 'dragon', element: 'ice', resist: { ice: 0, fire: 1.5, lightning: 1.2 },
    art: { shape: 'wyvern', color: '#9ac8e8', accent: '#ffffff', glow: '#bfefff', scale: 2.2 },
  },
  // Ice golem: slow freezing slam, shatters into a frost burst on death; fire melts it.
  ice_golem: {
    kind: 'ice_golem', name: 'Người băng', maxHp: 120, speed: 1.3, damage: 16, attackCooldown: 2.0, aggroRange: 7, nightOnly: false, xp: 60, radius: 0.58, armor: 15, buildingMult: 2,
    drops: [{ item: 'frost_shard', qty: 2, chance: 0.3 }, { item: 'golem_core', qty: 1, chance: 0.4 }, coin(4)], color: '#a8d8f0',
    behavior: 'brute', slam: { every: 5.5, range: 2.4, r: 2.4, warn: 1.1, mult: 1.3, status: 'slow', statusDur: 3 },
    deathBurst: { r: 2.4, warn: 1.0, mult: 1.2, status: 'slow', statusDur: 3 }, family: 'construct', element: 'ice',
    resist: { fire: 1.6, lightning: 1.3, physical: 0.75, ice: 0, poison: 0 },
    art: { shape: 'golem', color: '#a8d8f0', accent: '#ffffff', glow: '#bfefff', scale: 1.45 },
  },
  // Frozen knight: frontal shield, every hit chills; holy and fire break it.
  frozen_knight: {
    kind: 'frozen_knight', name: 'Hiệp sĩ băng', maxHp: 85, speed: 2.0, damage: 15, attackCooldown: 1.3, aggroRange: 9, nightOnly: false, xp: 48, radius: 0.48, armor: 10,
    drops: [{ item: 'frost_shard', qty: 1, chance: 0.15 }, { item: 'scrap_metal', qty: 2 }, coin(5)], color: '#7a9ab8',
    behavior: 'melee', shield: { front: 0.6, back: 1.2 }, onHit: { id: 'slow', chance: 0.6, dur: 2.5, power: 0.4 }, family: 'undead', element: 'ice',
    resist: { holy: 1.5, fire: 1.3, ice: 0.3, poison: 0 },
    art: { shape: 'knight', color: '#7a9ab8', accent: '#d8ecff', glow: '#bfefff', scale: 1.15 },
  },

  // ================================================================ Sa Mạc Thiêu Đốt (desert)
  // Armored scorpion: claws in front block (×0.6), poison sting reaches far.
  sand_scorpion: {
    kind: 'sand_scorpion', name: 'Bọ cạp cát', maxHp: 65, speed: 2.6, damage: 11, attackCooldown: 1.1, aggroRange: 8, nightOnly: false, xp: 30, radius: 0.45, armor: 10,
    drops: [{ item: 'venom_sac', qty: 1, chance: 0.6 }, { item: 'sunstone', qty: 1, chance: 0.08 }, coin(2)], color: '#c8a060',
    behavior: 'melee', shield: { front: 0.6, back: 1.3 }, onHit: { id: 'poison', chance: 0.5, dur: 5, power: 0.35 }, family: 'insect', element: 'poison',
    resist: { poison: 0, ice: 1.4, fire: 0.6 },
    art: { shape: 'scorpion', color: '#c8a060', accent: '#7a4a2a', scale: 1.1 },
  },
  // Thief: by day only; its hits can steal your coins, it runs at 40 % hp — kill it to get them back.
  desert_bandit: {
    kind: 'desert_bandit', name: 'Cướp sa mạc', maxHp: 65, speed: 3.0, damage: 10, attackCooldown: 0.9, aggroRange: 9, nightOnly: false, xp: 30, radius: 0.4,
    drops: [coin(6), { item: 'water', qty: 1, chance: 0.4 }, { item: 'scrap_metal', qty: 1, chance: 0.3 }, { item: 'sunstone', qty: 1, chance: 0.06 }], color: '#a0603a',
    behavior: 'melee', thief: { chance: 0.35, coins: 25, fleeAt: 0.4 }, pack: { min: 2, max: 3 }, family: 'humanoid', resist: { holy: 1.3, fire: 0.8 },
    art: { shape: 'bandit', color: '#a0603a', accent: '#e8d0a0', scale: 1 },
  },
  // Burrower: swims under the sand (untargetable), erupts under you after a warning circle, then dives again.
  sand_worm: {
    kind: 'sand_worm', name: 'Giun cát', maxHp: 140, speed: 2.4, damage: 15, attackCooldown: 1.3, aggroRange: 11, nightOnly: false, xp: 50, radius: 0.55,
    drops: [{ item: 'hide', qty: 2 }, { item: 'sunstone', qty: 1, chance: 0.12 }, coin(4)], color: '#b08050',
    behavior: 'burrower', burrow: { surface: 1.5, up: 4 }, slam: { every: 99, range: 0, r: 1.7, warn: 0.9, mult: 1.6 }, family: 'beast',
    resist: { ice: 1.5, physical: 0.85, fire: 0.7 },
    art: { shape: 'worm', color: '#b08050', accent: '#e0b080', scale: 1.5 },
  },
  // Sun elemental: by day only, fire bolts that burn, bursts into flame on death; immune to fire, ice douses it.
  sun_elemental: {
    kind: 'sun_elemental', name: 'Tinh linh mặt trời', maxHp: 75, speed: 2.2, damage: 12, attackCooldown: 1.6, aggroRange: 10, nightOnly: false, xp: 36, radius: 0.45,
    drops: [{ item: 'sunstone', qty: 1, chance: 0.15 }, { item: 'mana_crystal', qty: 1, chance: 0.05 }, coin(3)], color: '#ffd060',
    behavior: 'ranged', ranged: { range: 7, speed: 8, keepAway: 5 }, onHit: { id: 'burn', chance: 0.6, dur: 3, power: 0.3 },
    deathBurst: { r: 2.2, warn: 0.8, mult: 1.1, status: 'burn', statusDur: 3 }, family: 'elemental', element: 'fire', resist: { fire: 0, ice: 1.6, holy: 0.5, poison: 0 },
    art: { shape: 'elemental', color: '#ffd060', accent: '#fff3b0', glow: '#ffe066', scale: 1.1 },
  },
  // Zone boss: sand storms that slow and cut, a sand shield (takes almost nothing for a few seconds), charges.
  desert_guardian: {
    kind: 'desert_guardian', name: 'Thần Giữ Sa Mạc', maxHp: 1900, speed: 2.3, damage: 19, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 150, radius: 0.9, armor: 20,
    drops: [], color: '#d8b060', nestBoss: true, zoneBoss: true, onHit: { id: 'poison', chance: 0.35, dur: 5, power: 0.3 }, family: 'construct', element: 'fire',
    resist: { ice: 1.4, fire: 0.5, poison: 0 },
    art: { shape: 'guardian', color: '#d8b060', accent: '#7a4a2a', glow: '#ffe066', scale: 2.2 },
  },

  // ================================================================ Bờ Biển Vực Thẳm (coast)
  // Crab: shell in front (×0.5), soft behind (×1.5): walk around it. Lightning cooks it.
  reef_crab: {
    kind: 'reef_crab', name: 'Cua rạn', maxHp: 65, speed: 2.1, damage: 11, attackCooldown: 1.2, aggroRange: 7, nightOnly: false, xp: 34, radius: 0.45, armor: 15,
    drops: [{ item: 'fish_raw', qty: 1 }, { item: 'pearl', qty: 1, chance: 0.08 }, coin(2)], color: '#c0503a',
    behavior: 'melee', shield: { front: 0.5, back: 1.5 }, family: 'aquatic', resist: { lightning: 1.5, ice: 0.7, fire: 0.8 },
    art: { shape: 'crab', color: '#c0503a', accent: '#f0a080', scale: 1 },
  },
  // Drowned crew: night only, comes in groups of 2–4, stronger at night, weak to holy.
  drowned_sailor: {
    kind: 'drowned_sailor', name: 'Thủy thủ chết đuối', maxHp: 70, speed: 2.1, damage: 11, attackCooldown: 1.1, aggroRange: 9, nightOnly: true, xp: 30, radius: 0.42,
    drops: [{ item: 'bone_dust', qty: 1, chance: 0.5 }, { item: 'pearl', qty: 1, chance: 0.06 }, coin(4)], color: '#4a6a7a',
    behavior: 'melee', pack: { min: 2, max: 4 }, nightBuff: true, onHit: { id: 'slow', chance: 0.3, dur: 2, power: 0.3 }, family: 'undead', element: 'shadow',
    resist: { holy: 1.6, lightning: 1.3, ice: 0.6, poison: 0 },
    art: { shape: 'soldier', color: '#4a6a7a', accent: '#a0c0a0', scale: 1 },
  },
  // Siren: heals the sea creatures around her and sings weakening bolts; stay on her first.
  siren: {
    kind: 'siren', name: 'Nàng tiên cá', maxHp: 70, speed: 2.4, damage: 10, attackCooldown: 1.7, aggroRange: 11, nightOnly: false, xp: 40, radius: 0.42,
    drops: [{ item: 'pearl', qty: 1, chance: 0.15 }, { item: 'fish_raw', qty: 1 }, coin(5)], color: '#6ac0c0',
    behavior: 'healer', ranged: { range: 7, speed: 8, keepAway: 5.5 }, heal: { every: 5, r: 8, frac: 0.15 }, onHit: { id: 'weaken', chance: 0.4, dur: 4, power: 0.2 },
    family: 'aquatic', element: 'ice', resist: { lightning: 1.5, shadow: 1.3, ice: 0.5 },
    art: { shape: 'siren', color: '#6ac0c0', accent: '#f0c0d0', glow: '#9fe8ff', scale: 1 },
  },
  // Sea serpent: lunges along a warned line from a distance (charger), knocks you back.
  sea_serpent: {
    kind: 'sea_serpent', name: 'Rắn biển', maxHp: 110, speed: 2.6, damage: 13, attackCooldown: 1.1, aggroRange: 10, nightOnly: false, xp: 46, radius: 0.5,
    drops: [{ item: 'hide', qty: 2 }, { item: 'fish_raw', qty: 2 }, { item: 'pearl', qty: 1, chance: 0.1 }, coin(3)], color: '#2a6a8a',
    behavior: 'charger', charge: { every: 5, range: 8, speed: 10, mult: 1.6 }, family: 'aquatic', resist: { lightning: 1.5, ice: 0.6 },
    art: { shape: 'serpent', color: '#2a6a8a', accent: '#a0e0e0', scale: 1.3 },
  },
  // Zone boss: tentacles slam down around you in sequence, an ink wave, summons drowned sailors.
  abyss_kraken: {
    kind: 'abyss_kraken', name: 'Thủy Quái Vực Sâu', maxHp: 2100, speed: 1.8, damage: 20, attackCooldown: 1.4, aggroRange: 11, nightOnly: false, xp: 150, radius: 1.0,
    drops: [], color: '#3a2a5a', nestBoss: true, zoneBoss: true, family: 'aquatic', element: 'shadow', resist: { lightning: 1.5, ice: 0.5, fire: 0.8 },
    art: { shape: 'kraken', color: '#3a2a5a', accent: '#a05aa0', glow: '#6a4aff', scale: 2.4 },
  },

  // ================================================================ Núi Lửa Tro Tàn (volcano)
  // Fire elemental: fast burning bolts at range; ice douses it, fire heals nothing (immune).
  fire_elemental: {
    kind: 'fire_elemental', name: 'Tinh linh lửa', maxHp: 62, speed: 2.4, damage: 12, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 34, radius: 0.45,
    drops: [{ item: 'obsidian', qty: 1, chance: 0.1 }, { item: 'charcoal', qty: 2 }, { item: 'mana_crystal', qty: 1, chance: 0.05 }, coin(3)], color: '#ff7a3a',
    behavior: 'ranged', ranged: { range: 6.5, speed: 10, keepAway: 4 }, onHit: { id: 'burn', chance: 0.7, dur: 3, power: 0.3 }, family: 'elemental', element: 'fire',
    resist: { fire: 0, ice: 1.6, physical: 0.7, poison: 0 },
    art: { shape: 'elemental', color: '#ff7a3a', accent: '#ffd060', glow: '#ff9a4a', scale: 1.1 },
  },
  // Lava slime: burns on touch and bursts into a lava pool when it dies — step away from the warning.
  lava_slime: {
    kind: 'lava_slime', name: 'Nhờn dung nham', maxHp: 72, speed: 1.9, damage: 11, attackCooldown: 1.2, aggroRange: 7, nightOnly: false, xp: 28, radius: 0.48,
    drops: [{ item: 'slime_gel', qty: 1, chance: 0.6 }, { item: 'obsidian', qty: 1, chance: 0.1 }, coin(2)], color: '#e0502a',
    behavior: 'melee', onHit: { id: 'burn', chance: 0.6, dur: 3, power: 0.35 }, deathBurst: { r: 2.2, warn: 1.0, mult: 1.3, status: 'burn', statusDur: 4 },
    family: 'slime', element: 'fire', resist: { fire: 0, ice: 1.5, physical: 0.75 },
    art: { shape: 'slime', color: '#e0502a', accent: '#ffd060', glow: '#ff9a4a', scale: 1.05 },
  },
  // Magma golem: molten front (×0.65), burning slam; ice cracks it.
  magma_golem: {
    kind: 'magma_golem', name: 'Người dung nham', maxHp: 85, speed: 1.4, damage: 15, attackCooldown: 1.9, aggroRange: 7, nightOnly: false, xp: 62, radius: 0.58, armor: 15, buildingMult: 2,
    drops: [{ item: 'obsidian', qty: 2, chance: 0.3 }, { item: 'golem_core', qty: 1, chance: 0.5 }, { item: 'charcoal', qty: 3 }, coin(4)], color: '#5a2a1a',
    behavior: 'brute', slam: { every: 5.5, range: 2.4, r: 2.4, warn: 1.1, mult: 1.4, status: 'burn', statusDur: 4 }, shield: { front: 0.65, back: 1.2 }, family: 'construct',
    element: 'fire', resist: { fire: 0, ice: 1.5, physical: 0.8, poison: 0 },
    art: { shape: 'golem', color: '#5a2a1a', accent: '#ff7a3a', glow: '#ff9a4a', scale: 1.45 },
  },
  // Hellhound pack (3–5): fast, burning bites, strong together; holy burns them.
  infernal_hound: {
    kind: 'infernal_hound', name: 'Chó địa ngục', maxHp: 50, speed: 3.5, damage: 10, attackCooldown: 0.8, aggroRange: 10, nightOnly: false, xp: 22,
    drops: [{ item: 'hide', qty: 1, chance: 0.5 }, { item: 'bone', qty: 1, chance: 0.5 }, { item: 'obsidian', qty: 1, chance: 0.06 }, coin(2)], color: '#8a2a1a',
    behavior: 'melee', pack: { min: 3, max: 5 }, onHit: { id: 'burn', chance: 0.4, dur: 3, power: 0.3 }, family: 'demon', element: 'fire',
    resist: { holy: 1.5, fire: 0.3, ice: 1.3 },
    art: { shape: 'hound', color: '#8a2a1a', accent: '#ff9a3a', glow: '#ff7a3a', scale: 1 },
  },
  // Fire drake: lobs fireballs that land on a warned circle and leave fire; ice weak.
  fire_drake: {
    kind: 'fire_drake', name: 'Rồng lửa con', maxHp: 85, speed: 2.8, damage: 13, attackCooldown: 1.6, aggroRange: 11, nightOnly: false, xp: 44, radius: 0.5,
    drops: [{ item: 'drake_scale', qty: 1, chance: 0.6 }, { item: 'obsidian', qty: 1, chance: 0.1 }, coin(4)], color: '#c04a2a',
    behavior: 'ranged', ranged: { range: 7, speed: 9, keepAway: 4.5 }, slam: { every: 6, range: 8, r: 1.7, warn: 1.1, mult: 1.3, status: 'burn', statusDur: 3 },
    family: 'dragon', element: 'fire', resist: { fire: 0.2, ice: 1.5 },
    art: { shape: 'drake', color: '#c04a2a', accent: '#ffd060', glow: '#ff9a4a', scale: 1.2 },
  },
  // Zone boss: lava pools around you, meteor slams, enrage.
  volcano_titan: {
    kind: 'volcano_titan', name: 'Khổng Lồ Dung Nham', maxHp: 1750, speed: 2.0, damage: 21, attackCooldown: 1.5, aggroRange: 11, nightOnly: false, xp: 150, radius: 1.0, armor: 20,
    drops: [], color: '#6a2a1a', nestBoss: true, zoneBoss: true, onHit: { id: 'burn', chance: 0.4, dur: 4, power: 0.3 }, family: 'giant', element: 'fire',
    resist: { fire: 0, ice: 1.5, physical: 0.85 },
    art: { shape: 'titan', color: '#6a2a1a', accent: '#ff7a3a', glow: '#ff9a4a', scale: 2.5 },
  },

  // ================================================================ Vùng Đất Bóng Tối (shadow)
  // Shadow creature: invisible until close, nearly immune to blows (×0.5), holy tears it apart; stronger at night.
  shadow_creature: {
    kind: 'shadow_creature', name: 'Sinh vật bóng tối', maxHp: 65, speed: 3.1, damage: 14, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 32, radius: 0.42,
    drops: [{ item: 'shadow_essence', qty: 1, chance: 0.5 }, { item: 'ectoplasm', qty: 1, chance: 0.4 }, { item: 'void_shard', qty: 1, chance: 0.08 }, coin(3)], color: '#2a2040',
    behavior: 'ambush', ambushRange: 5, leap: 4, nightBuff: true, onHit: { id: 'curse', chance: 0.3, dur: 4, power: 0.25 }, family: 'spirit', element: 'shadow',
    resist: { physical: 0.5, holy: 1.7, shadow: 0, poison: 0 },
    art: { shape: 'shade', color: '#2a2040', accent: '#9a7cc8', glow: '#9a7cc8', scale: 1 },
  },
  // Skeleton warrior: comes in groups of 2–3 with archers, breaks on blunt blows (physical ×1.2), no poison.
  skeleton_warrior: {
    kind: 'skeleton_warrior', name: 'Chiến binh xương', maxHp: 70, speed: 2.4, damage: 12, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 26, radius: 0.42, armor: 10,
    drops: [{ item: 'bone', qty: 2 }, { item: 'bone_dust', qty: 1, chance: 0.6 }, { item: 'void_shard', qty: 1, chance: 0.05 }, coin(3)], color: '#d8d2bf',
    behavior: 'melee', pack: { min: 2, max: 3, leader: 'skeleton_archer' }, family: 'undead', element: 'shadow',
    resist: { holy: 1.6, physical: 1.2, poison: 0, shadow: 0.5 },
    art: { shape: 'skeleton', color: '#d8d2bf', accent: '#8a8070', scale: 1 },
  },
  // Skeleton archer: dodgeable bone arrows from 4–7 tiles, backs off when you close in.
  skeleton_archer: {
    kind: 'skeleton_archer', name: 'Cung thủ xương', maxHp: 50, speed: 2.4, damage: 11, attackCooldown: 1.4, aggroRange: 10, nightOnly: false, xp: 24, radius: 0.4, armor: 5,
    drops: [{ item: 'bone', qty: 1 }, { item: 'arrow', qty: 5, chance: 0.5 }, { item: 'void_shard', qty: 1, chance: 0.05 }, coin(3)], color: '#c8c0a8',
    behavior: 'ranged', ranged: { range: 7.5, speed: 10, keepAway: 4.5 }, family: 'undead', element: 'shadow', resist: { holy: 1.6, poison: 0, shadow: 0.5 },
    art: { shape: 'skeleton', color: '#c8c0a8', accent: '#6a4a2a', scale: 0.95 },
  },
  // Dark mage: shadow bolts, a warned shadow nova at your feet, raises skeleton warriors.
  dark_mage: {
    kind: 'dark_mage', name: 'Pháp sư hắc ám', maxHp: 90, speed: 2.1, damage: 14, attackCooldown: 1.8, aggroRange: 11, nightOnly: false, xp: 50, radius: 0.42,
    drops: [{ item: 'shadow_essence', qty: 1, chance: 0.6 }, { item: 'mana_crystal', qty: 1, chance: 0.1 }, { item: 'void_shard', qty: 1, chance: 0.12 }, coin(6)], color: '#3a2a5a',
    behavior: 'caster', ranged: { range: 7.5, speed: 8, keepAway: 5.5 }, summon: { kind: 'skeleton_warrior', n: 1, every: 13, max: 2 },
    slam: { every: 7, range: 7, r: 1.8, warn: 1.1, mult: 1.4, status: 'curse', statusDur: 4 }, family: 'humanoid', element: 'shadow', resist: { holy: 1.5, shadow: 0.3 },
    art: { shape: 'mage', color: '#3a2a5a', accent: '#9a7cc8', glow: '#9a7cc8', scale: 1 },
  },
  // Death knight: frontal shield and a long warned charge; strongest at night.
  death_knight: {
    kind: 'death_knight', name: 'Kỵ sĩ tử thần', maxHp: 105, speed: 2.3, damage: 16, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 70, radius: 0.52, armor: 15,
    drops: [{ item: 'shadow_essence', qty: 2, chance: 0.6 }, { item: 'soul_core', qty: 1, chance: 0.03 }, { item: 'void_shard', qty: 1, chance: 0.15 }, coin(8)], color: '#2a2a3a',
    behavior: 'charger', charge: { every: 7, range: 8, speed: 9.5, mult: 1.5 }, shield: { front: 0.6, back: 1.2 }, nightBuff: true, family: 'undead', element: 'shadow',
    resist: { holy: 1.6, shadow: 0, poison: 0 },
    art: { shape: 'knight', color: '#2a2a3a', accent: '#c03a3a', glow: '#9a2a4a', scale: 1.25 },
  },
  // Zone boss: raises skeletons, shadow novas around itself, and in its last phase hides its soul in a phylactery.
  lich_king: {
    kind: 'lich_king', name: 'Chúa Tể Bóng Đêm', maxHp: 2250, speed: 2.1, damage: 20, attackCooldown: 1.5, aggroRange: 11, nightOnly: false, xp: 150, radius: 0.85,
    drops: [], color: '#2a1a3a', nestBoss: true, zoneBoss: true, onHit: { id: 'curse', chance: 0.4, dur: 5, power: 0.25 }, family: 'undead', element: 'shadow',
    resist: { holy: 1.5, shadow: 0, poison: 0 },
    art: { shape: 'lich', color: '#2a1a3a', accent: '#9a7cc8', glow: '#b08ae8', scale: 2.1 },
  },

  // ================================================================ Quần Đảo Thiên Không (celestial)
  // Celestial guardian: shield in front, holy slam; shadow breaks it.
  celestial_guardian: {
    kind: 'celestial_guardian', name: 'Vệ binh thiên giới', maxHp: 80, speed: 1.8, damage: 15, attackCooldown: 1.6, aggroRange: 8, nightOnly: false, xp: 64, radius: 0.55, armor: 15,
    drops: [{ item: 'starshard', qty: 1, chance: 0.15 }, { item: 'golem_core', qty: 1, chance: 0.3 }, { item: 'star_metal', qty: 1, chance: 0.02 }, coin(6)], color: '#e8e0c0',
    behavior: 'brute', slam: { every: 6, range: 2.4, r: 2.4, warn: 1.0, mult: 1.3 }, shield: { front: 0.6, back: 1.2 }, family: 'construct', element: 'holy',
    resist: { shadow: 1.6, holy: 0, lightning: 0.8, poison: 0 },
    art: { shape: 'guardian', color: '#e8e0c0', accent: '#ffd060', glow: '#fff3b0', scale: 1.4 },
  },
  // Astral spirit: drifts and heals the island's guardians, star bolts; blows half pass through it (×0.7).
  astral_spirit: {
    kind: 'astral_spirit', name: 'Linh hồn tinh tú', maxHp: 68, speed: 2.8, damage: 13, attackCooldown: 1.6, aggroRange: 11, nightOnly: false, xp: 44, radius: 0.4,
    drops: [{ item: 'ectoplasm', qty: 1, chance: 0.6 }, { item: 'starshard', qty: 1, chance: 0.12 }, { item: 'mana_crystal', qty: 1, chance: 0.08 }, coin(5)], color: '#bcd3f2',
    behavior: 'healer', ranged: { range: 7.5, speed: 9, keepAway: 5.5 }, heal: { every: 4.5, r: 9, frac: 0.12 }, family: 'spirit', element: 'lightning',
    resist: { physical: 0.7, shadow: 1.6, lightning: 0.3, poison: 0 },
    art: { shape: 'spirit', color: '#bcd3f2', accent: '#ffffff', glow: '#cfe4ff', scale: 1 },
  },
  // Divine sentinel: long-range light bolts, and a warned pillar of light on your spot every few seconds.
  divine_sentinel: {
    kind: 'divine_sentinel', name: 'Lính canh thần thánh', maxHp: 90, speed: 2.4, damage: 14, attackCooldown: 1.5, aggroRange: 11, nightOnly: false, xp: 55, radius: 0.48, armor: 10,
    drops: [{ item: 'starshard', qty: 1, chance: 0.15 }, { item: 'scrap_metal', qty: 2 }, { item: 'star_metal', qty: 1, chance: 0.02 }, coin(6)], color: '#f0e8d0',
    behavior: 'ranged', ranged: { range: 8.5, speed: 12, keepAway: 5 }, slam: { every: 6, range: 9, r: 1.5, warn: 1.0, mult: 1.5 }, family: 'construct', element: 'holy',
    resist: { shadow: 1.6, holy: 0, lightning: 0.7, poison: 0 },
    art: { shape: 'sentinel', color: '#f0e8d0', accent: '#ffd060', glow: '#fff3b0', scale: 1.2 },
  },
  // Zone boss: star fall all over the arena, a holy nova, summons guardians.
  celestial_titan: {
    kind: 'celestial_titan', name: 'Thần Hộ Đảo', maxHp: 1750, speed: 2.1, damage: 22, attackCooldown: 1.4, aggroRange: 11, nightOnly: false, xp: 150, radius: 1.0, armor: 25,
    drops: [], color: '#e8e0f0', nestBoss: true, zoneBoss: true, family: 'giant', element: 'holy', resist: { shadow: 1.5, holy: 0, lightning: 0.7 },
    art: { shape: 'titan', color: '#e8e0f0', accent: '#ffd060', glow: '#fff3b0', scale: 2.5 },
  },
  // World boss: roams the celestial islands; crystal breath cone, shard rain, takes off and dives. Group fight.
  crystal_dragon: {
    kind: 'crystal_dragon', name: 'Rồng Pha Lê', maxHp: 1800, speed: 2.4, damage: 24, attackCooldown: 1.3, aggroRange: 12, nightOnly: false, xp: 300, radius: 1.1, armor: 30,
    drops: [], color: '#a8e0ff', nestBoss: true, worldBoss: true, family: 'dragon', element: 'ice', resist: { lightning: 1.4, ice: 0.3, physical: 0.85, poison: 0 },
    art: { shape: 'dragon', color: '#a8e0ff', accent: '#ffffff', glow: '#cfefff', scale: 2.8 },
  },

  // ================================================================ Anywhere
  // Treasure goblin (rare): never attacks, runs from you, vanishes after 40 s; drops a pile of coins and a chest item.
  treasure_goblin: {
    kind: 'treasure_goblin', name: 'Yêu tinh kho báu', maxHp: 120, speed: 3.6, damage: 0, attackCooldown: 9, aggroRange: 9, nightOnly: false, xp: 40, radius: 0.36,
    drops: [coin(40)], color: '#d8b030', behavior: 'passive', rare: true, despawnSec: 40, family: 'humanoid', resist: { holy: 1.3, poison: 0.5 },
    art: { shape: 'goblin', color: '#d8b030', accent: '#7a5a1a', glow: '#ffe066', scale: 0.85 },
  },
  // Trial wraith: comes at night for one player whose evolution trial is unfinished; a kill counts as a boss for the trial.
  trial_wraith: {
    kind: 'trial_wraith', name: 'Bóng ma thử thách', maxHp: 320, speed: 2.9, damage: 14, attackCooldown: 1.2, aggroRange: 14, nightOnly: false, xp: 120, radius: 0.5,
    drops: [{ item: 'ectoplasm', qty: 2 }, { item: 'shadow_essence', qty: 1 }, coin(10)], color: '#6a5a9a', evolution: true,
    slam: { every: 7, range: 6, r: 2, warn: 1.1, mult: 1.4, status: 'curse', statusDur: 4 }, family: 'spirit', element: 'shadow',
    resist: { physical: 0.7, holy: 1.6, shadow: 0, poison: 0 },
    art: { shape: 'wraith', color: '#6a5a9a', accent: '#d8c8ff', glow: '#b08ae8', scale: 1.3 },
  },
};
