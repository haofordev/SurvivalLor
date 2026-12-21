/** Rare branches (nhánh hiếm): class data, see types.ts (contract) and TREE.md (tree, balance). Texts state rank-1 / rank-F numbers. */
import type { Attrs } from '../types';
import type { ClassSpec, MinionSpec, SkillSpec } from './types';

const g = (str: number, agi: number, vit: number, int: number, end: number): Attrs => ({ str, agi, vit, int, end });

/** Every stage-2 class (TREE.md): parents of the Night Warden. */
const STAGE_2 = [
  'swordsman', 'berserker', 'guardian', 'spearman', 'dual_blader', 'paladin',
  'ranger', 'marksman', 'elemental_archer', 'beast_hunter', 'crossbowman', 'shadow_archer',
  'fire_mage', 'ice_mage', 'lightning_mage', 'earth_mage', 'arcane_mage', 'shadow_mage', 'nature_mage',
  'cleric', 'priest', 'nature_healer', 'battle_cleric', 'spirit_healer', 'alchemist',
  'elemental_summoner', 'beast_summoner', 'skeleton_summoner', 'spirit_summoner', 'golem_summoner', 'demon_summoner',
  'assassin', 'gatherer', 'engineer',
];
/** Every stage-3 class (TREE.md): parents of the Eternal Wanderer. */
const STAGE_3 = [
  'blade_master', 'sword_saint', 'blood_berserker', 'war_destroyer', 'iron_sentinel', 'fortress_knight',
  'dragoon', 'dragon_lancer', 'blade_dancer', 'phantom_blade', 'holy_knight', 'divine_crusader',
  'forest_warden', 'wild_hunter', 'sharpshooter', 'deadeye', 'flame_archer', 'frost_archer',
  'archer_falconer', 'beast_stalker', 'siege_hunter', 'rapid_shooter', 'phantom_hunter', 'night_ranger',
  'pyromancer', 'inferno_sage', 'frost_wizard', 'mage_glacial', 'storm_mage', 'thunder_lord', 'geomancer', 'earth_sage',
  'archmage', 'spell_master', 'dark_sorcerer', 'void_mage', 'druid', 'wild_sage',
  'high_priest', 'divine_cleric', 'archbishop', 'saint', 'druid_healer', 'grove_keeper',
  'war_priest', 'holy_guardian', 'soul_mender', 'spirit_priest', 'potion_master', 'life_alchemist',
  'flame_summoner', 'frost_summoner', 'storm_summoner', 'earth_summoner',
  'beastmaster', 'wild_caller', 'summoner_falconer', 'dragon_tamer',
  'death_summoner', 'bone_commander', 'necromancer', 'undead_keeper',
  'spirit_guardian', 'soul_keeper', 'astral_caller', 'stone_golem_master', 'iron_construct', 'crystal_summoner',
  'infernal_caller', 'abyssal_summoner', 'demon_binder',
  'night_warden',
];

