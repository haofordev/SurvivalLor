/**
 * Active skills smoke steps (shared/skills.ts, server/src/skills.ts), called from smoke.ts after dungeonMode with
 * the server still running, over real WebSockets: a level-8 character (admin setLevel) learns skills from Skill
 * Scrolls (admin give sk_* then C2S use; tiered progression 2026-12-18), a level-locked scroll is refused and kept, a
 * duplicate turns into fragments, fragments + coins upgrade a level (C2S skillUpgrade), sets its bar, casts Battle Focus (SelfState status and
 * skillCd, PlayerState cast / castN), a second cast is refused while cooling down (and by the global cooldown), then
 * the server restarts on the same data dir and the skills (levels) and the bar are still there.
 * Damage, targeting and every refusal are covered headless in test-rules.ts and test-scrolls.ts.
 */
import { DUPLICATE_FRAGMENTS, SKILLS, SKILL_GCD_SEC, SKILL_IDS, skillUpgradeCost, type ItemId, type SelfState } from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, login, sleep, startServer, step, stopServer, waitForLog } from './smoke-lib';

export interface SkillsModeContext {
  /** The server's current data dir (for the restart). */
  dataDir: string;
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const USER = 'skiller';
const PASS = 'pass1234';

export async function skillsMode(ctx: SkillsModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let pl!: Client;

  async function expectToast(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => re.test(m.text), { since: mark });
    return t.text;
  }

