/**
 * World streaming and performance settings (optimization phase 11). The one place for chunk sizes, distances and rates.
 *
 * WHAT IS SENT (server/src/nodestream.ts, snapshots.ts). A client that connects with ?lean=1 (the game client does) gets:
 * - ground: the terrain of its layer in GROUND_CHUNK² chunks around it (GROUND_RADIUS chunks each way), more as it walks; the big map
 *   asks for the explored rest. A chunk is sent once per connection: the client keeps it across doors and layers.
 * - nodes and buildings in NODE_CHUNK² chunks (atlas.ts) within NODE_STREAM_RADIUS; both sides forget a chunk more than NODE_KEEP_RADIUS
 *   chunks away. Houses and the receiver's own buildings are always sent, whatever the distance.
 * - snapshots as differences (`sd`, SnapDecoder): only what changed since the last one the client got. Things further than SYNC_NEAR
 *   tiles, off every screen, come every SYNC_FAR_EVERY-th snapshot.
 * - big messages compressed (DEFLATE_OVER).
 * Without lean=1 (tests, tools) whole terrain, every building and full `snap` messages are sent.
 *
 * WHAT IS SIMULATED (monsters.ts, npcAi.ts, dungeons.ts). A monster with no player within SLEEP_AT tiles thinks every SLEEP_TICKS-th
 * tick with the summed time, and wakes at WAKE_AT. Settlements nobody is near follow their schedule once a second (NPC_FULL_RANGE,
 * NPC_FULL_LEAVE more to fall asleep again). Dungeon floors and rooms without players do not run.
 */
import type { NoteState } from './atlas';
import type { NpcLive } from './npcAi';
import type { MinionState, MonsterState, PlayerState, S2C, SelfState, TimeState, TreasureState } from './protocol';

export const GROUND_CHUNK = 32;
/** Reaches past the corners of the minimap (about 71 tiles). */
export const GROUND_RADIUS = 3;
/** Node chunks are dropped beyond this many chunks (NODE_STREAM_RADIUS 3 loads them): two chunks of slack against flapping. */
export const NODE_KEEP_RADIUS = 5;
export const SYNC_NEAR = 26;
export const SYNC_FAR_EVERY = 2;
/** WebSocket messages over this many bytes are deflated (welcome, chunks, maps; never a normal snapshot). */
export const DEFLATE_OVER = 6000;
/** A client this far behind (bytes not sent yet) skips snapshots until it caught up. */
export const BACKLOG_MAX = 400_000;

export const SLEEP_AT = 45;
export const WAKE_AT = 40;
export const SLEEP_TICKS = 4;
export const NPC_FULL_LEAVE = 8;
/** Cell of the server's spatial index, tiles. */
export const SPATIAL_CELL = 8;

export const groundCols = (w: number): number => Math.ceil(w / GROUND_CHUNK);

/** Ground chunk: index cy * groundCols(w) + cx, and its rows as terrainChar text (GROUND_CHUNK chars each, clipped at the map edge). */
export type GroundChunk = [c: number, text: string];

// ---------------------------------------------------------------- Snapshots as differences

type Snap = Extract<S2C, { t: 'snap' }>;
type Ent = { id: string };
/** Entities of one list: new ones whole, changed ones with their changed fields (x = fields that are gone), left ones by id. */
export interface ListDelta<T extends Ent> {
  a?: T[];
  s?: (Partial<T> & Ent & { _x?: string[] })[];
  g?: string[];
}
export interface SnapDelta {
  t: 'sd';
  /** First of a connection or map: forget everything before. */
  f?: 1;
  time?: Partial<TimeState>;
  me?: Partial<SelfState>;
  /** Fields of me / time that are gone. */
  mx?: string[];
  tx?: string[];
  p?: ListDelta<PlayerState>;
  m?: ListDelta<MonsterState>;
  u?: ListDelta<MinionState>;
  n?: ListDelta<NpcLive>;
  /** Whole lists, when they changed. */
  tr?: TreasureState[];
  no?: NoteState[];
}

