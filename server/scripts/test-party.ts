/**
 * Playing together (rework phase 8; rules: shared/party.ts, server/src/party.ts, partyQuests.ts, kills.ts, share.ts).
 * No network, no ports: the real server modules inside a Game with fake sockets, time stepped by hand.
 *
 *   npx tsx scripts/test-party.ts            (from server/; or: npm run test-party -w server)
 *   npx tsx scripts/test-party.ts 7 99       (only these seeds)
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BOSS_LOOT_MIN_SHARE,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  HOUSE_LEVELS,
  INV_SIZE,
  ITEMS,
  MONSTERS,
  PARTY_MAX,
  PARTY_OFFLINE_SEC,
  PARTY_QUEST_PER_DAY,
  PARTY_RANGE,
  PARTY_SUPPORT_SEC,
  STORY,
  addItem,
  countItem,
  emptyInventory,
  fundXp,
  houseRoom,
  partyQuestCount,
  partyQuestReward,
  partyXpShare,
  stationUpgradeCost,
  type BuildingState,
  type Cost,
  type ItemId,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import type { Building } from '../src/world';
import { intoRoom, putBuilding, toApron } from './houseLib';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-party-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PERMADEATH = '0';
const print = console.log.bind(console);
const serverErrors: string[] = [];
console.log = console.warn = () => {};
console.error = (...a: unknown[]) => void serverErrors.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '));

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, info: unknown = ''): void {
  if (ok) pass++;
  else {
    fail++;
    print(`  FAIL ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  }
}

interface Client {
  s: Session;
  p: Player;
  key: string;
  msgs: S2C[];
}

const NAMES = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'gina'];

async function body(seed: number): Promise<void> {
  const { World } = await import('../src/world');
  const { Game: GameClass } = await import('../src/game');
  const { Accounts } = await import('../src/auth');
  const { generateMap } = await import('../src/mapgen');
  const { parseWorldFile, serializeWorld } = await import('../src/persist');
  const { damageMonster, damagePlayer } = await import('../src/combat');
  const { killXp } = await import('../src/worldLevel');
  const { addHp } = await import('../src/status');
  const { canUse, forgetGuest } = await import('../src/share');
  const { permadeathRestart } = await import('../src/lifecycle');

  const cfg = { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 };
  const account = (username: string): Account => ({ username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() });
  const accounts = new Accounts(path.join(DATA_DIR, `accounts-${seed}.json`));
  accounts.find = ((k: string) => (NAMES.includes(k.toLowerCase()) ? account(k.toLowerCase()) : undefined)) as typeof accounts.find;
  const gen = generateMap(seed);
  const world = World.fromMap(seed, gen);
  const game: Game = new GameClass({ world, players: new Map(), generated: gen, cfg, accounts, saveConfig: async () => {} });
  game.openWorld('test-party');
  world.t = 0.2;
  const start = (name: string): Client => {
    const msgs: S2C[] = [];
    const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
    const s = game.connect(ws, account(name));
    const p = s.player!;
    p.lookSet = true;
    p.guard = null;
    return { s, p, key: name, msgs };
  };
  const send = (c: Client, m: Record<string, unknown>) => game.handleMessage(c.s, m);
  const last = <T extends S2C['t']>(c: Client, t: T) => [...c.msgs].reverse().find((m) => m.t === t) as Extract<S2C, { t: T }> | undefined;
  const toast = (c: Client) => last(c, 'toast')?.text ?? '';
  const seen = (c: Client, id: string) => ([...c.msgs].reverse().find((m) => m.t === 'building' && m.b.id === id) as { b: BuildingState } | undefined)?.b;
  const fresh = (...cs: Client[]) => cs.forEach((c) => (c.msgs.length = 0));
  const give = (p: Player, items: Partial<Record<ItemId, number>>) => {
    p.inv = emptyInventory(INV_SIZE);
    for (const [i, q] of Object.entries(items) as [ItemId, number][]) addItem(p.inv, i, q);
  };
  const fullBag = (p: Player) => (p.inv = Array.from({ length: INV_SIZE }, () => ({ item: 'wood' as ItemId, qty: ITEMS.wood.maxStack })));
  const party = game.party;
  const join = (lead: Client, c: Client) => {
    send(lead, { t: 'partyInvite', name: c.key.toUpperCase() });
    send(c, { t: 'partyAnswer', id: last(c, 'partyInvite')?.id, yes: true });
  };
  const C = NAMES.map(start);
  const [A, B, D, E] = C as [Client, Client, Client, Client];
  const spot = { x: world.spawn.x + 0.5, y: world.spawn.y + 0.5 };
  const place = (c: Client, dx = 0) => {
    game.rooms.takeOut(c.p);
    c.p.x = spot.x + dx;
    c.p.y = spot.y;
    c.p.dead = false;
    c.p.hp = c.p.eff.maxHp;
  };
  const mob = (kind: 'zombie' | 'guardian' | 'wolf', tier?: 'elite') => {
    const m = game.mobs.add(kind, spot.x + 1, spot.y, {});
    if (tier) m.tier = tier;
    return m;
  };
  const kill = (c: Client, m = mob('zombie')) => {
    damageMonster(game, m, 1e9, { player: c.p, session: c.s }, false);
    return m;
  };
  const xpOf = (p: Player) => {
    let n = p.xp;
    for (let l = 1; l < p.level; l++) n += 40 + 25 * l + (l >= 30 ? 1.5 * (l - 29) ** 2 : 0);
    return n;
  };
  const gains = (cs: Client[], f: () => void) => {
    const before = cs.map((c) => xpOf(c.p));
    f();
    return cs.map((c, i) => Math.round(xpOf(c.p) - before[i]!));
  };

  // ---- Solo: exactly the old numbers
  C.forEach((c, i) => place(c, i));
  game.monsters.clear();
  {
    const m = mob('zombie');
    const want = killXp(m, A.p.level, MONSTERS.zombie.xp);
    const got = gains([A, B], () => kill(A, m));
    check('solo kill: full XP, nobody else', got[0] === want && got[1] === 0, { got, want });
    const dmg = new Map([['alice', 60], ['bob', 3], ['carol', 40]]);
    check('solo shares: the plain filter, best first', party.shares(dmg, 5, undefined, spot.x, spot.y).join() === 'alice,carol');
  }

  // ---- Invitations, limits
  send(A, { t: 'partyInvite', name: 'alice' });
  send(A, { t: 'partyInvite', name: 'nobody' });
  check('no party with oneself or a stranger', !party.partyOf('alice') && /online/.test(toast(A)));
  send(A, { t: 'partyInvite', name: 'Bob' });
  send(A, { t: 'partyInvite', name: 'bob' });
  check('one invitation at a time', B.msgs.filter((m) => m.t === 'partyInvite').length === 1);
  const inv = last(B, 'partyInvite')!;
  send(D, { t: 'partyAnswer', id: inv.id, yes: true });
  check('somebody else cannot answer it', !party.partyOf('carol'));
  send(B, { t: 'partyAnswer', id: inv.id, yes: false });
  send(B, { t: 'partyAnswer', id: inv.id, yes: true });
  check('declined = gone', !party.partyOf('bob'));
  join(A, B);
  check('accepted: the inviter leads', party.partyOf('bob')?.leader === 'alice' && party.sameParty('alice', 'bob'));
  const v = last(B, 'party')?.party;
  check('state to both', v?.members.length === 2 && last(A, 'party')?.party?.leader === 'alice' && v.members.every((m) => m.online && m.together), v);
  send(B, { t: 'partyInvite', name: 'carol' });
  check('only the leader invites', !last(D, 'partyInvite') || /trưởng nhóm/.test(toast(B)), toast(B));
  for (const c of [D, E, C[4]!]) join(A, c);
  check('five members', party.partyOf('alice')?.members.length === PARTY_MAX);
  send(A, { t: 'partyInvite', name: 'frank' });
  check('no sixth', /đủ/.test(toast(A)), toast(A));
  fresh(...C);
  A.s.lastChatAt = 0;
  send(A, { t: 'chat', text: 'hi', channel: 'party' });
  C[5]!.s.lastChatAt = 0;
  send(C[5]!, { t: 'chat', text: 'yo', channel: 'party' });
  check('party chat stays in the party', last(B, 'chat')?.channel === 'party' && last(B, 'chat')?.text === 'hi' && !last(C[5]!, 'chat') && !B.msgs.some((m) => m.t === 'chat' && m.text === 'yo'));

  // ---- Kill credit
  {
    A.p.level = 12;
    const team = C.slice(0, 5);
    place(E, PARTY_RANGE + 5); // too far
    team[4]!.p.dead = true;
    const m = mob('zombie');
    const goalKill = STORY.findIndex((g) => g.check.kind === 'kill');
    B.p.goal = goalKill;
    B.p.goalKills = 0;
    const want = [A, B, D].map((c) => Math.round(killXp(m, c.p.level, MONSTERS.zombie.xp) * partyXpShare(3)));
    const got = gains(team, () => kill(B, m));
    check('kill XP: those together, each at their own level', got.slice(0, 3).join() === want.join() && got[3] === 0 && got[4] === 0, { got, want });
    D.p.goal = goalKill;
    D.p.goalKills = 0;
    kill(A);
    check('story kills count for everybody together', D.p.goalKills > 0 || D.p.goal > goalKill);
    team[4]!.p.dead = false;
    A.p.level = 1;
    A.p.xp = 0;
  }
  {
    // Loot in turns: drops go round, a full bag passes on.
    for (const c of C.slice(0, 5)) (place(c), give(c.p, {}));
    send(B, { t: 'partyLoot', loot: 'turns' });
    check('only the leader sets the loot', party.partyOf('alice')!.loot === 'killer');
    send(A, { t: 'partyLoot', loot: 'turns' });
    const team = party.together(A.p, undefined, spot.x, spot.y);
    const order = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => party.lootOrder(team, id)[0]!.key);
    check('turns go round', new Set(order.slice(0, 5)).size === 5 && order[5] === order[0], order);
    check('one monster, one turn', party.lootOrder(team, 'f')[0]!.key === order[5]);
    const { KillPay } = await import('../src/kills');
    const m = mob('wolf');
    game.monsters.delete(m.id);
    const next = party.lootOrder(team, 'probe')[0]!;
    fullBag(next);
    party.partyOf('alice')!.lastLootMob = m.id;
    const pay = new KillPay(game, m, A.p);
    const total = () => C.slice(0, 5).reduce((n, c) => n + countItem(c.p.inv, 'hide'), 0);
    pay.drop([{ slot: { item: 'hide', qty: 7 } }]);
    check('a full bag passes the loot on, nothing doubled', pay.looter === next && total() === 7 && countItem(next.inv, 'hide') === 0, total());
    for (const c of C.slice(0, 5)) fullBag(c.p);
    pay.drop([{ slot: { item: 'hide', qty: 7 } }]);
    check('everybody full: lost, as alone', total() === 0);
    send(A, { t: 'partyLoot', loot: 'killer' });
    for (const c of C) give(c.p, {});
  }

  // ---- Boss shares: tank and healer
  {
    world.simTime += PARTY_SUPPORT_SEC + 1;
    const need = 50;
    const dmg = new Map([['alice', 30], ['bob', 25]]);
    check('not lately fighting = no share', party.shares(dmg, need, undefined, spot.x, spot.y).length === 0);
    party.noteSupport('alice');
    party.noteSupport('bob');
    D.p.hp = 5;
    addHp(game, E.p, D.p, 10); // a healer
    damagePlayer(game, C[4]!.p, 1, { fromMonster: true }); // a tank
    const got = party.shares(dmg, need, undefined, spot.x, spot.y);
    check('the party reaches the minimum together; healer and tank are in, the idle one not', got.join() === 'alice,bob,dave,erin', got);
    check('below the minimum nobody', party.shares(new Map([['alice', 20]]), need, undefined, spot.x, spot.y).length === 0);
    check('another map does not count', party.shares(dmg, need, 'li_x:1', spot.x, spot.y).length === 0);
    // The real world boss.
    const g = mob('guardian');
    (game.boss as unknown as { bossId: string }).bossId = g.id;
    const xp0 = C.slice(0, 5).map((c) => c.p.essence);
    damageMonster(game, g, BOSS_LOOT_MIN_SHARE * g.maxHp * 0.6, { player: B.p, session: B.s }, false);
    damageMonster(game, g, 1e9, { player: A.p, session: A.s }, false);
    check('world boss: helpers are paid once each', C.slice(0, 5).map((c, i) => c.p.essence - xp0[i]!).map((n) => n > 0).join() === 'true,true,false,true,true', C.slice(0, 5).map((c, i) => c.p.essence - xp0[i]!));
  }

  // ---- Discovery
  {
    const loc = world.atlas.locations.find((l) => l.hidden && !C.some((c) => game.explore.knows(c.p, l.id)))!;
    place(E);
    const far = C[4]!;
    place(far);
    for (const c of [A, B]) {
      c.p.x = loc.x;
      c.p.y = loc.y;
    }
    const f0 = [A, B, E].map((c) => c.p.found);
    A.p.explored.fill(0);
    B.p.explored.fill(0);
    game.explore.checkDiscovery(A.p);
    check('found: known to the whole party, counted for those together', C.slice(0, 5).every((c) => c.p.known.has(loc.id)) && !C[5]!.p.known.has(loc.id) && A.p.found > f0[0]! && B.p.found > f0[1]! && E.p.found === f0[2]!, [A, B, E].map((c) => c.p.found));
    B.p.x += 25;
    game.explore.tick(2);
    check('explored cells of those together are saved for each', A.p.explored.join() === B.p.explored.join() && A.p.explored.some((x) => x));
    for (const c of C) place(c);
  }

  // ---- Party quests
  {
    const pt = party.partyOf('alice')!;
    party.push(pt);
    const offers = last(A, 'party')!.party!.offers;
    check('three offers with amounts for the party', offers.length === 3 && offers.every((o) => o.count === partyQuestCount(o.kind, 5) && o.desc && o.title), offers);
    send(B, { t: 'partyQuest', id: offers[0]!.id });
    check('only the leader starts one', !pt.quest);
    send(A, { t: 'partyQuest', id: offers[0]!.id });
    send(A, { t: 'partyQuest', id: offers[1]!.id });
    check('one at a time', pt.quest?.def.id === offers[0]!.id && last(B, 'party')!.party!.offers.length === 0);
    send(A, { t: 'partyQuest', id: null });
    check('dropped, and not offered again today', !pt.quest && !game.party.quests.offers(pt).some((o) => o.id === offers[0]!.id));
    const quest = (kind: 'hunt' | 'gather', count: number) => (pt.quest = { def: { id: 'x', kind, title: 't', desc: 'd', count, ...(kind === 'hunt' ? { zone: 'start' as const } : { node: 'bush' as const }) }, progress: 0, given: {}, untilDay: world.day + 2 });
    quest('hunt', 3);
    place(E, PARTY_RANGE + 5);
    const paid0 = C.slice(0, 5).map((c) => countItem(c.p.inv, 'coin'));
    fullBag(B.p);
    kill(A);
    kill(A);
    check('progress is pooled, in equal parts', pt.quest!.progress === 2 && Math.abs(pt.quest!.given.bob! - 0.5) < 0.01 && pt.quest!.given.dave === undefined, pt.quest);
    const r = partyQuestReward('hunt', B.p.level);
    kill(A);
    check('finished: the coins of a full bag wait', !pt.quest && B.p.owed.some((s) => s.item === 'coin' && s.qty === r.coins) && B.p.partyPaid?.n === 1, B.p.owed);
    check('no part, no pay', !E.p.partyPaid && countItem(E.p.inv, 'coin') === paid0[3]);
    B.p.owed = [];
    give(B.p, {});
    quest('gather', 10);
    game.party.quests.onGather(A.p, 'tree', 50, spot.x, spot.y);
    game.party.quests.onGather(A.p, 'bush', 50, spot.x, spot.y);
    check('gather: the right node, the gatherer only', !pt.quest && A.p.partyPaid?.n === 2 && B.p.partyPaid?.n === 1);
    for (let i = 0; i < 3; i++) (quest('gather', 1), game.party.quests.onGather(A.p, 'bush', 1, spot.x, spot.y));
    check('at most three a day', A.p.partyPaid?.n === PARTY_QUEST_PER_DAY && party.quests.paidLeft('alice') === 0);
    const back = parseWorldFile(serializeWorld(game)).players.get('alice')!;
    check('the daily cap is saved', back.partyPaid?.n === PARTY_QUEST_PER_DAY && back.partyPaid.day === world.day);
    quest('gather', 10);
    pt.quest!.untilDay = world.day - 1;
    party.tick(2);
    check('expires', !pt.quest);
    quest('gather', 10);
    game.party.quests.onGather(B.p, 'bush', 5, spot.x, spot.y);
    game.party.quests.forgetCredit('bob');
    check('a dead character leaves the credit, not the party', pt.quest!.progress === 5 && !pt.quest!.given.bob && party.partyOf('bob') === pt);
    pt.quest = null;
    for (const c of C) place(c);
  }

  // ---- Sharing one building
  const core = world.coreOf('alice')!;
  const F = C[5]!; // in no party
  core.lvl = 4;
  const bench: Building = putBuilding(game, core, 'workbench', 0, 0);
  const box: Building = putBuilding(game, core, 'chest', 0, 0);
  const home = houseRoom(core.id, 0);
  const goIn = (c: Client) => {
    toApron(game, c.p, core);
    send(c, { t: 'enter', id: core.id });
    return c.p.dungeon?.id === home;
  };
  const at = (c: Client, b: Building) => intoRoom(game, c.p, home, b.x, b.y);
  {
    check('a stranger may do nothing', !goIn(F) && !canUse(game, box, 'frank'));
    send(B, { t: 'buildingShare', id: box.id, mode: 'all' });
    check('only the owner shares', !box.share);
    send(A, { t: 'buildingShare', id: core.id, mode: 'all' });
    check('not the house', !core.share);
    send(A, { t: 'buildingShare', id: box.id, guest: { name: 'nobody', on: true } });
    send(A, { t: 'buildingShare', id: box.id, guest: { name: 'alice', on: true } });
    check('guests must exist and be others', !box.share);
    fresh(F, B);
    send(A, { t: 'buildingShare', id: box.id, guest: { name: 'FRANK', on: true } });
    check('a guest may use it, and so come in', canUse(game, box, 'frank') && seen(F, core.id)?.open === true && !canUse(game, bench, 'frank'));
    check('comes in', goIn(F));
    const w = last(F, 'welcome')!;
    check('the guest sees what they may use', w.buildings.find((b) => b.id === box.id)?.use === true && !w.buildings.find((b) => b.id === bench.id)?.use && !w.buildings.some((b) => b.share));
    at(F, box);
    give(F.p, { stone: 9 });
    send(F, { t: 'chestOpen', id: box.id });
    send(F, { t: 'chestPut', id: box.id, invSlot: 0 });
    check('puts into the shared chest', countItem(box.slots!, 'stone') === 9 && F.s.openChest === box.id, toast(F));
    send(F, { t: 'demolish', id: box.id });
    send(F, { t: 'furnMove', id: box.id, x: box.x, y: box.y + 1, rot: 0 });
    check('use is not demolish or move', world.buildings.has(box.id) && countItem(box.slots!, 'stone') === 9);
    send(A, { t: 'buildingShare', id: box.id, guest: { name: 'frank', on: false } });
    check('taken back: shown out, chest closed', !F.p.dungeon && !F.s.openChest && !box.share);

    // Party mode, live.
    goIn(A);
    at(A, box);
    send(A, { t: 'buildingShare', id: bench.id, mode: 'party' });
    check('the owner sees the sharing', seen(A, bench.id)?.share?.mode === 'party' && !seen(A, bench.id)?.use);
    check('a party member comes in and works there', goIn(B) && last(B, 'welcome')!.buildings.find((b) => b.id === bench.id)?.use === true);
    fresh(B);
    send(A, { t: 'buildingShare', id: bench.id, mode: 'private' });
    check('closed: out', !B.p.dungeon && !canUse(game, bench, 'bob'));
    send(A, { t: 'houseAccess', guest: { name: 'bob', right: 'use' } });
    check('private beats the house rights', canUse(game, box, 'bob') && !canUse(game, bench, 'bob'));
    goIn(B);
    fresh(B);
    send(A, { t: 'buildingShare', id: bench.id, mode: 'house' });
    check('the change is told live', seen(B, bench.id)?.use === true && !bench.share);
    send(A, { t: 'houseAccess', guest: { name: 'bob', right: null } });
    send(A, { t: 'buildingShare', id: bench.id, mode: 'all' });
    check('all = everybody', canUse(game, bench, 'gina'));
  }

  // ---- Fund
  {
    const cost = stationUpgradeCost('workbench', 2) as Cost;
    const [item, need] = (Object.entries(cost) as [ItemId, number][]).filter(([i]) => i !== 'coin')[0]!;
    check('comes in to help', goIn(F));
    at(F, bench);
    give(F.p, { [item]: need + 50, bone: 3 });
    const xp = gains([F], () => {
      send(F, { t: 'fundGive', id: bench.id, item, qty: 1e6 });
      send(F, { t: 'fundGive', id: bench.id, item, qty: 1e6 });
    })[0]!;
    check('only what is missing is taken, once', bench.fund?.[item] === need && countItem(F.p.inv, item) === 50, bench.fund);
    check('giving pays XP', xp >= fundXp(need) && xp <= fundXp(need) * 1.5, xp);
    send(F, { t: 'fundGive', id: bench.id, item: 'bone', qty: 1 });
    send(F, { t: 'fundGive', id: bench.id, item, qty: -5 });
    send(F, { t: 'fundGive', id: bench.id, item: '__proto__', qty: 5 });
    check('nothing else goes in', countItem(F.p.inv, 'bone') === 3 && Object.keys(bench.fund!).length === 1);
    check('users see the fund', seen(F, bench.id)?.fund?.[item] === need);
    const file = serializeWorld(game);
    const l = parseWorldFile(file).world.buildings.get(bench.id)!;
    check('share and fund are saved', l.share?.mode === 'all' && l.fund?.[item] === need);
    const bad = JSON.parse(file) as { buildings: Record<string, unknown>[] };
    const raw = bad.buildings.find((b) => b.id === bench.id)!;
    raw.share = { mode: 'x', guests: ['../a', 'alice', 'bob', 'bob', 5] };
    raw.fund = { wood: -5, nothing: 3, stone: 4.5 };
    const s = parseWorldFile(JSON.stringify(bad)).world.buildings.get(bench.id)!;
    check('bad saves are cleaned', s.share?.mode === 'house' && s.share.guests.join() === 'bob' && !s.fund, [s.share, s.fund]);

    goIn(A);
    at(A, bench);
    A.p.level = 60;
    give(A.p, { ...cost, [item]: 5 });
    if (Object.keys(cost).length > 1) {
      const other = (Object.keys(cost) as ItemId[]).find((i) => i !== item)!;
      const inv0 = A.p.inv;
      give(A.p, { [item]: 5 });
      send(A, { t: 'stationUpgrade', id: bench.id });
      check('fund + bag too little: nothing taken', bench.lvl === 1 && bench.fund?.[item] === need && countItem(A.p.inv, item) === 5 && toast(A).includes(ITEMS[other].icon), toast(A));
      A.p.inv = inv0;
    }
    send(A, { t: 'stationUpgrade', id: bench.id });
    check('the fund pays first, the bag the rest', bench.lvl === 2 && !bench.fund && countItem(A.p.inv, item) === 5, [bench.lvl, bench.fund, toast(A)]);
    const c3 = stationUpgradeCost('workbench', 3) as Cost;
    const [i3, n3] = (Object.entries(c3) as [ItemId, number][])[0]!;
    give(A.p, { [i3]: n3 });
    const own = gains([A], () => send(A, { t: 'fundGive', id: bench.id, item: i3, qty: n3 }))[0];
    check('the owner gets no XP for it', own === 0 && bench.fund?.[i3] === n3);
    give(A.p, {});
    const paid = bench.paid[i3] ?? 0;
    send(A, { t: 'demolish', id: bench.id });
    send(A, { t: 'demolish', id: bench.id });
    check('demolishing gives half of price and fund back, once', !world.buildings.has(bench.id) && countItem(A.p.inv, i3) === Math.floor(paid / 2) + Math.floor(n3 / 2), [countItem(A.p.inv, i3), paid, n3]);

    // The house.
    send(A, { t: 'houseAccess', guest: { name: 'bob', right: 'use' } });
    const hc = HOUSE_LEVELS[core.lvl + 1]!.cost;
    toApron(game, B.p, core);
    give(B.p, hc);
    fresh(A);
    for (const [i, n] of Object.entries(hc)) send(B, { t: 'fundGive', id: core.id, item: i, qty: n });
    check('a guest fills the fund of the house at the door', JSON.stringify(last(A, 'house')?.h?.fund) === JSON.stringify(hc) && last(A, 'interior')?.v.fund?.wood === hc.wood && B.p.inv.every((x) => !x), toast(B));
    toApron(game, F.p, core);
    give(F.p, hc);
    send(F, { t: 'fundGive', id: core.id, item: 'wood', qty: 1 });
    check('a stranger gives nothing', /quyền/.test(toast(F)), toast(F));
    const lvl = core.lvl;
    give(A.p, {});
    send(A, { t: 'houseUpgrade' });
    send(A, { t: 'houseUpgrade' });
    check('the house goes up from the fund alone, once', core.lvl === lvl + 1 && !core.fund, toast(A));
    send(A, { t: 'houseAccess', guest: { name: 'bob', right: null } });
  }

  // ---- Leaving, disconnecting, the lead
  {
    send(A, { t: 'buildingShare', id: box.id, mode: 'party' });
    check('bob is inside', goIn(B));
    fresh(B, D);
    send(B, { t: 'partyLeave' });
    check('leaving the party closes its buildings', !B.p.dungeon && last(B, 'party')?.party === null && !canUse(game, box, 'bob') && last(D, 'party')?.party?.members.length === 4);
    send(D, { t: 'partyKick', key: 'dave' });
    check('only the leader kicks', party.partyOf('dave') !== undefined);
    send(A, { t: 'partyKick', key: 'erin' });
    check('kicked', !party.partyOf('erin') && party.partyOf('alice')!.members.length === 3);
    send(A, { t: 'partyLead', key: 'dave' });
    check('the lead is handed over', party.partyOf('alice')!.leader === 'dave');
    game.disconnect(E.s);
    check('the leader is gone: the longest member online leads', party.partyOf('dave')?.leader === 'alice');
    party.push(party.partyOf('alice')!);
    check('shown as offline', last(A, 'party')!.party!.members.find((m) => m.key === 'dave')?.online === false);
    const E2 = start('dave');
    check('back in the party', !!last(E2, 'party')?.party && last(A, 'party')!.party!.members.find((m) => m.key === 'dave')?.online === true && party.partyOf('dave')!.leader === 'alice');
    const E3 = start('dave');
    check('a second tab keeps the place', party.partyOf('dave')?.members.length === 3 && !!last(E3, 'party')?.party);
    game.disconnect(E3.s);
    const now = Date.now;
    Date.now = () => now() + (PARTY_OFFLINE_SEC + 5) * 1000;
    party.tick(2);
    Date.now = now;
    check('gone too long: out', !party.partyOf('dave') && party.partyOf('alice')?.members.length === 2);
    // Permadeath keeps the place, a deleted account does not.
    D.p.partyPaid = { day: world.day, n: 2 };
    (game.cfg as { permadeath?: boolean }).permadeath = true;
    delete process.env.PERMADEATH;
    D.p.dead = true;
    permadeathRestart(game, D.s, D.p);
    process.env.PERMADEATH = '0';
    check('a new character stays in the party', party.sameParty('alice', 'carol') && D.s.player !== D.p && D.s.player?.partyPaid?.n === 2, [D.s.player !== D.p, D.s.player?.partyPaid]);
    send(A, { t: 'buildingShare', id: box.id, guest: { name: 'carol', on: true } });
    send(A, { t: 'houseAccess', guest: { name: 'carol', right: 'use' } });
    party.forget('carol');
    forgetGuest(game, 'carol');
    check('a deleted account leaves no keys; one left = no party', !party.partyOf('alice') && last(A, 'party')?.party === null && !box.share?.guests.length && !core.access?.guests.carol);
  }

  // ---- Random messages never throw
  {
    const ts = ['partyInvite', 'partyAnswer', 'partyLeave', 'partyKick', 'partyLead', 'partyLoot', 'partyQuest', 'buildingShare', 'fundGive'];
    const vals: unknown[] = [undefined, null, 1, -1, NaN, 'x', 'alice', '__proto__', 'constructor', {}, [], true, box.id, core.id];
    let threw = '';
    for (let i = 0; i < 2000; i++) {
      const pick = () => vals[Math.floor(Math.random() * vals.length)];
      const m = { t: ts[i % ts.length], id: pick(), name: pick(), key: pick(), loot: pick(), mode: pick(), yes: pick(), item: pick(), qty: pick(), guest: { name: pick(), on: pick() } };
      try {
        send(i % 2 ? A : B, m);
      } catch (e) {
        threw ||= `${JSON.stringify(m)} ${(e as Error).stack}`;
      }
    }
    check('odd messages are refused quietly', !threw, threw);
  }
}

const seeds = process.argv.slice(2).map(Number).filter(Number.isFinite);
try {
  for (const seed of seeds.length ? seeds : [7, 99]) {
    const f0 = fail;
    await body(seed);
    print(`seed ${seed}: ${fail === f0 ? 'ok' : 'FAILED'}`);
  }
} catch (e) {
  fail++;
  print((e as Error).stack);
} finally {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
}
check('no errors were logged', !serverErrors.length, serverErrors.slice(0, 3).join('\n'));
print(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
