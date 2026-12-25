/**
 * Monsters of the layer zones (canopy, underground, underwater, sky, divine) and of the outlaws (factions.ts OUTLAWS), 2026-12-23.
 * Spread into BESTIARY_MONSTERS (bestiaryMonsters.ts). Base numbers are level-1 numbers like the other kinds; the level of the place
 * (worldLevel.ts levelScale) makes them strong. Heavies stay near 85–140 hp and zone bosses near 2000–2700 hp so that a fight of equal
 * level lasts as long as in the surface zones. Numbers chosen by Claude, not yet approved by the user.
 *
 * New traits (LayerTraits in bestiary.ts, server/src/monsterAiTraits.ts): shock, circle, lob, parry, beam, echo. The comment above each
 * kind says how it plays; `lore` is the bestiary text players read.
 */
import type { MonsterDef } from './data';
import type { ItemId, MonsterKind } from './types';

export type LayerKind =
  | 'elf_renegade' | 'canopy_stalker' | 'sap_elemental' | 'moth_queen'
  | 'goblin_bomber' | 'cave_crawler' | 'spore_brute' | 'rootgnawer'
  | 'dwarf_oathbreaker' | 'forge_construct' | 'deep_mole' | 'blind_drake'
  | 'prism_slime' | 'crystal_bat' | 'shard_golem' | 'slime_emperor'
  | 'lamia_zealot' | 'temple_cobra' | 'stone_sentinel' | 'medusa_queen'
  | 'reef_shark' | 'jelly_drifter' | 'spine_puffer' | 'reef_king_crab'
  | 'deep_raider' | 'trident_automaton' | 'abyss_eel' | 'leviathan'
  | 'drake_rider' | 'storm_harpy' | 'cloud_wyrmling' | 'storm_matriarch'
  | 'bone_colossus' | 'wailing_shade' | 'grave_hound' | 'bone_king'
  | 'blood_thrall' | 'vampire_duelist' | 'blood_bat'
  | 'imp' | 'pit_fiend' | 'hell_knight' | 'demon_king'
  | 'trial_construct' | 'light_lion' | 'gate_warden'
  | 'fallen_seraph' | 'corrupted_acolyte' | 'hollow_echo' | 'fallen_ishkara' | 'fallen_belthas' | 'fallen_morvath';

const coin = (qty: number, chance?: number) => ({ item: 'coin' as const, qty, ...(chance !== undefined ? { chance } : {}) });
const drop = (item: ItemId, chance: number, qty = 1) => ({ item, qty, chance });

