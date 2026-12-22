/** Warrior line (chiến binh): class data, see types.ts (contract) and TREE.md (tree, balance). Texts state rank-1 / rank-F numbers. */
import type { Attrs } from '../types';
import type { ClassSpec, SkillSpec } from './types';

const g = (str: number, agi: number, vit: number, int: number, end: number): Attrs => ({ str, agi, vit, int, end });

const classes: ClassSpec[] = [
  // ================================================================ stage 1
  {
    id: 'warrior', line: 'warrior', stage: 1, from: [], name: 'Chiến binh', en: 'Warrior', icon: '⚔️', color: '#e0533d',
    role: 'Cận chiến, chém bầy',
    desc: 'Lao vào giữa bầy quái và chém. Càng bị vây càng đánh mạnh.',
    lore: 'Đêm đầu tiên ai cũng chạy. Có một người nhặt thanh kiếm lên và quay lại.',
    strengths: ['Đánh nhiều quái cùng lúc', 'Máu và thủ khá', 'Dễ chơi'], weaknesses: ['Phải áp sát', 'Yếu trước quái bắn xa'],
    weapons: ['sword', 'greatsword', 'axe', 'hammer', 'spear'], gear: 'Áo giáp nặng, đồ thêm Sức mạnh và máu',
    attrs: g(9, 4, 6, 1, 5), growth: g(1, 0.25, 0.5, 0, 0.25),
    passive: {
      name: 'Máu chiến', icon: '⚔️', desc: 'Cận chiến +8%. Mỗi quái trong 3 ô sau con đầu tiên thêm +4% sát thương, tối đa +12%.',
      mods: { melee: 0.08 }, damage: [{ when: 'crowd', per: 0.04, max: 0.12, radius: 3 }],
    },
    starts: ['heavy_strike', 'whirlwind', 'warrior_charge', 'warrior_shout'], skills: ['heavy_strike', 'whirlwind', 'warrior_charge', 'warrior_shout'],
    starter: ['eq_sword_t1'],
    art: { body: 'mail', main: '#8a3b32', trim: '#d9b36a', head: 'helm', back: 'none', shoulders: 'small' },
  },
  // ================================================================ stage 2
  {
    id: 'swordsman', line: 'warrior', stage: 2, from: ['warrior'], name: 'Kiếm sĩ', en: 'Swordsman', icon: '🗡️', color: '#9cc3e6',
    role: 'Sát thương đơn, chí mạng',
    desc: 'Mỗi nhát trúng tích Kiếm ý. Giữ lại để dễ chí mạng, hoặc trút hết vào một chiêu kết.',
    lore: 'Kiếm không cần to. Kiếm cần đúng lúc.',
    strengths: ['Chiêu kết rất mạnh khi đầy Kiếm ý', 'Chí mạng cao'], weaknesses: ['Đầu trận chưa có Kiếm ý thì yếu', 'Không có khống chế'],
    weapons: ['sword', 'greatsword'], gear: 'Đồ thêm chí mạng, Sức mạnh, Nhanh nhẹn',
    attrs: { str: 2, agi: 1, vit: 1 }, growth: g(1, 0.5, 0.45, 0, 0.25),
    passive: { name: 'Tay kiếm vững', icon: '🗡️', desc: 'Cận chiến +4%, chí mạng +5%.', mods: { melee: 0.04, crit: 0.05 } },
    resource: {
      name: 'Kiếm ý', icon: '🗡️', color: '#9cc3e6', max: 10, decay: 1, hold: 6, gain: { hit: 1, crit: 1 }, per: { crit: 0.015 },
      desc: 'Đòn trúng +1, chí mạng thêm +1, tối đa 10. Mỗi điểm đang giữ +1,5% chí mạng. Kiếm khí và Kết liễu tiêu hết để nhân sát thương.',
    },
    starts: ['sword_draw'], skills: ['sword_draw', 'sword_triple', 'sword_edge', 'execution', 'sword_thousand'],
    needs: { trial: { kind: 'crit', n: 40 } },
    art: { body: 'cloth', main: '#3f5f86', trim: '#dfe9f5', head: 'none', back: 'cape', shoulders: 'small' },
  },
  {
    id: 'berserker', line: 'warrior', stage: 2, from: ['warrior'], name: 'Cuồng chiến binh', en: 'Berserker', icon: '😡', color: '#d8342c',
    role: 'Cận chiến liều lĩnh',
    desc: 'Mất máu và giết chóc làm Cuồng nộ dâng lên. Càng nộ càng đau, cho cả quái lẫn mình.',
    lore: 'Người ta hỏi vì sao hắn không mặc giáp. Hắn cười, vì giáp cản máu chảy ra.',
    strengths: ['Sát thương tăng khi thấp máu', 'Dọn bầy nhanh'], weaknesses: ['Nhận thêm sát thương', 'Chiêu tốn máu, sai nhịp là chết'],
    weapons: ['axe', 'greatsword', 'hammer'], gear: 'Sức mạnh, sát thương chí mạng, một ít máu',
    attrs: { str: 3, vit: 1 }, growth: g(1.1, 0.4, 0.45, 0, 0.25),
    passive: {
      name: 'Điên máu', icon: '😡', desc: 'Cận chiến +8%, nhận thêm 5% sát thương. Càng mất máu đánh càng đau, tối đa +15%.',
      mods: { melee: 0.08, guard: -0.05 }, damage: [{ when: 'ownMissingHp', bonus: 0.15 }],
    },
    resource: {
      name: 'Cuồng nộ', icon: '😡', color: '#ff4b2b', max: 10, decay: 1, hold: 5, gain: { hurt: 2, kill: 2, hit: 0.5 }, per: { melee: 0.02, guard: -0.01 },
      desc: 'Mỗi 10% máu mất +2, hạ quái +2, đòn trúng +0,5, tối đa 10. Mỗi điểm +2% sát thương cận chiến nhưng nhận thêm 1%.',
    },
    starts: ['reckless_swing'], skills: ['reckless_swing', 'blood_frenzy', 'leap_slam', 'war_cry', 'rampage'],
    needs: { trial: { kind: 'kill', n: 25 } },
    art: { body: 'fur', main: '#6e2420', trim: '#c9a27a', head: 'horns', back: 'none', shoulders: 'spikes' },
  },
  {
    id: 'guardian', line: 'warrior', stage: 2, from: ['warrior'], name: 'Hộ vệ', en: 'Guardian', icon: '🛡️', color: '#5b8fd6',
    role: 'Đỡ đòn, giữ quái',
    desc: 'Đứng chắn trước, bắt quái đánh mình. Mỗi đòn đỡ được là một phần Thế thủ để dựng khiên hoặc húc trả.',
    lore: 'Bức tường đầu tiên của ngôi làng không làm bằng gỗ. Nó có tên và biết thở.',
    strengths: ['Chịu đòn rất tốt', 'Giữ quái khỏi đồng đội'], weaknesses: ['Sát thương thấp', 'Không bị đánh thì thiếu Thế thủ'],
    weapons: ['sword', 'axe', 'hammer'], gear: 'Khiên, giáp nặng, đồ thêm thủ và máu',
    attrs: { str: 1, vit: 2, end: 1 }, growth: g(0.6, 0, 1, 0, 0.6),
    passive: { name: 'Khiên trong tay', icon: '🛡️', desc: 'Thủ +8 và thêm 10%. 12% cơ hội đỡ đòn khi có khiên hoặc vũ khí hai tay cận chiến.', mods: { def: 8, defMult: 0.1, block: 0.12 } },
    resource: {
      name: 'Thế thủ', icon: '🛡️', color: '#7ab8ff', max: 8, decay: 0.5, hold: 8, gain: { block: 2, hurt: 1 }, per: { guard: 0.015 },
      desc: 'Đỡ đòn +2, mỗi 10% máu mất +1, tối đa 8. Mỗi điểm giảm 1,5% sát thương nhận. Húc khiên và Tường sắt tiêu Thế thủ.',
    },
    starts: ['shield_bash'], skills: ['shield_bash', 'taunt', 'protective_aura', 'iron_wall', 'bastion'],
    starter: ['eq_shield_t1'],
    needs: { trial: { kind: 'block', n: 30 } },
    art: { body: 'plate', main: '#3d5a86', trim: '#c7d4e6', head: 'helm', back: 'none', shoulders: 'big' },
  },
  {
    id: 'spearman', line: 'warrior', stage: 2, from: ['warrior'], name: 'Thương binh', en: 'Spearman', icon: '🔱', color: '#4fb39a',
    role: 'Xuyên hàng, cơ động',
    desc: 'Chạy để lấy Đà, rồi đâm một phát xuyên cả hàng quái.',
    lore: 'Bộ binh đứng yên thì chết. Thương binh học điều đó trước khi học cầm thương.',
    strengths: ['Với xa hơn mọi vũ khí gần', 'Xuyên cả hàng quái'], weaknesses: ['Đứng yên là mất Đà', 'Bị vây sát thì khó xoay'],
    weapons: ['spear'], gear: 'Sức mạnh, Nhanh nhẹn, giày tốt',
    attrs: { str: 2, agi: 1, vit: 1 }, growth: g(0.9, 0.5, 0.5, 0, 0.3),
    passive: {
      name: 'Mũi thương dài', icon: '🔱', desc: 'Cận chiến +4%, chạy nhanh +3%. Quái cách từ 2 ô trở lên nhận thêm 6%.',
      mods: { melee: 0.04, move: 0.03 }, damage: [{ when: 'far', tiles: 2, bonus: 0.06 }],
    },
    resource: {
      name: 'Đà', icon: '🏃', color: '#6fe0c4', max: 10, decay: 2, hold: 2, gain: { moving: 2 }, per: { melee: 0.012, move: 0.005 },
      desc: 'Di chuyển +2 mỗi giây, tối đa 10; dừng lâu hơn 2 giây thì tụt. Mỗi điểm +1,2% cận chiến, +0,5% tốc chạy. Đâm xuyên và Phá giáp tiêu Đà.',
    },
    starts: ['spear_thrust'], skills: ['spear_thrust', 'spear_sweep', 'spear_throw', 'shield_breaker', 'spear_storm'],
    starter: ['eq_spear_t1'],
    needs: { trial: { kind: 'skillKill', n: 25 } },
    art: { body: 'mail', main: '#2f6f62', trim: '#cfe6dc', head: 'feather', back: 'none', shoulders: 'small' },
  },
  {
    id: 'dual_blader', line: 'warrior', stage: 2, from: ['warrior'], name: 'Song kiếm', en: 'Dual Blader', icon: '⚡', color: '#e6c24a',
    role: 'Đánh nhanh, né đòn',
    desc: 'Đánh liên tục không nghỉ, mỗi đòn tay lại nhanh hơn. Trúng một đòn là đứt chuỗi.',
    lore: 'Tay trái nói, tay phải trả lời. Kẻ địch không kịp chen vào.',
    strengths: ['Tốc độ đánh cao nhất dòng', 'Có hai chiêu né'], weaknesses: ['Trúng đòn mất hết Liên kích', 'Mỏng hơn các chiến binh khác'],
    weapons: ['dual', 'dagger', 'sword'], gear: 'Nhanh nhẹn, chí mạng, giáp nhẹ',
    attrs: { str: 1, agi: 2, vit: 1 }, growth: g(0.6, 0.9, 0.4, 0, 0.3),
    passive: { name: 'Hai tay như một', icon: '⚡', desc: 'Tốc độ đánh +6%, chí mạng +3%.', mods: { atkSpeed: 0.06, crit: 0.03 } },
    resource: {
      name: 'Liên kích', icon: '⚡', color: '#ffe680', max: 10, decay: 3, hold: 3, gain: { hit: 1 }, per: { atkSpeed: 0.02 }, lostWhenHit: true,
      desc: 'Đòn trúng +1, tối đa 10. Mỗi điểm +2% tốc độ đánh. Bị đánh trúng thì mất hết. Chữ thập máu tiêu hết để nhân sát thương.',
    },
    starts: ['twin_slash'], skills: ['twin_slash', 'twin_dash', 'twin_cross', 'twin_sway', 'twin_tempest'],
    starter: ['eq_dual_t1'],
    needs: { trial: { kind: 'crit', n: 40 } },
    art: { body: 'leather', main: '#5a4a24', trim: '#f0d060', head: 'none', back: 'none', shoulders: 'none', aura: 'wind' },
  },
  {
    id: 'paladin', line: 'warrior', stage: 2, from: ['warrior'], name: 'Thánh kỵ', en: 'Paladin', icon: '✝️', color: '#f2dc8c',
    role: 'Cận chiến, hồi máu, diệt xác sống',
    desc: 'Đánh trúng để tích Thánh khí, tiêu Thánh khí để hồi máu cho mình và đồng đội. Xác sống sợ nhất lớp này.',
    lore: 'Nhà thờ cuối cùng đã cháy, nhưng ngọn nến trên tay anh thì chưa tắt.',
    strengths: ['Tự hồi máu và hồi cho đội', 'Mạnh với xác sống'], weaknesses: ['Sát thương thường ít hơn các lớp tấn công', 'Chậm, không có chiêu lướt mới'],
    weapons: ['hammer', 'sword'], gear: 'Máu, thủ, Sức mạnh; đồ thêm hồi máu',
    attrs: { str: 1, vit: 1, int: 1, end: 1 }, growth: g(0.7, 0.1, 0.7, 0.2, 0.5),
    passive: { name: 'Lời thề', icon: '✝️', desc: 'Thủ +5, hồi máu +10%. Gây thêm 12% sát thương lên xác sống.', mods: { def: 5, heal: 0.1 }, damage: [{ when: 'undead', bonus: 0.12 }] },
    resource: {
      name: 'Thánh khí', icon: '🌟', color: '#ffe9a0', max: 10, decay: 0.5, hold: 8, gain: { hit: 1, kill: 1 }, per: { melee: 0.008, heal: 0.01 },
      desc: 'Đòn trúng +1, hạ quái +1, tối đa 10. Mỗi điểm +0,8% cận chiến, +1% hồi máu. Đặt tay và Khiên thánh tiêu Thánh khí.',
    },
    starts: ['paladin_smite'], skills: ['paladin_smite', 'paladin_lay', 'paladin_ground', 'paladin_shield', 'paladin_judgment'],
    needs: { trial: { kind: 'kill', n: 25 } },
    art: { body: 'plate', main: '#e8e2cf', trim: '#d8ab3c', head: 'circlet', back: 'cape', shoulders: 'big', aura: 'holy' },
  },
  // ================================================================ stage 3
  {
    id: 'blade_master', line: 'warrior', stage: 3, from: ['swordsman'], name: 'Kiếm tôn', en: 'Blade Master', icon: '🌸', color: '#ff9ec4',
    role: 'Nhiều nhát nhanh, xuyên giáp',
    desc: 'Không cần chiêu kết: giữ Kiếm ý luôn đầy và để hàng chục nhát chí mạng làm việc.',
    lore: 'Ông đếm cánh hoa rơi bằng mũi kiếm. Mùa xuân năm đó không cánh nào chạm đất.',
    strengths: ['Xuyên giáp dày', 'Nhiều nhát, nhiều chí mạng'], weaknesses: ['Phải đứng sát lâu', 'Tiêu Kiếm ý là yếu hẳn'],
    weapons: ['sword', 'dagger'], gear: 'Chí mạng, xuyên giáp, Nhanh nhẹn',
    attrs: { str: 2, agi: 2, vit: 1 }, growth: g(1, 0.75, 0.4, 0, 0.25),
    passive: { name: 'Kiếm không dừng', icon: '🌸', desc: 'Tốc độ đánh +5%, xuyên 10 giáp.', mods: { atkSpeed: 0.05, pen: 10 } },
    resourceMods: { max: 2 },
    starts: ['blade_flurry'], skills: ['blade_flurry', 'leaf_blade'],
    upgrades: [
      { skill: 'sword_triple', mult: 1.2, cd: 0.85, desc: 'Tam liên trảm: sát thương +20%, hồi nhanh hơn 15%.' },
      { skill: 'whirlwind', cd: 0.75, status: { id: 'bleed', dur: 4, power: 0.15 }, desc: 'Lốc xoáy: hồi nhanh hơn 25%, gây chảy máu 4 giây.' },
    ],
    needs: { trial: { kind: 'kill', n: 60 } },
    art: { body: 'cloth', main: '#8f3f66', trim: '#ffd6e6', head: 'none', back: 'scroll', shoulders: 'none', aura: 'nature' },
  },
  {
    id: 'sword_saint', line: 'warrior', stage: 3, from: ['swordsman'], name: 'Kiếm thánh', en: 'Sword Saint', icon: '⛩️', color: '#e9eef6',
    role: 'Đỡ phản, một nhát quyết định',
    desc: 'Đứng yên chờ quái ra đòn, đỡ, phản, rồi trút toàn bộ Kiếm ý vào đúng một nhát.',
    lore: 'Người ta kể ông rút kiếm ba lần trong đời. Có ba ngọn núi bị chẻ đôi.',
    strengths: ['Một nhát mạnh nhất dòng', 'Đỡ và phản đòn'], weaknesses: ['Đánh bầy đông rất chậm', 'Trượt chiêu lớn là mất hết Kiếm ý'],
    weapons: ['greatsword', 'sword'], gear: 'Sức mạnh, sát thương chí mạng, thủ',
    attrs: { str: 3, vit: 1, end: 1 }, growth: g(1.2, 0.3, 0.5, 0, 0.4),
    passive: { name: 'Tâm tĩnh', icon: '🧘', desc: 'Sát thương chí mạng +15%, 8% cơ hội đỡ đòn khi có khiên hoặc vũ khí hai tay cận chiến.', mods: { critDmg: 0.15, block: 0.08 } },
    resourceMods: { gain: { block: 3 } },
    starts: ['saint_riposte'], skills: ['saint_riposte', 'verdant_judgment'],
    upgrades: [
      { skill: 'sword_draw', mult: 1.25, desc: 'Rút kiếm: nhát kế tiếp mạnh hơn 25%.' },
      { skill: 'execution', mult: 1.15, cd: 0.8, desc: 'Kết liễu: sát thương +15%, hồi nhanh hơn 20%.' },
    ],
    needs: { trial: { kind: 'elite', n: 12 } },
    art: { body: 'robe', main: '#e6e9ef', trim: '#4a6a9a', head: 'hat', back: 'none', shoulders: 'none', aura: 'steel' },
  },
  {
    id: 'blood_berserker', line: 'warrior', stage: 3, from: ['berserker'], name: 'Huyết cuồng', en: 'Blood Berserker', icon: '🧛', color: '#e0406a',
    role: 'Trả máu, hút máu',
    desc: 'Luôn sống ở mép vực: trả máu mình lấy sát thương rồi hút lại từ quái.',
    lore: 'Mỗi vết sẹo trên người hắn là một món nợ. Lũ quái trả thay.',
    strengths: ['Sát thương đơn cực cao khi thấp máu', 'Tự hồi bằng cách đánh'], weaknesses: ['Không có quái để hút thì kiệt', 'Máu tối đa thấp hơn 5%'],
    weapons: ['axe', 'greatsword'], gear: 'Sức mạnh, chí mạng, đồ thêm máu',
    attrs: { str: 3, agi: 1, vit: 1 }, growth: g(1.25, 0.45, 0.5, 0, 0.2),
    passive: {
      name: 'Khát máu', icon: '🧛', desc: 'Hồi 3% sát thương gây ra, máu tối đa −5%. Càng mất máu đánh càng đau, tối đa thêm +15%.',
      mods: { lifesteal: 0.03, maxHp: -0.05 }, damage: [{ when: 'ownMissingHp', bonus: 0.15 }],
    },
    resourceMods: { gain: { hurt: 1 } },
    starts: ['blooded_strike'], skills: ['blooded_strike', 'blooded_storm'],
    upgrades: [
      { skill: 'blood_frenzy', cd: 0.75, desc: 'Cuồng huyết: hồi nhanh hơn 25%.' },
      { skill: 'reckless_swing', mult: 1.1, status: { id: 'bleed', dur: 4, power: 0.15 }, desc: 'Chém liều: sát thương +10%, gây chảy máu 4 giây.' },
    ],
    needs: { trial: { kind: 'kill', n: 60 } },
    art: { body: 'leather', main: '#4a0d1c', trim: '#e0304a', head: 'mask', back: 'none', shoulders: 'spikes', aura: 'blood' },
  },
  {
    id: 'war_destroyer', line: 'warrior', stage: 3, from: ['berserker', 'gatherer'], name: 'Kẻ hủy diệt', en: 'War Destroyer', icon: '🌋', color: '#e89a3c',
    role: 'Vùng rộng, choáng',
    desc: 'Chậm mà rung trời: tích Cuồng nộ rồi đập nát mặt đất, choáng cả bầy.',
    lore: 'Cây cầu phía nam không sập vì lũ. Nó sập vì hắn đi qua lúc đang giận.',
    strengths: ['Vùng đánh rộng nhất dòng', 'Choáng cả bầy'], weaknesses: ['Đánh thường chậm hơn 5%', 'Tung chiêu xong là cạn Cuồng nộ'],
    weapons: ['hammer', 'greatsword', 'axe'], gear: 'Sức mạnh, máu, giáp nặng',
    attrs: { str: 3, vit: 2 }, growth: g(1.2, 0.1, 0.75, 0, 0.35),
    passive: { name: 'Bước chân địa chấn', icon: '🌋', desc: 'Cận chiến +8%, máu tối đa +8%, hiệu ứng gây lên quái lâu hơn 15%, tốc độ đánh −5%.', mods: { melee: 0.08, maxHp: 0.08, statusDur: 0.15, atkSpeed: -0.05 } },
    starts: ['destroyer_fissure'], skills: ['destroyer_fissure', 'earthshatter'],
    upgrades: [
      { skill: 'leap_slam', mult: 1.15, radius: 1.25, desc: 'Nện đất: sát thương +15%, vùng rộng thêm 25%.' },
      { skill: 'whirlwind', radius: 1.2, status: { id: 'slow', dur: 3, power: 0.3 }, desc: 'Lốc xoáy: rộng thêm 20%, làm chậm 30% trong 3 giây.' },
      { skill: 'rampage', radius: 1.15, desc: 'Cuồng sát: rộng thêm 15%.' },
    ],
    needs: { trial: { kind: 'lair', n: 2 } },
    art: { body: 'plate', main: '#4b3228', trim: '#ff8a3a', head: 'fullhelm', back: 'none', shoulders: 'spikes', aura: 'earth' },
  },
  {
    id: 'iron_sentinel', line: 'warrior', stage: 3, from: ['guardian', 'gatherer'], name: 'Thiết vệ', en: 'Iron Sentinel', icon: '🦔', color: '#a4aebb',
    role: 'Phản đòn, gai',
    desc: 'Gọi quái tới đánh mình, rồi để chính đòn của chúng giết chúng.',
    lore: 'Bộ giáp có một trăm cái gai. Cái thứ một trăm linh một nằm trong ánh mắt.',
    strengths: ['Càng bị đánh càng gây sát thương', 'Rất hợp bầy đông'], weaknesses: ['Gần như vô hại với quái không đánh mình', 'Yếu trước quái bắn xa'],
    weapons: ['axe', 'sword', 'hammer'], gear: 'Khiên, thủ thật cao, máu',
    attrs: { str: 1, vit: 2, end: 2 }, growth: g(0.7, 0, 1, 0, 0.7),
    passive: { name: 'Giáp gai', icon: '🦔', desc: 'Dội lại 15% sát thương của mỗi đòn nhận. Thủ +6.', mods: { thorns: 0.15, def: 6 } },
    resourceMods: { per: { thorns: 0.02 } },
    starts: ['counterattack'], skills: ['counterattack', 'sentinel_spikes'],
    upgrades: [
      { skill: 'taunt', radius: 1.25, cd: 0.85, desc: 'Khiêu khích: rộng thêm 25%, hồi nhanh hơn 15%.' },
      { skill: 'shield_bash', mult: 1.2, status: { id: 'bleed', dur: 4, power: 0.2 }, desc: 'Húc khiên: sát thương +20%, gây chảy máu 4 giây.' },
    ],
    needs: { trial: { kind: 'block', n: 80 } },
    art: { body: 'plate', main: '#4a525e', trim: '#aab4c2', head: 'fullhelm', back: 'none', shoulders: 'spikes', aura: 'steel' },
  },
  {
    id: 'fortress_knight', line: 'warrior', stage: 3, from: ['guardian'], name: 'Hiệp sĩ pháo đài', en: 'Fortress Knight', icon: '🏰', color: '#c9a25a',
    role: 'Giữ chỗ, che cả đội',
    desc: 'Cắm chân một chỗ và biến chỗ đó thành pháo đài: đồng đội đứng trong thì an toàn, quái bị hất ra.',
    lore: 'Khi cả đoàn rút lui, bà cắm cờ xuống bùn và nói: từ đây trở vào là nhà.',
    strengths: ['Che chở cả đội tốt nhất', 'Đứng yên cũng tích Thế thủ'], weaknesses: ['Rời chỗ là yếu', 'Sát thương thấp'],
    weapons: ['hammer', 'spear', 'sword'], gear: 'Khiên, máu, thủ, thể lực',
    attrs: { str: 1, vit: 3, end: 1 }, growth: g(0.6, 0, 1.2, 0, 0.6),
    passive: {
      name: 'Bám đất', icon: '🏰', desc: 'Máu tối đa +8%, thủ +8, chạy chậm hơn 3%. Đứng yên 1,5 giây thì gây thêm 10% sát thương.',
      mods: { maxHp: 0.08, def: 8, move: -0.03 }, damage: [{ when: 'still', sec: 1.5, bonus: 0.1 }],
    },
    resourceMods: { gain: { still: 0.5 } },
    starts: ['fortress_banner'], skills: ['fortress_banner', 'fortress_gate'],
    upgrades: [
      { skill: 'protective_aura', radius: 1.3, cd: 0.8, desc: 'Hào quang hộ thể: rộng thêm 30%, hồi nhanh hơn 20%.' },
      { skill: 'bastion', radius: 1.2, cd: 0.85, desc: 'Thành lũy: rộng thêm 20%, hồi nhanh hơn 15%.' },
    ],
    needs: { trial: { kind: 'lair', n: 2 } },
    art: { body: 'plate', main: '#7a6236', trim: '#f0d9a0', head: 'crown', back: 'cape', shoulders: 'big' },
  },
  {
    id: 'dragoon', line: 'warrior', stage: 3, from: ['spearman'], name: 'Long kỵ', en: 'Dragoon', icon: '🐲', color: '#7a94ff',
    role: 'Nhảy bổ, giáng đòn',
    desc: 'Chạy lấy Đà, bật lên cao rồi giáng xuống đầu bầy quái. Không bao giờ ở yên một chỗ.',
    lore: 'Bầu trời từng là của rồng. Long kỵ chỉ mượn nó một giây mỗi lần.',
    strengths: ['Cơ động nhất dòng', 'Mở trận rất đau'], weaknesses: ['Nhảy vào rồi phải tự thoát ra', 'Hết Đà thì hụt hơi'],
    weapons: ['spear'], gear: 'Sức mạnh, Nhanh nhẹn, giảm hồi chiêu',
    attrs: { str: 2, agi: 2, vit: 1 }, growth: g(1.05, 0.6, 0.45, 0, 0.3),
    passive: { name: 'Từ trên cao', icon: '🐲', desc: 'Chạy nhanh +5%, sát thương kỹ năng +5%. Quái còn đầy máu nhận thêm 15%.', mods: { move: 0.05, skillDmg: 0.05 }, damage: [{ when: 'targetFull', bonus: 0.15 }] },
    resourceMods: { gain: { moving: 0.5 } },
    starts: ['dragoon_jump'], skills: ['dragoon_jump', 'dragoon_fall'],
    upgrades: [
      { skill: 'warrior_charge', mult: 1.3, cd: 0.8, desc: 'Xông tới: sát thương +30%, hồi nhanh hơn 20%.' },
      { skill: 'spear_thrust', mult: 1.15, extra: 2, desc: 'Đâm xuyên: sát thương +15%, xuyên thêm 2 quái.' },
    ],
    needs: { trial: { kind: 'skillKill', n: 60 } },
    art: { body: 'mail', main: '#2c3f8c', trim: '#a8c0ff', head: 'horns', back: 'wings', shoulders: 'small', aura: 'wind' },
  },
  {
    id: 'dragon_lancer', line: 'warrior', stage: 3, from: ['spearman'], name: 'Long thương', en: 'Dragon Lancer', icon: '🐉', color: '#ff7a4c',
    role: 'Giữ khoảng cách, thương lửa',
    desc: 'Giữ quái ở đầu mũi thương: lửa rồng chặn lối, quét văng con nào lại gần.',
    lore: 'Cây thương được tôi trong miệng con rồng cuối cùng. Nó vẫn còn ấm.',
    strengths: ['Đánh từ ngoài tầm với của quái', 'Bỏng và làm chậm cả vùng'], weaknesses: ['Bị áp sát thì mất thế', 'Không có chiêu thoát thân riêng'],
    weapons: ['spear'], gear: 'Sức mạnh, máu, đồ thêm sát thương theo thời gian',
    attrs: { str: 3, vit: 1, end: 1 }, growth: g(1.1, 0.35, 0.55, 0, 0.4),
    passive: {
      name: 'Mũi thương lửa', icon: '🐉', desc: 'Đòn thường có 30% làm bỏng 3 giây (15% đòn mỗi giây). Quái cách từ 2 ô trở lên nhận thêm 8%.',
      damage: [{ when: 'far', tiles: 2, bonus: 0.08 }], onHit: { chance: 0.3, status: 'burn', dur: 3, power: 0.15 },
    },
    resourceMods: { gain: { hit: 1 } },
    starts: ['lancer_breath'], skills: ['lancer_breath', 'lancer_ring'],
    upgrades: [
      { skill: 'spear_throw', mult: 1.15, status: { id: 'burn', dur: 4, power: 0.2 }, desc: 'Phóng thương: sát thương +15%, làm bỏng 4 giây.' },
      { skill: 'spear_sweep', radius: 1.2, cd: 0.8, desc: 'Quét thương: rộng thêm 20%, hồi nhanh hơn 20%.' },
    ],
    needs: { trial: { kind: 'statusKill', n: 40 } },
    art: { body: 'mail', main: '#7a2a1a', trim: '#ffb04a', head: 'crown', back: 'none', shoulders: 'spikes', aura: 'fire' },
  },
  {
    id: 'blade_dancer', line: 'warrior', stage: 3, from: ['dual_blader', 'assassin'], name: 'Vũ kiếm', en: 'Blade Dancer', icon: '💃', color: '#5fe0d8',
    role: 'Lướt, né, xoay giữa bầy',
    desc: 'Nhảy múa giữa bầy quái: lướt qua, xoay, không để đòn nào chạm vào. Né được một đòn là chuỗi lại dài thêm.',
    lore: 'Đám đông vỗ tay rất lâu. Rồi họ nhận ra lũ quái đã chết từ khúc nhạc đầu.',
    strengths: ['Né nhiều nhất dòng', 'Vừa di chuyển vừa đánh cả bầy'], weaknesses: ['Rất mỏng', 'Sát thương lên một con không cao'],
    weapons: ['dual', 'dagger', 'sword'], gear: 'Nhanh nhẹn, tốc chạy, giáp nhẹ',
    attrs: { str: 1, agi: 3, end: 1 }, growth: g(0.6, 1.05, 0.35, 0, 0.4),
    passive: { name: 'Bước nhảy', icon: '💃', desc: 'Chạy nhanh +5%, tốc độ đánh +6%.', mods: { move: 0.05, atkSpeed: 0.06 } },
    resourceMods: { gain: { dodge: 3 } },
    starts: ['dancer_spin'], skills: ['dancer_spin', 'dancer_glide'],
    upgrades: [
      { skill: 'twin_dash', cd: 0.7, desc: 'Xuyên thân: hồi nhanh hơn 30%.' },
      { skill: 'twin_tempest', radius: 1.2, desc: 'Loạn vũ: rộng thêm 20%.' },
    ],
    needs: { trial: { kind: 'kill', n: 60 } },
    art: { body: 'cloth', main: '#1f7f7a', trim: '#fff0c0', head: 'circlet', back: 'none', shoulders: 'none', aura: 'wind' },
  },
  {
    id: 'phantom_blade', line: 'warrior', stage: 3, from: ['dual_blader', 'assassin'], name: 'Ảnh kiếm', en: 'Phantom Blade', icon: '👥', color: '#a898f0',
    role: 'Ẩn thân, chảy máu, đánh lưng',
    desc: 'Biến mất, hiện ra sau lưng, rạch cho chảy máu rồi xé toạc vết thương.',
    lore: 'Nạn nhân luôn thấy hai cái bóng của mình. Cái thứ hai cầm kiếm.',
    strengths: ['Diệt từng con rất nhanh', 'Thoát hiểm bằng ẩn thân'], weaknesses: ['Yếu với bầy đông', 'Boss không bị mất dấu khi ẩn thân'],
    weapons: ['dual', 'dagger', 'sword'], gear: 'Nhanh nhẹn, chí mạng, sát thương chí mạng',
    attrs: { str: 2, agi: 3 }, growth: g(0.75, 1.05, 0.35, 0, 0.25),
    passive: {
      name: 'Bóng thứ hai', icon: '👥', desc: 'Đánh từ sau lưng +15%. Chí mạng gây chảy máu 4 giây (12% đòn mỗi giây).',
      damage: [{ when: 'behind', bonus: 0.15 }], onCrit: { status: 'bleed', dur: 4, power: 0.12 },
    },
    resourceMods: { gain: { crit: 1 } },
    starts: ['phantom_vanish'], skills: ['phantom_vanish', 'phantom_rend'],
    upgrades: [
      { skill: 'twin_cross', mult: 1.2, desc: 'Chữ thập máu: sát thương +20%.' },
      { skill: 'twin_slash', mult: 1.1, status: { id: 'bleed', dur: 4, power: 0.15 }, desc: 'Song trảm: sát thương +10%, gây chảy máu 4 giây.' },
    ],
    needs: { trial: { kind: 'crit', n: 120 } },
    art: { body: 'leather', main: '#2e2748', trim: '#a898ff', head: 'hood', back: 'none', shoulders: 'none', aura: 'shadow' },
  },
  {
    id: 'holy_knight', line: 'warrior', stage: 3, from: ['paladin'], name: 'Kỵ sĩ thánh', en: 'Holy Knight', icon: '🌅', color: '#c8f0b0',
    role: 'Hồi máu và hào quang cho đội',
    desc: 'Đứng đầu đội hình, vừa đánh vừa giữ cho mọi người quanh mình không gục.',
    lore: 'Trong trận đêm trăng máu, không ai nhớ ông giết bao nhiêu. Họ chỉ nhớ ai cũng về nhà.',
    strengths: ['Hồi máu cả đội mà vẫn ở tuyến đầu', 'Rất khó chết'], weaknesses: ['Sát thương thấp hơn Thập tự quân nhiều', 'Đi một mình thì phí nửa sức mạnh'],
    weapons: ['sword', 'hammer'], gear: 'Khiên, máu, thêm hồi máu, một ít Trí tuệ',
    attrs: { vit: 2, int: 1, end: 2 }, growth: g(0.6, 0.1, 0.8, 0.3, 0.6),
    passive: { name: 'Ngọn đuốc sống', icon: '🌅', desc: 'Hồi máu +15%, nhận ít hơn 4% sát thương, 6% cơ hội đỡ đòn khi có khiên hoặc vũ khí hai tay cận chiến.', mods: { heal: 0.15, guard: 0.04, block: 0.06 } },
    resourceMods: { gain: { block: 1, hurt: 1 } },
    starts: ['holy_radiance'], skills: ['holy_radiance', 'holy_lance'],
    upgrades: [
      { skill: 'paladin_lay', mult: 1.2, radius: 1.3, desc: 'Đặt tay: hồi thêm 20%, rộng thêm 30%.' },
      { skill: 'paladin_shield', cd: 0.8, desc: 'Khiên thánh: hồi nhanh hơn 20%.' },
    ],
    needs: { trial: { kind: 'healed', n: 3000 } },
    art: { body: 'plate', main: '#f4efe0', trim: '#8fb8e8', head: 'halo', back: 'cape', shoulders: 'small', aura: 'holy' },
  },
  {
    id: 'divine_crusader', line: 'warrior', stage: 3, from: ['paladin'], name: 'Thập tự quân', en: 'Divine Crusader', icon: '☀️', color: '#ffc02a',
    role: 'Thánh hỏa, tấn công',
    desc: 'Bỏ Thánh khí vào lưỡi kiếm thay vì vết thương: đốt cháy quái rồi phán xử chúng.',
    lore: 'Lời cầu nguyện của cô chỉ có hai chữ, và cả hai đều đang cháy.',
    strengths: ['Sát thương cao, nhất là với xác sống', 'Vùng thánh hỏa chặn đường'], weaknesses: ['Tiêu Thánh khí để đánh thì không còn để hồi máu', 'Ít khống chế'],
    weapons: ['hammer', 'greatsword', 'sword'], gear: 'Sức mạnh, chí mạng, máu',
    attrs: { str: 3, vit: 1, end: 1 }, growth: g(1, 0.25, 0.6, 0.15, 0.4),
    passive: {
      name: 'Thánh hỏa', icon: '☀️', desc: 'Cận chiến +3%. Đòn thường có 30% làm bỏng 3 giây (12% đòn mỗi giây). Gây thêm 12% sát thương lên xác sống.',
      mods: { melee: 0.03 }, damage: [{ when: 'undead', bonus: 0.12 }], onHit: { chance: 0.3, status: 'burn', dur: 3, power: 0.12 },
    },
    resourceMods: { gain: { crit: 1 } },
    starts: ['crusader_pyre'], skills: ['crusader_pyre', 'crusader_verdict'],
    upgrades: [
      { skill: 'paladin_smite', mult: 1.2, status: { id: 'burn', dur: 4, power: 0.15 }, desc: 'Thánh kích: sát thương +20%, làm bỏng 4 giây.' },
      { skill: 'paladin_judgment', mult: 1.15, desc: 'Thánh quang giáng thế: sát thương và hồi máu +15%.' },
    ],
    needs: { trial: { kind: 'elite', n: 12 } },
    art: { body: 'mail', main: '#b04020', trim: '#ffe08a', head: 'fullhelm', back: 'cape', shoulders: 'big', aura: 'fire' },
  },
];

