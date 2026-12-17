/**
 * Boss skills of open-world bosses (BOSS_SKILLS in shared/bossSkills.ts): Hộ vệ cổ đại (boss.ts) and Chúa ổ (nests.ts).
 * Every tick the boss AI calls tickBossSkills first: it lands warned hits and runs a cast or a charge in progress,
 * and while it returns true the boss does nothing else. Once the AI has a target it calls startBossSkill (summons,
 * rage, maybe a new skill; true = the boss is casting now). resetBossSkills when the boss heals to full.
 * Monster AI reads bossRage (enraged speed and attack rate) and bossReach (shared) in engage().
 */
import { BOSS_SKILLS, MONSTERS, type BossSkills } from '../../shared/index';
import { damagePlayer } from './combat';
import type { Game } from './game';
import { log } from './log';
import type { Monster } from './monsters';
import type { Player } from './players';
import { round2 } from './util';

/** A warned hit: players within r of (x, y) at simTime `at` take dmg. */
interface Zone {
  x: number;
  y: number;
  r: number;
  at: number;
  dmg: number;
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
    st = { nextSlam: 0, nextCharge: 0, nextThrow: 0, lastFight: now, zones: [], castUntil: 0, charge: null, summoned: 0, enraged: false };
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

function hitPlayersIn(game: Game, players: Player[], x: number, y: number, r: number, dmg: number, by: string): void {
  // Boss skills: the boss hit cap (COMBAT.bossHitCapFraction).
  for (const p of players) if (!p.dead && !p.dungeon && Math.hypot(p.x - x, p.y - y) <= r) damagePlayer(game, p, dmg, { fromMonster: true, boss: true, by });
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
      hitPlayersIn(game, players, z.x, z.y, z.r, z.dmg, `${m.kind} skill`);
      return false;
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
      game.mobs.moveTo(m, c.x, c.y, sk.charge.speed * dt);
      return true;
    }
    st.charge = null;
    st.castUntil = now + CHARGE_RECOVER;
    hitPlayersIn(game, players, m.x, m.y, c.r, c.dmg, `${m.kind} charge`);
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

  if (sk.summon) {
    while (st.summoned < sk.summon.at.length && frac <= sk.summon.at[st.summoned]) {
      st.summoned++;
      const n = game.mobs.spawnAround(sk.summon.kind, m.x, m.y, sk.summon.count, 2, 4, {
        noBurn: true,
        onSpawn: (z) => game.sendNear(z.x, z.y, { t: 'fx', kind: 'summon', x: round2(z.x), y: round2(z.y) }),
      });
      say(game, m, '📯 Gọi quân!');
      log(`${def.name} summoned ${n} ${sk.summon.kind}`);
    }
  }
  if (sk.enrage && !st.enraged && frac <= sk.enrage.below) {
    st.enraged = true;
    say(game, m, '😡 Cuồng nộ!');
  }
  const rate = st.enraged && sk.enrage ? sk.enrage.rate : 1;

  const slam = sk.slam;
  if (slam && now >= st.nextSlam && dist <= slam.radius + 0.5) {
    st.nextSlam = now + slam.every / rate;
    st.zones.push({ x: m.x, y: m.y, r: slam.radius, at: now + slam.delay, dmg: hit * slam.mult });
    st.castUntil = now + slam.delay;
    telegraph(game, m.x, m.y, slam.radius, slam.delay);
    say(game, m, '⚠ Đập đất!');
    return true;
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
  if (thr && now >= st.nextThrow && dist >= thr.minDist && dist <= thr.maxDist) {
    st.nextThrow = now + thr.every / rate;
    st.zones.push({ x: target.x, y: target.y, r: thr.radius, at: now + thr.delay, dmg: hit * thr.mult });
    telegraph(game, target.x, target.y, thr.radius, thr.delay);
    // The rock flies for the whole warning and lands with it.
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'rock', x: round2(m.x), y: round2(m.y), x2: round2(target.x), y2: round2(target.y), dur: round2(thr.delay) });
    // Throwing does not stop it.
  }
  return false;
}
