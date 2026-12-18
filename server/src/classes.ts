/**
 * Classes, looks, attributes and reforging on the server (RPG overhaul 2026-12-18; rules in shared/classes.ts,
 * shared/power.ts, shared/rarity.ts): C2S pathScroll, look, attrAdd, class scroll use, attrReset, reforge.
 *
 * - Class scrolls (2026-12-18): C2S use on a scroll (useClassScroll): alive, no damage dealt or taken for
 *   CLASS_CHANGE_COMBAT_SEC. Multi-class (tiered progression, 2026-12-18): a scroll of a class not unlocked yet
 *   unlocks it and makes it active (the scroll is used up); the first unlock of a class learns its first skill
 *   (skills[0]) at level 1 for free; starter items of the class (each unless owned; arrows only on the very first
 *   class). A scroll of an unlocked class is refused and kept.
 * - classSwitch: to another unlocked class, alive, out of combat, free, anywhere. Attribute points and the skill bar
 *   are kept per class (Player.classAlloc / classBars) and restored on switch; owned skills are all kept.
 * - pathScroll: the story goal "Chọn con đường" gives one scroll of the player's choice, once.
 * - look: free; the first one sets lookSet (first-login look picker).
 * - attrAdd: spends free points (power.attrPoints). attrReset: out of combat, anywhere, free.
 * - reforge: an inventory weapon / gear piece of rarity ≥ 1, one reforge_stone, workbench rule (like itemUpgrade);
 *   new affixes rolled for the same rarity, leaning to the player's class.
 */
import {
  ATTR_ADD_MAX,
  ATTR_IDS,
  ATTR_INFO,
  BEAST_KINDS,
  CLASSES,
  CLASS_PASSIVES,
  CLASS_CHANGE_COMBAT_SEC,
  CLASS_SCROLLS,
  NO_CLASS_NAME,
  INV_SIZE,
  ITEMS,
  RARITIES,
  SKILLS,
  addItem,
  affixLabel,
  countItem,
  emptyAttrs,
  hasRarity,
  insideFence,
  isClassId,
  ownsItem,
  removeItem,
  classSwitchBlock,
  rollAffixes,
  sanitizeClassList,
  sanitizeLook,
  sanitizeSkillBar,
  slotRarity,
  isNight,
  statusPower,
  type AttrId,
  type MonsterKind,
  type ClassId,
  type ItemId,
  type SkillId,
} from '../../shared/index';
import type { Game, Session } from './game';
import { houseLike } from './houses';
import { log } from './log';
import { classKey, nearStation, pathReady, refreshPower, type Player } from './players';
import { itemList } from './starter';
import { isInt } from './util';

type Msg = Record<string, unknown>;

/** Seconds since `p` last dealt or took damage (world time). */
export function sinceCombat(game: Game, p: Player): number {
  return game.world.simTime - p.lastCombatSim;
}

/** Inside the fence of the player's own house (class change). */
export function insideOwnFence(game: Game, p: Player): boolean {
  if (p.dungeon) return false;
  const b = game.houses.houseOf(p.key);
  return !!b && insideFence(houseLike(b), p.x, p.y);
}

/** Gives the class's starter items each unless already owned (bag, house storage, worn); arrows only on `first`. */
export function giveClassStarter(game: Game, p: Player, cls: ClassId, first: boolean): { given: ItemId[]; full: boolean } {
  const def = CLASSES[cls];
  const stored = game.storedTools(p.key);
  const given: ItemId[] = [];
  let full = false;
  for (const item of def.starter) {
    if (ownsItem(p.inv, stored, item, p.equip)) continue;
    if (addItem(p.inv, item, 1) > 0) {
      full = true;
      continue;
    }
    given.push(item);
  }
  if (first && def.starterArrows) {
    const left = addItem(p.inv, 'arrow', def.starterArrows);
    if (left < def.starterArrows) given.push('arrow');
    if (left > 0) full = true;
  }
  return { given, full };
}

/**
 * Makes `to` the active class (null = none): stores the current attribute allocation and skill bar under the old
 * class (unless `keepOld` is false) and loads the ones stored for `to` (empty if none). Caller refreshes power.
 */
