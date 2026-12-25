/**
 * Status effects on the server (rules in shared/status.ts): applying them with crowd-control diminishing returns, ticking damage / heal over
 * time, the spirit companion, healing, absorb shields, stealth and empowered hits, and thin helpers the monster AI uses (move multiplier,
 * stunned, taunt target, who can be targeted).
 *
 * - Players are never stunned, rooted or frozen: such a status aimed at a player becomes a slow of 0.5 (diminishing returns still apply).
 * - Bosses (isBossKind) take CC × BOSS_CC_MULT; a stun or freeze on a boss becomes a slow of BOSS_STUN_AS_SLOW, but still counts as that
 *   status for skills that do more to stunned / frozen targets (hasStatusOf).
 * - One cast (CastCc) counts once for the diminishing returns: later pulses or hits of it only refresh.
 * - PassiveMods statusDur and dot of the player who puts it on a monster are applied here.
 * - Damage over time on players goes through the toughness talent and statuses, not defense (the dps was already scaled from a hit that went
 *   through defense), and never takes a player below 1 hp on its own. On monsters it credits the player who applied it and ignores armor.
 * - A shield (Player.shield) absorbs monster hits and damage over time; a new one keeps the larger amount and the later end.
 * - Stealth: monsters except bosses lose the player. It ends on a normal attack or a skill that harms monsters, which hits × (1 + power).
 */
import { submerged } from './breath';
import {
  MONSTERS,
  UNDERWATER_BURN,
  BOSS_CC_MULT,
  BOSS_STUN_AS_SLOW,
  SKILLS,
  STATUSES,
  STATUS_TICK_SEC,
  addStatus,
  atRank,
  ccDuration,
  ccGroup,
  hasStatus,
  healAmount,
  pruneStatus,
  skillDamageType,
  statusDisabled,
  statusMoveMult,
  statusPower,
  statusTakenMult,
  weaponDamageType,
  weaponStats,
  type SkillFx,
  type SkillStatus,
  type StatusId,
  type StatusInst,
  type Element,
} from '../../shared/index';
import { classIllnessMult } from './classes';
import { damageMonster, damagePlayer, isBossKind, landHit, playerHit } from './combat';
import type { Game } from './game';
import { monsterRadius, type Monster } from './monsters';
import { usableHeld, zoneOf, type Player } from './players';
import { untouchable } from './protection';
import { resourceEvent } from './resource';
import { maybeInfect } from './survival';
import { trialAdd } from './trial';
import { round2 } from './util';

export type StatusTarget = { kind: 'player'; p: Player } | { kind: 'monster'; m: Monster };

/** Players never lose control: a stun, root or freeze on a player becomes this slow. */
export const PLAYER_CC_AS_SLOW = 0.5;
/** Seconds between strikes of the spirit companion. */
const SPIRIT_HIT_SEC = 1;

/** One skill cast: what it already did to each target's diminishing returns (duration multiplier per CC group). */
export type CastCc = Map<object, Partial<Record<'hard' | 'slow', number>>>;

/** Stun / freeze put on a boss (it is only slowed): still counts as that status until then. */
const bossCc = new WeakMap<Monster, Partial<Record<StatusId, number>>>();

/** The monster has the status, or is a boss that would have it. */
export function hasStatusOf(m: Monster, id: StatusId, now: number): boolean {
  return hasStatus(m.status, id, now) || (bossCc.get(m)?.[id] ?? -1e9) > now;
}

/** A status source that is a monster (ids m1, m2…; a player may be called "mai"). */
function fromMonster(game: Game, src: string): boolean {
  return /^m\d+$/.test(src) && !game.players.has(src);
}

/**
 * Puts status `id` on a target for `dur` seconds at `power`, from `src` (a player key, a monster id "m…", or '').
 * Returns false when the target is immune right now (CC diminishing returns) or nothing was applied.
 */
