/**
 * House turrets: from CORE_LEVELS[level].turret on, a house shoots the nearest monster within
 * fenceRadius + 2. Damage scales with the owner's engineer talent (online or not).
 */
import { coreLevelDef, fenceRadius } from '../../shared/index';
import { classTurretMult } from './classes';
import { damageMonster } from './combat';
import type { Game } from './game';
import type { Monster } from './monsters';
import { round2 } from './util';

const TURRET_EXTRA_RANGE = 2;

export function updateTurrets(game: Game): void {
  if (!game.monsters.size) return;
  const now = game.world.simTime;
  for (const b of [...game.world.byType('core')]) {
    const level = b.level ?? 1;
    const turret = coreLevelDef(level).turret;
    if (!turret || (b.nextShot ?? 0) > now) continue;
    const cx = b.x + 0.5;
    const cy = b.y + 0.5;
    let best: Monster | undefined;
    let bestD = fenceRadius(level) + TURRET_EXTRA_RANGE;
    for (const m of game.monsters.values()) {
      const d = Math.hypot(m.x - cx, m.y - cy);
      if (d <= bestD) {
        best = m;
        bestD = d;
      }
    }
    if (!best) continue;
    b.nextShot = now + turret.cooldown;
    const owner = game.players.get(b.ownerKey);
    // Engineer talent (eff) × round B engineer class passive (classes.ts classTurretMult).
    const mult = (owner?.eff.turretDamageMult ?? 1) * classTurretMult(owner);
    const dmg = Math.round(turret.damage * mult);
    game.sendNear(cx, cy, { t: 'fx', kind: 'shot', x: cx, y: cy, x2: round2(best.x), y2: round2(best.y) });
    damageMonster(game, best, dmg, { towerOwner: b.ownerKey });
  }
}