export function switchClass(p: Player, to: ClassId | null, keepOld = true): void {
  const from = classKey(p.cls);
  if (keepOld) {
    p.classAlloc[from] = p.alloc;
    p.classBars[from] = p.skillBar;
  }
  const k = classKey(to);
  p.cls = to;
  p.alloc = p.classAlloc[k] ?? emptyAttrs();
  p.skillBar = sanitizeSkillBar(p.classBars[k] ?? [], p.skills, to);
  delete p.classAlloc[k];
  delete p.classBars[k];
}

/** Puts an owned skill usable by the active class on the first empty bar slot (if not on the bar yet). */
export function autoBar(p: Player, id: SkillId): void {
  if (p.skillBar.includes(id)) return;
  const i = p.skillBar.indexOf(null);
  if (i < 0) return;
  const next = [...p.skillBar];
  next[i] = id;
  const clean = sanitizeSkillBar(next, p.skills, p.cls);
  if (clean[i] === id) p.skillBar = clean;
}

/** Unlocks class `cls` (no checks) and makes it active; the first unlock learns its first skill. Returns that skill if learned. */
export function unlockClass(p: Player, cls: ClassId): SkillId | null {
  p.classes = sanitizeClassList([...p.classes, cls]);
  switchClass(p, cls);
  const first = CLASSES[cls].skills[0];
  if (first && !(p.skills[first] ?? 0)) {
    p.skills = { ...p.skills, [first]: 1 };
    autoBar(p, first);
    return first;
  }
  return null;
}

function starterToast(game: Game, s: Session, r: { given: ItemId[]; full: boolean }): void {
  if (r.given.length) game.toast(s, `🎁 Nhận đồ khởi đầu: ${itemList(r.given)}`);
  if (r.full) game.toast(s, 'Túi đồ đầy: một số đồ khởi đầu không vừa', 'error');
}

/** Classes the story goal "Chọn con đường" may give (the client picker's 4): enabled, not hidden, tier F. */
export function pathScrollClass(cls: ClassId): boolean {
  const d = CLASSES[cls];
  return !!d && d.enabled !== false && !d.hidden && d.tier === 'F';
}

/** C2S pathScroll { cls }: the story goal "Chọn con đường" gives one class scroll of the player's choice. */
export function handlePathScroll(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isClassId(m.cls)) return;
  if (!pathScrollClass(m.cls)) {
    game.toast(s, 'Cuộn lớp của nhiệm vụ chỉ chọn được một trong 4 lớp cơ bản', 'error');
    return;
  }
  if (!pathReady(p)) {
    game.toast(s, p.pathClaimed ? 'Bạn đã nhận Cuộn lớp rồi' : 'Hoàn thành nhiệm vụ tới "Chọn con đường" để nhận Cuộn lớp', 'error');
    return;
  }
  const item = CLASS_SCROLLS[m.cls];
  if (addItem(p.inv, item, 1) > 0) {
    game.toast(s, 'Túi đồ đầy: dọn một ô trống rồi nhận Cuộn lớp', 'error');
    return;
  }
  p.pathClaimed = true;
  const def = ITEMS[item];
  game.toast(s, `📜 Nhận ${def.name}: dùng cuộn (F khi cầm, hoặc chuột phải trong túi đồ) để thành ${CLASSES[m.cls].name}`);
  log(`${p.name} claimed ${item}`);
  game.story.onPath(p);
}

/** C2S use on a class scroll: becomes the scroll's class and uses it up (called by handleUse). */
export function useClassScroll(game: Game, s: Session, p: Player, slotIndex: number): void {
  const slot = p.inv[slotIndex];
  const cls = slot ? ITEMS[slot.item].classScroll : undefined;
  if (!slot || !cls || p.dead) return;
  if (CLASSES[cls].enabled === false) {
    game.toast(s, 'Lớp này đang tạm khóa', 'error');
    return;
  }
  if (p.classes.includes(cls)) {
    game.toast(s, 'Đã mở khóa lớp này: đổi lớp ở bảng Nhân vật (O)', 'error');
    return;
  }
  const wait = CLASS_CHANGE_COMBAT_SEC - sinceCombat(game, p);
  if (wait > 0) {
    game.toast(s, `Đang giao chiến: chờ ${Math.ceil(wait)} giây không đánh, không bị đánh rồi dùng cuộn`, 'error');
    return;
  }
  slot.qty -= 1;
  if (slot.qty <= 0) p.inv[slotIndex] = null;
  const from = p.cls;
  const firstClass = p.classes.length === 0;
  const learned = unlockClass(p, cls);
  const r = giveClassStarter(game, p, cls, firstClass);
  refreshPower(p);
  const def = CLASSES[cls];
  const skillNote = learned ? ` Học được ${SKILLS[learned].icon} ${SKILLS[learned].name}.` : '';
  game.banner(s, 'level', `${def.icon} ${def.name}`, `${firstClass ? '' : 'Đã mở khóa lớp mới, đổi lớp ở bảng Nhân vật (O). '}${def.passive}${skillNote}`);
  starterToast(game, s, r);
  log(`${p.name} used a class scroll: ${from ?? 'none'} -> ${cls} (unlocked: ${p.classes.join(', ')})`);
  // Story goal "Cung tên": the druid's staff counts as a ranged weapon too.
  if (cls === 'druid' || cls === 'ranger') game.story.onCraft(p, 'bow');
  game.story.check(p);
}

