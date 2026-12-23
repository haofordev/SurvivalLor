/**
 * Weapon arts (action combat 2026-12-23): one skill per weapon category, key Q. Known without a scroll while a working weapon of that
 * category is held, for every class and without a class. Same data and executor as class skills (SkillSpec, server/src/cast.ts), but kept out
 * of SKILLS / SKILL_IDS: no scroll, no drops, no bar slot, no upgrade, no CLASS_TUNE. Rank = artRank(character level).
 * Cooldown per category (Player.skillReady['wa_…']); the global cooldown applies. Numbers chosen by Claude, not approved yet.
 */
import { skill, type SkillDef } from './class/build';
import type { SkillSpec } from './class/types';
import type { WeaponCat } from './equipment';

const art = (cat: WeaponCat, s: Omit<SkillSpec, 'id' | 'tree' | 'tier' | 'kind' | 'unlockLevel'>): SkillDef =>
  skill({ id: `wa_${cat}`, tree: 'common', tier: 'F', kind: 'active', unlockLevel: 1, ...s });

export const WEAPON_ARTS: Record<WeaponCat, SkillDef> = {
  sword: art('sword', { name: 'Lướt kiếm', icon: '🗡️', needs: 'melee', target: 'dash', dash: 2.6, mult: 1.3, cooldown: 9, stamina: 3, fx: 'steel', desc: 'Lướt tới 2,6 ô, chém ×1,3 mọi quái trên đường.' }),
  greatsword: art('greatsword', { name: 'Trảm phong', icon: '⚔️', needs: 'melee', target: 'direction', range: 5, mult: 1.6, pierce: 6, pierceFalloff: 0.9, cooldown: 12, stamina: 5, castMs: 300, fx: 'slash', desc: 'Chém ra một luồng gió ×1,6 bay 5 ô, xuyên mọi quái.' }),
  axe: art('axe', { name: 'Bổ rìu', icon: '🪓', needs: 'melee', target: 'enemy', mult: 1.8, cooldown: 10, stamina: 4, status: { id: 'bleed', dur: 5, power: 0.2 }, castMs: 200, fx: 'blood', desc: 'Một nhát bổ ×1,8, gây chảy máu 5 giây.' }),
  spear: art('spear', { name: 'Hất giáo', icon: '🔱', needs: 'melee', target: 'around', radius: 2.4, mult: 1, push: 1.6, cooldown: 10, stamina: 4, fx: 'wind', desc: 'Quét giáo một vòng ×1, hất quái ra xa 1,6 ô.' }),
  hammer: art('hammer', { name: 'Chấn địa', icon: '🔨', needs: 'melee', target: 'around', radius: 2.2, mult: 1.3, cooldown: 14, stamina: 5, status: { id: 'stun', dur: 1, power: 1 }, castMs: 400, fx: 'earth', desc: 'Nện đất ×1,3, choáng 1 giây mọi quái trong 2,2 ô.' }),
  dagger: art('dagger', { name: 'Vồ bóng', icon: '🔪', needs: 'melee', target: 'dash', dash: 3.2, mult: 0.9, cooldown: 7, stamina: 3, empower: { mult: 1.6 }, fx: 'shadow', desc: 'Lao qua quái 3,2 ô, đâm ×0,9; nhát thường kế tiếp ×1,6.' }),
  dual: art('dual', { name: 'Vũ điệu song đao', icon: '🤺', needs: 'melee', target: 'around', radius: 1.8, mult: 0.45, hits: 4, gap: 0.14, cooldown: 11, stamina: 4, fx: 'steel', desc: 'Xoay người chém 4 nhát, mỗi nhát ×0,45.' }),
  bow: art('bow', { name: 'Tên chùm', icon: '🏹', needs: 'bow', target: 'direction', range: 8, arrows: 3, spreadDeg: 24, mult: 0.75, ammo: 3, cooldown: 9, stamina: 3, fx: 'arrow', desc: 'Bắn 3 mũi tên tỏa ra, mỗi mũi ×0,75.' }),
  crossbow: art('crossbow', { name: 'Tên nổ', icon: '🎯', needs: 'bow', target: 'point', range: 9, radius: 1.8, mult: 1.1, ammo: 1, cooldown: 13, stamina: 4, push: 0.6, castMs: 200, fx: 'fire', desc: 'Bắn mũi tên nổ ×1,1 trong 1,8 ô.' }),
  staff: art('staff', { name: 'Sóng nguyên tố', icon: '🔮', needs: 'staff', target: 'around', dmgType: 'magic', radius: 2.4, mult: 1, push: 1.2, cooldown: 11, stamina: 4, status: { id: 'slow', dur: 2, power: 0.3 }, fx: 'ice', desc: 'Sóng lạnh ×1 quanh mình, đẩy lùi và làm chậm 30% trong 2 giây.' }),
  wand: art('wand', { name: 'Loạt phép', icon: '✨', needs: 'staff', target: 'enemy', dmgType: 'magic', range: 7, mult: 0.55, hits: 4, gap: 0.12, cooldown: 9, stamina: 3, fx: 'arcane', desc: 'Bắn liền 4 tia, mỗi tia ×0,55.' }),
  holy_staff: art('holy_staff', { name: 'Vòng sáng', icon: '☀️', needs: 'staff', target: 'around', dmgType: 'magic', radius: 2.6, mult: 0.7, heal: 0.06, allies: true, cooldown: 13, stamina: 4, fx: 'holy', desc: 'Ánh sáng ×0,7 quanh mình, hồi 6% máu cho mình và đồng đội.' }),
  grimoire: art('grimoire', { name: 'Trang nguyền', icon: '📖', needs: 'staff', target: 'point', dmgType: 'magic', range: 7, radius: 1.9, mult: 0.7, cooldown: 11, stamina: 4, status: { id: 'curse', dur: 6, power: 0.12 }, fx: 'shadow', desc: 'Nguyền rủa ×0,7 mọi quái trong 1,9 ô, mất máu dần 6 giây.' }),
};
export const ART_IDS = new Set(Object.values(WEAPON_ARTS).map((d) => d.id));
/** Rank 1..3 of the art (skill tables have three ranks): character level 1, 25, 55. */
export function artRank(level: number): number {
  return level >= 55 ? 3 : level >= 25 ? 2 : 1;
}
