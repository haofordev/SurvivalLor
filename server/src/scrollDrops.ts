/**
 * Skill Scroll / Skill Fragment drops and boss Talent Essence (2026-12-18, tiered progression round A).
 *
 * Rules (shared/scrolls.ts SCROLL_DROPS, docs/GAME_RULES.md): one roll per receiver.
 * - Normal / elite / champion monster killed by a player: the killer rolls 'normal' / 'elite' / 'champion'
 *   (summoned minions and bosses roll nothing here). Hooked in combat.ts damageMonster (open world and dungeons).
 * - Iron (rare) and relic (epic) treasure chests: 'treasure' (wooden chests: nothing). treasures.ts.
 * - Bosses, per contributor (the same ones who get the coins): nest boss 'nest_boss' + 2 essence (nests.ts), dungeon
 *   boss 'dungeon_boss' with + DUNGEON_FLOOR_SCROLL_BONUS × floor scroll chance and + ⌊floor / 2⌋ fragments, plus
 *   1 + ⌊floor / 3⌋ essence (dungeons.ts), ancient guardian 'world_boss' + 5 essence (boss.ts).
 * Scrolls and fragments go into the bag; what does not fit is lost with a red toast (like dungeon rewards).
 * A scroll of tier ≥ ANNOUNCE_TIER is announced in chat.
 *
 * Round B (2026-12-18): the scroll_seeker talent multiplies the skill scroll chance (eff.scrollChanceMult). Class
 * scrolls (shared/classes.ts CLASS_SCROLL_DROPS): the same receivers of 'treasure' / 'nest_boss' / 'dungeon_boss'
 * (+ CLASS_SCROLL_FLOOR_BONUS × floor) / 'world_boss' roll once more for a class scroll of a non-hidden class
 * (pickDropClass); normal / elite / champion kills never drop one. Not affected by scroll_seeker. Announced in chat.
 */
import {
  CLASSES,
  CLASS_SCROLLS,
  CLASS_SCROLL_DROPS,
  CLASS_SCROLL_FLOOR_BONUS,
  DUNGEON_FLOOR_SCROLL_BONUS,
  ITEMS,
  SCROLL_DROPS,
  SKILLS,
  TIERS,
  addItem,
  pickDropClass,
  rollScrollDrop,
  rollTier,
  skillOfScroll,
  tierIndex,
  type ClassId,
  type ItemId,
  type MonsterTier,
  type ScrollSource,
  type Tier,
} from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import type { Player } from './players';
import { round2 } from './util';

/** Dropped scrolls of this tier or higher are announced in chat. */
export const ANNOUNCE_TIER: Tier = 'B';

/** Talent Essence per contributor of a boss kill. */
export const BOSS_ESSENCE = {
  nest: 2,
  world: 5,
  dungeon: (floor: number) => 1 + Math.floor(floor / 3),
} as const;

/** Unlocked classes of a player (falls back to the active class for saves without the list). */
export function classesOf(p: Player): ClassId[] {
  if (Array.isArray(p.classes) && (p.classes.length || !p.cls)) return p.classes;
  return p.cls ? [p.cls] : [];
}

/** The drop source of a killed (non-boss) monster. */
export function killSource(tier: MonsterTier | undefined): ScrollSource {
  return tier === 'champion' ? 'champion' : tier === 'elite' ? 'elite' : 'normal';
}

export interface ScrollDropResult {
  scroll: ItemId | null;
  /** Round B: a class scroll dropped too (bosses, chests). */
  classScroll: ItemId | null;
  fragments: number;
  /** Something rolled but did not fit in the bag. */
  lost: boolean;
}

/**
 * Rolls SCROLL_DROPS[source] for `p` and puts the result into the bag (toasts, chat announce, log).
 * floor: dungeon floor for 'dungeon_boss' (bonus scroll chance and fragments).
 */
