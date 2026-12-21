/**
 * Blacksmithing smoke steps (shared/smithing.ts, server/src/smithing.ts), called from smoke.ts with the server still running, over
 * real WebSockets: a new character next to its own workbench forges a tier-1 sword (SelfState.smithJob, S2C smithDone, smith XP, no
 * character XP), a second job is refused, cancelling gives the materials back, admin setSmith / givePlan, the shield is worn
 * (PlayerState.offhand), a too-high piece is refused, and a job running at a server restart comes back as its materials.
 * Quality odds, traits, durability, repair and NPC smiths are covered headless in test-equipment.ts.
 */
import { EQ_TIERS, smithRecipe, type ItemId, type SelfState } from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, login, sleep, startServer, step, stopServer } from './smoke-lib';

export interface SmithModeContext {
  /** The server's current data dir (for the restart). */
  dataDir: string;
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const USER = 'smithy';
const PASS = 'pass1234';

export async function smithMode(ctx: SmithModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let pl!: Client;
  const count = (me: SelfState, item: string) => me.inv.reduce((n, x) => n + (x?.item === item ? x.qty : 0), 0);
  const slotOf = (me: SelfState, item: ItemId) => me.inv.findIndex((x) => x?.item === item);

  async function openAdmin(label: string): Promise<void> {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), label));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', () => true, { timeout: 10_000 });
  }
  async function give(item: string, qty: number): Promise<SelfState> {
    const want = count(pl.me!, item) + qty;
    const mark = pl.mark();
    admin.send({ t: 'admin', cmd: 'give', name: USER, item: item as ItemId, qty });
    return pl.waitMe((me) => count(me, item) >= want, { since: mark });
  }
  async function giveCost(recipe: string): Promise<void> {
    for (const [item, qty] of Object.entries(smithRecipe(recipe)!.cost)) await give(item, qty);
  }
  async function expectToast(send: () => void, re: RegExp): Promise<string> {
    const mark = pl.mark();
    send();
    return (await pl.waitFor('toast', (m) => re.test(m.text), { since: mark })).text;
  }

  await step('smith: forge a sword at an own workbench: job in SelfState, second job refused, smithDone, smith XP only', async () => {
    await openAdmin('admin-smith');
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    pl = track(await Client.open(await createAccount(admin, USER, PASS), USER));
    const wel = await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    assert(wel.me.smith.level === 1 && wel.me.plans.length === 0, `smith ${JSON.stringify(wel.me.smith)}`);
    await giveCost('sm_sword_t1');
    const refused = await expectToast(() => pl.send({ t: 'smithCraft', recipe: 'sm_sword_t1' }), /Đứng gần/);
    // A workbench on the first free tile around.
    await give('wood', 15);
    await give('stone', 5);
    let built = false;
    for (let r = 1; r <= 2 && !built; r++) {
      for (let k = 0; k < 8 && !built; k++) {
        const ang = (k * Math.PI) / 4;
        const mark = pl.mark();
        pl.send({ t: 'build', type: 'workbench', x: Math.floor(pl.pos.x + Math.cos(ang) * r * 1.2), y: Math.floor(pl.pos.y + Math.sin(ang) * r * 1.2) });
        built = await pl.waitFor('building', (m) => m.b.type === 'workbench', { since: mark, timeout: 700 }).then(() => true, () => false);
      }
    }
    assert(built, 'no place for a workbench');
    await sleep(1500); // the XP of building and of the story goals first
    const xp0 = [pl.me!.level, pl.me!.xp].join();
    const mark = pl.mark();
    pl.send({ t: 'smithCraft', recipe: 'sm_sword_t1' });
    await pl.waitMe((me) => me.smithJob?.recipe === 'sm_sword_t1' && !count(me, 'eq_sword_t1'), { since: mark });
    await expectToast(() => pl.send({ t: 'smithCraft', recipe: 'sm_sword_t1' }), /Đang rèn dở/);
    const done = await pl.waitFor('smithDone', () => true, { since: mark, timeout: 12_000 });
    assert(done.slot.item === 'eq_sword_t1' && done.xp > 0, JSON.stringify(done));
    const me = await pl.waitMe((m) => count(m, 'eq_sword_t1') === 1 && !m.smithJob, { since: mark });
    assert([me.level, me.xp].join() === xp0, `character XP changed ${xp0} → ${me.level},${me.xp}`);
    assert(pl.msgs.slice(mark).filter((m) => m.t === 'smithDone').length === 1, 'paid twice');
    return `${refused}; quality ${done.slot.q ?? 1}, rarity ${done.slot.rar ?? 0}, +${done.xp} smith XP`;
  });

  await step('smith: cancel gives the materials back; the shield is worn and seen; a tier-4 armor needs its level', async () => {
    await giveCost('sm_shield_t1');
    const cost = Object.entries(smithRecipe('sm_shield_t1')!.cost);
    const before = cost.map(([i]) => count(pl.me!, i)).join();
    let mark = pl.mark();
    pl.send({ t: 'smithCraft', recipe: 'sm_shield_t1' });
    await pl.waitMe((me) => !!me.smithJob, { since: mark });
    mark = pl.mark();
    pl.send({ t: 'smithCancel' });
    pl.send({ t: 'smithCancel' });
    await pl.waitMe((me) => !me.smithJob && cost.map(([i]) => count(me, i)).join() === before, { since: mark });
    mark = pl.mark();
    pl.send({ t: 'smithCraft', recipe: 'sm_shield_t1' });
    let me = await pl.waitMe((m) => count(m, 'eq_shield_t1') === 1, { since: mark, timeout: 12_000 });
    pl.send({ t: 'equip', slot: slotOf(me, 'eq_shield_t1') });
    await pl.waitMe((m) => m.equip?.offhand?.item === 'eq_shield_t1');
    await sleep(300);
    const seen = pl.lastSnap!.players.find((p) => p.id === pl.me!.id);
    assert(seen?.offhand === 'eq_shield_t1', `PlayerState.offhand ${seen?.offhand}`);
    me = await give('eq_armor_t4', 1);
    const no = await expectToast(() => pl.send({ t: 'equip', slot: slotOf(me, 'eq_armor_t4') }), new RegExp(`Cần cấp ${EQ_TIERS[4].level}`));
    assert(!pl.me!.equip?.armor, 'worn below its level');
    return no;
  });

  await step('smith: setSmith, givePlan; a server restart during a job gives the materials back and keeps smith level, plans, gear', async () => {
    let mark = pl.mark();
    admin.send({ t: 'admin', cmd: 'setSmith', name: USER, level: 33 });
    admin.send({ t: 'admin', cmd: 'givePlan', name: USER, plan: 'blade_t3' });
    await pl.waitMe((m) => m.smith.level === 33 && m.plans.includes('blade_t3'), { since: mark });
    await giveCost('sm_dagger_t1');
    const cost = Object.entries(smithRecipe('sm_dagger_t1')!.cost);
    const before = cost.map(([i]) => count(pl.me!, i)).join();
    mark = pl.mark();
    pl.send({ t: 'smithCraft', recipe: 'sm_dagger_t1' });
    await pl.waitMe((m) => !!m.smithJob, { since: mark });
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'save' });
    await admin.waitFor('toast', (m) => /lưu/i.test(m.text), { since: m0 });
    await stopServer();
    await startServer(ctx.dataDir);
    await openAdmin('admin-smith2');
    pl = track(await Client.open(await login(USER, PASS), `${USER}2`));
    const wel = await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    const me = wel.me;
    assert(!me.smithJob && !me.owed?.length && cost.map(([i]) => count(me, i)).join() === before, `materials ${cost.map(([i]) => count(me, i))} want ${before}`);
    assert(me.smith.level === 33 && me.plans.join() === 'blade_t3' && me.equip?.offhand?.item === 'eq_shield_t1' && count(me, 'eq_sword_t1') === 1, 'lost something');
    return `materials ${before}`;
  });
}
