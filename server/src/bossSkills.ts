/**
 * Boss skills of open-world bosses (BOSS_SKILLS in shared/bossSkills.ts): Hộ vệ cổ đại (boss.ts) and Chúa ổ (nests.ts).
 * Every tick the boss AI calls tickBossSkills first: it lands warned hits and runs a cast or a charge in progress,
 * and while it returns true the boss does nothing else. Once the AI has a target it calls startBossSkill (summons,
 * rage, maybe a new skill; true = the boss is casting now). resetBossSkills when the boss heals to full.
 * Monster AI reads bossRage (enraged speed and attack rate) and bossReach (shared) in engage().
 */
import { BOSS_SKILLS, MONSTERS, type BossSkills, type MonsterKind } from '../../shared/index';
import { monsterHitsPlayer } from './combat';
import type { Game } from './game';
import { log } from './log';
import { phaseFor } from './monsterai';
import type { Monster } from './monsters';
import type { Player } from './players';
import { applyStatus, monsterMoveMult } from './status';
import { round2 } from './util';

/**
 * Boss phases (RPG overhaul 2026-12-18; phase = monsterai.ts phaseFor(hp fraction), 1 above 66%, 2 down to 33%, 3
 * below). BOSS_SKILLS keeps the base numbers; the phase decides which skills are on:
 * - nest_lord: P1 melee + charge; P2 adds ground slam and summons (at 66% and 40% hp); P3 enrage, slam radius ×
 *   bigSlam and every slam leaves a poison pool.
 * - guardian: P1 slam + charge; P2 adds rock volleys (`volley` rocks around the target); P3 summons (33%, 15%) and
 *   enrage.
 * Enrage starts with phase 3 (instead of BOSS_SKILLS enrage.below).
 */
interface PhaseRules {
  slamFrom: number;
  throwFrom: number;
  volley: number;
  summonAt: number[];
  bigSlam: number;
  poisonPool: boolean;
}
export const BOSS_PHASES: Partial<Record<MonsterKind, PhaseRules>> = {
  nest_lord: { slamFrom: 2, throwFrom: 99, volley: 1, summonAt: [0.66, 0.4], bigSlam: 1.35, poisonPool: true },
  guardian: { slamFrom: 1, throwFrom: 2, volley: 3, summonAt: [0.33, 0.15], bigSlam: 1, poisonPool: false },
};
/** Poison pool of a phase-3 slam: lasts POOL_SEC, poisons players inside every POOL_TICK s (dps = POOL_DPS × hit). */
export const POOL_SEC = 5;
const POOL_TICK = 1;
const POOL_DPS = 0.15;
const POOL_POISON_SEC = 3;
/** Extra rocks of a volley land this far (tiles) from the target. */
const VOLLEY_SPREAD = 1.8;

/** A warned hit: players within r of (x, y) at simTime `at` take dmg. pool: then a poison pool stays there. */
interface Zone {
  x: number;
  y: number;
  r: number;
  at: number;
  dmg: number;
  pool?: boolean;
}

interface Pool {
  x: number;
  y: number;
  r: number;
  until: number;
  next: number;
  dps: number;
}

interface SkillState {
  nextSlam: number;
  nextCharge: number;
  nextThrow: number;
  /** simTime of the last tick with a target: after a pause the first skills wait again (see FIGHT_GAP). */
  lastFight: number;
  zones: Zone[];
  /** Stands still until this simTime (slam wind-up, the short pause after a charge). */
  castUntil: number;
  /** Charge: winds up until `start`, then dashes to (x, y) until it gets there, is stuck, or `until`. */
  charge: { x: number; y: number; start: number; until: number; dashing: boolean; lastD: number; dmg: number; r: number } | null;
  /** How many of summon.at have been used. */
  summoned: number;
  enraged: boolean;
  pools: Pool[];
}

/** Seconds without a target after which the next fight starts with fresh skill timers. */
const FIGHT_GAP = 3;
/** After a charge lands the boss stands for this long: the moment to hit it back. */
const CHARGE_RECOVER = 0.5;
const NO_RAGE = { speed: 1, rate: 1 } as const;

const states = new WeakMap<Monster, SkillState>();

/** First skills a little after the fight starts. */
function freshTimers(st: SkillState, sk: BossSkills, now: number): void {
  st.nextSlam = now + (sk.slam?.every ?? 0) * 0.5;
  st.nextCharge = now + (sk.charge?.every ?? 0) * 0.4;
  st.nextThrow = now + (sk.throw?.every ?? 0) * 0.5;
}

