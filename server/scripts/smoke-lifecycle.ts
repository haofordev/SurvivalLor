/**
 * Lifecycle smoke steps (agent T, 2026-12-18), on a fresh server started with PERMADEATH=1 (the other modes run
 * with permadeath off): a self-registered player dies (admin `kill`), gets the S2C death screen data and a 💀 chat
 * line, starts over (C2S respawn) as a level-1 character with a new home core; then invite-only registration:
 * no code refused, a one-use code works once.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AuthResponse } from '../../shared/index';
import { ADMIN_PASSWORD, BASE, Client, assert, login, startServer, step, stopServer } from './smoke-lib';

export interface LifecycleModeContext {
  clients: Client[];
  /** Temp data dirs to clean up (smoke.ts removes them). */
  extraDirs: string[];
}

async function register(body: Record<string, unknown>): Promise<{ status: number; r: AuthResponse }> {
  const res = await fetch(`${BASE}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, r: (await res.json()) as AuthResponse };
}

export async function lifecycleMode(ctx: LifecycleModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;

  await step('lifecycle: fresh server with permadeath on', async () => {
    await stopServer();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-life-'));
    ctx.extraDirs.push(dir);
    await startServer(dir, { PERMADEATH: '1' });
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin-life'));
    await admin.waitFor('welcome', () => true, { timeout: 10000 });
    return dir;
  });

  await step('permadeath: die → death info → start over at level 1 with a new core', async () => {
    const reg = await register({ username: 'mortal', password: 'pass1234' });
    assert(reg.r.ok, `register mortal: ${JSON.stringify(reg)}`);
    const c = track(await Client.open(reg.r.token, 'mortal'));
    const wel = await c.waitFor('welcome', () => true, { timeout: 10000 });
    const oldCore = wel.me.coreId;
    assert(oldCore, 'no home core');
    admin.send({ t: 'admin', cmd: 'setLevel', name: 'mortal', level: 4 });
    await c.waitMe((me) => me.level === 4, { timeout: 5000 });
    const mark = c.mark();
    admin.send({ t: 'admin', cmd: 'kill', name: 'mortal' });
    const d = await c.waitFor('death', () => true, { since: mark, timeout: 5000 });
    assert(d.info.level === 4 && d.info.lives >= 1, `death info: ${JSON.stringify(d.info)}`);
    await c.waitFor('chat', (m) => m.text.includes('💀'), { since: mark, timeout: 5000 });
    const m2 = c.mark();
    c.send({ t: 'respawn' });
    const w2 = await c.waitFor('welcome', () => true, { since: m2, timeout: 10000 });
    assert(w2.me.level === 1, `level after start over: ${w2.me.level}`);
    assert(w2.me.coreId && w2.me.coreId !== oldCore, `core not new: ${oldCore} → ${w2.me.coreId}`);
    assert(!w2.me.dead, 'still dead after start over');
    return `cause "${d.info.cause}", lives ${d.info.lives}, core ${oldCore} → ${w2.me.coreId}`;
  });

  await step('registration: invite mode needs a one-use code', async () => {
    let m = admin.mark();
    admin.send({ t: 'admin', cmd: 'registrationMode', mode: 'invite' });
    await admin.waitFor('adminAccounts', (a) => a.mode === 'invite', { since: m });
    const info = (await (await fetch(`${BASE}/api/registration`)).json()) as { mode: string };
    assert(info.mode === 'invite', `GET /api/registration: ${JSON.stringify(info)}`);
    const none = await register({ username: 'guest1', password: 'pass1234' });
    assert(none.status === 400 && !none.r.ok, `no code accepted: ${JSON.stringify(none)}`);
    m = admin.mark();
    admin.send({ t: 'admin', cmd: 'inviteCreate', maxUses: 1, days: 7 });
    const a = await admin.waitFor('adminAccounts', (x) => x.invites.some((i) => !i.dead && i.uses === 0), { since: m });
    const code = a.invites.find((i) => !i.dead && i.uses === 0)!.code;
    const ok = await register({ username: 'guest1', password: 'pass1234', invite: code.toLowerCase() });
    assert(ok.r.ok, `invite register: ${JSON.stringify(ok)}`);
    const again = await register({ username: 'guest2', password: 'pass1234', invite: code });
    assert(!again.r.ok, 'used code accepted twice');
    m = admin.mark();
    admin.send({ t: 'admin', cmd: 'registrationMode', mode: 'open' });
    await admin.waitFor('adminAccounts', (x) => x.mode === 'open', { since: m });
    return `code ${code}: once ok, then "${again.r.ok ? '' : again.r.error}"`;
  });
}