export function applyStatus(game: Game, target: StatusTarget, id: StatusId, dur: number, power: number, src: string, cast?: CastCc): boolean {
  if (!(dur > 0) || !STATUSES[id]) return false;
  const now = game.world.simTime;
  let sid = id;
  let pow = power;
  let d = dur;
  let asCc: StatusId | undefined;
  if (target.kind === 'player') {
    if (target.p.dead) return false;
    if (target.p.guard && fromMonster(game, src)) return false; // protected time: nothing from monsters
    if (sid === 'stun' || sid === 'root' || sid === 'freeze') {
      sid = 'slow';
      pow = PLAYER_CC_AS_SLOW;
    }
    if (sid === 'sick' || sid === 'infected') d *= classIllnessMult(target.p);
  } else {
    if (target.m.hp <= 0) return false;
    const by = game.players.get(src);
    if (by) {
      game.party.noteSupport(by.key); // taunts, debuffs
      d *= Math.max(0.2, 1 + (by.power.mods.statusDur ?? 0));
      if (STATUSES[sid].kind === 'dot') pow *= Math.max(0, 1 + (by.power.mods.dot ?? 0));
    }
    if (isBossKind(target.m.kind)) {
      if (STATUSES[sid].kind === 'cc') d *= BOSS_CC_MULT;
      if (sid === 'stun' || sid === 'freeze') {
        asCc = sid;
        sid = 'slow';
        pow = BOSS_STUN_AS_SLOW;
      }
    }
  }
  // Fire goes out in the open water.
  if (sid === 'burn' && (target.kind === 'player' ? submerged(target.p) : !target.m.zone && submerged(target.m))) d *= UNDERWATER_BURN;
  const holder = target.kind === 'player' ? target.p : target.m;
  holder.cc ??= {};
  const group = ccGroup(sid);
  const seen = group ? cast?.get(holder)?.[group] : undefined;
  const mult = seen ?? ccDuration(holder.cc, sid, now);
  if (cast && group && seen === undefined) cast.set(holder, { ...cast.get(holder), [group]: mult });
  const x = target.kind === 'player' ? target.p.x : target.m.x;
  const y = target.kind === 'player' ? target.p.y : target.m.y;
  const zone = target.kind === 'player' ? zoneOf(target.p) : target.m.zone;
  if (mult <= 0) {
    if (seen === undefined) game.sendNear(x, y, { t: 'fx', kind: 'text', x: round2(x), y: round2(y - 0.8), text: 'Miễn khống chế' }, zone);
    return false;
  }
  d *= mult;
  if (asCc && target.kind === 'monster') bossCc.set(target.m, { ...bossCc.get(target.m), [asCc]: now + d });
  holder.status ??= [];
  const kind = STATUSES[sid].kind;
  const inst: StatusInst = { id: sid, until: now + d, power: pow, src };
  if (kind === 'dot' || kind === 'hot') inst.next = now + STATUS_TICK_SEC;
  if (sid === 'spirit') inst.next = now + SPIRIT_HIT_SEC * 0.5;
  const had = hasStatus(holder.status, sid, now);
  addStatus(holder.status, inst);
  if (target.kind === 'monster' && sid === 'taunted' && src) {
    target.m.tauntKey = src;
    target.m.tauntUntil = Math.max(target.m.tauntUntil ?? 0, now + d);
  }
  if (!had) game.sendNear(x, y, { t: 'fx', kind: 'status', x: round2(x), y: round2(y), text: sid }, zone);
  // Survival 2026-12-18: a monster's bleed may infect the wound (survival.ts maybeInfect).
  if (target.kind === 'player' && sid === 'bleed' && fromMonster(game, src)) maybeInfect(game, target.p);
  return true;
}

