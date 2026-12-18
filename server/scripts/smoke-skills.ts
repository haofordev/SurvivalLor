/**
 * Active skills smoke steps (shared/skills.ts, server/src/skills.ts), called from smoke.ts after dungeonMode with
 * the server still running, over real WebSockets: a level-10 character (admin setLevel) learns skills (SelfState
 * skills / skillPoints / skillBar), a locked one is refused, sets its bar, casts Battle Focus (SelfState focus and
 * skillCd, PlayerState cast / castN), a second cast is refused while cooling down (and by the global cooldown), then
 * the server restarts on the same data dir and the skills and the bar are still there.
 * Damage, targeting and every refusal are covered headless in test-rules.ts.
 */
import { SKILLS, SKILL_GCD_SEC, skillPointsForLevel } from '../../shared/index';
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

  await step('skills: a level-10 character learns skills (points, bar filled), a locked skill is refused', async () => {
    await openAdmin('admin-skills');
    const token = await createAccount(admin, USER, PASS);
    pl = track(await Client.open(token, USER));
    await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    let mark = pl.mark();
    admin.send({ t: 'admin', cmd: 'setLevel', name: USER, level: 10 });
    await pl.waitMe((me) => me.level === 10, { since: mark });
    // Heavy Strike is a warrior skill: become a warrior with a class scroll (characters start classless).
    mark = pl.mark();
    admin.send({ t: 'admin', cmd: 'give', name: USER, item: 'scroll_warrior', qty: 1 });
    const withScroll = await pl.waitMe((m) => m.inv.some((x) => x?.item === 'scroll_warrior'), { since: mark });
    mark = pl.mark();
    pl.send({ t: 'use', slot: withScroll.inv.findIndex((x) => x?.item === 'scroll_warrior') });
    await pl.waitMe((m) => m.cls === 'warrior', { since: mark });
    const locked = await expectToast(pl, () => pl.send({ t: 'skillLearn', id: 'execution' }), /cấp 12/);
    mark = pl.mark();
    pl.send({ t: 'skillLearn', id: 'heavy_strike' });
    pl.send({ t: 'skillLearn', id: 'heavy_strike' });
    pl.send({ t: 'skillLearn', id: 'battle_focus' });
    pl.send({ t: 'skillLearn', id: 'second_wind' });
    const me = await pl.waitMe((m) => m.skills?.heavy_strike === 2 && m.skills?.battle_focus === 1 && m.skills?.second_wind === 1, { since: mark });
    assert(me.skillPoints === skillPointsForLevel(10) - 4, `skill points ${me.skillPoints}`);
    assert(me.skillBar?.join() === 'heavy_strike,battle_focus,second_wind,', `bar ${JSON.stringify(me.skillBar)}`);
    return `${locked}; ${me.skillPoints} points left`;
  });

  await step('skills: set the bar, cast Battle Focus (focus, skillCd, PlayerState.cast); cooldown and GCD refuse the next casts', async () => {
    let mark = pl.mark();
    pl.send({ t: 'skillBar', bar: ['second_wind', 'battle_focus', 'heavy_strike'] });
    await pl.waitMe((m) => m.skillBar?.join() === 'second_wind,battle_focus,heavy_strike,', { since: mark });
    mark = pl.mark();
    pl.send({ t: 'skill', slot: 1, x: pl.pos.x, y: pl.pos.y });
    const me = await pl.waitMe((m) => (m.focus ?? 0) > 0, { since: mark });
    const cd = me.skillCd?.battle_focus ?? 0;
    assert(cd > SKILLS.battle_focus.cooldown[0] - 2 && cd <= SKILLS.battle_focus.cooldown[0], `skillCd ${JSON.stringify(me.skillCd)}`);
    assert((me.skillCd?.second_wind ?? 0) > 0, 'no global cooldown on the other skills');
    const snap = pl.lastSnap!;
    const self = snap.players.find((p) => p.id === me.id);
    assert(self?.cast === 'battle_focus' && (self.castN ?? 0) >= 1, `PlayerState ${JSON.stringify(self)}`);
    const gcd = await expectToast(pl, () => pl.send({ t: 'skill', slot: 0, x: pl.pos.x, y: pl.pos.y }), /đang hồi/);
    await sleep(SKILL_GCD_SEC * 1000 + 300);
    const cooling = await expectToast(pl, () => pl.send({ t: 'skill', slot: 1, x: pl.pos.x, y: pl.pos.y }), /đang hồi/);
    return `focus ${me.focus} s, cd ${cd} s; "${gcd}"; "${cooling}"`;
  });

  await step('skills: saved with the character (server restart on the same data dir keeps skills and the bar)', async () => {
    let mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'save' });
    await admin.waitFor('toast', () => true, { since: mark });
    pl.close();
    admin.close();
    await stopServer();
    await startServer(ctx.dataDir);
    await waitForLog(/World is CLOSED/, 15_000).catch(() => '');
    await openAdmin('admin-skills-2');
    pl = track(await Client.open(await login(USER, PASS), `${USER}-2`));
    const wel = await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    mark = pl.mark();
    const me = wel.me.skills ? wel.me : await pl.waitMe(() => true, { since: mark });
    assert(me.skills?.heavy_strike === 2 && me.skills?.battle_focus === 1 && me.skills?.second_wind === 1, `skills ${JSON.stringify(me.skills)}`);
    assert(me.skillBar?.join() === 'second_wind,battle_focus,heavy_strike,', `bar ${JSON.stringify(me.skillBar)}`);
    mark = pl.mark();
    pl.send({ t: 'skillReset' });
    const reset = await pl.waitMe((m) => !Object.keys(m.skills ?? {}).length, { since: mark });
    assert(reset.skillPoints === skillPointsForLevel(10) && (reset.skillBar ?? []).every((x) => x === null), `after reset ${reset.skillPoints} ${JSON.stringify(reset.skillBar)}`);
    return `level ${me.level}, skills kept; reset gives back ${reset.skillPoints} points`;
  });
}
