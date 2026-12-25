/**
 * What NPCs say (rework phase 7: src/npcLines.ts, src/lines/, src/personalQuests.ts). Pure: no server, no ports.
 *
 *   npx tsx scripts/test-lines.ts                 (from server/; or: npm run test-lines -w server)
 *   SAMPLE=1 npx tsx scripts/test-lines.ts        (also print a few talks)
 */
import {
  CLASSES, DATE_PLANS, DATE_SCENES, NPC_ROLE_DEFS, NPC_TOPICS, NPC_TRAITS, ZONES, ZONE_ORDER,
  type DatePlanId, type DateTone, type GiftTaste, type NpcAgeGroup, type NpcRole, type NpcTopic, type NpcTrait, type Romance,
} from '../../shared/index';
import { FACTIONS, FACTION_ORDER, GODS, RACES, factionOfZone, type FactionId } from '../../shared/index';
import { BY_RACE } from '../src/lines/race';
import { FOLK, VOICES } from '../src/lines/raceVoice';
import { RULERS } from '../src/lines/raceRulers';
import { dateReaction, dateScript, eventLine, giftLine, greeting, topicLine, type LineCtx, type SocialEvent } from '../src/npcLines';

let passed = 0;
let failed = 0;
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}: ${(err as Error).message}`);
  }
}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

const TRAITS = Object.keys(NPC_TRAITS) as NpcTrait[];
const ROLES = Object.keys(NPC_ROLE_DEFS) as NpcRole[];
const TOPICS = Object.keys(NPC_TOPICS) as NpcTopic[];
const PLANS = Object.keys(DATE_PLANS) as DatePlanId[];
const PLACES = ['capital', 'shrine', 'town', 'village', 'camp', 'outpost', 'dock', 'radio_tower'];
const WEATHERS = ['clear', 'rain', 'heavy_rain', 'fog', 'storm', 'cold', 'heat'];
const MOODS = new Set(['neutral', 'happy', 'sad', 'angry', 'blush', 'surprised']);
const HONORIFIC: Record<NpcAgeGroup, string> = { young: 'Chị', middle: 'Chú', old: 'Bà' };

function ctx(trait: NpcTrait, role: NpcRole, level: number, more: Partial<LineCtx> & { age?: NpcAgeGroup; id?: string } = {}): LineCtx {
  const { age = role === 'elder' ? 'old' : 'young', id = 'np1', ...rest } = more;
  return {
    player: 'Tèo', npc: { id, name: `${HONORIFIC[age]} Lan`, role },
    persona: { gender: age === 'middle' ? 'm' : 'f', age: 30, ageGroup: age, trait, loves: ['bouquet', 'pearl'], dislikes: ['bone', 'clay'], datable: age !== 'old' },
    level, locName: 'Làng Mây', zone: 'start', place: 'village', night: false, hour: 10, day: 3, weather: 'clear', since: 0, n: 0, ...rest,
  };
}
const seen = new Set<string>();
/** Player names may hold anything; everything else must read as finished text. */
function good(text: string, where: string, max = 420): void {
  assert(typeof text === 'string' && text.trim().length >= 4, `${where}: empty "${text}"`);
  assert(!/undefined|null|NaN|\[object|[{}]/.test(text), `${where}: ${text}`);
  assert(!/ {2}|^\s|\s$|\.\.\.\.|[^.]\.\.[^.]| [,.!?]/.test(text.replace(/ \.\.\./g, '')), `${where}: spacing "${text}"`);
  assert(text.length <= max, `${where}: ${text.length} chars: ${text}`);
  seen.add(text);
}
const goodLine = (l: { text: string; mood: string }, where: string) => {
  good(l.text, where);
  assert(MOODS.has(l.mood), `${where}: mood ${l.mood}`);
};

check('every trait × role × level × topic, talks 0..11', () => {
  for (const t of TRAITS) for (const r of ROLES) for (let level = 0; level <= 4; level++) {
    for (const topic of TOPICS) for (let n = 0; n < 12; n++) goodLine(topicLine(ctx(t, r, level, { n }), topic, topic === 'rumor' ? (n % 3 ? { hint: 'Có một Hang Sâu ở phía bắc, chừng 60 bước.', marked: n % 2 === 0 } : null) : undefined), `${t} ${r} ${level} ${topic} ${n}`);
  }
  return `${seen.size} different texts`;
});

check('greetings: trait × level × quest, days away, raid, night, every weather, couples', () => {
  for (const t of TRAITS) for (const r of ROLES) for (let level = 0; level <= 4; level++) for (const quest of [null, 'offer', 'ready'] as const) for (let n = 0; n < 6; n++) {
    goodLine(greeting(ctx(t, r, level, { n }), quest), `${t} ${r} ${level} ${quest}`);
    goodLine(greeting(ctx(t, r, level, { n, since: 5 }), quest), 'since');
    goodLine(greeting(ctx(t, r, level, { n, raided: true, night: true }), quest), 'raided');
    for (const weather of WEATHERS) goodLine(greeting(ctx(t, r, level, { n, weather, night: n % 2 === 0 }), quest), weather);
  }
  for (const t of TRAITS) for (const romance of ['dating', 'promised'] as Romance[]) for (let n = 0; n < 6; n++) goodLine(greeting(ctx(t, 'cook', 4, { romance, n }), null), romance);
  assert(greeting(ctx('cheerful', 'cook', 2, { since: 7 }), null).text !== greeting(ctx('cheerful', 'cook', 2), null).text, 'days away not mentioned');
});

check('tone differs: 8 traits greet a stranger in 8 ways, 5 levels in 5 ways', () => {
  for (const r of ROLES) assert(new Set(TRAITS.map((t) => greeting(ctx(t, r, 0), null).text)).size === 8, `${r} traits`);
  for (const t of TRAITS) assert(new Set([0, 1, 2, 3, 4].map((l) => greeting(ctx(t, 'smith', l), null).text)).size === 5, `${t} levels`);
});

check('address: elders say ông / bà and cháu, a couple mình / bạn, nobody guesses the gender of the player', () => {
  const all = (c: Partial<LineCtx> & { age?: NpcAgeGroup }, role: NpcRole = 'elder') => TRAITS.flatMap((t) => [0, 2, 4].flatMap((l) => TOPICS.flatMap((topic) => [0, 1, 2].map((n) => topicLine(ctx(t, role, l, { ...c, n }), topic).text)))).join('\n');
  const old = all({ age: 'old' });
  assert(/(^|\s)(cháu|Cháu)/m.test(old) && !/(^|\s)(tôi|Tôi|bạn ơi)\s/m.test(old.replace(/chữ "tôi"/g, '')), `elder says tôi: ${old.match(/.*(^|\s)(tôi|Tôi)\s.*/m)?.[0]}`);
  const couple = all({ age: 'young', romance: 'dating' }, 'cook');
  assert(!/(^|\s)(tôi|Tôi|cháu|em)\s/m.test(couple.replace(/chữ "tôi"|em (\{i\}|mình|gái|út)|[Ee]m út/g, '')), 'couple terms');
  for (const text of seen) assert(!/\bTèo (anh|chị|ông|bà)\b/.test(text), text);
});

check('place: every zone and settlement kind tells levels, monsters, hazard, boss', () => {
  for (const zone of ZONE_ORDER) for (const place of PLACES) for (const t of TRAITS) {
    const texts = Array.from({ length: 10 }, (_, n) => topicLine(ctx(t, 'scout', 2, { zone, place, n, locName: 'Tiền đồn' }), 'place'));
    texts.forEach((l) => goodLine(l, `${zone} ${place}`));
    const all = texts.map((l) => l.text).join(' ');
    assert(all.includes(`cấp ${ZONES[zone].min} tới ${ZONES[zone].max}`), `${zone}: no levels`);
    assert(/hệ (lửa|băng|sét|thánh|bóng tối|độc|tự nhiên|vật lý)/.test(all), `${zone}: no weak element`);
    if (ZONES[zone].boss) assert(all.includes(ZONES[zone].boss!), `${zone}: no boss`);
  }
});

check('instructors speak about real classes and evolution levels', () => {
  const texts = Array.from({ length: 40 }, (_, n) => topicLine(ctx('stern', 'instructor', 1, { n }), 'work').text).join(' ');
  for (const lv of ['cấp 15', '30', '50', '75', '100']) assert(texts.includes(lv), lv);
  const named = Object.values(CLASSES).filter((c) => texts.includes(c.name));
  assert(named.length >= 15, `${named.length} classes named`);
  assert(!Object.values(CLASSES).some((c) => c.hidden && c.name.length > 6 && texts.includes(c.name)), 'hidden class revealed');
  return `${named.length} classes named`;
});

check('own stories: two NPCs of a profession and trait differ, each level adds a part', () => {
  const story = (id: string) => [0, 1, 2, 3, 4].map((l) => topicLine(ctx('calm', 'cook', l, { id }), 'self').text);
  assert(new Set(story('np1')).size === 5, 'parts');
  const many = new Set(Array.from({ length: 30 }, (_, i) => story(`np${i}`).join('|')));
  assert(many.size >= 15, `${many.size} different stories of 30`);
  return `${many.size} of 30`;
});

check('gifts and events: trait × taste, trait × event', () => {
  for (const t of TRAITS) for (const age of ['young', 'middle', 'old'] as NpcAgeGroup[]) {
    for (const taste of ['love', 'like', 'neutral', 'dislike'] as GiftTaste[]) for (const item of ['bouquet', 'pearl', 'bone', 'water_pure'] as const) goodLine(giftLine(ctx(t, 'cook', 2, { age }), taste, item), `${t} ${taste} ${item}`);
    for (const ev of ['confess', 'promise', 'breakup', 'keepsake', 'care', 'dateEndGood', 'dateEndOk', 'dateEndBad', 'dateBroken', 'levelUp', 'workshop', 'train'] as SocialEvent[]) {
      for (let level = 1; level <= 4; level++) goodLine(eventLine(ctx(t, 'cook', level, { age }), ev), `${t} ${ev}`);
    }
  }
});

check('dates: 3 replies of 3 tones with the liked and the disliked one, deterministic, every scene reachable', () => {
  const scenes = new Set<string>();
  const order = new Set<number>();
  for (const t of TRAITS) for (const plan of PLANS) for (let step = 1; step <= DATE_SCENES; step++) for (let seed = 0; seed < 25; seed++) for (const zone of ['start', 'shadow'] as const) {
    const c = ctx(t, 'cook', 3, { romance: 'dating', zone, night: plan === 'stars' });
    const d = dateScript(c, plan, step, seed);
    const where = `${t} ${plan} ${step} ${seed}`;
    good(d.scene, where);
    goodLine({ text: d.say, mood: d.mood }, where);
    const tones = d.replies.map((r) => r.tone);
    assert(d.replies.length === 3 && new Set(tones).size === 3, `${where}: ${tones}`);
    const { likes, dislikes } = NPC_TRAITS[t];
    assert(tones.includes(likes) && tones.includes(dislikes), `${where}: ${tones}`);
    d.replies.forEach((r) => good(r.text, `${where} reply`, 140));
    assert(new Set(d.replies.map((r) => r.text)).size === 3, `${where}: same replies`);
    order.add(tones.indexOf(likes as DateTone));
    scenes.add(`${plan} ${step} ${d.scene}`);
    assert(JSON.stringify(dateScript({ ...c, n: 9 }, plan, step, seed)) === JSON.stringify(d), `${where}: not deterministic`);
  }
  assert(order.size === 3, 'the liked reply is always in the same place');
  assert(scenes.size >= PLANS.length * DATE_SCENES * 3, `${scenes.size} scenes`);
  for (const t of TRAITS) for (const how of ['liked', 'other', 'disliked'] as const) for (let n = 0; n < 4; n++) goodLine(dateReaction(ctx(t, 'cook', 3, { romance: 'dating', n }), how), `${t} ${how}`);
  return `${scenes.size} scenes (2 zones)`;
});

// ---------------------------------------------------------------- The peoples

/** Fairies have no country of their own: they live among the elves. */
const homeOf = (race: string) => FACTION_ORDER.find((f) => FACTIONS[f].race === (race === 'fairy' ? 'elf' : race))!;
const folkCtx = (race: (typeof FOLK)[number], t: NpcTrait, r: NpcRole, level: number, more: Parameters<typeof ctx>[3] = {}) => {
  const f = homeOf(race);
  const c = ctx(t, r, level, { race, faction: f, rep: 0, you: 'human', zone: FACTIONS[f].zones[0]!, place: 'capital', locName: FACTIONS[f].capital, ...more });
  c.npc.name = 'Aelir';
  return c;
};

check('peoples: every race × role × level × topic reads well and speaks with its own words', () => {
  for (const race of FOLK) {
    const own = new Set<string>();
    TRAITS.forEach((t, ti) => ROLES.forEach((r, ri) => {
      for (let level = 0; level <= 4; level++) {
        const age = (['young', 'middle', 'old'] as const)[(ti + ri) % 3]!;
        for (let n = 0; n < 12; n++) {
          const c = folkCtx(race, t, r, level, { id: `np${ti * 40 + ri}`, n, age, night: n % 4 === 3 });
          for (const topic of TOPICS) {
            const l = topicLine(c, topic, topic === 'rumor' ? { hint: 'Có một Hang Sâu ở phía bắc, chừng 60 bước.', marked: false } : undefined);
            goodLine(l, `${race} ${t} ${r} ${level} ${topic} ${n}`);
            own.add(l.text);
          }
          for (const rep of [-1000, -150, 0, 600]) for (const you of ['human', race] as const) goodLine(greeting({ ...c, rep, you, envoy: n % 2 === 0, ...(n % 5 === 2 ? { visiting: 'Làng Mây' } : {}) }, n % 3 === 1 ? 'offer' : null), `${race} hello`);
        }
      }
    }));
    const f = BY_RACE[race];
    // The texts themselves (placeholders cut out) must be heard, all of them.
    const heard = [...own].join('\n');
    for (const [k, list] of Object.entries({ place: f.place, origin: f.origin, past: f.past, secret: [f.secret], dream: [f.dream], mood: f.mood, work: f.work, rumor: f.rumor })) {
      for (const text of list) {
        const piece = text.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0]!;
        assert(heard.includes(piece), `${race} ${k} is never said: ${text}`);
      }
    }
  }
});

check('peoples: nobody but humans tells evacuation stories, nobody under rock talks of sun and cloud', () => {
  for (const race of FOLK) for (const t of TRAITS) for (let i = 0; i < 40; i++) for (let level = 0; level <= 4; level++) {
    const c = folkCtx(race, t, 'cook', level, { id: `x${i}`, n: i });
    const text = [topicLine(c, 'self'), topicLine(c, 'mood'), greeting(c, null)].map((l) => l.text).join(' ');
    assert(!/sơ tán|rìa thành phố|di tản|nhìn mây|đỡ nắng gió/.test(text.replace(new RegExp(BY_RACE[race].past.join('|').replace(/[.*+?^${}()[\]\\]/g, '\\$&'), 'g'), '')) || race === 'elf', `${race} ${t}: ${text}`);
  }
});

check('peoples: reputation, kin, envoy and guests are greeted differently', () => {
  for (const race of FOLK) {
    const c = folkCtx(race, 'calm', 'cook', 0);
    const hello = (more: Partial<LineCtx>, ns = [0, 2, 4, 6, 8, 10]) => new Set(ns.map((n) => greeting({ ...c, n, ...more }, null).text.slice(0, 40)));
    const base = hello({});
    for (const [k, more] of Object.entries({ low: { rep: -500 }, high: { rep: 900 }, kin: { you: race }, visiting: { visiting: 'Làng Mây' }, envoy: { rep: -500, envoy: true } })) {
      const h = hello(more);
      assert([...h].some((x) => !base.has(x)), `${race}: ${k} changes nothing`);
    }
    assert([...hello({ rep: -500 })].every((x) => !base.has(x)), `${race}: a friendly word for an enemy`);
  }
});

check('rulers speak their own lines, in love like everybody', () => {
  for (const f of FACTION_ORDER) {
    const race = FACTIONS[f].race;
    const c = { ...ctx('stern', 'elder', 0, { faction: f, rep: 0, zone: FACTIONS[f].zones[0]!, place: 'capital', locName: FACTIONS[f].capital, ...(race === 'human' ? {} : { race }) }) };
    c.npc = { ...c.npc, name: FACTIONS[f].ruler };
    for (let n = 0; n < 6; n++) {
      for (const topic of TOPICS) goodLine(topicLine({ ...c, n }, topic, topic === 'rumor' ? { hint: 'Có một hang.', marked: false } : undefined), `${f} ${topic}`);
      for (const q of [null, 'offer', 'ready'] as const) for (const rep of [-600, 0, 900]) goodLine(greeting({ ...c, n, rep }, q), `${f} hello`);
    }
    assert(new Set([-600, 0, 900].map((rep) => greeting({ ...c, n: 1, rep }, null).text)).size === 3, `${f}: reputation`);
    assert(RULERS[f as FactionId], f);
  }
});

check('data: a voice per people, no text twice', () => {
  const all = [...Object.values(BY_RACE).flatMap((f) => Object.values(f).flat()), ...Object.values(RULERS).flatMap((r) => [r.low, r.high, r.mood, r.place, r.work, r.rumor, ...r.hello, ...r.self])];
  assert(new Set(all).size === all.length, 'duplicates');
  for (const r of FOLK) assert(GODS[VOICES[r].god] && RACES[r] && factionOfZone(FACTIONS[homeOf(r)].zones[0]!) === homeOf(r), r);
  return `${all.length} texts`;
});

if (process.env.SAMPLE) {
  for (const [t, r, age, level] of [['gruff', 'smith', 'middle', 3], ['shy', 'enchanter', 'young', 1], ['dreamy', 'elder', 'old', 4], ['playful', 'instructor', 'young', 2]] as [NpcTrait, NpcRole, NpcAgeGroup, number][]) {
    const c = ctx(t, r, level, { age, zone: 'frozen', place: 'outpost', n: 2 });
    console.log(`\n${t} ${r} ${level}\n  ${[greeting(c, null), ...TOPICS.map((x) => topicLine(c, x, { hint: 'Có một hang ở phía bắc.', marked: true })), giftLine(c, 'like', 'herb_tea'), eventLine(c, 'levelUp')].map((l) => `[${l.mood}] ${l.text}`).join('\n  ')}`);
  }
}
console.log(`\n${passed} passed, ${failed} failed; ${seen.size} different texts`);
process.exit(failed ? 1 : 0);
