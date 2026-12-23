/**
 * Zone part of the balance simulation (2026-12-23): the monsters of every zone (ZONE_FAUNA), the zone bosses and the world boss
 * against the reference players of balanceLib.ts, alone and in parties. balance-sim.ts prints it, test-balance.ts asserts it.
 *
 * On top of balanceLib.ts:
 * - elements: warrior and archer hit physical, the others with the staff's fire / ice / lightning rotation (average of the three);
 * - frontal shields: a monster keeps facing the one who fights it, so alone 90 % of the hits land on the front; in a party one member
 *   holds it and the others hit its back;
 * - regeneration runs only while nobody has fire (the staff rotation has it every third hit, so it never comes back there);
 * - packs count as one encounter: the members one after the other;
 * - bosses: time in the air, sand shield, phylactery and the summoned monsters (all killed) are added to the fight;
 * - SKILLED: how much more a real build with skills does than the bare reference (measured: class-balance median of the stage reached
 *   at that level, one target, skills level 5: level 20 420, 40 1321, 60 2040, 90 4238 dps). The goals are for the bare
 *   reference like every other goal; the skilled time is printed next to it.
 */
import {
  BOSS_SKILLS, LAIR_BOSS_HP, MONSTERS, MONSTER_TIERS, PARTY_MAX, WORLD_BOSS_KINDS, ZONES, ZONE_BOSS_KIND, ZONE_FAUNA, armorMult, killXpMult, levelScale, partyXpShare,
  resistMult, xpToNext, type Element, type MonsterKind, type ZoneId,
} from '../../shared/index';
import { bossHpFactor } from '../src/monsterai';
import { WORLD_BOSS_LEVEL, WORLD_BOSS_POWER, ZONE_BOSS_POWER } from '../src/zoneBosses';
import { ARCHETYPES, UPTIME, hitsToDie, refPlayer, type Archetype, type RefPlayer } from './balanceLib';

export type RingZone = Exclude<ZoneId, 'start'>;
export const RING_ZONES = Object.keys(ZONE_FAUNA) as RingZone[];
/** Kinds that are not a fight (they run away). */
const NO_FIGHT: MonsterKind[] = ['treasure_goblin'];

const STAFF: Element[] = ['fire', 'ice', 'lightning'];
const ELEMENTS: Record<Archetype, Element[]> = { warrior: ['physical'], archer: ['physical'], mage: STAFF, healer: STAFF, summoner: STAFF };
const FRONT_ALONE = 0.9;
const TRAVEL_SEC = 10;

const players = new Map<string, RefPlayer>();
const ref = (a: Archetype, level: number): RefPlayer => {
  const k = `${a}${level}`;
  let p = players.get(k);
  if (!p) players.set(k, (p = refPlayer(a, level)));
  return p;
};
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Skilled / bare damage by level (see the file comment). */
export function skilled(level: number): number {
  return level <= 5 ? 1.3 : level < 20 ? 1.3 + (0.9 * (level - 5)) / 15 : level < 40 ? 2.2 + (0.6 * (level - 20)) / 20 : 2.8;
}

/** Damage per second of `a` on `kind` while hitting; `n` players fight it. */
function dpsOn(a: Archetype, level: number, kind: MonsterKind, n = 1): number {
  const p = ref(a, level);
  const d = MONSTERS[kind];
  const resist = avg(ELEMENTS[a].map((e) => resistMult(d.resist, e)));
  const front = d.shield?.front ?? 1;
  const facing = !d.shield ? 1 : n > 1 ? (front + (n - 1) * (d.shield.back ?? 1)) / n : FRONT_ALONE * front + 1 - FRONT_ALONE;
  return p.dps * armorMult(d.armor ?? 0, p.pen) * resist * facing;
}
const hasFire = (a: Archetype): boolean => ELEMENTS[a].includes('fire');