const classes: ClassSpec[] = [
  // ================================================================ stage 2
  {
    id: 'assassin', line: 'warrior', stage: 2, from: ['warrior', 'archer'], rare: true, name: 'Sát thủ', en: 'Assassin', icon: '🗡️', color: '#c07af0',
    role: 'Một con một lúc, giết rồi biến',
    desc: 'Chọn một con, giết nó trước khi bầy kịp nhận ra. Mỗi mạng hạ được làm các chiêu hồi nhanh hơn để giết con kế.',
    lore: 'Hợp đồng ghi: trước bình minh. Hắn luôn xong trước nửa đêm.',
    strengths: ['Giết quái đơn lẻ nhanh nhất game', 'Hạ quái thì chiêu hồi nhanh'], weaknesses: ['Máu tối đa thấp hơn 8%', 'Không chịu nổi cả bầy'],
    weapons: ['dagger', 'sword'], gear: 'Chí mạng, sát thương chí mạng, Nhanh nhẹn',
    attrs: { str: 1, agi: 3 }, growth: g(0.6, 1.1, 0.3, 0, 0.2),
    passive: {
      name: 'Nhát đầu tiên', icon: '🗡️', desc: 'Chí mạng +5%. Quái còn đầy máu nhận thêm 25%. Hạ một con quái thì mọi hồi chiêu rút 1 giây. Máu tối đa −8%.',
      mods: { crit: 0.05, killCd: 1, maxHp: -0.08 }, damage: [{ when: 'targetFull', bonus: 0.25 }],
    },
    resource: {
      name: 'Sát ý', icon: '👁️', color: '#d08aff', max: 10, decay: 0.5, hold: 6, gain: { crit: 1, kill: 4, dodge: 1 }, per: { melee: 0.008, move: 0.006 },
      desc: 'Hạ quái +4, chí mạng +1, né được đòn +1, tối đa 10. Mỗi điểm +0,8% cận chiến, +0,6% tốc chạy. Đâm lén tiêu hết để nhân sát thương.',
    },
    starts: ['backstab'], skills: ['backstab', 'shadow_step', 'throwing_knives', 'envenom', 'death_dance'],
    starter: ['eq_dagger_t1'],
    needs: { trial: { kind: 'nightKill', n: 60 }, materials: { shadow_essence: 5 } },
    hint: 'Có kẻ chỉ săn khi trời tối, và nhặt lấy bóng của con mồi.',
    art: { body: 'cloth', main: '#241a30', trim: '#b070e0', head: 'hood', back: 'none', shoulders: 'none', aura: 'shadow' },
  },
  {
    id: 'gatherer', line: 'warrior', stage: 2, from: ['warrior', 'archer'], rare: true, name: 'Thợ khai thác', en: 'Gatherer', icon: '⛏️', color: '#c89a5a',
    role: 'Khai thác giỏi nhất, đánh bằng sức thợ',
    desc: 'Chặt, đập, hái nhanh hơn ai hết. Khi quái tới thì ném đá, dậm đất, và làm núi lở.',
    lore: 'Người khác kể về trận đánh. Ông kể về cái cây to nhất từng đốn, và ai cũng nghe.',
    strengths: ['Sức thu thập và XP thu thập cao nhất', 'Trâu, có chiêu choáng'], weaknesses: ['Sát thương thấp hơn lớp chiến đấu', 'Chiêu lớn chậm'],
    weapons: ['axe', 'hammer'], gear: 'Sức mạnh, thể lực, dụng cụ nâng cấp cao',
    attrs: { str: 1, vit: 1, end: 2 }, growth: g(0.75, 0.05, 0.6, 0, 0.8),
    passive: { name: 'Bàn tay chai', icon: '⛏️', desc: 'Sức thu thập +2, XP thu thập +25%. Cận chiến +4%, máu tối đa +5%.', mods: { gather: 2, gatherXp: 0.25, melee: 0.04, maxHp: 0.05 } },
    resource: {
      name: 'Sức thợ', icon: '💪', color: '#f0c080', max: 10, decay: 0.2, hold: 20, gain: { hit: 1, hurt: 1 }, per: { melee: 0.006, gather: 0.1, staminaRegen: 0.02 },
      desc: 'Đòn trúng +1, mỗi 10% máu mất +1, tối đa 10, giữ được rất lâu. Mỗi điểm +0,1 sức thu thập, +0,6% cận chiến, +2% hồi thể lực. Ném đá và Dậm đất tiêu Sức thợ.',
    },
    starts: ['cleave_chop'], skills: ['cleave_chop', 'deep_dig', 'rock_toss', 'quake_stomp', 'landslide'],
    needs: { feat: { trees: 200, ores: 200 } },
    hint: 'Rừng và núi nhớ mặt người đã đốn, đã đập nhiều nhất.',
    art: { body: 'leather', main: '#7a5a34', trim: '#e8c890', head: 'hat', back: 'none', shoulders: 'small', aura: 'earth' },
  },
  {
    id: 'engineer', line: 'archer', stage: 2, from: ['mage', 'archer'], rare: true, name: 'Kỹ sư', en: 'Engineer', icon: '🔧', color: '#e8c83a',
    role: 'Máy bắn, bom, bẫy, giữ nhà',
    desc: 'Nhặt Phụ tùng từ xác quái, dựng máy bắn, gài bẫy điện. Chọn sẵn trận địa thì rất khó bị đánh bật.',
    lore: 'Thế giới hỏng rồi. Cô bảo: đưa tôi cái cờ lê.',
    strengths: ['Máy bắn đánh thay mình', 'Tháp nhà mạnh hơn, sửa nhà rẻ'], weaknesses: ['Máy bắn không đi theo', 'Bị kéo khỏi trận địa thì yếu'],
    weapons: ['crossbow', 'bow'], gear: 'Nhanh nhẹn, máu, giảm hồi chiêu',
    attrs: { agi: 2, vit: 1, int: 1 }, growth: g(0.2, 0.9, 0.5, 0.25, 0.35),
    passive: { name: 'Bản vẽ trong đầu', icon: '🔧', desc: 'Tháp canh của mình +40% sát thương, sửa công trình rẻ hơn 50%. Máy bắn +10%, sát thương tầm xa +5%.', mods: { turret: 0.4, repair: 0.5, minionDmg: 0.1, ranged: 0.05 } },
    resource: {
      name: 'Phụ tùng', icon: '⚙️', color: '#ffd870', max: 10, decay: 0, gain: { kill: 2, hit: 0.5, minionHit: 0.25 }, per: { minionDmg: 0.015, ranged: 0.006 },
      desc: 'Hạ quái +2, đòn trúng +0,5, máy bắn trúng +0,25, tối đa 10, không tự mất. Mỗi điểm máy bắn +1,5%, tầm xa +0,6%. Dựng máy, bọc giáp, pháo kích đều cần Phụ tùng.',
    },
    starts: ['firebomb'], skills: ['firebomb', 'auto_turret', 'shock_trap', 'reinforced_plating', 'artillery'],
    needs: { feat: { repairs: 100 }, materials: { electronic_parts: 3, scrap_metal: 10 } },
    hint: 'Ai sửa nhà nhiều hơn đánh nhau sẽ thấy trong đống sắt vụn một con đường.',
    art: { body: 'leather', main: '#5a5230', trim: '#ffd050', head: 'mask', back: 'scroll', shoulders: 'big', aura: 'lightning' },
  },
  // ================================================================ stage 3
  {
    id: 'night_warden', line: 'warrior', stage: 3, from: STAGE_2, rare: true, hidden: true, name: 'Kẻ gác đêm', en: 'Night Warden', icon: '🌙', color: '#7a8af0',
    role: 'Chúa tể ban đêm, che chở đồng đội',
    desc: 'Người đã đứng ngoài trời suốt đêm trăng máu. Ban đêm mạnh hơn mọi lớp cùng bậc, ban ngày thì bình thường. Dùng được với mọi vũ khí.',
    lore: 'Mọi ngôi làng đều có một ngọn đèn không ai nhớ đã thắp. Có người vẫn châm dầu mỗi tối.',
    strengths: ['Rất mạnh vào ban đêm', 'Nhiều kỹ năng: tấn công, che chở, kết liễu'], weaknesses: ['Ban ngày kém các lớp cùng bậc', 'Không nâng kỹ năng của lớp cũ'],
    weapons: ['spear', 'sword', 'greatsword'], gear: 'Theo lớp cũ của mình, thêm máu và thủ',
    attrs: { str: 1, agi: 1, vit: 2, end: 1 }, growth: g(0.6, 0.5, 0.6, 0.2, 0.5),
    passive: { name: 'Thức cùng bóng tối', icon: '🌙', desc: 'Ban đêm gây thêm 30% sát thương. Nhận ít hơn 5% sát thương.', mods: { guard: 0.05 }, damage: [{ when: 'night', bonus: 0.3 }] },
    starts: ['moon_slash'], skills: ['moon_slash', 'night_vigil', 'shadow_hunt', 'warding_lantern', 'eternal_night'],
    upgrades: [
      { skill: 'battle_focus', cd: 0.7, desc: 'Tập trung: hồi nhanh hơn 30%.' },
      { skill: 'emergency_heal', mult: 1.2, desc: 'Cấp cứu: hồi thêm 20%.' },
    ],
    needs: { feat: { fogBloodMoon: 1 }, materials: { shadow_essence: 3 } },
    hint: 'Đêm trăng máu, khi mọi người trốn trong nhà, có người đứng ngoài tới sáng.',
    art: { body: 'mail', main: '#1e2348', trim: '#c0ccff', head: 'crown', back: 'cape', shoulders: 'big', aura: 'star' },
  },
  // ================================================================ stage 4
  {
    id: 'wanderer', line: 'warrior', stage: 4, from: STAGE_3, rare: true, hidden: true, name: 'Người lữ hành vĩnh cửu', en: 'Eternal Wanderer', icon: '🌍', color: '#f0e6a0',
    role: 'Toàn năng, vũ khí nào cũng được',
    desc: 'Đã đi khắp thế gian và học một chút từ mọi nơi. Không giỏi nhất việc gì, nhưng không thiếu thứ gì.',
    lore: 'Đôi giày đã thay hai mươi lần. Con đường vẫn là con đường đó.',
    strengths: ['Đủ sát thương, cơ động, hồi phục', 'Mọi loại sát thương đều tăng'], weaknesses: ['Không có chiêu nào mạnh nhất bậc', 'Không thêm gì cho cơ chế cũ'],
    weapons: ['sword', 'spear', 'bow', 'staff'], gear: 'Bất cứ thứ gì nhặt được trên đường',
    attrs: { str: 1, agi: 2, vit: 1, int: 1, end: 1 }, growth: g(0.55, 0.55, 0.55, 0.4, 0.55),
    passive: { name: 'Dặm đường xa', icon: '🌍', desc: 'Mọi sát thương +6%, chạy nhanh +6%, hồi chiêu nhanh hơn 5%, XP +10%.', mods: { all: 0.06, move: 0.06, skillCd: 0.05, xp: 0.1 } },
    starts: ['traveler_strike'], skills: ['traveler_strike', 'wind_walk', 'star_shower', 'timeless', 'worlds_end'],
    upgrades: [
      { skill: 'second_wind', mult: 1.25, cd: 0.7, desc: 'Lấy hơi: hồi thêm 25%, hồi chiêu nhanh hơn 30%.' },
      { skill: 'emergency_heal', cd: 0.75, desc: 'Cấp cứu: hồi chiêu nhanh hơn 25%.' },
      { skill: 'battle_focus', cd: 0.75, desc: 'Tập trung: hồi nhanh hơn 25%.' },
    ],
    needs: { feat: { walked: 50000 }, materials: { relic: 10 } },
    hint: 'Con đường tự chọn người đi. Nó chọn người không chịu dừng.',
    art: { body: 'cloth', main: '#8a7a50', trim: '#fff6c8', head: 'hat', back: 'scroll', shoulders: 'small', aura: 'star' },
  },
];

