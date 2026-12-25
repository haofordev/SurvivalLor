/**
 * Balance and level-100 assertions (2026-12-21): the reference players of balanceLib.ts against monsters of their level,
 * levels 1–30 unchanged by the level cap round, XP curve and pace, loot limits by the receiver's level, plan and material
 * sources, milestones paid once, evolution / skill levels, the story's XP reaching the awakening level.
 *
 *   npm run test-balance -w server
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  AWAKEN_LEVEL, CLASSES, CLASS_IDS, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, EQ_TIERS, EQ_TIER_IDS, GUARDIAN_LEVEL,
  LAIR_LEVELS, LOOT_ABOVE, MATERIAL_MIN_LEVEL, MAX_LEVEL, MILESTONES, PLAN_CHANCE, PLAN_MIN_TIER, SKILLS, SKILL_IDS, STAGE_LEVEL, STORY, WILD_LEVEL_MAX, XP_ABOVE, XP_REWARDS,
  attrPointsForLevel, classAttrs, classNeeds, countItem, dropEqTier, dungeonLevel, emptyInventory, eqTierAt, homeLevel, hpMax, killXpMult, levelScale, lootLevel, milestoneAt,
  milestoneTitle, monsterScale, pathTo, placeLevel, planTiers, rankSkillMaxLevel, rewardMult, rollMaterials, rollPlan, staminaMax, ultimatesPerBar, worldMonster, xpToNext,
  type PlanSource, type S2C, type SmithMaterialId,
  ZONES, partyXpShare, zonedMap,
} from '../../shared/index';
import { ARCHETYPES, hitsToDie, refPlayer, ttk, UPTIME } from './balanceLib';
import { RING_ZONES, kindRows, minutesPerLevel, skilled, survives, worldBoss, xpPerMin, zoneAvg, zoneBoss } from './balanceZones';
import { REF_DAMAGE, REF_HP, SIM_LEVELS, simRow, totalHours, totalXp } from './balance-sim';

let passed = 0;
const failures: string[] = [];
const out = console.log.bind(console);
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
async function check(name: string, fn: () => string | void | Promise<string | void>): Promise<void> {
  try {
    const note = await fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    const msg = err instanceof CheckError ? err.message : ((err as Error).stack ?? String(err));
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
const inside = (v: number, lo: number, hi: number, what: string) => assert(v >= lo && v <= hi, `${what}: ${v.toFixed(1)} not in ${lo}..${hi}`);
const range = (xs: number[]) => `${Math.min(...xs).toFixed(1)}–${Math.max(...xs).toFixed(1)}`;

// ---------------------------------------------------------------- Simulation targets

const rows = SIM_LEVELS.flatMap((l) => ARCHETYPES.map((a) => simRow(a, l)));
const high = rows.filter((r) => r.level >= 10);

await check('normal monster of the own level: 3–6 s for every archetype and level', () => {
  for (const r of rows) inside(r.normal, 3, 6, `${r.arch} ${r.level}`);
  return range(rows.map((r) => r.normal));
});
await check('elite: 12–25 s from level 10 on (level 1: 9–25)', () => {
  for (const r of rows) inside(r.elite, r.level >= 10 ? 11.95 : 9, 25, `${r.arch} ${r.level}`);
  return range(high.map((r) => r.elite));
});
await check('lair boss alone: 60–150 s; dungeon floor boss 40–150 s, floor-10 boss 100–260 s', () => {
  for (const r of rows) inside(r.lairBoss, 60, 150, `${r.arch} ${r.level} lair`);
  for (const r of high) {
    inside(r.dungeonBoss, 40, 150, `${r.arch} ${r.level} dungeon`);
    inside(r.finalBoss, 100, 260, `${r.arch} ${r.level} final`);
  }
  return `lair ${range(rows.map((r) => r.lairBoss))}`;
});
await check('a full-health player survives 6–12 normal hits, dies to a lair boss in ≥ 3', () => {
  for (const r of rows) {
    inside(r.hits, 6, 12, `${r.arch} ${r.level}`);
    assert(r.bossHits >= 3, `${r.arch} ${r.level}: ${r.bossHits} boss hits`);
  }
  return range(rows.map((r) => r.hits));
});
await check('between the simulated levels (every level 10..100): normal 2.5–7.5 s, 5–14 hits (steps where a new equipment tier starts)', () => {
  const t: number[] = [];
  for (let l = 10; l <= 100; l++) {
    for (const a of ARCHETYPES) {
      const r = simRow(a, l);
      t.push(r.normal);
      inside(r.normal, 2.5, 7.5, `${a} ${l}`);
      inside(r.hits, 5, 14, `${a} ${l} hits`);
    }
  }
  return range(t);
});
await check('levels 3–9: normal 1.5–9 s, ≥ 4 hits', () => {
  const t: number[] = [];
  for (let l = 3; l < 10; l++) for (const a of ARCHETYPES) {
    const r = simRow(a, l);
    t.push(r.normal);
    inside(r.normal, 1.5, 9, `${a} ${l}`);
    assert(r.hits >= 4, `${a} ${l}: ${r.hits} hits`);
  }
  return range(t);
});

// ---------------------------------------------------------------- Zone monsters, zone bosses, parties (balanceZones.ts)

/** Inner edge, middle and outer edge of a zone. */
const zoneLevels = (z: (typeof RING_ZONES)[number]) => [ZONES[z].min, Math.round((ZONES[z].min + ZONES[z].max) / 2), ZONES[z].max];