/** A skill's status on a monster it hit for `hit` damage (damage over time: power × the hit per second). */
export function statusOnMonster(game: Game, p: Player, st: { id: StatusId; dur: number | number[]; power: number | number[] }, rank: number, m: Monster, hit: number, cast?: CastCc): void {
  if (m.hp <= 0) return;
  const at = (v: number | number[]): number => (typeof v === 'number' ? v : atRank(v, rank));
  const power = at(st.power) * (STATUSES[st.id].kind === 'dot' ? Math.max(1, hit) : 1);
  applyStatus(game, { kind: 'monster', m }, st.id, at(st.dur), power, p.key, cast);
}

/** Power of a status a class gives to `target`: heal over time is written as a fraction of max hp per second. */
export function selfPower(target: Player, id: StatusId, power: number): number {
  return STATUSES[id].kind === 'hot' ? power * target.eff.maxHp : power;
}

/** Takes every instance of a status off a monster (a detonating skill, a broken freeze). */
export function dropMonsterStatus(m: Monster, id: StatusId): void {
  if (m.status) m.status = m.status.filter((s) => s.id !== id);
  const b = bossCc.get(m);
  if (b) delete b[id];
}

/** Removes the listed statuses from a player (antidote: poison, bleed, burn). Returns how many were removed. */
export function cleanseStatus(p: Player, ids: StatusId[]): number {
  const before = p.status.length;
  p.status = p.status.filter((s) => !ids.includes(s.id));
  return before - p.status.length;
}

function attackerOf(game: Game, src: string): { player: Player; session: ReturnType<Game['sessionOf']> | null } | undefined {
  const player = game.players.get(src);
  if (!player) return undefined;
  return { player, session: game.sessionOf(src) ?? null };
}

/** Element of a damage over time on a monster (bestiary resistances; burn also stops regeneration). */
const DOT_ELEMENT: Partial<Record<StatusId, Element>> = { burn: 'fire', poison: 'poison', bleed: 'physical', curse: 'shadow' };

/** Per tick for every live monster (world and dungeon AI loops): dot damage, then prune ended statuses. */
export function tickMonsterStatus(game: Game, m: Monster, now: number): void {
  const list = m.status;
  if (!list || !list.length) return;
  for (const s of [...list]) {
    if (m.hp <= 0) return;
    if (STATUSES[s.id].kind !== 'dot' || s.next === undefined) continue;
    while (s.next !== undefined && s.next <= now && s.next <= s.until + 1e-6 && m.hp > 0) {
      s.next += STATUS_TICK_SEC;
      const a = attackerOf(game, s.src);
      const elem = DOT_ELEMENT[s.id] ?? 'physical';
      const dealt = damageMonster(game, m, s.power * STATUS_TICK_SEC, a ? { player: a.player, session: a.session ?? null } : undefined, true, false, { elem, raw: true });
      if (a && dealt > 0) resourceEvent(game, a.player, 'statusTick');
    }
  }
  if (m.status) pruneStatus(m.status, now);
  if (m.tauntUntil !== undefined && m.tauntUntil <= now) {
    m.tauntKey = undefined;
    m.tauntUntil = undefined;
  }
}

