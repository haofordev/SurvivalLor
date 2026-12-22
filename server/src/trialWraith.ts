/**
 * Trial wraith (bestiary 2026-12-22, TRIAL_KIND): each night one comes for every eligible player, a character with an unfinished
 * 'boss' or 'elite' trial of a next class step (shared/awakening.ts evolveNeeds). It spawns WRAITH_MIN..MAX tiles away at the player's
 * level, goes only for that player, and fades at dawn or when they are gone (dungeon, logged out, dead, too far). When it dies the
 * player gets +1 boss and +1 elite on their trial counters and MASTERY_XP.boss mastery. Not saved: a restart loses tonight's wraiths.
 * Numbers chosen by Claude, not yet approved by the user.
 */
import { MASTERY_XP, MONSTERS, TRIAL_KIND, evolveNeeds, isNight, nextChoices } from '../../shared/index';
import type { Game } from './game';
import { giveMastery } from './mastery';
import type { Host } from './monsterai';
import type { Monster } from './monsters';
import type { Player } from './players';
import { trialAdd } from './trial';
import { round2 } from './util';

const WRAITH_MIN = 12;
const WRAITH_MAX = 16;
/** Gone when its player is farther than this. */
const WRAITH_LEASH = 40;
/** Not in the first part of the night (players get to their walls first). */
const WRAITH_AFTER = 0.15;

/** Night (world day number) → players who already had their wraith that night. */
const given = new WeakMap<Game, { day: number; keys: Set<string> }>();

/** Has an unfinished boss / elite trial on a next class step. */
export function wraithEligible(p: Player): boolean {
  if (!p.cls || p.dead) return false;
  for (const c of nextChoices(p.line, p.asc)) {
    const t = evolveNeeds(c, p.rank).trial;
    if (t && (t.kind === 'boss' || t.kind === 'elite') && (p.trial[t.kind] ?? 0) < t.n) return true;
  }
  return false;
}

/** monsters.ts spawn(), every zombie interval at night: a wraith for each eligible player that has none tonight. */
export function spawnTrialWraiths(game: Game, players: Player[]): void {
  const world = game.world;
  if (!isNight(world.t, game.dayFraction)) return;
  const frac = (world.t - game.dayFraction) / Math.max(1e-6, 1 - game.dayFraction);
  if (frac < WRAITH_AFTER) return;
  let g = given.get(game);
  if (!g || g.day !== world.day) given.set(game, (g = { day: world.day, keys: new Set() }));
  for (const p of players) {
    if (g.keys.has(p.key) || p.dungeon || !wraithEligible(p)) continue;
    let made: Monster | null = null;
    game.mobs.spawnAround(TRIAL_KIND, p.x, p.y, 1, WRAITH_MIN, WRAITH_MAX, {
      level: p.level,
      noTier: true,
      noBurn: true,
      minPlayerDist: 8,
      onSpawn: (m) => {
        made = m;
      },
    });
    const m = made as Monster | null;
    if (!m) continue;
    g.keys.add(p.key);
    m.trialKey = p.key;
    const s = game.sessionOf(p.key);
    if (s) game.toast(s, `👻 ${MONSTERS[TRIAL_KIND].name} đang tới tìm bạn! Hạ nó để tính vào thử thách tiến hóa.`);
  }
}

/** The wraith's AI (monsters.ts updateOne): after its player only. True = handled (always). */
export function trialWraithTick(game: Game, host: Host, m: Monster, dt: number): boolean {
  const p = m.trialKey ? game.players.get(m.trialKey) : undefined;
  const night = isNight(game.world.t, game.dayFraction);
  const d = p ? Math.hypot(p.x - m.x, p.y - m.y) : Infinity;
  if (!p || !night || p.dead || p.dungeon || !game.sessionOf(p.key)?.inWorld || d > WRAITH_LEASH) {
    game.monsters.delete(m.id);
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'summon', x: round2(m.x), y: round2(m.y) });
    return true;
  }
  if (!host.canHit(m, p)) {
    host.moveTo(m, p.x, p.y, host.speed(m) * dt * 0.5);
    return true;
  }
  game.mobs.engage(m, p, d, dt);
  return true;
}

/** Its death (whoever killed it): the trial counts for its player. */
export function onTrialWraithDeath(game: Game, m: Monster, _killer: Player | undefined): void {
  const p = m.trialKey ? game.players.get(m.trialKey) : undefined;
  if (!p || p.dead) return;
  trialAdd(game, p, 'boss');
  trialAdd(game, p, 'elite');
  giveMastery(game, p, MASTERY_XP.boss);
  const s = game.sessionOf(p.key);
  if (s) game.toast(s, `👻 Đã hạ ${MONSTERS[TRIAL_KIND].name}: +1 boss, +1 tinh anh cho thử thách tiến hóa`);
}