/** C2S classSwitch { cls }: to another unlocked class, alive, out of combat, free, anywhere. */
export function handleClassSwitch(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isClassId(m.cls) || p.dead) return;
  const to = m.cls;
  const block = classSwitchBlock(to, p.cls, p.classes);
  if (block) {
    game.toast(s, block === 'locked' ? `Chưa mở khóa lớp ${CLASSES[to].name}: cần Cuộn lớp` : `Bạn đang là ${CLASSES[to].name}`, 'error');
    return;
  }
  const wait = CLASS_CHANGE_COMBAT_SEC - sinceCombat(game, p);
  if (wait > 0) {
    game.toast(s, `Đang giao chiến: chờ ${Math.ceil(wait)} giây không đánh, không bị đánh rồi đổi lớp`, 'error');
    return;
  }
  const from = p.cls;
  switchClass(p, to);
  refreshPower(p);
  const def = CLASSES[to];
  game.toast(s, `Đã đổi sang lớp ${def.icon} ${def.name}`);
  log(`${p.name} switched class ${from ?? 'none'} -> ${to}`);
}

/** C2S look { look }: free, anywhere. The first one ends the first-login look picker. */
export function handleLook(game: Game, s: Session, p: Player, m: Msg): void {
  p.look = sanitizeLook(m.look);
  if (!p.lookSet) {
    p.lookSet = true;
    game.banner(s, 'level', `🧍 ${NO_CLASS_NAME}`, 'Bạn chưa có lớp. Sống qua đêm đầu tiên để nhận Cuộn lớp 📜 và chọn con đường của mình.');
    return;
  }
  game.toast(s, 'Đã đổi ngoại hình');
}

/** C2S attrAdd { attr, n }. */
export function handleAttrAdd(game: Game, s: Session, p: Player, m: Msg): void {
  if (typeof m.attr !== 'string' || !(ATTR_IDS as string[]).includes(m.attr) || !isInt(m.n) || m.n < 1 || m.n > ATTR_ADD_MAX) return;
  const attr = m.attr as AttrId;
  const free = p.power.attrPoints;
  if (free < m.n) {
    game.toast(s, free > 0 ? `Chỉ còn ${free} điểm chỉ số` : 'Hết điểm chỉ số: lên cấp để có thêm', 'error');
    return;
  }
  p.alloc = { ...p.alloc, [attr]: p.alloc[attr] + m.n };
  refreshPower(p);
  game.toast(s, `${ATTR_INFO[attr].icon} ${ATTR_INFO[attr].name} +${m.n}`);
}

/** C2S attrReset: refunds every allocated point (free, out of combat). */
export function handleAttrReset(game: Game, s: Session, p: Player): void {
  const spent = ATTR_IDS.reduce((n, id) => n + p.alloc[id], 0);
  if (spent <= 0) {
    game.toast(s, 'Bạn chưa cộng điểm chỉ số nào', 'error');
    return;
  }
  const wait = CLASS_CHANGE_COMBAT_SEC - sinceCombat(game, p);
  if (wait > 0) {
    game.toast(s, `Đang giao chiến: chờ ${Math.ceil(wait)} giây rồi đặt lại điểm`, 'error');
    return;
  }
  p.alloc = emptyAttrs();
  refreshPower(p);
  game.toast(s, `Đã đặt lại điểm chỉ số (${spent} điểm)`);
}

