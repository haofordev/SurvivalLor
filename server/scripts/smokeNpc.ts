/** Smoke helper: puts an admin client beside a living NPC, outdoors or inside the building it is in. */
import { Terrain, type NpcState } from '../../shared/index';
import { assert, planPath, roomView, sleep, walkPath, type Client } from './smoke-lib';

async function teleport(admin: Client, x: number, y: number, by = admin): Promise<void> {
  const mark = admin.mark();
  by.send({ t: 'admin', cmd: 'teleport', x, y, name: admin === by ? undefined : admin.label });
  await admin.waitFor('correct', () => true, { since: mark });
  await sleep(40);
}

/** The last thing `c` was told about NPC `id` (welcome and S2C npcs of the map it is on). */
function told(c: Client, id: string): NpcState | undefined {
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i]!;
    const n = m.t === 'npcs' ? m.list.find((x) => x.id === id) : m.t === 'welcome' ? m.npcs?.find((x) => x.id === id) : undefined;
    if (n) return n;
    if (m.t === 'welcome') return undefined;
  }
  return undefined;
}

/** Into building `id` by its door and up to tile `to` inside. Returns why not (locked, no way), '' = there. */
export async function enterSite(admin: Client, id: string, door: { x: number; y: number }, to: { x: number; y: number }): Promise<string> {
  if (roomView(admin)?.site !== id) {
    await teleport(admin, door.x + 0.5, door.y + 0.5);
    const mark = admin.mark();
    admin.send({ t: 'enter', id });
    const r = await admin.waitMatch((m) => (m.t === 'welcome' && !!m.interior) || (m.t === 'toast' && m.level === 'error'), { since: mark, what: `the room ${id}` });
    if (r.t !== 'welcome') return r.t === 'toast' ? r.text : r.t;
    const tiles = r.interior!.props.filter((p) => p.solid).flatMap((p) => Array.from({ length: p.w * p.h }, (_, k): [number, number, Terrain] => [p.x + (k % p.w), p.y + Math.floor(k / p.w), Terrain.RoomWall]));
    admin.world!.apply({ t: 'terrainPatch', tiles });
  }
  const path = planPath(admin.world!, admin.pos.x, admin.pos.y, (tx, ty) => Math.hypot(tx - to.x, ty - to.y) <= 1.6);
  if (!path) return `no way to ${to.x},${to.y} in ${id}`;
  await walkPath(admin, path);
  return '';
}

/** `at` = where to look when the client has not heard of it. `by` = the admin who teleports when the client is not one itself. */
export async function besideNpc(admin: Client, id: string, at: { x: number; y: number }, by = admin): Promise<void> {
  const why: string[] = [];
  for (let i = 0; i < 4; i++) {
    const inside = roomView(admin);
    if (!inside || told(admin, id)?.at !== inside.site || inside.site === undefined) {
      const n = inside ? undefined : told(admin, id);
      await teleport(admin, (n ?? at).x, (n ?? at).y, by);
      await sleep(700); // where it is now: S2C npcs
      const now = told(admin, id);
      if (now?.at) {
        await teleport(admin, now.x, now.y, by);
        const mark = admin.mark();
        admin.send({ t: 'enter', id: now.at });
        const r = await admin.waitMatch((m) => (m.t === 'welcome' && !!m.interior) || (m.t === 'toast' && m.level === 'error'), { since: mark, what: `the room ${now.at}` });
        if (r.t !== 'welcome') {
          why.push(r.t === 'toast' ? r.text : r.t);
          continue;
        }
        const tiles = r.interior!.props.filter((p) => p.solid).flatMap((p) => Array.from({ length: p.w * p.h }, (_, k): [number, number, Terrain] => [p.x + (k % p.w), p.y + Math.floor(k / p.w), Terrain.RoomWall]));
        admin.world!.apply({ t: 'terrainPatch', tiles });
      }
    }
    const snap = await admin.waitFor('snap', (m) => !!m.npcs?.some((x) => x.id === id), { since: admin.mark(), timeout: 2500 }).catch(() => null);
    const live = snap?.npcs!.find((x) => x.id === id);
    if (!live) {
      why.push('not in sight');
      if (roomView(admin)) await teleport(admin, at.x, at.y, by); // it left
      continue;
    }
    if (!roomView(admin)) return teleport(admin, live.x + 0.6, live.y, by);
    const path = planPath(admin.world!, admin.pos.x, admin.pos.y, (tx, ty) => Math.hypot(tx + 0.5 - live.x, ty + 0.5 - live.y) <= 1.6);
    assert(path, `no way to ${id} in ${roomView(admin)!.name}`);
    await walkPath(admin, path);
    return;
  }
  throw new Error(`could not get to NPC ${id}: ${why.join(' | ')}`);
}
