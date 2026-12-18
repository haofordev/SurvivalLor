/**
 * Monster lair smoke steps (atlas 2026-12-18, server lairs.ts + dungeons.ts), called from smoke.ts with the server
 * still running: the admin reveals the map (welcome.lairs), teleports to the weakest active lair, enters it (a lair
 * `welcome` with dungeon.lair), claims too early (refused), leaves, clears it (admin clearLair: S2C lair cleared +
 * claimable, permanent gate landmark dg_<id>), claims at the entrance, reconnects (claimed kept, a second claim
 * refused) and enters the lair's permanent dungeon. Objectives, totems, eligibility rules, save / load and chests are
 * covered headless by test-lairs.ts.
 *
 *   SMOKE_PORT=3951 SMOKE_ONLY=lairs npm run smoke -w server
 */
import { LAIR_MAP_SIZE, type LairState, type Landmark } from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, login, step, type Msg } from './smoke-lib';

export interface LairsModeContext {
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

export async function lairsMode(ctx: LairsModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let lair!: LairState;

  async function expectToast(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => re.test(m.text), { since: mark, timeout: 8000 });
    return t.text;
  }

  async function teleportToEntrance(): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'teleport', x: lair.x, y: lair.y });
    const c = await admin.waitFor('correct', () => true, { since: mark });
    assert(Math.hypot(c.x - (lair.x + 0.5), c.y - (lair.y + 0.5)) <= 2, `teleported to ${c.x},${c.y}, entrance ${lair.x},${lair.y}`);
  }

  async function openWorldWelcome(c: Client, since: number): Promise<Msg<'welcome'>> {
    return c.waitFor('welcome', (w) => !w.dungeon, { since, timeout: 10_000 });
  }

  await step('lairs: admin reveals the map; the welcome lists lairs (LairState) and the weakest active one is picked', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin-lairs'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    await openWorldWelcome(admin, 0);
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    admin.send({ t: 'admin', cmd: 'revealMap' });
    const wel = await openWorldWelcome(admin, mark);
    const lairs = wel.lairs ?? [];
    assert(lairs.length > 0, 'no lairs in the welcome after revealMap');
    const active = lairs.filter((l) => l.status === 'active').sort((a, b) => a.danger - b.danger);
    assert(active.length > 0, `no active lair (${lairs.length} lairs)`);
    lair = active[0];
    return `${lairs.length} lairs; ${lair.id} "${lair.name}" (${lair.theme}/${lair.objective}, danger ${lair.danger}) at ${lair.x},${lair.y}`;
  });

  await step('lairs: enter at the entrance → lair welcome (dungeon.lair, objective + boss left); claiming now is refused; leave', async () => {
    await teleportToEntrance();
    await expectToast(admin, () => admin.send({ t: 'lairClaim', id: lair.id }), /chưa bị dọn sạch/);
    let mark = admin.mark();
    admin.send({ t: 'lairEnter', id: lair.id });
    const wel = await admin.waitFor('welcome', (w) => !!w.dungeon, { since: mark, timeout: 10_000 });
    const v = wel.dungeon!;
    assert(v.lair && v.lair.id === lair.id && v.lair.objective === lair.objective, `dungeon.lair ${JSON.stringify(v.lair)}`);
    assert(wel.w === LAIR_MAP_SIZE && wel.h === LAIR_MAP_SIZE && !v.cleared && v.left === v.total && v.total >= 1, `${wel.w}×${wel.h} left ${v.left}/${v.total}`);
    mark = admin.mark();
    admin.send({ t: 'dungeonLeave' });
    const back = await openWorldWelcome(admin, mark);
    assert(Math.hypot(back.x - (lair.x + 0.5), back.y - (lair.y + 0.5)) <= 3, `back at ${back.x},${back.y}`);
    return `${v.total} to kill (${v.lair.totems} totems)`;
  });

  let gate!: Landmark;
  await step('lairs: admin clearLair → S2C lair cleared + claimable, permanent dungeon gate landmark, chat line', async () => {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'clearLair', id: lair.id });
    const ls = await admin.waitFor('lair', (m) => m.lair.id === lair.id && m.lair.status === 'cleared', { since: mark });
    assert(ls.lair.claimable && !ls.lair.claimed && ls.lair.dungeon === `dg_${lair.id}`, JSON.stringify(ls.lair));
    const lm = await admin.waitFor('landmark', (m) => m.lm.id === `dg_${lair.id}`, { since: mark });
    assert(lm.lm.kind === 'dungeon' && lm.lm.permanent && lm.lm.lair === lair.id && lm.lm.active, JSON.stringify(lm.lm));
    gate = lm.lm;
    await admin.waitFor('chat', (m) => m.text.includes('đã bị dọn sạch'), { since: mark });
    return `gate ${gate.id} at ${gate.x},${gate.y}, rank ${gate.rank}`;
  });

  await step('lairs: claim at the entrance (items + S2C lair claimed); reconnect keeps it; a second claim is refused', async () => {
    await teleportToEntrance();
    const mark = admin.mark();
    const coins0 = admin.me?.inv.reduce((a, s) => a + (s?.item === 'coin' ? s.qty : 0), 0) ?? 0;
    admin.send({ t: 'lairClaim', id: lair.id });
    const t = await admin.waitFor('toast', (m) => /Thưởng|không đủ chỗ/.test(m.text), { since: mark, timeout: 8000 });
    assert(/Thưởng/.test(t.text), t.text);
    const ls = await admin.waitFor('lair', (m) => m.lair.id === lair.id && !!m.lair.claimed, { since: mark });
    assert(!ls.lair.claimable, JSON.stringify(ls.lair));
    const me = await admin.waitMe((s) => s.inv.reduce((a, x) => a + (x?.item === 'coin' ? x.qty : 0), 0) > coins0, { since: mark, timeout: 8000 });
    void me;
    admin.close();
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin-lairs-2'));
    const wel = await openWorldWelcome(admin, 0);
    const again = (wel.lairs ?? []).find((l) => l.id === lair.id);
    assert(again && again.status === 'cleared' && again.claimed && !again.claimable, `after reconnect ${JSON.stringify(again)}`);
    assert(wel.landmarks.some((l) => l.id === gate.id && l.permanent), 'gate landmark missing after reconnect');
    await teleportToEntrance();
    await expectToast(admin, () => admin.send({ t: 'lairClaim', id: lair.id }), /đã nhận thưởng/);
    return t.text.slice(0, 80);
  });

  await step('lairs: lairEnter on the cleared lair enters its permanent dungeon (floor 1); leave', async () => {
    let mark = admin.mark();
    admin.send({ t: 'lairEnter', id: lair.id });
    const wel = await admin.waitFor('welcome', (w) => !!w.dungeon, { since: mark, timeout: 10_000 });
    const v = wel.dungeon!;
    assert(!v.lair && v.id === `dg_${lair.id}` && v.floor === 1 && v.permanent, JSON.stringify({ id: v.id, floor: v.floor, permanent: v.permanent, lair: v.lair }));
    mark = admin.mark();
    admin.send({ t: 'dungeonLeave' });
    await openWorldWelcome(admin, mark);
    return `${v.id} floor ${v.floor}`;
  });
}
