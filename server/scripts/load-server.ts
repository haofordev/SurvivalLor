/**
 * The real server (src/index.ts) with a stopwatch, started by load-test.ts as a child process: every simulation step is timed, and the
 * event loop delay, memory and (on request) a CPU profile are reported over IPC. Nothing in src/ is changed.
 */
import { Session } from 'node:inspector/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Game } from '../src/game';

let steps: number[] = [];
let at: number[] = [];
let slow: LoadReport['slow'] = [];
const proto = Game.prototype as unknown as { step(): void };
const step = proto.step;
proto.step = function (this: Game): void {
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  step.call(this);
  const ms = performance.now() - t0;
  steps.push(ms);
  if (ms > 50) {
    const c = process.cpuUsage(c0);
    slow.push({ at: (t0 - since) / 1000, ms, cpu: (c.user + c.system) / 1000 });
  }
  at.push(t0);
};
const loop = monitorEventLoopDelay({ resolution: 10 });
loop.enable();
const inspector = new Session();
let cpu = process.cpuUsage();
let since = performance.now();
let peak = 0;
setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 500).unref();

export interface LoadReport {
  steps: number[];
  /** Longest pause between two steps, ms (50 is on time). */
  gap: number;
  /** Steps over 50 ms: when (s after start), how long, and the CPU time the process got meanwhile. Little CPU = the machine was busy with others. */
  slow: { at: number; ms: number; cpu: number }[];
  loop: { mean: number; p95: number; p99: number; max: number };
  mem: { rss: number; heap: number; peak: number };
  cpu: number;
  /** Self time by function, % of the busy samples. */
  profile?: [string, number][];
}

process.on('message', (m: string) => {
  void (async () => {
    if (m === 'start') {
      if (global.gc) global.gc();
      inspector.connect();
      await inspector.post('Profiler.enable');
      await inspector.post('Profiler.start');
      steps = [];
      at = [];
      slow = [];
      loop.reset();
      cpu = process.cpuUsage();
      since = performance.now();
      peak = 0;
    } else if (m === 'report') {
      const used = process.cpuUsage(cpu);
      const mem = process.memoryUsage();
      const ms = (n: number): number => n / 1e6;
      const report: LoadReport = {
        steps,
        slow,
        gap: at.reduce((n, t, i) => (i ? Math.max(n, t - at[i - 1]!) : 0), 0),
        loop: { mean: ms(loop.mean), p95: ms(loop.percentile(95)), p99: ms(loop.percentile(99)), max: ms(loop.max) },
        mem: { rss: mem.rss, heap: mem.heapUsed, peak: Math.max(peak, mem.rss) },
        cpu: (used.user + used.system) / 1000 / (performance.now() - since),
      };
      const { profile } = await inspector.post('Profiler.stop');
      inspector.disconnect();
      const self = new Map<string, number>();
      const byId = new Map(profile.nodes.map((n) => [n.id, n]));
      let busy = 0;
      for (const id of profile.samples ?? []) {
        const f = byId.get(id)!.callFrame;
        if (f.functionName === '(idle)') continue;
        busy++;
        const key = `${f.functionName || '(anonymous)'} ${f.url.split(/[\\/]/).pop()}:${f.lineNumber + 1}`;
        self.set(key, (self.get(key) ?? 0) + 1);
      }
      report.profile = [...self].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => [k, (100 * n) / Math.max(1, busy)]);
      process.send!(report);
    }
  })().catch((err) => console.error('load-server:', err));
});

await import('../src/index');
