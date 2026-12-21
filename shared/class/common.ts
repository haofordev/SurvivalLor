/** Skills every character may learn, whatever the class (tree 'common'). */
import type { SkillSpec } from './types';

const skills: SkillSpec[] = [
  {
    id: 'second_wind', tree: 'common', name: 'Lấy hơi', icon: '🌬️', tier: 'F', kind: 'utility', unlockLevel: 2, target: 'self',
    desc: 'Hồi ngay 40% thể lực.', cooldown: [40, 35, 30], stamina: 0, restore: [0.4, 0.5, 0.6], castMs: 300, fx: 'wind',
  },
  {
    id: 'battle_focus', tree: 'common', name: 'Tập trung', icon: '👁️', tier: 'E', kind: 'utility', unlockLevel: 6, target: 'self',
    desc: 'Tỉ lệ chí mạng +20% trong 8 giây.', cooldown: [45, 40, 35], stamina: 3, selfStatus: { id: 'focus', dur: [8, 10, 12], power: [0.2, 0.25, 0.3] }, castMs: 300, fx: 'arcane',
  },
  {
    id: 'emergency_heal', tree: 'common', name: 'Cấp cứu', icon: '💚', tier: 'D', kind: 'utility', unlockLevel: 10, target: 'self',
    desc: 'Hồi 25% máu. Hồi chiêu lâu.', cooldown: [90, 80, 70], stamina: 2, heal: [0.25, 0.3, 0.35], castMs: 400, fx: 'nature',
  },
];

export default { classes: [], skills, minions: [] };