const skills: SkillSpec[] = [
  // ---------------------------------------------------------------- assassin
  {
    id: 'backstab', tree: 'assassin', name: 'Đâm lén', icon: '🗡️', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'enemy',
    desc: 'Tiêu hết Sát ý, đâm hiểm ×1,9 vào một con quái, mỗi điểm thêm 7% (10 điểm: ×3,2).',
    cooldown: 8, stamina: 3, mult: 1.9, spend: { points: 'all', perPoint: 0.07 }, castMs: 250, fx: 'shadow',
  },
  {
    id: 'shadow_step', tree: 'assassin', name: 'Bước bóng', icon: '👤', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'dash', dmgType: 'melee',
    desc: 'Lướt 4,5 ô qua bóng tối, mọi đòn quái đều trượt trong 0,8 giây. Nhận 3 Sát ý.',
    cooldown: 10, stamina: 3, dash: 4.5, gain: 3, selfStatus: { id: 'evade', dur: 0.8, power: 1 }, castMs: 200, fx: 'shadow',
  },
  {
    id: 'throwing_knives', tree: 'assassin', name: 'Phi dao', icon: '🔪', tier: 'D', kind: 'active', unlockLevel: 20, needs: null, target: 'direction', range: 7, dmgType: 'melee',
    desc: 'Phóng 3 con dao tỏa hình quạt xa 7 ô, mỗi dao ×0,9 và làm chậm 30% trong 2 giây.',
    cooldown: 11, stamina: 3, mult: 0.9, arrows: 3, spreadDeg: 30, status: { id: 'slow', dur: 2, power: 0.3 }, castMs: 250, fx: 'steel',
  },
  {
    id: 'envenom', tree: 'assassin', name: 'Tẩm độc', icon: '🧪', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'self', dmgType: 'melee',
    desc: 'Tẩm độc lưỡi dao 10 giây: mỗi đòn cận chiến làm quái trúng độc (20% đòn mỗi giây).',
    cooldown: 26, stamina: 3, selfStatus: { id: 'venom_blade', dur: 10, power: 0.2 }, castMs: 250, fx: 'poison',
  },
  {
    id: 'death_dance', tree: 'assassin', name: 'Vũ điệu tử thần', icon: '💀', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'melee', target: 'enemy', range: 4,
    desc: 'Tuyệt kỹ: hiện ra từ 5 phía đâm một con quái trong 4 ô, mỗi nhát ×1 (tổng ×5), rồi nhảy sang 2 con nữa trong 4 ô, mỗi lần còn 50%.',
    cooldown: 60, stamina: 7, mult: 1, hits: 5, gap: 0.15, chain: { n: 2, range: 4, falloff: 0.5 }, fx: 'shadow',
  },
  // ---------------------------------------------------------------- gatherer
  {
    id: 'cleave_chop', tree: 'gatherer', name: 'Bổ củi', icon: '🎋', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'enemy',
    desc: 'Bổ một con quái như bổ củi: ×2, gây chảy máu 4 giây. Nhận 2 Sức thợ.',
    cooldown: 8, stamina: 3, mult: 2, gain: 2, status: { id: 'bleed', dur: 4, power: 0.15 }, castMs: 400, fx: 'slash',
  },
  {
    id: 'deep_dig', tree: 'gatherer', name: 'Đào sâu', icon: '⛏️', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'self', dmgType: 'melee',
    desc: 'Trong 20 giây, sức chặt cây, đập đá, hái lượm tăng 50%. Nhận 5 Sức thợ.',
    cooldown: 60, stamina: 3, gain: 5, selfStatus: { id: 'gather_boost', dur: 20, power: 0.5 }, fx: 'earth',
  },
  {
    id: 'rock_toss', tree: 'gatherer', name: 'Ném đá', icon: '🥌', tier: 'D', kind: 'active', unlockLevel: 20, needs: null, target: 'direction', range: 8, dmgType: 'melee',
    desc: 'Tiêu hết Sức thợ, ném tảng đá 8 ô: ×1,4 vào con quái đầu tiên, mỗi điểm thêm 7% (10 điểm: ×2,4), làm chậm 35% trong 3 giây.',
    cooldown: 9, stamina: 3, mult: 1.4, pierce: 1, spend: { points: 'all', perPoint: 0.07 }, status: { id: 'slow', dur: 3, power: 0.35 }, fx: 'earth',
  },
  {
    id: 'quake_stomp', tree: 'gatherer', name: 'Dậm đất', icon: '🦶', tier: 'C', kind: 'active', unlockLevel: 24, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Tiêu 4 Sức thợ, dậm mạnh: ×1,1 và choáng 1 giây mọi quái trong 2,2 ô.',
    cooldown: 15, stamina: 4, mult: 1.1, radius: 2.2, spend: { points: 4 }, status: { id: 'stun', dur: 1, power: 1 }, castMs: 400, fx: 'earth',
  },
  {
    id: 'landslide', tree: 'gatherer', name: 'Lở núi', icon: '🏔️', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: null, target: 'point', range: 7, dmgType: 'melee',
    desc: 'Tuyệt kỹ: đá lở xuống chỗ ngắm trong 7 ô: ×2,4 và choáng 1,2 giây mọi quái trong 2,8 ô.',
    cooldown: 60, stamina: 8, mult: 2.4, radius: 2.8, status: { id: 'stun', dur: 1.2, power: 1 }, fx: 'earth',
  },
  // ---------------------------------------------------------------- engineer
  {
    id: 'firebomb', tree: 'engineer', name: 'Bom lửa', icon: '💣', tier: 'E', kind: 'active', unlockLevel: 15, needs: null, target: 'point', range: 7, dmgType: 'weapon',
    desc: 'Ném bom vào chỗ ngắm trong 7 ô: ×1,4 trong 1,7 ô, làm bỏng 3 giây. Nhận 1 Phụ tùng.',
    cooldown: 11, stamina: 4, mult: 1.4, radius: 1.7, gain: 1, status: { id: 'burn', dur: 3, power: 0.2 }, fx: 'fire',
  },
  {
    id: 'auto_turret', tree: 'engineer', name: 'Máy bắn tự động', icon: '🗼', tier: 'D', kind: 'active', unlockLevel: 17, needs: null, target: 'point', range: 4, dmgType: 'weapon',
    desc: 'Tiêu 3 Phụ tùng, dựng máy bắn cố định ở chỗ ngắm trong 4 ô. Máy đứng 25 giây, tự bắn quái trong 7 ô. Tối đa 2 máy.',
    cooldown: 14, stamina: 4, spend: { points: 3 }, summon: { unit: 'engineer_turret', count: 1, sec: 25 }, fx: 'steel',
  },
  {
    id: 'shock_trap', tree: 'engineer', name: 'Bẫy điện', icon: '⚡', tier: 'D', kind: 'active', unlockLevel: 20, needs: null, target: 'point', range: 6, dmgType: 'weapon',
    desc: 'Gài bẫy điện, chờ tối đa 40 giây (nhiều nhất 2 bẫy). Quái giẫm vào: mọi con trong 1,8 ô chịu ×1,1 và choáng 1,5 giây.',
    cooldown: 15, stamina: 4, mult: 1.1, radius: 1.8, trap: { sec: 40, max: 2 }, status: { id: 'stun', dur: 1.5, power: 1 }, fx: 'lightning',
  },
  {
    id: 'reinforced_plating', tree: 'engineer', name: 'Giáp gia cố', icon: '🔩', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'aura', dmgType: 'weapon',
    desc: 'Tiêu 4 Phụ tùng, bắt vít tấm chắn cho mình và đồng đội trong 4 ô: khiên 14% máu tối đa trong 8 giây.',
    cooldown: 20, stamina: 3, radius: 4, spend: { points: 4 }, shield: { frac: 0.14, sec: 8 }, fx: 'steel',
  },
  {
    id: 'artillery', tree: 'engineer', name: 'Pháo kích', icon: '💥', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: null, target: 'point', range: 11, dmgType: 'weapon',
    desc: 'Tuyệt kỹ: tiêu hết Phụ tùng, 4 quả pháo nã xuống vùng 3 ô cách tới 11 ô, mỗi quả ×0,5 và hất quái ra 0,5 ô. Mỗi điểm thêm 7% (10 điểm: tổng ×3,4).',
    cooldown: 60, stamina: 8, mult: 0.5, hits: 4, gap: 0.45, radius: 3, push: 0.5, spend: { points: 'all', perPoint: 0.07 }, fx: 'fire',
  },
  // ---------------------------------------------------------------- night warden
  {
    id: 'moon_slash', tree: 'night_warden', name: 'Trảm nguyệt', icon: '🌙', tier: 'B', kind: 'active', hidden: true, unlockLevel: 30, needs: null, target: 'around', dmgType: 'weapon',
    desc: 'Một vòng trăng khuyết quét quanh mình 2,5 ô, ×1,9.',
    cooldown: 10, stamina: 4, mult: 1.9, radius: 2.5, fx: 'star',
  },
  {
    id: 'night_vigil', tree: 'night_warden', name: 'Canh đêm', icon: '🕯️', tier: 'B', kind: 'utility', hidden: true, unlockLevel: 32, needs: null, target: 'self', dmgType: 'weapon',
    desc: 'Tỉnh như sáo: chạy và đánh nhanh hơn 20% trong 8 giây.',
    cooldown: 26, stamina: 4, selfStatus: { id: 'haste', dur: 8, power: 0.2 }, fx: 'star',
  },
  {
    id: 'shadow_hunt', tree: 'night_warden', name: 'Săn trong bóng tối', icon: '🌑', tier: 'A', kind: 'active', hidden: true, unlockLevel: 35, needs: null, target: 'enemy', dmgType: 'weapon',
    desc: 'Đánh ×2,5 vào một con quái; nếu nó còn dưới 35% máu thì sát thương gấp đôi.',
    cooldown: 12, stamina: 4, mult: 2.5, executeBelow: 0.35, executeMult: 2, fx: 'shadow',
  },
  {
    id: 'warding_lantern', tree: 'night_warden', name: 'Đèn trấn yểm', icon: '🏮', tier: 'A', kind: 'utility', hidden: true, unlockLevel: 38, needs: null, target: 'aura', dmgType: 'weapon',
    desc: 'Treo đèn: mình và đồng đội trong 6 ô được khiên 14% máu tối đa và nhận ít hơn 15% sát thương, cả hai trong 8 giây.',
    cooldown: 24, stamina: 4, radius: 6, shield: { frac: 0.14, sec: 8 }, selfStatus: { id: 'guard', dur: 8, power: 0.15 }, fx: 'holy',
  },
  {
    id: 'eternal_night', tree: 'night_warden', name: 'Đêm vĩnh hằng', icon: '🌌', tier: 'A', kind: 'ultimate', hidden: true, unlockLevel: 44, needs: null, target: 'around', dmgType: 'weapon',
    desc: 'Tuyệt kỹ: bóng đêm nuốt mọi quái trong 3,8 ô: ×2,7 và choáng 1,5 giây.',
    cooldown: 65, stamina: 8, mult: 2.7, radius: 3.8, status: { id: 'stun', dur: 1.5, power: 1 }, fx: 'shadow',
  },
  // ---------------------------------------------------------------- wanderer
  {
    id: 'traveler_strike', tree: 'wanderer', name: 'Đòn lữ khách', icon: '👣', tier: 'S', kind: 'active', hidden: true, unlockLevel: 50, needs: null, target: 'enemy', dmgType: 'weapon',
    desc: 'Đòn ×3,3 vào một con quái, dùng với món gì trên tay cũng được. Hồi rất nhanh.',
    cooldown: 7, stamina: 3, mult: 3.3, fx: 'wind',
  },
  {
    id: 'wind_walk', tree: 'wanderer', name: 'Bộ pháp gió', icon: '🌬️', tier: 'S', kind: 'utility', hidden: true, unlockLevel: 52, needs: null, target: 'dash', dmgType: 'weapon',
    desc: 'Lướt 5,5 ô như gió, mọi đòn quái đều trượt trong 1 giây.',
    cooldown: 9, stamina: 2, dash: 5.5, selfStatus: { id: 'evade', dur: 1, power: 1 }, castMs: 200, fx: 'wind',
  },
  {
    id: 'star_shower', tree: 'wanderer', name: 'Mưa sao', icon: '🌠', tier: 'S', kind: 'active', hidden: true, unlockLevel: 54, needs: null, target: 'point', range: 9, dmgType: 'weapon',
    desc: 'Sao rơi 3 đợt xuống chỗ ngắm trong 9 ô, mỗi đợt ×0,75 trong 2,5 ô, làm bỏng 3 giây.',
    cooldown: 12, stamina: 4, mult: 0.75, hits: 3, gap: 0.3, radius: 2.5, status: { id: 'burn', dur: 3, power: 0.2 }, fx: 'star',
  },
  {
    id: 'timeless', tree: 'wanderer', name: 'Vô thời hạn', icon: '⏳', tier: 'SS', kind: 'utility', hidden: true, unlockLevel: 58, needs: null, target: 'self', dmgType: 'weapon',
    desc: 'Quay ngược một nhịp thời gian: hồi 18% máu, 50% thể lực và xóa độc, chảy máu, bỏng, bệnh.',
    cooldown: 40, stamina: 0, restore: 0.5, heal: 0.18, cleanse: true, fx: 'arcane',
  },
  {
    id: 'worlds_end', tree: 'wanderer', name: 'Tận cùng thế giới', icon: '🌍', tier: 'SS', kind: 'ultimate', hidden: true, unlockLevel: 62, needs: null, target: 'around', dmgType: 'weapon',
    desc: 'Tuyệt kỹ: sức mạnh mọi vùng đất đã qua dồn vào một đòn quanh mình 4,5 ô: ×4,5, hất quái ra 2 ô và làm chậm 50% trong 4 giây.',
    cooldown: 70, stamina: 9, mult: 4.5, radius: 4.5, push: 2, status: { id: 'slow', dur: 4, power: 0.5 }, fx: 'star',
  },
];

const minions: MinionSpec[] = [
  {
    id: 'engineer_turret', name: 'Máy bắn', icon: '🗼', desc: 'Đứng yên một chỗ, tự bắn quái trong 7 ô.', role: 'ranged', scale: 'weapon',
    hp: 0.5, dmg: 0.32, cooldown: 0.9, range: 7, speed: 0, radius: 0.4, armor: 0.3, slots: 1, cap: 2,
    art: { shape: 'golem', color: '#8a8060', glow: '#ffd050', scale: 0.7 },
  },
];

export default { classes, skills, minions };
