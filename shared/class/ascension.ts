/**
 * Ascensions (stages 4–6, levels 50 / 75 / 100): the character keeps the class and takes one title and perk of its line, one of
 * three each time: attack, endurance, or a twist that changes how it plays. The summoner line has classes at stage 4; its
 * stage-4 entries are only for a path without one. About +8% power each at stage 4, +10% at 5, +14% at 6 (plus the ultimate); attribute sums 4 / 6 / 8.
 */
import type { AscensionDef, PassiveDef } from './types';
import { passive } from './summoner';

type Perk = Omit<PassiveDef, 'name' | 'icon' | 'desc'>;
/** The text may name the numbers of the perk, see fill() in summoner.ts. */
function asc(line: AscensionDef['line'], stage: AscensionDef['stage'], key: string, title: string, name: string, icon: string, attrs: AscensionDef['attrs'], desc: string, perk: Perk, ultimate?: AscensionDef['ultimate']): AscensionDef {
  const p = passive(name, icon, desc, perk);
  const u = ultimate && [ultimate.mult && `mạnh hơn ${Math.round((ultimate.mult - 1) * 100)}%`, ultimate.cd && `hồi nhanh hơn ${Math.round((1 - ultimate.cd) * 100)}%`].filter(Boolean).join(', ');
  return { id: `asc_${line}_${key}`, line, stage, title, name, icon, desc: u ? `${p.desc} Tuyệt kỹ đầu tiên trên thanh ${u}.` : p.desc, passive: p, attrs, ...(ultimate && { ultimate }) };
}