/** C2S reforge { slot }. */
export function handleReforge(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || !isInt(m.slot) || m.slot < 0 || m.slot >= INV_SIZE) return;
  const slot = p.inv[m.slot];
  if (!slot) return;
  const rar = slotRarity(slot);
  if (!hasRarity(slot.item) || rar < 1) {
    game.toast(s, 'Chỉ rèn lại được vũ khí, trang bị từ độ hiếm Tốt trở lên', 'error');
    return;
  }
  if (p.dungeon || (!nearStation(game.world, p, 'workbench') && !game.houses.insideHomeFence(p))) {
    game.toast(s, 'Cần đứng trong hàng rào nhà để rèn lại', 'error');
    return;
  }
  if (countItem(p.inv, 'reforge_stone') < 1) {
    game.toast(s, `Cần 1 ${ITEMS.reforge_stone.icon} ${ITEMS.reforge_stone.name}`, 'error');
    return;
  }
  removeItem(p.inv, 'reforge_stone', 1);
  slot.aff = rollAffixes(rar, p.cls);
  if (!slot.aff.length) delete slot.aff;
  if (m.slot === p.sel) refreshPower(p);
  const def = ITEMS[slot.item];
  game.toast(s, `Đã rèn lại ${def.icon} ${def.name} (${RARITIES[rar].name}): ${(slot.aff ?? []).map(affixLabel).join(', ')}`);
  log(`${p.name} reforged ${slot.item}`);
}

// ---------------------------------------------------------------- round B class passives (server-side parts)
// Numbers in shared/power.ts CLASS_PASSIVES; static parts (damage per type, crit, def, heal, move) are in computePower.

/** Gather power after the class: gatherer + gather on every node it can gather; deep dig (gather_boost) × (1 + power). 0 stays 0 (no tool). */
export function classGatherPower(game: Game, p: Player, power: number): number {
  if (!(power > 0)) return power;
  let out = power + (p.cls === 'gatherer' ? CLASS_PASSIVES.gatherer.gather : 0);
  const boost = statusPower(p.status, 'gather_boost', game.world.simTime);
  if (boost > 0) out = Math.round(out * (1 + boost));
  return out;
}

/** Gather XP after the class (gatherer × (1 + gatherXp)), rounded at random so +25% counts on 1-XP hits. */
export function classGatherXp(p: Player, xp: number): number {
  if (!(xp > 0) || p.cls !== 'gatherer') return xp;
  const x = xp * (1 + CLASS_PASSIVES.gatherer.gatherXp);
  const f = Math.floor(x);
  return f + (Math.random() < x - f ? 1 : 0);
}

/** HP an item (food, bandage, medicine) heals after the class: healer × (1 + itemHeal). */
export function classItemHeal(p: Player, heal: number): number {
  return p.cls === 'healer' ? heal * (1 + CLASS_PASSIVES.healer.itemHeal) : heal;
}

/** Sick / infected duration × this for `p` (healer: illness × 0.5). */
export function classIllnessMult(p: Player): number {
  return p.cls === 'healer' ? CLASS_PASSIVES.healer.illness : 1;
}

/** Own house turret damage × this (engineer active class; online or offline owner). */
export function classTurretMult(owner: Player | undefined): number {
  return owner?.cls === 'engineer' ? 1 + CLASS_PASSIVES.engineer.turret : 1;
}

/** Extra armor per wood when repairing a house (engineer). */
export function classRepairBonus(p: Player): number {
  return p.cls === 'engineer' ? CLASS_PASSIVES.engineer.repair : 0;
}

/** Hunter: × damage on beasts (BEAST_KINDS). */
export function classBeastMult(p: Player, kind: MonsterKind): number {
  return p.cls === 'hunter' && BEAST_KINDS.includes(kind) ? 1 + CLASS_PASSIVES.hunter.beast : 1;
}

/** Gatherer: × melee damage while holding an axe or a pickaxe (an item that gathers trees or rocks). */
export function classToolMeleeMult(p: Player, held: ItemId | null): number {
  if (p.cls !== 'gatherer' || !held) return 1;
  const g = ITEMS[held].gather;
  return g && (g.tree || g.rock) ? 1 + CLASS_PASSIVES.gatherer.toolMelee : 1;
}

/** Night warden: the world clock says night (dungeons included). */
export function wardenNight(game: Game, p: Player): boolean {
  return p.cls === 'night_warden' && isNight(game.world.t, game.dayFraction);
}

/** Summoner: spirit-type statuses (spirit companion, beast call, auto turret, spirit wolf) power and duration × this. */
export function classSpiritMult(p: Player): number {
  return p.cls === 'summoner' ? CLASS_PASSIVES.summoner.spirit : 1;
}
