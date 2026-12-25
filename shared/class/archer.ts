/** Archer line (xạ thủ): class data, see types.ts (contract) and TREE.md (tree, balance). Texts state rank-1 / rank-F numbers. */
import type { Attrs } from '../types';
import type { ClassSpec, MinionSpec, SkillSpec } from './types';

const g = (str: number, agi: number, vit: number, int: number, end: number): Attrs => ({ str, agi, vit, int, end });

const classes: ClassSpec[] = [
  // ================================================================ stage 1
  {
    id: 'archer', line: 'archer', stage: 1, from: [], name: 'Xạ thủ', en: 'Archer', icon: '🏹', color: '#5fb85a',
    role: 'Sát thương tầm xa',
    desc: 'Bắn từ xa, lộn ra khi quái tới gần. Giữ khoảng cách là giữ mạng.',
    lore: 'Mũi tên đầu tiên bắn trượt. Từ đó đến nay cô chưa trượt lần nào nữa.',
    strengths: ['Đánh trước khi quái chạm tới', 'Chí mạng khá', 'Lộn tránh nhanh'], weaknesses: ['Máu ít', 'Tốn mũi tên'],
    weapons: ['bow', 'crossbow'], gear: 'Giáp nhẹ, đồ thêm Nhanh nhẹn và chí mạng',
    attrs: g(4, 9, 5, 2, 5), growth: g(0.25, 1, 0.5, 0, 0.25),
    passive: { name: 'Mắt sáng', icon: '🏹', desc: 'Sát thương tầm xa +8%, chí mạng +5%, bắn xa thêm 1 ô.', mods: { ranged: 0.08, crit: 0.05, range: 1 } },
    starts: ['piercing_arrow', 'evasive_roll', 'multi_shot', 'archer_power'], skills: ['piercing_arrow', 'evasive_roll', 'multi_shot', 'archer_power'],
    starter: ['eq_bow_t1'], starterArrows: 40,
    art: { body: 'leather', main: '#4f7a3e', trim: '#d8c08a', head: 'hood', back: 'quiver', shoulders: 'none' },
  },
  // ================================================================ stage 2
  {
    id: 'ranger', line: 'archer', stage: 2, from: ['archer'], name: 'Du hiệp', en: 'Ranger', icon: '🍃', color: '#3fcfa0',
    role: 'Vừa chạy vừa bắn',
    desc: 'Không bao giờ đứng yên. Chạy và bắn trúng làm Nhịp rừng nhanh dần, chân càng nhẹ tên càng đau.',
    lore: 'Khu rừng có nhịp thở. Cô chỉ chạy cùng nhịp với nó.',
    strengths: ['Khó bị bắt kịp', 'Bắn được nhiều hướng khi bị vây'], weaknesses: ['Dừng lại là yếu', 'Từng phát không quá đau'],
    weapons: ['bow'], gear: 'Nhanh nhẹn, tốc chạy, thể lực',
    attrs: { agi: 2, vit: 1, end: 1 }, growth: g(0.2, 1.1, 0.45, 0, 0.45),
    passive: { name: 'Chân rừng', icon: '🍃', desc: 'Chạy nhanh +4%, sát thương tầm xa +5%.', mods: { move: 0.04, ranged: 0.05 } },
    resource: {
      name: 'Nhịp rừng', icon: '🍃', color: '#7df0a8', max: 10, decay: 2, hold: 2, gain: { moving: 1, hit: 1, dodge: 2 }, per: { move: 0.008, ranged: 0.01 },
      desc: 'Di chuyển +1 mỗi giây, bắn trúng +1, né được đòn +2, tối đa 10; đứng lâu thì tụt. Mỗi điểm +0,8% tốc chạy, +1% tầm xa. Hòa vào rừng tiêu Nhịp rừng.',
    },
    starts: ['ranger_skim'], skills: ['ranger_skim', 'ranger_wind', 'ranger_eight', 'ranger_blend', 'ranger_gale'],
    needs: { trial: { kind: 'kill', n: 25 } },
    art: { body: 'leather', main: '#2f6b46', trim: '#a8e0a0', head: 'feather', back: 'cape', shoulders: 'none', aura: 'wind' },
  },
  {
    id: 'marksman', line: 'archer', stage: 2, from: ['archer'], name: 'Thiện xạ', en: 'Marksman', icon: '🎯', color: '#e08a5a',
    role: 'Đứng yên, một phát nặng',
    desc: 'Đứng yên để Ngắm, rồi bắn một phát xa hơn và mạnh hơn hẳn.',
    lore: 'Anh nín thở lâu đến mức bạn bè từng tưởng anh đã chết. Kẻ địch thì chết thật.',
    strengths: ['Sát thương đơn rất cao', 'Bắn rất xa'], weaknesses: ['Phải đứng yên', 'Lúng túng khi bị áp sát'],
    weapons: ['bow', 'crossbow'], gear: 'Nhanh nhẹn, sát thương chí mạng, xuyên giáp',
    attrs: { str: 1, agi: 3 }, growth: g(0.35, 1.2, 0.4, 0, 0.25),
    passive: { name: 'Tay không run', icon: '🎯', desc: 'Chí mạng +4%. Đứng yên 1 giây thì gây thêm 8% sát thương.', mods: { crit: 0.04 }, damage: [{ when: 'still', sec: 1, bonus: 0.08 }] },
    resource: {
      name: 'Ngắm', icon: '🎯', color: '#ffb080', max: 5, decay: 3, hold: 1, gain: { still: 1.5 }, per: { ranged: 0.03, range: 0.3 },
      desc: 'Đứng yên +1,5 mỗi giây, tối đa 5; đi hơn 1 giây thì tụt nhanh. Mỗi điểm +3% tầm xa và bắn xa thêm 0,3 ô. Phát bắn chuẩn tiêu hết.',
    },
    starts: ['marksman_aimed'], skills: ['marksman_aimed', 'hunters_mark', 'marksman_pin', 'marksman_breath', 'marksman_fate'],
    needs: { trial: { kind: 'farKill', n: 25 } },
    art: { body: 'cloth', main: '#6e4a34', trim: '#e8b48a', head: 'hat', back: 'quiver', shoulders: 'small' },
  },
  {
    id: 'elemental_archer', line: 'archer', stage: 2, from: ['archer'], name: 'Cung nguyên tố', en: 'Elemental Archer', icon: '🌈', color: '#d08af4',
    role: 'Tên lửa, băng, sét',
    desc: 'Luân phiên tên lửa, băng, sét. Cứ 5 kỹ năng thì nguyên tố nổ tung quanh mình, nên phải biết lao vào đúng lúc.',
    lore: 'Ba viên đá trên cánh cung cãi nhau suốt ngày. Khi chúng đồng ý, hãy chạy đi.',
    strengths: ['Nhiều hiệu ứng nhất dòng', 'Vụ nổ miễn phí rất mạnh'], weaknesses: ['Vụ nổ ở quanh mình, phải liều lại gần', 'Đánh thường bình thường'],
    weapons: ['bow', 'crossbow'], gear: 'Nhanh nhẹn, giảm hồi chiêu, thể lực',
    attrs: { agi: 2, int: 1, end: 1 }, growth: g(0.15, 1.05, 0.45, 0.15, 0.4),
    passive: { name: 'Ba viên đá', icon: '🌈', desc: 'Sát thương kỹ năng +8%, hiệu ứng gây lên quái lâu hơn 15%.', mods: { skillDmg: 0.08, statusDur: 0.15 } },
    resource: {
      name: 'Nguyên tố', icon: '🌈', color: '#e0a0ff', max: 5, decay: 0.2, hold: 15, gain: { skill: 1 }, per: { skillDmg: 0.02 },
      onFull: { burst: { mult: 1.5, radius: 2.8, fx: 'star', status: { id: 'slow', dur: 2, power: 0.4 } } },
      desc: 'Mỗi kỹ năng +1, mỗi điểm +2% sát thương kỹ năng. Đủ 5 thì nổ quanh mình 2,8 ô: ×1,5 và làm chậm 40% trong 2 giây.',
    },
    starts: ['elem_fire'], skills: ['elem_fire', 'elem_ice', 'elem_bolt', 'elem_shift', 'elem_trinity'],
    needs: { trial: { kind: 'skillKill', n: 25 } },
    art: { body: 'robe', main: '#5a3a86', trim: '#ffd27a', head: 'circlet', back: 'quiver', shoulders: 'none', aura: 'lightning' },
  },
  {
    id: 'beast_hunter', line: 'archer', stage: 2, from: ['archer'], name: 'Thợ săn thú', en: 'Beast Hunter', icon: '🐾', color: '#c08a4a',
    role: 'Cung và bạn thú',
    desc: 'Đi săn cùng một con chó săn. Nó cắn càng nhiều, cú vồ chung của hai bên càng mạnh.',
    lore: 'Người ta bảo ông nuôi con chó. Con chó thì nghĩ ngược lại.',
    strengths: ['Bạn thú giữ chân quái giúp mình', 'Mạnh với thú hoang'], weaknesses: ['Bạn thú chết là mất nguồn Bản năng', 'Tự mình bắn thì trung bình'],
    weapons: ['bow'], gear: 'Nhanh nhẹn, máu (bạn thú khỏe theo chủ)',
    attrs: { agi: 2, vit: 1, end: 1 }, growth: g(0.3, 1, 0.55, 0, 0.35),
    passive: { name: 'Mùi con mồi', icon: '🐾', desc: 'Sát thương tầm xa +4%, bạn thú +10% máu. Gây thêm 15% sát thương lên thú.', mods: { ranged: 0.04, minionHp: 0.1 }, damage: [{ when: 'beast', bonus: 0.15 }] },
    resource: {
      name: 'Bản năng', icon: '🐾', color: '#e0b070', max: 10, decay: 0.5, hold: 8, gain: { minionHit: 1 }, per: { minionDmg: 0.02, ranged: 0.007 },
      desc: 'Bạn thú đánh trúng +1, tối đa 10. Mỗi điểm bạn thú +2% sát thương, mình +0,7% tầm xa. Cùng vồ mồi tiêu hết.',
    },
    starts: ['beast_call'], skills: ['beast_call', 'poison_arrow', 'beast_pounce', 'snare_trap', 'apex_predator'],
    needs: { trial: { kind: 'kill', n: 25 } },
    art: { body: 'fur', main: '#6a4a28', trim: '#d8b888', head: 'none', back: 'quiver', shoulders: 'big' },
  },
  {
    id: 'crossbowman', line: 'archer', stage: 2, from: ['archer'], name: 'Nỏ thủ', en: 'Crossbowman', icon: '🔩', color: '#9fb0c4',
    role: 'Băng đạn, xả rồi nạp',
    desc: 'Vào trận với băng đầy và xả ngay từ giây đầu. Hết đạn thì phải lùi lại chờ nạp.',
    lore: 'Cung cần mười năm để học. Nỏ cần mười phút, và một người thợ máy giỏi.',
    strengths: ['Mạnh ngay từ đầu trận', 'Xuyên giáp'], weaknesses: ['Hết đạn thì hụt hẫng', 'Tốn nhiều mũi tên'],
    weapons: ['crossbow', 'bow'], gear: 'Nhanh nhẹn, xuyên giáp, giáp vừa',
    attrs: { str: 1, agi: 2, vit: 1 }, growth: g(0.45, 0.95, 0.5, 0, 0.3),
    passive: { name: 'Mũi thép', icon: '🔩', desc: 'Sát thương tầm xa +5%, xuyên 6 giáp.', mods: { ranged: 0.05, pen: 6 } },
    resource: {
      name: 'Băng đạn', icon: '🔋', color: '#c8d4e4', max: 6, decay: -0.4, startFull: true, gain: { kill: 1 }, per: { atkSpeed: 0.02 },
      desc: 'Bắt đầu đầy 6, tự nạp 0,4 mỗi giây, hạ quái +1. Mỗi viên còn trong băng +2% tốc độ đánh. Các chiêu nỏ tiêu đạn.',
    },
    starts: ['bolt_heavy'], skills: ['bolt_heavy', 'bolt_spread', 'bolt_reload', 'bolt_caltrops', 'bolt_empty'],
    starter: ['eq_crossbow_t1'],
    needs: { trial: { kind: 'skillKill', n: 25 } },
    art: { body: 'mail', main: '#4e5866', trim: '#c8a868', head: 'helm', back: 'quiver', shoulders: 'small' },
  },
  {
    id: 'shadow_archer', line: 'archer', stage: 2, from: ['archer'], name: 'Ám tiễn', en: 'Shadow Archer', icon: '🌑', color: '#9484d8',
    role: 'Ẩn thân, phục kích',
    desc: 'Bắn từ chỗ không ai thấy. Ẩn thân và chí mạng gom Bóng tối, rồi một mũi tên đoạt mạng.',
    lore: 'Không ai biết mặt hắn. Người biết thì không kể được nữa.',
    strengths: ['Mở trận cực mạnh', 'Dễ thoát thân'], weaknesses: ['Lộ mặt rồi thì mỏng', 'Boss không mất dấu khi mình ẩn thân'],
    weapons: ['bow', 'crossbow'], gear: 'Chí mạng, sát thương chí mạng, Nhanh nhẹn',
    attrs: { agi: 3, vit: 1 }, growth: g(0.3, 1.25, 0.4, 0, 0.25),
    passive: { name: 'Bắn sau lưng', icon: '🌑', desc: 'Sát thương chí mạng +12%, bắn từ sau lưng +10%. Ban đêm thêm +8%.', mods: { critDmg: 0.12 }, damage: [{ when: 'behind', bonus: 0.1 }, { when: 'night', bonus: 0.08 }] },
    resource: {
      name: 'Bóng tối', icon: '🌑', color: '#a898e8', max: 10, decay: 0.5, hold: 8, gain: { crit: 1, kill: 2, dodge: 1 }, per: { crit: 0.005, critDmg: 0.02 },
      desc: 'Chí mạng +1, hạ quái +2, né được đòn +1, ẩn thân cho sẵn nhiều điểm; tối đa 10. Mỗi điểm +0,5% chí mạng, +2% sát thương chí mạng. Tên đoạt hồn tiêu hết.',
    },
    starts: ['shade_veil'], skills: ['shade_veil', 'shade_arrow', 'shade_smoke', 'shade_reap', 'shade_eclipse'],
    needs: { trial: { kind: 'crit', n: 40 } },
    art: { body: 'cloth', main: '#2c2840', trim: '#8a7ad0', head: 'mask', back: 'cape', shoulders: 'none', aura: 'shadow' },
  },
  // ================================================================ stage 3
  {
    id: 'forest_warden', line: 'archer', stage: 3, from: ['ranger'], name: 'Kiểm lâm', en: 'Forest Warden', icon: '🌲', color: '#3fae5e',
    role: 'Bẫy và rễ trói',
    desc: 'Dắt quái chạy vòng qua bẫy và rễ cây của mình, rồi bắn khi chúng mắc kẹt.',
    lore: 'Biển báo ở bìa rừng ghi: cấm vào. Rễ cây lo phần còn lại.',
    strengths: ['Khống chế mạnh nhất dòng', 'Một mình giữ được cả bầy'], weaknesses: ['Cần thời gian đặt bẫy', 'Boss ít bị trói'],
    weapons: ['bow'], gear: 'Nhanh nhẹn, máu, giảm hồi chiêu',
    attrs: { agi: 2, vit: 2, end: 1 }, growth: g(0.2, 1.05, 0.65, 0, 0.5),
    passive: {
      name: 'Rừng đứng về phía mình', icon: '🌲', desc: 'Hiệu ứng gây lên quái lâu hơn 15%. Quái bị trói nhận thêm 15% sát thương, quái bị chậm thêm 8%.',
      mods: { statusDur: 0.15 }, damage: [{ when: 'targetStatus', status: 'root', bonus: 0.15 }, { when: 'targetStatus', status: 'slow', bonus: 0.08 }],
    },
    resourceMods: { gain: { skill: 2 } },
    starts: ['warden_roottrap'], skills: ['warden_roottrap', 'ancient_root'],
    upgrades: [
      { skill: 'multi_shot', extra: 1, status: { id: 'slow', dur: 3, power: 0.3 }, desc: 'Mưa tên: thêm 1 mũi tên, làm chậm 30% trong 3 giây.' },
      { skill: 'ranger_blend', cd: 0.8, desc: 'Hòa vào rừng: hồi nhanh hơn 20%.' },
    ],
    needs: { trial: { kind: 'statusKill', n: 40 } },
    art: { body: 'leather', main: '#22502e', trim: '#8ac070', head: 'antlers', back: 'cape', shoulders: 'small', aura: 'nature' },
  },
  {
    id: 'wild_hunter', line: 'archer', stage: 3, from: ['ranger'], name: 'Thợ săn hoang', en: 'Wild Hunter', icon: '🐍', color: '#a8d83a',
    role: 'Loạt tên khi chạy, độc',
    desc: 'Chạy vòng quanh con mồi và găm độc cho tới khi nó gục. Nhịp rừng càng đầy, loạt tên cuối càng ác.',
    lore: 'Cô không đuổi theo con mồi. Cô chỉ đi cạnh nó cho tới khi nó mệt.',
    strengths: ['Sát thương cao khi đang chạy', 'Độc gặm dần quái trâu'], weaknesses: ['Không khống chế được quái', 'Cần thời gian cho độc ngấm'],
    weapons: ['bow'], gear: 'Nhanh nhẹn, tốc chạy, thêm sát thương theo thời gian',
    attrs: { str: 1, agi: 3, end: 1 }, growth: g(0.3, 1.3, 0.4, 0, 0.4),
    passive: { name: 'Mũi tên rắn', icon: '🐍', desc: 'Đòn thường có 35% gây độc 4 giây (12% đòn mỗi giây). Tốc độ đánh +4%.', mods: { atkSpeed: 0.04 }, onHit: { chance: 0.35, status: 'poison', dur: 4, power: 0.12 } },
    resourceMods: { per: { atkSpeed: 0.006 } },
    starts: ['volley'], skills: ['volley', 'wild_pursuit'],
    upgrades: [
      { skill: 'ranger_skim', mult: 1.15, status: { id: 'poison', dur: 5, power: 0.2 }, desc: 'Bắn lướt: sát thương +15%, gây độc 5 giây.' },
      { skill: 'ranger_wind', cd: 0.75, desc: 'Chân gió: hồi nhanh hơn 25%.' },
    ],
    needs: { trial: { kind: 'kill', n: 60 } },
    art: { body: 'fur', main: '#4e5a1e', trim: '#d8f070', head: 'skull', back: 'quiver', shoulders: 'spikes', aura: 'poison' },
  },
  {
    id: 'sharpshooter', line: 'archer', stage: 3, from: ['marksman'], name: 'Xạ thủ tinh nhuệ', en: 'Sharpshooter', icon: '🔭', color: '#f0c05a',
    role: 'Tầm cực xa, xuyên hàng',
    desc: 'Chọn một chỗ tốt rồi bắn thủng cả hàng quái từ khoảng cách chúng còn chưa thấy mình.',
    lore: 'Lính gác nghe thấy tiếng tên. Người đứng sau anh ta không kịp nghe.',
    strengths: ['Tầm bắn xa nhất game', 'Xuyên cả hàng quái'], weaknesses: ['Trong chỗ hẹp mất lợi thế', 'Quái tới sát là khổ'],
    weapons: ['bow', 'crossbow'], gear: 'Nhanh nhẹn, xuyên giáp',
    attrs: { str: 1, agi: 3, end: 1 }, growth: g(0.4, 1.35, 0.35, 0, 0.3),
    passive: { name: 'Đường tên dài', icon: '🔭', desc: 'Bắn xa thêm 1,5 ô, xuyên 6 giáp. Quái cách từ 7 ô trở lên nhận thêm 12%.', mods: { range: 1.5, pen: 6 }, damage: [{ when: 'far', tiles: 7, bonus: 0.12 }] },
    resourceMods: { gain: { still: 0.5 } },
    starts: ['sharp_skewer'], skills: ['sharp_skewer', 'sharp_repel'],
    upgrades: [
      { skill: 'piercing_arrow', mult: 1.15, extra: 3, desc: 'Tên xuyên: sát thương +15%, xuyên thêm 3 quái.' },
      { skill: 'marksman_pin', cd: 0.8, desc: 'Ghim chân: hồi nhanh hơn 20%.' },
    ],
    needs: { trial: { kind: 'farKill', n: 60 } },
    art: { body: 'cloth', main: '#7a5a20', trim: '#ffe6a0', head: 'hat', back: 'scroll', shoulders: 'none' },
  },
  {
    id: 'deadeye', line: 'archer', stage: 3, from: ['marksman'], name: 'Mắt tử thần', en: 'Deadeye', icon: '💀', color: '#e85a6a',
    role: 'Điểm yếu, kết liễu',
    desc: 'Đánh dấu điểm yếu, bắn thẳng vào đó, rồi kết liễu con mồi đang hấp hối.',
    lore: 'Con mắt giả bằng thủy tinh không nhìn thấy gì, trừ chỗ sẽ chảy máu.',
    strengths: ['Giết boss và tinh anh rất nhanh', 'Kết liễu quái thấp máu'], weaknesses: ['Mỗi lần chỉ lo được một con', 'Phải đánh dấu trước'],
    weapons: ['crossbow', 'bow'], gear: 'Sát thương chí mạng, chí mạng, Nhanh nhẹn',
    attrs: { str: 2, agi: 3 }, growth: g(0.5, 1.35, 0.35, 0, 0.2),
    passive: { name: 'Thấy chỗ chết', icon: '💀', desc: 'Sát thương chí mạng +15%. Quái dưới 35% máu nhận thêm 15%.', mods: { critDmg: 0.15 }, damage: [{ when: 'targetLow', below: 0.35, bonus: 0.15 }] },
    resourceMods: { gain: { crit: 1 } },
    starts: ['deadeye_weakpoint'], skills: ['deadeye_weakpoint', 'deadeye_final'],
    upgrades: [
      { skill: 'hunters_mark', cd: 0.7, desc: 'Dấu thợ săn: hồi nhanh hơn 30%.' },
      { skill: 'marksman_aimed', mult: 1.15, desc: 'Phát bắn chuẩn: sát thương +15%.' },
      { skill: 'marksman_fate', cd: 0.85, desc: 'Phát bắn định mệnh: hồi nhanh hơn 15%.' },
    ],
    needs: { trial: { kind: 'elite', n: 12 } },
    art: { body: 'leather', main: '#3a1c1c', trim: '#d86060', head: 'mask', back: 'none', shoulders: 'small', aura: 'blood' },
  },
  {
    id: 'flame_archer', line: 'archer', stage: 3, from: ['elemental_archer'], name: 'Hỏa cung', en: 'Flame Archer', icon: '🔥', color: '#ff7a2a',
    role: 'Bỏng, vùng lửa từ xa',
    desc: 'Thiêu cả khu vực từ xa, chờ mọi thứ bén lửa rồi kích nổ tất cả cùng lúc.',
    lore: 'Đêm nào cô gác, làng khỏi phải thắp đuốc.',
    strengths: ['Sát thương vùng tốt nhất dòng', 'Khóa đường quái bằng lửa'], weaknesses: ['Không làm quái chậm lại', 'Kích nổ rồi thì hết bỏng'],
    weapons: ['bow'], gear: 'Nhanh nhẹn, sát thương theo thời gian, giảm hồi chiêu',
    attrs: { str: 1, agi: 2, int: 1, end: 1 }, growth: g(0.25, 1.2, 0.45, 0.15, 0.35),
    passive: { name: 'Tên bén lửa', icon: '🔥', desc: 'Sát thương theo thời gian +15%. Đòn thường có 30% làm bỏng 3 giây (12% đòn mỗi giây).', mods: { dot: 0.15 }, onHit: { chance: 0.3, status: 'burn', dur: 3, power: 0.12 } },
    resourceMods: { per: { dot: 0.02 } },
    starts: ['flame_field'], skills: ['flame_field', 'flame_ignite'],
    upgrades: [
      { skill: 'elem_fire', mult: 1.25, cd: 0.85, desc: 'Hỏa tiễn: sát thương +25%, hồi nhanh hơn 15%.' },
      { skill: 'multi_shot', status: { id: 'burn', dur: 4, power: 0.15 }, desc: 'Mưa tên: làm bỏng 4 giây.' },
    ],
    needs: { trial: { kind: 'statusKill', n: 40 } },
    art: { body: 'leather', main: '#8a2e14', trim: '#ffc060', head: 'none', back: 'quiver', shoulders: 'spikes', aura: 'fire' },
  },
  {
    id: 'frost_archer', line: 'archer', stage: 3, from: ['elemental_archer'], name: 'Băng cung', en: 'Frost Archer', icon: '❄️', color: '#9adcff',
    role: 'Chậm, đóng băng, vỡ băng',
    desc: 'Không con nào chạy tới được: làm chậm, đóng băng, rồi một mũi tên đập vỡ khối băng.',
    lore: 'Trong làng có một bức tượng sói bằng băng, chưa bao giờ tan. Không ai dám hỏi.',
    strengths: ['Giữ quái ở xa rất tốt', 'Vỡ băng cực đau'], weaknesses: ['Boss gần như không bị đóng băng', 'Sát thương vùng không cao'],
    weapons: ['bow', 'crossbow'], gear: 'Nhanh nhẹn, chí mạng, máu',
    attrs: { agi: 3, vit: 1, int: 1 }, growth: g(0.15, 1.2, 0.55, 0.15, 0.35),
    passive: {
      name: 'Đầu tên buốt giá', icon: '❄️', desc: 'Đòn thường có 35% làm chậm 25% trong 2 giây. Quái đang chậm nhận thêm 8% sát thương.',
      damage: [{ when: 'targetStatus', status: 'slow', bonus: 0.08 }], onHit: { chance: 0.35, status: 'slow', dur: 2, power: 0.25 },
    },
    resourceMods: { per: { guard: 0.02 } },
    starts: ['frost_prison'], skills: ['frost_prison', 'frost_shatter'],
    upgrades: [
      { skill: 'elem_ice', mult: 1.15, extra: 2, desc: 'Băng tiễn: sát thương +15%, xuyên thêm 2 quái.' },
      { skill: 'elem_shift', cd: 0.85, status: { id: 'freeze', dur: 1, power: 1 }, desc: 'Bước nguyên tố: đóng băng 1 giây quái bị lướt qua, hồi nhanh hơn 15%.' },
    ],
    needs: { trial: { kind: 'skillKill', n: 60 } },
    art: { body: 'fur', main: '#3a6a8a', trim: '#e6f6ff', head: 'hood', back: 'crystals', shoulders: 'small', aura: 'ice' },
  },
  {
    id: 'archer_falconer', line: 'archer', stage: 3, from: ['beast_hunter'], name: 'Ưng sĩ', en: 'Falconer', icon: '🦅', color: '#f0e4b8',
    role: 'Chim ưng, đánh từ rất xa',
    desc: 'Chim ưng bay trước đánh dấu con mồi, mình bắn từ xa. Không ai trong hai bên cần đứng gần quái.',
    lore: 'Nó từng bỏ đi ba lần. Lần nào cũng mang về một thứ còn thở.',
    strengths: ['Đánh từ ngoài tầm mọi quái', 'Chim ưng tự đánh dấu mục tiêu'], weaknesses: ['Ưng không chắn đòn thay mình', 'Ít khống chế'],
    weapons: ['bow'], gear: 'Nhanh nhẹn, chí mạng',
    attrs: { agi: 3, vit: 1, end: 1 }, growth: g(0.25, 1.3, 0.5, 0, 0.35),
    passive: { name: 'Cánh tay đỡ ưng', icon: '🦅', desc: 'Sát thương tầm xa +3%, bắn xa thêm 1 ô. Quái bị đánh dấu nhận thêm 8%.', mods: { ranged: 0.03, range: 1 }, damage: [{ when: 'targetStatus', status: 'marked', bonus: 0.08 }] },
    resourceMods: { gain: { crit: 1 } },
    starts: ['falconer_release'], skills: ['falconer_release', 'falconer_dive'],
    upgrades: [
      { skill: 'beast_pounce', mult: 1.15, cd: 0.9, desc: 'Cùng vồ mồi: sát thương +15%, hồi nhanh hơn 10%.' },
      { skill: 'apex_predator', cd: 0.85, desc: 'Kẻ săn mồi đỉnh cao: hồi nhanh hơn 15%.' },
    ],
    needs: { trial: { kind: 'farKill', n: 60 } },
    art: { body: 'leather', main: '#7a6440', trim: '#fff0c8', head: 'feather', back: 'wings', shoulders: 'small' },
  },
  {
    id: 'beast_stalker', line: 'archer', stage: 3, from: ['beast_hunter'], name: 'Kẻ rình thú', en: 'Beast Stalker', icon: '🐺', color: '#a8ac80',
    role: 'Bầy sói và bẫy',
    desc: 'Rải bẫy hàm sắt quanh hang rồi thả bầy sói dồn con mồi vào. Bầy càng đông, chủ bắn càng đau.',
    lore: 'Dấu chân sói trên tuyết có năm con. Con thứ năm đi hai chân.',
    strengths: ['Bầy sói che chắn và vây quái', 'Bẫy rất đau, đặc biệt mạnh với thú'], weaknesses: ['Bầy sói chết là yếu hẳn', 'Phải dụ quái vào bẫy'],
    weapons: ['bow', 'spear'], gear: 'Máu (sói khỏe theo chủ), Nhanh nhẹn',
    attrs: { str: 1, agi: 2, vit: 2 }, growth: g(0.4, 1.05, 0.65, 0, 0.3),
    passive: { name: 'Đầu đàn', icon: '🐺', desc: 'Bạn thú +10% máu, mỗi con còn sống cho mình +2% sát thương. Gây thêm 15% lên thú.', mods: { minionHp: 0.1 }, damage: [{ when: 'perMinion', bonus: 0.02 }, { when: 'beast', bonus: 0.15 }] },
    resourceMods: { gain: { kill: 1 } },
    starts: ['stalker_pack'], skills: ['stalker_pack', 'stalker_jaws'],
    upgrades: [
      { skill: 'snare_trap', cd: 0.75, radius: 1.2, desc: 'Bẫy thú: hồi nhanh hơn 25%, rộng thêm 20%.' },
      { skill: 'poison_arrow', mult: 1.2, desc: 'Tên tẩm độc: sát thương +20%.' },
    ],
    needs: { trial: { kind: 'minionKill', n: 25 } },
    art: { body: 'fur', main: '#4a4a3a', trim: '#b8b090', head: 'skull', back: 'cape', shoulders: 'big', aura: 'nature' },
  },
  {
    id: 'siege_hunter', line: 'archer', stage: 3, from: ['crossbowman', 'engineer'], name: 'Thợ công thành', en: 'Siege Hunter', icon: '🧨', color: '#d8683a',
    role: 'Tên nổ, choáng, săn boss',
    desc: 'Mang cỗ nỏ to nhất có thể vác nổi. Bắn ít thôi, nhưng mỗi phát là một vụ nổ.',
    lore: 'Cánh cổng dày hai gang tay. Bà gõ cửa đúng một lần.',
    strengths: ['Rất mạnh với boss', 'Vừa nổ vùng vừa choáng'], weaknesses: ['Mỗi chiêu ngốn nhiều đạn', 'Chậm chạp'],
    weapons: ['crossbow'], gear: 'Sức mạnh, xuyên giáp, máu',
    attrs: { str: 2, agi: 1, vit: 2 }, growth: g(0.6, 0.95, 0.55, 0, 0.3),
    passive: { name: 'Phá thành', icon: '🧨', desc: 'Gây thêm 15% sát thương lên boss. Sát thương kỹ năng +8%, chạy chậm hơn 3%.', mods: { skillDmg: 0.08, move: -0.03 }, damage: [{ when: 'boss', bonus: 0.15 }] },
    resourceMods: { max: 2 },
    starts: ['explosive_arrow'], skills: ['explosive_arrow', 'siege_ballista'],
    upgrades: [
      { skill: 'bolt_heavy', mult: 1.25, desc: 'Phát nỏ nặng: sát thương +25%.' },
      { skill: 'bolt_caltrops', radius: 1.25, desc: 'Chông sắt: rộng thêm 25%.' },
    ],
    needs: { trial: { kind: 'boss', n: 3 } },
    art: { body: 'plate', main: '#5e3a2c', trim: '#f0a060', head: 'fullhelm', back: 'none', shoulders: 'big', aura: 'earth' },
  },
  {
    id: 'rapid_shooter', line: 'archer', stage: 3, from: ['crossbowman', 'engineer'], name: 'Liên xạ', en: 'Rapid Shooter', icon: '💨', color: '#4ad0e8',
    role: 'Nhiều phát, nạp nhanh',
    desc: 'Băng to hơn, tay nhanh hơn: bắn trúng là đạn quay lại băng, nên cứ thế mà xả.',
    lore: 'Người ta đếm được mười hai tiếng lách cách. Mười hai cái bóng ngã xuống.',
    strengths: ['Bắn gần như không ngừng', 'Dọn bầy tốt'], weaknesses: ['Từng phát yếu, giáp dày là khó', 'Ngốn mũi tên khủng khiếp'],
    weapons: ['crossbow', 'bow'], gear: 'Nhanh nhẹn, chí mạng, thể lực',
    attrs: { agi: 4, end: 1 }, growth: g(0.2, 1.4, 0.4, 0, 0.4),
    passive: { name: 'Tay nhanh hơn mắt', icon: '💨', desc: 'Tốc độ đánh +10%.', mods: { atkSpeed: 0.1 } },
    resourceMods: { max: 3, gain: { hit: 0.3 } },
    starts: ['rapid_burst'], skills: ['rapid_burst', 'rapid_suppress'],
    upgrades: [
      { skill: 'bolt_reload', cd: 0.7, desc: 'Nạp nhanh: hồi nhanh hơn 30%.' },
      { skill: 'bolt_spread', extra: 2, desc: 'Bắn chùm: thêm 2 mũi tên.' },
    ],
    needs: { trial: { kind: 'kill', n: 60 } },
    art: { body: 'cloth', main: '#2a5a70', trim: '#a0f0ff', head: 'circlet', back: 'quiver', shoulders: 'none', aura: 'lightning' },
  },
  {
    id: 'phantom_hunter', line: 'archer', stage: 3, from: ['shadow_archer'], name: 'Thợ săn ma', en: 'Phantom Hunter', icon: '👻', color: '#c8b8f8',
    role: 'Ẩn thân dài, tên nguyền',
    desc: 'Gieo lời nguyền rồi tan biến. Con mồi gục mà chẳng biết ai đã bắn.',
    lore: 'Hắn chết từ mùa đông năm ngoái. Mũi tên của hắn thì chưa nhận được tin.',
    strengths: ['Ẩn thân lâu nhất game', 'Lời nguyền tự lan'], weaknesses: ['Sát thương tức thời thấp', 'Đánh dồn dập thì phí ẩn thân'],
    weapons: ['bow', 'crossbow'], gear: 'Nhanh nhẹn, sát thương theo thời gian, giảm hồi chiêu',
    attrs: { agi: 3, vit: 1, int: 1 }, growth: g(0.2, 1.3, 0.45, 0.15, 0.3),
    passive: { name: 'Bị ám', icon: '👻', desc: 'Sát thương theo thời gian +15%. Quái bị nguyền rủa nhận thêm 10% sát thương.', mods: { dot: 0.15 }, damage: [{ when: 'targetStatus', status: 'curse', bonus: 0.1 }] },
    resourceMods: { gain: { statusTick: 0.25 } },
    starts: ['phantom_hex'], skills: ['phantom_hex', 'phantom_haunt'],
    upgrades: [
      { skill: 'shade_arrow', mult: 1.1, status: { id: 'curse', dur: 5, power: 0.2 }, desc: 'Ám tiễn: sát thương +10%, nguyền rủa 5 giây.' },
      { skill: 'shade_eclipse', radius: 1.15, status: { id: 'curse', dur: 6, power: 0.25 }, desc: 'Nhật thực: rộng thêm 15%, nguyền rủa 6 giây.' },
    ],
    needs: { trial: { kind: 'statusKill', n: 40 } },
    art: { body: 'robe', main: '#443a66', trim: '#d8d0ff', head: 'hood', back: 'bones', shoulders: 'none', aura: 'spirit' },
  },
  {
    id: 'night_ranger', line: 'archer', stage: 3, from: ['shadow_archer', 'assassin'], name: 'Dạ hành', en: 'Night Ranger', icon: '🦇', color: '#6a8af0',
    role: 'Đêm tối, né, chí mạng',
    desc: 'Khi trời tối, vai con mồi và thợ săn đổi chỗ. Lướt qua đòn quái, trả lại bằng chí mạng.',
    lore: 'Cô ngủ ban ngày và thức cùng xác sống. Chúng bắt đầu sợ đêm.',
    strengths: ['Mạnh hẳn lên vào ban đêm', 'Né giỏi, chí mạng nhiều'], weaknesses: ['Ban ngày mất một phần sức', 'Mỏng'],
    weapons: ['bow'], gear: 'Chí mạng, Nhanh nhẹn, tốc chạy',
    attrs: { agi: 4, end: 1 }, growth: g(0.3, 1.4, 0.35, 0, 0.35),
    passive: { name: 'Con của đêm', icon: '🦇', desc: 'Chí mạng +4%, chạy nhanh +4%. Ban đêm gây thêm 20% sát thương.', mods: { crit: 0.04, move: 0.04 }, damage: [{ when: 'night', bonus: 0.2 }] },
    resourceMods: { gain: { dodge: 2 } },
    starts: ['nightranger_step'], skills: ['nightranger_step', 'nightranger_stars'],
    upgrades: [
      { skill: 'shade_reap', mult: 1.2, desc: 'Tên đoạt hồn: sát thương +20%.' },
      { skill: 'shade_smoke', cd: 0.8, desc: 'Màn khói: hồi nhanh hơn 20%.' },
    ],
    needs: { trial: { kind: 'nightKill', n: 60 } },
    art: { body: 'leather', main: '#1e2a52', trim: '#90b0ff', head: 'horns', back: 'wings', shoulders: 'none', aura: 'star' },
  },
];

