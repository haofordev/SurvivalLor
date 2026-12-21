/**
 * The awakening wheels on the server (rules and physics: shared/wheel.ts). C2S spin: open → hold → release, twice: class
 * rank, then talent. The server's own clock decides start angle and speed; the slice under the pointer when the disc stops
 * is the result. It is saved before S2C wheel goes out, so closing the tab can never re-roll.
 *
 * A spin stays pending until it is made (Player.wheel null while the character has a class), so it can be put off, survives
 * a reconnect, and characters that got a class without ever spinning can still spin.
 */
import {
  PROTECT,
  RANK_SLICES,
  TALENT_SLICES,
  idleAngle,
  maxTier,
  restAngle,
  sliceAt,
  spinSpeed,
  talentLabel,
  tierIndex,
  type SpinStage,
  type Tier,
} from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { refreshEffects, spinStage, type Player } from './players';
import { applyWheel } from './progression';
import { protect, tryProtect } from './protection';

/** Results of this rank or higher are announced in chat, once the player has seen them. */
const ANNOUNCE_RANK: Tier = 'A';

/** C2S spin { do }. `now` = milliseconds of the server clock (tests pass their own). */
export async function handleSpin(game: Game, s: Session, p: Player, act: unknown, now = performance.now()): Promise<void> {
  if (act === 'close') {
    p.spin = null;
    if (p.guard?.kind === 'wheel') protect(game, p, 'grace', PROTECT.GRACE_SEC);
    return;
  }
  const stage = spinStage(p);
  if (!stage || p.dead) return;
  if (act === 'open') {
    p.spin = { openAt: now, holdAt: null };
    if (!p.guard) tryProtect(game, s, p, 'wheel', PROTECT.WHEEL_SEC, 'quay');
    return;
  }
  const spin = p.spin;
  if (!spin) return;
  if (act === 'hold') {
    spin.holdAt ??= now;
    return;
  }
  if (act !== 'release' || spin.holdAt === null) return;
  p.spin = null;
  const start = idleAngle(now - spin.openAt);
  const speed = spinSpeed(now - spin.holdAt);
  await land(game, s, p, stage, start, speed);
}

async function land(game: Game, s: Session, p: Player, stage: SpinStage, start: number, speed: number): Promise<void> {
  const rot = restAngle(start, speed);
  if (stage === 'rank') {
    const tier = sliceAt(RANK_SLICES, rot).id;
    p.wheelTier = tier;
    p.rank = p.rank ? maxTier(p.rank, tier) : tier;
    refreshEffects(p);
    log(`${p.name} spun class rank ${tier}`);
    await game.save(false, `spin ${p.name}`);
    game.send(s, { t: 'wheel', stage, start, speed, tier });
    return;
  }
  const tier = p.wheelTier!;
  const talent = sliceAt(TALENT_SLICES, rot).id;
  applyWheel(p, { talent, tier });
  log(`${p.name} spun talent ${talent} ${tier}`);
  await game.save(false, `spin ${p.name}`);
  game.send(s, { t: 'wheel', stage, start, speed, tier, talent });
}

/** C2S wheelSeen: the final result was shown. */
export function handleWheelSeen(game: Game, p: Player): void {
  if (!p.wheel || p.wheelSeen) return;
  p.wheelSeen = true;
  if (p.guard?.kind === 'wheel') protect(game, p, 'grace', PROTECT.GRACE_SEC);
  const { talent, tier } = p.wheel;
  if (tierIndex(tier) >= tierIndex(ANNOUNCE_RANK)) game.systemChat(`🎡 ${p.display} quay được bậc lớp ${tier}, thiên phú ${talentLabel(talent, tier)}!`);
}
