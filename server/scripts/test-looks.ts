/**
 * Looks and wardrobe (character rework, 2026-12-25; shared/appearance.ts):
 * - cosmetics never change a number of the character;
 * - the wardrobe is made safe (unknown ids, wrong slot, junk, slots a people has not, level not reached), saved and loaded;
 * - saves from before the wardrobe and the new Look fields load without losing anything;
 * - every people has clothes, feature options, looks inside the ranges, colours on the client and something to say.
 * No network, no ports (fake sockets, like test-progression.ts).
 *
 *   npx tsx scripts/test-looks.ts      (from server/; or: npm run test-looks -w server)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import type { WebSocket } from 'ws';
import {
  COSMETIC, COSMETICS, COS_SLOTS, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, FACTIONS, FACTION_ORDER, HIDEABLE, INV_SIZE, LOOK_BEARDS, LOOK_EYES, LOOK_FACES, LOOK_HAIRS, LOOK_HAIR_COLORS, LOOK_MARKS, LOOK_SKINS,
  PLAYABLE_RACES, RACES, RACE_FEATURES, RACE_ORDER, RACE_OUTFITS, RACE_PERKS, appearanceOf, cosFor, cosOpen, cosSlotOpen, homeFaction, lookSizes, newWardrobe, randomLook, raceOf, sanitizeLook, sanitizeWardrobe, startRep,
  type Look, type RaceId, type S2C, type Wardrobe,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-looks-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
const serverErrors: string[] = [];
console.log = console.warn = () => {};
console.error = (...a: unknown[]) => void serverErrors.push(a.map(String).join(' '));

const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave, publicState } = await import('../src/players');
const { givenName } = await import('../src/cityNames');
const { BY_RACE } = await import('../src/lines/race');
const { VOICES } = await import('../src/lines/raceVoice');
const { greeting, topicLine } = await import('../src/npcLines');
/** Colours of a people in a table of a client painter, read as text (the painters need a browser). */
const clientColours = (file: string, table: string, race: RaceId): string[] | null => {
  const text = fs.readFileSync(path.join(import.meta.dirname, '../../client/src/game/art', file), 'utf8');
  const body = text.slice(text.indexOf(`const ${table}`)).split('\n};')[0]!;
  return new RegExp(`^  ${race}: \\[(.*)\\]`, 'm').exec(body)?.[1]?.match(/#[0-9a-f]{6}/g) ?? null;
};

let passed = 0;
let failed = 0;
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failed++;
    out(`FAIL  ${name}: ${(err as Error).message}`);
  }
}