/** Per tick for every live player: dot (never below 1 hp), regen, spirit companion strikes, then prune. */
export function tickPlayerStatus(game: Game, p: Player, now: number): void {
  if (p.shield && (p.shield.until <= now || p.dead)) p.shield = null;
  if (p.empower && p.empower.until <= now) p.empower = null;
  const list = p.status;
  if (!list.length || p.dead) {
    if (p.dead && list.length) p.status = [];
    return;
  }
  const zone = zoneOf(p);
  for (const s of [...list]) {
    const kind = STATUSES[s.id].kind;
    if (kind === 'dot' && s.next !== undefined) {
      while (s.next <= now && s.next <= s.until + 1e-6 && !p.dead) {
        s.next += STATUS_TICK_SEC;
        const dmg = Math.min(s.power * STATUS_TICK_SEC * p.eff.damageTakenMult * statusTakenMult(p.status, now), p.hp - 1);
        if (dmg > 0) {
          damagePlayer(game, p, dmg, { by: s.id, dot: true });
          p.lastCombatSim = now;
        }
      }
    } else if (kind === 'hot' && s.next !== undefined) {
      while (s.next <= now && s.next <= s.until + 1e-6) {
        s.next += STATUS_TICK_SEC;
        const gain = Math.min(p.eff.maxHp - p.hp, s.power * STATUS_TICK_SEC);
        if (gain > 0) {
          p.hp += gain;
          const by = game.players.get(s.src);
          if (by) trialAdd(game, by, 'healed', gain);
          if (gain >= 1) game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(gain) }, zone);
        }
      }
    } else if (s.id === 'spirit' && s.next !== undefined && s.until > now) {
      while (s.next <= now) {
        s.next += SPIRIT_HIT_SEC;
        spiritStrike(game, p, s.power);
      }
    }
  }
  pruneStatus(p.status, now);
}

/** One strike of the spirit companion: `mult` × the hit of the skill that called it, on the nearest monster within that skill's range. */
function spiritStrike(game: Game, p: Player, mult: number): void {
  const sk = p.spiritSkill ? SKILLS[p.spiritSkill] : undefined;
  if (!sk) return;
  const range = sk.range;
  const type = skillDamageType(sk, weaponDamageType(weaponStats(usableHeld(p)?.item ?? null)));
  const zone = zoneOf(p);
  const map = zone ? game.dungeons.monstersOf(zone) : game.monsters;
  if (!map) return;
  let best: Monster | null = null;
  let bestD = Infinity;
  for (const m of map.values()) {
    if (m.hp <= 0 || m.hidden) continue;
    const d = Math.hypot(m.x - p.x, m.y - p.y) - monsterRadius(m.kind);
    if (d <= range && d < bestD) {
      best = m;
      bestD = d;
    }
  }
  if (!best) return;
  const hit = playerHit(game, p, mult, undefined, { type, target: best, magicBase: type === 'magic', skill: true, element: 'nature' });
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'spirit', x: round2(p.x), y: round2(p.y - 0.6), x2: round2(best.x), y2: round2(best.y), dur: 0.25 }, zone);
  landHit(game, p, best, hit, { skill: true });
}

/** Healing by player `healer` (healMult) of `amount` base hp on `target`; returns hp actually healed. Sends fx heal. */
export function healPlayer(game: Game, healer: Player, target: Player, base: number): number {
  if (target.dead) return 0;
  return addHp(game, healer, target, healAmount(base, healer.power.healMult));
}

/** Gives `hp` to `target` as it is (leech, passives), credited to `healer`. Returns hp actually healed. */
export function addHp(game: Game, healer: Player, target: Player, hp: number): number {
  const gain = target.dead ? 0 : Math.min(target.eff.maxHp - target.hp, hp);
  if (!(gain > 0)) return 0;
  trialAdd(game, healer, 'healed', gain);
  if (healer !== target) {
    game.party.noteSupport(healer.key);
    game.gods.deed(healer, 'heal_other', gain / (0.2 * target.eff.maxHp));
  }
  target.hp += gain;
  if (gain >= 1) game.sendNear(target.x, target.y, { t: 'fx', kind: 'heal', x: round2(target.x), y: round2(target.y), amount: Math.round(gain) }, zoneOf(target));
  return gain;
}

// ---------------------------------------------------------------- shields, stealth, empowered hits

/** Puts an absorb shield of `hp` on `p` for `sec` seconds: the larger amount and the later end win. */
export function addShield(game: Game, p: Player, hp: number, sec: number, skin?: SkillFx): void {
  if (p.dead || !(hp > 0)) return;
  p.shield = { hp: Math.max(hp, p.shield?.hp ?? 0), until: Math.max(game.world.simTime + sec, p.shield?.until ?? 0) };
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'shield', x: round2(p.x), y: round2(p.y), ...(skin ? { skin } : {}) }, zoneOf(p));
}

