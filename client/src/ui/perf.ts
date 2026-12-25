/**
 * Developer overlay (F9): what a frame and a server step cost, and what is loaded. Only for admins (the server part needs it) or with
 * localStorage wso_debug = 1; nothing is measured or counted while it is closed. The boxes in it draw streaming borders over the world.
 * One for the page: it stays open across doors and layers.
 */
import { GROUND_CHUNK, MONSTERS, NODE_CHUNK, SLEEP_AT, SPATIAL_CELL, VIEW_RANGE, tileBlocked, type C2S, type PerfView } from '../../../shared/index';
import type { Renderer } from '../game/render';
import type { ClientWorld } from '../game/world';
import { el } from '../util/dom';
import './perf.css';

/** What the overlay reads from the running game. */
export interface PerfSource {
  readonly world: ClientWorld;
  readonly renderer: Renderer;
  readonly monsters: Map<string, { x: number; y: number; state: { kind: keyof typeof MONSTERS } }>;
  readonly players: Map<string, unknown>;
  readonly live: { views(): number };
  readonly self: { x: number; y: number };
  send(m: C2S): void;
  /** Characters received on this connection. */
  received(): number;
  ping(): number | null;
}

type Shown = 'ground' | 'nodes' | 'cells' | 'view' | 'radius' | 'solid';
const BOXES: [Shown, string, string][] = [
  ['ground', 'Mảnh mặt đất', '#ffd24a'],
  ['nodes', 'Mảnh tài nguyên', '#6ae0c0'],
  ['cells', 'Ô tìm kiếm', '#8a9ab0'],
  ['view', 'Vùng vẽ / nhận', '#7ac8ff'],
  ['radius', 'Tầm quái', '#ff6a50'],
  ['solid', 'Va chạm', '#ff4ad0'],
];
const COUNTED = ['drawImage', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'putImageData'] as const;
const EVERY_MS = 500;

class PerfOverlay {
  private root: HTMLElement | null = null;
  private readonly body = el('div', { class: 'perf-body' });
  private readonly on = new Set<Shown>();
  private src: PerfSource | null = null;
  private counted: CanvasRenderingContext2D | null = null;
  private server: PerfView | null = null;
  private calls = 0;
  private n = 0;
  private sim = 0;
  private draw = 0;
  private worst = 0;
  private last = 0;
  private at = 0;
  private recv = 0;

  get open(): boolean {
    return !!this.root;
  }

  toggle(src: PerfSource): void {
    if (this.root) this.close();
    else {
      this.root = el('div', { class: 'perf' }, [
        this.body,
        el('div', { class: 'perf-boxes' }, BOXES.map(([id, label, color]) => {
          const box = el('input', { type: 'checkbox' });
          box.checked = this.on.has(id);
          box.addEventListener('change', () => (box.checked ? this.on.add(id) : this.on.delete(id)));
          const l = el('label', {}, [box, label]);
          l.style.color = color;
          return l;
        })),
      ]);
      document.body.append(this.root);
      this.attach(src);
    }
  }

  close(): void {
    this.root?.remove();
    this.root = null;
    this.server = null;
    this.uncount();
    this.src?.send({ t: 'perf', on: false });
  }

  /** A new Game took over (or the overlay opened). */
  attach(src: PerfSource): void {
    this.src = src;
    if (!this.root) return;
    this.uncount();
    const ctx = (this.counted = src.renderer.canvas.getContext('2d')!);
    const own = ctx as unknown as Record<string, unknown>;
    for (const k of COUNTED) {
      const real = (ctx[k] as (...a: unknown[]) => unknown).bind(ctx);
      own[k] = (...a: unknown[]) => {
        this.calls++;
        return real(...a);
      };
    }
    this.reset(performance.now());
    src.send({ t: 'perf', on: true });
  }

  private uncount(): void {
    if (this.counted) for (const k of COUNTED) delete (this.counted as unknown as Record<string, unknown>)[k];
    this.counted = null;
  }

  onServer(v: PerfView): void {
    this.server = v;
  }

  private reset(now: number): void {
    this.at = now;
    this.n = this.calls = this.sim = this.draw = this.worst = 0;
    this.recv = this.src?.received() ?? 0;
  }

  /** After every frame while open: ms spent in update and draw. */
  frame(sim: number, draw: number): void {
    const now = performance.now();
    if (this.last) this.worst = Math.max(this.worst, now - this.last);
    this.last = now;
    this.n++;
    this.sim += sim;
    this.draw += draw;
    if (this.on.size) this.paint();
    if (now - this.at >= EVERY_MS) {
      this.show((now - this.at) / 1000);
      this.reset(now);
    }
  }