const seed = 4242;
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game: Game = new GameClass({
  world, players: new Map(), generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
  saveConfig: async () => {},
});
const msgs: S2C[] = [];
const ws = { readyState: 1, send: (d: string) => void msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
const s: Session = game.connect(ws, { username: 'alice', salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() } as Account);
game.openWorld('test-looks');
const p: Player = s.player!;
const say = (m: Record<string, unknown>): string[] => {
  const from = msgs.length;
  game.handleMessage(s, m);
  return msgs.slice(from).flatMap((x) => (x.t === 'toast' ? [x.text] : []));
};
const FULL: Wardrobe = { wear: Object.fromEntries(COS_SLOTS.map((k) => [k, COSMETICS.filter((c) => c.slot === k).at(-1)!.id])), hide: [...HIDEABLE] };
/** Everything SelfState says except the wardrobe itself. */
const numbers = (): string => {
  const { ward: _w, ...rest } = game.selfStateFor(p);
  return JSON.stringify([rest, p.eff, p.power]);
};

check('character creation: the picked people, body and clothes stay; the people cannot be changed later', () => {
  say({ t: 'wardrobe', ward: { wear: { outfit: 'traveler' }, hide: [] } });
  say({ t: 'look', look: { race: 'fairy', body: 'f', skin: 3, hair: 12, hairColor: 13, eyes: 9, face: 5, mark: 7, beard: 2, feat: 2, pat: 2 } });
  assert(p.lookSet && same(p.look, { race: 'fairy', body: 'f', skin: 3, hair: 12, hairColor: 13, eyes: 9, face: 5, mark: 7, feat: 2, pat: 2 }), JSON.stringify(p.look));
  assert(p.ward.wear.outfit === 'traveler', 'outfit of the creation screen lost');
  say({ t: 'look', look: { ...p.look, race: 'elf', eyes: 1 } });
  assert(raceOf(p.look) === 'fairy' && p.look.eyes === 1, 'race changed after creation');
});

check('cosmetics never change a number, with gear on and with the gear hidden', () => {
  p.level = 100;
  const wear: Partial<Record<string, string>> = { armor: 'eq_armor_t5', head: 'eq_head_t5', offhand: 'eq_shield_t5' };
  for (const [slot, item] of Object.entries(wear)) (p.equip as Record<string, unknown>)[slot] = { item, qty: 1 };
  say({ t: 'wardrobe', ward: newWardrobe() });
  const worn = JSON.stringify(p.equip);
  const before = numbers();
  for (const c of COSMETICS) {
    say({ t: 'wardrobe', ward: { wear: { [c.slot]: c.id }, hide: [] } });
    assert(p.ward.wear[c.slot] === c.id, `${c.id} refused at level 100`);
    assert(numbers() === before, `${c.id} changes a number`);
  }
  say({ t: 'wardrobe', ward: FULL });
  assert(same(p.ward, FULL) && numbers() === before && JSON.stringify(p.equip) === worn, 'full wardrobe');
  const known = new Set(['id', 'slot', 'name', 'icon', 'desc', 'art', 'shape', 'main', 'trim', 'fx', 'races', 'instead', 'level', 'season']);
  for (const c of COSMETICS) for (const k of Object.keys(c)) assert(known.has(k), `${c.id}: field ${k}`);
  return `${COSMETICS.length} cosmetics`;
});

check('sanitised: junk, unknown ids, wrong slots, prototype names, duplicates', () => {
  for (const v of [null, undefined, 5, 'x', [], { wear: 7, hide: 'armor' }, { wear: null, hide: [null, 3, 'nope'] }]) assert(same(sanitizeWardrobe(v), newWardrobe()), JSON.stringify(v));
  const w = sanitizeWardrobe({ wear: { outfit: 'beret', head: 'nope', face: 'constructor', hands: '__proto__', feet: ['tall_boots'], cloak: 'red_cape', extra: 'beret' }, hide: ['bag', 'bag', 'armor', 'weapon'], off: 1, atk: 99 });
  assert(same(w, { wear: { cloak: 'red_cape' }, hide: ['armor', 'bag'] }), JSON.stringify(w));
  say({ t: 'wardrobe', ward: { wear: { outfit: 'beret', cloak: 'red_cape' }, hide: ['x'] } });
  assert(same(p.ward, { wear: { cloak: 'red_cape' }, hide: [] }), JSON.stringify(p.ward));
  for (const m of [{ t: 'wardrobe' }, { t: 'wardrobe', ward: 'x' }]) say(m);
  assert(same(p.ward, newWardrobe()), 'message without a wardrobe');
});

check('level not reached: left out with a word, the rest stays', () => {
  p.level = 19;
  const t = say({ t: 'wardrobe', ward: { wear: { head: 'tiara', face: 'round_glasses' }, hide: ['head'] } });
  assert(same(p.ward, { wear: { face: 'round_glasses' }, hide: ['head'] }) && t.length === 1, JSON.stringify([p.ward, t]));
  p.level = 20;
  assert(say({ t: 'wardrobe', ward: { wear: { head: 'tiara' }, hide: [] } }).length === 0 && p.ward.wear.head === 'tiara', 'at level 20');
});

check('wrong people: a stand-in shows, never the costume of another people; no shoes without feet', () => {
  const old = p.look;
  let swaps = 0;
  for (const race of RACE_ORDER) {
    p.look = { ...randomLook(Math.random, race) };
    for (const c of COSMETICS) {
      const shown = cosFor(c.id, race);
      if (!cosSlotOpen(race, c.slot)) assert(!shown && !cosOpen(c, 100, race), `${race} ${c.id}`);
      else if (c.races && !c.races.includes(race)) {
        assert(shown && shown.id === c.instead && shown.slot === c.slot && (!shown.races || shown.races.includes(race)), `${race}: ${c.id} has no stand-in`);
        swaps++;
      } else assert(shown === c, `${race} ${c.id}`);
      if (c.instead) assert(COSMETIC[c.instead] && c.races, `${c.id}: instead`);
    }
  }
  p.level = 100;
  p.look = { body: 'm', skin: 0, hair: 0, hairColor: 0, race: 'slime' };
  const t = say({ t: 'wardrobe', ward: { wear: { feet: 'tall_boots', head: 'beret' }, hide: [] } });
  assert(same(p.ward.wear, { head: 'beret' }) && t.length === 1, JSON.stringify(p.ward));
  p.look = old;
  return `${swaps} stand-ins`;
});

check('appearanceOf: gear, look and wardrobe apart; a cosmetic covers the gear at its place', () => {
  const look: Look = { body: 'm', skin: 0, hair: 0, hairColor: 0 };
  const gear = { armor: 'eq_armor_t5', head: 'eq_head_t5', cloak: 'warm_coat', offhand: 'eq_shield_t5', bag: 'eq_bag_t3' } as never;
  const bare = appearanceOf(look, 'warrior', gear);
  assert(bare.outfit === 'class' && same(bare.gear, gear) && same(appearanceOf(look, 'warrior', gear, newWardrobe()), bare), 'without a wardrobe the gear shows');
  const on = appearanceOf(look, 'warrior', gear, { wear: { outfit: 'noble_blue', head: 'beret', back: 'lute' }, hide: ['offhand'] });
  assert(on.outfit === COSMETIC.noble_blue!.art && !on.gear.armor && !on.gear.head && !on.gear.bag && !on.gear.offhand && (on.gear.cloak as string) === 'warm_coat' && on.cos.head?.id === 'beret', JSON.stringify(on.gear));
  const off = appearanceOf(look, 'warrior', gear, { wear: { outfit: 'noble_blue', head: 'beret' }, hide: [], off: true });
  assert(same(off, bare), 'off shows the gear again');
  assert(appearanceOf(look, 'warrior', gear, { wear: {}, hide: ['class'] }).outfit === RACE_OUTFITS.human.m, 'class outfit hidden');
});

check('saved and loaded: wardrobe and the new look fields; what others see; nothing stored when empty', () => {
  p.level = 100;
  const look: Look = { race: 'dwarf', body: 'm', skin: 2, hair: 19, hairColor: 13, eyes: 9, face: 5, mark: 7, beard: 5, feat: 2, pat: 1 };
  p.look = look;
  for (const ward of [FULL, { ...FULL, off: true }] as Wardrobe[]) {
    say({ t: 'wardrobe', ward });
    const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(p))), world);
    assert(same(back.ward, ward) && same(back.look, look) && back.lookSet, JSON.stringify([back.ward, back.look]));
    assert(same(publicState(p, null).ward, ward) && same(game.selfStateFor(p).ward, ward), 'snapshot');
  }
  say({ t: 'wardrobe', ward: newWardrobe() });
  assert(!('ward' in JSON.parse(JSON.stringify(playerToSave(p)))) && !publicState(p, null).ward, 'empty wardrobe stored');
  const bad = playerFromSave('x', { ...JSON.parse(JSON.stringify(playerToSave(p))), ward: { wear: { outfit: 'gone_in_a_later_version', head: 'beret' }, hide: ['bag', 'gone'] } }, world);
  assert(same(bad.ward, { wear: { head: 'beret' }, hide: ['bag'] }), 'a removed cosmetic must not break a save');
});

