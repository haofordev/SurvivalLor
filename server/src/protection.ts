/**
 * Protected time on the server (rules and numbers: shared/protection.ts). Runtime only: Player.guard is never saved, entering
 * the world starts it again when the look or the wheel result is still open.
 *
 * Where it counts: damagePlayer (combat.ts) and harmful statuses (status.ts) do nothing; monster targeting asks untouchable();
 * updateVitals (players.ts) skips hunger, thirst and fatigue; handleMessage (game.ts) ends it when the player acts.
 */
import { PROTECT, type ProtectKind, type ProtectView } from '../../shared/index';
import { sinceCombat } from './classes';
import type { Game, Session } from './game';
import { awakenReady, spinStage, type Player } from './players';

export interface Guard {
  kind: ProtectKind;
  /** simTime; Infinity = until the choice is made. */
  until: number;
  x: number;
  y: number;
}

/** Moving farther than this ends every kind but 'grace' (tiles). */
const STILL = 0.5;

/** Messages that end the protection at once: whoever can do these is playing, not choosing. */
export const ENDS_PROTECTION = new Set([
  'attack', 'gather', 'skill', 'build', 'buildRepair', 'demolish', 'place', 'struct', 'treasureOpen', 'chestTake', 'lairEnter', 'layerUse', 'dungeonEnter', 'dungeonDown', 'fixtureRepair', 'bridgeRepair',
]);

export function protect(game: Game, p: Player, kind: ProtectKind, sec: number): void {
  p.guard = { kind, until: game.world.simTime + sec, x: p.x, y: p.y };
}

export function endProtection(p: Player): void {
  p.guard = null;
}

export function isProtected(p: Player): boolean {
  return !!p.guard;
}

/** No monster may target or hit `p`: dead or protected. */
export function untouchable(p: Player): boolean {
  return p.dead || !!p.guard;
}

/** On entering the world: the look picker or an unseen wheel result covers the screen. */
export function protectOnEnter(game: Game, p: Player): void {
  p.guard = null;
  if (p.dead) return;
  if (!p.lookSet) protect(game, p, 'look', Infinity);
  else if (spinStage(p) || (p.wheel && p.cls && !p.wheelSeen)) protect(game, p, 'wheel', PROTECT.WHEEL_SEC);
}

/** Per tick: time is up, or the player walked. */
export function tickProtection(game: Game, p: Player): void {
  const g = p.guard;
  if (!g) return;
  if (p.dead || game.world.simTime >= g.until || (g.kind !== 'grace' && Math.hypot(p.x - g.x, p.y - g.y) > STILL)) p.guard = null;
}

/** C2S awakenOpen { open }: the Class Awakening choice opened or was closed without choosing. */
export function handleAwakenOpen(game: Game, s: Session, p: Player, open: unknown): void {
  if (typeof open !== 'boolean') return;
  if (!open) {
    if (p.guard?.kind === 'awaken') protect(game, p, 'grace', PROTECT.GRACE_SEC);
    return;
  }
  if (p.guard || !awakenReady(p) || p.dead) return;
  tryProtect(game, s, p, 'awaken', PROTECT.AWAKEN_SEC, 'chọn lớp');
}

/** Protects a choice the player opened: out of combat, once per AWAKEN_AGAIN_SEC; else a toast says why not. */
export function tryProtect(game: Game, s: Session, p: Player, kind: ProtectKind, sec: number, what: string): void {
  const now = game.world.simTime;
  const wait = Math.ceil((p.guardAgainAt ?? 0) - now);
  if (wait > 0) {
    game.toast(s, `Chưa được bảo vệ lại (còn ${wait} giây): ${what} ở chỗ an toàn`, 'error');
    return;
  }
  if (sinceCombat(game, p) < PROTECT.AWAKEN_CALM_SEC) {
    game.toast(s, `Vừa giao chiến nên không được bảo vệ: tới chỗ an toàn rồi ${what}`, 'error');
    return;
  }
  p.guardAgainAt = now + PROTECT.AWAKEN_AGAIN_SEC;
  protect(game, p, kind, sec);
}

export function protectView(p: Player, now: number): ProtectView | undefined {
  const g = p.guard;
  if (!g) return undefined;
  return { kind: g.kind, left: g.until === Infinity ? null : Math.max(0, Math.ceil(g.until - now)) };
}