function stateOf(m: Monster, sk: BossSkills, now: number): SkillState {
  let st = states.get(m);
  if (!st) {
    st = { nextSlam: 0, nextCharge: 0, nextThrow: 0, lastFight: now, zones: [], castUntil: 0, charge: null, summoned: 0, enraged: false, pools: [] };
    freshTimers(st, sk, now);
    states.set(m, st);
  }
  return st;
}

function telegraph(game: Game, x: number, y: number, r: number, dur: number): void {
  game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r, dur: round2(dur) });
}

function say(game: Game, m: Monster, text: string): void {
  game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1), text });
}

function hitPlayersIn(game: Game, m: Monster, players: Player[], x: number, y: number, r: number, dmg: number, by: string): void {
  game.minions.areaHit(m, x, y, r, dmg);
  // Boss skills: the boss hit cap (COMBAT.bossHitCapFraction, monsterHitsPlayer knows bosses).
  for (const p of players) if (!p.dead && !p.dungeon && Math.hypot(p.x - x, p.y - y) <= r) monsterHitsPlayer(game, m, p, dmg, by);
}

/** The boss's phase (m.phase, kept by monsterai.ts bossTick; from hp when missing). */
function phaseOf(m: Monster): number {
  return m.phase ?? phaseFor(m.hp / m.maxHp);
}

/** Forgets the boss's skill state (summons and rage come again): call when it heals to full. */
export function resetBossSkills(m: Monster): void {
  states.delete(m);
}

/** Speed and attack-rate multipliers of an enraged boss (1 for everything else). */
export function bossRage(m: Monster): { speed: number; rate: number } {
  const e = BOSS_SKILLS[m.kind]?.enrage;
  return e && states.get(m)?.enraged ? e : NO_RAGE;
}

/** The boss is enraged (MonsterState.enraged). */
export function isEnraged(m: Monster): boolean {
  return !!BOSS_SKILLS[m.kind]?.enrage && !!states.get(m)?.enraged;
}

/** Lands warned hits and runs a cast or a charge in progress. True = the boss is busy this tick (no other move). */
export function tickBossSkills(game: Game, m: Monster, players: Player[], dt: number): boolean {
  const sk = BOSS_SKILLS[m.kind];
  const st = states.get(m);
  if (!sk || !st) return false;
  const now = game.world.simTime;
  if (st.zones.length) {
    st.zones = st.zones.filter((z) => {
      if (now < z.at) return true;
      hitPlayersIn(game, m, players, z.x, z.y, z.r, z.dmg, `${m.kind} skill`);
      if (z.pool) {
        st.pools.push({ x: z.x, y: z.y, r: z.r, until: now + POOL_SEC, next: now, dps: (z.dmg / 1.5) * POOL_DPS });
        game.sendNear(z.x, z.y, { t: 'fx', kind: 'poison', x: round2(z.x), y: round2(z.y), r: z.r, dur: POOL_SEC });
      }
      return false;
    });
  }
  if (st.pools.length) {
    st.pools = st.pools.filter((pl) => {
      if (now >= pl.until) return false;
      if (now >= pl.next) {
        pl.next = now + POOL_TICK;
        for (const p of players) {
          if (p.dead || p.dungeon || Math.hypot(p.x - pl.x, p.y - pl.y) > pl.r) continue;
          applyStatus(game, { kind: 'player', p }, 'poison', POOL_POISON_SEC, pl.dps, m.id);
        }
      }
      return true;
    });
  }
  const c = st.charge;
  if (c && sk.charge) {
    if (now < c.start) return true; // winding up
    const d = Math.hypot(c.x - m.x, c.y - m.y);
    // Arrived, out of time, or no longer getting closer (something in the way): the charge lands where it is.
    if (d > 0.35 && now < c.until && (!c.dashing || d < c.lastD - 0.05)) {
      c.dashing = true;
      c.lastD = d;
      game.mobs.moveTo(m, c.x, c.y, sk.charge.speed * dt * monsterMoveMult(m, now));
      return true;
    }
    st.charge = null;
    st.castUntil = now + CHARGE_RECOVER;
    hitPlayersIn(game, m, players, m.x, m.y, c.r, c.dmg, `${m.kind} charge`);
    say(game, m, '💥');
    return true;
  }
  return now < st.castUntil;
}