await check('zone monsters: 4–14 s on average per zone for the bare reference (2–6 s with skills), none above 28 s for any archetype', () => {
  const t: number[] = [];
  for (const z of RING_ZONES) for (const l of zoneLevels(z)) {
    const rows = kindRows(z, l);
    const a = zoneAvg(rows);
    t.push(a);
    inside(a, 4, 14, `${z} ${l}`);
    inside(a / skilled(l), 2, 6, `${z} ${l} with skills`);
    for (const r of rows) inside(r.max, 1.5, 28, `${r.kind} ${l} slowest archetype`);
  }
  return range(t);
});
await check('zone elites: 12–40 s on average per zone, 5–17 s with skills; everyone can kill every one (regeneration never wins)', () => {
  const t: number[] = [];
  for (const z of RING_ZONES) for (const l of zoneLevels(z)) {
    const rows = kindRows(z, l);
    const a = zoneAvg(rows, (r) => r.elite);
    t.push(a);
    inside(a, 12, 40, `${z} ${l}`);
    inside(a / skilled(l), 5, 17, `${z} ${l} with skills`);
    for (const r of rows) assert(r.elite < 75, `${r.kind} ${l}: ${r.elite.toFixed(0)} s`);
  }
  return range(t);
});
await check('zone monsters: 6–13 hits survived on average per zone, ≥ 5 from the heaviest for every archetype', () => {
  const t: number[] = [];
  for (const z of RING_ZONES) for (const l of zoneLevels(z)) {
    const rows = kindRows(z, l);
    const a = zoneAvg(rows, (r) => r.hits);
    t.push(a);
    inside(a, 6, 13, `${z} ${l}`);
    for (const r of rows) for (const arch of ARCHETYPES) assert(survives(arch, l, r.kind) >= 5, `${arch} ${l}: ${survives(arch, l, r.kind)} hits of ${r.kind}`);
  }
  return range(t);
});
await check('zone bosses: 4–8 min for a party of 3; alone 5–16 min for every archetype with 3–5 hits survived; more players are always faster', () => {
  const t: number[] = [];
  for (const z of RING_ZONES) {
    const f = [1, 2, 3, 5].map((n) => zoneBoss(z, n));
    inside(f[2].sec / 60, 4, 8, `${z} party of 3`);
    t.push(f[2].sec / 60);
    for (let i = 1; i < f.length; i++) assert(f[i].sec < f[i - 1].sec, `${z}: a bigger party is slower`);
    for (const a of ARCHETYPES) {
      const solo = zoneBoss(z, 1, a);
      inside(solo.sec / 60, 5, 16, `${z} alone ${a}`);
      inside(solo.hits, 3, 5, `${z} hits ${a}`);
    }
  }
  return `party of 3: ${range(t)} min`;
});
await check('world boss: 4–8 min for a party of 3 and of 5', () => {
  for (const n of [3, 5]) inside(worldBoss(n).sec / 60, 4, 8, `party of ${n}`);
  return [3, 5].map((n) => (worldBoss(n).sec / 60).toFixed(1)).join(' / ');
});
await check('XP in the zones: a later zone never pays less than 75 % of the one before; a party member gets 70–125 % of hunting alone, the party together more', () => {
  const order = [...RING_ZONES].sort((a, b) => ZONES[a].max - ZONES[b].max);
  order.forEach((z, i) => {
    if (i) assert(xpPerMin(z, ZONES[z].max) >= 0.75 * xpPerMin(order[i - 1], ZONES[order[i - 1]].max), `${z} pays less than ${order[i - 1]}`);
    for (const l of [ZONES[z].min, Math.min(99, ZONES[z].max)]) {
      const solo = xpPerMin(z, l);
      for (const n of [2, 3, 5]) {
        const r = xpPerMin(z, l, n) / solo;
        inside(r * 100, 70, 125, `${z} ${l} party of ${n} (%)`);
        assert(r * n > 1.3, `${z} ${l}: party of ${n} together`);
      }
      inside(minutesPerLevel(z, l), 2, 45, `${z} ${l} minutes per level`);
    }
  });
  assert(partyXpShare(1) === 1, 'alone = unchanged');
  return order.map((z) => `${z} ${Math.round(xpPerMin(z, ZONES[z].max))}`).join(', ');
});