const skills: SkillSpec[] = [
  // ---------------------------------------------------------------- warrior
  {
    id: 'heavy_strike', tree: 'warrior', name: 'Trọng kích', icon: '💥', tier: 'F', kind: 'active', unlockLevel: 5, needs: 'melee', target: 'enemy',
    desc: 'Một nhát chém ×1,7 vào một con quái, gây chảy máu 4 giây.',
    cooldown: 8, stamina: 3, mult: 1.7, status: { id: 'bleed', dur: 4, power: 0.15 }, fx: 'slash',
  },
  {
    id: 'whirlwind', tree: 'warrior', name: 'Lốc xoáy', icon: '🌀', tier: 'E', kind: 'active', unlockLevel: 5, needs: 'melee', target: 'around',
    desc: 'Xoay người chém ×1,2 mọi quái trong 2 ô và đẩy lùi chúng.',
    cooldown: 11, stamina: 4, mult: 1.2, radius: 2, push: 0.6, castMs: 450, fx: 'slash',
  },
  {
    id: 'warrior_charge', tree: 'warrior', name: 'Xông tới', icon: '🐂', tier: 'E', kind: 'active', unlockLevel: 5, needs: 'melee', target: 'dash',
    desc: 'Lao tới 4 ô, húc ×1 mọi quái trên đường và làm chúng chậm 30% trong 2 giây.',
    cooldown: 12, stamina: 4, mult: 1, dash: 4, status: { id: 'slow', dur: 2, power: 0.3 }, fx: 'earth',
  },
  {
    id: 'warrior_shout', tree: 'warrior', name: 'Hét chiến', icon: '📣', tier: 'D', kind: 'utility', unlockLevel: 5, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Hét lên: quái trong 4 ô quay sang đánh mình 3 giây, mình cuồng nộ +12% sát thương trong 6 giây (nhận thêm 10%).',
    cooldown: 22, stamina: 3, radius: 4, status: { id: 'taunted', dur: 3, power: 1 }, selfStatus: { id: 'rage', dur: 6, power: 0.12 }, fx: 'blood',
  },
  // ---------------------------------------------------------------- swordsman
  {
    id: 'sword_draw', tree: 'swordsman', name: 'Rút kiếm', icon: '⚔️', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'self',
    desc: 'Đòn thường kế tiếp trong 6 giây mạnh ×2,8. Nhận ngay 3 Kiếm ý.',
    cooldown: 9, stamina: 2, empower: { mult: 2.8 }, gain: 3, fx: 'steel',
  },
  {
    id: 'sword_triple', tree: 'swordsman', name: 'Tam liên trảm', icon: '🌪️', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'melee', target: 'enemy',
    desc: 'Ba nhát liền vào một con quái, mỗi nhát ×0,8.',
    cooldown: 8, stamina: 3, mult: 0.8, hits: 3, fx: 'slash',
  },
  {
    id: 'sword_edge', tree: 'swordsman', name: 'Kiếm khí', icon: '🌙', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'melee', target: 'direction', range: 6,
    desc: 'Tiêu hết Kiếm ý, chém ra luồng khí bay 6 ô xuyên 4 quái, ×1,3. Mỗi Kiếm ý thêm 7% (10 điểm: ×2,2).',
    cooldown: 11, stamina: 4, mult: 1.3, pierce: 4, pierceFalloff: 0.9, spend: { points: 'all', perPoint: 0.07 }, fx: 'steel',
  },
  {
    id: 'execution', tree: 'swordsman', name: 'Kết liễu', icon: '☠️', tier: 'C', kind: 'active', unlockLevel: 24, needs: 'melee', target: 'enemy',
    desc: 'Tiêu hết Kiếm ý, chém ×1,6 vào một con quái, mỗi Kiếm ý thêm 6%. Quái dưới 30% máu chịu thêm ×1,8.',
    cooldown: 14, stamina: 4, mult: 1.6, executeBelow: 0.3, executeMult: 1.8, spend: { points: 'all', perPoint: 0.06 }, castMs: 450, fx: 'blood',
  },
  {
    id: 'sword_thousand', tree: 'swordsman', name: 'Vạn kiếm quy tông', icon: '🌠', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'melee', target: 'enemy', range: 4,
    desc: 'Tuyệt kỹ: 8 bóng kiếm lần lượt đâm vào một con quái trong 4 ô, mỗi nhát ×0,75 (tổng ×6).',
    cooldown: 60, stamina: 8, mult: 0.75, hits: 8, gap: 0.12, fx: 'steel',
  },
  // ---------------------------------------------------------------- berserker
  {
    id: 'reckless_swing', tree: 'berserker', name: 'Chém liều', icon: '🌪️', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'around',
    desc: 'Trả 4% máu, vung chém ×1,7 mọi quái trong 2 ô. Nhận 2 Cuồng nộ.',
    cooldown: 10, stamina: 4, mult: 1.7, radius: 2, hpCost: 0.04, gain: 2, fx: 'blood',
  },
  {
    id: 'blood_frenzy', tree: 'berserker', name: 'Cuồng huyết', icon: '💢', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'self', dmgType: 'melee',
    desc: 'Trả 10% máu: +22% sát thương và đánh nhanh hơn trong 7 giây (nhận thêm 10%). Nhận 4 Cuồng nộ.',
    cooldown: 26, stamina: 3, hpCost: 0.1, gain: 4, selfStatus: { id: 'rage', dur: 7, power: 0.22 }, fx: 'blood',
  },
  {
    id: 'leap_slam', tree: 'berserker', name: 'Nện đất', icon: '🔨', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'melee', target: 'point', range: 4,
    desc: 'Nện sóng đất xuống chỗ ngắm trong 4 ô: ×1,1 và choáng 0,8 giây mọi quái trong 1,8 ô.',
    cooldown: 14, stamina: 4, mult: 1.1, radius: 1.8, status: { id: 'stun', dur: 0.8, power: 1 }, castMs: 450, fx: 'earth',
  },
  {
    id: 'war_cry', tree: 'berserker', name: 'Tiếng gầm', icon: '🦁', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Đổi 5 Cuồng nộ lấy hơi: hồi 14% máu, quái trong 5 ô khiếp sợ, đánh yếu đi 20% trong 5 giây.',
    cooldown: 18, stamina: 3, radius: 5, heal: 0.14, spend: { points: 5 }, status: { id: 'weaken', dur: 5, power: 0.2 }, fx: 'blood',
  },
  {
    id: 'rampage', tree: 'berserker', name: 'Cuồng sát', icon: '😈', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'melee', target: 'around',
    desc: 'Tuyệt kỹ: 5 vòng chém điên loạn quanh mình 3 ô, mỗi vòng ×0,62 (tổng ×3,1), gây chảy máu 5 giây.',
    cooldown: 60, stamina: 8, mult: 0.62, hits: 5, gap: 0.2, radius: 3, status: { id: 'bleed', dur: 5, power: 0.2 }, fx: 'blood',
  },
  // ---------------------------------------------------------------- guardian
  {
    id: 'shield_bash', tree: 'guardian', name: 'Húc khiên', icon: '🛡️', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'enemy',
    desc: 'Tiêu 2 Thế thủ, húc ×1,8 vào một con quái, hất lùi 1 ô và làm choáng 1,2 giây.',
    cooldown: 14, stamina: 3, mult: 1.8, push: 1, spend: { points: 2 }, status: { id: 'stun', dur: 1.2, power: 1 }, fx: 'steel',
  },
  {
    id: 'taunt', tree: 'guardian', name: 'Khiêu khích', icon: '😤', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Mọi quái trong 5 ô chỉ đánh mình 5 giây, mình nhận ít hơn 20%. Nhận 3 Thế thủ.',
    cooldown: 16, stamina: 2, radius: 5, gain: 3, status: { id: 'taunted', dur: 5, power: 1 }, selfStatus: { id: 'guard', dur: 5, power: [0.2, 0.22, 0.24] }, fx: 'steel',
  },
  {
    id: 'protective_aura', tree: 'guardian', name: 'Hào quang hộ thể', icon: '✨', tier: 'D', kind: 'utility', unlockLevel: 20, needs: null, target: 'aura', dmgType: 'melee',
    desc: 'Mình và đồng đội trong 5 ô nhận ít hơn 18% sát thương trong 8 giây.',
    cooldown: 26, stamina: 3, radius: 5, selfStatus: { id: 'guard', dur: 8, power: 0.18 }, fx: 'holy',
  },
  {
    id: 'iron_wall', tree: 'guardian', name: 'Tường sắt', icon: '🧱', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'self', dmgType: 'melee',
    desc: 'Tiêu 4 Thế thủ: dựng khiên chặn 18% máu tối đa trong 8 giây; 4 giây đầu nhận ít hơn 30% nhưng đi chậm một nửa.',
    cooldown: 22, stamina: 3, spend: { points: 4 }, shield: { frac: 0.18, sec: 8 }, selfStatus: { id: 'iron', dur: 4, power: 0.3 }, fx: 'steel',
  },
  {
    id: 'bastion', tree: 'guardian', name: 'Thành lũy', icon: '🏰', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: null, target: 'aura', dmgType: 'melee',
    desc: 'Tuyệt kỹ: mình và đồng đội trong 6 ô được khiên 15% máu tối đa trong 8 giây và nhận ít hơn 35% sát thương trong 6 giây.',
    cooldown: 60, stamina: 7, radius: 6, shield: { frac: 0.15, sec: 8 }, selfStatus: { id: 'guard', dur: 6, power: [0.35, 0.4, 0.45] }, fx: 'steel',
  },
  // ---------------------------------------------------------------- spearman
  {
    id: 'spear_thrust', tree: 'spearman', name: 'Đâm xuyên', icon: '🔱', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'direction', range: 4,
    desc: 'Tiêu hết Đà, đâm thẳng 4 ô xuyên 5 quái, ×1,3. Mỗi Đà thêm 7% (10 điểm: ×2,2).',
    cooldown: 10, stamina: 4, mult: 1.3, pierce: 5, pierceFalloff: 0.9, spend: { points: 'all', perPoint: 0.07 }, fx: 'steel',
  },
  {
    id: 'spear_sweep', tree: 'spearman', name: 'Quét thương', icon: '🌀', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'melee', target: 'around',
    desc: 'Quét cán thương một vòng 2,6 ô: ×1,2 và hất mọi quái ra xa 2 ô.',
    cooldown: 11, stamina: 4, mult: 1.2, radius: 2.6, push: 2, castMs: 400, fx: 'slash',
  },
  {
    id: 'spear_throw', tree: 'spearman', name: 'Phóng thương', icon: '🎯', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'melee', target: 'direction', range: 8,
    desc: 'Ném thương thẳng 8 ô, ×2,3 vào con quái đầu tiên và làm nó chậm 40% trong 3 giây.',
    cooldown: 9, stamina: 3, mult: 2.3, pierce: 1, status: { id: 'slow', dur: 3, power: 0.4 }, fx: 'steel',
  },
  {
    id: 'shield_breaker', tree: 'spearman', name: 'Phá giáp', icon: '🔨', tier: 'C', kind: 'active', unlockLevel: 24, needs: 'melee', target: 'enemy',
    desc: 'Tiêu 5 Đà dồn vào một điểm: ×1,9, bỏ qua giáp, choáng 1 giây. Lên boss thêm ×1,3.',
    cooldown: 15, stamina: 4, mult: 1.9, ignoreArmor: true, bossMult: 1.3, spend: { points: 5 }, status: { id: 'stun', dur: 1, power: 1 }, castMs: 500, fx: 'steel',
  },
  {
    id: 'spear_storm', tree: 'spearman', name: 'Thương vũ bão', icon: '⛈️', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'melee', target: 'direction', range: 5,
    desc: 'Tuyệt kỹ: 6 nhát đâm liên tiếp về một hướng, xa 5 ô, xuyên 10 quái, mỗi nhát ×0,55 (tổng ×3,3).',
    cooldown: 60, stamina: 8, mult: 0.55, hits: 6, gap: 0.12, pierce: 10, pierceFalloff: 1, fx: 'wind',
  },
  // ---------------------------------------------------------------- dual blader
  {
    id: 'twin_slash', tree: 'dual_blader', name: 'Song trảm', icon: '⚔️', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'enemy',
    desc: 'Bốn nhát rất nhanh vào một con quái, mỗi nhát ×0,55. Nhận thêm 2 Liên kích.',
    cooldown: 7, stamina: 3, mult: 0.55, hits: 4, gap: 0.1, gain: 2, fx: 'slash',
  },
  {
    id: 'twin_dash', tree: 'dual_blader', name: 'Xuyên thân', icon: '💨', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'melee', target: 'dash',
    desc: 'Lướt 4 ô xuyên qua quái, chém ×0,9 mọi con trên đường. Mọi đòn quái đều trượt trong 0,5 giây.',
    cooldown: 10, stamina: 3, mult: 0.9, dash: 4, selfStatus: { id: 'evade', dur: 0.5, power: 1 }, fx: 'wind',
  },
  {
    id: 'twin_cross', tree: 'dual_blader', name: 'Chữ thập máu', icon: '❌', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'melee', target: 'enemy',
    desc: 'Tiêu hết Liên kích, chém chéo ×1,7 vào một con quái, mỗi điểm thêm 7% (10 điểm: ×2,9). Gây chảy máu 5 giây.',
    cooldown: 9, stamina: 3, mult: 1.7, spend: { points: 'all', perPoint: 0.07 }, status: { id: 'bleed', dur: 5, power: 0.15 }, fx: 'blood',
  },
  {
    id: 'twin_sway', tree: 'dual_blader', name: 'Đọc đòn', icon: '👀', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'self', dmgType: 'melee',
    desc: 'Đọc trước mọi động tác: trong 1,2 giây mọi đòn quái đều trượt, chuỗi Liên kích được giữ. Nhận 3 Liên kích.',
    cooldown: 16, stamina: 3, gain: 3, selfStatus: { id: 'evade', dur: 1.2, power: 1 }, castMs: 200, fx: 'wind',
  },
  {
    id: 'twin_tempest', tree: 'dual_blader', name: 'Loạn vũ', icon: '🌪️', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'melee', target: 'around',
    desc: 'Tuyệt kỹ: 10 nhát chém mù mắt quanh mình 2,5 ô, mỗi nhát ×0,32 (tổng ×3,2).',
    cooldown: 60, stamina: 8, mult: 0.32, hits: 10, gap: 0.1, radius: 2.5, fx: 'slash',
  },
  // ---------------------------------------------------------------- paladin
  {
    id: 'paladin_smite', tree: 'paladin', name: 'Thánh kích', icon: '🔨', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'melee', target: 'enemy',
    desc: 'Giáng đòn sáng ×2,1 vào một con quái, làm nó đánh yếu đi 15% trong 4 giây. Nhận 2 Thánh khí.',
    cooldown: 8, stamina: 3, mult: 2.1, gain: 2, status: { id: 'weaken', dur: 4, power: 0.15 }, fx: 'holy',
  },
  {
    id: 'paladin_lay', tree: 'paladin', name: 'Đặt tay', icon: '🤲', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'aura', dmgType: 'magic',
    desc: 'Tiêu hết Thánh khí: hồi 9% máu cho mình và đồng đội trong 4 ô, mỗi điểm thêm 7% lượng hồi (10 điểm: 15,3% máu).',
    cooldown: 15, stamina: 4, radius: 4, heal: 0.09, spend: { points: 'all', perPoint: 0.07 }, fx: 'holy',
  },
  {
    id: 'paladin_ground', tree: 'paladin', name: 'Đất thánh', icon: '🕯️', tier: 'D', kind: 'active', unlockLevel: 20, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Thắp sáng mặt đất quanh mình 2,6 ô trong 6 giây, mỗi giây gây ×0,35 lên quái đứng trong đó.',
    cooldown: 12, stamina: 5, mult: 0.35, radius: 2.6, zone: { dur: 6, every: 1 }, fx: 'holy',
  },
  {
    id: 'paladin_shield', tree: 'paladin', name: 'Khiên thánh', icon: '🛡️', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'self', dmgType: 'magic',
    desc: 'Tiêu 4 Thánh khí: khiên chặn 16% máu tối đa trong 8 giây, xóa độc, chảy máu, bỏng và bệnh.',
    cooldown: 20, stamina: 3, shield: { frac: 0.16, sec: 8 }, spend: { points: 4 }, cleanse: true, fx: 'holy',
  },
  {
    id: 'paladin_judgment', tree: 'paladin', name: 'Thánh quang giáng thế', icon: '🌟', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'melee', target: 'around',
    desc: 'Tuyệt kỹ: cột sáng giáng xuống quanh mình 3,2 ô, gây ×2,8 lên mọi quái và hồi cho mình 12% máu.',
    cooldown: 60, stamina: 8, mult: 2.8, radius: 3.2, heal: 0.12, fx: 'holy',
  },
  // ---------------------------------------------------------------- blade master
  {
    id: 'blade_flurry', tree: 'blade_master', name: 'Liên hoa trảm', icon: '🌸', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'melee', target: 'enemy',
    desc: 'Sáu nhát nở như hoa vào một con quái, mỗi nhát ×0,48 và bỏ qua giáp. Nhận 2 Kiếm ý.',
    cooldown: 9, stamina: 3, mult: 0.48, hits: 6, gap: 0.1, ignoreArmor: true, gain: 2, fx: 'slash',
  },
  {
    id: 'leaf_blade', tree: 'blade_master', name: 'Kiếm lá', icon: '🍃', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'direction', range: 6,
    desc: 'Ba luồng lá sắc bay thẳng 6 ô, xuyên 5 quái, mỗi luồng ×0,6. Không tốn Kiếm ý.',
    cooldown: 11, stamina: 4, mult: 0.6, hits: 3, gap: 0.2, pierce: 5, pierceFalloff: 1, fx: 'nature',
  },
  // ---------------------------------------------------------------- sword saint
  {
    id: 'saint_riposte', tree: 'sword_saint', name: 'Nhất niệm', icon: '🧘', tier: 'B', kind: 'utility', unlockLevel: 30, needs: 'melee', target: 'self',
    desc: 'Vào thế chờ 3 giây: mỗi đòn đánh trúng mình bị phản lại ×1,5. Nhận 4 Kiếm ý.',
    cooldown: 16, stamina: 3, gain: 4, selfStatus: { id: 'counter', dur: 3, power: 1.5 }, castMs: 200, fx: 'steel',
  },
  {
    id: 'verdant_judgment', tree: 'sword_saint', name: 'Phán quyết đại ngàn', icon: '⚔️', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'enemy',
    desc: 'Tiêu hết Kiếm ý cho đúng một nhát ×2,4, mỗi Kiếm ý thêm 8% (10 điểm: ×4,3). Lên boss thêm ×1,2.',
    cooldown: 16, stamina: 5, mult: 2.4, bossMult: 1.2, spend: { points: 'all', perPoint: 0.08 }, castMs: 600, fx: 'steel',
  },
  // ---------------------------------------------------------------- blood berserker
  {
    id: 'blooded_strike', tree: 'blood_berserker', name: 'Nhát chém máu', icon: '💉', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'melee', target: 'enemy',
    desc: 'Trả 12% máu, chém ×3,3 vào một con quái và hút lại 20% sát thương gây ra.',
    cooldown: 8, stamina: 3, mult: 3.3, hpCost: 0.12, leech: 0.2, fx: 'blood',
  },
  {
    id: 'blooded_storm', tree: 'blood_berserker', name: 'Huyết vũ', icon: '🌧️', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'around',
    desc: 'Trả 8% máu: vòng máu 2,4 ô xoáy theo mình trong 4 giây, mỗi 0,5 giây gây ×0,32 và hút lại 8% sát thương.',
    cooldown: 14, stamina: 5, mult: 0.32, radius: 2.4, hpCost: 0.08, leech: 0.08, zone: { dur: 4, every: 0.5, follow: true }, fx: 'blood',
  },
  // ---------------------------------------------------------------- war destroyer
  {
    id: 'destroyer_fissure', tree: 'war_destroyer', name: 'Nứt đất', icon: '🕳️', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'melee', target: 'direction', range: 6,
    desc: 'Bổ một khe nứt dài 6 ô: ×1,8 lên tối đa 8 quái trên đường, làm chậm 40% trong 3 giây.',
    cooldown: 12, stamina: 5, mult: 1.8, pierce: 8, pierceFalloff: 1, status: { id: 'slow', dur: 3, power: 0.4 }, castMs: 500, fx: 'earth',
  },
  {
    id: 'earthshatter', tree: 'war_destroyer', name: 'Địa chấn', icon: '🌋', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'around',
    desc: 'Tiêu hết Cuồng nộ, dậm nứt đất quanh mình 3,4 ô: ×1,3, mỗi điểm thêm 7% (10 điểm: ×2,2), choáng 1,2 giây.',
    cooldown: 17, stamina: 5, mult: 1.3, radius: 3.4, spend: { points: 'all', perPoint: 0.07 }, status: { id: 'stun', dur: 1.2, power: 1 }, castMs: 600, fx: 'earth',
  },
  // ---------------------------------------------------------------- iron sentinel
  {
    id: 'counterattack', tree: 'iron_sentinel', name: 'Phản đòn', icon: '🔁', tier: 'B', kind: 'utility', unlockLevel: 30, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Thách quái trong 3 ô đánh mình 3 giây. Trong 6 giây, mỗi đòn trúng mình bị đánh trả ×1.',
    cooldown: 20, stamina: 3, radius: 3, status: { id: 'taunted', dur: 3, power: 1 }, selfStatus: { id: 'counter', dur: 6, power: [1, 1.2, 1.4] }, fx: 'steel',
  },
  {
    id: 'sentinel_spikes', tree: 'iron_sentinel', name: 'Bung gai', icon: '🦔', tier: 'A', kind: 'active', unlockLevel: 38, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Tiêu hết Thế thủ, bắn gai quanh mình 2,8 ô: ×1,5, mỗi điểm thêm 10% (8 điểm: ×2,7), gây chảy máu 4 giây.',
    cooldown: 12, stamina: 4, mult: 1.5, radius: 2.8, spend: { points: 'all', perPoint: 0.1 }, status: { id: 'bleed', dur: 4, power: 0.15 }, fx: 'steel',
  },
  // ---------------------------------------------------------------- fortress knight
  {
    id: 'fortress_banner', tree: 'fortress_knight', name: 'Cắm cờ trấn thủ', icon: '🚩', tier: 'B', kind: 'utility', unlockLevel: 30, needs: null, target: 'aura', dmgType: 'melee',
    desc: 'Cắm cờ tại chỗ 8 giây. Mỗi giây, mọi người đứng trong 4 ô quanh cờ hồi 1,5% máu và được che chở 20%. Rời vòng cờ là hết.',
    cooldown: 26, stamina: 4, radius: 4, heal: 0.015, zone: { dur: 8, every: 1 }, selfStatus: { id: 'guard', dur: [1.5, 1.5, 1.5], power: 0.2 }, fx: 'holy',
  },
  {
    id: 'fortress_gate', tree: 'fortress_knight', name: 'Sập cổng thành', icon: '🚪', tier: 'A', kind: 'active', unlockLevel: 38, needs: null, target: 'around', dmgType: 'melee',
    desc: 'Tiêu 5 Thế thủ, giậm khiên: ×1,4 và hất mọi quái trong 3 ô ra xa 3 ô, choáng 1 giây. Mình được khiên 12% máu tối đa trong 6 giây.',
    cooldown: 17, stamina: 4, mult: 1.4, radius: 3, push: 3, spend: { points: 5 }, shield: { frac: 0.12, sec: 6 }, status: { id: 'stun', dur: 1, power: 1 }, castMs: 450, fx: 'earth',
  },
  // ---------------------------------------------------------------- dragoon
  {
    id: 'dragoon_jump', tree: 'dragoon', name: 'Long giáng', icon: '🦅', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'melee', target: 'dash',
    desc: 'Bật nhảy 6 ô, giáng ×1,8 lên mọi quái trên đường. Trong 0,7 giây trên không, mọi đòn quái đều trượt. Nhận 4 Đà.',
    cooldown: 11, stamina: 4, mult: 1.8, dash: 6, gain: 4, selfStatus: { id: 'evade', dur: 0.7, power: 1 }, fx: 'wind',
  },
  {
    id: 'dragoon_fall', tree: 'dragoon', name: 'Thương rơi từ trời', icon: '☄️', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'point', range: 7,
    desc: 'Tiêu hết Đà, ném thương lên trời cho rơi xuống chỗ ngắm trong 7 ô: ×1,3 trong 2,2 ô, mỗi Đà thêm 7% (10 điểm: ×2,2), choáng 1 giây.',
    cooldown: 16, stamina: 5, mult: 1.3, radius: 2.2, spend: { points: 'all', perPoint: 0.07 }, status: { id: 'stun', dur: 1, power: 1 }, castMs: 600, fx: 'star',
  },
  // ---------------------------------------------------------------- dragon lancer
  {
    id: 'lancer_breath', tree: 'dragon_lancer', name: 'Long tức', icon: '🔥', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'melee', target: 'direction', range: 5,
    desc: 'Mũi thương phun lửa thẳng 5 ô: 3 đợt ×0,55 lên tối đa 8 quái, làm bỏng 4 giây.',
    cooldown: 12, stamina: 4, mult: 0.55, hits: 3, gap: 0.25, pierce: 8, pierceFalloff: 1, status: { id: 'burn', dur: 4, power: 0.3 }, fx: 'fire',
  },
  {
    id: 'lancer_ring', tree: 'dragon_lancer', name: 'Vòng lửa rồng', icon: '⭕', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'around',
    desc: 'Vạch vòng lửa quanh mình 2,6 ô trong 5 giây: mỗi giây ×0,5, đẩy quái ra 0,8 ô và làm chậm 35%.',
    cooldown: 14, stamina: 5, mult: 0.5, radius: 2.6, push: 0.8, zone: { dur: 5, every: 1 }, status: { id: 'slow', dur: 1.5, power: 0.35 }, fx: 'fire',
  },
  // ---------------------------------------------------------------- blade dancer
  {
    id: 'dancer_spin', tree: 'blade_dancer', name: 'Vũ hội kiếm', icon: '💃', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'melee', target: 'around',
    desc: 'Vừa đi vừa xoay kiếm trong 4 giây: mỗi 0,5 giây chém ×0,33 mọi quái trong 2,2 ô.',
    cooldown: 13, stamina: 5, mult: 0.33, radius: 2.2, zone: { dur: 4, every: 0.5, follow: true }, fx: 'slash',
  },
  {
    id: 'dancer_glide', tree: 'blade_dancer', name: 'Lướt như nước', icon: '🌊', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'dash',
    desc: 'Trượt 5,5 ô qua bầy quái, chém 3 nhát ×0,6 mỗi con trên đường. Mọi đòn quái đều trượt trong 0,9 giây. Nhận 3 Liên kích.',
    cooldown: 11, stamina: 4, mult: 0.6, hits: 3, dash: 5.5, gain: 3, selfStatus: { id: 'evade', dur: 0.9, power: 1 }, fx: 'wind',
  },
  // ---------------------------------------------------------------- phantom blade
  {
    id: 'phantom_vanish', tree: 'phantom_blade', name: 'Tan biến', icon: '👤', tier: 'B', kind: 'utility', unlockLevel: 30, needs: null, target: 'self', dmgType: 'melee',
    desc: 'Ẩn thân 5 giây, quái thường mất dấu mình (boss thì không). Đòn phá ẩn thân mạnh hơn 80%.',
    cooldown: 20, stamina: 3, selfStatus: { id: 'stealth', dur: 5, power: 0.8 }, castMs: 200, fx: 'shadow',
  },
  {
    id: 'phantom_rend', tree: 'phantom_blade', name: 'Xé vết thương', icon: '🔪', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'enemy',
    desc: 'Rạch ×2 vào một con quái. Nếu nó đang chảy máu thì ×1,7 nữa và vết chảy máu bị xé hết.',
    cooldown: 8, stamina: 3, mult: 2, versus: { status: 'bleed', mult: 1.7, consume: true }, fx: 'shadow',
  },
  // ---------------------------------------------------------------- holy knight
  {
    id: 'holy_radiance', tree: 'holy_knight', name: 'Hào quang bình minh', icon: '🌅', tier: 'B', kind: 'utility', unlockLevel: 30, needs: null, target: 'aura', dmgType: 'magic',
    desc: 'Mình và đồng đội trong 5 ô hồi 2% máu mỗi giây trong 8 giây, xóa độc, chảy máu, bỏng và bệnh.',
    cooldown: 20, stamina: 4, radius: 5, cleanse: true, selfStatus: { id: 'regen', dur: 8, power: 0.02 }, fx: 'holy',
  },
  {
    id: 'holy_lance', tree: 'holy_knight', name: 'Thương ánh sáng', icon: '🔆', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'direction', range: 7,
    desc: 'Phóng tia sáng dài 7 ô xuyên 6 quái, ×1,8, và hồi cho mình 6% máu. Nhận 3 Thánh khí.',
    cooldown: 12, stamina: 4, mult: 1.8, pierce: 6, pierceFalloff: 1, heal: 0.06, gain: 3, fx: 'holy',
  },
  // ---------------------------------------------------------------- divine crusader
  {
    id: 'crusader_pyre', tree: 'divine_crusader', name: 'Giàn thánh hỏa', icon: '🔥', tier: 'B', kind: 'active', unlockLevel: 30, needs: null, target: 'point', range: 5, dmgType: 'melee',
    desc: 'Đốt thánh hỏa ở chỗ ngắm trong 5 ô: vùng 2,2 ô cháy 5 giây, mỗi giây ×0,45 và làm bỏng 3 giây.',
    cooldown: 13, stamina: 5, mult: 0.45, radius: 2.2, zone: { dur: 5, every: 1 }, status: { id: 'burn', dur: 3, power: 0.2 }, fx: 'fire',
  },
  {
    id: 'crusader_verdict', tree: 'divine_crusader', name: 'Phán xử', icon: '⚖️', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'melee', target: 'enemy',
    desc: 'Tiêu hết Thánh khí, chém ×2 vào một con quái, mỗi điểm thêm 6% (10 điểm: ×3,2). Quái đang bỏng chịu thêm ×1,3.',
    cooldown: 11, stamina: 4, mult: 2, spend: { points: 'all', perPoint: 0.06 }, versus: { status: 'burn', mult: 1.3 }, castMs: 450, fx: 'holy',
  },
];

export default { classes, skills };
