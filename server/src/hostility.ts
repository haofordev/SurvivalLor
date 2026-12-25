/**
 * Who fights whom (2026-12-23). One rule for player targeting (monsters.ts, monsterai.ts), summoned units, towers and NPC fighters:
 * the peoples of factions.ts are peaceful, their outlaws (OUTLAWS) and wild monsters are not.
 *
 * - Monster.faction: the people a monster serves (a patrol, a tamed beast). Never fights that people or its allies.
 * - Monster.stance 'neutral': a patrol. Ignores everybody until a player hits it (or a mate of its pack), then only that player,
 *   for PROVOKE_SEC. Standing close does not provoke it (unlike the neutral animals, monsterAiTraits.ts neutralCalm).
 * - Neither set (wild monsters, outlaws): hostile to every player and NPC, except passive animals.
 */
import { MONSTERS, OUTLAWS, relationOf, type FactionId, type MonsterKind, type OutlawDef } from '../../shared/index';
import type { Monster } from './monsters';

const BY_KIND = new Map<MonsterKind, OutlawDef>();
for (const o of Object.values(OUTLAWS)) for (const k of o.kinds) BY_KIND.set(k, o);

/** The outlaw group a kind belongs to. */
export function outlawOf(kind: MonsterKind): OutlawDef | undefined {
  return BY_KIND.get(kind);
}

/** A target of isHostileTo: a player (account key), or an NPC / fixture of a settlement (its people, if any). */
export type HostileTarget = { key: string } | { npc: true; faction?: FactionId | null };

/** Does m attack that target when it notices it? (Whether it notices it, and calm neutral animals, are the caller's.) */
export function isHostileTo(m: Monster, target: HostileTarget, now: number): boolean {
  if (MONSTERS[m.kind].behavior === 'passive') return false;
  if ('npc' in target) {
    if (m.stance === 'neutral') return false;
    return !(m.faction && target.faction && relationOf(m.faction, target.faction) === 'ally');
  }
  if (m.stance !== 'neutral') return true;
  return (m.provokeKey === target.key && (m.provokeUntil ?? 0) > now) || (m.packKey === target.key && (m.packUntil ?? 0) > now);
}

/** Minds its own business now: units, towers and NPC fighters leave it alone (a patrol, a neutral animal nobody provoked). */
export function isCalm(m: Monster, now: number): boolean {
  const def = MONSTERS[m.kind];
  if (m.stance !== 'neutral' && def.behavior !== 'neutral') return false;
  return (m.provokeUntil ?? 0) <= now && (m.packUntil ?? 0) <= now && !m.raidCoreId && !m.settleId && !m.huntKey;
}