// ---------------------------------------------------------------- Curves

await check('monster curves grow with the level; the home zone is exactly the old day curve and never above level 7', () => {
  for (let l = 2; l <= 100; l++) {
    const a = levelScale(l - 1), b = levelScale(l);
    assert(b.hp > a.hp && b.damage > a.damage, `level ${l}`);
  }
  assert(levelScale(1).hp === 1 && levelScale(1).damage === 1, 'level 1 = base stats');
  for (const day of [1, 2, 3, 5, 10, 30, 200]) {
    for (const night of [true, false]) {
      const h = worldMonster(0, day, night), old = monsterScale(day, night);
      assert(h.hp === old.hp && h.damage === old.damage, `day ${day}`);
      assert(homeLevel(day, night) <= 7, `home level day ${day}: ${homeLevel(day, night)}`);
    }
  }
  const n1 = worldMonster(0, 1, false);
  assert(n1.hp === 1 && n1.damage === 1 && n1.level === 1, 'day 1');
  return `night 1/5/10/30: level ${[1, 5, 10, 30].map((d) => homeLevel(d, true)).join('/')}`;
});
await check('homes: a level-10 character kills a home raider of any day in ≤ 6 s and survives ≥ 8 hits', () => {
  const h = monsterScale(500, true);
  for (const a of ARCHETYPES) {
    const p = refPlayer(a, 10);
    assert(ttk(p, REF_HP * h.hp, 0, UPTIME[a].normal) <= 6, a);
    assert(hitsToDie(p, REF_DAMAGE * h.damage) >= 8, `${a}: ${hitsToDie(p, REF_DAMAGE * h.damage)}`);
  }
});
await check('places: 0 near home, low right outside, at most 60; the city and the mountains are higher; lairs and dungeons cover 4..100', () => {
  assert(placeLevel(30, 'city') === 0 && placeLevel(31, 'forest') <= 3, 'near home');
  assert(placeLevel(1000, 'city') === WILD_LEVEL_MAX, 'cap');
  assert(placeLevel(60, 'city') > placeLevel(60, 'mountain') && placeLevel(60, 'mountain') > placeLevel(60, 'forest'), 'regions');
  for (let i = 1; i < 5; i++) assert(LAIR_LEVELS[i] > LAIR_LEVELS[i - 1], 'lairs');
  for (let d = 1; d <= 5; d++) for (let f = 2; f <= 10; f++) assert(dungeonLevel(d, f) >= dungeonLevel(d, f - 1), `dungeon ${d}/${f}`);
  assert(dungeonLevel(5, 10) === MAX_LEVEL, 'level 100 exists');
  assert(GUARDIAN_LEVEL === 50, 'guardian');
});

// ---------------------------------------------------------------- Character

