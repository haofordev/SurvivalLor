/**
 * Classes, looks, attributes and reforging on the server (RPG overhaul 2026-12-18; rules in shared/classes.ts,
 * shared/power.ts, shared/rarity.ts): C2S pathScroll, look, attrAdd, class scroll use, attrReset, reforge.
 *
 * - Class scrolls (2026-12-18): C2S use on a scroll (useClassScroll): alive, no damage dealt or taken for
 *   CLASS_CHANGE_COMBAT_SEC; the scroll is used up, attribute points and class skills reset (common skills kept),
 *   starter items of the class (each unless owned; arrows only on the first class).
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
  CLASSES,
  CLASS_CHANGE_COMBAT_SEC,
  CLASS_SCROLLS,
  NO_CLASS_NAME,
  INV_SIZE,
  ITEMS,
  RARITIES,
  SKILL_BAR_SIZE,
  addItem,
  affixLabel,
  countItem,
  emptyAttrs,
  hasRarity,
  insideFence,
  isClassId,
  ownsItem,
  removeItem,
  rollAffixes,
  sanitizeLook,
  sanitizeSkillBar,
  sanitizeSkillRanks,
  slotRarity,
  type AttrId,
  type ClassId,
  type ItemId,
} from '../../shared/index';
import type { Game, Session } from './game';
import { houseLike } from './houses';
import { log } from './log';
import { nearStation, pathReady, refreshPower, type Player } from './players';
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

/** Keeps only skills allowed for the class (common skills stay) and cleans the bar. */
function keepClassSkills(p: Player): void {
  p.skills = sanitizeSkillRanks(p.skills, p.cls);
  p.skillBar = sanitizeSkillBar(p.skillBar, p.skills);
  if (p.skillBar.length !== SKILL_BAR_SIZE) p.skillBar = Array(SKILL_BAR_SIZE).fill(null);
}

function starterToast(game: Game, s: Session, r: { given: ItemId[]; full: boolean }): void {
  if (r.given.length) game.toast(s, `🎁 Nhận đồ khởi đầu: ${itemList(r.given)}`);
  if (r.full) game.toast(s, 'Túi đồ đầy: một số đồ khởi đầu không vừa', 'error');
}

/** C2S pathScroll { cls }: the story goal "Chọn con đường" gives one class scroll of the player's choice. */
export function handlePathScroll(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isClassId(m.cls)) return;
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
  if (p.cls === cls) {
    game.toast(s, `Bạn đang là ${CLASSES[cls].name}`, 'error');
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
  p.cls = cls;
  p.alloc = emptyAttrs();
  keepClassSkills(p);
  const r = giveClassStarter(game, p, cls, from === null);
  refreshPower(p);
  const def = CLASSES[cls];
  game.banner(s, 'level', `${def.icon} ${def.name}`, from ? `Đã đổi lớp. Điểm chỉ số và kỹ năng lớp cũ đã được hoàn lại. ${def.passive}` : def.passive);
  starterToast(game, s, r);
  log(`${p.name} used a class scroll: ${from ?? 'none'} -> ${cls}`);
  // Story goal "Cung tên": the druid's staff counts as a ranged weapon too.
  if (cls === 'druid' || cls === 'ranger') game.story.onCraft(p, 'bow');
  game.story.check(p);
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