/** Seconds one player needs for one `kind` of its own level. */
export function killSec(a: Archetype, level: number, kind: MonsterKind, elite = false): number {
  const d = MONSTERS[kind];
  const hp = d.maxHp * levelScale(level).hp * (elite ? MONSTER_TIERS.elite.hp : 1);
  const dps = dpsOn(a, level, kind) * (elite ? UPTIME[a].long : UPTIME[a].normal);
  const net = dps - (hasFire(a) ? 0 : (d.regen ?? 0) * hp);
  return net > 0 ? hp / net + (d.split ? d.split.n * killSec(a, level, d.split.kind) : 0) : Infinity;
}
export function survives(a: Archetype, level: number, kind: MonsterKind): number {
  return hitsToDie(ref(a, level), MONSTERS[kind].damage * levelScale(level).damage);
}

export interface KindRow { zone: RingZone; kind: MonsterKind; w: number; level: number; sec: number; min: number; max: number; elite: number; hits: number }
/** Every monster of a zone at its middle level; seconds averaged over the archetypes. */
export function kindRows(zone: RingZone, level = Math.round((ZONES[zone].min + ZONES[zone].max) / 2)): KindRow[] {
  return ZONE_FAUNA[zone].filter((f) => !NO_FIGHT.includes(f.kind)).map((f) => {
    const t = ARCHETYPES.map((a) => killSec(a, level, f.kind));
    return {
      zone, kind: f.kind, w: f.w, level, sec: avg(t), min: Math.min(...t), max: Math.max(...t),
      elite: avg(ARCHETYPES.map((a) => killSec(a, level, f.kind, true))), hits: avg(ARCHETYPES.map((a) => survives(a, level, f.kind))),
    };
  });
}
/** Average seconds of one monster met in the zone (spawn weights). */
export function zoneAvg(rows: KindRow[], f: (r: KindRow) => number = (r) => r.sec): number {
  return rows.reduce((n, r) => n + r.w * f(r), 0) / rows.reduce((n, r) => n + r.w, 0);
}

// ---------------------------------------------------------------- Bosses

export interface BossFight { kind: MonsterKind; level: number; hp: number; sec: number; skilledSec: number; hits: number }
/** The whole party (average of the archetypes, or `only`) at `level` against a boss of `bossLevel`. */
export function bossFight(kind: MonsterKind, bossLevel: number, power: number, n: number, level = bossLevel, only?: Archetype): BossFight {
  const d = MONSTERS[kind];
  const s = levelScale(bossLevel);
  const hp = d.maxHp * s.hp * power * LAIR_BOSS_HP * bossHpFactor(n);
  const team = only ? [only] : ARCHETYPES;
  const long = (k: MonsterKind): number => n * avg(team.map((a) => dpsOn(a, level, k, n) * UPTIME[a].long));
  const sk = BOSS_SKILLS[kind];
  // Share of the fight without damage, and the hp of everything else that has to die.
  let lost = 0;
  let extra = 0;
  for (const sp of sk?.special ?? []) {
    const share = [1, 0.66, 0.33][(sp.from ?? 1) - 1]!;
    if (sp.id === 'fly') lost += (share * ((sp.dur ?? 0) + sp.delay)) / sp.every;
    if (sp.id === 'shield') lost += (share * (sp.dur ?? 0) * (1 - (sp.taken ?? 1))) / sp.every;
    if (sp.id === 'phylactery') extra += (MONSTERS[sp.kind!].maxHp * s.hp) / long(sp.kind!);
  }
  if (sk?.summon) extra += (sk.summon.at.length * sk.summon.count * MONSTERS[sk.summon.kind].maxHp * s.hp) / long(sk.summon.kind);
  const regen = n > 1 || (only && hasFire(only)) ? 0 : (d.regen ?? 0) * hp;
  const time = (k: number): number => {
    const net = long(kind) * k * (1 - lost) - regen;
    return net > 0 ? hp / net + extra / k : Infinity;
  };
  return {
    kind, level: bossLevel, hp, sec: time(1), skilledSec: time(skilled(level)),
    hits: avg(team.map((a) => hitsToDie(ref(a, level), d.damage * s.damage * power, true))),
  };
}
export const zoneBoss = (z: RingZone, n: number, only?: Archetype, level?: number): BossFight => bossFight(ZONE_BOSS_KIND[z], ZONES[z].max, ZONE_BOSS_POWER, n, level, only);
export const worldBoss = (n: number): BossFight => bossFight(WORLD_BOSS_KINDS[0]!, WORLD_BOSS_LEVEL, WORLD_BOSS_POWER, n);

