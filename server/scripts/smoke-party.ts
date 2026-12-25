/**
 * Playing together smoke steps (shared/party.ts), called from smoke.ts with the server running: three new players
 * found a party, talk in its channel, share the XP of a kill and a party quest; one opens a chest of a house where
 * they are no guest, gives into the fund of the house; the leader leaves the game, the lead passes, they come back.
 */
import { BUILDINGS, HOUSE_LEVELS, adjustedBuildCost, countItem, houseApron, type Cost, type ItemId, type PartyView } from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, enterHouse, leaveHouse, login, placeInside, selfEffects, sleep, step, walkToFurniture } from './smoke-lib';

const PASS = 'pass1234';

export async function partyMode(ctx: { clients: Client[] }): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let A!: Client;
  let B!: Client;
  let D!: Client;
  let home!: { id: string; x: number; y: number };
  const count = (c: Client, i: ItemId) => countItem(c.me!.inv, i);
  const state = (c: Client): PartyView | null => {
    for (let i = c.msgs.length - 1; i >= 0; i--) {
      const m = c.msgs[i]!;
      if (m.t === 'party') return m.party;
    }
    return null;
  };
  const waitParty = async (c: Client, since: number, pred: (p: PartyView | null) => boolean) => (await c.waitFor('party', (m) => pred(m.party), { since, timeout: 8000 })).party!;
  async function give(to: Client, cost: Cost): Promise<void> {
    for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) {
      const need = qty - count(to, item);
      if (need <= 0) continue;
      const mark = to.mark();
      admin.send({ t: 'admin', cmd: 'give', name: to.label, item, qty: need });
      await to.waitMe((me) => countItem(me.inv, item) >= qty, { since: mark });
    }
  }
  async function teleport(c: Client, x: number, y: number): Promise<void> {
    const mark = c.mark();
    admin.send({ t: 'admin', cmd: 'teleport', name: c.label, x, y });
    await c.waitFor('correct', undefined, { since: mark });
    await sleep(60);
  }
  /** Beside the house of the leader, and in. */
  async function visit(c: Client): Promise<void> {
    const door = houseApron(home);
    await teleport(c, door.x, door.y + 1);
    await enterHouse(c, home);
  }

  await step('party: three players; the leader invites, both join, everybody sees the party', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    const wel = await admin.waitFor('welcome', undefined, { timeout: 10_000 });
    const day = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    await admin.waitFor('snap', (s) => s.time.t < wel.dayFraction * 0.5, { since: day });
    const open = async (n: string) => {
      const c = track(await Client.open(await createAccount(admin, n, PASS), n));
      await c.waitFor('welcome');
      c.send({ t: 'look', look: { body: 'm', skin: 0, hair: 0, hairColor: 0 } });
      return c;
    };
    A = await open('party1');
    B = await open('party2');
    D = await open('party3');
    const core = A.world!.buildings.get(A.me!.coreId!)!;
    home = { id: core.id, x: core.x, y: core.y };
    for (const c of [B, D]) {
      const mark = c.mark();
      const ma = A.mark();
      A.send({ t: 'partyInvite', name: c.label });
      const inv = await c.waitFor('partyInvite', undefined, { since: mark });
      c.send({ t: 'partyAnswer', id: inv.id, yes: true });
      await waitParty(A, ma, (p) => !!p?.members.some((m) => m.key === c.label));
    }
    await D.waitFor('party', (m) => m.party?.members.length === 3);
    assert(state(D)!.leader === 'party1', `leader ${state(D)!.leader}`);
    return state(D)!.members.map((m) => m.name).join(', ');
  });

  await step('party: chat of the party reaches its members and nobody else', async () => {
    const [mb, md, mx] = [B.mark(), D.mark(), admin.mark()];
    A.send({ t: 'chat', text: 'tap hop', channel: 'party' });
    await B.waitFor('chat', (m) => m.channel === 'party' && m.text === 'tap hop', { since: mb });
    await D.waitFor('chat', (m) => m.channel === 'party' && m.text === 'tap hop', { since: md });
    await sleep(300);
    assert(!admin.msgs.slice(mx).some((m) => m.t === 'chat' && m.text === 'tap hop'), 'the admin read the party chat');
  });

  await step('party: only the leader starts a quest; everybody sees it', async () => {
    const offer = state(A)!.offers[0]!;
    B.send({ t: 'partyQuest', id: offer.id });
    await B.waitFor('toast', (m) => m.level === 'error');
    const mark = D.mark();
    A.send({ t: 'partyQuest', id: offer.id });
    const p = await waitParty(D, mark, (x) => !!x?.quest);
    assert(p.quest!.def.id === offer.id && p.quest!.progress === 0, JSON.stringify(p.quest));
    return `${offer.title}: ${offer.desc}`;
  });

  let box = '';
  await step('party: a chest shared with the party is opened by a member who is no guest of the house', async () => {
    await give(A, adjustedBuildCost(BUILDINGS.chest.cost, selfEffects(A.me!)));
    const mb = B.mark();
    const b = await placeInside(A, 'chest');
    box = b.id;
    A.send({ t: 'buildingShare', id: box, mode: 'party' });
    await B.waitFor('building', (m) => m.b.id === home.id && !!m.b.open, { since: mb });
    await visit(B);
    const seen = B.world!.buildings.get(box)!;
    assert(seen.use && !seen.share, JSON.stringify(seen));
    await walkToFurniture(B, seen);
    const slot = B.me!.inv.findIndex((q) => q?.item === 'berries');
    assert(slot >= 0, 'no berries in the starter bag');
    let mark = B.mark();
    B.send({ t: 'chestOpen', id: box });
    await B.waitFor('container', (m) => m.id === box, { since: mark });
    mark = B.mark();
    B.send({ t: 'chestPut', id: box, invSlot: slot });
    await B.waitFor('container', (m) => m.id === box && m.slots.some((q) => q?.item === 'berries'), { since: mark });
    // Private again: shown out.
    mark = B.mark();
    A.send({ t: 'buildingShare', id: box, mode: 'private' });
    await B.waitFor('welcome', (m) => !m.interior, { since: mark });
    return `chest ${box}: berries put in, shown out when it became private`;
  });

  await step('party: a house guest gives into the fund; the owner upgrades the house with it', async () => {
    const cost = HOUSE_LEVELS[2]!.cost;
    admin.send({ t: 'admin', cmd: 'setLevel', name: A.label, level: 10 });
    await A.waitMe((me) => me.level === 10);
    let mark = B.mark();
    A.send({ t: 'houseAccess', guest: { name: B.label, right: 'use' } });
    await B.waitFor('building', (m) => m.b.id === home.id && !!m.b.open, { since: mark });
    await visit(B);
    await give(B, cost);
    for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) {
      mark = A.mark();
      B.send({ t: 'fundGive', id: home.id, item, qty });
      B.send({ t: 'fundGive', id: home.id, item, qty }); // a double click
      await A.waitFor('interior', (m) => m.v.fund?.[item] === qty, { since: mark });
    }
    await B.waitMe((me) => Object.keys(cost).every((i) => countItem(me.inv, i as ItemId) === 0));
    mark = A.mark();
    A.send({ t: 'houseUpgrade' });
    const v = await A.waitFor('interior', (m) => m.v.level === 2, { since: mark });
    assert(!v.v.fund, `left in the fund: ${JSON.stringify(v.v.fund)}`);
    await leaveHouse(A);
    await leaveHouse(B);
    return 'house level 2 from the fund';
  });

  await step('party: one kills, everybody near gets XP at the share of three', async () => {
    for (const c of [A, B, D]) admin.send({ t: 'admin', cmd: 'setLevel', name: c.label, level: 10 });
    for (const c of [A, B, D]) await c.waitMe((me) => me.level === 10);
    const door = houseApron(home);
    for (const c of [A, B, D]) await teleport(c, door.x, door.y + 1);
    const xp = [A, B, D].map((c) => c.me!.xp);
    const marks = [A, B, D].map((c) => c.mark());
    admin.send({ t: 'admin', cmd: 'spawn', kind: 'wolf', x: door.x + 1, y: door.y + 1, level: 1 });
    const until = Date.now() + 25_000;
    let id = '';
    while (Date.now() < until) {
      const near = A.lastSnap!.monsters.filter((m) => m.kind === 'wolf' && Math.hypot(m.x - A.pos.x, m.y - A.pos.y) < 6).sort((p, q) => Math.hypot(p.x - A.pos.x, p.y - A.pos.y) - Math.hypot(q.x - A.pos.x, q.y - A.pos.y))[0];
      if (near) {
        id = near.id;
        A.send({ t: 'attack', a: Math.atan2(near.y - A.pos.y, near.x - A.pos.x) });
      } else if (id) break;
      await sleep(200);
    }
    assert(id, 'no wolf appeared');
    const got: number[] = []; // equal shares; the human +5% is rounded at random, so they may differ by 1
    for (const [i, c] of [A, B, D].entries()) got.push((await c.waitMe((me) => me.xp > xp[i]!, { since: marks[i] })).xp - xp[i]!);
    const q = state(D)!.quest!;
    if (q.def.kind === 'hunt' && q.def.zone === 'start') await D.waitFor('party', (m) => (m.party?.quest?.progress ?? 0) >= 1, { since: marks[2] });
    assert(Math.max(...got) - Math.min(...got) <= 1, `XP ${got.join(', ')}`);
    return `+${got.join(', ')} XP`;
  });

  await step('party: the leader leaves the game: the lead passes on; back, still in the party', async () => {
    let mark = B.mark();
    A.close();
    const p = await waitParty(B, mark, (x) => x?.leader === B.label);
    assert(p.members.find((m) => m.key === A.label)?.online === false, 'still shown online');
    assert(p.quest, 'the quest was lost');
    mark = B.mark();
    A = track(await Client.open(await login(A.label, PASS), A.label));
    const back = await waitParty(A, 0, (x) => x?.members.length === 3);
    assert(back.leader === B.label && back.quest, `leader ${back.leader}`);
    await waitParty(B, mark, (x) => !!x?.members.find((m) => m.key === A.label)?.online);
  });

  await step('party: the new leader hands the lead back; leaving to one ends the party', async () => {
    let mark = A.mark();
    B.send({ t: 'partyLead', key: A.label });
    await waitParty(A, mark, (x) => x?.leader === A.label);
    A.send({ t: 'partyKick', key: D.label });
    await D.waitFor('party', (m) => m.party === null);
    mark = B.mark();
    const ma = A.mark();
    A.send({ t: 'partyLeave' });
    await A.waitFor('party', (m) => m.party === null, { since: ma });
    await B.waitFor('party', (m) => m.party === null, { since: mark });
  });
}
