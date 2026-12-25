/**
 * NPC relationships, dating and the new NPC services (rework phase 7; rules: shared/npcSocial.ts, server/src/social.ts).
 * No network, no ports: the real server modules inside a Game with fake sockets, time stepped by hand.
 *
 *   npx tsx scripts/test-social.ts            (from server/; or: npm run test-social -w server)
 *   npx tsx scripts/test-social.ts 7 99       (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-social.ts  (also print the server log)
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CARE_SEC,
  CONFESS_ITEM,
  DATE_EVERY_DAYS,
  DATE_PERFECT,
  DATE_PLANS,
  DATE_POINTS,
  DATE_SCENES,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  GIFT_POINTS,
  INV_SIZE,
  ITEMS,
  KEEPSAKE_DAYS,
  MASTERY_MAX,
  MEDIC_COST_PER_LEVEL,
  NPC_ROLES,
  NPC_TOPICS,
  NPC_TRAITS,
  NPC_WORKSHOPS,
  PROMISE_DATES,
  PROMISE_ITEM,
  RECIPES,
  REL_GAIN,
  REL_LEVELS,
  REL_MAX,
  ROLE_LIKES,
  SCOUT_REVEAL_COST,
  STATIONS,
  TOPIC_POINTS_PER_DAY,
  Terrain,
  WORKSHOP_RANGE,
  WORKSHOP_SEC,
  ZONES,
  addItem,
  countItem,
  emptyInventory,
  giftTaste,
  npcPersona,
  npcRepairCoins,
  refineRecipe,
  finalPrice,
  relDiscount,
  relLevel,
  relPrice,
  scrollMadeAt,
  setSlotDur,
  skillScrollItem,
  slotMaxDur,
  slotWear,
  smithRecipe,
  traderBasePrice,
  traderBuyTotal,
  trainCost,
  workshopCost,
  zoneAt,
  type ItemId,
  type NpcRole,
  type QuestDef,
  type S2C,
  type SkillId,
  type SocialEntry,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { NpcSite } from '../src/atlasTypes';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import { standAt } from './roomlib';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-social-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PERMADEATH = '0';
const VERBOSE = !!process.env.VERBOSE;
const out = console.log.bind(console);
const serverErrors: string[] = [];
const quiet =
  (isError: boolean) =>
  (...args: unknown[]): void => {
    const line = args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (isError) serverErrors.push(line);
    if (VERBOSE) out(`  ${line}`);
  };
console.log = quiet(false);
console.warn = quiet(false);
console.error = quiet(true);

const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { createPlayer, playerFromSave, playerToSave, refreshEffects, spotFree } = await import('../src/players');
const { ALL_PLANS, updateSmithing } = await import('../src/smithing');
const { DATE_IDLE_SEC, FERRY_COMBAT_SEC, KEEPSAKES, sanitizeSocial } = await import('../src/social');

let passed = 0;
const failures: string[] = [];
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
const json = (v: unknown) => JSON.stringify(v);

// ---------------------------------------------------------------- Shared rules

check('tables: every keepsake and liked item exists; keepsakes are plain stackable items', () => {
  for (const role of Object.keys(NPC_ROLES) as NpcRole[]) {
    assert(ROLE_LIKES[role]?.length, `${role}: likes`);
    for (const it of ROLE_LIKES[role]) assert(ITEMS[it], `${role} likes ${it}`);
    assert(KEEPSAKES[role]?.length, `${role}: keepsakes`);
    for (const [it, q] of KEEPSAKES[role]) assert(ITEMS[it] && ITEMS[it].maxStack > 1 && !ITEMS[it].bound && it !== 'coin' && q > 0, `${role} gives ${it}`);
  }
  for (const it of [CONFESS_ITEM, PROMISE_ITEM]) assert(RECIPES.some((r) => r.out === it), `${it} can not be made`);
});

check('relationship levels and discounts', () => {
  REL_LEVELS.forEach((l, i) => assert(relLevel(l.at) === i && (i === 0 || relLevel(l.at - 1) === i - 1), `level ${i}`));
  assert(relPrice(100, 0) === 100 && relPrice(100, 450) === 85 && relPrice(1, 1000) === 1 && relPrice(0, 1000) === 0, 'relPrice');
});

check('save: hostile data is cleaned, at most one partner', () => {
  for (const bad of [null, 5, 'x', [], { npcs: 5 }, { npcs: [] }, { npcs: { np1: null, np2: 'x' } }]) assert(sanitizeSocial(bad).npcs.size === 0, json(bad));
  const s = sanitizeSocial({
    trainDay: -4,
    npcs: {
      np1: { points: 1e12, dates: -3, romance: 'dating', last: NaN, talkDay: 'x', tastes: { wood: 'love', nope: 'love', stone: 'hate', __proto__: 'x' }, topics: ['mood', 'mood', 'evil', 4] },
      np2: { points: 'NaN', romance: 'promised', dateDay: 7.9 },
      np3: { points: -50, romance: 'dating' },
      np4: { points: Infinity, romance: 'married' },
      ['x'.repeat(500)]: { points: 5 },
    },
  });
  const [a, b, c, d] = ['np1', 'np2', 'np3', 'np4'].map((k) => s.npcs.get(k)!);
  assert(s.npcs.size === 4 && s.trainDay === 0, `${s.npcs.size} records`);
  assert(a!.points === REL_MAX && a!.dates === 0 && a!.last === 0 && a!.talkDay === 0 && json(a!.tastes) === '{"wood":"love"}' && json(a!.topics) === '["mood"]', json(a));
  assert(b!.points === 0 && b!.dateDay === 7 && c!.points === 0 && d!.points === 0, json([b, c, d]));
  assert(!a!.romance && b!.romance === 'promised' && !c!.romance && !d!.romance, 'more than one partner');
});

// ---------------------------------------------------------------- A headless world

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
type Dialog = Extract<S2C, { t: 'npcDialog' }>;
const account = (username: string): Account => ({ username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() });

function testSeed(seed: number): void {
  const tag = `[seed ${seed}]`;
  const gen = generateMap(seed);
  const world = World.fromMap(seed, gen);
  const game: Game = new GameClass({
    world, players: new Map(), generated: gen,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
    accounts: new Accounts(path.join(DATA_DIR, `accounts-${seed}.json`)),
    saveConfig: async () => {},
  });
  game.events.auto = false;
  game.npcs.ai.raids.auto = false;
  const connect = (name: string): Client => {
    const msgs: S2C[] = [];
    const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
    const s = game.connect(ws, account(name));
    return { s, p: s.player as Player, msgs };
  };
  const A = connect('alice');
  game.openWorld('test-social');
  A.p = A.s.player!;
  world.day = 5;
  const { social, npcs } = game;
  const ai = npcs.ai;
  const persona = (n: NpcSite) => npcPersona(n);
  const sites = npcs.sites();
  const calm = () => {
    for (const s of ai.settlements) {
      s.alertUntil = -Infinity;
      s.threats = [];
      s.hidden = false;
      for (const n of s.npcs) {
        n.hp = n.maxHp;
        n.state = 'IDLE';
      }
    }
  };
  /** A fresh, healthy character of `level` at midday. */
  const reset = (level = 20): Player => {
    const { p } = A;
    calm();
    game.monsters.clear();
    p.lookSet = true;
    p.guard = null;
    p.dead = false;
    p.dungeon = undefined;
    p.level = level;
    p.ms = 100;
    p.inv = emptyInventory(INV_SIZE);
    p.equip = {};
    p.status = [];
    p.cls = null;
    p.line = [];
    p.mastery = { level: 0, xp: 0 };
    p.lastCombatSim = -1e9;
    p.workshop = undefined;
    p.smithJob = undefined;
    p.owed = [];
    p.quests = new Map();
    p.questsDone = new Set();
    p.social = createPlayer('x', 'x', 0, 0).social;
    (social as unknown as { dates: Map<string, unknown> }).dates.clear();
    world.t = 0.2;
    refreshEffects(p);
    p.hp = p.eff.maxHp;
    return p;
  };
  const goTo = (n: NpcSite, d = 0): void => {
    standAt(game, A.p, npcs.at(n), d);
  };
  /** Sends; returns what came back. */
  const send = (m: Record<string, unknown>) => {
    const mark = A.msgs.length;
    game.handleMessage(A.s, m);
    const got = A.msgs.slice(mark);
    return {
      got,
      dialog: got.filter((x): x is Dialog => x.t === 'npcDialog').at(-1),
      toast: got.filter((x): x is Extract<S2C, { t: 'toast' }> => x.t === 'toast').map((x) => x.text).join(' | '),
      social: got.filter((x): x is Extract<S2C, { t: 'social' }> => x.t === 'social').flatMap((x) => x.list),
    };
  };
  const setPoints = (n: NpcSite, points: number) => {
    if (!A.p.social.npcs.has(n.id)) social.onTalk(A.p, n);
    const rec = A.p.social.npcs.get(n.id)!;
    rec.points = points;
    return rec;
  };
  const give = (item: ItemId, qty = 1): number => {
    addItem(A.p.inv, item, qty);
    return A.p.inv.findIndex((x) => x?.item === item);
  };
  const byRole = (role: NpcRole) => {
    const n = sites.find((x) => x.role === role);
    assert(n, `no ${role} on this map`);
    return n;
  };
  const datables = sites.filter((n) => persona(n).datable);
  const [love, other] = [datables[0]!, datables[1]!];
  const day = (n = 1) => (world.day += n);
  /** Ticks the social system. */
  const tick = (sec = 1) => {
    world.simTime += sec;
    social.tick(sec);
  };

  check(`${tag} personas: pure, 22 or older, elders never datable, tastes known and apart`, () => {
    assert(datables.length >= 5, `${datables.length} datable NPCs`);
    for (const n of sites) {
      const p = persona(n);
      assert(json(p) === json(npcPersona({ id: n.id, name: n.name, role: n.role, race: n.race, g: n.g, ages: n.ages })), 'not pure');
      assert(p.age >= 22 && NPC_TRAITS[p.trait], `${n.name} ${p.age}`);
      if (n.role === 'elder' || p.ageGroup === 'old') assert(!p.datable, `${n.name} is datable`);
      assert(new Set([...p.loves, ...p.dislikes]).size === 4 && [...p.loves, ...p.dislikes].every((i) => ITEMS[i]), `${n.name}: ${json(p)}`);
    }
    return `${sites.length} NPCs, ${datables.length} datable, ages ${Math.min(...sites.map((n) => persona(n).age))}–${Math.max(...sites.map((n) => persona(n).age))}`;
  });

  check(`${tag} talking: record at the first talk, points once a day, topics at most ${TOPIC_POINTS_PER_DAY} a day`, () => {
    const p = reset();
    goTo(love);
    const d = send({ t: 'npcTalk', id: love.id });
    assert(d.dialog?.gain === REL_GAIN.talk && d.dialog.social.points === REL_GAIN.talk && d.dialog.social.talked && d.dialog.look === love.look && d.dialog.mood, json(d.dialog?.social));
    assert(d.social.length === 1 && d.social[0]!.npc === love.id, 'no S2C social');
    const again = send({ t: 'npcTalk', id: love.id });
    assert(again.dialog && !again.dialog.gain && !again.social.length, 'second talk counted');
    const topics = Object.keys(NPC_TOPICS);
    assert(d.dialog.actions.topics.length === topics.length && d.dialog.actions.topics.every((t) => t.fresh), 'topics not fresh');
    const gains = [...topics, ...topics].map((topic) => send({ t: 'npcTopic', npc: love.id, topic }).dialog?.gain ?? 0);
    assert(gains.reduce((a, b) => a + b, 0) === REL_GAIN.topic * TOPIC_POINTS_PER_DAY, json(gains));
    assert(social.actions(p, love).topics.every((t) => !t.fresh), 'still fresh');
    day();
    assert(send({ t: 'npcTalk', id: love.id }).dialog?.gain === REL_GAIN.talk, 'next day');
    assert(send({ t: 'npcTopic', npc: love.id, topic: 'mood' }).dialog?.gain === REL_GAIN.topic, 'next day topic');
    assert(!send({ t: 'npcTopic', npc: love.id, topic: 'constructor' }).got.length, 'bad topic answered');
    goTo(love, 6);
    assert(!send({ t: 'npcTopic', npc: love.id, topic: 'mood' }).dialog, 'topic from far away');
  });

  check(`${tag} rumor: a stranger only hears a direction; a friend gets it marked, once a day`, () => {
    const p = reset();
    p.known = new Set();
    goTo(love);
    const first = npcs.revealCandidates(p)[0];
    assert(first, 'nothing hidden');
    const t = send({ t: 'npcTopic', npc: love.id, topic: 'rumor' });
    assert(t.dialog && !p.known.has(first), 'a stranger marked the map');
    setPoints(love, 100);
    send({ t: 'npcTopic', npc: love.id, topic: 'rumor' });
    assert(p.known.has(first), 'not marked for a friend');
    const n = p.known.size;
    send({ t: 'npcTopic', npc: love.id, topic: 'rumor' });
    assert(p.known.size === n, 'twice a day');
    day();
    send({ t: 'npcTopic', npc: love.id, topic: 'rumor' });
    assert(p.known.size === n + 1, 'not the next day');
  });

  check(`${tag} gifts: tastes, one item, one a day; coins, tools, equipment, bound and empty slots refused`, () => {
    const p = reset();
    goTo(love);
    const me = persona(love);
    const cases: [ItemId, number][] = [[me.loves[0]!, GIFT_POINTS.love], [ROLE_LIKES[love.role][0]!, GIFT_POINTS.like], [me.dislikes[0]!, GIFT_POINTS.dislike], ['fiber', GIFT_POINTS[giftTaste(me, love.role, 'fiber')]]];
    for (const [item, pts] of cases) {
      p.inv = emptyInventory(INV_SIZE);
      day();
      setPoints(love, 50);
      const r = send({ t: 'npcGift', npc: love.id, slot: give(item, 3) });
      assert(r.dialog?.gain === pts && r.dialog.social.points === 50 + pts && countItem(p.inv, item) === 2, `${item}: ${r.dialog?.gain} ${r.toast}`);
      assert(r.dialog.social.tastes[item] === giftTaste(me, love.role, item) && r.dialog.social.gifted && !r.dialog.actions.gift.ok, json(r.dialog.social));
      const twice = send({ t: 'npcGift', npc: love.id, slot: 0 });
      assert(!twice.dialog && twice.toast && countItem(p.inv, item) === 2, 'a second gift');
    }
    day();
    setPoints(love, 0);
    p.inv = emptyInventory(INV_SIZE);
    assert(!send({ t: 'npcGift', npc: love.id, slot: give(me.dislikes[0]!) }).dialog?.gain && social.points(p, love.id) === 0, 'below zero');
    day();
    for (const item of ['coin', 'stone_axe', 'eq_sword_t1', 'lab_keycard', PROMISE_ITEM] as ItemId[]) {
      p.inv = emptyInventory(INV_SIZE);
      const r = send({ t: 'npcGift', npc: love.id, slot: give(item) });
      assert(!r.dialog && r.toast && countItem(p.inv, item) === 1, `${item} taken: ${r.toast}`);
    }
    for (const slot of [-1, 999, 1.5, '0', 5]) assert(!send({ t: 'npcGift', npc: love.id, slot }).dialog, `slot ${slot}`);
  });

  check(`${tag} courting: level, bouquet, one partner, promise after ${PROMISE_DATES} dates, breakup back to friends`, () => {
    const p = reset();
    goTo(love);
    const court = (act: string, n = love) => send({ t: 'npcCourt', npc: n.id, act });
    setPoints(love, 239);
    give(CONFESS_ITEM, 3);
    assert(!court('confess').dialog && !social.actions(p, love).confess, 'too early');
    setPoints(love, 240);
    assert(social.actions(p, love).confess?.ok, json(social.actions(p, love)));
    const ok = court('confess');
    assert(ok.dialog?.social.romance === 'dating' && countItem(p.inv, CONFESS_ITEM) === 2 && ok.dialog.social.dateIn === 0, ok.toast);
    assert(!court('confess').dialog, 'twice');
    setPoints(other, 500);
    goTo(other);
    const second = court('confess', other);
    assert(!second.dialog && second.toast.includes(love.name) && countItem(p.inv, CONFESS_ITEM) === 2, `second partner: ${second.toast}`);
    const never = sites.find((n) => !persona(n).datable)!;
    setPoints(never, 1000);
    goTo(never);
    assert(!court('confess', never).dialog && !social.actions(p, never).confess && relLevel(social.points(p, never.id)) === 4, 'not datable');
    goTo(love);
    give(PROMISE_ITEM);
    const rec = setPoints(love, 450);
    rec.dates = PROMISE_DATES - 1;
    assert(!court('promise').dialog && social.actions(p, love).promise?.why, 'promise without the dates');
    rec.dates = PROMISE_DATES;
    assert(court('promise').dialog?.social.romance === 'promised' && !countItem(p.inv, PROMISE_ITEM), 'promise');
    const over = court('breakup');
    assert(over.dialog && !over.dialog.social.romance && over.dialog.social.points === REL_LEVELS[2]!.at && over.dialog.social.dates === 0, json(over.dialog?.social));
    assert(!court('breakup').dialog, 'broke up twice');
    goTo(other);
    assert(court('confess', other).dialog?.social.romance === 'dating', 'free again');
    // A partner that no longer exists does not lock the heart.
    p.social.npcs.set('np99999', { ...p.social.npcs.get(other.id)! });
    delete p.social.npcs.get(other.id)!.romance;
    assert(!social.partner(p) && !social.entries(p).some((e) => e.npc === 'np99999'), 'ghost partner');
  });

  check(`${tag} favors: keepsake every ${KEEPSAKE_DAYS} days, kept when the bag is full; care once a day`, () => {
    const p = reset();
    goTo(love);
    const favor = (act: string) => send({ t: 'npcFavor', npc: love.id, act });
    setPoints(love, 239);
    assert(!favor('keepsake').dialog && !favor('care').dialog, 'too early');
    const rec = setPoints(love, 240);
    for (let i = 0; i < p.inv.length; i++) p.inv[i] = { item: 'stone_axe', qty: 1 };
    assert(!favor('keepsake').dialog && rec.keepDay === 0, 'lost with a full bag');
    p.inv = emptyInventory(INV_SIZE);
    assert(favor('keepsake').dialog && p.inv.some(Boolean), 'no keepsake');
    day(KEEPSAKE_DAYS - 1);
    assert(!favor('keepsake').dialog, 'too soon');
    day();
    assert(favor('keepsake').dialog, 'not after the days');
    rec.romance = 'dating';
    p.hp = 1;
    assert(favor('care').dialog && p.hp === p.eff.maxHp, 'care');
    const fed = p.status.find((x) => x.id === 'well_fed');
    assert(fed && Math.abs(fed.until - world.simTime - CARE_SEC) < 1, json(p.status));
    p.hp = 1;
    assert(!favor('care').dialog && p.hp === 1, 'care twice');
  });

  /** Tone index of the open scene (server side). */
  const pick = (want: 'likes' | 'dislikes' | 'other'): number => {
    const d = social.dateOf(A.p)!;
    const t = NPC_TRAITS[persona(npcs.site(d.npc)!).trait];
    const i = d.script.replies.findIndex((r) => (want === 'other' ? r.tone !== t.likes && r.tone !== t.dislikes : r.tone === t[want]));
    return i >= 0 ? i : 0;
  };
  /** A date partner next to the player, with everything a date needs. */
  const dating = (n = love, points = 300) => {
    reset();
    goTo(n);
    const rec = setPoints(n, points);
    rec.romance = 'dating';
    return rec;
  };

  check(`${tag} date: ${DATE_SCENES} scenes, step must match, points per reply, perfect bonus, every ${DATE_EVERY_DAYS} days`, () => {
    const rec = dating();
    const { p } = A;
    const first = send({ t: 'npcDate', npc: love.id, plan: 'walk' });
    assert(first.dialog?.date?.step === 1 && first.dialog.date.replies.length === 3 && first.dialog.text, json(first.dialog?.date));
    assert(!json(first.dialog).includes('"tone"'), 'tones are sent');
    assert(!send({ t: 'npcTopic', npc: love.id, topic: 'mood' }).dialog, 'topic during a date');
    assert(send({ t: 'npcTalk', id: love.id }).dialog?.date?.step === 1, 'talking hides the date');
    assert(!send({ t: 'npcDateAnswer', npc: love.id, step: 2, choice: 0 }).got.length, 'wrong step');
    for (const choice of [3, -1, 0.5, '1']) assert(!send({ t: 'npcDateAnswer', npc: love.id, step: 1, choice }).got.length, `choice ${choice}`);
    // The scripts offer the liked tone or not; count what the tones say.
    const likes = NPC_TRAITS[persona(love).trait].likes;
    let sum = 0;
    let liked = 0;
    const from = rec.points;
    for (let step = 1; step <= DATE_SCENES; step++) {
      const i = pick('likes');
      const { tone } = social.dateOf(p)!.script.replies[i]!;
      const how = tone === likes ? 'liked' : tone === NPC_TRAITS[persona(love).trait].dislikes ? 'disliked' : 'other';
      if (how === 'liked') liked++;
      const end = step === DATE_SCENES;
      const want = DATE_POINTS[how] + (end && liked === DATE_SCENES ? DATE_PERFECT : 0);
      const r = send({ t: 'npcDateAnswer', npc: love.id, step, choice: i });
      assert(r.dialog?.gain === want && (end ? !r.dialog.date : r.dialog.date?.step === step + 1), `step ${step}: ${json(r.dialog)}`);
      assert(!send({ t: 'npcDateAnswer', npc: love.id, step, choice: i }).dialog, 'double click paid twice');
      sum += want;
    }
    assert(rec.points === from + sum && rec.dates === 1 && !social.dateOf(p), `${rec.points} ${rec.dates}`);
    assert(!send({ t: 'npcDate', npc: love.id, plan: 'walk' }).dialog, 'again today');
    day(DATE_EVERY_DAYS - 1);
    assert(social.entry(p, love).dateIn === 1 && !social.actions(p, love).date!.ok, 'dateIn');
    day();
    assert(social.actions(p, love).date!.ok, 'next date');
    return `${liked}/${DATE_SCENES} liked, +${sum}`;
  });

  check(`${tag} a perfect date with every liked tone pays ${3 * DATE_POINTS.liked + DATE_PERFECT}`, () => {
    const rec = dating();
    send({ t: 'npcDate', npc: love.id, plan: 'walk' });
    const { likes } = NPC_TRAITS[persona(love).trait];
    for (let step = 1; step <= DATE_SCENES; step++) {
      social.dateOf(A.p)!.script.replies[1] = { text: 'x', tone: likes };
      send({ t: 'npcDateAnswer', npc: love.id, step, choice: 1 });
    }
    assert(rec.points === 300 + 3 * DATE_POINTS.liked + DATE_PERFECT, String(rec.points));
  });

  check(`${tag} date plans: cost taken at the start, stars only at night, nobody but a partner`, () => {
    dating();
    const { p } = A;
    assert(!send({ t: 'npcDate', npc: love.id, plan: 'dinner' }).dialog && !social.dateOf(p), 'without coins');
    give('herb_tea', 2);
    assert(!send({ t: 'npcDate', npc: love.id, plan: 'stars' }).dialog && countItem(p.inv, 'herb_tea') === 2, 'stars at noon');
    world.t = 0.95;
    assert(send({ t: 'npcDate', npc: love.id, plan: 'stars' }).dialog?.date && countItem(p.inv, 'herb_tea') === 1, 'stars at night');
    for (const plan of ['x', 'constructor', undefined]) assert(!send({ t: 'npcDate', npc: love.id, plan }).got.length, String(plan));
    dating();
    give('coin', 100);
    assert(send({ t: 'npcDate', npc: love.id, plan: 'dinner' }).dialog?.date && countItem(p.inv, 'coin') === 100 - DATE_PLANS.dinner.cost.coin!, 'dinner');
    reset();
    goTo(other);
    setPoints(other, 900);
    assert(!send({ t: 'npcDate', npc: other.id, plan: 'walk' }).dialog, 'date with a friend');
  });

  check(`${tag} a date ends by walking away, combat, an alert, a fallen NPC, a world event, death, a dungeon, silence, leaving`, () => {
    const { p } = A;
    const set = ai.byId.get(love.id)!;
    const ends: [string, () => void][] = [
      ['far', () => (p.x += 4)],
      ['combat', () => (p.lastCombatSim = world.simTime + 0.01)],
      ['alert', () => (set.set.alertUntil = world.simTime + 5)],
      ['fallen', () => (set.state = 'DEAD')],
      ['fighting', () => (set.state = 'COMBAT')],
      ['death', () => (p.dead = true)],
      ['dungeon', () => (p.dungeon = {} as Player['dungeon'])],
      ['silence', () => (world.simTime += DATE_IDLE_SEC)],
    ];
    for (const [why, fn] of ends) {
      const rec = dating();
      send({ t: 'npcDate', npc: love.id, plan: 'walk' });
      send({ t: 'npcDateAnswer', npc: love.id, step: 1, choice: 0 });
      const pts = rec.points;
      assert(pts > 300, 'no points');
      tick(0.05);
      assert(social.dateOf(p), `${why}: ended early`);
      fn();
      const mark = A.msgs.length;
      tick(0.05);
      const msg = A.msgs.slice(mark);
      assert(!social.dateOf(p) && msg.some((x) => x.t === 'toast'), `${why}: still on`);
      p.dead = false;
      p.dungeon = undefined;
      assert(rec.points === pts && rec.dates === 0 && rec.dateDay === world.day, `${why}: ${json(rec)}`);
      assert(!send({ t: 'npcDateAnswer', npc: love.id, step: 2, choice: 0 }).dialog, `${why}: answered after the end`);
    }
    dating();
    send({ t: 'npcDate', npc: love.id, plan: 'walk' });
    const hidden = npcs.hidden;
    npcs.hidden = () => true;
    tick(0.05);
    npcs.hidden = hidden;
    assert(!social.dateOf(p), 'world event');
    const rec = dating();
    send({ t: 'npcDate', npc: love.id, plan: 'walk' });
    game.disconnect(A.s);
    Object.assign(A, connect('alice'));
    assert(!social.dateOf(A.p) && A.p.social.npcs.get(love.id) === rec, 'date after a reconnect');
    const full = A.msgs.find((x): x is Extract<S2C, { t: 'social' }> => x.t === 'social');
    assert(full?.full && full.list.some((e) => e.npc === love.id && e.romance === 'dating'), 'no full list after the welcome');
    assert(A.msgs.findIndex((x) => x.t === 'welcome') < A.msgs.indexOf(full), 'social before the welcome');
    tick(1);
  });

  check(`${tag} the partner stands still during the date`, () => {
    dating();
    send({ t: 'npcDate', npc: love.id, plan: 'walk' });
    const n = ai.byId.get(love.id)!;
    const at = { x: n.x, y: n.y };
    for (let i = 0; i < 70 * 20; i++) {
      world.simTime += 0.05;
      npcs.tick(0.05);
      social.tick(0.05);
    }
    assert(Math.hypot(n.x - at.x, n.y - at.y) < 0.6 && social.dateOf(A.p), `walked ${Math.hypot(n.x - at.x, n.y - at.y).toFixed(2)}, ${n.state}`);
  });

  check(`${tag} a new day changes what the client knows; only changed entries are sent`, () => {
    reset();
    goTo(love);
    send({ t: 'npcTalk', id: love.id });
    setPoints(other, 10);
    tick(1);
    const mark = A.msgs.length;
    tick(1);
    assert(!A.msgs.slice(mark).some((x) => x.t === 'social'), 'sent without a change');
    day();
    tick(1);
    const list = A.msgs.slice(mark).filter((x): x is Extract<S2C, { t: 'social' }> => x.t === 'social').flatMap((x) => x.list);
    assert(list.some((e: SocialEntry) => e.npc === love.id && !e.talked), json(list));
  });

  check(`${tag} save round trip; an unknown NPC stays in the save but is not shown`, () => {
    const rec = dating();
    const { p } = A;
    rec.tastes = { wood: 'love' };
    p.social.trainDay = 3;
    p.social.npcs.set('np99999', { ...rec, romance: undefined });
    const back = playerFromSave('alice', JSON.parse(json(playerToSave(p))), world);
    assert(json([...back.social.npcs]) === json([...p.social.npcs]) && back.social.trainDay === 3, json([...back.social.npcs]));
    assert(json(social.entries(back)) === json(social.entries(p)) && !social.entries(back).some((e) => e.npc === 'np99999'), 'entries');
    assert(social.level(back, love.id) === 3 && social.partner(back)?.id === love.id, 'partner');
    assert(createPlayer('n', 'n', 1, 1).social.npcs.size === 0, 'a new life knows someone');
  });

  check(`${tag} helping: +${REL_GAIN.help} once a day, only when it treated someone`, () => {
    const p = reset();
    const n = ai.byId.get(love.id)!;
    goTo(love);
    give('bandage', 5);
    send({ t: 'npcHelp', id: love.id });
    assert(!p.social.npcs.has(love.id), 'healthy NPC');
    for (const want of [REL_GAIN.help, REL_GAIN.help]) {
      n.hp = n.maxHp * 0.3;
      send({ t: 'npcHelp', id: love.id });
      assert(social.points(p, love.id) === want, String(social.points(p, love.id)));
    }
    n.state = 'DEAD';
    n.hp = 0;
    day();
    send({ t: 'npcHelp', id: love.id });
    assert(social.points(p, love.id) === 2 * REL_GAIN.help, 'revive the next day');
  });

  check(`${tag} personal quests: offered from minRel, kept once accepted, +${REL_GAIN.quest} on turn-in`, () => {
    const p = reset();
    const q: QuestDef = { id: 'qtest', giver: love.id, title: 'Việc riêng', text: 'x', kind: 'bring', item: 'wood', count: 2, minRel: 2, reward: { xp: 1, coins: 1 } };
    const quests = game.quests as unknown as { defs: QuestDef[]; index: () => void };
    const before = quests.defs;
    quests.defs = [...before.filter((x) => x.giver !== love.id), q];
    quests.index();
    try {
      goTo(love);
      setPoints(love, 99);
      const has = () => send({ t: 'npcTalk', id: love.id }).dialog!.quests.some((x) => x.id === q.id);
      assert(!has() && !npcs.state(love, p).mark, 'offered to an acquaintance');
      send({ t: 'questAccept', id: q.id });
      assert(!p.quests.has(q.id), 'accepted without the level');
      setPoints(love, 100);
      assert(has() && npcs.state(love, p).mark === 'offer', 'not offered to a friend');
      send({ t: 'questAccept', id: q.id });
      setPoints(love, 5);
      assert(p.quests.has(q.id) && has(), 'dropped when the level fell');
      give('wood', 2);
      const r = send({ t: 'questTurnIn', id: q.id });
      assert(p.questsDone.has(q.id) && r.dialog?.gain === REL_GAIN.quest && social.points(p, love.id) === 5 + REL_GAIN.quest, json(r.dialog?.gain));
    } finally {
      quests.defs = before;
      quests.index();
    }
  });

  check(`${tag} friendship discount: medic, reveal, trader, smith repair and forging charge what is shown`, () => {
    const p = reset(20);
    const pts = 450;
    const paid = (fn: () => void): number => {
      p.inv = p.inv.map((x) => (x?.item === 'coin' ? null : x));
      addItem(p.inv, 'coin', 5000);
      fn();
      return 5000 - countItem(p.inv, 'coin');
    };
    const medic = byRole('medic');
    setPoints(medic, pts);
    goTo(medic);
    p.hp = 5;
    assert(npcs.services(medic, p)[0]!.cost === relPrice(MEDIC_COST_PER_LEVEL * 20, pts), 'medic label');
    assert(paid(() => send({ t: 'npcService', npc: medic.id, service: 'heal' })) === relPrice(MEDIC_COST_PER_LEVEL * 20, pts), 'medic');
    for (const role of ['scout', 'explorer'] as NpcRole[]) {
      const n = byRole(role);
      setPoints(n, pts);
      goTo(n);
      p.known = new Set();
      assert(paid(() => send({ t: 'npcService', npc: n.id, service: 'reveal' })) === relPrice(SCOUT_REVEAL_COST, pts) && p.known.size >= 1, role);
    }
    const trader = byRole('trader');
    setPoints(trader, pts);
    goTo(trader);
    const entry = game.traders.view(game.traders.info(trader.id)!, p).stock.find((e) => e.item === 'arrow')!;
    const price = traderBuyTotal(traderBasePrice('arrow')!, game.traders.stockOf(trader.id, 'arrow')!, entry.max, 20, p.eff.shopBuyMult * (1 - relDiscount(pts)));
    const full = traderBuyTotal(traderBasePrice('arrow')!, game.traders.stockOf(trader.id, 'arrow')!, entry.max, 20, p.eff.shopBuyMult);
    assert(paid(() => send({ t: 'shopBuy', npc: trader.id, item: 'arrow', qty: 20 })) === price && price < full, `trader ${price} of ${full}`);
    const smith = byRole('smith');
    setPoints(smith, pts);
    goTo(smith);
    p.inv = emptyInventory(INV_SIZE);
    p.inv[3] = { item: 'eq_sword_t4', qty: 1 };
    setSlotDur(p.inv[3], Math.floor(slotMaxDur(p.inv[3]) / 4));
    const fix = finalPrice(npcRepairCoins('eq_sword_t4', slotWear(p.inv[3])), relDiscount(pts), 0);
    assert(paid(() => send({ t: 'repairItem', where: 'bag', slot: 3, npc: smith.id })) === fix, 'repair');
    const rec = smithRecipe('sm_sword_t2')!;
    for (const [it, q] of Object.entries(rec.cost)) addItem(p.inv, it as ItemId, q ?? 0);
    assert(paid(() => send({ t: 'npcForge', npc: smith.id, recipe: 'sm_sword_t2' })) === finalPrice(rec.npcFee, relDiscount(pts), 0) + (rec.cost.coin ?? 0), 'forge');
    return `fee ${rec.npcFee} → ${relPrice(rec.npcFee, pts)}`;
  });

  check(`${tag} workshop: rent, craft near the live NPC, range, expiry, not in a dungeon; free for friends`, () => {
    const p = reset(20);
    const n = byRole('alchemist');
    goTo(n, 1);
    const def = NPC_WORKSHOPS.alchemist!;
    const r = RECIPES.find((x) => x.station === def.station && x.lv === 1 && !x.bench && !x.blueprint && (x.level ?? 1) <= 20)!;
    const craft = () => {
      p.inv = emptyInventory(INV_SIZE);
      for (const [it, q] of Object.entries(r.cost)) addItem(p.inv, it as ItemId, q ?? 0);
      send({ t: 'craft', recipe: r.id });
      return countItem(p.inv, r.out) >= r.qty;
    };
    assert(!craft(), 'crafted without a pass');
    assert(!send({ t: 'npcService', npc: n.id, service: 'workshop' }).dialog && !p.workshop, 'rented without coins');
    p.inv = emptyInventory(INV_SIZE);
    give('coin', 1000);
    const rent = send({ t: 'npcService', npc: n.id, service: 'workshop' });
    assert(rent.dialog && countItem(p.inv, 'coin') === 1000 - workshopCost(20, 0), rent.toast);
    const view = game.selfStateFor(p).workshop;
    assert(view?.npc === n.id && view.station === def.station && view.level === def.level && view.sec === WORKSHOP_SEC, json(view));
    send({ t: 'npcService', npc: n.id, service: 'workshop' });
    assert(countItem(p.inv, 'coin') === 1000 - workshopCost(20, 0), 'charged twice');
    assert(craft(), `${r.id} not made`);
    // Anywhere in their workplace, else within WORKSHOP_RANGE of the live NPC.
    const live = ai.byId.get(n.id)!;
    const { room, x, y } = live;
    assert(room && n.work, 'the alchemist works outdoors');
    goTo(n, WORKSHOP_RANGE + 0.5);
    assert(craft(), 'not in the whole workplace');
    const door = npcs.outdoor(n);
    standAt(game, p, door);
    assert(!craft(), 'through the wall');
    Object.assign(live, { room: undefined, x: door.x + WORKSHOP_RANGE - 0.5, y: door.y });
    assert(craft(), 'the pass did not follow the NPC');
    live.x += 1;
    assert(!craft(), 'out of range');
    Object.assign(live, { room, x, y });
    goTo(n);
    p.dungeon = {} as Player['dungeon'];
    assert(!social.workshopNear(p), 'in a dungeon');
    goTo(n);
    ai.byId.get(n.id)!.state = 'DEAD';
    assert(!craft() && !game.selfStateFor(p).workshop, 'NPC down');
    ai.byId.get(n.id)!.state = 'IDLE';
    assert(craft(), 'before the end');
    world.simTime += WORKSHOP_SEC;
    assert(!craft(), 'after the end');
    tick(1);
    assert(!p.workshop, 'pass kept');
    setPoints(n, 450);
    p.inv = emptyInventory(INV_SIZE);
    send({ t: 'npcService', npc: n.id, service: 'workshop' });
    const again = game.selfStateFor(p).workshop;
    assert(again?.level === def.level + 2, `level ${again?.level}`);
    assert(!('workshop' in playerToSave(p)), 'saved');
    return r.id;
  });

  check(`${tag} workshop: timed jobs finish while the pass holds, else give everything back; scrolls at the summoner`, () => {
    const p = reset(60);
    p.smith = { level: 60, xp: 0 };
    p.plans = new Set(ALL_PLANS);
    // Any workshop with a smithing recipe in reach (the enchanter's staffs).
    const n = byRole('enchanter');
    const rec = smithRecipe('sm_staff_t2')!;
    assert(rec && !refineRecipe(rec.id), 'no recipe');
    goTo(n);
    p.workshop = { npc: n.id, station: 'enchant_table', level: 3, until: world.simTime + 1000 };
    const start = () => {
      p.inv = emptyInventory(INV_SIZE);
      for (const [it, q] of Object.entries(rec.cost)) addItem(p.inv, it as ItemId, q);
      const r = send({ t: 'smithCraft', recipe: rec.id });
      assert(p.smithJob && !Object.entries(rec.cost).some(([it]) => countItem(p.inv, it as ItemId)), `no job: ${r.toast}`);
    };
    const back = () => Object.entries(rec.cost).every(([it, q]) => countItem(p.inv, it as ItemId) === q);
    start();
    for (let i = 0; i < 60 && p.smithJob; i++) {
      world.simTime += 0.5;
      updateSmithing(game, 0.5);
    }
    assert(countItem(p.inv, rec.out) === 1, 'job not finished');
    start();
    p.workshop.until = world.simTime;
    updateSmithing(game, 0.05);
    assert(!p.smithJob && back(), 'expired pass kept the job');
    p.workshop.until = world.simTime + 100;
    start();
    standAt(game, p, npcs.outdoor(n));
    updateSmithing(game, 0.05);
    assert(!p.smithJob && back(), 'left the workshop, job kept');
    const s = byRole('summoner');
    goTo(s);
    p.workshop = { npc: s.id, station: 'summon_altar', level: 2, until: world.simTime + 100 };
    const skill = 'second_wind' as SkillId;
    const made = scrollMadeAt(skill);
    if (made && made.lv <= 2) {
      p.inv = emptyInventory(INV_SIZE);
      give('skill_fragment', 100);
      const r = send({ t: 'scrollCraft', id: skill });
      assert(countItem(p.inv, skillScrollItem(skill)) === 1, r.toast);
    } else return 'no scroll id to try';
  });

  check(`${tag} training: needs a class, once a day over every teacher, not at the top; the summoner only for that line`, () => {
    const p = reset(20);
    const n = byRole('instructor');
    const m = byRole('summoner');
    goTo(n);
    give('coin', 5000);
    const train = (at = n) => send({ t: 'npcService', npc: at.id, service: 'train' });
    const service = (at = n) => npcs.services(at, p).find((x) => x.id === 'train')!;
    assert(service().closed && !train().dialog && countItem(p.inv, 'coin') === 5000, 'a survivor trained');
    p.cls = 'warrior' as Player['cls'];
    p.line = ['warrior'] as Player['line'];
    p.rank = 'F';
    p.mastery = { level: 1, xp: 0 };
    assert(npcs.services(n, p).some((x) => x.id === 'classes'), 'no class tree');
    assert(train().dialog && p.mastery.xp > 0 && countItem(p.inv, 'coin') === 5000 - trainCost(20), json(p.mastery));
    assert(!train().dialog && service().closed, 'twice');
    const second = sites.find((x) => x.role === 'instructor' && x.id !== n.id);
    if (second) {
      goTo(second);
      assert(!train(second).dialog, 'twice at another teacher');
    }
    day();
    goTo(m);
    assert(service(m).closed && !train(m).dialog, 'a warrior at the summoner');
    p.line = ['summoner'] as Player['line'];
    p.cls = 'summoner' as Player['cls'];
    assert(train(m).dialog, 'summoner line');
    day();
    p.mastery = { level: MASTERY_MAX, xp: 0 };
    assert(service(m).closed && !train(m).dialog, 'at the top');
  });

  check(`${tag} ferry: docks and coast outposts, gate level, combat, coins; lands on dry open ground`, () => {
    const p = reset(60);
    const n = sites.find((x) => x.role === 'captain' && zoneAt(x.x, x.y, world.w, world.h) === 'coast') ?? byRole('captain');
    goTo(n);
    const { ferry } = send({ t: 'npcTalk', id: n.id }).dialog!;
    assert(ferry?.length, 'no stops');
    const sky = ferry.find((f) => f.zone === 'celestial')!;
    const near = ferry.find((f) => f.zone === 'coast')!;
    assert(sky?.why?.includes(String(ZONES.celestial.gate)) && near && !near.why, json(ferry));
    give('coin', 1000);
    const go = (to: string) => send({ t: 'npcFerry', npc: n.id, to });
    const from = { x: p.x, y: p.y };
    go(sky.loc);
    go('L999');
    p.lastCombatSim = world.simTime - FERRY_COMBAT_SEC + 2;
    go(near.loc);
    assert(p.x === from.x && p.y === from.y && countItem(p.inv, 'coin') === 1000, 'moved');
    p.lastCombatSim = -1e9;
    p.level = 90;
    const stops = social.ferry(p, n);
    for (const f of stops) {
      p.inv = emptyInventory(INV_SIZE);
      goTo(n);
      go(f.loc);
      assert(p.x === from.x && p.y === from.y, `${f.name} for nothing`);
      give('coin', 1000);
      const r = go(f.loc);
      assert(r.got.some((x) => x.t === 'correct') && countItem(p.inv, 'coin') === 1000 - f.cost, `${f.name}: ${r.toast}`);
      const loc = world.atlas!.locationById.get(f.loc)!;
      const ter = world.terrainAt(Math.floor(p.x), Math.floor(p.y));
      assert(zoneAt(p.x, p.y, world.w, world.h) === f.zone && Math.hypot(p.x - loc.x, p.y - loc.y) < 18 && spotFree(world, p.x, p.y), `${f.name}: landed ${p.x},${p.y}`);
      assert(ter !== Terrain.Water && ter !== Terrain.ZoneGate, `${f.name}: terrain ${ter}`);
    }
    setPoints(n, 450);
    assert(social.ferry(p, n).every((f, i) => f.cost < stops[i]!.cost), 'no discount');
    // Coast outposts are stops only with water near them (everyone knows outposts from the start).
    const post = world.atlas!.locations.find((l) => l.kind === 'outpost' && zoneAt(l.x, l.y, world.w, world.h) === 'coast')!;
    const other = sites.find((x) => x.role === 'captain' && x.loc !== post.id && Math.hypot(x.x - post.x, x.y - post.y) > 30)!;
    const listed = () => social.ferry(p, other).some((f) => f.loc === post.id);
    p.known.add(post.id);
    const inland = !social.landings().includes(post);
    assert(listed() === !inland, 'an inland outpost is a stop');
    const [wx, wy] = [post.x + Math.ceil(post.r) + 5, post.y];
    const was = world.terrainAt(wx, wy);
    world.setTerrain(wx, wy, Terrain.Water);
    assert(listed(), 'a known outpost by the water is no stop');
    world.setTerrain(wx, wy, was);
    goTo(n, 8);
    const at = p.x;
    go(near.loc);
    assert(p.x === at, 'from far away');
    return `${stops.length} stops: ${stops.map((f) => `${f.name} ${f.cost}`).join(', ')}`;
  });

  check(`${tag} hostile messages change nothing`, () => {
    const p = reset();
    goTo(love);
    for (const t of ['npcTopic', 'npcGift', 'npcCourt', 'npcFavor', 'npcDate', 'npcDateAnswer', 'npcFerry']) {
      for (const m of [{}, { npc: 5 }, { npc: 'nope' }, { npc: love.id }, { npc: love.id, act: 'x', plan: 'x', slot: 'x', step: 'x', topic: 'x', to: {} }]) send({ t, ...m });
    }
    assert(!p.social.npcs.size, json([...p.social.npcs]));
    void STATIONS;
  });
}

const args = process.argv.slice(2).map(Number).filter(Number.isFinite);
for (const seed of args.length ? args : [4242]) testSeed(seed);

check('no server errors', () => assert(!serverErrors.length, serverErrors.join('\n')));
out(`\ntest-social: ${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
