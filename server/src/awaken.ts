/**
 * Class Awakening and evolutions on the server (awakening round 2026-12-18; rules in shared/awakening.ts).
 *
 * - C2S awaken { cls }: a living Survivor of level ≥ AWAKEN_LEVEL picks a basic class. Everything happens in one
 *   synchronous step (class, mastery level 1, first skill, starter items). The rank is F until the player spins the wheels
 *   (spin.ts). A character from an old save that already spun keeps that result: its tier becomes the rank, no new spin.
 * - C2S evolve { to }: evolutionStatus decides (the client shows the same reasons); scroll and materials are taken from
 *   a copy of the bag first and committed together. Rank, mastery, talents, skills and attribute points are kept.
 */
import {
  AWAKEN_LEVEL,
  BASIC_CLASSES,
  CLASSES,
  ITEMS,
  PROTECT,
  SKILLS,
  countItem,
  evolutionNeeds,
  evolutionStatus,
  evolutionTo,
  isClassId,
  removeItem,
  type ClassId,
  type EvolutionView,
  type ItemId,
  type SkillId,
} from '../../shared/index';
import { combatWait, enterClass, giveClassStarter, starterToast } from './classes';
import type { Game, Session } from './game';
import { log } from './log';
import { protect } from './protection';
import { awakenReady, refreshEffects, refreshPower, type Player } from './players';

type Msg = Record<string, unknown>;

/** What shared evolutionStatus needs to know about `p`. */
export function evolutionViewOf(p: Player): EvolutionView {
  return {
    cls: p.cls,
    line: p.line,
    level: p.level,
    rank: p.rank,
    mastery: p.mastery.level,
    feats: p.feats,
    has: (item, n) => countItem(p.inv, item) >= n,
  };
}

/** Makes Survivor `p` the basic class `cls` (no checks): mastery 1, first skill; rank F until the wheel is spun (an old result counts). */
export function awaken(p: Player, cls: ClassId): { learned: SkillId | null } {
  const learned = enterClass(p, cls);
  p.wheelSeen = false;
  p.rank = p.wheel?.tier ?? 'F';
  p.mastery = { level: 1, xp: 0 };
  refreshEffects(p);
  return { learned };
}

/** C2S awaken { cls }. */
export async function handleAwaken(game: Game, s: Session, p: Player, m: Msg): Promise<void> {
  if (!isClassId(m.cls) || p.dead) return;
  const cls = m.cls;
  if (p.cls) {
    game.toast(s, 'Bạn đã thức tỉnh rồi', 'error');
    return;
  }
  if (!awakenReady(p)) {
    game.toast(s, `Cần cấp ${AWAKEN_LEVEL} để Thức tỉnh (đang cấp ${p.level})`, 'error');
    return;
  }
  if (!BASIC_CLASSES.includes(cls) || CLASSES[cls].enabled === false) {
    game.toast(s, 'Chỉ chọn được một trong các lớp cơ bản khi Thức tỉnh', 'error');
    return;
  }
  const r = awaken(p, cls);
  // The wheel covers the screen: protected, unless the choice was made unprotected in a fight.
  if (p.guard || combatWait(game, p) <= 0) protect(game, p, 'wheel', PROTECT.WHEEL_SEC);
  const starter = giveClassStarter(game, p, cls, true);
  const def = CLASSES[cls];
  log(`${p.name} awakened as ${cls}`);
  const ok = await game.save(false, `awaken ${p.name}`);
  if (!ok) log(`Awakening of ${p.name} not saved yet (next autosave keeps it)`);
  starterToast(game, s, starter);
  if (r.learned) game.toast(s, `📃 Đã học ${SKILLS[r.learned].icon} ${SKILLS[r.learned].name}`);
  game.systemChat(`✨ ${p.display} đã thức tỉnh thành ${def.icon} ${def.name}!`);
  // Story goal "Cung tên": a staff or bow from the starter kit counts as the ranged weapon.
  if (def.starter.some((i) => ITEMS[i].ranged)) game.story.onCraft(p, 'eq_bow_t1');
  game.story.check(p);
}

/** Pays scroll + materials of evolution `to` from `p`'s bag, all or nothing. */
function payEvolution(p: Player, to: ClassId): boolean {
  const e = evolutionTo(to);
  if (!e) return false;
  const next = p.inv.map((x) => (x ? { ...x } : null));
  const cost: [ItemId, number][] = Object.entries(evolutionNeeds(e, p.rank).materials) as [ItemId, number][];
  if (e.scroll) cost.push([e.scroll, 1]);
  for (const [item, n] of cost) {
    if (n <= 0) continue;
    if (countItem(next, item) < n) return false;
    removeItem(next, item, n);
  }
  p.inv.splice(0, p.inv.length, ...next);
  return true;
}

/** C2S evolve { to }. */
export function handleEvolve(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isClassId(m.to) || p.dead) return;
  const to = m.to;
  const def = CLASSES[to];
  const st = evolutionStatus(evolutionViewOf(p)).find((x) => x.to === to);
  if (!st) {
    game.toast(s, p.cls ? `${CLASSES[p.cls].name} không tiến hóa thành ${def.name} được` : 'Cần Thức tỉnh trước khi tiến hóa', 'error');
    return;
  }
  if (!st.ok) {
    game.toast(s, `Chưa đủ điều kiện thành ${def.name}: ${st.missing.join('; ')}`, 'error');
    return;
  }
  const wait = combatWait(game, p);
  if (wait > 0) {
    game.toast(s, `Đang giao chiến: chờ ${Math.ceil(wait)} giây không đánh, không bị đánh rồi tiến hóa`, 'error');
    return;
  }
  if (!payEvolution(p, to)) return;
  const from = p.cls!;
  const learned = enterClass(p, to);
  const starter = giveClassStarter(game, p, to, true);
  refreshPower(p);
  const skillNote = learned ? ` Học được ${SKILLS[learned].icon} ${SKILLS[learned].name}.` : '';
  game.banner(s, 'level', `${def.icon} ${def.name}`, `Tiến hóa từ ${CLASSES[from].name}. ${def.passive}${skillNote}`);
  starterToast(game, s, starter);
  game.systemChat(`🌟 ${p.display} đã tiến hóa thành ${def.icon} ${def.name}!`);
  log(`${p.name} evolved ${from} -> ${to} (rank ${p.rank}, mastery ${p.mastery.level}, line ${p.line.join(' > ')})`);
  game.story.check(p);
}
