/**
 * Status effects on the server (RPG overhaul 2026-12-18; rules in shared/status.ts): applying them with crowd-control
 * diminishing returns, ticking damage / heal over time, the druid's spirit companion, and thin helpers the monster AI
 * uses (move multiplier, stunned, taunt target).
 *
 * Choices (documented in docs/GAME_RULES.md §26):
 * - Players are never stunned or rooted: a stun / root aimed at a player becomes a slow of 0.5 (CC DR still applies).
 * - Bosses (isBossKind) take CC × BOSS_CC_MULT, and a stun on a boss becomes a slow of BOSS_STUN_AS_SLOW.
 * - Damage over time on players goes through the toughness talent and statuses (guard / iron), not defense (the dps
 *   was already scaled from a hit that went through defense), and never takes a player below 1 hp on its own.
 * - Damage over time on monsters credits the player who applied it (kill XP and drops), ignores armor (the dps was
 *   fixed from a hit that already went through armor).
 */
import {
  BOSS_CC_MULT,
  BOSS_STUN_AS_SLOW,
  CLASSES,
  SKILLS,
  SPIRIT_HIT_SEC,
  SPIRIT_RANGE,
  STATUSES,
  STATUS_TICK_SEC,
  addStatus,
  ccDuration,
  healAmount,
  pruneStatus,
  skillDamageType,
  statusDisabled,
  statusMoveMult,
  statusTakenMult,
  type StatusId,
  type StatusInst,
  type ClassId,
  type SkillDef,
} from '../../shared/index';
import { classIllnessMult } from './classes';
import { damageMonster, damagePlayer, isBossKind, playerHit } from './combat';
import type { Game } from './game';
import { monsterRadius, type Monster } from './monsters';
import { zoneOf, type Player } from './players';
import { maybeInfect } from './survival';
import { round2 } from './util';

export type StatusTarget = { kind: 'player'; p: Player } | { kind: 'monster'; m: Monster };

/** Players never lose control: a stun or root on a player becomes this slow. */
export const PLAYER_CC_AS_SLOW = 0.5;

/**
 * Puts status `id` on a target for `dur` seconds at `power`, from `src` (a player key, a monster id "m…", or '').
 * Returns false when the target is immune right now (CC diminishing returns) or nothing was applied.
 */
export function applyStatus(game: Game, target: StatusTarget, id: StatusId, dur: number, power: number, src: string): boolean {
  if (!(dur > 0) || !STATUSES[id]) return false;
  const now = game.world.simTime;
  let sid = id;
  let pow = power;
  let d = dur;
  if (target.kind === 'player') {
    if (target.p.dead) return false;
    if (target.p.guard && src.startsWith('m')) return false; // protected time: nothing from monsters
    if (sid === 'stun' || sid === 'root') {
      sid = 'slow';
      pow = PLAYER_CC_AS_SLOW;
    }
    // Round B healer passive: illnesses run out faster (CLASS_PASSIVES.healer.illness).
    if (sid === 'sick' || sid === 'infected') d *= classIllnessMult(target.p);
  } else {
    if (target.m.hp <= 0) return false;
    if (isBossKind(target.m.kind)) {
      if (STATUSES[sid].kind === 'cc') d *= BOSS_CC_MULT;
      if (sid === 'stun') {
        sid = 'slow';
        pow = BOSS_STUN_AS_SLOW;
      }
    }
  }
  const holder = target.kind === 'player' ? target.p : target.m;
  holder.cc ??= {};
  const mult = ccDuration(holder.cc, sid, now);
  const x = target.kind === 'player' ? target.p.x : target.m.x;
  const y = target.kind === 'player' ? target.p.y : target.m.y;
  const zone = target.kind === 'player' ? zoneOf(target.p) : target.m.zone;
  if (mult <= 0) {
    game.sendNear(x, y, { t: 'fx', kind: 'text', x: round2(x), y: round2(y - 0.8), text: 'Miễn khống chế' }, zone);
    return false;
  }
  d *= mult;
  holder.status ??= [];
  const kind = STATUSES[sid].kind;
  const inst: StatusInst = { id: sid, until: now + d, power: pow, src };
  if (kind === 'dot' || kind === 'hot') inst.next = now + STATUS_TICK_SEC;
  if (sid === 'spirit') inst.next = now + SPIRIT_HIT_SEC * 0.5;
  addStatus(holder.status, inst);
  if (target.kind === 'monster' && sid === 'taunted' && src) {
    target.m.tauntKey = src;
    target.m.tauntUntil = Math.max(target.m.tauntUntil ?? 0, now + d);
  }
  game.sendNear(x, y, { t: 'fx', kind: 'status', x: round2(x), y: round2(y), text: sid }, zone);
  // Survival 2026-12-18: a monster's bleed may infect the wound (survival.ts maybeInfect).
  if (target.kind === 'player' && sid === 'bleed' && src.startsWith('m')) maybeInfect(game, target.p);
  return true;
}

