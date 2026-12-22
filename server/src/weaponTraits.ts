/**
 * Weapon traits on the server (equipment rework 2026-12-21; numbers in shared/equipment.ts EQ_BASES[cat].weapon.trait).
 * Only normal attacks (C2S hit) use them; skills keep their own rules. Two exceptions sit in the damage pipeline because
 * they are armor rules: `reload` penetration (crossbow, every ranged hit) and the armor `sunder` took off the target (everyone's
 * hits). The multiplier of combo, charge and backstab is HitInputs.traitMult: one factor, applied once, never on top of itself.
 *
 * Before the hit: beginAttack → { mult, targets } (which monsters, how strong). After it landed: afterHit per target (stun,
 * sunder, elements, mend) and afterAttack once per attack (focus, spirit).
 *
 * Choices: the lightning jump deals CHAIN_FRAC of the hit's damage; burn is BURN_FRAC of the hit per second; ice slows by
 * ICE_SLOW; one mend heals at most MEND_CAP of the target's max hp; stuns and slows go through applyStatus (diminishing
 * returns, bosses are only slowed).
 */
import { weaponStats, type Element, type ItemId, type WeaponStats, type WeaponTrait } from '../../shared/index';
import { damageMonster, monstersOfPlayer, playerHit } from './combat';
import type { Game } from './game';
import { monsterRadius, type Monster } from './monsters';
import { usableHeld, zoneOf, type Player } from './players';
import { applyStatus, healPlayer } from './status';
import { round2 } from './util';

/** Lightning jump: this fraction of the hit, to monsters within CHAIN_RANGE of the target. */
export const CHAIN_FRAC = 0.5;
export const CHAIN_RANGE = 4;
/** Fire bolt: burn per second as a fraction of the hit. */
export const BURN_FRAC = 0.15;
export const ICE_SLOW = 0.3;
export const MEND_CAP = 0.04;
/** A charge this close to full counts as full (latency). */
export const FULL_CHARGE = 0.95;
/** Slack of the server's charge clock, seconds. */
const CHARGE_TOLERANCE_SEC = 0.12;
/** Half-width of a full-charge arrow's line, tiles (+ the monster's radius). */
const PIERCE_HALF_WIDTH = 0.25;
/** A monster facing away: its facing and the direction it is attacked along are within this angle. */
const BEHIND = Math.PI / 3;

interface TraitState {
  /** Consecutive sword hits and performance.now() of the last one. */
  combo: number;
  comboAt: number;
  /** Next element of the staff: 0 fire, 1 ice, 2 lightning. */
  element: number;
  /** Grimoire hits since the last spirit. */
  hits: number;
  /** simTime of the last cooldown cut (wand). */
  focusAt: number;
  /** What is in the hand and since when (performance.now()): a charge cannot start before. */
  sel: number;
  item: string | null;
  heldAt: number;
}

const states = new WeakMap<Player, TraitState>();
export function traitState(p: Player): TraitState {
  let st = states.get(p);
  if (!st) states.set(p, (st = { combo: 0, comboAt: -1e9, element: 0, hits: 0, focusAt: -1e9, sel: -1, item: null, heldAt: -1e9 }));
  return st;
}

/** Notes a change of the held item (every tick and before every hit): the charge clock and the counters start over. */
export function noteHeld(p: Player, now = performance.now()): void {
  const st = traitState(p);
  const item = p.inv[p.sel]?.item ?? null;
  if (st.sel === p.sel && st.item === item) return;
  if (st.item !== item) {
    st.combo = 0;
    st.hits = 0;
  }
  st.sel = p.sel;
  st.item = item;
  st.heldAt = now;
}