function patch<T extends object>(old: T, set: Partial<T> | undefined, gone: string[] | undefined): T {
  if (!set && !gone) return old;
  const out = { ...old, ...set } as Record<string, unknown>;
  delete out._x;
  for (const k of gone ?? []) delete out[k];
  return out as T;
}

/** Rebuilds the full `snap` from the differences. One per connection; never changes an object it has handed out. */
export class SnapDecoder {
  private time = {} as TimeState;
  private me = {} as SelfState;
  private readonly p = new Map<string, PlayerState>();
  private readonly m = new Map<string, MonsterState>();
  private readonly u = new Map<string, MinionState>();
  private readonly n = new Map<string, NpcLive>();
  private tr: TreasureState[] = [];
  private no: NoteState[] = [];

  apply(d: SnapDelta): Snap {
    if (d.f) {
      for (const l of [this.p, this.m, this.u, this.n]) l.clear();
      this.time = {} as TimeState;
      this.me = {} as SelfState;
      this.tr = [];
      this.no = [];
    }
    this.time = patch(this.time, d.time, d.tx);
    this.me = patch(this.me, d.me, d.mx);
    if (d.tr) this.tr = d.tr;
    if (d.no) this.no = d.no;
    const list = <T extends Ent>(had: Map<string, T>, l: ListDelta<T> | undefined): T[] => {
      for (const e of l?.a ?? []) had.set(e.id, e);
      for (const e of l?.s ?? []) {
        const old = had.get(e.id);
        if (old) had.set(e.id, patch(old, e as Partial<T>, e._x));
      }
      for (const id of l?.g ?? []) had.delete(id);
      return [...had.values()];
    };
    const minions = list(this.u, d.u);
    const npcs = list(this.n, d.n);
    return {
      t: 'snap',
      time: this.time,
      players: list(this.p, d.p),
      monsters: list(this.m, d.m),
      me: this.me,
      ...(this.tr.length ? { treasures: this.tr } : {}),
      ...(this.no.length ? { notes: this.no } : {}),
      ...(npcs.length ? { npcs } : {}),
      ...(minions.length ? { minions } : {}),
    };
  }
}

// ---------------------------------------------------------------- What a lean client keeps between welcomes

type Welcome = Extract<S2C, { t: 'welcome' }>;

/** regions, sites and decor of every layer seen on this connection: the server sends them once. One per connection. */
export class LeanStatics {
  private readonly had = new Map<string, Pick<Welcome, 'regions' | 'sites' | 'decor'>>();

  /** Puts them back into an open-world welcome that came without. */
  fill(w: Welcome): Welcome {
    if (w.interior || w.dungeon) return w;
    const key = w.layer ?? '';
    if (w.sites || w.regions) this.had.set(key, { regions: w.regions, sites: w.sites, decor: w.decor });
    return { ...this.had.get(key), ...w };
  }
}

/** Calls set(x, y, char) for every tile of a ground chunk of a map w tiles wide. */
export function eachGroundTile(w: number, [c, text]: GroundChunk, set: (x: number, y: number, char: string) => void): void {
  const cols = groundCols(w);
  const x0 = (c % cols) * GROUND_CHUNK;
  const y0 = Math.floor(c / cols) * GROUND_CHUNK;
  const cw = Math.min(w - x0, GROUND_CHUNK);
  for (let i = 0; i < text.length; i++) set(x0 + (i % cw), y0 + Math.floor(i / cw), text[i]!);
}

// ---------------------------------------------------------------- Performance report

/** Server numbers for the developer overlay (F9, admin only), once a second while it is open. */
export interface PerfView {
  /** Simulation step, ms: average and longest of the last second; steps per second. */
  step: number;
  stepMax: number;
  rate: number;
  /** ms per second spent in each part, biggest first. */
  parts: [string, number][];
  players: number;
  monsters: number;
  asleep: number;
  npcs: number;
  npcsFull: number;
  nodes: number;
  buildings: number;
  zones: number;
  /** Megabytes. */
  mem: number;
  /** KB per second to everybody / to the receiver. */
  net: number;
  own: number;
  /** Paths calculated for NPCs and raiders, last second. */
  paths: number;
}
