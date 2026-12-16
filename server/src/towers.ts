/** Towers shoot the nearest monster in range; damage scales with the owner's engineer talent (online or not). */
import { BUILDINGS } from '../../shared/index';
import { damageMonster } from './combat';
import type { Game } from './game';
import type { Monster } from './monsters';
import { round2 } from './util';

export function updateTowers(game: Game): void {
  if (!game.monsters.size) return;
  const attack = BUILDINGS.tower.attack;
  if (!attack) return;
  const now = game.world.simTime;
  for (const b of [...game.world.byType('tower')]) {
    if ((b.nextShot ?? 0) > now) continue;
    const cx = b.x + 0.5;
    const cy = b.y + 0.5;
    let best: Monster | undefined;
    let bestD = attack.range;
    for (const m of game.monsters.values()) {
      const d = Math.hypot(m.x - cx, m.y - cy);
      if (d <= bestD) {
        best = m;
        bestD = d;
      }
    }
    if (!best) continue;
    b.nextShot = now + attack.cooldown;
    const mult = game.players.get(b.ownerKey)?.eff.towerDamageMult ?? 1;
    const dmg = Math.round(attack.damage * mult);
    game.sendNear(cx, cy, { t: 'fx', kind: 'shot', x: cx, y: cy, x2: round2(best.x), y2: round2(best.y) });
    damageMonster(game, best, dmg, { towerOwner: b.ownerKey });
  }
}
