/**
 * Classes, looks, attributes and reforging on the server (RPG overhaul 2026-12-18; rules in shared/classes.ts,
 * shared/awakening.ts, shared/power.ts, shared/rarity.ts): C2S look, attrAdd, attrReset, reforge, the class line helpers
 * (setLine; C2S awaken / evolve are in awaken.ts) and the class passives that act outside combat.
 *
 * - look: free; the first one sets lookSet (first-login look picker).
 * - attrAdd: spends free points (power.attrPoints). attrReset: out of combat, anywhere, free.
 * - reforge: an inventory weapon / gear piece of rarity ≥ 1, one reforge_stone, where it is made, at an enchanting table or a smith NPC;
 *   new affixes rolled for the same rarity, leaning to the player's class.
 */
import {
  RACES,
  raceOf,
  ATTR_ADD_MAX,
  ATTR_IDS,
  ATTR_INFO,
  CLASSES,
  CLASS_CHANGE_COMBAT_SEC,
  EQ_BASES,
  AWAKEN_LEVEL,
  NO_CLASS_NAME,
  ITEMS,
  RARITIES,
  SKILLS,
  addItem,
  affixLabel,
  countItem,
  emptyAttrs,
  eqId,
  eqOf,
  hasRarity,
  ownsItem,
  removeItem,
  rollAffixes,
  sanitizeLook,
  sanitizeWardrobe,
  COS_SLOTS,
  COSMETIC,
  cosOpen,
  sanitizeSkillBar,
  sanitizeSkillRanks,
  slotRarity,
  statusPower,
  type AttrId,
  type ClassId,
  type ItemId,
  type SkillId,
  PROTECT,
} from '../../shared/index';
import { protect } from './protection';
import type { Game, Session } from './game';
import { canWorkOn } from './stations';
import { log } from './log';
import { refreshPower, type Player } from './players';
import { randomRound } from './talentHooks';
import { itemList } from './starter';
import { isInt } from './util';

type Msg = Record<string, unknown>;

/** Seconds since `p` last dealt or took damage (world time). */
export function sinceCombat(game: Game, p: Player): number {
  return game.world.simTime - p.lastCombatSim;
}

/** What the skills' `needs` calls the weapon. */
const weaponSkill = (item: ItemId): string | undefined => {
  const eq = eqOf(item);
  return eq ? EQ_BASES[eq.base].weapon?.skill : undefined;
};

/** Arrows with a bow or crossbow that the class list itself does not mention. */
const EXTRA_ARROWS = 40;

/**
 * What reaching `cls` gives: its starter items, and when its skills need a kind of weapon (melee, bow, magic) that is in no
 * starter list of `line`, the first weapon of that kind the class uses, tier 1.
 */
export function classStarter(line: readonly ClassId[], cls: ClassId): { items: ItemId[]; arrows: number } {
  const def = CLASSES[cls];
  const items = [...(def.starter ?? [])];
  let arrows = def.starterArrows ?? 0;
  const had = new Set([...line.flatMap((c) => CLASSES[c].starter ?? []), ...items].map(weaponSkill));
  for (const id of def.skills) {
    const needs = SKILLS[id].needs;
    if (!needs || had.has(needs)) continue;
    const base = def.weapons.find((w) => EQ_BASES[w].weapon?.skill === needs);
    if (!base) continue;
    items.push(eqId(base, 1));
    had.add(needs);
    if (needs === 'bow') arrows ||= EXTRA_ARROWS;
  }
  return { items, arrows };
}