/** The charge fraction the server accepts: the client's, at most what the time since the weapon was ready allows. */
export function chargeOf(p: Player, trait: Extract<WeaponTrait, { kind: 'charge' }>, asked: unknown, readyFrom: number, now: number): number {
  const want = typeof asked === 'number' && Number.isFinite(asked) ? Math.max(0, Math.min(1, asked)) : 0;
  const from = Math.max(readyFrom, traitState(p).heldAt);
  const max = ((now - from) / 1000 + CHARGE_TOLERANCE_SEC) / trait.sec;
  return Math.max(0, Math.min(want, max));
}

/** The monster looks away from `p`, or is busy with someone else (another player, a settlement NPC, a home). */
export function isBackstab(p: Player, m: Monster): boolean {
  if (m.npcTarget) return true;
  const target = m.windKey ?? m.targetKey ?? m.huntKey;
  if (target !== undefined && target !== p.key) return true;
  const along = Math.atan2(m.y - p.y, m.x - p.x);
  const d = Math.abs(Math.atan2(Math.sin(m.a - along), Math.cos(m.a - along)));
  return d <= BEHIND;
}

export interface Attack {
  weapon: WeaponStats;
  /** Everything the attack hits, the aimed monster first. */
  targets: Monster[];
  /** HitInputs.traitMult for target `m`. */
  multFor(m: Monster): number;
}

function others(game: Game, p: Player, target: Monster): Monster[] {
  return [...monstersOfPlayer(game, p).values()].filter((m) => m !== target && m.hp > 0 && !m.hidden);
}
/** Monsters within `reach` of p and `arc` degrees around its direction to the target. */
function inArc(game: Game, p: Player, target: Monster, reach: number, arc: number): Monster[] {
  const a = Math.atan2(target.y - p.y, target.x - p.x);
  const half = (arc * Math.PI) / 360;
  return others(game, p, target).filter((m) => {
    if (Math.hypot(m.x - p.x, m.y - p.y) > reach + monsterRadius(m.kind)) return false;
    const d = Math.atan2(m.y - p.y, m.x - p.x) - a;
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) <= half;
  });
}
/** Monsters on the line from p through the target, up to `reach` long and `half` to each side, nearest first. */
function onLine(game: Game, p: Player, target: Monster, reach: number, half: number): Monster[] {
  const d = Math.hypot(target.x - p.x, target.y - p.y) || 1;
  const ux = (target.x - p.x) / d;
  const uy = (target.y - p.y) / d;
  const hits: { m: Monster; t: number }[] = [];
  for (const m of others(game, p, target)) {
    const r = monsterRadius(m.kind);
    const t = (m.x - p.x) * ux + (m.y - p.y) * uy;
    if (t < 0 || t > reach + r) continue;
    if (Math.abs((m.x - p.x) * uy - (m.y - p.y) * ux) <= half + r) hits.push({ m, t });
  }
  return hits.sort((x, y) => x.t - y.t).map((h) => h.m);
}

/**
 * Works out a normal attack with the held weapon on `target`: call it once per accepted attack (it advances the sword
 * combo). `asked` = the client's charge; `readyFrom` = performance.now() at which the weapon was ready again.
 */
export function beginAttack(game: Game, p: Player, weapon: WeaponStats, target: Monster, asked: unknown, readyFrom: number, reach: number, now: number): Attack {
  const one: Attack = { weapon, targets: [target], multFor: () => 1 };
  const t = weapon.trait;
  if (!t) return one;
  const st = traitState(p);
  switch (t.kind) {
    case 'combo': {
      st.combo = now - st.comboAt < t.window * 1000 ? st.combo + 1 : 1;
      st.comboAt = now;
      if (st.combo < t.every) return one;
      st.combo = 0;
      return { weapon, targets: [target, ...inArc(game, p, target, reach, t.arc)], multFor: () => t.mult };
    }
    case 'charge': {
      const c = chargeOf(p, t, asked, readyFrom, now);
      const mult = t.min + (t.max - t.min) * c;
      let extra: Monster[] = [];
      if (c >= FULL_CHARGE && t.arc) extra = inArc(game, p, target, reach, t.arc);
      else if (c >= FULL_CHARGE && t.pierce) {
        const d = Math.hypot(target.x - p.x, target.y - p.y);
        extra = onLine(game, p, target, reach, PIERCE_HALF_WIDTH).filter((m) => Math.hypot(m.x - p.x, m.y - p.y) >= d).slice(0, t.pierce);
      }
      return { weapon, targets: [target, ...extra], multFor: () => mult };
    }
    case 'thrust':
      return { weapon, targets: [target, ...onLine(game, p, target, reach, t.width / 2)], multFor: () => 1 };
    case 'backstab':
      return { weapon, targets: [target], multFor: (m) => (isBackstab(p, m) ? t.mult : 1) };
    default:
      return one;
  }
}

