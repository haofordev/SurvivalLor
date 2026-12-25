/** Cities and villages of the civilizations (cities.ts): npm run test-cities -w server [-- seed …] */
import { CITIES, RACES, Terrain, cityDecor, cityLayout, inCity, npcPersona, tileBlocked, zoneAt } from '../../shared/index';
import { cityPlans } from '../src/cities';
import { generateMap } from '../src/mapgen';
import { sitePlan } from '../src/roomgen';
import { planSettlements } from '../src/settlements';
import { World } from '../src/world';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(5, 20261223);
let bad = 0;
let good = 0;
const ok = (c: unknown, what: string): void => {
  if (c) good++;
  else {
    bad++;
    console.log(`  FAIL ${what}`);
  }
};
const plans = cityPlans();
ok(plans.filter((p) => p.kind === 'capital').length === 12 && plans.filter((p) => p.kind === 'village').length === 19, `12 capitals, 19 villages (${plans.length})`);
ok(plans.every((p) => p.name) && new Set(plans.map((p) => p.name)).size === plans.length, 'every place has its own name');

for (const seed of seeds) {
  const world = World.fromMap(seed, generateMap(seed));
  const a = world.atlas;
  const cities = a.locations.filter((l) => l.city);
  console.log(`seed ${seed}: ${cities.length}/${plans.length} places, ${a.npcs.filter((n) => n.race).length} people, ${a.npcs.length} NPCs`);
  // The sky islands of some seeds have no free circle for the pilgrims' village.
  const missing = plans.filter((p) => !cities.some((l) => l.name === p.name));
  ok(missing.every((p) => p.zone === 'celestial' && p.kind === 'village'), `all built: ${missing.map((p) => p.name).join(', ')}`);
  ok(new Set(a.npcs.map((n) => n.id)).size === a.npcs.length, 'NPC ids are unique');
  ok(new Set(a.npcs.map((n) => n.name)).size === a.npcs.length, 'nobody shares a name');
  const settled = new Map(planSettlements(world).map((s) => [s.loc.id, s]));
  const stands = (x: number, y: number) => !tileBlocked({ w: world.w, h: world.h, terrainAt: (p, q) => world.terrainAt(p, q), nodeAt: () => null, buildingAt: () => null }, Math.floor(x), Math.floor(y), true);
  for (const loc of cities) {
    const tpl = CITIES[loc.city!]!;
    const lay = cityLayout(loc.city!);
    const at = loc.name;
    const sites = a.sites.filter((s) => s.loc === loc.id);
    const people = a.npcs.filter((n) => n.loc === loc.id);
    ok(plans.some((p) => p.name === at && p.zone === zoneAt(loc.x, loc.y, world.w, world.h)), `${at} lies in its zone`);
    ok(sites.length === lay.lots.length && sites.every((s) => s.name && s.style === RACES[tpl.race].arch), `${at}: ${sites.length}/${lay.lots.length} buildings with sign and style`);
    ok(sites.every((s) => sitePlan(a, s.id, seed)), `${at}: every building has a room`);
    ok(cityDecor(loc).length > 5 && cityDecor(loc).every((d) => d.x >= loc.x - tpl.r && d.x <= loc.x + tpl.r), `${at}: street furniture`);
    const big = tpl.kind === 'capital';
    ok(big ? people.length >= 20 && people.length <= 32 : people.length >= 8 && people.length <= 14, `${at}: ${people.length} people`);
    ok(people.every((n) => (n.race === tpl.race || (n.race === 'fairy' && zoneAt(loc.x, loc.y, world.w, world.h) === 'canopy')) && n.faction === tpl.faction && n.home && npcPersona(n).age >= 22 && npcPersona(n).gender === n.g), `${at}: people of their race, adults, housed`);
    ok(people.every((n) => stands(n.x, n.y)), `${at}: everybody stands on open ground`);
    for (const role of big ? ['trader', 'medic', 'smith', 'guard', 'quest', 'innkeeper', 'instructor'] : ['trader', 'medic', 'smith', 'guard', 'innkeeper']) ok(people.some((n) => n.role === role), `${at}: has a ${role}`);
    const ruler = people.filter((n) => n.ruler);
    ok(ruler.length === (big ? 1 : 0) && people.filter((n) => n.envoy).length === (big ? 1 : 0), `${at}: ruler and envoy`);
    if (big) {
      ok(sites.find((s) => s.id === ruler[0]!.work)?.purpose === 'palace' && ruler[0]!.id === `np_${tpl.faction}_ruler`, `${at}: the ruler sits in the palace`);
      const envoy = people.find((n) => n.envoy)!;
      ok(!inCity(loc, envoy.x, envoy.y), `${at}: the envoy waits outside the walls`);
    }
    const s = settled.get(loc.id)!;
    ok(s.guarded && s.gates.length >= (big ? tpl.gates.length : 1) && s.patrol.length >= 4, `${at}: ${s.gates.length} gates, ${s.patrol.length} patrol points`);
    ok([...s.gates, ...s.patrol].every((p) => stands(p.x, p.y) && (!big || inCity(loc, p.x, p.y))), `${at}: guards stay inside`);
    ok(s.npcs.every((n) => n.home.room), `${at}: everybody sleeps indoors`);
    const floor = s.npcs.filter((n) => !n.home.on).length;
    ok(floor <= people.length * 0.35, `${at}: ${floor} of ${people.length} without a bed`);
    let wet = 0;
    for (const k of lay.mat) if (k === 'o') wet++;
    if (wet && zoneAt(loc.x, loc.y, world.w, world.h) === 'reef') ok(world.terrainAt(loc.x, loc.y) !== undefined && [...Array((2 * tpl.r + 1) ** 2).keys()].some((k) => world.terrainAt(loc.x - tpl.r + (k % (2 * tpl.r + 1)), loc.y - tpl.r + Math.floor(k / (2 * tpl.r + 1))) === Terrain.AirVent), `${at}: has air`);
  }
}
console.log(bad ? `${bad} FAILED, ${good} passed` : `all ${good} passed`);
process.exit(bad ? 1 : 0);