const skills: SkillSpec[] = [
  // ---------------------------------------------------------------- archer
  {
    id: 'piercing_arrow', tree: 'archer', name: 'Tên xuyên', icon: '➶', tier: 'F', kind: 'active', unlockLevel: 5, needs: 'bow', target: 'direction', range: 10,
    desc: 'Mũi tên ×1,6 bay thẳng 10 ô, xuyên 3 quái, mỗi con sau nhận ít hơn 25%.',
    cooldown: 9, stamina: 3, mult: 1.6, ammo: 1, pierce: [3, 4, 5], pierceFalloff: 0.75, fx: 'arrow',
  },
  {
    id: 'evasive_roll', tree: 'archer', name: 'Lộn tránh', icon: '💨', tier: 'E', kind: 'utility', unlockLevel: 5, needs: null, target: 'dash', dmgType: 'ranged',
    desc: 'Lộn 3 ô về phía con trỏ. Trong 0,5 giây mọi đòn quái đều trượt.',
    cooldown: 10, stamina: 3, dash: 3, selfStatus: { id: 'evade', dur: 0.5, power: 1 }, castMs: 300, fx: 'wind',
  },
  {
    id: 'multi_shot', tree: 'archer', name: 'Mưa tên', icon: '🌧️', tier: 'E', kind: 'active', unlockLevel: 5, needs: 'bow', target: 'direction', range: 8,
    desc: 'Bắn 3 mũi tên tỏa hình quạt, mỗi mũi ×0,9. Tốn 3 mũi tên.',
    cooldown: 11, stamina: 4, mult: [0.9, 0.95, 1], ammo: [3, 4, 5], arrows: [3, 4, 5], spreadDeg: 40, fx: 'arrow',
  },
  {
    id: 'archer_power', tree: 'archer', name: 'Bắn nạp lực', icon: '💪', tier: 'D', kind: 'active', unlockLevel: 5, needs: 'bow', target: 'self',
    desc: 'Kéo căng dây: phát bắn thường kế tiếp trong 6 giây mạnh ×2,4.',
    cooldown: 7, stamina: 2, empower: { mult: 2.4 }, castMs: 200, fx: 'arrow',
  },
  // ---------------------------------------------------------------- ranger
  {
    id: 'ranger_skim', tree: 'ranger', name: 'Bắn lướt', icon: '🍃', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'bow', target: 'enemy', range: 8,
    desc: 'Phát bắn gọn ×1,9 không cần dừng chân, hồi rất nhanh. Nhận 2 Nhịp rừng.',
    cooldown: 6, stamina: 2, mult: 1.9, ammo: 1, gain: 2, castMs: 150, fx: 'arrow',
  },
  {
    id: 'ranger_wind', tree: 'ranger', name: 'Chân gió', icon: '👟', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Chạy và bắn nhanh hơn 20% trong 5 giây. Nhận 4 Nhịp rừng.',
    cooldown: 18, stamina: 3, gain: 4, selfStatus: { id: 'haste', dur: 5, power: 0.2 }, castMs: 200, fx: 'wind',
  },
  {
    id: 'ranger_eight', tree: 'ranger', name: 'Tên tám hướng', icon: '✴️', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'bow', target: 'direction', range: 6,
    desc: 'Xoay người bắn 8 mũi tên ra mọi phía, mỗi mũi ×1,3 và đẩy lùi quái 1 ô. Tốn 4 mũi tên.',
    cooldown: 12, stamina: 4, mult: 1.3, ammo: 4, arrows: 8, spreadDeg: 315, push: 1, fx: 'wind',
  },
  {
    id: 'ranger_blend', tree: 'ranger', name: 'Hòa vào rừng', icon: '🌳', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Tiêu 6 Nhịp rừng: hồi 12% máu và mọi đòn quái đều trượt trong 1,2 giây.',
    cooldown: 18, stamina: 4, heal: 0.12, spend: { points: 6 }, selfStatus: { id: 'evade', dur: 1.2, power: 1 }, castMs: 200, fx: 'nature',
  },
  {
    id: 'ranger_gale', tree: 'ranger', name: 'Bão rừng', icon: '🌪️', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'bow', target: 'around',
    desc: 'Tuyệt kỹ: vừa chạy vừa xả tên trong 5 giây, mỗi 0,5 giây bắn ×0,42 mọi quái trong 4 ô quanh mình. Tốn 8 mũi tên.',
    cooldown: 60, stamina: 8, mult: 0.42, ammo: 8, radius: 4, zone: { dur: 5, every: 0.5, follow: true }, fx: 'wind',
  },
  // ---------------------------------------------------------------- marksman
  {
    id: 'marksman_aimed', tree: 'marksman', name: 'Phát bắn chuẩn', icon: '🎯', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'bow', target: 'enemy', range: 11,
    desc: 'Tiêu hết Ngắm, bắn ×1,8 vào một con quái cách tới 11 ô, mỗi điểm thêm 14% (5 điểm: ×3,1).',
    cooldown: 8, stamina: 3, mult: 1.8, ammo: 1, spend: { points: 'all', perPoint: 0.14 }, castMs: 500, fx: 'arrow',
  },
  {
    id: 'hunters_mark', tree: 'marksman', name: 'Dấu thợ săn', icon: '📍', tier: 'D', kind: 'utility', unlockLevel: 17, needs: null, target: 'enemy', range: 11, dmgType: 'ranged',
    desc: 'Đánh dấu một con quái 8 giây: cả đội gây thêm 15% sát thương lên nó.',
    cooldown: 16, stamina: 2, status: { id: 'marked', dur: 8, power: 0.15 }, castMs: 250, fx: 'arrow',
  },
  {
    id: 'marksman_pin', tree: 'marksman', name: 'Ghim chân', icon: '📌', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'bow', target: 'enemy', range: 10,
    desc: 'Ghim chân một con quái xuống đất: ×1,6 và trói 2 giây.',
    cooldown: 15, stamina: 3, mult: 1.6, ammo: 1, status: { id: 'root', dur: 2, power: 1 }, fx: 'arrow',
  },
  {
    id: 'marksman_breath', tree: 'marksman', name: 'Nín thở', icon: '🤫', tier: 'C', kind: 'utility', unlockLevel: 24, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Nhận ngay 5 Ngắm và +20% chí mạng trong 6 giây.',
    cooldown: 24, stamina: 3, gain: 5, selfStatus: { id: 'focus', dur: 6, power: 0.2 }, castMs: 200, fx: 'steel',
  },
  {
    id: 'marksman_fate', tree: 'marksman', name: 'Phát bắn định mệnh', icon: '☄️', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'bow', target: 'enemy', range: 13,
    desc: 'Tuyệt kỹ: nhắm gần một giây rồi bắn ×6 vào một con quái cách tới 13 ô, bỏ qua giáp. Tốn 3 mũi tên.',
    cooldown: 60, stamina: 8, mult: 6, ammo: 3, ignoreArmor: true, castMs: 900, fx: 'star',
  },
  // ---------------------------------------------------------------- elemental archer
  {
    id: 'elem_fire', tree: 'elemental_archer', name: 'Hỏa tiễn', icon: '🔥', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Mũi tên lửa ×1,5 vào một con quái, làm bỏng 4 giây (25% đòn mỗi giây).',
    cooldown: 8, stamina: 3, mult: 1.5, ammo: 1, status: { id: 'burn', dur: 4, power: 0.25 }, fx: 'fire',
  },
  {
    id: 'elem_ice', tree: 'elemental_archer', name: 'Băng tiễn', icon: '❄️', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'bow', target: 'direction', range: 8,
    desc: 'Mũi tên băng ×1,4 bay thẳng 8 ô, xuyên 3 quái và làm chậm 40% trong 3 giây.',
    cooldown: 10, stamina: 3, mult: 1.4, ammo: 1, pierce: 3, pierceFalloff: 0.9, status: { id: 'slow', dur: 3, power: 0.4 }, fx: 'ice',
  },
  {
    id: 'elem_bolt', tree: 'elemental_archer', name: 'Lôi tiễn', icon: '⚡', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Mũi tên sét ×1,6 vào một con quái, rồi nhảy sang 3 con nữa trong 4 ô, mỗi lần nhảy còn 80%.',
    cooldown: 11, stamina: 4, mult: 1.6, ammo: 1, chain: { n: 3, range: 4, falloff: 0.8 }, fx: 'lightning',
  },
  {
    id: 'elem_shift', tree: 'elemental_archer', name: 'Bước nguyên tố', icon: '🌀', tier: 'C', kind: 'active', unlockLevel: 24, needs: null, target: 'dash', dmgType: 'ranged',
    desc: 'Hóa thành luồng nguyên tố lao 4 ô, gây ×0,9 mọi quái trên đường; đòn quái trượt trong 0,6 giây. Nhận thêm 1 Nguyên tố.',
    cooldown: 13, stamina: 4, mult: 0.9, dash: 4, gain: 1, selfStatus: { id: 'evade', dur: 0.6, power: 1 }, fx: 'lightning',
  },
  {
    id: 'elem_trinity', tree: 'elemental_archer', name: 'Tam nguyên tiễn', icon: '🌈', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'bow', target: 'point', range: 9,
    desc: 'Tuyệt kỹ: lửa, băng, sét lần lượt giáng xuống vùng 3 ô ở chỗ ngắm, 3 đợt ×1,05 (tổng ×3,2), làm bỏng 4 giây. Tốn 5 mũi tên.',
    cooldown: 60, stamina: 8, mult: 1.05, hits: 3, gap: 0.4, ammo: 5, radius: 3, status: { id: 'burn', dur: 4, power: 0.2 }, fx: 'arcane',
  },
  // ---------------------------------------------------------------- beast hunter
  {
    id: 'beast_call', tree: 'beast_hunter', name: 'Gọi chó săn', icon: '🐕', tier: 'E', kind: 'active', unlockLevel: 15, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Gọi 1 con chó săn theo mình cho tới khi nó gục. Nó lao vào cắn và giữ chân quái giúp mình.',
    cooldown: 30, stamina: 4, summon: { unit: 'archer_hound', count: 1, sec: 0 }, fx: 'nature',
  },
  {
    id: 'poison_arrow', tree: 'beast_hunter', name: 'Tên tẩm độc', icon: '🐍', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Mũi tên ×1,3 vào một con quái, gây độc 5 giây (25% đòn mỗi giây).',
    cooldown: 8, stamina: 3, mult: 1.3, ammo: 1, status: { id: 'poison', dur: 5, power: 0.25 }, fx: 'poison',
  },
  {
    id: 'beast_pounce', tree: 'beast_hunter', name: 'Cùng vồ mồi', icon: '🐾', tier: 'D', kind: 'active', unlockLevel: 20, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Huýt sáo: mọi bạn thú lao vào một con quái, mình bắn ×1,6 và tiêu hết Bản năng, mỗi điểm thêm 7% (10 điểm: ×2,7).',
    cooldown: 9, stamina: 3, mult: 1.6, ammo: 1, spend: { points: 'all', perPoint: 0.07 }, minion: 'mark', fx: 'nature',
  },
  {
    id: 'snare_trap', tree: 'beast_hunter', name: 'Bẫy thú', icon: '🕸️', tier: 'C', kind: 'active', unlockLevel: 24, needs: null, target: 'point', range: 6, dmgType: 'ranged',
    desc: 'Đặt bẫy ở chỗ ngắm, chờ tối đa 30 giây (nhiều nhất 2 bẫy). Quái giẫm vào: mọi con trong 1,5 ô chịu ×1 và bị trói 2,5 giây.',
    cooldown: 14, stamina: 4, mult: 1, radius: 1.5, trap: { sec: 30, max: 2 }, status: { id: 'root', dur: 2.5, power: 1 }, fx: 'nature',
  },
  {
    id: 'apex_predator', tree: 'beast_hunter', name: 'Kẻ săn mồi đỉnh cao', icon: '🦁', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'bow', target: 'enemy', range: 10,
    desc: 'Tuyệt kỹ: bắn ×5 vào một con quái, đánh dấu nó 10 giây (cả đội gây thêm 20%) và mọi bạn thú xông vào. Tốn 3 mũi tên.',
    cooldown: 60, stamina: 7, mult: 5, ammo: 3, minion: 'mark', status: { id: 'marked', dur: 10, power: 0.2 }, fx: 'nature',
  },
  // ---------------------------------------------------------------- crossbowman
  {
    id: 'bolt_heavy', tree: 'crossbowman', name: 'Phát nỏ nặng', icon: '🔩', tier: 'E', kind: 'active', unlockLevel: 15, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Tiêu 2 đạn, bắn ×2,2 vào một con quái và đẩy lùi nó 1,5 ô.',
    cooldown: 7, stamina: 3, mult: 2.2, ammo: 1, push: 1.5, spend: { points: 2 }, fx: 'steel',
  },
  {
    id: 'bolt_spread', tree: 'crossbowman', name: 'Bắn chùm', icon: '🎇', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'bow', target: 'direction', range: 6,
    desc: 'Tiêu 3 đạn, bắn 5 mũi tên tỏa rộng trong tầm 6 ô, mỗi mũi ×0,65; càng gần càng trúng nhiều. Tốn 5 mũi tên.',
    cooldown: 10, stamina: 4, mult: 0.65, ammo: 5, arrows: 5, spreadDeg: 45, spend: { points: 3 }, fx: 'steel',
  },
  {
    id: 'bolt_reload', tree: 'crossbowman', name: 'Nạp nhanh', icon: '🔋', tier: 'D', kind: 'utility', unlockLevel: 20, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Nạp ngay 5 đạn, chạy và bắn nhanh hơn 12% trong 4 giây.',
    cooldown: 20, stamina: 2, gain: 5, selfStatus: { id: 'haste', dur: 4, power: 0.12 }, castMs: 400, fx: 'steel',
  },
  {
    id: 'bolt_caltrops', tree: 'crossbowman', name: 'Chông sắt', icon: '📌', tier: 'C', kind: 'active', unlockLevel: 24, needs: null, target: 'point', range: 6, dmgType: 'ranged',
    desc: 'Rải chông ở chỗ ngắm trong 6 giây: quái trong 1,8 ô chịu ×0,3 mỗi giây và chậm 45%.',
    cooldown: 14, stamina: 4, mult: 0.3, radius: 1.8, zone: { dur: 6, every: 1 }, status: { id: 'slow', dur: 1.5, power: 0.45 }, fx: 'steel',
  },
  {
    id: 'bolt_empty', tree: 'crossbowman', name: 'Xả cả băng', icon: '💥', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'bow', target: 'direction', range: 9,
    desc: 'Tuyệt kỹ: xả sạch băng, 8 loạt ×0,28 về một hướng, xuyên 4 quái; mỗi viên trong băng thêm 10% (6 viên: tổng ×3,6). Tốn 8 mũi tên.',
    cooldown: 60, stamina: 8, mult: 0.28, hits: 8, gap: 0.12, ammo: 8, pierce: 4, pierceFalloff: 1, spend: { points: 'all', perPoint: 0.1 }, fx: 'steel',
  },
  // ---------------------------------------------------------------- shadow archer
  {
    id: 'shade_veil', tree: 'shadow_archer', name: 'Phủ bóng', icon: '👤', tier: 'E', kind: 'utility', unlockLevel: 15, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Ẩn thân 4 giây, quái thường mất dấu mình (boss thì không). Đòn phá ẩn thân mạnh hơn 60%. Nhận 4 Bóng tối.',
    cooldown: 18, stamina: 3, gain: 4, selfStatus: { id: 'stealth', dur: 4, power: 0.6 }, castMs: 200, fx: 'shadow',
  },
  {
    id: 'shade_arrow', tree: 'shadow_archer', name: 'Ám tiễn', icon: '🌑', tier: 'D', kind: 'active', unlockLevel: 17, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Mũi tên bóng tối ×2,2 vào một con quái, bỏ qua giáp. Nhận 1 Bóng tối.',
    cooldown: 8, stamina: 3, mult: 2.2, ammo: 1, ignoreArmor: true, gain: 1, fx: 'shadow',
  },
  {
    id: 'shade_smoke', tree: 'shadow_archer', name: 'Màn khói', icon: '🌫️', tier: 'D', kind: 'utility', unlockLevel: 20, needs: null, target: 'around', dmgType: 'ranged',
    desc: 'Ném khói dưới chân: quái trong 3 ô chậm 40% trong 3 giây, đòn của chúng trượt mình trong 1 giây.',
    cooldown: 16, stamina: 3, radius: 3, status: { id: 'slow', dur: 3, power: 0.4 }, selfStatus: { id: 'evade', dur: 1, power: 1 }, castMs: 200, fx: 'shadow',
  },
  {
    id: 'shade_reap', tree: 'shadow_archer', name: 'Tên đoạt hồn', icon: '💜', tier: 'C', kind: 'active', unlockLevel: 24, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Tiêu hết Bóng tối, bắn ×1,7 vào một con quái, mỗi điểm thêm 7% (10 điểm: ×2,9), hút lại 12% sát thương thành máu.',
    cooldown: 10, stamina: 4, mult: 1.7, ammo: 1, leech: 0.12, spend: { points: 'all', perPoint: 0.07 }, fx: 'shadow',
  },
  {
    id: 'shade_eclipse', tree: 'shadow_archer', name: 'Nhật thực', icon: '🌚', tier: 'B', kind: 'ultimate', unlockLevel: 28, needs: 'bow', target: 'point', range: 9,
    desc: 'Tuyệt kỹ: bóng tối sập xuống vùng 3 ô ở chỗ ngắm, ×2,8 và quái đánh yếu đi 30% trong 6 giây; mình ẩn thân 3 giây. Tốn 5 mũi tên.',
    cooldown: 60, stamina: 8, mult: 2.8, ammo: 5, radius: 3, status: { id: 'weaken', dur: 6, power: 0.3 }, selfStatus: { id: 'stealth', dur: 3, power: 0.5 }, fx: 'shadow',
  },
  // ---------------------------------------------------------------- forest warden
  {
    id: 'warden_roottrap', tree: 'forest_warden', name: 'Bẫy rễ', icon: '🌱', tier: 'B', kind: 'active', unlockLevel: 30, needs: null, target: 'point', range: 7, dmgType: 'ranged',
    desc: 'Chôn hạt rễ ở chỗ ngắm, chờ tối đa 40 giây (nhiều nhất 3 bẫy). Quái giẫm vào: mọi con trong 2 ô chịu ×1,3 và bị trói 2,5 giây.',
    cooldown: 14, stamina: 4, mult: 1.3, radius: 2, trap: { sec: 40, max: 3 }, status: { id: 'root', dur: 2.5, power: 1 }, fx: 'nature',
  },
  {
    id: 'ancient_root', tree: 'forest_warden', name: 'Rễ cổ thụ', icon: '🌲', tier: 'A', kind: 'active', unlockLevel: 38, needs: null, target: 'point', range: 8, dmgType: 'ranged',
    desc: 'Rễ cổ thụ trồi lên trong 5 giây: mỗi giây ×0,45 trong 2,6 ô, kéo quái vào giữa và làm chậm 50%.',
    cooldown: 15, stamina: 5, mult: 0.45, radius: 2.6, push: -1, zone: { dur: 5, every: 1 }, status: { id: 'slow', dur: 1.5, power: 0.5 }, fx: 'nature',
  },
  // ---------------------------------------------------------------- wild hunter
  {
    id: 'volley', tree: 'wild_hunter', name: 'Loạt tên', icon: '🏹', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'direction', range: 8,
    desc: 'Quạt 6 mũi tên độc, mỗi mũi ×0,7, gây độc 4 giây; quái đứng gần có thể trúng nhiều mũi. Tốn 6 mũi tên.',
    cooldown: 13, stamina: 4, mult: 0.7, ammo: 6, arrows: 6, spreadDeg: 50, status: { id: 'poison', dur: 4, power: 0.35 }, castMs: 200, fx: 'poison',
  },
  {
    id: 'wild_pursuit', tree: 'wild_hunter', name: 'Săn đuổi', icon: '🐆', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'enemy', range: 8,
    desc: 'Tiêu hết Nhịp rừng, găm 5 mũi ×0,42 vào một con quái, mỗi điểm thêm 6% (10 điểm: tổng ×3,4). Quái trúng độc chịu thêm ×1,25. Tốn 3 mũi tên.',
    cooldown: 10, stamina: 4, mult: 0.42, hits: 5, gap: 0.12, ammo: 3, spend: { points: 'all', perPoint: 0.06 }, versus: { status: 'poison', mult: 1.25 }, castMs: 200, fx: 'poison',
  },
  // ---------------------------------------------------------------- sharpshooter
  {
    id: 'sharp_skewer', tree: 'sharpshooter', name: 'Xiên hàng', icon: '🍢', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'direction', range: 14,
    desc: 'Tiêu hết Ngắm, mũi tên ×1,5 bay 14 ô xuyên 10 quái không giảm sức, mỗi điểm thêm 12% (5 điểm: ×2,4). Tốn 2 mũi tên.',
    cooldown: 12, stamina: 4, mult: 1.5, ammo: 2, pierce: 10, pierceFalloff: 1, spend: { points: 'all', perPoint: 0.12 }, castMs: 550, fx: 'arrow',
  },
  {
    id: 'sharp_repel', tree: 'sharpshooter', name: 'Giữ khoảng cách', icon: '✋', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'direction', range: 5,
    desc: 'Bắn chặn 5 mũi về phía trước, mỗi mũi ×0,7 và hất quái ra xa 4 ô. Nhận 3 Ngắm để bắn tiếp ngay. Tốn 3 mũi tên.',
    cooldown: 13, stamina: 4, mult: 0.7, ammo: 3, arrows: 5, spreadDeg: 80, push: 4, gain: 3, castMs: 250, fx: 'wind',
  },
  // ---------------------------------------------------------------- deadeye
  {
    id: 'deadeye_weakpoint', tree: 'deadeye', name: 'Điểm yếu', icon: '👁️', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'enemy', range: 11,
    desc: 'Bắn ×2,1 vào một con quái. Nếu nó đang bị đánh dấu thì ×1,6 nữa, nhưng dấu biến mất.',
    cooldown: 8, stamina: 3, mult: 2.1, ammo: 1, versus: { status: 'marked', mult: 1.6, consume: true }, fx: 'blood',
  },
  {
    id: 'deadeye_final', tree: 'deadeye', name: 'Tên kết liễu', icon: '💀', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'enemy', range: 11,
    desc: 'Bắn ×2,4 vào một con quái; nếu nó còn dưới 35% máu thì sát thương gấp đôi. Nhận 3 Ngắm. Tốn 2 mũi tên.',
    cooldown: 13, stamina: 4, mult: 2.4, ammo: 2, executeBelow: 0.35, executeMult: 2, gain: 3, castMs: 450, fx: 'shadow',
  },
  // ---------------------------------------------------------------- flame archer
  {
    id: 'flame_field', tree: 'flame_archer', name: 'Cánh đồng lửa', icon: '🌋', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'point', range: 9,
    desc: 'Bắn cháy vùng 2,3 ô ở chỗ ngắm trong 6 giây: mỗi giây ×0,35 và làm bỏng 3 giây. Tốn 3 mũi tên.',
    cooldown: 13, stamina: 5, mult: 0.35, ammo: 3, radius: 2.3, zone: { dur: 6, every: 1 }, status: { id: 'burn', dur: 3, power: 0.2 }, fx: 'fire',
  },
  {
    id: 'flame_ignite', tree: 'flame_archer', name: 'Kích hỏa', icon: '💥', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'point', range: 9,
    desc: 'Nổ vùng 2,6 ô ở chỗ ngắm: ×1,5. Quái đang bỏng chịu ×1,7 nữa và tắt lửa. Tốn 2 mũi tên.',
    cooldown: 11, stamina: 4, mult: 1.5, ammo: 2, radius: 2.6, versus: { status: 'burn', mult: 1.7, consume: true }, castMs: 400, fx: 'fire',
  },
  // ---------------------------------------------------------------- frost archer
  {
    id: 'frost_prison', tree: 'frost_archer', name: 'Ngục băng', icon: '🧊', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'point', range: 9,
    desc: 'Mũi tên nổ băng ở chỗ ngắm: ×0,5 và đóng băng 2 giây mọi quái trong 2 ô. Cú đánh mạnh đầu tiên phá băng và đau hơn 30%. Tốn 2 mũi tên.',
    cooldown: 16, stamina: 4, mult: 0.5, ammo: 2, radius: 2, status: { id: 'freeze', dur: 2, power: 1 }, fx: 'ice',
  },
  {
    id: 'frost_shatter', tree: 'frost_archer', name: 'Vỡ băng', icon: '💎', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Bắn ×2,3 vào một con quái; nếu nó đang đóng băng thì ×1,6 nữa. Mảnh băng văng sang 3 con trong 3 ô, mỗi lần còn 60%.',
    cooldown: 9, stamina: 3, mult: 2.3, ammo: 1, versus: { status: 'freeze', mult: 1.6, consume: true }, chain: { n: 3, range: 3, falloff: 0.6 }, fx: 'ice',
  },
  // ---------------------------------------------------------------- falconer
  {
    id: 'falconer_release', tree: 'archer_falconer', name: 'Thả ưng', icon: '🦅', tier: 'B', kind: 'active', unlockLevel: 30, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Thả 1 con chim ưng bay theo mình cho tới khi nó gục. Quái đánh gần không với tới nó; mục tiêu nó mổ bị đánh dấu 3 giây, cả đội gây thêm 10%.',
    cooldown: 30, stamina: 4, summon: { unit: 'archer_falcon', count: 1, sec: 0 }, fx: 'wind',
  },
  {
    id: 'falconer_dive', tree: 'archer_falconer', name: 'Ưng bổ nhào', icon: '🌠', tier: 'A', kind: 'active', unlockLevel: 38, needs: null, target: 'point', range: 12, dmgType: 'ranged',
    desc: 'Tiêu hết Bản năng, ra hiệu cho đàn ưng bổ xuống chỗ ngắm cách tới 12 ô: ×1,5 trong 1,8 ô, mỗi điểm thêm 7% (10 điểm: ×2,6), gây chảy máu 4 giây.',
    cooldown: 12, stamina: 4, mult: 1.5, radius: 1.8, spend: { points: 'all', perPoint: 0.07 }, status: { id: 'bleed', dur: 4, power: 0.15 }, fx: 'wind',
  },
  // ---------------------------------------------------------------- beast stalker
  {
    id: 'stalker_pack', tree: 'beast_stalker', name: 'Tiếng hú', icon: '🐺', tier: 'B', kind: 'active', unlockLevel: 30, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Hú gọi 2 con sói đi cùng cho tới khi chúng gục. Mỗi cú cắn có 30% gây chảy máu.',
    cooldown: 30, stamina: 4, summon: { unit: 'archer_wolf', count: 2, sec: 0 }, fx: 'nature',
  },
  {
    id: 'stalker_jaws', tree: 'beast_stalker', name: 'Bẫy hàm sắt', icon: '🦷', tier: 'A', kind: 'active', unlockLevel: 38, needs: null, target: 'point', range: 6, dmgType: 'ranged',
    desc: 'Đặt bẫy hàm sắt, chờ tối đa 45 giây (nhiều nhất 3 bẫy). Quái giẫm vào chịu ×2,7, chảy máu nặng 6 giây (35% đòn mỗi giây).',
    cooldown: 12, stamina: 4, mult: 2.7, radius: 0.9, trap: { sec: 45, max: 3 }, status: { id: 'bleed', dur: 6, power: 0.35 }, fx: 'steel',
  },
  // ---------------------------------------------------------------- siege hunter
  {
    id: 'explosive_arrow', tree: 'siege_hunter', name: 'Tên nổ', icon: '🧨', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'point', range: 9,
    desc: 'Tiêu 3 đạn: mũi tên nổ tung ở chỗ ngắm, ×1,9 trong 2,2 ô, hất quái ra 1 ô và làm bỏng 3 giây. Tốn 3 mũi tên.',
    cooldown: 11, stamina: 5, mult: 1.9, ammo: 3, radius: 2.2, push: 1, spend: { points: 3 }, status: { id: 'burn', dur: 3, power: 0.15 }, castMs: 450, fx: 'fire',
  },
  {
    id: 'siege_ballista', tree: 'siege_hunter', name: 'Nỏ phá thành', icon: '🏰', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'enemy', range: 11,
    desc: 'Tiêu 5 đạn, bắn cây lao ×2,2 vào một con quái: bỏ qua giáp, choáng 1,5 giây, lên boss ×1,5. Tốn 3 mũi tên.',
    cooldown: 16, stamina: 5, mult: 2.2, ammo: 3, ignoreArmor: true, bossMult: 1.5, spend: { points: 5 }, status: { id: 'stun', dur: 1.5, power: 1 }, castMs: 700, fx: 'earth',
  },
  // ---------------------------------------------------------------- rapid shooter
  {
    id: 'rapid_burst', tree: 'rapid_shooter', name: 'Nã liên hồi', icon: '🎆', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Tiêu 3 đạn, nã 6 phát ×0,48 vào một con quái. Tốn 3 mũi tên.',
    cooldown: 7, stamina: 3, mult: 0.48, hits: 6, gap: 0.08, ammo: 3, spend: { points: 3 }, castMs: 200, fx: 'steel',
  },
  {
    id: 'rapid_suppress', tree: 'rapid_shooter', name: 'Lưới tên', icon: '🕸️', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'point', range: 8,
    desc: 'Tiêu 4 đạn, phủ tên lên vùng 2,2 ô ở chỗ ngắm trong 4 giây: mỗi 0,5 giây ×0,33 và làm chậm 25%. Tốn 5 mũi tên.',
    cooldown: 12, stamina: 5, mult: 0.33, ammo: 5, radius: 2.2, zone: { dur: 4, every: 0.5 }, spend: { points: 4 }, status: { id: 'slow', dur: 1, power: 0.25 }, fx: 'arrow',
  },
  // ---------------------------------------------------------------- phantom hunter
  {
    id: 'phantom_hex', tree: 'phantom_hunter', name: 'Tên nguyền', icon: '🔮', tier: 'B', kind: 'active', unlockLevel: 30, needs: 'bow', target: 'enemy', range: 9,
    desc: 'Mũi tên ×1,5 nguyền rủa một con quái 6 giây (35% đòn mỗi giây), lời nguyền nhảy sang 2 con nữa trong 4 ô, mỗi lần còn 80%.',
    cooldown: 9, stamina: 3, mult: 1.5, ammo: 1, status: { id: 'curse', dur: 6, power: 0.35 }, chain: { n: 2, range: 4, falloff: 0.8 }, fx: 'spirit',
  },
  {
    id: 'phantom_haunt', tree: 'phantom_hunter', name: 'Hóa hồn ma', icon: '👻', tier: 'A', kind: 'utility', unlockLevel: 38, needs: null, target: 'self', dmgType: 'ranged',
    desc: 'Thành hồn ma 9 giây: quái thường không thấy mình (boss thì có), xóa độc, chảy máu, bỏng và bệnh. Đòn phá ẩn thân gấp đôi. Nhận 6 Bóng tối.',
    cooldown: 26, stamina: 4, gain: 6, cleanse: true, selfStatus: { id: 'stealth', dur: 9, power: 1 }, castMs: 250, fx: 'spirit',
  },
  // ---------------------------------------------------------------- night ranger
  {
    id: 'nightranger_step', tree: 'night_ranger', name: 'Dạ bộ', icon: '🦇', tier: 'B', kind: 'active', unlockLevel: 30, needs: null, target: 'dash', dmgType: 'ranged',
    desc: 'Lướt 5 ô, đòn quái trượt trong 0,8 giây; phát bắn thường kế tiếp trong 6 giây mạnh ×2,2. Nhận 2 Bóng tối.',
    cooldown: 9, stamina: 3, dash: 5, gain: 2, empower: { mult: 2.2 }, selfStatus: { id: 'evade', dur: 0.8, power: 1 }, castMs: 200, fx: 'shadow',
  },
  {
    id: 'nightranger_stars', tree: 'night_ranger', name: 'Đêm sao rơi', icon: '🌌', tier: 'A', kind: 'active', unlockLevel: 38, needs: 'bow', target: 'point', range: 9,
    desc: 'Sao trên trời rơi thành tên: 4 đợt ×0,45 xuống vùng 2,4 ô ở chỗ ngắm; mình +20% chí mạng trong 5 giây. Tốn 4 mũi tên.',
    cooldown: 13, stamina: 4, mult: 0.45, hits: 4, gap: 0.3, ammo: 4, radius: 2.4, selfStatus: { id: 'focus', dur: 5, power: 0.2 }, fx: 'star',
  },
];

