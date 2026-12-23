/**
 * Class Awakening and the steps up the class tree on the server (rules in shared/awakening.ts, tree in shared/class).
 *
 * - C2S awaken { cls }: a living Survivor of level ≥ AWAKEN_LEVEL picks a basic class. Everything happens in one synchronous step
 *   (class, mastery level 1, the four basic skills on the bar, starter items). The rank is F until the player spins the wheels (spin.ts).
 * - C2S evolve { to }: a class or an ascension offered by nextChoices; evolutionStatusOf decides (the client shows the same lines). The
 *   cost leaves a copy of the bag first and is committed together with the step. Rank, mastery, talents, skills and attribute points stay;
 *   the class trial starts again.
 */
import {
  ASCENSION,
  AWAKEN_LEVEL,
  BASIC_CLASSES,
  CLASSES,
  ITEMS,
  PROTECT,
  SKILLS,
  classTitle,
  countItem,
  evolutionStatusOf,
  isClassId,
  nextChoices,
  removeItem,
  sanitizeSkillBar,
  type ClassId,
  type EvolveChoice,
  type ItemId,
  type NeedLine,
  type SkillId,
} from '../../shared/index';
import { autoBar, combatWait, giveClassStarter, setLine, starterToast } from './classes';
import { choiceLabel, evolutionViewOf } from './evolution';
import type { Game, Session } from './game';
import { log } from './log';
import { protect } from './protection';
import { awakenReady, refreshEffects, refreshPower, type Player } from './players';

type Msg = Record<string, unknown>;

/** Adds class `cls` at the end of the path (no checks) and learns its `starts` at level 1, on the bar where there is room. Returns the new ones. */
export function reachClass(p: Player, cls: ClassId): SkillId[] {
  setLine(p, [...p.line, cls]);
  const learned = CLASSES[cls].starts.filter((id) => !((p.skills[id] ?? 0) > 0));
  p.skills = { ...p.skills, ...Object.fromEntries(learned.map((id) => [id, 1])) };
  for (const id of learned) autoBar(p, id);
  return learned;
}

/** Makes Survivor `p` the basic class `cls` (no checks): mastery 1, its basic skills first on the bar; rank F until the wheel is spun. */
export function awaken(p: Player, cls: ClassId): SkillId[] {
  const learned = reachClass(p, cls);
  const starts = CLASSES[cls].starts;
  p.skillBar = sanitizeSkillBar([...starts, ...p.skillBar.filter((x) => x && !starts.includes(x))], p.skills, p.line, p.level);
  p.wheelSeen = false;
  p.rank = 'F';
  p.mastery = { level: 1, xp: 0 };
  p.trial = {};
  refreshEffects(p);
  return learned;
}

const skillNames = (ids: readonly SkillId[]): string => ids.map((id) => `${SKILLS[id].icon} ${SKILLS[id].name}`).join(', ');

/** Story goal "Cung tên": a bow or a magic weapon from the starter kit counts as the ranged weapon. */
function noteStarter(game: Game, p: Player, cls: ClassId): void {
  if (CLASSES[cls].starter?.some((i) => ITEMS[i].ranged)) game.story.onCraft(p, 'eq_bow_t1');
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
  const learned = awaken(p, cls);
  // The wheel covers the screen: protected, unless the choice was made unprotected in a fight.
  if (p.guard || combatWait(game, p) <= 0) protect(game, p, 'wheel', PROTECT.WHEEL_SEC);
  const starter = giveClassStarter(game, p, cls);
  const def = CLASSES[cls];
  log(`${p.name} awakened as ${cls}`);
  const ok = await game.save(false, `awaken ${p.name}`);
  if (!ok) log(`Awakening of ${p.name} not saved yet (next autosave keeps it)`);
  starterToast(game, s, starter);
  if (learned.length) game.toast(s, `📃 Đã học ${skillNames(learned)}`);
  game.systemChat(`✨ ${p.display} đã thức tỉnh thành ${def.icon} ${def.name}!`);
  noteStarter(game, p, cls);
  game.story.check(p);
}

/** Takes `cost` from `p`'s bag, all or nothing. */
function pay(p: Player, cost: Partial<Record<ItemId, number>>): boolean {
  const next = p.inv.map((x) => (x ? { ...x } : null));
  for (const [item, n] of Object.entries(cost) as [ItemId, number][]) {
    if (countItem(next, item) < n) return false;
    removeItem(next, item, n);
  }
  p.inv.splice(0, p.inv.length, ...next);
  return true;
}

const needText = (n: NeedLine): string => (n.want > 1 || n.kind === 'item' ? `${n.icon} ${n.text} (${n.have}/${n.want})` : `${n.icon} ${n.text}`);

/** Takes an offered step without any check or cost (evolve, admin grants): the class with its skills, or the ascension; the trial restarts. */
export function takeStep(p: Player, choice: EvolveChoice): SkillId[] {
  const learned = choice.kind === 'class' ? reachClass(p, choice.id) : [];
  if (choice.kind === 'ascension') p.asc = [...p.asc, choice.id];
  p.trial = {};
  refreshEffects(p);
  refreshPower(p);
  return learned;
}

/** C2S evolve { to }. */
export function handleEvolve(game: Game, s: Session, p: Player, m: Msg): void {
  if (typeof m.to !== 'string' || p.dead) return;
  const to = m.to;
  if (!p.cls) {
    game.toast(s, 'Cần Thức tỉnh trước khi tiến hóa', 'error');
    return;
  }
  const choice = nextChoices(p.line, p.asc).find((c) => c.id === to);
  if (!choice) {
    game.toast(s, `${classTitle(p.line, p.asc)} không đi tiếp hướng này được`, 'error');
    return;
  }
  const st = evolutionStatusOf(choice, evolutionViewOf(p));
  if (!st.ok) {
    const missing = st.needs.filter((n) => !n.ok).map(needText);
    game.toast(s, st.secret ? 'Chưa đủ điều kiện mở lớp ẩn này' : `Chưa đủ điều kiện thành ${choiceLabel(choice)}: ${missing.join('; ')}`, 'error');
    return;
  }
  const wait = combatWait(game, p);
  if (wait > 0) {
    game.toast(s, `Đang giao chiến: chờ ${Math.ceil(wait)} giây không đánh, không bị đánh rồi tiến hóa`, 'error');
    return;
  }
  if (!pay(p, st.cost)) return;
  const from = classTitle(p.line, p.asc);
  const learned = takeStep(p, choice);
  const title = classTitle(p.line, p.asc);
  if (choice.kind === 'class') {
    const def = CLASSES[choice.id];
    const starter = giveClassStarter(game, p, choice.id);
    game.banner(s, 'level', `${def.icon} ${def.name}`, `${def.role}. ${def.lore}`);
    if (learned.length) game.toast(s, `📃 Đã học ${skillNames(learned)}${learned.every((id) => p.skillBar.includes(id)) ? '' : ': gắn vào thanh ở bảng Kỹ năng ([[skills]])'}`);
    starterToast(game, s, starter);
    noteStarter(game, p, choice.id);
  } else {
    const a = ASCENSION[choice.id];
    game.banner(s, 'level', `${a.icon} ${title}`, `${a.name}. ${a.desc}`);
  }
  game.systemChat(`🌟 ${p.display} đã tiến hóa từ ${from} thành ${choiceLabel(choice)}!`);
  log(`${p.name} evolved to ${to} (rank ${p.rank}, mastery ${p.mastery.level}, path ${[...p.line, ...p.asc].join(' > ')})`);
  game.story.check(p);
}