/** Lets the shield take `amount`; returns what gets through. */
export function absorb(game: Game, p: Player, amount: number): number {
  const sh = p.shield;
  if (!sh || sh.until <= game.world.simTime) return amount;
  const taken = Math.min(sh.hp, amount);
  sh.hp -= taken;
  if (sh.hp <= 1e-6) p.shield = null;
  return amount - taken;
}

/** Ends stealth because `p` attacks; returns its damage bonus (0 = was not hidden). */
export function breakStealth(game: Game, p: Player): number {
  const bonus = statusPower(p.status, 'stealth', game.world.simTime);
  if (hasStatus(p.status, 'stealth', game.world.simTime)) cleanseStatus(p, ['stealth']);
  return bonus;
}

/** What a normal attack gets on top: out of stealth, and the waiting `empower` skill (both are used up). */
export interface Opener {
  mult: number;
  rank: number;
  status?: SkillStatus;
}
export function takeOpener(game: Game, p: Player): Opener {
  const e = p.empower && p.empower.until > game.world.simTime ? p.empower : null;
  p.empower = null;
  return { mult: (1 + breakStealth(game, p)) * (e?.mult ?? 1), rank: e?.rank ?? 1, status: e?.status };
}

// ---------------------------------------------------------------- helpers for the monster AI

/** Whether `m` may pick `p` as a target now: alive, not protected, and not hidden from it by stealth (bosses see through it). */
export function canBeTargeted(p: Player, m: Monster, now: number): boolean {
  if (untouchable(p)) return false;
  if (isBossKind(m.kind)) return true;
  if (hasStatus(p.status, 'stealth', now)) return false;
  // Blessings (blessings.ts): a duel, peace with beasts, the veil of night. What was sent after the player or a home ignores the last two.
  const g = p.gods;
  if (g.duel && g.duel.until > now && g.duel.mob !== m.id) return false;
  if (m.huntKey || m.raidCoreId || m.provokeKey === p.key) return true;
  const def = MONSTERS[m.kind];
  if (g.blessing === 'beast_peace' && def.family === 'beast' && !m.tier) return false;
  return !(g.blessing === 'night_veil' && g.veil && m.targetKey !== p.key && m.ai !== 'chase' && m.ai !== 'attack' && Math.hypot(p.x - m.x, p.y - m.y) > def.aggroRange / 2);
}

/** Move speed multiplier of a monster from its statuses (0 = stunned or rooted). */
export function monsterMoveMult(m: Monster, now: number): number {
  return statusMoveMult(m.status, now);
}

/** Stunned, frozen or staggered (action.ts): cannot attack or move. */
export function monsterDisabled(m: Monster, now: number): boolean {
  return statusDisabled(m.status, now) || (m.stagUntil ?? 0) > now;
}

/** The player key a taunted monster must attack, while the taunt lasts. */
export function tauntTarget(m: Monster, now: number): string | undefined {
  return m.tauntKey && (m.tauntUntil ?? 0) > now ? m.tauntKey : undefined;
}

/** The SelfState.status list of a player. */
export function selfStatusList(p: Player, now: number): { id: StatusId; sec: number; power: number }[] | undefined {
  const out: { id: StatusId; sec: number; power: number }[] = [];
  for (const s of p.status) {
    if (s.until <= now) continue;
    // One line per buff: the strongest one works (a potion and a skill may both be running).
    if (STATUSES[s.id].kind === 'buff' && p.status.some((x) => x !== s && x.id === s.id && x.until > now && (x.power > s.power || (x.power === s.power && x.until > s.until)))) continue;
    out.push({ id: s.id, sec: Math.ceil((s.until - now) * 10) / 10, power: round2(s.power) });
  }
  return out.length ? out : undefined;
}