/** On-hit effects on one monster that was hit for `amount` (also when the hit killed it: lightning still jumps, mend heals). */
export function afterHit(game: Game, p: Player, t: WeaponTrait | null, m: Monster, amount: number): void {
  if (!t || !(amount > 0)) return;
  switch (t.kind) {
    case 'sunder':
      if (m.hp > 0) sunder(game, m, t.perHit, t.max, t.sec);
      return;
    case 'stun':
      if (m.hp > 0 && traitRandom() < t.chance) applyStatus(game, { kind: 'monster', m }, 'stun', t.sec, 1, p.key);
      return;
    case 'elements': {
      const st = traitState(p);
      const el = st.element;
      st.element = (el + 1) % 3;
      if (el === 0) {
        if (m.hp > 0) applyStatus(game, { kind: 'monster', m }, 'burn', t.sec, BURN_FRAC * amount, p.key);
      } else if (el === 1) {
        if (m.hp > 0) applyStatus(game, { kind: 'monster', m }, 'slow', t.sec, ICE_SLOW, p.key);
      } else {
        const zone = zoneOf(p);
        const near = others(game, p, m)
          .map((o) => ({ o, d: Math.hypot(o.x - m.x, o.y - m.y) }))
          .filter((o) => o.d <= CHAIN_RANGE)
          .sort((a, b) => a.d - b.d)
          .slice(0, t.chain);
        // The jump is a share of the hit that landed (all its multipliers are in it already): no second roll.
        for (const { o } of near) {
          game.sendNear(m.x, m.y, { t: 'fx', kind: 'bolt', x: round2(m.x), y: round2(m.y), x2: round2(o.x), y2: round2(o.y), dur: 0.12 }, zone);
          damageMonster(game, o, Math.max(1, Math.round(amount * CHAIN_FRAC)), { player: p, session: game.sessionOf(p.key) ?? null }, true, false, { elem: 'lightning', raw: true });
        }
      }
      return;
    }
    case 'twin':
      if (m.hp > 0) twinStrike(game, p, t, m);
      return;
    case 'mend': {
      const zone = zoneOf(p);
      let best: Player | null = null;
      for (const q of game.allPlayers()) {
        if (q.dead || zoneOf(q) !== zone || q.hp >= q.eff.maxHp || Math.hypot(q.x - p.x, q.y - p.y) > t.r) continue;
        if (!best || q.hp / q.eff.maxHp < best.hp / best.eff.maxHp) best = q;
      }
      if (best) healPlayer(game, p, best, Math.min(t.frac * amount, (MEND_CAP * best.eff.maxHp) / Math.max(1, p.power.healMult)));
      return;
    }
  }
}