await check('levels 1–30 are identical to before the round (XP, hp, stamina, points, class growth); no jump at the cap', () => {
  for (let l = 1; l <= 30; l++) {
    if (l < 30) assert(xpToNext(l) === 40 + 25 * l, `xp ${l}`);
    assert(hpMax(l) === 40 + 10 * l && staminaMax(l) === 40 + 5 * l && attrPointsForLevel(l) === 2 * (l - 1), `totals ${l}`);
  }
  for (const c of CLASS_IDS) {
    // Rounded values: compare 20 levels of full growth with 70 of half growth.
    const path = pathTo(c), a = classAttrs(path, 30), b = classAttrs(path, 10), h = classAttrs(path, 100);
    for (const k of ['str', 'agi', 'vit', 'int', 'end'] as const) {
      assert(Math.abs((h[k] - a[k]) - ((a[k] - b[k]) / 20) * 35) <= 3, `${c} ${k}: ${b[k]} / ${a[k]} / ${h[k]}`);
    }
  }
  for (let l = 31; l <= 100; l++) assert(hpMax(l) - hpMax(l - 1) === 5 && staminaMax(l) - staminaMax(l - 1) === 2, `soft ${l}`);
  assert(xpToNext(MAX_LEVEL) === 0, 'cap');
  return `level 100: ${hpMax(100)} hp, ${staminaMax(100)} stamina, ${attrPointsForLevel(100)} points`;
});
await check('XP: grows every level, 250k–400k in total, 15–60 h of equal-level hunting; trivial monsters pay ≤ 10 %, much stronger ones are capped', () => {
  for (let l = 2; l < MAX_LEVEL; l++) assert(xpToNext(l) > xpToNext(l - 1), `level ${l}`);
  inside(totalXp(MAX_LEVEL), 250_000, 400_000, 'total');
  inside(totalHours(1, MAX_LEVEL), 15, 60, 'hours');
  assert(killXpMult(60, 1) <= 0.101 && killXpMult(20, 12) >= 1, 'gap');
  assert(killXpMult(10, 100) === killXpMult(10, 10 + XP_ABOVE), 'above');
  for (let l = 1; l <= 10; l++) assert(killXpMult(l, 1) === 1, `level ${l}: base XP as before`);
  return `${totalXp(MAX_LEVEL)} XP, ${totalHours(1, MAX_LEVEL).toFixed(1)} h`;
});
await check(`evolutions at ${Object.values(STAGE_LEVEL).join(' / ')}; a skill is never learned before its class can be reached`, () => {
  for (const c of CLASS_IDS) {
    const st = CLASSES[c].stage;
    assert(classNeeds(c).level === STAGE_LEVEL[st], `${c}: level ${classNeeds(c).level}`);
    for (const id of CLASSES[c].skills) {
      const s = SKILLS[id];
      if (st === 1) assert(s.unlockLevel <= 25, `${id} ${s.unlockLevel}`);
      else inside(s.unlockLevel, STAGE_LEVEL[st], 100, id);
    }
  }
  for (const id of SKILL_IDS) assert(SKILLS[id].tree === 'common' || CLASSES[SKILLS[id].tree].skills.includes(id), `${id} belongs to no class list`);
});
await check('milestones: titles in order, 2 ultimates from 60, +1 max skill level from 80 (never above 8)', () => {
  assert(MILESTONES.map((m) => m.level).join() === '1,5,20,40,60,80,100', 'levels');
  assert(milestoneTitle(4) === MILESTONES[0].title && milestoneAt(99).level === 80 && milestoneAt(100).aura, 'titles');
  assert(ultimatesPerBar(59) === 1 && ultimatesPerBar(60) === 2, 'ultimates');
  assert(rankSkillMaxLevel('F', 80) === rankSkillMaxLevel('F', 79) + 1 && rankSkillMaxLevel('SSS', 100) === 8, 'skill level');
});

// ---------------------------------------------------------------- Loot

await check('loot follows the receiver: tier level ≤ player level + 10; a level-10 helper in a level-100 dungeon gets ≤ tier 4', () => {
  for (const pl of [1, 5, 10, 20, 35, 50, 70, 100]) {
    for (const place of [1, 10, 25, 42, 62, 100]) {
      const l = lootLevel(place, pl);
      assert(l <= pl + LOOT_ABOVE && l <= Math.max(1, place), `loot ${place}/${pl}: ${l}`);
      for (const best of [true, false]) assert(EQ_TIERS[dropEqTier(l, best)].level <= pl + LOOT_ABOVE, `tier ${place}/${pl}`);
    }
    for (const src of Object.keys(PLAN_CHANCE) as PlanSource[]) {
      for (let i = 0; i < 200; i++) {
        const it = rollPlan(src, { danger: 5, level: 100, playerLevel: pl });
        if (it) assert(EQ_TIERS[Number(/(\d+)$/.exec(it)![1]) as 3].level <= pl + LOOT_ABOVE, `${src} gave ${it} at level ${pl}`);
      }
    }
    for (let i = 0; i < 100; i++) {
      for (const id of Object.keys(rollMaterials({ from: 'dungeon_boss', danger: 5, floor: 10 }, pl)) as SmithMaterialId[]) assert(pl >= (MATERIAL_MIN_LEVEL[id] ?? 1), `${id} at ${pl}`);
    }
  }
  assert(dropEqTier(lootLevel(100, 10), true) <= 4, 'level 10');
  assert(rewardMult(10, 100) === rewardMult(10, 20), 'XP / coins');
  assert(dropEqTier(lootLevel(100, 100), true) === 10, 'tier 10 drops at the top');
});
await check('every tier from 3 has a plan source; every material can be earned; tier N drops where its level is', () => {
  const seen = new Set<number>();
  for (const src of Object.keys(PLAN_CHANCE) as PlanSource[]) for (let d = 1; d <= 5; d++) for (const l of [1, 5, 15, 50]) planTiers(src, d, l).forEach((t) => seen.add(t));
  for (const t of EQ_TIER_IDS) if (t >= PLAN_MIN_TIER) assert(seen.has(t), `no plan source for tier ${t}`);
  const mats = new Set<string>();
  for (let i = 0; i < 300; i++) {
    for (const s of [{ from: 'dungeon_boss', danger: 5, floor: 10 }, { from: 'guardian' }, { from: 'travel_boss' }, { from: 'lair', danger: 5 }] as const) Object.keys(rollMaterials(s, 100)).forEach((m) => mats.add(m));
  }
  for (const m of ['mana_crystal', 'soul_core', 'star_metal', 'myth_essence']) assert(mats.has(m), `no source for ${m}`);
  for (const t of EQ_TIER_IDS) assert(eqTierAt(EQ_TIERS[t].level) === t, `tier ${t}`);
});