export const LAYER_MONSTERS: Record<LayerKind, MonsterDef> = {
  // ================================================================ canopy (Gai Máu + the wild treetops)
  // Archer that keeps its distance and marks you with thorn arrows (bleed); comes in pairs.
  elf_renegade: {
    kind: 'elf_renegade', name: 'Tiên phản tộc', maxHp: 52, speed: 3.0, damage: 9, attackCooldown: 1.4, aggroRange: 11, nightOnly: false, xp: 24, radius: 0.38,
    drops: [drop('arrow', 0.6, 5), drop('moonleaf', 0.08), drop('cloth', 0.3), coin(3)], color: '#4f7a4a',
    behavior: 'ranged', ranged: { range: 7.5, speed: 12, keepAway: 4.5 }, onHit: { id: 'bleed', chance: 0.4, dur: 4, power: 0.25 }, pack: { min: 1, max: 2 }, family: 'humanoid',
    element: 'nature', resist: { nature: 0.6, shadow: 1.3 },
    lore: 'Người của Gai Máu đã bỏ lời thề giữ rừng. Mũi tên gai của họ làm vết thương chảy máu; áp sát thì họ lùi lại ngay.',
    art: { shape: 'bandit', color: '#3f6a42', accent: '#b23a3a', scale: 1 },
  },
  // Cat-like ambusher on the branches: unseen until 4.5 tiles, long leap, then a second pounce as a charge.
  canopy_stalker: {
    kind: 'canopy_stalker', name: 'Báo tán lá', maxHp: 58, speed: 3.4, damage: 11, attackCooldown: 0.9, aggroRange: 9, nightOnly: false, xp: 26, radius: 0.42,
    drops: [drop('hide', 0.7, 2), drop('raw_meat', 0.8, 2), drop('moonleaf', 0.06), coin(1, 0.5)], color: '#2f4a3a',
    behavior: 'ambush', ambushRange: 4.5, leap: 4, charge: { every: 7, range: 7, speed: 10, mult: 1.4 }, family: 'beast', resist: { fire: 1.3, nature: 0.7 },
    lore: 'Nằm im trên cành cho tới khi con mồi ở ngay bên dưới. Thấy vạch đỏ thì bước ngang: cú vồ thứ hai của nó chỉ đi thẳng.',
    art: { shape: 'hound', color: '#2f4a3a', accent: '#8fc27a', glow: '#c8ff7a', scale: 1.05 },
  },
  // Slow walking sap: every hit glues (slow); bursts into a sticky patch when it dies.
  sap_elemental: {
    kind: 'sap_elemental', name: 'Tinh linh nhựa cây', maxHp: 95, speed: 1.7, damage: 11, attackCooldown: 1.4, aggroRange: 7, nightOnly: false, xp: 32, radius: 0.48,
    drops: [drop('moonleaf', 0.12), drop('slime_gel', 0.5), drop('heartwood', 0.2), coin(2)], color: '#c98a2a',
    behavior: 'melee', onHit: { id: 'slow', chance: 0.7, dur: 2.5, power: 0.4 }, deathBurst: { r: 1.8, warn: 0.9, mult: 0.8, status: 'slow', statusDur: 4 }, regen: 0.003, family: 'elemental',
    element: 'nature', resist: { fire: 1.6, nature: 0, physical: 0.8, poison: 0.5 },
    lore: 'Nhựa của cây cổ thụ có ý thức riêng. Nó dính chặt mọi thứ chạm vào, nhưng bắt lửa rất nhanh. Lửa cũng làm nó thôi tự lành.',
    art: { shape: 'elemental', color: '#c98a2a', accent: '#ffd98a', glow: '#ffc04a', scale: 1.1 },
  },
  // Zone boss: takes off and dives, sleep-dust circles chase you, moth swarm (bats of the canopy) at 66 / 33 %.
  moth_queen: {
    kind: 'moth_queen', name: 'Nữ Hoàng Bướm Đêm', maxHp: 2100, speed: 2.7, damage: 16, attackCooldown: 1.2, aggroRange: 11, nightOnly: false, xp: 150, radius: 0.85,
    drops: [], color: '#8a7ab8', nestBoss: true, zoneBoss: true, family: 'insect', element: 'nature', resist: { fire: 1.5, lightning: 1.2, nature: 0.5 },
    lore: 'Phấn cánh của bà ru cả khu rừng vào giấc ngủ. Bụi phấn rơi đuổi theo bước chân: đừng dừng lại, cũng đừng chạy vòng về chỗ cũ.',
    art: { shape: 'wyvern', color: '#8a7ab8', accent: '#f0e0b0', glow: '#d0b0ff', scale: 2.2 },
  },

  // ================================================================ ironroot (Băng Mũ Đỏ + the cavern)
  // Throws bombs (warned circles) and runs off after each one; blows up when it dies.
  goblin_bomber: {
    kind: 'goblin_bomber', name: 'Yêu tinh ném bom', maxHp: 44, speed: 3.0, damage: 10, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 26, radius: 0.36,
    drops: [drop('charcoal', 0.6, 2), drop('scrap_metal', 0.3), drop('glowcap', 0.08), coin(4)], color: '#7a8f3a',
    behavior: 'melee', lob: { every: 3.2, range: 7.5, r: 1.6, warn: 1.1, mult: 1.3, status: 'burn', statusDur: 2, flee: 1.4 }, deathBurst: { r: 1.7, warn: 0.9, mult: 1.1, status: 'burn', statusDur: 2 },
    family: 'humanoid', element: 'fire', resist: { fire: 0.6, lightning: 1.3, holy: 1.2 },
    lore: 'Ném xong là chạy. Túi thuốc nổ của nó vẫn cháy sau khi nó ngã, nên đừng đứng nhặt đồ ngay.',
    art: { shape: 'goblin', color: '#7a8f3a', accent: '#c8302a', glow: '#ffb04a', scale: 0.85 },
  },
  // Many-legged pack hunter: fast weak bites that poison; a nest of 3–4.
  cave_crawler: {
    kind: 'cave_crawler', name: 'Rết hang', maxHp: 34, speed: 3.2, damage: 7, attackCooldown: 0.8, aggroRange: 8, nightOnly: false, xp: 15, radius: 0.38,
    drops: [drop('venom_sac', 0.35), drop('bone', 0.3), drop('glowcap', 0.05), coin(1, 0.5)], color: '#6a4a3a',
    behavior: 'melee', pack: { min: 3, max: 4 }, onHit: { id: 'poison', chance: 0.35, dur: 4, power: 0.2 }, family: 'insect', element: 'poison', resist: { poison: 0.3, fire: 1.4, ice: 1.2 },
    lore: 'Đánh một con là cả ổ kéo tới. Chúng sợ lửa và chậm lại khi trời lạnh.',
    art: { shape: 'worm', color: '#6a4a3a', accent: '#d08a4a', scale: 0.8 },
  },
  // Slow fungus giant: spore slam that leaves you weak; heals the pack around it with spores.
  spore_brute: {
    kind: 'spore_brute', name: 'Khổng lồ bào tử', maxHp: 120, speed: 1.6, damage: 14, attackCooldown: 1.7, aggroRange: 7, nightOnly: false, xp: 44, radius: 0.55,
    drops: [drop('mushroom', 0.9, 3), drop('glowcap', 0.15), coin(3)], color: '#5a7a8a',
    behavior: 'brute', slam: { every: 6, range: 2.6, r: 2.5, warn: 1.1, mult: 1.2, status: 'weaken', statusDur: 5 }, heal: { every: 8, r: 6, frac: 0.12 }, family: 'plant', element: 'poison',
    resist: { fire: 1.6, poison: 0, nature: 0.5 },
    lore: 'Đám nấm phát sáng trên lưng nó nuôi cả hang. Mỗi cú đập tung bào tử làm tay chân rã rời; hạ nó trước, nếu không đồng bọn sẽ lành lại.',
    art: { shape: 'mushroom', color: '#5a7a8a', accent: '#8affd0', glow: '#6affc8', scale: 1.45 },
  },
  // Zone boss: dives into the ground and erupts under you, gnawed roots whip up around you, calls crawlers.
  rootgnawer: {
    kind: 'rootgnawer', name: 'Đại Vương Gặm Rễ', maxHp: 2300, speed: 2.4, damage: 17, attackCooldown: 1.2, aggroRange: 10, nightOnly: false, xp: 150, radius: 0.9,
    drops: [], color: '#7a5a4a', nestBoss: true, zoneBoss: true, family: 'beast', element: 'nature', resist: { fire: 1.3, nature: 0.6, ice: 1.2 },
    lore: 'Con chuột chũi già đã gặm rễ Cây Mẹ suốt trăm năm. Khi nó lặn xuống, hãy nhìn vòng đất nứt dưới chân.',
    art: { shape: 'leech', color: '#7a5a4a', accent: '#e8d8c0', glow: '#ff9a6a', scale: 2.4 },
  },

  // ================================================================ stonehalls (Kẻ Phá Thề + the old forges)
  // Shield-bearer: blocks the front, hammer that breaks armor (weaken); go round it.
  dwarf_oathbreaker: {
    kind: 'dwarf_oathbreaker', name: 'Người lùn phá thề', maxHp: 76, speed: 2.1, damage: 13, attackCooldown: 1.3, aggroRange: 9, nightOnly: false, xp: 40, radius: 0.44, armor: 12, buildingMult: 1.5,
    drops: [drop('iron_ore', 0.5, 2), drop('charcoal', 0.4, 2), drop('mithril_ore', 0.08), coin(5)], color: '#8a5a3a',
    behavior: 'melee', shield: { front: 0.55, back: 1.25 }, onHit: { id: 'weaken', chance: 0.3, dur: 4, power: 0.2 }, family: 'humanoid', resist: { fire: 0.7, lightning: 1.4, physical: 0.9 },
    lore: 'Bị xóa tên khỏi bia đá của dòng họ, họ cướp lại những gì từng rèn. Tấm khiên che kín mặt trước, còn lưng thì không.',
    art: { shape: 'soldier', color: '#8a5a3a', accent: '#c8ccd4', scale: 0.95 },
  },
  // Construct with an armored front and an open furnace at its back (×1.5); fires a molten line.
  forge_construct: {
    kind: 'forge_construct', name: 'Cỗ máy lò rèn', maxHp: 88, speed: 1.4, damage: 15, attackCooldown: 1.8, aggroRange: 8, nightOnly: false, xp: 58, radius: 0.56, armor: 15, buildingMult: 2,
    drops: [drop('scrap_metal', 0.8, 2), drop('golem_core', 0.35), drop('mithril_ore', 0.15), coin(4)], color: '#6a6a74',
    behavior: 'melee', shield: { front: 0.5, back: 1.5 }, beam: { every: 6, range: 7, warn: 1.1, half: 0.6, mult: 1.4, status: 'burn', statusDur: 3 }, windup: 0.5, family: 'construct', element: 'fire',
    resist: { lightning: 1.5, ice: 1.3, fire: 0.3, poison: 0, physical: 0.85 },
    lore: 'Vẫn rèn theo mệnh lệnh của người chủ đã chết. Cửa lò sau lưng nó không đóng được: đó là chỗ để đánh.',
    art: { shape: 'golem', color: '#6a6a74', accent: '#ff8a3a', glow: '#ff7a2a', scale: 1.35 },
  },
  // Burrower: hides under the rail beds, comes up under your feet, stuns nobody but hits hard.
  deep_mole: {
    kind: 'deep_mole', name: 'Chuột chũi vực sâu', maxHp: 75, speed: 2.5, damage: 13, attackCooldown: 1.2, aggroRange: 9, nightOnly: false, xp: 36, radius: 0.46,
    drops: [drop('hide', 0.6, 2), drop('raw_meat', 0.6, 2), drop('mithril_ore', 0.1), coin(2)], color: '#4a4048',
    behavior: 'burrower', burrow: { surface: 1.5, up: 4 }, slam: { every: 99, range: 0, r: 1.7, warn: 0.9, mult: 1.4 }, family: 'beast', resist: { holy: 1.2, ice: 1.4, physical: 0.9 },
    lore: 'Không có mắt, nghe tiếng bước chân qua đá. Lúc nó vừa trồi lên là lúc nó chậm nhất.',
    art: { shape: 'leech', color: '#4a4048', accent: '#e0b0a0', scale: 1.2 },
  },
  // Zone boss: blind, hears; stone breath in a cone, slam, falling ceiling (rain), enrages in the dark.
  blind_drake: {
    kind: 'blind_drake', name: 'Rồng Đá Mù', maxHp: 2500, speed: 2.2, damage: 18, attackCooldown: 1.3, aggroRange: 11, nightOnly: false, xp: 150, radius: 0.95, armor: 10,
    drops: [], color: '#7a7468', nestBoss: true, zoneBoss: true, family: 'dragon', element: 'physical', resist: { ice: 1.3, lightning: 1.3, fire: 0.7, physical: 0.85, poison: 0.5 },
    lore: 'Nó ngủ dưới đại sảnh từ trước khi người lùn đục nhát đá đầu tiên. Tiếng gầm của nó đủ để trần hang rơi xuống.',
    art: { shape: 'wyvern', color: '#7a7468', accent: '#d8d0b8', glow: '#a0c8ff', scale: 2.4 },
  },

  // ================================================================ grotto (Bầy Nhớt Hoang + crystals)
  // Splits into two slimelings; each hit has a random-looking color but always chills (slow).
  prism_slime: {
    kind: 'prism_slime', name: 'Nhớt lăng kính', maxHp: 72, speed: 2.0, damage: 10, attackCooldown: 1.2, aggroRange: 7, nightOnly: false, xp: 26, radius: 0.46,
    drops: [drop('slime_gel', 0.8, 2), drop('prism_shard', 0.1), coin(2)], color: '#b07ae0',
    behavior: 'splitter', split: { kind: 'slimeling', n: 2 }, onHit: { id: 'slow', chance: 0.35, dur: 2, power: 0.3 }, family: 'slime', element: 'lightning', resist: { lightning: 0, physical: 0.75, ice: 1.4 },
    lore: 'Nhớt hoang đã nuốt pha lê. Sét chạy qua người nó mà không hề gì, nhưng cái lạnh làm nó nứt.',
    art: { shape: 'slime', color: '#b07ae0', accent: '#e8f8ff', glow: '#e0a0ff', scale: 1.05 },
  },
  // Flyer that never melees for long: swoops and lets out a shriek ring (slow) around itself.
  crystal_bat: {
    kind: 'crystal_bat', name: 'Dơi pha lê', maxHp: 32, speed: 3.8, damage: 8, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 20, radius: 0.34,
    drops: [drop('prism_shard', 0.07), drop('bone_dust', 0.3), coin(1, 0.6)], color: '#7ac8e0',
    behavior: 'flyer', shock: { every: 6, r: 2, warn: 0.8, mult: 0.8, status: 'slow', statusDur: 2 }, pack: { min: 2, max: 3 }, family: 'beast', element: 'lightning', resist: { lightning: 0.5, physical: 1.2, nature: 1.2 },
    lore: 'Tiếng rít của nó cộng hưởng qua pha lê làm người nghe loạng choạng. Thấy vòng sáng quanh nó thì lùi hai bước.',
    art: { shape: 'bat', color: '#7ac8e0', accent: '#e8f8ff', glow: '#8fe8ff', scale: 0.95 },
  },
  // Crystal golem: fires a straight light beam (line telegraph), shatters into shards when it dies.
  shard_golem: {
    kind: 'shard_golem', name: 'Người pha lê', maxHp: 110, speed: 1.4, damage: 15, attackCooldown: 1.8, aggroRange: 9, nightOnly: false, xp: 58, radius: 0.56, armor: 15, buildingMult: 2,
    drops: [drop('golem_core', 0.35), drop('prism_shard', 0.15), drop('mana_crystal', 0.06), coin(4)], color: '#8a9ae0',
    behavior: 'brute', slam: { every: 7, range: 2.2, r: 2.1, warn: 1.1, mult: 1.3 }, beam: { every: 6.5, range: 8, warn: 1.0, half: 0.45, mult: 1.3 }, deathBurst: { r: 2, warn: 1, mult: 1 }, family: 'construct',
    element: 'lightning', resist: { physical: 0.85, nature: 1.3, lightning: 0.4, poison: 0, holy: 1.2 },
    lore: 'Nó gom ánh sáng của cả hang vào lồng ngực rồi bắn ra theo đường thẳng. Khi vỡ, các mảnh văng khắp nơi.',
    art: { shape: 'golem', color: '#8a9ae0', accent: '#ffe0ff', glow: '#c0a0ff', scale: 1.4 },
  },
  // Zone boss: jumps (fly) and lands as a big circle, leaves color pools, throws off slimes at 75 / 50 / 25 %.
  slime_emperor: {
    kind: 'slime_emperor', name: 'Slime Hoàng Đế', maxHp: 1980, speed: 2.0, damage: 17, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 150, radius: 1.0,
    drops: [], color: '#d07ae0', nestBoss: true, zoneBoss: true, regen: 0.0003, family: 'slime', element: 'lightning', resist: { physical: 0.9, ice: 1.4, fire: 1.2, lightning: 0.4, poison: 0.3 },
    lore: 'Vị vua nặng bằng cả một căn nhà, đội vương miện của người đã nuốt. Khi ngài nhảy lên, cái bóng cho biết chỗ ngài rơi xuống.',
    art: { shape: 'slime', color: '#d07ae0', accent: '#ffe066', glow: '#ff9af0', scale: 3 },
  },

  // ================================================================ serpent (Giáo phái Răng Độc + the old temple)
  // Zealot priestess-warrior of the cult: scimitar with venom, strengthens nobody, heals the cult.
  lamia_zealot: {
    kind: 'lamia_zealot', name: 'Tín đồ Răng Độc', maxHp: 78, speed: 2.6, damage: 12, attackCooldown: 1.2, aggroRange: 10, nightOnly: false, xp: 38, radius: 0.45,
    drops: [drop('venom_sac', 0.5), drop('herb', 0.4, 2), drop('serpent_scale', 0.1), coin(5)], color: '#7a6a2a',
    behavior: 'healer', ranged: { range: 6, speed: 9, keepAway: 3 }, heal: { every: 7, r: 7, frac: 0.15 }, onHit: { id: 'poison', chance: 0.6, dur: 5, power: 0.3 }, family: 'humanoid', element: 'poison',
    resist: { poison: 0.2, ice: 1.4, holy: 1.2 },
    lore: 'Người lamia theo giáo phái đã tách khỏi hoàng cung, tin rằng chỉ nọc độc mới thanh lọc được máu. Họ chữa cho nhau giữa trận.',
    art: { shape: 'siren', color: '#7a6a2a', accent: '#c83a5a', glow: '#b8ff4a', scale: 1.1 },
  },
  // Coiled neutral-looking ambusher: spits venom that stays on the ground, rears up when you come close.
  temple_cobra: {
    kind: 'temple_cobra', name: 'Hổ mang đền cổ', maxHp: 56, speed: 2.7, damage: 11, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 30, radius: 0.42,
    drops: [drop('venom_sac', 0.7), drop('serpent_scale', 0.12), coin(1, 0.6)], color: '#c0a03a',
    behavior: 'melee', lob: { every: 5, range: 7, r: 1.4, warn: 0.9, mult: 0.8, status: 'poison', statusDur: 4, pool: 4 }, onHit: { id: 'poison', chance: 0.7, dur: 5, power: 0.35 }, family: 'beast', element: 'poison',
    resist: { poison: 0, ice: 1.5, fire: 1.2 },
    lore: 'Nó nhổ nọc vào chỗ bạn đang đứng rồi chờ. Vũng nọc còn đó thêm vài giây, đừng bước lại vào.',
    art: { shape: 'serpent', color: '#c0a03a', accent: '#3a2a1a', glow: '#d8ff4a', scale: 0.95 },
  },
  // Statue: neutral until touched or crowded; then a slow, heavy guardian weak at the back.
  stone_sentinel: {
    kind: 'stone_sentinel', name: 'Tượng canh đền', maxHp: 98, speed: 1.5, damage: 16, attackCooldown: 1.7, aggroRange: 7, nightOnly: false, xp: 60, radius: 0.55, armor: 18, buildingMult: 2,
    drops: [drop('stone', 0.9, 4), drop('golem_core', 0.35), drop('serpent_scale', 0.08), coin(4)], color: '#a89878',
    behavior: 'neutral', shield: { front: 0.6, back: 1.4 }, slam: { every: 6, range: 2.4, r: 2.3, warn: 1.1, mult: 1.4 }, family: 'construct', resist: { lightning: 1.4, physical: 0.85, poison: 0, nature: 1.3 },
    lore: 'Tượng đá canh hành lang đền. Đi qua nó không sao; đứng ngắm quá lâu thì nó sẽ quay đầu nhìn lại.',
    art: { shape: 'guardian', color: '#a89878', accent: '#5a8a5a', scale: 1.35 },
  },
  // Zone boss: petrifying gaze (face away!), venom pools, tail heads, stone sentinels wake at 60 / 30 %.
  medusa_queen: {
    kind: 'medusa_queen', name: 'Nữ Hoàng Medusa', maxHp: 2576, speed: 2.4, damage: 18, attackCooldown: 1.2, aggroRange: 11, nightOnly: false, xp: 150, radius: 0.85,
    drops: [], color: '#4a8a5a', nestBoss: true, zoneBoss: true, onHit: { id: 'poison', chance: 0.4, dur: 5, power: 0.25 }, family: 'humanoid', element: 'poison', resist: { poison: 0, ice: 1.4, holy: 1.2, nature: 0.7 },
    lore: 'Nữ hoàng cũ của đền cổ, bị chính lời nguyền của mình giam lại. Khi bà mở mắt, hãy quay mặt đi chỗ khác cho tới khi ánh sáng tắt.',
    art: { shape: 'siren', color: '#4a8a5a', accent: '#e0c050', glow: '#8affa0', scale: 2.3 },
  },

  // ================================================================ reef
  // Circles its prey at 4–5 tiles, then charges in a straight line; only bites when hurt or cornered.
  reef_shark: {
    kind: 'reef_shark', name: 'Cá mập rạn', maxHp: 78, speed: 3.6, damage: 14, attackCooldown: 1.0, aggroRange: 11, nightOnly: false, xp: 38, radius: 0.5,
    drops: [drop('fish_raw', 0.9, 2), drop('bone', 0.4, 2), drop('sea_silk', 0.07), coin(2)], color: '#5a7a8f',
    behavior: 'charger', circle: { r: 4.5 }, charge: { every: 4.5, range: 8, speed: 11, mult: 1.6 }, onHit: { id: 'bleed', chance: 0.5, dur: 4, power: 0.25 }, family: 'aquatic', resist: { lightning: 1.4, ice: 0.7 },
    lore: 'Nó bơi vòng quanh, tính khoảng cách, rồi lao thẳng. Né sang bên rồi đánh trả lúc nó lướt qua.',
    art: { shape: 'serpent', color: '#5a7a8f', accent: '#e0e8ee', scale: 1.15 },
  },
  // Drifts slowly; shocks everything near it every few seconds, and at once when hit from close by.
  jelly_drifter: {
    kind: 'jelly_drifter', name: 'Sứa điện', maxHp: 46, speed: 1.3, damage: 10, attackCooldown: 2.2, aggroRange: 7, nightOnly: false, xp: 24, radius: 0.42,
    drops: [drop('slime_gel', 0.6), drop('sea_silk', 0.12), coin(1, 0.6)], color: '#c0a0f0',
    behavior: 'melee', shock: { every: 4, r: 2.4, warn: 0.9, mult: 1.2, status: 'slow', statusDur: 1.5, onHurt: true }, pack: { min: 2, max: 4 }, family: 'aquatic', element: 'lightning', resist: { lightning: 0, physical: 1.2, ice: 1.2 },
    lore: 'Trôi thành bầy như những chiếc đèn lồng. Chạm vào là phóng điện cho cả vùng nước quanh nó: đánh từ xa, hoặc đánh rồi lùi.',
    art: { shape: 'spirit', color: '#c0a0f0', accent: '#ffffff', glow: '#a0e0ff', scale: 0.95 },
  },
  // Neutral grazer: when attacked it puffs up, spikes (poison ring) everyone near, then shoots spines.
  spine_puffer: {
    kind: 'spine_puffer', name: 'Cá nóc gai', maxHp: 64, speed: 2.0, damage: 11, attackCooldown: 1.5, aggroRange: 7, nightOnly: false, xp: 28, radius: 0.44,
    drops: [drop('fish_raw', 0.6), drop('venom_sac', 0.4), drop('sea_silk', 0.07), coin(1, 0.6)], color: '#e0b84a',
    behavior: 'neutral', shock: { every: 5, r: 1.9, warn: 0.7, mult: 1.1, status: 'poison', statusDur: 4, onHurt: true }, family: 'aquatic', element: 'poison', resist: { poison: 0, lightning: 1.4, physical: 0.85 },
    lore: 'Hiền lành cho tới khi bị chọc. Lúc nó phồng lên, đừng đứng cạnh.',
    art: { shape: 'slime', color: '#e0b84a', accent: '#7a5a2a', scale: 0.85 },
  },
  // Zone boss: closes its shell (shield), whirlpool pulls everyone in before a claw slam, calls reef crabs.
  reef_king_crab: {
    kind: 'reef_king_crab', name: 'Cua Vương Rạn', maxHp: 2500, speed: 2.1, damage: 18, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 150, radius: 1.0, armor: 15,
    drops: [], color: '#c0503a', nestBoss: true, zoneBoss: true, family: 'aquatic', resist: { lightning: 1.4, physical: 0.85, ice: 0.7 },
    lore: 'Cả một rạn san hô mọc trên mai nó. Khi hai càng quạt nước, dòng xoáy sẽ kéo bạn vào giữa: bơi ra ngay.',
    art: { shape: 'crab', color: '#c0503a', accent: '#f0a0b0', glow: '#ffb0a0', scale: 2.6 },
  },

  // ================================================================ atlantis (Đoàn Chìm + the war machines of the old city)
  // Raider pair: throws a harpoon that drags you to them, then cuts.
  deep_raider: {
    kind: 'deep_raider', name: 'Cướp vực sâu', maxHp: 80, speed: 2.7, damage: 13, attackCooldown: 1.1, aggroRange: 10, nightOnly: false, xp: 42, radius: 0.44,
    drops: [drop('scrap_metal', 0.4), drop('pearl', 0.1), drop('orichalcum', 0.08), coin(6)], color: '#2a5a6a',
    behavior: 'melee', beam: { every: 7, range: 7, warn: 0.9, half: 0.45, mult: 0.7, pull: 4 }, pack: { min: 1, max: 2 }, family: 'humanoid', resist: { lightning: 1.3, ice: 0.8, holy: 1.2 },
    lore: 'Người của Đoàn Chìm bán lính đánh thuê và kho báu bị trộm khỏi Atlantis. Cái lao móc của chúng kéo con mồi lại gần.',
    art: { shape: 'bandit', color: '#2a5a6a', accent: '#c8a050', glow: '#4affd0', scale: 1.05 },
  },
  // Automaton: armored front, trident thrust as a long line; its gears lie open at the back.
  trident_automaton: {
    kind: 'trident_automaton', name: 'Người máy đinh ba', maxHp: 82, speed: 1.8, damage: 16, attackCooldown: 1.6, aggroRange: 9, nightOnly: false, xp: 60, radius: 0.52, armor: 15,
    drops: [drop('scrap_metal', 0.8, 2), drop('golem_core', 0.3), drop('orichalcum', 0.15), coin(4)], color: '#b89a4a',
    behavior: 'melee', shield: { front: 0.55, back: 1.4 }, beam: { every: 5, range: 5, warn: 0.8, half: 0.5, mult: 1.5, status: 'bleed', statusDur: 4 }, family: 'construct', resist: { lightning: 1.5, poison: 0, physical: 0.85, ice: 0.8 },
    lore: 'Lính canh bằng orichalcum không biết chiến tranh đã hết. Bánh răng sau lưng lộ ra mỗi khi nó đâm.',
    art: { shape: 'sentinel', color: '#b89a4a', accent: '#3a8a9a', glow: '#6affe0', scale: 1.2 },
  },
  // Hides in the dark: burrows into the silt, comes up with a shocking ring around it.
  abyss_eel: {
    kind: 'abyss_eel', name: 'Lươn vực thẳm', maxHp: 82, speed: 3.1, damage: 14, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 44, radius: 0.46,
    drops: [drop('fish_raw', 0.6, 2), drop('ectoplasm', 0.15), drop('orichalcum', 0.06), coin(2)], color: '#1a2a4a',
    behavior: 'burrower', burrow: { surface: 1.6, up: 5 }, slam: { every: 99, range: 0, r: 1.8, warn: 0.9, mult: 1.3 }, shock: { every: 5, r: 2.2, warn: 0.8, mult: 1.0, status: 'slow', statusDur: 1.5 }, family: 'aquatic', element: 'lightning',
    resist: { lightning: 0, ice: 1.2, holy: 1.3 },
    lore: 'Chui trong bùn đáy biển, chỉ lộ ra một đốm sáng. Khi đốm sáng tắt, nó đã ở ngay dưới chân bạn.',
    art: { shape: 'leech', color: '#1a2a4a', accent: '#4affe0', glow: '#4affe0', scale: 1.35 },
  },
  // Zone boss: maelstrom pull, tidal breath, chasing water spouts, lightning nova in phase 3, summons raiders.
  leviathan: {
    kind: 'leviathan', name: 'Leviathan', maxHp: 2700, speed: 2.4, damage: 19, attackCooldown: 1.3, aggroRange: 12, nightOnly: false, xp: 150, radius: 1.0,
    drops: [], color: '#1a4a6a', nestBoss: true, zoneBoss: true, family: 'aquatic', element: 'ice', resist: { lightning: 1.4, ice: 0.4, fire: 0.8, holy: 1.1 },
    lore: 'Người Atlantis từng thờ nó, rồi từng xích nó. Bây giờ nó nhớ cả hai. Bơi ngược dòng xoáy, đừng bơi xuôi.',
    art: { shape: 'serpent', color: '#1a4a6a', accent: '#8affe8', glow: '#4ad0ff', scale: 3.2 },
  },

  // ================================================================ dragonsky (Cánh Tro + the storm)
  // Lancer on a small drake: strafes with fire bolts, then a long lance charge.
  drake_rider: {
    kind: 'drake_rider', name: 'Kỵ sĩ Cánh Tro', maxHp: 95, speed: 3.0, damage: 15, attackCooldown: 1.4, aggroRange: 11, nightOnly: false, xp: 56, radius: 0.52,
    drops: [drop('drake_scale', 0.4), drop('dragon_ore', 0.1), coin(7)], color: '#7a3a2a',
    behavior: 'ranged', ranged: { range: 7, speed: 11, keepAway: 3.5 }, charge: { every: 7, range: 9, speed: 11, mult: 1.6 }, onHit: { id: 'burn', chance: 0.4, dur: 3, power: 0.25 }, family: 'humanoid', element: 'fire',
    resist: { fire: 0.4, ice: 1.4, lightning: 1.1 },
    lore: 'Cánh Tro bắt rồng con làm thú cưỡi, điều mà mọi thị tộc rồng coi là tội không thể tha. Tránh cây thương trước, ngọn lửa sau.',
    art: { shape: 'drake', color: '#7a3a2a', accent: '#c8b8a0', glow: '#ff8a3a', scale: 1.35 },
  },
  // Flyer pack: dives in a line and screams (weaken) when gathered.
  storm_harpy: {
    kind: 'storm_harpy', name: 'Điểu nữ bão', maxHp: 60, speed: 3.7, damage: 12, attackCooldown: 1.0, aggroRange: 11, nightOnly: false, xp: 38, radius: 0.42,
    drops: [drop('hide', 0.3), drop('cloth', 0.3), drop('dragon_ore', 0.05), coin(3)], color: '#6a7ab0',
    behavior: 'flyer', charge: { every: 6, range: 8, speed: 12, mult: 1.4 }, shock: { every: 9, r: 2.6, warn: 1.0, mult: 0.7, status: 'weaken', statusDur: 4 }, pack: { min: 2, max: 3 }, family: 'beast', element: 'lightning',
    resist: { lightning: 0.4, nature: 1.3, ice: 1.2 },
    lore: 'Làm tổ trong mây giông. Tiếng thét của chúng làm cánh tay cầm kiếm nặng như chì.',
    art: { shape: 'bat', color: '#6a7ab0', accent: '#e8e0d0', glow: '#ffe066', scale: 1.35 },
  },
  // Young storm dragon: short lightning breath as a line, keeps moving; neutral until attacked.
  cloud_wyrmling: {
    kind: 'cloud_wyrmling', name: 'Rồng mây non', maxHp: 85, speed: 2.8, damage: 14, attackCooldown: 1.4, aggroRange: 9, nightOnly: false, xp: 48, radius: 0.48,
    drops: [drop('drake_scale', 0.3), drop('dragon_ore', 0.12), coin(3)], color: '#c0d0e8',
    behavior: 'neutral', beam: { every: 5, range: 7, warn: 0.9, half: 0.6, mult: 1.4, status: 'slow', statusDur: 1.5 }, family: 'dragon', element: 'lightning', resist: { lightning: 0, ice: 1.2, nature: 1.2, fire: 0.8 },
    lore: 'Còn nhỏ và tò mò, chỉ đánh trả khi bị đánh. Người rồng không vui khi thấy ai săn chúng làm trò.',
    art: { shape: 'drake', color: '#c0d0e8', accent: '#6a8ad0', glow: '#ffe066', scale: 1.15 },
  },
  // Zone boss: flies and dives, storm breath, chasing lightning, calls harpies.
  storm_matriarch: {
    kind: 'storm_matriarch', name: 'Long Mẫu Bão Tố', maxHp: 2500, speed: 2.7, damage: 20, attackCooldown: 1.3, aggroRange: 12, nightOnly: false, xp: 150, radius: 1.0,
    drops: [], color: '#4a5a9a', nestBoss: true, zoneBoss: true, family: 'dragon', element: 'lightning', resist: { lightning: 0.3, ice: 1.3, nature: 1.2, fire: 0.8 },
    lore: 'Mẹ của mọi cơn bão trên Long Sơn, mất trí từ khi Cánh Tro cướp trứng. Sét của bà rơi sau bước chân bạn nửa nhịp: cứ chạy tiếp.',
    art: { shape: 'dragon', color: '#4a5a9a', accent: '#e8f0ff', glow: '#ffe066', scale: 2.8 },
  },

  // ================================================================ crypts
  // Heap of bones: slow slam; falls apart into two skeleton warriors when it dies.
  bone_colossus: {
    kind: 'bone_colossus', name: 'Khổng lồ xương', maxHp: 90, speed: 1.6, damage: 17, attackCooldown: 1.8, aggroRange: 8, nightOnly: false, xp: 62, radius: 0.6, buildingMult: 2,
    drops: [drop('bone', 0.9, 4), drop('bone_dust', 0.6, 2), drop('soul_ash', 0.15), coin(4)], color: '#d8d0b8',
    behavior: 'splitter', slam: { every: 6, range: 2.6, r: 2.4, warn: 1.1, mult: 1.4 }, split: { kind: 'skeleton_warrior', n: 2 }, family: 'undead', element: 'shadow', resist: { holy: 1.6, shadow: 0.4, poison: 0, physical: 0.9 },
    lore: 'Ghép từ những người không ai nhận. Đánh đổ nó rồi, hai kẻ trong đó vẫn còn đứng dậy được.',
    art: { shape: 'ogre', color: '#d8d0b8', accent: '#6a6a5a', glow: '#8affc8', scale: 1.5 },
  },
  // Ghost: wails (ring: weaken) and leaves a cursing echo where it struck you.
  wailing_shade: {
    kind: 'wailing_shade', name: 'Oan hồn than khóc', maxHp: 62, speed: 2.6, damage: 12, attackCooldown: 1.4, aggroRange: 9, nightOnly: false, xp: 42, radius: 0.42,
    drops: [drop('ectoplasm', 0.5), drop('soul_ash', 0.12), coin(3)], color: '#8aa0b8',
    behavior: 'melee', shock: { every: 6, r: 2.8, warn: 1.1, mult: 0.9, status: 'weaken', statusDur: 5 }, onHit: { id: 'curse', chance: 0.4, dur: 4, power: 0.2 }, family: 'spirit', element: 'shadow',
    resist: { physical: 0.65, holy: 1.7, shadow: 0.3, poison: 0 },
    lore: 'Nó khóc cho cái tên đã quên. Vũ khí thường gần như xuyên qua; ánh sáng thánh thì không.',
    art: { shape: 'wraith', color: '#8aa0b8', accent: '#e8f0ff', glow: '#a0e0ff', scale: 1.05 },
  },
  // Undead pack hounds: fast, cursed bite, hunt in threes.
  grave_hound: {
    kind: 'grave_hound', name: 'Chó săn mộ', maxHp: 46, speed: 3.6, damage: 10, attackCooldown: 0.8, aggroRange: 10, nightOnly: false, xp: 24, radius: 0.42,
    drops: [drop('bone', 0.6, 2), drop('soul_ash', 0.06), coin(1, 0.6)], color: '#4a4a44',
    behavior: 'melee', pack: { min: 3, max: 4 }, onHit: { id: 'curse', chance: 0.3, dur: 4, power: 0.2 }, family: 'undead', element: 'shadow', resist: { holy: 1.5, fire: 1.2, poison: 0, shadow: 0.6 },
    lore: 'Từng canh mộ cho chủ. Mộ đã vỡ, chúng vẫn canh, và coi ai đi ngang cũng là kẻ trộm.',
    art: { shape: 'hound', color: '#4a4a44', accent: '#d8d0b8', glow: '#8affc8', scale: 1.05 },
  },
  // Zone boss: soul jar (phylactery), bone spikes under everyone, grave slam, raises colossus and hounds.
  bone_king: {
    kind: 'bone_king', name: 'Vua Xương Vĩnh Hằng', maxHp: 2300, speed: 2.1, damage: 20, attackCooldown: 1.3, aggroRange: 11, nightOnly: false, xp: 150, radius: 0.95,
    drops: [], color: '#e8e0c8', nestBoss: true, zoneBoss: true, family: 'undead', element: 'shadow', resist: { holy: 1.5, shadow: 0.3, poison: 0, ice: 0.7 },
    lore: 'Ông trị vì cả sau khi thần dân đã xuống mồ. Hộp hồn giữ ông đứng vững: đập nó trước khi đánh tiếp.',
    art: { shape: 'lich', color: '#e8e0c8', accent: '#c8a040', glow: '#8affc8', scale: 2.5 },
  },

  // ================================================================ crimson outlaws (spawn in the frozen zone)
  // Starved thrall: weak alone, drinks blood (lifesteal), rages at night; comes in packs.
  blood_thrall: {
    kind: 'blood_thrall', name: 'Nô bộc khát máu', maxHp: 58, speed: 2.8, damage: 10, attackCooldown: 0.9, aggroRange: 9, nightOnly: false, xp: 28, radius: 0.4,
    drops: [drop('cloth', 0.4), drop('bone', 0.3), drop('frost_shard', 0.05), coin(3)], color: '#7a3a44',
    behavior: 'melee', lifesteal: 0.5, nightBuff: true, pack: { min: 2, max: 3 }, family: 'undead', element: 'shadow', resist: { holy: 1.6, fire: 1.3, shadow: 0.6 },
    lore: 'Phục vụ những kẻ đã phá luật của tộc huyết. Mỗi vết cắn trả lại sức cho nó, nhất là ban đêm.',
    art: { shape: 'soldier', color: '#7a3a44', accent: '#c8c0b8', glow: '#ff3a4a', scale: 0.98 },
  },
  // Duelist: takes a parry stance; a melee hit into it is answered with a lunge. Wait, or strike from behind or from afar.
  vampire_duelist: {
    kind: 'vampire_duelist', name: 'Kiếm khách huyết tộc', maxHp: 92, speed: 3.0, damage: 14, attackCooldown: 1.0, aggroRange: 10, nightOnly: false, xp: 54, radius: 0.42,
    drops: [drop('cloth', 0.5, 2), drop('shadow_essence', 0.3), drop('frost_shard', 0.1), coin(8)], color: '#5a1a2a',
    behavior: 'melee', parry: { every: 6, sec: 1.6, taken: 0.2, counter: 1.5, reach: 2.6 }, lifesteal: 0.4, nightBuff: true, family: 'undead', element: 'shadow', resist: { holy: 1.6, fire: 1.2, shadow: 0.4, ice: 0.7 },
    lore: 'Bị trục xuất vì giết người không có giao ước. Khi hắn đưa kiếm lên đỡ, hãy dừng tay hoặc vòng ra sau: đòn trả luôn nhanh hơn đòn đánh.',
    art: { shape: 'knight', color: '#5a1a2a', accent: '#e8e0d8', glow: '#ff3a5a', scale: 1.05 },
  },
  // Tiny flyer swarm that drinks blood; night only.
  blood_bat: {
    kind: 'blood_bat', name: 'Dơi huyết', maxHp: 24, speed: 3.9, damage: 6, attackCooldown: 0.8, aggroRange: 9, nightOnly: false, xp: 12, radius: 0.32,
    drops: [drop('bone_dust', 0.2), coin(1, 0.4)], color: '#8a2a3a',
    behavior: 'flyer', lifesteal: 0.8, onHit: { id: 'bleed', chance: 0.4, dur: 3, power: 0.2 }, pack: { min: 3, max: 5 }, family: 'beast', element: 'shadow', resist: { holy: 1.3, fire: 1.4, shadow: 0.7 },
    lore: 'Bay thành đàn sau khi mặt trời lặn, tìm hơi ấm trong tuyết.',
    art: { shape: 'bat', color: '#8a2a3a', accent: '#ffb0b0', glow: '#ff3a4a', scale: 0.8 },
  },

  // ================================================================ abyss (Kẻ Không Khế Ước + the pit)
  // Cheeky thrower: lobs small fireballs that burn the ground, hops away, steals coins if it reaches you.
  imp: {
    kind: 'imp', name: 'Tiểu quỷ', maxHp: 48, speed: 3.3, damage: 10, attackCooldown: 1.2, aggroRange: 10, nightOnly: false, xp: 28, radius: 0.34,
    drops: [drop('charcoal', 0.5, 2), drop('hellstone', 0.06), coin(4)], color: '#c0402a',
    behavior: 'melee', lob: { every: 3.6, range: 7, r: 1.2, warn: 0.9, mult: 0.9, status: 'burn', statusDur: 2, pool: 3, flee: 1 }, thief: { chance: 0.25, coins: 12, fleeAt: 0.25 }, pack: { min: 2, max: 3 }, family: 'demon', element: 'fire',
    resist: { fire: 0.2, ice: 1.4, holy: 1.5 },
    lore: 'Không ký khế ước nên không ai trả lương; đành ăn trộm. Đuổi kịp thì tiền còn nguyên.',
    art: { shape: 'goblin', color: '#c0402a', accent: '#3a1a1a', glow: '#ff8a3a', scale: 0.8 },
  },
  // Big whip demon: drags you in with a chain line, then a burning slam.
  pit_fiend: {
    kind: 'pit_fiend', name: 'Ác quỷ hố lửa', maxHp: 130, speed: 2.1, damage: 17, attackCooldown: 1.5, aggroRange: 10, nightOnly: false, xp: 66, radius: 0.58, buildingMult: 1.5,
    drops: [drop('hellstone', 0.15), drop('shadow_essence', 0.3), coin(6)], color: '#7a1a1a',
    behavior: 'brute', slam: { every: 6, range: 2.6, r: 2.5, warn: 1.1, mult: 1.4, status: 'burn', statusDur: 3 }, beam: { every: 8, range: 8, warn: 1.0, half: 0.5, mult: 0.6, pull: 5 }, family: 'demon', element: 'fire',
    resist: { fire: 0, ice: 1.4, holy: 1.5, physical: 0.9 },
    lore: 'Roi xích của nó kéo người ta tới đúng chỗ nó định đập xuống. Thoát khỏi vạch đỏ là thoát cả hai.',
    art: { shape: 'ogre', color: '#7a1a1a', accent: '#2a1a1a', glow: '#ff6a2a', scale: 1.55 },
  },
  // Armored knight of the pit: shield, charge, cursed blade; parries.
  hell_knight: {
    kind: 'hell_knight', name: 'Hiệp sĩ địa ngục', maxHp: 110, speed: 2.4, damage: 17, attackCooldown: 1.3, aggroRange: 10, nightOnly: false, xp: 68, radius: 0.52, armor: 18,
    drops: [drop('hellstone', 0.15), drop('mana_crystal', 0.05), coin(6)], color: '#3a2a2a',
    behavior: 'melee', parry: { every: 8, sec: 1.4, taken: 0.3, counter: 1.3, reach: 2.4 }, charge: { every: 8, range: 7, speed: 10, mult: 1.5 }, onHit: { id: 'curse', chance: 0.4, dur: 5, power: 0.2 }, family: 'demon', element: 'fire',
    resist: { holy: 1.5, fire: 0.3, ice: 1.2, physical: 0.85, poison: 0.3 },
    lore: 'Từng là hiệp sĩ, ký khế ước để thắng một trận đã thua. Hắn vẫn giữ kiếm pháp cũ: đừng đánh vào thế đỡ.',
    art: { shape: 'knight', color: '#3a2a2a', accent: '#c83a2a', glow: '#ff6a2a', scale: 1.3 },
  },
  // Zone boss: hellfire lava, demonic pull, lava breath, imps; phase 3 fire nova.
  demon_king: {
    kind: 'demon_king', name: 'Quỷ Vương Asmodai', maxHp: 2700, speed: 2.4, damage: 21, attackCooldown: 1.3, aggroRange: 12, nightOnly: false, xp: 150, radius: 1.0,
    drops: [], color: '#5a1020', nestBoss: true, zoneBoss: true, family: 'demon', element: 'fire', resist: { fire: 0.2, holy: 1.5, ice: 1.2, shadow: 0.6 },
    lore: 'Vua của những khế ước không ai đọc kỹ. Ông giữ lời, theo cách của ông: lửa cháy đúng chỗ bạn vừa đứng.',
    art: { shape: 'titan', color: '#5a1020', accent: '#c8a040', glow: '#ff4a2a', scale: 2.8 },
  },

  // ================================================================ divine (trials) and fallen (corrupted heaven)
  // Trial machine: stands until you step up to it; front shield, light line; the back is its weak point.
  trial_construct: {
    kind: 'trial_construct', name: 'Cỗ máy thử thách', maxHp: 61, speed: 1.8, damage: 16, attackCooldown: 1.5, aggroRange: 9, nightOnly: false, xp: 66, radius: 0.54, armor: 18,
    drops: [drop('golem_core', 0.4), drop('ambrosia', 0.12), coin(5)], color: '#e0d8c0',
    behavior: 'neutral', shield: { front: 0.45, back: 1.6 }, beam: { every: 5, range: 8, warn: 1.0, half: 0.5, mult: 1.4 }, family: 'construct', element: 'holy', resist: { holy: 0.3, shadow: 1.4, lightning: 1.3, poison: 0 },
    lore: 'Các vị thần đặt nó ở đây để hỏi một câu: ngươi đánh thẳng, hay ngươi biết đi vòng?',
    art: { shape: 'sentinel', color: '#e0d8c0', accent: '#6ab0e0', glow: '#fff3b0', scale: 1.3 },
  },
  // Proud guardian beast: neutral; roars (weaken ring) and pounces in a line.
  light_lion: {
    kind: 'light_lion', name: 'Sư tử ánh sáng', maxHp: 95, speed: 3.3, damage: 16, attackCooldown: 1.0, aggroRange: 9, nightOnly: false, xp: 58, radius: 0.52,
    drops: [drop('hide', 0.6, 2), drop('ambrosia', 0.12), coin(3)], color: '#f0d080',
    behavior: 'neutral', charge: { every: 6, range: 8, speed: 11, mult: 1.5 }, shock: { every: 8, r: 2.8, warn: 1.0, mult: 0.7, status: 'weaken', statusDur: 4 }, family: 'beast', element: 'holy', resist: { holy: 0.2, shadow: 1.4, fire: 0.8 },
    lore: 'Nằm trên bậc đền như một pho tượng vàng. Nó tôn trọng ai đi qua mà không rút kiếm.',
    art: { shape: 'wolf', color: '#f0d080', accent: '#fff8e0', glow: '#ffe8a0', scale: 1.4 },
  },
  // Zone boss: judgement — safe circles of light in a field of fire; spears of light; shield.
  gate_warden: {
    kind: 'gate_warden', name: 'Người Gác Cổng Trời', maxHp: 2600, speed: 2.4, damage: 21, attackCooldown: 1.3, aggroRange: 12, nightOnly: false, xp: 150, radius: 0.95, armor: 10,
    drops: [], color: '#f0e8d0', nestBoss: true, zoneBoss: true, family: 'spirit', element: 'holy', resist: { holy: 0.2, shadow: 1.4, lightning: 1.1, poison: 0.2 },
    lore: 'Ông không ghét ai cả. Ông chỉ hỏi, và ai không đứng trong ánh sáng khi câu hỏi kết thúc thì trả lời bằng máu.',
    art: { shape: 'guardian', color: '#f0e8d0', accent: '#e0b040', glow: '#fff3b0', scale: 2.6 },
  },
  // Fallen angel: hovering spear thrower, dives in a line.
  fallen_seraph: {
    kind: 'fallen_seraph', name: 'Thiên thần sa ngã', maxHp: 95, speed: 3.0, damage: 17, attackCooldown: 1.4, aggroRange: 11, nightOnly: false, xp: 68, radius: 0.48,
    drops: [drop('fallen_halo', 0.12), drop('mana_crystal', 0.05), coin(7)], color: '#4a4058',
    behavior: 'ranged', ranged: { range: 8, speed: 12, keepAway: 4 }, charge: { every: 8, range: 9, speed: 12, mult: 1.5 }, onHit: { id: 'curse', chance: 0.4, dur: 4, power: 0.2 }, family: 'spirit', element: 'shadow',
    resist: { holy: 1.4, shadow: 0.3, poison: 0.3 },
    lore: 'Đôi cánh vẫn trắng ở gốc. Dàn Ca Sa Ngã hát cho vị thần đã mất, và không tha cho ai còn nghe được thần khác.',
    art: { shape: 'spirit', color: '#4a4058', accent: '#e8e0f0', glow: '#c06aff', scale: 1.25 },
  },
  // Healer cultist: keeps the choir alive, lobs dark ink that lingers.
  corrupted_acolyte: {
    kind: 'corrupted_acolyte', name: 'Tu sĩ tha hóa', maxHp: 76, speed: 2.4, damage: 14, attackCooldown: 1.7, aggroRange: 11, nightOnly: false, xp: 60, radius: 0.4,
    drops: [drop('fallen_halo', 0.1), drop('ectoplasm', 0.3), drop('cloth', 0.4), coin(6)], color: '#3a2a4a',
    behavior: 'healer', ranged: { range: 7, speed: 9, keepAway: 4.5 }, heal: { every: 6, r: 7, frac: 0.18 }, lob: { every: 7, range: 8, r: 1.5, warn: 1.0, mult: 0.8, status: 'curse', statusDur: 4, pool: 4 }, family: 'humanoid', element: 'shadow',
    resist: { holy: 1.4, shadow: 0.4 },
    lore: 'Vẫn làm lễ mỗi ngày, chỉ là không còn ai nhận lễ. Hạ người này trước, bài ca của cả nhóm sẽ tắt.',
    art: { shape: 'mage', color: '#3a2a4a', accent: '#c8b060', glow: '#c06aff', scale: 1.05 },
  },
  // Every blow it lands comes back a moment later where you stood (echo): hit and move.
  hollow_echo: {
    kind: 'hollow_echo', name: 'Tiếng vọng rỗng', maxHp: 72, speed: 2.8, damage: 14, attackCooldown: 1.2, aggroRange: 9, nightOnly: false, xp: 56, radius: 0.42,
    drops: [drop('fallen_halo', 0.1), drop('ectoplasm', 0.4), coin(4)], color: '#a0a0b0',
    behavior: 'melee', echo: { after: 0.9, r: 1.3, mult: 0.9 }, family: 'spirit', element: 'shadow', resist: { physical: 0.75, holy: 1.4, shadow: 0.2, poison: 0 },
    lore: 'Phần còn lại của những người Belthas đã quên hộ. Mỗi đòn của nó vang lại một lần nữa ở chính chỗ đó, nên trúng rồi thì phải bước đi.',
    art: { shape: 'shade', color: '#a0a0b0', accent: '#e8e8f0', glow: '#d0d0ff', scale: 1.1 },
  },
  // Fallen goddess of the hearth: fire that never goes out (long lava pools), fire breath, burning rush.
  fallen_ishkara: {
    kind: 'fallen_ishkara', name: 'Ishkara, Lửa Không Tắt', maxHp: 2500, speed: 2.5, damage: 20, attackCooldown: 1.2, aggroRange: 12, nightOnly: false, xp: 150, radius: 0.9,
    drops: [], color: '#c8502a', nestBoss: true, zoneBoss: true, onHit: { id: 'burn', chance: 0.5, dur: 3, power: 0.25 }, family: 'spirit', element: 'fire', resist: { fire: 0, ice: 1.4, holy: 1.2, shadow: 0.8 },
    lore: 'Từng giữ bếp lửa cho mọi nhà. Khi người ta thôi thắp đèn cho bà, bà quyết không bao giờ để lửa tắt nữa.',
    art: { shape: 'elemental', color: '#c8502a', accent: '#ffe0a0', glow: '#ff9a3a', scale: 2.5 },
  },
  // Fallen god of memory: circles that chase your steps, copies of the forgotten, a gaze that steals your bearings.
  fallen_belthas: {
    kind: 'fallen_belthas', name: 'Belthas, Tiếng Vọng Rỗng', maxHp: 2400, speed: 2.4, damage: 20, attackCooldown: 1.3, aggroRange: 12, nightOnly: false, xp: 150, radius: 0.9,
    drops: [], color: '#8a8aa8', nestBoss: true, zoneBoss: true, echo: { after: 0.9, r: 1.6, mult: 0.8 }, family: 'spirit', element: 'shadow', resist: { shadow: 0.2, holy: 1.4, physical: 0.85, poison: 0 },
    lore: 'Vị thần ghi nhớ mọi cái tên, cho tới ngày không còn ai nhớ tên ông. Mọi thứ ông làm đều xảy ra hai lần.',
    art: { shape: 'wraith', color: '#8a8aa8', accent: '#f0f0ff', glow: '#c0c0ff', scale: 2.4 },
  },
  // Zone boss of the fallen realm: the seal of oaths (stand in the light), black spears, chains; seraphs at 66 / 33 %.
  fallen_morvath: {
    kind: 'fallen_morvath', name: 'Thần Sa Ngã Morvath', maxHp: 2800, speed: 2.4, damage: 22, attackCooldown: 1.3, aggroRange: 13, nightOnly: false, xp: 150, radius: 1.0, armor: 10,
    drops: [], color: '#2a2038', nestBoss: true, zoneBoss: true, family: 'spirit', element: 'shadow', resist: { shadow: 0.2, holy: 1.4, fire: 0.8, poison: 0 },
    lore: 'Thần của lời thề, người đầu tiên phá lời thề của chính mình. Ông vẫn cho bạn một vòng sáng để đứng: đó là lời hứa cuối cùng ông còn giữ.',
    art: { shape: 'titan', color: '#2a2038', accent: '#c8b060', glow: '#a04aff', scale: 3 },
  },
};
