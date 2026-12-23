/**
 * Balance simulation (npm run balance -w server): reference players (balanceLib.ts) against monsters of their own level
 * (shared/worldLevel.ts), and XP / hours per level. No server needed. test-balance.ts asserts the same numbers.
 */
import { DUNGEON_BOSS, DUNGEON_FINAL_BOSS, GUARDIAN_LEVEL, LAIR_BOSS_HP, MAX_LEVEL, MONSTERS, MONSTER_TIERS, guardianScale, killXpMult, levelScale, xpToNext } from '../../shared/index';
import { ARCHETYPES, UPTIME, hitsToDie, refPlayer, ttk, type Archetype } from './balanceLib';
import { printZones } from './balanceZones';

/** Reference normal monster: zombie hp, damage between wolf and zombie, no armor. */
export const REF_HP = MONSTERS.zombie.maxHp;
export const REF_DAMAGE = 9;
/** Elites have one affix; one in six is armored (+40 armor): about +7 % time on average. */
const ELITE_AFFIX = 1.067;

export interface Row {
  level: number; arch: Archetype; tier: number; dps: number; maxHp: number; def: number;
  normal: number; elite: number; lairBoss: number; dungeonBoss: number; finalBoss: number; hits: number; bossHits: number; strongNormal: number; strongBoss: number;
}

export function simRow(arch: Archetype, level: number): Row {
  const p = refPlayer(arch, level);
  const s = refPlayer(arch, level, true);
  const k = levelScale(level);
  const u = UPTIME[arch];
  const boss = MONSTERS.nest_lord.maxHp * LAIR_BOSS_HP * k.hp;
  const lord = MONSTERS.dungeon_lord.maxHp * DUNGEON_BOSS.hpMult * k.hp;
  return {
    level, arch, tier: p.tier, dps: p.dps, maxHp: p.maxHp, def: p.def,
    normal: ttk(p, REF_HP * k.hp, 0, u.normal),
    elite: ttk(p, REF_HP * k.hp * MONSTER_TIERS.elite.hp * ELITE_AFFIX, 0, u.long),
    lairBoss: ttk(p, boss, 0, u.long),
    dungeonBoss: ttk(p, lord, MONSTERS.dungeon_lord.armor ?? 0, u.long),
    finalBoss: ttk(p, lord * DUNGEON_FINAL_BOSS.hp, MONSTERS.dungeon_lord.armor ?? 0, u.long),
    hits: hitsToDie(p, REF_DAMAGE * k.damage),
    bossHits: hitsToDie(p, MONSTERS.nest_lord.damage * k.damage, true),
    strongNormal: ttk(s, REF_HP * k.hp, 0, u.normal),
    strongBoss: ttk(s, boss, 0, u.long),
  };
}

/** Average base XP of a wild kill (normal kinds mixed with ~10 % elites), and the seconds between fights. */
const KILL_XP = 27;
const TRAVEL_SEC = 10;
/** Hours of pure equal-level hunting from `level` to `level + 1` (average of the archetypes); quests, lairs, dungeons, crafting come on top. */
export function hoursPerLevel(level: number): number {
  const xp = KILL_XP * killXpMult(level, level);
  const sec = ARCHETYPES.reduce((n, a) => n + simRow(a, level).normal, 0) / ARCHETYPES.length + TRAVEL_SEC;
  return ((xpToNext(level) / xp) * sec) / 3600;
}
export function totalXp(level: number): number {
  let n = 0;
  for (let l = 1; l < level; l++) n += xpToNext(l);
  return n;
}
export function totalHours(from: number, to: number): number {
  let n = 0;
  for (let l = from; l < to; l++) n += hoursPerLevel(l);
  return n;
}

export const SIM_LEVELS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

function main(): void {
  const f = (n: number, w = 7, d = 1) => n.toFixed(d).padStart(w);
  console.log('level arch     tier     dps     hp   def | normal  elite lairB. dungB. final | hits bossHits | strong: normal lairB.');
  for (const l of SIM_LEVELS) {
    for (const a of ARCHETYPES) {
      const r = simRow(a, l);
      console.log(`${String(l).padStart(5)} ${a.padEnd(8)} ${String(r.tier).padStart(4)} ${f(r.dps, 7, 0)} ${f(r.maxHp, 6, 0)} ${f(r.def, 5, 0)} |${f(r.normal)}${f(r.elite)}${f(r.lairBoss, 7, 0)}${f(r.dungeonBoss, 7, 0)}${f(r.finalBoss, 6, 0)} |${f(r.hits, 5, 0)}${f(r.bossHits, 9, 0)} |${f(r.strongNormal, 15)}${f(r.strongBoss, 7, 0)}`);
    }
  }
  console.log('\nseconds to kill at equal level; hits = normal monster hits a full-health player survives (dies on the last)');
  console.log('\nlevel  xp to next   total xp   hours/level   total hours');
  for (const l of SIM_LEVELS) console.log(`${String(l).padStart(5)} ${String(xpToNext(l)).padStart(11)} ${String(totalXp(l)).padStart(10)} ${f(l < MAX_LEVEL ? hoursPerLevel(l) : 0, 13, 2)} ${f(totalHours(1, l), 13)}`);
  const g = guardianScale();
  for (const [lv, n] of [[30, 3], [40, 2], [50, 1], [60, 1]] as const) {
    const hp = MONSTERS.guardian.maxHp * g.hp * (1 + 0.5 * (n - 1));
    const t = ARCHETYPES.map((a) => ttk(refPlayer(a, lv), hp, 0, UPTIME[a].long) / n);
    console.log(`guardian (level ${GUARDIAN_LEVEL}): ${n} × level ${lv}: ${t.map((x) => x.toFixed(0)).join(' / ')} s`);
  }
  printZones();
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('balance-sim.ts')) main();