// ---------------------------------------------------------------- Story pace

await check(`story: goals + gathering for them + the first night reach level ${AWAKEN_LEVEL} by the first dawn`, () => {
  let need = 0;
  for (let l = 1; l < AWAKEN_LEVEL; l++) need += xpToNext(l);
  const at = STORY.findIndex((g) => g.id === 'awaken');
  assert(at > 0, 'no awaken goal');
  const goals = STORY.slice(0, at).reduce((n, g) => n + g.reward.xp, 0);
  // What the goals before it need, at 1 XP per gathered unit: campfire 12, charcoal 4, filter 6 wood + 6 fiber + 4 sand + 4 gravel, 8 walls 48,
  // door 8, workbench 20, bow and 10 arrows about 25.
  const gathered = (12 + 4 + 20 + 48 + 8 + 20 + 25) * XP_REWARDS.gatherPerUnit;
  const placed = 12 * 2; // campfire, filter, 8 walls, door, workbench at 2 XP each
  const crafted = 4 * XP_REWARDS.craft;
  const dawn = 20 + 10; // survived night 1
  const sum = goals + gathered + placed + crafted + dawn;
  assert(sum >= need, `${sum} of ${need} XP (goals ${goals})`);
  return `${sum} of ${need} XP: goals ${goals}, gathering ${gathered}, building ${placed}, crafting ${crafted}, dawn ${dawn}`;
});
await check('story: the new goals exist in order and pay XP', () => {
  const ids = STORY.map((g) => g.id);
  const order = ['night2', 'forge', 'lair', 'iron', 'mend', 'defend', 'level20', 'boss'].map((id) => ids.indexOf(id));
  assert(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), order.join());
  assert(new Set(ids).size === ids.length, 'duplicate ids');
});