/** Once per attack that landed (the aimed monster `m`): wand cooldown cut, grimoire spirit. */
export function afterAttack(game: Game, p: Player, t: WeaponTrait | null, m: Monster): void {
  if (!t) return;
  const now = game.world.simTime;
  const st = traitState(p);
  if (t.kind === 'focus') {
    if (now - st.focusAt < t.every) return;
    st.focusAt = now;
    for (const [id, at] of Object.entries(p.skillReady) as [keyof Player['skillReady'], number][]) if (at > now) p.skillReady[id] = Math.max(now, at - t.cd);
    return;
  }
  if (t.kind === 'spirit') {
    if (++st.hits < t.every) return;
    st.hits = 0;
    if (m.hp <= 0) return;
    // One roll for the whole spirit, split over its strikes (one per second).
    const hit = playerHit(game, p, t.mult, undefined, { target: m });
    const strikes = Math.max(1, Math.round(t.sec));
    const zone = zoneOf(p);
    for (let i = 1; i <= strikes; i++) {
      game.projectiles.add(i, () => {
        const map = m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters;
        if (!map || map.get(m.id) !== m || m.hp <= 0) return;
        game.sendNear(m.x, m.y, { t: 'fx', kind: 'spirit', x: round2(m.x), y: round2(m.y - 1.2), x2: round2(m.x), y2: round2(m.y), dur: 0.25 }, zone);
        damageMonster(game, m, Math.max(1, Math.round(hit.amount / strikes)), { player: p, session: game.sessionOf(p.key) ?? null }, true, hit.crit, { elem: hit.elem });
      });
    }
  }
}

// ---------------------------------------------------------------- twin (dual blades)

/**
 * The second blade: `t.second` × a fresh hit (own crit roll, same weapon, target armor and statuses as now), `t.delay` s later.
 * Plain damage through damageMonster: no stamina, durability, class resource, on-hit procs, lifesteal or trait of its own, so it
 * can never chain. Skipped when the target died, left its map, or the player died or changed map meanwhile.
 */
function twinStrike(game: Game, p: Player, t: Extract<WeaponTrait, { kind: 'twin' }>, m: Monster): void {
  const hit = playerHit(game, p, t.second, undefined, { target: m });
  const zone = zoneOf(p);
  game.projectiles.add(t.delay, () => {
    const map = m.zone ? game.dungeons.monstersOf(m.zone) : game.monsters;
    if (!map || map.get(m.id) !== m || m.hp <= 0 || p.dead || zoneOf(p) !== zone || m.zone !== zone) return;
    damageMonster(game, m, Math.max(1, hit.amount), { player: p, session: game.sessionOf(p.key) ?? null }, true, hit.crit, { elem: hit.elem });
  });
}

// ---------------------------------------------------------------- sunder (armor off the target)

const sundered = new WeakMap<Monster, { v: number; until: number }>();

function sunder(game: Game, m: Monster, perHit: number, max: number, sec: number): void {
  const now = game.world.simTime;
  sundered.set(m, { v: Math.min(max, sunderOf(m, now) + perHit), until: now + sec });
}

/** Armor points taken off `m` right now. */
export function sunderOf(m: Monster, now: number): number {
  const s = sundered.get(m);
  return s && s.until > now ? s.v : 0;
}

/** Random source of trait chances (tests swap it). */
let traitRandom: () => number = Math.random;
export function setTraitRandom(fn: (() => number) | null): void {
  traitRandom = fn ?? Math.random;
}

/** The trait of the usable held weapon. */
export function heldTrait(p: Player): WeaponTrait | null {
  return weaponStats(usableHeld(p)?.item ?? null).trait;
}

/**
 * Element of a basic hit with `held` (bestiary 2026-12-22): a staff's next shot of its fire / ice / lightning rotation, the holy staff
 * holy, the grimoire shadow, the wand lightning; everything else (bare hands, tools, melee, bows) physical.
 */
export function weaponElement(p: Player, held: ItemId | null): Element {
  const t = weaponStats(held).trait;
  switch (t?.kind) {
    case 'elements':
      return (['fire', 'ice', 'lightning'] as const)[traitState(p).element % 3]!;
    case 'mend':
      return 'holy';
    case 'spirit':
      return 'shadow';
    case 'focus':
      return 'lightning';
    default:
      return 'physical';
  }
}