// ---------------------------------------------------------------- XP

/** XP per minute of one member while `n` players hunt together in `zone` at `level`, one encounter after the other. */
export function xpPerMin(zone: RingZone, level: number, n = 1): number {
  let xp = 0;
  let sec = 0;
  for (const f of ZONE_FAUNA[zone]) {
    if (NO_FIGHT.includes(f.kind)) continue;
    const d = MONSTERS[f.kind];
    const size = d.pack ? (d.pack.min + d.pack.max) / 2 : 1;
    const kill = avg(ARCHETYPES.map((a) => killSec(a, level, f.kind)));
    // A kind meets the player `w` times; its pack is one encounter.
    xp += f.w * size * d.xp * killXpMult(level, level) * partyXpShare(n);
    sec += f.w * ((size * kill) / n + TRAVEL_SEC);
  }
  return (60 * xp) / sec;
}
export const minutesPerLevel = (zone: RingZone, level: number, n = 1): number => xpToNext(level) / xpPerMin(zone, level, n);

export function printZones(): void {
  const f = (v: number, w = 7, d = 1): string => (Number.isFinite(v) ? v.toFixed(d) : 'never').padStart(w);
  console.log('\nzone monsters at the middle level of their zone: seconds (average, fastest, slowest archetype), elite, hits survived');
  for (const z of RING_ZONES) {
    const rows = kindRows(z);
    console.log(`${z} (level ${rows[0]!.level}): average ${zoneAvg(rows).toFixed(1)} s, elite ${zoneAvg(rows, (r) => r.elite).toFixed(1)} s, ${zoneAvg(rows, (r) => r.hits).toFixed(1)} hits`);
    for (const r of rows) console.log(`   ${r.kind.padEnd(20)} w ${f(r.w, 4)} ${f(r.sec)} (${f(r.min, 5)} –${f(r.max, 6)})  elite ${f(r.elite)}  hits ${f(r.hits, 5)}`);
  }
  console.log('\nbosses at their own level: minutes for 1 / 2 / 3 / 5 bare reference players (skilled builds in brackets), hits survived');
  const line = (name: string, g: (n: number) => BossFight): void => {
    const t = [1, 2, 3, 5].map(g);
    console.log(`${name.padEnd(18)} level ${String(t[0]!.level).padStart(3)}  hp ${f(t[0]!.hp, 7, 0)} | ${t.map((x) => `${f(x.sec / 60, 6)} (${f(x.skilledSec / 60, 4)})`).join('  ')} | hits ${f(t[0]!.hits, 4)}`);
  };
  for (const z of RING_ZONES) line(ZONE_BOSS_KIND[z], (n) => zoneBoss(z, n));
  line(WORLD_BOSS_KINDS[0]!, worldBoss);
  console.log('  alone, by archetype: ' + ARCHETYPES.join(' / '));
  for (const z of RING_ZONES) console.log(`  ${ZONE_BOSS_KIND[z].padEnd(18)} ${ARCHETYPES.map((a) => f(zoneBoss(z, 1, a).sec / 60, 6)).join(' /')}`);
  console.log(`\nhunting in a zone: XP per minute, minutes per level, alone and for each member of a party of 2 / 3 / ${PARTY_MAX}`);
  for (const z of RING_ZONES) {
    for (const l of [ZONES[z].min, Math.min(99, ZONES[z].max)]) {
      console.log(`${z.padEnd(10)} level ${String(l).padStart(3)}  XP/min ${[1, 2, 3, 5].map((n) => f(xpPerMin(z, l, n), 6, 0)).join('')}   min/level ${[1, 2, 3, 5].map((n) => f(minutesPerLevel(z, l, n), 6)).join('')}`);
    }
  }
}