/** dmg is tuned for minions hitting with the owner's normal WEAPON hit; with a magic hit (types.ts MinionSpec.dmg) an archer's animals do almost nothing. */
const minions: MinionSpec[] = [
  {
    id: 'archer_hound', name: 'Chó săn', icon: '🐕', desc: 'Lao vào cắn và giữ chân quái.', role: 'melee',
    scale: 'weapon', hp: 0.6, dmg: 0.4, cooldown: 1, range: 1.2, speed: 4.2, radius: 0.35, taunt: 3, slots: 1, cap: 1,
    art: { shape: 'wolf', color: '#9a6a3a', scale: 0.8 },
  },
  {
    id: 'archer_falcon', name: 'Chim ưng', icon: '🦅', desc: 'Bay trên đầu quái, mổ và đánh dấu mục tiêu.', role: 'melee',
    scale: 'weapon', hp: 0.3, dmg: 0.3, cooldown: 1.1, range: 1.2, speed: 6, radius: 0.3, flying: true, slots: 1, cap: 1,
    onHit: { status: 'marked', dur: 3, power: 0.1 },
    art: { shape: 'bird', color: '#8a6a40', glow: '#ffe6a0', scale: 0.7 },
  },
  {
    id: 'archer_wolf', name: 'Sói rừng', icon: '🐺', desc: 'Đi theo bầy, cắn chảy máu.', role: 'melee',
    scale: 'weapon', hp: 0.4, dmg: 0.22, cooldown: 0.9, range: 1.2, speed: 4.6, radius: 0.35, slots: 1, cap: 2,
    onHit: { status: 'bleed', dur: 3, power: 0.15, chance: 0.3 },
    art: { shape: 'wolf', color: '#7a7f78', scale: 0.95 },
  },
];

export default { classes, skills, minions };