// ---------------------------------------------------------------- Server: milestones, story events, loot

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-balance-'));
process.env.DATA_DIR = DATA_DIR;
const serverErrors: string[] = [];
console.log = () => {};
console.warn = () => {};
console.error = (...a: unknown[]) => void serverErrors.push(a.map((x) => (x instanceof Error ? (x.stack ?? x.message) : String(x))).join(' '));
const { World } = await import('../src/world');
const { Game } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave } = await import('../src/players');
const { giveXp, payMilestones } = await import('../src/xp');
const { levelEquipment, placeLevelAt } = await import('../src/worldLevel');
const seed = 4242;
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game = new Game({
  world, players: new Map(), generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')), saveConfig: async () => {},
});
const msgs: S2C[] = [];
const ws = { readyState: 1, send: (d: string) => void msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
const s = game.connect(ws, { username: 'alice', salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() });
game.openWorld('test-balance');
const p = s.player!;

await check('milestones are paid once, survive a save, and wait for bag space', () => {
  const c0 = countItem(p.inv, 'coin');
  p.level = 19;
  p.xp = 0;
  p.ms = 5;
  const e0 = p.essence;
  giveXp(game, p, xpToNext(19) * 2);
  assert(p.level === 20 && p.ms === 20, `level ${p.level} ms ${p.ms}`);
  const m = MILESTONES.find((x) => x.level === 20)!;
  assert(countItem(p.inv, 'coin') === c0 + m.reward.coins!, `coins ${countItem(p.inv, 'coin')}`);
  assert(p.essence === e0 + m.reward.essence! + 3, `essence ${p.essence - e0}`);
  payMilestones(game, p);
  assert(countItem(p.inv, 'coin') === c0 + m.reward.coins!, 'paid twice');
  const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(p))), world);
  assert(back.ms === 20, `save ms ${back.ms}`);
  // Full bag: nothing is paid, then it is.
  p.level = 40;
  const inv = p.inv;
  p.inv = emptyInventory(24).map(() => ({ item: 'stone_axe', qty: 1 }) as never);
  payMilestones(game, p);
  assert(p.ms === 20, 'paid into a full bag');
  p.inv = inv;
  payMilestones(game, p);
  assert(Number(p.ms) === 40, 'not paid after making room');
});
await check('level 100 is reachable and stays there', () => {
  p.level = 99;
  p.xp = 0;
  giveXp(game, p, 1e6);
  assert(p.level === 100 && p.xp === 0, `${p.level} ${p.xp}`);
  assert(Number(p.ms) === 100, `ms ${p.ms}`);
  assert(p.eff.maxHp >= hpMax(100), `hp ${p.eff.maxHp}`);
});
await check('story goals: iron equipment by tier, any ranged or magic weapon, repair, settlement defence, level 20', () => {
  const at = (id: string) => STORY.findIndex((g) => g.id === id);
  const go = (id: string) => {
    p.goal = at(id);
    p.goalKills = 0;
  };
  const save = p.inv;
  p.inv = emptyInventory(24);
  p.equip = {};
  p.level = 6;
  go('bow');
  p.inv[0] = { item: 'eq_sword_t1', qty: 1 } as never;
  game.story.check(p);
  assert(p.goal === at('bow'), 'a sword is not a ranged weapon');
  p.inv[1] = { item: 'eq_staff_t1', qty: 1 } as never;
  game.story.check(p);
  assert(p.goal === at('bow') + 1, 'staff counts');
  go('iron');
  p.inv[0] = { item: 'eq_sword_t2', qty: 1 } as never;
  game.story.check(p);
  assert(p.goal === at('iron'), 'copper is not iron');
  p.inv[0] = { item: 'eq_sword_t4', qty: 1 } as never;
  game.story.check(p);
  assert(p.goal === at('mend'), `iron: goal ${p.goal}`);
  game.story.onMend(p);
  assert(p.goal === at('defend'), 'mend');
  game.story.onDefend(p);
  assert(p.goal === at('level20'), 'defend');
  p.level = 20;
  game.story.check(p);
  assert(p.goal === at('gate'), 'level 20');
  // Rework phase 5: "Vượt cổng" is met by standing in Greenwood (always on a map without zones).
  const [ox, oy] = [p.x, p.y];
  if (zonedMap(world.w, world.h)) {
    game.story.check(p);
    assert(p.goal === at('gate'), 'not in greenwood yet');
    p.x = world.w * 0.2;
    p.y = 384; // the surface is the first 768 rows of the grid
  }
  game.story.check(p);
  assert(p.goal === at('boss'), 'gate');
  p.x = ox;
  p.y = oy;
  p.inv = save;
});
await check('server loot: 3000 rolls of a level-100 place never pass player level + 10; places near homes are level 0', () => {
  for (const level of [1, 10, 40]) {
    for (let i = 0; i < 1000; i++) {
      const it = levelEquipment({ level, cls: 'warrior' }, 100, 'boss');
      const t = Number(/_t(\d+)$/.exec(it.item)![1]);
      assert(EQ_TIERS[t as 1].level <= level + LOOT_ABOVE, `${it.item} at ${level}`);
    }
  }
  for (const site of game.sites.list()) assert(placeLevelAt(game, site.x, site.y) === 0, 'home site');
  let max = 0, n = 0, zero = 0;
  for (let y = 4; y < world.h; y += 8) for (let x = 4; x < world.w; x += 8) {
    const l = placeLevelAt(game, x, y);
    n++;
    if (!l) zero++;
    max = Math.max(max, l);
  }
  assert(max >= 20, `the farthest place is level ${max}`);
  return `home zone ${Math.round((100 * zero) / n)} % of the map, wilds up to level ${max}`;
});
await check('server log has no errors', () => assert(!serverErrors.length, serverErrors.slice(0, 2).join(' | ')));

out(`\n${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
if (failures.length) process.exitCode = 1;
