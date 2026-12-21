/**
 * Classes, looks, attributes and reforging on the server (RPG overhaul 2026-12-18; rules in shared/classes.ts,
 * shared/awakening.ts, shared/power.ts, shared/rarity.ts): C2S look, attrAdd, attrReset, reforge, the class line helpers
 * (setLine / enterClass; C2S awaken / evolve are in awaken.ts) and the server-side parts of the class passives.
 *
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
  AWAKEN_LEVEL,
  NO_CLASS_NAME,
  INV_SIZE,
  ITEMS,
  RARITIES,
  addItem,
  affixLabel,
  countItem,
  emptyAttrs,
  hasRarity,
  isClassId,
  ownsItem,
  removeItem,
  passiveScale,
  rankPassiveMult,
  rollAffixes,
  sanitizeLook,
  sanitizeSkillBar,
  sanitizeSkillRanks,
  slotRarity,
  isNight,
  statusPower,
  type AttrId,
  type MonsterKind,
  type ClassId,
  type ItemId,
  type SkillId,
  PROTECT,
} from '../../shared/index';
import { protect } from './protection';
import type { Game, Session } from './game';
import { canUpgradeHere } from './buildings';
import { log } from './log';
import { refreshPower, type Player } from './players';
import { itemList } from './starter';
import { isInt } from './util';

type Msg = Record<string, unknown>;

/** Seconds since `p` last dealt or took damage (world time). */
export function sinceCombat(game: Game, p: Player): number {
  return game.world.simTime - p.lastCombatSim;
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

/** Puts an owned skill usable by the class line on the first empty bar slot (if not on the bar yet). */
export function autoBar(p: Player, id: SkillId): void {
  if (p.skillBar.includes(id)) return;
  const i = p.skillBar.indexOf(null);
  if (i < 0) return;
  const next = [...p.skillBar];
  next[i] = id;
  const clean = sanitizeSkillBar(next, p.skills, p.line, p.level);
  if (clean[i] === id) p.skillBar = clean;
}

/** Sets the class line (its last entry = the current class; [] = Survivor). Skills of classes no longer in it go. No refresh. */
export function setLine(p: Player, line: readonly ClassId[]): void {
  p.line = [...line];
  p.cls = p.line.length ? p.line[p.line.length - 1] : null;
  p.skills = sanitizeSkillRanks(p.skills, p.line);
  p.skillBar = sanitizeSkillBar(p.skillBar, p.skills, p.line, p.level);
}

/** Adds `cls` at the end of the line (awakening / evolution; no checks) and learns its first skill at level 1. Returns that skill if new. */
export function enterClass(p: Player, cls: ClassId): SkillId | null {
  setLine(p, [...p.line, cls]);
  return learnFirstSkill(p, cls);
}

/** Learns CLASSES[cls].skills[0] at level 1 unless owned. */
export function learnFirstSkill(p: Player, cls: ClassId): SkillId | null {
  const first = CLASSES[cls].skills[0];
  if (!first || (p.skills[first] ?? 0) > 0) return null;
  p.skills = { ...p.skills, [first]: 1 };
  autoBar(p, first);
  return first;
}

/** Seconds `p` still has to stay out of combat (CLASS_CHANGE_COMBAT_SEC); 0 = free. */
export function combatWait(game: Game, p: Player): number {
  return Math.max(0, CLASS_CHANGE_COMBAT_SEC - sinceCombat(game, p));
}

export function starterToast(game: Game, s: Session, r: { given: ItemId[]; full: boolean }): void {
  if (r.given.length) game.toast(s, `🎁 Nhận đồ khởi đầu: ${itemList(r.given)}`);
  if (r.full) game.toast(s, 'Túi đồ đầy: một số đồ khởi đầu không vừa', 'error');
}

/** C2S look { look }: free, anywhere. The first one ends the first-login look picker. */
export function handleLook(game: Game, s: Session, p: Player, m: Msg): void {
  p.look = sanitizeLook(m.look);
  if (!p.lookSet) {
    p.lookSet = true;
    protect(game, p, 'grace', PROTECT.GRACE_NEW_SEC);
    game.banner(s, 'level', `🧍 ${NO_CLASS_NAME}`, `Bạn chưa có lớp. Lên cấp ${AWAKEN_LEVEL} để Thức tỉnh ✨: chọn lớp và quay vòng quay để biết bậc lớp của mình.`);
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
  if (!canUpgradeHere(game, p)) {
    game.toast(s, 'Cần đứng gần bàn chế tạo của mình hoặc thợ rèn để rèn lại', 'error');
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
// Every bonus fraction × the class rank (rankPassiveMult / passiveScale, awakening.ts).
// Numbers in shared/power.ts CLASS_PASSIVES; static parts (damage per type, crit, def, heal, move) are in computePower.

/** Gather power after the class: gatherer + gather on every node it can gather; deep dig (gather_boost) × (1 + power). 0 stays 0 (no tool). */
export function classGatherPower(game: Game, p: Player, power: number): number {
  if (!(power > 0)) return power;
  let out = power + (p.cls === 'gatherer' ? Math.round(CLASS_PASSIVES.gatherer.gather * rankPassiveMult(p.rank)) : 0);
  const boost = statusPower(p.status, 'gather_boost', game.world.simTime);
  if (boost > 0) out = Math.round(out * (1 + boost));
  return out;
}

/** Gather XP after the class (gatherer × (1 + gatherXp)), rounded at random so +25% counts on 1-XP hits. */
export function classGatherXp(p: Player, xp: number): number {
  if (!(xp > 0) || p.cls !== 'gatherer') return xp;
  const x = xp * (1 + CLASS_PASSIVES.gatherer.gatherXp * rankPassiveMult(p.rank));
  const f = Math.floor(x);
  return f + (Math.random() < x - f ? 1 : 0);
}

/** HP an item (food, bandage, medicine) heals after the class: healer × (1 + itemHeal). */
export function classItemHeal(p: Player, heal: number): number {
  return p.cls === 'healer' ? heal * (1 + CLASS_PASSIVES.healer.itemHeal * rankPassiveMult(p.rank)) : heal;
}

/** Sick / infected duration × this for `p` (healer: illness × 0.5). */
export function classIllnessMult(p: Player): number {
  return p.cls === 'healer' ? passiveScale(CLASS_PASSIVES.healer.illness, p.rank) : 1;
}

/** Own house turret damage × this (engineer active class; online or offline owner). */
export function classTurretMult(owner: Player | undefined): number {
  return owner?.cls === 'engineer' ? 1 + CLASS_PASSIVES.engineer.turret * rankPassiveMult(owner.rank) : 1;
}

/** Extra armor per wood when repairing a house (engineer). */
export function classRepairBonus(p: Player): number {
  return p.cls === 'engineer' ? CLASS_PASSIVES.engineer.repair * rankPassiveMult(p.rank) : 0;
}

/** Hunter: × damage on beasts (BEAST_KINDS). */
export function classBeastMult(p: Player, kind: MonsterKind): number {
  return p.cls === 'hunter' && BEAST_KINDS.includes(kind) ? 1 + CLASS_PASSIVES.hunter.beast * rankPassiveMult(p.rank) : 1;
}

/** Gatherer: × melee damage while holding an axe or a pickaxe (an item that gathers trees or rocks). */
export function classToolMeleeMult(p: Player, held: ItemId | null): number {
  if (p.cls !== 'gatherer' || !held) return 1;
  const g = ITEMS[held].gather;
  return g && (g.tree || g.rock) ? 1 + CLASS_PASSIVES.gatherer.toolMelee * rankPassiveMult(p.rank) : 1;
}

/** Night warden: the world clock says night (dungeons included). */
export function wardenNight(game: Game, p: Player): boolean {
  return p.cls === 'night_warden' && isNight(game.world.t, game.dayFraction);
}

/** Summoner: spirit-type statuses (spirit companion, beast call, auto turret, spirit wolf) power and duration × this. */
export function classSpiritMult(p: Player): number {
  return p.cls === 'summoner' ? passiveScale(CLASS_PASSIVES.summoner.spirit, p.rank) : 1;
}
