/** Looks of the NPCs (shared/npcLooks.ts) on whole maps: stable, valid, no twins in one settlement, important people by hand, all adults. Run: npm run test-npc-looks -w server [-- seed …] */
import { ENVOY_LOOKS, FACTIONS, HAIR_KIN, LOOK_BEARDS, LOOK_EYES, LOOK_FACES, LOOK_HAIRS, LOOK_HAIR_COLORS, LOOK_MARKS, LOOK_SKINS, RACES, RULER_LOOKS, colorGap, npcDress, npcLook, npcPersona, type NpcLookIn } from '../../shared/index';
import type { NpcSite } from '../src/atlasTypes';
import { generateMap } from '../src/mapgen';

let passed = 0;
let failed = 0;
const ok = (c: unknown, what: string): void => {
  if (c) passed++;
  else {
    failed++;
    console.log(`FAIL ${what}`);
  }
};
/** What the client knows of an NPC (NpcState), as it arrives over the wire. */
const wire = (n: NpcSite): NpcLookIn => JSON.parse(JSON.stringify({ id: n.id, name: n.name, role: n.role, loc: n.loc, look: n.look, race: n.race, g: n.g, ages: n.ages }));
const sig = (n: NpcLookIn): string => JSON.stringify([npcLook(n), npcDress(n)]);
/** The clothes seen from afar: cloth, hat, apron. */
const clothes = (n: NpcLookIn): string => {
  const d = npcDress(n);
  return [n.role, d.body, d.pat, d.main, d.hat, d.hatMain].join();
};
const HEX = /^#[0-9a-f]{6}$/i;

let first = true;
const seeds = process.argv.slice(2).map(Number);
for (const seed of seeds.length ? seeds : [1, 7, 42, 1234, 99999]) {
  const npcs = generateMap(seed).atlas.npcs;
  // One restart is enough: generating a whole world takes seconds.
  const again = new Map((first ? generateMap(seed).atlas.npcs : npcs).map((n) => [n.id, n]));
  first = false;
  const tag = `seed ${seed}`;
  ok(npcs.every((n) => again.has(n.id) && sig(wire(n)) === sig(wire(again.get(n.id)!))), `${tag}: the same people after a restart`);
  // Walking about, a visit indoors or a stay in another town (NpcState.loc changes) change nobody; guards never travel.
  ok(npcs.every((n) => sig(wire(n)) === sig(wire(n)) && (n.role === 'guard' || sig({ ...wire(n), loc: 'elsewhere' }) === sig(wire(n)))), `${tag}: the same person everywhere`);

  const places = new Map<string, NpcLookIn[]>();
  for (const n of npcs) places.set(n.loc, [...(places.get(n.loc) ?? []), wire(n)]);
  for (const [loc, list] of places) {
    ok(new Set(list.map(sig)).size === list.length, `${tag}: twins in ${loc}`);
    const seen = new Map<string, string>();
    for (const n of list) {
      const c = clothes(n);
      ok(!seen.has(c), `${tag}: ${n.name} and ${seen.get(c)} (${n.role}) wear the same in ${loc}`);
      seen.set(c, n.name);
    }
  }
  const looks = new Set(npcs.map((n) => sig(wire(n)))).size;
  ok(looks === npcs.length, `${tag}: ${looks} different looks for ${npcs.length} people`);

  for (const n of npcs) {
    const l = npcLook(n);
    const d = npcDress(n);
    const race = RACES[n.race ?? 'human'];
    ok(l.body === npcPersona(n).gender && npcPersona(n).age >= 22, `${tag}: ${n.name} is an adult of their own body`);
    ok(l.hair < LOOK_HAIRS.length && l.hairColor < LOOK_HAIR_COLORS.length && l.skin < (n.race && n.race !== 'human' ? race.skins : LOOK_SKINS).length, `${tag}: ${n.name} hair and skin ${JSON.stringify(l)}`);
    ok(l.eyes! < LOOK_EYES.length && l.face! < LOOK_FACES.length && l.mark! < LOOK_MARKS.length && l.beard! < LOOK_BEARDS.length && (l.body === 'm' || !l.beard), `${tag}: ${n.name} face ${JSON.stringify(l)}`);
    if (n.role !== 'guard') ok(colorGap(d.main, (l.race ? race.skins : LOOK_SKINS)[l.skin]!) >= 50, `${tag}: ${n.name} (${n.race} ${n.role}) wears ${d.main}, the colour of the skin`);
    ok([d.main, d.trim, d.under, d.hatMain, d.hatTrim, d.apron ?? d.main, ...(d.acc ?? []).flatMap((a) => [a.main, a.trim])].every((c) => HEX.test(c!)), `${tag}: ${n.name} colours ${JSON.stringify(d)}`);
  }
  for (const f of Object.values(FACTIONS)) {
    const ruler = npcs.find((n) => n.id === `np_${f.id}_ruler`);
    const envoy = npcs.find((n) => n.id === `np_${f.id}_envoy`);
    ok(ruler && npcDress(wire(ruler)) === RULER_LOOKS[f.id].dress && npcLook(wire(ruler)).hair === RULER_LOOKS[f.id].look.hair, `${tag}: ruler of ${f.id}`);
    ok(envoy && npcDress(wire(envoy)) === ENVOY_LOOKS[f.id], `${tag}: envoy of ${f.id}`);
  }
  const elders = npcs.filter((n) => n.role === 'elder' && !n.ruler && (n.race ?? 'human') === 'human');
  ok(elders.length > 0 && new Set(elders.map((n) => npcDress(wire(n)))).size === Math.min(8, elders.length), `${tag}: ${elders.length} village elders dressed alike`);
  const fairies = npcs.filter((n) => n.race === 'fairy');
  ok(fairies.length >= 3 && fairies.every((n) => n.faction === 'canopy' && n.role !== 'guard'), `${tag}: ${fairies.length} fairies among the elves`);
  console.log(`${tag}: ${npcs.length} people in ${places.size} places, ${fairies.length} fairies`);
}
ok(HAIR_KIN.length === LOOK_HAIRS.length && HAIR_KIN.every((h) => h < 8), 'HAIR_KIN covers every hair style');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