export const ASCENSIONS: AscensionDef[] = [
  // ================================================================ warrior
  asc('warrior', 4, 'peerless', 'Vô Song', 'Lưỡi thép vô song', '⚔️', { str: 3, agi: 1 }, 'Sát thương cận chiến +{melee%}, đánh nhanh hơn {atkSpeed%}.', { mods: { melee: 0.05, atkSpeed: 0.04 } }),
  asc('warrior', 4, 'ironblood', 'Thiết Huyết', 'Da sắt máu thép', '🛡️', { vit: 3, end: 1 }, 'Máu tối đa +{maxHp%}, nhận ít hơn {guard%} sát thương.', { mods: { maxHp: 0.08, guard: 0.04 } }),
  asc('warrior', 4, 'reaping', 'Liên Trảm', 'Chém không ngừng tay', '🌀', { str: 2, agi: 2 }, 'Mỗi lần hạ quái rút {killCd} giây hồi chiêu và hồi {killHeal%} máu tối đa.', { mods: { killCd: 1, killHeal: 0.02 } }),
  asc('warrior', 5, 'skybreaker', 'Phá Thiên', 'Một nhát mở trời', '🌩️', { str: 4, agi: 2 }, 'Sát thương cận chiến +{melee%}, xuyên {pen} giáp, đánh boss đau hơn {damage.0.bonus%}.', { mods: { melee: 0.05, pen: 12 }, damage: [{ when: 'boss', bonus: 0.06 }] }),
  asc('warrior', 5, 'unyielding', 'Bất Khuất', 'Không lùi một bước', '🏰', { vit: 4, end: 2 }, '+{def} thủ. Khi máu dưới {onLow.below%}: nhận ít hơn {onLow.power%} sát thương trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { def: 18 }, onLow: { below: 0.35, status: 'guard', dur: 6, power: 0.4, cd: 60 } }),
  asc('warrior', 5, 'bloodmoon', 'Huyết Nguyệt', 'Vết thương không khép', '🌘', { str: 3, agi: 3 }, 'Chí mạng +{crit%}. Mỗi đòn chí mạng gây chảy máu {onCrit.dur} giây, và đòn của mình lên quái đang chảy máu mạnh hơn {damage.0.bonus%}.', { mods: { crit: 0.04 }, onCrit: { status: 'bleed', dur: 4, power: 0.15 }, damage: [{ when: 'targetStatus', status: 'bleed', bonus: 0.05 }] }),
  asc('warrior', 6, 'wargod', 'Chiến Thần', 'Thần chiến giáng thế', '👑', { str: 6, agi: 2 }, 'Sát thương cận chiến +{melee%}, sát thương chí mạng +{critDmg%}.', { mods: { melee: 0.12, critDmg: 0.15 } }, { mult: 1.35 }),
  asc('warrior', 6, 'deathless', 'Bất Tử', 'Kẻ không chịu ngã', '♾️', { vit: 5, end: 3 }, 'Máu tối đa +{maxHp%}, nhận ít hơn {guard%}, phản lại {thorns%} đòn nhận. Khi máu dưới {onLow.below%}: hồi {onLow.power%} máu tối đa mỗi giây trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { maxHp: 0.12, guard: 0.05, thorns: 0.1 }, onLow: { below: 0.3, status: 'regen', dur: 5, power: 0.08, cd: 75 } }, { cd: 0.85 }),
  asc('warrior', 6, 'stormblade', 'Cuồng Phong', 'Bão kiếm không dứt', '🌪️', { str: 4, agi: 4 }, 'Mỗi lần hạ quái rút {killCd} giây mọi hồi chiêu. Đánh nhanh hơn {atkSpeed%}, chạy nhanh hơn {move%}.', { mods: { killCd: 3, atkSpeed: 0.08, move: 0.04 } }, { cd: 0.65 }),

  // ================================================================ archer
  asc('archer', 4, 'divineshot', 'Thần Tiễn', 'Mũi tên biết đường', '🎯', { agi: 4 }, 'Sát thương tầm xa +{ranged%}, chí mạng +{crit%}.', { mods: { ranged: 0.06, crit: 0.03 } }),
  asc('archer', 4, 'cloudstep', 'Khinh Vân', 'Chân không chạm đất', '☁️', { agi: 2, vit: 2 }, 'Chạy nhanh hơn {move%}, máu tối đa +{maxHp%}, nhận ít hơn {guard%} sát thương.', { mods: { move: 0.04, maxHp: 0.05, guard: 0.03 } }),
  asc('archer', 4, 'venomfang', 'Độc Nha', 'Đầu tên tẩm độc', '🐍', { agi: 3, int: 1 }, 'Đòn thường có {onHit.chance%} gây độc {onHit.dur} giây. Sát thương theo thời gian +{dot%}.', { mods: { dot: 0.12 }, onHit: { chance: 0.3, status: 'poison', dur: 4, power: 0.2 } }),
  asc('archer', 5, 'cloudpiercer', 'Xuyên Vân', 'Tên xuyên chín tầng mây', '🏹', { agi: 5, str: 1 }, 'Bắn xa thêm {range} ô, xuyên {pen} giáp. Đánh mục tiêu cách từ {damage.0.tiles} ô đau hơn {damage.0.bonus%}.', { mods: { range: 1, pen: 12 }, damage: [{ when: 'far', tiles: 5, bonus: 0.08 }] }),
  asc('archer', 5, 'windborne', 'Lưu Phong', 'Gió lách qua gươm', '🍃', { agi: 3, vit: 3 }, 'Máu tối đa +{maxHp%}. Khi máu dưới {onLow.below%}: quái đánh trượt mình trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { maxHp: 0.1 }, onLow: { below: 0.4, status: 'evade', dur: 2.5, power: 1, cd: 45 } }),
  asc('archer', 5, 'soulhunter', 'Truy Hồn', 'Đã thấy là không thoát', '👁️', { agi: 4, end: 2 }, 'Chí mạng đánh dấu quái {onCrit.dur} giây: nó nhận thêm {onCrit.power%} sát thương từ mọi người. Mỗi lần hạ quái rút {killCd} giây hồi chiêu.', { mods: { killCd: 1 }, onCrit: { status: 'marked', dur: 5, power: 0.1 } }),
  asc('archer', 6, 'heavenbow', 'Thiên Cung', 'Cây cung của trời', '🌠', { agi: 7, str: 1 }, 'Sát thương tầm xa +{ranged%}, sát thương chí mạng +{critDmg%}. Đứng yên {damage.0.sec} giây thì đòn mạnh thêm {damage.0.bonus%}.', { mods: { ranged: 0.08, critDmg: 0.15 }, damage: [{ when: 'still', sec: 1, bonus: 0.08 }] }, { mult: 1.35 }),
  asc('archer', 6, 'shadowless', 'Vô Ảnh', 'Không để lại bóng', '👤', { agi: 4, vit: 4 }, 'Máu tối đa +{maxHp%}, nhận ít hơn {guard%} sát thương, chạy nhanh hơn {move%}. Khi máu dưới {onLow.below%}: ẩn thân {onLow.dur} giây, đòn ra khỏi bóng tối mạnh hơn {onLow.power%} ({onLow.cd} giây một lần).', { mods: { guard: 0.08, move: 0.05, maxHp: 0.05 }, onLow: { below: 0.35, status: 'stealth', dur: 4, power: 0.8, cd: 60 } }, { cd: 0.85 }),
  asc('archer', 6, 'arrowstorm', 'Vạn Tiễn', 'Trời tối vì tên', '🌧️', { agi: 6, end: 2 }, 'Đánh nhanh hơn {atkSpeed%}, hồi chiêu nhanh hơn {skillCd%}, kỹ năng tốn ít hơn {skillStamina%} thể lực, nhưng sát thương tầm xa giảm {ranged%}.', { mods: { atkSpeed: 0.18, skillCd: 0.12, skillStamina: 0.2, ranged: -0.05 } }, { cd: 0.65 }),

  // ================================================================ mage
  asc('mage', 4, 'wildmagic', 'Cuồng Pháp', 'Phép không kìm giữ', '🔥', { int: 4 }, 'Sát thương phép +{magic%}.', { mods: { magic: 0.08 } }),
  asc('mage', 4, 'warded', 'Hộ Pháp', 'Bùa hộ thân', '🔰', { vit: 2, end: 1, int: 1 }, 'Máu tối đa +{maxHp%}, +{def} thủ.', { mods: { maxHp: 0.07, def: 8 } }),
  asc('mage', 4, 'swiftmind', 'Tốc Niệm', 'Niệm chú một hơi', '⏱️', { int: 3, agi: 1 }, 'Hồi chiêu nhanh hơn {skillCd%}, kỹ năng tốn ít hơn {skillStamina%} thể lực.', { mods: { skillCd: 0.08, skillStamina: 0.12 } }),
  asc('mage', 5, 'tribulation', 'Thiên Kiếp', 'Sấm phạt từ trời', '⚡', { int: 5, agi: 1 }, 'Sát thương kỹ năng +{skillDmg%}, chí mạng +{crit%}, sát thương chí mạng +{critDmg%}.', { mods: { skillDmg: 0.07, crit: 0.04, critDmg: 0.1 } }),
  asc('mage', 5, 'mystic', 'Huyền Giáp', 'Áo giáp vô hình', '🧿', { vit: 3, end: 2, int: 1 }, '+{def} thủ. Khi máu dưới {onLow.below%}: nhận ít hơn {onLow.power%} sát thương trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { def: 14 }, onLow: { below: 0.4, status: 'guard', dur: 5, power: 0.5, cd: 60 } }),
  asc('mage', 5, 'cursebrand', 'Chú Ấn', 'Dấu ấn nguyền rủa', '🕸️', { int: 4, end: 2 }, 'Chí mạng +{crit%}. Mỗi đòn chí mạng nguyền rủa quái {onCrit.dur} giây. Sát thương theo thời gian +{dot%}, hiệu ứng mình gây dài hơn {statusDur%}.', { mods: { crit: 0.03, dot: 0.12, statusDur: 0.12 }, onCrit: { status: 'curse', dur: 4, power: 0.2 } }),
  asc('mage', 6, 'supreme', 'Chí Tôn', 'Đỉnh cao ma pháp', '👑', { int: 7, agi: 1 }, 'Sát thương phép +{magic%}, chí mạng +{crit%}.', { mods: { magic: 0.12, crit: 0.05 } }, { mult: 1.35 }),
  asc('mage', 6, 'eternal', 'Trường Sinh', 'Thời gian quên mình', '⏳', { vit: 4, int: 2, end: 2 }, 'Máu tối đa +{maxHp%}, nhận ít hơn {guard%}. Hồi {lifesteal%} sát thương gây ra. Khi máu dưới {onLow.below%}: hồi {onLow.power%} máu tối đa mỗi giây trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { maxHp: 0.1, guard: 0.05, lifesteal: 0.02 }, onLow: { below: 0.3, status: 'regen', dur: 4, power: 0.08, cd: 75 } }, { cd: 0.85 }),
  asc('mage', 6, 'myriad', 'Vạn Pháp', 'Phép nối phép', '🌌', { int: 5, end: 3 }, 'Hồi chiêu nhanh hơn {skillCd%}, mỗi lần hạ quái rút thêm {killCd} giây. Bù lại sát thương kỹ năng giảm {skillDmg%}.', { mods: { skillCd: 0.16, killCd: 2, skillDmg: -0.05 } }, { cd: 0.65 }),

  // ================================================================ healer
  asc('healer', 4, 'merciful', 'Từ Bi', 'Bàn tay ấm', '💗', { int: 3, vit: 1 }, 'Hồi máu +{heal%}, hồi chiêu nhanh hơn {skillCd%}.', { mods: { heal: 0.1, skillCd: 0.04 } }),
  asc('healer', 4, 'steadfast', 'Kiên Tâm', 'Lòng không lay chuyển', '🛡️', { vit: 3, end: 1 }, 'Máu tối đa +{maxHp%}, nhận ít hơn {guard%} sát thương.', { mods: { maxHp: 0.08, guard: 0.04 } }),
  asc('healer', 4, 'zealous', 'Thánh Phạt', 'Ánh sáng cũng biết giận', '☀️', { int: 2, str: 2 }, 'Mọi sát thương +{all%}, đánh xác sống đau hơn {damage.0.bonus%}, nhưng hồi máu giảm {heal%}.', { mods: { all: 0.09, heal: -0.05 }, damage: [{ when: 'undead', bonus: 0.08 }] }),
  asc('healer', 5, 'radiant', 'Thánh Quang', 'Ánh sáng chan hòa', '🌟', { int: 4, vit: 2 }, 'Hồi máu +{heal%}, hồi chiêu nhanh hơn {skillCd%}, kỹ năng tốn ít hơn {skillStamina%} thể lực.', { mods: { heal: 0.12, skillCd: 0.05, skillStamina: 0.1 } }),
  asc('healer', 5, 'lifewarden', 'Hộ Mệnh', 'Mạng này có người giữ', '💚', { vit: 4, end: 2 }, '+{def} thủ. Khi máu dưới {onLow.below%}: hồi {onLow.power%} máu tối đa mỗi giây trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { def: 12 }, onLow: { below: 0.35, status: 'regen', dur: 5, power: 0.06, cd: 60 } }),
  asc('healer', 5, 'judicator', 'Phán Quan', 'Kẻ ác phải chùn tay', '⚖️', { int: 4, str: 2 }, 'Mọi sát thương +{all%}. Đòn thường có {onHit.chance%} làm quái đánh yếu đi {onHit.power%} trong {onHit.dur} giây, và quái đang yếu nhận thêm {damage.0.bonus%} từ đòn của mình.', { mods: { all: 0.05 }, onHit: { chance: 0.3, status: 'weaken', dur: 4, power: 0.15 }, damage: [{ when: 'targetStatus', status: 'weaken', bonus: 0.08 }] }),
  asc('healer', 6, 'savior', 'Cứu Thế', 'Không ai bị bỏ lại', '🕊️', { int: 5, vit: 3 }, 'Hồi máu +{heal%}, hồi chiêu nhanh hơn {skillCd%}, thuốc và đồ ăn hồi thêm {itemHeal%} máu.', { mods: { heal: 0.18, skillCd: 0.07, itemHeal: 0.2 } }, { mult: 1.35 }),
  asc('healer', 6, 'undying', 'Vĩnh Sinh', 'Ngọn nến không tắt', '🕯️', { vit: 5, end: 3 }, 'Máu tối đa +{maxHp%}, nhận ít hơn {guard%}. Khi máu dưới {onLow.below%}: nhận ít hơn {onLow.power%} trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { maxHp: 0.12, guard: 0.06 }, onLow: { below: 0.3, status: 'guard', dur: 5, power: 0.6, cd: 60 } }, { cd: 0.8 }),
  asc('healer', 6, 'heavensent', 'Thiên Sứ', 'Cứu người bằng cách ra tay', '👼', { int: 5, str: 2, agi: 1 }, 'Mọi sát thương +{all%} và hồi {lifesteal%} sát thương gây ra. Mỗi lần hạ quái rút {killCd} giây hồi chiêu.', { mods: { all: 0.1, lifesteal: 0.03, killCd: 1.5 } }, { mult: 1.15, cd: 0.8 }),

  // ================================================================ summoner (stage 4 is a class of its own)
  // stage 4 only for a summoner whose class has no master class (night warden)
  asc('summoner', 4, 'manyvoices', 'Vạn Linh', 'Nhiều giọng cùng đáp', '👥', { int: 3, agi: 1 }, 'Vật triệu hồi gây thêm {minionDmg%} sát thương.', { mods: { minionDmg: 0.1 } }),
  asc('summoner', 4, 'sharedflesh', 'Đồng Mệnh', 'Một vết thương chia đôi', '🩹', { vit: 3, end: 1 }, 'Máu tối đa +{maxHp%}, vật triệu hồi máu +{minionHp%} và gánh {minionShare%} đòn đánh vào mình.', { mods: { maxHp: 0.05, minionHp: 0.12, minionShare: 0.08 } }),
  asc('summoner', 4, 'quickcall', 'Tốc Hồn', 'Gọi một tiếng là tới', '⏱️', { int: 2, agi: 2 }, 'Hồi chiêu nhanh hơn {skillCd%}, vật triệu hồi có hạn giờ ở lâu hơn {minionSec%}.', { mods: { skillCd: 0.08, minionSec: 0.15 } }),
  asc('summoner', 5, 'warlord', 'Thống Soái', 'Tiếng tù và xung trận', '📯', { int: 5, agi: 1 }, 'Vật triệu hồi +{minionDmg%} sát thương. Sát thương phép của mình +{magic%}.', { mods: { minionDmg: 0.12, magic: 0.04 } }),
  asc('summoner', 5, 'symbiote', 'Cộng Sinh', 'Chung một dòng máu', '💞', { vit: 4, end: 2 }, 'Vật triệu hồi +{minionHp%} máu và gánh thêm {minionShare%} sát thương thay mình. Máu tối đa +{maxHp%}.', { mods: { minionHp: 0.2, minionShare: 0.12, maxHp: 0.06 } }),
  asc('summoner', 5, 'legionary', 'Thiên Quân', 'Quân đông át tướng mạnh', '🚩', { int: 4, vit: 2 }, 'Thêm {minionMax} chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi {minionDmg%}. Mỗi con còn sống: mình đánh đau hơn {damage.0.bonus%}.', { mods: { minionMax: 1, minionDmg: -0.26 }, damage: [{ when: 'perMinion', bonus: 0.01 }] }),
  asc('summoner', 6, 'sovereign', 'Chí Cao', 'Vua của những kẻ được gọi', '👑', { int: 6, agi: 2 }, 'Vật triệu hồi +{minionDmg%} sát thương, +{minionHp%} máu. Sát thương phép của mình +{magic%}.', { mods: { minionDmg: 0.18, minionHp: 0.1, magic: 0.05 } }, { mult: 1.35 }),
  asc('summoner', 6, 'immortal', 'Bất Diệt', 'Còn quân là còn chủ', '♾️', { vit: 5, end: 3 }, 'Vật triệu hồi +{minionHp%} máu, gánh thêm {minionShare%} sát thương thay mình. Nhận ít hơn {guard%}. Khi máu dưới {onLow.below%}: hồi {onLow.power%} máu tối đa mỗi giây trong {onLow.dur} giây ({onLow.cd} giây một lần).', { mods: { minionHp: 0.25, minionShare: 0.12, guard: 0.06 }, onLow: { below: 0.3, status: 'regen', dur: 5, power: 0.08, cd: 75 } }, { cd: 0.85 }),
  asc('summoner', 6, 'endless', 'Vô Tận', 'Ngã một, dậy hai', '🌀', { int: 5, vit: 3 }, 'Thêm {minionMax} chỗ triệu hồi, nhưng mỗi vật triệu hồi yếu đi {minionDmg%}. Hồi chiêu nhanh hơn {skillCd%}, vật triệu hồi có hạn giờ ở lại lâu hơn {minionSec%}.', { mods: { minionMax: 1, minionDmg: -0.2, skillCd: 0.1, minionSec: 0.3 } }, { cd: 0.65 }),
];
