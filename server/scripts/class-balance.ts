/**
 * Class DPS spread through the real engine: every class at the same level and gear against dummies that do not die, for one
 * target and for a pack of three. Prints the median per stage and the classes outside ±35% of it. Nothing is asserted: it is
 * a tool for tuning shared/class/*.ts.
 *
 *   npm run class-balance -w server            (level 90; ALL=1: every class)        npm run class-balance -w server -- 60
 *
 * FIT=1 rewrites shared/class/tune.ts so that every class lands in its band around the stage median (about a minute).
 *
 * Assumptions: best tier usable, rarity 1, +2; points two thirds main attribute, one third VIT; skills at level 5; no rank,
 * mastery, ascension or talents; first weapon of the class that its skills accept; the 4 skills that add most damage (at most
 * two ultimates) used as soon as ready, normal hits in between; one weak monster hit every 4 s (melee) or 8 s (ranged).
 * The clock is simulated, so sword combos and charged shots count.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CLASSES, CLASS_IDS, CLASS_TUNE, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, EQ_BASES, EQ_SET_PARTS, INV_SIZE, MOVESET, SKILLS, SKILL_BAR_SIZE, addItem, attrPointsForLevel,
  barSkill, emptyAttrs, emptyInventory, eqId, pathTo, staminaRegenPerSec, weaponStats,
  type AttrId, type ClassId, type EqBase, type OwnSkill, type SkillId, type Slot, type WeaponCat,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game } from '../src/game';
import type { Monster } from '../src/monsters';
import { eqTierFor } from './balanceLib';

const LEVEL = Number(process.argv[2]) || 90;
const OUTLIER = 0.35;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-class-balance-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
console.log = console.warn = () => {};

let clock = 1e6; // ms, instead of the real one
Object.defineProperty(performance, 'now', { value: () => clock });
let rnd = 1;
Math.random = () => {
  rnd = (rnd * 48271) % 2147483647;
  return rnd / 2147483647;
};

const { World } = await import('../src/world');
const { perkOf, rtOf, updateActions } = await import('../src/action');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { attackCooldownMult, findFreeSpot, refreshPower } = await import('../src/players');
const { monsterHitsPlayer } = await import('../src/combat');
const { tickMonsterStatus, tickPlayerStatus } = await import('../src/status');
const { tickResource } = await import('../src/resource');

const seed = 5151;
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game: Game = new GameClass({
  world, players: new Map(), generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
  saveConfig: async () => {},
});
const ws = { readyState: 1, send: () => {}, close: () => {}, terminate: () => {} } as unknown as WebSocket;
const account: Account = { username: 'tester', salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
const s = game.connect(ws, account);
game.openWorld('test');
const p = s.player!;
p.lookSet = true;
p.guard = null;
world.day = 4;
world.t = game.dayFraction / 2;

const SPOT = (() => {
  for (let i = 0; i < 20000; i++) {
    const c = findFreeSpot(world, 20 + Math.random() * (world.w - 40), 20 + Math.random() * (world.h - 40), 2);
    if (!c || [...world.byType('core')].some((h) => Math.hypot(h.x - c.x, h.y - c.y) < 30)) continue;
    let free = true;
    for (let dx = -6; dx <= 10 && free; dx++) for (let dy = -4; dy <= 4 && free; dy++) free = !!findFreeSpot(world, c.x + dx, c.y + dy, 0);
    if (free) return c;
  }
  throw new Error('no open spot');
})();

const tier = eqTierFor(LEVEL);
const item = (b: EqBase): Slot => ({ item: eqId(b, tier), qty: 1, rar: 1, lvl: 2 }) as Slot;
const fits = (w: WeaponCat, needs: OwnSkill['needs']): boolean => !needs || EQ_BASES[w].weapon!.skill === needs;
/** Its first weapon that most of its own skills accept. */
function weaponOf(cls: ClassId): WeaponCat {
  const score = (w: WeaponCat): number => CLASSES[cls].skills.filter((id) => fits(w, SKILLS[id].needs)).length;
  return CLASSES[cls].weapons.filter((w) => EQ_BASES[w].weapon).reduce((a, b) => (score(b) > score(a) ? b : a));
}