/**
 * The boss fights `target` (center distance `dist`) this tick: summons and rage at their HP thresholds, then maybe a
 * new skill. True = it started a cast (it stands or dashes; the caller does not move or attack this tick).
 */
export function startBossSkill(game: Game, m: Monster, target: Player, dist: number): boolean {
  const sk = BOSS_SKILLS[m.kind];
  if (!sk) return false;
  const now = game.world.simTime;
  const st = stateOf(m, sk, now);
  if (now - st.lastFight > FIGHT_GAP) freshTimers(st, sk, now);
  st.lastFight = now;
  const def = MONSTERS[m.kind];
  const hit = def.damage * m.dmgMult;
  const frac = m.hp / m.maxHp;
  const phase = phaseOf(m);
  const rules = BOSS_PHASES[m.kind];
  const summonAt = rules ? rules.summonAt : sk.summon?.at ?? [];

  if (sk.summon) {
    while (st.summoned < summonAt.length && frac <= summonAt[st.summoned]) {
      st.summoned++;
      const n = game.mobs.spawnAround(sk.summon.kind, m.x, m.y, sk.summon.count, 2, 4, {
        noBurn: true,
        minionOf: m.id,
        level: m.baseLv,
        onSpawn: (z) => game.sendNear(z.x, z.y, { t: 'fx', kind: 'summon', x: round2(z.x), y: round2(z.y) }),
      });
      say(game, m, '📯 Gọi quân!');
      log(`${def.name} summoned ${n} ${sk.summon.kind}`);
    }
  }
  if (sk.enrage && !st.enraged && (rules ? phase >= 3 : frac <= sk.enrage.below)) {
    st.enraged = true;
    say(game, m, '😡 Cuồng nộ!');
  }
  const rate = st.enraged && sk.enrage ? sk.enrage.rate : 1;

  const slam = sk.slam;
  if (slam && phase >= (rules?.slamFrom ?? 1) && now >= st.nextSlam) {
    const big = rules && phase >= 3 ? rules.bigSlam : 1;
    const radius = slam.radius * big;
    if (dist <= radius + 0.5) {
      st.nextSlam = now + slam.every / rate;
      st.zones.push({ x: m.x, y: m.y, r: radius, at: now + slam.delay, dmg: hit * slam.mult, pool: !!rules?.poisonPool && phase >= 3 });
      st.castUntil = now + slam.delay;
      telegraph(game, m.x, m.y, radius, slam.delay);
      say(game, m, '⚠ Đập đất!');
      return true;
    }
  }
  const charge = sk.charge;
  if (charge && now >= st.nextCharge && dist >= charge.minDist && dist <= charge.maxDist) {
    st.nextCharge = now + charge.every / rate;
    const travel = dist / charge.speed;
    st.charge = {
      x: target.x,
      y: target.y,
      start: now + charge.delay,
      until: now + charge.delay + travel + 0.6,
      dashing: false,
      lastD: Infinity,
      dmg: hit * charge.mult,
      r: charge.radius,
    };
    m.a = Math.atan2(target.y - m.y, target.x - m.x);
    telegraph(game, target.x, target.y, charge.radius, charge.delay + travel);
    say(game, m, '⚡ Lao tới!');
    return true;
  }
  const thr = sk.throw;
  if (thr && phase >= (rules?.throwFrom ?? 1) && now >= st.nextThrow && dist >= thr.minDist && dist <= thr.maxDist) {
    st.nextThrow = now + thr.every / rate;
    // A volley (phase 2+ guardian): the first rock at the target, the others around it.
    const n = rules ? rules.volley : 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = i === 0 ? 0 : VOLLEY_SPREAD;
      const x = target.x + Math.cos(a) * off;
      const y = target.y + Math.sin(a) * off;
      const delay = thr.delay + i * 0.25;
      st.zones.push({ x, y, r: thr.radius, at: now + delay, dmg: hit * thr.mult });
      telegraph(game, x, y, thr.radius, delay);
      // The rock flies for the whole warning and lands with it.
      game.sendNear(m.x, m.y, { t: 'fx', kind: 'rock', x: round2(m.x), y: round2(m.y), x2: round2(x), y2: round2(y), dur: round2(delay) });
    }
    // Throwing does not stop it.
  }
  return false;
}