  private show(sec: number): void {
    const src = this.src;
    if (!src) return;
    const { world, renderer: r } = src;
    const f = (v: number, d = 1): string => v.toFixed(d);
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const total = world.nodes.size + world.buildings.size + world.sites.length + src.monsters.size + src.players.size + src.live.views();
    const vis = r.itemsDrawn;
    const st = r.cacheStats();
    const rows: [string, string][] = [
      ['Khung hình', `${f(this.n / sec, 0)} fps, lâu nhất ${f(this.worst)} ms`],
      ['Tính / vẽ', `${f(this.sim / this.n, 2)} / ${f(this.draw / this.n, 2)} ms`],
      ['Lệnh vẽ', f(this.calls / this.n, 0)],
      ['Đang vẽ / đã nạp', `${vis} / ${total}`],
      ['Quái, người, NPC', `${src.monsters.size}, ${src.players.size}, ${src.live.views()}`],
      ['Tài nguyên, nhà', `${world.nodes.size}, ${world.buildings.size}`],
      ['Mảnh mặt đất', `${world.ground?.known.size ?? 0} nhận, ${st.ground} hình nền`],
      ['Mảnh tài nguyên', `${world.chunks.size}`],
      ['Hình núi', `${st.rocks}`],
      ['Bộ nhớ', mem ? `${f(mem.usedJSHeapSize / 1048576, 0)} MB` : '?'],
      ['Mạng', `${f((src.received() - this.recv) / 1024 / sec)} KB/s chưa nén, ${src.ping() ?? '?'} ms`],
    ];
    const v = this.server;
    if (v) {
      rows.push(
        ['Máy chủ: bước', `${v.step} ms, lâu nhất ${v.stepMax} ms, ${v.rate}/s`],
        ['Quái / đang ngủ', `${v.monsters} / ${v.asleep}`],
        ['NPC / đầy đủ', `${v.npcs} / ${v.npcsFull}`],
        ['Người, phòng', `${v.players}, ${v.zones}`],
        ['Tài nguyên, nhà', `${v.nodes}, ${v.buildings}`],
        ['Tìm đường', `${v.paths}/s`],
        ['Bộ nhớ, gửi đi', `${v.mem} MB, ${v.net} KB/s (mình ${v.own})`],
        ...v.parts.slice(0, 6).map(([k, ms]): [string, string] => [`· ${k}`, `${ms} ms/s`]),
      );
    }
    this.body.replaceChildren(...rows.map(([k, t]) => el('div', { class: 'perf-row' }, [el('span', { text: k }), el('b', { text: t })])));
  }

  // ---------------------------------------------------------------- Drawn over the world

  private paint(): void {
    const src = this.src!;
    const r = src.renderer;
    const { world, self } = src;
    const ctx = r.canvas.getContext('2d')!;
    ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.5;
    const quad = (x0: number, y0: number, x1: number, y1: number): void => {
      ctx.beginPath();
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) ctx.lineTo(...r.project(x, y));
      ctx.closePath();
      ctx.stroke();
    };
    const ring = (x: number, y: number, rad: number): void => {
      ctx.beginPath();
      for (let i = 0; i < 48; i++) ctx.lineTo(...r.project(x + Math.cos((i / 48) * Math.PI * 2) * rad, y + Math.sin((i / 48) * Math.PI * 2) * rad));
      ctx.closePath();
      ctx.stroke();
    };
    const grid = (size: number, reach: number, label?: (cx: number, cy: number) => string): void => {
      const cx = Math.floor(self.x / size);
      const cy = Math.floor(self.y / size);
      for (let j = cy - reach; j <= cy + reach; j++) for (let i = cx - reach; i <= cx + reach; i++) {
        quad(i * size, j * size, (i + 1) * size, (j + 1) * size);
        if (label) ctx.fillText(label(i, j), ...r.project((i + 0.5) * size, (j + 0.5) * size));
      }
    };
    ctx.font = '12px monospace';
    for (const [id, , color] of BOXES) {
      if (!this.on.has(id)) continue;
      ctx.strokeStyle = ctx.fillStyle = color;
      if (id === 'ground') grid(GROUND_CHUNK, 1, (i, j) => (world.ground?.knows(i * GROUND_CHUNK, j * GROUND_CHUNK) ? `${i},${j}` : `${i},${j} thiếu`));
      else if (id === 'nodes') grid(NODE_CHUNK, 2, (i, j) => `${world.chunks.get(world.chunkOf(i * NODE_CHUNK, j * NODE_CHUNK))?.size ?? '–'}`);
      else if (id === 'cells') grid(SPATIAL_CELL, 3);
      else if (id === 'view') {
        const t = r.tileRect;
        quad(t.x0, t.y0, t.x1 + 1, t.y1 + 1);
        ring(self.x, self.y, VIEW_RANGE);
        ring(self.x, self.y, SLEEP_AT);
      } else if (id === 'radius') for (const m of src.monsters.values()) ring(m.x, m.y, MONSTERS[m.state.kind].aggroRange);
      else {
        const t = r.tileRect;
        ctx.globalAlpha = 0.35;
        for (let y = t.y0; y <= t.y1; y++) for (let x = t.x0; x <= t.x1; x++) if (tileBlocked(world, x, y, false)) {
          ctx.beginPath();
          for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) ctx.lineTo(...r.project(x + a, y + b));
          ctx.fill();
        }
        ctx.globalAlpha = 0.9;
      }
    }
    ctx.globalAlpha = 1;
  }
}

export const perfOverlay = new PerfOverlay();