function become(line: ClassId[], w: WeaponCat, bar: SkillId[]): void {
  game.minions.clear(p);
  game.projectiles.clear();
  game.monsters.clear();
  const cls = line[line.length - 1];
  const type = EQ_BASES[w].weapon!.type;
  const main: AttrId = type === 'melee' ? 'str' : type === 'ranged' ? 'agi' : 'int';
  const pts = attrPointsForLevel(LEVEL);
  Object.assign(p, {
    dead: false, level: LEVEL, line, cls, asc: [], rank: null, mastery: { level: 1, xp: 0 }, alloc: emptyAttrs(), talents: {}, status: [], cc: {}, shield: null,
    empower: null, skillReady: {}, gcdUntil: -1e9, lastCombatSim: -1e9, res: 0, resOf: '', sel: 0, x: SPOT.x, y: SPOT.y, inv: emptyInventory(INV_SIZE), equip: {},
  });
  p.alloc[main] = Math.ceil((pts * 2) / 3);
  p.alloc.vit = pts - p.alloc[main];
  p.inv[0] = item(w);
  addItem(p.inv, 'arrow', 5000);
  for (const part of [...EQ_SET_PARTS, 'ring', 'amulet'] as const) p.equip[part] = item(part as EqBase);
  if (!EQ_BASES[w].weapon!.twoHanded) p.equip.offhand = item('shield');
  p.skills = Object.fromEntries(bar.map((id) => [id, 5]));
  p.skillBar = Array.from({ length: SKILL_BAR_SIZE }, (_, i) => bar[i] ?? null);
  refreshPower(p);
  tickResource(game, p, 0);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
}

const HP = 1e12;
/** Damage per second over `sec` seconds against `n` dummies. */
function dps(line: ClassId[], w: WeaponCat, bar: SkillId[], n: number, sec: number): number {
  rnd = 7;
  become(line, w, bar);
  const stats = weaponStats(p.inv[0]!.item);
  const dist = stats.ranged ? 4.5 : 1.3;
  const at = [[dist, 0], [dist + 0.2, 0.9], [dist + 0.2, -0.9]].slice(0, n);
  const mobs: Monster[] = at.map(([dx, dy]) => {
    const m = game.mobs.create('bat', SPOT.x + dx, SPOT.y + dy, 1, 1); // neither beast nor undead, no armor
    m.noBurn = true;
    m.hp = m.maxHp = HP;
    game.monsters.set(m.id, m);
    return m;
  });
  const m = mobs[0];
  const own = bar.map((id) => barSkill(id, p.skillBar, p.line, p.asc));
  const charge = stats.trait?.kind === 'charge' ? stats.trait : null;
  const every = stats.ranged ? 160 : 80; // ticks between monster hits
  const ticks = sec * 20;
  let done = 0;
  for (let t = 1; t <= ticks; t++) {
    clock += 50;
    world.simTime += 0.05;
    game.projectiles.update();
    tickPlayerStatus(game, p, world.simTime);
    tickResource(game, p, 0.05);
    for (const x of mobs) tickMonsterStatus(game, x, world.simTime);
    game.minions.update(0.05);
    if (world.simTime - p.lastHitSim >= 1) p.stamina = Math.min(p.eff.maxStamina, p.stamina + staminaRegenPerSec(p.eff) * 0.05);
    if (t % every === 0) {
      p.hp = p.eff.maxHp;
      monsterHitsPlayer(game, m, p, p.eff.maxHp * 0.1);
    }
    p.x = SPOT.x;
    p.y = SPOT.y;
    if (world.simTime >= p.gcdUntil) {
      for (let i = 0; i < own.length; i++) {
        if (world.simTime < (p.skillReady[own[i].id] ?? -1e9)) continue;
        const c = p.castN;
        game.handleMessage(s, { t: 'skill', slot: i, x: m.x, y: m.y, id: m.id });
        if (p.castN !== c) break;
      }
    }
    // Charge weapons: the full charge when it gives more damage per second than quick hits.
    const cd = stats.cooldown * attackCooldownMult(p, world.simTime);
    const k = perkOf(p)?.chargeMult ?? 1;
    const heavy = MOVESET[stats.cat ?? 'fist'].heavy;
    const hold = charge && charge.max / (cd + charge.sec * k) > charge.min / cd ? charge.sec * k : heavy && heavy.mult / (cd + heavy.sec * k) > 1 / cd ? heavy.sec * k : 0;
    const rt = rtOf(p);
    if (hold && rt.st.kind !== 'charge') game.handleMessage(s, { t: 'charge', on: true });
    if (!hold || (rt.st.kind === 'charge' && world.simTime - rt.chargeAt >= hold)) game.handleMessage(s, { t: 'attack', a: Math.atan2(m.y - p.y, m.x - p.x), ...(hold ? (charge ? { charge: 1 } : { heavy: 1 }) : {}) });
    updateActions(game, 0.05);
    mobs.forEach((x, i) => {
      done += HP - x.hp;
      x.hp = HP;
      x.x = SPOT.x + at[i][0]; // pushes do not move it
      x.y = SPOT.y + at[i][1];
      x.a = Math.PI; // faces the player
    });
  }
  if (!Number.isFinite(done) || p.dead) throw new Error(`${line.at(-1)}: ${done}, dead ${p.dead}`);
  return done / sec;
}

