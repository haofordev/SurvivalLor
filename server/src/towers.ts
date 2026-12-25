/**
 * Towers (build mode 2026-12-18): every `tower` building (BuildingDef.attack) shoots the nearest open-world monster
 * within its range. Damage × the owner's engineer talent × the engineer class passive (online or offline owner).
 * Spikes (BuildingDef.damage) hurt monsters standing on them (monsters.ts).
 */
import { isCalm } from './hostility';
import { BUILDINGS } from '../../shared/index';
import { classTurretMult } from './classes';
import { damageMonster } from './combat';
import type { Game } from './game';
import type { Monster } from './monsters';
import { isPassive } from './monsters';
import { round2 } from './util';

export function updateTurrets(game: Game): void {
  if (!game.monsters.size) return;
  const now = game.world.simTime;
  for (const type of Object.keys(BUILDINGS) as (keyof typeof BUILDINGS)[]) {
    const attack = BUILDINGS[type].attack;
    if (!attack) continue;
    for (const b of [...game.world.byType(type)]) {
      if ((b.nextShot ?? 0) > now) continue;
      const cx = b.x + 0.5;
      const cy = b.y + 0.5;
      let best: Monster | undefined;
      let bestD = attack.range;
      for (const m of game.monsters.within(cx, cy, attack.range)) {
        if (m.hidden || isPassive(m) || isCalm(m, now)) continue;
        const d = Math.hypot(m.x - cx, m.y - cy);
        if (d <= bestD) {
          best = m;
          bestD = d;
        }
      }
      if (!best) continue;
      b.nextShot = now + attack.cooldown;
      const owner = game.players.get(b.ownerKey);
      const mult = (owner?.eff.turretDamageMult ?? 1) * classTurretMult(owner);
      const dmg = Math.round(attack.damage * mult);
      game.sendNear(cx, cy, { t: 'fx', kind: 'shot', x: cx, y: cy, x2: round2(best.x), y2: round2(best.y) });
      damageMonster(game, best, dmg, { towerOwner: b.ownerKey }, true, false, { elem: 'physical', raw: true, from: { x: cx, y: cy } });
    }
  }
}
