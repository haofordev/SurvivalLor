/**
 * Marks on the ground under monsters that are about to hit (MonsterState.wind, shared/action.ts ENEMY_ATTACK): the sector the blow covers, filling up
 * until it falls. Amber = can be blocked well, red with a double edge = heavy: step out, dodge or parry.
 */
import type { MonsterView } from './entities';

/** ctx: ground pass, world tile units. */
export function drawWindups(ctx: CanvasRenderingContext2D, monsters: Iterable<MonsterView>, now: number): void {
  for (const m of monsters) {
    const st = m.state;
    if (st.wind === undefined || !st.wr || !st.windT || st.hide) continue;
    const e = Math.max(0, Math.min(1, (now - m.windAt) / 1000 / st.windT));
    const half = Math.min(Math.PI, ((st.wa ?? 100) * Math.PI) / 360);
    const rgb = st.hv ? '255,48,40' : '255,158,50';
    const wedge = (r: number): void => {
      ctx.beginPath();
      if (half < 3.1) ctx.moveTo(m.x, m.y);
      ctx.arc(m.x, m.y, r, m.a - half, m.a + half);
      ctx.closePath();
    };
    wedge(st.wr);
    ctx.fillStyle = `rgba(${rgb},${(0.12 + 0.08 * e).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(${rgb},${(0.55 + 0.4 * e).toFixed(3)})`;
    ctx.lineWidth = st.hv ? 0.09 : 0.055;
    ctx.stroke();
    wedge(st.wr * e);
    ctx.fillStyle = `rgba(${rgb},${(0.26 + 0.14 * e).toFixed(3)})`;
    ctx.fill();
    // The last moment flashes: now.
    if (st.windT * (1 - e) < 0.13) {
      wedge(st.wr);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 0.05;
      ctx.stroke();
    }
  }
}