export function giveScrollDrop(game: Game, p: Player, source: ScrollSource, floor = 0, rand: () => number = Math.random): ScrollDropResult {
  const rule = SCROLL_DROPS[source];
  const floorBonus = source === 'dungeon_boss' ? DUNGEON_FLOOR_SCROLL_BONUS * floor : 0;
  // scroll_seeker talent: the whole scroll chance (with the floor bonus) × eff.scrollChanceMult.
  const bonus = (rule.scroll + floorBonus) * (p.eff.scrollChanceMult ?? 1) - rule.scroll;
  const roll = rollScrollDrop(rule, classesOf(p), rand, bonus);
  let fragments = roll.fragments;
  if (source === 'dungeon_boss') fragments += Math.floor(floor / 2);
  const out: ScrollDropResult = { scroll: null, classScroll: null, fragments: 0, lost: false };
  const s = game.sessionOf(p.key);
  giveClassScrollDrop(game, p, source, floor, rand, out);
  if (!roll.scroll && fragments <= 0) return out;
  if (roll.scroll) {
    const skill = skillOfScroll(roll.scroll);
    const def = ITEMS[roll.scroll];
    const tier = skill ? SKILLS[skill].tier : 'F';
    const label = skill ? `${SKILLS[skill].icon} ${def.name} (${TIERS[tier].name})` : def.name;
    if (addItem(p.inv, roll.scroll, 1) > 0) {
      out.lost = true;
      if (s) game.toast(s, `Rơi 📃 ${label} nhưng túi đồ đã đầy: bị mất`, 'error');
    } else {
      out.scroll = roll.scroll;
      if (s) game.toast(s, `📃 Rơi ${label}: bấm F (hoặc chuột phải) để học`);
      if (tierIndex(tier) >= tierIndex(ANNOUNCE_TIER)) game.systemChat(`📃 ${p.display} nhận được ${def.name} (${TIERS[tier].name})!`);
    }
    log(`${p.name} scroll drop ${roll.scroll} (${source})${out.lost ? ' (lost, bag full)' : ''}`);
  }
  if (fragments > 0) {
    const left = addItem(p.inv, 'skill_fragment', fragments);
    out.fragments = fragments - left;
    if (left > 0) {
      out.lost = true;
      if (s) game.toast(s, `Túi đồ đã đầy: mất ${left} 🧩 Mảnh kỹ năng`, 'error');
    }
    if (s && out.fragments > 0) game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 1.2), text: `+${out.fragments} 🧩` });
  }
  return out;
}

/** Rolls CLASS_SCROLL_DROPS[source] (chests and bosses only) for `p`; the scroll goes into the bag (lost if full). */
function giveClassScrollDrop(game: Game, p: Player, source: ScrollSource, floor: number, rand: () => number, out: ScrollDropResult): void {
  if (source !== 'treasure' && source !== 'nest_boss' && source !== 'dungeon_boss' && source !== 'world_boss') return;
  const rule = CLASS_SCROLL_DROPS[source];
  const chance = rule.chance + (source === 'dungeon_boss' ? CLASS_SCROLL_FLOOR_BONUS * floor : 0);
  if (!(rand() < chance)) return;
  const cls = pickDropClass(rollTier(rule.tiers, rand), rand);
  if (!cls) return;
  const item = CLASS_SCROLLS[cls];
  const def = CLASSES[cls];
  const label = `${def.icon} ${ITEMS[item].name} (${TIERS[def.tier].name})`;
  const s = game.sessionOf(p.key);
  if (addItem(p.inv, item, 1) > 0) {
    out.lost = true;
    if (s) game.toast(s, `Rơi 📜 ${label} nhưng túi đồ đã đầy: bị mất`, 'error');
  } else {
    out.classScroll = item;
    if (s) game.toast(s, `📜 Rơi ${label}: dùng cuộn để mở khóa lớp ${def.name}`);
    game.systemChat(`📜 ${p.display} nhận được ${ITEMS[item].name} (${TIERS[def.tier].name})!`);
  }
  log(`${p.name} class scroll drop ${item} (${source})${out.lost ? ' (lost, bag full)' : ''}`);
}

/** Adds Talent Essence to `p` (boss rewards) with a toast. SelfState.essence carries it to the client. */
export function giveEssence(game: Game, p: Player, n: number): void {
  if (!(n > 0)) return;
  p.essence = (p.essence ?? 0) + n;
  const s = game.sessionOf(p.key);
  if (s) game.toast(s, `✨ +${n} Tinh hoa thiên phú`);
}