/** Removes the listed statuses from a player (antidote: poison, bleed, burn). Returns how many were removed. */
export function cleanseStatus(p: Player, ids: StatusId[]): number {
  const before = p.status.length;
  p.status = p.status.filter((s) => !ids.includes(s.id));
  return before - p.status.length;
}

function attackerOf(game: Game, src: string): { player: Player; session: ReturnType<Game['sessionOf']> | null } | undefined {
  if (!src || src.startsWith('m')) return undefined;
  const player = game.players.get(src);
  if (!player) return undefined;
  return { player, session: game.sessionOf(src) ?? null };
}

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
      damageMonster(game, m, s.power * STATUS_TICK_SEC, a ? { player: a.player, session: a.session ?? null } : undefined, true, false);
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
          damagePlayer(game, p, dmg, { by: s.id });
          p.lastCombatSim = now;
        }
      }
    } else if (kind === 'hot' && s.next !== undefined) {
      while (s.next <= now && s.next <= s.until + 1e-6) {
        s.next += STATUS_TICK_SEC;
        const gain = Math.min(p.eff.maxHp - p.hp, s.power * STATUS_TICK_SEC);
        if (gain > 0) {
          p.hp += gain;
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

/**
 * The spirit-type skill of a class line (spirit companion, beast call, auto turret, spirit wolf, raise dead): its range
 * and damage type drive the strikes. Latest class first; null = none. The skill actually cast last wins (Player.spiritSkill).
 */
export function spiritSkillOf(line: readonly ClassId[]): SkillDef | null {
  for (let i = line.length - 1; i >= 0; i--) {
    for (const id of CLASSES[line[i]].skills) if (SKILLS[id]?.selfStatus?.id === 'spirit') return SKILLS[id];
  }
  return null;
}

/**
 * A spirit's strike: damage × `mult` on the nearest monster within the spirit skill's range (SPIRIT_RANGE by default),
 * crossing fences. Magic spirits use MAGIC_BASE_DAMAGE without a magic weapon; ranged ones (hound, turret) the held weapon.
 */
function spiritStrike(game: Game, p: Player, mult: number): void {
  const sk = p.spiritSkill ? SKILLS[p.spiritSkill] : spiritSkillOf(p.line);
  const range = sk && sk.range > 0 ? sk.range : SPIRIT_RANGE;
  const type = sk ? skillDamageType(sk) : 'magic';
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
  const hit = playerHit(game, p, mult, undefined, { type, target: best, magicBase: type === 'magic' });
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'spirit', x: round2(p.x), y: round2(p.y - 0.6), x2: round2(best.x), y2: round2(best.y), dur: 0.25 }, zone);
  damageMonster(game, best, hit.amount, { player: p, session: game.sessionOf(p.key) ?? null }, true, hit.crit);
  p.lastCombatSim = game.world.simTime;
}

/** Healing by player `healer` (healMult) of `amount` base hp on `target`; returns hp actually healed. Sends fx heal. */
export function healPlayer(game: Game, healer: Player, target: Player, base: number): number {
  if (target.dead) return 0;
  const gain = Math.min(target.eff.maxHp - target.hp, healAmount(base, healer.power.healMult));
  if (gain <= 0) return 0;
  target.hp += gain;
  if (gain >= 1) game.sendNear(target.x, target.y, { t: 'fx', kind: 'heal', x: round2(target.x), y: round2(target.y), amount: Math.round(gain) }, zoneOf(target));
  return gain;
}

// ---------------------------------------------------------------- helpers for the monster AI

/** Move speed multiplier of a monster from its statuses (0 = stunned or rooted). */
export function monsterMoveMult(m: Monster, now: number): number {
  return statusMoveMult(m.status, now);
}

/** Stunned: cannot attack or move. */
export function monsterDisabled(m: Monster, now: number): boolean {
  return statusDisabled(m.status, now);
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

/** Skill rank mult of the spirit companion (exported for tests). */
export function spiritMult(rank: number): number {
  const t = SKILLS.spirit_companion.mult;
  return t[Math.max(0, Math.min(t.length - 1, rank - 1))];
}