check('old saves (fixture world v7, no wardrobe, no new look fields): nothing is lost', () => {
  const old = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'world-v7.json.gz'))).toString()) as { players: Record<string, Record<string, unknown> & { look: Look; inv: unknown[] }> };
  const names = Object.keys(old.players);
  for (const n of names) {
    const raw = old.players[n]!;
    assert(!('ward' in raw) && Object.keys(raw.look).length === 4, `${n}: not an old save`);
    const q = playerFromSave(n, structuredClone(raw) as never, world);
    assert(same(q.look, raw.look), `${n}: look ${JSON.stringify(q.look)}`);
    assert(same(q.ward, newWardrobe()), `${n}: wardrobe`);
    // the same save with the new fields: everything but look and wardrobe is equal
    const now = playerFromSave(n, structuredClone({ ...raw, look: { ...raw.look, eyes: 3 }, ward: FULL }) as never, world);
    const strip = (x: Player): string => { const { look: _l, ward: _w, ...rest } = playerToSave(x); return JSON.stringify(rest); };
    assert(strip(q) === strip(now), `${n}: the wardrobe changes other parts of the save`);
    const save = JSON.parse(JSON.stringify(playerToSave(q))) as Record<string, unknown>;
    assert(save.level === raw.level && same(save.skills, raw.skills) && same(save.equip, raw.equip), `${n}: level, skills or gear`);
    const count = (inv: unknown[]): number => inv.filter(Boolean).length;
    assert(count(save.inv as unknown[]) + count((save.owed as unknown[]) ?? []) >= Math.min(INV_SIZE, count(raw.inv)), `${n}: items`);
  }
  return `${names.length} characters`;
});