  async function openAdmin(label: string): Promise<void> {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), label));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', () => true, { timeout: 10_000 });
  }

  /** Admin gives `item` to the player; resolves with the state that holds it. */
  async function giveItem(item: ItemId, qty: number, enough: (me: SelfState) => boolean): Promise<SelfState> {
    const mark = pl.mark();
    admin.send({ t: 'admin', cmd: 'give', name: USER, item, qty });
    return pl.waitMe(enough, { since: mark });
  }
  const count = (me: SelfState, item: ItemId) => me.inv.reduce((n, x) => n + (x?.item === item ? x.qty : 0), 0);
  const slotOf = (me: SelfState, item: ItemId) => me.inv.findIndex((x) => x?.item === item);

  await step('skills: scrolls teach skills (class unlock, sk_* use), a level-locked scroll is kept, a duplicate gives fragments, upgrade', async () => {
    await openAdmin('admin-skills');
    const token = await createAccount(admin, USER, PASS);
    pl = track(await Client.open(token, USER));
    await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    let mark = pl.mark();
    admin.send({ t: 'admin', cmd: 'setLevel', name: USER, level: 8 });
    await pl.waitMe((me) => me.level === 8, { since: mark });
    // Heavy Strike is a warrior skill: awaken as a warrior (teaches it for free).
    mark = pl.mark();
    pl.send({ t: 'awaken', cls: 'warrior' });
    let me = await pl.waitMe((m) => m.cls === 'warrior' && (m.skills?.heavy_strike ?? 0) >= 1, { since: mark });
    assert((me.skills?.second_wind ?? 0) === 1, `starter skill missing: ${JSON.stringify(me.skills)}`);
    // A common skill above level 8: refused, the scroll stays.
    const high = SKILL_IDS.find((id) => SKILLS[id].tree === 'common' && SKILLS[id].unlockLevel > 8)!;
    const scroll: ItemId = `sk_${high}`;
    me = await giveItem(scroll, 1, (m) => count(m, scroll) === 1);
    const locked = await expectToast(pl, () => pl.send({ t: 'use', slot: slotOf(me, scroll) }), new RegExp(`cấp ${SKILLS[high].unlockLevel}`));
    await sleep(300);
    assert(count(pl.me!, scroll) === 1 && !pl.me!.skills?.[high], 'level-locked scroll used up');
    // Battle Focus: learned.
    me = await giveItem('sk_battle_focus', 1, (m) => count(m, 'sk_battle_focus') === 1);
    mark = pl.mark();
    pl.send({ t: 'use', slot: slotOf(me, 'sk_battle_focus') });
    me = await pl.waitMe((m) => m.skills?.battle_focus === 1 && count(m, 'sk_battle_focus') === 0, { since: mark });
    // A Heavy Strike scroll is a duplicate: fragments.
    me = await giveItem('sk_heavy_strike', 1, (m) => count(m, 'sk_heavy_strike') === 1);
    mark = pl.mark();
    pl.send({ t: 'use', slot: slotOf(me, 'sk_heavy_strike') });
    const frags = DUPLICATE_FRAGMENTS[SKILLS.heavy_strike.tier];
    me = await pl.waitMe((m) => count(m, 'skill_fragment') === frags && count(m, 'sk_heavy_strike') === 0, { since: mark });
    // Upgrade Heavy Strike 1 → 2 with fragments + coins.
    const cost = skillUpgradeCost(SKILLS.heavy_strike.tier, 1);
    await giveItem('skill_fragment', cost.fragments, (m) => count(m, 'skill_fragment') >= frags + cost.fragments);
    const coins0 = count(pl.me!, 'coin');
    await giveItem('coin', cost.coins, (m) => count(m, 'coin') >= coins0 + cost.coins);
    mark = pl.mark();
    pl.send({ t: 'skillUpgrade', id: 'heavy_strike' });
    me = await pl.waitMe((m) => m.skills?.heavy_strike === 2, { since: mark });
    assert(count(me, 'skill_fragment') === frags && count(me, 'coin') === coins0, `upgrade cost: ${count(me, 'skill_fragment')} 🧩 ${count(me, 'coin')} 🟡`);
    return `${locked}; skills ${JSON.stringify(me.skills)}`;
  });

  await step('skills: set the bar, cast Battle Focus (status, skillCd, PlayerState.cast); cooldown and GCD refuse the next casts', async () => {
    let mark = pl.mark();
    pl.send({ t: 'skillBar', bar: ['second_wind', 'battle_focus', 'heavy_strike'] });
    await pl.waitMe((m) => m.skillBar?.join() === 'second_wind,battle_focus,heavy_strike,,', { since: mark });
    mark = pl.mark();
    pl.send({ t: 'skill', slot: 1, x: pl.pos.x, y: pl.pos.y });
    const me = await pl.waitMe((m) => !!m.status?.some((x) => x.id === 'focus'), { since: mark });
    const cd = me.skillCd?.battle_focus ?? 0;
    assert(cd > SKILLS.battle_focus.cooldown[0] - 2 && cd <= SKILLS.battle_focus.cooldown[0], `skillCd ${JSON.stringify(me.skillCd)}`);
    assert((me.skillCd?.second_wind ?? 0) > 0, 'no global cooldown on the other skills');
    const snap = pl.lastSnap!;
    const self = snap.players.find((p) => p.id === me.id);
    assert(self?.cast === 'battle_focus' && (self.castN ?? 0) >= 1, `PlayerState ${JSON.stringify(self)}`);
    await sleep(500); // the cast itself holds the character (CAST_LOCK_SEC); casts during it are dropped without a word
    const gcd = await expectToast(pl, () => pl.send({ t: 'skill', slot: 0, x: pl.pos.x, y: pl.pos.y }), /đang hồi/);
    await sleep(SKILL_GCD_SEC * 1000 + 300);
    const cooling = await expectToast(pl, () => pl.send({ t: 'skill', slot: 1, x: pl.pos.x, y: pl.pos.y }), /đang hồi/);
    return `cd ${cd} s; "${gcd}"; "${cooling}"`;
  });

  await step('skills: saved with the character (server restart on the same data dir keeps skills and the bar)', async () => {
    let mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'save' });
    await admin.waitFor('toast', () => true, { since: mark });
    pl.close();
    admin.close();
    await stopServer();
    await startServer(ctx.dataDir);
    await waitForLog(/World OPENED/, 15_000).catch(() => '');
    await openAdmin('admin-skills-2');
    pl = track(await Client.open(await login(USER, PASS), `${USER}-2`));
    const wel = await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    mark = pl.mark();
    const me = wel.me.skills ? wel.me : await pl.waitMe(() => true, { since: mark });
    assert(me.skills?.heavy_strike === 2 && me.skills?.battle_focus === 1 && me.skills?.second_wind === 1, `skills ${JSON.stringify(me.skills)}`);
    assert(me.skillBar?.join() === 'second_wind,battle_focus,heavy_strike,,', `bar ${JSON.stringify(me.skillBar)}`);
    const broke = await expectToast(pl, () => pl.send({ t: 'skillUpgrade', id: 'battle_focus' }), /Cần \d+ 🧩/);
    return `level ${me.level}, skills and bar kept; "${broke}"`;
  });
}
