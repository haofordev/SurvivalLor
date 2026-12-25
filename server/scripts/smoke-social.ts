/**
 * NPC relationships and services end to end (rework phase 7, agent S): over a real WebSocket server the admin talks to
 * an alchemist (new npcDialog fields, S2C social), asks a topic, gives a gift (a second one is refused), rents the
 * workshop and crafts beside the NPC, takes a captain's ferry, and finds the relationships again after a reconnect.
 *
 * NPC homes come from the same map rebuilt in this process from the seed; live positions from Snapshot.npcs.
 *
 * From smoke.ts: socialMode({ dataDir, clients }) on the running server (logs the admin in again).
 *   SMOKE_PORT=3965 SMOKE_ONLY=social npx tsx scripts/smoke.ts   (from server/)
 */
import fs from 'node:fs';
import path from 'node:path';
import { NPC_WORKSHOPS, RECIPES, REL_GAIN, giftTaste, npcPersona, workshopCost, type ItemId, type NpcRole, type SelfState } from '../../shared/index';
import type { NpcSite } from '../src/atlasTypes';
import { ADMIN_PASSWORD, Client, assert, login, sleep, step, type Msg } from './smoke-lib';
import { besideNpc } from './smokeNpc';

export interface SocialModeContext {
  dataDir: string;
  clients: Client[];
}

const LEVEL = 60;
const count = (me: SelfState, item: ItemId) => me.inv.reduce((n, s) => n + (s?.item === item ? s.qty : 0), 0);