interface Row { cls: ClassId; stage: number; line: string; weapon: WeaponCat; plain: number; one: number; pack: number; bar: string }
let rows: Row[] = [];
function measure(): void {
rows = [];
for (const cls of CLASS_IDS) {
  const line = pathTo(cls);
  const w = weaponOf(cls);
  const pool = line.flatMap((c) => CLASSES[c].skills).filter((id) => SKILLS[id].enabled !== false && SKILLS[id].unlockLevel <= LEVEL && fits(w, SKILLS[id].needs));
  const pick = (n: number): SkillId[] => {
    const plain = dps(line, w, [], n, 24);
    const gains = pool.map((id) => [id, dps(line, w, [id], n, 24) - plain] as const).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const bar: SkillId[] = [];
    for (const [id] of gains) {
      if (bar.length === SKILL_BAR_SIZE) break;
      if (SKILLS[id].kind !== 'ultimate' || bar.filter((x) => SKILLS[x].kind === 'ultimate').length < 2) bar.push(id);
    }
    return bar;
  };
  const bar = pick(1);
  rows.push({
    cls, stage: CLASSES[cls].stage, line: CLASSES[cls].line, weapon: w, plain: dps(line, w, [], 1, 60), one: dps(line, w, bar, 1, 60), pack: dps(line, w, pick(3), 3, 60), bar: bar.join(' '),
  });
}
}
measure();

const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** Score of a class against its stage: one target counts 60%, the pack 40% (geometric). */
const score = (r: Row, m1: number, m3: number): number => (r.one / m1) ** 0.6 * (r.pack / m3) ** 0.4;
/** Healers, tanks and buffers bring something else than damage: they may stay lower. */
function support(c: ClassId): boolean {
  const m = CLASSES[c].passive.mods ?? {};
  return CLASSES[c].line === 'healer' || !!(m.guard && m.guard > 0) || !!m.def || !!m.block || !!m.defMult || !!m.heal || /Đỡ|chắn|hộ|Phòng thủ|Hỗ trợ/i.test(CLASSES[c].role);
}
if (process.env.FIT) {
  for (let round = 0; round < 6; round++) {
    let worst = 0;
    for (const stage of [2, 3, 4]) {
      const list = rows.filter((r) => r.stage === stage);
      const m1 = median(list.map((r) => r.one));
      const m3 = median(list.map((r) => r.pack));
      for (const r of list) {
        const x = score(r, m1, m3);
        const want = Math.max(support(r.cls) ? 0.74 : 0.87, Math.min(1.15, x));
        worst = Math.max(worst, Math.abs(want / x - 1));
        if (Math.abs(want / x - 1) < 0.02) continue;
        // Only skills and minions are corrected; the part from normal hits stays, hence a little more than the ratio.
        const old = 1 + (CLASS_TUNE[r.cls] ?? 0);
        CLASS_TUNE[r.cls] = Math.round((Math.max(0.6, Math.min(1.8, old * (want / x) ** 1.4)) - 1) * 100) / 100;
      }
    }
    out(`round ${round + 1}: largest correction ${(worst * 100).toFixed(0)}%`);
    if (worst < 0.03) break;
    measure();
  }
  const file = new URL('../../shared/class/tune.ts', import.meta.url);
  const head = fs.readFileSync(file, 'utf8').split('export const')[0];
  const body = Object.entries(CLASS_TUNE).filter(([, v]) => v).map(([k, v]) => `  ${k}: ${v},`).join('\n');
  fs.writeFileSync(file, `${head}export const CLASS_TUNE: Record<string, number> = {\n${body}\n};\n`);
}
const pct = (v: number, m: number): string => `${v >= m ? '+' : ''}${Math.round((v / m - 1) * 100)}%`.padStart(6);
out(`level ${LEVEL}, tier ${tier}; damage per second`);
for (const stage of [1, 2, 3, 4]) {
  const list = rows.filter((r) => r.stage === stage);
  const m1 = median(list.map((r) => r.one));
  const m3 = median(list.map((r) => r.pack));
  out(`\nstage ${stage}: ${list.length} classes; median one target ${m1.toFixed(0)}, pack of 3 ${m3.toFixed(0)}`);
  for (const l of new Set(list.map((r) => r.line))) {
    const x = list.filter((r) => r.line === l);
    out(`  ${l.padEnd(9)} median ${pct(median(x.map((r) => r.one)), m1)} one, ${pct(median(x.map((r) => r.pack)), m3)} pack`);
  }
  for (const r of [...list].sort((a, b) => b.one - a.one)) {
    const off = Math.abs(r.one / m1 - 1) > OUTLIER;
    const offPack = Math.abs(r.pack / m3 - 1) > OUTLIER;
    if (off || offPack || process.env.ALL) out(`  ${off ? '*' : ' '}${offPack ? '+' : ' '} ${r.cls.padEnd(22)} ${r.weapon.padEnd(10)} hits only ${r.plain.toFixed(0).padStart(6)}  one ${r.one.toFixed(0).padStart(6)} ${pct(r.one, m1)}  pack ${r.pack.toFixed(0).padStart(6)} ${pct(r.pack, m3)}  ${r.bar}`);
  }
}
out('\n* outside ±35% on one target, + on the pack');
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(0);
