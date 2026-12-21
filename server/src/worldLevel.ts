/**
 * World level on the server (shared/worldLevel.ts has the rules and the curves): the level of a place, and the loot that follows
 * the level of the content and of the player who gets it (rolled equipment, plans, rare smithing materials, kill XP).
 */
import {
  DROP_RARITY_WEIGHTS,
  EQ_BASES,
  EQ_BASE_IDS,
  ITEMS,
  addItem,
  applyRoll,
  dropEqTier,
  eqId,
  killXpMult,
  lootLevel,
  placeLevel,
  rollMaterials,
  rollPlan,
  type ClassId,
  type EqBase,
  type EqTier,
  type ItemId,
  type MaterialSource,
  type PlanSource,
  type Slot,
} from '../../shared/index';
import type { Game } from './game';
import type { Monster } from './monsters';
import type { Player } from './players';
import { putSlot } from './util';

/** Tiles to the nearest home site, home core or edge of a friendly settlement. */
export function homeDistance(game: Game, x: number, y: number): number {
  let best = Infinity;
  for (const s of game.sites.list()) best = Math.min(best, Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y));
  for (const c of game.world.byType('core')) best = Math.min(best, Math.hypot(c.x + 0.5 - x, c.y + 0.5 - y));
  for (const l of game.world.atlas?.locations ?? []) if (l.friendly) best = Math.min(best, Math.hypot(l.x + 0.5 - x, l.y + 0.5 - y));
  return best;
}

/** Place level of an open-world spot: 0 in the home zone, else 2..WILD_LEVEL_MAX (shared placeLevel). */
export function placeLevelAt(game: Game, x: number, y: number): number {
  const d = homeDistance(game, x, y);
  // A world without homes or settlements (tests): everything is home zone.
  return Number.isFinite(d) ? placeLevel(d, game.world.tileRegion(Math.floor(x), Math.floor(y))) : 0;
}

/** Level of a monster without the elite / champion bonus. */
export function baseLevel(m: Monster): number {
  return m.baseLv ?? m.lv ?? 1;
}

/** XP of killing `m` for a player of `level`, from the kind's base XP. */
export function killXp(m: Monster, playerLevel: number, base: number): number {
  return base > 0 ? Math.max(1, Math.round(base * killXpMult(playerLevel, baseLevel(m)))) : 0;
}

const MAGIC: ClassId[] = ['mage', 'healer', 'summoner', 'elementalist', 'engineer', 'druid', 'necromancer'];
const BOW: ClassId[] = ['ranger', 'hunter'];
/** Weapon bases that fit a class (its skills' weapon). */
function fits(base: EqBase, cls: ClassId | null): boolean {
  const w = EQ_BASES[base].weapon;
  if (!w || !cls) return true;
  const want = MAGIC.includes(cls) ? 'staff' : BOW.includes(cls) ? 'bow' : 'melee';
  return w.skill === want;
}
/** Chance that a drop is a weapon the receiver's class uses; else any piece. */
const DROP_OWN_WEAPON = 0.3;
/** Chance that any other piece is a weapon (else a worn piece). */
const DROP_WEAPON_CHANCE = 0.35;
const WEAPONS = EQ_BASE_IDS.filter((b) => EQ_BASES[b].weapon);
const WORN = EQ_BASE_IDS.filter((b) => !EQ_BASES[b].weapon);

/** An equipment piece of `tier` (`base`: that category, else random): rarity by `weights`, affixes leaning to `cls`, normal quality, full durability. */
export function rollEquipment(tier: EqTier, weights: number[], cls: ClassId | null, rand: () => number = Math.random, base?: EqBase): Slot {
  const pool = rand() < DROP_WEAPON_CHANCE ? WEAPONS : WORN;
  const b = base ?? pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  return applyRoll({ item: eqId(b, tier), qty: 1 }, weights, cls, rand);
}

/** Equipment for player `p` from content of level `place` (tier by lootLevel). `best`: never a tier lower. */
export function levelEquipment(
  p: Pick<Player, 'level' | 'cls'>, place: number, source: keyof typeof DROP_RARITY_WEIGHTS, best = false, rand: () => number = Math.random,
): Slot {
  const cls = p.cls ?? null;
  const own = cls && rand() < DROP_OWN_WEAPON ? EQ_BASE_IDS.filter((b) => EQ_BASES[b].weapon && fits(b, cls)) : [];
  const base = own.length ? own[Math.min(own.length - 1, Math.floor(rand() * own.length))] : undefined;
  return rollEquipment(dropEqTier(lootLevel(place, p.level), best, rand), DROP_RARITY_WEIGHTS[source], cls, rand, base);
}

/** Smithing materials (and a plan roll) one player gets from a source; plain stacks, not given yet. */
export function levelExtras(
  p: Pick<Player, 'level'>, mats: MaterialSource | null, plan: { source: PlanSource; danger?: number; level?: number } | null, rand: () => number = Math.random,
): Slot[] {
  const out: Slot[] = [];
  if (mats) for (const [item, qty] of Object.entries(rollMaterials(mats, p.level, rand))) out.push({ item: item as ItemId, qty: qty! });
  if (plan) {
    const it = rollPlan(plan.source, { danger: plan.danger, level: plan.level, playerLevel: p.level }, rand);
    if (it) out.push({ item: it, qty: 1 });
  }
  return out;
}

/** Puts slots into the bag; pushes "+N icon" texts, returns whether something did not fit (lost). */
export function giveSlots(p: Player, slots: Slot[], parts: string[]): boolean {
  let lost = false;
  for (const s of slots) {
    const got = ITEMS[s.item].maxStack === 1 ? (putSlot(p.inv, { ...s }) ? 1 : 0) : s.qty - addItem(p.inv, s.item, s.qty);
    if (got > 0) parts.push(`+${got} ${ITEMS[s.item].icon} ${ITEMS[s.item].name}`);
    if (got < s.qty) lost = true;
  }
  return lost;
}