export async function socialMode(ctx: SocialModeContext): Promise<void> {
  let admin!: Client;
  let sites: NpcSite[] = [];
  let doc!: NpcSite;
  let points = 0;
  let price = 0;

  async function open(): Promise<void> {
    admin = await Client.open(await login('admin', ADMIN_PASSWORD), 'admin');
    ctx.clients.push(admin);
    await admin.waitFor('status');
    admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', (m) => !m.dungeon, { timeout: 30_000 });
  }
  async function teleport(x: number, y: number): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'teleport', x, y });
    await admin.waitFor('correct', () => true, { since: mark });
    await sleep(40);
  }
  async function give(item: ItemId, qty: number): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'give', name: 'admin', item, qty });
    await admin.waitFor('toast', (m) => m.text.includes('Đã tặng') || m.level === 'error', { since: mark });
  }
  /** Beside NPC `n` where it is now (they walk). */
  async function goTo(n: NpcSite): Promise<void> {
    await besideNpc(admin, n.id, n);
  }
  /** Sends `m` beside `n` and returns its dialog; an NPC can walk off or be busy: up to 3 tries. */
  async function ask(n: NpcSite, m: Parameters<Client['send']>[0]): Promise<Msg<'npcDialog'>> {
    const why: string[] = [];
    for (let i = 0; i < 3; i++) {
      await goTo(n);
      const mark = admin.mark();
      admin.send(m);
      const r = await Promise.race([
        admin.waitFor('npcDialog', (d) => d.npc === n.id, { since: mark, timeout: 4000 }).catch(() => null),
        admin.waitFor('toast', (t) => t.level === 'error', { since: mark, timeout: 4000 }).catch(() => null),
      ]);
      if (r?.t === 'npcDialog') return r;
      why.push(r ? r.text : 'no answer');
      await sleep(1500);
    }
    throw new Error(`${n.name} (${n.role}) gave no dialog: ${why.join(' | ')}`);
  }
  const nearest = (role: NpcRole) => sites.find((n) => n.role === role);

  await step('social: first talk gives points, persona fields and an S2C social entry', async () => {
    await open();
    const cfg = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'config.json'), 'utf8')) as { seed: number };
    const { generateMap } = await import('../src/mapgen');
    const { World } = await import('../src/world');
    sites = World.fromMap(cfg.seed, generateMap(cfg.seed)).atlas.npcs;
    const found = nearest('alchemist');
    assert(found, 'no alchemist on the map');
    doc = found;
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    admin.send({ t: 'admin', cmd: 'setLevel', name: 'admin', level: LEVEL });
    await admin.waitMe((me) => me.level === LEVEL);
    const mark = admin.mark();
    const d = await ask(doc, { t: 'npcTalk', id: doc.id });
    const persona = npcPersona(doc);
    assert(d.gain === REL_GAIN.talk && d.social.points === REL_GAIN.talk, `gain ${d.gain}, points ${d.social.points}`);
    assert(Number.isInteger(d.look) && d.text && d.actions.topics.length > 0, 'persona fields');
    // The people's reputation with the player takes some percent off (factions.ts price).
    price = d.services.find((s) => s.id === 'workshop')?.cost ?? 0;
    const full = workshopCost(LEVEL, d.social.points);
    assert(price > full * 0.75 && price <= full, JSON.stringify(d.services));
    await admin.waitFor('social', (m) => !m.full && m.list.some((e) => e.npc === doc.id && e.points === REL_GAIN.talk), { since: mark });
    const again = await ask(doc, { t: 'npcTalk', id: doc.id });
    assert(!again.gain, 'a second talk the same day gave points');
    return `${doc.name}, ${persona.age}: "${d.text.slice(0, 60)}"`;
  });

  await step('social: a topic and one gift a day; the second gift is refused and kept', async () => {
    const t = await ask(doc, { t: 'npcTopic', npc: doc.id, topic: 'work' });
    assert((t.gain ?? 0) > 0 && t.text, `topic gain ${t.gain}`);
    const item = (['herb', 'bouquet', 'cloth', 'grilled_meat'] as ItemId[]).find((i) => ['love', 'like'].includes(giftTaste(npcPersona(doc), doc.role, i))) ?? 'bouquet';
    const had = count(admin.me!, item);
    await give(item, 2);
    const me = await admin.waitMe((m) => count(m, item) === had + 2);
    const slot = me.inv.findIndex((s) => s?.item === item);
    const g = await ask(doc, { t: 'npcGift', npc: doc.id, slot });
    assert((g.gain ?? 0) > 0, `gift ${item} gain ${g.gain}`);
    points = g.social.points;
    await admin.waitMe((m) => count(m, item) === had + 1);
    await goTo(doc);
    const mark = admin.mark();
    admin.send({ t: 'npcGift', npc: doc.id, slot });
    const no = await admin.waitFor('toast', (m) => m.level === 'error', { since: mark, timeout: 4000 });
    await sleep(300);
    assert(count(admin.me!, item) === had + 1, 'the refused gift was taken');
    return `${item} +${g.gain} → ${points}; "${no.text}"`;
  });

  await step('social: renting the workshop opens its station; crafting beside the NPC works', async () => {
    const def = NPC_WORKSHOPS.alchemist!;
    const rec = RECIPES.find((r) => r.station === def.station && r.lv === 1 && !r.bench && !r.blueprint && (r.level ?? 1) <= LEVEL)!;
    for (const [it, q] of Object.entries(rec.cost)) await give(it as ItemId, q ?? 0);
    await give('coin', 2000);
    const before = count(await admin.waitMe((m) => count(m, 'coin') >= 2000), 'coin');
    await ask(doc, { t: 'npcService', npc: doc.id, service: 'workshop' });
    const me = await admin.waitMe((m) => m.workshop?.npc === doc.id);
    assert(me.workshop!.station === def.station && me.workshop!.level === def.level, JSON.stringify(me.workshop));
    assert(before - count(me, 'coin') <= price && before - count(me, 'coin') > price * 0.85, `paid ${before - count(me, 'coin')}`);
    const had = count(me, rec.out);
    await goTo(doc);
    const mark = admin.mark();
    admin.send({ t: 'craft', recipe: rec.id });
    await admin.waitMe((m) => count(m, rec.out) >= had + rec.qty, { since: mark, timeout: 4000 });
    return `${rec.id} at ${def.station} ${def.level}, ${me.workshop!.sec} s`;
  });

  await step('social: a captain sails to another landing for coins', async () => {
    const cap = nearest('captain');
    assert(cap, 'no captain on the map');
    const d = await ask(cap, { t: 'npcTalk', id: cap.id });
    const stop = d.ferry?.find((f) => !f.why);
    assert(stop && d.ferry!.some((f) => f.zone === 'celestial' && f.why), JSON.stringify(d.ferry));
    let c: { x: number; y: number } | null = null; // correct, or from inside a building a welcome
    let before = 0;
    let why = '';
    // Zone monsters may be at the pier: the ferry waits 10 s after a fight.
    for (let i = 0; i < 4 && !c; i++) {
      await goTo(cap);
      before = count(admin.me!, 'coin');
      const mark = admin.mark();
      admin.send({ t: 'npcFerry', npc: cap.id, to: stop.loc });
      const r = await Promise.race([
        admin.waitFor('correct', () => true, { since: mark, timeout: 4000 }).catch(() => null),
        admin.waitFor('welcome', (w) => !w.interior, { since: mark, timeout: 4000 }).catch(() => null),
        admin.waitFor('toast', (t) => t.level === 'error', { since: mark, timeout: 4000 }).catch(() => null),
      ]);
      if (r?.t === 'correct' || r?.t === 'welcome') c = r;
      else {
        why = r?.t === 'toast' ? r.text : 'no answer';
        await sleep(3500);
      }
    }
    assert(c, `no trip: ${why}`);
    assert(Math.hypot(c.x - cap.x, c.y - cap.y) > 20, 'did not move');
    await admin.waitMe((m) => count(m, 'coin') === before - stop.cost);
    return `${stop.name} for ${stop.cost}`;
  });

  await step('social: relationships and the workshop rent rules survive a reconnect', async () => {
    admin.close();
    await sleep(300);
    await open();
    const full = await admin.waitFor('social', (m) => !!m.full, { since: 0, timeout: 10_000 });
    const e = full.list.find((x) => x.npc === doc.id);
    assert(e?.points === points, `points ${e?.points}, expected ${points}`);
    const d = await ask(doc, { t: 'npcTalk', id: doc.id });
    assert(!d.gain && d.social.points === points && !d.actions.gift.ok, 'daily limits reset by a reconnect');
    return `${full.list.length} people known`;
  });
}
