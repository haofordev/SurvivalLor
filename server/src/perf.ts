/**
 * What the simulation step costs, by part. Always measured (a few clock reads per tick); sent once a second as S2C `perf` to admins who
 * opened the developer overlay (C2S perf { on }), see client/src/ui/perf.ts.
 */
import type { PerfView } from '../../shared/index';
import type { Game, Session } from './game';

/** Counted where paths are made (dungeon and raid fields, NPC grids). */
export const paths = { n: 0 };

const kb = (n: number): number => Math.round(n / 102.4) / 10;
const ms = (n: number): number => Math.round(n * 100) / 100;

export class Perf {
  private readonly parts = new Map<string, number>();
  private readonly watchers = new Set<Session>();
  private readonly sent = new WeakMap<Session, number>();
  private at = 0;
  private stepAt = 0;
  private sum = 0;
  private max = 0;
  private n = 0;
  private since = performance.now();
  private pathsWere = 0;

  constructor(private readonly game: Game) {}

  watch(s: Session, on: boolean): void {
    if (on && s.isAdmin) this.watchers.add(s);
    else this.watchers.delete(s);
  }

  begin(): void {
    this.at = this.stepAt = performance.now();
  }

  /** The time since the last mark was spent on `part`. */
  mark(part: string): void {
    const now = performance.now();
    this.parts.set(part, (this.parts.get(part) ?? 0) + now - this.at);
    this.at = now;
  }

  end(): void {
    const now = performance.now();
    const took = now - this.stepAt;
    this.sum += took;
    this.n++;
    this.max = Math.max(this.max, took);
    if (now - this.since < 1000) return;
    if (this.watchers.size) this.report((now - this.since) / 1000);
    this.parts.clear();
    this.sum = this.max = this.n = 0;
    this.since = now;
    this.pathsWere = paths.n;
  }

  private report(sec: number): void {
    const { game } = this;
    const bytes = (s: Session): number => {
      const all = (s.ws as unknown as { _socket?: { bytesWritten?: number } })._socket?.bytesWritten ?? 0;
      const was = this.sent.get(s) ?? all;
      this.sent.set(s, all);
      return (all - was) / sec;
    };
    const each = new Map([...game.sessions.values()].map((s) => [s, bytes(s)]));
    const mobs = [...game.monsters.values()];
    const npc = game.npcs.ai.stats();
    const v: Omit<PerfView, 'own'> = {
      step: ms(this.sum / this.n),
      stepMax: ms(this.max),
      rate: Math.round(this.n / sec),
      parts: [...this.parts].map(([k, t]): [string, number] => [k, ms(t / sec)]).sort((a, b) => b[1] - a[1]),
      players: game.allPlayers().length,
      monsters: mobs.length,
      asleep: mobs.filter((m) => m.asleep).length,
      npcs: npc.all,
      npcsFull: npc.full,
      nodes: game.world.nodes.size,
      buildings: game.world.buildings.size,
      zones: game.dungeons.zoneCount,
      mem: Math.round(process.memoryUsage().rss / 1048576),
      net: kb([...each.values()].reduce((a, b) => a + b, 0)),
      paths: paths.n - this.pathsWere,
    };
    for (const s of [...this.watchers]) {
      if (game.sessions.get(s.key) !== s) this.watchers.delete(s);
      else game.send(s, { t: 'perf', v: { ...v, own: kb(each.get(s) ?? 0) } });
    }
  }
}
