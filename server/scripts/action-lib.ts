/** Helpers of the tests for action combat (server/src/action.ts): one attack from start to landing, without the rest of the world. */
import { MOVESET, weaponStats } from '../../shared/index';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

type ActionModule = typeof import('../src/action');

export function attacker(act: ActionModule) {
  /** Runs only the action clock (and the arrows of target skills). */
  const run = (game: Game, sec: number): void => {
    for (let t = 0; t < sec - 1e-9; t += 0.05) {
      game.world.simTime += 0.05;
      act.updateActions(game, 0.05);
      game.projectiles.update();
    }
  };
  /**
   * One accepted attack toward `m` that has landed when it returns; the damage done to `m`. charge: 0..1 of a charge weapon.
   * heavy: the charged attack. combo: go on with the sequence of the last attack instead of starting over.
   */
  const attack = (game: Game, s: Session, p: Player, m: Monster, o: { charge?: number; heavy?: boolean; combo?: boolean; a?: number } = {}): number => {
    const now = game.world.simTime;
    const rt0 = act.rtOf(p);
    const next = o.combo ? rt0.next : 0;
    act.resetAction(p);
    act.updateActions(game, 0); // the item in the hand is known now
    const rt = act.rtOf(p);
    rt.next = next;
    rt.comboUntil = now + 1;
    p.stamina = Math.max(p.stamina, p.eff.maxStamina);
    if (o.charge !== undefined || o.heavy) {
      rt.st = { kind: 'charge', start: now - 10, hitAt: now, hitEnd: now, end: Infinity };
      rt.chargeAt = now - 10;
    }
    const hp = m.hp;
    game.handleMessage(s, { t: 'attack', a: o.a ?? Math.atan2(m.y - p.y, m.x - p.x), ...(o.charge === undefined ? {} : { charge: o.charge }), ...(o.heavy ? { heavy: 1 } : {}) });
    const ranged = !!weaponStats(p.inv[p.sel]?.item ?? null).ranged;
    for (let i = 0; i < 40 && act.rtOf(p).swing; i++) run(game, 0.05);
    if (ranged) run(game, 1);
    return hp - m.hp;
  };
  return { run, attack, moves: MOVESET };
}