/** Gives what reaching the class brings (`classStarter`), each item unless already owned (bag, house storage, worn). */
export function giveClassStarter(game: Game, p: Player, cls: ClassId): { given: ItemId[]; full: boolean } {
  const { items, arrows } = classStarter(p.line.filter((c) => c !== cls), cls);
  const stored = game.storedTools(p.key);
  const given: ItemId[] = [];
  let full = false;
  for (const item of items) {
    if (ownsItem(p.inv, stored, item, p.equip)) continue;
    if (addItem(p.inv, item, 1) > 0) {
      full = true;
      continue;
    }
    given.push(item);
  }
  if (arrows) {
    const left = addItem(p.inv, 'arrow', arrows);
    if (left < arrows) given.push('arrow');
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

/** Sets the class line (its last entry = the current class; [] = Survivor). Skills of classes no longer in it go,
 *  and the shield, empowered hit and resource points of the old class. No refresh. */
export function setLine(p: Player, line: readonly ClassId[]): void {
  p.line = [...line];
  p.cls = p.line.length ? p.line[p.line.length - 1] : null;
  p.skills = sanitizeSkillRanks(p.skills, p.line);
  p.skillBar = sanitizeSkillBar(p.skillBar, p.skills, p.line, p.level);
  p.shield = null;
  p.empower = null;
  p.res = 0;
  p.resOf = '';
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
  const raw = m.look && typeof m.look === 'object' ? m.look : {};
  p.look = sanitizeLook(p.lookSet ? { ...raw, race: p.look.race } : raw); // the race is chosen once per life
  if (!p.lookSet) {
    p.lookSet = true;
    protect(game, p, 'grace', PROTECT.GRACE_NEW_SEC);
    if (p.cls || p.level > 1) game.banner(s, 'level', `${RACES[raceOf(p.look)].icon} ${RACES[raceOf(p.look)].name}`, 'Cấp, lớp, đồ và nhà của bạn còn nguyên.');
    else game.banner(s, 'level', `🧍 ${NO_CLASS_NAME}`, `Bạn chưa có lớp. Lên cấp ${AWAKEN_LEVEL} để Thức tỉnh ✨: chọn lớp và quay vòng quay để biết bậc lớp của mình.`);
    game.factions.sendFull(s, p); // the race sets where everybody starts
    return;
  }
  game.toast(s, 'Đã đổi ngoại hình');
}

/** C2S wardrobe { ward }: cosmetics over the gear, free, anywhere. What is not open to this level or race is left out. */
export function handleWardrobe(game: Game, s: Session, p: Player, m: Msg): void {
  const w = sanitizeWardrobe(m.ward);
  const race = raceOf(p.look);
  let locked = 0;
  for (const slot of COS_SLOTS) {
    const id = w.wear[slot];
    if (!id || cosOpen(COSMETIC[id]!, p.level, race)) continue;
    delete w.wear[slot];
    locked++;
  }
  p.ward = w;
  if (locked) game.toast(s, 'Món này chưa mở', 'error');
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
  if (p.dead || !isInt(m.slot) || m.slot < 0 || m.slot >= p.inv.length) return;
  const slot = p.inv[m.slot];
  if (!slot) return;
  const rar = slotRarity(slot);
  if (!hasRarity(slot.item) || rar < 1) {
    game.toast(s, 'Chỉ rèn lại được vũ khí, trang bị từ độ hiếm Tốt trở lên', 'error');
    return;
  }
  if (!canWorkOn(game, s, p, slot.item, true)) return;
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

// ---------------------------------------------------------------- passives outside combat (PowerStats.mods)

/** Gather power after the passives (+ gather points) and the gather_boost status (× (1 + power)). 0 stays 0 (no tool). */
export function classGatherPower(game: Game, p: Player, power: number): number {
  if (!(power > 0)) return power;
  const base = power + (p.power.mods.gather ?? 0);
  return Math.max(1, Math.round(base * (1 + statusPower(p.status, 'gather_boost', game.world.simTime))));
}

/** Gather XP after the passives, rounded at random so +25% counts on 1-XP hits. */
export function classGatherXp(p: Player, xp: number): number {
  return randomRound(xp * (1 + (p.power.mods.gatherXp ?? 0)));
}

/** HP an item (food, bandage, medicine) heals after the passives. */
export function classItemHeal(p: Player, heal: number): number {
  return heal * (1 + (p.power.mods.itemHeal ?? 0));
}

/** Sick / infected duration × this for `p`. */
export function classIllnessMult(p: Player): number {
  return Math.max(0.2, 1 - (p.power.mods.illness ?? 0));
}

/** Own tower damage × this (online or offline owner). */
export function classTurretMult(owner: Player | undefined): number {
  return 1 + (owner?.power.mods.turret ?? 0);
}

/** Building repair cost × this. */
export function classRepairMult(p: Player): number {
  return Math.max(0.2, 1 - (p.power.mods.repair ?? 0));
}