check('every people: clothes for both bodies, features, colours the client can show, random looks that stay as they are', () => {
  const hex = /^#[0-9a-f]{6}$/;
  assert(RACE_ORDER.includes('fairy') && PLAYABLE_RACES.includes('fairy'), 'no fairies');
  let own = 0;
  for (const race of RACE_ORDER) {
    const { m, f } = RACE_OUTFITS[race];
    for (const o of [m, f]) assert(o.body && hex.test(o.main) && hex.test(o.trim) && (!o.under || hex.test(o.under)), `${race}: outfit`);
    assert(!same(m, f), `${race}: one outfit for both bodies`);
    const feats = RACE_FEATURES[race];
    assert(feats.length >= 1 && feats.length <= 2 && feats.every((x) => x.name && x.options.length >= 3 && new Set(x.options).size === x.options.length), `${race}: features`);
    const z = lookSizes(race);
    const skins = race === 'human' ? LOOK_SKINS : RACES[race].skins;
    assert(z.feat === feats[0]!.options.length && z.pat === (feats[1]?.options.length ?? 1), `${race}: feature ranges`);
    const eyes = clientColours('face.ts', 'RACE_EYES', race);
    const hair = clientColours('raceBody.ts', 'HAIR', race);
    // hair: the first 8 are the people's own, the rest is shared (raceBody.ts)
    assert((!eyes || eyes.length === z.eyes) && (!hair || hair.length === 8 || hair.length === LOOK_HAIR_COLORS.length), `${race}: ${eyes?.length} eye colours, ${hair?.length} hair colours`);
    own += eyes || hair ? 1 : 0;
    for (const c of skins) assert(hex.test(c), `${race}: colour ${c}`);
    const home = homeFaction(race);
    assert(home && FACTION_ORDER.every((x) => x === home || startRep(x, race) <= FACTIONS[x].start) && startRep(home, race) > FACTIONS[home].start, `${race}: home`);
    assert(RACES[race].perk === 'none' || RACE_PERKS[RACES[race].perk].desc, `${race}: perk`);
    for (let i = 0; i < 300; i++) {
      const l = randomLook(Math.random, race);
      assert(raceOf(l) === race && l.skin < skins.length && l.hair < LOOK_HAIRS.length && l.hairColor < LOOK_HAIR_COLORS.length, `${race}: ${JSON.stringify(l)}`);
      for (const k of ['eyes', 'face', 'mark', 'beard', 'feat', 'pat'] as const) assert((l[k] ?? 0) < z[k], `${race} ${k} ${l[k]}`);
      if (RACES[race].playable) assert(same(sanitizeLook(l), l), `${race}: ${JSON.stringify(l)} → ${JSON.stringify(sanitizeLook(l))}`);
    }
    if (RACES[race].playable) {
      const top: Record<string, unknown> = { race, body: 'm', skin: skins.length, hair: LOOK_HAIRS.length, hairColor: -1, eyes: LOOK_EYES.length, face: LOOK_FACES.length, mark: LOOK_MARKS.length, beard: LOOK_BEARDS.length, feat: z.feat, pat: 'x' };
      assert(same(sanitizeLook(top), { ...(race === 'human' ? {} : { race }), body: 'm', skin: 0, hair: 0, hairColor: 0 }), `${race}: out of range ${JSON.stringify(sanitizeLook(top))}`);
    }
  }
  assert(raceOf(sanitizeLook({ race: 'celestial' })) === 'human' && raceOf(sanitizeLook({ race: 'toString' })) === 'human', 'a people players cannot be');
  assert(own >= 8, `only ${own} peoples with own colours: did the tables move?`);
  return `${RACE_ORDER.length} peoples`;
});

check('every people has names and something to say', () => {
  for (const race of RACE_ORDER) {
    for (const g of ['m', 'f'] as const) assert(givenName(race, g, new Set(), Math.random).length >= 2, `${race}: name`);
    if (race === 'human') continue;
    const talk = BY_RACE[race as Exclude<RaceId, 'human'>];
    assert(talk && VOICES[race as Exclude<RaceId, 'human'>], `${race}: no lines`);
    for (const [k, v] of Object.entries(talk)) assert(Array.isArray(v) ? v.length && v.every((x) => x.length > 8) : (v as string).length > 8, `${race}.${k}`);
    const c = {
      player: 'Tèo', npc: { id: 'np1', name: 'Pip', role: 'cook' as const }, race, persona: { gender: 'f' as const, age: 80, ageGroup: 'young' as const, trait: 'playful' as const, loves: [], dislikes: [], datable: true },
      level: 1, locName: 'Làng Mây', zone: 'start' as const, place: 'village', night: false, hour: 10, day: 3, weather: 'clear' as const, since: 0, n: 0,
    };
    for (let n = 0; n < 8; n++) for (const text of [greeting({ ...c, n } as never, null).text, topicLine({ ...c, n } as never, 'place').text]) assert(text.length > 4 && !/[{}]|undefined/.test(text), `${race}: ${text}`);
  }
});

check('server log has no errors', () => assert(serverErrors.length === 0, serverErrors.slice(0, 3).join(' | ')));

out(`\n${passed} passed, ${failed} failed`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
